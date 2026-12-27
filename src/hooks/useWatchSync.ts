import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getOrCreateCurrentDeviceId } from '../services/deviceContinuityService';
import {
  calibrateRemoteServerClock,
  publishRemoteSyncTick,
  resolveRemoteApiEndpoint,
  sendRemoteCommand,
  subscribeRemoteDevices,
  type ResolvedRemoteEndpoint,
} from '../services/remoteControlClient';
import type {
  RemoteDeviceState,
  RemoteSyncTickEvent,
} from '../utils/remoteControlProtocol';
import {
  computeLiveTvWatchSyncDecision,
  computeVodWatchSyncDecision,
  pickSyncableLeaderDevice,
  projectLeaderMediaTimeSec,
  resolveEffectiveLeaderAnchor,
  type WatchSyncAnchor,
  type WatchSyncLockState,
} from '../utils/watchSyncEngine';

export interface WatchSyncHudState {
  active: boolean;
  leaderDeviceId: string;
  leaderName: string;
  mode: 'vod' | 'live_tv';
  title: string;
  subtitle?: string;
  lockState: WatchSyncLockState;
  driftMs: number;
  rttMs: number;
  isLocalMuted: boolean;
  leaderPaused: boolean;
}

export interface UseWatchSyncInput {
  enabled: boolean;
  profileId: string;
  isPlayingVod: boolean;
  hasLiveTv: boolean;
  currentVodKey?: string;
  currentTvChannelId?: string;
  liveTvArchiveProgram?: { title: string; start: number; stop: number } | null;
  activeVodServer?: string;
  activeTorrentId?: number;
  onMirrorLeaderContent: (
    leader: RemoteDeviceState,
    projectedTimeSec: number
  ) => void;
  onSyncToast?: (message: string) => void;
}

export interface UseWatchSyncResult {
  /** Another actively playing device on LAN/Bridge (e.g. LG Smart TV) available to join in Super Sync */
  availableLeader: RemoteDeviceState | null;
  /** True while this device is actively following a Leader in Super Sync */
  isSyncFollowing: boolean;
  /** Live Super Sync HUD telemetry when actively following */
  hudState: WatchSyncHudState | null;
  /** Join 100% Super Sync with a specific leader device (or best available TV) */
  joinWatchSync: (leader?: RemoteDeviceState | null) => void;
  /** Detach cleanly from Super Sync without stopping the Leader TV */
  stopWatchSync: () => void;
  /** Force immediate millisecond re-sync snap */
  forceResyncNow: () => void;
  /** Toggle mute strictly on this follower device (never mutes the Leader TV) */
  toggleLocalMute: () => void;
  /** Pause or resume BOTH Leader TV and this follower together */
  toggleSharedPlayPause: () => void;
  /** Dismiss the floating invite banner for the current leader title */
  dismissInviteBanner: () => void;
  /** True when the invite banner should be displayed */
  showInviteBanner: boolean;
}

function getLeaderContentKey(device: RemoteDeviceState): string {
  if (device.mode === 'vod' && device.vod?.id) {
    const a = device.syncAnchor;
    const srv = a?.activeServer || device.vod.activeServer || '';
    const activeTor =
      a?.activeTorrentId ||
      device.vod.torrents?.find((t) => t.active)?.id ||
      0;
    return `vod:${device.vod.id}:s${device.vod.season || 0}:e${device.vod.episode || 0}:${srv}:${activeTor}`;
  }
  if (device.mode === 'live_tv' && device.liveTv?.id) {
    const archStart =
      device.syncAnchor?.archiveProgramStart ||
      device.liveTv.archiveProgram?.start ||
      0;
    return `tv:${device.liveTv.id}:${archStart}`;
  }
  return 'idle';
}

