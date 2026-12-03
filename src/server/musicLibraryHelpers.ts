/**
 * Pure helpers & shared types for Filmio Hi-Fi Local FLAC Library + FileList FLAC Torrents.
 * Zero Node.js imports so both backend and frontend share exact types and tests run cleanly.
 */

export interface LocalMusicTrack {
  id: string;
  albumId: string;
  relPath: string;
  ext: string;
  title: string;
  artist: string;
  album: string;
  trackNumber: number;
  discNumber: number;
  year?: number;
  genre?: string;
  durationSec: number;
  codec: string;
  sampleRateHz: number;
  bitDepth: number;
  bitrateKbps: number;
  sizeBytes: number;
  mtimeMs: number;
  isLossless: boolean;
  isHiRes: boolean;
  coverUrl?: string;
}

export interface LocalMusicAlbum {
  id: string;
  title: string;
  artist: string;
  year?: number;
  genre?: string;
  coverUrl?: string;
  trackCount: number;
  totalDurationSec: number;
  totalSizeBytes: number;
  codec: string;
  maxSampleRateHz: number;
  maxBitDepth: number;
  isLossless: boolean;
  isHiRes: boolean;
  qualityBadge: string;
  addedAt: number;
  folderName: string;
}

export type MusicTorrentSource = 'filelist' | 'rutor' | 'magnet' | 'torrent';

export interface FlacTorrentItem {
  id: number;
  source?: MusicTorrentSource;
  rawName: string;
  artist: string;
  album: string;
  title: string;
  year?: number;
  formatLabel: string;
  isLossless: boolean;
  isHiRes24Bit: boolean;
  isVinyl: boolean;
  sizeBytes: number;
  sizeFormatted: string;
  seeders: number;
  leechers: number;
  freeleech: boolean;
  qualityScore: number;
  infoHash?: string;
  magnetUri?: string;
}

export interface FlacTorrentStreamTrack {
  torrentId: number;
  fileIndex: number;
  title: string;
  trackNumber: number;
  discNumber: number;
  ext: string;
  codec: string;
  sizeBytes: number;
  streamPath: string;
}

export interface FlacDownloadJob {
  jobId: string;
  torrentId: number;
  title: string;
  artist: string;
  album: string;
  folderName: string;
  status: 'starting' | 'downloading' | 'indexing' | 'done' | 'error' | 'cancelled';
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  speedBps: number;
  peers: number;
  filesDone: number;
  filesTotal: number;
  error?: string;
  startedAt: number;
  finishedAt?: number;
}

export interface MusicLibraryIndexResponse {
  ok: boolean;
  musicRoot: string;
  totalTracks: number;
  totalAlbums: number;
  losslessCount: number;
  hiResCount: number;
  albums: LocalMusicAlbum[];
  tracks: LocalMusicTrack[];
  activeDownloads: FlacDownloadJob[];
  scannedAt: number;
}

const SUPPORTED_AUDIO_EXTS = new Set([
  '.flac',
  '.alac',
  '.wav',
  '.aiff',
  '.aif',
  '.m4a',
  '.mp3',
  '.ogg',
  '.opus',
]);

const ARTWORK_FILENAME_RE = /^(cover|folder|front|album|artwork|booklet)\.(jpe?g|png|webp)$/i;

export function isSupportedAudioFilename(filename: string): boolean {
  const lower = String(filename || '').toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot < 0) return false;
  return SUPPORTED_AUDIO_EXTS.has(lower.slice(dot));
}

export function isArtworkFilename(filename: string): boolean {
  const base = String(filename || '').split('/').pop() || '';
  return ARTWORK_FILENAME_RE.test(base);
}

export function formatAudioBytes(bytes: number): string {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe >= 1024 ** 3) return `${(safe / 1024 ** 3).toFixed(2)} GB`;
  if (safe >= 1024 ** 2) return `${Math.round(safe / 1024 ** 2)} MB`;
  if (safe >= 1024) return `${Math.round(safe / 1024)} KB`;
  return `${safe} B`;
}

export function sanitizeMusicFolderName(raw: string): string {
  const cleaned = String(raw || 'Album')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || 'Album';
}

