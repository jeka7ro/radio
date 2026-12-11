export interface ParsedReleaseEpisodeRange {
  season: number;
  releasedCount: number;
  totalPlanned: number | null;
  isCompleteSeasonPack: boolean;
}

export interface SeasonReleaseEpisodeInput {
  episode: number;
  released?: string | null;
  firstAired?: string | null;
}

export interface SeasonReleaseStatus {
  season: number;
  releasedCount: number;
  totalCount: number;
  isPartial: boolean;
  isComplete: boolean;
  source:
    | 'torrent_range'
    | 'air_dates'
    | 'direct_vs_meta'
    | 'complete_inferred'
    | 'unknown';
  unreleasedEpisodes: Set<number>;
}

const MAX_REASONABLE_SEASON = 60;
const MAX_REASONABLE_EPISODES = 500;

function clampEpisodeRange(
  season: number,
  releasedCount: number,
  totalPlanned: number | null
): ParsedReleaseEpisodeRange | null {
  if (
    !Number.isFinite(season) ||
    season <= 0 ||
    season > MAX_REASONABLE_SEASON ||
    !Number.isFinite(releasedCount) ||
    releasedCount <= 0 ||
    releasedCount > MAX_REASONABLE_EPISODES
  ) {
    return null;
  }
  let normalizedTotal = totalPlanned;
  if (normalizedTotal !== null) {
    if (
      !Number.isFinite(normalizedTotal) ||
      normalizedTotal <= 0 ||
      normalizedTotal > MAX_REASONABLE_EPISODES
    ) {
      normalizedTotal = null;
    } else if (normalizedTotal < releasedCount) {
      normalizedTotal = releasedCount;
    }
  }
  return {
    season,
    releasedCount,
    totalPlanned: normalizedTotal,
    isCompleteSeasonPack:
      normalizedTotal !== null && releasedCount >= normalizedTotal,
  };
}

/**
 * Extracts explicit single-season number from release titles like:
 * - [S01], [S01 + Фильм о фильме]
 * - [02x01-04 из 08], [07х01-14 из 120]
 * - (3 сезон), Сезон 2
 * Returns null for multi-season packs like [S01-12] or S01-S04.
 */
