import {
  buildFileListApiUrl,
  getFileListServerBase,
  isDirectLocalHost,
  isLocalBridgeProbePending,
  waitForLocalBridgeProbe,
} from './deviceContinuityService';
import type {
  FlacDownloadJob,
  FlacTorrentItem,
  FlacTorrentStreamTrack,
  LocalMusicAlbum,
  LocalMusicTrack,
  MusicLibraryIndexResponse,
} from '../server/musicLibraryHelpers';

export type {
  FlacDownloadJob,
  FlacTorrentItem,
  FlacTorrentStreamTrack,
  LocalMusicAlbum,
  LocalMusicTrack,
  MusicLibraryIndexResponse,
};

async function resolveLibraryEndpoint(path: string): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (!isDirectLocalHost() && !getFileListServerBase() && isLocalBridgeProbePending()) {
    await waitForLocalBridgeProbe(5500);
  }
  if (!isDirectLocalHost() && !getFileListServerBase()) {
    return null;
  }
  return buildFileListApiUrl(path);
}

export function buildLocalLibraryAssetUrl(relApiPath?: string): string {
  if (!relApiPath) return '';
  if (relApiPath.startsWith('http://') || relApiPath.startsWith('https://')) {
    return relApiPath;
  }
  return buildFileListApiUrl(relApiPath);
}

/**
 * Builds an ARC-aware stream URL for QNAP local FLAC or FileList FLAC tracks.
 * When `arc320` is enabled (4G/5G remote or Safari iOS fallback), appends `?arc=320`
 * so QNAP transcodes on-the-fly to universal 320 kbps MP3 over HTTPS.
 */
export function buildArcTrackStreamUrl(
  streamPath: string,
  options?: { arc320?: boolean; startSec?: number }
): string {
  const baseUrl = buildLocalLibraryAssetUrl(streamPath);
  if (!baseUrl || !options?.arc320) return baseUrl;
  const sep = baseUrl.includes('?') ? '&' : '?';
  const startParam =
    options.startSec && options.startSec > 1
      ? `&start=${Math.floor(options.startSec)}`
      : '';
  return `${baseUrl}${sep}arc=320${startParam}`;
}

export function buildLocalTrackStreamPath(track: LocalMusicTrack): string {
  const cleanExt = (track.ext || '.flac').replace(/^\./, '').toLowerCase() || 'flac';
  return `/api/music-library/stream/${track.id}.${cleanExt}`;
}

export async function fetchMusicLibraryIndex(
  rescan = false
): Promise<MusicLibraryIndexResponse | null> {
  const url = await resolveLibraryEndpoint(
    `/api/music-library/index${rescan ? '?rescan=1' : ''}`
  );
  if (!url) return null;
  const res = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    throw new Error(`Biblioteca FLAC indisponibilă (HTTP ${res.status})`);
  }
  return (await res.json()) as MusicLibraryIndexResponse;
}

export type FlacSearchSource = 'all' | 'filelist' | 'rutor';

