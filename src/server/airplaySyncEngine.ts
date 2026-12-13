import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  type AirPlaySyncMemberTelemetry,
  type AirPlaySyncTelemetry,
  type AudioZoneInfo,
  type AudioZoneTrackSnapshot,
  type SignalPathSummary,
  alignPcmFrameChunk,
  clampSpeakerSyncOffsetMs,
  computeAirPlaySyncSkewSummary,
  computeAirPlaySyncStartUnixMs,
  computeNormalizedSpeakerDelayBytes,
} from './audioZonesProtocol.ts';

export interface AirPlaySyncTarget {
  zoneId: string;
  name: string;
  ip: string;
  port?: number;
  volume: number;
  muted: boolean;
  syncOffsetMs?: number;
}

const AIRPLAY_SYNC_LATENCY_MS = 1000;
const PCM_SAMPLE_RATE_HZ = 44100;
const PCM_BYTES_PER_FRAME = 4; // 16-bit * 2 channels

interface AirPlayMemberWorker {
  target: AirPlaySyncTarget;
  pipePath: string;
  pipeFd: number | null;
  proc: ChildProcess;
  connected: boolean;
  clockReady: boolean;
  audioBuffered: boolean;
  timingMode: 'ptp' | 'ntp' | 'unknown';
  bufferedMode: boolean;
  leadMs: number;
  warmLeadMs: number;
  deviceRenderMs: number;
  appliedDelayMs: number;
  readyAtUnixMs: number;
  startedAtUnixMs: number;
  reanchors: number;
  exited: boolean;
  backpressured: boolean;
  backpressureSinceMs: number;
  lastError: string | null;
}

export interface AirPlaySyncPlaybackState {
  active: boolean;
  paused: boolean;
  memberIds: string[];
  track: AudioZoneTrackSnapshot | null;
  signalPath: SignalPathSummary | null;
  startedAtMs: number;
  elapsedOffsetSec: number;
  telemetry: AirPlaySyncTelemetry;
}

const DEFAULT_QPKG_WRAPPER = '/share/CACHEDEV6_DATA/filmio-native/bin/cliairplay-run';
const PTP_SHM_PATH = '/dev/shm/cliairplay-ptp';

let cachedBinaryPath: string | null | undefined = undefined;
let ptpDaemonProc: ChildProcess | null = null;
let ptpDaemonLanIp = '';
let activeSession: {
  id: string;
  lanIp: string;
  ffmpegProc: ChildProcess | null;
  workers: Map<string, AirPlayMemberWorker>;
  track: AudioZoneTrackSnapshot;
  signalPath: SignalPathSummary;
  isRadio: boolean;
  paused: boolean;
  stoppedByUser: boolean;
  startedAtMs: number;
  elapsedOffsetSec: number;
  desyncReported: boolean;
  skewLogged: boolean;
  onNaturalEnd?: () => void;
  onDesyncDetected?: (reason: string) => void;
} | null = null;

let shutdownHookRegistered = false;

export function resolveCliairplayBinary(): string | null {
  if (cachedBinaryPath !== undefined) return cachedBinaryPath;
  const candidates = [
    (process.env.FILMIO_CLIAIRPLAY_PATH || '').trim(),
    DEFAULT_QPKG_WRAPPER,
    path.join(process.cwd(), 'bin', 'cliairplay-run'),
    path.join(process.cwd(), 'bin', 'cliairplay'),
  ].filter(Boolean);

  for (const cand of candidates) {
    try {
      if (fs.existsSync(cand)) {
        fs.accessSync(cand, fs.constants.X_OK);
        cachedBinaryPath = cand;
        return cand;
      }
    } catch {
      // try next candidate
    }
  }
  cachedBinaryPath = null;
  return null;
}

export function isAirPlaySyncAvailable(): boolean {
  return Boolean(resolveCliairplayBinary());
}

function registerProcessShutdownHook(): void {
  if (shutdownHookRegistered) return;
  shutdownHookRegistered = true;
  const cleanupAll = () => {
    try {
      stopAirPlaySyncPlayback(true);
    } catch {
      // ignore
    }
  };
  process.once('exit', cleanupAll);
  process.once('SIGTERM', cleanupAll);
  process.once('SIGINT', cleanupAll);
}

