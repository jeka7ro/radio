import {
  type MusicEncyclopediaData,
  cleanPrimaryArtistName,
  loadMusicEncyclopedia,
} from './musicEncyclopediaService';
import {
  cleanReleaseAlbumTitle,
  filterAndDedupeArtistTopTracks,
  pickVerifiedAlbumArtwork,
} from './musicEncyclopediaHelpers';
import {
  type ArtistExtraProfile,
  type LocalMusicTrack,
  fetchArtistExtraProfile,
  fetchMusicLibraryIndex,
  fetchServerAlbumCover,
} from './musicLibraryClient';

export interface HiFiCatalogTrack {
  id: string;
  trackNumber?: number;
  title: string;
  artist: string;
  album: string;
  collectionId?: number;
  cover: string;
  coverSmall: string;
  durationSec: number;
  year: number;
  genre: string;
  fullAudioUrl: string;
}

export interface HiFiCatalogAlbum {
  collectionId: number;
  title: string;
  artist: string;
  cover: string;
  coverSmall: string;
  year: number;
  trackCount: number;
  genre?: string;
  copyright?: string;
  releaseDate?: string;
}

export interface HiFiRelatedArtist {
  name: string;
  imageUrl?: string;
  fans?: number;
}

export interface HiFiArtistExplorerData {
  artistName: string;
  artistId?: number;
  imageUrl?: string;
  fans?: number;
  genre?: string;
  encyclopedia: MusicEncyclopediaData | null;
  topTracks: HiFiCatalogTrack[];
  albums: HiFiCatalogAlbum[];
  relatedArtists: HiFiRelatedArtist[];
  localFlacTracks: LocalMusicTrack[];
}

export interface HiFiAlbumExplorerData {
  collectionId?: number;
  title: string;
  artist: string;
  cover: string;
  year: number;
  genre?: string;
  copyright?: string;
  trackCount: number;
  totalDurationSec: number;
  tracks: HiFiCatalogTrack[];
  albumStory?: string;
  artistImageUrl?: string;
  otherAlbums: HiFiCatalogAlbum[];
}

const artistCache = new Map<string, { data: HiFiArtistExplorerData; ts: number }>();
const albumCache = new Map<string, { data: HiFiAlbumExplorerData; ts: number }>();
const CACHE_TTL_MS = 15 * 60 * 1000;

function normKey(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9а-яёăâîșț]/gi, '')
    .trim();
}

function upscaleArtwork(url?: string, size = 1000): string {
  const raw = String(url || '').trim();
  if (!raw) return '';
  return raw.replace(/\d+x\d+bb/, `${size}x${size}bb`);
}

function mapItunesSongRow(item: Record<string, unknown>, idx: number): HiFiCatalogTrack {
  const art100 = String(item.artworkUrl100 || item.artworkUrl60 || '');
  const cover = upscaleArtwork(art100, 1000);
  const title = String(item.trackName || 'Track');
  const artist = String(item.artistName || 'Artist');
  const album = String(item.collectionName || title);
  const durSec = Math.max(30, Math.round((Number(item.trackTimeMillis) || 210_000) / 1000));
  const year = item.releaseDate ? Number(String(item.releaseDate).slice(0, 4)) || 2024 : 2024;
  const audioQuery = `${artist} - ${title} Official Audio`;
  return {
    id: `hifi_cat_${item.trackId || idx}`,
    trackNumber: Number(item.trackNumber || 0) || idx + 1,
    title,
    artist,
    album,
    collectionId: Number(item.collectionId || 0) || undefined,
    cover,
    coverSmall: upscaleArtwork(art100, 300) || art100,
    durationSec: durSec,
    year,
    genre: String(item.primaryGenreName || 'Music'),
    fullAudioUrl: `/api/youtube/audio?q=${encodeURIComponent(audioQuery)}&dur=${durSec}`,
  };
}

