import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compactProgressItem,
  areVodItemsSame,
  getVodCanonicalKey,
  isProgressEntryCleared,
  mergeTwoProgressEntries,
  deduplicateProgressMap,
  dedupeAndMergeProgressMaps,
  mergeProfileListsWithTombstones,
  dedupeAndMergeSavedLists,
  getRadioStationSyncKey,
  isDefaultOnlyRadioFavoriteList,
  mergeRadioFavoritesPayload,
  getTvChannelSyncKey,
  mergeTvChannelFavoritesPayload,
} from '../src/shared/continuitySync.mjs';

test('compactProgressItem strips heavy Cinemeta bloat while preserving playback routing fields', () => {
  const bloated = {
    id: 'tt1234567',
    type: 'series',
    name: 'Dexter',
    year: 2024,
    imdbId: 'tt1234567',
    iedemFid: '987654',
    iedemStreamUrl: 'https://cdn.example/stream.m3u8',
    flTorrentId: 931746,
    qualityBadge: '4K HDR',
    description: 'A'.repeat(500),
    genres: ['Drama', 'Crime', 'Drama', 'Bad\uFFFDGenre', 'X'.repeat(50), 'Thriller'],
    videos: [{ id: 'ep1' }],
    links: [{ name: 'IMDb' }],
    trailers: [{ source: 'yt' }],
    trailerStreams: [{ title: 't' }],
    popularities: { trakt: 99 },
    cast: ['Actor 1', 'Actor 2'],
    director: ['Dir'],
    writer: ['Wri'],
    awards: '10 wins',
    behaviorHints: { defaultVideoId: 'tt1' },
  };

  const compact = compactProgressItem(bloated);
  assert.equal(compact.videos, undefined);
  assert.equal(compact.links, undefined);
  assert.equal(compact.cast, undefined);
  assert.equal(compact.behaviorHints, undefined);
  assert.equal(compact.description.length, 320);
  assert.deepEqual(compact.genres, ['Drama', 'Crime', 'Thriller']);
  // Preserved critical fields:
  assert.equal(compact.iedemFid, '987654');
  assert.equal(compact.iedemStreamUrl, 'https://cdn.example/stream.m3u8');
  assert.equal(compact.flTorrentId, 931746);
  assert.equal(compact.qualityBadge, '4K HDR');
  assert.equal(compact.year, 2024);
});

test('dedupeAndMergeProgressMaps merges episodeProgressMap by newest updatedAt per episode', () => {
  const base = {
    tt0773262: {
      item: { id: 'tt0773262', type: 'series', name: 'Dexter' },
      season: 1,
      episode: 1,
      currentTime: 600,
      duration: 3000,
      updatedAt: 10_000,
      episodeProgressMap: {
        S1E1: { currentTime: 600, duration: 3000, isWatched: false, updatedAt: 10_000 },
        S1E2: { currentTime: 1800, duration: 3000, isWatched: false, updatedAt: 20_000 },
      },
    },
  };
  const incoming = {
    tt0773262: {
      item: { id: 'tt0773262', type: 'series', name: 'Dexter' },
      season: 1,
      episode: 1,
      currentTime: 2900,
      duration: 3000,
      updatedAt: 30_000,
      episodeProgressMap: {
        S1E1: { currentTime: 2900, duration: 3000, isWatched: true, updatedAt: 30_000 },
        S1E2: { currentTime: 100, duration: 3000, isWatched: false, updatedAt: 5_000 },
      },
    },
  };

  const merged = dedupeAndMergeProgressMaps(base, incoming);
  assert.equal(merged.tt0773262.episodeProgressMap.S1E1.currentTime, 2900);
  assert.equal(merged.tt0773262.episodeProgressMap.S1E1.isWatched, true);
  // S1E2 in base (updatedAt 20_000) beats older incoming S1E2 (updatedAt 5_000)
  assert.equal(merged.tt0773262.episodeProgressMap.S1E2.currentTime, 1800);
});

