// Netlify Serverless Function for Private PIN-Protected Single-Title Share Links (/api/vod-share)
// Persists in @netlify/blobs (strong consistency) with write-dedupe and safe in-memory fallback.
// Admin actions (create/list/revoke) require the admin profile (p1) PIN verified against live tv-sync profiles.
import { getStore } from '@netlify/blobs';
import { SEED_PROFILES } from './_seedData.mjs';
import {
  SHARE_LOCKOUT_MS,
  SHARE_MAX_FAILED_ATTEMPTS,
  buildPublicSharePreview,
  clampShareTtlHours,
  evaluateShareRecordState,
  generatePinSalt,
  generateRandomSharePin,
  generateShareToken,
  hashSharePin,
  normalizeSharePin,
  normalizeShareToken,
  pruneShareStoreMap,
  sanitizeAllowDownload,
  sanitizeAllowSearch,
  sanitizeShareScope,
  sanitizeSharedVodItem,
  timingSafeEqualStr,
  verifySharePin,
} from '../../src/shared/vodShareLogic.mjs';

const SHARES_STORE_NAME = 'filmio-vod-shares-v1';
const SHARES_BLOB_KEY = 'shares_map_v1';
const PROFILES_STORE_NAME = 'filmio-tv-sync-v1';
const PROFILES_BLOB_KEY = 'profiles_state_v1';
const LEGACY_PROFILES_BLOB_KEY = 'profiles_v1';
const BLOB_CACHE_TTL_MS = 10_000;

const memState = globalThis.__aetherVodSharesState || {
  sharesMap: {},
  cacheTs: 0,
  lastWrittenJson: '',
  adminPinCache: '',
  adminPinCacheTs: 0,
};
globalThis.__aetherVodSharesState = memState;

function getSharesBlobStore() {
  if (globalThis.__aetherTestSharesBlobStore) {
    return globalThis.__aetherTestSharesBlobStore;
  }
  try {
    return getStore({ name: SHARES_STORE_NAME, consistency: 'strong' });
  } catch {
    return null;
  }
}

function getProfilesBlobStore() {
  if (globalThis.__aetherTestBlobStore) {
    return globalThis.__aetherTestBlobStore;
  }
  try {
    return getStore({ name: PROFILES_STORE_NAME, consistency: 'strong' });
  } catch {
    return null;
  }
}

async function resolveAdminProfilePin(forceFresh = false) {
  const now = Date.now();
  if (!forceFresh && memState.adminPinCache && now - memState.adminPinCacheTs < 60_000) {
    return memState.adminPinCache;
  }
  const profStore = getProfilesBlobStore();
  if (profStore) {
    for (const blobKey of [PROFILES_BLOB_KEY, LEGACY_PROFILES_BLOB_KEY]) {
      try {
        const data = await profStore.get(blobKey, { type: 'json' });
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.profiles)
            ? data.profiles
            : [];
        const p1 = list.find((p) => p && p.id === 'p1');
        if (p1 && typeof p1.pin === 'string' && p1.pin.trim()) {
          memState.adminPinCache = p1.pin.trim();
          memState.adminPinCacheTs = now;
          return memState.adminPinCache;
        }
      } catch {
        // try next key
      }
    }
  }
  const seedP1 = Array.isArray(SEED_PROFILES)
    ? SEED_PROFILES.find((p) => p && p.id === 'p1')
    : null;
  const fallbackPin =
    seedP1 && typeof seedP1.pin === 'string' ? seedP1.pin.trim() : '';
  if (fallbackPin) {
    memState.adminPinCache = fallbackPin;
    memState.adminPinCacheTs = now;
  }
  return fallbackPin;
}

async function readSharesMap(forceFresh = false) {
  const store = getSharesBlobStore();
  if (!store) {
    return { ...(memState.sharesMap || {}) };
  }
  const now = Date.now();
  if (!forceFresh && memState.cacheTs > 0 && now - memState.cacheTs < BLOB_CACHE_TTL_MS) {
    return { ...(memState.sharesMap || {}) };
  }
  try {
    const raw = await store.get(SHARES_BLOB_KEY, { type: 'json' });
    const clean = raw && typeof raw === 'object' ? raw : {};
    memState.sharesMap = clean;
    memState.cacheTs = now;
    memState.lastWrittenJson = JSON.stringify(clean);
    return { ...clean };
  } catch {
    return { ...(memState.sharesMap || {}) };
  }
}

