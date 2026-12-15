/**
 * Headless VOD Source Priority Policy & Auto-Failover State Machine.
 *
 * Pure, React-free decision logic extracted from `SmartTvLampaViewCore.tsx` so
 * server routing (RO / RU TV Show / RU Movie-Series / Foreign) and automatic
 * torrent-to-torrent & torrent-to-direct failover are unit-testable and deterministic.
 */

export type ResolvedVodServerChoice = 'filelist_torrent' | 'kinogram_hls';

export interface PreferredVodServerInput {
  userManuallySelectedServer: boolean;
  userSelectedFlTorrentId: number | null;
  canUseLocalTorrent: boolean;
  isRoVod: boolean;
  isForeignVod: boolean;
  isRuTvShow: boolean;
  resumeServer?: string;
  directResolvedOk: boolean;
  directResolvedSourcePath: string;
  directIsVk: boolean;
  directFinished: boolean;
  flResolvedOk: boolean;
  flFinished: boolean;
}

export interface PreferredVodServerDecision {
  server: ResolvedVodServerChoice;
  applyPreferredAudioTrack: boolean;
  reason: string;
}

/**
 * Deterministically picks the optimal active VOD playback server given current
 * content origin (RO / RU TV Show / RU Movie-Series / Foreign), home QNAP server
 * availability, and asynchronous resolution status of Direct vs Torrent sources.
 *
 * Returns `null` when the user manually selected a server or torrent (never overrides).
 */
export function resolvePreferredVodServer(
  input: PreferredVodServerInput
): PreferredVodServerDecision | null {
  if (
    input.userManuallySelectedServer ||
    input.userSelectedFlTorrentId !== null
  ) {
    return null;
  }

  const {
    canUseLocalTorrent,
    isRoVod,
    isForeignVod,
    isRuTvShow,
    resumeServer,
    directResolvedOk,
    directResolvedSourcePath,
    directIsVk,
    directFinished,
    flResolvedOk,
    flFinished,
  } = input;

  if (isRoVod) {
    const directIsFullHdPlus = /1080p|2160p|4k|uhd/i.test(
      directResolvedSourcePath || ''
    );
    const preferFlOnLan =
      canUseLocalTorrent &&
      flResolvedOk &&
      (resumeServer === 'filelist_torrent' ||
        !directResolvedOk ||
        !directIsFullHdPlus);
    if (preferFlOnLan) {
      return {
        server: 'filelist_torrent',
        applyPreferredAudioTrack: false,
        reason: 'ro_lan_filelist_preferred',
      };
    }
    if (directResolvedOk) {
      return {
        server: 'kinogram_hls',
        applyPreferredAudioTrack: false,
        reason: 'ro_cloud_hd_direct',
      };
    }
    if (directFinished && canUseLocalTorrent && (flResolvedOk || !flFinished)) {
      return {
        server: 'filelist_torrent',
        applyPreferredAudioTrack: false,
        reason: 'ro_direct_failed_fallback_filelist',
      };
    }
    return {
      server: 'kinogram_hls',
      applyPreferredAudioTrack: false,
      reason: 'ro_default_direct',
    };
  }

  if (isRuTvShow) {
    // Russian TV Shows: 1) VK Видео Direct (4K/1080p) -> 2) Kinozal VIP Torrent -> 3) iEdem MediaLibrary
    if (directIsVk || !directFinished) {
      return {
        server: 'kinogram_hls',
        applyPreferredAudioTrack: true,
        reason: directIsVk ? 'ru_show_vk_direct' : 'ru_show_waiting_vk',
      };
    }
    if (canUseLocalTorrent && (flResolvedOk || !flFinished)) {
      return {
        server: 'filelist_torrent',
        applyPreferredAudioTrack: false,
        reason: 'ru_show_kinozal_vip_secondary',
      };
    }
    return {
      server: 'kinogram_hls',
      applyPreferredAudioTrack: true,
      reason: 'ru_show_direct_fallback',
    };
  }

  // Foreign content: prefer FileList on LAN Home Server; on Cloud/LTE default to Direct HLS if available
  if (isForeignVod) {
    const server: ResolvedVodServerChoice = canUseLocalTorrent
      ? 'filelist_torrent'
      : directResolvedOk
        ? 'kinogram_hls'
        : 'filelist_torrent';
    return {
      server,
      applyPreferredAudioTrack: false,
      reason: canUseLocalTorrent
        ? 'foreign_lan_filelist'
        : directResolvedOk
          ? 'foreign_cloud_direct'
          : 'foreign_default_filelist',
    };
  }

  // Russian Movies & Series: Kinozal VIP #1 -> Direct/iEdem #2
  if (canUseLocalTorrent && (flResolvedOk || !flFinished)) {
    return {
      server: 'filelist_torrent',
      applyPreferredAudioTrack: false,
      reason: 'ru_movie_series_kinozal_primary',
    };
  }
  if (directResolvedOk) {
    return {
      server: 'kinogram_hls',
      applyPreferredAudioTrack: true,
      reason: 'ru_movie_series_direct_fallback',
    };
  }
  return {
    server: canUseLocalTorrent ? 'filelist_torrent' : 'kinogram_hls',
    applyPreferredAudioTrack: false,
    reason: 'ru_default',
  };
}