export function extractExplicitSeasonNumber(releaseTitle?: string | null): number | null {
  const rel = String(releaseTitle || '').trim();
  if (!rel) return null;

  // Multi-season packs do not represent a single season
  if (/\[\s*S0*\d{1,2}\s*[-–—]\s*S?0*\d{1,2}\s*\]/i.test(rel)) {
    return null;
  }
  if (/\bS0*\d{1,2}\s*[-–—]\s*S0*\d{1,2}\b/i.test(rel)) {
    return null;
  }

  const mSxE = rel.match(/\[\s*S?0*(\d{1,2})\s*[xх]\s*0*\d{1,3}/i);
  if (mSxE) {
    const s = Number(mSxE[1]);
    return s > 0 && s <= MAX_REASONABLE_SEASON ? s : null;
  }

  const mSBracket = rel.match(/\[\s*S0*(\d{1,2})(?:\s*[+,]|\s*\])/i);
  if (mSBracket) {
    const s = Number(mSBracket[1]);
    return s > 0 && s <= MAX_REASONABLE_SEASON ? s : null;
  }

  const mRu = rel.match(
    /(?:^|[^\d])0*(\d{1,2})\s*сезон(?:$|[^a-zA-Zа-яёА-ЯЁ])|(?:^|[^a-zA-Zа-яёА-ЯЁ])сезон\s*0*(\d{1,2})(?:$|[^\d])/i
  );
  if (mRu) {
    const s = Number(mRu[1] || mRu[2]);
    return s > 0 && s <= MAX_REASONABLE_SEASON ? s : null;
  }

  return null;
}

/**
 * Parses season + released episode count + optional planned season total from torrent/catalog release titles.
 * Handles Kinozal/Rutor Russian bracket notations (Latin 'x' and Cyrillic 'х'), single-episode '[01x01 из 08]',
 * bracket ranges '[01-08 из 08]', prose '(2 сезон: 1-3 серии из 8)', and English 'S01E03' / 'S01E01-E08'.
 * Never fabricates episode counts for bare season packs like '[S01]' or multi-season packs '[S01-12]'.
 */
export function parseTorrentSeasonEpisodeRange(
  releaseTitle?: string | null,
  fallbackSeason = 1
): ParsedReleaseEpisodeRange | null {
  const rel = String(releaseTitle || '').trim();
  if (!rel) return null;

  const safeFallbackSeason =
    Number.isFinite(fallbackSeason) && fallbackSeason > 0
      ? Math.floor(fallbackSeason)
      : 1;

  // 1. [01x01-03 из 08], [01х01-09 из 12], [S01x01-08]
  const mBracketSeasonRange = rel.match(
    /\[\s*S?0*(\d{1,2})\s*[xх]\s*0*(\d{1,3})\s*[-–—]\s*0*(\d{1,3})(?:\s*(?:из|of|\/)\s*0*(\d{1,3}))?[^\]]*\]/i
  );
  if (mBracketSeasonRange) {
    return clampEpisodeRange(
      Number(mBracketSeasonRange[1]),
      Number(mBracketSeasonRange[3]),
      mBracketSeasonRange[4] ? Number(mBracketSeasonRange[4]) : null
    );
  }

  // 2. [01x01 из 08], [S01х01 из 12] (single episode released out of N)
  const mBracketSeasonSingle = rel.match(
    /\[\s*S?0*(\d{1,2})\s*[xх]\s*0*(\d{1,3})\s*(?:из|of|\/)\s*0*(\d{1,3})[^\]]*\]/i
  );
  if (mBracketSeasonSingle) {
    return clampEpisodeRange(
      Number(mBracketSeasonSingle[1]),
      Number(mBracketSeasonSingle[2]),
      Number(mBracketSeasonSingle[3])
    );
  }

  // 3. [01-08 из 08], [01-03 из 08] (bracket episode range without season prefix; never matches [S01-12])
  const mBracketEpRange = rel.match(
    /\[\s*0*(\d{1,3})\s*[-–—]\s*0*(\d{1,3})\s*(?:из|of|\/)\s*0*(\d{1,3})[^\]]*\]/i
  );
  if (mBracketEpRange) {
    const explicitS = extractExplicitSeasonNumber(rel) || safeFallbackSeason;
    return clampEpisodeRange(
      explicitS,
      Number(mBracketEpRange[2]),
      Number(mBracketEpRange[3])
    );
  }

  // 4. Prose with explicit total: (2 сезон: 1-3 серии из 8), 1-3 из 8 серий
  const mProseWithTotal = rel.match(
    /(?:(?:0*(\d{1,2})\s*сезон|сезон\s*0*(\d{1,2}))[^)\]\n]{0,24})?0*(\d{1,3})\s*[-–—]\s*0*(\d{1,3})(?:\s*(?:сери[йяи]?|выпуск(?:ов|а|и)?|ep\.?))?\s*(?:из|of)\s*0*(\d{1,3})/i
  );
  if (mProseWithTotal) {
    const s =
      Number(mProseWithTotal[1] || mProseWithTotal[2]) ||
      extractExplicitSeasonNumber(rel) ||
      safeFallbackSeason;
    return clampEpisodeRange(
      s,
      Number(mProseWithTotal[4]),
      Number(mProseWithTotal[5])
    );
  }

  // 5. Prose without total: 1-8 серии / 1-10 выпусков
  const mProseNoTotal = rel.match(
    /(?:(?:0*(\d{1,2})\s*сезон|сезон\s*0*(\d{1,2}))[^)\]\n]{0,24})?0*1\s*[-–—]\s*0*(\d{1,3})\s*(?:сери|выпуск)/i
  );
  if (mProseNoTotal) {
    const s =
      Number(mProseNoTotal[1] || mProseNoTotal[2]) ||
      extractExplicitSeasonNumber(rel) ||
      safeFallbackSeason;
    return clampEpisodeRange(s, Number(mProseNoTotal[3]), null);
  }

  // 6. Standard English S01E01-E08 or S01E03
  const mEnRange = rel.match(
    /\bS0*(\d{1,2})[.\s_-]*E0*(\d{1,3})\s*[-–—]\s*E?0*(\d{1,3})\b/i
  );
  if (mEnRange) {
    return clampEpisodeRange(
      Number(mEnRange[1]),
      Number(mEnRange[3]),
      null
    );
  }

  const mEnSingle = rel.match(/\bS0*(\d{1,2})[.\s_-]*E0*(\d{1,3})\b/i);
  if (mEnSingle) {
    return clampEpisodeRange(
      Number(mEnSingle[1]),
      Number(mEnSingle[2]),
      null
    );
  }

  return null;
}

