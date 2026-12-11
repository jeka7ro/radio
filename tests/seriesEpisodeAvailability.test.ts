import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTorrentSeasonEpisodeRange,
  extractExplicitSeasonNumber,
  matchesSeriesSeasonReleaseTitle,
  getSeriesTorrentCompletenessScore,
  compareSeriesTorrentsForPlayback,
  isEpisodeFutureAirDate,
  computeSeasonReleaseStatus,
  formatSeasonReleaseProgressLabel,
  formatSeasonCompactRatio,
  resolveValidSeriesResumeTarget,
} from '../src/utils/seriesEpisodeAvailability.ts';

test('parseTorrentSeasonEpisodeRange parses Russian Kinozal partial bracket formats accurately', () => {
  assert.deepEqual(
    parseTorrentSeasonEpisodeRange('Тяжелый люкс [01x01-03 из 08] (2026) WEBRip 1080p'),
    {
      season: 1,
      releasedCount: 3,
      totalPlanned: 8,
      isCompleteSeasonPack: false,
    }
  );

  assert.deepEqual(
    parseTorrentSeasonEpisodeRange('Айда! [01x01-06 из 08] (2026) WEBRip 2160p | 4K'),
    {
      season: 1,
      releasedCount: 6,
      totalPlanned: 8,
      isCompleteSeasonPack: false,
    }
  );

  // Cyrillic 'х' (U+0445) instead of Latin 'x'
  assert.deepEqual(
    parseTorrentSeasonEpisodeRange('Сериал [01х01-09 из 12] (2026) WEB-DL 1080p'),
    {
      season: 1,
      releasedCount: 9,
      totalPlanned: 12,
      isCompleteSeasonPack: false,
    }
  );

  // Single episode released out of 8 (no dash!)
  assert.deepEqual(
    parseTorrentSeasonEpisodeRange('ФГУП «ЛУЧ» [01x01 из 08] (2026) WEB-DL-HEVC 2160p'),
    {
      season: 1,
      releasedCount: 1,
      totalPlanned: 8,
      isCompleteSeasonPack: false,
    }
  );

  // Season 2 partial
  assert.deepEqual(
    parseTorrentSeasonEpisodeRange('Как приручить лису [02x01-04 из 08] (2026) 4K'),
    {
      season: 2,
      releasedCount: 4,
      totalPlanned: 8,
      isCompleteSeasonPack: false,
    }
  );

  // Complete bracket without season prefix: [01-08 из 08]
  assert.deepEqual(
    parseTorrentSeasonEpisodeRange('Балтийское море [01-08 из 08] (2026) WEB-DL 1080p'),
    {
      season: 1,
      releasedCount: 8,
      totalPlanned: 8,
      isCompleteSeasonPack: true,
    }
  );

  // Parentheses prose Russian format
  assert.deepEqual(
    parseTorrentSeasonEpisodeRange('Сериал (2 сезон: 1-3 серии из 8) / 2026 / WEB-DL'),
    {
      season: 2,
      releasedCount: 3,
      totalPlanned: 8,
      isCompleteSeasonPack: false,
    }
  );

  // Complete pack [S01] without explicit episode range returns null (never invents 15 episodes)
  assert.equal(
    parseTorrentSeasonEpisodeRange('Трудно быть богом [S01] (2026) WEBRip 1080p'),
    null
  );

  // Multi-season pack [S01-12] is NOT parsed as 12 episodes
  assert.equal(
    parseTorrentSeasonEpisodeRange('Мосгаз [S01-12] (2026) WEB-DL 1080p'),
    null
  );

  // English single episode S01E03 has totalPlanned = null
  assert.deepEqual(
    parseTorrentSeasonEpisodeRange('The.Show.S01E03.1080p.WEB-DL'),
    {
      season: 1,
      releasedCount: 3,
      totalPlanned: null,
      isCompleteSeasonPack: false,
    }
  );
});

