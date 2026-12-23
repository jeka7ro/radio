import React, { useEffect, useState } from 'react';
import {
  Film,
  Loader2,
  Play,
  Star,
} from 'lucide-react';
import {
  CURATED_TOP_RUSSIAN_TV_SHOWS,
  IEDEM_TVSHOW_NETWORKS,
  fetchIedemCatalogItems,
  proxyIedemPosterUrl,
  type IedemTvShowNetworkId,
  type IedemVodItem,
} from '../../services/iedemVodService';
import {
  buildFileListApiUrl,
  isLocalHomeServer,
} from '../../services/deviceContinuityService';
import type { RemoteDetailItem } from './RemoteVodDetailModal';
import {
  YOUTUBE_CATEGORIES,
  handleVodPosterImgError,
  resolveSafeVodPosterUrl,
  type CinemetaItem,
  type YouTubeVideoCardItem,
} from '../../views/smartTvLampaHelpers';

export type RemoteBrowseSectionId =
  | 'home'
  | 'movies'
  | 'imdb'
  | 'series'
  | 'uhd_4k'
  | 'iedem_vod'
  | 'ru_shows'
  | 'youtube';

interface RemoteCatalogBrowserProps {
  section: RemoteBrowseSectionId;
  onSelectItem: (item: RemoteDetailItem) => void;
  onPlayYouTube?: (video: YouTubeVideoCardItem) => void;
}

const MOVIE_GENRES = [
  { id: 'all', label: 'Populare' },
  { id: 'Action', label: 'Acțiune' },
  { id: 'Comedy', label: 'Comedie' },
  { id: 'Drama', label: 'Dramă' },
  { id: 'Thriller', label: 'Thriller' },
  { id: 'Sci-Fi', label: 'Sci-Fi' },
  { id: 'Crime', label: 'Crimă' },
  { id: 'Horror', label: 'Horror' },
  { id: 'Animation', label: 'Animație' },
];

const SERIES_GENRES = [
  { id: 'all', label: 'Populare' },
  { id: 'Drama', label: 'Dramă' },
  { id: 'Crime', label: 'Crimă' },
  { id: 'Thriller', label: 'Thriller' },
  { id: 'Sci-Fi', label: 'Sci-Fi' },
  { id: 'Comedy', label: 'Comedie' },
  { id: 'Action', label: 'Acțiune' },
  { id: 'Animation', label: 'Animație' },
];

const KINOZAL_TABS: Array<{ id: number; label: string }> = [
  { id: 2, label: 'Seriale RU' },
  { id: 1, label: 'Filme RU' },
  { id: 12, label: 'Documentare' },
  { id: 3, label: 'Desene' },
];

function mapIedemToDetailItem(item: IedemVodItem): RemoteDetailItem {
  return {
    id:
      item.fid > 0
        ? `iedem_${item.fid}`
        : item.kpId
          ? `kp_${item.kpId}`
          : `kinozal_${Math.abs(item.fid)}`,
    kpId: item.kpId ? String(item.kpId) : undefined,
    iedemFid: item.fid > 0 ? item.fid : undefined,
    type: item.type === 'multistream' ? 'series' : 'movie',
    name: item.title,
    poster: proxyIedemPosterUrl(item.img) || item.img || undefined,
    backdrop: item.backdropUrl || undefined,
    releaseInfo: item.year ? String(item.year) : undefined,
    rating: item.ratingKinopoisk ? String(item.ratingKinopoisk) : undefined,
    description: item.description || item.overview,
    networkBadge: item.networkBadge || (item.fid < 0 ? 'Kinozal' : 'iEdem'),
  };
}

function mapCinemetaToDetailItem(
  m: Record<string, unknown>,
  fallbackType: 'movie' | 'series',
  badge?: string
): RemoteDetailItem {
  const idStr = String(m.imdb_id || m.id || '');
  return {
    id: idStr,
    imdbId: String(m.imdb_id || (idStr.startsWith('tt') ? idStr : '')) || undefined,
    type: m.type === 'series' ? 'series' : m.type === 'movie' ? 'movie' : fallbackType,
    name: String(m.name || ''),
    poster: typeof m.poster === 'string' ? m.poster : undefined,
    backdrop: typeof m.background === 'string' ? m.background : undefined,
    releaseInfo: m.releaseInfo ? String(m.releaseInfo) : m.year ? String(m.year) : undefined,
    rating: m.imdbRating ? String(m.imdbRating) : undefined,
    imdbRating: m.imdbRating ? String(m.imdbRating) : undefined,
    description: typeof m.description === 'string' ? m.description : undefined,
    genres: Array.isArray(m.genres) ? m.genres.map(String) : undefined,
    networkBadge: badge,
  };
}

