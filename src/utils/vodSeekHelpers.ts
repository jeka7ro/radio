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
  hasOfflineItemReady?: boolean;
}): boolean {
  if (
    input.isVodOsdVisible ||
    input.isEpisodesDrawerOpen ||
    input.isInfoSheetOpen
  ) {
    return true;
  }
  if (input.hasOfflineItemReady) {
    return false;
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
 * Determines whether the legacy iframe-fallback bottom OSD dock in SmartTvLampaViewCore
 * should render. MUST NEVER render when native <VodNativeHlsPlayer> is active (including
 * Offline / Airplane Mode downloads, FileList streams, Direct HLS/DASH streams, or native YT),
 * otherwise TWO stacked bottom OSDs overlap on screen!
 */
export function shouldShowVodIframeFallbackBottomBar(input: {
  hasOfflineItemReady: boolean;
  isYouTubeItem: boolean;
  ytUseEmbedFallback: boolean;
  activeServer: string;
  hasFileListStreamReady: boolean;
  hasDirectStreamReady: boolean;
  isFileListStreamLoading: boolean;
  isDirectStreamLoading: boolean;
}): boolean {
  if (input.hasOfflineItemReady) return false;
  if (input.isFileListStreamLoading || input.isDirectStreamLoading) return false;
  if (input.isYouTubeItem) return input.ytUseEmbedFallback;
  if (input.activeServer === 'filelist_torrent' && input.hasFileListStreamReady) {
    return false;
  }
  if (
    (input.activeServer === 'kinogram_hls' ||
      input.activeServer === 'filelist_torrent') &&
    input.hasDirectStreamReady
  ) {
    return false;
  }
  // Only render the iframe fallback bar when an actual iframe player (non-native server) is active;
  // never render it over error/retry screens when kinogram_hls/filelist_torrent simply failed to load.
  return (
    input.activeServer !== 'kinogram_hls' &&
    input.activeServer !== 'filelist_torrent'
  );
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
 * Canonical completion percentage check matching UI card rounding (`Math.round((cur / dur) * 100)`).
 * Guarantees a card displaying "95%" (e.g. 3036s / 3204s = 94.76%) is ALWAYS treated as >= 95% finished
 * instead of getting stuck at 95% in Continue Watching due to a 0.24% float gap.
 */
export function hasReachedWatchedPercent(
  currentTime?: number | null,
  duration?: number | null,
  thresholdPct = 95
): boolean {
  const dur = Number(duration || 0);
  const cur = Number(currentTime || 0);
  if (!Number.isFinite(dur) || dur <= 60 || !Number.isFinite(cur) || cur <= 0) {
    return false;
  }
  return Math.round((cur / dur) * 100) >= thresholdPct;
}

/**
 * Movie completion threshold: once a movie reaches end credits (flagged `isWatched: true`)
 * or >= 95% of its duration (matching displayed rounded %), it is considered watched and excluded from Continue Watching.
 */
export const MOVIE_WATCHED_PROGRESS_THRESHOLD = 0.95;

export function isMovieProgressWatched(
  currentTime?: number | null,
  duration?: number | null,
  isWatched?: boolean | null
): boolean {
  if (isWatched === true) return true;
  if (hasReachedWatchedPercent(currentTime, duration, 95)) {
    return true;
  }
  return false;
}

export const EPISODE_WATCHED_PROGRESS_THRESHOLD = 0.95;

export interface SeriesEpisodeProgressLite {
  currentTime?: number;
  duration?: number;
  updatedAt?: number;
  isWatched?: boolean;
}

export interface SeriesContinueTarget {
  season: number;
  episode: number;
  currentTime: number;
  duration: number;
  /** True when the stored episode was finished (>= 95% / credits / watched) and resolved forward to the next unwatched episode. */
  advancedToNext: boolean;
  /** True when the resolved episode has not been started yet (<= 5s) and should display as "Up Next" with 0% progress. */
  isNextUp: boolean;
  /** True when the stored episode is finished and no further unwatched episodes exist in any known season. */
  allCompleted: boolean;
}

/**
 * Determines whether a single series episode is genuinely finished so Continue Watching
 * should advance to the next episode instead of staying stuck at 95–100%.
 *
 * - >= 95% of episode duration: ALWAYS finished (catches 97%–99% credits exits).
 * - Explicitly marked `isWatched: true` at 0s (manual toggle) OR >= 90% OR <= 120s remaining
 *   (end credits reached via `onCreditsReached`): finished.
 * - Legacy `isWatched: true` stamped at 85% with > 2 minutes left: NOT prematurely skipped.
 */
export function isSeriesEpisodeFinished(
  epProg?: SeriesEpisodeProgressLite | null,
  fallbackCurrentTime?: number | null,
  fallbackDuration?: number | null
): boolean {
  const dur =
    epProg?.duration && epProg.duration > 60
      ? Number(epProg.duration)
      : fallbackDuration && fallbackDuration > 60
        ? Number(fallbackDuration)
        : 0;
  const cur =
    typeof epProg?.currentTime === 'number' && Number.isFinite(epProg.currentTime)
      ? Math.max(0, epProg.currentTime)
      : Math.max(0, Number(fallbackCurrentTime || 0));

  if (hasReachedWatchedPercent(cur, dur, 95)) {
    return true;
  }
  if (epProg?.isWatched === true) {
    if (cur <= 5) return true;
    if (dur > 60 && (cur >= dur * 0.9 || dur - cur <= 120)) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves the effective episode to show and launch for a series in Continue Watching / Resume:
 * - If the stored episode (e.g. Polyarny S4:E7 at 99% / 1402s of 1422s) is already finished,
 *   automatically advances to the next unwatched episode (S4:E8 at 0s, or S5:E1 at season end),
 *   skipping any already-watched episodes and preserving partial progress if already started.
 * - If it was the final episode of the final known season, flags `allCompleted: true`.
 */
export function resolveSeriesContinueTarget(input: {
  season?: number | null;
  episode?: number | null;
  currentTime?: number | null;
  duration?: number | null;
  episodeProgressMap?: Record<string, SeriesEpisodeProgressLite> | null;
  totalEpisodesInSeason?: number | null;
  totalSeasons?: number | null;
  episodesBySeason?: Record<number, number> | null;
  seasonsCount?: number | null;
  isWatched?: boolean | null;
}): SeriesContinueTarget {
  const s = Math.max(1, Math.floor(Number(input.season || 1)));
  const e = Math.max(1, Math.floor(Number(input.episode || 1)));
  const epMap = input.episodeProgressMap || {};
  const curEpKey = `S${s}E${e}`;
  const curEpProg = epMap[curEpKey];

  const baseDur =
    curEpProg?.duration && curEpProg.duration > 60
      ? Math.floor(curEpProg.duration)
      : input.duration && input.duration > 60
        ? Math.floor(input.duration)
        : 2700;

  const topCur = Math.max(0, Math.floor(Number(input.currentTime || 0)));
  const epCur = Math.max(0, Math.floor(Number(curEpProg?.currentTime || 0)));
  const curSec =
    curEpProg?.isWatched === false
      ? topCur > 0
        ? topCur
        : epCur
      : topCur > 0
        ? Math.max(topCur, curEpProg?.isWatched === true ? epCur : topCur)
        : epCur;

  if (input.isWatched === true) {
    return {
      season: s,
      episode: e,
      currentTime: curSec,
      duration: baseDur,
      advancedToNext: false,
      isNextUp: false,
      allCompleted: true,
    };
  }

  const episodesBySeason = input.episodesBySeason || null;
  const getSeasonCap = (seasonNum: number): number => {
    const fromStats = episodesBySeason?.[seasonNum];
    if (typeof fromStats === 'number' && fromStats > 0) return Math.floor(fromStats);
    if (seasonNum === s && input.totalEpisodesInSeason && input.totalEpisodesInSeason > 0) {
      return Math.floor(input.totalEpisodesInSeason);
    }
    return 0;
  };

  const statsSeasonNums = episodesBySeason
    ? Object.keys(episodesBySeason)
        .map((k) => Number(k))
        .filter((n) => Number.isFinite(n) && n > 0)
    : [];
  const authoritativeStatsMaxSeason = Math.max(
    Number(input.seasonsCount || 0),
    ...statsSeasonNums
  );
  // Authoritative metadata (e.g. Cinemeta 2 seasons for The Gentlemen) ALWAYS supersedes stale persisted totalSeasons (e.g. 3)
  const maxKnownSeason =
    authoritativeStatsMaxSeason > 0
      ? authoritativeStatsMaxSeason
      : Math.max(s, Number(input.totalSeasons || 0));
  const hasExplicitSeasonTotal =
    authoritativeStatsMaxSeason > 0 || Number(input.totalSeasons || 0) > 0;

  const isCandDone = (sn: number, en: number): boolean => {
    const p = epMap[`S${sn}E${en}`];
    if (!p) return false;
    return isSeriesEpisodeFinished(p);
  };

  const hasAnyOtherWatched = Object.entries(epMap).some(
    ([k, v]) => k !== curEpKey && isSeriesEpisodeFinished(v)
  );

  const curFinished = isSeriesEpisodeFinished(
    {
      currentTime: curSec,
      duration: baseDur,
      isWatched: curEpProg?.isWatched,
    },
    curSec,
    baseDur
  );

  if (!curFinished) {
    // If user is NOT actively watching curEp (curSec <= 5) AND no episode is mid-progress (> 5s & unfinished),
    // AND the finale of the final authoritative season is already watched (e.g. S2E8 of a 2-season show where
    // an older bug reset top-level pointer to S1:E1 @ 0s), treat the series as completed instead of trapping S1:E1 Urm.!
    if (curSec <= 5 && hasExplicitSeasonTotal && maxKnownSeason > 0) {
      const finalSeasonCap = getSeasonCap(maxKnownSeason);
      const hasMidProgressEpisode = Object.values(epMap).some(
        (v) => v && Number(v.currentTime || 0) > 5 && !isSeriesEpisodeFinished(v)
      );
      if (
        !hasMidProgressEpisode &&
        finalSeasonCap > 0 &&
        isCandDone(maxKnownSeason, finalSeasonCap)
      ) {
        const finaleProg = epMap[`S${maxKnownSeason}E${finalSeasonCap}`];
        const finaleDur =
          finaleProg?.duration && finaleProg.duration > 60
            ? Math.floor(finaleProg.duration)
            : baseDur;
        return {
          season: maxKnownSeason,
          episode: finalSeasonCap,
          currentTime: finaleDur,
          duration: finaleDur,
          advancedToNext: false,
          isNextUp: false,
          allCompleted: true,
        };
      }
    }
    return {
      season: s,
      episode: e,
      currentTime: curSec,
      duration: baseDur,
      advancedToNext: false,
      isNextUp: curSec <= 5 && hasAnyOtherWatched,
      allCompleted: false,
    };
  }

  const buildNextResult = (nextS: number, nextE: number): SeriesContinueTarget => {
    const nextProg = epMap[`S${nextS}E${nextE}`];
    const nextCur = Math.max(0, Math.floor(Number(nextProg?.currentTime || 0)));
    const nextDur =
      nextProg?.duration && nextProg.duration > 60
        ? Math.floor(nextProg.duration)
        : baseDur;
    return {
      season: nextS,
      episode: nextE,
      currentTime: nextCur,
      duration: nextDur,
      advancedToNext: true,
      isNextUp: nextCur <= 5,
      allCompleted: false,
    };
  };

  // 1. Scan remaining episodes in current season
  const curSeasonCap = getSeasonCap(s);
  if (curSeasonCap > 0) {
    for (let candEp = e + 1; candEp <= curSeasonCap; candEp++) {
      if (!isCandDone(s, candEp)) {
        return buildNextResult(s, candEp);
      }
    }
  } else {
    // Episode count unknown -> advance to first unwatched episode >= e + 1
    for (let candEp = e + 1; candEp <= e + 200; candEp++) {
      if (!isCandDone(s, candEp)) {
        return buildNextResult(s, candEp);
      }
    }
  }

  // 2. Current season finished -> scan subsequent known seasons starting at episode 1
  if (s < maxKnownSeason) {
    for (let nextS = s + 1; nextS <= maxKnownSeason; nextS++) {
      const cap = getSeasonCap(nextS) || 1;
      for (let candEp = 1; candEp <= cap; candEp++) {
        if (!isCandDone(nextS, candEp)) {
          return buildNextResult(nextS, candEp);
        }
      }
    }
  }

  // 3. No further unwatched episodes exist in any known season
  if (curSeasonCap > 0 && hasExplicitSeasonTotal && s >= maxKnownSeason) {
    return {
      season: s,
      episode: e,
      currentTime: curSec,
      duration: baseDur,
      advancedToNext: false,
      isNextUp: false,
      allCompleted: true,
    };
  }

  return buildNextResult(s, e + 1);
}

export interface EpisodePageChunk<T extends { episode: number }> {
  index: number;
  label: string;
  startEpisode: number;
  endEpisode: number;
  episodes: T[];
}

/**
 * Splits large episode lists (> 30 episodes, e.g. Кстати 126+ episodes, Comedy Club)
 * into lightweight 24-card range chunks so LG webOS Smart TVs and iPad/iPhone never choke
 * mounting 120+ simultaneous HD thumbnails and hundreds of focusable DOM nodes at once.
 * Normal series seasons (<= 30 episodes) return a single chunk with zero extra pagination UI.
 */
export function buildEpisodePageChunks<T extends { episode: number }>(
  episodes: T[],
  pageSize = 24,
  threshold = 30
): EpisodePageChunk<T>[] {
  if (!Array.isArray(episodes) || episodes.length === 0) return [];
  if (episodes.length <= threshold) {
    return [
      {
        index: 0,
        label: `${episodes[0].episode}–${episodes[episodes.length - 1].episode}`,
        startEpisode: episodes[0].episode,
        endEpisode: episodes[episodes.length - 1].episode,
        episodes,
      },
    ];
  }
  const safeSize = Math.max(12, Math.floor(pageSize));
  const chunks: EpisodePageChunk<T>[] = [];
  for (let i = 0; i < episodes.length; i += safeSize) {
    const slice = episodes.slice(i, i + safeSize);
    if (slice.length === 0) continue;
    const firstEp = slice[0].episode;
    const lastEp = slice[slice.length - 1].episode;
    chunks.push({
      index: chunks.length,
      label: firstEp === lastEp ? `${firstEp}` : `${firstEp}–${lastEp}`,
      startEpisode: firstEp,
      endEpisode: lastEp,
      episodes: slice,
    });
  }
  return chunks;
}

export function findEpisodeChunkIndex<T extends { episode: number }>(
  chunks: EpisodePageChunk<T>[],
  targetEpisode?: number | null
): number {
  if (!chunks.length) return 0;
  if (typeof targetEpisode === 'number' && targetEpisode > 0) {
    const idx = chunks.findIndex((c) =>
      c.episodes.some((ep) => ep.episode === targetEpisode)
    );
    if (idx >= 0) return idx;
  }
  return 0;
}

/**
 * Matches ONLY the Russian comedy show "Звёзды" (NTV / VK Video, tt31712367 / kp_5508530),
 * strictly rejecting spinoffs/other titles containing "звёзд" (e.g. "Звёзды в Африке",
 * "Звёзды в джунглях", "Новые звёзды в Африке", "Звёздные войны").
 */
export function isExactZvyozdyShowItem(
  item?: { id?: string; imdbId?: string; kpId?: string | number; name?: string } | null
): boolean {
  if (!item) return false;
  const id = String(item.id || '').trim();
  const imdb = String(item.imdbId || '').trim();
  const kp = String(item.kpId || '').trim();
  if (id === 'tt31712367' || imdb === 'tt31712367' || id === 'kp_5508530' || kp === '5508530') {
    return true;
  }
  if (
    (id.startsWith('tt') && id !== 'tt31712367') ||
    (imdb.startsWith('tt') && imdb !== 'tt31712367') ||
    (kp && kp !== '5508530') ||
    (id.startsWith('kp_') && id !== 'kp_5508530')
  ) {
    return false;
  }
  const cleanName = String(item.name || '').trim();
  return /^(?!.*(?:в\s+(?:африке|джунглях|тропиках|китае|индии|дубае)|войн|star\s+wars|africa))(?:шоу\s+)?(?:зв[её]зды|zvyozdy)(?:\s+\d+)?(?:\s*[.(•:-]|$)/i.test(
    cleanName
  );
}

/**
 * Picks the canonical query title for `/api/vod-stream`:
 * - Foreign titles: prefer original Latin `nameOriginal` first (e.g. "Dexter: Resurrection").
 * - Russian titles: ALWAYS prefer Russian `name` first (e.g. "Слово пацана. Кровь на асфальте"),
 *   never letting a stale/translated `nameOriginal` hijack `/api/vod-stream` to a wrong curated show.
 */
export function resolveVodDirectQueryTitle(input: {
  isForeign: boolean;
  name?: string | null;
  nameOriginal?: string | null;
}): string {
  const cleanName = String(input.name || '').trim();
  const cleanOrig = String(input.nameOriginal || '').trim();
  if (input.isForeign) {
    return cleanOrig || cleanName;
  }
  return cleanName || cleanOrig;
}

/**
 * Matches a curated VK / Rutube show strictly by ID first, and only falls back to `titleRe`
 * when neither `cleanImdb` nor `cleanKp` explicitly contradicts the curated show's known IDs.
 * Prevents e.g. `imdb=tt28429213&kp=5304403&title=By the Way` from ever matching `Кстати` (`tt27998787`/`5318639`).
 */
export function shouldMatchCuratedVkShow(input: {
  showKpIds?: readonly string[];
  showImdbIds?: readonly string[];
  titleRe?: RegExp | null;
  cleanKp?: string | null;
  cleanImdb?: string | null;
  cleanTitle?: string | null;
}): boolean {
  const cleanKp = String(input.cleanKp || '').trim();
  const cleanImdb = String(input.cleanImdb || '').trim();
  const cleanTitle = String(input.cleanTitle || '').trim();
  const kpIds = Array.isArray(input.showKpIds) ? input.showKpIds : [];
  const imdbIds = Array.isArray(input.showImdbIds) ? input.showImdbIds : [];

  if (cleanKp && kpIds.includes(cleanKp)) return true;
  if (cleanImdb && imdbIds.includes(cleanImdb)) return true;

  // Reject title fallback whenever caller passed an explicit IMDb or KP ID that belongs to a DIFFERENT show!
  if (cleanImdb && imdbIds.length > 0 && !imdbIds.includes(cleanImdb)) {
    return false;
  }
  if (cleanKp && kpIds.length > 0 && !kpIds.includes(cleanKp)) {
    return false;
  }

  return Boolean(cleanTitle && input.titleRe && input.titleRe.test(cleanTitle));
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

export type VodSubtitlePrefValue = 'off' | 'ro' | 'ru' | 'en' | 'es' | 'fr' | 'de';

const VALID_VOD_SUBTITLE_PREFS = new Set<string>([
  'off',
  'ro',
  'ru',
  'en',
  'es',
  'fr',
  'de',
]);

export function normalizeVodSubtitlePref(raw: unknown): VodSubtitlePrefValue | null {
  const clean = String(raw || '').trim().toLowerCase();
  if (VALID_VOD_SUBTITLE_PREFS.has(clean)) {
    return clean as VodSubtitlePrefValue;
  }
  return null;
}

/**
 * Collects all stable alias keys (`id`, `imdbId`, `kp_<kpId>`) for a VOD title so a per-title
 * subtitle preference ("off" or chosen language) survives KP <-> IMDb transitions and episode changes.
 */
export function collectVodTitleSubtitleKeys(item?: {
  id?: string | null;
  imdbId?: string | null;
  kpId?: string | number | null;
} | null, extra?: {
  imdbId?: string | null;
  kpId?: string | number | null;
} | null): string[] {
  const out: string[] = [];
  const push = (val?: string | null) => {
    const clean = String(val || '').trim();
    if (clean && !out.includes(clean)) out.push(clean);
  };
  if (item?.id) push(item.id);
  const imdb1 = String(item?.imdbId || '').trim();
  if (imdb1.startsWith('tt')) push(imdb1);
  const imdb2 = String(extra?.imdbId || '').trim();
  if (imdb2.startsWith('tt')) push(imdb2);
  const kp1 = String(item?.kpId || '').trim().replace(/^kp_/i, '');
  if (kp1 && /^\d+$/.test(kp1)) push(`kp_${kp1}`);
  const kp2 = String(extra?.kpId || '').trim().replace(/^kp_/i, '');
  if (kp2 && /^\d+$/.test(kp2)) push(`kp_${kp2}`);
  return out;
}

/**
 * Resolves the effective subtitle language/off state for a specific VOD title:
 * 1. Explicit per-title override saved on this device (`localSubPrefMap`) across any alias key.
 * 2. Cross-device synced `savedSubLang === 'off'` from cloud `watchProgressMap`.
 * 3. Profile global `defaultSubLang` fallback (defaults to `'ro'`).
 */
export function resolveVodTitleSubtitlePref(input: {
  keys: readonly (string | undefined | null)[];
  savedSubLang?: string | null;
  localSubPrefMap?: Readonly<Record<string, string>> | null;
  defaultSubLang?: string | null;
}): VodSubtitlePrefValue {
  const cleanKeys = input.keys
    .map((k) => String(k || '').trim())
    .filter(Boolean);

  if (input.localSubPrefMap && typeof input.localSubPrefMap === 'object') {
    for (const k of cleanKeys) {
      const localVal = normalizeVodSubtitlePref(input.localSubPrefMap[k]);
      if (localVal) return localVal;
    }
  }

  if (normalizeVodSubtitlePref(input.savedSubLang) === 'off') {
    return 'off';
  }

  return normalizeVodSubtitlePref(input.defaultSubLang) || 'ro';
}

export interface VodSkipSegment {
  id: string;
  type: 'recap' | 'intro';
  startSec: number;
  endSec: number;
  label: string;
  toastLabel: string;
}

export interface VodOutroResolutionInput {
  mediaType: 'movie' | 'series';
  apiOutroStartSec?: number | null;
  chapterOutroStartSec?: number | null;
  subtitleCreditsStartSec?: number | null;
  videoDurationSec?: number | null;
  durationHintSec?: number | null;
}

/**
 * Resolves the exact timestamp where End Credits / Next Episode prompt should appear.
 * Priority:
 *   1. Community consensus API outro (IntroDB / TheIntroDB / IntroHater)
 *   2. Embedded MKV Credits/Outro chapter
 *   3. Subtitle explicit credits marker or end-of-dialogue detection
 *   4. Known duration tail fallback (using videoDurationSec OR probed durationHintSec — INCLUDING on FileList/Kinozal torrents!)
 *      - Movies: last 180s
 *      - Short series/sitcoms (< 30m): last 60s
 *      - Standard/long drama series (>= 30m): last 90s
 */
export function resolveVodOutroStartSec(input: VodOutroResolutionInput): number | null {
  const minValidSec = input.mediaType === 'series' ? 300 : 1200;
  const vDur = Number(input.videoDurationSec || 0);
  const hDur = Number(input.durationHintSec || 0);
  const knownDur =
    Number.isFinite(vDur) && vDur > minValidSec
      ? vDur
      : Number.isFinite(hDur) && hDur > minValidSec
        ? hDur
        : 0;
  const defaultTailSec =
    input.mediaType === 'movie'
      ? 180
      : knownDur > 0 && knownDur < 1800
        ? 60
        : 90;

  const apiOutro = Number(input.apiOutroStartSec || 0);
  if (Number.isFinite(apiOutro) && apiOutro > minValidSec) {
    if (knownDur > minValidSec && apiOutro >= knownDur - 10) {
      return Math.max(minValidSec, Math.floor(knownDur - defaultTailSec));
    }
    return Math.floor(apiOutro);
  }

  const chapOutro = Number(input.chapterOutroStartSec || 0);
  if (Number.isFinite(chapOutro) && chapOutro > minValidSec) {
    if (knownDur > minValidSec && chapOutro >= knownDur - 10) {
      return Math.max(minValidSec, Math.floor(knownDur - defaultTailSec));
    }
    return Math.floor(chapOutro);
  }

  const subCredits = Number(input.subtitleCreditsStartSec || 0);
  if (Number.isFinite(subCredits) && subCredits > minValidSec) {
    return Math.floor(subCredits);
  }

  if (knownDur > minValidSec) {
    return Math.max(minValidSec, Math.floor(knownDur - defaultTailSec));
  }

  return null;
}

export interface CreditsAutoNextInput {
  mediaType: 'movie' | 'series';
  hasNextEpisode: boolean;
  isPlaying: boolean;
  autoNextDismissed: boolean;
  hasTriggeredAutoNext: boolean;
  isMenuOpen: boolean;
  resolvedOutroStartSec: number | null;
  displayTimeSec: number;
  remainingTimeSec: number;
  hasKnownDuration: boolean;
  hasExactCreditsMarker: boolean;
  watchedTicks: number;
}

/**
 * Decides when the 5-second automatic Next Episode countdown should arm during end credits:
 * - If we have an exact credits marker (IntroDB / TheIntroDB / IntroHater / MKV Chapter / Subtitle end),
 *   arm IMMEDIATELY as soon as credits start (`displayTimeSec >= resolvedOutroStartSec`).
 * - If we only have a duration-based tail estimate (`knownDur - 60/90s`), arm in the final 30s
 *   (`remainingTimeSec <= 30`) so we never cut off a dramatic final scene before real credits roll.
 * - Never arms when paused, dismissed (`×`), menu is open, or on movies.
 */
export function shouldArmCreditsAutoNext(input: CreditsAutoNextInput): boolean {
  if (
    input.mediaType !== 'series' ||
    !input.hasNextEpisode ||
    !input.isPlaying ||
    input.autoNextDismissed ||
    input.hasTriggeredAutoNext ||
    input.isMenuOpen ||
    input.resolvedOutroStartSec === null ||
    input.watchedTicks < 3
  ) {
    return false;
  }
  if (input.displayTimeSec < input.resolvedOutroStartSec) {
    return false;
  }
  if (input.hasExactCreditsMarker) {
    return true;
  }
  return input.hasKnownDuration && input.remainingTimeSec <= 30;
}

export interface ParsedMkvChaptersSkip {
  skipSegments: VodSkipSegment[];
  outroStartSec: number | null;
}

/**
 * Parses `Chapter #0:N: start ..., end ...` blocks from `ffmpeg -i` stderr into exact
 * Recap, Intro, and Credits/Outro skip timestamps (English, Russian, Romanian chapter titles).
 */
export function parseMkvChaptersForSkip(ffmpegStderr: string): ParsedMkvChaptersSkip {
  const skipSegments: VodSkipSegment[] = [];
  let outroStartSec: number | null = null;
  if (!ffmpegStderr || !ffmpegStderr.includes('Chapter #')) {
    return { skipSegments, outroStartSec };
  }
  const lines = ffmpegStderr.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(
      /^\s*Chapter #\d+:\d+:\s*start\s+([0-9]+(?:\.[0-9]+)?),\s*end\s+([0-9]+(?:\.[0-9]+)?)/i
    );
    if (!m) continue;
    const start = parseFloat(m[1]);
    const end = parseFloat(m[2]);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start + 5) continue;

    let title = '';
    for (let j = i + 1; j < Math.min(lines.length, i + 8); j++) {
      if (/^\s*(?:Chapter #|Stream #|Output #)/i.test(lines[j])) break;
      const tm = lines[j].match(/^\s+title\s*:\s*(.+)$/i);
      if (tm) {
        title = tm[1].trim();
        break;
      }
    }
    if (!title) continue;

    const dur = end - start;
    if (
      start < 300 &&
      dur >= 10 &&
      dur <= 240 &&
      /\b(recap|previously(\s+on)?)\b|ранее\s+в|предыдущ|recapitulare/i.test(title)
    ) {
      const s = Math.max(1, Math.floor(start));
      const e = Math.ceil(end);
      skipSegments.push({
        id: `chap_recap_${s}_${e}`,
        type: 'recap',
        startSec: s,
        endSec: e,
        label: 'Sari peste Recapitulare',
        toastLabel: 'Recapitulare Omisă',
      });
    } else if (
      start < 900 &&
      dur >= 12 &&
      dur <= 180 &&
      /\b(intro|opening|op|title\s*sequence|main\s*titles?|theme)\b|заставк|опенинг|generic(ul)?/i.test(title) &&
      !/credits|outro|ending|титры/i.test(title)
    ) {
      const s = Math.max(2, Math.floor(start));
      const e = Math.ceil(end);
      skipSegments.push({
        id: `chap_intro_${s}_${e}`,
        type: 'intro',
        startSec: s,
        endSec: e,
        label: 'Sari peste Intro',
        toastLabel: 'Intro Omis',
      });
    } else if (
      start >= 300 &&
      /\b(end\s*credits?|credits?|outro|ending|ed)\b|титры|концовк/i.test(title)
    ) {
      const cStart = Math.floor(start);
      if (outroStartSec === null || cStart < outroStartSec) {
        outroStartSec = cStart;
      }
    }
  }
  skipSegments.sort((a, b) => a.startSec - b.startSec);
  return { skipSegments, outroStartSec };
}

export interface LearnedSeriesSkipEntry {
  startSec: number;
  endSec: number;
  updatedAt: number;
}

export const SERIES_LEARNED_SKIP_STORAGE_KEY = 'aether_series_learned_skip_v1';

/**
 * Learns a series opening intro window when the user deliberately fast-forwards
 * 20s..130s within the first 8 minutes of an unindexed series episode.
 */
export function recordLearnedSeriesSkipIntro(
  existingMap: Readonly<Record<string, LearnedSeriesSkipEntry>>,
  keys: readonly (string | undefined | null)[],
  fromSec: number,
  toSec: number,
  nowMs = Date.now()
): Record<string, LearnedSeriesSkipEntry> {
  const delta = toSec - fromSec;
  if (
    !Number.isFinite(fromSec) ||
    !Number.isFinite(toSec) ||
    fromSec < 0 ||
    fromSec > 480 ||
    delta < 20 ||
    delta > 130
  ) {
    return { ...existingMap };
  }
  const cleanKeys = keys.map((k) => String(k || '').trim()).filter(Boolean);
  if (cleanKeys.length === 0) return { ...existingMap };
  const entry: LearnedSeriesSkipEntry = {
    startSec: Math.max(2, Math.floor(fromSec - 2)),
    endSec: Math.ceil(toSec),
    updatedAt: nowMs,
  };
  const next: Record<string, LearnedSeriesSkipEntry> = { ...existingMap };
  for (const k of cleanKeys) {
    next[k] = entry;
  }
  return next;
}

export function resolveLearnedSeriesSkipIntro(
  map: Readonly<Record<string, LearnedSeriesSkipEntry>> | null | undefined,
  keys: readonly (string | undefined | null)[]
): VodSkipSegment | null {
  if (!map || typeof map !== 'object') return null;
  for (const rawKey of keys) {
    const k = String(rawKey || '').trim();
    if (!k) continue;
    const entry = map[k];
    if (
      entry &&
      Number.isFinite(entry.startSec) &&
      Number.isFinite(entry.endSec) &&
      entry.endSec > entry.startSec + 15 &&
      entry.endSec - entry.startSec <= 150
    ) {
      const s = Math.max(2, Math.floor(entry.startSec));
      const e = Math.ceil(entry.endSec);
      return {
        id: `learned_intro_${s}_${e}`,
        type: 'intro',
        startSec: s,
        endSec: e,
        label: 'Sari peste Intro',
        toastLabel: 'Intro Omis',
      };
    }
  }
  return null;
}

export function isEnglishMetahubImageUrl(url?: string | null): boolean {
  return Boolean(url && /images\.metahub\.space/i.test(String(url)));
}

function isUsablePosterCandidateUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/no-poster|\/poster\/medium\/fallback\/img|pl\.img\.gg|tt31712367/i.test(trimmed)) {
    return false;
  }
  if (
    trimmed.includes('metahub.space/poster/medium/') &&
    !/metahub\.space\/poster\/medium\/tt\d+/i.test(trimmed)
  ) {
    return false;
  }
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  );
}

function extractCleanKpNumericId(
  kpId?: string | number | null,
  id?: string | null
): number {
  const raw =
    kpId ||
    (String(id || '').startsWith('kp_') ? String(id || '').replace(/^kp_/, '') : 0);
  const kpNum = Number(raw);
  return Number.isFinite(kpNum) && kpNum > 0 && !(kpNum >= 9001000 && kpNum <= 9001999)
    ? Math.floor(kpNum)
    : 0;
}

/**
 * Resolves the preferred poster URL honoring original-language artwork:
 * - Russian TV shows, series, and movies ALWAYS prefer original Russian Kinopoisk artwork
 *   over English Metahub posters (`STREET CREED`, `THE TERRITORY`, etc.) or stale `/posters/zvyozdy.jpg`.
 * - Exact `Звёзды` (`tt31712367`) keeps `/posters/zvyozdy.jpg`.
 * - Foreign (non-Russian) titles preserve their original Metahub/TMDB poster.
 */
export function resolveOriginalCardPosterPreference(input: {
  isRussian: boolean;
  isExactZvyozdy?: boolean;
  kpId?: string | number | null;
  poster?: string | null;
  background?: string | null;
  imdbId?: string | null;
  id?: string | null;
}): string {
  if (input.isExactZvyozdy) return '/posters/zvyozdy.jpg';

  const kpNum = extractCleanKpNumericId(input.kpId, input.id);
  const rawPoster = typeof input.poster === 'string' ? input.poster.trim() : '';
  const posterIsStaleZvyozdy = rawPoster.includes('/posters/zvyozdy.jpg');
  const posterIsUsable = isUsablePosterCandidateUrl(rawPoster) && !posterIsStaleZvyozdy;

  if (input.isRussian && kpNum > 0) {
    if (!posterIsUsable || isEnglishMetahubImageUrl(rawPoster)) {
      return `https://kinopoiskapiunofficial.tech/images/posters/kp/${kpNum}.jpg`;
    }
    return rawPoster.replace('/posters/kp_small/', '/posters/kp/');
  }

  if (posterIsUsable) {
    return rawPoster.replace('/posters/kp_small/', '/posters/kp/');
  }

  const rawBg = typeof input.background === 'string' ? input.background.trim() : '';
  if (isUsablePosterCandidateUrl(rawBg) && !rawBg.includes('/posters/zvyozdy.jpg')) {
    return rawBg;
  }

  if (kpNum > 0) {
    return `https://kinopoiskapiunofficial.tech/images/posters/kp/${kpNum}.jpg`;
  }

  const ttId = String(input.imdbId || '').startsWith('tt')
    ? String(input.imdbId).split(':')[0]
    : String(input.id || '').startsWith('tt')
      ? String(input.id).split(':')[0]
      : '';
  if (/^tt\d+$/i.test(ttId)) {
    return `https://images.metahub.space/poster/medium/${ttId}/img`;
  }

  return '';
}

/**
 * Selects original-language card fields (title, poster, background, genres) from a Kinopoisk record.
 * Russian content ALWAYS receives its original Russian title, Russian Kinopoisk poster/backdrop,
 * and Russian genres even when the app UI language is Romanian or English.
 */
export function pickKinopoiskCardFields(input: {
  isRussian: boolean;
  uiLang?: 'ro' | 'en' | 'ru';
  kinopoiskId: number | string;
  imdbId?: string | null;
  nameRu?: string | null;
  nameOriginal?: string | null;
  nameEn?: string | null;
  posterUrl?: string | null;
  posterUrlPreview?: string | null;
  coverUrl?: string | null;
  genres?: string[];
}): {
  name: string;
  poster: string | undefined;
  background: string | undefined;
  genres: string[] | undefined;
} {
  const kpIdStr = String(input.kinopoiskId || '').trim();
  const rawImdb = typeof input.imdbId === 'string' ? input.imdbId.trim() : '';
  const validImdb = /^tt\d+$/i.test(rawImdb) ? rawImdb : '';

  const nameRu = String(input.nameRu || '').trim();
  const nameOrig = String(input.nameOriginal || '').trim();
  const nameEn = String(input.nameEn || '').trim();

  const rawPoster = isUsablePosterCandidateUrl(input.posterUrl)
    ? String(input.posterUrl).trim()
    : isUsablePosterCandidateUrl(input.posterUrlPreview)
      ? String(input.posterUrlPreview).trim().replace('/posters/kp_small/', '/posters/kp/')
      : kpIdStr && /^\d+$/.test(kpIdStr)
        ? `https://kinopoiskapiunofficial.tech/images/posters/kp/${kpIdStr}.jpg`
        : '';

  const rawCover = isUsablePosterCandidateUrl(input.coverUrl)
    ? String(input.coverUrl).trim()
    : '';

  const preferRussianCard = input.isRussian || input.uiLang === 'ru';
  if (preferRussianCard) {
    return {
      name: nameRu || nameOrig || nameEn || (kpIdStr ? `Film #${kpIdStr}` : ''),
      poster: rawPoster || undefined,
      background: rawCover || rawPoster || undefined,
      genres:
        Array.isArray(input.genres) && input.genres.length > 0
          ? input.genres.filter(Boolean)
          : undefined,
    };
  }

  return {
    name: nameOrig || nameEn || nameRu || (kpIdStr ? `Film #${kpIdStr}` : ''),
    poster: validImdb
      ? `https://images.metahub.space/poster/medium/${validImdb}/img`
      : rawPoster || undefined,
    background: validImdb
      ? `https://images.metahub.space/background/medium/${validImdb}/img`
      : rawCover || rawPoster || undefined,
    genres: undefined,
  };
}

export interface SeriesEpisodeMetaLike {
  season: number;
  episode: number;
  title?: string;
  name?: string;
  overview?: string;
  description?: string;
  thumbnail?: string;
  released?: string;
}

/**
 * Returns true if a watch-progress entry has real playback progress (> 5s on the entry
 * or any episode, or explicitly marked watched). Keeps accidental 0-5s click ghosts out
 * of "Continuă vizionarea" while ensuring every visible card has a matching progress bar.
 */
export function hasMeaningfulWatchProgress(entry?: {
  currentTime?: number;
  duration?: number;
  isWatched?: boolean;
  watched?: boolean;
  episodeProgressMap?: Record<
    string,
    { currentTime?: number; duration?: number; watched?: boolean } | undefined
  >;
} | null): boolean {
  if (!entry) return false;
  if (entry.isWatched === true || entry.watched === true) return true;
  if (Number(entry.currentTime || 0) > 5) return true;
  if (entry.episodeProgressMap && typeof entry.episodeProgressMap === 'object') {
    for (const ep of Object.values(entry.episodeProgressMap)) {
      if (!ep) continue;
      if (ep.watched === true) return true;
      if (Number(ep.currentTime || 0) > 5) return true;
    }
  }
  return false;
}

/**
 * Detects phantom/unannounced Kinopoisk placeholder seasons (e.g. "The Gentlemen" KP S3
 * where 7/8 episodes have `releaseDate: null` and generic `Episode #3.N` titles with no Russian title).
 */
export function isPhantomKinopoiskSeason(
  episodes: ReadonlyArray<{
    nameRu?: string | null;
    nameEn?: string | null;
    releaseDate?: string | null;
  }>
): boolean {
  if (!Array.isArray(episodes) || episodes.length === 0) return true;
  let undatedCount = 0;
  let placeholderTitleCount = 0;
  for (const ep of episodes) {
    const rel = String(ep?.releaseDate || '').trim();
    if (!rel) undatedCount += 1;
    const ru = String(ep?.nameRu || '').trim();
    const en = String(ep?.nameEn || '').trim();
    const isGenericEn =
      !en || /^episode\s*#?\s*\d+(?:\.\d+)?$/i.test(en) || /^tba$/i.test(en);
    if (!ru && isGenericEn) {
      placeholderTitleCount += 1;
    }
  }
  const total = episodes.length;
  return undatedCount / total >= 0.75 && placeholderTitleCount / total >= 0.75;
}

/**
 * Merges base episode metadata (e.g. Cinemeta) with Russian episode metadata (Kinopoisk / TMDB ru-RU).
 * When `preferRussianText` is true (Russian series/TV shows), Russian titles and synopses ALWAYS
 * replace English Cinemeta text while preserving thumbnails and release dates.
 * When `allowNewSeasons` is false and `existingEpisodes` already contains valid seasons (e.g. foreign
 * series with authoritative Cinemeta seasons), Kinopoisk may ONLY enrich existing seasons and NEVER
 * inject phantom future seasons (like KP's fake Season 3 on "The Gentlemen").
 */
export function mergeRussianSeriesEpisodes<T extends SeriesEpisodeMetaLike>(input: {
  existingEpisodes: readonly T[];
  russianEpisodes: readonly SeriesEpisodeMetaLike[];
  preferRussianText: boolean;
  allowNewSeasons?: boolean;
}): T[] {
  const byKey = new Map<string, T>();
  const existingSeasons = new Set<number>();
  for (const ep of input.existingEpisodes) {
    const s = Number(ep?.season || 0);
    const e = Number(ep?.episode || 0);
    if (s <= 0 || e <= 0) continue;
    existingSeasons.add(s);
    byKey.set(`${s}_${e}`, { ...ep, season: s, episode: e });
  }
  const restrictToExistingSeasons =
    input.allowNewSeasons === false && existingSeasons.size > 0;

  for (const ru of input.russianEpisodes) {
    const s = Number(ru?.season || 0);
    const e = Number(ru?.episode || 0);
    if (s <= 0 || e <= 0) continue;
    if (restrictToExistingSeasons && !existingSeasons.has(s)) continue;
    const key = `${s}_${e}`;
    const existing = byKey.get(key);
    const ruTitle = String(ru.title || ru.name || '').trim();
    const ruOverview = String(ru.overview || ru.description || '').trim();
    const ruThumb = String(ru.thumbnail || '').trim();
    const ruRel = String(ru.released || '').trim();

    if (!existing) {
      byKey.set(key, {
        ...(ru as unknown as T),
        season: s,
        episode: e,
        title: ruTitle || undefined,
        name: ruTitle || undefined,
        overview: ruOverview || undefined,
        thumbnail: ruThumb || undefined,
        released: ruRel || undefined,
      });
      continue;
    }

    const exTitle = String(existing.title || existing.name || '').trim();
    const exOverview = String(existing.overview || existing.description || '').trim();
    const nextTitle = input.preferRussianText
      ? ruTitle || exTitle
      : exTitle || ruTitle;
    const nextOverview = input.preferRussianText
      ? ruOverview || exOverview
      : exOverview || ruOverview;

    byKey.set(key, {
      ...existing,
      season: s,
      episode: e,
      title: nextTitle || undefined,
      name: nextTitle || undefined,
      overview: nextOverview || undefined,
      thumbnail:
        input.preferRussianText && ruThumb
          ? ruThumb
          : existing.thumbnail || ruThumb || undefined,
      released: existing.released || ruRel || undefined,
    });
  }

  return Array.from(byKey.values()).sort((a, b) =>
    a.season !== b.season ? a.season - b.season : a.episode - b.episode
  );
}

export interface MidPlaybackRebufferStormInput {
  nowMs: number;
  stallTimestampsMs: readonly number[];
  hasRenderedFirstFrame: boolean;
  currentTimeSec: number;
  remainingTimeSec: number;
  isSeeking: boolean;
  isUserPaused: boolean;
  lastSeekAtMs: number;
  windowMs?: number;
  minGapBetweenStallsMs?: number;
  maxStallsInWindow?: number;
}

export interface MidPlaybackRebufferStormDecision {
  shouldFailover: boolean;
  recentCount: number;
  nextTimestampsMs: number[];
}

/**
 * Detects mid-playback rebuffer storms on degraded torrents (e.g. 0.2 MB/s peer collapse
 * stalling every 10-15s even after initial frame render) while strictly ignoring user pauses,
 * seeks (7s grace), startup (< 5s), and end-of-episode credits (<= 35s left).
 */
export function evaluateMidPlaybackRebufferStorm(
  input: MidPlaybackRebufferStormInput
): MidPlaybackRebufferStormDecision {
  const windowMs = input.windowMs ?? 75_000;
  const minGapMs = input.minGapBetweenStallsMs ?? 6_000;
  const threshold = input.maxStallsInWindow ?? 3;

  const recent = input.stallTimestampsMs.filter(
    (ts) => Number.isFinite(ts) && input.nowMs - ts <= windowMs
  );

  if (
    !input.hasRenderedFirstFrame ||
    input.isSeeking ||
    input.isUserPaused ||
    input.currentTimeSec < 5 ||
    input.remainingTimeSec <= 35 ||
    (input.lastSeekAtMs > 0 && input.nowMs - input.lastSeekAtMs < 7_000)
  ) {
    return {
      shouldFailover: false,
      recentCount: recent.length,
      nextTimestampsMs: recent,
    };
  }

  const lastTs = recent.length > 0 ? recent[recent.length - 1] : 0;
  if (lastTs > 0 && input.nowMs - lastTs < minGapMs) {
    return {
      shouldFailover: false,
      recentCount: recent.length,
      nextTimestampsMs: recent,
    };
  }

  const next = [...recent, input.nowMs];
  return {
    shouldFailover: next.length >= threshold,
    recentCount: next.length,
    nextTimestampsMs: next,
  };
}

export interface BridgeRewritableVodStream {
  hlsUrl?: string;
  proxyHlsUrl?: string;
  fallbackHlsUrl?: string;
  dashUrl?: string;
  dashaUrl?: string;
  backupHlsUrls?: string[];
  vkQualities?: Array<{
    id: string;
    height: number;
    label: string;
    url: string;
  }>;
}

/**
 * Rewrites relative `/api/tv-proxy...` URLs in a `/api/vod-stream` payload to the
 * live QNAP home bridge origin (0 MB Netlify video egress), while keeping the
 * original relative `/api/tv-proxy...` URL in `fallbackHlsUrl` so playback still
 * falls back seamlessly to Netlify if the home bridge goes offline.
 */
export function rewriteVodStreamUrlsForBridge<T extends BridgeRewritableVodStream>(
  rawData: T,
  bridgeOrigin: string
): T {
  const cleanOrigin = (bridgeOrigin || '').replace(/\/+$/, '');
  if (!cleanOrigin) return rawData;

  const toBridge = (u?: string) =>
    u && u.startsWith('/api/tv-proxy') ? `${cleanOrigin}${u}` : u;

  const origRelativeProxy =
    rawData.fallbackHlsUrl ||
    (rawData.proxyHlsUrl?.startsWith('/api/tv-proxy') ? rawData.proxyHlsUrl : undefined) ||
    (rawData.hlsUrl?.startsWith('/api/tv-proxy') ? rawData.hlsUrl : undefined);

  const rewrittenHls = toBridge(rawData.hlsUrl);
  const rewrittenProxy = toBridge(rawData.proxyHlsUrl);
  const effectivePrimary = rewrittenProxy || rewrittenHls;

  return {
    ...rawData,
    hlsUrl: rewrittenHls,
    proxyHlsUrl: rewrittenProxy,
    fallbackHlsUrl:
      origRelativeProxy && origRelativeProxy !== effectivePrimary
        ? origRelativeProxy
        : toBridge(rawData.fallbackHlsUrl),
    dashUrl: toBridge(rawData.dashUrl),
    dashaUrl: toBridge(rawData.dashaUrl),
    backupHlsUrls: Array.isArray(rawData.backupHlsUrls)
      ? rawData.backupHlsUrls
          .map((u) => toBridge(u) || u)
          .filter(Boolean)
      : rawData.backupHlsUrls,
    vkQualities: Array.isArray(rawData.vkQualities)
      ? rawData.vkQualities.map((q) => ({
          ...q,
          url: toBridge(q.url) || q.url,
        }))
      : rawData.vkQualities,
  };
}

export const TV_OSD_PAGE_SIZE = 15;

/**
 * Computes the next focused channel index when pressing Left (-1) or Right (+1)
 * in the Smart TV OK channel list overlay. Always lands cleanly on the first
 * channel of the target page (wrapping from last page -> 0 and from 0 -> last page).
 */
export function computeTvOsdPageJump(
  currentIdx: number,
  totalItems: number,
  dir: -1 | 1,
  pageSize = TV_OSD_PAGE_SIZE
): number {
  if (totalItems <= 0) return 0;
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  if (totalPages <= 1) return 0;
  const clampedCurrent = Math.max(0, Math.min(totalItems - 1, currentIdx));
  const currentPage = Math.floor(clampedCurrent / safeSize);
  const nextPage = (currentPage + dir + totalPages) % totalPages;
  return Math.min(totalItems - 1, nextPage * safeSize);
}

/**
 * Computes the exact [start, end) slice for the active page of `pageSize` channels.
 */
export function getTvOsdPageSliceBounds(
  focusedIdx: number,
  totalItems: number,
  pageSize = TV_OSD_PAGE_SIZE
): { start: number; end: number; page: number; totalPages: number } {
  if (totalItems <= 0) {
    return { start: 0, end: 0, page: 1, totalPages: 1 };
  }
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const clamped = Math.max(0, Math.min(totalItems - 1, focusedIdx));
  const pageZero = Math.floor(clamped / safeSize);
  const start = pageZero * safeSize;
  const end = Math.min(totalItems, start + safeSize);
  return { start, end, page: pageZero + 1, totalPages };
}

export interface TripleBackDecision {
  triggered: boolean;
  isDuplicateBounce: boolean;
  nextTimestamps: number[];
}

/**
 * Evaluates rapid triple-Back shortcut ("3x Back -> Go Directly Home"):
 * - Ignores duplicate hardware/browser events from the same physical Back press
 *   (e.g. LG webOS firing both `keydown(461)` and `popstate` within `minGapMs`).
 * - Triggers direct Home navigation when `requiredPresses` (default 3) genuine
 *   Back presses arrive within `windowMs` (default 1800ms) and resets the buffer.
 */
export function evaluateTripleBackToHome(
  timestampsMs: readonly number[],
  nowMs: number,
  opts?: { minGapMs?: number; windowMs?: number; requiredPresses?: number }
): TripleBackDecision {
  const minGapMs = opts?.minGapMs ?? 110;
  const windowMs = opts?.windowMs ?? 1800;
  const requiredPresses = opts?.requiredPresses ?? 3;

  const valid = timestampsMs.filter(
    (t) => Number.isFinite(t) && t <= nowMs && nowMs - t <= windowMs
  );
  if (valid.length > 0 && nowMs - valid[valid.length - 1] < minGapMs) {
    return {
      triggered: false,
      isDuplicateBounce: true,
      nextTimestamps: valid,
    };
  }

  const next = [...valid, nowMs];
  if (next.length >= requiredPresses) {
    return {
      triggered: true,
      isDuplicateBounce: false,
      nextTimestamps: [],
    };
  }

  return {
    triggered: false,
    isDuplicateBounce: false,
    nextTimestamps: next,
  };
}

/**
 * Safely removes or updates query parameters on a relative or absolute URL
 * without ever stripping the leading `?` when the first parameter is removed.
 */
export function replaceUrlQueryParams(
  rawUrl: string,
  updates: Record<string, string | number | null | undefined>
): string {
  const input = String(rawUrl || '');
  if (!input) return '';
  const hashIdx = input.indexOf('#');
  const hash = hashIdx >= 0 ? input.slice(hashIdx) : '';
  const withoutHash = hashIdx >= 0 ? input.slice(0, hashIdx) : input;
  const qIdx = withoutHash.indexOf('?');
  const base = qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash;
  const query = qIdx >= 0 ? withoutHash.slice(qIdx + 1) : '';
  const params = new URLSearchParams(query);
  for (const [key, val] of Object.entries(updates)) {
    if (val === null || val === undefined || val === '') {
      params.delete(key);
    } else {
      params.set(key, String(val));
    }
  }
  const qs = params.toString();
  return `${base}${qs ? `?${qs}` : ''}${hash}`;
}

/**
 * Validates that a Cinemeta search candidate genuinely matches the requested title (and year when present)
 * before allowing its IMDb ID / metadata to overwrite a card.
 */
export function isCinemetaTitleMatch(
  queryTitle: string,
  candidateTitle: string,
  queryYear?: string | number,
  candidateYear?: string | number
): boolean {
  const norm = (s: string) =>
    String(s || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/\(\d{4}\)/g, ' ')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();

  const qNorm = norm(queryTitle);
  const cNorm = norm(candidateTitle);
  if (!qNorm || !cNorm) return false;

  const parseYear = (y?: string | number): number => {
    const m = String(y || '').match(/\b(19\d{2}|20\d{2})\b/);
    return m ? Number(m[1]) : 0;
  };
  const qY = parseYear(queryYear);
  const cY = parseYear(candidateYear);
  if (qY > 0 && cY > 0 && Math.abs(qY - cY) > 2) {
    return false;
  }

  const qCompact = qNorm.replace(/\s+/g, '');
  const cCompact = cNorm.replace(/\s+/g, '');
  if (qCompact === cCompact) return true;

  const qTokens = qNorm.split(/\s+/).filter(Boolean);
  const cTokens = cNorm.split(/\s+/).filter(Boolean);
  if (qTokens.length === 0 || cTokens.length === 0) return false;

  const cSet = new Set(cTokens);
  const overlap = qTokens.filter((t) => cSet.has(t)).length;
  const ratio = overlap / Math.max(qTokens.length, cTokens.length);
  if (ratio >= 0.75) return true;

  // Short exact prefix/subset only when all tokens of the query appear and lengths are close
  if (
    qTokens.length >= 2 &&
    overlap === qTokens.length &&
    cTokens.length <= qTokens.length + 1
  ) {
    return true;
  }

  return false;
}

/**
 * Extracts a safe playback resume position (seconds) from `lastPlaybackTimeRef`,
 * strictly verifying that the snapshot belongs to the SAME VOD item AND (for series)
 * the SAME season & episode so Ep 1's timestamp never leaks into Ep 2 during failover.
 */
export function resolveSameEpisodePlaybackCurSec(
  snap:
    | { vodId?: string; season?: number; episode?: number; cur: number }
    | null
    | undefined,
  current: {
    vodId: string;
    type: 'movie' | 'series' | string;
    season: number;
    episode: number;
    fallbackStartSec?: number;
  }
): number {
  const matchesVod = Boolean(
    snap &&
      snap.cur > 0 &&
      (!snap.vodId || snap.vodId === current.vodId) &&
      (current.type !== 'series' ||
        (snap.season === current.season && snap.episode === current.episode))
  );
  if (matchesVod && snap) {
    return Math.max(0, Math.floor(snap.cur));
  }
  return Math.max(0, Math.floor(current.fallbackStartSec || 0));
}

/**
 * Resolves live TV EPG for `/remote`, automatically ignoring stale `activeLiveTv.epgTitle/epgEnd`
 * pushed by the TV once `epgEnd <= nowMs` so the progress bar and show title advance seamlessly.
 */
export function resolveEffectiveLiveTvEpg(
  liveTv: {
    epgTitle?: string;
    epgStart?: number;
    epgEnd?: number;
    epgNext?: string;
    epgNextStart?: number;
  },
  localEpg:
    | {
        now?: { title: string; start: number; stop: number };
        next?: { title: string; start: number; stop: number };
      }
    | null
    | undefined,
  nowMs: number
): {
  title: string;
  start: number;
  stop: number;
  nextTitle: string;
  nextStart: number;
  hasWindow: boolean;
  progressPct: number;
  remainingMin: number;
} {
  const remoteEnd = Number(liveTv.epgEnd || 0);
  const remoteStart = Number(liveTv.epgStart || 0);
  const remoteIsExpired = remoteEnd > 0 && remoteEnd <= nowMs;
  const remoteValid = Boolean(liveTv.epgTitle) && !remoteIsExpired;

  const title = (remoteValid ? liveTv.epgTitle : '') || localEpg?.now?.title || '';
  const start = (remoteValid && remoteStart > 0 ? remoteStart : 0) || localEpg?.now?.start || 0;
  const stop = (remoteValid && remoteEnd > nowMs ? remoteEnd : 0) || localEpg?.now?.stop || 0;

  const remoteNextStart = Number(liveTv.epgNextStart || 0);
  const remoteNextValid =
    Boolean(liveTv.epgNext) &&
    !remoteIsExpired &&
    (remoteNextStart <= 0 || remoteNextStart > nowMs - 60_000);
  const nextTitle = (remoteNextValid ? liveTv.epgNext : '') || localEpg?.next?.title || '';
  const nextStart =
    (remoteNextValid && remoteNextStart > 0 ? remoteNextStart : 0) ||
    localEpg?.next?.start ||
    0;

  const hasWindow = start > 0 && stop > start && stop > nowMs;
  const progressPct = hasWindow
    ? Math.min(100, Math.max(0, Math.round(((nowMs - start) / (stop - start)) * 100)))
    : 0;
  const remainingMin = hasWindow ? Math.max(1, Math.ceil((stop - nowMs) / 60_000)) : 0;

  return {
    title,
    start,
    stop,
    nextTitle,
    nextStart,
    hasWindow,
    progressPct,
    remainingMin,
  };
}

/**
 * Extracts the 6-hex-character AVC profile/compatibility/level code (e.g. `640028`)
 * from an fMP4 `ftyp+moov` init segment containing an `avcC` box.
 * Returns `null` if `avcC` is not present yet in the buffer.
 */
export function extractAvcCodecHexFromMp4Init(buf: Uint8Array): string | null {
  if (!buf || buf.length < 12) return null;
  for (let i = 0; i < buf.length - 8; i++) {
    if (
      buf[i] === 0x61 &&
      buf[i + 1] === 0x76 &&
      buf[i + 2] === 0x63 &&
      buf[i + 3] === 0x43
    ) {
      const p = buf[i + 5].toString(16).padStart(2, '0');
      const c = buf[i + 6].toString(16).padStart(2, '0');
      const l = buf[i + 7].toString(16).padStart(2, '0');
      return `${p}${c}${l}`;
    }
  }
  return null;
}

export const SERIES_PREFERRED_SOURCE_STORAGE_KEY = 'filmio_series_preferred_source_v1';

export interface SeriesPreferredSourcePref {
  server: 'filelist_torrent' | 'kinogram_hls';
  preferQuality?: '4k' | '1080' | '720';
  torrentId?: number;
  season?: number;
  isSeasonPack?: boolean;
  releaseTitle?: string;
  updatedAt: number;
}

/**
 * Infers the normalized resolution tier (`4k` | `1080` | `720`) from a quality badge and/or release title.
 */
export function inferVodQualityTier(
  quality?: string,
  releaseTitle?: string
): '4k' | '1080' | '720' | undefined {
  const combined = `${String(quality || '')} ${String(releaseTitle || '')}`.toLowerCase();
  if (!combined.trim()) return undefined;
  if (/\b(2160p?|4k|uhd)\b/.test(combined)) return '4k';
  if (/\b(1080p?|full\s*hd|fhd)\b/.test(combined)) return '1080';
  if (/\b720p?\b/.test(combined)) return '720';
  return undefined;
}

/**
 * Returns true when a series torrent release title represents a multi-episode season pack
 * (e.g. `MobLand.S01.2160p...`, `Полярный (4 сезон: 1-17 серии из 17)`) rather than a single episode
 * (`S01E01`, `1x02`, `[4x07]`).
 */
export function isSeriesSeasonPackRelease(
  releaseTitle?: string,
  targetSeason?: number
): boolean {
  const rel = String(releaseTitle || '').trim();
  if (!rel) return false;
  if (/\bS\d{1,2}[.\s_-]*E\d{1,3}\b/i.test(rel)) return false;
  if (/\b\d{1,2}x\d{1,3}\b(?!\s*[-–]\s*\d)/i.test(rel)) return false;
  if (/\[\s*S?\d{1,2}[xх]\d{1,3}(?:\s*из\s*\d+)?\s*\]/i.test(rel) && !/[-–]/.test(rel)) {
    return false;
  }
  const s = Number(targetSeason || 0);
  if (s > 0) {
    const sPad = String(s).padStart(2, '0');
    const matchesSeason =
      new RegExp(`\\bS0?${s}\\b(?!\\s*E\\d)`, 'i').test(rel) ||
      new RegExp(`\\bS${sPad}\\b(?!\\s*E\\d)`, 'i').test(rel) ||
      new RegExp(`\\bSeason[.\\s_-]*0?${s}\\b`, 'i').test(rel) ||
      new RegExp(`\\b0?${s}\\s*сезон`, 'i').test(rel) ||
      new RegExp(`сезон\\s*0?${s}\\b`, 'i').test(rel) ||
      new RegExp(`\\[\\s*0?${s}[xх]\\s*\\d+\\s*[-–]\\s*\\d+`, 'i').test(rel) ||
      /все\s*сезоны|complete\s*series/i.test(rel);
    if (matchesSeason) return true;
  }
  return /\b(?:S\d{1,2}|Season\s*\d+|сезон|\d+\s*[-–]\s*\d+\s*сери)/i.test(rel);
}

/**
 * Resolves how a series' remembered user source/quality preference (e.g. user picked a 4K source
 * on Episode 1) should be applied when advancing to Episode 2, 3, ... or another season.
 */
export function resolveSeriesSavedSourceForEpisode(
  pref: SeriesPreferredSourcePref | null | undefined,
  season: number
): {
  preferredServer?: 'filelist_torrent' | 'kinogram_hls';
  preferredMaxQ?: '4k' | '1080';
  reusePackTorrentId?: number;
} {
  if (!pref || !pref.server) return {};
  const preferredServer = pref.server;
  const preferredMaxQ: '4k' | '1080' | undefined =
    pref.preferQuality === '4k'
      ? '4k'
      : pref.preferQuality === '1080'
        ? '1080'
        : undefined;
  const reusePackTorrentId =
    pref.server === 'filelist_torrent' &&
    pref.isSeasonPack &&
    typeof pref.torrentId === 'number' &&
    pref.torrentId !== 0 &&
    pref.season === season
      ? pref.torrentId
      : undefined;
  return { preferredServer, preferredMaxQ, reusePackTorrentId };
}

export function loadSeriesPreferredSource(
  item:
    | {
        id?: string;
        imdbId?: string;
        kpId?: string | number;
        iedemFid?: number;
        name?: string;
      }
    | null
    | undefined,
  meta?: {
    id?: string;
    imdbId?: string;
    kpId?: string | number;
    iedemFid?: number;
    name?: string;
  } | null
): SeriesPreferredSourcePref | null {
  if (!item || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SERIES_PREFERRED_SOURCE_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, SeriesPreferredSourcePref>;
    if (!map || typeof map !== 'object') return null;
    const keys = collectVodTitleSubtitleKeys(item, meta);
    let best: SeriesPreferredSourcePref | null = null;
    for (const k of keys) {
      const entry = map[k];
      if (
        entry &&
        entry.server &&
        (!best || (entry.updatedAt || 0) > (best.updatedAt || 0))
      ) {
        best = entry;
      }
    }
    return best;
  } catch {
    return null;
  }
}

export function saveSeriesPreferredSource(
  item:
    | {
        id?: string;
        imdbId?: string;
        kpId?: string | number;
        iedemFid?: number;
        name?: string;
        type?: string;
      }
    | null
    | undefined,
  pref: SeriesPreferredSourcePref,
  meta?: {
    id?: string;
    imdbId?: string;
    kpId?: string | number;
    iedemFid?: number;
    name?: string;
  } | null
): void {
  if (!item || item.type !== 'series' || typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(SERIES_PREFERRED_SOURCE_STORAGE_KEY);
    const map: Record<string, SeriesPreferredSourcePref> = raw
      ? (JSON.parse(raw) as Record<string, SeriesPreferredSourcePref>) || {}
      : {};
    const keys = collectVodTitleSubtitleKeys(item, meta);
    if (keys.length === 0) return;
    for (const k of keys) {
      map[k] = pref;
    }
    const entries = Object.entries(map);
    if (entries.length > 90) {
      entries.sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0));
      window.localStorage.setItem(
        SERIES_PREFERRED_SOURCE_STORAGE_KEY,
        JSON.stringify(Object.fromEntries(entries.slice(0, 80)))
      );
    } else {
      window.localStorage.setItem(
        SERIES_PREFERRED_SOURCE_STORAGE_KEY,
        JSON.stringify(map)
      );
    }
  } catch {
    // ignore storage quota errors
  }
}
