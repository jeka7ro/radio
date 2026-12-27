/**
 * Filmio Super Sync Engine — sub-50ms multi-device playback synchronization
 * (e.g. LG Smart TV <-> iPad / iPhone / Mac simultaneously over QNAP LAN SSE).
 *
 * Pure, side-effect-free math helpers so clock calibration, target projection,
 * and 4-zone Phase-Locked Loop (PLL) drift correction are 100% unit-testable.
 */

import type { RemoteDeviceState } from './remoteControlProtocol.ts';

export interface WatchSyncAnchor {
  /** Exact floating-point media playback position in seconds (millisecond precision) */
  mediaTimeSec: number;
  /** Unified server wallclock timestamp (ms) when mediaTimeSec was sampled */
  serverAtMs: number;
  /** True when the leader playback is paused */
  paused: boolean;
  /** True when the leader player is actively buffering/waiting */
  buffering: boolean;
  /** Leader playback rate (normally 1.0) */
  playbackRate: number;
  /** For Live TV: distance in seconds behind the HLS live seekable edge (works identically across hls.js & Safari AVFoundation) */
  liveEdgeLatencySec?: number;
  /** Exact active VOD server ('filelist_torrent' | 'kinogram_hls') so follower opens identical timeline */
  activeServer?: string;
  /** Exact active FileList/Kinozal torrentId so follower opens identical file/duration */
  activeTorrentId?: number;
  /** Live TV archive programme start/stop (ms) when leader is watching TV Archive */
  archiveProgramStart?: number;
  archiveProgramStop?: number;
  archiveProgramTitle?: string;
  /** Monotonic sequence counter incremented on every tick/seek/play/pause */
  seq: number;
  /** True when synthesized from integer vod.currentTime (older TV tab without sync_tick) -> uses gentler deadband & thresholds */
  isCoarseFallback?: boolean;
}

export interface ClockPingSample {
  /** Local Date.now() immediately before request */
  clientSentMs: number;
  /** Server Date.now() reported in response */
  serverTimeMs: number;
  /** Local Date.now() immediately after response */
  clientRecvMs: number;
}

export interface ClockCalibrationResult {
  /** Offset to add to local Date.now() to obtain unified server clock: serverNow = localNow + offsetMs */
  offsetMs: number;
  /** Best observed round-trip latency in milliseconds */
  bestRttMs: number;
}

/**
 * NTP-style lowest-RTT clock offset estimator.
 * Picking the minimum RTT sample eliminates transient Wi-Fi queuing spikes and achieves ±3-8ms accuracy on LAN.
 */
export function estimateClockOffsetFromSamples(
  samples: ClockPingSample[]
): ClockCalibrationResult {
  const valid = samples.filter(
    (s) =>
      Number.isFinite(s.clientSentMs) &&
      Number.isFinite(s.serverTimeMs) &&
      Number.isFinite(s.clientRecvMs) &&
      s.clientRecvMs >= s.clientSentMs &&
      s.serverTimeMs > 0
  );
  if (valid.length === 0) {
    return { offsetMs: 0, bestRttMs: 0 };
  }

  let best = valid[0];
  let bestRtt = Math.max(0, best.clientRecvMs - best.clientSentMs);
  for (let i = 1; i < valid.length; i += 1) {
    const rtt = Math.max(0, valid[i].clientRecvMs - valid[i].clientSentMs);
    if (rtt < bestRtt) {
      best = valid[i];
      bestRtt = rtt;
    }
  }
  const midpointLocalMs = best.clientSentMs + bestRtt / 2;
  return {
    offsetMs: Math.round(best.serverTimeMs - midpointLocalMs),
    bestRttMs: Math.round(bestRtt),
  };
}

/**
 * Projects the leader's exact media playback timestamp at `nowServerMs`.
 * Caps forward extrapolation to 12s so a disconnected/stale leader never runs away.
 */
