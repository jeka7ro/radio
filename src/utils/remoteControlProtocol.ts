/**
 * Shared protocol & pure state helpers for Filmio Super Smart Remote (`/remote`).
 * Used by QNAP SSE server (`server/remoteControlServer.ts`), Netlify fallback,
 * TV receiver (`useFilmioRemoteReceiver.ts`), and `/remote` controller UI.
 */

import type { WatchSyncAnchor } from './watchSyncEngine.ts';

export type RemoteDeviceKind = 'tv' | 'tablet' | 'phone' | 'desktop';
export type RemotePlaybackMode = 'vod' | 'live_tv' | 'radio' | 'music' | 'idle';

export interface RemoteSubtitleOption {
  id: string;
  kind: 'mkv' | 'online';
  langCode: string;
  label: string;
  active: boolean;
  mkvIndex?: number;
}

export interface RemoteAudioOption {
  id: number;
  name: string;
  active: boolean;
}

export interface RemoteServerOption {
  id: string;
  label: string;
  active: boolean;
}

export interface RemoteTorrentOption {
  id: number;
  title: string;
  quality?: string;
  size?: string;
  seeders?: number;
  active: boolean;
}

export interface RemoteEpisodeOption {
  season: number;
  episode: number;
  title?: string;
  thumbnail?: string;
  overview?: string;
  released?: string;
  unreleased?: boolean;
  watched?: boolean;
  progressPct?: number;
}

export interface RemoteVodState {
  id: string;
  imdbId?: string;
  kpId?: string;
  iedemFid?: number;
  name: string;
  nameOriginal?: string;
  country?: string;
  type: 'movie' | 'series';
  poster?: string;
  backdrop?: string;
  year?: string;
  season?: number;
  episode?: number;
  availableSeasons?: number[];
  episodesInSeason?: RemoteEpisodeOption[];
  releasedCount?: number;
  totalCount?: number;
  currentTime: number;
  duration: number;
  paused: boolean;
  muted: boolean;
  volume: number;
  isLoading?: boolean;
  qualityBadge?: string;
  activeServer?: string;
  serverOptions?: RemoteServerOption[];
  torrents?: RemoteTorrentOption[];
  activeAudioId?: number;
  activeAudioLabel?: string;
  audioTracks?: RemoteAudioOption[];
  activeSubId?: string | null;
  activeSubLabel?: string;
  subFontPx?: number;
  subOffsetSec?: number;
  subtitleTracks?: RemoteSubtitleOption[];
  hasSkipIntro?: boolean;
  skipIntroLabel?: string;
  hasPrevEpisode?: boolean;
  hasNextEpisode?: boolean;
}

export interface RemoteLiveTvState {
  id: string;
  name: string;
  logo?: string;
  group?: string;
  url?: string;
  countryCode?: string;
  tvgId?: string;
  epgTitle?: string;
  epgStart?: number;
  epgEnd?: number;
  epgNext?: string;
  epgNextStart?: number;
  paused?: boolean;
  muted?: boolean;
  qualityBadge?: string;
  archiveProgram?: {
    title: string;
    start: number;
    stop: number;
  } | null;
}

export interface RemoteRadioState {
  stationuuid: string;
  name: string;
  streamUrl?: string;
  favicon?: string;
  country?: string;
  nowPlaying?: string;
  trackTitle?: string;
  trackArtist?: string;
  album?: string;
  artwork?: string;
  artistAvatarUrl?: string;
  paused?: boolean;
  zoneName?: string;
  qualityBadge?: string;
}

export interface RemoteMusicState {
  id: string;
  title: string;
  artist: string;
  album?: string;
  artwork?: string;
  currentTime?: number;
  duration?: number;
  paused?: boolean;
  zoneName?: string;
  qualityBadge?: string;
}