function dedupeItems(list: RemoteDetailItem[]): RemoteDetailItem[] {
  const out: RemoteDetailItem[] = [];
  const seen = new Set<string>();
  for (const it of list) {
    if (!it.name) continue;
    const key = `${it.type}::${it.name.toLowerCase().replace(/[^a-zа-яё0-9]/gi, '')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}

export const RemoteCatalogBrowser: React.FC<RemoteCatalogBrowserProps> = ({
  section,
  onSelectItem,
  onPlayYouTube,
}) => {
  const [subFilter, setSubFilter] = useState<string>('all');
  const [kinozalFid, setKinozalFid] = useState<number>(2);
  const [ruNetwork, setRuNetwork] = useState<IedemTvShowNetworkId>('all');
  const [ytCategoryId, setYtCategoryId] = useState<string>(YOUTUBE_CATEGORIES[0].id);
  const [ytItems, setYtItems] = useState<YouTubeVideoCardItem[]>([]);
  const [pageSkip, setPageSkip] = useState<number>(0);

  const [catalogItems, setCatalogItems] = useState<RemoteDetailItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [hasMore, setHasMore] = useState<boolean>(false);

  // Reset filters cleanly when switching sidebar section
  useEffect(() => {
    setSubFilter('all');
    setPageSkip(0);
  }, [section]);

  // Fetch category catalog
  useEffect(() => {
    let cancelled = false;
    const isAppend = pageSkip > 0;
    if (isAppend) {
      setIsLoadingMore(true);
    } else {
      setIsLoading(true);
    }

    const loadCatalog = async () => {
      try {
        if (section === 'youtube') {
          const catObj =
            YOUTUBE_CATEGORIES.find((c) => c.id === ytCategoryId) || YOUTUBE_CATEGORIES[0];
          const url = isLocalHomeServer()
            ? buildFileListApiUrl(`/api/youtube/search?q=${encodeURIComponent(catObj.query)}`)
            : `/api/youtube/search?q=${encodeURIComponent(catObj.query)}`;
          const res = await fetch(url)
            .then((r) => (r.ok ? r.json() : { items: [] }))
            .catch(() => ({ items: [] }));
          if (cancelled) return;
          const list: YouTubeVideoCardItem[] = Array.isArray(res?.items) ? res.items : [];
          setYtItems(list);
          setHasMore(false);
          return;
        }

        let fetched: RemoteDetailItem[] = [];
        let canLoadMore = false;

        if (section === 'ru_shows') {
          let curated = [...CURATED_TOP_RUSSIAN_TV_SHOWS];
          if (ruNetwork !== 'all') {
            curated = curated.filter((x) => x.tvShowNetwork === ruNetwork);
          }
          fetched = curated.map(mapIedemToDetailItem);
          canLoadMore = false;
        } else if (section === 'iedem_vod') {
          const res = await fetchIedemCatalogItems({
            fid: kinozalFid,
            offset: pageSkip,
          }).catch(() => ({ items: [], hasMore: false }));
          fetched = res.items.map(mapIedemToDetailItem);
          canLoadMore = Boolean(res.hasMore && res.items.length >= 20);
        } else if (section === 'uhd_4k') {
          const flPromises: Array<Promise<{ items?: Array<Record<string, unknown>> }>> = [];
          if (subFilter === 'all' || subFilter === 'movie') {
            flPromises.push(
              fetch(buildFileListApiUrl('/api/filelist/catalog?section=movies_4k&sort=latest'))
                .then((r) => (r.ok ? r.json() : { items: [] }))
                .catch(() => ({ items: [] }))
            );
          }
          if (subFilter === 'all' || subFilter === 'series') {
            flPromises.push(
              fetch(buildFileListApiUrl('/api/filelist/catalog?section=series_4k&sort=latest'))
                .then((r) => (r.ok ? r.json() : { items: [] }))
                .catch(() => ({ items: [] }))
            );
          }
          const flResults = await Promise.all(flPromises);
          for (const fr of flResults) {
            for (const raw of fr.items || []) {
              const imdb = String(raw.imdbId || raw.id || '');
              fetched.push({
                id: imdb || String(raw.name || ''),
                imdbId: imdb.startsWith('tt') ? imdb : undefined,
                type: raw.type === 'series' ? 'series' : 'movie',
                name: String(raw.name || ''),
                poster: typeof raw.poster === 'string' ? raw.poster : undefined,
                releaseInfo: raw.releaseInfo ? String(raw.releaseInfo) : undefined,
                rating: raw.imdbRating ? String(raw.imdbRating) : undefined,
                networkBadge: '4K UHD',
              });
            }
          }
          // Fallback to Cinemeta Top if off-LAN / empty FileList
          if (fetched.length === 0) {
            const [mRes, sRes] = await Promise.all([
              subFilter === 'series'
                ? Promise.resolve({ metas: [] })
                : fetch('https://v3-cinemeta.strem.io/catalog/movie/top.json')
                    .then((r) => (r.ok ? r.json() : { metas: [] }))
                    .catch(() => ({ metas: [] })),
              subFilter === 'movie'
                ? Promise.resolve({ metas: [] })
                : fetch('https://v3-cinemeta.strem.io/catalog/series/top.json')
                    .then((r) => (r.ok ? r.json() : { metas: [] }))
                    .catch(() => ({ metas: [] })),
            ]);
            fetched = [
              ...(mRes.metas || []).slice(0, 24).map((m: Record<string, unknown>) => mapCinemetaToDetailItem(m, 'movie', '4K UHD')),
              ...(sRes.metas || []).slice(0, 24).map((s: Record<string, unknown>) => mapCinemetaToDetailItem(s, 'series', '4K UHD')),
            ];
          }
          canLoadMore = false;
        } else if (section === 'imdb') {
          const skipSeg = pageSkip > 0 ? `/skip=${pageSkip}` : '';
          const [mRes, sRes] = await Promise.all([
            subFilter === 'series'
              ? Promise.resolve({ metas: [] })
              : fetch(`https://v3-cinemeta.strem.io/catalog/movie/imdbRating${skipSeg}.json`)
                  .then((r) => (r.ok ? r.json() : { metas: [] }))
                  .catch(() => ({ metas: [] })),
            subFilter === 'movie'
              ? Promise.resolve({ metas: [] })
              : fetch(`https://v3-cinemeta.strem.io/catalog/series/imdbRating${skipSeg}.json`)
                  .then((r) => (r.ok ? r.json() : { metas: [] }))
                  .catch(() => ({ metas: [] })),
          ]);
          fetched = [
            ...(mRes.metas || []).map((m: Record<string, unknown>) => mapCinemetaToDetailItem(m, 'movie')),
            ...(sRes.metas || []).map((s: Record<string, unknown>) => mapCinemetaToDetailItem(s, 'series')),
          ].sort((a, b) => (parseFloat(b.rating || '0') || 0) - (parseFloat(a.rating || '0') || 0));
          canLoadMore = fetched.length >= 24;
        } else if (section === 'movies' || section === 'series') {
          const mediaType = section === 'series' ? 'series' : 'movie';
          const genreSeg = subFilter !== 'all' ? `/genre=${encodeURIComponent(subFilter)}` : '';
          const skipSeg = pageSkip > 0 ? (genreSeg ? `&skip=${pageSkip}` : `/skip=${pageSkip}`) : '';
          const url = `https://v3-cinemeta.strem.io/catalog/${mediaType}/top${genreSeg}${skipSeg}.json`;
          const data = await fetch(url)
            .then((r) => (r.ok ? r.json() : { metas: [] }))
            .catch(() => ({ metas: [] }));
          fetched = (data.metas || []).map((m: Record<string, unknown>) =>
            mapCinemetaToDetailItem(m, mediaType)
          );
          canLoadMore = fetched.length >= 24;
        } else {
          // 'home'
          if (subFilter === 'shows') {
            fetched = CURATED_TOP_RUSSIAN_TV_SHOWS.map(mapIedemToDetailItem);
            canLoadMore = false;
          } else {
            const skipSeg = pageSkip > 0 ? `/skip=${pageSkip}` : '';
            const [mRes, sRes] = await Promise.all([
              subFilter === 'series'
                ? Promise.resolve({ metas: [] })
                : fetch(`https://v3-cinemeta.strem.io/catalog/movie/top${skipSeg}.json`)
                    .then((r) => (r.ok ? r.json() : { metas: [] }))
                    .catch(() => ({ metas: [] })),
              subFilter === 'movie'
                ? Promise.resolve({ metas: [] })
                : fetch(`https://v3-cinemeta.strem.io/catalog/series/top${skipSeg}.json`)
                    .then((r) => (r.ok ? r.json() : { metas: [] }))
                    .catch(() => ({ metas: [] })),
            ]);
            const movies = (mRes.metas || []).map((m: Record<string, unknown>) =>
              mapCinemetaToDetailItem(m, 'movie')
            );
            const series = (sRes.metas || []).map((s: Record<string, unknown>) =>
              mapCinemetaToDetailItem(s, 'series')
            );
            // Interleave movies & series cleanly on Home
            const maxLen = Math.max(movies.length, series.length);
            for (let i = 0; i < maxLen; i++) {
              if (movies[i]) fetched.push(movies[i]);
              if (series[i]) fetched.push(series[i]);
            }
            canLoadMore = fetched.length >= 24;
          }
        }

        if (cancelled) return;
        const clean = dedupeItems(fetched);
        setCatalogItems((prev) => (isAppend ? dedupeItems([...prev, ...clean]) : clean));
        setHasMore(canLoadMore);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
          setIsLoadingMore(false);
        }
      }
    };

    void loadCatalog();
    return () => {
      cancelled = true;
    };
  }, [section, subFilter, kinozalFid, ruNetwork, ytCategoryId, pageSkip]);

  if (section === 'youtube') {
    return (
      <div className="space-y-3.5" data-remote-youtube-browser="true">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 remote-no-scrollbar">
          {YOUTUBE_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setYtCategoryId(cat.id)}
              style={{ touchAction: 'manipulation' }}
              className={`shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                ytCategoryId === cat.id
                  ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                  : 'bg-[#121318] hover:bg-[#191B23] text-white/80 border-white/[0.08]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="aspect-video rounded-2xl bg-[#121318] border border-white/[0.06] animate-pulse"
              />
            ))}
          </div>
        ) : ytItems.length === 0 ? (
          <div className="rounded-2xl bg-[#121318] border border-white/[0.08] p-8 text-center">
            <p className="text-sm font-medium text-white/75">
              Nu s-au putut încărca clipurile YouTube.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {ytItems.map((vid) => {
              const thumb =
                vid.thumb || `https://i.ytimg.com/vi/${encodeURIComponent(vid.videoId)}/hqdefault.jpg`;
              return (
                <button
                  key={vid.videoId}
                  type="button"
                  data-yt-card="true"
                  onClick={() => onPlayYouTube?.(vid)}
                  style={{ touchAction: 'manipulation' }}
                  className="group text-left rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] overflow-hidden active:scale-[0.98] transition cursor-pointer flex flex-col min-w-0"
                >
                  <div className="relative w-full aspect-video bg-zinc-900 overflow-hidden">
                    <img
                      src={thumb}
                      alt={vid.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20"
                    />
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-red-600/90 text-white text-[10px] font-bold leading-none">
                      YouTube
                    </span>
                    {vid.duration && (
                      <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/80 text-white text-[11px] font-semibold tabular-nums leading-none">
                        {vid.duration}
                      </span>
                    )}
                    <span className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <span className="w-11 h-11 rounded-full bg-[#E2BE74] text-black flex items-center justify-center shadow-lg">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </span>
                    </span>
                  </div>
                  <div className="p-3 min-w-0 space-y-1">
                    <div className="text-xs sm:text-[13px] font-semibold text-white line-clamp-2 leading-snug group-hover:text-[#E2BE74] transition-colors">
                      {vid.title}
                    </div>
                    <div className="text-[11px] text-white/55 truncate">
                      {[vid.channel, vid.views].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Context-Aware Sub-Filter Chips for active sidebar category */}
      {section === 'home' && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {[
            { id: 'all', label: 'Toate' },
            { id: 'movie', label: 'Filme populare' },
            { id: 'series', label: 'Seriale populare' },
            { id: 'shows', label: 'Emisiuni RU' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setSubFilter(p.id);
                setPageSkip(0);
              }}
              className={`shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                subFilter === p.id
                  ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                  : 'bg-[#121318] hover:bg-[#191B23] text-white/80 border-white/[0.08]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      {(section === 'movies' || section === 'series') && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(section === 'movies' ? MOVIE_GENRES : SERIES_GENRES).map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => {
                setSubFilter(g.id);
                setPageSkip(0);
              }}
              className={`shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                subFilter === g.id
                  ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                  : 'bg-[#121318] hover:bg-[#191B23] text-white/80 border-white/[0.08]'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      )}

      {(section === 'imdb' || section === 'uhd_4k') && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {[
            { id: 'all', label: section === 'uhd_4k' ? 'Toate 4K' : 'Toate' },
            { id: 'movie', label: section === 'uhd_4k' ? 'Filme 4K' : 'Filme' },
            { id: 'series', label: section === 'uhd_4k' ? 'Seriale 4K' : 'Seriale' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setSubFilter(p.id);
                setPageSkip(0);
              }}
              className={`shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                subFilter === p.id
                  ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                  : 'bg-[#121318] hover:bg-[#191B23] text-white/80 border-white/[0.08]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      {section === 'iedem_vod' && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {KINOZAL_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setKinozalFid(tab.id);
                setPageSkip(0);
              }}
              className={`shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                kinozalFid === tab.id
                  ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                  : 'bg-[#121318] hover:bg-[#191B23] text-white/80 border-white/[0.08]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {section === 'ru_shows' && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {IEDEM_TVSHOW_NETWORKS.map((net) => (
            <button
              key={net.id}
              type="button"
              onClick={() => setRuNetwork(net.id)}
              className={`shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                ruNetwork === net.id
                  ? 'bg-[#E2BE74] text-black border-[#E2BE74]'
                  : 'bg-[#121318] hover:bg-[#191B23] text-white/80 border-white/[0.08]'
              }`}
            >
              {net.label}
            </button>
          ))}
        </div>
      )}

      {/* Poster Grid — Tapping ANY card opens Details Modal (never interrupts TV!) */}
      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-[2/3] rounded-2xl bg-[#121318] border border-white/[0.06] animate-pulse"
            />
          ))}
        </div>
      ) : catalogItems.length === 0 ? (
        <div className="rounded-2xl bg-[#121318] border border-white/[0.08] p-8 text-center space-y-2">
          <p className="text-sm font-medium text-white/75">
            Nu s-au putut încărca titlurile din această categorie.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
            {catalogItems.map((item) => {
              const safePoster = resolveSafeVodPosterUrl(item as unknown as Partial<CinemetaItem>) || item.poster;
              return (
              <button
                key={`${item.id}_${item.name}`}
                type="button"
                data-catalog-card="true"
                onClick={() => onSelectItem(item)}
                style={{ touchAction: 'manipulation' }}
                className="group text-left rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.08] overflow-hidden active:scale-[0.98] transition cursor-pointer flex flex-col min-w-0"
              >
                <div className="relative w-full aspect-[2/3] bg-zinc-900 overflow-hidden">
                  {safePoster ? (
                    <img
                      src={safePoster}
                      alt={item.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={(e) => handleVodPosterImgError(e, item as unknown as Partial<CinemetaItem>)}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white/30">
                      <Film className="w-7 h-7" />
                    </div>
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/25"
                  />
                  {/* Type Badge Top-Left */}
                  <span
                    style={{ color: '#ffffff', backgroundColor: 'rgba(0,0,0,0.72)' }}
                    className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none"
                  >
                    {item.type === 'series' ? 'Serial' : 'Film'}
                  </span>
                  {/* Network / 4K Badge Top-Right */}
                  {item.networkBadge && (
                    <span
                      style={{ color: '#E2BE74', backgroundColor: 'rgba(0,0,0,0.76)' }}
                      className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none max-w-[82px] truncate"
                    >
                      {item.networkBadge}
                    </span>
                  )}
                  {/* IMDb Rating Bottom-Left */}
                  {item.rating && (
                    <span
                      style={{ color: '#E2BE74', backgroundColor: 'rgba(0,0,0,0.78)' }}
                      className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums leading-none inline-flex items-center gap-0.5"
                    >
                      <Star className="w-2.5 h-2.5 fill-current" />
                      <span>{item.rating}</span>
                    </span>
                  )}
                </div>
                <div className="p-2.5 min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    {item.name}
                  </div>
                  <div className="text-[11px] text-white/50 truncate mt-0.5 tabular-nums">
                    {[item.releaseInfo, item.genres?.[0]].filter(Boolean).join(' · ') ||
                      (item.type === 'series' ? 'Serial' : 'Film')}
                  </div>
                </div>
              </button>
              );
            })}
          </div>

          {hasMore && (
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={() => setPageSkip((s) => s + 48)}
              style={{ touchAction: 'manipulation' }}
              className="w-full min-h-[46px] rounded-2xl bg-[#121318] hover:bg-[#191B23] border border-white/[0.1] text-sm font-semibold text-white/85 inline-flex items-center justify-center gap-2 transition cursor-pointer"
            >
              {isLoadingMore ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#E2BE74]" />
                  <span>Se încarcă...</span>
                </>
              ) : (
                <span>Încarcă mai multe titluri</span>
              )}
            </button>
          )}
        </>
      )}
    </div>
  );
};