function getLeaderDisplayInfo(device: RemoteDeviceState): {
  title: string;
  subtitle?: string;
} {
  if (device.mode === 'vod' && device.vod) {
    const ep =
      device.vod.type === 'series' && device.vod.season && device.vod.episode
        ? `S${device.vod.season} · Ep. ${device.vod.episode}`
        : device.vod.year || undefined;
    return { title: device.vod.name, subtitle: ep };
  }
  if (device.mode === 'live_tv' && device.liveTv) {
    const archTitle =
      device.syncAnchor?.archiveProgramTitle ||
      device.liveTv.archiveProgram?.title;
    return {
      title: device.liveTv.name,
      subtitle: archTitle
        ? `[Arhivă] ${archTitle}`
        : device.liveTv.epgTitle || 'TV Live',
    };
  }
  return { title: device.deviceName };
}

function getActiveVideoElement(): HTMLVideoElement | null {
  if (typeof document === 'undefined') return null;
  return (
    document.querySelector<HTMLVideoElement>('[data-vod-player-video="true"]') ||
    document.querySelector<HTMLVideoElement>('[data-tv-player-video="true"]') ||
    document.querySelector<HTMLVideoElement>('video')
  );
}

function enablePitchPreservation(v: HTMLVideoElement): void {
  const vAny = v as HTMLVideoElement & {
    preservesPitch?: boolean;
    mozPreservesPitch?: boolean;
    webkitPreservesPitch?: boolean;
  };
  try {
    if ('preservesPitch' in vAny) vAny.preservesPitch = true;
    if ('webkitPreservesPitch' in vAny) vAny.webkitPreservesPitch = true;
    if ('mozPreservesPitch' in vAny) vAny.mozPreservesPitch = true;
  } catch {
    // ignore browser restriction
  }
}

