import test from 'node:test';
import assert from 'node:assert/strict';
import type { Station } from '../src/types/radio.ts';
import {
  RADIO_SESSION_STORAGE_KEY,
  REMOTE_NAV_SESSION_STORAGE_KEY,
  SESSION_PLAYBACK_TTL_MS,
  TV_NAV_SESSION_STORAGE_KEY,
  clearRadioSessionFromStorage,
  isAutoplayBlockedError,
  isPlayInterruptedError,
  loadRadioSessionFromStorage,
  parseRadioSessionSnapshot,
  resolveRestoredRemoteSessionNav,
  resolveRestoredTvSessionNav,
  saveRadioSessionToStorage,
  saveRemoteSessionNavToStorage,
  saveTvSessionNavToStorage,
  type StorageLike,
} from '../src/utils/sessionPlaybackPersistence.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

const SAMPLE_STATION: Station = {
  stationuuid: 'fav-radio-kissfm-ro',
  name: 'Kiss FM Romania',
  url: 'https://live.kissfm.ro/kissfm.aacp',
  url_resolved: 'https://live.kissfm.ro/kissfm.aacp',
  homepage: 'https://www.kissfm.ro',
  favicon: 'https://www.kissfm.ro/apple-touch-icon.png',
  tags: 'pop,dance,hits',
  country: 'Romania',
  countrycode: 'RO',
  language: 'romanian',
  votes: 12500,
  codec: 'AAC+',
  bitrate: 128,
  hls: 0,
  clickcount: 9800,
};

test('Radio session round-trip preserves active station, queue, track metadata and playing state across reload', () => {
  const storage = createMemoryStorage();
  const now = 1_797_150_000_000;

  saveRadioSessionToStorage(storage, {
    profileId: 'p1',
    station: SAMPLE_STATION,
    stationQueue: [SAMPLE_STATION],
    wasPlaying: true,
    nowPlayingTitle: 'Dua Lipa — Levitating',
    nowPlayingMeta: {
      artist: 'Dua Lipa',
      title: 'Levitating',
      coverUrl: 'https://img.example/cover.jpg',
    },
    savedAt: now,
  });

  const restored = loadRadioSessionFromStorage(storage, 'p1', now + 5_000);
  assert.ok(restored);
  assert.equal(restored.station.stationuuid, SAMPLE_STATION.stationuuid);
  assert.equal(restored.station.name, 'Kiss FM Romania');
  assert.equal(restored.wasPlaying, true);
  assert.equal(restored.nowPlayingTitle, 'Dua Lipa — Levitating');
  assert.equal(restored.nowPlayingMeta?.artist, 'Dua Lipa');
  assert.equal(restored.stationQueue.length, 1);

  // Explicit stop clears snapshot completely (no ghost resume on next reload)
  clearRadioSessionFromStorage(storage);
  assert.equal(storage.getItem(RADIO_SESSION_STORAGE_KEY), null);
  assert.equal(loadRadioSessionFromStorage(storage, 'p1', now + 10_000), null);
});

test('Radio session enforces profile isolation and TTL expiration', () => {
  const storage = createMemoryStorage();
  const now = 1_797_150_000_000;

  saveRadioSessionToStorage(storage, {
    profileId: 'p1',
    station: SAMPLE_STATION,
    stationQueue: [],
    wasPlaying: true,
    nowPlayingTitle: null,
    nowPlayingMeta: null,
    savedAt: now,
  });

  // Different profile must NEVER inherit p1's radio session
  assert.equal(loadRadioSessionFromStorage(storage, 'p2', now + 1_000), null);

  // Expired snapshot (>12h) must NOT resurrect stale audio
  assert.equal(
    loadRadioSessionFromStorage(storage, 'p1', now + SESSION_PLAYBACK_TTL_MS + 1),
    null
  );

  // Malformed JSON fails safely
  assert.equal(parseRadioSessionSnapshot('{bad-json', 'p1', now), null);
});