/**
 * Returns true strictly when an episode's ISO release date (YYYY-MM-DD...) is AFTER today's UTC date.
 * Missing, empty, or unparseable dates return false (never falsely blocks playback).
 */
export function isEpisodeFutureAirDate(
  released?: string | null,
  nowMs = Date.now()
): boolean {
  const raw = String(released || '').trim();
  if (!raw) return false;
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return false;
  const epYmd = `${m[1]}-${m[2]}-${m[3]}`;
  const today = new Date(nowMs);
  const y = today.getUTCFullYear();
  const mo = String(today.getUTCMonth() + 1).padStart(2, '0');
  const d = String(today.getUTCDate()).padStart(2, '0');
  const todayYmd = `${y}-${mo}-${d}`;
  return epYmd > todayYmd;
}

export function computeSeasonReleaseStatus(params: {
  season: number;
  episodes: SeasonReleaseEpisodeInput[];
  releaseTitles?: Array<string | null | undefined>;
  directEpisodesCount?: number;
  allowDirectVsMetaPartial?: boolean;
  hasAuthoritativeEpisodes: boolean;
  explicitTotalPlanned?: number;
  nowMs?: number;
}): SeasonReleaseStatus {
  const {
    season,
    episodes,
    releaseTitles = [],
    directEpisodesCount = 0,
    allowDirectVsMetaPartial = false,
    hasAuthoritativeEpisodes,
    explicitTotalPlanned = 0,
    nowMs = Date.now(),
  } = params;

  const uniqueEpNums = Array.from(
    new Set(
      episodes
        .map((e) => Number(e.episode))
        .filter((n) => Number.isFinite(n) && n > 0)
    )
  ).sort((a, b) => a - b);

  // 1. Parse all release titles that match this season
  let maxExplicitReleased = 0;
  let maxExplicitPlanned = explicitTotalPlanned > 0 ? explicitTotalPlanned : 0;
  let maxAnyTorrentReleased = 0;

  for (const rawTitle of releaseTitles) {
    const parsed = parseTorrentSeasonEpisodeRange(rawTitle, season);
    if (!parsed || parsed.season !== season) continue;
    if (parsed.releasedCount > maxAnyTorrentReleased) {
      maxAnyTorrentReleased = parsed.releasedCount;
    }
    if (parsed.totalPlanned !== null) {
      if (parsed.releasedCount > maxExplicitReleased) {
        maxExplicitReleased = parsed.releasedCount;
      }
      if (parsed.totalPlanned > maxExplicitPlanned) {
        maxExplicitPlanned = parsed.totalPlanned;
      }
    }
  }

  // 2. Inspect episode air dates from metadata (Cinemeta / TMDB / Kinopoisk)
  const futureDateEps = new Set<number>();
  let datedEpsCount = 0;
  for (const ep of episodes) {
    const epNum = Number(ep.episode);
    if (!Number.isFinite(epNum) || epNum <= 0) continue;
    const rawDate = ep.released || ep.firstAired;
    if (rawDate && /^\d{4}-\d{2}-\d{2}/.test(String(rawDate).trim())) {
      datedEpsCount++;
      if (isEpisodeFutureAirDate(rawDate, nowMs)) {
        futureDateEps.add(epNum);
      }
    }
  }

  const metaTotal = hasAuthoritativeEpisodes ? uniqueEpNums.length : 0;
  const effectiveDirect = directEpisodesCount > 0 ? directEpisodesCount : 0;

  // Priority A: Explicit torrent range with planned total (e.g. [01x01-03 из 08] or [01-08 из 08])
  if (maxExplicitPlanned > 0) {
    const totalCount = Math.max(maxExplicitPlanned, metaTotal, maxExplicitReleased, effectiveDirect);
    const releasedCount = Math.min(
      totalCount,
      Math.max(maxExplicitReleased, effectiveDirect)
    );
    const unreleasedEpisodes = new Set<number>();
    if (releasedCount > 0 && releasedCount < totalCount) {
      for (let ep = releasedCount + 1; ep <= totalCount; ep++) {
        unreleasedEpisodes.add(ep);
      }
    }
    return {
      season,
      releasedCount,
      totalCount,
      isPartial: releasedCount > 0 && releasedCount < totalCount,
      isComplete: totalCount > 0 && releasedCount >= totalCount,
      source: 'torrent_range',
      unreleasedEpisodes,
    };
  }

  // Priority B: Future air dates in metadata (weekly ongoing Western/KP series)
  if (hasAuthoritativeEpisodes && datedEpsCount > 0 && futureDateEps.size > 0) {
    const totalCount = uniqueEpNums.length;
    const confirmedReleasedMax = Math.max(maxAnyTorrentReleased, effectiveDirect);
    const unreleasedEpisodes = new Set<number>();
    let releasedCount = 0;
    for (const epNum of uniqueEpNums) {
      if (futureDateEps.has(epNum) && epNum > confirmedReleasedMax) {
        unreleasedEpisodes.add(epNum);
      } else {
        releasedCount++;
      }
    }
    return {
      season,
      releasedCount,
      totalCount,
      isPartial: releasedCount > 0 && releasedCount < totalCount,
      isComplete: totalCount > 0 && releasedCount >= totalCount,
      source: 'air_dates',
      unreleasedEpisodes,
    };
  }

  // Priority C: Russian direct stream has fewer episodes than Kinopoisk metadata (and no torrent proves more)
  if (
    allowDirectVsMetaPartial &&
    hasAuthoritativeEpisodes &&
    effectiveDirect > 0 &&
    metaTotal > effectiveDirect &&
    maxAnyTorrentReleased <= effectiveDirect
  ) {
    const unreleasedEpisodes = new Set<number>();
    for (let ep = effectiveDirect + 1; ep <= metaTotal; ep++) {
      unreleasedEpisodes.add(ep);
    }
    return {
      season,
      releasedCount: effectiveDirect,
      totalCount: metaTotal,
      isPartial: true,
      isComplete: false,
      source: 'direct_vs_meta',
      unreleasedEpisodes,
    };
  }

  // Priority D: Authoritative complete episode list (metadata / direct stream / resolved torrent files)
  if (hasAuthoritativeEpisodes && uniqueEpNums.length > 0) {
    const totalCount = uniqueEpNums.length;
    return {
      season,
      releasedCount: totalCount,
      totalCount,
      isPartial: false,
      isComplete: true,
      source: 'complete_inferred',
      unreleasedEpisodes: new Set<number>(),
    };
  }

  // Fallback: unknown (placeholder fallback episodes — never pretend "12 din 12")
  return {
    season,
    releasedCount: 0,
    totalCount: 0,
    isPartial: false,
    isComplete: false,
    source: 'unknown',
    unreleasedEpisodes: new Set<number>(),
  };
}

