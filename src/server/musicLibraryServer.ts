import type { IncomingMessage, ServerResponse } from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  authenticateFileList,
  ensureFileListTrackerIpUnlocked,
  loadFileListSession,
} from './filelistServer.ts';
import {
  type FlacDownloadJob,
  type FlacTorrentItem,
  type FlacTorrentStreamTrack,
  type LocalMusicAlbum,
  type LocalMusicTrack,
  type MusicLibraryIndexResponse,
  formatLosslessBadge,
  isArtworkFilename,
  isSupportedAudioFilename,
  parseFfmpegAudioMetadata,
  parseMagnetUriMetadata,
  parseMusicTorrentRelease,
  parseRutorMusicRowsHtml,
  parseTorrentTrackFilename,
  sanitizeMusicFolderName,
  sortMusicTorrentCandidates,
} from './musicLibraryHelpers.ts';
import {
  cleanPrimaryArtistName,
  cleanReleaseAlbumTitle,
  pickVerifiedAlbumArtwork,
} from '../services/musicEncyclopediaHelpers.ts';

const requireCjs = createRequire(import.meta.url);
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const MUSIC_CONFIG_FILE = fs.existsSync('/share/CACHEDEV6_DATA/filmio-native')
  ? '/share/CACHEDEV6_DATA/filmio-native/.filmio-music-config.json'
  : path.join(os.tmpdir(), 'filmio-music-config.json');

function getAllowedQnapShareRoots(): Array<{ name: string; path: string }> {
  const roots: Array<{ name: string; path: string }> = [];
  const seen = new Set<string>();
  const addRoot = (name: string, p: string) => {
    const resolved = path.resolve(p);
    if (seen.has(resolved) || !fs.existsSync(resolved)) return;
    seen.add(resolved);
    roots.push({ name, path: resolved });
  };

  try {
    if (fs.existsSync('/share')) {
      for (const dev of fs.readdirSync('/share')) {
        if (!/^CACHEDEV\d+_DATA$/i.test(dev)) continue;
        const devPath = path.join('/share', dev);
        let entries: fs.Dirent[];
        try {
          entries = fs.readdirSync(devPath, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const entry of entries) {
          if (!entry.isDirectory()) continue;
          if (
            entry.name.startsWith('.') ||
            entry.name.startsWith('@') ||
            entry.name === 'lost+found' ||
            entry.name === 'filmio' ||
            entry.name === 'filmio-native'
          ) {
            continue;
          }
          addRoot(entry.name, path.join(devPath, entry.name));
        }
      }
    }
  } catch {
    // ignore on non-QNAP dev hosts
  }

  if (roots.length === 0) {
    const fallback = path.join(os.tmpdir(), 'filmio-hifi-music');
    try {
      if (!fs.existsSync(fallback)) fs.mkdirSync(fallback, { recursive: true });
    } catch {
      // ignore
    }
    addRoot('Music', fallback);
  }
  return roots;
}

function isPathInsideAllowedRoots(
  candidatePath: string,
  roots: Array<{ name: string; path: string }>
): boolean {
  const resolved = path.resolve(candidatePath);
  return roots.some(
    (r) => resolved === r.path || resolved.startsWith(r.path + path.sep)
  );
}

function formatFriendlyQnapPath(fullPath: string): string {
  const resolved = path.resolve(fullPath);
  const roots = getAllowedQnapShareRoots();
  for (const r of roots) {
    if (resolved === r.path) return r.name;
    if (resolved.startsWith(r.path + path.sep)) {
      const rel = resolved.slice(r.path.length + 1).split(path.sep).join(' / ');
      return `${r.name} / ${rel}`;
    }
  }
  return path.basename(resolved) || resolved;
}

function readSavedMusicDir(): string {
  try {
    if (!fs.existsSync(MUSIC_CONFIG_FILE)) return '';
    const parsed = JSON.parse(fs.readFileSync(MUSIC_CONFIG_FILE, 'utf8')) as {
      musicDir?: string;
    };
    const dir = String(parsed?.musicDir || '').trim();
    if (!dir) return '';
    const roots = getAllowedQnapShareRoots();
    if (isPathInsideAllowedRoots(dir, roots) && fs.existsSync(dir)) {
      return path.resolve(dir);
    }
  } catch {
    // ignore corrupt config
  }
  return '';
}

function saveMusicDirConfig(dir: string): void {
  const resolved = path.resolve(dir);
  const tmp = `${MUSIC_CONFIG_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ musicDir: resolved, updatedAt: Date.now() }), 'utf8');
  fs.renameSync(tmp, MUSIC_CONFIG_FILE);
}

function resolveMusicLibraryRoot(): string {
  const saved = readSavedMusicDir();
  if (saved) return saved;
  const envDir = (process.env.FILMIO_MUSIC_DIR || '').trim();
  if (envDir) return envDir;
  if (fs.existsSync('/share/CACHEDEV6_DATA/Samsung')) {
    return '/share/CACHEDEV6_DATA/Samsung/Music';
  }
  return path.join(os.tmpdir(), 'filmio-hifi-music');
}

export function getMusicLibraryRoot(): string {
  const root = resolveMusicLibraryRoot();
  try {
    if (!fs.existsSync(root)) {
      fs.mkdirSync(root, { recursive: true });
    }
  } catch {
    // ignore if read-only in test
  }
  return root;
}

function getCoversDir(root: string): string {
  const dir = path.join(root, '.filmio-covers');
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  } catch {
    // ignore
  }
  return dir;
}

function getIndexFilePath(root: string): string {
  return path.join(root, '.filmio-library-index.json');
}

function getFfmpegBinary(): string {
  const envBin = (process.env.FILMIO_FFMPEG_PATH || '').trim();
  if (envBin && fs.existsSync(envBin)) return envBin;
  try {
    const staticBin = requireCjs('ffmpeg-static');
    if (typeof staticBin === 'string' && staticBin && fs.existsSync(staticBin)) {
      return staticBin;
    }
  } catch {
    // fallback
  }
  return 'ffmpeg';
}

function hashId(prefix: string, input: string): string {
  return `${prefix}_${crypto.createHash('sha1').update(input).digest('hex').slice(0, 12)}`;
}

function getMimeTypeForExt(ext: string): string {
  const e = ext.toLowerCase();
  if (e === '.flac') return 'audio/flac';
  if (e === '.wav') return 'audio/wav';
  if (e === '.aiff' || e === '.aif') return 'audio/aiff';
  if (e === '.mp3') return 'audio/mpeg';
  if (e === '.ogg') return 'audio/ogg';
  if (e === '.opus') return 'audio/opus';
  return 'audio/mp4';
}

function probeAudioWithFfmpeg(filePath: string): Promise<string> {
  return new Promise((resolve) => {
    const bin = getFfmpegBinary();
    const proc = spawn(bin, ['-hide_banner', '-i', filePath], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve(stderr);
    }, 6000);
    proc.stderr?.on('data', (chunk) => {
      if (stderr.length < 32_768) stderr += chunk.toString('utf8');
    });
    proc.on('close', () => {
      clearTimeout(timer);
      resolve(stderr);
    });
    proc.on('error', () => {
      clearTimeout(timer);
      resolve('');
    });
  });
}

function extractEmbeddedCoverToJpg(audioFilePath: string, outJpgPath: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (fs.existsSync(outJpgPath) && fs.statSync(outJpgPath).size > 1000) {
      resolve(true);
      return;
    }
    const bin = getFfmpegBinary();
    const proc = spawn(
      bin,
      ['-hide_banner', '-loglevel', 'error', '-y', '-i', audioFilePath, '-an', '-vcodec', 'mjpeg', '-frames:v', '1', outJpgPath],
      { stdio: 'ignore' }
    );
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve(false);
    }, 6000);
    proc.on('close', (code) => {
      clearTimeout(timer);
      try {
        resolve(code === 0 && fs.existsSync(outJpgPath) && fs.statSync(outJpgPath).size > 500);
      } catch {
        resolve(false);
      }
    });
    proc.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}

interface StoredLibraryIndex {
  version: number;
  scannedAt: number;
  tracks: LocalMusicTrack[];
}

let cachedTracks: LocalMusicTrack[] = [];
let cachedAlbums: LocalMusicAlbum[] = [];
let lastScanAt = 0;
let inFlightScan: Promise<MusicLibraryIndexResponse> | null = null;

const activeDownloads = new Map<string, FlacDownloadJob>();
const torrentSearchCache = new Map<string, { items: FlacTorrentItem[]; ts: number }>();

interface ArtistExtraTopTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  cover?: string;
  coverSmall?: string;
  durationSec: number;
}

interface ArtistExtraProfilePayload {
  ok: true;
  artistName: string;
  imageUrl?: string;
  imageThumb?: string;
  fans?: number;
  related: Array<{ name: string; imageUrl?: string; fans?: number }>;
  topTracks: ArtistExtraTopTrack[];
}
const artistExtraCache = new Map<string, { payload: ArtistExtraProfilePayload; ts: number }>();
const albumCoverCache = new Map<string, { url: string; ts: number }>();

async function queryDeezerAlbumCandidates(term: string): Promise<
  Array<{ artistName: string; collectionName: string; artworkUrl: string }>
> {
  if (!term) return [];
  try {
    const res = await fetch(
      `https://api.deezer.com/search/album?q=${encodeURIComponent(term)}&limit=8`,
      {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(5500),
      }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{
        title?: string;
        cover_xl?: string;
        cover_big?: string;
        cover_medium?: string;
        artist?: { name?: string };
      }>;
    };
    return (Array.isArray(json?.data) ? json.data : [])
      .map((item) => ({
        artistName: String(item.artist?.name || ''),
        collectionName: String(item.title || ''),
        artworkUrl: String(item.cover_xl || item.cover_big || item.cover_medium || ''),
      }))
      .filter((c) => Boolean(c.artworkUrl));
  } catch {
    return [];
  }
}

