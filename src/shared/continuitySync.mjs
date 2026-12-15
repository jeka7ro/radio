/**
 * Canonical isomorphic continuity & watch-progress sync logic.
 *
 * Zero external dependencies — imported directly by:
 *   - Browser client (`src/views/smartTvLampaHelpers.ts`, `MediatecaView.tsx`, `SmartTvLampaViewCore.tsx`)
 *   - Netlify Serverless Functions (`netlify/functions/tv-sync.mjs`)
 *   - Vite dev middleware (`vite.config.ts`) & QNAP stream server
 */

export function isAdult18VodItem(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.isAdult18 === true || item.isAdultKlubnichka === true) return true;
  if (String(item.id || '').startsWith('klub_')) return true;
  if (
    Array.isArray(item.genres) &&
    item.genres.some((g) => /^erotic$/i.test(String(g || '').trim()))
  ) {
    return true;
  }
  return false;
}

/**
 * Strict denylist compaction: strips heavy Cinemeta catalog bloat (videos, cast,
 * links, trailers, awards, behaviorHints, long descriptions, dirty genres) while
 * preserving ALL playback/routing/badge fields (`iedemFid`, `iedemStreamUrl`,
 * `year`, `flTorrentId`, `qualityBadge`, `klubnichkaRawId`, `isAdult18`, etc.).
 */
export function compactProgressItem(item) {
  if (!item || typeof item !== 'object') return item;
  const clean = { ...item };
  delete clean.videos;
  delete clean.links;
  delete clean.trailers;
  delete clean.trailerStreams;
  delete clean.popularities;
  delete clean.cast;
  delete clean.director;
  delete clean.writer;
  delete clean.awards;
  delete clean.behaviorHints;
  // Strip stale progress-only fields that belong on the outer watch-progress entry, never nested inside item
  delete clean.season;
  delete clean.episode;
  delete clean.currentTime;
  delete clean.duration;
  delete clean.updatedAt;
  delete clean.watched;
  delete clean.isWatched;
  delete clean.episodeProgressMap;
  // Auto-scrub poisoned 'By the Way' (Кстати's English title) that leaked onto other shows via stale detailedMeta
  if (
    typeof clean.nameOriginal === 'string' &&
    /^by\s+the\s+way$/i.test(clean.nameOriginal.trim()) &&
    clean.id !== 'tt27998787' &&
    clean.imdbId !== 'tt27998787' &&
    String(clean.kpId || '') !== '5318639' &&
    !/кстати/i.test(String(clean.name || ''))
  ) {
    delete clean.nameOriginal;
  }
  if (typeof clean.description === 'string' && clean.description.length > 320) {
    clean.description = clean.description.slice(0, 320);
  }
  if (Array.isArray(clean.genres)) {
    const cleanGenres = [];
    for (const g of clean.genres) {
      if (typeof g !== 'string') continue;
      const t = g.trim();
      if (!t || t.length > 40 || t.includes('\uFFFD')) continue;
      if (!cleanGenres.includes(t)) cleanGenres.push(t);
      if (cleanGenres.length >= 8) break;
    }
    if (cleanGenres.length > 0) clean.genres = cleanGenres;
    else delete clean.genres;
  }
  return clean;
}