function createFifoSafe(pipePath: string): void {
  try {
    if (fs.existsSync(pipePath)) fs.unlinkSync(pipePath);
  } catch {
    // ignore
  }
  try {
    execFileSync('/bin/mknod', [pipePath, 'p'], { stdio: 'ignore' });
    return;
  } catch {
    // fallback to mkfifo (macOS / standard Linux)
  }
  try {
    execFileSync('mkfifo', [pipePath], { stdio: 'ignore' });
  } catch {
    // cliairplay can also create the pipe itself if needed
  }
}

function unlinkSafe(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore
  }
}

function sendWorkerCmd(worker: AirPlayMemberWorker, cmd: string): boolean {
  if (worker.exited) return false;
  try {
    if (worker.pipeFd === null) {
      if (!fs.existsSync(worker.pipePath)) return false;
      worker.pipeFd = fs.openSync(
        worker.pipePath,
        fs.constants.O_RDWR | fs.constants.O_NONBLOCK
      );
    }
    const payload = cmd.endsWith('\n') ? cmd : `${cmd}\n`;
    fs.writeSync(worker.pipeFd, payload);
    return true;
  } catch {
    return false;
  }
}

function closeWorker(worker: AirPlayMemberWorker, graceful = true): void {
  if (graceful && !worker.exited) {
    sendWorkerCmd(worker, 'ACTION=DISCONNECT');
  }
  worker.exited = true;
  try {
    worker.proc.stdin?.end();
  } catch {
    // ignore
  }
  const proc = worker.proc;
  setTimeout(() => {
    try {
      if (!proc.killed) proc.kill('SIGTERM');
    } catch {
      // ignore
    }
  }, graceful ? 220 : 0).unref();
  setTimeout(() => {
    try {
      if (!proc.killed) proc.kill('SIGKILL');
    } catch {
      // ignore
    }
  }, graceful ? 900 : 120).unref();

  if (worker.pipeFd !== null) {
    try {
      fs.closeSync(worker.pipeFd);
    } catch {
      // ignore
    }
    worker.pipeFd = null;
  }
  unlinkSafe(worker.pipePath);
}

function stopPtpDaemon(): void {
  const proc = ptpDaemonProc;
  ptpDaemonProc = null;
  ptpDaemonLanIp = '';
  if (!proc) return;
  try {
    if (!proc.killed) proc.kill('SIGTERM');
  } catch {
    // ignore
  }
  setTimeout(() => {
    try {
      if (!proc.killed) proc.kill('SIGKILL');
    } catch {
      // ignore
    }
  }, 600).unref();
}

