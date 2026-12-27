import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveEpisodeGridNavigation,
  inferGridColumnCount,
} from '../src/utils/episodeGridNav.ts';
import {
  normalizeVodMediaKey,
  buildFileListSeekUrl,
  evaluateInitialResumeSeek,
  resolveRecoveryPositionSec,
  isPrematureEndedEvent,
  resolveVodArrowKeyBehavior,
  resolveSeriesEpisodeDurationHintSec,
  shouldShowVodTopBar,
  shouldShowVodIframeFallbackBottomBar,
  formatRemoteVodEpisodeLabel,
  resolveRemoteAvailableSeasons,
  resolveRemoteSeriesSortDesc,
  isMovieProgressWatched,
  isSeriesEpisodeFinished,
  resolveSeriesContinueTarget,
  isExactZvyozdyShowItem,
  resolveVodDirectQueryTitle,
  shouldMatchCuratedVkShow,
  resolveStageTapZone,
  evaluateDoubleTapSeek,
  collectVodTitleSubtitleKeys,
  resolveVodTitleSubtitlePref,
  resolveVodOutroStartSec,
  shouldArmCreditsAutoNext,
  parseMkvChaptersForSkip,
  recordLearnedSeriesSkipIntro,
  resolveLearnedSeriesSkipIntro,
  resolveOriginalCardPosterPreference,
  pickKinopoiskCardFields,
  mergeRussianSeriesEpisodes,
  hasMeaningfulWatchProgress,
  isPhantomKinopoiskSeason,
  buildEpisodePageChunks,
  findEpisodeChunkIndex,
  evaluateMidPlaybackRebufferStorm,
  TV_OSD_PAGE_SIZE,
  computeTvOsdPageJump,
  getTvOsdPageSliceBounds,
  evaluateTripleBackToHome,
  replaceUrlQueryParams,
  isCinemetaTitleMatch,
  resolveSameEpisodePlaybackCurSec,
  resolveEffectiveLiveTvEpg,
  extractAvcCodecHexFromMp4Init,
  inferVodQualityTier,
  isSeriesSeasonPackRelease,
  resolveSeriesSavedSourceForEpisode,
} from '../src/utils/vodSeekHelpers.ts';

test('episode grid: ArrowRight walks linearly 1->13 and stops at last incomplete row (never jumps up-right)', () => {
  // 13 episodes in 4-col Details grid: rows [0..3], [4..7], [8..11], [12]
  assert.deepEqual(
    resolveEpisodeGridNavigation({
      key: 'ArrowRight',
      currentIndex: 3, // Ep 4 (end of row 1)
      totalCount: 13,
      columns: 4,
      isDrawer: false,
    }),
    { action: 'focus', index: 4 } // Ep 5
  );
  assert.deepEqual(
    resolveEpisodeGridNavigation({
      key: 'ArrowRight',
      currentIndex: 11, // Ep 12 (end of row 3)
      totalCount: 13,
      columns: 4,
      isDrawer: false,
    }),
    { action: 'focus', index: 12 } // Ep 13
  );
  // On Ep 13 (last episode), ArrowRight stays on Ep 13 instead of jumping up-right to Ep 10
  assert.deepEqual(
    resolveEpisodeGridNavigation({
      key: 'ArrowRight',
      currentIndex: 12,
      totalCount: 13,
      columns: 4,
      isDrawer: false,
    }),
    { action: 'stay' }
  );
});

test('episode grid: ArrowLeft walks backwards cleanly and only opens sidebar at Ep 1 (never leaks to Cast)', () => {
  // Ep 9 (index 8, leftmost col of row 3) -> wraps cleanly to Ep 8 (index 7)
  assert.deepEqual(
    resolveEpisodeGridNavigation({
      key: 'ArrowLeft',
      currentIndex: 8,
      totalCount: 13,
      columns: 4,
      isDrawer: false,
    }),
    { action: 'focus', index: 7 }
  );
  // Ep 1 on Details Page -> opens sidebar
  assert.deepEqual(
    resolveEpisodeGridNavigation({
      key: 'ArrowLeft',
      currentIndex: 0,
      totalCount: 13,
      columns: 4,
      isDrawer: false,
    }),
    { action: 'open_sidebar' }
  );
  // Ep 1 in In-Player Drawer -> stays put (never jumps into Season tabs)
  assert.deepEqual(
    resolveEpisodeGridNavigation({
      key: 'ArrowLeft',
      currentIndex: 0,
      totalCount: 13,
      columns: 3,
      isDrawer: true,
    }),
    { action: 'stay' }
  );
});

test('episode grid: ArrowDown / ArrowUp preserve exact column and handle incomplete final row', () => {
  // Col 2 on row 3 (index 9 = Ep 10) pressing Down when row 4 only has Ep 13 (index 12) -> lands on Ep 13
  assert.deepEqual(
    resolveEpisodeGridNavigation({
      key: 'ArrowDown',
      currentIndex: 9,
      totalCount: 13,
      columns: 4,
      isDrawer: false,
    }),
    { action: 'focus', index: 12 }
  );
  // Bottom row on Details passes through to Cast/Similar; in Drawer stays put
  assert.deepEqual(
    resolveEpisodeGridNavigation({
      key: 'ArrowDown',
      currentIndex: 12,
      totalCount: 13,
      columns: 4,
      isDrawer: false,
    }),
    { action: 'passthrough' }
  );
  assert.deepEqual(
    resolveEpisodeGridNavigation({
      key: 'ArrowDown',
      currentIndex: 12,
      totalCount: 13,
      columns: 3,
      isDrawer: true,
    }),
    { action: 'stay' }
  );
  // Row 0 ArrowUp passes through to Season tabs
  assert.deepEqual(
    resolveEpisodeGridNavigation({
      key: 'ArrowUp',
      currentIndex: 2,
      totalCount: 13,
      columns: 4,
      isDrawer: false,
    }),
    { action: 'passthrough' }
  );
  // Row 2 ArrowUp moves strictly up by column stride
  assert.deepEqual(
    resolveEpisodeGridNavigation({
      key: 'ArrowUp',
      currentIndex: 5,
      totalCount: 13,
      columns: 3,
      isDrawer: true,
    }),
    { action: 'focus', index: 2 }
  );
});

test('inferGridColumnCount detects 4-col Details grid and 3-col Drawer grid', () => {
  assert.equal(inferGridColumnCount([538, 538, 538, 538, 776, 776]), 4);
  assert.equal(inferGridColumnCount([141, 141, 142, 242, 242, 242]), 3);
  assert.equal(inferGridColumnCount([100]), 1);
});

test('evaluateInitialResumeSeek NEVER jumps back to startAtSeconds after user seeks', () => {
  // Before user seeks: initial resume triggers seek to 3126s
  assert.deepEqual(
    evaluateInitialResumeSeek({
      isFileListStream: false,
      appliedStart: false,
      userHasSeeked: false,
      targetStartSec: 3126,
      currentTimeSec: 0,
      durationSec: 4697,
      isSeeking: false,
      readyState: 2,
      lastSeekAttemptMs: 0,
      nowMs: 5000,
      isHls: false,
    }),
    { kind: 'seek', targetSec: 3126 }
  );

  // Immediately after user seeks to 3522s (even while appliedStart was still false!): MUST NOT jump back to 3126s!
  assert.deepEqual(
    evaluateInitialResumeSeek({
      isFileListStream: false,
      appliedStart: false,
      userHasSeeked: true,
      targetStartSec: 3126,
      currentTimeSec: 3522,
      durationSec: 4697,
      isSeeking: true,
      readyState: 1,
      lastSeekAttemptMs: 0,
      nowMs: 10000,
      isHls: false,
    }),
    { kind: 'none' }
  );

  // HLS resume seek (e.g. VK HLS fallback) triggers immediately when lastSeekAttemptMs=0 instead of playing 16s from 0:00
  assert.deepEqual(
    evaluateInitialResumeSeek({
      isFileListStream: false,
      appliedStart: false,
      userHasSeeked: false,
      targetStartSec: 3225,
      currentTimeSec: 0,
      durationSec: 6336,
      isSeeking: false,
      readyState: 1,
      lastSeekAttemptMs: 0,
      nowMs: 1200,
      isHls: true,
    }),
    { kind: 'seek', targetSec: 3225 }
  );

  // HLS retry cooldown (4000ms) is respected after a real seek attempt, then retries after >= 4000ms
  assert.deepEqual(
    evaluateInitialResumeSeek({
      isFileListStream: false,
      appliedStart: false,
      userHasSeeked: false,
      targetStartSec: 3225,
      currentTimeSec: 2,
      durationSec: 6336,
      isSeeking: false,
      readyState: 2,
      lastSeekAttemptMs: 10000,
      nowMs: 13000,
      isHls: true,
    }),
    { kind: 'wait' }
  );
  assert.deepEqual(
    evaluateInitialResumeSeek({
      isFileListStream: false,
      appliedStart: false,
      userHasSeeked: false,
      targetStartSec: 3225,
      currentTimeSec: 4,
      durationSec: 6336,
      isSeeking: false,
      readyState: 2,
      lastSeekAttemptMs: 10000,
      nowMs: 14000,
      isHls: true,
    }),
    { kind: 'seek', targetSec: 3225 }
  );
});

test('buildFileListSeekUrl never duplicates start= or audio= and never leaves malformed ?& / &&', () => {
  const url1 = buildFileListSeekUrl(
    '/api/filelist/stream?id=980978&fileIdx=0&orig=1&subLang=ro&start=0&maxw=1920',
    900,
    { forcedAudioIdx: 0 }
  );
  assert.equal(
    url1,
    '/api/filelist/stream?id=980978&fileIdx=0&orig=1&subLang=ro&maxw=1920&start=900&audio=0'
  );
  assert.equal((url1.match(/start=/g) || []).length, 1);
  assert.equal((url1.match(/audio=/g) || []).length, 1);
  assert.ok(!url1.includes('&&') && !url1.includes('?&'));

  const url2 = buildFileListSeekUrl(
    '/api/filelist/stream?start=120&id=55&audio=1',
    360,
    { forcedAudioIdx: 2, isForeign: true }
  );
  assert.equal(url2, '/api/filelist/stream?id=55&orig=1&start=360&audio=2');
});