export interface FailoverTorrentCandidate {
  id?: number;
  category?: string;
  quality?: string;
  releaseTitle?: string;
  seeders?: number;
  sizeBytes?: number;
}

export interface TorrentFailoverState {
  key: string;
  failedIds: Set<number>;
}

export interface TorrentFailoverEvent {
  episodeKey: string;
  failedTorrentId?: number;
  torrents?: FailoverTorrentCandidate[] | null;
  directStreamAvailable: boolean;
  maxTorrentSwitches?: number;
}

export type TorrentFailoverDecision =
  | {
      action: 'switch_torrent';
      torrentId: number;
      nextState: TorrentFailoverState;
    }
  | {
      action: 'fallback_direct';
      server: 'kinogram_hls';
      nextState: TorrentFailoverState;
    }
  | {
      action: 'exhausted';
      nextState: TorrentFailoverState;
    };

const HEVC_OR_DOVI_REGEX = /\b(hevc|x265|h\.?265|dovi)\b/i;

/**
 * Pure failover state machine for broken/stalled torrent streams:
 *  - Resets failure memory whenever `episodeKey` changes.
 *  - Records `failedTorrentId` so a broken release is never tried twice.
 *  - Strictly skips unplayable raw Blu-Ray BDMV / DVD / 3D releases.
 *  - Up to `maxTorrentSwitches` (default 2), picks the fastest seeded compact `1080p Full HD`
 *    non-HEVC/DoVi release first, falling back to the highest-ranked remaining seeded release.
 *  - Once torrent candidates or switch budget are exhausted, falls back to Direct HLS if available.
 */
export function planTorrentStreamFailover(
  prevState: TorrentFailoverState,
  event: TorrentFailoverEvent
): TorrentFailoverDecision {
  const maxSwitches = event.maxTorrentSwitches ?? 2;
  const nextFailedIds =
    prevState.key === event.episodeKey
      ? new Set<number>(prevState.failedIds)
      : new Set<number>();

  if (typeof event.failedTorrentId === 'number' && event.failedTorrentId !== 0) {
    nextFailedIds.add(event.failedTorrentId);
  }

  const nextState: TorrentFailoverState = {
    key: event.episodeKey,
    failedIds: nextFailedIds,
  };

  if (nextFailedIds.size <= maxSwitches && Array.isArray(event.torrents)) {
    const candidates = event.torrents.filter(
      (t): t is FailoverTorrentCandidate & { id: number } =>
        typeof t?.id === 'number' &&
        t.id !== 0 &&
        !nextFailedIds.has(t.id) &&
        (t.seeders || 0) >= 1 &&
        !isRawBluRayDiscTorrent(t)
    );
    const fast1080List = candidates.filter(
      (t) =>
        t.quality === '1080p Full HD' &&
        !HEVC_OR_DOVI_REGEX.test(t.releaseTitle || '')
    );
    const compactFast1080 = fast1080List
      .filter((t) => !t.sizeBytes || t.sizeBytes <= 8 * 1e9)
      .sort((a, b) => (b.seeders || 0) - (a.seeders || 0))[0];
    const nextTor = compactFast1080 || fast1080List[0] || candidates[0];
    if (nextTor) {
      return {
        action: 'switch_torrent',
        torrentId: nextTor.id,
        nextState,
      };
    }
  }

  if (event.directStreamAvailable) {
    return {
      action: 'fallback_direct',
      server: 'kinogram_hls',
      nextState,
    };
  }

  return {
    action: 'exhausted',
    nextState,
  };
}

const PLAYABLE_RIP_OR_REMUX_REGEX =
  /\b(remux|x264|x265|hevc|web-?dl|webrip|bdrip|dvdrip|hdtv)\b/i;
const RAW_OPTICAL_DISC_REGEX =
  /\b(complete[.\s_-]*blu-?ray|full[.\s_-]*blu-?ray|bd25|bd50|bdmv|dvd[59]|dvd-?r|video_ts)\b/i;
const RAW_BLURAY_CODEC_DISC_REGEX =
  /\bblu-?ray\b[^/\n]{0,40}\b(avc|mpeg-?2|vc-?1)\b/i;
