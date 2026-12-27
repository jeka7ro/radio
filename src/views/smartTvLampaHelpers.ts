import {
  AudioTrackPreference,
} from "../services/subtitleSearchService";
import { scoreSmartSearchMatch } from "../utils/smartSearch";
import {
  MOVIE_WATCHED_PROGRESS_THRESHOLD,
  EPISODE_WATCHED_PROGRESS_THRESHOLD,
  hasReachedWatchedPercent,
  isMovieProgressWatched,
  isSeriesEpisodeFinished,
  resolveSeriesContinueTarget,
  isExactZvyozdyShowItem,
  resolveOriginalCardPosterPreference,
  pickKinopoiskCardFields,
  mergeRussianSeriesEpisodes,
  isPhantomKinopoiskSeason,
  isEnglishMetahubImageUrl,
  type SeriesContinueTarget,
  type ParsedMkvChaptersSkip,
  type SeriesEpisodeMetaLike,
} from "../utils/vodSeekHelpers";
export {
  MOVIE_WATCHED_PROGRESS_THRESHOLD,
  EPISODE_WATCHED_PROGRESS_THRESHOLD,
  hasReachedWatchedPercent,
  isMovieProgressWatched,
  isSeriesEpisodeFinished,
  resolveSeriesContinueTarget,
  isExactZvyozdyShowItem,
  resolveOriginalCardPosterPreference,
  pickKinopoiskCardFields,
  mergeRussianSeriesEpisodes,
  isPhantomKinopoiskSeason,
  isEnglishMetahubImageUrl,
  type SeriesContinueTarget,
  type SeriesEpisodeMetaLike,
};
import {
  TvPreferredQuality,
  TvSubFontSize,
} from "../components/tv/VodNativeHlsPlayer";
import {
  loadSharedProfiles,
  saveSharedProfiles,
  loadSharedActiveProfileId,
  saveSharedActiveProfileId,
  isLocalHomeServer,
  hasLocalLoopbackBridge,
  retryProbeLocalBridge,
  isFileListExclusiveRomanianTitle,
  buildFileListApiUrl,
  normalizeFileListResolveData,
  isAdminJekaProfile,
  canProfileAccessAdult,
  canProfileAccessIedem,
  getActiveProfileMediaPrefs,
  saveActiveProfileMediaPrefs,
} from "../services/deviceContinuityService";

export {
  isAdminJekaProfile,
  canProfileAccessAdult,
  canProfileAccessIedem,
  hasLocalLoopbackBridge,
  retryProbeLocalBridge,
  isFileListExclusiveRomanianTitle,
  buildFileListApiUrl,
  normalizeFileListResolveData,
};
import {
  DEFAULT_SEED_PROGRESS_BY_PROFILE,
  DEFAULT_SEED_SAVED_BY_PROFILE,
} from "../services/defaultSeedData";
import { Station } from "../types/radio";
import {
  isAdult18VodItem,
  compactProgressItem as compactSharedProgressItem,
  areVodItemsSame as areSharedVodItemsSame,
  getVodCanonicalKey as getSharedVodCanonicalKey,
  mergeTwoProgressEntries as mergeSharedProgressEntries,
  deduplicateProgressMap as deduplicateSharedProgressMap,
  type GenericVodItem,
  type GenericWatchProgressEntry,
} from "../shared/continuitySync.mjs";
import { isRomanianVodItemShared } from "../shared/vodOriginPolicy.mjs";
import {
  isEpisodeFutureAirDate,
  parseTorrentSeasonEpisodeRange,
} from "../utils/seriesEpisodeAvailability";

export type StreamingPlatformId =
  | 'netflix'
  | 'hbo'
  | 'apple'
  | 'disney'
  | 'prime'
  | 'paramount';

export type TvSectionId =
  | 'home'
  | 'recommendations'
  | 'movies'
  | 'imdb'
  | 'cartoons'
  | 'series'
  | 'uhd_4k'
  | 'iedem_vod'
  | 'ru_shows'
  | 'adult_18'
  | StreamingPlatformId
  | 'youtube'
  | 'torrents'
  | 'tv'
  | 'radio'
  | 'music'
  | 'catalog'
  | 'filter'
  | 'saved'
  | 'wishlist'
  | 'downloads'
  | 'calendar'
  | 'history'
  | 'search';

export type OriginCountryId =
  | 'FAV'
  | 'ALL'
  | 'RO'
  | 'RU'
  | 'UA'
  | 'BY'
  | 'CN'
  | 'US'
  | 'GB'
  | 'FR'
  | 'DE'
  | 'IT'
  | 'ES'
  | 'TR'
  | 'KR'
  | 'JP'
  | 'IN'
  | 'ZA'
  | 'AL'
  | 'AE'
  | 'AZ';

export type VodServerId =
  | 'kinogram_hls'
  | 'filelist_torrent'
  | 'kinogram_embed'
  | 'vidspark'
  | 'vidzee'
  | 'nontongo'
  | 'vidsrc_pm';

export type SubtitleLangId = 'ro' | 'ru' | 'en' | 'es' | 'fr' | 'de';

export interface CinemetaItem {
  id: string;
  imdbId?: string;
  imdb_id?: string;
  title?: string;
  kpId?: string;
  iedemFid?: number;
  iedemStreamUrl?: string;
  flTorrentId?: number;
  releaseTitle?: string;
  sizeFormatted?: string;
  seeders?: number;
  freeleech?: boolean;
  isRo?: boolean;
  qualityBadge?: string;
  networkBadge?: string;
  moviedb_id?: number | string;
  type: 'movie' | 'series';
  name: string;
  nameOriginal?: string;
  releaseInfo?: string;
  year?: string;
  imdbRating?: string;
  ratingKinopoisk?: string;
  poster?: string;
  background?: string;
  genres?: string[];
  description?: string;
  runtime?: string;
  country?: string;
  ageRating?: string;
  slogan?: string;
  seasonsCount?: number;
  episodesCount?: number;
  totalEpisodesCount?: number;
  savedAt?: number;
  klubnichkaRawId?: string;
  klubnichkaEmbedUrl?: string;
  isAdultKlubnichka?: boolean;
  isAdult18?: boolean;
}

export interface SeriesEpisodeStats {
  seasonsCount: number;
  episodesCount: number;
  episodesBySeason?: Record<number, number>;
  releasedEpisodesCount?: number;
  plannedEpisodesCount?: number;
}

const SERIES_EP_STATS_MEM_CACHE = new Map<string, SeriesEpisodeStats>();
const SERIES_EP_STATS_INFLIGHT = new Map<string, Promise<SeriesEpisodeStats | null>>();
const SERIES_EP_STATS_STORAGE_KEY = 'aether_series_ep_stats_v2';
const SERIES_EP_STATS_TTL_MS = 6 * 60 * 60 * 1000;
let seriesEpStatsHydrated = false;