test('isProgressEntryCleared requires isWatched === false so newly-marked-watched item does not wipe episodes', () => {
  const explicitlyCleared = {
    item: { id: 'tt111', type: 'series', name: 'Show' },
    currentTime: 0,
    isWatched: false,
    episodeProgressMap: {},
    updatedAt: 50_000,
  };
  const markedWatchedAtZero = {
    item: { id: 'tt111', type: 'series', name: 'Show' },
    currentTime: 0,
    isWatched: true,
    episodeProgressMap: {},
    updatedAt: 50_000,
  };
  assert.equal(isProgressEntryCleared(explicitlyCleared), true);
  assert.equal(isProgressEntryCleared(markedWatchedAtZero), false);

  const base = {
    tt111: {
      item: { id: 'tt111', type: 'series', name: 'Show' },
      currentTime: 1200,
      isWatched: false,
      updatedAt: 10_000,
      episodeProgressMap: {
        S1E1: { currentTime: 1200, duration: 2400, isWatched: false, updatedAt: 10_000 },
      },
    },
  };
  const clearedMerged = dedupeAndMergeProgressMaps(base, { tt111: explicitlyCleared });
  assert.equal(clearedMerged.tt111.currentTime, 0);
  assert.deepEqual(clearedMerged.tt111.episodeProgressMap, {});

  const watchedMerged = dedupeAndMergeProgressMaps(base, { tt111: markedWatchedAtZero });
  assert.equal(watchedMerged.tt111.isWatched, true);
  assert.equal(watchedMerged.tt111.episodeProgressMap.S1E1.currentTime, 1200);

  // Symmetric check: newer cleared base must NEVER be resurrected by stale incoming progress
  const staleIncoming = {
    tt111: {
      item: { id: 'tt111', type: 'series', name: 'Show' },
      currentTime: 1200,
      isWatched: false,
      updatedAt: 10_000,
      episodeProgressMap: {
        S1E1: { currentTime: 1200, duration: 2400, isWatched: false, updatedAt: 10_000 },
      },
    },
  };
  const symmetricMerged = dedupeAndMergeProgressMaps(
    { tt111: explicitlyCleared },
    staleIncoming
  );
  assert.equal(symmetricMerged.tt111.currentTime, 0);
  assert.deepEqual(symmetricMerged.tt111.episodeProgressMap, {});
});

test('deduplicateProgressMap merges duplicate kp_ and tt_ entries into single canonical IMDb key', () => {
  const map = {
    kp_12345: {
      item: { id: 'kp_12345', kpId: '12345', imdbId: 'tt0903747', type: 'series', name: 'Breaking Bad' },
      season: 1,
      episode: 2,
      currentTime: 500,
      duration: 2800,
      updatedAt: 10_000,
      episodeProgressMap: {
        S1E2: { currentTime: 500, duration: 2800, isWatched: false, updatedAt: 10_000 },
      },
    },
    tt0903747: {
      item: { id: 'tt0903747', type: 'series', name: 'Breaking Bad', flTorrentId: 777 },
      season: 1,
      episode: 3,
      currentTime: 1200,
      duration: 2800,
      updatedAt: 25_000,
      episodeProgressMap: {
        S1E3: { currentTime: 1200, duration: 2800, isWatched: false, updatedAt: 25_000 },
      },
    },
  };

  const deduped = deduplicateProgressMap(map);
  assert.deepEqual(Object.keys(deduped), ['tt0903747']);
  assert.equal(deduped.tt0903747.episode, 3);
  assert.equal(deduped.tt0903747.item.kpId, '12345');
  assert.equal(deduped.tt0903747.item.flTorrentId, 777);
  assert.equal(deduped.tt0903747.episodeProgressMap.S1E2.currentTime, 500);
  assert.equal(deduped.tt0903747.episodeProgressMap.S1E3.currentTime, 1200);
  assert.equal(getVodCanonicalKey(deduped.tt0903747), 'tt0903747');
  assert.equal(areVodItemsSame(map.kp_12345.item, map.tt0903747.item), true);
});

