/**
 * Pure protocol helpers for Filmio Hi-Fi Core (Sonos UPnP/SOAP, Devialet DOS2/UPnP, Signal Path).
 * Zero network or filesystem side effects so every parser/builder is 100% unit-testable.
 */

export type AudioZoneKind = 'sonos' | 'devialet' | 'upnp';

export type SignalPathGrade = 'lossless' | 'enhanced' | 'high_quality';

export interface SignalPathStage {
  label: string;
  detail: string;
  kind: 'source' | 'dsp' | 'transport' | 'output';
  grade: SignalPathGrade;
}

export interface SignalPathSummary {
  grade: SignalPathGrade;
  headline: string;
  formatBadge: string;
  stages: SignalPathStage[];
}

export interface SonosTopologyMember {
  uuid: string;
  ip: string;
  port: number;
  zoneName: string;
  invisible: boolean;
  isSatellite: boolean;
  channelMap: string;
  softwareVersion: string;
  swGen: number;
}

export interface SonosTopologyGroup {
  groupId: string;
  coordinatorUuid: string;
  members: SonosTopologyMember[];
}

export interface AudioTrackDescriptor {
  id?: string;
  title: string;
  artist?: string;
  album?: string;
  cover?: string;
  durationSec?: number;
  isRadio?: boolean;
  codec?: string;
  sampleRateHz?: number;
  bitDepth?: number;
  bitrateKbps?: number;
  sourceLabel?: string;
}

export interface AudioZoneCapabilities {
  kind: AudioZoneKind;
  name: string;
  model: string;
  maxSampleRateHz: number;
  maxBitDepth: number;
}

export interface AudioZoneTrackSnapshot {
  id?: string;
  title: string;
  artist: string;
  album: string;
  cover?: string;
  durationSec: number;
  isRadio?: boolean;
  videoId?: string;
  fullAudioUrl?: string;
  streamUrl?: string;
  codec?: string;
  sampleRateHz?: number;
  bitDepth?: number;
  bitrateKbps?: number;
  sourceLabel?: string;
}

export interface AudioZoneInfo {
  id: string;
  uuid: string;
  kind: AudioZoneKind;
  name: string;
  model: string;
  subtitle: string;
  ip: string;
  port: number;
  online: boolean;
  isManual?: boolean;
  groupId: string;
  coordinatorId: string;
  isCoordinator: boolean;
  groupMemberIds: string[];
  satellites: string[];
  volume: number;
  muted: boolean;
  transportState: 'PLAYING' | 'PAUSED' | 'STOPPED' | 'TRANSITIONING' | 'UNKNOWN';
  elapsedSec: number;
  durationSec: number;
  maxSampleRateHz: number;
  maxBitDepth: number;
  supportsGrouping: boolean;
  supportsAirPlaySync?: boolean;
  airplaySyncGrouped?: boolean;
  airplaySyncMemberIds?: string[];
  supportsNightMode?: boolean;
  nightMode?: boolean;
  devialetSourceType?: string;
  avTransportPath: string;
  renderingControlPath: string;
  currentTrack?: AudioZoneTrackSnapshot | null;
  signalPath?: SignalPathSummary | null;
}

/**
 * Strictly validates that an IPv4 string belongs to a private RFC1918 LAN subnet.
 * Blocks loopback (127.x), link-local/cloud metadata (169.254.x), 0.x, multicast, and public IPs.
 */
export function isValidPrivateLanIpv4(rawIp: string): boolean {
  const ip = String(rawIp || '').trim();
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!match) return false;
  const octets = match.slice(1).map((n) => Number(n));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = octets;
  if (a === 192 && b === 168) return true;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

export function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function unescapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export function formatHhMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseHhMmSs(raw?: string | null): number {
  const txt = String(raw || '').trim();
  if (!txt || txt === 'NOT_IMPLEMENTED' || txt === '0:00:00') return 0;
  const parts = txt.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
  return Math.round(parts[0] || 0);
}

/**
 * Parses Sonos ZoneGroupTopology#GetZoneGroupState XML response (including XML-escaped inner payload).
 * Separates visible zone coordinators/members from bonded home-theater satellites (Sub, Surround Five/One).
 */
