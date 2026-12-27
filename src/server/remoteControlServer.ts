import type http from 'node:http';
import {
  REMOTE_COMMAND_TTL_MS,
  REMOTE_DEVICE_TTL_MS,
  computeRemoteDeviceStateSignature,
  createRemoteCommandId,
  inferRemoteDeviceKind,
  pickDefaultTargetDevice,
  pruneStaleRemoteDevices,
  sanitizeRemoteId,
  summarizeRemoteProfiles,
  type RemoteCommand,
  type RemoteCommandType,
  type RemoteDeviceState,
  type RemoteSyncTickEvent,
} from '../utils/remoteControlProtocol.ts';
import type { WatchSyncAnchor } from '../utils/watchSyncEngine.ts';

const MAX_BODY_BYTES = 256 * 1024;
const MAX_QUEUED_COMMANDS_PER_DEVICE = 25;

interface SseRemoteSubscriber {
  id: string;
  profileId: string; // specific profileId or 'all'
  res: http.ServerResponse;
  heartbeat: ReturnType<typeof setInterval>;
}

interface SseDeviceSubscriber {
  id: string;
  profileId: string;
  deviceId: string;
  res: http.ServerResponse;
  heartbeat: ReturnType<typeof setInterval>;
}

function writeSseEvent(
  res: http.ServerResponse,
  eventName: string,
  payload: unknown
): boolean {
  if (res.writableEnded || res.destroyed) return false;
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    return true;
  } catch {
    return false;
  }
}

export class RemoteControlHub {
  private devices = new Map<string, RemoteDeviceState>();
  private deviceSignatures = new Map<string, string>();
  private queuedCommands = new Map<string, RemoteCommand[]>();
  private remoteSubs = new Set<SseRemoteSubscriber>();
  private deviceSubs = new Set<SseDeviceSubscriber>();
  private pendingDisconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();

  private deviceKey(profileId: string, deviceId: string): string {
    return `${sanitizeRemoteId(profileId, 'p1')}::${sanitizeRemoteId(deviceId, 'dev')}`;
  }

  public pruneAll(now = Date.now()): void {
    for (const [key, dev] of this.devices.entries()) {
      if (now - dev.updatedAt > REMOTE_DEVICE_TTL_MS) {
        this.devices.delete(key);
        this.deviceSignatures.delete(key);
      }
    }
    for (const [key, list] of this.queuedCommands.entries()) {
      const fresh = list.filter((c) => now - c.createdAt <= REMOTE_COMMAND_TTL_MS);
      if (fresh.length === 0) {
        this.queuedCommands.delete(key);
      } else if (fresh.length !== list.length) {
        this.queuedCommands.set(key, fresh);
      }
    }
  }

  public getAllFreshDevices(now = Date.now()): RemoteDeviceState[] {
    this.pruneAll(now);
    return pruneStaleRemoteDevices(Array.from(this.devices.values()), now);
  }

  public getDevicesForProfile(profileId: string, now = Date.now()): RemoteDeviceState[] {
    const all = this.getAllFreshDevices(now);
    if (!profileId || profileId === 'all') return all;
    const cleanProfile = sanitizeRemoteId(profileId, 'p1');
    return all.filter((d) => sanitizeRemoteId(d.profileId, 'p1') === cleanProfile);
  }

