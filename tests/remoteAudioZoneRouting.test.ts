import test from 'node:test';
import assert from 'node:assert/strict';
import type { AudioZoneInfo } from '../src/server/audioZonesProtocol.ts';
import {
  resolveRemoteActivePlaybackOwner,
  resolveRemoteAudioTransferAction,
  isSonosHomeTheaterSoundbar,
  resolveRemoteCardVolumeTargetZone,
} from '../src/utils/remoteAudioZoneRouting.ts';

const PHANTOM_ZONE: AudioZoneInfo = {
  id: 'devialet:265ce2d2-ab86-448d-9f6b-704679d87f8c',
  uuid: '265ce2d2-ab86-448d-9f6b-704679d87f8c',
  kind: 'devialet',
  name: 'Phantom Ultimate 108 dB',
  model: 'Phantom Ultimate 108 dB',
  subtitle: 'Phantom Ultimate 108 dB · Hi-Res 24-bit / 192 kHz',
  ip: '192.168.2.96',
  port: 16500,
  online: true,
  groupId: 'devialet:265ce2d2-ab86-448d-9f6b-704679d87f8c',
  coordinatorId: 'devialet:265ce2d2-ab86-448d-9f6b-704679d87f8c',
  isCoordinator: true,
  groupMemberIds: ['devialet:265ce2d2-ab86-448d-9f6b-704679d87f8c'],
  satellites: [],
  volume: 25,
  muted: false,
  transportState: 'PAUSED',
  elapsedSec: 325,
  durationSec: 815,
  maxSampleRateHz: 192000,
  maxBitDepth: 24,
  supportsGrouping: false,
  supportsNightMode: true,
  avTransportPath: '/Control/LibRygelRenderer/RygelAVTransport',
  renderingControlPath: '/Control/LibRygelRenderer/RygelRenderingControl',
};

test('Selecting Phantom while Radio (RMC Hits) is on Mac/TV IMMEDIATELY transfers Radio to Phantom and stops Mac audio', () => {
  const action = resolveRemoteAudioTransferAction({
    nextZoneId: PHANTOM_ZONE.id,
    localZoneId: 'local',
    pickedZone: PHANTOM_ZONE,
    zoneRadioState: null,
    tvActiveRadio: {
      stationuuid: 'rmc-1',
      name: 'RMC Hits',
      streamUrl: 'https://icy.unitedradio.it/rmcweb001',
      favicon: 'https://img.example/rmc.jpg',
      country: 'Italy',
      paused: true,
    },
    matchedRadioStation: null,
    tvActiveMusic: null,
    playingHardwareZone: null,
  });

  assert.equal(action.kind, 'transfer_radio');
  if (action.kind === 'transfer_radio') {
    assert.equal(action.targetZoneId, PHANTOM_ZONE.id);
    assert.equal(action.station.name, 'RMC Hits');
    assert.equal(action.station.url_resolved, 'https://icy.unitedradio.it/rmcweb001');
    assert.equal(action.stopLocalDeviceRadio, true);
  }
});

test('Selecting Phantom while Music (Blinding Lights) is on Mac/TV IMMEDIATELY transfers Music at current position', () => {
  const action = resolveRemoteAudioTransferAction({
    nextZoneId: PHANTOM_ZONE.id,
    localZoneId: 'local',
    pickedZone: PHANTOM_ZONE,
    zoneRadioState: null,
    tvActiveRadio: null,
    matchedRadioStation: null,
    tvActiveMusic: {
      id: 'sp_init_1',
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      album: 'After Hours',
      artwork: 'https://cdn.example/cover.jpg',
      currentTime: 108.9,
      duration: 203.2,
      paused: false,
    },
    playingHardwareZone: null,
    liveMusicSec: 112,
  });

  assert.equal(action.kind, 'transfer_music');
  if (action.kind === 'transfer_music') {
    assert.equal(action.targetZoneId, PHANTOM_ZONE.id);
    assert.equal(action.track.title, 'Blinding Lights');
    assert.equal(action.startSec, 112);
    assert.equal(action.pauseLocalDeviceMusic, true);
  }
});

test('Active Phantom playback takes precedence over leftover paused Mac Radio/Music so Play/Pause/Stop controls Phantom', () => {
  const ownerWithZoneRadio = resolveRemoteActivePlaybackOwner({
    hasActiveVod: false,
    hasActiveLiveTv: false,
    tvActiveRadio: {
      stationuuid: 'rmc-1',
      name: 'RMC Hits',
      paused: true,
    },
    tvActiveMusic: null,
    zoneRadioState: {
      zoneId: PHANTOM_ZONE.id,
      zoneName: PHANTOM_ZONE.name,
      playing: true,
      station: {
        stationuuid: 'rmc-1',
        name: 'RMC Hits',
        url: 'https://icy.unitedradio.it/rmcweb001',
        url_resolved: 'https://icy.unitedradio.it/rmcweb001',
        homepage: '',
        favicon: '',
        tags: '',
        country: 'Italy',
        countrycode: 'IT',
        language: 'italian',
        votes: 0,
        codec: 'MP3',
        bitrate: 128,
        hls: 0,
        clickcount: 0,
      },
    },
    activeHardwareAudioZone: PHANTOM_ZONE,
  });

  assert.equal(ownerWithZoneRadio.owner, 'hardware_radio');
  assert.equal(ownerWithZoneRadio.hardwareOnlyZoneId, PHANTOM_ZONE.id);

  // Phantom actively PLAYING Music beats paused Mac Music
  const playingPhantom: AudioZoneInfo = {
    ...PHANTOM_ZONE,
    transportState: 'PLAYING',
    currentTrack: {
      id: 'sp_init_1',
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      durationSec: 203,
      isRadio: false,
    },
  };
  const ownerWithHwMusic = resolveRemoteActivePlaybackOwner({
    hasActiveVod: false,
    hasActiveLiveTv: false,
    tvActiveRadio: null,
    tvActiveMusic: {
      id: 'sp_init_1',
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      currentTime: 108,
      duration: 203,
      paused: true,
    },
    zoneRadioState: null,
    activeHardwareAudioZone: playingPhantom,
  });

  assert.equal(ownerWithHwMusic.owner, 'hardware_zone');
  assert.equal(ownerWithHwMusic.hardwareOnlyZoneId, PHANTOM_ZONE.id);
  assert.equal(ownerWithHwMusic.playingHardwareZone?.id, PHANTOM_ZONE.id);
});

