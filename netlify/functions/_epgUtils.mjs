import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

const epgFeedCache = new Map();
const inflightFeedFetches = new Map();
const EPG_CACHE_TTL_MS = 30 * 60 * 1000;
const EPG_STALE_MAX_MS = 4 * 60 * 60 * 1000;

export function normalizeEpgKey(raw, stripGenericWords = false) {
  let s = (raw || '')
    .toLowerCase()
    .split('/')[0]
    .replace(/\.(ro|ru|md|uk|gb|us|de|fr|it|es|ua|by|kz)(@\w+)?$/i, '')
    .replace(
      /\(\s*(1080[pi]?|720[pi]?|576[pi]?|480[pi]?|4k|uhd|hd|sd|russia|romania|moldova|\d+)\s*\)/gi,
      ' '
    )
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b(hd|fhd|uhd|4k|sd|live|orig|50fps|romania|russia)\b/gi, ' ');

  if (stripGenericWords) {
    s = s.replace(/\b(tv|тв|канал|channel|телеканал)\b/gi, ' ');
  }

  return s.replace(/[^a-z0-9а-яё+]+/gi, '').trim();
}

function parseXmltvTimestamp(raw) {
  const m = raw
    .trim()
    .match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\s*([+-]\d{4})?/);
  if (!m) return 0;
  const tz = m[7] ? `${m[7].slice(0, 3)}:${m[7].slice(3)}` : 'Z';
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${tz}`;
  return Date.parse(iso) || 0;
}

function decodeXmlEntities(str) {
  if (!str || !str.includes('&')) return str;
  return str
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function extractAttr(tagHeader, attrName) {
  const needle = `${attrName}="`;
  const idx = tagHeader.indexOf(needle);
  if (idx < 0) return '';
  const start = idx + needle.length;
  const end = tagHeader.indexOf('"', start);
  return end > start ? tagHeader.slice(start, end) : '';
}

function extractFirstTagText(body, tagName) {
  const openIdx = body.indexOf(`<${tagName}`);
  if (openIdx < 0) return '';
  const gtIdx = body.indexOf('>', openIdx + tagName.length + 1);
  if (gtIdx < 0) return '';
  const closeIdx = body.indexOf(`</${tagName}>`, gtIdx + 1);
  if (closeIdx < 0) return '';
  return body.slice(gtIdx + 1, closeIdx);
}

/**
 * Streams & parses an XMLTV feed (gzipped or plain) with bounded low memory (<25 MB peak even on 145MB+ XML).
 * Tracks all candidate channel IDs per normalized display-name key and picks the candidate that actually
 * has live programmes (never letting an empty timeshift/expired channel hijack a real channel).
 */