test('mergeTwoProgressEntries preserves isAdult18 flag across merge even if newer entry lacks it', () => {
  const base = {
    item: { id: 'tt9999999', type: 'movie', name: 'Late Night', isAdult18: true },
    currentTime: 100,
    updatedAt: 1000,
  };
  const incoming = {
    item: { id: 'tt9999999', type: 'movie', name: 'Late Night' },
    currentTime: 500,
    updatedAt: 5000,
  };
  const merged = mergeTwoProgressEntries(base, incoming);
  assert.equal(merged.item.isAdult18, true);
  assert.equal(merged.currentTime, 500);
});

test('mergeProfileListsWithTombstones respects deletion tombstones while protecting admin p1', () => {
  const listA = [
    { id: 'p1', name: 'Jeka', updatedAt: 1000 },
    { id: 'p2', name: 'DeletedGuest', updatedAt: 1000 },
    { id: 'p3', name: 'Kids', updatedAt: 1000 },
  ];
  const listB = [
    { id: 'p1', name: 'Jeka', defaultSubLang: 'ro', updatedAt: 2000 },
    { id: 'p2', name: 'DeletedGuest', updatedAt: 1500 },
    { id: 'p4', name: 'kids', updatedAt: 2000 }, // duplicate normalized name should be skipped
  ];
  const deletedMap = { p1: 99999, p2: 2000 };

  const merged = mergeProfileListsWithTombstones([listA, listB], deletedMap);
  const ids = merged.map((p) => p.id);
  assert.deepEqual(ids, ['p1', 'p3']);
  assert.equal(merged[0].defaultSubLang, 'ro');
});

test('dedupeAndMergeSavedLists preserves first-seen order and removes duplicate IDs', () => {
  const merged = dedupeAndMergeSavedLists([
    [{ id: 'tt1', name: 'A' }, { id: 'tt2', name: 'B' }],
    [{ id: 'tt2', name: 'B dup' }, { id: 'tt3', name: 'C' }],
  ]);
  assert.deepEqual(
    merged.map((x) => x.id),
    ['tt1', 'tt2', 'tt3']
  );
});

test('mergeTwoProgressEntries preserves per-episode duration on series switch and self-heals poisoned duration', () => {
  const olderLongEp = {
    item: { id: 'tt27998787', type: 'series', name: 'Кстати' },
    season: 1,
    episode: 118,
    currentTime: 4,
    duration: 6787,
    updatedAt: 10_000,
    episodeProgressMap: {
      S1E118: { currentTime: 4, duration: 6787, isWatched: true, updatedAt: 10_000 },
    },
  };
  const newerShorterEp = {
    item: { id: 'tt27998787', type: 'series', name: 'Кстати' },
    season: 1,
    episode: 113,
    currentTime: 5464,
    duration: 5859,
    updatedAt: 20_000,
    episodeProgressMap: {
      S1E113: { currentTime: 5464, duration: 5859, isWatched: true, updatedAt: 20_000 },
    },
  };

  const merged = mergeTwoProgressEntries(olderLongEp, newerShorterEp);
  assert.equal(merged.episode, 113);
  assert.equal(merged.currentTime, 5464);
  assert.equal(merged.duration, 5859);

  // Self-heal already-poisoned cloud entry where top-level duration=6787 disagrees with S1E113 duration=5859
  const poisonedCloud = {
    ...newerShorterEp,
    duration: 6787,
  };
  const healed = mergeTwoProgressEntries(poisonedCloud, poisonedCloud);
  assert.equal(healed.duration, 5859);
});

