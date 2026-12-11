import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AudioZoneInfo,
  AudioZoneTrackSnapshot,
  SignalPathSummary,
} from './audioZonesProtocol.ts';

export interface AirPlaySyncTarget {
  zoneId: string;
  name: string;
  ip: string;
  port?: number;
  volume: number;
  muted: boolean;
}

interface AirPlayMemberWorker {
  target: AirPlaySyncTarget;
  pipePath: string;
  pipeFd: number | null;
  proc: ChildProcess;
  connected: boolean;
  clockReady: boolean;
  audioBuffered: boolean;
  readyAtUnixMs: number;
  startedAtUnixMs: number;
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
  onNaturalEnd?: () => void;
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

export function getAirPlaySyncPlaybackState(): AirPlaySyncPlaybackState {
  if (!activeSession) {
    return {
      active: false,
      paused: false,
      memberIds: [],
      track: null,
      signalPath: null,
      startedAtMs: 0,
      elapsedOffsetSec: 0,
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
    activeSession.startedAtMs = Date.now();
    try {
      activeSession.ffmpegProc?.stdout?.resume();
    } catch {
      // ignore
    }
    const startUnixMs = Date.now() + 350;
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
    onNaturalEnd: params.onNaturalEnd,
  };
  activeSession = session;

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
      '--ptp',
      '--ptp-shared',
      '--samplerate',
      '44100',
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
      target: { ...target },
      pipePath,
      pipeFd: null,
      proc,
      connected: false,
      clockReady: false,
      audioBuffered: false,
      readyAtUnixMs: 0,
      startedAtUnixMs: 0,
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
        if (line.includes('[STATUS] connected')) {
          worker.connected = true;
        }
        if (line.includes('[STATUS] audio buffered_ms=')) {
          worker.audioBuffered = true;
        }
        if (line.includes('[STATUS] clock_ready')) {
          const stateMatch = /\bstate=([a-z]+)/i.exec(line);
          const readyAtMatch = /\bready_at_unix_ms=(\d+)/i.exec(line);
          if (readyAtMatch) {
            const val = Number(readyAtMatch[1]);
            if (Number.isFinite(val) && val > 0) worker.readyAtUnixMs = val;
          }
          if (stateMatch && (stateMatch[1] === 'ready' || line.includes('mode=ntp'))) {
            worker.clockReady = true;
          }
        }
        if (line.includes('[STATUS] started')) {
          const atMatch = /\bat_unix_ms=(\d+)/i.exec(line);
          if (atMatch) worker.startedAtUnixMs = Number(atMatch[1]) || 0;
        }
        if (/\b(error|failed|refused|stalled)\b/i.test(line) && !line.includes('metadata SET_PARAMETER -> status 500')) {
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

  // 2. Spawn single FFmpeg PCM decoder and fan out identical 44.1kHz s16le stereo PCM to all members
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
    '-f',
    's16le',
    '-acodec',
    'pcm_s16le',
    '-ar',
    '44100',
    '-ac',
    '2',
    'pipe:1'
  );

  const ff = spawn(params.ffmpegBin, ffArgs, {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  session.ffmpegProc = ff;

  const checkResumeFfmpeg = () => {
    if (!session.ffmpegProc || session.paused || session.stoppedByUser) return;
    const now = Date.now();
    let stillBackpressured = false;
    for (const w of session.workers.values()) {
      if (w.exited) continue;
      if (w.backpressured) {
        // Safety guard: never allow one dead speaker to freeze the entire multi-room group > 6s
        if (now - w.backpressureSinceMs > 6000) {
          w.backpressured = false;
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

  ff.stdout?.on('data', (chunk: Buffer) => {
    if (activeSession !== session || session.stoppedByUser) return;
    let needsPause = false;
    const now = Date.now();
    for (const w of session.workers.values()) {
      if (w.exited || !w.proc.stdin || w.proc.stdin.destroyed) continue;
      try {
        const ok = w.proc.stdin.write(chunk);
        if (!ok) {
          if (!w.backpressured) {
            w.backpressured = true;
            w.backpressureSinceMs = now;
          }
          needsPause = true;
        }
      } catch {
        // ignore broken pipe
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
    if (code === 0 && !session.isRadio && typeof session.onNaturalEnd === 'function') {
      const cb = session.onNaturalEnd;
      setTimeout(() => {
        if (activeSession === session && !session.stoppedByUser) {
          cb();
        }
      }, 1500).unref();
    }
  });

  // 3. Wait for all healthy members to connect + settle PTP clock + buffer first PCM frames
  const readyDeadline = Date.now() + 6500;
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
    await new Promise((r) => setTimeout(r, 120));
  }

  const readyMembers = Array.from(workers.values()).filter((w) => !w.exited && w.connected);
  if (readyMembers.length === 0) {
    const reasons = Array.from(workers.values())
      .map((w) => `${w.target.name}: ${w.lastError || 'timeout AirPlay 2'}`)
      .join('; ');
    stopAirPlaySyncPlayback(true);
    throw new Error(`Nu am putut sincroniza boxele prin AirPlay 2 (${reasons}).`);
  }

  // 4. Broadcast identical wall-clock START_UNIX_MS to every speaker simultaneously!
  const maxReadyAt = readyMembers.reduce((acc, w) => Math.max(acc, w.readyAtUnixMs || 0), 0);
  const startUnixMs = Math.max(Date.now() + 850, maxReadyAt > 0 ? maxReadyAt + 250 : 0);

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
    `[AirPlaySync] Synchronized AirPlay 2 PTP playback started at ${startUnixMs} for "${params.track.title}" -> ${readyMembers
      .map((w) => `${w.target.name} (${w.target.ip})`)
      .join(' + ')}`
  );

  return {
    startedAtUnixMs: startUnixMs,
    activeMemberIds: readyMembers.map((w) => w.target.zoneId),
  };
}

export function buildAirPlayTargetsFromZones(zones: readonly AudioZoneInfo[]): AirPlaySyncTarget[] {
  return zones
    .filter((z) => z.online && (z.kind === 'devialet' || z.kind === 'sonos'))
    .map((z) => ({
      zoneId: z.id,
      name: z.name,
      ip: z.ip,
      port: 7000,
      volume: z.volume,
      muted: z.muted,
    }));
}