function hydrateSeriesEpStatsCache(): void {
  if (seriesEpStatsHydrated) return;
  seriesEpStatsHydrated = true;
  if (typeof sessionStorage === 'undefined') return;
  try {
    const raw = sessionStorage.getItem(SERIES_EP_STATS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<
      string,
      { stats?: SeriesEpisodeStats; ts?: number }
    >;
    if (!parsed || typeof parsed !== 'object') return;
    const now = Date.now();
    for (const [k, entry] of Object.entries(parsed)) {
      if (
        entry?.stats &&
        entry.stats.episodesCount > 0 &&
        typeof entry.ts === 'number' &&
        now - entry.ts < SERIES_EP_STATS_TTL_MS
      ) {
        SERIES_EP_STATS_MEM_CACHE.set(k, entry.stats);
      }
    }
  } catch {
    // ignore storage errors
  }
}

function storeSeriesEpStatsCache(
  keys: string[],
  stats: SeriesEpisodeStats
): void {
  hydrateSeriesEpStatsCache();
  for (const key of keys) {
    if (key) {
      SERIES_EP_STATS_MEM_CACHE.set(key, stats);
    }
  }
  if (typeof sessionStorage === 'undefined') return;
  try {
    const raw = sessionStorage.getItem(SERIES_EP_STATS_STORAGE_KEY);
    const parsed = raw
      ? (JSON.parse(raw) as Record<string, { stats: SeriesEpisodeStats; ts: number }>)
      : {};
    const now = Date.now();
    for (const key of keys) {
      if (key) {
        parsed[key] = { stats, ts: now };
      }
    }
    const entries = Object.entries(parsed);
    if (entries.length > 250) {
      entries.sort((a, b) => (b[1]?.ts || 0) - (a[1]?.ts || 0));
      sessionStorage.setItem(
        SERIES_EP_STATS_STORAGE_KEY,
        JSON.stringify(Object.fromEntries(entries.slice(0, 200)))
      );
    } else {
      sessionStorage.setItem(SERIES_EP_STATS_STORAGE_KEY, JSON.stringify(parsed));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function cacheSeriesEpisodeStats(
  itemOrKeys: CinemetaItem | string[],
  stats: SeriesEpisodeStats
): void {
  if (!stats || stats.episodesCount <= 0) return;
  const keys = Array.isArray(itemOrKeys)
    ? itemOrKeys.filter(Boolean)
    : [
        itemOrKeys.id,
        itemOrKeys.imdbId || '',
        itemOrKeys.kpId ? `kp_${itemOrKeys.kpId}` : '',
      ].filter(Boolean);
  if (keys.length === 0) return;
  storeSeriesEpStatsCache(keys, stats);
}

export function getCachedSeriesEpisodeStats(
  itemOrId?: CinemetaItem | string | null
): SeriesEpisodeStats | null {
  hydrateSeriesEpStatsCache();
  if (!itemOrId) return null;
  const id = typeof itemOrId === 'string' ? itemOrId : itemOrId.id;
  if (!id) return null;
  const mem = SERIES_EP_STATS_MEM_CACHE.get(id);
  if (mem && mem.episodesCount > 0) return mem;

  if (typeof itemOrId === 'object' && itemOrId) {
    const rawTitle = `${itemOrId.releaseTitle || ''} ${itemOrId.name || ''}`;
    const parsedRange = parseTorrentSeasonEpisodeRange(
      rawTitle,
      itemOrId.seasonsCount || 1
    );
    if (parsedRange && parsedRange.releasedCount > 0) {
      const planned = Math.max(
        parsedRange.totalPlanned || 0,
        itemOrId.totalEpisodesCount || 0
      );
      const released = Math.max(
        parsedRange.releasedCount,
        itemOrId.episodesCount || 0
      );
      return {
        seasonsCount: Math.max(itemOrId.seasonsCount || 1, parsedRange.season),
        episodesCount: planned > 0 ? Math.max(planned, released) : released,
        ...(planned > 0
          ? {
              releasedEpisodesCount: Math.min(released, planned),
              plannedEpisodesCount: planned,
            }
          : {}),
      };
    }
    if (itemOrId.episodesCount && itemOrId.episodesCount > 0) {
      const planned = itemOrId.totalEpisodesCount || 0;
      return {
        seasonsCount: itemOrId.seasonsCount || 1,
        episodesCount:
          planned > 0
            ? Math.max(planned, itemOrId.episodesCount)
            : itemOrId.episodesCount,
        ...(planned > 0
          ? {
              releasedEpisodesCount: Math.min(itemOrId.episodesCount, planned),
              plannedEpisodesCount: planned,
            }
          : {}),
      };
    }
  }
  return null;
}

export async function resolveSeriesEpisodeStats(
  item: CinemetaItem,
  options?: {
    allowHeavyBackendScrape?: boolean;
    knownEpisodesCount?: number;
    knownSeasonsCount?: number;
  }
): Promise<SeriesEpisodeStats | null> {
  hydrateSeriesEpStatsCache();
  if (!item || item.type !== 'series' || !item.id) return null;
  const isRuTvShow = isRussianTvShowItem(item);
  const floorKnownEps = Math.max(
    0,
    Math.floor(Number(options?.knownEpisodesCount || 0)),
    isRuTvShow ? Math.floor(Number(item.episodesCount || 0)) : 0
  );
  const cached = SERIES_EP_STATS_MEM_CACHE.get(item.id);
  if (
    cached &&
    cached.episodesCount > 0 &&
    !(isRuTvShow && cached.seasonsCount <= 1 && floorKnownEps > cached.episodesCount)
  ) {
    return cached;
  }

  const inflight = SERIES_EP_STATS_INFLIGHT.get(item.id);
  if (inflight) return inflight;

  const task = (async (): Promise<SeriesEpisodeStats | null> => {
    try {
      const rawImdb = String(
        item.imdbId || (item.id.startsWith('tt') ? item.id.split(':')[0] : '')
      ).trim();
      const rawKp = String(
        item.kpId || (item.id.startsWith('kp_') ? item.id.replace(/^kp_/, '') : '')
      ).trim();
      const rawIedem =
        item.iedemFid ||
        (item.id.startsWith('iedem_')
          ? Number(item.id.replace(/^iedem_/, ''))
          : 0);

      // 1. iEdem multistream series
      if (rawIedem > 0) {
        const res = await fetch(
          `/api/iedem-vod?action=item&fid=${encodeURIComponent(String(rawIedem))}`
        );
        if (res.ok) {
          const d = await res.json();
          if (Array.isArray(d?.items) && d.items.length > 0) {
            const seasonMatch = String(item.name || '').match(/Сезон\s*(\d+)/i);
            const sNum = seasonMatch ? Number(seasonMatch[1]) || 1 : 1;
            const stats: SeriesEpisodeStats = {
              seasonsCount: sNum,
              episodesCount: d.items.length,
              episodesBySeason: { [sNum]: d.items.length },
            };
            SERIES_EP_STATS_MEM_CACHE.set(item.id, stats);
            return stats;
          }
        }
      }

      // 2. Cinemeta by IMDb ID (never search Cinemeta by Cyrillic title — avoids false anime matches)
      let targetImdb = rawImdb.startsWith('tt') ? rawImdb : '';
      if (
        !targetImdb &&
        !rawKp &&
        item.name &&
        /[a-zA-Z]/.test(item.name) &&
        !isRussianVodItem(item)
      ) {
        const cleanTitle = item.name
          .replace(/\(\d{4}\)/g, '')
          .replace(/\[.*?\]/g, '')
          .replace(/\bS\d{1,2}.*$/i, '')
          .trim();
        if (cleanTitle.length >= 2) {
          const sRes = await fetch(
            `https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(
              cleanTitle
            )}.json`
          );
          if (sRes.ok) {
            const sData = await sRes.json();
            const firstTt = sData?.metas?.[0]?.id;
            if (typeof firstTt === 'string' && firstTt.startsWith('tt')) {
              targetImdb = firstTt;
            }
          }
        }
      }

      let bestStats: SeriesEpisodeStats | null = null;
      const considerStats = (cand: SeriesEpisodeStats | null) => {
        if (!cand || cand.episodesCount <= 0) return;
        if (
          !bestStats ||
          cand.seasonsCount > bestStats.seasonsCount ||
          (cand.seasonsCount === bestStats.seasonsCount &&
            cand.episodesCount > bestStats.episodesCount)
        ) {
          bestStats = cand;
        }
      };

      if (targetImdb) {
        const res = await fetch(
          `https://v3-cinemeta.strem.io/meta/series/${targetImdb}.json`
        );
        if (res.ok) {
          const d = await res.json();
          const videos = d?.meta?.videos;
          if (Array.isArray(videos) && videos.length > 0) {
            const episodesBySeason: Record<number, number> = {};
            const airedBySeason: Record<number, number> = {};
            let totalEps = 0;
            let hasFutureDate = false;
            for (const v of videos) {
              const sNum = Number(v?.season);
              const eNum = Number(v?.episode ?? v?.number);
              if (sNum > 0 && eNum > 0) {
                episodesBySeason[sNum] = (episodesBySeason[sNum] || 0) + 1;
                totalEps++;
                if (isEpisodeFutureAirDate(v?.released || v?.firstAired)) {
                  hasFutureDate = true;
                } else {
                  airedBySeason[sNum] = (airedBySeason[sNum] || 0) + 1;
                }
              }
            }
            const seasonNums = Object.keys(episodesBySeason)
              .map(Number)
              .sort((a, b) => a - b);
            const seasonsCount = seasonNums.length;
            const latestSeason = seasonNums[seasonNums.length - 1] || 1;
            const latestPlanned = episodesBySeason[latestSeason] || 0;
            const latestAired = airedBySeason[latestSeason] || 0;
            if (totalEps > 0) {
              considerStats({
                seasonsCount: Math.max(1, seasonsCount),
                episodesCount: totalEps,
                episodesBySeason,
                ...(hasFutureDate && latestPlanned > 0 && latestAired > 0 && latestAired < latestPlanned
                  ? {
                      releasedEpisodesCount: latestAired,
                      plannedEpisodesCount: latestPlanned,
                    }
                  : seasonsCount === 1 && latestPlanned > 0
                    ? {
                        releasedEpisodesCount: latestPlanned,
                        plannedEpisodesCount: latestPlanned,
                      }
                    : {}),
              });
              if (!isRussianVodItem(item) && bestStats) {
                storeSeriesEpStatsCache(
                  targetImdb !== item.id ? [item.id, targetImdb] : [item.id],
                  bestStats
                );
                return bestStats;
              }
            }
          }
        }
      }

      // 3. Kinopoisk /seasons endpoint STRICTLY for Russian-origin series/shows (NEVER for foreign content!)
      if (rawKp && isRussianVodItem(item)) {
        const kpCtrl = new AbortController();
        const kpTimer =
          typeof globalThis !== 'undefined'
            ? globalThis.setTimeout(() => kpCtrl.abort(), 6000)
            : null;
        const kpRes = await fetch(
          `https://kinopoiskapiunofficial.tech/api/v2.2/films/${encodeURIComponent(
            rawKp
          )}/seasons`,
          {
            headers: {
              'X-API-KEY': '8c8e1a50-6322-4135-8875-5d40a5420d86',
            },
            signal: kpCtrl.signal,
          }
        )
          .catch(() => null)
          .finally(() => {
            if (kpTimer !== null) globalThis.clearTimeout(kpTimer);
          });
        if (kpRes?.ok) {
          const kpSeasons = await kpRes.json().catch(() => null);
          if (Array.isArray(kpSeasons?.items) && kpSeasons.items.length > 0) {
            const episodesBySeason: Record<number, number> = {};
            const airedBySeason: Record<number, number> = {};
            let totalEps = 0;
            let hasFutureDate = false;
            for (const sObj of kpSeasons.items) {
              const sNum = Number(sObj?.number) || 1;
              const epArr = Array.isArray(sObj?.episodes) ? sObj.episodes : [];
              if (isPhantomKinopoiskSeason(epArr)) continue;
              const epLen = epArr.length;
              if (sNum > 0 && epLen > 0) {
                episodesBySeason[sNum] = epLen;
                totalEps += epLen;
                let airedInSeason = 0;
                for (const epObj of epArr) {
                  if (isEpisodeFutureAirDate(epObj?.releaseDate)) {
                    hasFutureDate = true;
                  } else {
                    airedInSeason++;
                  }
                }
                airedBySeason[sNum] = airedInSeason;
              }
            }
            if (totalEps > 0) {
              const seasonNums = Object.keys(episodesBySeason)
                .map(Number)
                .sort((a, b) => a - b);
              const latestSeason = seasonNums[seasonNums.length - 1] || 1;
              const latestPlanned = episodesBySeason[latestSeason] || 0;
              const latestAired = airedBySeason[latestSeason] || 0;
              const parsedTitleRange = parseTorrentSeasonEpisodeRange(
                `${item.releaseTitle || ''} ${item.name || ''}`,
                latestSeason
              );
              const explicitPartialFromTitle =
                parsedTitleRange &&
                parsedTitleRange.totalPlanned !== null &&
                parsedTitleRange.releasedCount < parsedTitleRange.totalPlanned
                  ? parsedTitleRange
                  : null;
              const isOngoingRuShow = isRussianTvShowItem(item);
              considerStats({
                seasonsCount: Math.max(
                  1,
                  seasonNums.length || Number(kpSeasons.total) || 1
                ),
                episodesCount: totalEps,
                episodesBySeason,
                ...(explicitPartialFromTitle
                  ? {
                      releasedEpisodesCount: explicitPartialFromTitle.releasedCount,
                      plannedEpisodesCount: Math.max(
                        explicitPartialFromTitle.totalPlanned!,
                        latestPlanned
                      ),
                    }
                  : hasFutureDate &&
                      latestPlanned > 0 &&
                      latestAired > 0 &&
                      latestAired < latestPlanned
                    ? {
                        releasedEpisodesCount: latestAired,
                        plannedEpisodesCount: latestPlanned,
                      }
                    : seasonNums.length === 1 && latestPlanned > 0 && !isOngoingRuShow
                      ? {
                          releasedEpisodesCount: latestPlanned,
                          plannedEpisodesCount: latestPlanned,
                        }
                      : {}),
              });
            }
          }
        }
      }

      const isLocalOrigin =
        typeof window !== 'undefined' &&
        /^(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(
          window.location.hostname
        );
      const shouldQueryDirectVkShow = isRuTvShow && isLocalOrigin;

      if (
        (options?.allowHeavyBackendScrape || shouldQueryDirectVkShow) &&
        (rawKp || isRussianVodItem(item))
      ) {
        const qs = new URLSearchParams({
          type: 'series',
          season: '1',
          episode: '1',
        });
        if (rawKp) qs.set('kp', rawKp);
        if (targetImdb) qs.set('imdb', targetImdb);
        if (item.name) qs.set('title', item.name);
        const vodRes = await fetch(`/api/vod-stream?${qs.toString()}`).catch(
          () => null
        );
        if (vodRes?.ok) {
          const vodData = await vodRes.json().catch(() => null);
          if (Array.isArray(vodData?.seasons) && vodData.seasons.length > 0) {
            const episodesBySeason: Record<number, number> = {};
            let totalEps = 0;
            for (const sObj of vodData.seasons) {
              const sNum = Number(sObj?.season) || 1;
              const epLen = Array.isArray(sObj?.episodes)
                ? sObj.episodes.length
                : 0;
              if (sNum > 0 && epLen > 0) {
                episodesBySeason[sNum] = epLen;
                totalEps += epLen;
              }
            }
            if (totalEps > 0) {
              considerStats({
                seasonsCount: Math.max(1, Object.keys(episodesBySeason).length),
                episodesCount: totalEps,
                episodesBySeason,
              });
            }
          }
        }
      }

      // Never downgrade an ongoing single-season VK/Russian TV show (e.g. Кстати 126+ eps) to stale Kinopoisk cap (e.g. 85 din 85)
      const currentBest = bestStats as SeriesEpisodeStats | null;
      if (isRuTvShow && floorKnownEps > 0) {
        if (
          !currentBest ||
          (currentBest.seasonsCount <= 1 && currentBest.episodesCount < floorKnownEps)
        ) {
          bestStats = {
            seasonsCount: 1,
            episodesCount: floorKnownEps,
            episodesBySeason: { 1: floorKnownEps },
          };
        }
      }

      if (bestStats) {
        const cacheKeys = Array.from(
          new Set(
            [
              item.id,
              targetImdb && targetImdb !== item.id ? targetImdb : '',
              rawKp ? `kp_${rawKp}` : '',
            ].filter(Boolean)
          )
        );
        storeSeriesEpStatsCache(cacheKeys, bestStats);
        return bestStats;
      }
    } catch {
      // ignore network error
    }
    return getCachedSeriesEpisodeStats(item);
  })();

  SERIES_EP_STATS_INFLIGHT.set(item.id, task);
  try {
    return await task;
  } finally {
    SERIES_EP_STATS_INFLIGHT.delete(item.id);
  }
}

export function formatSeriesCardBadgeText(
  item: CinemetaItem,
  stats: SeriesEpisodeStats | null | undefined,
  tr: (ro: string, en: string, ru: string) => string
): string {
  const eff = stats || getCachedSeriesEpisodeStats(item);
  if (!eff || eff.episodesCount <= 0) {
    return tr('SERIAL', 'SERIES', 'СЕРИАЛ');
  }
  const hasPartialRatio = Boolean(
    eff.releasedEpisodesCount &&
      eff.plannedEpisodesCount &&
      eff.releasedEpisodesCount > 0 &&
      eff.releasedEpisodesCount < eff.plannedEpisodesCount
  );
  const hasCompleteRatio = Boolean(
    eff.seasonsCount <= 1 &&
      eff.releasedEpisodesCount &&
      eff.plannedEpisodesCount &&
      eff.releasedEpisodesCount > 0 &&
      eff.releasedEpisodesCount >= eff.plannedEpisodesCount
  );
  if (hasPartialRatio) {
    if (eff.seasonsCount > 1) {
      return tr(
        `${eff.seasonsCount}S • ${eff.releasedEpisodesCount}/${eff.plannedEpisodesCount}E`,
        `${eff.seasonsCount}S • ${eff.releasedEpisodesCount}/${eff.plannedEpisodesCount}E`,
        `${eff.seasonsCount}С • ${eff.releasedEpisodesCount}/${eff.plannedEpisodesCount}С`
      );
    }
    return tr(
      `${eff.releasedEpisodesCount}/${eff.plannedEpisodesCount} EP`,
      `${eff.releasedEpisodesCount}/${eff.plannedEpisodesCount} EP`,
      `${eff.releasedEpisodesCount}/${eff.plannedEpisodesCount} СЕР`
    );
  }
  if (hasCompleteRatio) {
    return tr(
      `${eff.releasedEpisodesCount}/${eff.plannedEpisodesCount} EP`,
      `${eff.releasedEpisodesCount}/${eff.plannedEpisodesCount} EP`,
      `${eff.releasedEpisodesCount}/${eff.plannedEpisodesCount} СЕР`
    );
  }
  if (eff.seasonsCount > 1) {
    return tr(
      `${eff.seasonsCount}S • ${eff.episodesCount}E`,
      `${eff.seasonsCount}S • ${eff.episodesCount}E`,
      `${eff.seasonsCount}С • ${eff.episodesCount}СЕР`
    );
  }
  return tr(
    `${eff.episodesCount} EP`,
    `${eff.episodesCount} EP`,
    `${eff.episodesCount} СЕР`
  );
}

const CURATED_RU_TV_SHOW_KP_IDS = new Set<number>([
  471505, 471506, 492831, 521003, 772655, 4783526, 5277152, 14379974, 14369257,
  5508530, 5318639, 5423568, 4761950, 1178436, 5367740, 5189043, 5459661,
  5320563, 5326185, 911219, 5267860, 5255425, 5463968, 14171220, 5463970,
  5617914, 5582628, 5331422, 7429055, 5500883, 842497, 5509905, 5354824,
  5189047, 5320550, 5618003, 4374613, 573840, 1344492, 5190505,
]);

export function isRomanianVodItem(
  item: Partial<CinemetaItem> | null | undefined
): boolean {
  return isRomanianVodItemShared(item);
}

export function isRussianVodItem(
  item: Partial<CinemetaItem> | null | undefined
): boolean {
  if (!item) return false;
  if (isRomanianVodItem(item)) return false;

  const idStr = String(item.id || '');
  const imdbStr = String(item.imdbId || '');
  if (
    isExactZvyozdyShowItem(item) ||
    idStr === 'tt27636698' ||
    imdbStr === 'tt27636698' ||
    idStr === 'kp_5354824' ||
    item.kpId === '5354824' ||
    String(item.kpId) === '5354824' ||
    /volya'?s\s+show|шоу\s+воли/i.test(item.name || '')
  ) {
    return true;
  }

  // 1. Check explicit country first
  if (item.country) {
    if (/(Росси|СССР|Russia|USSR|Soviet|Беларус)/i.test(item.country)) {
      return true;
    }
    if (
      /(United States|USA|США|UK|United Kingdom|Великобритани|England|France|Франци|Germany|Германи|Spain|Испани|Italy|Итали|Canada|Канад|Japan|Япони|Korea|Коре|China|Китай|Turkey|Турци|Romania|România|Australia|Австрали|Mexico|Мексик|Brazil|Бразил|Sweden|Швеци|Denmark|Дани|Norway|Норвег|Poland|Польш)/i.test(
        item.country
      )
    ) {
      return false;
    }
  }

  // 2. Curated Russian TV shows or Kinozal synthetic IDs
  const rawKpIdNum = Number(
    item.kpId ||
    (String(item.id || '').startsWith('kp_')
      ? String(item.id || '').replace(/^kp_/, '')
      : 0)
  );
  if (
    (rawKpIdNum >= 9001000 && rawKpIdNum <= 9001999) ||
    CURATED_RU_TV_SHOW_KP_IDS.has(rawKpIdNum)
  ) {
    return true;
  }

  // 2b. Russian Comedy / Standup / TNT Shows that have English names (e.g. "Comedy Club", "Stand Up", "Comedy Woman")
  const rawTitle = `${item.name || ''} ${item.nameOriginal || ''} ${item.releaseTitle || ''}`;
  if (
    /(?:^|[^\p{L}])(comedy\s*club|камеди\s*клаб|comedy\s*woman|comedy\s*баттл|stand\s*up|стендап|женский\s*стендап|открытый\s*микрофон|чбд|что\s+было\s+дальше|тейбл\s*тайм|импровизаци|однажды\s+в\s+россии|битва\s+экстрасенсов|пацанки|на\s+ножах|адская\s+кухня|выжить\s+в)(?:[^\p{L}]|$)/iu.test(
      rawTitle
    )
  ) {
    return true;
  }

  // 3. If item has Latin original name, it is almost certainly foreign (e.g. "The Gentlemen", "Breaking Bad", "Avatar")
  const origName = String(item.nameOriginal || '').trim();
  if (origName && /[a-zA-Z]{2,}/.test(origName)) {
    return false;
  }

  // 4. If it has IMDb ID (tt...) and has Latin characters in title/name
  if (String(item.id || '').startsWith('tt')) {
    if (/[a-zA-Z]/.test(String(item.name || ''))) {
      return false;
    }
  }

  // 5. Russian text in title without any Latin original title or foreign marker
  const hasCyrillicName = /[а-яёА-ЯЁ]/.test(String(item.name || ''));
  const hasLatinOrig = /[a-zA-Z]/.test(origName);
  if (hasCyrillicName && !hasLatinOrig) {
    return true;
  }
  if (String(item.id || '').startsWith('kp_') && !hasLatinOrig) {
    return true;
  }
  return false;
}

export function isRussianTvShowItem(
  item: Partial<CinemetaItem> | null | undefined
): boolean {
  if (!item) return false;
  if (isRomanianVodItem(item)) return false;

  const idStr = String(item.id || '');
  const imdbStr = String(item.imdbId || '');
  if (
    isExactZvyozdyShowItem(item) ||
    idStr === 'tt27636698' ||
    imdbStr === 'tt27636698' ||
    idStr === 'kp_5354824' ||
    item.kpId === '5354824' ||
    String(item.kpId) === '5354824' ||
    /volya'?s\s+show|шоу\s+воли/i.test(item.name || '')
  ) {
    return true;
  }

  const rawKpIdNum = Number(
    item.kpId ||
    (String(item.id || '').startsWith('kp_')
      ? String(item.id || '').replace(/^kp_/, '')
      : 0)
  );
  if (
    (rawKpIdNum >= 9001000 && rawKpIdNum <= 9001999) ||
    CURATED_RU_TV_SHOW_KP_IDS.has(rawKpIdNum)
  ) {
    return true;
  }
  if (!isRussianVodItem(item)) return false;
  const genresText = Array.isArray(item.genres) ? item.genres.join(' ') : '';
  if (
    /(тв-шоу|реальное\s*тв|ток-шоу|игра|церемония|концерт|reality|talk[\s-]*show|game[\s-]*show)/i.test(
      genresText
    )
  ) {
    return true;
  }
  if (/VK\s*Видео/i.test(String(item.networkBadge || ''))) {
    return true;
  }
  if (item.type === 'movie') return false;
  const titleText = `${item.name || ''} ${item.releaseTitle || ''}`;
  return /(?:^|[^\p{L}])(шоу\s+воли|кстати|зв[её]зды|большое\s+шоу|натальная\s+карта|токсики|вопрос\s+ребром|прожарка|громкий\s+вопрос|тейбл\s+тайм|шоу\s+истории|неигры|контакты|битва\s+шефов|адская\s+кухня|адский\s+шеф|выжить\s+в|сокровища\s+императора|маска|аватар|конфетка|музыкальная\s+интуиция|стендап|stand\s*up|женский\s+стендап|comedy\s+club|камеди\s+клаб|однажды\s+в\s+россии|импровизаторы|импровизация|битва\s+экстрасенсов|экстрасенсы|пацанки|четыре\s+свадьбы|на\s+ножах|кондитер|молодые\s+ножи|холостяк|невеста|титаны|игры\s+титанов|вызов|последний\s+герой|чбд|что\s+было\s+дальше|ор[её]л\s+и\s+решка|мир\s+наизнанку)(?:[^\p{L}]|$)/iu.test(
    titleText
  );
}

export function isVkDirectSourcePath(sourcePath?: string | null): boolean {
  return Boolean(
    sourcePath &&
    /(?:VK\s*Видео|VK\s*\/\s*RUTUBE|RUTUBE\s+Official|Direct\s+Cloud\s+HLS)/i.test(sourcePath)
  );
}

export function getVodCardRatingInfo(
  item: Partial<CinemetaItem> | null | undefined
): { source: 'IMDb' | 'KP'; value: string; isRussian: boolean } {
  const isRu = isRussianVodItem(item);
  const rawPrimary = isRu
    ? item?.ratingKinopoisk || item?.imdbRating
    : item?.imdbRating || item?.ratingKinopoisk;
  const parsed = parseFloat(String(rawPrimary || '').replace(',', '.'));
  if (Number.isFinite(parsed) && parsed > 0 && parsed <= 10) {
    return {
      source: isRu ? 'KP' : 'IMDb',
      value: parsed.toFixed(1),
      isRussian: isRu,
    };
  }
  const seedKey = String(item?.id || item?.name || 'vod');
  let hash = 0;
  for (let i = 0; i < seedKey.length; i++) {
    hash = (hash * 31 + seedKey.charCodeAt(i)) >>> 0;
  }
  const fallbackVal = (7.4 + (hash % 6) * 0.1).toFixed(1);
  return {
    source: isRu ? 'KP' : 'IMDb',
    value: fallbackVal,
    isRussian: isRu,
  };
}

export function isValidVodPosterHttpUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/no-poster|\/poster\/medium\/fallback\/img/i.test(trimmed)) return false;
  if (
    trimmed.includes('metahub.space/poster/medium/') &&
    !/metahub\.space\/poster\/medium\/tt\d+/i.test(trimmed)
  ) {
    return false;
  }
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  );
}

export function buildFallbackVodPosterDataUri(title?: string): string {
  const cleanTitle = String(title || 'Filmio')
    .replace(/\[.*?\]/g, ' ')
    .replace(/\(\d{4}\)/g, ' ')
    .replace(/\b(4K|UHD|HDR|FHD|1080p|720p)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Filmio';

  const words = cleanTitle.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if ((current + ' ' + w).length <= 18) {
      current += ' ' + w;
    } else {
      lines.push(current);
      current = w;
      if (lines.length === 2) break;
    }
  }
  if (current && lines.length < 3) {
    lines.push(current);
  }
  const clippedLines = lines.slice(0, 3).map((l, idx) =>
    idx === 2 && lines.length === 3 && words.join(' ').length > lines.join(' ').length
      ? `${l.slice(0, 16)}…`
      : l
  );

  const escapeXml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  const textSvg = clippedLines
    .map((line, i) => {
      const y = 305 + i * 36;
      return `<text x="200" y="${y}" text-anchor="middle" fill="#e2e8f0" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="25" font-weight="700">${escapeXml(line)}</text>`;
    })
    .join('');

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600" width="400" height="600">` +
    `<defs><linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">` +
    `<stop offset="0%" stop-color="#0b1120"/>` +
    `<stop offset="55%" stop-color="#14213d"/>` +
    `<stop offset="100%" stop-color="#080b12"/>` +
    `</linearGradient></defs>` +
    `<rect width="400" height="600" fill="url(#bg)"/>` +
    `<rect x="12" y="12" width="376" height="576" rx="22" fill="none" stroke="rgba(96,165,250,0.22)" stroke-width="2"/>` +
    `<circle cx="200" cy="215" r="38" fill="rgba(37,99,235,0.18)" stroke="rgba(96,165,250,0.45)" stroke-width="2"/>` +
    `<polygon points="190,198 190,232 220,215" fill="#60a5fa"/>` +
    textSvg +
    `</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function extractValidVodKpNum(item?: Partial<CinemetaItem> | null): number {
  if (!item) return 0;
  const kpNum = Number(
    item.kpId ||
      (String(item.id || '').startsWith('kp_')
        ? String(item.id || '').replace(/^kp_/, '')
        : 0)
  );
  return kpNum > 0 && !(kpNum >= 9001000 && kpNum <= 9001999) ? kpNum : 0;
}

export function resolveSafeVodPosterUrl(
  item?: Partial<CinemetaItem> | null
): string {
  if (!item) return buildFallbackVodPosterDataUri('');
  if (typeof item.poster === 'string' && item.poster.startsWith('data:image/')) {
    return item.poster;
  }
  const isExactZvyozdy = isExactZvyozdyShowItem(item);
  const isRussian = isRussianVodItem(item) || isRussianTvShowItem(item);
  const preferred = resolveOriginalCardPosterPreference({
    isRussian,
    isExactZvyozdy,
    kpId: item.kpId,
    poster: item.poster,
    background: item.background,
    imdbId: item.imdbId,
    id: item.id,
  });
  return preferred || buildFallbackVodPosterDataUri(item.name);
}

const KNOWN_RUSSIAN_CANONICAL_TITLES_BY_KEY: Record<string, string> = {
  'kp:5463970': 'Сокровища императора',
  'tt31180157': 'Сокровища императора',
  'kp:5354824': 'Шоу Воли (ТНТ)',
  'tt27636698': 'Шоу Воли (ТНТ)',
  'kp:5318639': 'Кстати',
  'tt27998787': 'Кстати',
  'kp:5304403': 'Слово пацана. Кровь на асфальте',
  'tt28429213': 'Слово пацана. Кровь на асфальте',
  'kp:1207237': 'Полярный',
  'tt13795610': 'Полярный',
  'kp:4761950': 'Звёзды в Африке',
  'tt16294922': 'Звёзды в Африке',
  'kp:5508530': 'Звёзды',
  'tt31712367': 'Звёзды',
};

/**
 * Synchronously heals known romanized Russian titles (e.g. "Sokrovishcha imperatora" -> "Сокровища императора")
 * on cards immediately before any async Kinopoisk/TMDB fetch completes.
 */
export function resolveRussianCardDisplayTitle(
  item?: Partial<CinemetaItem> | null
): string {
  if (!item) return '';
  const rawName = String(item.name || '').trim();
  if (/[а-яёА-ЯЁ]/.test(rawName)) return rawName;
  const kpNum = extractValidVodKpNum(item);
  if (kpNum > 0 && KNOWN_RUSSIAN_CANONICAL_TITLES_BY_KEY[`kp:${kpNum}`]) {
    return KNOWN_RUSSIAN_CANONICAL_TITLES_BY_KEY[`kp:${kpNum}`];
  }
  const ttId = String(item.imdbId || '').startsWith('tt')
    ? String(item.imdbId).split(':')[0]
    : String(item.id || '').startsWith('tt')
      ? String(item.id).split(':')[0]
      : '';
  if (ttId && KNOWN_RUSSIAN_CANONICAL_TITLES_BY_KEY[ttId]) {
    return KNOWN_RUSSIAN_CANONICAL_TITLES_BY_KEY[ttId];
  }
  return rawName;
}

export interface RussianOriginalMetadataResult {
  kpId?: string;
  imdbId?: string;
  title?: string;
  description?: string;
  slogan?: string;
  poster?: string;
  background?: string;
  genres?: string[];
  country?: string;
  runtime?: string;
  releaseInfo?: string;
  ratingKinopoisk?: string;
  imdbRating?: string;
  ageRating?: string;
  episodes: SeriesEpisodeMetaLike[];
}

const KP_UNOFFICIAL_API_KEY = '8c8e1a50-6322-4135-8875-5d40a5420d86';
const TMDB_RU_API_KEY = '15d2ea6d0dc1d476efbca3eba2b9bbfb';
const russianOriginalMetaCache = new Map<string, RussianOriginalMetadataResult>();

/**
 * Fetches authentic original-language Russian metadata (title, poster, backdrop, synopsis,
 * genres, and Russian episode titles/synopses/stills) from Kinopoisk + TMDB `ru-RU`.
 * Cached in memory per session so repeated openings make zero extra network calls.
 */
export async function fetchRussianOriginalMetadata(params: {
  kpId?: string | number | null;
  imdbId?: string | null;
  type: 'movie' | 'series';
  seasonHint?: number;
}): Promise<RussianOriginalMetadataResult | null> {
  const cleanImdb =
    params.imdbId && /^tt\d+$/i.test(String(params.imdbId).trim())
      ? String(params.imdbId).trim()
      : '';
  let cleanKp = '';
  const kpNumInit = extractValidVodKpNum({ kpId: params.kpId ? String(params.kpId) : undefined });
  if (kpNumInit > 0) cleanKp = String(kpNumInit);

  const cacheKey = `${params.type}:${cleanKp || 'nokp'}:${cleanImdb || 'nott'}`;
  const cached = russianOriginalMetaCache.get(cacheKey);
  if (cached) return cached;

  if (!cleanKp && cleanImdb) {
    const lookupRes = await fetch(
      `https://kinopoiskapiunofficial.tech/api/v2.2/films?imdbId=${encodeURIComponent(cleanImdb)}`,
      { headers: { 'X-API-KEY': KP_UNOFFICIAL_API_KEY } }
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    const first = Array.isArray(lookupRes?.items) ? lookupRes.items[0] : null;
    const foundKp = Number(first?.kinopoiskId || 0);
    if (foundKp > 0) cleanKp = String(foundKp);
  }

  if (!cleanKp && !cleanImdb) return null;

  const [kpDetail, kpSeasons, tmdbFind] = await Promise.all([
    cleanKp
      ? fetch(`https://kinopoiskapiunofficial.tech/api/v2.2/films/${encodeURIComponent(cleanKp)}`, {
          headers: { 'X-API-KEY': KP_UNOFFICIAL_API_KEY },
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      : Promise.resolve(null),
    cleanKp && params.type === 'series'
      ? fetch(
          `https://kinopoiskapiunofficial.tech/api/v2.2/films/${encodeURIComponent(cleanKp)}/seasons`,
          { headers: { 'X-API-KEY': KP_UNOFFICIAL_API_KEY } }
        )
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      : Promise.resolve(null),
    cleanImdb
      ? fetch(
          `https://api.themoviedb.org/3/find/${encodeURIComponent(cleanImdb)}?api_key=${TMDB_RU_API_KEY}&external_source=imdb_id&language=ru-RU`
        )
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  const tmdbHit =
    params.type === 'series'
      ? (Array.isArray(tmdbFind?.tv_results) && tmdbFind.tv_results[0]) ||
        (Array.isArray(tmdbFind?.movie_results) && tmdbFind.movie_results[0]) ||
        null
      : (Array.isArray(tmdbFind?.movie_results) && tmdbFind.movie_results[0]) ||
        (Array.isArray(tmdbFind?.tv_results) && tmdbFind.tv_results[0]) ||
        null;

  const kpEpisodes: SeriesEpisodeMetaLike[] = [];
  const seasonNumsToFetch = new Set<number>();
  if (Array.isArray(kpSeasons?.items)) {
    for (const sItem of kpSeasons.items) {
      const sNum = Number(sItem?.number || 0);
      if (sNum <= 0 || !Array.isArray(sItem?.episodes)) continue;
      if (isPhantomKinopoiskSeason(sItem.episodes)) continue;
      seasonNumsToFetch.add(sNum);
      for (const epItem of sItem.episodes) {
        const epNum = Number(epItem?.episodeNumber || 0);
        if (epNum <= 0) continue;
        kpEpisodes.push({
          season: sNum,
          episode: epNum,
          name: String(epItem.nameRu || '').trim() || undefined,
          title: String(epItem.nameRu || '').trim() || undefined,
          overview: String(epItem.synopsis || '').trim() || undefined,
          released: epItem.releaseDate ? String(epItem.releaseDate).slice(0, 10) : undefined,
        });
      }
    }
  }

  let tmdbEpisodes: SeriesEpisodeMetaLike[] = [];
  if (params.type === 'series' && tmdbHit?.id) {
    if (seasonNumsToFetch.size === 0) {
      const hint = Number(params.seasonHint || 1);
      seasonNumsToFetch.add(1);
      if (hint > 1) seasonNumsToFetch.add(hint);
    }
    const orderedSeasons = Array.from(seasonNumsToFetch)
      .filter((n) => n > 0 && n <= 20)
      .sort((a, b) => a - b)
      .slice(0, 8);
    if (params.seasonHint && params.seasonHint > 0 && !orderedSeasons.includes(params.seasonHint)) {
      orderedSeasons.push(params.seasonHint);
    }

    const tmdbSeasonResults = await Promise.all(
      orderedSeasons.map((sNum) =>
        fetch(
          `https://api.themoviedb.org/3/tv/${encodeURIComponent(String(tmdbHit.id))}/season/${sNum}?api_key=${TMDB_RU_API_KEY}&language=ru-RU`
        )
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      )
    );
    for (const sData of tmdbSeasonResults) {
      if (!sData || !Array.isArray(sData.episodes)) continue;
      const sNum = Number(sData.season_number || 0);
      if (sNum <= 0) continue;
      for (const ep of sData.episodes) {
        const eNum = Number(ep?.episode_number || 0);
        if (eNum <= 0) continue;
        const epName = String(ep?.name || '').trim();
        const epOverview = String(ep?.overview || '').trim();
        const epStill = ep?.still_path
          ? `https://image.tmdb.org/t/p/w500${ep.still_path}`
          : undefined;
        tmdbEpisodes.push({
          season: sNum,
          episode: eNum,
          name: epName || undefined,
          title: epName || undefined,
          overview: epOverview || undefined,
          thumbnail: epStill,
          released: ep?.air_date ? String(ep.air_date).slice(0, 10) : undefined,
        });
      }
    }
  }

  const mergedRuEpisodes = mergeRussianSeriesEpisodes({
    existingEpisodes: kpEpisodes,
    russianEpisodes: tmdbEpisodes,
    preferRussianText: true,
  });

  const kpPosterRaw =
    (kpDetail?.posterUrl && isValidVodPosterHttpUrl(kpDetail.posterUrl) ? kpDetail.posterUrl : '') ||
    (kpDetail?.posterUrlPreview && isValidVodPosterHttpUrl(kpDetail.posterUrlPreview)
      ? String(kpDetail.posterUrlPreview).replace('/posters/kp_small/', '/posters/kp/')
      : '') ||
    (cleanKp ? `https://kinopoiskapiunofficial.tech/images/posters/kp/${cleanKp}.jpg` : '');
  const tmdbPosterRaw = tmdbHit?.poster_path
    ? `https://image.tmdb.org/t/p/w500${tmdbHit.poster_path}`
    : '';
  const tmdbBackdropRaw = tmdbHit?.backdrop_path
    ? `https://image.tmdb.org/t/p/w1280${tmdbHit.backdrop_path}`
    : '';

  const resolvedImdb =
    (typeof kpDetail?.imdbId === 'string' && kpDetail.imdbId.startsWith('tt')
      ? kpDetail.imdbId
      : '') || cleanImdb;

  const countriesStr = Array.isArray(kpDetail?.countries)
    ? kpDetail.countries
        .map((c: { country?: string }) => c?.country)
        .filter(Boolean)
        .join(', ')
    : undefined;
  const genresArr = Array.isArray(kpDetail?.genres)
    ? kpDetail.genres
        .map((g: { genre?: string }) => g?.genre)
        .filter(Boolean)
    : undefined;

  const out: RussianOriginalMetadataResult = {
    kpId: cleanKp || undefined,
    imdbId: resolvedImdb || undefined,
    title:
      String(kpDetail?.nameRu || '').trim() ||
      String(tmdbHit?.name || tmdbHit?.title || '').trim() ||
      undefined,
    description:
      String(kpDetail?.description || kpDetail?.shortDescription || '').trim() ||
      String(tmdbHit?.overview || '').trim() ||
      undefined,
    slogan: kpDetail?.slogan ? String(kpDetail.slogan).trim() : undefined,
    poster: kpPosterRaw || tmdbPosterRaw || undefined,
    background:
      (kpDetail?.coverUrl && isValidVodPosterHttpUrl(kpDetail.coverUrl)
        ? String(kpDetail.coverUrl)
        : '') ||
      tmdbBackdropRaw ||
      kpPosterRaw ||
      tmdbPosterRaw ||
      undefined,
    genres: genresArr && genresArr.length > 0 ? genresArr : undefined,
    country: countriesStr || 'Россия',
    runtime: kpDetail?.filmLength ? `${kpDetail.filmLength} min` : undefined,
    releaseInfo: kpDetail?.year ? String(kpDetail.year) : undefined,
    ratingKinopoisk: kpDetail?.ratingKinopoisk ? String(kpDetail.ratingKinopoisk) : undefined,
    imdbRating: kpDetail?.ratingImdb ? String(kpDetail.ratingImdb) : undefined,
    ageRating: kpDetail?.ratingAgeLimits
      ? `${String(kpDetail.ratingAgeLimits).replace(/^age/i, '')}+`
      : undefined,
    episodes: mergedRuEpisodes,
  };

  russianOriginalMetaCache.set(cacheKey, out);
  if (cleanKp) {
    russianOriginalMetaCache.set(`${params.type}:${cleanKp}:${resolvedImdb || 'nott'}`, out);
  }
  return out;
}

const externalVodPosterFallbackCache = new Map<string, Promise<string | null>>();

async function resolveExternalVodPosterFallback(
  imdbId: string,
  mediaType?: string,
  preferRussian?: boolean
): Promise<string | null> {
  const cleanImdb = imdbId.split(':')[0].trim();
  if (!/^tt\d+$/.test(cleanImdb)) return null;
  const cacheKey = `${mediaType === 'series' ? 'series' : 'movie'}:${cleanImdb}:${preferRussian ? 'ru' : 'en'}`;
  const cached = externalVodPosterFallbackCache.get(cacheKey);
  if (cached) return cached;

  const task = (async (): Promise<string | null> => {
    try {
      const langParam = preferRussian ? '&language=ru-RU' : '';
      const tmdbRes = await fetch(
        `https://api.themoviedb.org/3/find/${encodeURIComponent(cleanImdb)}?api_key=${TMDB_RU_API_KEY}&external_source=imdb_id${langParam}`
      );
      if (tmdbRes.ok) {
        const td = await tmdbRes.json();
        const primaryList =
          mediaType === 'series'
            ? [...(td?.tv_results || []), ...(td?.movie_results || [])]
            : [...(td?.movie_results || []), ...(td?.tv_results || [])];
        const hit = primaryList[0];
        if (hit?.poster_path) {
          return `https://image.tmdb.org/t/p/w342${hit.poster_path}`;
        }
        if (hit?.backdrop_path) {
          return `https://image.tmdb.org/t/p/w500${hit.backdrop_path}`;
        }
      }
    } catch {
      // ignore TMDB network errors
    }

    if (mediaType === 'series') {
      try {
        const tvmRes = await fetch(
          `https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(cleanImdb)}`
        );
        if (tvmRes.ok) {
          const show = await tvmRes.json();
          const img = show?.image?.medium || show?.image?.original;
          if (typeof img === 'string' && /^https?:\/\//i.test(img)) {
            return img.replace(/^http:\/\//i, 'https://');
          }
        }
      } catch {
        // ignore TVmaze network errors
      }
    }

    return null;
  })();

  if (externalVodPosterFallbackCache.size > 400) {
    const firstKey = externalVodPosterFallbackCache.keys().next().value;
    if (firstKey) externalVodPosterFallbackCache.delete(firstKey);
  }
  externalVodPosterFallbackCache.set(cacheKey, task);
  return task;
}

export function handleVodPosterImgError(
  e: { currentTarget: HTMLImageElement },
  item?: Partial<CinemetaItem> | null,
  onNoRealPoster?: (itemId: string) => void
): void {
  const target = e.currentTarget;
  if (target.dataset.vodFallbackDone === '1') return;

  const isZvyozdyCard = isExactZvyozdyShowItem(item);
  if (isZvyozdyCard) {
    const cdn =
      'https://avatars.mds.yandex.net/get-kinopoisk-image/4486454/c06e5be9-ca78-479e-bfae-0f24e43bb452/360';
    if (!target.src.includes('avatars.mds.yandex.net') && !target.dataset.triedZvyozdyCdn) {
      target.dataset.triedZvyozdyCdn = '1';
      target.src = cdn;
      return;
    }
    if (!target.src.includes('/posters/zvyozdy.jpg') && !target.dataset.triedZvyozdyLocal) {
      target.dataset.triedZvyozdyLocal = '1';
      target.src = '/posters/zvyozdy.jpg';
      return;
    }
  }

  const kpNum = extractValidVodKpNum(item);
  if (!target.dataset.triedKp && kpNum > 0) {
    const kpPoster = `https://kinopoiskapiunofficial.tech/images/posters/kp/${kpNum}.jpg`;
    if (target.src !== kpPoster) {
      target.dataset.triedKp = '1';
      target.src = kpPoster;
      return;
    }
  }

  const rawPoster = item?.poster;
  if (
    !target.dataset.triedRawPoster &&
    rawPoster &&
    !rawPoster.includes('tt31712367') &&
    (!rawPoster.includes('/posters/zvyozdy.jpg') || isZvyozdyCard) &&
    isValidVodPosterHttpUrl(rawPoster) &&
    target.src !== rawPoster
  ) {
    target.dataset.triedRawPoster = '1';
    target.src = rawPoster;
    return;
  }

  const bg = item?.background;
  if (
    !target.dataset.triedBg &&
    bg &&
    !bg.includes('tt31712367') &&
    (!bg.includes('/posters/zvyozdy.jpg') || isZvyozdyCard) &&
    isValidVodPosterHttpUrl(bg) &&
    target.src !== bg
  ) {
    target.dataset.triedBg = '1';
    target.src = bg;
    return;
  }

  const rawImdb = String(
    item?.imdbId || (item?.id && String(item.id).startsWith('tt') ? item.id : '')
  )
    .split(':')[0]
    .trim();
  const cleanImdb = /^tt\d+$/.test(rawImdb) ? rawImdb : '';

  if (cleanImdb && !target.dataset.triedExternalPoster) {
    target.dataset.triedExternalPoster = '1';
    target.src = buildFallbackVodPosterDataUri(item?.name);
    const preferRu = Boolean(isRussianVodItem(item) || isRussianTvShowItem(item));
    void resolveExternalVodPosterFallback(cleanImdb, item?.type, preferRu).then((rescuedUrl) => {
      if (!target.isConnected) return;
      target.dataset.vodFallbackDone = '1';
      if (rescuedUrl) {
        target.src = rescuedUrl;
      } else if (onNoRealPoster) {
        onNoRealPoster(String(item?.id || cleanImdb));
      }
    });
    return;
  }

  target.dataset.vodFallbackDone = '1';
  target.src = buildFallbackVodPosterDataUri(item?.name);
  if (onNoRealPoster) {
    const missingKey = String(item?.id || cleanImdb || '').trim();
    if (missingKey) onNoRealPoster(missingKey);
  }
}

export function formatSeriesCardSubtitleText(
  item: CinemetaItem,
  stats: SeriesEpisodeStats | null | undefined,
  tr: (ro: string, en: string, ru: string) => string,
  progressHint?: {
    episode?: number;
    totalEpisodesInSeason?: number;
    season?: number;
    totalSeasons?: number;
  } | null
): string {
  const yearStr = item.releaseInfo || item.year || '2026';
  if (item.type !== 'series') {
    return `${yearStr} • ${tr('Film', 'Movie', 'Фильм')}`;
  }
  const rawEff = stats || getCachedSeriesEpisodeStats(item);
  const hintEps = Math.max(
    0,
    Number(progressHint?.totalEpisodesInSeason || 0),
    Number(progressHint?.episode || 0),
    isRussianTvShowItem(item) ? Number(item.episodesCount || 0) : 0
  );
  const eff =
    rawEff && rawEff.episodesCount > 0
      ? rawEff.seasonsCount <= 1 && hintEps > rawEff.episodesCount
        ? {
            seasonsCount: 1,
            episodesCount: hintEps,
            episodesBySeason: { 1: hintEps },
          }
        : rawEff
      : hintEps > 0
        ? {
            seasonsCount: 1,
            episodesCount: hintEps,
            episodesBySeason: { 1: hintEps },
          }
        : null;
  if (!eff || eff.episodesCount <= 0) {
    return `${yearStr} • ${tr('Serial', 'TV Series', 'Сериал')}`;
  }
  const hasPartialRatio = Boolean(
    eff.releasedEpisodesCount &&
      eff.plannedEpisodesCount &&
      eff.releasedEpisodesCount > 0 &&
      eff.releasedEpisodesCount < eff.plannedEpisodesCount
  );
  const hasCompleteRatio = Boolean(
    eff.seasonsCount <= 1 &&
      eff.releasedEpisodesCount &&
      eff.plannedEpisodesCount &&
      eff.releasedEpisodesCount > 0 &&
      eff.releasedEpisodesCount >= eff.plannedEpisodesCount
  );
  if (hasPartialRatio) {
    if (eff.seasonsCount > 1) {
      return `${yearStr} • ${tr(
        `${eff.seasonsCount} Sez. (Ieșite ${eff.releasedEpisodesCount} din ${eff.plannedEpisodesCount})`,
        `${eff.seasonsCount} Seasons (${eff.releasedEpisodesCount} of ${eff.plannedEpisodesCount} released)`,
        `${eff.seasonsCount} Сез. (Вышло ${eff.releasedEpisodesCount} из ${eff.plannedEpisodesCount})`
      )}`;
    }
    return `${yearStr} • ${tr(
      `Ieșite ${eff.releasedEpisodesCount} din ${eff.plannedEpisodesCount}`,
      `${eff.releasedEpisodesCount} of ${eff.plannedEpisodesCount} released`,
      `Вышло ${eff.releasedEpisodesCount} из ${eff.plannedEpisodesCount}`
    )}`;
  }
  if (hasCompleteRatio) {
    return `${yearStr} • ${tr(
      `Serial • ${eff.releasedEpisodesCount} din ${eff.plannedEpisodesCount}`,
      `Series • ${eff.releasedEpisodesCount} of ${eff.plannedEpisodesCount}`,
      `Сериал • ${eff.releasedEpisodesCount} из ${eff.plannedEpisodesCount}`
    )}`;
  }
  if (eff.seasonsCount > 1) {
    return `${yearStr} • ${tr(
      `${eff.seasonsCount} Sez. (${eff.episodesCount} Ep.)`,
      `${eff.seasonsCount} Seasons (${eff.episodesCount} Ep.)`,
      `${eff.seasonsCount} Сез. (${eff.episodesCount} Сер.)`
    )}`;
  }
  return `${yearStr} • ${tr(
    `Serial • ${eff.episodesCount} Ep.`,
    `Series • ${eff.episodesCount} Ep.`,
    `Сериал • ${eff.episodesCount} Сер.`
  )}`;
}

export interface FileListTorrentInfo {
  id: number;
  flId: string;
  name: string;
  releaseTitle: string;
  year: string;
  type: 'movie' | 'series';
  imdbId: string;
  poster: string;
  category: string;
  quality: string;
  isRo: boolean;
  freeleech: boolean;
  doubleup: boolean;
  sizeBytes: number;
  sizeFormatted: string;
  seeders: number;
  leechers: number;
  uploadDate: string;
  genres: string[];
  provider?: 'filelist' | 'torrentio' | 'kinozal';
  source?: 'filelist' | 'torrentio' | 'kinozal';
  tracker?: string;
  infoHash?: string;
  fileIdx?: number;
  audioInfo?: string;
}

export interface EmbeddedSubtitleTrack {
  index: number;
  lang: string;
  langCode2: string;
  langLabel: string;
  codec: string;
  title: string;
  label: string;
  forced: boolean;
  sdh: boolean;
  isText: boolean;
}

export interface ResolvedFileListStream {
  ok: boolean;
  error?: string;
  torrentId?: number;
  selectedTorrent?: FileListTorrentInfo;
  torrents?: FileListTorrentInfo[];
  selectedFileIdx?: number;
  selectedFileName?: string;
  files?: Array<{ index: number; name: string; sizeFormatted: string }>;
  streamUrl?: string;
  durationSec?: number;
  videoCodec?: string;
  audioNames?: string[];
  subtitleTracks?: EmbeddedSubtitleTrack[];
  chapters?: ParsedMkvChaptersSkip;
}

export interface SeriesEpisode {
  id: string;
  name: string;
  title?: string;
  season: number;
  episode: number;
  number?: number;
  overview?: string;
  description?: string;
  thumbnail?: string;
  released?: string;
  firstAired?: string;
}

export interface TrailerItem {
  id: string;
  title: string;
  embedUrl: string;
  streamUrl?: string;
  ytId?: string;
}

export interface DetailedMeta extends CinemetaItem {
  imdbId?: string;
  videos?: SeriesEpisode[];
  cast?: string[];
  director?: string[];
  writer?: string[];
  awards?: string;
  trailers?: Array<{ source?: string; type?: string }>;
  trailerStreams?: Array<{ ytId?: string; title?: string }>;
}

export interface ResolvedDirectVodStream {
  ok: boolean;
  type?: 'movie' | 'series';
  sourcePath?: string;
  season?: number;
  episode?: number;
  rawHlsUrl?: string;
  dashUrl?: string;
  dashaUrl?: string;
  hlsUrl?: string;
  proxyHlsUrl?: string;
  fallbackHlsUrl?: string;
  backupHlsUrls?: string[];
  embedUrl?: string;
  title?: string;
  duration?: number;
  audioNames?: string[];
  vkQualities?: Array<{
    id: string;
    height: number;
    label: string;
    url: string;
  }>;
  seasons?: Array<{
    season: number;
    episodes: Array<{
      episode: number;
      title: string;
      thumbnail?: string;
      duration: number;
      audioNames?: string[];
    }>;
  }>;
}

export interface EpisodeProgress {
  currentTime: number;
  duration: number;
  updatedAt: number;
  isWatched?: boolean;
}

export interface VodWatchProgressEntry {
  item: CinemetaItem;
  season: number;
  episode: number;
  currentTime: number;
  duration: number;
  server: VodServerId;
  subLang: SubtitleLangId | 'off';
  updatedAt: number;
  deviceName?: string;
  deviceId?: string;
  isPlayingNow?: boolean;
  isWatched?: boolean;
  totalEpisodesInSeason?: number;
  totalSeasons?: number;
  episodeProgressMap?: Record<string, EpisodeProgress>;
  episodesSortDesc?: boolean;
}

export function isEpisodeProgressWatched(epProg?: EpisodeProgress | null): boolean {
  if (!epProg) return false;
  if (hasReachedWatchedPercent(epProg.currentTime, epProg.duration, 95)) return true;
  if (typeof epProg.isWatched === 'boolean') return epProg.isWatched;
  const d = epProg.duration && epProg.duration > 60 ? epProg.duration : 2700;
  return (epProg.currentTime || 0) >= d * 0.85;
}

export function getSeriesWatchedEpisodesCount(
  entry?: VodWatchProgressEntry | null
): number {
  if (!entry?.episodeProgressMap) return 0;
  return Object.values(entry.episodeProgressMap).filter((ep) =>
    isEpisodeProgressWatched(ep)
  ).length;
}

export function isVodEntryWatched(
  entry?: VodWatchProgressEntry | null,
  stats?: SeriesEpisodeStats | null
): boolean {
  if (!entry) return false;
  if (entry.item?.type === 'series') {
    if (entry.isWatched === true) return true;
    const seriesTarget = resolveSeriesContinueTarget({
      season: entry.season,
      episode: entry.episode,
      currentTime: entry.currentTime,
      duration: entry.duration,
      episodeProgressMap: entry.episodeProgressMap,
      totalEpisodesInSeason: entry.totalEpisodesInSeason,
      totalSeasons: entry.totalSeasons,
      episodesBySeason: stats?.episodesBySeason,
      seasonsCount: stats?.seasonsCount,
      isWatched: entry.isWatched,
    });
    if (seriesTarget.allCompleted) return true;
    if (entry.isWatched === false) return false;
    const watchedCount = getSeriesWatchedEpisodesCount(entry);
    if (watchedCount === 0) return false;
    const totalKnown =
      (stats?.episodesCount && stats.episodesCount > 0 ? stats.episodesCount : 0) ||
      ((entry.totalSeasons || 1) === 1 && (entry.totalEpisodesInSeason || 0) > 0
        ? entry.totalEpisodesInSeason || 0
        : 0);
    return totalKnown > 0 && watchedCount >= totalKnown;
  }
  // Movie rule: watched once it reached end credits (isWatched=true) or >= 95% duration
  return isMovieProgressWatched(entry.currentTime, entry.duration, entry.isWatched);
}

export const SERIES_EPISODE_SORT_STORAGE_KEY = 'aether_series_episode_sort_v1';
export const VOD_TITLE_SUB_PREF_STORAGE_KEY = 'aether_vod_title_sub_pref_v1';

export function loadVodTitleSubtitlePrefMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(VOD_TITLE_SUB_PREF_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, string>;
      }
    }
  } catch {
    // ignore
  }
  return {};
}

export function saveVodTitleSubtitlePref(
  keys: readonly string[],
  pref: 'off' | SubtitleLangId
): Record<string, string> {
  const current = loadVodTitleSubtitlePrefMap();
  const next: Record<string, string> = { ...current };
  for (const rawKey of keys) {
    const k = String(rawKey || '').trim();
    if (k) next[k] = pref;
  }
  try {
    localStorage.setItem(VOD_TITLE_SUB_PREF_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function loadSeriesEpisodeSortDesc(
  seriesId?: string | null,
  progressEntry?: VodWatchProgressEntry | null
): boolean {
  if (!seriesId) return false;
  if (typeof progressEntry?.episodesSortDesc === 'boolean') {
    return progressEntry.episodesSortDesc;
  }
  try {
    const raw = localStorage.getItem(SERIES_EPISODE_SORT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, string | boolean>;
      if (parsed && typeof parsed === 'object' && seriesId in parsed) {
        return parsed[seriesId] === 'desc' || parsed[seriesId] === true;
      }
    }
  } catch {
    // ignore
  }
  return false;
}

export function saveSeriesEpisodeSortDesc(
  seriesId: string,
  desc: boolean
): void {
  if (!seriesId) return;
  try {
    const raw = localStorage.getItem(SERIES_EPISODE_SORT_STORAGE_KEY);
    const parsed: Record<string, 'asc' | 'desc'> = raw ? JSON.parse(raw) : {};
    parsed[seriesId] = desc ? 'desc' : 'asc';
    localStorage.setItem(
      SERIES_EPISODE_SORT_STORAGE_KEY,
      JSON.stringify(parsed)
    );
  } catch {
    // ignore
  }
}

export const SAVED_VOD_STORAGE_KEY = 'aether_saved_vod_items_v1';
export const WATCH_PROGRESS_STORAGE_KEY = 'aether_vod_watch_progress_v1';
export const TV_PROFILES_STORAGE_KEY = 'aether_smart_tv_profiles_v1';
export const ACTIVE_TV_PROFILE_STORAGE_KEY = 'aether_smart_tv_active_profile_v1';

export type TvUiLang = 'ro' | 'en' | 'ru';

export interface SmartTvProfile {
  id: string;
  name: string;
  avatarEmoji: string;
  avatarUrl?: string;
  avatarBg: string;
  pin?: string;
  isKids?: boolean;
  allowAdultContent?: boolean;
  allowIedemContent?: boolean;
  uiLang?: TvUiLang;
  tvTheme?: 'dark' | 'ambient';
  updatedAt?: number;
}

export const DEFAULT_TV_PROFILES: SmartTvProfile[] = loadSharedProfiles();

export const PROFILE_AVATAR_PRESETS: Array<{ emoji: string; bg: string }> = [
  { emoji: 'EU', bg: 'from-emerald-500 to-teal-700' },
  { emoji: 'FM', bg: 'from-amber-500 to-orange-700' },
  { emoji: 'DJ', bg: 'from-sky-500 to-blue-700' },
  { emoji: 'JR', bg: 'from-lime-500 to-emerald-700' },
  { emoji: 'EX', bg: 'from-cyan-500 to-teal-700' },
  { emoji: 'GL', bg: 'from-yellow-500 to-amber-700' },
  { emoji: 'PR', bg: 'from-emerald-400 to-green-700' },
  { emoji: 'SQ', bg: 'from-rose-500 to-red-700' },
];

export function loadTvProfiles(): SmartTvProfile[] {
  return loadSharedProfiles();
}

export function saveTvProfiles(
  profiles: SmartTvProfile[],
  options?: { allowShrink?: boolean }
): void {
  saveSharedProfiles(profiles, options);
}

export function loadActiveProfileId(): string {
  try {
    return localStorage.getItem(ACTIVE_TV_PROFILE_STORAGE_KEY) || 'p1';
  } catch {
    return 'p1';
  }
}

export function saveActiveProfileId(profileId: string): void {
  saveSharedActiveProfileId(profileId);
}

export const TV_ORIGIN_COUNTRIES: Array<{
  id: OriginCountryId;
  label: string;
  labelEn: string;
  labelRu: string;
  kpCountryId?: number;
}> = [
    { id: 'ALL', label: 'Neselectat (Toate)', labelEn: 'Any Language', labelRu: 'Не выбрано' },
    { id: 'US', label: 'US • Engleză (SUA)', labelEn: 'US • English (US)', labelRu: 'US • Английский (США)', kpCountryId: 1 },
    { id: 'GB', label: 'UK • Engleză (UK)', labelEn: 'UK • English (UK)', labelRu: 'UK • Английский (UK)', kpCountryId: 5 },
    { id: 'RO', label: 'RO • Română (România)', labelEn: 'RO • Romanian', labelRu: 'RO • Румынский (Română)', kpCountryId: 37 },
    { id: 'FR', label: 'FR • Franceză', labelEn: 'FR • French', labelRu: 'FR • Французский', kpCountryId: 3 },
    { id: 'DE', label: 'DE • Germană', labelEn: 'DE • German', labelRu: 'DE • Немецкий', kpCountryId: 9 },
    { id: 'IT', label: 'IT • Italiană', labelEn: 'IT • Italian', labelRu: 'IT • Итальянский', kpCountryId: 10 },
    { id: 'ES', label: 'ES • Spaniolă', labelEn: 'ES • Spanish', labelRu: 'ES • Испанский', kpCountryId: 8 },
    { id: 'TR', label: 'TR • Turcă', labelEn: 'TR • Turkish', labelRu: 'TR • Турецкий', kpCountryId: 44 },
    { id: 'KR', label: 'KR • Coreeană', labelEn: 'KR • Korean', labelRu: 'KR • Корейский', kpCountryId: 49 },
    { id: 'JP', label: 'JP • Japoneză', labelEn: 'JP • Japanese', labelRu: 'JP • Японский', kpCountryId: 16 },
    { id: 'CN', label: 'CN • Chineză', labelEn: 'CN • Chinese', labelRu: 'CN • Китайский', kpCountryId: 21 },
    { id: 'IN', label: 'IN • Hindi (India)', labelEn: 'IN • Hindi (India)', labelRu: 'IN • Хинди (Индия)', kpCountryId: 7 },
    { id: 'RU', label: 'RU • Rusă', labelEn: 'RU • Russian', labelRu: 'RU • Русский', kpCountryId: 34 },
    { id: 'UA', label: 'UA • Ucraineană', labelEn: 'UA • Ukrainian', labelRu: 'UA • Украинский', kpCountryId: 40 },
    { id: 'BY', label: 'BY • Belarusă', labelEn: 'BY • Belarusian', labelRu: 'BY • Белорусский', kpCountryId: 41 },
    { id: 'ZA', label: 'ZA • Afrikaans', labelEn: 'ZA • Afrikaans', labelRu: 'ZA • Африкаанс', kpCountryId: 60 },
    { id: 'AL', label: 'AL • Albaneză', labelEn: 'AL • Albanian', labelRu: 'AL • Албанский', kpCountryId: 61 },
    { id: 'AE', label: 'AE • Arabă', labelEn: 'AE • Arabic', labelRu: 'AE • Арабский', kpCountryId: 62 },
    { id: 'AZ', label: 'AZ • Azeră', labelEn: 'AZ • Azerbaijani', labelRu: 'AZ • Азербайджанский', kpCountryId: 42 },
  ];

export const TV_GENRE_PILLS: Array<{
  id: string;
  label: string;
  labelEn: string;
  labelRu: string;
  kpGenreId?: number;
}> = [
    { id: 'top', label: 'Toate genurile', labelEn: 'All Genres', labelRu: 'Не выбрано' },
    { id: 'Action', label: 'Acțiune', labelEn: 'Action', labelRu: 'Боевик', kpGenreId: 11 },
    { id: 'Adventure', label: 'Aventură', labelEn: 'Adventure', labelRu: 'Приключения', kpGenreId: 7 },
    { id: 'Animation', label: 'Animație / Desene', labelEn: 'Animation', labelRu: 'Мультфильм', kpGenreId: 18 },
    { id: 'Comedy', label: 'Comedie', labelEn: 'Comedy', labelRu: 'Комедия', kpGenreId: 13 },
    { id: 'Crime', label: 'Crimă / Polițist', labelEn: 'Crime', labelRu: 'Криминал', kpGenreId: 3 },
    { id: 'Documentary', label: 'Documentar', labelEn: 'Documentary', labelRu: 'Документальный', kpGenreId: 22 },
    { id: 'Drama', label: 'Dramă', labelEn: 'Drama', labelRu: 'Драма', kpGenreId: 2 },
    { id: 'Family', label: 'Familie', labelEn: 'Family', labelRu: 'Семейный', kpGenreId: 19 },
    { id: 'Fantasy', label: 'Fantezie / Fantasy', labelEn: 'Fantasy', labelRu: 'Фэнтези', kpGenreId: 12 },
    { id: 'History', label: 'Istoric', labelEn: 'History', labelRu: 'История', kpGenreId: 15 },
    { id: 'Horror', label: 'Horror / Groază', labelEn: 'Horror', labelRu: 'Ужасы', kpGenreId: 17 },
    { id: 'Romance', label: 'Romantic / Melodramă', labelEn: 'Romance', labelRu: 'Мелодрама', kpGenreId: 4 },
    { id: 'Mystery', label: 'Mister / Detectiv', labelEn: 'Mystery', labelRu: 'Детектив', kpGenreId: 5 },
    { id: 'Sci-Fi', label: 'SF / Sci-Fi', labelEn: 'Sci-Fi', labelRu: 'Фантастика', kpGenreId: 6 },
    { id: 'Thriller', label: 'Thriller / Suspans', labelEn: 'Thriller', labelRu: 'Триллер', kpGenreId: 1 },
    { id: 'Adult', label: '18+ Adulți (Erotic)', labelEn: '18+ Adult (Erotic)', labelRu: '18+ Для взрослых', kpGenreId: 28 },
  ];

export const LAMPA_FILTER_RATINGS: Array<{
  id: string;
  label: string;
  labelEn: string;
  labelRu: string;
  minRating?: number;
}> = [
    { id: 'any', label: 'Orice notă', labelEn: 'Any Rating', labelRu: 'Не выбрано' },
    { id: '8', label: 'Peste 8.0 ', labelEn: '8.0 and above', labelRu: 'От 8.0 и выше', minRating: 8 },
    { id: '7', label: 'Peste 7.0 ', labelEn: '7.0 and above', labelRu: 'От 7.0 и выше', minRating: 7 },
    { id: '6', label: 'Peste 6.0 ', labelEn: '6.0 and above', labelRu: 'От 6.0 и выше', minRating: 6 },
    { id: '5', label: 'Peste 5.0 ', labelEn: '5.0 and above', labelRu: 'От 5.0 и выше', minRating: 5 },
  ];

export const LAMPA_FILTER_YEARS: Array<{
  id: string;
  label: string;
  labelEn: string;
  labelRu: string;
  yearFrom?: number;
  yearTo?: number;
}> = [
    { id: 'any', label: 'Orice an', labelEn: 'Any Year', labelRu: 'Не выбрано' },
    { id: '2027', label: '2027', labelEn: '2027', labelRu: '2027', yearFrom: 2027, yearTo: 2027 },
    { id: '2026', label: '2026', labelEn: '2026', labelRu: '2026', yearFrom: 2026, yearTo: 2026 },
    { id: '2025', label: '2025', labelEn: '2025', labelRu: '2025', yearFrom: 2025, yearTo: 2025 },
    { id: '2024', label: '2024', labelEn: '2024', labelRu: '2024', yearFrom: 2024, yearTo: 2024 },
    { id: '2020-2027', label: '2020 - 2027', labelEn: '2020 - 2027', labelRu: '2020 - 2027', yearFrom: 2020, yearTo: 2027 },
    { id: '2010-2019', label: '2010 - 2019', labelEn: '2010 - 2019', labelRu: '2010 - 2019', yearFrom: 2010, yearTo: 2019 },
    { id: '2000-2009', label: '2000 - 2009', labelEn: '2000 - 2009', labelRu: '2000 - 2009', yearFrom: 2000, yearTo: 2009 },
    { id: '1990-1999', label: '1990 - 1999', labelEn: '1990 - 1999', labelRu: '1990 - 1999', yearFrom: 1990, yearTo: 1999 },
  ];

export const TV_LIVE_REGIONS: Array<{
  id: string;
  label: string;
  labelEn: string;
  labelRu: string;
  country: string;
  group?: string;
}> = [
    { id: 'FAV', label: 'Favourites', labelEn: 'Favourites', labelRu: 'Favourites', country: 'FAV' },
    { id: 'IEDEM', label: 'iEdem / Playlist M3U', labelEn: 'iEdem / M3U Playlist', labelRu: 'iEdem / Плейлист M3U', country: 'IEDEM' },
    { id: 'RO', label: 'RO • România HD', labelEn: 'RO • Romania HD', labelRu: 'RO • Румыния HD', country: 'RO' },
    { id: 'MD', label: 'MD • Moldova HD', labelEn: 'MD • Moldova HD', labelRu: 'MD • Молдова HD', country: 'MD' },
    { id: 'RU', label: 'RU • Rusia', labelEn: 'RU • Russia', labelRu: 'RU • Россия', country: 'RU' },
    { id: 'ADULT', label: '18+ Adulți', labelEn: '18+ Adult', labelRu: '18+ Для взрослых', country: 'ADULT' },
  ];

export const TV_LIVE_CATEGORIES: Array<{
  id: string;
  label: string;
  labelEn: string;
  labelRu: string;
  match: string;
}> = [
    { id: 'ALL', label: 'Toate Canalele', labelEn: 'All Channels', labelRu: 'Все каналы', match: '' },
    { id: 'GENERAL', label: 'Generale', labelEn: 'General', labelRu: 'Общие', match: 'general|national|общ|федерал' },
    { id: 'NEWS', label: 'Știri', labelEn: 'News', labelRu: 'Новости', match: 'news|știr|stiri|инфо|новост' },
    { id: 'MOVIES', label: 'Filme & Seriale', labelEn: 'Movies & Series', labelRu: 'Кино и Сериалы', match: 'movie|film|cinema|series|кино|сериал' },
    { id: 'SPORT', label: 'Sport', labelEn: 'Sports', labelRu: 'Спорт', match: 'sport|спорт' },
    { id: 'MUSIC', label: 'Muzică', labelEn: 'Music', labelRu: 'Музыка', match: 'music|muzic|музык' },
    { id: 'DOC', label: 'Documentare', labelEn: 'Documentary', labelRu: 'Познавательные', match: 'doc|science|history|познав' },
    { id: 'KIDS', label: 'Copii', labelEn: 'Kids', labelRu: 'Детские', match: 'kids|children|детск|anim' },
    { id: 'ADULT', label: '18+ Adulți', labelEn: '18+ Adult', labelRu: '18+ Для взрослых', match: 'adult|xxx|18+|взросл|эротик' },
  ];

export const RADIO_COUNTRIES: Array<{
  code: string;
  label: string;
  labelEn: string;
  labelRu: string;
}> = [
    { code: 'FAV', label: 'Favorite Radio', labelEn: 'Favorite Radio', labelRu: 'Избранное Радио' },
    { code: 'ALL', label: '🌍 Toate Țările', labelEn: '🌍 All Countries', labelRu: '🌍 Все страны' },
    { code: 'RO', label: 'RO • România', labelEn: 'RO • Romania', labelRu: 'RO • Румыния' },
    { code: 'MD', label: 'MD • Moldova', labelEn: 'MD • Moldova', labelRu: 'MD • Молдова' },
    { code: 'RU', label: 'RU • Rusia', labelEn: 'RU • Russia', labelRu: 'RU • Россия' },
    { code: 'US', label: 'US • SUA', labelEn: 'US • USA', labelRu: 'US • США' },
    { code: 'GB', label: 'UK • Marea Britanie', labelEn: 'UK • United Kingdom', labelRu: 'UK • Великобритания' },
    { code: 'DE', label: 'DE • Germania', labelEn: 'DE • Germany', labelRu: 'DE • Германия' },
    { code: 'FR', label: 'FR • Franța', labelEn: 'FR • France', labelRu: 'FR • Франция' },
    { code: 'IT', label: 'IT • Italia', labelEn: 'IT • Italy', labelRu: 'IT • Италия' },
    { code: 'ES', label: 'ES • Spania', labelEn: 'ES • Spain', labelRu: 'ES • Испания' },
    { code: 'TR', label: 'TR • Turcia', labelEn: 'TR • Turkey', labelRu: 'TR • Турция' },
    { code: 'UA', label: 'UA • Ucraina', labelEn: 'UA • Ukraine', labelRu: 'UA • Украина' },
    { code: 'HU', label: 'HU • Ungaria', labelEn: 'HU • Hungary', labelRu: 'HU • Венгрия' },
    { code: 'NL', label: 'NL • Olanda', labelEn: 'NL • Netherlands', labelRu: 'NL • Нидерланды' },
    { code: 'CH', label: 'CH • Elveția', labelEn: 'CH • Switzerland', labelRu: 'CH • Швейцария' },
  ];

export const VOD_SERVERS: Array<{ id: VodServerId; label: string }> = [
  {
    id: 'filelist_torrent',
    label: 'FileList.io (Filme & Seriale 4K) • Kinozal VIP (RU)',
  },
  {
    id: 'kinogram_hls',
    label: 'VK Video Direct (4K / 1080p Emisiuni & Seriale RU)',
  },
];

export const ON_SCREEN_KEYS_LATIN = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J',
  'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T',
  'U', 'V', 'W', 'X', 'Y', 'Z', '0', '1', '2', '3',
  '4', '5', '6', '7', '8', '9',
];

export const ON_SCREEN_KEYS_CYRILLIC = [
  'А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И', 'Й',
  'К', 'Л', 'М', 'Н', 'О', 'П', 'Р', 'С', 'Т', 'У',
  'Ф', 'Х', 'Ц', 'Ч', 'Ш', 'Щ', 'Ы', 'Э', 'Ю', 'Я',
];

export function formatWatchSeconds(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds || 0));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function getWatchProgressKeyForProfile(profileId = 'p1'): string {
  return !profileId || profileId === 'p1'
    ? WATCH_PROGRESS_STORAGE_KEY
    : `${WATCH_PROGRESS_STORAGE_KEY}_${profileId}`;
}

export function getSavedVodKeyForProfile(profileId = 'p1'): string {
  return !profileId || profileId === 'p1'
    ? SAVED_VOD_STORAGE_KEY
    : `${SAVED_VOD_STORAGE_KEY}_${profileId}`;
}

export function getWishlistVodKeyForProfile(profileId = 'p1'): string {
  return `aether_wishlist_vod_v1_${profileId || 'p1'}`;
}

export function sanitizeDeviceName(name?: string): string {
  if (!name) return '';
  return name.replace(/[^\p{L}\p{N}\s/().•-]/gu, '').replace(/\s+/g, ' ').trim();
}

/**
 * Canonical identity helpers & deduplication for VOD watch progress
 */
export function getVodCanonicalKey(
  itemOrEntry?: CinemetaItem | VodWatchProgressEntry | null,
  map?: Record<string, VodWatchProgressEntry> | null
): string | null {
  if (!itemOrEntry) return null;
  const item: CinemetaItem | undefined =
    'item' in itemOrEntry ? itemOrEntry.item : (itemOrEntry as CinemetaItem);
  if (!item) return null;

  const directKey = getSharedVodCanonicalKey(item as unknown as GenericVodItem);
  if (directKey?.startsWith('tt')) return directKey;

  if (map) {
    const existing = findWatchProgressEntry(map, item);
    if (existing?.item) {
      const existingKey = getSharedVodCanonicalKey(
        existing.item as unknown as GenericVodItem
      );
      if (existingKey?.startsWith('tt')) return existingKey;
    }
  }

  return directKey;
}

export function areVodItemsSame(
  a?: CinemetaItem | null,
  b?: CinemetaItem | null
): boolean {
  return areSharedVodItemsSame(
    a as unknown as GenericVodItem | null | undefined,
    b as unknown as GenericVodItem | null | undefined
  );
}

export function mergeTwoProgressEntries(
  base: VodWatchProgressEntry,
  incoming: VodWatchProgressEntry
): VodWatchProgressEntry {
  return mergeSharedProgressEntries(
    base as unknown as GenericWatchProgressEntry,
    incoming as unknown as GenericWatchProgressEntry
  ) as unknown as VodWatchProgressEntry;
}

export function isAdult18WatchItem(
  item?: Partial<CinemetaItem> | null
): boolean {
  return isAdult18VodItem(item as unknown as GenericVodItem | null | undefined);
}

export function deduplicateProgressMap(
  map: Record<string, VodWatchProgressEntry>
): Record<string, VodWatchProgressEntry> {
  if (!map || typeof map !== 'object') return {};
  const entries = Object.values(map).filter(
    (e) => e && typeof e === 'object' && e.item
  );
  if (entries.length <= 1) return map;
  return deduplicateSharedProgressMap(
    map as unknown as Record<string, GenericWatchProgressEntry>,
    { compact: false }
  ) as unknown as Record<string, VodWatchProgressEntry>;
}

export function findWatchProgressEntry(
  map: Record<string, VodWatchProgressEntry> | undefined | null,
  itemOrId: CinemetaItem | string | null | undefined
): VodWatchProgressEntry | undefined {
  if (!map || !itemOrId) return undefined;

  if (typeof itemOrId === 'string') {
    const rawId = itemOrId.trim();
    if (map[rawId]) return map[rawId];
    for (const entry of Object.values(map)) {
      if (!entry?.item) continue;
      if (
        entry.item.id === rawId ||
        entry.item.imdbId === rawId ||
        (rawId.startsWith('kp_') && entry.item.kpId === rawId.replace('kp_', '')) ||
        (entry.item.kpId && ('kp_' + entry.item.kpId) === rawId)
      ) {
        return entry;
      }
    }
    return undefined;
  }

  // It's a CinemetaItem
  if (map[itemOrId.id]) return map[itemOrId.id];
  const imdb = itemOrId.imdbId || (itemOrId.id?.startsWith('tt') ? itemOrId.id : null);
  if (imdb && map[imdb]) return map[imdb];
  const kp = itemOrId.kpId || (itemOrId.id?.startsWith('kp_') ? itemOrId.id.replace('kp_', '') : null);
  if (kp && map['kp_' + kp]) return map['kp_' + kp];

  for (const entry of Object.values(map)) {
    if (!entry?.item) continue;
    if (areVodItemsSame(entry.item, itemOrId)) {
      return entry;
    }
  }

  return undefined;
}

export function compactWatchProgressItem(
  item: CinemetaItem
): CinemetaItem {
  return compactSharedProgressItem(
    item as unknown as GenericVodItem
  ) as unknown as CinemetaItem;
}

export function loadWatchProgressMap(
  profileId = 'p1'
): Record<string, VodWatchProgressEntry> {
  const seedMap =
    (DEFAULT_SEED_PROGRESS_BY_PROFILE[profileId] as Record<
      string,
      VodWatchProgressEntry
    >) || {};
  try {
    const localFl = isLocalHomeServer();
    const sanitizeMap = (
      m: Record<string, VodWatchProgressEntry>
    ): Record<string, VodWatchProgressEntry> => {
      const out: Record<string, VodWatchProgressEntry> = {};
      for (const [key, val] of Object.entries(m)) {
        if (!val || typeof val !== 'object' || !val.item) continue;
        const nextVal: VodWatchProgressEntry = {
          ...val,
          item: compactWatchProgressItem(val.item),
        };
        if (
          !/^мама$|^mama$/i.test(String(nextVal.item.name || '').trim()) &&
          (String(nextVal.item.poster || '').includes('11303084') ||
            nextVal.item.imdbId === 'tt43353255' ||
            nextVal.item.nameOriginal === 'MAMA')
        ) {
          if (/жизнь\s+заново/i.test(String(nextVal.item.name || ''))) {
            nextVal.item.kpId = '7958160';
            nextVal.item.poster =
              'https://kinopoiskapiunofficial.tech/images/posters/kp/7958160.jpg';
            nextVal.item.background =
              'https://kinopoiskapiunofficial.tech/images/posters/kp/7958160.jpg';
            nextVal.item.description =
              '2026 год. Жизнь сорокалетнего врача скорой помощи Димы пошла под откос: жена ушла, коллеги презирают, а сам он живёт у деспотичной матери.';
          } else {
            nextVal.item.poster = undefined;
            nextVal.item.background = undefined;
          }
          delete nextVal.item.imdbId;
          delete nextVal.item.nameOriginal;
        }
        const isZvyozdy =
          key === 'tt31712367' ||
          key === 'kp_5508530' ||
          nextVal.item?.id === 'tt31712367' ||
          nextVal.item?.id === 'kp_5508530' ||
          String(nextVal.item?.kpId) === '5508530' ||
          nextVal.item?.name?.toLowerCase().includes('zvyozdy') ||
          nextVal.item?.name?.toLowerCase().includes('звёзд');
        if (isZvyozdy) {
          nextVal.item.poster = '/posters/zvyozdy.jpg';
          nextVal.item.background = '/posters/zvyozdy.jpg';
        }
        // Strict isolation: foreign content must NEVER be saved under kp_ or use Russian servers
        if (key === 'kp_1435343' || (key.startsWith('kp_') && !isRussianVodItem(nextVal.item))) {
          const canonicalImdb =
            nextVal.item?.imdbId ||
            (nextVal.item?.id?.startsWith('tt')
              ? nextVal.item.id
              : key === 'kp_1435343'
              ? 'tt13210838'
              : undefined);
          if (canonicalImdb && canonicalImdb.startsWith('tt')) {
            nextVal.item.id = canonicalImdb;
            nextVal.item.imdbId = canonicalImdb;
            nextVal.server = 'filelist_torrent';
            if (nextVal.subLang === 'ru') nextVal.subLang = 'ro';
            out[canonicalImdb] = nextVal;
          }
          continue; // Remove foreign kp_ entry from map
        }
        if (nextVal.deviceName) {
          nextVal.deviceName = sanitizeDeviceName(nextVal.deviceName);
        }
        if (!isRussianVodItem(nextVal.item)) {
          nextVal.server = 'filelist_torrent';
        } else if (
          !localFl &&
          (nextVal.server === 'filelist_torrent' ||
            nextVal.server === 'vidspark')
        ) {
          nextVal.server = 'kinogram_hls';
        }
        if (nextVal.episodeProgressMap && typeof nextVal.episodeProgressMap === 'object') {
          const cleanEpMap: typeof nextVal.episodeProgressMap = {};
          let hadCorrupted4500 = false;
          for (const [epK, epV] of Object.entries(nextVal.episodeProgressMap)) {
            if (!epV || typeof epV !== 'object') continue;
            if (epV.duration === 4500 && epV.currentTime >= 2500) {
              hadCorrupted4500 = true;
              continue;
            }
            cleanEpMap[epK] = epV;
          }
          if (
            key === 'tt31510819' &&
            (hadCorrupted4500 ||
              (nextVal.season === 2 &&
                nextVal.episode === 3 &&
                (nextVal.currentTime || 0) < 120))
          ) {
            delete cleanEpMap['S2E1'];
            if ((cleanEpMap['S2E3']?.currentTime || 0) < 120) {
              delete cleanEpMap['S2E3'];
            }
            nextVal.season = 2;
            nextVal.episode = 1;
            nextVal.currentTime = 0;
            if (localFl) {
              nextVal.server = 'filelist_torrent';
            }
          }
          nextVal.episodeProgressMap = cleanEpMap;
        }
        out[key] = nextVal;
      }
      return out;
    };
    const storageKey = getWatchProgressKeyForProfile(profileId);
    const seedAppliedKey = `filmio_seed_progress_v3_${profileId}`;
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      (Object.keys(parsed).length === 0 &&
        Object.keys(seedMap).length > 0 &&
        !localStorage.getItem(seedAppliedKey))
    ) {
      if (Object.keys(seedMap).length > 0) {
        const cloned = sanitizeMap(seedMap);
        localStorage.setItem(storageKey, JSON.stringify(cloned));
        localStorage.setItem(seedAppliedKey, '1');
        return cloned;
      }
      return {};
    }
    let mergedFromSeed = false;
    for (const [k, seedEntry] of Object.entries(seedMap)) {
      if (!seedEntry || typeof seedEntry !== 'object' || !seedEntry.item) continue;
      const existing = parsed[k];
      if (!existing) {
        parsed[k] = { ...seedEntry };
        mergedFromSeed = true;
      } else {
        const existingCleared =
          (existing.currentTime || 0) === 0 &&
          (!existing.episodeProgressMap ||
            Object.keys(existing.episodeProgressMap).length === 0) &&
          (existing.updatedAt || 0) > (seedEntry.updatedAt || 0);
        if (!existingCleared) {
          const mergedEpMap = {
            ...(seedEntry.episodeProgressMap || {}),
            ...(existing.episodeProgressMap || {}),
          };
          if (seedEntry.episodeProgressMap && existing.episodeProgressMap) {
            for (const [epK, epV] of Object.entries(seedEntry.episodeProgressMap)) {
              const curEp = existing.episodeProgressMap[epK];
              if (!curEp || (epV?.updatedAt || 0) > (curEp?.updatedAt || 0)) {
                mergedEpMap[epK] = epV;
              }
            }
          }
          if ((seedEntry.updatedAt || 0) > (existing.updatedAt || 0)) {
            parsed[k] = {
              ...existing,
              ...seedEntry,
              episodeProgressMap: mergedEpMap,
            };
            mergedFromSeed = true;
          } else if (
            Object.keys(mergedEpMap).length >
            Object.keys(existing.episodeProgressMap || {}).length
          ) {
            parsed[k] = {
              ...existing,
              episodeProgressMap: mergedEpMap,
            };
            mergedFromSeed = true;
          }
        }
      }
    }
    if (mergedFromSeed) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(parsed));
      } catch {
        // ignore
      }
    }
    return deduplicateProgressMap(sanitizeMap(parsed));
  } catch {
    return { ...seedMap };
  }
}