test('normalizeVodMediaKey matches identically with or without subLang/subIdx params', () => {
  const k1 = normalizeVodMediaKey(1, 2, '/api/filelist/stream?id=55&fileIdx=1&subLang=ro');
  const k2 = normalizeVodMediaKey(1, 2, '/api/filelist/stream?id=55&fileIdx=1&subLang=ro&subIdx=3');
  assert.equal(k1, k2);
});

test('resolveRecoveryPositionSec preserves backward seek instead of snapping forward to stale currentTimeSec', () => {
  // User started at 2726s (45:26), seeked BACKWARD to 600s (10:00) where video is at t=4s with streamOffset=600
  const pos = resolveRecoveryPositionSec({
    isFileListStream: true,
    isSeekingFileList: false,
    streamOffsetSec: 600,
    videoCurrentTime: 4,
    videoReadyState: 2,
    lastTrackedTimeSec: 2726,
  });
  assert.equal(pos, 604);
});

test('isPrematureEndedEvent catches LG webOS premature EOF even when video.currentTime snaps to duration-5', () => {
  // Exact real bug from Кстати S1E100: user was at 139s out of 5747s, then LG webOS snapped currentTime to 5742 and fired ended!
  assert.equal(
    isPrematureEndedEvent({
      lastStableTimeSec: 139,
      reportedCurrentTimeSec: 5742,
      durationSec: 5747,
      isUserPaused: false,
    }),
    true
  );

  // Mid-episode premature EOF where currentTime stayed at 139s
  assert.equal(
    isPrematureEndedEvent({
      lastStableTimeSec: 139,
      reportedCurrentTimeSec: 139,
      durationSec: 5747,
      isUserPaused: false,
    }),
    true
  );

  // Genuine end of episode (within last 3 minutes)
  assert.equal(
    isPrematureEndedEvent({
      lastStableTimeSec: 5620,
      reportedCurrentTimeSec: 5747,
      durationSec: 5747,
      isUserPaused: false,
    }),
    false
  );

  // Short clip (< 5 min) should never trigger premature-EOF recovery
  assert.equal(
    isPrematureEndedEvent({
      lastStableTimeSec: 120,
      reportedCurrentTimeSec: 200,
      durationSec: 200,
      isUserPaused: false,
    }),
    false
  );
});

test('resolveVodArrowKeyBehavior: ArrowLeft/ArrowRight SEEK by default (including start/hover/mouse-click OSD) and navigate OSD ONLY when explicitly in OSD nav mode', () => {
  const base = {
    key: 'ArrowRight',
    isTextInputFocused: false,
    isAnyOverlayOpen: false,
    isVodOsdVisible: false,
    isOsdNavActive: false,
    isOsdButtonFocused: false,
    isTimelineSliderFocused: false,
  };

  // 1. Watching normally (OSD hidden) -> SEEK
  assert.equal(resolveVodArrowKeyBehavior(base), 'seek');
  assert.equal(resolveVodArrowKeyBehavior({ ...base, key: 'ArrowLeft' }), 'seek');

  // 2. OSD passively visible (video just started, mouse moved, Magic Remote cursor moved) -> SEEK, never walk OSD!
  assert.equal(
    resolveVodArrowKeyBehavior({
      ...base,
      isVodOsdVisible: true,
      isOsdNavActive: false,
      isOsdButtonFocused: false,
    }),
    'seek'
  );

  // 3. Mouse-clicked a button on OSD (e.g. Play/Pause/Mute) without entering D-pad OSD nav -> SEEK!
  assert.equal(
    resolveVodArrowKeyBehavior({
      ...base,
      isVodOsdVisible: true,
      isOsdNavActive: false,
      isOsdButtonFocused: true,
    }),
    'seek'
  );

  // 4. User explicitly entered OSD navigation (OK/Enter or ArrowDown into OSD) and is focused on an OSD button -> OSD NAV!
  assert.equal(
    resolveVodArrowKeyBehavior({
      ...base,
      isVodOsdVisible: true,
      isOsdNavActive: true,
      isOsdButtonFocused: true,
    }),
    'osd_nav'
  );
  assert.equal(
    resolveVodArrowKeyBehavior({
      ...base,
      key: 'ArrowLeft',
      isVodOsdVisible: true,
      isOsdNavActive: true,
      isOsdButtonFocused: true,
    }),
    'osd_nav'
  );

  // 5. Focused on Timeline Seek Slider inside OSD -> ALWAYS SEEK (even in OSD nav mode)
  assert.equal(
    resolveVodArrowKeyBehavior({
      ...base,
      isVodOsdVisible: true,
      isOsdNavActive: true,
      isOsdButtonFocused: true,
      isTimelineSliderFocused: true,
    }),
    'seek'
  );

  // 6. OSD hid (Back or auto-hide) -> back to SEEK immediately even if flag hadn't cleared yet
  assert.equal(
    resolveVodArrowKeyBehavior({
      ...base,
      isVodOsdVisible: false,
      isOsdNavActive: true,
      isOsdButtonFocused: true,
    }),
    'seek'
  );

  // 7. Subtitles/Audio/Quality popover, Episodes drawer, Info sheet, or text input open -> IGNORE (handled by overlay)
  assert.equal(
    resolveVodArrowKeyBehavior({ ...base, isAnyOverlayOpen: true }),
    'ignore'
  );
  assert.equal(
    resolveVodArrowKeyBehavior({ ...base, isTextInputFocused: true }),
    'ignore'
  );
  assert.equal(
    resolveVodArrowKeyBehavior({ ...base, key: 'ArrowUp' }),
    'ignore'
  );
});

test('resolveSeriesEpisodeDurationHintSec prioritizes real probed & watched episode durations over generic 30-min/45-min metadata guesses', () => {
  // 1. Real probed duration always wins
  assert.equal(
    resolveSeriesEpisodeDurationHintSec({
      mediaType: 'series',
      probedDurationSec: 1422,
      currentEpisodeSavedDurationSec: 1800,
      otherEpisodeDurationsSec: [1351, 1437],
      metadataRuntimeRaw: '30 min',
    }),
    1422
  );

  // 2. Polyarnyi S4E7 before probe settles: median of real watched episodes (~23 min) beats generic Kinopoisk "30 min" (1800s)!
  assert.equal(
    resolveSeriesEpisodeDurationHintSec({
      mediaType: 'series',
      probedDurationSec: 0,
      currentEpisodeSavedDurationSec: 0,
      otherEpisodeDurationsSec: [1351, 1437, 1401, 1398],
      metadataRuntimeRaw: '30 min',
    }),
    1400
  );

  // 3. Exact saved duration of the current episode beats series runtime
  assert.equal(
    resolveSeriesEpisodeDurationHintSec({
      mediaType: 'series',
      probedDurationSec: 0,
      currentEpisodeSavedDurationSec: 1215,
      otherEpisodeDurationsSec: [1351, 1437],
      metadataRuntimeRaw: '30 min',
    }),
    1215
  );

  // 4. Falls back to metadata runtime ONLY when zero real episode durations exist
  assert.equal(
    resolveSeriesEpisodeDurationHintSec({
      mediaType: 'series',
      probedDurationSec: 0,
      currentEpisodeSavedDurationSec: 0,
      otherEpisodeDurationsSec: [],
      metadataRuntimeRaw: '24 min',
    }),
    1440
  );

  // 5. No known duration at all -> returns 0 (never lies with a fake 45-min / 60-min duration to /remote!)
  assert.equal(
    resolveSeriesEpisodeDurationHintSec({
      mediaType: 'series',
      probedDurationSec: 0,
      currentEpisodeSavedDurationSec: 0,
      otherEpisodeDurationsSec: [],
      metadataRuntimeRaw: '',
    }),
    0
  );
});

test('shouldShowVodTopBar hides top bar when active server is playing even if inactive background server is still loading', () => {
  // Exact Polyarnyi bug: Kinozal/FileList is already playing and OSD auto-hid,
  // while background Direct Stream resolver (isDirectStreamLoading) is still spinning -> Top Bar MUST stay HIDDEN!
  assert.equal(
    shouldShowVodTopBar({
      isVodOsdVisible: false,
      isEpisodesDrawerOpen: false,
      isInfoSheetOpen: false,
      isYouTubeItem: false,
      ytUseEmbedFallback: false,
      activeServer: 'filelist_torrent',
      isDirectStreamLoading: true,
      isFileListStreamLoading: false,
      hasDirectStreamReady: false,
      hasFileListStreamReady: true,
    }),
    false
  );

  // When ACTIVE server (filelist_torrent) is still loading and has no stream yet -> Top Bar MUST show so user can Back out
  assert.equal(
    shouldShowVodTopBar({
      isVodOsdVisible: false,
      isEpisodesDrawerOpen: false,
      isInfoSheetOpen: false,
      isYouTubeItem: false,
      ytUseEmbedFallback: false,
      activeServer: 'filelist_torrent',
      isDirectStreamLoading: false,
      isFileListStreamLoading: true,
      hasDirectStreamReady: false,
      hasFileListStreamReady: false,
    }),
    true
  );

  // When OSD is explicitly woken -> Top Bar shows
  assert.equal(
    shouldShowVodTopBar({
      isVodOsdVisible: true,
      isEpisodesDrawerOpen: false,
      isInfoSheetOpen: false,
      isYouTubeItem: false,
      ytUseEmbedFallback: false,
      activeServer: 'filelist_torrent',
      isDirectStreamLoading: false,
      isFileListStreamLoading: false,
      hasDirectStreamReady: false,
      hasFileListStreamReady: true,
    }),
    true
  );
});

test('formatRemoteVodEpisodeLabel formats 3-digit episodes concisely so episode number is never truncated', () => {
  assert.equal(formatRemoteVodEpisodeLabel(1, 105), 'S1 · Ep. 105');
  assert.equal(formatRemoteVodEpisodeLabel(4, 8), 'S4 · Ep. 8');
  assert.equal(formatRemoteVodEpisodeLabel(1, 105, 105, 120), 'S1 · Ep. 105 (105/120)');
  assert.equal(formatRemoteVodEpisodeLabel(1, 105, 120, 120), 'S1 · Ep. 105');
  assert.equal(formatRemoteVodEpisodeLabel(0, 1), '');
});