export function formatSeasonReleaseProgressLabel(
  status: SeasonReleaseStatus | null | undefined,
  tr: (ro: string, en: string, ru: string) => string
): string {
  if (!status || status.totalCount <= 0 || status.releasedCount <= 0) {
    return '';
  }
  if (status.isPartial) {
    return tr(
      `Ieșite ${status.releasedCount} din ${status.totalCount}`,
      `${status.releasedCount} of ${status.totalCount} released`,
      `Вышло ${status.releasedCount} из ${status.totalCount}`
    );
  }
  return tr(
    `Ieșite ${status.releasedCount} din ${status.totalCount}`,
    `${status.releasedCount} of ${status.totalCount} released`,
    `Вышли ${status.releasedCount} из ${status.totalCount}`
  );
}

export function formatSeasonCompactRatio(
  status: SeasonReleaseStatus | null | undefined
): string {
  if (!status || status.totalCount <= 0 || status.releasedCount <= 0) {
    return '';
  }
  return `${status.releasedCount}/${status.totalCount}`;
}

/**
 * Checks whether a Kinozal/Rutor/NNMClub series release title matches a requested season number.
 * Correctly handles multi-season packs ("[1-2 сезон]", "[S01-S04]"), Russian prose ("(сезон 6, ...)",
 * "6 сезон"), bracket tags ("[S06]", "[04x01-02 из 17]"), and unnumbered Season 1 releases.
 */
