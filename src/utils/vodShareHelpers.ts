export interface SharedVodScope {
  mode: 'full' | 'season' | 'episode';
  season?: number;
  episode?: number;
}

export interface SharedVodItemSnapshot {
  id: string;
  imdbId?: string;
  kpId?: string;
  iedemFid?: number;
  name: string;
  nameOriginal?: string;
  type: 'movie' | 'series';
  poster?: string;
  background?: string;
  description?: string;
  releaseInfo?: string;
  year?: string;
  runtime?: string;
  imdbRating?: string;
  ratingKinopoisk?: string;
  country?: string;
  genres?: string[];
}

export interface SharedVodPreview {
  name: string;
  type: 'movie' | 'series';
  year?: string;
  releaseInfo?: string;
  poster?: string;
  background?: string;
  runtime?: string;
  imdbRating?: string;
  ratingKinopoisk?: string;
  scope?: SharedVodScope;
  allowDownload?: boolean;
  allowSearch?: boolean;
}

export interface SharedVodAdminSummary {
  token: string;
  shareUrl: string;
  itemId: string;
  itemName: string;
  itemType: 'movie' | 'series';
  poster?: string;
  scope: SharedVodScope;
  allowDownload: boolean;
  allowSearch: boolean;
  note?: string;
  createdAt: number;
  expiresAt: number;
  viewsCount: number;
  revokedAt?: number | null;
}

export const PUBLIC_FILMIO_SHARE_ORIGIN = 'https://filmio.my';

export function extractShareTokenFromLocation(
  pathname: string,
  search = ''
): string | null {
  const cleanPath = String(pathname || '').trim();
  const pathMatch = cleanPath.match(/^\/share\/([a-zA-Z0-9_-]{6,32})\/?$/);
  if (pathMatch) {
    return pathMatch[1].toLowerCase();
  }
  if (search) {
    try {
      const params = new URLSearchParams(search);
      const qTok = String(params.get('share') || '').trim().toLowerCase();
      if (/^[a-z0-9_-]{6,32}$/.test(qTok)) {
        return qTok;
      }
    } catch {
      // ignore invalid search string
    }
  }
  return null;
}

export function isPrivateLanHost(hostname: string): boolean {
  const h = String(hostname || '').trim().toLowerCase();
  return (
    !h ||
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h.startsWith('192.168.') ||
    h.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    h.endsWith('.local')
  );
}

export function buildPublicShareUrl(token: string, currentOrigin?: string): string {
  const cleanTok = String(token || '').trim().toLowerCase();
  if (!cleanTok) return `${PUBLIC_FILMIO_SHARE_ORIGIN}/share/`;
  if (currentOrigin) {
    try {
      const parsed = new URL(currentOrigin);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        !isPrivateLanHost(parsed.hostname) &&
        !parsed.hostname.toLowerCase().startsWith('remote.') &&
        !parsed.hostname.toLowerCase().startsWith('hifi.')
      ) {
        return `${parsed.origin}/share/${encodeURIComponent(cleanTok)}`;
      }
    } catch {
      // fallback to canonical filmio.my
    }
  }
  return `${PUBLIC_FILMIO_SHARE_ORIGIN}/share/${encodeURIComponent(cleanTok)}`;
}

export function formatShareTtlLabel(ttlHours: number): string {
  const h = Math.max(1, Math.round(ttlHours));
  if (h < 24) return `${h} ore`;
  if (h === 24) return '24 ore';
  const days = Math.round(h / 24);
  return days === 1 ? '1 zi' : `${days} zile`;
}

export function formatShareRemainingLabel(expiresAt: number, nowMs = Date.now()): string {
  const diffMs = expiresAt - nowMs;
  if (diffMs <= 0) return 'Expirat';
  const hours = Math.ceil(diffMs / (60 * 60 * 1000));
  if (hours <= 24) return `Expiră în ${hours}h`;
  const days = Math.ceil(hours / 24);
  return `Expiră în ${days} zile`;
}