export interface RemoteDeviceState {
  deviceId: string;
  deviceName: string;
  deviceType: RemoteDeviceKind;
  profileId: string;
  profileName: string;
  updatedAt: number;
  appOrigin?: string;
  mode: RemotePlaybackMode;
  section?: string;
  vod?: RemoteVodState | null;
  liveTv?: RemoteLiveTvState | null;
  radio?: RemoteRadioState | null;
  music?: RemoteMusicState | null;
  syncAnchor?: WatchSyncAnchor | null;
}

export interface RemoteSyncTickEvent {
  profileId: string;
  deviceId: string;
  mode: RemotePlaybackMode;
  syncAnchor: WatchSyncAnchor;
  serverTime: number;
}

export type RemoteCommandType =
  | 'play_pause'
  | 'play'
  | 'pause'
  | 'stop'
  | 'close_player'
  | 'seek_to'
  | 'seek_by'
  | 'volume_set'
  | 'volume_delta'
  | 'mute_toggle'
  | 'skip_intro'
  | 'what_did_they_say'
  | 'next_episode'
  | 'prev_episode'
  | 'select_episode'
  | 'select_subtitle'
  | 'sub_font_delta'
  | 'sub_offset_delta'
  | 'sub_offset_reset'
  | 'sub_snap_now'
  | 'select_audio'
  | 'cycle_audio'
  | 'select_server'
  | 'select_torrent'
  | 'cycle_fit'
  | 'open_vod'
  | 'play_youtube'
  | 'play_tv_channel'
  | 'tv_channel_step'
  | 'play_radio_station'
  | 'stop_radio'
  | 'play_music_track'
  | 'music_transport'
  | 'navigate_section'
  | 'dpad'
  | 'text_input'
  | 'switch_profile'
  | 'select_audio_zone';

export interface RemoteCommand {
  cmdId: string;
  profileId: string;
  targetDeviceId: string;
  fromDeviceName?: string;
  createdAt: number;
  type: RemoteCommandType;
  payload?: Record<string, unknown>;
}

export interface RemoteProfileSummary {
  profileId: string;
  profileName: string;
  deviceCount: number;
  playingCount: number;
  primaryDeviceName?: string;
  primaryTitle?: string;
}

export const REMOTE_DEVICE_TTL_MS = 95_000;
export const REMOTE_COMMAND_TTL_MS = 25_000;

export function sanitizeRemoteId(raw: unknown, fallback = 'p1', maxLen = 64): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
  return cleaned || fallback;
}

export function inferRemoteDeviceKind(deviceName: string, userAgent = ''): RemoteDeviceKind {
  const hay = `${deviceName} ${userAgent}`.toLowerCase();
  if (
    /\b(lg|webos|web0s|tizen|samsung\s*tv|sony\s*bravia|bravia|smart\s*tv|android\s*tv|apple\s*tv|tv\s*box|fire\s*tv|shield|hisense|philips\s*tv|tcl|chromecast|msx|netcast|vidaa)\b/.test(
      hay
    )
  ) {
    return 'tv';
  }
  if (/\b(ipad|tablet|tab\s*s|galaxy\s*tab)\b/.test(hay)) {
    return 'tablet';
  }
  if (/\b(iphone|android\s*mobile|mobile|phone|pixel|galaxy\s*s|xiaomi|redmi|oneplus)\b/.test(hay)) {
    return 'phone';
  }
  return 'desktop';
}

export function resolveFriendlyRemoteDeviceName(
  baseName: string,
  userAgent = ''
): string {
  const ua = String(userAgent || '');
  const cleanBase = String(baseName || '').trim();
  if (/Web0S|webOS|NetCast|LGE/i.test(ua)) return 'LG Smart TV';
  if (/Tizen|SMART-TV|Samsung/i.test(ua)) return 'Samsung Smart TV';
  if (/BRAVIA|Sony/i.test(ua)) return 'Sony Bravia TV';
  if (/AppleTV|Apple TV/i.test(ua)) return 'Apple TV';
  if (/Android TV|AFT|SHIELD|MIBOX|GoogleTV/i.test(ua)) return 'Android TV';
  return cleanBase || 'Filmio TV';
}