export function matchesSeriesSeasonReleaseTitle(
  releaseTitle: string | null | undefined,
  season: number
): boolean {
  const rel = String(releaseTitle || '').trim();
  if (!rel || !Number.isFinite(season) || season <= 0) return false;

  // 1. Multi-season ranges: [1-2 сезон], [S01-S04], [S01-12], 1-4 сезоны
  const multiMatch =
    rel.match(/\[\s*S?0*(\d{1,2})\s*[-–—]\s*S?0*(\d{1,2})(?:\s*сезон[аы]?|\s*\])/i) ||
    rel.match(/\bS0*(\d{1,2})\s*[-–—]\s*S0*(\d{1,2})\b/i) ||
    rel.match(/(?:^|[^\d])0*(\d{1,2})\s*[-–—]\s*0*(\d{1,2})\s*сезон/i);
  if (multiMatch) {
    const startS = Number(multiMatch[1]);
    const endS = Number(multiMatch[2]);
    if (startS > 0 && endS >= startS && endS <= MAX_REASONABLE_SEASON) {
      return season >= startS && season <= endS;
    }
  }

  // 2. Explicit single season number (covers [S06], [04x01-02], (6 сезон), (сезон 6, ...), S04E01)
  const explicitS = extractExplicitSeasonNumber(rel);
  if (explicitS !== null) {
    return explicitS === season;
  }
  const enSeasonMatch = rel.match(/\bS0*(\d{1,2})(?:E\d+|\b)/i);
  if (enSeasonMatch) {
    return Number(enSeasonMatch[1]) === season;
  }

  // 3. No season indicator in title -> only matches Season 1
  return season === 1;
}

export interface SeriesTorrentCompletenessScore {
  /** 2 = Complete season pack ([S04], 1-16 из 16), 1 = Active/large ongoing pack, 0 = Obsolete tiny partial (1-4 ep out of >=6) */
  tier: 0 | 1 | 2;
  episodeCount: number;
}

/**
 * Scores a series torrent's completeness so complete season packs ([S04], 1-14 из 14)
 * always beat archived partial releases ([04x01-02 из 17]) whose indexers freeze stale peak seeder counts.
 */