test('Autoplay-blocked and abort play errors are classified separately from stream failures', () => {
  const notAllowed = new Error("play() failed because the user didn't interact with the document first.");
  notAllowed.name = 'NotAllowedError';
  assert.equal(isAutoplayBlockedError(notAllowed), true);
  assert.equal(isPlayInterruptedError(notAllowed), false);

  const safariMessageOnly = new Error('The request is not allowed by the user agent for autoplay.');
  assert.equal(isAutoplayBlockedError(safariMessageOnly), true);

  const abortErr = new Error('The play() request was interrupted by a new load request.');
  abortErr.name = 'AbortError';
  assert.equal(isPlayInterruptedError(abortErr), true);
  assert.equal(isAutoplayBlockedError(abortErr), false);

  const networkErr = new Error('MEDIA_ERR_SRC_NOT_SUPPORTED');
  networkErr.name = 'NotSupportedError';
  assert.equal(isAutoplayBlockedError(networkErr), false);
  assert.equal(isPlayInterruptedError(networkErr), false);
});

test('TV section session restore keeps user on Radio (and radioCountry) across reload and enforces profile access gates', () => {
  const storage = createMemoryStorage();
  const now = 1_797_150_000_000;

  saveTvSessionNavToStorage(storage, {
    profileId: 'p1',
    section: 'radio',
    radioCountry: 'RO',
    tvRegionId: 'FAV',
    isTvRadioPlayerOpen: true,
    savedAt: now,
  });

  const restoredRadio = resolveRestoredTvSessionNav(
    storage.getItem(TV_NAV_SESSION_STORAGE_KEY),
    {
      profileId: 'p1',
      isPinLocked: false,
      isAdminJeka: true,
      canAccessAdult: true,
      canAccessIedem: true,
    },
    now + 3_000
  );
  assert.equal(restoredRadio.section, 'radio');
  assert.equal(restoredRadio.radioCountry, 'RO');
  assert.equal(restoredRadio.isTvRadioPlayerOpen, true);

  // PIN-locked session cannot open big modal or adult_18
  saveTvSessionNavToStorage(storage, {
    profileId: 'p1',
    section: 'adult_18',
    radioCountry: 'FAV',
    tvRegionId: 'ADULT',
    isTvRadioPlayerOpen: true,
    savedAt: now,
  });
  const locked = resolveRestoredTvSessionNav(
    storage.getItem(TV_NAV_SESSION_STORAGE_KEY),
    {
      profileId: 'p1',
      isPinLocked: true,
      isAdminJeka: true,
      canAccessAdult: true,
      canAccessIedem: true,
    },
    now + 3_000
  );
  assert.equal(locked.section, 'home');
  assert.equal(locked.tvRegionId, 'FAV');
  assert.equal(locked.isTvRadioPlayerOpen, false);

  // Different profile resets safely to home
  const wrongProfile = resolveRestoredTvSessionNav(
    storage.getItem(TV_NAV_SESSION_STORAGE_KEY),
    {
      profileId: 'p2',
      isPinLocked: false,
      isAdminJeka: false,
      canAccessAdult: false,
      canAccessIedem: false,
    },
    now + 3_000
  );
  assert.equal(wrongProfile.section, 'home');
});

test('/remote tab session restore keeps Live -> Radio Live tab across reload and enforces adult gates', () => {
  const storage = createMemoryStorage();
  const now = 1_797_150_000_000;

  saveRemoteSessionNavToStorage(storage, {
    activeTab: 'live',
    liveSubTab: 'radio',
    radioRegion: 'RU',
    selectedCatalogSection: 'series',
    savedAt: now,
  });

  const restored = resolveRestoredRemoteSessionNav(
    storage.getItem(REMOTE_NAV_SESSION_STORAGE_KEY),
    { canAccessAdult18: true, canAccessKlubnichka: true },
    now + 2_000
  );
  assert.equal(restored.activeTab, 'live');
  assert.equal(restored.liveSubTab, 'radio');
  assert.equal(restored.radioRegion, 'RU');
  assert.equal(restored.selectedCatalogSection, 'series');

  // Adult tab gated when profile has no adult access
  saveRemoteSessionNavToStorage(storage, {
    activeTab: 'klubnichka',
    liveSubTab: 'radio',
    radioRegion: 'FAV',
    savedAt: now,
  });
  const gated = resolveRestoredRemoteSessionNav(
    storage.getItem(REMOTE_NAV_SESSION_STORAGE_KEY),
    { canAccessAdult18: false, canAccessKlubnichka: false },
    now + 2_000
  );
  assert.equal(gated.activeTab, 'continue');
});