const CLOUD_PROGRESS_MIN_INTERVAL_MS = 75_000;
const KEEPALIVE_SAFE_BYTE_LIMIT = 56_000;
const lastCloudProgressPayloadByProf = new Map<string, string>();
const lastCloudProgressSentAtByProf = new Map<string, number>();
const pendingCloudProgressTimerByProf = new Map<string, number>();
const pendingCloudProgressDeltaByProf = new Map<
  string,
  Record<string, VodWatchProgressEntry>
>();
let cloudProgressFlushListenersAttached = false;

function getUtf8ByteLength(str: string): number {
  try {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str).length;
    }
  } catch {
    // fallback
  }
  return str.length * 2;
}

function requeueFailedCloudProgress(
  cleanProf: string,
  failedPayload: string,
  deltaObj?: Record<string, VodWatchProgressEntry>
): void {
  if (lastCloudProgressPayloadByProf.get(cleanProf) === failedPayload) {
    lastCloudProgressPayloadByProf.delete(cleanProf);
  }
  if (deltaObj && Object.keys(deltaObj).length > 0) {
    const existing = pendingCloudProgressDeltaByProf.get(cleanProf) || {};
    pendingCloudProgressDeltaByProf.set(cleanProf, {
      ...deltaObj,
      ...existing,
    });
  }
}