export function areVodItemsSame(a, b) {
  if (!a || !b) return false;
  if (a.type && b.type && a.type !== b.type) return false;

  const aId = String(a.id || '').trim();
  const bId = String(b.id || '').trim();
  if (aId && bId && aId === bId) return true;

  const aImdb = String(a.imdbId || a.imdb_id || (aId.startsWith('tt') ? aId : '')).trim();
  const bImdb = String(b.imdbId || b.imdb_id || (bId.startsWith('tt') ? bId : '')).trim();
  if (aImdb.startsWith('tt') && bImdb.startsWith('tt')) {
    return aImdb === bImdb;
  }

  const aKp = String(a.kpId || (aId.startsWith('kp_') ? aId.replace('kp_', '') : '')).trim();
  const bKp = String(b.kpId || (bId.startsWith('kp_') ? bId.replace('kp_', '') : '')).trim();
  if (aKp && bKp) {
    return aKp === bKp;
  }

  const aPrimary = [a.name, a.title]
    .filter(Boolean)
    .map((s) => String(s).toLowerCase().trim())
    .filter((s) => s.length > 2);
  const bPrimary = [b.name, b.title]
    .filter(Boolean)
    .map((s) => String(s).toLowerCase().trim())
    .filter((s) => s.length > 2);
  const aOrig = a.nameOriginal ? String(a.nameOriginal).toLowerCase().trim() : '';
  const bOrig = b.nameOriginal ? String(b.nameOriginal).toLowerCase().trim() : '';

  // Direct primary title match (e.g. same show title across KP & IMDb cards)
  if (aPrimary.some((t1) => bPrimary.includes(t1))) {
    return true;
  }
  // Cross-language match: primary name on one card equals nameOriginal on the other
  // (e.g. RU "Полярный" with nameOriginal "The Territory" vs EN "The Territory").
  // NEVER merge two shows solely because both happen to share a poisoned nameOriginal when their primary names differ!
  if (aOrig.length > 2 && bPrimary.includes(aOrig)) {
    return true;
  }
  if (bOrig.length > 2 && aPrimary.includes(bOrig)) {
    return true;
  }

  return false;
}

export function getVodCanonicalKey(itemOrEntry) {
  if (!itemOrEntry || typeof itemOrEntry !== 'object') return null;
  const item = 'item' in itemOrEntry ? itemOrEntry.item : itemOrEntry;
  if (!item || typeof item !== 'object') return null;

  const rawId = String(item.id || '').trim();
  const rawImdb = String(item.imdbId || item.imdb_id || '').trim();
  if (rawImdb.startsWith('tt')) return rawImdb;
  if (rawId.startsWith('tt')) return rawId;

  const kpId = String(item.kpId || '').trim();
  if (kpId) return `kp_${kpId}`;
  if (rawId.startsWith('kp_')) return rawId;

  return rawId || null;
}

/**
 * True ONLY when an entry represents an explicit user "Reset / Clear progress"
 * (`currentTime === 0`, `isWatched === false`, and no episode has time or watched flag).
 */
export function isProgressEntryCleared(entry) {
  if (!entry || typeof entry !== 'object') return false;
  return (
    (entry.currentTime || 0) === 0 &&
    entry.isWatched === false &&
    (!entry.episodeProgressMap ||
      Object.values(entry.episodeProgressMap).every(
        (ep) => (ep?.currentTime || 0) === 0 && !ep?.isWatched
      ))
  );
}

export function mergeEpisodeProgressMaps(baseEpMap, incomingEpMap) {
  const merged = { ...(baseEpMap || {}) };
  if (incomingEpMap && typeof incomingEpMap === 'object') {
    for (const [epK, epV] of Object.entries(incomingEpMap)) {
      if (!epV || typeof epV !== 'object') continue;
      const prevEp = merged[epK];
      if (!prevEp || (Number(epV.updatedAt) || 0) >= (Number(prevEp.updatedAt) || 0)) {
        merged[epK] = epV;
      }
    }
  }
  return merged;
}

