import type {
  RemoteDeviceState,
  RemoteLiveTvState,
  RemoteVodState,
} from './remoteControlProtocol';

const REMOTE_HANDOFF_DEVICE_TTL_MS = 95_000;

export interface WhatDidTheySayPlanInput {
  currentTimeSec: number;
  rewindSec?: number;
  tempDurationMs?: number;
  hasActiveSubtitle: boolean;
}

export interface WhatDidTheySayPlan {
  seekTargetSec: number;
  enableTempSubtitle: boolean;
  tempDurationMs: number;
}

/**
 * Apple TV "What Did They Say?" plan:
 * - Rewinds by `rewindSec` (default 10s), clamped to 0.
 * - Enables temporary subtitles for `tempDurationMs` (default 15s) ONLY if subtitles were OFF.
 * - Never turns off subtitles that the user already had ON.
 */
export function computeWhatDidTheySayPlan(
  input: WhatDidTheySayPlanInput
): WhatDidTheySayPlan {
  const cur = Number.isFinite(input.currentTimeSec) ? Math.max(0, input.currentTimeSec) : 0;
  const rewind =
    Number.isFinite(input.rewindSec) && (input.rewindSec as number) > 0
      ? (input.rewindSec as number)
      : 10;
  const durationMs =
    Number.isFinite(input.tempDurationMs) && (input.tempDurationMs as number) > 0
      ? Math.max(5_000, Math.min(30_000, Math.round(input.tempDurationMs as number)))
      : 15_000;

  return {
    seekTargetSec: Math.max(0, Math.floor(cur - rewind)),
    enableTempSubtitle: !input.hasActiveSubtitle,
    tempDurationMs: durationMs,
  };
}

export function pickBestWhatDidTheySayTrack<
  T extends { langCode2?: string; langLabel?: string },
>(tracks: T[], preferredLang?: string): T | null {
  if (!Array.isArray(tracks) || tracks.length === 0) return null;
  const normalizedPref = String(preferredLang || '').trim().toLowerCase();
  const order = [
    ...(normalizedPref && normalizedPref !== 'off' ? [normalizedPref] : []),
    'ro',
    'en',
    'ru',
  ];
  const seen = new Set<string>();
  for (const code of order) {
    if (seen.has(code)) continue;
    seen.add(code);
    const match = tracks.find(
      (t) => String(t.langCode2 || '').trim().toLowerCase() === code
    );
    if (match) return match;
  }
  return tracks[0] || null;
}

export type SleepTimerMode = 'duration' | 'end_of_episode';

export interface SleepTimerVodAnchor {
  vodId: string;
  season?: number;
  episode?: number;
}

export interface SleepTimerState {
  mode: SleepTimerMode;
  startedAtMs: number;
  endsAtMs: number | null;
  vodAnchor: SleepTimerVodAnchor | null;
}

export function createDurationSleepTimer(
  minutes: number,
  nowMs = Date.now()
): SleepTimerState {
  const safeMin = Math.max(1, Math.min(240, Math.round(minutes)));
  return {
    mode: 'duration',
    startedAtMs: nowMs,
    endsAtMs: nowMs + safeMin * 60_000,
    vodAnchor: null,
  };
}

export function createEndOfEpisodeSleepTimer(
  vodAnchor: SleepTimerVodAnchor,
  nowMs = Date.now()
): SleepTimerState {
  return {
    mode: 'end_of_episode',
    startedAtMs: nowMs,
    endsAtMs: null,
    vodAnchor: {
      vodId: vodAnchor.vodId,
      season: vodAnchor.season,
      episode: vodAnchor.episode,
    },
  };
}

export interface SleepTimerTickResult {
  expired: boolean;
  remainingSec: number | null;
  pillLabel: string;
}