export function formatLosslessBadge(
  codec: string,
  bitDepth: number,
  sampleRateHz: number
): string {
  const c = String(codec || 'AUDIO').toUpperCase();
  const isLossless = /\b(FLAC|ALAC|WAV|PCM|AIFF|DSD)\b/.test(c);
  const khz =
    sampleRateHz > 0
      ? sampleRateHz % 1000 === 0
        ? `${sampleRateHz / 1000}`
        : `${(sampleRateHz / 1000).toFixed(1)}`
      : '44.1';
  if (isLossless) {
    const bits = bitDepth >= 24 ? 24 : 16;
    if (bits >= 24 || sampleRateHz > 48000) {
      return `Hi-Res ${bits}/${khz} ${c}`;
    }
    return `${c} ${bits}/${khz}`;
  }
  return `${c} ${khz} kHz`;
}

/**
 * Determines whether a local lossless track must be resampled by QNAP FFmpeg
 * before streaming to a hardware zone (e.g. 24-bit/96kHz FLAC -> Sonos S2 24-bit/48kHz cap).
 */
export function needsHardwareZoneFlacResample(params: {
  codec: string;
  sampleRateHz: number;
  bitDepth: number;
  maxSampleRateHz: number;
  maxBitDepth: number;
}): boolean {
  const isLossless = /\b(FLAC|ALAC|WAV|PCM|AIFF)\b/i.test(params.codec || '');
  if (!isLossless) return false;
  return (
    (params.sampleRateHz > 0 && params.sampleRateHz > params.maxSampleRateHz) ||
    (params.bitDepth > 0 && params.bitDepth > params.maxBitDepth)
  );
}

/**
 * Parses FileList Music (category 11) torrent release titles into clean Artist, Album, Year, Format & Quality score.
 */
