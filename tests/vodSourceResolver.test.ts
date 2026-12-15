import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RO_EXCLUSIVE_IMDB_IDS,
  isRomanianVodTitleOrImdb,
  isFileListExclusiveRomanianVodItem,
  isRomanianVodItemShared,
  normalizeDiacriticsForOrigin,
} from '../src/shared/vodOriginPolicy.mjs';
import {
  resolvePreferredVodServer,
  planTorrentStreamFailover,
  isRawBluRayDiscTorrent,
  hasHealthyPlayableFileListTorrent,
  selectBestTorrentCandidatePool,
  evaluateStreamStartupWatchdog,
  shouldPreferFast1080DefaultTorrent,
  type TorrentFailoverState,
} from '../src/services/vodSourceResolver.ts';

test('Unified Romanian origin policy covers all 22 merged IMDb IDs and diacritic titles identically on client & server', () => {
  assert.ok(RO_EXCLUSIVE_IMDB_IDS.size >= 22);
  // Previously only in deviceContinuityService.ts (missing in filelistServer.ts!)
  assert.equal(isRomanianVodTitleOrImdb({ imdbId: 'tt26745180' }), true);
  assert.equal(isRomanianVodTitleOrImdb({ imdbId: 'tt31185469' }), true);
  // Previously only in filelistServer.ts / smartTvLampaHelpers.ts (missing in deviceContinuityService.ts!)
  assert.equal(isRomanianVodTitleOrImdb({ imdbId: 'tt21603982' }), true);
  assert.equal(isRomanianVodTitleOrImdb({ imdbId: 'tt28803286' }), true);
  // Diacritics normalized consistently
  assert.equal(normalizeDiacriticsForOrigin('Chefi la Cuțite — Tătuțu'), 'chefi la cutite — tatutu');
  assert.equal(isRomanianVodTitleOrImdb({ query: 'Chefi la Cuțite S14' }), true);
  assert.equal(isRomanianVodTitleOrImdb({ query: 'Las Fierbinți' }), true);
  assert.equal(isRomanianVodTitleOrImdb({ query: 'Tătuțu PROTV.WEB-DL' }), true);
  // Non-Romanian items stay false
  assert.equal(isRomanianVodTitleOrImdb({ imdbId: 'tt0773262', query: 'Dexter' }), false);
  assert.equal(
    isFileListExclusiveRomanianVodItem({
      id: 'fl:123',
      name: 'Film RO',
      country: 'România',
      flTorrentId: 123,
    }),
    true
  );
  assert.equal(
    isRomanianVodItemShared({
      id: 'tt999',
      name: 'Test',
      country: 'Румыния',
    }),
    true
  );
});

test('resolvePreferredVodServer respects manual user override (returns null)', () => {
  const decision = resolvePreferredVodServer({
    userManuallySelectedServer: true,
    userSelectedFlTorrentId: null,
    canUseLocalTorrent: true,
    isRoVod: false,
    isForeignVod: true,
    isRuTvShow: false,
    directResolvedOk: true,
    directResolvedSourcePath: 'vk_video',
    directIsVk: true,
    directFinished: true,
    flResolvedOk: true,
    flFinished: true,
  });
  assert.equal(decision, null);
});

