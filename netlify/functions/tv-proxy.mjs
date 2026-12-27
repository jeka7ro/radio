import { gzipSync } from 'node:zlib';
import http from 'node:http';
import https from 'node:https';
import {
  isDisallowedTargetUrl as isDisallowedProxyTarget,
  fetchSafeExternalUrl as fetchSafeUpstream,
  sanitizeProxyContentType,
} from './_ssrfGuard.mjs';

const vkHttpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 64,
  maxFreeSockets: 24,
});
// Dedicated per-host cap for VK/OK CDN: live QNAP benchmarks show 12-14 concurrent sockets hit
// peak ~18.5 Mbps while >= 24 sockets trigger VK's anti-flood tarpit (~8 Mbps + tail stalls).
const vkCdnHttpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 14,
  maxFreeSockets: 12,
});
const vkHttpAgent = new http.Agent({
  keepAlive: true,
  maxSockets: 64,
  maxFreeSockets: 24,
});

function fetchVkRangeHttp1(
  urlStr,
  start,
  end,
  hdrs,
  timeoutMs,
  signal,
  redirectsLeft = 4
) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Client aborted'));
      return;
    }
    let parsedU;
    try {
      parsedU = new URL(urlStr);
    } catch (err) {
      reject(err);
      return;
    }
    if (isDisallowedProxyTarget(parsedU)) {
      reject(new Error('Forbidden proxy target'));
      return;
    }
    const isHttps = parsedU.protocol === 'https:';
    const transport = isHttps ? https : http;
    const isVkCdnHost = /(vkuser\.net|okcdn\.ru|mycdn\.me|vkuservideo\.net)$/i.test(
      parsedU.hostname
    );
    const reqHdrs = {
      ...hdrs,
      Connection: 'keep-alive',
    };
    if (start >= 0 && end >= start) {
      reqHdrs.Range = `bytes=${start}-${end}`;
    }
    let settled = false;
    const reqOut = transport.get(
      {
        protocol: parsedU.protocol,
        hostname: parsedU.hostname,
        port: parsedU.port || (isHttps ? 443 : 80),
        path: `${parsedU.pathname}${parsedU.search}`,
        agent: isHttps
          ? isVkCdnHost
            ? vkCdnHttpsAgent
            : vkHttpsAgent
          : vkHttpAgent,
        headers: reqHdrs,
      },
      (resIn) => {
        const sc = resIn.statusCode || 0;
        if (
          [301, 302, 303, 307, 308].includes(sc) &&
          resIn.headers.location &&
          redirectsLeft > 0
        ) {
          resIn.resume();
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          const nextUrl = new URL(resIn.headers.location, urlStr).toString();
          if (isDisallowedProxyTarget(new URL(nextUrl))) {
            settled = true;
            clearTimeout(timer);
            signal?.removeEventListener('abort', onAbort);
            reject(new Error('Forbidden proxy redirect target'));
            return;
          }
          fetchVkRangeHttp1(
            nextUrl,
            start,
            end,
            hdrs,
            timeoutMs,
            signal,
            redirectsLeft - 1
          ).then(resolve, reject);
          return;
        }
        const chunks = [];
        resIn.on('data', (c) => chunks.push(c));
        resIn.on('end', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          resolve({
            status: sc,
            headers: resIn.headers,
            body: Buffer.concat(chunks),
            finalUrl: urlStr,
          });
        });
        resIn.on('error', (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          reject(err);
        });
      }
    );
    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reqOut.destroy(new Error('Client aborted'));
      reject(new Error('Client aborted'));
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      reqOut.destroy(new Error('VK slice timeout'));
      reject(new Error('VK slice timeout'));
    }, timeoutMs);
    signal?.addEventListener('abort', onAbort, { once: true });
    reqOut.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(err);
    });
  });
}

// Per-container cache of freshly signed VK Video & Vidmoly stream URLs (resolves srcIp / ASN mismatch across Netlify AWS Lambda containers)
const vkSignedContainerCache = new Map();
const vidmolyContainerCache = new Map();
const VK_SIGNED_CACHE_TTL_MS = 20 * 60 * 1000;

async function refreshVidmolyTargetUrl(vmId, originalTargetUrl, ua) {
  if (!vmId || !/^[a-zA-Z0-9_-]{6,32}$/.test(vmId)) return null;
  let cached = vidmolyContainerCache.get(vmId);
  if (!cached || Date.now() - cached.ts > VK_SIGNED_CACHE_TTL_MS) {
    for (const host of [
      'https://vidmoly.net',
      'https://vidmoly.org',
      'https://vidmoly.biz',
      'https://vidmoly.to',
    ]) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 6000);
      try {
        const res = await fetch(`${host}/embed-${vmId}.html`, {
          headers: {
            'User-Agent': ua,
            Referer: 'https://veziaici.net/',
          },
          signal: ctrl.signal,
        });
        if (!res.ok) continue;
        const html = await res.text();
        const masterUrl = html.match(/https?:\/\/[^"'\s<>]+\.m3u8[^"'\s<>]*/i)?.[0];
        if (masterUrl) {
          cached = { ts: Date.now(), masterUrl, variantUrl: '' };
          vidmolyContainerCache.set(vmId, cached);
          break;
        }
      } catch {
        // try next mirror
      } finally {
        clearTimeout(t);
      }
    }
  }
  if (!cached?.masterUrl) return null;
  if (/master\.m3u8/i.test(originalTargetUrl)) return cached.masterUrl;
  if (!cached.variantUrl) {
    try {
      const mRes = await fetch(cached.masterUrl, {
        headers: {
          'User-Agent': ua,
          Referer: 'https://vidmoly.net/',
          Origin: 'https://vidmoly.net',
        },
      });
      if (mRes.ok) {
        const mTxt = await mRes.text();
        const mLines = mTxt.split(/\r?\n/);
        let bestVar = '';
        let bestH = -1;
        for (let i = 0; i < mLines.length; i++) {
          const tr = mLines[i].trim();
          if (tr.startsWith('#EXT-X-STREAM-INF:')) {
            const rm = tr.match(/RESOLUTION=(\d+)x(\d+)/i);
            const h = rm ? Math.min(Number(rm[1]), Number(rm[2])) : 0;
            let nxt = '';
            while (i + 1 < mLines.length) {
              const cand = mLines[++i].trim();
              if (!cand) continue;
              if (!cand.startsWith('#')) nxt = cand;
              break;
            }
            if (nxt && h > bestH) {
              bestH = h;
              bestVar = nxt;
            }
          }
        }
        if (!bestVar) {
          bestVar =
            mLines.map((l) => l.trim()).find((l) => l && !l.startsWith('#')) ||
            '';
        }
        if (bestVar) {
          cached.variantUrl = new URL(bestVar, cached.masterUrl).href;
        }
      }
    } catch {
      // ignore
    }
  }
  try {
    const origParsed = new URL(originalTargetUrl);
    if (/\.m3u8?(\?|$)/i.test(origParsed.pathname)) {
      return cached.variantUrl || cached.masterUrl;
    }
    if (cached.variantUrl) {
      const segFile = origParsed.pathname.split('/').pop();
      if (segFile && /\.(ts|m4s|aac|mp4)$/i.test(segFile)) {
        const varParsed = new URL(cached.variantUrl);
        const healedSeg = new URL(segFile, varParsed.href);
        healedSeg.search = varParsed.search;
        return healedSeg.href;
      }
    }
  } catch {
    // ignore malformed original URL
  }
  return null;
}

