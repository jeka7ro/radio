import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildAppleMediaSessionSnapshot,
  buildSilentPcmWavBytes,
  readAppleControlCenterAutoPref,
  shouldForwardAppleMediaSessionPause,
  writeAppleControlCenterAutoPref,
} from '../utils/appleControlCenterHelpers';
import type {
  RemoteCommandType,
  RemoteLiveTvState,
  RemoteMusicState,
  RemoteRadioState,
  RemoteVodState,
} from '../utils/remoteControlProtocol';

interface UseAppleControlCenterBridgeParams {
  activeVod: RemoteVodState | null;
  activeLiveTv: RemoteLiveTvState | null;
  activeRadio: RemoteRadioState | null;
  activeMusic: RemoteMusicState | null;
  shownVodSec: number;
  targetDeviceName: string;
  onSendCommand: (
    type: RemoteCommandType,
    payload?: Record<string, unknown>,
    feedbackLabel?: string
  ) => Promise<void> | void;
  onToast?: (msg: string) => void;
}

const KEEPALIVE_AAC_PATH = '/audio/remote-keepalive.m4a';

/**
 * Automatic Apple Control Center / iPadOS & iOS Lock Screen / Dynamic Island / macOS Now Playing bridge
 * with persisted ON/OFF override.
 *
 * WebKit / iPadOS Safari requirements satisfied:
 * 1. Real DOM-mounted `<audio>` element (attached to `document.body`, NOT detached, NOT `display:none`)
 *    preloaded with a real HTTP Range-capable 44.1 kHz stereo AAC `.m4a` (`Accept-Ranges: bytes`, 206)
 *    plus a Blob WAV `<source>` fallback.
 * 2. `volume = 1.0` and `muted = false` (the `.m4a` file itself is -90 dBFS physically silent, so it
 *    emits zero audible sound while passing Apple/Chromium audibility heuristics).
 * 3. `navigator.audioSession.type = 'playback'` so the hardware Silent Switch does not hide Control Center.
 * 4. Automatic activation: tries once on media start when allowed by the browser, and arms a passive
 *    capture listener (`touchend` / `click` / `keydown`) so ANY first touch anywhere in `/remote`
 *    synchronously unlocks iOS/iPadOS Safari playback without needing a tap on the dedicated button.
 * 5. Re-applies `navigator.mediaSession.metadata`, `playbackState`, `setPositionState`, and all action
 *    handlers AFTER `loadedmetadata` and `playing` events fire (because iPadOS AVPlayer resets
 *    `MPNowPlayingInfoCenter` when transitioning into playback).
 * 6. Seamless `timeupdate` rewind before natural EOF so CoreAudio never tears down the audio session.
 */