export function mergeTwoProgressEntries(base, incoming) {
  const baseTime = Number(base?.updatedAt) || 0;
  const incTime = Number(incoming?.updatedAt) || 0;

  // Explicit user clear wins symmetrically in BOTH directions so stale snapshots never resurrect wiped episodes
  if (isProgressEntryCleared(incoming) && incTime >= baseTime) {
    return incoming;
  }
  if (isProgressEntryCleared(base) && baseTime > incTime) {
    return base;
  }

  const preferIncoming = incTime >= baseTime;
  const primary = preferIncoming ? incoming : base;
  const secondary = preferIncoming ? base : incoming;

  const mergedEpMap = mergeEpisodeProgressMaps(
    secondary?.episodeProgressMap,
    primary?.episodeProgressMap
  );
  const hasEpMap =
    Object.keys(mergedEpMap).length > 0 ||
    Boolean(primary?.episodeProgressMap) ||
    Boolean(secondary?.episodeProgressMap);

  const pItem = primary?.item || {};
  const sItem = secondary?.item || {};
  const preserveAdult18 = isAdult18VodItem(pItem) || isAdult18VodItem(sItem);
  const preserveAdultKlub = Boolean(pItem.isAdultKlubnichka || sItem.isAdultKlubnichka);

  const resolvedImdb =
    pItem.imdbId ||
    sItem.imdbId ||
    (String(pItem.id || '').startsWith('tt')
      ? pItem.id
      : String(sItem.id || '').startsWith('tt')
        ? sItem.id
        : undefined);
  const resolvedKp = pItem.kpId || sItem.kpId;
  const canonicalId =
    resolvedImdb && String(resolvedImdb).startsWith('tt')
      ? resolvedImdb
      : String(pItem.id || '').startsWith('tt')
        ? pItem.id
        : String(sItem.id || '').startsWith('tt')
          ? sItem.id
          : pItem.id || sItem.id;

  const mergedItem =
    primary?.item || secondary?.item
      ? {
          ...sItem,
          ...pItem,
          ...(preserveAdult18 ? { isAdult18: true } : {}),
          ...(preserveAdultKlub ? { isAdultKlubnichka: true } : {}),
          ...(canonicalId ? { id: canonicalId } : {}),
          ...(resolvedImdb ? { imdbId: resolvedImdb } : {}),
          ...(resolvedKp ? { kpId: resolvedKp } : {}),
          ...(pItem.flTorrentId || sItem.flTorrentId
            ? { flTorrentId: pItem.flTorrentId || sItem.flTorrentId }
            : {}),
          ...(pItem.releaseTitle || sItem.releaseTitle
            ? { releaseTitle: pItem.releaseTitle || sItem.releaseTitle }
            : {}),
          ...(pItem.poster || sItem.poster
            ? { poster: pItem.poster || sItem.poster }
            : {}),
          ...(pItem.background || sItem.background
            ? { background: pItem.background || sItem.background }
            : {}),
        }
      : undefined;

  const sameEp =
    primary?.season === secondary?.season &&
    primary?.episode === secondary?.episode;
  const primaryCur = primary?.currentTime || 0;
  const secondaryCur = secondary?.currentTime || 0;
  const strictlyNewer = Math.abs(incTime - baseTime) > 1500;
  // Never copy secondary's timestamp onto a DIFFERENT episode (e.g. finished S4:E7 1406s -> newly started S4:E8 0s)
  const targetCurrentTime = strictlyNewer
    ? primaryCur
    : sameEp
      ? Math.max(primaryCur, secondaryCur)
      : primaryCur;

  const primaryDur = Number(primary?.duration) || 0;
  const secondaryDur = Number(secondary?.duration) || 0;
  const isSeriesEntry =
    (mergedItem?.type || primary?.item?.type || secondary?.item?.type) === 'series';
  const primaryEpKey =
    isSeriesEntry && primary?.season && primary?.episode
      ? `S${primary.season}E${primary.episode}`
      : '';
  const epOwnDuration =
    primaryEpKey && mergedEpMap[primaryEpKey]
      ? Number(mergedEpMap[primaryEpKey]?.duration) || 0
      : 0;
  const resolvedDuration =
    epOwnDuration > 60
      ? epOwnDuration
      : sameEp
        ? Math.max(primaryDur, secondaryDur)
        : primaryDur > 0
          ? primaryDur
          : secondaryDur;
  const maxSeasons =
    Math.max(primary?.totalSeasons || 0, secondary?.totalSeasons || 0) ||
    primary?.totalSeasons ||
    secondary?.totalSeasons;

  return {
    ...secondary,
    ...primary,
    ...(mergedItem ? { item: mergedItem } : {}),
    currentTime: targetCurrentTime,
    isWatched: strictlyNewer
      ? primary?.isWatched
      : primary?.isWatched ?? secondary?.isWatched,
    ...(resolvedDuration > 0 || primary?.duration !== undefined || secondary?.duration !== undefined
      ? { duration: resolvedDuration }
      : {}),
    ...(primary?.totalEpisodesInSeason || secondary?.totalEpisodesInSeason
      ? {
          totalEpisodesInSeason:
            primary?.totalEpisodesInSeason || secondary?.totalEpisodesInSeason,
        }
      : {}),
    ...(maxSeasons ? { totalSeasons: maxSeasons } : {}),
    ...(hasEpMap ? { episodeProgressMap: mergedEpMap } : {}),
    updatedAt: Math.max(baseTime, incTime),
  };
}

