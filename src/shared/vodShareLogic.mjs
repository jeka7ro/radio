// Pure shared logic for private PIN-protected single-title Filmio share links.
// Imported by both netlify/functions/vod-share.mjs and unit tests (zero external deps).
import crypto from 'node:crypto';

export const SHARE_MIN_TTL_HOURS = 1;
export const SHARE_DEFAULT_TTL_HOURS = 72; // 3 days
export const SHARE_MAX_TTL_HOURS = 720; // 30 days
export const SHARE_MAX_ACTIVE_RECORDS = 100;
export const SHARE_MAX_FAILED_ATTEMPTS = 8;
export const SHARE_LOCKOUT_MS = 10 * 60 * 1000;

const TOKEN_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz'; // unambiguous URL-safe chars
const TRIVIAL_PINS = new Set([
  '0000',
  '1111',
  '2222',
  '3333',
  '4444',
  '5555',
  '6666',
  '7777',
  '8888',
  '9999',
  '1234',
  '4321',
  '0123',
]);

export function generateShareToken(length = 10) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
  }
  return out;
}

export function generateRandomSharePin() {
  for (let attempt = 0; attempt < 16; attempt++) {
    const n = crypto.randomInt(1000, 10000);
    const pin = String(n);
    if (!TRIVIAL_PINS.has(pin)) return pin;
  }
  return String(crypto.randomInt(2000, 9999));
}

export function normalizeShareToken(raw) {
  const s = String(raw || '')
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9_-]{6,32}$/.test(s)) return '';
  return s;
}

export function normalizeSharePin(raw) {
  const digits = String(raw || '').replace(/\D+/g, '').trim();
  if (digits.length < 4 || digits.length > 8) return '';
  return digits;
}

export function clampShareTtlHours(raw) {
  const str = String(raw ?? '').trim().replace(',', '.');
  const num = Number(str);
  if (!Number.isFinite(num) || num <= 0) return SHARE_DEFAULT_TTL_HOURS;
  return Math.max(SHARE_MIN_TTL_HOURS, Math.min(SHARE_MAX_TTL_HOURS, Math.round(num)));
}

export function generatePinSalt() {
  return crypto.randomBytes(16).toString('hex');
}

export function hashSharePin(pin, salt) {
  return crypto
    .createHash('sha256')
    .update(`filmio-vod-share-v1:${String(salt || '')}:${String(pin || '')}`)
    .digest('hex');
}

export function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifySharePin(candidatePin, salt, expectedHash) {
  const cleanPin = normalizeSharePin(candidatePin);
  if (!cleanPin || !salt || !expectedHash) return false;
  const computed = hashSharePin(cleanPin, salt);
  return timingSafeEqualStr(computed, expectedHash);
}

export function isAdultOrRestrictedShareItem(item) {
  if (!item || typeof item !== 'object') return false;
  const id = String(item.id || '').trim().toLowerCase();
  if (item.isAdult18 === true || item.isAdultKlubnichka === true) return true;
  if (id.startsWith('klub_') || id.startsWith('adult_')) return true;
  if (Array.isArray(item.genres)) {
    for (const g of item.genres) {
      const gl = String(g || '').toLowerCase();
      if (gl === 'adult' || gl === '18+ adult' || gl === 'erotic' || gl === 'porno') {
        return true;
      }
    }
  }
  return false;
}

function cleanShortStr(val, maxLen = 200) {
  if (typeof val !== 'string' && typeof val !== 'number') return undefined;
  const s = String(val).trim();
  return s ? s.slice(0, maxLen) : undefined;
}

