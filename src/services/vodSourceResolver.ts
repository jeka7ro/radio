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
  quality?: string;
  releaseTitle?: string;
  seeders?: number;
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
 *  - Up to `maxTorrentSwitches` (default 2), picks the fastest seeded `1080p Full HD`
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
        (t.seeders || 0) >= 1
    );
    const nextFast1080 = candidates.find(
      (t) =>
        t.quality === '1080p Full HD' &&
        !HEVC_OR_DOVI_REGEX.test(t.releaseTitle || '')
    );
    const nextTor = nextFast1080 || candidates[0];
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

function isTrueHdQuality(quality?: string): boolean {
  return (
    quality === '4K UHD' ||
    quality === '1080p Full HD' ||
    quality === '720p HD'
  );
}

/**
 * Identifies unstreamable raw Blu-Ray / DVD disc folders (FileList "Movies Blu-Ray" /
 * "Movies DVD" / BDMV / .m2ts / DVD9) while preserving normal MKV/MP4 rips and REMUX releases.
 */
export function isRawBluRayDiscTorrent(t: {
  category?: string;
  releaseTitle?: string;
}): boolean {
  const cat = String(t?.category || '');
  const title = String(t?.releaseTitle || '');
  if (PLAYABLE_RIP_OR_REMUX_REGEX.test(title)) {
    return false;
  }
  if (/blu-?ray|\bdvd\b/i.test(cat)) {
    return true;
  }
  return RAW_OPTICAL_DISC_REGEX.test(title);
}

/**
 * Returns true when FileList already returned at least one well-seeded (>=3)
 * streamable true-HD (720p/1080p/4K, non-BDMV/non-DVD) torrent so /resolve can stay on
 * the fast FileList path without waiting on public Torrentio.
 */
export function hasHealthyPlayableFileListTorrent<
  T extends {
    id: number;
    category?: string;
    quality?: string;
    releaseTitle?: string;
    seeders?: number;
  },
>(torrents: readonly T[]): boolean {
  return torrents.some(
    (t) =>
      t.id > 0 &&
      isTrueHdQuality(t.quality) &&
      (t.seeders || 0) >= 3 &&
      !isRawBluRayDiscTorrent(t)
  );
}

/**
 * Picks the highest-priority playable torrent pool:
 *   1) Kinozal VIP (Russian content)
 *   2) Healthy true-HD FileList VIP (>=3 seeders, 720p/1080p/4K, non-raw-BDMV/DVD)
 *   3) Seeded Torrentio (>=2 seeders) when FileList only has SD/DVD, dead, or raw Blu-Ray discs
 *   4) Any remaining seeded FileList -> any FileList -> all candidates
 */
export function selectBestTorrentCandidatePool<
  T extends {
    id: number;
    category?: string;
    quality?: string;
    releaseTitle?: string;
    seeders?: number;
    provider?: string;
  },
>(torrents: readonly T[]): T[] {
  const kzOnly = torrents.filter((t) => t.provider === 'kinozal');
  if (kzOnly.length > 0) return kzOnly;

  const flPlayable = torrents.filter(
    (t) =>
      t.id > 0 &&
      isTrueHdQuality(t.quality) &&
      (t.seeders || 0) >= 3 &&
      !isRawBluRayDiscTorrent(t)
  );
  if (flPlayable.length > 0) return flPlayable;

  const torrentioSeeded = torrents.filter(
    (t) => t.provider === 'torrentio' && (t.seeders || 0) >= 2
  );
  if (torrentioSeeded.length > 0) return torrentioSeeded;

  const flSeeded = torrents.filter((t) => t.id > 0 && (t.seeders || 0) >= 1);
  if (flSeeded.length > 0) return flSeeded;

  const flAny = torrents.filter((t) => t.id > 0);
  return flAny.length > 0 ? flAny : [...torrents];
}
