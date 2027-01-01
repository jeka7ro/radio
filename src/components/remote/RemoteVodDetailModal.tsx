import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Film,
  Heart,
  Layers,
  Loader2,
  Play,
  RotateCcw,
  Share2,
  Star,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { ShareVodLinkModal } from '../vod/ShareVodLinkModal';
import { readVerifiedAdminPin } from '../../services/vodShareService';
import {
  formatRemoteTime,
  type RemoteVodState,
} from '../../utils/remoteControlProtocol';
import {
  SERIES_EPISODE_SORT_STORAGE_KEY,
  fetchRussianOriginalMetadata,
  handleVodPosterImgError,
  isRussianTvShowItem,
  isRussianVodItem,
  mergeRussianSeriesEpisodes,
  resolveRussianCardDisplayTitle,
  resolveSafeVodPosterUrl,
  saveSeriesEpisodeSortDesc,
  type CinemetaItem,
} from '../../views/smartTvLampaHelpers';
import {
  buildEpisodePageChunks,
  findEpisodeChunkIndex,
  resolveRemoteAvailableSeasons,
  resolveRemoteSeriesSortDesc,
  resolveSeriesContinueTarget,
} from '../../utils/vodSeekHelpers';
import { resolveTmdbExternalImdbId } from '../tv/SmartTvAdult18Section';
import { fetchIedemItemDetail } from '../../services/iedemVodService';
import { isEpisodeFutureAirDate } from '../../utils/seriesEpisodeAvailability';

export interface RemoteEpisodeProgressEntry {
  currentTime?: number;
  duration?: number;
  updatedAt?: number;
  isWatched?: boolean;
  watched?: boolean;
}

export function resolveEpisodeWatchStatus(
  epMap: Record<string, RemoteEpisodeProgressEntry> | undefined,
  season: number,
  episode: number,
  tvWatched?: boolean,
  tvProgressPct?: number
): {
  isWatched: boolean;
  progressPct: number;
  currentTime: number;
  duration: number;
} {
  const entry =
    epMap?.[`S${season}E${episode}`] ||
    epMap?.[`s${season}e${episode}`] ||
    epMap?.[`${season}:${episode}`] ||
    epMap?.[`${season}x${episode}`];
  const currentTime = Number(entry?.currentTime || 0);
  const duration = Number(entry?.duration || 0);
  const ratioWatched = duration > 60 && currentTime / duration >= 0.9;
  const isWatched = Boolean(
    tvWatched || entry?.isWatched || entry?.watched || ratioWatched
  );
  const computedPct =
    duration > 60 && currentTime > 10
      ? Math.min(99, Math.max(4, Math.round((currentTime / duration) * 100)))
      : 0;
  const progressPct = isWatched
    ? 100
    : Math.max(computedPct, Number(tvProgressPct || 0));
  return { isWatched, progressPct, currentTime, duration };
}

