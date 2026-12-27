import {
  getFileListServerBase,
  isDirectLocalHost,
  waitForLocalBridgeProbe,
} from './deviceContinuityService';
import type {
  RemoteCommand,
  RemoteCommandType,
  RemoteDeviceState,
  RemoteProfileSummary,
  RemoteSyncTickEvent,
} from '../utils/remoteControlProtocol';
import {
  estimateClockOffsetFromSamples,
  type ClockCalibrationResult,
  type ClockPingSample,
  type WatchSyncAnchor,
} from '../utils/watchSyncEngine';

export type RemoteTransportKind = 'lan-sse' | 'bridge-sse' | 'cloud-fallback';

export interface ResolvedRemoteEndpoint {
  baseOrigin: string;
  transport: RemoteTransportKind;
  supportsSse: boolean;
}

export async function resolveRemoteApiEndpoint(): Promise<ResolvedRemoteEndpoint> {
  if (typeof window === 'undefined') {
    return { baseOrigin: '', transport: 'cloud-fallback', supportsSse: false };
  }
  if (isDirectLocalHost()) {
    return { baseOrigin: '', transport: 'lan-sse', supportsSse: true };
  }
  const existing = getFileListServerBase();
  if (existing) {
    return { baseOrigin: existing, transport: 'bridge-sse', supportsSse: true };
  }
  await waitForLocalBridgeProbe(2200);
  const discovered = getFileListServerBase();
  if (discovered) {
    return { baseOrigin: discovered, transport: 'bridge-sse', supportsSse: true };
  }
  return { baseOrigin: '', transport: 'cloud-fallback', supportsSse: false };
}

export function getSyncRemoteApiEndpoint(): ResolvedRemoteEndpoint {
  if (typeof window === 'undefined') {
    return { baseOrigin: '', transport: 'cloud-fallback', supportsSse: false };
  }
  if (isDirectLocalHost()) {
    return { baseOrigin: '', transport: 'lan-sse', supportsSse: true };
  }
  const existing = getFileListServerBase();
  if (existing) {
    return { baseOrigin: existing, transport: 'bridge-sse', supportsSse: true };
  }
  return { baseOrigin: '', transport: 'cloud-fallback', supportsSse: false };
}

export interface RemoteStateSnapshotResponse {
  ok: boolean;
  profileId: string;
  devices: RemoteDeviceState[];
  profiles: RemoteProfileSummary[];
  serverTime: number;
  transport: RemoteTransportKind;
}

export async function fetchRemoteDevicesSnapshot(
  profileId = 'all',
  endpoint?: ResolvedRemoteEndpoint
): Promise<RemoteStateSnapshotResponse> {
  const ep = endpoint || (await resolveRemoteApiEndpoint());
  const url = `${ep.baseOrigin}/api/remote/state?profileId=${encodeURIComponent(profileId || 'all')}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Remote state HTTP ${res.status}`);
  }
  const data = (await res.json()) as Partial<RemoteStateSnapshotResponse>;
  return {
    ok: Boolean(data.ok),
    profileId: data.profileId || profileId,
    devices: Array.isArray(data.devices) ? data.devices : [],
    profiles: Array.isArray(data.profiles) ? data.profiles : [],
    serverTime: Number(data.serverTime || Date.now()),
    transport: ep.transport,
  };
}

export async function publishRemoteDeviceState(
  state: RemoteDeviceState,
  endpoint?: ResolvedRemoteEndpoint
): Promise<{ ok: boolean; pendingCommands: RemoteCommand[] }> {
  const ep = endpoint || getSyncRemoteApiEndpoint();
  const url = `${ep.baseOrigin}/api/remote/state`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, pendingCommands: [] };
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      pendingCommands?: RemoteCommand[];
    } | null;
    return {
      ok: Boolean(data?.ok),
      pendingCommands: Array.isArray(data?.pendingCommands)
        ? data.pendingCommands
        : [],
    };
  } catch {
    return { ok: false, pendingCommands: [] };
  }
}

export function unregisterRemoteDeviceOnUnload(
  profileId: string,
  deviceId: string,
  endpoint?: ResolvedRemoteEndpoint
): void {
  if (typeof window === 'undefined' || !deviceId) return;
  const ep = endpoint || getSyncRemoteApiEndpoint();
  const url = `${ep.baseOrigin}/api/remote/unregister`;
  const payload = JSON.stringify({ profileId, deviceId });
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon(url, blob);
      return;
    }
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore
  }
}