export function projectLeaderMediaTimeSec(
  anchor: WatchSyncAnchor,
  nowServerMs: number
): number {
  const baseTime = Math.max(0, Number(anchor.mediaTimeSec) || 0);
  if (anchor.paused || anchor.buffering) {
    return baseTime;
  }
  const rawElapsedSec = (nowServerMs - anchor.serverAtMs) / 1000;
  const clampedElapsedSec = Math.max(-0.5, Math.min(12, rawElapsedSec));
  const rate =
    Number.isFinite(anchor.playbackRate) && anchor.playbackRate > 0.25 && anchor.playbackRate <= 3
      ? anchor.playbackRate
      : 1;
  return Math.max(0, baseTime + clampedElapsedSec * rate);
}

export type WatchSyncLockState =
  | 'locked'
  | 'adjusting'
  | 'seeking'
  | 'paused_with_leader'
  | 'buffering_with_leader';

export interface WatchSyncDecision {
  /** Should follower video be paused? */
  shouldPause: boolean;
  /** Should follower trigger play()? */
  shouldPlay: boolean;
  /** If non-null, follower should hard-seek to this exact timestamp (seconds) */
  seekToSec: number | null;
  /** Target playbackRate for smooth pitch-preserved PLL lock */
  targetPlaybackRate: number;
  /** Signed drift in milliseconds (positive = follower behind leader, negative = follower ahead) */
  driftMs: number;
  /** Human-readable lock status for Super Sync HUD */
  lockState: WatchSyncLockState;
}

export interface ComputeVodSyncParams {
  anchor: WatchSyncAnchor;
  nowServerMs: number;
  followerTimeSec: number;
  followerPaused: boolean;
  followerDurationSec?: number;
  lastHardSeekAtMs: number;
  nowLocalMs: number;
  forceSnap?: boolean;
  /** Seek decode lead compensation in seconds (default 0.22s) */
  seekLeadCompSec?: number;
}

const DEADBAND_SEC = 0.06; // ±60ms imperceptible A/V sync lock
const COARSE_DEADBAND_SEC = 0.45; // ±450ms when leader only reports integer seconds
const MICRO_PLL_LIMIT_SEC = 0.45;
const HARD_SEEK_THRESHOLD_SEC = 2.2;
const COARSE_HARD_SEEK_THRESHOLD_SEC = 3.8;
const HARD_SEEK_COOLDOWN_MS = 3500;

/**
 * 4-zone Phase-Locked Loop (PLL) for VOD & TV Archive synchronization:
 * 1) |drift| <= 60ms   -> LOCKED at exact leader playbackRate (1.0)
 * 2) 60ms..450ms       -> invisible micro-PLL pitch-preserved rate trim (0.94..1.06x)
 * 3) 450ms..2200ms     -> smooth rapid catch-up rate trim (0.86..1.16x) without rebuffer seek
 * 4) > 2200ms or snap  -> immediate seek with decode lead compensation + cooldown
 * When `anchor.isCoarseFallback` is true (leader running older tab with integer seconds),
 * widens deadband to ±450ms and hard-seek threshold to 3.8s so playback never stutters or loops.
 */