test('resolvePreferredVodServer picks VK Direct first for Russian TV Shows, then Kinozal VIP, then iEdem', () => {
  // 1) VK Direct ready -> kinogram_hls with audio track pref
  const vkReady = resolvePreferredVodServer({
    userManuallySelectedServer: false,
    userSelectedFlTorrentId: null,
    canUseLocalTorrent: true,
    isRoVod: false,
    isForeignVod: false,
    isRuTvShow: true,
    directResolvedOk: true,
    directResolvedSourcePath: 'vk_video:123',
    directIsVk: true,
    directFinished: true,
    flResolvedOk: true,
    flFinished: true,
  });
  assert.equal(vkReady?.server, 'kinogram_hls');
  assert.equal(vkReady?.applyPreferredAudioTrack, true);

  // 2) VK Direct finished without VK -> Kinozal VIP (filelist_torrent) on QNAP
  const kinozalSecond = resolvePreferredVodServer({
    userManuallySelectedServer: false,
    userSelectedFlTorrentId: null,
    canUseLocalTorrent: true,
    isRoVod: false,
    isForeignVod: false,
    isRuTvShow: true,
    directResolvedOk: true,
    directResolvedSourcePath: 'iedem_vod',
    directIsVk: false,
    directFinished: true,
    flResolvedOk: true,
    flFinished: true,
  });
  assert.equal(kinozalSecond?.server, 'filelist_torrent');

  // 3) Both VK and Kinozal unavailable -> iEdem / Direct fallback
  const iedemFallback = resolvePreferredVodServer({
    userManuallySelectedServer: false,
    userSelectedFlTorrentId: null,
    canUseLocalTorrent: true,
    isRoVod: false,
    isForeignVod: false,
    isRuTvShow: true,
    directResolvedOk: true,
    directResolvedSourcePath: 'iedem_vod',
    directIsVk: false,
    directFinished: true,
    flResolvedOk: false,
    flFinished: true,
  });
  assert.equal(iedemFallback?.server, 'kinogram_hls');
});

test('resolvePreferredVodServer picks Kinozal VIP #1 for Russian movies/series and FileList #1 for Foreign on QNAP', () => {
  const ruSeries = resolvePreferredVodServer({
    userManuallySelectedServer: false,
    userSelectedFlTorrentId: null,
    canUseLocalTorrent: true,
    isRoVod: false,
    isForeignVod: false,
    isRuTvShow: false,
    directResolvedOk: true,
    directResolvedSourcePath: 'iedem_vod',
    directIsVk: false,
    directFinished: true,
    flResolvedOk: true,
    flFinished: true,
  });
  assert.equal(ruSeries?.server, 'filelist_torrent');

  const foreignOnCloud = resolvePreferredVodServer({
    userManuallySelectedServer: false,
    userSelectedFlTorrentId: null,
    canUseLocalTorrent: false,
    isRoVod: false,
    isForeignVod: true,
    isRuTvShow: false,
    directResolvedOk: true,
    directResolvedSourcePath: 'kinogram',
    directIsVk: false,
    directFinished: true,
    flResolvedOk: false,
    flFinished: true,
  });
  assert.equal(foreignOnCloud?.server, 'kinogram_hls');
});

test('resolvePreferredVodServer prefers FileList on LAN for Romanian VOD when direct is SD (<1080p)', () => {
  const roOnLan = resolvePreferredVodServer({
    userManuallySelectedServer: false,
    userSelectedFlTorrentId: null,
    canUseLocalTorrent: true,
    isRoVod: true,
    isForeignVod: false,
    isRuTvShow: false,
    directResolvedOk: true,
    directResolvedSourcePath: 'vidmoly_720p',
    directIsVk: false,
    directFinished: true,
    flResolvedOk: true,
    flFinished: true,
  });
  assert.equal(roOnLan?.server, 'filelist_torrent');

  const roFullHdCloud = resolvePreferredVodServer({
    userManuallySelectedServer: false,
    userSelectedFlTorrentId: null,
    canUseLocalTorrent: true,
    isRoVod: true,
    isForeignVod: false,
    isRuTvShow: false,
    directResolvedOk: true,
    directResolvedSourcePath: 'vidmoly_1080p',
    directIsVk: false,
    directFinished: true,
    flResolvedOk: true,
    flFinished: true,
  });
  assert.equal(roFullHdCloud?.server, 'kinogram_hls');
});

