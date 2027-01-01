import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  FileText,
  Film,
  HardDriveDownload,
  Layers,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  Star,
  Subtitles,
  Trash2,
  X,
} from 'lucide-react';
import { VodNativeHlsPlayer } from '../components/tv/VodNativeHlsPlayer';
import {
  fetchVodSharePreview,
  verifyVodSharePin,
} from '../services/vodShareService';
import {
  resolveDirectVodStreamClient,
  type ResolvedDirectVodStream,
} from '../services/vodStreamClient';
import {
  buildFileListApiUrl,
  isLocalHomeServer,
  waitForLocalBridgeProbe,
} from '../services/deviceContinuityService';
import {
  autoResolveAndFetchBestRoRuSubtitle,
  resolveAudioTrackIndexByPreference,
  type SubtitleCue,
} from '../services/subtitleSearchService';
import {
  deleteOfflineItem,
  downloadHlsToOfflineDb,
  ensureOfflineItemMp4Blob,
  formatBytes,
  getBlobChunk,
  getOfflineItemMeta,
  type OfflineDownloadProgress,
  type OfflineMediaItem,
} from '../services/offlineMediaService';
import {
  isRussianVodItem,
  type EmbeddedSubtitleTrack,
  type ResolvedFileListStream,
  type SeriesEpisode,
} from './smartTvLampaHelpers';
import {
  buildEpisodePageChunks,
  findEpisodeChunkIndex,
  resolveVodDirectQueryTitle,
} from '../utils/vodSeekHelpers';
import {
  buildDownloadFilenames,
  buildSrtFromSubtitleCues,
  formatShareRemainingLabel,
  isBlockedGuestSearchResult,
  pickFastOriginalFileListTorrent,
  shouldRejectRussianDubDirectStream,
  type SharedVodItemSnapshot,
  type SharedVodPreview,
  type SharedVodScope,
} from '../utils/vodShareHelpers';

interface SharedVodGuestViewProps {
  token: string;
}

const SESSION_UNLOCK_PREFIX = 'filmio_share_unlocked_v1_';
const GUEST_RESUME_PREFIX = 'filmio_share_resume_v1_';

const SUB_LANG_OPTIONS = [
  { id: 'ro', label: 'Română' },
  { id: 'en', label: 'English' },
  { id: 'ru', label: 'Русский' },
  { id: 'off', label: 'Fără' },
] as const;

interface EnrichedGuestMeta {
  description?: string;
  background?: string;
  poster?: string;
  runtime?: string;
  imdbRating?: string;
  year?: string;
  genres?: string[];
  director?: string[];
  cast?: string[];
}

function readGuestResume(
  token: string,
  itemId: string,
  season: number,
  episode: number
): number {
  try {
    const raw = window.localStorage.getItem(
      `${GUEST_RESUME_PREFIX}${token}_${itemId}_S${season}E${episode}`
    );
    const n = Number(raw || 0);
    return Number.isFinite(n) && n > 10 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function saveGuestResume(
  token: string,
  itemId: string,
  season: number,
  episode: number,
  sec: number
): void {
  if (!Number.isFinite(sec) || sec < 5) return;
  try {
    window.localStorage.setItem(
      `${GUEST_RESUME_PREFIX}${token}_${itemId}_S${season}E${episode}`,
      String(Math.floor(sec))
    );
  } catch {
    // ignore storage errors
  }
}

function triggerBrowserBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 20_000);
}