function cleanSafeHttpUrl(val) {
  if (typeof val !== 'string') return undefined;
  const s = val.trim();
  if (!s) return undefined;
  if (s.startsWith('/') && !s.startsWith('//')) return s.slice(0, 500);
  if (/^https?:\/\//i.test(s)) return s.slice(0, 900);
  return undefined;
}

/**
 * Strictly whitelists ONLY single-title display & playback metadata for guest viewing.
 * Never retains profile IDs, private tokens, watch history, or restricted adult flags.
 */
export function sanitizeSharedVodItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (isAdultOrRestrictedShareItem(raw)) return null;

  const id = cleanShortStr(raw.id || raw.imdbId || (raw.kpId ? `kp_${raw.kpId}` : ''), 80);
  const name = cleanShortStr(raw.name, 180);
  if (!id || !name) return null;

  const type = raw.type === 'series' ? 'series' : 'movie';
  const rawImdb = cleanShortStr(
    raw.imdbId || raw.imdb_id || (id.startsWith('tt') ? id.split(':')[0] : ''),
    32
  );
  const imdbId = rawImdb && /^tt\d+$/i.test(rawImdb) ? rawImdb : undefined;
  const rawKp = cleanShortStr(
    raw.kpId || (id.startsWith('kp_') ? id.replace(/^kp_/, '') : ''),
    24
  );
  const kpId = rawKp && /^\d+$/.test(rawKp) ? rawKp : undefined;
  const iedemFidNum = Number(raw.iedemFid || 0);
  const iedemFid = Number.isFinite(iedemFidNum) && iedemFidNum > 0 ? Math.floor(iedemFidNum) : undefined;

  const genres = Array.isArray(raw.genres)
    ? raw.genres
        .map((g) => cleanShortStr(g, 40))
        .filter(Boolean)
        .slice(0, 5)
    : undefined;

  return {
    id,
    name,
    type,
    ...(imdbId ? { imdbId } : {}),
    ...(kpId ? { kpId } : {}),
    ...(iedemFid ? { iedemFid } : {}),
    ...(cleanShortStr(raw.nameOriginal, 180) ? { nameOriginal: cleanShortStr(raw.nameOriginal, 180) } : {}),
    ...(cleanSafeHttpUrl(raw.poster) ? { poster: cleanSafeHttpUrl(raw.poster) } : {}),
    ...(cleanSafeHttpUrl(raw.background || raw.backdrop)
      ? { background: cleanSafeHttpUrl(raw.background || raw.backdrop) }
      : {}),
    ...(cleanShortStr(raw.description, 1000) ? { description: cleanShortStr(raw.description, 1000) } : {}),
    ...(cleanShortStr(raw.releaseInfo || raw.year, 32)
      ? { releaseInfo: cleanShortStr(raw.releaseInfo || raw.year, 32) }
      : {}),
    ...(cleanShortStr(raw.year, 16) ? { year: cleanShortStr(raw.year, 16) } : {}),
    ...(cleanShortStr(raw.runtime, 32) ? { runtime: cleanShortStr(raw.runtime, 32) } : {}),
    ...(cleanShortStr(raw.imdbRating || raw.rating, 12)
      ? { imdbRating: cleanShortStr(raw.imdbRating || raw.rating, 12) }
      : {}),
    ...(cleanShortStr(raw.ratingKinopoisk, 12)
      ? { ratingKinopoisk: cleanShortStr(raw.ratingKinopoisk, 12) }
      : {}),
    ...(cleanShortStr(raw.country, 80) ? { country: cleanShortStr(raw.country, 80) } : {}),
    ...(genres && genres.length > 0 ? { genres } : {}),
  };
}

export function sanitizeShareScope(rawScope, itemType) {
  if (itemType !== 'series' || !rawScope || typeof rawScope !== 'object') {
    return { mode: 'full' };
  }
  const seasonNum = Math.floor(Number(rawScope.season || 0));
  const episodeNum = Math.floor(Number(rawScope.episode || 0));
  if (rawScope.mode === 'episode' && seasonNum > 0 && episodeNum > 0) {
    return { mode: 'episode', season: seasonNum, episode: episodeNum };
  }
  if (rawScope.mode === 'season' && seasonNum > 0) {
    return { mode: 'season', season: seasonNum };
  }
  return { mode: 'full' };
}

export function sanitizeAllowDownload(val) {
  return val === false ? false : true;
}

export function sanitizeAllowSearch(val) {
  return val === true;
}

export function buildPublicSharePreview(record) {
  if (!record || typeof record !== 'object' || !record.item) return null;
  const it = record.item;
  return {
    name: it.name,
    type: it.type,
    year: it.year || (it.releaseInfo ? String(it.releaseInfo).slice(0, 4) : undefined),
    releaseInfo: it.releaseInfo,
    poster: it.poster,
    background: it.background,
    runtime: it.runtime,
    imdbRating: it.imdbRating,
    ratingKinopoisk: it.ratingKinopoisk,
    scope: record.scope || { mode: 'full' },
    allowDownload: sanitizeAllowDownload(record.allowDownload),
    allowSearch: sanitizeAllowSearch(record.allowSearch),
  };
}

export function evaluateShareRecordState(record, nowMs = Date.now()) {
  if (!record || typeof record !== 'object') {
    return { ok: false, code: 'not_found' };
  }
  if (record.revokedAt) {
    return { ok: false, code: 'revoked' };
  }
  if (typeof record.expiresAt === 'number' && record.expiresAt > 0 && nowMs >= record.expiresAt) {
    return { ok: false, code: 'expired' };
  }
  if (
    typeof record.lockedUntil === 'number' &&
    record.lockedUntil > nowMs
  ) {
    return {
      ok: false,
      code: 'locked',
      retryAfterSec: Math.max(1, Math.ceil((record.lockedUntil - nowMs) / 1000)),
    };
  }
  return { ok: true };
}

export function pruneShareStoreMap(map, nowMs = Date.now()) {
  const entries = Object.entries(map || {}).filter(([, rec]) => {
    if (!rec || typeof rec !== 'object' || !rec.token || !rec.item) return false;
    if (rec.revokedAt && nowMs - rec.revokedAt > 24 * 60 * 60 * 1000) return false;
    if (typeof rec.expiresAt === 'number' && nowMs - rec.expiresAt > 24 * 60 * 60 * 1000) {
      return false;
    }
    return true;
  });

  if (entries.length <= SHARE_MAX_ACTIVE_RECORDS) {
    return Object.fromEntries(entries);
  }
  entries.sort((a, b) => Number(b[1]?.createdAt || 0) - Number(a[1]?.createdAt || 0));
  return Object.fromEntries(entries.slice(0, SHARE_MAX_ACTIVE_RECORDS));
}
