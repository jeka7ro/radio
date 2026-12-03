import { cleanPrimaryArtistName } from './musicEncyclopediaHelpers.ts';

export interface SyncedLyricLine {
  timeSec: number;
  text: string;
}

export interface TrackLyricsResult {
  synced: SyncedLyricLine[];
  plain: string;
  instrumental?: boolean;
}

const lyricsCache = new Map<string, TrackLyricsResult | null>();

/**
 * Parses standard [mm:ss.xx] LRC synced lyrics into sorted timestamped lines.
 */
export function parseLrcSyncedLyrics(lrc: string): SyncedLyricLine[] {
  const out: SyncedLyricLine[] = [];
  const lines = String(lrc || '').split(/\r?\n/);
  const timeTagRe = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const rawLine of lines) {
    const matches = Array.from(rawLine.matchAll(timeTagRe));
    if (matches.length === 0) continue;
    const text = rawLine.replace(timeTagRe, '').trim();
    if (!text) continue;

    for (const m of matches) {
      const mins = Number(m[1] || 0);
      const secs = Number(m[2] || 0);
      const fracRaw = m[3] || '0';
      const frac = Number(fracRaw) / Math.pow(10, fracRaw.length);
      const timeSec = mins * 60 + secs + frac;
      if (Number.isFinite(timeSec)) {
        out.push({ timeSec, text });
      }
    }
  }

  return out.sort((a, b) => a.timeSec - b.timeSec);
}

export function cleanTrackTitleForLyrics(rawTitle: string): string {
  return String(rawTitle || '')
    .replace(/\([^)]*(?:feat|ft|live|remaster|radio edit|edit|version|mono|stereo|deluxe|acoustic)[^)]*\)/gi, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\s*[-–—]\s*(?:live|remaster(?:ed)?|radio edit|single version).*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function findActiveLyricIndex(lines: SyncedLyricLine[], elapsedSec: number): number {
  if (!lines.length) return -1;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (elapsedSec + 0.25 >= lines[i].timeSec) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

/**
 * Fetches live time-synced (LRC) or plain lyrics from lrclib.net (free, open, zero keys).
 */
export async function fetchTrackLyrics(
  rawArtist: string,
  rawTitle: string
): Promise<TrackLyricsResult | null> {
  const artist = cleanPrimaryArtistName(rawArtist).trim();
  const title = cleanTrackTitleForLyrics(rawTitle) || String(rawTitle || '').trim();
  if (!artist || !title) return null;

  const key = `${artist.toLowerCase()}::${title.toLowerCase()}`;
  if (lyricsCache.has(key)) {
    return lyricsCache.get(key) ?? null;
  }

  try {
    const url = `https://lrclib.net/api/search?artist_name=${encodeURIComponent(artist)}&track_name=${encodeURIComponent(title)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) {
      lyricsCache.set(key, null);
      return null;
    }
    const items = (await res.json()) as Array<{
      syncedLyrics?: string | null;
      plainLyrics?: string | null;
      instrumental?: boolean;
    }>;
    if (!Array.isArray(items) || items.length === 0) {
      lyricsCache.set(key, null);
      return null;
    }
    const best =
      items.find((x) => Boolean(x.syncedLyrics)) ||
      items.find((x) => Boolean(x.plainLyrics)) ||
      items[0];
    const synced = best.syncedLyrics ? parseLrcSyncedLyrics(best.syncedLyrics) : [];
    const plain = String(best.plainLyrics || '').trim();
    const result: TrackLyricsResult | null =
      synced.length > 0 || plain.length > 0 || best.instrumental
        ? { synced, plain, instrumental: Boolean(best.instrumental) }
        : null;
    lyricsCache.set(key, result);
    return result;
  } catch {
    return null;
  }
}
