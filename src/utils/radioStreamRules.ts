/**
 * Pure rules & browser helpers for eliminating Russian radio pre-roll ads
 * (HostingRadio / EMG / RMG / Streamr Icecast & HLS ad-stitcher servers).
 */

export interface UpgradedRadioStreamResult {
  url: string;
  fallbackUrl: string | null;
  upgraded: boolean;
  isAdProneHost: boolean;
}

const AD_PRONE_HOST_REGEX =
  /(?:^|\.)(?:hostingradio\.ru|streamr\.ru|emgsound\.ru|101\.ru)$/i;

const HOSTINGRADIO_HLS_AD_SEG_REGEX = /\ba\d+_[0-9a-f]+\.(?:ts|aac)(?:\?|$)/i;
const HOSTINGRADIO_HLS_LIVE_SEG_REGEX = /\bl\d+_[0-9a-f]+\.(?:ts|aac)(?:\?|$)/i;

/**
 * Checks whether a stream URL belongs to a Russian streaming host known
 * to inject 15-30s pre-roll ads on initial HTTP/HLS connect.
 */
export function isAdProneRussianRadioHost(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return AD_PRONE_HOST_REGEX.test(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Checks whether an HLS media playlist contains HostingRadio / RMG pre-roll
 * ad segments (named `a<digits>_<hex>.ts` or `.aac`).
 */
export function containsHostingRadioAdSegments(m3u8Text: string): boolean {
  if (!m3u8Text) return false;
  return m3u8Text
    .split(/\r?\n/)
    .some((line) => HOSTINGRADIO_HLS_AD_SEG_REGEX.test(line.trim()));
}

/**
 * Checks whether an HLS media playlist contains clean live HostingRadio / EMGSound
 * segments (`l0_<hex>.ts` / `.aac`) and zero ad segments.
 */
export function hasOnlyCleanHostingRadioSegments(m3u8Text: string): boolean {
  if (!m3u8Text || containsHostingRadioAdSegments(m3u8Text)) return false;
  return m3u8Text
    .split(/\r?\n/)
    .some((line) => HOSTINGRADIO_HLS_LIVE_SEG_REGEX.test(line.trim()));
}

/**
 * Extracts the first non-comment URI line from an HLS master playlist.
 */
export function extractFirstHlsMediaPlaylistUri(m3u8Text: string): string | null {
  if (!m3u8Text) return null;
  const line = m3u8Text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => Boolean(l && !l.startsWith('#')));
  return line || null;
}

/**
 * Upgrades known Russian Icecast pre-roll streams (hostingradio.ru / streamr.ru)
 * to their live-verified, CORS+Credentials-enabled official HTTPS HLS endpoints
 * (`emgsound.ru` / `hls-01-*.hostingradio.ru`), which either start ad-free directly
 * or allow deterministic pre-roll ad-segment skipping before audio playback starts.
 */
export function upgradeRussianAdPrerollStreamUrl(
  rawUrl: string
): UpgradedRadioStreamResult {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { url: '', fallbackUrl: null, upgraded: false, isAdProneHost: false };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      url: trimmed,
      fallbackUrl: null,
      upgraded: false,
      isAdProneHost: false,
    };
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.toLowerCase();
  const isAdProneHost = AD_PRONE_HOST_REGEX.test(host);

  // Already an HLS playlist -> keep as-is
  if (/\.m3u8?$/i.test(path)) {
    return { url: trimmed, fallbackUrl: null, upgraded: false, isAdProneHost };
  }

  let upgradedUrl: string | null = null;

  // 1. Europa Plus (EMG)
  if (
    /^(?:ep\d+|emgregion)\.hostingradio\.ru$/i.test(host) &&
    /europaplus|ep\d+/i.test(path)
  ) {
    upgradedUrl = 'https://hls-02-europaplus.emgsound.ru/11/playlist.m3u8';
  } else if (
    /^ep\d+server\.streamr\.ru$/i.test(host) ||
    (host.endsWith('.streamr.ru') && /^\/ep\d+/i.test(path))
  ) {
    upgradedUrl = 'https://hls-02-europaplus.emgsound.ru/11/playlist.m3u8';
  }
  // 2. Retro FM (EMG)
  else if (
    (/^retro(?:server)?\.(?:streamr|hostingradio)\.ru$/i.test(host) &&
      /retro/i.test(path)) ||
    (host === 'emgregion.hostingradio.ru' && /retro/i.test(path))
  ) {
    upgradedUrl = 'https://hls-01-retro.emgsound.ru/12/playlist.m3u8';
  }
  // 3. Dorognoe Radio (EMG)
  else if (
    /^dorognoe\.(?:hostingradio|streamr)\.ru$/i.test(host) &&
    /dorognoe/i.test(path)
  ) {
    upgradedUrl = 'https://hls-01-dorognoe.emgsound.ru/15/playlist.m3u8';
  }
  // 4. Radio 7 na semi kholmakh (EMG)
  else if (
    /^radio7(?:server)?\.(?:streamr|hostingradio)\.ru$/i.test(host) &&
    /radio7/i.test(path)
  ) {
    upgradedUrl = 'https://hls-01-radio7.emgsound.ru/13/playlist.m3u8';
  }
  // 5. Russkoe Radio (RMG)
  else if (
    /^rusradio\.hostingradio\.ru$/i.test(host) &&
    /^\/rusradio(?:\d+)?\.(?:aacp|mp3)$/i.test(path)
  ) {
    upgradedUrl = 'https://hls-01-rusradio.hostingradio.ru/rusradio/playlist.m3u8';
  }
  // 6. DFM Main & DFM Subchannels (RMG: disc90, dfmrusdance, dfmclub, dfmdeep)
  else if (
    /^dfm\.hostingradio\.ru$/i.test(host) &&
    /^\/dfm(?:\d+)?\.(?:aacp|mp3)$/i.test(path)
  ) {
    upgradedUrl = 'https://hls-01-dfm.hostingradio.ru/dfm/playlist.m3u8';
  } else if (/^dfm-([a-z0-9]+)\.hostingradio\.ru$/i.test(host)) {
    const slugMatch = host.match(/^dfm-([a-z0-9]+)\.hostingradio\.ru$/i);
    const slug = slugMatch?.[1]?.toLowerCase() || '';
    if (
      slug &&
      ['disc90', 'dfmrusdance', 'dfmclub', 'dfmdeep', 'popdance', 'pioneer', 'dfmremixes'].includes(
        slug
      )
    ) {
      upgradedUrl = `https://hls-01-dfm.hostingradio.ru/${slug}/playlist.m3u8`;
    }
  }
  // 7. Hit FM (RMG)
  else if (
    /^hitfm\.hostingradio\.ru$/i.test(host) &&
    /^\/hitfm(?:\d+)?\.(?:aacp|mp3)$/i.test(path)
  ) {
    upgradedUrl = 'https://hls-01-hitfm.hostingradio.ru/hitfm/playlist.m3u8';
  }
  // 8. Radio Maximum (RMG)
  else if (
    /^maximum\.hostingradio\.ru$/i.test(host) &&
    /^\/maximum(?:\d+)?\.(?:aacp|mp3)$/i.test(path)
  ) {
    upgradedUrl = 'https://hls-01-maximum.hostingradio.ru/maximum/playlist.m3u8';
  }
  // 9. Radio Monte Carlo RU (RMG)
  else if (
    /^montecarlo\.hostingradio\.ru$/i.test(host) &&
    /^\/montecarlo(?:\d+)?\.(?:aacp|mp3)$/i.test(path)
  ) {
    upgradedUrl = 'https://hls-01-montecarlo.hostingradio.ru/montecarlo/playlist.m3u8';
  }
  // 10. Radio Shanson
  else if (
    /^chanson\.hostingradio\.ru$/i.test(host) &&
    /^\/chanson(?:\d+)?\.(?:aacp|mp3)$/i.test(path)
  ) {
    upgradedUrl = 'https://hls-01-chanson.hostingradio.ru/chanson/playlist.m3u8';
  }
  // 11. Radio Record (main, rus, sd90)
  else if (/^radiorecord\.hostingradio\.ru$/i.test(host)) {
    if (/^\/rr_main\d*\.(?:aacp|mp3)$/i.test(path)) {
      upgradedUrl = 'https://hls-01-radiorecord.hostingradio.ru/record/playlist.m3u8';
    } else if (/^\/rus\d*\.(?:aacp|mp3)$/i.test(path)) {
      upgradedUrl = 'https://hls-01-radiorecord.hostingradio.ru/record-rus/playlist.m3u8';
    } else if (/^\/sd90(?:_\d+)?\.(?:aacp|mp3)$/i.test(path)) {
      upgradedUrl = 'https://hls-01-radiorecord.hostingradio.ru/record-sd90/playlist.m3u8';
    }
  }

  if (upgradedUrl) {
    return {
      url: upgradedUrl,
      fallbackUrl: trimmed,
      upgraded: true,
      isAdProneHost: true,
    };
  }

  return {
    url: trimmed,
    fallbackUrl: null,
    upgraded: false,
    isAdProneHost,
  };
}

