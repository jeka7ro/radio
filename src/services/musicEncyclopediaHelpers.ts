export interface WikiCandidatePage {
  title: string;
  description: string;
  extract: string;
  thumbnailUrl?: string;
  lang: 'ro' | 'en' | 'it' | 'ru';
}

export const MUSIC_ARTIST_KEYWORDS_RE =
  /\b(singer|musician|songwriter|rapper|band|vocalist|composer|producer|discography|album|single|record|music|rock|pop|jazz|blues|hip[- ]hop|electronic|dj|duo|trio|guitarist|pianist|cântăreț|cântăreață|muzician|formație|trupă|compozitor|interpret|melodie|cantante|cantautore|musicista|gruppo musicale|brano|певец|певица|музыкант|группа|рэпер|композитор|исполнитель|альбом|песня)\b/i;

export const NON_MUSIC_BLACKLIST_RE =
  /\b(ocean liner|cruise ship|passenger ship|pachebot|motonave|merchant ship|battleship|warship|footballer|politician și armator|renaissance polymath|reprezentant al renașterii|anatomist|matematician și astronom|împărat roman|voievod al)\b/i;

export const SONG_KEYWORDS_RE =
  /\b(song|single|track|ballad|recording|hit single|duet|piesă|melodie|single de|cântec|brano|singolo|canzone|песня|сингл|композиция|трек)\b/i;

export const ALBUM_KEYWORDS_RE =
  /\b(album|studio album|live album|compilation|soundtrack|extended play|discografie|album de studio|альбом|студийный альбом)\b/i;

export function normalizeCompare(raw?: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[^a-z0-9а-яёăâîșț]/gi, '')
    .trim();
}

export interface RankableTopTrack {
  title: string;
  artist: string;
  album: string;
  durationSec?: number;
}

function isRadioEditOrRemixVersion(title: string, album: string): boolean {
  const txt = `${title} ${album}`;
  return /\b(radio edit|single version|edit|remix|instrumental|karaoke|sped up|slowed)\b/i.test(
    txt
  );
}

/**
 * Keeps ONLY tracks led by the requested primary artist (excludes guest "feat." spots on
 * other artists' albums like The Weeknd's "Starboy" on Daft Punk's page) and deduplicates
 * Radio Edit / Single duplicates in favor of the full studio album version.
 */
export function filterAndDedupeArtistTopTracks<T extends RankableTopTrack>(
  tracks: T[],
  requestedArtistName: string,
  limit = 12
): T[] {
  const targetNorm = normalizeCompare(cleanPrimaryArtistName(requestedArtistName));
  if (!targetNorm) return tracks.slice(0, limit);

  const byCanonicalTitle = new Map<string, { track: T; order: number; isAlt: boolean }>();
  let orderCounter = 0;

  for (const trk of tracks) {
    const primaryTrackArtist = normalizeCompare(cleanPrimaryArtistName(trk.artist));
    // Strict own-artist guard: track's primary artist must match requested artist
    if (
      !primaryTrackArtist ||
      (primaryTrackArtist !== targetNorm &&
        !primaryTrackArtist.startsWith(targetNorm) &&
        !targetNorm.startsWith(primaryTrackArtist))
    ) {
      continue;
    }

    const baseTitleKey = normalizeCompare(
      String(trk.title || '')
        .replace(/\s*[-–]\s*(radio edit|single version|remaster(?:ed)?|live|acoustic).*$/i, '')
        .replace(/\s*\([^)]*\)/g, '')
        .replace(/\s*\[[^\]]*\]/g, '')
    );
    if (!baseTitleKey) continue;

    const isAlt = isRadioEditOrRemixVersion(trk.title, trk.album);
    const existing = byCanonicalTitle.get(baseTitleKey);

    if (!existing) {
      byCanonicalTitle.set(baseTitleKey, { track: trk, order: orderCounter++, isAlt });
    } else if (existing.isAlt && !isAlt) {
      // Upgrade Radio Edit / Single duplicate to full studio album track, preserving popularity rank
      byCanonicalTitle.set(baseTitleKey, { track: trk, order: existing.order, isAlt: false });
    } else if (
      existing.isAlt === isAlt &&
      (trk.durationSec || 0) > (existing.track.durationSec || 0) + 15 &&
      !isAlt
    ) {
      // Prefer full-length version when durations differ significantly
      byCanonicalTitle.set(baseTitleKey, { track: trk, order: existing.order, isAlt });
    }
  }

  return Array.from(byCanonicalTitle.values())
    .sort((a, b) => a.order - b.order)
    .map((x) => x.track)
    .slice(0, limit);
}

