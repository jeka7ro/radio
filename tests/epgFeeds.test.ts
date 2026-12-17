import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {
  getEpgFeedUrlsForCountry,
  mergeEpgFeedResults,
  parseXmltvStreamChunks,
  parseXmltvTimestampFast,
} from '../netlify/functions/_epgUtils.mjs';

test('getEpgFeedUrlsForCountry includes epg.one/ru.xml.gz primary + iptvx.one backup for RU', () => {
  const ruFeeds = getEpgFeedUrlsForCountry('RU');
  assert.ok(ruFeeds.includes('https://epg.one/ru.xml.gz'), `Expected epg.one/ru.xml.gz in ${ruFeeds}`);
  assert.ok(ruFeeds.includes('https://iptvx.one/epg/epg_lite.xml.gz'), `Expected iptvx.one backup in ${ruFeeds}`);
  assert.equal(ruFeeds[0], 'https://epg.one/ru.xml.gz');
});

test('mergeEpgFeedResults upgrades empty keyMap entries to channels with live programmes and never overwrites populated channels with empty ones', () => {
  const expiredFeed = {
    channels: {
      pervy: { icon: 'old.png', programmes: [] },
      rossia1: { icon: 'old-r1.png', programmes: [] },
      shared_id: { icon: '', programmes: [] },
    },
    keyMap: {
      'первыйканал': 'pervy',
      'россия1': 'rossia1',
    },
  };
  const freshFeed = {
    channels: {
      '146': {
        icon: 'new.png',
        programmes: [
          { t: 'Жить здорово!', s: 1797232500000, e: 1797235200000 },
          { t: 'Время покажет', s: 1797235200000, e: 1797238800000 },
        ],
      },
      '711': {
        icon: 'new-r1.png',
        programmes: [{ t: 'Вести', s: 1797235200000, e: 1797237000000 }],
      },
      shared_id: {
        icon: 'shared.png',
        programmes: [{ t: 'Live Show', s: 1797232500000, e: 1797236000000 }],
      },
    },
    keyMap: {
      'первыйканал': '146',
      'россия1': '711',
    },
  };

  // Even when expired feed comes first, merged keyMap MUST resolve to populated fresh channels!
  const merged = mergeEpgFeedResults([expiredFeed, freshFeed]);
  assert.equal(merged.keyMap['первыйканал'], '146');
  assert.equal(merged.keyMap['россия1'], '711');
  assert.equal(merged.channels['146'].programmes.length, 2);
  assert.equal(merged.channels['shared_id'].programmes.length, 1);

  // Even when empty feed comes second, it MUST NOT wipe populated channel from first feed!
  const mergedReverse = mergeEpgFeedResults([freshFeed, expiredFeed]);
  assert.equal(mergedReverse.keyMap['первыйканал'], '146');
  assert.equal(mergedReverse.channels['shared_id'].programmes.length, 1);
});

test('parseXmltvStreamChunks handles chunked gzip XMLTV, duplicate channel IDs, and prefers populated channel over empty duplicate display-name', async () => {
  const nowMs = Date.parse('2026-12-14T07:45:00Z');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<tv>
  <channel id="3016">
    <display-name>Пятница!</display-name>
  </channel>
  <channel id="1003">
    <display-name>Пятница!</display-name>
    <icon src="https://img.example/pyatnitsa.png" />
  </channel>
  <channel id="1003">
    <display-name>Пятница! HD</display-name>
  </channel>
  <channel id="146">
    <display-name>Первый канал</display-name>
    <display-name>Первый канал HD</display-name>
  </channel>
  <programme start="20261214101500 +0300" stop="20261214110000 +0300" channel="146">
    <title>Жить здорово!</title>
  </programme>
  <programme start="20261214110000 +0300" stop="20261214120000 +0300" channel="146">
    <title>Время покажет</title>
  </programme>
  <programme start="20261214102000 +0300" stop="20261214114000 +0300" channel="1003">
    <title>Домохозяйки против шефов</title>
  </programme>
  <programme start="20261214114000 +0300" stop="20261214132000 +0300" channel="1003">
    <title>Битва шефов</title>
  </programme>
</tv>`;

  // Split into tiny 47-byte chunks across UTF-8 & tag boundaries to stress streaming parser
  const gzBuf = zlib.gzipSync(Buffer.from(xml, 'utf8'));
  async function* chunkedStream() {
    for (let i = 0; i < gzBuf.length; i += 47) {
      yield gzBuf.subarray(i, i + 47);
    }
  }

  const parsed = await parseXmltvStreamChunks(chunkedStream(), { isGzip: true, now: nowMs });
  // Must pick cid=1003 (2 live progs) over cid=3016 (0 progs) even though 3016 came first!
  assert.equal(parsed.keyMap['пятница'], '1003');
  assert.equal(parsed.channels['1003'].icon, 'https://img.example/pyatnitsa.png');
  assert.equal(parsed.channels['1003'].programmes.length, 2);
  assert.equal(parsed.channels['1003'].programmes[0].t, 'Домохозяйки против шефов');
  assert.equal(parsed.channels['1003'].programmes[1].t, 'Битва шефов');

  assert.equal(parsed.keyMap['первыйканал'], '146');
  assert.equal(parsed.channels['146'].programmes.length, 2);
  assert.equal(parsed.channels['146'].programmes[0].t, 'Жить здорово!');
  assert.equal(parsed.channels['146'].programmes[1].t, 'Время покажет');
  // 0-programme dead channel 3016 MUST be pruned from live payload to keep JSON small & fast
  assert.equal(parsed.channels['3016'], undefined);
});

test('parseXmltvTimestampFast matches Date.parse across UTC, +0300, -0500 and rejects malformed input', () => {
  assert.equal(
    parseXmltvTimestampFast('20261215101500 +0300'),
    Date.parse('2026-12-15T10:15:00+03:00')
  );
  assert.equal(
    parseXmltvTimestampFast('20261215071500'),
    Date.parse('2026-12-15T07:15:00Z')
  );
  assert.equal(
    parseXmltvTimestampFast('20261215021500 -0500'),
    Date.parse('2026-12-15T02:15:00-05:00')
  );
  assert.equal(parseXmltvTimestampFast('bad'), 0);
  assert.equal(parseXmltvTimestampFast(''), 0);
});