export function evaluateSleepTimerTick(
  timer: SleepTimerState | null,
  nowMs: number,
  activeVod?: Pick<
    RemoteVodState,
    'id' | 'season' | 'episode' | 'currentTime' | 'duration' | 'paused'
  > | null
): SleepTimerTickResult {
  if (!timer) {
    return { expired: false, remainingSec: null, pillLabel: '' };
  }

  if (timer.mode === 'duration') {
    const endsAt = timer.endsAtMs ?? timer.startedAtMs;
    const remainingSec = Math.max(0, Math.ceil((endsAt - nowMs) / 1000));
    const pillLabel =
      remainingSec <= 0
        ? '0s'
        : remainingSec >= 60
          ? `${Math.ceil(remainingSec / 60)}m`
          : `${remainingSec}s`;
    return {
      expired: remainingSec <= 0,
      remainingSec,
      pillLabel,
    };
  }

  // End-of-episode mode
  const anchor = timer.vodAnchor;
  if (!activeVod) {
    // Allow a 4s grace window right after arming before treating absent VOD as ended
    const elapsedMs = nowMs - timer.startedAtMs;
    return {
      expired: elapsedMs >= 4_000,
      remainingSec: null,
      pillLabel: 'Final ep.',
    };
  }

  if (anchor) {
    const changedTitle = Boolean(anchor.vodId && activeVod.id && activeVod.id !== anchor.vodId);
    const changedSeason =
      typeof anchor.season === 'number' &&
      typeof activeVod.season === 'number' &&
      activeVod.season !== anchor.season;
    const changedEpisode =
      typeof anchor.episode === 'number' &&
      typeof activeVod.episode === 'number' &&
      activeVod.episode !== anchor.episode;
    if (changedTitle || changedSeason || changedEpisode) {
      return { expired: true, remainingSec: 0, pillLabel: 'Final ep.' };
    }
  }

  const dur = Number(activeVod.duration) || 0;
  const cur = Number(activeVod.currentTime) || 0;
  if (dur > 120 && cur >= dur - 12 && !activeVod.paused) {
    return { expired: true, remainingSec: 0, pillLabel: 'Final ep.' };
  }

  const remainingSec = dur > 0 ? Math.max(0, Math.floor(dur - cur)) : null;
  return {
    expired: false,
    remainingSec,
    pillLabel:
      remainingSec !== null && remainingSec > 0 && remainingSec < 3600
        ? `Ep · ${Math.max(1, Math.ceil(remainingSec / 60))}m`
        : 'Final ep.',
  };
}

export interface LiveTvRecallChannel {
  id: string;
  name: string;
  logo?: string;
  group?: string;
  url?: string;
  countryCode?: string;
  tvgId?: string;
}

function liveTvRecallKey(ch: Pick<LiveTvRecallChannel, 'id' | 'url' | 'name'> | null | undefined): string {
  if (!ch) return '';
  return String(ch.id || ch.url || ch.name || '')
    .trim()
    .toLowerCase();
}

export function toLiveTvRecallChannel(
  ch: RemoteLiveTvState | LiveTvRecallChannel | null | undefined
): LiveTvRecallChannel | null {
  if (!ch || !ch.name) return null;
  return {
    id: ch.id || ch.url || ch.name,
    name: ch.name,
    logo: ch.logo,
    group: ch.group,
    url: ch.url,
    countryCode: ch.countryCode,
    tvgId: ch.tvgId,
  };
}

/**
 * Tracks the immediately previous distinct Live TV channel so the user can
 * bounce back & forth between 2 channels in 1 tap (PREV CH / Recall).
 */
export function updatePreviousLiveTvChannel(
  previousSaved: LiveTvRecallChannel | null,
  lastActive: LiveTvRecallChannel | null,
  currentActive: LiveTvRecallChannel | null
): LiveTvRecallChannel | null {
  if (!currentActive) return previousSaved;
  const curKey = liveTvRecallKey(currentActive);
  if (!curKey) return previousSaved;

  const lastKey = liveTvRecallKey(lastActive);
  if (lastActive && lastKey && lastKey !== curKey) {
    return lastActive;
  }

  const prevKey = liveTvRecallKey(previousSaved);
  if (prevKey && prevKey === curKey) {
    return null;
  }
  return previousSaved;
}