test('resolveRemoteAvailableSeasons strips phantom S2/S3/S4 on single-season Kstati while preserving multi-season series', () => {
  // 1. Exact Kstati bug: TV sent poisoned availableSeasons=[1,2,3,4], 120 episodes in S1, Cinemeta has ONLY S1 (85 eps)
  assert.deepEqual(
    resolveRemoteAvailableSeasons({
      metaSeasons: { 1: Array.from({ length: 85 }) },
      tvAvailableSeasons: [1, 2, 3, 4],
      tvCurrentSeason: 1,
      tvEpisodesInCurrentSeasonCount: 120,
      isCurrentlyPlayingThis: true,
      isLoadingMeta: false,
    }),
    [1]
  );

  // 2. Kstati even BEFORE Cinemeta finishes loading (tvEpisodesInCurrentSeasonCount = 120 in S1!)
  assert.deepEqual(
    resolveRemoteAvailableSeasons({
      metaSeasons: {},
      tvAvailableSeasons: [1, 2, 3, 4],
      tvCurrentSeason: 1,
      tvEpisodesInCurrentSeasonCount: 120,
      isCurrentlyPlayingThis: true,
      isLoadingMeta: true,
    }),
    [1]
  );

  // 3. Multi-season Russian series (Polyarnyi): Cinemeta has S1..S3, TV Kinozal also has S4 -> KEEP ALL [1,2,3,4]!
  assert.deepEqual(
    resolveRemoteAvailableSeasons({
      metaSeasons: {
        1: Array.from({ length: 16 }),
        2: Array.from({ length: 16 }),
        3: Array.from({ length: 16 }),
      },
      tvAvailableSeasons: [1, 2, 3, 4],
      tvCurrentSeason: 4,
      tvEpisodesInCurrentSeasonCount: 16,
      isCurrentlyPlayingThis: true,
      isLoadingMeta: false,
    }),
    [1, 2, 3, 4]
  );

  // 4. Normal 1-season mini-series (The Innocent): Cinemeta has S1 (8 eps), poisoned TV sends [1,2,3,4] -> ONLY [1]!
  assert.deepEqual(
    resolveRemoteAvailableSeasons({
      metaSeasons: { 1: Array.from({ length: 8 }) },
      tvAvailableSeasons: [1, 2, 3, 4],
      tvCurrentSeason: 1,
      tvEpisodesInCurrentSeasonCount: 8,
      isCurrentlyPlayingThis: true,
      isLoadingMeta: false,
    }),
    [1]
  );
});

test('resolveRemoteSeriesSortDesc honors cloud episodesSortDesc and falls back to per-series localStorage across alias keys', () => {
  // Cloud progress from TV already saved N -> 1 (true) for Kstati -> Remote honors immediately!
  assert.equal(
    resolveRemoteSeriesSortDesc({
      keys: ['tt27998787', 'kp_5318639'],
      cloudSortDesc: true,
      localSortMap: {},
    }),
    true
  );

  // Cloud explicitly toggled back to 1 -> N (false) -> Remote honors false
  assert.equal(
    resolveRemoteSeriesSortDesc({
      keys: ['tt27998787'],
      cloudSortDesc: false,
      localSortMap: { tt27998787: 'desc' },
    }),
    false
  );

  // Brand-new series not yet in cloud progress -> reads saved localStorage via imdbId alias
  assert.equal(
    resolveRemoteSeriesSortDesc({
      keys: ['kp_5318639', 'tt27998787'],
      cloudSortDesc: undefined,
      localSortMap: { tt27998787: 'desc' },
    }),
    true
  );

  // Unseen series defaults cleanly to ascending (1 -> N)
  assert.equal(
    resolveRemoteSeriesSortDesc({
      keys: ['tt9999999'],
      cloudSortDesc: undefined,
      localSortMap: {},
    }),
    false
  );
});

test('isMovieProgressWatched marks movies watched at end credits or >= 95% and keeps mid-movie progress in Continue Watching', () => {
  // Real QNAP entries: Tony (isWatched=true from credits) & The Hidden Face (isWatched=true) -> watched!
  assert.equal(isMovieProgressWatched(6113, 7200, true), true);
  assert.equal(isMovieProgressWatched(5427, 5775, true), true);

  // Real QNAP entries: Коммерсант (95.1%), Tenzing (95.4%), and 94.76% rounding to displayed "95%" -> watched!
  assert.equal(isMovieProgressWatched(5475, 5760, undefined), true);
  assert.equal(isMovieProgressWatched(7190, 7534, false), true);
  assert.equal(isMovieProgressWatched(3036, 3204, false), true); // 94.76% -> rounds to 95%!

  // Real QNAP JonBenet S1:E4 (3036/3204 = 94.76% -> displayed as 95%, isWatched=false) MUST advance to S1:E5!
  const jonbenet = resolveSeriesContinueTarget({
    season: 1,
    episode: 4,
    currentTime: 3036,
    duration: 3204,
    totalEpisodesInSeason: 6,
    totalSeasons: 1,
    episodeProgressMap: {
      S1E4: { currentTime: 3036, duration: 3204, isWatched: false },
    },
  });
  assert.equal(jonbenet.season, 1);
  assert.equal(jonbenet.episode, 5);
  assert.equal(jonbenet.currentTime, 0);
  assert.equal(jonbenet.advancedToNext, true);
  assert.equal(jonbenet.isNextUp, true);

  // Mid-movie progress (< 95%, credits not reached yet) -> stays in Continue Watching!
  assert.equal(isMovieProgressWatched(5400, 6000, false), false); // 90%
  assert.equal(isMovieProgressWatched(5699, 6300, undefined), false); // 90.5%
  assert.equal(isMovieProgressWatched(2388, 9644, false), false); // 24.8%

  // Explicitly marked unwatched at 0s -> unwatched!
  assert.equal(isMovieProgressWatched(0, 7200, false), false);
});

test('resolveStageTapZone and evaluateDoubleTapSeek implement YouTube/VLC left/right double-tap cumulative seek', () => {
  // Zone classification: left 35%, center 30%, right 35%
  assert.equal(resolveStageTapZone(100, 0, 1000), 'left');
  assert.equal(resolveStageTapZone(349, 0, 1000), 'left');
  assert.equal(resolveStageTapZone(500, 0, 1000), 'center');
  assert.equal(resolveStageTapZone(651, 0, 1000), 'right');
  assert.equal(resolveStageTapZone(950, 0, 1000), 'right');

  // Center tap always toggles OSD immediately
  assert.deepEqual(
    evaluateDoubleTapSeek({
      zone: 'center',
      nowMs: 1000,
      lastTapZone: null,
      lastTapAtMs: 0,
      activeChainSide: null,
      activeChainUntilMs: 0,
    }),
    { action: 'single_tap_osd' }
  );

  // 1st tap on right edge -> pending single tap
  const first = evaluateDoubleTapSeek({
    zone: 'right',
    nowMs: 1000,
    lastTapZone: null,
    lastTapAtMs: 0,
    activeChainSide: null,
    activeChainUntilMs: 0,
  });
  assert.deepEqual(first, { action: 'pending_single_tap', zone: 'right', tapAtMs: 1000 });

  // 2nd tap on right edge within 300ms -> seeks +10s and opens 750ms chain
  const second = evaluateDoubleTapSeek({
    zone: 'right',
    nowMs: 1220,
    lastTapZone: 'right',
    lastTapAtMs: 1000,
    activeChainSide: null,
    activeChainUntilMs: 0,
  });
  assert.equal(second.action, 'seek');
  if (second.action === 'seek') {
    assert.equal(second.side, 'right');
    assert.equal(second.deltaSec, 10);
    assert.equal(second.nextChainUntilMs, 1970);
  }

  // 3rd tap on right edge within 750ms chain -> seeks another +10s immediately (no need for pairs!)
  const third = evaluateDoubleTapSeek({
    zone: 'right',
    nowMs: 1650,
    lastTapZone: 'right',
    lastTapAtMs: 1220,
    activeChainSide: 'right',
    activeChainUntilMs: 1970,
  });
  assert.equal(third.action, 'seek');
  if (third.action === 'seek') {
    assert.equal(third.deltaSec, 10);
  }

  // Double-tap on left edge -> seeks -10s
  const leftSeek = evaluateDoubleTapSeek({
    zone: 'left',
    nowMs: 3200,
    lastTapZone: 'left',
    lastTapAtMs: 3000,
    activeChainSide: null,
    activeChainUntilMs: 0,
  });
  assert.equal(leftSeek.action, 'seek');
  if (leftSeek.action === 'seek') {
    assert.equal(leftSeek.side, 'left');
    assert.equal(leftSeek.deltaSec, -10);
  }

  // Tapping opposite side after right tap resets cleanly to pending single tap (no accidental seek)
  const opposite = evaluateDoubleTapSeek({
    zone: 'left',
    nowMs: 1200,
    lastTapZone: 'right',
    lastTapAtMs: 1000,
    activeChainSide: null,
    activeChainUntilMs: 0,
  });
  assert.equal(opposite.action, 'pending_single_tap');
});