test('extractExplicitSeasonNumber finds season from [S01], [02x01-04 из 08], and prose', () => {
  assert.equal(extractExplicitSeasonNumber('Трудно быть богом [S01] (2026)'), 1);
  assert.equal(extractExplicitSeasonNumber('Как приручить лису [02x01-04 из 08]'), 2);
  assert.equal(extractExplicitSeasonNumber('Сериал [07х01-14 из 120]'), 7);
  assert.equal(extractExplicitSeasonNumber('Шоу (3 сезон) 2026'), 3);
  assert.equal(extractExplicitSeasonNumber('Сезон 2 (2026)'), 2);
  assert.equal(extractExplicitSeasonNumber('Мосгаз [S01-12] (2026)'), null);
});

test('computeSeasonReleaseStatus detects direct stream fewer episodes than Kinopoisk metadata when allowed', () => {
  const status = computeSeasonReleaseStatus({
    season: 1,
    episodes: Array.from({ length: 8 }, (_, idx) => ({ episode: idx + 1 })),
    directEpisodesCount: 3,
    allowDirectVsMetaPartial: true,
    hasAuthoritativeEpisodes: true,
  });

  assert.equal(status.releasedCount, 3);
  assert.equal(status.totalCount, 8);
  assert.equal(status.isPartial, true);
  assert.equal(status.source, 'direct_vs_meta');
  assert.deepEqual([...status.unreleasedEpisodes].sort((a, b) => a - b), [4, 5, 6, 7, 8]);
});

test('isEpisodeFutureAirDate treats today as released and tomorrow+ as future', () => {
  const nowMs = Date.parse('2026-12-05T10:00:00.000Z');
  assert.equal(isEpisodeFutureAirDate('2026-12-04', nowMs), false);
  assert.equal(isEpisodeFutureAirDate('2026-12-05', nowMs), false);
  assert.equal(isEpisodeFutureAirDate('2026-12-05T20:00:00.000Z', nowMs), false);
  assert.equal(isEpisodeFutureAirDate('2026-12-06', nowMs), true);
  assert.equal(isEpisodeFutureAirDate('2026-12-12T00:00:00.000Z', nowMs), true);
  assert.equal(isEpisodeFutureAirDate(undefined, nowMs), false);
  assert.equal(isEpisodeFutureAirDate('', nowMs), false);
});

test('computeSeasonReleaseStatus detects 3 din 8 partial Russian series from torrent range even when metadata lists all 8', () => {
  const nowMs = Date.parse('2026-12-05T10:00:00.000Z');
  const status = computeSeasonReleaseStatus({
    season: 1,
    episodes: Array.from({ length: 8 }, (_, idx) => ({
      episode: idx + 1,
      released: '2026-11-20',
    })),
    releaseTitles: ['Тяжелый люкс [01x01-03 из 08] (2026) WEBRip 1080p'],
    hasAuthoritativeEpisodes: true,
    nowMs,
  });

  assert.equal(status.releasedCount, 3);
  assert.equal(status.totalCount, 8);
  assert.equal(status.isPartial, true);
  assert.equal(status.isComplete, false);
  assert.deepEqual([...status.unreleasedEpisodes].sort((a, b) => a - b), [4, 5, 6, 7, 8]);
});

test('computeSeasonReleaseStatus upgrades releasedCount if a newer torrent or direct stream has more episodes', () => {
  const status = computeSeasonReleaseStatus({
    season: 1,
    episodes: [1, 2, 3, 4].map((ep) => ({ episode: ep })),
    releaseTitles: [
      'Тяжелый люкс [01x01-03 из 08] (2026) 4K',
      'Тяжелый люкс [01x01-04 из 08] (2026) 1080p',
    ],
    hasAuthoritativeEpisodes: true,
  });

  assert.equal(status.releasedCount, 4);
  assert.equal(status.totalCount, 8);
  assert.equal(status.isPartial, true);
  assert.deepEqual([...status.unreleasedEpisodes].sort((a, b) => a - b), [5, 6, 7, 8]);
});