async function writeSharesMap(nextMap) {
  const pruned = pruneShareStoreMap(nextMap, Date.now());
  memState.sharesMap = pruned;
  memState.cacheTs = Date.now();
  const store = getSharesBlobStore();
  if (!store) return false;
  try {
    const serialized = JSON.stringify(pruned);
    if (memState.lastWrittenJson === serialized) {
      return false;
    }
    await store.setJSON(SHARES_BLOB_KEY, pruned);
    memState.lastWrittenJson = serialized;
    return true;
  } catch {
    return false;
  }
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Filmio-Admin-Pin',
    },
  });
}

function resolvePublicOrigin(request) {
  try {
    const u = new URL(request.url);
    const host = (request.headers.get('x-forwarded-host') || u.hostname || '').toLowerCase();
    if (
      host &&
      !host.startsWith('localhost') &&
      !host.startsWith('127.0.0.1') &&
      !host.startsWith('192.168.') &&
      !host.startsWith('10.') &&
      !host.startsWith('remote.') &&
      !host.startsWith('hifi.')
    ) {
      const proto = request.headers.get('x-forwarded-proto') || u.protocol.replace(':', '') || 'https';
      return `${proto}://${host}`;
    }
  } catch {
    // ignore
  }
  return 'https://filmio.my';
}

function toAdminSummary(rec, origin) {
  return {
    token: rec.token,
    shareUrl: `${origin}/share/${encodeURIComponent(rec.token)}`,
    itemId: rec.item?.id || '',
    itemName: rec.item?.name || '',
    itemType: rec.item?.type === 'series' ? 'series' : 'movie',
    poster: rec.item?.poster || undefined,
    scope: rec.scope || { mode: 'full' },
    allowDownload: sanitizeAllowDownload(rec.allowDownload),
    allowSearch: sanitizeAllowSearch(rec.allowSearch),
    note: rec.note || undefined,
    createdAt: Number(rec.createdAt || 0),
    expiresAt: Number(rec.expiresAt || 0),
    viewsCount: Number(rec.viewsCount || 0),
    revokedAt: rec.revokedAt || null,
  };
}