test('resolveSeriesContinueTarget advances finished 99%/credits episode (Polyarny S4:E7 -> S4:E8, Dexter S1:E8 -> S1:E9) instead of sticking at 99%', () => {
  // 1. Exact real Polyarny S4:E7 (1402/1422 = 98.6% -> 99%) with 17 eps in season, 6 seasons -> MUST advance to S4:E8 at 0s!
  const polyarny = resolveSeriesContinueTarget({
    season: 4,
    episode: 7,
    currentTime: 1402,
    duration: 1422,
    totalEpisodesInSeason: 17,
    totalSeasons: 6,
    episodeProgressMap: {
      S4E6: { currentTime: 1369, duration: 1398, isWatched: true },
      S4E7: { currentTime: 1406, duration: 1422, isWatched: true },
    },
  });
  assert.deepEqual(polyarny, {
    season: 4,
    episode: 8,
    currentTime: 0,
    duration: 1422,
    advancedToNext: true,
    isNextUp: true,
    allCompleted: false,
  });

  // 2. Real Dexter: Resurrection S1:E8 (2628/2705 = 97.2%) -> MUST advance to S1:E9!
  const dexter = resolveSeriesContinueTarget({
    season: 1,
    episode: 8,
    currentTime: 2628,
    duration: 2705,
    totalEpisodesInSeason: 10,
    totalSeasons: 2,
    episodeProgressMap: {
      S1E8: { currentTime: 2628, duration: 2705, isWatched: true },
    },
  });
  assert.equal(dexter.season, 1);
  assert.equal(dexter.episode, 9);
  assert.equal(dexter.currentTime, 0);
  assert.equal(dexter.advancedToNext, true);
  assert.equal(dexter.isNextUp, true);
  assert.equal(dexter.allCompleted, false);

  // 3. End of season boundary: S4:E17 (last of 17 eps in S4, totalSeasons=6) finished -> MUST advance to S5:E1!
  const seasonEnd = resolveSeriesContinueTarget({
    season: 4,
    episode: 17,
    currentTime: 1410,
    duration: 1420,
    totalEpisodesInSeason: 17,
    totalSeasons: 6,
    episodeProgressMap: {
      S4E17: { currentTime: 1410, duration: 1420, isWatched: true },
    },
  });
  assert.equal(seasonEnd.season, 5);
  assert.equal(seasonEnd.episode, 1);
  assert.equal(seasonEnd.currentTime, 0);
  assert.equal(seasonEnd.advancedToNext, true);
  assert.equal(seasonEnd.isNextUp, true);
  assert.equal(seasonEnd.allCompleted, false);

  // 4. Skips already-watched S4:E8 and preserves partial progress on S4:E9 (320s)!
  const skipWatched = resolveSeriesContinueTarget({
    season: 4,
    episode: 7,
    currentTime: 1405,
    duration: 1422,
    totalEpisodesInSeason: 17,
    totalSeasons: 6,
    episodeProgressMap: {
      S4E7: { currentTime: 1405, duration: 1422, isWatched: true },
      S4E8: { currentTime: 1340, duration: 1351, isWatched: true },
      S4E9: { currentTime: 320, duration: 1380, isWatched: false },
    },
  });
  assert.equal(skipWatched.season, 4);
  assert.equal(skipWatched.episode, 9);
  assert.equal(skipWatched.currentTime, 320);
  assert.equal(skipWatched.duration, 1380);
  assert.equal(skipWatched.advancedToNext, true);
  assert.equal(skipWatched.isNextUp, false);

  // 5. Final episode of final season finished (S1:E16 of 16, totalSeasons=1) -> allCompleted=true!
  const seriesDone = resolveSeriesContinueTarget({
    season: 1,
    episode: 16,
    currentTime: 1390,
    duration: 1404,
    totalEpisodesInSeason: 16,
    totalSeasons: 1,
    episodeProgressMap: {
      S1E16: { currentTime: 1390, duration: 1404, isWatched: true },
    },
  });
  assert.equal(seriesDone.allCompleted, true);
  assert.equal(seriesDone.advancedToNext, false);

  // 6. Mid-episode pause at 86% of 60-min drama (8.4 min left, even if legacy isWatched=true) -> stays on S4:E7!
  assert.equal(
    isSeriesEpisodeFinished({ currentTime: 3096, duration: 3600, isWatched: true }),
    false
  );
  const midDrama = resolveSeriesContinueTarget({
    season: 4,
    episode: 7,
    currentTime: 3096,
    duration: 3600,
    totalEpisodesInSeason: 17,
    totalSeasons: 6,
    episodeProgressMap: {
      S4E7: { currentTime: 3096, duration: 3600, isWatched: true },
    },
  });
  assert.equal(midDrama.season, 4);
  assert.equal(midDrama.episode, 7);
  assert.equal(midDrama.currentTime, 3096);
  assert.equal(midDrama.advancedToNext, false);

  // 7. Already started S4:E8 at 2s right after S4:E7 watched -> stays S4:E8 with isNextUp=true!
  const justStartedNext = resolveSeriesContinueTarget({
    season: 4,
    episode: 8,
    currentTime: 2,
    duration: 1351,
    totalEpisodesInSeason: 17,
    totalSeasons: 6,
    episodeProgressMap: {
      S4E7: { currentTime: 1406, duration: 1422, isWatched: true },
      S4E8: { currentTime: 2, duration: 1351 },
    },
  });
  assert.equal(justStartedNext.season, 4);
  assert.equal(justStartedNext.episode, 8);
  assert.equal(justStartedNext.currentTime, 2);
  assert.equal(justStartedNext.advancedToNext, false);
  assert.equal(justStartedNext.isNextUp, true);

  // 8. Credits reached at 92% on 22-min sitcom (105s left, isWatched=true from onCreditsReached) -> advances!
  assert.equal(
    isSeriesEpisodeFinished({ currentTime: 1215, duration: 1320, isWatched: true }),
    true
  );
});

test('isExactZvyozdyShowItem matches ONLY NTV/VK Zvyozdy (tt31712367) and NEVER hijacks Zvyozdy v Afrike (tt16294922) or Star Wars', () => {
  // Real Звёзды (NTV / VK Video) -> true
  assert.equal(isExactZvyozdyShowItem({ id: 'tt31712367', name: 'Звёзды' }), true);
  assert.equal(isExactZvyozdyShowItem({ id: 'kp_5508530', name: 'Звёзды' }), true);
  assert.equal(isExactZvyozdyShowItem({ kpId: '5508530', name: 'Звёзды. Сезон 1' }), true);
  assert.equal(isExactZvyozdyShowItem({ id: 'vk_zvyozdy', name: 'Звёзды' }), true);

  // Звёзды в Африке (tt16294922 / kp 4761950) -> MUST be false so its poster/card is NEVER hijacked!
  assert.equal(
    isExactZvyozdyShowItem({ id: 'tt16294922', kpId: '4761950', name: 'Звёзды в Африке' }),
    false
  );
  assert.equal(
    isExactZvyozdyShowItem({ id: 'custom_1', name: 'Звёзды в Африке' }),
    false
  );
  assert.equal(
    isExactZvyozdyShowItem({ id: 'custom_2', name: 'Новые звёзды в Африке' }),
    false
  );
  assert.equal(
    isExactZvyozdyShowItem({ id: 'custom_3', name: 'Звёзды в джунглях' }),
    false
  );
  assert.equal(
    isExactZvyozdyShowItem({ id: 'tt0076759', name: 'Звёздные войны' }),
    false
  );
});

test('resolveVodDirectQueryTitle and shouldMatchCuratedVkShow prevent poisoned By the Way from hijacking Slovo Patsana to Kstati', () => {
  // Russian series MUST query with its Russian name first (never poisoned nameOriginal='By the Way')
  assert.equal(
    resolveVodDirectQueryTitle({
      isForeign: false,
      name: 'Слово пацана. Кровь на асфальте',
      nameOriginal: 'By the Way',
    }),
    'Слово пацана. Кровь на асфальте'
  );
  // Foreign series queries with original Latin title first
  assert.equal(
    resolveVodDirectQueryTitle({
      isForeign: true,
      name: 'Декстер: Воскрешение',
      nameOriginal: 'Dexter: Resurrection',
    }),
    'Dexter: Resurrection'
  );

  // Curated VK show (Кстати: kp=5318639, imdb=tt27998787) MUST NEVER match Slovo Patsana (tt28429213 / kp=5304403)
  // even if title='By the Way' is passed!
  const kstatiRe = /^(?:шоу\s*)?«?кстати»?(?:\b|$)|\bшоу\s*«?кстати»?|^by\s+the\s+way$/i;
  assert.equal(
    shouldMatchCuratedVkShow({
      showKpIds: ['5318639'],
      showImdbIds: ['tt27998787'],
      titleRe: kstatiRe,
      cleanKp: '5304403',
      cleanImdb: 'tt28429213',
      cleanTitle: 'By the Way',
    }),
    false
  );
  // Real Кстати matches by IMDb, by KP, or by untagged title
  assert.equal(
    shouldMatchCuratedVkShow({
      showKpIds: ['5318639'],
      showImdbIds: ['tt27998787'],
      titleRe: kstatiRe,
      cleanKp: '5318639',
      cleanImdb: 'tt27998787',
      cleanTitle: 'Кстати',
    }),
    true
  );
  assert.equal(
    shouldMatchCuratedVkShow({
      showKpIds: ['5318639'],
      showImdbIds: ['tt27998787'],
      titleRe: kstatiRe,
      cleanKp: '',
      cleanImdb: '',
      cleanTitle: 'Кстати',
    }),
    true
  );
});

test('resolveVodTitleSubtitlePref persists subtitles OFF across episodes, alias keys (IMDb/KP), and devices while allowing explicit re-enable', () => {
  const slovoKeys = collectVodTitleSubtitleKeys({
    id: 'tt28429213',
    imdbId: 'tt28429213',
    kpId: '5304403',
  });
  assert.deepEqual(slovoKeys, ['tt28429213', 'kp_5304403']);

  // 1. User turned subtitles OFF on Slovo Patsana (saved locally under kp_5304403 before IMDb resolved) -> MUST stay 'off' even when opened via tt28429213 & defaultSubLang='ro'
  assert.equal(
    resolveVodTitleSubtitlePref({
      keys: slovoKeys,
      savedSubLang: 'ro',
      localSubPrefMap: { kp_5304403: 'off' },
      defaultSubLang: 'ro',
    }),
    'off'
  );

  // 2. Cross-device sync: turned OFF on LG TV -> watchProgressMap synced savedSubLang='off' to iPad/Mac (empty localSubPrefMap) -> MUST stay 'off'
  assert.equal(
    resolveVodTitleSubtitlePref({
      keys: slovoKeys,
      savedSubLang: 'off',
      localSubPrefMap: {},
      defaultSubLang: 'ro',
    }),
    'off'
  );

  // 3. Explicit re-enable on this device: user clicks 'ru' or 'ro' -> localSubPrefMap updated to 'ro' -> overrides stale 'off'
  assert.equal(
    resolveVodTitleSubtitlePref({
      keys: slovoKeys,
      savedSubLang: 'off',
      localSubPrefMap: { tt28429213: 'ro' },
      defaultSubLang: 'ro',
    }),
    'ro'
  );

  // 4. Untouched series (e.g. Dexter, legacy savedSubLang='ro', no per-title override) -> follows global defaultSubLang ('ro' or 'en' or 'off')
  assert.equal(
    resolveVodTitleSubtitlePref({
      keys: ['tt33043892'],
      savedSubLang: 'ro',
      localSubPrefMap: { tt28429213: 'off' },
      defaultSubLang: 'ro',
    }),
    'ro'
  );
  assert.equal(
    resolveVodTitleSubtitlePref({
      keys: ['tt33043892'],
      savedSubLang: 'ro',
      localSubPrefMap: { tt28429213: 'off' },
      defaultSubLang: 'off',
    }),
    'off'
  );
  assert.equal(
    resolveVodTitleSubtitlePref({
      keys: ['tt33043892'],
      savedSubLang: 'ro',
      localSubPrefMap: {},
      defaultSubLang: 'en',
    }),
    'en'
  );
});