export function formatShareInviteMessage(params: {
  title: string;
  year?: string;
  shareUrl: string;
  pin: string;
  ttlHours?: number;
  scope?: SharedVodScope;
}): string {
  const yearSuffix = params.year ? ` (${String(params.year).slice(0, 4)})` : '';
  const scopeNote =
    params.scope?.mode === 'episode' && params.scope.season && params.scope.episode
      ? ` — Sezonul ${params.scope.season}, Ep. ${params.scope.episode}`
      : params.scope?.mode === 'season' && params.scope.season
        ? ` — Sezonul ${params.scope.season}`
        : '';
  const lines = [
    `🎬 ${params.title}${yearSuffix}${scopeNote}`,
    `🔗 ${params.shareUrl}`,
    `🔑 PIN: ${params.pin}`,
  ];
  if (params.ttlHours && params.ttlHours > 0) {
    lines.push(`⏳ Valabil ${formatShareTtlLabel(params.ttlHours)}`);
  }
  return lines.join('\n');
}

export function formatSrtTimestamp(rawSeconds: number): string {
  const safe = Number.isFinite(rawSeconds) && rawSeconds > 0 ? rawSeconds : 0;
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const sec = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const min = totalMin % 60;
  const hrs = Math.floor(totalMin / 60);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(n).padStart(3, '0');
  return `${pad2(hrs)}:${pad2(min)}:${pad2(sec)},${pad3(ms)}`;
}

/**
 * Converts parsed SubtitleCue[] into a standard SubRip (.srt) string with UTF-8 BOM
 * so Romanian diacritics (ă â î ș ț) and Cyrillic render cleanly in VLC, Infuse, TVs & Windows.
 */
export function buildSrtFromSubtitleCues(
  cues: Array<{ start: number; end: number; text: string }>
): string {
  if (!Array.isArray(cues) || cues.length === 0) return '';
  const blocks: string[] = [];
  let idx = 1;
  for (const cue of cues) {
    const cleanText = String(cue?.text || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .trim();
    if (!cleanText) continue;
    const startSec = Number.isFinite(cue.start) && cue.start >= 0 ? cue.start : 0;
    const rawEnd = Number.isFinite(cue.end) ? cue.end : startSec + 2.5;
    const endSec = rawEnd > startSec + 0.05 ? rawEnd : startSec + 2.5;
    blocks.push(
      `${idx}\r\n${formatSrtTimestamp(startSec)} --> ${formatSrtTimestamp(endSec)}\r\n${cleanText.replace(/\n/g, '\r\n')}`
    );
    idx += 1;
  }
  if (blocks.length === 0) return '';
  return `\uFEFF${blocks.join('\r\n\r\n')}\r\n`;
}

export function buildSafeDownloadBaseName(params: {
  title: string;
  year?: string;
  type?: 'movie' | 'series';
  season?: number;
  episode?: number;
}): string {
  const cleanTitle = String(params.title || 'Film')
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 72);
  const yearClean = String(params.year || '')
    .trim()
    .match(/\b(19\d{2}|20\d{2})\b/)?.[1];
  if (params.type === 'series' && params.season && params.episode) {
    const s = String(Math.max(1, Math.floor(params.season))).padStart(2, '0');
    const e = String(Math.max(1, Math.floor(params.episode))).padStart(2, '0');
    return `${cleanTitle || 'Serial'} S${s}E${e}`;
  }
  if (yearClean && !cleanTitle.includes(yearClean)) {
    return `${cleanTitle || 'Film'} (${yearClean})`;
  }
  return cleanTitle || 'Film';
}

export function buildDownloadFilenames(params: {
  title: string;
  year?: string;
  type?: 'movie' | 'series';
  season?: number;
  episode?: number;
  subLang?: string;
  videoExt?: 'mp4' | 'ts';
}): { baseName: string; videoFilename: string; subtitleFilename: string } {
  const baseName = buildSafeDownloadBaseName(params);
  const ext = params.videoExt === 'ts' ? 'ts' : 'mp4';
  const langRaw = String(params.subLang || 'ro')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .slice(0, 5);
  const langTag = langRaw && langRaw !== 'off' ? `.${langRaw}` : '.ro';
  return {
    baseName,
    videoFilename: `${baseName}.${ext}`,
    subtitleFilename: `${baseName}${langTag}.srt`,
  };
}

export function isBlockedGuestSearchResult(raw: {
  id?: string;
  name?: string;
  genres?: string[];
  isAdult18?: boolean;
  isAdultKlubnichka?: boolean;
}): boolean {
  if (!raw || typeof raw !== 'object') return true;
  if (raw.isAdult18 === true || raw.isAdultKlubnichka === true) return true;
  const id = String(raw.id || '').trim().toLowerCase();
  if (!id || id.startsWith('klub_') || id.startsWith('adult_')) return true;
  if (Array.isArray(raw.genres)) {
    for (const g of raw.genres) {
      const gl = String(g || '').toLowerCase();
      if (
        gl === 'adult' ||
        gl === '18+' ||
        gl === '18+ adult' ||
        gl === 'erotic' ||
        gl === 'porno' ||
        gl === 'xxx'
      ) {
        return true;
      }
    }
  }
  return false;
}