export function parseSonosZoneGroupStateXml(soapXml: string): SonosTopologyGroup[] {
  const innerMatch = /<ZoneGroupState>([\s\S]*?)<\/ZoneGroupState>/i.exec(soapXml);
  const decoded = innerMatch ? unescapeXml(innerMatch[1]) : unescapeXml(soapXml);

  const groups: SonosTopologyGroup[] = [];
  const groupRe = /<ZoneGroup\s+([^>]+)>([\s\S]*?)<\/ZoneGroup>/gi;
  let gm: RegExpExecArray | null;

  while ((gm = groupRe.exec(decoded)) !== null) {
    const groupAttrs = gm[1] || '';
    const groupBody = gm[2] || '';
    const coordinatorUuid = extractXmlAttr(groupAttrs, 'Coordinator');
    const groupId = extractXmlAttr(groupAttrs, 'ID') || coordinatorUuid;
    const members: SonosTopologyMember[] = [];

    const memberRe = /<(ZoneGroupMember|Satellite)\s+([^>]+?)(?:\/>|>)/gi;
    let mm: RegExpExecArray | null;
    while ((mm = memberRe.exec(groupBody)) !== null) {
      const tagName = mm[1];
      const attrs = mm[2] || '';
      const uuid = extractXmlAttr(attrs, 'UUID');
      const location = extractXmlAttr(attrs, 'Location');
      const zoneName = extractXmlAttr(attrs, 'ZoneName') || 'Sonos';
      const invisible = extractXmlAttr(attrs, 'Invisible') === '1';
      const channelMap = extractXmlAttr(attrs, 'HTSatChanMapSet');
      const softwareVersion = extractXmlAttr(attrs, 'SoftwareVersion');
      const swGen = Number(extractXmlAttr(attrs, 'SWGen') || '2') || 2;
      const locMatch = /^https?:\/\/([^:/]+)(?::(\d+))?/i.exec(location);
      const ip = locMatch?.[1] || '';
      const port = Number(locMatch?.[2] || 1400) || 1400;

      if (!uuid || !isValidPrivateLanIpv4(ip)) continue;
      if (members.some((existing) => existing.uuid === uuid)) continue;

      members.push({
        uuid,
        ip,
        port,
        zoneName,
        invisible,
        isSatellite: tagName.toLowerCase() === 'satellite' || invisible,
        channelMap,
        softwareVersion,
        swGen,
      });
    }

    if (members.length > 0 && coordinatorUuid) {
      groups.push({ groupId, coordinatorUuid, members });
    }
  }

  return groups;
}

function extractXmlAttr(attrs: string, name: string): string {
  const re = new RegExp(`\\b${name}="([^"]*)"`, 'i');
  const m = re.exec(attrs);
  return m ? unescapeXml(m[1]).trim() : '';
}

export function extractSoapTagValue(xml: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = re.exec(xml);
  return m ? unescapeXml(m[1]).trim() : '';
}

export function buildSoapEnvelope(
  serviceUrn: string,
  action: string,
  params: Record<string, string | number>
): string {
  const bodyFields = Object.entries(params)
    .map(([k, v]) => `<${k}>${escapeXml(String(v))}</${k}>`)
    .join('');
  return (
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">` +
    `<s:Body><u:${action} xmlns:u="${serviceUrn}">${bodyFields}</u:${action}></s:Body>` +
    `</s:Envelope>`
  );
}

export function buildDidlLiteMetadata(params: {
  uri: string;
  mimeType: string;
  title: string;
  artist?: string;
  album?: string;
  cover?: string;
  durationSec?: number;
  isRadio?: boolean;
}): string {
  const title = escapeXml(params.title || 'Filmio Hi-Fi');
  const artist = escapeXml(params.artist || 'Filmio');
  const album = escapeXml(params.album || 'Filmio Hi-Fi');
  const coverTag = params.cover
    ? `<upnp:albumArtURI>${escapeXml(params.cover)}</upnp:albumArtURI>`
    : '';
  const upnpClass = params.isRadio
    ? 'object.item.audioItem.audioBroadcast'
    : 'object.item.audioItem.musicTrack';
  const durationAttr =
    !params.isRadio && params.durationSec && params.durationSec > 0
      ? ` duration="${formatHhMmSs(params.durationSec)}"`
      : '';
  const protoInfo = `http-get:*:${params.mimeType}:*`;

  return (
    `<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" ` +
    `xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" ` +
    `xmlns:r="urn:schemas-rinconnetworks-com:metadata-1-0/" ` +
    `xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/">` +
    `<item id="filmio-1" parentID="0" restricted="true">` +
    `<dc:title>${title}</dc:title>` +
    `<dc:creator>${artist}</dc:creator>` +
    `<upnp:artist>${artist}</upnp:artist>` +
    `<upnp:album>${album}</upnp:album>` +
    coverTag +
    `<upnp:class>${upnpClass}</upnp:class>` +
    `<res protocolInfo="${escapeXml(protoInfo)}"${durationAttr}>${escapeXml(params.uri)}</res>` +
    `</item>` +
    `</DIDL-Lite>`
  );
}