  public upsertDeviceState(
    raw: Partial<RemoteDeviceState>,
    now = Date.now()
  ): { device: RemoteDeviceState; changed: boolean; pendingCommands: RemoteCommand[] } {
    const profileId = sanitizeRemoteId(raw.profileId, 'p1');
    const deviceId = sanitizeRemoteId(raw.deviceId, 'dev_unknown');
    const deviceName = String(raw.deviceName || 'Filmio TV').trim().slice(0, 80) || 'Filmio TV';
    const deviceType =
      raw.deviceType === 'tv' ||
      raw.deviceType === 'tablet' ||
      raw.deviceType === 'phone' ||
      raw.deviceType === 'desktop'
        ? raw.deviceType
        : inferRemoteDeviceKind(deviceName);
    const mode =
      raw.mode === 'vod' ||
      raw.mode === 'live_tv' ||
      raw.mode === 'radio' ||
      raw.mode === 'music'
        ? raw.mode
        : 'idle';

    // If this deviceId switched profile, evict its stale registration from any previous profile
    for (const [k, existing] of this.devices.entries()) {
      if (existing.deviceId === deviceId && existing.profileId !== profileId) {
        this.devices.delete(k);
        this.deviceSignatures.delete(k);
      }
    }

    const key = this.deviceKey(profileId, deviceId);
    const existingDevice = this.devices.get(key);
    const nextDevice: RemoteDeviceState = {
      deviceId,
      deviceName,
      deviceType,
      profileId,
      profileName: String(raw.profileName || profileId).trim().slice(0, 48) || profileId,
      updatedAt: now,
      appOrigin: typeof raw.appOrigin === 'string' ? raw.appOrigin.slice(0, 140) : undefined,
      mode,
      section: typeof raw.section === 'string' ? raw.section.slice(0, 48) : undefined,
      vod: raw.vod ?? null,
      liveTv: raw.liveTv ?? null,
      radio: raw.radio ?? null,
      music: raw.music ?? null,
      syncAnchor:
        raw.syncAnchor !== undefined
          ? raw.syncAnchor
          : mode === 'vod' || mode === 'live_tv'
            ? existingDevice?.syncAnchor ?? null
            : null,
    };

    const pendingTimer = this.pendingDisconnectTimers.get(key);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      this.pendingDisconnectTimers.delete(key);
    }
    const sig = computeRemoteDeviceStateSignature(nextDevice);
    const prevSig = this.deviceSignatures.get(key);
    const changed = prevSig !== sig;

    this.devices.set(key, nextDevice);
    this.deviceSignatures.set(key, sig);

    if (changed) {
      this.broadcastDevices(profileId, now);
    }

