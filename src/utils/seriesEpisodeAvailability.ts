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