test('planTorrentStreamFailover prefers fast 1080p non-HEVC, never repeats IDs, caps at 2 switches, then falls back to direct', () => {
  const torrents = [
    { id: 101, quality: '4K UHD', releaseTitle: 'Movie.2160p.HEVC', seeders: 25 },
    { id: 102, quality: '1080p Full HD', releaseTitle: 'Movie.1080p.x265.HEVC', seeders: 30 },
    { id: 103, quality: '1080p Full HD', releaseTitle: 'Movie.1080p.WEB-DL.H264', seeders: 12 },
    { id: 104, quality: '720p HD', releaseTitle: 'Movie.720p.x264', seeders: 0 }, // 0 seeders ignored!
    { id: 105, quality: '720p HD', releaseTitle: 'Movie.720p.x264', seeders: 8 },
  ];

  let state: TorrentFailoverState = { key: '', failedIds: new Set() };

  // Fail #1 on 4K HEVC (101) -> jumps straight to fast 1080p H.264 (103), skipping 102 HEVC!
  const step1 = planTorrentStreamFailover(state, {
    episodeKey: 'tt0773262_1_1',
    failedTorrentId: 101,
    torrents,
    directStreamAvailable: true,
  });
  assert.equal(step1.action, 'switch_torrent');
  assert.equal(step1.torrentId, 103);
  state = step1.nextState;

  // Fail #2 on 103 -> picks next seeded candidate (102), never repeating 101 or 103
  const step2 = planTorrentStreamFailover(state, {
    episodeKey: 'tt0773262_1_1',
    failedTorrentId: 103,
    torrents,
    directStreamAvailable: true,
  });
  assert.equal(step2.action, 'switch_torrent');
  assert.equal(step2.torrentId, 102);
  state = step2.nextState;

  // Fail #3 on 102 -> failedIds.size becomes 3 (> 2 max switches) -> falls back to kinogram_hls!
  const step3 = planTorrentStreamFailover(state, {
    episodeKey: 'tt0773262_1_1',
    failedTorrentId: 102,
    torrents,
    directStreamAvailable: true,
  });
  assert.equal(step3.action, 'fallback_direct');
  assert.equal(step3.server, 'kinogram_hls');
  state = step3.nextState;

  // Changing to Episode 2 resets failedIds cleanly!
  const stepEp2 = planTorrentStreamFailover(state, {
    episodeKey: 'tt0773262_1_2',
    failedTorrentId: 101,
    torrents,
    directStreamAvailable: false,
  });
  assert.equal(stepEp2.action, 'switch_torrent');
  assert.equal(stepEp2.torrentId, 103);
  assert.equal(stepEp2.nextState.failedIds.size, 1);
});