export function deduplicateProgressMap(map, options = {}) {
  if (!map || typeof map !== 'object') return {};
  const shouldCompact = options.compact === true;
  const result = {};
  const groups = [];

  for (const [pk, entry] of Object.entries(map)) {
    if (!entry || typeof entry !== 'object' || !entry.item) {
      if (entry && typeof entry === 'object') {
        result[pk] = entry;
      }
      continue;
    }
    let matched = null;
    for (const group of groups) {
      if (areVodItemsSame(group[0]?.item, entry.item)) {
        matched = group;
        break;
      }
    }
    if (matched) {
      matched.push(entry);
    } else {
      groups.push([entry]);
    }
  }

  for (const group of groups) {
    let fin = group[0];
    if (group.length > 1) {
      for (let i = 1; i < group.length; i++) {
        fin = mergeTwoProgressEntries(fin, group[i]);
      }
    } else if (
      fin.item?.imdbId &&
      String(fin.item.imdbId).startsWith('tt') &&
      !String(fin.item.id || '').startsWith('tt')
    ) {
      fin = { ...fin, item: { ...fin.item, id: fin.item.imdbId } };
    }
    const targetKey = getVodCanonicalKey(fin) || fin.item?.id;
    if (targetKey) {
      result[targetKey] =
        shouldCompact && fin.item
          ? { ...fin, item: compactProgressItem(fin.item) }
          : fin;
    }
  }

  return result;
}

export function dedupeAndMergeProgressMaps(baseMap, incomingMap) {
  const merged = { ...(baseMap || {}) };
  for (const [k, v] of Object.entries(incomingMap || {})) {
    if (!v || typeof v !== 'object') continue;
    const existing = merged[k];
    if (!existing) {
      merged[k] = v;
      continue;
    }
    if (isProgressEntryCleared(v) && (Number(v.updatedAt) || 0) >= (Number(existing.updatedAt) || 0)) {
      merged[k] = v;
      continue;
    }
    merged[k] = mergeTwoProgressEntries(existing, v);
  }
  return deduplicateProgressMap(merged, { compact: true });
}

export function mergeTwoProfileRecords(a, b) {
  const tsA = typeof a?.updatedAt === 'number' ? a.updatedAt : 0;
  const tsB = typeof b?.updatedAt === 'number' ? b.updatedAt : 0;
  const primary = tsB >= tsA ? b : a;
  const secondary = tsB >= tsA ? a : b;
  const merged = {
    ...secondary,
    ...primary,
    defaultAudioPref: primary.defaultAudioPref || secondary.defaultAudioPref,
    defaultSubLang: primary.defaultSubLang || secondary.defaultSubLang,
    defaultSubFontSize: primary.defaultSubFontSize || secondary.defaultSubFontSize,
    defaultSubFontPx: primary.defaultSubFontPx || secondary.defaultSubFontPx,
    tvTheme: primary.tvTheme || secondary.tvTheme,
  };
  const maxTs = Math.max(tsA, tsB);
  if (maxTs > 0) merged.updatedAt = maxTs;
  return merged;
}

