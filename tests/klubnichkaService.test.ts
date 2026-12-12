import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KLUBNICHKA_CACHE_TTL_MS,
  KLUBNICHKA_CATEGORIES,
  buildEpornerCatalogUrl,
  buildXVideosCatalogUrls,
  buildXnxxCatalogUrls,
  cleanKlubnichkaTitle,
  isBroadKlubQuery,
  isKlubCacheFresh,
} from '../src/services/klubnichkaService.ts';

test('Klubnichka lands on fresh daily content first and uses non-starving category queries', () => {
  assert.equal(KLUBNICHKA_CATEGORIES[0].id, 'latest_hd');
  assert.equal(KLUBNICHKA_CATEGORIES[0].defaultOrder, 'latest');
  assert.equal(KLUBNICHKA_CATEGORIES[0].defaultQuery, 'all');

  for (const cat of KLUBNICHKA_CATEGORIES) {
    assert.ok(
      !cat.defaultQuery.includes('4k 1080p'),
      `Category ${cat.id} must not use broken AND query "4k 1080p"`
    );
    const wordCount = cat.defaultQuery.trim() ? cat.defaultQuery.trim().split(/\s+/).length : 0;
    assert.ok(
      wordCount <= 2,
      `Category ${cat.id} query "${cat.defaultQuery}" should stay <= 2 words so providers return fresh daily uploads`
    );
  }
});

test('buildEpornerCatalogUrl routes broad queries to query=all with exact order and page', () => {
  assert.equal(isBroadKlubQuery('all'), true);
  assert.equal(isBroadKlubQuery(''), true);
  assert.equal(isBroadKlubQuery('russian'), false);

  const latestUrl = buildEpornerCatalogUrl('all', 'latest', 1, 36);
  assert.match(latestUrl, /query=all&/);
  assert.match(latestUrl, /order=latest&/);
  assert.match(latestUrl, /page=1&/);

  const page3Url = buildEpornerCatalogUrl('4k', 'top-weekly', 3, 48);
  assert.match(page3Url, /query=4k&/);
  assert.match(page3Url, /order=top-weekly&/);
  assert.match(page3Url, /page=3&/);
});

test('buildXVideosCatalogUrls uses 1-based /new/{page} for broad latest and date-scoped recency filters', () => {
  const freshP1 = buildXVideosCatalogUrls('all', 'latest', 1);
  assert.equal(freshP1[0], 'https://www.xvideos.com/new/1');
  assert.ok(!freshP1[0].includes('/new/0'), 'XVideos /new/0 returns 404');

  const freshP3 = buildXVideosCatalogUrls('all', 'latest', 3);
  assert.equal(freshP3[0], 'https://www.xvideos.com/new/3');

  const ruLatest = buildXVideosCatalogUrls('russian', 'latest', 1);
  assert.match(ruLatest[0], /k=russian&sort=uploaddate&datef=week&quality=hd/);
  assert.match(ruLatest[1], /k=russian&sort=uploaddate&quality=hd/);

  const topWeekly = buildXVideosCatalogUrls('4k', 'top-weekly', 2);
  assert.match(topWeekly[0], /k=4k&sort=rating&datef=month&quality=hd&p=1/);
});

test('buildXnxxCatalogUrls honors sort modes with todays-selection, date, and week feeds', () => {
  const freshP1 = buildXnxxCatalogUrls('all', 'latest', 1);
  assert.equal(freshP1[0], 'https://www.xnxx.com/todays-selection');

  const freshP2 = buildXnxxCatalogUrls('all', 'latest', 2);
  assert.equal(freshP2[0], 'https://www.xnxx.com/todays-selection/1');

  const specificLatest = buildXnxxCatalogUrls('russian', 'latest', 1);
  assert.equal(specificLatest[0], 'https://www.xnxx.com/search/date/hd-only/russian');

  const specificWeekly = buildXnxxCatalogUrls('4k', 'top-weekly', 2);
  assert.equal(specificWeekly[0], 'https://www.xnxx.com/search/week/hd-only/4k/1');
});

test('cleanKlubnichkaTitle decodes HTML named & numeric entities cleanly and cache expires after TTL', () => {
  assert.equal(
    cleanKlubnichkaTitle('She&rsquo;s 4K &ndash; Meu C&uacute; &#039;26&#x21;'),
    "She's 4K – Meu Cú '26!"
  );

  const now = 1_700_000_000_000;
  assert.equal(isKlubCacheFresh(0, now), false);
  assert.equal(isKlubCacheFresh(now - KLUBNICHKA_CACHE_TTL_MS + 1000, now), true);
  assert.equal(isKlubCacheFresh(now - KLUBNICHKA_CACHE_TTL_MS - 1000, now), false);
});
