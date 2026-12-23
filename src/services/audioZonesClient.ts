import { useEffect, useState } from 'react';
import {
  buildFileListApiUrl,
  getFileListServerBase,
  isDirectLocalHost,
  isLocalBridgeProbePending,
  retryProbeLocalBridge,
  waitForLocalBridgeProbe,
} from './deviceContinuityService';
import {
  type AirPlaySyncTelemetry,
  type AudioZoneInfo,
  type AudioZoneTrackSnapshot,
  type SignalPathGrade,
  type SignalPathSummary,
  computeZoneVolumeUpdate,
  filterVisibleAudioZones,
  formatDevialetSourceLabel,
  resolveDelegatedSonosCoordinator,
  resolveSonosGroupHost,
} from '../server/audioZonesProtocol';

export type {
  AirPlaySyncTelemetry,
  AudioZoneInfo,
  AudioZoneTrackSnapshot,
  SignalPathGrade,
  SignalPathSummary,
};
export { filterVisibleAudioZones, formatDevialetSourceLabel, resolveSonosGroupHost };

export const LOCAL_AUDIO_ZONE_ID = 'local';
const ACTIVE_ZONE_STORAGE_KEY = 'filmio_active_audio_zone_v2';
const LEGACY_ACTIVE_ZONE_STORAGE_KEY = 'filmio_active_audio_zone_v1';

export interface AudioZonesClientState {
  coreName: string;
  lanIp: string;
  coreAvailable: boolean;
  remoteNetwork: boolean;
  airplaySyncAvailable: boolean;
  airplaySyncMemberIds: string[];
  airplaySyncTelemetry: AirPlaySyncTelemetry | null;
  isLoading: boolean;
  error: string | null;
  zones: AudioZoneInfo[];
  activeZoneId: string;
  lastUpdatedAt: number;
}

function isTailscaleRemoteHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname.toLowerCase();
  return /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h);
}

function readStoredZoneId(): string {
  try {
    // Safety invariant: NEVER silently restore a remote home speaker (Sonos/Devialet) from a previous session.
    // Every fresh browser/PWA session MUST start on the local device so playback from office/laptop can never leak home!
    if (localStorage.getItem(LEGACY_ACTIVE_ZONE_STORAGE_KEY)) {
      localStorage.removeItem(LEGACY_ACTIVE_ZONE_STORAGE_KEY);
    }
    if (localStorage.getItem(ACTIVE_ZONE_STORAGE_KEY)) {
      localStorage.removeItem(ACTIVE_ZONE_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return LOCAL_AUDIO_ZONE_ID;
}

function writeStoredZoneId(_zoneId: string): void {
  // Intentionally session-only in memory (never persist external home speakers across reloads/locations)
}

let state: AudioZonesClientState = {
  coreName: 'QNAP Filmio Core',
  lanIp: '',
  coreAvailable: false,
  remoteNetwork: false,
  airplaySyncAvailable: false,
  airplaySyncMemberIds: [],
  airplaySyncTelemetry: null,
  isLoading: false,
  error: null,
  zones: [],
  activeZoneId: typeof window !== 'undefined' ? readStoredZoneId() : LOCAL_AUDIO_ZONE_ID,
  lastUpdatedAt: 0,
};

const listeners = new Set<() => void>();
let inFlightListPromise: Promise<AudioZoneInfo[]> | null = null;

interface LocalVolumeLock {
  volume: number;
  muted: boolean;
  untilMs: number;
}

interface PendingVolumeCommand {
  volume: number;
  muted?: boolean;
  group?: boolean;
  resolvers: Array<() => void>;
}

const LOCAL_VOLUME_LOCK_MS = 2500;
const VOLUME_DEBOUNCE_MS = 70;
const localVolumeLockByZone = new Map<string, LocalVolumeLock>();
const pendingVolumeByZone = new Map<string, PendingVolumeCommand>();
const volumeTimerByZone = new Map<string, ReturnType<typeof setTimeout>>();
const inFlightVolumeZones = new Set<string>();

function mergeZonesPreservingLocalVolume(incoming: AudioZoneInfo[]): AudioZoneInfo[] {
  if (localVolumeLockByZone.size === 0) return incoming;
  const now = Date.now();
  return incoming.map((z) => {
    const lock = localVolumeLockByZone.get(z.id);
    if (!lock) return z;
    if (lock.untilMs <= now) {
      localVolumeLockByZone.delete(z.id);
      return z;
    }
    return { ...z, volume: lock.volume, muted: lock.muted };
  });
}

function applyVolumeLockToZone(zone: AudioZoneInfo): AudioZoneInfo {
  const lock = localVolumeLockByZone.get(zone.id);
  if (!lock) return zone;
  if (lock.untilMs <= Date.now()) {
    localVolumeLockByZone.delete(zone.id);
    return zone;
  }
  return { ...zone, volume: lock.volume, muted: lock.muted };
}

function emit(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // ignore subscriber errors
    }
  }
}

function setState(patch: Partial<AudioZonesClientState>): void {
  state = { ...state, ...patch };
  emit();
}

export function getAudioZonesState(): AudioZonesClientState {
  return state;
}

export function getActiveHardwareZone(): AudioZoneInfo | null {
  if (state.activeZoneId === LOCAL_AUDIO_ZONE_ID) return null;
  const found = state.zones.find((z) => z.id === state.activeZoneId);
  return found && found.online ? found : null;
}

export function isHardwareZoneActive(): boolean {
  return Boolean(getActiveHardwareZone());
}

export function setActiveAudioZoneId(zoneId: string): void {
  const clean = String(zoneId || LOCAL_AUDIO_ZONE_ID).trim() || LOCAL_AUDIO_ZONE_ID;
  writeStoredZoneId(clean);
  setState({ activeZoneId: clean, error: null });
}

async function resolveZonesEndpoint(path: string, allowForceBridgeRetry = false): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (!isDirectLocalHost() && !getFileListServerBase() && isLocalBridgeProbePending()) {
    await waitForLocalBridgeProbe(5500);
  }
  if (!isDirectLocalHost() && !getFileListServerBase() && allowForceBridgeRetry) {
    await retryProbeLocalBridge();
  }
  if (!isDirectLocalHost() && !getFileListServerBase()) {
    return null;
  }
  return buildFileListApiUrl(path);
}