test('mergeRadioFavoritesPayload blocks fresh-device default wipes, auto-rescues Office Mac favorites, and honors explicit removals', () => {
  const defaultStations = [
    { stationuuid: '96253329-0601-11e8-ae97-52543be04c81', name: 'RMC Hits', url: 'https://icy.unitedradio.it/rmcweb001' },
    { stationuuid: 'fav-radio-kissfm-ro', name: 'Kiss FM Romania', url: 'https://live.kissfm.ro/kissfm.aacp' },
    { stationuuid: 'fav-radio-zu-ro', name: 'Radio ZU', url: 'https://live4ro.antenaplay.ro/radiozu/radiozu-48000.m3u8' },
  ];
  const customDfm = { stationuuid: 'custom-dfm-ru', name: 'DFM Russian Dance', url: 'https://dfm.hostingradio.ru/dfm96.aacp' };
  const customVanya = { stationuuid: '63688c44-e90b-11e8-a471-52543be04c81', name: 'РАДИО ВАНЯ', url: 'https://icecast-radiovanya.cdnvideo.ru/radiovanya' };
  const custom7 = { stationuuid: 'custom-radio7-ru', name: 'Радио 7 на семи холмах', url: 'https://radio7.ru/stream' };

  assert.equal(isDefaultOnlyRadioFavoriteList(defaultStations), true);
  assert.equal(isDefaultOnlyRadioFavoriteList([customDfm, ...defaultStations]), false);

  // 1. Fresh device pushing defaults (even with newer Date.now()!) MUST NOT wipe user's custom stations!
  const cloudWithCustom = { updatedAt: 100_000, stations: [customDfm, customVanya, ...defaultStations] };
  const freshDefaultPush = { updatedAt: 200_000, stations: defaultStations, isDefaultSeed: false };
  const protectedState = mergeRadioFavoritesPayload(cloudWithCustom, freshDefaultPush);
  assert.equal(protectedState.stations.some((s) => s.stationuuid === 'custom-dfm-ru'), true);
  assert.equal(protectedState.stations.some((s) => s.stationuuid === '63688c44-e90b-11e8-a471-52543be04c81'), true);

  // 2. AUTO-RECOVERY: Cloud was accidentally wiped to 11 defaults at 13:31:56 (ts=200_000);
  //    Office Mac opens later with older localStorage (ts=100_000) containing user's real stations -> MUST RESCUE ALL!
  const wipedCloud = { updatedAt: 200_000, stations: defaultStations };
  const officeMacLocal = { updatedAt: 100_000, stations: [customDfm, customVanya, custom7, ...defaultStations] };
  const rescued = mergeRadioFavoritesPayload(wipedCloud, officeMacLocal);
  assert.equal(rescued.stations.length, 6);
  assert.equal(rescued.stations[0].stationuuid, 'custom-dfm-ru');
  assert.ok(rescued.updatedAt > wipedCloud.updatedAt);

  // 3. Multi-device union: Office Mac added DFM (ts=300_000), Home iPad added Radio 7 (ts=305_000) -> BOTH kept!
  const devA = { updatedAt: 300_000, stations: [customDfm, ...defaultStations] };
  const devB = { updatedAt: 305_000, stations: [custom7, ...defaultStations] };
  const unioned = mergeRadioFavoritesPayload(devA, devB);
  assert.equal(unioned.stations.some((s) => s.stationuuid === 'custom-dfm-ru'), true);
  assert.equal(unioned.stations.some((s) => s.stationuuid === 'custom-radio7-ru'), true);

  // 4. Explicit unfavorite removal via removedMap tombstone -> station stays deleted across sync!
  const delKey = getRadioStationSyncKey(customDfm);
  const afterRemove = mergeRadioFavoritesPayload(unioned, {
    updatedAt: 310_000,
    stations: unioned.stations.filter((s) => s.stationuuid !== 'custom-dfm-ru'),
    removedMap: { [delKey]: 310_000 },
  });
  assert.equal(afterRemove.stations.some((s) => s.stationuuid === 'custom-dfm-ru'), false);
  assert.equal(afterRemove.stations.some((s) => s.stationuuid === 'custom-radio7-ru'), true);
});