export async function searchFlacTorrents(
  query: string,
  losslessOnly = true,
  source: FlacSearchSource = 'all'
): Promise<FlacTorrentItem[]> {
  const qs = new URLSearchParams();
  if (query.trim()) qs.set('q', query.trim());
  qs.set('losslessOnly', losslessOnly ? '1' : '0');
  if (source && source !== 'all') qs.set('source', source);
  const url = await resolveLibraryEndpoint(`/api/music-library/torrents/search?${qs.toString()}`);
  if (!url) {
    throw new Error('QNAP Core nu este conectat pentru căutarea FLAC.');
  }
  const res = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(18_000),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    items?: FlacTorrentItem[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Eroare căutare Catalog FLAC (HTTP ${res.status})`);
  }
  return Array.isArray(data.items) ? data.items : [];
}

export async function importExternalFlacTorrent(params: {
  magnetUri?: string;
  torrentBase64?: string;
  filename?: string;
  title?: string;
}): Promise<FlacTorrentItem> {
  const url = await resolveLibraryEndpoint('/api/music-library/torrents/import');
  if (!url) {
    throw new Error('QNAP Core nu este conectat pentru import Magnet / .torrent.');
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    item?: FlacTorrentItem;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.item) {
    throw new Error(data.error || `Nu am putut importa sursa (HTTP ${res.status})`);
  }
  return data.item;
}

export async function startFlacTorrentDownload(
  item: FlacTorrentItem
): Promise<FlacDownloadJob> {
  const url = await resolveLibraryEndpoint('/api/music-library/torrents/download');
  if (!url) {
    throw new Error('QNAP Core nu este conectat pentru descărcare.');
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      torrentId: item.id,
      title: item.title,
      artist: item.artist,
      album: item.album,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    job?: FlacDownloadJob;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.job) {
    throw new Error(data.error || `Nu am putut porni descărcarea (HTTP ${res.status})`);
  }
  return data.job;
}

export async function fetchFlacDownloadJobs(): Promise<FlacDownloadJob[]> {
  const url = await resolveLibraryEndpoint('/api/music-library/downloads');
  if (!url) return [];
  const res = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    downloads?: FlacDownloadJob[];
  };
  return Array.isArray(data.downloads) ? data.downloads : [];
}

export async function cancelFlacDownload(jobId: string): Promise<FlacDownloadJob[]> {
  const url = await resolveLibraryEndpoint('/api/music-library/downloads/cancel');
  if (!url) return [];
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jobId }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    downloads?: FlacDownloadJob[];
  };
  return Array.isArray(data.downloads) ? data.downloads : [];
}

export async function fetchFlacTorrentTracks(torrentId: number): Promise<{
  tracks: FlacTorrentStreamTrack[];
  coverUrl?: string;
}> {
  const url = await resolveLibraryEndpoint(`/api/music-library/torrents/${torrentId}/files`);
  if (!url) throw new Error('QNAP Core indisponibil.');
  const res = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(40_000),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    tracks?: FlacTorrentStreamTrack[];
    coverUrl?: string;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return {
    tracks: Array.isArray(data.tracks) ? data.tracks : [],
    coverUrl: data.coverUrl,
  };
}

export interface ArtistExtraTopTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  cover?: string;
  coverSmall?: string;
  durationSec: number;
}

export interface ArtistExtraProfile {
  artistName: string;
  imageUrl?: string;
  imageThumb?: string;
  fans?: number;
  related: Array<{ name: string; imageUrl?: string; fans?: number }>;
  topTracks: ArtistExtraTopTrack[];
}

export async function fetchArtistExtraProfile(
  artistName: string
): Promise<ArtistExtraProfile | null> {
  const clean = artistName.trim();
  if (!clean) return null;
  const url = await resolveLibraryEndpoint(
    `/api/music-library/artist-extra?name=${encodeURIComponent(clean)}`
  );
  if (!url) return null;
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as ArtistExtraProfile & { ok?: boolean };
    if (!data?.ok) return null;
    return {
      artistName: data.artistName || clean,
      imageUrl: data.imageUrl,
      imageThumb: data.imageThumb,
      fans: data.fans,
      related: Array.isArray(data.related) ? data.related : [],
      topTracks: Array.isArray(data.topTracks) ? data.topTracks : [],
    };
  } catch {
    return null;
  }
}

export async function fetchServerAlbumCover(artist: string, album: string): Promise<string> {
  const cleanArt = artist.trim();
  const cleanAlb = album.trim();
  if (!cleanArt && !cleanAlb) return '';
  const qs = new URLSearchParams();
  if (cleanArt) qs.set('artist', cleanArt);
  if (cleanAlb) qs.set('album', cleanAlb);
  const url = await resolveLibraryEndpoint(`/api/music-library/album-cover?${qs.toString()}`);
  if (!url) return '';
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) return '';
    const data = (await res.json()) as { ok?: boolean; coverUrl?: string };
    return data?.ok && data.coverUrl ? data.coverUrl : '';
  } catch {
    return '';
  }
}

export interface QnapMusicFoldersResponse {
  ok: boolean;
  currentDir: string;
  currentDisplayPath: string;
  browseDir: string;
  browseDisplayPath: string;
  parentDir: string | null;
  roots: Array<{ name: string; path: string }>;
  folders: Array<{ name: string; path: string; audioCount: number }>;
}

export async function fetchQnapMusicFolders(
  dir?: string
): Promise<QnapMusicFoldersResponse | null> {
  const qs = dir ? `?dir=${encodeURIComponent(dir)}` : '';
  const url = await resolveLibraryEndpoint(`/api/music-library/folders${qs}`);
  if (!url) return null;
  const res = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as QnapMusicFoldersResponse | null;
  return data?.ok ? data : null;
}

export async function saveQnapMusicFolder(
  musicDir: string,
  createSubfolder?: string
): Promise<(MusicLibraryIndexResponse & { displayPath?: string }) | null> {
  const url = await resolveLibraryEndpoint('/api/music-library/config');
  if (!url) throw new Error('QNAP Core indisponibil.');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      musicDir,
      ...(createSubfolder?.trim() ? { createSubfolder: createSubfolder.trim() } : {}),
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await res.json().catch(() => ({}))) as MusicLibraryIndexResponse & {
    displayPath?: string;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}