/**
 * Builds an honest, audiophile-accurate Roon-style Signal Path for a track + target hardware zone.
 */
export function buildSignalPath(
  track: AudioTrackDescriptor,
  zone: AudioZoneCapabilities
): SignalPathSummary {
  const codecRaw = String(track.codec || (track.isRadio ? 'MP3/AAC' : 'AAC-LC')).toUpperCase();
  const isLosslessCodec = /\b(FLAC|ALAC|WAV|PCM|LPCM|AIFF|DSD)\b/.test(codecRaw);
  const sampleRateHz =
    track.sampleRateHz && track.sampleRateHz > 0
      ? track.sampleRateHz
      : isLosslessCodec
        ? 44100
        : 44100;
  const bitDepth =
    track.bitDepth && track.bitDepth > 0 ? track.bitDepth : isLosslessCodec ? 16 : 16;
  const sampleRateKhz =
    sampleRateHz % 1000 === 0
      ? `${sampleRateHz / 1000} kHz`
      : `${(sampleRateHz / 1000).toFixed(1)} kHz`;

  const needsDownsample =
    isLosslessCodec &&
    (sampleRateHz > zone.maxSampleRateHz || bitDepth > zone.maxBitDepth);

  const sourceGrade: SignalPathGrade = isLosslessCodec ? 'lossless' : 'high_quality';
  const overallGrade: SignalPathGrade = !isLosslessCodec
    ? 'high_quality'
    : needsDownsample
      ? 'enhanced'
      : 'lossless';

  const sourceDetail = track.isRadio
    ? `${track.sourceLabel || 'Radio Live'} · ${codecRaw}${track.bitrateKbps ? ` ${track.bitrateKbps} kbps` : ''}`
    : isLosslessCodec
      ? `${codecRaw} ${sampleRateKhz} ${bitDepth}-bit${track.sourceLabel ? ` · ${track.sourceLabel}` : ''}`
      : `${codecRaw} ${sampleRateKhz} · ${track.bitrateKbps ? `${track.bitrateKbps} kbps · ` : ''}${track.sourceLabel || 'Filmio Stream'}`;

  const stages: SignalPathStage[] = [
    {
      label: 'Sursă audio',
      detail: sourceDetail,
      kind: 'source',
      grade: sourceGrade,
    },
  ];

  if (needsDownsample) {
    const outKhz =
      zone.maxSampleRateHz % 1000 === 0
        ? `${zone.maxSampleRateHz / 1000} kHz`
        : `${(zone.maxSampleRateHz / 1000).toFixed(1)} kHz`;
    stages.push({
      label: 'Conversie DSP (QNAP)',
      detail: `${sampleRateKhz} ${bitDepth}-bit → ${outKhz} ${zone.maxBitDepth}-bit FLAC`,
      kind: 'dsp',
      grade: 'enhanced',
    });
  }

  stages.push({
    label: 'Transport LAN',
    detail:
      zone.kind === 'devialet'
        ? 'QNAP Core → UPnP/DOS2 LAN Direct'
        : zone.kind === 'sonos'
          ? 'QNAP Core → Sonos S2 LAN Direct'
          : 'QNAP Core → UPnP MediaRenderer',
    kind: 'transport',
    grade: overallGrade,
  });

  stages.push({
    label: 'Ieșire audio',
    detail: `${zone.name} (${zone.model})`,
    kind: 'output',
    grade: overallGrade,
  });

  const headline =
    overallGrade === 'lossless'
      ? 'Lossless Bit-Perfect'
      : overallGrade === 'enhanced'
        ? 'Enhanced Lossless'
        : 'High Quality Direct';

  const formatBadge = track.isRadio
    ? `LIVE · ${codecRaw}`
    : isLosslessCodec
      ? `${codecRaw} ${bitDepth}/${Math.round(sampleRateHz / 1000)}`
      : `${codecRaw} ${sampleRateKhz}`;

  return {
    grade: overallGrade,
    headline,
    formatBadge,
    stages,
  };
}

export interface AutoAdvanceCheckInput {
  liveTransportState: AudioZoneInfo['transportState'];
  isRadio?: boolean;
  pausedByUser: boolean;
  advancing: boolean;
  sawPlaying: boolean;
  startedAt: number;
  nowMs: number;
  lastElapsedSec: number;
  lastDurationSec: number;
  queueLength: number;
  consecutiveErrors: number;
}

