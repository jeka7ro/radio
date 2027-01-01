import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHARE_MAX_FAILED_ATTEMPTS,
  buildPublicSharePreview,
  clampShareTtlHours,
  evaluateShareRecordState,
  generatePinSalt,
  generateRandomSharePin,
  generateShareToken,
  hashSharePin,
  isAdultOrRestrictedShareItem,
  normalizeSharePin,
  normalizeShareToken,
  pruneShareStoreMap,
  sanitizeAllowDownload,
  sanitizeAllowSearch,
  sanitizeShareScope,
  sanitizeSharedVodItem,
  verifySharePin,
} from '../src/shared/vodShareLogic.mjs';
import {
  buildDownloadFilenames,
  buildPublicShareUrl,
  buildSafeDownloadBaseName,
  buildSrtFromSubtitleCues,
  extractShareTokenFromLocation,
  formatShareInviteMessage,
  formatShareRemainingLabel,
  formatShareTtlLabel,
  formatSrtTimestamp,
  isBlockedGuestSearchResult,
  isPrivateLanHost,
  pickFastOriginalFileListTorrent,
  shouldRejectRussianDubDirectStream,
} from '../src/utils/vodShareHelpers.ts';
// @ts-ignore — Netlify ESM function under test
import vodShareHandler from '../netlify/functions/vod-share.mjs';

const TEST_ADMIN_PIN = '54321';

function installMockBlobStores() {
  const sharesData = new Map<string, unknown>();
  const profilesData = new Map<string, unknown>();
  // Match tv-sync.mjs exact blob key ('profiles_state_v1') and object shape ({ profiles, deletedMap })
  profilesData.set('profiles_state_v1', {
    profiles: [
      { id: 'p1', name: 'JEKA', pin: TEST_ADMIN_PIN, isAdmin: true },
      { id: 'p2', name: 'Emma', pin: '1111' },
    ],
    deletedMap: {},
  });

  const g = globalThis as Record<string, unknown>;
  g.__aetherVodSharesState = {
    sharesMap: {},
    cacheTs: 0,
    lastWrittenJson: '',
    adminPinCache: '',
    adminPinCacheTs: 0,
  };
  g.__aetherTestSharesBlobStore = {
    async get(key: string) {
      return sharesData.has(key) ? structuredClone(sharesData.get(key)) : null;
    },
    async setJSON(key: string, val: unknown) {
      sharesData.set(key, structuredClone(val));
    },
  };
  g.__aetherTestBlobStore = {
    async get(key: string) {
      return profilesData.has(key) ? structuredClone(profilesData.get(key)) : null;
    },
  };

  return { sharesData };
}