test('mergeTvChannelFavoritesPayload blocks fresh-device seed overwrites and respects explicit removals', () => {
  const ch1 = { id: 'ch_1', name: 'Первый канал', url: 'http://example/1.m3u8' };
  const ch2 = { id: 'ch_2', name: 'Pro TV', url: 'http://example/2.m3u8' };
  const ch3 = { id: 'ch_3', name: 'Custom Sport', url: 'http://example/3.m3u8' };

  // Seed payload from fresh device never wipes existing TV favorites
  const cur = { updatedAt: 10_000, channels: [ch3, ch1] };
  const blocked = mergeTvChannelFavoritesPayload(cur, { updatedAt: 0, channels: [ch1, ch2], isDefaultSeed: true });
  assert.deepEqual(blocked.channels.map((c) => c.id), ['ch_3', 'ch_1']);

  // Explicit removal works cleanly
  const delKey = getTvChannelSyncKey(ch3);
  const removed = mergeTvChannelFavoritesPayload(cur, {
    updatedAt: 20_000,
    channels: [ch1],
    removedMap: { [delKey]: 20_000 },
  });
  assert.deepEqual(removed.channels.map((c) => c.id), ['ch_1']);
});

test('mergeTwoProgressEntries NEVER copies previous episode currentTime onto next episode within 1500ms', () => {
  const ep7Finished = {
    item: {
      id: 'tt13795610',
      type: 'series',
      name: 'Полярный',
      season: 4,
      episode: 7,
      currentTime: 1406,
      duration: 1422,
    },
    season: 4,
    episode: 7,
    currentTime: 1406,
    duration: 1422,
    updatedAt: 100_000,
    episodeProgressMap: {
      S4E7: { currentTime: 1406, duration: 1422, isWatched: true, updatedAt: 100_000 },
    },
  };
  const ep8Started = {
    item: { id: 'tt13795610', type: 'series', name: 'Полярный' },
    season: 4,
    episode: 8,
    currentTime: 0,
    duration: 1351,
    updatedAt: 100_500, // 500ms later (within 1500ms window!)
    episodeProgressMap: {
      S4E7: { currentTime: 1406, duration: 1422, isWatched: true, updatedAt: 100_000 },
      S4E8: { currentTime: 0, duration: 1351, isWatched: false, updatedAt: 100_500 },
    },
  };

  const merged = mergeTwoProgressEntries(ep7Finished, ep8Started);
  assert.equal(merged.season, 4);
  assert.equal(merged.episode, 8);
  assert.equal(merged.currentTime, 0);
  assert.equal(merged.duration, 1351);

  // compactProgressItem strips stale progress-only fields from nested item
  const compact = compactProgressItem(ep7Finished.item);
  assert.equal(compact.season, undefined);
  assert.equal(compact.episode, undefined);
  assert.equal(compact.currentTime, undefined);
});

test('areVodItemsSame NEVER merges two distinct shows (Slovo Patsana vs Kstati) on shared poisoned nameOriginal', () => {
  const slovoPatsanaKp = {
    id: 'kp_5304403',
    kpId: '5304403',
    type: 'series',
    name: 'Слово пацана. Кровь на асфальте',
    nameOriginal: 'By the Way', // poisoned from stale detailedMeta!
  };
  const kstatiTt = {
    id: 'tt27998787',
    imdbId: 'tt27998787',
    type: 'series',
    name: 'Кстати',
    nameOriginal: 'By the Way',
  };
  assert.equal(areVodItemsSame(slovoPatsanaKp, kstatiTt), false);

  // Legitimate cross-language match (Russian card vs English card where name === other's nameOriginal) STILL works!
  const polyarnyRu = {
    id: 'kp_1207237',
    kpId: '1207237',
    type: 'series',
    name: 'Полярный',
    nameOriginal: 'The Territory',
  };
  const polyarnyEn = {
    id: 'tt13795610',
    imdbId: 'tt13795610',
    type: 'series',
    name: 'The Territory',
  };
  assert.equal(areVodItemsSame(polyarnyRu, polyarnyEn), true);

  // compactProgressItem scrubs poisoned 'By the Way' from non-Kstati items while preserving it on Kstati
  const cleanedSlovo = compactProgressItem(slovoPatsanaKp);
  assert.equal(cleanedSlovo.nameOriginal, undefined);
  const keptKstati = compactProgressItem(kstatiTt);
  assert.equal(keptKstati.nameOriginal, 'By the Way');
});