/**
 * Determines whether QNAP Roon Core should automatically advance a hardware zone (Sonos / Devialet)
 * to the next track in its queue. Prevents premature advances during startup buffering or user pauses.
 */
export function shouldAutoAdvanceZone(input: AutoAdvanceCheckInput): boolean {
  if (input.isRadio) return false;
  if (input.pausedByUser) return false;
  if (input.advancing) return false;
  if (input.queueLength <= 0) return false;
  if (input.consecutiveErrors >= 3) return false;
  if (input.liveTransportState !== 'STOPPED') return false;

  const sinceStartMs = input.nowMs - input.startedAt;
  if (sinceStartMs < 6000) return false;

  // Natural EOF on Sonos S2: speaker was actively PLAYING and transitioned cleanly to STOPPED
  if (input.sawPlaying) return true;

  // Fallback: track duration already elapsed and speaker is now STOPPED
  if (input.lastDurationSec > 10 && input.lastElapsedSec >= input.lastDurationSec - 8) {
    return true;
  }

  return false;
}

/**
 * Selects the next track in a coordinator's queue for continuous track-after-track playback.
 * Supports Repeat-1, Shuffle (avoids immediate repeat when queue > 1), and sequential wrap-around.
 */
export function pickNextQueueTrack<T extends { id?: string; title: string; artist?: string }>(
  queue: T[],
  currentTrack: T | null | undefined,
  options?: { repeat?: boolean; shuffle?: boolean; randomFn?: () => number }
): T | null {
  if (!Array.isArray(queue) || queue.length === 0) return null;

  if (options?.repeat && currentTrack) {
    return currentTrack;
  }

  const curIdx = currentTrack
    ? queue.findIndex(
        (t) =>
          (t.id && currentTrack.id && t.id === currentTrack.id) ||
          (t.title === currentTrack.title && (t.artist || '') === (currentTrack.artist || ''))
      )
    : -1;

  if (options?.shuffle && queue.length > 1) {
    const candidates =
      curIdx >= 0 ? queue.filter((_, idx) => idx !== curIdx) : queue;
    const rnd = options.randomFn ? options.randomFn() : Math.random();
    const clamped = Math.max(0, Math.min(0.999999, rnd));
    return candidates[Math.floor(clamped * candidates.length)] || candidates[0];
  }

  if (curIdx < 0) return queue[0];
  return queue[(curIdx + 1) % queue.length] || queue[0];
}

export interface ZoneVolumeMutation {
  volume: number;
  muted: boolean;
  shouldUnmute: boolean;
}

/**
 * Computes the next volume & mute state for a hardware audio zone (Sonos / Devialet).
 * Raising volume above 0 always unmutes a muted zone so sliders never snap back to 0%,
 * while dragging down to 0% sets volume=0 without locking mute=true.
 */
export function computeZoneVolumeUpdate(
  requestedVolume: number,
  currentlyMuted: boolean
): ZoneVolumeMutation {
  const safe = Number.isFinite(requestedVolume) ? requestedVolume : 0;
  const volume = Math.max(0, Math.min(100, Math.round(safe)));
  const shouldUnmute = volume > 0 && currentlyMuted;
  const muted = volume > 0 ? false : currentlyMuted;
  return { volume, muted, shouldUnmute };
}

/**
 * Resolves the authoritative Sonos coordinator to group other Sonos rooms into.
 * Critical rule: NEVER let a selected-but-STOPPED room (e.g., Roam 2) hijack grouping
 * away from an actively PLAYING room (e.g., Living Room Sonos Arc playing LG TV HDMI eARC).
 */