test('computeSeasonReleaseStatus reports 8 din 8 complete season accurately', () => {
  const status = computeSeasonReleaseStatus({
    season: 1,
    episodes: Array.from({ length: 8 }, (_, idx) => ({
      episode: idx + 1,
      released: '2026-10-01',
    })),
    releaseTitles: ['Балтийское море [01-08 из 08] (2026) WEB-DL 1080p'],
    hasAuthoritativeEpisodes: true,
    nowMs: Date.parse('2026-12-05T10:00:00.000Z'),
  });

  assert.equal(status.releasedCount, 8);
  assert.equal(status.totalCount, 8);
  assert.equal(status.isPartial, false);
  assert.equal(status.isComplete, true);
  assert.equal(status.unreleasedEpisodes.size, 0);
});

test('computeSeasonReleaseStatus detects ongoing Western series from future air dates', () => {
  const nowMs = Date.parse('2026-12-05T10:00:00.000Z');
  const status = computeSeasonReleaseStatus({
    season: 1,
    episodes: [
      { episode: 1, released: '2026-11-20' },
      { episode: 2, released: '2026-11-27' },
      { episode: 3, released: '2026-12-04' },
      { episode: 4, released: '2026-12-11' },
      { episode: 5, released: '2026-12-18' },
      { episode: 6, released: '2026-12-25' },
      { episode: 7, released: '2027-01-01' },
      { episode: 8, released: '2027-01-08' },
    ],
    releaseTitles: ['Some.Show.S01E03.1080p.WEB-DL'],
    hasAuthoritativeEpisodes: true,
    nowMs,
  });

  assert.equal(status.releasedCount, 3);
  assert.equal(status.totalCount, 8);
  assert.equal(status.isPartial, true);
  assert.equal(status.isComplete, false);
  assert.deepEqual([...status.unreleasedEpisodes].sort((a, b) => a - b), [4, 5, 6, 7, 8]);
});

test('computeSeasonReleaseStatus never caps a completed season due to a single-episode S01E03 torrent', () => {
  const nowMs = Date.parse('2026-12-05T10:00:00.000Z');
  const status = computeSeasonReleaseStatus({
    season: 1,
    episodes: Array.from({ length: 8 }, (_, idx) => ({
      episode: idx + 1,
      released: '2024-03-01',
    })),
    releaseTitles: ['Completed.Show.S01E03.1080p.WEB-DL'],
    hasAuthoritativeEpisodes: true,
    nowMs,
  });

  assert.equal(status.releasedCount, 8);
  assert.equal(status.totalCount, 8);
  assert.equal(status.isPartial, false);
  assert.equal(status.isComplete, true);
  assert.equal(status.unreleasedEpisodes.size, 0);
});

test('computeSeasonReleaseStatus returns unknown for guessed placeholder fallback episodes without real data', () => {
  const status = computeSeasonReleaseStatus({
    season: 1,
    episodes: Array.from({ length: 12 }, (_, idx) => ({ episode: idx + 1 })),
    releaseTitles: ['Some Show [S01] (2026)'],
    hasAuthoritativeEpisodes: false,
  });

  assert.equal(status.source, 'unknown');
  assert.equal(status.totalCount, 0);
  assert.equal(status.isPartial, false);
  assert.equal(status.isComplete, false);
});

