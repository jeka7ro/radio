/**
 * Netlify Serverless Function: /api/radio-meta
 * Reads live ICY / Icecast metadata & official station now-playing APIs
 * (Romania MRO/Virgin/DigiFM/ProFM, Russia TopRadio/RadioRecord/101.ru, Italy MRO),
 * parses Mediaset/RMC tilde (~), Adswizz, ID3, and standard Artist - Title formats,
 * preserves the radio stream's authoritative artist & song title,
 * enriches with verified Album Cover Art & Artist Portrait from Deezer + iTunes,
 * and supports single-request batch resolution (POST /api/radio-meta) for Radio Live grids.
 */

import { fetchSafeExternalUrl, isDisallowedTargetUrl } from './_ssrfGuard.mjs';

const trackRichMetaCache = new Map();
const latestStreamTitleByUrl = new Map();
const stationResultCache = new Map();

// Shared upstream catalog caches (prevents thundering herd on batch requests)
const mroListCache = new Map(); // domain -> { ts, promise?, list }
let radioRecordStationsCache = { ts: 0, map: null, promise: null };
let radioRecordNowCache = { ts: 0, map: null, promise: null };
const topRadioSlugCache = new Map(); // slug -> { ts, rawTitle }
const ru101ChannelCache = new Map(); // channelId -> { ts, value }

const STATION_CACHE_TTL_MS = 35 * 1000;
const CATALOG_CACHE_TTL_MS = 40 * 1000;

const ISRC_CODE_REGEX = /\b[A-Z]{2}[A-Z0-9]{3}\d{7}\b/gi;
const ISO_DATE_REGEX =
  /\b\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?\b/g;
const ID3_FRAME_REGEX =
  /\b(?:ID3|TIT2|TPE1|TPE2|TALB|TXXX|TRCK|TYER|TDRC|TCON|TCOP|TSSE|PRIV|APIC|WXXX|COMM|USLT|StreamTitle)\b/g;

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec)))
    .trim();
}

function normalizeStationLookupKey(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(?:romania|moldova|russia|italy|online|live|stream|official|hq|hd)\b/g, ' ')
    .replace(/[^a-z0-9а-яё]+/gi, '')
    .trim();
}

function extractMaxIsoTimestamp(raw) {
  const matches = (raw || '').match(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\b/g);
  if (!matches || matches.length === 0) return '';
  return matches.reduce((max, cur) => (cur > max ? cur : max), '');
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 3000) {
  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(tid);
  }
}

/**
 * Resolves a Russian station's `top-radio.ru/playlist/<slug>` identifier.
 */
export function resolveTopRadioRuSlug(stationName = '', streamUrl = '') {
  const n = String(stationName || '').toLowerCase();
  const u = String(streamUrl || '').toLowerCase();

  // Never match Moldovan or Italian stations on Russian TopRadio
  if (/\.(?:md|ro|it)\b/.test(u) || /moldova|chisinau|unitedradio\.it/i.test(`${n} ${u}`)) {
    return null;
  }

  if (/европа\s*плюс|europa\s*plus/i.test(n) || /europaplus|ep(?:128|256)|\/11(?:_msk)?\/playlist/i.test(u)) {
    return 'evropa-plyus';
  }
  if (/русское\s*радио|russkoe\s*radio|rusradio/i.test(n) || /rusradio/i.test(u)) {
    return 'russkoe';
  }
  if (/дорожное|dorognoe|dorozhnoe/i.test(n) || /dorognoe|\/15(?:_msk)?\/playlist/i.test(u)) {
    return 'dorozhnoe';
  }
  if (/ретро\s*(?:фм|fm)|retro\s*fm/i.test(n) || /retro(?:server|128|fm)|\/12(?:_msk)?\/playlist/i.test(u)) {
    return 'retro-fm';
  }
  if (/радио\s*7|radio\s*7/i.test(n) || /radio7|\/13(?:_msk)?\/playlist/i.test(u)) {
    return '7-na-semi-xolmax';
  }
  if (
    (/\bdfm\b/i.test(n) && !/disc90|дискач|rusdance|russian\s*dance|club|deep|popdance|pioneer|remix/i.test(`${n} ${u}`)) ||
    /\/dfm(?:96|128)?\.(?:aacp|mp3)|\/dfm\/playlist\.m3u8/i.test(u)
  ) {
    return 'dfm';
  }
  if (/хит\s*(?:фм|fm)|hit\s*fm/i.test(n) || /hitfm\.hostingradio\.ru|\/hitfm\//i.test(u)) {
    return 'xit-fm';
  }
  if (/новое\s*радио|novoe\s*radio/i.test(n) || /novoeradio|newradio/i.test(u)) {
    return 'novoe';
  }
  if (/наше\s*радио|nashe\s*radio/i.test(n) || /nashe\d*\.hostingradio|nashe\.streamr/i.test(u)) {
    return 'nashe';
  }
  if (/радио\s*ваня|radio\s*vanya/i.test(n) || /radiovanya/i.test(u)) {
    return 'vanya';
  }
  if (/monte\s*carlo|монте[\s-]*карло/i.test(n) || /montecarlo\.hostingradio\.ru/i.test(u)) {
    return 'monte-karlo';
  }
  if (/авторадио|avtoradio/i.test(n) || /avtoradio/i.test(u)) {
    return 'avtoradio';
  }
  if (/\b(?:energy|nrj)\b|радио\s*энерджи/i.test(n) || /\/99(?:$|\?)/i.test(u)) {
    return 'energy';
  }
  if (/юмор\s*(?:фм|fm)|yumor\s*fm/i.test(n) || /\/102(?:$|\?)/i.test(u)) {
    return 'yumor-fm';
  }
  if (/comedy\s*radio|камеди\s*радио/i.test(n)) {
    return 'comedy';
  }
  if (/relax\s*fm|релакс\s*(?:фм|fm)/i.test(n)) {
    return 'relax-fm';
  }
  if (/romantika|романтика/i.test(n)) {
    return 'romantika';
  }
  if (/like\s*fm|лайк\s*(?:фм|fm)/i.test(n)) {
    return 'like-fm';
  }
  if (/studio\s*21/i.test(n) || /studio21/i.test(u)) {
    return 'studio-21';
  }
  if (/маруся|marusya/i.test(n)) {
    return 'marusya-fm';
  }
  if (/кекс\s*(?:фм|fm)|keks/i.test(n) || /keks/i.test(u)) {
    return 'keks';
  }
  return null;
}

/**
 * Resolves a 101.ru / GPM Radio numeric channel ID from stream URL or station name.
 */