    const pendingCommands = this.consumeCommands(profileId, deviceId, 0, now);
    return { device: nextDevice, changed, pendingCommands };
  }

  public removeDevice(profileId: string, deviceId: string, now = Date.now()): boolean {
    const cleanProfile = sanitizeRemoteId(profileId, 'p1');
    const cleanDevice = sanitizeRemoteId(deviceId, '');
    if (!cleanDevice) return false;
    let removed = false;
    for (const [k, dev] of this.devices.entries()) {
      if (dev.deviceId === cleanDevice && (!profileId || dev.profileId === cleanProfile)) {
        this.devices.delete(k);
        this.deviceSignatures.delete(k);
        removed = true;
      }
    }
    if (removed) {
      this.broadcastDevices(cleanProfile, now);
    }
    return removed;
  }

  public dispatchCommand(
    input: {
      profileId?: string;
      targetDeviceId?: string;
      fromDeviceName?: string;
      type: RemoteCommandType;
      payload?: Record<string, unknown>;
      cmdId?: string;
    },
    now = Date.now()
  ): { ok: boolean; command: RemoteCommand; deliveredLive: boolean } {
    const profileId = sanitizeRemoteId(input.profileId, 'p1');
    const requestedTarget =
      input.targetDeviceId && input.targetDeviceId !== 'auto'
        ? sanitizeRemoteId(input.targetDeviceId, '')
        : '';

    let resolvedTargetId = requestedTarget;
    if (!resolvedTargetId) {
      const profileDevices = this.getDevicesForProfile(profileId, now);
      const picked = pickDefaultTargetDevice(profileDevices);
      resolvedTargetId = picked?.deviceId || 'any';
    }

    const command: RemoteCommand = {
      cmdId: input.cmdId ? sanitizeRemoteId(input.cmdId, createRemoteCommandId(), 80) : createRemoteCommandId(),
      profileId,
      targetDeviceId: resolvedTargetId,
      fromDeviceName: String(input.fromDeviceName || 'Filmio Remote').trim().slice(0, 64),
      createdAt: now,
      type: input.type,
      payload: input.payload && typeof input.payload === 'object' ? input.payload : undefined,
    };

    let deliveredLive = false;
    for (const sub of Array.from(this.deviceSubs)) {
      const profileMatches = sub.profileId === profileId || resolvedTargetId === sub.deviceId;
      const targetMatches =
        resolvedTargetId === 'any' || sub.deviceId === resolvedTargetId;
      if (profileMatches && targetMatches) {
        const sent = writeSseEvent(sub.res, 'command', command);
        if (sent) {
          deliveredLive = true;
        } else {
          this.detachDeviceSub(sub);
        }
      }
    }

    // Queue briefly ONLY if not delivered live over SSE (or if device reconnects within TTL)
    if (!deliveredLive) {
      const qKey = this.deviceKey(profileId, resolvedTargetId);
      const existing = (this.queuedCommands.get(qKey) || []).filter(
        (c) => now - c.createdAt <= REMOTE_COMMAND_TTL_MS
      );
      existing.push(command);
      if (existing.length > MAX_QUEUED_COMMANDS_PER_DEVICE) {
        existing.splice(0, existing.length - MAX_QUEUED_COMMANDS_PER_DEVICE);
      }
      this.queuedCommands.set(qKey, existing);
    }

    return { ok: true, command, deliveredLive };
  }

  public consumeCommands(
    profileId: string,
    deviceId: string,
    afterMs = 0,
    now = Date.now()
  ): RemoteCommand[] {
    const cleanProfile = sanitizeRemoteId(profileId, 'p1');
    const cleanDevice = sanitizeRemoteId(deviceId, '');
    if (!cleanDevice) return [];
    const matched: RemoteCommand[] = [];
    for (const targetKey of [
      this.deviceKey(cleanProfile, cleanDevice),
      this.deviceKey(cleanProfile, 'any'),
    ]) {
      const list = this.queuedCommands.get(targetKey);
      if (!list || list.length === 0) continue;
      const fresh = list.filter(
        (c) => now - c.createdAt <= REMOTE_COMMAND_TTL_MS && c.createdAt > afterMs
      );
      if (fresh.length > 0) {
        matched.push(...fresh);
      }
      this.queuedCommands.delete(targetKey);
    }
    return matched.sort((a, b) => a.createdAt - b.createdAt);
  }

  public broadcastDevices(changedProfileId: string, now = Date.now()): void {
    const allFresh = this.getAllFreshDevices(now);
    const profiles = summarizeRemoteProfiles(allFresh, now);
    for (const sub of Array.from(this.remoteSubs)) {
      if (sub.profileId !== 'all' && sub.profileId !== changedProfileId) {
        // Still update profile summary counters if another profile went live
        const filtered = allFresh.filter(
          (d) => sanitizeRemoteId(d.profileId, 'p1') === sub.profileId
        );
        const ok = writeSseEvent(sub.res, 'devices', {
          profileId: sub.profileId,
          devices: filtered,
          profiles,
          serverTime: now,
        });
        if (!ok) this.detachRemoteSub(sub);
        continue;
      }
      const devices =
        sub.profileId === 'all'
          ? allFresh
          : allFresh.filter((d) => sanitizeRemoteId(d.profileId, 'p1') === sub.profileId);
      const ok = writeSseEvent(sub.res, 'devices', {
        profileId: sub.profileId,
        devices,
        profiles,
        serverTime: now,
      });
      if (!ok) this.detachRemoteSub(sub);
    }
  }

  public updateDeviceSyncTick(
    input: {
      profileId?: string;
      deviceId?: string;
      mode?: string;
      syncAnchor?: Partial<WatchSyncAnchor> | null;
    },
    now = Date.now()
  ): { ok: boolean; watcherCount: number; serverTime: number } {
    const profileId = sanitizeRemoteId(input.profileId, 'p1');
    const deviceId = sanitizeRemoteId(input.deviceId, '');
    if (!deviceId || !input.syncAnchor || typeof input.syncAnchor !== 'object') {
      return { ok: false, watcherCount: this.remoteSubs.size, serverTime: now };
    }
    const key = this.deviceKey(profileId, deviceId);
    const cur = this.devices.get(key);
    const rawAnchor = input.syncAnchor;
    // Bound client-calibrated serverAtMs to within ±2.5s of true server now so drifted clocks never skew sync
    const clientServerAt = Number(rawAnchor.serverAtMs || 0);
    const safeServerAtMs =
      Number.isFinite(clientServerAt) && Math.abs(now - clientServerAt) <= 2500
        ? clientServerAt
        : now;
    const anchor: WatchSyncAnchor = {
      mediaTimeSec: Math.max(0, Number(rawAnchor.mediaTimeSec) || 0),
      serverAtMs: safeServerAtMs,
      paused: Boolean(rawAnchor.paused),
      buffering: Boolean(rawAnchor.buffering),
      playbackRate:
        Number.isFinite(Number(rawAnchor.playbackRate)) && Number(rawAnchor.playbackRate) > 0.25
          ? Number(rawAnchor.playbackRate)
          : 1,
      liveEdgeLatencySec:
        typeof rawAnchor.liveEdgeLatencySec === 'number' &&
        Number.isFinite(rawAnchor.liveEdgeLatencySec) &&
        rawAnchor.liveEdgeLatencySec >= 0
          ? Number(rawAnchor.liveEdgeLatencySec)
          : undefined,
      activeServer:
        typeof rawAnchor.activeServer === 'string'
          ? rawAnchor.activeServer.slice(0, 40)
          : undefined,
      activeTorrentId:
        typeof rawAnchor.activeTorrentId === 'number' && rawAnchor.activeTorrentId > 0
          ? rawAnchor.activeTorrentId
          : undefined,
      archiveProgramStart:
        typeof rawAnchor.archiveProgramStart === 'number' && rawAnchor.archiveProgramStart > 0
          ? rawAnchor.archiveProgramStart
          : undefined,
      archiveProgramStop:
        typeof rawAnchor.archiveProgramStop === 'number' && rawAnchor.archiveProgramStop > 0
          ? rawAnchor.archiveProgramStop
          : undefined,
      archiveProgramTitle:
        typeof rawAnchor.archiveProgramTitle === 'string'
          ? rawAnchor.archiveProgramTitle.slice(0, 140)
          : undefined,
      seq: Math.max(0, Math.floor(Number(rawAnchor.seq) || 0)),
    };

    const resolvedMode =
      input.mode === 'vod' || input.mode === 'live_tv'
        ? input.mode
        : cur?.mode || 'vod';
    if (cur) {
      cur.syncAnchor = anchor;
      cur.updatedAt = now;
      if (resolvedMode === 'vod' && cur.vod) {
        cur.vod.currentTime = Math.floor(anchor.mediaTimeSec);
        cur.vod.paused = anchor.paused;
      } else if (resolvedMode === 'live_tv' && cur.liveTv) {
        cur.liveTv.paused = anchor.paused;
      }
    }

    const tickPayload: RemoteSyncTickEvent = {
      profileId,
      deviceId,
      mode: resolvedMode,
      syncAnchor: anchor,
      serverTime: now,
    };

    let watcherCount = 0;
    for (const sub of Array.from(this.remoteSubs)) {
      if (sub.profileId !== 'all' && sub.profileId !== profileId) continue;
      const ok = writeSseEvent(sub.res, 'sync_tick', tickPayload);
      if (ok) {
        watcherCount += 1;
      } else {
        this.detachRemoteSub(sub);
      }
    }
    return { ok: true, watcherCount, serverTime: now };
  }

  public attachRemoteSse(
    profileIdRaw: string,
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): void {
    const profileId =
      !profileIdRaw || profileIdRaw === 'all'
        ? 'all'
        : sanitizeRemoteId(profileIdRaw, 'p1');
    const now = Date.now();
    const allFresh = this.getAllFreshDevices(now);
    const devices =
      profileId === 'all'
        ? allFresh
        : allFresh.filter((d) => sanitizeRemoteId(d.profileId, 'p1') === profileId);

    const sub: SseRemoteSubscriber = {
      id: `rsub_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      profileId,
      res,
      heartbeat: setInterval(() => {
        if (res.writableEnded || res.destroyed) {
          this.detachRemoteSub(sub);
          return;
        }
        try {
          res.write(`event: ping\ndata: {"t":${Date.now()}}\n\n`);
        } catch {
          this.detachRemoteSub(sub);
        }
      }, 25_000),
    };
    if (typeof sub.heartbeat.unref === 'function') sub.heartbeat.unref();

    this.remoteSubs.add(sub);
    writeSseEvent(res, 'snapshot', {
      profileId,
      devices,
      profiles: summarizeRemoteProfiles(allFresh, now),
      serverTime: now,
      transport: 'lan-sse',
    });

    const cleanup = () => this.detachRemoteSub(sub);
    req.on('close', cleanup);
    req.on('error', cleanup);
    res.on('close', cleanup);
  }

  public attachDeviceSse(
    profileIdRaw: string,
    deviceIdRaw: string,
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): void {
    const profileId = sanitizeRemoteId(profileIdRaw, 'p1');
    const deviceId = sanitizeRemoteId(deviceIdRaw, 'dev_unknown');
    const now = Date.now();

    // Close any previous SSE socket for the exact same deviceId so there are never duplicate deliveries
    for (const existing of Array.from(this.deviceSubs)) {
      if (existing.deviceId === deviceId) {
        this.detachDeviceSub(existing);
      }
    }

    const sub: SseDeviceSubscriber = {
      id: `dsub_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      profileId,
      deviceId,
      res,
      heartbeat: setInterval(() => {
        if (res.writableEnded || res.destroyed) {
          this.detachDeviceSub(sub);
          return;
        }
        // Keep device registration alive while SSE socket stays connected
        const key = this.deviceKey(profileId, deviceId);
        const cur = this.devices.get(key);
        if (cur) {
          cur.updatedAt = Date.now();
        }
        try {
          res.write(`event: ping\ndata: {"t":${Date.now()}}\n\n`);
        } catch {
          this.detachDeviceSub(sub);
        }
      }, 25_000),
    };
    if (typeof sub.heartbeat.unref === 'function') sub.heartbeat.unref();

    const dKey = this.deviceKey(profileId, deviceId);
    const existingGrace = this.pendingDisconnectTimers.get(dKey);
    if (existingGrace) {
      clearTimeout(existingGrace);
      this.pendingDisconnectTimers.delete(dKey);
    }
    this.deviceSubs.add(sub);
    writeSseEvent(res, 'ready', {
      ok: true,
      profileId,
      deviceId,
      serverTime: now,
      transport: 'lan-sse',
    });

    const pending = this.consumeCommands(profileId, deviceId, 0, now);
    for (const cmd of pending) {
      writeSseEvent(res, 'command', cmd);
    }

    const cleanup = () => this.detachDeviceSub(sub);
    req.on('close', cleanup);
    req.on('error', cleanup);
    res.on('close', cleanup);
  }

  private detachRemoteSub(sub: SseRemoteSubscriber): void {
    clearInterval(sub.heartbeat);
    this.remoteSubs.delete(sub);
    try {
      if (!sub.res.writableEnded && !sub.res.destroyed) sub.res.end();
    } catch {
      // ignore close errors
    }
  }

  private detachDeviceSub(sub: SseDeviceSubscriber): void {
    clearInterval(sub.heartbeat);
    const wasPresent = this.deviceSubs.delete(sub);
    try {
      if (!sub.res.writableEnded && !sub.res.destroyed) sub.res.end();
    } catch {
      // ignore close errors
    }
    if (!wasPresent) return;

    // If no active SSE socket remains for this device, evict it cleanly after a 5s reload grace window
    // so closed browser tabs never linger as ghost "Redă" duplicates for 95 seconds!
    let hasOtherSocket = false;
    for (const other of this.deviceSubs) {
      if (other.profileId === sub.profileId && other.deviceId === sub.deviceId) {
        hasOtherSocket = true;
        break;
      }
    }
    if (!hasOtherSocket) {
      const key = this.deviceKey(sub.profileId, sub.deviceId);
      const prevTimer = this.pendingDisconnectTimers.get(key);
      if (prevTimer) clearTimeout(prevTimer);
      const timer = setTimeout(() => {
        this.pendingDisconnectTimers.delete(key);
        for (const active of this.deviceSubs) {
          if (active.profileId === sub.profileId && active.deviceId === sub.deviceId) {
            return;
          }
        }
        this.removeDevice(sub.profileId, sub.deviceId);
      }, 5_000);
      if (typeof timer.unref === 'function') timer.unref();
      this.pendingDisconnectTimers.set(key, timer);
    }
  }
}

