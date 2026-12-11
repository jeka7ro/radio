// Netlify Serverless Cloud Fallback for Filmio Super Smart Remote (/api/remote/*)
// Primary real-time transport is QNAP LAN/HTTPS SSE (0 Netlify invocations);
// this function provides seamless cloud fallback when QNAP bridge is unavailable,
// with strict @netlify/blobs write-dedupe (identical state skips setJSON).
import { getStore } from '@netlify/blobs';

const DEVICE_TTL_MS = 95_000;
const COMMAND_TTL_MS = 25_000;
const MAX_COMMANDS_PER_PROFILE = 25;

const mem = globalThis.__aetherRemoteCloudStore || {
  devicesByKey: {},
  commandsByProfile: {},
  lastWrittenSig: {},
};
globalThis.__aetherRemoteCloudStore = mem;

function corsHeaders(extra = {}) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    'Cache-Control': 'no-store',
    ...extra,
  };
}

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' }),
  });
}

function sanitizeId(raw, fallback = 'p1', maxLen = 64) {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
  return cleaned || fallback;
}

function getRemoteBlobStore() {
  if (globalThis.__aetherTestRemoteBlobStore) {
    return globalThis.__aetherTestRemoteBlobStore;
  }
  try {
    return getStore({ name: 'filmio-remote-v1', consistency: 'strong' });
  } catch {
    return null;
  }
}

async function readBlobJson(store, key, fallback) {
  if (!store) return fallback;
  try {
    const val = await store.get(key, { type: 'json' });
    return val && typeof val === 'object' ? val : fallback;
  } catch {
    return fallback;
  }
}

async function writeBlobJsonDeduped(store, key, data, signature) {
  if (!store) return false;
  if (signature && mem.lastWrittenSig[key] === signature) {
    return false;
  }
  try {
    await store.setJSON(key, data);
    if (signature) mem.lastWrittenSig[key] = signature;
    return true;
  } catch {
    return false;
  }
}

function pruneDevicesMap(mapObj, now) {
  const fresh = {};
  for (const [k, dev] of Object.entries(mapObj || {})) {
    if (dev && typeof dev === 'object' && dev.deviceId && now - Number(dev.updatedAt || 0) <= DEVICE_TTL_MS) {
      fresh[k] = dev;
    }
  }
  return fresh;
}

function summarizeProfiles(devicesList) {
  const byProfile = new Map();
  for (const dev of devicesList) {
    const pid = sanitizeId(dev.profileId, 'p1');
    const arr = byProfile.get(pid) || [];
    arr.push(dev);
    byProfile.set(pid, arr);
  }
  const out = [];
  for (const [profileId, devs] of byProfile.entries()) {
    const playingCount = devs.filter((d) => d.mode && d.mode !== 'idle').length;
    const primary = devs[0];
    out.push({
      profileId,
      profileName: primary?.profileName || profileId,
      deviceCount: devs.length,
      playingCount,
      primaryDeviceName: primary?.deviceName,
      primaryTitle:
        primary?.mode === 'vod' && primary?.vod
          ? primary.vod.type === 'series' && primary.vod.season && primary.vod.episode
            ? `${primary.vod.name} · S${primary.vod.season}:E${primary.vod.episode}`
            : primary.vod.name
          : primary?.liveTv?.name || primary?.radio?.name || primary?.music?.title || undefined,
    });
  }
  return out;
}

