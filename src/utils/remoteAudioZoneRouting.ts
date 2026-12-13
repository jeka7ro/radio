import type { AudioZoneInfo } from '../server/audioZonesProtocol';
import type { Station } from '../types/radio';
import type { RemoteMusicState, RemoteRadioState } from './remoteControlProtocol';

export interface RemoteZoneRadioSession {
  zoneId: string;
  zoneName: string;
  station: Station;
  playing: boolean;
}

export interface RemotePlaybackOwnerInput {
  hasActiveVod: boolean;
  hasActiveLiveTv: boolean;
  tvActiveRadio: RemoteRadioState | null;
  tvActiveMusic: RemoteMusicState | null;
  zoneRadioState: RemoteZoneRadioSession | null;
  activeHardwareAudioZone: AudioZoneInfo | null;
}

export interface RemotePlaybackOwnerResult {
  owner: 'tv_vod_or_live' | 'hardware_radio' | 'hardware_zone' | 'tv_media' | 'none';
  playingHardwareZone: AudioZoneInfo | null;
  hardwareOnlyZoneId: string | null;
}

/**
 * Decides whether /remote controls & Now Playing belong to a QNAP hardware speaker
 * (Devialet Phantom / Sonos) or the selected TV/Mac screen.
 *
 * Key invariant: an actively playing or user-transferred hardware speaker (e.g. Phantom)
 * MUST take precedence over a paused/leftover Radio or Music session on Mac/TV!
 */
export function resolveRemoteActivePlaybackOwner(
  input: RemotePlaybackOwnerInput
): RemotePlaybackOwnerResult {
  if (input.hasActiveVod || input.hasActiveLiveTv) {
    return {
      owner: 'tv_vod_or_live',
      playingHardwareZone: null,
      hardwareOnlyZoneId: null,
    };
  }

  const tvPlayingRadio = Boolean(input.tvActiveRadio && !input.tvActiveRadio.paused);
  const tvPlayingMusic = Boolean(input.tvActiveMusic && !input.tvActiveMusic.paused);

  // 1. Explicit hardware radio session started/transferred from /remote ALWAYS wins unless TV/Mac actively started playing
  if (input.zoneRadioState && (input.zoneRadioState.playing || (!tvPlayingRadio && !tvPlayingMusic))) {
    return {
      owner: 'hardware_radio',
      playingHardwareZone: input.activeHardwareAudioZone,
      hardwareOnlyZoneId: input.zoneRadioState.zoneId,
    };
  }

  // 2. Explicitly selected hardware zone (Phantom / Sonos) with a loaded track
  const hwZone = input.activeHardwareAudioZone;
  const hwHasTrack = Boolean(
    hwZone &&
      hwZone.online &&
      hwZone.currentTrack &&
      (hwZone.transportState === 'PLAYING' || hwZone.transportState === 'PAUSED')
  );
  if (hwHasTrack && hwZone) {
    const hwPlaying = hwZone.transportState === 'PLAYING';
    if (hwPlaying || (!tvPlayingRadio && !tvPlayingMusic)) {
      return {
        owner: 'hardware_zone',
        playingHardwareZone: hwZone,
        hardwareOnlyZoneId: hwZone.id,
      };
    }
  }

  if (input.tvActiveRadio || input.tvActiveMusic) {
    return {
      owner: 'tv_media',
      playingHardwareZone: null,
      hardwareOnlyZoneId: null,
    };
  }

  return {
    owner: 'none',
    playingHardwareZone: null,
    hardwareOnlyZoneId: null,
  };
}

export type RemoteAudioTransferAction =
  | {
      kind: 'transfer_radio';
      targetZoneId: string;
      station: Station;
      stopLocalDeviceRadio: boolean;
    }
  | {
      kind: 'transfer_music';
      targetZoneId: string;
      track: {
        id: string;
        title: string;
        artist: string;
        album?: string;
        cover?: string;
        durationSec: number;
      };
      startSec: number;
      pauseLocalDeviceMusic: boolean;
    }
  | {
      kind: 'return_radio_to_device';
      prevZoneId: string;
      station: Station;
    }
  | {
      kind: 'stop_hardware_zone';
      prevZoneId: string;
    }
  | {
      kind: 'arm_zone';
      targetZoneId: string;
    };