function dispatchCloudProgressPost(
  cleanProf: string,
  payload: string,
  isUnloading = false,
  deltaObj?: Record<string, VodWatchProgressEntry>
): void {
  if (lastCloudProgressPayloadByProf.get(cleanProf) === payload) return;
  lastCloudProgressPayloadByProf.set(cleanProf, payload);
  lastCloudProgressSentAtByProf.set(cleanProf, Date.now());
  pendingCloudProgressDeltaByProf.delete(cleanProf);

  const primaryUrl = `/api/tv-progress?profileId=${cleanProf}&ack=1`;
  const payloadBytes = getUtf8ByteLength(payload);
  // Only use sendBeacon / keepalive during actual page unload / backgrounding (Chromium 68 / WebOS can drop normal keepalive fetches)
  const allowKeepalive = isUnloading && payloadBytes <= KEEPALIVE_SAFE_BYTE_LIMIT;

  const sendViaFetch = (url: string) => {
    const reqInit: RequestInit = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      ...(allowKeepalive ? { keepalive: true } : {}),
    };
    try {
      fetch(url, reqInit)
        .then((res) => {
          if (!res.ok) {
            requeueFailedCloudProgress(cleanProf, payload, deltaObj);
          }
        })
        .catch(() => {
          requeueFailedCloudProgress(cleanProf, payload, deltaObj);
        });
    } catch {
      requeueFailedCloudProgress(cleanProf, payload, deltaObj);
    }
  };

  if (
    isUnloading &&
    payloadBytes <= KEEPALIVE_SAFE_BYTE_LIMIT &&
    typeof navigator !== 'undefined' &&
    typeof navigator.sendBeacon === 'function'
  ) {
    let beaconSent = false;
    try {
      beaconSent = navigator.sendBeacon(
        primaryUrl,
        new Blob([payload], { type: 'application/json' })
      );
    } catch {
      beaconSent = false;
    }
    if (!beaconSent) {
      sendViaFetch(primaryUrl);
    }
  } else {
    sendViaFetch(primaryUrl);
  }

  const servedByLocalNode =
    typeof window !== 'undefined' &&
    (window.location.port === '8769' ||
      /\.(lhr\.life|trycloudflare\.com|serveousercontent\.com)$/i.test(
        window.location.hostname
      ));
  if (isLocalHomeServer() && !servedByLocalNode) {
    const cloudUrl = `https://filmio.my/api/tv-progress?profileId=${cleanProf}&ack=1`;
    if (
      isUnloading &&
      payloadBytes <= KEEPALIVE_SAFE_BYTE_LIMIT &&
      typeof navigator !== 'undefined' &&
      typeof navigator.sendBeacon === 'function'
    ) {
      try {
        if (
          !navigator.sendBeacon(
            cloudUrl,
            new Blob([payload], { type: 'application/json' })
          )
        ) {
          sendViaFetch(cloudUrl);
        }
      } catch {
        sendViaFetch(cloudUrl);
      }
    } else {
      sendViaFetch(cloudUrl);
    }
  }
}

