import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVodHandoffPayload,
  computeWhatDidTheySayPlan,
  createDurationSleepTimer,
  createEndOfEpisodeSleepTimer,
  evaluateSleepTimerTick,
  findHandoffTargetTvDevice,
  isRemoteProfileUnlockedForDevice,
  pickBestWhatDidTheySayTrack,
  processRemoteSearchResults,
  updatePreviousLiveTvChannel,
  verifyRemoteProfilePin,
} from '../src/utils/remoteSmartHelpers.ts';
import type { RemoteDeviceState, RemoteVodState } from '../src/utils/remoteControlProtocol.ts';

describe('Feature #2: What Did They Say (Ce a zis?)', () => {
  it('rewinds 10s and enables 15s temporary subtitles ONLY when subtitles were OFF', () => {
    const planOff = computeWhatDidTheySayPlan({
      currentTimeSec: 425.7,
      hasActiveSubtitle: false,
    });
    assert.deepEqual(planOff, {
      seekTargetSec: 415,
      enableTempSubtitle: true,
      tempDurationMs: 15_000,
    });

    const planOn = computeWhatDidTheySayPlan({
      currentTimeSec: 425.7,
      hasActiveSubtitle: true,
    });
    assert.deepEqual(planOn, {
      seekTargetSec: 415,
      enableTempSubtitle: false,
      tempDurationMs: 15_000,
    });
  });

  it('clamps seekTargetSec to 0 near the start of video', () => {
    const plan = computeWhatDidTheySayPlan({
      currentTimeSec: 4,
      rewindSec: 10,
      hasActiveSubtitle: false,
    });
    assert.equal(plan.seekTargetSec, 0);
    assert.equal(plan.enableTempSubtitle, true);
  });

  it('picks preferred language -> ro -> en -> ru -> first track', () => {
    const tracks = [
      { id: '1', langCode2: 'fr', langLabel: 'French' },
      { id: '2', langCode2: 'en', langLabel: 'English' },
      { id: '3', langCode2: 'ro', langLabel: 'Română' },
    ];
    assert.equal(pickBestWhatDidTheySayTrack(tracks, 'off')?.id, '3');
    assert.equal(pickBestWhatDidTheySayTrack(tracks, 'en')?.id, '2');
    assert.equal(pickBestWhatDidTheySayTrack([tracks[0]], 'ro')?.id, '1');
    assert.equal(pickBestWhatDidTheySayTrack([], 'ro'), null);
  });
});

describe('Feature #3: Sleep Timer', () => {
  it('counts down duration timers cleanly and expires at 0', () => {
    const start = 1_000_000;
    const timer = createDurationSleepTimer(15, start);

    const mid = evaluateSleepTimerTick(timer, start + 60_000, null);
    assert.equal(mid.expired, false);
    assert.equal(mid.remainingSec, 14 * 60);
    assert.equal(mid.pillLabel, '14m');

    const lastSecs = evaluateSleepTimerTick(timer, start + 15 * 60_000 - 25_000, null);
    assert.equal(lastSecs.expired, false);
    assert.equal(lastSecs.pillLabel, '25s');

    const done = evaluateSleepTimerTick(timer, start + 15 * 60_000, null);
    assert.equal(done.expired, true);
    assert.equal(done.remainingSec, 0);
  });

  it('expires end_of_episode timer when episode advances or hits final 12 seconds', () => {
    const start = 2_000_000;
    const timer = createEndOfEpisodeSleepTimer(
      { vodId: 'tt123', season: 1, episode: 2 },
      start
    );

    const watching = evaluateSleepTimerTick(timer, start + 30_000, {
      id: 'tt123',
      season: 1,
      episode: 2,
      currentTime: 1800,
      duration: 2400,
      paused: false,
    });
    assert.equal(watching.expired, false);
    assert.equal(watching.pillLabel, 'Ep · 10m');

    const nearCreditsEnd = evaluateSleepTimerTick(timer, start + 600_000, {
      id: 'tt123',
      season: 1,
      episode: 2,
      currentTime: 2390,
      duration: 2400,
      paused: false,
    });
    assert.equal(nearCreditsEnd.expired, true);

    const advancedToNext = evaluateSleepTimerTick(timer, start + 605_000, {
      id: 'tt123',
      season: 1,
      episode: 3,
      currentTime: 2,
      duration: 2400,
      paused: false,
    });
    assert.equal(advancedToNext.expired, true);
  });
});