async function ensurePtpDaemon(binaryPath: string, lanIp: string): Promise<void> {
  if (ptpDaemonProc && !ptpDaemonProc.killed && ptpDaemonLanIp === lanIp) {
    return;
  }
  stopPtpDaemon();
  registerProcessShutdownHook();

  const args = ['--ptp-daemon', '--debug', '2'];
  if (lanIp) {
    args.push('--if', lanIp);
  }
  const proc = spawn(binaryPath, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  ptpDaemonProc = proc;
  ptpDaemonLanIp = lanIp;

  proc.on('exit', () => {
    if (ptpDaemonProc === proc) {
      ptpDaemonProc = null;
      ptpDaemonLanIp = '';
    }
  });
  proc.on('error', (err) => {
    console.warn('[AirPlaySync] PTP daemon error:', err.message);
  });

  // Wait up to 900ms for shared PTP memory segment to initialize
  const deadline = Date.now() + 900;
  while (Date.now() < deadline) {
    if (fs.existsSync(PTP_SHM_PATH)) break;
    await new Promise((r) => setTimeout(r, 90));
  }
  await new Promise((r) => setTimeout(r, 150));
}

function sanitizeMetaValue(raw?: string): string {
  return String(raw || '')
    .replace(/[\r\n=]+/g, ' ')
    .trim()
    .slice(0, 120);
}

export function getAirPlaySyncTelemetry(): AirPlaySyncTelemetry {
  if (!activeSession) {
    return {
      active: false,
      timingMode: 'unknown',
      buffered: false,
      latencyMs: AIRPLAY_SYNC_LATENCY_MS,
      startUnixMs: 0,
      maxSkewMs: 0,
      reanchorCount: 0,
      members: [],
    };
  }
  const alive = Array.from(activeSession.workers.values()).filter((w) => !w.exited);
  const startedValues = alive
    .map((w) => w.startedAtUnixMs)
    .filter((v) => Number.isFinite(v) && v > 0);
  const minStarted = startedValues.length > 0 ? Math.min(...startedValues) : 0;

  const summary = computeAirPlaySyncSkewSummary(
    alive.map((w) => ({
      startedAtUnixMs: w.startedAtUnixMs,
      timingMode: w.timingMode,
      reanchors: w.reanchors,
    }))
  );

  const members: AirPlaySyncMemberTelemetry[] = alive.map((w) => ({
    zoneId: w.target.zoneId,
    name: w.target.name,
    timingMode: w.timingMode,
    buffered: w.bufferedMode,
    clockReady: w.clockReady,
    deviceRenderMs: w.deviceRenderMs,
    appliedDelayMs: w.appliedDelayMs,
    syncOffsetMs: clampSpeakerSyncOffsetMs(w.target.syncOffsetMs),
    startedAtUnixMs: w.startedAtUnixMs,
    skewMs:
      minStarted > 0 && w.startedAtUnixMs > 0
        ? Math.max(0, w.startedAtUnixMs - minStarted)
        : 0,
    reanchors: w.reanchors,
  }));

  return {
    active: true,
    timingMode: summary.timingMode,
    buffered: alive.length > 0 && alive.every((w) => w.bufferedMode),
    latencyMs: AIRPLAY_SYNC_LATENCY_MS,
    startUnixMs: activeSession.startedAtMs,
    maxSkewMs: summary.maxSkewMs,
    reanchorCount: summary.totalReanchors,
    members,
  };
}

export function getAirPlaySyncPlaybackState(): AirPlaySyncPlaybackState {
  const telemetry = getAirPlaySyncTelemetry();
  if (!activeSession) {
    return {
      active: false,
      paused: false,
      memberIds: [],
      track: null,
      signalPath: null,
      startedAtMs: 0,
      elapsedOffsetSec: 0,
      telemetry,
    };
  }
  return {
    active: true,
    paused: activeSession.paused,
    memberIds: Array.from(activeSession.workers.keys()),
    track: activeSession.track,
    signalPath: activeSession.signalPath,
    startedAtMs: activeSession.startedAtMs,
    elapsedOffsetSec: activeSession.elapsedOffsetSec,
    telemetry,
  };
}

export function getAirPlaySyncElapsedSec(): number {
  if (!activeSession) return 0;
  if (activeSession.paused || activeSession.startedAtMs <= 0) {
    return Math.max(0, Math.floor(activeSession.elapsedOffsetSec));
  }
  const delta = Math.max(0, (Date.now() - activeSession.startedAtMs) / 1000);
  return Math.max(0, Math.floor(activeSession.elapsedOffsetSec + delta));
}

export function stopAirPlaySyncPlayback(stopDaemon = true): void {
  const cur = activeSession;
  activeSession = null;
  if (cur) {
    cur.stoppedByUser = true;
    if (cur.ffmpegProc) {
      try {
        if (!cur.ffmpegProc.killed) cur.ffmpegProc.kill('SIGKILL');
      } catch {
        // ignore
      }
      cur.ffmpegProc = null;
    }
    for (const worker of cur.workers.values()) {
      closeWorker(worker, true);
    }
    cur.workers.clear();
  }
  if (stopDaemon) {
    stopPtpDaemon();
  }
}

export function setAirPlaySyncMemberVolume(zoneId: string, volume: number): boolean {
  if (!activeSession) return false;
  const worker = activeSession.workers.get(zoneId);
  if (!worker || worker.exited) return false;
  const clamped = Math.max(0, Math.min(100, Math.round(volume)));
  worker.target.volume = clamped;
  worker.target.muted = clamped === 0;
  return sendWorkerCmd(worker, `VOLUME=${clamped}`);
}

export function setAirPlaySyncMemberMute(
  zoneId: string,
  muted: boolean,
  fallbackVolume = 30
): boolean {
  if (!activeSession) return false;
  const worker = activeSession.workers.get(zoneId);
  if (!worker || worker.exited) return false;
  worker.target.muted = muted;
  const vol = muted ? 0 : Math.max(1, Math.min(100, Math.round(worker.target.volume || fallbackVolume)));
  return sendWorkerCmd(worker, `VOLUME=${vol}`);
}

export function removeAirPlaySyncMember(zoneId: string): boolean {
  if (!activeSession) return false;
  const worker = activeSession.workers.get(zoneId);
  if (!worker) return false;
  activeSession.workers.delete(zoneId);
  closeWorker(worker, true);
  if (activeSession.workers.size < 2) {
    stopAirPlaySyncPlayback(true);
  }
  return true;
}

export function setAirPlaySyncPaused(paused: boolean): boolean {
  if (!activeSession) return false;
  if (activeSession.paused === paused) return true;
  if (paused) {
    activeSession.elapsedOffsetSec = getAirPlaySyncElapsedSec();
    activeSession.paused = true;
    try {
      activeSession.ffmpegProc?.stdout?.pause();
    } catch {
      // ignore
    }
    for (const worker of activeSession.workers.values()) {
      sendWorkerCmd(worker, 'ACTION=PAUSE');
    }
  } else {
    activeSession.paused = false;
    const leadMsList = Array.from(activeSession.workers.values())
      .filter((w) => !w.exited)
      .map((w) => Math.max(w.leadMs, w.warmLeadMs));
    const startUnixMs = computeAirPlaySyncStartUnixMs({
      nowMs: Date.now(),
      readyAtUnixMsList: [],
      leadMsList,
      configuredLatencyMs: AIRPLAY_SYNC_LATENCY_MS,
      isResume: true,
    });
    activeSession.startedAtMs = startUnixMs;
    try {
      activeSession.ffmpegProc?.stdout?.resume();
    } catch {
      // ignore
    }
    for (const worker of activeSession.workers.values()) {
      sendWorkerCmd(worker, `START_UNIX_MS=${startUnixMs}\nACTION=PLAY`);
    }
  }
  return true;
}

export async function startAirPlaySyncPlayback(params: {
  lanIp: string;
  ffmpegBin: string;
  inputSource: string;
  isRadio: boolean;
  startSec?: number;
  targets: AirPlaySyncTarget[];
  track: AudioZoneTrackSnapshot;
  signalPath: SignalPathSummary;
  onNaturalEnd?: () => void;
  onDesyncDetected?: (reason: string) => void;
}): Promise<{ startedAtUnixMs: number; activeMemberIds: string[] }> {
  const binaryPath = resolveCliairplayBinary();
  if (!binaryPath) {
    throw new Error('Motorul AirPlay 2 Multi-Room (cliairplay) nu este instalat pe QNAP.');
  }
  if (params.targets.length < 2) {
    throw new Error('Grupul AirPlay 2 necesită cel puțin 2 boxe active.');
  }

  // Stop any previous sync session while keeping PTP daemon warm if same LAN IP
  stopAirPlaySyncPlayback(false);
  await ensurePtpDaemon(binaryPath, params.lanIp);

  const sessionId = `ap2_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const workers = new Map<string, AirPlayMemberWorker>();

  const session: NonNullable<typeof activeSession> = {
    id: sessionId,
    lanIp: params.lanIp,
    ffmpegProc: null,
    workers,
    track: params.track,
    signalPath: params.signalPath,
    isRadio: params.isRadio,
    paused: false,
    stoppedByUser: false,
    startedAtMs: 0,
    elapsedOffsetSec: Math.max(0, Math.floor(params.startSec || 0)),
    desyncReported: false,
    skewLogged: false,
    onNaturalEnd: params.onNaturalEnd,
    onDesyncDetected: params.onDesyncDetected,
  };
  activeSession = session;

  const inspectPostStartSkew = () => {
    if (activeSession !== session || session.stoppedByUser || session.paused) return;
    const alive = Array.from(session.workers.values()).filter((w) => !w.exited);
    if (alive.length < 2) return;
    const allStarted = alive.every((w) => w.startedAtUnixMs > 0);
    if (!allStarted) return;

    const summary = computeAirPlaySyncSkewSummary(
      alive.map((w) => ({
        startedAtUnixMs: w.startedAtUnixMs,
        timingMode: w.timingMode,
        reanchors: w.reanchors,
      }))
    );

    if (!session.skewLogged) {
      session.skewLogged = true;
      const details = alive
        .map(
          (w) =>
            `${w.target.name}(${w.timingMode}${w.bufferedMode ? '/buf' : '/rt'},render=${w.deviceRenderMs}ms,off=${clampSpeakerSyncOffsetMs(w.target.syncOffsetMs)}ms,delay=${w.appliedDelayMs}ms,at=${w.startedAtUnixMs})`
        )
        .join(' + ');
      console.log(
        `[AirPlaySync] Sync verified: timing=${summary.timingMode} maxSkewMs=${summary.maxSkewMs}ms reanchors=${summary.totalReanchors} -> ${details}`
      );
    }

    if (
      !session.desyncReported &&
      summary.maxSkewMs > 25 &&
      typeof session.onDesyncDetected === 'function'
    ) {
      session.desyncReported = true;
      session.onDesyncDetected(`skew=${summary.maxSkewMs}ms`);
    }
  };

  // 1. Spawn one cliairplay worker per target speaker sharing the QNAP PTP grandmaster clock
  params.targets.forEach((target, idx) => {
    const pipePath = path.join(os.tmpdir(), `filmio_${sessionId}_${idx}.pipe`);
    createFifoSafe(pipePath);

    const initVol = target.muted ? 0 : Math.max(0, Math.min(100, Math.round(target.volume)));
    const args = [
      '--protocol',
      'airplay2',
      '--ap2-native',
      '--port',
      String(target.port || 7000),
      '--latency',
      String(AIRPLAY_SYNC_LATENCY_MS),
      '--ptp',
      '--ptp-shared',
      '--samplerate',
      String(PCM_SAMPLE_RATE_HZ),
      '--bitdepth',
      '16',
      '--channels',
      '2',
      '--client-name',
      'Filmio',
      '--volume',
      String(initVol),
      '--cmdpipe',
      pipePath,
      '--debug',
      '2',
    ];
    if (params.lanIp) {
      args.push('--if', params.lanIp);
    }
    args.push(target.ip);

    const proc = spawn(binaryPath, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const worker: AirPlayMemberWorker = {
      target: {
        ...target,
        syncOffsetMs: clampSpeakerSyncOffsetMs(target.syncOffsetMs),
      },
      pipePath,
      pipeFd: null,
      proc,
      connected: false,
      clockReady: false,
      audioBuffered: false,
      timingMode: 'unknown',
      bufferedMode: false,
      leadMs: AIRPLAY_SYNC_LATENCY_MS,
      warmLeadMs: AIRPLAY_SYNC_LATENCY_MS,
      deviceRenderMs: 0,
      appliedDelayMs: 0,
      readyAtUnixMs: 0,
      startedAtUnixMs: 0,
      reanchors: 0,
      exited: false,
      backpressured: false,
      backpressureSinceMs: 0,
      lastError: null,
    };

    try {
      worker.pipeFd = fs.openSync(
        pipePath,
        fs.constants.O_RDWR | fs.constants.O_NONBLOCK
      );
    } catch {
      worker.pipeFd = null;
    }

    const handleLogChunk = (chunk: Buffer) => {
      const lines = chunk.toString('utf8').split(/\r?\n/);
      for (const line of lines) {
        if (!line) continue;
        if (line.includes('[STATUS] route')) {
          const timingMatch = /\btiming=(ptp|ntp)\b/i.exec(line);
          if (timingMatch) {
            worker.timingMode = timingMatch[1].toLowerCase() === 'ptp' ? 'ptp' : 'ntp';
          }
          const bufMatch = /\bbuffered=(\d+)/i.exec(line);
          if (bufMatch) {
            worker.bufferedMode = bufMatch[1] === '1';
          }
        }
        if (line.includes('[STATUS] latency')) {
          const leadMatch = /\blead_ms=(\d+)/i.exec(line);
          const renderMatch = /\bdevice_render_ms=(\d+)/i.exec(line);
          const warmMatch = /\bwarm_lead_ms=(\d+)/i.exec(line);
          if (leadMatch) worker.leadMs = Number(leadMatch[1]) || worker.leadMs;
          if (renderMatch) worker.deviceRenderMs = Number(renderMatch[1]) || 0;
          if (warmMatch) worker.warmLeadMs = Number(warmMatch[1]) || worker.warmLeadMs;
        }
        if (line.includes('[STATUS] connected')) {
          worker.connected = true;
        }
        if (line.includes('[STATUS] audio buffered_ms=')) {
          worker.audioBuffered = true;
        }
        if (line.includes('[STATUS] clock_ready')) {
          const modeMatch = /\bmode=(ptp|ntp)\b/i.exec(line);
          if (modeMatch) {
            worker.timingMode = modeMatch[1].toLowerCase() === 'ptp' ? 'ptp' : 'ntp';
          }
          const stateMatch = /\bstate=([a-z]+)/i.exec(line);
          const readyAtMatch = /\bready_at_unix_ms=(\d+)/i.exec(line);
          if (readyAtMatch) {
            const val = Number(readyAtMatch[1]);
            if (Number.isFinite(val) && val > 0) worker.readyAtUnixMs = val;
          }
          if (stateMatch && (stateMatch[1] === 'ready' || modeMatch?.[1].toLowerCase() === 'ntp')) {
            worker.clockReady = true;
          }
        }
        if (line.includes('[STATUS] started')) {
          const atMatch = /\bat_unix_ms=(\d+)/i.exec(line);
          if (atMatch) {
            worker.startedAtUnixMs = Number(atMatch[1]) || 0;
            inspectPostStartSkew();
          }
        }
        if (line.includes('[STATUS] anchor_corrected')) {
          const atMatch = /\bat_unix_ms=(\d+)/i.exec(line);
          if (atMatch) {
            worker.startedAtUnixMs = Number(atMatch[1]) || worker.startedAtUnixMs;
          }
          console.warn(`[AirPlaySync] ${worker.target.name} ${line.trim()}`);
          inspectPostStartSkew();
        }
        if (line.includes('[STATUS] REANCHOR')) {
          worker.reanchors += 1;
          const shiftedMatch = /\bshifted_frames=(\d+)/i.exec(line);
          const shiftedFrames = shiftedMatch ? Number(shiftedMatch[1]) || 0 : 0;
          console.warn(
            `[AirPlaySync] ${worker.target.name} REANCHOR shifted_frames=${shiftedFrames} (count=${worker.reanchors})`
          );
          if (
            !session.desyncReported &&
            shiftedFrames > 661 && // > 15ms acoustic shift
            typeof session.onDesyncDetected === 'function'
          ) {
            session.desyncReported = true;
            session.onDesyncDetected(`reanchor=${worker.target.name}:${shiftedFrames}f`);
          }
        }
        if (
          /\b(error|failed|refused|stalled)\b/i.test(line) &&
          !line.includes('metadata SET_PARAMETER -> status 500')
        ) {
          worker.lastError = line.slice(0, 180);
        }
      }
    };

    proc.stdout?.on('data', handleLogChunk);
    proc.stderr?.on('data', handleLogChunk);
    proc.stdin?.on('error', () => {
      // Broken pipe when speaker disconnects
    });
    proc.on('exit', () => {
      worker.exited = true;
      worker.backpressured = false;
      unlinkSafe(worker.pipePath);
    });
    proc.on('error', (err) => {
      worker.exited = true;
      worker.lastError = err.message;
    });

    workers.set(target.zoneId, worker);
  });

  // 2. Phase A: Wait briefly for RTSP SETUP + [STATUS] latency (device_render_ms) + [STATUS] connected
  // BEFORE piping audio so we can prepend exact sample-aligned acoustic delay compensation!
  const connectDeadline = Date.now() + 4500;
  while (Date.now() < connectDeadline) {
    if (activeSession !== session || session.stoppedByUser) {
      throw new Error('Redarea sincronizată a fost oprită.');
    }
    const alive = Array.from(workers.values()).filter((w) => !w.exited);
    if (alive.length === 0) {
      const reasons = Array.from(workers.values())
        .map((w) => `${w.target.name}: ${w.lastError || 'conexiune închisă'}`)
        .join('; ');
      stopAirPlaySyncPlayback(true);
      throw new Error(`Boxele AirPlay 2 nu au putut fi conectate (${reasons}).`);
    }
    if (alive.every((w) => w.connected)) break;
    await new Promise((r) => setTimeout(r, 80));
  }

  // 3. Register backpressure drain listeners BEFORE writing any PCM / acoustic delay prefix
  const checkResumeFfmpeg = () => {
    if (!session.ffmpegProc || session.paused || session.stoppedByUser) return;
    const now = Date.now();
    const playbackRunning = session.startedAtMs > 0 && now > session.startedAtMs + 8000;
    let stillBackpressured = false;
    for (const w of session.workers.values()) {
      if (w.exited) continue;
      if (w.backpressured) {
        // During initial handshake/pre-buffer, NEVER bypass backpressure (cliairplay intentionally
        // holds stdin until ACTION=START). Once playing, evict a truly stalled speaker (>10s)
        // cleanly instead of dropping chunks and desyncing the remaining speakers!
        if (playbackRunning && now - w.backpressureSinceMs > 10_000) {
          console.warn(
            `[AirPlaySync] Evicting stalled speaker ${w.target.name} (stdin backpressured > 10s) to preserve group sync`
          );
          closeWorker(w, false);
        } else {
          stillBackpressured = true;
        }
      }
    }
    if (!stillBackpressured) {
      try {
        session.ffmpegProc.stdout?.resume();
      } catch {
        // ignore
      }
    }
  };

  for (const w of workers.values()) {
    w.proc.stdin?.on('drain', () => {
      w.backpressured = false;
      checkResumeFfmpeg();
    });
  }

  // Apply sample-exact acoustic delay compensation (hardware deviceRenderMs + user syncOffsetMs)
  const aliveForDelay = Array.from(workers.values()).filter((w) => !w.exited);
  const delayPlan = computeNormalizedSpeakerDelayBytes(
    aliveForDelay.map((w) => ({
      zoneId: w.target.zoneId,
      syncOffsetMs: w.target.syncOffsetMs,
      deviceRenderMs: w.deviceRenderMs,
    })),
    PCM_SAMPLE_RATE_HZ,
    PCM_BYTES_PER_FRAME
  );
  for (const w of aliveForDelay) {
    const plan = delayPlan[w.target.zoneId];
    w.appliedDelayMs = plan?.appliedDelayMs || 0;
    if (plan && plan.delayBytes > 0 && w.proc.stdin && !w.proc.stdin.destroyed) {
      try {
        const ok = w.proc.stdin.write(Buffer.alloc(plan.delayBytes));
        if (!ok) {
          w.backpressured = true;
          w.backpressureSinceMs = Date.now();
        }
      } catch {
        closeWorker(w, false);
      }
    }
  }

  // 4. Spawn single FFmpeg PCM decoder and fan out strictly 4-byte-aligned 44.1kHz s16le stereo PCM
  const ffArgs: string[] = ['-loglevel', 'error'];
  if (/^https?:\/\//i.test(params.inputSource)) {
    ffArgs.push(
      '-reconnect',
      '1',
      '-reconnect_streamed',
      '1',
      '-reconnect_delay_max',
      '5',
      '-user_agent',
      'Filmio-HiFi-Core/1.0'
    );
  }
  const seekSec = !params.isRadio ? Math.max(0, Math.floor(params.startSec || 0)) : 0;
  if (seekSec > 1) {
    ffArgs.push('-ss', String(seekSec));
  }
  ffArgs.push(
    '-i',
    params.inputSource,
    '-vn',
    '-af',
    'aresample=async=1:first_pts=0',
    '-f',
    's16le',
    '-acodec',
    'pcm_s16le',
    '-ar',
    String(PCM_SAMPLE_RATE_HZ),
    '-ac',
    '2',
    'pipe:1'
  );

  const ff = spawn(params.ffmpegBin, ffArgs, {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  session.ffmpegProc = ff;

  let pcmCarry: Uint8Array = new Uint8Array(0);
  ff.stdout?.on('data', (chunk: Buffer) => {
    if (activeSession !== session || session.stoppedByUser) return;
    const { aligned, nextCarry } = alignPcmFrameChunk(pcmCarry, chunk, PCM_BYTES_PER_FRAME);
    pcmCarry = nextCarry;
    if (aligned.length === 0) return;

    const frameBuf = Buffer.isBuffer(aligned)
      ? aligned
      : Buffer.from(aligned.buffer, aligned.byteOffset, aligned.byteLength);

    let needsPause = false;
    const now = Date.now();
    for (const w of session.workers.values()) {
      if (w.exited || !w.proc.stdin || w.proc.stdin.destroyed) continue;
      try {
        const ok = w.proc.stdin.write(frameBuf);
        if (!ok) {
          if (!w.backpressured) {
            w.backpressured = true;
            w.backpressureSinceMs = now;
          }
          needsPause = true;
        }
      } catch {
        // NEVER silently drop a PCM chunk for one speaker while continuing — evict broken worker cleanly
        closeWorker(w, false);
      }
    }
    if (needsPause) {
      try {
        ff.stdout?.pause();
      } catch {
        // ignore
      }
    }
  });

  ff.on('close', (code) => {
    if (activeSession !== session || session.stoppedByUser) return;
    // Close worker stdin so buffered audio drains cleanly to EOF
    for (const w of session.workers.values()) {
      try {
        w.proc.stdin?.end();
      } catch {
        // ignore
      }
    }
    if (code === 0 && !session.isRadio && !session.paused && typeof session.onNaturalEnd === 'function') {
      const cb = session.onNaturalEnd;
      setTimeout(() => {
        if (activeSession === session && !session.stoppedByUser && !session.paused) {
          cb();
        }
      }, 1500).unref();
    }
  });

  // 5. Phase B: Wait for ALL healthy members to settle PTP clock + buffer first PCM frames
  const readyDeadline = Date.now() + 9000;
  while (Date.now() < readyDeadline) {
    if (activeSession !== session || session.stoppedByUser) {
      throw new Error('Redarea sincronizată a fost oprită.');
    }
    const alive = Array.from(workers.values()).filter((w) => !w.exited);
    if (alive.length === 0) {
      const reasons = Array.from(workers.values())
        .map((w) => `${w.target.name}: ${w.lastError || 'conexiune închisă'}`)
        .join('; ');
      stopAirPlaySyncPlayback(true);
      throw new Error(`Boxele AirPlay 2 nu au putut fi conectate (${reasons}).`);
    }
    const allConnected = alive.every((w) => w.connected);
    const allClocksReady = alive.every((w) => w.clockReady);
    const allBuffered = alive.every((w) => w.audioBuffered);
    if (allConnected && allClocksReady && allBuffered) break;
    await new Promise((r) => setTimeout(r, 100));
  }

  const fullyReadyMembers = Array.from(workers.values()).filter(
    (w) => !w.exited && w.connected && w.clockReady && w.audioBuffered
  );
  const connectedMembers = Array.from(workers.values()).filter((w) => !w.exited && w.connected);
  const readyMembers =
    fullyReadyMembers.length >= 2 || fullyReadyMembers.length === connectedMembers.length
      ? fullyReadyMembers
      : connectedMembers;

  if (readyMembers.length === 0) {
    const reasons = Array.from(workers.values())
      .map((w) => `${w.target.name}: ${w.lastError || 'timeout AirPlay 2'}`)
      .join('; ');
    stopAirPlaySyncPlayback(true);
    throw new Error(`Nu am putut sincroniza boxele prin AirPlay 2 (${reasons}).`);
  }

  const hasColdClockMember = readyMembers.some((w) => !w.clockReady || !w.audioBuffered);
  if (hasColdClockMember) {
    console.warn(
      `[AirPlaySync] Launching with cold-clock safety margin (+700ms): ${readyMembers
        .map((w) => `${w.target.name}(clk=${w.clockReady},buf=${w.audioBuffered})`)
        .join(', ')}`
    );
  }

  // 6. Broadcast identical wall-clock START_UNIX_MS safely past slowest PTP clock AND buffer lead depth
  const startUnixMs = computeAirPlaySyncStartUnixMs({
    nowMs: Date.now(),
    readyAtUnixMsList: readyMembers.map((w) => w.readyAtUnixMs),
    leadMsList: readyMembers.map((w) => Math.max(w.leadMs, w.warmLeadMs)),
    configuredLatencyMs: AIRPLAY_SYNC_LATENCY_MS,
    isResume: false,
    extraColdClockMarginMs: hasColdClockMember ? 700 : 0,
  });

  const metaLines = [
    `TITLE=${sanitizeMetaValue(params.track.title)}`,
    `ARTIST=${sanitizeMetaValue(params.track.artist || 'Filmio')}`,
    `ALBUM=${sanitizeMetaValue(params.track.album || 'Filmio Hi-Fi')}`,
    `DURATION=${params.isRadio ? 0 : Math.max(0, Math.round(params.track.durationSec || 0))}`,
    'ACTION=SENDMETA',
    `START_UNIX_MS=${startUnixMs}`,
    'ACTION=START',
  ].join('\n');

  for (const w of readyMembers) {
    sendWorkerCmd(w, metaLines);
  }
  session.startedAtMs = startUnixMs;

  console.log(
    `[AirPlaySync] Synchronized AirPlay 2 PTP playback anchored at ${startUnixMs} (latency=${AIRPLAY_SYNC_LATENCY_MS}ms) for "${params.track.title}" -> ${readyMembers
      .map(
        (w) =>
          `${w.target.name} (${w.target.ip}, ${w.timingMode}${w.bufferedMode ? '/buf' : ''}, render=${w.deviceRenderMs}ms, delay=${w.appliedDelayMs}ms)`
      )
      .join(' + ')}`
  );

  return {
    startedAtUnixMs: startUnixMs,
    activeMemberIds: readyMembers.map((w) => w.target.zoneId),
  };
}

export function buildAirPlayTargetsFromZones(
  zones: readonly AudioZoneInfo[],
  syncOffsetsByZoneId?: Readonly<Record<string, number>>
): AirPlaySyncTarget[] {
  return zones
    .filter((z) => z.online && (z.kind === 'devialet' || z.kind === 'sonos'))
    .map((z) => ({
      zoneId: z.id,
      name: z.name,
      ip: z.ip,
      port: 7000,
      volume: z.volume,
      muted: z.muted,
      syncOffsetMs: clampSpeakerSyncOffsetMs(
        syncOffsetsByZoneId ? syncOffsetsByZoneId[z.id] : z.syncOffsetMs
      ),
    }));
}