export function computeVodWatchSyncDecision(
  params: ComputeVodSyncParams
): WatchSyncDecision {
  const {
    anchor,
    nowServerMs,
    followerTimeSec,
    followerPaused,
    followerDurationSec,
    lastHardSeekAtMs,
    nowLocalMs,
    forceSnap = false,
    seekLeadCompSec = 0.12,
  } = params;

  const isCoarse = Boolean(anchor.isCoarseFallback);
  const deadbandSec = isCoarse ? COARSE_DEADBAND_SEC : DEADBAND_SEC;
  const hardSeekThresholdSec = isCoarse
    ? COARSE_HARD_SEEK_THRESHOLD_SEC
    : HARD_SEEK_THRESHOLD_SEC;

  const leaderRate =
    Number.isFinite(anchor.playbackRate) && anchor.playbackRate > 0.25 && anchor.playbackRate <= 3
      ? anchor.playbackRate
      : 1;

  let targetSec = projectLeaderMediaTimeSec(anchor, nowServerMs);
  if (
    typeof followerDurationSec === 'number' &&
    Number.isFinite(followerDurationSec) &&
    followerDurationSec > 2
  ) {
    targetSec = Math.min(targetSec, Math.max(0, followerDurationSec - 0.5));
  }

  const driftSec = targetSec - Math.max(0, followerTimeSec || 0);
  const driftMs = Math.round(driftSec * 1000);
  const absDrift = Math.abs(driftSec);
  const canHardSeek = forceSnap || nowLocalMs - lastHardSeekAtMs >= HARD_SEEK_COOLDOWN_MS;

  // Leader paused or buffering -> hold exact same frame on follower
  if (anchor.paused || anchor.buffering) {
    const needSnap = absDrift > (isCoarse ? 1.2 : 0.25) && canHardSeek;
    return {
      shouldPause: !followerPaused,
      shouldPlay: false,
      seekToSec: needSnap ? targetSec : null,
      targetPlaybackRate: leaderRate,
      driftMs,
      lockState: anchor.buffering ? 'buffering_with_leader' : 'paused_with_leader',
    };
  }

  // Hard snap for large jumps or manual Re-sync
  if (
    (absDrift > hardSeekThresholdSec || (forceSnap && absDrift > (isCoarse ? 0.9 : 0.25))) &&
    canHardSeek
  ) {
    const compensated =
      typeof followerDurationSec === 'number' &&
      Number.isFinite(followerDurationSec) &&
      followerDurationSec > 2
        ? Math.min(targetSec + seekLeadCompSec, Math.max(0, followerDurationSec - 0.5))
        : targetSec + seekLeadCompSec;
    return {
      shouldPause: false,
      shouldPlay: followerPaused,
      seekToSec: Math.max(0, compensated),
      targetPlaybackRate: leaderRate,
      driftMs,
      lockState: 'seeking',
    };
  }

  // Locked inside deadband
  if (absDrift <= deadbandSec) {
    return {
      shouldPause: false,
      shouldPlay: followerPaused,
      seekToSec: null,
      targetPlaybackRate: leaderRate,
      driftMs,
      lockState: 'locked',
    };
  }

  // Smooth pitch-preserved PLL rate adjustment
  const targetRate =
    absDrift <= MICRO_PLL_LIMIT_SEC
      ? Math.max(0.94, Math.min(1.06, Number((leaderRate + driftSec * 0.22).toFixed(3))))
      : Math.max(0.86, Math.min(1.16, Number((leaderRate + driftSec * 0.3).toFixed(3))));

  return {
    shouldPause: false,
    shouldPlay: followerPaused,
    seekToSec: null,
    targetPlaybackRate: targetRate,
    driftMs,
    lockState: 'adjusting',
  };
}

/**
 * Synthesizes a rolling WatchSyncAnchor from standard RemoteDeviceState when the leader device
 * hasn't reloaded the high-precision sync_tick bundle yet (`device.syncAnchor == null`).
 * Prevents stale-anchor looping while still keeping smooth playback synchronization.
 */