export function parseMusicTorrentRelease(input: {
  id: number;
  source?: MusicTorrentSource;
  name: string;
  size: number;
  seeders: number;
  leechers?: number;
  freeleech?: number | boolean;
  infoHash?: string;
  magnetUri?: string;
}): FlacTorrentItem {
  const rawName = String(input.name || '').trim();
  const isFlac = /\bFLAC\b/i.test(rawName);
  const isAlac = /\bALAC\b/i.test(rawName);
  const isWav = /\b(WAV|PCM|AIFF|WV|WAVPACK|APE)\b/i.test(rawName);
  const isDsd = /\b(DSD|SACD|DSF|DFF)\b/i.test(rawName);
  const isLossless = isFlac || isAlac || isWav || isDsd || /\bLOSSLESS\b/i.test(rawName);
  const isHiRes24Bit =
    (isLossless || /\b(24[\s._-]?BIT|HI[\s._-]?RES)\b/i.test(rawName)) &&
    /\b(24[\s._-]?BIT|24[\s._/-]?(48|88|96|176|192)|HI[\s._-]?RES|96\s*KHZ|192\s*KHZ|SACD|DSD|DVD[\s._-]?AUDIO)\b/i.test(
      rawName
    );
  const isVinyl = /\bVINYL\b/i.test(rawName);

  let formatLabel = 'MP3 / AAC';
  if (isHiRes24Bit) formatLabel = isVinyl ? '24-bit Vinyl FLAC' : '24-bit Hi-Res FLAC';
  else if (isFlac && isVinyl) formatLabel = 'Vinyl FLAC';
  else if (isFlac) formatLabel = 'FLAC Lossless';
  else if (isAlac) formatLabel = 'ALAC Lossless';
  else if (isWav) formatLabel = 'WAV Lossless';
  else if (isDsd) formatLabel = 'DSD / SACD';
  else if (/\b(320|V0|MP3)\b/i.test(rawName)) formatLabel = 'MP3 320';
  else if (/\b(AAC|ITUNES|M4A)\b/i.test(rawName)) formatLabel = 'AAC / M4A';

  const yearMatches = rawName.match(/\b(19[5-9]\d|20[0-2]\d)\b/g);
  const year = yearMatches ? Number(yearMatches[yearMatches.length - 1]) : undefined;

  // Clean release tags to derive readable Artist & Album
  let cleaned = rawName
    .replace(/[–—]/g, ' - ')
    .replace(/\.(flac|mp3|wav)$/i, '')
    .replace(/-[A-Za-z0-9]{2,14}$/, '') // strip scene group suffix like -SNOOK, -ENRiCH, -P2P
    .replace(
      /\b(CD|WEB|VINYL|FLAC|ALAC|MP3|AAC|ITUNES|24BIT|24-BIT|16BIT|LOSSLESS|REMASTERED|320KBPS|P2P|DE|UK|JP|US|HI-RES|HIRES|RIP|TRACKS|IMAGE|CUE)\b/gi,
      ' '
    )
    .replace(/\([^)]*(?:SICP|FLAC|WEB|CD|24|REMASTER|LIMITED|JAPAN|LOSSLESS|MP3)[^)]*\)/gi, ' ')
    .replace(/\[[^\]]*\]/g, ' ');

  if (year) {
    cleaned = cleaned.replace(new RegExp(`\\b${year}\\b`, 'g'), ' ');
  }

  const cleanPart = (s: string) =>
    s
      .replace(/\(\s*[-.,/]*\s*\)/g, ' ')
      .replace(/[._]+/g, ' ')
      .replace(/(?:\s*-\s*)+$/g, '')
      .replace(/^(?:\s*-\s*)+/g, '')
      .replace(/\s*-\s*-\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  // Split "Artist - Album" (prefer spaced hyphen so hyphenated artists like "Jean-Michel Jarre",
  // "Jay-Z", "A-ha", "Wu-Tang Clan" stay intact; only split compact "Artist-Album" if no spaced dash exists).
  const trimmedCleaned = cleaned
    .replace(/(?:\s*-\s*)+$/g, '')
    .replace(/^(?:\s*-\s*)+/g, '')
    .trim();
  let artist = '';
  let album = '';
  const hasSpacedDash = /\s+-\s+/.test(trimmedCleaned);
  const rawParts = trimmedCleaned
    .split(hasSpacedDash ? /\s+-\s+/ : /-(?=[A-Z0-9])/)
    .map((s) => s.trim())
    .filter(Boolean);
  // In dot-separated scene names like "Jean-Michel.Jarre-Oxygene-Trilogy", rejoin hyphenated first name
  if (
    !hasSpacedDash &&
    rawParts.length >= 3 &&
    !/[.\s_]/.test(rawParts[0]) &&
    /[._]/.test(rawParts[1])
  ) {
    rawParts.splice(0, 2, `${rawParts[0]}-${rawParts[1]}`);
  }
  const dashSplit = rawParts.map(cleanPart).filter(Boolean);
  if (dashSplit.length >= 2) {
    artist = dashSplit[0];
    album = dashSplit.slice(1).join(' - ');
  } else {
    album = cleanPart(trimmedCleaned);
  }

  const title = artist && album ? `${artist} — ${album}` : album || rawName;
  const seeders = Math.max(0, Number(input.seeders) || 0);
  const sizeBytes = Math.max(0, Number(input.size) || 0);

  let qualityScore = 0;
  if (seeders > 0) qualityScore += 100;
  if (isHiRes24Bit) qualityScore += 60;
  else if (isLossless) qualityScore += 45;
  if (isVinyl) qualityScore += 5;
  qualityScore += Math.min(35, seeders * 3);

  return {
    id: Number(input.id),
    source: input.source || (Number(input.id) < 0 ? 'rutor' : 'filelist'),
    rawName,
    artist: artist || 'Various Artists',
    album: album || rawName,
    title,
    year,
    formatLabel,
    isLossless: isLossless || isHiRes24Bit,
    isHiRes24Bit,
    isVinyl,
    sizeBytes,
    sizeFormatted: formatAudioBytes(sizeBytes),
    seeders,
    leechers: Math.max(0, Number(input.leechers) || 0),
    freeleech: Boolean(input.freeleech),
    qualityScore,
    ...(input.infoHash ? { infoHash: input.infoHash } : {}),
    ...(input.magnetUri ? { magnetUri: input.magnetUri } : {}),
  };
}

function decodeBasicHtmlEntities(str: string): string {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    });
}

