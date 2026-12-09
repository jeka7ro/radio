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