async function saveBlobToDeviceWithIosSupport(
  blob: Blob,
  filename: string,
  shareTitle: string
): Promise<void> {
  const isIos =
    typeof navigator !== 'undefined' &&
    /iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (isIos && typeof navigator.share === 'function' && typeof File !== 'undefined') {
    try {
      const fileObj = new File([blob], filename, {
        type: blob.type || 'application/octet-stream',
      });
      if (!navigator.canShare || navigator.canShare({ files: [fileObj] })) {
        await navigator.share({
          title: shareTitle,
          files: [fileObj],
        });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
    }
  }
  triggerBrowserBlobDownload(blob, filename);
}

function appendQueryParam(rawUrl: string, key: string, value: string): string {
  if (!rawUrl) return rawUrl;
  const re = new RegExp(`([?&])${key}=[^&]*`);
  if (re.test(rawUrl)) {
    return rawUrl.replace(re, `$1${key}=${encodeURIComponent(value)}`);
  }
  return `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(value)}`;
}

export const SharedVodGuestView: React.FC<SharedVodGuestViewProps> = ({ token }) => {
  const [stage, setStage] = useState<'loading' | 'pin' | 'unlocked' | 'error'>('loading');
  const [errorCode, setErrorCode] = useState<string>('');
  const [retryAfterSec, setRetryAfterSec] = useState<number>(0);

  const [preview, setPreview] = useState<SharedVodPreview | null>(null);
  const [expiresAt, setExpiresAt] = useState<number>(0);
  const [primaryItem, setPrimaryItem] = useState<SharedVodItemSnapshot | null>(null);
  const [activeItem, setActiveItem] = useState<SharedVodItemSnapshot | null>(null);
  const [enrichedMeta, setEnrichedMeta] = useState<EnrichedGuestMeta | null>(null);
  const [scope, setScope] = useState<SharedVodScope>({ mode: 'full' });
  const [allowDownload, setAllowDownload] = useState<boolean>(true);
  const [allowSearch, setAllowSearch] = useState<boolean>(false);

  const [pinValue, setPinValue] = useState<string>('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [isVerifyingPin, setIsVerifyingPin] = useState<boolean>(false);
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  // Optional Guest Search state (active ONLY when server verified allowSearch === true!)
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<SharedVodItemSnapshot[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [hasSearchedOnce, setHasSearchedOnce] = useState<boolean>(false);
  const searchAbortRef = useRef<AbortController | null>(null);

  // Series state
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [selectedEpisode, setSelectedEpisode] = useState<number>(1);
  const [seriesEpisodesBySeason, setSeriesEpisodesBySeason] = useState<
    Record<number, SeriesEpisode[]>
  >({});
  const [episodePageIdx, setEpisodePageIdx] = useState<number>(0);

  // Playback state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playOfflineMode, setPlayOfflineMode] = useState<boolean>(false);
  const [isResolvingStream, setIsResolvingStream] = useState<boolean>(false);
  const [flStream, setFlStream] = useState<ResolvedFileListStream | null>(null);
  const [directStream, setDirectStream] = useState<ResolvedDirectVodStream | null>(null);
  const [activeSource, setActiveSource] = useState<'filelist' | 'direct'>('direct');
  const [failedFlTorrentIds, setFailedFlTorrentIds] = useState<number[]>([]);
  const [streamError, setStreamError] = useState<boolean>(false);
  const [retryTick, setRetryTick] = useState<number>(0);

  const [isOsdVisible, setIsOsdVisible] = useState<boolean>(true);
  const osdTimerRef = useRef<number | null>(null);
  const [subVttUrl, setSubVttUrl] = useState<string | null>(null);
  const [subLabel, setSubLabel] = useState<string>('');
  const [subCues, setSubCues] = useState<SubtitleCue[]>([]);
  const [mkvLiveCues, setMkvLiveCues] = useState<SubtitleCue[]>([]);
  const [mkvLiveLabel, setMkvLiveLabel] = useState<string>('');
  const [liveDiscoveredMkvTracks, setLiveDiscoveredMkvTracks] = useState<EmbeddedSubtitleTrack[]>([]);
  const [selectedMkvSubIdx, setSelectedMkvSubIdx] = useState<number | null>(null);
  const [useManualOnlineSub, setUseManualOnlineSub] = useState<boolean>(false);
  const [isSubLoading, setIsSubLoading] = useState<boolean>(false);
  const [preferredSubLang, setPreferredSubLang] = useState<string>('ro');
  const [audioTrackIdx, setAudioTrackIdx] = useState<number>(-1);
  const [resumeStartSec, setResumeStartSec] = useState<number>(0);

  // Guest Download state (strictly isolated to share_<token> offline storage!)
  const [isDownloadPanelOpen, setIsDownloadPanelOpen] = useState<boolean>(false);
  const [downloadQualityHeight, setDownloadQualityHeight] = useState<480 | 720 | 1080>(720);
  const [offlineSavedItem, setOfflineSavedItem] = useState<OfflineMediaItem | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<OfflineDownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadSuccessNote, setDownloadSuccessNote] = useState<string | null>(null);
  const [isExportingFiles, setIsExportingFiles] = useState<boolean>(false);
  const downloadAbortRef = useRef<AbortController | null>(null);

  const isViewingPrimary = Boolean(
    primaryItem && activeItem && primaryItem.id === activeItem.id
  );
  const effectiveScope: SharedVodScope = isViewingPrimary ? scope : { mode: 'full' };

  const currentOfflineId = useMemo(() => {
    if (!activeItem) return '';
    return `share_${token}_${activeItem.id}_S${selectedSeason}E${selectedEpisode}`;
  }, [token, activeItem, selectedSeason, selectedEpisode]);

  const wakeOsd = useCallback(() => {
    setIsOsdVisible(true);
    if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
    osdTimerRef.current = window.setTimeout(() => {
      setIsOsdVisible(false);
    }, 5500);
  }, []);

  const hideOsd = useCallback(() => {
    if (osdTimerRef.current) {
      window.clearTimeout(osdTimerRef.current);
      osdTimerRef.current = null;
    }
    setIsOsdVisible(false);
  }, []);

  useEffect(() => {
    return () => {
      try {
        downloadAbortRef.current?.abort();
      } catch {
        // ignore
      }
      try {
        searchAbortRef.current?.abort();
      } catch {
        // ignore
      }
    };
  }, []);

  // Load preview & restore same-session unlock if valid
  useEffect(() => {
    let cancelled = false;
    setStage('loading');
    setErrorCode('');
    setPinError(null);
    setPinValue('');
    setIsPlaying(false);
    setPlayOfflineMode(false);
    setSearchQuery('');
    setSearchResults([]);
    setHasSearchedOnce(false);
    setEnrichedMeta(null);

    const load = async () => {
      const prevRes = await fetchVodSharePreview(token);
      if (cancelled) return;
      if (!prevRes.ok) {
        setErrorCode(prevRes.code || 'not_found');
        setRetryAfterSec(prevRes.retryAfterSec || 0);
        setStage('error');
        return;
      }
      setPreview(prevRes.preview || null);
      setExpiresAt(prevRes.expiresAt || 0);
      setAllowDownload(prevRes.preview?.allowDownload !== false);
      setAllowSearch(prevRes.preview?.allowSearch === true);

      try {
        const savedRaw = window.sessionStorage.getItem(`${SESSION_UNLOCK_PREFIX}${token}`);
        if (savedRaw) {
          const parsed = JSON.parse(savedRaw) as {
            item?: SharedVodItemSnapshot;
            scope?: SharedVodScope;
            expiresAt?: number;
            allowDownload?: boolean;
            allowSearch?: boolean;
          };
          if (parsed?.item && (!parsed.expiresAt || Date.now() < parsed.expiresAt)) {
            setPrimaryItem(parsed.item);
            setActiveItem(parsed.item);
            const sc = parsed.scope || { mode: 'full' };
            setScope(sc);
            setAllowDownload(parsed.allowDownload !== false);
            setAllowSearch(parsed.allowSearch === true);
            setSelectedSeason(sc.season || 1);
            setSelectedEpisode(sc.episode || 1);
            setStage('unlocked');
            return;
          }
        }
      } catch {
        // ignore
      }

      setStage('pin');
      window.setTimeout(() => pinInputRef.current?.focus(), 80);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    const title = activeItem?.name || preview?.name;
    document.title = title ? `${title} — Proiecție privată` : 'Proiecție privată';
  }, [activeItem?.name, preview?.name]);

  // Hydrate full metadata (description, rating, runtime, backdrop, cast, director + series episodes) directly from Cinemeta (0 KB Netlify!)
  useEffect(() => {
    if (stage !== 'unlocked' || !activeItem) {
      setEnrichedMeta(null);
      setSeriesEpisodesBySeason({});
      return;
    }
    const imdb =
      activeItem.imdbId || (activeItem.id.startsWith('tt') ? activeItem.id.split(':')[0] : '');
    if (!imdb) {
      setEnrichedMeta(null);
      setSeriesEpisodesBySeason({});
      return;
    }
    let cancelled = false;
    const metaType = activeItem.type === 'series' ? 'series' : 'movie';
    void fetch(`https://v3-cinemeta.strem.io/meta/${metaType}/${encodeURIComponent(imdb)}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d?.meta) return;
        const m = d.meta;
        setEnrichedMeta({
          description: typeof m.description === 'string' ? m.description : undefined,
          background: typeof m.background === 'string' ? m.background : undefined,
          poster: typeof m.poster === 'string' ? m.poster : undefined,
          runtime: typeof m.runtime === 'string' ? m.runtime : undefined,
          imdbRating:
            typeof m.imdbRating === 'string' || typeof m.imdbRating === 'number'
              ? String(m.imdbRating)
              : undefined,
          year:
            typeof m.year === 'string' || typeof m.year === 'number'
              ? String(m.year).slice(0, 4)
              : typeof m.releaseInfo === 'string'
                ? m.releaseInfo.slice(0, 4)
                : undefined,
          genres: Array.isArray(m.genres)
            ? m.genres.map((g: unknown) => String(g || '').trim()).filter(Boolean)
            : undefined,
          director: Array.isArray(m.director)
            ? m.director.map((x: unknown) => String(x || '').trim()).filter(Boolean).slice(0, 2)
            : undefined,
          cast: Array.isArray(m.cast)
            ? m.cast.map((x: unknown) => String(x || '').trim()).filter(Boolean).slice(0, 4)
            : undefined,
        });

        if (activeItem.type === 'series' && Array.isArray(m.videos)) {
          const bySeason: Record<number, SeriesEpisode[]> = {};
          for (const v of m.videos) {
            const s = Number(v.season || 0);
            const e = Number(v.episode ?? v.number ?? 0);
            if (s <= 0 || e <= 0) continue;
            if (
              effectiveScope.mode === 'season' &&
              effectiveScope.season &&
              s !== effectiveScope.season
            ) {
              continue;
            }
            if (
              effectiveScope.mode === 'episode' &&
              effectiveScope.season &&
              effectiveScope.episode &&
              (s !== effectiveScope.season || e !== effectiveScope.episode)
            ) {
              continue;
            }
            if (!bySeason[s]) bySeason[s] = [];
            bySeason[s].push({
              id: v.id || `s${s}e${e}`,
              name: v.name || v.title || `Episodul ${e}`,
              season: s,
              episode: e,
              overview: v.overview || v.description,
              thumbnail: v.thumbnail,
              released: v.released,
            });
          }
          for (const sKey of Object.keys(bySeason)) {
            bySeason[Number(sKey)].sort((a, b) => a.episode - b.episode);
          }
          setSeriesEpisodesBySeason(bySeason);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [stage, activeItem, effectiveScope.mode, effectiveScope.season, effectiveScope.episode]);

  // Load existing guest offline copy for current title + S/E
  useEffect(() => {
    if (stage !== 'unlocked' || !currentOfflineId) {
      setOfflineSavedItem(null);
      return;
    }
    let cancelled = false;
    void getOfflineItemMeta(currentOfflineId)
      .then((found) => {
        if (!cancelled) setOfflineSavedItem(found || null);
      })
      .catch(() => {
        if (!cancelled) setOfflineSavedItem(null);
      });
    return () => {
      cancelled = true;
    };
  }, [stage, currentOfflineId]);

  const submitPin = useCallback(
    async (candidatePin: string) => {
      const clean = candidatePin.replace(/\D+/g, '').trim();
      if (clean.length < 4 || isVerifyingPin) return;
      setIsVerifyingPin(true);
      setPinError(null);
      try {
        const res = await verifyVodSharePin(token, clean);
        if (!res.ok || !res.item) {
          if (res.code === 'locked') {
            setRetryAfterSec(res.retryAfterSec || 600);
            setErrorCode('locked');
            setStage('error');
            return;
          }
          if (res.code === 'expired' || res.code === 'revoked' || res.code === 'not_found') {
            setErrorCode(res.code);
            setStage('error');
            return;
          }
          setPinValue('');
          setPinError(
            typeof res.attemptsLeft === 'number'
              ? `PIN incorect. Încercări rămase: ${res.attemptsLeft}.`
              : 'PIN incorect. Încearcă din nou.'
          );
          window.setTimeout(() => pinInputRef.current?.focus(), 50);
          return;
        }
        const unlockedScope = res.scope || { mode: 'full' };
        const canDl = res.allowDownload !== false;
        const canSearch = res.allowSearch === true;
        setPrimaryItem(res.item);
        setActiveItem(res.item);
        setScope(unlockedScope);
        setAllowDownload(canDl);
        setAllowSearch(canSearch);
        setExpiresAt(res.expiresAt || expiresAt);
        setSelectedSeason(unlockedScope.season || 1);
        setSelectedEpisode(unlockedScope.episode || 1);
        try {
          window.sessionStorage.setItem(
            `${SESSION_UNLOCK_PREFIX}${token}`,
            JSON.stringify({
              item: res.item,
              scope: unlockedScope,
              expiresAt: res.expiresAt || expiresAt,
              allowDownload: canDl,
              allowSearch: canSearch,
            })
          );
        } catch {
          // ignore
        }
        setStage('unlocked');
      } finally {
        setIsVerifyingPin(false);
      }
    },
    [token, isVerifyingPin, expiresAt]
  );

  // Guest VOD Search (strictly enabled ONLY when allowSearch === true; direct Cinemeta from browser = 0 KB Netlify egress!)
  const runGuestSearch = useCallback(
    async (rawQuery: string) => {
      if (!allowSearch) return;
      const q = rawQuery.trim();
      if (q.length < 2) {
        setSearchResults([]);
        setHasSearchedOnce(false);
        return;
      }
      try {
        searchAbortRef.current?.abort();
      } catch {
        // ignore
      }
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;
      setIsSearching(true);
      setHasSearchedOnce(true);
      try {
        const enc = encodeURIComponent(q);
        const [movRes, serRes] = await Promise.all([
          fetch(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${enc}.json`, {
            signal: ctrl.signal,
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          fetch(`https://v3-cinemeta.strem.io/catalog/series/top/search=${enc}.json`, {
            signal: ctrl.signal,
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
        ]);
        if (ctrl.signal.aborted) return;

        const merged: SharedVodItemSnapshot[] = [];
        const seen = new Set<string>();
        const pushList = (metas: unknown, fallbackType: 'movie' | 'series') => {
          if (!Array.isArray(metas)) return;
          for (const raw of metas) {
            if (!raw || typeof raw !== 'object') continue;
            const m = raw as Record<string, unknown>;
            const id = String(m.id || m.imdb_id || '').trim();
            const name = String(m.name || '').trim();
            if (!id || !name || seen.has(id)) continue;
            const genres = Array.isArray(m.genres)
              ? m.genres.map((g) => String(g || '').trim()).filter(Boolean)
              : undefined;
            if (isBlockedGuestSearchResult({ id, name, genres })) continue;
            seen.add(id);
            const imdbId = id.startsWith('tt') ? id.split(':')[0] : undefined;
            const releaseInfo = typeof m.releaseInfo === 'string' ? m.releaseInfo : undefined;
            const year =
              typeof m.year === 'string' || typeof m.year === 'number'
                ? String(m.year).slice(0, 4)
                : releaseInfo
                  ? releaseInfo.slice(0, 4)
                  : undefined;
            merged.push({
              id,
              imdbId,
              name,
              type: m.type === 'series' ? 'series' : fallbackType,
              poster: typeof m.poster === 'string' ? m.poster : undefined,
              background: typeof m.background === 'string' ? m.background : undefined,
              description: typeof m.description === 'string' ? m.description : undefined,
              releaseInfo,
              year,
              runtime: typeof m.runtime === 'string' ? m.runtime : undefined,
              imdbRating:
                typeof m.imdbRating === 'string' || typeof m.imdbRating === 'number'
                  ? String(m.imdbRating)
                  : undefined,
              genres,
            });
          }
        };
        pushList(movRes?.metas, 'movie');
        pushList(serRes?.metas, 'series');
        setSearchResults(merged.slice(0, 18));
      } finally {
        if (!ctrl.signal.aborted) {
          setIsSearching(false);
        }
      }
    },
    [allowSearch]
  );

  const selectGuestTitle = useCallback((nextItem: SharedVodItemSnapshot) => {
    setIsPlaying(false);
    setPlayOfflineMode(false);
    setIsDownloadPanelOpen(false);
    setDownloadError(null);
    setDownloadSuccessNote(null);
    setSeriesEpisodesBySeason({});
    setSelectedSeason(1);
    setSelectedEpisode(1);
    setSelectedMkvSubIdx(null);
    setUseManualOnlineSub(false);
    setMkvLiveCues([]);
    setMkvLiveLabel('');
    setLiveDiscoveredMkvTracks([]);
    setFailedFlTorrentIds([]);
    setAudioTrackIdx(-1);
    setEnrichedMeta(null);
    setActiveItem(nextItem);
    setSearchResults([]);
    setHasSearchedOnce(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Resolve stream ONLY when unlocked (QNAP Cloudflare bridge FileList Original Audio first -> Direct Cloud fallback)
  useEffect(() => {
    if (stage !== 'unlocked' || !activeItem) return;
    let cancelled = false;
    setIsResolvingStream(true);
    setStreamError(false);
    setFlStream(null);
    setDirectStream(null);
    setSelectedMkvSubIdx(null);
    setUseManualOnlineSub(false);
    setMkvLiveCues([]);
    setMkvLiveLabel('');
    setLiveDiscoveredMkvTracks([]);

    const isRu = isRussianVodItem(activeItem);
    const isForeign = !isRu;
    const cleanImdb =
      activeItem.imdbId || (activeItem.id.startsWith('tt') ? activeItem.id.split(':')[0] : '');
    const queryTitle = resolveVodDirectQueryTitle({
      isForeign,
      name: activeItem.name,
      nameOriginal: activeItem.nameOriginal,
    });
    const yearStr =
      activeItem.year || (activeItem.releaseInfo ? String(activeItem.releaseInfo).slice(0, 4) : '');

    const resolveStreams = async () => {
      await waitForLocalBridgeProbe(3200).catch(() => false);
      if (cancelled) return;

      const flPromise: Promise<ResolvedFileListStream | null> = isLocalHomeServer()
        ? (async () => {
            try {
              const buildFlResolveUrl = (explicitTorrentId?: number) => {
                const qs = new URLSearchParams({
                  q: queryTitle,
                  type: activeItem.type,
                  year: yearStr,
                  ru: isForeign ? '0' : '1',
                  maxQ: '1080p',
                });
                if (cleanImdb) qs.set('imdb', cleanImdb);
                if (activeItem.type === 'series') {
                  qs.set('s', String(selectedSeason));
                  qs.set('e', String(selectedEpisode));
                }
                if (explicitTorrentId) {
                  qs.set('id', String(explicitTorrentId));
                  qs.set('strictId', '1');
                }
                return buildFileListApiUrl(`/api/filelist/resolve?${qs.toString()}`);
              };

              const res = await fetch(buildFlResolveUrl());
              if (!res.ok) return null;
              let d = (await res.json()) as ResolvedFileListStream;
              if (!d?.ok || !d.streamUrl) return null;

              // Prefer a fast native 1080p H.264 Original-Audio release (instant <2s iPhone/mobile HLS startup without 4K HEVC timeout!)
              const excludeSet = new Set<number>(failedFlTorrentIds);
              const fastCandidate = pickFastOriginalFileListTorrent(
                d.torrents,
                d.selectedTorrent,
                excludeSet
              );
              if (fastCandidate && fastCandidate.id && fastCandidate.id !== d.torrentId) {
                try {
                  const resFast = await fetch(buildFlResolveUrl(fastCandidate.id));
                  if (resFast.ok) {
                    const fastData = (await resFast.json()) as ResolvedFileListStream;
                    if (fastData?.ok && fastData.streamUrl) {
                      d = {
                        ...fastData,
                        torrents:
                          fastData.torrents && fastData.torrents.length > 0
                            ? fastData.torrents
                            : d.torrents,
                      };
                    }
                  }
                } catch {
                  // keep initial resolve
                }
              }

              if (!d.streamUrl) return null;
              return {
                ...d,
                streamUrl: buildFileListApiUrl(d.streamUrl),
              };
            } catch {
              return null;
            }
          })()
        : Promise.resolve(null);

      // STRICT FOREIGN AUDIO POLICY: NEVER fall back to Russian-dubbed iEdem/Kinozal streams for foreign movies/series!
      const directPromise = (async (): Promise<ResolvedDirectVodStream | null> => {
        const first = await resolveDirectVodStreamClient({
          kp: activeItem.kpId,
          imdb: cleanImdb,
          title: queryTitle,
          type: activeItem.type,
          year: yearStr,
          season: selectedSeason,
          episode: selectedEpisode,
          ru: isForeign ? '0' : '1',
        }).catch(() => ({ ok: false } as ResolvedDirectVodStream));
        if (first?.ok && (first.hlsUrl || first.dashUrl || first.proxyHlsUrl)) {
          if (
            shouldRejectRussianDubDirectStream(
              isForeign,
              first.audioNames,
              first.sourcePath
            )
          ) {
            return null;
          }
          return first;
        }
        return !isForeign && first?.seasons?.length ? first : null;
      })();

      const [flRes, dirRes] = await Promise.all([flPromise, directPromise]);
      if (cancelled) return;

      if (flRes) setFlStream(flRes);
      if (dirRes) {
        setDirectStream(dirRes);
        if (
          activeItem.type === 'series' &&
          Array.isArray(dirRes.seasons) &&
          dirRes.seasons.length > 0
        ) {
          setSeriesEpisodesBySeason((prev) => {
            if (Object.keys(prev).length > 0) return prev;
            const next: Record<number, SeriesEpisode[]> = {};
            for (const s of dirRes.seasons || []) {
              if (
                effectiveScope.mode === 'season' &&
                effectiveScope.season &&
                s.season !== effectiveScope.season
              ) {
                continue;
              }
              const eps = (s.episodes || [])
                .filter(
                  (ep) =>
                    !(
                      effectiveScope.mode === 'episode' &&
                      effectiveScope.season &&
                      effectiveScope.episode &&
                      (s.season !== effectiveScope.season || ep.episode !== effectiveScope.episode)
                    )
                )
                .map((ep) => ({
                  id: `d_${s.season}_${ep.episode}`,
                  name: ep.title || `Episodul ${ep.episode}`,
                  season: s.season,
                  episode: ep.episode,
                  thumbnail: ep.thumbnail,
                }));
              if (eps.length > 0) next[s.season] = eps;
            }
            return next;
          });
        }
      }

      if (flRes?.ok && flRes.streamUrl && isForeign) {
        setActiveSource('filelist');
      } else if (dirRes?.ok && (dirRes.hlsUrl || dirRes.dashUrl || dirRes.proxyHlsUrl)) {
        setActiveSource('direct');
      } else if (flRes?.ok && flRes.streamUrl) {
        setActiveSource('filelist');
      } else {
        setStreamError(true);
      }
      setIsResolvingStream(false);
    };

    void resolveStreams();
    return () => {
      cancelled = true;
    };
  }, [
    stage,
    activeItem,
    selectedSeason,
    selectedEpisode,
    retryTick,
    failedFlTorrentIds,
    effectiveScope.mode,
    effectiveScope.season,
    effectiveScope.episode,
  ]);

  // Auto-load best RO / EN / RU online subtitles (used for .SRT download & Cloud/fallback playback)
  useEffect(() => {
    if (stage !== 'unlocked' || !activeItem || preferredSubLang === 'off') {
      setSubVttUrl(null);
      setSubLabel('');
      setSubCues([]);
      setIsSubLoading(false);
      return;
    }
    let cancelled = false;
    setIsSubLoading(true);
    const cleanImdb =
      activeItem.imdbId || (activeItem.id.startsWith('tt') ? activeItem.id.split(':')[0] : '');
    const releaseHint =
      `${flStream?.selectedFileName || ''} ${flStream?.selectedTorrent?.releaseTitle || ''}`.trim();
    const parsedRuntimeMin = Number(
      String(activeItem.runtime || enrichedMeta?.runtime || '').match(/\d+/)?.[0] || 0
    );
    const expectedDurationSec =
      (flStream?.durationSec && flStream.durationSec > 600 ? flStream.durationSec : 0) ||
      (directStream?.duration && directStream.duration > 600 ? directStream.duration : 0) ||
      (parsedRuntimeMin >= 60 ? parsedRuntimeMin * 60 : undefined);
    void autoResolveAndFetchBestRoRuSubtitle({
      imdbId: cleanImdb || undefined,
      title: activeItem.name,
      nameOriginal: activeItem.nameOriginal,
      type: activeItem.type,
      season: selectedSeason,
      episode: selectedEpisode,
      preferredLang: preferredSubLang,
      releaseHint,
      expectedDurationSec,
    })
      .then((res) => {
        if (cancelled) return;
        if (res) {
          setSubVttUrl(res.vttBlobUrl);
          setSubLabel(res.track.langLabel || res.track.fileName || '');
          setSubCues(res.cues);
        } else {
          setSubVttUrl(null);
          setSubLabel('');
          setSubCues([]);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSubVttUrl(null);
          setSubLabel('');
          setSubCues([]);
        }
      })
      .finally(() => {
        if (!cancelled) setIsSubLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    stage,
    activeItem,
    selectedSeason,
    selectedEpisode,
    preferredSubLang,
    flStream?.selectedFileName,
    flStream?.selectedTorrent?.releaseTitle,
    flStream?.durationSec,
    directStream?.duration,
    enrichedMeta?.runtime,
  ]);

  // Live Embedded MKV Subtitles (/api/filelist/live-sub directly on QNAP = 100% frame-exact sync, 0 MB Netlify traffic!)
  useEffect(() => {
    if (
      !isPlaying ||
      playOfflineMode ||
      activeSource !== 'filelist' ||
      !flStream?.ok ||
      !flStream.torrentId ||
      useManualOnlineSub ||
      preferredSubLang === 'off'
    ) {
      setMkvLiveCues([]);
      setMkvLiveLabel('');
      return;
    }
    const tid = flStream.torrentId;
    const fIdx = typeof flStream.selectedFileIdx === 'number' ? flStream.selectedFileIdx : 0;
    const subLang = preferredSubLang || 'ro';
    let closed = false;
    let activeCtrl: AbortController | null = null;
    const liveCues: SubtitleCue[] = [];
    const seenKeys = new Set<string>();
    let serverTotal = 0;
    let initializedTrack = false;

    const runLoop = async () => {
      let consecutiveErrors = 0;
      let probeRetries = 0;
      while (!closed) {
        const qs = new URLSearchParams({
          id: String(tid),
          fileIdx: String(fIdx),
          subLang,
          since: String(serverTotal),
          wait: initializedTrack ? '15' : '4',
          ...(selectedMkvSubIdx !== null ? { subIdx: String(selectedMkvSubIdx) } : {}),
        });
        const url = buildFileListApiUrl(`/api/filelist/live-sub?${qs.toString()}`);
        activeCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        try {
          const res = await fetch(url, activeCtrl ? { signal: activeCtrl.signal } : undefined);
          if (closed) return;
          if (!res.ok) {
            consecutiveErrors += 1;
            if (consecutiveErrors >= 4) return;
            await new Promise((r) => window.setTimeout(r, 1500));
            continue;
          }
          const msg = (await res.json()) as {
            ok?: boolean;
            probing?: boolean;
            track?: EmbeddedSubtitleTrack;
            tracks?: EmbeddedSubtitleTrack[];
            total?: number;
            cues?: SubtitleCue[];
          };
          consecutiveErrors = 0;
          if (closed) return;
          if (Array.isArray(msg.tracks) && msg.tracks.length > 0) {
            setLiveDiscoveredMkvTracks(msg.tracks.filter((t) => t && t.isText));
          }
          if (!msg.ok || !msg.track) {
            if (msg.probing && probeRetries < 6) {
              probeRetries += 1;
              await new Promise((r) => window.setTimeout(r, 900));
              continue;
            }
            return;
          }
          if (!initializedTrack) {
            initializedTrack = true;
            setMkvLiveLabel(`${msg.track.label} (Sincron)`);
          }
          let added = false;
          if (Array.isArray(msg.cues)) {
            for (const c of msg.cues) {
              const k = `${Math.round(c.start * 10)}|${Math.round(c.end * 10)}|${c.text}`;
              if (!seenKeys.has(k)) {
                seenKeys.add(k);
                liveCues.push(c);
                added = true;
              }
            }
          }
          if (typeof msg.total === 'number' && msg.total > serverTotal) {
            serverTotal = msg.total;
          } else if (liveCues.length > serverTotal) {
            serverTotal = liveCues.length;
          }
          if (added && liveCues.length > 0) {
            setMkvLiveCues([...liveCues]);
          }
        } catch {
          if (closed) return;
          consecutiveErrors += 1;
          if (consecutiveErrors >= 4) return;
          await new Promise((r) => window.setTimeout(r, 1500));
        }
      }
    };

    void runLoop();
    return () => {
      closed = true;
      try {
        activeCtrl?.abort();
      } catch {
        // ignore
      }
    };
  }, [
    isPlaying,
    playOfflineMode,
    activeSource,
    flStream?.ok,
    flStream?.torrentId,
    flStream?.selectedFileIdx,
    preferredSubLang,
    selectedMkvSubIdx,
    useManualOnlineSub,
  ]);

  // Escape exits fullscreen player back to the screening room (NEVER leaves /share/)
  useEffect(() => {
    if (!isPlaying) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.keyCode === 461 || e.keyCode === 10009) {
        e.preventDefault();
        e.stopPropagation();
        setIsPlaying(false);
        setPlayOfflineMode(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isPlaying]);

  const availableSeasons = useMemo(
    () =>
      Object.keys(seriesEpisodesBySeason)
        .map(Number)
        .filter((n) => n > 0)
        .sort((a, b) => a - b),
    [seriesEpisodesBySeason]
  );

  const episodesForSeason = useMemo(
    () => seriesEpisodesBySeason[selectedSeason] || [],
    [seriesEpisodesBySeason, selectedSeason]
  );

  const episodeChunks = useMemo(
    () => buildEpisodePageChunks(episodesForSeason, 24, 30),
    [episodesForSeason]
  );

  useEffect(() => {
    setEpisodePageIdx(findEpisodeChunkIndex(episodeChunks, selectedEpisode));
  }, [selectedSeason, episodesForSeason.length]);

  const visibleEpisodes = episodeChunks[episodePageIdx]?.episodes || episodesForSeason;

  const mkvSubtitleTracks = useMemo(() => {
    if (activeSource !== 'filelist') return [];
    const fromResolve = (flStream?.subtitleTracks || []).filter(
      (t) => t && t.isText
    ) as EmbeddedSubtitleTrack[];
    return fromResolve.length > 0 ? fromResolve : liveDiscoveredMkvTracks;
  }, [activeSource, flStream?.subtitleTracks, liveDiscoveredMkvTracks]);

  const subReferenceUrl = useMemo(() => {
    if (
      activeSource !== 'filelist' ||
      !flStream?.torrentId ||
      mkvSubtitleTracks.length === 0
    ) {
      return undefined;
    }
    const fIdx = typeof flStream.selectedFileIdx === 'number' ? flStream.selectedFileIdx : 0;
    return buildFileListApiUrl(
      `/api/filelist/live-sub?id=${flStream.torrentId}&fileIdx=${fIdx}&subLang=any&ref=1&since=0&wait=1`
    );
  }, [activeSource, flStream?.torrentId, flStream?.selectedFileIdx, mkvSubtitleTracks.length]);

  const activePlaybackUrl = useMemo(() => {
    if (activeSource === 'filelist' && flStream?.streamUrl) {
      let url = flStream.streamUrl;
      if (preferredSubLang && preferredSubLang !== 'off') {
        url = appendQueryParam(url, 'subLang', preferredSubLang);
      }
      if (selectedMkvSubIdx !== null) {
        url = appendQueryParam(url, 'subIdx', String(selectedMkvSubIdx));
      }
      return url;
    }
    return directStream?.hlsUrl || directStream?.proxyHlsUrl;
  }, [activeSource, flStream?.streamUrl, directStream?.hlsUrl, directStream?.proxyHlsUrl, preferredSubLang, selectedMkvSubIdx]);

  const activeDashUrl = activeSource === 'direct' ? directStream?.dashUrl : undefined;
  const activeAudioLabels =
    activeSource === 'filelist' ? flStream?.audioNames : directStream?.audioNames;
  const hasPlayableStream = Boolean(activePlaybackUrl || activeDashUrl);
  const isForeignItem = activeItem ? !isRussianVodItem(activeItem) : true;

  // Prefer QNAP FileList direct MP4 stream (0 MB Netlify egress!) -> direct CDN HLS (never proxy gigabytes through Netlify!)
  const downloadSourceInfo = useMemo(() => {
    if (flStream?.ok && flStream.streamUrl) {
      return {
        url: appendQueryParam(flStream.streamUrl, 'download', '1'),
        forceDirectVideo: true,
        sourceLabel: 'Original HD · MP4',
      };
    }
    if (directStream?.ok && directStream.hlsUrl && !directStream.hlsUrl.includes('/api/tv-proxy')) {
      return {
        url: directStream.hlsUrl,
        forceDirectVideo: false,
        sourceLabel: `Cloud ${downloadQualityHeight}p`,
      };
    }
    return null;
  }, [flStream, directStream, downloadQualityHeight]);

  const displayYear =
    activeItem?.year ||
    enrichedMeta?.year ||
    (activeItem?.releaseInfo ? String(activeItem.releaseInfo).slice(0, 4) : undefined);
  const displayRuntime = activeItem?.runtime || enrichedMeta?.runtime;
  const displayRating =
    activeItem?.imdbRating || activeItem?.ratingKinopoisk || enrichedMeta?.imdbRating;
  const displayGenres =
    (activeItem?.genres && activeItem.genres.length > 0 ? activeItem.genres : enrichedMeta?.genres) ||
    [];
  const displayDescription = activeItem?.description || enrichedMeta?.description;
  const displayPoster = activeItem?.poster || enrichedMeta?.poster;
  const displayBackdrop = activeItem?.background || enrichedMeta?.background || displayPoster;

  const downloadFilenames = useMemo(() => {
    if (!activeItem) {
      return { baseName: 'Film', videoFilename: 'Film.mp4', subtitleFilename: 'Film.ro.srt' };
    }
    return buildDownloadFilenames({
      title: activeItem.name,
      year: displayYear || activeItem.releaseInfo,
      type: activeItem.type,
      season: selectedSeason,
      episode: selectedEpisode,
      subLang: preferredSubLang,
      videoExt: 'mp4',
    });
  }, [activeItem, displayYear, selectedSeason, selectedEpisode, preferredSubLang]);

  const startPlayback = (
    season = selectedSeason,
    episode = selectedEpisode,
    useOffline = false
  ) => {
    if (!activeItem) return;
    setSelectedSeason(season);
    setSelectedEpisode(episode);
    setPlayOfflineMode(useOffline);
    setResumeStartSec(readGuestResume(token, activeItem.id, season, episode));
    wakeOsd();
    setIsPlaying(true);
  };

  const exportSavedVideoAndSubtitles = useCallback(
    async (savedItem: OfflineMediaItem, cuesForExport: SubtitleCue[]) => {
      if (!activeItem) return;
      setIsExportingFiles(true);
      try {
        let videoBlob = await ensureOfflineItemMp4Blob(savedItem);
        let videoExt: 'mp4' | 'ts' = 'mp4';

        if (!videoBlob && (savedItem.videoSegCount || 0) > 0) {
          const parts: BlobPart[] = [];
          for (let i = 0; i < (savedItem.videoSegCount || 0); i++) {
            const seg = await getBlobChunk(`${savedItem.id}::v_${i}`);
            if (seg) parts.push(seg);
          }
          if (parts.length > 0) {
            videoBlob = new Blob(parts, { type: 'video/mp2t' });
            videoExt = 'ts';
          }
        }

        const names = buildDownloadFilenames({
          title: activeItem.name,
          year: displayYear || activeItem.releaseInfo,
          type: activeItem.type,
          season: selectedSeason,
          episode: selectedEpisode,
          subLang: preferredSubLang,
          videoExt,
        });

        if (videoBlob) {
          await saveBlobToDeviceWithIosSupport(videoBlob, names.videoFilename, names.baseName);
        }

        let exportedSrt = false;
        if (preferredSubLang !== 'off' && cuesForExport.length > 0) {
          const srtText = buildSrtFromSubtitleCues(cuesForExport);
          if (srtText) {
            const srtBlob = new Blob([srtText], { type: 'application/x-subrip;charset=utf-8' });
            window.setTimeout(() => {
              triggerBrowserBlobDownload(srtBlob, names.subtitleFilename);
            }, 650);
            exportedSrt = true;
          }
        }

        setDownloadSuccessNote(
          exportedSrt
            ? `Salvat: ${names.videoFilename} + ${names.subtitleFilename} (același nume — VLC / Infuse / TV încarcă subtitrarea automat).`
            : `Salvat: ${names.videoFilename}. Disponibil și pentru redare offline aici.`
        );
      } finally {
        setIsExportingFiles(false);
      }
    },
    [activeItem, displayYear, selectedSeason, selectedEpisode, preferredSubLang]
  );

  const handleDownloadSubtitleOnly = () => {
    if (subCues.length === 0) {
      setDownloadError('Nu s-au găsit subtitrări disponibile pentru această limbă.');
      return;
    }
    const srtText = buildSrtFromSubtitleCues(subCues);
    if (!srtText) return;
    setDownloadError(null);
    const srtBlob = new Blob([srtText], { type: 'application/x-subrip;charset=utf-8' });
    triggerBrowserBlobDownload(srtBlob, downloadFilenames.subtitleFilename);
    setDownloadSuccessNote(`Subtitrare descărcată: ${downloadFilenames.subtitleFilename}`);
  };

  const handleStartGuestDownload = async () => {
    if (!allowDownload || !activeItem || !downloadSourceInfo || downloadProgress) return;
    setDownloadError(null);
    setDownloadSuccessNote(null);

    const ctrl = new AbortController();
    downloadAbortRef.current = ctrl;
    setDownloadProgress({
      title: activeItem.name,
      percent: 1,
      downloadedBytes: 0,
      totalSegments: 0,
      completedSegments: 0,
      stage: 'Se conectează la sursa video…',
    });

    try {
      const cuesSnapshot = preferredSubLang !== 'off' ? subCues : [];
      const labelSnapshot = preferredSubLang !== 'off' ? subLabel : undefined;

      const saved = await downloadHlsToOfflineDb({
        id: currentOfflineId,
        title: activeItem.name,
        subtitleLabel:
          activeItem.type === 'series'
            ? `Sezonul ${selectedSeason} · Ep. ${selectedEpisode}`
            : displayYear || activeItem.releaseInfo,
        poster: displayPoster,
        backdrop: displayBackdrop,
        masterM3u8Url: downloadSourceInfo.url,
        forceDirectVideo: downloadSourceInfo.forceDirectVideo,
        preferredHeight: downloadQualityHeight,
        audioTrackIndex: audioTrackIdx >= 0 ? audioTrackIdx : 0,
        sourceLabel: downloadSourceInfo.sourceLabel,
        savedSubCues: cuesSnapshot.length > 0 ? cuesSnapshot : undefined,
        savedSubLabel: labelSnapshot,
        vodId: activeItem.id,
        mediaKind: activeItem.type,
        season: activeItem.type === 'series' ? selectedSeason : undefined,
        episode: activeItem.type === 'series' ? selectedEpisode : undefined,
        overview: displayDescription,
        releaseYear: displayYear,
        rating: displayRating,
        profileId: `share_${token}`,
        signal: ctrl.signal,
        onProgress: (p) => setDownloadProgress(p),
      });

      setOfflineSavedItem(saved);
      setDownloadProgress(null);
      await exportSavedVideoAndSubtitles(saved, cuesSnapshot);
    } catch (err) {
      setDownloadProgress(null);
      if (err instanceof DOMException && err.name === 'AbortError') {
        setDownloadError('Descărcarea a fost anulată.');
      } else {
        setDownloadError(
          err instanceof Error && err.message
            ? err.message
            : 'Descărcarea a eșuat momentan. Încearcă din nou.'
        );
      }
    } finally {
      downloadAbortRef.current = null;
    }
  };

  const handleCancelDownload = () => {
    try {
      downloadAbortRef.current?.abort();
    } catch {
      // ignore
    }
    setDownloadProgress(null);
  };

  const handleDeleteOfflineCopy = async () => {
    if (!offlineSavedItem) return;
    await deleteOfflineItem(offlineSavedItem.id).catch(() => {});
    setOfflineSavedItem(null);
    setDownloadSuccessNote(null);
  };

  const serverOptions = useMemo(() => {
    const opts: Array<{ id: string; label: string }> = [];
    if (flStream?.ok && flStream.streamUrl) {
      opts.push({ id: 'filelist', label: 'Original HD / 4K' });
    }
    if (
      directStream?.ok &&
      (directStream.hlsUrl || directStream.dashUrl || directStream.proxyHlsUrl)
    ) {
      opts.push({ id: 'direct', label: 'Cloud 1080p' });
    }
    return opts;
  }, [flStream, directStream]);

  const appleFontStyle: React.CSSProperties = {
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Inter", system-ui, sans-serif',
  };

  // ===== ERROR / EXPIRED / REVOKED / LOCKED SCREEN =====
  if (stage === 'error') {
    const isLocked = errorCode === 'locked';
    const headline =
      errorCode === 'revoked'
        ? 'Accesul la acest link a fost oprit'
        : errorCode === 'expired'
          ? 'Acest link privat a expirat'
          : isLocked
            ? 'Prea multe încercări incorecte'
            : 'Link invalid sau indisponibil';
    const detail = isLocked
      ? `Încearcă din nou peste aproximativ ${Math.max(1, Math.ceil(retryAfterSec / 60))} minute.`
      : 'Cere persoanei care ți-a trimis invitația un link nou cu PIN.';

    return (
      <div
        data-share-guest-root="true"
        data-share-state="error"
        style={appleFontStyle}
        className="min-h-[100dvh] w-full bg-black text-white flex items-center justify-center p-6"
      >
        <div className="w-full max-w-[400px] rounded-[28px] bg-[#141418] border border-white/[0.1] p-8 text-center space-y-4 shadow-[0_32px_90px_rgba(0,0,0,0.85)]">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-400/25 text-rose-400 mx-auto flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-white">{headline}</h1>
          <p className="text-sm text-white/60 leading-relaxed">{detail}</p>
        </div>
      </div>
    );
  }

  // ===== LOADING SCREEN =====
  if (stage === 'loading') {
    return (
      <div
        data-share-guest-root="true"
        data-share-state="loading"
        style={appleFontStyle}
        className="min-h-[100dvh] w-full bg-black text-white flex flex-col items-center justify-center gap-3 p-6"
      >
        <Loader2 className="w-7 h-7 text-white/80 animate-spin" />
        <p className="text-sm text-white/55">Se verifică invitația privată…</p>
      </div>
    );
  }

  // ===== STAGE 1: APPLE-STYLE PRIVATE SCREENING PIN GATE =====
  if (stage === 'pin') {
    const bgImg = preview?.background || preview?.poster;
    return (
      <div
        data-share-guest-root="true"
        data-share-state="pin"
        style={{
          ...appleFontStyle,
          paddingTop: 'max(24px, env(safe-area-inset-top))',
          paddingBottom: 'max(24px, env(safe-area-inset-bottom))',
        }}
        className="relative min-h-[100dvh] w-full bg-black text-white flex items-center justify-center p-5 overflow-hidden"
      >
        {bgImg && (
          <img
            src={bgImg}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-30 scale-110 blur-3xl"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/60 via-black/75 to-black"
        />

        <div className="relative z-10 w-full max-w-[384px] rounded-[28px] bg-[#16161B]/90 border border-white/[0.14] backdrop-blur-2xl p-7 sm:p-8 shadow-[0_32px_100px_rgba(0,0,0,0.88)] space-y-6">
          <div className="flex flex-col items-center text-center space-y-4">
            {preview?.poster ? (
              <div
                style={{ width: 116, height: 174 }}
                className="rounded-[18px] overflow-hidden ring-1 ring-white/20 shadow-[0_18px_48px_rgba(0,0,0,0.8)] bg-zinc-900 shrink-0"
              >
                <img
                  src={preview.poster}
                  alt={preview.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-white/10 border border-white/15 text-white flex items-center justify-center">
                <Film className="w-8 h-8" />
              </div>
            )}

            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/50">
                Proiecție privată
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-white">
                {preview?.name || 'Proiecție privată'}
              </h1>
              <p className="text-xs text-white/55 tabular-nums">
                {[
                  preview?.year,
                  preview?.type === 'series' ? 'Serial' : 'Film',
                  preview?.runtime,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Acces protejat prin cod PIN'}
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitPin(pinValue);
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <label
                htmlFor="guest-share-pin-input"
                className="block text-center text-xs font-medium text-white/60"
              >
                Introdu codul PIN pentru a continua
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-white/45 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={pinInputRef}
                  id="guest-share-pin-input"
                  data-guest-pin-input="true"
                  type="password"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  value={pinValue}
                  onChange={(e) => {
                    const clean = e.target.value.replace(/\D+/g, '').slice(0, 8);
                    setPinValue(clean);
                    setPinError(null);
                  }}
                  placeholder="••••"
                  className="w-full h-14 pl-11 pr-4 rounded-2xl bg-black/55 border border-white/15 focus:border-white/50 text-center text-2xl font-semibold tracking-[0.35em] text-white placeholder:text-white/25 focus:outline-none tabular-nums transition"
                />
              </div>
            </div>

            {pinError && (
              <div
                role="alert"
                data-guest-pin-error="true"
                className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-200 text-xs font-medium text-center"
              >
                {pinError}
              </div>
            )}

            <button
              type="submit"
              data-guest-pin-submit="true"
              disabled={isVerifyingPin || pinValue.length < 4}
              style={{ touchAction: 'manipulation' }}
              className="w-full h-[52px] rounded-2xl bg-white hover:bg-white/90 active:scale-[0.985] text-black font-semibold text-[15px] inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-[0_12px_32px_rgba(0,0,0,0.45)] disabled:opacity-40"
            >
              {isVerifyingPin ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
              <span>Deblochează</span>
            </button>

            {expiresAt > 0 && (
              <p className="text-center text-[11px] text-white/40 tabular-nums">
                {formatShareRemainingLabel(expiresAt)}
              </p>
            )}
          </form>
        </div>
      </div>
    );
  }

  if (!activeItem) return null;

  // ===== STAGE 2A: FULLSCREEN ISOLATED CINEMA PLAYER =====
  if (isPlaying) {
    const activeOfflineItem = playOfflineMode ? offlineSavedItem : null;
    const useMkvSyncedSub =
      !activeOfflineItem &&
      !useManualOnlineSub &&
      activeSource === 'filelist' &&
      preferredSubLang !== 'off' &&
      mkvLiveCues.length > 0;
    const effectiveCues = useMkvSyncedSub
      ? mkvLiveCues
      : activeOfflineItem?.savedSubCues &&
          activeOfflineItem.savedSubCues.length > 0 &&
          subCues.length === 0
        ? activeOfflineItem.savedSubCues
        : subCues;
    const effectiveSubLabel = useMkvSyncedSub
      ? mkvLiveLabel
      : activeOfflineItem?.savedSubLabel && !subLabel
        ? activeOfflineItem.savedSubLabel
        : subLabel;

    return (
      <div
        data-share-guest-root="true"
        data-share-state="playing"
        style={appleFontStyle}
        className="fixed inset-0 z-50 bg-black flex flex-col overflow-hidden"
        onMouseMove={wakeOsd}
      >
        {/* Floating Liquid Glass Back pill (NEVER leaves /share/) */}
        <div
          style={{
            top: 'max(16px, env(safe-area-inset-top))',
            left: 'max(16px, env(safe-area-inset-left))',
          }}
          className={`absolute z-[150] transition-opacity duration-300 ${
            isOsdVisible || (!hasPlayableStream && !activeOfflineItem)
              ? 'opacity-100 pointer-events-auto'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          <button
            type="button"
            data-guest-player-back="true"
            onClick={() => {
              setIsPlaying(false);
              setPlayOfflineMode(false);
            }}
            style={{ touchAction: 'manipulation' }}
            className="h-11 px-4 rounded-full bg-black/55 hover:bg-black/75 text-white border border-white/20 backdrop-blur-2xl text-sm font-medium inline-flex items-center gap-2 cursor-pointer shadow-lg transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Înapoi</span>
          </button>
        </div>

        {!activeOfflineItem && isResolvingStream && !hasPlayableStream ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-white">
            <Loader2 className="w-8 h-8 text-white/80 animate-spin" />
            <p className="text-sm text-white/65">Se pregătește stream-ul HD…</p>
          </div>
        ) : activeOfflineItem || hasPlayableStream ? (
          <VodNativeHlsPlayer
            key={`guest_${token}_${activeItem.id}_${activeOfflineItem ? 'offline' : activeSource}_${selectedSeason}_${selectedEpisode}_${selectedMkvSubIdx ?? 'auto'}`}
            offlineItem={activeOfflineItem || undefined}
            hlsUrl={
              activeOfflineItem
                ? activeOfflineItem.mediaType === 'hls'
                  ? `https://offline.local/${encodeURIComponent(activeOfflineItem.id)}/master.m3u8`
                  : undefined
                : activePlaybackUrl
            }
            dashUrl={activeOfflineItem ? undefined : activeDashUrl}
            fallbackHlsUrl={
              activeOfflineItem
                ? undefined
                : activeSource === 'filelist'
                  ? directStream?.hlsUrl || directStream?.proxyHlsUrl
                  : flStream?.streamUrl
            }
            durationHintSec={
              activeOfflineItem
                ? activeOfflineItem.duration || undefined
                : activeSource === 'filelist'
                  ? flStream?.durationSec || undefined
                  : directStream?.duration || undefined
            }
            isForeign={isForeignItem}
            preferredAudioLang={isForeignItem ? 'original' : 'ru'}
            audioTrackLabels={activeOfflineItem ? undefined : activeAudioLabels}
            initialAudioTrackIndex={
              activeOfflineItem
                ? -1
                : audioTrackIdx >= 0
                  ? audioTrackIdx
                  : activeAudioLabels && activeAudioLabels.length > 1
                    ? resolveAudioTrackIndexByPreference(
                        activeAudioLabels,
                        isForeignItem ? 'original' : 'ru'
                      )
                    : -1
            }
            onSelectAudioTrackIndex={(idx) => setAudioTrackIdx(idx)}
            startAtSeconds={resumeStartSec}
            poster={displayPoster}
            backdropUrl={displayBackdrop}
            title={activeItem.name}
            subtitle={
              activeItem.type === 'series'
                ? `Sezonul ${selectedSeason} · Episodul ${selectedEpisode}`
                : displayYear || activeItem.releaseInfo
            }
            imdbId={
              activeItem.imdbId || (activeItem.id.startsWith('tt') ? activeItem.id : undefined)
            }
            mediaType={activeItem.type}
            season={selectedSeason}
            episode={selectedEpisode}
            preferredSubLang={preferredSubLang}
            subtitleVttUrl={preferredSubLang === 'off' || useMkvSyncedSub ? null : subVttUrl}
            subtitleLabel={preferredSubLang === 'off' ? '' : effectiveSubLabel}
            subtitleCues={preferredSubLang === 'off' ? [] : effectiveCues}
            embeddedSubtitleTracks={!activeOfflineItem ? mkvSubtitleTracks : undefined}
            subReferenceUrl={!activeOfflineItem ? subReferenceUrl : undefined}
            onSelectEmbeddedSubtitle={(trk) => {
              const chosenLang = (trk.langCode2 || 'ro').toLowerCase();
              setUseManualOnlineSub(false);
              setPreferredSubLang(chosenLang === 'off' ? 'ro' : chosenLang);
              setSelectedMkvSubIdx(trk.index);
              setMkvLiveCues([]);
              setMkvLiveLabel(`${trk.label} (Sincron)`);
            }}
            releaseHint={
              `${flStream?.selectedFileName || ''} ${flStream?.selectedTorrent?.releaseTitle || ''}`.trim()
            }
            onApplyAutoSubtitle={(payload) => {
              setUseManualOnlineSub(Boolean(payload.isManual));
              setSelectedMkvSubIdx(null);
              if (payload.isManual) {
                setMkvLiveCues([]);
                setMkvLiveLabel('');
              }
              setSubVttUrl(payload.vttBlobUrl);
              setSubLabel(payload.label);
              setSubCues(payload.cues);
              if (payload.langCode) setPreferredSubLang(payload.langCode);
            }}
            onClearSubtitle={() => {
              setUseManualOnlineSub(false);
              setSelectedMkvSubIdx(null);
              setMkvLiveCues([]);
              setMkvLiveLabel('');
              setPreferredSubLang('off');
              setSubVttUrl(null);
              setSubLabel('');
              setSubCues([]);
            }}
            activeServerId={activeSource}
            serverOptions={
              !activeOfflineItem && serverOptions.length > 1 ? serverOptions : undefined
            }
            onSelectServer={(sid) => {
              if (sid === 'filelist' || sid === 'direct') {
                setSelectedMkvSubIdx(null);
                setActiveSource(sid);
              }
            }}
            isOsdVisible={isOsdVisible}
            onWakeOsd={wakeOsd}
            onHideOsd={hideOsd}
            onClosePlayer={() => {
              setIsPlaying(false);
              setPlayOfflineMode(false);
            }}
            onTimeUpdate={(cur) => {
              saveGuestResume(token, activeItem.id, selectedSeason, selectedEpisode, cur);
            }}
            onStreamError={() => {
              if (activeOfflineItem) {
                setPlayOfflineMode(false);
                return;
              }
              // On FileList error, fail over to the NEXT fast Original-Audio torrent (NEVER to a Russian dub!)
              if (activeSource === 'filelist' && flStream?.torrentId) {
                const nextFailed = new Set<number>([...failedFlTorrentIds, flStream.torrentId]);
                const nextAlt = pickFastOriginalFileListTorrent(
                  flStream.torrents,
                  null,
                  nextFailed
                );
                if (nextAlt && nextAlt.id && nextFailed.size <= 3) {
                  setFailedFlTorrentIds(Array.from(nextFailed));
                  return;
                }
              }
              if (
                activeSource === 'filelist' &&
                directStream?.ok &&
                !shouldRejectRussianDubDirectStream(
                  isForeignItem,
                  directStream.audioNames,
                  directStream.sourcePath
                ) &&
                (directStream.hlsUrl || directStream.dashUrl || directStream.proxyHlsUrl)
              ) {
                setActiveSource('direct');
                return;
              }
              if (activeSource === 'direct' && flStream?.ok && flStream.streamUrl) {
                setActiveSource('filelist');
                return;
              }
              setStreamError(true);
            }}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-4 p-6 text-center text-white">
            <p className="text-lg font-semibold">Sursa video nu a răspuns momentan</p>
            <p className="text-sm text-white/55 max-w-sm">
              Încearcă să reîncarci stream-ul sau revino la pagina filmului.
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setStreamError(false);
                  setRetryTick((n) => n + 1);
                }}
                className="h-11 px-5 rounded-full bg-white text-black font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reîncearcă</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setPlayOfflineMode(false);
                }}
                className="h-11 px-5 rounded-full bg-white/15 text-white font-medium text-sm cursor-pointer"
              >
                Înapoi
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===== STAGE 2B: APPLE TV+ STYLE ISOLATED SCREENING ROOM =====
  const savedResume = readGuestResume(token, activeItem.id, selectedSeason, selectedEpisode);

  return (
    <div
      data-share-guest-root="true"
      data-share-state="unlocked"
      style={{
        ...appleFontStyle,
        paddingTop: 'max(16px, env(safe-area-inset-top))',
        paddingBottom: 'max(48px, env(safe-area-inset-bottom))',
      }}
      className="relative min-h-[100dvh] w-full bg-black text-white overflow-x-hidden antialiased"
    >
      {/* Full-Bleed Apple TV+ Hero Backdrop (extends seamlessly to top edge) */}
      {displayBackdrop && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 h-[78vh] min-h-[520px] max-h-[820px] overflow-hidden"
        >
          <img
            src={displayBackdrop}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top opacity-45 scale-[1.02]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/65 to-black/30" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/35 to-transparent" />
        </div>
      )}

      {/* Top Floating Liquid Glass Utility Bar (Search if enabled + subtle private badge) */}
      <header className="relative z-20 max-w-[1040px] mx-auto px-5 sm:px-10 pt-3 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {allowSearch && !isViewingPrimary && primaryItem ? (
              <button
                type="button"
                data-guest-back-primary-btn="true"
                onClick={() => selectGuestTitle(primaryItem)}
                style={{ touchAction: 'manipulation' }}
                className="h-11 px-4 rounded-full bg-white/[0.12] hover:bg-white/[0.2] text-white border border-white/[0.16] backdrop-blur-2xl text-sm font-medium inline-flex items-center gap-2 shrink-0 cursor-pointer transition"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="truncate max-w-[200px]">{primaryItem.name}</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 text-xs font-medium text-white/70">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span>Proiecție privată</span>
                {expiresAt > 0 && (
                  <span className="text-white/45 tabular-nums">
                    · {formatShareRemainingLabel(expiresAt)}
                  </span>
                )}
              </div>
            )}
          </div>

          {allowSearch && (
            <form
              data-guest-search-bar="true"
              onSubmit={(e) => {
                e.preventDefault();
                void runGuestSearch(searchQuery);
              }}
              className="flex items-center gap-2 w-full sm:w-auto sm:min-w-[340px] md:min-w-[400px]"
            >
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-white/50 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  data-guest-search-input="true"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Caută alt film sau serial…"
                  className="w-full h-11 pl-10 pr-9 rounded-full bg-[#1C1C22]/75 border border-white/[0.16] focus:border-white/45 text-base sm:text-[15px] text-white placeholder:text-white/45 focus:outline-none backdrop-blur-2xl transition"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Șterge căutarea"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchResults([]);
                      setHasSearchedOnce(false);
                    }}
                    className="w-8 h-8 rounded-full hover:bg-white/15 text-white/60 hover:text-white flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                data-guest-search-submit="true"
                disabled={isSearching || searchQuery.trim().length < 2}
                style={{ touchAction: 'manipulation' }}
                className="h-11 px-5 rounded-full bg-white/[0.14] hover:bg-white/[0.24] text-white border border-white/[0.18] backdrop-blur-2xl text-sm font-medium inline-flex items-center justify-center shrink-0 cursor-pointer transition disabled:opacity-40"
              >
                {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>Caută</span>}
              </button>
            </form>
          )}
        </div>

        {/* Search Results Popover Panel (Elevated Dark Material, fixed poster heights — NEVER .aspect-[2/3]!) */}
        {allowSearch && hasSearchedOnce && (
          <div
            data-guest-search-results="true"
            className="mt-4 rounded-[24px] bg-[#141418]/95 border border-white/[0.12] backdrop-blur-2xl p-4 sm:p-5 space-y-3.5 shadow-[0_28px_80px_rgba(0,0,0,0.85)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-white/60 tabular-nums">
                {isSearching
                  ? 'Se caută filme și seriale…'
                  : `${searchResults.length} rezultate pentru „${searchQuery.trim()}”`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchResults([]);
                  setHasSearchedOnce(false);
                }}
                className="text-xs font-medium text-white/60 hover:text-white cursor-pointer px-2.5 py-1 rounded-full hover:bg-white/10 transition"
              >
                Închide
              </button>
            </div>

            {!isSearching && searchResults.length === 0 ? (
              <p className="text-sm text-white/55 py-4 text-center">
                Nu am găsit niciun titlu. Încearcă titlul original (ex. Interstellar, Gladiator).
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3 max-h-[420px] overflow-y-auto pr-0.5">
                {searchResults.map((resItem) => (
                  <button
                    key={`${resItem.type}_${resItem.id}`}
                    type="button"
                    data-guest-search-card="true"
                    onClick={() => selectGuestTitle(resItem)}
                    style={{ touchAction: 'manipulation' }}
                    className="group text-left rounded-2xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.08] overflow-hidden transition cursor-pointer flex flex-col"
                  >
                    <div className="relative w-full h-[210px] sm:h-[224px] bg-zinc-900 overflow-hidden shrink-0">
                      {resItem.poster ? (
                        <img
                          src={resItem.poster}
                          alt={resItem.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-white/25">
                          <Film className="w-7 h-7" />
                        </div>
                      )}
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/75 text-[10px] font-semibold text-white">
                        {resItem.type === 'series' ? 'Serial' : 'Film'}
                      </span>
                      {resItem.imdbRating && (
                        <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-black/75 text-[10px] font-semibold text-amber-300 tabular-nums">
                          ★ {resItem.imdbRating}
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {resItem.name}
                      </div>
                      {resItem.year && (
                        <div className="text-[11px] text-white/50 tabular-nums mt-0.5">
                          {resItem.year}
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </header>

      {/* Main Content Stage */}
      <main className="relative z-10 max-w-[1040px] mx-auto px-5 sm:px-10 pt-6 sm:pt-14 space-y-8">
        {/* Apple TV+ 2-Column Hero — Fixed Explicit Poster Size (NEVER .aspect-[2/3]!) */}
        <section className="flex flex-col md:flex-row items-center md:items-end gap-7 md:gap-10">
          {displayPoster && (
            <div className="w-[172px] h-[258px] md:w-[224px] md:h-[336px] rounded-[20px] overflow-hidden ring-1 ring-white/20 shadow-[0_28px_72px_rgba(0,0,0,0.85)] shrink-0 bg-zinc-900">
              <img
                src={displayPoster}
                alt={activeItem.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div className="flex-1 min-w-0 w-full text-center md:text-left space-y-4">
            <h1 className="text-3xl sm:text-5xl font-bold tracking-[-0.025em] text-white leading-[1.06]">
              {activeItem.name}
            </h1>

            {/* Clean Apple Metadata Line */}
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-2.5 gap-y-1.5 text-sm text-white/70 tabular-nums">
              <span>{activeItem.type === 'series' ? 'Serial' : 'Film'}</span>
              {displayYear && (
                <>
                  <span className="text-white/30">·</span>
                  <span>{displayYear}</span>
                </>
              )}
              {displayRuntime && (
                <>
                  <span className="text-white/30">·</span>
                  <span>{displayRuntime}</span>
                </>
              )}
              {displayRating && (
                <>
                  <span className="text-white/30">·</span>
                  <span className="inline-flex items-center gap-1 text-white font-semibold">
                    <Star className="w-3.5 h-3.5 text-amber-300 fill-current" />
                    <span>{displayRating}</span>
                  </span>
                </>
              )}
              {displayGenres.length > 0 && (
                <>
                  <span className="text-white/30">·</span>
                  <span className="text-white/60">{displayGenres.slice(0, 3).join(', ')}</span>
                </>
              )}
            </div>

            {displayDescription && (
              <p className="text-[15px] leading-[1.6] text-white/78 max-w-[62ch] mx-auto md:mx-0">
                {displayDescription}
              </p>
            )}

            {(enrichedMeta?.director?.length || enrichedMeta?.cast?.length) && (
              <p className="text-xs text-white/48 max-w-[62ch] mx-auto md:mx-0">
                {enrichedMeta.director?.length ? `Regie: ${enrichedMeta.director.join(', ')}` : ''}
                {enrichedMeta.director?.length && enrichedMeta.cast?.length ? ' · ' : ''}
                {enrichedMeta.cast?.length ? `Cu: ${enrichedMeta.cast.join(', ')}` : ''}
              </p>
            )}

            {/* Apple HIG Equal-Height Single-Line Action Row */}
            <div className="pt-2 flex flex-wrap items-center justify-center md:justify-start gap-3">
              <button
                type="button"
                data-guest-play-btn="true"
                disabled={isResolvingStream && !hasPlayableStream && !offlineSavedItem}
                onClick={() => startPlayback(selectedSeason, selectedEpisode, false)}
                style={{ touchAction: 'manipulation' }}
                className="h-[50px] px-7 rounded-full bg-white hover:bg-white/90 active:scale-[0.98] text-black font-semibold text-[15px] inline-flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer transition shadow-[0_12px_32px_rgba(0,0,0,0.45)] disabled:opacity-55"
              >
                {isResolvingStream && !hasPlayableStream ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Se pregătește…</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    <span>
                      {savedResume > 15
                        ? activeItem.type === 'series'
                          ? `Continuă S${selectedSeason}:E${selectedEpisode}`
                          : 'Continuă filmul'
                        : activeItem.type === 'series'
                          ? `Redă S${selectedSeason}:E${selectedEpisode}`
                          : 'Redă filmul'}
                    </span>
                  </>
                )}
              </button>

              {allowDownload && (
                <button
                  type="button"
                  data-guest-download-btn="true"
                  onClick={() => setIsDownloadPanelOpen((v) => !v)}
                  style={{ touchAction: 'manipulation' }}
                  className={`h-[50px] px-6 rounded-full border font-medium text-[15px] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition active:scale-[0.98] ${
                    isDownloadPanelOpen
                      ? 'bg-white/25 text-white border-white/40'
                      : 'bg-white/[0.11] hover:bg-white/[0.19] text-white border-white/[0.18] backdrop-blur-2xl'
                  }`}
                >
                  {downloadProgress ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span className="tabular-nums">Descărcare {downloadProgress.percent}%</span>
                    </>
                  ) : offlineSavedItem ? (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5] text-emerald-400" />
                      <span>Descărcat</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      <span>Descarcă (MP4 + .SRT)</span>
                    </>
                  )}
                </button>
              )}

              {offlineSavedItem && (
                <button
                  type="button"
                  data-guest-play-offline-btn="true"
                  onClick={() => startPlayback(selectedSeason, selectedEpisode, true)}
                  style={{ touchAction: 'manipulation' }}
                  className="h-[50px] px-5 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/35 font-medium text-sm inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition"
                >
                  <HardDriveDownload className="w-4 h-4" />
                  <span>Redă Offline</span>
                </button>
              )}

              {streamError && !isResolvingStream && (
                <button
                  type="button"
                  onClick={() => setRetryTick((n) => n + 1)}
                  style={{ touchAction: 'manipulation' }}
                  className="h-[50px] px-5 rounded-full bg-white/12 hover:bg-white/20 text-white font-medium text-sm border border-white/18 inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Reîncearcă</span>
                </button>
              )}
            </div>

            {/* Quiet Status Footnote (Zero visual clutter) */}
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-3 gap-y-1 text-xs text-white/45 pt-0.5">
              <span>
                {activeSource === 'filelist' && flStream?.ok
                  ? 'Sursă Original HD · Audio Original'
                  : directStream?.ok
                    ? 'Sursă Cloud 1080p'
                    : isResolvingStream
                      ? 'Se conectează la sursă…'
                      : 'Sursă indisponibilă temporar'}
              </span>
              {subCues.length > 0 && preferredSubLang !== 'off' && (
                <span>· Subtitrare {subLabel || preferredSubLang.toUpperCase()} pregătită</span>
              )}
            </div>
          </div>
        </section>

        {/* Elevated Dark Download Sheet (MP4 + Matching .SRT + Instant .SRT) */}
        {allowDownload && isDownloadPanelOpen && (
          <section
            data-guest-download-panel="true"
            className="rounded-[24px] bg-[#141418]/95 border border-white/[0.12] p-5 sm:p-6 space-y-5 shadow-[0_24px_70px_rgba(0,0,0,0.7)]"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <h2 className="text-base sm:text-lg font-semibold text-white">
                  Descarcă {activeItem.type === 'series' ? `S${selectedSeason}:E${selectedEpisode}` : 'filmul'} cu subtitrări
                </h2>
                <p className="text-xs sm:text-[13px] text-white/55 leading-relaxed">
                  Primești fișierul video{' '}
                  <span className="text-white/90 font-medium">{downloadFilenames.videoFilename}</span> și subtitrarea{' '}
                  <span className="text-white/90 font-medium">{downloadFilenames.subtitleFilename}</span> cu același nume — VLC, Infuse și televizoarele încarcă subtitrarea automat.
                </p>
              </div>
              <button
                type="button"
                aria-label="Închide panoul de descărcare"
                onClick={() => setIsDownloadPanelOpen(false)}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white/80 flex items-center justify-center shrink-0 cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Subtitle Language Segmented Row */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-medium text-white/70 inline-flex items-center gap-1.5">
                  <Subtitles className="w-3.5 h-3.5 text-white/60" />
                  <span>Limbă subtitrare (.SRT)</span>
                </span>
                <span
                  data-guest-sub-status="true"
                  className="text-xs text-white/50 tabular-nums"
                >
                  {preferredSubLang === 'off'
                    ? 'Fără subtitrare'
                    : isSubLoading
                      ? 'Se caută subtitrarea…'
                      : subCues.length > 0
                        ? `${subLabel || preferredSubLang.toUpperCase()} · ${subCues.length} linii pregătite`
                        : 'Nu am găsit subtitrare în această limbă'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {SUB_LANG_OPTIONS.map((opt) => {
                  const active = preferredSubLang === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-guest-sub-lang={opt.id}
                      onClick={() => {
                        setSelectedMkvSubIdx(null);
                        setPreferredSubLang(opt.id);
                      }}
                      style={{ touchAction: 'manipulation' }}
                      className={`h-10 px-4 rounded-full text-xs sm:text-sm font-medium border transition cursor-pointer ${
                        active
                          ? 'bg-white text-black border-white font-semibold'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/80 border-white/[0.1]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Video Quality Selector (only when Cloud HLS is used) */}
            {!flStream?.ok && directStream?.ok && (
              <div className="space-y-2">
                <span className="text-xs font-medium text-white/70 block">
                  Calitate descărcare
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {([1080, 720, 480] as const).map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setDownloadQualityHeight(h)}
                      style={{ touchAction: 'manipulation' }}
                      className={`h-10 px-4 rounded-full text-xs font-semibold border tabular-nums cursor-pointer transition ${
                        downloadQualityHeight === h
                          ? 'bg-white text-black border-white'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/80 border-white/[0.1]'
                      }`}
                    >
                      {h}p {h === 1080 ? 'Full HD' : h === 720 ? 'HD' : 'Mobil'}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Live Download Progress */}
            {downloadProgress && (
              <div
                data-guest-download-progress="true"
                className="rounded-2xl bg-black/50 border border-white/[0.14] p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <span className="font-medium text-white truncate">
                    {downloadProgress.stage}
                  </span>
                  <span className="font-semibold text-white tabular-nums shrink-0">
                    {downloadProgress.percent}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-white transition-all duration-300"
                    style={{ width: `${Math.max(3, Math.min(100, downloadProgress.percent))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-white/50 tabular-nums">
                    {downloadProgress.downloadedBytes > 0
                      ? formatBytes(downloadProgress.downloadedBytes)
                      : 'Se inițializează transferul…'}
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelDownload}
                    className="h-8 px-3 rounded-full bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 text-xs font-medium cursor-pointer"
                  >
                    Anulează
                  </button>
                </div>
              </div>
            )}

            {downloadError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-200 text-xs font-medium"
              >
                {downloadError}
              </div>
            )}

            {downloadSuccessNote && (
              <div
                data-guest-download-success="true"
                className="px-3.5 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 text-xs font-medium"
              >
                {downloadSuccessNote}
              </div>
            )}

            {/* Download Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {!offlineSavedItem ? (
                <button
                  type="button"
                  data-guest-start-download-btn="true"
                  disabled={Boolean(downloadProgress) || !downloadSourceInfo}
                  onClick={() => void handleStartGuestDownload()}
                  style={{ touchAction: 'manipulation' }}
                  className="h-12 px-6 rounded-full bg-white hover:bg-white/90 text-black font-semibold text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition disabled:opacity-45"
                >
                  {downloadProgress ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {preferredSubLang !== 'off' && subCues.length > 0
                      ? 'Descarcă Film (.MP4) + Subtitrare (.SRT)'
                      : 'Descarcă Video (.MP4)'}
                  </span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    data-guest-export-again-btn="true"
                    disabled={isExportingFiles}
                    onClick={() =>
                      void exportSavedVideoAndSubtitles(
                        offlineSavedItem,
                        subCues.length > 0 ? subCues : offlineSavedItem.savedSubCues || []
                      )
                    }
                    style={{ touchAction: 'manipulation' }}
                    className="h-12 px-6 rounded-full bg-white hover:bg-white/90 text-black font-semibold text-sm inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-45"
                  >
                    {isExportingFiles ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>Salvează pe dispozitiv (.MP4 + .SRT)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleDeleteOfflineCopy()}
                    style={{ touchAction: 'manipulation' }}
                    className="h-12 px-4 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-400/30 font-medium text-xs sm:text-sm inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Șterge copia ({formatBytes(offlineSavedItem.sizeBytes)})</span>
                  </button>
                </>
              )}

              {preferredSubLang !== 'off' && (
                <button
                  type="button"
                  data-guest-download-srt-btn="true"
                  disabled={subCues.length === 0 || isSubLoading}
                  onClick={handleDownloadSubtitleOnly}
                  style={{ touchAction: 'manipulation' }}
                  className="h-12 px-5 rounded-full bg-white/[0.1] hover:bg-white/[0.18] text-white border border-white/[0.15] font-medium text-sm inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition disabled:opacity-40"
                >
                  <FileText className="w-4 h-4 text-white/75" />
                  <span>Doar subtitrarea (.SRT)</span>
                </button>
              )}
            </div>
          </section>
        )}

        {/* Series Episodes Picker */}
        {activeItem.type === 'series' && availableSeasons.length > 0 && (
          <section className="rounded-[24px] bg-[#141418]/92 border border-white/[0.1] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Layers className="w-4 h-4 text-white/60" />
              <span className="text-sm font-semibold text-white mr-2">Episoade</span>
              {availableSeasons.map((sNum) => (
                <button
                  key={sNum}
                  type="button"
                  onClick={() => {
                    setSelectedSeason(sNum);
                    setSelectedEpisode(seriesEpisodesBySeason[sNum]?.[0]?.episode || 1);
                  }}
                  style={{ touchAction: 'manipulation' }}
                  className={`h-9 px-4 rounded-full text-xs font-semibold border transition cursor-pointer ${
                    selectedSeason === sNum
                      ? 'bg-white text-black border-white'
                      : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/80 border-white/[0.1]'
                  }`}
                >
                  Sezonul {sNum}
                </button>
              ))}
            </div>

            {episodeChunks.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {episodeChunks.map((ch) => (
                  <button
                    key={ch.index}
                    type="button"
                    onClick={() => setEpisodePageIdx(ch.index)}
                    className={`h-9 px-3.5 rounded-full text-xs font-medium border tabular-nums cursor-pointer ${
                      episodePageIdx === ch.index
                        ? 'bg-white text-black border-white'
                        : 'bg-white/[0.06] text-white/75 border-white/[0.1]'
                    }`}
                  >
                    Ep. {ch.label}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {visibleEpisodes.map((ep) => {
                const isCur = selectedEpisode === ep.episode;
                return (
                  <button
                    key={ep.id || ep.episode}
                    type="button"
                    onClick={() => {
                      if (isDownloadPanelOpen) {
                        setSelectedEpisode(ep.episode);
                        setDownloadError(null);
                        setDownloadSuccessNote(null);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      } else {
                        startPlayback(selectedSeason, ep.episode, false);
                      }
                    }}
                    style={{ touchAction: 'manipulation' }}
                    className={`text-left rounded-2xl p-3 border transition cursor-pointer flex items-center gap-3 min-w-0 ${
                      isCur
                        ? 'bg-white/[0.14] border-white/35 text-white'
                        : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.08] text-white/85'
                    }`}
                  >
                    <span className="w-10 h-10 rounded-xl bg-black/50 border border-white/15 text-xs font-semibold text-white inline-flex items-center justify-center shrink-0 tabular-nums">
                      E{ep.episode}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate">
                        {ep.name || `Episodul ${ep.episode}`}
                      </div>
                      <div className="text-xs text-white/50 tabular-nums">
                        Sezonul {selectedSeason} · Ep. {ep.episode}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