export function resolveEffectiveLeaderAnchor(
  device: RemoteDeviceState,
  prevAnchor: WatchSyncAnchor | null,
  fallbackServerNowMs: number
): WatchSyncAnchor | null {
  if (device.syncAnchor) {
    if (
      prevAnchor &&
      !prevAnchor.isCoarseFallback &&
      device.syncAnchor.seq < prevAnchor.seq
    ) {
      return prevAnchor;
    }
    return { ...device.syncAnchor, isCoarseFallback: false };
  }

  if (device.mode === 'vod' && device.vod) {
    const rawIntSec = Math.max(0, Number(device.vod.currentTime) || 0);
    const paused = Boolean(device.vod.paused);
    const buffering = Boolean(device.vod.isLoading);
    const sampledAtMs =
      typeof device.updatedAt === 'number' && device.updatedAt > 0
        ? device.updatedAt
        : fallbackServerNowMs;

    // Avoid rewinding an already-smooth projection if the same integer second arrived again
    if (
      prevAnchor &&
      prevAnchor.isCoarseFallback &&
      prevAnchor.paused === paused &&
      prevAnchor.buffering === buffering &&
      Math.floor(prevAnchor.mediaTimeSec) === rawIntSec &&
      sampledAtMs <= prevAnchor.serverAtMs + 50
    ) {
      return prevAnchor;
    }

    return {
      // Compensate +0.45s average truncation bias of Math.floor(currentTime) while playing
      mediaTimeSec: paused ? rawIntSec : rawIntSec + 0.45,
      serverAtMs: sampledAtMs,
      paused,
      buffering,
      playbackRate: 1,
      activeServer: device.vod.activeServer,
      activeTorrentId: device.vod.torrents?.find((t) => t.active)?.id,
      seq: (prevAnchor?.seq || 0) + 1,
      isCoarseFallback: true,
    };
  }

  if (device.mode === 'live_tv' && device.liveTv) {
    return {
      mediaTimeSec: 0,
      serverAtMs:
        typeof device.updatedAt === 'number' && device.updatedAt > 0
          ? device.updatedAt
          : fallbackServerNowMs,
      paused: Boolean(device.liveTv.paused),
      buffering: false,
      playbackRate: 1,
      archiveProgramStart: device.liveTv.archiveProgram?.start,
      archiveProgramStop: device.liveTv.archiveProgram?.stop,
      archiveProgramTitle: device.liveTv.archiveProgram?.title,
      seq: (prevAnchor?.seq || 0) + 1,
      isCoarseFallback: true,
    };
  }

  return prevAnchor;
}

export interface ComputeLiveTvSyncParams {
  anchor: WatchSyncAnchor;
  followerCurrentTimeSec: number;
  followerSeekableStartSec: number;
  followerSeekableEndSec: number;
  followerPaused: boolean;
  lastHardSeekAtMs: number;
  nowLocalMs: number;
  forceSnap?: boolean;
}

/**
 * Live TV synchronization across heterogeneous HLS players (hls.js on LG TV/Chrome + native AVFoundation on iPad/Safari).
 * Aligns both players to the exact same distance behind the live HLS seekable edge (`liveEdgeLatencySec`).
 */
export function computeLiveTvWatchSyncDecision(
  params: ComputeLiveTvSyncParams
): WatchSyncDecision {
  const {
    anchor,
    followerCurrentTimeSec,
    followerSeekableStartSec,
    followerSeekableEndSec,
    followerPaused,
    lastHardSeekAtMs,
    nowLocalMs,
    forceSnap = false,
  } = params;

  const leaderLatency = anchor.liveEdgeLatencySec;
  if (
    typeof leaderLatency !== 'number' ||
    !Number.isFinite(leaderLatency) ||
    leaderLatency < 0 ||
    !Number.isFinite(followerSeekableEndSec) ||
    followerSeekableEndSec <= followerSeekableStartSec + 1
  ) {
    return {
      shouldPause: anchor.paused && !followerPaused,
      shouldPlay: !anchor.paused && followerPaused,
      seekToSec: null,
      targetPlaybackRate: 1,
      driftMs: 0,
      lockState: anchor.paused ? 'paused_with_leader' : 'locked',
    };
  }

  if (anchor.paused || anchor.buffering) {
    return {
      shouldPause: !followerPaused,
      shouldPlay: false,
      seekToSec: null,
      targetPlaybackRate: 1,
      driftMs: 0,
      lockState: anchor.buffering ? 'buffering_with_leader' : 'paused_with_leader',
    };
  }

  const desiredTime = Math.max(
    followerSeekableStartSec + 0.5,
    Math.min(followerSeekableEndSec - 1.0, followerSeekableEndSec - leaderLatency)
  );
  // Positive driftSec means follower is behind leader (followerCurrentTime < desiredTime)
  const driftSec = desiredTime - followerCurrentTimeSec;
  const driftMs = Math.round(driftSec * 1000);
  const absDrift = Math.abs(driftSec);
  const canHardSeek = forceSnap || nowLocalMs - lastHardSeekAtMs >= 3200;

  if ((absDrift > 1.8 || (forceSnap && absDrift > 0.35)) && canHardSeek) {
    return {
      shouldPause: false,
      shouldPlay: followerPaused,
      seekToSec: desiredTime,
      targetPlaybackRate: 1,
      driftMs,
      lockState: 'seeking',
    };
  }

  if (absDrift <= 0.08) {
    return {
      shouldPause: false,
      shouldPlay: followerPaused,
      seekToSec: null,
      targetPlaybackRate: 1,
      driftMs,
      lockState: 'locked',
    };
  }

  const targetRate = Math.max(
    0.9,
    Math.min(1.12, Number((1 + driftSec * 0.22).toFixed(3)))
  );
  return {
    shouldPause: false,
    shouldPlay: followerPaused,
    seekToSec: null,
    targetPlaybackRate: targetRate,
    driftMs,
    lockState: 'adjusting',
  };
}