export interface RemoteDetailItem {
  id: string;
  imdbId?: string;
  kpId?: string;
  iedemFid?: number;
  name: string;
  nameOriginal?: string;
  country?: string;
  type: 'movie' | 'series';
  poster?: string;
  backdrop?: string;
  releaseInfo?: string;
  year?: string;
  rating?: string;
  imdbRating?: string;
  runtime?: string;
  description?: string;
  genres?: string[];
  cast?: string[];
  director?: string[];
  networkBadge?: string;
  isAdult18?: boolean;
  eroticPct?: number;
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

interface RemoteDetailEpisode {
  season: number;
  episode: number;
  title?: string;
  thumbnail?: string;
  overview?: string;
  released?: string;
  tvWatched?: boolean;
  tvProgressPct?: number;
}

interface EnrichedVodMeta {
  title?: string;
  description?: string;
  backdrop?: string;
  poster?: string;
  imdbRating?: string;
  ratingKinopoisk?: string;
  runtime?: string;
  releaseInfo?: string;
  genres?: string[];
  cast?: string[];
  director?: string[];
  resolvedImdbId?: string;
  resolvedKpId?: string;
  seasons: Record<number, RemoteDetailEpisode[]>;
}

interface RemoteVodDetailModalProps {
  item: RemoteDetailItem | null;
  activeVod: RemoteVodState | null;
  resumeProgress?: {
    season?: number;
    episode?: number;
    currentTime?: number;
    duration?: number;
    watched?: boolean;
    isNextUp?: boolean;
    totalEpisodesInSeason?: number;
    totalSeasons?: number;
    episodesSortDesc?: boolean;
    episodeProgressMap?: Record<string, RemoteEpisodeProgressEntry>;
  } | null;
  isSaved: boolean;
  targetDeviceName: string;
  onClose: () => void;
  onPlayOnTv: (
    item: RemoteDetailItem,
    opts?: { season?: number; episode?: number; startSec?: number }
  ) => void | Promise<void>;
  onToggleSave?: (item: RemoteDetailItem) => void | Promise<void>;
  onChangeEpisodesSortDesc?: (item: RemoteDetailItem, desc: boolean) => void;
}

const metaMemoryCache = new Map<string, EnrichedVodMeta>();

function readLocalSeriesSortMap(): Record<string, string | boolean> {
  try {
    const raw = window.localStorage.getItem(SERIES_EPISODE_SORT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string | boolean>) : {};
  } catch {
    return {};
  }
}

export const RemoteVodDetailModal: React.FC<RemoteVodDetailModalProps> = ({
  item,
  activeVod,
  resumeProgress,
  isSaved,
  targetDeviceName,
  onClose,
  onPlayOnTv,
  onToggleSave,
  onChangeEpisodesSortDesc,
}) => {
  const [meta, setMeta] = useState<EnrichedVodMeta | null>(null);
  const [isLoadingMeta, setIsLoadingMeta] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [sortDesc, setSortDesc] = useState<boolean>(false);
  const [episodePageIdx, setEpisodePageIdx] = useState<number>(0);
  const [isLaunching, setIsLaunching] = useState<boolean>(false);
  const [isSavingFav, setIsSavingFav] = useState<boolean>(false);
  const [isAboutExpanded, setIsAboutExpanded] = useState<boolean>(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);
  const episodesAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setIsShareModalOpen(false);
  }, [item?.id]);

  // Close cleanly on Escape key (only when Share modal is not open)
  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isShareModalOpen) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose, isShareModalOpen]);

  const isCurrentlyPlayingThis = useMemo(() => {
    if (!item || !activeVod) return false;
    const aId = String(activeVod.imdbId || activeVod.id || '').split(':')[0].toLowerCase();
    const bId = String(item.imdbId || item.id || '').split(':')[0].toLowerCase();
    if (aId && bId && aId === bId) return true;
    return (
      Boolean(activeVod.name) &&
      activeVod.name.trim().toLowerCase() === item.name.trim().toLowerCase()
    );
  }, [item, activeVod]);

  const resolvedSeriesResume = useMemo(() => {
    if (!item || item.type !== 'series' || isCurrentlyPlayingThis) return null;
    const srcSeason = resumeProgress?.season ?? item.season;
    const srcEpisode = resumeProgress?.episode ?? item.episode;
    if (!srcSeason && !srcEpisode && !resumeProgress?.episodeProgressMap && !item.episodeProgressMap) {
      return null;
    }
    const episodesBySeason: Record<number, number> = {};
    if (meta?.seasons) {
      for (const [k, list] of Object.entries(meta.seasons)) {
        const sn = Number(k);
        if (sn > 0 && Array.isArray(list) && list.length > 0) {
          episodesBySeason[sn] = list.length;
        }
      }
    }
    return resolveSeriesContinueTarget({
      season: srcSeason || 1,
      episode: srcEpisode || 1,
      currentTime: resumeProgress?.currentTime ?? item.currentTime ?? 0,
      duration: resumeProgress?.duration ?? item.duration ?? 0,
      episodeProgressMap: resumeProgress?.episodeProgressMap ?? item.episodeProgressMap,
      totalEpisodesInSeason: resumeProgress?.totalEpisodesInSeason ?? item.totalEpisodesInSeason,
      totalSeasons: resumeProgress?.totalSeasons ?? item.totalSeasons,
      episodesBySeason: Object.keys(episodesBySeason).length > 0 ? episodesBySeason : undefined,
      seasonsCount: Object.keys(episodesBySeason).length > 0 ? Object.keys(episodesBySeason).length : undefined,
      isWatched: resumeProgress?.watched ?? item.watched,
    });
  }, [item, isCurrentlyPlayingThis, resumeProgress, meta?.seasons]);

  const effectiveSeason = useMemo(() => {
    if (isCurrentlyPlayingThis && activeVod?.season) return activeVod.season;
    if (resolvedSeriesResume) return resolvedSeriesResume.season;
    if (resumeProgress?.season) return resumeProgress.season;
    if (item?.season) return item.season;
    return 1;
  }, [isCurrentlyPlayingThis, activeVod?.season, resolvedSeriesResume, resumeProgress?.season, item?.season]);

  const effectiveEpisode = useMemo(() => {
    if (isCurrentlyPlayingThis && activeVod?.episode) return activeVod.episode;
    if (resolvedSeriesResume) return resolvedSeriesResume.episode;
    if (resumeProgress?.episode) return resumeProgress.episode;
    if (item?.episode) return item.episode;
    return undefined;
  }, [isCurrentlyPlayingThis, activeVod?.episode, resolvedSeriesResume, resumeProgress?.episode, item?.episode]);

  const effectiveCurrentTime = useMemo(() => {
    if (isCurrentlyPlayingThis && typeof activeVod?.currentTime === 'number' && activeVod.currentTime > 10) {
      return activeVod.currentTime;
    }
    if (resolvedSeriesResume) return resolvedSeriesResume.currentTime;
    if (typeof resumeProgress?.currentTime === 'number' && resumeProgress.currentTime > 10) {
      return resumeProgress.currentTime;
    }
    if (typeof item?.currentTime === 'number' && item.currentTime > 10) {
      return item.currentTime;
    }
    return 0;
  }, [isCurrentlyPlayingThis, activeVod?.currentTime, resolvedSeriesResume, resumeProgress?.currentTime, item?.currentTime]);

  const effectiveDuration = useMemo(() => {
    if (isCurrentlyPlayingThis && activeVod?.duration && activeVod.duration > 60) {
      return activeVod.duration;
    }
    if (resolvedSeriesResume && resolvedSeriesResume.duration > 60) {
      return resolvedSeriesResume.duration;
    }
    if (resumeProgress?.duration && resumeProgress.duration > 60) {
      return resumeProgress.duration;
    }
    if (item?.duration && item.duration > 60) {
      return item.duration;
    }
    return 0;
  }, [isCurrentlyPlayingThis, activeVod?.duration, resolvedSeriesResume, resumeProgress?.duration, item?.duration]);

  const itemIdentityKey = item ? `${item.type}:${item.imdbId || item.id}` : '';
  const lastSortInitKeyRef = useRef<string>('');

  // Load persisted per-series sort order (synced with TV cloud progress + localStorage)
  // whenever opening a series — NEVER reset to false on live ticks!
  useEffect(() => {
    if (!item) {
      lastSortInitKeyRef.current = '';
      return;
    }
    const cloudPref =
      typeof resumeProgress?.episodesSortDesc === 'boolean'
        ? resumeProgress.episodesSortDesc
        : typeof item.episodesSortDesc === 'boolean'
          ? item.episodesSortDesc
          : undefined;
    const keys = [
      item.id,
      item.imdbId,
      item.kpId ? `kp_${item.kpId}` : undefined,
      meta?.resolvedImdbId,
    ];
    if (lastSortInitKeyRef.current !== itemIdentityKey) {
      lastSortInitKeyRef.current = itemIdentityKey;
      setSortDesc(
        resolveRemoteSeriesSortDesc({
          keys,
          cloudSortDesc: cloudPref,
          localSortMap: readLocalSeriesSortMap(),
        })
      );
    }
  }, [itemIdentityKey, item, resumeProgress?.episodesSortDesc, meta?.resolvedImdbId]);

  useEffect(() => {
    if (!item) {
      setMeta(null);
      return;
    }
    setSelectedSeason(effectiveSeason || 1);
    setIsLaunching(false);
    setIsAboutExpanded(false);

    const cacheKey = `${item.type}:${item.imdbId || item.id}:${item.name}`;
    const cached = metaMemoryCache.get(cacheKey);
    if (cached) {
      setMeta(cached);
      setIsLoadingMeta(false);
      return;
    }

    let cancelled = false;
    setIsLoadingMeta(true);
    setMeta(null);

    const loadDetails = async () => {
      try {
        let imdbId =
          (item.imdbId && item.imdbId.startsWith('tt') ? item.imdbId : '') ||
          (item.id && item.id.startsWith('tt') ? item.id.split(':')[0] : '');

        // Resolve TMDB items (e.g., Cinema 18+) to canonical IMDb ID when needed
        if (!imdbId) {
          const tmdbMatch = String(item.id || '').match(/^tmdb_(movie|tv)_(\d+)$/);
          if (tmdbMatch) {
            const resolved = await resolveTmdbExternalImdbId(item.type, tmdbMatch[2]).catch(() => null);
            if (resolved && resolved.startsWith('tt')) {
              imdbId = resolved;
            }
          }
        }

        const isRuVod =
          isRussianVodItem(item as unknown as Partial<CinemetaItem>) ||
          isRussianTvShowItem(item as unknown as Partial<CinemetaItem>);

        const result: EnrichedVodMeta = {
          title: resolveRussianCardDisplayTitle(item as unknown as Partial<CinemetaItem>) || item.name,
          description: isRuVod && item.description && !/[а-яёА-ЯЁ]/.test(item.description)
            ? undefined
            : item.description,
          backdrop: item.backdrop,
          poster: resolveSafeVodPosterUrl(item as unknown as Partial<CinemetaItem>) || item.poster,
          imdbRating: item.imdbRating || item.rating,
          runtime: item.runtime,
          releaseInfo: item.releaseInfo || item.year,
          genres: item.genres,
          cast: item.cast,
          director: item.director,
          resolvedImdbId: imdbId || undefined,
          resolvedKpId: item.kpId,
          seasons: {},
        };

        // 1. Kinopoisk + TMDB ru-RU / iEdem enrichment for Russian films/series/shows (EVEN when imdbId already exists!)
        if (item.iedemFid && item.iedemFid > 0) {
          const iedemRes = await fetchIedemItemDetail(item.iedemFid).catch(() => null);
          if (iedemRes) {
            if (!result.description && iedemRes.description) {
              result.description = iedemRes.description;
            }
            if (!result.releaseInfo && iedemRes.year) {
              result.releaseInfo = String(iedemRes.year);
            }
            if (!result.runtime && iedemRes.duration && iedemRes.duration > 60) {
              result.runtime = `${Math.round(iedemRes.duration / 60)} min`;
            }
          }
        }

        let ruOriginalEpisodes: RemoteDetailEpisode[] = [];
        if (isRuVod || (!imdbId && item.kpId && /^\d+$/.test(String(item.kpId)))) {
          const ruMeta = await fetchRussianOriginalMetadata({
            kpId: item.kpId || (String(item.id || '').startsWith('kp_') ? String(item.id).replace(/^kp_/, '') : undefined),
            imdbId: imdbId || undefined,
            type: item.type,
            seasonHint: effectiveSeason || 1,
          }).catch(() => null);

          if (ruMeta) {
            if (ruMeta.kpId) result.resolvedKpId = ruMeta.kpId;
            if (ruMeta.imdbId && ruMeta.imdbId.startsWith('tt')) {
              imdbId = ruMeta.imdbId;
              result.resolvedImdbId = imdbId;
            }
            if (isRuVod && ruMeta.title) {
              result.title = ruMeta.title;
            }
            if (isRuVod ? ruMeta.description : !result.description && ruMeta.description) {
              result.description = ruMeta.description;
            }
            if (isRuVod && ruMeta.poster) {
              result.poster = ruMeta.poster;
            }
            if (isRuVod ? ruMeta.background : !result.backdrop && ruMeta.background) {
              result.backdrop = ruMeta.background;
            }
            if (ruMeta.ratingKinopoisk) {
              result.ratingKinopoisk = ruMeta.ratingKinopoisk;
            }
            if (!result.imdbRating && (ruMeta.ratingKinopoisk || ruMeta.imdbRating)) {
              result.imdbRating = ruMeta.ratingKinopoisk || ruMeta.imdbRating;
            }
            if (!result.runtime && ruMeta.runtime) {
              result.runtime = ruMeta.runtime;
            }
            if (!result.releaseInfo && ruMeta.releaseInfo) {
              result.releaseInfo = ruMeta.releaseInfo;
            }
            if (isRuVod && ruMeta.genres && ruMeta.genres.length > 0) {
              result.genres = ruMeta.genres.slice(0, 4);
            } else if ((!result.genres || result.genres.length === 0) && ruMeta.genres?.length) {
              result.genres = ruMeta.genres.slice(0, 4);
            }
            if (item.type === 'series' && Array.isArray(ruMeta.episodes) && ruMeta.episodes.length > 0) {
              const nowMs = Date.now();
              ruOriginalEpisodes = ruMeta.episodes
                .filter((ep) => !(ep.released && isEpisodeFutureAirDate(ep.released, nowMs)))
                .map((ep) => ({
                  season: ep.season,
                  episode: ep.episode,
                  title: ep.title || ep.name || undefined,
                  overview: ep.overview ? ep.overview.slice(0, 200) : undefined,
                  thumbnail: ep.thumbnail,
                  released: ep.released,
                }));
            }
          }
        }

        // 2. Fallback title lookup on Cinemeta when IMDb ID is still unknown (e.g. Kinozal/FileList titles)
        if (!imdbId && !isRuVod && item.name && item.name.trim().length >= 2) {
          const cmSearch = await fetch(
            `https://v3-cinemeta.strem.io/catalog/${item.type}/top/search=${encodeURIComponent(item.name.trim())}.json`
          )
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null);
          const firstMatch = Array.isArray(cmSearch?.metas) ? cmSearch.metas[0] : null;
          if (firstMatch && String(firstMatch.imdb_id || firstMatch.id || '').startsWith('tt')) {
            const normTarget = item.name.toLowerCase().replace(/[^a-zа-яё0-9]/gi, '');
            const normCand = String(firstMatch.name || '').toLowerCase().replace(/[^a-zа-яё0-9]/gi, '');
            if (normCand && (normCand === normTarget || normCand.includes(normTarget) || normTarget.includes(normCand))) {
              imdbId = String(firstMatch.imdb_id || firstMatch.id).split(':')[0];
              result.resolvedImdbId = imdbId;
            }
          }
        }

        // 3. Canonical Cinemeta meta (episodes, cast, director; for Russian items NEVER overwrite Russian poster/backdrop/description/genres/episode text!)
        const cmEpisodesFlat: RemoteDetailEpisode[] = [];
        if (imdbId) {
          const cmMeta = await fetch(
            `https://v3-cinemeta.strem.io/meta/${item.type}/${encodeURIComponent(imdbId)}.json`
          )
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null);

          const m = cmMeta?.meta;
          if (m) {
            if (!result.description && !isRuVod && m.description) {
              result.description = String(m.description);
            } else if (!result.description && m.description) {
              result.description = String(m.description);
            }
            if (!result.backdrop && (m.background || m.poster)) {
              result.backdrop = m.background || m.poster;
            }
            if (!result.poster && m.poster) result.poster = m.poster;
            if (!isRuVod && m.imdbRating) {
              result.imdbRating = String(m.imdbRating);
            } else if (!result.imdbRating && m.imdbRating) {
              result.imdbRating = String(m.imdbRating);
            }
            if (!result.runtime && m.runtime) result.runtime = String(m.runtime);
            if (!result.releaseInfo && (m.releaseInfo || m.year)) {
              result.releaseInfo = String(m.releaseInfo || m.year);
            }
            if ((!result.genres || result.genres.length === 0) && Array.isArray(m.genres)) {
              result.genres = m.genres.slice(0, 5);
            }
            if (Array.isArray(m.cast) && m.cast.length > 0) {
              result.cast = m.cast.slice(0, 6);
            }
            if (Array.isArray(m.director) && m.director.length > 0) {
              result.director = m.director.slice(0, 3);
            }

            if (item.type === 'series' && Array.isArray(m.videos)) {
              const nowMs = Date.now();
              for (const v of m.videos) {
                const s = Number(v.season || 0);
                const e = Number(v.episode || 0);
                if (s <= 0 || e <= 0) continue;
                const relStr = v.released ? String(v.released).slice(0, 10) : undefined;
                if (relStr && isEpisodeFutureAirDate(relStr, nowMs)) continue;
                cmEpisodesFlat.push({
                  season: s,
                  episode: e,
                  title: v.name || v.title || undefined,
                  thumbnail:
                    v.thumbnail ||
                    `https://episodes.metahub.space/${imdbId}/${s}/${e}/w780.jpg`,
                  overview: (v.overview || v.description || '').trim().slice(0, 180) || undefined,
                  released: relStr,
                });
              }
            }
          }
        }

        if (item.type === 'series' && (cmEpisodesFlat.length > 0 || ruOriginalEpisodes.length > 0)) {
          const mergedEpisodes =
            ruOriginalEpisodes.length > 0
              ? mergeRussianSeriesEpisodes({
                  existingEpisodes: cmEpisodesFlat,
                  russianEpisodes: ruOriginalEpisodes,
                  preferRussianText: isRuVod,
                })
              : cmEpisodesFlat;
          const seasons: Record<number, RemoteDetailEpisode[]> = {};
          for (const ep of mergedEpisodes) {
            if (!seasons[ep.season]) seasons[ep.season] = [];
            seasons[ep.season].push({
              ...ep,
              overview: ep.overview ? ep.overview.slice(0, 200) : undefined,
            });
          }
          for (const sKey of Object.keys(seasons)) {
            seasons[Number(sKey)].sort((a, b) => a.episode - b.episode);
          }
          result.seasons = seasons;
        }

        // 4. For curated VK/Russian TV shows (e.g. Кстати 126+ episodes, Звёзды, Большое шоу, Шоу Воли, Натальная карта),
        // Kinopoisk/Cinemeta lag way behind (e.g. KP stops at 85). Fetch authoritative VK episode list from /api/vod-stream!
        if (
          item.type === 'series' &&
          isRussianTvShowItem(item as unknown as Partial<CinemetaItem>)
        ) {
          const qs = new URLSearchParams({
            type: 'series',
            season: '1',
            episode: '1',
          });
          const kpForVod = result.resolvedKpId || item.kpId;
          if (kpForVod) qs.set('kp', String(kpForVod));
          if (imdbId) qs.set('imdb', imdbId);
          if (result.title || item.name) qs.set('title', result.title || item.name);
          const vodData = await fetch(`/api/vod-stream?${qs.toString()}`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null);
          if (Array.isArray(vodData?.seasons) && vodData.seasons.length > 0) {
            const vkSeasons: Record<number, RemoteDetailEpisode[]> = {};
            for (const sObj of vodData.seasons) {
              const sNum = Number(sObj?.season) || 1;
              const rawEps = Array.isArray(sObj?.episodes) ? sObj.episodes : [];
              if (sNum <= 0 || rawEps.length === 0) continue;
              const existingByEp = new Map(
                (result.seasons[sNum] || []).map((e) => [e.episode, e])
              );
              vkSeasons[sNum] = rawEps
                .map((ep: { episode?: number; title?: string; thumbnail?: string }) => {
                  const epNum = Number(ep?.episode || 0);
                  if (epNum <= 0) return null;
                  const prev = existingByEp.get(epNum);
                  return {
                    season: sNum,
                    episode: epNum,
                    title: String(ep?.title || '').trim() || prev?.title,
                    thumbnail: ep?.thumbnail || prev?.thumbnail,
                    overview: prev?.overview,
                    released: prev?.released,
                  } as RemoteDetailEpisode;
                })
                .filter((e: RemoteDetailEpisode | null): e is RemoteDetailEpisode => Boolean(e))
                .sort((a: RemoteDetailEpisode, b: RemoteDetailEpisode) => a.episode - b.episode);
            }
            const vkTotal = Object.values(vkSeasons).reduce((sum, arr) => sum + arr.length, 0);
            const curTotal = Object.values(result.seasons).reduce((sum, arr) => sum + arr.length, 0);
            if (vkTotal > 0 && vkTotal >= curTotal) {
              result.seasons = vkSeasons;
            }
          }
        }

        if (cancelled) return;
        metaMemoryCache.set(cacheKey, result);
        setMeta(result);

        const seasonNums = Object.keys(result.seasons)
          .map(Number)
          .filter((n) => n > 0)
          .sort((a, b) => a - b);
        if (seasonNums.length > 0 && !seasonNums.includes(effectiveSeason || 1)) {
          setSelectedSeason(seasonNums[0]);
        }
      } finally {
        if (!cancelled) setIsLoadingMeta(false);
      }
    };

    void loadDetails();
    return () => {
      cancelled = true;
    };
  }, [item, effectiveSeason]);

  const availableSeasons = useMemo(
    () =>
      resolveRemoteAvailableSeasons({
        metaSeasons: meta?.seasons,
        tvAvailableSeasons: activeVod?.availableSeasons,
        tvCurrentSeason: activeVod?.season,
        tvEpisodesInCurrentSeasonCount: activeVod?.episodesInSeason?.length || 0,
        isCurrentlyPlayingThis,
        isLoadingMeta,
      }),
    [
      meta?.seasons,
      activeVod?.availableSeasons,
      activeVod?.season,
      activeVod?.episodesInSeason?.length,
      isCurrentlyPlayingThis,
      isLoadingMeta,
    ]
  );

  // Keep selectedSeason valid when phantom seasons are stripped
  useEffect(() => {
    if (availableSeasons.length > 0 && !availableSeasons.includes(selectedSeason)) {
      setSelectedSeason(availableSeasons[0]);
    }
  }, [availableSeasons, selectedSeason]);

  const displayedEpisodes = useMemo(() => {
    if (!item || item.type !== 'series') return [];
    const cmEps = meta?.seasons?.[selectedSeason] || [];
    const rawTvEps =
      isCurrentlyPlayingThis &&
      activeVod &&
      selectedSeason === (activeVod.season || 1) &&
      Array.isArray(activeVod.episodesInSeason)
        ? activeVod.episodesInSeason
        : [];
    const isKstatiSelf =
      item.id === 'tt27998787' ||
      item.imdbId === 'tt27998787' ||
      String(item.kpId || '') === '5318639' ||
      /кстати/i.test(String(item.name || ''));
    const tvEpsLooksPoisoned =
      rawTvEps.length > 0 &&
      ((!isKstatiSelf &&
        rawTvEps.some((ep) => /кстати\s*#\d+/i.test(String(ep.title || '')))) ||
        (cmEps.length > 0 &&
          !isRussianTvShowItem(item) &&
          rawTvEps.length > Math.max(25, cmEps.length * 4)));
    const tvEps = tvEpsLooksPoisoned ? [] : rawTvEps;

    const cmByEp = new Map(cmEps.map((e) => [e.episode, e]));
    const fallbackBackdrop = meta?.backdrop || item.backdrop || item.poster || '';

    const isRuDisplay =
      isRussianVodItem(item as unknown as Partial<CinemetaItem>) ||
      isRussianTvShowItem(item as unknown as Partial<CinemetaItem>);

    const merged: RemoteDetailEpisode[] =
      tvEps.length > 0
        ? tvEps.map((ep) => {
            const cm = cmByEp.get(ep.episode);
            const preferCmTitle =
              isRuDisplay &&
              Boolean(cm?.title && /[а-яёА-ЯЁ]/.test(cm.title)) &&
              !(ep.title && /[а-яёА-ЯЁ]/.test(ep.title));
            const preferCmOverview =
              isRuDisplay &&
              Boolean(cm?.overview && /[а-яёА-ЯЁ]/.test(cm.overview)) &&
              !(ep.overview && /[а-яёА-ЯЁ]/.test(ep.overview));
            return {
              season: selectedSeason,
              episode: ep.episode,
              title: preferCmTitle ? cm?.title : ep.title || cm?.title,
              thumbnail: ep.thumbnail || cm?.thumbnail || fallbackBackdrop || undefined,
              overview: preferCmOverview ? cm?.overview : ep.overview || cm?.overview,
              released: ep.released || cm?.released,
              tvWatched: ep.watched,
              tvProgressPct: ep.progressPct,
            };
          })
        : cmEps.map((ep) => ({
            ...ep,
            thumbnail: ep.thumbnail || fallbackBackdrop || undefined,
          }));

    return sortDesc
      ? [...merged].sort((a, b) => b.episode - a.episode)
      : [...merged].sort((a, b) => a.episode - b.episode);
  }, [item, meta, selectedSeason, isCurrentlyPlayingThis, activeVod, sortDesc]);

  const episodeChunks = useMemo(
    () => buildEpisodePageChunks(displayedEpisodes, 24, 30),
    [displayedEpisodes]
  );

  useEffect(() => {
    setEpisodePageIdx(findEpisodeChunkIndex(episodeChunks, effectiveEpisode));
  }, [itemIdentityKey, selectedSeason, sortDesc, displayedEpisodes.length]);

  const safeEpisodePageIdx =
    episodePageIdx >= 0 && episodePageIdx < episodeChunks.length ? episodePageIdx : 0;
  const visibleEpisodes = episodeChunks[safeEpisodePageIdx]?.episodes || displayedEpisodes;

  const effectiveEpisodeProgressMap = useMemo(() => {
    const merged: Record<string, RemoteEpisodeProgressEntry> = {
      ...(item?.episodeProgressMap || {}),
      ...(resumeProgress?.episodeProgressMap || {}),
    };
    return merged;
  }, [item?.episodeProgressMap, resumeProgress?.episodeProgressMap]);

  const seasonWatchedCount = useMemo(() => {
    if (!displayedEpisodes.length) return 0;
    let count = 0;
    for (const ep of displayedEpisodes) {
      const st = resolveEpisodeWatchStatus(
        effectiveEpisodeProgressMap,
        selectedSeason,
        ep.episode,
        ep.tvWatched,
        ep.tvProgressPct
      );
      if (st.isWatched) count++;
    }
    return count;
  }, [displayedEpisodes, effectiveEpisodeProgressMap, selectedSeason]);

  if (!item) return null;

  const isRuVodCard =
    isRussianVodItem(item as unknown as Partial<CinemetaItem>) ||
    isRussianTvShowItem(item as unknown as Partial<CinemetaItem>);
  const displayTitle =
    meta?.title ||
    resolveRussianCardDisplayTitle(item as unknown as Partial<CinemetaItem>) ||
    item.name;
  const posterUrl =
    resolveSafeVodPosterUrl({
      ...(item as unknown as Partial<CinemetaItem>),
      kpId: meta?.resolvedKpId || item.kpId,
      poster: meta?.poster || item.poster,
    }) ||
    meta?.poster ||
    item.poster;
  const backdropUrl = meta?.backdrop || item.backdrop || posterUrl;
  const ratingText =
    (isRuVodCard ? meta?.ratingKinopoisk : undefined) ||
    meta?.imdbRating ||
    item.imdbRating ||
    item.rating;
  const ratingSourceLabel = isRuVodCard && meta?.ratingKinopoisk ? 'KP' : 'IMDb';
  const yearText = meta?.releaseInfo || item.releaseInfo || item.year;
  const runtimeText = meta?.runtime || item.runtime;
  const genresList = (meta?.genres && meta.genres.length > 0 ? meta.genres : item.genres) || [];
  const descriptionText = meta?.description || item.description;
  const castList = meta?.cast || item.cast || [];
  const directorList = meta?.director || item.director || [];

  const {
    season: _dropSeason,
    episode: _dropEp,
    currentTime: _dropCur,
    duration: _dropDur,
    updatedAt: _dropUpd,
    watched: _dropWatched,
    isNextUp: _dropNextUp,
    totalEpisodesInSeason: _dropTotEp,
    totalSeasons: _dropTotS,
    episodeProgressMap: _dropEpMap,
    ...cleanBaseItem
  } = item;
  const enrichedLaunchItem: RemoteDetailItem = {
    ...cleanBaseItem,
    name: displayTitle,
    imdbId: meta?.resolvedImdbId || item.imdbId,
    kpId: meta?.resolvedKpId || item.kpId,
    poster: posterUrl || item.poster,
    backdrop: backdropUrl || item.backdrop,
    description: descriptionText,
    imdbRating: ratingText,
    rating: ratingText,
    releaseInfo: yearText,
    genres: genresList,
  };

  const progressPct =
    effectiveCurrentTime > 10 && effectiveDuration > 60
      ? Math.min(100, Math.max(4, Math.round((effectiveCurrentTime / effectiveDuration) * 100)))
      : 0;

  const hasResume = effectiveCurrentTime > 15 && progressPct < 92;

  const primaryCtaLabel = isCurrentlyPlayingThis
    ? item.type === 'series' && effectiveSeason && effectiveEpisode
      ? `Rulează acum · S${effectiveSeason}:E${effectiveEpisode}`
      : 'Rulează acum pe TV'
    : hasResume
      ? item.type === 'series' && effectiveSeason && effectiveEpisode
        ? `Continuă S${effectiveSeason}:E${effectiveEpisode} · ${formatRemoteTime(effectiveCurrentTime)}`
        : `Continuă de la ${formatRemoteTime(effectiveCurrentTime)}`
      : item.type === 'series' && effectiveSeason && effectiveEpisode && (resolvedSeriesResume?.isNextUp || resumeProgress?.isNextUp || item.isNextUp)
        ? `Redă S${effectiveSeason}:E${effectiveEpisode} pe ${targetDeviceName}`
        : `Redă pe ${targetDeviceName}`;

  const triggerPlay = async (opts?: { season?: number; episode?: number; startSec?: number }) => {
    if (isLaunching) return;
    setIsLaunching(true);
    try {
      await onPlayOnTv(enrichedLaunchItem, opts);
      onClose();
    } finally {
      setIsLaunching(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Detalii ${item.name}`}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full sm:max-w-2xl max-h-[92dvh] rounded-t-[28px] sm:rounded-[28px] bg-[#121318] border border-white/[0.12] shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {/* Pinned Top-Right Close Button (stays always accessible even when scrolling long episode lists) */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Închide detalii"
          style={{ touchAction: 'manipulation' }}
          className="absolute top-3.5 right-3.5 z-30 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-black/75 hover:bg-black/90 text-white border border-white/20 backdrop-blur-md shadow-lg flex items-center justify-center cursor-pointer transition active:scale-95"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Scrollable Content */}
        <div className="overflow-y-auto overflow-x-hidden flex-1">
          {/* Hero Backdrop Header */}
          <div className="relative min-h-[220px] sm:min-h-[250px] bg-[#0B0C10] overflow-hidden flex items-end p-4 sm:p-6">
            {backdropUrl && (
              <img
                src={backdropUrl}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-45 scale-105"
              />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#121318] via-[#121318]/70 to-black/35"
            />

            {/* Poster + Title Hero Cluster (always dark cinema scrim so text stays high-contrast in both Dark & Light modes) */}
            <div className="relative z-10 flex items-end gap-4 w-full pt-8 min-w-0">
              {posterUrl ? (
                <img
                  src={posterUrl}
                  alt={displayTitle}
                  referrerPolicy="no-referrer"
                  onError={(e) =>
                    handleVodPosterImgError(e, {
                      ...(item as unknown as Partial<CinemetaItem>),
                      kpId: meta?.resolvedKpId || item.kpId,
                      poster: item.poster,
                      background: backdropUrl,
                    })
                  }
                  className="w-[96px] h-[144px] sm:w-[116px] sm:h-[174px] rounded-2xl object-cover shrink-0 border border-white/20 shadow-2xl bg-zinc-900"
                />
              ) : (
                <div className="w-[96px] h-[144px] sm:w-[116px] sm:h-[174px] rounded-2xl bg-[#1A1C24] border border-white/15 shrink-0 flex items-center justify-center text-[#E2BE74]">
                  <Film className="w-8 h-8" />
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-2 pb-0.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    style={{ backgroundColor: 'rgba(226,190,116,0.18)', color: '#E2BE74' }}
                    className="px-2.5 py-0.5 rounded-full text-xs font-semibold border border-[#E2BE74]/30"
                  >
                    {item.type === 'series' ? 'Serial' : 'Film'}
                  </span>
                  {ratingText && (
                    <span
                      style={{ backgroundColor: 'rgba(0,0,0,0.65)', color: '#E2BE74' }}
                      className="px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums inline-flex items-center gap-1 border border-white/15"
                    >
                      <Star className="w-3 h-3 fill-current" />
                      <span>{ratingSourceLabel} {ratingText}</span>
                    </span>
                  )}
                  {item.networkBadge && (
                    <span
                      style={{ backgroundColor: 'rgba(255,255,255,0.12)', color: '#ffffff' }}
                      className="px-2.5 py-0.5 rounded-full text-xs font-medium"
                    >
                      {item.networkBadge}
                    </span>
                  )}
                  {typeof item.eroticPct === 'number' && (
                    <span
                      style={{ backgroundColor: 'rgba(225,29,72,0.85)', color: '#ffffff' }}
                      className="px-2 py-0.5 rounded-full text-xs font-bold tabular-nums"
                    >
                      18+ · {item.eroticPct}%
                    </span>
                  )}
                </div>

                <h2
                  style={{ color: '#ffffff' }}
                  className="text-xl sm:text-2xl font-bold leading-tight line-clamp-2 drop-shadow"
                >
                  {displayTitle}
                </h2>

                <div
                  style={{ color: 'rgba(255,255,255,0.78)' }}
                  className="flex items-center gap-2.5 text-xs sm:text-sm flex-wrap tabular-nums"
                >
                  {yearText && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 opacity-75" />
                      <span>{yearText}</span>
                    </span>
                  )}
                  {runtimeText && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 opacity-75" />
                      <span>{runtimeText}</span>
                    </span>
                  )}
                  {availableSeasons.length > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5 opacity-75" />
                      <span>
                        {availableSeasons.length === 1
                          ? '1 sezon'
                          : `${availableSeasons.length} sezoane`}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Body Content */}
          <div className="p-4 sm:p-6 space-y-5">
            {/* Resume Progress Strip if available */}
            {progressPct > 0 && (
              <div className="space-y-1.5 rounded-2xl bg-white/[0.05] border border-white/[0.08] p-3">
                <div className="flex items-center justify-between text-xs font-medium text-white/75 tabular-nums">
                  <span>
                    {item.type === 'series' && effectiveSeason && effectiveEpisode
                      ? `Progres · Sezonul ${effectiveSeason}, Episodul ${effectiveEpisode}`
                      : 'Progres vizionare'}
                  </span>
                  <span>
                    {formatRemoteTime(effectiveCurrentTime)}
                    {effectiveDuration > 0 ? ` / ${formatRemoteTime(effectiveDuration)}` : ''}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#E2BE74]"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}

            {/* Primary CTA Buttons — Play on TV ONLY when user explicitly taps here */}
            <div className="flex flex-wrap items-center gap-2.5">
              {isCurrentlyPlayingThis ? (
                <>
                  <button
                    type="button"
                    disabled={isLaunching}
                    onClick={() =>
                      void triggerPlay({
                        season: effectiveSeason,
                        episode: effectiveEpisode,
                        startSec: 0,
                      })
                    }
                    style={{ touchAction: 'manipulation' }}
                    className="flex-1 min-w-[180px] min-h-[48px] px-4 rounded-2xl bg-[#E2BE74] hover:bg-[#ecd091] active:scale-[0.98] text-black font-bold text-sm inline-flex items-center justify-center gap-2 transition cursor-pointer shadow-lg"
                  >
                    {isLaunching ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RotateCcw className="w-4 h-4" />
                    )}
                    <span>Redă de la început</span>
                  </button>
                  <div className="min-h-[48px] px-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5">
                    <Tv className="w-4 h-4 shrink-0" />
                    <span className="truncate">{primaryCtaLabel}</span>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isLaunching}
                  onClick={() =>
                    void triggerPlay({
                      season: item.type === 'series' ? effectiveSeason : undefined,
                      episode: item.type === 'series' ? effectiveEpisode || 1 : undefined,
                      startSec: hasResume ? effectiveCurrentTime : 0,
                    })
                  }
                  style={{ touchAction: 'manipulation' }}
                  className="flex-1 min-w-[200px] min-h-[50px] px-5 rounded-2xl bg-[#E2BE74] hover:bg-[#ecd091] active:scale-[0.98] text-black font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 transition cursor-pointer shadow-[0_10px_28px_rgba(226,190,116,0.3)]"
                >
                  {isLaunching ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Play className="w-5 h-5 fill-current" />
                  )}
                  <span className="truncate">{primaryCtaLabel}</span>
                </button>
              )}

              {onToggleSave && (
                <button
                  type="button"
                  disabled={isSavingFav}
                  onClick={async () => {
                    if (isSavingFav) return;
                    setIsSavingFav(true);
                    try {
                      await onToggleSave(enrichedLaunchItem);
                    } finally {
                      setIsSavingFav(false);
                    }
                  }}
                  style={{ touchAction: 'manipulation' }}
                  className={`min-h-[48px] px-4 rounded-2xl border text-sm font-semibold inline-flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer ${
                    isSaved
                      ? 'bg-[#E2BE74]/18 border-[#E2BE74]/40 text-[#E2BE74]'
                      : 'bg-white/[0.07] hover:bg-white/[0.14] border-white/[0.1] text-white'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
                  <span>{isSaved ? 'Salvat' : 'Favorite'}</span>
                </button>
              )}

              {!item.isAdult18 &&
                !String(item.id || '').startsWith('klub_') &&
                !String(item.id || '').startsWith('yt_') &&
                Boolean(readVerifiedAdminPin()) && (
                  <button
                    type="button"
                    data-remote-share-link-btn="true"
                    onClick={() => setIsShareModalOpen(true)}
                    style={{ touchAction: 'manipulation' }}
                    className="min-h-[48px] px-4 rounded-2xl border bg-white/[0.07] hover:bg-white/[0.14] border-white/[0.1] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4 text-[#E2BE74]" />
                    <span>Trimite cu PIN</span>
                  </button>
                )}
            </div>

            {/* Collapsible About / Synopsis / Cast Accordion (Collapsed by default so Episodes stay immediately visible) */}
            <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] overflow-hidden">
              <button
                type="button"
                aria-expanded={isAboutExpanded}
                onClick={() => setIsAboutExpanded((v) => !v)}
                style={{ touchAction: 'manipulation' }}
                className="w-full min-h-[48px] px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-white/[0.05] transition cursor-pointer"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold uppercase tracking-wider text-white/60">
                      Despre titlu{castList.length > 0 ? ' & Distribuție' : ''}
                    </span>
                    {!isAboutExpanded && genresList.length > 0 && (
                      <span className="text-xs text-[#E2BE74]/85 truncate">
                        · {genresList.slice(0, 3).join(' · ')}
                      </span>
                    )}
                  </div>
                  {!isAboutExpanded && (
                    <p className="text-xs sm:text-[13px] text-white/55 line-clamp-1">
                      {isLoadingMeta && !descriptionText
                        ? 'Se încarcă detalii...'
                        : descriptionText ||
                          (castList.length > 0
                            ? castList.join(', ')
                            : 'Apasă pentru descriere și distribuție')}
                    </p>
                  )}
                </div>
                <span className="w-8 h-8 rounded-full bg-white/[0.07] flex items-center justify-center text-white/75 shrink-0">
                  <ChevronDown
                    className={`w-4 h-4 transition-transform duration-200 ${
                      isAboutExpanded ? 'rotate-180 text-[#E2BE74]' : ''
                    }`}
                  />
                </span>
              </button>

              {isAboutExpanded && (
                <div className="px-4 pb-4 pt-1 space-y-3.5 border-t border-white/[0.07]">
                  {genresList.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-1">
                      {genresList.map((g) => (
                        <span
                          key={g}
                          className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-white/[0.07] text-white/80 border border-white/[0.08]"
                        >
                          {g}
                        </span>
                      ))}
                    </div>
                  )}

                  {isLoadingMeta && !descriptionText ? (
                    <div className="space-y-2 animate-pulse">
                      <div className="h-3.5 rounded bg-white/10 w-full" />
                      <div className="h-3.5 rounded bg-white/10 w-11/12" />
                      <div className="h-3.5 rounded bg-white/10 w-3/4" />
                    </div>
                  ) : descriptionText ? (
                    <p className="text-sm sm:text-[15px] leading-relaxed text-white/85">
                      {descriptionText}
                    </p>
                  ) : (
                    <p className="text-sm text-white/50">
                      Nu există descriere suplimentară pentru acest titlu.
                    </p>
                  )}

                  {(castList.length > 0 || directorList.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-white/[0.04] border border-white/[0.07] p-3">
                      {castList.length > 0 && (
                        <div className="space-y-1 min-w-0">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-white/45 inline-flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-[#E2BE74]" />
                            <span>Distribuție</span>
                          </div>
                          <p className="text-xs sm:text-sm text-white/80 leading-snug">
                            {castList.join(', ')}
                          </p>
                        </div>
                      )}
                      {directorList.length > 0 && (
                        <div className="space-y-1 min-w-0">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
                            Regie
                          </div>
                          <p className="text-xs sm:text-sm text-white/80 leading-snug">
                            {directorList.join(', ')}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Series Seasons & Episodes Picker */}
            {item.type === 'series' && (
              <div ref={episodesAnchorRef} className="space-y-3 pt-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-semibold text-white inline-flex items-center gap-2 flex-wrap">
                    <Layers className="w-4 h-4 text-[#E2BE74]" />
                    <span>Episoade</span>
                    {displayedEpisodes.length > 0 && (
                      <span className="text-xs font-medium text-white/50 tabular-nums">
                        ({displayedEpisodes.length})
                      </span>
                    )}
                    {seasonWatchedCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 tabular-nums inline-flex items-center gap-1">
                        <Check className="w-3 h-3 stroke-[3]" />
                        <span>
                          {seasonWatchedCount}/{displayedEpisodes.length} vizionate
                        </span>
                      </span>
                    )}
                  </h3>
                  {displayedEpisodes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = !sortDesc;
                        setSortDesc(next);
                        const keys = [
                          item.id,
                          item.imdbId,
                          meta?.resolvedImdbId,
                          item.kpId ? `kp_${item.kpId}` : '',
                        ].filter((k): k is string => Boolean(k && k.trim()));
                        for (const k of new Set(keys)) {
                          saveSeriesEpisodeSortDesc(k, next);
                        }
                        onChangeEpisodesSortDesc?.(enrichedLaunchItem, next);
                      }}
                      className="min-h-[36px] px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-xs font-semibold text-white/80 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5 text-[#E2BE74]" />
                      <span className="tabular-nums">{sortDesc ? 'N → 1' : '1 → N'}</span>
                    </button>
                  )}
                </div>

                {availableSeasons.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {availableSeasons.map((sNum) => {
                      const active = selectedSeason === sNum;
                      return (
                        <button
                          key={sNum}
                          type="button"
                          onClick={() => setSelectedSeason(sNum)}
                          className={`shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                            active
                              ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                              : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/80 border-white/[0.08]'
                          }`}
                        >
                          Sezonul {sNum}
                        </button>
                      );
                    })}
                  </div>
                )}

                {episodeChunks.length > 1 && (
                  <div
                    data-episode-chunks-bar="remote"
                    className="flex items-center gap-1.5 overflow-x-auto pb-1"
                  >
                    {episodeChunks.map((chunk) => {
                      const active = safeEpisodePageIdx === chunk.index;
                      return (
                        <button
                          key={`rem_ep_chunk_${chunk.index}`}
                          type="button"
                          onClick={() => setEpisodePageIdx(chunk.index)}
                          className={`shrink-0 min-h-[36px] px-3 rounded-full text-xs font-semibold border tabular-nums transition cursor-pointer ${
                            active
                              ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                              : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/80 border-white/[0.08]'
                          }`}
                        >
                          Ep. {chunk.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {isLoadingMeta && displayedEpisodes.length === 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {[0, 1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-24 rounded-2xl bg-white/[0.05] animate-pulse"
                      />
                    ))}
                  </div>
                ) : visibleEpisodes.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {visibleEpisodes.map((ep) => {
                      const isCurEp =
                        isCurrentlyPlayingThis &&
                        activeVod?.season === selectedSeason &&
                        activeVod?.episode === ep.episode;
                      const epStatus = resolveEpisodeWatchStatus(
                        effectiveEpisodeProgressMap,
                        selectedSeason,
                        ep.episode,
                        ep.tvWatched,
                        ep.tvProgressPct
                      );
                      const isWatched = !isCurEp && epStatus.isWatched;
                      const liveCurPct =
                        isCurEp && activeVod && activeVod.duration > 60
                          ? Math.min(
                              100,
                              Math.max(4, Math.round((activeVod.currentTime / activeVod.duration) * 100))
                            )
                          : epStatus.progressPct;
                      const cleanEpTitle =
                        ep.title &&
                        !/^episod(?:ul|e)?\s*\d+$/i.test(ep.title.trim()) &&
                        (isRuVodCard || !/^серия\s*\d+$/i.test(ep.title.trim()))
                          ? ep.title.trim()
                          : isRuVodCard
                            ? `Серия ${ep.episode}`
                            : `Episodul ${ep.episode}`;
                      return (
                        <button
                          key={`${selectedSeason}_${ep.episode}`}
                          type="button"
                          disabled={isLaunching}
                          onClick={() =>
                            void triggerPlay({
                              season: selectedSeason,
                              episode: ep.episode,
                              startSec:
                                !epStatus.isWatched && epStatus.currentTime > 15
                                  ? epStatus.currentTime
                                  : 0,
                            })
                          }
                          style={{ touchAction: 'manipulation' }}
                          className={`group w-full overflow-hidden text-left rounded-2xl border p-2.5 flex items-center gap-3 transition active:scale-[0.99] cursor-pointer min-w-0 ${
                            isCurEp
                              ? 'bg-[#E2BE74]/14 border-[#E2BE74]/50 shadow-md'
                              : isWatched
                                ? 'bg-white/[0.03] hover:bg-white/[0.08] border-emerald-400/25'
                                : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.08]'
                          }`}
                        >
                          <div className="relative w-[114px] h-[64px] rounded-xl overflow-hidden bg-zinc-900 shrink-0 border border-white/10">
                            {ep.thumbnail ? (
                              <img
                                src={ep.thumbnail}
                                alt={cleanEpTitle}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  if (
                                    posterUrl &&
                                    e.currentTarget.src !== posterUrl &&
                                    !e.currentTarget.dataset.fb
                                  ) {
                                    e.currentTarget.dataset.fb = '1';
                                    e.currentTarget.src = posterUrl;
                                  } else {
                                    e.currentTarget.style.display = 'none';
                                  }
                                }}
                                className={`w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 ${
                                  isWatched ? 'opacity-70' : ''
                                }`}
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-white/30">
                                <Film className="w-5 h-5" />
                              </div>
                            )}
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20"
                            />
                            <span
                              style={{ color: '#ffffff', backgroundColor: 'rgba(0,0,0,0.8)' }}
                              className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums leading-none"
                            >
                              E{ep.episode}
                            </span>
                            {isCurEp ? (
                              <span
                                style={{ color: '#000000', backgroundColor: '#E2BE74' }}
                                className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold leading-none shadow"
                              >
                                Acum
                              </span>
                            ) : isWatched ? (
                              <span
                                style={{ color: '#052E16', backgroundColor: '#34D399' }}
                                className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none inline-flex items-center gap-0.5 shadow"
                              >
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                                <span>Vizionat</span>
                              </span>
                            ) : null}
                            {/* Bottom Progress Bar (Emerald 100% if watched, Warm Gold if in-progress) */}
                            {isWatched ? (
                              <div className="absolute bottom-0 inset-x-0 h-1 bg-black/50">
                                <div className="h-full w-full bg-emerald-400" />
                              </div>
                            ) : liveCurPct > 0 ? (
                              <div className="absolute bottom-0 inset-x-0 h-1 bg-black/60">
                                <div
                                  className="h-full bg-[#E2BE74]"
                                  style={{ width: `${Math.min(100, liveCurPct)}%` }}
                                />
                              </div>
                            ) : null}
                          </div>

                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div
                              className={`text-xs sm:text-sm font-semibold truncate ${
                                isCurEp
                                  ? 'text-[#E2BE74]'
                                  : isWatched
                                    ? 'text-white/70'
                                    : 'text-white'
                              }`}
                            >
                              {cleanEpTitle}
                            </div>
                            <div className="text-[11px] text-white/55 tabular-nums truncate">
                              {isCurEp
                                ? 'Rulează acum pe TV'
                                : isWatched
                                  ? `Vizionat · S${selectedSeason}:E${ep.episode}`
                                  : epStatus.progressPct > 0
                                    ? `Continuă · ${formatRemoteTime(epStatus.currentTime)} (${epStatus.progressPct}%)`
                                    : ep.released || `Sezonul ${selectedSeason} · Ep. ${ep.episode}`}
                            </div>
                            {ep.overview && (
                              <p className="text-[11px] text-white/45 line-clamp-2 leading-snug">
                                {ep.overview}
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-white/50">
                    Lista de episoade va fi încărcată complet pe TV la pornirea redării.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <ShareVodLinkModal
        isOpen={isShareModalOpen}
        item={
          isShareModalOpen
            ? {
                id: enrichedLaunchItem.id,
                imdbId: enrichedLaunchItem.imdbId,
                kpId: enrichedLaunchItem.kpId,
                iedemFid: enrichedLaunchItem.iedemFid,
                name: meta?.title || enrichedLaunchItem.name,
                nameOriginal: enrichedLaunchItem.nameOriginal,
                type: enrichedLaunchItem.type,
                poster: posterUrl || enrichedLaunchItem.poster,
                background: meta?.backdrop || enrichedLaunchItem.backdrop,
                description: descriptionText || enrichedLaunchItem.description,
                releaseInfo: meta?.releaseInfo || enrichedLaunchItem.releaseInfo,
                year: enrichedLaunchItem.year,
                runtime: meta?.runtime || enrichedLaunchItem.runtime,
                imdbRating: meta?.imdbRating || enrichedLaunchItem.imdbRating,
                country: enrichedLaunchItem.country,
                genres: genresList.length > 0 ? genresList : enrichedLaunchItem.genres,
              }
            : null
        }
        selectedSeason={selectedSeason}
        selectedEpisode={effectiveEpisode || 1}
        onClose={() => setIsShareModalOpen(false)}
      />
    </div>
  );
};