test('resolveVodOutroStartSec triggers Next Episode on FileList/Kinozal torrents using probed durationHintSec (Slovo Patsana, Polyarny) as well as API & chapters', () => {
  // 1. Slovo Patsana S1:E3 on FileList/Kinozal torrent: videoDurationSec=0 (live pipe), durationHintSec=3161 (52:41) -> MUST return 3071 (last 90s)!
  assert.equal(
    resolveVodOutroStartSec({
      mediaType: 'series',
      videoDurationSec: 0,
      durationHintSec: 3161,
    }),
    3071
  );

  // 2. Polyarny S4:E8 sitcom on Kinozal torrent: videoDurationSec=0, durationHintSec=1351 (22:31 < 30m) -> MUST return 1291 (last 60s)!
  assert.equal(
    resolveVodOutroStartSec({
      mediaType: 'series',
      videoDurationSec: 0,
      durationHintSec: 1351,
    }),
    1291
  );

  // 3. Exact IntroDB outro wins over duration fallback (Dexter S1:E8 outro=2622, dur=2705)
  assert.equal(
    resolveVodOutroStartSec({
      mediaType: 'series',
      apiOutroStartSec: 2622,
      videoDurationSec: 0,
      durationHintSec: 2705,
    }),
    2622
  );

  // 4. Embedded MKV Credits chapter wins over duration fallback when API outro is null
  assert.equal(
    resolveVodOutroStartSec({
      mediaType: 'series',
      chapterOutroStartSec: 3045,
      videoDurationSec: 0,
      durationHintSec: 3161,
    }),
    3045
  );

  // 5. Movie on FileList torrent with durationHintSec=6600 (110m) -> last 180s (6420)
  assert.equal(
    resolveVodOutroStartSec({
      mediaType: 'movie',
      videoDurationSec: 0,
      durationHintSec: 6600,
    }),
    6420
  );

  // 6. Clamps API outro if it sits >= knownDuration - 10 (prevents never firing)
  assert.equal(
    resolveVodOutroStartSec({
      mediaType: 'series',
      apiOutroStartSec: 3158,
      videoDurationSec: 3161,
    }),
    3071
  );
});

test('parseMkvChaptersForSkip extracts exact Recap, Intro, and Credits/Outro chapters in EN/RU', () => {
  const sampleStderr = `
    Chapter #0:0: start 0.000000, end 48.000000
      Metadata:
        title           : Previously On
    Chapter #0:1: start 142.000000, end 201.500000
      Metadata:
        title           : Заставка
    Chapter #0:2: start 201.500000, end 2980.000000
      Metadata:
        title           : Episode
    Chapter #0:3: start 2980.000000, end 3100.000000
      Metadata:
        title           : End Credits
  `;
  const parsed = parseMkvChaptersForSkip(sampleStderr);
  assert.equal(parsed.skipSegments.length, 2);
  assert.equal(parsed.skipSegments[0].type, 'recap');
  assert.equal(parsed.skipSegments[0].startSec, 1);
  assert.equal(parsed.skipSegments[0].endSec, 48);
  assert.equal(parsed.skipSegments[1].type, 'intro');
  assert.equal(parsed.skipSegments[1].startSec, 142);
  assert.equal(parsed.skipSegments[1].endSec, 202);
  assert.equal(parsed.outroStartSec, 2980);
});

test('learned per-series Skip Intro records deliberate opening forward skip (20-130s in first 8m) and restores it on next episodes', () => {
  const map0: Record<string, { startSec: number; endSec: number; updatedAt: number }> = {};
  // Deliberate skip from 12s -> 74s (62s intro skip in Slovo Patsana)
  const map1 = recordLearnedSeriesSkipIntro(map0, ['tt28429213', 'kp_5304403'], 12, 74, 1000);
  const seg = resolveLearnedSeriesSkipIntro(map1, ['tt28429213']);
  assert.ok(seg);
  assert.equal(seg.type, 'intro');
  assert.equal(seg.startSec, 10);
  assert.equal(seg.endSec, 74);

  // Small 10s seek or mid-episode seek (at 1200s) MUST NOT overwrite or falsely learn an intro
  const map2 = recordLearnedSeriesSkipIntro(map1, ['tt28429213'], 1200, 1260, 2000);
  assert.equal(resolveLearnedSeriesSkipIntro(map2, ['tt28429213'])?.endSec, 74);
  const map3 = recordLearnedSeriesSkipIntro(map1, ['tt28429213'], 30, 42, 3000);
  assert.equal(resolveLearnedSeriesSkipIntro(map3, ['tt28429213'])?.endSec, 74);
});

test('resolveOriginalCardPosterPreference prefers original Russian Kinopoisk posters over English Metahub / stale Zvyozdy for Russian content, while preserving foreign posters', () => {
  // 1. Полярный (RU series with English THE TERRITORY Metahub poster saved in progress + kpId=1207237) -> MUST return Russian KP poster!
  assert.equal(
    resolveOriginalCardPosterPreference({
      isRussian: true,
      id: 'tt13795610',
      imdbId: 'tt13795610',
      kpId: '1207237',
      poster: 'https://images.metahub.space/poster/medium/tt13795610/img',
    }),
    'https://kinopoiskapiunofficial.tech/images/posters/kp/1207237.jpg'
  );

  // 2. Слово пацана (RU series with English STREET CREED Metahub poster + kpId=5304403) -> MUST return Russian KP poster!
  assert.equal(
    resolveOriginalCardPosterPreference({
      isRussian: true,
      id: 'tt28429213',
      imdbId: 'tt28429213',
      kpId: '5304403',
      poster: 'https://images.metahub.space/poster/medium/tt28429213/img',
    }),
    'https://kinopoiskapiunofficial.tech/images/posters/kp/5304403.jpg'
  );

  // 3. Звёзды в Африке (NOT exact Звёзды, stale '/posters/zvyozdy.jpg' saved in cloud + kpId=4761950) -> MUST heal to its own Russian KP poster!
  assert.equal(
    resolveOriginalCardPosterPreference({
      isRussian: true,
      isExactZvyozdy: false,
      id: 'tt16294922',
      kpId: '4761950',
      poster: '/posters/zvyozdy.jpg',
    }),
    'https://kinopoiskapiunofficial.tech/images/posters/kp/4761950.jpg'
  );

  // 4. Exact Звёзды (tt31712367 / kpId=5508530) -> MUST keep '/posters/zvyozdy.jpg'!
  assert.equal(
    resolveOriginalCardPosterPreference({
      isRussian: true,
      isExactZvyozdy: true,
      id: 'tt31712367',
      kpId: '5508530',
      poster: 'https://images.metahub.space/poster/medium/tt31712367/img',
    }),
    '/posters/zvyozdy.jpg'
  );

  // 5. Synthetic VK show (kpId=9001012, custom VK poster) -> MUST preserve custom VK poster!
  assert.equal(
    resolveOriginalCardPosterPreference({
      isRussian: true,
      id: 'kp_9001012',
      kpId: '9001012',
      poster: 'https://sun9-6.vkuserphoto.ru/impg/toksiki.jpg',
    }),
    'https://sun9-6.vkuserphoto.ru/impg/toksiki.jpg'
  );

  // 6. Russian KP small poster -> upgrades to high-res /posters/kp/
  assert.equal(
    resolveOriginalCardPosterPreference({
      isRussian: true,
      id: 'kp_12643436',
      kpId: '12643436',
      poster: 'https://kinopoiskapiunofficial.tech/images/posters/kp_small/12643436.jpg',
    }),
    'https://kinopoiskapiunofficial.tech/images/posters/kp/12643436.jpg'
  );

  // 7. Foreign series (MobLand / Dexter) with Metahub poster + kpId -> MUST KEEP original English Metahub poster!
  assert.equal(
    resolveOriginalCardPosterPreference({
      isRussian: false,
      id: 'tt31510819',
      imdbId: 'tt31510819',
      kpId: '5449811',
      poster: 'https://images.metahub.space/poster/medium/tt31510819/img',
    }),
    'https://images.metahub.space/poster/medium/tt31510819/img'
  );
});

test('pickKinopoiskCardFields always keeps original Russian title/poster/genres for Russian items regardless of uiLang, and English/original for foreign items', () => {
  // 1. Russian series with uiLang='ro' -> MUST use Russian title & Russian KP poster, NEVER Street Creed / Metahub!
  const ruCard = pickKinopoiskCardFields({
    isRussian: true,
    uiLang: 'ro',
    kinopoiskId: 5304403,
    imdbId: 'tt28429213',
    nameRu: 'Слово пацана. Кровь на асфальте',
    nameOriginal: 'Street Creed',
    posterUrlPreview: 'https://kinopoiskapiunofficial.tech/images/posters/kp_small/5304403.jpg',
    posterUrl: 'https://kinopoiskapiunofficial.tech/images/posters/kp/5304403.jpg',
    coverUrl: 'https://cdn.example/cover_ru.jpg',
    genres: ['драма', 'криминал'],
  });
  assert.equal(ruCard.name, 'Слово пацана. Кровь на асфальте');
  assert.equal(ruCard.poster, 'https://kinopoiskapiunofficial.tech/images/posters/kp/5304403.jpg');
  assert.equal(ruCard.background, 'https://cdn.example/cover_ru.jpg');
  assert.deepEqual(ruCard.genres, ['драма', 'криминал']);

  // 2. Foreign series with uiLang='ro' -> MUST use Latin original title & Metahub poster!
  const foreignCard = pickKinopoiskCardFields({
    isRussian: false,
    uiLang: 'ro',
    kinopoiskId: 5449811,
    imdbId: 'tt31510819',
    nameRu: 'Гангстерленд',
    nameOriginal: 'MobLand',
    posterUrl: 'https://kinopoiskapiunofficial.tech/images/posters/kp/5449811.jpg',
    genres: ['криминал'],
  });
  assert.equal(foreignCard.name, 'MobLand');
  assert.equal(foreignCard.poster, 'https://images.metahub.space/poster/medium/tt31510819/img');
  assert.equal(foreignCard.background, 'https://images.metahub.space/background/medium/tt31510819/img');
});

