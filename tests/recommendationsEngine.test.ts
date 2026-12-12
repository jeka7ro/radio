import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeForeignRecommendationItems,
  normalizeRussianRecommendationItems,
  mergeRecommendationLists,
  rankRecommendations,
} from '../src/utils/recommendationsEngine.ts';

test('normalizeForeignRecommendationItems keeps only rated international titles and excludes unrated, adult, and Russian entries', () => {
  const out = normalizeForeignRecommendationItems(
    [
      {
        id: 'tt33764258',
        name: 'The Odyssey',
        releaseInfo: '2026',
        imdbRating: '8.4',
        genres: ['Action', 'Adventure'],
        poster: 'https://example.com/odyssey.jpg',
      },
      {
        id: 'tt36413910',
        name: 'The Mosquito Bowl',
        releaseInfo: '2026',
        imdbRating: '',
        poster: 'https://example.com/unrated.jpg',
      },
      {
        id: 'tt9990001',
        name: 'Холоп 2',
        releaseInfo: '2023',
        imdbRating: '7.2',
        country: 'Russia',
        poster: 'https://example.com/ru.jpg',
      },
      {
        id: 'tt9990002',
        name: 'Erotic Film',
        releaseInfo: '2024',
        imdbRating: '7.0',
        genres: ['Erotic', 'Drama'],
        poster: 'https://example.com/adult.jpg',
      },
      {
        id: 'tt22084616',
        name: 'Spider-Man: Brand New Day',
        releaseInfo: '2026',
        imdbRating: '8.0',
        genres: ['Action'],
        poster: 'https://example.com/spidey.jpg',
      },
    ],
    'movie'
  );

  assert.deepEqual(
    out.map((x) => ({ id: x.id, imdbScore: x.imdbScore, origin: x.origin })),
    [
      { id: 'tt33764258', imdbScore: 8.4, origin: 'foreign' },
      { id: 'tt22084616', imdbScore: 8.0, origin: 'foreign' },
    ]
  );
});

test('normalizeRussianRecommendationItems preserves both IMDb and Kinopoisk scores and separates Russian from foreign items', () => {
  const out = normalizeRussianRecommendationItems(
    [
      {
        kinopoiskId: 1100777,
        imdbId: 'tt9011124',
        nameRu: 'Триггер',
        year: 2018,
        ratingImdb: 7.4,
        ratingKinopoisk: 8.5,
        posterUrlPreview: 'https://example.com/trigger.jpg',
        countries: [{ country: 'Россия' }],
        genres: [{ genre: 'драма' }],
      },
      {
        kinopoiskId: 5000111,
        imdbId: null,
        nameRu: 'Мажор в Сочи',
        year: 2022,
        ratingImdb: null,
        ratingKinopoisk: 7.2,
        posterUrlPreview: 'https://example.com/major.jpg',
        countries: [{ country: 'Россия' }],
        genres: [{ genre: 'комедия' }],
      },
      {
        kinopoiskId: 9999999,
        imdbId: 'tt15239678',
        nameRu: 'Дюна: Часть вторая',
        year: 2024,
        ratingImdb: 8.5,
        ratingKinopoisk: 8.2,
        posterUrlPreview: 'https://example.com/dune.jpg',
        countries: [{ country: 'США' }],
        genres: [{ genre: 'фантастика' }],
      },
    ],
    'series'
  );

  assert.equal(out.length, 2);
  assert.equal(out[0].id, 'tt9011124');
  assert.equal(out[0].kpId, '1100777');
  assert.equal(out[0].imdbScore, 7.4);
  assert.equal(out[0].kpScore, 8.5);
  assert.equal(out[1].id, 'kp_5000111');
  assert.equal(out[1].imdbScore, 0);
  assert.equal(out[1].kpScore, 7.2);
});

test('rankRecommendations supports popular, top_rated, recent, and hideWatched filtering cleanly', () => {
  const listA = normalizeForeignRecommendationItems(
    [
      { id: 'tt1', name: 'Popular Hit 2025', releaseInfo: '2025', imdbRating: '7.1', poster: 'https://p/1.jpg' },
      { id: 'tt2', name: 'Classic Masterpiece', releaseInfo: '1994', imdbRating: '9.3', poster: 'https://p/2.jpg' },
      { id: 'tt3', name: 'Fresh Gem 2026', releaseInfo: '2026', imdbRating: '8.8', poster: 'https://p/3.jpg' },
    ],
    'movie'
  );
  const merged = mergeRecommendationLists([listA, listA]);
  assert.equal(merged.length, 3, 'mergeRecommendationLists must deduplicate identical items');

  const popular = rankRecommendations(merged, 'popular', { currentYear: 2026 });
  assert.deepEqual(popular.map((x) => x.id), ['tt1', 'tt2', 'tt3']);

  const topRated = rankRecommendations(merged, 'top_rated', { currentYear: 2026 });
  assert.deepEqual(topRated.map((x) => x.id), ['tt2', 'tt3', 'tt1']);

  const unwatchedTop = rankRecommendations(merged, 'top_rated', {
    currentYear: 2026,
    hideWatched: true,
    isWatched: (item) => item.id === 'tt2',
  });
  assert.deepEqual(unwatchedTop.map((x) => x.id), ['tt3', 'tt1']);

  const recent = rankRecommendations(merged, 'recent', { currentYear: 2026 });
  assert.deepEqual(recent.map((x) => x.id), ['tt3', 'tt1']);
});