export function useWatchSync(input: UseWatchSyncInput): UseWatchSyncResult {
  const inputRef = useRef(input);
  inputRef.current = input;

  const selfDeviceId = useMemo(() => getOrCreateCurrentDeviceId(), []);
  const endpointRef = useRef<ResolvedRemoteEndpoint | null>(null);
  const clockOffsetMsRef = useRef<number>(0);
  const bestRttMsRef = useRef<number>(0);
  const seqRef = useRef<number>(0);

  const [sseDevices, setSseDevices] = useState<RemoteDeviceState[]>([]);
  const [activeLeaderId, setActiveLeaderId] = useState<string | null>(null);
  const [dismissedInviteKey, setDismissedInviteKey] = useState<string>('');
  const [hudState, setHudState] = useState<WatchSyncHudState | null>(null);

  const activeLeaderIdRef = useRef<string | null>(null);
  activeLeaderIdRef.current = activeLeaderId;

  const leaderDeviceRef = useRef<RemoteDeviceState | null>(null);
  const leaderAnchorRef = useRef<WatchSyncAnchor | null>(null);
  const mirroredContentKeyRef = useRef<string>('');
  const lastHardSeekAtRef = useRef<number>(0);
  const lastServerSeekAtRef = useRef<number>(0);
  const joinedAtMsRef = useRef<number>(0);
  const followerPlayerSeenRef = useRef<boolean>(false);
  const followerMatchedContentRef = useRef<boolean>(false);
  const userLocalMutedRef = useRef<boolean>(false);
  const forceSnapRef = useRef<boolean>(false);
  const pendingUrlSyncFromRef = useRef<string | null>(null);

  // Read ?syncFrom=<deviceId> once on mount (launched from /remote "Sincron aici" button)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      const syncFrom = (url.searchParams.get('syncFrom') || '').trim();
      if (syncFrom) {
        pendingUrlSyncFromRef.current = syncFrom;
        url.searchParams.delete('syncFrom');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {
      // ignore malformed URL
    }
  }, []);

  const joinWatchSync = useCallback(
    (explicitLeader?: RemoteDeviceState | null) => {
      const target =
        explicitLeader ||
        pickSyncableLeaderDevice(sseDevices, selfDeviceId, activeLeaderIdRef.current);
      if (!target) return;

      const nowServerMs = Date.now() + clockOffsetMsRef.current;
      leaderDeviceRef.current = target;
      leaderAnchorRef.current = resolveEffectiveLeaderAnchor(
        target,
        null,
        nowServerMs
      );

      setActiveLeaderId(target.deviceId);
      activeLeaderIdRef.current = target.deviceId;
      forceSnapRef.current = false;
      lastHardSeekAtRef.current = 0;
      lastServerSeekAtRef.current = Date.now();
      joinedAtMsRef.current = Date.now();
      followerPlayerSeenRef.current = false;
      followerMatchedContentRef.current = false;
      userLocalMutedRef.current = false;

      const contentKey = getLeaderContentKey(target);
      mirroredContentKeyRef.current = contentKey;

      const projectedSec = leaderAnchorRef.current
        ? projectLeaderMediaTimeSec(leaderAnchorRef.current, nowServerMs)
        : target.vod?.currentTime || 0;

      inputRef.current.onMirrorLeaderContent(target, projectedSec);

      const info = getLeaderDisplayInfo(target);
      setHudState({
        active: true,
        leaderDeviceId: target.deviceId,
        leaderName: target.deviceName,
        mode: target.mode === 'live_tv' ? 'live_tv' : 'vod',
        title: info.title,
        subtitle: info.subtitle,
        lockState: 'seeking',
        driftMs: 0,
        rttMs: bestRttMsRef.current,
        isLocalMuted: false,
        leaderPaused: Boolean(leaderAnchorRef.current?.paused),
      });
      inputRef.current.onSyncToast?.(
        `Super Sync activ cu ${target.deviceName}`
      );
    },
    [sseDevices, selfDeviceId]
  );

  const stopWatchSync = useCallback(() => {
    const v = getActiveVideoElement();
    if (v) {
      try {
        v.playbackRate = 1;
        delete v.dataset.syncLocalMuted;
      } catch {
        // ignore
      }
    }
    setActiveLeaderId(null);
    activeLeaderIdRef.current = null;
    leaderDeviceRef.current = null;
    leaderAnchorRef.current = null;
    mirroredContentKeyRef.current = '';
    followerPlayerSeenRef.current = false;
    followerMatchedContentRef.current = false;
    userLocalMutedRef.current = false;
    setHudState(null);
  }, []);

  // Auto-stop Super Sync if the user closes the player OR manually switches to a different title/episode/channel on the follower device
  useEffect(() => {
    if (!activeLeaderId) return;
    const isFollowerPlayerOpen = Boolean(input.isPlayingVod || input.hasLiveTv);
    if (!isFollowerPlayerOpen) {
      if (followerPlayerSeenRef.current) {
        stopWatchSync();
      }
      return;
    }
    followerPlayerSeenRef.current = true;
    const leader = leaderDeviceRef.current;
    if (!leader) return;
    if (leader.mode === 'vod' && leader.vod?.id) {
      const expectedVodKey = `${leader.vod.id}:s${leader.vod.type === 'series' ? leader.vod.season || 0 : 0}:e${leader.vod.type === 'series' ? leader.vod.episode || 0 : 0}`;
      const localMatches = Boolean(
        input.isPlayingVod && input.currentVodKey === expectedVodKey
      );
      if (localMatches) {
        followerMatchedContentRef.current = true;
      } else if (followerMatchedContentRef.current) {
        stopWatchSync();
      }
    } else if (leader.mode === 'live_tv' && leader.liveTv?.id) {
      const localMatches = Boolean(
        input.hasLiveTv && input.currentTvChannelId === leader.liveTv.id
      );
      if (localMatches) {
        followerMatchedContentRef.current = true;
      } else if (followerMatchedContentRef.current) {
        stopWatchSync();
      }
    }
  }, [
    activeLeaderId,
    input.isPlayingVod,
    input.hasLiveTv,
    input.currentVodKey,
    input.currentTvChannelId,
    stopWatchSync,
  ]);

  const forceResyncNow = useCallback(() => {
    forceSnapRef.current = true;
    lastHardSeekAtRef.current = 0;
    lastServerSeekAtRef.current = 0;
  }, []);

  const toggleLocalMute = useCallback(() => {
    const v = getActiveVideoElement();
    if (!v) return;
    const nextMuted = !v.muted;
    userLocalMutedRef.current = nextMuted;
    v.muted = nextMuted;
    v.dataset.syncLocalMuted = nextMuted ? '1' : '0';
    if (!nextMuted && v.volume === 0) {
      v.volume = 1;
    }
    setHudState((prev) => (prev ? { ...prev, isLocalMuted: nextMuted } : prev));
  }, []);

  const toggleSharedPlayPause = useCallback(() => {
    const leaderId = activeLeaderIdRef.current;
    const ep = endpointRef.current;
    if (!leaderId || !ep) return;
    void sendRemoteCommand(
      {
        profileId: inputRef.current.profileId || 'p1',
        targetDeviceId: leaderId,
        fromDeviceName: 'Filmio Super Sync',
        type: 'play_pause',
      },
      ep
    );
  }, []);

  // 1. Connect to QNAP LAN / Bridge SSE + calibrate NTP clock (ZERO Netlify traffic!)
  useEffect(() => {
    if (!input.enabled || typeof window === 'undefined') return;
    let cancelled = false;
    let subHandle: { close: () => void } | null = null;
    let recalTimer: number | null = null;

    const boot = async () => {
      const ep = await resolveRemoteApiEndpoint();
      if (cancelled) return;
      endpointRef.current = ep;
      if (!ep.supportsSse) {
        return;
      }

      const cal = await calibrateRemoteServerClock(ep);
      if (!cancelled) {
        clockOffsetMsRef.current = cal.offsetMs;
        bestRttMsRef.current = cal.bestRttMs;
      }

      if (subHandle) {
        subHandle.close();
        subHandle = null;
      }
      subHandle = subscribeRemoteDevices(input.profileId || 'p1', ep, {
        onSnapshot: ({ devices }) => {
          if (cancelled) return;
          setSseDevices(devices);

          // Auto-join from /remote ?syncFrom=<deviceId> link
          const pendingId = pendingUrlSyncFromRef.current;
          if (pendingId && !activeLeaderIdRef.current) {
            const match =
              pendingId === 'auto'
                ? pickSyncableLeaderDevice(devices, selfDeviceId)
                : devices.find((d) => d.deviceId === pendingId);
            if (match && (match.mode === 'vod' || match.mode === 'live_tv')) {
              pendingUrlSyncFromRef.current = null;
              window.setTimeout(() => {
                if (!cancelled) joinWatchSync(match);
              }, 80);
            }
          }

          // Update active leader state & mirror episode/channel switches automatically
          const activeId = activeLeaderIdRef.current;
          if (activeId) {
            const found = devices.find((d) => d.deviceId === activeId);
            if (!found || (found.mode !== 'vod' && found.mode !== 'live_tv')) {
              inputRef.current.onSyncToast?.(
                `${leaderDeviceRef.current?.deviceName || 'TV'} a oprit redarea`
              );
              stopWatchSync();
              return;
            }
            leaderDeviceRef.current = found;
            const nowSrv = Date.now() + clockOffsetMsRef.current;
            const resolvedAnchor = resolveEffectiveLeaderAnchor(
              found,
              leaderAnchorRef.current,
              nowSrv
            );
            if (resolvedAnchor) {
              leaderAnchorRef.current = resolvedAnchor;
            }
            const nextKey = getLeaderContentKey(found);
            if (nextKey !== 'idle' && nextKey !== mirroredContentKeyRef.current) {
              mirroredContentKeyRef.current = nextKey;
              forceSnapRef.current = false;
              lastHardSeekAtRef.current = 0;
              lastServerSeekAtRef.current = Date.now();
              joinedAtMsRef.current = Date.now();
              followerMatchedContentRef.current = false;
              const targetSec = resolvedAnchor
                ? projectLeaderMediaTimeSec(resolvedAnchor, nowSrv)
                : found.vod?.currentTime || 0;
              inputRef.current.onMirrorLeaderContent(found, targetSec);
            }
          }
        },
        onSyncTick: (tick: RemoteSyncTickEvent) => {
          if (cancelled) return;
          if (tick.deviceId !== activeLeaderIdRef.current) return;
          const prev = leaderAnchorRef.current;
          if (!prev || tick.syncAnchor.seq >= prev.seq) {
            leaderAnchorRef.current = tick.syncAnchor;
            // Detect leader seek or pause/resume transitions for instant response
            if (
              prev &&
              (prev.paused !== tick.syncAnchor.paused ||
                Math.abs(
                  tick.syncAnchor.mediaTimeSec -
                    projectLeaderMediaTimeSec(prev, tick.syncAnchor.serverAtMs)
                ) > 1.2)
            ) {
              forceSnapRef.current = true;
            }
          }
        },
      });

      // Re-calibrate server clock every 5 minutes during long movie marathons
      recalTimer = window.setInterval(() => {
        if (cancelled || !endpointRef.current?.supportsSse) return;
        void calibrateRemoteServerClock(endpointRef.current).then((c) => {
          if (!cancelled) {
            clockOffsetMsRef.current = c.offsetMs;
            bestRttMsRef.current = c.bestRttMs;
          }
        });
      }, 300_000);
    };

    void boot();
    const onBridgeChanged = () => void boot();
    window.addEventListener('aether:local-bridge-changed', onBridgeChanged);

    return () => {
      cancelled = true;
      if (recalTimer !== null) window.clearInterval(recalTimer);
      if (subHandle) subHandle.close();
      window.removeEventListener('aether:local-bridge-changed', onBridgeChanged);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input.enabled, input.profileId, selfDeviceId]);

  // 2. LEADER BROADCASTER: Publish millisecond-accurate sync ticks on LAN/Bridge SSE whenever playing VOD or Live TV (not while following)
  const isLocallyPlayingMedia = Boolean(
    input.enabled && !activeLeaderId && (input.isPlayingVod || input.hasLiveTv)
  );

  useEffect(() => {
    if (!isLocallyPlayingMedia || typeof window === 'undefined') return;
    let cancelled = false;
    let lastSentAt = 0;
    let lastMediaTime = -1;
    let attachedVideo: HTMLVideoElement | null = null;

    const sendTickNow = (force = false) => {
      if (cancelled) return;
      const ep = endpointRef.current;
      if (!ep?.supportsSse) return;
      const v = getActiveVideoElement();
      if (!v) return;
      const nowLocal = Date.now();
      if (!force && nowLocal - lastSentAt < 250) return;

      const cur = inputRef.current;
      const mode: 'vod' | 'live_tv' = cur.isPlayingVod ? 'vod' : 'live_tv';
      const streamOffsetSec =
        mode === 'vod'
          ? Math.max(0, Number(v.dataset.streamOffsetSec || 0) || 0)
          : 0;
      const rawCur = Number.isFinite(v.currentTime) ? v.currentTime : 0;
      const mediaTimeSec = streamOffsetSec + rawCur;
      const buffering = !v.paused && v.readyState < 3;

      let liveEdgeLatencySec: number | undefined;
      if (mode === 'live_tv' && !cur.liveTvArchiveProgram && v.seekable && v.seekable.length > 0) {
        const edgeEnd = v.seekable.end(v.seekable.length - 1);
        if (Number.isFinite(edgeEnd) && edgeEnd > rawCur) {
          liveEdgeLatencySec = Number((edgeEnd - rawCur).toFixed(3));
        }
      }

      seqRef.current += 1;
      lastSentAt = nowLocal;
      lastMediaTime = mediaTimeSec;

      const anchor: WatchSyncAnchor = {
        mediaTimeSec: Number(mediaTimeSec.toFixed(3)),
        serverAtMs: nowLocal + clockOffsetMsRef.current,
        paused: Boolean(v.paused),
        buffering,
        playbackRate: Number.isFinite(v.playbackRate) && v.playbackRate > 0 ? v.playbackRate : 1,
        liveEdgeLatencySec,
        activeServer: mode === 'vod' ? cur.activeVodServer : undefined,
        activeTorrentId: mode === 'vod' ? cur.activeTorrentId : undefined,
        archiveProgramStart: cur.liveTvArchiveProgram?.start,
        archiveProgramStop: cur.liveTvArchiveProgram?.stop,
        archiveProgramTitle: cur.liveTvArchiveProgram?.title,
        seq: seqRef.current,
      };

      void publishRemoteSyncTick(
        {
          profileId: cur.profileId || 'p1',
          deviceId: selfDeviceId,
          mode,
          syncAnchor: anchor,
        },
        ep
      );
    };

    const onEventImmediate = () => sendTickNow(true);
    const onTimeUpdate = () => {
      const v = getActiveVideoElement();
      if (!v) return;
      const curMode = inputRef.current.isPlayingVod ? 'vod' : 'live_tv';
      const offSec =
        curMode === 'vod'
          ? Math.max(0, Number(v.dataset.streamOffsetSec || 0) || 0)
          : 0;
      const absNow = offSec + (Number.isFinite(v.currentTime) ? v.currentTime : 0);
      // Instant publish on manual seek jump (> 1.8s discontinuity)
      if (lastMediaTime >= 0 && Math.abs(absNow - lastMediaTime) > 1.8 && Date.now() - lastSentAt > 300) {
        sendTickNow(true);
      }
    };

    const bindVideoListeners = () => {
      const v = getActiveVideoElement();
      if (v === attachedVideo) return;
      if (attachedVideo) {
        attachedVideo.removeEventListener('play', onEventImmediate);
        attachedVideo.removeEventListener('pause', onEventImmediate);
        attachedVideo.removeEventListener('seeked', onEventImmediate);
        attachedVideo.removeEventListener('waiting', onEventImmediate);
        attachedVideo.removeEventListener('playing', onEventImmediate);
        attachedVideo.removeEventListener('ratechange', onEventImmediate);
        attachedVideo.removeEventListener('timeupdate', onTimeUpdate);
      }
      attachedVideo = v;
      if (attachedVideo) {
        attachedVideo.addEventListener('play', onEventImmediate);
        attachedVideo.addEventListener('pause', onEventImmediate);
        attachedVideo.addEventListener('seeked', onEventImmediate);
        attachedVideo.addEventListener('waiting', onEventImmediate);
        attachedVideo.addEventListener('playing', onEventImmediate);
        attachedVideo.addEventListener('ratechange', onEventImmediate);
        attachedVideo.addEventListener('timeupdate', onTimeUpdate);
        sendTickNow(true);
      }
    };

    bindVideoListeners();
    // Gentle 1.5s LAN SSE sync heartbeat (0 Netlify traffic — gated strictly on ep.supportsSse)
    const tickInterval = window.setInterval(() => {
      bindVideoListeners();
      sendTickNow(false);
    }, 1500);

    return () => {
      cancelled = true;
      window.clearInterval(tickInterval);
      if (attachedVideo) {
        attachedVideo.removeEventListener('play', onEventImmediate);
        attachedVideo.removeEventListener('pause', onEventImmediate);
        attachedVideo.removeEventListener('seeked', onEventImmediate);
        attachedVideo.removeEventListener('waiting', onEventImmediate);
        attachedVideo.removeEventListener('playing', onEventImmediate);
        attachedVideo.removeEventListener('ratechange', onEventImmediate);
        attachedVideo.removeEventListener('timeupdate', onTimeUpdate);
      }
    };
  }, [isLocallyPlayingMedia, selfDeviceId]);

  // 3. FOLLOWER SUPER-SYNC PLL LOOP: Pure local 250ms math locking local <video> to Leader's exact frame
  useEffect(() => {
    if (!activeLeaderId || typeof window === 'undefined') return;
    let cancelled = false;

    const pllInterval = window.setInterval(() => {
      if (cancelled) return;
      const leader = leaderDeviceRef.current;
      const anchor = leaderAnchorRef.current;
      if (!leader || !anchor) return;

      const v = getActiveVideoElement();
      if (!v || v.readyState < 2 || v.seeking) return;
      // Wait for QNAP keyframe PTS calibration (`X-Actual-Start-Sec` / `/api/filelist/actual-start`) so PLL never locks onto a 3-9s stale keyframe offset!
      if (v.dataset.actualStartReady === '0') return;
      enablePitchPreservation(v);
      if (userLocalMutedRef.current && !v.muted) {
        v.muted = true;
        v.dataset.syncLocalMuted = '1';
      }

      const nowLocalMs = Date.now();
      const nowServerMs = nowLocalMs + clockOffsetMsRef.current;
      const isLiveTvNonArchive =
        leader.mode === 'live_tv' && !anchor.archiveProgramStart;
      const isFileListStream = v.dataset.isFilelistStream === '1';
      const streamOffsetSec = isLiveTvNonArchive
        ? 0
        : Math.max(0, Number(v.dataset.streamOffsetSec || 0) || 0);
      const absFollowerTimeSec = streamOffsetSec + (v.currentTime || 0);
      const dataDur = Number(v.dataset.vodDurationSec || 0);
      const fullVodDurationSec =
        dataDur > 30
          ? dataDur
          : Number.isFinite(v.duration) && v.duration > 2
            ? streamOffsetSec + v.duration
            : undefined;

      let decision;
      if (isLiveTvNonArchive) {
        const hasSeekable = v.seekable && v.seekable.length > 0;
        const sStart = hasSeekable ? v.seekable.start(0) : 0;
        const sEnd = hasSeekable ? v.seekable.end(v.seekable.length - 1) : 0;
        decision = computeLiveTvWatchSyncDecision({
          anchor,
          followerCurrentTimeSec: v.currentTime || 0,
          followerSeekableStartSec: sStart,
          followerSeekableEndSec: sEnd,
          followerPaused: v.paused,
          lastHardSeekAtMs: lastHardSeekAtRef.current,
          nowLocalMs,
          forceSnap: forceSnapRef.current,
        });
      } else {
        decision = computeVodWatchSyncDecision({
          anchor,
          nowServerMs,
          followerTimeSec: absFollowerTimeSec,
          followerPaused: v.paused,
          followerDurationSec: fullVodDurationSec,
          lastHardSeekAtMs: lastHardSeekAtRef.current,
          nowLocalMs,
          forceSnap: forceSnapRef.current,
        });
      }

      if (decision.seekToSec !== null) {
        if (isLiveTvNonArchive) {
          forceSnapRef.current = false;
          lastHardSeekAtRef.current = nowLocalMs;
          try {
            v.currentTime = decision.seekToSec;
          } catch {
            // ignore
          }
        } else {
          const localTargetSec = decision.seekToSec - streamOffsetSec;
          // Check whether localTargetSec falls inside already-buffered range (instant zero-restart seek!)
          let isInLocalBuffer = false;
          if (localTargetSec >= 0 && v.buffered && v.buffered.length > 0) {
            for (let i = 0; i < v.buffered.length; i += 1) {
              if (
                localTargetSec >= v.buffered.start(i) - 0.25 &&
                localTargetSec <= v.buffered.end(i) + 0.5
              ) {
                isInLocalBuffer = true;
                break;
              }
            }
          }
          if (isInLocalBuffer || (!isFileListStream && localTargetSec >= 0)) {
            forceSnapRef.current = false;
            lastHardSeekAtRef.current = nowLocalMs;
            try {
              v.currentTime = Math.max(0, localTargetSec);
            } catch {
              // ignore unbuffered seek error
            }
          } else if (
            // When leader target is 0..20s ahead of our exact keyframe start on QNAP FFmpeg, let the fast SSD stream fill the buffer
            // and snap in 0ms in-buffer on the next tick instead of restarting FFmpeg!
            isFileListStream &&
            localTargetSec >= 0 &&
            localTargetSec <= 20
          ) {
            // Wait gently for QNAP FFmpeg buffer to reach localTargetSec (typically 0.3-1.2s)
          } else if (
            // Out-of-buffer server seek on QNAP FFmpeg stream (large jump > 20s or backward before streamOffsetSec): respect 9s cooldown + 4.5s startup grace
            (forceSnapRef.current || nowLocalMs - joinedAtMsRef.current >= 4500) &&
            nowLocalMs - lastServerSeekAtRef.current >= 9000
          ) {
            forceSnapRef.current = false;
            lastHardSeekAtRef.current = nowLocalMs;
            lastServerSeekAtRef.current = nowLocalMs;
            window.dispatchEvent(
              new CustomEvent('aether:remote-vod-cmd', {
                detail: {
                  type: 'seek_to',
                  payload: { seconds: Math.max(0, Math.floor(decision.seekToSec)) },
                },
              })
            );
          }
        }
      } else if (forceSnapRef.current && decision.lockState === 'locked') {
        forceSnapRef.current = false;
      }

      const curRate = v.playbackRate || 1;
      const rateDelta = Math.abs(curRate - decision.targetPlaybackRate);
      if (
        rateDelta >= 0.02 ||
        (decision.targetPlaybackRate === 1 && curRate !== 1 && rateDelta >= 0.005)
      ) {
        try {
          v.playbackRate = decision.targetPlaybackRate;
        } catch {
          // ignore
        }
      }

      if (decision.shouldPause && !v.paused) {
        v.pause();
      } else if (decision.shouldPlay && v.paused && v.readyState >= 2) {
        void v.play().catch(() => {
          // If browser blocks unmuted autoplay on iPad/iOS, play muted so video stays 100% locked
          v.muted = true;
          void v.play().catch(() => {});
        });
      }

      const info = getLeaderDisplayInfo(leader);
      setHudState((prev) => {
        const nextMuted = Boolean(v.muted);
        const nextMode = leader.mode === 'live_tv' ? 'live_tv' : 'vod';
        if (
          prev &&
          prev.leaderDeviceId === leader.deviceId &&
          prev.leaderName === leader.deviceName &&
          prev.title === info.title &&
          prev.subtitle === info.subtitle &&
          prev.lockState === decision.lockState &&
          Math.abs(prev.driftMs - decision.driftMs) < 12 &&
          prev.isLocalMuted === nextMuted &&
          prev.leaderPaused === anchor.paused &&
          prev.mode === nextMode
        ) {
          return prev;
        }
        return {
          active: true,
          leaderDeviceId: leader.deviceId,
          leaderName: leader.deviceName,
          mode: nextMode,
          title: info.title,
          subtitle: info.subtitle,
          lockState: decision.lockState,
          driftMs: decision.driftMs,
          rttMs: bestRttMsRef.current,
          isLocalMuted: nextMuted,
          leaderPaused: anchor.paused,
        };
      });
    }, 250);

    return () => {
      cancelled = true;
      window.clearInterval(pllInterval);
    };
  }, [activeLeaderId]);

  const availableLeader = useMemo(
    () => pickSyncableLeaderDevice(sseDevices, selfDeviceId, activeLeaderId),
    [sseDevices, selfDeviceId, activeLeaderId]
  );

  const availableLeaderKey = availableLeader
    ? `${availableLeader.deviceId}:${getLeaderContentKey(availableLeader)}`
    : '';

  const showInviteBanner = Boolean(
    !activeLeaderId &&
      availableLeader &&
      !input.isPlayingVod &&
      !input.hasLiveTv &&
      availableLeaderKey !== dismissedInviteKey
  );

  const dismissInviteBanner = useCallback(() => {
    if (availableLeaderKey) {
      setDismissedInviteKey(availableLeaderKey);
    }
  }, [availableLeaderKey]);

  return {
    availableLeader,
    isSyncFollowing: Boolean(activeLeaderId),
    hudState,
    joinWatchSync,
    stopWatchSync,
    forceResyncNow,
    toggleLocalMute,
    toggleSharedPlayPause,
    dismissInviteBanner,
    showInviteBanner,
  };
}