test('mergeRussianSeriesEpisodes overlays Russian titles/synopses over English Cinemeta while preserving thumbnails and foreign behavior', () => {
  const cinemetaEps = [
    {
      season: 1,
      episode: 1,
      title: 'Episode 1',
      overview: 'A step outside. Quiet 14-year-old Andrei meets kids...',
      thumbnail: 'https://episodes.metahub.space/tt28429213/1/1/w780.jpg',
      released: '2023-11-09',
    },
    {
      season: 1,
      episode: 2,
      title: 'Episode 2',
      overview: 'A completely different disco...',
      thumbnail: 'https://episodes.metahub.space/tt28429213/1/2/w780.jpg',
      released: '2023-11-09',
    },
  ];
  const ruEps = [
    {
      season: 1,
      episode: 1,
      title: 'Серия 1',
      overview: 'Шаг на улицу. 14-летний тихоня Андрей знакомится с ребятами...',
      thumbnail: 'https://image.tmdb.org/t/p/w500/sGW0R5.jpg',
    },
    {
      season: 1,
      episode: 2,
      title: '',
      overview: 'Совсем другая дискотека. Брат Марата возвращается...',
    },
  ];

  // Russian series -> Russian title & Russian overview MUST win, keeping Cinemeta thumbnail if RU ep lacks one!
  const mergedRu = mergeRussianSeriesEpisodes({
    existingEpisodes: cinemetaEps,
    russianEpisodes: ruEps,
    preferRussianText: true,
  });
  assert.equal(mergedRu.length, 2);
  assert.equal(mergedRu[0].title, 'Серия 1');
  assert.equal(mergedRu[0].overview, 'Шаг на улицу. 14-летний тихоня Андрей знакомится с ребятами...');
  assert.equal(mergedRu[0].thumbnail, 'https://image.tmdb.org/t/p/w500/sGW0R5.jpg');
  assert.equal(mergedRu[0].released, '2023-11-09');
  assert.equal(mergedRu[1].overview, 'Совсем другая дискотека. Брат Марата возвращается...');
  assert.equal(mergedRu[1].thumbnail, 'https://episodes.metahub.space/tt28429213/1/2/w780.jpg');

  // Foreign series -> English Cinemeta title & overview MUST win!
  const mergedForeign = mergeRussianSeriesEpisodes({
    existingEpisodes: cinemetaEps,
    russianEpisodes: ruEps,
    preferRussianText: false,
  });
  assert.equal(mergedForeign[0].title, 'Episode 1');
  assert.equal(mergedForeign[0].overview, 'A step outside. Quiet 14-year-old Andrei meets kids...');
});

test('evaluateMidPlaybackRebufferStorm triggers automatic failover after 3 stalls within 75s (e.g. 0.2 MB/s Fisher torrent stalling every 10s), while ignoring seeks/pauses/sparse hiccups', () => {
  // Ignored during seek grace (< 7s after seek), user pause, startup (< 5s), or near end (<= 35s)
  const ignoredSeek = evaluateMidPlaybackRebufferStorm({
    nowMs: 20_000,
    stallTimestampsMs: [],
    hasRenderedFirstFrame: true,
    currentTimeSec: 60,
    remainingTimeSec: 1200,
    isSeeking: false,
    isUserPaused: false,
    lastSeekAtMs: 16_000, // 4s ago -> still in seek grace
  });
  assert.equal(ignoredSeek.shouldFailover, false);
  assert.equal(ignoredSeek.nextTimestampsMs.length, 0);

  // Real mid-playback stall #1 at t=30s
  const s1 = evaluateMidPlaybackRebufferStorm({
    nowMs: 30_000,
    stallTimestampsMs: [],
    hasRenderedFirstFrame: true,
    currentTimeSec: 45,
    remainingTimeSec: 1200,
    isSeeking: false,
    isUserPaused: false,
    lastSeekAtMs: 0,
  });
  assert.equal(s1.shouldFailover, false);
  assert.equal(s1.nextTimestampsMs.length, 1);

  // Duplicate waiting event 2s later during the SAME stall -> debounced (still 1)
  const s1Dup = evaluateMidPlaybackRebufferStorm({
    nowMs: 32_000,
    stallTimestampsMs: s1.nextTimestampsMs,
    hasRenderedFirstFrame: true,
    currentTimeSec: 45,
    remainingTimeSec: 1200,
    isSeeking: false,
    isUserPaused: false,
    lastSeekAtMs: 0,
  });
  assert.equal(s1Dup.shouldFailover, false);
  assert.equal(s1Dup.nextTimestampsMs.length, 1);

  // Stall #2 at t=44s (14s later) -> count 2, no failover yet
  const s2 = evaluateMidPlaybackRebufferStorm({
    nowMs: 44_000,
    stallTimestampsMs: s1Dup.nextTimestampsMs,
    hasRenderedFirstFrame: true,
    currentTimeSec: 55,
    remainingTimeSec: 1190,
    isSeeking: false,
    isUserPaused: false,
    lastSeekAtMs: 0,
  });
  assert.equal(s2.shouldFailover, false);
  assert.equal(s2.nextTimestampsMs.length, 2);

  // Stall #3 at t=58s (14s later) -> 3 stalls inside 75s -> FAILOVER IMMEDIATELY!
  const s3 = evaluateMidPlaybackRebufferStorm({
    nowMs: 58_000,
    stallTimestampsMs: s2.nextTimestampsMs,
    hasRenderedFirstFrame: true,
    currentTimeSec: 65,
    remainingTimeSec: 1180,
    isSeeking: false,
    isUserPaused: false,
    lastSeekAtMs: 0,
  });
  assert.equal(s3.shouldFailover, true);
  assert.equal(s3.recentCount, 3);

  // Sparse stalls spaced 90s apart expire out of the 75s window -> NO false failover!
  const sparse = evaluateMidPlaybackRebufferStorm({
    nowMs: 130_000,
    stallTimestampsMs: [30_000, 44_000],
    hasRenderedFirstFrame: true,
    currentTimeSec: 300,
    remainingTimeSec: 900,
    isSeeking: false,
    isUserPaused: false,
    lastSeekAtMs: 0,
  });
  assert.equal(sparse.shouldFailover, false);
  assert.equal(sparse.nextTimestampsMs.length, 1);
});

test('TV OK OSD pagination uses 15 channels/page, Left/Right jumps cleanly between pages, and returning to page 1 lands at index 0', () => {
  assert.equal(TV_OSD_PAGE_SIZE, 15);
  // 35 channels -> 3 pages: [0..15), [15..30), [30..35)
  assert.deepEqual(getTvOsdPageSliceBounds(0, 35), { start: 0, end: 15, page: 1, totalPages: 3 });
  assert.deepEqual(getTvOsdPageSliceBounds(14, 35), { start: 0, end: 15, page: 1, totalPages: 3 });
  assert.deepEqual(getTvOsdPageSliceBounds(15, 35), { start: 15, end: 30, page: 2, totalPages: 3 });
  assert.deepEqual(getTvOsdPageSliceBounds(30, 35), { start: 30, end: 35, page: 3, totalPages: 3 });

  // Right from anywhere on page 1 -> first row of page 2 (#16 -> index 15)
  assert.equal(computeTvOsdPageJump(0, 35, 1), 15);
  assert.equal(computeTvOsdPageJump(7, 35, 1), 15);
  // Right from page 2 -> page 3 (#31 -> index 30)
  assert.equal(computeTvOsdPageJump(18, 35, 1), 30);
  // Right from last page -> wraps back to page 1 (#1 -> index 0)
  assert.equal(computeTvOsdPageJump(32, 35, 1), 0);
  // Left from page 2 -> cleanly returns to page 1 (#1 -> index 0)
  assert.equal(computeTvOsdPageJump(15, 35, -1), 0);
  assert.equal(computeTvOsdPageJump(22, 35, -1), 0);
  // Left from page 1 -> wraps to last page (#31 -> index 30)
  assert.equal(computeTvOsdPageJump(0, 35, -1), 30);
});

test('evaluateTripleBackToHome triggers Home on 3 genuine Back presses within 1800ms, ignores keydown+popstate bounces, and never fires on slow Back', () => {
  // 1. Hardware press #1: keydown at t=1000 + duplicate popstate at t=1030 -> counts ONLY once!
  const p1 = evaluateTripleBackToHome([], 1000);
  assert.equal(p1.triggered, false);
  assert.equal(p1.isDuplicateBounce, false);
  assert.deepEqual(p1.nextTimestamps, [1000]);

  const p1Bounce = evaluateTripleBackToHome(p1.nextTimestamps, 1030);
  assert.equal(p1Bounce.triggered, false);
  assert.equal(p1Bounce.isDuplicateBounce, true);
  assert.deepEqual(p1Bounce.nextTimestamps, [1000]);

  // 2. Press #2 at t=1320 (320ms later) + duplicate popstate at t=1350 -> count 2
  const p2 = evaluateTripleBackToHome(p1Bounce.nextTimestamps, 1320);
  assert.equal(p2.triggered, false);
  assert.deepEqual(p2.nextTimestamps, [1000, 1320]);
  const p2Bounce = evaluateTripleBackToHome(p2.nextTimestamps, 1350);
  assert.equal(p2Bounce.triggered, false);
  assert.equal(p2Bounce.isDuplicateBounce, true);

  // 3. Press #3 at t=1700 (700ms after press #1) -> TRIGGERS GO HOME & resets buffer!
  const p3 = evaluateTripleBackToHome(p2Bounce.nextTimestamps, 1700);
  assert.equal(p3.triggered, true);
  assert.deepEqual(p3.nextTimestamps, []);

  // 4. A 4th press shortly after does NOT immediately re-trigger Home
  const p4 = evaluateTripleBackToHome(p3.nextTimestamps, 2000);
  assert.equal(p4.triggered, false);
  assert.deepEqual(p4.nextTimestamps, [2000]);

  // 5. Slow deliberate step-by-step Back (1200ms apart: 0 -> 1200 -> 2400) NEVER triggers Home
  const s1 = evaluateTripleBackToHome([], 5000);
  const s2 = evaluateTripleBackToHome(s1.nextTimestamps, 6200);
  const s3 = evaluateTripleBackToHome(s2.nextTimestamps, 7400);
  assert.equal(s3.triggered, false);
  assert.deepEqual(s3.nextTimestamps, [6200, 7400]);
});