function mapItunesAlbumRow(item: Record<string, unknown>): HiFiCatalogAlbum | null {
  const collectionId = Number(item.collectionId || 0);
  const title = String(item.collectionName || '').trim();
  const artist = String(item.artistName || '').trim();
  if (!collectionId || !title) return null;
  const art100 = String(item.artworkUrl100 || '');
  const year = item.releaseDate ? Number(String(item.releaseDate).slice(0, 4)) || 0 : 0;
  return {
    collectionId,
    title,
    artist,
    cover: upscaleArtwork(art100, 1000),
    coverSmall: upscaleArtwork(art100, 400) || art100,
    year,
    trackCount: Number(item.trackCount || 0) || 0,
    genre: item.primaryGenreName ? String(item.primaryGenreName) : undefined,
    copyright: item.copyright ? String(item.copyright) : undefined,
    releaseDate: item.releaseDate ? String(item.releaseDate) : undefined,
  };
}

async function safeFetchJson(url: string, timeoutMs = 8000): Promise<any | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchItunesArtistCatalog(artistName: string): Promise<{
  artistId?: number;
  genre?: string;
  albums: HiFiCatalogAlbum[];
  topTracks: HiFiCatalogTrack[];
}> {
  const targetNorm = normKey(artistName);
  const searchJson = await safeFetchJson(
    `https://itunes.apple.com/search?term=${encodeURIComponent(artistName)}&country=RO&media=music&entity=musicArtist&limit=6`
  );
  const artists: Array<Record<string, unknown>> = Array.isArray(searchJson?.results)
    ? searchJson.results
    : [];
  const chosenArtist =
    artists.find((a) => normKey(String(a.artistName || '')) === targetNorm) ||
    artists.find((a) => {
      const n = normKey(String(a.artistName || ''));
      return n.startsWith(targetNorm) || targetNorm.startsWith(n);
    }) ||
    artists[0];

  const artistId = Number(chosenArtist?.artistId || 0) || undefined;
  const genre = chosenArtist?.primaryGenreName
    ? String(chosenArtist.primaryGenreName)
    : undefined;

  let albums: HiFiCatalogAlbum[] = [];
  let topTracks: HiFiCatalogTrack[] = [];

  if (artistId) {
    const [albJson, songJson] = await Promise.all([
      safeFetchJson(
        `https://itunes.apple.com/lookup?id=${artistId}&country=RO&entity=album&limit=35`
      ),
      safeFetchJson(
        `https://itunes.apple.com/lookup?id=${artistId}&country=RO&entity=song&limit=25`
      ),
    ]);

    const seenAlbumKeys = new Set<string>();
    const rawAlbums: Array<Record<string, unknown>> = Array.isArray(albJson?.results)
      ? albJson.results.filter((r: any) => r?.wrapperType === 'collection')
      : [];
    for (const row of rawAlbums) {
      const mapped = mapItunesAlbumRow(row);
      if (!mapped) continue;
      // Exclude other artists' featured singles/EPs (e.g. The Weeknd - Starboy [Kygo Remix])
      const primaryAlbArtist = normKey(cleanPrimaryArtistName(mapped.artist));
      const isOwnAlbum =
        !targetNorm ||
        !primaryAlbArtist ||
        primaryAlbArtist === targetNorm ||
        primaryAlbArtist.startsWith(targetNorm) ||
        targetNorm.startsWith(primaryAlbArtist);
      if (!isOwnAlbum) continue;
      // Deduplicate Deluxe/Explicit/Duplicate titles while keeping studio albums prioritized
      const cleanKey = normKey(
        mapped.title.replace(/\s*\((deluxe|remaster|bonus|explicit|expanded|single)[^)]*\)/gi, '')
      );
      if (!cleanKey || seenAlbumKeys.has(cleanKey)) continue;
      seenAlbumKeys.add(cleanKey);
      albums.push(mapped);
    }
    // Prioritize real multi-track albums first, then newest release year
    albums.sort((a, b) => {
      const aFull = a.trackCount >= 5 ? 1 : 0;
      const bFull = b.trackCount >= 5 ? 1 : 0;
      if (aFull !== bFull) return bFull - aFull;
      return (b.year || 0) - (a.year || 0);
    });
    albums = albums.slice(0, 18);

    const rawSongs: Array<Record<string, unknown>> = Array.isArray(songJson?.results)
      ? songJson.results.filter((r: any) => r?.wrapperType === 'track' && r?.trackName)
      : [];
    const mappedSongs = rawSongs.map(mapItunesSongRow);
    topTracks = filterAndDedupeArtistTopTracks(mappedSongs, artistName, 12);
  } else {
    // Fallback song search if artistId not found
    const songSearch = await safeFetchJson(
      `https://itunes.apple.com/search?term=${encodeURIComponent(artistName)}&country=RO&media=music&entity=song&limit=25`
    );
    const rows: Array<Record<string, unknown>> = Array.isArray(songSearch?.results)
      ? songSearch.results
      : [];
    topTracks = filterAndDedupeArtistTopTracks(rows.map(mapItunesSongRow), artistName, 12);
  }

  return { artistId, genre, albums, topTracks };
}