export async function refreshAudioZones(force = false): Promise<AudioZoneInfo[]> {
  if (!force && inFlightListPromise) return inFlightListPromise;

  const task = (async () => {
    if (isTailscaleRemoteHost()) {
      setState({
        isLoading: false,
        coreAvailable: false,
        remoteNetwork: true,
        airplaySyncAvailable: false,
        airplaySyncMemberIds: [],
        airplaySyncTelemetry: null,
        zones: [],
        activeZoneId: LOCAL_AUDIO_ZONE_ID,
        error: null,
        lastUpdatedAt: Date.now(),
      });
      return [];
    }
    setState({ isLoading: true, error: null });
    try {
      let url = await resolveZonesEndpoint(
        `/api/audio-zones/list${force ? '?refresh=1' : ''}`,
        force
      );
      if (!url) {
        setState({
          isLoading: false,
          coreAvailable: false,
          zones: [],
          error: 'QNAP Core nu este conectat în acest moment.',
        });
        return [];
      }
      const reqTimeoutMs = force ? 16_000 : 9000;
      let res: Response;
      try {
        res = await fetch(url, {
          cache: 'no-store',
          signal: AbortSignal.timeout(reqTimeoutMs),
        });
      } catch (firstErr) {
        // Self-heal if Cloudflare Quick Tunnel rotated while tab stayed open
        if (!isDirectLocalHost() && (await retryProbeLocalBridge())) {
          url = buildFileListApiUrl(`/api/audio-zones/list${force ? '?refresh=1' : ''}`);
          res = await fetch(url, {
            cache: 'no-store',
            signal: AbortSignal.timeout(reqTimeoutMs),
          });
        } else {
          throw firstErr;
        }
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        ok?: boolean;
        remoteNetwork?: boolean;
        coreName?: string;
        lanIp?: string;
        airplaySyncAvailable?: boolean;
        airplaySyncMemberIds?: string[];
        airplaySyncTelemetry?: AirPlaySyncTelemetry | null;
        zones?: AudioZoneInfo[];
        error?: string;
      };
      if (data.remoteNetwork) {
        setState({
          coreAvailable: false,
          remoteNetwork: true,
          coreName: data.coreName || 'QNAP Filmio Core',
          lanIp: '',
          airplaySyncAvailable: false,
          airplaySyncMemberIds: [],
          airplaySyncTelemetry: null,
          zones: [],
          activeZoneId: LOCAL_AUDIO_ZONE_ID,
          isLoading: false,
          error: null,
          lastUpdatedAt: Date.now(),
        });
        return [];
      }
      if (!data.ok || !Array.isArray(data.zones)) {
        throw new Error(data.error || 'Răspuns invalid de la QNAP Audio Core');
      }

      const zones = mergeZonesPreservingLocalVolume(data.zones);
      const derivedSyncMembers = Array.isArray(data.airplaySyncMemberIds)
        ? data.airplaySyncMemberIds
        : zones.filter((z) => z.airplaySyncGrouped).map((z) => z.id);
      const syncAvail =
        typeof data.airplaySyncAvailable === 'boolean'
          ? data.airplaySyncAvailable
          : zones.some((z) => z.supportsAirPlaySync);
      let nextActiveId = state.activeZoneId;
      if (
        nextActiveId !== LOCAL_AUDIO_ZONE_ID &&
        !zones.some((z) => z.id === nextActiveId && z.online)
      ) {
        // Keep user aware if offline, or cleanly stay on local if removed
        if (!zones.some((z) => z.id === nextActiveId)) {
          nextActiveId = LOCAL_AUDIO_ZONE_ID;
          writeStoredZoneId(LOCAL_AUDIO_ZONE_ID);
        }
      }

      setState({
        coreAvailable: true,
        remoteNetwork: false,
        coreName: data.coreName || 'QNAP Filmio Core',
        lanIp: data.lanIp || '',
        airplaySyncAvailable: syncAvail,
        airplaySyncMemberIds: derivedSyncMembers,
        airplaySyncTelemetry: data.airplaySyncTelemetry ?? null,
        zones,
        activeZoneId: nextActiveId,
        isLoading: false,
        error: null,
        lastUpdatedAt: Date.now(),
      });
      return zones;
    } catch (err) {
      setState({
        isLoading: false,
        coreAvailable: false,
        error:
          err instanceof Error
            ? err.message
            : 'Nu am putut contacta QNAP Audio Zones.',
      });
      return state.zones;
    }
  })();

  inFlightListPromise = task;
  try {
    return await task;
  } finally {
    if (inFlightListPromise === task) inFlightListPromise = null;
  }
}