export async function parseXmltvStreamChunks(chunkIterable, options = {}) {
  const isGzip = Boolean(options.isGzip);
  const includeArchive = Boolean(options.includeArchive);
  const now = typeof options.now === 'number' && options.now > 0 ? options.now : Date.now();
  const minArchiveStop = now - 7 * 24 * 60 * 60 * 1000;
  const minLiveStop = now - 5 * 60 * 1000;
  const minKeepStop = includeArchive ? minArchiveStop : minLiveStop;
  const maxStart = now + 12 * 60 * 60 * 1000;

  const channels = {};
  const archiveChannels = includeArchive ? {} : null;
  const keyCandidates = new Map();

  const registerKey = (k, id) => {
    if (!k || !id) return;
    let list = keyCandidates.get(k);
    if (!list) {
      list = [];
      keyCandidates.set(k, list);
    }
    if (!list.includes(id)) list.push(id);
  };

  const processChannelBlock = (block) => {
    const gtIdx = block.indexOf('>');
    if (gtIdx < 0) return;
    const header = block.slice(0, gtIdx);
    const id = extractAttr(header, 'id').trim();
    if (!id) return;
    const body = block.slice(gtIdx + 1);
    const iconMatch = body.match(/<icon\s+[^>]*src="([^"]+)"/i);
    const icon = iconMatch?.[1]?.trim() || '';

    if (!channels[id]) {
      channels[id] = { icon, programmes: [] };
    } else if (icon && !channels[id].icon) {
      channels[id].icon = icon;
    }

    let firstDisplayName = (archiveChannels && archiveChannels[id]?.displayName) || id;
    registerKey(normalizeEpgKey(id, false), id);
    registerKey(normalizeEpgKey(id, true), id);

    let dnPos = 0;
    while (true) {
      const openIdx = body.indexOf('<display-name', dnPos);
      if (openIdx < 0) break;
      const dnGt = body.indexOf('>', openIdx + 13);
      if (dnGt < 0) break;
      const closeIdx = body.indexOf('</display-name>', dnGt + 1);
      if (closeIdx < 0) break;
      dnPos = closeIdx + 15;
      const name = decodeXmlEntities(body.slice(dnGt + 1, closeIdx).trim());
      if (!name) continue;
      if (firstDisplayName === id) firstDisplayName = name;
      registerKey(normalizeEpgKey(name, false), id);
      registerKey(normalizeEpgKey(name, true), id);
    }

    if (archiveChannels) {
      if (!archiveChannels[id]) {
        archiveChannels[id] = {
          icon,
          displayName: firstDisplayName,
          programmes: [],
        };
      } else {
        if (icon && !archiveChannels[id].icon) archiveChannels[id].icon = icon;
        if (archiveChannels[id].displayName === id && firstDisplayName !== id) {
          archiveChannels[id].displayName = firstDisplayName;
        }
      }
    }
  };

  const processProgrammeBlock = (block) => {
    const gtIdx = block.indexOf('>');
    if (gtIdx < 0) return;
    const header = block.slice(0, gtIdx);
    const chId = extractAttr(header, 'channel');
    if (!chId) return;
    const chEntry = channels[chId];
    if (!chEntry) return;
    const archEntry = archiveChannels ? archiveChannels[chId] : null;

    const wantsArchive = Boolean(archEntry && archEntry.programmes.length < 240);
    const wantsLiveSlot = chEntry.programmes.length < 6;
    if (!wantsArchive && !wantsLiveSlot) return;

    const startStr = extractAttr(header, 'start');
    const stopStr = extractAttr(header, 'stop');
    if (!startStr || !stopStr) return;

    const s = parseXmltvTimestamp(startStr);
    const e = parseXmltvTimestamp(stopStr);
    if (!s || !e || e < minKeepStop || s > maxStart) return;

    const wantsLive = e >= minLiveStop && wantsLiveSlot;
    if (!wantsArchive && !wantsLive) return;

    const body = block.slice(gtIdx + 1);
    const titleRaw = extractFirstTagText(body, 'title').trim();
    if (!titleRaw) return;

    const descRaw = extractFirstTagText(body, 'desc').trim();
    const catRaw = extractFirstTagText(body, 'category').trim();

    const item = {
      t: decodeXmlEntities(titleRaw),
      d: descRaw ? decodeXmlEntities(descRaw).slice(0, 260) : undefined,
      c: catRaw ? decodeXmlEntities(catRaw) : undefined,
      s,
      e,
    };

    if (wantsArchive && archEntry) {
      archEntry.programmes.push(item);
    }
    if (wantsLive) {
      chEntry.programmes.push(item);
    }
  };

  const sourceStream = Readable.from(chunkIterable);
  const textStream = isGzip ? sourceStream.pipe(zlib.createGunzip()) : sourceStream;
  const decoder = new StringDecoder('utf8');
  let buffer = '';

  const drainBuffer = () => {
    let cursor = 0;
    while (cursor < buffer.length) {
      const nextCh = buffer.indexOf('<channel ', cursor);
      const nextPr = buffer.indexOf('<programme ', cursor);

      if (nextCh < 0 && nextPr < 0) {
        // Keep last 16 chars in case a start tag is split across chunk boundary
        buffer = buffer.length > 16 ? buffer.slice(buffer.length - 16) : buffer;
        return;
      }

      const isChannel = nextCh >= 0 && (nextPr < 0 || nextCh < nextPr);
      const tagStart = isChannel ? nextCh : nextPr;
      const closeTag = isChannel ? '</channel>' : '</programme>';
      const closeIdx = buffer.indexOf(closeTag, tagStart);
      if (closeIdx < 0) {
        // Incomplete element — wait for next chunk
        buffer = buffer.slice(tagStart);
        return;
      }

      const block = buffer.slice(tagStart, closeIdx);
      if (isChannel) {
        processChannelBlock(block);
      } else {
        processProgrammeBlock(block);
      }
      cursor = closeIdx + closeTag.length;
    }
    buffer = '';
  };

  for await (const chunk of textStream) {
    buffer += typeof chunk === 'string' ? chunk : decoder.write(chunk);
    if (buffer.length >= 64 * 1024) {
      drainBuffer();
    }
  }
  buffer += decoder.end();
  drainBuffer();

  // Build optimal keyMap: ALWAYS prefer candidate channel ID that has live programmes (>0)
  const keyMap = {};
  for (const [k, ids] of keyCandidates.entries()) {
    let bestId = ids[0];
    let bestLive = channels[bestId]?.programmes?.length || 0;
    let bestArch = archiveChannels ? archiveChannels[bestId]?.programmes?.length || 0 : 0;
    for (let i = 1; i < ids.length; i++) {
      const cid = ids[i];
      const liveLen = channels[cid]?.programmes?.length || 0;
      const archLen = archiveChannels ? archiveChannels[cid]?.programmes?.length || 0 : 0;
      if (
        (bestLive === 0 && liveLen > 0) ||
        (liveLen > bestLive && bestLive < 2) ||
        (bestLive === 0 && liveLen === 0 && archLen > bestArch)
      ) {
        bestId = cid;
        bestLive = liveLen;
        bestArch = archLen;
      }
    }
    keyMap[k] = bestId;
  }

  return {
    timestamp: now,
    channels,
    archiveChannels: archiveChannels || {},
    keyMap,
  };
}