export async function sendRemoteCommand(
  input: {
    profileId: string;
    targetDeviceId: string;
    fromDeviceName?: string;
    type: RemoteCommandType;
    payload?: Record<string, unknown>;
  },
  endpoint?: ResolvedRemoteEndpoint
): Promise<{ ok: boolean; cmdId?: string; deliveredLive?: boolean; error?: string }> {
  const ep = endpoint || (await resolveRemoteApiEndpoint());
  const url = `${ep.baseOrigin}/api/remote/command`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      cmdId?: string;
      deliveredLive?: boolean;
      error?: string;
    } | null;
    return {
      ok: Boolean(res.ok && data?.ok),
      cmdId: data?.cmdId,
      deliveredLive: Boolean(data?.deliveredLive),
      error: data?.error,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Eroare de conexiune',
    };
  }
}

export async function calibrateRemoteServerClock(
  endpoint?: ResolvedRemoteEndpoint
): Promise<ClockCalibrationResult> {
  const ep = endpoint || getSyncRemoteApiEndpoint();
  // Never hit Netlify serverless for clock pings — Watch Sync clock runs strictly on local QNAP LAN/Bridge SSE
  if (!ep.supportsSse) {
    return { offsetMs: 0, bestRttMs: 0 };
  }
  const url = `${ep.baseOrigin}/api/remote/clock`;
  const samples: ClockPingSample[] = [];
  for (let i = 0; i < 3; i += 1) {
    const clientSentMs = Date.now();
    try {
      const res = await fetch(url, { cache: 'no-store' });
      const clientRecvMs = Date.now();
      if (!res.ok) continue;
      const data = (await res.json().catch(() => null)) as { serverTime?: number } | null;
      if (typeof data?.serverTime === 'number' && data.serverTime > 0) {
        samples.push({ clientSentMs, serverTimeMs: data.serverTime, clientRecvMs });
      }
    } catch {
      // ignore transient LAN hiccup
    }
  }
  return estimateClockOffsetFromSamples(samples);
}

export async function publishRemoteSyncTick(
  payload: {
    profileId: string;
    deviceId: string;
    mode: 'vod' | 'live_tv';
    syncAnchor: WatchSyncAnchor;
  },
  endpoint?: ResolvedRemoteEndpoint
): Promise<{ ok: boolean; watcherCount: number; serverTime: number }> {
  const ep = endpoint || getSyncRemoteApiEndpoint();
  // Strict zero-Netlify-egress guard: only publish sub-second sync ticks over local QNAP LAN/Bridge SSE!
  if (!ep.supportsSse) {
    return { ok: false, watcherCount: 0, serverTime: Date.now() };
  }
  const url = `${ep.baseOrigin}/api/remote/sync-tick`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, watcherCount: 0, serverTime: Date.now() };
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      watcherCount?: number;
      serverTime?: number;
    } | null;
    return {
      ok: Boolean(data?.ok),
      watcherCount: Number(data?.watcherCount || 0),
      serverTime: Number(data?.serverTime || Date.now()),
    };
  } catch {
    return { ok: false, watcherCount: 0, serverTime: Date.now() };
  }
}

export interface RemoteSubscriptionHandle {
  close: () => void;
}