export function useAppleControlCenterBridge({
  activeVod,
  activeLiveTv,
  activeRadio,
  activeMusic,
  shownVodSec,
  targetDeviceName,
  onSendCommand,
  onToast,
}: UseAppleControlCenterBridgeParams) {
  const isSupported =
    typeof window !== 'undefined' && typeof HTMLAudioElement !== 'undefined';

  const hasMediaSessionApi =
    typeof navigator !== 'undefined' && 'mediaSession' in navigator;

  const [isAutoEnabled, setIsAutoEnabled] = useState<boolean>(() =>
    readAppleControlCenterAutoPref()
  );
  const [isActive, setIsActive] = useState<boolean>(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const isActiveRef = useRef<boolean>(false);
  isActiveRef.current = isActive;
  const isAutoEnabledRef = useRef<boolean>(isAutoEnabled);
  isAutoEnabledRef.current = isAutoEnabled;
  const activationInFlightRef = useRef<boolean>(false);
  const autoAttemptedRef = useRef<boolean>(false);
  const wasInterruptedExternallyRef = useRef<boolean>(false);
  const internalPauseGuardRef = useRef<boolean>(false);
  const lastPositionPushAtRef = useRef<number>(0);
  const lastAudioPauseAtRef = useRef<number>(0);
  const lastAudioInterruptionAtRef = useRef<number>(0);
  const pendingMediaPauseTimerRef = useRef<number | null>(null);

  const cancelPendingMediaPause = useCallback(() => {
    if (pendingMediaPauseTimerRef.current !== null) {
      window.clearTimeout(pendingMediaPauseTimerRef.current);
      pendingMediaPauseTimerRef.current = null;
    }
  }, []);

  const snapshot = useMemo(
    () =>
      buildAppleMediaSessionSnapshot({
        activeVod,
        activeLiveTv,
        activeRadio,
        activeMusic,
        shownVodSec,
        targetDeviceName,
      }),
    [activeVod, activeLiveTv, activeRadio, activeMusic, shownVodSec, targetDeviceName]
  );

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const onSendCommandRef = useRef(onSendCommand);
  onSendCommandRef.current = onSendCommand;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  const clearMediaSessionHandlers = useCallback(() => {
    if (!hasMediaSessionApi) return;
    const ms = navigator.mediaSession;
    const actions: MediaSessionAction[] = [
      'play',
      'pause',
      'seekbackward',
      'seekforward',
      'seekto',
      'previoustrack',
      'nexttrack',
      'stop',
    ];
    for (const act of actions) {
      try {
        ms.setActionHandler(act, null);
      } catch {
        // unsupported action
      }
    }
    try {
      ms.playbackState = 'none';
      ms.metadata = null;
    } catch {
      // ignore
    }
  }, [hasMediaSessionApi]);

  const stopBridge = useCallback(
    (silent = false) => {
      cancelPendingMediaPause();
      activationInFlightRef.current = false;
      isActiveRef.current = false;
      const el = audioRef.current;
      if (el) {
        internalPauseGuardRef.current = true;
        try {
          el.pause();
          el.currentTime = 0;
        } catch {
          // ignore
        }
        window.setTimeout(() => {
          internalPauseGuardRef.current = false;
        }, 150);
      }
      clearMediaSessionHandlers();
      setIsActive(false);
      if (!silent) {
        onToastRef.current?.('Panou Control Apple oprit');
      }
    },
    [cancelPendingMediaPause, clearMediaSessionHandlers]
  );

  const registerMediaSessionHandlers = useCallback(() => {
    if (!hasMediaSessionApi) return;
    const ms = navigator.mediaSession;

    const safeSet = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // ignore unsupported handler
      }
    };

    safeSet('play', () => {
      cancelPendingMediaPause();
      const now = Date.now();
      const msSinceInterruption =
        lastAudioInterruptionAtRef.current > 0
          ? now - lastAudioInterruptionAtRef.current
          : -1;
      const el = audioRef.current;
      if (el && el.paused) {
        void el.play().catch(() => {});
      }
      // Never auto-unpause a manually paused TV simply because an iPhone phone call ended
      if (
        !snapshotRef.current.isPlaying &&
        !(msSinceInterruption >= 0 && msSinceInterruption < 2500)
      ) {
        void onSendCommandRef.current('play_pause');
      }
      try {
        ms.playbackState = 'playing';
      } catch {
        // ignore
      }
    });

    safeSet('pause', () => {
      cancelPendingMediaPause();
      // Coalesce 280ms so iOS AVAudioSession phone-call / Siri / app interruptions
      // (which fire mediaSession.pause alongside el.onpause + audioSession.state='interrupted')
      // are detected and NEVER pause the Living Room TV!
      pendingMediaPauseTimerRef.current = window.setTimeout(() => {
        pendingMediaPauseTimerRef.current = null;
        const now = Date.now();
        const el = audioRef.current;
        const navWithAudioSession = navigator as Navigator & {
          audioSession?: { state?: string };
        };
        const allowPause = shouldForwardAppleMediaSessionPause({
          snapshotIsPlaying: snapshotRef.current.isPlaying,
          isBridgeActive: isActiveRef.current,
          audioElementPaused: Boolean(!el || el.paused),
          wasInterruptedExternally: wasInterruptedExternallyRef.current,
          audioSessionState: navWithAudioSession.audioSession?.state ?? null,
          msSinceLastAudioPause:
            lastAudioPauseAtRef.current > 0 ? now - lastAudioPauseAtRef.current : -1,
          msSinceAudioInterruption:
            lastAudioInterruptionAtRef.current > 0
              ? now - lastAudioInterruptionAtRef.current
              : -1,
        });
        if (!allowPause) {
          return;
        }
        void onSendCommandRef.current('play_pause');
        try {
          ms.playbackState = 'paused';
        } catch {
          // ignore
        }
      }, 280);
    });

    safeSet('seekbackward', (details) => {
      const offset = Math.max(5, Math.round(details?.seekOffset || 15));
      void onSendCommandRef.current('seek_by', { deltaSec: -offset });
    });

    safeSet('seekforward', (details) => {
      const offset = Math.max(5, Math.round(details?.seekOffset || 15));
      void onSendCommandRef.current('seek_by', { deltaSec: offset });
    });

    safeSet('seekto', (details) => {
      if (typeof details?.seekTime === 'number' && Number.isFinite(details.seekTime)) {
        void onSendCommandRef.current('seek_to', {
          seconds: Math.max(0, Math.round(details.seekTime)),
        });
      }
    });

    safeSet('previoustrack', () => {
      if (snapshotRef.current.mediaKind === 'live_tv') {
        void onSendCommandRef.current('tv_channel_step', { delta: -1 });
      } else if (snapshotRef.current.mediaKind === 'music') {
        void onSendCommandRef.current('music_transport', { action: 'prev' });
      } else {
        void onSendCommandRef.current('prev_episode');
      }
    });

    safeSet('nexttrack', () => {
      if (snapshotRef.current.mediaKind === 'live_tv') {
        void onSendCommandRef.current('tv_channel_step', { delta: 1 });
      } else if (snapshotRef.current.mediaKind === 'music') {
        void onSendCommandRef.current('music_transport', { action: 'next' });
      } else {
        void onSendCommandRef.current('next_episode');
      }
    });

    safeSet('stop', () => {
      // Never kill TV playback on iOS audio-session stop (fired during call teardown / background eviction)
      stopBridge(true);
    });
  }, [cancelPendingMediaPause, hasMediaSessionApi, stopBridge]);

  const syncMetadataAndPosition = useCallback(
    (forcePosition = false) => {
      const snap = snapshotRef.current;
      if (!snap.hasMedia) return;

      // Always keep the DOM <audio> title synced (iPadOS Safari reads this even on plain HTTP)
      if (audioRef.current) {
        audioRef.current.title = `${snap.title} · ${snap.artist}`;
      }

      if (!hasMediaSessionApi) return;
      const ms = navigator.mediaSession;
      try {
        const absArt =
          snap.artworkUrl.startsWith('http://') || snap.artworkUrl.startsWith('https://')
            ? snap.artworkUrl
            : `${window.location.origin}${snap.artworkUrl.startsWith('/') ? '' : '/'}${snap.artworkUrl}`;

        ms.metadata = new MediaMetadata({
          title: snap.title,
          artist: snap.artist,
          album: snap.album,
          artwork: [
            { src: absArt, sizes: '96x96', type: 'image/jpeg' },
            { src: absArt, sizes: '192x192', type: 'image/jpeg' },
            { src: absArt, sizes: '512x512', type: 'image/jpeg' },
          ],
        });
        ms.playbackState = snap.isPlaying ? 'playing' : 'paused';

        const now = Date.now();
        const elReady = !audioRef.current || audioRef.current.readyState >= 1;
        if (
          elReady &&
          typeof ms.setPositionState === 'function' &&
          snap.durationSec > 0 &&
          (forcePosition || now - lastPositionPushAtRef.current >= 4000)
        ) {
          lastPositionPushAtRef.current = now;
          ms.setPositionState({
            duration: snap.durationSec,
            position: Math.min(snap.durationSec, Math.max(0, snap.positionSec)),
            playbackRate: 1,
          });
        }
      } catch {
        // ignore MediaSession quirks
      }
    },
    [hasMediaSessionApi]
  );

  // Mount & preload the real DOM <audio> element on mount so user tap calls el.play() synchronously
  useEffect(() => {
    if (!isSupported || typeof document === 'undefined') return;

    const el = document.createElement('audio');
    el.setAttribute('data-filmio-control-center-driver', 'true');
    el.loop = true;
    el.muted = false;
    el.volume = 1.0;
    el.preload = 'auto';
    el.setAttribute('playsinline', '');
    el.setAttribute('webkit-playsinline', '');
    el.setAttribute('aria-hidden', 'true');
    // Kept in DOM & non-display:none so iPadOS/iOS WebKit registers AVAudioSession / NowPlaying
    el.style.position = 'fixed';
    el.style.left = '0';
    el.style.bottom = '0';
    el.style.width = '1px';
    el.style.height = '1px';
    el.style.opacity = '0.001';
    el.style.pointerEvents = 'none';
    el.style.zIndex = '-1';

    // Primary source: real server-served 44.1 kHz stereo AAC with HTTP 206 Range support
    const aacSource = document.createElement('source');
    aacSource.src = KEEPALIVE_AAC_PATH;
    aacSource.type = 'audio/mp4';
    el.appendChild(aacSource);

    // Fallback source: local in-memory WAV Blob
    try {
      const wavBytes = buildSilentPcmWavBytes(15, 44100);
      const blob = new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);
      blobUrlRef.current = url;
      const wavSource = document.createElement('source');
      wavSource.src = url;
      wavSource.type = 'audio/wav';
      el.appendChild(wavSource);
    } catch {
      // ignore fallback blob creation errors
    }

    const onPlaying = () => {
      if ((!isActiveRef.current && !activationInFlightRef.current) || !isAutoEnabledRef.current) {
        return;
      }
      activationInFlightRef.current = false;
      isActiveRef.current = true;
      setIsActive(true);
      registerMediaSessionHandlers();
      syncMetadataAndPosition(true);
      // Re-apply shortly after iPadOS AVPlayer initializes MPNowPlayingInfoCenter
      window.setTimeout(() => {
        if (!isActiveRef.current) return;
        registerMediaSessionHandlers();
        syncMetadataAndPosition(true);
      }, 300);
    };

    const onLoadedMetadata = () => {
      if (!isActiveRef.current) return;
      syncMetadataAndPosition(true);
    };

    // Seamless loop rewind before natural EOF so iOS CoreAudio never terminates the session
    const onTimeUpdate = () => {
      if (!isActiveRef.current) return;
      if (Number.isFinite(el.duration) && el.duration > 5 && el.currentTime >= el.duration - 2) {
        try {
          el.currentTime = 0.5;
        } catch {
          // ignore
        }
      }
    };

    const onPause = () => {
      if (internalPauseGuardRef.current) return;
      // External interruption (incoming Phone Call / FaceTime / Siri / Spotify / YouTube took iOS audio focus)
      cancelPendingMediaPause();
      lastAudioPauseAtRef.current = Date.now();
      lastAudioInterruptionAtRef.current = Date.now();
      activationInFlightRef.current = false;
      isActiveRef.current = false;
      wasInterruptedExternallyRef.current = true;
      setIsActive(false);
    };

    const navAudioSession = (
      navigator as Navigator & {
        audioSession?: EventTarget & { state?: string };
      }
    ).audioSession;
    const onAudioSessionStateChange = () => {
      const st = navAudioSession?.state;
      if (st === 'interrupted' || st === 'inactive') {
        cancelPendingMediaPause();
        lastAudioInterruptionAtRef.current = Date.now();
        wasInterruptedExternallyRef.current = true;
        activationInFlightRef.current = false;
        isActiveRef.current = false;
        setIsActive(false);
      }
    };
    if (navAudioSession && typeof navAudioSession.addEventListener === 'function') {
      try {
        navAudioSession.addEventListener('statechange', onAudioSessionStateChange);
      } catch {
        // ignore
      }
    }

    el.addEventListener('playing', onPlaying);
    el.addEventListener('loadedmetadata', onLoadedMetadata);
    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('pause', onPause);

    document.body.appendChild(el);
    audioRef.current = el;

    return () => {
      cancelPendingMediaPause();
      if (navAudioSession && typeof navAudioSession.removeEventListener === 'function') {
        try {
          navAudioSession.removeEventListener('statechange', onAudioSessionStateChange);
        } catch {
          // ignore
        }
      }
      el.removeEventListener('playing', onPlaying);
      el.removeEventListener('loadedmetadata', onLoadedMetadata);
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('pause', onPause);
      internalPauseGuardRef.current = true;
      try {
        el.pause();
        el.remove();
      } catch {
        // ignore
      }
      audioRef.current = null;
      if (blobUrlRef.current) {
        try {
          URL.revokeObjectURL(blobUrlRef.current);
        } catch {
          // ignore
        }
        blobUrlRef.current = null;
      }
      clearMediaSessionHandlers();
    };
  }, [
    isSupported,
    cancelPendingMediaPause,
    registerMediaSessionHandlers,
    syncMetadataAndPosition,
    clearMediaSessionHandlers,
  ]);

  const tryActivate = useCallback(
    (opts: { fromUserGesture: boolean; showFeedback: boolean }) => {
      if (!isSupported || !isAutoEnabledRef.current || !snapshotRef.current.hasMedia) {
        return;
      }
      if (isActiveRef.current || activationInFlightRef.current) {
        return;
      }

      const el = audioRef.current;
      if (!el) return;

      activationInFlightRef.current = true;

      // Switch iOS/iPadOS Safari from 'ambient' to 'playback' audio session (bypasses Silent Switch)
      try {
        const navWithAudioSession = navigator as Navigator & {
          audioSession?: { type: string };
        };
        if (navWithAudioSession.audioSession) {
          navWithAudioSession.audioSession.type = 'playback';
        }
      } catch {
        // ignore
      }

      el.muted = false;
      el.volume = 1.0;
      el.title = `${snapshotRef.current.title} · ${snapshotRef.current.artist}`;

      if (opts.fromUserGesture) {
        registerMediaSessionHandlers();
        syncMetadataAndPosition(true);
      }

      let playPromise: Promise<void> | undefined;
      try {
        playPromise = el.play();
      } catch {
        activationInFlightRef.current = false;
        isActiveRef.current = false;
        setIsActive(false);
        if (opts.fromUserGesture) {
          clearMediaSessionHandlers();
        }
        if (opts.showFeedback) {
          onToastRef.current?.('Nu s-a putut activa Panoul de Control (permisiune audio)');
        }
        return;
      }

      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            activationInFlightRef.current = false;
            if (!isAutoEnabledRef.current || !snapshotRef.current.hasMedia) {
              stopBridge(true);
              return;
            }
            isActiveRef.current = true;
            setIsActive(true);
            registerMediaSessionHandlers();
            syncMetadataAndPosition(true);
            if (opts.showFeedback) {
              onToastRef.current?.('Activ în Panoul de Control Apple & Lock Screen');
            }
          })
          .catch(() => {
            activationInFlightRef.current = false;
            isActiveRef.current = false;
            setIsActive(false);
            if (opts.fromUserGesture) {
              clearMediaSessionHandlers();
            }
            if (opts.showFeedback) {
              onToastRef.current?.('Nu s-a putut activa Panoul de Control (permisiune audio)');
            }
          });
      } else {
        activationInFlightRef.current = false;
        isActiveRef.current = true;
        setIsActive(true);
        registerMediaSessionHandlers();
        syncMetadataAndPosition(true);
        if (opts.showFeedback) {
          onToastRef.current?.('Activ în Panoul de Control Apple & Lock Screen');
        }
      }
    },
    [
      isSupported,
      stopBridge,
      registerMediaSessionHandlers,
      syncMetadataAndPosition,
      clearMediaSessionHandlers,
    ]
  );

  /**
   * Explicit ON/OFF override on the Now Playing card pill.
   * Turning OFF persists in localStorage so automatic first-touch activation stays paused.
   */
  const toggleControlCenter = useCallback(() => {
    if (!isSupported) {
      onToastRef.current?.('Browserul nu suportă Panoul de Control Media');
      return;
    }
    if (isActiveRef.current) {
      isAutoEnabledRef.current = false;
      setIsAutoEnabled(false);
      writeAppleControlCenterAutoPref(false);
      stopBridge(false);
      return;
    }
    if (!snapshotRef.current.hasMedia) {
      onToastRef.current?.('Pornește mai întâi un film, serial, TV sau Radio');
      return;
    }

    isAutoEnabledRef.current = true;
    setIsAutoEnabled(true);
    writeAppleControlCenterAutoPref(true);
    wasInterruptedExternallyRef.current = false;
    tryActivate({ fromUserGesture: true, showFeedback: true });
  }, [isSupported, stopBridge, tryActivate]);

  // Automatic activation: try silently once on media start + unlock synchronously on ANY first touch/tap in /remote
  useEffect(() => {
    if (!snapshot.hasMedia) {
      autoAttemptedRef.current = false;
      wasInterruptedExternallyRef.current = false;
      return;
    }
    if (!isSupported || !isAutoEnabled || isActive) return;

    const isVisible =
      typeof document === 'undefined' || document.visibilityState === 'visible';
    if (isVisible && !autoAttemptedRef.current && !wasInterruptedExternallyRef.current) {
      autoAttemptedRef.current = true;
      tryActivate({ fromUserGesture: false, showFeedback: false });
    }

    const onFirstUserGesture = (ev: Event) => {
      if (isActiveRef.current || activationInFlightRef.current) return;
      if (!isAutoEnabledRef.current || !snapshotRef.current.hasMedia) return;
      const target = ev.target as Element | null;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest('[data-control-center-toggle="true"]')
      ) {
        return;
      }
      wasInterruptedExternallyRef.current = false;
      tryActivate({ fromUserGesture: true, showFeedback: false });
    };

    const gestureEvents: Array<keyof WindowEventMap> = ['touchend', 'click', 'keydown'];
    const listenerOpts: AddEventListenerOptions = { capture: true, passive: true };
    for (const evt of gestureEvents) {
      window.addEventListener(evt, onFirstUserGesture, listenerOpts);
    }

    return () => {
      for (const evt of gestureEvents) {
        window.removeEventListener(evt, onFirstUserGesture, listenerOpts);
      }
    };
  }, [isSupported, isAutoEnabled, isActive, snapshot.hasMedia, tryActivate]);

  // Keep Apple Control Center synced when TV state updates; auto-stop when TV goes idle
  useEffect(() => {
    if (!isActive) return;
    if (!snapshot.hasMedia) {
      stopBridge(true);
      return;
    }
    syncMetadataAndPosition(false);
  }, [
    isActive,
    snapshot.hasMedia,
    snapshot.title,
    snapshot.artist,
    snapshot.album,
    snapshot.artworkUrl,
    snapshot.isPlaying,
    snapshot.durationSec,
    snapshot.positionSec,
    syncMetadataAndPosition,
    stopBridge,
  ]);

  return {
    isSupported,
    isActive,
    isAutoEnabled,
    toggleControlCenter,
  };
}