export function normalizeProfileUniqueName(name) {
  return String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function mergeProfileListsWithTombstones(lists, deletedMap = {}) {
  const byId = new Map();
  const idByNormName = new Map();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const p of list) {
      if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !p.id) continue;
      if (p.id === 'p1' && p.name === 'Eugeniu' && !p.pin) continue;
      const delTs = p.id !== 'p1' ? Number(deletedMap[p.id]) || 0 : 0;
      const pTs = typeof p.updatedAt === 'number' ? p.updatedAt : 0;
      if (delTs > 0 && pTs <= delTs) continue;
      const prev = byId.get(p.id);
      if (!prev) {
        const normName = normalizeProfileUniqueName(p.name);
        if (normName && idByNormName.has(normName) && idByNormName.get(normName) !== p.id) {
          continue;
        }
        byId.set(p.id, p);
        if (normName) {
          idByNormName.set(normName, p.id);
        }
        continue;
      }
      const nextMerged = mergeTwoProfileRecords(prev, p);
      const mergedNormName = normalizeProfileUniqueName(nextMerged.name);
      const ownerId = mergedNormName ? idByNormName.get(mergedNormName) : undefined;
      if (ownerId && ownerId !== p.id) {
        nextMerged.name = prev.name;
      } else {
        const prevNormName = normalizeProfileUniqueName(prev.name);
        if (
          prevNormName &&
          prevNormName !== mergedNormName &&
          idByNormName.get(prevNormName) === p.id
        ) {
          idByNormName.delete(prevNormName);
        }
        if (mergedNormName) {
          idByNormName.set(mergedNormName, p.id);
        }
      }
      byId.set(p.id, nextMerged);
    }
  }
  return Array.from(byId.values()).slice(0, 32);
}

export function dedupeAndMergeSavedLists(lists) {
  const seen = new Set();
  const merged = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (item && item.id && !seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
    }
  }
  return merged.slice(0, 300);
}

const DEFAULT_P1_RADIO_SEED_IDS = new Set([
  '96253329-0601-11e8-ae97-52543be04c81',
  'fav-radio-kissfm-ro',
  'fav-radio-zu-ro',
  'fav-radio-europafm-ro',
  'fav-radio-magicfm-ro',
  'fav-radio-digifm-ro',
  'fav-radio-virgin-ro',
  'fav-radio-profm-ro',
  'fav-radio-rockfm-ro',
  'fav-radio-rmc-it',
  'fav-radio-europaplus-ru',
]);

export function getRadioStationSyncKey(station) {
  if (!station || typeof station !== 'object') return '';
  const uuid = String(station.stationuuid || '').trim().toLowerCase();
  if (uuid) return `id:${uuid}`;
  const rawUrl = String(station.url_resolved || station.url || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '');
  if (rawUrl) return `url:${rawUrl}`;
  const name = String(station.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return name ? `name:${name}` : '';
}

export function isDefaultOnlyRadioFavoriteList(stations) {
  if (!Array.isArray(stations) || stations.length === 0) return true;
  return stations.every((st) => {
    const id = String(st?.stationuuid || '').trim();
    return Boolean(id) && DEFAULT_P1_RADIO_SEED_IDS.has(id);
  });
}

function normalizeRemovedMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    const ts = Number(v) || 0;
    if (k && ts > 0) out[String(k)] = ts;
  }
  return out;
}

function mergeRemovedMaps(a, b) {
  const out = normalizeRemovedMap(a);
  const bNorm = normalizeRemovedMap(b);
  for (const [k, ts] of Object.entries(bNorm)) {
    if (!out[k] || ts > out[k]) out[k] = ts;
  }
  // Cap tombstones to newest 400 entries so payload stays tiny
  const entries = Object.entries(out);
  if (entries.length > 400) {
    entries.sort((x, y) => y[1] - x[1]);
    return Object.fromEntries(entries.slice(0, 400));
  }
  return out;
}

/**
 * Anti-wipe, tombstone-aware merge for per-profile Radio Favorites.
 *
 * Guarantees:
 *   1. A fresh device's default seed (`isDefaultSeed: true` or `updatedAt <= 0` or pure 11-default list
 *      without explicit removals) can NEVER wipe a user's curated custom stations.
 *   2. Auto-recovery: if cloud was previously overwritten by the 11-default seed (`isDefaultOnly`),
 *      ANY device holding real user-added custom stations automatically rescues them even if its
 *      local timestamp is older than the accidental default overwrite!
 *   3. Multi-device additions union cleanly; explicit unfavorite removals persist via `removedMap`.
 */