export function resolve101RuChannelId(stationName = '', streamUrl = '') {
  const u = String(streamUrl || '').trim();
  const urlMatch = u.match(/101\.ru[^/]*\/stream\/(?:air|pull)\/[^/]+\/\d+\/(\d+)/i);
  if (urlMatch?.[1]) return urlMatch[1];

  const n = String(stationName || '').toLowerCase();
  if (/авторадио|avtoradio/i.test(n)) return '100';
  if (/\b(?:energy|nrj)\b|радио\s*энерджи/i.test(n)) return '99';
  if (/юмор\s*(?:фм|fm)|yumor\s*fm/i.test(n)) return '102';
  if (/романтика|romantika/i.test(n)) return '101';
  if (/relax\s*fm|релакс\s*(?:фм|fm)/i.test(n)) return '200';
  if (/like\s*fm|лайк\s*(?:фм|fm)/i.test(n)) return '219';
  if (/comedy\s*radio|камеди\s*радио/i.test(n)) return '202';
  if (/детское\s*радио|deti\s*fm/i.test(n)) return '199';
  return null;
}

/**
 * Matches a station against a `myradioonline.{ro,it}/get-radio-list` array.
 */
export function matchMroStationEntry(list, stationName = '', streamUrl = '') {
  if (!Array.isArray(list) || list.length === 0) return null;

  const targetNorm = normalizeStationLookupKey(stationName);
  const urlLower = String(streamUrl || '').toLowerCase();

  // Direct URL-based hints for the top Romanian stations
  const urlSlugHints = [
    [/radiozu|radio-zu/i, 'radio-zu'],
    [/europafm/i, 'europa-fm'],
    [/virginradio/i, 'virgin-radio'],
    [/digifm/i, 'digi-fm'],
    [/profm/i, 'profm'],
    [/kissfm/i, 'kiss-fm'],
    [/magicfm/i, 'magic-fm'],
    [/rockfm/i, 'rock-fm'],
    [/onefm/i, 'one-fm'],
    [/dancefm/i, 'dance-fm'],
    [/chillfm/i, 'chill-fm'],
    [/dancemusic\.ro/i, 'deep-house-radio-dance-music'],
    [/unitedradio\.it\/rmc\.mp3/i, 'radio-monte-carlo'],
  ];

  for (const [rx, slug] of urlSlugHints) {
    if (rx.test(urlLower)) {
      const exactSlug = list.find(
        (item) => String(item?.r_urlname || '').toLowerCase() === slug
      );
      if (exactSlug) return exactSlug;
    }
  }

  if (!targetNorm || targetNorm.length < 3) return null;

  // 1. Exact normalized match on r_name or r_urlname
  for (const item of list) {
    const nameNorm = normalizeStationLookupKey(item?.r_name);
    const slugNorm = normalizeStationLookupKey(item?.r_urlname);
    if (
      (nameNorm && nameNorm === targetNorm) ||
      (slugNorm && slugNorm === targetNorm)
    ) {
      return item;
    }
  }

  // 2. High-confidence prefix/substring match (prefer closest length to avoid "Radio 1" matching "Radio 1 Manele")
  let best = null;
  let bestDiff = Infinity;
  for (const item of list) {
    const nameNorm = normalizeStationLookupKey(item?.r_name);
    if (!nameNorm || nameNorm.length < 4) continue;
    if (targetNorm.includes(nameNorm) || nameNorm.includes(targetNorm)) {
      const diff = Math.abs(nameNorm.length - targetNorm.length);
      if (diff <= 6 && diff < bestDiff) {
        best = item;
        bestDiff = diff;
      }
    }
  }
  return best;
}

async function fetchMroRadioList(domain) {
  const now = Date.now();
  const cached = mroListCache.get(domain);
  if (cached?.list && now - cached.ts < CATALOG_CACHE_TTL_MS) {
    return cached.list;
  }
  if (cached?.promise) {
    return cached.promise;
  }

  const job = (async () => {
    try {
      const res = await fetchWithTimeout(
        `https://${domain}/get-radio-list`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
            'X-Requested-With': 'XMLHttpRequest',
            Referer: `https://${domain}/`,
          },
        },
        3200
      );
      if (!res.ok) return cached?.list || [];
      const data = await res.json();
      const list = Array.isArray(data?.radios?.list) ? data.radios.list : [];
      mroListCache.set(domain, { ts: Date.now(), list, promise: null });
      return list;
    } catch {
      if (cached) cached.promise = null;
      return cached?.list || [];
    }
  })();

  mroListCache.set(domain, { ts: cached?.ts || 0, list: cached?.list || null, promise: job });
  return job;
}