async function queryItunesAlbumCandidates(
  term: string
): Promise<Array<{ artistName: string; collectionName: string; artworkUrl: string }>> {
  const cleanTerm = term.trim();
  if (!cleanTerm) return [];
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(cleanTerm)}&country=US&media=music&entity=album&limit=8`,
      {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(5500),
      }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      results?: Array<{
        artistName?: string;
        collectionName?: string;
        artworkUrl100?: string;
      }>;
    };
    return (Array.isArray(json?.results) ? json.results : [])
      .map((item) => ({
        artistName: String(item.artistName || ''),
        collectionName: String(item.collectionName || ''),
        artworkUrl: String(item.artworkUrl100 || '').replace(/\d+x\d+bb/, '600x600bb'),
      }))
      .filter((c) => Boolean(c.artworkUrl));
  } catch {
    return [];
  }
}

async function fetchDeezerAlbumCover(rawArtist: string, rawAlbum: string): Promise<string> {
  let artist = cleanPrimaryArtistName(rawArtist);
  let album = cleanReleaseAlbumTitle(rawAlbum);

  // Repair hyphen-split artists from FileList release names (e.g. "Jean" / "Michel Jarre - Oxygene")
  if (artist.length <= 5 && album.includes(' - ')) {
    const parts = album.split(' - ');
    if (parts.length >= 2 && parts[0].trim().length >= 3) {
      artist = `${artist}-${parts[0].trim()}`;
      album = cleanReleaseAlbumTitle(parts.slice(1).join(' - '));
    }
  }

  const isVaArtist = /^(va|various(\s+artists)?|сборник)$/i.test(artist.trim());
  const queryArtist = isVaArtist ? '' : artist;
  const cacheKey = `${normArtistCompare(queryArtist || 'va')}::${normArtistCompare(album || rawAlbum)}`;
  if (!cacheKey || cacheKey === '::') return '';
  const cached = albumCoverCache.get(cacheKey);
  const ttlMs = cached?.url ? 24 * 60 * 60 * 1000 : 10 * 60 * 1000;
  if (cached && Date.now() - cached.ts < ttlMs) {
    return cached.url;
  }

  let matched = '';
  const primaryQuery = [queryArtist, album || rawAlbum].filter(Boolean).join(' ').trim();
  if (primaryQuery) {
    const c1 = await queryDeezerAlbumCandidates(primaryQuery);
    matched = pickVerifiedAlbumArtwork(c1, queryArtist, album || rawAlbum);
  }

  // Second pass: shorter clean album title (drops noisy release suffixes)
  if (!matched && album) {
    const shortAlb = album.split(/\s+/).slice(0, 3).join(' ');
    if (shortAlb && shortAlb !== album) {
      const c2 = await queryDeezerAlbumCandidates([queryArtist, shortAlb].filter(Boolean).join(' '));
      matched = pickVerifiedAlbumArtwork(c2, queryArtist, shortAlb);
    }
  }

  // Third pass: server-side iTunes Album Search fallback (great for OST, Classical, Deluxe & VA compilations)
  if (!matched && primaryQuery) {
    const itunesCands = await queryItunesAlbumCandidates(primaryQuery);
    matched = pickVerifiedAlbumArtwork(itunesCands, queryArtist, album || rawAlbum);
  }

  // Fourth pass: strict exact-artist fallback (allows 2-char artists like "LP", "U2" while blocking VA)
  if (!matched && queryArtist && queryArtist.length >= 2) {
    const c3 = await queryDeezerAlbumCandidates(queryArtist);
    matched = pickVerifiedAlbumArtwork(c3, queryArtist, '');
  }

  if (albumCoverCache.size > 1000) {
    const oldest = albumCoverCache.keys().next().value;
    if (oldest) albumCoverCache.delete(oldest);
  }
  albumCoverCache.set(cacheKey, { url: matched, ts: Date.now() });
  return matched;
}

function normArtistCompare(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9а-яёăâîșț]/gi, '');
}

async function fetchDeezerArtistExtra(artistName: string): Promise<ArtistExtraProfilePayload> {
  const clean = artistName.trim().slice(0, 120);
  const key = normArtistCompare(clean);
  if (!key) {
    return { ok: true, artistName: clean, related: [], topTracks: [] };
  }
  const cached = artistExtraCache.get(key);
  if (cached && Date.now() - cached.ts < 30 * 60 * 1000) {
    return cached.payload;
  }

  try {
    const searchUrl = `https://api.deezer.com/search/artist?q=${encodeURIComponent(clean)}&limit=6`;
    const res = await fetch(searchUrl, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) {
      return { ok: true, artistName: clean, related: [], topTracks: [] };
    }
    const json = (await res.json()) as { data?: Array<Record<string, unknown>> };
    const rows = Array.isArray(json?.data) ? json.data : [];
    const matched =
      rows.find((r) => normArtistCompare(String(r?.name || '')) === key) ||
      rows.find((r) => {
        const n = normArtistCompare(String(r?.name || ''));
        return n.startsWith(key) || key.startsWith(n);
      }) ||
      rows[0];

    if (!matched || !matched.id) {
      return { ok: true, artistName: clean, related: [], topTracks: [] };
    }

    let related: Array<{ name: string; imageUrl?: string; fans?: number }> = [];
    let topTracks: ArtistExtraTopTrack[] = [];
    const matchedIdEnc = encodeURIComponent(String(matched.id));

    await Promise.all([
      fetch(`https://api.deezer.com/artist/${matchedIdEnc}/related?limit=10`, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(7000),
      })
        .then(async (relRes) => {
          if (!relRes.ok) return;
          const relJson = (await relRes.json()) as { data?: Array<Record<string, unknown>> };
          related = (Array.isArray(relJson?.data) ? relJson.data : [])
            .filter((r) => r && r.name)
            .slice(0, 10)
            .map((r) => ({
              name: String(r.name),
              imageUrl:
                typeof r.picture_medium === 'string'
                  ? r.picture_medium
                  : typeof r.picture_big === 'string'
                    ? r.picture_big
                    : undefined,
              fans: Number(r.nb_fan || 0) || undefined,
            }));
        })
        .catch(() => {}),
      fetch(`https://api.deezer.com/artist/${matchedIdEnc}/top?limit=25`, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(7000),
      })
        .then(async (topRes) => {
          if (!topRes.ok) return;
          const topJson = (await topRes.json()) as { data?: Array<Record<string, unknown>> };
          const rawRows = Array.isArray(topJson?.data) ? topJson.data : [];
          topTracks = rawRows
            .filter((t) => t && t.title)
            .map((t, idx) => {
              const artObj = (t.artist && typeof t.artist === 'object' ? t.artist : {}) as Record<
                string,
                unknown
              >;
              const albObj = (t.album && typeof t.album === 'object' ? t.album : {}) as Record<
                string,
                unknown
              >;
              return {
                id: `dz_top_${t.id || idx}`,
                title: String(t.title),
                artist: String(artObj.name || matched.name || clean),
                album: String(albObj.title || t.title),
                cover:
                  typeof albObj.cover_xl === 'string'
                    ? albObj.cover_xl
                    : typeof albObj.cover_big === 'string'
                      ? albObj.cover_big
                      : undefined,
                coverSmall:
                  typeof albObj.cover_medium === 'string' ? albObj.cover_medium : undefined,
                durationSec: Math.max(30, Number(t.duration || 0) || 210),
              };
            });
        })
        .catch(() => {}),
    ]);

    const payload: ArtistExtraProfilePayload = {
      ok: true,
      artistName: String(matched.name || clean),
      imageUrl:
        typeof matched.picture_xl === 'string'
          ? matched.picture_xl
          : typeof matched.picture_big === 'string'
            ? matched.picture_big
            : undefined,
      imageThumb:
        typeof matched.picture_medium === 'string' ? matched.picture_medium : undefined,
      fans: Number(matched.nb_fan || 0) || undefined,
      related,
      topTracks,
    };
    artistExtraCache.set(key, { payload, ts: Date.now() });
    if (artistExtraCache.size > 150) {
      const oldest = artistExtraCache.keys().next().value;
      if (oldest) artistExtraCache.delete(oldest);
    }
    return payload;
  } catch {
    return { ok: true, artistName: clean, related: [], topTracks: [] };
  }
}

function loadPersistedTracks(root: string): Map<string, LocalMusicTrack> {
  const map = new Map<string, LocalMusicTrack>();
  try {
    const idxFile = getIndexFilePath(root);
    if (!fs.existsSync(idxFile)) return map;
    const raw = JSON.parse(fs.readFileSync(idxFile, 'utf8')) as StoredLibraryIndex;
    if (raw && Array.isArray(raw.tracks)) {
      for (const t of raw.tracks) {
        if (t && typeof t.relPath === 'string') {
          map.set(t.relPath, t);
        }
      }
    }
  } catch {
    // ignore corrupt index
  }
  return map;
}

function savePersistedTracks(root: string, tracks: LocalMusicTrack[]): void {
  try {
    const idxFile = getIndexFilePath(root);
    const tmp = `${idxFile}.${process.pid}.tmp`;
    const payload: StoredLibraryIndex = {
      version: 1,
      scannedAt: Date.now(),
      tracks,
    };
    fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmp, idxFile);
  } catch (err) {
    console.warn(
      '[MusicLibrary] Index write warning:',
      err instanceof Error ? err.message : String(err)
    );
  }
}

function walkAudioFiles(
  root: string,
  dir: string,
  depth = 0,
  outAudio: Array<{ fullPath: string; relPath: string; folderDir: string; stat: fs.Stats }> = [],
  folderCovers: Map<string, string> = new Map()
): {
  audioFiles: Array<{ fullPath: string; relPath: string; folderDir: string; stat: fs.Stats }>;
  folderCovers: Map<string, string>;
} {
  if (depth > 5) return { audioFiles: outAudio, folderCovers };
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return { audioFiles: outAudio, folderCovers };
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name.startsWith('@')) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkAudioFiles(root, fullPath, depth + 1, outAudio, folderCovers);
    } else if (entry.isFile()) {
      if (isArtworkFilename(entry.name) && !folderCovers.has(dir)) {
        folderCovers.set(dir, fullPath);
      } else if (isSupportedAudioFilename(entry.name)) {
        try {
          const stat = fs.statSync(fullPath);
          if (stat.size > 8192) {
            outAudio.push({
              fullPath,
              relPath: path.relative(root, fullPath).split(path.sep).join('/'),
              folderDir: dir,
              stat,
            });
          }
        } catch {
          // ignore transient file
        }
      }
    }
  }
  return { audioFiles: outAudio, folderCovers };
}