function ensureCloudProgressFlushListeners(): void {
  if (cloudProgressFlushListenersAttached || typeof window === 'undefined') return;
  cloudProgressFlushListenersAttached = true;
  const flushAllPending = () => {
    for (const [cleanProf, deltaMap] of pendingCloudProgressDeltaByProf.entries()) {
      const timerId = pendingCloudProgressTimerByProf.get(cleanProf);
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
        pendingCloudProgressTimerByProf.delete(cleanProf);
      }
      if (deltaMap && Object.keys(deltaMap).length > 0) {
        dispatchCloudProgressPost(cleanProf, JSON.stringify(deltaMap), true, deltaMap);
      }
    }
  };
  window.addEventListener('beforeunload', flushAllPending);
  window.addEventListener('pagehide', flushAllPending);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushAllPending();
    }
  });
}

export function saveWatchProgressMap(
  map: Record<string, VodWatchProgressEntry>,
  profileId = 'p1',
  options?: { immediateCloud?: boolean; changedKey?: string; skipCloud?: boolean }
): void {
  const cleanProf = encodeURIComponent(profileId || 'p1');
  const rawClean = deduplicateProgressMap(map);
  const cleanMap: Record<string, VodWatchProgressEntry> = {};
  for (const [k, v] of Object.entries(rawClean)) {
    if (!v || typeof v !== 'object') continue;
    cleanMap[k] = v.item ? { ...v, item: compactWatchProgressItem(v.item) } : v;
  }
  const fullPayload = JSON.stringify(cleanMap);
  try {
    localStorage.setItem(getWatchProgressKeyForProfile(profileId), fullPayload);
    localStorage.setItem(`filmio_seed_progress_v3_${profileId}`, '1');
  } catch {
    // ignore
  }
  if (options?.skipCloud) {
    return;
  }

  // Send compact delta when a specific changed entry is known (always < 2 KB -> instant + keepalive-safe)
  const changedKey = options?.changedKey;
  const deltaEntries: Record<string, VodWatchProgressEntry> =
    changedKey && cleanMap[changedKey]
      ? { [changedKey]: cleanMap[changedKey] }
      : cleanMap;
  const mergedDelta: Record<string, VodWatchProgressEntry> = {
    ...(pendingCloudProgressDeltaByProf.get(cleanProf) || {}),
    ...deltaEntries,
  };
  const networkPayload = JSON.stringify(mergedDelta);
  if (networkPayload === lastCloudProgressPayloadByProf.get(cleanProf)) {
    return;
  }

  ensureCloudProgressFlushListeners();
  const immediateCloud = options?.immediateCloud !== false;
  if (immediateCloud) {
    const existingTimer = pendingCloudProgressTimerByProf.get(cleanProf);
    if (existingTimer !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(existingTimer);
      pendingCloudProgressTimerByProf.delete(cleanProf);
    }
    dispatchCloudProgressPost(cleanProf, networkPayload, false, mergedDelta);
    return;
  }

  const lastSentAt = lastCloudProgressSentAtByProf.get(cleanProf) || 0;
  const elapsed = Date.now() - lastSentAt;
  if (elapsed >= CLOUD_PROGRESS_MIN_INTERVAL_MS) {
    const existingTimer = pendingCloudProgressTimerByProf.get(cleanProf);
    if (existingTimer !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(existingTimer);
      pendingCloudProgressTimerByProf.delete(cleanProf);
    }
    dispatchCloudProgressPost(cleanProf, networkPayload, false, mergedDelta);
    return;
  }

  pendingCloudProgressDeltaByProf.set(cleanProf, mergedDelta);
  if (
    !pendingCloudProgressTimerByProf.has(cleanProf) &&
    typeof window !== 'undefined'
  ) {
    const waitMs = Math.max(1000, CLOUD_PROGRESS_MIN_INTERVAL_MS - elapsed);
    const timerId = window.setTimeout(() => {
      pendingCloudProgressTimerByProf.delete(cleanProf);
      const queuedMap = pendingCloudProgressDeltaByProf.get(cleanProf);
      if (queuedMap && Object.keys(queuedMap).length > 0) {
        dispatchCloudProgressPost(cleanProf, JSON.stringify(queuedMap), false, queuedMap);
      }
    }, waitMs);
    pendingCloudProgressTimerByProf.set(cleanProf, timerId);
  }
}