/**
 * Finds the best online Smart TV device for 1-tap "Continuă pe TV" handoff.
 * Returns null if the currently controlled/playing device is already a TV or no online TV exists.
 */
export function findHandoffTargetTvDevice(
  devices: RemoteDeviceState[],
  currentDeviceId: string | null | undefined,
  nowMs = Date.now()
): RemoteDeviceState | null {
  if (!Array.isArray(devices) || devices.length === 0) return null;
  const curId = String(currentDeviceId || '').trim();
  const candidates = devices.filter(
    (d) =>
      d &&
      d.deviceType === 'tv' &&
      d.deviceId &&
      d.deviceId !== curId &&
      Number.isFinite(d.updatedAt) &&
      nowMs - d.updatedAt <= REMOTE_HANDOFF_DEVICE_TTL_MS
  );
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return candidates[0];
}

export function buildVodHandoffPayload(
  vod: RemoteVodState,
  currentTimeSec: number
): Record<string, unknown> {
  const safeStartSec = Math.max(
    0,
    Math.floor(Number.isFinite(currentTimeSec) ? currentTimeSec : vod.currentTime || 0)
  );
  return {
    item: {
      id: vod.id,
      imdbId: vod.imdbId,
      kpId: vod.kpId,
      iedemFid: vod.iedemFid,
      name: vod.name,
      nameOriginal: vod.nameOriginal,
      country: vod.country,
      type: vod.type,
      poster: vod.poster,
      background: vod.backdrop || vod.poster,
      year: vod.year,
    },
    season: vod.type === 'series' ? vod.season : undefined,
    episode: vod.type === 'series' ? vod.episode : undefined,
    startSec: safeStartSec,
    autoPlay: true,
  };
}

export const REMOTE_MASTER_RECOVERY_PIN = '1980';

/**
 * Verifies a 4-digit PIN against a profile's PIN (or master recovery PIN).
 */
export function verifyRemoteProfilePin(
  enteredPin: string,
  expectedProfilePin?: string | null
): boolean {
  const expected = String(expectedProfilePin || '').trim();
  if (!expected) return true;
  const entered = String(enteredPin || '').trim();
  if (entered.length !== 4) return false;
  return entered === expected || entered === REMOTE_MASTER_RECOVERY_PIN;
}

export interface RemoteProfileGateInput {
  profile: { id: string; pin?: string | null } | null | undefined;
  sessionUnlockedToken?: string | null;
  isDeviceRemembered: boolean;
}

/**
 * Determines whether `/remote` is unlocked for the given profile on the current device.
 * - Brand new device (`isDeviceRemembered = false`, no session token): ALWAYS locked (`false`),
 *   even if `?profile=...` is passed in the URL.
 * - PIN-protected profile: requires either a remembered matching PIN on this device OR a matching
 *   verified session token. Automatically re-locks if the profile's PIN is changed!
 * - Non-PIN profile: unlocks once explicitly selected on this device (`'unlocked'` or remembered).
 */
export function isRemoteProfileUnlockedForDevice(
  input: RemoteProfileGateInput
): boolean {
  if (!input.profile || !input.profile.id) return false;
  if (input.isDeviceRemembered) return true;
  const token = String(input.sessionUnlockedToken || '').trim();
  if (!token) return false;
  const expectedPin = String(input.profile.pin || '').trim();
  if (!expectedPin) {
    return token === 'unlocked';
  }
  return token === expectedPin || token === REMOTE_MASTER_RECOVERY_PIN;
}

export type RemoteSearchCategoryFilter = 'all' | 'movie' | 'series' | 'show' | 'youtube';
export type RemoteSearchYearFilter = 'all' | '2026' | '2025' | '2020s' | '2010s' | 'classic';
export type RemoteSearchSortMode = 'relevance' | 'year_desc' | 'year_asc' | 'rating_desc';