function rebuildAlbumsFromTracks(tracks: LocalMusicTrack[]): LocalMusicAlbum[] {
  const byAlbum = new Map<string, LocalMusicTrack[]>();
  for (const t of tracks) {
    const arr = byAlbum.get(t.albumId) || [];
    arr.push(t);
    byAlbum.set(t.albumId, arr);
  }

  const albums: LocalMusicAlbum[] = [];
  for (const [albumId, list] of byAlbum.entries()) {
    list.sort((a, b) => {
      if (a.discNumber !== b.discNumber) return a.discNumber - b.discNumber;
      if (a.trackNumber !== b.trackNumber) return a.trackNumber - b.trackNumber;
      return a.title.localeCompare(b.title);
    });
    const first = list[0];
    const maxSampleRateHz = Math.max(...list.map((t) => t.sampleRateHz || 44100));
    const maxBitDepth = Math.max(...list.map((t) => t.bitDepth || 16));
    const isLossless = list.some((t) => t.isLossless);
    const isHiRes = list.some((t) => t.isHiRes);
    const totalDurationSec = list.reduce((sum, t) => sum + (t.durationSec || 0), 0);
    const totalSizeBytes = list.reduce((sum, t) => sum + (t.sizeBytes || 0), 0);
    const addedAt = Math.max(...list.map((t) => t.mtimeMs || 0));
    const coverUrl = list.find((t) => t.coverUrl)?.coverUrl;
    const folderName = first.relPath.includes('/')
      ? first.relPath.split('/')[0]
      : first.album;

    albums.push({
      id: albumId,
      title: first.album,
      artist: first.artist,
      year: first.year,
      genre: first.genre,
      coverUrl,
      trackCount: list.length,
      totalDurationSec,
      totalSizeBytes,
      codec: first.codec,
      maxSampleRateHz,
      maxBitDepth,
      isLossless,
      isHiRes,
      qualityBadge: formatLosslessBadge(first.codec, maxBitDepth, maxSampleRateHz),
      addedAt,
      folderName,
    });
  }

  albums.sort((a, b) => b.addedAt - a.addedAt);
  return albums;
}

export async function scanLocalMusicLibrary(
  forceRescan = false
): Promise<MusicLibraryIndexResponse> {
  const root = getMusicLibraryRoot();
  if (!forceRescan && lastScanAt > 0 && Date.now() - lastScanAt < 25_000) {
    return buildIndexPayload(root);
  }
  if (inFlightScan) return inFlightScan;

  inFlightScan = (async () => {
    const coversDir = getCoversDir(root);
    const prevByRel = loadPersistedTracks(root);
    const { audioFiles, folderCovers } = walkAudioFiles(root, root);

    const nextTracks: LocalMusicTrack[] = [];
    const extractedAlbumCovers = new Set<string>();

    for (const file of audioFiles) {
      const prev = prevByRel.get(file.relPath);
      if (
        prev &&
        prev.sizeBytes === file.stat.size &&
        Math.abs(prev.mtimeMs - file.stat.mtimeMs) < 1000
      ) {
        nextTracks.push(prev);
        continue;
      }

      const folderName = path.basename(file.folderDir);
      const ext = path.extname(file.fullPath).toLowerCase();
      const stderr = await probeAudioWithFfmpeg(file.fullPath);
      const parsed = parseFfmpegAudioMetadata(stderr, path.basename(file.fullPath), folderName);

      const albumKey = `${parsed.artist.toLowerCase()}::${parsed.album.toLowerCase()}::${file.folderDir}`;
      const albumId = hashId('alb', albumKey);
      const trackId = hashId('trk', file.relPath);
      const isLossless = /\b(FLAC|ALAC|WAV|PCM|AIFF|DSD)\b/i.test(parsed.codec);
      const isHiRes = isLossless && (parsed.bitDepth >= 24 || parsed.sampleRateHz > 48000);

      let coverUrl: string | undefined;
      const coverOutPath = path.join(coversDir, `${albumId}.jpg`);
      if (fs.existsSync(coverOutPath) && fs.statSync(coverOutPath).size > 500) {
        coverUrl = `/api/music-library/cover/${albumId}.jpg`;
      } else if (!extractedAlbumCovers.has(albumId)) {
        extractedAlbumCovers.add(albumId);
        const folderArt = folderCovers.get(file.folderDir);
        if (folderArt && fs.existsSync(folderArt)) {
          try {
            fs.copyFileSync(folderArt, coverOutPath);
            coverUrl = `/api/music-library/cover/${albumId}.jpg`;
          } catch {
            // ignore
          }
        } else if (parsed.hasEmbeddedCover) {
          const ok = await extractEmbeddedCoverToJpg(file.fullPath, coverOutPath);
          if (ok) coverUrl = `/api/music-library/cover/${albumId}.jpg`;
        }
      }

      nextTracks.push({
        id: trackId,
        albumId,
        relPath: file.relPath,
        ext,
        title: parsed.title,
        artist: parsed.artist,
        album: parsed.album,
        trackNumber: parsed.trackNumber,
        discNumber: parsed.discNumber,
        year: parsed.year,
        genre: parsed.genre,
        durationSec: parsed.durationSec,
        codec: parsed.codec,
        sampleRateHz: parsed.sampleRateHz,
        bitDepth: parsed.bitDepth,
        bitrateKbps: parsed.bitrateKbps,
        sizeBytes: file.stat.size,
        mtimeMs: file.stat.mtimeMs,
        isLossless,
        isHiRes,
        coverUrl,
      });
    }

    cachedTracks = nextTracks;
    cachedAlbums = rebuildAlbumsFromTracks(nextTracks);
    lastScanAt = Date.now();
    savePersistedTracks(root, nextTracks);
    return buildIndexPayload(root);
  })();

  try {
    return await inFlightScan;
  } finally {
    inFlightScan = null;
  }
}

function buildIndexPayload(root: string): MusicLibraryIndexResponse {
  return {
    ok: true,
    musicRoot: root,
    totalTracks: cachedTracks.length,
    totalAlbums: cachedAlbums.length,
    losslessCount: cachedTracks.filter((t) => t.isLossless).length,
    hiResCount: cachedTracks.filter((t) => t.isHiRes).length,
    albums: cachedAlbums,
    tracks: cachedTracks,
    activeDownloads: Array.from(activeDownloads.values()).sort(
      (a, b) => b.startedAt - a.startedAt
    ),
    scannedAt: lastScanAt || Date.now(),
  };
}

export async function getLocalLibraryTrackById(trackId: string): Promise<{
  track: LocalMusicTrack;
  fullPath: string;
} | null> {
  if (cachedTracks.length === 0) {
    await scanLocalMusicLibrary(false);
  }
  const track = cachedTracks.find((t) => t.id === trackId);
  if (!track) return null;
  const root = path.resolve(getMusicLibraryRoot());
  const fullPath = path.resolve(root, track.relPath);
  if (!fullPath.startsWith(root + path.sep) || !fs.existsSync(fullPath)) {
    return null;
  }
  return { track, fullPath };
}

async function searchFileListMusicTorrents(
  query: string,
  losslessOnly: boolean
): Promise<FlacTorrentItem[]> {
  const cleanQ = query.trim();
  const cacheKey = `${cleanQ.toLowerCase()}|${losslessOnly ? '1' : '0'}`;
  const cached = torrentSearchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 30_000) {
    return cached.items;
  }

  let session = loadFileListSession();
  const buildUrl = (s: { username: string; passkey: string }) => {
    const params = new URLSearchParams({
      username: s.username,
      passkey: s.passkey,
      category: '11', // FileList Music category
    });
    if (cleanQ) {
      params.set('action', 'search-torrents');
      params.set('type', 'name');
      params.set('query', cleanQ);
    } else if (losslessOnly) {
      params.set('action', 'search-torrents');
      params.set('type', 'name');
      params.set('query', 'FLAC');
    } else {
      params.set('action', 'latest-torrents');
      params.set('limit', '60');
    }
    return `https://filelist.io/api.php?${params.toString()}`;
  };

  let res = await fetch(buildUrl(session), {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 401 || res.status === 403) {
    session = await authenticateFileList();
    res = await fetch(buildUrl(session), {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
  }
  if (!res.ok) {
    throw new Error(`FileList Audio search HTTP ${res.status}`);
  }
  const raw = await res.json();
  if (!Array.isArray(raw)) return [];

  let parsed = raw
    .filter((row) => row && Number(row.id) > 0 && row.name)
    .map((row) =>
      parseMusicTorrentRelease({
        id: Number(row.id),
        name: String(row.name),
        size: Number(row.size || 0),
        seeders: Number(row.seeders || 0),
        leechers: Number(row.leechers || 0),
        freeleech: row.freeleech,
      })
    );

  if (losslessOnly) {
    const onlyLossless = parsed.filter((item) => item.isLossless);
    if (onlyLossless.length > 0 || !cleanQ) {
      parsed = onlyLossless;
    }
  }

  const sorted = sortMusicTorrentCandidates(parsed).slice(0, 60);
  torrentSearchCache.set(cacheKey, { items: sorted, ts: Date.now() });
  return sorted;
}

const DEFAULT_PUBLIC_MUSIC_TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://exodus.desync.com:6969/announce',
  'udp://tracker.tiny-vps.com:6969/announce',
  'udp://retracker.lanta-net.ru:2710/announce',
  'http://bt.t-ru.org/ann',
  'http://bt2.t-ru.org/ann',
  'http://bt3.t-ru.org/ann',
  'http://bt4.t-ru.org/ann',
  'http://retracker.local/announce',
];

interface ExternalMusicTorrentSpec {
  id: number;
  source: 'rutor' | 'magnet' | 'torrent';
  rutorId?: number;
  infoHash?: string;
  magnetUri?: string;
  trackers?: string[];
  torrentBuf?: Buffer;
  title?: string;
  addedAt: number;
}

const externalMusicTorrentById = new Map<number, ExternalMusicTorrentSpec>();
const rutorSearchCache = new Map<string, { items: FlacTorrentItem[]; ts: number }>();

function registerExternalMusicTorrent(spec: ExternalMusicTorrentSpec): void {
  externalMusicTorrentById.set(spec.id, spec);
  if (externalMusicTorrentById.size > 400) {
    const oldest = externalMusicTorrentById.keys().next().value;
    if (oldest !== undefined) externalMusicTorrentById.delete(oldest);
  }
}

function makeCustomExternalTorrentId(seedKey: string): number {
  const hex = crypto.createHash('sha1').update(seedKey).digest('hex').slice(0, 7);
  const num = parseInt(hex, 16) % 800_000_000;
  return -(900_000_000 + num + 1);
}

async function searchRutorMusicTorrents(
  query: string,
  losslessOnly: boolean
): Promise<FlacTorrentItem[]> {
  const cleanQ = query.trim();
  const cacheKey = `${cleanQ.toLowerCase()}|${losslessOnly ? '1' : '0'}`;
  const cached = rutorSearchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 60_000) {
    for (const it of cached.items) {
      registerExternalMusicTorrent({
        id: it.id,
        source: 'rutor',
        rutorId: Math.abs(it.id),
        infoHash: it.infoHash,
        magnetUri: it.magnetUri,
        title: it.title,
        addedAt: Date.now(),
      });
    }
    return cached.items;
  }

  const urls: string[] = [];
  if (cleanQ) {
    urls.push(`https://rutor.info/search/0/2/000/2/${encodeURIComponent(cleanQ)}`);
    if (losslessOnly && !/\b(flac|lossless|24|hi-?res|wav|alac|sacd|dsd)\b/i.test(cleanQ)) {
      urls.push(`https://rutor.info/search/0/2/000/2/${encodeURIComponent(`${cleanQ} FLAC`)}`);
    }
  } else if (losslessOnly) {
    urls.push('https://rutor.info/search/0/2/000/2/24%20bit');
    urls.push('https://rutor.info/search/0/2/000/2/FLAC');
  } else {
    urls.push('https://rutor.info/browse/0/2/0/2');
    urls.push('https://rutor.info/search/0/2/000/2/FLAC');
  }

  const pages = await Promise.all(
    urls.map(async (u) => {
      try {
        const res = await fetch(u, {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(9000),
        });
        if (!res.ok) return '';
        return await res.text();
      } catch {
        return '';
      }
    })
  );

  const byId = new Map<number, FlacTorrentItem>();
  for (const html of pages) {
    if (!html) continue;
    for (const item of parseRutorMusicRowsHtml(html)) {
      if (!byId.has(item.id)) {
        byId.set(item.id, item);
      }
    }
  }

  let parsed = Array.from(byId.values());
  if (losslessOnly) {
    const onlyLossless = parsed.filter((item) => item.isLossless);
    if (onlyLossless.length > 0 || !cleanQ) {
      parsed = onlyLossless;
    }
  }

  const sorted = sortMusicTorrentCandidates(parsed).slice(0, 60);
  for (const it of sorted) {
    registerExternalMusicTorrent({
      id: it.id,
      source: 'rutor',
      rutorId: Math.abs(it.id),
      infoHash: it.infoHash,
      magnetUri: it.magnetUri,
      title: it.title,
      addedAt: Date.now(),
    });
  }
  rutorSearchCache.set(cacheKey, { items: sorted, ts: Date.now() });
  return sorted;
}

