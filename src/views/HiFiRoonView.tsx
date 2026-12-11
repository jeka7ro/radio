import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Compass,
  Disc3,
  Download,
  HardDrive,
  Heart,
  Home,
  Laptop,
  Library,
  Loader2,
  Play,
  Radio,
  RefreshCw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Speaker,
  UserRound,
  X,
} from 'lucide-react';
import {
  AudioZonesModal,
  getSignalGradeColor,
} from '../components/hifi/AudioZonesDrawer';
import { FlacLibraryPanel } from '../components/hifi/FlacLibraryPanel';
import {
  HiFiArtistAlbumExplorer,
  type HiFiExplorerTarget,
} from '../components/hifi/HiFiArtistAlbumExplorer';
import { RoonHomeView } from '../components/hifi/RoonHomeView';
import {
  type RoonNowPlayingMode,
  RoonNowPlayingView,
} from '../components/hifi/RoonNowPlayingView';
import { RoonBottomBar } from '../components/hifi/RoonBottomBar';
import { MusicPipPlayer, toggleMusicPip } from '../components/player/MusicPipPlayer';
import { usePwaInstallPrompt } from '../hooks/usePwaInstallPrompt';
import {
  type AudioZoneTrackSnapshot,
  LOCAL_AUDIO_ZONE_ID,
  type SignalPathSummary,
  buildLocalDeviceSignalPath,
  playTrackOnAudioZone,
  pollAudioZoneState,
  refreshAudioZones,
  sendAudioZoneTransport,
  setActiveAudioZoneId,
  setAudioZoneMute,
  setAudioZoneQueueMode,
  setAudioZoneVolume,
  useAudioZones,
} from '../services/audioZonesClient';
import {
  type FlacTorrentItem,
  type LocalMusicTrack,
  buildArcTrackStreamUrl,
  buildLocalLibraryAssetUrl,
  buildLocalTrackStreamPath,
} from '../services/musicLibraryClient';
import {
  isDirectLocalHost,
  retryProbeLocalBridge,
} from '../services/deviceContinuityService';
import {
  INITIAL_SPOTIFY_TRACKS,
  type SpotifyTrackItem,
  proxyMusicCover,
} from '../components/tv/SmartTvMusicSpotifySection';
import { buildDirectFullAudioUrl } from '../services/musicStreamEngine';
import {
  type HiFiArtistExplorerData,
  type HiFiCatalogTrack,
  loadArtistExplorerData,
  resolveVerifiedAlbumCover,
} from '../services/hifiCatalogService';
import { fetchStationsByCountry } from '../services/radioBrowserApi';
import type { Station } from '../types/radio';
import { formatMusicDuration } from '../components/tv/spotifyMusicPremiumViews';
import {
  type ProfileMusicSyncState,
  type SyncedMusicTrack,
  loadLocalProfileMusicState,
  pullAndMergeProfileMusicState,
  pushProfileMusicState,
  saveLocalProfileMusicState,
} from '../services/musicProfileSyncService';
import {
  type SmartTvProfile,
  loadActiveProfileId,
  loadTvProfiles,
  saveActiveProfileId,
} from './smartTvLampaHelpers';

interface HiFiRoonViewProps {
  onBackToFilmio: () => void;
}

interface HiFiTrack extends SpotifyTrackItem {
  localStreamPath?: string;
  codec?: string;
  sampleRateHz?: number;
  bitDepth?: number;
  bitrateKbps?: number;
  isLossless?: boolean;
}

const REFERENCE_HIFI_TRACKS: HiFiTrack[] = [
  {
    id: 'hifi_ref_1',
    title: 'Keith Don’t Go (Live)',
    artist: 'Nils Lofgren',
    album: 'Acoustic Live',
    cover:
      'https://is1-ssl.mzstatic.com/image/thumb/Music/2b/a3/4b/mzi.khizhqet.jpg/1000x1000bb.jpg',
    durationSec: 413,
    year: 1997,
    genre: 'Acoustic Reference',
    fullAudioUrl: `/api/youtube/audio?q=${encodeURIComponent('Nils Lofgren Keith Dont Go Acoustic Live')}&dur=413`,
  },
  {
    id: 'hifi_ref_2',
    title: 'Giorgio by Moroder',
    artist: 'Daft Punk',
    album: 'Random Access Memories',
    cover:
      'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/e8/43/5f/e8435ffa-b6b9-b171-40ab-4ff3959ab661/886443919266.jpg/1000x1000bb.jpg',
    durationSec: 544,
    year: 2013,
    genre: 'Electronic Reference',
    fullAudioUrl: `/api/youtube/audio?q=${encodeURIComponent('Daft Punk Giorgio by Moroder Official Audio')}&dur=544`,
  },
  {
    id: 'hifi_ref_3',
    title: 'Bubbles',
    artist: 'Yosi Horikawa',
    album: 'Wandering',
    cover:
      'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/ea/41/14/ea411480-9996-404b-fd5f-3474d92cbbdc/5050580994171.jpg/1000x1000bb.jpg',
    durationSec: 274,
    year: 2012,
    genre: 'Soundstage Test',
    fullAudioUrl: `/api/youtube/audio?q=${encodeURIComponent('Yosi Horikawa Bubbles Official Audio')}&dur=274`,
  },
  {
    id: 'hifi_ref_4',
    title: 'Money',
    artist: 'Pink Floyd',
    album: 'The Dark Side of the Moon',
    cover:
      'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/3e/76/b0/3e76b0e3-762b-2286-a019-8afb19cee541/886445635829.jpg/1000x1000bb.jpg',
    durationSec: 382,
    year: 1973,
    genre: 'Progressive Rock',
    fullAudioUrl: `/api/youtube/audio?q=${encodeURIComponent('Pink Floyd Money Official Audio')}&dur=382`,
  },
  ...INITIAL_SPOTIFY_TRACKS.slice(0, 6),
];

const CURATED_QUERIES = [
  { label: 'Referință Hi-Fi', query: 'Audiophile Jazz Acoustic Reference' },
  { label: 'Daft Punk · Electronic', query: 'Daft Punk Random Access Memories' },
  { label: 'Jazz & Vocal', query: 'Diana Krall Norah Jones' },
  { label: 'Classic Rock', query: 'Pink Floyd Dire Straits Fleetwood Mac' },
  { label: 'România Top', query: "Carla's Dreams Alternosfera Subcarpati" },
  { label: 'Deep House', query: 'Rufus Du Sol Ben Bohmer Lane 8' },
];

const NAV_TABS = [
  { id: 'home', label: 'Acasă', icon: Home },
  { id: 'library', label: 'Mediatecă', icon: Library },
  { id: 'flac', label: 'FLAC', icon: HardDrive },
  { id: 'discover', label: 'Descoperă', icon: Compass },
  { id: 'radio', label: 'Radio', icon: Radio },
] as const;

type HiFiTabId = (typeof NAV_TABS)[number]['id'] | 'nowplaying';

function generateDeterministicWaveform(seedStr: string, bars = 64): number[] {
  let hash = 2166136261;
  const text = seedStr || 'filmio-hifi';
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    const raw = (hash >>> 0) / 4294967295;
    const env = Math.sin(((i + 1) / (bars + 1)) * Math.PI);
    const val = Math.max(0.16, Math.min(1, 0.24 + raw * 0.62 * (0.55 + env * 0.55)));
    out.push(Number(val.toFixed(3)));
  }
  return out;
}

function localTrackToHiFiTrack(lt: LocalMusicTrack): HiFiTrack {
  return {
    id: lt.id,
    title: lt.title,
    artist: lt.artist,
    album: lt.album,
    cover: lt.coverUrl ? buildLocalLibraryAssetUrl(lt.coverUrl) : '',
    coverSmall: lt.coverUrl ? buildLocalLibraryAssetUrl(lt.coverUrl) : '',
    durationSec: lt.durationSec || 200,
    year: lt.year || 2024,
    genre: lt.genre || 'Lossless',
    fullAudioUrl: buildLocalTrackStreamPath(lt),
    localStreamPath: buildLocalTrackStreamPath(lt),
    codec: lt.codec,
    sampleRateHz: lt.sampleRateHz,
    bitDepth: lt.bitDepth,
    bitrateKbps: lt.bitrateKbps,
    isLossless: lt.isLossless,
  };
}

function trackToZoneSnapshot(track: HiFiTrack): AudioZoneTrackSnapshot {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist || 'Filmio',
    album: track.album || 'Filmio Hi-Fi',
    cover: track.cover || track.coverSmall,
    durationSec: track.durationSec || 200,
    videoId: track.videoId,
    fullAudioUrl: track.fullAudioUrl,
    streamUrl: track.localStreamPath,
    codec: track.codec,
    sampleRateHz: track.sampleRateHz,
    bitDepth: track.bitDepth,
    bitrateKbps: track.bitrateKbps,
    sourceLabel: track.localStreamPath?.startsWith('/api/music-library/torrents/stream/')
      ? 'FileList FLAC Stream'
      : track.localStreamPath
        ? 'QNAP FLAC Library'
        : 'Filmio M4A Core',
    isRadio: false,
  };
}

function zoneSnapshotToHiFiTrack(snap: AudioZoneTrackSnapshot): HiFiTrack {
  const isLocalStream =
    typeof snap.streamUrl === 'string' && snap.streamUrl.startsWith('/api/music-library/');
  const rawCover = snap.cover || '';
  const cover = rawCover.startsWith('/api/') ? buildLocalLibraryAssetUrl(rawCover) : rawCover;
  return {
    id: snap.id || `zone_${snap.artist}_${snap.title}`.replace(/\s+/g, '_'),
    title: snap.title || 'Filmio Track',
    artist: snap.artist || 'Filmio',
    album: snap.album || 'Filmio Hi-Fi',
    cover,
    coverSmall: cover,
    durationSec: snap.durationSec || 200,
    year: 2024,
    genre: snap.sourceLabel || 'Hi-Fi',
    videoId: snap.videoId,
    fullAudioUrl: snap.fullAudioUrl || snap.streamUrl || '',
    localStreamPath: isLocalStream ? snap.streamUrl : undefined,
    codec: snap.codec,
    sampleRateHz: snap.sampleRateHz,
    bitDepth: snap.bitDepth,
    bitrateKbps: snap.bitrateKbps,
    isLossless: Boolean(snap.codec && /flac|alac|wav|aiff|dsd/i.test(snap.codec)),
  };
}

/**
 * Generates an in-memory 1-second silent PCM WAV Blob URL (exact 0x80 zero-amplitude 8-bit mono).
 * Keeping this silent anchor playing while Sonos/Devialet streams over LAN unlocks macOS keyboard
 * media keys (F7/F8/F9), macOS Control Center Now Playing, AirPods tap, and iPad/iPhone Lock Screen controls.
 */
function createSilentMediaSessionWavUrl(): string {
  const sampleRate = 8000;
  const numSamples = sampleRate; // 1.0 second
  const buf = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buf);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true); // Byte rate
  view.setUint16(32, 1, true); // Block align
  view.setUint16(34, 8, true); // 8-bit unsigned
  writeStr(36, 'data');
  view.setUint32(40, numSamples, true);
  new Uint8Array(buf, 44).fill(128); // 0x80 = exact silence in unsigned 8-bit PCM
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

const HIFI_LAST_SESSION_KEY = 'filmio_hifi_last_session_v1';
const HIFI_ARC_QUALITY_KEY = 'filmio_hifi_arc_quality_v1';

type ArcStreamQuality = 'auto' | 'arc320' | 'lossless';

function readStoredArcQuality(): ArcStreamQuality {
  try {
    const raw = localStorage.getItem(HIFI_ARC_QUALITY_KEY);
    if (raw === 'arc320' || raw === 'lossless' || raw === 'auto') return raw;
  } catch {
    // ignore
  }
  return 'auto';
}

function shouldUseArc320ByDefault(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isMobileOrTablet = /iPhone|iPad|iPod|Android|Mobile/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|CriOS/i.test(ua);
  return isMobileOrTablet || isSafari;
}

/**
 * Safari on iPadOS, iOS, and macOS cannot reliably play raw `audio/flac` streams in HTML5 `<audio>`
 * (especially 24-bit/96kHz FLAC over HTTP Range). Detect Apple WebKit so local LAN playback on iPad
 * uses live server-side 320 kbps transcoding instead of hanging forever.
 */
function browserRequiresFlacTranscode(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isAppleIosOrIpad =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|CriOS|FxiOS/i.test(ua);
  if (isAppleIosOrIpad || isSafari) return true;
  try {
    const probe = document.createElement('audio');
    return probe.canPlayType('audio/flac') === '';
  } catch {
    return false;
  }
}

function readCachedHiFiSession(): { track: HiFiTrack; queue: HiFiTrack[] } | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = sessionStorage.getItem(HIFI_LAST_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { track?: HiFiTrack; queue?: HiFiTrack[] };
    if (!parsed?.track?.title) return null;
    const q = Array.isArray(parsed.queue) && parsed.queue.length > 0 ? parsed.queue : [parsed.track];
    return { track: parsed.track, queue: q };
  } catch {
    return null;
  }
}