function parseHumanSizeToBytes(rawSize: string): number {
  const m = /([\d.,]+)\s*(TB|GB|MB|KB|B)\b/i.exec(String(rawSize || '').replace(/&nbsp;/gi, ' '));
  if (!m) return 0;
  const num = parseFloat(m[1].replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return 0;
  const unit = m[2].toUpperCase();
  if (unit === 'TB') return Math.round(num * 1024 ** 4);
  if (unit === 'GB') return Math.round(num * 1024 ** 3);
  if (unit === 'MB') return Math.round(num * 1024 ** 2);
  if (unit === 'KB') return Math.round(num * 1024);
  return Math.round(num);
}

/**
 * Parses Rutor Music (category 2) HTML rows into normalized FlacTorrentItem entries
 * with negative IDs (-rutorId) so they share all Filmio Hi-Fi stream/download routes seamlessly.
 */
export function parseRutorMusicRowsHtml(html: string): FlacTorrentItem[] {
  const rows = String(html || '').match(/<tr class="(?:gai|tum)">[\s\S]*?<\/tr>/gi) || [];
  const results: FlacTorrentItem[] = [];
  const seen = new Set<number>();

  for (const row of rows) {
    const magMatch = row.match(/href="(magnet:\?xt=urn:btih:([a-f0-9]{40})[^"]*)"/i);
    const titleMatch = row.match(/href="\/torrent\/(\d+)\/[^"]*">([\s\S]*?)<\/a>/i);
    if (!magMatch || !titleMatch) continue;

    const rutorId = Number(titleMatch[1]);
    if (!Number.isInteger(rutorId) || rutorId <= 0) continue;
    const negId = -rutorId;
    if (seen.has(negId)) continue;
    seen.add(negId);

    const magnetUri = decodeBasicHtmlEntities(magMatch[1]);
    const infoHash = magMatch[2].toLowerCase();
    const rawTitle = decodeBasicHtmlEntities(
      titleMatch[2].replace(/<[^>]+>/g, '').trim()
    );
    if (!rawTitle) continue;

    const sizeMatch = row.match(/<td align="right">([\d.,]+(?:&nbsp;|\s+)(?:TB|GB|MB|KB|B))<\/td>/i);
    const sizeBytes = sizeMatch ? parseHumanSizeToBytes(sizeMatch[1]) : 0;

    const seedMatch = row.match(/<span class="green">[\s\S]*?(?:&nbsp;|\s*)(\d+)<\/span>/i);
    const leechMatch = row.match(/<span class="red">[\s\S]*?(?:&nbsp;|\s*)(\d+)<\/span>/i);
    const seeders = seedMatch ? parseInt(seedMatch[1], 10) : 0;
    const leechers = leechMatch ? parseInt(leechMatch[1], 10) : 0;

    results.push(
      parseMusicTorrentRelease({
        id: negId,
        source: 'rutor',
        name: rawTitle,
        size: sizeBytes,
        seeders,
        leechers,
        freeleech: true,
        infoHash,
        magnetUri,
      })
    );
  }
  return results;
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32ToHex(base32: string): string | null {
  const clean = base32.toUpperCase().replace(/=+$/, '');
  if (!/^[A-Z2-7]{32}$/.test(clean)) return null;
  let bits = '';
  for (let i = 0; i < clean.length; i++) {
    const val = BASE32_ALPHABET.indexOf(clean[i]);
    if (val < 0) return null;
    bits += val.toString(2).padStart(5, '0');
  }
  let hex = '';
  for (let i = 0; i + 4 <= bits.length; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex.length === 40 ? hex.toLowerCase() : null;
}

/**
 * Validates and extracts infoHash (hex or Base32), displayName, and sanitized trackers
 * from any user-pasted Magnet URI (e.g. copied from RuTracker in the browser).
 */
export function parseMagnetUriMetadata(rawInput: string): {
  infoHash: string;
  displayName: string;
  trackers: string[];
  normalizedUri: string;
} | null {
  const raw = String(rawInput || '').trim();
  if (!raw) return null;

  // Also allow pasting a raw 40-char SHA1 infoHash directly
  if (/^[a-f0-9]{40}$/i.test(raw)) {
    const hash = raw.toLowerCase();
    return {
      infoHash: hash,
      displayName: `Magnet ${hash.slice(0, 8)}`,
      trackers: [],
      normalizedUri: `magnet:?xt=urn:btih:${hash}`,
    };
  }

  if (!/^magnet:\?/i.test(raw)) return null;
  const queryStr = raw.slice(raw.indexOf('?') + 1);
  const params = new URLSearchParams(queryStr);
  const xtList = params.getAll('xt');
  let infoHash = '';
  for (const xt of xtList) {
    const mHex = /^urn:btih:([a-f0-9]{40})$/i.exec(xt.trim());
    if (mHex) {
      infoHash = mHex[1].toLowerCase();
      break;
    }
    const mB32 = /^urn:btih:([A-Z2-7]{32})$/i.exec(xt.trim());
    if (mB32) {
      const converted = base32ToHex(mB32[1]);
      if (converted) {
        infoHash = converted;
        break;
      }
    }
  }
  if (!infoHash) return null;

  const displayName = (params.get('dn') || '').trim() || `Magnet ${infoHash.slice(0, 8)}`;
  const trackers = Array.from(
    new Set(
      params
        .getAll('tr')
        .map((t) => t.trim())
        .filter((t) => /^(udp|http|https):\/\/[\x21-\x7E]+$/i.test(t))
    )
  ).slice(0, 20);

  const normalizedParams = [`xt=urn:btih:${infoHash}`];
  if (displayName) normalizedParams.push(`dn=${encodeURIComponent(displayName)}`);
  for (const tr of trackers) {
    normalizedParams.push(`tr=${encodeURIComponent(tr)}`);
  }

  return {
    infoHash,
    displayName,
    trackers,
    normalizedUri: `magnet:?${normalizedParams.join('&')}`,
  };
}

export function sortMusicTorrentCandidates(items: FlacTorrentItem[]): FlacTorrentItem[] {
  return [...items].sort((a, b) => {
    if (b.qualityScore !== a.qualityScore) return b.qualityScore - a.qualityScore;
    if (b.seeders !== a.seeders) return b.seeders - a.seeders;
    return b.sizeBytes - a.sizeBytes;
  });
}

/**
 * Parses `ffmpeg -i <audioFile>` stderr output into accurate audiophile track metadata.
 */
export function parseFfmpegAudioMetadata(
  stderrText: string,
  fallbackFilename: string,
  fallbackFolderName: string
): {
  title: string;
  artist: string;
  album: string;
  trackNumber: number;
  discNumber: number;
  year?: number;
  genre?: string;
  durationSec: number;
  codec: string;
  sampleRateHz: number;
  bitDepth: number;
  bitrateKbps: number;
  hasEmbeddedCover: boolean;
} {
  const text = String(stderrText || '');
  const metaMap = new Map<string, string>();
  const metaRe = /^\s{2,}([A-Za-z0-9_ -]{2,28}?)\s*:\s*(.+)$/gm;
  let m: RegExpExecArray | null;
  while ((m = metaRe.exec(text)) !== null) {
    const key = m[1].trim().toLowerCase();
    const val = m[2].trim();
    if (!metaMap.has(key) && val) metaMap.set(key, val);
  }

  // Duration: 00:04:12.45, bitrate: 1024 kb/s
  let durationSec = 0;
  let bitrateKbps = 0;
  const durMatch = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/i.exec(text);
  if (durMatch) {
    durationSec = Math.round(
      Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3])
    );
  }
  const brMatch = /bitrate:\s*(\d+)\s*kb\/s/i.exec(text);
  if (brMatch) bitrateKbps = Number(brMatch[1]) || 0;

  // Audio stream line: Stream #0:0: Audio: flac, 96000 Hz, stereo, s32 (24 bit)
  let codec = 'AUDIO';
  let sampleRateHz = 44100;
  let bitDepth = 16;
  const audioLine = /Stream\s+#\d+:\d+[^\r\n]*Audio:\s*([^\r\n]+)/i.exec(text);
  if (audioLine) {
    const desc = audioLine[1];
    const codecMatch = /^([a-zA-Z0-9_]+)/.exec(desc.trim());
    if (codecMatch) {
      const rawCodec = codecMatch[1].toLowerCase();
      if (rawCodec === 'flac') codec = 'FLAC';
      else if (rawCodec === 'alac') codec = 'ALAC';
      else if (rawCodec.startsWith('pcm_')) codec = 'WAV';
      else if (rawCodec === 'mp3') codec = 'MP3';
      else if (rawCodec === 'aac') codec = 'AAC';
      else if (rawCodec === 'opus') codec = 'OPUS';
      else codec = rawCodec.toUpperCase();
    }
    const srMatch = /(\d{4,6})\s*Hz/i.exec(desc);
    if (srMatch) sampleRateHz = Number(srMatch[1]) || 44100;

    const explicitBitMatch = /\((\d+)\s*bit\)/i.exec(desc);
    if (explicitBitMatch) {
      bitDepth = Number(explicitBitMatch[1]) || 16;
    } else if (/\b(s24|pcm_s24|s32|flt)\b/i.test(desc)) {
      bitDepth = 24;
    } else if (/\b(s16|pcm_s16)\b/i.test(desc)) {
      bitDepth = 16;
    }
  }

  const hasEmbeddedCover = /Stream\s+#\d+:\d+[^\r\n]*Video:\s*(mjpeg|png|webp)/i.test(text);

  // Fallback filename parsing: "03 - Money.flac" or "03. Pink Floyd - Money.flac"
  const baseNoExt = fallbackFilename.replace(/\.[^.]+$/, '').trim();
  const trackNumFromFile = /^(\d{1,3})[\s._-]+(.+)$/.exec(baseNoExt);
  const rawTrackTag = metaMap.get('track') || '';
  const trackNumMatch = /^(\d+)/.exec(rawTrackTag);
  const trackNumber = trackNumMatch
    ? Number(trackNumMatch[1])
    : trackNumFromFile
      ? Number(trackNumFromFile[1])
      : 0;

  const rawDiscTag = metaMap.get('disc') || '';
  const discMatch = /^(\d+)/.exec(rawDiscTag);
  const discNumber = discMatch ? Number(discMatch[1]) : 1;

  const dateTag = metaMap.get('date') || metaMap.get('year') || '';
  const yearMatch = /\b(19\d{2}|20\d{2})\b/.exec(dateTag);
  const year = yearMatch ? Number(yearMatch[1]) : undefined;

  const cleanFileTitle = (trackNumFromFile ? trackNumFromFile[2] : baseNoExt)
    .replace(/_/g, ' ')
    .trim();

  const title = metaMap.get('title') || cleanFileTitle || fallbackFilename;
  const artist =
    metaMap.get('artist') ||
    metaMap.get('album_artist') ||
    (fallbackFolderName.includes(' - ')
      ? fallbackFolderName.split(' - ')[0].trim()
      : 'Unknown Artist');
  const album =
    metaMap.get('album') ||
    (fallbackFolderName.includes(' - ')
      ? fallbackFolderName.split(' - ').slice(1).join(' - ').trim()
      : fallbackFolderName || 'Local Library');

  return {
    title,
    artist,
    album,
    trackNumber,
    discNumber,
    year,
    genre: metaMap.get('genre'),
    durationSec,
    codec,
    sampleRateHz,
    bitDepth,
    bitrateKbps,
    hasEmbeddedCover,
  };
}