test('replaceUrlQueryParams updates/removes first or middle query params without corrupting ?', () => {
  // Removing first query param MUST keep a valid `?` separator
  assert.equal(
    replaceUrlQueryParams('/api/filelist/stream?start=120&id=42', {
      start: 350,
      maxw: 1920,
      vtranscode: 1,
    }),
    '/api/filelist/stream?start=350&id=42&maxw=1920&vtranscode=1'
  );
  // Deleting the first param (`audioIdx=2`) MUST leave `?url=...` intact (never `&url=...`)
  assert.equal(
    replaceUrlQueryParams('/api/tv-proxy?audioIdx=2&url=https%3A%2F%2Fcdn.test%2Fm.m3u8', {
      audioIdx: null,
      orig: 1,
    }),
    '/api/tv-proxy?url=https%3A%2F%2Fcdn.test%2Fm.m3u8&orig=1'
  );
  // Deleting the ONLY param removes `?` cleanly
  assert.equal(
    replaceUrlQueryParams('/api/tv-proxy?audioIdx=0', { audioIdx: null }),
    '/api/tv-proxy'
  );
});

test('isCinemetaTitleMatch rejects unrelated top-1 Cinemeta hits while matching real titles', () => {
  assert.equal(isCinemetaTitleMatch('MobLand', 'MobLand', 2025, '2025–'), true);
  assert.equal(isCinemetaTitleMatch('Dexter Resurrection', 'Dexter: Resurrection', 2025, 2025), true);
  // Different year by >2 years -> rejected!
  assert.equal(isCinemetaTitleMatch('The Odyssey', 'The Odyssey', 2026, 1997), false);
  // Unrelated top-1 Cinemeta result -> rejected!
  assert.equal(isCinemetaTitleMatch('Zvezdy', 'Star Wars: The Clone Wars', 2024, 2008), false);
  assert.equal(isCinemetaTitleMatch('Kstati', 'By the Way', 2023, 2023), false);
});

test('resolveSameEpisodePlaybackCurSec blocks Ep 1 timestamp from leaking into Ep 2 during failover', () => {
  const ep1Snap = { vodId: 'tt28429213', season: 1, episode: 1, cur: 2650 };
  // Same episode -> resumes at 2650s
  assert.equal(
    resolveSameEpisodePlaybackCurSec(ep1Snap, {
      vodId: 'tt28429213',
      type: 'series',
      season: 1,
      episode: 1,
      fallbackStartSec: 0,
    }),
    2650
  );
  // Switched to Ep 2 -> MUST NOT leak 2650s from Ep 1!
  assert.equal(
    resolveSameEpisodePlaybackCurSec(ep1Snap, {
      vodId: 'tt28429213',
      type: 'series',
      season: 1,
      episode: 2,
      fallbackStartSec: 0,
    }),
    0
  );
  // Switched to a different show -> MUST NOT leak 2650s!
  assert.equal(
    resolveSameEpisodePlaybackCurSec(ep1Snap, {
      vodId: 'tt99999999',
      type: 'movie',
      season: 1,
      episode: 1,
      fallbackStartSec: 120,
    }),
    120
  );
});

test('resolveEffectiveLiveTvEpg ignores expired TV EPG snapshot and switches seamlessly to fresh local EPG', () => {
  const now = 1_800_000_000_000;
  const expiredRemote = {
    epgTitle: 'Old Ended Show',
    epgStart: now - 3600_000,
    epgEnd: now - 60_000, // ended 1 min ago!
    epgNext: 'Current Show',
    epgNextStart: now - 60_000,
  };
  const freshLocal = {
    now: { title: 'Current Show', start: now - 60_000, stop: now + 3540_000 },
    next: { title: 'Upcoming Show', start: now + 3540_000, stop: now + 7200_000 },
  };
  const res = resolveEffectiveLiveTvEpg(expiredRemote, freshLocal, now);
  assert.equal(res.title, 'Current Show');
  assert.equal(res.nextTitle, 'Upcoming Show');
  assert.equal(res.hasWindow, true);
  assert.equal(res.remainingMin, 59);

  // When remote EPG is still active, prefer it directly
  const activeRemote = {
    epgTitle: 'Live Match',
    epgStart: now - 1800_000,
    epgEnd: now + 1800_000,
    epgNext: 'Post-Match',
    epgNextStart: now + 1800_000,
  };
  const res2 = resolveEffectiveLiveTvEpg(activeRemote, null, now);
  assert.equal(res2.title, 'Live Match');
  assert.equal(res2.nextTitle, 'Post-Match');
  assert.equal(res2.progressPct, 50);
  assert.equal(res2.remainingMin, 30);
});

test('extractAvcCodecHexFromMp4Init detects avcC inside <1536-byte fMP4 empty_moov header without waiting for first video fragment', () => {
  // Real ffmpeg empty_moov header is ~1252 bytes (< 1536) and already contains avcC
  const buf = new Uint8Array(1252);
  buf[600] = 0x61; // 'a'
  buf[601] = 0x76; // 'v'
  buf[602] = 0x63; // 'c'
  buf[603] = 0x43; // 'C'
  buf[604] = 0x01; // version
  buf[605] = 0x64; // High profile
  buf[606] = 0x00; // compat
  buf[607] = 0x29; // Level 4.1
  assert.equal(extractAvcCodecHexFromMp4Init(buf), '640029');

  // Empty buffer without avcC returns null
  assert.equal(extractAvcCodecHexFromMp4Init(new Uint8Array(512)), null);
});

test('series 4K source persistence reuses 4K season pack in same season and preserves maxQ=4k across episodes/seasons', () => {
  assert.equal(inferVodQualityTier('4K UHD', 'MobLand.S01.2160p.AMZN.WEB-DL'), '4k');
  assert.equal(inferVodQualityTier('1080p Full HD', 'MobLand.S01E02.1080p'), '1080');
  assert.equal(inferVodQualityTier(undefined, 'Show.S02E03.2160p.WEB-DL.H265'), '4k');

  assert.equal(isSeriesSeasonPackRelease('MobLand.S01.2160p.AMZN.WEB-DL.H.265-RAWR', 1), true);
  assert.equal(isSeriesSeasonPackRelease('Полярный (4 сезон: 1-17 серии из 17) 2160p', 4), true);
  assert.equal(isSeriesSeasonPackRelease('MobLand.S01E01.2160p.AMZN.WEB-DL', 1), false);

  // 1. User picked a 4K season pack on S1E1 -> moving to S1E2 reuses the exact same 4K pack + maxQ=4k
  const s1PackPref = {
    server: 'filelist_torrent' as const,
    preferQuality: '4k' as const,
    torrentId: 923700,
    season: 1,
    isSeasonPack: true,
    updatedAt: 1000,
  };
  assert.deepEqual(resolveSeriesSavedSourceForEpisode(s1PackPref, 1), {
    preferredServer: 'filelist_torrent',
    preferredMaxQ: '4k',
    reusePackTorrentId: 923700,
  });

  // 2. Moving to Season 2 drops S1's torrentId, but KEEPS maxQ='4k' so S2 auto-picks 4K!
  assert.deepEqual(resolveSeriesSavedSourceForEpisode(s1PackPref, 2), {
    preferredServer: 'filelist_torrent',
    preferredMaxQ: '4k',
    reusePackTorrentId: undefined,
  });

  // 3. Single-episode 4K choice on S1E1 -> on S1E2 drops E1's torrentId, keeps maxQ='4k'!
  const singleEp4kPref = {
    server: 'filelist_torrent' as const,
    preferQuality: '4k' as const,
    torrentId: 981111,
    season: 1,
    isSeasonPack: false,
    updatedAt: 1000,
  };
  assert.deepEqual(resolveSeriesSavedSourceForEpisode(singleEp4kPref, 1), {
    preferredServer: 'filelist_torrent',
    preferredMaxQ: '4k',
    reusePackTorrentId: undefined,
  });
});

test('shouldArmCreditsAutoNext arms immediately on exact credits marker and in final 30s on heuristic fallback', () => {
  const base = {
    mediaType: 'series' as const,
    hasNextEpisode: true,
    isPlaying: true,
    autoNextDismissed: false,
    hasTriggeredAutoNext: false,
    isMenuOpen: false,
    resolvedOutroStartSec: 2520,
    displayTimeSec: 2522,
    remainingTimeSec: 88,
    hasKnownDuration: true,
    hasExactCreditsMarker: true,
    watchedTicks: 10,
  };

  // Exact IntroDB / MKV / Subtitle credits start -> arms right away even with 88s of credits left
  assert.equal(shouldArmCreditsAutoNext(base), true);

  // Paused or dismissed -> does NOT arm
  assert.equal(shouldArmCreditsAutoNext({ ...base, isPlaying: false }), false);
  assert.equal(shouldArmCreditsAutoNext({ ...base, autoNextDismissed: true }), false);

  // Duration-only heuristic fallback (no exact credits marker) -> waits until final 30s so final scene is never cut
  assert.equal(
    shouldArmCreditsAutoNext({ ...base, hasExactCreditsMarker: false, remainingTimeSec: 65 }),
    false
  );
  assert.equal(
    shouldArmCreditsAutoNext({ ...base, hasExactCreditsMarker: false, remainingTimeSec: 28 }),
    true
  );

  // Movies never auto-jump
  assert.equal(shouldArmCreditsAutoNext({ ...base, mediaType: 'movie' }), false);
});