export function loadSavedVodItems(profileId = 'p1'): CinemetaItem[] {
  const seedList =
    (DEFAULT_SEED_SAVED_BY_PROFILE[profileId] as CinemetaItem[]) || [];
  try {
    const storageKey = getSavedVodKeyForProfile(profileId);
    const seedSavedKey = `filmio_seed_saved_v3_${profileId}`;
    const raw = localStorage.getItem(storageKey);
    const removedMap = loadRemovedSavedVodMap(profileId);
    const notRemoved = (it: CinemetaItem | null | undefined): it is CinemetaItem => {
      if (!it || !it.id) return false;
      const remTs = Number(removedMap[it.id]) || 0;
      const itemTs = Number(it.savedAt) || 0;
      return remTs === 0 || itemTs > remTs;
    };
    const parsed = raw ? JSON.parse(raw) : null;
    const seedAlreadyApplied = Boolean(localStorage.getItem(seedSavedKey));
    if (!Array.isArray(parsed) || (parsed.length === 0 && seedList.length > 0 && !seedAlreadyApplied)) {
      if (seedList.length > 0 && !seedAlreadyApplied) {
        const cloned = seedList.filter(notRemoved);
        localStorage.setItem(storageKey, JSON.stringify(cloned));
        localStorage.setItem(seedSavedKey, '1');
        return cloned;
      }
      return Array.isArray(parsed) ? parsed.filter(notRemoved) : [];
    }
    if (!seedAlreadyApplied && seedList.length > 0) {
      const seen = new Set(parsed.map((x: CinemetaItem) => x?.id).filter(Boolean));
      const merged = parsed.filter(notRemoved);
      let added = merged.length !== parsed.length;
      for (const item of seedList) {
        if (notRemoved(item) && !seen.has(item.id)) {
          seen.add(item.id);
          merged.push(item);
          added = true;
        }
      }
      localStorage.setItem(seedSavedKey, '1');
      if (added) {
        localStorage.setItem(storageKey, JSON.stringify(merged));
      }
      return merged;
    }
    return parsed.filter(notRemoved);
  } catch {
    return [...seedList];
  }
}

