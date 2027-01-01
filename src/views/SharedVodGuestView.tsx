import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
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
      const fileObj = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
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

function appendDownloadQueryFlag(rawUrl: string): string {
  if (!rawUrl) return rawUrl;
  if (/[?&]download=1\b/.test(rawUrl)) return rawUrl;
  return `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}download=1`;
}

export const SharedVodGuestView: React.FC<SharedVodGuestViewProps> = ({ token }) => {
  const [stage, setStage] = useState<'loading' | 'pin' | 'unlocked' | 'error'>('loading');
  const [errorCode, setErrorCode] = useState<string>('');
  const [retryAfterSec, setRetryAfterSec] = useState<number>(0);

  const [preview, setPreview] = useState<SharedVodPreview | null>(null);
  const [expiresAt, setExpiresAt] = useState<number>(0);
  const [primaryItem, setPrimaryItem] = useState<SharedVodItemSnapshot | null>(null);
  const [activeItem, setActiveItem] = useState<SharedVodItemSnapshot | null>(null);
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
  const [streamError, setStreamError] = useState<boolean>(false);
  const [retryTick, setRetryTick] = useState<number>(0);

  const [isOsdVisible, setIsOsdVisible] = useState<boolean>(true);
  const osdTimerRef = useRef<number | null>(null);
  const [subVttUrl, setSubVttUrl] = useState<string | null>(null);
  const [subLabel, setSubLabel] = useState<string>('');
  const [subCues, setSubCues] = useState<SubtitleCue[]>([]);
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

  // Cleanup any active download/search abort controllers on unmount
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

      // Check if this browser tab already unlocked this token with PIN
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

  // Document title reflects ONLY the shared title (never leaks platform menus)
  useEffect(() => {
    const title = activeItem?.name || preview?.name;
    document.title = title ? `${title} — Proiecție privată` : 'Proiecție privată';
  }, [activeItem?.name, preview?.name]);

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
    setAudioTrackIdx(-1);
    setActiveItem(nextItem);
    setSearchResults([]);
    setHasSearchedOnce(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Load series episodes metadata strictly for the active series (honoring primary scope!)
  useEffect(() => {
    if (stage !== 'unlocked' || !activeItem || activeItem.type !== 'series') {
      setSeriesEpisodesBySeason({});
      return;
    }
    const imdb =
      activeItem.imdbId || (activeItem.id.startsWith('tt') ? activeItem.id.split(':')[0] : '');
    if (!imdb) return;
    let cancelled = false;
    void fetch(`https://v3-cinemeta.strem.io/meta/series/${encodeURIComponent(imdb)}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !Array.isArray(d?.meta?.videos)) return;
        const bySeason: Record<number, SeriesEpisode[]> = {};
        for (const v of d.meta.videos) {
          const s = Number(v.season || 0);
          const e = Number(v.episode ?? v.number ?? 0);
          if (s <= 0 || e <= 0) continue;
          if (effectiveScope.mode === 'season' && effectiveScope.season && s !== effectiveScope.season) {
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
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [stage, activeItem, effectiveScope.mode, effectiveScope.season, effectiveScope.episode]);

  // Resolve stream ONLY when unlocked (QNAP Cloudflare bridge 1080p/4K first -> Direct Cloud 1080p fallback, 0 MB Netlify egress!)
  useEffect(() => {
    if (stage !== 'unlocked' || !activeItem) return;
    let cancelled = false;
    setIsResolvingStream(true);
    setStreamError(false);
    setFlStream(null);
    setDirectStream(null);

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
      await waitForLocalBridgeProbe(2200).catch(() => false);
      if (cancelled) return;

      const flPromise: Promise<ResolvedFileListStream | null> = isLocalHomeServer()
        ? (async () => {
            try {
              const qs = new URLSearchParams({
                title: queryTitle,
                type: activeItem.type,
                year: yearStr,
                maxQ: '1080p',
              });
              if (cleanImdb) qs.set('imdb', cleanImdb);
              if (activeItem.type === 'series') {
                qs.set('season', String(selectedSeason));
                qs.set('episode', String(selectedEpisode));
              }
              const res = await fetch(buildFileListApiUrl(`/api/filelist/resolve?${qs.toString()}`));
              if (!res.ok) return null;
              const d = (await res.json()) as ResolvedFileListStream;
              if (d?.ok && d.streamUrl) {
                return {
                  ...d,
                  streamUrl: buildFileListApiUrl(d.streamUrl),
                };
              }
              return null;
            } catch {
              return null;
            }
          })()
        : Promise.resolve(null);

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
          return first;
        }
        if (isForeign) {
          const second = await resolveDirectVodStreamClient({
            kp: activeItem.kpId,
            imdb: cleanImdb,
            title: queryTitle,
            type: activeItem.type,
            year: yearStr,
            season: selectedSeason,
            episode: selectedEpisode,
          }).catch(() => ({ ok: false } as ResolvedDirectVodStream));
          if (second?.ok && (second.hlsUrl || second.dashUrl || second.proxyHlsUrl)) {
            return second;
          }
        }
        return first?.seasons?.length ? first : null;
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
    effectiveScope.mode,
    effectiveScope.season,
    effectiveScope.episode,
  ]);

  // Auto-load Romanian / English / Russian subtitles for active title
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
    const releaseHint = flStream?.selectedFileName || flStream?.selectedTorrent?.releaseTitle || '';
    void autoResolveAndFetchBestRoRuSubtitle({
      imdbId: cleanImdb || undefined,
      title: activeItem.name,
      nameOriginal: activeItem.nameOriginal,
      type: activeItem.type,
      season: selectedSeason,
      episode: selectedEpisode,
      preferredLang: preferredSubLang,
      releaseHint,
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
  ]);

  // Escape exits fullscreen player back to the single shared title screen (NEVER leaves /share/)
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

  const activePlaybackUrl =
    activeSource === 'filelist'
      ? flStream?.streamUrl
      : directStream?.hlsUrl || directStream?.proxyHlsUrl;
  const activeDashUrl = activeSource === 'direct' ? directStream?.dashUrl : undefined;
  const activeAudioLabels =
    activeSource === 'filelist' ? flStream?.audioNames : directStream?.audioNames;
  const hasPlayableStream = Boolean(activePlaybackUrl || activeDashUrl);
  const isForeignItem = activeItem ? !isRussianVodItem(activeItem) : true;

  // Prefer QNAP FileList direct MP4 stream (0 MB Netlify egress!) -> direct CDN HLS (never proxy gigabytes through Netlify!)
  const downloadSourceInfo = useMemo(() => {
    if (flStream?.ok && flStream.streamUrl) {
      return {
        url: appendDownloadQueryFlag(flStream.streamUrl),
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

  const downloadFilenames = useMemo(() => {
    if (!activeItem) {
      return { baseName: 'Film', videoFilename: 'Film.mp4', subtitleFilename: 'Film.ro.srt' };
    }
    return buildDownloadFilenames({
      title: activeItem.name,
      year: activeItem.year || activeItem.releaseInfo,
      type: activeItem.type,
      season: selectedSeason,
      episode: selectedEpisode,
      subLang: preferredSubLang,
      videoExt: 'mp4',
    });
  }, [activeItem, selectedSeason, selectedEpisode, preferredSubLang]);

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

  // Export saved offline video + matching .srt subtitle file to user's device Downloads / iPhone Files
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
          year: activeItem.year || activeItem.releaseInfo,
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
    [activeItem, selectedSeason, selectedEpisode, preferredSubLang]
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
            : activeItem.year || activeItem.releaseInfo,
        poster: activeItem.poster,
        backdrop: activeItem.background,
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
        overview: activeItem.description,
        releaseYear: activeItem.year,
        rating: activeItem.imdbRating,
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
        className="min-h-[100dvh] w-full bg-[#06070A] text-[#F7F7F5] flex items-center justify-center p-6"
      >
        <div className="w-full max-w-md rounded-[28px] bg-[#111319] border border-white/10 p-7 sm:p-8 text-center space-y-4 shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/12 border border-rose-400/25 text-rose-300 mx-auto flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">{headline}</h1>
          <p className="text-sm text-[#98A0B2] leading-relaxed">{detail}</p>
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
        className="min-h-[100dvh] w-full bg-[#06070A] text-[#F7F7F5] flex flex-col items-center justify-center gap-3 p-6"
      >
        <Loader2 className="w-8 h-8 text-[#E2BE74] animate-spin" />
        <p className="text-sm text-[#98A0B2]">Se verifică invitația privată…</p>
      </div>
    );
  }

  // ===== STAGE 1: PRIVATE SCREENING PIN GATE =====
  if (stage === 'pin') {
    const bgImg = preview?.background || preview?.poster;
    return (
      <div
        data-share-guest-root="true"
        data-share-state="pin"
        className="relative min-h-[100dvh] w-full bg-[#06070A] text-[#F7F7F5] flex items-center justify-center p-5 overflow-hidden"
        style={{
          paddingTop: 'max(20px, env(safe-area-inset-top))',
          paddingBottom: 'max(20px, env(safe-area-inset-bottom))',
        }}
      >
        {bgImg && (
          <img
            src={bgImg}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-25 scale-110 blur-2xl"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#06070A]/75 via-[#06070A]/85 to-[#06070A]"
        />

        <div className="relative z-10 w-full max-w-[400px] rounded-[30px] bg-[#111319]/92 border border-white/12 backdrop-blur-2xl p-6 sm:p-8 shadow-[0_32px_100px_rgba(0,0,0,0.88)] space-y-6">
          <div className="flex flex-col items-center text-center space-y-3.5">
            {preview?.poster ? (
              <div className="w-28 h-[168px] rounded-2xl overflow-hidden border border-white/20 shadow-[0_18px_48px_rgba(0,0,0,0.75)] bg-zinc-900">
                <img
                  src={preview.poster}
                  alt={preview.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[#E2BE74]/15 border border-[#E2BE74]/35 text-[#E2BE74] flex items-center justify-center">
                <Film className="w-8 h-8" />
              </div>
            )}

            <div className="space-y-1">
              <h1 className="text-2xl font-bold tracking-tight text-[#F7F7F5]">
                {preview?.name || 'Proiecție privată'}
              </h1>
              <p className="text-xs sm:text-sm text-[#98A0B2] tabular-nums">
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
                className="block text-center text-xs font-medium text-[#98A0B2]"
              >
                Introdu codul PIN primit pentru a viziona
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#E2BE74] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                  className="w-full h-14 pl-11 pr-4 rounded-2xl bg-black/50 border border-white/15 focus:border-[#E2BE74] text-center text-2xl font-bold tracking-[0.35em] text-white placeholder:text-zinc-600 focus:outline-none tabular-nums"
                />
              </div>
            </div>

            {pinError && (
              <div
                role="alert"
                data-guest-pin-error="true"
                className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-xs font-semibold text-center"
              >
                {pinError}
              </div>
            )}

            <button
              type="submit"
              data-guest-pin-submit="true"
              disabled={isVerifyingPin || pinValue.length < 4}
              style={{ touchAction: 'manipulation' }}
              className="w-full min-h-[52px] rounded-2xl bg-[#E2BE74] hover:bg-[#ecd091] active:scale-[0.99] text-black font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-[0_12px_32px_rgba(226,190,116,0.28)] disabled:opacity-45"
            >
              {isVerifyingPin ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Play className="w-5 h-5 fill-current" />
              )}
              <span>Deblochează filmul</span>
            </button>

            {expiresAt > 0 && (
              <p className="text-center text-[11px] text-zinc-500 tabular-nums">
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
    const effectiveCues =
      activeOfflineItem?.savedSubCues && activeOfflineItem.savedSubCues.length > 0 && subCues.length === 0
        ? activeOfflineItem.savedSubCues
        : subCues;
    const effectiveSubLabel =
      activeOfflineItem?.savedSubLabel && !subLabel ? activeOfflineItem.savedSubLabel : subLabel;

    return (
      <div
        data-share-guest-root="true"
        data-share-state="playing"
        className="fixed inset-0 z-50 bg-black flex flex-col overflow-hidden"
        onMouseMove={wakeOsd}
      >
        {/* Minimal Back to Shared Title Card (NEVER exits to platform!) */}
        <div
          style={{
            top: 'max(14px, env(safe-area-inset-top))',
            left: 'max(14px, env(safe-area-inset-left))',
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
            className="min-h-[44px] px-4 rounded-full bg-black/70 hover:bg-black/90 text-white border border-white/20 backdrop-blur-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer shadow-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Înapoi</span>
          </button>
        </div>

        {!activeOfflineItem && isResolvingStream && !hasPlayableStream ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-white">
            <Loader2 className="w-9 h-9 text-[#E2BE74] animate-spin" />
            <p className="text-sm text-zinc-300">Se pregătește stream-ul HD…</p>
          </div>
        ) : activeOfflineItem || hasPlayableStream ? (
          <VodNativeHlsPlayer
            key={`guest_${token}_${activeItem.id}_${activeOfflineItem ? 'offline' : activeSource}_${selectedSeason}_${selectedEpisode}`}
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
            poster={activeItem.poster}
            backdropUrl={activeItem.background || activeItem.poster}
            title={activeItem.name}
            subtitle={
              activeItem.type === 'series'
                ? `Sezonul ${selectedSeason} · Episodul ${selectedEpisode}`
                : activeItem.year || activeItem.releaseInfo
            }
            imdbId={
              activeItem.imdbId || (activeItem.id.startsWith('tt') ? activeItem.id : undefined)
            }
            mediaType={activeItem.type}
            season={selectedSeason}
            episode={selectedEpisode}
            preferredSubLang={preferredSubLang}
            subtitleVttUrl={subVttUrl}
            subtitleLabel={effectiveSubLabel}
            subtitleCues={effectiveCues}
            embeddedSubtitleTracks={
              !activeOfflineItem && activeSource === 'filelist'
                ? (flStream?.subtitleTracks as EmbeddedSubtitleTrack[] | undefined)
                : undefined
            }
            releaseHint={
              flStream?.selectedFileName || flStream?.selectedTorrent?.releaseTitle || ''
            }
            onApplyAutoSubtitle={(payload) => {
              setSubVttUrl(payload.vttBlobUrl);
              setSubLabel(payload.label);
              setSubCues(payload.cues);
              if (payload.langCode) setPreferredSubLang(payload.langCode);
            }}
            onClearSubtitle={() => {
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
              if (
                activeSource === 'filelist' &&
                directStream?.ok &&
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
            <p className="text-lg font-bold">Sursa video nu a răspuns momentan</p>
            <p className="text-sm text-zinc-400 max-w-sm">
              Încearcă să reîncarci stream-ul sau revino la pagina filmului.
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setStreamError(false);
                  setRetryTick((n) => n + 1);
                }}
                className="min-h-[44px] px-5 rounded-full bg-[#E2BE74] text-black font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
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
                className="min-h-[44px] px-5 rounded-full bg-white/15 text-white font-semibold text-sm cursor-pointer"
              >
                Înapoi
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===== STAGE 2B: ISOLATED SCREENING PAGE (ZERO PLATFORM NAVIGATION!) =====
  const savedResume = readGuestResume(token, activeItem.id, selectedSeason, selectedEpisode);
  const bgHero = activeItem.background || activeItem.poster;

  return (
    <div
      data-share-guest-root="true"
      data-share-state="unlocked"
      className="relative min-h-[100dvh] w-full bg-[#06070A] text-[#F7F7F5] overflow-x-hidden"
      style={{
        paddingTop: 'max(24px, env(safe-area-inset-top))',
        paddingBottom: 'max(40px, env(safe-area-inset-bottom))',
      }}
    >
      {/* Cinematic Backdrop */}
      {bgHero && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <img
            src={bgHero}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-28 scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#06070A] via-[#06070A]/82 to-[#06070A]/55" />
        </div>
      )}

      <main className="relative z-10 max-w-4xl mx-auto px-5 sm:px-8 py-5 sm:py-10 space-y-7">
        {/* Optional Isolated Guest Search Bar (ONLY rendered if owner toggled allowSearch ON!) */}
        {allowSearch && (
          <section data-guest-search-bar="true" className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {!isViewingPrimary && primaryItem && (
                <button
                  type="button"
                  data-guest-back-primary-btn="true"
                  onClick={() => selectGuestTitle(primaryItem)}
                  style={{ touchAction: 'manipulation' }}
                  className="min-h-[46px] px-4 rounded-2xl bg-white/10 hover:bg-white/18 text-white border border-white/15 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition"
                >
                  <ArrowLeft className="w-4 h-4 text-[#E2BE74]" />
                  <span className="truncate max-w-[180px]">{primaryItem.name}</span>
                </button>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runGuestSearch(searchQuery);
                }}
                className="flex-1 min-w-[220px] flex items-center gap-2"
              >
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    data-guest-search-input="true"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Caută alt film sau serial…"
                    className="w-full h-12 pl-10 pr-9 rounded-2xl bg-[#111319]/90 border border-white/15 focus:border-[#E2BE74] text-base text-white placeholder:text-zinc-500 focus:outline-none backdrop-blur-xl"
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
                      className="w-8 h-8 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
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
                  className="h-12 px-5 rounded-2xl bg-white/12 hover:bg-white/20 text-white border border-white/15 text-sm font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer disabled:opacity-45"
                >
                  {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>Caută</span>}
                </button>
              </form>
            </div>

            {hasSearchedOnce && (
              <div
                data-guest-search-results="true"
                className="rounded-[24px] bg-[#111319]/95 border border-white/12 backdrop-blur-2xl p-4 space-y-3 shadow-2xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-400 tabular-nums">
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
                    className="text-xs text-zinc-400 hover:text-white cursor-pointer px-2 py-1"
                  >
                    Închide
                  </button>
                </div>

                {!isSearching && searchResults.length === 0 ? (
                  <p className="text-sm text-zinc-400 py-3 text-center">
                    Nu am găsit niciun titlu. Încearcă titlul în engleză (ex. Interstellar, Gladiator).
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[380px] overflow-y-auto pr-0.5">
                    {searchResults.map((resItem) => (
                      <button
                        key={`${resItem.type}_${resItem.id}`}
                        type="button"
                        data-guest-search-card="true"
                        onClick={() => selectGuestTitle(resItem)}
                        style={{ touchAction: 'manipulation' }}
                        className="group text-left rounded-2xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 overflow-hidden transition cursor-pointer flex flex-col"
                      >
                        <div className="relative w-full aspect-[2/3] bg-zinc-900 overflow-hidden">
                          {resItem.poster ? (
                            <img
                              src={resItem.poster}
                              alt={resItem.name}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-zinc-600">
                              <Film className="w-7 h-7" />
                            </div>
                          )}
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/75 text-[10px] font-bold text-white border border-white/10">
                            {resItem.type === 'series' ? 'Serial' : 'Film'}
                          </span>
                          {resItem.imdbRating && (
                            <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-black/75 text-[10px] font-bold text-[#E2BE74] tabular-nums">
                              ★ {resItem.imdbRating}
                            </span>
                          )}
                        </div>
                        <div className="p-2.5 min-w-0">
                          <div className="text-xs sm:text-sm font-semibold text-white truncate">
                            {resItem.name}
                          </div>
                          {resItem.year && (
                            <div className="text-[11px] text-zinc-400 tabular-nums mt-0.5">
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
          </section>
        )}

        {/* Hero Card */}
        <section className="flex flex-col sm:flex-row items-center sm:items-end gap-6 sm:gap-8">
          {activeItem.poster && (
            <div className="w-44 sm:w-52 aspect-[2/3] rounded-[24px] overflow-hidden border border-white/20 shadow-[0_24px_70px_rgba(0,0,0,0.85)] shrink-0 bg-zinc-900">
              <img
                src={activeItem.poster}
                alt={activeItem.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div className="flex-1 min-w-0 text-center sm:text-left space-y-4">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs font-semibold">
              <span className="px-3 py-1 rounded-full bg-[#E2BE74]/16 text-[#E2BE74] border border-[#E2BE74]/30">
                Proiecție privată
              </span>
              {(activeItem.imdbRating || activeItem.ratingKinopoisk) && (
                <span className="px-2.5 py-1 rounded-full bg-white/10 text-[#F7F7F5] border border-white/15 inline-flex items-center gap-1 tabular-nums">
                  <Star className="w-3.5 h-3.5 text-[#E2BE74] fill-current" />
                  <span>{activeItem.imdbRating || activeItem.ratingKinopoisk}</span>
                </span>
              )}
              {expiresAt > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-white/[0.06] text-[#98A0B2] border border-white/10 tabular-nums">
                  {formatShareRemainingLabel(expiresAt)}
                </span>
              )}
            </div>

            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#F7F7F5] leading-[1.08]">
              {activeItem.name}
            </h1>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 text-sm text-[#98A0B2] tabular-nums">
              {(activeItem.year || activeItem.releaseInfo) && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 opacity-70" />
                  <span>{activeItem.year || String(activeItem.releaseInfo).slice(0, 4)}</span>
                </span>
              )}
              {activeItem.runtime && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 opacity-70" />
                  <span>{activeItem.runtime}</span>
                </span>
              )}
              {activeItem.genres && activeItem.genres.length > 0 && (
                <span>{activeItem.genres.slice(0, 3).join(', ')}</span>
              )}
            </div>

            {activeItem.description && (
              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-2xl">
                {activeItem.description}
              </p>
            )}

            {/* Primary Play + Download with Subtitles CTAs */}
            <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-3">
              <button
                type="button"
                data-guest-play-btn="true"
                disabled={isResolvingStream && !hasPlayableStream && !offlineSavedItem}
                onClick={() => startPlayback(selectedSeason, selectedEpisode, false)}
                style={{ touchAction: 'manipulation' }}
                className="min-h-[54px] px-7 rounded-2xl bg-[#E2BE74] hover:bg-[#ecd091] active:scale-[0.98] text-black font-bold text-base inline-flex items-center justify-center gap-2.5 cursor-pointer transition shadow-[0_14px_38px_rgba(226,190,116,0.32)] disabled:opacity-60"
              >
                {isResolvingStream && !hasPlayableStream ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Se pregătește…</span>
                  </>
                ) : (
                  <>
                    <Play className="w-5 h-5 fill-current" />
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
                  className={`min-h-[54px] px-5 rounded-2xl border font-semibold text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.98] ${
                    isDownloadPanelOpen || offlineSavedItem
                      ? 'bg-white text-black border-white shadow-lg'
                      : 'bg-white/10 hover:bg-white/18 text-white border-white/18 backdrop-blur-xl'
                  }`}
                >
                  {downloadProgress ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span className="tabular-nums">Descărcare {downloadProgress.percent}%</span>
                    </>
                  ) : offlineSavedItem ? (
                    <>
                      <Check className="w-4 h-4 stroke-[3] text-emerald-600" />
                      <span>Descărcat (MP4 + Subtitrări)</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      <span>Descarcă (cu subtitrări)</span>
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
                  className="min-h-[54px] px-5 rounded-2xl bg-emerald-500/18 hover:bg-emerald-500/28 text-emerald-200 border border-emerald-400/35 font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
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
                  className="min-h-[54px] px-5 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-semibold text-sm border border-white/15 inline-flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Reîncearcă sursa</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Guest Download Panel: MP4 + Matching .SRT Subtitle + Instant .SRT Export */}
        {allowDownload && isDownloadPanelOpen && (
          <section
            data-guest-download-panel="true"
            className="rounded-[26px] bg-[#111319]/92 border border-white/14 backdrop-blur-2xl p-5 sm:p-6 space-y-4 shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                  <Download className="w-4 h-4 text-[#E2BE74]" />
                  <span>
                    Descarcă {activeItem.type === 'series' ? `S${selectedSeason}:E${selectedEpisode}` : 'filmul'} cu subtitrări
                  </span>
                </h2>
                <p className="text-xs text-[#98A0B2] mt-1">
                  Salvează video (<span className="text-zinc-200">{downloadFilenames.videoFilename}</span>) și subtitrarea (
                  <span className="text-zinc-200">{downloadFilenames.subtitleFilename}</span>) cu același nume — VLC, Infuse și televizoarele încarcă subtitrarea automat.
                </p>
              </div>
              <button
                type="button"
                aria-label="Închide panoul de descărcare"
                onClick={() => setIsDownloadPanelOpen(false)}
                className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Subtitle Language Picker */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold text-zinc-300 inline-flex items-center gap-1.5">
                  <Subtitles className="w-3.5 h-3.5 text-[#E2BE74]" />
                  <span>Limbă subtitrare (.SRT)</span>
                </span>
                <span
                  data-guest-sub-status="true"
                  className="text-xs text-zinc-400 tabular-nums"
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
                      onClick={() => setPreferredSubLang(opt.id)}
                      style={{ touchAction: 'manipulation' }}
                      className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold border transition cursor-pointer ${
                        active
                          ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border-white/12'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Video Quality Selector (only needed when falling back to Cloud HLS) */}
            {!flStream?.ok && directStream?.ok && (
              <div className="space-y-2">
                <span className="text-xs font-semibold text-zinc-300 block">
                  Calitate video descărcare
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {([1080, 720, 480] as const).map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setDownloadQualityHeight(h)}
                      style={{ touchAction: 'manipulation' }}
                      className={`min-h-[40px] px-4 rounded-xl text-xs font-bold border tabular-nums cursor-pointer ${
                        downloadQualityHeight === h
                          ? 'bg-white text-black border-white'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border-white/12'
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
                className="rounded-2xl bg-black/50 border border-[#E2BE74]/35 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <span className="font-semibold text-white truncate">
                    {downloadProgress.stage}
                  </span>
                  <span className="font-bold text-[#E2BE74] tabular-nums shrink-0">
                    {downloadProgress.percent}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/12 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#E2BE74] to-[#f6dfb0] transition-all duration-300"
                    style={{ width: `${Math.max(3, Math.min(100, downloadProgress.percent))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-400 tabular-nums">
                    {downloadProgress.downloadedBytes > 0
                      ? formatBytes(downloadProgress.downloadedBytes)
                      : 'Se inițializează transferul…'}
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelDownload}
                    className="min-h-[36px] px-3 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 text-xs font-semibold cursor-pointer"
                  >
                    Anulează
                  </button>
                </div>
              </div>
            )}

            {downloadError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-xs font-semibold"
              >
                {downloadError}
              </div>
            )}

            {downloadSuccessNote && (
              <div
                data-guest-download-success="true"
                className="px-3.5 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-xs font-semibold"
              >
                {downloadSuccessNote}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {!offlineSavedItem ? (
                <button
                  type="button"
                  data-guest-start-download-btn="true"
                  disabled={Boolean(downloadProgress) || !downloadSourceInfo}
                  onClick={() => void handleStartGuestDownload()}
                  style={{ touchAction: 'manipulation' }}
                  className="min-h-[48px] px-5 rounded-xl bg-[#E2BE74] hover:bg-[#ecd091] text-black font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-50"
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
                    className="min-h-[48px] px-5 rounded-xl bg-[#E2BE74] hover:bg-[#ecd091] text-black font-bold text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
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
                    className="min-h-[48px] px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-400/30 font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer"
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
                  className="min-h-[48px] px-4 rounded-xl bg-white/10 hover:bg-white/18 text-white border border-white/15 font-semibold text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
                >
                  <FileText className="w-4 h-4 text-[#E2BE74]" />
                  <span>Doar subtitrarea (.SRT)</span>
                </button>
              )}
            </div>
          </section>
        )}

        {/* Series Episode Picker (STRICTLY limited to active series & primary scope!) */}
        {activeItem.type === 'series' && availableSeasons.length > 0 && (
          <section className="rounded-[26px] bg-[#111319]/88 border border-white/10 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Layers className="w-4 h-4 text-[#E2BE74]" />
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
                  className={`min-h-[40px] px-4 rounded-full text-xs font-bold border transition cursor-pointer ${
                    selectedSeason === sNum
                      ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                      : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border-white/12'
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
                    className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border tabular-nums cursor-pointer ${
                      episodePageIdx === ch.index
                        ? 'bg-white text-black border-white'
                        : 'bg-white/[0.06] text-zinc-300 border-white/12'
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
                        ? 'bg-[#E2BE74]/15 border-[#E2BE74]/50 text-white'
                        : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-zinc-200'
                    }`}
                  >
                    <span className="w-10 h-10 rounded-xl bg-black/50 border border-white/15 text-xs font-bold text-[#E2BE74] inline-flex items-center justify-center shrink-0 tabular-nums">
                      E{ep.episode}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate">
                        {ep.name || `Episodul ${ep.episode}`}
                      </div>
                      <div className="text-xs text-zinc-400 tabular-nums">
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
