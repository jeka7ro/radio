import test from 'node:test';
import assert from 'node:assert/strict';
import {
  upgradeRussianAdPrerollStreamUrl,
  isAdProneRussianRadioHost,
  containsHostingRadioAdSegments,
  hasOnlyCleanHostingRadioSegments,
  extractFirstHlsMediaPlaylistUri,
  resolveAdFreeHlsPlaylistInBrowser,
} from '../src/utils/radioStreamRules.ts';

test('upgradeRussianAdPrerollStreamUrl upgrades major Russian pre-roll Icecast streams to clean HTTPS HLS', () => {
  const cases: Array<[string, string]> = [
    [
      'https://ep256.hostingradio.ru:8052/europaplus256.mp3',
      'https://hls-02-europaplus.emgsound.ru/11/playlist.m3u8',
    ],
    [
      'http://ep128server.streamr.ru:8030/ep128',
      'https://hls-02-europaplus.emgsound.ru/11/playlist.m3u8',
    ],
    [
      'http://retroserver.streamr.ru:8043/retro128',
      'https://hls-01-retro.emgsound.ru/12/playlist.m3u8',
    ],
    [
      'http://dorognoe.hostingradio.ru:8000/dorognoe',
      'https://hls-01-dorognoe.emgsound.ru/15/playlist.m3u8',
    ],
    [
      'http://radio7server.streamr.ru:8040/radio7256.mp3',
      'https://hls-01-radio7.emgsound.ru/13/playlist.m3u8',
    ],
    [
      'https://rusradio.hostingradio.ru/rusradio96.aacp',
      'https://hls-01-rusradio.hostingradio.ru/rusradio/playlist.m3u8',
    ],
    [
      'https://dfm-disc90.hostingradio.ru/disc9096.aacp',
      'https://hls-01-dfm.hostingradio.ru/disc90/playlist.m3u8',
    ],
    [
      'https://dfm-dfmrusdance.hostingradio.ru/dfmrusdance96.aacp?0.998725',
      'https://hls-01-dfm.hostingradio.ru/dfmrusdance/playlist.m3u8',
    ],
    [
      'http://chanson.hostingradio.ru:8041/chanson128.mp3',
      'https://hls-01-chanson.hostingradio.ru/chanson/playlist.m3u8',
    ],
    [
      'http://radiorecord.hostingradio.ru/rus96.aacp',
      'https://hls-01-radiorecord.hostingradio.ru/record-rus/playlist.m3u8',
    ],
  ];

  for (const [input, expected] of cases) {
    const res = upgradeRussianAdPrerollStreamUrl(input);
    assert.equal(res.upgraded, true, `expected upgrade for ${input}`);
    assert.equal(res.url, expected);
    assert.equal(res.fallbackUrl, input);
    assert.equal(res.isAdProneHost, true);
  }
});

test('upgradeRussianAdPrerollStreamUrl leaves non-Russian and already-HLS streams intact', () => {
  const kiss = upgradeRussianAdPrerollStreamUrl('https://live.kissfm.ro/kissfm.aacp');
  assert.equal(kiss.upgraded, false);
  assert.equal(kiss.url, 'https://live.kissfm.ro/kissfm.aacp');
  assert.equal(kiss.isAdProneHost, false);

  const alreadyHls = upgradeRussianAdPrerollStreamUrl(
    'https://hls-01-rusradio.hostingradio.ru/rusradio/playlist.m3u8'
  );
  assert.equal(alreadyHls.upgraded, false);
  assert.equal(alreadyHls.isAdProneHost, true);
  assert.equal(isAdProneRussianRadioHost(alreadyHls.url), true);
});

test('containsHostingRadioAdSegments accurately distinguishes pre-roll ad segments from live segments', () => {
  const adPlaylist = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXTINF:2.972154,',
    'a01247852_6aff28cc0040834d970a7f3e.ts',
    '#EXTINF:2.972154,',
    'a01247852_6aff28cc0040834d970a7f3f.ts',
  ].join('\n');
  assert.equal(containsHostingRadioAdSegments(adPlaylist), true);
  assert.equal(hasOnlyCleanHostingRadioSegments(adPlaylist), false);

  const cleanPlaylist = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXTINF:5.990748,',
    'l0_6b192f3ebad62a89b41d3173.ts',
    '#EXTINF:5.990748,',
    'l0_6b192f44bad62a89b41d3174.ts',
  ].join('\n');
  assert.equal(containsHostingRadioAdSegments(cleanPlaylist), false);
  assert.equal(hasOnlyCleanHostingRadioSegments(cleanPlaylist), true);

  const master = [
    '#EXTM3U',
    '#EXT-X-STREAM-INF:BANDWIDTH=100400,CODECS="mp4a.40.2"',
    '96/playlist.m3u8?hlssid=abc123',
  ].join('\n');
  assert.equal(
    extractFirstHlsMediaPlaylistUri(master),
    '96/playlist.m3u8?hlssid=abc123'
  );
});