export function resolveRemoteAudioTransferAction(params: {
  nextZoneId: string;
  localZoneId: string;
  pickedZone: AudioZoneInfo | null;
  zoneRadioState: RemoteZoneRadioSession | null;
  tvActiveRadio: RemoteRadioState | null;
  matchedRadioStation: Station | null;
  tvActiveMusic: RemoteMusicState | null;
  playingHardwareZone: AudioZoneInfo | null;
  liveMusicSec?: number;
}): RemoteAudioTransferAction {
  const {
    nextZoneId,
    localZoneId,
    pickedZone,
    zoneRadioState,
    tvActiveRadio,
    matchedRadioStation,
    tvActiveMusic,
    playingHardwareZone,
    liveMusicSec,
  } = params;

  // Switching BACK to local device ("Acest dispozitiv")
  if (nextZoneId === localZoneId || !pickedZone) {
    if (zoneRadioState?.playing) {
      return {
        kind: 'return_radio_to_device',
        prevZoneId: zoneRadioState.zoneId,
        station: zoneRadioState.station,
      };
    }
    if (playingHardwareZone && playingHardwareZone.transportState === 'PLAYING') {
      return {
        kind: 'stop_hardware_zone',
        prevZoneId: playingHardwareZone.id,
      };
    }
    return { kind: 'arm_zone', targetZoneId: localZoneId };
  }

  if (!pickedZone.online) {
    return { kind: 'arm_zone', targetZoneId: pickedZone.id };
  }

  // 1. Hardware radio already active on another speaker -> transfer seamlessly to picked speaker
  if (zoneRadioState && (zoneRadioState.playing || !tvActiveMusic)) {
    if (zoneRadioState.zoneId !== pickedZone.id || !zoneRadioState.playing) {
      return {
        kind: 'transfer_radio',
        targetZoneId: pickedZone.id,
        station: zoneRadioState.station,
        stopLocalDeviceRadio: Boolean(tvActiveRadio),
      };
    }
    return { kind: 'arm_zone', targetZoneId: pickedZone.id };
  }

  // 2. Radio active (playing OR paused) on selected Mac/TV device -> immediately transfer to Phantom / Sonos!
  if (tvActiveRadio) {
    const streamUrl = (
      tvActiveRadio.streamUrl ||
      matchedRadioStation?.url_resolved ||
      matchedRadioStation?.url ||
      ''
    ).trim();
    if (streamUrl) {
      const station: Station = matchedRadioStation
        ? {
            ...matchedRadioStation,
            url: matchedRadioStation.url || streamUrl,
            url_resolved: matchedRadioStation.url_resolved || streamUrl,
          }
        : {
            stationuuid: tvActiveRadio.stationuuid || `remote_${Date.now()}`,
            name: tvActiveRadio.name || 'Radio Live',
            url: streamUrl,
            url_resolved: streamUrl,
            homepage: '',
            favicon: tvActiveRadio.favicon || tvActiveRadio.artwork || '',
            tags: 'radio',
            country: tvActiveRadio.country || '',
            countrycode: '',
            language: '',
            votes: 0,
            codec: 'MP3',
            bitrate: 128,
            hls: /\.m3u8(\?|$)/i.test(streamUrl) ? 1 : 0,
            clickcount: 0,
          };
      return {
        kind: 'transfer_radio',
        targetZoneId: pickedZone.id,
        station,
        stopLocalDeviceRadio: true,
      };
    }
  }

  // 3. Music active (playing OR paused) on selected Mac/TV device -> immediately transfer to Phantom / Sonos!
  if (tvActiveMusic && tvActiveMusic.title) {
    return {
      kind: 'transfer_music',
      targetZoneId: pickedZone.id,
      track: {
        id: tvActiveMusic.id || `remote_music_${Date.now()}`,
        title: tvActiveMusic.title,
        artist: tvActiveMusic.artist || 'Filmio Music',
        album: tvActiveMusic.album,
        cover: tvActiveMusic.artwork,
        durationSec: Math.max(0, Math.round(tvActiveMusic.duration || 200)),
      },
      startSec: Math.max(
        0,
        Math.floor(
          typeof liveMusicSec === 'number' && liveMusicSec > 0
            ? liveMusicSec
            : tvActiveMusic.currentTime || 0
        )
      ),
      pauseLocalDeviceMusic: !tvActiveMusic.paused,
    };
  }

  // 4. Music active on another hardware speaker -> transfer to picked speaker (e.g. Sonos -> Phantom!)
  if (
    playingHardwareZone?.currentTrack &&
    !playingHardwareZone.currentTrack.isRadio &&
    playingHardwareZone.id !== pickedZone.id
  ) {
    const trk = playingHardwareZone.currentTrack;
    return {
      kind: 'transfer_music',
      targetZoneId: pickedZone.id,
      track: {
        id: trk.id || playingHardwareZone.id,
        title: trk.title || 'Muzică',
        artist: trk.artist || 'Filmio Hi-Fi',
        album: trk.album,
        cover: trk.cover,
        durationSec: Math.max(0, Math.round(playingHardwareZone.durationSec || trk.durationSec || 200)),
      },
      startSec: Math.max(0, Math.floor(playingHardwareZone.elapsedSec || 0)),
      pauseLocalDeviceMusic: false,
    };
  }

  return { kind: 'arm_zone', targetZoneId: pickedZone.id };
}