const STEREOSCOPIC_3D_REGEX =
  /\b(3d|hsbs|half[.\s_-]*sbs|full[.\s_-]*sbs|half[.\s_-]*ou|full[.\s_-]*ou|htab)\b/i;

function isTrueHdQuality(quality?: string): boolean {
  return (
    quality === '4K UHD' ||
    quality === '1080p Full HD' ||
    quality === '720p HD'
  );
}

/**
 * Identifies unstreamable raw Blu-Ray / DVD disc folders (FileList "Movies Blu-Ray" /
 * "Movies DVD" / BDMV / .m2ts / DVD9 / raw Blu-ray.AVC discs) and stereoscopic 3D split-screen
 * releases, while preserving normal 2D MKV/MP4 rips and REMUX releases.
 */
export function isRawBluRayDiscTorrent(t: {
  category?: string;
  releaseTitle?: string;
}): boolean {
  const cat = String(t?.category || '');
  const title = String(t?.releaseTitle || '');
  // Stereoscopic 3D (SBS / Full UO / Movies 3D) is broken split-screen on normal 2D TVs/browsers
  if (/\b3d\b/i.test(cat) || STEREOSCOPIC_3D_REGEX.test(title)) {
    return true;
  }
  if (PLAYABLE_RIP_OR_REMUX_REGEX.test(title)) {
    return false;
  }
  if (/blu-?ray|\bdvd\b/i.test(cat)) {
    return true;
  }
  return RAW_OPTICAL_DISC_REGEX.test(title) || RAW_BLURAY_CODEC_DISC_REGEX.test(title);
}

function isFastStreamableFileListTorrent(t: {
  id: number;
  category?: string;
  quality?: string;
  releaseTitle?: string;
  seeders?: number;
  sizeBytes?: number;
}): boolean {
  if (t.id <= 0) return false;
  if (isRawBluRayDiscTorrent(t)) return false;
  // Require at least 1080p / 4K on FileList before skipping Torrentio lookup
  // (720p-only FileList releases like older/Cinema 18+ films should always check Torrentio for 1080p!)
  if (t.quality !== '1080p Full HD' && t.quality !== '4K UHD') return false;

  const seeders = t.seeders || 0;
  const sizeGb = (t.sizeBytes || 0) / 1e9;
  // Bloated > 10 GB BluRay/Remux requires >= 12 active seeders to sustain >= 2 MB/s without stalling
  if (sizeGb > 10) {
    return seeders >= 12;
  }
  // Compact <= 6 GB FileList release streams smoothly with >= 8 seeders
  if (sizeGb > 0 && sizeGb <= 6) {
    return seeders >= 8;
  }
  return seeders >= 10;
}

/**
 * Returns true when FileList already returned at least one fast, well-seeded
 * streamable 1080p/4K (non-BDMV/non-DVD/non-3D) torrent with enough seeders for its bitrate
 * so /resolve can stay on the fast FileList path without waiting on public Torrentio.
 */
export function hasHealthyPlayableFileListTorrent<
  T extends {
    id: number;
    category?: string;
    quality?: string;
    releaseTitle?: string;
    seeders?: number;
    sizeBytes?: number;
  },
>(torrents: readonly T[]): boolean {
  return torrents.some((t) => isFastStreamableFileListTorrent(t));
}

function scoreTorrentioStreamability(t: {
  quality?: string;
  releaseTitle?: string;
  seeders?: number;
  sizeBytes?: number;
}): number {
  const seeders = Math.max(0, t.seeders || 0);
  const sizeGb = (t.sizeBytes || 0) / 1e9;
  const title = String(t.releaseTitle || '');
  const isHevc = HEVC_OR_DOVI_REGEX.test(title);
  const isCompact = sizeGb > 0 && sizeGb <= 6.5;
  const isBloated = sizeGb > 12;
  const is1080 = t.quality === '1080p Full HD';
  const is4k = t.quality === '4K UHD';
  const is720 = t.quality === '720p HD';

  let score = Math.min(seeders, 120) * 10;
  // Strongly prefer fast compact 1080p H.264/AAC releases (1.5-6 GB): instant start, 0% CPU copy, <1 min full SSD cache!
  if (is1080 && isCompact && !isHevc) score += 2500;
  else if (is1080 && isCompact) score += 1900;
  else if (is1080 && !isBloated && !isHevc) score += 1500;
  else if (is4k && !isBloated && seeders >= 15) score += 1400;
  else if (is1080) score += 900;
  else if (is720 && isCompact) score += 700;
  else if (is4k) score += 500;

  if (isBloated && seeders < 25) score -= 900;
  if (/\b(yts|yify|rarbg|qrips|web-?dl|webrip)\b/i.test(title) && isCompact) {
    score += 200;
  }
  return score;
}