/**
 * Picks the best syncable Leader device (actively playing VOD or Live TV) excluding the current device.
 * Prefers Smart TVs (e.g. LG Smart TV) over laptops/phones when multiple devices are playing.
 */
export function pickSyncableLeaderDevice(
  devices: RemoteDeviceState[],
  selfDeviceId: string,
  preferredLeaderId?: string | null
): RemoteDeviceState | null {
  const candidates = devices.filter(
    (d) =>
      d &&
      d.deviceId &&
      d.deviceId !== selfDeviceId &&
      ((d.mode === 'vod' && Boolean(d.vod?.id)) ||
        (d.mode === 'live_tv' && Boolean(d.liveTv?.id)))
  );
  if (candidates.length === 0) return null;

  if (preferredLeaderId) {
    const exact = candidates.find((d) => d.deviceId === preferredLeaderId);
    if (exact) return exact;
  }

  const score = (d: RemoteDeviceState): number => {
    let s = 0;
    if (d.deviceType === 'tv') s += 1000;
    if (d.mode === 'vod' && d.vod && !d.vod.paused) s += 300;
    if (d.mode === 'live_tv' && d.liveTv && !d.liveTv.paused) s += 250;
    if (d.syncAnchor) s += 150;
    return s;
  };

  return [...candidates].sort((a, b) => {
    const diff = score(b) - score(a);
    if (diff !== 0) return diff;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  })[0];
}

/**
 * Parses `ffmpeg -copyts -noaccurate_seek -ss <S> -i <in> -map 0:v:0 -c:v copy -frames:v 1 -f framecrc -`
 * output to extract the exact true source timestamp (seconds) of the first video keyframe emitted.
 * Handles any container timebase (MKV 1/1000, MP4 1/16000 or 1/24000, MPEG-TS 1/90000, etc.).
 */
export function parseFrameCrcFirstVideoPtsSec(stdout: string): number | null {
  if (!stdout) return null;
  let tbNum = 1;
  let tbDen = 1000;
  let hasTb = false;
  const lines = stdout.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const tbMatch = line.match(/^#tb\s+0:\s*(\d+)\s*\/\s*(\d+)/);
    if (tbMatch) {
      const n = Number(tbMatch[1]);
      const d = Number(tbMatch[2]);
      if (n > 0 && d > 0) {
        tbNum = n;
        tbDen = d;
        hasTb = true;
      }
      continue;
    }
    if (line.startsWith('#')) continue;
    const parts = line.split(',').map((p) => p.trim());
    if (parts.length >= 3 && parts[0] === '0') {
      const pts = Number(parts[2]);
      const dts = Number(parts[1]);
      const chosen = Number.isFinite(pts) ? pts : Number.isFinite(dts) ? dts : NaN;
      if (!Number.isFinite(chosen) || !hasTb) return null;
      const sec = (chosen * tbNum) / tbDen;
      return sec >= 0 && sec < 86400 ? Number(sec.toFixed(3)) : null;
    }
  }
  return null;
}