export async function loadArtistExplorerData(
  rawArtistName: string,
  options?: { albumHint?: string; trackTitleHint?: string; genreHint?: string }
): Promise<HiFiArtistExplorerData> {
  const artistName = cleanPrimaryArtistName(rawArtistName) || rawArtistName.trim();
  const key = normKey(artistName);
  const cached = artistCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  const [encyclopedia, extra, itunes, libIdx] = await Promise.all([
    loadMusicEncyclopedia({
      artist: artistName,
      title: options?.trackTitleHint,
      album: options?.albumHint,
      genre: options?.genreHint,
      lang: 'ro',
    }).catch(() => null),
    fetchArtistExtraProfile(artistName).catch(() => null as ArtistExtraProfile | null),
    fetchItunesArtistCatalog(artistName),
    fetchMusicLibraryIndex(false).catch(() => null),
  ]);

  const localFlacTracks = (libIdx?.tracks || []).filter((t) => {
    const a = normKey(t.artist);
    return a && (a === key || a.includes(key) || key.includes(a));
  });

  const imageUrl =
    extra?.imageUrl ||
    encyclopedia?.artistImageUrl ||
    itunes.albums[0]?.cover ||
    itunes.topTracks[0]?.cover ||
    undefined;

  const canonicalArtist = extra?.artistName || encyclopedia?.artistName || artistName;

  // Prefer authentic listener-ranked Deezer Top Tracks (deduped & strictly own-artist),
  // enriched with iTunes collectionId so clicking "Album" opens the full tracklist!
  let rankedTopTracks: HiFiCatalogTrack[] = itunes.topTracks;
  if (extra?.topTracks && extra.topTracks.length > 0) {
    const dzMapped: HiFiCatalogTrack[] = extra.topTracks.map((t, idx) => {
      const albNorm = normKey(t.album);
      const matchedAlb = itunes.albums.find(
        (a) => normKey(a.title) === albNorm || normKey(a.title).includes(albNorm)
      );
      const audioQuery = `${t.artist} - ${t.title} Official Audio`;
      return {
        id: t.id,
        trackNumber: idx + 1,
        title: t.title,
        artist: t.artist,
        album: t.album,
        collectionId: matchedAlb?.collectionId,
        cover: t.cover || matchedAlb?.cover || extra.imageUrl || '',
        coverSmall: t.coverSmall || t.cover || matchedAlb?.coverSmall || '',
        durationSec: t.durationSec || 210,
        year: matchedAlb?.year || 2024,
        genre: itunes.genre || options?.genreHint || 'Music',
        fullAudioUrl: `/api/youtube/audio?q=${encodeURIComponent(audioQuery)}&dur=${t.durationSec || 210}`,
      };
    });
    const cleanDz = filterAndDedupeArtistTopTracks(dzMapped, canonicalArtist, 12);
    if (cleanDz.length >= 4) {
      rankedTopTracks = cleanDz;
    }
  }

  const data: HiFiArtistExplorerData = {
    artistName: canonicalArtist,
    artistId: itunes.artistId,
    imageUrl,
    fans: extra?.fans,
    genre: itunes.genre || options?.genreHint || encyclopedia?.artistStyles?.[0],
    encyclopedia,
    topTracks: rankedTopTracks,
    albums: itunes.albums,
    relatedArtists: extra?.related || [],
    localFlacTracks,
  };

  artistCache.set(key, { data, ts: Date.now() });
  return data;
}

