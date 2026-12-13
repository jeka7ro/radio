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

export type VodArrowKeyDecision = 'seek' | 'osd_nav' | 'ignore';

/**
 * Decides whether ArrowLeft / ArrowRight during VOD playback should SEEK the video
 * or navigate OSD buttons.
 *
 * Rule:
 * - Default watching mode (including right when video starts, when OSD wakes passively from
 *   mouse/Magic Remote movement, or after a mouse click on an OSD button): ALWAYS `'seek'`.
 * - Explicit OSD navigation mode (`isVodOsdVisible && isOsdNavActive && isOsdButtonFocused`,
 *   entered via remote/keyboard OK/Enter or ArrowDown into OSD): `'osd_nav'`.
 * - Focused on the timeline seek slider inside OSD: ALWAYS `'seek'`.
 * - Popover menu / Episodes drawer / Info sheet / text input open: `'ignore'`.
 */
export function resolveVodArrowKeyBehavior(input: {
  key: string;
  isTextInputFocused: boolean;
  isAnyOverlayOpen: boolean;
  isVodOsdVisible: boolean;
  isOsdNavActive: boolean;
  isOsdButtonFocused: boolean;
  isTimelineSliderFocused: boolean;
}): VodArrowKeyDecision {
  if (input.key !== 'ArrowLeft' && input.key !== 'ArrowRight') {
    return 'ignore';
  }
  if (input.isTextInputFocused || input.isAnyOverlayOpen) {
    return 'ignore';
  }
  if (input.isTimelineSliderFocused) {
    return 'seek';
  }
  if (input.isVodOsdVisible && input.isOsdNavActive && input.isOsdButtonFocused) {
    return 'osd_nav';
  }
  return 'seek';
}

function parseRuntimeStringToSec(raw: string | undefined): number {
  const s = String(raw || '').trim();
  if (!s) return 0;
  const hmMatch = s.match(/^(\d{1,2}):(\d{2})$/);
  if (hmMatch) {
    return Number(hmMatch[1]) * 3600 + Number(hmMatch[2]) * 60;
  }
  const minMatch = s.match(/(\d+)\s*min/i) || s.match(/^(\d+)$/);
  if (minMatch && Number(minMatch[1]) > 5) {
    return Number(minMatch[1]) * 60;
  }
  return 0;
}

/**
 * Resolves the best duration hint (in seconds) for a VOD movie/episode, strictly preferring
 * real probed / real watched episode durations over generic series-level metadata (e.g. "30 min")
 * or hardcoded 45-min / 60-min guesses. Returns `0` when truly unknown so `/remote` never shows
 * fake placeholder lengths.
 */
export function resolveSeriesEpisodeDurationHintSec(input: {
  mediaType: 'movie' | 'series' | string;
  probedDurationSec?: number;
  currentEpisodeSavedDurationSec?: number;
  otherEpisodeDurationsSec?: readonly number[];
  metadataRuntimeRaw?: string;
}): number {
  if (
    typeof input.probedDurationSec === 'number' &&
    Number.isFinite(input.probedDurationSec) &&
    input.probedDurationSec > 60
  ) {
    return Math.round(input.probedDurationSec);
  }

  if (
    typeof input.currentEpisodeSavedDurationSec === 'number' &&
    Number.isFinite(input.currentEpisodeSavedDurationSec) &&
    input.currentEpisodeSavedDurationSec > 60
  ) {
    return Math.round(input.currentEpisodeSavedDurationSec);
  }

  if (input.mediaType === 'series' && Array.isArray(input.otherEpisodeDurationsSec)) {
    const valid = input.otherEpisodeDurationsSec
      .filter((d) => Number.isFinite(d) && d > 180 && d < 14400)
      .sort((a, b) => a - b);
    if (valid.length > 0) {
      const mid = Math.floor(valid.length / 2);
      const median =
        valid.length % 2 === 1
          ? valid[mid]
          : Math.round((valid[mid - 1] + valid[mid]) / 2);
      return Math.round(median);
    }
  }

  const parsedMeta = parseRuntimeStringToSec(input.metadataRuntimeRaw);
  if (parsedMeta > 60) {
    return parsedMeta;
  }

  return 0;
}

/**
 * Determines whether the fullscreen VOD player Top Bar (Back + Weather + Clock) should be visible.
 * Crucially ignores background loading of an INACTIVE server (e.g. `isDirectStreamLoading` while
 * `filelist_torrent` is already playing) so the top bar never stays stuck over the video.
 */
