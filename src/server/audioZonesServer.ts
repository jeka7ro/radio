import type { IncomingMessage, ServerResponse } from 'node:http';
import http from 'node:http';
import dgram from 'node:dgram';
import dns from 'node:dns';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import {
  type AudioTrackDescriptor,
  type AudioZoneInfo,
  type AudioZoneKind,
  type AudioZoneTrackSnapshot,
  type SignalPathSummary,
  type SonosTopologyGroup,
  buildAirPlaySyncSignalPath,
  buildDidlLiteMetadata,
  buildSignalPath,
  buildSoapEnvelope,
  clampSpeakerSyncOffsetMs,
  collectSonosSlavesToUngroupForAirPlaySync,
  computeAirPlaySyncGroupMutation,
  expandAirPlaySyncGroupJoinMembers,
  extractSoapTagValue,
  formatHhMmSs,
  isClientOnHomeAudioLan,
  isExternalTrackUriTakeover,
  isHlsRadioStreamUrl,
  isValidPrivateLanIpv4,
  parseHhMmSs,
  parseSonosZoneGroupStateXml,
  pickNextQueueTrack,
  resolveDelegatedSonosCoordinator,
  resolveLiveAirPlaySyncMemberIds,
  shouldAutoAdvanceZone,
} from './audioZonesProtocol.ts';
import {
  buildAirPlayTargetsFromZones,
  getAirPlaySyncElapsedSec,
  getAirPlaySyncPlaybackState,
  getAirPlaySyncTelemetry,
  isAirPlaySyncAvailable,
  removeAirPlaySyncMember,
  setAirPlaySyncMemberMute,
  setAirPlaySyncMemberVolume,
  setAirPlaySyncPaused,
  startAirPlaySyncPlayback,
  stopAirPlaySyncPlayback,
} from './airplaySyncEngine.ts';
import { getLocalLibraryTrackById } from './musicLibraryServer.ts';
import { needsHardwareZoneFlacResample } from './musicLibraryHelpers.ts';

const requireAudioCjs = createRequire(import.meta.url);

function getAudioZonesFfmpegBinary(): string {
  const envBin = (process.env.FILMIO_FFMPEG_PATH || '').trim();
  if (envBin && fs.existsSync(envBin)) return envBin;
  try {
    const staticBin = requireAudioCjs('ffmpeg-static');
    if (typeof staticBin === 'string' && staticBin && fs.existsSync(staticBin)) {
      return staticBin;
    }
  } catch {
    // fallback to PATH
  }
  return 'ffmpeg';
}

export type { AudioZoneInfo, AudioZoneTrackSnapshot };

interface ActiveAudioStreamSession {
  id: string;
  ext: 'm4a' | 'mp3' | 'flac' | 'wav';
  mimeType: string;
  mode: 'youtube-local' | 'radio-proxy' | 'local-file';
  youtubeQueryPath?: string;
  remoteUrl?: string;
  localFilePath?: string;
  track: AudioZoneTrackSnapshot;
  signalPath: SignalPathSummary;
  zoneId: string;
  createdAt: number;
}

interface ManualZoneRecord {
  ip: string;
  name: string;
  kind: AudioZoneKind;
  port?: number;
}

const SONOS_MAC_PREFIXES = new Set([
  '48:a6:b8',
  '34:7e:5c',
  '54:2a:1b',
  'b8:e9:37',
  '94:9f:3e',
  '00:0e:58',
  '78:28:ca',
  '5c:aa:fd',
  'c4:38:75',
  'f0:f6:c1',
]);

const AV_TRANSPORT_URN = 'urn:schemas-upnp-org:service:AVTransport:1';
const RENDERING_CONTROL_URN = 'urn:schemas-upnp-org:service:RenderingControl:1';
const GROUP_RENDERING_URN = 'urn:schemas-upnp-org:service:GroupRenderingControl:1';
const ZONE_TOPOLOGY_URN = 'urn:schemas-upnp-org:service:ZoneGroupTopology:1';

const LOCAL_MUSIC_ROOT =
  (process.env.FILMIO_MUSIC_DIR || '').trim() || '/share/CACHEDEV6_DATA/Samsung/Music';
const MANUAL_ZONES_PATH = fs.existsSync('/share/CACHEDEV6_DATA/filmio-native')
  ? '/share/CACHEDEV6_DATA/filmio-native/audio-zones-manual.json'
  : path.join(os.tmpdir(), 'filmio-audio-zones-manual.json');
const SYNC_OFFSETS_PATH = fs.existsSync('/share/CACHEDEV6_DATA/filmio-native')
  ? '/share/CACHEDEV6_DATA/filmio-native/audio-zones-sync-offsets.json'
  : path.join(os.tmpdir(), 'filmio-audio-zones-sync-offsets.json');
const HIDDEN_ZONES_PATH = fs.existsSync('/share/CACHEDEV6_DATA/filmio-native')
  ? '/share/CACHEDEV6_DATA/filmio-native/audio-zones-hidden.json'
  : path.join(os.tmpdir(), 'filmio-audio-zones-hidden.json');

let cachedSyncOffsets: Record<string, number> | null = null;
let cachedHiddenZoneIds: Set<string> | null = null;
let lastAutoResyncAtMs = 0;

function readHiddenZoneIds(): Set<string> {
  if (cachedHiddenZoneIds) return cachedHiddenZoneIds;
  const result = new Set<string>();
  try {
    if (fs.existsSync(HIDDEN_ZONES_PATH)) {
      const raw = JSON.parse(fs.readFileSync(HIDDEN_ZONES_PATH, 'utf8'));
      if (Array.isArray(raw)) {
        for (const item of raw) {
          if (typeof item === 'string' && item.trim()) {
            result.add(item.trim());
          }
        }
      }
    }
  } catch {
    // ignore corrupt/missing hidden file
  }
  cachedHiddenZoneIds = result;
  return result;
}

function saveHiddenZoneIds(nextSet: Set<string>): Set<string> {
  const clean = new Set(Array.from(nextSet).map((id) => id.trim()).filter(Boolean));
  cachedHiddenZoneIds = clean;
  try {
    const tmp = `${HIDDEN_ZONES_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(Array.from(clean), null, 2), 'utf8');
    fs.renameSync(tmp, HIDDEN_ZONES_PATH);
  } catch (err) {
    console.warn('[AudioZones] Failed to persist hidden zones:', err);
  }
  return clean;
}

function readSyncOffsets(): Record<string, number> {
  if (cachedSyncOffsets) return cachedSyncOffsets;
  const result: Record<string, number> = {};
  try {
    if (fs.existsSync(SYNC_OFFSETS_PATH)) {
      const raw = JSON.parse(fs.readFileSync(SYNC_OFFSETS_PATH, 'utf8'));
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [k, v] of Object.entries(raw)) {
          if (typeof k === 'string' && k.trim()) {
            const clamped = clampSpeakerSyncOffsetMs(v);
            if (clamped !== 0) result[k.trim()] = clamped;
          }
        }
      }
    }
  } catch {
    // ignore corrupt/missing offsets file
  }
  cachedSyncOffsets = result;
  return result;
}

function saveSyncOffset(zoneId: string, offsetMs: number): Record<string, number> {
  const next = { ...readSyncOffsets() };
  const clamped = clampSpeakerSyncOffsetMs(offsetMs);
  if (clamped === 0) {
    delete next[zoneId];
  } else {
    next[zoneId] = clamped;
  }
  cachedSyncOffsets = next;
  try {
    const tmp = `${SYNC_OFFSETS_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmp, SYNC_OFFSETS_PATH);
  } catch (err) {
    console.warn('[AudioZones] Failed to persist sync offsets:', err);
  }
  return next;
}

const deviceModelCache = new Map<
  string,
  {
    model: string;
    friendlyName: string;
    manufacturer: string;
    avTransportPath: string;
    renderingControlPath: string;
    fetchedAt: number;
  }
>();

interface ActiveCoordinatorSession {
  sessionId: string;
  track: AudioZoneTrackSnapshot;
  signalPath: SignalPathSummary;
  expectedStreamPath: string;
  startedAt: number;
  sawPlaying: boolean;
  lastNonStoppedState: AudioZoneInfo['transportState'];
  lastPlayingAtMs: number;
  lastElapsedSec: number;
  lastDurationSec: number;
  pausedByUser: boolean;
  externalSourceTakeover: boolean;
  managedByAirPlaySync: boolean;
  shuffle: boolean;
  repeat: boolean;
  advancing: boolean;
  consecutiveErrors: number;
  prewarmedNextKey?: string;
}

const streamSessions = new Map<string, ActiveAudioStreamSession>();
const activeTrackByCoordinatorId = new Map<string, ActiveCoordinatorSession>();
const activeQueueByCoordinatorId = new Map<string, AudioZoneTrackSnapshot[]>();
const activeQueueModeByCoordinatorId = new Map<string, { shuffle: boolean; repeat: boolean }>();
let autoAdvanceTimer: ReturnType<typeof setInterval> | null = null;
let autoAdvanceTickBusy = false;

function sanitizeTrackSnapshot(raw: Record<string, unknown>): AudioZoneTrackSnapshot {
  return {
    id: typeof raw.id === 'string' ? raw.id : undefined,
    title: String(raw.title || 'Filmio Track'),
    artist: String(raw.artist || 'Filmio'),
    album: String(raw.album || 'Filmio Hi-Fi'),
    cover: typeof raw.cover === 'string' ? raw.cover : undefined,
    durationSec: Math.max(0, Number(raw.durationSec || 0) || 0),
    isRadio: Boolean(raw.isRadio),
    videoId: typeof raw.videoId === 'string' ? raw.videoId : undefined,
    fullAudioUrl: typeof raw.fullAudioUrl === 'string' ? raw.fullAudioUrl : undefined,
    streamUrl: typeof raw.streamUrl === 'string' ? raw.streamUrl : undefined,
    codec: typeof raw.codec === 'string' ? raw.codec : undefined,
    sampleRateHz: Number(raw.sampleRateHz || 0) || undefined,
    bitDepth: Number(raw.bitDepth || 0) || undefined,
    bitrateKbps: Number(raw.bitrateKbps || 0) || undefined,
    sourceLabel: typeof raw.sourceLabel === 'string' ? raw.sourceLabel : undefined,
  };
}

let cachedZones: AudioZoneInfo[] = [];
let airplaySyncMemberIds: string[] = [];
let lastDiscoveryAt = 0;

function annotateAirPlaySyncMetadata(zones: AudioZoneInfo[]): AudioZoneInfo[] {
  const syncAvail = isAirPlaySyncAvailable();
  const validOnlineIds = zones
    .filter((z) => z.online && (z.kind === 'devialet' || z.kind === 'sonos'))
    .map((z) => z.id);
  const syncState = getAirPlaySyncPlaybackState();
  // Never keep a ghost "AirPlay 2 PTP Pregătit" group when no live AirPlay 2 stream is running
  // or a speaker worker dropped (prevents falsely marking Phantom as connected!).
  airplaySyncMemberIds = resolveLiveAirPlaySyncMemberIds({
    configuredMemberIds: airplaySyncMemberIds,
    validOnlineIds,
    sessionActive: syncState.active,
    liveWorkerMemberIds: syncState.memberIds,
  });
  const syncElapsed = syncState.active ? getAirPlaySyncElapsedSec() : 0;
  const syncOffsets = readSyncOffsets();
  const hiddenSet = readHiddenZoneIds();

  for (const z of zones) {
    z.hidden = hiddenSet.has(z.id);
    z.supportsAirPlaySync = syncAvail && z.online && (z.kind === 'devialet' || z.kind === 'sonos');
    const inGroup =
      syncAvail &&
      syncState.active &&
      airplaySyncMemberIds.length >= 2 &&
      airplaySyncMemberIds.includes(z.id);
    z.airplaySyncGrouped = inGroup;
    z.airplaySyncMemberIds = inGroup ? [...airplaySyncMemberIds] : [];
    z.syncOffsetMs = syncOffsets[z.id] ?? 0;

    if (syncState.active && syncState.memberIds.includes(z.id)) {
      z.transportState = syncState.paused ? 'PAUSED' : 'PLAYING';
      if (syncState.track) z.currentTrack = syncState.track;
      if (syncState.signalPath) z.signalPath = syncState.signalPath;
      z.elapsedSec = syncElapsed;
      z.durationSec = syncState.track?.durationSec || 0;
    }
  }
  return zones;
}
let inFlightDiscovery: Promise<AudioZoneInfo[]> | null = null;
const DISCOVERY_CACHE_MS = 18_000;
const SESSION_TTL_MS = 6 * 60 * 60 * 1000;

function getLocalServerPort(): number {
  return Number(process.env.PORT || 8769) || 8769;
}

