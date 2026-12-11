import type {
  RemoteLiveTvState,
  RemoteMusicState,
  RemoteRadioState,
  RemoteVodState,
} from './remoteControlProtocol';

export const APPLE_CONTROL_CENTER_AUTO_STORAGE_KEY = 'filmio_apple_cc_auto_v1';

/**
 * Reads the persisted auto-activation preference for Apple Control Center.
 * Defaults to `true` (auto-arm on load + first touch anywhere in /remote) unless the user
 * explicitly toggled it OFF (`'0'` / `'false'`).
 */
export function readAppleControlCenterAutoPref(
  storage?: Pick<Storage, 'getItem'> | null
): boolean {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!store) return true;
    const raw = store.getItem(APPLE_CONTROL_CENTER_AUTO_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function writeAppleControlCenterAutoPref(
  enabled: boolean,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!store) return;
    store.setItem(APPLE_CONTROL_CENTER_AUTO_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

export interface AppleMediaSessionSnapshot {
  hasMedia: boolean;
  title: string;
  artist: string;
  album: string;
  artworkUrl: string;
  isPlaying: boolean;
  durationSec: number;
  positionSec: number;
  mediaKind: 'vod' | 'live_tv' | 'radio' | 'music' | 'idle';
}

/**
 * Generates an in-memory 16-bit mono PCM WAV buffer with inaudible -90 dBFS dither
 * so iOS/iPadOS/macOS WebKit keeps AVAudioSession active for Control Center & Lock Screen
 * Now Playing without emitting any audible sound or using network bandwidth.
 */
export function buildSilentPcmWavBytes(durationSec = 10, sampleRate = 8000): Uint8Array {
  const safeDuration = Math.max(1, Math.min(30, Math.round(durationSec)));
  const safeRate = Math.max(8000, Math.min(44100, Math.round(sampleRate)));
  const numChannels = 1;
  const bitsPerSample = 16;
  const numSamples = safeDuration * safeRate;
  const dataByteLength = numSamples * numChannels * (bitsPerSample / 8);
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, safeRate, true);
  view.setUint32(28, safeRate * numChannels * (bitsPerSample / 8), true); // ByteRate
  view.setUint16(32, numChannels * (bitsPerSample / 8), true); // BlockAlign
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);

  // Sub-audible 1-LSB alternating pulse every 64 samples (-90.3 dBFS, completely silent)
  // prevents iOS CoreAudio zero-frame suspension while remaining physically inaudible.
  for (let i = 0; i < numSamples; i += 64) {
    view.setInt16(44 + i * 2, (i / 64) % 2 === 0 ? 1 : -1, true);
  }

  return new Uint8Array(buffer);
}

/**
 * Computes sanitized MediaSession metadata & clamped position state for Apple Control Center
 * / Lock Screen / Dynamic Island / Apple Watch / macOS Now Playing.
 */
export function buildAppleMediaSessionSnapshot(params: {
  activeVod: RemoteVodState | null;
  activeLiveTv: RemoteLiveTvState | null;
  activeRadio: RemoteRadioState | null;
  activeMusic: RemoteMusicState | null;
  shownVodSec: number;
  targetDeviceName: string;
}): AppleMediaSessionSnapshot {
  const devName = (params.targetDeviceName || 'LG Smart TV').trim();
  const fallbackArt = '/icons/remote-512.png';

  if (params.activeVod) {
    const v = params.activeVod;
    const epLabel =
      v.type === 'series' && v.season && v.episode
        ? `S${v.season}:E${v.episode}`
        : v.year || 'Film';
    const rawDur = Number(v.duration || 0);
    const durationSec = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 0;
    const rawPos = Number(params.shownVodSec || v.currentTime || 0);
    const positionSec =
      durationSec > 0 && Number.isFinite(rawPos)
        ? Math.min(durationSec, Math.max(0, rawPos))
        : 0;
    return {
      hasMedia: true,
      title: v.name || 'Filmio TV',
      artist: `${epLabel} · ${devName}`,
      album: `Filmio Remote${v.qualityBadge ? ` · ${v.qualityBadge}` : ''}`,
      artworkUrl: v.poster || v.backdrop || fallbackArt,
      isPlaying: !v.paused,
      durationSec,
      positionSec,
      mediaKind: 'vod',
    };
  }

  if (params.activeLiveTv) {
    const tv = params.activeLiveTv;
    return {
      hasMedia: true,
      title: tv.name || 'TV Live',
      artist: tv.epgTitle ? `${tv.epgTitle} · ${devName}` : `TV Live · ${devName}`,
      album: 'Filmio Remote · TV Live',
      artworkUrl: tv.logo || fallbackArt,
      isPlaying: !tv.paused,
      durationSec: 0,
      positionSec: 0,
      mediaKind: 'live_tv',
    };
  }

  if (params.activeRadio) {
    const r = params.activeRadio;
    return {
      hasMedia: true,
      title: r.name || 'Radio Live',
      artist: r.nowPlaying ? `${r.nowPlaying} · ${devName}` : `Radio Live · ${devName}`,
      album: 'Filmio Remote · Radio',
      artworkUrl: r.favicon || fallbackArt,
      isPlaying: !r.paused,
      durationSec: 0,
      positionSec: 0,
      mediaKind: 'radio',
    };
  }

  if (params.activeMusic) {
    const m = params.activeMusic;
    return {
      hasMedia: true,
      title: m.title || 'Muzică',
      artist: m.artist ? `${m.artist} · ${devName}` : devName,
      album: 'Filmio Remote · Muzică',
      artworkUrl: m.artwork || fallbackArt,
      isPlaying: !m.paused,
      durationSec: 0,
      positionSec: 0,
      mediaKind: 'music',
    };
  }

  return {
    hasMedia: false,
    title: '',
    artist: '',
    album: '',
    artworkUrl: fallbackArt,
    isPlaying: false,
    durationSec: 0,
    positionSec: 0,
    mediaKind: 'idle',
  };
}
