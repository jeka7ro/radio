import type { NowPlayingTrackMeta, Station } from '../types/radio';
import type { TvSectionId } from '../views/smartTvLampaHelpers';

export const RADIO_SESSION_STORAGE_KEY = 'filmio_active_radio_session_v1';
export const TV_NAV_SESSION_STORAGE_KEY = 'filmio_tv_session_nav_v1';
export const REMOTE_NAV_SESSION_STORAGE_KEY = 'filmio_remote_session_nav_v1';

/** Max age for restoring active session navigation / radio playback after reload (12 hours). */
export const SESSION_PLAYBACK_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_PERSISTED_QUEUE_STATIONS = 80;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface RadioSessionSnapshot {
  profileId: string;
  station: Station;
  stationQueue: Station[];
  wasPlaying: boolean;
  nowPlayingTitle: string | null;
  nowPlayingMeta: NowPlayingTrackMeta | null;
  savedAt: number;
}

export interface TvSessionNavSnapshot {
  profileId: string;
  section: TvSectionId;
  radioCountry: string;
  tvRegionId: string;
  isTvRadioPlayerOpen?: boolean;
  savedAt: number;
}

export interface TvSessionNavAccessPolicy {
  profileId: string;
  isPinLocked: boolean;
  isAdminJeka: boolean;
  canAccessAdult: boolean;
  canAccessIedem: boolean;
}

export type PersistedRemoteTabId =
  | 'remote'
  | 'continue'
  | 'search'
  | 'live'
  | 'catalog'
  | 'adult_18'
  | 'klubnichka';

export type PersistedRemoteLiveSubTab = 'tv' | 'radio' | 'music' | 'audio';
export type PersistedRemoteRadioRegion = 'FAV' | 'RO' | 'RU' | 'IT';

export interface RemoteSessionNavSnapshot {
  activeTab: PersistedRemoteTabId;
  liveSubTab: PersistedRemoteLiveSubTab;
  radioRegion: PersistedRemoteRadioRegion;
  selectedCatalogSection?: string;
  savedAt: number;
}

export interface RemoteSessionNavAccessPolicy {
  canAccessAdult18: boolean;
  canAccessKlubnichka: boolean;
}

const VALID_TV_SECTIONS = new Set<TvSectionId>([
  'home',
  'recommendations',
  'movies',
  'imdb',
  'cartoons',
  'series',
  'uhd_4k',
  'iedem_vod',
  'ru_shows',
  'adult_18',
  'netflix',
  'hbo',
  'apple',
  'disney',
  'prime',
  'paramount',
  'youtube',
  'torrents',
  'tv',
  'radio',
  'music',
  'catalog',
  'filter',
  'saved',
  'wishlist',
  'downloads',
  'calendar',
  'history',
  'search',
]);

const VALID_REMOTE_TABS = new Set<PersistedRemoteTabId>([
  'remote',
  'continue',
  'search',
  'live',
  'catalog',
  'adult_18',
  'klubnichka',
]);

const VALID_REMOTE_LIVE_SUBTABS = new Set<PersistedRemoteLiveSubTab>([
  'tv',
  'radio',
  'music',
  'audio',
]);

const VALID_REMOTE_RADIO_REGIONS = new Set<PersistedRemoteRadioRegion>([
  'FAV',
  'RO',
  'RU',
  'IT',
]);

function normalizeProfileId(profileId: string | null | undefined): string {
  return (profileId || 'p1').replace(/[^a-zA-Z0-9_-]/g, '') || 'p1';
}

function isValidStationObject(candidate: unknown): candidate is Station {
  if (!candidate || typeof candidate !== 'object') return false;
  const st = candidate as Partial<Station>;
  const streamUrl = (st.url_resolved || st.url || '').trim();
  return (
    typeof st.stationuuid === 'string' &&
    st.stationuuid.trim().length > 0 &&
    typeof st.name === 'string' &&
    st.name.trim().length > 0 &&
    streamUrl.length > 0
  );
}

export function serializeRadioSessionSnapshot(
  snapshot: RadioSessionSnapshot
): string | null {
  if (!isValidStationObject(snapshot.station)) return null;
  const safeQueue = Array.isArray(snapshot.stationQueue)
    ? snapshot.stationQueue
        .filter(isValidStationObject)
        .slice(0, MAX_PERSISTED_QUEUE_STATIONS)
    : [];
  const cleanPayload: RadioSessionSnapshot = {
    profileId: normalizeProfileId(snapshot.profileId),
    station: snapshot.station,
    stationQueue: safeQueue,
    wasPlaying: Boolean(snapshot.wasPlaying),
    nowPlayingTitle:
      typeof snapshot.nowPlayingTitle === 'string' &&
      snapshot.nowPlayingTitle.trim().length > 0
        ? snapshot.nowPlayingTitle
        : null,
    nowPlayingMeta:
      snapshot.nowPlayingMeta && typeof snapshot.nowPlayingMeta === 'object'
        ? snapshot.nowPlayingMeta
        : null,
    savedAt: Number(snapshot.savedAt) || Date.now(),
  };
  try {
    return JSON.stringify(cleanPayload);
  } catch {
    return null;
  }
}

