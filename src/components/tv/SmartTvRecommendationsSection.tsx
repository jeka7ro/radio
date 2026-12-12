import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Clapperboard,
  Tv,
  Star,
  TrendingUp,
  Sparkles,
  RefreshCw,
  Loader2,
  Heart,
  ListPlus,
  ListChecks,
  EyeOff,
  Globe,
} from 'lucide-react';
import {
  CinemetaItem,
  VodWatchProgressEntry,
  findWatchProgressEntry,
  handleVodPosterImgError,
  isVodEntryWatched,
  resolveSafeVodPosterUrl,
} from '../../views/smartTvLampaHelpers';
import { VodPosterWatchedControl } from '../common/VodPosterWatchedControl';
import {
  RecommendationMediaFilter,
  RecommendationOrigin,
  RecommendationSortMode,
  RecommendedVodItem,
  mergeRecommendationLists,
  normalizeForeignRecommendationItems,
  normalizeRussianRecommendationItems,
  rankRecommendations,
} from '../../utils/recommendationsEngine';

interface OriginCacheEntry {
  movies: RecommendedVodItem[];
  series: RecommendedVodItem[];
  fetchedAt: number;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const KP_API_KEY = '8c8e1a50-6322-4135-8875-5d40a5420d86';
const memRecCache: Partial<Record<RecommendationOrigin, OriginCacheEntry>> = {};

function loadSessionCache(origin: RecommendationOrigin): OriginCacheEntry | null {
  const mem = memRecCache[origin];
  if (mem && Date.now() - mem.fetchedAt < CACHE_TTL_MS) {
    return mem;
  }
  try {
    const raw = sessionStorage.getItem(`filmio_rec_cache_v1_${origin}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OriginCacheEntry;
    if (
      parsed &&
      Array.isArray(parsed.movies) &&
      Array.isArray(parsed.series) &&
      Date.now() - (parsed.fetchedAt || 0) < CACHE_TTL_MS
    ) {
      memRecCache[origin] = parsed;
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function saveSessionCache(origin: RecommendationOrigin, entry: OriginCacheEntry): void {
  memRecCache[origin] = entry;
  try {
    sessionStorage.setItem(`filmio_rec_cache_v1_${origin}`, JSON.stringify(entry));
  } catch {
    // ignore quota
  }
}

async function fetchJsonSafe(url: string, headers?: Record<string, string>): Promise<any | null> {
  try {
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchOriginRecommendations(
  origin: RecommendationOrigin
): Promise<OriginCacheEntry> {
  if (origin === 'foreign') {
    const [mTop1, mTop2, mImdb, sTop1, sTop2, sImdb] = await Promise.all([
      fetchJsonSafe('https://v3-cinemeta.strem.io/catalog/movie/top.json'),
      fetchJsonSafe('https://v3-cinemeta.strem.io/catalog/movie/top/skip=50.json'),
      fetchJsonSafe('https://v3-cinemeta.strem.io/catalog/movie/imdbRating.json'),
      fetchJsonSafe('https://v3-cinemeta.strem.io/catalog/series/top.json'),
      fetchJsonSafe('https://v3-cinemeta.strem.io/catalog/series/top/skip=50.json'),
      fetchJsonSafe('https://v3-cinemeta.strem.io/catalog/series/imdbRating.json'),
    ]);

    const movies = mergeRecommendationLists([
      normalizeForeignRecommendationItems(Array.isArray(mTop1?.metas) ? mTop1.metas : [], 'movie', 0, 6.0),
      normalizeForeignRecommendationItems(Array.isArray(mTop2?.metas) ? mTop2.metas : [], 'movie', 60, 6.0),
      normalizeForeignRecommendationItems(Array.isArray(mImdb?.metas) ? mImdb.metas : [], 'movie', 140, 7.2),
    ]);
    const series = mergeRecommendationLists([
      normalizeForeignRecommendationItems(Array.isArray(sTop1?.metas) ? sTop1.metas : [], 'series', 0, 6.0),
      normalizeForeignRecommendationItems(Array.isArray(sTop2?.metas) ? sTop2.metas : [], 'series', 60, 6.0),
      normalizeForeignRecommendationItems(Array.isArray(sImdb?.metas) ? sImdb.metas : [], 'series', 140, 7.4),
    ]);

    return { movies, series, fetchedAt: Date.now() };
  }

  // Russian live rankings from Kinopoisk API (most-voted genuinely popular RU Movies & Series with IMDb + KP ratings)
  const kpHeaders = { 'X-API-KEY': KP_API_KEY };
  const curYear = new Date().getFullYear();
  const [ruM1, ruM2, ruMRecent, ruS1, ruS2, ruSRecent] = await Promise.all([
    fetchJsonSafe(
      `https://kinopoiskapiunofficial.tech/api/v2.2/films?countries=34&type=FILM&order=NUM_VOTE&ratingFrom=6.5&yearFrom=2014&yearTo=${curYear}&page=1`,
      kpHeaders
    ),
    fetchJsonSafe(
      `https://kinopoiskapiunofficial.tech/api/v2.2/films?countries=34&type=FILM&order=NUM_VOTE&ratingFrom=6.5&yearFrom=2014&yearTo=${curYear}&page=2`,
      kpHeaders
    ),
    fetchJsonSafe(
      `https://kinopoiskapiunofficial.tech/api/v2.2/films?countries=34&type=FILM&order=NUM_VOTE&ratingFrom=6.4&yearFrom=${curYear - 2}&yearTo=${curYear}&page=1`,
      kpHeaders
    ),
    fetchJsonSafe(
      `https://kinopoiskapiunofficial.tech/api/v2.2/films?countries=34&type=TV_SERIES&order=NUM_VOTE&ratingFrom=6.8&yearFrom=2014&yearTo=${curYear}&page=1`,
      kpHeaders
    ),
    fetchJsonSafe(
      `https://kinopoiskapiunofficial.tech/api/v2.2/films?countries=34&type=TV_SERIES&order=NUM_VOTE&ratingFrom=6.8&yearFrom=2014&yearTo=${curYear}&page=2`,
      kpHeaders
    ),
    fetchJsonSafe(
      `https://kinopoiskapiunofficial.tech/api/v2.2/films?countries=34&type=TV_SERIES&order=NUM_VOTE&ratingFrom=6.6&yearFrom=${curYear - 2}&yearTo=${curYear}&page=1`,
      kpHeaders
    ),
  ]);