export function getSeriesTorrentCompletenessScore(
  releaseTitle: string | null | undefined
): SeriesTorrentCompletenessScore {
  const rel = String(releaseTitle || '').trim();
  if (!rel) return { tier: 1, episodeCount: 0 };

  const parsed = parseTorrentSeasonEpisodeRange(rel);
  if (parsed) {
    if (parsed.isCompleteSeasonPack) {
      return { tier: 2, episodeCount: parsed.releasedCount };
    }
    const isTinyArchivedPartial =
      (parsed.totalPlanned !== null &&
        parsed.totalPlanned >= 6 &&
        parsed.releasedCount <= 4) ||
      (parsed.totalPlanned === null &&
        parsed.releasedCount <= 2 &&
        /\[\s*S?0*\d{1,2}\s*[xх]\s*0*1\s*[-–—]\s*0*2\s*\]/i.test(rel));
    return {
      tier: isTinyArchivedPartial ? 0 : 1,
      episodeCount: parsed.releasedCount,
    };
  }

  // No partial range: explicit season pack markers ([S04], [S02 + Фильм], [1-2 сезон], Season 4, 4 сезон) are complete packs
  if (
    /\[\s*S0*\d{1,2}(?:\s*[-–—]\s*S?0*\d{1,2})?(?:\s*[+,][^\]]*)?\s*\]/i.test(rel) ||
    /\b(?:Season\s*0*\d{1,2}|S0*\d{1,2}(?!E\d))\b/i.test(rel) ||
    /(?:^|[^\d])0*\d{1,2}(?:\s*[-–—]\s*0*\d{1,2})?\s*сезон/i.test(rel) ||
    /сезон\s*0*\d{1,2}\b/i.test(rel)
  ) {
    return { tier: 2, episodeCount: 999 };
  }

  return { tier: 1, episodeCount: 0 };
}

export interface SeriesTorrentRankable {
  releaseTitle: string;
  quality: string;
  seeders: number;
}

function getRankQualityScore(quality: string): number {
  if (quality === '4K UHD') return 4;
  if (quality === '1080p Full HD') return 3;
  if (quality === '720p HD') return 2;
  return 1;
}

/**
 * Comparator for ranking series torrents in `/api/filelist/resolve` and Kinozal search:
 * 1. Seeded (>= 1) before dead (0).
 * 2. Quality tier (4K UHD > 1080p Full HD > 720p HD > 480p SD).
 * 3. Completeness tier when both candidates have healthy seeders (>= 5, or both < 5):
 *    Complete season packs (tier 2) > Large ongoing packs (tier 1, most episodes first) > Tiny archived partials (tier 0).
 * 4. Higher seeder count as tie-breaker.
 */
export function compareSeriesTorrentsForPlayback(
  a: SeriesTorrentRankable,
  b: SeriesTorrentRankable
): number {
  const aSeeded = (a.seeders || 0) >= 1 ? 1 : 0;
  const bSeeded = (b.seeders || 0) >= 1 ? 1 : 0;
  if (bSeeded !== aSeeded) return bSeeded - aSeeded;

  const qa = getRankQualityScore(a.quality);
  const qb = getRankQualityScore(b.quality);
  if (qb !== qa) return qb - qa;

  const aHealthy = (a.seeders || 0) >= 5;
  const bHealthy = (b.seeders || 0) >= 5;
  if (aHealthy === bHealthy) {
    const ca = getSeriesTorrentCompletenessScore(a.releaseTitle);
    const cb = getSeriesTorrentCompletenessScore(b.releaseTitle);
    if (cb.tier !== ca.tier) return cb.tier - ca.tier;
    if (cb.tier !== 2 && cb.episodeCount !== ca.episodeCount) {
      return cb.episodeCount - ca.episodeCount;
    }
  } else {
    return bHealthy ? 1 : -1;
  }

  return (b.seeders || 0) - (a.seeders || 0);
}

export interface SeriesProgressMapLiteEntry {
  currentTime?: number;
  duration?: number;
  updatedAt?: number;
  isWatched?: boolean;
}

export interface ValidSeriesResumeTarget {
  season: number;
  episode: number;
  startSec: number;
}