export function shouldShowVodTopBar(input: {
  isVodOsdVisible: boolean;
  isEpisodesDrawerOpen: boolean;
  isInfoSheetOpen: boolean;
  isYouTubeItem: boolean;
  ytUseEmbedFallback: boolean;
  activeServer: string;
  isDirectStreamLoading: boolean;
  isFileListStreamLoading: boolean;
  hasDirectStreamReady: boolean;
  hasFileListStreamReady: boolean;
}): boolean {
  if (
    input.isVodOsdVisible ||
    input.isEpisodesDrawerOpen ||
    input.isInfoSheetOpen
  ) {
    return true;
  }
  if (input.isYouTubeItem) {
    return input.ytUseEmbedFallback;
  }
  if (
    input.activeServer !== 'kinogram_hls' &&
    input.activeServer !== 'filelist_torrent'
  ) {
    return true;
  }
  if (input.activeServer === 'kinogram_hls') {
    return !input.hasDirectStreamReady || input.isDirectStreamLoading;
  }
  if (input.activeServer === 'filelist_torrent') {
    return !input.hasFileListStreamReady || input.isFileListStreamLoading;
  }
  return false;
}

/**
 * Formats a compact, unambiguous Season/Episode label for `/remote` Now Playing & Mini Player
 * cards so 3-digit episodes (e.g. `S1 · Ep. 105`) are NEVER truncated to `Episodul 1...`.
 */
export function formatRemoteVodEpisodeLabel(
  season?: number | null,
  episode?: number | null,
  releasedCount?: number | null,
  totalCount?: number | null
): string {
  const s = Number(season || 0);
  const e = Number(episode || 0);
  if (s <= 0 || e <= 0) return '';
  const base = `S${s} · Ep. ${e}`;
  if (
    typeof releasedCount === 'number' &&
    typeof totalCount === 'number' &&
    releasedCount > 0 &&
    totalCount > 0 &&
    releasedCount < totalCount
  ) {
    return `${base} (${releasedCount}/${totalCount})`;
  }
  return base;
}

/**
 * Resolves the clean list of real seasons to display in `/remote` (Details modal & Episodes sheet).
 * Strictly strips empty phantom seasons (e.g. poisoned S2/S3/S4 on single-season continuous talk shows
 * like `Кстати` where all 120 VK Video episodes live in Season 1 and Cinemeta only has Season 1),
 * while still preserving legit multi-season shows (e.g. `Полярный` S1–S4, `Breaking Bad` S1–S5).
 */
export function resolveRemoteAvailableSeasons(input: {
  metaSeasons?: Readonly<Record<number, ReadonlyArray<unknown>>> | null;
  tvAvailableSeasons?: readonly number[] | null;
  tvCurrentSeason?: number | null;
  tvEpisodesInCurrentSeasonCount?: number | null;
  isCurrentlyPlayingThis: boolean;
  isLoadingMeta?: boolean;
}): number[] {
  const metaNonEmptySeasons = new Set<number>();
  if (input.metaSeasons) {
    for (const [k, list] of Object.entries(input.metaSeasons)) {
      const n = Number(k);
      if (n > 0 && Array.isArray(list) && list.length > 0) {
        metaNonEmptySeasons.add(n);
      }
    }
  }

  const curSeason =
    input.isCurrentlyPlayingThis && Number(input.tvCurrentSeason || 0) > 0
      ? Number(input.tvCurrentSeason)
      : 0;
  const tvEpsCount = Math.max(0, Number(input.tvEpisodesInCurrentSeasonCount || 0));
  const metaSeason1Count = Array.isArray(input.metaSeasons?.[1])
    ? input.metaSeasons![1].length
    : 0;

  // Detect continuous single-season shows (talk/reality shows like Кстати with 85-120 episodes all in S1)
  const isContinuousSingleSeasonShow =
    curSeason === 1 &&
    (tvEpsCount >= 25 || metaSeason1Count >= 25) &&
    (metaNonEmptySeasons.size === 0 ||
      (metaNonEmptySeasons.size === 1 && metaNonEmptySeasons.has(1)));

  const result = new Set<number>(metaNonEmptySeasons);

  if (curSeason > 0) {
    result.add(curSeason);
  }

  if (input.isCurrentlyPlayingThis && Array.isArray(input.tvAvailableSeasons)) {
    for (const rawS of input.tvAvailableSeasons) {
      const s = Number(rawS);
      if (s <= 0) continue;
      if (result.has(s)) continue;
      // Never inject empty phantom S2/S3/S4 on a single-season continuous show (e.g. Кстати)
      if (isContinuousSingleSeasonShow && s > 1) continue;
      // If metadata finished loading with ONLY Season 1 and this higher season has 0 metadata episodes
      // and is not currently playing, reject empty phantom tabs.
      if (
        !input.isLoadingMeta &&
        metaNonEmptySeasons.size === 1 &&
        metaNonEmptySeasons.has(1) &&
        s > 1 &&
        s !== curSeason
      ) {
        continue;
      }
      result.add(s);
    }
  }

  return Array.from(result).sort((a, b) => a - b);
}