test('formatSeasonReleaseProgressLabel and formatSeasonCompactRatio format partial and complete clearly in RO/EN/RU', () => {
  const partial = computeSeasonReleaseStatus({
    season: 1,
    episodes: [{ episode: 1 }, { episode: 2 }, { episode: 3 }],
    releaseTitles: ['Тяжелый люкс [01x01-03 из 08]'],
    hasAuthoritativeEpisodes: true,
  });
  const complete = computeSeasonReleaseStatus({
    season: 1,
    episodes: Array.from({ length: 8 }, (_, i) => ({ episode: i + 1 })),
    releaseTitles: ['Балтийское море [01-08 из 08]'],
    hasAuthoritativeEpisodes: true,
  });

  const trRo = (ro: string) => ro;
  const trEn = (_ro: string, en: string) => en;
  const trRu = (_ro: string, _en: string, ru: string) => ru;

  assert.equal(formatSeasonReleaseProgressLabel(partial, trRo), 'Ieșite 3 din 8');
  assert.equal(formatSeasonReleaseProgressLabel(partial, trEn), '3 of 8 released');
  assert.equal(formatSeasonReleaseProgressLabel(partial, trRu), 'Вышло 3 из 8');
  assert.equal(formatSeasonCompactRatio(partial), '3/8');

  assert.equal(formatSeasonReleaseProgressLabel(complete, trRo), 'Ieșite 8 din 8');
  assert.equal(formatSeasonReleaseProgressLabel(complete, trEn), '8 of 8 released');
  assert.equal(formatSeasonReleaseProgressLabel(complete, trRu), 'Вышли 8 из 8');
  assert.equal(formatSeasonCompactRatio(complete), '8/8');
});

test('matchesSeriesSeasonReleaseTitle strictly excludes Season 6 NNMClub "(сезон 6, ...)" when Season 1 is requested', () => {
  const s6Nnm = 'Полярный (2026) WEBRip [H.264/1080p] (сезон 6, серии 1-16 из 16)';
  const s1Clean = 'Полярный / Серии: 1-14 из 14 + фильм о сериале (2019, WEBRip 1080p)';
  const s12Pack = 'Полярный / Полярный-17 [1-2 сезон] (2019-2021) WEBRip 720p';

  assert.equal(matchesSeriesSeasonReleaseTitle(s6Nnm, 1), false);
  assert.equal(matchesSeriesSeasonReleaseTitle(s6Nnm, 6), true);
  assert.equal(matchesSeriesSeasonReleaseTitle(s1Clean, 1), true);
  assert.equal(matchesSeriesSeasonReleaseTitle(s1Clean, 2), false);
  assert.equal(matchesSeriesSeasonReleaseTitle(s12Pack, 1), true);
  assert.equal(matchesSeriesSeasonReleaseTitle(s12Pack, 2), true);
  assert.equal(matchesSeriesSeasonReleaseTitle(s12Pack, 3), false);
});

