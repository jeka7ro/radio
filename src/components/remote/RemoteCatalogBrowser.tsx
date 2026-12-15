import React, { useEffect, useMemo, useState } from 'react';
import {
  Clapperboard,
  Film,
  Layers,
  Loader2,
  Search,
  Sparkle,
  Star,
  Tv,
  X,
} from 'lucide-react';
import { matchesSmartSearch } from '../../utils/smartSearch';
import {
  CURATED_TOP_RUSSIAN_TV_SHOWS,
  IEDEM_TVSHOW_NETWORKS,
  fetchIedemCatalogItems,
  proxyIedemPosterUrl,
  searchIedemVod,
  type IedemTvShowNetworkId,
  type IedemVodItem,
} from '../../services/iedemVodService';
import {
  buildFileListApiUrl,
  isLocalHomeServer,
} from '../../services/deviceContinuityService';
import type { RemoteDetailItem } from './RemoteVodDetailModal';
import {
  handleVodPosterImgError,
  isRussianVodItem,
  pickKinopoiskCardFields,
  resolveSafeVodPosterUrl,
  type CinemetaItem,
} from '../../views/smartTvLampaHelpers';

export type RemoteBrowseSectionId =
  | 'home'
  | 'movies'
  | 'imdb'
  | 'series'
  | 'uhd_4k'
  | 'iedem_vod'
  | 'ru_shows';

interface RemoteCatalogBrowserProps {
  section: RemoteBrowseSectionId;
  targetDeviceName: string;
  onSelectItem: (item: RemoteDetailItem) => void;
  onOpenSectionOnTv: (sectionId: string, label: string) => void;
}

const SECTION_META: Record<
  RemoteBrowseSectionId,
  { title: string; subtitle: string }