test('Raw Blu-Ray BDMV discs, SD/DVD releases, and dead 0-seeder FileList releases trigger Torrentio fallback instead of stalling playback', () => {
  const romanceSdFl = {
    id: 395831,
    category: 'Movies SD',
    quality: 'HD',
    releaseTitle: '[REQ]Romance.1999.DVDRip.x264-PTP',
    seeders: 14,
    provider: 'filelist',
  };
  const romanceFl = {
    id: 910168,
    category: 'Movies Blu-Ray',
    quality: '1080p Full HD',
    releaseTitle: 'Romance.1999.1080p.GBR.Blu-ray.AVC.DTS-HD.MA.5.1-CrsS',
    seeders: 0,
    provider: 'filelist',
  };
  const idioterneDvdFl = {
    id: 540920,
    category: 'Movies DVD',
    quality: 'HD',
    releaseTitle: 'Idioterne.1998.DVD9.PAL',
    seeders: 5,
    provider: 'filelist',
  };
  const idioterneFl = {
    id: 860251,
    category: 'Movies Blu-Ray',
    quality: '1080p Full HD',
    releaseTitle: 'Idioterne.1998.1080p.Blu-ray.AVC.DTS-HD.MA.2.0-RyanHG',
    seeders: 2,
    provider: 'filelist',
  };
  const healthyRipFl = {
    id: 971963,
    category: 'Movies HD',
    quality: '1080p Full HD',
    releaseTitle: 'Romance.1999.1080p.BluRay.x264-GROUP',
    seeders: 18,
    provider: 'filelist',
  };
  const healthyRemuxFl = {
    id: 971964,
    category: 'Movies 4K',
    quality: '4K UHD',
    releaseTitle: 'Dune.2024.2160p.UHD.BluRay.REMUX.HEVC-FraMeSToR',
    seeders: 45,
    provider: 'filelist',
  };
  const torrentioFast = {
    id: -123456,
    category: 'Torrentio • YTS',
    quality: '1080p Full HD',
    releaseTitle: 'Romance.1999.1080p.BluRay.x264-[YTS.LT].mp4',
    seeders: 50,
    provider: 'torrentio',
  };

  assert.equal(isRawBluRayDiscTorrent(romanceFl), true);
  assert.equal(isRawBluRayDiscTorrent(idioterneFl), true);
  assert.equal(isRawBluRayDiscTorrent(idioterneDvdFl), true);
  assert.equal(isRawBluRayDiscTorrent(healthyRipFl), false);
  assert.equal(isRawBluRayDiscTorrent(healthyRemuxFl), false);

  // Even when FileList has seeded Movies SD or Movies DVD alongside dead Blu-Ray BDMV,
  // it MUST NOT block Torrentio 1080p fallback!
  assert.equal(hasHealthyPlayableFileListTorrent([romanceSdFl, romanceFl]), false);
  assert.equal(hasHealthyPlayableFileListTorrent([idioterneDvdFl, idioterneFl]), false);
  assert.equal(hasHealthyPlayableFileListTorrent([healthyRipFl]), true);
  assert.equal(hasHealthyPlayableFileListTorrent([healthyRemuxFl]), true);

  // When FileList only has SD/DVD or dead/raw BDMV and Torrentio has 50-seeder 1080p MP4, pool MUST select Torrentio
  const poolFallback = selectBestTorrentCandidatePool([romanceSdFl, romanceFl, torrentioFast]);
  assert.deepEqual(
    poolFallback.map((t) => t.id),
    [-123456]
  );

  // When FileList has a healthy seeded 1080p/4K MKV/MP4 release, FileList VIP stays #1 priority
  const poolHealthy = selectBestTorrentCandidatePool([healthyRipFl, torrentioFast]);
  assert.deepEqual(
    poolHealthy.map((t) => t.id),
    [971963]
  );
});