async function fetchRadioRecordCatalog() {
  const now = Date.now();
  if (radioRecordStationsCache.map && now - radioRecordStationsCache.ts < 15 * 60 * 1000) {
    return radioRecordStationsCache.map;
  }
  if (radioRecordStationsCache.promise) {
    return radioRecordStationsCache.promise;
  }

  radioRecordStationsCache.promise = (async () => {
    try {
      const res = await fetchWithTimeout(
        'https://www.radiorecord.ru/api/stations/',
        { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/131' } },
        3200
      );
      if (!res.ok) return radioRecordStationsCache.map;
      const json = await res.json();
      const stations = Array.isArray(json?.result?.stations) ? json.result.stations : [];
      radioRecordStationsCache = { ts: Date.now(), map: stations, promise: null };
      return stations;
    } catch {
      radioRecordStationsCache.promise = null;
      return radioRecordStationsCache.map;
    }
  })();

  return radioRecordStationsCache.promise;
}

async function fetchRadioRecordNowMap() {
  const now = Date.now();
  if (radioRecordNowCache.map && now - radioRecordNowCache.ts < CATALOG_CACHE_TTL_MS) {
    return radioRecordNowCache.map;
  }
  if (radioRecordNowCache.promise) {
    return radioRecordNowCache.promise;
  }

  radioRecordNowCache.promise = (async () => {
    try {
      const res = await fetchWithTimeout(
        'https://www.radiorecord.ru/api/stations/now/',
        { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/131' } },
        3200
      );
      if (!res.ok) return radioRecordNowCache.map;
      const json = await res.json();
      const items = Array.isArray(json?.result) ? json.result : [];
      const byId = new Map();
      for (const it of items) {
        if (it?.id && it?.track) {
          byId.set(Number(it.id), it.track);
        }
      }
      radioRecordNowCache = { ts: Date.now(), map: byId, promise: null };
      return byId;
    } catch {
      radioRecordNowCache.promise = null;
      return radioRecordNowCache.map;
    }
  })();

  return radioRecordNowCache.promise;
}

async function fetchRadioRecordStationTrack(stationName, streamUrl) {
  const combined = `${stationName} ${streamUrl}`.toLowerCase();
  if (
    !/radiorecord|радио\s*рекорд|record\s*(?:russian|mix|chill|deep|club|rock|gold|trance|pirate|90|vip|dance)/i.test(
      combined
    ) ||
    /recordmd|moldova/i.test(combined)
  ) {
    return null;
  }

  const [stations, nowMap] = await Promise.all([
    fetchRadioRecordCatalog(),
    fetchRadioRecordNowMap(),
  ]);
  if (!Array.isArray(stations) || !nowMap || nowMap.size === 0) return null;

  const urlLower = String(streamUrl || '').toLowerCase();
  const nameNorm = normalizeStationLookupKey(stationName);

  let matchedStation = null;
  // 1. Match by stream mount path/prefix
  for (const st of stations) {
    const prefix = String(st?.prefix || '').toLowerCase();
    const s128 = String(st?.stream_128 || '').toLowerCase();
    const s320 = String(st?.stream_320 || '').toLowerCase();
    const sHls = String(st?.stream_hls || '').toLowerCase();
    if (
      (s128 && urlLower.includes(s128.replace(/^https?:\/\//, ''))) ||
      (s320 && urlLower.includes(s320.replace(/^https?:\/\//, ''))) ||
      (sHls && urlLower.includes(sHls.replace(/^https?:\/\//, ''))) ||
      (prefix &&
        (urlLower.includes(`/${prefix}96`) ||
          urlLower.includes(`/${prefix}64`) ||
          urlLower.includes(`/record-${prefix}/`)))
    ) {
      matchedStation = st;
      break;
    }
  }
  // 2. Match by station title
  if (!matchedStation && nameNorm) {
    const strippedTarget = nameNorm.replace(/^(?:radiorecord|радиорекорд|record)/i, '');
    for (const st of stations) {
      const titleNorm = normalizeStationLookupKey(st?.title);
      if (
        titleNorm &&
        (titleNorm === nameNorm ||
          (strippedTarget && titleNorm === strippedTarget) ||
          (strippedTarget.length >= 4 && titleNorm.includes(strippedTarget)))
      ) {
        matchedStation = st;
        break;
      }
    }
  }
  if (!matchedStation && /\/record\/playlist\.m3u8|rr_main/i.test(urlLower)) {
    matchedStation = stations.find((st) => String(st?.prefix || '').toLowerCase() === 'rr_main') || stations[0];
  }
  if (!matchedStation) return null;

  const track = nowMap.get(Number(matchedStation.id));
  if (!track || (!track.song && !track.artist)) return null;
  const artist = String(track.artist || '').trim();
  const title = String(track.song || '').trim();
  if (!title || isGenericStationSlogan(title, stationName)) return null;

  return {
    rawTitle: artist ? `${artist} - ${title}` : title,
    artist,
    title,
    coverUrl: track.image600 || track.image200 || track.image100 || undefined,
  };
}

async function fetch101RuTrack(channelId) {
  if (!channelId) return null;
  const cached = ru101ChannelCache.get(channelId);
  if (cached && Date.now() - cached.ts < STATION_CACHE_TTL_MS) {
    return cached.value;
  }
  try {
    const res = await fetchWithTimeout(
      `https://101.ru/api/channel/getTrackOnAir/${encodeURIComponent(
        channelId
      )}/channel/?dataFormat=json`,
      { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/131' } },
      2800
    );
    if (!res.ok) return null;
    const json = await res.json();
    const short = json?.result?.short;
    if (json?.status !== 1 || !short) {
      ru101ChannelCache.set(channelId, { ts: Date.now(), value: null });
      return null;
    }
    const artist = String(short.titleExecutorFull || short.titleExecutor || '').trim();
    const title = String(short.titleTrack || '').trim();
    const rawTitle = String(short.title || (artist && title ? `${artist} - ${title}` : title)).trim();
    const coverObj = json?.result?.stat?.cover || short?.cover || {};
    const coverUrl =
      coverObj.cover400 ||
      coverObj.coverHTTP ||
      coverObj.cover250 ||
      coverObj.cover150 ||
      undefined;
    const val = rawTitle ? { rawTitle, artist, title, coverUrl } : null;
    ru101ChannelCache.set(channelId, { ts: Date.now(), value: val });
    return val;
  } catch {
    return null;
  }
}

async function fetchTopRadioRuTrack(slug) {
  if (!slug) return null;
  const cached = topRadioSlugCache.get(slug);
  if (cached && Date.now() - cached.ts < STATION_CACHE_TTL_MS) {
    return cached.rawTitle;
  }
  try {
    const res = await fetchWithTimeout(
      `https://top-radio.ru/playlist/${encodeURIComponent(slug)}`,
      { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/131' } },
      2800
    );
    if (!res.ok) return null;
    const html = await res.text();
    const m = html.match(
      /class="artist"[^>]*>([^<]+)<[\s\S]{0,180}?class="song"[^>]*>([^<]+)</i
    );
    const artist = m?.[1] ? decodeHtmlEntities(m[1]) : '';
    const song = m?.[2] ? decodeHtmlEntities(m[2]) : '';
    const rawTitle =
      artist && song ? `${artist} - ${song}` : song || artist || null;
    topRadioSlugCache.set(slug, { ts: Date.now(), rawTitle });
    return rawTitle;
  } catch {
    return null;
  }
}

async function fetchDirectRoFallback(stationName, streamUrl) {
  const combined = `${stationName} ${streamUrl}`.toLowerCase();
  try {
    if (/virgin/i.test(combined) && !/virginradio\.it/i.test(combined)) {
      const r = await fetchWithTimeout(
        'https://virginradio.ro/track_info.json',
        { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/131' } },
        2600
      );
      if (r.ok) {
        const j = await r.json();
        const s0 = j?.songs?.[0];
        if (s0?.track && !/%PACKET\./i.test(s0.track)) {
          return s0.artist ? `${s0.artist} - ${s0.track}` : s0.track;
        }
      }
    }
    if (/digi\s*fm|digifm/i.test(combined)) {
      const r = await fetchWithTimeout(
        'https://www.digi-fm.ro/',
        { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/131' } },
        2800
      );
      if (r.ok) {
        const html = await r.text();
        const m = html.match(/class="stream-track"[^>]*>([^<]+)</i);
        if (m?.[1]) return decodeHtmlEntities(m[1]);
      }
    }
    if (/\bprofm\b|pro\s*fm/i.test(combined)) {
      const r = await fetchWithTimeout(
        'https://www.profm.ro/',
        { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/131' } },
        2800
      );
      if (r.ok) {
        const html = await r.text();
        const m = html.match(
          /WidgetSectionGetScheduleShows[\s\S]{0,160}<\/span>\s*<span[^>]*>([^<]+)</i
        );
        if (m?.[1]) return decodeHtmlEntities(m[1]);
      }
    }
  } catch {
    // ignore fallback errors
  }
  return null;
}

function isLikelyRomanianStation(stationName = '', streamUrl = '', countryCode = '') {
  if (countryCode.toUpperCase() === 'RO') return true;
  return /\.(?:ro)(?:[:/]|$)|kissfm|magicfm|rockfm|radiozu|europafm|digifm|profm|virginradio\.ro|edi\.ro|rcs-rds\.ro|rdsnet\.ro|antenaplay\.ro|onefm\.ro|dancefm|chillfm|romania/i.test(
    `${stationName} ${streamUrl}`
  );
}

function isLikelyItalianStation(stationName = '', streamUrl = '', countryCode = '') {
  if (countryCode.toUpperCase() === 'IT') return true;
  return /unitedradio\.it|radiomontecarlo\.net|\.it(?:[:/]|$)|\brmc\b/i.test(
    `${stationName} ${streamUrl}`
  );
}

function isLikelyRussianStation(stationName = '', streamUrl = '', countryCode = '') {
  if (countryCode.toUpperCase() === 'RU') return true;
  return /hostingradio\.ru|streamr\.ru|emgsound\.ru|101\.ru|radiorecord|cdnvideo\.ru|[а-яё]{3,}/i.test(
    `${stationName} ${streamUrl}`
  );
}

async function resolveProviderMetadata(streamUrl, stationName, countryCode = '') {
  const isRo = isLikelyRomanianStation(stationName, streamUrl, countryCode);
  const isRu = isLikelyRussianStation(stationName, streamUrl, countryCode);
  const isIt = isLikelyItalianStation(stationName, streamUrl, countryCode);

  // 1. Russian providers (Radio Record -> 101.ru -> TopRadio RU)
  if (isRu) {
    const rrTrack = await fetchRadioRecordStationTrack(stationName, streamUrl);
    if (rrTrack) return rrTrack;

    const ch101 = resolve101RuChannelId(stationName, streamUrl);
    if (ch101) {
      const tr101 = await fetch101RuTrack(ch101);
      if (tr101) return tr101;
    }

    const trSlug = resolveTopRadioRuSlug(stationName, streamUrl);
    if (trSlug) {
      const trRaw = await fetchTopRadioRuTrack(trSlug);
      if (trRaw && !isGenericStationSlogan(trRaw, stationName)) {
        return { rawTitle: trRaw };
      }
    }
  }

  // 2. Romanian providers (MyRadioOnline RO single-call catalog -> official site fallbacks)
  if (isRo) {
    const mroList = await fetchMroRadioList('myradioonline.ro');
    const matched = matchMroStationEntry(mroList, stationName, streamUrl);
    const progTitle = decodeHtmlEntities(matched?.actProgram?.title || '').replace(/^[-–—\s]+/, '').trim();
    if (progTitle && !isGenericStationSlogan(progTitle, stationName)) {
      return { rawTitle: progTitle };
    }
    const directRo = await fetchDirectRoFallback(stationName, streamUrl);
    const cleanDirect = decodeHtmlEntities(directRo || '').replace(/^[-–—\s]+/, '').trim();
    if (cleanDirect && !isGenericStationSlogan(cleanDirect, stationName)) {
      return { rawTitle: cleanDirect };
    }
  }

  // 3. Italian provider fallback (MyRadioOnline IT)
  if (isIt) {
    const mroItList = await fetchMroRadioList('myradioonline.it');
    const matched = matchMroStationEntry(mroItList, stationName, streamUrl);
    const progTitle = decodeHtmlEntities(matched?.actProgram?.title || '');
    if (progTitle && !isGenericStationSlogan(progTitle, stationName)) {
      return { rawTitle: progTitle };
    }
  }

  return null;
}

async function probeSingleIcyStreamTitle(streamUrl, cookieHeader = '') {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3000);
  try {
    const { res } = await fetchSafeExternalUrl(streamUrl, {
      headers: {
        'Icy-MetaData': '1',
        'User-Agent': 'VLC/3.0.20 LibVLC/3.0.20',
        Connection: 'close',
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      },
      signal: controller.signal,
    });

    const setCookie = (res.headers.get('set-cookie') || '').split(';')[0].trim();
    const metaintHeader = res.headers.get('icy-metaint');
    if (!metaintHeader || !res.body) {
      controller.abort();
      return { title: null, setCookie };
    }

    const metaint = parseInt(metaintHeader, 10);
    if (!Number.isFinite(metaint) || metaint <= 0 || metaint > 262144) {
      controller.abort();
      return { title: null, setCookie };
    }

    const reader = res.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    const neededBytes = metaint + 4096;

    while (totalBytes < neededBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      totalBytes += value.length;
      if (totalBytes > metaint) {
        const mergedSoFar = new Uint8Array(totalBytes);
        let offset = 0;
        for (const c of chunks) {
          mergedSoFar.set(c, offset);
          offset += c.length;
        }
        const metaLen = mergedSoFar[metaint] * 16;
        if (totalBytes >= metaint + 1 + metaLen) {
          const metaBytes = mergedSoFar.slice(
            metaint + 1,
            metaint + 1 + metaLen
          );
          await reader.cancel().catch(() => {});
          controller.abort();
          if (metaLen === 0) return { title: '', setCookie };

          let metaText = new TextDecoder('utf-8', { fatal: false })
            .decode(metaBytes)
            .replace(/\0+$/g, '');
          if (metaText.includes('\uFFFD')) {
            metaText = new TextDecoder('windows-1251')
              .decode(metaBytes)
              .replace(/\0+$/g, '');
          }

          const match =
            metaText.match(/StreamTitle='(.*?)'\s*;/i) ||
            metaText.match(/StreamTitle='(.*)'/i);
          return { title: match ? match[1].trim() : '', setCookie };
        }
      }
    }
    await reader.cancel().catch(() => {});
    controller.abort();
    return { title: null, setCookie };
  } catch {
    return { title: null, setCookie: '' };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function readIcyStreamTitle(streamUrl, { lite = false } = {}) {
  if (/\.m3u8?(\?|$)/i.test(streamUrl)) {
    return null;
  }

  const isClusteredStream =
    /radiomontecarlo\.net|unitedradio\.it|105\.net|virginradio\.it|r101\.it|subasio\.it/i.test(
      streamUrl
    );

  if (!isClusteredStream) {
    const first = await probeSingleIcyStreamTitle(streamUrl);
    // Russian hostingradio/streamr servers often return empty StreamTitle='' on connect #1 (preroll ad) and live title on connect #2
    if (
      first.title === '' &&
      /hostingradio\.ru|streamr\.ru/i.test(streamUrl)
    ) {
      const second = await probeSingleIcyStreamTitle(streamUrl, first.setCookie);
      if (second.title) return second.title;
    }
    if (!first.title) return first.title;
    const singleIso = extractMaxIsoTimestamp(first.title);
    if (!singleIso) return first.title;
  }

  const probeCount = lite ? 2 : 4;
  const results = (
    await Promise.all(
      Array.from({ length: probeCount }, () => probeSingleIcyStreamTitle(streamUrl))
    )
  )
    .map((r) => r.title)
    .filter((r) => Boolean(r && r.trim()));

  if (results.length === 0) {
    const prev = latestStreamTitleByUrl.get(streamUrl);
    if (prev && Date.now() - prev.updatedAt < 3 * 60 * 1000) {
      return prev.rawTitle;
    }
    return null;
  }

  const withIso = results
    .map((rawTitle) => ({
      rawTitle,
      maxIso: extractMaxIsoTimestamp(rawTitle),
    }))
    .sort((a, b) => b.maxIso.localeCompare(a.maxIso));

  const best = withIso[0];
  const prevBest = latestStreamTitleByUrl.get(streamUrl);

  if (best.maxIso && prevBest?.maxIso && best.maxIso < prevBest.maxIso) {
    if (Date.now() - prevBest.updatedAt < 4 * 60 * 1000) {
      return prevBest.rawTitle;
    }
  }

  if (best.maxIso) {
    latestStreamTitleByUrl.set(streamUrl, {
      rawTitle: best.rawTitle,
      maxIso: best.maxIso,
      updatedAt: Date.now(),
    });
  }

  return best.rawTitle;
}

async function readIcecastStatusTitle(streamUrl) {
  if (/\.m3u8?(\?|$)/i.test(streamUrl)) return null;
  try {
    const parsed = new URL(streamUrl);
    const mountPath = parsed.pathname.toLowerCase();
    if (!mountPath || mountPath === '/') return null;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);
    const statusUrl = `${parsed.origin}/status-json.xsl`;
    const { res } = await fetchSafeExternalUrl(statusUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (!res.ok) return null;

    const data = await res.json();
    const rawSources = data?.icestats?.source;
    if (!rawSources) return null;
    const sources = Array.isArray(rawSources) ? rawSources : [rawSources];
    const matched =
      sources.find((s) =>
        (s?.listenurl || '').toLowerCase().includes(mountPath)
      ) || (sources.length === 1 ? sources[0] : null);

    const title = (
      matched?.yp_currently_playing ||
      matched?.title ||
      ''
    ).trim();
    return title || null;
  } catch {
    return null;
  }
}

function isStationOrJingleFieldServer(val, stationName = '') {
  const s = (val || '').trim().toLowerCase();
  if (!s) return true;
  if (
    /^(?:rmc|rmc hits|rmc 80|rmc 90|radio monte carlo.*|virgin radio.*|radio 105.*|r101.*|autopromo.*|promo.*|spot.*|jingle.*|liner.*|sigla.*|notiziario.*|meteo.*|oroscopo.*|traffico.*|commercial.*|publicitate.*|reclama.*|stiri|știri|news|новости|реклама)$/i.test(
      s
    )
  ) {
    return true;
  }
  const normStation = (stationName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const normVal = s.replace(/[^a-z0-9]/g, '');
  if (normStation && normVal && normVal === normStation) {
    return true;
  }
  return false;
}

function normalizeForMatch(s) {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, '')
    .replace(/\b(?:feat|ft|with|vs)\.?\b.*$/i, '')
    .replace(/[^a-z0-9а-яё]/gi, '');
}

function doesCatalogItemMatch(candidateArtist, candidateTitle, targetArtist, targetTitle) {
  const cTitle = normalizeForMatch(candidateTitle);
  const tTitle = normalizeForMatch(targetTitle);
  if (!cTitle || !tTitle) return false;

  const titleMatches =
    cTitle === tTitle ||
    (tTitle.length >= 10 && cTitle.includes(tTitle)) ||
    (cTitle.length >= 10 && tTitle.includes(cTitle));
  if (!titleMatches) return false;

  if (targetArtist) {
    const cArtist = normalizeForMatch(candidateArtist);
    const tPrimary = normalizeForMatch(
      targetArtist.split(/[,&/;]|feat\.?|ft\.?|vs\.?|with/i)[0] || ''
    );
    if (
      tPrimary &&
      cArtist &&
      !cArtist.includes(tPrimary) &&
      !tPrimary.includes(cArtist)
    ) {
      return false;
    }
  }
  return true;
}

function parseRawStreamMetadataServer(rawInput, stationName = '') {
  let raw = (rawInput || '')
    .replace(/\0+/g, ' ')
    .replace(ID3_FRAME_REGEX, ' ')
    .replace(/StreamUrl='[^']*';?/gi, ' ')
    .replace(/StreamTitle='(.*?)'\s*;?/gi, '$1')
    .trim();

  if (!raw || raw.length < 2) return null;
  if (/com\.apple\.streaming\.transportStreamTimestamp/i.test(raw)) return null;

  // 1. JSON payload
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw);
      const t = String(parsed.title || parsed.song || parsed.track || '').trim();
      const a = String(parsed.artist || parsed.performer || '')
        .replace(/\s*;\s*/g, ', ')
        .trim();
      if (t && !isStationOrJingleFieldServer(t, stationName)) {
        return { artist: a, title: t };
      }
    } catch {
      // fall through
    }
  }

  // 2. Adswizz / Triton key="value" metadata
  if (/\b(?:title|artist|text)\s*=\s*["']/i.test(raw)) {
    const titleMatch =
      raw.match(/\btitle\s*=\s*["']([^"']+)["']/i) ||
      raw.match(/\btext\s*=\s*["']([^"']+)["']/i);
    const artistMatch = raw.match(/\bartist\s*=\s*["']([^"']+)["']/i);
    if (titleMatch || artistMatch) {
      const extractedTitle = (titleMatch?.[1] || '').trim();
      const extractedArtist = (artistMatch?.[1] || '')
        .replace(/\s*;\s*/g, ', ')
        .trim();
      if (
        extractedTitle &&
        !isStationOrJingleFieldServer(extractedTitle, stationName)
      ) {
        return { artist: extractedArtist, title: extractedTitle };
      }
    }
  }

  // 3. Mediaset / RMC / Virgin Radio / Radio 105 tilde-delimited format
  if (raw.includes('~')) {
    const tildeParts = raw.split('~').map((part) =>
      part
        .replace(ISO_DATE_REGEX, '')
        .replace(ISRC_CODE_REGEX, '')
        .trim()
    );

    const isTechnicalToken = (val) => {
      if (!val) return true;
      if (/^\d+(?:\.\d+)?$/.test(val)) return true;
      if (/^\d{4}-\d{2}/.test(val)) return true;
      if (/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/i.test(val)) return true;
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(val)) return true;
      if (/^(?:MUS|HIT|JNG|COM|ADV|SPOT|LIN|SIG|IDS|NWS)$/i.test(val)) return true;
      return false;
    };

    const rawFirstField = !isTechnicalToken(tildeParts[0] || '') ? tildeParts[0] : '';
    const rawSecondField = !isTechnicalToken(tildeParts[1] || '') ? tildeParts[1] : '';
    const rawAlbumField =
      tildeParts[2] &&
      !isTechnicalToken(tildeParts[2]) &&
      !isStationOrJingleFieldServer(tildeParts[2], stationName) &&
      tildeParts[2].length > 1
        ? tildeParts[2]
        : undefined;

    const cleanFirst = isStationOrJingleFieldServer(rawFirstField, stationName)
      ? ''
      : rawFirstField.replace(/\s*;\s*/g, ', ');
    const cleanSecond = isStationOrJingleFieldServer(rawSecondField, stationName)
      ? ''
      : rawSecondField.replace(/\s*;\s*/g, ', ');

    if (cleanFirst && cleanSecond) {
      // Radio Monte Carlo main (RMC.mp3) sends ARTIST~TITLE~ALBUM (often ALL CAPS),
      // while RMC web radios (rmcweb001) send Title~Artist~~Year...
      const isRmcMainArtistFirst =
        Boolean(rawAlbumField) &&
        !/hits/i.test(stationName) &&
        cleanFirst === cleanFirst.toUpperCase() &&
        cleanSecond === cleanSecond.toUpperCase();
      return {
        artist: isRmcMainArtistFirst ? cleanFirst : cleanSecond,
        title: isRmcMainArtistFirst ? cleanSecond : cleanFirst,
        album: rawAlbumField,
        allowSwapOnCatalogMatch: true,
      };
    }

    if (cleanFirst) {
      return { artist: '', title: cleanFirst, album: rawAlbumField };
    }
    return null;
  }

  // 4. Standard string cleanup
  let cleaned = raw
    .replace(ISO_DATE_REGEX, ' ')
    .replace(ISRC_CODE_REGEX, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(
      /\(\s*(?:live|bonus|remix|radio edit|edit|extended|version|ost|from|official|video|audio|hd|hq|master cd final|\d{4})[^)]*\)/gi,
      ' '
    )
    .replace(/^[-–—\s]+/, '')
    .replace(/\s+[-|]\s+\d{1,2}:\d{2}\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    !cleaned ||
    cleaned.length < 2 ||
    isStationOrJingleFieldServer(cleaned, stationName)
  ) {
    return null;
  }

  if (!/\s+[-–—]\s+/.test(cleaned)) {
    if (/\s+\|\s+/.test(cleaned)) {
      cleaned = cleaned.replace(/\s+\|\s+/g, ' - ');
    } else if (/\s+\/\s+/.test(cleaned)) {
      cleaned = cleaned.replace(/\s+\/\s+/g, ' - ');
    }
  }

  const rawParts = cleaned.split(/\s+[-–—]\s+/);
  if (
    rawParts.length >= 3 &&
    /fm|radio|rmc|virgin|zu|kiss|magic|rock|pro|digi|europa|dfm|retro|hit/i.test(
      rawParts[0]
    )
  ) {
    cleaned = rawParts.slice(1).join(' - ');
  }

  const parts = cleaned
    .split(/\s+[-–—]\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    const artist = parts[0].replace(/\s*;\s*/g, ', ');
    const title = parts.slice(1).join(' - ');
    if (
      isStationOrJingleFieldServer(title, stationName) &&
      isStationOrJingleFieldServer(artist, stationName)
    ) {
      return null;
    }
    if (isStationOrJingleFieldServer(title, stationName)) {
      return null;
    }
    return { artist, title };
  }

  return { artist: '', title: cleaned };
}

function isGenericStationSlogan(raw, stationName) {
  const s = (raw || '').trim().toLowerCase();
  if (!s || s.length < 3) return true;
  if (
    /^(unknown|stream|offline|live|on air|reclama|publicitate|commercial|jingle|spot|stiri|știri|news|реклама|новости)$/i.test(
      s
    )
  ) {
    return true;
  }
  if (
    /\b(publicitate|reclama|commercial break|рекламная пауза|реклама)\b/i.test(s) ||
    /^[-–—\s]*sample\b/i.test(s)
  ) {
    return true;
  }
  if (
    /always the best music|radiovanya\.ru|actualitati\s*-\s*\d{4}|\.ru$|\.ro$|\.com$/i.test(
      s
    )
  ) {
    return true;
  }
  const cleanStation = (stationName || '')
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]/gi, '');
  const cleanRaw = s.replace(/[^a-z0-9а-яё]/gi, '');
  if (cleanStation && cleanRaw === cleanStation) return true;
  return false;
}

async function resolveRichTrackMetadata(
  rawStreamTitle,
  stationName = '',
  options = {}
) {
  const { lite = false, prefilledCoverUrl = '', prefilledArtist = '', prefilledTitle = '' } = options;

  let parsedFields = null;
  if (prefilledTitle) {
    parsedFields = {
      artist: prefilledArtist || '',
      title: prefilledTitle,
    };
  } else {
    parsedFields = parseRawStreamMetadataServer(rawStreamTitle, stationName);
  }

  if (!parsedFields || (!parsedFields.title && !parsedFields.artist)) {
    return null;
  }

  if (
    isGenericStationSlogan(parsedFields.title, stationName) &&
    (!parsedFields.artist || isGenericStationSlogan(parsedFields.artist, stationName))
  ) {
    return null;
  }

  const cacheKey = `v4:::${parsedFields.artist}:::${parsedFields.title}`.toLowerCase();
  const cached = trackRichMetaCache.get(cacheKey);
  if (cached && Date.now() - cached.updatedAt < 30 * 60 * 1000) {
    return {
      ...cached,
      rawTitle: rawStreamTitle,
    };
  }

  const hasAuthoritativeArtistAndTitle = Boolean(
    parsedFields.artist && parsedFields.title
  );
  let artist = parsedFields.artist;
  let title = parsedFields.title;
  let album = parsedFields.album || '';
  let coverUrl = prefilledCoverUrl || '';
  let artistAvatarUrl = '';

  const primaryArtist = artist
    ? artist.split(/[,&/;]|feat\.?|ft\.?|vs\.?|with/i)[0].trim()
    : '';
  const cleanSongTitle = title
    .replace(/\([^)]*\)|\[[^\]]*\]/g, '')
    .replace(/feat\.?.*$/i, '')
    .trim();

  const queries = Array.from(
    new Set(
      [
        primaryArtist && cleanSongTitle
          ? `artist:"${primaryArtist}" track:"${cleanSongTitle}"`
          : '',
        artist && title ? `${artist} ${title}` : '',
        primaryArtist && cleanSongTitle
          ? `${primaryArtist} ${cleanSongTitle}`
          : '',
        !artist && cleanSongTitle ? cleanSongTitle : '',
      ].filter(Boolean)
    )
  );

  // 1. Deezer Search API (fast 1-query pass in lite batch mode, full pass on active station)
  const deezerQueries = lite ? queries.slice(0, 2) : queries;
  const deezerTimeoutMs = lite ? 1800 : 3000;
  for (const q of deezerQueries) {
    if (coverUrl) break;
    try {
      const r = await fetchWithTimeout(
        `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=5`,
        {},
        deezerTimeoutMs
      );
      if (r.ok) {
        const j = await r.json();
        const items = j?.data || [];
        let matchedItem = items.find((cand) =>
          doesCatalogItemMatch(
            cand.artist?.name || '',
            cand.title || '',
            primaryArtist || artist,
            cleanSongTitle || title
          )
        );
        // Handle RMC swapped Artist~Title vs Title~Artist automatically
        if (!matchedItem && parsedFields.allowSwapOnCatalogMatch && artist && title) {
          matchedItem = items.find((cand) =>
            doesCatalogItemMatch(
              cand.artist?.name || '',
              cand.title || '',
              cleanSongTitle || title,
              primaryArtist || artist
            )
          );
          if (matchedItem) {
            const tmp = artist;
            artist = title;
            title = tmp;
          }
        }
        if (matchedItem) {
          if (!hasAuthoritativeArtistAndTitle) {
            artist = matchedItem.artist?.name || artist;
            title = matchedItem.title || title;
          }
          album = album || matchedItem.album?.title || '';
          coverUrl =
            matchedItem.album?.cover_xl ||
            matchedItem.album?.cover_big ||
            matchedItem.album?.cover_medium ||
            '';
          artistAvatarUrl =
            matchedItem.artist?.picture_xl ||
            matchedItem.artist?.picture_big ||
            matchedItem.artist?.picture_medium ||
            '';
          break;
        }
      }
    } catch {
      // ignore
    }
  }

  // 2. Fallback to iTunes Search API (full mode only so batch stays < 2.5s)
  if (!lite && !coverUrl) {
    const itunesQuery =
      (primaryArtist && cleanSongTitle
        ? `${primaryArtist} ${cleanSongTitle}`
        : '') ||
      (artist && title ? `${artist} ${title}` : '') ||
      cleanSongTitle;

    if (itunesQuery) {
      const countries = /[а-яА-ЯёЁ]/.test(itunesQuery)
        ? ['RU', 'US']
        : ['US', 'RO'];

      for (const countryParam of countries) {
        if (coverUrl) break;
        try {
          const r = await fetchWithTimeout(
            `https://itunes.apple.com/search?term=${encodeURIComponent(
              itunesQuery
            )}&country=${countryParam}&entity=song&limit=5`,
            {},
            2800
          );
          if (r.ok) {
            const j = await r.json();
            const matchedItem = (j?.results || []).find((cand) =>
              doesCatalogItemMatch(
                cand.artistName || '',
                cand.trackName || '',
                primaryArtist || artist,
                cleanSongTitle || title
              )
            );
            if (matchedItem) {
              if (!hasAuthoritativeArtistAndTitle) {
                artist = matchedItem.artistName || artist;
                title = matchedItem.trackName || title;
              }
              album = album || matchedItem.collectionName || '';
              if (matchedItem.artworkUrl100) {
                coverUrl = matchedItem.artworkUrl100.replace(
                  /\d+x\d+bb/,
                  '600x600bb'
                );
              }
            }
          }
        } catch {
          // ignore
        }
      }
    }
  }

  // 3. Look up Artist Avatar on Deezer if still missing (full mode only)
  if (!lite && !artistAvatarUrl && (primaryArtist || artist)) {
    try {
      const r = await fetchWithTimeout(
        `https://api.deezer.com/search/artist?q=${encodeURIComponent(
          primaryArtist || artist
        )}&limit=3`,
        {},
        2200
      );
      if (r.ok) {
        const j = await r.json();
        const targetNorm = normalizeForMatch(primaryArtist || artist);
        const art =
          (j?.data || []).find((a) => {
            const cNorm = normalizeForMatch(a.name || '');
            return (
              cNorm &&
              targetNorm &&
              (cNorm.includes(targetNorm) || targetNorm.includes(cNorm))
            );
          }) || j?.data?.[0];
        if (art) {
          artistAvatarUrl =
            art.picture_xl || art.picture_big || art.picture_medium || '';
        }
      }
    } catch {
      // ignore
    }
  }

  const finalCoverUrl = coverUrl || artistAvatarUrl || undefined;
  const finalArtistAvatarUrl = artistAvatarUrl || coverUrl || undefined;

  const result = {
    rawTitle: rawStreamTitle,
    artist: artist || '',
    title: title || rawStreamTitle,
    album: album || undefined,
    coverUrl: finalCoverUrl,
    artistAvatarUrl: finalArtistAvatarUrl,
    updatedAt: Date.now(),
  };

  if (trackRichMetaCache.size > 500) {
    const oldestKey = trackRichMetaCache.keys().next().value;
    if (oldestKey) trackRichMetaCache.delete(oldestKey);
  }
  trackRichMetaCache.set(cacheKey, result);
  return result;
}

function prefersProviderFirst(streamUrl = '', stationName = '') {
  const u = streamUrl.toLowerCase();
  if (/\.m3u8?(\?|$)/i.test(u)) return true;
  if (
    /astreaming\.edi\.ro|rcs-rds\.ro|rdsnet\.ro|antenaplay\.ro|emgsound\.ru|101\.ru|radiorecord\.hostingradio\.ru|ep\d+\.hostingradio\.ru|ep\d+server\.streamr\.ru|dorognoe\.hostingradio\.ru|retroserver\.streamr\.ru|radio7server\.streamr\.ru/i.test(
      u
    )
  ) {
    return true;
  }
  return /radio\s*zu|europa\s*fm|digi\s*fm|\bprofm\b|virgin\s*radio\s*romania|европа\s*плюс|europa\s*plus|дорожное|ретро\s*(?:фм|fm)|радио\s*7/i.test(
    stationName
  );
}

async function resolveStationTrack(
  { streamUrl = '', stationName = '', countryCode = '', rawTitle = '', reqHost = '' },
  { lite = false } = {}
) {
  // Block SSRF targets before doing any network work
  if (streamUrl && /^https?:\/\//i.test(streamUrl)) {
    try {
      if (isDisallowedTargetUrl(new URL(streamUrl), reqHost)) {
        return null;
      }
    } catch {
      return null;
    }
  }

  if (rawTitle) {
    if (isGenericStationSlogan(rawTitle, stationName)) return null;
    return resolveRichTrackMetadata(rawTitle, stationName, { lite });
  }

  const stationCacheKey = `${streamUrl.toLowerCase()}|||${stationName.toLowerCase()}|||${lite ? '1' : '0'}`;
  const cached = stationResultCache.get(stationCacheKey);
  if (cached && Date.now() - cached.ts < STATION_CACHE_TTL_MS) {
    return cached.track;
  }

  let resolvedRaw = '';
  let prefilledCoverUrl = '';
  let prefilledArtist = '';
  let prefilledTitle = '';

  const providerFirst = prefersProviderFirst(streamUrl, stationName);

  if (providerFirst) {
    const prov = await resolveProviderMetadata(streamUrl, stationName, countryCode);
    if (prov?.rawTitle) {
      resolvedRaw = prov.rawTitle;
      prefilledCoverUrl = prov.coverUrl || '';
      prefilledArtist = prov.artist || '';
      prefilledTitle = prov.title || '';
    }
  }

  if (!resolvedRaw && streamUrl && /^https?:\/\//i.test(streamUrl)) {
    const icyTitle = await readIcyStreamTitle(streamUrl, { lite });
    if (icyTitle && !isGenericStationSlogan(icyTitle, stationName)) {
      resolvedRaw = icyTitle;
    } else {
      const icecastTitle = await readIcecastStatusTitle(streamUrl);
      if (icecastTitle && !isGenericStationSlogan(icecastTitle, stationName)) {
        resolvedRaw = icecastTitle;
      }
    }
  }

  if (!resolvedRaw && !providerFirst) {
    const prov = await resolveProviderMetadata(streamUrl, stationName, countryCode);
    if (prov?.rawTitle) {
      resolvedRaw = prov.rawTitle;
      prefilledCoverUrl = prov.coverUrl || '';
      prefilledArtist = prov.artist || '';
      prefilledTitle = prov.title || '';
    }
  }

  let track = null;
  if (resolvedRaw && !isGenericStationSlogan(resolvedRaw, stationName)) {
    track = await resolveRichTrackMetadata(resolvedRaw, stationName, {
      lite,
      prefilledCoverUrl,
      prefilledArtist,
      prefilledTitle,
    });
  }

  if (stationResultCache.size > 400) {
    const oldest = stationResultCache.keys().next().value;
    if (oldest) stationResultCache.delete(oldest);
  }
  stationResultCache.set(stationCacheKey, { ts: Date.now(), track });
  return track;
}

const JSON_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-cache',
};

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': '*',
      },
    });
  }

  try {
    const reqUrl = new URL(req.url);
    const reqHost = req.headers.get('host') || reqUrl.hostname || '';

    // Batch mode: POST /api/radio-meta { stations: [{ id, url, name, countrycode }], lite?: boolean }
    if (req.method === 'POST') {
      let body = null;
      try {
        body = await req.json();
      } catch {
        return new Response(JSON.stringify({ tracks: {} }), {
          status: 200,
          headers: JSON_HEADERS,
        });
      }

      const rawStations = Array.isArray(body?.stations) ? body.stations.slice(0, 24) : [];
      const lite = body?.lite !== false;
      if (rawStations.length === 0) {
        return new Response(JSON.stringify({ tracks: {} }), {
          status: 200,
          headers: JSON_HEADERS,
        });
      }

      // Pre-warm shared regional catalogs ONCE before fanning out
      const prewarmJobs = [];
      if (
        rawStations.some((s) =>
          isLikelyRomanianStation(s?.name || '', s?.url || '', s?.countrycode || '')
        )
      ) {
        prewarmJobs.push(fetchMroRadioList('myradioonline.ro'));
      }
      if (
        rawStations.some((s) =>
          isLikelyItalianStation(s?.name || '', s?.url || '', s?.countrycode || '')
        )
      ) {
        prewarmJobs.push(fetchMroRadioList('myradioonline.it'));
      }
      if (
        rawStations.some((s) =>
          /radiorecord|радио\s*рекорд/i.test(`${s?.name || ''} ${s?.url || ''}`)
        )
      ) {
        prewarmJobs.push(fetchRadioRecordCatalog(), fetchRadioRecordNowMap());
      }
      if (prewarmJobs.length > 0) {
        await Promise.allSettled(prewarmJobs);
      }

      const tracks = {};
      const concurrency = 8;
      const deadline = Date.now() + 6500;
      let cursor = 0;

      const worker = async () => {
        while (cursor < rawStations.length && Date.now() < deadline) {
          const item = rawStations[cursor++];
          const id = String(item?.id || '').trim();
          const streamUrl = String(item?.url || '').trim();
          const stationName = String(item?.name || '').trim();
          const countryCode = String(item?.countrycode || '').trim();
          if (!id || (!streamUrl && !stationName)) continue;
          try {
            const track = await resolveStationTrack(
              { streamUrl, stationName, countryCode, reqHost },
              { lite }
            );
            if (track?.title) {
              tracks[id] = track;
            }
          } catch {
            // ignore individual station failure
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(concurrency, rawStations.length) }, () => worker())
      );

      return new Response(JSON.stringify({ tracks }), {
        status: 200,
        headers: JSON_HEADERS,
      });
    }

    // Single station GET mode: /api/radio-meta?url=...&name=...&country=...&rawTitle=...
    const streamUrl = (reqUrl.searchParams.get('url') || '').trim();
    const stationName = (reqUrl.searchParams.get('name') || '').trim();
    const countryCode = (reqUrl.searchParams.get('country') || '').trim();
    const rawTitle = (reqUrl.searchParams.get('rawTitle') || '').trim();

    const track = await resolveStationTrack(
      { streamUrl, stationName, countryCode, rawTitle, reqHost },
      { lite: false }
    );

    return new Response(JSON.stringify({ track }), {
      status: 200,
      headers: JSON_HEADERS,
    });
  } catch {
    return new Response(JSON.stringify({ track: null }), {
      status: 200,
      headers: JSON_HEADERS,
    });
  }
};