/**
 * Browser-native HLS pre-roll skipper for HostingRadio / EMGSound playlists.
 * Because `*.hostingradio.ru` and `*.emgsound.ru` send `Access-Control-Allow-Credentials: true`,
 * cycling the master -> media playlist up to 4 times with `credentials: 'include'` advances
 * the server's `hssuid` pre-roll counter in ~350ms and returns the clean `hlssid` media playlist
 * containing only live `l0_*.ts` segments (zero `a\d+_*.ts` pre-roll ads!).
 */
export async function resolveAdFreeHlsPlaylistInBrowser(
  masterUrl: string,
  fetchFn: typeof fetch = fetch,
  maxCycles = 4
): Promise<string> {
  if (!masterUrl || !isAdProneRussianRadioHost(masterUrl)) {
    return masterUrl;
  }

  let lastSubUrl = masterUrl;
  for (let cycle = 0; cycle < maxCycles; cycle++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3200);
    try {
      const masterRes = await fetchFn(masterUrl, {
        credentials: 'include',
        cache: 'no-store',
        signal: ctrl.signal,
      });
      if (!masterRes.ok) return lastSubUrl;
      const masterTxt = await masterRes.text();
      if (!masterTxt.includes('#EXT-X-STREAM-INF')) {
        if (!containsHostingRadioAdSegments(masterTxt)) {
          return masterRes.url || masterUrl;
        }
        continue;
      }

      const subRel = extractFirstHlsMediaPlaylistUri(masterTxt);
      if (!subRel) return masterUrl;
      const subUrl = new URL(subRel, masterRes.url || masterUrl).toString();
      lastSubUrl = subUrl;

      const subRes = await fetchFn(subUrl, {
        credentials: 'include',
        cache: 'no-store',
        signal: ctrl.signal,
      });
      if (!subRes.ok) continue;
      const subTxt = await subRes.text();
      if (!containsHostingRadioAdSegments(subTxt)) {
        return subUrl;
      }
    } catch {
      return lastSubUrl;
    } finally {
      clearTimeout(timer);
    }
  }

  return lastSubUrl;
}