/**
 * Merges multiple parsed EPG feeds without ever letting an expired/empty feed
 * overwrite a populated channel or lock a keyMap alias to a 0-programme channel.
 */
export function mergeEpgFeedResults(feedResults) {
  const mergedChannels = {};
  const mergedKeyMap = {};

  for (const feed of feedResults) {
    if (!feed || typeof feed !== 'object') continue;
    const chs = feed.channels || {};
    for (const [cid, entry] of Object.entries(chs)) {
      if (!entry) continue;
      const existing = mergedChannels[cid];
      const existingLen = existing?.programmes?.length || 0;
      const incomingLen = entry.programmes?.length || 0;
      if (!existing || incomingLen > existingLen) {
        mergedChannels[cid] = {
          icon: entry.icon || existing?.icon || '',
          programmes: incomingLen > 0 ? entry.programmes : existing?.programmes || [],
        };
      } else if (entry.icon && !existing.icon) {
        mergedChannels[cid] = { ...existing, icon: entry.icon };
      }
    }

    const km = feed.keyMap || {};
    for (const [k, cid] of Object.entries(km)) {
      if (!cid) continue;
      const prevId = mergedKeyMap[k];
      if (!prevId) {
        mergedKeyMap[k] = cid;
        continue;
      }
      const prevLen = mergedChannels[prevId]?.programmes?.length || 0;
      const candLen = mergedChannels[cid]?.programmes?.length || 0;
      if (prevLen === 0 && candLen > 0) {
        mergedKeyMap[k] = cid;
      }
    }
  }

  return { channels: mergedChannels, keyMap: mergedKeyMap };
}

export async function fetchAndParseXmltvFeed(feedUrl, options = {}) {
  const includeArchive = Boolean(options.includeArchive);
  const cacheKey = `${feedUrl}|arch=${includeArchive ? 1 : 0}`;
  const now = Date.now();
  const cached = epgFeedCache.get(cacheKey);
  if (cached && now - cached.timestamp < EPG_CACHE_TTL_MS) {
    return cached;
  }

  const startFetch = () => {
    const existing = inflightFeedFetches.get(cacheKey);
    if (existing) return existing;
    const promise = (async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000);
      try {
        const res = await fetch(feedUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          },
          signal: controller.signal,
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status} fetching EPG ${feedUrl}`);
        }

        const isGzip = feedUrl.endsWith('.gz');
        let parsed;
        if (res.body && typeof res.body[Symbol.asyncIterator] === 'function') {
          parsed = await parseXmltvStreamChunks(res.body, { isGzip, includeArchive, now: Date.now() });
        } else {
          const buf = Buffer.from(await res.arrayBuffer());
          parsed = await parseXmltvStreamChunks([buf], { isGzip, includeArchive, now: Date.now() });
        }
        clearTimeout(timeoutId);
        epgFeedCache.set(cacheKey, parsed);
        return parsed;
      } catch (err) {
        clearTimeout(timeoutId);
        if (cached) {
          return cached;
        }
        throw err;
      } finally {
        inflightFeedFetches.delete(cacheKey);
      }
    })();

    inflightFeedFetches.set(cacheKey, promise);
    return promise;
  };

  // Stale-while-revalidate: serve warm cache instantaneously (<5ms) while refreshing in background
  if (cached && now - cached.timestamp < EPG_STALE_MAX_MS) {
    void startFetch().catch(() => {});
    return cached;
  }

  return startFetch();
}

export function getEpgFeedUrlsForCountry(countryCode) {
  const rawUpper = (countryCode || 'RO').trim().toUpperCase();
  const upper = rawUpper === 'ALL' || /^[A-Z]{2}$/.test(rawUpper) ? rawUpper : 'RO';
  if (upper === 'ALL') {
    return [
      'https://epgshare01.online/epgshare01/epg_ripper_RO1.xml.gz',
      'https://epg.one/ru.xml.gz',
      'https://iptvx.one/epg/epg_lite.xml.gz',
    ];
  }
  if (['RU', 'BY', 'KZ', 'AM', 'UZ', 'KG', 'TJ'].includes(upper)) {
    return [
      'https://epg.one/ru.xml.gz',
      'https://iptvx.one/epg/epg_lite.xml.gz',
    ];
  }
  if (upper === 'RO' || upper === 'MD') {
    return [
      'https://epgshare01.online/epgshare01/epg_ripper_RO1.xml.gz',
      'https://epgshare01.online/epgshare01/epg_ripper_RO2.xml.gz',
    ];
  }
  const mapCode = {
    GB: 'UK1',
    UK: 'UK1',
    US: 'US2',
    CA: 'CA2',
    BE: 'BE2',
  };
  const suffix = mapCode[upper] || `${upper}1`;
  return [`https://epgshare01.online/epgshare01/epg_ripper_${suffix}.xml.gz`];
}
