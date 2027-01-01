import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import {
  handleFileListRequest,
  ensureFileListTrackerIpUnlocked,
  getHardwareAccelSummary,
} from '../src/server/filelistServer.ts';
import { handleYouTubeRequest } from '../src/server/youtubeServer.ts';
import { handleAudioZonesRequest } from '../src/server/audioZonesServer.ts';
import { handleMusicLibraryRequest } from '../src/server/musicLibraryServer.ts';
import { handleRemoteControlRequest } from '../src/server/remoteControlServer.ts';
import {
  getRequestPublicOrigin,
  invokeWebHandlerOnNodeHttp,
} from './nodeHttpAdapter.ts';
// @ts-ignore — canonical Web Fetch Netlify functions reused natively on QNAP (0 MB Netlify egress)
import tvProxyHandler from '../netlify/functions/tv-proxy.mjs';
// @ts-ignore
import tvEpgHandler from '../netlify/functions/tv-epg.mjs';
// @ts-ignore
import { warmLiveEpgFeedsForCountries } from '../netlify/functions/_epgUtils.mjs';
// @ts-ignore
import tvEpgArchiveHandler from '../netlify/functions/tv-epg-archive.mjs';
// @ts-ignore
import radioMetaHandler from '../netlify/functions/radio-meta.mjs';
// @ts-ignore
import iedemVodHandler from '../netlify/functions/iedem-vod.mjs';
// @ts-ignore
import { handler as vodStreamHandler } from '../netlify/functions/vod-stream.mjs';
// @ts-ignore
import vodShareHandler from '../netlify/functions/vod-share.mjs';

const PORT = Number(process.env.PORT || 8769);
const HOST = '0.0.0.0';
const TORRENT_CACHE_DIR = '/tmp/aether-torrents';
const DIST_DIR = path.resolve(process.cwd(), 'dist');
const CLOUD_API_ORIGIN = (process.env.FILMIO_CLOUD_API_ORIGIN || 'https://filmio.my').replace(/\/+$/, '');
const MAX_CACHE_GB = Math.max(2, Number(process.env.FILMIO_MAX_CACHE_GB || 100));
const MAX_CACHE_BYTES = MAX_CACHE_GB * 1024 * 1024 * 1024;
const HLS_MAX_AGE_MS = 45 * 60 * 1000;
const TORRENT_IDLE_PRUNE_AGE_MS = 12 * 60 * 60 * 1000;
const startedAt = Date.now();

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.aac': 'audio/aac',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function setCorsHeaders(res: http.ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

function getDirSizeBytes(targetPath: string): number {
  try {
    const stat = fs.statSync(targetPath);
    if (!stat.isDirectory()) return stat.size;
    let total = 0;
    for (const entry of fs.readdirSync(targetPath)) {
      total += getDirSizeBytes(path.join(targetPath, entry));
    }
    return total;
  } catch {
    return 0;
  }
}