async function searchAllMusicTorrents(
  query: string,
  losslessOnly: boolean,
  source: 'all' | 'filelist' | 'rutor'
): Promise<FlacTorrentItem[]> {
  if (source === 'filelist') {
    return searchFileListMusicTorrents(query, losslessOnly);
  }
  if (source === 'rutor') {
    return searchRutorMusicTorrents(query, losslessOnly);
  }
  const [flRes, ruRes] = await Promise.allSettled([
    searchFileListMusicTorrents(query, losslessOnly),
    searchRutorMusicTorrents(query, losslessOnly),
  ]);
  const flItems = flRes.status === 'fulfilled' ? flRes.value : [];
  const ruItems = ruRes.status === 'fulfilled' ? ruRes.value : [];
  if (flItems.length === 0 && ruItems.length === 0) {
    if (flRes.status === 'rejected') throw flRes.reason;
    if (ruRes.status === 'rejected') throw ruRes.reason;
    return [];
  }
  return sortMusicTorrentCandidates([...flItems, ...ruItems]).slice(0, 80);
}

function importExternalMusicTorrent(params: {
  magnetUri?: string;
  torrentBase64?: string;
  filename?: string;
  title?: string;
}): FlacTorrentItem {
  const rawBase64 = String(params.torrentBase64 || '').trim();
  if (rawBase64) {
    const cleanB64 = rawBase64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    const buf = Buffer.from(cleanB64, 'base64');
    if (buf.length < 60 || buf.length > 4 * 1024 * 1024 || buf[0] !== 0x64) {
      throw new Error('Fișier .torrent invalid sau prea mare (max 4 MB).');
    }
    const cleanName =
      String(params.title || '').trim() ||
      String(params.filename || '')
        .replace(/\.torrent$/i, '')
        .trim() ||
      'Album FLAC (.torrent)';
    const id = makeCustomExternalTorrentId(`torrent:${crypto.createHash('sha1').update(buf).digest('hex')}`);
    registerExternalMusicTorrent({
      id,
      source: 'torrent',
      torrentBuf: buf,
      title: cleanName,
      addedAt: Date.now(),
    });
    return parseMusicTorrentRelease({
      id,
      source: 'torrent',
      name: cleanName,
      size: 0,
      seeders: 1,
      leechers: 0,
      freeleech: true,
    });
  }

  const parsedMag = parseMagnetUriMetadata(String(params.magnetUri || ''));
  if (!parsedMag) {
    throw new Error('Link Magnet invalid. Lipește un link care începe cu magnet:?xt=urn:btih:...');
  }
  const displayTitle = String(params.title || '').trim() || parsedMag.displayName;
  const id = makeCustomExternalTorrentId(`magnet:${parsedMag.infoHash}`);
  registerExternalMusicTorrent({
    id,
    source: 'magnet',
    infoHash: parsedMag.infoHash,
    magnetUri: parsedMag.normalizedUri,
    trackers: parsedMag.trackers,
    title: displayTitle,
    addedAt: Date.now(),
  });
  return parseMusicTorrentRelease({
    id,
    source: 'magnet',
    name: displayTitle,
    size: 0,
    seeders: 1,
    leechers: 0,
    freeleech: true,
    infoHash: parsedMag.infoHash,
    magnetUri: parsedMag.normalizedUri,
  });
}

function getTorrentEngineCtor(): (
  torrent: Buffer | string,
  opts: Record<string, unknown>
) => any {
  const candidates = [
    path.resolve(process.cwd(), 'dist-stream', 'fastTorrentEngine.cjs'),
    path.resolve(process.cwd(), 'src', 'server', 'fastTorrentEngine.cjs'),
    '/share/CACHEDEV6_DATA/filmio-native/dist-stream/fastTorrentEngine.cjs',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return requireCjs(c);
    }
  }
  return requireCjs('./fastTorrentEngine.cjs');
}

const torrentBufferCache = new Map<number, { buf: Buffer; ts: number }>();

async function fetchFileListTorrentBuffer(torrentId: number): Promise<Buffer> {
  const cached = torrentBufferCache.get(torrentId);
  if (cached && Date.now() - cached.ts < 30 * 60 * 1000) {
    return cached.buf;
  }
  await Promise.race([
    ensureFileListTrackerIpUnlocked(false),
    new Promise((r) => setTimeout(r, 2500)),
  ]);
  let session = loadFileListSession();
  const fetchTorrent = async (s: { passkey: string; cookie: string }) => {
    const r = await fetch(
      `https://filelist.io/download.php?id=${torrentId}&passkey=${encodeURIComponent(s.passkey)}`,
      {
        headers: { 'User-Agent': USER_AGENT, Cookie: s.cookie },
        signal: AbortSignal.timeout(12_000),
      }
    );
    if (!r.ok) throw new Error(`Download .torrent HTTP ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  };

  let torrentBuf = await fetchTorrent(session);
  if (torrentBuf.length < 100 || torrentBuf.toString('utf8', 0, 15).includes('<!DOCTYPE')) {
    session = await authenticateFileList();
    torrentBuf = await fetchTorrent(session);
  }
  if (torrentBuf.length < 100 || torrentBuf.toString('utf8', 0, 15).includes('<!DOCTYPE')) {
    throw new Error('Fișier .torrent invalid de pe FileList.');
  }
  torrentBufferCache.set(torrentId, { buf: torrentBuf, ts: Date.now() });
  if (torrentBufferCache.size > 40) {
    const oldest = torrentBufferCache.keys().next().value;
    if (oldest !== undefined) torrentBufferCache.delete(oldest);
  }
  return torrentBuf;
}

async function fetchRutorTorrentBuffer(rutorId: number): Promise<Buffer | null> {
  const cacheKey = -Math.abs(rutorId);
  const cached = torrentBufferCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 30 * 60 * 1000) {
    return cached.buf;
  }
  try {
    const r = await fetch(`https://d.rutor.info/download/${Math.abs(rutorId)}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(4500),
    });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 100 || buf[0] !== 0x64 || buf.toString('utf8', 0, 15).includes('<!DOCTYPE')) {
      return null;
    }
    torrentBufferCache.set(cacheKey, { buf, ts: Date.now() });
    if (torrentBufferCache.size > 40) {
      const oldest = torrentBufferCache.keys().next().value;
      if (oldest !== undefined) torrentBufferCache.delete(oldest);
    }
    return buf;
  } catch {
    return null;
  }
}

