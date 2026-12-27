import { useEffect, useRef } from 'react';
import {
  detectCurrentDeviceName,
  getOrCreateCurrentDeviceId,
} from '../services/deviceContinuityService';
import {
  publishRemoteDeviceState,
  resolveRemoteApiEndpoint,
  subscribeDeviceCommands,
  unregisterRemoteDeviceOnUnload,
  type ResolvedRemoteEndpoint,
} from '../services/remoteControlClient';
import {
  computeRemoteDeviceStateSignature,
  formatLiveVideoQualityBadge,
  inferRemoteDeviceKind,
  resolveFriendlyRemoteDeviceName,
  shouldAcceptRemoteCommand,
  type RemoteAudioOption,
  type RemoteCommand,
  type RemoteDeviceState,
  type RemoteEpisodeOption,
  type RemoteLiveTvState,
  type RemoteMusicState,
  type RemotePlaybackMode,
  type RemoteRadioState,
  type RemoteServerOption,
  type RemoteSubtitleOption,
  type RemoteTorrentOption,
  type RemoteVodState,
} from '../utils/remoteControlProtocol';

export interface LiveVodPlayerSnapshot {
  active: boolean;
  currentTime: number;
  duration: number;
  paused: boolean;
  muted: boolean;
  volume: number;
  isLoading: boolean;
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
}

export interface FilmioRemoteReceiverInput {
  enabled?: boolean;
  profileId: string;
  profileName: string;
  section: string;
  isPlayingVod: boolean;
  vodMeta: {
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
    qualityBadge?: string;
    activeServer?: string;
    serverOptions?: RemoteServerOption[];
    torrents?: RemoteTorrentOption[];
    hasPrevEpisode?: boolean;
    hasNextEpisode?: boolean;
    isLoading?: boolean;
    fallbackCurrentTime?: number;
    fallbackDuration?: number;
  } | null;
  liveTv: RemoteLiveTvState | null;
  radio: RemoteRadioState | null;
  music: RemoteMusicState | null;
  handlers: {
    onOpenVod: (payload: {
      item: Record<string, unknown>;
      season?: number;
      episode?: number;
      autoPlay?: boolean;
      startSec?: number;
    }) => void;
    onSelectEpisode: (season: number, episode: number) => void;
    onNextEpisode: () => void;
    onPrevEpisode: () => void;
    onSelectServer: (serverId: string) => void;
    onSelectTorrent: (torrentId: number) => void;
    onClosePlayer: () => void;
    onPlayYouTube?: (video: Record<string, unknown>) => void;
    onPlayTvChannel: (channel: Record<string, unknown>) => void;
    onStepTvChannel: (delta: 1 | -1) => void;
    onCloseTvPlayer: () => void;
    onPlayRadioStation: (station: Record<string, unknown>) => void;
    onStepRadioStation?: (delta: 1 | -1) => void;
    onToggleRadioPlayPause: () => void;
    onStopRadio: () => void;
    onPlayMusicTrack: (track: Record<string, unknown>) => void;
    onMusicTransport: (action: 'toggle' | 'next' | 'prev') => void;
    onNavigateSection: (section: string) => void;
    onRemoteSearchText: (text: string, submit?: boolean) => void;
    onSwitchProfile: (profileId: string) => void;
    onSelectAudioZone?: (zoneId: string) => void;
    onRemoteToast?: (message: string) => void;
  };
}

function dispatchSyntheticTvKey(keyName: string): void {
  const keyMap: Record<string, { key: string; code: string; keyCode: number }> = {
    up: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
    down: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
    left: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
    right: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
    ok: { key: 'Enter', code: 'Enter', keyCode: 13 },
    back: { key: 'Escape', code: 'Escape', keyCode: 27 },
  };
  const spec = keyMap[keyName];
  if (!spec) return;

  if (keyName === 'ok') {
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && typeof active.click === 'function') {
      active.click();
      return;
    }
  }

  const ev = new KeyboardEvent('keydown', {
    key: spec.key,
    code: spec.code,
    bubbles: true,
    cancelable: true,
  });
  Object.defineProperty(ev, 'keyCode', { get: () => spec.keyCode });
  Object.defineProperty(ev, 'which', { get: () => spec.keyCode });
  window.dispatchEvent(ev);
}