export default async function handler(req) {
  const url = new URL(req.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  // Netlify Functions are short-lived; signal clients cleanly to avoid SSE spin-loops on cloud fallback
  if (pathname.endsWith('/events')) {
    return jsonResp(
      { ok: false, sseSupported: false, transport: 'cloud-fallback' },
      200
    );
  }

  const store = getRemoteBlobStore();
  const now = Date.now();

  if (pathname.endsWith('/state') || pathname === '/api/remote') {
    if (method === 'GET') {
      const profileId = url.searchParams.get('profileId') || 'all';
      const rawMap = await readBlobJson(store, 'devices_v1', mem.devicesByKey);
      const freshMap = pruneDevicesMap(rawMap, now);
      mem.devicesByKey = freshMap;
      const allDevices = Object.values(freshMap);
      const filtered =
        !profileId || profileId === 'all'
          ? allDevices
          : allDevices.filter((d) => sanitizeId(d.profileId, 'p1') === sanitizeId(profileId, 'p1'));
      return jsonResp({
        ok: true,
        profileId,
        devices: filtered,
        profiles: summarizeProfiles(allDevices),
        serverTime: now,
        transport: 'cloud-fallback',
      });
    }

    if (method === 'POST') {
      let body = {};
      try {
        body = await req.json();
      } catch {
        return jsonResp({ ok: false, error: 'Invalid JSON' }, 400);
      }
      const profileId = sanitizeId(body.profileId, 'p1');
      const deviceId = sanitizeId(body.deviceId, 'dev_unknown');
      const rawMap = await readBlobJson(store, 'devices_v1', mem.devicesByKey);
      const freshMap = pruneDevicesMap(rawMap, now);

      for (const [k, existing] of Object.entries(freshMap)) {
        if (existing.deviceId === deviceId && existing.profileId !== profileId) {
          delete freshMap[k];
        }
      }

      const key = `${profileId}::${deviceId}`;
      const nextDevice = {
        deviceId,
        deviceName: String(body.deviceName || 'Filmio TV').trim().slice(0, 80),
        deviceType: body.deviceType || 'tv',
        profileId,
        profileName: String(body.profileName || profileId).trim().slice(0, 48),
        updatedAt: now,
        mode: body.mode || 'idle',
        section: typeof body.section === 'string' ? body.section.slice(0, 48) : undefined,
        vod: body.vod ?? null,
        liveTv: body.liveTv ?? null,
        radio: body.radio ?? null,
        music: body.music ?? null,
      };
      freshMap[key] = nextDevice;
      mem.devicesByKey = freshMap;

      const sig = JSON.stringify(
        Object.entries(freshMap).map(([k, v]) => [k, v.mode, v.section, v.vod?.id, v.vod?.season, v.vod?.episode, v.vod?.paused, Math.floor((v.vod?.currentTime || 0) / 5), v.liveTv?.id, v.radio?.stationuuid])
      );
      await writeBlobJsonDeduped(store, 'devices_v1', freshMap, sig);

      // Also return any pending cloud commands for this device
      const cmdKey = `cmds_${profileId}`;
      const rawCmds = await readBlobJson(store, cmdKey, mem.commandsByProfile[profileId] || []);
      const validCmds = (Array.isArray(rawCmds) ? rawCmds : []).filter(
        (c) => c && now - Number(c.createdAt || 0) <= COMMAND_TTL_MS
      );
      const forDevice = validCmds.filter(
        (c) => c.targetDeviceId === deviceId || c.targetDeviceId === 'any'
      );
      if (forDevice.length > 0) {
        const remaining = validCmds.filter(
          (c) => c.targetDeviceId !== deviceId && c.targetDeviceId !== 'any'
        );
        mem.commandsByProfile[profileId] = remaining;
        await writeBlobJsonDeduped(store, cmdKey, remaining, JSON.stringify(remaining));
      }

      return jsonResp({
        ok: true,
        deviceId,
        profileId,
        pendingCommands: forDevice,
        serverTime: now,
        transport: 'cloud-fallback',
      });
    }

    if (method === 'DELETE') {
      const deviceId = sanitizeId(url.searchParams.get('deviceId'), '');
      const rawMap = await readBlobJson(store, 'devices_v1', mem.devicesByKey);
      const freshMap = pruneDevicesMap(rawMap, now);
      let removed = false;
      for (const [k, dev] of Object.entries(freshMap)) {
        if (dev.deviceId === deviceId) {
          delete freshMap[k];
          removed = true;
        }
      }
      mem.devicesByKey = freshMap;
      if (removed) {
        await writeBlobJsonDeduped(store, 'devices_v1', freshMap, `del_${deviceId}_${now}`);
      }
      return jsonResp({ ok: true, removed });
    }
  }

  if (pathname.endsWith('/unregister') && method === 'POST') {
    let body = {};
    try {
      body = await req.json();
    } catch {
      // ignore
    }
    const deviceId = sanitizeId(body.deviceId || url.searchParams.get('deviceId'), '');
    const rawMap = await readBlobJson(store, 'devices_v1', mem.devicesByKey);
    const freshMap = pruneDevicesMap(rawMap, now);
    let removed = false;
    for (const [k, dev] of Object.entries(freshMap)) {
      if (dev.deviceId === deviceId) {
        delete freshMap[k];
        removed = true;
      }
    }
    mem.devicesByKey = freshMap;
    if (removed) {
      await writeBlobJsonDeduped(store, 'devices_v1', freshMap, `unreg_${deviceId}_${now}`);
    }
    return jsonResp({ ok: true, removed });
  }

  if (pathname.endsWith('/command') && method === 'POST') {
    let body = {};
    try {
      body = await req.json();
    } catch {
      return jsonResp({ ok: false, error: 'Invalid JSON' }, 400);
    }
    const profileId = sanitizeId(body.profileId, 'p1');
    const type = String(body.type || '').trim();
    if (!type) return jsonResp({ ok: false, error: 'Missing command type' }, 400);
    const targetDeviceId =
      body.targetDeviceId && body.targetDeviceId !== 'auto'
        ? sanitizeId(body.targetDeviceId, 'any')
        : 'any';
    const cmdId =
      typeof body.cmdId === 'string' && body.cmdId
        ? sanitizeId(body.cmdId, `rcmd_${now}`, 80)
        : `rcmd_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

    const command = {
      cmdId,
      profileId,
      targetDeviceId,
      fromDeviceName: String(body.fromDeviceName || 'Filmio Remote').trim().slice(0, 64),
      createdAt: now,
      type,
      payload: body.payload && typeof body.payload === 'object' ? body.payload : undefined,
    };

    const cmdKey = `cmds_${profileId}`;
    const existing = await readBlobJson(store, cmdKey, mem.commandsByProfile[profileId] || []);
    const nextList = (Array.isArray(existing) ? existing : [])
      .filter((c) => c && now - Number(c.createdAt || 0) <= COMMAND_TTL_MS)
      .concat(command)
      .slice(-MAX_COMMANDS_PER_PROFILE);
    mem.commandsByProfile[profileId] = nextList;
    await writeBlobJsonDeduped(store, cmdKey, nextList, `cmd_${cmdId}`);

    return jsonResp({
      ok: true,
      cmdId,
      targetDeviceId,
      deliveredLive: false,
      transport: 'cloud-fallback',
      serverTime: now,
    });
  }

  if (pathname.endsWith('/commands') && method === 'GET') {
    const profileId = sanitizeId(url.searchParams.get('profileId'), 'p1');
    const deviceId = sanitizeId(url.searchParams.get('deviceId'), '');
    const afterMs = Number(url.searchParams.get('after') || 0) || 0;
    const cmdKey = `cmds_${profileId}`;
    const existing = await readBlobJson(store, cmdKey, mem.commandsByProfile[profileId] || []);
    const valid = (Array.isArray(existing) ? existing : []).filter(
      (c) => c && now - Number(c.createdAt || 0) <= COMMAND_TTL_MS
    );
    const matched = valid.filter(
      (c) =>
        (c.targetDeviceId === deviceId || c.targetDeviceId === 'any') &&
        Number(c.createdAt || 0) > afterMs
    );
    if (matched.length > 0) {
      const remaining = valid.filter((c) => !matched.includes(c));
      mem.commandsByProfile[profileId] = remaining;
      await writeBlobJsonDeduped(store, cmdKey, remaining, JSON.stringify(remaining));
    }
    return jsonResp({
      ok: true,
      commands: matched,
      serverTime: now,
      transport: 'cloud-fallback',
    });
  }

  return jsonResp({ ok: false, error: 'Unknown /api/remote route' }, 404);
}