export function cleanPrimaryArtistName(rawArtist: string): string {
  const clean = String(rawArtist || '').trim();
  if (!clean) return '';
  // Strict whitespace + word boundaries around feat/ft/featuring/with so names like
  // "Daft Punk", "Taylor Swift", "Kraftwerk", "Soft Cell", "Leftfield" are NEVER split.
  // Also preserve official band names containing "&" (e.g. "Simon & Garfunkel", "Above & Beyond").
  const firstPart = clean
    .split(/\s+(?:feat\.?|ft\.?|featuring|with)\b\s*|\s*(?:,|×|;)\s*/i)[0]
    .trim();
  return firstPart || clean;
}

function tokenizeName(raw: string): string[] {
  return String(raw || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .split(/[^a-z0-9а-яёăâîșț]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

export function scoreArtistCandidate(
  page: WikiCandidatePage,
  artistName: string,
  titleHint?: string,
  albumHint?: string
): number {
  const head = `${page.title} ${page.description} ${page.extract.slice(0, 900)}`;
  if (NON_MUSIC_BLACKLIST_RE.test(head)) return -100;
  if (!MUSIC_ARTIST_KEYWORDS_RE.test(head)) return -50;

  const targetNorm = normalizeCompare(artistName);
  const pageTitleNorm = normalizeCompare(page.title);
  if (!targetNorm || !pageTitleNorm) return -100;

  // Strict title matching guard so unrelated pages (e.g. Leonardo da Vinci) can NEVER match
  const exactMatch = pageTitleNorm === targetNorm;
  const strongPrefixMatch =
    targetNorm.length >= 4 &&
    (pageTitleNorm.startsWith(targetNorm) || targetNorm.startsWith(pageTitleNorm));
  const targetTokens = tokenizeName(artistName);
  const titleTokens = new Set(tokenizeName(page.title));
  const overlapCount = targetTokens.filter((t) => titleTokens.has(t)).length;
  const tokenRatio = targetTokens.length > 0 ? overlapCount / targetTokens.length : 0;

  if (!exactMatch && !strongPrefixMatch && tokenRatio < 0.75) {
    return -100;
  }

  let score = 10;
  if (exactMatch) score += 55;
  else if (strongPrefixMatch) score += 28;
  else if (tokenRatio >= 0.75) score += 18;

  if (
    /\((cântăreț|cântăreață|muzician|singer|musician|rapper|band|group|formație|trupă|cantante|певец|группа)/i.test(
      page.title
    )
  ) {
    score += 25;
  }
  if (
    /\b(singer|musician|band|duo|trio|rapper|composer|dj|cântăreț|muzician|formație|cantante|певец|группа)\b/i.test(
      page.description
    )
  ) {
    score += 20;
  }
  if (page.thumbnailUrl) {
    score += 6;
  }
  const extractLower = page.extract.toLowerCase();
  if (titleHint && titleHint.length >= 3 && extractLower.includes(titleHint.toLowerCase())) {
    score += 18;
  }
  if (albumHint && albumHint.length >= 3 && extractLower.includes(albumHint.toLowerCase())) {
    score += 14;
  }
  return score;
}

export interface AlbumArtworkCandidate {
  artistName: string;
  collectionName: string;
  artworkUrl: string;
}

export function cleanReleaseAlbumTitle(rawAlbum: string): string {
  return String(rawAlbum || '')
    .replace(/\([^)]*(?:deluxe|special|edition|edtion|remaster|anniversary|bonus|lp|cd|vinyl|flac|sacd|hi-res|24-?bit|mfsl|japan|explicit|clean|mono|stereo|ost|soundtrack)[^)]*\)/gi, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\b(?:24\s*[-/]\s*(?:48|88|96|176|192)|16\s*[-/]\s*(?:44|48))\b/gi, '')
    .replace(/\b(?:2lp|3lp|4lp|2cd|3cd|4cd|vinyl|flac|sacd|dsd|hi-?res|24-?bit|16-?bit|remastered|discography|web|cd-?rip|mfsl|shm-?cd|pwr\w*)\b/gi, '')
    .replace(
      /\s*[-–—]\s*(?:clean|explicit|deluxe(?:\s+edition)?|special(?:\s+edition)?|limited(?:\s+edition)?|expanded(?:\s+edition)?|collector'?s?(?:\s+edition)?|bonus(?:\s+tracks)?|ost|original\s+soundtrack|soundtrack|fr|us|uk|eu|jp|de|ru|ro)\b\s*$/gi,
      ''
    )
    .replace(/\s*[-–—]\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Strictly selects the best matching album artwork URL for a torrent/catalog release.
 * Enforces an artist match guard so unrelated artists (e.g. Lil Wayne for Pink Floyd)
 * can NEVER slip in.
 */
export function pickVerifiedAlbumArtwork(
  candidates: AlbumArtworkCandidate[],
  artist: string,
  album: string
): string {
  const cleanArtist = cleanPrimaryArtistName(artist);
  const targetArtistNorm = normalizeCompare(cleanArtist);
  const isVA =
    !targetArtistNorm ||
    targetArtistNorm === 'va' ||
    targetArtistNorm === 'various' ||
    targetArtistNorm === 'variousartists' ||
    targetArtistNorm === 'сборник';

  const cleanedAlbum = cleanReleaseAlbumTitle(album);
  const targetAlbumNorm = normalizeCompare(cleanedAlbum || album);
  const targetAlbumTokens = tokenizeName(cleanedAlbum || album);
  const targetArtistTokens = tokenizeName(cleanArtist);

  let bestUrl = '';
  let bestScore = -1;

  for (const cand of candidates) {
    if (!cand?.artworkUrl) continue;
    const candArtistNorm = normalizeCompare(cleanPrimaryArtistName(cand.artistName));
    const candAlbumNorm = normalizeCompare(cleanReleaseAlbumTitle(cand.collectionName) || cand.collectionName);

    let score = 0;

    if (!isVA) {
      const exactArtist = candArtistNorm === targetArtistNorm;
      const prefixArtist =
        targetArtistNorm.length >= 4 &&
        candArtistNorm.length >= 4 &&
        (candArtistNorm.startsWith(targetArtistNorm) || targetArtistNorm.startsWith(candArtistNorm));
      const candArtistTokens = new Set(tokenizeName(cand.artistName));
      const artistOverlap = targetArtistTokens.filter((t) => candArtistTokens.has(t)).length;
      const artistRatio = targetArtistTokens.length > 0 ? artistOverlap / targetArtistTokens.length : 0;

      if (!exactArtist && !prefixArtist && artistRatio < 0.7) {
        continue; // Hard reject wrong artist!
      }
      if (exactArtist) score += 40;
      else if (prefixArtist) score += 28;
      else score += 20;
    }

    if (targetAlbumNorm && candAlbumNorm) {
      if (candAlbumNorm === targetAlbumNorm) {
        score += 60;
      } else if (
        candAlbumNorm.includes(targetAlbumNorm) ||
        targetAlbumNorm.includes(candAlbumNorm)
      ) {
        score += 38;
      } else if (targetAlbumTokens.length > 0) {
        const candAlbTokens = new Set(tokenizeName(cand.collectionName));
        const albOverlap = targetAlbumTokens.filter((t) => candAlbTokens.has(t)).length;
        const albRatio = albOverlap / targetAlbumTokens.length;
        if (albRatio >= 0.5) {
          score += Math.round(albRatio * 34);
        } else if (isVA) {
          // Handle unsplit "Artist Album" titles tagged as Various Artists (e.g. "Nightwish Imaginaerum")
          const combinedCandTokens = new Set(
            tokenizeName(`${cand.artistName} ${cand.collectionName}`)
          );
          const combinedOverlap = targetAlbumTokens.filter((t) => combinedCandTokens.has(t)).length;
          const combinedRatio = combinedOverlap / targetAlbumTokens.length;
          if (combinedRatio >= 0.75) {
            score += Math.round(combinedRatio * 56);
          } else {
            continue; // For VA compilations, album (or Artist+Album) MUST match
          }
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestUrl = cand.artworkUrl;
    }
  }

  const minThreshold = isVA ? 35 : targetAlbumNorm.length >= 3 ? 35 : 28;
  return bestScore >= minThreshold ? bestUrl : '';
}