function makeReq(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
  headers: Record<string, string> = {}
): Request {
  return new Request(`https://filmio.my${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body:
      body === undefined
        ? undefined
        : typeof body === 'string'
          ? body
          : JSON.stringify(body),
  });
}

test('vodShareLogic: token & PIN generation, salted hashing, constant-time verify', () => {
  const tok = generateShareToken(10);
  assert.equal(tok.length, 10);
  assert.equal(normalizeShareToken(tok), tok);
  assert.equal(normalizeShareToken('../etc/passwd'), '');
  assert.equal(normalizeShareToken('ab'), '');

  for (let i = 0; i < 20; i++) {
    const pin = generateRandomSharePin();
    assert.match(pin, /^\d{4}$/);
    assert.notEqual(pin, '1234');
    assert.notEqual(pin, '0000');
  }

  assert.equal(normalizeSharePin(' 4821 '), '4821');
  assert.equal(normalizeSharePin('123'), '');
  assert.equal(normalizeSharePin('123456789'), '');

  const salt = generatePinSalt();
  const hash = hashSharePin('4821', salt);
  assert.equal(verifySharePin('4821', salt, hash), true);
  assert.equal(verifySharePin('4822', salt, hash), false);
  assert.equal(verifySharePin('', salt, hash), false);

  assert.equal(clampShareTtlHours(0), 72);
  assert.equal(clampShareTtlHours(24), 24);
  assert.equal(clampShareTtlHours(9999), 720);
  assert.equal(sanitizeAllowDownload(undefined), true);
  assert.equal(sanitizeAllowDownload(false), false);
  assert.equal(sanitizeAllowSearch(undefined), false);
  assert.equal(sanitizeAllowSearch(true), true);
});

test('vodShareLogic: sanitizes single item & strictly blocks adult 18+ content', () => {
  const gladiator = sanitizeSharedVodItem({
    id: 'tt0172495',
    imdbId: 'tt0172495',
    name: 'Gladiator',
    type: 'movie',
    year: '2000',
    poster: 'https://images.metahub.space/poster/medium/tt0172495/img',
    imdbRating: '8.5',
    genres: ['Action', 'Drama'],
    secretProfileToken: 'should_not_persist',
  });
  assert.ok(gladiator);
  assert.equal(gladiator.name, 'Gladiator');
  assert.equal(gladiator.imdbId, 'tt0172495');
  assert.equal('secretProfileToken' in gladiator, false);

  assert.equal(isAdultOrRestrictedShareItem({ id: 'klub_999', name: 'Test' }), true);
  assert.equal(
    sanitizeSharedVodItem({ id: 'tt9999999', name: 'Blocked', isAdult18: true }),
    null
  );
  assert.equal(
    sanitizeSharedVodItem({ id: 'tt9999998', name: 'Blocked2', genres: ['Erotic'] }),
    null
  );

  assert.deepEqual(sanitizeShareScope({ mode: 'episode', season: 2, episode: 4 }, 'series'), {
    mode: 'episode',
    season: 2,
    episode: 4,
  });
  assert.deepEqual(sanitizeShareScope({ mode: 'episode', season: 2, episode: 4 }, 'movie'), {
    mode: 'full',
  });

  const now = 1_700_000_000_000;
  assert.equal(evaluateShareRecordState(null, now).code, 'not_found');
  assert.equal(
    evaluateShareRecordState({ revokedAt: now - 1000, expiresAt: now + 99999 }, now).code,
    'revoked'
  );
  assert.equal(
    evaluateShareRecordState({ revokedAt: null, expiresAt: now - 1 }, now).code,
    'expired'
  );
  const locked = evaluateShareRecordState(
    { revokedAt: null, expiresAt: now + 99999, lockedUntil: now + 45_000 },
    now
  );
  assert.equal(locked.ok, false);
  assert.equal(locked.code, 'locked');
  assert.equal(locked.retryAfterSec, 45);

  const preview = buildPublicSharePreview({
    item: gladiator,
    scope: { mode: 'full' },
    allowDownload: true,
    allowSearch: false,
  });
  assert.ok(preview);
  assert.equal(preview.allowDownload, true);
  assert.equal(preview.allowSearch, false);

  const pruned = pruneShareStoreMap(
    {
      old: { token: 'old', item: gladiator, expiresAt: now - 48 * 3600 * 1000 },
      active: { token: 'active', item: gladiator, expiresAt: now + 3600 * 1000 },
    },
    now
  );
  assert.equal('old' in pruned, false);
  assert.equal('active' in pruned, true);
});

test('vodShareHelpers: URL parsing, LAN rewrite to filmio.my, SRT export & matching filenames', () => {
  assert.equal(extractShareTokenFromLocation('/share/AbCd1234ef'), 'abcd1234ef');
  assert.equal(extractShareTokenFromLocation('/', '?share=xy9876zz'), 'xy9876zz');
  assert.equal(extractShareTokenFromLocation('/tv'), null);

  assert.equal(isPrivateLanHost('192.168.2.92'), true);
  assert.equal(isPrivateLanHost('localhost'), true);
  assert.equal(isPrivateLanHost('filmio.my'), false);

  assert.equal(
    buildPublicShareUrl('abc12345', 'http://192.168.2.92:8769'),
    'https://filmio.my/share/abc12345'
  );
  assert.equal(
    buildPublicShareUrl('abc12345', 'https://remote.filmio.my'),
    'https://filmio.my/share/abc12345'
  );
  assert.equal(
    buildPublicShareUrl('abc12345', 'https://filmio.my'),
    'https://filmio.my/share/abc12345'
  );

  assert.equal(formatShareTtlLabel(24), '24 ore');
  assert.equal(formatShareTtlLabel(72), '3 zile');
  assert.equal(formatShareRemainingLabel(Date.now() - 1000), 'Expirat');

  const msg = formatShareInviteMessage({
    title: 'Gladiator',
    year: '2000',
    shareUrl: 'https://filmio.my/share/abc12345',
    pin: '7391',
    ttlHours: 72,
  });
  assert.match(msg, /Gladiator \(2000\)/);
  assert.match(msg, /https:\/\/filmio\.my\/share\/abc12345/);
  assert.match(msg, /PIN: 7391/);

  // SRT builder & matching MP4 / SRT basenames
  assert.equal(formatSrtTimestamp(0), '00:00:00,000');
  assert.equal(formatSrtTimestamp(3661.25), '01:01:01,250');

  const srt = buildSrtFromSubtitleCues([
    { start: 1.5, end: 4.25, text: 'Sunt Maximus Decimus Meridius.\nComandantul armatelor!' },
    { start: 10, end: 12.5, text: 'Și îmi voi avea răzbunarea.' },
  ]);
  assert.equal(srt.startsWith('\uFEFF1\r\n00:00:01,500 --> 00:00:04,250\r\n'), true);
  assert.match(srt, /Și îmi voi avea răzbunarea\./);

  assert.equal(
    buildSafeDownloadBaseName({ title: 'Gladiator: Extended?', year: '2000', type: 'movie' }),
    'Gladiator Extended (2000)'
  );
  const files = buildDownloadFilenames({
    title: 'Gladiator',
    year: '2000',
    type: 'movie',
    subLang: 'ro',
  });
  assert.equal(files.videoFilename, 'Gladiator (2000).mp4');
  assert.equal(files.subtitleFilename, 'Gladiator (2000).ro.srt');

  const epFiles = buildDownloadFilenames({
    title: 'The Gentlemen',
    type: 'series',
    season: 1,
    episode: 4,
    subLang: 'en',
  });
  assert.equal(epFiles.videoFilename, 'The Gentlemen S01E04.mp4');
  assert.equal(epFiles.subtitleFilename, 'The Gentlemen S01E04.en.srt');

  assert.equal(isBlockedGuestSearchResult({ id: 'tt0172495', name: 'Gladiator', genres: ['Action'] }), false);
  assert.equal(isBlockedGuestSearchResult({ id: 'klub_12', name: 'X' }), true);
  assert.equal(isBlockedGuestSearchResult({ id: 'tt123', name: 'X', genres: ['18+'] }), true);

  // Strict Foreign Audio policy: NEVER allow Russian-dubbed iEdem VIP on foreign movies!
  assert.equal(
    shouldRejectRussianDubDirectStream(true, ['Русский (iEdem VIP • 1080p)'], 'iEdem VIP (1080p Full HD)'),
    true
  );
  assert.equal(
    shouldRejectRussianDubDirectStream(false, ['Русский (iEdem VIP • 1080p)'], 'iEdem VIP (1080p Full HD)'),
    false
  );
  assert.equal(
    shouldRejectRussianDubDirectStream(true, ['English Original'], 'Direct 1080p'),
    false
  );

  // Fast 1080p H.264 selector beats 35GB 4K HEVC for instant iPhone/mobile Cloudflare HLS startup
  const picked = pickFastOriginalFileListTorrent(
    [
      {
        id: 987008,
        releaseTitle: 'Gladiator.2000.Theatrical.Cut.2160p.MA.WEB-DL.DTS-X.7.1.H.265-Kitsune',
        sizeBytes: 37708724297,
        seeders: 28,
        isRo: false,
      },
      {
        id: 799148,
        releaseTitle: 'Gladiator.2000.Theatrical.Cut.1080p.BluRay.DD5.1.x264-playHD',
        sizeBytes: 24018868894,
        seeders: 22,
        isRo: true,
      },
    ],
    {
      id: 987008,
      releaseTitle: 'Gladiator.2000.Theatrical.Cut.2160p.MA.WEB-DL.DTS-X.7.1.H.265-Kitsune',
      sizeBytes: 37708724297,
      seeders: 28,
      isRo: false,
    }
  );
  assert.equal(picked?.id, 799148);
});

test('vod-share serverless handler: full lifecycle, auth guard, lockout, revoke, malformed JSON', async () => {
  installMockBlobStores();

  // 1. Malformed JSON never returns 500
  const badJsonRes = await vodShareHandler(makeReq('POST', '/api/vod-share', '{not-json'));
  assert.equal(badJsonRes.status, 200);
  const badJson = await badJsonRes.json();
  assert.equal(badJson.ok, false);
  assert.equal(badJson.code, 'invalid_json');

  // 2. Unauthorized create rejected cleanly
  const unauthRes = await vodShareHandler(
    makeReq('POST', '/api/vod-share', {
      action: 'create',
      adminPin: '00000',
      item: { id: 'tt0172495', name: 'Gladiator', type: 'movie' },
    })
  );
  assert.equal((await unauthRes.json()).code, 'unauthorized');

  // 3. Authorized admin creates PIN share link for Gladiator with Download ON + Search ON
  const createRes = await vodShareHandler(
    makeReq(
      'POST',
      '/api/vod-share',
      {
        action: 'create',
        item: {
          id: 'tt0172495',
          imdbId: 'tt0172495',
          name: 'Gladiator',
          type: 'movie',
          year: '2000',
          poster: 'https://images.metahub.space/poster/medium/tt0172495/img',
        },
        pin: '7391',
        ttlHours: 72,
        allowDownload: true,
        allowSearch: true,
        note: 'Pentru prieten',
      },
      { 'X-Filmio-Admin-Pin': TEST_ADMIN_PIN }
    )
  );
  const created = await createRes.json();
  assert.equal(created.ok, true);
  assert.ok(created.token);
  assert.equal(created.pin, '7391');
  assert.equal(created.allowDownload, true);
  assert.equal(created.allowSearch, true);

  // 4. Public GET preview returns title & poster ONLY — never PIN!
  const prevRes = await vodShareHandler(
    makeReq('GET', `/api/vod-share?token=${encodeURIComponent(created.token)}`)
  );
  const prevData = await prevRes.json();
  assert.equal(prevData.ok, true);
  assert.equal(prevData.preview.name, 'Gladiator');
  assert.equal('pin' in prevData, false);
  assert.equal('pinHash' in prevData, false);

  // 5. Wrong PIN rejected with decremented attemptsLeft
  const wrongPinRes = await vodShareHandler(
    makeReq('POST', '/api/vod-share', {
      action: 'verify',
      token: created.token,
      pin: '1111',
    })
  );
  const wrongPin = await wrongPinRes.json();
  assert.equal(wrongPin.ok, false);
  assert.equal(wrongPin.code, 'wrong_pin');
  assert.equal(wrongPin.attemptsLeft, SHARE_MAX_FAILED_ATTEMPTS - 1);

  // 6. Correct PIN unlocks ONLY Gladiator + flags
  const okRes = await vodShareHandler(
    makeReq('POST', '/api/vod-share', {
      action: 'verify',
      token: created.token,
      pin: '7391',
    })
  );
  const unlocked = await okRes.json();
  assert.equal(unlocked.ok, true);
  assert.equal(unlocked.item.name, 'Gladiator');
  assert.equal(unlocked.allowDownload, true);
  assert.equal(unlocked.allowSearch, true);

  // 7. Admin lists active links and sees viewsCount === 1
  const listRes = await vodShareHandler(
    makeReq(
      'POST',
      '/api/vod-share',
      { action: 'list', vodId: 'tt0172495' },
      { 'X-Filmio-Admin-Pin': TEST_ADMIN_PIN }
    )
  );
  const listed = await listRes.json();
  assert.equal(listed.ok, true);
  assert.equal(listed.shares.length, 1);
  assert.equal(listed.shares[0].viewsCount, 1);
  assert.equal(listed.shares[0].allowSearch, true);

  // 8. Admin revokes link -> subsequent preview & verify immediately fail with 'revoked'
  const revokeRes = await vodShareHandler(
    makeReq(
      'POST',
      '/api/vod-share',
      { action: 'revoke', token: created.token },
      { 'X-Filmio-Admin-Pin': TEST_ADMIN_PIN }
    )
  );
  assert.equal((await revokeRes.json()).ok, true);

  const afterRevokeRes = await vodShareHandler(
    makeReq('GET', `/api/vod-share?token=${encodeURIComponent(created.token)}`)
  );
  const afterRevoke = await afterRevokeRes.json();
  assert.equal(afterRevoke.ok, false);
  assert.equal(afterRevoke.code, 'revoked');

  // 9. Brute-force lockout after SHARE_MAX_FAILED_ATTEMPTS consecutive wrong PINs
  const create2Res = await vodShareHandler(
    makeReq(
      'POST',
      '/api/vod-share',
      {
        action: 'create',
        item: { id: 'tt0172495', name: 'Gladiator', type: 'movie' },
        pin: '9081',
      },
      { 'X-Filmio-Admin-Pin': TEST_ADMIN_PIN }
    )
  );
  const created2 = await create2Res.json();
  let lastResp: Record<string, unknown> = {};
  for (let i = 0; i < SHARE_MAX_FAILED_ATTEMPTS; i++) {
    const r = await vodShareHandler(
      makeReq('POST', '/api/vod-share', {
        action: 'verify',
        token: created2.token,
        pin: '0000',
      })
    );
    lastResp = await r.json();
  }
  assert.equal(lastResp.ok, false);
  assert.equal(lastResp.code, 'locked');
  assert.ok(Number(lastResp.retryAfterSec) > 0);
});