export function getLanIpv4Address(): string {
  const override = (process.env.FILMIO_LAN_IP || '').trim();
  if (isValidPrivateLanIpv4(override)) return override;

  const ifaces = os.networkInterfaces();
  const candidates: Array<{ ip: string; score: number }> = [];
  for (const [name, entries] of Object.entries(ifaces)) {
    if (!entries) continue;
    const lname = name.toLowerCase();
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (!isValidPrivateLanIpv4(entry.address)) continue;
      // Avoid Docker / virtual bridge subnets (172.17-31, docker0, br-, lxcbr, virbr)
      let score = 10;
      if (/^(docker|br-|veth|lxc|virbr|tun|wg|utun)/.test(lname)) score -= 8;
      if (/^(eth0|en0|bond0|wlan0)/.test(lname)) score += 10;
      if (entry.address.startsWith('192.168.')) score += 6;
      else if (entry.address.startsWith('10.')) score += 3;
      candidates.push({ ip: entry.address, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.ip || '127.0.0.1';
}

function readManualZones(): ManualZoneRecord[] {
  try {
    if (!fs.existsSync(MANUAL_ZONES_PATH)) return [];
    const raw = JSON.parse(fs.readFileSync(MANUAL_ZONES_PATH, 'utf8'));
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (item): item is ManualZoneRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        isValidPrivateLanIpv4(String(item.ip || '')) &&
        typeof item.name === 'string'
    );
  } catch {
    return [];
  }
}

function saveManualZones(records: ManualZoneRecord[]): void {
  try {
    const tmp = `${MANUAL_ZONES_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(records, null, 2), 'utf8');
    fs.renameSync(tmp, MANUAL_ZONES_PATH);
  } catch (err) {
    console.warn(
      '[AudioZones] Failed to persist manual zones:',
      err instanceof Error ? err.message : String(err)
    );
  }
}

function pruneStreamSessions(): void {
  const now = Date.now();
  for (const [id, sess] of streamSessions.entries()) {
    if (now - sess.createdAt > SESSION_TTL_MS) {
      streamSessions.delete(id);
    }
  }
  while (streamSessions.size > 48) {
    const oldest = streamSessions.keys().next().value;
    if (!oldest) break;
    streamSessions.delete(oldest);
  }
}

function isAllowedRemoteRadioUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('127.') ||
      host.startsWith('169.254.') ||
      host.endsWith('.local') ||
      isValidPrivateLanIpv4(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function httpRequestText(options: {
  ip: string;
  port: number;
  path: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}): Promise<{ status: number; body: string }> {
  if (!isValidPrivateLanIpv4(options.ip)) {
    throw new Error(`Blocked non-LAN speaker IP: ${options.ip}`);
  }
  const port = Number(options.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid speaker port: ${options.port}`);
  }

  return new Promise((resolve, reject) => {
    const payload = options.body ? Buffer.from(options.body, 'utf8') : undefined;
    const req = http.request(
      {
        host: options.ip,
        port,
        path: options.path,
        method: options.method || 'GET',
        timeout: options.timeoutMs || 2500,
        headers: {
          ...(payload ? { 'Content-Length': String(payload.length) } : {}),
          ...(options.headers || {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('timeout'));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function sendSoapAction(params: {
  ip: string;
  port: number;
  controlPath: string;
  serviceUrn: string;
  action: string;
  args: Record<string, string | number>;
  timeoutMs?: number;
}): Promise<string> {
  const envelope = buildSoapEnvelope(params.serviceUrn, params.action, params.args);
  const resp = await httpRequestText({
    ip: params.ip,
    port: params.port,
    path: params.controlPath,
    method: 'POST',
    timeoutMs: params.timeoutMs || 3500,
    headers: {
      'Content-Type': 'text/xml; charset="utf-8"',
      SOAPACTION: `"${params.serviceUrn}#${params.action}"`,
    },
    body: envelope,
  });
  if (resp.status >= 400) {
    const errCode = extractSoapTagValue(resp.body, 'errorCode');
    const fault = extractSoapTagValue(resp.body, 'faultstring');
    throw new Error(
      `UPnP ${params.action} failed (${resp.status}${errCode ? ` code=${errCode}` : ''}${fault ? ` ${fault}` : ''})`
    );
  }
  return resp.body;
}

async function fetchDeviceDescriptionMeta(
  ip: string,
  port: number,
  descPath: string
): Promise<{
  model: string;
  friendlyName: string;
  manufacturer: string;
  avTransportPath: string;
  renderingControlPath: string;
}> {
  const cacheKey = `${ip}:${port}${descPath}`;
  const cached = deviceModelCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 10 * 60 * 1000) {
    return cached;
  }

  const fallback = {
    model: 'UPnP Speaker',
    friendlyName: ip,
    manufacturer: '',
    avTransportPath: '/MediaRenderer/AVTransport/Control',
    renderingControlPath: '/MediaRenderer/RenderingControl/Control',
  };

  try {
    const res = await httpRequestText({ ip, port, path: descPath, timeoutMs: 2200 });
    if (res.status !== 200 || !res.body) return fallback;
    const xml = res.body;
    const model =
      extractSoapTagValue(xml, 'modelName') ||
      extractSoapTagValue(xml, 'roomName') ||
      'UPnP Speaker';
    const friendlyName =
      extractSoapTagValue(xml, 'roomName') ||
      extractSoapTagValue(xml, 'friendlyName') ||
      model;
    const manufacturer = extractSoapTagValue(xml, 'manufacturer');

    let avTransportPath = fallback.avTransportPath;
    let renderingControlPath = fallback.renderingControlPath;

    const serviceRe = /<service>([\s\S]*?)<\/service>/gi;
    let sm: RegExpExecArray | null;
    while ((sm = serviceRe.exec(xml)) !== null) {
      const block = sm[1] || '';
      const serviceType = extractSoapTagValue(block, 'serviceType');
      const controlURL = extractSoapTagValue(block, 'controlURL');
      if (!controlURL) continue;
      const normalizedPath = controlURL.startsWith('/') ? controlURL : `/${controlURL}`;
      if (serviceType.includes('AVTransport')) avTransportPath = normalizedPath;
      if (serviceType.includes('RenderingControl') && !serviceType.includes('Group')) {
        renderingControlPath = normalizedPath;
      }
    }

    const meta = {
      model,
      friendlyName,
      manufacturer,
      avTransportPath,
      renderingControlPath,
      fetchedAt: Date.now(),
    };
    deviceModelCache.set(cacheKey, meta);
    return meta;
  } catch {
    return fallback;
  }
}

interface SsdpHit {
  ip: string;
  port: number;
  location: string;
  locationPath: string;
  st: string;
  server: string;
}

function scanSsdpDevices(windowMs = 2000): Promise<SsdpHit[]> {
  return new Promise((resolve) => {
    const found = new Map<string, SsdpHit>();
    let socket: dgram.Socket | null = null;
    let done = false;

    const finish = () => {
      if (done) return;
      done = true;
      try {
        socket?.close();
      } catch {
        // ignore
      }
      resolve(Array.from(found.values()));
    };

    try {
      socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      socket.on('error', () => finish());
      socket.on('message', (msg, rinfo) => {
        if (!isValidPrivateLanIpv4(rinfo.address)) return;
        const txt = msg.toString('utf8');
        const loc = ((txt.match(/^LOCATION:\s*(.+)$/im) || [])[1] || '').trim();
        const st = ((txt.match(/^ST:\s*(.+)$/im) || [])[1] || '').trim();
        const server = ((txt.match(/^SERVER:\s*(.+)$/im) || [])[1] || '').trim();
        if (!loc.startsWith('http://')) return;
        try {
          const u = new URL(loc);
          if (!isValidPrivateLanIpv4(u.hostname)) return;
          const port = Number(u.port || 80) || 80;
          const key = `${u.hostname}:${port}${u.pathname}`;
          if (!found.has(key)) {
            found.set(key, {
              ip: u.hostname,
              port,
              location: loc,
              locationPath: `${u.pathname}${u.search}`,
              st,
              server,
            });
          }
        } catch {
          // ignore malformed LOCATION
        }
      });

      socket.bind(0, () => {
        try {
          socket?.setBroadcast(true);
        } catch {
          // ignore
        }
        const targets = [
          'urn:schemas-upnp-org:device:ZonePlayer:1',
          'urn:schemas-upnp-org:device:MediaRenderer:1',
        ];
        for (const st of targets) {
          const packet = Buffer.from(
            `M-SEARCH * HTTP/1.1\r\n` +
              `HOST: 239.255.255.250:1900\r\n` +
              `MAN: "ssdp:discover"\r\n` +
              `MX: 2\r\n` +
              `ST: ${st}\r\n\r\n`
          );
          try {
            socket?.send(packet, 0, packet.length, 1900, '239.255.255.250');
          } catch {
            // ignore send errors
          }
        }
        setTimeout(finish, windowMs).unref();
      });
    } catch {
      finish();
    }
  });
}

function readLanArpEntries(): Array<{ ip: string; mac: string }> {
  try {
    if (!fs.existsSync('/proc/net/arp')) return [];
    const lines = fs.readFileSync('/proc/net/arp', 'utf8').split('\n').slice(1);
    const seen = new Set<string>();
    const out: Array<{ ip: string; mac: string }> = [];
    for (const line of lines) {
      const cols = line.trim().split(/\s+/);
      const ip = cols[0] || '';
      const mac = (cols[3] || '').toLowerCase();
      if (!isValidPrivateLanIpv4(ip) || seen.has(ip)) continue;
      if (mac === '00:00:00:00:00:00') continue;
      seen.add(ip);
      out.push({ ip, mac });
    }
    return out;
  } catch {
    return [];
  }
}

interface DevialetSystemProbe {
  ip: string;
  systemId: string;
  systemName: string;
  model: string;
  volume: number;
  muted: boolean;
  nightMode: boolean;
  playingState: AudioZoneInfo['transportState'];
  activeSourceType?: string;
}

async function probeDevialetDos2(
  ip: string,
  quickTimeoutMs = 950
): Promise<DevialetSystemProbe | null> {
  if (!isValidPrivateLanIpv4(ip)) return null;
  try {
    const sysRes = await httpRequestText({
      ip,
      port: 80,
      path: '/ipcontrol/v1/systems/current',
      timeoutMs: quickTimeoutMs,
    });
    if (sysRes.status !== 200 || !sysRes.body.trim().startsWith('{')) return null;
    const sys = JSON.parse(sysRes.body) as Record<string, unknown>;
    const systemName = String(sys.systemName || sys.name || 'Devialet Phantom').trim();
    const systemId = String(sys.systemId || sys.groupId || ip.replace(/\./g, '_')).trim();

    let model = 'Devialet Phantom';
    try {
      const devRes = await httpRequestText({
        ip,
        port: 80,
        path: '/ipcontrol/v1/devices/current',
        timeoutMs: 900,
      });
      if (devRes.status === 200 && devRes.body.trim().startsWith('{')) {
        const dev = JSON.parse(devRes.body) as Record<string, unknown>;
        const rawModel = String(dev.model || dev.deviceName || '').trim();
        if (rawModel) model = rawModel;
      }
    } catch {
      // keep default
    }

    let volume = 35;
    let muted = false;
    let nightMode = false;
    let playingState: AudioZoneInfo['transportState'] = 'STOPPED';
    let activeSourceType = '';

    await Promise.all([
      httpRequestText({
        ip,
        port: 80,
        path: '/ipcontrol/v1/systems/current/sources/current/soundControl/volume',
        timeoutMs: 900,
      })
        .then((r) => {
          if (r.status === 200) {
            const d = JSON.parse(r.body) as { volume?: number };
            if (typeof d.volume === 'number') volume = Math.round(d.volume);
          }
        })
        .catch(() => {}),
      httpRequestText({
        ip,
        port: 80,
        path: '/ipcontrol/v1/groups/current/sources/current',
        timeoutMs: 900,
      })
        .then((r) => {
          if (r.status === 200) {
            const d = JSON.parse(r.body) as {
              muteState?: string;
              playingState?: string;
              source?: { type?: string };
            };
            muted = String(d.muteState || '').toLowerCase() === 'muted';
            const ps = String(d.playingState || '').toLowerCase();
            if (ps === 'playing') playingState = 'PLAYING';
            else if (ps === 'paused') playingState = 'PAUSED';
            activeSourceType = String(d.source?.type || '').trim().toLowerCase();
          }
        })
        .catch(() => {}),
      httpRequestText({
        ip,
        port: 80,
        path: '/ipcontrol/v1/systems/current/settings/audio/nightMode',
        timeoutMs: 900,
      })
        .then((r) => {
          if (r.status === 200) {
            const d = JSON.parse(r.body) as { nightMode?: string };
            nightMode = String(d.nightMode || '').toLowerCase() === 'on';
          }
        })
        .catch(() => {}),
    ]);

    return {
      ip,
      systemId,
      systemName,
      model,
      volume,
      muted,
      nightMode,
      playingState,
      activeSourceType: activeSourceType || undefined,
    };
  } catch {
    return null;
  }
}

async function hydrateZoneLiveState(zone: AudioZoneInfo): Promise<AudioZoneInfo> {
  if (!zone.online) return zone;

  if (zone.kind === 'devialet') {
    let upnpTransportState: AudioZoneInfo['transportState'] | null = null;
    let gotPositionInfo = false;
    let relTimeSec = 0;
    let trackDurSec = 0;
    let liveTrackUri = '';

    await Promise.all([
      probeDevialetDos2(zone.ip).then((probed) => {
        if (probed) {
          zone.volume = probed.volume;
          zone.muted = probed.muted;
          zone.nightMode = probed.nightMode;
          zone.transportState = probed.playingState;
          if (probed.activeSourceType) {
            zone.devialetSourceType = probed.activeSourceType;
          }
        }
      }),
      zone.avTransportPath
        ? sendSoapAction({
            ip: zone.ip,
            port: zone.port,
            controlPath: zone.avTransportPath,
            serviceUrn: AV_TRANSPORT_URN,
            action: 'GetPositionInfo',
            args: { InstanceID: 0 },
            timeoutMs: 1800,
          })
            .then((xml) => {
              gotPositionInfo = true;
              relTimeSec = parseHhMmSs(extractSoapTagValue(xml, 'RelTime'));
              trackDurSec = parseHhMmSs(extractSoapTagValue(xml, 'TrackDuration'));
              liveTrackUri = extractSoapTagValue(xml, 'TrackURI');
            })
            .catch(() => {})
        : Promise.resolve(),
      zone.avTransportPath
        ? sendSoapAction({
            ip: zone.ip,
            port: zone.port,
            controlPath: zone.avTransportPath,
            serviceUrn: AV_TRANSPORT_URN,
            action: 'GetTransportInfo',
            args: { InstanceID: 0 },
            timeoutMs: 1800,
          })
            .then((xml) => {
              const raw = extractSoapTagValue(xml, 'CurrentTransportState').toUpperCase();
              if (raw === 'PLAYING') upnpTransportState = 'PLAYING';
              else if (raw === 'PAUSED_PLAYBACK' || raw === 'PAUSED') upnpTransportState = 'PAUSED';
              else if (raw === 'TRANSITIONING') upnpTransportState = 'TRANSITIONING';
              else if (raw === 'STOPPED') upnpTransportState = 'STOPPED';
            })
            .catch(() => {})
        : Promise.resolve(),
    ]);

    if (upnpTransportState) {
      zone.transportState = upnpTransportState;
    }
    if (gotPositionInfo) {
      zone.elapsedSec = relTimeSec;
      if (trackDurSec > 0) {
        zone.durationSec = trackDurSec;
      }
    }

    const active = activeTrackByCoordinatorId.get(zone.coordinatorId);
    if (active && !active.managedByAirPlaySync) {
      const nowMs = Date.now();
      const devialetExternalSource =
        Boolean(zone.devialetSourceType) &&
        zone.devialetSourceType !== 'upnp' &&
        nowMs - active.startedAt >= 6000;
      const uriTakeover =
        nowMs - active.startedAt >= 6000 &&
        isExternalTrackUriTakeover(liveTrackUri, active.expectedStreamPath);

      if (devialetExternalSource || uriTakeover) {
        active.externalSourceTakeover = true;
        active.pausedByUser = true;
        activeTrackByCoordinatorId.delete(zone.coordinatorId);
        zone.currentTrack = undefined;
        zone.signalPath = undefined;
        stopAutoAdvanceTimerIfIdle();
      } else {
        zone.currentTrack = active.track;
        zone.signalPath = active.signalPath;
        if (zone.durationSec > 0) {
          active.track.durationSec = zone.durationSec;
        } else if (active.track.durationSec > 0) {
          zone.durationSec = active.track.durationSec;
        }
        if (zone.transportState === 'PLAYING') {
          active.sawPlaying = true;
          active.lastNonStoppedState = 'PLAYING';
          active.lastPlayingAtMs = nowMs;
          active.consecutiveErrors = 0;
          if (zone.elapsedSec > 0) active.lastElapsedSec = zone.elapsedSec;
          if (zone.durationSec > 0) active.lastDurationSec = zone.durationSec;
        } else if (zone.transportState === 'PAUSED') {
          active.lastNonStoppedState = 'PAUSED';
          if (!active.pausedByUser) {
            active.pausedByUser = true;
            stopAutoAdvanceTimerIfIdle();
          }
        }
      }
    }
    return zone;
  }

  let sonosDidlTrack: AudioZoneTrackSnapshot | null = null;
  let sonosLiveTrackUri = '';

  // Sonos & UPnP MediaRenderer live state
  await Promise.all([
    sendSoapAction({
      ip: zone.ip,
      port: zone.port,
      controlPath: zone.renderingControlPath,
      serviceUrn: RENDERING_CONTROL_URN,
      action: 'GetVolume',
      args: { InstanceID: 0, Channel: 'Master' },
      timeoutMs: 1800,
    })
      .then((xml) => {
        const val = Number(extractSoapTagValue(xml, 'CurrentVolume'));
        if (Number.isFinite(val)) zone.volume = Math.max(0, Math.min(100, Math.round(val)));
      })
      .catch(() => {}),
    sendSoapAction({
      ip: zone.ip,
      port: zone.port,
      controlPath: zone.renderingControlPath,
      serviceUrn: RENDERING_CONTROL_URN,
      action: 'GetMute',
      args: { InstanceID: 0, Channel: 'Master' },
      timeoutMs: 1800,
    })
      .then((xml) => {
        zone.muted = extractSoapTagValue(xml, 'CurrentMute') === '1';
      })
      .catch(() => {}),
    zone.isCoordinator
      ? sendSoapAction({
          ip: zone.ip,
          port: zone.port,
          controlPath: zone.avTransportPath,
          serviceUrn: AV_TRANSPORT_URN,
          action: 'GetTransportInfo',
          args: { InstanceID: 0 },
          timeoutMs: 1800,
        })
          .then((xml) => {
            const raw = extractSoapTagValue(xml, 'CurrentTransportState').toUpperCase();
            if (raw === 'PLAYING') zone.transportState = 'PLAYING';
            else if (raw === 'PAUSED_PLAYBACK' || raw === 'PAUSED') zone.transportState = 'PAUSED';
            else if (raw === 'TRANSITIONING') zone.transportState = 'TRANSITIONING';
            else if (raw === 'STOPPED') zone.transportState = 'STOPPED';
          })
          .catch(() => {})
      : Promise.resolve(),
    zone.isCoordinator
      ? sendSoapAction({
          ip: zone.ip,
          port: zone.port,
          controlPath: zone.avTransportPath,
          serviceUrn: AV_TRANSPORT_URN,
          action: 'GetPositionInfo',
          args: { InstanceID: 0 },
          timeoutMs: 1800,
        })
          .then((xml) => {
            const rel = parseHhMmSs(extractSoapTagValue(xml, 'RelTime'));
            const dur = parseHhMmSs(extractSoapTagValue(xml, 'TrackDuration'));
            sonosLiveTrackUri = extractSoapTagValue(xml, 'TrackURI');
            zone.elapsedSec = rel;
            if (dur > 0) zone.durationSec = dur;
            const trackMetaXml = extractSoapTagValue(xml, 'TrackMetaData');
            if (trackMetaXml && trackMetaXml !== 'NOT_IMPLEMENTED') {
              const title = extractSoapTagValue(trackMetaXml, 'dc:title');
              const artist = extractSoapTagValue(trackMetaXml, 'dc:creator');
              const album = extractSoapTagValue(trackMetaXml, 'upnp:album');
              let cover = extractSoapTagValue(trackMetaXml, 'upnp:albumArtURI');
              if (cover && cover.startsWith('/')) {
                cover = `http://${zone.ip}:${zone.port}${cover}`;
              }
              if (title && !/^x-sonos/i.test(title)) {
                sonosDidlTrack = {
                  id: `sonos_${zone.id}_${title.slice(0, 32)}`,
                  title,
                  artist: artist || 'Sonos',
                  album: album || '',
                  cover: cover || undefined,
                  durationSec: dur > 0 ? dur : 0,
                  sourceLabel: 'Sonos Live',
                };
              }
            }
          })
          .catch(() => {})
      : Promise.resolve(),
  ]);

  const active = activeTrackByCoordinatorId.get(zone.coordinatorId);
  const nowMs = Date.now();
  const sonosExternalTakeover = Boolean(
    active &&
      !active.managedByAirPlaySync &&
      nowMs - active.startedAt >= 6000 &&
      isExternalTrackUriTakeover(sonosLiveTrackUri, active.expectedStreamPath)
  );

  if (active && sonosExternalTakeover) {
    active.externalSourceTakeover = true;
    active.pausedByUser = true;
    activeTrackByCoordinatorId.delete(zone.coordinatorId);
    stopAutoAdvanceTimerIfIdle();
    zone.currentTrack =
      sonosDidlTrack && (zone.transportState === 'PLAYING' || zone.transportState === 'PAUSED')
        ? sonosDidlTrack
        : undefined;
    zone.signalPath = undefined;
  } else if (active && !active.managedByAirPlaySync) {
    zone.currentTrack = active.track;
    zone.signalPath = active.signalPath;
    if (zone.durationSec === 0 && active.track.durationSec > 0) {
      zone.durationSec = active.track.durationSec;
    }
    if (zone.transportState === 'PLAYING') {
      active.sawPlaying = true;
      active.lastNonStoppedState = 'PLAYING';
      active.lastPlayingAtMs = nowMs;
      active.consecutiveErrors = 0;
      if (zone.elapsedSec > 0) active.lastElapsedSec = zone.elapsedSec;
      if (zone.durationSec > 0) active.lastDurationSec = zone.durationSec;
    } else if (zone.transportState === 'PAUSED') {
      // External pause (Sonos app / physical button) MUST disarm auto-advance immediately
      // so a later Sonos pause buffer timeout (PAUSED -> STOPPED) never blasts the next song!
      active.lastNonStoppedState = 'PAUSED';
      if (!active.pausedByUser) {
        active.pausedByUser = true;
        stopAutoAdvanceTimerIfIdle();
      }
    }
  } else if (sonosDidlTrack && (zone.transportState === 'PLAYING' || zone.transportState === 'PAUSED')) {
    zone.currentTrack = sonosDidlTrack;
  }

  return zone;
}

function summarizeSatellites(models: string[]): string {
  if (models.length === 0) return '';
  const counts = new Map<string, number>();
  for (const raw of models) {
    const clean = raw.replace(/^Sonos\s+/i, '').trim() || raw;
    counts.set(clean, (counts.get(clean) || 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([name, count]) => (count > 1 ? `${count}× ${name}` : name))
    .join(' + ');
}

async function scanLanSubnetForDevialet(
  lanIp: string,
  skipIps: Set<string>
): Promise<DevialetSystemProbe[]> {
  if (!isValidPrivateLanIpv4(lanIp)) return [];
  const parts = lanIp.split('.');
  if (parts.length !== 4) return [];
  const prefix = `${parts[0]}.${parts[1]}.${parts[2]}.`;
  const targets: string[] = [];
  for (let host = 2; host <= 254; host++) {
    const candidate = `${prefix}${host}`;
    if (candidate === lanIp || skipIps.has(candidate)) continue;
    targets.push(candidate);
  }
  const found: DevialetSystemProbe[] = [];
  const BATCH_SIZE = 48;
  for (let i = 0; i < targets.length; i += BATCH_SIZE) {
    const slice = targets.slice(i, i + BATCH_SIZE);
    const batch = await Promise.all(slice.map((ip) => probeDevialetDos2(ip, 550)));
    for (const dev of batch) {
      if (dev) found.push(dev);
    }
  }
  return found;
}

export async function discoverAudioZones(forceRefresh = false): Promise<AudioZoneInfo[]> {
  if (!forceRefresh && cachedZones.length > 0 && Date.now() - lastDiscoveryAt < DISCOVERY_CACHE_MS) {
    // Refresh live state on cached zones without repeating 2s SSDP scan
    await Promise.all(cachedZones.map((z) => hydrateZoneLiveState(z)));
    return cachedZones;
  }

  if (inFlightDiscovery) return inFlightDiscovery;

  inFlightDiscovery = (async () => {
    const ssdpHits = await scanSsdpDevices(1900);
    const arpEntries = readLanArpEntries();
    const manualRecords = readManualZones();

    const zones: AudioZoneInfo[] = [];
    const seenIps = new Set<string>();

    // 1. SONOS DISCOVERY: find any Sonos speaker IP and query ZoneGroupTopology once
    const sonosSeedIps = new Set<string>();
    for (const hit of ssdpHits) {
      if (
        hit.port === 1400 ||
        hit.st.includes('ZonePlayer') ||
        /sonos/i.test(hit.server)
      ) {
        sonosSeedIps.add(hit.ip);
      }
    }
    for (const z of cachedZones) {
      if (z.kind === 'sonos') sonosSeedIps.add(z.ip);
    }
    for (const rec of manualRecords) {
      if (rec.kind === 'sonos') sonosSeedIps.add(rec.ip);
    }
    if (sonosSeedIps.size === 0) {
      for (const arp of arpEntries) {
        if (SONOS_MAC_PREFIXES.has(arp.mac.slice(0, 8))) {
          sonosSeedIps.add(arp.ip);
        }
      }
    }

    let sonosGroups: SonosTopologyGroup[] = [];
    for (const seedIp of sonosSeedIps) {
      try {
        const xml = await sendSoapAction({
          ip: seedIp,
          port: 1400,
          controlPath: '/ZoneGroupTopology/Control',
          serviceUrn: ZONE_TOPOLOGY_URN,
          action: 'GetZoneGroupState',
          args: {},
          timeoutMs: 2200,
        });
        const parsed = parseSonosZoneGroupStateXml(xml);
        if (parsed.length > 0) {
          sonosGroups = parsed;
          break;
        }
      } catch {
        // try next Sonos seed IP
      }
    }

    if (sonosGroups.length > 0) {
      const memberMetaPairs = await Promise.all(
        sonosGroups.flatMap((g) =>
          g.members.map(async (m) => ({
            uuid: m.uuid,
            meta: await fetchDeviceDescriptionMeta(m.ip, m.port, '/xml/device_description.xml'),
          }))
        )
      );
      const modelByUuid = new Map(memberMetaPairs.map((p) => [p.uuid, p.meta]));

      for (const group of sonosGroups) {
        const visibleMembers = group.members.filter((m) => !m.isSatellite);
        const satelliteMembers = group.members.filter((m) => m.isSatellite);
        const coordinatorMember =
          visibleMembers.find((m) => m.uuid === group.coordinatorUuid) || visibleMembers[0];
        if (!coordinatorMember) continue;

        const visibleZoneIds = visibleMembers.map((m) => `sonos:${m.uuid}`);
        const coordinatorId = `sonos:${coordinatorMember.uuid}`;

        for (const member of visibleMembers) {
          seenIps.add(member.ip);
          const meta = modelByUuid.get(member.uuid);
          const modelName = meta?.model || 'Sonos';
          const isCoord = member.uuid === coordinatorMember.uuid;

          // Match bonded satellites belonging to this room (e.g. Sub + 2× Five bonded to Arc)
          const roomSats = isCoord
            ? satelliteMembers
                .filter(
                  (s) =>
                    !member.channelMap ||
                    member.channelMap.includes(s.uuid) ||
                    s.zoneName === member.zoneName
                )
                .map((s) => modelByUuid.get(s.uuid)?.model || s.zoneName)
            : [];

          const satSummary = summarizeSatellites(roomSats);
          const subtitle = satSummary ? `${modelName} + ${satSummary}` : modelName;

          zones.push({
            id: `sonos:${member.uuid}`,
            uuid: member.uuid,
            kind: 'sonos',
            name: member.zoneName,
            model: modelName,
            subtitle,
            ip: member.ip,
            port: member.port,
            online: true,
            groupId: group.groupId,
            coordinatorId,
            isCoordinator: isCoord,
            groupMemberIds: visibleZoneIds,
            satellites: roomSats,
            volume: 30,
            muted: false,
            transportState: 'STOPPED',
            elapsedSec: 0,
            durationSec: 0,
            maxSampleRateHz: member.swGen >= 2 ? 48000 : 44100,
            maxBitDepth: member.swGen >= 2 ? 24 : 16,
            supportsGrouping: true,
            avTransportPath: '/MediaRenderer/AVTransport/Control',
            renderingControlPath: '/MediaRenderer/RenderingControl/Control',
          });
        }
      }
    }

    // 2. DEVIALET PHANTOM (DOS2 + UPnP 24-bit/192kHz) AUTO-DISCOVERY
    const devialetCandidateIps = new Set<string>();
    const upnpRendererByIp = new Map<string, SsdpHit>();
    for (const hit of ssdpHits) {
      if (hit.st.includes('MediaRenderer') && hit.port !== 1400) {
        upnpRendererByIp.set(hit.ip, hit);
        if (/devialet|phantom/i.test(hit.server) || !seenIps.has(hit.ip)) {
          devialetCandidateIps.add(hit.ip);
        }
      }
    }
    for (const rec of manualRecords) {
      if (rec.kind === 'devialet') devialetCandidateIps.add(rec.ip);
    }
    // Also probe non-Sonos LAN ARP devices (fast 950ms parallel probe on port 80 /ipcontrol/v1)
    for (const arp of arpEntries) {
      if (!seenIps.has(arp.ip) && !SONOS_MAC_PREFIXES.has(arp.mac.slice(0, 8))) {
        devialetCandidateIps.add(arp.ip);
      }
    }

    const devialetProbes = await Promise.all(
      Array.from(devialetCandidateIps)
        .slice(0, 32)
        .map((ip) => probeDevialetDos2(ip))
    );

    const probedByIp = new Map<string, DevialetSystemProbe>();
    for (const dev of devialetProbes) {
      if (dev) probedByIp.set(dev.ip, dev);
    }

    // On explicit user Scan (forceRefresh=true), sweep the entire local /24 subnet (~2.8s)
    // so newly powered-on Devialet speakers not yet in ARP or behind multicast-filtering Wi-Fi are found automatically!
    if (forceRefresh) {
      const alreadyChecked = new Set<string>([...seenIps, ...devialetCandidateIps]);
      const subnetHits = await scanLanSubnetForDevialet(getLanIpv4Address(), alreadyChecked);
      for (const dev of subnetHits) {
        if (!probedByIp.has(dev.ip)) {
          probedByIp.set(dev.ip, dev);
        }
      }
    }

    for (const dev of probedByIp.values()) {
      seenIps.add(dev.ip);
      const ssdpMatch = upnpRendererByIp.get(dev.ip);
      const upnpMeta = ssdpMatch
        ? await fetchDeviceDescriptionMeta(ssdpMatch.ip, ssdpMatch.port, ssdpMatch.locationPath)
        : null;
      const zoneId = `devialet:${dev.systemId}`;
      zones.push({
        id: zoneId,
        uuid: dev.systemId,
        kind: 'devialet',
        name: dev.systemName,
        model: dev.model,
        subtitle: `${dev.model} · Hi-Res 24-bit / 192 kHz`,
        ip: dev.ip,
        port: ssdpMatch?.port || 80,
        online: true,
        groupId: zoneId,
        coordinatorId: zoneId,
        isCoordinator: true,
        groupMemberIds: [zoneId],
        satellites: [],
        volume: dev.volume,
        muted: dev.muted,
        transportState: dev.playingState,
        elapsedSec: 0,
        durationSec: 0,
        maxSampleRateHz: 192000,
        maxBitDepth: 24,
        supportsGrouping: false,
        supportsNightMode: true,
        nightMode: dev.nightMode,
        devialetSourceType: dev.activeSourceType,
        avTransportPath: upnpMeta?.avTransportPath || '/AVTransport/control',
        renderingControlPath: upnpMeta?.renderingControlPath || '/RenderingControl/control',
      });
    }

    // 3. Keep any manually saved offline Devialet/Sonos/UPnP zones visible as Standby so user sees them clearly
    for (const rec of manualRecords) {
      if (seenIps.has(rec.ip)) continue;
      const zoneId = `${rec.kind}:manual_${rec.ip.replace(/\./g, '_')}`;
      zones.push({
        id: zoneId,
        uuid: zoneId,
        kind: rec.kind,
        name: rec.name,
        model: rec.kind === 'devialet' ? 'Devialet Phantom 108 dB' : rec.kind.toUpperCase(),
        subtitle:
          rec.kind === 'devialet'
            ? 'Standby / Neconectat · 24-bit / 192 kHz'
            : 'Standby / Neconectat',
        ip: rec.ip,
        port: rec.port || (rec.kind === 'sonos' ? 1400 : 80),
        online: false,
        isManual: true,
        groupId: zoneId,
        coordinatorId: zoneId,
        isCoordinator: true,
        groupMemberIds: [zoneId],
        satellites: [],
        volume: 0,
        muted: false,
        transportState: 'STOPPED',
        elapsedSec: 0,
        durationSec: 0,
        maxSampleRateHz: rec.kind === 'devialet' ? 192000 : 48000,
        maxBitDepth: 24,
        supportsGrouping: rec.kind === 'sonos',
        supportsNightMode: rec.kind === 'devialet',
        avTransportPath: '/MediaRenderer/AVTransport/Control',
        renderingControlPath: '/MediaRenderer/RenderingControl/Control',
      });
    }

    // Hydrate live volume/state on all online zones in parallel
    await Promise.all(zones.map((z) => hydrateZoneLiveState(z)));

    // Propagate coordinator's live playback state to grouped non-coordinator Sonos members
    // so joined speakers (e.g. Roam 2 grouped with Living Room TV eARC) also report PLAYING.
    const byId = new Map<string, AudioZoneInfo>();
    for (const z of zones) byId.set(z.id, z);
    for (const z of zones) {
      if (z.kind === 'sonos' && z.online && !z.isCoordinator && z.coordinatorId !== z.id) {
        const coord = byId.get(z.coordinatorId);
        if (coord && coord.online) {
          z.transportState = coord.transportState;
          z.elapsedSec = coord.elapsedSec;
          z.durationSec = coord.durationSec;
          if (!z.currentTrack && coord.currentTrack) {
            z.currentTrack = coord.currentTrack;
          }
        }
      }
    }

    // Sort: Devialet Hi-Res first, then Sonos coordinators by name, then grouped members, then offline
    zones.sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      if (a.kind !== b.kind) {
        const order: Record<AudioZoneKind, number> = { devialet: 0, sonos: 1, upnp: 2 };
        return order[a.kind] - order[b.kind];
      }
      return a.name.localeCompare(b.name);
    });

    annotateAirPlaySyncMetadata(zones);
    cachedZones = zones;
    lastDiscoveryAt = Date.now();
    return zones;
  })();

  try {
    return await inFlightDiscovery;
  } finally {
    inFlightDiscovery = null;
  }
}

async function resolveZoneOrCoordinator(
  zoneId: string,
  requireCoordinator = false
): Promise<AudioZoneInfo> {
  let zones = cachedZones;
  if (zones.length === 0) {
    zones = await discoverAudioZones(false);
  }
  const zone = zones.find((z) => z.id === zoneId);
  if (!zone) {
    throw new Error(`Zona audio nu a fost găsită: ${zoneId}`);
  }
  if (!zone.online) {
    throw new Error(`Zona „${zone.name}” nu răspunde în rețea (standby sau nealimentată).`);
  }
  if (requireCoordinator && !zone.isCoordinator) {
    const coord = zones.find((z) => z.id === zone.coordinatorId && z.online);
    if (coord) return coord;
  }
  return zone;
}

function buildYoutubeQueryPathForTrack(track: AudioZoneTrackSnapshot): string {
  if (track.fullAudioUrl && track.fullAudioUrl.startsWith('/api/youtube/audio')) {
    return track.fullAudioUrl;
  }
  const qs = new URLSearchParams();
  if (track.videoId && /^[a-zA-Z0-9_-]{11}$/.test(track.videoId.trim())) {
    qs.set('id', track.videoId.trim());
  }
  const qText = `${track.artist || ''} ${track.title || ''}`.trim();
  if (qText) qs.set('q', qText);
  if (track.durationSec && track.durationSec > 0) {
    qs.set('dur', String(Math.round(track.durationSec)));
  }
  return `/api/youtube/audio?${qs.toString()}`;
}

async function playTrackOnHardwareZone(params: {
  zoneId: string;
  track: AudioZoneTrackSnapshot;
  startSec?: number;
}): Promise<{
  zone: AudioZoneInfo;
  sessionId: string;
  signalPath: SignalPathSummary;
  durationSec: number;
}> {
  const targetCoord = await resolveZoneOrCoordinator(params.zoneId, true);
  const lanIp = getLanIpv4Address();
  const localPort = getLocalServerPort();
  const sessionId = `az_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  let ext: ActiveAudioStreamSession['ext'] = 'm4a';
  let mimeType = 'audio/mp4';
  let mode: ActiveAudioStreamSession['mode'] = 'youtube-local';
  let youtubeQueryPath: string | undefined;
  let remoteUrl: string | undefined;
  let localFilePath: string | undefined;

  let actualDurationSec = Math.max(0, Math.round(params.track.durationSec || 0));
  let detectedCodec = params.track.codec || (params.track.isRadio ? 'MP3/AAC' : 'AAC-LC');
  let detectedSampleRateHz = params.track.sampleRateHz || 44100;
  let detectedBitDepth = params.track.bitDepth || 16;
  let detectedBitrateKbps = params.track.bitrateKbps || (params.track.isRadio ? 128 : 256);
  let sourceLabel = params.track.sourceLabel || (params.track.isRadio ? 'Radio Live' : 'Filmio M4A Core');

  let lanDirectOverrideUrl: string | null = null;
  const libMatch =
    typeof params.track.streamUrl === 'string'
      ? /^\/api\/music-library\/stream\/(trk_[a-f0-9]+)\.[a-z0-9]+$/i.exec(
          params.track.streamUrl.split('?')[0]
        )
      : null;
  const torrentStreamMatch =
    typeof params.track.streamUrl === 'string'
      ? /^\/api\/music-library\/torrents\/stream\/(-?\d+)\/(\d+)\.([a-z0-9]+)$/i.exec(
          params.track.streamUrl.split('?')[0]
        )
      : null;

  if (libMatch) {
    const foundLib = await getLocalLibraryTrackById(libMatch[1]);
    if (!foundLib) {
      throw new Error('Fișierul FLAC/audio din biblioteca QNAP nu a fost găsit.');
    }
    const lt = foundLib.track;
    localFilePath = foundLib.fullPath;
    mode = 'local-file';
    actualDurationSec = lt.durationSec || actualDurationSec;
    detectedCodec = lt.codec || 'FLAC';
    detectedSampleRateHz = lt.sampleRateHz || 44100;
    detectedBitDepth = lt.bitDepth || 16;
    detectedBitrateKbps = lt.bitrateKbps || 1000;
    sourceLabel = 'QNAP FLAC Library';

    const resampleForZone = needsHardwareZoneFlacResample({
      codec: detectedCodec,
      sampleRateHz: detectedSampleRateHz,
      bitDepth: detectedBitDepth,
      maxSampleRateHz: targetCoord.maxSampleRateHz,
      maxBitDepth: targetCoord.maxBitDepth,
    });
    const cleanExt = lt.ext.replace(/^\./, '').toLowerCase();
    if (resampleForZone) {
      ext = 'flac';
      mimeType = 'audio/flac';
      lanDirectOverrideUrl = `http://${lanIp}:${localPort}/api/music-library/stream/${lt.id}.flac?targetRate=${targetCoord.maxSampleRateHz}&targetBits=${targetCoord.maxBitDepth}`;
    } else {
      ext = cleanExt === 'flac' ? 'flac' : cleanExt === 'wav' ? 'wav' : cleanExt === 'mp3' ? 'mp3' : 'm4a';
      mimeType =
        ext === 'flac'
          ? 'audio/flac'
          : ext === 'wav'
            ? 'audio/wav'
            : ext === 'mp3'
              ? 'audio/mpeg'
              : 'audio/mp4';
      lanDirectOverrideUrl = `http://${lanIp}:${localPort}/api/music-library/stream/${lt.id}.${ext}`;
    }
  } else if (torrentStreamMatch) {
    const [, tId, fIdx, rawExt] = torrentStreamMatch;
    const cleanExt = rawExt.toLowerCase();
    mode = 'local-file';
    detectedCodec = params.track.codec || (cleanExt === 'flac' ? 'FLAC' : cleanExt.toUpperCase());
    detectedSampleRateHz = params.track.sampleRateHz || 44100;
    detectedBitDepth = params.track.bitDepth || 16;
    detectedBitrateKbps = params.track.bitrateKbps || (detectedBitDepth >= 24 ? 2400 : 1000);
    sourceLabel = Number(tId) < 0 ? 'Hi-Res FLAC Stream' : 'FileList FLAC Stream';

    const resampleForZone = needsHardwareZoneFlacResample({
      codec: detectedCodec,
      sampleRateHz: detectedSampleRateHz,
      bitDepth: detectedBitDepth,
      maxSampleRateHz: targetCoord.maxSampleRateHz,
      maxBitDepth: targetCoord.maxBitDepth,
    });
    if (resampleForZone) {
      ext = 'flac';
      mimeType = 'audio/flac';
      lanDirectOverrideUrl = `http://${lanIp}:${localPort}/api/music-library/torrents/stream/${tId}/${fIdx}.flac?targetRate=${targetCoord.maxSampleRateHz}&targetBits=${targetCoord.maxBitDepth}`;
    } else {
      ext = cleanExt === 'flac' ? 'flac' : cleanExt === 'wav' ? 'wav' : cleanExt === 'mp3' ? 'mp3' : 'm4a';
      mimeType =
        ext === 'flac'
          ? 'audio/flac'
          : ext === 'wav'
            ? 'audio/wav'
            : ext === 'mp3'
              ? 'audio/mpeg'
              : 'audio/mp4';
      lanDirectOverrideUrl = `http://${lanIp}:${localPort}/api/music-library/torrents/stream/${tId}/${fIdx}.${ext}`;
    }
  } else if (params.track.isRadio && params.track.streamUrl) {
    if (!isAllowedRemoteRadioUrl(params.track.streamUrl)) {
      throw new Error('Adresa stream-ului radio nu este permisă.');
    }
    ext = 'mp3';
    mimeType = 'audio/mpeg';
    mode = 'radio-proxy';
    remoteUrl = params.track.streamUrl;
    detectedCodec = 'MP3/AAC';
    sourceLabel = 'Radio Live';
  } else if (params.track.streamUrl && params.track.streamUrl.startsWith('local://')) {
    const rel = params.track.streamUrl.slice('local://'.length).replace(/^\/+/, '');
    const resolved = path.resolve(LOCAL_MUSIC_ROOT, rel);
    if (!resolved.startsWith(path.resolve(LOCAL_MUSIC_ROOT)) || !fs.existsSync(resolved)) {
      throw new Error('Fișierul audio local nu a fost găsit.');
    }
    localFilePath = resolved;
    mode = 'local-file';
    const fileExt = path.extname(resolved).toLowerCase();
    if (fileExt === '.flac') {
      ext = 'flac';
      mimeType = 'audio/flac';
      detectedCodec = 'FLAC';
    } else if (fileExt === '.wav') {
      ext = 'wav';
      mimeType = 'audio/wav';
      detectedCodec = 'WAV';
    } else if (fileExt === '.mp3') {
      ext = 'mp3';
      mimeType = 'audio/mpeg';
      detectedCodec = 'MP3';
    } else {
      ext = 'm4a';
      mimeType = 'audio/mp4';
      detectedCodec = 'ALAC/AAC';
    }
    sourceLabel = 'QNAP Local Library';
  } else {
    // Filmio Music track → pre-warm clean faststart M4A buffer inside local QNAP youtubeServer
    mode = 'youtube-local';
    ext = 'm4a';
    mimeType = 'audio/mp4';
    youtubeQueryPath = buildYoutubeQueryPathForTrack(params.track);
    detectedCodec = 'AAC-LC';
    detectedSampleRateHz = 44100;
    detectedBitDepth = 16;
    detectedBitrateKbps = 256;
    sourceLabel = 'Filmio M4A Core';

    const warmUrl = `http://127.0.0.1:${localPort}${youtubeQueryPath}${youtubeQueryPath.includes('?') ? '&' : '?'}prefetch=1`;
    try {
      const warmRes = await fetch(warmUrl, { signal: AbortSignal.timeout(18_000) });
      if (warmRes.ok) {
        const warmJson = (await warmRes.json()) as {
          ok?: boolean;
          durationSec?: number;
          bytes?: number;
        };
        if (warmJson.ok && warmJson.durationSec && warmJson.durationSec > 0) {
          actualDurationSec = Math.round(warmJson.durationSec);
          if (warmJson.bytes && warmJson.bytes > 0) {
            detectedBitrateKbps = Math.max(
              96,
              Math.round((warmJson.bytes * 8) / warmJson.durationSec / 1000)
            );
          }
          console.log(
            `[AudioZones] Prewarmed clean M4A (${warmJson.bytes || 0} B, ${actualDurationSec}s) for "${params.track.title}"`
          );
        } else if (!warmJson.ok) {
          console.warn(
            `[AudioZones] Prewarm returned ok=false for "${params.track.title}" — Sonos may see fallback stream`
          );
        }
      }
    } catch (err) {
      console.warn(
        '[AudioZones] Prewarm M4A warning:',
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  const descriptor: AudioTrackDescriptor = {
    id: params.track.id,
    title: params.track.title,
    artist: params.track.artist,
    album: params.track.album,
    cover: params.track.cover,
    durationSec: actualDurationSec,
    isRadio: params.track.isRadio,
    codec: detectedCodec,
    sampleRateHz: detectedSampleRateHz,
    bitDepth: detectedBitDepth,
    bitrateKbps: detectedBitrateKbps,
    sourceLabel,
  };

  const signalPath = buildSignalPath(descriptor, {
    kind: targetCoord.kind,
    name: targetCoord.name,
    model: targetCoord.model,
    maxSampleRateHz: targetCoord.maxSampleRateHz,
    maxBitDepth: targetCoord.maxBitDepth,
  });

  const normalizedTrack: AudioZoneTrackSnapshot = {
    ...params.track,
    durationSec: actualDurationSec,
    codec: detectedCodec,
    sampleRateHz: detectedSampleRateHz,
    bitDepth: detectedBitDepth,
    bitrateKbps: detectedBitrateKbps,
    sourceLabel,
  };

  pruneStreamSessions();
  streamSessions.set(sessionId, {
    id: sessionId,
    ext,
    mimeType,
    mode,
    youtubeQueryPath,
    remoteUrl,
    localFilePath,
    track: normalizedTrack,
    signalPath,
    zoneId: targetCoord.id,
    createdAt: Date.now(),
  });

  const lanStreamHttpUrl =
    lanDirectOverrideUrl ||
    `http://${lanIp}:${localPort}/api/audio-zones/stream/${sessionId}.${ext}`;
  const startSec = Math.max(0, Math.floor(Number(params.startSec || 0)));

  // CROSS-BRAND AIRPLAY 2 PTP MULTI-ROOM SYNC (Devialet Phantom + Sonos simultaneously!)
  const useAirPlaySync =
    isAirPlaySyncAvailable() &&
    airplaySyncMemberIds.length >= 2 &&
    (airplaySyncMemberIds.includes(params.zoneId) || airplaySyncMemberIds.includes(targetCoord.id));

  if (useAirPlaySync) {
    const syncZones = cachedZones.filter(
      (z) => z.online && airplaySyncMemberIds.includes(z.id)
    );
    if (syncZones.length >= 2) {
      // Clean Sonos Handoff: ungroup any Sonos slave speakers BEFORE starting direct PTP AirPlay 2
      // so Sonos never double-relays or collides with direct AirPlay 2 streams!
      const sonosSlaves = collectSonosSlavesToUngroupForAirPlaySync(
        cachedZones,
        syncZones.map((z) => z.id)
      );
      if (sonosSlaves.length > 0) {
        console.log(
          `[AirPlaySync] Clean Sonos handoff: ungrouping ${sonosSlaves.map((s) => s.name).join(', ')} before direct PTP AirPlay 2 sync`
        );
        await Promise.allSettled(
          sonosSlaves.map((slave) =>
            sendSoapAction({
              ip: slave.ip,
              port: slave.port,
              controlPath: slave.avTransportPath,
              serviceUrn: AV_TRANSPORT_URN,
              action: 'BecomeCoordinatorOfStandaloneGroup',
              args: { InstanceID: 0 },
              timeoutMs: 4500,
            })
          )
        );
        for (const slave of sonosSlaves) {
          slave.isCoordinator = true;
          slave.coordinatorId = slave.id;
          slave.groupMemberIds = [slave.id];
        }
        for (const z of cachedZones) {
          if (z.kind === 'sonos' && z.isCoordinator && z.groupMemberIds.length > 1) {
            const ungroupedSet = new Set(sonosSlaves.map((s) => s.id));
            z.groupMemberIds = z.groupMemberIds.filter((id) => !ungroupedSet.has(id));
          }
        }
        await new Promise((r) => setTimeout(r, 350));
      }

      // Disarm any stale single-speaker UPnP sessions on grouped members
      for (const sz of syncZones) {
        if (sz.id !== targetCoord.id) {
          activeTrackByCoordinatorId.delete(sz.id);
        }
      }
      stopAutoAdvanceTimerIfIdle();

      const syncSignalPath = buildAirPlaySyncSignalPath(
        descriptor,
        syncZones.map((z) => z.name)
      );
      const loopbackInput = localFilePath
        ? localFilePath
        : mode === 'radio-proxy' && remoteUrl
          ? remoteUrl
          : lanDirectOverrideUrl
            ? lanDirectOverrideUrl.replace(`http://${lanIp}:${localPort}`, `http://127.0.0.1:${localPort}`)
            : `http://127.0.0.1:${localPort}/api/audio-zones/stream/${sessionId}.${ext}`;

      const coordKey = targetCoord.id;
      await startAirPlaySyncPlayback({
        lanIp,
        ffmpegBin: getAudioZonesFfmpegBinary(),
        inputSource: loopbackInput,
        isRadio: Boolean(normalizedTrack.isRadio),
        startSec,
        targets: buildAirPlayTargetsFromZones(syncZones, readSyncOffsets()),
        track: normalizedTrack,
        signalPath: syncSignalPath,
        onNaturalEnd: () => {
          const queue = activeQueueByCoordinatorId.get(coordKey) || [];
          const qMode = activeQueueModeByCoordinatorId.get(coordKey) || {
            shuffle: false,
            repeat: false,
          };
          const nextTrack = pickNextQueueTrack(queue, normalizedTrack, qMode);
          if (nextTrack && airplaySyncMemberIds.length >= 2) {
            void playTrackOnHardwareZone({
              zoneId: coordKey,
              track: nextTrack,
              startSec: 0,
            }).catch((err) => {
              console.warn('[AirPlaySync] Auto-next failed:', err);
            });
          }
        },
        onDesyncDetected: (reason) => {
          const now = Date.now();
          // Strict rate limit: at most 1 automatic self-heal resync per 30s (never loops!)
          if (now - lastAutoResyncAtMs < 30_000) {
            console.warn(`[AirPlaySync] Drift detected (${reason}), cooldown active — skipping auto-resync`);
            return;
          }
          const curSync = getAirPlaySyncPlaybackState();
          if (!curSync.active || curSync.paused || airplaySyncMemberIds.length < 2) return;
          lastAutoResyncAtMs = now;
          const resumeAtSec = normalizedTrack.isRadio ? 0 : getAirPlaySyncElapsedSec();
          console.warn(
            `[AirPlaySync] Auto-resyncing group (${reason}) at ${resumeAtSec}s to restore 0ms PTP lock`
          );
          void playTrackOnHardwareZone({
            zoneId: coordKey,
            track: normalizedTrack,
            startSec: resumeAtSec,
          }).catch((err) => {
            console.warn('[AirPlaySync] Auto-resync failed:', err);
          });
        },
      });

      const queueMode = activeQueueModeByCoordinatorId.get(coordKey) || {
        shuffle: false,
        repeat: false,
      };
      const expectedAirPlayPath = (() => {
        try {
          return new URL(lanStreamHttpUrl).pathname;
        } catch {
          return '';
        }
      })();
      activeTrackByCoordinatorId.set(coordKey, {
        sessionId,
        track: normalizedTrack,
        signalPath: syncSignalPath,
        expectedStreamPath: expectedAirPlayPath,
        startedAt: Date.now(),
        sawPlaying: true,
        lastNonStoppedState: 'PLAYING',
        lastPlayingAtMs: Date.now(),
        lastElapsedSec: startSec,
        lastDurationSec: actualDurationSec,
        pausedByUser: false,
        externalSourceTakeover: false,
        managedByAirPlaySync: true,
        shuffle: queueMode.shuffle,
        repeat: queueMode.repeat,
        advancing: false,
        consecutiveErrors: 0,
      });

      annotateAirPlaySyncMetadata(cachedZones);
      return {
        zone: targetCoord,
        sessionId,
        signalPath: syncSignalPath,
        durationSec: actualDurationSec,
      };
    }
  } else {
    // If single-speaker UPnP playback is started on a speaker previously driven by AirPlay Sync, stop sync cleanly
    const curSync = getAirPlaySyncPlaybackState();
    if (curSync.active && curSync.memberIds.includes(targetCoord.id)) {
      stopAirPlaySyncPlayback(true);
    }
  }

  const speakerUri =
    params.track.isRadio && targetCoord.kind === 'sonos'
      ? `x-rincon-mp3radio://${lanIp}:${localPort}/api/audio-zones/stream/${sessionId}.${ext}`
      : lanStreamHttpUrl;

  const didl = buildDidlLiteMetadata({
    uri: lanStreamHttpUrl,
    mimeType,
    title: normalizedTrack.title,
    artist: normalizedTrack.artist,
    album: normalizedTrack.album,
    cover: normalizedTrack.cover,
    durationSec: actualDurationSec,
    isRadio: normalizedTrack.isRadio,
  });

  // On Devialet Phantom (LibRygelRenderer), cleanly stop any previously PAUSED/PLAYING pipeline
  // before SetAVTransportURI so Rygel always flushes stale position & starts the new stream immediately.
  if (targetCoord.kind === 'devialet') {
    await sendSoapAction({
      ip: targetCoord.ip,
      port: targetCoord.port,
      controlPath: targetCoord.avTransportPath,
      serviceUrn: AV_TRANSPORT_URN,
      action: 'Stop',
      args: { InstanceID: 0 },
      timeoutMs: 1800,
    }).catch(() => {});
  }

  await sendSoapAction({
    ip: targetCoord.ip,
    port: targetCoord.port,
    controlPath: targetCoord.avTransportPath,
    serviceUrn: AV_TRANSPORT_URN,
    action: 'SetAVTransportURI',
    args: {
      InstanceID: 0,
      CurrentURI: speakerUri,
      CurrentURIMetaData: didl,
    },
    timeoutMs: 12_000,
  });

  await sendSoapAction({
    ip: targetCoord.ip,
    port: targetCoord.port,
    controlPath: targetCoord.avTransportPath,
    serviceUrn: AV_TRANSPORT_URN,
    action: 'Play',
    args: {
      InstanceID: 0,
      Speed: 1,
    },
    timeoutMs: 12_000,
  });

  console.log(
    `[AudioZones] Playing "${normalizedTrack.title}" -> ${targetCoord.name} (${targetCoord.ip}) via ${speakerUri}`
  );

  // Optional seek for seamless Zone Transfer mid-track
  if (!normalizedTrack.isRadio && startSec > 2) {
    setTimeout(() => {
      void sendSoapAction({
        ip: targetCoord.ip,
        port: targetCoord.port,
        controlPath: targetCoord.avTransportPath,
        serviceUrn: AV_TRANSPORT_URN,
        action: 'Seek',
        args: {
          InstanceID: 0,
          Unit: 'REL_TIME',
          Target: formatHhMmSs(startSec),
        },
        timeoutMs: 3000,
      }).catch(() => {});
    }, 650).unref();
  }

  const queueMode = activeQueueModeByCoordinatorId.get(targetCoord.id) || {
    shuffle: false,
    repeat: false,
  };
  const expectedStreamPath = (() => {
    try {
      return new URL(lanStreamHttpUrl).pathname;
    } catch {
      return '';
    }
  })();
  activeTrackByCoordinatorId.set(targetCoord.id, {
    sessionId,
    track: normalizedTrack,
    signalPath,
    expectedStreamPath,
    startedAt: Date.now(),
    sawPlaying: false,
    lastNonStoppedState: 'UNKNOWN',
    lastPlayingAtMs: 0,
    lastElapsedSec: startSec,
    lastDurationSec: actualDurationSec,
    pausedByUser: false,
    externalSourceTakeover: false,
    managedByAirPlaySync: false,
    shuffle: queueMode.shuffle,
    repeat: queueMode.repeat,
    advancing: false,
    consecutiveErrors: 0,
  });
  ensureAutoAdvanceTimerStarted();

  targetCoord.transportState = 'PLAYING';
  targetCoord.currentTrack = normalizedTrack;
  targetCoord.signalPath = signalPath;
  targetCoord.elapsedSec = startSec;
  targetCoord.durationSec = actualDurationSec;

  return {
    zone: targetCoord,
    sessionId,
    signalPath,
    durationSec: actualDurationSec,
  };
}

function buildTrackPrefetchPath(track: AudioZoneTrackSnapshot): string | null {
  if (track.isRadio) return null;
  if (track.streamUrl && track.streamUrl.startsWith('/api/music-library/')) return null;
  if (track.fullAudioUrl && track.fullAudioUrl.startsWith('/api/youtube/audio')) {
    return `${track.fullAudioUrl}${track.fullAudioUrl.includes('?') ? '&' : '?'}prefetch=1`;
  }
  const qs = new URLSearchParams();
  if (track.videoId && /^[a-zA-Z0-9_-]{11}$/.test(track.videoId)) {
    qs.set('v', track.videoId);
  }
  qs.set('q', `${track.artist || ''} - ${track.title || ''} Official Audio`.trim());
  if (track.durationSec && track.durationSec > 0) {
    qs.set('dur', String(Math.round(track.durationSec)));
  }
  qs.set('prefetch', '1');
  return `/api/youtube/audio?${qs.toString()}`;
}

function stopAutoAdvanceTimerIfIdle(): void {
  if (!autoAdvanceTimer) return;
  let hasActive = false;
  for (const sess of activeTrackByCoordinatorId.values()) {
    if (!sess.pausedByUser && !sess.track.isRadio && !sess.managedByAirPlaySync) {
      hasActive = true;
      break;
    }
  }
  if (!hasActive) {
    clearInterval(autoAdvanceTimer);
    autoAdvanceTimer = null;
  }
}

async function tickAutoAdvanceZones(): Promise<void> {
  if (autoAdvanceTickBusy) return;
  autoAdvanceTickBusy = true;
  try {
    const entries = Array.from(activeTrackByCoordinatorId.entries());
    for (const [coordId, active] of entries) {
      if (
        active.pausedByUser ||
        active.advancing ||
        active.track.isRadio ||
        active.managedByAirPlaySync
      ) {
        continue;
      }
      const queue = activeQueueByCoordinatorId.get(coordId) || [];
      if (queue.length === 0) continue;
      const coord = cachedZones.find((z) => z.id === coordId && z.online);
      if (!coord) continue;
      if (!coord.isCoordinator) {
        active.pausedByUser = true;
        continue;
      }

      await hydrateZoneLiveState(coord);

      // Guard if user switched track manually or external source took over while poll was in flight
      if (activeTrackByCoordinatorId.get(coordId) !== active) continue;
      if (active.pausedByUser || active.externalSourceTakeover) continue;

      // Near-gapless pre-warm: 25s before EOF, warm the next M4A track on QNAP so transition is <1s
      if (
        coord.transportState === 'PLAYING' &&
        active.lastDurationSec > 20 &&
        active.lastDurationSec - active.lastElapsedSec <= 25
      ) {
        const upcoming = pickNextQueueTrack(queue, active.track, {
          repeat: active.repeat,
          shuffle: active.shuffle,
        });
        const upcomingKey = upcoming ? upcoming.id || `${upcoming.artist}:${upcoming.title}` : '';
        if (upcoming && upcomingKey && active.prewarmedNextKey !== upcomingKey) {
          active.prewarmedNextKey = upcomingKey;
          const prefetchPath = buildTrackPrefetchPath(upcoming);
          if (prefetchPath) {
            const localPort = getLocalServerPort();
            void fetch(`http://127.0.0.1:${localPort}${prefetchPath}`, {
              signal: AbortSignal.timeout(15_000),
            }).catch(() => {});
          }
        }
      }

      const nowMs = Date.now();
      const readyToAdvance = shouldAutoAdvanceZone({
        liveTransportState: coord.transportState,
        previousNonStoppedState: active.lastNonStoppedState,
        isRadio: active.track.isRadio,
        pausedByUser: active.pausedByUser,
        advancing: active.advancing,
        sawPlaying: active.sawPlaying,
        startedAt: active.startedAt,
        lastPlayingAtMs: active.lastPlayingAtMs,
        nowMs,
        lastElapsedSec: active.lastElapsedSec,
        lastDurationSec: active.lastDurationSec,
        queueLength: queue.length,
        consecutiveErrors: active.consecutiveErrors,
        externalSourceTakeover: active.externalSourceTakeover,
      });

      if (!readyToAdvance) {
        // If speaker settled into STOPPED after startup grace without qualifying as natural EOF
        // (e.g. external mid-track stop, pause timeout, or stale session), disarm immediately!
        if (coord.transportState === 'STOPPED' && nowMs - active.startedAt >= 12_000) {
          active.pausedByUser = true;
          console.log(
            `[AudioZones] Disarmed auto-advance on ${coord.name} (STOPPED non-EOF: prev=${active.lastNonStoppedState}, elapsed=${active.lastElapsedSec}/${active.lastDurationSec}s)`
          );
        }
        continue;
      }

      const nextTrack = pickNextQueueTrack(queue, active.track, {
        repeat: active.repeat,
        shuffle: active.shuffle,
      });
      if (!nextTrack) continue;

      active.advancing = true;
      console.log(
        `[AudioZones] Auto-advancing ${coord.name}: "${active.track.title}" -> "${nextTrack.title}" (elapsed=${active.lastElapsedSec}/${active.lastDurationSec}s, prev=${active.lastNonStoppedState})`
      );
      try {
        await playTrackOnHardwareZone({
          zoneId: coordId,
          track: nextTrack,
          startSec: 0,
        });
      } catch (err) {
        console.warn(
          `[AudioZones] Auto-advance failed for "${nextTrack.title}":`,
          err instanceof Error ? err.message : String(err)
        );
        const curStill = activeTrackByCoordinatorId.get(coordId);
        if (curStill === active) {
          active.advancing = false;
          active.consecutiveErrors += 1;
          active.pausedByUser = true;
        }
      }
    }
    stopAutoAdvanceTimerIfIdle();
  } finally {
    autoAdvanceTickBusy = false;
  }
}

function ensureAutoAdvanceTimerStarted(): void {
  if (autoAdvanceTimer) return;
  autoAdvanceTimer = setInterval(() => {
    void tickAutoAdvanceZones();
  }, 2500);
  if (typeof autoAdvanceTimer.unref === 'function') {
    autoAdvanceTimer.unref();
  }
}

async function handleZoneStreamServing(
  req: IncomingMessage,
  res: ServerResponse,
  sessionId: string
): Promise<boolean> {
  const session = streamSessions.get(sessionId);
  if (!session) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Audio zone stream session expired');
    return true;
  }

  if (session.mode === 'youtube-local' && session.youtubeQueryPath) {
    const localPort = getLocalServerPort();
    const targetUrl = `http://127.0.0.1:${localPort}${session.youtubeQueryPath}`;
    const fwdHeaders: Record<string, string> = {};
    if (typeof req.headers.range === 'string' && req.headers.range.trim()) {
      fwdHeaders.Range = req.headers.range.trim();
    }

    const headerAbort = new AbortController();
    const headerTimer = setTimeout(() => headerAbort.abort(), 25_000);
    req.on('close', () => headerAbort.abort());

    let upstream: globalThis.Response;
    try {
      upstream = await fetch(targetUrl, {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: fwdHeaders,
        signal: headerAbort.signal,
      });
    } finally {
      clearTimeout(headerTimer);
    }

    const outHeaders: Record<string, string> = {
      'Content-Type': session.mimeType,
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=600',
    };
    const cl = upstream.headers.get('content-length');
    const cr = upstream.headers.get('content-range');
    if (cl) outHeaders['Content-Length'] = cl;
    if (cr) outHeaders['Content-Range'] = cr;

    res.writeHead(upstream.status, outHeaders);
    console.log(
      `[AudioZones] Stream ${req.method} ${sessionId}.${session.ext} -> HTTP ${upstream.status} (${cl || 'chunked'} B, range=${req.headers.range || 'full'}) from ${req.socket.remoteAddress || '?'}`
    );
    if (req.method === 'HEAD' || !upstream.body) {
      res.end();
      return true;
    }
    const stream = Readable.fromWeb(upstream.body as any);
    stream.on('error', () => {
      if (!res.writableEnded) res.end();
    });
    req.on('close', () => {
      try {
        stream.destroy();
      } catch {
        // ignore
      }
    });
    stream.pipe(res);
    return true;
  }

  if (session.mode === 'radio-proxy' && session.remoteUrl) {
    if (!isAllowedRemoteRadioUrl(session.remoteUrl)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Blocked radio URL');
      return true;
    }

    const pipeTranscodedMp3 = (sourceUrl: string): boolean => {
      res.writeHead(200, {
        'Content-Type': 'audio/mpeg',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
        'Accept-Ranges': 'none',
        'transferMode.dlna.org': 'Streaming',
        'Transfer-Encoding': 'chunked',
      });
      if (req.method === 'HEAD') {
        res.end();
        return true;
      }
      const ffmpegBin = getAudioZonesFfmpegBinary();
      const ff = spawn(
        ffmpegBin,
        [
          '-loglevel',
          'error',
          '-reconnect',
          '1',
          '-reconnect_streamed',
          '1',
          '-reconnect_delay_max',
          '5',
          '-user_agent',
          'Filmio-HiFi-Core/1.0',
          '-i',
          sourceUrl,
          '-vn',
          '-c:a',
          'libmp3lame',
          '-b:a',
          '256k',
          '-ar',
          '44100',
          '-ac',
          '2',
          '-f',
          'mp3',
          'pipe:1',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );
      const cleanup = () => {
        try {
          if (!ff.killed) ff.kill('SIGKILL');
        } catch {
          // ignore
        }
      };
      req.on('close', cleanup);
      ff.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      ff.on('close', () => {
        if (!res.writableEnded) res.end();
      });
      ff.stdout.pipe(res);
      return true;
    };

    // HLS (.m3u8, e.g. Radio ZU) and raw ADTS AAC+ (.aacp, e.g. Kiss FM) are transcoded cleanly
    // to 256k MP3 so BOTH Devialet Phantom UPnP and Sonos x-rincon-mp3radio decode them reliably.
    const needsMp3Transcode =
      isHlsRadioStreamUrl(session.remoteUrl) ||
      /\.aacp?(?:$|\?|#)/i.test(session.remoteUrl) ||
      /_aac(?:$|\?|#)/i.test(session.remoteUrl);
    if (needsMp3Transcode) {
      return pipeTranscodedMp3(session.remoteUrl);
    }

    const controller = new AbortController();
    req.on('close', () => controller.abort());
    const upstream = await fetch(session.remoteUrl, {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      headers: {
        'User-Agent': 'Filmio-HiFi-Core/1.0',
        'Icy-MetaData': '0',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
    if (
      isHlsRadioStreamUrl(upstream.url || session.remoteUrl, contentType) ||
      /audio\/aac/i.test(contentType)
    ) {
      controller.abort();
      return pipeTranscodedMp3(upstream.url || session.remoteUrl);
    }
    res.writeHead(upstream.status, {
      'Content-Type': contentType,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
      'Accept-Ranges': 'none',
      'transferMode.dlna.org': 'Streaming',
    });
    if (req.method === 'HEAD' || !upstream.body) {
      res.end();
      return true;
    }
    const stream = Readable.fromWeb(upstream.body as any);
    stream.on('error', () => {
      if (!res.writableEnded) res.end();
    });
    stream.pipe(res);
    return true;
  }

  if (session.mode === 'local-file' && session.localFilePath && fs.existsSync(session.localFilePath)) {
    const stat = fs.statSync(session.localFilePath);
    const total = stat.size;
    const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
    const m = /^bytes=(\d+)-(\d*)$/i.exec(rangeHeader);
    const start = m ? Math.min(Math.max(0, Number(m[1])), Math.max(0, total - 1)) : 0;
    const end =
      m && m[2] ? Math.min(Math.max(start, Number(m[2])), Math.max(0, total - 1)) : total - 1;
    const isPartial = Boolean(m);
    const chunkSize = Math.max(0, end - start + 1);

    res.writeHead(isPartial ? 206 : 200, {
      'Content-Type': session.mimeType,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(chunkSize),
      ...(isPartial ? { 'Content-Range': `bytes ${start}-${end}/${total}` } : {}),
      'Access-Control-Allow-Origin': '*',
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    const fsStream = fs.createReadStream(session.localFilePath, { start, end });
    fsStream.on('error', () => {
      if (!res.writableEnded) res.end();
    });
    req.on('close', () => fsStream.destroy());
    fsStream.pipe(res);
    return true;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Unsupported audio session');
  return true;
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 256 * 1024) throw new Error('Payload too large');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Private-Network': 'true',
  });
  res.end(JSON.stringify(payload));
}

const HOME_WAN_IP_TTL_MS = 15 * 60 * 1000;
let cachedHomeWanIp = '';
let cachedHomeWanIpAt = 0;
let inFlightHomeWanLookup: Promise<string> | null = null;

async function getCachedHomeWanIp(): Promise<string> {
  const now = Date.now();
  if (cachedHomeWanIp && now - cachedHomeWanIpAt < HOME_WAN_IP_TTL_MS) {
    return cachedHomeWanIp;
  }
  if (inFlightHomeWanLookup) return inFlightHomeWanLookup;

  inFlightHomeWanLookup = (async () => {
    const envWan = String(process.env.FILMIO_HOME_WAN_IP || '').trim();
    if (/^\d+\.\d+\.\d+\.\d+$/.test(envWan)) {
      cachedHomeWanIp = envWan;
      cachedHomeWanIpAt = Date.now();
      return cachedHomeWanIp;
    }
    try {
      const res = await fetch('https://api.ipify.org', {
        signal: AbortSignal.timeout(3500),
      });
      if (res.ok) {
        const ip = (await res.text()).trim();
        if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) {
          cachedHomeWanIp = ip;
          cachedHomeWanIpAt = Date.now();
          return cachedHomeWanIp;
        }
      }
    } catch {
      // fall back to DDNS lookup below
    }
    try {
      const ddnsHost = (process.env.FILMIO_HOME_DDNS_HOST || 'stream.filmio.my').trim();
      const addrs = await dns.promises.resolve4(ddnsHost);
      if (addrs && addrs[0] && /^\d+\.\d+\.\d+\.\d+$/.test(addrs[0])) {
        cachedHomeWanIp = addrs[0];
        cachedHomeWanIpAt = Date.now();
        return cachedHomeWanIp;
      }
    } catch {
      // fail closed if WAN IP cannot be verified
    }
    return cachedHomeWanIp;
  })().finally(() => {
    inFlightHomeWanLookup = null;
  });

  return inFlightHomeWanLookup;
}

async function isRequestFromHomeAudioLan(req: IncomingMessage): Promise<boolean> {
  const qnapLanIp = getLanIpv4Address();
  const cfConnectingIp =
    typeof req.headers['cf-connecting-ip'] === 'string'
      ? req.headers['cf-connecting-ip']
      : undefined;
  const xForwardedFor =
    typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for']
      : undefined;
  const cfRay =
    typeof req.headers['cf-ray'] === 'string' ? req.headers['cf-ray'] : undefined;
  const socketRemoteAddress = req.socket?.remoteAddress || '';

  // Fast-path: direct unproxied Home LAN connection (zero external lookup needed)
  if (
    isClientOnHomeAudioLan({
      socketRemoteAddress,
      cfConnectingIp,
      xForwardedFor,
      cfRay,
      qnapLanIp,
      qnapPublicWanIp: cachedHomeWanIp,
    })
  ) {
    return true;
  }

  // Proxied / WAN hairpin path: verify against QNAP's own public Home WAN IP
  const qnapPublicWanIp = await getCachedHomeWanIp();
  return isClientOnHomeAudioLan({
    socketRemoteAddress,
    cfConnectingIp,
    xForwardedFor,
    cfRay,
    qnapLanIp,
    qnapPublicWanIp,
  });
}

export async function handleAudioZonesRequest(
  req: IncomingMessage,
  res: ServerResponse
): Promise<boolean> {
  const rawUrl = req.url || '/';
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl, 'http://localhost');
  } catch {
    return false;
  }
  const pathname = parsedUrl.pathname;
  if (!pathname.startsWith('/api/audio-zones')) return false;

  try {
    // 1. Direct LAN Audio Stream serving for Sonos & Devialet
    const streamMatch = /^\/api\/audio-zones\/stream\/([a-zA-Z0-9_-]+)\.(m4a|mp3|flac|wav)$/i.exec(
      pathname
    );
    if (streamMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      return await handleZoneStreamServing(req, res, streamMatch[1]);
    }

    // Home-LAN isolation guard: NEVER expose or allow controlling home Sonos/Devialet speakers
    // when the client is on another network (office Wi-Fi, 4G/5G, Tailscale VPN, foreign WAN IP)!
    const onHomeLan = await isRequestFromHomeAudioLan(req);
    if (!onHomeLan) {
      if (pathname === '/api/audio-zones/list' && req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          remoteNetwork: true,
          coreName: process.env.FILMIO_NODE_NAME || 'QNAP Filmio Core',
          lanIp: '',
          port: 0,
          airplaySyncAvailable: false,
          airplaySyncMemberIds: [],
          airplaySyncTelemetry: null,
          zones: [],
          scannedAt: Date.now(),
        });
        return true;
      }
      if (pathname === '/api/audio-zones/state' && req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          remoteNetwork: true,
          zones: [],
          zone: null,
          coordinator: null,
          queue: [],
        });
        return true;
      }
      sendJson(res, 403, {
        ok: false,
        remoteNetwork: true,
        error: 'Boxele de acasă (Sonos / Devialet) nu sunt disponibile din altă rețea.',
      });
      return true;
    }

    // 2. Discover & list all hardware zones
    if (pathname === '/api/audio-zones/list' && req.method === 'GET') {
      const forceRefresh = parsedUrl.searchParams.get('refresh') === '1';
      const zones = await discoverAudioZones(forceRefresh);
      sendJson(res, 200, {
        ok: true,
        coreName: process.env.FILMIO_NODE_NAME || 'QNAP Filmio Core',
        lanIp: getLanIpv4Address(),
        port: getLocalServerPort(),
        airplaySyncAvailable: isAirPlaySyncAvailable(),
        airplaySyncMemberIds: [...airplaySyncMemberIds],
        airplaySyncTelemetry: getAirPlaySyncTelemetry(),
        zones,
        scannedAt: lastDiscoveryAt || Date.now(),
      });
      return true;
    }

    // 3. Fast live playback state for a specific zone (or all zones)
    if (pathname === '/api/audio-zones/state' && req.method === 'GET') {
      const zoneId = (parsedUrl.searchParams.get('zoneId') || '').trim();
      if (cachedZones.length === 0) {
        await discoverAudioZones(false);
      }
      if (zoneId) {
        const target = cachedZones.find((z) => z.id === zoneId);
        if (!target) {
          sendJson(res, 404, { ok: false, error: 'Zone not found' });
          return true;
        }
        const coord = cachedZones.find((z) => z.id === target.coordinatorId) || target;
        await hydrateZoneLiveState(coord);
        if (coord.id !== target.id) {
          await hydrateZoneLiveState(target);
        }
        annotateAirPlaySyncMetadata(cachedZones);
        sendJson(res, 200, {
          ok: true,
          zone: target,
          coordinator: coord,
          zones: cachedZones,
          airplaySyncMemberIds: [...airplaySyncMemberIds],
          airplaySyncTelemetry: getAirPlaySyncTelemetry(),
          queue: activeQueueByCoordinatorId.get(coord.id) || [],
        });
        return true;
      }
      await Promise.all(cachedZones.map((z) => hydrateZoneLiveState(z)));
      annotateAirPlaySyncMetadata(cachedZones);
      sendJson(res, 200, {
        ok: true,
        zones: cachedZones,
        airplaySyncMemberIds: [...airplaySyncMemberIds],
        airplaySyncTelemetry: getAirPlaySyncTelemetry(),
      });
      return true;
    }

    // 4. Play a track or radio station on a zone
    if (pathname === '/api/audio-zones/play' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const zoneId = String(body.zoneId || '').trim();
      const rawTrack = body.track as Record<string, unknown> | undefined;
      if (!zoneId || !rawTrack || !rawTrack.title) {
        sendJson(res, 400, { ok: false, error: 'Missing zoneId or track' });
        return true;
      }
      const track = sanitizeTrackSnapshot(rawTrack);
      const startSec = Math.max(0, Number(body.startSec || 0) || 0);
      const cleanQueue = Array.isArray(body.queue)
        ? body.queue
            .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && (item as Record<string, unknown>).title))
            .slice(0, 150)
            .map(sanitizeTrackSnapshot)
        : [];
      const result = await playTrackOnHardwareZone({ zoneId, track, startSec });
      const coordId = result.zone.coordinatorId || result.zone.id;
      if (typeof body.shuffle === 'boolean' || typeof body.repeat === 'boolean') {
        const prevMode = activeQueueModeByCoordinatorId.get(coordId) || {
          shuffle: false,
          repeat: false,
        };
        const nextMode = {
          shuffle: typeof body.shuffle === 'boolean' ? body.shuffle : prevMode.shuffle,
          repeat: typeof body.repeat === 'boolean' ? body.repeat : prevMode.repeat,
        };
        activeQueueModeByCoordinatorId.set(coordId, nextMode);
        const curSess = activeTrackByCoordinatorId.get(coordId);
        if (curSess) {
          curSess.shuffle = nextMode.shuffle;
          curSess.repeat = nextMode.repeat;
        }
      }
      if (cleanQueue.length > 0) {
        activeQueueByCoordinatorId.set(coordId, cleanQueue);
      } else if (!activeQueueByCoordinatorId.get(coordId)?.length) {
        activeQueueByCoordinatorId.set(coordId, [track]);
      }
      sendJson(res, 200, { ok: true, ...result });
      return true;
    }

    // 5. Transport controls (play, pause, stop, seek)
    if (pathname === '/api/audio-zones/transport' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const zoneId = String(body.zoneId || '').trim();
      const action = String(body.action || '').trim().toLowerCase();
      const zone = await resolveZoneOrCoordinator(zoneId, true);

      const coordId = zone.coordinatorId || zone.id;
      const syncState = getAirPlaySyncPlaybackState();
      if (
        action !== 'mode' &&
        syncState.active &&
        (syncState.memberIds.includes(zone.id) || syncState.memberIds.includes(coordId))
      ) {
        if (action === 'pause') {
          setAirPlaySyncPaused(true);
          for (const mId of syncState.memberIds) {
            const sess = activeTrackByCoordinatorId.get(mId);
            if (sess) sess.pausedByUser = true;
          }
        } else if (action === 'play') {
          setAirPlaySyncPaused(false);
          for (const mId of syncState.memberIds) {
            const sess = activeTrackByCoordinatorId.get(mId);
            if (sess) sess.pausedByUser = false;
          }
        } else if (action === 'stop') {
          activeTrackByCoordinatorId.delete(coordId);
          for (const mId of syncState.memberIds) {
            activeTrackByCoordinatorId.delete(mId);
          }
          stopAirPlaySyncPlayback(true);
        } else if (action === 'seek' && syncState.track && !syncState.track.isRadio) {
          const positionSec = Math.max(0, Number(body.positionSec || 0) || 0);
          await playTrackOnHardwareZone({
            zoneId: zone.id,
            track: syncState.track,
            startSec: positionSec,
          });
        }
        annotateAirPlaySyncMetadata(cachedZones);
        sendJson(res, 200, { ok: true, zone });
        return true;
      }

      if (action === 'mode') {
        const prevMode = activeQueueModeByCoordinatorId.get(coordId) || {
          shuffle: false,
          repeat: false,
        };
        const nextMode = {
          shuffle: typeof body.shuffle === 'boolean' ? body.shuffle : prevMode.shuffle,
          repeat: typeof body.repeat === 'boolean' ? body.repeat : prevMode.repeat,
        };
        activeQueueModeByCoordinatorId.set(coordId, nextMode);
        const curSess = activeTrackByCoordinatorId.get(coordId);
        if (curSess) {
          curSess.shuffle = nextMode.shuffle;
          curSess.repeat = nextMode.repeat;
        }
        sendJson(res, 200, { ok: true, zone, mode: nextMode });
        return true;
      } else if (zone.kind === 'devialet' && (action === 'play' || action === 'pause')) {
        await httpRequestText({
          ip: zone.ip,
          port: 80,
          path: `/ipcontrol/v1/groups/current/sources/current/playback/${action}`,
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
        const curSess = activeTrackByCoordinatorId.get(coordId);
        if (curSess) {
          curSess.pausedByUser = action === 'pause';
          if (action === 'play') {
            curSess.lastNonStoppedState = 'PLAYING';
            curSess.lastPlayingAtMs = Date.now();
            ensureAutoAdvanceTimerStarted();
          } else {
            curSess.lastNonStoppedState = 'PAUSED';
            stopAutoAdvanceTimerIfIdle();
          }
        }
      } else if (action === 'play') {
        await sendSoapAction({
          ip: zone.ip,
          port: zone.port,
          controlPath: zone.avTransportPath,
          serviceUrn: AV_TRANSPORT_URN,
          action: 'Play',
          args: { InstanceID: 0, Speed: 1 },
          timeoutMs: 10_000,
        });
        const curSess = activeTrackByCoordinatorId.get(coordId);
        if (curSess) {
          curSess.pausedByUser = false;
          curSess.lastNonStoppedState = 'PLAYING';
          curSess.lastPlayingAtMs = Date.now();
          ensureAutoAdvanceTimerStarted();
        }
      } else if (action === 'pause') {
        const curSess = activeTrackByCoordinatorId.get(coordId);
        if (curSess) {
          curSess.pausedByUser = true;
          curSess.lastNonStoppedState = 'PAUSED';
        }
        stopAutoAdvanceTimerIfIdle();
        try {
          await sendSoapAction({
            ip: zone.ip,
            port: zone.port,
            controlPath: zone.avTransportPath,
            serviceUrn: AV_TRANSPORT_URN,
            action: 'Pause',
            args: { InstanceID: 0 },
            timeoutMs: 8000,
          });
        } catch (err) {
          // Sonos returns UPnP 701 ("Transition not available") when already STOPPED/PAUSED — treat as idempotent OK
          if (!(err instanceof Error && /code=701\b/i.test(err.message))) {
            throw err;
          }
        }
      } else if (action === 'stop') {
        activeTrackByCoordinatorId.delete(coordId);
        stopAutoAdvanceTimerIfIdle();
        zone.currentTrack = undefined;
        zone.signalPath = undefined;
        zone.elapsedSec = 0;
        zone.durationSec = 0;
        try {
          await sendSoapAction({
            ip: zone.ip,
            port: zone.port,
            controlPath: zone.avTransportPath,
            serviceUrn: AV_TRANSPORT_URN,
            action: 'Stop',
            args: { InstanceID: 0 },
            timeoutMs: 8000,
          });
        } catch (err) {
          if (!(err instanceof Error && /code=701\b/i.test(err.message))) {
            throw err;
          }
        }
      } else if (action === 'seek') {
        const positionSec = Math.max(0, Number(body.positionSec || 0) || 0);
        await sendSoapAction({
          ip: zone.ip,
          port: zone.port,
          controlPath: zone.avTransportPath,
          serviceUrn: AV_TRANSPORT_URN,
          action: 'Seek',
          args: { InstanceID: 0, Unit: 'REL_TIME', Target: formatHhMmSs(positionSec) },
          timeoutMs: 8000,
        });
        zone.elapsedSec = Math.floor(positionSec);
      } else {
        sendJson(res, 400, { ok: false, error: `Unsupported action: ${action}` });
        return true;
      }

      await hydrateZoneLiveState(zone);
      sendJson(res, 200, { ok: true, zone });
      return true;
    }

    // 6. Precision volume & mute control (single speaker OR Sonos multi-room group master)
    if (pathname === '/api/audio-zones/volume' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const zoneId = String(body.zoneId || '').trim();
      const isGroupVolume = Boolean(body.group);
      const zone = await resolveZoneOrCoordinator(zoneId, isGroupVolume);

      const hasVol = typeof body.volume === 'number' && Number.isFinite(body.volume);
      const hasMute = typeof body.muted === 'boolean';
      const targetVol = hasVol ? Math.max(0, Math.min(100, Math.round(body.volume as number))) : null;
      const effectiveMuted: boolean | null = hasMute
        ? Boolean(body.muted)
        : targetVol !== null && targetVol > 0 && zone.muted
          ? false
          : null;

      const applySingleUpnpVolume = async () => {
        if (targetVol !== null) {
          await sendSoapAction({
            ip: zone.ip,
            port: zone.port,
            controlPath: zone.renderingControlPath,
            serviceUrn: RENDERING_CONTROL_URN,
            action: 'SetVolume',
            args: { InstanceID: 0, Channel: 'Master', DesiredVolume: targetVol },
          });
          zone.volume = targetVol;
        }
        if (effectiveMuted !== null) {
          await sendSoapAction({
            ip: zone.ip,
            port: zone.port,
            controlPath: zone.renderingControlPath,
            serviceUrn: RENDERING_CONTROL_URN,
            action: 'SetMute',
            args: { InstanceID: 0, Channel: 'Master', DesiredMute: effectiveMuted ? 1 : 0 },
          });
          zone.muted = effectiveMuted;
        }
      };

      if (zone.kind === 'devialet') {
        if (targetVol !== null) {
          await httpRequestText({
            ip: zone.ip,
            port: 80,
            path: '/ipcontrol/v1/systems/current/sources/current/soundControl/volume',
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ volume: targetVol }),
          });
          zone.volume = targetVol;
        }
        if (effectiveMuted !== null) {
          await httpRequestText({
            ip: zone.ip,
            port: 80,
            path: `/ipcontrol/v1/groups/current/sources/current/playback/${effectiveMuted ? 'mute' : 'unmute'}`,
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
          });
          zone.muted = effectiveMuted;
        }
      } else if (isGroupVolume && zone.kind === 'sonos' && zone.groupMemberIds.length > 1) {
        try {
          if (targetVol !== null) {
            await sendSoapAction({
              ip: zone.ip,
              port: zone.port,
              controlPath: '/MediaRenderer/GroupRenderingControl/Control',
              serviceUrn: GROUP_RENDERING_URN,
              action: 'SetGroupVolume',
              args: { InstanceID: 0, DesiredVolume: targetVol },
            });
            zone.volume = targetVol;
          }
          if (effectiveMuted !== null) {
            await sendSoapAction({
              ip: zone.ip,
              port: zone.port,
              controlPath: '/MediaRenderer/GroupRenderingControl/Control',
              serviceUrn: GROUP_RENDERING_URN,
              action: 'SetGroupMute',
              args: { InstanceID: 0, DesiredMute: effectiveMuted ? 1 : 0 },
            });
            zone.muted = effectiveMuted;
          }
        } catch {
          // If group topology changed between polls, fall back to direct RenderingControl on the target zone
          await applySingleUpnpVolume();
        }
      } else {
        await applySingleUpnpVolume();
      }

      // Mirror live volume/mute directly into active AirPlay 2 PTP member if playing in sync group
      const syncVolState = getAirPlaySyncPlaybackState();
      if (syncVolState.active && syncVolState.memberIds.includes(zone.id)) {
        if (effectiveMuted !== null) {
          setAirPlaySyncMemberMute(zone.id, effectiveMuted, targetVol ?? zone.volume);
        } else if (targetVol !== null) {
          setAirPlaySyncMemberVolume(zone.id, targetVol);
        }
      }

      sendJson(res, 200, { ok: true, zone });
      return true;
    }

    // 7. Multi-Room Grouping: Sonos native (TV HDMI + music) AND Cross-Brand AirPlay 2 PTP Sync (Devialet + Sonos)
    if (pathname === '/api/audio-zones/group' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const action = String(body.action || 'join').trim().toLowerCase();
      const mode = String(body.mode || '').trim().toLowerCase();

      if (cachedZones.length === 0) {
        await discoverAudioZones(false);
      }

      const coordinatorId = String(body.coordinatorId || '').trim();
      const memberId = String(body.memberId || '').trim();
      const coordCandidate = coordinatorId ? cachedZones.find((z) => z.id === coordinatorId) : undefined;
      const memberCandidate = memberId ? cachedZones.find((z) => z.id === memberId) : undefined;

      const involvesDevialet =
        coordCandidate?.kind === 'devialet' || memberCandidate?.kind === 'devialet';
      const targetsExistingAirPlaySync =
        airplaySyncMemberIds.length >= 2 &&
        ((memberId && airplaySyncMemberIds.includes(memberId)) ||
          (coordinatorId && airplaySyncMemberIds.includes(coordinatorId)));
      const useAirPlayGroupPath =
        mode === 'airplay' ||
        action === 'sync_all' ||
        action === 'sync_clear' ||
        action === 'resync' ||
        (action === 'join' && (involvesDevialet || airplaySyncMemberIds.length >= 2)) ||
        (action === 'ungroup' && targetsExistingAirPlaySync);

      if (useAirPlayGroupPath) {
        if (!isAirPlaySyncAvailable()) {
          sendJson(res, 503, {
            ok: false,
            error: 'Motorul AirPlay 2 Multi-Room (cliairplay) nu este disponibil pe QNAP.',
          });
          return true;
        }
        const hiddenSet = readHiddenZoneIds();
        const validAirPlayIds = cachedZones
          .filter(
            (z) =>
              z.online &&
              !hiddenSet.has(z.id) &&
              (z.kind === 'devialet' || z.kind === 'sonos')
          )
          .map((z) => z.id);
        const prevSyncPlayback = getAirPlaySyncPlaybackState();

        // Explicit 1-tap Re-Sync: cleanly re-anchors all active AirPlay 2 PTP speakers to 0ms skew!
        if (action === 'resync') {
          if (airplaySyncMemberIds.length >= 2 && prevSyncPlayback.active && prevSyncPlayback.track) {
            const resumeSec = prevSyncPlayback.track.isRadio ? 0 : getAirPlaySyncElapsedSec();
            await playTrackOnHardwareZone({
              zoneId: airplaySyncMemberIds[0],
              track: prevSyncPlayback.track,
              startSec: resumeSec,
            });
          }
          annotateAirPlaySyncMetadata(cachedZones);
          sendJson(res, 200, {
            ok: true,
            mode: 'airplay',
            airplaySyncMemberIds: [...airplaySyncMemberIds],
            airplaySyncTelemetry: getAirPlaySyncTelemetry(),
            zones: cachedZones,
          });
          return true;
        }

        const mappedAction: 'join' | 'ungroup' | 'group_all' | 'clear' =
          action === 'sync_all' || action === 'group_all'
            ? 'group_all'
            : action === 'sync_clear' || action === 'clear'
              ? 'clear'
              : action === 'ungroup'
                ? 'ungroup'
                : 'join';

        const prevSingleSession =
          activeTrackByCoordinatorId.get(coordinatorId) ||
          activeTrackByCoordinatorId.get(memberId) ||
          Array.from(activeTrackByCoordinatorId.values()).find((s) => !s.pausedByUser) ||
          null;
        const prevSingleTrack = prevSyncPlayback.track || prevSingleSession?.track || null;
        const prevElapsed = prevSyncPlayback.active
          ? getAirPlaySyncElapsedSec()
          : Math.max(0, Math.floor(prevSingleSession?.lastElapsedSec || coordCandidate?.elapsedSec || 0));

        // Ensure a valid partner exists when joining a single Devialet speaker without explicit coordinator
        const fallbackPartnerId =
          coordinatorId ||
          cachedZones.find((z) => z.online && z.kind === 'sonos' && z.id !== memberId)?.id ||
          '';

        const prevMemberIds = [...airplaySyncMemberIds];
        const nextMemberIds =
          mappedAction === 'join'
            ? expandAirPlaySyncGroupJoinMembers(cachedZones, airplaySyncMemberIds, {
                coordinatorId: fallbackPartnerId,
                memberId,
              })
            : computeAirPlaySyncGroupMutation(airplaySyncMemberIds, mappedAction, {
                coordinatorId: fallbackPartnerId,
                memberId,
                validIds: validAirPlayIds,
              });

        // NEVER create a ghost "AirPlay 2 PTP Pregătit" group when no Filmio Music/Radio track is playing!
        if ((mappedAction === 'join' || mappedAction === 'group_all') && nextMemberIds.length >= 2 && !prevSingleTrack) {
          annotateAirPlaySyncMetadata(cachedZones);
          sendJson(res, 400, {
            ok: false,
            error:
              'Pornește mai întâi o piesă sau un post radio din Filmio pentru a sincroniza Devialet Phantom cu Sonos (AirPlay 2 nu preia sunetul extern de pe TV).',
            zones: cachedZones,
          });
          return true;
        }

        airplaySyncMemberIds = nextMemberIds;

        if (mappedAction === 'clear' || nextMemberIds.length < 2) {
          stopAirPlaySyncPlayback(true);
          airplaySyncMemberIds = [];
        } else if (mappedAction === 'ungroup' && memberId) {
          removeAirPlaySyncMember(memberId);
        } else if (prevSingleTrack) {
          // Immediately start / re-sync the live Music or Radio track across ALL AirPlay 2 group members!
          try {
            await playTrackOnHardwareZone({
              zoneId: nextMemberIds[0],
              track: prevSingleTrack,
              startSec: prevSingleTrack.isRadio ? 0 : prevElapsed,
            });
            const afterStart = getAirPlaySyncPlaybackState();
            if (!afterStart.active || afterStart.memberIds.length < 2) {
              throw new Error('Sincronizarea AirPlay 2 nu a confirmat conexiunea pe toate boxele.');
            }
          } catch (syncErr) {
            // Rollback cleanly — NEVER leave Phantom falsely displayed as connected!
            airplaySyncMemberIds = prevMemberIds;
            if (prevMemberIds.length < 2) {
              stopAirPlaySyncPlayback(true);
              airplaySyncMemberIds = [];
            }
            annotateAirPlaySyncMetadata(cachedZones);
            sendJson(res, 502, {
              ok: false,
              error:
                syncErr instanceof Error
                  ? syncErr.message
                  : 'Nu am putut conecta boxa în grupul AirPlay 2 Sync.',
              zones: cachedZones,
            });
            return true;
          }
        }

        annotateAirPlaySyncMetadata(cachedZones);
        sendJson(res, 200, {
          ok: true,
          mode: 'airplay',
          airplaySyncMemberIds: [...airplaySyncMemberIds],
          airplaySyncTelemetry: getAirPlaySyncTelemetry(),
          zones: cachedZones,
        });
        return true;
      }

      let expectedMemberId = '';
      let expectedCoordinatorId = '';
      let nextActiveZoneId: string | undefined;

      if (action === 'ungroup') {
        const memberId = String(body.memberId || '').trim();
        const member = await resolveZoneOrCoordinator(memberId, false);
        if (member.kind !== 'sonos') {
          sendJson(res, 400, { ok: false, error: 'Degruparea este suportată pe zonele Sonos.' });
          return true;
        }
        const wasCoordinatorWithMembers =
          member.isCoordinator && member.groupMemberIds.length > 1;
        const soapResponseXml = await sendSoapAction({
          ip: member.ip,
          port: member.port,
          controlPath: member.avTransportPath,
          serviceUrn: AV_TRANSPORT_URN,
          action: 'BecomeCoordinatorOfStandaloneGroup',
          args: { InstanceID: 0 },
        });
        expectedMemberId = member.id;
        expectedCoordinatorId = member.id;

        if (wasCoordinatorWithMembers) {
          const delegatedCoord = resolveDelegatedSonosCoordinator({
            ungroupedMember: member,
            soapResponseXml,
            zones: cachedZones,
          });
          if (delegatedCoord) {
            nextActiveZoneId = delegatedCoord.id;
            // Migrate QNAP auto-advance / queue session seamlessly to the new coordinator
            const prevSess = activeTrackByCoordinatorId.get(member.id);
            if (prevSess) {
              activeTrackByCoordinatorId.set(delegatedCoord.id, prevSess);
              activeTrackByCoordinatorId.delete(member.id);
            }
            const prevQueue = activeQueueByCoordinatorId.get(member.id);
            if (prevQueue) {
              activeQueueByCoordinatorId.set(delegatedCoord.id, prevQueue);
              activeQueueByCoordinatorId.delete(member.id);
            }
            const prevMode = activeQueueModeByCoordinatorId.get(member.id);
            if (prevMode) {
              activeQueueModeByCoordinatorId.set(delegatedCoord.id, prevMode);
              activeQueueModeByCoordinatorId.delete(member.id);
            }
          }
        }
      } else if (action === 'join') {
        const coordinatorId = String(body.coordinatorId || '').trim();
        const memberId = String(body.memberId || '').trim();
        const coord = await resolveZoneOrCoordinator(coordinatorId, true);
        const member = await resolveZoneOrCoordinator(memberId, false);
        if (coord.kind !== 'sonos' || member.kind !== 'sonos') {
          sendJson(res, 400, { ok: false, error: 'Gruparea multi-room nativă funcționează între zone Sonos.' });
          return true;
        }
        if (coord.id !== member.id) {
          await sendSoapAction({
            ip: member.ip,
            port: member.port,
            controlPath: member.avTransportPath,
            serviceUrn: AV_TRANSPORT_URN,
            action: 'SetAVTransportURI',
            args: {
              InstanceID: 0,
              CurrentURI: `x-rincon:${coord.uuid}`,
              CurrentURIMetaData: '',
            },
          });
          expectedMemberId = member.id;
          expectedCoordinatorId = coord.id;
        }
      } else if (action === 'group_all') {
        const coordinatorId = String(body.coordinatorId || '').trim();
        const coord = await resolveZoneOrCoordinator(coordinatorId, true);
        const hiddenSet = readHiddenZoneIds();
        const otherSonos = cachedZones.filter(
          (z) =>
            z.kind === 'sonos' &&
            z.online &&
            !hiddenSet.has(z.id) &&
            z.id !== coord.id &&
            z.coordinatorId !== coord.id
        );
        await Promise.all(
          otherSonos.map((member) =>
            sendSoapAction({
              ip: member.ip,
              port: member.port,
              controlPath: member.avTransportPath,
              serviceUrn: AV_TRANSPORT_URN,
              action: 'SetAVTransportURI',
              args: {
                InstanceID: 0,
                CurrentURI: `x-rincon:${coord.uuid}`,
                CurrentURIMetaData: '',
              },
            })
          )
        );
        if (otherSonos.length > 0) {
          expectedMemberId = otherSonos[0].id;
          expectedCoordinatorId = coord.id;
        }
      } else {
        sendJson(res, 400, { ok: false, error: `Unsupported group action: ${action}` });
        return true;
      }

      // Sonos S2 (especially portable Wi-Fi speakers like Roam 2) needs ~450ms to propagate
      // ZoneGroupTopology across the household mesh before GetZoneGroupState reflects the new group.
      if (expectedMemberId) {
        await new Promise((r) => setTimeout(r, 450));
      }
      let zones = await discoverAudioZones(true);
      if (expectedMemberId && expectedCoordinatorId) {
        const updated = zones.find((z) => z.id === expectedMemberId);
        if (
          updated &&
          (updated.coordinatorId !== expectedCoordinatorId ||
            (action === 'ungroup' && updated.groupMemberIds.length > 1))
        ) {
          await new Promise((r) => setTimeout(r, 650));
          zones = await discoverAudioZones(true);
        }
      }
      sendJson(res, 200, {
        ok: true,
        zones,
        ...(nextActiveZoneId ? { nextActiveZoneId } : {}),
      });
      return true;
    }

    // 7b. Per-speaker acoustic sync delay calibration (-250ms .. +250ms, persisted on QNAP)
    if (pathname === '/api/audio-zones/sync-offset' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const zoneId = String(body.zoneId || '').trim();
      if (!zoneId) {
        sendJson(res, 400, { ok: false, error: 'Missing zoneId' });
        return true;
      }
      if (cachedZones.length === 0) {
        await discoverAudioZones(false);
      }
      const target = cachedZones.find((z) => z.id === zoneId);
      if (!target) {
        sendJson(res, 404, { ok: false, error: 'Zona audio nu a fost găsită.' });
        return true;
      }
      const offsetMs = clampSpeakerSyncOffsetMs(body.offsetMs);
      saveSyncOffset(zoneId, offsetMs);
      target.syncOffsetMs = offsetMs;

      // If this speaker is actively playing inside an AirPlay 2 PTP sync group, immediately
      // re-anchor the group with the new sample-exact acoustic delay offset!
      const syncState = getAirPlaySyncPlaybackState();
      if (
        syncState.active &&
        !syncState.paused &&
        syncState.track &&
        syncState.memberIds.includes(zoneId)
      ) {
        const resumeSec = syncState.track.isRadio ? 0 : getAirPlaySyncElapsedSec();
        try {
          await playTrackOnHardwareZone({
            zoneId: syncState.memberIds[0],
            track: syncState.track,
            startSec: resumeSec,
          });
        } catch (err) {
          console.warn('[AirPlaySync] Offset apply re-sync warning:', err);
        }
      }

      annotateAirPlaySyncMetadata(cachedZones);
      sendJson(res, 200, {
        ok: true,
        zoneId,
        offsetMs,
        zones: cachedZones,
        airplaySyncTelemetry: getAirPlaySyncTelemetry(),
      });
      return true;
    }

    // 8. Devialet Phantom DOS2 Audio Settings (Night Mode + Input Source Selector: Optical / Bluetooth)
    if (pathname === '/api/audio-zones/devialet-settings' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const zoneId = String(body.zoneId || '').trim();
      const zone = await resolveZoneOrCoordinator(zoneId, false);
      if (zone.kind !== 'devialet') {
        sendJson(res, 400, { ok: false, error: 'Disponibil doar pe Devialet Phantom.' });
        return true;
      }
      if (typeof body.nightMode === 'boolean') {
        await httpRequestText({
          ip: zone.ip,
          port: 80,
          path: '/ipcontrol/v1/systems/current/settings/audio/nightMode',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nightMode: body.nightMode ? 'on' : 'off' }),
        });
        zone.nightMode = body.nightMode;
      }
      if (typeof body.sourceType === 'string' && body.sourceType.trim()) {
        const wanted = body.sourceType.trim().toLowerCase();
        if (wanted !== 'optical' && wanted !== 'bluetooth') {
          sendJson(res, 400, {
            ok: false,
            error: 'Intrare nesuportată (folosește optical sau bluetooth).',
          });
          return true;
        }
        const sourcesRes = await httpRequestText({
          ip: zone.ip,
          port: 80,
          path: '/ipcontrol/v1/groups/current/sources',
          timeoutMs: 3000,
        });
        if (sourcesRes.status !== 200 || !sourcesRes.body.trim().startsWith('{')) {
          sendJson(res, 502, {
            ok: false,
            error: 'Nu am putut citi intrările Devialet Phantom.',
          });
          return true;
        }
        const parsedSources = JSON.parse(sourcesRes.body) as {
          sources?: Array<{ sourceId?: string; type?: string }>;
        };
        const match = (parsedSources.sources || []).find((s) => {
          const t = String(s.type || '').toLowerCase();
          return wanted === 'optical'
            ? t === 'optical' || t === 'opticaljack' || t.startsWith('optical')
            : t === 'bluetooth';
        });
        if (!match?.sourceId) {
          sendJson(res, 404, {
            ok: false,
            error: `Intrarea ${wanted} nu este disponibilă pe acest Phantom.`,
          });
          return true;
        }
        const actRes = await httpRequestText({
          ip: zone.ip,
          port: 80,
          path: `/ipcontrol/v1/groups/current/sources/${encodeURIComponent(match.sourceId)}/playback/play`,
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
          timeoutMs: 4000,
        });
        if (actRes.status < 200 || actRes.status >= 300) {
          sendJson(res, 502, {
            ok: false,
            error: `Devialet a respins comutarea pe ${wanted} (HTTP ${actRes.status}).`,
          });
          return true;
        }
        zone.devialetSourceType = String(match.type || wanted).toLowerCase();
        zone.transportState = 'PLAYING';
      }
      sendJson(res, 200, { ok: true, zone });
      return true;
    }

    // 9. Add/Remove manual LAN speaker IP (e.g. pin Devialet Phantom 108 dB IP)
    if (pathname === '/api/audio-zones/manual' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const ip = String(body.ip || '').trim();
      const remove = Boolean(body.remove);
      if (!isValidPrivateLanIpv4(ip)) {
        sendJson(res, 400, {
          ok: false,
          error: 'Introduceți o adresă IP locală validă (ex. 192.168.2.xxx).',
        });
        return true;
      }
      const existing = readManualZones().filter((r) => r.ip !== ip);
      if (!remove) {
        const kindRaw = String(body.kind || 'devialet').toLowerCase();
        const kind: AudioZoneKind =
          kindRaw === 'sonos' || kindRaw === 'upnp' ? kindRaw : 'devialet';
        const name = String(body.name || (kind === 'devialet' ? 'Devialet 108 dB' : 'Speaker')).trim().slice(0, 48);
        existing.push({ ip, name, kind });
      }
      saveManualZones(existing);
      const zones = await discoverAudioZones(true);
      sendJson(res, 200, { ok: true, zones });
      return true;
    }

    // 10. Hide / Restore an unwanted speaker from the Audio Zones drawer (persisted on QNAP across all devices)
    if (pathname === '/api/audio-zones/hidden' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const zoneId = String(body.zoneId || '').trim();
      const hidden = Boolean(body.hidden);
      const removeManualIp = String(body.removeManualIp || '').trim();
      if (!zoneId) {
        sendJson(res, 400, { ok: false, error: 'Missing zoneId' });
        return true;
      }
      const nextHidden = new Set(readHiddenZoneIds());
      if (hidden) {
        nextHidden.add(zoneId);
        if (removeManualIp && isValidPrivateLanIpv4(removeManualIp)) {
          const remainingManual = readManualZones().filter((r) => r.ip !== removeManualIp);
          saveManualZones(remainingManual);
        }
        if (airplaySyncMemberIds.includes(zoneId)) {
          airplaySyncMemberIds = airplaySyncMemberIds.filter((id) => id !== zoneId);
          if (airplaySyncMemberIds.length < 2) airplaySyncMemberIds = [];
          try {
            removeAirPlaySyncMember(zoneId);
          } catch {
            // ignore
          }
        }
      } else {
        nextHidden.delete(zoneId);
      }
      saveHiddenZoneIds(nextHidden);
      if (cachedZones.length === 0) {
        await discoverAudioZones(false);
      }
      annotateAirPlaySyncMetadata(cachedZones);
      sendJson(res, 200, {
        ok: true,
        zoneId,
        hidden,
        hiddenZoneIds: Array.from(nextHidden),
        zones: cachedZones,
      });
      return true;
    }

    sendJson(res, 404, { ok: false, error: 'Unknown audio-zones endpoint' });
    return true;
  } catch (err) {
    console.error('[AudioZones] Error:', err);
    if (!res.headersSent) {
      sendJson(res, 500, {
        ok: false,
        error: err instanceof Error ? err.message : 'Audio zone error',
      });
    } else if (!res.writableEnded) {
      res.end();
    }
    return true;
  }
}