export function parseRadioSessionSnapshot(
  raw: string | null | undefined,
  expectedProfileId: string,
  nowMs: number = Date.now()
): RadioSessionSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RadioSessionSnapshot> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!isValidStationObject(parsed.station)) return null;
    const expectedClean = normalizeProfileId(expectedProfileId);
    const savedClean = normalizeProfileId(parsed.profileId);
    if (savedClean !== expectedClean) return null;
    const savedAt = Number(parsed.savedAt) || 0;
    if (savedAt <= 0 || nowMs - savedAt > SESSION_PLAYBACK_TTL_MS) return null;
    const safeQueue = Array.isArray(parsed.stationQueue)
      ? parsed.stationQueue
          .filter(isValidStationObject)
          .slice(0, MAX_PERSISTED_QUEUE_STATIONS)
      : [];
    return {
      profileId: savedClean,
      station: parsed.station,
      stationQueue: safeQueue,
      wasPlaying: Boolean(parsed.wasPlaying),
      nowPlayingTitle:
        typeof parsed.nowPlayingTitle === 'string' &&
        parsed.nowPlayingTitle.trim().length > 0
          ? parsed.nowPlayingTitle
          : null,
      nowPlayingMeta:
        parsed.nowPlayingMeta && typeof parsed.nowPlayingMeta === 'object'
          ? (parsed.nowPlayingMeta as NowPlayingTrackMeta)
          : null,
      savedAt,
    };
  } catch {
    return null;
  }
}

export function saveRadioSessionToStorage(
  storage: StorageLike | null | undefined,
  snapshot: RadioSessionSnapshot
): void {
  if (!storage) return;
  const serialized = serializeRadioSessionSnapshot(snapshot);
  if (!serialized) return;
  try {
    storage.setItem(RADIO_SESSION_STORAGE_KEY, serialized);
  } catch {
    // ignore quota / private mode errors
  }
}

export function clearRadioSessionFromStorage(
  storage: StorageLike | null | undefined
): void {
  if (!storage) return;
  try {
    storage.removeItem(RADIO_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function loadRadioSessionFromStorage(
  storage: StorageLike | null | undefined,
  expectedProfileId: string,
  nowMs: number = Date.now()
): RadioSessionSnapshot | null {
  if (!storage) return null;
  try {
    return parseRadioSessionSnapshot(
      storage.getItem(RADIO_SESSION_STORAGE_KEY),
      expectedProfileId,
      nowMs
    );
  } catch {
    return null;
  }
}

export function isAutoplayBlockedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const maybeErr = err as { name?: unknown; message?: unknown };
  const name = typeof maybeErr.name === 'string' ? maybeErr.name : '';
  if (name === 'NotAllowedError') return true;
  const msg = typeof maybeErr.message === 'string' ? maybeErr.message : '';
  return /notallowederror|didn't interact with the document|user gesture|autoplay/i.test(
    msg
  );
}

export function isPlayInterruptedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: unknown }).name;
  return name === 'AbortError';
}

export function resolveRestoredTvSessionNav(
  raw: string | null | undefined,
  policy: TvSessionNavAccessPolicy,
  nowMs: number = Date.now()
): {
  section: TvSectionId;
  radioCountry: string;
  tvRegionId: string;
  isTvRadioPlayerOpen: boolean;
} {
  const fallback = {
    section: 'home' as TvSectionId,
    radioCountry: 'FAV',
    tvRegionId: 'FAV',
    isTvRadioPlayerOpen: false,
  };
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<TvSessionNavSnapshot> | null;
    if (!parsed || typeof parsed !== 'object') return fallback;
    if (normalizeProfileId(parsed.profileId) !== normalizeProfileId(policy.profileId)) {
      return fallback;
    }
    const savedAt = Number(parsed.savedAt) || 0;
    if (savedAt <= 0 || nowMs - savedAt > SESSION_PLAYBACK_TTL_MS) {
      return fallback;
    }

    let section: TvSectionId =
      typeof parsed.section === 'string' &&
      VALID_TV_SECTIONS.has(parsed.section as TvSectionId)
        ? (parsed.section as TvSectionId)
        : 'home';

    if (section === 'adult_18' && (policy.isPinLocked || !policy.isAdminJeka)) {
      section = 'home';
    }
    if (
      (section === 'iedem_vod' || section === 'ru_shows') &&
      (policy.isPinLocked || !policy.canAccessIedem)
    ) {
      section = 'home';
    }

    const radioCountry =
      typeof parsed.radioCountry === 'string' &&
      /^[A-Z0-9_-]{2,12}$/i.test(parsed.radioCountry.trim())
        ? parsed.radioCountry.trim().toUpperCase()
        : 'FAV';

    let tvRegionId =
      typeof parsed.tvRegionId === 'string' &&
      /^[A-Z0-9_-]{2,12}$/i.test(parsed.tvRegionId.trim())
        ? parsed.tvRegionId.trim().toUpperCase()
        : 'FAV';
    if (tvRegionId === 'ADULT' && (policy.isPinLocked || !policy.canAccessAdult)) {
      tvRegionId = 'FAV';
    }
    if (tvRegionId === 'IEDEM' && (policy.isPinLocked || !policy.canAccessIedem)) {
      tvRegionId = 'FAV';
    }

    return {
      section,
      radioCountry,
      tvRegionId,
      isTvRadioPlayerOpen: Boolean(parsed.isTvRadioPlayerOpen) && !policy.isPinLocked,
    };
  } catch {
    return fallback;
  }
}

