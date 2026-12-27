import test from 'node:test';
import assert from 'node:assert/strict';
import tvProxyHandler, {
  resolveVkStreamWindowConfig,
  createBackpressuredSliceStream,
  createCombinedLiveTsStream,
  isAllowedProxyCaller,
  isBlockedUpstreamSlateUrl,
  pickLivePrewarmSegmentUrl,
} from '../netlify/functions/tv-proxy.mjs';
import tvSyncHandler from '../netlify/functions/tv-sync.mjs';
import { rewriteVodStreamUrlsForBridge } from '../src/utils/vodSeekHelpers.ts';

test('resolveVkStreamWindowConfig streams full file continuously on QNAP (zero LG webOS premature 206 EOF) and keeps 3.5MB/192KB cap on serverless Netlify', () => {
  const qnapMp4 = resolveVkStreamWindowConfig({
    isServerless: false,
    isTsSeg: false,
    hasRange: true,
    totalBytes: 2_123_090_942,
  });
  assert.equal(qnapMp4.maxWindow, 2_123_090_942);
  assert.equal(qnapMp4.sliceBytes, 256 * 1024);
  assert.equal(qnapMp4.maxConc, 12);
  assert.ok(qnapMp4.maxLookahead >= 12 && qnapMp4.maxLookahead <= 24);

  const netlifyMp4 = resolveVkStreamWindowConfig({
    isServerless: true,
    isTsSeg: false,
    hasRange: true,
    totalBytes: 2_123_090_942,
  });
  assert.equal(netlifyMp4.maxWindow, 3.5 * 1024 * 1024);
  assert.equal(netlifyMp4.sliceBytes, 196608);
  assert.equal(netlifyMp4.maxConc, 12);

  const tsSeg = resolveVkStreamWindowConfig({
    isServerless: false,
    isTsSeg: true,
    hasRange: false,
    totalBytes: 8 * 1024 * 1024,
  });
  assert.equal(tsSeg.maxWindow, 25 * 1024 * 1024);
});

test('createBackpressuredSliceStream supports lazy byte ranges for multi-GB files with constant bounded memory', async () => {
  const ac = new AbortController();
  const seenRanges = [];
  const stream = await createBackpressuredSliceStream({
    startByte: 0,
    endByte: 1000 * 1024 - 1, // 1000 KB total
    firstSliceBytes: 64 * 1024,
    sliceBytes: 256 * 1024,
    maxConc: 3,
    maxLookahead: 4,
    abortController: ac,
    fetchSlice: async (s, e) => {
      seenRanges.push([s, e]);
      return new Uint8Array(e - s + 1);
    },
  });

  const reader = stream.getReader();
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
  }
  assert.equal(total, 1000 * 1024);
  assert.deepEqual(seenRanges[0], [0, 64 * 1024 - 1]);
  assert.deepEqual(seenRanges[1], [64 * 1024, 320 * 1024 - 1]);
  assert.equal(seenRanges[seenRanges.length - 1][1], 1000 * 1024 - 1);
});

test('createBackpressuredSliceStream delivers ordered bytes and strictly respects lookahead backpressure', async () => {
  const slices = Array.from({ length: 24 }, (_, i) => [i * 10, i * 10 + 9]);
  let maxStartedIdx = -1;
  const startedIndices = [];
  const ac = new AbortController();

  const stream = await createBackpressuredSliceStream({
    slices,
    maxConc: 3,
    maxLookahead: 4,
    abortController: ac,
    fetchSlice: async (s, e) => {
      const idx = Math.floor(s / 10);
      startedIndices.push(idx);
      if (idx > maxStartedIdx) maxStartedIdx = idx;
      await new Promise((r) => setTimeout(r, 4));
      return new Uint8Array([idx, e - s + 1]);
    },
  });

  // Give workers a moment while consumer has NOT read past first chunk yet
  await new Promise((r) => setTimeout(r, 40));
  // With readIdx=1, maxLookahead=4, workers must NOT have fetched all 24 slices into RAM!
  assert.ok(
    maxStartedIdx < 12,
    `Expected backpressure to cap lookahead well below 24, got maxStartedIdx=${maxStartedIdx}`
  );

  // Now drain the full stream and verify exact sequential order of all 24 slices
  const reader = stream.getReader();
  const received = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received.push(value[0]);
  }
  assert.deepEqual(
    received,
    Array.from({ length: 24 }, (_, i) => i)
  );
});