export function resolveSonosGroupHost(
  zones: readonly AudioZoneInfo[],
  activeZoneId?: string | null
): AudioZoneInfo | null {
  const onlineSonos = zones.filter((z) => z.kind === 'sonos' && z.online);
  if (onlineSonos.length === 0) return null;

  const byId = new Map<string, AudioZoneInfo>();
  for (const z of onlineSonos) byId.set(z.id, z);

  const toCoordinator = (zone: AudioZoneInfo): AudioZoneInfo => {
    const coord = byId.get(zone.coordinatorId);
    return coord && coord.online ? coord : zone;
  };

  // Deduplicated coordinators
  const coordMap = new Map<string, AudioZoneInfo>();
  for (const z of onlineSonos) {
    const c = toCoordinator(z);
    if (!coordMap.has(c.id)) coordMap.set(c.id, c);
  }
  const coordinators = Array.from(coordMap.values());

  const activeZone = activeZoneId ? byId.get(activeZoneId) || null : null;
  const activeCoord = activeZone ? toCoordinator(activeZone) : null;

  // 1. If the user's currently selected Sonos zone's coordinator is actively PLAYING, honor it
  if (activeCoord && activeCoord.transportState === 'PLAYING') {
    return activeCoord;
  }

  // 2. Otherwise, ALWAYS prefer an actively PLAYING Sonos coordinator (e.g., TV HDMI eARC on Sonos Arc)
  const playingCoords = coordinators.filter((c) => c.transportState === 'PLAYING');
  if (playingCoords.length > 0) {
    playingCoords.sort((a, b) => {
      // Prefer existing multi-room group coordinator first
      const grpDiff = (b.groupMemberIds?.length || 1) - (a.groupMemberIds?.length || 1);
      if (grpDiff !== 0) return grpDiff;
      // Prefer home-theater soundbar (Arc / Beam / Playbar / Playbase / Ray) playing TV audio
      const htRe = /\b(arc|beam|playbar|playbase|ray)\b/i;
      const aHt = htRe.test(`${a.model} ${a.subtitle}`) ? 1 : 0;
      const bHt = htRe.test(`${b.model} ${b.subtitle}`) ? 1 : 0;
      if (bHt !== aHt) return bHt - aHt;
      return 0;
    });
    return playingCoords[0];
  }

  // 3. No Sonos is playing -> honor selected Sonos zone's coordinator
  if (activeCoord) return activeCoord;

  // 4. Fallback to first available Sonos coordinator
  return coordinators[0] || onlineSonos[0];
}

/**
 * Returns true if a live radio stream URL or HTTP Content-Type is an HLS playlist (.m3u8),
 * which hardware UPnP/Sonos renderers cannot decode directly without FFmpeg audio piping.
 */
