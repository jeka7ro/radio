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
  formatRemoteVodEpisodeLabel,
  resolveRemoteAvailableSeasons,
  resolveRemoteSeriesSortDesc,
  isMovieProgressWatched,
  resolveStageTapZone,
  evaluateDoubleTapSeek,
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

  // Real QNAP entries: Коммерсант (95.1%) & Tenzing (95.4%) with undefined/false isWatched -> watched!
  assert.equal(isMovieProgressWatched(5475, 5760, undefined), true);
  assert.equal(isMovieProgressWatched(7190, 7534, false), true);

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
