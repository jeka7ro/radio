/**
 * Pure seek & media-key helpers shared by VodNativeHlsPlayer so initial resume
 * never overrides an explicit user seek and server seek URLs never accumulate
 * duplicate `start=` / `audio=` query parameters.
 */

export function normalizeVodMediaKey(
  season: number,
  episode: number,
  hlsUrl?: string,
  dashUrl?: string
): string {
  const normalizedHls = (hlsUrl || '')
    .replace(/([?&])(subLang|subIdx)=[^&]*/gi, '$1')
    .replace(/\?&+/g, '?')
    .replace(/&{2,}/g, '&')
    .replace(/[?&]+$/, '');
  return `${season}_${episode}_${normalizedHls}_${dashUrl || ''}`;
}

export function buildFileListSeekUrl(
  rawUrl: string,
  startSec: number,
  options?: {
    forcedAudioIdx?: number;
    isForeign?: boolean;
  }
): string {
  const safeStart = Math.max(0, Math.floor(Number.isFinite(startSec) ? startSec : 0));
  const forcedAudioIdx =
    typeof options?.forcedAudioIdx === 'number' ? options.forcedAudioIdx : -1;

  let clean = (rawUrl || '')
    .replace(/([?&])start=\d+/gi, '$1')
    .replace(/\?&+/g, '?')
    .replace(/&{2,}/g, '&')
    .replace(/[?&]+$/, '');

  if (forcedAudioIdx >= 0) {
    clean = clean
      .replace(/([?&])audio=\d+/gi, '$1')
      .replace(/\?&+/g, '?')
      .replace(/&{2,}/g, '&')
      .replace(/[?&]+$/, '');
  }

  if (options?.isForeign && !/[?&]orig=/i.test(clean)) {
    const sep0 = clean.includes('?') ? '&' : '?';
    clean = `${clean}${sep0}orig=1`;
  }

  const sep = clean.includes('?') ? '&' : '?';
  const audioTail = forcedAudioIdx >= 0 ? `&audio=${forcedAudioIdx}` : '';
  return `${clean}${sep}start=${safeStart}${audioTail}`;
}

export interface InitialSeekCheckInput {
  isFileListStream: boolean;
  appliedStart: boolean;
  userHasSeeked: boolean;
  targetStartSec: number;
  currentTimeSec: number;
  durationSec: number;
  isSeeking: boolean;
  readyState: number;
  lastSeekAttemptMs: number;
  nowMs: number;
  isHls: boolean;
}

export type InitialSeekAction =
  | { kind: 'none' }
  | { kind: 'mark_applied' }
  | { kind: 'seek'; targetSec: number }
  | { kind: 'wait' };

export function evaluateInitialResumeSeek(
  input: InitialSeekCheckInput
): InitialSeekAction {
  if (input.isFileListStream || input.appliedStart || input.userHasSeeked) {
    return { kind: 'none' };
  }
  if (!Number.isFinite(input.targetStartSec) || input.targetStartSec <= 5) {
    return { kind: 'none' };
  }
  if (!Number.isFinite(input.durationSec) || input.durationSec <= 10) {
    return input.currentTimeSec < input.targetStartSec - 15
      ? { kind: 'wait' }
      : { kind: 'none' };
  }

  const clampedTarget = Math.min(
    input.targetStartSec,
    Math.max(0, input.durationSec - 5)
  );
  if (Math.abs(input.currentTimeSec - clampedTarget) <= 15) {
    if (!input.isSeeking && input.readyState >= 2) {
      return { kind: 'mark_applied' };
    }
    return { kind: 'wait' };
  }

  const cooldownMs = input.isHls ? 4000 : 2500;
  if (input.lastSeekAttemptMs <= 0 || input.nowMs - input.lastSeekAttemptMs >= cooldownMs) {
    return { kind: 'seek', targetSec: clampedTarget };
  }
  return { kind: 'wait' };
}

export function resolveRecoveryPositionSec(input: {
  isFileListStream: boolean;
  isSeekingFileList: boolean;
  streamOffsetSec: number;
  videoCurrentTime: number;
  videoReadyState: number;
  lastTrackedTimeSec: number;
}): number {
  if (input.isFileListStream) {
    if (input.isSeekingFileList) {
      return Math.max(0, Math.floor(input.streamOffsetSec || 0));
    }
    const liveEff = (input.streamOffsetSec || 0) + (input.videoCurrentTime || 0);
    if (liveEff > 0 && (input.videoReadyState >= 1 || input.streamOffsetSec > 0)) {
      return Math.max(0, Math.floor(liveEff));
    }
    return Math.max(0, Math.floor(input.lastTrackedTimeSec || 0));
  }

  if (input.videoReadyState >= 1 && Number.isFinite(input.videoCurrentTime) && input.videoCurrentTime > 0) {
    return Math.max(0, Math.floor(input.videoCurrentTime));
  }
  return Math.max(0, Math.floor(input.lastTrackedTimeSec || 0));
}

/**
 * Returns true when a <video> `ended` event fired prematurely mid-episode/movie
 * (e.g. LG webOS Starfish pipeline firing EOS on a network hiccup or clamped 206 close
 * and snapping `video.currentTime` to `duration - 5` while > 3 minutes remained).
 */
export function isPrematureEndedEvent(input: {
  lastStableTimeSec: number;
  reportedCurrentTimeSec: number;
  durationSec: number;
  isUserPaused: boolean;
}): boolean {
  if (input.isUserPaused) return false;
  if (!Number.isFinite(input.durationSec) || input.durationSec <= 300) {
    return false;
  }
  const stableSec =
    Number.isFinite(input.lastStableTimeSec) && input.lastStableTimeSec > 0
      ? input.lastStableTimeSec
      : Number.isFinite(input.reportedCurrentTimeSec)
        ? input.reportedCurrentTimeSec
        : 0;
  return stableSec > 5 && input.durationSec - stableSec > 180;
}