test('Cinema 18+ streaming: bloated low-seeder FileList BluRay & 720p-only trigger fast compact Torrentio 1080p, and raw BDMV / 3D are excluded from pool & failover', () => {
  const pleasureBloatedFl = {
    id: 776274,
    category: 'Movies HD-RO',
    quality: '1080p Full HD',
    releaseTitle: 'Pleasure.2021.REPACK.1080p.BluRay.DD+7.1.x264-EA',
    seeders: 6,
    sizeBytes: 13_370_465_589,
    provider: 'filelist',
  };
  const pleasureBdmvFl = {
    id: 801921,
    category: 'Movies Blu-Ray',
    quality: '1080p Full HD',
    releaseTitle: 'Pleasure.2021.1080p.GBR.Blu-ray.AVC.DTS-HD.MA.5.1',
    seeders: 2,
    sizeBytes: 44_190_000_000,
    provider: 'filelist',
  };
  const pleasureBdmvNoCat = {
    id: 801922,
    quality: '1080p Full HD',
    releaseTitle: 'Pleasure.2021.1080p.GBR.Blu-ray.AVC.DTS-HD.MA.5.1',
    seeders: 2,
    sizeBytes: 44_190_000_000,
    provider: 'filelist',
  };
  const love3dTio = {
    id: -999001,
    category: 'Torrentio • ThePirateBay',
    quality: '4K UHD',
    releaseTitle: 'Love 3D (2015) Full UO 2160p h265',
    seeders: 3,
    sizeBytes: 3_770_000_000,
    provider: 'torrentio',
  };
  const pleasureCompactTio = {
    id: -555001,
    category: 'Torrentio • ThePirateBay',
    quality: '1080p Full HD',
    releaseTitle: 'Pleasure (2021) [1080p] [WEBRip]',
    seeders: 43,
    sizeBytes: 1_990_000_000,
    provider: 'torrentio',
  };
  const pleasureRemuxTio = {
    id: -555002,
    category: 'Torrentio • Rutracker',
    quality: '1080p Full HD',
    releaseTitle: 'Pleasure [2021 BDRemux 1080p]',
    seeders: 16,
    sizeBytes: 24_000_000_000,
    provider: 'torrentio',
  };
  const wetlands720Fl = {
    id: 357047,
    category: 'Movies HD-RO',
    quality: '720p HD',
    releaseTitle: 'Wetlands.2013.720p.BluRay.DD5.1.x264.RoSubbed-VietHD',
    seeders: 4,
    sizeBytes: 6_190_000_000,
    provider: 'filelist',
  };
  const wetlands1080Tio = {
    id: -555003,
    category: 'Torrentio • YTS',
    quality: '1080p Full HD',
    releaseTitle: 'Wetlands 2013 1080p BluRay [YTS]',
    seeders: 15,
    sizeBytes: 2_020_000_000,
    provider: 'torrentio',
  };

  // Raw Blu-ray AVC discs (even without category!) and stereoscopic 3D MUST be excluded as unstreamable/broken
  assert.equal(isRawBluRayDiscTorrent(pleasureBdmvFl), true);
  assert.equal(isRawBluRayDiscTorrent(pleasureBdmvNoCat), true);
  assert.equal(isRawBluRayDiscTorrent(love3dTio), true);

  // Low-seeder 13.4 GB FileList BluRay (6 seeders) and 720p-only FileList (4 seeders) MUST trigger Torrentio lookup
  assert.equal(hasHealthyPlayableFileListTorrent([pleasureBloatedFl, pleasureBdmvFl]), false);
  assert.equal(hasHealthyPlayableFileListTorrent([wetlands720Fl]), false);

  // Pool MUST prioritize Torrentio's compact high-seeder 1080p (1.99 GB, 43 seeders) ahead of bloated 24 GB Remux and 3D!
  const pleasurePool = selectBestTorrentCandidatePool([
    pleasureBloatedFl,
    pleasureBdmvFl,
    love3dTio,
    pleasureRemuxTio,
    pleasureCompactTio,
  ]);
  assert.equal(pleasurePool[0].id, -555001);
  assert.equal(pleasurePool.some((t) => t.id === 801921 || t.id === -999001), false);

  // Wetlands: picks Torrentio 1080p 2.02 GB (15 seeders) over FileList 720p 6.19 GB (4 seeders)
  const wetlandsPool = selectBestTorrentCandidatePool([wetlands720Fl, wetlands1080Tio]);
  assert.equal(wetlandsPool[0].id, -555003);

  // Failover MUST NEVER switch into raw Blu-Ray BDMV (801921) or 3D (-999001)
  const failDecision = planTorrentStreamFailover(
    { key: '', failedIds: new Set() },
    {
      episodeKey: 'tt8550054_0_0',
      failedTorrentId: 776274,
      torrents: [pleasureBloatedFl, pleasureBdmvFl, love3dTio, pleasureCompactTio],
      directStreamAvailable: false,
    }
  );
  assert.equal(failDecision.action, 'switch_torrent');
  if (failDecision.action === 'switch_torrent') {
    assert.equal(failDecision.torrentId, -555001);
  }
});