function cleanupTorrentCache(): void {
  try {
    if (!fs.existsSync(TORRENT_CACHE_DIR)) return;
    const now = Date.now();
    const entries = fs.readdirSync(TORRENT_CACHE_DIR);
    const remaining: Array<{ fullPath: string; mtimeMs: number; size: number }> = [];
    let totalBytes = 0;

    for (const name of entries) {
      const fullPath = path.join(TORRENT_CACHE_DIR, name);
      try {
        const stat = fs.statSync(fullPath);
        if (name.startsWith('hls_') && now - stat.mtimeMs > HLS_MAX_AGE_MS) {
          fs.rmSync(fullPath, { recursive: true, force: true });
          continue;
        }
        const size = getDirSizeBytes(fullPath);
        totalBytes += size;
        remaining.push({ fullPath, mtimeMs: stat.mtimeMs, size });
      } catch {
        // ignore transient file races
      }
    }

    if (totalBytes > MAX_CACHE_BYTES) {
      remaining.sort((a, b) => a.mtimeMs - b.mtimeMs);
      for (const item of remaining) {
        if (totalBytes <= MAX_CACHE_BYTES * 0.75) break;
        if (now - item.mtimeMs < TORRENT_IDLE_PRUNE_AGE_MS && totalBytes < MAX_CACHE_BYTES * 1.1) {
          continue;
        }
        try {
          fs.rmSync(item.fullPath, { recursive: true, force: true });
          totalBytes -= item.size;
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore cleanup errors
  }
}

async function registerCloudBridgeOnce(): Promise<void> {
  const publicDomain = (process.env.RAILWAY_PUBLIC_DOMAIN || '').trim();
  const rawBridgeUrl =
    (process.env.FILMIO_BRIDGE_URL || '').trim() ||
    (publicDomain ? `https://${publicDomain}` : '');
  if (!rawBridgeUrl.startsWith('https://')) return;
  try {
    const res = await fetch(`${CLOUD_API_ORIGIN}/api/tv-bridge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bridgeUrl: rawBridgeUrl }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      console.log(`[FilmioStream] Registered cloud bridge: ${rawBridgeUrl}`);
    }
  } catch (err) {
    console.warn(
      '[FilmioStream] Bridge sync skipped:',
      err instanceof Error ? err.message : String(err)
    );
  }
}

function serveMsxStartJson(req: http.IncomingMessage, res: http.ServerResponse): void {
  const origin = getRequestPublicOrigin(req, PORT);
  const payload = {
    name: 'Filmio',
    version: '1.1.0',
    parameter: `content:${origin}/msx/start.json`,
    action: `link:${origin}/tv`,
    headline: 'Filmio',
    icon: 'msx-blue:play-circle-filled',
    image: `${origin}/msx/logo.png`,
    launcher: {
      type: 'default',
      title: 'Filmio',
      icon: 'blank',
      image: `${origin}/msx/logo.png`,
      color: 'msx-black',
    },
    template: {
      type: 'separate',
      layout: '0,0,4,3',
      color: 'msx-glass',
    },
    items: [
      {
        title: 'Filmio',
        titleFooter: 'QNAP Local 4K • Seriale, TV Live & Muzică',
        image: `${origin}/msx/logo.png`,
        imageFiller: 'height-center',
        color: 'msx-black',
        action: `link:${origin}/tv`,
      },
    ],
  };
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload, null, 2));
}

async function proxyCloudApiRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  rawUrl: string
): Promise<void> {
  const targetUrl = `${CLOUD_API_ORIGIN}${rawUrl}`;
  const fwdHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.headers)) {
    const lk = k.toLowerCase();
    if (
      lk === 'host' ||
      lk === 'connection' ||
      lk === 'content-length' ||
      lk === 'accept-encoding' ||
      lk === 'origin' ||
      lk === 'referer'
    ) {
      continue;
    }
    if (typeof v === 'string') fwdHeaders[k] = v;
    else if (Array.isArray(v)) fwdHeaders[k] = v.join(', ');
  }

  let bodyBuf: Buffer | undefined;
  if (req.method && !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    bodyBuf = Buffer.concat(chunks);
  }

  const upstream = await fetch(targetUrl, {
    method: req.method || 'GET',
    headers: fwdHeaders,
    body: bodyBuf && bodyBuf.length > 0 ? new Uint8Array(bodyBuf) : undefined,
    redirect: 'follow',
  });

  const respHeaders: Record<string, string> = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': '*',
  };
  upstream.headers.forEach((val, key) => {
    const lk = key.toLowerCase();
    if (
      lk === 'transfer-encoding' ||
      lk === 'content-encoding' ||
      lk === 'content-length' ||
      lk === 'connection' ||
      lk.startsWith('access-control-')
    ) {
      return;
    }
    respHeaders[key] = val;
  });

  res.writeHead(upstream.status, respHeaders);
  if (req.method === 'HEAD' || !upstream.body) {
    res.end();
    return;
  }
  const nodeStream = Readable.fromWeb(upstream.body as any);
  nodeStream.on('error', () => {
    if (!res.writableEnded) res.end();
  });
  nodeStream.pipe(res);
}

const COMPRESSIBLE_EXTS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.webmanifest',
  '.svg',
  '.txt',
  '.xml',
]);
const staticGzipCache = new Map<string, { mtimeMs: number; gz: Buffer }>();

function tryServeStaticApp(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  pathname: string
): boolean {
  if (!fs.existsSync(DIST_DIR)) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;

  let decodedPath = pathname;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return false;
  }
  const cleanRel = decodedPath.replace(/^\/+/, '');
  let filePath = cleanRel ? path.resolve(DIST_DIR, cleanRel) : path.join(DIST_DIR, 'index.html');
  if (!filePath.startsWith(DIST_DIR)) return false;

  // Smart TVs (LG webOS / Samsung Tizen / MSX) aggressively cache index.html across QNAP deploys.
  // Self-unregister any stale Service Worker on Smart TVs and map stale /assets/index-*.js or style-*.css
  // hashes directly to the current live bundle so the TV NEVER freezes on the Filmio splash screen!
  if (decodedPath === '/sw.js') {
    const ua = String(req.headers['user-agent'] || '');
    const isSmartTvUa = /Web0S|WebOS|NetCast|SmartTV|SMART-TV|Tizen|Large Screen|MSX/i.test(ua);
    if (isSmartTvUa) {
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      });
      res.end(
        "self.addEventListener('install',function(){self.skipWaiting()});self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(k){return Promise.all(k.map(function(n){return caches.delete(n)}))}).then(function(){return self.registration.unregister()}))});"
      );
      return true;
    }
  }

  let isStaleAssetFallback = false;
  if ((!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) && decodedPath.startsWith('/assets/')) {
    const assetsDir = path.join(DIST_DIR, 'assets');
    if (fs.existsSync(assetsDir)) {
      const files = fs.readdirSync(assetsDir);
      if (decodedPath.endsWith('.js')) {
        const currentJs = files.find((f) => f.startsWith('index-') && f.endsWith('.js'));
        if (currentJs) {
          filePath = path.join(assetsDir, currentJs);
          isStaleAssetFallback = true;
        }
      } else if (decodedPath.endsWith('.css')) {
        const currentCss = files.find((f) => f.startsWith('style-') && f.endsWith('.css'));
        if (currentCss) {
          filePath = path.join(assetsDir, currentCss);
          isStaleAssetFallback = true;
        }
      }
    }
  }

  let isFallbackIndex = false;
  const lowerPathname = pathname.toLowerCase();
  const isHiFiRoute = lowerPathname === '/hifi' || lowerPathname.startsWith('/hifi/');
  const isRemoteRoute = lowerPathname === '/remote' || lowerPathname.startsWith('/remote/');
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // Only SPA-fallback for routes without a file extension (e.g. /, /tv, /radio, /hifi, /remote)
    if (path.extname(cleanRel)) return false;
    const hifiIndexPath = path.join(DIST_DIR, 'hifi', 'index.html');
    const remoteIndexPath = path.join(DIST_DIR, 'remote', 'index.html');
    if (isHiFiRoute && fs.existsSync(hifiIndexPath)) {
      filePath = hifiIndexPath;
    } else if (isRemoteRoute && fs.existsSync(remoteIndexPath)) {
      filePath = remoteIndexPath;
    } else {
      filePath = path.join(DIST_DIR, 'index.html');
    }
    isFallbackIndex = true;
    if (!fs.existsSync(filePath)) return false;
  }

  const isHiFiIndex =
    isFallbackIndex && isHiFiRoute && path.basename(path.dirname(filePath)) !== 'hifi';
  const isRemoteIndex =
    isFallbackIndex && isRemoteRoute && path.basename(path.dirname(filePath)) !== 'remote';
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_BY_EXT[ext] || 'application/octet-stream';
  const stat = fs.statSync(filePath);
  const cacheControl =
    !isFallbackIndex && !isStaleAssetFallback && pathname.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'no-store, no-cache, must-revalidate';

  const readServedBuffer = (): Buffer => {
    const raw = fs.readFileSync(filePath);
    if (isRemoteIndex) {
      const html = raw
        .toString('utf8')
        .replace('href="/manifest.webmanifest"', 'href="/remote-manifest.webmanifest"')
        .replace(/href="\/apple-touch-icon\.png"/g, 'href="/icons/remote-180.png"')
        .replace(/href="\/favicon\.ico"/g, 'href="/icons/remote-192.png"')
        .replace(/href="\/icons\/favicon-32x32\.png"/g, 'href="/icons/remote-192.png"')
        .replace(/href="\/icons\/favicon\.svg"/g, 'href="/icons/remote-favicon.svg"')
        .replace(/href="\/icons\/icon-192\.png"/g, 'href="/icons/remote-192.png"')
        .replace(/href="\/icons\/icon-512\.png"/g, 'href="/icons/remote-512.png"')
        .replace(/content="\/icons\/icon-512\.png"/g, 'content="/icons/remote-512.png"')
        .replace(/content="\/icons\/icon-192\.png"/g, 'content="/icons/remote-192.png"')
        .replace(/src="\/icons\/icon-192\.svg"/g, 'src="/icons/remote-favicon.svg"')
        .replace(/content="#080b12"/g, 'content="#000000"')
        .replace(/content="Filmio"/g, 'content="Filmio Remote"')
        .replace('<title>Filmio</title>', '<title>Filmio Remote</title>');
      return Buffer.from(html, 'utf8');
    }
    if (!isHiFiIndex) return raw;
    const html = raw
      .toString('utf8')
      .replace('href="/manifest.webmanifest"', 'href="/hifi-manifest.webmanifest"')
      .replace(/href="\/apple-touch-icon\.png"/g, 'href="/icons/hifi-180.png"')
      .replace(/href="\/favicon\.ico"/g, 'href="/icons/hifi-192.png"')
      .replace(/href="\/icons\/favicon-32x32\.png"/g, 'href="/icons/hifi-192.png"')
      .replace(/href="\/icons\/favicon\.svg"/g, 'href="/icons/hifi-favicon.svg"')
      .replace(/href="\/icons\/icon-192\.png"/g, 'href="/icons/hifi-192.png"')
      .replace(/href="\/icons\/icon-512\.png"/g, 'href="/icons/hifi-512.png"')
      .replace(/content="\/icons\/icon-512\.png"/g, 'content="/icons/hifi-512.png"')
      .replace(/content="\/icons\/icon-192\.png"/g, 'content="/icons/hifi-192.png"')
      .replace(/src="\/icons\/icon-192\.svg"/g, 'src="/icons/hifi-192.svg"')
      .replace(/content="#080b12"/g, 'content="#090704"')
      .replace(/content="Filmio"/g, 'content="Filmio Hi-Fi"')
      .replace('<title>Filmio</title>', '<title>Filmio Hi-Fi</title>');
    return Buffer.from(html, 'utf8');
  };

  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const canGzip =
    COMPRESSIBLE_EXTS.has(ext) &&
    stat.size >= 1024 &&
    /\bgzip\b/i.test(acceptEncoding);

  if (canGzip) {
    const cacheKey = isRemoteIndex
      ? `${filePath}#remote`
      : isHiFiIndex
        ? `${filePath}#hifi`
        : filePath;
    let cached = staticGzipCache.get(cacheKey);
    if (!cached || cached.mtimeMs !== stat.mtimeMs) {
      const raw = readServedBuffer();
      cached = {
        mtimeMs: stat.mtimeMs,
        gz: zlib.gzipSync(raw, { level: 6 }),
      };
      staticGzipCache.set(cacheKey, cached);
    }
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Encoding': 'gzip',
      Vary: 'Accept-Encoding',
      'Content-Length': String(cached.gz.length),
      'Cache-Control': cacheControl,
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    res.end(cached.gz);
    return true;
  }

  if (isHiFiIndex || isRemoteIndex) {
    const buf = readServedBuffer();
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': String(buf.length),
      'Cache-Control': cacheControl,
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    res.end(buf);
    return true;
  }

  // Full HTTP 206 Range support for static media assets (mandatory for iOS/iPadOS Safari AVPlayer)
  const rangeHeader = String(req.headers.range || '');
  if (rangeHeader && /^bytes=/i.test(rangeHeader) && stat.size > 0) {
    const parts = rangeHeader.replace(/^bytes=/i, '').split(',')[0].trim().split('-');
    const startRaw = parts[0] ? parseInt(parts[0], 10) : 0;
    const endRaw = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    const start = Number.isFinite(startRaw) ? Math.max(0, startRaw) : 0;
    const end = Number.isFinite(endRaw)
      ? Math.min(stat.size - 1, Math.max(start, endRaw))
      : stat.size - 1;
    if (start >= stat.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return true;
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Type': mime,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(chunkSize),
      'Cache-Control': cacheControl,
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return true;
  }

  res.writeHead(200, {
    'Content-Type': mime,
    'Accept-Ranges': 'bytes',
    'Content-Length': String(stat.size),
    'Cache-Control': cacheControl,
  });
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  fs.createReadStream(filePath).pipe(res);
  return true;
}

const handleRequest = async (
  req: http.IncomingMessage,
  res: http.ServerResponse
) => {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const rawUrl = req.url || '/';
  let pathname = '/';
  try {
    pathname = new URL(rawUrl, 'http://localhost').pathname;
  } catch {
    pathname = rawUrl.split('?')[0] || '/';
  }

  try {
    if (pathname === '/health') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(
        JSON.stringify({
          ok: true,
          service: 'filmio-stream',
          node: process.env.FILMIO_NODE_NAME || process.env.RAILWAY_REGION || 'local',
          maxCacheGb: MAX_CACHE_GB,
          fullEpisodeCache: process.env.FILMIO_FULL_EPISODE_CACHE === '1',
          hwAccel: getHardwareAccelSummary(),
          nativeTvProxy: true,
          nativeRoutes: ['tv-proxy', 'tv-epg', 'tv-epg-archive', 'radio-meta', 'iedem-vod', 'audio-zones', 'music-library'],
          hasLocalWebUi: fs.existsSync(path.join(DIST_DIR, 'index.html')),
          uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
        })
      );
      return;
    }

    if (pathname === '/api/tv-log') {
      console.log(`[SMART-TV-LOG] ${rawUrl}`);
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('ok');
      return;
    }

    if (
      pathname === '/msx/start.json' ||
      pathname === '/start.json' ||
      pathname === '/tv/start.json' ||
      pathname === '/tv/msx/start.json'
    ) {
      serveMsxStartJson(req, res);
      return;
    }

    if (pathname.startsWith('/api/filelist')) {
      const handled = await handleFileListRequest(req, res);
      if (handled) return;
    }

    if (pathname.startsWith('/api/youtube')) {
      const handled = await handleYouTubeRequest(req, res);
      if (handled) return;
    }

    if (pathname.startsWith('/api/audio-zones')) {
      const handled = await handleAudioZonesRequest(req, res);
      if (handled) return;
    }

    if (pathname.startsWith('/api/music-library')) {
      const handled = await handleMusicLibraryRequest(req, res);
      if (handled) return;
    }

    if (pathname.startsWith('/api/remote')) {
      const handled = await handleRemoteControlRequest(req, res);
      if (handled) return;
    }

    if (pathname === '/api/tv-proxy') {
      await invokeWebHandlerOnNodeHttp(req, res, tvProxyHandler, {
        urlPath: rawUrl,
        defaultPort: PORT,
        extraHeaders: { 'X-Filmio-Proxy': 'qnap-local' },
      });
      return;
    }

    if (pathname === '/api/tv-epg') {
      await invokeWebHandlerOnNodeHttp(req, res, tvEpgHandler, {
        urlPath: rawUrl,
        defaultPort: PORT,
        extraHeaders: { 'X-Filmio-Runtime': 'qnap-local' },
      });
      return;
    }

    if (pathname === '/api/tv-epg-archive') {
      await invokeWebHandlerOnNodeHttp(req, res, tvEpgArchiveHandler, {
        urlPath: rawUrl,
        defaultPort: PORT,
        extraHeaders: { 'X-Filmio-Runtime': 'qnap-local' },
      });
      return;
    }

    if (pathname === '/api/radio-meta') {
      await invokeWebHandlerOnNodeHttp(req, res, radioMetaHandler, {
        urlPath: rawUrl,
        defaultPort: PORT,
        extraHeaders: { 'X-Filmio-Runtime': 'qnap-local' },
      });
      return;
    }

    if (pathname === '/api/vod-share' && process.env.FILMIO_LOCAL_VOD_SHARE === '1') {
      await invokeWebHandlerOnNodeHttp(req, res, vodShareHandler, {
        urlPath: rawUrl,
        defaultPort: PORT,
        extraHeaders: { 'X-Filmio-Runtime': 'local-share-test' },
      });
      return;
    }

    if (pathname === '/api/iedem-vod') {
      await invokeWebHandlerOnNodeHttp(req, res, iedemVodHandler, {
        urlPath: rawUrl,
        defaultPort: PORT,
        extraHeaders: { 'X-Filmio-Runtime': 'qnap-local' },
      });
      return;
    }

    if (pathname === '/api/vod-stream') {
      const reqOrigin = String(req.headers.origin || '').toLowerCase();
      // Keep 501 only for cross-origin filmio.my requests (filmio.my calls Netlify directly for metadata JSON)
      if (reqOrigin.includes('filmio.my')) {
        res.writeHead(501, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(
          JSON.stringify({
            ok: false,
            error: 'Route handled by Filmio frontend/Netlify',
          })
        );
        return;
      }
      // Run /api/vod-stream NATIVELY on QNAP (0ms Netlify round-trip, warm VK playlists in RAM,
      // single residential-IP VK signing + background 4 MB moov head pre-warm!).
      const parsedVodUrl = new URL(rawUrl, `http://127.0.0.1:${PORT}`);
      const queryStringParameters: Record<string, string> = {};
      parsedVodUrl.searchParams.forEach((val, key) => {
        queryStringParameters[key] = val;
      });
      const flatHeaders: Record<string, string> = {};
      for (const [hk, hv] of Object.entries(req.headers)) {
        if (typeof hv === 'string') flatHeaders[hk.toLowerCase()] = hv;
        else if (Array.isArray(hv)) flatHeaders[hk.toLowerCase()] = hv.join(', ');
      }
      const vodRes = await vodStreamHandler({
        httpMethod: (req.method || 'GET').toUpperCase(),
        headers: flatHeaders,
        queryStringParameters,
      });
      const statusCode = Number(vodRes?.statusCode || 200);
      const outHdrs: Record<string, string> = {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Filmio-Runtime': 'qnap-local',
        ...(vodRes?.headers || {}),
      };
      res.writeHead(statusCode, outHdrs);
      res.end(typeof vodRes?.body === 'string' ? vodRes.body : '');
      return;
    }

    if (pathname.startsWith('/api/')) {
      const reqOrigin = String(req.headers.origin || '').toLowerCase();
      // If called cross-origin from https://filmio.my for /api/vod-stream, return 501 so filmio.my uses Netlify directly.
      if (pathname.startsWith('/api/vod-stream') && reqOrigin.includes('filmio.my')) {
        res.writeHead(501, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(
          JSON.stringify({
            ok: false,
            error: 'Route handled by Filmio frontend/Netlify',
          })
        );
        return;
      }
      // For local LAN clients (LG TV on http://192.168.2.92:8769/tv), proxy sync/proxy/VOD routes to https://filmio.my
      await proxyCloudApiRequest(req, res, rawUrl);
      return;
    }

    if (tryServeStaticApp(req, res, pathname)) {
      return;
    }

    if (pathname === '/') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(
        JSON.stringify({
          ok: true,
          service: 'filmio-stream',
          node: process.env.FILMIO_NODE_NAME || 'local',
          maxCacheGb: MAX_CACHE_GB,
          hwAccel: getHardwareAccelSummary(),
          uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
        })
      );
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Not found' }));
  } catch (err) {
    console.error('[FilmioStream] Unhandled request error:', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          ok: false,
          error: err instanceof Error ? err.message : 'Internal server error',
        })
      );
    } else if (!res.writableEnded) {
      res.end();
    }
  }
};

const server = http.createServer(handleRequest);

// Prevent Node 22/24's default 5-minute requestTimeout from dropping long 4K streams.
server.requestTimeout = 0;
server.timeout = 0;
server.headersTimeout = 60_000;
server.keepAliveTimeout = 65_000;

let httpsServer: https.Server | null = null;
const TLS_CERT_PATH = (process.env.FILMIO_TLS_CERT || '').trim();
const TLS_KEY_PATH = (process.env.FILMIO_TLS_KEY || '').trim();
const HTTPS_PORT = Number(process.env.FILMIO_HTTPS_PORT || 8443);

if (
  TLS_CERT_PATH &&
  TLS_KEY_PATH &&
  fs.existsSync(TLS_CERT_PATH) &&
  fs.existsSync(TLS_KEY_PATH)
) {
  try {
    httpsServer = https.createServer(
      {
        cert: fs.readFileSync(TLS_CERT_PATH),
        key: fs.readFileSync(TLS_KEY_PATH),
      },
      handleRequest
    );
    httpsServer.requestTimeout = 0;
    httpsServer.timeout = 0;
    httpsServer.headersTimeout = 60_000;
    httpsServer.keepAliveTimeout = 65_000;
  } catch (err) {
    console.warn(
      '[FilmioStream] Failed to initialize native HTTPS server:',
      err instanceof Error ? err.message : String(err)
    );
    httpsServer = null;
  }
}

const cleanupInterval = setInterval(cleanupTorrentCache, 15 * 60 * 1000);
cleanupInterval.unref();

server.listen(PORT, HOST, () => {
  console.log(
    `[FilmioStream] Listening on http://${HOST}:${PORT} (node=${process.env.FILMIO_NODE_NAME || 'local'}, maxCache=${MAX_CACHE_GB}GB, hwAccel=${getHardwareAccelSummary()}, localUI=${fs.existsSync(path.join(DIST_DIR, 'index.html'))})`
  );
  if (httpsServer) {
    httpsServer.listen(HTTPS_PORT, HOST, () => {
      console.log(
        `[FilmioStream] Native HTTPS listening on https://${HOST}:${HTTPS_PORT} (cert=${path.basename(TLS_CERT_PATH)})`
      );
    });
  }
  ensureFileListTrackerIpUnlocked(true)
    .then((unlocked) => {
      console.log(`[FilmioStream] FileList tracker IP unlock: ${unlocked ? 'OK' : 'pending'}`);
    })
    .catch((err) => {
      console.warn(
        '[FilmioStream] FileList IP unlock warning:',
        err instanceof Error ? err.message : String(err)
      );
    });
  void registerCloudBridgeOnce();
  // Pre-warm RU + RO live EPG into QNAP RAM & SSD cache 2s after boot (and refresh every 25m) so /api/tv-epg responds in <5ms
  const warmEpg = () => {
    warmLiveEpgFeedsForCountries(['RU', 'RO'])
      .then(() => {
        console.log('[FilmioStream] EPG warm cache ready (RU + RO)');
      })
      .catch(() => {});
  };
  const epgBootTimer = setTimeout(warmEpg, 2000);
  if (typeof epgBootTimer.unref === 'function') epgBootTimer.unref();
  const epgRefreshTimer = setInterval(warmEpg, 25 * 60 * 1000);
  if (typeof epgRefreshTimer.unref === 'function') epgRefreshTimer.unref();
});

function shutdown(signal: string): void {
  console.log(`[FilmioStream] Received ${signal}, shutting down...`);
  clearInterval(cleanupInterval);
  try {
    httpsServer?.close();
  } catch {
    // ignore
  }
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 4000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