export function saveTvSessionNavToStorage(
  storage: StorageLike | null | undefined,
  snapshot: TvSessionNavSnapshot
): void {
  if (!storage) return;
  try {
    storage.setItem(
      TV_NAV_SESSION_STORAGE_KEY,
      JSON.stringify({
        profileId: normalizeProfileId(snapshot.profileId),
        section: snapshot.section,
        radioCountry: snapshot.radioCountry || 'FAV',
        tvRegionId: snapshot.tvRegionId || 'FAV',
        isTvRadioPlayerOpen: Boolean(snapshot.isTvRadioPlayerOpen),
        savedAt: Number(snapshot.savedAt) || Date.now(),
      })
    );
  } catch {
    // ignore
  }
}

export function resolveRestoredRemoteSessionNav(
  raw: string | null | undefined,
  policy: RemoteSessionNavAccessPolicy,
  nowMs: number = Date.now()
): {
  activeTab: PersistedRemoteTabId;
  liveSubTab: PersistedRemoteLiveSubTab;
  radioRegion: PersistedRemoteRadioRegion;
  selectedCatalogSection: string;
} {
  const fallback = {
    activeTab: 'remote' as PersistedRemoteTabId,
    liveSubTab: 'tv' as PersistedRemoteLiveSubTab,
    radioRegion: 'FAV' as PersistedRemoteRadioRegion,
    selectedCatalogSection: 'movies',
  };
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<RemoteSessionNavSnapshot> | null;
    if (!parsed || typeof parsed !== 'object') return fallback;
    const savedAt = Number(parsed.savedAt) || 0;
    if (savedAt <= 0 || nowMs - savedAt > SESSION_PLAYBACK_TTL_MS) {
      return fallback;
    }

    let activeTab: PersistedRemoteTabId =
      typeof parsed.activeTab === 'string' &&
      VALID_REMOTE_TABS.has(parsed.activeTab as PersistedRemoteTabId)
        ? (parsed.activeTab as PersistedRemoteTabId)
        : 'remote';
    if (activeTab === 'adult_18' && !policy.canAccessAdult18) {
      activeTab = 'continue';
    }
    if (activeTab === 'klubnichka' && !policy.canAccessKlubnichka) {
      activeTab = 'continue';
    }

    const liveSubTab: PersistedRemoteLiveSubTab =
      typeof parsed.liveSubTab === 'string' &&
      VALID_REMOTE_LIVE_SUBTABS.has(parsed.liveSubTab as PersistedRemoteLiveSubTab)
        ? (parsed.liveSubTab as PersistedRemoteLiveSubTab)
        : 'tv';

    const radioRegion: PersistedRemoteRadioRegion =
      typeof parsed.radioRegion === 'string' &&
      VALID_REMOTE_RADIO_REGIONS.has(parsed.radioRegion as PersistedRemoteRadioRegion)
        ? (parsed.radioRegion as PersistedRemoteRadioRegion)
        : 'FAV';

    const selectedCatalogSection =
      typeof parsed.selectedCatalogSection === 'string' &&
      parsed.selectedCatalogSection.trim().length > 0
        ? parsed.selectedCatalogSection.trim()
        : 'movies';

    return {
      activeTab,
      liveSubTab,
      radioRegion,
      selectedCatalogSection,
    };
  } catch {
    return fallback;
  }
}

export function saveRemoteSessionNavToStorage(
  storage: StorageLike | null | undefined,
  snapshot: RemoteSessionNavSnapshot
): void {
  if (!storage) return;
  try {
    storage.setItem(
      REMOTE_NAV_SESSION_STORAGE_KEY,
      JSON.stringify({
        activeTab: snapshot.activeTab,
        liveSubTab: snapshot.liveSubTab,
        radioRegion: snapshot.radioRegion,
        selectedCatalogSection: snapshot.selectedCatalogSection || 'movies',
        savedAt: Number(snapshot.savedAt) || Date.now(),
      })
    );
  } catch {
    // ignore
  }
}