export function isHlsRadioStreamUrl(url: string, contentType?: string | null): boolean {
  const cleanUrl = String(url || '').trim();
  const cleanCt = String(contentType || '').toLowerCase();
  if (/\.m3u8(?:$|\?|#)/i.test(cleanUrl)) return true;
  if (cleanCt.includes('mpegurl') || cleanCt.includes('x-mpegurl')) return true;
  return false;
}

/**
 * Maps a raw Devialet DOS2 source type identifier to a clean UI badge label.
 */
export function formatDevialetSourceLabel(sourceType?: string | null): string | null {
  const raw = String(sourceType || '').trim().toLowerCase();
  if (!raw) return null;
  if (raw === 'optical' || raw === 'opticaljack' || raw.startsWith('optical')) return 'Optical';
  if (raw === 'bluetooth') return 'Bluetooth';
  if (raw === 'upnp') return 'UPnP Hi-Fi';
  if (raw === 'airplay2' || raw === 'airplay') return 'AirPlay 2';
  if (raw === 'spotifyconnect') return 'Spotify';
  if (raw === 'tidalconnect') return 'TIDAL';
  if (raw === 'qobuzconnect') return 'Qobuz';
  if (raw === 'raat') return 'Roon';
  if (raw === 'chromecast') return 'Cast';
  return null;
}

/**
 * Pure state machine for cross-brand AirPlay 2 Sync Group membership (e.g. Devialet Phantom + Sonos).
 * Automatically deduplicates, filters offline/invalid IDs, and dissolves any group with < 2 members.
 */
export function computeAirPlaySyncGroupMutation(
  currentMemberIds: readonly string[],
  action: 'join' | 'ungroup' | 'group_all' | 'clear',
  params: {
    coordinatorId?: string;
    memberId?: string;
    validIds: readonly string[];
  }
): string[] {
  const validSet = new Set(params.validIds.filter(Boolean));
  const cleanCurrent = Array.from(new Set(currentMemberIds.filter((id) => validSet.has(id))));

  if (action === 'clear') return [];

  if (action === 'group_all') {
    const all = Array.from(validSet);
    return all.length >= 2 ? all : [];
  }

  if (action === 'ungroup') {
    const next = cleanCurrent.filter((id) => id !== params.memberId);
    return next.length >= 2 ? next : [];
  }

  // action === 'join'
  const next = [...cleanCurrent];
  const pushUnique = (id?: string) => {
    if (id && validSet.has(id) && !next.includes(id)) {
      next.push(id);
    }
  };
  pushUnique(params.coordinatorId);
  pushUnique(params.memberId);
  return next.length >= 2 ? next : [];
}

/**
 * Builds an honest Signal Path description for synchronized AirPlay 2 PTP multi-room playback
 * across mixed hardware brands (Devialet Phantom + Sonos).
 */
export function buildAirPlaySyncSignalPath(
  track: AudioTrackDescriptor,
  memberNames: readonly string[]
): SignalPathSummary {
  const isRadio = Boolean(track.isRadio);
  const rawCodec = String(track.codec || (isRadio ? 'MP3/AAC' : 'FLAC')).toUpperCase();
  const sampleRateHz = track.sampleRateHz || 44100;
  const bitDepth = track.bitDepth || 16;
  const khz =
    sampleRateHz % 1000 === 0
      ? `${sampleRateHz / 1000} kHz`
      : `${(sampleRateHz / 1000).toFixed(1)} kHz`;

  const sourceDetail = isRadio
    ? `Radio Live · ${rawCodec}`
    : `${rawCodec} ${khz} ${bitDepth}-bit${track.sourceLabel ? ` · ${track.sourceLabel}` : ''}`;

  const outputNames =
    memberNames.length > 0 ? memberNames.join(' + ') : 'Grup AirPlay 2 Multi-Room';

  return {
    grade: 'enhanced',
    headline: 'AirPlay 2 Multi-Room Sync',
    formatBadge: 'ALAC 16/44.1 · PTP',
    stages: [
      {
        label: 'Sursă audio',
        detail: sourceDetail,
        kind: 'source',
        grade: !isRadio && /\b(FLAC|ALAC|WAV|PCM)\b/.test(rawCodec) ? 'lossless' : 'high_quality',
      },
      {
        label: 'Sincronizare LAN',
        detail: 'QNAP Core → AirPlay 2 ALAC · Ceas PTP IEEE 1588',
        kind: 'transport',
        grade: 'enhanced',
      },
      {
        label: 'Ieșire sincronizată',
        detail: outputNames,
        kind: 'output',
        grade: 'enhanced',
      },
    ],
  };
}

export function normalizeClientIp(raw: string | undefined | null): string {
  const first = String(raw || '').split(',')[0].trim();
  if (!first) return '';
  return first.replace(/^::ffff:/i, '');
}

/**
 * Determines whether an HTTP request originates from the SAME physical Home LAN as QNAP
 * (where Sonos & Devialet Phantom speakers live), strictly blocking Office Wi-Fi, 4G/5G,
 * Tailscale VPN (100.64.0.0/10), and foreign subnets from listing or playing on home speakers.
 */
export function isClientOnHomeAudioLan(params: {
  socketRemoteAddress?: string | null;
  cfConnectingIp?: string | null;
  xForwardedFor?: string | null;
  cfRay?: string | null;
  qnapLanIp: string;
  qnapPublicWanIp?: string | null;
}): boolean {
  const qnapLan = normalizeClientIp(params.qnapLanIp);
  const qnapWan = normalizeClientIp(params.qnapPublicWanIp);
  const lanPrefix = /^\d+\.\d+\.\d+\./.exec(qnapLan)?.[0] || '';

  const cfIp = normalizeClientIp(params.cfConnectingIp);
  const xffIp = normalizeClientIp(params.xForwardedFor);
  const sockIp = normalizeClientIp(params.socketRemoteAddress);
  const isProxiedByTunnel = Boolean(cfIp || params.cfRay || xffIp);

  const effectiveIp = cfIp || xffIp || sockIp;
  if (!effectiveIp) return false;

  // Tailscale CGNAT (100.64.0.0/10) is ALWAYS a remote VPN hop, never the home speaker LAN
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(effectiveIp)) {
    return false;
  }

  // Direct unproxied connection on QNAP loopback or exact same /24 Home LAN subnet (e.g. 192.168.2.x)
  if (!isProxiedByTunnel) {
    if (effectiveIp === '127.0.0.1' || effectiveIp === '::1') return true;
    if (lanPrefix && effectiveIp.startsWith(lanPrefix)) return true;
  }

  // Proxied / Hairpin connection (`https://filmio.my` -> `stream.filmio.my` / Cloudflare Tunnel):
  // ONLY allow when the real external IP matches QNAP's own Home WAN IP (or router hairpin LAN IP).
  if (lanPrefix && effectiveIp.startsWith(lanPrefix)) {
    return true;
  }
  if (qnapWan && effectiveIp === qnapWan) {
    return true;
  }

  return false;
}