  const movies = mergeRecommendationLists([
    normalizeRussianRecommendationItems(Array.isArray(ruM1?.items) ? ruM1.items : [], 'movie', 0, 6.2),
    normalizeRussianRecommendationItems(Array.isArray(ruMRecent?.items) ? ruMRecent.items : [], 'movie', 25, 6.2),
    normalizeRussianRecommendationItems(Array.isArray(ruM2?.items) ? ruM2.items : [], 'movie', 50, 6.2),
  ]);
  const series = mergeRecommendationLists([
    normalizeRussianRecommendationItems(Array.isArray(ruS1?.items) ? ruS1.items : [], 'series', 0, 6.4),
    normalizeRussianRecommendationItems(Array.isArray(ruSRecent?.items) ? ruSRecent.items : [], 'series', 25, 6.4),
    normalizeRussianRecommendationItems(Array.isArray(ruS2?.items) ? ruS2.items : [], 'series', 50, 6.4),
  ]);

  return { movies, series, fetchedAt: Date.now() };
}

export interface SmartTvRecommendationsSectionProps {
  canAccessRussian: boolean;
  watchProgressMap: Record<string, VodWatchProgressEntry>;
  savedVodItems: CinemetaItem[];
  wishlistVodItems: CinemetaItem[];
  seriesEpStatsMap: Record<string, any>;
  onOpenVod: (item: CinemetaItem) => void;
  onFocusVodItem: (item: CinemetaItem) => void;
  onToggleSaveVodItem: (item: CinemetaItem) => void;
  onToggleWishlistVodItem: (item: CinemetaItem) => void;
  onToggleWatchedStatus: (
    item: CinemetaItem,
    season?: number,
    episode?: number,
    options?: { wholeSeries?: boolean }
  ) => void;
  tr: (ro: string, en: string, ru: string) => string;
}