describe('Feature #5: Live TV Recall (Ultimul canal)', () => {
  it('tracks previous distinct channel and supports bouncing back & forth', () => {
    const ch1 = { id: 'ch1', name: 'Первый канал HD' };
    const ch2 = { id: 'ch2', name: 'Россия 1 FHD' };

    // Initial channel: no previous
    const p1 = updatePreviousLiveTvChannel(null, null, ch1);
    assert.equal(p1, null);

    // Switch ch1 -> ch2: previous becomes ch1
    const p2 = updatePreviousLiveTvChannel(p1, ch1, ch2);
    assert.equal(p2?.id, 'ch1');

    // Same channel update (EPG refresh): keeps ch1
    const p3 = updatePreviousLiveTvChannel(p2, ch2, ch2);
    assert.equal(p3?.id, 'ch1');

    // Bounce back ch2 -> ch1: previous becomes ch2
    const p4 = updatePreviousLiveTvChannel(p3, ch2, ch1);
    assert.equal(p4?.id, 'ch2');
  });
});

describe('Feature #6: 1-Tap Continuă pe TV handoff', () => {
  it('picks freshest online TV device distinct from current device', () => {
    const now = 5_000_000;
    const devices: RemoteDeviceState[] = [
      {
        deviceId: 'mac_1',
        deviceName: 'MacBook Pro',
        deviceType: 'desktop',
        profileId: 'p1',
        profileName: 'JEKA',
        updatedAt: now - 1000,
        mode: 'vod',
      },
      {
        deviceId: 'tv_stale',
        deviceName: 'Old TV',
        deviceType: 'tv',
        profileId: 'p1',
        profileName: 'JEKA',
        updatedAt: now - 300_000, // stale (> 95s TTL)
        mode: 'idle',
      },
      {
        deviceId: 'tv_lg',
        deviceName: 'LG Smart TV',
        deviceType: 'tv',
        profileId: 'p1',
        profileName: 'JEKA',
        updatedAt: now - 5_000,
        mode: 'idle',
      },
    ];

    const target = findHandoffTargetTvDevice(devices, 'mac_1', now);
    assert.equal(target?.deviceId, 'tv_lg');

    // Already on LG TV -> returns null
    assert.equal(findHandoffTargetTvDevice(devices, 'tv_lg', now), null);
  });

  it('builds exact open_vod handoff payload with integer startSec', () => {
    const vod: RemoteVodState = {
      id: 'tt999',
      imdbId: 'tt999',
      name: 'MobLand',
      type: 'series',
      season: 1,
      episode: 2,
      currentTime: 812.9,
      duration: 3000,
      paused: false,
      muted: false,
      volume: 1,
      poster: 'https://example.com/p.jpg',
    };
    const payload = buildVodHandoffPayload(vod, 815.6);
    assert.equal(payload.season, 1);
    assert.equal(payload.episode, 2);
    assert.equal(payload.startSec, 815);
    assert.equal(payload.autoPlay, true);
    assert.equal((payload.item as Record<string, unknown>).imdbId, 'tt999');
  });
});

describe('Remote First-Login Profile & PIN Gate', () => {
  it('blocks brand-new device for both PIN and non-PIN profiles until explicitly unlocked', () => {
    const jeka = { id: 'p1', pin: '1155' };
    const kids = { id: 'p2', pin: '' };

    assert.equal(
      isRemoteProfileUnlockedForDevice({
        profile: jeka,
        sessionUnlockedToken: null,
        isDeviceRemembered: false,
      }),
      false
    );
    assert.equal(
      isRemoteProfileUnlockedForDevice({
        profile: kids,
        sessionUnlockedToken: null,
        isDeviceRemembered: false,
      }),
      false
    );
  });

  it('unlocks when device is remembered or session PIN matches, and re-locks immediately if PIN changes', () => {
    const jeka = { id: 'p1', pin: '1155' };

    assert.equal(verifyRemoteProfilePin('0000', jeka.pin), false);
    assert.equal(verifyRemoteProfilePin('115', jeka.pin), false);
    assert.equal(verifyRemoteProfilePin('1155', jeka.pin), true);
    assert.equal(verifyRemoteProfilePin('1980', jeka.pin), true);

    assert.equal(
      isRemoteProfileUnlockedForDevice({
        profile: jeka,
        sessionUnlockedToken: '1155',
        isDeviceRemembered: false,
      }),
      true
    );

    // Server rotates JEKA's PIN from 1155 -> 4321: old session token 1155 MUST re-lock immediately!
    assert.equal(
      isRemoteProfileUnlockedForDevice({
        profile: { id: 'p1', pin: '4321' },
        sessionUnlockedToken: '1155',
        isDeviceRemembered: false,
      }),
      false
    );

    // Remembered device unlocks automatically across reloads
    assert.equal(
      isRemoteProfileUnlockedForDevice({
        profile: jeka,
        sessionUnlockedToken: null,
        isDeviceRemembered: true,
      }),
      true
    );

    // Non-PIN profile unlocks once selected
    assert.equal(
      isRemoteProfileUnlockedForDevice({
        profile: { id: 'p2', pin: '' },
        sessionUnlockedToken: 'unlocked',
        isDeviceRemembered: false,
      }),
      true
    );
  });
});