async function refreshVkSignedTargetUrl(
  vkId,
  vkQuality,
  originalTargetUrl,
  ua,
  forceRefresh = false
) {
  const vkMatch = String(vkId || '').match(/^(-?\d+_\d+)(?:_([a-zA-Z0-9]+))?$/);
  if (!vkMatch) return null;
  const baseVideoId = vkMatch[1];
  const vkHash = vkMatch[2] || '';
  let entry = !forceRefresh ? vkSignedContainerCache.get(vkId) : null;
  if (!entry || Date.now() - entry.ts > VK_SIGNED_CACHE_TTL_MS) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6500);
    try {
      const res = await fetch('https://vkvideo.ru/al_video.php?act=show', {
        method: 'POST',
        headers: {
          'User-Agent': ua,
          'Content-Type': 'application/x-www-form-urlencoded',
          'X-Requested-With': 'XMLHttpRequest',
          Origin: 'https://vkvideo.ru',
          Referer: 'https://vkvideo.ru/',
        },
        body: `act=show&al=1&video=${baseVideoId}${vkHash ? `&list=${vkHash}` : ''}`,
        signal: ctrl.signal,
      });
      if (!res.ok) return null;
      const text = new TextDecoder('windows-1251').decode(
        await res.arrayBuffer()
      );
      const unescapeUrl = (u) =>
        u ? u.replace(/\\\//g, '/').replace(/\\u0026/g, '&') : '';
      const hlsUrl = unescapeUrl(text.match(/"hls"\s*:\s*"([^"]+)"/)?.[1]);
      const mp4ByHeight = {};
      let maxMp4Url = '';
      let maxMp4Height = 0;
      for (const m of text.matchAll(/"url(\d+)"\s*:\s*"([^"]+)"/g)) {
        const h = Number(m[1]);
        const u = unescapeUrl(m[2]);
        if (h && u) {
          mp4ByHeight[h] = u;
          if (h > maxMp4Height) {
            maxMp4Height = h;
            maxMp4Url = u;
          }
        }
      }
      entry = {
        ts: Date.now(),
        hlsUrl,
        mp4ByHeight,
        maxMp4Url,
        prefixByType: null,
        bestPrefix: '',
      };
      vkSignedContainerCache.set(vkId, entry);
    } catch {
      return null;
    } finally {
      clearTimeout(t);
    }
  }

  const videoTailMatch = originalTargetUrl.match(/\/video\/([^?#]*)/i);
  if (videoTailMatch) {
    const tail = videoTailMatch[1] || '';
    if (!entry.prefixByType && entry.hlsUrl) {
      try {
        const mRes = await fetch(entry.hlsUrl, {
          headers: {
            'User-Agent': ua,
            Referer: 'https://vkvideo.ru/',
            Origin: 'https://vkvideo.ru',
          },
          redirect: 'follow',
        });
        if (mRes.ok) {
          const mTxt = await mRes.text();
          const lines = mTxt.split(/\r?\n/);
          const byType = {};
          let bestH = -1;
          let bestPref = '';
          let pendingH = 0;
          for (const rawLn of lines) {
            const ln = rawLn.trim();
            if (!ln) continue;
            if (ln.startsWith('#EXT-X-STREAM-INF:')) {
              const rm = ln.match(/RESOLUTION=(\d+)x(\d+)/i);
              pendingH = rm ? Math.min(Number(rm[1]), Number(rm[2])) : 0;
              continue;
            }
            if (ln.startsWith('#')) continue;
            const fullVar = new URL(ln, mRes.url || entry.hlsUrl).href;
            const prefMatch = fullVar.match(/^(https?:\/\/[^?#]+\/video\/)/i);
            if (prefMatch) {
              const pref = prefMatch[1];
              const tm = fullVar.match(/\/type\/(\d+)\//i);
              if (tm) byType[tm[1]] = pref;
              if (pendingH > bestH) {
                bestH = pendingH;
                bestPref = pref;
              }
            }
            pendingH = 0;
          }
          entry.prefixByType = byType;
          entry.bestPrefix = bestPref;
        }
      } catch {
        // ignore
      }
    }
    const origType = originalTargetUrl.match(/\/type\/(\d+)\//i)?.[1];
    const targetPrefix =
      (origType && entry.prefixByType?.[origType]) || entry.bestPrefix;
    if (targetPrefix) {
      return `${targetPrefix}${tail}`;
    }
  }

  if (/video\.m3u8/i.test(originalTargetUrl) && entry.hlsUrl) {
    return entry.hlsUrl;
  }
  if (vkQuality && entry.mp4ByHeight[vkQuality]) {
    return entry.mp4ByHeight[vkQuality];
  }
  return entry.maxMp4Url || entry.hlsUrl || null;
}

const vkMetaCache = new Map();

const IS_SERVERLESS_RUNTIME = Boolean(
  process.env.NETLIFY ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.AWS_EXECUTION_ENV ||
    process.env.VERCEL
);

// Bounded per-host cookie jar for radio pre-roll ad-skipping (HostingRadio / EMGSound hssuid)
const radioSkipAdCookieJar = new Map();

function getRadioSkipAdCookieKey(urlStr) {
  try {
    const h = new URL(urlStr).hostname.toLowerCase();
    if (h.endsWith('.hostingradio.ru')) return '.hostingradio.ru';
    if (h.endsWith('.emgsound.ru')) return '.emgsound.ru';
    if (h.endsWith('.streamr.ru')) return '.streamr.ru';
    return h;
  } catch {
    return '';
  }
}

function getRadioSkipAdCookieHeader(urlStr) {
  const key = getRadioSkipAdCookieKey(urlStr);
  if (!key) return '';
  const entry = radioSkipAdCookieJar.get(key);
  if (!entry || Date.now() - entry.ts > 20 * 60 * 1000) return '';
  return entry.cookie;
}

function saveRadioSkipAdCookies(urlStr, headers) {
  const key = getRadioSkipAdCookieKey(urlStr);
  if (!key || !headers) return;
  const rawSetCookie =
    typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : headers.get('set-cookie')
        ? [headers.get('set-cookie')]
        : [];
  const pairs = [];
  for (const sc of rawSetCookie) {
    const first = String(sc || '').split(';')[0].trim();
    if (first && first.includes('=')) pairs.push(first);
  }
  if (pairs.length === 0) return;
  if (radioSkipAdCookieJar.size > 120) {
    const oldest = radioSkipAdCookieJar.keys().next().value;
    if (oldest) radioSkipAdCookieJar.delete(oldest);
  }
  radioSkipAdCookieJar.set(key, { ts: Date.now(), cookie: pairs.join('; ') });
}

const HOSTINGRADIO_AD_SEG_RX = /\ba\d+_[0-9a-f]+\.(?:ts|aac)\b/i;
const LIVE_TS_FIRST_CHUNK_BYTES = 196608; // 192 KB instant first MPEG-TS burst (contains initial PAT/PMT + IDR keyframe + audio)
const LIVE_TS_PREWARM_TTL_MS = 12_000;
const LIVE_TS_PREWARM_MAX_ENTRIES = 4;
const liveTsPrewarmCache = new Map();

/**
 * Picks the live-edge startup `.ts` segment (`segs[len - 2]`, matching `liveSyncDurationCount: 1.5`)
 * from a live (non-ENDLIST, non-master) HLS playlist for QNAP instant channel-zap pre-warming.
 */
export function pickLivePrewarmSegmentUrl(m3u8Text, baseUrl) {
  if (
    !m3u8Text ||
    !baseUrl ||
    /#EXT-X-ENDLIST\b/i.test(m3u8Text) ||
    /#EXT-X-STREAM-INF:/i.test(m3u8Text)
  ) {
    return null;
  }
  const segs = [];
  for (const rawLine of m3u8Text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (/\.(?:ts|m4s|aac)(?:\?|$)/i.test(line)) {
      segs.push(line);
    }
  }
  if (segs.length === 0) return null;
  const targetRel = segs[Math.max(0, segs.length - 2)];
  try {
    return new URL(targetRel, baseUrl).toString();
  } catch {
    return null;
  }
}

function pruneLiveTsPrewarmCache(nowMs = Date.now()) {
  for (const [k, v] of liveTsPrewarmCache) {
    if (nowMs - v.ts > LIVE_TS_PREWARM_TTL_MS) {
      liveTsPrewarmCache.delete(k);
    }
  }
  while (liveTsPrewarmCache.size >= LIVE_TS_PREWARM_MAX_ENTRIES) {
    const oldest = liveTsPrewarmCache.keys().next().value;
    if (!oldest) break;
    liveTsPrewarmCache.delete(oldest);
  }
}

async function fetchLiveTsFirstChunkProbe(urlStr, hdrs, timeoutMs = 8000, signal) {
  try {
    const firstEnd = LIVE_TS_FIRST_CHUNK_BYTES - 1;
    const sr = await fetchVkRangeHttp1(urlStr, 0, firstEnd, hdrs, timeoutMs, signal);
    const body = new Uint8Array(sr.body);
    const ct = String(sr.headers['content-type'] || '').toLowerCase() || 'video/mp2t';
    if (sr.status === 206 && body.byteLength > 0) {
      const cr = String(sr.headers['content-range'] || '');
      const m = cr.match(/\/(\d+)\s*$/);
      const totalBytes = m ? Number(m[1]) : body.byteLength;
      return {
        firstChunk: body,
        totalBytes,
        contentType: ct,
        finalUrl: sr.finalUrl || urlStr,
        complete: body.byteLength >= totalBytes,
      };
    }
    if (sr.status === 200 && body.byteLength > 0) {
      return {
        firstChunk: body,
        totalBytes: body.byteLength,
        contentType: ct,
        finalUrl: sr.finalUrl || urlStr,
        complete: true,
      };
    }
  } catch {
    // Fall back to standard proxy path
  }
  return null;
}

function prewarmLiveTsFirstChunk(segUrl, hdrs) {
  if (IS_SERVERLESS_RUNTIME || !segUrl) return;
  const nowMs = Date.now();
  const existing = liveTsPrewarmCache.get(segUrl);
  if (existing && nowMs - existing.ts < LIVE_TS_PREWARM_TTL_MS) return;
  pruneLiveTsPrewarmCache(nowMs);
  const promise = fetchLiveTsFirstChunkProbe(segUrl, hdrs, 6000, undefined).then(
    (res) => {
      if (!res) liveTsPrewarmCache.delete(segUrl);
      return res;
    }
  );
  liveTsPrewarmCache.set(segUrl, { ts: nowMs, promise });
}

// Bounded QNAP RAM moov/head buffer cache for VK MP4 streams (max 2 entries x 4 MB = 8 MB RAM, 5 min TTL).
// Populated passively as bytes 0..4 MB stream through (zero extra upstream sockets, zero TTFB wait!) so
// every follow-up moov/Range probe or replay is served in <50ms straight from QNAP RAM.
const vkHeadBufferCache = new Map();
const VK_HEAD_CACHE_BYTES = 4 * 1024 * 1024;
const VK_HEAD_CACHE_MAX_ENTRIES = 2;
const VK_HEAD_CACHE_TTL_MS = 5 * 60 * 1000;

function pruneVkHeadCache(nowMs = Date.now()) {
  for (const [k, v] of vkHeadBufferCache) {
    if (nowMs - v.ts > VK_HEAD_CACHE_TTL_MS) {
      vkHeadBufferCache.delete(k);
    }
  }
  while (vkHeadBufferCache.size > VK_HEAD_CACHE_MAX_ENTRIES) {
    const oldestKey = vkHeadBufferCache.keys().next().value;
    if (!oldestKey) break;
    vkHeadBufferCache.delete(oldestKey);
  }
}

export function getVkHeadCacheEntry(urlKey) {
  if (IS_SERVERLESS_RUNTIME || !urlKey) return null;
  const entry = vkHeadBufferCache.get(urlKey);
  if (!entry || !entry.buf) return null;
  if (Date.now() - entry.ts > VK_HEAD_CACHE_TTL_MS) {
    vkHeadBufferCache.delete(urlKey);
    return null;
  }
  return entry;
}

function storeVkHeadCacheBuffer(keys, buf, totalBytes, contentType, resolvedMediaUrl) {
  if (IS_SERVERLESS_RUNTIME || !buf || buf.byteLength < 65536) return;
  const entry = {
    buf,
    totalBytes,
    contentType: contentType || 'video/mp4',
    resolvedMediaUrl,
    ts: Date.now(),
  };
  for (const k of keys) {
    if (k) vkHeadBufferCache.set(k, entry);
  }
  pruneVkHeadCache();
}

export function resolveVkStreamWindowConfig({
  isServerless = IS_SERVERLESS_RUNTIME,
  isTsSeg = false,
  hasRange = false,
  totalBytes = 0,
}) {
  if (isTsSeg) {
    return {
      maxWindow: 25 * 1024 * 1024,
      sliceBytes: 196608,
      maxConc: 16,
      maxLookahead: 24,
    };
  }
  if (!isServerless) {
    // On persistent QNAP / LAN Node server (no 6 MB Lambda body cap or 26s timeout):
    // Serve the ENTIRE remaining file in one unbroken HTTP 206 stream (prevents LG webOS
    // hardware <video> from misinterpreting a clamped 32 MB 206 window EOF as video.ended!).
    // Live QNAP benchmarks prove 256 KB x 12 slices hit ~18.5 Mbps with 0.35-1.36s tail latency
    // (2x faster than 512 KB slices' 9.5 Mbps / 2.65-5.07s tail stalls) inside bounded ~4 MB RAM.
    return {
      maxWindow: totalBytes > 0 ? totalBytes : Number.MAX_SAFE_INTEGER,
      sliceBytes: 256 * 1024,
      maxConc: 12,
      maxLookahead: 16,
    };
  }
  return {
    maxWindow: !hasRange && totalBytes > 0 && totalBytes <= 4 * 1024 * 1024 ? totalBytes : 3.5 * 1024 * 1024,
    sliceBytes: 196608,
    maxConc: 12,
    maxLookahead: 20,
  };
}

export async function createBackpressuredSliceStream({
  slices,
  startByte,
  endByte,
  firstSliceBytes = 65536,
  sliceBytes = 512 * 1024,
  fetchSlice,
  maxConc = 5,
  maxLookahead = 16,
  abortController,
}) {
  const streamAbort = abortController || new AbortController();

  // Compute total slice count & O(1) lazy slice lookup (zero upfront allocation for multi-GB files)
  let totalSlices = 0;
  let getSliceRange;
  if (Array.isArray(slices)) {
    totalSlices = slices.length;
    getSliceRange = (idx) => slices[idx];
  } else {
    const fromB = Math.max(0, Number(startByte) || 0);
    const toB = Math.max(fromB, Number(endByte) || fromB);
    const totalLen = toB - fromB + 1;
    const firstLen = Math.min(Math.max(1, firstSliceBytes), totalLen);
    const restLen = Math.max(0, totalLen - firstLen);
    const stepLen = Math.max(1, sliceBytes);
    totalSlices = 1 + Math.ceil(restLen / stepLen);
    getSliceRange = (idx) => {
      if (idx === 0) return [fromB, fromB + firstLen - 1];
      const s = fromB + firstLen + (idx - 1) * stepLen;
      return [s, Math.min(s + stepLen - 1, toB)];
    };
  }

  if (totalSlices <= 0) {
    return new ReadableStream({
      start(ctrl) {
        ctrl.close();
      },
    });
  }

  const pendingSlots = new Map();
  const ensureSlot = (idx) => {
    let slot = pendingSlots.get(idx);
    if (!slot) {
      let resolve;
      let reject;
      const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      });
      promise.catch(() => {});
      slot = { promise, resolve, reject };
      pendingSlots.set(idx, slot);
    }
    return slot;
  };

  let cursor = 0;
  let readIdx = 0;
  const waiters = new Set();
  const notifyWorkers = () => {
    if (waiters.size === 0) return;
    for (const wake of waiters) {
      try {
        wake();
      } catch {
        // ignore
      }
    }
    waiters.clear();
  };
  streamAbort.signal.addEventListener('abort', notifyWorkers, { once: true });

  const effectiveLookahead = Math.max(maxConc, maxLookahead);
  const runWorker = async () => {
    while (!streamAbort.signal.aborted) {
      while (
        cursor - readIdx >= effectiveLookahead &&
        !streamAbort.signal.aborted
      ) {
        await new Promise((r) => waiters.add(r));
      }
      if (streamAbort.signal.aborted) return;
      const idx = cursor++;
      if (idx >= totalSlices) return;
      const slot = ensureSlot(idx);
      const [s, e] = getSliceRange(idx);
      try {
        const data = await fetchSlice(s, e, streamAbort.signal);
        slot.resolve(data);
      } catch (err) {
        slot.reject(err);
        return;
      }
    }
  };

  const firstSlot = ensureSlot(0);
  const workerCount = Math.min(maxConc, totalSlices);
  for (let w = 0; w < workerCount; w++) {
    void runWorker();
  }

  let firstChunk;
  try {
    firstChunk = await firstSlot.promise;
    pendingSlots.delete(0);
  } catch (firstErr) {
    streamAbort.abort();
    throw firstErr;
  }
  readIdx = 1;
  notifyWorkers();

  return new ReadableStream({
    start(streamCtrl) {
      streamCtrl.enqueue(firstChunk);
      if (readIdx >= totalSlices) {
        streamCtrl.close();
      }
    },
    async pull(streamCtrl) {
      if (readIdx >= totalSlices || streamAbort.signal.aborted) {
        try {
          streamCtrl.close();
        } catch {
          // already closed
        }
        return;
      }
      const curIdx = readIdx++;
      notifyWorkers();
      try {
        const slot = ensureSlot(curIdx);
        const chunk = await slot.promise;
        pendingSlots.delete(curIdx);
        streamCtrl.enqueue(chunk);
        if (readIdx >= totalSlices) {
          streamCtrl.close();
        }
      } catch (streamErr) {
        streamAbort.abort();
        streamCtrl.error(streamErr);
      }
    },
    cancel() {
      streamAbort.abort();
      pendingSlots.clear();
      notifyWorkers();
    },
  });
}

const BLOCKED_UPSTREAM_SLATE_RX =
  /(?:^|\.)cinerama\.uz\/blocked\/|\/blocked\/index\.m3u8|nosignal\d*\.antenaplay\.ro/i;

export function isBlockedUpstreamSlateUrl(rawUrl) {
  return BLOCKED_UPSTREAM_SLATE_RX.test(String(rawUrl || ''));
}

const BLOCKED_PROXY_SCRAPER_UA_RX =
  /^(?:curl|wget|python-requests|python-urllib|httpx|aiohttp|scrapy|go-http-client|libwww-perl|httpie)\b|googlebot|bingbot|yandexbot|bytespider|petalbot|semrushbot|ahrefsbot|mj12bot|gptbot|claudebot|ccbot/i;

function extractNormalizedHost(rawUrlOrHost) {
  if (!rawUrlOrHost) return '';
  const trimmed = String(rawUrlOrHost).trim();
  if (!trimmed || trimmed.toLowerCase() === 'null') return '';
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      return new URL(trimmed).hostname.toLowerCase();
    }
    return new URL(`http://${trimmed}`).hostname.toLowerCase();
  } catch {
    return trimmed.replace(/:\d+$/, '').toLowerCase();
  }
}

export function isAllowedFilmioOriginHost(rawHost) {
  const h = extractNormalizedHost(rawHost);
  if (!h) return false;
  if (
    h === 'filmio.my' ||
    h.endsWith('.filmio.my') ||
    h.endsWith('.netlify.app') ||
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    h.endsWith('.trycloudflare.com') ||
    h.endsWith('.lhr.life') ||
    h.endsWith('.serveousercontent.com')
  ) {
    return true;
  }
  if (
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(h) ||
    /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h) ||
    /^172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(h)
  ) {
    return true;
  }
  return false;
}

/**
 * Anti-hotlink guard for `/api/tv-proxy`:
 * - Blocks third-party websites hotlinking `filmio.my/api/tv-proxy` (`Origin`, `Referer`, or `Sec-Fetch-Site: cross-site`).
 * - Blocks non-browser scraper bots on public Netlify hosts.
 * - Preserves 100% compatibility with `Referrer-Policy: no-referrer` on `filmio.my`, QNAP LAN/Tunnel, Smart TV WebOS/Tizen, and iOS/Safari AVPlayer.
 */
export function isAllowedProxyCaller(req, reqHost = '') {
  const originHeader = (req.headers.get('origin') || '').trim();
  const refererHeader = (req.headers.get('referer') || '').trim();
  const secFetchSite = (req.headers.get('sec-fetch-site') || '').trim().toLowerCase();
  const ua = (req.headers.get('user-agent') || '').trim();

  const hasValidOrigin = originHeader && originHeader.toLowerCase() !== 'null'
    ? isAllowedFilmioOriginHost(originHeader)
    : false;
  if (originHeader && originHeader.toLowerCase() !== 'null' && !hasValidOrigin) {
    return false;
  }

  const hasValidReferer = refererHeader ? isAllowedFilmioOriginHost(refererHeader) : false;
  if (refererHeader && !hasValidReferer) {
    return false;
  }

  const normalizedReqHost = extractNormalizedHost(reqHost);
  const isPublicNetlifyHost =
    normalizedReqHost === 'filmio.my' ||
    normalizedReqHost.endsWith('.filmio.my') ||
    normalizedReqHost.endsWith('.netlify.app');

  // Block foreign no-referrer cross-site hotlinking on public Netlify hosts (filmio.my / *.netlify.app),
  // where legitimate Filmio requests are always same-origin or same-site.
  // On private QNAP Cloudflare tunnels (*.trycloudflare.com) & LAN hosts, requests from filmio.my
  // (which sets Referrer-Policy: no-referrer) via Safari/iOS native <video src> / <audio src> legitimately
  // arrive with Sec-Fetch-Site: cross-site and no Origin/Referer header.
  if (
    isPublicNetlifyHost &&
    secFetchSite === 'cross-site' &&
    !hasValidOrigin &&
    !hasValidReferer
  ) {
    return false;
  }

  if (
    isPublicNetlifyHost &&
    !hasValidOrigin &&
    !hasValidReferer &&
    secFetchSite !== 'same-origin' &&
    secFetchSite !== 'same-site' &&
    ua &&
    BLOCKED_PROXY_SCRAPER_UA_RX.test(ua)
  ) {
    return false;
  }

  return true;
}

/**
 * Streams an already-probed first MPEG-TS burst followed by the remaining
 * backpressured slice stream, canceling the active reader cleanly on client
 * disconnect so Node never emits `Invalid state: ReadableStream is locked`.
 */
export function createCombinedLiveTsStream(firstChunk, restStream, liveAbort) {
  let firstSent = false;
  let reader = null;
  return new ReadableStream({
    async pull(ctrl) {
      if (!firstSent) {
        firstSent = true;
        if (firstChunk && firstChunk.byteLength > 0) {
          ctrl.enqueue(firstChunk);
          return;
        }
      }
      if (liveAbort?.signal?.aborted) {
        try {
          ctrl.close();
        } catch {
          // ignore already closed
        }
        return;
      }
      if (!reader) {
        reader = restStream.getReader();
      }
      try {
        const { done, value } = await reader.read();
        if (done) {
          try {
            reader.releaseLock();
          } catch {
            // ignore
          }
          reader = null;
          ctrl.close();
          return;
        }
        ctrl.enqueue(value);
      } catch (err) {
        try {
          reader?.releaseLock();
        } catch {
          // ignore
        }
        reader = null;
        if (liveAbort?.signal?.aborted) {
          try {
            ctrl.close();
          } catch {
            // ignore
          }
        } else {
          ctrl.error(err);
        }
      }
    },
    cancel(reason) {
      try {
        liveAbort?.abort();
      } catch {
        // ignore
      }
      if (reader) {
        const activeReader = reader;
        reader = null;
        return activeReader.cancel(reason).catch(() => {});
      }
      return restStream.cancel(reason).catch(() => {});
    },
  });
}

export default async (req) => {
  const reqUrlForHost = (() => {
    try {
      return new URL(req.url);
    } catch {
      return null;
    }
  })();
  const initialReqHost = req.headers.get('host') || reqUrlForHost?.hostname || '';

  if (req.method === 'OPTIONS') {
    if (!isAllowedProxyCaller(req, initialReqHost)) {
      return new Response('Forbidden proxy origin', { status: 403 });
    }
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': '*',
      },
    });
  }

  if (!isAllowedProxyCaller(req, initialReqHost)) {
    return new Response('Forbidden proxy caller', {
      status: 403,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
      },
    });
  }

  try {
    const reqUrl = new URL(req.url);
    const reqHost = req.headers.get('host') || reqUrl.hostname || '';
    const rawTargetUrl = reqUrl.searchParams.get('url');
    let targetUrl = rawTargetUrl
      ? rawTargetUrl.replace(
          /\/\/live7digi\.antenaplay\.ro\//gi,
          '//live4ro.antenaplay.ro/'
        )
      : null;
    const customRef = reqUrl.searchParams.get('ref') || '';
    const customUa = reqUrl.searchParams.get('ua') || '';
    const vkParam = (reqUrl.searchParams.get('vk') || '').trim();
    const vmParam = (reqUrl.searchParams.get('vm') || '').trim();
    const vkQualityParam = Number(reqUrl.searchParams.get('vkq') || 0);
    const isLocalNodeSigned =
      !IS_SERVERLESS_RUNTIME && reqUrl.searchParams.get('lns') === '1';
    const rawMode = reqUrl.searchParams.get('raw') === '1';
    const skipAd = reqUrl.searchParams.get('skipAd') === '1';
    const wantOrigAudio = reqUrl.searchParams.get('orig') === '1';
    const keepAllQualities = reqUrl.searchParams.get('allQualities') === '1';
    const audioIdxParam = reqUrl.searchParams.get('audioIdx');
    const requestedAudioIdx =
      audioIdxParam !== null && /^\d+$/.test(audioIdxParam)
        ? Number(audioIdxParam)
        : -1;

    if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
      return new Response('Invalid or missing url parameter', {
        status: 400,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }

    let parsedTarget;
    try {
      parsedTarget = new URL(targetUrl);
    } catch {
      return new Response('Invalid url parameter', {
        status: 400,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }
    if (isDisallowedProxyTarget(parsedTarget, reqHost)) {
      return new Response('Forbidden proxy target', {
        status: 403,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }
    const refererHeader = customRef || `${parsedTarget.origin}/`;
    let originHeader = parsedTarget.origin;
    if (customRef) {
      try {
        originHeader = new URL(customRef).origin;
      } catch {
        // keep parsedTarget.origin
      }
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 26000);

    const rangeHeader = req.headers.get('range') || '';
    const effectiveUa =
      customUa ||
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

    // VK / OK CDN & iEdem Live TV Parallel Byte-Range Accelerator + Signed-IP Self-Healing Proxy:
    // 1) vkuser.net / okcdn.ru binds srcIp + srcAg to the server that called al_video.php and sets Access-Control-Allow-Origin: https://vkvideo.ru (so 302 breaks CORS & IP).
    // 2) On Netlify serverless, different Lambda containers can have different outbound NAT IPs; if okcdn.ru returns 400/403, refreshVkSignedTargetUrl re-signs for THIS container's IP.
    // 3) vkuser.net & rossteleccom.net/iedem.com throttle single HTTP connections to ~0.6-1.7 Mbps; parallel clamped Range slices + ReadableStream deliver 12-25+ Mbps for segments of any size.
    const isIedemThrottledSeg =
      /(rossteleccom\.net|iedem\.com|jmeekos\.com|vmget\.online|vmpx\.online|vmnow\.online|vmeas\.cloud|vidmoly)/i.test(
        targetUrl
      ) ||
      /\/(?:iptv|arch)\/[A-Za-z0-9_-]+\/\d+\/[^/?#]+\.(?:ts|m4s|mp4|aac)$/i.test(
        parsedTarget.pathname
      );
    const isVkThrottledBinary =
      (req.method === 'GET' || req.method === 'HEAD') &&
      !rawMode &&
      (/(vkuser\.net|okcdn\.ru|mycdn\.me|vkuservideo\.net)/i.test(targetUrl) ||
        isIedemThrottledSeg) &&
      !/\.(m3u8?|pls)(\?|$)/i.test(parsedTarget.pathname) &&
      !/\/video\/?$/i.test(parsedTarget.pathname);

    if (isVkThrottledBinary) {
      const originalTargetUrl = targetUrl;
      const isDirectLiveTsFastPath =
        req.method === 'GET' &&
        !vkParam &&
        !rangeHeader &&
        isIedemThrottledSeg &&
        /\.(?:ts|m4s|aac)(\?|$)/i.test(parsedTarget.pathname);

      // Zero-HEAD instant live MPEG-TS path: skips the blocking HEAD round-trip (~175ms),
      // consumes QNAP's in-flight .m3u8 pre-warm burst if ready (~1-50ms TTFB), emits the first
      // 192 KB of live video immediately to hls.js progressive streaming, and fetches remaining slices in parallel.
      if (isDirectLiveTsFastPath) {
        try {
          const liveHdrs = {
            'User-Agent': effectiveUa,
            Referer: refererHeader,
            Origin: originHeader,
            Accept: '*/*',
          };
          const liveAbort = new AbortController();
          if (req.signal) {
            if (req.signal.aborted) {
              liveAbort.abort();
            } else {
              req.signal.addEventListener('abort', () => liveAbort.abort(), { once: true });
            }
          }
          const prewarmed = liveTsPrewarmCache.get(originalTargetUrl);
          let probe = null;
          if (prewarmed && Date.now() - prewarmed.ts <= LIVE_TS_PREWARM_TTL_MS) {
            liveTsPrewarmCache.delete(originalTargetUrl);
            probe = await prewarmed.promise;
          }
          if (!probe && !liveAbort.signal.aborted) {
            probe = await fetchLiveTsFirstChunkProbe(
              originalTargetUrl,
              liveHdrs,
              8000,
              liveAbort.signal
            );
          }
          if (probe && probe.firstChunk.byteLength > 0) {
            clearTimeout(timeoutId);
            const commonHeaders = {
              'Access-Control-Allow-Origin': '*',
              'Access-Control-Allow-Private-Network': 'true',
              'Access-Control-Expose-Headers':
                'Content-Length, Content-Range, Accept-Ranges, Content-Type',
              'Content-Type': probe.contentType || 'video/mp2t',
              'Content-Length': String(probe.totalBytes),
              'Accept-Ranges': 'bytes',
              'Cache-Control': 'public, max-age=15',
            };
            if (probe.complete || probe.firstChunk.byteLength >= probe.totalBytes) {
              return new Response(probe.firstChunk, {
                status: 200,
                headers: commonHeaders,
              });
            }
            const restStart = probe.firstChunk.byteLength;
            const restEnd = probe.totalBytes - 1;
            const resolvedSegUrl = probe.finalUrl || originalTargetUrl;
            const fetchRestSlice = async (s, e) => {
              for (let attempt = 0; attempt < 4; attempt++) {
                if (liveAbort.signal.aborted) throw new Error('Client aborted');
                try {
                  const sr = await fetchVkRangeHttp1(
                    resolvedSegUrl,
                    s,
                    e,
                    liveHdrs,
                    12000,
                    liveAbort.signal
                  );
                  if (
                    (sr.status === 200 || sr.status === 206) &&
                    sr.body.byteLength === e - s + 1
                  ) {
                    return new Uint8Array(sr.body);
                  }
                } catch {
                  if (liveAbort.signal.aborted) throw new Error('Client aborted');
                  await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
                }
              }
              throw new Error('Live TS slice mismatch');
            };
            const restStream = await createBackpressuredSliceStream({
              startByte: restStart,
              endByte: restEnd,
              firstSliceBytes: 196608,
              sliceBytes: 262144,
              fetchSlice: fetchRestSlice,
              maxConc: 12,
              maxLookahead: 18,
              abortController: liveAbort,
            });
            const combinedStream = createCombinedLiveTsStream(
              probe.firstChunk,
              restStream,
              liveAbort
            );
            return new Response(combinedStream, {
              status: 200,
              headers: commonHeaders,
            });
          }
        } catch {
          if (req.signal?.aborted) {
            clearTimeout(timeoutId);
            return new Response(null, {
              status: 499,
              headers: { 'Access-Control-Allow-Origin': '*' },
            });
          }
          // Fall through cleanly to standard proxy handler below
        }
      }

      try {
        const accelCtrl = new AbortController();
        const stableVkHeadKey =
          vkParam && vkQualityParam
            ? `${vkParam}_${vkQualityParam}`
            : vkParam || '';
        const headCacheHit = !IS_SERVERLESS_RUNTIME
          ? (stableVkHeadKey ? getVkHeadCacheEntry(stableVkHeadKey) : null) ||
            getVkHeadCacheEntry(originalTargetUrl)
          : null;

        let meta = vkMetaCache.get(originalTargetUrl);
        if (!meta && headCacheHit?.buf && headCacheHit.totalBytes > 0) {
          meta = {
            totalBytes: headCacheHit.totalBytes,
            contentType: headCacheHit.contentType || 'video/mp4',
            resolvedMediaUrl: headCacheHit.resolvedMediaUrl || originalTargetUrl,
            ts: Date.now(),
          };
          vkMetaCache.set(originalTargetUrl, meta);
        }

        let probedFirst64k = null;
        if (!meta || Date.now() - meta.ts > 10 * 60 * 1000) {
          // On persistent QNAP/LAN Node server (non-serverless), /api/vod-stream from Netlify may return
          // an AWS-signed VK URL (srcIp=3.x / 18.x). Skip re-signing when already signed locally (`lns=1`)!
          let triedCachedVk = false;
          if (vkParam && !isLocalNodeSigned) {
            const existingVkCache = vkSignedContainerCache.get(vkParam);
            const hasWarmCache = Boolean(
              existingVkCache &&
                Date.now() - existingVkCache.ts <= VK_SIGNED_CACHE_TTL_MS
            );
            const shouldPreSignForLocalNode =
              !IS_SERVERLESS_RUNTIME && /[?&]srcIp=/i.test(originalTargetUrl);
            if (hasWarmCache || shouldPreSignForLocalNode) {
              const cachedUrl = await refreshVkSignedTargetUrl(
                vkParam,
                vkQualityParam,
                originalTargetUrl,
                effectiveUa,
                false
              );
              if (cachedUrl && cachedUrl !== targetUrl) {
                targetUrl = cachedUrl;
                parsedTarget = new URL(targetUrl);
                triedCachedVk = hasWarmCache;
              }
            }
          }

          let headCt = '';
          let totalBytes = 0;
          let resolvedMediaUrl = targetUrl;

          // Zero-HEAD first-64KB probe for GET requests on VK MP4 (eliminates blocking HEAD round-trip!)
          const useZeroHeadProbe =
            req.method === 'GET' && !isIedemThrottledSeg;
          if (useZeroHeadProbe) {
            try {
              const p1 = await fetchVkRangeHttp1(
                targetUrl,
                0,
                65535,
                {
                  'User-Agent': effectiveUa,
                  Referer: refererHeader,
                  Origin: originHeader,
                  Accept: '*/*',
                },
                6500,
                req.signal
              );
              let activeProbe = p1;
              if (
                (p1.status === 400 || p1.status === 403 || p1.status === 410) &&
                vkParam
              ) {
                const healedUrl = await refreshVkSignedTargetUrl(
                  vkParam,
                  vkQualityParam,
                  originalTargetUrl,
                  effectiveUa,
                  triedCachedVk || isLocalNodeSigned
                );
                if (healedUrl && healedUrl !== targetUrl) {
                  targetUrl = healedUrl;
                  parsedTarget = new URL(targetUrl);
                  activeProbe = await fetchVkRangeHttp1(
                    targetUrl,
                    0,
                    65535,
                    {
                      'User-Agent': effectiveUa,
                      Referer: refererHeader,
                      Origin: originHeader,
                      Accept: '*/*',
                    },
                    6500,
                    req.signal
                  );
                }
              }
              const cr = String(activeProbe.headers['content-range'] || '');
              const crMatch = cr.match(/\/(\d+)\s*$/);
              if (activeProbe.status === 206 && crMatch) {
                totalBytes = Number(crMatch[1]);
                headCt = String(activeProbe.headers['content-type'] || '').toLowerCase();
                resolvedMediaUrl = activeProbe.finalUrl || targetUrl;
                probedFirst64k = new Uint8Array(activeProbe.body);
              } else if (activeProbe.status === 200) {
                totalBytes = Number(
                  activeProbe.headers['content-length'] || activeProbe.body.byteLength
                );
                headCt = String(activeProbe.headers['content-type'] || '').toLowerCase();
                resolvedMediaUrl = activeProbe.finalUrl || targetUrl;
                probedFirst64k = new Uint8Array(activeProbe.body);
              }
            } catch {
              // Fall back to standard HEAD probe below
            }
          }

          if (totalBytes <= 0) {
            const headTimer = setTimeout(() => accelCtrl.abort(), 6500);
            let activeHeadWrap = await fetchSafeUpstream(
              targetUrl,
              {
                method: 'HEAD',
                headers: {
                  'User-Agent': effectiveUa,
                  Referer: refererHeader,
                  Origin: originHeader,
                  Accept: '*/*',
                },
                signal: accelCtrl.signal,
              },
              reqHost
            );
            let headRes = activeHeadWrap.res;
            clearTimeout(headTimer);

            if (
              !headRes.ok &&
              vkParam &&
              (headRes.status === 400 ||
                headRes.status === 403 ||
                headRes.status === 410)
            ) {
              const healedUrl = await refreshVkSignedTargetUrl(
                vkParam,
                vkQualityParam,
                originalTargetUrl,
                effectiveUa,
                triedCachedVk || isLocalNodeSigned
              );
              if (healedUrl && healedUrl !== targetUrl) {
                targetUrl = healedUrl;
                parsedTarget = new URL(targetUrl);
                activeHeadWrap = await fetchSafeUpstream(
                  targetUrl,
                  {
                    method: 'HEAD',
                    headers: {
                      'User-Agent': effectiveUa,
                      Referer: refererHeader,
                      Origin: originHeader,
                      Accept: '*/*',
                    },
                  },
                  reqHost
                );
                headRes = activeHeadWrap.res;
              }
            }

            headCt = (headRes.headers.get('content-type') || '').toLowerCase();
            totalBytes = Number(headRes.headers.get('content-length') || 0);
            resolvedMediaUrl = headRes.url || activeHeadWrap.finalUrl || targetUrl;

            if ((!headRes.ok || totalBytes <= 0) && headRes.status !== 404) {
              const probeWrap = await fetchSafeUpstream(
                targetUrl,
                {
                  method: 'GET',
                  headers: {
                    'User-Agent': effectiveUa,
                    Referer: refererHeader,
                    Origin: originHeader,
                    Accept: '*/*',
                    Range: 'bytes=0-0',
                  },
                },
                reqHost
              );
              const probeRes = probeWrap.res;
              const cr = probeRes.headers.get('content-range') || '';
              const crMatch = cr.match(/\/(\d+)\s*$/);
              if (probeRes.status === 206 && crMatch) {
                totalBytes = Number(crMatch[1]);
                headCt = (probeRes.headers.get('content-type') || '').toLowerCase();
                resolvedMediaUrl = probeRes.url || probeWrap.finalUrl || targetUrl;
              }
              try {
                probeRes.body?.cancel();
              } catch {
                // ignore
              }
            }
          }

          if (totalBytes > 0 && !headCt.includes('mpegurl') && !headCt.includes('m3u')) {
            if (vkMetaCache.size > 400) {
              const nowTs = Date.now();
              for (const [k, v] of vkMetaCache) {
                if (nowTs - v.ts > 5 * 60 * 1000 || vkMetaCache.size > 300) {
                  vkMetaCache.delete(k);
                }
              }
            }
            meta = {
              totalBytes,
              contentType: headCt || 'video/mp4',
              resolvedMediaUrl,
              ts: Date.now(),
            };
            // Store under BOTH originalTargetUrl (what TV/browser always sends!) AND healed targetUrl
            vkMetaCache.set(originalTargetUrl, meta);
            if (targetUrl !== originalTargetUrl) {
              vkMetaCache.set(targetUrl, meta);
            }
          }
        }

        if (meta && meta.totalBytes > 0) {
          const { totalBytes, contentType: headCt, resolvedMediaUrl } = meta;
          targetUrl = resolvedMediaUrl;
          const isTsSeg =
            /\.(ts|m4s|aac)(\?|$)/i.test(parsedTarget.pathname) ||
            headCt.includes('mp2t');
          if (req.method === 'HEAD') {
            clearTimeout(timeoutId);
            return new Response(null, {
              status: 200,
              headers: {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Private-Network': 'true',
                'Access-Control-Expose-Headers':
                  'Content-Length, Content-Range, Accept-Ranges, Content-Type',
                'Content-Type': isTsSeg
                  ? headCt || 'video/mp2t'
                  : headCt || 'video/mp4',
                'Content-Length': String(totalBytes),
                'Accept-Ranges': 'bytes',
                'Cache-Control': 'public, max-age=60',
              },
            });
          }
          const rangeMatch = rangeHeader.match(/bytes=(\d+)-(\d*)/i);

          const streamAbort = new AbortController();
          if (req.signal) {
            if (req.signal.aborted) {
              streamAbort.abort();
            } else {
              req.signal.addEventListener(
                'abort',
                () => streamAbort.abort(),
                { once: true }
              );
            }
          }

          let activeMediaUrl = resolvedMediaUrl;
          let midStreamHealPromise = null;
          const fetchClampedSlice = async (s, e) => {
            if (
              probedFirst64k &&
              s === 0 &&
              e - s + 1 <= probedFirst64k.byteLength
            ) {
              return probedFirst64k.subarray(0, e - s + 1);
            }
            for (let attempt = 0; attempt < 5; attempt++) {
              if (streamAbort.signal.aborted) {
                throw new Error('Client aborted');
              }
              const sliceTimeoutMs =
                attempt === 0 ? 5500 : attempt === 1 ? 8000 : 13000;
              try {
                const sr = await fetchVkRangeHttp1(
                  activeMediaUrl,
                  s,
                  e,
                  {
                    'User-Agent': effectiveUa,
                    Referer: refererHeader,
                    Origin: originHeader,
                    Accept: '*/*',
                  },
                  sliceTimeoutMs,
                  streamAbort.signal
                );
                if (
                  (sr.status === 200 || sr.status === 206) &&
                  sr.body.byteLength === e - s + 1
                ) {
                  return new Uint8Array(sr.body);
                }
                if (sr.status === 400 || sr.status === 403 || sr.status === 410) {
                  vkMetaCache.delete(originalTargetUrl);
                  vkMetaCache.delete(activeMediaUrl);
                  if (vkParam && !midStreamHealPromise) {
                    midStreamHealPromise = refreshVkSignedTargetUrl(
                      vkParam,
                      vkQualityParam,
                      originalTargetUrl,
                      effectiveUa,
                      true
                    )
                      .then((freshUrl) => {
                        if (freshUrl) {
                          activeMediaUrl = freshUrl;
                          const refreshedMeta = {
                            totalBytes,
                            contentType: headCt || 'video/mp4',
                            resolvedMediaUrl: freshUrl,
                            ts: Date.now(),
                          };
                          vkMetaCache.set(originalTargetUrl, refreshedMeta);
                          vkMetaCache.set(freshUrl, refreshedMeta);
                        }
                      })
                      .finally(() => {
                        midStreamHealPromise = null;
                      });
                  }
                  if (midStreamHealPromise) {
                    await midStreamHealPromise;
                  }
                }
              } catch {
                if (streamAbort.signal.aborted) throw new Error('Client aborted');
                await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
              }
            }
            throw new Error('VK slice mismatch');
          };

          const winCfg = resolveVkStreamWindowConfig({
            isServerless: IS_SERVERLESS_RUNTIME,
            isTsSeg,
            hasRange: Boolean(rangeMatch),
            totalBytes,
          });

          const createLazyWindowStream = (
            fromByte,
            toByte,
            maxConc = winCfg.maxConc,
            maxLookahead = winCfg.maxLookahead
          ) =>
            createBackpressuredSliceStream({
              startByte: fromByte,
              endByte: toByte,
              firstSliceBytes: 65536,
              sliceBytes: winCfg.sliceBytes,
              fetchSlice: fetchClampedSlice,
              maxConc,
              maxLookahead,
              abortController: streamAbort,
            });

          // Instant RAM hit from QNAP 4 MB moov head cache (0.5ms TTFB, 0 VK sockets!)
          const readyHead =
            (headCacheHit?.buf ? headCacheHit : null) ||
            (!IS_SERVERLESS_RUNTIME ? getVkHeadCacheEntry(resolvedMediaUrl) : null);
          if (readyHead?.buf && readyHead.buf.byteLength > 0 && !isTsSeg) {
            const maxWindowHead = winCfg.maxWindow;
            const sHead = rangeMatch ? Number(rangeMatch[1]) : 0;
            if (sHead < readyHead.buf.byteLength) {
              const reqEndHead =
                rangeMatch && rangeMatch[2]
                  ? Number(rangeMatch[2])
                  : sHead + maxWindowHead - 1;
              const eHead = Math.min(
                reqEndHead,
                sHead + maxWindowHead - 1,
                totalBytes - 1
              );
              const rangeLenHead = eHead - sHead + 1;
              const isFull200Head = !rangeMatch && eHead === totalBytes - 1;
              const headHeaders = {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Private-Network': 'true',
                'Access-Control-Expose-Headers':
                  'Content-Length, Content-Range, Accept-Ranges, Content-Type',
                'Content-Type': sanitizeProxyContentType(headCt, 'video/mp4'),
                'X-Content-Type-Options': 'nosniff',
                'Content-Security-Policy': 'sandbox',
                ...(isFull200Head
                  ? {}
                  : { 'Content-Range': `bytes ${sHead}-${eHead}/${totalBytes}` }),
                'Content-Length': String(rangeLenHead),
                'Accept-Ranges': 'bytes',
                'Cache-Control': 'public, max-age=60',
              };
              // Case 1: entire requested range fits inside RAM head buffer -> return synchronously!
              if (eHead < readyHead.buf.byteLength) {
                clearTimeout(timeoutId);
                return new Response(readyHead.buf.subarray(sHead, eHead + 1), {
                  status: isFull200Head ? 200 : 206,
                  headers: headHeaders,
                });
              }
              // Case 2: starts inside RAM head (e.g. bytes=0-) -> emit all 4 MB instantly from RAM,
              // and lazily open parallel VK slices past 4 MB ONLY if client keeps pulling past moov!
              clearTimeout(timeoutId);
              const ramPrefix = readyHead.buf.subarray(sHead);
              const tailStart = readyHead.buf.byteLength;
              let prefixSent = false;
              let tailReader = null;
              const hybridStream = new ReadableStream({
                async pull(ctrl) {
                  if (!prefixSent) {
                    prefixSent = true;
                    // Emit in 256 KB chunks so LG TV can parse & abort as soon as moov finishes
                    ctrl.enqueue(ramPrefix);
                    return;
                  }
                  if (streamAbort.signal.aborted) {
                    ctrl.close();
                    return;
                  }
                  if (!tailReader) {
                    const tailStream = await createLazyWindowStream(
                      tailStart,
                      eHead,
                      winCfg.maxConc,
                      winCfg.maxLookahead
                    );
                    tailReader = tailStream.getReader();
                  }
                  const { done, value } = await tailReader.read();
                  if (done) {
                    ctrl.close();
                  } else {
                    ctrl.enqueue(value);
                  }
                },
                cancel() {
                  streamAbort.abort();
                  if (tailReader) {
                    tailReader.cancel().catch(() => {});
                  }
                },
              });
              return new Response(hybridStream, {
                status: isFull200Head ? 200 : 206,
                headers: headHeaders,
              });
            }
          }

          // Tiny explicit range (<= 64KB, e.g. ftyp/metadata probe): single direct fetch with zero slice overhead.
          // Ranges > 64KB (128KB-512KB Chromium MultiBufferDataSource moov/seek chunks) ALWAYS use parallel slices!
          if (rangeMatch && rangeMatch[2]) {
            const s = Number(rangeMatch[1]);
            const e = Number(rangeMatch[2]);
            if (e >= s && e - s + 1 <= 64 * 1024) {
              clearTimeout(timeoutId);
              if (probedFirst64k && s === 0 && e < probedFirst64k.byteLength) {
                return new Response(probedFirst64k.subarray(0, e + 1), {
                  status: 206,
                  headers: {
                    'Access-Control-Allow-Origin': '*',
                    'Access-Control-Allow-Private-Network': 'true',
                    'Access-Control-Expose-Headers':
                      'Content-Length, Content-Range, Accept-Ranges, Content-Type',
                    'Content-Type': sanitizeProxyContentType(
                      headCt,
                      isTsSeg ? 'video/mp2t' : 'video/mp4'
                    ),
                    'X-Content-Type-Options': 'nosniff',
                    'Content-Security-Policy': 'sandbox',
                    'Content-Range': `bytes ${s}-${e}/${totalBytes}`,
                    'Content-Length': String(e - s + 1),
                    'Accept-Ranges': 'bytes',
                    'Cache-Control': 'public, max-age=60',
                  },
                });
              }
              const singleCtrl = new AbortController();
              const singleTimer = setTimeout(() => singleCtrl.abort(), 8000);
              try {
                const { res: sr } = await fetchSafeUpstream(
                  resolvedMediaUrl,
                  {
                    method: 'GET',
                    headers: {
                      'User-Agent': effectiveUa,
                      Referer: refererHeader,
                      Origin: originHeader,
                      Accept: '*/*',
                      Range: `bytes=${s}-${e}`,
                    },
                    signal: singleCtrl.signal,
                  },
                  reqHost
                );
                clearTimeout(singleTimer);
                if (sr.ok || sr.status === 206) {
                  return new Response(sr.body, {
                    status: 206,
                    headers: {
                      'Access-Control-Allow-Origin': '*',
                      'Access-Control-Allow-Private-Network': 'true',
                      'Access-Control-Expose-Headers':
                        'Content-Length, Content-Range, Accept-Ranges, Content-Type',
                      'Content-Type': sanitizeProxyContentType(
                        headCt,
                        isTsSeg ? 'video/mp2t' : 'video/mp4'
                      ),
                      'X-Content-Type-Options': 'nosniff',
                      'Content-Security-Policy': 'sandbox',
                      'Content-Range': `bytes ${s}-${e}/${totalBytes}`,
                      'Content-Length': String(e - s + 1),
                      'Accept-Ranges': 'bytes',
                      'Cache-Control': 'public, max-age=60',
                    },
                  });
                }
              } catch {
                clearTimeout(singleTimer);
              }
            }
          }

          if (isTsSeg && !rangeMatch && totalBytes <= 25 * 1024 * 1024) {
            clearTimeout(timeoutId);
            const stream = await createLazyWindowStream(0, totalBytes - 1, 16, 24);
            return new Response(stream, {
              status: 200,
              headers: {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Private-Network': 'true',
                'Access-Control-Expose-Headers':
                  'Content-Length, Content-Type, Accept-Ranges',
                'Content-Type': headCt || 'video/mp2t',
                'Content-Length': String(totalBytes),
                'Accept-Ranges': 'bytes',
                'Cache-Control': 'public, max-age=60',
              },
            });
          }

          // Progressive MP4 / WebM or explicit Range request: stream chunks via instant-TTFB ReadableStream
          const maxWindow = winCfg.maxWindow;
          const startByte = rangeMatch ? Number(rangeMatch[1]) : 0;
          if (startByte >= totalBytes) {
            return new Response(null, {
              status: 416,
              headers: {
                'Access-Control-Allow-Origin': '*',
                'Content-Range': `bytes */${totalBytes}`,
              },
            });
          }
          const requestedEnd =
            rangeMatch && rangeMatch[2]
              ? Number(rangeMatch[2])
              : startByte + maxWindow - 1;
          const endByte = Math.min(
            requestedEnd,
            startByte + maxWindow - 1,
            totalBytes - 1
          );
          const rangeLen = endByte - startByte + 1;
          clearTimeout(timeoutId);
          const rawStream = await createLazyWindowStream(
            startByte,
            endByte,
            winCfg.maxConc,
            winCfg.maxLookahead
          );
          // Passively tee bytes 0..4 MB into QNAP RAM head cache as they flow to the TV (zero extra sockets!)
          let stream = rawStream;
          if (
            !IS_SERVERLESS_RUNTIME &&
            !isTsSeg &&
            startByte === 0 &&
            !readyHead
          ) {
            const capTarget = Math.min(totalBytes, VK_HEAD_CACHE_BYTES);
            const teeBuf = new Uint8Array(capTarget);
            let teeOffset = 0;
            let teeSaved = false;
            const saveTeeIfReady = () => {
              if (teeSaved || teeOffset < 65536) return;
              teeSaved = true;
              const finalBuf =
                teeOffset === capTarget ? teeBuf : teeBuf.subarray(0, teeOffset);
              storeVkHeadCacheBuffer(
                [stableVkHeadKey || originalTargetUrl],
                finalBuf,
                totalBytes,
                headCt,
                resolvedMediaUrl
              );
            };
            const reader = rawStream.getReader();
            stream = new ReadableStream({
              async pull(ctrl) {
                const { done, value } = await reader.read();
                if (done) {
                  saveTeeIfReady();
                  ctrl.close();
                  return;
                }
                if (!teeSaved && teeOffset < capTarget) {
                  const copyLen = Math.min(value.byteLength, capTarget - teeOffset);
                  teeBuf.set(value.subarray(0, copyLen), teeOffset);
                  teeOffset += copyLen;
                  if (teeOffset >= capTarget) {
                    saveTeeIfReady();
                  }
                }
                ctrl.enqueue(value);
              },
              cancel() {
                saveTeeIfReady();
                streamAbort.abort();
                reader.cancel().catch(() => {});
              },
            });
          }
          const isFull200Response = !rangeMatch && endByte === totalBytes - 1;
          return new Response(stream, {
            status: isFull200Response ? 200 : 206,
            headers: {
              'Access-Control-Allow-Origin': '*',
              'Access-Control-Allow-Private-Network': 'true',
              'Access-Control-Expose-Headers':
                'Content-Length, Content-Range, Accept-Ranges, Content-Type',
              'Content-Type': isTsSeg
                ? headCt || 'video/mp2t'
                : headCt || 'video/mp4',
              ...(isFull200Response
                ? {}
                : { 'Content-Range': `bytes ${startByte}-${endByte}/${totalBytes}` }),
              'Content-Length': String(rangeLen),
              'Accept-Ranges': 'bytes',
              'Cache-Control': 'public, max-age=60',
            },
          });
        }
      } catch {
        if (req.signal?.aborted) {
          clearTimeout(timeoutId);
          return new Response(null, {
            status: 499,
            headers: { 'Access-Control-Allow-Origin': '*' },
          });
        }
        // Fall through to standard fetch below
      }
    }

    // On persistent local Node/QNAP server, warm HostingRadio / Streamr Icecast sessions 2x with hssuid cookie to skip 15-30s pre-roll ads
    const isDirectAdProneRadioIcecast =
      skipAd &&
      !IS_SERVERLESS_RUNTIME &&
      !rawMode &&
      /(?:^|\.)(?:hostingradio\.ru|streamr\.ru)$/i.test(parsedTarget.hostname) &&
      !/\.(?:m3u8?|ts|m4s|mp4|aac|jpg|jpeg|png|webp|vtt|srt)(\?|$)/i.test(
        parsedTarget.pathname
      );

    if (isDirectAdProneRadioIcecast) {
      for (let warmIdx = 0; warmIdx < 2; warmIdx++) {
        const warmCtrl = new AbortController();
        const warmTimer = setTimeout(() => warmCtrl.abort(), 1400);
        try {
          const warmCookie = getRadioSkipAdCookieHeader(targetUrl);
          const warmWrap = await fetchSafeUpstream(
            targetUrl,
            {
              method: 'GET',
              headers: {
                'User-Agent': effectiveUa,
                Referer: refererHeader,
                Origin: originHeader,
                Accept: '*/*',
                ...(warmCookie ? { Cookie: warmCookie } : {}),
              },
              signal: warmCtrl.signal,
            },
            reqHost
          );
          saveRadioSkipAdCookies(targetUrl, warmWrap.res.headers);
          if (warmWrap.res.body) {
            const warmReader = warmWrap.res.body.getReader();
            await warmReader.read().catch(() => {});
            await warmReader.cancel().catch(() => {});
          }
        } catch {
          // ignore warmup abort
        } finally {
          clearTimeout(warmTimer);
          warmCtrl.abort();
        }
      }
    }

    const activeRadioCookie = skipAd ? getRadioSkipAdCookieHeader(targetUrl) : '';
    const upWrap = await fetchSafeUpstream(
      targetUrl,
      {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: {
          'User-Agent': effectiveUa,
          Referer: refererHeader,
          Origin: originHeader,
          Accept: '*/*',
          ...(activeRadioCookie ? { Cookie: activeRadioCookie } : {}),
          ...(rangeHeader ? { Range: rangeHeader } : {}),
        },
        signal: controller.signal,
      },
      reqHost
    );
    let upstreamRes = upWrap.res;
    let resolvedUpstreamFinalUrl = upWrap.finalUrl;
    if (skipAd) {
      saveRadioSkipAdCookies(resolvedUpstreamFinalUrl || targetUrl, upstreamRes.headers);
    }

    if (
      !upstreamRes.ok &&
      (vkParam || vmParam) &&
      (upstreamRes.status === 400 ||
        upstreamRes.status === 403 ||
        upstreamRes.status === 410)
    ) {
      const healedUrl = vkParam
        ? await refreshVkSignedTargetUrl(
            vkParam,
            vkQualityParam,
            targetUrl,
            effectiveUa,
            true
          )
        : await refreshVidmolyTargetUrl(vmParam, targetUrl, effectiveUa);
      if (healedUrl && healedUrl !== targetUrl) {
        targetUrl = healedUrl;
        parsedTarget = new URL(targetUrl);
        const healedWrap = await fetchSafeUpstream(
          targetUrl,
          {
            method: req.method === 'HEAD' ? 'HEAD' : 'GET',
            headers: {
              'User-Agent': effectiveUa,
              Referer: refererHeader,
              Origin: originHeader,
              Accept: '*/*',
              ...(rangeHeader ? { Range: rangeHeader } : {}),
            },
            signal: controller.signal,
          },
          reqHost
        );
        upstreamRes = healedWrap.res;
        resolvedUpstreamFinalUrl = healedWrap.finalUrl;
      }
    }

    clearTimeout(timeoutId);

    if (!upstreamRes.ok) {
      return new Response(`Upstream error ${upstreamRes.status}`, {
        status: upstreamRes.status,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }

    const finalUrl = upstreamRes.url || resolvedUpstreamFinalUrl || targetUrl;
    if (isDisallowedProxyTarget(new URL(finalUrl), reqHost)) {
      return new Response('Forbidden proxy redirect target', {
        status: 403,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }
    if (isBlockedUpstreamSlateUrl(finalUrl)) {
      return new Response('Blocked upstream promo slate rejected', {
        status: 410,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }
    const contentType = (
      upstreamRes.headers.get('content-type') || ''
    ).toLowerCase();

    const isPls =
      contentType.includes('scpls') || /\.pls(\?|$)/i.test(finalUrl);
    const isM3u8 =
      contentType.includes('mpegurl') ||
      contentType.includes('m3u') ||
      /\.m3u8?(\?|$)/i.test(finalUrl);

    const extraParams = `${
      customRef ? `&ref=${encodeURIComponent(customRef)}` : ''
    }${customUa ? `&ua=${encodeURIComponent(customUa)}` : ''}${
      vkParam ? `&vk=${encodeURIComponent(vkParam)}` : ''
    }${vmParam ? `&vm=${encodeURIComponent(vmParam)}` : ''}${
      skipAd ? '&skipAd=1' : ''
    }${wantOrigAudio ? '&orig=1' : ''}`;

    const buildProxyUrl = (rawUri) => {
      try {
        const resolved = new URL(rawUri.trim(), finalUrl).toString();
        return `/api/tv-proxy?url=${encodeURIComponent(resolved)}${extraParams}`;
      } catch {
        return rawUri;
      }
    };

    if (rawMode) {
      const text = await upstreamRes.text();
      return new Response(text, {
        status: 200,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': contentType.includes('json')
            ? 'application/json; charset=utf-8'
            : 'text/plain; charset=utf-8',
          'Cache-Control': 'no-cache, no-store',
        },
      });
    }

    if (isPls) {
      const text = await upstreamRes.text();
      const fileMatch = text.match(/^File\d+=(https?:\/\/[^\r\n]+)/im);
      if (fileMatch?.[1]) {
        return new Response(null, {
          status: 302,
          headers: {
            'Access-Control-Allow-Origin': '*',
            Location: buildProxyUrl(fileMatch[1].trim()),
          },
        });
      }
    }

    if (isM3u8) {
      let text = await upstreamRes.text();

      // Automatic HLS Radio Pre-Roll Ad-Skipper (HostingRadio / EMGSound a<digits>_<hex>.ts segments):
      // Cycles the hlssid + hssuid cookie session up to 4x until clean live l0_*.ts segments appear.
      if (
        skipAd &&
        /(?:hostingradio\.ru|emgsound\.ru)/i.test(finalUrl)
      ) {
        if (text.includes('#EXT-X-STREAM-INF')) {
          for (let cycle = 0; cycle < 4; cycle++) {
            const subRel = text
              .split(/\r?\n/)
              .map((l) => l.trim())
              .find((l) => l && !l.startsWith('#'));
            if (!subRel) break;
            try {
              const subUrl = new URL(subRel, finalUrl).toString();
              const cHeader = getRadioSkipAdCookieHeader(finalUrl);
              const subWrap = await fetchSafeUpstream(
                subUrl,
                {
                  headers: {
                    'User-Agent': effectiveUa,
                    ...(cHeader ? { Cookie: cHeader } : {}),
                  },
                },
                reqHost
              );
              saveRadioSkipAdCookies(finalUrl, subWrap.res.headers);
              const subTxt = await subWrap.res.text();
              if (!HOSTINGRADIO_AD_SEG_RX.test(subTxt)) {
                break;
              }
              const nextCookie = getRadioSkipAdCookieHeader(finalUrl);
              const nextMaster = await fetchSafeUpstream(
                targetUrl,
                {
                  headers: {
                    'User-Agent': effectiveUa,
                    ...(nextCookie ? { Cookie: nextCookie } : {}),
                  },
                },
                reqHost
              );
              saveRadioSkipAdCookies(finalUrl, nextMaster.res.headers);
              if (nextMaster.res.ok) {
                text = await nextMaster.res.text();
              }
            } catch {
              break;
            }
          }
        } else if (HOSTINGRADIO_AD_SEG_RX.test(text)) {
          const masterUrl = finalUrl.replace(
            /\/\d+\/playlist\.m3u8.*$/i,
            '/playlist.m3u8'
          );
          for (let cycle = 0; cycle < 4; cycle++) {
            try {
              const cHeader = getRadioSkipAdCookieHeader(finalUrl);
              const mWrap = await fetchSafeUpstream(
                masterUrl,
                {
                  headers: {
                    'User-Agent': effectiveUa,
                    ...(cHeader ? { Cookie: cHeader } : {}),
                  },
                },
                reqHost
              );
              saveRadioSkipAdCookies(finalUrl, mWrap.res.headers);
              const mTxt = await mWrap.res.text();
              const freshSubRel = mTxt
                .split(/\r?\n/)
                .map((l) => l.trim())
                .find((l) => l && !l.startsWith('#'));
              if (!freshSubRel) break;
              const freshSubUrl = new URL(freshSubRel, masterUrl).toString();
              const sWrap = await fetchSafeUpstream(
                freshSubUrl,
                {
                  headers: {
                    'User-Agent': effectiveUa,
                    ...(getRadioSkipAdCookieHeader(finalUrl)
                      ? { Cookie: getRadioSkipAdCookieHeader(finalUrl) }
                      : {}),
                  },
                },
                reqHost
              );
              saveRadioSkipAdCookies(finalUrl, sWrap.res.headers);
              const sTxt = await sWrap.res.text();
              if (!HOSTINGRADIO_AD_SEG_RX.test(sTxt)) {
                text = sTxt;
                break;
              }
            } catch {
              break;
            }
          }
        }
      }

      if (!text.includes('#EXT-X-')) {
        const firstStreamLine = text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => /^https?:\/\//i.test(l));
        if (firstStreamLine && !/\.m3u8(\?|$)/i.test(firstStreamLine)) {
          return new Response(null, {
            status: 302,
            headers: {
              'Access-Control-Allow-Origin': '*',
              Location: buildProxyUrl(firstStreamLine),
            },
          });
        }
      }

      const hasSegmentOrVariant = (m3uText) =>
        m3uText
          .split(/\r?\n/)
          .some((l) => {
            const t = l.trim();
            return (t && !t.startsWith('#')) || /URI="[^"]+"/i.test(t);
          });
      if (text.includes('#EXT-X-') && !hasSegmentOrVariant(text)) {
        await new Promise((r) => setTimeout(r, 450));
        try {
          const retryWrap = await fetchSafeUpstream(
            targetUrl,
            {
              method: 'GET',
              headers: {
                'User-Agent':
                  customUa ||
                  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                Referer: refererHeader,
                Origin: originHeader,
                Accept: '*/*',
              },
            },
            reqHost
          );
          const retryRes = retryWrap.res;
          if (retryRes.ok) {
            text = await retryRes.text();
          }
        } catch {
          // ignore retry error
        }
        if (!hasSegmentOrVariant(text)) {
          return new Response('Upstream HLS playlist has 0 active segments', {
            status: 503,
            headers: {
              'Access-Control-Allow-Origin': '*',
              'Content-Type': 'text/plain; charset=utf-8',
              'Cache-Control': 'no-cache, no-store',
            },
          });
        }
      }

      const rawSplitLines = text.split(/\r?\n/);
      const rawLines = [];
      let skipNextUriLine = false;
      for (const line of rawSplitLines) {
        const t = line.trim();
        if (skipNextUriLine && t && !t.startsWith('#')) {
          skipNextUriLine = false;
          continue;
        }
        if (
          t.startsWith('#EXT-X-MEDIA:') &&
          (t.includes('GROUP-ID="failover-') ||
            /TYPE=(SUBTITLES|CLOSED-CAPTIONS)/i.test(t))
        ) {
          continue;
        }
        if (
          t.startsWith('#EXT-X-STREAM-INF:') &&
          t.includes('AUDIO="failover-')
        ) {
          skipNextUriLine = true;
          continue;
        }
        rawLines.push(line);
      }
      const isOriginalHlsAudioMediaLine = (l) => {
        const t = l.trim();
        if (!t.startsWith('#EXT-X-MEDIA:') || !/TYPE=AUDIO/i.test(t)) {
          return false;
        }
        if (/русский\s*\/\s*original/i.test(t)) return false;
        if (
          /LANGUAGE="(?:en|eng|fr|fra|fre|es|spa|de|deu|ger|it|ita|pt|por|ko|kor|ja|jpn|tr|tur|ro|ron|rum|zh|chi|zho|pl|pol|sv|swe|da|dan|no|nor|fi|fin|nl|nld|dut|cs|ces|cze|hu|hun|el|ell|gre|hi|hin|ar|ara|th|tha)(?:-[a-z0-9]+)?"/i.test(
            t
          )
        ) {
          return true;
        }
        return /NAME="[^"]*(?:\beng|\borig|\benglish|\boriginal|\bv\.?o\.?|\bfra|\bfre|\bspa|\bdeu|\bger|\bita|\bpor|\bkor|\bjpn|\btur|\bron|\brum|оригинал|француз|испанск|немецк|итальян|португал|корейск|японск|турецк|китайск|польск|шведск|датск|норвеж|румынск|субтитр)[^"]*"/i.test(
          t
        );
      };
      const audioLinesCount = rawLines.filter(
        (l) =>
          l.trim().startsWith('#EXT-X-MEDIA:') && /TYPE=AUDIO/i.test(l)
      ).length;
      const useExplicitAudioIdx =
        !wantOrigAudio && requestedAudioIdx >= 0 && requestedAudioIdx < audioLinesCount;
      const hasOriginalAudioTrack = rawLines.some(isOriginalHlsAudioMediaLine);
      let promotedOriginalAudio = false;
      let currentAudioLineIdx = 0;

      const rewrittenLines = rawLines.map((line) => {
        let currentLine = line;
        const trimmed = currentLine.trim();
        if (!trimmed) return currentLine;
        if (
          (useExplicitAudioIdx || hasOriginalAudioTrack) &&
          trimmed.startsWith('#EXT-X-MEDIA:') &&
          /TYPE=AUDIO/i.test(trimmed)
        ) {
          const thisAudioIdx = currentAudioLineIdx++;
          const shouldPromote = useExplicitAudioIdx
            ? thisAudioIdx === requestedAudioIdx
            : !promotedOriginalAudio && isOriginalHlsAudioMediaLine(trimmed);
          if (shouldPromote) {
            promotedOriginalAudio = true;
            currentLine = currentLine
              .replace(/DEFAULT=NO/gi, 'DEFAULT=YES')
              .replace(/AUTOSELECT=NO/gi, 'AUTOSELECT=YES');
          } else {
            currentLine = currentLine
              .replace(/DEFAULT=YES/gi, 'DEFAULT=NO')
              .replace(/AUTOSELECT=YES/gi, 'AUTOSELECT=NO');
          }
        }
        if (trimmed.startsWith('#EXT-X-STREAM-INF:')) {
          currentLine = currentLine
            .replace(/,?\s*SUBTITLES="[^"]*"/gi, '')
            .replace(/,?\s*CLOSED-CAPTIONS="[^"]*"/gi, '');
        }
        if (trimmed.startsWith('#')) {
          return currentLine.replace(/URI="([^"]+)"/gi, (_m, uri) => {
            return `URI="${buildProxyUrl(uri)}"`;
          });
        }
        // Resolve HTTPS binary video segments directly unless the CDN enforces User-Agent / IP signature binding (e.g. VK Video okcdn.ru / vkuser.net).
        const isHeavySegment = /\.(ts|m4s|mp4|mkv|webm|aac)(\?|$)/i.test(
          trimmed
        );
        if (isHeavySegment) {
          try {
            const resolvedSegUrl = new URL(trimmed, finalUrl).toString();
            const requiresSignedProxy =
              /(okcdn\.ru|vkuser\.net|vkuservideo\.net|mycdn\.me|rtbcdn\.ru|rutube\.ru|vmget\.online|vmpx\.online|vmnow\.online|vmeas\.cloud|vidmoly|interkh\.com|[?&]hu=|[?&]fckz2=|srcAg|srcIp|asn=)/i.test(
                resolvedSegUrl
              );
            if (resolvedSegUrl.startsWith('https://') && !requiresSignedProxy) {
              return resolvedSegUrl;
            }
          } catch {
            // fall through to proxy URL
          }
        }
        return buildProxyUrl(trimmed);
      });

      let rewritten = rewrittenLines.join('\n');
      if (rewrittenLines.some((l) => l.trim().startsWith('#EXT-X-STREAM-INF:'))) {
        const headerLines = [];
        const variantPairs = [];
        for (let i = 0; i < rewrittenLines.length; i++) {
          const ln = rewrittenLines[i];
          const tr = ln.trim();
          if (tr.startsWith('#EXT-X-STREAM-INF:')) {
            let uriLine = '';
            while (i + 1 < rewrittenLines.length) {
              const nextLn = rewrittenLines[i + 1];
              const nextTr = nextLn.trim();
              i++;
              if (!nextTr) continue;
              uriLine = nextLn;
              break;
            }
            if (uriLine) {
              const resMatch = tr.match(/RESOLUTION=(\d+)x(\d+)/i);
              const bwMatch = tr.match(/(?:^|,)BANDWIDTH=(\d+)/i);
              const w = resMatch ? Number(resMatch[1]) : 0;
              const h = resMatch ? Number(resMatch[2]) : 0;
              const width = w && h ? Math.max(w, h) : w;
              const height = w && h ? Math.min(w, h) : h;
              const bandwidth = bwMatch ? Number(bwMatch[1]) : 0;
              variantPairs.push({
                infLine: ln,
                uriLine,
                width,
                height,
                bandwidth,
              });
            } else {
              headerLines.push(ln);
            }
          } else {
            headerLines.push(ln);
          }
        }
        if (variantPairs.length > 1) {
          variantPairs.sort(
            (a, b) => b.height - a.height || b.bandwidth - a.bandwidth
          );
          const hdVariants = variantPairs.filter(
            (p) => p.height >= 720 || p.width >= 1200
          );
          const selectedVariants = keepAllQualities
            ? variantPairs
            : hdVariants.length > 0
              ? hdVariants
              : [variantPairs[0]];
          rewritten = [
            ...headerLines,
            ...selectedVariants.flatMap((p) => [p.infLine, p.uriLine]),
          ].join('\n');
        }
      }

      // QNAP-only instant channel-zap pre-warm: as soon as a live iEdem .m3u8 is fetched,
      // start warming the initial live-edge .ts segment's first 192 KB burst in the background
      // so hls.js receives frame #1 in ~1-50 ms when it requests the segment 40 ms later (0 Netlify cost).
      if (
        !IS_SERVERLESS_RUNTIME &&
        /(?:rossteleccom\.net|iedem\.com|\/iptv\/)/i.test(finalUrl)
      ) {
        const prewarmSegUrl = pickLivePrewarmSegmentUrl(text, finalUrl);
        if (prewarmSegUrl) {
          prewarmLiveTsFirstChunk(prewarmSegUrl, {
            'User-Agent': effectiveUa,
            Referer: refererHeader,
            Origin: originHeader,
            Accept: '*/*',
          });
        }
      }

      const acceptEnc = req.headers.get('accept-encoding') || '';
      if (rewritten.length > 32768 && /\bgzip\b/i.test(acceptEnc)) {
        const compressed = gzipSync(Buffer.from(rewritten, 'utf8'));
        return new Response(compressed, {
          status: 200,
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Private-Network': 'true',
            'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
            'Content-Encoding': 'gzip',
            'Cache-Control': 'no-cache, no-store',
          },
        });
      }

      return new Response(rewritten, {
        status: 200,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Private-Network': 'true',
          'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
          'Cache-Control': 'no-cache, no-store',
        },
      });
    }

    // Pipe plain HTTP streams (Mixed Content) AND signed-IP/CORS-restricted CDNs (vkuser.net / okcdn.ru / vmpx.online); other HTTPS streams use 302 redirect.
    const mustPipeSignedHttps =
      /(okcdn\.ru|vkuser\.net|vkuservideo\.net|mycdn\.me|vmget\.online|vmpx\.online|vmnow\.online|vmeas\.cloud|vidmoly|interkh\.com|[?&]hu=|[?&]fckz2=|srcAg=|srcIp=|asn=)/i.test(
        finalUrl
      );
    const upLen = upstreamRes.headers.get('content-length');
    const isLiveAudioStream =
      contentType.startsWith('audio/') ||
      contentType.includes('ogg') ||
      contentType.includes('aac') ||
      (!upLen && /\.(?:mp3|aac|aacp|ogg|opus)(\?|$)/i.test(finalUrl));
    if (
      finalUrl.startsWith('http://') ||
      mustPipeSignedHttps ||
      (isDirectAdProneRadioIcecast && isLiveAudioStream)
    ) {
      const pipeHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers':
          'Content-Length, Content-Range, Accept-Ranges, Content-Type',
        'Content-Type': sanitizeProxyContentType(
          contentType,
          isLiveAudioStream ? 'audio/mpeg' : 'video/mp2t'
        ),
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': 'sandbox',
        'Cache-Control': isLiveAudioStream
          ? 'no-cache, no-store, must-revalidate'
          : 'public, max-age=15',
      };
      if (isLiveAudioStream) {
        pipeHeaders['CDN-Cache-Control'] = 'no-store';
      }
      const upRange = upstreamRes.headers.get('content-range');
      const upAccept = upstreamRes.headers.get('accept-ranges');
      if (upLen) pipeHeaders['Content-Length'] = upLen;
      if (upRange) pipeHeaders['Content-Range'] = upRange;
      if (upAccept) pipeHeaders['Accept-Ranges'] = upAccept;
      return new Response(upstreamRes.body, {
        status: upstreamRes.status,
        headers: pipeHeaders,
      });
    }

    try {
      upstreamRes.body?.cancel();
    } catch {
      // ignore body cancel errors before redirect
    }

    return new Response(null, {
      status: 302,
      headers: {
        'Access-Control-Allow-Origin': '*',
        Location: finalUrl,
        'Cache-Control': isLiveAudioStream
          ? 'no-cache, no-store, must-revalidate'
          : 'public, max-age=30',
        ...(isLiveAudioStream ? { 'CDN-Cache-Control': 'no-store' } : {}),
      },
    });
  } catch (err) {
    return new Response(
      `Proxy error: ${err instanceof Error ? err.message : 'Unknown'}`,
      {
        status: 502,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'text/plain; charset=utf-8',
        },
      }
    );
  }
};