async function createMusicTorrentEngine(
  torrentId: number,
  tmpDir: string
): Promise<{ engine: any; readyTimeoutMs: number }> {
  const torrentStream = getTorrentEngineCtor();
  const peerId = `-qB4650-${crypto.randomBytes(6).toString('hex')}`;

  if (torrentId > 0) {
    const torrentBuf = await fetchFileListTorrentBuffer(torrentId);
    const engine = torrentStream(torrentBuf, {
      tmp: tmpDir,
      id: peerId,
      dht: false,
      tracker: true,
      connections: 80,
      uploads: 4,
      verify: true,
    });
    return { engine, readyTimeoutMs: 20_000 };
  }

  const ext = externalMusicTorrentById.get(torrentId);
  if (!ext) {
    throw new Error('Sursa torentului a expirat din memorie. Reîncarcă lista sau lipește din nou linkul Magnet.');
  }

  const cleanTrackers = Array.from(
    new Set([...(ext.trackers || []), ...DEFAULT_PUBLIC_MUSIC_TRACKERS])
  ).filter((tr) => /^(udp|http|https):\/\/[\x21-\x7E]+$/i.test(tr));

  if (ext.torrentBuf) {
    const engine = torrentStream(ext.torrentBuf, {
      tmp: tmpDir,
      id: peerId,
      dht: true,
      tracker: true,
      trackers: cleanTrackers,
      connections: 80,
      uploads: 4,
      verify: true,
    });
    return { engine, readyTimeoutMs: 25_000 };
  }

  if (ext.source === 'rutor' && ext.rutorId) {
    const rutorBuf = await fetchRutorTorrentBuffer(ext.rutorId);
    if (rutorBuf) {
      const engine = torrentStream(rutorBuf, {
        tmp: tmpDir,
        id: peerId,
        dht: true,
        tracker: true,
        trackers: cleanTrackers,
        connections: 80,
        uploads: 4,
        verify: true,
      });
      return { engine, readyTimeoutMs: 22_000 };
    }
  }

  const magnetSource =
    ext.magnetUri ||
    (ext.infoHash ? `magnet:?xt=urn:btih:${ext.infoHash}` : '');
  if (!magnetSource) {
    throw new Error('Link Magnet indisponibil pentru acest album.');
  }
  const engine = torrentStream(magnetSource, {
    tmp: tmpDir,
    id: peerId,
    dht: true,
    tracker: true,
    trackers: cleanTrackers,
    connections: 90,
    uploads: 4,
    verify: true,
  });
  return { engine, readyTimeoutMs: 35_000 };
}

// ==================== LIVE INSTANT FLAC TORRENT STREAMING POOL ====================
interface ActiveFlacStreamSession {
  torrentId: number;
  engine: any;
  tmpDir: string;
  tracks: FlacTorrentStreamTrack[];
  audioFileByIndex: Map<number, any>;
  coverFile: any | null;
  lastAccessAt: number;
  selectedFileIndex: number | null;
}

const activeFlacStreamSessions = new Map<number, ActiveFlacStreamSession>();
const inFlightFlacStreamSessions = new Map<number, Promise<ActiveFlacStreamSession>>();
const MAX_FLAC_STREAM_SESSIONS = 3;
const FLAC_STREAM_IDLE_MS = 12 * 60 * 1000;

function getFlacStreamCacheRoot(): string {
  const candidates = [
    '/share/CACHEDEV6_DATA/filmio/qnap/data/torrent-cache/flac-stream',
    '/tmp/aether-torrents/flac-stream',
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.dirname(dir))) {
      try {
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        return dir;
      } catch {
        // try next
      }
    }
  }
  const fallback = path.join(getMusicLibraryRoot(), '.filmio-flac-stream');
  try {
    if (!fs.existsSync(fallback)) fs.mkdirSync(fallback, { recursive: true });
  } catch {
    // ignore
  }
  return fallback;
}