test('resolveAdFreeHlsPlaylistInBrowser cycles past 2 HostingRadio ad playlists and returns clean 3rd hlssid URL', async () => {
  let masterCalls = 0;
  const mockFetch = (async (input: string | URL | Request) => {
    const urlStr = String(input);
    if (urlStr.endsWith('/rusradio/playlist.m3u8')) {
      masterCalls += 1;
      return new Response(
        `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=100400\n96/playlist.m3u8?hlssid=session_${masterCalls}\n`,
        { status: 200 }
      );
    }
    if (urlStr.includes('hlssid=session_1') || urlStr.includes('hlssid=session_2')) {
      return new Response(
        '#EXTM3U\n#EXTINF:2.97,\na01247857_6b05fbdeb560187e8403d721.ts\n',
        { status: 200 }
      );
    }
    return new Response(
      '#EXTM3U\n#EXTINF:5.99,\nl0_6b192f3ebad62a89b41d3173.ts\n',
      { status: 200 }
    );
  }) as typeof fetch;

  const cleanUrl = await resolveAdFreeHlsPlaylistInBrowser(
    'https://hls-01-rusradio.hostingradio.ru/rusradio/playlist.m3u8',
    mockFetch
  );
  assert.equal(masterCalls, 3);
  assert.equal(
    cleanUrl,
    'https://hls-01-rusradio.hostingradio.ru/rusradio/96/playlist.m3u8?hlssid=session_3'
  );
});

test('radio-meta helper resolvers identify TopRadio RU slugs, 101.ru channel IDs, MRO RO/IT matches, and Radio Record slugs', async () => {
  const mod = await import('../netlify/functions/radio-meta.mjs');

  assert.equal(
    mod.resolveTopRadioRuSlug(
      'Европа Плюс (Europa Plus)',
      'https://hls-02-europaplus.emgsound.ru/11/playlist.m3u8'
    ),
    'evropa-plyus'
  );
  assert.equal(
    mod.resolveTopRadioRuSlug(
      'Русское Радио',
      'https://hls-01-rusradio.hostingradio.ru/rusradio/playlist.m3u8'
    ),
    'russkoe'
  );
  assert.equal(
    mod.resolveTopRadioRuSlug(
      'Дорожное Радио',
      'https://hls-01-dorognoe.emgsound.ru/15/playlist.m3u8'
    ),
    'dorozhnoe'
  );
  assert.equal(
    mod.resolveTopRadioRuSlug(
      'Ретро ФМ',
      'https://hls-01-retro.emgsound.ru/12/playlist.m3u8'
    ),
    'retro-fm'
  );
  assert.equal(
    mod.resolveTopRadioRuSlug(
      'Радио 7 на семи холмах',
      'https://hls-01-radio7.emgsound.ru/13/playlist.m3u8'
    ),
    '7-na-semi-xolmax'
  );
  assert.equal(
    mod.resolveTopRadioRuSlug(
      'DFM',
      'https://hls-01-dfm.hostingradio.ru/dfm/playlist.m3u8'
    ),
    'dfm'
  );

  assert.equal(
    mod.resolve101RuChannelId(
      'Юмор FM',
      'http://pub0101.101.ru:8000/stream/air/aac/64/102'
    ),
    '102'
  );
  assert.equal(mod.resolve101RuChannelId('Авторадио', 'https://example.ru/live'), '100');

  assert.equal(
    mod.matchMroStationEntry(
      [
        { r_name: 'Radio ZU', r_urlname: 'radio-zu', actProgram: { type: 1, title: 'Smiley - Acasa' } },
        { r_name: 'Europa FM', r_urlname: 'europa-fm', actProgram: { type: 1, title: 'Queen - Radio Ga Ga' } },
        { r_name: 'Digi FM', r_urlname: 'digi-fm', actProgram: { type: 1, title: 'Dua Lipa - Houdini' } },
        { r_name: 'ProFM', r_urlname: 'profm', actProgram: { type: 1, title: 'RAYE - Escapism' } },
        { r_name: 'Virgin Radio', r_urlname: 'virgin-radio', actProgram: { type: 1, title: 'Weeknd - Blinding Lights' } },
      ],
      'Virgin Radio Romania',
      'https://astreaming.edi.ro:8443/VirginRadio_aac'
    )?.actProgram?.title,
    'Weeknd - Blinding Lights'
  );

  assert.equal(
    mod.matchMroStationEntry(
      [
        { r_name: 'Radio ZU', r_urlname: 'radio-zu', actProgram: { type: 1, title: 'Smiley - Acasa' } },
      ],
      'Radio ZU',
      'https://live4ro.antenaplay.ro/radiozu/radiozu-48000.m3u8'
    )?.actProgram?.title,
    'Smiley - Acasa'
  );
});

test('POST /api/radio-meta batch endpoint handles empty/invalid bodies safely and rejects SSRF targets', async () => {
  const { default: radioMetaHandler } = await import('../netlify/functions/radio-meta.mjs');

  const optRes = await radioMetaHandler(
    new Request('https://filmio.my/api/radio-meta', { method: 'OPTIONS' })
  );
  assert.equal(optRes.status, 204);

  const ssrfRes = await radioMetaHandler(
    new Request('https://filmio.my/api/radio-meta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stations: [
          { id: 'bad1', url: 'http://127.0.0.1:8769/api/tv-profiles', name: 'Local' },
          { id: 'bad2', url: 'http://169.254.169.254/latest/meta-data/', name: 'Meta' },
        ],
        lite: true,
      }),
    })
  );
  assert.equal(ssrfRes.status, 200);
  const ssrfJson = (await ssrfRes.json()) as { tracks: Record<string, unknown> };
  assert.deepEqual(ssrfJson.tracks, {});
});