export function subscribeRemoteDevices(
  profileId: string,
  endpoint: ResolvedRemoteEndpoint,
  callbacks: {
    onSnapshot: (snap: {
      devices: RemoteDeviceState[];
      profiles: RemoteProfileSummary[];
      serverTime: number;
    }) => void;
    onSyncTick?: (tick: RemoteSyncTickEvent) => void;
    onConnectionChange?: (connected: boolean) => void;
  }
): RemoteSubscriptionHandle {
  if (typeof window === 'undefined' || !endpoint.supportsSse || typeof EventSource === 'undefined') {
    callbacks.onConnectionChange?.(false);
    return { close: () => {} };
  }

  let closed = false;
  let es: EventSource | null = null;
  let reconnectTimer: number | null = null;

  const connect = () => {
    if (closed) return;
    const url = `${endpoint.baseOrigin}/api/remote/events?role=remote&profileId=${encodeURIComponent(profileId || 'all')}`;
    try {
      es = new EventSource(url);
    } catch {
      callbacks.onConnectionChange?.(false);
      return;
    }

    const handlePayload = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(String(ev.data || '{}')) as {
          devices?: RemoteDeviceState[];
          profiles?: RemoteProfileSummary[];
          serverTime?: number;
        };
        callbacks.onConnectionChange?.(true);
        callbacks.onSnapshot({
          devices: Array.isArray(parsed.devices) ? parsed.devices : [],
          profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
          serverTime: Number(parsed.serverTime || Date.now()),
        });
      } catch {
        // ignore malformed SSE chunk
      }
    };

    es.addEventListener('snapshot', handlePayload as EventListener);
    es.addEventListener('devices', handlePayload as EventListener);
    if (callbacks.onSyncTick) {
      es.addEventListener('sync_tick', ((ev: MessageEvent) => {
        try {
          const parsed = JSON.parse(String(ev.data || '{}')) as RemoteSyncTickEvent;
          if (parsed && parsed.deviceId && parsed.syncAnchor) {
            callbacks.onSyncTick?.(parsed);
          }
        } catch {
          // ignore malformed sync_tick
        }
      }) as EventListener);
    }
    es.onopen = () => {
      callbacks.onConnectionChange?.(true);
    };
    es.onerror = () => {
      callbacks.onConnectionChange?.(false);
      if (es) {
        es.close();
        es = null;
      }
      if (!closed && reconnectTimer === null) {
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          connect();
        }, 3500);
      }
    };
  };

  connect();

  return {
    close: () => {
      closed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (es) {
        es.close();
        es = null;
      }
    },
  };
}

export function subscribeDeviceCommands(
  profileId: string,
  deviceId: string,
  endpoint: ResolvedRemoteEndpoint,
  callbacks: {
    onCommand: (cmd: RemoteCommand) => void;
    onConnectionChange?: (connected: boolean) => void;
  }
): RemoteSubscriptionHandle {
  if (
    typeof window === 'undefined' ||
    !endpoint.supportsSse ||
    typeof EventSource === 'undefined' ||
    !deviceId
  ) {
    callbacks.onConnectionChange?.(false);
    return { close: () => {} };
  }

  let closed = false;
  let es: EventSource | null = null;
  let reconnectTimer: number | null = null;
  let watchdogTimer: number | null = null;
  let sawNamedPing = false;

  const armWatchdog = () => {
    if (!sawNamedPing || closed) return;
    if (watchdogTimer !== null) window.clearTimeout(watchdogTimer);
    watchdogTimer = window.setTimeout(() => {
      watchdogTimer = null;
      if (closed) return;
      if (es) {
        es.close();
        es = null;
      }
      connect();
    }, 60_000);
  };

  const connect = () => {
    if (closed) return;
    if (es) {
      es.close();
      es = null;
    }
    const url = `${endpoint.baseOrigin}/api/remote/events?role=device&profileId=${encodeURIComponent(profileId || 'p1')}&deviceId=${encodeURIComponent(deviceId)}`;
    try {
      es = new EventSource(url);
    } catch {
      callbacks.onConnectionChange?.(false);
      return;
    }

    es.addEventListener('ready', () => {
      callbacks.onConnectionChange?.(true);
      armWatchdog();
    });
    es.addEventListener('ping', () => {
      sawNamedPing = true;
      callbacks.onConnectionChange?.(true);
      armWatchdog();
    });
    es.addEventListener('command', ((ev: MessageEvent) => {
      armWatchdog();
      try {
        const parsed = JSON.parse(String(ev.data || '{}')) as RemoteCommand;
        if (parsed && parsed.cmdId && parsed.type) {
          callbacks.onCommand(parsed);
        }
      } catch {
        // ignore
      }
    }) as EventListener);
    es.onopen = () => {
      callbacks.onConnectionChange?.(true);
      armWatchdog();
    };
    es.onerror = () => {
      callbacks.onConnectionChange?.(false);
      if (watchdogTimer !== null) {
        window.clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
      if (es) {
        es.close();
        es = null;
      }
      if (!closed && reconnectTimer === null) {
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          connect();
        }, 4000);
      }
    };
  };

  const onNetworkOrWake = () => {
    if (closed) return;
    if (!es || es.readyState === EventSource.CLOSED) {
      connect();
    }
  };
  window.addEventListener('online', onNetworkOrWake);
  document.addEventListener('visibilitychange', onNetworkOrWake);

  connect();

  return {
    close: () => {
      closed = true;
      window.removeEventListener('online', onNetworkOrWake);
      document.removeEventListener('visibilitychange', onNetworkOrWake);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (watchdogTimer !== null) {
        window.clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
      if (es) {
        es.close();
        es = null;
      }
    },
  };
}