export function useFilmioRemoteReceiver(input: FilmioRemoteReceiverInput): void {
  const enabled = input.enabled !== false;
  const inputRef = useRef(input);
  inputRef.current = input;

  const liveVodSnapRef = useRef<LiveVodPlayerSnapshot | null>(null);
  const endpointRef = useRef<ResolvedRemoteEndpoint | null>(null);
  const seenCmdIdsRef = useRef<Set<string>>(new Set());
  const lastPublishedSigRef = useRef<string>('');
  const lastPublishedAtRef = useRef<number>(0);
  const publishTimerRef = useRef<number | null>(null);

  const buildCurrentState = (): RemoteDeviceState => {
    const cur = inputRef.current;
    const deviceId = getOrCreateCurrentDeviceId();
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const deviceName = resolveFriendlyRemoteDeviceName(detectCurrentDeviceName(), ua);
    const deviceType = inferRemoteDeviceKind(deviceName, ua);
    const liveVod = liveVodSnapRef.current;
    const activeVideoEl =
      typeof document !== 'undefined'
        ? document.querySelector<HTMLVideoElement>('video')
        : null;
    const liveVideoBadge = activeVideoEl
      ? formatLiveVideoQualityBadge(activeVideoEl.videoWidth, activeVideoEl.videoHeight)
      : undefined;

    let mode: RemotePlaybackMode = 'idle';
    let vod: RemoteVodState | null = null;
    let liveTv: RemoteLiveTvState | null = cur.liveTv;
    if (cur.isPlayingVod && cur.vodMeta) {
      mode = 'vod';
      vod = {
        id: cur.vodMeta.id,
        imdbId: cur.vodMeta.imdbId,
        kpId: cur.vodMeta.kpId,
        iedemFid: cur.vodMeta.iedemFid,
        name: cur.vodMeta.name,
        nameOriginal: cur.vodMeta.nameOriginal,
        country: cur.vodMeta.country,
        type: cur.vodMeta.type,
        poster: cur.vodMeta.poster,
        backdrop: cur.vodMeta.backdrop,
        year: cur.vodMeta.year,
        season: cur.vodMeta.season,
        episode: cur.vodMeta.episode,
        availableSeasons: cur.vodMeta.availableSeasons,
        episodesInSeason: cur.vodMeta.episodesInSeason,
        releasedCount: cur.vodMeta.releasedCount,
        totalCount: cur.vodMeta.totalCount,
        currentTime: liveVod?.active
          ? liveVod.currentTime
          : Math.max(0, Math.floor(cur.vodMeta.fallbackCurrentTime || 0)),
        duration: liveVod?.active
          ? liveVod.duration
          : Math.max(0, Math.floor(cur.vodMeta.fallbackDuration || 0)),
        paused: liveVod?.active ? liveVod.paused : false,
        muted: liveVod?.active ? liveVod.muted : false,
        volume: liveVod?.active ? liveVod.volume : 1,
        isLoading: Boolean(cur.vodMeta.isLoading || (liveVod?.active && liveVod.isLoading)),
        qualityBadge: cur.vodMeta.qualityBadge || liveVideoBadge,
        activeServer: cur.vodMeta.activeServer,
        serverOptions: cur.vodMeta.serverOptions,
        torrents: cur.vodMeta.torrents,
        activeAudioId: liveVod?.activeAudioId,
        activeAudioLabel: liveVod?.activeAudioLabel,
        audioTracks: liveVod?.audioTracks,
        activeSubId: liveVod?.activeSubId,
        activeSubLabel: liveVod?.activeSubLabel,
        subFontPx: liveVod?.subFontPx,
        subOffsetSec: liveVod?.subOffsetSec,
        subtitleTracks: liveVod?.subtitleTracks,
        hasSkipIntro: liveVod?.hasSkipIntro,
        skipIntroLabel: liveVod?.skipIntroLabel,
        hasPrevEpisode: cur.vodMeta.hasPrevEpisode,
        hasNextEpisode: cur.vodMeta.hasNextEpisode,
      };
    } else if (cur.liveTv) {
      mode = 'live_tv';
      liveTv = {
        ...cur.liveTv,
        qualityBadge: liveVideoBadge || cur.liveTv.qualityBadge,
      };
    } else if (cur.music) {
      mode = 'music';
    } else if (cur.radio) {
      mode = 'radio';
    }

    return {
      deviceId,
      deviceName,
      deviceType,
      profileId: cur.profileId || 'p1',
      profileName: cur.profileName || cur.profileId || 'JEKA',
      updatedAt: Date.now(),
      appOrigin: typeof window !== 'undefined' ? window.location.origin : undefined,
      mode,
      section: cur.section,
      vod,
      liveTv,
      radio: cur.radio,
      music: cur.music,
    };
  };

  const executeIncomingCommand = (cmd: RemoteCommand): void => {
    if (!shouldAcceptRemoteCommand(cmd, seenCmdIdsRef.current)) return;
    seenCmdIdsRef.current.add(cmd.cmdId);
    if (seenCmdIdsRef.current.size > 160) {
      const oldest = seenCmdIdsRef.current.values().next().value;
      if (oldest) seenCmdIdsRef.current.delete(oldest);
    }

    const cur = inputRef.current;
    const h = cur.handlers;
    const p = cmd.payload || {};
    const toast = (msg: string) => {
      if (cur.isPlayingVod) {
        window.dispatchEvent(new CustomEvent('aether:vod-toast', { detail: { message: msg } }));
      }
      h.onRemoteToast?.(msg);
    };

    switch (cmd.type) {
      case 'play_pause':
      case 'play':
      case 'pause': {
        const act = cmd.type === 'play_pause' ? 'toggle' : cmd.type;
        if (cur.isPlayingVod) {
          window.dispatchEvent(
            new CustomEvent('aether:vod-transport', { detail: { action: act } })
          );
        } else if (cur.liveTv) {
          const vid = document.querySelector<HTMLVideoElement>('[data-tv-player-video="true"], video');
          if (vid) {
            if (act === 'pause' || (act === 'toggle' && !vid.paused)) vid.pause();
            else void vid.play().catch(() => {});
          }
        } else if (cur.music) {
          h.onMusicTransport('toggle');
        } else if (cur.radio) {
          h.onToggleRadioPlayPause();
        }
        break;
      }

      case 'seek_by': {
        const deltaSec = Number(p.deltaSec) || 0;
        if (cur.isPlayingVod && deltaSec !== 0) {
          window.dispatchEvent(
            new CustomEvent('aether:vod-seek', { detail: { deltaSec } })
          );
        }
        break;
      }

      case 'seek_to':
      case 'volume_set':
      case 'volume_delta':
      case 'mute_toggle':
      case 'skip_intro':
      case 'what_did_they_say':
      case 'select_subtitle':
      case 'sub_font_delta':
      case 'sub_offset_delta':
      case 'sub_offset_reset':
      case 'sub_snap_now':
      case 'select_audio':
      case 'cycle_fit': {
        if (cur.isPlayingVod) {
          window.dispatchEvent(
            new CustomEvent('aether:remote-vod-cmd', {
              detail: { type: cmd.type, payload: p },
            })
          );
        } else if (cmd.type === 'mute_toggle' || cmd.type === 'volume_set' || cmd.type === 'volume_delta') {
          const media = document.querySelector<HTMLMediaElement>('video, audio');
          if (media) {
            if (cmd.type === 'mute_toggle') {
              media.muted = !media.muted;
              toast(media.muted ? 'Sunet oprit' : 'Sunet pornit');
            } else if (cmd.type === 'volume_set') {
              const v = Math.max(0, Math.min(1, Number(p.volume)));
              if (Number.isFinite(v)) {
                media.volume = v;
                if (v > 0) media.muted = false;
              }
            } else if (cmd.type === 'volume_delta') {
              const d = Number(p.delta) || 0;
              media.volume = Math.max(0, Math.min(1, media.volume + d));
              if (media.volume > 0) media.muted = false;
            }
          }
        }
        break;
      }

      case 'cycle_audio': {
        if (cur.isPlayingVod) {
          window.dispatchEvent(new CustomEvent('aether:vod-toggle-audio'));
        }
        break;
      }

      case 'next_episode':
        if (cur.isPlayingVod) {
          h.onNextEpisode();
          toast('Episodul următor');
        } else if (cur.liveTv) {
          h.onStepTvChannel(1);
        } else if (cur.music) {
          h.onMusicTransport('next');
        } else if (cur.radio) {
          h.onStepRadioStation?.(1);
        }
        break;

      case 'prev_episode':
        if (cur.isPlayingVod) {
          h.onPrevEpisode();
          toast('Episodul anterior');
        } else if (cur.liveTv) {
          h.onStepTvChannel(-1);
        } else if (cur.music) {
          h.onMusicTransport('prev');
        } else if (cur.radio) {
          h.onStepRadioStation?.(-1);
        }
        break;

      case 'select_episode': {
        const targetVodId = typeof p.vodId === 'string' ? p.vodId.trim() : '';
        if (targetVodId && cur.vodMeta?.id && cur.vodMeta.id !== targetVodId) {
          break;
        }
        const season = Number(p.season) || 1;
        const episode = Number(p.episode) || 1;
        h.onSelectEpisode(season, episode);
        toast(`Sezonul ${season} • Episodul ${episode}`);
        break;
      }

      case 'select_server': {
        const serverId = String(p.serverId || '').trim();
        if (serverId) {
          h.onSelectServer(serverId);
          toast(`Sursă schimbată`);
        }
        break;
      }

      case 'select_torrent': {
        const torrentId = Number(p.torrentId);
        if (Number.isFinite(torrentId) && torrentId !== 0) {
          h.onSelectTorrent(torrentId);
          toast('Calitate / Torrent schimbat');
        }
        break;
      }

      case 'close_player':
      case 'stop': {
        if (cur.isPlayingVod) {
          h.onClosePlayer();
        } else if (cur.liveTv) {
          h.onCloseTvPlayer();
        } else if (cur.radio) {
          h.onStopRadio();
        }
        break;
      }

      case 'open_vod': {
        const item = p.item && typeof p.item === 'object' ? (p.item as Record<string, unknown>) : null;
        if (item) {
          if (cur.liveTv) h.onCloseTvPlayer();
          h.onOpenVod({
            item,
            season: typeof p.season === 'number' ? p.season : undefined,
            episode: typeof p.episode === 'number' ? p.episode : undefined,
            autoPlay: p.autoPlay !== false,
            startSec: typeof p.startSec === 'number' ? p.startSec : undefined,
          });
          toast(`Se deschide: ${String(item.name || 'Video')}`);
        }
        break;
      }

      case 'play_youtube': {
        const vid = p.video && typeof p.video === 'object' ? (p.video as Record<string, unknown>) : null;
        if (vid && String(vid.videoId || '').trim()) {
          if (cur.liveTv) h.onCloseTvPlayer();
          if (cur.radio) h.onStopRadio();
          h.onPlayYouTube?.(vid);
          toast(`YouTube: ${String(vid.title || 'Video')}`);
        }
        break;
      }

      case 'play_tv_channel': {
        const ch = p.channel && typeof p.channel === 'object' ? (p.channel as Record<string, unknown>) : null;
        if (ch) {
          if (cur.isPlayingVod) h.onClosePlayer();
          h.onPlayTvChannel(ch);
          toast(`TV Live: ${String(ch.name || 'Canal')}`);
        }
        break;
      }

      case 'tv_channel_step': {
        const delta = Number(p.delta) < 0 ? -1 : 1;
        h.onStepTvChannel(delta);
        break;
      }

      case 'play_radio_station': {
        const st = p.station && typeof p.station === 'object' ? (p.station as Record<string, unknown>) : null;
        if (st) {
          if (cur.isPlayingVod) h.onClosePlayer();
          if (cur.liveTv) h.onCloseTvPlayer();
          h.onPlayRadioStation(st);
          toast(`Radio: ${String(st.name || 'Post')}`);
        }
        break;
      }

      case 'stop_radio':
        h.onStopRadio();
        break;

      case 'play_music_track': {
        const trk = p.track && typeof p.track === 'object' ? (p.track as Record<string, unknown>) : null;
        if (trk) {
          if (cur.isPlayingVod) h.onClosePlayer();
          if (cur.liveTv) h.onCloseTvPlayer();
          h.onPlayMusicTrack(trk);
          toast(`Muzică: ${String(trk.title || 'Piesă')}`);
        }
        break;
      }

      case 'music_transport': {
        const act = p.action === 'next' || p.action === 'prev' ? p.action : 'toggle';
        h.onMusicTransport(act);
        break;
      }

      case 'navigate_section': {
        const target = String(p.section || '').trim();
        if (target) {
          if (cur.isPlayingVod) h.onClosePlayer();
          if (cur.liveTv) h.onCloseTvPlayer();
          h.onNavigateSection(target);
        }
        break;
      }

      case 'dpad': {
        const key = String(p.key || '').toLowerCase();
        if (key === 'home') {
          if (cur.isPlayingVod) h.onClosePlayer();
          if (cur.liveTv) h.onCloseTvPlayer();
          h.onNavigateSection('home');
        } else {
          dispatchSyntheticTvKey(key);
        }
        break;
      }

      case 'text_input': {
        const text = String(p.text ?? '');
        const submit = Boolean(p.submit);
        h.onRemoteSearchText(text, submit);
        break;
      }

      case 'switch_profile': {
        const pid = String(p.profileId || '').trim();
        if (pid) {
          h.onSwitchProfile(pid);
        }
        break;
      }

      case 'select_audio_zone': {
        const zoneId = String(p.zoneId || '').trim();
        if (zoneId && h.onSelectAudioZone) {
          h.onSelectAudioZone(zoneId);
          const label = typeof p.label === 'string' && p.label.trim() ? p.label.trim() : 'Boxă audio';
          toast(`Ieșire audio: ${label}`);
        }
        break;
      }
    }

    // Trigger immediate state republish right after executing a command so /remote reflects the result instantaneously
    window.setTimeout(() => {
      void flushStateNow(true);
    }, 180);
  };

  const flushStateNow = async (force = false): Promise<void> => {
    if (!enabled) return;
    const ep = endpointRef.current;
    if (!ep) return;
    const state = buildCurrentState();
    const sig = computeRemoteDeviceStateSignature(state);
    const now = Date.now();
    // On cloud fallback without SSE, only publish on genuine metadata change or >= 60s heartbeat
    const minIntervalMs = ep.supportsSse ? 1200 : 12_000;
    if (!force && sig === lastPublishedSigRef.current && now - lastPublishedAtRef.current < 60_000) {
      return;
    }
    if (!force && now - lastPublishedAtRef.current < minIntervalMs && sig !== lastPublishedSigRef.current) {
      if (publishTimerRef.current === null) {
        publishTimerRef.current = window.setTimeout(() => {
          publishTimerRef.current = null;
          void flushStateNow(true);
        }, minIntervalMs);
      }
      return;
    }
    lastPublishedSigRef.current = sig;
    lastPublishedAtRef.current = now;
    const res = await publishRemoteDeviceState(state, ep);
    if (res.pendingCommands && res.pendingCommands.length > 0) {
      for (const cmd of res.pendingCommands) {
        executeIncomingCommand(cmd);
      }
    }
  };

  // Listen to live VodNativeHlsPlayer telemetry snapshots
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const onVodSnap = (ev: Event) => {
      const detail = (ev as CustomEvent<LiveVodPlayerSnapshot>).detail;
      if (!detail) return;
      liveVodSnapRef.current = detail.active ? detail : null;
      void flushStateNow(false);
    };
    window.addEventListener('aether:vod-live-snapshot', onVodSnap);
    return () => {
      window.removeEventListener('aether:vod-live-snapshot', onVodSnap);
    };
  }, [enabled]);

  // Connect real-time SSE command channel & lifecycle heartbeat
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    let cancelled = false;
    let subHandle: { close: () => void } | null = null;
    const deviceId = getOrCreateCurrentDeviceId();
    const profileId = input.profileId || 'p1';

    const boot = async () => {
      const ep = await resolveRemoteApiEndpoint();
      if (cancelled) return;
      endpointRef.current = ep;
      if (subHandle) {
        subHandle.close();
        subHandle = null;
      }
      if (ep.supportsSse) {
        subHandle = subscribeDeviceCommands(profileId, deviceId, ep, {
          onCommand: (cmd) => executeIncomingCommand(cmd),
        });
      }
      void flushStateNow(true);
    };

    void boot();

    const onBridgeChanged = () => {
      void boot();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void flushStateNow(true);
      }
    };
    const onPageHide = () => {
      if (endpointRef.current) {
        unregisterRemoteDeviceOnUnload(profileId, deviceId, endpointRef.current);
      }
    };

    // Keep registration fresh every 65s (>= 60s threshold; also keep active background Radio/Music/VOD tabs alive!)
    const keepAliveTimer = window.setInterval(() => {
      const cur = inputRef.current;
      const isActivelyPlaying = Boolean(
        cur.isPlayingVod || cur.liveTv || cur.radio || cur.music
      );
      if (document.visibilityState === 'visible' || isActivelyPlaying) {
        void flushStateNow(true);
      }
    }, 65_000);

    window.addEventListener('aether:local-bridge-changed', onBridgeChanged);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);

    return () => {
      cancelled = true;
      window.clearInterval(keepAliveTimer);
      if (publishTimerRef.current !== null) {
        window.clearTimeout(publishTimerRef.current);
        publishTimerRef.current = null;
      }
      if (subHandle) {
        subHandle.close();
        subHandle = null;
      }
      window.removeEventListener('aether:local-bridge-changed', onBridgeChanged);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
    };
  }, [enabled, input.profileId]);

  // Republish immediately whenever high-level playback mode / title / episode / channel / server changes
  const stateTriggerKey = JSON.stringify({
    p: input.profileId,
    pn: input.profileName,
    sec: input.section,
    vPlay: input.isPlayingVod,
    vId: input.vodMeta?.id,
    vS: input.vodMeta?.season,
    vE: input.vodMeta?.episode,
    vSrv: input.vodMeta?.activeServer,
    vTor: input.vodMeta?.torrents?.find((t) => t.active)?.id,
    vLoad: input.vodMeta?.isLoading,
    vEpCnt: input.vodMeta?.episodesInSeason?.length,
    tvId: input.liveTv?.id,
    tvEpg: input.liveTv?.epgTitle,
    radId: input.radio?.stationuuid,
    radNp: input.radio?.nowPlaying,
    radTitle: input.radio?.trackTitle,
    radArtist: input.radio?.trackArtist,
    radArt: input.radio?.artwork,
    radP: input.radio?.paused,
    musId: input.music?.id,
    musTitle: input.music?.title,
    musArt: input.music?.artwork,
    musDur: Math.floor(Number(input.music?.duration || 0)),
    musP: input.music?.paused,
  });

  useEffect(() => {
    if (!enabled) return;
    void flushStateNow(true);
  }, [enabled, stateTriggerKey]);
}
