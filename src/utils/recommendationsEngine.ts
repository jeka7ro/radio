import type { CinemetaItem } from '../views/smartTvLampaHelpers';

export type RecommendationOrigin = 'foreign' | 'russian';
export type RecommendationSortMode = 'popular' | 'top_rated' | 'recent';
export type RecommendationMediaFilter = 'both' | 'movie' | 'series';

export interface RecommendedVodItem extends CinemetaItem {
  imdbScore: number;
  kpScore: number;
  effectiveScore: number;
  origin: RecommendationOrigin;
  popularityOrder: number;
  yearNum: number;
}

export interface RawCinemetaMeta {
  id?: string;
  imdb_id?: string;
  type?: string;
  name?: string;
  poster?: string;
  background?: string;
  description?: string;
  releaseInfo?: string;
  year?: string | number;
  imdbRating?: string | number;
  genres?: string[];
  country?: string;
}

export interface RawKinopoiskItem {
  kinopoiskId?: number;
  filmId?: number;
  imdbId?: string | null;
  nameRu?: string | null;
  nameEn?: string | null;
  nameOriginal?: string | null;
  year?: number | string | null;
  ratingImdb?: number | string | null;
  ratingKinopoisk?: number | string | null;
  posterUrl?: string | null;
  posterUrlPreview?: string | null;
  type?: string | null;
  genres?: Array<{ genre?: string } | string>;
  countries?: Array<{ country?: string } | string>;
}

const ADULT_GENRE_RE = /(?:^|[^\p{L}])(adult|erotic|erotica|porn|xxx|hentai|эротика)(?:$|[^\p{L}])/iu;
const CYRILLIC_RE = /[А-Яа-яЁё]/;
const RUSSIAN_COUNTRY_RE = /(?:^|[^\p{L}])(russia|russian|ussr|soviet|россия|ссср)(?:$|[^\p{L}])/iu;

export function parseScoreNumber(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  const n = Number(String(raw).replace(',', '.').trim());
  if (!Number.isFinite(n) || n <= 0 || n > 10) return 0;
  return Math.round(n * 10) / 10;
}