test('createBackpressuredSliceStream aborts cleanly when consumer cancels mid-stream', async () => {
  const slices = Array.from({ length: 30 }, (_, i) => [i * 10, i * 10 + 9]);
  const ac = new AbortController();
  let fetchedCount = 0;

  const stream = await createBackpressuredSliceStream({
    slices,
    maxConc: 3,
    maxLookahead: 4,
    abortController: ac,
    fetchSlice: async (s) => {
      fetchedCount++;
      await new Promise((r) => setTimeout(r, 5));
      return new Uint8Array([Math.floor(s / 10)]);
    },
  });

  const reader = stream.getReader();
  const first = await reader.read();
  assert.equal(first.done, false);
  assert.equal(first.value[0], 0);
  await reader.cancel();
  assert.equal(ac.signal.aborted, true);
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(fetchedCount < 20, `Expected cancel to halt remaining fetches, got ${fetchedCount}`);
});

test('isAllowedProxyCaller blocks external hotlinkers and scraper bots on Netlify while preserving filmio.my no-referrer, QNAP tunnel, Smart TV, and LAN playback', async () => {
  // 1. Legitimate same-origin browser on filmio.my (with Referrer-Policy: no-referrer -> no Origin/Referer!)
  assert.equal(
    isAllowedProxyCaller(
      new Request('https://filmio.my/api/tv-proxy?url=https://example.com/a.m3u8', {
        headers: {
          host: 'filmio.my',
          'sec-fetch-site': 'same-origin',
          'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        },
      }),
      'filmio.my'
    ),
    true
  );

  // 2. Legitimate LG webOS / Apple AVPlayer / Safari video request (no Origin, no Referer, no Sec-Fetch-Site)
  assert.equal(
    isAllowedProxyCaller(
      new Request('https://filmio.my/api/tv-proxy?url=https://example.com/a.m3u8', {
        headers: {
          host: 'filmio.my',
          'user-agent': 'AppleCoreMedia/1.0.0.21E236 (iPhone; U; CPU OS 17_4 like Mac OS X)',
        },
      }),
      'filmio.my'
    ),
    true
  );

  // 3. Legitimate cross-origin filmio.my -> QNAP Cloudflare tunnel
  assert.equal(
    isAllowedProxyCaller(
      new Request('https://home-box.trycloudflare.com/api/tv-proxy?url=https://example.com/a.m3u8', {
        headers: {
          host: 'home-box.trycloudflare.com',
          origin: 'https://filmio.my',
          'sec-fetch-site': 'cross-site',
        },
      }),
      'home-box.trycloudflare.com'
    ),
    true
  );

  // 4. Legitimate remote.filmio.my, hifi.filmio.my, Netlify preview, LAN IP
  for (const okOrigin of [
    'https://remote.filmio.my',
    'https://hifi.filmio.my',
    'https://deploy-preview-1--radiotv-jk.netlify.app',
    'http://192.168.2.92:8769',
    'http://localhost:5173',
  ]) {
    assert.equal(
      isAllowedProxyCaller(
        new Request('https://filmio.my/api/tv-proxy?url=https://example.com/a.m3u8', {
          headers: { host: 'filmio.my', origin: okOrigin },
        }),
        'filmio.my'
      ),
      true,
      `Expected ${okOrigin} to be allowed`
    );
  }

  // 5. Foreign website hotlinking via Origin -> BLOCKED (403)
  const foreignOriginReq = new Request('https://filmio.my/api/tv-proxy?url=https://example.com/a.m3u8', {
    headers: { host: 'filmio.my', origin: 'https://evil-scraper.example' },
  });
  assert.equal(isAllowedProxyCaller(foreignOriginReq, 'filmio.my'), false);
  const foreignRes = await tvProxyHandler(foreignOriginReq);
  assert.equal(foreignRes.status, 403);

  // 6. Foreign website hotlinking via Referer -> BLOCKED
  assert.equal(
    isAllowedProxyCaller(
      new Request('https://filmio.my/api/tv-proxy?url=https://example.com/a.m3u8', {
        headers: { host: 'filmio.my', referer: 'https://pirate-site.ru/watch' },
      }),
      'filmio.my'
    ),
    false
  );

  // 7. Foreign website hotlinking with no-referrer + Sec-Fetch-Site: cross-site -> BLOCKED
  assert.equal(
    isAllowedProxyCaller(
      new Request('https://filmio.my/api/tv-proxy?url=https://example.com/a.m3u8', {
        headers: { host: 'filmio.my', 'sec-fetch-site': 'cross-site' },
      }),
      'filmio.my'
    ),
    false
  );

  // 8. Non-browser CLI/scraper bot on public Netlify -> BLOCKED, but local QNAP curl -> ALLOWED
  assert.equal(
    isAllowedProxyCaller(
      new Request('https://filmio.my/api/tv-proxy?url=https://example.com/a.m3u8', {
        headers: { host: 'filmio.my', 'user-agent': 'curl/8.4.0' },
      }),
      'filmio.my'
    ),
    false
  );
  assert.equal(
    isAllowedProxyCaller(
      new Request('http://192.168.2.92:8769/api/tv-proxy?url=https://example.com/a.m3u8', {
        headers: { host: '192.168.2.92:8769', 'user-agent': 'curl/8.4.0' },
      }),
      '192.168.2.92:8769'
    ),
    true
  );
});

test('POST /api/tv-progress?ack=1 returns 11-byte slim ack while still persisting progress, preserving full JSON when ack is omitted', async () => {
  const prof = 'test_slim_ack_v94';
  const entry = {
    item: { id: 'tt9990001', name: 'Test Slim', type: 'movie' },
    currentTime: 321,
    duration: 5400,
    updatedAt: Date.now(),
  };

  const slimRes = await tvSyncHandler(
    new Request(`https://filmio.my/api/tv-progress?profileId=${prof}&ack=1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tt9990001: entry }),
    })
  );
  assert.equal(slimRes.status, 200);
  const slimText = await slimRes.text();
  assert.equal(slimText, '{"ok":true}');

  // Verify persistence via GET
  const getRes = await tvSyncHandler(
    new Request(`https://filmio.my/api/tv-progress?profileId=${prof}`)
  );
  const saved = await getRes.json();
  assert.equal(saved?.tt9990001?.currentTime, 321);

  // Verify backwards-compatibility without ack=1
  const fullRes = await tvSyncHandler(
    new Request(`https://filmio.my/api/tv-progress?profileId=${prof}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tt9990001: { ...entry, currentTime: 330, updatedAt: Date.now() + 1000 } }),
    })
  );
  const fullJson = await fullRes.json();
  assert.equal(fullJson?.tt9990001?.currentTime, 330);
});

test('rewriteVodStreamUrlsForBridge routes relative /api/tv-proxy video URLs to QNAP bridge while preserving Netlify fallbackHlsUrl and leaving direct external CDNs intact', () => {
  const rewritten = rewriteVodStreamUrlsForBridge(
    {
      ok: true,
      type: 'series',
      hlsUrl: '/api/tv-proxy?url=http%3A%2F%2Fcdn.example%2Fmaster.m3u8',
      proxyHlsUrl: '/api/tv-proxy?url=http%3A%2F%2Fcdn.example%2Fmaster.m3u8',
      backupHlsUrls: [
        '/api/tv-proxy?url=http%3A%2F%2Fbackup.example%2Findex.m3u8',
        'https://direct-cdn.example/video.m3u8',
      ],
      vkQualities: [
        { id: '1080', height: 1080, label: '1080p', url: '/api/tv-proxy?url=http%3A%2F%2Fvk.example%2F1080.m3u8' },
      ],
    },
    'https://qnap-home.trycloudflare.com/'
  );

  assert.equal(
    rewritten.hlsUrl,
    'https://qnap-home.trycloudflare.com/api/tv-proxy?url=http%3A%2F%2Fcdn.example%2Fmaster.m3u8'
  );
  assert.equal(
    rewritten.proxyHlsUrl,
    'https://qnap-home.trycloudflare.com/api/tv-proxy?url=http%3A%2F%2Fcdn.example%2Fmaster.m3u8'
  );
  // Automatic Netlify fallback preserved for Varianta B resilience!
  assert.equal(
    rewritten.fallbackHlsUrl,
    '/api/tv-proxy?url=http%3A%2F%2Fcdn.example%2Fmaster.m3u8'
  );
  assert.deepEqual(rewritten.backupHlsUrls, [
    'https://qnap-home.trycloudflare.com/api/tv-proxy?url=http%3A%2F%2Fbackup.example%2Findex.m3u8',
    'https://direct-cdn.example/video.m3u8',
  ]);
  assert.equal(
    rewritten.vkQualities?.[0]?.url,
    'https://qnap-home.trycloudflare.com/api/tv-proxy?url=http%3A%2F%2Fvk.example%2F1080.m3u8'
  );
});

test('isBlockedUpstreamSlateUrl rejects cinerama.uz/blocked and antenaplay nosignal promo loops while allowing paid iEdem streams', () => {
  assert.equal(isBlockedUpstreamSlateUrl('https://stream8.cinerama.uz/blocked/index.m3u8'), true);
  assert.equal(isBlockedUpstreamSlateUrl('https://live.example.uz/blocked/index.m3u8'), true);
  assert.equal(isBlockedUpstreamSlateUrl('https://nosignal1.antenaplay.ro/hls/live.m3u8'), true);
  assert.equal(
    isBlockedUpstreamSlateUrl('http://f88e89c9.rossteleccom.net/iptv/5FSQ7FGUKA3FRZ/204/index.m3u8'),
    false
  );
});

test('pickLivePrewarmSegmentUrl selects segs[len-2] (matching liveSyncDurationCount=1.5) for live playlists and skips VOD/master manifests', () => {
  const liveM3u8 = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-TARGETDURATION:10',
    '#EXTINF:10.0,',
    '1001.ts?sig=a',
    '#EXTINF:10.0,',
    '1002.ts?sig=b',
    '#EXTINF:10.0,',
    '1003.ts?sig=c',
    '#EXTINF:10.0,',
    '1004.ts?sig=d',
  ].join('\n');
  assert.equal(
    pickLivePrewarmSegmentUrl(liveM3u8, 'http://93.113.203.226/iptv/TOK/204/index.m3u8'),
    'http://93.113.203.226/iptv/TOK/204/1003.ts?sig=c'
  );

  // VOD / Archive playlists (#EXT-X-ENDLIST) MUST NOT be pre-warmed
  assert.equal(
    pickLivePrewarmSegmentUrl(`${liveM3u8}\n#EXT-X-ENDLIST`, 'http://93.113.203.226/iptv/TOK/204/index.m3u8'),
    null
  );

  // Master variant manifests (#EXT-X-STREAM-INF) MUST NOT be pre-warmed
  const masterM3u8 = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=5000000\n1080p.m3u8';
  assert.equal(
    pickLivePrewarmSegmentUrl(masterM3u8, 'http://example.com/master.m3u8'),
    null
  );
});

test('isAllowedProxyCaller allows Safari/iOS no-referrer <video> cross-site requests to QNAP Cloudflare tunnel while keeping Netlify hotlink block', () => {
  // filmio.my sets Referrer-Policy: no-referrer, so Safari/iOS native <video src="https://...trycloudflare.com/api/tv-proxy?...">
  // sends Sec-Fetch-Site: cross-site with NO Origin and NO Referer.
  assert.equal(
    isAllowedProxyCaller(
      new Request(
        'https://tongue-william-spare-which.trycloudflare.com/api/tv-proxy?url=http://example.com/live.m3u8',
        {
          headers: {
            host: 'tongue-william-spare-which.trycloudflare.com',
            'sec-fetch-site': 'cross-site',
            'sec-fetch-dest': 'video',
            'user-agent':
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3.1 Safari/605.1.15',
          },
        }
      ),
      'tongue-william-spare-which.trycloudflare.com'
    ),
    true
  );

  // Explicit foreign Origin or Referer MUST still be blocked even on QNAP tunnel
  assert.equal(
    isAllowedProxyCaller(
      new Request(
        'https://tongue-william-spare-which.trycloudflare.com/api/tv-proxy?url=http://example.com/live.m3u8',
        {
          headers: {
            host: 'tongue-william-spare-which.trycloudflare.com',
            origin: 'https://evil-hotlinker.example',
            'sec-fetch-site': 'cross-site',
          },
        }
      ),
      'tongue-william-spare-which.trycloudflare.com'
    ),
    false
  );

  // Public Netlify host MUST still block cross-site no-referrer hotlinking
  assert.equal(
    isAllowedProxyCaller(
      new Request('https://filmio.my/api/tv-proxy?url=http://example.com/live.m3u8', {
        headers: {
          host: 'filmio.my',
          'sec-fetch-site': 'cross-site',
          'sec-fetch-dest': 'video',
        },
      }),
      'filmio.my'
    ),
    false
  );
});

test('createCombinedLiveTsStream streams firstChunk + restStream in order and cancels mid-stream without ReadableStream locked rejection', async () => {
  const ac = new AbortController();
  const restChunks = [new Uint8Array([4, 5]), new Uint8Array([6, 7, 8])];
  let idx = 0;
  const restStream = new ReadableStream({
    pull(ctrl) {
      if (idx < restChunks.length) {
        ctrl.enqueue(restChunks[idx++]);
      } else {
        ctrl.close();
      }
    },
  });
  const combined = createCombinedLiveTsStream(
    new Uint8Array([1, 2, 3]),
    restStream,
    ac
  );
  const reader = combined.getReader();
  const out = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out.push(...value);
  }
  assert.deepEqual(out, [1, 2, 3, 4, 5, 6, 7, 8]);

  // Now test abort/cancel mid-stream while restStream reader is actively locked
  const ac2 = new AbortController();
  let unhandled = null;
  const onUnhandled = (err) => {
    unhandled = err;
  };
  process.once('unhandledRejection', onUnhandled);
  try {
    let emitted = 0;
    const slowRest = new ReadableStream({
      async pull(ctrl) {
        emitted += 1;
        await new Promise((r) => setTimeout(r, 15));
        if (!ac2.signal.aborted) {
          ctrl.enqueue(new Uint8Array([emitted]));
        }
      },
    });
    const stream2 = createCombinedLiveTsStream(
      new Uint8Array([0x47, 0x40]),
      slowRest,
      ac2
    );
    const r2 = stream2.getReader();
    const first = await r2.read();
    assert.deepEqual(Array.from(first.value), [0x47, 0x40]);
    const second = await r2.read();
    assert.deepEqual(Array.from(second.value), [1]);
    await r2.cancel('channel switched');
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(ac2.signal.aborted, true);
    assert.equal(unhandled, null, `Unexpected unhandled rejection: ${unhandled}`);
  } finally {
    process.removeListener('unhandledRejection', onUnhandled);
  }
});