/**
 * Picks the highest-priority playable torrent pool:
 *   1) Kinozal VIP (Russian content)
 *   2) Healthy fast-streamable FileList VIP (1080p/4K, non-raw-BDMV/DVD/3D, healthy seeder-to-size ratio)
 *   3) Well-seeded streamable Torrentio (>=2 seeders, non-raw-BDMV/3D), ranked with compact high-seeder 1080p H.264 first
 *   4) Any remaining seeded streamable FileList -> remaining seeded -> all candidates
 */
export function selectBestTorrentCandidatePool<
  T extends {
    id: number;
    category?: string;
    quality?: string;
    releaseTitle?: string;
    seeders?: number;
    sizeBytes?: number;
    provider?: string;
  },
>(torrents: readonly T[]): T[] {
  const kzOnly = torrents.filter((t) => t.provider === 'kinozal');
  if (kzOnly.length > 0) return kzOnly;

  const flFast = torrents.filter((t) => isFastStreamableFileListTorrent(t));
  if (flFast.length > 0) return flFast;

  const torrentioSeeded = torrents
    .filter(
      (t) =>
        t.provider === 'torrentio' &&
        !isRawBluRayDiscTorrent(t) &&
        isTrueHdQuality(t.quality) &&
        (t.seeders || 0) >= 2
    )
    .sort((a, b) => scoreTorrentioStreamability(b) - scoreTorrentioStreamability(a));
  if (torrentioSeeded.length > 0) return torrentioSeeded;

  const flStreamableSeeded = torrents.filter(
    (t) => t.id > 0 && !isRawBluRayDiscTorrent(t) && (t.seeders || 0) >= 1
  );
  if (flStreamableSeeded.length > 0) return flStreamableSeeded;

  const anyStreamable = torrents.filter((t) => !isRawBluRayDiscTorrent(t));
  if (anyStreamable.length > 0) return anyStreamable;

  const flAny = torrents.filter((t) => t.id > 0);
  return flAny.length > 0 ? flAny : [...torrents];
}

export interface StreamStartupWatchdogInput {
  elapsedMs: number;
  bytesEmitted: number;
  isSeek: boolean;
  wiresCount: number;
  deltaDownloadedBytes: number;
  recentDeltaBytes: number;
  downloadSpeedBps: number;
}

/**
 * Adaptive progress-aware startup/seek watchdog for FFmpeg torrent streams:
 *  - Aborts truly dead 0-peer / 0-byte torrents quickly at 12s for fast failover.
 *  - Protects healthy 4-8 MB piece downloads and uncached seeks while real torrent bytes
 *    are actively flowing into QNAP SSD (up to 32s on initial start, 38s on uncached seek).
 */
export function evaluateStreamStartupWatchdog(
  input: StreamStartupWatchdogInput
): 'wait' | 'abort' {
  if (input.bytesEmitted > 0) return 'wait';
  if (input.elapsedMs < 12_000) return 'wait';

  const hardCapMs = input.isSeek ? 38_000 : 32_000;
  if (input.elapsedMs >= hardCapMs) return 'abort';

  if (input.wiresCount <= 0) return 'abort';

  const isMakingInitialProgress =
    input.deltaDownloadedBytes >= 256 * 1024 ||
    input.downloadSpeedBps >= 48 * 1024;
  if (!isMakingInitialProgress) return 'abort';

  // After the initial 12s check, require continued download progress in each subsequent window
  if (
    input.elapsedMs >= 16_000 &&
    input.recentDeltaBytes < 128 * 1024 &&
    input.downloadSpeedBps < 32 * 1024
  ) {
    return 'abort';
  }

  return 'wait';
}

/**
 * Decides whether `/api/filelist/resolve` should prefer a fast zero-CPU `1080p H.264`
 * default torrent over a massive 4K H.265 release:
 *  - Explicit `?maxQ=1080` always prefers 1080p.
 *  - Explicit `?maxQ=4k` keeps 4K default.
 *  - Smart TV clients (`isSmartTvUa`) ALWAYS cap `/api/filelist/stream` output to 1080p
 *    (`capTo1080p`), so downloading 50 GB 4K H.265 only to downscale it on QNAP VA-API wastes
 *    4x bandwidth and GPU headroom compared to instant `-c:v copy` 1080p H.264!
 */
export function shouldPreferFast1080DefaultTorrent(input: {
  maxQParam?: string | null;
  isSmartTvUa?: boolean;
}): boolean {
  const maxQ = String(input.maxQParam || '').trim().toLowerCase();
  if (maxQ === '1080') return true;
  if (maxQ === '4k' || maxQ === '2160') return false;
  return Boolean(input.isSmartTvUa);
}