test('hasMeaningfulWatchProgress excludes 0-5s ghost clicks while keeping real playback & watched items', () => {
  // Accidental 0-5s click ghosts (no progress bar on poster) -> EXCLUDED from Continue Watching
  assert.equal(hasMeaningfulWatchProgress({ currentTime: 0, duration: 5820, isWatched: false }), false);
  assert.equal(hasMeaningfulWatchProgress({ currentTime: 4, duration: 7239 }), false);
  assert.equal(hasMeaningfulWatchProgress({ currentTime: 5, duration: 7448, episodeProgressMap: { S1E1: { currentTime: 5, duration: 7448 } } }), false);

  // Real playback (> 5s) -> INCLUDED
  assert.equal(hasMeaningfulWatchProgress({ currentTime: 184, duration: 3512 }), true);
  // Series with currentTime=0 at top-level but real progress on S1E1 -> INCLUDED
  assert.equal(
    hasMeaningfulWatchProgress({
      currentTime: 0,
      duration: 2993,
      episodeProgressMap: { S1E1: { currentTime: 275, duration: 2993 } },
    }),
    true
  );
  // Explicitly marked watched -> INCLUDED (for History "Văzute ✓" and delete)
  assert.equal(hasMeaningfulWatchProgress({ currentTime: 0, isWatched: true }), true);
});

test('isPhantomKinopoiskSeason & mergeRussianSeriesEpisodes block The Gentlemen phantom Season 3', () => {
  const gentlemenKpS3 = [
    { episodeNumber: 1, releaseDate: '2026-09-03', nameRu: null, nameEn: 'Episode #3.1' },
    { episodeNumber: 2, releaseDate: null, nameRu: null, nameEn: 'Episode #3.2' },
    { episodeNumber: 3, releaseDate: null, nameRu: null, nameEn: 'Episode #3.3' },
    { episodeNumber: 4, releaseDate: null, nameRu: null, nameEn: 'Episode #3.4' },
    { episodeNumber: 5, releaseDate: null, nameRu: null, nameEn: 'Episode #3.5' },
    { episodeNumber: 6, releaseDate: null, nameRu: null, nameEn: 'Episode #3.6' },
    { episodeNumber: 7, releaseDate: null, nameRu: null, nameEn: 'Episode #3.7' },
    { episodeNumber: 8, releaseDate: null, nameRu: null, nameEn: 'Episode #3.8' },
  ];
  const gentlemenKpS2 = [
    { episodeNumber: 1, releaseDate: '2026-09-03', nameRu: null, nameEn: 'Episode #2.1' },
    { episodeNumber: 2, releaseDate: '2026-09-03', nameRu: null, nameEn: 'Episode #2.2' },
  ];
  assert.equal(isPhantomKinopoiskSeason(gentlemenKpS3), true);
  assert.equal(isPhantomKinopoiskSeason(gentlemenKpS2), false);

  // Even if Kinopoisk returns a valid-looking extra season for a foreign show, allowNewSeasons=false keeps Cinemeta authoritative!
  const mergedForeign = mergeRussianSeriesEpisodes({
    existingEpisodes: [
      { season: 1, episode: 1, name: 'Refined Aggression' },
      { season: 2, episode: 1, name: 'The Road to Kingdom' },
    ],
    russianEpisodes: [
      { season: 2, episode: 1, name: 'Дорога в королевство' },
      { season: 3, episode: 1, name: 'Episode #3.1' },
    ],
    preferRussianText: false,
    allowNewSeasons: false,
  });
  assert.deepEqual(
    mergedForeign.map((e) => `S${e.season}E${e.episode}`),
    ['S1E1', 'S2E1']
  );
  assert.equal(mergedForeign[1].name, 'The Road to Kingdom');
});

test('resolveSeriesContinueTarget: authoritative 2 seasons beats stale totalSeasons=3 and marks The Gentlemen completed when S2E8 finale is watched', () => {
  const s2WatchedMap = {
    S2E1: { currentTime: 2700, duration: 2700, isWatched: true },
    S2E2: { currentTime: 2700, duration: 2700, isWatched: true },
    S2E3: { currentTime: 2700, duration: 2700, isWatched: true },
    S2E4: { currentTime: 2700, duration: 2700, isWatched: true },
    S2E5: { currentTime: 2700, duration: 2700, isWatched: true },
    S2E6: { currentTime: 2700, duration: 2700, isWatched: true },
    S2E7: { currentTime: 2700, duration: 2700, isWatched: true },
    S2E8: { currentTime: 2700, duration: 2700, isWatched: true },
  };

  // Exact live QNAP state of The Gentlemen: stale totalSeasons=3, top-level reset to S1:E1 @ 0s, S2E1..S2E8 watched
  const completed = resolveSeriesContinueTarget({
    season: 1,
    episode: 1,
    currentTime: 0,
    duration: 2700,
    totalSeasons: 3,
    totalEpisodesInSeason: 8,
    seasonsCount: 2,
    episodesBySeason: { 1: 8, 2: 8 },
    episodeProgressMap: s2WatchedMap,
    isWatched: false,
  });
  assert.equal(completed.allCompleted, true);
  assert.equal(completed.isNextUp, false);

  // Finishing S2E8 directly with stale totalSeasons=3 and authoritative seasonsCount=2 -> completed, NEVER advances to phantom S3E1
  const finishedS2E8 = resolveSeriesContinueTarget({
    season: 2,
    episode: 8,
    currentTime: 2700,
    duration: 2700,
    totalSeasons: 3,
    totalEpisodesInSeason: 8,
    seasonsCount: 2,
    episodesBySeason: { 1: 8, 2: 8 },
    episodeProgressMap: s2WatchedMap,
    isWatched: false,
  });
  assert.equal(finishedS2E8.allCompleted, true);
  assert.equal(finishedS2E8.advancedToNext, false);

  // If user actively starts rewatching S1E1 (> 5s), it stays active in Continue Watching
  const rewatchingS1E1 = resolveSeriesContinueTarget({
    season: 1,
    episode: 1,
    currentTime: 95,
    duration: 2700,
    totalSeasons: 2,
    seasonsCount: 2,
    episodesBySeason: { 1: 8, 2: 8 },
    episodeProgressMap: { ...s2WatchedMap, S1E1: { currentTime: 95, duration: 2700 } },
    isWatched: false,
  });
  assert.equal(rewatchingS1E1.allCompleted, false);
  assert.equal(rewatchingS1E1.season, 1);
  assert.equal(rewatchingS1E1.episode, 1);

  // If real Season 3 airs later (authoritative seasonsCount=3), it is NOT completed
  const futureS3 = resolveSeriesContinueTarget({
    season: 2,
    episode: 8,
    currentTime: 2700,
    duration: 2700,
    totalSeasons: 2,
    seasonsCount: 3,
    episodesBySeason: { 1: 8, 2: 8, 3: 8 },
    episodeProgressMap: s2WatchedMap,
    isWatched: false,
  });
  assert.equal(futureS3.allCompleted, false);
  assert.equal(futureS3.season, 3);
  assert.equal(futureS3.episode, 1);
});

test('buildEpisodePageChunks paginates 126+ episode shows (Кстати) into <=24-card chunks while leaving normal seasons unpaginated', () => {
  const normalSeason = Array.from({ length: 8 }, (_, i) => ({ episode: i + 1 }));
  const normalChunks = buildEpisodePageChunks(normalSeason, 24, 30);
  assert.equal(normalChunks.length, 1);
  assert.equal(normalChunks[0].episodes.length, 8);

  // Кстати: 126 episodes (1..127 excluding #60), sorted descending (127 -> 1)
  const kstatiDesc = Array.from({ length: 127 }, (_, i) => ({ episode: 127 - i })).filter(
    (e) => e.episode !== 60
  );
  const chunks = buildEpisodePageChunks(kstatiDesc, 24, 30);
  assert.equal(chunks.length, 6);
  assert.equal(chunks[0].label, '127–104');
  assert.equal(chunks[0].episodes.length, 24);
  assert.equal(chunks[5].episodes.length, 6);
  // Active episode S1:E125 auto-selects chunk 0 (127-104)
  assert.equal(findEpisodeChunkIndex(chunks, 125), 0);
  // Episode 25 auto-selects chunk 4
  assert.equal(findEpisodeChunkIndex(chunks, 25), 4);
});

test('Offline / Airplane Mode playback NEVER mounts the duplicate iframe-fallback bottom OSD and hides top bar cleanly', () => {
  // Exact Airplane Mode state: matchedOfflineVodItem is ready, online streams are false/idle
  const offlineBase = {
    hasOfflineItemReady: true,
    isYouTubeItem: false,
    ytUseEmbedFallback: false,
    activeServer: 'kinogram_hls',
    hasFileListStreamReady: false,
    hasDirectStreamReady: false,
    isFileListStreamLoading: false,
    isDirectStreamLoading: false,
  };

  // Fallback bottom OSD MUST NOT render on top of VodNativeHlsPlayer's real OSD!
  assert.equal(shouldShowVodIframeFallbackBottomBar(offlineBase), false);
  assert.equal(
    shouldShowVodIframeFallbackBottomBar({ ...offlineBase, activeServer: 'filelist_torrent' }),
    false
  );
  // Error state on native servers also never renders the legacy iframe fallback OSD
  assert.equal(
    shouldShowVodIframeFallbackBottomBar({ ...offlineBase, hasOfflineItemReady: false }),
    false
  );
  // Only actual YouTube embed fallback renders it
  assert.equal(
    shouldShowVodIframeFallbackBottomBar({
      ...offlineBase,
      hasOfflineItemReady: false,
      isYouTubeItem: true,
      ytUseEmbedFallback: true,
    }),
    true
  );

  // Top bar hides cleanly during offline playback when OSD is hidden, and shows when OSD wakes
  assert.equal(
    shouldShowVodTopBar({
      ...offlineBase,
      isVodOsdVisible: false,
      isEpisodesDrawerOpen: false,
      isInfoSheetOpen: false,
    }),
    false
  );
  assert.equal(
    shouldShowVodTopBar({
      ...offlineBase,
      isVodOsdVisible: true,
      isEpisodesDrawerOpen: false,
      isInfoSheetOpen: false,
    }),
    true
  );
});