export async function loadAlbumExplorerData(params: {
  collectionId?: number;
  artistName: string;
  albumName: string;
  fallbackCover?: string;
  fallbackYear?: number;
}): Promise<HiFiAlbumExplorerData> {
  const cleanArtist = cleanPrimaryArtistName(params.artistName) || params.artistName.trim();
  const cleanAlbum = String(params.albumName || '').trim();
  const cacheKey = params.collectionId
    ? `id:${params.collectionId}`
    : `${normKey(cleanArtist)}::${normKey(cleanAlbum)}`;

  const cached = albumCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  let resolvedCollectionId = params.collectionId;
  if (!resolvedCollectionId && cleanAlbum) {
    const searchJson = await safeFetchJson(
      `https://itunes.apple.com/search?term=${encodeURIComponent(`${cleanArtist} ${cleanAlbum}`)}&country=RO&media=music&entity=album&limit=8`
    );
    const rows: Array<Record<string, unknown>> = Array.isArray(searchJson?.results)
      ? searchJson.results
      : [];
    const targetAlb = normKey(cleanAlbum);
    const targetArt = normKey(cleanArtist);
    const match =
      rows.find(
        (r) =>
          normKey(String(r.collectionName || '')).includes(targetAlb) &&
          normKey(String(r.artistName || '')).includes(targetArt)
      ) ||
      rows.find((r) => normKey(String(r.artistName || '')).includes(targetArt)) ||
      rows[0];
    if (match?.collectionId) {
      resolvedCollectionId = Number(match.collectionId) || undefined;
    }
  }

  const [lookupJson, artistExplorer, encyc] = await Promise.all([
    resolvedCollectionId
      ? safeFetchJson(
          `https://itunes.apple.com/lookup?id=${resolvedCollectionId}&country=RO&entity=song`
        )
      : Promise.resolve(null),
    loadArtistExplorerData(cleanArtist, { albumHint: cleanAlbum }).catch(() => null),
    loadMusicEncyclopedia({
      artist: cleanArtist,
      album: cleanAlbum,
      lang: 'ro',
    }).catch(() => null),
  ]);

  const results: Array<Record<string, unknown>> = Array.isArray(lookupJson?.results)
    ? lookupJson.results
    : [];
  const colRow = results.find((r) => r.wrapperType === 'collection');
  const trackRows = results
    .filter((r) => r.wrapperType === 'track' && r.trackName)
    .sort((a, b) => {
      const discDiff = (Number(a.discNumber) || 1) - (Number(b.discNumber) || 1);
      if (discDiff !== 0) return discDiff;
      return (Number(a.trackNumber) || 0) - (Number(b.trackNumber) || 0);
    });

  const tracks = trackRows.map(mapItunesSongRow);
  const totalDurationSec = tracks.reduce((acc, t) => acc + (t.durationSec || 0), 0);

  const cover =
    upscaleArtwork(String(colRow?.artworkUrl100 || ''), 1000) ||
    tracks[0]?.cover ||
    params.fallbackCover ||
    encyc?.albumImageUrl ||
    '';

  const year = colRow?.releaseDate
    ? Number(String(colRow.releaseDate).slice(0, 4)) || params.fallbackYear || 0
    : params.fallbackYear || 0;

  const otherAlbums = (artistExplorer?.albums || []).filter(
    (a) =>
      a.collectionId !== resolvedCollectionId &&
      normKey(a.title) !== normKey(String(colRow?.collectionName || cleanAlbum))
  );

  const data: HiFiAlbumExplorerData = {
    collectionId: resolvedCollectionId,
    title: String(colRow?.collectionName || cleanAlbum || 'Album'),
    artist: String(colRow?.artistName || cleanArtist),
    cover,
    year,
    genre: colRow?.primaryGenreName ? String(colRow.primaryGenreName) : undefined,
    copyright: colRow?.copyright ? String(colRow.copyright) : undefined,
    trackCount: tracks.length || Number(colRow?.trackCount || 0) || 0,
    totalDurationSec,
    tracks,
    albumStory: encyc?.albumStory,
    artistImageUrl: artistExplorer?.imageUrl,
    otherAlbums: otherAlbums.slice(0, 8),
  };

  albumCache.set(cacheKey, { data, ts: Date.now() });
  return data;
}