export function parseTorrentTrackFilename(
  rawFilename: string,
  fallbackIndex: number
): { title: string; trackNumber: number; discNumber: number; folderKey: string } {
  const normalized = String(rawFilename || '').replace(/\\/g, '/');
  const lastSlash = normalized.lastIndexOf('/');
  const folderKey = lastSlash > 0 ? normalized.slice(0, lastSlash).trim() : '';
  const base = (lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized)
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .trim();

  let discNumber = 1;
  const folderDiscMatch = /\b(?:cd|disc|disk|vol(?:ume)?)\s*0*(\d{1,2})\b/i.exec(folderKey);
  if (folderDiscMatch) {
    discNumber = Number(folderDiscMatch[1]) || 1;
  }

  let trackNumber = fallbackIndex + 1;
  let working = base;

  const discTrack = /^(\d)-(\d{1,2})\s*[-._\s]+\s*(.+)$/.exec(working);
  if (discTrack) {
    discNumber = Number(discTrack[1]) || discNumber;
    trackNumber = Number(discTrack[2]) || trackNumber;
    working = discTrack[3];
  } else {
    const leadNum = /^(\d{1,3})\s*[-._)\s]+\s*(.+)$/.exec(working);
    if (leadNum) {
      trackNumber = Number(leadNum[1]) || trackNumber;
      working = leadNum[2];
    }
  }

  working = working
    .replace(/-[a-f0-9]{6,10}$/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    title: working || base || `Track ${trackNumber}`,
    trackNumber,
    discNumber,
    folderKey,
  };
}