> = {
  home: {
    title: 'Acasă · Populare',
    subtitle: 'Explorează filme, seriale și emisiuni — apasă pe un titlu pentru detalii',
  },
  movies: {
    title: 'Filme',
    subtitle: 'Catalog complet de filme · vezi detalii înainte de a porni pe TV',
  },
  imdb: {
    title: 'Top IMDb',
    subtitle: 'Cele mai apreciate filme și seriale după nota IMDb',
  },
  series: {
    title: 'Seriale',
    subtitle: 'Explorează seriale, sezoane și episoade înainte de redare',
  },
  uhd_4k: {
    title: '4K UHD',
    subtitle: 'Titluri 4K Ultra HD disponibile instant',
  },
  iedem_vod: {
    title: 'Kinozal RU',
    subtitle: 'Seriale, filme, documentare și desene rusești',
  },
  ru_shows: {
    title: 'Emisiuni RU',
    subtitle: 'Show-uri populare TNT, VK Video, Pyatnitsa, STS & NTV',
  },
};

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
  targetDeviceName,
  onSelectItem,
  onOpenSectionOnTv,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [subFilter, setSubFilter] = useState<string>('all');
  const [kinozalFid, setKinozalFid] = useState<number>(2);
  const [ruNetwork, setRuNetwork] = useState<IedemTvShowNetworkId>('all');
  const [pageSkip, setPageSkip] = useState<number>(0);

  const [catalogItems, setCatalogItems] = useState<RemoteDetailItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [hasMore, setHasMore] = useState<boolean>(false);

  const [searchResults, setSearchResults] = useState<RemoteDetailItem[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);

  // Reset filters cleanly when switching sidebar section
  useEffect(() => {
    setSearchQuery('');
    setSubFilter('all');
    setPageSkip(0);
    setSearchResults([]);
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
  }, [section, subFilter, kinozalFid, ruNetwork, pageSkip]);

  // Live Global Search while browsing ANY sidebar category (debounced)
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const [movRes, serRes, ruRes, kpRes, flRes] = await Promise.allSettled([
          fetch(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(q)}.json`)
            .then((r) => (r.ok ? r.json() : { metas: [] })),
          fetch(`https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(q)}.json`)
            .then((r) => (r.ok ? r.json() : { metas: [] })),
          searchIedemVod(q).catch(() => []),
          fetch(
            `https://kinopoiskapiunofficial.tech/api/v2.2/films?keyword=${encodeURIComponent(q)}&page=1`,
            { headers: { 'X-API-KEY': '8c8e1a50-6322-4135-8875-5d40a5420d86' } }
          ).then((r) => (r.ok ? r.json() : { items: [] })),
          isLocalHomeServer()
            ? fetch(buildFileListApiUrl(`/api/filelist/catalog?q=${encodeURIComponent(q)}`))
                .then((r) => (r.ok ? r.json() : { items: [] }))
                .catch(() => ({ items: [] }))
            : Promise.resolve({ items: [] }),
        ]);

        if (cancelled) return;
        const combined: RemoteDetailItem[] = [];

        // Local curated Russian shows matches first when in ru_shows / iedem_vod
        const localCurated = CURATED_TOP_RUSSIAN_TV_SHOWS.filter((s) =>
          matchesSmartSearch(s.title, q)
        ).map(mapIedemToDetailItem);
        if (section === 'ru_shows' || section === 'iedem_vod') {
          combined.push(...localCurated);
        }

        if (ruRes.status === 'fulfilled' && Array.isArray(ruRes.value)) {
          combined.push(...ruRes.value.slice(0, 12).map(mapIedemToDetailItem));
        }

        if (flRes.status === 'fulfilled' && Array.isArray(flRes.value?.items)) {
          for (const fl of flRes.value.items.slice(0, 8)) {
            combined.push({
              id: fl.imdbId || fl.id,
              imdbId: fl.imdbId,
              type: fl.type === 'series' ? 'series' : 'movie',
              name: fl.name,
              poster: fl.poster,
              releaseInfo: fl.releaseInfo,
              networkBadge: 'FileList',
            });
          }
        }

        if (movRes.status === 'fulfilled' && Array.isArray(movRes.value?.metas)) {
          combined.push(
            ...movRes.value.metas
              .slice(0, 12)
              .map((m: Record<string, unknown>) => mapCinemetaToDetailItem(m, 'movie'))
          );
        }
        if (serRes.status === 'fulfilled' && Array.isArray(serRes.value?.metas)) {
          combined.push(
            ...serRes.value.metas
              .slice(0, 12)
              .map((s: Record<string, unknown>) => mapCinemetaToDetailItem(s, 'series'))
          );
        }

        if (kpRes.status === 'fulfilled' && Array.isArray(kpRes.value?.items)) {
          for (const f of kpRes.value.items.slice(0, 10)) {
            const countryStr = Array.isArray(f.countries)
              ? f.countries.map((c: { country?: string }) => c?.country).filter(Boolean).join(', ')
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
            if (!cardFields.name) continue;
            const isSer =
              f.type === 'TV_SERIES' || f.type === 'MINI_SERIES' || f.type === 'TV_SHOW';
            combined.push({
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
            });
          }
        }

        if (section !== 'ru_shows' && section !== 'iedem_vod') {
          combined.push(...localCurated);
        }

        // Respect section media type preference when user is specifically in Filme or Seriale
        const filtered =
          section === 'movies'
            ? combined.filter((x) => x.type === 'movie')
            : section === 'series'
              ? combined.filter((x) => x.type === 'series')
              : combined;

        setSearchResults(dedupeItems(filtered.length > 0 ? filtered : combined).slice(0, 36));
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, section]);

  const trimmedQuery = searchQuery.trim();
  const isSearchMode = trimmedQuery.length >= 2;
  const displayedItems = useMemo(() => {
    if (isSearchMode) {
      // Combine instant local catalog filter with live global search results
      const localMatches = catalogItems.filter((it) =>
        matchesSmartSearch(it.name, trimmedQuery)
      );
      return dedupeItems([...localMatches, ...searchResults]);
    }
    if (trimmedQuery.length === 1) {
      return catalogItems.filter((it) => matchesSmartSearch(it.name, trimmedQuery));
    }
    return catalogItems;
  }, [isSearchMode, catalogItems, searchResults, trimmedQuery]);

  const metaInfo = SECTION_META[section];

  return (
    <div className="space-y-4">
      {/* Header + Search Bar + Category Filter Pills */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-semibold text-white inline-flex items-center gap-2 truncate">
              {section === 'series' ? (
                <Layers className="w-4 h-4 text-[#E2BE74] shrink-0" />
              ) : section === 'ru_shows' ? (
                <Sparkle className="w-4 h-4 text-[#E2BE74] shrink-0" />
              ) : section === 'imdb' ? (
                <Star className="w-4 h-4 text-[#E2BE74] shrink-0" />
              ) : (
                <Clapperboard className="w-4 h-4 text-[#E2BE74] shrink-0" />
              )}
              <span>{metaInfo.title}</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onOpenSectionOnTv(section, metaInfo.title)}
            style={{ touchAction: 'manipulation' }}
            className="min-h-[38px] px-3 rounded-full bg-[#121318] hover:bg-white/10 border border-white/[0.1] text-xs font-medium text-white/80 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Tv className="w-3.5 h-3.5 text-[#E2BE74]" />
            <span>Deschide pe {targetDeviceName}</span>
          </button>
        </div>

        {/* Clean Apple HIG Search Bar inside Category */}
        <div className="relative">
          <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Caută filme, seriale..."
            className="w-full min-h-[46px] pl-10 pr-10 rounded-2xl bg-[#121318] border border-white/[0.1] focus:border-[#E2BE74] text-white placeholder:text-white/40 text-[16px] outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Șterge căutarea"
              onClick={() => setSearchQuery('')}
              className="w-10 h-10 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center text-white/55 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Context-Aware Filter Chips */}
        {!isSearchMode && section === 'home' && (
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

        {!isSearchMode && (section === 'movies' || section === 'series') && (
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

        {!isSearchMode && (section === 'imdb' || section === 'uhd_4k') && (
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

        {!isSearchMode && section === 'iedem_vod' && (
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

        {!isSearchMode && section === 'ru_shows' && (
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
      </div>

      {/* Results Count Header */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-white/50">
          {isSearchMode
            ? isSearching
              ? `Se caută „${trimmedQuery}”...`
              : `Rezultate pentru „${trimmedQuery}” (${displayedItems.length})`
            : `${displayedItems.length} titluri · Atinge un titlu pentru detalii`}
        </span>
      </div>

      {/* Poster Grid — Tapping ANY card opens Details Modal (never interrupts TV!) */}
      {(isLoading && !isSearchMode) || (isSearching && displayedItems.length === 0) ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-[2/3] rounded-2xl bg-[#121318] border border-white/[0.06] animate-pulse"
            />
          ))}
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="rounded-2xl bg-[#121318] border border-white/[0.08] p-8 text-center space-y-2">
          <p className="text-sm font-medium text-white/75">
            {isSearchMode
              ? `Niciun titlu găsit pentru „${trimmedQuery}”.`
              : 'Nu s-au putut încărca titlurile din această categorie.'}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
            {displayedItems.map((item) => {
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

          {!isSearchMode && hasMore && (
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