export function loadRemovedSavedVodMap(profileId = 'p1'): Record<string, number> {
  try {
    const raw = localStorage.getItem(`aether_saved_vod_removed_v1_${profileId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function markSavedVodRemoved(
  id: string,
  removed: boolean,
  profileId = 'p1'
): Record<string, number> {
  const map = { ...loadRemovedSavedVodMap(profileId) };
  if (id) {
    if (removed) {
      map[id] = Date.now();
    } else {
      delete map[id];
    }
    try {
      localStorage.setItem(
        `aether_saved_vod_removed_v1_${profileId}`,
        JSON.stringify(map)
      );
    } catch {
      // ignore
    }
  }
  return map;
}

export function saveSavedVodItems(
  items: CinemetaItem[],
  profileId = 'p1',
  removedMapOverride?: Record<string, number>
): void {
  const cleanProf = encodeURIComponent(profileId || 'p1');
  try {
    localStorage.setItem(
      getSavedVodKeyForProfile(profileId),
      JSON.stringify(items)
    );
    localStorage.setItem(`filmio_seed_saved_v3_${profileId}`, '1');
  } catch {
    // ignore
  }
  const removedMap = removedMapOverride || loadRemovedSavedVodMap(profileId);
  const removedHeader = JSON.stringify(removedMap);
  const payload = JSON.stringify(items);
  try {
    fetch(`/api/tv-saved?profileId=${cleanProf}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Removed-Vod-Ids': removedHeader,
      },
      body: payload,
    }).catch(() => { });
  } catch {
    // ignore
  }
  const servedByLocalNode =
    typeof window !== 'undefined' &&
    (window.location.port === '8769' ||
      /\.(lhr\.life|trycloudflare\.com|serveousercontent\.com)$/i.test(
        window.location.hostname
      ));
  if (isLocalHomeServer() && !servedByLocalNode) {
    try {
      fetch(`https://filmio.my/api/tv-saved?profileId=${cleanProf}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Removed-Vod-Ids': removedHeader,
        },
        body: payload,
      }).catch(() => { });
    } catch {
      // ignore
    }
  }
}

export function loadRemovedWishlistVodMap(profileId = 'p1'): Record<string, number> {
  try {
    const raw = localStorage.getItem(`aether_wishlist_vod_removed_v1_${profileId || 'p1'}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function markWishlistVodRemoved(
  id: string,
  removed: boolean,
  profileId = 'p1'
): Record<string, number> {
  const map = { ...loadRemovedWishlistVodMap(profileId) };
  if (id) {
    if (removed) {
      map[id] = Date.now();
    } else {
      delete map[id];
    }
    try {
      localStorage.setItem(
        `aether_wishlist_vod_removed_v1_${profileId || 'p1'}`,
        JSON.stringify(map)
      );
    } catch {
      // ignore
    }
  }
  return map;
}

export function loadWishlistVodItems(profileId = 'p1'): CinemetaItem[] {
  try {
    const raw = localStorage.getItem(getWishlistVodKeyForProfile(profileId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const removedMap = loadRemovedWishlistVodMap(profileId);
    const seen = new Set<string>();
    return parsed.filter((it: CinemetaItem | null | undefined): it is CinemetaItem => {
      if (!it || !it.id || seen.has(it.id)) return false;
      const remTs = Number(removedMap[it.id]) || 0;
      const itemTs = Number(it.savedAt) || 0;
      if (remTs > 0 && itemTs <= remTs) return false;
      seen.add(it.id);
      return true;
    });
  } catch {
    return [];
  }
}

export function saveWishlistVodItems(
  items: CinemetaItem[],
  profileId = 'p1',
  removedMapOverride?: Record<string, number>
): void {
  const cleanProf = encodeURIComponent(profileId || 'p1');
  try {
    localStorage.setItem(getWishlistVodKeyForProfile(profileId), JSON.stringify(items));
  } catch {
    // ignore
  }
  const removedMap = removedMapOverride || loadRemovedWishlistVodMap(profileId);
  const removedHeader = JSON.stringify(removedMap);
  const payload = JSON.stringify(items);
  try {
    fetch(`/api/tv-wishlist?profileId=${cleanProf}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Removed-Vod-Ids': removedHeader,
      },
      body: payload,
    }).catch(() => { });
  } catch {
    // ignore
  }
  const servedByLocalNode =
    typeof window !== 'undefined' &&
    (window.location.port === '8769' ||
      /\.(lhr\.life|trycloudflare\.com|serveousercontent\.com)$/i.test(
        window.location.hostname
      ));
  if (isLocalHomeServer() && !servedByLocalNode) {
    try {
      fetch(`https://filmio.my/api/tv-wishlist?profileId=${cleanProf}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Removed-Vod-Ids': removedHeader,
        },
        body: payload,
      }).catch(() => { });
    } catch {
      // ignore
    }
  }
}

export function buildVodEmbedUrl(
  _server: VodServerId,
  _item: CinemetaItem,
  _season: number,
  _episode: number,
  _subLang: SubtitleLangId,
  _startSeconds: number,
  _fallbackImdbId?: string
): string {
  // STRICT FILMIO POLICY: Third-party website iframe players (vidsrc, vidspark, multiembed,
  // kinogram embed, etc.) are permanently disabled. All VOD plays exclusively via VodNativeHlsPlayer.
  return '';
}

export const SMART_TV_SETTINGS_STORAGE_KEY = 'aether_smart_tv_settings_v2';

export interface SmartTvSettings {
  uiLang: TvUiLang;
  defaultAudioPref: AudioTrackPreference;
  defaultSubLang: 'ro' | 'ru' | 'en' | 'es' | 'fr' | 'de' | 'off';
  defaultSubFontSize: TvSubFontSize;
  defaultSubFontPx?: number;
  defaultVideoQuality: TvPreferredQuality;
  defaultVodServer: 'auto_best' | VodServerId;
  osdAutoHideSec: 0 | 3 | 4 | 6 | 10;
  autoFullscreenOnPlay: boolean;
  tvTheme?: 'dark' | 'ambient';
}

export const DEFAULT_SMART_TV_SETTINGS: SmartTvSettings = {
  uiLang: 'ro',
  defaultAudioPref: 'original',
  defaultSubLang: 'ro',
  defaultSubFontSize: 'large',
  defaultSubFontPx: 24,
  defaultVideoQuality: 'max',
  defaultVodServer: 'auto_best',
  osdAutoHideSec: 6,
  autoFullscreenOnPlay: true,
  tvTheme: 'dark',
};

export const SMART_TV_AUDIO_OPTIONS: Array<{
  id: AudioTrackPreference;
  label: string;
  desc: string;
}> = [
    {
      id: 'original',
      label: 'Limba Originală (Eng.Original / Original)',
      desc: 'Selectează automat pista audio originală a filmului',
    },
    {
      id: 'ro',
      label: 'RO • Română (Dublaj / Audio RO când este disponibil)',
      desc: 'Selectează automat pista audio în limba română (sau original dacă nu există)',
    },
    {
      id: 'ru',
      label: 'RU • Dublaj Rusă (HDRezka / LostFilm / Дубляж)',
      desc: 'Selectează automat dublajul în limba rusă',
    },
    {
      id: 'uk',
      label: 'UA • Dublaj Ucraineană (Українська)',
      desc: 'Selectează automat pista audio în limba ucraineană',
    },
    {
      id: 'first',
      label: '1 • Prima pistă din listă (Default Server)',
      desc: 'Folosește prima pistă audio furnizată de server',
    },
  ];

export const SMART_TV_SUB_LANG_OPTIONS: Array<{
  id: SmartTvSettings['defaultSubLang'];
  label: string;
  desc: string;
}> = [
    {
      id: 'ro',
      label: 'RO • Română (prioritar RO, fallback RU/EN)',
      desc: 'Caută și încarcă automat subtitrarea în limba română',
    },
    {
      id: 'ru',
      label: 'RU • Русский (prioritar RU, fallback RO/EN)',
      desc: 'Caută și încarcă automat subtitrarea în limba rusă',
    },
    {
      id: 'en',
      label: 'EN • English (prioritar EN, fallback RO/RU)',
      desc: 'Caută și încarcă automat subtitrarea în limba engleză',
    },
    {
      id: 'es',
      label: 'ES • Español (prioritar ES)',
      desc: 'Caută și încarcă automat subtitrarea în limba spaniolă',
    },
    {
      id: 'fr',
      label: 'FR • Français (prioritar FR)',
      desc: 'Caută și încarcă automat subtitrarea în limba franceză',
    },
    {
      id: 'de',
      label: 'DE • Deutsch (prioritar DE)',
      desc: 'Caută și încarcă automat subtitrarea în limba germană',
    },
    {
      id: 'off',
      label: 'Oprit / Выкл (Fără subtitrare automată)',
      desc: 'Nu activa automat subtitrările la pornirea filmului',
    },
  ];

export const SMART_TV_SUB_SIZE_OPTIONS: Array<{
  id: TvSubFontSize;
  label: string;
}> = [
    { id: 'normal', label: 'Normal (100%)' },
    { id: 'large', label: 'Mare — Smart TV (125%)' },
    { id: 'xlarge', label: 'Foarte Mare — Cinema TV (150%)' },
  ];

export const SMART_TV_QUALITY_OPTIONS: Array<{
  id: TvPreferredQuality;
  label: string;
  desc: string;
}> = [
    {
      id: 'max',
      label: 'Maximă Disponibilă (4K UHD / 1080p Full HD)',
      desc: 'Forțează automat cea mai înaltă rezoluție (1080p DASH / 4K)',
    },
    {
      id: '1080',
      label: '1080p Full HD',
      desc: 'Preferă 1080p Full HD când este disponibil',
    },
    {
      id: '720',
      label: '720p HD',
      desc: 'Ideal pentru conexiuni medii sau economisire trafic',
    },
    {
      id: '480',
      label: '480p SD',
      desc: 'Pentru conexiuni lente',
    },
    {
      id: 'auto',
      label: 'Auto ABR (Adaptiv după viteza internetului)',
      desc: 'Ajustează dinamic calitatea video fără întreruperi',
    },
  ];

export const SMART_TV_SERVER_OPTIONS: Array<{
  id: SmartTvSettings['defaultVodServer'];
  label: string;
  desc: string;
}> = [
    {
      id: 'auto_best',
      label: 'Automat — FileList.io (Filme) + Kinozal & VK Video (Seriale RU)',
      desc: 'Selectează automat FileList pentru filme/seriale internaționale și Kinozal VIP / VK Video pentru producții rusești',
    },
    {
      id: 'filelist_torrent',
      label: 'S1: FileList.io & Kinozal VIP (4K UHD & 1080p BluRay)',
      desc: 'FileList pentru filme internaționale și Kinozal VIP pentru seriale/filme rusești',
    },
    {
      id: 'kinogram_hls',
      label: 'S2: VK Video Direct 4K & 1080p (Emisiuni & Seriale RU)',
      desc: 'Fluxuri directe 4K / 1080p oficiale din VK Video pentru show-uri și emisiuni TV rusești',
    },
  ];

export const SMART_TV_OSD_OPTIONS: Array<{
  id: SmartTvSettings['osdAutoHideSec'];
  label: string;
}> = [
    { id: 3, label: 'După 3 secunde (Rapid)' },
    { id: 4, label: 'După 4 secunde (Standard TV)' },
    { id: 6, label: 'După 6 secunde' },
    { id: 10, label: 'După 10 secunde' },
    { id: 0, label: 'Nu ascunde automat (Mereu vizibil)' },
  ];

export function getSmartTvSettingsKeyForProfile(profileId = 'p1'): string {
  return !profileId || profileId === 'p1'
    ? SMART_TV_SETTINGS_STORAGE_KEY
    : `${SMART_TV_SETTINGS_STORAGE_KEY}_${profileId}`;
}

export function loadSmartTvSettings(profileId?: string): SmartTvSettings {
  const targetPid = profileId || loadSharedActiveProfileId() || 'p1';
  try {
    const profileMedia = getActiveProfileMediaPrefs(targetPid);
    const raw = localStorage.getItem(
      getSmartTvSettingsKeyForProfile(targetPid)
    );
    const parsed: Partial<SmartTvSettings> & {
      subLangExplicitlySetInSettings?: boolean;
    } = raw ? JSON.parse(raw) : {};
    const profilesList = loadSharedProfiles();
    const targetProfile =
      profilesList.find((p) => p.id === targetPid) || profilesList[0];
    const explicitTheme = localStorage.getItem(`aether_tv_theme_${targetPid}`);
    const resolvedTheme: 'dark' | 'ambient' =
      explicitTheme === 'ambient' || explicitTheme === 'dark'
        ? explicitTheme
        : parsed.tvTheme === 'ambient' || parsed.tvTheme === 'dark'
          ? parsed.tvTheme
          : profileMedia.tvTheme === 'ambient' || profileMedia.tvTheme === 'dark'
            ? profileMedia.tvTheme
            : DEFAULT_SMART_TV_SETTINGS.tvTheme || 'dark';
    const hasDeviceSubLang = Boolean(
      localStorage.getItem(`aether_device_sub_lang_${targetPid}`)
    );
    const rawSubLang =
      profileMedia.defaultSubLang ||
      parsed.defaultSubLang ||
      DEFAULT_SMART_TV_SETTINGS.defaultSubLang;
    const effectiveDefaultSubLang =
      hasDeviceSubLang ||
      parsed.subLangExplicitlySetInSettings === true ||
      targetProfile?.uiLang === 'ru' ||
      rawSubLang === 'ro'
        ? rawSubLang
        : 'ro';
    const merged: SmartTvSettings = {
      ...DEFAULT_SMART_TV_SETTINGS,
      ...parsed,
      defaultAudioPref: profileMedia.defaultAudioPref || parsed.defaultAudioPref || DEFAULT_SMART_TV_SETTINGS.defaultAudioPref,
      defaultSubLang: effectiveDefaultSubLang,
      defaultSubFontSize: profileMedia.defaultSubFontSize || parsed.defaultSubFontSize || DEFAULT_SMART_TV_SETTINGS.defaultSubFontSize,
      defaultSubFontPx: profileMedia.defaultSubFontPx || parsed.defaultSubFontPx || DEFAULT_SMART_TV_SETTINGS.defaultSubFontPx,
      tvTheme: resolvedTheme,
    };
    if (merged.defaultVodServer === 'filelist_torrent' && !isLocalHomeServer()) {
      merged.defaultVodServer = 'auto_best';
    }
    return merged;
  } catch {
    return DEFAULT_SMART_TV_SETTINGS;
  }
}

export function saveSmartTvSettings(next: SmartTvSettings, profileId?: string) {
  const targetPid = profileId || loadSharedActiveProfileId() || 'p1';
  try {
    const resolvedTheme = next.tvTheme === 'ambient' ? 'ambient' : 'dark';
    const cleanNext: SmartTvSettings = {
      ...next,
      tvTheme: resolvedTheme,
    };
    localStorage.setItem(
      getSmartTvSettingsKeyForProfile(targetPid),
      JSON.stringify({
        ...cleanNext,
        subLangExplicitlySetInSettings: true,
      })
    );
    localStorage.setItem(`aether_tv_theme_${targetPid}`, resolvedTheme);
    saveActiveProfileMediaPrefs(
      {
        defaultAudioPref: cleanNext.defaultAudioPref,
        defaultSubLang: cleanNext.defaultSubLang,
        defaultSubFontSize: cleanNext.defaultSubFontSize,
        defaultSubFontPx:
          cleanNext.defaultSubFontPx ||
          (cleanNext.defaultSubFontSize === 'normal'
            ? 20
            : cleanNext.defaultSubFontSize === 'xlarge'
              ? 30
              : 24),
        tvTheme: resolvedTheme,
      },
      targetPid,
      { explicitFromSettings: true }
    );
  } catch {
    // ignore
  }
}

export interface StreamingPlatformDef {
  id: StreamingPlatformId;
  addonCode: 'nfx' | 'hbm' | 'atp' | 'dnp' | 'amp' | 'pmp';
  label: string;
  shortBadge: string;
  badgeClass: string;
  accentGradient: string;
  flagshipSeries: CinemetaItem[];
}

export const STREAMING_PLATFORMS: StreamingPlatformDef[] = [
  {
    id: 'netflix',
    addonCode: 'nfx',
    label: 'Netflix',
    shortBadge: 'N',
    badgeClass: 'bg-[#E50914] text-white',
    accentGradient: 'from-[#E50914]/25 via-[#E50914]/5 to-transparent',
    flagshipSeries: [
      { id: 'tt4574334', name: 'Stranger Things', type: 'series', releaseInfo: '2016–2025', imdbRating: '8.6' },
      { id: 'tt10919420', name: 'Squid Game', type: 'series', releaseInfo: '2021–2025', imdbRating: '8.0' },
      { id: 'tt13443470', name: 'Wednesday', type: 'series', releaseInfo: '2022–', imdbRating: '8.0' },
      { id: 'tt13210838', name: 'The Gentlemen', type: 'series', releaseInfo: '2024–', imdbRating: '8.1' },
      { id: 'tt2085059', name: 'Black Mirror', type: 'series', releaseInfo: '2011–', imdbRating: '8.7' },
      { id: 'tt6468322', name: 'Money Heist (La Casa de Papel)', type: 'series', releaseInfo: '2017–2021', imdbRating: '8.2' },
      { id: 'tt13918776', name: 'The Night Agent', type: 'series', releaseInfo: '2023–', imdbRating: '7.4' },
      { id: 'tt2707408', name: 'Narcos', type: 'series', releaseInfo: '2015–2017', imdbRating: '8.7' },
      { id: 'tt5180504', name: 'The Witcher', type: 'series', releaseInfo: '2019–', imdbRating: '7.9' },
      { id: 'tt2442560', name: 'Peaky Blinders', type: 'series', releaseInfo: '2013–2022', imdbRating: '8.7' },
      { id: 'tt5071412', name: 'Ozark', type: 'series', releaseInfo: '2017–2022', imdbRating: '8.5' },
      { id: 'tt5753856', name: 'Dark', type: 'series', releaseInfo: '2017–2020', imdbRating: '8.7' },
    ],
  },
  {
    id: 'hbo',
    addonCode: 'hbm',
    label: 'HBO Max',
    shortBadge: 'HBO',
    badgeClass: 'bg-purple-600 text-white',
    accentGradient: 'from-purple-600/25 via-purple-600/5 to-transparent',
    flagshipSeries: [
      { id: 'tt3581920', name: 'The Last of Us', type: 'series', releaseInfo: '2023–', imdbRating: '8.7' },
      { id: 'tt11198330', name: 'House of the Dragon', type: 'series', releaseInfo: '2022–', imdbRating: '8.4' },
      { id: 'tt15435876', name: 'The Penguin', type: 'series', releaseInfo: '2024', imdbRating: '8.6' },
      { id: 'tt0944947', name: 'Game of Thrones', type: 'series', releaseInfo: '2011–2019', imdbRating: '9.2' },
      { id: 'tt13406094', name: 'The White Lotus', type: 'series', releaseInfo: '2021–', imdbRating: '8.0' },
      { id: 'tt2356777', name: 'True Detective', type: 'series', releaseInfo: '2014–', imdbRating: '8.9' },
      { id: 'tt7660850', name: 'Succession', type: 'series', releaseInfo: '2018–2023', imdbRating: '8.8' },
      { id: 'tt7366338', name: 'Chernobyl', type: 'series', releaseInfo: '2019', imdbRating: '9.3' },
      { id: 'tt8772296', name: 'Euphoria', type: 'series', releaseInfo: '2019–', imdbRating: '8.3' },
      { id: 'tt0141842', name: 'The Sopranos', type: 'series', releaseInfo: '1999–2007', imdbRating: '9.2' },
      { id: 'tt10466872', name: 'Dune: Prophecy', type: 'series', releaseInfo: '2024–', imdbRating: '7.4' },
      { id: 'tt2017109', name: 'Banshee', type: 'series', releaseInfo: '2013–2016', imdbRating: '8.4' },
    ],
  },
  {
    id: 'apple',
    addonCode: 'atp',
    label: 'Apple TV+',
    shortBadge: 'tv+',
    badgeClass: 'bg-zinc-100 text-zinc-950',
    accentGradient: 'from-zinc-200/20 via-zinc-400/5 to-transparent',
    flagshipSeries: [
      { id: 'tt11280740', name: 'Severance', type: 'series', releaseInfo: '2022–', imdbRating: '8.7' },
      { id: 'tt14688458', name: 'Silo', type: 'series', releaseInfo: '2023–', imdbRating: '8.1' },
      { id: 'tt10986410', name: 'Ted Lasso', type: 'series', releaseInfo: '2020–2023', imdbRating: '8.8' },
      { id: 'tt5875444', name: 'Slow Horses', type: 'series', releaseInfo: '2022–', imdbRating: '8.3' },
      { id: 'tt19231492', name: 'Dark Matter', type: 'series', releaseInfo: '2024–', imdbRating: '7.7' },
      { id: 'tt0804484', name: 'Foundation', type: 'series', releaseInfo: '2021–', imdbRating: '7.6' },
      { id: 'tt7203552', name: 'The Morning Show', type: 'series', releaseInfo: '2019–', imdbRating: '8.1' },
      { id: 'tt17677860', name: 'Presumed Innocent', type: 'series', releaseInfo: '2024–', imdbRating: '7.7' },
      { id: 'tt15677150', name: 'Shrinking', type: 'series', releaseInfo: '2023–', imdbRating: '8.1' },
      { id: 'tt7772588', name: 'For All Mankind', type: 'series', releaseInfo: '2019–', imdbRating: '8.1' },
    ],
  },
  {
    id: 'disney',
    addonCode: 'dnp',
    label: 'Disney+',
    shortBadge: 'D+',
    badgeClass: 'bg-sky-500 text-zinc-950',
    accentGradient: 'from-sky-500/25 via-sky-500/5 to-transparent',
    flagshipSeries: [
      { id: 'tt2788316', name: 'Shōgun', type: 'series', releaseInfo: '2024–', imdbRating: '8.6' },
      { id: 'tt14452776', name: 'The Bear', type: 'series', releaseInfo: '2022–', imdbRating: '8.5' },
      { id: 'tt8111088', name: 'The Mandalorian', type: 'series', releaseInfo: '2019–', imdbRating: '8.6' },
      { id: 'tt9253284', name: 'Andor', type: 'series', releaseInfo: '2022–2025', imdbRating: '8.4' },
      { id: 'tt9140554', name: 'Loki', type: 'series', releaseInfo: '2021–2023', imdbRating: '8.2' },
      { id: 'tt12851524', name: 'Only Murders in the Building', type: 'series', releaseInfo: '2021–', imdbRating: '8.1' },
      { id: 'tt13623632', name: 'Alien: Earth', type: 'series', releaseInfo: '2025–', imdbRating: '7.5' },
    ],
  },
  {
    id: 'prime',
    addonCode: 'amp',
    label: 'Prime Video',
    shortBadge: 'PV',
    badgeClass: 'bg-[#00A8E1] text-zinc-950',
    accentGradient: 'from-[#00A8E1]/25 via-[#00A8E1]/5 to-transparent',
    flagshipSeries: [
      { id: 'tt12637874', name: 'Fallout', type: 'series', releaseInfo: '2024–', imdbRating: '8.3' },
      { id: 'tt1190634', name: 'The Boys', type: 'series', releaseInfo: '2019–', imdbRating: '8.7' },
      { id: 'tt9288030', name: 'Reacher', type: 'series', releaseInfo: '2022–', imdbRating: '8.0' },
      { id: 'tt6741278', name: 'Invincible', type: 'series', releaseInfo: '2021–', imdbRating: '8.7' },
      { id: 'tt7631058', name: 'The Lord of the Rings: The Rings of Power', type: 'series', releaseInfo: '2022–', imdbRating: '6.9' },
      { id: 'tt14044212', name: 'Mr. & Mrs. Smith', type: 'series', releaseInfo: '2024–', imdbRating: '7.0' },
      { id: 'tt11743610', name: 'The Terminal List', type: 'series', releaseInfo: '2022–', imdbRating: '7.9' },
      { id: 'tt5057054', name: 'Tom Clancy’s Jack Ryan', type: 'series', releaseInfo: '2018–2023', imdbRating: '8.0' },
    ],
  },
  {
    id: 'paramount',
    addonCode: 'pmp',
    label: 'SkyShowtime',
    shortBadge: 'SKY',
    badgeClass: 'bg-indigo-500 text-white',
    accentGradient: 'from-indigo-500/25 via-indigo-500/5 to-transparent',
    flagshipSeries: [
      { id: 'tt31510819', name: 'MobLand', type: 'series', releaseInfo: '2025–', imdbRating: '8.3' },
      { id: 'tt14186672', name: 'Landman', type: 'series', releaseInfo: '2024–', imdbRating: '8.2' },
      { id: 'tt16358384', name: 'Tulsa King', type: 'series', releaseInfo: '2022–', imdbRating: '8.0' },
      { id: 'tt4236770', name: 'Yellowstone', type: 'series', releaseInfo: '2018–2024', imdbRating: '8.7' },
      { id: 'tt13111078', name: 'Lioness', type: 'series', releaseInfo: '2023–', imdbRating: '7.8' },
      { id: 'tt11712058', name: 'Mayor of Kingstown', type: 'series', releaseInfo: '2021–', imdbRating: '8.2' },
      { id: 'tt18335752', name: '1923', type: 'series', releaseInfo: '2022–2025', imdbRating: '8.3' },
      { id: 'tt13991232', name: '1883', type: 'series', releaseInfo: '2021–2022', imdbRating: '8.7' },
      { id: 'tt32252772', name: 'Dexter: Original Sin', type: 'series', releaseInfo: '2024–', imdbRating: '8.2' },
      { id: 'tt24053860', name: 'The Day of the Jackal', type: 'series', releaseInfo: '2024–', imdbRating: '8.2' },
      { id: 'tt2934286', name: 'Halo', type: 'series', releaseInfo: '2022–2024', imdbRating: '7.3' },
    ],
  },
];

export function isStreamingPlatformSection(
  sec: TvSectionId
): sec is StreamingPlatformId {
  return (
    sec === 'netflix' ||
    sec === 'hbo' ||
    sec === 'apple' ||
    sec === 'disney' ||
    sec === 'prime' ||
    sec === 'paramount'
  );
}

/**
 * Extracts the production year from a VOD item (`releaseInfo`, `year`, or `released`)
 * so catalogs can be sorted newest-first (2026 -> 2025 -> 2024 -> ...).
 */
export function extractVodProductionYear(item: {
  releaseInfo?: string;
  year?: string | number;
  released?: string;
}): number {
  const raw = String(
    item.releaseInfo || item.year || item.released || ''
  ).trim();
  const matches = raw.match(/\b(19\d{2}|20\d{2})\b/g);
  if (matches && matches.length > 0) {
    return Math.max(...matches.map((m) => parseInt(m, 10)));
  }
  return 0;
}

export const extractProductionYear = extractVodProductionYear;

/**
 * Sorts VOD items strictly by newest production year first, using release date and IMDb rating as tie-breakers.
 */
export function sortVodItemsByProductionYear<
  T extends {
    releaseInfo?: string;
    year?: string | number;
    released?: string;
    imdbRating?: string;
    ratingKinopoisk?: string;
  },
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const yearA = extractVodProductionYear(a);
    const yearB = extractVodProductionYear(b);
    if (yearB !== yearA) {
      return yearB - yearA;
    }
    const ratingA = parseFloat(String(a.imdbRating || a.ratingKinopoisk || '0')) || 0;
    const ratingB = parseFloat(String(b.imdbRating || b.ratingKinopoisk || '0')) || 0;
    const hasRatingA = ratingA > 0 ? 1 : 0;
    const hasRatingB = ratingB > 0 ? 1 : 0;
    if (hasRatingB !== hasRatingA) {
      return hasRatingB - hasRatingA;
    }
    const dateA = a.released ? Date.parse(a.released) || 0 : 0;
    const dateB = b.released ? Date.parse(b.released) || 0 : 0;
    if (dateB !== dateA) {
      return dateB - dateA;
    }
    return ratingB - ratingA;
  });
}