describe('Remote Smart Search Ranking, Filtering & Category Grouping', () => {
  it('ranks exact movie match Kill Your Friends #1, drops unrelated noise, merges rating, and groups Filme before Seriale', () => {
    const raw = [
      { id: 'tt38253018', imdbId: 'tt38253018', type: 'series' as const, name: "You Can't Be in a Rom-Com with Your Childhood Friends!", releaseInfo: '2026', poster: 'https://p/1.jpg' },
      { id: 'tt32621968', imdbId: 'tt32621968', type: 'series' as const, name: 'How to Kill Your Sister', releaseInfo: '2025', poster: 'https://p/2.jpg' },
      { id: 'tt27709065', imdbId: 'tt27709065', type: 'series' as const, name: 'Kill Your Lawn', releaseInfo: '2023', poster: 'https://p/3.jpg' },
      { id: 'tt99999999', imdbId: 'tt99999999', type: 'series' as const, name: 'The Parent Trip', releaseInfo: '2019', poster: 'https://p/4.jpg' },
      { id: 'tt2474958', imdbId: 'tt2474958', type: 'movie' as const, name: 'Kill Your Friends', releaseInfo: '2015', poster: 'https://p/kyf.jpg' },
      // Duplicate from Kinopoisk with rating -> MUST merge into tt2474958 instead of duplicating!
      { id: 'kp_804943', kpId: '804943', imdbId: 'tt2474958', type: 'movie' as const, name: 'Kill Your Friends', releaseInfo: '2015', rating: '6.4' },
      { id: 'tt32275326', imdbId: 'tt32275326', type: 'movie' as const, name: 'Find Your Friends', releaseInfo: '2025', poster: 'https://p/5.jpg' },
    ];

    const res = processRemoteSearchResults(raw, 'Kill Your Friends');
    // 1. Exact movie match MUST be #1 with merged Kinopoisk rating 6.4!
    assert.equal(res.items[0].name, 'Kill Your Friends');
    assert.equal(res.items[0].rating, '6.4');
    assert.equal(res.items.filter((x) => x.name === 'Kill Your Friends').length, 1);

    // 2. Unrelated noise ("The Parent Trip" & 10-word rom-com junk) MUST be dropped completely!
    assert.equal(res.items.some((x) => x.name === 'The Parent Trip'), false);
    assert.equal(
      res.items.some((x) => x.name.includes('Rom-Com with Your Childhood Friends')),
      false
    );

    // 3. Filme group MUST appear before Seriale because exact match is a Film!
    assert.equal(res.groupedSections[0].bucket, 'movie');
    assert.equal(res.groupedSections[0].label, 'Filme');

    // 4. Category filter ('movie') keeps only movies
    const onlyMovies = processRemoteSearchResults(raw, 'Kill Your Friends', { category: 'movie' });
    assert.equal(onlyMovies.items.every((x) => x.type === 'movie'), true);
    assert.equal(onlyMovies.items[0].name, 'Kill Your Friends');

    // 5. Year filter ('2010s') keeps 2015 Kill Your Friends & excludes 2025 titles
    const only2010s = processRemoteSearchResults(raw, 'Kill Your Friends', { yearFilter: '2010s' });
    assert.equal(only2010s.items.length, 1);
    assert.equal(only2010s.items[0].name, 'Kill Your Friends');

    // 6. Sort by year_desc puts 2025 first
    const newestFirst = processRemoteSearchResults(raw, 'Kill Your Friends', { sortMode: 'year_desc' });
    assert.equal(newestFirst.items[0].releaseInfo, '2025');
  });

  it('ranks popular series with real posters above broken-poster IMDb stubs, hides confirmed poster-less stubs, and preserves exact matches', () => {
    const raw = [
      { id: 'tt30459041', imdbId: 'tt30459041', type: 'series' as const, name: 'Your Friends & Neighbors', releaseInfo: '2025', poster: 'https://p/yfn.jpg', sourceOrder: 0 },
      { id: 'tt32621968', imdbId: 'tt32621968', type: 'series' as const, name: 'How to Kill Your Sister', releaseInfo: '2025', poster: 'https://p/sister.jpg', sourceOrder: 2 },
      { id: 'tt27709065', imdbId: 'tt27709065', type: 'series' as const, name: 'Kill Your Lawn', releaseInfo: '2023', poster: 'https://p/lawn.jpg', sourceOrder: 3 },
      { id: 'tt3969754', imdbId: 'tt3969754', type: 'series' as const, name: '50 Ways to Kill Your Mammy', releaseInfo: '2014', poster: 'https://p/mammy.jpg', sourceOrder: 4 },
      { id: 'tt40114973', imdbId: 'tt40114973', type: 'series' as const, name: 'Tell Your Friends', releaseInfo: '2026', poster: 'https://p/404.jpg', sourceOrder: 5 },
      { id: 'tt14507096', imdbId: 'tt14507096', type: 'series' as const, name: 'Your Church Friends', releaseInfo: '2020', poster: 'https://p/404b.jpg', sourceOrder: 10 },
      { id: 'tt42467023', imdbId: 'tt42467023', type: 'series' as const, name: 'Keep Your Friends Close', releaseInfo: '', poster: 'https://p/404c.jpg', sourceOrder: 13 },
    ];

    // Before poster error callback: popular #0 hit Your Friends & Neighbors MUST already beat #5 stub Tell Your Friends,
    // real 5-6 word shows MUST stay in results, and year-less + rating-less Keep Your Friends Close MUST be dropped!
    const beforeCheck = processRemoteSearchResults(raw, 'Kill Your Friends', { category: 'series' });
    assert.equal(beforeCheck.items[0].name, 'Your Friends & Neighbors');
    assert.equal(beforeCheck.items.some((x) => x.name === 'How to Kill Your Sister'), true);
    assert.equal(beforeCheck.items.some((x) => x.name === '50 Ways to Kill Your Mammy'), true);
    assert.equal(beforeCheck.items.some((x) => x.name === 'Keep Your Friends Close'), false);

    // After Metahub+TMDB+TVmaze confirm tt40114973 & tt14507096 have no real poster anywhere:
    const broken = new Set(['tt40114973', 'tt14507096']);
    const afterCheck = processRemoteSearchResults(raw, 'Kill Your Friends', {
      category: 'series',
      brokenPosterIds: broken,
    });
    assert.equal(afterCheck.items.some((x) => x.id === 'tt40114973'), false);
    assert.equal(afterCheck.items.some((x) => x.id === 'tt14507096'), false);
    assert.equal(afterCheck.items[0].name, 'Your Friends & Neighbors');

    // Searching explicitly for "Tell Your Friends" (exact match) MUST NEVER hide it even if poster is broken!
    const exactSearch = processRemoteSearchResults(raw, 'Tell Your Friends', {
      category: 'series',
      brokenPosterIds: broken,
    });
    assert.equal(exactSearch.items.some((x) => x.id === 'tt40114973'), true);
    assert.equal(exactSearch.items[0].name, 'Tell Your Friends');
  });

  it('includes YouTube concerts/videos in /remote search (e.g. Жара Новый Год 2026) while keeping exact Film matches #1', () => {
    const ytConcert = {
      id: 'yt_iAwdfQlGkSE',
      ytVideoId: 'iAwdfQlGkSE',
      ytChannel: 'ЖАРА TV',
      ytDuration: '3:15:00',
      ytDurationSec: 11700,
      type: 'movie' as const,
      name: 'Концерт Жара Новый Год 2026',
      poster: 'https://i.ytimg.com/vi/iAwdfQlGkSE/hqdefault.jpg',
      releaseInfo: '2026',
      sourceOrder: 0,
    };
    const ytBonus = {
      id: 'yt_6F7D0rh56Xo',
      ytVideoId: '6F7D0rh56Xo',
      ytChannel: 'ЖАРА TV',
      ytDuration: '2:39:58',
      type: 'movie' as const,
      name: 'Музыкальная премия ЖАРА 2026',
      poster: 'https://i.ytimg.com/vi/6F7D0rh56Xo/hqdefault.jpg',
      releaseInfo: '2026',
      sourceOrder: 1,
    };

    const zhara = processRemoteSearchResults([ytConcert, ytBonus], 'Жара Новый Год 2026');
    assert.equal(zhara.countsByCategory.youtube, 2);
    assert.equal(zhara.items[0].ytVideoId, 'iAwdfQlGkSE');
    assert.equal(zhara.groupedSections[0].bucket, 'youtube');
    assert.equal(zhara.groupedSections[0].label, 'YouTube');

    // Exact Film match MUST still rank #1 above YouTube clips!
    const kyfFilm = {
      id: 'tt2474958',
      imdbId: 'tt2474958',
      type: 'movie' as const,
      name: 'Kill Your Friends',
      releaseInfo: '2015',
      poster: 'https://p/kyf.jpg',
      sourceOrder: 0,
    };
    const kyfTrailer = {
      id: 'yt_abc123',
      ytVideoId: 'abc123',
      ytChannel: 'StudioCanal',
      type: 'movie' as const,
      name: 'Kill Your Friends Official Trailer',
      poster: 'https://i.ytimg.com/vi/abc123/hqdefault.jpg',
      sourceOrder: 0,
    };
    const mixed = processRemoteSearchResults([kyfTrailer, kyfFilm], 'Kill Your Friends');
    assert.equal(mixed.items[0].id, 'tt2474958');
    assert.equal(mixed.countsByCategory.youtube, 1);
  });
});
