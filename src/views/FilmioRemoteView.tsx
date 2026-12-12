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
  Wifi,
  Cloud,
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
  isAdult18WatchItem,
  resolveSafeVodPosterUrl,
  type CinemetaItem,
} from './smartTvLampaHelpers';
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
  isAdminJekaProfile,
  isLocalHomeServer,
  loadSharedActiveProfileId,
  loadSharedProfiles,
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
  fetchRemoteDevicesSnapshot,
  resolveRemoteApiEndpoint,
  sendRemoteCommand,
  subscribeRemoteDevices,
  type ResolvedRemoteEndpoint,
} from '../services/remoteControlClient';
import {
  formatRemoteTime,
  resolveStrictTargetDevice,
  type RemoteCommandType,
  type RemoteDeviceKind,
  type RemoteDeviceState,
  type RemoteMusicState,
  type RemoteProfileSummary,
  type RemoteRadioState,
} from '../utils/remoteControlProtocol';
import {
  CURATED_TOP_RUSSIAN_TV_SHOWS,
  searchIedemVod,
} from '../services/iedemVodService';
import {
  DEFAULT_SMART_FAVORITE_TV_CHANNELS,
  fetchTvChannelsByCountry,
} from '../services/tvApi';
import {
  DEFAULT_SMART_FAVORITE_RADIO_STATIONS,
} from '../store/useRadioStore';
import { fetchStationsByCountry } from '../services/radioBrowserApi';
import {
  fetchEpgForCountry,
  resolveChannelEpg,
  useEpgRevision,
} from '../services/epgService';
import {
  LOCAL_AUDIO_ZONE_ID,
  groupAudioZones,
  playTrackOnAudioZone,
  resolveSonosGroupHost,
  sendAudioZoneTransport,
  setActiveAudioZoneId,
  setAudioZoneMute,
  setAudioZoneVolume,
  useAudioZones,
} from '../services/audioZonesClient';
import {
  AudioZonesListPanel,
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
  | 'keyboard';

interface RemoteCatalogItem {
  id: string;
  imdbId?: string;
  kpId?: string;
  iedemFid?: number;
  name: string;
  type: 'movie' | 'series';
  poster?: string;
  releaseInfo?: string;
  rating?: string;
  networkBadge?: string;
  season?: number;
  episode?: number;
  currentTime?: number;
  duration?: number;
  updatedAt?: number;
  watched?: boolean;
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

const REMOTE_PREFERRED_DEVICE_KEY = 'filmio_remote_preferred_device_v1';

function getShortDeviceLabel(device: RemoteDeviceState | null | undefined): string {
  if (!device) return 'Sursă';
  if (device.deviceType === 'tv') return 'TV';
  if (device.deviceType === 'desktop') return 'Laptop';
  if (device.deviceType === 'tablet') return 'iPad';
  if (device.deviceType === 'phone') return 'Telefon';
  return device.deviceName || 'Sursă';
}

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
  const [unlockedProfileIds, setUnlockedProfileIds] = useState<Record<string, boolean>>(() => ({
    [loadSharedActiveProfileId() || 'p1']: true,
  }));
  const [pinPromptProfile, setPinPromptProfile] = useState<SharedTvProfile | null>(null);
  const [pinDraft, setPinDraft] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');

  const [endpoint, setEndpoint] = useState<ResolvedRemoteEndpoint | null>(null);
  const [isSseConnected, setIsSseConnected] = useState<boolean>(false);
  const [isRefreshingDevices, setIsRefreshingDevices] = useState<boolean>(false);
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

  const [activeTab, setActiveTab] = useState<RemoteTabId>('remote');
  const [selectedCatalogSection, setSelectedCatalogSection] =
    useState<RemoteBrowseSectionId>('movies');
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
    try {
      const stored = localStorage.getItem('filmio_remote_sidebar_v1');
      if (stored === '1') return true;
      if (stored === '0') return false;
    } catch {
      // ignore
    }
    return window.innerWidth >= 1180;
  });

  const toggleRemoteSidebar = useCallback(() => {
    triggerSoftHaptic(8);
    setIsSidebarOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('filmio_remote_sidebar_v1', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // Tab 3: Unified Search (driven directly from the persistent Top-Bar Search input)
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<RemoteCatalogItem[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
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
      } else if (
        prevTabBeforeSearchRef.current &&
        prevTabBeforeSearchRef.current !== 'search'
      ) {
        const restoreTab = prevTabBeforeSearchRef.current;
        prevTabBeforeSearchRef.current = null;
        setActiveTab(restoreTab);
      }
    },
    [activeTab]
  );

  const handleHeaderSearchClear = useCallback(() => {
    setSearchQuery('');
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

  const combinedSearchResults = useMemo(() => {
    const q = searchQuery.trim();
    if (q.length < 2) return [];
    const merged: RemoteCatalogItem[] = [];
    const seen = new Set<string>();
    const pushItem = (item: RemoteCatalogItem) => {
      const normKey = `${item.type}::${item.name.toLowerCase().replace(/[^a-zа-яё0-9]/gi, '')}`;
      if (!item.name || seen.has(normKey)) return;
      seen.add(normKey);
      merged.push(item);
    };
    // Instant local matches from user's own Library/Favorites (non-adult isolated)
    for (const item of [...continueItems, ...savedItems]) {
      if (matchesSmartSearch(item.name, q)) {
        pushItem({
          ...item,
          networkBadge: item.networkBadge || 'Biblioteca ta',
        });
      }
    }
    for (const item of searchResults) {
      pushItem(item);
    }
    return merged.slice(0, 36);
  }, [searchQuery, continueItems, savedItems, searchResults]);

  // Tab 4: Live TV, Radio & Audio Zones
  const [liveSubTab, setLiveSubTab] = useState<'tv' | 'radio' | 'audio'>('tv');
  const [tvFilter, setTvFilter] = useState<string>('');
  const [tvRegion, setTvRegion] = useState<'FAV' | 'RO' | 'RU' | 'MD'>('FAV');
  const [tvChannels, setTvChannels] = useState<TvChannel[]>(DEFAULT_SMART_FAVORITE_TV_CHANNELS);
  const [isLoadingTv, setIsLoadingTv] = useState<boolean>(false);

  const [radioFilter, setRadioFilter] = useState<string>('');
  const [radioRegion, setRadioRegion] = useState<'FAV' | 'RO' | 'RU' | 'IT'>('FAV');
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
    () => audioZonesState.zones.filter((z) => z.online).length,
    [audioZonesState.zones]
  );
  const activeHardwareAudioZone = useMemo(
    () =>
      audioZonesState.activeZoneId !== LOCAL_AUDIO_ZONE_ID
        ? audioZonesState.zones.find((z) => z.id === audioZonesState.activeZoneId && z.online) || null
        : null,
    [audioZonesState.activeZoneId, audioZonesState.zones]
  );

  useEpgRevision();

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
  const canAccessAdult18 = useMemo(
    () => canProfileAccessAdult(activeProfile),
    [activeProfile]
  );
  const canAccessKlubnichka = useMemo(
    () => canAccessAdult18 && isAdminJekaProfile(activeProfile),
    [canAccessAdult18, activeProfile]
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
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshDevicesSnapshot();
      }
    };
    window.addEventListener('aether:local-bridge-changed', onBridge);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      if (sub) sub.close();
      window.removeEventListener('aether:local-bridge-changed', onBridge);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [selectedProfileId]);

  // Sort connected devices predictably: TVs first, then Laptops/Desktops, then Tablets/Phones
  const sortedRemoteDevices = useMemo(
    () =>
      [...devices].sort(
        (a, b) =>
          getDeviceSortRank(a.deviceType) - getDeviceSortRank(b.deviceType) ||
          a.deviceName.localeCompare(b.deviceName)
      ),
    [devices]
  );

  const selectRemoteTargetDevice = useCallback(
    (deviceId: string, deviceName?: string) => {
      triggerSoftHaptic(8);
      setSelectedDeviceId(deviceId);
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

  // Strict target device resolver: when user explicitly pinned TV or Laptop, NEVER silently fall back to a different device!
  const isPinnedDeviceOffline = Boolean(
    selectedDeviceId && !devices.some((d) => d.deviceId === selectedDeviceId)
  );
  const targetDevice = useMemo(
    () => resolveStrictTargetDevice(devices, selectedDeviceId || null),
    [devices, selectedDeviceId]
  );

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
    const timer = window.setInterval(() => {
      const elapsed = Math.max(0, Math.floor((Date.now() - vodUpdatedAt) / 1000));
      const next = vodDuration > 0 ? Math.min(vodDuration, vodBaseTime + elapsed) : vodBaseTime + elapsed;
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
      refreshDevicesSnapshot,
      selectedProfileId,
      showToast,
      targetDevice?.deviceId,
      targetDevice?.deviceName,
    ]
  );

  // Load Continue Watching (with full per-episode watched map) & Favorites per active profile
  useEffect(() => {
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
              episodeProgressMap?: Record<string, RemoteEpisodeProgressEntry>;
              item?: RemoteCatalogItem;
            }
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
            const mergedItem: RemoteCatalogItem = {
              ...entry.item,
              id: entry.item.id || k,
              season: entry.season,
              episode: entry.episode,
              currentTime: entry.currentTime,
              duration: entry.duration,
              updatedAt: entry.updatedAt || 0,
              watched: Boolean(entry.watched || entry.isWatched),
              episodeProgressMap: entry.episodeProgressMap,
            };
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
          setContinueItems(normalList.slice(0, 48));
          setAdult18Items(canAccessAdult18 ? adultList.slice(0, 36) : []);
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
            cleanSaved.push(raw);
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
  }, [selectedProfileId, canAccessAdult18]);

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
        const [kpRes, movRes, serRes, ruRes, flRes] = await Promise.allSettled([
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
        ]);

        if (cancelled) return;
        const out: RemoteCatalogItem[] = [];
        const seen = new Set<string>();
        const pushUnique = (item: RemoteCatalogItem) => {
          const normKey = `${item.type}::${item.name.toLowerCase().replace(/[^a-zа-яё0-9]/gi, '')}`;
          if (!item.name || seen.has(normKey)) return;
          seen.add(normKey);
          out.push(item);
        };

        if (ruRes.status === 'fulfilled' && Array.isArray(ruRes.value)) {
          for (const item of ruRes.value.slice(0, 10)) {
            pushUnique({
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
          for (const item of flRes.value.items.slice(0, 8)) {
            pushUnique({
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
            for (const m of res.value.metas.slice(0, 10)) {
              pushUnique({
                id: m.imdb_id || m.id,
                imdbId: m.imdb_id || (String(m.id || '').startsWith('tt') ? m.id : undefined),
                type: m.type === 'series' ? 'series' : 'movie',
                name: m.name,
                poster: m.poster,
                releaseInfo: m.releaseInfo,
                rating: m.imdbRating ? String(m.imdbRating) : undefined,
              });
            }
          }
        }

        if (kpRes.status === 'fulfilled' && Array.isArray(kpRes.value?.items)) {
          for (const f of kpRes.value.items.slice(0, 10)) {
            const title = f.nameRu || f.nameOriginal || f.nameEn || '';
            if (!title) continue;
            const isSer = f.type === 'TV_SERIES' || f.type === 'MINI_SERIES' || f.type === 'TV_SHOW';
            pushUnique({
              id: f.imdbId || `kp_${f.kinopoiskId}`,
              imdbId: f.imdbId || undefined,
              kpId: f.kinopoiskId ? String(f.kinopoiskId) : undefined,
              type: isSer ? 'series' : 'movie',
              name: title,
              poster: f.posterUrlPreview || f.posterUrl,
              releaseInfo: f.year ? String(f.year) : undefined,
              rating: f.ratingKinopoisk ? String(f.ratingKinopoisk) : undefined,
            });
          }
        }

        setSearchResults(out.slice(0, 30));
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
          if (!cancelled) setTvChannels(favs);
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

  // Load profile Radio Favorites once per profile so Full Player heart & switcher stay accurate
  useEffect(() => {
    let cancelled = false;
    const loadFavorites = async () => {
      try {
        const res = await fetch(
          `/api/tv-radio-favorites?profileId=${encodeURIComponent(selectedProfileId)}`,
          { cache: 'no-store' }
        ).catch(() => null);
        const data = res && res.ok ? await res.json().catch(() => null) : null;
        if (cancelled) return;
        if (Array.isArray(data?.stations) && data.stations.length > 0) {
          setRadioFavorites(dedupeRadioFavoriteStations(data.stations as Station[]));
        } else {
          setRadioFavorites(dedupeRadioFavoriteStations(DEFAULT_SMART_FAVORITE_RADIO_STATIONS));
        }
      } catch {
        // Keep current favorites on transient network failure
      }
    };
    void loadFavorites();
    return () => {
      cancelled = true;
    };
  }, [selectedProfileId]);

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
            `/api/tv-radio-favorites?profileId=${encodeURIComponent(selectedProfileId)}`,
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

  const handleSelectAudioZone = useCallback(
    (zoneId: string) => {
      triggerSoftHaptic(10);
      const pickedZone =
        zoneId === LOCAL_AUDIO_ZONE_ID
          ? null
          : audioZonesState.zones.find((z) => z.id === zoneId) || null;

      // If Radio Live is actively playing from /remote on a hardware speaker and user picks another speaker,
      // seamlessly transfer the live Radio station to the new speaker (Phantom <-> Sonos)!
      if (zoneRadioState?.playing && pickedZone && pickedZone.online && pickedZone.id !== zoneRadioState.zoneId) {
        setActiveAudioZoneId(zoneId);
        setRadioOutputZoneId(zoneId);
        void handlePlayRadioStation(zoneRadioState.station, zoneId);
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

  const handleChooseProfile = (prof: SharedTvProfile) => {
    if (prof.pin && !unlockedProfileIds[prof.id]) {
      setPinPromptProfile(prof);
      setPinDraft('');
      setPinError('');
      return;
    }
    setSelectedProfileId(prof.id);
    setSelectedDeviceId('');
    saveSharedActiveProfileId(prof.id);
    setOpenSheet(null);
    showToast(`Profil activ: ${prof.name}`);
  };

  const handleConfirmPin = (digit: string) => {
    if (!pinPromptProfile) return;
    const next = (pinDraft + digit).slice(0, 4);
    setPinDraft(next);
    setPinError('');
    if (next.length === 4) {
      if (next === String(pinPromptProfile.pin).trim()) {
        setUnlockedProfileIds((prev) => ({ ...prev, [pinPromptProfile.id]: true }));
        setSelectedProfileId(pinPromptProfile.id);
        setSelectedDeviceId('');
        saveSharedActiveProfileId(pinPromptProfile.id);
        setPinPromptProfile(null);
        setPinDraft('');
        setOpenSheet(null);
        showToast(`Profil activ: ${pinPromptProfile.name}`);
      } else {
        triggerSoftHaptic(40);
        setPinError('PIN incorect');
        setPinDraft('');
      }
    }
  };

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

  const activeVod = targetDevice?.mode === 'vod' ? targetDevice.vod : null;
  const activeLiveTv = targetDevice?.mode === 'live_tv' ? targetDevice.liveTv : null;
  const tvActiveRadio = targetDevice?.mode === 'radio' ? targetDevice.radio : null;
  const tvActiveMusic = targetDevice?.mode === 'music' ? targetDevice.music : null;

  const playingHardwareZone = useMemo(() => {
    if (activeVod || activeLiveTv || tvActiveRadio || tvActiveMusic) return null;
    // Only surface a hardware home speaker if the user explicitly selected it in THIS session
    if (
      activeHardwareAudioZone?.currentTrack &&
      (activeHardwareAudioZone.transportState === 'PLAYING' ||
        activeHardwareAudioZone.transportState === 'PAUSED')
    ) {
      return activeHardwareAudioZone;
    }
    return null;
  }, [
    activeVod,
    activeLiveTv,
    tvActiveRadio,
    tvActiveMusic,
    activeHardwareAudioZone,
  ]);

  const baseActiveRadio = useMemo((): RemoteRadioState | null => {
    if (tvActiveRadio) return tvActiveRadio;
    if (activeVod || activeLiveTv || tvActiveMusic) return null;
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
  }, [
    tvActiveRadio,
    activeVod,
    activeLiveTv,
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
    if (tvActiveMusic) return tvActiveMusic;
    if (activeVod || activeLiveTv || tvActiveRadio || zoneRadioState) return null;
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
    tvActiveMusic,
    activeVod,
    activeLiveTv,
    tvActiveRadio,
    zoneRadioState,
    playingHardwareZone,
  ]);

  const activeRadioInfo = useMemo(
    () => (activeRadio ? resolveRadioTrackDisplay(activeRadio) : null),
    [activeRadio]
  );

  const hardwareOnlyZoneId =
    !activeVod && !activeLiveTv && !tvActiveRadio && !tvActiveMusic
      ? zoneRadioState?.zoneId || playingHardwareZone?.id || null
      : null;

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
          c.name.toLowerCase() === activeVod.name.toLowerCase()
      ) ||
      adult18Items.find(
        (c) =>
          (c.imdbId && activeSeriesImdbId && c.imdbId === activeSeriesImdbId) ||
          c.id === activeVod.id ||
          c.name.toLowerCase() === activeVod.name.toLowerCase()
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
    const alreadySaved = radioFavorites.some((st) => isSameRadioStation(st, probe));
    let nextFavorites: Station[];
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
        stationuuid: activeRadio.stationuuid || `custom-${Date.now()}`,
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

    try {
      await fetch(`/api/tv-radio-favorites?profileId=${encodeURIComponent(selectedProfileId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updatedAt: Date.now(), stations: nextFavorites }),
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

  const {
    isSupported: isControlCenterSupported,
    isActive: isControlCenterActive,
    isAutoEnabled: isControlCenterAutoEnabled,
    toggleControlCenter,
  } = useAppleControlCenterBridge({
    activeVod: activeVod || null,
    activeLiveTv: activeLiveTv || null,
    activeRadio: activeRadio || null,
    activeMusic: activeMusic || null,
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

  const quickCatalogShortcuts = [
    { id: 'home', label: 'Acasă' },
    { id: 'movies', label: 'Filme' },
    { id: 'series', label: 'Seriale' },
    { id: 'imdb', label: 'Top IMDb' },
    { id: 'uhd_4k', label: '4K UHD' },
    { id: 'iedem_vod', label: 'Kinozal RU' },
    { id: 'ru_shows', label: 'Emisiuni RU' },
    { id: 'tv', label: 'TV Online' },
    { id: 'radio', label: 'Radio' },
  ];

  const openActiveVodDetail = useCallback(() => {
    if (!activeVod) return;
    triggerSoftHaptic(8);
    const matchingLib =
      continueItems.find(
        (c) =>
          (c.imdbId && activeVod.imdbId && c.imdbId === activeVod.imdbId) ||
          c.id === activeVod.id ||
          c.name.toLowerCase() === activeVod.name.toLowerCase()
      ) ||
      savedItems.find(
        (s) =>
          (s.imdbId && activeVod.imdbId && s.imdbId === activeVod.imdbId) ||
          s.id === activeVod.id ||
          s.name.toLowerCase() === activeVod.name.toLowerCase()
      );
    setDetailModalItem({
      id: activeVod.imdbId || activeVod.id,
      imdbId: activeVod.imdbId || matchingLib?.imdbId,
      kpId: matchingLib?.kpId,
      iedemFid: matchingLib?.iedemFid,
      name: activeVod.name,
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

  // Reusable Remote Deck (pinned on left in desktop split view, main view on mobile 'remote' tab)
  const renderRemoteDeck = () => (
    <div className="space-y-4">
      {/* Quick 1-Tap Source Switcher when 2+ devices (e.g. TV + Laptop) are online */}
      {sortedRemoteDevices.length > 1 && (
        <div
          data-remote-source-switcher="true"
          className="rounded-2xl bg-[#121318] border border-white/[0.08] p-1.5 flex items-center gap-1.5 overflow-x-auto remote-no-scrollbar"
        >
          {sortedRemoteDevices.map((dev) => {
            const isSelected = targetDevice?.deviceId === dev.deviceId;
            const isDevPlaying = dev.mode !== 'idle';
            return (
              <button
                key={`src_sw_${dev.deviceId}`}
                type="button"
                data-remote-source-btn={dev.deviceType}
                aria-pressed={isSelected}
                onClick={() => selectRemoteTargetDevice(dev.deviceId, dev.deviceName)}
                style={{ touchAction: 'manipulation' }}
                className={`min-h-[40px] flex-1 min-w-0 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap ${
                  isSelected
                    ? 'bg-[#E2BE74] text-black shadow-sm'
                    : 'bg-white/[0.04] hover:bg-white/[0.1] text-white/80'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isDevPlaying
                      ? isSelected
                        ? 'bg-emerald-700'
                        : 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]'
                      : isSelected
                        ? 'bg-black/35'
                        : 'bg-white/30'
                  }`}
                />
                <DeviceGlyph kind={dev.deviceType} className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{dev.deviceName}</span>
              </button>
            );
          })}
        </div>
      )}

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

        {/* Top-Right Compact Action Icons: Mini Player + Apple Control Center */}
        <div className="absolute top-4 right-4 z-10 flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handlePopoutMiniWindow()}
            aria-label="Detașează Mini Player în fereastră separată"
            title="Detașează Mini Player (fereastră separată)"
            className="w-11 h-11 rounded-full bg-white/[0.1] hover:bg-white/[0.18] active:scale-95 text-white/90 hover:text-[#E2BE74] flex items-center justify-center transition cursor-pointer"
          >
            <PictureInPicture2 className="w-[19px] h-[19px]" />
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
              className={`relative w-11 h-11 rounded-full flex items-center justify-center border transition active:scale-95 cursor-pointer ${
                isControlCenterActive
                  ? 'bg-[#E2BE74]/20 border-[#E2BE74]/50 text-[#E2BE74]'
                  : isControlCenterAutoEnabled
                    ? 'bg-white/[0.1] hover:bg-white/[0.18] border-[#E2BE74]/30 text-[#E2BE74]'
                    : 'bg-white/[0.08] hover:bg-white/[0.15] border-white/[0.1] text-white/45'
              }`}
            >
              <Airplay className="w-[18px] h-[18px]" />
              {isControlCenterActive && (
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.95)] absolute top-1.5 right-1.5"
                />
              )}
            </button>
          )}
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

              <button
                type="button"
                onClick={openActiveVodDetail}
                aria-label={`Vezi detalii pentru ${activeVod.name}`}
                style={{ touchAction: 'manipulation' }}
                className="group min-w-0 flex-1 space-y-2.5 pr-12 text-left rounded-2xl -m-1.5 p-1.5 hover:bg-white/[0.04] active:scale-[0.99] transition cursor-pointer"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-semibold bg-[#E2BE74]/18 text-[#E2BE74] border border-[#E2BE74]/30">
                    {activeVod.isLoading
                      ? 'Se încarcă'
                      : activeVod.paused
                        ? 'Pauză'
                        : 'Redă acum'}
                  </span>
                  {activeVod.qualityBadge && (
                    <span className="px-2.5 py-1 rounded-full text-[13px] font-medium bg-white/[0.09] text-white/85">
                      {activeVod.qualityBadge}
                    </span>
                  )}
                </div>

                <h1 className="text-[24px] sm:text-[28px] xl:text-[24px] leading-tight font-bold text-white line-clamp-2 group-hover:text-[#E2BE74] transition-colors">
                  {activeVod.name}
                </h1>

                <p className="text-base sm:text-[17px] xl:text-[15px] font-semibold text-white/80 truncate">
                  {activeVod.type === 'series' && activeVod.season && activeVod.episode
                    ? `Sezonul ${activeVod.season} · Episodul ${activeVod.episode}${
                        activeVod.releasedCount && activeVod.totalCount && activeVod.releasedCount < activeVod.totalCount
                          ? ` (Ieșite ${activeVod.releasedCount}/${activeVod.totalCount})`
                          : ''
                      }`
                    : activeVod.year || 'Film'}
                </p>

                <div className="flex items-center gap-2 text-sm xl:text-[13px] text-white/60 truncate">
                  {activeVod.activeAudioLabel && (
                    <span className="truncate">Audio: {activeVod.activeAudioLabel}</span>
                  )}
                  {activeVod.activeSubLabel && (
                    <span className="truncate">· Sub: {activeVod.activeSubLabel}</span>
                  )}
                </div>

                <div className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#E2BE74] pt-1">
                  <span>Detalii & {activeVod.type === 'series' ? 'Episoade' : 'Info'}</span>
                  <ChevronRight className="w-4 h-4" />
                </div>
              </button>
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
            {activeLiveTv.logo ? (
              <img
                src={activeLiveTv.logo}
                alt={activeLiveTv.name}
                className="w-16 h-16 rounded-2xl object-contain bg-white/10 p-2 shrink-0 border border-white/10 group-hover:scale-[1.03] transition-transform"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[#1A1C24] border border-white/10 shrink-0 flex items-center justify-center text-[#E2BE74]">
                <Tv className="w-7 h-7" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1 pr-12">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/25">
                TV Live
              </span>
              <h1 className="text-[19px] font-semibold text-white group-hover:text-[#E2BE74] transition-colors truncate">
                {activeLiveTv.name}
              </h1>
              {activeLiveTv.epgTitle && (
                <p className="text-sm text-white/75 truncate">{activeLiveTv.epgTitle}</p>
              )}
              {activeLiveTv.epgNext && (
                <p className="text-xs text-white/50 truncate">Urmează: {activeLiveTv.epgNext}</p>
              )}
            </div>
          </button>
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
            <div className="min-w-0 flex-1 space-y-2 pr-12">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E2BE74]/18 text-[#E2BE74] border border-[#E2BE74]/30">
                  {activeRadio.paused ? 'Radio în pauză' : 'Radio Live'}
                </span>
                {activeRadioInfo.hasSongInfo && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-white/[0.09] text-white/85 truncate max-w-[160px]">
                    {activeRadioInfo.stationName}
                  </span>
                )}
                {activeRadio.zoneName && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-300 truncate max-w-[130px]">
                    {activeRadio.zoneName}
                  </span>
                )}
              </div>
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
              <div className="min-w-0 flex-1 space-y-2 pr-12">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E2BE74]/18 text-[#E2BE74] border border-[#E2BE74]/30">
                    {activeMusic.paused ? 'Muzică în pauză' : 'Muzică'}
                  </span>
                  {activeMusic.zoneName && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300 truncate max-w-[150px]">
                      {activeMusic.zoneName}
                    </span>
                  )}
                </div>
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
                    : `Niciun TV activ pe ${activeProfile?.name || 'cont'}`}
                </h1>
                <p className="text-sm text-white/55">
                  {targetDevice
                    ? 'Alege un film, serial, canal TV sau post Radio și pornește-l direct pe ecran.'
                    : 'Deschide Filmio pe LG Smart TV sau pe alt dispozitiv cu acest cont.'}
                </p>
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
                onClick={() => setActiveTab('live')}
                className="min-h-[44px] rounded-2xl bg-[#1A1C24] hover:bg-white/10 text-white text-xs font-medium flex items-center justify-center gap-1.5 border border-white/[0.07] cursor-pointer"
              >
                <Tv className="w-4 h-4 text-[#E2BE74]" />
                <span>TV & Radio</span>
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
            className="w-13 h-13 min-w-[52px] min-h-[52px] rounded-full bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white flex flex-col items-center justify-center border border-white/[0.07] transition cursor-pointer"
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
            className="w-13 h-13 min-w-[52px] min-h-[52px] rounded-full bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white flex flex-col items-center justify-center border border-white/[0.07] transition cursor-pointer"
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
                  onClick={() => void sendCmd('cycle_fit', undefined, 'Aspect ecran schimbat')}
                  className="min-h-[44px] px-3 rounded-2xl bg-[#1A1C24] hover:bg-white/12 text-white text-xs font-medium inline-flex items-center justify-center gap-2 border border-white/[0.08] cursor-pointer min-w-0"
                >
                  <Maximize2 className="w-4 h-4 text-white/75 shrink-0" />
                  <span className="truncate">Aspect ecran</span>
                </button>
              </>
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
                !activeVod ? 'col-span-2' : ''
              }`}
            >
              <Power className="w-4 h-4 shrink-0" />
              <span className="truncate">Oprește redarea</span>
            </button>
          </div>
        )}
      </section>

      {/* Precision TV Navigation Pad (Compact Swipe Touchpad / D-Pad Switchable) + Utility Strip */}
      <section className="rounded-[24px] bg-[#121318] border border-white/[0.08] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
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

        {/* Utility Row: Back, Home, Volume-, Mute, Volume+ */}
        <div className="grid grid-cols-5 gap-1.5">
          <button
            type="button"
            aria-label="Înapoi"
            onClick={() => void sendCmd('dpad', { key: 'back' })}
            className="min-h-[44px] rounded-xl bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white/90 flex items-center justify-center border border-white/[0.07] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Acasă TV"
            onClick={() => void sendCmd('dpad', { key: 'home' }, 'Acasă pe TV')}
            className="min-h-[44px] rounded-xl bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white/90 flex items-center justify-center border border-white/[0.07] cursor-pointer"
          >
            <Home className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Volum minus"
            onClick={() => void sendCmd('volume_delta', { delta: -0.1 })}
            className="min-h-[44px] rounded-xl bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white/90 flex items-center justify-center border border-white/[0.07] cursor-pointer"
          >
            <Volume1 className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Mut"
            onClick={() => void sendCmd('mute_toggle')}
            className={`min-h-[44px] rounded-xl active:scale-95 flex items-center justify-center border cursor-pointer ${
              activeVod?.muted
                ? 'bg-red-500/20 text-red-300 border-red-400/30'
                : 'bg-[#1A1C24] hover:bg-white/12 text-white/90 border-white/[0.07]'
            }`}
          >
            <VolumeX className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Volum plus"
            onClick={() => void sendCmd('volume_delta', { delta: 0.1 })}
            className="min-h-[44px] rounded-xl bg-[#1A1C24] hover:bg-white/12 active:scale-95 text-white/90 flex items-center justify-center border border-white/[0.07] cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
          </button>
        </div>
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
      const launchCatalogItem = (item: RemoteCatalogItem) => {
        const dur = item.duration && item.duration > 60 ? item.duration : 2700;
        const pct =
          item.currentTime && item.currentTime > 10
            ? Math.min(100, Math.max(4, Math.round((item.currentTime / dur) * 100)))
            : 0;
        void sendCmd(
          'open_vod',
          {
            item,
            season: item.season,
            episode: item.episode,
            autoPlay: true,
            startSec: pct < 92 ? item.currentTime : 0,
          },
          `Trimis pe TV: ${item.name}`
        );
      };

      const renderCompactCard = (item: RemoteCatalogItem) => {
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
            className="group text-left rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] p-2.5 flex items-center gap-3 active:scale-[0.99] transition cursor-pointer min-w-0"
          >
            {item.poster ? (
              <img
                src={item.poster}
                alt={item.name}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-11 h-16 rounded-xl object-cover shrink-0 bg-zinc-900"
              />
            ) : (
              <div className="w-11 h-16 rounded-xl bg-[#1A1C24] shrink-0 flex items-center justify-center text-white/40">
                <Film className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-sm font-semibold text-white truncate group-hover:text-[#E2BE74] transition-colors">
                {item.name}
              </div>
              <div className="text-xs text-white/60 tabular-nums truncate">
                {item.type === 'series' && item.season && item.episode
                  ? `S${item.season}:E${item.episode}`
                  : item.type === 'series'
                    ? 'Serial'
                    : 'Film'}
                {item.currentTime ? ` · ${formatRemoteTime(item.currentTime)}` : ''}
              </div>
              {pct > 0 && (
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
              className="w-10 h-10 rounded-full bg-[#E2BE74]/15 hover:bg-[#E2BE74] text-[#E2BE74] hover:text-black flex items-center justify-center shrink-0 transition cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current ml-0.5" />
            </button>
          </div>
        );
      };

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
                      {item.poster ? (
                        <img
                          src={item.poster}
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
                      {pct > 0 && (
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
                        {item.currentTime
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
                <p className="text-xs text-white/55 truncate">
                  Pornește instant pe {targetDevice?.deviceName || 'TV'}
                </p>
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
            /* Smart Structured Overview: Top 4 Recent + Compact Horizontal Category Rails */
            <div className="space-y-5">
              {continueItems.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-white inline-flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#E2BE74]" />
                    <span>Recente</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
          {/* Quick Browse Catalog Categories inside Remote */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {quickCatalogShortcuts.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => {
                  triggerSoftHaptic(8);
                  if (sc.id === 'tv' || sc.id === 'radio') {
                    setLiveSubTab(sc.id);
                    setActiveTab('live');
                  } else {
                    setSelectedCatalogSection(sc.id as RemoteBrowseSectionId);
                    setActiveTab('catalog');
                  }
                }}
                className="shrink-0 min-h-[40px] px-3.5 rounded-full bg-[#121318] hover:bg-white/10 text-white/85 text-xs font-medium border border-white/[0.08] cursor-pointer"
              >
                {sc.label}
              </button>
            ))}
          </div>

          {trimmedSearch.length >= 2 ? (
            <div className="space-y-3">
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

              {isSearching && combinedSearchResults.length === 0 ? (
                <div className="py-10 text-center text-sm text-white/55">
                  Se caută în cataloage...
                </div>
              ) : combinedSearchResults.length === 0 ? (
                <div className="py-10 text-center text-sm text-white/55">
                  Niciun rezultat pentru „{trimmedSearch}”.
                </div>
              ) : (
                <div className="space-y-2.5" data-remote-search-results="true">
                  {combinedSearchResults.map((item) => (
                    <div
                      key={`${item.id}_${item.name}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => setDetailModalItem(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setDetailModalItem(item);
                        }
                      }}
                      className="group rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] p-3 flex items-center gap-3 min-w-0 cursor-pointer transition"
                    >
                      {item.poster ? (
                        <img
                          src={item.poster}
                          alt={item.name}
                          className="w-12 h-18 rounded-xl object-cover shrink-0 bg-zinc-900"
                        />
                      ) : (
                        <div className="w-12 h-18 rounded-xl bg-[#1A1C24] shrink-0 flex items-center justify-center text-white/40">
                          <Film className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-white truncate group-hover:text-[#E2BE74] transition-colors">
                          {item.name}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-white/55 mt-0.5 flex-wrap">
                          <span>{item.type === 'series' ? 'Serial' : 'Film'}</span>
                          {item.releaseInfo && <span>· {item.releaseInfo}</span>}
                          {item.rating && <span className="text-[#E2BE74]">★ {item.rating}</span>}
                          {item.networkBadge && (
                            <span className="px-1.5 py-0.5 rounded bg-white/[0.08] text-white/75 text-[11px]">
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
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-white/80">Emisiuni populare</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {CURATED_TOP_RUSSIAN_TV_SHOWS.slice(0, 8).map((show) => {
                  const mapped: RemoteDetailItem = {
                    id: show.kpId ? `kp_${show.kpId}` : `iedem_${show.fid}`,
                    kpId: show.kpId ? String(show.kpId) : undefined,
                    iedemFid: show.fid > 0 ? show.fid : undefined,
                    name: show.title,
                    type: show.type === 'multistream' ? 'series' : 'movie',
                    poster: show.img,
                    releaseInfo: show.year ? String(show.year) : undefined,
                    description: show.description,
                    networkBadge: show.networkBadge,
                  };
                  return (
                    <button
                      key={mapped.id}
                      type="button"
                      onClick={() => setDetailModalItem(mapped)}
                      className="text-left rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] p-2.5 flex items-center gap-3 cursor-pointer min-w-0"
                    >
                      {mapped.poster && (
                        <img
                          src={mapped.poster}
                          alt={mapped.name}
                          className="w-12 h-14 rounded-xl object-cover shrink-0 bg-zinc-900"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-white truncate">{mapped.name}</div>
                        <div className="text-xs text-white/50 truncate">
                          {show.networkBadge || 'Emisiune'}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-white/40 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (tab === 'catalog') {
      return (
        <RemoteCatalogBrowser
          section={selectedCatalogSection}
          targetDeviceName={targetDevice?.deviceName || 'TV'}
          onSelectItem={(item) => setDetailModalItem(item)}
          onOpenSectionOnTv={(secId, label) =>
            void sendCmd('navigate_section', { section: secId }, `Deschis pe TV: ${label}`)
          }
        />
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
                <p className="text-xs text-white/55 truncate">
                  Catalog separat 18+ · pornește direct pe {targetDevice?.deviceName || 'TV'}
                </p>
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
                      {item.poster ? (
                        <img
                          src={resolveSafeVodPosterUrl(item) || item.poster}
                          alt={item.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-11 h-16 rounded-xl object-cover shrink-0 bg-zinc-900"
                        />
                      ) : (
                        <div className="w-11 h-16 rounded-xl bg-[#1A1C24] shrink-0 flex items-center justify-center text-white/40">
                          <Film className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm font-semibold text-white truncate">{item.name}</div>
                        <div className="text-xs text-white/60 tabular-nums truncate">
                          {item.type === 'series' && item.season && item.episode
                            ? `S${item.season}:E${item.episode}`
                            : item.type === 'series'
                              ? 'Serial'
                              : 'Film'}
                          {item.currentTime ? ` · ${formatRemoteTime(item.currentTime)}` : ''}
                        </div>
                        {pct > 0 && (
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
                <p className="text-xs text-white/55 truncate">
                  Privat · fără istoric · redă direct pe {targetDevice?.deviceName || 'TV'}
                </p>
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

    // Tab 4: Live TV, Radio & Hi-Fi Audio Zones (hide Home Audio Zones tab when on a remote/office network!)
    const liveSubTabs: Array<{ id: 'tv' | 'radio' | 'audio'; label: string }> = [
      { id: 'tv', label: 'TV Live' },
      { id: 'radio', label: 'Radio Live' },
    ];
    if (!audioZonesState.remoteNetwork && (audioZonesState.coreAvailable || onlineAudioZonesCount > 0)) {
      liveSubTabs.push({
        id: 'audio',
        label:
          onlineAudioZonesCount > 0
            ? `Surse Audio (${onlineAudioZonesCount})`
            : 'Surse Audio',
      });
    }
    return (
      <div className="space-y-4">
        <div className="inline-flex rounded-full bg-[#121318] p-1 border border-white/[0.08] w-full">
          {liveSubTabs.map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => setLiveSubTab(sub.id)}
              className={`flex-1 min-h-[40px] rounded-full text-xs font-semibold transition cursor-pointer ${
                liveSubTab === sub.id
                  ? 'bg-[#E2BE74] text-black'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              {sub.label}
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
                  const isCurrent = activeLiveTv?.id === ch.id;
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
                      {ch.logo ? (
                        <img
                          src={ch.logo}
                          alt={ch.name}
                          className="w-11 h-11 rounded-xl object-contain bg-white/10 p-1.5 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-[#1A1C24] flex items-center justify-center text-white/50 shrink-0">
                          <Tv className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-white truncate">{ch.name}</div>
                        <div className="text-xs text-white/55 truncate">
                          {epg?.now?.title || ch.group || 'Transmisiune live'}
                        </div>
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
                        triggerSoftHaptic(8);
                        const primarySyncId = audioZonesState.airplaySyncMemberIds[0];
                        setRadioOutputZoneId(primarySyncId);
                        setActiveAudioZoneId(primarySyncId);
                        if (zoneRadioState?.playing) {
                          void handlePlayRadioStation(zoneRadioState.station, primarySyncId);
                        } else {
                          showToast(
                            `Radio pregătit pe Grup AirPlay 2 (${audioZonesState.airplaySyncMemberIds.length} boxe)`
                          );
                        }
                      }}
                      className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                        audioZonesState.airplaySyncMemberIds.includes(radioOutputZoneId)
                          ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                          : 'bg-[#E2BE74]/15 text-[#E2BE74] border-[#E2BE74]/40 hover:bg-[#E2BE74]/25'
                      }`}
                    >
                      <Speaker className="w-3.5 h-3.5" />
                      <span>
                        Grup Sync ({audioZonesState.airplaySyncMemberIds.length} boxe)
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
                            triggerSoftHaptic(8);
                            setRadioOutputZoneId(z.id);
                            setActiveAudioZoneId(z.id);
                            if (zoneRadioState?.playing) {
                              void handlePlayRadioStation(zoneRadioState.station, z.id);
                            } else {
                              showToast(`Radio pregătit pe ${z.name}`);
                            }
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

        {liveSubTab === 'audio' && (
          <div className="space-y-3">
            <AudioZonesListPanel
              onSelectZone={handleSelectAudioZone}
              currentTrackTitle={
                activeMusic?.title || activeRadio?.name || activeVod?.name || undefined
              }
              showSignalPath
            />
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
            ] as const
          ).map((sec) => {
            const isSel = activeTab === 'catalog' && selectedCatalogSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => pickBrowseCatalog(sec.id)}
                className={itemCls(isSel)}
              >
                <span className="truncate">{sec.label}</span>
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
          {!audioZonesState.remoteNetwork &&
            (audioZonesState.coreAvailable || onlineAudioZonesCount > 0) && (
              <button
                type="button"
                onClick={() => {
                  setLiveSubTab('audio');
                  setActiveTab('live');
                  if (closeOnPick) setIsSidebarOpen(false);
                }}
                className={itemCls(activeTab === 'live' && liveSubTab === 'audio')}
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
  const wideMaxWidthCls = isWideLayout
    ? isFullPageCatalog || isMiniDetached
      ? 'max-w-[1440px]'
      : isSidebarOpen
        ? 'max-w-7xl'
        : 'max-w-5xl'
    : 'max-w-5xl';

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
        ? `Sezonul ${activeVod.season} · Episodul ${activeVod.episode}`
        : activeVod.year || 'Film'
      : activeLiveTv
        ? activeLiveTv.epgTitle || 'TV Live'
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
      activeLiveTv?.logo ||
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
                  ? `Surse Audio (${onlineAudioZonesCount} boxe)`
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
                {activeVod?.qualityBadge && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-white/[0.07] text-white/75">
                    {activeVod.qualityBadge}
                  </span>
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
              aria-label="Volum minus"
              onClick={() => void sendCmd('volume_delta', { delta: -0.1 })}
              className="min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white/90 flex items-center justify-center border border-white/[0.07] cursor-pointer"
            >
              <Volume1 className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Mut"
              onClick={() => void sendCmd('mute_toggle')}
              className={`min-h-[38px] rounded-xl flex items-center justify-center border cursor-pointer ${
                activeVod?.muted
                  ? 'bg-red-500/20 text-red-300 border-red-400/30'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/90 border-white/[0.07]'
              }`}
            >
              <VolumeX className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Volum plus"
              onClick={() => void sendCmd('volume_delta', { delta: 0.1 })}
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
      {isMiniPopupMode ? (
        renderMiniPlayerSurface('popup')
      ) : (
        <>
          {/* Floating Liquid Glass Top Header — Slightly larger, more comfortable status bar on Mobile & iPad */}
          <header
        className="sticky top-0 z-30 px-3 pt-2 pb-2.5"
        style={{
          paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
          background:
            remoteTheme === 'light'
              ? 'linear-gradient(to bottom, rgba(243,243,247,0.96) 0%, rgba(243,243,247,0.88) 84%, rgba(243,243,247,0) 100%)'
              : 'linear-gradient(to bottom, rgba(0,0,0,0.96) 0%, rgba(0,0,0,0.88) 84%, rgba(0,0,0,0) 100%)',
        }}
      >
        <div
          className={`${wideMaxWidthCls} mx-auto apple-liquid-glass rounded-full px-2.5 py-2 xl:px-2 xl:py-1.5 flex items-center justify-between gap-1.5 transition-[max-width] duration-200`}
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
              className="min-h-[44px] pl-1.5 pr-2.5 rounded-full hover:bg-white/10 inline-flex items-center gap-2 transition cursor-pointer min-w-0 shrink"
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
              <span className="text-sm font-semibold text-white truncate max-w-[82px] sm:max-w-[116px]">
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

          {/* Right Action Cluster: Device Selector + Hi-Fi + Dark/Light + Fullscreen */}
          <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink-0">
            <button
              type="button"
              data-remote-device-picker="true"
              aria-label={targetDevice ? `Sursă activă: ${targetDevice.deviceName} (apasă pentru schimbare)` : 'Alege TV sau Laptop'}
              title="Alege sursa controlată (TV / Laptop / iPad)"
              onClick={() => setOpenSheet('devices')}
              className="min-h-[44px] px-2 sm:px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.08] inline-flex items-center gap-1.5 sm:gap-2 transition cursor-pointer min-w-0"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  targetDevice
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                    : 'bg-white/30'
                }`}
              />
              <DeviceGlyph
                kind={targetDevice?.deviceType || 'tv'}
                className="w-4 h-4 text-[#E2BE74] shrink-0"
              />
              <span className="sm:hidden text-xs font-semibold text-white truncate max-w-[46px]">
                {getShortDeviceLabel(targetDevice)}
              </span>
              <span className="hidden sm:inline text-sm font-semibold text-white truncate max-w-[108px] lg:max-w-[136px]">
                {targetDevice ? targetDevice.deviceName : 'Alege TV / Laptop'}
              </span>
              {sortedRemoteDevices.length > 1 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#E2BE74]/20 text-[#E2BE74] text-[10px] font-bold tabular-nums shrink-0">
                  {sortedRemoteDevices.length}
                </span>
              )}
              <ChevronDown className="w-3.5 h-3.5 text-white/55 shrink-0" />
              <span className="hidden xl:inline-flex items-center gap-1 text-[11px] text-white/55">
                {isSseConnected ? <Wifi className="w-3 h-3 text-emerald-400" /> : <Cloud className="w-3 h-3" />}
                <span>{transportBadgeLabel}</span>
              </span>
            </button>

            {!audioZonesState.remoteNetwork &&
              (audioZonesState.coreAvailable || onlineAudioZonesCount > 0) && (
                <button
                  type="button"
                  aria-label="Surse Audio și Boxe în rețea"
                  title={
                    activeHardwareAudioZone
                      ? `Ieșire audio: ${activeHardwareAudioZone.name}`
                      : 'Surse Audio & Scanare rețea (Sonos / Devialet)'
                  }
                  onClick={() => {
                    triggerSoftHaptic(10);
                    setIsAudioZonesModalOpen(true);
                  }}
                  className="relative min-h-[44px] min-w-[44px] px-2.5 sm:px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-white inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
                >
                  <Speaker className="w-[18px] h-[18px] text-[#E2BE74] shrink-0" />
                  <span className="hidden lg:inline text-xs font-semibold text-white truncate max-w-[118px]">
                    {activeHardwareAudioZone
                      ? activeHardwareAudioZone.name
                      : onlineAudioZonesCount > 0
                        ? `Boxe (${onlineAudioZonesCount})`
                        : 'Surse Audio'}
                  </span>
                  {(activeHardwareAudioZone || onlineAudioZonesCount > 0) && (
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 lg:hidden absolute top-2 right-2 ${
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
              aria-label="Deschide Filmio Hi-Fi"
              title="Filmio Hi-Fi"
              onClick={() => {
                triggerSoftHaptic(10);
                window.dispatchEvent(new CustomEvent('aether:open-hifi'));
              }}
              className="hidden sm:flex w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-white items-center justify-center transition cursor-pointer shrink-0"
            >
              <Headphones className="w-[18px] h-[18px] text-[#E2BE74]" />
            </button>

            <button
              type="button"
              aria-label={remoteTheme === 'dark' ? 'Comută pe modul Light' : 'Comută pe modul Dark'}
              title={remoteTheme === 'dark' ? 'Mod Light' : 'Mod Dark'}
              onClick={handleToggleRemoteTheme}
              className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-white flex items-center justify-center transition cursor-pointer shrink-0"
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
              className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-white flex items-center justify-center transition cursor-pointer shrink-0"
            >
              {isFullscreen ? (
                <Minimize2 className="w-[18px] h-[18px]" />
              ) : (
                <Maximize2 className="w-[18px] h-[18px]" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Compact Top-Bar Content Search Pill (< 640px) */}
        <div className="sm:hidden mt-1.5 apple-liquid-glass rounded-full px-1.5 py-1 flex items-center relative">
          {isSearching ? (
            <Loader2 className="w-4 h-4 text-[#E2BE74] animate-spin absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          ) : (
            <Search className="w-4 h-4 text-white/50 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          )}
          <input
            ref={headerSearchMobileInputRef}
            type="search"
            data-remote-header-search-mobile="true"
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
            className="w-full min-h-[40px] pl-10 pr-10 rounded-full bg-transparent text-white placeholder:text-white/45 text-[16px] outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Șterge căutarea"
              onClick={handleHeaderSearchClear}
              className="w-10 h-10 absolute right-1 top-1/2 -translate-y-1/2 rounded-full flex items-center justify-center text-white/55 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Sticky Top Persistent Now Playing Bar (Mobile / Narrow Window < 1024px) */}
        {showNarrowPersistentPlayer && (() => {
          const barCover =
            activeVod?.poster ||
            activeRadioInfo?.coverUrl ||
            activeMusic?.artwork ||
            activeLiveTv?.logo ||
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
              ? `S${activeVod.season}:E${activeVod.episode} · ${formatRemoteTime(shownVodSec)}`
              : formatRemoteTime(shownVodSec)
            : activeLiveTv
              ? activeLiveTv.epgTitle || 'TV Live'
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
            : activeMusic && musicDuration > 0
              ? shownMusicPct
              : 0;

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
            if (!hasAnyActiveMedia) {
              setActiveTab('remote');
              return;
            }
            void sendCmd('play_pause');
          };

          return (
            <div
              data-remote-narrow-now-playing="true"
              className={`lg:hidden mt-1.5 relative ${wideMaxWidthCls} mx-auto apple-liquid-glass rounded-[22px] px-2.5 py-2 overflow-hidden shadow-[0_12px_32px_rgba(0,0,0,0.55)]`}
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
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
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                >
                  {barCover ? (
                    <img
                      src={barCover}
                      alt={barTitle}
                      data-remote-narrow-cover="true"
                      className="w-11 h-11 rounded-xl object-cover shrink-0 border border-white/15 bg-zinc-900"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-[#1A1C24] border border-white/10 flex items-center justify-center text-[#E2BE74] shrink-0">
                      {activeRadio ? (
                        <Radio className="w-5 h-5" />
                      ) : activeMusic ? (
                        <AudioLines className="w-5 h-5" />
                      ) : (
                        <DeviceGlyph kind={targetDevice?.deviceType || 'tv'} className="w-5 h-5" />
                      )}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-white group-hover:text-[#E2BE74] transition-colors truncate">
                      {barTitle}
                    </div>
                    <div className="text-[11px] text-white/60 truncate tabular-nums">
                      {barSubtitle}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {activeVod && (
                    <button
                      type="button"
                      aria-label="Înapoi 15 secunde"
                      onClick={() => void sendCmd('seek_by', { deltaSec: -15 }, '-15s')}
                      className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/15 active:scale-95 text-white flex items-center justify-center cursor-pointer transition"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={isPlayingAnything ? 'Pauză' : 'Redă'}
                    onClick={handleBarPlayPause}
                    className="w-10 h-10 rounded-full bg-[#E2BE74] hover:bg-[#ecd091] active:scale-95 text-black flex items-center justify-center shadow cursor-pointer transition"
                  >
                    {isPlayingAnything ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>
                  {activeVod ? (
                    <button
                      type="button"
                      aria-label="Înainte 15 secunde"
                      onClick={() => void sendCmd('seek_by', { deltaSec: 15 }, '+15s')}
                      className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/15 active:scale-95 text-white flex items-center justify-center cursor-pointer transition"
                    >
                      <RotateCw className="w-4 h-4" />
                    </button>
                  ) : activeMusic ? (
                    <button
                      type="button"
                      aria-label="Piesa următoare"
                      onClick={() => {
                        if (hardwareOnlyZoneId) {
                          showToast('Schimbă piesa din Filmio Hi-Fi');
                          return;
                        }
                        void sendCmd('music_transport', { action: 'next' }, 'Piesa următoare');
                      }}
                      className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/15 active:scale-95 text-white flex items-center justify-center cursor-pointer transition"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  ) : activeLiveTv ? (
                    <button
                      type="button"
                      aria-label="Canal următor"
                      onClick={() => void sendCmd('tv_channel_step', { delta: 1 })}
                      className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/15 active:scale-95 text-white flex items-center justify-center cursor-pointer transition"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  ) : activeRadio ? (
                    <button
                      type="button"
                      aria-label="Post următor"
                      onClick={() => handleStepRadioStation(1)}
                      className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/15 active:scale-95 text-white flex items-center justify-center cursor-pointer transition"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  ) : null}
                </div>
              </div>

              {barProgressPct > 0 && (
                <div className="absolute bottom-0 inset-x-0 h-[2.5px] bg-white/[0.08]">
                  <div
                    className="h-full bg-[#E2BE74] transition-[width] duration-300"
                    style={{ width: `${barProgressPct}%` }}
                  />
                </div>
              )}
            </div>
          );
        })()}
      </header>

      {/* Main Content Area — Single DOM render with Sticky Collapsible Categories Sidebar & Full-Width Catalog Pages */}
      <main
        className={`flex-1 w-full ${wideMaxWidthCls} mx-auto px-3.5 pt-2 transition-[max-width] duration-200`}
        style={{
          paddingBottom: 'calc(6.5rem + env(safe-area-inset-bottom))',
        }}
      >
        {!isWideLayout ? (
          activeTab === 'remote'
            ? renderRemoteDeck()
            : renderSecondaryTab(activeTab)
        ) : isDeckDetachedWide ? (
          <div
            className={`grid gap-5 items-start ${
              isSidebarOpen ? 'grid-cols-[216px_minmax(0,1fr)]' : 'grid-cols-1'
            }`}
          >
            {isSidebarOpen && (
              <aside className="sticky top-20 rounded-[26px] bg-[#121318] border border-white/[0.08] p-3 max-h-[calc(100dvh-6.5rem)] overflow-y-auto remote-no-scrollbar">
                {renderCategoriesSidebarContent(false)}
              </aside>
            )}
            <div className="min-w-0 space-y-4">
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
                      { id: 'live', label: 'TV Live & Radio' },
                    ] as const
                  ).map((tab) => {
                    const selected = !isFullPageCatalog && (activeTab === 'remote' ? 'continue' : activeTab) === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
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
            className={`grid gap-5 items-start ${
              isSidebarOpen
                ? 'grid-cols-[214px_432px_minmax(0,1fr)] xl:grid-cols-[214px_428px_minmax(0,1fr)]'
                : 'grid-cols-[456px_minmax(0,1fr)] xl:grid-cols-[448px_minmax(0,1fr)]'
            }`}
          >
            {isSidebarOpen && (
              <aside className="sticky top-20 rounded-[26px] bg-[#121318] border border-white/[0.08] p-3 max-h-[calc(100dvh-6.5rem)] overflow-y-auto remote-no-scrollbar">
                {renderCategoriesSidebarContent(false)}
              </aside>
            )}
            <div className="sticky top-20 max-h-[calc(100dvh-6.5rem)] overflow-y-auto remote-no-scrollbar">
              {renderRemoteDeck()}
            </div>
            <div className="min-w-0 space-y-4">
              <div className="inline-flex rounded-full bg-[#121318] p-1 border border-white/[0.08]">
                {(
                  [
                    { id: 'continue', label: 'Continuă & Favorite' },
                    { id: 'search', label: 'Caută & Catalog' },
                    { id: 'live', label: 'TV Live & Radio' },
                  ] as const
                ).map((tab) => {
                  const selected = (activeTab === 'remote' ? 'continue' : activeTab) === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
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
                      ? activeLiveTv.epgTitle || 'TV Live'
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
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 px-3 pt-2 pointer-events-none"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <nav aria-label="Navigare telecomandă">
          <div className="max-w-md mx-auto apple-liquid-glass rounded-full p-1.5 grid grid-cols-4 gap-1 pointer-events-auto">
            {(
              [
                { id: 'remote', label: 'Telecomandă', icon: Tv },
                { id: 'continue', label: 'Continuă', icon: Clock },
                { id: 'search', label: 'Caută', icon: Search },
                { id: 'live', label: 'TV & Radio', icon: Radio },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    triggerSoftHaptic(8);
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
              </h2>
              <div className="flex items-center gap-2 shrink-0">
                {openSheet === 'episodes' && activeVod && (
                  <button
                    type="button"
                    onClick={() => setEpisodesSortDesc((v) => !v)}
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
                            {prof.pin && !unlockedProfileIds[prof.id] && (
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
                {activeVod.availableSeasons && activeVod.availableSeasons.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {activeVod.availableSeasons.map((sNum) => (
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
                  <div className="rounded-2xl bg-black/35 border border-white/10 p-2.5 flex items-center justify-between">
                    <span className="text-xs text-white/70 pl-1 tabular-nums">
                      Sincron ({(activeVod.subOffsetSec || 0) >= 0 ? '+' : ''}
                      {(activeVod.subOffsetSec || 0).toFixed(1)}s)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void sendCmd('sub_offset_delta', { deltaSec: -0.5 })}
                        className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
                      >
                        -0.5
                      </button>
                      <button
                        type="button"
                        onClick={() => void sendCmd('sub_offset_delta', { deltaSec: 0.5 })}
                        className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
                      >
                        +0.5
                      </button>
                    </div>
                  </div>
                </div>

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
                <p className="text-xs text-white/60">
                  Scrie aici cu tastatura telefonului — textul apare instant în căutarea de pe TV.
                </p>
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
        activeLiveTv={activeLiveTv || null}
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
        hardwareZoneVolume={activeHardwareVolumeZone ? activeHardwareVolumeZone.volume : null}
        hardwareZoneMuted={activeHardwareVolumeZone ? Boolean(activeHardwareVolumeZone.muted) : false}
        onSetHardwareZoneVolume={
          activeHardwareVolumeZone
            ? (vol) => void setAudioZoneVolume(activeHardwareVolumeZone.id, vol)
            : undefined
        }
        onToggleHardwareZoneMute={
          activeHardwareVolumeZone
            ? () =>
                void setAudioZoneMute(
                  activeHardwareVolumeZone.id,
                  !activeHardwareVolumeZone.muted
                )
            : undefined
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
                  c.name.toLowerCase() === detailModalItem.name.toLowerCase()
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