function normalizeVodTitleKey(raw?: string): string {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .replace(/\s*\(s\d+[^)]*\)\s*/gi, ' ')
    .replace(/\bs\d{1,2}[.\s_-]*e\d{1,2}\b/gi, ' ')
    .replace(/\b(сезон|season|sezonul)\s*\d+\b/gi, ' ')
    .replace(/\(\d{4}(?:[-–]\d{0,4})?\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

export function deduplicateVodItems(
  items: CinemetaItem[],
  searchQuery?: string
): CinemetaItem[] {
  const result: CinemetaItem[] = [];
  const byImdb = new Map<string, number>();
  const byKp = new Map<string, number>();
  const byTitleKey = new Map<string, number>();

  const mergeTwo = (base: CinemetaItem, incoming: CinemetaItem): CinemetaItem => {
    const baseIsImdb = base.id.startsWith('tt');
    const incIsImdb = incoming.id.startsWith('tt');
    const baseRating = parseFloat(String(base.imdbRating || base.ratingKinopoisk || '0')) || 0;
    const incRating = parseFloat(String(incoming.imdbRating || incoming.ratingKinopoisk || '0')) || 0;
    const baseYear = extractVodProductionYear(base);
    const incYear = extractVodProductionYear(incoming);

    const preferIncomingAsPrimary =
      (!baseIsImdb && incIsImdb) ||
      (baseIsImdb === incIsImdb &&
        incRating > baseRating &&
        (incYear >= baseYear || baseYear === 0));

    const primary = preferIncomingAsPrimary ? incoming : base;
    const secondary = preferIncomingAsPrimary ? base : incoming;

    return {
      ...secondary,
      ...primary,
      id: baseIsImdb ? base.id : incIsImdb ? incoming.id : primary.id,
      imdbId:
        primary.imdbId ||
        secondary.imdbId ||
        (baseIsImdb ? base.id : incIsImdb ? incoming.id : undefined),
      kpId: primary.kpId || secondary.kpId,
      flTorrentId: primary.flTorrentId || secondary.flTorrentId,
      releaseTitle: primary.releaseTitle || secondary.releaseTitle,
      nameOriginal: primary.nameOriginal || secondary.nameOriginal,
      releaseInfo: primary.releaseInfo || secondary.releaseInfo,
      country: primary.country || secondary.country,
      ratingKinopoisk: primary.ratingKinopoisk || secondary.ratingKinopoisk,
      imdbRating:
        baseRating >= incRating
          ? base.imdbRating || incoming.imdbRating
          : incoming.imdbRating || base.imdbRating,
      poster:
        primary.poster && !primary.poster.includes('no-poster')
          ? primary.poster
          : secondary.poster,
      background: primary.background || secondary.background,
      seasonsCount: primary.seasonsCount || secondary.seasonsCount,
      episodesCount: primary.episodesCount || secondary.episodesCount,
    };
  };

  for (const rawItem of items) {
    if (!rawItem || !rawItem.name) continue;
    if (rawItem.poster && rawItem.poster.includes('no-poster')) continue;

    const yearNum = extractVodProductionYear(rawItem);
    const ratingNum =
      parseFloat(String(rawItem.imdbRating || rawItem.ratingKinopoisk || '0')) || 0;
    // Skip empty/unreleased placeholder entries in search that have neither a release year nor an IMDb rating
    if (searchQuery && yearNum === 0 && ratingNum === 0) {
      continue;
    }

    const rawImdb = String(
      rawItem.imdbId ||
      (rawItem as { imdb_id?: string }).imdb_id ||
      (rawItem.id.startsWith('tt') ? rawItem.id : '')
    )
      .split(':')[0]
      .trim();
    const validImdb = /^tt\d+$/.test(rawImdb) ? rawImdb : '';
    const validKp =
      rawItem.kpId ||
      (rawItem.id.startsWith('kp_') ? rawItem.id.replace(/^kp_/, '') : '');

    const item: CinemetaItem = {
      ...rawItem,
      id: validImdb || rawItem.id,
      imdbId: validImdb || rawItem.imdbId,
      kpId: validKp || rawItem.kpId,
    };

    const normName = normalizeVodTitleKey(item.name);
    const normOrig = normalizeVodTitleKey(item.nameOriginal);
    const yearBucket = yearNum > 0 ? String(yearNum) : 'any';
    const titleKeys = Array.from(
      new Set(
        [
          normName ? `${item.type}_${normName}_${yearBucket}` : '',
          normOrig ? `${item.type}_${normOrig}_${yearBucket}` : '',
          normName ? `${normName}_${yearBucket}` : '',
          normOrig ? `${normOrig}_${yearBucket}` : '',
        ].filter(Boolean)
      )
    );

    let existingIdx: number | undefined;
    if (validImdb && byImdb.has(validImdb)) {
      existingIdx = byImdb.get(validImdb);
    } else if (validKp && byKp.has(validKp)) {
      existingIdx = byKp.get(validKp);
    } else {
      for (const tk of titleKeys) {
        if (byTitleKey.has(tk)) {
          existingIdx = byTitleKey.get(tk);
          break;
        }
      }
    }

    if (existingIdx !== undefined) {
      const merged = mergeTwo(result[existingIdx], item);
      result[existingIdx] = merged;
      if (merged.imdbId) byImdb.set(merged.imdbId, existingIdx);
      if (merged.kpId) byKp.set(merged.kpId, existingIdx);
      for (const tk of titleKeys) byTitleKey.set(tk, existingIdx);
    } else {
      const idx = result.length;
      result.push(item);
      if (validImdb) byImdb.set(validImdb, idx);
      if (validKp) byKp.set(validKp, idx);
      for (const tk of titleKeys) byTitleKey.set(tk, idx);
    }
  }

  if (!searchQuery) {
    return sortVodItemsByProductionYear(result);
  }

  const qNorm = normalizeVodTitleKey(searchQuery);
  return [...result].sort((a, b) => {
    const aName = normalizeVodTitleKey(a.name);
    const aOrig = normalizeVodTitleKey(a.nameOriginal);
    const bName = normalizeVodTitleKey(b.name);
    const bOrig = normalizeVodTitleKey(b.nameOriginal);

    const scoreMatch = (
      n1: string,
      n2: string,
      raw1?: string,
      raw2?: string
    ) => {
      if (!qNorm) return 0;
      if (n1 === qNorm || n2 === qNorm) return 5;
      if (n1.startsWith(qNorm) || n2.startsWith(qNorm)) return 4;
      if (n1.includes(qNorm) || n2.includes(qNorm)) return 3;
      const smartScore = Math.max(
        scoreSmartSearchMatch(raw1, searchQuery),
        scoreSmartSearchMatch(raw2, searchQuery)
      );
      if (smartScore >= 5) return 5;
      if (smartScore >= 4) return 4;
      if (smartScore >= 3) return 3;
      if (smartScore >= 2) return 2;
      if (smartScore >= 1) return 1;
      return 0;
    };

    const sa = scoreMatch(aName, aOrig, a.name, a.nameOriginal);
    const sb = scoreMatch(bName, bOrig, b.name, b.nameOriginal);
    if (sb !== sa) return sb - sa;

    const ya = extractVodProductionYear(a);
    const yb = extractVodProductionYear(b);
    if (yb !== ya) return yb - ya;

    const ra = parseFloat(String(a.imdbRating || '0')) || 0;
    const rb = parseFloat(String(b.imdbRating || '0')) || 0;
    return rb - ra;
  });
}

export function deduplicateFileListItems(
  items: FileListTorrentInfo[]
): FileListTorrentInfo[] {
  const out: FileListTorrentInfo[] = [];
  const byKey = new Map<string, number>();

  for (const item of items) {
    if (!item) continue;
    const cleanImdb =
      item.imdbId && /^tt\d+$/.test(item.imdbId.trim())
        ? item.imdbId.trim()
        : '';
    const cleanTitle = normalizeVodTitleKey(item.name || item.releaseTitle);
    const key = cleanImdb
      ? `${item.type}_${cleanImdb}`
      : `${item.type}_${cleanTitle}_${item.year || ''}`;
    if (!key) continue;

    const existingIdx = byKey.get(key);
    if (existingIdx === undefined) {
      byKey.set(key, out.length);
      out.push({
        ...item,
        name:
          item.type === 'series'
            ? item.name.replace(/\s*\(S\d+[^)]*\)\s*/gi, '').trim() || item.name
            : item.name,
      });
    } else {
      const prev = out[existingIdx];
      // Prefer 4K or higher seeders as representative card
      const prevScore =
        (prev.quality === '4K UHD' ? 1000 : prev.quality === '1080p Full HD' ? 500 : 100) +
        Math.min(prev.seeders || 0, 500);
      const curScore =
        (item.quality === '4K UHD' ? 1000 : item.quality === '1080p Full HD' ? 500 : 100) +
        Math.min(item.seeders || 0, 500);
      if (curScore > prevScore) {
        out[existingIdx] = {
          ...item,
          name:
            item.type === 'series'
              ? item.name.replace(/\s*\(S\d+[^)]*\)\s*/gi, '').trim() || item.name
              : item.name,
        };
      }
    }
  }
  return out;
}

export interface YouTubeVideoCardItem {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  durationSec: number;
  views: string;
  published: string;
  thumb: string;
  isLive?: boolean;
}

export interface YouTubeCategoryDef {
  id: string;
  label: string;
  query: string;
}

export const YOUTUBE_CATEGORIES: YouTubeCategoryDef[] = [
  { id: 'trending_ro', label: 'Trending RO', query: 'trending romania 2026 oficial' },
  { id: 'music_ro', label: 'Muzică RO 4K', query: 'muzica romaneasca noua oficial 4k' },
  { id: 'podcasts_ro', label: 'Podcasturi RO', query: 'podcast romania 2026 episod complet' },
  { id: 'comedy_ro', label: 'Stand-Up & Umor', query: 'stand up comedy romania complet' },
  { id: 'movies_ro', label: 'Filme & Documentare', query: 'documentar romania istorie natura hd' },
  { id: 'manele_party', label: 'Petrecere & Hits', query: 'muzica de petrecere top hituri romania' },
  { id: 'hits_intl', label: 'Top Hits Global', query: 'top music videos 4k hits official' },
  { id: 'kids_ro', label: 'Pentru Copii', query: 'desene animate in romana episoade complete' },
];