test('evaluateStreamStartupWatchdog aborts dead 0-peer streams at 12s but protects active downloads and uncached seeks up to 32s/38s', () => {
  // Dead torrent (0 wires, 0 bytes downloaded) at 12s -> ABORT immediately for failover
  assert.equal(
    evaluateStreamStartupWatchdog({
      elapsedMs: 12_000,
      bytesEmitted: 0,
      isSeek: false,
      wiresCount: 0,
      deltaDownloadedBytes: 0,
      recentDeltaBytes: 0,
      downloadSpeedBps: 0,
    }),
    'abort'
  );

  // Healthy 8 MB piece download in progress at 12s (9 MB downloaded, 800 KB/s) -> WAIT (do NOT murder FFmpeg!)
  assert.equal(
    evaluateStreamStartupWatchdog({
      elapsedMs: 12_000,
      bytesEmitted: 0,
      isSeek: false,
      wiresCount: 4,
      deltaDownloadedBytes: 9 * 1024 * 1024,
      recentDeltaBytes: 4 * 1024 * 1024,
      downloadSpeedBps: 800 * 1024,
    }),
    'wait'
  );

  // Uncached seek still actively downloading target piece at 26s -> WAIT (up to 38s max)
  assert.equal(
    evaluateStreamStartupWatchdog({
      elapsedMs: 26_000,
      bytesEmitted: 0,
      isSeek: true,
      wiresCount: 5,
      deltaDownloadedBytes: 12 * 1024 * 1024,
      recentDeltaBytes: 2 * 1024 * 1024,
      downloadSpeedBps: 600 * 1024,
    }),
    'wait'
  );

  // Stalled mid-grace (had peers at 12s, but downloaded < 128 KB in last 6s window at 18s) -> ABORT
  assert.equal(
    evaluateStreamStartupWatchdog({
      elapsedMs: 18_000,
      bytesEmitted: 0,
      isSeek: false,
      wiresCount: 2,
      deltaDownloadedBytes: 512 * 1024,
      recentDeltaBytes: 16 * 1024,
      downloadSpeedBps: 8 * 1024,
    }),
    'abort'
  );

  // Exceeded absolute hard cap (33s on start / 39s on seek) with 0 emitted bytes -> ABORT
  assert.equal(
    evaluateStreamStartupWatchdog({
      elapsedMs: 33_000,
      bytesEmitted: 0,
      isSeek: false,
      wiresCount: 4,
      deltaDownloadedBytes: 20 * 1024 * 1024,
      recentDeltaBytes: 2 * 1024 * 1024,
      downloadSpeedBps: 500 * 1024,
    }),
    'abort'
  );
  assert.equal(
    evaluateStreamStartupWatchdog({
      elapsedMs: 39_000,
      bytesEmitted: 0,
      isSeek: true,
      wiresCount: 4,
      deltaDownloadedBytes: 20 * 1024 * 1024,
      recentDeltaBytes: 2 * 1024 * 1024,
      downloadSpeedBps: 500 * 1024,
    }),
    'abort'
  );
});

test('shouldPreferFast1080DefaultTorrent matches LG Smart TV 1080p cap so TV picks zero-CPU 1080p H.264 instead of downscaling 52GB 4K HEVC', () => {
  // Smart TV client without explicit maxQ=4k -> MUST prefer 1080p H.264 (matches capTo1080p in /stream!)
  assert.equal(
    shouldPreferFast1080DefaultTorrent({ maxQParam: '', isSmartTvUa: true }),
    true
  );
  // Explicit maxQ=1080 on any device -> prefer 1080p H.264
  assert.equal(
    shouldPreferFast1080DefaultTorrent({ maxQParam: '1080', isSmartTvUa: false }),
    true
  );
  // Explicit maxQ=4k overrides TV default
  assert.equal(
    shouldPreferFast1080DefaultTorrent({ maxQParam: '4k', isSmartTvUa: true }),
    false
  );
  // Desktop Chrome/Safari requesting native 4K -> keeps 4K default
  assert.equal(
    shouldPreferFast1080DefaultTorrent({ maxQParam: '', isSmartTvUa: false }),
    false
  );
});