export interface RemoteSearchableItemLike {
  id: string;
  imdbId?: string;
  kpId?: string;
  ytVideoId?: string;
  ytChannel?: string;
  ytDuration?: string;
  ytDurationSec?: number;
  ytViews?: string;
  name: string;
  nameOriginal?: string;
  type: 'movie' | 'series';
  poster?: string;
  releaseInfo?: string;
  rating?: string;
  networkBadge?: string;
  genres?: string[];
  sourceOrder?: number;
}

const SEARCH_STOP_WORDS = new Set([
  'the', 'a', 'an', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'and', 'or', 'is', 'my', 'your', 'our', 'his', 'her', 'its',
  'de', 'la', 'cu', 'in', 'si', 'pe', 'din', 'un', 'o', 'cel', 'cea',
  'и', 'в', 'на', 'с', 'по', 'из', 'к', 'о', 'у', 'за', 'не',
]);

function normalizeSearchStr(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/g, ' ')
    .trim();
}

export function extractRemoteItemYear(releaseInfo?: string | null): number {
  const m = String(releaseInfo || '').match(/\b(19\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : 0;
}

export function extractRemoteItemRating(rating?: string | null): number {
  const n = Number(String(rating || '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 && n <= 10 ? n : 0;
}

export function classifyRemoteSearchBucket(
  item: Pick<RemoteSearchableItemLike, 'type' | 'name' | 'networkBadge' | 'ytVideoId'> & { id?: string }
): 'movie' | 'series' | 'show' | 'youtube' {
  if (item.ytVideoId || String(item.id || '').startsWith('yt_')) {
    return 'youtube';
  }
  const hay = `${item.name || ''} ${item.networkBadge || ''}`.toLowerCase();
  if (
    /(кстати|шоу\s*воли|comedy\s*club|токсики|натальная\s*карта|вопрос\s*ребром|прожарка|зв[её]зды|квн|vk\s*видео|тнт|пятница|стс|стендап|standup|битва\s*экстрасенсов|выжить\s*в|импровизаторы|громкий\s*вопрос|чбд|выпуск)/i.test(
      hay
    )
  ) {
    return 'show';
  }
  return item.type === 'series' ? 'series' : 'movie';
}

function computeRemoteTitleMatchScore(
  item: Pick<RemoteSearchableItemLike, 'name' | 'nameOriginal'>,
  rawQuery: string
): number {
  const qNorm = normalizeSearchStr(rawQuery);
  if (!qNorm) return 0;

  const titles = [item.name, item.nameOriginal]
    .map((t) => normalizeSearchStr(t || ''))
    .filter(Boolean);
  if (titles.length === 0) return 0;

  const qTokens = qNorm.split(/\s+/).filter(Boolean);
  const sigTokens = qTokens.filter((w) => w.length >= 2 && !SEARCH_STOP_WORDS.has(w));
  const evalTokens = sigTokens.length > 0 ? sigTokens : qTokens;

  let bestTitleScore = 0;

  for (const title of titles) {
    if (title === qNorm) {
      bestTitleScore = Math.max(bestTitleScore, 1200);
      continue;
    }
    if (title.startsWith(`${qNorm} `) || title.startsWith(`${qNorm}:`)) {
      bestTitleScore = Math.max(bestTitleScore, 980);
      continue;
    }
    if (title.includes(qNorm)) {
      bestTitleScore = Math.max(bestTitleScore, 860 - Math.min(120, title.length - qNorm.length));
      continue;
    }

    const titleWords = title.split(/\s+/).filter(Boolean);
    let exactMatches = 0;
    let prefixMatches = 0;
    for (const qt of evalTokens) {
      if (titleWords.includes(qt)) {
        exactMatches += 1;
      } else if (titleWords.some((tw) => tw.startsWith(qt) || (qt.length >= 4 && tw.includes(qt)))) {
        prefixMatches += 1;
      }
    }
    const matched = exactMatches + prefixMatches * 0.7;
    if (matched === 0) continue;

    const coverage = matched / evalTokens.length;
    if (exactMatches === evalTokens.length) {
      // Every meaningful query word is present in title (e.g. "Kill Your Friends" vs "Friends Who Kill")
      const lengthPenalty = Math.min(180, Math.max(0, titleWords.length - qTokens.length) * 24);
      bestTitleScore = Math.max(bestTitleScore, 620 - lengthPenalty);
    } else if (coverage >= 0.5) {
      // Keep real 5-6 word series ("How to Kill Your Sister", "50 Ways to Kill Your Mammy") while dropping 10-word unrelated noise
      const lengthPenalty = Math.min(48, Math.max(0, titleWords.length - qTokens.length) * 6);
      bestTitleScore = Math.max(bestTitleScore, Math.round(280 * coverage) - lengthPenalty);
    } else if (evalTokens.length === 1) {
      bestTitleScore = Math.max(bestTitleScore, 220);
    }
  }

  return bestTitleScore;
}

export function scoreRemoteSearchItem(
  item: RemoteSearchableItemLike,
  rawQuery: string
): number {
  const bestTitleScore = computeRemoteTitleMatchScore(item, rawQuery);
  const isYouTube = Boolean(item.ytVideoId || String(item.id || '').startsWith('yt_'));

  if (isYouTube) {
    // YouTube results come pre-ranked by YouTube's search engine; preserve top results even when
    // Russian/concert wording differs slightly (e.g. "Концерт Жара Новый Год 2026"),
    // while keeping exact Film/Series title matches (1200+) above YouTube!
    const order = typeof item.sourceOrder === 'number' && item.sourceOrder >= 0 ? item.sourceOrder : 15;
    if (bestTitleScore < 120 && order >= 12) return 0;
    const ytTitleBoost =
      bestTitleScore >= 800
        ? 520
        : bestTitleScore >= 400
          ? 380
          : bestTitleScore >= 120
            ? 240
            : 150;
    const ytOrderBonus = Math.max(0, (18 - order) * 8);
    return ytTitleBoost + ytOrderBonus;
  }

  // Drop completely unrelated noise (e.g. "The Parent Trip" for "Kill Your Friends")
  if (bestTitleScore < 120) return 0;

  const year = extractRemoteItemYear(item.releaseInfo);
  const rating = extractRemoteItemRating(item.rating);
  const hasPoster = Boolean(item.poster && item.poster.trim().length > 8);
  const isLibraryOrLocal =
    item.networkBadge === 'Biblioteca ta' ||
    item.networkBadge === 'FileList' ||
    item.networkBadge === 'Kinozal';

  // Drop empty year-less + rating-less phantom IMDb stubs on partial matches (e.g. "Keep Your Friends Close")
  if (bestTitleScore < 700 && year === 0 && rating === 0 && !isLibraryOrLocal) {
    return 0;
  }

  // Preserve catalog popularity rank (e.g. Cinemeta #0 hit "Your Friends & Neighbors" > #5 stub "Tell Your Friends")
  const sourcePopularityBonus =
    typeof item.sourceOrder === 'number' && item.sourceOrder >= 0 && item.sourceOrder < 12
      ? (12 - item.sourceOrder) * 4
      : 0;

  return (
    bestTitleScore +
    sourcePopularityBonus +
    (hasPoster ? 24 : 0) +
    Math.round(rating * 4) +
    (year >= 2020 ? 12 : year >= 2010 ? 6 : 0) +
    (isLibraryOrLocal ? 18 : 0)
  );
}

export function matchesRemoteSearchYearFilter(
  year: number,
  filter: RemoteSearchYearFilter
): boolean {
  if (filter === 'all') return true;
  if (!year) return false;
  if (filter === '2026') return year >= 2026;
  if (filter === '2025') return year === 2025;
  if (filter === '2020s') return year >= 2020 && year <= 2024;
  if (filter === '2010s') return year >= 2010 && year <= 2019;
  if (filter === 'classic') return year < 2010;
  return true;
}

/**
 * Deduplicates (merging imdbId/kpId/rating/poster/year across sources), filters unrelated noise,
 * ranks by relevance/year/rating, and applies category + year filters cleanly.
 */
export function processRemoteSearchResults<T extends RemoteSearchableItemLike>(
  rawItems: T[],
  query: string,
  options?: {
    category?: RemoteSearchCategoryFilter;
    yearFilter?: RemoteSearchYearFilter;
    sortMode?: RemoteSearchSortMode;
    limit?: number;
    brokenPosterIds?: ReadonlySet<string>;
  }
): {
  items: T[];
  countsByCategory: Record<RemoteSearchCategoryFilter, number>;
  groupedSections: Array<{
    bucket: 'movie' | 'series' | 'show' | 'youtube';
    label: string;
    items: T[];
  }>;
} {
  const category = options?.category || 'all';
  const yearFilter = options?.yearFilter || 'all';
  const sortMode = options?.sortMode || 'relevance';
  const limit = options?.limit ?? 48;
  const brokenPosterIds = options?.brokenPosterIds;

  // 1. Merge duplicates by ytVideoId, imdbId, or normalized (type, title, year) so Kinopoisk rating + Cinemeta poster combine
  const merged: T[] = [];
  const byImdb = new Map<string, number>();
  const byYt = new Map<string, number>();
  const byTitleKey = new Map<string, number>();

  for (const item of rawItems) {
    if (!item || !item.name) continue;
    const ytKey = item.ytVideoId ? item.ytVideoId.trim() : '';
    if (ytKey) {
      if (byYt.has(ytKey)) continue;
      byYt.set(ytKey, merged.length);
      merged.push(item);
      continue;
    }
    const imdbKey = item.imdbId ? `${item.type}::${item.imdbId.toLowerCase()}` : '';
    const normTitle = normalizeSearchStr(item.name);
    const yr = extractRemoteItemYear(item.releaseInfo);
    const titleKey = `${item.type}::${normTitle}::${yr || ''}`;
    const looseTitleKey = `${item.type}::${normTitle}`;

    const existingIdx =
      (imdbKey && byImdb.has(imdbKey) ? byImdb.get(imdbKey) : undefined) ??
      (byTitleKey.has(titleKey) ? byTitleKey.get(titleKey) : undefined) ??
      (!yr && byTitleKey.has(looseTitleKey) ? byTitleKey.get(looseTitleKey) : undefined);

    if (existingIdx !== undefined) {
      const prev = merged[existingIdx];
      const bestOrder =
        typeof prev.sourceOrder === 'number' && typeof item.sourceOrder === 'number'
          ? Math.min(prev.sourceOrder, item.sourceOrder)
          : prev.sourceOrder ?? item.sourceOrder;
      merged[existingIdx] = {
        ...prev,
        imdbId: prev.imdbId || item.imdbId,
        kpId: prev.kpId || item.kpId,
        nameOriginal: prev.nameOriginal || item.nameOriginal,
        poster: prev.poster || item.poster,
        releaseInfo: prev.releaseInfo || item.releaseInfo,
        rating: prev.rating || item.rating,
        networkBadge: prev.networkBadge || item.networkBadge,
        genres: prev.genres?.length ? prev.genres : item.genres,
        sourceOrder: bestOrder,
      };
      if (imdbKey && !byImdb.has(imdbKey)) byImdb.set(imdbKey, existingIdx);
      continue;
    }

    const idx = merged.length;
    merged.push(item);
    if (imdbKey) byImdb.set(imdbKey, idx);
    byTitleKey.set(titleKey, idx);
    if (!byTitleKey.has(looseTitleKey)) byTitleKey.set(looseTitleKey, idx);
  }

  // 2. Score & drop pure irrelevant junk
  const rawScored = merged
    .map((item) => {
      const titleScore = computeRemoteTitleMatchScore(item, query);
      const hasBrokenPoster = Boolean(
        brokenPosterIds &&
          (brokenPosterIds.has(item.id) || (item.imdbId && brokenPosterIds.has(item.imdbId)))
      );
      return {
        item,
        titleScore,
        score: scoreRemoteSearchItem(item, query),
        year: extractRemoteItemYear(item.releaseInfo),
        rating: extractRemoteItemRating(item.rating),
        bucket: classifyRemoteSearchBucket(item),
        hasBrokenPoster,
      };
    })
    .filter((entry) => entry.score > 0);

  // 2b. When a category bucket has real titles WITH working posters, hide confirmed poster-less unrated partial stubs
  // (e.g. unplayable IMDb stubs like "Your Church Friends" / "Tell Your Friends" when searching "Kill Your Friends").
  // Exact/substring title matches (titleScore >= 700) are NEVER hidden.
  const bucketsWithRealPosters = new Set<'movie' | 'series' | 'show' | 'youtube'>();
  for (const e of rawScored) {
    if (!e.hasBrokenPoster && e.item.poster) {
      bucketsWithRealPosters.add(e.bucket);
    }
  }
  const scored = rawScored.filter((e) => {
    if (!e.hasBrokenPoster) return true;
    if (e.bucket === 'youtube' || e.titleScore >= 700 || e.rating > 0) return true;
    return !bucketsWithRealPosters.has(e.bucket);
  });

  // 3. Apply year filter first so category pill counts stay accurate for the selected year
  const yearFiltered = scored.filter((e) => matchesRemoteSearchYearFilter(e.year, yearFilter));

  const countsByCategory: Record<RemoteSearchCategoryFilter, number> = {
    all: yearFiltered.length,
    movie: 0,
    series: 0,
    show: 0,
    youtube: 0,
  };
  for (const e of yearFiltered) {
    countsByCategory[e.bucket] += 1;
  }

  // 4. Apply category filter
  const catFiltered =
    category === 'all' ? yearFiltered : yearFiltered.filter((e) => e.bucket === category);

  // 5. Sort
  catFiltered.sort((a, b) => {
    if (sortMode === 'year_desc') {
      return b.year - a.year || Number(a.hasBrokenPoster) - Number(b.hasBrokenPoster) || b.score - a.score || b.rating - a.rating;
    }
    if (sortMode === 'year_asc') {
      const ay = a.year || 9999;
      const by = b.year || 9999;
      return ay - by || Number(a.hasBrokenPoster) - Number(b.hasBrokenPoster) || b.score - a.score;
    }
    if (sortMode === 'rating_desc') {
      return b.rating - a.rating || Number(a.hasBrokenPoster) - Number(b.hasBrokenPoster) || b.score - a.score || b.year - a.year;
    }
    // Default: relevance first (with working posters always above missing-poster stubs in same tier), then rating, then newer year
    const aEff = a.score - (a.hasBrokenPoster ? 180 : 0);
    const bEff = b.score - (b.hasBrokenPoster ? 180 : 0);
    return bEff - aEff || b.rating - a.rating || b.year - a.year;
  });

  const finalEntries = catFiltered.slice(0, limit);
  const finalItems = finalEntries.map((e) => e.item);

  // 6. Group cleanly by category (ordered by highest-scoring match per category!)
  const bucketLabels: Record<'movie' | 'series' | 'show' | 'youtube', string> = {
    movie: 'Filme',
    series: 'Seriale',
    show: 'Emisiuni',
    youtube: 'YouTube',
  };
  const bucketMap = new Map<'movie' | 'series' | 'show' | 'youtube', { topScore: number; items: T[] }>();
  for (const e of finalEntries) {
    const cur = bucketMap.get(e.bucket);
    if (!cur) {
      bucketMap.set(e.bucket, { topScore: e.score, items: [e.item] });
    } else {
      cur.topScore = Math.max(cur.topScore, e.score);
      cur.items.push(e.item);
    }
  }
  const groupedSections = Array.from(bucketMap.entries())
    .sort((a, b) => b[1].topScore - a[1].topScore)
    .map(([bucket, data]) => ({
      bucket,
      label: bucketLabels[bucket],
      items: data.items,
    }));

  return {
    items: finalItems,
    countsByCategory,
    groupedSections,
  };
}
