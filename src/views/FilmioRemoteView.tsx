import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Volume1,
  Tv,
  Monitor,
  Tablet,
  Smartphone,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  Home,
  Search,
  Radio,
  Music,
  Film,
  Subtitles,
  AudioLines,
  Server,
  Layers,
  Keyboard,
  RefreshCw,
  Check,
  X,
  Lock,
  Sparkles,
  Power,
  Heart,
  Clock,
  Speaker,
  Maximize2,
  Minimize2,
  Sun,
  Moon,
  Send,
  ArrowUpDown,
  Clapperboard,
  Headphones,
  PanelLeft,
  PanelLeftClose,
  Flame,
  Loader2,
  Star,
  Sparkle,
  Square,
  PictureInPicture2,
  ExternalLink,
  GripHorizontal,
  Minus,
  Download,
  Airplay,
  Youtube,
} from 'lucide-react';
import { usePwaInstallPrompt } from '../hooks/usePwaInstallPrompt';
import { useAppleControlCenterBridge } from '../hooks/useAppleControlCenterBridge';
import {
  mergeLiveRadioTrackState,
  resolveRadioTrackDisplay,
  type LiveRadioTrackOverlay,
} from '../utils/appleControlCenterHelpers';
import { matchesSmartSearch } from '../utils/smartSearch';
import {
  SERIES_EPISODE_SORT_STORAGE_KEY,
  getCachedSeriesEpisodeStats,
  handleVodPosterImgError,
  isAdult18WatchItem,
  isRussianVodItem,
  isVodEntryWatched,
  pickKinopoiskCardFields,
  resolveRussianCardDisplayTitle,
  resolveSafeVodPosterUrl,
  resolveSeriesEpisodeStats,
  saveSeriesEpisodeSortDesc,
  type CinemetaItem,
  type EpisodeProgress,
  type SeriesEpisodeStats,
  type YouTubeVideoCardItem,
} from './smartTvLampaHelpers';
import {
  formatRemoteVodEpisodeLabel,
  hasMeaningfulWatchProgress,
  resolveEffectiveLiveTvEpg,
  resolveRemoteAvailableSeasons,
  resolveRemoteSeriesSortDesc,
  resolveSeriesContinueTarget,
} from '../utils/vodSeekHelpers';
import {
  fetchAdult18CatalogPage,
  getItemEroticPct,
  mergeAdult18CatalogItems,
  resolveTmdbExternalImdbId,
  sortAdult18CatalogItems,
  type AdultMediaFilter,
  type AdultSortOption,
  type AdultThemeFilter,
} from '../components/tv/SmartTvAdult18Section';
import {
  SharedTvProfile,
  buildFileListApiUrl,
  canProfileAccessAdult,
  detectCurrentDeviceName,
  forgetProfileOnDevice,
  isAdminJekaProfile,
  isLocalHomeServer,
  isProfileRememberedOnDevice,
  loadSharedActiveProfileId,
  loadSharedProfiles,
  rememberProfileOnDevice,
  saveSharedActiveProfileId,
  syncSharedProfilesFromServer,
} from '../services/deviceContinuityService';
import {
  KLUBNICHKA_CATEGORIES,
  fetchKlubnichkaCatalog,
  type KlubnichkaCategoryId,
  type KlubnichkaSortMode,
  type KlubnichkaSourceId,
  type KlubnichkaVideoCard,
} from '../services/klubnichkaService';
import { mapKlubCardToCinemetaItem } from '../components/tv/SmartTvKlubnichkaSection';
import {
  INITIAL_SPOTIFY_TRACKS,
  proxyMusicCover,
  type SpotifyTrackItem,
} from '../components/tv/SmartTvMusicSpotifySection';
import {
  loadLocalProfileMusicState,
  pullAndMergeProfileMusicState,
  type SyncedMusicTrack,
} from '../services/musicProfileSyncService';
import {
  fetchRemoteDevicesSnapshot,
  resolveRemoteApiEndpoint,
  sendRemoteCommand,
  subscribeRemoteDevices,
  type ResolvedRemoteEndpoint,
} from '../services/remoteControlClient';
import {
  formatRemoteTime,
  inferLiveTvQualityBadge,
  isRemoteDeviceActivelyPlaying,
  resolveAutoActiveTargetDevice,
  scoreRemoteDevicePriority,
  type RemoteCommandType,
  type RemoteDeviceKind,
  type RemoteDeviceState,
  type RemoteMusicState,
  type RemoteProfileSummary,
  type RemoteRadioState,
} from '../utils/remoteControlProtocol';
import {
  searchIedemVod,
} from '../services/iedemVodService';
import {
  DEFAULT_SMART_FAVORITE_TV_CHANNELS,
  fetchTvChannelsByCountry,
  resolveSafeTvChannelLogo,
} from '../services/tvApi';
import {
  DEFAULT_SMART_FAVORITE_RADIO_STATIONS,
} from '../store/useRadioStore';
import { fetchStationsByCountry } from '../services/radioBrowserApi';
import {
  fetchEpgForCountry,
  formatEpgTime,
  getEpgProgressPercent,
  resolveChannelEpg,
  useEpgRevision,
} from '../services/epgService';
import {
  LOCAL_AUDIO_ZONE_ID,
  groupAudioZones,
  playTrackOnAudioZone,
  refreshAudioZones,
  resolveSonosGroupHost,
  sendAudioZoneTransport,
  setActiveAudioZoneId,
  setAudioZoneMute,
  setAudioZoneVolume,
  useAudioZones,
} from '../services/audioZonesClient';
import {
  resolveRemoteActivePlaybackOwner,
  resolveRemoteAudioTransferAction,
  resolveRemoteCardVolumeTargetZone,
} from '../utils/remoteAudioZoneRouting';
import {
  buildVodHandoffPayload,
  classifyRemoteSearchBucket,
  createDurationSleepTimer,
  createEndOfEpisodeSleepTimer,
  evaluateSleepTimerTick,
  extractRemoteItemYear,
  findHandoffTargetTvDevice,
  isRemoteProfileUnlockedForDevice,
  processRemoteSearchResults,
  toLiveTvRecallChannel,
  updatePreviousLiveTvChannel,
  verifyRemoteProfilePin,
  type LiveTvRecallChannel,
  type RemoteSearchCategoryFilter,
  type RemoteSearchSortMode,
  type RemoteSearchYearFilter,
  type SleepTimerState,
} from '../utils/remoteSmartHelpers';
import {
  AudioZonesModal,
} from '../components/hifi/AudioZonesDrawer';
import { RemoteFullPlayerModal } from '../components/remote/RemoteFullPlayerModal';
import {
  RemoteVodDetailModal,
  resolveEpisodeWatchStatus,
  type RemoteDetailItem,
  type RemoteEpisodeProgressEntry,
} from '../components/remote/RemoteVodDetailModal';
import {
  RemoteCatalogBrowser,
  type RemoteBrowseSectionId,
} from '../components/remote/RemoteCatalogBrowser';
import {
  dedupeRadioFavoriteStations,
  isSameRadioStation,
} from '../utils/radioStationMatch';
import { getRadioStationSyncKey } from '../shared/continuitySync.mjs';
import {
  REMOTE_NAV_SESSION_STORAGE_KEY,
  resolveRestoredRemoteSessionNav,
  saveRemoteSessionNavToStorage,
} from '../utils/sessionPlaybackPersistence';
import type { Station, TvChannel } from '../types/radio';

interface FilmioRemoteViewProps {
  onOpenFullApp?: () => void;
}

type RemoteTabId = 'remote' | 'continue' | 'search' | 'live' | 'catalog' | 'adult_18' | 'klubnichka';
type RemoteSheetId =
  | null
  | 'profiles'
  | 'devices'
  | 'episodes'
  | 'subtitles'
  | 'audio'
  | 'sources'
  | 'keyboard'
  | 'sleep_timer';

interface RemoteCatalogItem {
  id: string;
  imdbId?: string;
  kpId?: string;
  iedemFid?: number;
  ytVideoId?: string;
  ytChannel?: string;
  ytDuration?: string;
  ytDurationSec?: number;
  ytViews?: string;
  name: string;
  nameOriginal?: string;
  country?: string;
  type: 'movie' | 'series';
  poster?: string;
  releaseInfo?: string;
  rating?: string;
  genres?: string[];
  networkBadge?: string;
  sourceOrder?: number;
  season?: number;
  episode?: number;
  currentTime?: number;
  duration?: number;
  updatedAt?: number;
  watched?: boolean;
  isNextUp?: boolean;
  totalEpisodesInSeason?: number;
  totalSeasons?: number;
  episodesSortDesc?: boolean;
  episodeProgressMap?: Record<string, RemoteEpisodeProgressEntry>;
}

function triggerSoftHaptic(ms = 12): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore
  }
}

function DeviceGlyph({ kind, className = 'w-4 h-4' }: { kind: RemoteDeviceKind; className?: string }) {
  if (kind === 'tv') return <Tv className={className} />;
  if (kind === 'tablet') return <Tablet className={className} />;
  if (kind === 'phone') return <Smartphone className={className} />;
  return <Monitor className={className} />;
}

function RemoteTvLogo({
  name,
  logo,
  epgIcon,
  imgClassName,
  fallbackClassName,
  iconClassName = 'w-4 h-4',
}: {
  name: string;
  logo?: string | null;
  epgIcon?: string | null;
  imgClassName: string;
  fallbackClassName: string;
  iconClassName?: string;
}) {
  const safeSrc = resolveSafeTvChannelLogo(name, logo, epgIcon);
  const [failedSrc, setFailedSrc] = useState<string>('');
  if (!safeSrc || failedSrc === safeSrc) {
    return (
      <div className={fallbackClassName}>
        <Tv className={iconClassName} />
      </div>
    );
  }
  return (
    <img
      src={safeSrc}
      alt={name}
      loading="lazy"
      onError={() => setFailedSrc(safeSrc)}
      className={imgClassName}
    />
  );
}

const REMOTE_PREFERRED_DEVICE_KEY = 'filmio_remote_preferred_device_v1';

function getDeviceSortRank(kind: RemoteDeviceKind): number {
  if (kind === 'tv') return 0;
  if (kind === 'desktop') return 1;
  if (kind === 'tablet') return 2;
  return 3;
}

export const FilmioRemoteView: React.FC<FilmioRemoteViewProps> = ({ onOpenFullApp }) => {
  const [profiles, setProfiles] = useState<SharedTvProfile[]>(() => loadSharedProfiles());
  const [selectedProfileId, setSelectedProfileId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const fromUrl = (sp.get('profile') || sp.get('profileId') || '').trim();
      if (fromUrl) return fromUrl;
    }
    return loadSharedActiveProfileId() || 'p1';
  });
  const [unlockedProfileTokens, setUnlockedProfileTokens] = useState<Record<string, string>>({});
  const [authRevision, setAuthRevision] = useState<number>(0);
  const [gateSelectedProfileId, setGateSelectedProfileId] = useState<string | null>(null);
  const [gatePinDraft, setGatePinDraft] = useState<string>('');
  const [gatePinError, setGatePinError] = useState<string>('');
  const [pinPromptProfile, setPinPromptProfile] = useState<SharedTvProfile | null>(null);
  const [pinDraft, setPinDraft] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');

  const [endpoint, setEndpoint] = useState<ResolvedRemoteEndpoint | null>(null);
  const [isSseConnected, setIsSseConnected] = useState<boolean>(false);
  const [isRefreshingDevices, setIsRefreshingDevices] = useState<boolean>(false);
  const [syncTick, setSyncTick] = useState<number>(0);
  const lastHiddenAtRef = useRef<number>(0);
  const lastWakeSyncAtRef = useRef<number>(0);
  const [devices, setDevices] = useState<RemoteDeviceState[]>([]);
  const [profileSummaries, setProfileSummaries] = useState<RemoteProfileSummary[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return window.localStorage.getItem(REMOTE_PREFERRED_DEVICE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [isSessionExplicitPin, setIsSessionExplicitPin] = useState<boolean>(false);

  const initialRemoteSessionNav = useMemo(() => {
    const bootProfile =
      profiles.find((p) => p.id === selectedProfileId) || profiles[0];
    const bootAdult = canProfileAccessAdult(bootProfile);
    const bootKlub = bootAdult && isAdminJekaProfile(bootProfile);
    let rawNav: string | null = null;
    try {
      rawNav =
        typeof window !== 'undefined' && window.sessionStorage
          ? window.sessionStorage.getItem(REMOTE_NAV_SESSION_STORAGE_KEY)
          : null;
    } catch {
      rawNav = null;
    }
    return resolveRestoredRemoteSessionNav(rawNav, {
      canAccessAdult18: bootAdult,
      canAccessKlubnichka: bootKlub,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [activeTab, setActiveTab] = useState<RemoteTabId>(
    () => initialRemoteSessionNav.activeTab as RemoteTabId
  );
  const [selectedCatalogSection, setSelectedCatalogSection] =
    useState<RemoteBrowseSectionId>(
      () => initialRemoteSessionNav.selectedCatalogSection as RemoteBrowseSectionId
    );
  const [detailModalItem, setDetailModalItem] = useState<RemoteDetailItem | null>(null);
  const isMiniPopupMode = useMemo(() => {
    if (typeof window === 'undefined') return false;
    try {
      return new URLSearchParams(window.location.search).get('mini') === '1';
    } catch {
      return false;
    }
  }, []);
  const [isMiniDetached, setIsMiniDetached] = useState<boolean>(false);
  const [isMiniCollapsed, setIsMiniCollapsed] = useState<boolean>(false);
  const [isMiniDpadOpen, setIsMiniDpadOpen] = useState<boolean>(false);
  const [miniPos, setMiniPos] = useState<{ x: number; y: number } | null>(null);
  const miniCardRef = useRef<HTMLDivElement | null>(null);
  const miniDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    cardW: number;
    cardH: number;
  } | null>(null);
  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const { canInstall: canInstallRemotePwa, promptInstall: handleInstallRemotePwa } =
    usePwaInstallPrompt();

  const [remoteTheme, setRemoteTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    try {
      return localStorage.getItem('filmio_remote_theme_v1') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
  });

  useEffect(() => {
    try {
      localStorage.setItem('filmio_remote_theme_v1', remoteTheme);
    } catch {
      // ignore
    }
    const bgHex = remoteTheme === 'light' ? '#F3F3F7' : '#000000';
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      m.setAttribute('content', bgHex);
    });
    document.documentElement.style.backgroundColor = bgHex;
    document.body.style.backgroundColor = bgHex;
    if (pipWindow && !pipWindow.closed) {
      pipWindow.document.documentElement.style.backgroundColor = bgHex;
      pipWindow.document.body.style.backgroundColor = bgHex;
    }
  }, [pipWindow, remoteTheme]);

  // Keep floating mini-player clamped inside viewport on window resize
  useEffect(() => {
    if (!isMiniDetached || !miniPos) return;
    const onResize = () => {
      const el = miniCardRef.current;
      const cardW = el?.offsetWidth || 360;
      const cardH = el?.offsetHeight || 280;
      setMiniPos((prev) => {
        if (!prev) return prev;
        const maxX = Math.max(8, window.innerWidth - cardW - 8);
        const maxY = Math.max(8, window.innerHeight - cardH - 8);
        return {
          x: Math.max(8, Math.min(maxX, prev.x)),
          y: Math.max(8, Math.min(maxY, prev.y)),
        };
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [isMiniDetached, miniPos]);

  // Close Document Picture-in-Picture cleanly on unmount
  useEffect(() => {
    return () => {
      if (pipWindow && !pipWindow.closed) {
        try {
          pipWindow.close();
        } catch {
          // ignore
        }
      }
    };
  }, [pipWindow]);

  useEffect(() => {
    const syncFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  const handleToggleRemoteTheme = useCallback(() => {
    triggerSoftHaptic(10);
    setRemoteTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const handlePopoutMiniWindow = useCallback(async () => {
    triggerSoftHaptic(12);
    // 1. Best experience on HTTPS Chrome/Edge/Arc: Always-on-Top OS Floating Window via Document Picture-in-Picture
    const docPip = (
      window as Window & {
        documentPictureInPicture?: {
          window?: Window | null;
          requestWindow: (opts: { width: number; height: number }) => Promise<Window>;
        };
      }
    ).documentPictureInPicture;

    if (docPip && typeof docPip.requestWindow === 'function') {
      try {
        if (pipWindow && !pipWindow.closed) {
          pipWindow.focus();
          return;
        }
        const win = await docPip.requestWindow({ width: 382, height: 530 });
        win.document.title = 'Filmio Mini Remote';
        const bgHex = remoteTheme === 'light' ? '#F3F3F7' : '#000000';
        win.document.documentElement.style.backgroundColor = bgHex;
        win.document.body.style.backgroundColor = bgHex;
        win.document.body.style.margin = '0';

        // Copy all active stylesheets into the PiP document so Tailwind & Apple HIG styles render 1:1
        Array.from(document.styleSheets).forEach((sheet) => {
          try {
            if (sheet.href) {
              const link = win.document.createElement('link');
              link.rel = 'stylesheet';
              link.href = sheet.href;
              win.document.head.appendChild(link);
            } else {
              const rules = Array.from(sheet.cssRules || [])
                .map((r) => r.cssText)
                .join('\n');
              if (rules) {
                const style = win.document.createElement('style');
                style.textContent = rules;
                win.document.head.appendChild(style);
              }
            }
          } catch {
            // ignore cross-origin stylesheets
          }
        });

        win.addEventListener('pagehide', () => {
          setPipWindow((cur) => (cur === win ? null : cur));
        });
        setPipWindow(win);
        setIsMiniDetached(false);
        return;
      } catch {
        // Fall through to popup window / floating mini-player
      }
    }

    // 2. Desktop HTTP LAN / Safari / Firefox: Detached standalone OS Popup Window (`/remote?mini=1`)
    const isCoarsePointer =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches &&
      window.innerWidth < 1024;
    if (!isCoarsePointer) {
      const popupUrl = `${window.location.origin}/remote?mini=1`;
      const left = Math.max(20, window.screenX + window.outerWidth - 410);
      const top = Math.max(40, window.screenY + 60);
      const opened = window.open(
        popupUrl,
        'filmio_mini_remote',
        `popup=yes,width=388,height=560,left=${left},top=${top},menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes`
      );
      if (opened) {
        opened.focus();
        setIsMiniDetached(false);
        return;
      }
    }

    // 3. iPad / iPhone / PWA / popup blocked fallback: Draggable Floating Mini-Player inside page
    setIsMiniDetached(true);
    setIsMiniCollapsed(false);
    setActiveTab((cur) => (cur === 'remote' ? 'continue' : cur));
  }, [pipWindow, remoteTheme]);

  const handleMiniDragStart = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('button')) return;
    const card = miniCardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    miniDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
      cardW: rect.width,
      cardH: rect.height,
    };
  }, []);

  const handleMiniDragMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = miniDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const maxX = Math.max(8, window.innerWidth - drag.cardW - 8);
    const maxY = Math.max(8, window.innerHeight - drag.cardH - 8);
    const nextX = Math.max(8, Math.min(maxX, drag.origX + (e.clientX - drag.startX)));
    const nextY = Math.max(8, Math.min(maxY, drag.origY + (e.clientY - drag.startY)));
    setMiniPos({ x: nextX, y: nextY });
  }, []);

  const handleMiniDragEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = miniDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    miniDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }, []);

  const [isWideLayout, setIsWideLayout] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setIsWideLayout(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [openSheet, setOpenSheet] = useState<RemoteSheetId>(null);
  const [navPadMode, setNavPadMode] = useState<'touchpad' | 'dpad'>('touchpad');
  const [isNavPadOpen, setIsNavPadOpen] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Local optimistic scrubber while dragging
  const [scrubSec, setScrubSec] = useState<number | null>(null);
  const [episodesSheetSeason, setEpisodesSheetSeason] = useState<number>(1);
  const [episodesSortDesc, setEpisodesSortDesc] = useState<boolean>(false);
  const [cinemetaEpisodesBySeries, setCinemetaEpisodesBySeries] = useState<
    Record<
      string,
      {
        backdrop?: string;
        seasons: Record<
          number,
          Array<{
            season: number;
            episode: number;
            title?: string;
            thumbnail?: string;
            overview?: string;
            released?: string;
          }>
        >;
      }
    >
  >({});
  const fetchedCinemetaSeriesRef = useRef<Set<string>>(new Set());
  const [remoteKeyboardText, setRemoteKeyboardText] = useState<string>('');

  // Tab 2: Continue Watching & Saved for selectedProfileId (strictly non-adult + isolated adult18Items)
  const [continueItems, setContinueItems] = useState<RemoteCatalogItem[]>([]);
  const [savedItems, setSavedItems] = useState<RemoteCatalogItem[]>([]);
  const [adult18Items, setAdult18Items] = useState<RemoteCatalogItem[]>([]);
  const [continueCategory, setContinueCategory] = useState<
    'all' | 'series' | 'movies' | 'shows' | 'favorites'
  >('all');
  const [continueFilterQuery, setContinueFilterQuery] = useState<string>('');
  const [continueExpanded, setContinueExpanded] = useState<boolean>(false);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState<boolean>(false);

  // Separate Tab: Cinema 18+ Full Catalog (Movies, Series, Search, Filters + Separate 18+ History)
  const [adultMediaFilter, setAdultMediaFilter] = useState<AdultMediaFilter | 'history'>('all');
  const [adultThemeFilter, setAdultThemeFilter] = useState<AdultThemeFilter>('all');
  const [adultSortBy, setAdultSortBy] = useState<AdultSortOption>('erotic_desc');
  const [adultSearchQuery, setAdultSearchQuery] = useState<string>('');
  const [debouncedAdultSearch, setDebouncedAdultSearch] = useState<string>('');
  const [adultCatalogItems, setAdultCatalogItems] = useState<CinemetaItem[]>([]);
  const [adultCatalogPage, setAdultCatalogPage] = useState<number>(1);
  const [adultCatalogHasMore, setAdultCatalogHasMore] = useState<boolean>(false);
  const [isLoadingAdultCatalog, setIsLoadingAdultCatalog] = useState<boolean>(false);
  const [isLoadingMoreAdult, setIsLoadingMoreAdult] = useState<boolean>(false);
  const [openingAdultId, setOpeningAdultId] = useState<string | null>(null);
  const adultFetchSeqRef = useRef<number>(0);

  // Separate Tab: Klubnichka 18+ Private Catalog (JEKA admin only, zero watch history)
  const [klubSource, setKlubSource] = useState<KlubnichkaSourceId>('all');
  const [klubCategory, setKlubCategory] = useState<KlubnichkaCategoryId>('latest_hd');
  const [klubSort, setKlubSort] = useState<KlubnichkaSortMode>('latest');
  const [klubFreshOffset, setKlubFreshOffset] = useState<number>(0);
  const [klubSearchQuery, setKlubSearchQuery] = useState<string>('');
  const [debouncedKlubSearch, setDebouncedKlubSearch] = useState<string>('');
  const [klubItems, setKlubItems] = useState<KlubnichkaVideoCard[]>([]);
  const [klubPage, setKlubPage] = useState<number>(1);
  const [klubHasMore, setKlubHasMore] = useState<boolean>(false);
  const [isLoadingKlub, setIsLoadingKlub] = useState<boolean>(false);
  const [isLoadingMoreKlub, setIsLoadingMoreKlub] = useState<boolean>(false);
  const klubFetchSeqRef = useRef<number>(0);
  const [isOthersMenuOpen, setIsOthersMenuOpen] = useState<boolean>(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (window.innerWidth < 1180) return false;
    try {
      const stored = localStorage.getItem('filmio_remote_sidebar_v1');
      if (stored === '1') return true;
      if (stored === '0') return false;
    } catch {
      // ignore
    }
    return true;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let lastWidth = window.innerWidth;
    const onResize = () => {
      const nextWidth = window.innerWidth;
      if (nextWidth < 1180 && nextWidth < lastWidth) {
        setIsSidebarOpen(false);
      } else if (lastWidth < 1180 && nextWidth >= 1180) {
        try {
          if (localStorage.getItem('filmio_remote_sidebar_v1') !== '0') {
            setIsSidebarOpen(true);
          }
        } catch {
          setIsSidebarOpen(true);
        }
      }
      lastWidth = nextWidth;
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const toggleRemoteSidebar = useCallback(() => {
    triggerSoftHaptic(8);
    setIsSidebarOpen((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined' && window.innerWidth >= 1180) {
        try {
          localStorage.setItem('filmio_remote_sidebar_v1', next ? '1' : '0');
        } catch {
          // ignore
        }
      }
      return next;
    });
  }, []);

  // Tab 3: Unified Search (driven directly from the persistent Top-Bar Search input)
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<RemoteCatalogItem[]>([]);
  const [brokenSearchPosterIds, setBrokenSearchPosterIds] = useState<Set<string>>(() => new Set());
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchCatFilter, setSearchCatFilter] = useState<RemoteSearchCategoryFilter>('all');
  const [searchYearFilter, setSearchYearFilter] = useState<RemoteSearchYearFilter>('all');
  const [searchSortMode, setSearchSortMode] = useState<RemoteSearchSortMode>('relevance');
  const handleSearchPosterMissing = useCallback((missingId: string) => {
    const clean = String(missingId || '').trim();
    if (!clean) return;
    setBrokenSearchPosterIds((prev) => {
      if (prev.has(clean)) return prev;
      const next = new Set(prev);
      next.add(clean);
      return next;
    });
  }, []);
  const headerSearchDesktopInputRef = useRef<HTMLInputElement | null>(null);
  const headerSearchMobileInputRef = useRef<HTMLInputElement | null>(null);
  const prevTabBeforeSearchRef = useRef<RemoteTabId | null>(null);

  const handleHeaderSearchChange = useCallback(
    (nextVal: string) => {
      setSearchQuery(nextVal);
      if (nextVal.trim().length > 0) {
        if (activeTab !== 'search') {
          prevTabBeforeSearchRef.current = activeTab;
          setActiveTab('search');
        }
      } else {
        setSearchCatFilter('all');
        setSearchYearFilter('all');
        setSearchSortMode('relevance');
        if (
          prevTabBeforeSearchRef.current &&
          prevTabBeforeSearchRef.current !== 'search'
        ) {
          const restoreTab = prevTabBeforeSearchRef.current;
          prevTabBeforeSearchRef.current = null;
          setActiveTab(restoreTab);
        }
      }
    },
    [activeTab]
  );

  const handleHeaderSearchClear = useCallback(() => {
    setSearchQuery('');
    setSearchCatFilter('all');
    setSearchYearFilter('all');
    setSearchSortMode('relevance');
    if (
      prevTabBeforeSearchRef.current &&
      prevTabBeforeSearchRef.current !== 'search'
    ) {
      const restoreTab = prevTabBeforeSearchRef.current;
      prevTabBeforeSearchRef.current = null;
      setActiveTab(restoreTab);
    }
  }, []);

  const focusHeaderSearch = useCallback(() => {
    setActiveTab('search');
    window.setTimeout(() => {
      const desktopEl = headerSearchDesktopInputRef.current;
      if (desktopEl && desktopEl.offsetParent !== null) {
        desktopEl.focus();
        return;
      }
      headerSearchMobileInputRef.current?.focus();
    }, 30);
  }, []);

  const processedSearch = useMemo(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      return {
        items: [] as RemoteCatalogItem[],
        countsByCategory: { all: 0, movie: 0, series: 0, show: 0 } as Record<
          RemoteSearchCategoryFilter,
          number
        >,
        groupedSections: [] as Array<{
          bucket: 'movie' | 'series' | 'show';
          label: string;
          items: RemoteCatalogItem[];
        }>,
      };
    }
    const rawPool: RemoteCatalogItem[] = [];
    // Instant local matches from user's own Library/Favorites (non-adult isolated)
    for (const item of [...continueItems, ...savedItems]) {
      if (matchesSmartSearch(item.name, q) || (item.nameOriginal && matchesSmartSearch(item.nameOriginal, q))) {
        rawPool.push({
          ...item,
          networkBadge: item.networkBadge || 'Biblioteca ta',
        });
      }
    }
    for (const item of searchResults) {
      rawPool.push(item);
    }
    return processRemoteSearchResults(rawPool, q, {
      category: searchCatFilter,
      yearFilter: searchYearFilter,
      sortMode: searchSortMode,
      limit: 48,
      brokenPosterIds: brokenSearchPosterIds,
    });
  }, [
    searchQuery,
    continueItems,
    savedItems,
    searchResults,
    searchCatFilter,
    searchYearFilter,
    searchSortMode,
    brokenSearchPosterIds,
  ]);
  const combinedSearchResults = processedSearch.items;

  // Tab 4: Live TV, Radio & Music (Audio Sources live in the header Speaker icon modal)
  const [liveSubTab, setLiveSubTab] = useState<'tv' | 'radio' | 'music' | 'audio'>(() =>
    initialRemoteSessionNav.liveSubTab === 'audio' ? 'tv' : initialRemoteSessionNav.liveSubTab
  );
  const [tvFilter, setTvFilter] = useState<string>('');
  const [tvRegion, setTvRegion] = useState<'FAV' | 'RO' | 'RU' | 'MD'>('FAV');
  const [tvChannels, setTvChannels] = useState<TvChannel[]>(DEFAULT_SMART_FAVORITE_TV_CHANNELS);
  const [tvFavorites, setTvFavorites] = useState<TvChannel[]>(DEFAULT_SMART_FAVORITE_TV_CHANNELS);
  const [isLoadingTv, setIsLoadingTv] = useState<boolean>(false);

  const [musicSubMode, setMusicSubMode] = useState<'favorites' | 'recent' | 'charts'>('favorites');
  const [musicFilter, setMusicFilter] = useState<string>('');
  const [debouncedMusicFilter, setDebouncedMusicFilter] = useState<string>('');
  const [musicLikedTracks, setMusicLikedTracks] = useState<SyncedMusicTrack[]>(() =>
    loadLocalProfileMusicState(loadSharedActiveProfileId()).likedTracks
  );
  const [musicRecentTracks, setMusicRecentTracks] = useState<SyncedMusicTrack[]>(() =>
    loadLocalProfileMusicState(loadSharedActiveProfileId()).recentTracks
  );
  const [musicChartTracks, setMusicChartTracks] = useState<SpotifyTrackItem[]>(
    INITIAL_SPOTIFY_TRACKS
  );
  const [musicSearchResults, setMusicSearchResults] = useState<SpotifyTrackItem[]>([]);
  const [isLoadingMusic, setIsLoadingMusic] = useState<boolean>(false);
  const [isSearchingMusic, setIsSearchingMusic] = useState<boolean>(false);
  const [startingMusicTrackId, setStartingMusicTrackId] = useState<string | null>(null);
  const loadedMusicChartsRef = useRef<boolean>(false);

  const [radioFilter, setRadioFilter] = useState<string>('');
  const [radioRegion, setRadioRegion] = useState<'FAV' | 'RO' | 'RU' | 'IT'>(
    () => initialRemoteSessionNav.radioRegion
  );

  // Persist active /remote tab & live sub-tab in sessionStorage so browser refresh keeps user on Radio/active tab
  useEffect(() => {
    try {
      if (typeof window === 'undefined' || !window.sessionStorage) return;
      saveRemoteSessionNavToStorage(window.sessionStorage, {
        activeTab,
        liveSubTab,
        radioRegion,
        selectedCatalogSection,
        savedAt: Date.now(),
      });
    } catch {
      // ignore
    }
  }, [activeTab, liveSubTab, radioRegion, selectedCatalogSection]);
  const [radioStations, setRadioStations] = useState<Station[]>(
    DEFAULT_SMART_FAVORITE_RADIO_STATIONS
  );
  const [radioFavorites, setRadioFavorites] = useState<Station[]>(() =>
    dedupeRadioFavoriteStations(DEFAULT_SMART_FAVORITE_RADIO_STATIONS)
  );
  const [radioNowPlayingMap, setRadioNowPlayingMap] = useState<Record<string, string>>({});
  const [isLoadingRadio, setIsLoadingRadio] = useState<boolean>(false);
  const [isFullPlayerOpen, setIsFullPlayerOpen] = useState<boolean>(false);

  const audioZonesState = useAudioZones(true);
  const [isAudioZonesModalOpen, setIsAudioZonesModalOpen] = useState<boolean>(false);
  // Safety invariant: ALWAYS boot Radio output targeting the selected device (Mac/TV),
  // NEVER silently inheriting a home Sonos/Devialet speaker from a previous session!
  const [radioOutputZoneId, setRadioOutputZoneId] = useState<string>(LOCAL_AUDIO_ZONE_ID);
  const [zoneRadioState, setZoneRadioState] = useState<{
    zoneId: string;
    zoneName: string;
    station: Station;
    playing: boolean;
  } | null>(null);
  const [startingRadioStationId, setStartingRadioStationId] = useState<string | null>(null);
  const onlineAudioZonesCount = useMemo(
    () => audioZonesState.zones.filter((z) => z.online && !z.hidden).length,
    [audioZonesState.zones]
  );
  const activeHardwareAudioZone = useMemo(
    () =>
      audioZonesState.activeZoneId !== LOCAL_AUDIO_ZONE_ID
        ? audioZonesState.zones.find((z) => z.id === audioZonesState.activeZoneId && z.online) || null
        : null,
    [audioZonesState.activeZoneId, audioZonesState.zones]
  );

  const epgRevision = useEpgRevision();

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    triggerSoftHaptic(10);
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const currentlyFs = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
    if (currentlyFs) {
      if (typeof doc.exitFullscreen === 'function') {
        void doc.exitFullscreen().catch(() => {});
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        void Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
      }
      return;
    }
    if (typeof rootEl.requestFullscreen === 'function') {
      void rootEl.requestFullscreen().catch(() => {
        showToast('Pentru Fullscreen pe iPhone/iPad folosește Adaugă pe ecranul principal');
      });
    } else if (typeof rootEl.webkitRequestFullscreen === 'function') {
      void Promise.resolve(rootEl.webkitRequestFullscreen()).catch(() => {
        showToast('Pentru Fullscreen pe iPhone/iPad folosește Adaugă pe ecranul principal');
      });
    } else {
      showToast('Pentru Fullscreen pe iPhone/iPad folosește Adaugă pe ecranul principal');
    }
  }, [showToast]);

  useEffect(() => {
    document.title = 'Filmio Remote';
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Load shared profiles from cloud/local once on mount
  useEffect(() => {
    let cancelled = false;
    void syncSharedProfilesFromServer().then((synced) => {
      if (!cancelled && Array.isArray(synced) && synced.length > 0) {
        setProfiles(synced);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === selectedProfileId) || profiles[0],
    [profiles, selectedProfileId]
  );
  const isRemoteAccessUnlocked = useMemo(() => {
    if (!activeProfile) return false;
    return isRemoteProfileUnlockedForDevice({
      profile: activeProfile,
      sessionUnlockedToken: unlockedProfileTokens[activeProfile.id] || null,
      isDeviceRemembered: isProfileRememberedOnDevice(activeProfile),
    });
  }, [activeProfile, unlockedProfileTokens, authRevision]);

  const gateSelectedProfile = useMemo(
    () =>
      gateSelectedProfileId
        ? profiles.find((p) => p.id === gateSelectedProfileId) || null
        : null,
    [profiles, gateSelectedProfileId]
  );

  const canAccessAdult18 = useMemo(
    () => isRemoteAccessUnlocked && canProfileAccessAdult(activeProfile),
    [isRemoteAccessUnlocked, activeProfile]
  );
  const canAccessKlubnichka = useMemo(
    () => isRemoteAccessUnlocked && canAccessAdult18 && isAdminJekaProfile(activeProfile),
    [isRemoteAccessUnlocked, canAccessAdult18, activeProfile]
  );

  useEffect(() => {
    if (!canAccessAdult18 && activeTab === 'adult_18') {
      setActiveTab('continue');
      setAdultCatalogItems([]);
    }
    if (!canAccessKlubnichka && activeTab === 'klubnichka') {
      setActiveTab('continue');
      setKlubItems([]);
    }
    if (activeTab !== 'adult_18' && activeTab !== 'klubnichka') {
      setIsOthersMenuOpen(false);
    }
  }, [canAccessAdult18, canAccessKlubnichka, activeTab, selectedProfileId]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedKlubSearch(klubSearchQuery.trim()), 320);
    return () => window.clearTimeout(t);
  }, [klubSearchQuery]);

  // Lazy-load Klubnichka catalog ONLY when JEKA opens Klubnichka from the sidebar
  useEffect(() => {
    if (activeTab !== 'klubnichka' || !canAccessKlubnichka) return;
    const mySeq = ++klubFetchSeqRef.current;
    const startPage = 1 + klubFreshOffset;
    setKlubPage(startPage);
    setIsLoadingKlub(true);
    void fetchKlubnichkaCatalog({
      source: klubSource,
      category: klubCategory,
      sort: klubSort,
      query: debouncedKlubSearch,
      page: startPage,
    })
      .then((res) => {
        if (mySeq !== klubFetchSeqRef.current) return;
        setKlubItems(res.items);
        setKlubHasMore(res.hasMore);
      })
      .catch(() => {
        if (mySeq !== klubFetchSeqRef.current) return;
        setKlubItems([]);
        setKlubHasMore(false);
      })
      .finally(() => {
        if (mySeq === klubFetchSeqRef.current) {
          setIsLoadingKlub(false);
        }
      });
  }, [activeTab, canAccessKlubnichka, klubSource, klubCategory, klubSort, debouncedKlubSearch, klubFreshOffset]);

  const handleLoadMoreKlub = useCallback(() => {
    if (isLoadingMoreKlub || !klubHasMore) return;
    const nextPage = klubPage + 1;
    const mySeq = ++klubFetchSeqRef.current;
    setIsLoadingMoreKlub(true);
    void fetchKlubnichkaCatalog({
      source: klubSource,
      category: klubCategory,
      sort: klubSort,
      query: debouncedKlubSearch,
      page: nextPage,
    })
      .then((res) => {
        if (mySeq !== klubFetchSeqRef.current) return;
        setKlubItems((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...res.items.filter((x) => !seen.has(x.id))];
        });
        setKlubPage(nextPage);
        setKlubHasMore(res.hasMore);
      })
      .finally(() => {
        if (mySeq === klubFetchSeqRef.current) {
          setIsLoadingMoreKlub(false);
        }
      });
  }, [isLoadingMoreKlub, klubHasMore, klubPage, klubSource, klubCategory, klubSort, debouncedKlubSearch]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedAdultSearch(adultSearchQuery.trim()), 300);
    return () => window.clearTimeout(t);
  }, [adultSearchQuery]);

  // Lazy-load full Cinema 18+ catalog ONLY when user opens Cinema 18+ from the sidebar
  useEffect(() => {
    if (activeTab !== 'adult_18' || !canAccessAdult18 || adultMediaFilter === 'history') return;
    const mySeq = ++adultFetchSeqRef.current;
    setAdultCatalogPage(1);
    setIsLoadingAdultCatalog(true);
    void fetchAdult18CatalogPage({
      mediaType: adultMediaFilter,
      themeFilter: adultThemeFilter,
      sortBy: adultSortBy,
      uiLang: activeProfile?.uiLang || 'ro',
      query: debouncedAdultSearch,
      page: 1,
    })
      .then((res) => {
        if (mySeq !== adultFetchSeqRef.current) return;
        setAdultCatalogItems(res.items);
        setAdultCatalogHasMore(res.hasMore);
      })
      .finally(() => {
        if (mySeq === adultFetchSeqRef.current) {
          setIsLoadingAdultCatalog(false);
        }
      });
  }, [
    activeTab,
    canAccessAdult18,
    adultMediaFilter,
    adultThemeFilter,
    adultSortBy,
    debouncedAdultSearch,
    activeProfile?.uiLang,
  ]);

  const displayedAdultCatalog = useMemo(
    () => sortAdult18CatalogItems(adultCatalogItems, adultSortBy),
    [adultCatalogItems, adultSortBy]
  );

  const handleLoadMoreAdultCatalog = useCallback(() => {
    if (isLoadingMoreAdult || !adultCatalogHasMore || adultMediaFilter === 'history') return;
    const nextPage = adultCatalogPage + 1;
    const mySeq = ++adultFetchSeqRef.current;
    setIsLoadingMoreAdult(true);
    void fetchAdult18CatalogPage({
      mediaType: adultMediaFilter,
      themeFilter: adultThemeFilter,
      sortBy: adultSortBy,
      uiLang: activeProfile?.uiLang || 'ro',
      query: debouncedAdultSearch,
      page: nextPage,
    })
      .then((res) => {
        if (mySeq !== adultFetchSeqRef.current) return;
        setAdultCatalogItems((prev) => mergeAdult18CatalogItems(prev, res.items));
        setAdultCatalogPage(nextPage);
        setAdultCatalogHasMore(res.hasMore);
      })
      .finally(() => {
        if (mySeq === adultFetchSeqRef.current) {
          setIsLoadingMoreAdult(false);
        }
      });
  }, [
    isLoadingMoreAdult,
    adultCatalogHasMore,
    adultMediaFilter,
    adultCatalogPage,
    adultThemeFilter,
    adultSortBy,
    activeProfile?.uiLang,
    debouncedAdultSearch,
  ]);

  // Connect to QNAP SSE / Bridge SSE / Cloud Fallback
  const refreshDevicesSnapshot = useCallback(
    async (overrideEp?: ResolvedRemoteEndpoint) => {
      setIsRefreshingDevices(true);
      try {
        const ep = overrideEp || endpoint || (await resolveRemoteApiEndpoint());
        setEndpoint(ep);
        const snap = await fetchRemoteDevicesSnapshot(selectedProfileId, ep);
        setDevices(snap.devices);
        setProfileSummaries(snap.profiles);
      } catch {
        // ignore transient network errors
      } finally {
        setIsRefreshingDevices(false);
      }
    },
    [endpoint, selectedProfileId]
  );

  useEffect(() => {
    if (!isRemoteAccessUnlocked) return;
    let cancelled = false;
    let sub: { close: () => void } | null = null;

    const init = async () => {
      const ep = await resolveRemoteApiEndpoint();
      if (cancelled) return;
      setEndpoint(ep);
      await refreshDevicesSnapshot(ep);
      if (cancelled) return;
      if (ep.supportsSse) {
        sub = subscribeRemoteDevices(selectedProfileId, ep, {
          onSnapshot: (snap) => {
            if (cancelled) return;
            setDevices(snap.devices);
            setProfileSummaries(snap.profiles);
          },
          onConnectionChange: (ok) => {
            if (!cancelled) setIsSseConnected(ok);
          },
        });
      } else {
        setIsSseConnected(false);
      }
    };

    void init();

    const onBridge = () => {
      void init();
    };
    window.addEventListener('aether:local-bridge-changed', onBridge);

    return () => {
      cancelled = true;
      if (sub) sub.close();
      window.removeEventListener('aether:local-bridge-changed', onBridge);
    };
  }, [selectedProfileId, isRemoteAccessUnlocked, syncTick]);

  // Auto re-sync SSE + Progress + Library + Audio Zones when laptop/phone wakes after being hidden/asleep (>= 15s) or reconnects online
  useEffect(() => {
    if (!isRemoteAccessUnlocked) return;
    const triggerWakeSync = (force = false) => {
      const now = Date.now();
      if (!force && now - lastWakeSyncAtRef.current < 15_000) return;
      lastWakeSyncAtRef.current = now;
      setSyncTick((n) => n + 1);
      void refreshAudioZones(true).catch(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        lastHiddenAtRef.current = Date.now();
        return;
      }
      if (document.visibilityState === 'visible') {
        const hiddenForMs = lastHiddenAtRef.current > 0 ? Date.now() - lastHiddenAtRef.current : 0;
        if (hiddenForMs >= 15_000) {
          triggerWakeSync(false);
        } else {
          void refreshDevicesSnapshot();
        }
      }
    };
    const onOnline = () => triggerWakeSync(false);
    const onPageShow = (ev: PageTransitionEvent) => {
      if (ev.persisted) triggerWakeSync(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [isRemoteAccessUnlocked, refreshDevicesSnapshot]);

  const handleManualFullSync = useCallback(() => {
    triggerSoftHaptic(10);
    lastWakeSyncAtRef.current = Date.now();
    setSyncTick((n) => n + 1);
    void refreshAudioZones(true).catch(() => {});
    void syncSharedProfilesFromServer().then((synced) => {
      if (Array.isArray(synced) && synced.length > 0) setProfiles(synced);
    });
    showToast('Sincronizat');
  }, [showToast]);

  // Sort connected devices: actively playing first, then loaded/paused, then TVs -> Laptops -> Tablets -> Phones
  const sortedRemoteDevices = useMemo(
    () =>
      [...devices].sort(
        (a, b) =>
          Number(isRemoteDeviceActivelyPlaying(b)) - Number(isRemoteDeviceActivelyPlaying(a)) ||
          Number(b.mode !== 'idle') - Number(a.mode !== 'idle') ||
          getDeviceSortRank(a.deviceType) - getDeviceSortRank(b.deviceType) ||
          a.deviceName.localeCompare(b.deviceName)
      ),
    [devices]
  );

  const selectRemoteTargetDevice = useCallback(
    (deviceId: string, deviceName?: string) => {
      triggerSoftHaptic(8);
      setSelectedDeviceId(deviceId);
      setIsSessionExplicitPin(Boolean(deviceId));
      // Safety invariant: explicitly choosing TV or Laptop MUST disarm any home hardware speaker (Sonos/Devialet)
      setRadioOutputZoneId(LOCAL_AUDIO_ZONE_ID);
      setActiveAudioZoneId(LOCAL_AUDIO_ZONE_ID);
      try {
        if (deviceId) {
          window.localStorage.setItem(REMOTE_PREFERRED_DEVICE_KEY, deviceId);
        } else {
          window.localStorage.removeItem(REMOTE_PREFERRED_DEVICE_KEY);
        }
      } catch {
        // ignore storage errors
      }
      if (deviceName) {
        showToast(`Sursă activă: ${deviceName}`);
      }
    },
    [showToast]
  );

  const openFilmioInNewTab = useCallback(() => {
    triggerSoftHaptic(10);
    const targetUrl =
      window.location.hostname.toLowerCase() === 'remote.filmio.my'
        ? 'https://filmio.my/tv'
        : '/';
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
    showToast('Se deschide Filmio în filă nouă...');
  }, [showToast]);

  // Auto-select first actively playing source (recovering stale/offline pins on Home LAN while keeping Office Cloud safety guard)
  const isHomeLan = endpoint ? endpoint.transport !== 'cloud-fallback' : isLocalHomeServer();
  const targetDevice = useMemo(
    () =>
      resolveAutoActiveTargetDevice(devices, {
        pinnedDeviceId: selectedDeviceId || null,
        isSessionExplicitPin,
        isHomeLan,
      }),
    [devices, selectedDeviceId, isSessionExplicitPin, isHomeLan]
  );
  const isPinnedDeviceOffline = Boolean(
    selectedDeviceId && !targetDevice && !devices.some((d) => d.deviceId === selectedDeviceId)
  );

  // On Home LAN, when another device newly starts playing while the current device is idle/offline, follow it automatically
  const prevPlayingDeviceIdsRef = useRef<Set<string>>(new Set());
  const hasSeededPlayingDevicesRef = useRef<boolean>(false);
  useEffect(() => {
    const currentPlayingIds = new Set(
      devices.filter((d) => isRemoteDeviceActivelyPlaying(d)).map((d) => d.deviceId)
    );
    if (hasSeededPlayingDevicesRef.current && isHomeLan && devices.length > 0) {
      const newlyPlaying = devices
        .filter(
          (d) =>
            currentPlayingIds.has(d.deviceId) &&
            !prevPlayingDeviceIdsRef.current.has(d.deviceId)
        )
        .sort((a, b) => scoreRemoteDevicePriority(b) - scoreRemoteDevicePriority(a))[0];
      if (newlyPlaying) {
        setSelectedDeviceId((prev) => {
          const cur = prev ? devices.find((d) => d.deviceId === prev) : null;
          if (cur && isRemoteDeviceActivelyPlaying(cur)) return prev;
          return newlyPlaying.deviceId;
        });
        setIsSessionExplicitPin(false);
      }
    }
    if (devices.length > 0) {
      hasSeededPlayingDevicesRef.current = true;
    }
    prevPlayingDeviceIdsRef.current = currentPlayingIds;
  }, [devices, isHomeLan]);

  useEffect(() => {
    if (targetDevice?.vod?.season) {
      setEpisodesSheetSeason(targetDevice.vod.season);
    }
  }, [targetDevice?.vod?.id]);

  useEffect(() => {
    if (targetDevice?.vod?.season && openSheet !== 'episodes') {
      setEpisodesSheetSeason(targetDevice.vod.season);
    }
  }, [targetDevice?.vod?.season, openSheet]);

  // Smooth local 1-second tick for playing VOD progress bar between SSE updates
  const [liveTickSec, setLiveTickSec] = useState<number>(0);
  const vodBaseTime = targetDevice?.vod?.currentTime ?? 0;
  const vodUpdatedAt = targetDevice?.updatedAt ?? 0;
  const vodIsPlaying = Boolean(
    targetDevice?.mode === 'vod' && targetDevice.vod && !targetDevice.vod.paused && !targetDevice.vod.isLoading
  );
  const vodDuration = targetDevice?.vod?.duration ?? 0;

  useEffect(() => {
    setLiveTickSec(vodBaseTime);
    if (!vodIsPlaying) return;
    // Anchor 1s interpolation to THIS device's local monotonic receipt time (never subtract remote
    // QNAP/TV updatedAt from local Date.now() — avoids cross-device clock skew jumps!) and cap drift at +15s.
    const receivedAtLocalMs = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Math.min(
        15,
        Math.max(0, Math.floor((Date.now() - receivedAtLocalMs) / 1000))
      );
      const next =
        vodDuration > 0
          ? Math.min(vodDuration, vodBaseTime + elapsed)
          : vodBaseTime + elapsed;
      setLiveTickSec(next);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [vodBaseTime, vodUpdatedAt, vodIsPlaying, vodDuration]);

  const sendCmd = useCallback(
    async (
      type: RemoteCommandType,
      payload?: Record<string, unknown>,
      feedbackLabel?: string
    ) => {
      if (!isRemoteAccessUnlocked) return;
      triggerSoftHaptic(12);
      const targetId = targetDevice?.deviceId || '';
      if (!targetId) {
        showToast(
          isPinnedDeviceOffline
            ? 'Sursa aleasă este offline — alege un dispozitiv activ (TV sau Laptop)'
            : 'Niciun dispozitiv conectat — alege TV sau Laptop'
        );
        setOpenSheet('devices');
        return;
      }
      const ep = endpoint || (await resolveRemoteApiEndpoint());
      const res = await sendRemoteCommand(
        {
          profileId: selectedProfileId,
          targetDeviceId: targetId,
          fromDeviceName: `${detectCurrentDeviceName()} Remote`,
          type,
          payload,
        },
        ep
      );
      if (res.ok) {
        if (res.deliveredLive === false && ep.supportsSse) {
          showToast(
            `${targetDevice?.deviceName || 'Dispozitivul'} nu a confirmat live — reîncarcă tab-ul Filmio de pe el`
          );
        } else if (feedbackLabel) {
          showToast(feedbackLabel);
        }
        if (!ep.supportsSse) {
          window.setTimeout(() => {
            void refreshDevicesSnapshot(ep);
          }, 700);
        }
      } else {
        showToast(res.error || 'Nu am putut trimite comanda');
      }
    },
    [
      endpoint,
      isPinnedDeviceOffline,
      isRemoteAccessUnlocked,
      refreshDevicesSnapshot,
      selectedProfileId,
      showToast,
      targetDevice?.deviceId,
      targetDevice?.deviceName,
    ]
  );

  const rawProgressMapRef = useRef<Record<string, Record<string, unknown>>>({});

  // Load Continue Watching (with full per-episode watched map) & Favorites per active profile
  useEffect(() => {
    if (!isRemoteAccessUnlocked) return;
    let cancelled = false;
    setIsLoadingLibrary(true);

    const loadLib = async () => {
      try {
        const [progRes, savedRes] = await Promise.allSettled([
          fetch(`/api/tv-progress?profileId=${encodeURIComponent(selectedProfileId)}&fresh=1`, {
            cache: 'no-store',
          }).then((r) => (r.ok ? r.json() : null)),
          fetch(`/api/tv-saved?profileId=${encodeURIComponent(selectedProfileId)}`, {
            cache: 'no-store',
          }).then((r) => (r.ok ? r.json() : null)),
        ]);
        if (cancelled) return;

        if (progRes.status === 'fulfilled' && progRes.value) {
          const rawMap = (progRes.value.progress || progRes.value) as Record<
            string,
            {
              id?: string;
              season?: number;
              episode?: number;
              currentTime?: number;
              duration?: number;
              updatedAt?: number;
              watched?: boolean;
              isWatched?: boolean;
              episodesSortDesc?: boolean;
              episodeProgressMap?: Record<string, RemoteEpisodeProgressEntry>;
              item?: RemoteCatalogItem;
            }
          >;
          rawProgressMapRef.current = (rawMap && typeof rawMap === 'object' ? rawMap : {}) as Record<
            string,
            Record<string, unknown>
          >;
          const normalList: RemoteCatalogItem[] = [];
          const adultList: RemoteCatalogItem[] = [];
          for (const [k, entry] of Object.entries(rawMap || {})) {
            if (!entry || typeof entry !== 'object' || !entry.item || !entry.item.name) continue;
            const rawItem = entry.item as RemoteCatalogItem & {
              isAdult18?: boolean;
              isAdultKlubnichka?: boolean;
              genres?: string[];
            };
            const rawEntry = entry as typeof entry & {
              totalEpisodesInSeason?: number;
              totalSeasons?: number;
            };
            const cachedStats =
              entry.item.type === 'series'
                ? getCachedSeriesEpisodeStats(entry.item as unknown as CinemetaItem)
                : null;
            const seriesTarget =
              entry.item.type === 'series'
                ? resolveSeriesContinueTarget({
                    season: entry.season,
                    episode: entry.episode,
                    currentTime: entry.currentTime,
                    duration: entry.duration,
                    episodeProgressMap: entry.episodeProgressMap,
                    totalEpisodesInSeason: rawEntry.totalEpisodesInSeason,
                    totalSeasons: rawEntry.totalSeasons,
                    episodesBySeason: cachedStats?.episodesBySeason,
                    seasonsCount: cachedStats?.seasonsCount,
                    isWatched:
                      typeof entry.isWatched === 'boolean'
                        ? entry.isWatched
                        : typeof entry.watched === 'boolean'
                          ? entry.watched
                          : undefined,
                  })
                : null;
            const resolvedSeason = seriesTarget ? seriesTarget.season : entry.season;
            const resolvedEpisode = seriesTarget ? seriesTarget.episode : entry.episode;
            const resolvedCurrentTime = seriesTarget ? seriesTarget.currentTime : entry.currentTime;
            const resolvedDuration = seriesTarget ? seriesTarget.duration : entry.duration;
            const healedDisplayName =
              resolveRussianCardDisplayTitle(entry.item as unknown as Partial<CinemetaItem>) ||
              entry.item.name;
            const healedPoster =
              resolveSafeVodPosterUrl({
                ...(entry.item as unknown as Partial<CinemetaItem>),
                name: healedDisplayName,
              }) || entry.item.poster;
            const mergedItem: RemoteCatalogItem = {
              ...entry.item,
              id: entry.item.id || k,
              name: healedDisplayName,
              poster: healedPoster,
              season: resolvedSeason,
              episode: resolvedEpisode,
              currentTime: resolvedCurrentTime,
              duration: resolvedDuration,
              updatedAt: entry.updatedAt || 0,
              watched: Boolean(entry.watched || entry.isWatched || seriesTarget?.allCompleted),
              isNextUp: Boolean(seriesTarget?.isNextUp),
              totalEpisodesInSeason: rawEntry.totalEpisodesInSeason,
              totalSeasons: rawEntry.totalSeasons,
              episodesSortDesc:
                typeof entry.episodesSortDesc === 'boolean' ? entry.episodesSortDesc : undefined,
              episodeProgressMap: entry.episodeProgressMap,
            };
            // Exclude accidental 0-5s ghost entries (no visible progress bar) from Continue Watching
            if (!hasMeaningfulWatchProgress(entry)) {
              continue;
            }
            // Exclude finished/watched movies (end credits or >= 95%) and completed series from Continue Watching
            const isFinished =
              Boolean(seriesTarget?.allCompleted) ||
              isVodEntryWatched(
                {
                  item: mergedItem as unknown as CinemetaItem,
                  season: resolvedSeason || 1,
                  episode: resolvedEpisode || 1,
                  currentTime: resolvedCurrentTime || 0,
                  duration: resolvedDuration || 0,
                  server: 'kinogram_hls',
                  subLang: 'ro',
                  updatedAt: entry.updatedAt || 0,
                  isWatched:
                    typeof entry.isWatched === 'boolean'
                      ? entry.isWatched
                      : typeof entry.watched === 'boolean'
                        ? entry.watched
                        : undefined,
                  totalEpisodesInSeason: rawEntry.totalEpisodesInSeason,
                  totalSeasons: rawEntry.totalSeasons,
                  episodeProgressMap: entry.episodeProgressMap as unknown as
                    | Record<string, EpisodeProgress>
                    | undefined,
                },
                cachedStats
              );
            if (isFinished) {
              continue;
            }
            // Strictly isolate ALL Cinema 18+ / Erotic / Klubnichka entries out of standard Continue Watching
            if (isAdult18WatchItem(rawItem as Parameters<typeof isAdult18WatchItem>[0])) {
              if (!String(rawItem.id || k).startsWith('klub_')) {
                adultList.push(mergedItem);
              }
              continue;
            }
            normalList.push(mergedItem);
          }
          normalList.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
          adultList.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
          const initialNormal = normalList.slice(0, 48);
          setContinueItems(initialNormal);
          setAdult18Items(canAccessAdult18 ? adultList.slice(0, 36) : []);

          // Background authoritative stats check (Cinemeta/VK, cached 6h in aether_series_ep_stats_v2):
          // automatically removes completed series whose persisted totalSeasons was stale (e.g. The Gentlemen 3 -> 2 seasons).
          const seriesNeedingStats = initialNormal
            .filter((it) => it.type === 'series' && it.episodeProgressMap && Object.keys(it.episodeProgressMap).length > 0)
            .slice(0, 12);
          if (seriesNeedingStats.length > 0) {
            void Promise.all(
              seriesNeedingStats.map(async (it) => ({
                id: it.id,
                stats: await resolveSeriesEpisodeStats(it as unknown as CinemetaItem, {
                  knownEpisodesCount: Math.max(Number(it.totalEpisodesInSeason || 0), Number(it.episode || 0)),
                }),
              }))
            )
              .then((resolved) => {
                const statsById = new Map<string, SeriesEpisodeStats>();
                for (const r of resolved) {
                  if (r.stats && r.stats.episodesCount > 0) statsById.set(r.id, r.stats);
                }
                if (statsById.size === 0) return;
                setContinueItems((prev) => {
                  const filtered = prev.filter((item) => {
                    if (item.type !== 'series') return true;
                    const st = statsById.get(item.id);
                    if (!st) return true;
                    const target = resolveSeriesContinueTarget({
                      season: item.season,
                      episode: item.episode,
                      currentTime: item.currentTime,
                      duration: item.duration,
                      episodeProgressMap: item.episodeProgressMap,
                      totalEpisodesInSeason: item.totalEpisodesInSeason,
                      totalSeasons: item.totalSeasons,
                      episodesBySeason: st.episodesBySeason,
                      seasonsCount: st.seasonsCount,
                      isWatched: item.watched,
                    });
                    return !target.allCompleted;
                  });
                  return filtered.length === prev.length ? prev : filtered;
                });
              })
              .catch(() => {});
          }
        }

        if (savedRes.status === 'fulfilled' && savedRes.value) {
          const arr = Array.isArray(savedRes.value.items)
            ? savedRes.value.items
            : Array.isArray(savedRes.value)
              ? savedRes.value
              : [];
          const cleanSaved: RemoteCatalogItem[] = [];
          const adultSaved: RemoteCatalogItem[] = [];
          for (const raw of arr as Array<RemoteCatalogItem & { isAdult18?: boolean; isAdultKlubnichka?: boolean; genres?: string[] }>) {
            if (!raw || !raw.name) continue;
            if (isAdult18WatchItem(raw as Parameters<typeof isAdult18WatchItem>[0])) {
              if (!String(raw.id || '').startsWith('klub_')) {
                adultSaved.push(raw);
              }
              continue;
            }
            const healedSavedName =
              resolveRussianCardDisplayTitle(raw as unknown as Partial<CinemetaItem>) || raw.name;
            const healedSavedItem: RemoteCatalogItem = {
              ...raw,
              name: healedSavedName,
              poster:
                resolveSafeVodPosterUrl({
                  ...(raw as unknown as Partial<CinemetaItem>),
                  name: healedSavedName,
                }) || raw.poster,
            };
            cleanSaved.push(healedSavedItem);
          }
          setSavedItems(cleanSaved.slice(0, 36));
          if (canAccessAdult18 && adultSaved.length > 0) {
            setAdult18Items((prev) => {
              const seenIds = new Set(prev.map((x) => x.id));
              return [...prev, ...adultSaved.filter((x) => !seenIds.has(x.id))].slice(0, 40);
            });
          }
        }
      } finally {
        if (!cancelled) setIsLoadingLibrary(false);
      }
    };

    void loadLib();
    return () => {
      cancelled = true;
    };
  }, [selectedProfileId, canAccessAdult18, isRemoteAccessUnlocked, syncTick]);

  // Unified VOD Search (Tab 3)
  useEffect(() => {
    if (activeTab !== 'search') return;
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const [kpRes, movRes, serRes, ruRes, flRes, ytRes] = await Promise.allSettled([
          fetch(
            `https://kinopoiskapiunofficial.tech/api/v2.2/films?keyword=${encodeURIComponent(q)}&page=1`,
            { headers: { 'X-API-KEY': '8c8e1a50-6322-4135-8875-5d40a5420d86' } }
          ).then((r) => (r.ok ? r.json() : { items: [] })),
          fetch(
            `https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(q)}.json`
          ).then((r) => (r.ok ? r.json() : { metas: [] })),
          fetch(
            `https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(q)}.json`
          ).then((r) => (r.ok ? r.json() : { metas: [] })),
          searchIedemVod(q).catch(() => []),
          isLocalHomeServer()
            ? fetch(buildFileListApiUrl(`/api/filelist/catalog?q=${encodeURIComponent(q)}`))
                .then((r) => (r.ok ? r.json() : { items: [] }))
                .catch(() => ({ items: [] }))
            : Promise.resolve({ items: [] }),
          fetch(
            isLocalHomeServer()
              ? buildFileListApiUrl(`/api/youtube/search?q=${encodeURIComponent(q)}`)
              : `/api/youtube/search?q=${encodeURIComponent(q)}`
          )
            .then((r) => (r.ok ? r.json() : { items: [] }))
            .catch(() => ({ items: [] })),
        ]);

        if (cancelled) return;
        const out: RemoteCatalogItem[] = [];

        if (ruRes.status === 'fulfilled' && Array.isArray(ruRes.value)) {
          for (const item of ruRes.value.slice(0, 16)) {
            if (!item?.title) continue;
            out.push({
              id:
                item.fid > 0
                  ? `iedem_${item.fid}`
                  : item.kpId
                    ? `kp_${item.kpId}`
                    : `kinozal_${Math.abs(item.fid)}`,
              iedemFid: item.fid > 0 ? item.fid : undefined,
              kpId: item.kpId ? String(item.kpId) : undefined,
              type: item.type === 'multistream' ? 'series' : 'movie',
              name: item.title,
              poster: item.img || undefined,
              releaseInfo: item.year ? String(item.year) : undefined,
              rating: item.ratingKinopoisk,
              networkBadge: item.networkBadge || (item.fid < 0 ? 'Kinozal' : 'iEdem'),
            });
          }
        }

        if (flRes.status === 'fulfilled' && Array.isArray(flRes.value?.items)) {
          for (const item of flRes.value.items.slice(0, 14)) {
            if (!item?.name) continue;
            out.push({
              id: item.imdbId || item.id,
              imdbId: item.imdbId,
              type: item.type === 'series' ? 'series' : 'movie',
              name: item.name,
              poster: item.poster,
              releaseInfo: item.releaseInfo,
              networkBadge: 'FileList',
            });
          }
        }

        for (const res of [movRes, serRes]) {
          if (res.status === 'fulfilled' && Array.isArray(res.value?.metas)) {
            res.value.metas.slice(0, 20).forEach((m: any, idx: number) => {
              if (!m?.name) return;
              out.push({
                id: m.imdb_id || m.id,
                imdbId: m.imdb_id || (String(m.id || '').startsWith('tt') ? m.id : undefined),
                type: m.type === 'series' ? 'series' : 'movie',
                name: m.name,
                poster: m.poster,
                releaseInfo: m.releaseInfo,
                rating: m.imdbRating ? String(m.imdbRating) : undefined,
                genres: Array.isArray(m.genres) ? m.genres.slice(0, 2) : undefined,
                sourceOrder: idx,
              });
            });
          }
        }

        if (kpRes.status === 'fulfilled' && Array.isArray(kpRes.value?.items)) {
          kpRes.value.items.slice(0, 18).forEach((f: any, idx: number) => {
            const countryStr = Array.isArray(f.countries)
              ? f.countries.map((c: { country?: string }) => c?.country).filter(Boolean).join(', ')
              : undefined;
            const kpGenres = Array.isArray(f.genres)
              ? f.genres.map((g: { genre?: string }) => g?.genre).filter(Boolean).slice(0, 2)
              : undefined;
            const isRuKp = isRussianVodItem({
              country: countryStr,
              name: f.nameRu || f.nameOriginal || undefined,
              nameOriginal: f.nameOriginal || f.nameEn || undefined,
              kpId: f.kinopoiskId ? String(f.kinopoiskId) : undefined,
            });
            const cardFields = pickKinopoiskCardFields({
              isRussian: isRuKp,
              uiLang: 'ro',
              kinopoiskId: f.kinopoiskId,
              imdbId: f.imdbId,
              nameRu: f.nameRu,
              nameOriginal: f.nameOriginal,
              nameEn: f.nameEn,
              posterUrl: f.posterUrl,
              posterUrlPreview: f.posterUrlPreview,
            });
            if (!cardFields.name) return;
            const isSer = f.type === 'TV_SERIES' || f.type === 'MINI_SERIES' || f.type === 'TV_SHOW';
            out.push({
              id: f.imdbId || `kp_${f.kinopoiskId}`,
              imdbId: f.imdbId || undefined,
              kpId: f.kinopoiskId ? String(f.kinopoiskId) : undefined,
              type: isSer ? 'series' : 'movie',
              name: cardFields.name,
              nameOriginal: f.nameOriginal || f.nameEn || undefined,
              country: countryStr,
              poster: cardFields.poster,
              releaseInfo: f.year ? String(f.year) : undefined,
              rating: f.ratingKinopoisk ? String(f.ratingKinopoisk) : undefined,
              genres: kpGenres,
              sourceOrder: idx,
            });
          });
        }

        if (ytRes.status === 'fulfilled' && Array.isArray(ytRes.value?.items)) {
          ytRes.value.items.slice(0, 18).forEach((v: YouTubeVideoCardItem, idx: number) => {
            if (!v?.videoId || !v?.title) return;
            const yearInTitle = String(v.title).match(/\b(19\d{2}|20\d{2})\b/)?.[1];
            out.push({
              id: `yt_${v.videoId}`,
              ytVideoId: v.videoId,
              ytChannel: v.channel || 'YouTube',
              ytDuration: v.duration || undefined,
              ytDurationSec: Number(v.durationSec || 0) || undefined,
              ytViews: v.views || undefined,
              type: 'movie',
              name: v.title,
              poster:
                v.thumb || `https://i.ytimg.com/vi/${encodeURIComponent(v.videoId)}/hqdefault.jpg`,
              releaseInfo: yearInTitle,
              sourceOrder: idx,
            });
          });
        }

        setBrokenSearchPosterIds((prev) => (prev.size === 0 ? prev : new Set()));
        setSearchResults(out);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeTab, searchQuery]);

  // Load Live TV Channels (Tab 4 -> TV)
  useEffect(() => {
    if (activeTab !== 'live' || liveSubTab !== 'tv') return;
    let cancelled = false;
    setIsLoadingTv(true);
    void fetchEpgForCountry('RO');
    void fetchEpgForCountry('RU');

    const loadTv = async () => {
      try {
        if (tvRegion === 'FAV') {
          const res = await fetch(
            `/api/tv-channel-favorites?profileId=${encodeURIComponent(selectedProfileId)}`,
            { cache: 'no-store' }
          ).catch(() => null);
          const data = res && res.ok ? await res.json().catch(() => null) : null;
          const favs = Array.isArray(data?.channels) && data.channels.length > 0
            ? (data.channels as TvChannel[])
            : DEFAULT_SMART_FAVORITE_TV_CHANNELS;
          if (!cancelled) {
            setTvChannels(favs);
            setTvFavorites(favs);
          }
        } else {
          const list = await fetchTvChannelsByCountry(tvRegion);
          if (!cancelled) setTvChannels(list);
        }
      } finally {
        if (!cancelled) setIsLoadingTv(false);
      }
    };
    void loadTv();
    return () => {
      cancelled = true;
    };
  }, [activeTab, liveSubTab, tvRegion, selectedProfileId]);

  // Load profile Radio & TV Favorites once per profile so contextual deck favorites & player heart stay accurate
  useEffect(() => {
    if (!isRemoteAccessUnlocked) return;
    let cancelled = false;
    const loadFavorites = async () => {
      try {
        const [radioRes, tvRes] = await Promise.all([
          fetch(
            `/api/tv-radio-favorites?profileId=${encodeURIComponent(selectedProfileId)}&fresh=1`,
            { cache: 'no-store' }
          ).catch(() => null),
          fetch(
            `/api/tv-channel-favorites?profileId=${encodeURIComponent(selectedProfileId)}&fresh=1`,
            { cache: 'no-store' }
          ).catch(() => null),
        ]);
        const [radioData, tvData] = await Promise.all([
          radioRes && radioRes.ok ? radioRes.json().catch(() => null) : null,
          tvRes && tvRes.ok ? tvRes.json().catch(() => null) : null,
        ]);
        if (cancelled) return;
        if (Array.isArray(radioData?.stations) && radioData.stations.length > 0) {
          setRadioFavorites(dedupeRadioFavoriteStations(radioData.stations as Station[]));
        } else {
          setRadioFavorites(dedupeRadioFavoriteStations(DEFAULT_SMART_FAVORITE_RADIO_STATIONS));
        }
        if (Array.isArray(tvData?.channels) && tvData.channels.length > 0) {
          setTvFavorites(tvData.channels as TvChannel[]);
        } else {
          setTvFavorites(DEFAULT_SMART_FAVORITE_TV_CHANNELS);
        }
      } catch {
        // Keep current favorites on transient network failure
      }
    };
    void loadFavorites();
    return () => {
      cancelled = true;
    };
  }, [selectedProfileId, isRemoteAccessUnlocked, syncTick]);

  // Load Radio Stations + Batch "Cine cântă" metadata (Tab 4 -> Radio)
  useEffect(() => {
    if (activeTab !== 'live' || liveSubTab !== 'radio') return;
    let cancelled = false;
    setIsLoadingRadio(true);

    const loadRadio = async () => {
      try {
        let list: Station[] = dedupeRadioFavoriteStations(DEFAULT_SMART_FAVORITE_RADIO_STATIONS);
        if (radioRegion === 'FAV') {
          const res = await fetch(
            `/api/tv-radio-favorites?profileId=${encodeURIComponent(selectedProfileId)}&fresh=1`,
            { cache: 'no-store' }
          ).catch(() => null);
          const data = res && res.ok ? await res.json().catch(() => null) : null;
          if (Array.isArray(data?.stations) && data.stations.length > 0) {
            list = dedupeRadioFavoriteStations(data.stations as Station[]);
          }
          if (!cancelled) {
            setRadioFavorites(list);
          }
        } else {
          list = (await fetchStationsByCountry(radioRegion)).slice(0, 48);
        }
        if (cancelled) return;
        setRadioStations(list);
        setIsLoadingRadio(false);

        // Fetch batch live "Cine cântă" metadata in the background without blocking the station list
        const batchPayload = list.slice(0, 24).map((st) => ({
          id: st.stationuuid,
          name: st.name,
          url: st.url_resolved || st.url,
          homepage: st.homepage || '',
          countrycode: st.countrycode || '',
        }));
        if (batchPayload.length > 0) {
          const metaBase = endpoint?.baseOrigin || '';
          const metaRes = await fetch(`${metaBase}/api/radio-meta`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ stations: batchPayload }),
            cache: 'no-store',
          }).catch(() => null);
          const metaJson = metaRes && metaRes.ok ? await metaRes.json().catch(() => null) : null;
          const trackBag =
            (metaJson?.tracks && typeof metaJson.tracks === 'object'
              ? metaJson.tracks
              : metaJson?.results && typeof metaJson.results === 'object'
                ? metaJson.results
                : null) as Record<string, { title?: string; artist?: string }> | null;
          if (!cancelled && trackBag) {
            const nextMap: Record<string, string> = {};
            for (const [sid, val] of Object.entries(trackBag)) {
              if (val?.title) {
                nextMap[sid] = val.artist ? `${val.artist} — ${val.title}` : val.title;
              }
            }
            setRadioNowPlayingMap(nextMap);
          }
        }
      } finally {
        if (!cancelled) setIsLoadingRadio(false);
      }
    };
    void loadRadio();
    return () => {
      cancelled = true;
    };
  }, [activeTab, liveSubTab, radioRegion, selectedProfileId]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedMusicFilter(musicFilter.trim()), 320);
    return () => window.clearTimeout(t);
  }, [musicFilter]);

  // Sync profile-specific Music Favorites & Recent tracks when Music tab opens or profile changes
  useEffect(() => {
    if (!isRemoteAccessUnlocked) return;
    const localMusic = loadLocalProfileMusicState(selectedProfileId);
    setMusicLikedTracks(localMusic.likedTracks);
    setMusicRecentTracks(localMusic.recentTracks);
    if (activeTab !== 'live' || liveSubTab !== 'music') return;
    let cancelled = false;
    setIsLoadingMusic(true);
    void pullAndMergeProfileMusicState(selectedProfileId)
      .then((merged) => {
        if (cancelled || !merged) return;
        setMusicLikedTracks(merged.likedTracks);
        setMusicRecentTracks(merged.recentTracks);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingMusic(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, liveSubTab, selectedProfileId, isRemoteAccessUnlocked]);

  // Lazy-load live Deezer Top Charts once when user switches to Top Hituri
  useEffect(() => {
    if (
      activeTab !== 'live' ||
      liveSubTab !== 'music' ||
      musicSubMode !== 'charts' ||
      loadedMusicChartsRef.current
    ) {
      return;
    }
    let cancelled = false;
    loadedMusicChartsRef.current = true;
    const loadCharts = async () => {
      try {
        const res = await fetch(
          `/api/tv-proxy?raw=1&url=${encodeURIComponent('https://api.deezer.com/chart/0/tracks?limit=30')}&ref=${encodeURIComponent('https://www.deezer.com/')}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        const list = Array.isArray(data?.data) ? data.data : [];
        const mapped: SpotifyTrackItem[] = list
          .filter((t: any) => t && t.title && t.artist?.name)
          .map((t: any) => ({
            id: `dz_trk_${t.id}`,
            title: String(t.title),
            artist: String(t.artist.name),
            artistId: t.artist?.id ? `dz_art_${t.artist.id}` : undefined,
            album: String(t.album?.title || t.title),
            albumId: t.album?.id ? `dz_alb_${t.album.id}` : undefined,
            cover: String(t.album?.cover_big || t.album?.cover_xl || t.album?.cover_medium || ''),
            coverSmall: String(t.album?.cover_medium || t.album?.cover_big || ''),
            durationSec: Number(t.duration || 200),
            year: new Date().getFullYear(),
            genre: 'Top Chart',
            previewUrl: typeof t.preview === 'string' ? t.preview : undefined,
            fullAudioUrl: '',
          }));
        if (!cancelled && mapped.length > 0) {
          const seen = new Set(mapped.map((m) => `${m.artist.toLowerCase()}::${m.title.toLowerCase()}`));
          const merged = [
            ...mapped,
            ...INITIAL_SPOTIFY_TRACKS.filter(
              (s) => !seen.has(`${s.artist.toLowerCase()}::${s.title.toLowerCase()}`)
            ),
          ];
          setMusicChartTracks(merged);
        }
      } catch {
        // keep INITIAL_SPOTIFY_TRACKS
      }
    };
    void loadCharts();
    return () => {
      cancelled = true;
    };
  }, [activeTab, liveSubTab, musicSubMode]);

  // Live online Music search (Deezer primary, iTunes fallback)
  useEffect(() => {
    if (activeTab !== 'live' || liveSubTab !== 'music') return;
    if (debouncedMusicFilter.length < 2) {
      setMusicSearchResults([]);
      setIsSearchingMusic(false);
      return;
    }
    let cancelled = false;
    setIsSearchingMusic(true);
    const runSearch = async () => {
      try {
        const dzUrl = `https://api.deezer.com/search?q=${encodeURIComponent(debouncedMusicFilter)}&limit=25`;
        const res = await fetch(
          `/api/tv-proxy?raw=1&url=${encodeURIComponent(dzUrl)}&ref=${encodeURIComponent('https://www.deezer.com/')}`,
          { cache: 'no-store' }
        ).catch(() => null);
        let mapped: SpotifyTrackItem[] = [];
        if (res && res.ok) {
          const data = await res.json().catch(() => null);
          const list = Array.isArray(data?.data) ? data.data : [];
          mapped = list
            .filter((t: any) => t && t.title && t.artist?.name)
            .map((t: any) => ({
              id: `dz_trk_${t.id}`,
              title: String(t.title),
              artist: String(t.artist.name),
              artistId: t.artist?.id ? `dz_art_${t.artist.id}` : undefined,
              album: String(t.album?.title || t.title),
              albumId: t.album?.id ? `dz_alb_${t.album.id}` : undefined,
              cover: String(t.album?.cover_big || t.album?.cover_xl || t.album?.cover_medium || ''),
              coverSmall: String(t.album?.cover_medium || t.album?.cover_big || ''),
              durationSec: Number(t.duration || 200),
              year: new Date().getFullYear(),
              genre: 'Music',
              previewUrl: typeof t.preview === 'string' ? t.preview : undefined,
              fullAudioUrl: '',
            }));
        }
        if (mapped.length === 0) {
          const itRes = await fetch(
            `https://itunes.apple.com/search?term=${encodeURIComponent(debouncedMusicFilter)}&entity=song&limit=25`,
            { cache: 'no-store' }
          ).catch(() => null);
          if (itRes && itRes.ok) {
            const itData = await itRes.json().catch(() => null);
            const list = Array.isArray(itData?.results) ? itData.results : [];
            mapped = list
              .filter((t: any) => t && t.trackName && t.artistName)
              .map((t: any) => {
                const art = String(t.artworkUrl100 || '').replace(/100x100bb/i, '500x500bb');
                return {
                  id: `it_trk_${t.trackId}`,
                  title: String(t.trackName),
                  artist: String(t.artistName),
                  album: String(t.collectionName || t.trackName),
                  cover: art,
                  coverSmall: String(t.artworkUrl100 || art),
                  durationSec: Math.round(Number(t.trackTimeMillis || 200000) / 1000),
                  year: t.releaseDate ? Number(String(t.releaseDate).slice(0, 4)) || new Date().getFullYear() : new Date().getFullYear(),
                  genre: String(t.primaryGenreName || 'Music'),
                  previewUrl: typeof t.previewUrl === 'string' ? t.previewUrl : undefined,
                  fullAudioUrl: '',
                };
              });
          }
        }
        if (!cancelled) {
          setMusicSearchResults(mapped);
        }
      } catch {
        if (!cancelled) setMusicSearchResults([]);
      } finally {
        if (!cancelled) setIsSearchingMusic(false);
      }
    };
    void runSearch();
    return () => {
      cancelled = true;
    };
  }, [activeTab, liveSubTab, debouncedMusicFilter]);

  const handlePlayRemoteMusicTrack = useCallback(
    async (trk: SpotifyTrackItem, overrideZoneId?: string) => {
      triggerSoftHaptic(10);
      const targetZoneId = overrideZoneId ?? radioOutputZoneId;
      const hwZone =
        !audioZonesState.remoteNetwork && targetZoneId !== LOCAL_AUDIO_ZONE_ID
          ? audioZonesState.zones.find((z) => z.id === targetZoneId && z.online) || null
          : null;

      if (!hwZone) {
        if (zoneRadioState?.playing) {
          void sendAudioZoneTransport(zoneRadioState.zoneId, 'stop').catch(() => {});
          setZoneRadioState(null);
        }
        await sendCmd('play_music_track', { track: trk }, `Muzică: ${trk.title}`);
        return;
      }

      setStartingMusicTrackId(trk.id);
      try {
        if (zoneRadioState?.playing) {
          void sendAudioZoneTransport(zoneRadioState.zoneId, 'stop').catch(() => {});
          setZoneRadioState(null);
        }
        const syncMembers =
          hwZone.airplaySyncGrouped && audioZonesState.airplaySyncMemberIds.length >= 2
            ? audioZonesState.zones.filter((z) =>
                audioZonesState.airplaySyncMemberIds.includes(z.id)
              )
            : [];
        const outputDisplayName =
          syncMembers.length >= 2
            ? syncMembers.map((z) => z.name).join(' + ')
            : hwZone.name;
        await playTrackOnAudioZone(hwZone.id, {
          id: trk.id,
          title: trk.title,
          artist: trk.artist || 'Filmio Music',
          album: trk.album || 'Filmio Music',
          cover: trk.cover || trk.coverSmall || undefined,
          durationSec: trk.durationSec || 200,
          videoId: trk.videoId,
          fullAudioUrl: trk.fullAudioUrl,
          isRadio: false,
        });
        showToast(`Muzică „${trk.title}” → ${outputDisplayName}`);
        void refreshAudioZones(false);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : `Nu am putut porni piesa pe ${hwZone.name}`
        );
      } finally {
        setStartingMusicTrackId((cur) => (cur === trk.id ? null : cur));
      }
    },
    [
      audioZonesState.airplaySyncMemberIds,
      audioZonesState.remoteNetwork,
      audioZonesState.zones,
      radioOutputZoneId,
      sendCmd,
      showToast,
      zoneRadioState,
    ]
  );

  const handlePlayRadioStation = useCallback(
    async (st: Station, overrideZoneId?: string) => {
      triggerSoftHaptic(10);
      const targetZoneId = overrideZoneId ?? radioOutputZoneId;
      const hwZone =
        targetZoneId !== LOCAL_AUDIO_ZONE_ID
          ? audioZonesState.zones.find((z) => z.id === targetZoneId && z.online) || null
          : null;

      if (!hwZone) {
        if (zoneRadioState?.playing) {
          void sendAudioZoneTransport(zoneRadioState.zoneId, 'stop').catch(() => {});
          setZoneRadioState(null);
        }
        await sendCmd('play_radio_station', { station: st }, `Radio: ${st.name}`);
        return;
      }

      const streamUrl = (st.url_resolved || st.url || '').trim();
      if (!streamUrl) {
        showToast(`Postul „${st.name}” nu are un stream valid.`);
        return;
      }

      setStartingRadioStationId(st.stationuuid);
      try {
        if (zoneRadioState?.playing && zoneRadioState.zoneId !== hwZone.id) {
          void sendAudioZoneTransport(zoneRadioState.zoneId, 'stop').catch(() => {});
        }
        const syncMembers =
          hwZone.airplaySyncGrouped && audioZonesState.airplaySyncMemberIds.length >= 2
            ? audioZonesState.zones.filter((z) =>
                audioZonesState.airplaySyncMemberIds.includes(z.id)
              )
            : [];
        const outputDisplayName =
          syncMembers.length >= 2
            ? syncMembers.map((z) => z.name).join(' + ')
            : hwZone.name;
        await playTrackOnAudioZone(hwZone.id, {
          id: st.stationuuid,
          title: st.name,
          artist: radioNowPlayingMap[st.stationuuid] || st.country || 'Radio Live',
          album: 'Filmio Radio Live',
          cover: st.favicon || undefined,
          durationSec: 0,
          isRadio: true,
          streamUrl,
        });
        setZoneRadioState({
          zoneId: hwZone.id,
          zoneName: outputDisplayName,
          station: st,
          playing: true,
        });
        showToast(`Radio „${st.name}” → ${outputDisplayName}`);
        void refreshAudioZones(false);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : `Nu am putut porni Radio pe ${hwZone.name}`
        );
      } finally {
        setStartingRadioStationId((cur) => (cur === st.stationuuid ? null : cur));
      }
    },
    [
      audioZonesState.airplaySyncMemberIds,
      audioZonesState.zones,
      radioNowPlayingMap,
      radioOutputZoneId,
      sendCmd,
      showToast,
      zoneRadioState,
    ]
  );

  const handleToggleZoneRadioPlayback = useCallback(async () => {
    if (!zoneRadioState) return;
    triggerSoftHaptic(8);
    if (zoneRadioState.playing) {
      try {
        await sendAudioZoneTransport(zoneRadioState.zoneId, 'pause');
        setZoneRadioState((prev) => (prev ? { ...prev, playing: false } : null));
        showToast(`Radio pus pe pauză (${zoneRadioState.zoneName})`);
      } catch {
        // fallback stop for live radio streams that disallow pause
        await sendAudioZoneTransport(zoneRadioState.zoneId, 'stop').catch(() => {});
        setZoneRadioState((prev) => (prev ? { ...prev, playing: false } : null));
      }
    } else {
      await handlePlayRadioStation(zoneRadioState.station, zoneRadioState.zoneId);
    }
  }, [handlePlayRadioStation, showToast, zoneRadioState]);

  const handleStopZoneRadio = useCallback(async () => {
    if (!zoneRadioState) return;
    triggerSoftHaptic(8);
    const prevName = zoneRadioState.zoneName;
    const prevZoneId = zoneRadioState.zoneId;
    setZoneRadioState(null);
    await sendAudioZoneTransport(prevZoneId, 'stop').catch(() => {});
    showToast(`Radio oprit (${prevName})`);
  }, [showToast, zoneRadioState]);

  const audioTransferContextRef = useRef<{
    tvActiveRadio: RemoteRadioState | null;
    matchedRadioStation: Station | null;
    tvActiveMusic: RemoteMusicState | null;
    playingHardwareZone: ReturnType<typeof useAudioZones>['zones'][number] | null;
    liveMusicSec: number;
  }>({
    tvActiveRadio: null,
    matchedRadioStation: null,
    tvActiveMusic: null,
    playingHardwareZone: null,
    liveMusicSec: 0,
  });

  const handleSelectAudioZone = useCallback(
    (zoneId: string) => {
      triggerSoftHaptic(10);
      const pickedZone =
        zoneId === LOCAL_AUDIO_ZONE_ID
          ? null
          : audioZonesState.zones.find((z) => z.id === zoneId) || null;
      const transferCtx = audioTransferContextRef.current;

      const transferAction = resolveRemoteAudioTransferAction({
        nextZoneId: zoneId,
        localZoneId: LOCAL_AUDIO_ZONE_ID,
        pickedZone,
        zoneRadioState,
        tvActiveRadio: transferCtx.tvActiveRadio,
        matchedRadioStation: transferCtx.matchedRadioStation,
        tvActiveMusic: transferCtx.tvActiveMusic,
        playingHardwareZone: transferCtx.playingHardwareZone,
        liveMusicSec: transferCtx.liveMusicSec,
      });

      if (transferAction.kind === 'transfer_radio' && pickedZone) {
        setActiveAudioZoneId(zoneId);
        setRadioOutputZoneId(zoneId);
        if (transferAction.stopLocalDeviceRadio && targetDevice?.deviceId) {
          void sendCmd('stop_radio');
        }
        void handlePlayRadioStation(transferAction.station, transferAction.targetZoneId);
        return;
      }

      if (transferAction.kind === 'transfer_music' && pickedZone) {
        setActiveAudioZoneId(zoneId);
        setRadioOutputZoneId(zoneId);
        if (zoneRadioState?.playing) {
          void sendAudioZoneTransport(zoneRadioState.zoneId, 'stop').catch(() => {});
          setZoneRadioState(null);
        }
        if (
          transferCtx.playingHardwareZone &&
          transferCtx.playingHardwareZone.id !== pickedZone.id &&
          transferCtx.playingHardwareZone.transportState === 'PLAYING'
        ) {
          void sendAudioZoneTransport(transferCtx.playingHardwareZone.id, 'stop').catch(() => {});
        }
        if (transferAction.pauseLocalDeviceMusic && targetDevice?.deviceId) {
          void sendCmd('music_transport', { action: 'pause' });
        }
        const syncMembers =
          pickedZone.airplaySyncGrouped && audioZonesState.airplaySyncMemberIds.length >= 2
            ? audioZonesState.zones.filter((z) =>
                audioZonesState.airplaySyncMemberIds.includes(z.id)
              )
            : [];
        const outputDisplayName =
          syncMembers.length >= 2
            ? syncMembers.map((z) => z.name).join(' + ')
            : pickedZone.name;
        showToast(`Se transferă „${transferAction.track.title}” → ${outputDisplayName}…`);
        void playTrackOnAudioZone(
          transferAction.targetZoneId,
          {
            id: transferAction.track.id,
            title: transferAction.track.title,
            artist: transferAction.track.artist || 'Filmio Music',
            album: transferAction.track.album || 'Filmio Music',
            cover: transferAction.track.cover,
            durationSec: transferAction.track.durationSec || 200,
            isRadio: false,
          },
          transferAction.startSec
        )
          .then(() => {
            showToast(`Muzică „${transferAction.track.title}” → ${outputDisplayName}`);
            void refreshAudioZones(false);
          })
          .catch((err) => {
            showToast(
              err instanceof Error
                ? err.message
                : `Nu am putut reda pe ${outputDisplayName}`
            );
          });
        return;
      }

      if (transferAction.kind === 'return_radio_to_device') {
        setActiveAudioZoneId(LOCAL_AUDIO_ZONE_ID);
        setRadioOutputZoneId(LOCAL_AUDIO_ZONE_ID);
        void handlePlayRadioStation(transferAction.station, LOCAL_AUDIO_ZONE_ID);
        return;
      }

      if (transferAction.kind === 'stop_hardware_zone') {
        setActiveAudioZoneId(LOCAL_AUDIO_ZONE_ID);
        setRadioOutputZoneId(LOCAL_AUDIO_ZONE_ID);
        void sendAudioZoneTransport(transferAction.prevZoneId, 'stop')
          .then(() => refreshAudioZones(false))
          .catch(() => {});
        showToast('Ieșire audio: Acest dispozitiv');
        return;
      }

      const isHiFiMusicOrRadioMode =
        targetDevice?.mode === 'music' || targetDevice?.mode === 'radio';
      const sonosHost = resolveSonosGroupHost(audioZonesState.zones, audioZonesState.activeZoneId);
      const isSonosPlayingTvOrExternal =
        !isHiFiMusicOrRadioMode && Boolean(sonosHost && sonosHost.transportState === 'PLAYING');

      // When LG Smart TV is playing through Sonos (e.g. Living Room Arc HDMI eARC),
      // tapping another Sonos room (e.g. Roam 2 or Living Room 2) groups it directly
      // into the playing Sonos coordinator so TV sound immediately plays there too!
      if (isSonosPlayingTvOrExternal && sonosHost && pickedZone?.kind === 'sonos') {
        if (pickedZone.coordinatorId !== sonosHost.coordinatorId) {
          setActiveAudioZoneId(sonosHost.coordinatorId);
          setRadioOutputZoneId(sonosHost.coordinatorId);
          showToast(`Se grupează „${pickedZone.name}” cu „${sonosHost.name}”…`);
          void groupAudioZones({
            action: 'join',
            coordinatorId: sonosHost.coordinatorId,
            memberId: pickedZone.id,
          })
            .then(() => {
              showToast(`„${pickedZone.name}” redă acum cu „${sonosHost.name}”`);
            })
            .catch((err) => {
              showToast(
                err instanceof Error
                  ? err.message
                  : `Nu am putut grupa „${pickedZone.name}” cu „${sonosHost.name}”`
              );
            });
          return;
        }
        setActiveAudioZoneId(sonosHost.coordinatorId);
        setRadioOutputZoneId(sonosHost.coordinatorId);
        if (pickedZone.id !== sonosHost.id) {
          showToast(`„${pickedZone.name}” redă deja cu „${sonosHost.name}” (apasă Separă pentru a-l scoate)`);
        } else {
          showToast(`Sursă principală activă: ${sonosHost.name}`);
        }
        return;
      }

      setActiveAudioZoneId(zoneId);
      setRadioOutputZoneId(zoneId);
      const label = pickedZone ? pickedZone.name : 'Acest dispozitiv';
      if (isSonosPlayingTvOrExternal && pickedZone?.kind === 'devialet') {
        showToast(`${label} selectat — alege un post Radio Live sau Muzică Hi-Fi`);
      } else {
        showToast(`Ieșire audio: ${label}`);
      }
      if (targetDevice?.deviceId) {
        void sendCmd('select_audio_zone', { zoneId, label });
      }
    },
    [
      audioZonesState.activeZoneId,
      audioZonesState.airplaySyncMemberIds,
      audioZonesState.zones,
      handlePlayRadioStation,
      sendCmd,
      showToast,
      targetDevice?.deviceId,
      targetDevice?.mode,
      zoneRadioState,
    ]
  );

  // Touchpad gesture tracking
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const handleTouchpadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    touchStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
  };
  const handleTouchpadPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (absX < 18 && absY < 18) {
      void sendCmd('dpad', { key: 'ok' });
      return;
    }
    if (absX >= absY) {
      void sendCmd('dpad', { key: dx > 0 ? 'right' : 'left' });
    } else {
      void sendCmd('dpad', { key: dy > 0 ? 'down' : 'up' });
    }
  };

  const handleGatePickProfile = useCallback((prof: SharedTvProfile) => {
    triggerSoftHaptic(8);
    if (prof.pin && String(prof.pin).trim()) {
      setGateSelectedProfileId(prof.id);
      setGatePinDraft('');
      setGatePinError('');
      return;
    }
    saveSharedActiveProfileId(prof.id);
    rememberProfileOnDevice(prof);
    setUnlockedProfileTokens((prev) => ({ ...prev, [prof.id]: 'unlocked' }));
    setSelectedProfileId(prof.id);
    setSelectedDeviceId('');
    setGateSelectedProfileId(null);
    setGatePinDraft('');
    setGatePinError('');
    setAuthRevision((v) => v + 1);
  }, []);

  const handleGatePinDigit = useCallback(
    (digit: string) => {
      if (!gateSelectedProfile) return;
      triggerSoftHaptic(8);
      const next = (gatePinDraft + digit).slice(0, 4);
      setGatePinDraft(next);
      setGatePinError('');
      if (next.length === 4) {
        if (verifyRemoteProfilePin(next, gateSelectedProfile.pin)) {
          saveSharedActiveProfileId(gateSelectedProfile.id);
          rememberProfileOnDevice(gateSelectedProfile);
          setUnlockedProfileTokens((prev) => ({
            ...prev,
            [gateSelectedProfile.id]: next,
          }));
          setSelectedProfileId(gateSelectedProfile.id);
          setSelectedDeviceId('');
          setGateSelectedProfileId(null);
          setGatePinDraft('');
          setGatePinError('');
          setAuthRevision((v) => v + 1);
        } else {
          triggerSoftHaptic(40);
          setGatePinError('PIN incorect');
          setGatePinDraft('');
        }
      }
    },
    [gatePinDraft, gateSelectedProfile]
  );

  const handleLockCurrentDevice = useCallback(() => {
    triggerSoftHaptic(12);
    for (const p of profiles) {
      forgetProfileOnDevice(p.id);
    }
    setUnlockedProfileTokens({});
    setDevices([]);
    setProfileSummaries([]);
    setContinueItems([]);
    setSavedItems([]);
    setAdult18Items([]);
    setPinPromptProfile(null);
    setPinDraft('');
    setPinError('');
    setGateSelectedProfileId(null);
    setGatePinDraft('');
    setGatePinError('');
    setOpenSheet(null);
    setAuthRevision((v) => v + 1);
  }, [profiles]);

  const handleChooseProfile = (prof: SharedTvProfile) => {
    const alreadyUnlocked = isRemoteProfileUnlockedForDevice({
      profile: prof,
      sessionUnlockedToken: unlockedProfileTokens[prof.id] || null,
      isDeviceRemembered: isProfileRememberedOnDevice(prof),
    });
    if (prof.pin && String(prof.pin).trim() && !alreadyUnlocked) {
      setPinPromptProfile(prof);
      setPinDraft('');
      setPinError('');
      return;
    }
    saveSharedActiveProfileId(prof.id);
    rememberProfileOnDevice(prof);
    setUnlockedProfileTokens((prev) => ({
      ...prev,
      [prof.id]: prev[prof.id] || (prof.pin ? String(prof.pin).trim() : 'unlocked'),
    }));
    setSelectedProfileId(prof.id);
    setSelectedDeviceId('');
    setOpenSheet(null);
    setAuthRevision((v) => v + 1);
    showToast(`Profil activ: ${prof.name}`);
  };

  const handleConfirmPin = useCallback(
    (digit: string) => {
      if (!pinPromptProfile) return;
      const next = (pinDraft + digit).slice(0, 4);
      setPinDraft(next);
      setPinError('');
      if (next.length === 4) {
        if (verifyRemoteProfilePin(next, pinPromptProfile.pin)) {
          saveSharedActiveProfileId(pinPromptProfile.id);
          rememberProfileOnDevice(pinPromptProfile);
          setUnlockedProfileTokens((prev) => ({ ...prev, [pinPromptProfile.id]: next }));
          setSelectedProfileId(pinPromptProfile.id);
          setSelectedDeviceId('');
          setPinPromptProfile(null);
          setPinDraft('');
          setOpenSheet(null);
          setAuthRevision((v) => v + 1);
          showToast(`Profil activ: ${pinPromptProfile.name}`);
        } else {
          triggerSoftHaptic(40);
          setPinError('PIN incorect');
          setPinDraft('');
        }
      }
    },
    [pinDraft, pinPromptProfile, showToast]
  );

  // Physical keyboard support (0-9, Backspace, Escape) for both First-Login Lock Screen & Profile Switch PIN pad
  useEffect(() => {
    const activeLockPad = !isRemoteAccessUnlocked && Boolean(gateSelectedProfile);
    const activeSheetPad = isRemoteAccessUnlocked && openSheet === 'profiles' && Boolean(pinPromptProfile);
    if (!activeLockPad && !activeSheetPad) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        if (activeLockPad) handleGatePinDigit(e.key);
        else handleConfirmPin(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        if (activeLockPad) setGatePinDraft((p) => p.slice(0, -1));
        else setPinDraft((p) => p.slice(0, -1));
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (activeLockPad) {
          setGateSelectedProfileId(null);
          setGatePinDraft('');
          setGatePinError('');
        } else {
          setPinPromptProfile(null);
          setPinDraft('');
          setPinError('');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isRemoteAccessUnlocked,
    gateSelectedProfile,
    openSheet,
    pinPromptProfile,
    handleGatePinDigit,
    handleConfirmPin,
  ]);

  const filteredTvChannels = useMemo(() => {
    const q = tvFilter.trim().toLowerCase();
    if (!q) return tvChannels.slice(0, 60);
    return tvChannels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        String(c.group || '').toLowerCase().includes(q)
    ).slice(0, 60);
  }, [tvChannels, tvFilter]);

  const filteredRadioStations = useMemo(() => {
    const q = radioFilter.trim().toLowerCase();
    if (!q) return radioStations.slice(0, 50);
    return radioStations.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        String(s.country || '').toLowerCase().includes(q) ||
        String(radioNowPlayingMap[s.stationuuid] || '').toLowerCase().includes(q)
    ).slice(0, 50);
  }, [radioStations, radioFilter, radioNowPlayingMap]);

  const rawActiveVod = targetDevice?.mode === 'vod' ? targetDevice.vod : null;
  const activeVod = useMemo(() => {
    if (!rawActiveVod) return null;
    const rawId = String(rawActiveVod.id || '').trim();
    const rawImdb = String(rawActiveVod.imdbId || '').trim();
    const rawKp = String(rawActiveVod.kpId || '').trim();
    const matchedLib = [...continueItems, ...savedItems].find(
      (c) =>
        (rawId && (c.id === rawId || c.imdbId === rawId)) ||
        (rawImdb && (c.imdbId === rawImdb || c.id === rawImdb)) ||
        (rawKp && c.kpId && String(c.kpId) === rawKp) ||
        (rawActiveVod.name &&
          c.name &&
          c.type === rawActiveVod.type &&
          c.name.trim().toLowerCase() === rawActiveVod.name.trim().toLowerCase())
    );
    const mergedForPoster = {
      ...rawActiveVod,
      kpId: rawActiveVod.kpId || matchedLib?.kpId,
      imdbId: rawActiveVod.imdbId || matchedLib?.imdbId,
      country: rawActiveVod.country || matchedLib?.country,
      nameOriginal: rawActiveVod.nameOriginal || matchedLib?.nameOriginal,
    };
    const healedName =
      resolveRussianCardDisplayTitle(mergedForPoster as unknown as Partial<CinemetaItem>) ||
      rawActiveVod.name;
    const healedPoster =
      resolveSafeVodPosterUrl({
        ...(mergedForPoster as unknown as Partial<CinemetaItem>),
        name: healedName,
      }) || rawActiveVod.poster;
    return {
      ...rawActiveVod,
      kpId: mergedForPoster.kpId,
      imdbId: mergedForPoster.imdbId,
      country: mergedForPoster.country,
      nameOriginal: mergedForPoster.nameOriginal,
      name: healedName,
      poster: healedPoster,
    };
  }, [rawActiveVod, continueItems, savedItems]);
  const activeLiveTv = targetDevice?.mode === 'live_tv' ? targetDevice.liveTv : null;
  const tvActiveRadio = targetDevice?.mode === 'radio' ? (targetDevice.radio ?? null) : null;
  const tvActiveMusic = targetDevice?.mode === 'music' ? (targetDevice.music ?? null) : null;

  // Fetch EPG lazily ONLY when Live TV is actively playing so the Now Playing card & favorite channels show live EPG + progress bar
  useEffect(() => {
    if (!activeLiveTv) return;
    const primaryCountry = (
      activeLiveTv.countryCode ||
      (/[а-яё]/i.test(activeLiveTv.name) ? 'RU' : 'RO')
    ).toUpperCase();
    void fetchEpgForCountry(primaryCountry);
    const hasOtherRu =
      primaryCountry !== 'RU' &&
      tvFavorites.some((c) => (c.countryCode || '').toUpperCase() === 'RU' || /[а-яё]/i.test(c.name));
    const hasOtherRo =
      primaryCountry !== 'RO' &&
      tvFavorites.some((c) => (c.countryCode || '').toUpperCase() === 'RO');
    if (hasOtherRu) void fetchEpgForCountry('RU');
    if (hasOtherRo) void fetchEpgForCountry('RO');
  }, [activeLiveTv?.id, activeLiveTv?.name, activeLiveTv?.countryCode, tvFavorites]);

  const activeLiveTvEpg = useMemo(() => {
    if (!activeLiveTv) return null;
    void epgRevision;
    const matchedFav = tvFavorites.find(
      (c) =>
        c.id === activeLiveTv.id ||
        c.name.trim().toLowerCase() === activeLiveTv.name.trim().toLowerCase()
    );
    const inferredCountry =
      activeLiveTv.countryCode ||
      matchedFav?.countryCode ||
      (/[а-яё]/i.test(activeLiveTv.name) ? 'RU' : 'RO');
    const resolved = resolveChannelEpg({
      id: activeLiveTv.id,
      name: activeLiveTv.name,
      url: activeLiveTv.url || matchedFav?.url || '',
      logo: activeLiveTv.logo || matchedFav?.logo || '',
      group: activeLiveTv.group || matchedFav?.group || '',
      countryCode: inferredCountry,
      tvgId: activeLiveTv.tvgId || matchedFav?.tvgId,
      resolution: matchedFav?.resolution || 'HD',
      resolutionHeight: matchedFav?.resolutionHeight || 1080,
    });
    return resolveEffectiveLiveTvEpg(activeLiveTv, resolved, Date.now());
  }, [activeLiveTv, tvFavorites, epgRevision]);

  const playbackOwnership = useMemo(
    () =>
      resolveRemoteActivePlaybackOwner({
        hasActiveVod: Boolean(activeVod),
        hasActiveLiveTv: Boolean(activeLiveTv),
        tvActiveRadio,
        tvActiveMusic,
        zoneRadioState,
        activeHardwareAudioZone,
      }),
    [activeVod, activeLiveTv, tvActiveRadio, tvActiveMusic, zoneRadioState, activeHardwareAudioZone]
  );

  const playingHardwareZone = playbackOwnership.playingHardwareZone;

  const baseActiveRadio = useMemo((): RemoteRadioState | null => {
    if (activeVod || activeLiveTv) return null;
    if (playbackOwnership.owner === 'hardware_radio' && zoneRadioState) {
      return {
        stationuuid: zoneRadioState.station.stationuuid,
        name: zoneRadioState.station.name,
        streamUrl: zoneRadioState.station.url_resolved || zoneRadioState.station.url || undefined,
        favicon: zoneRadioState.station.favicon,
        country: zoneRadioState.station.country,
        nowPlaying: radioNowPlayingMap[zoneRadioState.station.stationuuid] || undefined,
        paused: !zoneRadioState.playing,
        zoneName: zoneRadioState.zoneName,
      };
    }
    if (playbackOwnership.owner === 'hardware_zone') {
      if (playingHardwareZone?.currentTrack?.isRadio) {
        const trk = playingHardwareZone.currentTrack;
        return {
          stationuuid: trk.id || playingHardwareZone.id,
          name: trk.album || trk.title || 'Radio Live',
          trackTitle: trk.title || undefined,
          trackArtist: trk.artist || undefined,
          artwork: trk.cover || undefined,
          paused: playingHardwareZone.transportState !== 'PLAYING',
          zoneName: playingHardwareZone.name,
        };
      }
      return null;
    }
    if (tvActiveRadio) return tvActiveRadio;
    if (tvActiveMusic) return null;
    if (zoneRadioState) {
      return {
        stationuuid: zoneRadioState.station.stationuuid,
        name: zoneRadioState.station.name,
        streamUrl: zoneRadioState.station.url_resolved || zoneRadioState.station.url || undefined,
        favicon: zoneRadioState.station.favicon,
        country: zoneRadioState.station.country,
        nowPlaying: radioNowPlayingMap[zoneRadioState.station.stationuuid] || undefined,
        paused: !zoneRadioState.playing,
        zoneName: zoneRadioState.zoneName,
      };
    }
    return null;
  }, [
    activeVod,
    activeLiveTv,
    playbackOwnership.owner,
    tvActiveRadio,
    tvActiveMusic,
    zoneRadioState,
    radioNowPlayingMap,
    playingHardwareZone,
  ]);

  const [liveRemoteRadioMeta, setLiveRemoteRadioMeta] =
    useState<LiveRadioTrackOverlay | null>(null);
  const baseActiveRadioRef = useRef<RemoteRadioState | null>(null);
  baseActiveRadioRef.current = baseActiveRadio;

  const activeRadioStationKey = baseActiveRadio
    ? `${baseActiveRadio.stationuuid || ''}::${baseActiveRadio.name || ''}`
    : '';
  const activeRadioMatchedStation = useMemo(() => {
    if (!baseActiveRadio) return null;
    const probe = {
      stationuuid: baseActiveRadio.stationuuid,
      name: baseActiveRadio.name,
      url: baseActiveRadio.streamUrl || '',
      url_resolved: baseActiveRadio.streamUrl || '',
    };
    return (
      (zoneRadioState?.station && isSameRadioStation(zoneRadioState.station, probe)
        ? zoneRadioState.station
        : null) ||
      radioFavorites.find((st) => isSameRadioStation(st, probe)) ||
      radioStations.find((st) => isSameRadioStation(st, probe)) ||
      DEFAULT_SMART_FAVORITE_RADIO_STATIONS.find((st) => isSameRadioStation(st, probe)) ||
      null
    );
  }, [baseActiveRadio, radioFavorites, radioStations, zoneRadioState]);

  const activeRadioStreamUrl = (
    baseActiveRadio?.streamUrl ||
    activeRadioMatchedStation?.url_resolved ||
    activeRadioMatchedStation?.url ||
    ''
  ).trim();
  const activeRadioName = (baseActiveRadio?.name || activeRadioMatchedStation?.name || '').trim();
  const activeRadioCountryCode = (
    activeRadioMatchedStation?.countrycode ||
    baseActiveRadio?.country ||
    ''
  ).trim();
  const activeRadioPaused = Boolean(baseActiveRadio?.paused);

  // Continuously poll live Radio track metadata directly from /remote so songs & HD artwork
  // never stall on the first track when the playing TV/Mac tab is backgrounded or on Sonos/Devialet.
  useEffect(() => {
    if (!activeRadioStationKey || (!activeRadioStreamUrl && !activeRadioName)) {
      setLiveRemoteRadioMeta(null);
      return;
    }
    if (activeRadioPaused) return;

    let cancelled = false;
    let lastFetchAt = 0;
    const pollIntervalMs = endpoint?.supportsSse ? 20_000 : 60_000;
    const apiBase = endpoint?.baseOrigin || '';

    const pollActiveRadioMeta = async (force = false) => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      const now = Date.now();
      if (!force && now - lastFetchAt < 12_000) return;
      lastFetchAt = now;
      try {
        const curBase = baseActiveRadioRef.current;
        const baseNowPlayingAtFetch = (curBase?.nowPlaying || '').trim();
        const res = await fetch(
          `${apiBase}/api/radio-meta?url=${encodeURIComponent(
            activeRadioStreamUrl
          )}&name=${encodeURIComponent(activeRadioName)}&country=${encodeURIComponent(
            activeRadioCountryCode
          )}&_t=${Date.now()}`,
          { cache: 'no-store' }
        );
        let data = res.ok ? await res.json().catch(() => null) : null;
        if (cancelled) return;

        // If the station's ICY/catalog endpoint returned no track or no artwork,
        // enrich directly via `rawTitle` from the playing device so we still get HD song cover + artist portrait!
        if (
          baseNowPlayingAtFetch &&
          (!data?.track?.title || (!data?.track?.coverUrl && !data?.track?.artistAvatarUrl))
        ) {
          const fallbackRes = await fetch(
            `${apiBase}/api/radio-meta?rawTitle=${encodeURIComponent(
              baseNowPlayingAtFetch
            )}&name=${encodeURIComponent(activeRadioName)}&country=${encodeURIComponent(
              activeRadioCountryCode
            )}&_t=${Date.now()}`,
            { cache: 'no-store' }
          ).catch(() => null);
          const fallbackData =
            fallbackRes && fallbackRes.ok ? await fallbackRes.json().catch(() => null) : null;
          if (!cancelled && fallbackData?.track?.title) {
            data = fallbackData;
          }
        }

        if (cancelled || !data?.track?.title) return;
        const trk = data.track as {
          title?: string;
          artist?: string;
          album?: string;
          coverUrl?: string;
          artistAvatarUrl?: string;
          rawTitle?: string;
        };
        const nextRaw = String(trk.rawTitle || '');
        setLiveRemoteRadioMeta((prev) => {
          if (prev && prev.stationKey === activeRadioStationKey) {
            const prevDates = String(prev.rawTitle || '').match(
              /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\b/g
            );
            const nextDates = nextRaw.match(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\b/g);
            const prevMaxIso = prevDates ? prevDates[prevDates.length - 1] : '';
            const nextMaxIso = nextDates ? nextDates[nextDates.length - 1] : '';
            if (prevMaxIso && nextMaxIso && nextMaxIso < prevMaxIso) {
              return prev;
            }
            if (
              prev.title === (trk.title || '') &&
              (prev.artist || '') === (trk.artist || '') &&
              (prev.album || '') === (trk.album || '') &&
              (prev.coverUrl || '') === (trk.coverUrl || '') &&
              (prev.artistAvatarUrl || '') === (trk.artistAvatarUrl || '') &&
              (prev.baseNowPlayingAtFetch || '') === baseNowPlayingAtFetch
            ) {
              return prev;
            }
          }
          return {
            stationKey: activeRadioStationKey,
            title: String(trk.title || ''),
            artist: trk.artist || undefined,
            album: trk.album || undefined,
            coverUrl: trk.coverUrl || undefined,
            artistAvatarUrl: trk.artistAvatarUrl || undefined,
            rawTitle: nextRaw || undefined,
            baseNowPlayingAtFetch,
          };
        });
      } catch {
        // Ignore transient network errors
      }
    };

    void pollActiveRadioMeta(true);
    const intervalId = window.setInterval(() => void pollActiveRadioMeta(false), pollIntervalMs);
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void pollActiveRadioMeta(false);
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [
    activeRadioStationKey,
    activeRadioStreamUrl,
    activeRadioName,
    activeRadioCountryCode,
    activeRadioPaused,
    endpoint?.baseOrigin,
    endpoint?.supportsSse,
  ]);

  const activeRadio = useMemo(
    () => mergeLiveRadioTrackState(baseActiveRadio, liveRemoteRadioMeta, activeRadioStationKey),
    [baseActiveRadio, liveRemoteRadioMeta, activeRadioStationKey]
  );

  const activeMusic = useMemo((): RemoteMusicState | null => {
    if (activeVod || activeLiveTv) return null;
    if (playbackOwnership.owner === 'hardware_radio') return null;
    if (
      playbackOwnership.owner === 'hardware_zone' &&
      playingHardwareZone?.currentTrack &&
      !playingHardwareZone.currentTrack.isRadio
    ) {
      const trk = playingHardwareZone.currentTrack;
      return {
        id: trk.id || playingHardwareZone.id,
        title: trk.title || 'Muzică',
        artist: trk.artist || 'Filmio Hi-Fi',
        album: trk.album || undefined,
        artwork: trk.cover || undefined,
        currentTime: playingHardwareZone.elapsedSec || 0,
        duration: playingHardwareZone.durationSec || trk.durationSec || 0,
        paused: playingHardwareZone.transportState !== 'PLAYING',
        zoneName: playingHardwareZone.name,
      };
    }
    if (tvActiveMusic) return tvActiveMusic;
    if (tvActiveRadio || zoneRadioState) return null;
    if (playingHardwareZone?.currentTrack && !playingHardwareZone.currentTrack.isRadio) {
      const trk = playingHardwareZone.currentTrack;
      return {
        id: trk.id || playingHardwareZone.id,
        title: trk.title || 'Muzică',
        artist: trk.artist || 'Filmio Hi-Fi',
        album: trk.album || undefined,
        artwork: trk.cover || undefined,
        currentTime: playingHardwareZone.elapsedSec || 0,
        duration: playingHardwareZone.durationSec || trk.durationSec || 0,
        paused: playingHardwareZone.transportState !== 'PLAYING',
        zoneName: playingHardwareZone.name,
      };
    }
    return null;
  }, [
    activeVod,
    activeLiveTv,
    playbackOwnership.owner,
    tvActiveMusic,
    tvActiveRadio,
    zoneRadioState,
    playingHardwareZone,
  ]);

  const activeRadioInfo = useMemo(
    () => (activeRadio ? resolveRadioTrackDisplay(activeRadio) : null),
    [activeRadio]
  );

  // Automatically sync liveSubTab to Music / Radio / TV Live when target device playback mode changes
  const lastAutoLiveModeRef = useRef<string>('');
  useEffect(() => {
    const modeKey = activeMusic
      ? `music:${targetDevice?.deviceId || 'hw'}`
      : activeRadio
        ? `radio:${targetDevice?.deviceId || 'hw'}`
        : activeLiveTv
          ? `tv:${targetDevice?.deviceId || 'hw'}`
          : '';
    if (!modeKey || modeKey === lastAutoLiveModeRef.current) return;
    lastAutoLiveModeRef.current = modeKey;
    if (activeMusic) setLiveSubTab('music');
    else if (activeRadio) setLiveSubTab('radio');
    else if (activeLiveTv) setLiveSubTab('tv');
  }, [activeMusic, activeRadio, activeLiveTv, targetDevice?.deviceId]);

  const displayedMusicTracks = useMemo((): SpotifyTrackItem[] => {
    const q = musicFilter.trim();
    const baseList: SpotifyTrackItem[] =
      musicSubMode === 'favorites'
        ? musicLikedTracks.length > 0
          ? musicLikedTracks
          : INITIAL_SPOTIFY_TRACKS
        : musicSubMode === 'recent'
          ? musicRecentTracks
          : musicChartTracks;

    if (!q) {
      if (musicSubMode === 'recent' && activeMusic?.title) {
        const curKey = `${(activeMusic.artist || '').toLowerCase()}::${activeMusic.title.toLowerCase()}`;
        const hasActive = baseList.some(
          (t) => `${t.artist.toLowerCase()}::${t.title.toLowerCase()}` === curKey
        );
        if (!hasActive) {
          return [
            {
              id: activeMusic.id || `active_${activeMusic.title}`,
              title: activeMusic.title,
              artist: activeMusic.artist || 'Filmio Music',
              album: activeMusic.album || activeMusic.title,
              cover: activeMusic.artwork || '',
              coverSmall: activeMusic.artwork || '',
              durationSec: activeMusic.duration || 200,
              year: new Date().getFullYear(),
              genre: 'Music',
              fullAudioUrl: '',
            },
            ...baseList,
          ].slice(0, 60);
        }
      }
      return baseList.slice(0, 60);
    }

    const combined: SpotifyTrackItem[] = [];
    const seen = new Set<string>();
    const pushIfNew = (trk: SpotifyTrackItem) => {
      const k = `${(trk.artist || '').toLowerCase()}::${(trk.title || '').toLowerCase()}`;
      if (!trk.title || seen.has(k)) return;
      seen.add(k);
      combined.push(trk);
    };
    for (const trk of [...musicLikedTracks, ...musicRecentTracks]) {
      if (matchesSmartSearch(`${trk.title} ${trk.artist} ${trk.album || ''}`, q)) {
        pushIfNew(trk);
      }
    }
    for (const trk of musicSearchResults) {
      pushIfNew(trk);
    }
    return combined.slice(0, 50);
  }, [
    activeMusic,
    musicChartTracks,
    musicFilter,
    musicLikedTracks,
    musicRecentTracks,
    musicSearchResults,
    musicSubMode,
  ]);

  const hardwareOnlyZoneId = playbackOwnership.hardwareOnlyZoneId;

  // Smooth local 1-second tick for playing Music progress bar between updates
  const [liveMusicSec, setLiveMusicSec] = useState<number>(0);
  const musicBaseTime = activeMusic?.currentTime ?? 0;
  const musicDuration = activeMusic?.duration ?? 0;
  const musicIsPlaying = Boolean(activeMusic && !activeMusic.paused && musicDuration > 0);
  const musicSyncAt = tvActiveMusic
    ? targetDevice?.updatedAt || Date.now()
    : audioZonesState.lastUpdatedAt || Date.now();

  useEffect(() => {
    setLiveMusicSec(musicBaseTime);
    if (!musicIsPlaying) return;
    const timer = window.setInterval(() => {
      const elapsed = Math.max(0, Math.floor((Date.now() - musicSyncAt) / 1000));
      setLiveMusicSec(
        musicDuration > 0
          ? Math.min(musicDuration, musicBaseTime + elapsed)
          : musicBaseTime + elapsed
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [musicBaseTime, musicSyncAt, musicIsPlaying, musicDuration]);

  const shownMusicPct =
    activeMusic && musicDuration > 0
      ? Math.min(100, Math.max(0, (liveMusicSec / musicDuration) * 100))
      : 0;

  // Keep fresh snapshot for immediate Radio/Music transfer when user taps Phantom/Sonos in any audio picker
  audioTransferContextRef.current = {
    tvActiveRadio,
    matchedRadioStation: activeRadioMatchedStation,
    tvActiveMusic,
    playingHardwareZone,
    liveMusicSec,
  };

  // Enrich series episode cards (thumbnails, titles, synopses & all seasons) on demand when Episodes sheet opens
  const activeSeriesImdbId = useMemo(() => {
    if (!activeVod || activeVod.type !== 'series') return '';
    if (activeVod.imdbId && activeVod.imdbId.startsWith('tt')) return activeVod.imdbId;
    if (activeVod.id && activeVod.id.startsWith('tt')) return activeVod.id.split(':')[0];
    return '';
  }, [activeVod]);

  useEffect(() => {
    if (openSheet !== 'episodes' || !activeSeriesImdbId) return;
    if (fetchedCinemetaSeriesRef.current.has(activeSeriesImdbId)) return;
    fetchedCinemetaSeriesRef.current.add(activeSeriesImdbId);
    let cancelled = false;
    void fetch(`https://v3-cinemeta.strem.io/meta/series/${encodeURIComponent(activeSeriesImdbId)}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.meta) return;
        const seasons: Record<
          number,
          Array<{
            season: number;
            episode: number;
            title?: string;
            thumbnail?: string;
            overview?: string;
            released?: string;
          }>
        > = {};
        const videos = Array.isArray(data.meta.videos) ? data.meta.videos : [];
        for (const v of videos) {
          const s = Number(v.season || 0);
          const e = Number(v.episode || 0);
          if (s <= 0 || e <= 0) continue;
          if (!seasons[s]) seasons[s] = [];
          seasons[s].push({
            season: s,
            episode: e,
            title: v.name || v.title || undefined,
            thumbnail:
              v.thumbnail ||
              `https://episodes.metahub.space/${activeSeriesImdbId}/${s}/${e}/w780.jpg`,
            overview: (v.overview || v.description || '').trim().slice(0, 180) || undefined,
            released: v.released ? String(v.released).slice(0, 10) : undefined,
          });
        }
        for (const k of Object.keys(seasons)) {
          seasons[Number(k)].sort((a, b) => a.episode - b.episode);
        }
        setCinemetaEpisodesBySeries((prev) => ({
          ...prev,
          [activeSeriesImdbId]: {
            backdrop: data.meta.background || data.meta.poster || undefined,
            seasons,
          },
        }));
      })
      .catch(() => {
        fetchedCinemetaSeriesRef.current.delete(activeSeriesImdbId);
      });
    return () => {
      cancelled = true;
    };
  }, [openSheet, activeSeriesImdbId]);

  // Persist per-series episode sort order (1 -> N vs N -> 1) in localStorage, in-memory lists, and cloud progress
  const handleSaveRemoteEpisodesSortDesc = useCallback(
    (
      target: { id?: string; imdbId?: string; kpId?: string; name?: string },
      desc: boolean
    ) => {
      const keys = Array.from(
        new Set(
          [
            target.id,
            target.imdbId,
            target.kpId ? `kp_${target.kpId}` : '',
          ].filter((k): k is string => Boolean(k && k.trim()))
        )
      );
      for (const k of keys) {
        saveSeriesEpisodeSortDesc(k, desc);
      }
      setEpisodesSortDesc(desc);

      const matchesItem = (c: RemoteCatalogItem) =>
        (target.id && c.id === target.id) ||
        (target.imdbId && (c.imdbId === target.imdbId || c.id === target.imdbId)) ||
        (target.kpId && c.kpId && String(c.kpId) === String(target.kpId)) ||
        (target.name && c.name.toLowerCase() === target.name.toLowerCase());

      setContinueItems((prev) =>
        prev.map((c) => (matchesItem(c) ? { ...c, episodesSortDesc: desc } : c))
      );
      setAdult18Items((prev) =>
        prev.map((c) => (matchesItem(c) ? { ...c, episodesSortDesc: desc } : c))
      );

      // Sync to /api/tv-progress if this series already exists in progress so TV/iPad/iPhone stay in lockstep
      const rawMap = rawProgressMapRef.current;
      let matchedKey = '';
      for (const [k, raw] of Object.entries(rawMap)) {
        const rawItem = (raw?.item || {}) as Record<string, unknown>;
        if (
          keys.includes(k) ||
          (typeof rawItem.id === 'string' && keys.includes(rawItem.id)) ||
          (typeof rawItem.imdbId === 'string' && keys.includes(rawItem.imdbId))
        ) {
          matchedKey = k;
          break;
        }
      }
      if (matchedKey && rawMap[matchedKey]) {
        const updatedEntry = {
          ...rawMap[matchedKey],
          episodesSortDesc: desc,
          updatedAt: Date.now(),
        };
        rawMap[matchedKey] = updatedEntry;
        void fetch(`/api/tv-progress?profileId=${encodeURIComponent(selectedProfileId)}&ack=1`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ [matchedKey]: updatedEntry }),
        }).catch(() => {});
      }
    },
    [selectedProfileId]
  );

  // Restore saved per-series sort order whenever the Episodes sheet opens for an active series
  useEffect(() => {
    if (openSheet !== 'episodes' || !activeVod || activeVod.type !== 'series') return;
    let localSortMap: Record<string, string | boolean> = {};
    try {
      const raw = window.localStorage.getItem(SERIES_EPISODE_SORT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') localSortMap = parsed;
      }
    } catch {
      // ignore
    }
    const matchedProg = [...continueItems, ...adult18Items].find(
      (c) =>
        (c.imdbId && activeSeriesImdbId && c.imdbId === activeSeriesImdbId) ||
        c.id === activeVod.id ||
        c.id === activeSeriesImdbId ||
        (c.type === activeVod.type && c.name.toLowerCase() === activeVod.name.toLowerCase())
    );
    setEpisodesSortDesc(
      resolveRemoteSeriesSortDesc({
        keys: [
          activeVod.id,
          activeVod.imdbId,
          activeSeriesImdbId,
          activeVod.kpId ? `kp_${activeVod.kpId}` : '',
        ],
        cloudSortDesc: matchedProg?.episodesSortDesc,
        localSortMap,
      })
    );
  }, [openSheet, activeVod?.id, activeVod?.imdbId, activeSeriesImdbId]);

  const episodesSheetAvailableSeasons = useMemo(() => {
    if (!activeVod || activeVod.type !== 'series') return [];
    const cmMeta = activeSeriesImdbId ? cinemetaEpisodesBySeries[activeSeriesImdbId] : undefined;
    return resolveRemoteAvailableSeasons({
      metaSeasons: cmMeta?.seasons,
      tvAvailableSeasons: activeVod.availableSeasons,
      tvCurrentSeason: activeVod.season,
      tvEpisodesInCurrentSeasonCount: activeVod.episodesInSeason?.length || 0,
      isCurrentlyPlayingThis: true,
      isLoadingMeta: Boolean(activeSeriesImdbId && !cmMeta),
    });
  }, [activeVod, activeSeriesImdbId, cinemetaEpisodesBySeries]);

  const displayedRemoteEpisodes = useMemo(() => {
    if (!activeVod || activeVod.type !== 'series') return [];
    const targetSeason = episodesSheetSeason || activeVod.season || 1;
    const cmMeta = activeSeriesImdbId ? cinemetaEpisodesBySeries[activeSeriesImdbId] : undefined;
    const cmSeasonEps = cmMeta?.seasons?.[targetSeason] || [];
    const cmByEp = new Map(cmSeasonEps.map((e) => [e.episode, e]));
    const fallbackImg =
      activeVod.backdrop || cmMeta?.backdrop || activeVod.poster || '';

    const isSameSeasonAsTv = targetSeason === (activeVod.season || 1);
    const tvEps = isSameSeasonAsTv ? activeVod.episodesInSeason || [] : [];
    const activeSeriesProgressEntry =
      continueItems.find(
        (c) =>
          (c.imdbId && activeSeriesImdbId && c.imdbId === activeSeriesImdbId) ||
          c.id === activeVod.id ||
          c.id === activeSeriesImdbId ||
          (c.type === activeVod.type && c.name.toLowerCase() === activeVod.name.toLowerCase())
      ) ||
      adult18Items.find(
        (c) =>
          (c.imdbId && activeSeriesImdbId && c.imdbId === activeSeriesImdbId) ||
          c.id === activeVod.id ||
          (c.type === activeVod.type && c.name.toLowerCase() === activeVod.name.toLowerCase())
      );
    const epProgressMap = activeSeriesProgressEntry?.episodeProgressMap;

    const merged =
      tvEps.length > 0
        ? tvEps.map((ep) => {
            const cm = cmByEp.get(ep.episode);
            const st = resolveEpisodeWatchStatus(
              epProgressMap,
              targetSeason,
              ep.episode,
              ep.watched,
              ep.progressPct
            );
            const directStill =
              ep.thumbnail ||
              cm?.thumbnail ||
              (activeSeriesImdbId
                ? `https://episodes.metahub.space/${activeSeriesImdbId}/${targetSeason}/${ep.episode}/w780.jpg`
                : '') ||
              fallbackImg;
            return {
              ...ep,
              season: targetSeason,
              title: ep.title || cm?.title,
              thumbnail: directStill || undefined,
              overview: ep.overview || cm?.overview,
              released: ep.released || cm?.released,
              watched: st.isWatched,
              progressPct: st.progressPct,
            };
          })
        : cmSeasonEps.map((cm) => {
            const st = resolveEpisodeWatchStatus(epProgressMap, targetSeason, cm.episode);
            return {
              season: targetSeason,
              episode: cm.episode,
              title: cm.title,
              thumbnail: cm.thumbnail || fallbackImg || undefined,
              overview: cm.overview,
              released: cm.released,
              unreleased: false,
              watched: st.isWatched,
              progressPct: st.progressPct,
            };
          });

    return episodesSortDesc
      ? [...merged].sort((a, b) => b.episode - a.episode)
      : [...merged].sort((a, b) => a.episode - b.episode);
  }, [
    activeVod,
    episodesSheetSeason,
    activeSeriesImdbId,
    cinemetaEpisodesBySeries,
    episodesSortDesc,
    continueItems,
    adult18Items,
  ]);

  const shownVodSec = scrubSec !== null ? scrubSec : liveTickSec;
  const shownVodPct =
    activeVod && activeVod.duration > 0
      ? Math.min(100, Math.max(0, (shownVodSec / activeVod.duration) * 100))
      : 0;

  const isPlayingAnything = Boolean(
    (activeVod && !activeVod.paused) ||
      (activeLiveTv && !activeLiveTv.paused) ||
      (activeRadio && !activeRadio.paused) ||
      (activeMusic && !activeMusic.paused)
  );

  // Auto-close Full Player if active media stops on TV / audio zone
  useEffect(() => {
    if (!activeVod && !activeLiveTv && !activeRadio && !activeMusic) {
      setIsFullPlayerOpen(false);
    }
  }, [activeVod, activeLiveTv, activeRadio, activeMusic]);

  const isCurrentRadioFavorite = useMemo(() => {
    if (!activeRadio) return false;
    return radioFavorites.some((st) =>
      isSameRadioStation(st, {
        stationuuid: activeRadio.stationuuid,
        name: activeRadio.name,
        url: activeRadio.streamUrl || '',
        url_resolved: activeRadio.streamUrl || '',
      })
    );
  }, [activeRadio, radioFavorites]);

  const handleToggleRemoteRadioFavorite = useCallback(async () => {
    if (!activeRadio) return;
    triggerSoftHaptic(10);
    const probe = {
      stationuuid: activeRadio.stationuuid,
      name: activeRadio.name,
      url: activeRadio.streamUrl || '',
      url_resolved: activeRadio.streamUrl || '',
    };
    const now = Date.now();
    const matchedExisting = radioFavorites.filter((st) => isSameRadioStation(st, probe));
    const alreadySaved = matchedExisting.length > 0;
    let nextFavorites: Station[];
    let toggledEntry: Station | null = null;
    if (alreadySaved) {
      nextFavorites = radioFavorites.filter((st) => !isSameRadioStation(st, probe));
    } else {
      const matched =
        (zoneRadioState?.station && isSameRadioStation(zoneRadioState.station, probe)
          ? zoneRadioState.station
          : null) ||
        radioStations.find((st) => isSameRadioStation(st, probe)) ||
        DEFAULT_SMART_FAVORITE_RADIO_STATIONS.find((st) => isSameRadioStation(st, probe));

      const entry: Station = matched || {
        stationuuid: activeRadio.stationuuid || `custom-${now}`,
        name: activeRadio.name,
        url: activeRadio.streamUrl || '',
        url_resolved: activeRadio.streamUrl || '',
        homepage: '',
        favicon: activeRadio.favicon || '',
        tags: '',
        country: activeRadio.country || '',
        countrycode: '',
        language: '',
        votes: 0,
        codec: 'MP3',
        bitrate: 128,
        hls: 0,
        clickcount: 0,
      };
      toggledEntry = entry;
      nextFavorites = dedupeRadioFavoriteStations([entry, ...radioFavorites]);
    }

    setRadioFavorites(nextFavorites);
    if (radioRegion === 'FAV') {
      setRadioStations(nextFavorites);
    }
    showToast(
      alreadySaved
        ? `Eliminat din Favorite: ${activeRadio.name}`
        : `Adăugat la Favorite: ${activeRadio.name}`
    );

    const storageKey = `aether_radio_favorites_v2_${(selectedProfileId || 'p1').replace(/[^a-zA-Z0-9_-]/g, '') || 'p1'}`;
    let removedMap: Record<string, number> = {};
    try {
      const rawPrev = localStorage.getItem(storageKey);
      if (rawPrev) {
        const parsedPrev = JSON.parse(rawPrev);
        if (parsedPrev?.removedMap && typeof parsedPrev.removedMap === 'object') {
          removedMap = { ...parsedPrev.removedMap };
        }
      }
    } catch {
      // ignore
    }
    const keys = new Set<string>();
    const probeKey = getRadioStationSyncKey(
      (toggledEntry || probe) as unknown as Record<string, unknown>
    );
    if (probeKey) keys.add(probeKey);
    for (const m of matchedExisting) {
      const mk = getRadioStationSyncKey(m as unknown as Record<string, unknown>);
      if (mk) keys.add(mk);
    }
    for (const k of keys) {
      if (alreadySaved) removedMap[k] = now;
      else delete removedMap[k];
    }

    const syncPayload = {
      updatedAt: now,
      stations: nextFavorites,
      ...(Object.keys(removedMap).length > 0 ? { removedMap } : {}),
    };
    try {
      localStorage.setItem(storageKey, JSON.stringify(syncPayload));
    } catch {
      // ignore
    }

    try {
      await fetch(`/api/tv-radio-favorites?profileId=${encodeURIComponent(selectedProfileId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(syncPayload),
      });
    } catch {
      // Non-fatal: local optimistic state stays consistent
    }
  }, [
    activeRadio,
    radioFavorites,
    radioRegion,
    radioStations,
    selectedProfileId,
    showToast,
    zoneRadioState,
  ]);

  const handleStepRadioStation = useCallback(
    (delta: -1 | 1) => {
      const pool =
        radioFavorites.length > 0
          ? radioFavorites
          : dedupeRadioFavoriteStations(DEFAULT_SMART_FAVORITE_RADIO_STATIONS);
      if (pool.length === 0) return;
      const curIdx = activeRadio
        ? pool.findIndex((st) =>
            isSameRadioStation(st, {
              stationuuid: activeRadio.stationuuid,
              name: activeRadio.name,
              url: activeRadio.streamUrl || '',
              url_resolved: activeRadio.streamUrl || '',
            })
          )
        : -1;
      const nextIdx =
        curIdx >= 0
          ? (curIdx + delta + pool.length) % pool.length
          : delta > 0
            ? 0
            : pool.length - 1;
      const nextStation = pool[nextIdx];
      if (nextStation) {
        // Explicit target: NEVER pass undefined (which could fall back to a home Sonos/Devialet speaker!)
        void handlePlayRadioStation(nextStation, hardwareOnlyZoneId || LOCAL_AUDIO_ZONE_ID);
      }
    },
    [activeRadio, handlePlayRadioStation, hardwareOnlyZoneId, radioFavorites]
  );

  const activeHardwareVolumeZone = useMemo(
    () =>
      hardwareOnlyZoneId
        ? audioZonesState.zones.find((z) => z.id === hardwareOnlyZoneId && z.online) || null
        : null,
    [audioZonesState.zones, hardwareOnlyZoneId]
  );

  const cardVolumeTargetZone = useMemo(
    () =>
      resolveRemoteCardVolumeTargetZone({
        isHomeAudioLan: Boolean(
          audioZonesState.coreAvailable && !audioZonesState.remoteNetwork
        ),
        zones: audioZonesState.zones,
        activeHardwareVolumeZone,
        selectedAudioZoneId: audioZonesState.activeZoneId,
        localZoneId: LOCAL_AUDIO_ZONE_ID,
        targetDeviceType: targetDevice?.deviceType || null,
        hasActiveVodOrLiveTv: Boolean(activeVod || activeLiveTv),
      }),
    [
      audioZonesState.coreAvailable,
      audioZonesState.remoteNetwork,
      audioZonesState.zones,
      audioZonesState.activeZoneId,
      activeHardwareVolumeZone,
      targetDevice?.deviceType,
      activeVod,
      activeLiveTv,
    ]
  );

  const isCardVolumeMuted = cardVolumeTargetZone
    ? Boolean(cardVolumeTargetZone.muted)
    : Boolean(activeVod?.muted);

  // Feature #3: Sleep Timer (15/30/60 min + La final de episod)
  const [sleepTimer, setSleepTimer] = useState<SleepTimerState | null>(null);
  const [sleepTimerNowMs, setSleepTimerNowMs] = useState<number>(() => Date.now());
  const activeVodForSleepRef = useRef<{
    id: string;
    season?: number;
    episode?: number;
    currentTime: number;
    duration: number;
    paused: boolean;
  } | null>(null);
  activeVodForSleepRef.current = activeVod
    ? {
        id: activeVod.id,
        season: activeVod.season,
        episode: activeVod.episode,
        currentTime: shownVodSec,
        duration: activeVod.duration,
        paused: activeVod.paused,
      }
    : null;

  const stopAllPlaybackForSleepRef = useRef<() => void>(() => {});
  stopAllPlaybackForSleepRef.current = () => {
    if (zoneRadioState) {
      void handleStopZoneRadio();
    } else if (playingHardwareZone) {
      void sendAudioZoneTransport(playingHardwareZone.id, 'stop').catch(() => {});
    }
    if (targetDevice?.deviceId && (activeVod || activeLiveTv || activeRadio || activeMusic)) {
      void sendCmd(activeRadio ? 'stop_radio' : 'close_player', undefined, 'Sleep Timer · Redare oprită');
    } else {
      showToast('Sleep Timer · Redare oprită');
    }
  };

  useEffect(() => {
    if (!sleepTimer) return;
    setSleepTimerNowMs(Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      setSleepTimerNowMs(now);
      const tick = evaluateSleepTimerTick(sleepTimer, now, activeVodForSleepRef.current);
      if (tick.expired) {
        window.clearInterval(id);
        setSleepTimer(null);
        stopAllPlaybackForSleepRef.current();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimer]);

  const sleepTimerTick = useMemo(
    () =>
      sleepTimer
        ? evaluateSleepTimerTick(
            sleepTimer,
            sleepTimerNowMs,
            activeVod
              ? {
                  id: activeVod.id,
                  season: activeVod.season,
                  episode: activeVod.episode,
                  currentTime: shownVodSec,
                  duration: activeVod.duration,
                  paused: activeVod.paused,
                }
              : null
          )
        : null,
    [sleepTimer, sleepTimerNowMs, activeVod, shownVodSec]
  );

  // Feature #5: Track previous distinct Live TV channel for 1-tap PREV CH Recall
  const [prevLiveTvChannel, setPrevLiveTvChannel] = useState<LiveTvRecallChannel | null>(() => {
    try {
      const raw = window.sessionStorage.getItem('filmio_remote_prev_tv_v1');
      return raw ? (JSON.parse(raw) as LiveTvRecallChannel) : null;
    } catch {
      return null;
    }
  });
  const lastActiveLiveTvRef = useRef<LiveTvRecallChannel | null>(null);

  useEffect(() => {
    const cur = toLiveTvRecallChannel(activeLiveTv);
    if (!cur) return;
    setPrevLiveTvChannel((prev) => {
      const next = updatePreviousLiveTvChannel(prev, lastActiveLiveTvRef.current, cur);
      try {
        if (next) window.sessionStorage.setItem('filmio_remote_prev_tv_v1', JSON.stringify(next));
        else window.sessionStorage.removeItem('filmio_remote_prev_tv_v1');
      } catch {
        // ignore storage quota
      }
      return next;
    });
    lastActiveLiveTvRef.current = cur;
  }, [activeLiveTv?.id, activeLiveTv?.url, activeLiveTv?.name]);

  const handleRecallPrevLiveTv = useCallback(() => {
    if (!prevLiveTvChannel) return;
    triggerSoftHaptic(10);
    void sendCmd(
      'play_tv_channel',
      { channel: prevLiveTvChannel },
      `TV Live: ${prevLiveTvChannel.name}`
    );
  }, [prevLiveTvChannel, sendCmd]);

  // Feature #6: 1-Tap "Continuă pe TV" handoff when controlling a non-TV device & online TV exists
  const handoffTvDevice = useMemo(() => {
    if (!targetDevice || targetDevice.deviceType === 'tv') return null;
    if (!activeVod && !activeLiveTv && !activeRadio) return null;
    return findHandoffTargetTvDevice(devices, targetDevice.deviceId);
  }, [targetDevice, activeVod, activeLiveTv, activeRadio, devices]);

  const handleHandoffToTv = useCallback(async () => {
    if (!handoffTvDevice || !targetDevice) return;
    triggerSoftHaptic(14);
    const ep = endpoint || (await resolveRemoteApiEndpoint());
    const fromName = `${detectCurrentDeviceName()} Remote`;
    let sent = false;
    if (activeVod) {
      const res = await sendRemoteCommand(
        {
          profileId: selectedProfileId,
          targetDeviceId: handoffTvDevice.deviceId,
          fromDeviceName: fromName,
          type: 'open_vod',
          payload: buildVodHandoffPayload(activeVod, shownVodSec),
        },
        ep
      );
      sent = res.ok;
    } else if (activeLiveTv) {
      const ch = toLiveTvRecallChannel(activeLiveTv);
      if (ch) {
        const res = await sendRemoteCommand(
          {
            profileId: selectedProfileId,
            targetDeviceId: handoffTvDevice.deviceId,
            fromDeviceName: fromName,
            type: 'play_tv_channel',
            payload: { channel: ch },
          },
          ep
        );
        sent = res.ok;
      }
    } else if (activeRadio) {
      const res = await sendRemoteCommand(
        {
          profileId: selectedProfileId,
          targetDeviceId: handoffTvDevice.deviceId,
          fromDeviceName: fromName,
          type: 'play_radio_station',
          payload: {
            station: {
              stationuuid: activeRadio.stationuuid,
              name: activeRadio.name,
              url_resolved: activeRadio.streamUrl || '',
              url: activeRadio.streamUrl || '',
              favicon: activeRadio.favicon || '',
              country: activeRadio.country || '',
            },
          },
        },
        ep
      );
      sent = res.ok;
    }
    if (!sent) {
      showToast(`Nu am putut trimite pe ${handoffTvDevice.deviceName}`);
      return;
    }
    // Pause/close source device cleanly and focus Remote on the TV
    void sendRemoteCommand(
      {
        profileId: selectedProfileId,
        targetDeviceId: targetDevice.deviceId,
        fromDeviceName: fromName,
        type: activeRadio ? 'stop_radio' : 'close_player',
      },
      ep
    );
    selectRemoteTargetDevice(handoffTvDevice.deviceId, handoffTvDevice.deviceName);
    showToast(`Continuă pe ${handoffTvDevice.deviceName}`);
  }, [
    handoffTvDevice,
    targetDevice,
    endpoint,
    selectedProfileId,
    activeVod,
    shownVodSec,
    activeLiveTv,
    activeRadio,
    selectRemoteTargetDevice,
    showToast,
  ]);

  const liveQualityBadge = useMemo(() => {
    if (activeVod) {
      return (
        activeVod.qualityBadge ||
        activeVod.torrents?.find((t) => t.active)?.quality ||
        undefined
      );
    }
    if (activeLiveTv) {
      const matchedFav = tvFavorites.find(
        (c) =>
          c.id === activeLiveTv.id ||
          c.name.trim().toLowerCase() === activeLiveTv.name.trim().toLowerCase()
      );
      return (
        activeLiveTv.qualityBadge ||
        inferLiveTvQualityBadge(
          matchedFav?.resolution,
          matchedFav?.resolutionHeight,
          activeLiveTv.name
        )
      );
    }
    if (activeRadio) {
      if (activeRadio.qualityBadge) return activeRadio.qualityBadge;
      const br = Number(activeRadioMatchedStation?.bitrate || 0);
      const codec = String(activeRadioMatchedStation?.codec || '').trim().toUpperCase();
      if (br > 0) return codec ? `${codec} · ${br} kbps` : `${br} kbps`;
      return codec || undefined;
    }
    if (activeMusic) {
      if (activeMusic.qualityBadge) return activeMusic.qualityBadge;
      if (playingHardwareZone) {
        return (playingHardwareZone.maxSampleRateHz || 0) >= 96000
          ? 'Hi-Res 24-bit'
          : 'Lossless 48 kHz';
      }
      return 'AAC 256k';
    }
    return undefined;
  }, [
    activeVod,
    activeLiveTv,
    tvFavorites,
    activeRadio,
    activeRadioMatchedStation,
    activeMusic,
    playingHardwareZone,
  ]);

  const isLiveQualityPremium = Boolean(
    liveQualityBadge && /4k|2160|uhd|hi-res|lossless|flac/i.test(liveQualityBadge)
  );

  const handleCardVolumeStep = useCallback(
    (stepDelta: number) => {
      if (cardVolumeTargetZone) {
        triggerSoftHaptic(8);
        const curVol = Number(cardVolumeTargetZone.volume ?? 0);
        const nextVol = Math.max(0, Math.min(100, Math.round(curVol + stepDelta)));
        if (
          cardVolumeTargetZone.airplaySyncGrouped &&
          audioZonesState.airplaySyncMemberIds.length >= 2
        ) {
          const syncedMembers = audioZonesState.zones.filter(
            (z) => z.online && audioZonesState.airplaySyncMemberIds.includes(z.id)
          );
          for (const m of syncedMembers) {
            const mNext = Math.max(0, Math.min(100, Math.round((m.volume ?? 0) + stepDelta)));
            void setAudioZoneVolume(m.id, mNext);
          }
        } else {
          const isSonosGroup =
            cardVolumeTargetZone.kind === 'sonos' &&
            (cardVolumeTargetZone.groupMemberIds?.length || 0) > 1;
          void setAudioZoneVolume(cardVolumeTargetZone.id, nextVol, {
            group: isSonosGroup,
          });
        }
        showToast(`${cardVolumeTargetZone.name} · ${nextVol}%`);
        // Restore browser <video> software volume to 100% if previously attenuated so it never caps Sonos/Devialet!
        if (
          stepDelta > 0 &&
          (activeVod || activeLiveTv) &&
          (activeVod?.muted ||
            (typeof activeVod?.volume === 'number' && activeVod.volume < 0.98))
        ) {
          void sendCmd('volume_set', { volume: 1 });
        }
        return;
      }
      void sendCmd('volume_delta', { delta: stepDelta > 0 ? 0.1 : -0.1 });
    },
    [
      cardVolumeTargetZone,
      audioZonesState.airplaySyncMemberIds,
      audioZonesState.zones,
      activeVod,
      activeLiveTv,
      sendCmd,
      showToast,
    ]
  );

  const handleCardVolumeMuteToggle = useCallback(() => {
    if (cardVolumeTargetZone) {
      triggerSoftHaptic(10);
      const nextMuted = !cardVolumeTargetZone.muted;
      if (
        cardVolumeTargetZone.airplaySyncGrouped &&
        audioZonesState.airplaySyncMemberIds.length >= 2
      ) {
        const syncedMembers = audioZonesState.zones.filter(
          (z) => z.online && audioZonesState.airplaySyncMemberIds.includes(z.id)
        );
        for (const m of syncedMembers) {
          void setAudioZoneMute(m.id, nextMuted);
        }
      } else {
        const isSonosGroup =
          cardVolumeTargetZone.kind === 'sonos' &&
          (cardVolumeTargetZone.groupMemberIds?.length || 0) > 1;
        void setAudioZoneMute(cardVolumeTargetZone.id, nextMuted, {
          group: isSonosGroup,
        });
      }
      showToast(
        nextMuted
          ? `${cardVolumeTargetZone.name} · Mut`
          : `${cardVolumeTargetZone.name} · ${cardVolumeTargetZone.volume}%`
      );
      return;
    }
    void sendCmd('mute_toggle');
  }, [
    cardVolumeTargetZone,
    audioZonesState.airplaySyncMemberIds,
    audioZonesState.zones,
    sendCmd,
    showToast,
  ]);

  const {
    isSupported: isControlCenterSupported,
    isActive: isControlCenterActive,
    isAutoEnabled: isControlCenterAutoEnabled,
    toggleControlCenter,
  } = useAppleControlCenterBridge({
    activeVod: isRemoteAccessUnlocked ? (activeVod || null) : null,
    activeLiveTv: isRemoteAccessUnlocked ? (activeLiveTv || null) : null,
    activeRadio: isRemoteAccessUnlocked ? (activeRadio || null) : null,
    activeMusic: isRemoteAccessUnlocked ? (activeMusic || null) : null,
    shownVodSec,
    targetDeviceName: targetDevice?.deviceName || 'LG Smart TV',
    onSendCommand: sendCmd,
    onToast: showToast,
  });

  const transportBadgeLabel =
    endpoint?.transport === 'lan-sse'
      ? 'LAN Instant'
      : endpoint?.transport === 'bridge-sse'
        ? 'QNAP Live'
        : 'Cloud';

  const handlePlayYouTubeOnTarget = useCallback(
    (video: YouTubeVideoCardItem) => {
      if (!video?.videoId) return;
      triggerSoftHaptic(10);
      void sendCmd(
        'play_youtube',
        { video },
        `YouTube pe ${targetDevice?.deviceName || 'TV'}: ${video.title}`
      );
    },
    [sendCmd, targetDevice?.deviceName]
  );

  const openActiveVodDetail = useCallback(() => {
    if (!activeVod) return;
    triggerSoftHaptic(8);
    const matchingLib =
      continueItems.find(
        (c) =>
          (c.imdbId && activeVod.imdbId && c.imdbId === activeVod.imdbId) ||
          (c.kpId && activeVod.kpId && String(c.kpId) === String(activeVod.kpId)) ||
          c.id === activeVod.id ||
          (c.type === activeVod.type && c.name.toLowerCase() === activeVod.name.toLowerCase())
      ) ||
      savedItems.find(
        (s) =>
          (s.imdbId && activeVod.imdbId && s.imdbId === activeVod.imdbId) ||
          (s.kpId && activeVod.kpId && String(s.kpId) === String(activeVod.kpId)) ||
          s.id === activeVod.id ||
          (s.type === activeVod.type && s.name.toLowerCase() === activeVod.name.toLowerCase())
      );
    setDetailModalItem({
      id: activeVod.imdbId || activeVod.id,
      imdbId: activeVod.imdbId || matchingLib?.imdbId,
      kpId: activeVod.kpId || matchingLib?.kpId,
      iedemFid: activeVod.iedemFid || matchingLib?.iedemFid,
      name: activeVod.name,
      nameOriginal: activeVod.nameOriginal || matchingLib?.nameOriginal,
      country: activeVod.country || matchingLib?.country,
      type: activeVod.type,
      poster: activeVod.poster || matchingLib?.poster,
      backdrop: activeVod.backdrop,
      releaseInfo: activeVod.year || matchingLib?.releaseInfo,
      rating: matchingLib?.rating,
      networkBadge: activeVod.qualityBadge || matchingLib?.networkBadge,
      season: activeVod.season,
      episode: activeVod.episode,
      currentTime: shownVodSec || activeVod.currentTime,
      duration: activeVod.duration,
      watched: matchingLib?.watched,
      episodeProgressMap: matchingLib?.episodeProgressMap,
    });
  }, [activeVod, continueItems, savedItems, shownVodSec]);

  const handleToggleFavoriteFromDetail = useCallback(
    async (detailItem: RemoteDetailItem) => {
      const cleanId = detailItem.imdbId || detailItem.id;
      const alreadySaved = savedItems.some(
        (s) =>
          s.id === cleanId ||
          s.id === detailItem.id ||
          (s.imdbId && detailItem.imdbId && s.imdbId === detailItem.imdbId)
      );
      let nextList: RemoteCatalogItem[];
      const removedMap: Record<string, number> = {};
      if (alreadySaved) {
        nextList = savedItems.filter(
          (s) =>
            s.id !== cleanId &&
            s.id !== detailItem.id &&
            !(s.imdbId && detailItem.imdbId && s.imdbId === detailItem.imdbId)
        );
        removedMap[cleanId] = Date.now();
        if (detailItem.id && detailItem.id !== cleanId) {
          removedMap[detailItem.id] = Date.now();
        }
      } else {
        const entry: RemoteCatalogItem = {
          id: cleanId,
          imdbId: detailItem.imdbId,
          kpId: detailItem.kpId,
          iedemFid: detailItem.iedemFid,
          name: detailItem.name,
          type: detailItem.type,
          poster: detailItem.poster,
          releaseInfo: detailItem.releaseInfo || detailItem.year,
          rating: detailItem.rating || detailItem.imdbRating,
          networkBadge: detailItem.networkBadge,
        };
        nextList = [entry, ...savedItems];
      }
      setSavedItems(nextList);
      try {
        await fetch(`/api/tv-saved?profileId=${encodeURIComponent(selectedProfileId)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(Object.keys(removedMap).length > 0
              ? { 'X-Removed-Vod-Ids': JSON.stringify(removedMap) }
              : {}),
          },
          body: JSON.stringify(nextList),
        });
        showToast(alreadySaved ? 'Eliminat din Favorite' : 'Adăugat la Favorite');
      } catch {
        // ignore network hiccup
      }
    },
    [savedItems, selectedProfileId, showToast]
  );

  const launchCatalogItem = useCallback(
    (item: RemoteCatalogItem) => {
      const seriesTarget =
        item.type === 'series' && (item.season || item.episode || item.episodeProgressMap)
          ? resolveSeriesContinueTarget({
              season: item.season,
              episode: item.episode,
              currentTime: item.currentTime,
              duration: item.duration,
              episodeProgressMap: item.episodeProgressMap,
              totalEpisodesInSeason: item.totalEpisodesInSeason,
              totalSeasons: item.totalSeasons,
              isWatched: item.watched,
            })
          : null;
      const launchSeason = seriesTarget ? seriesTarget.season : item.season;
      const launchEpisode = seriesTarget ? seriesTarget.episode : item.episode;
      const launchTime = seriesTarget ? seriesTarget.currentTime : item.currentTime || 0;
      const dur =
        seriesTarget && seriesTarget.duration > 60
          ? seriesTarget.duration
          : item.duration && item.duration > 60
            ? item.duration
            : 2700;
      const pct =
        launchTime > 10
          ? Math.min(100, Math.max(4, Math.round((launchTime / dur) * 100)))
          : 0;
      // Strip progress-only fields from item payload so TV progress entry.item stays clean
      const {
        season: _s,
        episode: _e,
        currentTime: _ct,
        duration: _dur,
        updatedAt: _ua,
        watched: _w,
        isNextUp: _nu,
        episodeProgressMap: _epm,
        ...cleanItem
      } = item;
      void sendCmd(
        'open_vod',
        {
          item: cleanItem,
          season: launchSeason,
          episode: launchEpisode,
          autoPlay: true,
          startSec: !seriesTarget?.isNextUp && pct < 92 && launchTime > 10 ? launchTime : 0,
        },
        `Trimis pe TV: ${item.name}${
          item.type === 'series' && launchSeason && launchEpisode
            ? ` · S${launchSeason}:E${launchEpisode}`
            : ''
        }`
      );
    },
    [sendCmd]
  );

  const renderCompactCard = useCallback(
    (item: RemoteCatalogItem) => {
      const dur = item.duration && item.duration > 60 ? item.duration : 2700;
      const pct =
        item.currentTime && item.currentTime > 10
          ? Math.min(100, Math.max(4, Math.round((item.currentTime / dur) * 100)))
          : 0;
      return (
        <div
          key={`${item.id}_${item.season || 0}_${item.episode || 0}`}
          role="button"
          tabIndex={0}
          onClick={() => setDetailModalItem(item)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setDetailModalItem(item);
            }
          }}
          className="group text-left rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] p-2 sm:p-2.5 flex items-center gap-2 sm:gap-3 active:scale-[0.99] transition cursor-pointer min-w-0"
        >
          {(() => {
            const safePoster = resolveSafeVodPosterUrl(item) || item.poster;
            return safePoster ? (
              <img
                src={safePoster}
                alt={item.name}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={(e) => handleVodPosterImgError(e, item)}
                className="w-9 h-14 sm:w-11 sm:h-16 rounded-xl object-cover shrink-0 bg-zinc-900"
              />
            ) : (
              <div className="w-9 h-14 sm:w-11 sm:h-16 rounded-xl bg-[#1A1C24] shrink-0 flex items-center justify-center text-white/40">
                <Film className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
            );
          })()}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-xs sm:text-sm font-semibold text-white truncate group-hover:text-[#E2BE74] transition-colors">
              {item.name}
            </div>
            <div className="text-[11px] sm:text-xs text-white/60 tabular-nums truncate">
              {item.type === 'series' && item.season && item.episode
                ? `S${item.season}:E${item.episode}`
                : item.type === 'series'
                  ? 'Serial'
                  : 'Film'}
              {item.isNextUp
                ? ' · Următorul'
                : item.currentTime && item.currentTime > 5
                  ? ` · ${formatRemoteTime(item.currentTime)}`
                  : ''}
            </div>
            {!item.isNextUp && pct > 0 && (
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#E2BE74]"
                  style={{ width: `${pct}%` }}
                />
              </div>
            )}
          </div>
          <button
            type="button"
            aria-label={`Redă ${item.name} pe TV`}
            title="Redă direct pe TV"
            onClick={(e) => {
              e.stopPropagation();
              launchCatalogItem(item);
            }}
            className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-[#E2BE74]/15 hover:bg-[#E2BE74] text-[#E2BE74] hover:text-black flex items-center justify-center shrink-0 transition cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current ml-0.5" />
          </button>
        </div>
      );
    },
    [launchCatalogItem]
  );

  // Reusable Remote Deck (pinned on left in desktop split view, main view on mobile 'remote' tab)
  const renderRemoteDeck = () => (
    <div className="space-y-4">
      {/* Now Playing Cinema Hero Card — Generous, bold scale on Mobile, iPad & Desktop, clickable to open Film/Series Details */}
      <section className="relative overflow-hidden rounded-[30px] bg-[#121318] border border-white/[0.1] p-6 sm:p-7 xl:p-6 shadow-[0_22px_60px_rgba(0,0,0,0.7)]">
        {/* Ambient poster/backdrop/cover cinematic glow strictly inside card */}
        {(activeVod?.backdrop ||
          activeVod?.poster ||
          activeRadioInfo?.coverUrl ||
          activeMusic?.artwork) && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-20 bg-cover bg-center scale-110 blur-2xl"
            style={{
              backgroundImage: `url(${
                activeVod?.backdrop ||
                activeVod?.poster ||
                activeRadioInfo?.coverUrl ||
                activeMusic?.artwork
              })`,
            }}
          />
        )}

        {/* Single-Row Card Header: Active Status Badge (TV Live / Redă acum / Radio / Muzică) + Horizontal Action Icons */}
        <div
          data-remote-hero-header="true"
          className="relative z-10 flex items-center justify-between gap-2 mb-3.5"
        >
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            {activeVod ? (
              <>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-semibold bg-[#E2BE74]/18 text-[#E2BE74] border border-[#E2BE74]/30">
                  {activeVod.isLoading
                    ? 'Se încarcă'
                    : activeVod.paused
                      ? 'Pauză'
                      : 'Redă acum'}
                </span>
                {liveQualityBadge && (
                  <button
                    type="button"
                    data-remote-live-quality="true"
                    onClick={() => {
                      triggerSoftHaptic(8);
                      setOpenSheet('sources');
                    }}
                    title="Schimbă sursa și calitatea"
                    style={{ touchAction: 'manipulation' }}
                    className={`px-2.5 py-1 rounded-full text-[13px] font-semibold border transition active:scale-95 cursor-pointer ${
                      isLiveQualityPremium
                        ? 'bg-[#E2BE74]/15 hover:bg-[#E2BE74]/25 text-[#E2BE74] border-[#E2BE74]/35'
                        : 'bg-white/[0.09] hover:bg-white/[0.16] text-white/90 border-white/[0.12]'
                    }`}
                  >
                    {liveQualityBadge}
                  </button>
                )}
              </>
            ) : activeLiveTv ? (
              <>
                <span
                  data-remote-hero-badge="tv"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/25"
                >
                  TV Live
                </span>
                {liveQualityBadge && (
                  <span
                    data-remote-live-quality="true"
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${
                      isLiveQualityPremium
                        ? 'bg-[#E2BE74]/15 text-[#E2BE74] border-[#E2BE74]/35'
                        : 'bg-white/[0.09] text-white/90 border-white/[0.12]'
                    }`}
                  >
                    {liveQualityBadge}
                  </span>
                )}
              </>
            ) : activeRadio && activeRadioInfo ? (
              <>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#E2BE74]/18 text-[#E2BE74] border border-[#E2BE74]/30">
                  {activeRadio.paused ? 'Radio în pauză' : 'Radio Live'}
                </span>
                {liveQualityBadge && (
                  <span
                    data-remote-live-quality="true"
                    className="px-2 py-1 rounded-full text-[11px] font-semibold bg-white/[0.09] text-white/85 border border-white/[0.12]"
                  >
                    {liveQualityBadge}
                  </span>
                )}
                {activeRadioInfo.hasSongInfo && (
                  <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-white/[0.09] text-white/85 truncate max-w-[140px]">
                    {activeRadioInfo.stationName}
                  </span>
                )}
                {activeRadio.zoneName && (
                  <span className="px-2 py-1 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-300 truncate max-w-[120px]">
                    {activeRadio.zoneName}
                  </span>
                )}
              </>
            ) : activeMusic ? (
              <>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#E2BE74]/18 text-[#E2BE74] border border-[#E2BE74]/30">
                  {activeMusic.paused ? 'Muzică în pauză' : 'Muzică'}
                </span>
                {liveQualityBadge && (
                  <span
                    data-remote-live-quality="true"
                    className={`px-2 py-1 rounded-full text-[11px] font-semibold border ${
                      isLiveQualityPremium
                        ? 'bg-[#E2BE74]/15 text-[#E2BE74] border-[#E2BE74]/35'
                        : 'bg-white/[0.09] text-white/85 border-white/[0.12]'
                    }`}
                  >
                    {liveQualityBadge}
                  </span>
                )}
                {activeMusic.zoneName && (
                  <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300 truncate max-w-[140px]">
                    {activeMusic.zoneName}
                  </span>
                )}
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-white/[0.07] text-white/70 border border-white/[0.1]">
                {targetDevice ? targetDevice.deviceName : 'Telecomandă'}
              </span>
            )}
          </div>

          <div
            data-remote-hero-actions="true"
            className="flex items-center gap-1.5 shrink-0"
          >
            {(activeVod || activeLiveTv) && targetDevice?.deviceId && (
              <button
                type="button"
                data-remote-watch-sync-btn="true"
                onClick={() => {
                  triggerSoftHaptic(10);
                  const syncUrl = `/?syncFrom=${encodeURIComponent(targetDevice.deviceId)}`;
                  window.location.assign(syncUrl);
                }}
                aria-label={`Urmărește simultan sincron cu ${targetDevice.deviceName}`}
                title={`Urmărește simultan 100% sincron pe acest device cu ${targetDevice.deviceName}`}
                style={{ touchAction: 'manipulation' }}
                className="h-10 px-3 rounded-full bg-emerald-500/18 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <Monitor className="w-[15px] h-[15px] shrink-0" />
                <span>Sincron</span>
              </button>
            )}
            {(activeVod || activeLiveTv || activeRadio || activeMusic || Boolean(sleepTimer)) && (
              <button
                type="button"
                data-remote-sleep-timer-btn="true"
                onClick={() => {
                  triggerSoftHaptic(8);
                  setOpenSheet('sleep_timer');
                }}
                aria-label={
                  sleepTimerTick?.pillLabel
                    ? `Sleep Timer activ (${sleepTimerTick.pillLabel})`
                    : 'Sleep Timer (oprire automată)'
                }
                title={
                  sleepTimerTick?.pillLabel
                    ? `Sleep Timer: ${sleepTimerTick.pillLabel}`
                    : 'Sleep Timer (15 / 30 / 60 min · Final episod)'
                }
                style={{ touchAction: 'manipulation' }}
                className={`h-10 rounded-full flex items-center justify-center gap-1.5 border transition active:scale-95 cursor-pointer ${
                  sleepTimer
                    ? 'px-3 bg-[#E2BE74]/20 border-[#E2BE74]/50 text-[#E2BE74]'
                    : 'w-10 bg-white/[0.1] hover:bg-white/[0.18] border-transparent text-white/90 hover:text-[#E2BE74]'
                }`}
              >
                <Moon className="w-[17px] h-[17px] shrink-0" />
                {sleepTimerTick?.pillLabel && (
                  <span className="text-xs font-semibold tabular-nums whitespace-nowrap">
                    {sleepTimerTick.pillLabel}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handlePopoutMiniWindow()}
              aria-label="Detașează Mini Player în fereastră separată"
              title="Detașează Mini Player (fereastră separată)"
              style={{ touchAction: 'manipulation' }}
              className="w-10 h-10 rounded-full bg-white/[0.1] hover:bg-white/[0.18] active:scale-95 text-white/90 hover:text-[#E2BE74] flex items-center justify-center transition cursor-pointer"
            >
              <PictureInPicture2 className="w-[18px] h-[18px]" />
            </button>
            {isControlCenterSupported && (activeVod || activeLiveTv || activeRadio || activeMusic) && (
              <button
                type="button"
                data-control-center-toggle="true"
                data-control-center-state={
                  isControlCenterActive ? 'on' : isControlCenterAutoEnabled ? 'auto' : 'off'
                }
                aria-pressed={isControlCenterActive}
                aria-label={
                  isControlCenterActive
                    ? 'Panou Control Apple activ (apasă pentru oprire)'
                    : isControlCenterAutoEnabled
                      ? 'Panou Control Apple Auto (apasă pentru activare)'
                      : 'Panou Control Apple oprit (apasă pentru pornire)'
                }
                title={
                  isControlCenterActive
                    ? 'Panou Control Apple: ON'
                    : isControlCenterAutoEnabled
                      ? 'Panou Control Apple: AUTO'
                      : 'Panou Control Apple: OFF'
                }
                onClick={() => {
                  triggerSoftHaptic(10);
                  toggleControlCenter();
                }}
                style={{ touchAction: 'manipulation' }}
                className={`relative w-10 h-10 rounded-full flex items-center justify-center border transition active:scale-95 cursor-pointer ${
                  isControlCenterActive
                    ? 'bg-[#E2BE74]/20 border-[#E2BE74]/50 text-[#E2BE74]'
                    : isControlCenterAutoEnabled
                      ? 'bg-white/[0.1] hover:bg-white/[0.18] border-[#E2BE74]/30 text-[#E2BE74]'
                      : 'bg-white/[0.08] hover:bg-white/[0.15] border-white/[0.1] text-white/45'
                }`}
              >
                <Airplay className="w-[17px] h-[17px]" />
                {isControlCenterActive && (
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.95)] absolute top-1.5 right-1.5"
                  />
                )}
              </button>
            )}
          </div>
        </div>

        {activeVod ? (
          <div className="relative space-y-6">
            <div className="w-full flex items-start gap-4 sm:gap-5 min-w-0">
              <button
                type="button"
                data-remote-open-full-player="vod"
                onClick={() => {
                  triggerSoftHaptic(8);
                  setIsFullPlayerOpen(true);
                }}
                aria-label={`Deschide playerul mare pentru ${activeVod.name}`}
                style={{ touchAction: 'manipulation' }}
                className="group relative shrink-0 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E2BE74] cursor-pointer"
              >
                {activeVod.poster ? (
                  <img
                    src={activeVod.poster}
                    alt={activeVod.name}
                    className="w-[106px] h-[158px] sm:w-[122px] sm:h-[182px] xl:w-[106px] xl:h-[158px] rounded-2xl object-cover shrink-0 border border-white/20 shadow-2xl bg-zinc-900 group-hover:scale-[1.03] active:scale-[0.98] transition-transform"
                  />
                ) : (
                  <div className="w-[106px] h-[158px] sm:w-[122px] sm:h-[182px] xl:w-[106px] xl:h-[158px] rounded-2xl bg-[#1A1C24] border border-white/10 shrink-0 flex items-center justify-center text-[#E2BE74] group-hover:scale-[1.03] transition-transform">
                    <Film className="w-10 h-10" />
                  </div>
                )}
              </button>

              <div className="min-w-0 flex-1 space-y-2">
                <button
                  type="button"
                  onClick={openActiveVodDetail}
                  aria-label={`Vezi detalii pentru ${activeVod.name}`}
                  style={{ touchAction: 'manipulation' }}
                  className="group w-full min-w-0 space-y-1.5 text-left rounded-2xl -m-1.5 p-1.5 hover:bg-white/[0.04] active:scale-[0.99] transition cursor-pointer"
                >
                  <h1 className="text-[24px] sm:text-[28px] xl:text-[24px] leading-tight font-bold text-white line-clamp-2 group-hover:text-[#E2BE74] transition-colors">
                    {activeVod.name}
                  </h1>

                  <p
                    data-remote-vod-episode="true"
                    className="text-base sm:text-[17px] xl:text-[15px] font-semibold text-white/85 tabular-nums leading-snug break-words"
                  >
                    {activeVod.type === 'series' && activeVod.season && activeVod.episode
                      ? formatRemoteVodEpisodeLabel(
                          activeVod.season,
                          activeVod.episode,
                          activeVod.releasedCount,
                          activeVod.totalCount
                        )
                      : activeVod.year || 'Film'}
                  </p>

                  <div className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#E2BE74] pt-0.5">
                    <span>Detalii & {activeVod.type === 'series' ? 'Episoade' : 'Info'}</span>
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </button>

                {/* Feature #4: 1-Tap Interactive Audio & Subtitle Badges */}
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  <button
                    type="button"
                    data-remote-badge-audio="true"
                    onClick={() => {
                      triggerSoftHaptic(8);
                      setOpenSheet('audio');
                    }}
                    style={{ touchAction: 'manipulation' }}
                    className="min-h-[30px] max-w-full px-2.5 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 border border-white/[0.1] text-xs font-medium text-white/85 inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <AudioLines className="w-3.5 h-3.5 text-[#E2BE74] shrink-0" />
                    <span className="truncate max-w-[140px]">
                      {activeVod.activeAudioLabel || 'Audio'}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-remote-badge-sub="true"
                    onClick={() => {
                      triggerSoftHaptic(8);
                      setOpenSheet('subtitles');
                    }}
                    style={{ touchAction: 'manipulation' }}
                    className={`min-h-[30px] max-w-full px-2.5 py-1 rounded-full active:scale-95 border text-xs font-medium inline-flex items-center gap-1 transition cursor-pointer ${
                      activeVod.activeSubLabel
                        ? 'bg-[#E2BE74]/14 hover:bg-[#E2BE74]/22 border-[#E2BE74]/30 text-[#E2BE74]'
                        : 'bg-white/[0.07] hover:bg-white/[0.14] border-white/[0.1] text-white/75'
                    }`}
                  >
                    <Subtitles className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate max-w-[130px]">
                      {activeVod.activeSubLabel
                        ? activeVod.activeSubLabel.replace(/\s*\(MKV\)/i, '')
                        : 'Sub: Oprit'}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive Live Timeline Scrubber — Bold & Touch-Friendly */}
            <div className="space-y-2.5 pt-1">
              <div className="py-2">
                <input
                  type="range"
                  aria-label="Poziție redare"
                  min={0}
                  max={Math.max(1, activeVod.duration || 1)}
                  value={Math.min(Math.max(0, shownVodSec), Math.max(1, activeVod.duration || 1))}
                  onChange={(e) => setScrubSec(Number(e.target.value))}
                  onPointerUp={() => {
                    if (scrubSec !== null) {
                      const target = scrubSec;
                      setScrubSec(null);
                      setLiveTickSec(target);
                      void sendCmd('seek_to', { seconds: target });
                    }
                  }}
                  onKeyUp={() => {
                    if (scrubSec !== null) {
                      const target = scrubSec;
                      setScrubSec(null);
                      void sendCmd('seek_to', { seconds: target });
                    }
                  }}
                  className="filmio-remote-scrubber w-full cursor-pointer"
                  style={{
                    background: `linear-gradient(to right, #E2BE74 0%, #E2BE74 ${shownVodPct}%, rgba(255,255,255,0.16) ${shownVodPct}%, rgba(255,255,255,0.16) 100%)`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[15px] sm:text-base xl:text-sm font-semibold text-white/80 tabular-nums">
                <span>{formatRemoteTime(shownVodSec)}</span>
                <span>
                  {activeVod.duration > 0
                    ? `-${formatRemoteTime(Math.max(0, activeVod.duration - shownVodSec))}`
                    : 'Live'}
                </span>
              </div>
            </div>

            {/* Skip Intro Pill (crisp white secondary CTA so central Gold Play/Pause stays the sole hero accent) */}
            {activeVod.hasSkipIntro && (
              <button
                type="button"
                onClick={() => void sendCmd('skip_intro', undefined, 'Sărit peste intro')}
                className="w-full min-h-[44px] rounded-2xl bg-white text-black hover:bg-white/90 font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>{activeVod.skipIntroLabel || 'Sari peste intro'}</span>
              </button>
            )}
          </div>
        ) : activeLiveTv ? (
          <div className="relative space-y-4" data-remote-now-playing-tv="true">
            <button
              type="button"
              data-remote-open-full-player="live_tv"
              onClick={() => {
                triggerSoftHaptic(8);
                setIsFullPlayerOpen(true);
              }}
              aria-label={`Deschide playerul mare pentru ${activeLiveTv.name}`}
              style={{ touchAction: 'manipulation' }}
              className="group relative w-full text-left flex items-center gap-3.5 min-w-0 rounded-2xl -m-2 p-2 hover:bg-white/[0.04] active:scale-[0.99] transition cursor-pointer"
            >
              <RemoteTvLogo
                name={activeLiveTv.name}
                logo={activeLiveTv.logo}
                epgIcon={
                  resolveChannelEpg({
                    id: activeLiveTv.id,
                    name: activeLiveTv.name,
                    url: activeLiveTv.url || '',
                    logo: activeLiveTv.logo || '',
                    group: activeLiveTv.group || '',
                    countryCode: activeLiveTv.countryCode || 'RU',
                    tvgId: activeLiveTv.tvgId,
                    resolution: '',
                    resolutionHeight: 0,
                  })?.icon
                }
                imgClassName="w-16 h-16 rounded-2xl object-contain bg-white/10 p-2 shrink-0 border border-white/10 group-hover:scale-[1.03] transition-transform"
                fallbackClassName="w-16 h-16 rounded-2xl bg-[#1A1C24] border border-white/10 shrink-0 flex items-center justify-center text-[#E2BE74]"
                iconClassName="w-7 h-7"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <h1 className="text-[19px] font-semibold text-white group-hover:text-[#E2BE74] transition-colors truncate">
                  {activeLiveTv.name}
                </h1>
                {activeLiveTvEpg?.title && (
                  <p data-remote-tv-epg-title="true" className="text-sm font-medium text-white/85 truncate">
                    {activeLiveTvEpg.title}
                  </p>
                )}
                {activeLiveTvEpg?.nextTitle && (
                  <p className="text-xs text-white/50 truncate">
                    Urmează{activeLiveTvEpg.nextStart ? ` (${formatEpgTime(activeLiveTvEpg.nextStart)})` : ''}: {activeLiveTvEpg.nextTitle}
                  </p>
                )}
              </div>
            </button>
            {activeLiveTvEpg?.hasWindow && (
              <div data-remote-tv-epg-progress="true" className="space-y-1.5 pt-0.5">
                <div className="h-2 w-full rounded-full bg-white/[0.14] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#E2BE74] transition-[width] duration-500"
                    style={{ width: `${activeLiveTvEpg.progressPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs font-semibold text-white/70 tabular-nums">
                  <span>{formatEpgTime(activeLiveTvEpg.start)}</span>
                  <span className="text-white/50">-{activeLiveTvEpg.remainingMin} min</span>
                  <span>{formatEpgTime(activeLiveTvEpg.stop)}</span>
                </div>
              </div>
            )}
            {prevLiveTvChannel && (
              <button
                type="button"
                data-remote-tv-recall="true"
                onClick={handleRecallPrevLiveTv}
                style={{ touchAction: 'manipulation' }}
                className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-[0.99] border border-white/[0.09] text-xs font-semibold text-white/90 inline-flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#E2BE74] shrink-0" />
                <span className="truncate">Ultimul canal: {prevLiveTvChannel.name}</span>
              </button>
            )}
          </div>
        ) : activeRadio && activeRadioInfo ? (
          <button
            type="button"
            data-remote-now-playing-radio="true"
            data-remote-open-full-player="radio"
            onClick={() => {
              triggerSoftHaptic(8);
              setIsFullPlayerOpen(true);
            }}
            aria-label={`Deschide playerul mare pentru ${activeRadioInfo.title}`}
            style={{ touchAction: 'manipulation' }}
            className="group relative w-full text-left flex items-start gap-4 sm:gap-5 min-w-0 rounded-2xl -m-2 p-2 hover:bg-white/[0.04] active:scale-[0.99] transition cursor-pointer"
          >
            <div className="relative shrink-0">
              {activeRadioInfo.coverUrl ? (
                <img
                  src={activeRadioInfo.coverUrl}
                  alt={activeRadioInfo.title}
                  data-remote-radio-cover="true"
                  className="w-[112px] h-[112px] sm:w-[132px] sm:h-[132px] xl:w-[116px] xl:h-[116px] rounded-2xl object-cover bg-zinc-900 border border-white/20 shadow-2xl group-hover:scale-[1.03] transition-transform"
                />
              ) : (
                <div className="w-[112px] h-[112px] sm:w-[132px] sm:h-[132px] xl:w-[116px] xl:h-[116px] rounded-2xl bg-[#1A1C24] border border-white/10 flex items-center justify-center text-[#E2BE74] group-hover:scale-[1.03] transition-transform">
                  <Radio className="w-10 h-10" />
                </div>
              )}
              {activeRadioInfo.stationLogoUrl && (
                <img
                  src={activeRadioInfo.stationLogoUrl}
                  alt={activeRadioInfo.stationName}
                  className="w-7 h-7 rounded-lg object-cover bg-black/80 border border-white/25 shadow-lg absolute -bottom-1.5 -right-1.5"
                />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <h1 className="text-[21px] sm:text-[24px] xl:text-[21px] leading-tight font-bold text-white group-hover:text-[#E2BE74] transition-colors line-clamp-2">
                {activeRadioInfo.title}
              </h1>
              <div className="flex items-center gap-2 min-w-0">
                {activeRadioInfo.artistAvatarUrl &&
                  activeRadioInfo.artistAvatarUrl !== activeRadioInfo.coverUrl && (
                    <img
                      src={activeRadioInfo.artistAvatarUrl}
                      alt={activeRadioInfo.artist}
                      data-remote-radio-artist-avatar="true"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="w-6 h-6 rounded-full object-cover shrink-0 ring-1 ring-[#E2BE74]/50 bg-zinc-900"
                    />
                  )}
                <p className="text-base sm:text-[17px] xl:text-[15px] font-semibold text-white/85 truncate">
                  {activeRadioInfo.artist}
                </p>
              </div>
              {(activeRadioInfo.album || (activeRadioInfo.hasSongInfo && activeRadio.country)) && (
                <p className="text-xs sm:text-sm text-white/55 truncate">
                  {[activeRadioInfo.album, activeRadio.country].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          </button>
        ) : activeMusic ? (
          <div className="relative space-y-5" data-remote-now-playing-music="true">
            <button
              type="button"
              data-remote-open-full-player="music"
              onClick={() => {
                triggerSoftHaptic(8);
                setIsFullPlayerOpen(true);
              }}
              aria-label={`Deschide playerul mare pentru ${activeMusic.title}`}
              style={{ touchAction: 'manipulation' }}
              className="group w-full text-left flex items-start gap-4 sm:gap-5 min-w-0 rounded-2xl -m-2 p-2 hover:bg-white/[0.04] active:scale-[0.99] transition cursor-pointer"
            >
              {activeMusic.artwork ? (
                <img
                  src={activeMusic.artwork}
                  alt={activeMusic.title}
                  data-remote-music-cover="true"
                  className="w-[112px] h-[112px] sm:w-[132px] sm:h-[132px] xl:w-[116px] xl:h-[116px] rounded-2xl object-cover shrink-0 bg-zinc-900 border border-white/20 shadow-2xl group-hover:scale-[1.03] transition-transform"
                />
              ) : (
                <div className="w-[112px] h-[112px] sm:w-[132px] sm:h-[132px] xl:w-[116px] xl:h-[116px] rounded-2xl bg-[#1A1C24] border border-white/10 shrink-0 flex items-center justify-center text-[#E2BE74] group-hover:scale-[1.03] transition-transform">
                  <AudioLines className="w-10 h-10" />
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-2">
                <h1 className="text-[21px] sm:text-[24px] xl:text-[21px] leading-tight font-bold text-white group-hover:text-[#E2BE74] transition-colors line-clamp-2">
                  {activeMusic.title}
                </h1>
                <p className="text-base sm:text-[17px] xl:text-[15px] font-semibold text-white/80 truncate">
                  {activeMusic.artist}
                </p>
                {activeMusic.album && (
                  <p className="text-xs sm:text-sm text-white/55 truncate">
                    {activeMusic.album}
                  </p>
                )}
              </div>
            </button>
            {musicDuration > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="h-2 w-full rounded-full bg-white/[0.14] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#E2BE74] transition-[width] duration-300"
                    style={{ width: `${shownMusicPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs sm:text-sm font-semibold text-white/75 tabular-nums">
                  <span>{formatRemoteTime(liveMusicSec)}</span>
                  <span>-{formatRemoteTime(Math.max(0, musicDuration - liveMusicSec))}</span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3 py-1">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[#1A1C24] border border-white/10 flex items-center justify-center text-[#E2BE74] shrink-0">
                <DeviceGlyph kind={targetDevice?.deviceType || 'tv'} className="w-6 h-6" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="text-base font-semibold text-white truncate">
                  {targetDevice
                    ? `${targetDevice.deviceName} · Pregătit`
                    : `Niciun dispozitiv activ`}
                </h1>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('continue')}
                className="min-h-[44px] rounded-2xl bg-[#1A1C24] hover:bg-white/10 text-white text-xs font-medium flex items-center justify-center gap-1.5 border border-white/[0.07] cursor-pointer"
              >
                <Clock className="w-4 h-4 text-[#E2BE74]" />
                <span>Continuă</span>
              </button>
              <button
                type="button"
                onClick={focusHeaderSearch}
                className="min-h-[44px] rounded-2xl bg-[#1A1C24] hover:bg-white/10 text-white text-xs font-medium flex items-center justify-center gap-1.5 border border-white/[0.07] cursor-pointer"
              >
                <Search className="w-4 h-4 text-[#E2BE74]" />
                <span>Caută</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeMusic) setLiveSubTab('music');
                  else if (activeRadio) setLiveSubTab('radio');
                  setActiveTab('live');
                }}
                className="min-h-[44px] rounded-2xl bg-[#1A1C24] hover:bg-white/10 text-white text-xs font-medium flex items-center justify-center gap-1.5 border border-white/[0.07] cursor-pointer"
              >
                <Tv className="w-4 h-4 text-[#E2BE74]" />
                <span>TV &amp; Muzică</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Primary Transport Deck — One prominent gold/white Play button (Apple Color Budget) */}
      <section className="rounded-[26px] bg-[#121318] border border-white/[0.08] p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label={
              activeLiveTv
                ? 'Canal anterior'
                : activeRadio
                  ? 'Post anterior'
                  : activeMusic
                    ? 'Piesa anterioară'
                    : 'Episod anterior'
            }
            onClick={() => {
              if (activeRadio) {
                handleStepRadioStation(-1);
                return;
              }
              if (hardwareOnlyZoneId) {
                void sendAudioZoneTransport(hardwareOnlyZoneId, 'seek', 0).catch(() => {});
                return;
              }
              if (activeLiveTv) {
                void sendCmd('tv_channel_step', { delta: -1 });
              } else if (activeMusic) {
                void sendCmd('music_transport', { action: 'prev' }, 'Piesa anterioară');
              } else {
                void sendCmd('prev_episode');
              }
            }}
            className="w-12 h-12 rounded-full bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white/85 flex items-center justify-center border border-white/[0.07] transition cursor-pointer"
          >
            <SkipBack className="w-5 h-5" />
          </button>

          <button
            type="button"
            aria-label="Înapoi 15 secunde"
            onClick={() => void sendCmd('seek_by', { deltaSec: -15 }, '-15s')}
            className="w-[52px] h-[52px] min-w-[52px] min-h-[52px] rounded-full bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white flex flex-col items-center justify-center border border-white/[0.07] transition cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span className="text-[10px] font-semibold tabular-nums text-white/75 -mt-0.5">15</span>
          </button>

          <button
            type="button"
            aria-label={isPlayingAnything ? 'Pauză' : 'Redă'}
            onClick={() => {
              if (hardwareOnlyZoneId) {
                if (zoneRadioState) {
                  void handleToggleZoneRadioPlayback();
                } else {
                  void sendAudioZoneTransport(
                    hardwareOnlyZoneId,
                    isPlayingAnything ? 'pause' : 'play'
                  ).catch(() => {});
                }
                return;
              }
              if (
                !isPlayingAnything &&
                radioOutputZoneId !== LOCAL_AUDIO_ZONE_ID &&
                (activeRadio || activeMusic)
              ) {
                handleSelectAudioZone(radioOutputZoneId);
                return;
              }
              void sendCmd('play_pause');
            }}
            className="w-16 h-16 rounded-full bg-[#E2BE74] hover:bg-[#ecd091] active:scale-95 text-black flex items-center justify-center shadow-[0_10px_28px_rgba(226,190,116,0.32)] transition cursor-pointer"
          >
            {isPlayingAnything ? (
              <Pause className="w-7 h-7 fill-current" />
            ) : (
              <Play className="w-7 h-7 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            aria-label="Înainte 15 secunde"
            onClick={() => void sendCmd('seek_by', { deltaSec: 15 }, '+15s')}
            className="w-[52px] h-[52px] min-w-[52px] min-h-[52px] rounded-full bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white flex flex-col items-center justify-center border border-white/[0.07] transition cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
            <span className="text-[10px] font-semibold tabular-nums text-white/75 -mt-0.5">15</span>
          </button>

          <button
            type="button"
            aria-label={
              activeLiveTv
                ? 'Canal următor'
                : activeRadio
                  ? 'Post următor'
                  : activeMusic
                    ? 'Piesa următoare'
                    : 'Episod următor'
            }
            onClick={() => {
              if (activeRadio) {
                handleStepRadioStation(1);
                return;
              }
              if (hardwareOnlyZoneId) {
                showToast('Schimbă piesa din Filmio Hi-Fi');
                return;
              }
              if (activeLiveTv) {
                void sendCmd('tv_channel_step', { delta: 1 });
              } else if (activeMusic) {
                void sendCmd('music_transport', { action: 'next' }, 'Piesa următoare');
              } else {
                void sendCmd('next_episode');
              }
            }}
            className="w-12 h-12 rounded-full bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white/85 flex items-center justify-center border border-white/[0.07] transition cursor-pointer"
          >
            <SkipForward className="w-5 h-5" />
          </button>
        </div>

        {/* Media Controls Grid — Episoade, Subtitrări, Audio, Sursă immediately visible with zero hidden scroll */}
        {(activeVod || activeLiveTv || activeRadio || activeMusic) && (
          <div className="grid grid-cols-2 gap-2">
            {activeVod?.type === 'series' && (
              <button
                type="button"
                onClick={() => {
                  setEpisodesSheetSeason(activeVod.season || 1);
                  setOpenSheet('episodes');
                }}
                className="min-h-[44px] px-3 rounded-2xl bg-[#1A1C24] hover:bg-white/12 text-white text-xs font-medium inline-flex items-center justify-center gap-2 border border-white/[0.08] cursor-pointer min-w-0"
              >
                <Layers className="w-4 h-4 text-[#E2BE74] shrink-0" />
                <span className="truncate">
                  Episoade{activeVod.season && activeVod.episode ? ` · S${activeVod.season}:E${activeVod.episode}` : ''}
                </span>
              </button>
            )}

            {activeVod && (
              <>
                <button
                  type="button"
                  onClick={() => setOpenSheet('subtitles')}
                  className="min-h-[44px] px-3 rounded-2xl bg-[#1A1C24] hover:bg-white/12 text-white text-xs font-medium inline-flex items-center justify-center gap-2 border border-white/[0.08] cursor-pointer min-w-0"
                >
                  <Subtitles className="w-4 h-4 text-[#E2BE74] shrink-0" />
                  <span className="truncate">
                    {activeVod.activeSubLabel ? activeVod.activeSubLabel.replace(/\s*\(MKV\)/i, '') : 'Subtitrări'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setOpenSheet('audio')}
                  className="min-h-[44px] px-3 rounded-2xl bg-[#1A1C24] hover:bg-white/12 text-white text-xs font-medium inline-flex items-center justify-center gap-2 border border-white/[0.08] cursor-pointer min-w-0"
                >
                  <AudioLines className="w-4 h-4 text-[#E2BE74] shrink-0" />
                  <span className="truncate">Audio</span>
                </button>

                <button
                  type="button"
                  onClick={() => setOpenSheet('sources')}
                  className="min-h-[44px] px-3 rounded-2xl bg-[#1A1C24] hover:bg-white/12 text-white text-xs font-medium inline-flex items-center justify-center gap-2 border border-white/[0.08] cursor-pointer min-w-0"
                >
                  <Server className="w-4 h-4 text-[#E2BE74] shrink-0" />
                  <span className="truncate">Sursă & Calitate</span>
                </button>

                <button
                  type="button"
                  data-remote-what-did-they-say="true"
                  onClick={() =>
                    void sendCmd(
                      'what_did_they_say',
                      { seconds: 10, durationSec: 15 },
                      '„Ce a zis?” · -10s + Sub 15s'
                    )
                  }
                  style={{ touchAction: 'manipulation' }}
                  className="min-h-[44px] px-3 rounded-2xl bg-[#E2BE74]/14 hover:bg-[#E2BE74]/22 active:scale-95 text-[#E2BE74] text-xs font-semibold inline-flex items-center justify-center gap-2 border border-[#E2BE74]/30 transition cursor-pointer min-w-0"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span className="truncate">Ce a zis? · -10s</span>
                </button>

                <button
                  type="button"
                  onClick={() => void sendCmd('cycle_fit', undefined, 'Aspect ecran schimbat')}
                  className="min-h-[44px] px-3 rounded-2xl bg-[#1A1C24] hover:bg-white/12 text-white text-xs font-medium inline-flex items-center justify-center gap-2 border border-white/[0.08] cursor-pointer min-w-0"
                >
                  <Maximize2 className="w-4 h-4 text-white/75 shrink-0" />
                  <span className="truncate">Aspect ecran</span>
                </button>
              </>
            )}

            {handoffTvDevice && (
              <button
                type="button"
                data-remote-handoff-tv="true"
                onClick={() => void handleHandoffToTv()}
                style={{ touchAction: 'manipulation' }}
                className="col-span-2 min-h-[44px] px-3 rounded-2xl bg-[#E2BE74] hover:bg-[#ecd091] active:scale-[0.99] text-black text-xs font-bold inline-flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(226,190,116,0.28)] transition cursor-pointer min-w-0"
              >
                <Tv className="w-4 h-4 shrink-0" />
                <span className="truncate">Continuă pe {handoffTvDevice.deviceName}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (hardwareOnlyZoneId) {
                  if (zoneRadioState) {
                    void handleStopZoneRadio();
                  } else {
                    void sendAudioZoneTransport(hardwareOnlyZoneId, 'stop').catch(() => {});
                  }
                  return;
                }
                void sendCmd(activeRadio ? 'stop_radio' : 'close_player', undefined, 'Redare oprită');
              }}
              className={`min-h-[44px] px-3 rounded-2xl bg-red-500/12 hover:bg-red-500/20 text-red-300 text-xs font-medium inline-flex items-center justify-center gap-2 border border-red-400/20 cursor-pointer min-w-0 ${
                !activeVod || activeVod.type === 'series' ? 'col-span-2' : ''
              }`}
            >
              <Power className="w-4 h-4 shrink-0" />
              <span className="truncate">Oprește redarea</span>
            </button>
          </div>
        )}
      </section>

      {/* Always-Visible Volume & Quick Navigation Row directly under Content + Playback controls */}
      <section
        data-remote-volume-strip="true"
        className="rounded-[22px] bg-[#121318] border border-white/[0.08] p-2.5"
      >
        <div className="grid grid-cols-5 gap-1.5">
          <button
            type="button"
            aria-label="Înapoi"
            onClick={() => void sendCmd('dpad', { key: 'back' })}
            style={{ touchAction: 'manipulation' }}
            className="min-h-[44px] rounded-xl bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white/90 flex items-center justify-center border border-white/[0.07] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Acasă TV"
            onClick={() => void sendCmd('dpad', { key: 'home' }, 'Acasă pe TV')}
            style={{ touchAction: 'manipulation' }}
            className="min-h-[44px] rounded-xl bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white/90 flex items-center justify-center border border-white/[0.07] cursor-pointer"
          >
            <Home className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label={cardVolumeTargetZone ? `Volum minus (${cardVolumeTargetZone.name})` : 'Volum minus'}
            title={cardVolumeTargetZone ? `${cardVolumeTargetZone.name} (${cardVolumeTargetZone.volume}%)` : 'Volum minus'}
            onClick={() => handleCardVolumeStep(-4)}
            style={{ touchAction: 'manipulation' }}
            className="min-h-[44px] rounded-xl bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white/90 flex items-center justify-center border border-white/[0.07] cursor-pointer"
          >
            <Volume1 className="w-4 h-4" />
          </button>
          <button
            type="button"
            data-remote-volume-mute="true"
            aria-label={cardVolumeTargetZone ? `Mut (${cardVolumeTargetZone.name} · ${cardVolumeTargetZone.volume}%)` : 'Mut'}
            title={cardVolumeTargetZone ? `${cardVolumeTargetZone.name} (${cardVolumeTargetZone.muted ? 'Mut' : `${cardVolumeTargetZone.volume}%`})` : 'Mut'}
            onClick={handleCardVolumeMuteToggle}
            style={{ touchAction: 'manipulation' }}
            className={`min-h-[44px] px-1 rounded-xl active:scale-95 flex items-center justify-center gap-1 border cursor-pointer ${
              isCardVolumeMuted
                ? 'bg-red-500/20 text-red-300 border-red-400/30'
                : 'bg-[#1A1C24] hover:bg-white/12 text-white/90 border-white/[0.07]'
            }`}
          >
            <VolumeX className="w-3.5 h-3.5 shrink-0" />
            {cardVolumeTargetZone && (
              <span
                data-remote-hardware-vol-pct="true"
                className="text-[11px] font-semibold tabular-nums leading-none"
              >
                {isCardVolumeMuted ? 'Mut' : `${cardVolumeTargetZone.volume}%`}
              </span>
            )}
          </button>
          <button
            type="button"
            aria-label={cardVolumeTargetZone ? `Volum plus (${cardVolumeTargetZone.name})` : 'Volum plus'}
            title={cardVolumeTargetZone ? `${cardVolumeTargetZone.name} (${cardVolumeTargetZone.volume}%)` : 'Volum plus'}
            onClick={() => handleCardVolumeStep(4)}
            style={{ touchAction: 'manipulation' }}
            className="min-h-[44px] rounded-xl bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white/90 flex items-center justify-center border border-white/[0.07] cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Contextual Quick List directly below Volume strip: Favorite TV Channels when on TV, Favorite Radio when on Radio, Recente otherwise */}
      {activeLiveTv && tvFavorites.length > 0 ? (
        <section data-remote-deck-tv-favorites="true" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 className="text-sm font-semibold text-white inline-flex items-center gap-1.5">
              <Tv className="w-4 h-4 text-[#E2BE74]" />
              <span>Canale favorite</span>
              <span className="text-xs font-medium text-white/45 tabular-nums">({tvFavorites.length})</span>
            </h3>
            <button
              type="button"
              onClick={() => {
                setLiveSubTab('tv');
                setTvRegion('FAV');
                setActiveTab('live');
              }}
              className="text-xs font-semibold text-[#E2BE74] hover:opacity-80 cursor-pointer px-1 py-0.5"
            >
              Vezi toate
            </button>
          </div>
          <div className="max-h-[340px] overflow-y-auto remote-no-scrollbar space-y-1.5 pr-0.5">
            {tvFavorites.map((ch) => {
              const isCurrentCh =
                activeLiveTv.id === ch.id ||
                activeLiveTv.name.trim().toLowerCase() === ch.name.trim().toLowerCase();
              const chEpg = resolveChannelEpg(ch);
              const chEpgPct = chEpg?.now ? getEpgProgressPercent(chEpg.now) : 0;
              return (
                <button
                  key={`deck_tv_fav_${ch.id}`}
                  type="button"
                  onClick={() => void sendCmd('play_tv_channel', { channel: ch }, `TV Live: ${ch.name}`)}
                  style={{ touchAction: 'manipulation' }}
                  className={`w-full min-h-[58px] text-left rounded-2xl border p-2.5 flex items-center gap-3 active:scale-[0.99] transition cursor-pointer min-w-0 ${
                    isCurrentCh
                      ? 'bg-[#E2BE74]/14 border-[#E2BE74]/45'
                      : 'bg-[#121318] hover:bg-[#191B23] border-white/[0.08]'
                  }`}
                >
                  <RemoteTvLogo
                    name={ch.name}
                    logo={ch.logo}
                    epgIcon={chEpg?.icon}
                    imgClassName="w-10 h-10 rounded-xl object-contain bg-white/10 p-1.5 shrink-0 border border-white/10"
                    fallbackClassName="w-10 h-10 rounded-xl bg-[#1A1C24] shrink-0 flex items-center justify-center text-[#E2BE74] border border-white/[0.06]"
                    iconClassName="w-4 h-4"
                  />
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-sm font-semibold truncate ${
                        isCurrentCh ? 'text-[#E2BE74]' : 'text-white'
                      }`}
                    >
                      {ch.name}
                    </div>
                    {chEpg?.now?.title && (
                      <div className="text-xs text-white/60 truncate mt-0.5">
                        {chEpg.now.title}
                      </div>
                    )}
                    {chEpg?.now && chEpg.now.stop > chEpg.now.start && (
                      <div data-remote-tv-fav-progress="true" className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#E2BE74]"
                            style={{ width: `${Math.max(2, chEpgPct)}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-medium text-white/45 tabular-nums shrink-0">
                          {formatEpgTime(chEpg.now.start)}–{formatEpgTime(chEpg.now.stop)}
                        </span>
                      </div>
                    )}
                  </div>
                  {isCurrentCh && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 shrink-0">
                      Live
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      ) : activeRadio && radioFavorites.length > 0 ? (
        <section data-remote-deck-radio-favorites="true" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 className="text-sm font-semibold text-white inline-flex items-center gap-1.5">
              <Radio className="w-4 h-4 text-[#E2BE74]" />
              <span>Radio favorite</span>
              <span className="text-xs font-medium text-white/45 tabular-nums">({radioFavorites.length})</span>
            </h3>
            <button
              type="button"
              onClick={() => {
                setLiveSubTab('radio');
                setRadioRegion('FAV');
                setActiveTab('live');
              }}
              className="text-xs font-semibold text-[#E2BE74] hover:opacity-80 cursor-pointer px-1 py-0.5"
            >
              Vezi toate
            </button>
          </div>
          <div className="max-h-[340px] overflow-y-auto remote-no-scrollbar space-y-1.5 pr-0.5">
            {radioFavorites.map((st) => {
              const isCurrentSt = isSameRadioStation(st, {
                stationuuid: activeRadio.stationuuid,
                name: activeRadio.name,
                url_resolved: activeRadio.streamUrl || '',
                url: activeRadio.streamUrl || '',
              });
              const liveNp = radioNowPlayingMap[st.stationuuid];
              return (
                <button
                  key={`deck_radio_fav_${st.stationuuid}`}
                  type="button"
                  onClick={() =>
                    void handlePlayRadioStation(st, hardwareOnlyZoneId || LOCAL_AUDIO_ZONE_ID)
                  }
                  style={{ touchAction: 'manipulation' }}
                  className={`w-full min-h-[54px] text-left rounded-2xl border p-2 flex items-center gap-3 active:scale-[0.99] transition cursor-pointer min-w-0 ${
                    isCurrentSt
                      ? 'bg-[#E2BE74]/14 border-[#E2BE74]/45'
                      : 'bg-[#121318] hover:bg-[#191B23] border-white/[0.08]'
                  }`}
                >
                  {st.favicon ? (
                    <img
                      src={st.favicon}
                      alt={st.name}
                      loading="lazy"
                      className="w-10 h-10 rounded-xl object-cover bg-zinc-900 shrink-0 border border-white/10"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-[#1A1C24] shrink-0 flex items-center justify-center text-[#E2BE74]">
                      <Radio className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-sm font-semibold truncate ${
                        isCurrentSt ? 'text-[#E2BE74]' : 'text-white'
                      }`}
                    >
                      {st.name}
                    </div>
                    <div className="text-xs text-white/55 truncate mt-0.5">
                      {liveNp || st.country || 'Radio Live'}
                    </div>
                  </div>
                  {isCurrentSt && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 shrink-0">
                      Live
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      ) : continueItems.length > 0 ? (
        <section data-remote-deck-recent="true" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 className="text-sm font-semibold text-white inline-flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#E2BE74]" />
              <span>Recente</span>
            </h3>
            {!isWideLayout && continueItems.length > 4 && (
              <button
                type="button"
                onClick={() => {
                  setContinueCategory('all');
                  setActiveTab('continue');
                }}
                className="text-xs font-semibold text-[#E2BE74] hover:opacity-80 cursor-pointer px-1 py-0.5"
              >
                Vezi toate
              </button>
            )}
          </div>
          <div data-remote-deck-recent-grid="true" className="grid grid-cols-2 gap-2">
            {continueItems.slice(0, 4).map((item) => renderCompactCard(item))}
          </div>
        </section>
      ) : null}

      {/* Collapsible TV Touchpad / D-Pad & Keyboard (Hidden by default, expands on tap) */}
      <section
        data-remote-navpad-section="true"
        className="rounded-[22px] bg-[#121318] border border-white/[0.08] overflow-hidden"
      >
        <button
          type="button"
          data-remote-navpad-toggle="true"
          aria-expanded={isNavPadOpen}
          onClick={() => {
            triggerSoftHaptic(8);
            setIsNavPadOpen((prev) => !prev);
          }}
          style={{ touchAction: 'manipulation' }}
          className="w-full min-h-[46px] px-4 py-2.5 flex items-center justify-between gap-2 text-left text-xs font-semibold text-white/80 hover:text-white hover:bg-white/[0.04] transition cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Keyboard className="w-4 h-4 text-[#E2BE74] shrink-0" />
            <span className="truncate">Touchpad &amp; Tastatură TV</span>
          </span>
          {isNavPadOpen ? (
            <ChevronUp className="w-4 h-4 text-white/55 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-white/55 shrink-0" />
          )}
        </button>

        {isNavPadOpen && (
          <div data-remote-navpad-body="true" className="px-3 pb-3 pt-1 space-y-2.5 border-t border-white/[0.06]">
            <div className="flex items-center justify-between gap-2 pt-1.5">
              <div className="inline-flex rounded-full bg-[#1A1C24] p-0.5 border border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => setNavPadMode('touchpad')}
                  className={`min-h-[32px] px-3 rounded-full text-xs font-semibold transition cursor-pointer ${
                    navPadMode === 'touchpad'
                      ? 'bg-white text-black'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  Touchpad
                </button>
                <button
                  type="button"
                  onClick={() => setNavPadMode('dpad')}
                  className={`min-h-[32px] px-3 rounded-full text-xs font-semibold transition cursor-pointer ${
                    navPadMode === 'dpad'
                      ? 'bg-white text-black'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  Săgeți
                </button>
              </div>

              <button
                type="button"
                onClick={() => setOpenSheet('keyboard')}
                className="min-h-[36px] px-3 rounded-full bg-[#1A1C24] hover:bg-white/12 text-white/85 text-xs font-medium inline-flex items-center gap-1.5 border border-white/[0.07] cursor-pointer"
              >
                <Keyboard className="w-3.5 h-3.5 text-[#E2BE74]" />
                <span>Tastatură TV</span>
              </button>
            </div>

            {navPadMode === 'touchpad' ? (
              <div
                role="button"
                tabIndex={0}
                aria-label="Touchpad navigare TV — glisează pentru direcții, atinge pentru OK"
                onPointerDown={handleTouchpadPointerDown}
                onPointerUp={handleTouchpadPointerUp}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void sendCmd('dpad', { key: 'ok' });
                  }
                }}
                style={{ touchAction: 'none' }}
                className="relative h-28 rounded-[18px] bg-[#1A1C24] border border-white/[0.09] flex flex-col items-center justify-center select-none active:bg-[#222530] transition-colors cursor-pointer"
              >
                <ChevronUp className="absolute top-2 w-3.5 h-3.5 text-white/25" />
                <ChevronDown className="absolute bottom-2 w-3.5 h-3.5 text-white/25" />
                <ChevronLeft className="absolute left-2.5 w-3.5 h-3.5 text-white/25" />
                <ChevronRight className="absolute right-2.5 w-3.5 h-3.5 text-white/25" />
                <div className="w-11 h-11 rounded-full border border-white/[0.12] bg-white/[0.03] flex items-center justify-center text-xs font-semibold text-white/80">
                  OK
                </div>
                <span className="mt-1 text-[11px] text-white/40">Glisează · Atinge pentru OK</span>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5 max-w-[198px] mx-auto py-0.5">
                <div />
                <button
                  type="button"
                  aria-label="Sus"
                  onClick={() => void sendCmd('dpad', { key: 'up' })}
                  className="h-11 rounded-xl bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white flex items-center justify-center border border-white/[0.08] cursor-pointer"
                >
                  <ChevronUp className="w-5 h-5" />
                </button>
                <div />

                <button
                  type="button"
                  aria-label="Stânga"
                  onClick={() => void sendCmd('dpad', { key: 'left' })}
                  className="h-11 rounded-xl bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white flex items-center justify-center border border-white/[0.08] cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="OK"
                  onClick={() => void sendCmd('dpad', { key: 'ok' })}
                  className="h-11 rounded-xl bg-white text-black font-bold text-xs active:scale-95 flex items-center justify-center shadow cursor-pointer"
                >
                  OK
                </button>
                <button
                  type="button"
                  aria-label="Dreapta"
                  onClick={() => void sendCmd('dpad', { key: 'right' })}
                  className="h-11 rounded-xl bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white flex items-center justify-center border border-white/[0.08] cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>

                <div />
                <button
                  type="button"
                  aria-label="Jos"
                  onClick={() => void sendCmd('dpad', { key: 'down' })}
                  className="h-11 rounded-xl bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white flex items-center justify-center border border-white/[0.08] cursor-pointer"
                >
                  <ChevronDown className="w-5 h-5" />
                </button>
                <div />
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );

  const classifyLibraryKind = useCallback(
    (item: RemoteCatalogItem): 'shows' | 'series' | 'movies' => {
      const hay = `${item.name || ''} ${item.networkBadge || ''}`.toLowerCase();
      if (
        /(кстати|шоу\s*воли|comedy\s*club|токсики|натальная\s*карта|вопрос\s*ребром|прожарка|зв[её]зды|квн|vk\s*видео|тнт|пятница|стс|стендап|standup|битва\s*экстрасенсов|выжить\s*в|импровизаторы|громкий\s*вопрос|чбд|выпуск)/i.test(
          hay
        )
      ) {
        return 'shows';
      }
      return item.type === 'series' ? 'series' : 'movies';
    },
    []
  );

  const continueBuckets = useMemo(() => {
    const series: RemoteCatalogItem[] = [];
    const movies: RemoteCatalogItem[] = [];
    const shows: RemoteCatalogItem[] = [];
    for (const item of continueItems) {
      const kind = classifyLibraryKind(item);
      if (kind === 'shows') shows.push(item);
      else if (kind === 'series') series.push(item);
      else movies.push(item);
    }
    return { series, movies, shows };
  }, [continueItems, classifyLibraryKind]);

  const handleLaunchAdultCatalogItem = useCallback(
    async (rawItem: CinemetaItem | RemoteCatalogItem, startSec?: number) => {
      if (openingAdultId) return;
      const baseItem = {
        ...rawItem,
        isAdult18: true,
      };
      const hasImdb =
        String(baseItem.id || '').startsWith('tt') ||
        String(baseItem.imdbId || '').startsWith('tt');
      const tmdbMatch = !hasImdb
        ? String(baseItem.id || '').match(/^tmdb_(movie|tv)_(\d+)$/)
        : null;

      let finalItem = baseItem;
      if (tmdbMatch) {
        setOpeningAdultId(baseItem.id);
        try {
          const imdb = await resolveTmdbExternalImdbId(baseItem.type, tmdbMatch[2]);
          if (imdb) {
            finalItem = { ...baseItem, id: imdb, imdbId: imdb, isAdult18: true };
          }
        } finally {
          setOpeningAdultId(null);
        }
      }

      const historyItem = rawItem as RemoteCatalogItem;
      await sendCmd(
        'open_vod',
        {
          item: finalItem,
          season: historyItem.season,
          episode: historyItem.episode,
          autoPlay: true,
          startSec: typeof startSec === 'number' ? startSec : undefined,
        },
        `Trimis pe TV: ${finalItem.name}`
      );
    },
    [openingAdultId, sendCmd]
  );

  const handlePlayFromDetailModal = useCallback(
    async (
      detailItem: RemoteDetailItem,
      opts?: { season?: number; episode?: number; startSec?: number }
    ) => {
      if (detailItem.isAdult18) {
        await handleLaunchAdultCatalogItem(
          {
            ...detailItem,
            season: opts?.season ?? detailItem.season,
            episode: opts?.episode ?? detailItem.episode,
          },
          opts?.startSec
        );
        return;
      }
      await sendCmd(
        'open_vod',
        {
          item: detailItem,
          season: opts?.season ?? detailItem.season,
          episode: opts?.episode ?? detailItem.episode,
          autoPlay: true,
          startSec: typeof opts?.startSec === 'number' ? opts.startSec : undefined,
        },
        `Trimis pe TV: ${detailItem.name}`
      );
    },
    [handleLaunchAdultCatalogItem, sendCmd]
  );

  const filteredLibraryList = useMemo(() => {
    const q = continueFilterQuery.trim();
    const basePool: RemoteCatalogItem[] =
      continueCategory === 'favorites'
        ? savedItems
        : continueCategory === 'series'
          ? continueBuckets.series
          : continueCategory === 'movies'
            ? continueBuckets.movies
            : continueCategory === 'shows'
              ? continueBuckets.shows
              : [
                  ...continueItems,
                  ...savedItems.filter(
                    (s) => !continueItems.some((c) => c.id === s.id)
                  ),
                ];

    if (!q) return basePool;
    return basePool.filter(
      (item) =>
        matchesSmartSearch(item.name || '', q) ||
        String(item.releaseInfo || '').includes(q) ||
        String(item.networkBadge || '').toLowerCase().includes(q.toLowerCase())
    );
  }, [
    continueFilterQuery,
    continueCategory,
    continueItems,
    savedItems,
    continueBuckets,
  ]);

  // Secondary panel content (Continue / Search / TV & Radio)
  const renderSecondaryTab = (tab: Exclude<RemoteTabId, 'remote'>) => {
    if (tab === 'continue') {
      const hasSearch = continueFilterQuery.trim().length > 0;

      const renderPosterRail = (
        title: string,
        items: RemoteCatalogItem[],
        targetCat: 'series' | 'movies' | 'shows' | 'favorites',
        icon?: React.ReactNode
      ) => {
        if (items.length === 0) return null;
        return (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white inline-flex items-center gap-1.5">
                {icon}
                <span>{title}</span>
                <span className="text-xs font-medium text-white/45 tabular-nums">({items.length})</span>
              </h3>
              {items.length > 4 && (
                <button
                  type="button"
                  onClick={() => {
                    setContinueCategory(targetCat);
                    setContinueExpanded(false);
                  }}
                  className="text-xs font-semibold text-[#E2BE74] hover:opacity-80 cursor-pointer px-1 py-1"
                >
                  Vezi toate
                </button>
              )}
            </div>
            <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1.5 -mx-1 px-1">
              {items.slice(0, 12).map((item) => {
                const dur = item.duration && item.duration > 60 ? item.duration : 2700;
                const pct =
                  item.currentTime && item.currentTime > 10
                    ? Math.min(100, Math.max(5, Math.round((item.currentTime / dur) * 100)))
                    : 0;
                return (
                  <button
                    key={`${targetCat}_${item.id}_${item.season || 0}_${item.episode || 0}`}
                    type="button"
                    onClick={() => setDetailModalItem(item)}
                    className="shrink-0 w-[116px] text-left rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] overflow-hidden active:scale-[0.98] transition cursor-pointer flex flex-col"
                  >
                    <div className="relative w-full aspect-[2/3] bg-zinc-900 overflow-hidden">
                      {(() => {
                        const safePoster = resolveSafeVodPosterUrl(item) || item.poster;
                        return safePoster ? (
                          <img
                            src={safePoster}
                            alt={item.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={(e) => handleVodPosterImgError(e, item)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-white/30">
                            <Film className="w-6 h-6" />
                          </div>
                        );
                      })()}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/80 to-transparent"
                      />
                      {item.type === 'series' && item.season && item.episode ? (
                        <span
                          style={{ color: '#ffffff', backgroundColor: 'rgba(0,0,0,0.75)' }}
                          className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums leading-none"
                        >
                          S{item.season}:E{item.episode}
                        </span>
                      ) : null}
                      {!item.isNextUp && pct > 0 && (
                        <div className="absolute bottom-0 inset-x-0 h-1 bg-black/50">
                          <div
                            className="h-full bg-[#E2BE74]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>
                    <div className="p-2 min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{item.name}</div>
                      <div className="text-[11px] text-white/50 tabular-nums truncate mt-0.5">
                        {item.isNextUp
                          ? 'Următorul'
                          : item.currentTime && item.currentTime > 5
                            ? formatRemoteTime(item.currentTime)
                            : item.type === 'series'
                              ? 'Serial'
                              : 'Film'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      };

      const categoryPills: Array<{
        id: 'all' | 'series' | 'movies' | 'shows' | 'favorites';
        label: string;
        count: number;
      }> = [
        { id: 'all', label: 'Toate', count: continueItems.length },
        { id: 'series', label: 'Seriale', count: continueBuckets.series.length },
        { id: 'movies', label: 'Filme', count: continueBuckets.movies.length },
        { id: 'shows', label: 'Emisiuni', count: continueBuckets.shows.length },
        { id: 'favorites', label: 'Favorite', count: savedItems.length },
      ];

      const visibleFiltered = continueExpanded
        ? filteredLibraryList
        : filteredLibraryList.slice(0, 8);

      return (
        <div className="space-y-4">
          {/* Header + Instant Search inside Continue & Favorites */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-semibold text-white truncate">
                  Biblioteca mea · {activeProfile?.name || 'Cont'}
                </h2>
              </div>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={continueFilterQuery}
                onChange={(e) => {
                  setContinueFilterQuery(e.target.value);
                  setContinueExpanded(false);
                }}
                placeholder="Caută"
                className="w-full min-h-[44px] pl-10 pr-10 rounded-2xl bg-[#121318] border border-white/[0.1] focus:border-[#E2BE74] text-white placeholder:text-white/40 text-[16px] outline-none"
              />
              {continueFilterQuery && (
                <button
                  type="button"
                  aria-label="Șterge filtrul"
                  onClick={() => setContinueFilterQuery('')}
                  className="w-10 h-10 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center text-white/55 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Category Filter Chips with Counts */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {categoryPills.map((pill) => {
                const isSel = continueCategory === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => {
                      setContinueCategory(pill.id);
                      setContinueExpanded(false);
                    }}
                    className={`shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                      isSel
                        ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                        : 'bg-[#121318] hover:bg-[#191B23] text-white/80 border-white/[0.08]'
                    }`}
                  >
                    <span>{pill.label}</span>
                    <span
                      className={`text-[11px] tabular-nums ${
                        isSel ? 'text-black/70' : 'text-white/45'
                      }`}
                    >
                      {pill.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {isLoadingLibrary ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-20 rounded-2xl bg-[#121318] border border-white/[0.06] animate-pulse"
                />
              ))}
            </div>
          ) : continueItems.length === 0 && savedItems.length === 0 ? (
            <div className="rounded-2xl bg-[#121318] border border-white/[0.08] p-6 text-center space-y-2">
              <p className="text-sm font-medium text-white/80">
                Nu există încă titluri în istoric pentru {activeProfile?.name || 'acest cont'}.
              </p>
              <button
                type="button"
                onClick={focusHeaderSearch}
                className="min-h-[44px] px-4 rounded-full bg-[#E2BE74] text-black text-sm font-semibold cursor-pointer"
              >
                Caută un film sau serial
              </button>
            </div>
          ) : !hasSearch && continueCategory === 'all' ? (
            /* Smart Structured Overview: Top 4 Recent (shown on right unless left deck is currently displaying Recente) + Category Rails */
            <div className="space-y-5">
              {continueItems.length > 0 &&
                (!isWideLayout || isDeckDetachedWide || Boolean(activeLiveTv) || Boolean(activeRadio)) && (
                <div className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-white inline-flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#E2BE74]" />
                    <span>Recente</span>
                  </h3>
                  <div data-remote-recent-grid="true" className="grid grid-cols-2 gap-2">
                    {continueItems.slice(0, 4).map((item) => renderCompactCard(item))}
                  </div>
                </div>
              )}

              {renderPosterRail('Seriale', continueBuckets.series, 'series')}
              {renderPosterRail('Filme', continueBuckets.movies, 'movies')}
              {renderPosterRail('Emisiuni RU', continueBuckets.shows, 'shows')}
              {renderPosterRail(
                'Favorite',
                savedItems,
                'favorites',
                <Heart className="w-4 h-4 text-[#E2BE74]" />
              )}
            </div>
          ) : filteredLibraryList.length === 0 ? (
            <div className="rounded-2xl bg-[#121318] border border-white/[0.08] p-6 text-center space-y-2">
              <p className="text-sm text-white/70">
                Niciun titlu găsit în biblioteca ta pentru „{continueFilterQuery}”.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery(continueFilterQuery);
                  setActiveTab('search');
                }}
                className="min-h-[42px] px-4 rounded-full bg-[#E2BE74] text-black text-xs font-semibold cursor-pointer"
              >
                Caută „{continueFilterQuery}” în tot catalogul Filmio
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {visibleFiltered.map((item) => renderCompactCard(item))}
              </div>
              {filteredLibraryList.length > 8 && (
                <button
                  type="button"
                  onClick={() => setContinueExpanded((v) => !v)}
                  className="w-full min-h-[44px] rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] text-xs font-semibold text-white/80 cursor-pointer"
                >
                  {continueExpanded
                    ? 'Restrânge lista'
                    : `Arată toate (${filteredLibraryList.length})`}
                </button>
              )}
            </div>
          )}
        </div>
      );
    }

    if (tab === 'search') {
      const trimmedSearch = searchQuery.trim();
      return (
        <div className="space-y-4">
          {/* Mobile Search Input (only inside the Search tab opened from bottom toolbar) */}
          <div className="sm:hidden relative">
            {isSearching ? (
              <Loader2 className="w-4 h-4 text-[#E2BE74] animate-spin absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            ) : (
              <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            )}
            <input
              ref={headerSearchMobileInputRef}
              type="search"
              data-remote-search-tab-input="true"
              aria-label="Caută conținut"
              value={searchQuery}
              onChange={(e) => handleHeaderSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchQuery.trim().length > 0) {
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  handleHeaderSearchClear();
                  e.currentTarget.blur();
                }
              }}
              placeholder="Caută filme, seriale..."
              className="w-full min-h-[44px] pl-10 pr-10 rounded-2xl bg-[#121318] border border-white/[0.1] focus:border-[#E2BE74] text-white placeholder:text-white/40 text-[16px] outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Șterge căutarea"
                onClick={handleHeaderSearchClear}
                className="w-10 h-10 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center text-white/55 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {trimmedSearch.length >= 2 ? (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-sm font-semibold text-white truncate">
                    Rezultate pentru „{trimmedSearch}”
                  </h3>
                  {isSearching ? (
                    <Loader2 className="w-3.5 h-3.5 text-[#E2BE74] animate-spin shrink-0" />
                  ) : (
                    <span className="text-xs text-white/50 tabular-nums shrink-0">
                      ({combinedSearchResults.length})
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleHeaderSearchClear}
                  className="shrink-0 min-h-[34px] px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-xs font-medium text-white/80 cursor-pointer"
                >
                  Închide
                </button>
              </div>

              {/* Row 1: Category Filter Pills with Live Counts */}
              <div
                data-remote-search-cat-filters="true"
                className="flex items-center gap-1.5 overflow-x-auto remote-no-scrollbar pb-0.5"
              >
                {(
                  [
                    { id: 'all', label: 'Toate', count: processedSearch.countsByCategory.all },
                    { id: 'movie', label: 'Filme', count: processedSearch.countsByCategory.movie },
                    { id: 'series', label: 'Seriale', count: processedSearch.countsByCategory.series },
                    ...(processedSearch.countsByCategory.show > 0
                      ? [{ id: 'show' as const, label: 'Emisiuni', count: processedSearch.countsByCategory.show }]
                      : []),
                    ...(processedSearch.countsByCategory.youtube > 0
                      ? [{ id: 'youtube' as const, label: 'YouTube', count: processedSearch.countsByCategory.youtube }]
                      : []),
                  ] as const
                ).map((cat) => {
                  const isActive = searchCatFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      data-remote-search-cat={cat.id}
                      onClick={() => {
                        triggerSoftHaptic(8);
                        setSearchCatFilter(cat.id);
                      }}
                      style={{ touchAction: 'manipulation' }}
                      className={`shrink-0 min-h-[36px] px-3.5 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 transition cursor-pointer ${
                        isActive
                          ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                          : 'bg-[#121318] hover:bg-white/10 text-white/80 border-white/[0.08]'
                      }`}
                    >
                      <span>{cat.label}</span>
                      <span
                        className={`text-[11px] tabular-nums ${
                          isActive ? 'text-black/70' : 'text-white/45'
                        }`}
                      >
                        {cat.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Row 2: Year Filter + Sort Controls */}
              <div
                data-remote-search-year-sort="true"
                className="flex items-center gap-1.5 overflow-x-auto remote-no-scrollbar pb-0.5"
              >
                {(
                  [
                    { id: 'all', label: 'Toți anii' },
                    { id: '2026', label: '2026' },
                    { id: '2025', label: '2025' },
                    { id: '2020s', label: '2020–2024' },
                    { id: '2010s', label: '2010–2019' },
                    { id: 'classic', label: '< 2010' },
                  ] as const
                ).map((yr) => {
                  const isActive = searchYearFilter === yr.id;
                  return (
                    <button
                      key={yr.id}
                      type="button"
                      data-remote-search-year={yr.id}
                      onClick={() => {
                        triggerSoftHaptic(8);
                        setSearchYearFilter(yr.id);
                      }}
                      style={{ touchAction: 'manipulation' }}
                      className={`shrink-0 min-h-[32px] px-3 rounded-full text-[11px] font-semibold border transition cursor-pointer tabular-nums ${
                        isActive
                          ? 'bg-white text-black border-white'
                          : 'bg-white/[0.05] hover:bg-white/[0.11] text-white/75 border-white/[0.08]'
                      }`}
                    >
                      {yr.label}
                    </button>
                  );
                })}
                <span className="shrink-0 w-px h-4 bg-white/15 mx-0.5" aria-hidden="true" />
                {(
                  [
                    { id: 'relevance', label: 'Relevanță' },
                    { id: 'year_desc', label: 'An ↓ Noi' },
                    { id: 'year_asc', label: 'An ↑ Vechi' },
                    { id: 'rating_desc', label: 'Rating ★' },
                  ] as const
                ).map((sm) => {
                  const isActive = searchSortMode === sm.id;
                  return (
                    <button
                      key={sm.id}
                      type="button"
                      data-remote-search-sort={sm.id}
                      onClick={() => {
                        triggerSoftHaptic(8);
                        setSearchSortMode(sm.id);
                      }}
                      style={{ touchAction: 'manipulation' }}
                      className={`shrink-0 min-h-[32px] px-3 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                        isActive
                          ? 'bg-[#E2BE74]/20 text-[#E2BE74] border-[#E2BE74]/45'
                          : 'bg-white/[0.05] hover:bg-white/[0.11] text-white/70 border-white/[0.08]'
                      }`}
                    >
                      {sm.label}
                    </button>
                  );
                })}
              </div>

              {isSearching && combinedSearchResults.length === 0 ? (
                <div className="py-10 text-center text-sm text-white/55">
                  Se caută în cataloage...
                </div>
              ) : combinedSearchResults.length === 0 ? (
                <div className="rounded-2xl bg-[#121318] border border-white/[0.08] py-8 px-4 text-center space-y-2.5">
                  <p className="text-sm text-white/65">
                    Niciun rezultat pentru „{trimmedSearch}” cu filtrele selectate.
                  </p>
                  {(searchCatFilter !== 'all' || searchYearFilter !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchCatFilter('all');
                        setSearchYearFilter('all');
                      }}
                      className="min-h-[36px] px-4 rounded-full bg-[#E2BE74] text-black text-xs font-semibold cursor-pointer"
                    >
                      Resetează filtrele
                    </button>
                  )}
                </div>
              ) : (() => {
                const renderSearchCard = (item: RemoteCatalogItem) => {
                  const bucket = classifyRemoteSearchBucket(item);
                  if (bucket === 'youtube' && item.ytVideoId) {
                    const ytThumb =
                      item.poster ||
                      `https://i.ytimg.com/vi/${encodeURIComponent(item.ytVideoId)}/hqdefault.jpg`;
                    const ytPayload: YouTubeVideoCardItem = {
                      videoId: item.ytVideoId,
                      title: item.name,
                      channel: item.ytChannel || 'YouTube',
                      duration: item.ytDuration || '',
                      durationSec: item.ytDurationSec || 0,
                      views: item.ytViews || '',
                      published: '',
                      thumb: ytThumb,
                    };
                    return (
                      <div
                        key={`yt_${item.ytVideoId}`}
                        role="button"
                        tabIndex={0}
                        data-remote-search-card="true"
                        data-remote-yt-card="true"
                        onClick={() => handlePlayYouTubeOnTarget(ytPayload)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handlePlayYouTubeOnTarget(ytPayload);
                          }
                        }}
                        className="group rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] p-3 flex items-center gap-3 min-w-0 cursor-pointer transition"
                      >
                        <div className="relative w-24 h-[54px] rounded-xl overflow-hidden shrink-0 bg-zinc-900 border border-white/10">
                          <img
                            src={ytThumb}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          {item.ytDuration && (
                            <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/85 text-white text-[10px] font-semibold tabular-nums leading-none">
                              {item.ytDuration}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-sm font-semibold text-white line-clamp-2 leading-snug group-hover:text-[#E2BE74] transition-colors">
                            {item.name}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-white/60 flex-wrap">
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold border bg-red-500/15 text-red-400 border-red-500/30">
                              YouTube
                            </span>
                            {item.ytChannel && (
                              <span className="text-white/75 truncate max-w-[160px]">
                                {item.ytChannel}
                              </span>
                            )}
                            {item.ytViews && (
                              <span className="text-white/45 truncate">· {item.ytViews}</span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePlayYouTubeOnTarget(ytPayload);
                          }}
                          className="min-h-[42px] px-3.5 rounded-xl bg-[#E2BE74] hover:bg-[#ecd091] text-black text-xs font-bold inline-flex items-center gap-1.5 shrink-0 active:scale-95 transition cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Redă</span>
                        </button>
                      </div>
                    );
                  }
                  const safePoster = resolveSafeVodPosterUrl(item) || item.poster;
                  const yearNum = extractRemoteItemYear(item.releaseInfo);
                  const typeLabel =
                    bucket === 'show' ? 'Emisiune' : bucket === 'series' ? 'Serial' : 'Film';
                  const typeBadgeCls =
                    bucket === 'movie'
                      ? 'bg-[#E2BE74]/16 text-[#E2BE74] border-[#E2BE74]/30'
                      : bucket === 'series'
                        ? 'bg-sky-500/15 text-sky-300 border-sky-400/25'
                        : 'bg-purple-500/15 text-purple-300 border-purple-400/25';
                  return (
                    <div
                      key={`${item.id}_${item.type}_${item.name}`}
                      role="button"
                      tabIndex={0}
                      data-remote-search-card="true"
                      onClick={() => setDetailModalItem(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setDetailModalItem(item);
                        }
                      }}
                      className="group rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] p-3 flex items-center gap-3 min-w-0 cursor-pointer transition"
                    >
                      {safePoster ? (
                        <img
                          src={safePoster}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          onError={(e) => handleVodPosterImgError(e, item, handleSearchPosterMissing)}
                          className="w-12 h-[72px] rounded-xl object-cover shrink-0 bg-zinc-900 border border-white/10"
                        />
                      ) : (
                        <div className="w-12 h-[72px] rounded-xl bg-[#1A1C24] shrink-0 flex items-center justify-center text-white/40 border border-white/[0.08]">
                          <Film className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm font-semibold text-white truncate group-hover:text-[#E2BE74] transition-colors">
                          {item.name}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-white/60 flex-wrap">
                          <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${typeBadgeCls}`}>
                            {typeLabel}
                          </span>
                          {(yearNum > 0 || item.releaseInfo) && (
                            <span className="font-semibold text-white/80 tabular-nums">
                              {yearNum > 0 ? yearNum : item.releaseInfo}
                            </span>
                          )}
                          {item.rating && (
                            <span className="text-[#E2BE74] font-semibold tabular-nums">
                              ★ {item.rating}
                            </span>
                          )}
                          {item.genres && item.genres.length > 0 && (
                            <span className="text-white/45 truncate max-w-[140px]">
                              · {item.genres.slice(0, 2).join(', ')}
                            </span>
                          )}
                          {item.networkBadge && (
                            <span className="px-1.5 py-0.5 rounded bg-white/[0.08] text-white/75 text-[10px] font-medium">
                              {item.networkBadge}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDetailModalItem(item);
                        }}
                        className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-[#E2BE74] text-white hover:text-black text-xs font-semibold inline-flex items-center gap-1 shrink-0 active:scale-95 transition cursor-pointer"
                      >
                        <span>Detalii</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                };

                const useGroupedView =
                  searchCatFilter === 'all' &&
                  searchSortMode === 'relevance' &&
                  processedSearch.groupedSections.length > 1;

                if (useGroupedView) {
                  return (
                    <div className="space-y-5" data-remote-search-results="true">
                      {processedSearch.groupedSections.map((sec) => (
                        <div key={sec.bucket} className="space-y-2" data-remote-search-group={sec.bucket}>
                          <div className="flex items-center justify-between gap-2 px-0.5">
                            <h4 className="text-xs font-bold uppercase tracking-[0.06em] text-white/70 inline-flex items-center gap-1.5">
                              {sec.bucket === 'movie' ? (
                                <Film className="w-3.5 h-3.5 text-[#E2BE74]" />
                              ) : sec.bucket === 'series' ? (
                                <Tv className="w-3.5 h-3.5 text-sky-400" />
                              ) : sec.bucket === 'youtube' ? (
                                <Youtube className="w-3.5 h-3.5 text-red-500" />
                              ) : (
                                <Clapperboard className="w-3.5 h-3.5 text-purple-400" />
                              )}
                              <span>{sec.label}</span>
                              <span className="text-white/40 tabular-nums">({sec.items.length})</span>
                            </h4>
                            <button
                              type="button"
                              onClick={() => setSearchCatFilter(sec.bucket)}
                              className="text-[11px] font-semibold text-[#E2BE74] hover:opacity-80 cursor-pointer"
                            >
                              Doar {sec.label}
                            </button>
                          </div>
                          <div className="space-y-2">{sec.items.map(renderSearchCard)}</div>
                        </div>
                      ))}
                    </div>
                  );
                }

                return (
                  <div className="space-y-2" data-remote-search-results="true">
                    {combinedSearchResults.map(renderSearchCard)}
                  </div>
                );
              })()}
            </div>
          ) : (
            <RemoteCatalogBrowser
              section={selectedCatalogSection}
              onSelectItem={(item) => setDetailModalItem(item)}
              onPlayYouTube={handlePlayYouTubeOnTarget}
            />
          )}
        </div>
      );
    }

    if (tab === 'catalog') {
      return (
        <div className="space-y-4">
          <RemoteCatalogBrowser
            section={selectedCatalogSection}
            onSelectItem={(item) => setDetailModalItem(item)}
            onPlayYouTube={handlePlayYouTubeOnTarget}
          />
        </div>
      );
    }

    if (tab === 'adult_18' && canAccessAdult18) {
      const qAdult = adultSearchQuery.trim();
      const filteredAdultHistory = qAdult
        ? adult18Items.filter(
            (it) =>
              matchesSmartSearch(it.name || '', qAdult) ||
              String(it.releaseInfo || '').includes(qAdult)
          )
        : adult18Items;

      const mediaTabs: Array<{
        id: AdultMediaFilter | 'history';
        label: string;
        count?: number;
      }> = [
        { id: 'all', label: 'Toate' },
        { id: 'movie', label: 'Filme' },
        { id: 'series', label: 'Seriale' },
        ...(adult18Items.length > 0
          ? [{ id: 'history' as const, label: 'Istoric 18+', count: adult18Items.length }]
          : []),
      ];

      const themePills: Array<{ id: AdultThemeFilter; label: string }> = [
        { id: 'all', label: 'Toate genurile' },
        { id: 'erotic', label: 'Erotic' },
        { id: 'thriller', label: 'Thriller' },
        { id: 'drama', label: 'Dramă' },
        { id: 'romance', label: 'Romantic' },
        { id: 'comedy', label: 'Comedie' },
      ];

      const sortPills: Array<{ id: AdultSortOption; label: string }> = [
        { id: 'erotic_desc', label: 'Intens %' },
        { id: 'popular', label: 'Populare' },
        { id: 'rating', label: 'IMDb' },
        { id: 'newest', label: 'Noi' },
      ];

      return (
        <div className="space-y-4">
          {/* Cinema 18+ Header */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-semibold text-white inline-flex items-center gap-2 truncate">
                  <Flame className="w-4 h-4 text-rose-500 shrink-0" />
                  <span>Cinema 18+</span>
                </h2>
              </div>
              <button
                type="button"
                onClick={() =>
                  void sendCmd('navigate_section', { section: 'adult_18' }, 'Deschis pe TV: Cinema 18+')
                }
                className="shrink-0 min-h-[38px] px-3.5 rounded-full bg-[#E2BE74] text-black text-xs font-semibold cursor-pointer active:scale-95 transition"
              >
                Deschide pe TV
              </button>
            </div>

            {/* Dedicated Cinema 18+ Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={adultSearchQuery}
                onChange={(e) => setAdultSearchQuery(e.target.value)}
                placeholder="Caută în Cinema 18+"
                className="w-full min-h-[44px] pl-10 pr-10 rounded-2xl bg-[#121318] border border-white/[0.1] focus:border-[#E2BE74] text-white placeholder:text-white/40 text-[16px] outline-none"
              />
              {adultSearchQuery && (
                <button
                  type="button"
                  aria-label="Șterge căutarea Cinema 18+"
                  onClick={() => setAdultSearchQuery('')}
                  className="w-10 h-10 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center text-white/55 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Row 1: Media Type + Separate 18+ History */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {mediaTabs.map((mt) => {
                const isSel = adultMediaFilter === mt.id;
                return (
                  <button
                    key={mt.id}
                    type="button"
                    onClick={() => {
                      triggerSoftHaptic(8);
                      setAdultMediaFilter(mt.id);
                    }}
                    className={`shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                      isSel
                        ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                        : 'bg-[#121318] hover:bg-[#191B23] text-white/80 border-white/[0.08]'
                    }`}
                  >
                    <span>{mt.label}</span>
                    {typeof mt.count === 'number' && (
                      <span
                        className={`text-[11px] tabular-nums ${
                          isSel ? 'text-black/70' : 'text-white/45'
                        }`}
                      >
                        {mt.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Row 2: Sort + Genre Filters (for Catalog mode) */}
            {adultMediaFilter !== 'history' && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {sortPills.map((sp) => {
                  const isSel = adultSortBy === sp.id;
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => setAdultSortBy(sp.id)}
                      className={`shrink-0 min-h-[34px] px-3 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                        isSel
                          ? 'bg-white text-black border-white'
                          : 'bg-[#121318] hover:bg-[#191B23] text-white/75 border-white/[0.08]'
                      }`}
                    >
                      {sp.label}
                    </button>
                  );
                })}
                <span className="shrink-0 w-px h-4 bg-white/15 mx-0.5" aria-hidden="true" />
                {themePills.map((tp) => {
                  const isSel = adultThemeFilter === tp.id;
                  return (
                    <button
                      key={tp.id}
                      type="button"
                      onClick={() => setAdultThemeFilter(tp.id)}
                      className={`shrink-0 min-h-[34px] px-3 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                        isSel
                          ? 'bg-rose-600 text-white border-rose-500'
                          : 'bg-[#121318] hover:bg-[#191B23] text-white/70 border-white/[0.08]'
                      }`}
                      style={isSel ? { color: '#ffffff' } : undefined}
                    >
                      {tp.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Separate 18+ History Mode */}
          {adultMediaFilter === 'history' ? (
            filteredAdultHistory.length === 0 ? (
              <div className="rounded-2xl bg-[#121318] border border-white/[0.08] p-6 text-center text-sm text-white/60">
                Nu există titluri în istoricul Cinema 18+.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredAdultHistory.map((item) => {
                  const dur = item.duration && item.duration > 60 ? item.duration : 2700;
                  const pct =
                    item.currentTime && item.currentTime > 10
                      ? Math.min(100, Math.max(4, Math.round((item.currentTime / dur) * 100)))
                      : 0;
                  return (
                    <div
                      key={`a18h_${item.id}_${item.season || 0}_${item.episode || 0}`}
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setDetailModalItem({
                          ...item,
                          isAdult18: true,
                        })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setDetailModalItem({ ...item, isAdult18: true });
                        }
                      }}
                      className="text-left rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] p-2.5 flex items-center gap-3 active:scale-[0.99] transition cursor-pointer min-w-0"
                    >
                      {(() => {
                        const safePoster = resolveSafeVodPosterUrl(item) || item.poster;
                        return safePoster ? (
                          <img
                            src={safePoster}
                            alt={item.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={(e) => handleVodPosterImgError(e, item)}
                            className="w-11 h-16 rounded-xl object-cover shrink-0 bg-zinc-900"
                          />
                        ) : (
                          <div className="w-11 h-16 rounded-xl bg-[#1A1C24] shrink-0 flex items-center justify-center text-white/40">
                            <Film className="w-5 h-5" />
                          </div>
                        );
                      })()}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm font-semibold text-white truncate">{item.name}</div>
                        <div className="text-xs text-white/60 tabular-nums truncate">
                          {item.type === 'series' && item.season && item.episode
                            ? `S${item.season}:E${item.episode}`
                            : item.type === 'series'
                              ? 'Serial'
                              : 'Film'}
                          {item.isNextUp
                            ? ' · Următorul'
                            : item.currentTime && item.currentTime > 5
                              ? ` · ${formatRemoteTime(item.currentTime)}`
                              : ''}
                        </div>
                        {!item.isNextUp && pct > 0 && (
                          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#E2BE74]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Redă ${item.name} pe TV`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleLaunchAdultCatalogItem(
                            item,
                            pct < 92 ? item.currentTime : 0
                          );
                        }}
                        className="w-10 h-10 rounded-full bg-[#E2BE74]/15 hover:bg-[#E2BE74] text-[#E2BE74] hover:text-black flex items-center justify-center shrink-0 transition cursor-pointer"
                      >
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-5">
              {/* Compact Separate 18+ Continue Strip above full Catalog */}
              {adultMediaFilter === 'all' &&
                !qAdult &&
                adultThemeFilter === 'all' &&
                adult18Items.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-white inline-flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-[#E2BE74]" />
                        <span>Continuă Cinema 18+</span>
                        <span className="text-xs font-medium text-white/45 tabular-nums">
                          ({adult18Items.length})
                        </span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => setAdultMediaFilter('history')}
                        className="text-xs font-semibold text-[#E2BE74] hover:opacity-80 cursor-pointer px-1 py-1"
                      >
                        Vezi istoricul
                      </button>
                    </div>
                    <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 -mx-1 px-1">
                      {adult18Items.slice(0, 10).map((item) => {
                        const dur = item.duration && item.duration > 60 ? item.duration : 2700;
                        const pct =
                          item.currentTime && item.currentTime > 10
                            ? Math.min(100, Math.max(5, Math.round((item.currentTime / dur) * 100)))
                            : 0;
                        return (
                          <button
                            key={`a18r_${item.id}`}
                            type="button"
                            onClick={() =>
                              setDetailModalItem({
                                ...item,
                                isAdult18: true,
                              })
                            }
                            className="shrink-0 w-[110px] text-left rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] overflow-hidden active:scale-[0.98] transition cursor-pointer flex flex-col"
                          >
                            <div className="relative w-full aspect-[2/3] bg-zinc-900 overflow-hidden">
                              {item.poster ? (
                                <img
                                  src={resolveSafeVodPosterUrl(item) || item.poster}
                                  alt={item.name}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-white/30">
                                  <Film className="w-6 h-6" />
                                </div>
                              )}
                              {pct > 0 && (
                                <div className="absolute bottom-0 inset-x-0 h-1 bg-black/60">
                                  <div
                                    className="h-full bg-[#E2BE74]"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              )}
                            </div>
                            <div className="p-2 min-w-0">
                              <div className="text-xs font-semibold text-white truncate">
                                {item.name}
                              </div>
                              <div className="text-[11px] text-white/50 tabular-nums truncate mt-0.5">
                                {item.currentTime ? formatRemoteTime(item.currentTime) : '18+'}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

              {/* Full Cinema 18+ Catalog Grid */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">
                    {qAdult
                      ? `Rezultate Cinema 18+ („${qAdult}”)`
                      : adultMediaFilter === 'movie'
                        ? 'Filme Cinema 18+'
                        : adultMediaFilter === 'series'
                          ? 'Seriale Cinema 18+'
                          : 'Catalog Cinema 18+'}
                  </h3>
                  {!isLoadingAdultCatalog && displayedAdultCatalog.length > 0 && (
                    <span className="text-xs text-white/45 tabular-nums">
                      {displayedAdultCatalog.length} titluri
                    </span>
                  )}
                </div>

                {isLoadingAdultCatalog ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((idx) => (
                      <div
                        key={idx}
                        className="aspect-[2/3] rounded-2xl bg-[#121318] border border-white/[0.06] animate-pulse"
                      />
                    ))}
                  </div>
                ) : displayedAdultCatalog.length === 0 ? (
                  <div className="rounded-2xl bg-[#121318] border border-white/[0.08] p-6 text-center text-sm text-white/60">
                    Niciun titlu Cinema 18+ găsit pentru filtrele selectate.
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
                      {displayedAdultCatalog.map((item) => {
                        const eroticPct = getItemEroticPct(item);
                        const posterSrc = resolveSafeVodPosterUrl(item) || item.poster;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={Boolean(openingAdultId)}
                            onClick={() =>
                              setDetailModalItem({
                                id: item.id,
                                imdbId: item.imdbId,
                                name: item.name,
                                type: item.type,
                                poster: posterSrc,
                                backdrop: item.background,
                                releaseInfo: item.releaseInfo || item.year,
                                year: item.year,
                                rating: item.imdbRating,
                                imdbRating: item.imdbRating,
                                description: item.description,
                                genres: item.genres,
                                isAdult18: true,
                                eroticPct,
                              })
                            }
                            className="group text-left rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] overflow-hidden active:scale-[0.98] transition cursor-pointer flex flex-col min-w-0"
                          >
                            <div className="relative w-full aspect-[2/3] bg-zinc-900 overflow-hidden">
                              {posterSrc ? (
                                <img
                                  src={posterSrc}
                                  alt={item.name}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-white/30">
                                  <Film className="w-7 h-7" />
                                </div>
                              )}
                              <div
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30"
                              />
                              {/* Type Badge Top-Left */}
                              {item.type === 'series' && (
                                <span
                                  style={{ color: '#ffffff', backgroundColor: 'rgba(0,0,0,0.75)' }}
                                  className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none"
                                >
                                  Serial
                                </span>
                              )}
                              {/* Intensity % Badge Top-Right */}
                              <span
                                style={{
                                  color: '#ffffff',
                                  backgroundColor:
                                    eroticPct >= 85
                                      ? 'rgba(225,29,72,0.92)'
                                      : 'rgba(24,24,30,0.82)',
                                }}
                                className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums leading-none"
                              >
                                {eroticPct}%
                              </span>
                              {/* IMDb Rating Bottom-Left */}
                              {item.imdbRating && (
                                <span
                                  style={{ color: '#E2BE74', backgroundColor: 'rgba(0,0,0,0.78)' }}
                                  className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums leading-none inline-flex items-center gap-0.5"
                                >
                                  <Star className="w-2.5 h-2.5 fill-current" />
                                  <span>{item.imdbRating}</span>
                                </span>
                              )}
                            </div>
                            <div className="p-2.5 min-w-0">
                              <div className="text-xs font-semibold text-white truncate">
                                {item.name}
                              </div>
                              <div className="text-[11px] text-white/50 truncate mt-0.5 tabular-nums">
                                {[
                                  item.year || item.releaseInfo,
                                  item.genres?.[0],
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || 'Cinema 18+'}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {adultCatalogHasMore && (
                      <button
                        type="button"
                        disabled={isLoadingMoreAdult}
                        onClick={handleLoadMoreAdultCatalog}
                        className="w-full min-h-[44px] rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] text-xs font-semibold text-white/85 inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {isLoadingMoreAdult && <Loader2 className="w-4 h-4 animate-spin text-[#E2BE74]" />}
                        <span>
                          {isLoadingMoreAdult
                            ? 'Se încarcă mai multe...'
                            : 'Încarcă mai multe titluri Cinema 18+'}
                        </span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (tab === 'klubnichka' && canAccessKlubnichka) {
      const klubSourcePills: Array<{ id: KlubnichkaSourceId; label: string }> = [
        { id: 'all', label: 'Mix 4K & HD' },
        { id: 'eporner', label: 'Eporner 4K' },
        { id: 'xvideos', label: 'XVideos' },
        { id: 'xnxx', label: 'XNXX' },
        { id: 'filelist_xxx', label: 'FileList XXX' },
      ];
      const klubSortPills: Array<{ id: KlubnichkaSortMode; label: string }> = [
        { id: 'latest', label: 'Noi' },
        { id: 'top-weekly', label: 'Top Săpt.' },
        { id: 'most-popular', label: 'Populare' },
        { id: 'top-rated', label: 'Rating' },
        { id: 'longest', label: 'Lungi' },
      ];

      return (
        <div className="space-y-4">
          {/* Klubnichka Header */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-semibold text-white inline-flex items-center gap-2 truncate">
                  <Lock className="w-4 h-4 text-rose-500 shrink-0" />
                  <span>Klubnichka 18+</span>
                </h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-remote-klub-refresh="true"
                  onClick={() => {
                    triggerSoftHaptic(8);
                    setKlubFreshOffset((prev) => (prev + 1) % 8);
                  }}
                  className="shrink-0 min-h-[38px] px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-[#E2BE74] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition"
                  title="Încarcă conținut nou"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingKlub ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Conținut nou</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void sendCmd('navigate_section', { section: 'klubnichka' }, 'Deschis pe TV: Klubnichka')
                  }
                  className="shrink-0 min-h-[38px] px-3.5 rounded-full bg-[#E2BE74] text-black text-xs font-semibold cursor-pointer active:scale-95 transition"
                >
                  Deschide pe TV
                </button>
              </div>
            </div>

            {/* Dedicated Klubnichka Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={klubSearchQuery}
                onChange={(e) => {
                  setKlubFreshOffset(0);
                  setKlubSearchQuery(e.target.value);
                }}
                placeholder="Caută în Klubnichka"
                className="w-full min-h-[44px] pl-10 pr-10 rounded-2xl bg-[#121318] border border-white/[0.1] focus:border-[#E2BE74] text-white placeholder:text-white/40 text-[16px] outline-none"
              />
              {klubSearchQuery && (
                <button
                  type="button"
                  aria-label="Șterge căutarea Klubnichka"
                  onClick={() => setKlubSearchQuery('')}
                  className="w-10 h-10 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center text-white/55 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Row 1: Sources */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {klubSourcePills.map((src) => {
                const isSel = klubSource === src.id;
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => {
                      triggerSoftHaptic(8);
                      setKlubFreshOffset(0);
                      setKlubSource(src.id);
                    }}
                    className={`shrink-0 min-h-[36px] px-3.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                      isSel
                        ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                        : 'bg-[#121318] hover:bg-[#191B23] text-white/80 border-white/[0.08]'
                    }`}
                  >
                    {src.label}
                  </button>
                );
              })}
            </div>

            {/* Row 2: Sort + Categories */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {klubSortPills.map((sp) => {
                const isSel = klubSort === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => {
                      setKlubFreshOffset(0);
                      setKlubSort(sp.id);
                    }}
                    className={`shrink-0 min-h-[34px] px-3 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                      isSel
                        ? 'bg-white text-black border-white'
                        : 'bg-[#121318] hover:bg-[#191B23] text-white/75 border-white/[0.08]'
                    }`}
                  >
                    {sp.label}
                  </button>
                );
              })}
              <span className="shrink-0 w-px h-4 bg-white/15 mx-0.5" aria-hidden="true" />
              {KLUBNICHKA_CATEGORIES.filter((c) => c.id !== 'filelist_xxx').map((cat) => {
                const isSel = klubCategory === cat.id && !klubSearchQuery.trim();
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setKlubFreshOffset(0);
                      setKlubCategory(cat.id);
                      setKlubSort(cat.defaultOrder);
                      if (klubSearchQuery) setKlubSearchQuery('');
                    }}
                    className={`shrink-0 min-h-[34px] px-3 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                      isSel
                        ? 'bg-rose-600 text-white border-rose-500'
                        : 'bg-[#121318] hover:bg-[#191B23] text-white/70 border-white/[0.08]'
                    }`}
                    style={isSel ? { color: '#ffffff' } : undefined}
                  >
                    {cat.labelRo}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 16:9 Klubnichka Video Grid */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                {klubSearchQuery.trim()
                  ? `Rezultate Klubnichka („${klubSearchQuery.trim()}”)`
                  : KLUBNICHKA_CATEGORIES.find((c) => c.id === klubCategory)?.labelRo || 'Klubnichka'}
              </h3>
              {!isLoadingKlub && klubItems.length > 0 && (
                <span className="text-xs text-white/45 tabular-nums">
                  {klubItems.length} clipuri
                </span>
              )}
            </div>

            {isLoadingKlub ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
                  <div
                    key={idx}
                    className="aspect-video rounded-2xl bg-[#121318] border border-white/[0.06] animate-pulse"
                  />
                ))}
              </div>
            ) : klubItems.length === 0 ? (
              <div className="rounded-2xl bg-[#121318] border border-white/[0.08] p-6 text-center text-sm text-white/60">
                Niciun clip găsit pentru sursa sau căutarea selectată.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                  {klubItems.map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => {
                        const mappedItem = mapKlubCardToCinemetaItem(card);
                        void sendCmd(
                          'open_vod',
                          { item: mappedItem, autoPlay: true },
                          `Trimis pe TV: ${card.title.slice(0, 40)}`
                        );
                      }}
                      className="group text-left rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] overflow-hidden active:scale-[0.99] transition cursor-pointer flex flex-col min-w-0"
                    >
                      <div className="relative w-full aspect-video bg-zinc-900 overflow-hidden">
                        {card.poster ? (
                          <img
                            src={card.poster}
                            alt={card.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-white/30">
                            <Film className="w-7 h-7" />
                          </div>
                        )}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30"
                        />
                        {/* Quality + Provider Badges Top-Left */}
                        <div className="absolute top-2 left-2 flex items-center gap-1">
                          {card.qualityBadge && (
                            <span
                              style={{
                                color: '#111217',
                                backgroundColor: '#E2BE74',
                              }}
                              className="px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none"
                            >
                              {card.qualityBadge}
                            </span>
                          )}
                          {card.providerBadge && (
                            <span
                              style={{
                                color: '#ffffff',
                                backgroundColor: 'rgba(0,0,0,0.75)',
                              }}
                              className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold leading-none"
                            >
                              {card.providerBadge}
                            </span>
                          )}
                        </div>
                        {/* Duration Top-Right */}
                        {card.durationText && (
                          <span
                            style={{
                              color: '#ffffff',
                              backgroundColor: 'rgba(0,0,0,0.78)',
                            }}
                            className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums leading-none"
                          >
                            {card.durationText}
                          </span>
                        )}
                        {/* Rating / Views Bottom-Left */}
                        {(card.rating || card.viewsFormatted) && (
                          <span
                            style={{
                              color: '#ffffff',
                              backgroundColor: 'rgba(0,0,0,0.72)',
                            }}
                            className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded-md text-[10px] font-medium tabular-nums leading-none"
                          >
                            {[card.rating ? `★ ${card.rating}` : '', card.viewsFormatted]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                        {/* Gold Play Pill Bottom-Right */}
                        <span
                          style={{
                            color: '#111217',
                            backgroundColor: '#E2BE74',
                          }}
                          className="absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center shadow-lg"
                        >
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        </span>
                      </div>
                      <div className="p-2.5 min-w-0 space-y-0.5">
                        <div className="text-xs font-semibold text-white line-clamp-2 leading-snug">
                          {card.title}
                        </div>
                        {card.subtitle && (
                          <div className="text-[11px] text-white/50 truncate">
                            {card.subtitle}
                          </div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>

                {klubHasMore && (
                  <button
                    type="button"
                    disabled={isLoadingMoreKlub}
                    onClick={handleLoadMoreKlub}
                    className="w-full min-h-[44px] rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] text-xs font-semibold text-white/85 inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isLoadingMoreKlub && <Loader2 className="w-4 h-4 animate-spin text-[#E2BE74]" />}
                    <span>
                      {isLoadingMoreKlub ? 'Se încarcă mai multe...' : 'Încarcă mai multe clipuri'}
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      );
    }

    // Tab 4: Live TV, Radio & Music (Surse Audio stays exclusively in the header Speaker icon & drawer)
    const liveSubTabs: Array<{ id: 'tv' | 'radio' | 'music'; label: string }> = [
      { id: 'tv', label: 'TV Live' },
      { id: 'radio', label: 'Radio Live' },
      { id: 'music', label: 'Muzică' },
    ];
    return (
      <div className="space-y-4">
        <div className="inline-flex rounded-full bg-[#121318] p-1 border border-white/[0.08] w-full">
          {liveSubTabs.map((sub) => (
            <button
              key={sub.id}
              type="button"
              data-remote-live-subtab={sub.id}
              onClick={() => setLiveSubTab(sub.id)}
              className={`flex-1 min-h-[40px] px-2 rounded-full text-xs font-semibold transition cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                liveSubTab === sub.id
                  ? 'bg-[#E2BE74] text-black'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              <span>{sub.label}</span>
              {sub.id === 'music' && activeMusic && liveSubTab !== 'music' && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#E2BE74] shrink-0" aria-hidden="true" />
              )}
              {sub.id === 'radio' && activeRadio && liveSubTab !== 'radio' && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#E2BE74] shrink-0" aria-hidden="true" />
              )}
            </button>
          ))}
        </div>

        {liveSubTab === 'tv' && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              {(['FAV', 'RO', 'RU', 'MD'] as const).map((reg) => (
                <button
                  key={reg}
                  type="button"
                  onClick={() => setTvRegion(reg)}
                  className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold border cursor-pointer ${
                    tvRegion === reg
                      ? 'bg-white text-black border-white'
                      : 'bg-[#121318] text-white/75 border-white/[0.08]'
                  }`}
                >
                  {reg === 'FAV' ? 'Favorite' : reg}
                </button>
              ))}
            </div>

            <input
              type="search"
              value={tvFilter}
              onChange={(e) => setTvFilter(e.target.value)}
              placeholder="Filtrează canale TV..."
              className="w-full min-h-[46px] px-4 rounded-2xl bg-[#121318] border border-white/[0.1] text-white placeholder:text-white/40 text-[16px] outline-none focus:border-[#E2BE74]"
            />

            {isLoadingTv ? (
              <div className="py-8 text-center text-sm text-white/55">Se încarcă canalele TV...</div>
            ) : (
              <div className="space-y-2">
                {filteredTvChannels.map((ch) => {
                  const epg = resolveChannelEpg(ch);
                  const epgPct = epg?.now ? getEpgProgressPercent(epg.now) : 0;
                  const isCurrent =
                    activeLiveTv?.id === ch.id ||
                    (activeLiveTv?.name || '').trim().toLowerCase() === ch.name.trim().toLowerCase();
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() =>
                        void sendCmd('play_tv_channel', { channel: ch }, `TV Live: ${ch.name}`)
                      }
                      className={`w-full text-left rounded-2xl p-3 flex items-center gap-3 border transition cursor-pointer min-w-0 ${
                        isCurrent
                          ? 'bg-[#E2BE74]/12 border-[#E2BE74]/40'
                          : 'bg-[#121318] hover:bg-[#191B23] border-white/[0.08]'
                      }`}
                    >
                      <RemoteTvLogo
                        name={ch.name}
                        logo={ch.logo}
                        epgIcon={epg?.icon}
                        imgClassName="w-11 h-11 rounded-xl object-contain bg-white/10 p-1.5 shrink-0 border border-white/10"
                        fallbackClassName="w-11 h-11 rounded-xl bg-[#1A1C24] flex items-center justify-center text-[#E2BE74] shrink-0 border border-white/[0.06]"
                        iconClassName="w-5 h-5"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-white truncate">{ch.name}</div>
                        <div className="text-xs text-white/55 truncate">
                          {epg?.now?.title || ch.group || 'Transmisiune live'}
                        </div>
                        {epg?.now && epg.now.stop > epg.now.start && (
                          <div data-remote-tv-list-progress="true" className="mt-1.5 flex items-center gap-2">
                            <div className="h-1.5 flex-1 rounded-full bg-white/10 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#E2BE74]"
                                style={{ width: `${Math.max(2, epgPct)}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-medium text-white/45 tabular-nums shrink-0">
                              {formatEpgTime(epg.now.start)}–{formatEpgTime(epg.now.stop)}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="w-9 h-9 rounded-full bg-white/[0.07] flex items-center justify-center text-[#E2BE74] shrink-0">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {liveSubTab === 'radio' && (
          <div className="space-y-3">
            {/* Radio Output Target Selector (TV vs Phantom Ultimate / Sonos Speakers) */}
            {onlineAudioZonesCount > 0 && (
              <div className="rounded-2xl p-2.5 bg-[#121318] border border-white/[0.08] space-y-2">
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/55 inline-flex items-center gap-1.5">
                    <Speaker className="w-3.5 h-3.5 text-[#E2BE74]" />
                    <span>Redă Radio pe</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsAudioZonesModalOpen(true)}
                    className="text-[11px] font-semibold text-[#E2BE74] hover:underline cursor-pointer"
                  >
                    Volum &amp; Grupuri
                  </button>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {audioZonesState.airplaySyncMemberIds.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        const primarySyncId = audioZonesState.airplaySyncMemberIds[0];
                        handleSelectAudioZone(primarySyncId);
                      }}
                      className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                        audioZonesState.airplaySyncMemberIds.includes(radioOutputZoneId)
                          ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                          : 'bg-[#E2BE74]/15 text-[#E2BE74] border-[#E2BE74]/40 hover:bg-[#E2BE74]/25'
                      }`}
                    >
                      <Speaker className="w-3.5 h-3.5" />
                      <span>
                        Grup Sync ({audioZonesState.airplaySyncMemberIds.length})
                      </span>
                    </button>
                  )}
                  {sortedRemoteDevices.length > 0 ? (
                    sortedRemoteDevices.map((dev) => {
                      const isPicked =
                        radioOutputZoneId === LOCAL_AUDIO_ZONE_ID &&
                        targetDevice?.deviceId === dev.deviceId;
                      return (
                        <button
                          key={`radio_dev_${dev.deviceId}`}
                          type="button"
                          onClick={() => {
                            selectRemoteTargetDevice(dev.deviceId);
                            setRadioOutputZoneId(LOCAL_AUDIO_ZONE_ID);
                            if (zoneRadioState?.playing) {
                              void handlePlayRadioStation(zoneRadioState.station, LOCAL_AUDIO_ZONE_ID);
                            } else {
                              showToast(`Radio: redare pe ${dev.deviceName}`);
                            }
                          }}
                          className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                            isPicked
                              ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                              : 'bg-white/[0.05] text-white/80 border-white/[0.08] hover:bg-white/[0.1]'
                          }`}
                        >
                          <DeviceGlyph kind={dev.deviceType} className="w-3.5 h-3.5" />
                          <span>{dev.deviceName}</span>
                        </button>
                      );
                    })
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        triggerSoftHaptic(8);
                        setRadioOutputZoneId(LOCAL_AUDIO_ZONE_ID);
                        setOpenSheet('devices');
                      }}
                      className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                        radioOutputZoneId === LOCAL_AUDIO_ZONE_ID
                          ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                          : 'bg-white/[0.05] text-white/80 border-white/[0.08] hover:bg-white/[0.1]'
                      }`}
                    >
                      <Tv className="w-3.5 h-3.5" />
                      <span>Alege TV / Laptop</span>
                    </button>
                  )}
                  {audioZonesState.zones
                    .filter((z) => z.online)
                    .map((z) => {
                      const isPicked = radioOutputZoneId === z.id;
                      return (
                        <button
                          key={z.id}
                          type="button"
                          onClick={() => {
                            handleSelectAudioZone(z.id);
                          }}
                          className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                            isPicked
                              ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                              : 'bg-white/[0.05] text-white/80 border-white/[0.08] hover:bg-white/[0.1]'
                          }`}
                        >
                          <Speaker className="w-3.5 h-3.5" />
                          <span>{z.name}</span>
                        </button>
                      );
                    })}
                </div>
                {radioOutputZoneId !== LOCAL_AUDIO_ZONE_ID && (() => {
                  const armedZone = audioZonesState.zones.find((z) => z.id === radioOutputZoneId);
                  if (!armedZone) return null;
                  return (
                    <div
                      data-remote-home-speaker-banner="true"
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-amber-500/12 border border-amber-400/30 text-[11px] text-amber-200"
                    >
                      <span className="truncate">
                        Boxă de acasă activă: <strong className="text-white">{armedZone.name}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setRadioOutputZoneId(LOCAL_AUDIO_ZONE_ID);
                          setActiveAudioZoneId(LOCAL_AUDIO_ZONE_ID);
                          showToast(`Radio: revin pe ${targetDevice?.deviceName || 'dispozitivul selectat'}`);
                        }}
                        className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-white font-semibold shrink-0 cursor-pointer"
                      >
                        Revino pe {targetDevice?.deviceName || 'Laptop / TV'}
                      </button>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Active Hardware Zone Radio Mini-Bar */}
            {zoneRadioState && (
              <div className="rounded-2xl p-3 bg-[#E2BE74]/12 border border-[#E2BE74]/35 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#E2BE74]/20 text-[#E2BE74] flex items-center justify-center shrink-0">
                  <Radio className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white truncate">
                    {zoneRadioState.station.name}
                  </div>
                  <div className="text-xs text-[#E2BE74] truncate">
                    {zoneRadioState.playing ? 'Redă live pe ' : 'Pauză pe '}
                    {zoneRadioState.zoneName}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleZoneRadioPlayback()}
                  aria-label={zoneRadioState.playing ? 'Pauză Radio' : 'Redă Radio'}
                  className="w-10 h-10 rounded-full bg-[#E2BE74] text-black flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition"
                >
                  {zoneRadioState.playing ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleStopZoneRadio()}
                  aria-label="Oprește Radio"
                  className="w-10 h-10 rounded-full bg-white/[0.09] hover:bg-white/[0.16] text-white/85 flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              {(['FAV', 'RO', 'RU', 'IT'] as const).map((reg) => (
                <button
                  key={reg}
                  type="button"
                  onClick={() => setRadioRegion(reg)}
                  className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold border cursor-pointer ${
                    radioRegion === reg
                      ? 'bg-white text-black border-white'
                      : 'bg-[#121318] text-white/75 border-white/[0.08]'
                  }`}
                >
                  {reg === 'FAV' ? 'Favorite' : reg}
                </button>
              ))}
            </div>

            <input
              type="search"
              value={radioFilter}
              onChange={(e) => setRadioFilter(e.target.value)}
              placeholder="Caută post radio sau melodie..."
              className="w-full min-h-[46px] px-4 rounded-2xl bg-[#121318] border border-white/[0.1] text-white placeholder:text-white/40 text-[16px] outline-none focus:border-[#E2BE74]"
            />

            {isLoadingRadio ? (
              <div className="py-8 text-center text-sm text-white/55">Se încarcă posturile Radio...</div>
            ) : (
              <div className="space-y-2">
                {filteredRadioStations.map((st) => {
                  const np = radioNowPlayingMap[st.stationuuid];
                  const isCurrent =
                    activeRadio?.stationuuid === st.stationuuid ||
                    (zoneRadioState?.playing &&
                      zoneRadioState.station.stationuuid === st.stationuuid);
                  const isStarting = startingRadioStationId === st.stationuuid;
                  return (
                    <button
                      key={st.stationuuid}
                      type="button"
                      disabled={Boolean(startingRadioStationId)}
                      onClick={() => void handlePlayRadioStation(st)}
                      className={`w-full text-left rounded-2xl p-3 flex items-center gap-3 border transition cursor-pointer min-w-0 disabled:opacity-70 ${
                        isCurrent
                          ? 'bg-[#E2BE74]/12 border-[#E2BE74]/40'
                          : 'bg-[#121318] hover:bg-[#191B23] border-white/[0.08]'
                      }`}
                    >
                      {st.favicon ? (
                        <img
                          src={st.favicon}
                          alt={st.name}
                          className="w-11 h-11 rounded-xl object-cover bg-white/10 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-[#1A1C24] flex items-center justify-center text-white/50 shrink-0">
                          <Radio className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-white truncate">{st.name}</div>
                        <div className="text-xs text-[#E2BE74]/90 truncate">
                          {np || st.country || 'Radio Live'}
                        </div>
                      </div>
                      <div className="w-9 h-9 rounded-full bg-white/[0.07] flex items-center justify-center text-[#E2BE74] shrink-0">
                        {isStarting ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {liveSubTab === 'music' && (
          <div className="space-y-3" data-remote-music-panel="true">
            {/* Music Output Target Selector (Selected Device vs Home LAN Speakers) */}
            {!audioZonesState.remoteNetwork && onlineAudioZonesCount > 0 && (
              <div className="rounded-2xl p-2.5 bg-[#121318] border border-white/[0.08] space-y-2">
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/55 inline-flex items-center gap-1.5">
                    <Speaker className="w-3.5 h-3.5 text-[#E2BE74]" />
                    <span>Redă Muzică pe</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsAudioZonesModalOpen(true)}
                    className="text-[11px] font-semibold text-[#E2BE74] hover:underline cursor-pointer"
                  >
                    Volum &amp; Grupuri
                  </button>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {audioZonesState.airplaySyncMemberIds.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        const primarySyncId = audioZonesState.airplaySyncMemberIds[0];
                        handleSelectAudioZone(primarySyncId);
                      }}
                      className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                        audioZonesState.airplaySyncMemberIds.includes(radioOutputZoneId)
                          ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                          : 'bg-[#E2BE74]/15 text-[#E2BE74] border-[#E2BE74]/40 hover:bg-[#E2BE74]/25'
                      }`}
                    >
                      <Speaker className="w-3.5 h-3.5" />
                      <span>
                        Grup Sync ({audioZonesState.airplaySyncMemberIds.length})
                      </span>
                    </button>
                  )}
                  {sortedRemoteDevices.map((dev) => {
                    const isPicked =
                      radioOutputZoneId === LOCAL_AUDIO_ZONE_ID &&
                      targetDevice?.deviceId === dev.deviceId;
                    return (
                      <button
                        key={`music_dev_${dev.deviceId}`}
                        type="button"
                        onClick={() => {
                          selectRemoteTargetDevice(dev.deviceId);
                          setRadioOutputZoneId(LOCAL_AUDIO_ZONE_ID);
                          showToast(`Muzică: redare pe ${dev.deviceName}`);
                        }}
                        className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                          isPicked
                            ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                            : 'bg-white/[0.05] text-white/80 border-white/[0.08] hover:bg-white/[0.1]'
                        }`}
                      >
                        <DeviceGlyph kind={dev.deviceType} className="w-3.5 h-3.5" />
                        <span>{dev.deviceName}</span>
                      </button>
                    );
                  })}
                  {audioZonesState.zones
                    .filter((z) => z.online)
                    .map((z) => {
                      const isPicked = radioOutputZoneId === z.id;
                      return (
                        <button
                          key={`music_zone_${z.id}`}
                          type="button"
                          onClick={() => {
                            handleSelectAudioZone(z.id);
                          }}
                          className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                            isPicked
                              ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                              : 'bg-white/[0.05] text-white/80 border-white/[0.08] hover:bg-white/[0.1]'
                          }`}
                        >
                          <Speaker className="w-3.5 h-3.5" />
                          <span>{z.name}</span>
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Music Category Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {(
                [
                  {
                    id: 'favorites',
                    label:
                      musicLikedTracks.length > 0
                        ? `Favorite (${musicLikedTracks.length})`
                        : 'Favorite',
                  },
                  {
                    id: 'recent',
                    label:
                      musicRecentTracks.length > 0
                        ? `Recente (${musicRecentTracks.length})`
                        : 'Recente',
                  },
                  { id: 'charts', label: 'Top Hituri' },
                ] as const
              ).map((mTab) => (
                <button
                  key={mTab.id}
                  type="button"
                  onClick={() => setMusicSubMode(mTab.id)}
                  className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold border shrink-0 cursor-pointer transition ${
                    musicSubMode === mTab.id && !musicFilter.trim()
                      ? 'bg-white text-black border-white'
                      : 'bg-[#121318] text-white/75 border-white/[0.08] hover:text-white'
                  }`}
                >
                  {mTab.label}
                </button>
              ))}
            </div>

            {/* Live Music Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={musicFilter}
                onChange={(e) => setMusicFilter(e.target.value)}
                placeholder="Caută melodie, artist sau album..."
                className="w-full min-h-[46px] pl-10 pr-10 rounded-2xl bg-[#121318] border border-white/[0.1] text-white placeholder:text-white/40 text-[16px] outline-none focus:border-[#E2BE74]"
              />
              {musicFilter && (
                <button
                  type="button"
                  aria-label="Șterge căutarea muzică"
                  onClick={() => setMusicFilter('')}
                  className="w-10 h-10 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center text-white/55 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {isLoadingMusic || isSearchingMusic ? (
              <div className="py-8 text-center text-sm text-white/55 inline-flex items-center justify-center gap-2 w-full">
                <Loader2 className="w-4 h-4 animate-spin text-[#E2BE74]" />
                <span>
                  {isSearchingMusic ? 'Caut melodii...' : 'Se încarcă biblioteca de muzică...'}
                </span>
              </div>
            ) : displayedMusicTracks.length === 0 ? (
              <div className="rounded-2xl bg-[#121318] border border-white/[0.08] p-6 text-center text-sm text-white/55">
                {musicFilter.trim()
                  ? `Nu am găsit melodii pentru „${musicFilter.trim()}”.`
                  : 'Nicio piesă încă în această listă. Caută orice melodie sau artist mai sus.'}
              </div>
            ) : (
              <div className="space-y-2">
                {displayedMusicTracks.map((trk) => {
                  const isCurrent = Boolean(
                    activeMusic &&
                      activeMusic.title?.toLowerCase().trim() === trk.title.toLowerCase().trim() &&
                      (!activeMusic.artist ||
                        activeMusic.artist.toLowerCase().trim() === trk.artist.toLowerCase().trim())
                  );
                  const isStarting = startingMusicTrackId === trk.id;
                  const coverUrl = proxyMusicCover(trk.coverSmall || trk.cover || '');
                  return (
                    <button
                      key={`${trk.id}_${trk.title}`}
                      type="button"
                      data-remote-music-row="true"
                      onClick={() => void handlePlayRemoteMusicTrack(trk)}
                      className={`w-full text-left rounded-2xl p-3 flex items-center gap-3 border transition cursor-pointer min-w-0 ${
                        isCurrent
                          ? 'bg-[#E2BE74]/12 border-[#E2BE74]/45'
                          : 'bg-[#121318] hover:bg-[#191B23] border-white/[0.08]'
                      }`}
                    >
                      {coverUrl ? (
                        <img
                          src={coverUrl}
                          alt={trk.title}
                          loading="lazy"
                          className="w-11 h-11 rounded-xl object-cover bg-[#1A1C24] shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-[#1A1C24] flex items-center justify-center text-white/50 shrink-0">
                          <Music className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-sm font-semibold text-white truncate">
                            {trk.title}
                          </span>
                          {isCurrent && (
                            <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-[#E2BE74] text-black text-[10px] font-bold">
                              Acum
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-white/60 truncate">
                          {trk.artist}
                          {trk.album && trk.album !== trk.title ? ` · ${trk.album}` : ''}
                        </div>
                      </div>
                      {trk.durationSec > 0 && (
                        <span className="text-[11px] text-white/45 tabular-nums shrink-0">
                          {formatRemoteTime(trk.durationSec)}
                        </span>
                      )}
                      <div className="w-9 h-9 rounded-full bg-white/[0.07] flex items-center justify-center text-[#E2BE74] shrink-0">
                        {isStarting ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  // Collapsible Categories Sidebar (Desktop left rail / Mobile slide-over drawer)
  const renderCategoriesSidebarContent = (closeOnPick: boolean) => {
    const pickLibraryCat = (
      cat: 'all' | 'series' | 'movies' | 'shows' | 'favorites'
    ) => {
      triggerSoftHaptic(8);
      setContinueCategory(cat);
      setContinueExpanded(false);
      setActiveTab('continue');
      if (closeOnPick) setIsSidebarOpen(false);
    };

    const pickAdult18Catalog = () => {
      triggerSoftHaptic(8);
      setAdultMediaFilter('all');
      setActiveTab('adult_18');
      if (closeOnPick) setIsSidebarOpen(false);
      window.scrollTo({ top: 0, behavior: 'auto' });
    };

    const pickBrowseCatalog = (secId: RemoteBrowseSectionId) => {
      triggerSoftHaptic(8);
      setSelectedCatalogSection(secId);
      setActiveTab('catalog');
      if (closeOnPick) setIsSidebarOpen(false);
      window.scrollTo({ top: 0, behavior: 'auto' });
    };

    const itemCls = (active: boolean) =>
      `w-full min-h-[40px] px-3 rounded-xl text-left text-xs font-medium flex items-center justify-between gap-2 transition cursor-pointer ${
        active
          ? 'bg-[#E2BE74] text-black font-semibold'
          : 'text-white/80 hover:bg-white/[0.08] hover:text-white'
      }`;

    return (
      <div className="space-y-4">
        <div className="space-y-1">
          <div className="px-3 pb-1 text-[11px] font-semibold text-white/45">
            Biblioteca ta
          </div>
          <button
            type="button"
            onClick={() => pickLibraryCat('all')}
            className={itemCls((activeTab === 'continue' || (isWideLayout && activeTab === 'remote')) && continueCategory === 'all')}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Recente & Toate</span>
            </span>
            <span className="text-[11px] opacity-70 tabular-nums">{continueItems.length}</span>
          </button>
          <button
            type="button"
            onClick={() => pickLibraryCat('series')}
            className={itemCls((activeTab === 'continue' || (isWideLayout && activeTab === 'remote')) && continueCategory === 'series')}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>Seriale</span>
            </span>
            <span className="text-[11px] opacity-70 tabular-nums">{continueBuckets.series.length}</span>
          </button>
          <button
            type="button"
            onClick={() => pickLibraryCat('movies')}
            className={itemCls((activeTab === 'continue' || (isWideLayout && activeTab === 'remote')) && continueCategory === 'movies')}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Film className="w-3.5 h-3.5 shrink-0" />
              <span>Filme</span>
            </span>
            <span className="text-[11px] opacity-70 tabular-nums">{continueBuckets.movies.length}</span>
          </button>
          <button
            type="button"
            onClick={() => pickLibraryCat('shows')}
            className={itemCls((activeTab === 'continue' || (isWideLayout && activeTab === 'remote')) && continueCategory === 'shows')}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Sparkle className="w-3.5 h-3.5 shrink-0" />
              <span>Emisiuni RU</span>
            </span>
            <span className="text-[11px] opacity-70 tabular-nums">{continueBuckets.shows.length}</span>
          </button>
          <button
            type="button"
            onClick={() => pickLibraryCat('favorites')}
            className={itemCls((activeTab === 'continue' || (isWideLayout && activeTab === 'remote')) && continueCategory === 'favorites')}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Heart className="w-3.5 h-3.5 shrink-0" />
              <span>Favorite</span>
            </span>
            <span className="text-[11px] opacity-70 tabular-nums">{savedItems.length}</span>
          </button>
        </div>

        <div className="h-px bg-white/[0.08]" />

        <div className="space-y-1">
          <div className="px-3 pb-1 text-[11px] font-semibold text-white/45">
            Catalog & Categorii
          </div>
          {(
            [
              { id: 'home', label: 'Acasă' },
              { id: 'movies', label: 'Filme' },
              { id: 'imdb', label: 'Top IMDb' },
              { id: 'series', label: 'Seriale' },
              { id: 'uhd_4k', label: '4K UHD' },
              { id: 'iedem_vod', label: 'Kinozal RU' },
              { id: 'ru_shows', label: 'Emisiuni RU' },
              { id: 'youtube', label: 'YouTube' },
            ] as const
          ).map((sec) => {
            const isSel = activeTab === 'catalog' && selectedCatalogSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                data-remote-sidebar-cat={sec.id}
                onClick={() => pickBrowseCatalog(sec.id)}
                className={itemCls(isSel)}
              >
                <span className="inline-flex items-center gap-2 truncate">
                  {sec.id === 'youtube' && (
                    <Youtube className={`w-3.5 h-3.5 shrink-0 ${isSel ? 'text-black' : 'text-red-500'}`} />
                  )}
                  <span className="truncate">{sec.label}</span>
                </span>
                <ChevronRight className={`w-3.5 h-3.5 shrink-0 ${isSel ? 'opacity-80' : 'opacity-45'}`} />
              </button>
            );
          })}
        </div>

        <div className="h-px bg-white/[0.08]" />

        <div className="space-y-1">
          <div className="px-3 pb-1 text-[11px] font-semibold text-white/45">
            Live & Audio
          </div>
          <button
            type="button"
            onClick={() => {
              setLiveSubTab('tv');
              setActiveTab('live');
              if (closeOnPick) setIsSidebarOpen(false);
            }}
            className={itemCls(activeTab === 'live' && liveSubTab === 'tv')}
          >
            <span className="inline-flex items-center gap-2">
              <Tv className="w-3.5 h-3.5 shrink-0" />
              <span>TV Live</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLiveSubTab('radio');
              setActiveTab('live');
              if (closeOnPick) setIsSidebarOpen(false);
            }}
            className={itemCls(activeTab === 'live' && liveSubTab === 'radio')}
          >
            <span className="inline-flex items-center gap-2">
              <Radio className="w-3.5 h-3.5 shrink-0" />
              <span>Radio Live</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLiveSubTab('music');
              setActiveTab('live');
              if (closeOnPick) setIsSidebarOpen(false);
            }}
            className={itemCls(activeTab === 'live' && liveSubTab === 'music')}
          >
            <span className="inline-flex items-center gap-2">
              <Music className="w-3.5 h-3.5 shrink-0" />
              <span>Muzică</span>
            </span>
            {activeMusic && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#E2BE74] shrink-0" aria-hidden="true" />
            )}
          </button>
          {!audioZonesState.remoteNetwork &&
            (audioZonesState.coreAvailable || onlineAudioZonesCount > 0) && (
              <button
                type="button"
                onClick={() => {
                  setIsAudioZonesModalOpen(true);
                  if (closeOnPick) setIsSidebarOpen(false);
                }}
                className={itemCls(isAudioZonesModalOpen)}
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Speaker className="w-3.5 h-3.5 shrink-0" />
                  <span>Surse Audio</span>
                </span>
                {onlineAudioZonesCount > 0 && (
                  <span className="text-[11px] opacity-70 tabular-nums">{onlineAudioZonesCount}</span>
                )}
              </button>
            )}
          <button
            type="button"
            onClick={() => {
              triggerSoftHaptic(10);
              window.dispatchEvent(new CustomEvent('aether:open-hifi'));
            }}
            className={itemCls(false)}
          >
            <span className="inline-flex items-center gap-2">
              <Headphones className="w-3.5 h-3.5 text-[#E2BE74] shrink-0" />
              <span>Filmio Hi-Fi</span>
            </span>
          </button>
        </div>

        {/* Discreet collapsible "Altele" menu hiding Cinema 18+ & Klubnichka by default */}
        {canAccessAdult18 && (
          <>
            <div className="h-px bg-white/[0.08]" />
            <div className="space-y-1">
              <button
                type="button"
                data-remote-others-toggle="true"
                aria-expanded={isOthersMenuOpen}
                onClick={() => {
                  triggerSoftHaptic(8);
                  setIsOthersMenuOpen((prev) => !prev);
                }}
                className={itemCls(
                  !isOthersMenuOpen && (activeTab === 'adult_18' || activeTab === 'klubnichka')
                )}
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Layers className="w-3.5 h-3.5 shrink-0 opacity-75" />
                  <span>Altele</span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 opacity-60 transition-transform duration-150 ${
                    isOthersMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isOthersMenuOpen && (
                <div className="pl-2 space-y-1 pt-0.5" data-remote-others-items="true">
                  <button
                    type="button"
                    onClick={pickAdult18Catalog}
                    className={itemCls(activeTab === 'adult_18')}
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <Flame
                        className={`w-3.5 h-3.5 shrink-0 ${
                          activeTab === 'adult_18' ? 'text-black' : 'text-rose-500'
                        }`}
                      />
                      <span>Cinema 18+</span>
                    </span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                        activeTab === 'adult_18'
                          ? 'bg-black/15 text-black'
                          : 'bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      18+
                    </span>
                  </button>
                  {canAccessKlubnichka && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerSoftHaptic(8);
                        setActiveTab('klubnichka');
                        if (closeOnPick) setIsSidebarOpen(false);
                        window.scrollTo({ top: 0, behavior: 'auto' });
                      }}
                      className={itemCls(activeTab === 'klubnichka')}
                    >
                      <span className="inline-flex items-center gap-2 truncate">
                        <Lock
                          className={`w-3.5 h-3.5 shrink-0 ${
                            activeTab === 'klubnichka' ? 'text-black' : 'text-rose-500'
                          }`}
                        />
                        <span>Klubnichka</span>
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                          activeTab === 'klubnichka'
                            ? 'bg-black/15 text-black'
                            : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        4K
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    );
  };

  const isFullPageCatalog =
    activeTab === 'catalog' || activeTab === 'adult_18' || activeTab === 'klubnichka';
  const isDeckDetachedWide = isWideLayout && (isFullPageCatalog || isMiniDetached || Boolean(pipWindow));
  const wideMaxWidthCls = isWideLayout ? 'max-w-[1440px]' : 'max-w-5xl';

  // Reusable Detachable Mini Player surface (used in Draggable Floating Card, Always-on-Top PiP Window, and /remote?mini=1 Popup)
  const renderMiniPlayerSurface = (variant: 'floating' | 'pip' | 'popup') => {
    const miniTitle = activeVod
      ? activeVod.name
      : activeLiveTv
        ? activeLiveTv.name
        : activeRadioInfo
          ? activeRadioInfo.title
          : activeMusic
            ? activeMusic.title
            : targetDevice?.deviceName || 'Smart TV';
    const miniSubtitle = activeVod
      ? activeVod.type === 'series' && activeVod.season && activeVod.episode
        ? formatRemoteVodEpisodeLabel(activeVod.season, activeVod.episode)
        : activeVod.year || 'Film'
      : activeLiveTv
        ? activeLiveTvEpg?.title || activeLiveTv.epgTitle || 'TV Live'
        : activeRadioInfo
          ? activeRadioInfo.hasSongInfo
            ? `${activeRadioInfo.artist} · ${activeRadioInfo.stationName}`
            : activeRadio?.zoneName
              ? `${activeRadio.paused ? 'Pauză pe ' : 'Redă pe '}${activeRadio.zoneName}`
              : activeRadioInfo.artist
          : activeMusic
            ? activeMusic.album
              ? `${activeMusic.artist} · ${activeMusic.album}`
              : activeMusic.artist
            : 'Pregătit pentru redare';
    const miniPoster =
      activeVod?.poster ||
      (activeLiveTv ? resolveSafeTvChannelLogo(activeLiveTv.name, activeLiveTv.logo) : '') ||
      activeRadioInfo?.coverUrl ||
      activeMusic?.artwork ||
      '';
    const miniIsPlaying = isPlayingAnything;
    const handleMiniPlayPause = () => {
      if (hardwareOnlyZoneId) {
        if (zoneRadioState) {
          void handleToggleZoneRadioPlayback();
        } else {
          void sendAudioZoneTransport(
            hardwareOnlyZoneId,
            miniIsPlaying ? 'pause' : 'play'
          ).catch(() => {});
        }
      } else if (
        !miniIsPlaying &&
        radioOutputZoneId !== LOCAL_AUDIO_ZONE_ID &&
        (activeRadio || activeMusic)
      ) {
        handleSelectAudioZone(radioOutputZoneId);
      } else {
        void sendCmd('play_pause');
      }
    };
    const handleMiniStop = () => {
      if (hardwareOnlyZoneId) {
        if (zoneRadioState) {
          void handleStopZoneRadio();
        } else {
          void sendAudioZoneTransport(hardwareOnlyZoneId, 'stop').catch(() => {});
        }
      } else {
        void sendCmd(activeRadio ? 'stop_radio' : 'close_player', undefined, 'Redare oprită');
      }
    };

    // Collapsed Floating Pill mode (in-page only)
    if (variant === 'floating' && isMiniCollapsed) {
      return (
        <div
          onPointerDown={handleMiniDragStart}
          onPointerMove={handleMiniDragMove}
          onPointerUp={handleMiniDragEnd}
          onPointerCancel={handleMiniDragEnd}
          style={{ touchAction: 'none' }}
          className="apple-liquid-glass rounded-full px-2.5 py-2 flex items-center gap-2.5 shadow-[0_20px_60px_rgba(0,0,0,0.72)] cursor-grab active:cursor-grabbing select-none max-w-[92vw]"
        >
          <GripHorizontal className="w-4 h-4 text-white/40 shrink-0" />
          {miniPoster ? (
            <img
              src={miniPoster}
              alt={miniTitle}
              className="w-9 h-9 rounded-full object-cover shrink-0 border border-white/15"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-[#1A1C24] border border-white/10 flex items-center justify-center text-[#E2BE74] shrink-0">
              <DeviceGlyph kind={targetDevice?.deviceType || 'tv'} className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0 max-w-[155px]">
            <div className="text-xs font-semibold text-white truncate">{miniTitle}</div>
            <div className="text-[11px] text-white/55 truncate tabular-nums">
              {activeVod ? formatRemoteTime(shownVodSec) : miniSubtitle}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              aria-label={miniIsPlaying ? 'Pauză' : 'Redă'}
              onClick={handleMiniPlayPause}
              className="w-9 h-9 rounded-full bg-[#E2BE74] hover:bg-[#ecd091] text-black flex items-center justify-center cursor-pointer active:scale-95 transition"
            >
              {miniIsPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              aria-label="Extinde Mini Player"
              title="Extinde Mini Player"
              onClick={() => setIsMiniCollapsed(false)}
              className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white flex items-center justify-center cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Reatașează în pagină"
              title="Reatașează"
              onClick={() => {
                setIsMiniDetached(false);
                setIsMiniCollapsed(false);
              }}
              className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/80 flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      );
    }

    const isWindowed = variant === 'pip' || variant === 'popup';

    return (
      <div
        data-mini-remote-card="true"
        className={`flex flex-col overflow-hidden ${
          isWindowed
            ? 'min-h-[100dvh] w-full bg-black text-white'
            : 'w-[356px] max-w-[calc(100vw-16px)] rounded-[28px] bg-[#121318]/95 backdrop-blur-2xl border border-white/[0.12] shadow-[0_24px_70px_rgba(0,0,0,0.78)]'
        }`}
      >
        {/* Mini Header / Drag Handle */}
        <div
          onPointerDown={variant === 'floating' ? handleMiniDragStart : undefined}
          onPointerMove={variant === 'floating' ? handleMiniDragMove : undefined}
          onPointerUp={variant === 'floating' ? handleMiniDragEnd : undefined}
          onPointerCancel={variant === 'floating' ? handleMiniDragEnd : undefined}
          style={variant === 'floating' ? { touchAction: 'none' } : undefined}
          className={`px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-white/[0.08] bg-white/[0.03] ${
            variant === 'floating' ? 'cursor-grab active:cursor-grabbing select-none' : ''
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {variant === 'floating' ? (
              <div className="inline-flex items-center gap-2 min-w-0">
                <GripHorizontal className="w-4 h-4 text-white/45 shrink-0" />
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    targetDevice ? 'bg-emerald-400' : 'bg-white/30'
                  }`}
                />
                <span className="text-xs font-semibold text-white truncate">
                  {targetDevice ? targetDevice.deviceName : 'Alege TV'}
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (variant === 'pip') {
                    window.focus();
                  }
                  setOpenSheet('devices');
                }}
                className="inline-flex items-center gap-1.5 min-w-0 text-left cursor-pointer hover:opacity-90"
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    targetDevice ? 'bg-emerald-400' : 'bg-white/30'
                  }`}
                />
                <span className="text-xs font-semibold text-white truncate">
                  {targetDevice ? targetDevice.deviceName : 'Alege TV'}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              aria-label="Surse Audio"
              title={
                onlineAudioZonesCount > 0
                  ? `Surse Audio (${onlineAudioZonesCount})`
                  : 'Surse Audio'
              }
              onClick={() => {
                if (variant === 'pip') window.focus();
                setIsAudioZonesModalOpen(true);
              }}
              className="h-8 px-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Speaker className="w-3.5 h-3.5 text-[#E2BE74]" />
              {onlineAudioZonesCount > 0 && (
                <span className="tabular-nums">{onlineAudioZonesCount}</span>
              )}
            </button>

            {variant === 'floating' ? (
              <>
                <button
                  type="button"
                  aria-label="Deschide în fereastră separată"
                  title="Fereastră separată (Always on Top / Popup)"
                  onClick={() => void handlePopoutMiniWindow()}
                  className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/85 flex items-center justify-center cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Minimizează în pastilă"
                  title="Minimizează"
                  onClick={() => setIsMiniCollapsed(true)}
                  className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/85 flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Reatașează telecomanda"
                  title="Reatașează în pagină"
                  onClick={() => {
                    setIsMiniDetached(false);
                    setIsMiniCollapsed(false);
                  }}
                  className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/85 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  aria-label={remoteTheme === 'dark' ? 'Mod Light' : 'Mod Dark'}
                  onClick={handleToggleRemoteTheme}
                  className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white flex items-center justify-center cursor-pointer"
                >
                  {remoteTheme === 'dark' ? (
                    <Sun className="w-3.5 h-3.5 text-[#E2BE74]" />
                  ) : (
                    <Moon className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Deschide telecomanda completă"
                  title="Deschide telecomanda completă"
                  onClick={() => {
                    if (variant === 'pip' && pipWindow) {
                      pipWindow.close();
                      setPipWindow(null);
                      window.focus();
                    } else if (window.opener && !window.opener.closed) {
                      window.opener.focus();
                      window.close();
                    } else {
                      window.location.href = '/remote';
                    }
                  }}
                  className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white flex items-center justify-center cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Mini Body */}
        <div className="p-3.5 space-y-3.5 flex-1">
          {/* Now Playing Compact Row */}
          <div className="flex items-center gap-3 min-w-0">
            {miniPoster ? (
              <img
                src={miniPoster}
                alt={miniTitle}
                className="w-14 h-20 rounded-2xl object-cover shrink-0 border border-white/10 shadow bg-zinc-900"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-[#1A1C24] border border-white/10 shrink-0 flex items-center justify-center text-[#E2BE74]">
                <DeviceGlyph kind={targetDevice?.deviceType || 'tv'} className="w-6 h-6" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#E2BE74]/15 text-[#E2BE74] border border-[#E2BE74]/25">
                  {activeVod
                    ? activeVod.paused
                      ? 'Pauză'
                      : 'Redă acum'
                    : activeLiveTv
                      ? 'TV Live'
                      : activeRadio || zoneRadioState
                        ? 'Radio Live'
                        : activeMusic
                          ? 'Muzică'
                          : 'Pregătit'}
                </span>
                {liveQualityBadge && (
                  activeVod ? (
                    <button
                      type="button"
                      data-remote-live-quality="true"
                      onClick={() => {
                        triggerSoftHaptic(8);
                        if (variant === 'pip') window.focus();
                        setOpenSheet('sources');
                      }}
                      title="Schimbă sursa și calitatea"
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border transition active:scale-95 cursor-pointer ${
                        isLiveQualityPremium
                          ? 'bg-[#E2BE74]/15 hover:bg-[#E2BE74]/25 text-[#E2BE74] border-[#E2BE74]/35'
                          : 'bg-white/[0.08] hover:bg-white/[0.15] text-white/85 border-white/[0.12]'
                      }`}
                    >
                      {liveQualityBadge}
                    </button>
                  ) : (
                    <span
                      data-remote-live-quality="true"
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                        isLiveQualityPremium
                          ? 'bg-[#E2BE74]/15 text-[#E2BE74] border-[#E2BE74]/35'
                          : 'bg-white/[0.08] text-white/85 border-white/[0.12]'
                      }`}
                    >
                      {liveQualityBadge}
                    </span>
                  )
                )}
              </div>
              <div className="text-[16px] font-semibold text-white truncate leading-tight">
                {miniTitle}
              </div>
              <div className="text-xs text-white/60 truncate">{miniSubtitle}</div>
            </div>
          </div>

          {/* Live Scrubber (when VOD active) */}
          {activeVod && (
            <div className="space-y-1">
              <input
                type="range"
                aria-label="Poziție redare mini player"
                min={0}
                max={Math.max(1, activeVod.duration || 1)}
                value={Math.min(Math.max(0, shownVodSec), Math.max(1, activeVod.duration || 1))}
                onChange={(e) => setScrubSec(Number(e.target.value))}
                onPointerUp={() => {
                  if (scrubSec !== null) {
                    const target = scrubSec;
                    setScrubSec(null);
                    setLiveTickSec(target);
                    void sendCmd('seek_to', { seconds: target });
                  }
                }}
                className="w-full h-1.5 rounded-full appearance-none cursor-pointer accent-[#E2BE74]"
                style={{
                  background: `linear-gradient(to right, #E2BE74 0%, #E2BE74 ${shownVodPct}%, rgba(255,255,255,0.14) ${shownVodPct}%, rgba(255,255,255,0.14) 100%)`,
                }}
              />
              <div className="flex items-center justify-between text-[11px] font-medium text-white/55 tabular-nums">
                <span>{formatRemoteTime(shownVodSec)}</span>
                <span>
                  {activeVod.duration > 0
                    ? `-${formatRemoteTime(Math.max(0, activeVod.duration - shownVodSec))}`
                    : 'Live'}
                </span>
              </div>
            </div>
          )}

          {activeVod?.hasSkipIntro && (
            <button
              type="button"
              onClick={() => void sendCmd('skip_intro', undefined, 'Sărit peste intro')}
              className="w-full min-h-[38px] rounded-xl bg-white text-black hover:bg-white/90 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{activeVod.skipIntroLabel || 'Sari peste intro'}</span>
            </button>
          )}

          {/* Core Transport Controls */}
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              aria-label={
                activeRadio
                  ? 'Post anterior'
                  : activeMusic
                    ? 'Piesa anterioară'
                    : activeLiveTv
                      ? 'Canal anterior'
                      : 'Anterior'
              }
              onClick={() => {
                if (activeRadio) {
                  handleStepRadioStation(-1);
                } else if (activeMusic) {
                  void sendCmd('music_transport', { action: 'prev' }, 'Piesa anterioară');
                } else if (activeLiveTv) {
                  void sendCmd('tv_channel_step', { delta: -1 });
                } else {
                  void sendCmd(
                    activeVod?.type === 'series' ? 'prev_episode' : 'seek_by',
                    activeVod?.type === 'series' ? undefined : { deltaSec: -30 },
                    activeVod?.type === 'series' ? 'Episodul anterior' : '-30s'
                  );
                }
              }}
              className="w-10 h-10 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-white/85 flex items-center justify-center active:scale-95 transition cursor-pointer"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Înapoi 15 secunde"
              onClick={() => void sendCmd('seek_by', { deltaSec: -15 }, '-15s')}
              className="w-11 h-11 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-white flex items-center justify-center active:scale-95 transition cursor-pointer"
            >
              <RotateCcw className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              aria-label={miniIsPlaying ? 'Pauză' : 'Redă'}
              onClick={handleMiniPlayPause}
              className="w-14 h-14 rounded-full bg-[#E2BE74] hover:bg-[#ecd091] text-black flex items-center justify-center shadow-[0_8px_28px_rgba(226,190,116,0.35)] active:scale-95 transition cursor-pointer"
            >
              {miniIsPlaying ? (
                <Pause className="w-6 h-6 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              aria-label="Înainte 15 secunde"
              onClick={() => void sendCmd('seek_by', { deltaSec: 15 }, '+15s')}
              className="w-11 h-11 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-white flex items-center justify-center active:scale-95 transition cursor-pointer"
            >
              <RotateCw className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              aria-label={
                activeRadio
                  ? 'Post următor'
                  : activeMusic
                    ? 'Piesa următoare'
                    : activeLiveTv
                      ? 'Canal următor'
                      : 'Următor'
              }
              onClick={() => {
                if (activeRadio) {
                  handleStepRadioStation(1);
                } else if (activeMusic) {
                  void sendCmd('music_transport', { action: 'next' }, 'Piesa următoare');
                } else if (activeLiveTv) {
                  void sendCmd('tv_channel_step', { delta: 1 });
                } else {
                  void sendCmd(
                    activeVod?.type === 'series' ? 'next_episode' : 'seek_by',
                    activeVod?.type === 'series' ? undefined : { deltaSec: 30 },
                    activeVod?.type === 'series' ? 'Episodul următor' : '+30s'
                  );
                }
              }}
              className="w-10 h-10 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-white/85 flex items-center justify-center active:scale-95 transition cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          {/* Quick Controls Grid */}
          <div className="grid grid-cols-2 gap-1.5">
            {activeVod?.type === 'series' && (
              <button
                type="button"
                onClick={() => {
                  if (variant === 'pip') window.focus();
                  setOpenSheet('episodes');
                }}
                className="min-h-[38px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 border border-white/[0.07] cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-[#E2BE74]" />
                <span>
                  Episoade
                  {activeVod.season && activeVod.episode
                    ? ` · S${activeVod.season}:E${activeVod.episode}`
                    : ''}
                </span>
              </button>
            )}
            {activeVod && (
              <button
                type="button"
                onClick={() => {
                  if (variant === 'pip') window.focus();
                  setOpenSheet('subtitles');
                }}
                className="min-h-[38px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 border border-white/[0.07] cursor-pointer"
              >
                <Subtitles className="w-3.5 h-3.5 text-[#E2BE74]" />
                <span>Subtitrări</span>
              </button>
            )}
            {activeVod && (
              <button
                type="button"
                onClick={() => {
                  if (variant === 'pip') window.focus();
                  setOpenSheet('audio');
                }}
                className="min-h-[38px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 border border-white/[0.07] cursor-pointer"
              >
                <AudioLines className="w-3.5 h-3.5 text-[#E2BE74]" />
                <span>Audio</span>
              </button>
            )}
            {activeVod && (
              <button
                type="button"
                onClick={() => {
                  if (variant === 'pip') window.focus();
                  setOpenSheet('sources');
                }}
                className="min-h-[38px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 border border-white/[0.07] cursor-pointer"
              >
                <Server className="w-3.5 h-3.5 text-[#E2BE74]" />
                <span>Sursă</span>
              </button>
            )}
            {activeVod && (
              <button
                type="button"
                onClick={() =>
                  void sendCmd(
                    'what_did_they_say',
                    { seconds: 10, durationSec: 15 },
                    '„Ce a zis?” · -10s + Sub 15s'
                  )
                }
                className="min-h-[38px] px-3 rounded-xl bg-[#E2BE74]/14 hover:bg-[#E2BE74]/22 text-[#E2BE74] text-xs font-semibold inline-flex items-center justify-center gap-1.5 border border-[#E2BE74]/30 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Ce a zis?</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsMiniDpadOpen((p) => !p)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 border cursor-pointer ${
                isMiniDpadOpen
                  ? 'bg-[#E2BE74]/18 text-[#E2BE74] border-[#E2BE74]/40'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-white border-white/[0.07]'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5 text-[#E2BE74]" />
              <span>{isMiniDpadOpen ? 'Ascunde Săgeți' : 'Săgeți TV'}</span>
            </button>
            <button
              type="button"
              onClick={handleMiniStop}
              className={`min-h-[38px] px-3 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-300 text-xs font-medium inline-flex items-center justify-center gap-1.5 border border-rose-400/20 cursor-pointer ${
                activeVod && activeVod.type !== 'series' ? 'col-span-2' : ''
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>Oprește</span>
            </button>
          </div>

          {/* Compact Utility Row: Back, Home, Vol-, Mute, Vol+ */}
          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              aria-label="Înapoi"
              onClick={() => void sendCmd('dpad', { key: 'back' })}
              className="min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white/90 flex items-center justify-center border border-white/[0.07] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Acasă TV"
              onClick={() => void sendCmd('dpad', { key: 'home' }, 'Acasă pe TV')}
              className="min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white/90 flex items-center justify-center border border-white/[0.07] cursor-pointer"
            >
              <Home className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label={cardVolumeTargetZone ? `Volum minus (${cardVolumeTargetZone.name})` : 'Volum minus'}
              title={cardVolumeTargetZone ? `${cardVolumeTargetZone.name} (${cardVolumeTargetZone.volume}%)` : 'Volum minus'}
              onClick={() => handleCardVolumeStep(-4)}
              className="min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white/90 flex items-center justify-center border border-white/[0.07] cursor-pointer"
            >
              <Volume1 className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label={cardVolumeTargetZone ? `Mut (${cardVolumeTargetZone.name} · ${cardVolumeTargetZone.volume}%)` : 'Mut'}
              title={cardVolumeTargetZone ? `${cardVolumeTargetZone.name} (${cardVolumeTargetZone.muted ? 'Mut' : `${cardVolumeTargetZone.volume}%`})` : 'Mut'}
              onClick={handleCardVolumeMuteToggle}
              className={`min-h-[38px] px-1 rounded-xl flex items-center justify-center gap-1 border cursor-pointer ${
                isCardVolumeMuted
                  ? 'bg-red-500/20 text-red-300 border-red-400/30'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/90 border-white/[0.07]'
              }`}
            >
              <VolumeX className="w-3.5 h-3.5 shrink-0" />
              {cardVolumeTargetZone && (
                <span className="text-[11px] font-semibold tabular-nums leading-none">
                  {isCardVolumeMuted ? 'Mut' : `${cardVolumeTargetZone.volume}%`}
                </span>
              )}
            </button>
            <button
              type="button"
              aria-label={cardVolumeTargetZone ? `Volum plus (${cardVolumeTargetZone.name})` : 'Volum plus'}
              title={cardVolumeTargetZone ? `${cardVolumeTargetZone.name} (${cardVolumeTargetZone.volume}%)` : 'Volum plus'}
              onClick={() => handleCardVolumeStep(4)}
              className="min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white/90 flex items-center justify-center border border-white/[0.07] cursor-pointer"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>

          {/* Expandable Compact D-Pad inside Mini Player */}
          {isMiniDpadOpen && (
            <div className="pt-1 border-t border-white/[0.08]">
              <div className="grid grid-cols-3 gap-1.5 max-w-[190px] mx-auto">
                <div />
                <button
                  type="button"
                  aria-label="Sus"
                  onClick={() => void sendCmd('dpad', { key: 'up' })}
                  className="h-10 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronUp className="w-5 h-5" />
                </button>
                <div />
                <button
                  type="button"
                  aria-label="Stânga"
                  onClick={() => void sendCmd('dpad', { key: 'left' })}
                  className="h-10 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="OK"
                  onClick={() => void sendCmd('dpad', { key: 'ok' })}
                  className="h-10 rounded-xl bg-white text-black font-bold text-xs flex items-center justify-center cursor-pointer"
                >
                  OK
                </button>
                <button
                  type="button"
                  aria-label="Dreapta"
                  onClick={() => void sendCmd('dpad', { key: 'right' })}
                  className="h-10 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
                <div />
                <button
                  type="button"
                  aria-label="Jos"
                  onClick={() => void sendCmd('dpad', { key: 'down' })}
                  className="h-10 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronDown className="w-5 h-5" />
                </button>
                <div />
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const hasAnyActiveMedia = Boolean(
    activeVod || activeLiveTv || activeRadio || activeMusic
  );
  const showNarrowPersistentPlayer = Boolean(
    !isWideLayout &&
      activeTab !== 'remote' &&
      !isMiniDetached &&
      (hasAnyActiveMedia || targetDevice)
  );

  return (
    <div
      data-remote-theme={remoteTheme}
      className="filmio-remote-root min-h-[100dvh] w-full max-w-[100vw] overflow-x-clip bg-black text-white flex flex-col transition-colors duration-200"
    >
      {!isRemoteAccessUnlocked ? (
        <main
          data-remote-pin-gate="true"
          className="flex-1 flex flex-col items-center justify-center px-5 py-8"
          style={{
            paddingTop: 'max(2rem, env(safe-area-inset-top))',
            paddingBottom: 'max(2rem, env(safe-area-inset-bottom))',
          }}
        >
          <div className="w-full max-w-[400px] rounded-[30px] bg-[#121318] border border-white/[0.1] p-6 sm:p-7 shadow-[0_24px_64px_rgba(0,0,0,0.75)] space-y-6">
            <div className="flex flex-col items-center text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-[#E2BE74]/16 border border-[#E2BE74]/35 text-[#E2BE74] flex items-center justify-center shadow-lg">
                <Lock className="w-5 h-5" />
              </div>
              <h1 className="text-xl font-bold text-white tracking-tight">
                {gateSelectedProfile ? `PIN · ${gateSelectedProfile.name}` : 'Filmio Remote'}
              </h1>
              <p className="text-xs text-white/60 leading-relaxed max-w-[280px]">
                {gateSelectedProfile
                  ? 'Introdu codul PIN din 4 cifre pentru a debloca telecomanda pe acest dispozitiv.'
                  : 'Alege profilul tău. La prima conectare de pe un dispozitiv nou, conturile protejate cer PIN.'}
              </p>
            </div>

            {gateSelectedProfile ? (
              <div className="space-y-5 text-center" data-remote-pin-gate-pad="true">
                <div className="flex items-center justify-center gap-2.5">
                  {gateSelectedProfile.avatarUrl ? (
                    <img
                      src={gateSelectedProfile.avatarUrl}
                      alt={gateSelectedProfile.name}
                      className="w-10 h-10 rounded-full object-cover border border-[#E2BE74]/50"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-[#E2BE74] text-black font-bold flex items-center justify-center">
                      {gateSelectedProfile.name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <span className="text-sm font-semibold text-white">
                    {gateSelectedProfile.name}
                  </span>
                </div>

                <div className="flex justify-center gap-3.5 py-1" aria-label="Cod PIN">
                  {[0, 1, 2, 3].map((i) => (
                    <span
                      key={i}
                      className={`w-4 h-4 rounded-full border transition-all ${
                        gatePinDraft.length > i
                          ? 'bg-[#E2BE74] border-[#E2BE74] scale-110'
                          : 'border-white/30 bg-white/[0.04]'
                      }`}
                    />
                  ))}
                </div>

                {gatePinError && (
                  <p
                    data-remote-pin-gate-error="true"
                    className="text-xs font-semibold text-red-400"
                  >
                    {gatePinError}
                  </p>
                )}

                <div className="grid grid-cols-3 gap-2.5 max-w-[264px] mx-auto">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, idx) =>
                    k === '' ? (
                      <div key={idx} />
                    ) : (
                      <button
                        key={k}
                        type="button"
                        data-remote-pin-key={k}
                        onClick={() => {
                          if (k === '⌫') setGatePinDraft((p) => p.slice(0, -1));
                          else handleGatePinDigit(k);
                        }}
                        style={{ touchAction: 'manipulation' }}
                        className="h-14 rounded-2xl bg-white/[0.09] hover:bg-white/[0.17] active:scale-95 text-lg font-semibold text-white border border-white/[0.08] transition cursor-pointer tabular-nums"
                      >
                        {k}
                      </button>
                    )
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setGateSelectedProfileId(null);
                    setGatePinDraft('');
                    setGatePinError('');
                  }}
                  style={{ touchAction: 'manipulation' }}
                  className="min-h-[40px] px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-white/75 hover:text-white inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Alege alt profil</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5" data-remote-pin-gate-profiles="true">
                {profiles.map((prof) => {
                  const hasPin = Boolean(prof.pin && String(prof.pin).trim());
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      data-remote-gate-profile={prof.id}
                      onClick={() => handleGatePickProfile(prof)}
                      style={{ touchAction: 'manipulation' }}
                      className="w-full text-left rounded-2xl p-3.5 flex items-center gap-3.5 bg-white/[0.06] hover:bg-white/[0.12] active:scale-[0.99] border border-white/[0.1] transition cursor-pointer"
                    >
                      {prof.avatarUrl ? (
                        <img
                          src={prof.avatarUrl}
                          alt={prof.name}
                          className="w-12 h-12 rounded-full object-cover shrink-0 border border-white/20"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-[#E2BE74] text-black font-bold text-base flex items-center justify-center shrink-0">
                          {prof.name.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[15px] font-semibold text-white truncate">
                          {prof.name}
                        </div>
                        <div className="text-xs text-white/55">
                          {hasPin ? 'Protejat cu PIN (4 cifre)' : 'Acces direct fără PIN'}
                        </div>
                      </div>
                      {hasPin ? (
                        <Lock className="w-4 h-4 text-[#E2BE74] shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      ) : isMiniPopupMode ? (
        renderMiniPlayerSurface('popup')
      ) : (
        <>
          {/* Floating Liquid Glass Top Header — Exact same outer horizontal gutter & max-width as sidebar/main containers */}
          <header
        data-remote-header="true"
        className="sticky top-0 z-30 w-full px-3.5 pt-2 pb-2.5"
        style={{
          paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
          background:
            remoteTheme === 'light'
              ? 'linear-gradient(to bottom, rgba(243,243,247,0.96) 0%, rgba(243,243,247,0.88) 84%, rgba(243,243,247,0) 100%)'
              : 'linear-gradient(to bottom, rgba(0,0,0,0.96) 0%, rgba(0,0,0,0.88) 84%, rgba(0,0,0,0) 100%)',
        }}
      >
        <div
          data-remote-header-bar="true"
          className={`w-full ${wideMaxWidthCls} mx-auto apple-liquid-glass rounded-full px-2.5 py-2 xl:px-2 xl:py-1.5 flex items-center justify-between gap-1.5 transition-[max-width] duration-200`}
        >
          {/* Left Cluster: Collapsible Sidebar Toggle + Profile Selector Pill */}
          <div className="flex items-center gap-1 min-w-0 shrink">
            <button
              type="button"
              aria-label={isSidebarOpen ? 'Ascunde categoriile' : 'Afișează categoriile'}
              title={isSidebarOpen ? 'Ascunde categorii' : 'Categorii'}
              onClick={toggleRemoteSidebar}
              className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-white flex items-center justify-center transition cursor-pointer shrink-0"
            >
              {isSidebarOpen ? (
                <PanelLeftClose className="w-[18px] h-[18px] text-[#E2BE74]" />
              ) : (
                <PanelLeft className="w-[18px] h-[18px]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setOpenSheet('profiles')}
              className="min-h-[44px] pl-1.5 pr-2 rounded-full hover:bg-white/10 inline-flex items-center gap-1.5 sm:gap-2 transition cursor-pointer min-w-0 shrink"
            >
              {activeProfile?.avatarUrl ? (
                <img
                  src={activeProfile.avatarUrl}
                  alt={activeProfile.name}
                  className="w-8 h-8 rounded-full object-cover shrink-0 border border-white/20"
                />
              ) : (
                <span className="w-8 h-8 rounded-full bg-[#E2BE74] text-black font-bold text-xs flex items-center justify-center shrink-0">
                  {(activeProfile?.name || 'J').slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="text-sm font-semibold text-white truncate max-w-[64px] sm:max-w-[116px]">
                {activeProfile?.name || 'JEKA'}
              </span>
              <ChevronDown className="w-4 h-4 text-white/55 shrink-0" />
            </button>
          </div>

          {/* Center Inline Content Search Bar (iPad & Desktop) */}
          <div className="hidden sm:flex items-center relative flex-1 min-w-[160px] max-w-[440px] mx-1 lg:mx-2">
            {isSearching ? (
              <Loader2 className="w-4 h-4 text-[#E2BE74] animate-spin absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            ) : (
              <Search className="w-4 h-4 text-white/50 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            )}
            <input
              ref={headerSearchDesktopInputRef}
              type="search"
              data-remote-header-search="true"
              aria-label="Caută conținut"
              value={searchQuery}
              onChange={(e) => handleHeaderSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchQuery.trim().length > 0) {
                  setActiveTab('search');
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  handleHeaderSearchClear();
                  e.currentTarget.blur();
                }
              }}
              placeholder="Caută filme, seriale..."
              className="w-full h-11 min-h-[44px] pl-10 pr-10 rounded-full bg-white/[0.08] border border-white/[0.1] focus:border-[#E2BE74]/70 focus:bg-white/[0.12] text-white placeholder:text-white/45 text-[16px] outline-none transition"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Șterge căutarea"
                onClick={handleHeaderSearchClear}
                className="w-10 h-10 absolute right-0.5 top-1/2 -translate-y-1/2 rounded-full flex items-center justify-center text-white/55 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Right Action Cluster: Device Selector + Audio Sources + Mini PiP + Dark/Light + Fullscreen */}
          <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink-0">
            <button
              type="button"
              data-remote-device-picker="true"
              aria-label={targetDevice ? `Sursă activă: ${targetDevice.deviceName} (apasă pentru schimbare)` : 'Alege TV sau Laptop'}
              title={targetDevice ? `Sursă activă: ${targetDevice.deviceName}` : 'Alege sursa (TV / Laptop / iPad)'}
              onClick={() => setOpenSheet('devices')}
              className="relative w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-white inline-flex items-center justify-center transition cursor-pointer shrink-0"
            >
              <DeviceGlyph
                kind={targetDevice?.deviceType || 'tv'}
                className="w-[18px] h-[18px] text-[#E2BE74] shrink-0"
              />
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full shrink-0 absolute top-2 right-2 ${
                  targetDevice
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                    : 'bg-white/30'
                }`}
              />
            </button>

            {!audioZonesState.remoteNetwork &&
              (audioZonesState.coreAvailable || onlineAudioZonesCount > 0) && (
                <button
                  type="button"
                  data-remote-audio-zones-btn="true"
                  aria-label="Surse Audio"
                  title={
                    activeHardwareAudioZone
                      ? `Ieșire audio: ${activeHardwareAudioZone.name}`
                      : 'Surse Audio (Sonos / Devialet)'
                  }
                  onClick={() => {
                    triggerSoftHaptic(10);
                    setIsAudioZonesModalOpen(true);
                  }}
                  className="relative w-11 h-11 min-h-[44px] min-w-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-white inline-flex items-center justify-center transition cursor-pointer shrink-0"
                >
                  <Speaker className="w-[18px] h-[18px] text-[#E2BE74] shrink-0" />
                  {(activeHardwareAudioZone || onlineAudioZonesCount > 0) && (
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 absolute top-2 right-2 ${
                        activeHardwareAudioZone ? 'bg-[#E2BE74]' : 'bg-emerald-400'
                      }`}
                    />
                  )}
                </button>
              )}

            {canInstallRemotePwa && (
              <button
                type="button"
                aria-label="Instalează aplicația Filmio Remote"
                title="Instalează Filmio Remote ca aplicație"
                onClick={() => void handleInstallRemotePwa()}
                style={{ touchAction: 'manipulation' }}
                className="min-h-[44px] px-3 rounded-full bg-[#E2BE74] hover:bg-[#ecd091] active:scale-95 text-black text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 whitespace-nowrap shadow-sm"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline">Instalează</span>
              </button>
            )}

            <button
              type="button"
              aria-label="Detașează Mini Player în fereastră separată"
              title="Detașează Mini Player (fereastră separată)"
              onClick={() => void handlePopoutMiniWindow()}
              className={`hidden sm:flex w-11 h-11 min-w-[44px] min-h-[44px] rounded-full active:scale-95 items-center justify-center transition cursor-pointer shrink-0 ${
                pipWindow || isMiniDetached
                  ? 'bg-[#E2BE74] text-black shadow'
                  : 'bg-white/[0.07] hover:bg-white/[0.14] text-white'
              }`}
            >
              <PictureInPicture2 className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              data-remote-header-refresh="true"
              aria-label="Reîmprospătează progresul și conexiunea live"
              title="Sincronizează live (TV, progres, boxe)"
              onClick={handleManualFullSync}
              style={{ touchAction: 'manipulation' }}
              className="w-10 h-10 sm:w-11 sm:h-11 min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-white flex items-center justify-center transition cursor-pointer shrink-0"
            >
              <RefreshCw
                className={`w-[17px] h-[17px] sm:w-[18px] sm:h-[18px] ${
                  isRefreshingDevices || isLoadingLibrary ? 'animate-spin text-[#E2BE74]' : ''
                }`}
              />
            </button>

            <button
              type="button"
              aria-label={remoteTheme === 'dark' ? 'Comută pe modul Light' : 'Comută pe modul Dark'}
              title={remoteTheme === 'dark' ? 'Mod Light' : 'Mod Dark'}
              onClick={handleToggleRemoteTheme}
              className="w-10 h-10 sm:w-11 sm:h-11 min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-white flex items-center justify-center transition cursor-pointer shrink-0"
            >
              {remoteTheme === 'dark' ? (
                <Sun className="w-[18px] h-[18px] text-[#E2BE74]" />
              ) : (
                <Moon className="w-[18px] h-[18px]" />
              )}
            </button>

            <button
              type="button"
              aria-label={isFullscreen ? 'Ieși din Fullscreen' : 'Ecran complet (Fullscreen)'}
              title={isFullscreen ? 'Ieși din Fullscreen' : 'Fullscreen'}
              onClick={handleToggleFullscreen}
              className="w-10 h-10 sm:w-11 sm:h-11 min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-white flex items-center justify-center transition cursor-pointer shrink-0"
            >
              {isFullscreen ? (
                <Minimize2 className="w-[18px] h-[18px]" />
              ) : (
                <Maximize2 className="w-[18px] h-[18px]" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area — Single DOM render with Sticky Collapsible Categories Sidebar & Full-Width Catalog Pages */}
      <main
        className="flex-1 w-full px-3.5 pt-2"
        style={{
          paddingBottom: 'calc(6.5rem + env(safe-area-inset-bottom))',
        }}
      >
        <div
          data-remote-page-container="true"
          className={`w-full ${wideMaxWidthCls} mx-auto transition-[max-width] duration-200`}
        >
        {/* Scrollable Top Now Playing Card (Mobile / Narrow Window < 1024px) — Scrolls naturally UP with page so cards NEVER pass underneath it */}
        {!isWideLayout && showNarrowPersistentPlayer && (() => {
          const barCover =
            (activeVod ? resolveSafeVodPosterUrl(activeVod) || activeVod.poster : '') ||
            activeRadioInfo?.coverUrl ||
            activeMusic?.artwork ||
            (activeLiveTv ? resolveSafeTvChannelLogo(activeLiveTv.name, activeLiveTv.logo) : '') ||
            '';
          const barTitle = activeVod
            ? activeVod.name
            : activeLiveTv
              ? activeLiveTv.name
              : activeRadioInfo
                ? activeRadioInfo.title
                : activeMusic
                  ? activeMusic.title
                  : targetDevice?.deviceName || 'Smart TV';
          const barSubtitle = activeVod
            ? activeVod.type === 'series' && activeVod.season && activeVod.episode
              ? formatRemoteVodEpisodeLabel(
                  activeVod.season,
                  activeVod.episode,
                  activeVod.releasedCount,
                  activeVod.totalCount
                )
              : activeVod.year || 'Film'
            : activeLiveTv
              ? activeLiveTvEpg?.title || activeLiveTv.epgTitle || ''
              : activeRadioInfo
                ? activeRadioInfo.hasSongInfo
                  ? `${activeRadioInfo.artist} · ${activeRadioInfo.stationName}`
                  : activeRadio?.zoneName
                    ? `${activeRadioInfo.stationName} · ${activeRadio.zoneName}`
                    : activeRadioInfo.artist
                : activeMusic
                  ? activeMusic.zoneName
                    ? `${activeMusic.artist} · ${activeMusic.zoneName}`
                    : activeMusic.artist
                  : 'Pregătit · Deschide Telecomandă';
          const barProgressPct = activeVod
            ? shownVodPct
            : activeLiveTv && activeLiveTvEpg?.hasWindow
              ? activeLiveTvEpg.progressPct
              : activeMusic && musicDuration > 0
                ? shownMusicPct
                : 0;
          const hasBarProgress = Boolean(
            (activeVod && activeVod.duration > 0) ||
              (activeLiveTv && activeLiveTvEpg?.hasWindow) ||
              (activeMusic && musicDuration > 0)
          );

          const handleBarPlayPause = () => {
            if (hardwareOnlyZoneId) {
              if (zoneRadioState) {
                void handleToggleZoneRadioPlayback();
              } else {
                void sendAudioZoneTransport(
                  hardwareOnlyZoneId,
                  isPlayingAnything ? 'pause' : 'play'
                ).catch(() => {});
              }
              return;
            }
            if (
              !isPlayingAnything &&
              radioOutputZoneId !== LOCAL_AUDIO_ZONE_ID &&
              (activeRadio || activeMusic)
            ) {
              handleSelectAudioZone(radioOutputZoneId);
              return;
            }
            if (!hasAnyActiveMedia) {
              setActiveTab('remote');
              return;
            }
            void sendCmd('play_pause');
          };

          const handleBarPrev = () => {
            if (activeVod) {
              void sendCmd('seek_by', { deltaSec: -15 }, '-15s');
            } else if (activeRadio) {
              handleStepRadioStation(-1);
            } else if (activeLiveTv) {
              void sendCmd('tv_channel_step', { delta: -1 });
            } else if (activeMusic) {
              if (hardwareOnlyZoneId) {
                void sendAudioZoneTransport(hardwareOnlyZoneId, 'seek', 0).catch(() => {});
                return;
              }
              void sendCmd('music_transport', { action: 'prev' }, 'Piesa anterioară');
            }
          };

          const handleBarNext = () => {
            if (activeVod) {
              void sendCmd('seek_by', { deltaSec: 15 }, '+15s');
            } else if (activeRadio) {
              handleStepRadioStation(1);
            } else if (activeLiveTv) {
              void sendCmd('tv_channel_step', { delta: 1 });
            } else if (activeMusic) {
              if (hardwareOnlyZoneId) {
                showToast('Schimbă piesa din Filmio Hi-Fi');
                return;
              }
              void sendCmd('music_transport', { action: 'next' }, 'Piesa următoare');
            }
          };

          const isVodPosterCover = Boolean(activeVod);

          return (
            <section
              data-remote-narrow-now-playing="true"
              className="lg:hidden mb-4 relative apple-liquid-glass rounded-[24px] p-3.5 space-y-3 overflow-hidden shadow-[0_14px_36px_rgba(0,0,0,0.55)]"
            >
              {/* Row 1: Single-Row Status Badge + PiP & AirPlay Icons */}
              <div
                data-remote-narrow-header="true"
                className="flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                  {activeVod ? (
                    <>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E2BE74]/18 text-[#E2BE74] border border-[#E2BE74]/30">
                        {activeVod.isLoading
                          ? 'Se încarcă'
                          : activeVod.paused
                            ? 'Pauză'
                            : 'Redă acum'}
                      </span>
                      {liveQualityBadge && (
                        <button
                          type="button"
                          data-remote-live-quality="true"
                          onClick={() => {
                            triggerSoftHaptic(8);
                            setOpenSheet('sources');
                          }}
                          title="Schimbă sursa și calitatea"
                          style={{ touchAction: 'manipulation' }}
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border transition active:scale-95 cursor-pointer ${
                            isLiveQualityPremium
                              ? 'bg-[#E2BE74]/15 hover:bg-[#E2BE74]/25 text-[#E2BE74] border-[#E2BE74]/35'
                              : 'bg-white/[0.09] hover:bg-white/[0.16] text-white/90 border-white/[0.12]'
                          }`}
                        >
                          {liveQualityBadge}
                        </button>
                      )}
                    </>
                  ) : activeLiveTv ? (
                    <>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/25">
                        TV Live
                      </span>
                      {liveQualityBadge && (
                        <span
                          data-remote-live-quality="true"
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            isLiveQualityPremium
                              ? 'bg-[#E2BE74]/15 text-[#E2BE74] border-[#E2BE74]/35'
                              : 'bg-white/[0.09] text-white/90 border-white/[0.12]'
                          }`}
                        >
                          {liveQualityBadge}
                        </span>
                      )}
                    </>
                  ) : activeRadio && activeRadioInfo ? (
                    <>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E2BE74]/18 text-[#E2BE74] border border-[#E2BE74]/30">
                        {activeRadio.paused ? 'Radio în pauză' : 'Radio Live'}
                      </span>
                      {liveQualityBadge && (
                        <span
                          data-remote-live-quality="true"
                          className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/[0.09] text-white/85 border border-white/[0.12]"
                        >
                          {liveQualityBadge}
                        </span>
                      )}
                      {activeRadio.zoneName && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-300 truncate max-w-[120px]">
                          {activeRadio.zoneName}
                        </span>
                      )}
                    </>
                  ) : activeMusic ? (
                    <>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E2BE74]/18 text-[#E2BE74] border border-[#E2BE74]/30">
                        {activeMusic.paused ? 'Muzică în pauză' : 'Muzică'}
                      </span>
                      {liveQualityBadge && (
                        <span
                          data-remote-live-quality="true"
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            isLiveQualityPremium
                              ? 'bg-[#E2BE74]/15 text-[#E2BE74] border-[#E2BE74]/35'
                              : 'bg-white/[0.09] text-white/85 border-white/[0.12]'
                          }`}
                        >
                          {liveQualityBadge}
                        </span>
                      )}
                      {activeMusic.zoneName && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-300 truncate max-w-[120px]">
                          {activeMusic.zoneName}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/[0.07] text-white/70 border border-white/[0.1]">
                      {targetDevice ? targetDevice.deviceName : 'Telecomandă'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {(hasAnyActiveMedia || Boolean(sleepTimer)) && (
                    <button
                      type="button"
                      data-remote-sleep-timer-btn="true"
                      onClick={() => {
                        triggerSoftHaptic(8);
                        setOpenSheet('sleep_timer');
                      }}
                      aria-label={
                        sleepTimerTick?.pillLabel
                          ? `Sleep Timer activ (${sleepTimerTick.pillLabel})`
                          : 'Sleep Timer'
                      }
                      title={
                        sleepTimerTick?.pillLabel
                          ? `Sleep Timer: ${sleepTimerTick.pillLabel}`
                          : 'Sleep Timer (15 / 30 / 60 min · Final episod)'
                      }
                      style={{ touchAction: 'manipulation' }}
                      className={`h-9 rounded-full flex items-center justify-center gap-1 border transition active:scale-95 cursor-pointer ${
                        sleepTimer
                          ? 'px-2.5 bg-[#E2BE74]/20 border-[#E2BE74]/50 text-[#E2BE74]'
                          : 'w-9 bg-white/[0.1] hover:bg-white/[0.18] border-transparent text-white/90 hover:text-[#E2BE74]'
                      }`}
                    >
                      <Moon className="w-4 h-4 shrink-0" />
                      {sleepTimerTick?.pillLabel && (
                        <span className="text-[11px] font-semibold tabular-nums whitespace-nowrap">
                          {sleepTimerTick.pillLabel}
                        </span>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handlePopoutMiniWindow()}
                    aria-label="Detașează Mini Player în fereastră separată"
                    title="Detașează Mini Player (fereastră separată)"
                    style={{ touchAction: 'manipulation' }}
                    className="w-9 h-9 rounded-full bg-white/[0.1] hover:bg-white/[0.18] active:scale-95 text-white/90 hover:text-[#E2BE74] flex items-center justify-center transition cursor-pointer"
                  >
                    <PictureInPicture2 className="w-4 h-4" />
                  </button>
                  {isControlCenterSupported && hasAnyActiveMedia && (
                    <button
                      type="button"
                      aria-pressed={isControlCenterActive}
                      aria-label={
                        isControlCenterActive
                          ? 'Panou Control Apple activ (apasă pentru oprire)'
                          : 'Panou Control Apple'
                      }
                      onClick={() => {
                        triggerSoftHaptic(10);
                        toggleControlCenter();
                      }}
                      style={{ touchAction: 'manipulation' }}
                      className={`relative w-9 h-9 rounded-full flex items-center justify-center border transition active:scale-95 cursor-pointer ${
                        isControlCenterActive
                          ? 'bg-[#E2BE74]/20 border-[#E2BE74]/50 text-[#E2BE74]'
                          : isControlCenterAutoEnabled
                            ? 'bg-white/[0.1] hover:bg-white/[0.18] border-[#E2BE74]/30 text-[#E2BE74]'
                            : 'bg-white/[0.08] hover:bg-white/[0.15] border-white/[0.1] text-white/45'
                      }`}
                    >
                      <Airplay className="w-4 h-4" />
                      {isControlCenterActive && (
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.95)] absolute top-1 right-1"
                        />
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Row 2: Full-Width Artwork + Title/EPG (NO buttons crammed on the right!) */}
              <button
                type="button"
                data-remote-narrow-open-full="true"
                onClick={() => {
                  triggerSoftHaptic(8);
                  if (hasAnyActiveMedia) {
                    setIsFullPlayerOpen(true);
                  } else {
                    setActiveTab('remote');
                  }
                }}
                aria-label="Deschide playerul mare"
                style={{ touchAction: 'manipulation' }}
                className="w-full flex items-center gap-3 min-w-0 text-left cursor-pointer group"
              >
                {barCover ? (
                  <img
                    src={barCover}
                    alt={barTitle}
                    data-remote-narrow-cover="true"
                    style={isVodPosterCover ? { width: 52, height: 76 } : { width: 52, height: 52 }}
                    className={`${
                      isVodPosterCover ? 'w-[52px] h-[76px]' : 'w-[52px] h-[52px]'
                    } rounded-xl shrink-0 border border-white/15 ${
                      activeLiveTv && !activeVod && !activeRadio && !activeMusic
                        ? 'object-contain bg-white/10 p-1.5'
                        : 'object-cover bg-zinc-900'
                    }`}
                  />
                ) : (
                  <div
                    style={{ width: 52, height: 52 }}
                    className="w-[52px] h-[52px] rounded-xl bg-[#1A1C24] border border-white/10 flex items-center justify-center text-[#E2BE74] shrink-0"
                  >
                    {activeRadio ? (
                      <Radio className="w-5 h-5" />
                    ) : activeMusic ? (
                      <AudioLines className="w-5 h-5" />
                    ) : (
                      <DeviceGlyph kind={targetDevice?.deviceType || 'tv'} className="w-5 h-5" />
                    )}
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-[16px] font-bold text-white group-hover:text-[#E2BE74] transition-colors line-clamp-2 leading-snug">
                    {barTitle}
                  </div>
                  {barSubtitle && (
                    <div className="text-xs font-medium text-white/75 truncate tabular-nums">
                      {barSubtitle}
                    </div>
                  )}
                  {activeLiveTv && activeLiveTvEpg?.nextTitle && (
                    <div className="text-[11px] text-white/50 truncate">
                      Urmează{activeLiveTvEpg.nextStart ? ` (${formatEpgTime(activeLiveTvEpg.nextStart)})` : ''}: {activeLiveTvEpg.nextTitle}
                    </div>
                  )}
                </div>
              </button>

              {/* Row 3: Progress Bar + Live Timestamps */}
              {hasBarProgress && (
                <div data-remote-narrow-progress="true" className="space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-white/[0.12] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#E2BE74] transition-[width] duration-300"
                      style={{ width: `${barProgressPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-semibold text-white/65 tabular-nums">
                    {activeLiveTv && activeLiveTvEpg?.hasWindow ? (
                      <>
                        <span>{formatEpgTime(activeLiveTvEpg.start)}</span>
                        <span className="text-white/45">-{activeLiveTvEpg.remainingMin} min</span>
                        <span>{formatEpgTime(activeLiveTvEpg.stop)}</span>
                      </>
                    ) : activeVod ? (
                      <>
                        <span>{formatRemoteTime(shownVodSec)}</span>
                        <span>-{formatRemoteTime(Math.max(0, activeVod.duration - shownVodSec))}</span>
                      </>
                    ) : (
                      <>
                        <span>{formatRemoteTime(liveMusicSec)}</span>
                        <span>-{formatRemoteTime(Math.max(0, musicDuration - liveMusicSec))}</span>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Row 4: Centered Transport Controls BELOW poster & progress (Back 15 / Prev · Play/Pause · Fwd 15 / Next) */}
              <div
                data-remote-narrow-transport="true"
                className="flex items-center justify-center gap-5 pt-0.5"
              >
                {hasAnyActiveMedia && (
                  <button
                    type="button"
                    aria-label={activeVod ? 'Înapoi 15 secunde' : 'Anterior'}
                    onClick={handleBarPrev}
                    style={{ touchAction: 'manipulation' }}
                    className="w-11 h-11 rounded-full bg-white/[0.08] hover:bg-white/15 active:scale-95 text-white flex flex-col items-center justify-center border border-white/[0.07] cursor-pointer transition"
                  >
                    {activeVod ? (
                      <>
                        <RotateCcw className="w-4 h-4" />
                        <span className="text-[9px] font-bold leading-none mt-0.5">15</span>
                      </>
                    ) : (
                      <SkipBack className="w-4 h-4" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  aria-label={isPlayingAnything ? 'Pauză' : 'Redă'}
                  onClick={handleBarPlayPause}
                  style={{ touchAction: 'manipulation' }}
                  className="w-14 h-14 rounded-full bg-[#E2BE74] hover:bg-[#ecd091] active:scale-95 text-black flex items-center justify-center shadow-[0_8px_24px_rgba(226,190,116,0.35)] cursor-pointer transition"
                >
                  {isPlayingAnything ? (
                    <Pause className="w-6 h-6 fill-current" />
                  ) : (
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  )}
                </button>
                {hasAnyActiveMedia && (
                  <button
                    type="button"
                    aria-label={activeVod ? 'Înainte 15 secunde' : 'Următor'}
                    onClick={handleBarNext}
                    style={{ touchAction: 'manipulation' }}
                    className="w-11 h-11 rounded-full bg-white/[0.08] hover:bg-white/15 active:scale-95 text-white flex flex-col items-center justify-center border border-white/[0.07] cursor-pointer transition"
                  >
                    {activeVod ? (
                      <>
                        <RotateCw className="w-4 h-4" />
                        <span className="text-[9px] font-bold leading-none mt-0.5">15</span>
                      </>
                    ) : (
                      <SkipForward className="w-4 h-4" />
                    )}
                  </button>
                )}
              </div>

              {/* Row 5: Utility & Volume Controls (Back, Home, Vol-, Mute, Vol+) */}
              <div data-remote-narrow-volume="true" className="grid grid-cols-5 gap-1.5">
                <button
                  type="button"
                  aria-label="Înapoi"
                  onClick={() => void sendCmd('dpad', { key: 'back' })}
                  style={{ touchAction: 'manipulation' }}
                  className="min-h-[40px] rounded-xl bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-white/90 flex items-center justify-center border border-white/[0.08] transition cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Acasă TV"
                  onClick={() => void sendCmd('dpad', { key: 'home' }, 'Acasă pe TV')}
                  style={{ touchAction: 'manipulation' }}
                  className="min-h-[40px] rounded-xl bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-white/90 flex items-center justify-center border border-white/[0.08] transition cursor-pointer"
                >
                  <Home className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={cardVolumeTargetZone ? `Volum minus (${cardVolumeTargetZone.name})` : 'Volum minus'}
                  title={cardVolumeTargetZone ? `${cardVolumeTargetZone.name} (${cardVolumeTargetZone.volume}%)` : 'Volum minus'}
                  onClick={() => handleCardVolumeStep(-4)}
                  style={{ touchAction: 'manipulation' }}
                  className="min-h-[40px] rounded-xl bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-white/90 flex items-center justify-center border border-white/[0.08] transition cursor-pointer"
                >
                  <Volume1 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  data-remote-volume-mute="true"
                  aria-label={cardVolumeTargetZone ? `Mut (${cardVolumeTargetZone.name} · ${cardVolumeTargetZone.volume}%)` : 'Mut'}
                  title={cardVolumeTargetZone ? `${cardVolumeTargetZone.name} (${cardVolumeTargetZone.muted ? 'Mut' : `${cardVolumeTargetZone.volume}%`})` : 'Mut'}
                  onClick={handleCardVolumeMuteToggle}
                  style={{ touchAction: 'manipulation' }}
                  className={`min-h-[40px] px-1 rounded-xl active:scale-95 flex items-center justify-center gap-1 border transition cursor-pointer ${
                    isCardVolumeMuted
                      ? 'bg-red-500/20 text-red-300 border-red-400/30'
                      : 'bg-white/[0.07] hover:bg-white/[0.14] text-white/90 border-white/[0.08]'
                  }`}
                >
                  <VolumeX className="w-3.5 h-3.5 shrink-0" />
                  {cardVolumeTargetZone && (
                    <span
                      data-remote-hardware-vol-pct="true"
                      className="text-[11px] font-semibold tabular-nums leading-none"
                    >
                      {isCardVolumeMuted ? 'Mut' : `${cardVolumeTargetZone.volume}%`}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-label={cardVolumeTargetZone ? `Volum plus (${cardVolumeTargetZone.name})` : 'Volum plus'}
                  title={cardVolumeTargetZone ? `${cardVolumeTargetZone.name} (${cardVolumeTargetZone.volume}%)` : 'Volum plus'}
                  onClick={() => handleCardVolumeStep(4)}
                  style={{ touchAction: 'manipulation' }}
                  className="min-h-[40px] rounded-xl bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-white/90 flex items-center justify-center border border-white/[0.08] transition cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
              {/* Compact Quick Action Strip: "Ce a zis?" / "Ultimul canal" / "Continuă pe TV" */}
              {(activeVod || (activeLiveTv && prevLiveTvChannel) || handoffTvDevice) && (
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  {activeVod && (
                    <button
                      type="button"
                      data-remote-what-did-they-say="true"
                      onClick={() =>
                        void sendCmd(
                          'what_did_they_say',
                          { seconds: 10, durationSec: 15 },
                          '„Ce a zis?” · -10s + Sub 15s'
                        )
                      }
                      style={{ touchAction: 'manipulation' }}
                      className="flex-1 min-w-[116px] min-h-[36px] px-2.5 rounded-xl bg-[#E2BE74]/14 hover:bg-[#E2BE74]/22 active:scale-95 border border-[#E2BE74]/30 text-[11px] font-semibold text-[#E2BE74] inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Ce a zis? · -10s</span>
                    </button>
                  )}
                  {activeLiveTv && prevLiveTvChannel && (
                    <button
                      type="button"
                      data-remote-tv-recall="true"
                      onClick={handleRecallPrevLiveTv}
                      style={{ touchAction: 'manipulation' }}
                      className="flex-1 min-w-[120px] min-h-[36px] px-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 border border-white/[0.1] text-[11px] font-semibold text-white/90 inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-[#E2BE74] shrink-0" />
                      <span className="truncate">Înapoi: {prevLiveTvChannel.name}</span>
                    </button>
                  )}
                  {handoffTvDevice && (
                    <button
                      type="button"
                      data-remote-handoff-tv="true"
                      onClick={() => void handleHandoffToTv()}
                      style={{ touchAction: 'manipulation' }}
                      className="flex-1 min-w-[140px] min-h-[36px] px-2.5 rounded-xl bg-[#E2BE74] hover:bg-[#ecd091] active:scale-95 text-black text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <Tv className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Continuă pe {handoffTvDevice.deviceName}</span>
                    </button>
                  )}
                </div>
              )}
            </section>
          );
        })()}
        {!isWideLayout ? (
          activeTab === 'remote'
            ? renderRemoteDeck()
            : renderSecondaryTab(activeTab)
        ) : isDeckDetachedWide ? (
          <div
            data-remote-wide-grid="true"
            className={`grid gap-5 items-start ${
              isSidebarOpen ? 'grid-cols-[216px_minmax(0,1fr)]' : 'grid-cols-1'
            }`}
          >
            {isSidebarOpen && (
              <aside
                data-remote-sidebar="true"
                className="sticky top-20 rounded-[26px] bg-[#121318] border border-white/[0.08] p-3 max-h-[calc(100dvh-6.5rem)] overflow-y-auto remote-no-scrollbar"
              >
                {renderCategoriesSidebarContent(false)}
              </aside>
            )}
            <div data-remote-content-col="true" className="min-w-0 space-y-4">
              <div className="flex items-center flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    triggerSoftHaptic(8);
                    setIsMiniDetached(false);
                    setIsMiniCollapsed(false);
                    if (isFullPageCatalog) setActiveTab('continue');
                  }}
                  className="min-h-[40px] px-3.5 rounded-full bg-[#121318] hover:bg-white/10 text-white text-xs font-semibold border border-white/[0.08] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-[#E2BE74]" />
                  <span>{isMiniDetached ? 'Reatașează Telecomandă' : 'Telecomandă'}</span>
                </button>
                <div className="inline-flex rounded-full bg-[#121318] p-1 border border-white/[0.08]">
                  {(
                    [
                      { id: 'continue', label: 'Continuă & Favorite' },
                      { id: 'search', label: 'Caută & Catalog' },
                      { id: 'live', label: 'TV, Radio & Muzică' },
                    ] as const
                  ).map((tab) => {
                    const selected = !isFullPageCatalog && (activeTab === 'remote' ? 'continue' : activeTab) === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          if (tab.id === 'live' && activeTab !== 'live') {
                            if (activeMusic) setLiveSubTab('music');
                            else if (activeRadio) setLiveSubTab('radio');
                            else if (activeLiveTv) setLiveSubTab('tv');
                          }
                          setActiveTab(tab.id);
                        }}
                        className={`min-h-[38px] px-4 rounded-full text-xs font-semibold transition cursor-pointer ${
                          selected ? 'bg-white text-black' : 'text-white/70 hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              {renderSecondaryTab(activeTab === 'remote' ? 'continue' : activeTab)}
            </div>
          </div>
        ) : (
          <div
            data-remote-wide-grid="true"
            className={`grid gap-5 items-start ${
              isSidebarOpen
                ? 'grid-cols-[214px_432px_minmax(0,1fr)] xl:grid-cols-[214px_428px_minmax(0,1fr)]'
                : 'grid-cols-[456px_minmax(0,1fr)] xl:grid-cols-[448px_minmax(0,1fr)]'
            }`}
          >
            {isSidebarOpen && (
              <aside
                data-remote-sidebar="true"
                className="sticky top-20 rounded-[26px] bg-[#121318] border border-white/[0.08] p-3 max-h-[calc(100dvh-6.5rem)] overflow-y-auto remote-no-scrollbar"
              >
                {renderCategoriesSidebarContent(false)}
              </aside>
            )}
            <div className="sticky top-20 max-h-[calc(100dvh-6.5rem)] overflow-y-auto remote-no-scrollbar">
              {renderRemoteDeck()}
            </div>
            <div data-remote-content-col="true" className="min-w-0 space-y-4">
              <div className="inline-flex rounded-full bg-[#121318] p-1 border border-white/[0.08]">
                {(
                  [
                    { id: 'continue', label: 'Continuă & Favorite' },
                    { id: 'search', label: 'Caută & Catalog' },
                    { id: 'live', label: 'TV, Radio & Muzică' },
                  ] as const
                ).map((tab) => {
                  const selected = (activeTab === 'remote' ? 'continue' : activeTab) === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        if (tab.id === 'live' && activeTab !== 'live') {
                          if (activeMusic) setLiveSubTab('music');
                          else if (activeRadio) setLiveSubTab('radio');
                          else if (activeLiveTv) setLiveSubTab('tv');
                        }
                        setActiveTab(tab.id);
                      }}
                      className={`min-h-[40px] px-4 rounded-full text-xs font-semibold transition cursor-pointer ${
                        selected ? 'bg-white text-black' : 'text-white/70 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
              {renderSecondaryTab(activeTab === 'remote' ? 'continue' : activeTab)}
            </div>
          </div>
        )}
        </div>
      </main>

      {/* Floating Mini-Remote Dock on Desktop/iPad when browsing Full-Width Content Pages (hidden when Draggable Mini Player is active) */}
      {isWideLayout && isFullPageCatalog && !isMiniDetached && (
        <div
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 px-3 w-full max-w-2xl pointer-events-none"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="apple-liquid-glass rounded-full px-3.5 py-2.5 xl:px-3 xl:py-2 flex items-center justify-between gap-3 pointer-events-auto shadow-[0_18px_50px_rgba(0,0,0,0.65)]">
            <button
              type="button"
              onClick={() => {
                if (hasAnyActiveMedia) {
                  triggerSoftHaptic(8);
                  setIsFullPlayerOpen(true);
                }
              }}
              aria-label="Deschide playerul mare"
              className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
            >
              {(activeVod?.poster ||
                activeRadioInfo?.coverUrl ||
                activeMusic?.artwork ||
                activeLiveTv?.logo) ? (
                <img
                  src={
                    activeVod?.poster ||
                    activeRadioInfo?.coverUrl ||
                    activeMusic?.artwork ||
                    activeLiveTv?.logo
                  }
                  alt={
                    activeVod?.name ||
                    activeRadioInfo?.title ||
                    activeMusic?.title ||
                    activeLiveTv?.name ||
                    'Media'
                  }
                  className="w-11 h-11 xl:w-9 xl:h-9 rounded-full object-cover shrink-0 border border-white/15"
                />
              ) : (
                <div className="w-11 h-11 xl:w-9 xl:h-9 rounded-full bg-[#1A1C24] border border-white/10 flex items-center justify-center text-[#E2BE74] shrink-0">
                  <DeviceGlyph kind={targetDevice?.deviceType || 'tv'} className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-[13px] xl:text-xs font-semibold text-white group-hover:text-[#E2BE74] transition-colors truncate">
                  {activeVod
                    ? activeVod.name
                    : activeLiveTv
                      ? activeLiveTv.name
                      : activeRadioInfo
                        ? activeRadioInfo.title
                        : activeMusic
                          ? activeMusic.title
                          : targetDevice?.deviceName || 'Smart TV'}
                </div>
                <div className="text-xs xl:text-[11px] text-white/60 truncate tabular-nums">
                  {activeVod
                    ? activeVod.type === 'series' && activeVod.season && activeVod.episode
                      ? `S${activeVod.season}:E${activeVod.episode} · ${formatRemoteTime(shownVodSec)}`
                      : formatRemoteTime(shownVodSec)
                    : activeLiveTv
                      ? activeLiveTvEpg?.title || activeLiveTv.epgTitle || 'TV Live'
                      : activeRadioInfo
                        ? activeRadioInfo.hasSongInfo
                          ? `${activeRadioInfo.artist} · ${activeRadioInfo.stationName}`
                          : activeRadioInfo.artist
                        : activeMusic
                          ? activeMusic.artist
                          : 'Control rapid TV'}
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="Înapoi 15 secunde"
                onClick={() => void sendCmd('seek_by', { deltaSec: -15 }, '-15s')}
                className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label={isPlayingAnything ? 'Pauză' : 'Redă'}
                onClick={() => void sendCmd('play_pause')}
                className="w-10 h-10 rounded-full bg-[#E2BE74] hover:bg-[#ecd091] text-black flex items-center justify-center shadow cursor-pointer"
              >
                {isPlayingAnything ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                aria-label="Înainte 15 secunde"
                onClick={() => void sendCmd('seek_by', { deltaSec: 15 }, '+15s')}
                className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
              </button>
              {activeVod?.type === 'series' && (
                <button
                  type="button"
                  aria-label="Episoade"
                  onClick={() => {
                    setEpisodesSheetSeason(activeVod.season || 1);
                    setOpenSheet('episodes');
                  }}
                  className="h-9 px-3 rounded-full bg-white/[0.08] hover:bg-white/15 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 text-[#E2BE74]" />
                  <span className="hidden md:inline">Episoade</span>
                </button>
              )}
              {activeVod && (
                <button
                  type="button"
                  aria-label="Subtitrări"
                  onClick={() => setOpenSheet('subtitles')}
                  className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/15 text-[#E2BE74] flex items-center justify-center cursor-pointer"
                >
                  <Subtitles className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  triggerSoftHaptic(8);
                  setActiveTab('continue');
                }}
                className="h-9 px-3.5 rounded-full bg-white text-black text-xs font-semibold cursor-pointer"
              >
                Telecomandă
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Collapsible Categories Sidebar Drawer */}
      {!isWideLayout && isSidebarOpen && (
        <div
          data-remote-sidebar-drawer="true"
          className="fixed inset-0 z-50 bg-black/65 flex"
          onClick={() => setIsSidebarOpen(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-[272px] max-w-[82vw] h-full apple-liquid-glass p-4 overflow-y-auto space-y-3 rounded-r-[28px]"
            style={{
              paddingTop: 'max(1rem, env(safe-area-inset-top))',
              paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
            }}
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-sm font-semibold text-white">Categorii Filmio</span>
              <button
                type="button"
                aria-label="Închide categoriile"
                onClick={() => setIsSidebarOpen(false)}
                className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderCategoriesSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Floating Liquid Glass Bottom Tab Bar (Mobile / Narrow Window) */}
      <div
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 px-3.5 pt-2 pointer-events-none"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <nav aria-label="Navigare telecomandă">
          <div className="max-w-md mx-auto apple-liquid-glass rounded-full p-1.5 grid grid-cols-4 gap-1 pointer-events-auto">
            {(
              [
                { id: 'remote', label: 'Telecomandă', icon: Tv },
                { id: 'continue', label: 'Continuă', icon: Clock },
                { id: 'search', label: 'Caută', icon: Search },
                { id: 'live', label: 'Live & Muzică', icon: Radio },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active =
                activeTab === t.id || (t.id === 'search' && activeTab === 'catalog');
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    triggerSoftHaptic(8);
                    if (t.id === 'live' && activeTab !== 'live') {
                      if (activeMusic) setLiveSubTab('music');
                      else if (activeRadio) setLiveSubTab('radio');
                      else if (activeLiveTv) setLiveSubTab('tv');
                    }
                    setActiveTab(t.id);
                  }}
                  className={`min-h-[54px] rounded-full flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                    active
                      ? 'bg-white text-black font-semibold'
                      : 'text-white/75 hover:text-white'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                  <span className="text-xs leading-none">{t.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
        </>
      )}

      {/* Live Action Confirmation Toast */}
      {toastMsg && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[90] px-4 py-2 rounded-full apple-liquid-glass text-xs font-semibold text-white shadow-2xl pointer-events-none">
          {toastMsg}
        </div>
      )}

      {/* ================= LIQUID GLASS MODAL SHEETS ================= */}
      {openSheet && (
        <div
          className="fixed inset-0 z-[70] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => {
            setPinPromptProfile(null);
            setOpenSheet(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${
              openSheet === 'episodes' ? 'sm:max-w-2xl max-h-[88dvh]' : 'sm:max-w-lg max-h-[82dvh]'
            } overflow-y-auto rounded-t-[28px] sm:rounded-[28px] apple-liquid-glass p-5 space-y-4`}
            style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
          >
            {/* Sheet Header */}
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-white truncate min-w-0">
                {openSheet === 'profiles' && (pinPromptProfile ? `PIN pentru ${pinPromptProfile.name}` : 'Alege contul')}
                {openSheet === 'devices' && `Alege sursa · TV sau Laptop (${activeProfile?.name || 'Cont'})`}
                {openSheet === 'episodes' && `${activeVod?.name || 'Serial'} · Episoade`}
                {openSheet === 'subtitles' && 'Subtitrări'}
                {openSheet === 'audio' && 'Pistă audio'}
                {openSheet === 'sources' && 'Sursă și calitate'}
                {openSheet === 'keyboard' && 'Tastatură TV'}
                {openSheet === 'sleep_timer' && 'Sleep Timer · Oprire automată'}
              </h2>
              <div className="flex items-center gap-2 shrink-0">
                {openSheet === 'episodes' && activeVod && (
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveRemoteEpisodesSortDesc(
                        {
                          id: activeVod.id,
                          imdbId: activeVod.imdbId || activeSeriesImdbId,
                          kpId: activeVod.kpId,
                          name: activeVod.name,
                        },
                        !episodesSortDesc
                      )
                    }
                    className="min-h-[40px] px-3 rounded-full bg-white/[0.08] hover:bg-white/15 text-white/85 text-xs font-medium inline-flex items-center gap-1.5 border border-white/10 cursor-pointer"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-[#E2BE74]" />
                    <span className="tabular-nums">{episodesSortDesc ? 'N → 1' : '1 → N'}</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Închide"
                  onClick={() => {
                    setPinPromptProfile(null);
                    setOpenSheet(null);
                  }}
                  className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* 1. PROFILES SHEET */}
            {openSheet === 'profiles' &&
              (pinPromptProfile ? (
                <div className="space-y-4 text-center">
                  <div className="flex justify-center gap-3 py-2">
                    {[0, 1, 2, 3].map((i) => (
                      <span
                        key={i}
                        className={`w-4 h-4 rounded-full border ${
                          pinDraft.length > i
                            ? 'bg-[#E2BE74] border-[#E2BE74]'
                            : 'border-white/30'
                        }`}
                      />
                    ))}
                  </div>
                  {pinError && <p className="text-xs text-red-300 font-medium">{pinError}</p>}
                  <div className="grid grid-cols-3 gap-2.5 max-w-[260px] mx-auto">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, idx) =>
                      k === '' ? (
                        <div key={idx} />
                      ) : (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            if (k === '⌫') setPinDraft((p) => p.slice(0, -1));
                            else handleConfirmPin(k);
                          }}
                          className="h-14 rounded-2xl bg-white/10 hover:bg-white/20 text-lg font-semibold text-white cursor-pointer"
                        >
                          {k}
                        </button>
                      )
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {profiles.map((prof) => {
                    const sum = profileSummaries.find((s) => s.profileId === prof.id);
                    const isSelected = prof.id === selectedProfileId;
                    return (
                      <button
                        key={prof.id}
                        type="button"
                        onClick={() => handleChooseProfile(prof)}
                        className={`w-full text-left rounded-2xl p-3 flex items-center gap-3 border transition cursor-pointer ${
                          isSelected
                            ? 'bg-[#E2BE74]/15 border-[#E2BE74]/50'
                            : 'bg-white/[0.06] hover:bg-white/10 border-white/10'
                        }`}
                      >
                        {prof.avatarUrl ? (
                          <img
                            src={prof.avatarUrl}
                            alt={prof.name}
                            className="w-11 h-11 rounded-full object-cover shrink-0 border border-white/20"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-full bg-[#E2BE74] text-black font-bold flex items-center justify-center shrink-0">
                            {prof.name.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-white truncate">
                              {prof.name}
                            </span>
                            {prof.pin &&
                              !isRemoteProfileUnlockedForDevice({
                                profile: prof,
                                sessionUnlockedToken: unlockedProfileTokens[prof.id] || null,
                                isDeviceRemembered: isProfileRememberedOnDevice(prof),
                              }) && (
                              <Lock className="w-3.5 h-3.5 text-white/50 shrink-0" />
                            )}
                          </div>
                          <div className="text-xs text-white/60 truncate">
                            {sum
                              ? sum.primaryTitle
                                ? `${sum.primaryDeviceName}: ${sum.primaryTitle}`
                                : `${sum.deviceCount} dispozitiv${sum.deviceCount > 1 ? 'e' : ''} activ${sum.deviceCount > 1 ? 'e' : ''}`
                              : 'Fără dispozitive active acum'}
                          </div>
                        </div>
                        {isSelected && <Check className="w-5 h-5 text-[#E2BE74] shrink-0" />}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    data-remote-lock-device-btn="true"
                    onClick={handleLockCurrentDevice}
                    style={{ touchAction: 'manipulation' }}
                    className="w-full min-h-[44px] mt-1 px-3.5 rounded-2xl bg-red-500/12 hover:bg-red-500/20 text-red-300 text-xs font-semibold border border-red-400/25 inline-flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>Blochează &amp; deconectează acest dispozitiv</span>
                  </button>
                </div>
              ))}

            {/* 2. DEVICES SHEET */}
            {openSheet === 'devices' && (
              <div className="space-y-3" data-remote-devices-sheet="true">
                <div className="flex items-center justify-between text-xs text-white/60">
                  <span>Conexiune: {transportBadgeLabel}</span>
                  <button
                    type="button"
                    onClick={() => void refreshDevicesSnapshot()}
                    className="min-h-[36px] px-3 rounded-full bg-white/10 hover:bg-white/20 text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingDevices ? 'animate-spin' : ''}`} />
                    <span>Reîmprospătează</span>
                  </button>
                </div>

                {sortedRemoteDevices.length === 0 ? (
                  <div className="rounded-2xl bg-black/35 p-4 text-sm text-white/70">
                    Niciun dispozitiv conectat.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sortedRemoteDevices.map((dev) => {
                      const isSel = targetDevice?.deviceId === dev.deviceId;
                      const isDevPlaying = dev.mode !== 'idle';
                      const subtitle =
                        dev.mode === 'vod' && dev.vod
                          ? `${dev.vod.name}${dev.vod.season && dev.vod.episode ? ` · S${dev.vod.season}:E${dev.vod.episode}` : ''}`
                          : dev.mode === 'live_tv' && dev.liveTv
                            ? `TV Live · ${dev.liveTv.name}`
                            : dev.mode === 'radio' && dev.radio
                              ? `Radio · ${dev.radio.name}`
                              : dev.mode === 'music' && dev.music
                                ? `Muzică · ${dev.music.title}`
                                : 'Conectat · În meniu';
                      return (
                        <button
                          key={dev.deviceId}
                          type="button"
                          data-remote-device-option={dev.deviceId}
                          onClick={() => {
                            selectRemoteTargetDevice(dev.deviceId, dev.deviceName);
                            setOpenSheet(null);
                          }}
                          className={`w-full text-left rounded-2xl p-3.5 flex items-center gap-3 border cursor-pointer transition ${
                            isSel
                              ? 'bg-[#E2BE74]/15 border-[#E2BE74]/50'
                              : 'bg-white/[0.06] hover:bg-white/10 border-white/10'
                          }`}
                        >
                          <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-[#E2BE74] shrink-0">
                            <DeviceGlyph kind={dev.deviceType} className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-white truncate">
                                {dev.deviceName}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                                  isDevPlaying
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-white/10 text-white/60'
                                }`}
                              >
                                {isDevPlaying ? 'Redă' : 'Online'}
                              </span>
                            </div>
                            <div className="text-xs text-white/60 truncate mt-0.5">{subtitle}</div>
                          </div>
                          {isSel && <Check className="w-5 h-5 text-[#E2BE74] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={openFilmioInNewTab}
                    className="w-full min-h-[44px] px-3 rounded-2xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Monitor className="w-4 h-4 text-[#E2BE74] shrink-0" />
                    <span>Deschide Filmio pe Laptop</span>
                  </button>
                  {onOpenFullApp && (
                    <button
                      type="button"
                      onClick={onOpenFullApp}
                      className="w-full min-h-[44px] px-3 rounded-2xl bg-white/[0.06] hover:bg-white/12 text-white/85 text-xs font-semibold cursor-pointer"
                    >
                      Treci în aplicația completă
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 3. EPISODES & SEASONS SHEET — TV-Style Cinema Episode Cards with Real Scene Photos */}
            {openSheet === 'episodes' && activeVod && (
              <div className="space-y-3.5">
                {episodesSheetAvailableSeasons.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {episodesSheetAvailableSeasons.map((sNum) => (
                      <button
                        key={sNum}
                        type="button"
                        onClick={() => {
                          setEpisodesSheetSeason(sNum);
                          // If series has no Cinemeta IMDb fallback for browsing offline, switch season on TV so TV sends its episode list
                          if (!activeSeriesImdbId && sNum !== activeVod.season) {
                            void sendCmd(
                              'select_episode',
                              { vodId: activeVod.id, season: sNum, episode: 1 },
                              `Sezonul ${sNum} · Ep. 1`
                            );
                          }
                        }}
                        className={`shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border cursor-pointer transition ${
                          episodesSheetSeason === sNum
                            ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                            : 'bg-white/[0.08] hover:bg-white/15 text-white/85 border-white/10'
                        }`}
                      >
                        Sezonul {sNum}
                      </button>
                    ))}
                  </div>
                )}

                {activeVod.releasedCount &&
                  activeVod.totalCount &&
                  activeVod.releasedCount < activeVod.totalCount &&
                  episodesSheetSeason === (activeVod.season || 1) && (
                    <div className="text-xs font-medium text-[#E2BE74]">
                      Ieșite {activeVod.releasedCount} din {activeVod.totalCount} episoade
                    </div>
                  )}

                {displayedRemoteEpisodes.length === 0 ? (
                  <div className="py-8 text-center text-sm text-white/55 space-y-2">
                    <p>Se încarcă episoadele pentru Sezonul {episodesSheetSeason}...</p>
                    {episodesSheetSeason !== activeVod.season && (
                      <button
                        type="button"
                        onClick={() => {
                          void sendCmd(
                            'select_episode',
                            { vodId: activeVod.id, season: episodesSheetSeason, episode: 1 },
                            `Sezonul ${episodesSheetSeason} · Ep. 1`
                          );
                          setOpenSheet(null);
                        }}
                        className="min-h-[42px] px-4 rounded-full bg-[#E2BE74] text-black text-xs font-semibold cursor-pointer"
                      >
                        Pornește Sezonul {episodesSheetSeason} · Episodul 1 pe TV
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {displayedRemoteEpisodes.map((ep) => {
                      const isCur =
                        ep.season === activeVod.season && ep.episode === activeVod.episode;
                      const fallbackPoster = activeVod.backdrop || activeVod.poster || '';
                      const cleanTitle =
                        ep.title &&
                        !/^episod(?:ul|e)?\s*\d+$/i.test(ep.title.trim()) &&
                        !/^серия\s*\d+$/i.test(ep.title.trim())
                          ? ep.title.trim()
                          : '';

                      return (
                        <button
                          key={`${ep.season}_${ep.episode}`}
                          type="button"
                          disabled={ep.unreleased}
                          onClick={() => {
                            void sendCmd(
                              'select_episode',
                              { vodId: activeVod.id, season: ep.season, episode: ep.episode },
                              `S${ep.season}:E${ep.episode}${cleanTitle ? ` · ${cleanTitle}` : ''}`
                            );
                            setOpenSheet(null);
                          }}
                          className={`group text-left rounded-2xl p-2.5 flex items-center gap-3 border transition min-w-0 ${
                            ep.unreleased
                              ? 'bg-white/[0.03] border-white/5 opacity-50 cursor-not-allowed'
                              : isCur
                                ? 'bg-[#E2BE74]/14 border-[#E2BE74]/60 shadow-lg cursor-pointer'
                                : 'bg-[#121318] hover:bg-[#191B23] border-white/[0.09] cursor-pointer active:scale-[0.99]'
                          }`}
                        >
                          {/* 16:9 Scene Thumbnail Card (matches Filmio Smart TV Episode Cards) */}
                          <div className="relative w-32 h-[74px] rounded-xl overflow-hidden bg-zinc-900 shrink-0 border border-white/10">
                            <div className="absolute inset-0 flex items-center justify-center text-white/20">
                              <Clapperboard className="w-5 h-5" />
                            </div>
                            {(ep.thumbnail || fallbackPoster) && (
                              <img
                                src={ep.thumbnail || fallbackPoster}
                                alt={`S${ep.season}E${ep.episode}`}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  if (
                                    fallbackPoster &&
                                    e.currentTarget.src !== fallbackPoster &&
                                    !e.currentTarget.dataset.triedFallback
                                  ) {
                                    e.currentTarget.dataset.triedFallback = '1';
                                    e.currentTarget.src = fallbackPoster;
                                  } else {
                                    e.currentTarget.style.display = 'none';
                                  }
                                }}
                                className="relative z-10 w-full h-full object-cover"
                              />
                            )}
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-black/75 via-transparent to-black/20"
                            />

                            {/* Episode Number Badge */}
                            <span
                              style={{ color: '#ffffff', backgroundColor: 'rgba(0,0,0,0.78)' }}
                              className="absolute bottom-1.5 left-1.5 z-20 px-1.5 py-0.5 rounded-md text-[11px] font-bold tabular-nums leading-none"
                            >
                              E{ep.episode}
                            </span>

                            {/* Active / Watched / Unreleased Badge */}
                            {isCur ? (
                              <span
                                style={{ color: '#111217', backgroundColor: '#E2BE74' }}
                                className="absolute top-1.5 right-1.5 z-20 px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none"
                              >
                                Acum
                              </span>
                            ) : ep.unreleased ? (
                              <span
                                style={{ color: 'rgba(255,255,255,0.85)', backgroundColor: 'rgba(0,0,0,0.78)' }}
                                className="absolute top-1.5 right-1.5 z-20 px-1.5 py-0.5 rounded-md text-[10px] font-semibold leading-none"
                              >
                                Curând
                              </span>
                            ) : ep.watched ? (
                              <span
                                style={{ color: '#111217', backgroundColor: '#34D399' }}
                                className="absolute top-1.5 right-1.5 z-20 w-5 h-5 rounded-full flex items-center justify-center shadow"
                              >
                                <Check className="w-3 h-3 stroke-[3]" />
                              </span>
                            ) : null}

                            {/* Live Gold Progress Bar */}
                            {ep.progressPct && ep.progressPct > 0 && !ep.watched ? (
                              <div className="absolute bottom-0 inset-x-0 z-20 h-1 bg-black/60">
                                <div
                                  className="h-full bg-[#E2BE74]"
                                  style={{ width: `${Math.min(100, ep.progressPct)}%` }}
                                />
                              </div>
                            ) : null}
                          </div>

                          {/* Episode Info */}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-white truncate">
                                {cleanTitle ? `${ep.episode}. ${cleanTitle}` : `Episodul ${ep.episode}`}
                              </span>
                              {ep.released && (
                                <span className="text-[11px] text-white/45 tabular-nums shrink-0">
                                  {ep.released.slice(0, 4)}
                                </span>
                              )}
                            </div>

                            {ep.overview ? (
                              <p className="text-xs text-white/60 line-clamp-2 leading-snug">
                                {ep.overview}
                              </p>
                            ) : (
                              <p className="text-xs text-white/50">
                                {ep.unreleased
                                  ? 'Episod neapărut încă'
                                  : isCur
                                    ? 'Rulează acum pe TV'
                                    : ep.watched
                                      ? 'Vizionat'
                                      : ep.progressPct && ep.progressPct > 0
                                        ? `Continuă de la ${ep.progressPct}%`
                                        : `Sezonul ${ep.season} · Episodul ${ep.episode}`}
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 4. SUBTITLES SHEET */}
            {openSheet === 'subtitles' && activeVod && (
              <div className="space-y-3.5">
                {/* Font size & sync offset row */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl bg-black/35 border border-white/10 p-2.5 flex items-center justify-between">
                    <span className="text-xs text-white/70 pl-1">
                      Mărime ({activeVod.subFontPx || 26}px)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void sendCmd('sub_font_delta', { deltaPx: -2 })}
                        className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-bold cursor-pointer"
                      >
                        A-
                      </button>
                      <button
                        type="button"
                        onClick={() => void sendCmd('sub_font_delta', { deltaPx: 2 })}
                        className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-bold cursor-pointer"
                      >
                        A+
                      </button>
                    </div>
                  </div>
                  <div className="rounded-2xl bg-black/35 border border-white/10 p-2.5 flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => void sendCmd('sub_offset_reset', {}, 'Sincron resetat la 0s')}
                      title="Resetează sincronizarea la 0s"
                      className="text-xs text-white/75 hover:text-white pl-1 tabular-nums text-left cursor-pointer"
                    >
                      Sincron ({(activeVod.subOffsetSec || 0) >= 0 ? '+' : ''}
                      {(activeVod.subOffsetSec || 0).toFixed(1)}s)
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void sendCmd('sub_offset_delta', { deltaSec: -0.5 })}
                        className="w-8 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
                      >
                        -0.5
                      </button>
                      <button
                        type="button"
                        onClick={() => void sendCmd('sub_offset_delta', { deltaSec: 0.5 })}
                        className="w-8 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
                      >
                        +0.5
                      </button>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void sendCmd('sub_snap_now', {}, 'Auto-Sync: A vorbit acum')}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/40 text-emerald-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span>⚡ A vorbit acum · Auto-Sync instant</span>
                </button>

                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      void sendCmd('select_subtitle', { kind: 'off' }, 'Subtitrări oprite');
                      setOpenSheet(null);
                    }}
                    className={`w-full min-h-[46px] px-4 rounded-2xl flex items-center justify-between text-sm font-medium border cursor-pointer ${
                      !activeVod.activeSubLabel
                        ? 'bg-[#E2BE74]/15 border-[#E2BE74]/50 text-white'
                        : 'bg-white/[0.06] border-white/10 text-white/85'
                    }`}
                  >
                    <span>Oprite (Fără subtitrare)</span>
                    {!activeVod.activeSubLabel && <Check className="w-4 h-4 text-[#E2BE74]" />}
                  </button>

                  {(activeVod.subtitleTracks || []).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {
                        void sendCmd(
                          'select_subtitle',
                          {
                            kind: sub.kind,
                            id: sub.id,
                            mkvIndex: sub.mkvIndex,
                            langCode: sub.langCode,
                          },
                          `Subtitrare: ${sub.label}`
                        );
                        setOpenSheet(null);
                      }}
                      className={`w-full min-h-[46px] px-4 rounded-2xl flex items-center justify-between text-sm font-medium border cursor-pointer ${
                        sub.active
                          ? 'bg-[#E2BE74]/15 border-[#E2BE74]/50 text-white'
                          : 'bg-white/[0.06] hover:bg-white/12 border-white/10 text-white/85'
                      }`}
                    >
                      <span className="truncate">{sub.label}</span>
                      {sub.active && <Check className="w-4 h-4 text-[#E2BE74] shrink-0" />}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 5. AUDIO SHEET */}
            {openSheet === 'audio' && activeVod && (
              <div className="space-y-2">
                {(activeVod.audioTracks || []).length === 0 ? (
                  <p className="text-sm text-white/65 py-3">
                    Acest stream are o singură pistă audio activă.
                  </p>
                ) : (
                  (activeVod.audioTracks || []).map((trk) => (
                    <button
                      key={trk.id}
                      type="button"
                      onClick={() => {
                        void sendCmd('select_audio', { id: trk.id }, `Audio: ${trk.name}`);
                        setOpenSheet(null);
                      }}
                      className={`w-full min-h-[48px] px-4 rounded-2xl flex items-center justify-between text-sm font-medium border cursor-pointer ${
                        trk.active
                          ? 'bg-[#E2BE74]/15 border-[#E2BE74]/50 text-white'
                          : 'bg-white/[0.06] hover:bg-white/12 border-white/10 text-white/85'
                      }`}
                    >
                      <span className="truncate">{trk.name}</span>
                      {trk.active && <Check className="w-4 h-4 text-[#E2BE74] shrink-0" />}
                    </button>
                  ))
                )}
              </div>
            )}

            {/* 6. SOURCES & TORRENTS SHEET */}
            {openSheet === 'sources' && activeVod && (
              <div className="space-y-4">
                {activeVod.serverOptions && activeVod.serverOptions.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-white/60">Server redare</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeVod.serverOptions.map((srv) => (
                        <button
                          key={srv.id}
                          type="button"
                          onClick={() => {
                            void sendCmd('select_server', { serverId: srv.id }, srv.label);
                            setOpenSheet(null);
                          }}
                          className={`min-h-[46px] px-3.5 rounded-2xl flex items-center justify-between text-xs font-semibold border cursor-pointer ${
                            srv.active
                              ? 'bg-[#E2BE74]/15 border-[#E2BE74]/50 text-white'
                              : 'bg-white/[0.06] border-white/10 text-white/80'
                          }`}
                        >
                          <span className="truncate">{srv.label}</span>
                          {srv.active && <Check className="w-4 h-4 text-[#E2BE74] shrink-0" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {activeVod.torrents && activeVod.torrents.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-white/60">
                      Versiuni și calitate disponibile
                    </div>
                    <div className="space-y-1.5">
                      {activeVod.torrents.map((tor) => (
                        <button
                          key={tor.id}
                          type="button"
                          onClick={() => {
                            void sendCmd(
                              'select_torrent',
                              { torrentId: tor.id },
                              'Se schimbă calitatea...'
                            );
                            setOpenSheet(null);
                          }}
                          className={`w-full text-left rounded-2xl p-3 flex items-center justify-between gap-2 border cursor-pointer ${
                            tor.active
                              ? 'bg-[#E2BE74]/15 border-[#E2BE74]/50 text-white'
                              : 'bg-white/[0.06] hover:bg-white/10 border-white/10 text-white/85'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium truncate">{tor.title}</div>
                            <div className="text-[11px] text-white/55 mt-0.5">
                              {[tor.quality, tor.size, typeof tor.seeders === 'number' ? `${tor.seeders} seed` : '']
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          </div>
                          {tor.active && <Check className="w-4 h-4 text-[#E2BE74] shrink-0" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 7. REMOTE TV KEYBOARD SHEET */}
            {openSheet === 'keyboard' && (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  const txt = remoteKeyboardText.trim();
                  if (!txt) return;
                  void sendCmd('text_input', { text: txt, submit: true }, `Căutare pe TV: ${txt}`);
                  setOpenSheet(null);
                }}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    autoFocus
                    value={remoteKeyboardText}
                    onChange={(e) => setRemoteKeyboardText(e.target.value)}
                    placeholder="Caută pe TV..."
                    className="flex-1 min-h-[48px] px-4 rounded-2xl bg-black/50 border border-white/15 focus:border-[#E2BE74] text-white text-[16px] outline-none"
                  />
                  <button
                    type="submit"
                    className="min-h-[48px] px-4 rounded-2xl bg-[#E2BE74] text-black font-semibold text-sm inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>Trimite</span>
                  </button>
                </div>
              </form>
            )}

            {/* 8. SLEEP TIMER SHEET (15 / 30 / 60 min + La final de episod) */}
            {openSheet === 'sleep_timer' && (
              <div className="space-y-3" data-remote-sleep-timer-sheet="true">
                {sleepTimer && sleepTimerTick && (
                  <div className="rounded-2xl bg-[#E2BE74]/14 border border-[#E2BE74]/35 px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#E2BE74]">
                        Oprire programată activă
                      </div>
                      <div className="text-sm font-bold text-white tabular-nums mt-0.5">
                        {sleepTimer.mode === 'end_of_episode'
                          ? `La finalul ${activeVod?.type === 'series' ? 'episodului' : 'filmului'} (${sleepTimerTick.pillLabel})`
                          : `Se oprește în ${sleepTimerTick.pillLabel}`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        triggerSoftHaptic(8);
                        setSleepTimer(null);
                        setOpenSheet(null);
                        showToast('Sleep Timer anulat');
                      }}
                      className="min-h-[38px] px-3 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-200 text-xs font-semibold border border-red-400/30 shrink-0 cursor-pointer"
                    >
                      Anulează
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  {[15, 30, 60].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      data-remote-sleep-option={`${mins}m`}
                      onClick={() => {
                        triggerSoftHaptic(10);
                        setSleepTimer(createDurationSleepTimer(mins));
                        setOpenSheet(null);
                        showToast(`Sleep Timer: ${mins} min`);
                      }}
                      className="min-h-[52px] px-4 rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] active:scale-[0.98] border border-white/[0.1] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <Clock className="w-4 h-4 text-[#E2BE74] shrink-0" />
                      <span className="tabular-nums">{mins} min</span>
                    </button>
                  ))}

                  <button
                    type="button"
                    disabled={!activeVod}
                    data-remote-sleep-option="end_of_episode"
                    onClick={() => {
                      if (!activeVod) return;
                      triggerSoftHaptic(10);
                      setSleepTimer(
                        createEndOfEpisodeSleepTimer({
                          vodId: activeVod.id,
                          season: activeVod.season,
                          episode: activeVod.episode,
                        })
                      );
                      setOpenSheet(null);
                      showToast(
                        activeVod.type === 'series'
                          ? 'Sleep Timer: la final de episod'
                          : 'Sleep Timer: la final de film'
                      );
                    }}
                    className={`min-h-[52px] px-4 rounded-2xl border font-semibold text-sm inline-flex items-center justify-center gap-2 transition ${
                      activeVod
                        ? 'bg-[#E2BE74]/14 hover:bg-[#E2BE74]/24 active:scale-[0.98] border-[#E2BE74]/35 text-[#E2BE74] cursor-pointer'
                        : 'bg-white/[0.03] border-white/[0.06] text-white/30 cursor-not-allowed'
                    }`}
                  >
                    <Moon className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {activeVod?.type === 'movie' ? 'Final de film' : 'Final de episod'}
                    </span>
                  </button>
                </div>

                <p className="text-[11px] text-white/50 text-center">
                  Oprește automat redarea pe TV și boxele Sonos / Phantom la expirare.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
      {/* Draggable Floating Mini Player (works across Desktop, iPad, iPhone & PWA) */}
      {isMiniDetached && (
        <div
          ref={miniCardRef}
          className="fixed z-40"
          style={
            miniPos
              ? { left: `${miniPos.x}px`, top: `${miniPos.y}px` }
              : {
                  right: '16px',
                  bottom: isWideLayout
                    ? '20px'
                    : 'calc(5.25rem + env(safe-area-inset-bottom))',
                }
          }
        >
          {renderMiniPlayerSurface('floating')}
        </div>
      )}

      {/* Always-on-Top OS Floating Window via Document Picture-in-Picture (HTTPS Chrome/Edge/Arc) */}
      {pipWindow &&
        !pipWindow.closed &&
        createPortal(
          <div
            data-remote-theme={remoteTheme}
            className="filmio-remote-root min-h-[100dvh] w-full bg-black text-white"
          >
            {renderMiniPlayerSurface('pip')}
          </div>,
          pipWindow.document.body
        )}

      {/* Fullscreen Remote Player Modal (opens on cover/card click across Radio, Music, Live TV & VOD) */}
      <RemoteFullPlayerModal
        isOpen={isFullPlayerOpen && hasAnyActiveMedia}
        onClose={() => setIsFullPlayerOpen(false)}
        targetDeviceName={targetDevice?.deviceName || 'LG Smart TV'}
        activeVod={activeVod || null}
        activeLiveTv={
          activeLiveTv
            ? {
                ...activeLiveTv,
                logo: resolveSafeTvChannelLogo(activeLiveTv.name, activeLiveTv.logo),
              }
            : null
        }
        activeRadio={activeRadio || null}
        activeRadioInfo={activeRadioInfo}
        activeMusic={activeMusic || null}
        isPlaying={isPlayingAnything}
        shownVodSec={shownVodSec}
        shownVodPct={shownVodPct}
        liveMusicSec={liveMusicSec}
        shownMusicPct={shownMusicPct}
        onSeekVod={(sec) => {
          setLiveTickSec(sec);
          void sendCmd('seek_to', { seconds: sec });
        }}
        onPlayPause={() => {
          if (hardwareOnlyZoneId) {
            if (zoneRadioState) {
              void handleToggleZoneRadioPlayback();
            } else {
              void sendAudioZoneTransport(
                hardwareOnlyZoneId,
                isPlayingAnything ? 'pause' : 'play'
              ).catch(() => {});
            }
            return;
          }
          if (
            !isPlayingAnything &&
            radioOutputZoneId !== LOCAL_AUDIO_ZONE_ID &&
            (activeRadio || activeMusic)
          ) {
            handleSelectAudioZone(radioOutputZoneId);
            return;
          }
          void sendCmd('play_pause');
        }}
        onStop={() => {
          if (hardwareOnlyZoneId) {
            if (zoneRadioState) {
              void handleStopZoneRadio();
            } else {
              void sendAudioZoneTransport(hardwareOnlyZoneId, 'stop').catch(() => {});
            }
            return;
          }
          void sendCmd(activeRadio ? 'stop_radio' : 'close_player', undefined, 'Redare oprită');
        }}
        onPrev={() => {
          if (activeRadio) {
            handleStepRadioStation(-1);
            return;
          }
          if (hardwareOnlyZoneId) {
            void sendAudioZoneTransport(hardwareOnlyZoneId, 'seek', 0).catch(() => {});
            return;
          }
          if (activeLiveTv) {
            void sendCmd('tv_channel_step', { delta: -1 });
          } else if (activeMusic) {
            void sendCmd('music_transport', { action: 'prev' }, 'Piesa anterioară');
          } else {
            void sendCmd('prev_episode');
          }
        }}
        onNext={() => {
          if (activeRadio) {
            handleStepRadioStation(1);
            return;
          }
          if (hardwareOnlyZoneId) {
            showToast('Schimbă piesa din Filmio Hi-Fi');
            return;
          }
          if (activeLiveTv) {
            void sendCmd('tv_channel_step', { delta: 1 });
          } else if (activeMusic) {
            void sendCmd('music_transport', { action: 'next' }, 'Piesa următoare');
          } else {
            void sendCmd('next_episode');
          }
        }}
        onSendCommand={sendCmd}
        radioFavorites={radioFavorites}
        isCurrentRadioFavorite={isCurrentRadioFavorite}
        onToggleRadioFavorite={() => void handleToggleRemoteRadioFavorite()}
        onPickRadioStation={(st) =>
          void handlePlayRadioStation(st, hardwareOnlyZoneId || LOCAL_AUDIO_ZONE_ID)
        }
        onOpenDevices={() => setOpenSheet('devices')}
        onOpenAudioZones={
          !audioZonesState.remoteNetwork &&
          (audioZonesState.coreAvailable || onlineAudioZonesCount > 0)
            ? () => setIsAudioZonesModalOpen(true)
            : undefined
        }
        onOpenVodDetails={activeVod ? openActiveVodDetail : undefined}
        liveQualityBadge={liveQualityBadge}
        hardwareZoneVolume={cardVolumeTargetZone ? cardVolumeTargetZone.volume : null}
        hardwareZoneMuted={cardVolumeTargetZone ? Boolean(cardVolumeTargetZone.muted) : false}
        onSetHardwareZoneVolume={
          cardVolumeTargetZone
            ? (vol) => {
                const isSonosGroup =
                  cardVolumeTargetZone.kind === 'sonos' &&
                  (cardVolumeTargetZone.groupMemberIds?.length || 0) > 1;
                void setAudioZoneVolume(cardVolumeTargetZone.id, vol, {
                  group: isSonosGroup,
                });
                if (
                  vol > cardVolumeTargetZone.volume &&
                  (activeVod || activeLiveTv) &&
                  (activeVod?.muted ||
                    (typeof activeVod?.volume === 'number' && activeVod.volume < 0.98))
                ) {
                  void sendCmd('volume_set', { volume: 1 });
                }
              }
            : undefined
        }
        onToggleHardwareZoneMute={
          cardVolumeTargetZone ? handleCardVolumeMuteToggle : undefined
        }
      />

      {/* Film / Series Detail Modal (opens before playback when clicking Now Playing or ANY catalog/search/library card) */}
      <RemoteVodDetailModal
        item={detailModalItem}
        activeVod={activeVod || null}
        resumeProgress={
          detailModalItem
            ? [...continueItems, ...adult18Items].find(
                (c) =>
                  c.id === detailModalItem.id ||
                  (c.imdbId && detailModalItem.imdbId && c.imdbId === detailModalItem.imdbId) ||
                  (c.kpId && detailModalItem.kpId && String(c.kpId) === String(detailModalItem.kpId)) ||
                  (c.type === detailModalItem.type &&
                    c.name.toLowerCase() === detailModalItem.name.toLowerCase())
              ) || null
            : null
        }
        isSaved={Boolean(
          detailModalItem &&
            savedItems.some(
              (s) =>
                s.id === detailModalItem.id ||
                s.id === detailModalItem.imdbId ||
                (s.imdbId && detailModalItem.imdbId && s.imdbId === detailModalItem.imdbId)
            )
        )}
        targetDeviceName={targetDevice?.deviceName || 'TV'}
        onClose={() => setDetailModalItem(null)}
        onPlayOnTv={handlePlayFromDetailModal}
        onToggleSave={handleToggleFavoriteFromDetail}
        onChangeEpisodesSortDesc={handleSaveRemoteEpisodesSortDesc}
      />

      {/* Hi-Fi Audio Sources & Network Scanner Sheet (Sonos / Devialet / Manual IP / Signal Path) */}
      <AudioZonesModal
        isOpen={isAudioZonesModalOpen}
        onClose={() => setIsAudioZonesModalOpen(false)}
        onSelectZone={handleSelectAudioZone}
        currentTrackTitle={
          activeMusic?.title || activeRadio?.name || activeVod?.name || undefined
        }
        onOpenHiFiStudio={() => {
          triggerSoftHaptic(10);
          window.dispatchEvent(new CustomEvent('aether:open-hifi'));
        }}
      />
    </div>
  );
};