const sharedRemoteHub = new RemoteControlHub();

export function getSharedRemoteControlHub(): RemoteControlHub {
  return sharedRemoteHub;
}

function setRemoteCorsHeaders(res: http.ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  setRemoteCorsHeaders(res);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

export async function handleRemoteControlRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  hub: RemoteControlHub = sharedRemoteHub
): Promise<boolean> {
  const rawUrl = req.url || '/';
  const parsed = new URL(rawUrl, 'http://localhost');
  const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  if (!pathname.startsWith('/api/remote')) {
    return false;
  }

  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    setRemoteCorsHeaders(res);
    res.writeHead(204);
    res.end();
    return true;
  }

  // 0. Ultra-lightweight NTP clock ping for sub-50ms multi-device Watch Sync
  if (pathname === '/api/remote/clock' && method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      serverTime: Date.now(),
    });
    return true;
  }

  // 0b. Real-time Watch Sync anchor broadcast (LAN/Bridge SSE only, <250B payload)
  if (pathname === '/api/remote/sync-tick' && method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const resTick = hub.updateDeviceSyncTick({
        profileId: typeof body.profileId === 'string' ? body.profileId : 'p1',
        deviceId: typeof body.deviceId === 'string' ? body.deviceId : '',
        mode: typeof body.mode === 'string' ? body.mode : undefined,
        syncAnchor:
          body.syncAnchor && typeof body.syncAnchor === 'object'
            ? (body.syncAnchor as Partial<WatchSyncAnchor>)
            : null,
      });
      sendJson(res, 200, resTick);
    } catch (err) {
      sendJson(res, 400, {
        ok: false,
        error: err instanceof Error ? err.message : 'Bad sync tick',
      });
    }
    return true;
  }

  // 1. Instant Server-Sent Events stream for TV devices & /remote controllers
  if (pathname === '/api/remote/events' && method === 'GET') {
    const role = (parsed.searchParams.get('role') || 'remote').toLowerCase();
    const profileId = parsed.searchParams.get('profileId') || 'all';
    const deviceId = parsed.searchParams.get('deviceId') || '';

    setRemoteCorsHeaders(res);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    if (role === 'device' && deviceId) {
      hub.attachDeviceSse(profileId, deviceId, req, res);
    } else {
      hub.attachRemoteSse(profileId, req, res);
    }
    return true;
  }

  // 2. Read live devices snapshot (optional ?profileId=p1 or ?profileId=all)
  if ((pathname === '/api/remote/state' || pathname === '/api/remote') && method === 'GET') {
    const profileId = parsed.searchParams.get('profileId') || 'all';
    const now = Date.now();
    const allFresh = hub.getAllFreshDevices(now);
    const devices =
      !profileId || profileId === 'all'
        ? allFresh
        : allFresh.filter(
            (d) => sanitizeRemoteId(d.profileId, 'p1') === sanitizeRemoteId(profileId, 'p1')
          );
    sendJson(res, 200, {
      ok: true,
      profileId,
      devices,
      profiles: summarizeRemoteProfiles(allFresh, now),
      serverTime: now,
      transport: 'lan-sse',
    });
    return true;
  }

  // 3. Publish TV/device live playback state
  if (pathname === '/api/remote/state' && method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const { device, changed, pendingCommands } = hub.upsertDeviceState(
        body as Partial<RemoteDeviceState>
      );
      sendJson(res, 200, {
        ok: true,
        changed,
        deviceId: device.deviceId,
        profileId: device.profileId,
        pendingCommands,
        serverTime: Date.now(),
      });
    } catch (err) {
      sendJson(res, 400, {
        ok: false,
        error: err instanceof Error ? err.message : 'Bad request',
      });
    }
    return true;
  }

  // 4. Clean unregister on tab/TV close
  if (
    (pathname === '/api/remote/state' && method === 'DELETE') ||
    (pathname === '/api/remote/unregister' && method === 'POST')
  ) {
    let profileId = parsed.searchParams.get('profileId') || '';
    let deviceId = parsed.searchParams.get('deviceId') || '';
    if (!deviceId && method === 'POST') {
      try {
        const body = await readJsonBody(req);
        profileId = String(body.profileId || profileId || '');
        deviceId = String(body.deviceId || '');
      } catch {
        // ignore
      }
    }
    const removed = hub.removeDevice(profileId, deviceId);
    sendJson(res, 200, { ok: true, removed });
    return true;
  }

  // 5. Dispatch remote command from /remote to target TV/device
  if (pathname === '/api/remote/command' && method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const type = String(body.type || '').trim() as RemoteCommandType;
      if (!type) {
        sendJson(res, 400, { ok: false, error: 'Missing command type' });
        return true;
      }
      const result = hub.dispatchCommand({
        profileId: typeof body.profileId === 'string' ? body.profileId : 'p1',
        targetDeviceId: typeof body.targetDeviceId === 'string' ? body.targetDeviceId : undefined,
        fromDeviceName: typeof body.fromDeviceName === 'string' ? body.fromDeviceName : undefined,
        type,
        payload:
          body.payload && typeof body.payload === 'object'
            ? (body.payload as Record<string, unknown>)
            : undefined,
        cmdId: typeof body.cmdId === 'string' ? body.cmdId : undefined,
      });
      sendJson(res, 200, {
        ok: true,
        cmdId: result.command.cmdId,
        targetDeviceId: result.command.targetDeviceId,
        deliveredLive: result.deliveredLive,
        serverTime: Date.now(),
      });
    } catch (err) {
      sendJson(res, 400, {
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid command payload',
      });
    }
    return true;
  }

  // 6. Fallback poll dequeue for devices without SSE support
  if (pathname === '/api/remote/commands' && method === 'GET') {
    const profileId = parsed.searchParams.get('profileId') || 'p1';
    const deviceId = parsed.searchParams.get('deviceId') || '';
    const afterMs = Number(parsed.searchParams.get('after') || 0) || 0;
    const commands = hub.consumeCommands(profileId, deviceId, afterMs);
    sendJson(res, 200, {
      ok: true,
      commands,
      serverTime: Date.now(),
    });
    return true;
  }

  sendJson(res, 404, { ok: false, error: 'Unknown /api/remote endpoint' });
  return true;
}