export default async function handler(request) {
  try {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, X-Filmio-Admin-Pin',
        },
      });
    }

    const url = new URL(request.url);
    const publicOrigin = resolvePublicOrigin(request);

    // GET /api/vod-share?token=<tok> — Public guest metadata preview (NEVER returns PIN or stream URLs)
    if (request.method === 'GET') {
      const token = normalizeShareToken(url.searchParams.get('token'));
      if (!token) {
        return jsonResponse({ ok: false, code: 'not_found' });
      }
      const map = await readSharesMap(false);
      const record = map[token];
      const state = evaluateShareRecordState(record, Date.now());
      if (!state.ok) {
        return jsonResponse(state);
      }
      return jsonResponse({
        ok: true,
        token,
        requiresPin: true,
        expiresAt: record.expiresAt,
        preview: buildPublicSharePreview(record),
      });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, code: 'method_not_allowed' }, 405);
    }

    let body = null;
    try {
      const rawText = await request.text();
      body = rawText ? JSON.parse(rawText) : {};
    } catch {
      return jsonResponse({ ok: false, code: 'invalid_json' });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse({ ok: false, code: 'invalid_payload' });
    }

    const action = String(body.action || '').trim().toLowerCase();

    // 1. Public guest PIN verification: unlocks ONLY the single shared title
    if (action === 'verify') {
      const token = normalizeShareToken(body.token);
      const pin = normalizeSharePin(body.pin);
      if (!token) {
        return jsonResponse({ ok: false, code: 'not_found' });
      }
      const map = await readSharesMap(true);
      const record = map[token];
      const now = Date.now();
      const state = evaluateShareRecordState(record, now);
      if (!state.ok) {
        return jsonResponse(state);
      }
      if (!pin) {
        return jsonResponse({ ok: false, code: 'wrong_pin', attemptsLeft: Math.max(0, SHARE_MAX_FAILED_ATTEMPTS - Number(record.failedAttempts || 0)) });
      }

      const pinOk = verifySharePin(pin, record.pinSalt, record.pinHash);
      if (!pinOk) {
        const nextFails = Number(record.failedAttempts || 0) + 1;
        const lockedUntil = nextFails >= SHARE_MAX_FAILED_ATTEMPTS ? now + SHARE_LOCKOUT_MS : 0;
        map[token] = {
          ...record,
          failedAttempts: nextFails,
          ...(lockedUntil ? { lockedUntil } : {}),
        };
        await writeSharesMap(map);
        if (lockedUntil) {
          return jsonResponse({
            ok: false,
            code: 'locked',
            retryAfterSec: Math.ceil(SHARE_LOCKOUT_MS / 1000),
          });
        }
        return jsonResponse({
          ok: false,
          code: 'wrong_pin',
          attemptsLeft: Math.max(0, SHARE_MAX_FAILED_ATTEMPTS - nextFails),
        });
      }

      map[token] = {
        ...record,
        failedAttempts: 0,
        lockedUntil: 0,
        viewsCount: Number(record.viewsCount || 0) + 1,
        lastViewedAt: now,
      };
      await writeSharesMap(map);

      return jsonResponse({
        ok: true,
        token,
        expiresAt: record.expiresAt,
        scope: record.scope || { mode: 'full' },
        allowDownload: sanitizeAllowDownload(record.allowDownload),
        allowSearch: sanitizeAllowSearch(record.allowSearch),
        item: record.item,
      });
    }

    // 2. Admin-only actions (create / list / revoke): require valid p1 Admin PIN
    const providedAdminPin = String(
      request.headers.get('x-filmio-admin-pin') || body.adminPin || ''
    ).trim();
    let expectedAdminPin = await resolveAdminProfilePin(false);
    if (!expectedAdminPin || !timingSafeEqualStr(providedAdminPin, expectedAdminPin)) {
      expectedAdminPin = await resolveAdminProfilePin(true);
    }
    if (!expectedAdminPin || !timingSafeEqualStr(providedAdminPin, expectedAdminPin)) {
      return jsonResponse({ ok: false, code: 'unauthorized' });
    }

    if (action === 'create') {
      const cleanItem = sanitizeSharedVodItem(body.item);
      if (!cleanItem) {
        return jsonResponse({ ok: false, code: 'invalid_item' });
      }
      const requestedPin = body.pin ? normalizeSharePin(body.pin) : '';
      if (body.pin && !requestedPin) {
        return jsonResponse({ ok: false, code: 'invalid_pin' });
      }
      const pin = requestedPin || generateRandomSharePin();
      const ttlHours = clampShareTtlHours(body.ttlHours);
      const scope = sanitizeShareScope(body.scope, cleanItem.type);
      const allowDownload = sanitizeAllowDownload(body.allowDownload);
      const allowSearch = sanitizeAllowSearch(body.allowSearch);
      const note =
        typeof body.note === 'string' && body.note.trim()
          ? body.note.trim().slice(0, 120)
          : undefined;

      const map = await readSharesMap(true);
      let token = generateShareToken(10);
      while (map[token]) {
        token = generateShareToken(10);
      }

      const now = Date.now();
      const expiresAt = now + ttlHours * 60 * 60 * 1000;
      const pinSalt = generatePinSalt();
      const pinHash = hashSharePin(pin, pinSalt);

      const record = {
        token,
        pinSalt,
        pinHash,
        item: cleanItem,
        scope,
        allowDownload,
        allowSearch,
        ...(note ? { note } : {}),
        createdAt: now,
        expiresAt,
        viewsCount: 0,
        failedAttempts: 0,
        lockedUntil: 0,
        revokedAt: null,
      };
      map[token] = record;
      await writeSharesMap(map);

      return jsonResponse({
        ok: true,
        token,
        pin,
        ttlHours,
        expiresAt,
        allowDownload,
        allowSearch,
        shareUrl: `${publicOrigin}/share/${encodeURIComponent(token)}`,
        summary: toAdminSummary(record, publicOrigin),
      });
    }

    if (action === 'list') {
      const filterVodId = String(body.vodId || '').trim();
      const map = await readSharesMap(false);
      const now = Date.now();
      const list = Object.values(map)
        .filter((rec) => {
          if (!rec || !rec.token || !rec.item) return false;
          if (rec.revokedAt) return false;
          if (typeof rec.expiresAt === 'number' && now >= rec.expiresAt) return false;
          if (
            filterVodId &&
            rec.item.id !== filterVodId &&
            rec.item.imdbId !== filterVodId &&
            (!rec.item.kpId || `kp_${rec.item.kpId}` !== filterVodId)
          ) {
            return false;
          }
          return true;
        })
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
        .map((rec) => toAdminSummary(rec, publicOrigin));

      return jsonResponse({ ok: true, shares: list });
    }

    if (action === 'revoke') {
      const token = normalizeShareToken(body.token);
      if (!token) {
        return jsonResponse({ ok: false, code: 'not_found' });
      }
      const map = await readSharesMap(true);
      const rec = map[token];
      if (!rec) {
        return jsonResponse({ ok: false, code: 'not_found' });
      }
      map[token] = { ...rec, revokedAt: Date.now() };
      await writeSharesMap(map);
      return jsonResponse({ ok: true, token, revoked: true });
    }

    return jsonResponse({ ok: false, code: 'unknown_action' });
  } catch {
    return jsonResponse({ ok: false, code: 'internal_error' });
  }
}