/**
 * Resolves the persisted episode sort direction (`true` = newest first `N -> 1`, `false` = `1 -> N`)
 * across both cloud watch-progress (`episodesSortDesc`) and per-device localStorage map, matching
 * all alias keys of a series (`id`, `imdbId`, `kp_<id>`).
 */
export function resolveRemoteSeriesSortDesc(input: {
  keys: readonly (string | undefined | null)[];
  cloudSortDesc?: boolean | null;
  localSortMap?: Readonly<Record<string, string | boolean>> | null;
}): boolean {
  const cleanKeys = input.keys
    .map((k) => String(k || '').trim())
    .filter(Boolean);

  if (typeof input.cloudSortDesc === 'boolean') {
    return input.cloudSortDesc;
  }

  if (input.localSortMap && typeof input.localSortMap === 'object') {
    for (const k of cleanKeys) {
      if (k in input.localSortMap) {
        const val = input.localSortMap[k];
        return val === 'desc' || val === true;
      }
    }
  }

  return false;
}

/**
 * Movie completion threshold: once a movie reaches end credits (flagged `isWatched: true`)
 * or >= 95% of its duration, it is considered watched and excluded from Continue Watching.
 */
export const MOVIE_WATCHED_PROGRESS_THRESHOLD = 0.95;

export function isMovieProgressWatched(
  currentTime?: number | null,
  duration?: number | null,
  isWatched?: boolean | null
): boolean {
  if (isWatched === true) return true;
  const dur = Number(duration || 0);
  const cur = Number(currentTime || 0);
  if (dur > 60 && cur >= dur * MOVIE_WATCHED_PROGRESS_THRESHOLD) {
    return true;
  }
  return false;
}

export type StageTapZone = 'left' | 'center' | 'right';

/**
 * Classifies a tap horizontal coordinate inside the video stage into left 35% (rewind),
 * center 30% (pure OSD toggle), or right 35% (fast-forward) — YouTube / VLC mobile UX.
 */
export function resolveStageTapZone(
  clientX: number,
  rectLeft: number,
  rectWidth: number
): StageTapZone {
  if (!Number.isFinite(rectWidth) || rectWidth <= 0) return 'center';
  const rel = (clientX - rectLeft) / rectWidth;
  if (rel < 0.35) return 'left';
  if (rel > 0.65) return 'right';
  return 'center';
}

export interface DoubleTapSeekInput {
  zone: StageTapZone;
  nowMs: number;
  lastTapZone: StageTapZone | null;
  lastTapAtMs: number;
  activeChainSide: 'left' | 'right' | null;
  activeChainUntilMs: number;
  stepSec?: number;
  doubleTapWindowMs?: number;
  chainContinueWindowMs?: number;
}

export type DoubleTapSeekDecision =
  | { action: 'single_tap_osd' }
  | { action: 'pending_single_tap'; zone: 'left' | 'right'; tapAtMs: number }
  | {
      action: 'seek';
      side: 'left' | 'right';
      deltaSec: number;
      nextChainUntilMs: number;
    };

/**
 * Pure YouTube / VLC double-tap seek state machine:
 * - Center zone: immediately toggles OSD (zero delay).
 * - Active rapid chain (within 750ms of a seek on the same side): every single tap adds ±stepSec immediately.
 * - Second tap on same left/right zone within 300ms: triggers ±stepSec seek and opens the rapid chain.
 * - First tap on left/right zone: defers OSD toggle briefly so a quick second tap cancels it without flicker.
 */
export function evaluateDoubleTapSeek(
  input: DoubleTapSeekInput
): DoubleTapSeekDecision {
  const stepSec = input.stepSec ?? 10;
  const doubleTapWindowMs = input.doubleTapWindowMs ?? 300;
  const chainContinueWindowMs = input.chainContinueWindowMs ?? 750;

  if (input.zone === 'center') {
    return { action: 'single_tap_osd' };
  }

  const side: 'left' | 'right' = input.zone;
  const deltaSec = side === 'right' ? stepSec : -stepSec;

  if (
    input.activeChainSide === side &&
    input.nowMs <= input.activeChainUntilMs
  ) {
    return {
      action: 'seek',
      side,
      deltaSec,
      nextChainUntilMs: input.nowMs + chainContinueWindowMs,
    };
  }

  if (
    input.lastTapZone === side &&
    input.lastTapAtMs > 0 &&
    input.nowMs - input.lastTapAtMs <= doubleTapWindowMs
  ) {
    return {
      action: 'seek',
      side,
      deltaSec,
      nextChainUntilMs: input.nowMs + chainContinueWindowMs,
    };
  }

  return {
    action: 'pending_single_tap',
    zone: side,
    tapAtMs: input.nowMs,
  };
}
