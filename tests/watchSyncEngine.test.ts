import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeVodWatchSyncDecision,
  computeLiveTvWatchSyncDecision,
  estimateClockOffsetFromSamples,
  parseFrameCrcFirstVideoPtsSec,
  pickSyncableLeaderDevice,
  projectLeaderMediaTimeSec,
  resolveEffectiveLeaderAnchor,
  type WatchSyncAnchor,
} from '../src/utils/watchSyncEngine.ts';
import type { RemoteDeviceState } from '../src/utils/remoteControlProtocol.ts';

test('estimateClockOffsetFromSamples selects minimum-RTT LAN sample and rejects jitter spikes', () => {
  const res = estimateClockOffsetFromSamples([
    // Noisy 180ms Wi-Fi spike with skewed asymmetry
    { clientSentMs: 1000, serverTimeMs: 1620, clientRecvMs: 1180 },
    // Clean 4ms LAN ping -> local midpoint = 2002, server = 2502 -> exact offset = +500ms
    { clientSentMs: 2000, serverTimeMs: 2502, clientRecvMs: 2004 },
    // Medium 32ms ping
    { clientSentMs: 3000, serverTimeMs: 3520, clientRecvMs: 3032 },
  ]);
  assert.equal(res.bestRttMs, 4);
  assert.equal(res.offsetMs, 500);
});

test('projectLeaderMediaTimeSec extrapolates smoothly while playing and freezes when paused/buffering', () => {
  const playing: WatchSyncAnchor = {
    mediaTimeSec: 120.5,
    serverAtMs: 10_000,
    paused: false,
    buffering: false,
    playbackRate: 1,
    seq: 1,
  };
  assert.equal(projectLeaderMediaTimeSec(playing, 10_500), 121.0);
  // Caps stale runaway extrapolation at +12s
  assert.equal(projectLeaderMediaTimeSec(playing, 45_000), 132.5);

  const paused: WatchSyncAnchor = { ...playing, paused: true };
  assert.equal(projectLeaderMediaTimeSec(paused, 12_000), 120.5);

  const buffering: WatchSyncAnchor = { ...playing, buffering: true };
  assert.equal(projectLeaderMediaTimeSec(buffering, 12_000), 120.5);
});

test('computeVodWatchSyncDecision applies 4-zone PLL: deadband lock, micro-PLL, catch-up PLL, and hard snap with cooldown', () => {
  const anchor: WatchSyncAnchor = {
    mediaTimeSec: 300.0,
    serverAtMs: 50_000,
    paused: false,
    buffering: false,
    playbackRate: 1,
    seq: 5,
  };

  // 1. Inside ±45ms deadband -> LOCKED at 1.0x, zero seek
  const locked = computeVodWatchSyncDecision({
    anchor,
    nowServerMs: 50_020, // target = 300.02
    followerTimeSec: 300.0,
    followerPaused: false,
    followerDurationSec: 3600,
    lastHardSeekAtMs: 0,
    nowLocalMs: 60_000,
  });
  assert.equal(locked.lockState, 'locked');
  assert.equal(locked.seekToSec, null);
  assert.equal(locked.targetPlaybackRate, 1);

  // 2. Micro-drift (+180ms behind leader) -> invisible rate speed-up without seeking
  const micro = computeVodWatchSyncDecision({
    anchor,
    nowServerMs: 50_180, // target = 300.18
    followerTimeSec: 300.0,
    followerPaused: false,
    followerDurationSec: 3600,
    lastHardSeekAtMs: 0,
    nowLocalMs: 60_000,
  });
  assert.equal(micro.lockState, 'adjusting');
  assert.equal(micro.seekToSec, null);
  assert.ok(micro.targetPlaybackRate > 1.02 && micro.targetPlaybackRate <= 1.07);

  // 3. Large jump (+6.0s behind leader) -> hard snap with decode lead compensation
  const snap = computeVodWatchSyncDecision({
    anchor,
    nowServerMs: 50_000, // target = 300.0
    followerTimeSec: 294.0,
    followerPaused: false,
    followerDurationSec: 3600,
    lastHardSeekAtMs: 0,
    nowLocalMs: 60_000,
  });
  assert.equal(snap.lockState, 'seeking');
  assert.ok(snap.seekToSec !== null && snap.seekToSec > 300.0 && snap.seekToSec < 300.5);

  // 4. Within 2.4s hard-seek cooldown -> never seek-loop, falls back to smooth PLL
  const duringCooldown = computeVodWatchSyncDecision({
    anchor,
    nowServerMs: 50_000,
    followerTimeSec: 297.5,
    followerPaused: false,
    followerDurationSec: 3600,
    lastHardSeekAtMs: 59_000,
    nowLocalMs: 60_000,
  });
  assert.equal(duringCooldown.seekToSec, null);
  assert.equal(duringCooldown.lockState, 'adjusting');

  // 5. Leader pauses -> follower pauses immediately and snaps to exact frame
  const pausedDecision = computeVodWatchSyncDecision({
    anchor: { ...anchor, paused: true },
    nowServerMs: 52_000,
    followerTimeSec: 300.6,
    followerPaused: false,
    followerDurationSec: 3600,
    lastHardSeekAtMs: 0,
    nowLocalMs: 60_000,
  });
  assert.equal(pausedDecision.shouldPause, true);
  assert.equal(pausedDecision.lockState, 'paused_with_leader');
  assert.equal(pausedDecision.seekToSec, 300.0);
});