export function extractYearNumber(raw: unknown): number {
  const m = String(raw || '').match(/\b(19\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : 0;
}

function normalizeDedupTitle(name: string): string {
  return String(name || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function normalizeForeignRecommendationItems(
  metas: RawCinemetaMeta[],
  mediaType: 'movie' | 'series',
  rankOffset = 0,
  minImdbScore = 5.8
): RecommendedVodItem[] {
  const out: RecommendedVodItem[] = [];
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();

  for (let i = 0; i < metas.length; i++) {
    const m = metas[i];
    if (!m) continue;
    const id = String(m.id || m.imdb_id || '').trim();
    const name = String(m.name || '').trim();
    if (!id || !name) continue;
    if (seenIds.has(id)) continue;

    // Keep Străine strictly international (exclude Cyrillic-titled or Russian-country entries)
    if (CYRILLIC_RE.test(name) || RUSSIAN_COUNTRY_RE.test(String(m.country || ''))) {
      continue;
    }

    const genres = Array.isArray(m.genres)
      ? m.genres.map((g) => String(g || '').trim()).filter(Boolean)
      : [];
    if (genres.some((g) => ADULT_GENRE_RE.test(g))) continue;

    const imdbScore = parseScoreNumber(m.imdbRating);
    if (imdbScore < minImdbScore) continue;

    const titleKey = normalizeDedupTitle(name);
    if (titleKey && seenTitles.has(titleKey)) continue;

    const yearNum = extractYearNumber(m.releaseInfo || m.year);
    const poster =
      String(m.poster || '').trim() ||
      (id.startsWith('tt')
        ? `https://images.metahub.space/poster/small/${id}/img`
        : '');
    if (!poster) continue;

    seenIds.add(id);
    if (titleKey) seenTitles.add(titleKey);

    out.push({
      id,
      imdbId: id.startsWith('tt') ? id : undefined,
      type: mediaType,
      name,
      poster,
      background:
        String(m.background || '').trim() ||
        (id.startsWith('tt')
          ? `https://images.metahub.space/background/medium/${id}/img`
          : poster),
      description: String(m.description || '').trim() || undefined,
      releaseInfo: yearNum ? String(yearNum) : String(m.releaseInfo || '').trim() || undefined,
      imdbRating: imdbScore.toFixed(1),
      genres,
      country: String(m.country || '').trim() || undefined,
      imdbScore,
      kpScore: 0,
      effectiveScore: imdbScore,
      origin: 'foreign',
      popularityOrder: rankOffset + i,
      yearNum,
    });
  }

  return out;
}

export function normalizeRussianRecommendationItems(
  items: RawKinopoiskItem[],
  mediaType: 'movie' | 'series',
  rankOffset = 0,
  minRatingScore = 6.0
): RecommendedVodItem[] {
  const out: RecommendedVodItem[] = [];
  const seenKeys = new Set<string>();
  const seenTitles = new Set<string>();

  for (let i = 0; i < items.length; i++) {
    const raw = items[i];
    if (!raw) continue;
    const kpNum = Number(raw.kinopoiskId || raw.filmId) || 0;
    const kpIdStr = kpNum > 0 ? String(kpNum) : '';
    const imdbIdClean =
      raw.imdbId && /^tt\d+$/.test(String(raw.imdbId).trim())
        ? String(raw.imdbId).trim()
        : '';
    const id = imdbIdClean || (kpIdStr ? `kp_${kpIdStr}` : '');
    const nameRu = String(raw.nameRu || '').trim();
    const nameOrig = String(raw.nameOriginal || raw.nameEn || '').trim();
    const name = nameRu || nameOrig;
    if (!id || !name) continue;

    const dedupKey = kpIdStr ? `kp:${kpIdStr}` : `id:${id}`;
    if (seenKeys.has(dedupKey) || (imdbIdClean && seenKeys.has(`tt:${imdbIdClean}`))) {
      continue;
    }

    const countries = Array.isArray(raw.countries)
      ? raw.countries
          .map((c) => (typeof c === 'string' ? c : String(c?.country || '')))
          .filter(Boolean)
      : [];
    const genres = Array.isArray(raw.genres)
      ? raw.genres
          .map((g) => (typeof g === 'string' ? g : String(g?.genre || '')))
          .filter(Boolean)
      : [];

    if (genres.some((g) => ADULT_GENRE_RE.test(g))) continue;

    // Require genuine Russian origin if countries are supplied
    if (
      countries.length > 0 &&
      !countries.some((c) => RUSSIAN_COUNTRY_RE.test(c))
    ) {
      continue;
    }

    const imdbScore = parseScoreNumber(raw.ratingImdb);
    const kpScore = parseScoreNumber(raw.ratingKinopoisk);
    const bestScore = Math.max(imdbScore, kpScore);
    if (bestScore < minRatingScore) continue;

    const titleKey = normalizeDedupTitle(name);
    if (titleKey && seenTitles.has(titleKey)) continue;

    const poster = String(raw.posterUrlPreview || raw.posterUrl || '').trim();
    if (!poster) continue;

    const yearNum = extractYearNumber(raw.year);
    const effectiveScore =
      imdbScore > 0 && kpScore > 0
        ? Math.round(((imdbScore * 0.55 + kpScore * 0.45) * 10)) / 10
        : imdbScore > 0
          ? imdbScore
          : kpScore;

    seenKeys.add(dedupKey);
    if (imdbIdClean) seenKeys.add(`tt:${imdbIdClean}`);
    if (titleKey) seenTitles.add(titleKey);

    out.push({
      id,
      kpId: kpIdStr || undefined,
      imdbId: imdbIdClean || undefined,
      type: mediaType,
      name,
      nameOriginal: nameOrig || undefined,
      poster,
      background: String(raw.posterUrl || poster).trim(),
      releaseInfo: yearNum ? String(yearNum) : undefined,
      imdbRating: (imdbScore > 0 ? imdbScore : kpScore).toFixed(1),
      genres,
      country: countries.join(', ') || 'Россия',
      imdbScore,
      kpScore,
      effectiveScore,
      origin: 'russian',
      popularityOrder: rankOffset + i,
      yearNum,
    });
  }

  return out;
}

export function mergeRecommendationLists(
  lists: RecommendedVodItem[][]
): RecommendedVodItem[] {
  const merged: RecommendedVodItem[] = [];
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();

  for (const list of lists) {
    for (const item of list) {
      if (!item?.id) continue;
      const kpKey = item.kpId ? `kp:${item.kpId}` : '';
      const ttKey = item.imdbId ? `tt:${item.imdbId}` : '';
      const titleKey = normalizeDedupTitle(item.name);
      if (
        seenIds.has(item.id) ||
        (kpKey && seenIds.has(kpKey)) ||
        (ttKey && seenIds.has(ttKey)) ||
        (titleKey && seenTitles.has(titleKey))
      ) {
        continue;
      }
      seenIds.add(item.id);
      if (kpKey) seenIds.add(kpKey);
      if (ttKey) seenIds.add(ttKey);
      if (titleKey) seenTitles.add(titleKey);
      merged.push(item);
    }
  }
  return merged;
}

export function rankRecommendations(
  items: RecommendedVodItem[],
  sortMode: RecommendationSortMode,
  options?: {
    hideWatched?: boolean;
    isWatched?: (item: RecommendedVodItem) => boolean;
    currentYear?: number;
    limit?: number;
  }
): RecommendedVodItem[] {
  const hideWatched = Boolean(options?.hideWatched);
  const isWatched = options?.isWatched;
  const currentYear = options?.currentYear || new Date().getFullYear();
  const limit = options?.limit ?? 24;

  let pool = hideWatched && isWatched ? items.filter((it) => !isWatched(it)) : [...items];

  if (sortMode === 'recent') {
    const strictRecent = pool.filter((it) => it.yearNum >= currentYear - 2);
    pool =
      strictRecent.length >= 6
        ? strictRecent
        : pool.filter((it) => it.yearNum >= currentYear - 4);
    pool.sort((a, b) => {
      if (b.yearNum !== a.yearNum) return b.yearNum - a.yearNum;
      if (b.effectiveScore !== a.effectiveScore) return b.effectiveScore - a.effectiveScore;
      return a.popularityOrder - b.popularityOrder;
    });
  } else if (sortMode === 'top_rated') {
    pool.sort((a, b) => {
      const scoreA = a.origin === 'foreign' ? a.imdbScore : a.effectiveScore;
      const scoreB = b.origin === 'foreign' ? b.imdbScore : b.effectiveScore;
      if (scoreB !== scoreA) return scoreB - scoreA;
      if (b.imdbScore !== a.imdbScore) return b.imdbScore - a.imdbScore;
      return a.popularityOrder - b.popularityOrder;
    });
  } else {
    // 'popular': keep live global/RU most-watched ranking order
    pool.sort((a, b) => a.popularityOrder - b.popularityOrder);
  }

  return pool.slice(0, limit);
}