export function mergeRadioFavoritesPayload(current, incoming) {
  const curStations = Array.isArray(current?.stations) ? current.stations : [];
  const incStations = Array.isArray(incoming?.stations) ? incoming.stations : [];
  const curTs = Number(current?.updatedAt) || 0;
  const incTs = Number(incoming?.updatedAt) || 0;
  const curIsSeed = Boolean(current?.isDefaultSeed) || (curTs <= 1000 && isDefaultOnlyRadioFavoriteList(curStations));
  const incIsSeed = Boolean(incoming?.isDefaultSeed) || incTs <= 0;
  const curRemoved = normalizeRemovedMap(current?.removedMap);
  const incRemoved = normalizeRemovedMap(incoming?.removedMap);
  const mergedRemoved = mergeRemovedMaps(curRemoved, incRemoved);

  // 1. Fresh/seed incoming payload NEVER overwrites an existing non-empty state
  if (incIsSeed && curStations.length > 0) {
    return {
      updatedAt: curTs,
      stations: curStations.slice(0, 300),
      ...(Object.keys(mergedRemoved).length > 0 ? { removedMap: mergedRemoved } : {}),
    };
  }

  const curDefaultOnly = isDefaultOnlyRadioFavoriteList(curStations);
  const incDefaultOnly = isDefaultOnlyRadioFavoriteList(incStations);

  // 2. Existing list has custom user stations; incoming is pure default-only without explicit deletions -> BLOCK WIPE!
  if (!curDefaultOnly && incDefaultOnly && Object.keys(incRemoved).length === 0) {
    return {
      updatedAt: curTs,
      stations: curStations.slice(0, 300),
      ...(Object.keys(mergedRemoved).length > 0 ? { removedMap: mergedRemoved } : {}),
    };
  }

  // 3. Auto-recovery: cloud was wiped to default-only while incoming device holds real custom stations -> RESCUE!
  if (curDefaultOnly && !incDefaultOnly) {
    const rescuedTs = Math.max(incTs, curTs + 1, Date.now());
    const rescuedRemoved = { ...incRemoved };
    const seen = new Set();
    const out = [];
    for (const st of incStations) {
      const key = getRadioStationSyncKey(st);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(st);
    }
    return {
      updatedAt: rescuedTs,
      stations: out.slice(0, 300),
      ...(Object.keys(rescuedRemoved).length > 0 ? { removedMap: rescuedRemoved } : {}),
    };
  }

  // 4. Both empty or seed -> accept whichever is newer
  if (curStations.length === 0) {
    return {
      updatedAt: incTs,
      stations: incStations.slice(0, 300),
      ...(Object.keys(mergedRemoved).length > 0 ? { removedMap: mergedRemoved } : {}),
    };
  }
  if (incStations.length === 0 && Object.keys(incRemoved).length === 0) {
    return {
      updatedAt: curTs,
      stations: curStations.slice(0, 300),
      ...(Object.keys(mergedRemoved).length > 0 ? { removedMap: mergedRemoved } : {}),
    };
  }

  // 5. Tombstone-aware union merge: order of newer side first, preserving additions from older side
  //    unless explicitly deleted in `mergedRemoved`.
  const incomingIsNewer = incTs >= curTs;
  const primaryList = incomingIsNewer ? incStations : curStations;
  const secondaryList = incomingIsNewer ? curStations : incStations;
  const primaryTs = incomingIsNewer ? incTs : curTs;
  const secondaryTs = incomingIsNewer ? curTs : incTs;

  const seen = new Set();
  const merged = [];
  for (const st of primaryList) {
    const key = getRadioStationSyncKey(st);
    if (!key || seen.has(key)) continue;
    const delTs = mergedRemoved[key] || 0;
    if (delTs > 0 && primaryTs <= delTs) continue;
    seen.add(key);
    merged.push(st);
  }
  for (const st of secondaryList) {
    const key = getRadioStationSyncKey(st);
    if (!key || seen.has(key)) continue;
    const delTs = mergedRemoved[key] || 0;
    if (delTs > 0 && secondaryTs <= delTs) continue;
    // If primary had explicit removals (same-device removal), respect primary's deletion tombstone above
    seen.add(key);
    merged.push(st);
  }

  // Clear tombstone for any station explicitly re-added on the newer side
  for (const st of primaryList) {
    const key = getRadioStationSyncKey(st);
    if (key && mergedRemoved[key] && primaryTs > mergedRemoved[key]) {
      delete mergedRemoved[key];
    }
  }

  return {
    updatedAt: Math.max(curTs, incTs),
    stations: merged.slice(0, 300),
    ...(Object.keys(mergedRemoved).length > 0 ? { removedMap: mergedRemoved } : {}),
    ...(curIsSeed && incIsSeed ? { isDefaultSeed: true } : {}),
  };
}