export async function pollAudioZoneState(
  zoneId: string
): Promise<(AudioZoneInfo & { queue?: AudioZoneTrackSnapshot[] }) | null> {
  if (!zoneId || zoneId === LOCAL_AUDIO_ZONE_ID) return null;
  const url = await resolveZonesEndpoint(
    `/api/audio-zones/state?zoneId=${encodeURIComponent(zoneId)}`
  );
  if (!url) return null;
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      zone?: AudioZoneInfo;
      coordinator?: AudioZoneInfo;
      zones?: AudioZoneInfo[];
      airplaySyncMemberIds?: string[];
      airplaySyncTelemetry?: AirPlaySyncTelemetry | null;
      queue?: AudioZoneTrackSnapshot[];
    };
    if (!data.ok) return null;
    if (Array.isArray(data.zones)) {
      const nextPatch: Partial<AudioZonesClientState> = {
        zones: mergeZonesPreservingLocalVolume(data.zones),
        coreAvailable: true,
        lastUpdatedAt: Date.now(),
      };
      if (Array.isArray(data.airplaySyncMemberIds)) {
        nextPatch.airplaySyncMemberIds = data.airplaySyncMemberIds;
      }
      if (data.airplaySyncTelemetry !== undefined) {
        nextPatch.airplaySyncTelemetry = data.airplaySyncTelemetry;
      }
      setState(nextPatch);
    }
    const target = data.coordinator || data.zone || null;
    if (!target) return null;
    return {
      ...applyVolumeLockToZone(target),
      queue: Array.isArray(data.queue) ? data.queue : undefined,
    };
  } catch {
    return null;
  }
}

