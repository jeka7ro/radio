import { useEffect, useState } from 'react';
import {
  buildFileListApiUrl,
  getFileListServerBase,
  isDirectLocalHost,
  isLocalBridgeProbePending,
  waitForLocalBridgeProbe,
} from './deviceContinuityService';
import type {
  AudioZoneInfo,
  AudioZoneTrackSnapshot,
  SignalPathGrade,
  SignalPathSummary,
} from '../server/audioZonesProtocol';

export type { AudioZoneInfo, AudioZoneTrackSnapshot, SignalPathGrade, SignalPathSummary };

export const LOCAL_AUDIO_ZONE_ID = 'local';
const ACTIVE_ZONE_STORAGE_KEY = 'filmio_active_audio_zone_v1';

export interface AudioZonesClientState {
  coreName: string;
  lanIp: string;
  coreAvailable: boolean;
  isLoading: boolean;
  error: string | null;
  zones: AudioZoneInfo[];
  activeZoneId: string;
  lastUpdatedAt: number;
}

function readStoredZoneId(): string {
  try {
    const raw = localStorage.getItem(ACTIVE_ZONE_STORAGE_KEY);
    if (raw && raw.trim()) return raw.trim();
  } catch {
    // ignore storage errors
  }
  return LOCAL_AUDIO_ZONE_ID;
}

function writeStoredZoneId(zoneId: string): void {
  try {
    localStorage.setItem(ACTIVE_ZONE_STORAGE_KEY, zoneId);
  } catch {
    // ignore
  }
}

let state: AudioZonesClientState = {
  coreName: 'QNAP Filmio Core',
  lanIp: '',
  coreAvailable: false,
  isLoading: false,
  error: null,
  zones: [],
  activeZoneId: typeof window !== 'undefined' ? readStoredZoneId() : LOCAL_AUDIO_ZONE_ID,
  lastUpdatedAt: 0,
};

const listeners = new Set<() => void>();
let inFlightListPromise: Promise<AudioZoneInfo[]> | null = null;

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

async function resolveZonesEndpoint(path: string): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (!isDirectLocalHost() && !getFileListServerBase() && isLocalBridgeProbePending()) {
    await waitForLocalBridgeProbe(2500);
  }
  if (!isDirectLocalHost() && !getFileListServerBase()) {
    return null;
  }
  return buildFileListApiUrl(path);
}

export async function refreshAudioZones(force = false): Promise<AudioZoneInfo[]> {
  if (!force && inFlightListPromise) return inFlightListPromise;

  const task = (async () => {
    setState({ isLoading: true, error: null });
    try {
      const url = await resolveZonesEndpoint(
        `/api/audio-zones/list${force ? '?refresh=1' : ''}`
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
      const res = await fetch(url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        ok?: boolean;
        coreName?: string;
        lanIp?: string;
        zones?: AudioZoneInfo[];
        error?: string;
      };
      if (!data.ok || !Array.isArray(data.zones)) {
        throw new Error(data.error || 'Răspuns invalid de la QNAP Audio Core');
      }

      const zones = data.zones;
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
        coreName: data.coreName || 'QNAP Filmio Core',
        lanIp: data.lanIp || '',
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

export async function pollAudioZoneState(zoneId: string): Promise<AudioZoneInfo | null> {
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
    };
    if (!data.ok) return null;
    if (Array.isArray(data.zones)) {
      setState({ zones: data.zones, coreAvailable: true, lastUpdatedAt: Date.now() });
    }
    return data.coordinator || data.zone || null;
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
  startSec = 0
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
    { zoneId, track, startSec },
    25_000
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

export async function sendAudioZoneTransport(
  zoneId: string,
  action: 'play' | 'pause' | 'stop' | 'seek',
  positionSec?: number
): Promise<AudioZoneInfo | null> {
  const res = await postAudioZoneApi<{ zone?: AudioZoneInfo }>(
    '/api/audio-zones/transport',
    { zoneId, action, ...(typeof positionSec === 'number' ? { positionSec } : {}) },
    8000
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

export async function setAudioZoneVolume(
  zoneId: string,
  volume: number,
  options?: { group?: boolean }
): Promise<void> {
  const clamped = Math.max(0, Math.min(100, Math.round(volume)));
  // Optimistic local UI update for crisp tactile slider feel
  setState({
    zones: state.zones.map((z) =>
      z.id === zoneId ? { ...z, volume: clamped, muted: clamped === 0 ? true : z.muted } : z
    ),
  });
  await postAudioZoneApi(
    '/api/audio-zones/volume',
    { zoneId, volume: clamped, ...(options?.group ? { group: true } : {}) },
    5000
  );
}

export async function setAudioZoneMute(
  zoneId: string,
  muted: boolean,
  options?: { group?: boolean }
): Promise<void> {
  setState({
    zones: state.zones.map((z) => (z.id === zoneId ? { ...z, muted } : z)),
  });
  await postAudioZoneApi(
    '/api/audio-zones/volume',
    { zoneId, muted, ...(options?.group ? { group: true } : {}) },
    5000
  );
}

export async function groupAudioZones(payload: {
  action: 'join' | 'ungroup' | 'group_all';
  coordinatorId?: string;
  memberId?: string;
}): Promise<AudioZoneInfo[]> {
  const res = await postAudioZoneApi<{ zones?: AudioZoneInfo[] }>(
    '/api/audio-zones/group',
    payload,
    12_000
  );
  if (Array.isArray(res.zones)) {
    setState({ zones: res.zones, lastUpdatedAt: Date.now() });
    return res.zones;
  }
  return refreshAudioZones(true);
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
  bitrateKbps?: number;
} | null): SignalPathSummary {
  const isRadio = Boolean(track?.isRadio);
  const codec = track?.codec || (isRadio ? 'MP3/AAC' : 'AAC-LC');
  return {
    grade: 'high_quality',
    headline: 'High Quality Local',
    formatBadge: isRadio ? `LIVE · ${codec}` : `${codec} 44.1 kHz`,
    stages: [
      {
        label: 'Sursă audio',
        detail: isRadio
          ? `Radio Live · ${codec}`
          : `${codec} 44.1 kHz · Filmio M4A Core`,
        kind: 'source',
        grade: 'high_quality',
      },
      {
        label: 'Ieșire audio',
        detail: 'Acest dispozitiv (Browser Audio)',
        kind: 'output',
        grade: 'high_quality',
      },
    ],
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
    return () => {
      listeners.delete(onUpdate);
    };
  }, [autoDiscover]);

  return snap;
}