function destroyFlacStreamSession(torrentId: number): void {
  const sess = activeFlacStreamSessions.get(torrentId);
  if (!sess) return;
  activeFlacStreamSessions.delete(torrentId);
  try {
    sess.engine?.destroy();
  } catch {
    // ignore
  }
  try {
    fs.rmSync(sess.tmpDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
}

function pruneFlacStreamSessions(keepTorrentId?: number): void {
  const now = Date.now();
  for (const [id, sess] of Array.from(activeFlacStreamSessions.entries())) {
    if (id !== keepTorrentId && now - sess.lastAccessAt > FLAC_STREAM_IDLE_MS) {
      destroyFlacStreamSession(id);
    }
  }
  while (activeFlacStreamSessions.size > MAX_FLAC_STREAM_SESSIONS) {
    let oldestId: number | null = null;
    let oldestTs = Infinity;
    for (const [id, sess] of activeFlacStreamSessions.entries()) {
      if (id === keepTorrentId) continue;
      if (sess.lastAccessAt < oldestTs) {
        oldestTs = sess.lastAccessAt;
        oldestId = id;
      }
    }
    if (oldestId === null) break;
    destroyFlacStreamSession(oldestId);
  }
}

async function getOrOpenFlacStreamSession(torrentId: number): Promise<ActiveFlacStreamSession> {
  const existing = activeFlacStreamSessions.get(torrentId);
  if (existing) {
    existing.lastAccessAt = Date.now();
    return existing;
  }
  const inflight = inFlightFlacStreamSessions.get(torrentId);
  if (inflight) return inflight;

  const job = (async () => {
    const safeDirKey = torrentId < 0 ? `ext_${Math.abs(torrentId)}` : `t_${torrentId}`;
    const tmpDir = path.join(getFlacStreamCacheRoot(), safeDirKey);
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

    const { engine, readyTimeoutMs } = await createMusicTorrentEngine(torrentId, tmpDir);

    await new Promise<void>((resolve, reject) => {
      const readyTimer = setTimeout(() => {
        try {
          engine.destroy();
        } catch {
          // ignore
        }
        reject(new Error('Timeout metadata torent (niciun seeder activ în DHT/tracker).'));
      }, readyTimeoutMs);
      engine.once('ready', () => {
        clearTimeout(readyTimer);
        resolve();
      });
      engine.once('error', (err: Error) => {
        clearTimeout(readyTimer);
        reject(err);
      });
    });

    const allFiles: any[] = Array.isArray(engine.files) ? engine.files : [];
    const audioFileByIndex = new Map<number, any>();
    let coverFile: any | null = null;
    const tracks: FlacTorrentStreamTrack[] = [];

    // Deselect everything initially so swarm bandwidth goes 100% to the track being played
    for (const f of allFiles) {
      try {
        f.deselect?.();
      } catch {
        // ignore
      }
      if (!coverFile && isArtworkFilename(f.name)) {
        coverFile = f;
      }
    }

    const audioEntries = allFiles
      .map((f, origIdx) => ({ f, origIdx }))
      .filter(({ f }) => isSupportedAudioFilename(f.name));

    const parsedEntries: Array<{ track: FlacTorrentStreamTrack; folderKey: string }> = [];
    for (let i = 0; i < audioEntries.length; i++) {
      const { f, origIdx } = audioEntries[i];
      const ext = path.extname(f.name).toLowerCase() || '.flac';
      const cleanExt = ext.replace(/^\./, '') || 'flac';
      const parsed = parseTorrentTrackFilename(f.path || f.name, i);
      const codec =
        cleanExt === 'flac'
          ? 'FLAC'
          : cleanExt === 'wav'
            ? 'WAV'
            : cleanExt === 'mp3'
              ? 'MP3'
              : cleanExt === 'm4a' || cleanExt === 'alac'
                ? 'ALAC'
                : cleanExt.toUpperCase();
      audioFileByIndex.set(origIdx, f);
      parsedEntries.push({
        folderKey: parsed.folderKey,
        track: {
          torrentId,
          fileIndex: origIdx,
          title: parsed.title,
          trackNumber: parsed.trackNumber,
          discNumber: parsed.discNumber,
          ext,
          codec,
          sizeBytes: Number(f.length || 0),
          streamPath: `/api/music-library/torrents/stream/${torrentId}/${origIdx}.${cleanExt}`,
        },
      });
    }

    parsedEntries.sort((a, b) => {
      if (a.track.discNumber !== b.track.discNumber) return a.track.discNumber - b.track.discNumber;
      const folderCmp = a.folderKey.localeCompare(b.folderKey, undefined, {
        numeric: true,
        sensitivity: 'base',
      });
      if (folderCmp !== 0) return folderCmp;
      if (a.track.trackNumber !== b.track.trackNumber) {
        return a.track.trackNumber - b.track.trackNumber;
      }
      return a.track.title.localeCompare(b.track.title, undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    });

    // Assign sequential disc indices when distinct subfolders share discNumber=1 (e.g. Oxygene 1 / 7-13 / 3)
    const distinctFolders = Array.from(new Set(parsedEntries.map((e) => e.folderKey).filter(Boolean)));
    const hasSubfolderDiscs = distinctFolders.length > 1;
    for (const entry of parsedEntries) {
      if (hasSubfolderDiscs && entry.track.discNumber === 1 && entry.folderKey) {
        entry.track.discNumber = distinctFolders.indexOf(entry.folderKey) + 1;
      }
      tracks.push(entry.track);
    }

    const session: ActiveFlacStreamSession = {
      torrentId,
      engine,
      tmpDir,
      tracks,
      audioFileByIndex,
      coverFile,
      lastAccessAt: Date.now(),
      selectedFileIndex: null,
    };
    activeFlacStreamSessions.set(torrentId, session);
    pruneFlacStreamSessions(torrentId);
    return session;
  })();

  inFlightFlacStreamSessions.set(torrentId, job);
  try {
    return await job;
  } finally {
    inFlightFlacStreamSessions.delete(torrentId);
  }
}

// ==================== BACKGROUND DOWNLOADS + INSTANT CANCEL ====================
interface DownloadRuntimeController {
  cancelled: boolean;
  cancel: () => void;
}
const activeDownloadControllers = new Map<string, DownloadRuntimeController>();

function cancelFlacDownloadJob(jobId: string): boolean {
  const cleanId = String(jobId || '').trim();
  if (!cleanId) return false;
  const ctrl = activeDownloadControllers.get(cleanId);
  if (ctrl) {
    ctrl.cancelled = true;
    try {
      ctrl.cancel();
    } catch {
      // ignore
    }
    activeDownloadControllers.delete(cleanId);
  }
  const job = activeDownloads.get(cleanId);
  if (job) {
    job.status = 'cancelled';
    job.speedBps = 0;
    job.finishedAt = Date.now();
    activeDownloads.delete(cleanId);
    return true;
  }
  return Boolean(ctrl);
}

async function startFlacTorrentDownload(params: {
  torrentId: number;
  title?: string;
  artist?: string;
  album?: string;
}): Promise<FlacDownloadJob> {
  const torrentId = Math.trunc(Number(params.torrentId));
  if (!Number.isInteger(torrentId) || torrentId === 0) {
    throw new Error('ID torent invalid.');
  }

  const existing = Array.from(activeDownloads.values()).find(
    (j) => j.torrentId === torrentId && (j.status === 'starting' || j.status === 'downloading' || j.status === 'indexing')
  );
  if (existing) return existing;

  const jobId = `fl_dl_${torrentId}_${Date.now().toString(36)}`;
  const folderName = sanitizeMusicFolderName(
    params.artist && params.album
      ? `${params.artist} - ${params.album}`
      : params.title || `Album_${torrentId}`
  );

  const job: FlacDownloadJob = {
    jobId,
    torrentId,
    title: params.title || folderName,
    artist: params.artist || 'FLAC Album',
    album: params.album || folderName,
    folderName,
    status: 'starting',
    percent: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    speedBps: 0,
    peers: 0,
    filesDone: 0,
    filesTotal: 0,
    startedAt: Date.now(),
  };
  activeDownloads.set(jobId, job);

  let engine: any = null;
  let flacJobTmpDir = '';
  let targetDir = '';
  let activeAbortCurrentStream: (() => void) | null = null;

  const cleanupFlacTmp = () => {
    if (!flacJobTmpDir) return;
    try {
      fs.rmSync(flacJobTmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  };

  const cleanupPartialTargetFiles = () => {
    if (!targetDir || !fs.existsSync(targetDir)) return;
    try {
      const items = fs.readdirSync(targetDir);
      for (const name of items) {
        if (name.endsWith('.part')) {
          try {
            fs.unlinkSync(path.join(targetDir, name));
          } catch {
            // ignore
          }
        }
      }
      const remaining = fs.readdirSync(targetDir);
      if (remaining.length === 0) {
        fs.rmSync(targetDir, { recursive: true, force: true });
      }
    } catch {
      // ignore
    }
  };

  const controller: DownloadRuntimeController = {
    cancelled: false,
    cancel: () => {
      try {
        activeAbortCurrentStream?.();
      } catch {
        // ignore
      }
      try {
        engine?.destroy();
      } catch {
        // ignore
      }
      cleanupFlacTmp();
      cleanupPartialTargetFiles();
    },
  };
  activeDownloadControllers.set(jobId, controller);

  // Run background download asynchronously
  void (async () => {
    try {
      // Avoid duplicate tracker announce on the same infoHash if a stream engine is open
      destroyFlacStreamSession(torrentId);
      if (controller.cancelled) return;

      const root = getMusicLibraryRoot();
      targetDir = path.join(root, folderName);
      if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
      flacJobTmpDir = path.join(root, '.filmio-flac-tmp', jobId);
      if (!fs.existsSync(flacJobTmpDir)) fs.mkdirSync(flacJobTmpDir, { recursive: true });

      const created = await createMusicTorrentEngine(torrentId, flacJobTmpDir);
      if (controller.cancelled) {
        try {
          created.engine.destroy();
        } catch {
          // ignore
        }
        return;
      }
      engine = created.engine;

      await new Promise<void>((resolve, reject) => {
        if (controller.cancelled) {
          reject(new Error('Anulat'));
          return;
        }
        const readyTimer = setTimeout(() => {
          reject(new Error('Timeout conectare la metadata torent.'));
        }, Math.max(25_000, created.readyTimeoutMs));
        activeAbortCurrentStream = () => {
          clearTimeout(readyTimer);
          reject(new Error('Anulat'));
        };
        engine.once('ready', () => {
          clearTimeout(readyTimer);
          resolve();
        });
        engine.once('error', (err: Error) => {
          clearTimeout(readyTimer);
          reject(err);
        });
      });

      if (controller.cancelled) return;

      const allFiles: any[] = Array.isArray(engine.files) ? engine.files : [];
      const wantedFiles = allFiles.filter(
        (f) => isSupportedAudioFilename(f.name) || isArtworkFilename(f.name)
      );
      if (wantedFiles.length === 0) {
        throw new Error('Torentul nu conține fișiere audio suportate (FLAC/ALAC/WAV/MP3).');
      }

      job.status = 'downloading';
      job.filesTotal = wantedFiles.length;
      job.totalBytes = wantedFiles.reduce((acc, f) => acc + Number(f.length || 0), 0);

      let prevBytes = 0;
      let prevTime = Date.now();
      const progressTimer = setInterval(() => {
        if (controller.cancelled) return;
        const now = Date.now();
        const dt = Math.max(0.25, (now - prevTime) / 1000);
        const curBytes = job.downloadedBytes;
        job.speedBps = Math.max(0, Math.round((curBytes - prevBytes) / dt));
        prevBytes = curBytes;
        prevTime = now;
        job.peers = Number(engine?.swarm?.wires?.length || 0);
        if (job.totalBytes > 0) {
          job.percent = Math.min(99, Math.round((job.downloadedBytes / job.totalBytes) * 100));
        }
      }, 1000);

      try {
        for (const f of wantedFiles) {
          if (controller.cancelled) break;
          const safeBase = sanitizeMusicFolderName(path.basename(f.name));
          const outPath = path.join(targetDir, safeBase);
          const tmpOut = `${outPath}.part`;

          await new Promise<void>((resolve, reject) => {
            const rs = f.createReadStream();
            const ws = fs.createWriteStream(tmpOut);
            let fileTimer = setTimeout(() => {
              rs.destroy(new Error('Torentul nu are seederi activi (timeout 90s).'));
            }, 90_000);

            activeAbortCurrentStream = () => {
              clearTimeout(fileTimer);
              try {
                rs.destroy();
              } catch {
                // ignore
              }
              try {
                ws.destroy();
              } catch {
                // ignore
              }
              reject(new Error('Anulat'));
            };

            rs.on('data', (chunk: Buffer) => {
              if (controller.cancelled) {
                activeAbortCurrentStream?.();
                return;
              }
              job.downloadedBytes += chunk.length;
              clearTimeout(fileTimer);
              fileTimer = setTimeout(() => {
                rs.destroy(new Error('Conexiunea P2P s-a oprit (timeout 90s).'));
              }, 90_000);
            });
            rs.on('error', (err: Error) => {
              clearTimeout(fileTimer);
              ws.destroy();
              reject(err);
            });
            ws.on('error', (err: Error) => {
              clearTimeout(fileTimer);
              rs.destroy();
              reject(err);
            });
            ws.on('finish', () => {
              clearTimeout(fileTimer);
              if (controller.cancelled) {
                resolve();
                return;
              }
              try {
                fs.renameSync(tmpOut, outPath);
              } catch {
                // ignore
              }
              job.filesDone += 1;
              resolve();
            });
            rs.pipe(ws);
          });
        }
      } finally {
        clearInterval(progressTimer);
        activeAbortCurrentStream = null;
      }

      try {
        engine.destroy();
      } catch {
        // ignore
      }
      cleanupFlacTmp();

      if (controller.cancelled) {
        cleanupPartialTargetFiles();
        return;
      }

      job.status = 'indexing';
      job.percent = 99;
      job.speedBps = 0;
      await scanLocalMusicLibrary(true);
      job.status = 'done';
      job.percent = 100;
      job.finishedAt = Date.now();
    } catch (err) {
      try {
        engine?.destroy();
      } catch {
        // ignore
      }
      cleanupFlacTmp();
      if (controller.cancelled) {
        cleanupPartialTargetFiles();
        return;
      }
      cleanupPartialTargetFiles();
      job.status = 'error';
      job.speedBps = 0;
      job.error = err instanceof Error ? err.message : 'Eroare descărcare FLAC.';
      job.finishedAt = Date.now();
    } finally {
      activeDownloadControllers.delete(jobId);
    }
  })();

  return job;
}

async function readJsonBody(
  req: IncomingMessage,
  maxBytes = 128 * 1024
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new Error('Payload too large');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
}

async function waitForFirstTorrentChunk(
  rs: NodeJS.ReadableStream & { destroy?: () => void; pause?: () => void },
  req: IncomingMessage,
  timeoutMs = 8500
): Promise<Buffer | null> {
  return new Promise<Buffer | null>((resolve) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      rs.off('data', onData);
      rs.off('end', onEnd);
      rs.off('error', onErr);
      req.off('close', onAbort);
    };
    const finish = (buf: Buffer | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(buf);
    };
    const onData = (chunk: Buffer | string) => {
      rs.pause?.();
      finish(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    };
    const onEnd = () => finish(null);
    const onErr = () => finish(null);
    const onAbort = () => {
      try {
        rs.destroy?.();
      } catch {
        // ignore
      }
      finish(null);
    };
    const timer = setTimeout(() => {
      try {
        rs.destroy?.();
      } catch {
        // ignore
      }
      finish(null);
    }, timeoutMs);
    rs.on('data', onData);
    rs.on('end', onEnd);
    rs.on('error', onErr);
    req.on('close', onAbort);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Private-Network': 'true',
  });
  res.end(JSON.stringify(payload));
}

export async function handleMusicLibraryRequest(
  req: IncomingMessage,
  res: ServerResponse
): Promise<boolean> {
  const rawUrl = req.url || '/';
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl, 'http://localhost');
  } catch {
    return false;
  }
  const pathname = parsedUrl.pathname;
  if (!pathname.startsWith('/api/music-library')) return false;

  try {
    // 1. Cover art serving
    const coverMatch = /^\/api\/music-library\/cover\/(alb_[a-f0-9]+)\.jpg$/i.exec(pathname);
    if (coverMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const coversDir = path.resolve(getCoversDir(getMusicLibraryRoot()));
      const coverPath = path.resolve(coversDir, `${coverMatch[1]}.jpg`);
      if (!coverPath.startsWith(coversDir + path.sep) || !fs.existsSync(coverPath)) {
        res.writeHead(404);
        res.end();
        return true;
      }
      const stat = fs.statSync(coverPath);
      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Content-Length': String(stat.size),
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*',
      });
      if (req.method === 'HEAD') {
        res.end();
        return true;
      }
      fs.createReadStream(coverPath).pipe(res);
      return true;
    }

    // 2. Local Audio Streaming (Bit-Perfect Raw Range OR Sonos 24-bit/48kHz Live FLAC DSP Resample)
    const streamMatch = /^\/api\/music-library\/stream\/(trk_[a-f0-9]+)\.[a-z0-9]+$/i.exec(pathname);
    if (streamMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const found = await getLocalLibraryTrackById(streamMatch[1]);
      if (!found) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Local track not found');
        return true;
      }

      const arcMode = (parsedUrl.searchParams.get('arc') || '').trim().toLowerCase();
      const arcStartSec = Math.max(0, Math.floor(Number(parsedUrl.searchParams.get('start') || 0)));
      const wantsArcMp3 = arcMode === '320' || arcMode === 'mp3' || arcMode === '1';

      if (wantsArcMp3) {
        res.writeHead(200, {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Private-Network': 'true',
        });
        if (req.method === 'HEAD') {
          res.end();
          return true;
        }
        const ffArgs = [
          '-hide_banner',
          '-loglevel',
          'error',
          ...(arcStartSec > 0 ? ['-ss', String(arcStartSec)] : []),
          '-i',
          found.fullPath,
          '-vn',
          '-ar',
          '44100',
          '-ac',
          '2',
          '-c:a',
          'libmp3lame',
          '-b:a',
          '320k',
          '-f',
          'mp3',
          'pipe:1',
        ];
        const ff = spawn(getFfmpegBinary(), ffArgs, { stdio: ['ignore', 'pipe', 'ignore'] });
        req.on('close', () => {
          try {
            ff.kill('SIGKILL');
          } catch {
            // ignore
          }
        });
        ff.on('error', () => {
          if (!res.writableEnded) res.end();
        });
        ff.stdout.pipe(res);
        return true;
      }

      const targetRate = Number(parsedUrl.searchParams.get('targetRate') || 0);
      const targetBits = Number(parsedUrl.searchParams.get('targetBits') || 24);
      const needsResample =
        targetRate >= 44100 &&
        targetRate <= 192000 &&
        (found.track.sampleRateHz > targetRate || found.track.bitDepth > targetBits);

      if (needsResample) {
        res.writeHead(200, {
          'Content-Type': 'audio/flac',
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        });
        if (req.method === 'HEAD') {
          res.end();
          return true;
        }
        const sampleFmt = targetBits >= 24 ? 's32' : 's16';
        const ff = spawn(
          getFfmpegBinary(),
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-i',
            found.fullPath,
            '-vn',
            '-ar',
            String(targetRate),
            '-sample_fmt',
            sampleFmt,
            '-c:a',
            'flac',
            '-compression_level',
            '3',
            '-f',
            'flac',
            'pipe:1',
          ],
          { stdio: ['ignore', 'pipe', 'ignore'] }
        );
        req.on('close', () => {
          try {
            ff.kill('SIGKILL');
          } catch {
            // ignore
          }
        });
        ff.stdout.pipe(res);
        return true;
      }

      // Bit-Perfect Direct HTTP Range Serving (zero re-encoding, full seek support!)
      const stat = fs.statSync(found.fullPath);
      const total = stat.size;
      const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
      const m = /^bytes=(\d+)-(\d*)$/i.exec(rangeHeader);
      const start = m ? Math.min(Math.max(0, Number(m[1])), Math.max(0, total - 1)) : 0;
      const end =
        m && m[2] ? Math.min(Math.max(start, Number(m[2])), Math.max(0, total - 1)) : total - 1;
      const isPartial = Boolean(m);
      const len = Math.max(0, end - start + 1);

      res.writeHead(isPartial ? 206 : 200, {
        'Content-Type': getMimeTypeForExt(found.track.ext),
        'Accept-Ranges': 'bytes',
        'Content-Length': String(len),
        ...(isPartial ? { 'Content-Range': `bytes ${start}-${end}/${total}` } : {}),
        'Cache-Control': 'public, max-age=3600',
        'Access-Control-Allow-Origin': '*',
      });
      if (req.method === 'HEAD') {
        res.end();
        return true;
      }
      const stream = fs.createReadStream(found.fullPath, { start, end });
      stream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      req.on('close', () => stream.destroy());
      stream.pipe(res);
      return true;
    }

    // 3. Library Index & Rescan
    if (pathname === '/api/music-library/index' && req.method === 'GET') {
      const force = parsedUrl.searchParams.get('rescan') === '1';
      const payload = await scanLocalMusicLibrary(force);
      sendJson(res, 200, payload);
      return true;
    }

    // 4. Unified FLAC Torrents Search (FileList + Rutor Hi-Res/FLAC)
    if (pathname === '/api/music-library/torrents/search' && req.method === 'GET') {
      const q = (parsedUrl.searchParams.get('q') || '').trim();
      const losslessOnly = parsedUrl.searchParams.get('losslessOnly') !== '0';
      const rawSource = (parsedUrl.searchParams.get('source') || 'all').trim().toLowerCase();
      const source: 'all' | 'filelist' | 'rutor' =
        rawSource === 'filelist' ? 'filelist' : rawSource === 'rutor' ? 'rutor' : 'all';
      const items = await searchAllMusicTorrents(q, losslessOnly, source);
      sendJson(res, 200, { ok: true, query: q, losslessOnly, source, items });
      return true;
    }

    // 4b. Import External Magnet Link or .torrent File (e.g. copied/downloaded from RuTracker in user's browser)
    if (pathname === '/api/music-library/torrents/import' && req.method === 'POST') {
      const body = await readJsonBody(req, 6 * 1024 * 1024);
      const item = importExternalMusicTorrent({
        magnetUri: typeof body.magnetUri === 'string' ? body.magnetUri : undefined,
        torrentBase64: typeof body.torrentBase64 === 'string' ? body.torrentBase64 : undefined,
        filename: typeof body.filename === 'string' ? body.filename : undefined,
        title: typeof body.title === 'string' ? body.title : undefined,
      });
      sendJson(res, 200, { ok: true, item });
      return true;
    }

    // 5. Start Background FLAC Torrent Download to QNAP Samsung SSD
    if (pathname === '/api/music-library/torrents/download' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const job = await startFlacTorrentDownload({
        torrentId: Number(body.torrentId || 0),
        title: typeof body.title === 'string' ? body.title : undefined,
        artist: typeof body.artist === 'string' ? body.artist : undefined,
        album: typeof body.album === 'string' ? body.album : undefined,
      });
      sendJson(res, 200, { ok: true, job });
      return true;
    }

    // 6. Active Download Jobs Status
    if (pathname === '/api/music-library/downloads' && req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        downloads: Array.from(activeDownloads.values()).sort(
          (a, b) => b.startedAt - a.startedAt
        ),
      });
      return true;
    }

    // 6b. Cancel or Dismiss a FLAC Download Job (immediately aborts P2P + deletes .part/tmp)
    if (pathname === '/api/music-library/downloads/cancel' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const jobId = String(body.jobId || '').trim();
      const cancelled = cancelFlacDownloadJob(jobId);
      sendJson(res, 200, {
        ok: true,
        cancelled,
        downloads: Array.from(activeDownloads.values()).sort(
          (a, b) => b.startedAt - a.startedAt
        ),
      });
      return true;
    }

    // 6c. Inspect FLAC Torrent Tracklist for Instant Streaming (<0.4s, zero audio download)
    const filesMatch = /^\/api\/music-library\/torrents\/(-?\d+)\/files$/i.exec(pathname);
    if (filesMatch && req.method === 'GET') {
      const torrentId = Number(filesMatch[1]);
      const sess = await getOrOpenFlacStreamSession(torrentId);
      sendJson(res, 200, {
        ok: true,
        torrentId,
        tracks: sess.tracks,
        coverUrl: sess.coverFile
          ? `/api/music-library/torrents/cover/${torrentId}`
          : undefined,
      });
      return true;
    }

    // 6d. Serve Album Cover directly from inside a FLAC Torrent (with strict 4.5s timeout so browser never hangs)
    const torrentCoverMatch = /^\/api\/music-library\/torrents\/cover\/(-?\d+)$/i.exec(pathname);
    if (torrentCoverMatch && req.method === 'GET') {
      const torrentId = Number(torrentCoverMatch[1]);
      const sess = await getOrOpenFlacStreamSession(torrentId);
      if (!sess.coverFile || sess.coverFile.length > 8 * 1024 * 1024) {
        res.writeHead(404);
        res.end();
        return true;
      }
      try {
        if (typeof sess.coverFile.select === 'function') sess.coverFile.select();
        const buf = await new Promise<Buffer>((resolve, reject) => {
          const chunks: Buffer[] = [];
          let total = 0;
          let settled = false;
          const rs = sess.coverFile.createReadStream();
          const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            try {
              rs.destroy();
            } catch {
              // ignore
            }
            reject(new Error('Cover timeout'));
          }, 4500);
          rs.on('data', (chunk: Buffer) => {
            total += chunk.length;
            if (total > 8 * 1024 * 1024) {
              clearTimeout(timer);
              if (!settled) {
                settled = true;
                try {
                  rs.destroy();
                } catch {
                  // ignore
                }
                reject(new Error('Cover too large'));
              }
              return;
            }
            chunks.push(chunk);
          });
          rs.on('end', () => {
            clearTimeout(timer);
            if (!settled) {
              settled = true;
              resolve(Buffer.concat(chunks));
            }
          });
          rs.on('error', (err: Error) => {
            clearTimeout(timer);
            if (!settled) {
              settled = true;
              reject(err);
            }
          });
        });
        if (!buf.length) {
          res.writeHead(404);
          res.end();
          return true;
        }
        const ext = path.extname(sess.coverFile.name || '').toLowerCase();
        res.writeHead(200, {
          'Content-Type': ext === '.png' ? 'image/png' : 'image/jpeg',
          'Content-Length': String(buf.length),
          'Cache-Control': 'public, max-age=86400',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(buf);
      } catch {
        if (!res.headersSent) {
          res.writeHead(404);
          res.end();
        }
      }
      return true;
    }

    // 6e. Direct Live FLAC Torrent Audio Streaming (Bit-Perfect Range 206 OR live Sonos 24/48 DSP!)
    const torrentStreamMatch =
      /^\/api\/music-library\/torrents\/stream\/(-?\d+)\/(\d+)\.([a-z0-9]+)$/i.exec(pathname);
    if (torrentStreamMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const torrentId = Number(torrentStreamMatch[1]);
      const fileIndex = Number(torrentStreamMatch[2]);
      const sess = await getOrOpenFlacStreamSession(torrentId);
      sess.lastAccessAt = Date.now();
      const targetFile = sess.audioFileByIndex.get(fileIndex);
      if (!targetFile) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Torrent track not found');
        return true;
      }

      // Focus 100% of swarm bandwidth on the currently streamed track
      if (sess.selectedFileIndex !== fileIndex) {
        for (const [idx, f] of sess.audioFileByIndex.entries()) {
          try {
            if (idx === fileIndex) f.select?.();
            else f.deselect?.();
          } catch {
            // ignore
          }
        }
        sess.selectedFileIndex = fileIndex;
      }

      const arcMode = (parsedUrl.searchParams.get('arc') || '').trim().toLowerCase();
      const wantsArcMp3 = arcMode === '320' || arcMode === 'mp3' || arcMode === '1';
      const targetRate = Number(parsedUrl.searchParams.get('targetRate') || 0);
      const targetBits = Number(parsedUrl.searchParams.get('targetBits') || 24);
      const ext = path.extname(targetFile.name || '').toLowerCase() || '.flac';
      const total = Number(targetFile.length || 0);

      if (wantsArcMp3 && ext !== '.mp3') {
        if (req.method === 'HEAD') {
          res.writeHead(200, {
            'Content-Type': 'audio/mpeg',
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Private-Network': 'true',
          });
          res.end();
          return true;
        }
        const rs = targetFile.createReadStream();
        const firstChunk = await waitForFirstTorrentChunk(rs, req, 8500);
        if (!firstChunk) {
          if (!res.headersSent) {
            sendJson(res, 504, {
              ok: false,
              error: 'Seederii acestui torent FLAC nu răspund.',
            });
          }
          return true;
        }
        res.writeHead(200, {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Private-Network': 'true',
        });
        const bin = getFfmpegBinary();
        const ffArgs = [
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          'pipe:0',
          '-vn',
          '-ar',
          '44100',
          '-ac',
          '2',
          '-c:a',
          'libmp3lame',
          '-b:a',
          '320k',
          '-f',
          'mp3',
          'pipe:1',
        ];
        const proc = spawn(bin, ffArgs, { stdio: ['pipe', 'pipe', 'ignore'] });
        rs.on('error', () => {
          try {
            proc.kill('SIGKILL');
          } catch {
            // ignore
          }
          if (!res.writableEnded) res.end();
        });
        proc.stdin?.on('error', () => {
          // ignore EPIPE
        });
        proc.stdout.pipe(res);
        proc.stdin?.write(firstChunk);
        rs.pipe(proc.stdin);
        req.on('close', () => {
          try {
            rs.destroy();
          } catch {
            // ignore
          }
          try {
            proc.kill('SIGKILL');
          } catch {
            // ignore
          }
        });
        proc.on('error', () => {
          if (!res.writableEnded) res.end();
        });
        return true;
      }

      if (targetRate > 0 && targetRate <= 48000 && ext === '.flac') {
        res.writeHead(200, {
          'Content-Type': 'audio/flac',
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        });
        if (req.method === 'HEAD') {
          res.end();
          return true;
        }
        const rs = targetFile.createReadStream();
        const bin = getFfmpegBinary();
        const sampleFmt = targetBits >= 24 ? 's32' : 's16';
        const ffArgs = [
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          'pipe:0',
          '-vn',
          '-c:a',
          'flac',
          '-ar',
          String(targetRate),
          '-sample_fmt',
          sampleFmt,
          ...(targetBits >= 24 ? ['-bits_per_raw_sample', '24'] : []),
          '-f',
          'flac',
          'pipe:1',
        ];
        const proc = spawn(bin, ffArgs, { stdio: ['pipe', 'pipe', 'ignore'] });
        rs.on('error', () => {
          try {
            proc.kill('SIGKILL');
          } catch {
            // ignore
          }
          if (!res.writableEnded) res.end();
        });
        proc.stdin?.on('error', () => {
          // ignore EPIPE
        });
        rs.pipe(proc.stdin);
        proc.stdout.pipe(res);
        req.on('close', () => {
          try {
            rs.destroy();
          } catch {
            // ignore
          }
          try {
            proc.kill('SIGKILL');
          } catch {
            // ignore
          }
        });
        proc.on('error', () => {
          if (!res.writableEnded) res.end();
        });
        return true;
      }

      // Raw Bit-Perfect HTTP Range streaming straight from P2P peers
      const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
      const m = /^bytes=(\d+)-(\d*)$/i.exec(rangeHeader);
      const start = m ? Math.min(Math.max(0, Number(m[1])), Math.max(0, total - 1)) : 0;
      const end =
        m && m[2] ? Math.min(Math.max(start, Number(m[2])), Math.max(0, total - 1)) : Math.max(0, total - 1);
      const isPartial = Boolean(m);
      const chunkSize = Math.max(0, end - start + 1);

      if (req.method === 'HEAD') {
        res.writeHead(isPartial ? 206 : 200, {
          'Content-Type': getMimeTypeForExt(ext),
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunkSize),
          ...(isPartial ? { 'Content-Range': `bytes ${start}-${end}/${total}` } : {}),
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Private-Network': 'true',
          'Cache-Control': 'no-store',
        });
        res.end();
        return true;
      }

      const rs = targetFile.createReadStream({ start, end });
      const firstChunk = await waitForFirstTorrentChunk(rs, req, 8500);
      if (!firstChunk) {
        if (!res.headersSent) {
          sendJson(res, 504, {
            ok: false,
            error: 'Seederii acestui torent FLAC nu răspund.',
          });
        }
        return true;
      }
      res.writeHead(isPartial ? 206 : 200, {
        'Content-Type': getMimeTypeForExt(ext),
        'Accept-Ranges': 'bytes',
        'Content-Length': String(chunkSize),
        ...(isPartial ? { 'Content-Range': `bytes ${start}-${end}/${total}` } : {}),
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Private-Network': 'true',
        'Cache-Control': 'no-store',
      });
      rs.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      req.on('close', () => {
        try {
          rs.destroy();
        } catch {
          // ignore
        }
      });
      res.write(firstChunk);
      rs.pipe(res);
      return true;
    }

    // 7. Artist Editorial Portrait & Related Artists (Deezer public metadata, cached)
    if (pathname === '/api/music-library/artist-extra' && req.method === 'GET') {
      const name = (parsedUrl.searchParams.get('name') || '').trim();
      if (!name) {
        sendJson(res, 400, { ok: false, error: 'Missing artist name' });
        return true;
      }
      const payload = await fetchDeezerArtistExtra(name);
      sendJson(res, 200, payload);
      return true;
    }

    // 7b. Verified High-Res Album Cover Lookup (Deezer 1000x1000 cached, zero rate-limit / zero wrong artist)
    if (pathname === '/api/music-library/album-cover' && req.method === 'GET') {
      const artist = (parsedUrl.searchParams.get('artist') || '').trim();
      const album = (parsedUrl.searchParams.get('album') || '').trim();
      if (!artist && !album) {
        sendJson(res, 400, { ok: false, error: 'Missing artist/album' });
        return true;
      }
      const coverUrl = await fetchDeezerAlbumCover(artist, album);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Private-Network': 'true',
      });
      res.end(JSON.stringify({ ok: true, coverUrl }));
      return true;
    }

    // 8. List QNAP Music Folders (strictly sandboxed inside mounted QNAP shares)
    if (pathname === '/api/music-library/folders' && req.method === 'GET') {
      const roots = getAllowedQnapShareRoots();
      const currentDir = getMusicLibraryRoot();
      const requestedDir = (parsedUrl.searchParams.get('dir') || '').trim();
      const browseDir = requestedDir ? path.resolve(requestedDir) : '';

      if (browseDir && !isPathInsideAllowedRoots(browseDir, roots)) {
        sendJson(res, 403, { ok: false, error: 'Folder nepermis.' });
        return true;
      }

      let folders: Array<{ name: string; path: string; audioCount: number }> = [];
      let parentDir: string | null = null;
      const activeBrowse = browseDir && fs.existsSync(browseDir) ? browseDir : '';

      if (!activeBrowse) {
        folders = roots.map((r) => ({ name: r.name, path: r.path, audioCount: 0 }));
      } else {
        const matchedRoot = roots.find(
          (r) => activeBrowse === r.path || activeBrowse.startsWith(r.path + path.sep)
        );
        parentDir = matchedRoot && activeBrowse !== matchedRoot.path ? path.dirname(activeBrowse) : '';
        try {
          const entries = fs.readdirSync(activeBrowse, { withFileTypes: true });
          folders = entries
            .filter(
              (e) =>
                e.isDirectory() &&
                !e.name.startsWith('.') &&
                !e.name.startsWith('@')
            )
            .sort((a, b) => a.name.localeCompare(b.name))
            .slice(0, 100)
            .map((e) => {
              const full = path.join(activeBrowse, e.name);
              let audioCount = 0;
              try {
                for (const sub of fs.readdirSync(full)) {
                  if (isSupportedAudioFilename(sub)) audioCount += 1;
                }
              } catch {
                // ignore
              }
              return { name: e.name, path: full, audioCount };
            });
        } catch {
          folders = [];
        }
      }

      sendJson(res, 200, {
        ok: true,
        currentDir,
        currentDisplayPath: formatFriendlyQnapPath(currentDir),
        browseDir: activeBrowse,
        browseDisplayPath: activeBrowse ? formatFriendlyQnapPath(activeBrowse) : 'QNAP',
        parentDir,
        roots,
        folders,
      });
      return true;
    }

    // 9. Update QNAP Music Folder (persisted + immediate rescan)
    if (pathname === '/api/music-library/config' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const rawDir = String(body.musicDir || '').trim();
      const createSub = String(body.createSubfolder || '').trim();
      const roots = getAllowedQnapShareRoots();
      if (!rawDir || !isPathInsideAllowedRoots(rawDir, roots)) {
        sendJson(res, 400, { ok: false, error: 'Alege un folder valid de pe QNAP.' });
        return true;
      }
      let targetDir = path.resolve(rawDir);
      if (createSub) {
        const safeSub = sanitizeMusicFolderName(createSub);
        if (safeSub) {
          targetDir = path.join(targetDir, safeSub);
          if (!isPathInsideAllowedRoots(targetDir, roots)) {
            sendJson(res, 400, { ok: false, error: 'Nume folder invalid.' });
            return true;
          }
        }
      }
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      saveMusicDirConfig(targetDir);
      cachedTracks = [];
      cachedAlbums = [];
      lastScanAt = 0;
      const indexPayload = await scanLocalMusicLibrary(true);
      sendJson(res, 200, {
        ...indexPayload,
        displayPath: formatFriendlyQnapPath(targetDir),
      });
      return true;
    }

    sendJson(res, 404, { ok: false, error: 'Unknown music-library endpoint' });
    return true;
  } catch (err) {
    console.error('[MusicLibrary] Error:', err);
    if (!res.headersSent) {
      sendJson(res, 500, {
        ok: false,
        error: err instanceof Error ? err.message : 'Music library error',
      });
    } else if (!res.writableEnded) {
      res.end();
    }
    return true;
  }
}