export const SmartTvRecommendationsSection: React.FC<SmartTvRecommendationsSectionProps> = ({
  canAccessRussian,
  watchProgressMap,
  savedVodItems,
  wishlistVodItems,
  seriesEpStatsMap,
  onOpenVod,
  onFocusVodItem,
  onToggleSaveVodItem,
  onToggleWishlistVodItem,
  onToggleWatchedStatus,
  tr,
}) => {
  const [origin, setOrigin] = useState<RecommendationOrigin>('foreign');
  const [sortMode, setSortMode] = useState<RecommendationSortMode>('popular');
  const [mediaFilter, setMediaFilter] = useState<RecommendationMediaFilter>('both');
  const [hideWatched, setHideWatched] = useState<boolean>(false);
  const [dataByOrigin, setDataByOrigin] = useState<
    Partial<Record<RecommendationOrigin, OriginCacheEntry>>
  >(() => {
    const initial: Partial<Record<RecommendationOrigin, OriginCacheEntry>> = {};
    const f = loadSessionCache('foreign');
    if (f) initial.foreign = f;
    const r = loadSessionCache('russian');
    if (r) initial.russian = r;
    return initial;
  });
  const [loadingOrigin, setLoadingOrigin] = useState<RecommendationOrigin | null>(null);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const effectiveOrigin: RecommendationOrigin =
    origin === 'russian' && !canAccessRussian ? 'foreign' : origin;

  const loadOriginData = useCallback(async (targetOrigin: RecommendationOrigin, force = false) => {
    if (!force) {
      const cached = loadSessionCache(targetOrigin);
      if (cached) {
        setDataByOrigin((prev) => (prev[targetOrigin] === cached ? prev : { ...prev, [targetOrigin]: cached }));
        return;
      }
    }
    setLoadingOrigin(targetOrigin);
    const fresh = await fetchOriginRecommendations(targetOrigin);
    if (!mountedRef.current) return;
    if (fresh.movies.length > 0 || fresh.series.length > 0) {
      saveSessionCache(targetOrigin, fresh);
      setDataByOrigin((prev) => ({ ...prev, [targetOrigin]: fresh }));
    }
    setLoadingOrigin((cur) => (cur === targetOrigin ? null : cur));
  }, []);

  useEffect(() => {
    void loadOriginData(effectiveOrigin, false);
  }, [effectiveOrigin, loadOriginData]);

  const activeData = dataByOrigin[effectiveOrigin];
  const isLoading = loadingOrigin === effectiveOrigin && !activeData;
  const isRefreshing = loadingOrigin === effectiveOrigin && Boolean(activeData);

  const isItemWatched = useCallback(
    (item: RecommendedVodItem) => {
      const entry = findWatchProgressEntry(watchProgressMap, item);
      const stats = seriesEpStatsMap[item.id] || (item.imdbId ? seriesEpStatsMap[item.imdbId] : undefined);
      return isVodEntryWatched(entry, stats);
    },
    [watchProgressMap, seriesEpStatsMap]
  );

  const shelfLimit = mediaFilter === 'both' ? 12 : 36;

  const rankedMovies = useMemo(
    () =>
      rankRecommendations(activeData?.movies || [], sortMode, {
        hideWatched,
        isWatched: isItemWatched,
        limit: shelfLimit,
      }),
    [activeData?.movies, sortMode, hideWatched, isItemWatched, shelfLimit]
  );

  const rankedSeries = useMemo(
    () =>
      rankRecommendations(activeData?.series || [], sortMode, {
        hideWatched,
        isWatched: isItemWatched,
        limit: shelfLimit,
      }),
    [activeData?.series, sortMode, hideWatched, isItemWatched, shelfLimit]
  );

  const renderRankBadgeStyle = (rank: number): string => {
    if (rank === 1) {
      return 'bg-[#E2BE74] text-[#141414] border-[#f6dfa8] shadow-[0_6px_16px_rgba(226,190,116,0.45)]';
    }
    if (rank === 2) {
      return 'bg-zinc-200 text-zinc-950 border-white/80 shadow-md';
    }
    if (rank === 3) {
      return 'bg-amber-600/95 text-white border-amber-300/60 shadow-md';
    }
    return 'bg-black/80 text-zinc-100 border-white/15 backdrop-blur-md';
  };

  const renderRankedGrid = (
    items: RecommendedVodItem[],
    mediaKind: 'movie' | 'series'
  ) => {
    const isForeign = effectiveOrigin === 'foreign';
    const heading =
      mediaKind === 'movie'
        ? isForeign
          ? tr('Top Filme Străine', 'Top Foreign Movies', 'Топ Зарубежные Фильмы')
          : tr('Top Filme Rusești', 'Top Russian Movies', 'Топ Русские Фильмы')
        : isForeign
          ? tr('Top Seriale Străine', 'Top Foreign Series', 'Топ Зарубежные Сериалы')
          : tr('Top Seriale Rusești', 'Top Russian Series', 'Топ Русские Сериалы');

    const totalAvailable =
      mediaKind === 'movie'
        ? (activeData?.movies?.length || 0)
        : (activeData?.series?.length || 0);

    return (
      <section data-rec-shelf={mediaKind} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[#E2BE74]/15 border border-[#E2BE74]/35 text-[#E2BE74] flex items-center justify-center shrink-0">
              {mediaKind === 'movie' ? (
                <Clapperboard className="w-4 h-4" />
              ) : (
                <Tv className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight flex items-center gap-2">
                <span>{heading}</span>
                <span className="text-xs font-semibold text-zinc-400 tabular-nums">
                  ({items.length})
                </span>
              </h3>
            </div>
          </div>

          {mediaFilter === 'both' && totalAvailable > items.length && (
            <button
              type="button"
              onClick={() => setMediaFilter(mediaKind)}
              className="h-9 px-4 rounded-full bg-white/[0.07] hover:bg-white hover:text-[#141414] focus:bg-white focus:text-[#141414] border border-white/15 text-xs font-bold text-zinc-200 transition-all cursor-pointer focus:outline-none"
            >
              {tr(`Vezi toate (${totalAvailable}) →`, `See all (${totalAvailable}) →`, `Смотреть все (${totalAvailable}) →`)}
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="py-10 px-6 rounded-2xl bg-white/[0.03] border border-white/10 text-center text-sm text-zinc-400">
            {hideWatched
              ? tr(
                  'Ai vizionat deja toate titlurile din acest top. Dezactivează „Ascunde văzute” pentru a le revedea.',
                  'You have already watched all titles in this ranking. Turn off "Hide watched" to see them.',
                  'Вы уже посмотрели все фильмы из этого топа.'
                )
              : tr(
                  'Nu s-au putut încărca titlurile acum. Apasă „Actualizează”.',
                  'Could not load titles right now. Click Refresh.',
                  'Не удалось загрузить список. Нажмите «Обновить».'
                )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(175px,1fr))] gap-x-3 sm:gap-x-4 gap-y-5 sm:gap-y-6">
            {items.map((item, idx) => {
              const rank = idx + 1;
              const isFav = savedVodItems.some((x) => x.id === item.id);
              const isWish = wishlistVodItems.some((x) => x.id === item.id);
              const posterUrl = resolveSafeVodPosterUrl(item);
              const genreText = (item.genres || []).slice(0, 2).join(' · ');

              return (
                <button
                  key={`${effectiveOrigin}_${mediaKind}_${item.id}`}
                  type="button"
                  data-vod-card="true"
                  data-rec-card="true"
                  data-rec-origin-card={effectiveOrigin}
                  onFocus={() => onFocusVodItem(item)}
                  onMouseEnter={() => onFocusVodItem(item)}
                  onClick={() => onOpenVod(item)}
                  className="group w-full block text-left focus:outline-none cursor-pointer"
                >
                  <div className="aspect-[2/3] w-full rounded-2xl bg-[#181920] relative overflow-hidden shadow-lg group-focus:ring-4 group-focus:ring-white group-hover:ring-2 group-hover:ring-white/80 group-focus:scale-[1.03] transition-all duration-200">
                    <img
                      src={posterUrl}
                      alt={item.name}
                      loading="lazy"
                      onError={(e) => handleVodPosterImgError(e, item)}
                      className="w-full h-full object-cover"
                    />

                    {/* Top-Left: Live Ranking Position (#1, #2, #3...) */}
                    <div className="absolute top-2.5 left-2.5 z-10 pointer-events-none">
                      <span
                        className={`px-2 py-0.5 rounded-lg border text-[11px] font-black tracking-tight tabular-nums ${renderRankBadgeStyle(rank)}`}
                      >
                        #{rank}
                      </span>
                    </div>

                    {/* Top-Right: Verified IMDb (+ KP on Russian) Rating Badge */}
                    <div className="absolute top-2.5 right-2.5 z-10 flex flex-col items-end gap-1 pointer-events-none">
                      <span
                        data-rec-rating-badge="true"
                        className="px-2 py-0.5 rounded-md bg-black/88 backdrop-blur-sm border border-white/15 text-white text-[10px] font-extrabold tracking-tight shadow inline-flex items-center gap-1 tabular-nums"
                      >
                        {item.imdbScore > 0 ? (
                          <>
                            <span className="text-[#E2BE74]">IMDb</span>
                            <span>{item.imdbScore.toFixed(1)}</span>
                            {item.origin === 'russian' && item.kpScore > 0 && (
                              <>
                                <span className="text-white/35">·</span>
                                <span className="text-[#ff6a2b]">KP</span>
                                <span>{item.kpScore.toFixed(1)}</span>
                              </>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="text-[#ff6a2b]">KP</span>
                            <span>{item.kpScore.toFixed(1)}</span>
                          </>
                        )}
                      </span>
                    </div>

                    {/* Bottom-Right Quick Actions: Favorite + Dorințe */}
                    <span
                      role="button"
                      tabIndex={-1}
                      data-fav-btn="true"
                      title={
                        isFav
                          ? tr('Elimină din Favorite', 'Remove from Favorites', 'Удалить из избранного')
                          : tr('Adaugă la Favorite', 'Add to Favorites', 'В избранное')
                      }
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onToggleSaveVodItem(item);
                      }}
                      className={`absolute bottom-2.5 right-2.5 z-20 p-2 rounded-full backdrop-blur-md border transition-all cursor-pointer shadow-lg ${
                        isFav
                          ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-400 opacity-100 scale-100'
                          : 'bg-black/65 hover:bg-black/90 text-zinc-300 hover:text-white border-white/20 opacity-0 group-hover:opacity-100 group-focus:opacity-100 focus:opacity-100'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-white text-white' : ''}`} />
                    </span>

                    <span
                      role="button"
                      tabIndex={-1}
                      data-wishlist-btn="true"
                      title={
                        isWish
                          ? tr('Elimină din Dorințe', 'Remove from Watchlist', 'Убрать из «Хочу посмотреть»')
                          : tr('Adaugă la Dorințe (De văzut mai târziu)', 'Add to Watchlist', 'Хочу посмотреть')
                      }
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onToggleWishlistVodItem(item);
                      }}
                      className={`absolute bottom-2.5 right-11 z-20 p-2 rounded-full backdrop-blur-md border transition-all cursor-pointer shadow-lg ${
                        isWish
                          ? 'bg-[#E2BE74] hover:bg-[#ecd091] text-[#141414] border-[#f3d99d] opacity-100 scale-100'
                          : 'bg-black/65 hover:bg-black/90 text-zinc-300 hover:text-white border-white/20 opacity-0 group-hover:opacity-100 group-focus:opacity-100 focus:opacity-100'
                      }`}
                    >
                      {isWish ? <ListChecks className="w-3.5 h-3.5" /> : <ListPlus className="w-3.5 h-3.5" />}
                    </span>

                    <VodPosterWatchedControl
                      item={item}
                      entry={findWatchProgressEntry(watchProgressMap, item)}
                      stats={seriesEpStatsMap[item.id] || (item.imdbId ? seriesEpStatsMap[item.imdbId] : undefined)}
                      onToggleWatched={onToggleWatchedStatus}
                      tr={tr}
                    />
                  </div>

                  <div className="mt-2.5 px-0.5">
                    <div className="text-sm sm:text-[15px] font-semibold text-zinc-100 group-focus:text-white leading-snug line-clamp-2">
                      {item.name}
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5 truncate tabular-nums">
                      {[item.yearNum || item.releaseInfo, genreText].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  return (
    <div data-recommendations-section="true" className="space-y-6 pb-16">
      {/* Editorial Top Header Bar */}
      <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-[#151821] via-[#111319] to-[#0b0c10] border border-white/10 shadow-[0_18px_48px_rgba(0,0,0,0.45)] space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#E2BE74]/15 border border-[#E2BE74]/35 text-[#E2BE74] text-[11px] font-extrabold uppercase tracking-wider">
              <Compass className="w-3.5 h-3.5" />
              <span>{tr('What to Watch · Live Online', 'What to Watch · Live Online', 'Что посмотреть · Онлайн')}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              {tr('Recomandări — Ce să vizionezi', 'What to Watch', 'Что посмотреть')}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400 max-w-2xl">
              {tr(
                'Cele mai vizionate filme și seriale clasate live după popularitate și note IMDb / Kinopoisk — separate pe Străine și Rusești.',
                'Most watched movies and TV series ranked live by popularity and IMDb / Kinopoisk ratings — separated into Foreign and Russian.',
                'Самые популярные фильмы и сериалы с реальными оценками IMDb и Кинопоиск — отдельно Зарубежные и Русские.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-rec-hide-watched="true"
              aria-pressed={hideWatched}
              onClick={() => setHideWatched((v) => !v)}
              className={`min-h-[40px] h-10 px-3.5 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-white ${
                hideWatched
                  ? 'bg-emerald-600/90 text-white border-emerald-300/60 shadow'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border-white/15'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>{tr('Ascunde văzute', 'Hide watched', 'Скрыть просм.')}</span>
            </button>

            <button
              type="button"
              onClick={() => void loadOriginData(effectiveOrigin, true)}
              disabled={isLoading || isRefreshing}
              className="min-h-[40px] h-10 px-3.5 rounded-full bg-white/[0.06] hover:bg-white hover:text-[#141414] focus:bg-white focus:text-[#141414] border border-white/15 text-xs font-bold text-zinc-200 inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 focus:outline-none"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{tr('Actualizează', 'Refresh', 'Обновить')}</span>
            </button>
          </div>
        </div>

        {/* Row 1: Foreign vs Russian Origin Segmented Switch */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="inline-flex items-center gap-1.5 p-1 rounded-full bg-black/55 border border-white/10">
            <button
              type="button"
              data-rec-origin="foreign"
              onClick={() => setOrigin('foreign')}
              className={`min-h-[42px] h-10 px-4 sm:px-5 rounded-full text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-white ${
                effectiveOrigin === 'foreign'
                  ? 'bg-[#E2BE74] text-[#141414] shadow-[0_6px_20px_rgba(226,190,116,0.35)]'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Globe className="w-4 h-4" />
              <span>{tr('Străine (Internaționale)', 'Foreign (International)', 'Зарубежные')}</span>
            </button>

            {canAccessRussian && (
              <button
                type="button"
                data-rec-origin="russian"
                onClick={() => setOrigin('russian')}
                className={`min-h-[42px] h-10 px-4 sm:px-5 rounded-full text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-white ${
                  effectiveOrigin === 'russian'
                    ? 'bg-[#E2BE74] text-[#141414] shadow-[0_6px_20px_rgba(226,190,116,0.35)]'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                <span>{tr('Rusești', 'Russian', 'Русские')}</span>
              </button>
            )}
          </div>

          {/* Row 2: Media Separation Switch (Both Separate / Only Movies / Only Series) */}
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-white/[0.05] border border-white/10">
            {(
              [
                { id: 'both', label: tr('Filme & Seriale', 'Movies & Series', 'Фильмы и Сериалы') },
                { id: 'movie', label: tr('Doar Filme', 'Movies Only', 'Только Фильмы') },
                { id: 'series', label: tr('Doar Seriale', 'Series Only', 'Только Сериалы') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-rec-media={tab.id}
                onClick={() => setMediaFilter(tab.id)}
                className={`min-h-[38px] h-9 px-3.5 rounded-full text-xs font-bold transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-white ${
                  mediaFilter === tab.id
                    ? 'bg-white text-[#141414] shadow'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Row 3: Ranking Criteria Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              {
                id: 'popular',
                label: tr('Cele mai vizionate', 'Most Watched', 'Самые популярные'),
                Icon: TrendingUp,
              },
              {
                id: 'top_rated',
                label: tr('Top Note IMDb', 'Top IMDb Rated', 'Лучшие по IMDb'),
                Icon: Star,
              },
              {
                id: 'recent',
                label: tr('Noi & Populare (2024–2026)', 'New Hits (2024–2026)', 'Новинки 2024–2026'),
                Icon: Sparkles,
              },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              data-rec-sort={id}
              onClick={() => setSortMode(id)}
              className={`min-h-[38px] h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 border transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-white ${
                sortMode === id
                  ? 'bg-white/18 text-white border-[#E2BE74]/60 shadow-sm'
                  : 'bg-white/[0.04] hover:bg-white/[0.09] text-zinc-300 border-white/10'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${sortMode === id ? 'text-[#E2BE74]' : 'text-zinc-400'}`} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Content: Separate Movies & Series Ranked Grids */}
      {isLoading ? (
        <div className="py-24 flex flex-col items-center justify-center gap-3 text-zinc-300">
          <Loader2 className="w-10 h-10 text-[#E2BE74] animate-spin" />
          <span className="text-sm font-semibold">
            {effectiveOrigin === 'foreign'
              ? tr('Se încarcă clasamentele live IMDb & globale...', 'Loading live global IMDb rankings...', 'Загрузка мировых рейтингов IMDb...')
              : tr('Se încarcă clasamentele live Rusești (IMDb & Kinopoisk)...', 'Loading live Russian rankings...', 'Загрузка рейтингов русских фильмов и сериалов...')}
          </span>
        </div>
      ) : (
        <div className="space-y-10">
          {(mediaFilter === 'both' || mediaFilter === 'movie') &&
            renderRankedGrid(rankedMovies, 'movie')}
          {(mediaFilter === 'both' || mediaFilter === 'series') &&
            renderRankedGrid(rankedSeries, 'series')}
        </div>
      )}
    </div>
  );
};