test('computeLiveTvWatchSyncDecision aligns heterogeneous HLS players via liveEdgeLatencySec', () => {
  const anchor: WatchSyncAnchor = {
    mediaTimeSec: 42.0,
    serverAtMs: 100_000,
    paused: false,
    buffering: false,
    playbackRate: 1,
    liveEdgeLatencySec: 12.0, // LG TV is 12.0s behind live edge
    seq: 2,
  };

  // iPad is 16.5s behind live edge (4.5s behind LG TV) -> hard seek forward to edge - 12s = 88.0s
  const snap = computeLiveTvWatchSyncDecision({
    anchor,
    followerCurrentTimeSec: 83.5,
    followerSeekableStartSec: 50,
    followerSeekableEndSec: 100,
    followerPaused: false,
    lastHardSeekAtMs: 0,
    nowLocalMs: 50_000,
  });
  assert.equal(snap.lockState, 'seeking');
  assert.equal(snap.seekToSec, 88);

  // iPad is within 50ms of LG TV's edge latency -> LOCKED
  const locked = computeLiveTvWatchSyncDecision({
    anchor,
    followerCurrentTimeSec: 87.96,
    followerSeekableStartSec: 50,
    followerSeekableEndSec: 100,
    followerPaused: false,
    lastHardSeekAtMs: 0,
    nowLocalMs: 50_000,
  });
  assert.equal(locked.lockState, 'locked');
  assert.equal(locked.targetPlaybackRate, 1);
});

test('pickSyncableLeaderDevice prefers actively playing Smart TV and never picks self', () => {
  const devices: RemoteDeviceState[] = [
    {
      deviceId: 'dev_ipad',
      deviceName: 'iPad Pro',
      deviceType: 'tablet',
      profileId: 'p1',
      profileName: 'JEKA',
      updatedAt: 2000,
      mode: 'vod',
      vod: { id: 'tt1', name: 'Movie', type: 'movie', currentTime: 10, duration: 100, paused: false, muted: false, volume: 1 },
    },
    {
      deviceId: 'dev_lg',
      deviceName: 'LG Smart TV',
      deviceType: 'tv',
      profileId: 'p1',
      profileName: 'JEKA',
      updatedAt: 1900,
      mode: 'vod',
      vod: { id: 'tt1', name: 'Movie', type: 'movie', currentTime: 55, duration: 100, paused: false, muted: false, volume: 1 },
    },
  ];
  const picked = pickSyncableLeaderDevice(devices, 'dev_ipad');
  assert.equal(picked?.deviceId, 'dev_lg');
  assert.equal(pickSyncableLeaderDevice([devices[0]], 'dev_ipad'), null);
});

test('resolveEffectiveLeaderAnchor rolls smoothly from integer vod.currentTime when leader has syncAnchor=null (prevents 12s freeze loop)', () => {
  const tvAt113: RemoteDeviceState = {
    deviceId: 'dev_lg',
    deviceName: 'LG Smart TV',
    deviceType: 'tv',
    profileId: 'p1',
    profileName: 'JEKA',
    updatedAt: 100_000,
    mode: 'vod',
    vod: { id: 'tt13795610', name: 'Полярный', type: 'series', season: 6, episode: 4, currentTime: 113, duration: 1463, paused: false, muted: false, volume: 1 },
    syncAnchor: null,
  };
  const a1 = resolveEffectiveLeaderAnchor(tvAt113, null, 100_000);
  assert.ok(a1 && a1.isCoarseFallback === true);
  assert.equal(a1.mediaTimeSec, 113.45);

  // 2 seconds later TV reports 115 -> anchor MUST roll forward (not stay stuck at 113!)
  const tvAt115: RemoteDeviceState = {
    ...tvAt113,
    updatedAt: 102_000,
    vod: { ...tvAt113.vod!, currentTime: 115 },
  };
  const a2 = resolveEffectiveLeaderAnchor(tvAt115, a1, 102_000);
  assert.ok(a2 && a2.mediaTimeSec === 115.45 && a2.serverAtMs === 102_000);

  // Inside coarse deadband (±0.45s) -> LOCKED without seeking or jittering
  const dec = computeVodWatchSyncDecision({
    anchor: a2,
    nowServerMs: 102_000,
    followerTimeSec: 115.15,
    followerPaused: false,
    followerDurationSec: 1463,
    lastHardSeekAtMs: 0,
    nowLocalMs: 102_000,
  });
  assert.equal(dec.lockState, 'locked');
  assert.equal(dec.seekToSec, null);
});

test('parseFrameCrcFirstVideoPtsSec extracts exact keyframe PTS across MKV, MP4, and MPEG-TS timebases', () => {
  const mkvSeek = [
    '#tb 0: 1/1000',
    '#media_type 0: video',
    '0,    1971875,    1971875,       41,    84210, 0x1234abcd',
  ].join('\n');
  assert.equal(parseFrameCrcFirstVideoPtsSec(mkvSeek), 1971.875);

  const mkvZeroNegDts = [
    '#tb 0: 1/1000',
    '0,       -167,          0,       41,     3539, 0x55f744d9',
  ].join('\n');
  assert.equal(parseFrameCrcFirstVideoPtsSec(mkvZeroNegDts), 0);

  const mpegTs = [
    '#tb 0: 1/90000',
    '0,  177468750,  177468750,     3750,    51200, 0xdeadbeef',
  ].join('\n');
  assert.equal(parseFrameCrcFirstVideoPtsSec(mpegTs), 1971.875);

  const mp4 = [
    '#tb 0: 1/16000',
    '0,    5509328,    5509328,      667,    42000, 0xcafebabe',
  ].join('\n');
  assert.equal(parseFrameCrcFirstVideoPtsSec(mp4), 344.333);

  assert.equal(parseFrameCrcFirstVideoPtsSec(''), null);
  assert.equal(parseFrameCrcFirstVideoPtsSec('0, 100, 100, 41, 10, 0x0'), null);
});