async function postAudioZoneApi<T>(
  path: string,
  payload: Record<string, unknown>,
  timeoutMs = 15_000
): Promise<T> {
  const url = await resolveZonesEndpoint(path);
  if (!url) {
    throw new Error('QNAP Audio Core nu este accesibil.');
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  if (!res.ok || data.ok === false) {
    const message = data.error || `Eroare Audio Zone (HTTP ${res.status})`;
    setState({ error: message });
    throw new Error(message);
  }
  setState({ error: null });
  return data;
}

export async function playTrackOnAudioZone(
  zoneId: string,
  track: AudioZoneTrackSnapshot,
  startSec = 0,
  queue?: AudioZoneTrackSnapshot[],
  mode?: { shuffle?: boolean; repeat?: boolean }
): Promise<{
  zone: AudioZoneInfo;
  sessionId: string;
  signalPath: SignalPathSummary;
  durationSec: number;
}> {
  const res = await postAudioZoneApi<{
    zone: AudioZoneInfo;
    sessionId: string;
    signalPath: SignalPathSummary;
    durationSec: number;
  }>(
    '/api/audio-zones/play',
    {
      zoneId,
      track,
      startSec,
      ...(Array.isArray(queue) && queue.length > 0 ? { queue: queue.slice(0, 150) } : {}),
      ...(typeof mode?.shuffle === 'boolean' ? { shuffle: mode.shuffle } : {}),
      ...(typeof mode?.repeat === 'boolean' ? { repeat: mode.repeat } : {}),
    },
    35_000
  );
  if (res.zone) {
    const nextZones = state.zones.map((z) =>
      z.id === res.zone.id || z.coordinatorId === res.zone.id
        ? {
            ...z,
            transportState: res.zone.transportState,
            currentTrack: res.zone.currentTrack,
            signalPath: res.zone.signalPath,
            elapsedSec: res.zone.elapsedSec,
            durationSec: res.zone.durationSec,
          }
        : z
    );
    setState({ zones: nextZones, lastUpdatedAt: Date.now() });
  }
  return res;
}

export async function setAudioZoneQueueMode(
  zoneId: string,
  mode: { shuffle?: boolean; repeat?: boolean }
): Promise<void> {
  await postAudioZoneApi(
    '/api/audio-zones/transport',
    {
      zoneId,
      action: 'mode',
      ...(typeof mode.shuffle === 'boolean' ? { shuffle: mode.shuffle } : {}),
      ...(typeof mode.repeat === 'boolean' ? { repeat: mode.repeat } : {}),
    },
    6000
  );
}

export async function sendAudioZoneTransport(
  zoneId: string,
  action: 'play' | 'pause' | 'stop' | 'seek',
  positionSec?: number
): Promise<AudioZoneInfo | null> {
  const res = await postAudioZoneApi<{ zone?: AudioZoneInfo }>(
    '/api/audio-zones/transport',
    { zoneId, action, ...(typeof positionSec === 'number' ? { positionSec } : {}) },
    14_000
  );
  if (res.zone) {
    const updated = res.zone;
    setState({
      zones: state.zones.map((z) => (z.id === updated.id ? { ...z, ...updated } : z)),
      lastUpdatedAt: Date.now(),
    });
    return updated;
  }
  return null;
}

async function flushPendingVolumeCommand(zoneId: string): Promise<void> {
  if (inFlightVolumeZones.has(zoneId)) return;
  const cmd = pendingVolumeByZone.get(zoneId);
  if (!cmd) return;
  pendingVolumeByZone.delete(zoneId);
  inFlightVolumeZones.add(zoneId);

  try {
    await postAudioZoneApi(
      '/api/audio-zones/volume',
      {
        zoneId,
        volume: cmd.volume,
        ...(typeof cmd.muted === 'boolean' ? { muted: cmd.muted } : {}),
        ...(cmd.group ? { group: true } : {}),
      },
      6000
    );
    if (!pendingVolumeByZone.has(zoneId)) {
      const existing = localVolumeLockByZone.get(zoneId);
      if (existing) {
        localVolumeLockByZone.set(zoneId, {
          ...existing,
          untilMs: Date.now() + 1400,
        });
      }
    }
  } catch (err) {
    if (!pendingVolumeByZone.has(zoneId)) {
      localVolumeLockByZone.delete(zoneId);
    }
    console.warn('[AudioZones] Volume update failed:', err);
  } finally {
    inFlightVolumeZones.delete(zoneId);
    for (const resolve of cmd.resolvers) {
      try {
        resolve();
      } catch {
        // ignore
      }
    }
    if (pendingVolumeByZone.has(zoneId)) {
      void flushPendingVolumeCommand(zoneId);
    }
  }
}

export function setAudioZoneVolume(
  zoneId: string,
  volume: number,
  options?: { group?: boolean }
): Promise<void> {
  const curZone = state.zones.find((z) => z.id === zoneId);
  const mutation = computeZoneVolumeUpdate(volume, Boolean(curZone?.muted));

  // Lock optimistic volume briefly so concurrent 3.5s polls cannot snap the slider back mid-drag
  localVolumeLockByZone.set(zoneId, {
    volume: mutation.volume,
    muted: mutation.muted,
    untilMs: Date.now() + LOCAL_VOLUME_LOCK_MS,
  });

  // Optimistic local UI update for crisp tactile slider feel
  setState({
    zones: state.zones.map((z) =>
      z.id === zoneId ? { ...z, volume: mutation.volume, muted: mutation.muted } : z
    ),
  });

  return new Promise<void>((resolve) => {
    const existing = pendingVolumeByZone.get(zoneId);
    const nextMuted: boolean | undefined = mutation.shouldUnmute
      ? false
      : existing?.muted === false && mutation.volume > 0
        ? false
        : undefined;

    if (existing) {
      existing.volume = mutation.volume;
      existing.muted = nextMuted;
      existing.group = Boolean(options?.group);
      existing.resolvers.push(resolve);
    } else {
      pendingVolumeByZone.set(zoneId, {
        volume: mutation.volume,
        muted: nextMuted,
        group: Boolean(options?.group),
        resolvers: [resolve],
      });
    }

    if (inFlightVolumeZones.has(zoneId)) {
      return;
    }

    const existingTimer = volumeTimerByZone.get(zoneId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }
    volumeTimerByZone.set(
      zoneId,
      setTimeout(() => {
        volumeTimerByZone.delete(zoneId);
        void flushPendingVolumeCommand(zoneId);
      }, VOLUME_DEBOUNCE_MS)
    );
  });
}

export async function setAudioZoneMute(
  zoneId: string,
  muted: boolean,
  options?: { group?: boolean }
): Promise<void> {
  const curZone = state.zones.find((z) => z.id === zoneId);
  localVolumeLockByZone.set(zoneId, {
    volume: curZone?.volume ?? 0,
    muted,
    untilMs: Date.now() + LOCAL_VOLUME_LOCK_MS,
  });
  setState({
    zones: state.zones.map((z) => (z.id === zoneId ? { ...z, muted } : z)),
  });
  try {
    await postAudioZoneApi(
      '/api/audio-zones/volume',
      { zoneId, muted, ...(options?.group ? { group: true } : {}) },
      6000
    );
  } catch (err) {
    localVolumeLockByZone.delete(zoneId);
    console.warn('[AudioZones] Mute update failed:', err);
  }
}

export async function groupAudioZones(payload: {
  action: 'join' | 'ungroup' | 'group_all' | 'sync_all' | 'sync_clear' | 'resync';
  mode?: 'sonos' | 'airplay';
  coordinatorId?: string;
  memberId?: string;
}): Promise<AudioZoneInfo[]> {
  const prevTargetZone =
    payload.action === 'ungroup' && payload.memberId
      ? state.zones.find((z) => z.id === payload.memberId) || null
      : null;
  const fallbackNextCoord =
    prevTargetZone && prevTargetZone.isCoordinator && prevTargetZone.groupMemberIds.length > 1
      ? resolveDelegatedSonosCoordinator({
          ungroupedMember: prevTargetZone,
          zones: state.zones,
        })
      : null;

  const res = await postAudioZoneApi<{
    zones?: AudioZoneInfo[];
    nextActiveZoneId?: string;
    airplaySyncMemberIds?: string[];
    airplaySyncTelemetry?: AirPlaySyncTelemetry | null;
  }>('/api/audio-zones/group', payload, 22_000);
  if (Array.isArray(res.zones)) {
    const syncMembers = Array.isArray(res.airplaySyncMemberIds)
      ? res.airplaySyncMemberIds
      : res.zones.filter((z) => z.airplaySyncGrouped).map((z) => z.id);
    const delegatedActiveId = res.nextActiveZoneId || fallbackNextCoord?.id;
    const shouldFollowDelegated =
      payload.action === 'ungroup' &&
      Boolean(delegatedActiveId) &&
      state.activeZoneId === payload.memberId &&
      res.zones.some((z) => z.id === delegatedActiveId && z.online);
    setState({
      zones: res.zones,
      airplaySyncMemberIds: syncMembers,
      ...(shouldFollowDelegated && delegatedActiveId
        ? { activeZoneId: delegatedActiveId }
        : {}),
      ...(res.airplaySyncTelemetry !== undefined
        ? { airplaySyncTelemetry: res.airplaySyncTelemetry }
        : {}),
      lastUpdatedAt: Date.now(),
    });
    return res.zones;
  }
  return refreshAudioZones(true);
}

export async function setAudioZoneHidden(
  zoneId: string,
  hidden: boolean,
  removeManualIp?: string
): Promise<AudioZoneInfo[]> {
  const prevZones = state.zones;
  const prevActiveId = state.activeZoneId;
  const optimisticZones = state.zones.map((z) =>
    z.id === zoneId ? { ...z, hidden } : z
  );
  let nextActiveId = state.activeZoneId;
  if (hidden && state.activeZoneId === zoneId) {
    const fallbackPlaying = optimisticZones.find(
      (z) => !z.hidden && z.online && z.transportState === 'PLAYING'
    );
    nextActiveId = fallbackPlaying?.id || LOCAL_AUDIO_ZONE_ID;
  }
  setState({
    zones: optimisticZones,
    activeZoneId: nextActiveId,
  });
  try {
    const res = await postAudioZoneApi<{ zones?: AudioZoneInfo[] }>(
      '/api/audio-zones/hidden',
      { zoneId, hidden, ...(removeManualIp ? { removeManualIp } : {}) },
      8000
    );
    if (Array.isArray(res.zones)) {
      setState({
        zones: res.zones,
        activeZoneId: nextActiveId,
        lastUpdatedAt: Date.now(),
      });
      return res.zones;
    }
    return optimisticZones;
  } catch (err) {
    setState({ zones: prevZones, activeZoneId: prevActiveId });
    throw err;
  }
}

export async function setAudioZoneSyncOffset(
  zoneId: string,
  offsetMs: number
): Promise<AudioZoneInfo[]> {
  const clamped = Math.max(-250, Math.min(250, Math.round(offsetMs)));
  setState({
    zones: state.zones.map((z) => (z.id === zoneId ? { ...z, syncOffsetMs: clamped } : z)),
  });
  const res = await postAudioZoneApi<{
    zones?: AudioZoneInfo[];
    airplaySyncTelemetry?: AirPlaySyncTelemetry | null;
  }>('/api/audio-zones/sync-offset', { zoneId, offsetMs: clamped }, 22_000);
  if (Array.isArray(res.zones)) {
    setState({
      zones: res.zones,
      ...(res.airplaySyncTelemetry !== undefined
        ? { airplaySyncTelemetry: res.airplaySyncTelemetry }
        : {}),
      lastUpdatedAt: Date.now(),
    });
    return res.zones;
  }
  return state.zones;
}

export async function setDevialetNightMode(
  zoneId: string,
  nightMode: boolean
): Promise<void> {
  setState({
    zones: state.zones.map((z) => (z.id === zoneId ? { ...z, nightMode } : z)),
  });
  await postAudioZoneApi('/api/audio-zones/devialet-settings', { zoneId, nightMode }, 6000);
}

export async function setDevialetSource(
  zoneId: string,
  sourceType: 'optical' | 'bluetooth'
): Promise<AudioZoneInfo | null> {
  const prevZones = state.zones;
  setState({
    zones: state.zones.map((z) =>
      z.id === zoneId ? { ...z, devialetSourceType: sourceType } : z
    ),
  });
  try {
    const res = await postAudioZoneApi<{ zone?: AudioZoneInfo }>(
      '/api/audio-zones/devialet-settings',
      { zoneId, sourceType },
      7000
    );
    if (res.zone) {
      const updated = res.zone;
      setState({
        zones: state.zones.map((z) => (z.id === updated.id ? { ...z, ...updated } : z)),
        lastUpdatedAt: Date.now(),
      });
      return updated;
    }
    return null;
  } catch (err) {
    setState({ zones: prevZones });
    throw err;
  }
}

export async function saveManualAudioZone(payload: {
  ip: string;
  name?: string;
  kind?: 'devialet' | 'sonos' | 'upnp';
  remove?: boolean;
}): Promise<AudioZoneInfo[]> {
  const res = await postAudioZoneApi<{ zones?: AudioZoneInfo[] }>(
    '/api/audio-zones/manual',
    payload,
    12_000
  );
  if (Array.isArray(res.zones)) {
    setState({ zones: res.zones, lastUpdatedAt: Date.now() });
    return res.zones;
  }
  return state.zones;
}

export function buildLocalDeviceSignalPath(track?: {
  title?: string;
  isRadio?: boolean;
  codec?: string;
  sampleRateHz?: number;
  bitDepth?: number;
  bitrateKbps?: number;
  sourceLabel?: string;
  isRemoteArc?: boolean;
  arcTranscoded320?: boolean;
} | null): SignalPathSummary {
  const isRadio = Boolean(track?.isRadio);
  const isRemoteArc = Boolean(track?.isRemoteArc);
  const arcTranscoded320 = Boolean(track?.arcTranscoded320);
  const codec = String(track?.codec || (isRadio ? 'MP3/AAC' : 'AAC-LC')).toUpperCase();
  const isSourceLossless = !isRadio && /\b(FLAC|ALAC|WAV|PCM|AIFF|DSD)\b/.test(codec);
  const isLossless = isSourceLossless && !arcTranscoded320;
  const sr = track?.sampleRateHz || 44100;
  const bits = track?.bitDepth || 16;
  const khz = sr % 1000 === 0 ? `${sr / 1000} kHz` : `${(sr / 1000).toFixed(1)} kHz`;
  const grade: SignalPathGrade = isLossless ? 'lossless' : 'high_quality';

  const stages: SignalPathSummary['stages'] = [
    {
      label: 'Sursă audio',
      detail: isRadio
        ? `Radio Live · ${codec}`
        : isSourceLossless
          ? `${codec} ${khz} ${bits}-bit · ${track?.sourceLabel || 'QNAP FLAC Library'}`
          : `${codec} ${khz} · ${track?.sourceLabel || 'Filmio M4A Core'}`,
      kind: 'source',
      grade: isSourceLossless ? 'lossless' : 'high_quality',
    },
  ];

  if (arcTranscoded320) {
    stages.push({
      label: 'ARC DSP (QNAP)',
      detail: 'Conversie 320 kbps MP3 pentru 4G/5G & Safari',
      kind: 'dsp',
      grade: 'high_quality',
    });
  }

  if (isRemoteArc && !isRadio) {
    stages.push({
      label: 'Tunel securizat',
      detail: 'QNAP Core → Roon ARC HTTPS Remote',
      kind: 'transport',
      grade,
    });
  }

  stages.push({
    label: 'Ieșire audio',
    detail: 'Acest dispozitiv (Audio Engine)',
    kind: 'output',
    grade,
  });

  return {
    grade,
    headline: isRemoteArc
      ? isLossless
        ? 'Lossless ARC'
        : 'High Quality ARC'
      : isLossless
        ? 'Lossless Local'
        : 'High Quality Local',
    formatBadge: isRadio
      ? `LIVE · ${codec}`
      : arcTranscoded320
        ? 'ARC 320k'
        : isLossless
          ? `${codec} ${bits}/${Math.round(sr / 1000)}`
          : `${codec} ${khz}`,
    stages,
  };
}

export function useAudioZones(autoDiscover = true): AudioZonesClientState {
  const [snap, setSnap] = useState<AudioZonesClientState>(state);

  useEffect(() => {
    const onUpdate = () => setSnap(state);
    listeners.add(onUpdate);
    setSnap(state);
    if (autoDiscover && Date.now() - state.lastUpdatedAt > 20_000 && !inFlightListPromise) {
      void refreshAudioZones(false);
    }
    const onBridgeChanged = (ev: Event) => {
      const available = Boolean((ev as CustomEvent<boolean>).detail);
      if (available && autoDiscover) {
        void refreshAudioZones(true);
      }
    };
    window.addEventListener('aether:local-bridge-changed', onBridgeChanged);
    return () => {
      listeners.delete(onUpdate);
      window.removeEventListener('aether:local-bridge-changed', onBridgeChanged);
    };
  }, [autoDiscover]);

  return snap;
}