export function createRemoteCommandId(): string {
  return `rcmd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function isRemoteDeviceFresh(
  device: Pick<RemoteDeviceState, 'updatedAt'>,
  now = Date.now(),
  ttlMs = REMOTE_DEVICE_TTL_MS
): boolean {
  const ts = Number(device?.updatedAt || 0);
  if (!Number.isFinite(ts) || ts <= 0) return false;
  return now - ts <= ttlMs && ts - now <= 60_000;
}

export function pruneStaleRemoteDevices(
  devices: RemoteDeviceState[],
  now = Date.now(),
  ttlMs = REMOTE_DEVICE_TTL_MS
): RemoteDeviceState[] {
  return devices
    .filter((d) => d && d.deviceId && isRemoteDeviceFresh(d, now, ttlMs))
    .sort((a, b) => scoreRemoteDevicePriority(b) - scoreRemoteDevicePriority(a));
}

export function isRemoteDeviceActivelyPlaying(
  device: RemoteDeviceState | null | undefined
): boolean {
  if (!device || device.mode === 'idle') return false;
  if (device.mode === 'vod') return Boolean(device.vod && !device.vod.paused);
  if (device.mode === 'live_tv') return Boolean(device.liveTv && !device.liveTv.paused);
  if (device.mode === 'radio') return Boolean(device.radio && !device.radio.paused);
  if (device.mode === 'music') return Boolean(device.music && !device.music.paused);
  return false;
}

export function scoreRemoteDevicePriority(device: RemoteDeviceState): number {
  let score = 0;
  // Actively playing device ALWAYS outranks paused or idle devices regardless of device type
  if (isRemoteDeviceActivelyPlaying(device)) score += 100_000;
  else if (device.mode !== 'idle') score += 20_000;

  if (device.deviceType === 'tv') score += 10_000;
  else if (device.deviceType === 'desktop') score += 3_000;
  else if (device.deviceType === 'tablet') score += 2_000;
  else score += 1_000;

  if (device.mode === 'vod') score += 5_000;
  else if (device.mode === 'live_tv') score += 4_500;
  else if (device.mode === 'radio') score += 3_500;
  else if (device.mode === 'music') score += 3_000;

  if (device.mode === 'vod' && device.vod && !device.vod.paused) {
    score += 1_200;
  }
  // Tie-break by recency (scaled into small bounded bonus)
  score += Math.floor((Number(device.updatedAt || 0) % 1_000_000) / 1000);
  return score;
}

export function pickDefaultTargetDevice(
  devices: RemoteDeviceState[],
  preferredDeviceId?: string | null
): RemoteDeviceState | null {
  if (!devices || devices.length === 0) return null;
  if (preferredDeviceId) {
    const exact = devices.find((d) => d.deviceId === preferredDeviceId);
    if (exact) return exact;
  }
  const sorted = [...devices].sort(
    (a, b) => scoreRemoteDevicePriority(b) - scoreRemoteDevicePriority(a)
  );
  return sorted[0] || null;
}

/**
 * Strict device resolver for explicit user pinning (TV vs Laptop safety guard):
 * - When `pinnedDeviceId` is set, returns ONLY that exact device (or `null` if offline)
 *   and NEVER silently falls back to a different device (e.g. Home LG Smart TV).
 * - When `pinnedDeviceId` is empty, delegates to `pickDefaultTargetDevice`.
 */
export function resolveStrictTargetDevice(
  devices: RemoteDeviceState[],
  pinnedDeviceId?: string | null
): RemoteDeviceState | null {
  const cleanPinned = (pinnedDeviceId || '').trim();
  if (cleanPinned) {
    return devices.find((d) => d.deviceId === cleanPinned) || null;
  }
  return pickDefaultTargetDevice(devices, null);
}

export interface AutoActiveTargetDeviceOptions {
  pinnedDeviceId?: string | null;
  /** True only after user manually selects a device in the current page session. */
  isSessionExplicitPin?: boolean;
  /** True when connected on Home LAN (lan-sse / bridge-sse); false on cloud-fallback (Office / 4G). */
  isHomeLan?: boolean;
}

/**
 * Smart auto-active target resolver for Filmio Remote:
 * - Always prioritizes the first actively playing source so the user never has to hunt in the device picker.
 * - On Home LAN: recovers immediately from stale/offline localStorage pins and auto-switches off an idle
 *   stale pin when another device is actively playing.
 * - On Cloud (Office / 4G): preserves the strict safety guard so an offline or idle Office Laptop pin
 *   NEVER silently hijacks Home LG Smart TV.
 */
export function resolveAutoActiveTargetDevice(
  devices: RemoteDeviceState[],
  options: AutoActiveTargetDeviceOptions = {}
): RemoteDeviceState | null {
  if (!devices || devices.length === 0) return null;
  const cleanPinned = (options.pinnedDeviceId || '').trim();
  const isHomeLan = Boolean(options.isHomeLan);
  const isSessionExplicitPin = Boolean(options.isSessionExplicitPin);

  if (!cleanPinned) {
    return pickDefaultTargetDevice(devices, null);
  }

  const pinned = devices.find((d) => d.deviceId === cleanPinned) || null;
  if (!pinned) {
    // On Home LAN, a closed tab pin must NOT leave the Remote blank when a real device is active!
    if (isHomeLan) {
      return pickDefaultTargetDevice(devices, null);
    }
    // On Cloud (Office / 4G), keep strict protection so offline Office Mac never hijacks Home LG TV
    return null;
  }

  // If the pinned device is actively playing right now, always stay on it
  if (isRemoteDeviceActivelyPlaying(pinned)) {
    return pinned;
  }

  // If the user explicitly chose this device in the current session, honor their manual choice
  if (isSessionExplicitPin) {
    return pinned;
  }

  // Stale localStorage pin is currently idle/paused: prefer the top actively playing source
  const firstPlaying =
    [...devices]
      .filter((d) => isRemoteDeviceActivelyPlaying(d))
      .sort((a, b) => scoreRemoteDevicePriority(b) - scoreRemoteDevicePriority(a))[0] || null;

  if (firstPlaying) {
    // On Cloud (Office / 4G), never auto-jump from a pinned non-TV (Laptop/Phone) to a Home TV
    if (!isHomeLan && pinned.deviceType !== 'tv' && firstPlaying.deviceType === 'tv') {
      return pinned;
    }
    return firstPlaying;
  }

  return pinned;
}

export function shouldAcceptRemoteCommand(
  cmd: RemoteCommand | null | undefined,
  seenCmdIds: Set<string>,
  now = Date.now(),
  ttlMs = REMOTE_COMMAND_TTL_MS
): boolean {
  if (!cmd || !cmd.cmdId || !cmd.type) return false;
  if (seenCmdIds.has(cmd.cmdId)) return false;
  const created = Number(cmd.createdAt || 0);
  if (!Number.isFinite(created) || created <= 0) return false;
  if (now - created > ttlMs) return false;
  return true;
}

export function computeRemoteDeviceStateSignature(state: RemoteDeviceState): string {
  // Stable signature ignoring updatedAt timestamp so identical states never cause redundant writes/broadcasts
  const clone: Record<string, unknown> = {
    deviceId: state.deviceId,
    deviceName: state.deviceName,
    deviceType: state.deviceType,
    profileId: state.profileId,
    profileName: state.profileName,
    mode: state.mode,
    section: state.section || '',
    vod: state.vod
      ? {
          ...state.vod,
          // Bucket currentTime to integer seconds to prevent float jitter noise
          currentTime: Math.floor(Number(state.vod.currentTime || 0)),
          duration: Math.floor(Number(state.vod.duration || 0)),
        }
      : null,
    liveTv: state.liveTv || null,
    radio: state.radio || null,
    music: state.music
      ? {
          ...state.music,
          currentTime: Math.floor(Number(state.music.currentTime || 0)),
          duration: Math.floor(Number(state.music.duration || 0)),
        }
      : null,
  };
  return JSON.stringify(clone);
}

export function summarizeRemoteProfiles(
  allDevices: RemoteDeviceState[],
  now = Date.now()
): RemoteProfileSummary[] {
  const fresh = pruneStaleRemoteDevices(allDevices, now);
  const byProfile = new Map<string, RemoteDeviceState[]>();
  for (const dev of fresh) {
    const pid = sanitizeRemoteId(dev.profileId, 'p1');
    const arr = byProfile.get(pid) || [];
    arr.push(dev);
    byProfile.set(pid, arr);
  }
  const summaries: RemoteProfileSummary[] = [];
  for (const [profileId, devs] of byProfile.entries()) {
    const primary = pickDefaultTargetDevice(devs);
    const playingCount = devs.filter((d) => d.mode !== 'idle').length;
    const primaryTitle =
      primary?.mode === 'vod' && primary.vod
        ? primary.vod.type === 'series' && primary.vod.season && primary.vod.episode
          ? `${primary.vod.name} · S${primary.vod.season}:E${primary.vod.episode}`
          : primary.vod.name
        : primary?.mode === 'live_tv' && primary.liveTv
          ? primary.liveTv.name
          : primary?.mode === 'radio' && primary.radio
            ? primary.radio.nowPlaying
              ? `${primary.radio.name} · ${primary.radio.nowPlaying}`
              : primary.radio.name
            : primary?.mode === 'music' && primary.music
              ? `${primary.music.title} — ${primary.music.artist}`
              : undefined;
    summaries.push({
      profileId,
      profileName: primary?.profileName || profileId,
      deviceCount: devs.length,
      playingCount,
      primaryDeviceName: primary?.deviceName,
      primaryTitle,
    });
  }
  return summaries.sort((a, b) => b.playingCount - a.playingCount || b.deviceCount - a.deviceCount);
}

export function formatRemoteTime(secRaw: number | undefined | null): string {
  const sec = Math.max(0, Math.floor(Number(secRaw) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Formats a concise live resolution badge (e.g. `4K UHD`, `1080p FHD`, `720p HD`, `576p SD`)
 * from actual `<video>` frame dimensions (`videoWidth × videoHeight`).
 */
export function formatLiveVideoQualityBadge(
  widthRaw?: number | null,
  heightRaw?: number | null
): string | undefined {
  const w = Number(widthRaw || 0);
  const h = Number(heightRaw || 0);
  if (w <= 0 && h <= 0) return undefined;
  if (h >= 2000 || w >= 3500) return '4K UHD';
  if (h >= 1350 || w >= 2400) return '2K QHD';
  if (h >= 980 || w >= 1750) return '1080p FHD';
  if (h >= 680 || w >= 1150) return '720p HD';
  if (h >= 520) return '576p SD';
  if (h >= 360) return '480p SD';
  return undefined;
}

/**
 * Infers a fallback Live TV quality badge from channel metadata / title before the live
 * `<video>` element reports its actual decoded dimensions.
 */
export function inferLiveTvQualityBadge(
  resolution?: string | null,
  resolutionHeight?: number | null,
  channelName?: string | null
): string | undefined {
  const h = Number(resolutionHeight || 0);
  if (h >= 2160) return '4K UHD';
  if (h >= 1080) return '1080p FHD';
  if (h >= 720) return '720p HD';
  const text = `${String(resolution || '')} ${String(channelName || '')}`;
  if (/\b(4k|uhd|2160p?)\b/i.test(text)) return '4K UHD';
  if (/\b(fhd|full\s*hd|1080p?|orig)\b/i.test(text)) return '1080p FHD';
  if (/\b(hd|720p?)\b/i.test(text)) return '720p HD';
  if (/\b(sd|576p?|480p?)\b/i.test(text)) return '576p SD';
  return undefined;
}