export const HiFiRoonView: React.FC<HiFiRoonViewProps> = () => {
  const initialSessionRef = useRef<{ track: HiFiTrack; queue: HiFiTrack[] } | null>(
    readCachedHiFiSession()
  );
  const { zones, activeZoneId, coreAvailable, lanIp, isLoading: isZonesLoading } = useAudioZones(true);
  const { canInstall: canInstallHiFiPwa, promptInstall: handleInstallHiFiPwa } =
    usePwaInstallPrompt();
  const activeHardwareZone = useMemo(
    () =>
      activeZoneId !== LOCAL_AUDIO_ZONE_ID
        ? zones.find((z) => z.id === activeZoneId && z.online) || null
        : null,
    [zones, activeZoneId]
  );

  const [tab, setTab] = useState<HiFiTabId>('home');
  const [prevNonNowPlayingTab, setPrevNonNowPlayingTab] = useState<Exclude<HiFiTabId, 'nowplaying'>>('home');
  const [nowPlayingMode, setNowPlayingMode] = useState<RoonNowPlayingMode>('cover');
  const [signalPathOpen, setSignalPathOpen] = useState(false);
  const [queueDrawerOpen, setQueueDrawerOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [isZonesModalOpen, setIsZonesModalOpen] = useState(false);

  const [queue, setQueue] = useState<HiFiTrack[]>(
    () => initialSessionRef.current?.queue || REFERENCE_HIFI_TRACKS
  );
  const [currentTrack, setCurrentTrack] = useState<HiFiTrack>(
    () => initialSessionRef.current?.track || REFERENCE_HIFI_TRACKS[0]
  );
  const [activeRadioStation, setActiveRadioStation] = useState<Station | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isStartingPlay, setIsStartingPlay] = useState(false);
  const [playError, setPlayError] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [durationSec, setDurationSec] = useState(
    () => initialSessionRef.current?.track?.durationSec || REFERENCE_HIFI_TRACKS[0].durationSec || 200
  );

  // Persist current track & queue in sessionStorage so Cmd+R / Cmd+Shift+R never flashes Keith Don't Go!
  useEffect(() => {
    try {
      sessionStorage.setItem(
        HIFI_LAST_SESSION_KEY,
        JSON.stringify({ track: currentTrack, queue: queue.slice(0, 60) })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [currentTrack, queue]);
  const [localVolume, setLocalVolume] = useState(80);
  const [localMuted, setLocalMuted] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [isRepeat, setIsRepeat] = useState(false);
  const isShuffleRef = useRef(isShuffle);
  isShuffleRef.current = isShuffle;
  const isRepeatRef = useRef(isRepeat);
  isRepeatRef.current = isRepeat;
  const isRemoteHost = useMemo(() => !isDirectLocalHost(), []);
  const [arcQuality, setArcQuality] = useState<ArcStreamQuality>(() => readStoredArcQuality());
  const [isReconnectingArc, setIsReconnectingArc] = useState(false);
  const effectiveUseArc320 = useMemo(() => {
    if (!isRemoteHost) return false;
    if (arcQuality === 'arc320') return true;
    if (arcQuality === 'lossless') return false;
    return shouldUseArc320ByDefault();
  }, [isRemoteHost, arcQuality]);
  const handleCycleArcQuality = useCallback(() => {
    setArcQuality((prev) => {
      const next: ArcStreamQuality =
        prev === 'arc320' || (prev === 'auto' && shouldUseArc320ByDefault())
          ? 'lossless'
          : 'arc320';
      try {
        localStorage.setItem(HIFI_ARC_QUALITY_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);
  const handleReconnectArc = useCallback(async () => {
    setIsReconnectingArc(true);
    try {
      await retryProbeLocalBridge();
      await refreshAudioZones(true);
    } finally {
      setIsReconnectingArc(false);
    }
  }, []);
  const [activeSignalPath, setActiveSignalPath] = useState<SignalPathSummary>(() =>
    buildLocalDeviceSignalPath({
      title: REFERENCE_HIFI_TRACKS[0].title,
      isRemoteArc: !isDirectLocalHost(),
    })
  );

  const [searchInput, setSearchInput] = useState('');
  const [searchTracks, setSearchTracks] = useState<HiFiTrack[]>(REFERENCE_HIFI_TRACKS);
  const [isSearching, setIsSearching] = useState(false);

  const [radioStations, setRadioStations] = useState<Station[]>([]);
  const [isLoadingRadio, setIsLoadingRadio] = useState(false);

  // Synced Personal Music Library ("Mediateca mea") tied to active Filmio profile
  const [profiles] = useState<SmartTvProfile[]>(() => loadTvProfiles());
  const [activeProfileId, setActiveProfileId] = useState<string>(() => loadActiveProfileId());
  const [profileMusicState, setProfileMusicState] = useState<ProfileMusicSyncState>(() =>
    loadLocalProfileMusicState(loadActiveProfileId())
  );
  const [librarySubTab, setLibrarySubTab] = useState<'favorites' | 'recent' | 'artists'>('favorites');
  const [libraryFilter, setLibraryFilter] = useState('');

  useEffect(() => {
    let cancelled = false;
    setProfileMusicState(loadLocalProfileMusicState(activeProfileId));
    void pullAndMergeProfileMusicState(activeProfileId).then((merged) => {
      if (!cancelled && merged) {
        setProfileMusicState(merged);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeProfileId]);

  const handleSwitchProfile = useCallback((nextId: string) => {
    setActiveProfileId(nextId);
    saveActiveProfileId(nextId);
  }, []);

  const canonicalTrackKey = useCallback((t: { id?: string; artist?: string; title?: string }) => {
    const a = String(t.artist || '').toLowerCase().trim();
    const ti = String(t.title || '').toLowerCase().trim();
    return a && ti ? `${a}::${ti}` : String(t.id || '');
  }, []);

  const likedKeySet = useMemo(() => {
    const s = new Set<string>();
    for (const t of profileMusicState.likedTracks || []) {
      if (t.id) s.add(String(t.id));
      const k = canonicalTrackKey(t);
      if (k) s.add(k);
    }
    return s;
  }, [profileMusicState.likedTracks, canonicalTrackKey]);

  const isTrackLiked = useCallback(
    (trk: { id?: string; artist?: string; title?: string } | null | undefined): boolean => {
      if (!trk) return false;
      if (trk.id && likedKeySet.has(String(trk.id))) return true;
      const k = canonicalTrackKey(trk);
      return Boolean(k && likedKeySet.has(k));
    },
    [likedKeySet, canonicalTrackKey]
  );

  const handleToggleFavoriteTrack = useCallback(
    (trk: HiFiTrack) => {
      const now = Date.now();
      const key = canonicalTrackKey(trk);
      setProfileMusicState((prev) => {
        const already =
          prev.likedTracks.some(
            (x) => x.id === trk.id || (key && canonicalTrackKey(x) === key)
          );
        const nextRemoved = { ...(prev.removedMap || {}) };
        let nextLiked: SyncedMusicTrack[];
        if (already) {
          nextLiked = prev.likedTracks.filter(
            (x) => x.id !== trk.id && (!key || canonicalTrackKey(x) !== key)
          );
          if (trk.id) nextRemoved[String(trk.id)] = now;
          if (key) nextRemoved[key] = now;
        } else {
          if (trk.id) delete nextRemoved[String(trk.id)];
          if (key) delete nextRemoved[key];
          const entry: SyncedMusicTrack = {
            ...trk,
            likedAt: now,
          };
          nextLiked = [entry, ...prev.likedTracks];
        }
        const updated: ProfileMusicSyncState = {
          ...prev,
          updatedAt: now,
          likedTracks: nextLiked,
          removedMap: nextRemoved,
        };
        saveLocalProfileMusicState(activeProfileId, updated);
        void pushProfileMusicState(activeProfileId, updated, { force: true });
        return updated;
      });
    },
    [activeProfileId, canonicalTrackKey]
  );

  const recordRecentPlayedTrack = useCallback(
    (trk: HiFiTrack) => {
      if (trk.localStreamPath?.startsWith('/api/music-library/torrents/stream/')) return;
      const now = Date.now();
      const key = canonicalTrackKey(trk);
      setProfileMusicState((prev) => {
        const filtered = (prev.recentTracks || []).filter(
          (x) => x.id !== trk.id && (!key || canonicalTrackKey(x) !== key)
        );
        const nextRecent: SyncedMusicTrack[] = [{ ...trk, playedAt: now }, ...filtered].slice(
          0,
          50
        );
        const updated: ProfileMusicSyncState = {
          ...prev,
          updatedAt: now,
          recentTracks: nextRecent,
        };
        saveLocalProfileMusicState(activeProfileId, updated);
        return updated;
      });
    },
    [activeProfileId, canonicalTrackKey]
  );

  const myLibraryArtists = useMemo(() => {
    const map = new Map<string, { name: string; count: number; cover: string }>();
    for (const t of profileMusicState.likedTracks || []) {
      const name = String(t.artist || '').trim();
      if (!name) continue;
      const norm = name.toLowerCase();
      const existing = map.get(norm);
      if (existing) {
        existing.count += 1;
        if (!existing.cover && (t.coverSmall || t.cover)) {
          existing.cover = t.coverSmall || t.cover || '';
        }
      } else {
        map.set(norm, { name, count: 1, cover: t.coverSmall || t.cover || '' });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [profileMusicState.likedTracks]);

  const [artistProfile, setArtistProfile] = useState<HiFiArtistExplorerData | null>(null);
  const [isLoadingEncyclopedia, setIsLoadingEncyclopedia] = useState(false);
  const [coverBroken, setCoverBroken] = useState(false);

  // Roon-style drill-down navigation stack (Artist <-> Album <-> Similar Artist)
  const [explorerStack, setExplorerStack] = useState<HiFiExplorerTarget[]>([]);
  const [flacInitialQuery, setFlacInitialQuery] = useState<string>('');
  const [pendingFlacTorrent, setPendingFlacTorrent] = useState<{
    item: FlacTorrentItem;
    coverUrl?: string;
    fromHome?: boolean;
  } | null>(null);
  const activeExplorerTarget =
    explorerStack.length > 0 ? explorerStack[explorerStack.length - 1] : null;

  const openArtistExplorer = useCallback(
    (artistName: string, hints?: { albumHint?: string; trackTitleHint?: string; genreHint?: string }) => {
      const clean = artistName.trim();
      if (!clean) return;
      setExplorerStack((prev) => [
        ...prev.slice(-8),
        {
          kind: 'artist',
          artistName: clean,
          albumHint: hints?.albumHint,
          trackTitleHint: hints?.trackTitleHint,
          genreHint: hints?.genreHint,
        },
      ]);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const openAlbumExplorer = useCallback(
    (album: {
      artistName: string;
      albumName: string;
      collectionId?: number;
      fallbackCover?: string;
      fallbackYear?: number;
    }) => {
      if (!album.albumName.trim()) return;
      setExplorerStack((prev) => [
        ...prev.slice(-8),
        {
          kind: 'album',
          artistName: album.artistName.trim(),
          albumName: album.albumName.trim(),
          collectionId: album.collectionId,
          fallbackCover: album.fallbackCover,
          fallbackYear: album.fallbackYear,
        },
      ]);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handlePopExplorer = useCallback(() => {
    setExplorerStack((prev) => prev.slice(0, -1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectNavTab = useCallback((nextTab: HiFiTabId) => {
    setExplorerStack([]);
    setSignalPathOpen(false);
    setProfileMenuOpen(false);
    if (nextTab === 'flac') setFlacInitialQuery('');
    if (nextTab !== 'nowplaying') {
      setPrevNonNowPlayingTab(nextTab);
    }
    setTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openNowPlaying = useCallback(
    (mode: RoonNowPlayingMode = 'cover') => {
      setExplorerStack([]);
      setSignalPathOpen(false);
      setQueueDrawerOpen(false);
      setNowPlayingMode(mode);
      if (tab !== 'nowplaying') {
        setPrevNonNowPlayingTab(tab);
      }
      setTab('nowplaying');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [tab]
  );

  const handleSearchFlacFromExplorer = useCallback((query: string) => {
    setFlacInitialQuery(query);
    setExplorerStack([]);
    setTab('flac');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mediaSessionAnchorRef = useRef<HTMLAudioElement | null>(null);
  const silentAnchorUrlRef = useRef<string | null>(null);
  const playSeqRef = useRef(0);
  const lastZonePlayStartMsRef = useRef(0);
  const warmedTrackKeysRef = useRef<Set<string>>(new Set());
  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const activeRadioRef = useRef(activeRadioStation);
  activeRadioRef.current = activeRadioStation;
  const elapsedRef = useRef(elapsedSec);
  elapsedRef.current = elapsedSec;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  // Prepare silent WAV anchor URL once for OS MediaSession (macOS F7/F8/F9 + iPad/iPhone Lock Screen while on Sonos)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = createSilentMediaSessionWavUrl();
    silentAnchorUrlRef.current = url;
    if (mediaSessionAnchorRef.current) {
      mediaSessionAnchorRef.current.src = url;
      mediaSessionAnchorRef.current.volume = 0.01;
    }
    return () => {
      if (mediaSessionAnchorRef.current) {
        mediaSessionAnchorRef.current.pause();
        mediaSessionAnchorRef.current.removeAttribute('src');
      }
      URL.revokeObjectURL(url);
      silentAnchorUrlRef.current = null;
    };
  }, []);

  const armMediaSessionAnchor = useCallback(() => {
    const anchor = mediaSessionAnchorRef.current;
    if (!anchor) return;
    if (!anchor.getAttribute('src') && silentAnchorUrlRef.current) {
      anchor.src = silentAnchorUrlRef.current;
    }
    anchor.volume = 0.01;
    if (anchor.paused) {
      void anchor.play().catch(() => {
        // Will auto-arm on next user tap/key gesture
      });
    }
  }, []);

  const releaseMediaSessionAnchor = useCallback(() => {
    const anchor = mediaSessionAnchorRef.current;
    if (anchor && !anchor.paused) {
      anchor.pause();
    }
  }, []);

  useEffect(() => {
    if (!coreAvailable || !currentTrack || activeRadioStation || currentTrack.localStreamPath) {
      return;
    }
    const key = currentTrack.id || `${currentTrack.artist}:${currentTrack.title}`;
    if (warmedTrackKeysRef.current.has(key)) return;
    warmedTrackKeysRef.current.add(key);
    const controller = new AbortController();
    const audioUrl =
      currentTrack.fullAudioUrl && currentTrack.fullAudioUrl.startsWith('/api/youtube/audio')
        ? buildLocalLibraryAssetUrl(currentTrack.fullAudioUrl)
        : buildDirectFullAudioUrl(currentTrack, 0);
    const prefetchUrl = `${audioUrl}${audioUrl.includes('?') ? '&' : '?'}prefetch=1`;
    void fetch(prefetchUrl, { cache: 'no-store', signal: controller.signal }).catch(() => {
      // Allow retry if transient error
      warmedTrackKeysRef.current.delete(key);
    });
    return () => {
      controller.abort();
    };
  }, [coreAvailable, currentTrack, activeRadioStation]);

  useEffect(() => {
    document.title = currentTrack
      ? `${isPlaying ? '▶ ' : ''}${currentTrack.title} — Filmio Hi-Fi`
      : 'Filmio Hi-Fi';
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (!currentTrack || activeRadioStation) {
      setArtistProfile(null);
      return;
    }
    let cancelled = false;
    setIsLoadingEncyclopedia(true);
    void loadArtistExplorerData(currentTrack.artist, {
      albumHint: currentTrack.album,
      trackTitleHint: currentTrack.title,
      genreHint: currentTrack.genre,
    })
      .then((data) => {
        if (!cancelled) setArtistProfile(data);
      })
      .catch(() => {
        if (!cancelled) setArtistProfile(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingEncyclopedia(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentTrack, activeRadioStation]);

  const radioLoadedRef = useRef(false);
  const [radioReloadTick, setRadioReloadTick] = useState(0);
  useEffect(() => {
    if (tab !== 'radio' || radioLoadedRef.current) return;
    let cancelled = false;
    setIsLoadingRadio(true);
    void fetchStationsByCountry('RO', false)
      .then((list: Station[]) => {
        if (!cancelled && Array.isArray(list) && list.length > 0) {
          radioLoadedRef.current = true;
          setRadioStations(list.slice(0, 60));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingRadio(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, radioReloadTick]);

  useEffect(() => {
    if (!activeHardwareZone) return;
    let cancelled = false;
    const syncOnce = async () => {
      const live = await pollAudioZoneState(activeHardwareZone.id);
      if (cancelled || !live) return;
      const withinStartupGrace = Date.now() - lastZonePlayStartMsRef.current < 4500;
      if (live.transportState === 'PLAYING') {
        setIsPlaying(true);
      } else if (
        !withinStartupGrace &&
        (live.transportState === 'PAUSED' || live.transportState === 'STOPPED')
      ) {
        setIsPlaying(false);
      }
      if (!withinStartupGrace && typeof live.elapsedSec === 'number' && live.elapsedSec >= 0) {
        setElapsedSec((prev) => {
          const remoteSec = live.elapsedSec;
          // Never snap back to 0:00 while hardware is actively playing past 3s (transient UPnP timeout protection)
          if (live.transportState === 'PLAYING' && remoteSec === 0 && prev > 3) {
            return prev;
          }
          // Avoid 1-2s backward micro-jitter between local 1s tick and 3.5s hardware poll latency
          if (live.transportState === 'PLAYING' && remoteSec < prev && prev - remoteSec <= 2) {
            return prev;
          }
          return remoteSec;
        });
      }
      if (typeof live.durationSec === 'number' && live.durationSec > 0) {
        setDurationSec(live.durationSec);
      }
      if (live.signalPath) {
        setActiveSignalPath(live.signalPath);
      }
      // True Multi-Device Roon Remote Sync: mirror track + queue started from another device (MacBook <-> iPad)
      if (!withinStartupGrace && live.currentTrack && live.currentTrack.title) {
        if (live.currentTrack.isRadio) {
          if (
            !activeRadioRef.current ||
            activeRadioRef.current.name !== live.currentTrack.title
          ) {
            setActiveRadioStation({
              stationuuid: live.currentTrack.id || `remote_${live.currentTrack.title}`,
              name: live.currentTrack.title,
              url: live.currentTrack.streamUrl || '',
              url_resolved: live.currentTrack.streamUrl || '',
              favicon: live.currentTrack.cover || '',
              country: live.currentTrack.artist || 'Radio Live',
              tags: live.currentTrack.album || 'Radio Live',
              codec: live.currentTrack.codec || 'MP3',
              bitrate: live.currentTrack.bitrateKbps || 128,
            } as Station);
          }
        } else {
          if (activeRadioRef.current) setActiveRadioStation(null);
          const remoteTrack = zoneSnapshotToHiFiTrack(live.currentTrack);
          const cur = currentTrackRef.current;
          const isDifferentTrack =
            (remoteTrack.id && cur.id !== remoteTrack.id) ||
            cur.title !== remoteTrack.title ||
            cur.artist !== remoteTrack.artist;
          if (isDifferentTrack) {
            setCurrentTrack(remoteTrack);
          } else if (!cur.cover && remoteTrack.cover) {
            setCurrentTrack((prev) => ({
              ...prev,
              cover: remoteTrack.cover,
              coverSmall: remoteTrack.cover,
            }));
          }
        }
      }
      if (!withinStartupGrace && Array.isArray(live.queue) && live.queue.length > 0) {
        const remoteQueue = live.queue.map(zoneSnapshotToHiFiTrack);
        const curQ = queueRef.current;
        const queueChanged =
          remoteQueue.length !== curQ.length ||
          remoteQueue[0]?.id !== curQ[0]?.id ||
          remoteQueue[remoteQueue.length - 1]?.id !== curQ[curQ.length - 1]?.id;
        if (queueChanged) {
          setQueue(remoteQueue);
        }
      }
    };
    void syncOnce();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncOnce();
      }
    }, 3500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeHardwareZone?.id]);

  useEffect(() => {
    if (!activeHardwareZone || !isPlaying || activeRadioStation) return;
    const tick = window.setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        return durationSec > 0 ? Math.min(durationSec, next) : next;
      });
    }, 1000);
    return () => window.clearInterval(tick);
  }, [activeHardwareZone, isPlaying, activeRadioStation, durationSec]);

  const stopLocalAudio = useCallback(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
  }, []);

  const playTrack = useCallback(
    async (
      track: HiFiTrack,
      nextQueue?: HiFiTrack[],
      options?: { startSec?: number; overrideZoneId?: string }
    ) => {
      const seq = ++playSeqRef.current;
      const targetZoneId = options?.overrideZoneId ?? activeZoneId;
      const hwZone =
        targetZoneId !== LOCAL_AUDIO_ZONE_ID
          ? zones.find((z) => z.id === targetZoneId && z.online) || null
          : null;

      setPlayError(null);
      setActiveRadioStation(null);
      setCurrentTrack(track);
      recordRecentPlayedTrack(track);
      // Guarantee a continuous multi-track queue so playback ALWAYS keeps going track after track
      const baseQueue =
        nextQueue && nextQueue.length > 0
          ? nextQueue
          : queueRef.current.length > 0
            ? queueRef.current
            : [track];
      let resolvedQueue = baseQueue;
      if (resolvedQueue.length <= 1) {
        const pool =
          (profileMusicState.likedTracks as HiFiTrack[] | undefined)?.length
            ? (profileMusicState.likedTracks as HiFiTrack[])
            : REFERENCE_HIFI_TRACKS;
        const extras = pool.filter((t) => t.id !== track.id).slice(0, 40);
        resolvedQueue = [track, ...extras];
      }
      if (nextQueue && nextQueue.length > 0) {
        setQueue(resolvedQueue);
      } else if (queueRef.current.length <= 1 && resolvedQueue.length > 1) {
        setQueue(resolvedQueue);
      }
      const startAt = Math.max(0, Math.floor(options?.startSec || 0));
      setElapsedSec(startAt);
      setDurationSec(track.durationSec || 200);

      if (hwZone) {
        stopLocalAudio();
        armMediaSessionAnchor();
        lastZonePlayStartMsRef.current = Date.now();
        setIsStartingPlay(true);
        try {
          const queueToSync = resolvedQueue.slice(0, 150).map(trackToZoneSnapshot);
          const result = await playTrackOnAudioZone(
            hwZone.id,
            trackToZoneSnapshot(track),
            startAt,
            queueToSync,
            { shuffle: isShuffleRef.current, repeat: isRepeatRef.current }
          );
          if (playSeqRef.current !== seq) return;
          setIsPlaying(true);
          setActiveSignalPath(result.signalPath);
          if (result.durationSec > 0) setDurationSec(result.durationSec);
        } catch (err) {
          if (playSeqRef.current !== seq) return;
          setIsPlaying(false);
          setPlayError(
            err instanceof Error
              ? err.message
              : 'Nu am putut porni redarea pe zona selectată.'
          );
        } finally {
          if (playSeqRef.current === seq) setIsStartingPlay(false);
        }
        return;
      }

      const el = audioRef.current;
      if (!el) return;
      setIsStartingPlay(true);
      const isFlacLikeLocal = Boolean(
        track.localStreamPath &&
          (!track.codec || /flac|alac|wav|aiff|dsd/i.test(track.codec) || /\.flac$/i.test(track.localStreamPath))
      );
      const needsSafariTranscode = browserRequiresFlacTranscode();
      const transcodeArc320 = Boolean(
        isFlacLikeLocal && (needsSafariTranscode || (isRemoteHost && effectiveUseArc320))
      );
      const isTorrentFlacStream = Boolean(
        track.localStreamPath?.startsWith('/api/music-library/torrents/stream/')
      );
      const buildTorrentFallbackUrl = () => {
        const q = `${track.artist || ''} - ${track.title || ''} Official Audio`.trim();
        return buildLocalLibraryAssetUrl(
          `/api/youtube/audio?q=${encodeURIComponent(q)}&dur=${Math.max(60, Math.round(track.durationSec || 240))}`
        );
      };
      setActiveSignalPath(
        buildLocalDeviceSignalPath({
          title: track.title,
          codec: track.codec,
          sampleRateHz: track.sampleRateHz,
          bitDepth: track.bitDepth,
          bitrateKbps: track.bitrateKbps,
          isRemoteArc: isRemoteHost && coreAvailable,
          arcTranscoded320: transcodeArc320,
          sourceLabel: isTorrentFlacStream
            ? 'FileList FLAC Stream'
            : track.localStreamPath
              ? 'QNAP FLAC Library'
              : 'Filmio M4A Core',
        })
      );
      try {
        el.src = track.localStreamPath
          ? buildArcTrackStreamUrl(track.localStreamPath, {
              arc320: transcodeArc320,
              startSec: transcodeArc320 ? startAt : 0,
            })
          : track.fullAudioUrl && track.fullAudioUrl.startsWith('/api/youtube/audio')
            ? buildLocalLibraryAssetUrl(track.fullAudioUrl)
            : buildDirectFullAudioUrl(track, 0);
        el.volume = localMuted ? 0 : localVolume / 100;
        if (startAt > 1 && !transcodeArc320) {
          const seekOnce = () => {
            try {
              el.currentTime = startAt;
            } catch {
              // ignore
            }
          };
          el.addEventListener('loadedmetadata', seekOnce, { once: true });
        }
        await el.play();
        if (playSeqRef.current === seq) setIsPlaying(true);
      } catch (err) {
        if (playSeqRef.current === seq) {
          const isAbort =
            (err instanceof DOMException && err.name === 'AbortError') ||
            (err instanceof Error &&
              (err.name === 'AbortError' || /interrupted by a call to pause/i.test(err.message)));
          // If a FileList FLAC torrent's seeders timed out (504) or Safari rejected it, seamlessly play the same track via Filmio Core M4A!
          if (!isAbort && isTorrentFlacStream) {
            try {
              el.src = buildTorrentFallbackUrl();
              setActiveSignalPath(
                buildLocalDeviceSignalPath({
                  title: track.title,
                  codec: 'AAC-LC',
                  sampleRateHz: 44100,
                  bitrateKbps: 256,
                  isRemoteArc: isRemoteHost && coreAvailable,
                  sourceLabel: 'Filmio Core (Fallback FLAC)',
                })
              );
              await el.play();
              if (playSeqRef.current === seq) setIsPlaying(true);
              return;
            } catch {
              // fall through to clean error display
            }
          }
          setIsPlaying(false);
          if (!isAbort) {
            setPlayError(
              err instanceof Error ? err.message : 'Redarea locală a fost blocată de browser.'
            );
          }
        }
      } finally {
        if (playSeqRef.current === seq) setIsStartingPlay(false);
      }
    },
    [
      activeZoneId,
      zones,
      stopLocalAudio,
      localMuted,
      localVolume,
      recordRecentPlayedTrack,
      isRemoteHost,
      coreAvailable,
      effectiveUseArc320,
      profileMusicState.likedTracks,
    ]
  );

  const playRadioStation = useCallback(
    async (station: Station, overrideZoneId?: string) => {
      const seq = ++playSeqRef.current;
      const targetZoneId = overrideZoneId ?? activeZoneId;
      const hwZone =
        targetZoneId !== LOCAL_AUDIO_ZONE_ID
          ? zones.find((z) => z.id === targetZoneId && z.online) || null
          : null;

      setPlayError(null);
      setActiveRadioStation(station);
      setElapsedSec(0);
      setDurationSec(0);

      const streamUrl = station.url_resolved || station.url;
      if (hwZone) {
        stopLocalAudio();
        armMediaSessionAnchor();
        lastZonePlayStartMsRef.current = Date.now();
        setIsStartingPlay(true);
        try {
          const res = await playTrackOnAudioZone(hwZone.id, {
            id: `radio_${station.stationuuid}`,
            title: station.name,
            artist: station.country || 'Radio Live',
            album: station.tags || 'Radio Live',
            cover: station.favicon || undefined,
            durationSec: 0,
            isRadio: true,
            streamUrl,
            codec: station.codec || 'MP3',
            bitrateKbps: station.bitrate || 128,
            sourceLabel: 'Radio Live',
          });
          if (playSeqRef.current !== seq) return;
          setIsPlaying(true);
          setActiveSignalPath(res.signalPath);
        } catch (err) {
          if (playSeqRef.current !== seq) return;
          setIsPlaying(false);
          setPlayError(
            err instanceof Error ? err.message : 'Eroare la redarea postului radio.'
          );
        } finally {
          if (playSeqRef.current === seq) setIsStartingPlay(false);
        }
        return;
      }

      const el = audioRef.current;
      if (!el) return;
      setIsStartingPlay(true);
      setActiveSignalPath(
        buildLocalDeviceSignalPath({
          title: station.name,
          isRadio: true,
          codec: station.codec || 'MP3',
          bitrateKbps: station.bitrate,
        })
      );
      try {
        el.src = streamUrl;
        el.volume = localMuted ? 0 : localVolume / 100;
        await el.play();
        if (playSeqRef.current === seq) setIsPlaying(true);
      } catch (err) {
        if (playSeqRef.current === seq) {
          setIsPlaying(false);
          setPlayError(
            err instanceof Error ? err.message : 'Nu am putut porni postul radio.'
          );
        }
      } finally {
        if (playSeqRef.current === seq) setIsStartingPlay(false);
      }
    },
    [
      activeZoneId,
      zones,
      stopLocalAudio,
      localMuted,
      localVolume,
      recordRecentPlayedTrack,
      isRemoteHost,
      coreAvailable,
      effectiveUseArc320,
      profileMusicState.likedTracks,
    ]
  );

  const handleSelectZone = useCallback(
    async (nextZoneId: string) => {
      const prevZoneId = activeZoneId;
      setActiveAudioZoneId(nextZoneId);
      setPlayError(null);
      if (prevZoneId === nextZoneId) return;

      const prevZone = zones.find((z) => z.id === prevZoneId);
      if (prevZoneId === LOCAL_AUDIO_ZONE_ID) {
        stopLocalAudio();
      } else if (prevZone?.transportState === 'PLAYING' || isPlayingRef.current) {
        void sendAudioZoneTransport(prevZoneId, 'pause').catch(() => {});
      }

      if (isPlayingRef.current) {
        if (activeRadioRef.current) {
          void playRadioStation(activeRadioRef.current, nextZoneId);
        } else if (currentTrackRef.current) {
          void playTrack(currentTrackRef.current, undefined, {
            startSec: Math.floor(elapsedRef.current || 0),
            overrideZoneId: nextZoneId,
          });
        }
      } else if (nextZoneId === LOCAL_AUDIO_ZONE_ID) {
        releaseMediaSessionAnchor();
        const trk = currentTrackRef.current;
        if (activeRadioRef.current) {
          setActiveSignalPath(
            buildLocalDeviceSignalPath({
              title: activeRadioRef.current.name,
              isRadio: true,
              codec: activeRadioRef.current.codec || 'MP3',
              bitrateKbps: activeRadioRef.current.bitrate,
            })
          );
        } else if (trk) {
          setActiveSignalPath(
            buildLocalDeviceSignalPath({
              title: trk.title,
              codec: trk.codec,
              sampleRateHz: trk.sampleRateHz,
              bitDepth: trk.bitDepth,
              bitrateKbps: trk.bitrateKbps,
              sourceLabel: trk.localStreamPath?.startsWith('/api/music-library/torrents/stream/')
                ? 'FileList FLAC Stream'
                : trk.localStreamPath
                  ? 'QNAP FLAC Library'
                  : 'Filmio M4A Core',
            })
          );
        }
      } else {
        const targetHw = zones.find((z) => z.id === nextZoneId);
        if (targetHw?.signalPath) {
          setActiveSignalPath(targetHw.signalPath);
        }
      }
    },
    [
      activeZoneId,
      zones,
      stopLocalAudio,
      releaseMediaSessionAnchor,
      playRadioStation,
      playTrack,
    ]
  );

  const handleTogglePlayPause = useCallback(async () => {
    setPlayError(null);
      if (activeHardwareZone) {
        try {
          if (isPlaying) {
            await sendAudioZoneTransport(activeHardwareZone.id, 'pause');
            setIsPlaying(false);
            releaseMediaSessionAnchor();
          } else if (activeHardwareZone.currentTrack) {
            armMediaSessionAnchor();
            await sendAudioZoneTransport(activeHardwareZone.id, 'play');
            setIsPlaying(true);
          } else if (activeRadioStation) {
            await playRadioStation(activeRadioStation, activeHardwareZone.id);
          } else {
            await playTrack(currentTrack, undefined, { startSec: elapsedSec });
          }
        } catch (err) {
          setPlayError(err instanceof Error ? err.message : 'Eroare control zonă.');
        }
        return;
      }

    const el = audioRef.current;
    if (!el) return;
    if (!el.getAttribute('src')) {
      if (activeRadioStation) {
        await playRadioStation(activeRadioStation, LOCAL_AUDIO_ZONE_ID);
      } else {
        await playTrack(currentTrack, undefined, { startSec: elapsedSec });
      }
      return;
    }
    if (el.paused) {
      await el.play().catch(() => {});
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }, [
    activeHardwareZone,
    isPlaying,
    activeRadioStation,
    playRadioStation,
    playTrack,
    currentTrack,
    elapsedSec,
  ]);

  const handleNextTrack = useCallback(() => {
    if (queue.length === 0) return;
    const curIdx = queue.findIndex(
      (t) =>
        t.id === currentTrack.id ||
        (t.title === currentTrack.title && (t.artist || '') === (currentTrack.artist || ''))
    );
    if (isShuffle && queue.length > 1) {
      const rest = curIdx >= 0 ? queue.filter((_, idx) => idx !== curIdx) : queue;
      const pick = rest[Math.floor(Math.random() * rest.length)] || queue[0];
      void playTrack(pick);
      return;
    }
    const next = curIdx >= 0 ? queue[(curIdx + 1) % queue.length] || queue[0] : queue[0];
    void playTrack(next);
  }, [queue, isShuffle, currentTrack.id, currentTrack.title, currentTrack.artist, playTrack]);

  const handlePrevTrack = useCallback(() => {
    if (queue.length === 0) return;
    if (elapsedSec > 5 && !activeRadioStation) {
      if (activeHardwareZone) {
        void sendAudioZoneTransport(activeHardwareZone.id, 'seek', 0);
      } else if (audioRef.current) {
        audioRef.current.currentTime = 0;
      }
      setElapsedSec(0);
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    const prev = queue[idx <= 0 ? queue.length - 1 : idx - 1] || queue[0];
    void playTrack(prev);
  }, [queue, elapsedSec, activeRadioStation, activeHardwareZone, currentTrack.id, playTrack]);

  const handleSeek = useCallback(
    (targetSec: number) => {
      if (activeRadioStation || durationSec <= 0) return;
      const clamped = Math.max(0, Math.min(durationSec, Math.floor(targetSec)));
      setElapsedSec(clamped);
      if (activeHardwareZone) {
        void sendAudioZoneTransport(activeHardwareZone.id, 'seek', clamped).catch(() => {});
      } else if (audioRef.current && audioRef.current.getAttribute('src')) {
        const curSrc = audioRef.current.currentSrc || audioRef.current.getAttribute('src') || '';
        const trk = currentTrackRef.current;
        if (
          curSrc.includes('arc=320') &&
          trk?.localStreamPath?.startsWith('/api/music-library/stream/')
        ) {
          audioRef.current.src = buildArcTrackStreamUrl(trk.localStreamPath, {
            arc320: true,
            startSec: clamped,
          });
          void audioRef.current.play().catch(() => {});
        } else {
          audioRef.current.currentTime = clamped;
        }
      }
    },
    [activeRadioStation, durationSec, activeHardwareZone]
  );

  const handleSearchMusic = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q) return;
    setIsSearching(true);
    try {
      const res = await fetch(
        `/api/youtube/music-catalog?q=${encodeURIComponent(q)}&country=RO&limit=30`
      );
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; tracks?: HiFiTrack[] };
        if (data.ok && Array.isArray(data.tracks) && data.tracks.length > 0) {
          setSearchTracks(data.tracks);
          setIsSearching(false);
          return;
        }
      }
    } catch {
      // fallback below
    }
    try {
      const itRes = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&country=RO&media=music&entity=song&limit=25`
      );
      if (itRes.ok) {
        const d = (await itRes.json()) as { results?: Array<Record<string, unknown>> };
        const mapped: HiFiTrack[] = (d.results || [])
          .filter((r) => r.trackName && r.artistName)
          .map((item, idx) => {
            const art = String(item.artworkUrl100 || '');
            const cover = art ? art.replace(/\d+x\d+bb/, '1000x1000bb') : '';
            const durSec = Math.max(
              45,
              Math.round((Number(item.trackTimeMillis) || 200000) / 1000)
            );
            const audioQuery = `${item.artistName} - ${item.trackName} Official Audio`;
            return {
              id: `hifi_it_${item.trackId || idx}`,
              title: String(item.trackName),
              artist: String(item.artistName),
              album: String(item.collectionName || item.trackName),
              cover,
              coverSmall: art,
              durationSec: durSec,
              year: item.releaseDate
                ? Number(String(item.releaseDate).slice(0, 4)) || 2024
                : 2024,
              genre: String(item.primaryGenreName || 'Music'),
              fullAudioUrl: `/api/youtube/audio?q=${encodeURIComponent(audioQuery)}&dur=${durSec}`,
            };
          });
        if (mapped.length > 0) setSearchTracks(mapped);
      }
    } finally {
      setIsSearching(false);
    }
  }, []);

  const waveformBars = useMemo(
    () =>
      generateDeterministicWaveform(
        activeRadioStation
          ? activeRadioStation.stationuuid
          : `${currentTrack.id}_${currentTrack.title}`,
        64
      ),
    [activeRadioStation, currentTrack.id, currentTrack.title]
  );

  const progressRatio =
    !activeRadioStation && durationSec > 0
      ? Math.max(0, Math.min(1, elapsedSec / durationSec))
      : 0;

  const displayTitle = activeRadioStation ? activeRadioStation.name : currentTrack.title;
  const displaySubtitle = activeRadioStation
    ? `${activeRadioStation.country || 'Radio Live'}${activeRadioStation.bitrate ? ` · ${activeRadioStation.bitrate} kbps` : ''}`
    : `${currentTrack.artist} — ${currentTrack.album}${currentTrack.year ? ` (${currentTrack.year})` : ''}`;
  const displayCover = activeRadioStation
    ? activeRadioStation.favicon || ''
    : currentTrack.localStreamPath
      ? currentTrack.cover?.startsWith('/api/')
        ? buildLocalLibraryAssetUrl(currentTrack.cover)
        : currentTrack.cover || ''
      : proxyMusicCover(currentTrack.cover || currentTrack.coverSmall || '');

  useEffect(() => {
    setCoverBroken(false);
  }, [displayCover]);

  // Safety-net album artwork backfill: if a playing track (e.g. FLAC stream or local file without tags)
  // lacks cover art or its cover failed to load, fetch a verified 1000x1000 cover once and populate Player + Queue.
  const coverBackfillTriedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (activeRadioStation) return;
    const needsCover = !currentTrack.cover || coverBroken;
    if (!needsCover || (!currentTrack.artist && !currentTrack.album)) return;
    const attemptKey = `${currentTrack.id}::${coverBroken ? 'broken' : 'empty'}`;
    if (coverBackfillTriedRef.current.has(attemptKey)) return;
    coverBackfillTriedRef.current.add(attemptKey);

    let cancelled = false;
    void resolveVerifiedAlbumCover(currentTrack.artist, currentTrack.album || currentTrack.title)
      .then((resolved) => {
        if (cancelled || !resolved || resolved === currentTrack.cover) return;
        setCurrentTrack((prev) =>
          prev.id === currentTrack.id
            ? { ...prev, cover: resolved, coverSmall: resolved }
            : prev
        );
        setQueue((prev) =>
          prev.map((q) =>
            q.artist === currentTrack.artist && q.album === currentTrack.album && (!q.cover || q.cover === currentTrack.cover)
              ? { ...q, cover: resolved, coverSmall: resolved }
              : q
          )
        );
      })
      .catch(() => {
        // ignore
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeRadioStation,
    coverBroken,
    currentTrack.id,
    currentTrack.artist,
    currentTrack.album,
    currentTrack.title,
    currentTrack.cover,
  ]);

  const signalDotColor = getSignalGradeColor(activeSignalPath.grade);
  const effectiveVolume = activeHardwareZone ? activeHardwareZone.volume : localVolume;
  const effectiveMuted = activeHardwareZone ? activeHardwareZone.muted : localMuted;
  const activeZoneLabel = activeHardwareZone ? activeHardwareZone.name : 'Acest dispozitiv';

  const pipTrack = useMemo<SpotifyTrackItem>(
    () =>
      activeRadioStation
        ? {
            id: activeRadioStation.stationuuid || `radio_${activeRadioStation.name}`,
            title: activeRadioStation.name,
            artist: activeRadioStation.country || 'Radio Live',
            album: activeZoneLabel,
            cover: displayCover || '',
            coverSmall: displayCover || '',
            durationSec: 0,
            year: new Date().getFullYear(),
            genre: activeRadioStation.codec || 'Radio Live',
            fullAudioUrl: activeRadioStation.url_resolved || activeRadioStation.url || '',
          }
        : {
            ...currentTrack,
            cover: displayCover || currentTrack.cover || '',
            coverSmall: displayCover || currentTrack.coverSmall || currentTrack.cover || '',
          },
    [activeRadioStation, activeZoneLabel, currentTrack, displayCover]
  );

  const handleToggleMiniPlayer = useCallback(() => {
    void toggleMusicPip(pipTrack);
  }, [pipTrack]);

  // Keep silent MediaSession anchor running while a hardware zone (Sonos/Devialet) plays so macOS
  // keyboard media keys (F7/F8/F9), Control Center Now Playing, AirPods, and iPad/iPhone Lock Screen work!
  useEffect(() => {
    if (activeHardwareZone && isPlaying) {
      armMediaSessionAnchor();
      const onGesture = () => armMediaSessionAnchor();
      window.addEventListener('pointerdown', onGesture, { passive: true, once: true });
      window.addEventListener('keydown', onGesture, { passive: true, once: true });
      return () => {
        window.removeEventListener('pointerdown', onGesture);
        window.removeEventListener('keydown', onGesture);
      };
    }
    releaseMediaSessionAnchor();
    return undefined;
  }, [activeHardwareZone, isPlaying, armMediaSessionAnchor, releaseMediaSessionAnchor]);

  // Ref-backed handlers for navigator.mediaSession & keyboard shortcuts (zero stale closures)
  const mediaControlsRef = useRef({
    togglePlayPause: handleTogglePlayPause,
    nextTrack: handleNextTrack,
    prevTrack: handlePrevTrack,
    seek: handleSeek,
    stepVolume: (delta: number) => {
      const next = Math.max(0, Math.min(100, effectiveVolume + delta));
      if (activeHardwareZone) {
        void setAudioZoneVolume(activeHardwareZone.id, next, {
          group: activeHardwareZone.groupMemberIds.length > 1,
        }).catch(() => {});
      } else {
        setLocalVolume(next);
        if (audioRef.current) audioRef.current.volume = localMuted ? 0 : next / 100;
      }
    },
    toggleMute: () => {
      if (activeHardwareZone) {
        void setAudioZoneMute(activeHardwareZone.id, !activeHardwareZone.muted, {
          group: activeHardwareZone.groupMemberIds.length > 1,
        }).catch(() => {});
      } else {
        const nextMuted = !localMuted;
        setLocalMuted(nextMuted);
        if (audioRef.current) audioRef.current.volume = nextMuted ? 0 : localVolume / 100;
      }
    },
    isPlaying,
  });
  mediaControlsRef.current = {
    togglePlayPause: handleTogglePlayPause,
    nextTrack: handleNextTrack,
    prevTrack: handlePrevTrack,
    seek: handleSeek,
    stepVolume: (delta: number) => {
      const next = Math.max(0, Math.min(100, effectiveVolume + delta));
      if (activeHardwareZone) {
        void setAudioZoneVolume(activeHardwareZone.id, next, {
          group: activeHardwareZone.groupMemberIds.length > 1,
        }).catch(() => {});
      } else {
        setLocalVolume(next);
        if (audioRef.current) audioRef.current.volume = localMuted ? 0 : next / 100;
      }
    },
    toggleMute: () => {
      if (activeHardwareZone) {
        void setAudioZoneMute(activeHardwareZone.id, !activeHardwareZone.muted, {
          group: activeHardwareZone.groupMemberIds.length > 1,
        }).catch(() => {});
      } else {
        const nextMuted = !localMuted;
        setLocalMuted(nextMuted);
        if (audioRef.current) audioRef.current.volume = nextMuted ? 0 : localVolume / 100;
      }
    },
    isPlaying,
  };

  // Register OS MediaSession metadata + action handlers (MacBook F7/F8/F9, macOS Now Playing, iPad/iPhone Lock Screen)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      const absArtwork =
        displayCover && !coverBroken
          ? displayCover.startsWith('http')
            ? displayCover
            : `${window.location.origin}${displayCover.startsWith('/') ? '' : '/'}${displayCover}`
          : '';
      ms.metadata = new MediaMetadata({
        title: displayTitle,
        artist: activeRadioStation ? activeRadioStation.country || 'Radio Live' : currentTrack.artist,
        album: activeRadioStation
          ? activeZoneLabel
          : `${currentTrack.album || 'Filmio Hi-Fi'} · ${activeZoneLabel}`,
        artwork: absArtwork
          ? [
              { src: absArtwork, sizes: '512x512', type: 'image/jpeg' },
              { src: absArtwork, sizes: '1000x1000', type: 'image/jpeg' },
            ]
          : [],
      });
      ms.playbackState = isPlaying ? 'playing' : 'paused';
    } catch {
      // ignore unsupported MediaMetadata fields
    }
  }, [
    displayTitle,
    displayCover,
    coverBroken,
    activeRadioStation,
    currentTrack.artist,
    currentTrack.album,
    activeZoneLabel,
    isPlaying,
  ]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (activeRadioStation || !Number.isFinite(durationSec) || durationSec <= 0) return;
    try {
      ms.setPositionState({
        duration: durationSec,
        playbackRate: 1,
        position: Math.max(0, Math.min(durationSec, elapsedSec)),
      });
    } catch {
      // ignore Safari/Chrome RangeError on transitional durations
    }
  }, [activeRadioStation, durationSec, elapsedSec]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const safeSet = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, fn);
      } catch {
        // unsupported action in this browser
      }
    };
    safeSet('play', () => {
      if (!mediaControlsRef.current.isPlaying) void mediaControlsRef.current.togglePlayPause();
    });
    safeSet('pause', () => {
      if (mediaControlsRef.current.isPlaying) void mediaControlsRef.current.togglePlayPause();
    });
    safeSet('nexttrack', () => mediaControlsRef.current.nextTrack());
    safeSet('previoustrack', () => mediaControlsRef.current.prevTrack());
    safeSet('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        mediaControlsRef.current.seek(details.seekTime);
      }
    });
    safeSet('stop', () => {
      if (mediaControlsRef.current.isPlaying) void mediaControlsRef.current.togglePlayPause();
    });
    return () => {
      safeSet('play', null);
      safeSet('pause', null);
      safeSet('nexttrack', null);
      safeSet('previoustrack', null);
      safeSet('seekto', null);
      safeSet('stop', null);
    };
  }, []);

  // MacBook / Desktop / iPad Magic Keyboard shortcuts (Space, F7/F8/F9 media keys, Shift+Arrows, Volume Up/Down, M)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === 'Space' || e.key === 'MediaPlayPause') {
        e.preventDefault();
        void mediaControlsRef.current.togglePlayPause();
      } else if (e.key === 'MediaTrackNext' || (e.shiftKey && e.key === 'ArrowRight')) {
        e.preventDefault();
        mediaControlsRef.current.nextTrack();
      } else if (e.key === 'MediaTrackPrevious' || (e.shiftKey && e.key === 'ArrowLeft')) {
        e.preventDefault();
        mediaControlsRef.current.prevTrack();
      } else if ((e.shiftKey && e.key === 'ArrowUp') || e.key === '+' || e.key === '=') {
        e.preventDefault();
        mediaControlsRef.current.stepVolume(5);
      } else if ((e.shiftKey && e.key === 'ArrowDown') || e.key === '-') {
        e.preventDefault();
        mediaControlsRef.current.stepVolume(-5);
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        mediaControlsRef.current.toggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeProfileName =
    profiles.find((p) => p.id === activeProfileId)?.name || 'JEKA';
  const allLikedTracks = (profileMusicState.likedTracks || []) as HiFiTrack[];
  const allRecentTracks = (profileMusicState.recentTracks || []) as HiFiTrack[];

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    setExplorerStack([]);
    setTab('discover');
    setPrevNonNowPlayingTab('discover');
    void handleSearchMusic(q);
  };

  return (
    <div className="apple-hifi-root relative min-h-[100dvh] w-full flex selection:bg-[#D4A853]/30 overflow-x-clip">
      {/* Subtle Roon / Apple ambient artwork atmosphere bleed behind top canvas (GPU-isolated for silky 120Hz iPad scroll) */}
      {displayCover && !coverBroken && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 h-[380px] opacity-[0.14] blur-[48px] bg-cover bg-center scale-105 transform-gpu transition-opacity duration-500"
          style={{ backgroundImage: `url(${displayCover})`, willChange: 'transform' }}
        />
      )}

      {/* Silent PCM loop anchor so macOS media keys (F7/F8/F9) & iPad/iPhone Lock Screen control Sonos */}
      <audio
        ref={mediaSessionAnchorRef}
        loop
        playsInline
        preload="auto"
        aria-hidden="true"
        className="hidden"
      />

      <audio
        ref={audioRef}
        preload="none"
        onPlaying={() => {
          if (!activeHardwareZone) {
            setIsStartingPlay(false);
            setIsPlaying(true);
          }
        }}
        onTimeUpdate={(e) => {
          if (activeHardwareZone) return;
          const ct = e.currentTarget.currentTime || 0;
          const dur = e.currentTarget.duration || 0;
          setElapsedSec(ct);
          if (Number.isFinite(dur) && dur > 5) setDurationSec(dur);
        }}
        onError={(e) => {
          if (activeHardwareZone) return;
          const el = e.currentTarget;
          const trk = currentTrackRef.current;
          const curSrc = el.currentSrc || el.getAttribute('src') || '';
          // Step 1 fallback: raw FLAC -> live 320 kbps transcode
          if (
            trk?.localStreamPath &&
            curSrc &&
            curSrc.includes('/api/music-library/') &&
            !curSrc.includes('arc=320')
          ) {
            el.src = buildArcTrackStreamUrl(trk.localStreamPath, { arc320: true });
            setActiveSignalPath(
              buildLocalDeviceSignalPath({
                title: trk.title,
                codec: trk.codec,
                sampleRateHz: trk.sampleRateHz,
                bitDepth: trk.bitDepth,
                bitrateKbps: trk.bitrateKbps,
                isRemoteArc: isRemoteHost && coreAvailable,
                arcTranscoded320: true,
                sourceLabel: trk.localStreamPath.startsWith('/api/music-library/torrents/stream/')
                  ? 'FileList FLAC Stream'
                  : 'QNAP FLAC Library',
              })
            );
            void el.play().catch(() => {});
            return;
          }
          // Step 2 fallback: dead FileList torrent seeders (HTTP 504) -> seamless Filmio Core M4A stream
          if (
            trk?.localStreamPath?.startsWith('/api/music-library/torrents/stream/') &&
            curSrc &&
            !curSrc.includes('/api/youtube/audio')
          ) {
            const q = `${trk.artist || ''} - ${trk.title || ''} Official Audio`.trim();
            el.src = buildLocalLibraryAssetUrl(
              `/api/youtube/audio?q=${encodeURIComponent(q)}&dur=${Math.max(60, Math.round(trk.durationSec || 240))}`
            );
            setActiveSignalPath(
              buildLocalDeviceSignalPath({
                title: trk.title,
                codec: 'AAC-LC',
                sampleRateHz: 44100,
                bitrateKbps: 256,
                isRemoteArc: isRemoteHost && coreAvailable,
                sourceLabel: 'Filmio Core (Fallback FLAC)',
              })
            );
            void el.play().catch(() => {
              setIsStartingPlay(false);
              setIsPlaying(false);
            });
            return;
          }
          setIsStartingPlay(false);
          setIsPlaying(false);
        }}
        onEnded={() => {
          if (activeHardwareZone) return;
          if (isRepeat && audioRef.current) {
            audioRef.current.currentTime = 0;
            void audioRef.current.play().catch(() => {});
            return;
          }
          handleNextTrack();
        }}
      />

      {/* =====================================================================
          AUTHENTIC ROON / APPLE HIG 2026 DESKTOP LEFT SIDEBAR (lg+)
          2-level hierarchy: Navigare, Biblioteca mea, Zone Audio live
          ===================================================================== */}
      <aside
        aria-label="Navigare Roon"
        className="hidden lg:flex flex-col w-[244px] shrink-0 sticky top-0 h-screen bg-[#0B0B10]/90 backdrop-blur-2xl border-r border-white/[0.07] z-20 pb-[96px] overflow-y-auto"
      >
        {/* Brand Header */}
        <div className="px-4 pt-5 pb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icons/hifi-192.svg"
              alt="Filmio Hi-Fi"
              className="w-8 h-8 rounded-xl shadow-md shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-[16px] font-bold tracking-tight text-white/95 truncate leading-tight">
                Filmio Hi-Fi
              </h1>
              {coreAvailable ? (
                <div className="text-[11px] text-white/50 truncate flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isRemoteHost ? 'bg-emerald-400' : 'bg-[#D4A853]'
                    }`}
                  />
                  <span className="truncate">
                    {isRemoteHost
                      ? 'QNAP ARC · Remote'
                      : `QNAP Core${lanIp ? ` · ${lanIp}` : ''}`}
                  </span>
                </div>
              ) : isRemoteHost ? (
                <button
                  type="button"
                  onClick={() => void handleReconnectArc()}
                  disabled={isReconnectingArc}
                  className="text-[11px] text-[#D4A853] hover:text-[#E8C476] truncate cursor-pointer text-left"
                >
                  {isReconnectingArc ? 'Conectare ARC…' : 'Reconectează ARC'}
                </button>
              ) : (
                <div className="text-[11px] text-white/45 truncate">Mod local</div>
              )}
            </div>
          </div>
        </div>

        {/* Primary Navigation */}
        <nav className="px-3 space-y-0.5" aria-label="Secțiuni principale">
          {(
            [
              { id: 'home', label: 'Acasă', icon: Home },
              { id: 'discover', label: 'Descoperă', icon: Compass },
              { id: 'flac', label: 'FLAC & Hi-Res', icon: HardDrive },
              { id: 'radio', label: 'Radio Live', icon: Radio },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = !activeExplorerTarget && tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNavTab(item.id)}
                className={`w-full min-h-[38px] px-3 rounded-xl text-[14px] font-medium flex items-center gap-3 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/[0.11] text-white font-semibold'
                    : 'text-white/65 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-[#D4A853]' : 'text-white/55'}`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* My Library Group */}
        <div className="mt-6 px-3 space-y-0.5">
          <div className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider uppercase text-white/35">
            Biblioteca mea
          </div>
          {(
            [
              {
                sub: 'favorites',
                label: 'Favorite',
                count: allLikedTracks.length,
                icon: Heart,
              },
              {
                sub: 'recent',
                label: 'Recente',
                count: allRecentTracks.length,
                icon: Clock,
              },
              {
                sub: 'artists',
                label: 'Artiști',
                count: myLibraryArtists.length,
                icon: UserRound,
              },
            ] as const
          ).map((entry) => {
            const Icon = entry.icon;
            const active =
              !activeExplorerTarget && tab === 'library' && librarySubTab === entry.sub;
            return (
              <button
                key={entry.sub}
                type="button"
                onClick={() => {
                  setLibrarySubTab(entry.sub);
                  handleSelectNavTab('library');
                }}
                className={`w-full min-h-[36px] px-3 rounded-xl text-[14px] font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/[0.11] text-white font-semibold'
                    : 'text-white/65 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-[#D4A853]' : 'text-white/50'}`}
                  />
                  <span className="truncate">{entry.label}</span>
                </span>
                {entry.count > 0 && (
                  <span className="text-[12px] text-white/40 tabular-nums shrink-0">
                    {entry.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Live Audio Zones Group (Roon Multi-Room right in Sidebar!) */}
        <div className="mt-6 px-3 space-y-1">
          <div className="px-3 pb-1 flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold tracking-wider uppercase text-white/35">
              Zone Audio
            </span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                disabled={isZonesLoading}
                onClick={() => void refreshAudioZones(true)}
                title="Scanează rețeaua pentru Sonos & Devialet"
                aria-label="Scanează rețeaua pentru boxe Sonos și Devialet"
                className="w-6 h-6 rounded-full hover:bg-white/10 text-white/45 hover:text-[#D4A853] disabled:opacity-50 inline-flex items-center justify-center cursor-pointer transition-colors"
                style={{ touchAction: 'manipulation' }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isZonesLoading ? 'animate-spin text-[#D4A853]' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsZonesModalOpen(true);
                  void refreshAudioZones(false);
                }}
                title="Grup & Setări Zone"
                aria-label="Grup și setări zone audio"
                className="w-6 h-6 rounded-full hover:bg-white/10 text-white/45 hover:text-white inline-flex items-center justify-center cursor-pointer"
                style={{ touchAction: 'manipulation' }}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {zones
            .filter((z) => z.online)
            .map((z) => {
              const isSelected = activeZoneId === z.id;
              const isZonePlaying = z.transportState === 'PLAYING';
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => void handleSelectZone(z.id)}
                  className={`w-full min-h-[42px] px-3 py-1.5 rounded-xl text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#D4A853]/15 border border-[#D4A853]/35 text-white'
                      : 'text-white/70 hover:text-white hover:bg-white/[0.05] border border-transparent'
                  }`}
                >
                  <Speaker
                    className={`w-4 h-4 shrink-0 ${isSelected ? 'text-[#D4A853]' : 'text-white/50'}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold truncate leading-tight">
                      {z.name}
                    </div>
                    <div className="text-[11px] text-white/45 truncate">
                      {z.model || (z.kind === 'devialet' ? 'Devialet' : 'Sonos')}
                    </div>
                  </div>
                  {isZonePlaying && (
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  )}
                </button>
              );
            })}

          <button
            type="button"
            onClick={() => void handleSelectZone(LOCAL_AUDIO_ZONE_ID)}
            className={`w-full min-h-[38px] px-3 py-1.5 rounded-xl text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              activeZoneId === LOCAL_AUDIO_ZONE_ID
                ? 'bg-[#D4A853]/15 border border-[#D4A853]/35 text-white'
                : 'text-white/65 hover:text-white hover:bg-white/[0.05] border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Laptop
                className={`w-4 h-4 shrink-0 ${
                  activeZoneId === LOCAL_AUDIO_ZONE_ID ? 'text-[#D4A853]' : 'text-white/45'
                }`}
              />
              <span className="text-[13px] font-medium truncate">Acest dispozitiv</span>
            </span>
          </button>

          <button
            type="button"
            data-hifi-scan-zones-btn="true"
            disabled={isZonesLoading}
            onClick={() => void refreshAudioZones(true)}
            className="w-full min-h-[34px] px-3 py-1 rounded-xl border border-dashed border-white/[0.12] hover:border-[#D4A853]/45 hover:bg-white/[0.04] text-[12px] font-medium text-white/55 hover:text-[#E8C476] disabled:opacity-60 flex items-center gap-2 cursor-pointer transition-colors"
            style={{ touchAction: 'manipulation' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isZonesLoading ? 'animate-spin text-[#D4A853]' : ''}`} />
            <span className="truncate">
              {isZonesLoading ? 'Se scanează rețeaua…' : 'Scanează Sonos / Devialet'}
            </span>
          </button>

          {isRemoteHost && coreAvailable && (
            <button
              type="button"
              onClick={handleCycleArcQuality}
              title="Calitate stream Roon ARC (4G/5G)"
              className="w-full min-h-[34px] px-3 py-1 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-[12px] flex items-center justify-between gap-2 text-white/75 hover:text-white cursor-pointer transition-colors"
            >
              <span className="text-white/50">Calitate ARC</span>
              <span className="font-semibold text-[#D4A853]">
                {effectiveUseArc320 ? '320k' : 'FLAC'}
              </span>
            </button>
          )}
        </div>
      </aside>

      {/* =====================================================================
          MAIN ROON EDITORIAL COLUMN (Global Top Bar + Scrollable Magazine Canvas)
          ===================================================================== */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {/* STICKY GLOBAL TOP TOOLBAR */}
        <header className="sticky top-0 z-20 apple-scroll-edge-top pt-[max(0.65rem,env(safe-area-inset-top,0px))] pb-3 px-4 sm:px-6 lg:px-8">
          <div className="max-w-[1360px] mx-auto flex items-center justify-between gap-3">
            {/* Mobile / Tablet (< lg): Brand Title */}
            <div className="flex lg:hidden items-center gap-2 min-w-0">
              <img
                src="/icons/hifi-192.svg"
                alt="Filmio Hi-Fi"
                className="w-7 h-7 rounded-lg shadow-sm shrink-0"
              />
              <div className="min-w-0">
                <h1 className="text-[17px] font-bold tracking-tight text-white/95 truncate leading-tight">
                  Filmio Hi-Fi
                </h1>
                {isRemoteHost && coreAvailable && (
                  <button
                    type="button"
                    onClick={handleCycleArcQuality}
                    className="text-[11px] text-emerald-400/90 inline-flex items-center gap-1 cursor-pointer leading-tight"
                    style={{ touchAction: 'manipulation' }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>ARC · {effectiveUseArc320 ? '320k' : 'FLAC'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Tablet (sm..lg): Compact Floating Nav Pills */}
            <nav
              aria-label="Navigare Filmio Hi-Fi"
              className="hidden sm:flex lg:hidden items-center gap-1 apple-liquid-glass rounded-full p-1"
            >
              {NAV_TABS.map((item) => {
                const Icon = item.icon;
                const active = !activeExplorerTarget && tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNavTab(item.id)}
                    className={`min-h-[34px] px-3 rounded-full text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      active ? 'bg-white text-black font-semibold' : 'text-white/75 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Desktop (lg+): Global Apple Spotlight Search Capsule */}
            <div className="hidden lg:flex items-center gap-2.5 flex-1 max-w-lg min-w-0">
              <form onSubmit={handleGlobalSearchSubmit} className="relative flex-1 min-w-0">
                {isSearching ? (
                  <Loader2 className="w-4 h-4 text-white/55 animate-spin absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                ) : (
                  <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                )}
                <input
                  type="text"
                  enterKeyHint="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Caută"
                  aria-label="Caută în catalog"
                  className="w-full min-h-[40px] pl-10 pr-9 rounded-full bg-[#16161C]/90 border border-white/[0.09] text-[14px] text-white/95 placeholder:text-white/40 focus:outline-none focus:border-white/25 transition-colors"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setSearchTracks(REFERENCE_HIFI_TRACKS);
                    }}
                    aria-label="Șterge căutarea"
                    className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-white/75 hover:text-white inline-flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </form>
            </div>

            {/* Trailing: Install PWA + Profile Switcher (Desktop) + Zone Pill (Mobile/Tablet) */}
            <div className="flex items-center gap-2 shrink-0">
              {canInstallHiFiPwa && (
                <button
                  type="button"
                  aria-label="Instalează aplicația Filmio Hi-Fi"
                  title="Instalează Filmio Hi-Fi ca aplicație"
                  onClick={() => void handleInstallHiFiPwa()}
                  style={{ touchAction: 'manipulation' }}
                  className="min-h-[40px] px-3.5 rounded-full bg-[#D4A853] hover:bg-[#e2be74] active:scale-95 text-black text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shadow-sm"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Instalează</span>
                </button>
              )}
              {profiles.length > 0 && (
                <div className="relative hidden lg:block">
                  <button
                    type="button"
                    onClick={() => setProfileMenuOpen((v) => !v)}
                    className="apple-liquid-glass min-h-[40px] px-3.5 rounded-full text-[13px] font-semibold text-white/90 hover:text-white inline-flex items-center gap-2 cursor-pointer"
                  >
                    <span className="w-6 h-6 rounded-full bg-[#D4A853] text-black text-[11px] font-bold inline-flex items-center justify-center">
                      {activeProfileName.slice(0, 1).toUpperCase()}
                    </span>
                    <span>{activeProfileName}</span>
                  </button>

                  {profileMenuOpen && (
                    <div className="absolute right-0 mt-2 w-44 rounded-2xl bg-[#181820] border border-white/12 shadow-2xl p-1.5 z-50">
                      {profiles.map((prof) => {
                        const isCur = prof.id === activeProfileId;
                        return (
                          <button
                            key={prof.id}
                            type="button"
                            onClick={() => {
                              handleSwitchProfile(prof.id);
                              setProfileMenuOpen(false);
                            }}
                            className={`w-full px-3 py-2 rounded-xl text-left text-[13px] font-medium flex items-center justify-between cursor-pointer ${
                              isCur
                                ? 'bg-[#D4A853]/20 text-[#D4A853] font-semibold'
                                : 'text-white/80 hover:bg-white/[0.07] hover:text-white'
                            }`}
                          >
                            <span>{prof.name}</span>
                            {isCur && <span className="w-1.5 h-1.5 rounded-full bg-[#D4A853]" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsZonesModalOpen(true);
                  void refreshAudioZones(false);
                }}
                className="lg:hidden apple-liquid-glass min-h-[40px] px-3 rounded-full text-white/95 inline-flex items-center gap-2 text-[13px] font-medium max-w-[160px] cursor-pointer"
                style={{ touchAction: 'manipulation' }}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: signalDotColor,
                    boxShadow: `0 0 8px ${signalDotColor}`,
                  }}
                />
                {activeHardwareZone ? (
                  <Speaker className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                ) : (
                  <Laptop className="w-3.5 h-3.5 text-white/75 shrink-0" />
                )}
                <span className="truncate">
                  {activeHardwareZone ? activeHardwareZone.name : 'Zone'}
                </span>
              </button>
            </div>
          </div>
        </header>

        {/* Playback error banner (if any real playback failure occurs) */}
        {playError && (
          <div className="px-4 sm:px-6 lg:px-8 pb-3">
            <div className="max-w-[1360px] mx-auto text-[13px] text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-2">
              <span>{playError}</span>
              <button
                type="button"
                onClick={() => setPlayError(null)}
                className="text-white/60 hover:text-white cursor-pointer"
                aria-label="Închide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* MAIN SCROLLABLE ROON CANVAS */}
        <main
          className={`flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-2 sm:pt-4 ${
            !activeExplorerTarget && tab === 'nowplaying'
              ? 'pb-[104px] sm:pb-10'
              : 'pb-[156px] sm:pb-[112px]'
          }`}
        >
          {/* ROON ARTIST / ALBUM DRILL-DOWN EXPLORER */}
          {activeExplorerTarget && (
            <HiFiArtistAlbumExplorer
              target={activeExplorerTarget}
              activeZoneLabel={activeZoneLabel}
              currentTrackId={!activeRadioStation ? currentTrack.id : undefined}
              currentTrackTitle={displayTitle}
              canGoBack
              backLabel={explorerStack.length > 1 ? 'Înapoi' : 'Acasă'}
              onBack={handlePopExplorer}
              onOpenArtist={(name) => openArtistExplorer(name)}
              onOpenAlbum={(alb) => openAlbumExplorer(alb)}
              onSearchFlacTorrents={handleSearchFlacFromExplorer}
              onPlayCatalogTrack={(trk: HiFiCatalogTrack, trackQueue: HiFiCatalogTrack[]) => {
                void playTrack(trk, trackQueue);
              }}
              onPlayLocalFlacTrack={(lt: LocalMusicTrack, allLocal: LocalMusicTrack[]) => {
                const hifiQueue = allLocal.map(localTrackToHiFiTrack);
                const chosen =
                  hifiQueue.find((t) => t.id === lt.id) || localTrackToHiFiTrack(lt);
                void playTrack(chosen, hifiQueue);
              }}
            />
          )}

          {/* ROON EDITORIAL HOME ("ACASĂ") */}
          {!activeExplorerTarget && tab === 'home' && (
            <RoonHomeView
              profileName={activeProfileName}
              activeZoneLabel={activeZoneLabel}
              isPlaying={isPlaying}
              currentTrack={currentTrack}
              likedTracks={allLikedTracks}
              recentTracks={allRecentTracks}
              myArtists={myLibraryArtists}
              referenceTracks={REFERENCE_HIFI_TRACKS}
              onPlayTrack={(trk, nextQ) => void playTrack(trk, nextQ)}
              onShuffleLibrary={() => {
                if (allLikedTracks.length === 0) return;
                const shuffled = [...allLikedTracks].sort(() => Math.random() - 0.5);
                isShuffleRef.current = true;
                setIsShuffle(true);
                void playTrack(shuffled[0], shuffled);
              }}
              onOpenArtist={(name, hints) => openArtistExplorer(name, hints)}
              onOpenAlbum={(alb) => openAlbumExplorer(alb)}
              onOpenNowPlaying={() => openNowPlaying('cover')}
              onOpenSection={(section, subTab) => {
                if (subTab) setLibrarySubTab(subTab);
                handleSelectNavTab(section);
              }}
              onOpenFlacTorrent={(torrentItem, coverUrl) => {
                setPendingFlacTorrent({ item: torrentItem, coverUrl, fromHome: true });
                setExplorerStack([]);
                setPrevNonNowPlayingTab('home');
                setTab('flac');
              }}
              onStreamFlacTorrent={(torrentItem, chosenTrack, allTracks, coverUrl) => {
                const resolvedCover = coverUrl ? buildLocalLibraryAssetUrl(coverUrl) : '';
                const is24 = torrentItem.isHiRes24Bit;
                const estRate = is24 ? 96000 : 44100;
                const estBits = is24 ? 24 : 16;
                const hifiQueue: HiFiTrack[] = allTracks.map((t) => ({
                  id: `fl_stream_${torrentItem.id}_${t.fileIndex}`,
                  title: t.title,
                  artist: torrentItem.artist,
                  album: torrentItem.album,
                  cover: resolvedCover,
                  coverSmall: resolvedCover,
                  durationSec: 240,
                  year: torrentItem.year || 2024,
                  genre: torrentItem.formatLabel,
                  fullAudioUrl: t.streamPath,
                  localStreamPath: t.streamPath,
                  codec: t.codec,
                  sampleRateHz: estRate,
                  bitDepth: estBits,
                  bitrateKbps: is24 ? 2600 : 1000,
                  isLossless: torrentItem.isLossless,
                }));
                const target =
                  hifiQueue.find(
                    (h) => h.id === `fl_stream_${torrentItem.id}_${chosenTrack.fileIndex}`
                  ) || hifiQueue[0];
                if (target) {
                  void playTrack(target, hifiQueue);
                }
              }}
            />
          )}

          {/* ROON FULL-SCREEN NOW PLAYING (Album Sleeve + Live Synced Lyrics + Liner Notes + Queue) */}
          {!activeExplorerTarget && tab === 'nowplaying' && (
            <RoonNowPlayingView
              mode={nowPlayingMode}
              onModeChange={setNowPlayingMode}
              onClose={() => setTab(prevNonNowPlayingTab)}
              displayTitle={displayTitle}
              displayCover={displayCover}
              coverBroken={coverBroken}
              onCoverError={() => setCoverBroken(true)}
              isRadio={Boolean(activeRadioStation)}
              radioSubtitle={displaySubtitle}
              currentTrack={currentTrack}
              isPlaying={isPlaying}
              isStartingPlay={isStartingPlay}
              isShuffle={isShuffle}
              isRepeat={isRepeat}
              elapsedSec={elapsedSec}
              durationSec={durationSec}
              progressRatio={progressRatio}
              waveformBars={waveformBars}
              isLiked={isTrackLiked(currentTrack)}
              onToggleLike={() => handleToggleFavoriteTrack(currentTrack)}
              onTogglePlayPause={() => void handleTogglePlayPause()}
              onPrev={handlePrevTrack}
              onNext={handleNextTrack}
              onToggleShuffle={() => {
                setIsShuffle((prev) => {
                  const next = !prev;
                  if (activeHardwareZone) {
                    void setAudioZoneQueueMode(activeHardwareZone.id, { shuffle: next }).catch(() => {});
                  }
                  return next;
                });
              }}
              onToggleRepeat={() => {
                setIsRepeat((prev) => {
                  const next = !prev;
                  if (activeHardwareZone) {
                    void setAudioZoneQueueMode(activeHardwareZone.id, { repeat: next }).catch(() => {});
                  }
                  return next;
                });
              }}
              activeZoneLabel={activeZoneLabel}
              signalPath={activeSignalPath}
              effectiveVolume={effectiveVolume}
              effectiveMuted={effectiveMuted}
              onVolumeChange={(v) => {
                if (activeHardwareZone) {
                  void setAudioZoneVolume(activeHardwareZone.id, v, {
                    group: activeHardwareZone.groupMemberIds.length > 1,
                  }).catch(() => {});
                } else {
                  setLocalVolume(v);
                  setLocalMuted(v === 0);
                  if (audioRef.current) audioRef.current.volume = v / 100;
                }
              }}
              onToggleMute={() => {
                if (activeHardwareZone) {
                  void setAudioZoneMute(activeHardwareZone.id, !activeHardwareZone.muted, {
                    group: activeHardwareZone.groupMemberIds.length > 1,
                  }).catch(() => {});
                } else {
                  const nextMuted = !localMuted;
                  setLocalMuted(nextMuted);
                  if (audioRef.current) audioRef.current.volume = nextMuted ? 0 : localVolume / 100;
                }
              }}
              onToggleMiniPlayer={handleToggleMiniPlayer}
              onOpenZonesModal={() => {
                setIsZonesModalOpen(true);
                void refreshAudioZones(false);
              }}
              artistProfile={artistProfile}
              isLoadingArtistProfile={isLoadingEncyclopedia}
              queue={queue}
              likedCount={allLikedTracks.length}
              onPlayQueueTrack={(trk) => void playTrack(trk)}
              onPlayMyLibrary={() => {
                if (allLikedTracks.length > 0) void playTrack(allLikedTracks[0], allLikedTracks);
              }}
              onSeekToSec={handleSeek}
              onOpenArtist={(name, hints) => openArtistExplorer(name, hints)}
              onOpenAlbum={(alb) => openAlbumExplorer(alb)}
              onSearchFlac={handleSearchFlacFromExplorer}
            />
          )}

          {/* PERSONAL SYNCED LIBRARY ("MEDIATECA MEA" — FAVORITES, RECENT & ARTISTS) */}
          {!activeExplorerTarget && tab === 'library' && (() => {
            const cleanFilter = libraryFilter.trim().toLowerCase();
            const filteredLiked = cleanFilter
              ? allLikedTracks.filter(
                  (t) =>
                    t.title.toLowerCase().includes(cleanFilter) ||
                    t.artist.toLowerCase().includes(cleanFilter) ||
                    (t.album || '').toLowerCase().includes(cleanFilter)
                )
              : allLikedTracks;
            const filteredRecent = cleanFilter
              ? allRecentTracks.filter(
                  (t) =>
                    t.title.toLowerCase().includes(cleanFilter) ||
                    t.artist.toLowerCase().includes(cleanFilter) ||
                    (t.album || '').toLowerCase().includes(cleanFilter)
                )
              : allRecentTracks;
            const filteredArtists = cleanFilter
              ? myLibraryArtists.filter((a) => a.name.toLowerCase().includes(cleanFilter))
              : myLibraryArtists;
            const activeList = librarySubTab === 'recent' ? filteredRecent : filteredLiked;

            return (
              <section className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h2 className="text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-white/95">
                      Mediateca mea
                    </h2>
                    {profiles.length > 1 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto">
                        {profiles.map((prof) => {
                          const isCurProf = prof.id === activeProfileId;
                          return (
                            <button
                              key={prof.id}
                              type="button"
                              onClick={() => handleSwitchProfile(prof.id)}
                              className={`min-h-[32px] px-3 rounded-full text-[12px] font-semibold transition-colors cursor-pointer shrink-0 ${
                                isCurProf
                                  ? 'bg-[#D4A853] text-black'
                                  : 'apple-surface-elevated text-white/75 hover:text-white'
                              }`}
                              style={{ touchAction: 'manipulation' }}
                            >
                              {prof.name}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {allLikedTracks.length > 0 && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void playTrack(allLikedTracks[0], allLikedTracks)}
                        className="min-h-[40px] px-5 rounded-full bg-white hover:bg-white/90 text-black text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-transform active:scale-95"
                        style={{ touchAction: 'manipulation' }}
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>Redă tot</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const shuffled = [...allLikedTracks].sort(() => Math.random() - 0.5);
                          isShuffleRef.current = true;
                          setIsShuffle(true);
                          void playTrack(shuffled[0], shuffled);
                        }}
                        className="min-h-[40px] px-4 rounded-full apple-surface-elevated hover:bg-white/15 text-white/90 text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer"
                        style={{ touchAction: 'manipulation' }}
                      >
                        <Shuffle className="w-4 h-4" />
                        <span>Shuffle</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="inline-flex items-center gap-1 apple-surface-primary rounded-full p-1 self-start max-w-full overflow-x-auto">
                    {(
                      [
                        { id: 'favorites', label: `Favorite (${allLikedTracks.length})`, icon: Heart },
                        { id: 'recent', label: `Recente (${allRecentTracks.length})`, icon: Clock },
                        {
                          id: 'artists',
                          label: `Artiști (${myLibraryArtists.length})`,
                          icon: UserRound,
                        },
                      ] as const
                    ).map((st) => {
                      const Icon = st.icon;
                      const active = librarySubTab === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setLibrarySubTab(st.id)}
                          className={`min-h-[36px] px-3 sm:px-3.5 rounded-full text-[12px] sm:text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#2C2C36] text-white font-semibold'
                              : 'text-white/60 hover:text-white'
                          }`}
                          style={{ touchAction: 'manipulation' }}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{st.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative flex-1 min-w-0">
                    <Search className="w-4 h-4 text-white/45 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      enterKeyHint="search"
                      value={libraryFilter}
                      onChange={(e) => setLibraryFilter(e.target.value)}
                      placeholder="Caută"
                      aria-label="Caută în Mediateca mea"
                      className="w-full min-h-[42px] pl-11 pr-10 rounded-full bg-[#16161C] border border-white/[0.09] text-base text-white/95 placeholder:text-white/40 focus:outline-none focus:border-white/25 transition-colors"
                    />
                    {libraryFilter && (
                      <button
                        type="button"
                        onClick={() => setLibraryFilter('')}
                        aria-label="Șterge căutarea"
                        className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white/75 hover:text-white inline-flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer transition-colors"
                        style={{ touchAction: 'manipulation' }}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {librarySubTab === 'artists' ? (
                  filteredArtists.length === 0 ? (
                    <div className="apple-surface-primary rounded-3xl p-8 text-center text-[14px] text-white/55">
                      Niciun artist
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-5">
                      {filteredArtists.map((art) => (
                        <button
                          key={art.name}
                          type="button"
                          onClick={() => openArtistExplorer(art.name)}
                          className="group flex flex-col items-center text-center gap-2.5 p-3 rounded-2xl hover:bg-white/[0.04] transition-colors cursor-pointer"
                          style={{ touchAction: 'manipulation' }}
                        >
                          <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden bg-[#1C1C22] ring-1 ring-white/12 flex items-center justify-center shadow-lg">
                            {art.cover ? (
                              <img
                                src={proxyMusicCover(art.cover)}
                                alt={art.name}
                                loading="lazy"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            ) : (
                              <UserRound className="w-10 h-10 text-white/25" />
                            )}
                          </div>
                          <div className="w-full min-w-0">
                            <div className="text-[14px] font-semibold text-white/95 group-hover:text-[#D4A853] truncate">
                              {art.name}
                            </div>
                            <div className="text-[12px] text-white/50 tabular-nums">
                              {art.count} {art.count === 1 ? 'piesă' : 'piese'}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )
                ) : activeList.length === 0 ? (
                  <div className="apple-surface-primary rounded-3xl p-8 text-center text-[14px] text-white/55">
                    Nicio piesă
                  </div>
                ) : (
                  <div className="apple-surface-primary rounded-3xl divide-y divide-white/[0.06] overflow-hidden">
                    {activeList.map((trk, idx) => {
                      const isCur = !activeRadioStation && currentTrack.id === trk.id;
                      const liked = isTrackLiked(trk);
                      return (
                        <div
                          key={`${trk.id}_${idx}`}
                          className={`w-full min-h-[62px] px-4 py-2.5 flex items-center gap-3.5 transition-colors ${
                            isCur ? 'bg-[#22222B]' : 'hover:bg-white/[0.04]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => void playTrack(trk, activeList)}
                            className="w-12 h-12 rounded-xl overflow-hidden bg-[#1C1C22] shrink-0 cursor-pointer flex items-center justify-center"
                            style={{ touchAction: 'manipulation' }}
                            aria-label={`Redă ${trk.title}`}
                          >
                            {trk.coverSmall || trk.cover ? (
                              <img
                                src={proxyMusicCover(trk.coverSmall || trk.cover || '')}
                                alt={trk.title}
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Disc3 className="w-5 h-5 text-white/30" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => void playTrack(trk, activeList)}
                              className={`block w-full text-left text-[15px] font-semibold truncate cursor-pointer ${
                                isCur ? 'text-[#D4A853]' : 'text-white/95 hover:text-white'
                              }`}
                              style={{ touchAction: 'manipulation' }}
                            >
                              {trk.title}
                            </button>
                            <div className="text-[13px] text-white/55 truncate mt-0.5 flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  openArtistExplorer(trk.artist, {
                                    albumHint: trk.album,
                                    trackTitleHint: trk.title,
                                    genreHint: trk.genre,
                                  })
                                }
                                className="hover:text-[#D4A853] hover:underline underline-offset-2 truncate cursor-pointer"
                                style={{ touchAction: 'manipulation' }}
                              >
                                {trk.artist}
                              </button>
                              {trk.album && (
                                <>
                                  <span className="text-white/30">·</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openAlbumExplorer({
                                        artistName: trk.artist,
                                        albumName: trk.album,
                                        fallbackCover: trk.cover || trk.coverSmall,
                                        fallbackYear: trk.year,
                                      })
                                    }
                                    className="hover:text-white/85 hover:underline underline-offset-2 truncate cursor-pointer"
                                    style={{ touchAction: 'manipulation' }}
                                  >
                                    {trk.album}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleFavoriteTrack(trk)}
                            aria-label={liked ? 'Scoate din favorite' : 'Adaugă la favorite'}
                            className={`w-9 h-9 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                              liked
                                ? 'text-rose-400 hover:bg-rose-500/15'
                                : 'text-white/40 hover:text-white hover:bg-white/10'
                            }`}
                            style={{ touchAction: 'manipulation' }}
                          >
                            <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                          </button>
                          <span className="text-[13px] text-white/55 tabular-nums shrink-0">
                            {formatMusicDuration(trk.durationSec || 200)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })()}

          {/* LOCAL FLAC LIBRARY & FILELIST LOSSLESS TORRENTS */}
          {!activeExplorerTarget && tab === 'flac' && (
            <FlacLibraryPanel
              currentTrackId={!activeRadioStation ? currentTrack.id : undefined}
              initialSearchQuery={flacInitialQuery}
              onConsumeInitialQuery={() => setFlacInitialQuery('')}
              initialTorrentSelection={pendingFlacTorrent}
              onConsumeInitialTorrent={() => setPendingFlacTorrent(null)}
              onReturnToHome={() => setTab('home')}
              onPlayLocalTrack={(localTrk, albumTrks) => {
                const hifiQueue = albumTrks.map(localTrackToHiFiTrack);
                const target =
                  hifiQueue.find((t) => t.id === localTrk.id) || localTrackToHiFiTrack(localTrk);
                void playTrack(target, hifiQueue);
              }}
              onStreamTorrentTrack={(torrentItem, chosenTrack, allTracks, coverUrl) => {
                const resolvedCover = coverUrl ? buildLocalLibraryAssetUrl(coverUrl) : '';
                const is24 = torrentItem.isHiRes24Bit;
                const estRate = is24 ? 96000 : 44100;
                const estBits = is24 ? 24 : 16;
                const hifiQueue: HiFiTrack[] = allTracks.map((t) => ({
                  id: `fl_stream_${torrentItem.id}_${t.fileIndex}`,
                  title: t.title,
                  artist: torrentItem.artist,
                  album: torrentItem.album,
                  cover: resolvedCover,
                  coverSmall: resolvedCover,
                  durationSec: 240,
                  year: torrentItem.year || 2024,
                  genre: torrentItem.formatLabel,
                  fullAudioUrl: t.streamPath,
                  localStreamPath: t.streamPath,
                  codec: t.codec,
                  sampleRateHz: estRate,
                  bitDepth: estBits,
                  bitrateKbps: is24 ? 2600 : 1000,
                  isLossless: torrentItem.isLossless,
                }));
                const target =
                  hifiQueue.find(
                    (h) => h.id === `fl_stream_${torrentItem.id}_${chosenTrack.fileIndex}`
                  ) || hifiQueue[0];
                if (target) {
                  void playTrack(target, hifiQueue);
                }
              }}
            />
          )}

          {/* DISCOVER & LIVE ONLINE SEARCH */}
          {!activeExplorerTarget && tab === 'discover' && (
            <section className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-white/95">
                  Descoperă
                </h2>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSearchMusic(searchInput);
                }}
                className="relative lg:hidden"
              >
                {isSearching ? (
                  <Loader2 className="w-4 h-4 text-white/55 animate-spin absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                ) : (
                  <Search className="w-4 h-4 text-white/45 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                )}
                <input
                  type="text"
                  enterKeyHint="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Caută"
                  aria-label="Caută artiști, albume sau piese"
                  className="w-full min-h-[44px] pl-11 pr-10 rounded-full bg-[#16161C] border border-white/[0.09] text-base text-white/95 placeholder:text-white/40 focus:outline-none focus:border-white/25 transition-colors"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setSearchTracks(REFERENCE_HIFI_TRACKS);
                    }}
                    aria-label="Șterge căutarea"
                    className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white/75 hover:text-white inline-flex items-center justify-center absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer transition-colors"
                    style={{ touchAction: 'manipulation' }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </form>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {CURATED_QUERIES.map((preset) => {
                  const isSelected =
                    searchInput.trim().toLowerCase() === preset.query.trim().toLowerCase();
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setSearchInput(preset.query);
                        void handleSearchMusic(preset.query);
                      }}
                      className={`min-h-[34px] px-3.5 rounded-full text-[13px] font-medium whitespace-nowrap cursor-pointer shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-white text-black font-semibold'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/75 hover:text-white'
                      }`}
                      style={{ touchAction: 'manipulation' }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="apple-surface-primary rounded-3xl divide-y divide-white/[0.06] overflow-hidden">
                {searchTracks.map((trk, idx) => {
                  const isCur = !activeRadioStation && currentTrack.id === trk.id;
                  const liked = isTrackLiked(trk);
                  return (
                    <div
                      key={`${trk.id}_${idx}`}
                      className={`w-full min-h-[64px] px-4 py-2.5 flex items-center gap-3.5 transition-colors ${
                        isCur ? 'bg-[#22222B]' : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void playTrack(trk, searchTracks)}
                        className="w-12 h-12 rounded-xl overflow-hidden bg-[#1C1C22] shrink-0 cursor-pointer"
                        style={{ touchAction: 'manipulation' }}
                        aria-label={`Redă ${trk.title}`}
                      >
                        <img
                          src={proxyMusicCover(trk.coverSmall || trk.cover || '')}
                          alt={trk.title}
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => void playTrack(trk, searchTracks)}
                          className={`block w-full text-left text-[15px] font-semibold truncate cursor-pointer ${
                            isCur ? 'text-[#D4A853]' : 'text-white/95 hover:text-white'
                          }`}
                          style={{ touchAction: 'manipulation' }}
                        >
                          {trk.title}
                        </button>
                        <div className="text-[13px] text-white/55 truncate mt-0.5 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              openArtistExplorer(trk.artist, {
                                albumHint: trk.album,
                                trackTitleHint: trk.title,
                                genreHint: trk.genre,
                              })
                            }
                            className="hover:text-[#D4A853] hover:underline underline-offset-2 truncate cursor-pointer"
                            style={{ touchAction: 'manipulation' }}
                          >
                            {trk.artist}
                          </button>
                          {trk.album && (
                            <>
                              <span className="text-white/30">·</span>
                              <button
                                type="button"
                                onClick={() =>
                                  openAlbumExplorer({
                                    artistName: trk.artist,
                                    albumName: trk.album,
                                    fallbackCover: trk.cover || trk.coverSmall,
                                    fallbackYear: trk.year,
                                  })
                                }
                                className="hover:text-white/85 hover:underline underline-offset-2 truncate cursor-pointer"
                                style={{ touchAction: 'manipulation' }}
                              >
                                {trk.album}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleFavoriteTrack(trk)}
                        aria-label={liked ? 'Scoate din favorite' : 'Salvează'}
                        className={`w-9 h-9 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                          liked
                            ? 'text-rose-400 hover:bg-rose-500/15'
                            : 'text-white/35 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                      </button>
                      <span className="text-[13px] text-white/55 tabular-nums shrink-0">
                        {formatMusicDuration(trk.durationSec || 200)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* LIVE RADIO TO SONOS & DEVIALET */}
          {!activeExplorerTarget && tab === 'radio' && (
            <section className="space-y-5">
              <h2 className="text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-white/95">
                Radio Live
              </h2>

              {isLoadingRadio ? (
                <div className="flex items-center justify-center gap-2 py-16 text-[15px] text-white/60">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Se încarcă posturile radio...
                </div>
              ) : radioStations.length === 0 ? (
                <div className="apple-surface-primary rounded-3xl py-12 px-5 text-center space-y-3">
                  <p className="text-[14px] text-white/60">Nu am putut încărca posturile radio.</p>
                  <button
                    type="button"
                    onClick={() => {
                      radioLoadedRef.current = false;
                      setRadioReloadTick((n) => n + 1);
                    }}
                    className="min-h-[40px] px-5 rounded-full bg-white text-black hover:bg-white/90 text-[14px] font-semibold cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    Reîncarcă
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                  {radioStations.map((st) => {
                    const isActive = activeRadioStation?.stationuuid === st.stationuuid;
                    return (
                      <button
                        key={st.stationuuid}
                        type="button"
                        onClick={() => void playRadioStation(st)}
                        className={`min-h-[76px] p-3.5 rounded-2xl border text-left flex items-center gap-3.5 transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#22222B] border-[#D4A853]/70'
                            : 'apple-surface-primary hover:border-white/20'
                        }`}
                        style={{ touchAction: 'manipulation' }}
                      >
                        <div className="w-12 h-12 rounded-xl bg-black/50 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                          {st.favicon ? (
                            <img
                              src={st.favicon}
                              alt={st.name}
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                              className="w-full h-full object-contain p-1"
                            />
                          ) : (
                            <Radio className="w-5 h-5 text-[#D4A853]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[15px] font-semibold text-white/95 truncate">
                            {st.name}
                          </div>
                          <div className="text-[13px] text-white/55 truncate mt-0.5 tabular-nums">
                            {st.codec || 'MP3'}
                            {st.bitrate ? ` · ${st.bitrate} kbps` : ''}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </main>
      </div>

      {/* PERSISTENT FULL-WIDTH ROON BOTTOM TRANSPORT BAR (hidden inside dedicated Now Playing window) */}
      {!(!activeExplorerTarget && tab === 'nowplaying') && (
        <RoonBottomBar
          displayTitle={displayTitle}
          displayCover={displayCover}
          coverBroken={coverBroken}
          onCoverError={() => setCoverBroken(true)}
          isRadio={Boolean(activeRadioStation)}
          radioSubtitle={displaySubtitle}
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          isStartingPlay={isStartingPlay}
          isShuffle={isShuffle}
          isRepeat={isRepeat}
          isLiked={isTrackLiked(currentTrack)}
          elapsedSec={elapsedSec}
          durationSec={durationSec}
          progressRatio={progressRatio}
          waveformBars={waveformBars}
          signalPath={activeSignalPath}
          activeZoneLabel={activeZoneLabel}
          isHardwareZone={Boolean(activeHardwareZone)}
          effectiveVolume={effectiveVolume}
          effectiveMuted={effectiveMuted}
          queue={queue}
          likedCount={allLikedTracks.length}
          signalPathOpen={signalPathOpen}
          queueDrawerOpen={queueDrawerOpen}
          isNowPlayingOpen={false}
          onToggleSignalPath={() => setSignalPathOpen((v) => !v)}
          onCloseSignalPath={() => setSignalPathOpen(false)}
          onToggleQueueDrawer={() => setQueueDrawerOpen((v) => !v)}
          onCloseQueueDrawer={() => setQueueDrawerOpen(false)}
          onOpenNowPlaying={() => openNowPlaying('cover')}
          onOpenLyrics={() => openNowPlaying('lyrics')}
          onOpenArtist={() =>
            openArtistExplorer(currentTrack.artist, {
              albumHint: currentTrack.album,
              trackTitleHint: currentTrack.title,
              genreHint: currentTrack.genre,
            })
          }
          onOpenZonesModal={() => {
            setIsZonesModalOpen(true);
            void refreshAudioZones(false);
          }}
          onToggleMiniPlayer={handleToggleMiniPlayer}
          onTogglePlayPause={() => void handleTogglePlayPause()}
          onPrev={handlePrevTrack}
          onNext={handleNextTrack}
          onToggleShuffle={() => {
            setIsShuffle((prev) => {
              const next = !prev;
              if (activeHardwareZone) {
                void setAudioZoneQueueMode(activeHardwareZone.id, { shuffle: next }).catch(() => {});
              }
              return next;
            });
          }}
          onToggleRepeat={() => {
            setIsRepeat((prev) => {
              const next = !prev;
              if (activeHardwareZone) {
                void setAudioZoneQueueMode(activeHardwareZone.id, { repeat: next }).catch(() => {});
              }
              return next;
            });
          }}
          onToggleLike={() => handleToggleFavoriteTrack(currentTrack)}
          onSeek={handleSeek}
          onVolumeChange={(v) => {
            if (activeHardwareZone) {
              void setAudioZoneVolume(activeHardwareZone.id, v, {
                group: activeHardwareZone.groupMemberIds.length > 1,
              }).catch(() => {});
            } else {
              setLocalVolume(v);
              setLocalMuted(v === 0);
              if (audioRef.current) audioRef.current.volume = v / 100;
            }
          }}
          onToggleMute={() => {
            if (activeHardwareZone) {
              void setAudioZoneMute(activeHardwareZone.id, !activeHardwareZone.muted, {
                group: activeHardwareZone.groupMemberIds.length > 1,
              }).catch(() => {});
            } else {
              const nextMuted = !localMuted;
              setLocalMuted(nextMuted);
              if (audioRef.current) audioRef.current.volume = nextMuted ? 0 : localVolume / 100;
            }
          }}
          onPlayQueueTrack={(trk) => void playTrack(trk)}
          onPlayMyLibrary={() => {
            if (allLikedTracks.length > 0) void playTrack(allLikedTracks[0], allLikedTracks);
            setQueueDrawerOpen(false);
          }}
        />
      )}

      {/* AUTHENTIC iOS 26 FLOATING LIQUID GLASS BOTTOM TAB BAR (Mobile < sm only) */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 z-30 apple-scroll-edge-bottom pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] px-3 pointer-events-none">
        <nav
          aria-label="Tab Bar Filmio Hi-Fi"
          className="pointer-events-auto apple-liquid-glass rounded-full p-1.5 grid grid-cols-5 gap-0.5 max-w-md mx-auto"
        >
          {NAV_TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNavTab(item.id)}
                className={`min-h-[48px] px-1 rounded-full flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  !activeExplorerTarget && active ? 'bg-white text-black' : 'text-white/75'
                }`}
                style={{ touchAction: 'manipulation' }}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="text-[10px] tracking-tight font-semibold leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <AudioZonesModal
        isOpen={isZonesModalOpen}
        onClose={() => setIsZonesModalOpen(false)}
        onSelectZone={(id) => {
          void handleSelectZone(id);
        }}
        currentTrackTitle={displayTitle}
        currentSignalPath={activeSignalPath}
      />

      <MusicPipPlayer
        track={pipTrack}
        resolvedCoverUrl={displayCover}
        brandLabel="Filmio Hi-Fi"
        zoneLabel={activeZoneLabel}
        accentTheme="gold"
        isPlaying={isPlaying}
        elapsedSec={elapsedSec}
        durationSec={activeRadioStation ? 0 : durationSec}
        volume={effectiveVolume / 100}
        isMuted={effectiveMuted}
        isShuffle={isShuffle}
        isRepeat={isRepeat}
        isLiked={!activeRadioStation && isTrackLiked(currentTrack)}
        onTogglePlayPause={() => void handleTogglePlayPause()}
        onPrevTrack={handlePrevTrack}
        onNextTrack={handleNextTrack}
        onSeek={handleSeek}
        onToggleShuffle={() => {
          setIsShuffle((prev) => {
            const next = !prev;
            if (activeHardwareZone) {
              void setAudioZoneQueueMode(activeHardwareZone.id, { shuffle: next }).catch(() => {});
            }
            return next;
          });
        }}
        onToggleRepeat={() => {
          setIsRepeat((prev) => {
            const next = !prev;
            if (activeHardwareZone) {
              void setAudioZoneQueueMode(activeHardwareZone.id, { repeat: next }).catch(() => {});
            }
            return next;
          });
        }}
        onToggleLike={() => {
          if (!activeRadioStation) handleToggleFavoriteTrack(currentTrack);
        }}
        onChangeVolume={(v) => {
          const pct = Math.max(0, Math.min(100, Math.round(v * 100)));
          if (activeHardwareZone) {
            void setAudioZoneVolume(activeHardwareZone.id, pct, {
              group: activeHardwareZone.groupMemberIds.length > 1,
            }).catch(() => {});
          } else {
            setLocalVolume(pct);
            setLocalMuted(pct === 0);
            if (audioRef.current) audioRef.current.volume = pct / 100;
          }
        }}
        onToggleMute={() => {
          if (activeHardwareZone) {
            void setAudioZoneMute(activeHardwareZone.id, !activeHardwareZone.muted, {
              group: activeHardwareZone.groupMemberIds.length > 1,
            }).catch(() => {});
          } else {
            const nextMuted = !localMuted;
            setLocalMuted(nextMuted);
            if (audioRef.current) audioRef.current.volume = nextMuted ? 0 : localVolume / 100;
          }
        }}
        onRestoreNormalPlayer={() => openNowPlaying('cover')}
        queueIndex={
          !activeRadioStation ? queue.findIndex((t) => t.id === currentTrack.id) : -1
        }
        queueTotal={!activeRadioStation ? queue.length : 0}
        tr={(ro) => ro}
      />
    </div>
  );
};