/**
 * Self-heals a series whose selectedSeason/selectedEpisode is outside the authoritative
 * season list (for example when cross-series state poisoned 1-season "The Innocent" with S4E1).
 * Restores the most recent valid unwatched episode & timestamp (e.g. S1E7 @ 623s) instead of
 * trapping playback on a non-existent season or resetting the user back to S1E1.
 */
export function resolveValidSeriesResumeTarget(params: {
  selectedSeason: number;
  selectedEpisode: number;
  validSeasons: number[];
  validEpisodesBySeason?: Map<number, number[]>;
  episodeProgressMap?: Record<string, SeriesProgressMapLiteEntry> | null;
}): ValidSeriesResumeTarget | null {
  const {
    selectedSeason,
    selectedEpisode,
    validSeasons,
    validEpisodesBySeason,
    episodeProgressMap,
  } = params;
  if (!Array.isArray(validSeasons) || validSeasons.length === 0) return null;

  const validSeasonSet = new Set(validSeasons);
  if (validSeasonSet.has(selectedSeason)) {
    const validEps = validEpisodesBySeason?.get(selectedSeason);
    if (validEps && validEps.length > 0 && !validEps.includes(selectedEpisode)) {
      return {
        season: selectedSeason,
        episode: validEps[0] || 1,
        startSec: 0,
      };
    }
    return null;
  }

  const parsedEntries: Array<{
    season: number;
    episode: number;
    currentTime: number;
    updatedAt: number;
    isWatched: boolean;
  }> = [];

  for (const [key, entry] of Object.entries(episodeProgressMap || {})) {
    if (!entry || typeof entry !== 'object') continue;
    const m = key.match(/^S(\d+)E(\d+)$/i);
    if (!m) continue;
    const s = Number(m[1]);
    const e = Number(m[2]);
    if (!validSeasonSet.has(s) || e <= 0) continue;
    const validEps = validEpisodesBySeason?.get(s);
    if (validEps && validEps.length > 0 && !validEps.includes(e)) continue;
    const cur = Math.max(0, Math.floor(Number(entry.currentTime) || 0));
    const dur = Math.max(0, Math.floor(Number(entry.duration) || 0));
    const isWatched =
      Boolean(entry.isWatched) || (dur > 60 && cur / dur >= 0.92);
    parsedEntries.push({
      season: s,
      episode: e,
      currentTime: cur,
      updatedAt: Number(entry.updatedAt) || 0,
      isWatched,
    });
  }

  const inProgressUnwatched = parsedEntries
    .filter((x) => !x.isWatched && x.currentTime > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt || b.season - a.season || b.episode - a.episode);
  if (inProgressUnwatched.length > 0) {
    const best = inProgressUnwatched[0];
    return {
      season: best.season,
      episode: best.episode,
      startSec: best.currentTime,
    };
  }

  const watchedEntries = parsedEntries
    .filter((x) => x.isWatched)
    .sort((a, b) => b.season - a.season || b.episode - a.episode);
  if (watchedEntries.length > 0) {
    const lastWatched = watchedEntries[0];
    const epsInSeason = validEpisodesBySeason?.get(lastWatched.season);
    if (epsInSeason && epsInSeason.length > 0) {
      const nextEp = epsInSeason.find((ep) => ep > lastWatched.episode);
      if (nextEp) {
        return { season: lastWatched.season, episode: nextEp, startSec: 0 };
      }
      const nextSeason = validSeasons.find((s) => s > lastWatched.season);
      if (nextSeason) {
        const nextSeasonEps = validEpisodesBySeason?.get(nextSeason);
        return {
          season: nextSeason,
          episode: nextSeasonEps?.[0] || 1,
          startSec: 0,
        };
      }
    }
    return { season: lastWatched.season, episode: lastWatched.episode, startSec: 0 };
  }

  const fallbackSeason = validSeasons[0];
  const fallbackEp = validEpisodesBySeason?.get(fallbackSeason)?.[0] || 1;
  return { season: fallbackSeason, episode: fallbackEp, startSec: 0 };
}