const RUSSIAN_DUB_LABEL_RE =
  /[а-яёіїєґА-ЯЁІЇЄҐ]|\b(rus|russian|ru\s*dub|iedem|kinozal|lostfilm|hdrezka|rezka|jaskier|alexfilm|baibako|kubik|coldfilm|newstudio)\b/i;

/**
 * Strictly rejects Russian-dub-only cloud streams (e.g. iEdem VIP) for foreign (non-Russian)
 * titles so a foreign movie like Gladiator can NEVER silently fall back to Russian dubbing.
 */
export function shouldRejectRussianDubDirectStream(
  isForeign: boolean,
  audioNames?: string[],
  sourcePath?: string
): boolean {
  if (!isForeign) return false;
  const src = String(sourcePath || '').trim();
  if (/\b(iedem|kinozal)\b/i.test(src)) return true;
  if (Array.isArray(audioNames) && audioNames.length > 0) {
    const allRussian = audioNames.every((name) => RUSSIAN_DUB_LABEL_RE.test(String(name || '')));
    if (allRussian) return true;
  }
  return false;
}

export interface FileListTorrentCandidateLite {
  id: number;
  releaseTitle?: string;
  quality?: string;
  sizeBytes?: number;
  seeders?: number;
  isRo?: boolean;
}

function isFastH2641080Release(title: string): boolean {
  const t = String(title || '');
  if (/\b(2160p|4k|uhd|bdmv|remux|hevc|x265|h\.?265|dovi|dv)\b/i.test(t)) return false;
  if (!/\b(1080p|720p)\b/i.test(t)) return false;
  return /\b(x264|h\.?264|avc)\b/i.test(t) || !/\b(x265|h\.?265|hevc)\b/i.test(t);
}

/**
 * For external / mobile guests streaming via Cloudflare Tunnel (including iPhone Safari HLS),
 * prefers a fast native 1080p H.264 release (zero video transcode on QNAP, <2s startup)
 * over heavy 35GB 4K HEVC remuxes that can time out over mobile 5G.
 */
export function pickFastOriginalFileListTorrent<T extends FileListTorrentCandidateLite>(
  torrents: T[] | undefined,
  current?: T | null,
  excludeIds?: Set<number>
): T | null {
  const list = Array.isArray(torrents) ? torrents : [];
  if (
    current &&
    (!excludeIds || !excludeIds.has(current.id)) &&
    isFastH2641080Release(current.releaseTitle || '') &&
    Number(current.seeders || 0) >= 3
  ) {
    return current;
  }

  const eligible = list.filter((t) => {
    if (!t || !t.id) return false;
    if (excludeIds && excludeIds.has(t.id)) return false;
    if (Number(t.seeders || 0) <= 0) return false;
    const title = String(t.releaseTitle || '');
    if (/\b(bdmv|iso|3d|sbs|hsbs)\b/i.test(title)) return false;
    return true;
  });
  if (eligible.length === 0) return null;

  const scoreCandidate = (t: T): number => {
    const title = String(t.releaseTitle || '');
    const seeders = Number(t.seeders || 0);
    const sizeGb = Number(t.sizeBytes || 0) / (1024 * 1024 * 1024);
    let score = 0;

    if (isFastH2641080Release(title)) {
      score += 500;
      if (/\b1080p\b/i.test(title)) score += 120;
      if (/\b(x264|h\.?264|avc)\b/i.test(title)) score += 80;
    } else if (/\b1080p\b/i.test(title) && !/\bremux\b/i.test(title)) {
      score += 220;
    } else if (/\b(2160p|4k)\b/i.test(title)) {
      score -= 180;
    }

    if (/\bremux\b/i.test(title)) score -= 220;
    if (t.isRo) score += 60;
    if (/\btheatrical\b/i.test(title)) score += 35;
    if (sizeGb > 0 && sizeGb <= 16) score += 45;
    else if (sizeGb > 28) score -= 70;
    score += Math.min(100, Math.round(Math.log2(seeders + 1) * 18));
    return score;
  };

  return [...eligible].sort((a, b) => scoreCandidate(b) - scoreCandidate(a))[0] || null;
}