test('Switching back to local device stops hardware speaker and hands Radio back to screen', () => {
  const action = resolveRemoteAudioTransferAction({
    nextZoneId: 'local',
    localZoneId: 'local',
    pickedZone: null,
    zoneRadioState: {
      zoneId: PHANTOM_ZONE.id,
      zoneName: PHANTOM_ZONE.name,
      playing: true,
      station: {
        stationuuid: 'rmc-1',
        name: 'RMC Hits',
        url: 'https://icy.unitedradio.it/rmcweb001',
        url_resolved: 'https://icy.unitedradio.it/rmcweb001',
        homepage: '',
        favicon: '',
        tags: '',
        country: 'Italy',
        countrycode: 'IT',
        language: 'italian',
        votes: 0,
        codec: 'MP3',
        bitrate: 128,
        hls: 0,
        clickcount: 0,
      },
    },
    tvActiveRadio: null,
    matchedRadioStation: null,
    tvActiveMusic: null,
    playingHardwareZone: PHANTOM_ZONE,
  });

  assert.equal(action.kind, 'return_radio_to_device');
  if (action.kind === 'return_radio_to_device') {
    assert.equal(action.prevZoneId, PHANTOM_ZONE.id);
    assert.equal(action.station.name, 'RMC Hits');
  }
});

test('Remote card volume buttons target Sonos Arc when controlling LG TV, active Phantom/Sonos when playing audio, and null outside Home LAN or on local Mac', () => {
  const sonosArc: AudioZoneInfo = {
    ...PHANTOM_ZONE,
    id: 'sonos:RINCON_48A6B808238301400',
    uuid: 'RINCON_48A6B808238301400',
    kind: 'sonos',
    name: 'Living Room',
    model: 'Sonos Arc',
    subtitle: 'Sonos Arc + Sub + 2× Five',
    satellites: ['Sonos Sub', 'Sonos Five', 'Sonos Five'],
    volume: 54,
    muted: false,
    transportState: 'PLAYING',
    currentTrack: undefined,
  };
  const sonosKitchen: AudioZoneInfo = {
    ...sonosArc,
    id: 'sonos:RINCON_542A1BFD37FA01400',
    name: 'Sonos Kitchen',
    model: 'Sonos One',
    subtitle: 'Sonos One',
    satellites: [],
    volume: 12,
    transportState: 'STOPPED',
  };
  const zones = [PHANTOM_ZONE, sonosArc, sonosKitchen];

  assert.equal(isSonosHomeTheaterSoundbar(sonosArc), true);
  assert.equal(isSonosHomeTheaterSoundbar(sonosKitchen), false);
  assert.equal(isSonosHomeTheaterSoundbar(PHANTOM_ZONE), false);

  // 1. Watching movie / Live TV on LG Smart TV -> routes volume directly to Sonos Arc (0–100% hardware!)
  const tvTarget = resolveRemoteCardVolumeTargetZone({
    isHomeAudioLan: true,
    zones,
    activeHardwareVolumeZone: null,
    selectedAudioZoneId: 'local',
    targetDeviceType: 'tv',
    hasActiveVodOrLiveTv: true,
  });
  assert.equal(tvTarget?.id, sonosArc.id);

  // 2. Playing Music/Radio on Devialet Phantom -> routes directly to Phantom
  const phantomTarget = resolveRemoteCardVolumeTargetZone({
    isHomeAudioLan: true,
    zones,
    activeHardwareVolumeZone: PHANTOM_ZONE,
    selectedAudioZoneId: PHANTOM_ZONE.id,
    targetDeviceType: 'desktop',
    hasActiveVodOrLiveTv: false,
  });
  assert.equal(phantomTarget?.id, PHANTOM_ZONE.id);

  // 3. Explicitly selected Sonos Kitchen in audio picker -> routes to Sonos Kitchen
  const kitchenTarget = resolveRemoteCardVolumeTargetZone({
    isHomeAudioLan: true,
    zones,
    activeHardwareVolumeZone: null,
    selectedAudioZoneId: sonosKitchen.id,
    targetDeviceType: 'tv',
    hasActiveVodOrLiveTv: false,
  });
  assert.equal(kitchenTarget?.id, sonosKitchen.id);

  // 4. Local Mac/Laptop with no speaker selected -> returns null (uses device volume)
  const macLocal = resolveRemoteCardVolumeTargetZone({
    isHomeAudioLan: true,
    zones,
    activeHardwareVolumeZone: null,
    selectedAudioZoneId: 'local',
    targetDeviceType: 'desktop',
    hasActiveVodOrLiveTv: false,
  });
  assert.equal(macLocal, null);

  // 5. Away from Home LAN (Office / 4G) -> NEVER touches home Sonos!
  const remoteNet = resolveRemoteCardVolumeTargetZone({
    isHomeAudioLan: false,
    zones,
    activeHardwareVolumeZone: null,
    selectedAudioZoneId: 'local',
    targetDeviceType: 'tv',
    hasActiveVodOrLiveTv: true,
  });
  assert.equal(remoteNet, null);
});