test('compareSeriesTorrentsForPlayback ranks complete season packs [S04]/[S05]/[S03] above archived partial torrents with frozen stale seeders', () => {
  const s4Candidates = [
    {
      id: -893200724,
      releaseTitle: 'Полярный [04x01-02 из 17] (2024) WEBRip 1080p',
      quality: '1080p Full HD',
      seeders: 341,
    },
    {
      id: -1573842070,
      releaseTitle: 'Полярный [04x01-08 из 17] (2024) WEBRip 1080p',
      quality: '1080p Full HD',
      seeders: 294,
    },
    {
      id: -1559211415,
      releaseTitle: 'Полярный [04x01-12] (2024) HDTV 1080p от Files-x',
      quality: '1080p Full HD',
      seeders: 90,
    },
    {
      id: -8912819,
      releaseTitle: 'Полярный [S04] (2024) WEBRip 1080p',
      quality: '1080p Full HD',
      seeders: 85,
    },
  ];
  const sortedS4 = [...s4Candidates].sort(compareSeriesTorrentsForPlayback);
  assert.equal(sortedS4[0].id, -8912819, 'Complete [S04] pack must beat archived partial [04x01-02 из 17]');
  assert.equal(sortedS4[1].id, -1559211415, 'Larger 12-ep pack must beat 8-ep and 2-ep archived partials');
  assert.equal(sortedS4[sortedS4.length - 1].id, -893200724, 'Tiny 2-ep archived partial must rank last');

  // Verify completeness tiers explicitly
  assert.equal(getSeriesTorrentCompletenessScore('Полярный [S04] (2024) WEBRip 1080p').tier, 2);
  assert.equal(getSeriesTorrentCompletenessScore('Полярный [01-14 из 14] (2019) HDTV 1080p').tier, 2);
  assert.equal(getSeriesTorrentCompletenessScore('Полярный [04x01-08 из 17] (2024) WEBRip 1080p').tier, 1);
  assert.equal(getSeriesTorrentCompletenessScore('Полярный [04x01-02 из 17] (2024) WEBRip 1080p').tier, 0);
  assert.equal(getSeriesTorrentCompletenessScore('Полярный [05x01-02 из 12] (2025) HDTV 1080p').tier, 0);
  assert.equal(getSeriesTorrentCompletenessScore('Полярный [03x01-04 из 16] (2023) WEBRip 1080p').tier, 0);

  // Ongoing brand-new series where ONLY 3 of 8 episodes exist: higher episode count still beats older 1-ep release
  const ongoing = [
    { id: 1, releaseTitle: 'Тяжелый люкс [01x01 из 08] (2026) WEBRip 1080p', quality: '1080p Full HD', seeders: 200 },
    { id: 2, releaseTitle: 'Тяжелый люкс [01x01-03 из 08] (2026) WEBRip 1080p', quality: '1080p Full HD', seeders: 120 },
  ];
  assert.equal([...ongoing].sort(compareSeriesTorrentsForPlayback)[0].id, 2);

  // Dead complete pack (0 seeders) must NEVER beat active seeded partial release
  const deadComplete = [
    { id: 10, releaseTitle: 'Сериал [S01] (2024) WEBRip 1080p', quality: '1080p Full HD', seeders: 0 },
    { id: 11, releaseTitle: 'Сериал [01x01-06 из 08] (2024) WEBRip 1080p', quality: '1080p Full HD', seeders: 40 },
  ];
  assert.equal([...deadComplete].sort(compareSeriesTorrentsForPlayback)[0].id, 11);
});

test('resolveValidSeriesResumeTarget self-heals poisoned S4E1 on 1-season The Innocent back to S1E7 @ 623s', () => {
  const validBySeason = new Map([[1, [1, 2, 3, 4, 5, 6, 7, 8]]]);
  const healed = resolveValidSeriesResumeTarget({
    selectedSeason: 4,
    selectedEpisode: 1,
    validSeasons: [1],
    validEpisodesBySeason: validBySeason,
    episodeProgressMap: {
      S1E1: { currentTime: 2801, duration: 3064, updatedAt: 100, isWatched: true },
      S1E6: { currentTime: 3216, duration: 3455, updatedAt: 600, isWatched: true },
      S1E7: { currentTime: 623, duration: 3244, updatedAt: 700, isWatched: false },
      S4E1: { currentTime: 653, duration: 3244, updatedAt: 900, isWatched: false },
    },
  });
  assert.deepEqual(healed, { season: 1, episode: 7, startSec: 623 });

  // When S1E1..S1E6 are all watched and no unwatched entry exists, advances cleanly to S1E7 @ 0s
  const nextAfterWatched = resolveValidSeriesResumeTarget({
    selectedSeason: 4,
    selectedEpisode: 1,
    validSeasons: [1],
    validEpisodesBySeason: validBySeason,
    episodeProgressMap: {
      S1E6: { currentTime: 3216, duration: 3455, updatedAt: 600, isWatched: true },
    },
  });
  assert.deepEqual(nextAfterWatched, { season: 1, episode: 7, startSec: 0 });

  // Already-valid season & episode returns null (no-op)
  assert.equal(
    resolveValidSeriesResumeTarget({
      selectedSeason: 1,
      selectedEpisode: 7,
      validSeasons: [1],
      validEpisodesBySeason: validBySeason,
    }),
    null
  );
});