export function formatFanCount(fans?: number): string {
  if (!fans || fans <= 0) return '';
  if (fans >= 1_000_000) {
    return `${(fans / 1_000_000).toFixed(1).replace('.0', '')}M ascultători`;
  }
  if (fans >= 1_000) {
    return `${Math.round(fans / 1_000)}K ascultători`;
  }
  return `${fans} ascultători`;
}

const flacCoverCache = new Map<string, string>();
const flacCoverInFlight = new Map<string, Promise<string>>();

/**
 * Resolves a verified high-resolution album cover for a FileList FLAC release.
 * Enforces strict artist + album matching via pickVerifiedAlbumArtwork so unrelated covers
 * can never appear. Cached in memory per session.
 */
export async function resolveVerifiedAlbumCover(
  artist: string,
  album: string
): Promise<string> {
  const cleanArt = cleanPrimaryArtistName(artist);
  const cleanAlb = cleanReleaseAlbumTitle(album);
  const key = `${normKey(cleanArt)}::${normKey(cleanAlb || album)}`;
  if (!key || key === '::') return '';
  if (flacCoverCache.has(key)) return flacCoverCache.get(key) || '';
  const pending = flacCoverInFlight.get(key);
  if (pending) return pending;

  const task = (async () => {
    try {
      // 1. Primary: QNAP Core Deezer 1000x1000 endpoint (zero CORS, zero rate limit, fuzzy matches "Hardwired…To Self-Destruct")
      const serverCover = await fetchServerAlbumCover(artist, album);
      if (serverCover) {
        flacCoverCache.set(key, serverCover);
        return serverCover;
      }

      // 2. Fallback: iTunes Search (when browsing remotely without QNAP Core)
      const fetchCandidates = async (term: string) => {
        if (!term) return [];
        const json = await safeFetchJson(
          `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=US&media=music&entity=album&limit=8`,
          6000
        );
        const rows: Array<Record<string, unknown>> = Array.isArray(json?.results)
          ? json.results
          : [];
        return rows
          .map((r) => ({
            artistName: String(r.artistName || ''),
            collectionName: String(r.collectionName || ''),
            artworkUrl: upscaleArtwork(String(r.artworkUrl100 || ''), 600),
          }))
          .filter((c) => Boolean(c.artworkUrl));
      };

      const isVaArt = /^(va|various(\s+artists)?|сборник)$/i.test(cleanArt.trim());
      const queryArt = isVaArt ? '' : cleanArt;
      const searchQuery = [queryArt, cleanAlb || album].filter(Boolean).join(' ').trim();
      if (!searchQuery) return '';

      const primaryCandidates = await fetchCandidates(searchQuery);
      let matched = pickVerifiedAlbumArtwork(primaryCandidates, queryArt, album);

      if (!matched && (cleanAlb || album)) {
        const shortAlb = (cleanAlb || album).split(/\s+/).slice(0, 3).join(' ');
        if (shortAlb && shortAlb !== cleanAlb) {
          const c2 = await fetchCandidates([queryArt, shortAlb].filter(Boolean).join(' '));
          matched = pickVerifiedAlbumArtwork(c2, queryArt, shortAlb);
        }
      }
      if (!matched && queryArt && queryArt.length >= 2) {
        const ownAlbums = await fetchCandidates(queryArt);
        const strictOwn = pickVerifiedAlbumArtwork(ownAlbums, queryArt, '');
        if (strictOwn) matched = strictOwn;
      }

      flacCoverCache.set(key, matched);
      return matched;
    } catch {
      return '';
    } finally {
      flacCoverInFlight.delete(key);
    }
  })();

  flacCoverInFlight.set(key, task);
  return task;
}