export function getTvChannelSyncKey(ch) {
  if (!ch || typeof ch !== 'object') return '';
  const id = String(ch.id || '').trim();
  if (id) return `id:${id}`;
  const url = String(ch.url || '').trim().toLowerCase();
  if (url) return `url:${url}`;
  const name = String(ch.name || '').trim().toLowerCase();
  return name ? `name:${name}` : '';
}

/**
 * Anti-wipe, tombstone-aware merge for per-profile TV Channel Favorites.
 * Prevents fresh/uninitialized devices (`isDefaultSeed: true` or `updatedAt <= 0`) from wiping
 * cloud TV favorites while merging additions and respecting explicit removals across devices.
 */
export function mergeTvChannelFavoritesPayload(current, incoming) {
  const curChannels = Array.isArray(current?.channels) ? current.channels : [];
  const incChannels = Array.isArray(incoming?.channels) ? incoming.channels : [];
  const curTs = Number(current?.updatedAt) || 0;
  const incTs = Number(incoming?.updatedAt) || 0;
  const incIsSeed = Boolean(incoming?.isDefaultSeed) || incTs <= 0;
  const curRemoved = normalizeRemovedMap(current?.removedMap);
  const incRemoved = normalizeRemovedMap(incoming?.removedMap);
  const mergedRemoved = mergeRemovedMaps(curRemoved, incRemoved);

  if (incIsSeed && curChannels.length > 0) {
    return {
      updatedAt: curTs,
      channels: curChannels.slice(0, 400),
      ...(Object.keys(mergedRemoved).length > 0 ? { removedMap: mergedRemoved } : {}),
    };
  }
  if (curChannels.length === 0) {
    return {
      updatedAt: incTs,
      channels: incChannels.slice(0, 400),
      ...(Object.keys(mergedRemoved).length > 0 ? { removedMap: mergedRemoved } : {}),
    };
  }
  if (incChannels.length === 0 && Object.keys(incRemoved).length === 0) {
    return {
      updatedAt: curTs,
      channels: curChannels.slice(0, 400),
      ...(Object.keys(mergedRemoved).length > 0 ? { removedMap: mergedRemoved } : {}),
    };
  }

  const incomingIsNewer = incTs >= curTs;
  const primaryList = incomingIsNewer ? incChannels : curChannels;
  const secondaryList = incomingIsNewer ? curChannels : incChannels;
  const primaryTs = incomingIsNewer ? incTs : curTs;
  const secondaryTs = incomingIsNewer ? curTs : incTs;

  const seen = new Set();
  const merged = [];
  for (const ch of primaryList) {
    const key = getTvChannelSyncKey(ch);
    if (!key || seen.has(key)) continue;
    const delTs = mergedRemoved[key] || 0;
    if (delTs > 0 && primaryTs <= delTs) continue;
    seen.add(key);
    merged.push(ch);
  }
  for (const ch of secondaryList) {
    const key = getTvChannelSyncKey(ch);
    if (!key || seen.has(key)) continue;
    const delTs = mergedRemoved[key] || 0;
    if (delTs > 0 && secondaryTs <= delTs) continue;
    seen.add(key);
    merged.push(ch);
  }

  for (const ch of primaryList) {
    const key = getTvChannelSyncKey(ch);
    if (key && mergedRemoved[key] && primaryTs > mergedRemoved[key]) {
      delete mergedRemoved[key];
    }
  }

  return {
    updatedAt: Math.max(curTs, incTs),
    channels: merged.slice(0, 400),
    ...(Object.keys(mergedRemoved).length > 0 ? { removedMap: mergedRemoved } : {}),
  };
}
