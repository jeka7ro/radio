import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignPcmFrameChunk,
  buildAirPlaySyncSignalPath,
  buildDidlLiteMetadata,
  buildSignalPath,
  buildSoapEnvelope,
  clampSpeakerSyncOffsetMs,
  collectSonosSlavesToUngroupForAirPlaySync,
  computeAirPlaySyncGroupMutation,
  computeAirPlaySyncSkewSummary,
  computeAirPlaySyncStartUnixMs,
  computeNormalizedSpeakerDelayBytes,
  computeZoneVolumeUpdate,
  expandAirPlaySyncGroupJoinMembers,
  extractSoapTagValue,
  filterVisibleAudioZones,
  formatDevialetSourceLabel,
  formatHhMmSs,
  isClientOnHomeAudioLan,
  isExternalTrackUriTakeover,
  isHlsRadioStreamUrl,
  isValidPrivateLanIpv4,
  parseHhMmSs,
  parseSonosZoneGroupStateXml,
  pickNextQueueTrack,
  resolveDelegatedSonosCoordinator,
  resolveLiveAirPlaySyncMemberIds,
  resolveSonosGroupHost,
  shouldAutoAdvanceZone,
  type AudioZoneInfo,
} from '../src/server/audioZonesProtocol.ts';

test('isValidPrivateLanIpv4 allows only RFC1918 LAN IPv4 addresses and blocks SSRF targets', () => {
  assert.equal(isValidPrivateLanIpv4('192.168.2.17'), true);
  assert.equal(isValidPrivateLanIpv4('192.168.2.19'), true);
  assert.equal(isValidPrivateLanIpv4('10.0.0.42'), true);
  assert.equal(isValidPrivateLanIpv4('172.16.5.9'), true);
  assert.equal(isValidPrivateLanIpv4('172.31.255.1'), true);

  // Blocked SSRF / loopback / link-local / cloud metadata / public IPs
  assert.equal(isValidPrivateLanIpv4('127.0.0.1'), false);
  assert.equal(isValidPrivateLanIpv4('169.254.169.254'), false);
  assert.equal(isValidPrivateLanIpv4('0.0.0.0'), false);
  assert.equal(isValidPrivateLanIpv4('8.8.8.8'), false);
  assert.equal(isValidPrivateLanIpv4('172.32.0.1'), false);
  assert.equal(isValidPrivateLanIpv4('192.168.2.999'), false);
  assert.equal(isValidPrivateLanIpv4('http://192.168.2.17'), false);
  assert.equal(isValidPrivateLanIpv4(''), false);
});

test('parseSonosZoneGroupStateXml separates Living Room 5.1 satellites from visible zones & Sonos Port', () => {
  const realShapeXml = `
    <s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
      <s:Body>
        <u:GetZoneGroupStateResponse xmlns:u="urn:schemas-upnp-org:service:ZoneGroupTopology:1">
          <ZoneGroupState>&lt;ZoneGroupState&gt;&lt;ZoneGroups&gt;
            &lt;ZoneGroup Coordinator=&quot;RINCON_48A6B808238301400&quot; ID=&quot;RINCON_48A6B808238301400:2446623948&quot;&gt;
              &lt;ZoneGroupMember UUID=&quot;RINCON_48A6B808238301400&quot; Location=&quot;http://192.168.2.17:1400/xml/device_description.xml&quot; ZoneName=&quot;Living Room&quot; SoftwareVersion=&quot;98.0-82170&quot; SWGen=&quot;2&quot; HTSatChanMapSet=&quot;RINCON_48A6B808238301400:LF,RF;RINCON_542A1B26AFD001400:SW;RINCON_347E5CE6850C01400:LR;RINCON_347E5CE685DA01400:RR&quot;&gt;
                &lt;Satellite UUID=&quot;RINCON_347E5CE685DA01400&quot; Location=&quot;http://192.168.2.142:1400/xml/device_description.xml&quot; ZoneName=&quot;Living Room&quot; Invisible=&quot;1&quot; SWGen=&quot;2&quot;/&gt;
                &lt;Satellite UUID=&quot;RINCON_542A1B26AFD001400&quot; Location=&quot;http://192.168.2.149:1400/xml/device_description.xml&quot; ZoneName=&quot;Sub&quot; Invisible=&quot;1&quot; SWGen=&quot;2&quot;/&gt;
                &lt;Satellite UUID=&quot;RINCON_347E5CE6850C01400&quot; Location=&quot;http://192.168.2.150:1400/xml/device_description.xml&quot; ZoneName=&quot;Living Room&quot; Invisible=&quot;1&quot; SWGen=&quot;2&quot;/&gt;
              &lt;/ZoneGroupMember&gt;
            &lt;/ZoneGroup&gt;
            &lt;ZoneGroup Coordinator=&quot;RINCON_48A6B82CDB1401400&quot; ID=&quot;RINCON_48A6B82CDB1401400:9981&quot;&gt;
              &lt;ZoneGroupMember UUID=&quot;RINCON_48A6B82CDB1401400&quot; Location=&quot;http://192.168.2.19:1400/xml/device_description.xml&quot; ZoneName=&quot;Living Room 2&quot; SoftwareVersion=&quot;98.0-82170&quot; SWGen=&quot;2&quot;/&gt;
            &lt;/ZoneGroup&gt;
          &lt;/ZoneGroups&gt;&lt;/ZoneGroupState&gt;</ZoneGroupState>
        </u:GetZoneGroupStateResponse>
      </s:Body>
    </s:Envelope>
  `;

  const groups = parseSonosZoneGroupStateXml(realShapeXml);
  assert.equal(groups.length, 2);

  const living = groups[0];
  assert.equal(living.coordinatorUuid, 'RINCON_48A6B808238301400');
  const visibleLiving = living.members.filter((m) => !m.isSatellite);
  const satsLiving = living.members.filter((m) => m.isSatellite);
  assert.equal(visibleLiving.length, 1);
  assert.equal(visibleLiving[0].ip, '192.168.2.17');
  assert.equal(visibleLiving[0].zoneName, 'Living Room');
  assert.equal(satsLiving.length, 3);

  const portGroup = groups[1];
  assert.equal(portGroup.coordinatorUuid, 'RINCON_48A6B82CDB1401400');
  assert.equal(portGroup.members[0].ip, '192.168.2.19');
  assert.equal(portGroup.members[0].zoneName, 'Living Room 2');
});

test('formatHhMmSs and parseHhMmSs round-trip cleanly and handle NOT_IMPLEMENTED', () => {
  assert.equal(formatHhMmSs(0), '00:00:00');
  assert.equal(formatHhMmSs(75), '00:01:15');
  assert.equal(formatHhMmSs(3661), '01:01:01');
  assert.equal(parseHhMmSs('00:03:20'), 200);
  assert.equal(parseHhMmSs('1:05:10'), 3910);
  assert.equal(parseHhMmSs('NOT_IMPLEMENTED'), 0);
  assert.equal(parseHhMmSs(null), 0);
});

test('buildSoapEnvelope and buildDidlLiteMetadata properly escape XML special characters', () => {
  const didl = buildDidlLiteMetadata({
    uri: 'http://192.168.2.92:8769/api/audio-zones/stream/az_1.m4a',
    mimeType: 'audio/mp4',
    title: 'Rock & Roll <Live>',
    artist: 'AC/DC & "Friends"',
    album: 'Back in Black',
    durationSec: 255,
  });
  assert.match(didl, /Rock &amp; Roll &lt;Live&gt;/);
  assert.match(didl, /AC\/DC &amp; &quot;Friends&quot;/);
  assert.match(didl, /duration="00:04:15"/);
  assert.match(didl, /object\.item\.audioItem\.musicTrack/);

  const soap = buildSoapEnvelope('urn:schemas-upnp-org:service:AVTransport:1', 'SetAVTransportURI', {
    InstanceID: 0,
    CurrentURI: 'http://192.168.2.92:8769/api/audio-zones/stream/az_1.m4a',
    CurrentURIMetaData: didl,
  });
  assert.equal(
    extractSoapTagValue(soap, 'CurrentURI'),
    'http://192.168.2.92:8769/api/audio-zones/stream/az_1.m4a'
  );
  assert.ok(extractSoapTagValue(soap, 'CurrentURIMetaData').includes('<DIDL-Lite'));
});

test('buildSignalPath reports honest grades: Bit-Perfect on Devialet 192kHz, Enhanced on Sonos 48kHz, High Quality on M4A', () => {
  const hiResFlac = {
    title: 'Money',
    artist: 'Pink Floyd',
    codec: 'FLAC',
    sampleRateHz: 192000,
    bitDepth: 24,
    sourceLabel: 'QNAP Local Library',
  };

  const devialetPath = buildSignalPath(hiResFlac, {
    kind: 'devialet',
    name: 'Devialet 108 dB',
    model: 'Phantom I 108 dB',
    maxSampleRateHz: 192000,
    maxBitDepth: 24,
  });
  assert.equal(devialetPath.grade, 'lossless');
  assert.equal(devialetPath.headline, 'Lossless Bit-Perfect');
  assert.equal(devialetPath.stages.some((s) => s.kind === 'dsp'), false);

  const sonosPath = buildSignalPath(hiResFlac, {
    kind: 'sonos',
    name: 'Living Room',
    model: 'Sonos Arc',
    maxSampleRateHz: 48000,
    maxBitDepth: 24,
  });
  assert.equal(sonosPath.grade, 'enhanced');
  assert.equal(sonosPath.stages.some((s) => s.kind === 'dsp'), true);

  const m4aPath = buildSignalPath(
    {
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      codec: 'AAC-LC',
      sampleRateHz: 44100,
      bitrateKbps: 256,
      sourceLabel: 'Filmio M4A Core',
    },
    {
      kind: 'sonos',
      name: 'Living Room',
      model: 'Sonos Arc',
      maxSampleRateHz: 48000,
      maxBitDepth: 24,
    }
  );
  assert.equal(m4aPath.grade, 'high_quality');
  assert.equal(m4aPath.headline, 'High Quality Direct');
});

test('shouldAutoAdvanceZone advances only on natural track EOF and never during pause, radio, or startup grace', () => {
  const base = {
    liveTransportState: 'STOPPED' as const,
    isRadio: false,
    pausedByUser: false,
    advancing: false,
    sawPlaying: true,
    startedAt: 1000,
    nowMs: 25_000,
    lastElapsedSec: 210,
    lastDurationSec: 214,
    queueLength: 10,
    consecutiveErrors: 0,
  };

  // Natural EOF -> MUST advance!
  assert.equal(shouldAutoAdvanceZone(base), true);

  // User clicked pause -> NEVER advance
  assert.equal(shouldAutoAdvanceZone({ ...base, pausedByUser: true }), false);

  // Sonos app clicked pause (PAUSED state) -> NEVER advance
  assert.equal(shouldAutoAdvanceZone({ ...base, liveTransportState: 'PAUSED' }), false);

  // Still playing or buffering -> NEVER advance
  assert.equal(shouldAutoAdvanceZone({ ...base, liveTransportState: 'PLAYING' }), false);
  assert.equal(shouldAutoAdvanceZone({ ...base, liveTransportState: 'TRANSITIONING' }), false);

  // Within 6s startup grace -> NEVER advance prematurely
  assert.equal(shouldAutoAdvanceZone({ ...base, nowMs: 4500 }), false);

  // Live radio stream -> NEVER advance
  assert.equal(shouldAutoAdvanceZone({ ...base, isRadio: true }), false);

  // Too many consecutive errors -> stop safely (anti-loop)
  assert.equal(shouldAutoAdvanceZone({ ...base, consecutiveErrors: 3 }), false);
});

test('shouldAutoAdvanceZone blocks ghost playback from external pause timeout, stale sessions, mid-track stop, and external source takeover', () => {
  const freshEof = {
    liveTransportState: 'STOPPED' as const,
    previousNonStoppedState: 'PLAYING' as const,
    isRadio: false,
    pausedByUser: false,
    advancing: false,
    sawPlaying: true,
    startedAt: 1_000,
    lastPlayingAtMs: 212_500,
    nowMs: 215_000,
    lastElapsedSec: 211,
    lastDurationSec: 214,
    queueLength: 10,
    consecutiveErrors: 0,
    externalSourceTakeover: false,
  };

  // 1. Genuine live natural EOF (PLAYING -> STOPPED within 20s near track end) -> MUST advance
  assert.equal(shouldAutoAdvanceZone(freshEof), true);

  // 2. Genuine FLAC track longer than torrent metadata estimate (281s elapsed vs 240s metadata) -> MUST advance
  assert.equal(
    shouldAutoAdvanceZone({
      ...freshEof,
      lastElapsedSec: 281,
      lastDurationSec: 240,
    }),
    true
  );

  // 3. Unknown duration (0s) with active playback >= 20s and fresh PLAYING -> STOPPED -> MUST advance
  assert.equal(
    shouldAutoAdvanceZone({
      ...freshEof,
      lastElapsedSec: 180,
      lastDurationSec: 0,
    }),
    true
  );

  // 4. SMOKING GUN BUG: External pause (Sonos app / physical button) followed hours later by Sonos pause timeout -> STOPPED
  // Even if pausedByUser were somehow false, previousNonStoppedState=PAUSED AND stale lastPlayingAtMs MUST block it!
  assert.equal(
    shouldAutoAdvanceZone({
      ...freshEof,
      previousNonStoppedState: 'PAUSED',
      lastPlayingAtMs: 212_500,
      nowMs: 215_000,
    }),
    false
  );
  assert.equal(
    shouldAutoAdvanceZone({
      ...freshEof,
      previousNonStoppedState: 'PLAYING',
      lastPlayingAtMs: 212_500,
      nowMs: 212_500 + 3_600_000, // 1 hour later
    }),
    false
  );
  assert.equal(
    shouldAutoAdvanceZone({
      ...freshEof,
      previousNonStoppedState: 'PLAYING',
      lastPlayingAtMs: 212_500,
      nowMs: 212_500 + 25_000, // > 20s stale window
    }),
    false
  );

  // 5. External mid-track stop or stream drop (stopped at 45s of 240s) -> NEVER jump to next song
  assert.equal(
    shouldAutoAdvanceZone({
      ...freshEof,
      lastElapsedSec: 45,
      lastDurationSec: 240,
    }),
    false
  );

  // 6. Unknown duration that barely played (< 20s) -> NEVER advance
  assert.equal(
    shouldAutoAdvanceZone({
      ...freshEof,
      lastElapsedSec: 8,
      lastDurationSec: 0,
    }),
    false
  );

  // 7. External source takeover (Spotify Connect / AirPlay / Sonos app) -> NEVER hijack speaker
  assert.equal(
    shouldAutoAdvanceZone({
      ...freshEof,
      externalSourceTakeover: true,
    }),
    false
  );

  // 8. Never observed PLAYING (lastPlayingAtMs === 0) -> NEVER advance
  assert.equal(
    shouldAutoAdvanceZone({
      ...freshEof,
      lastPlayingAtMs: 0,
    }),
    false
  );
});

test('isExternalTrackUriTakeover distinguishes Filmio QNAP streams from Spotify, AirPlay, TV HDMI, and Sonos Radio', () => {
  const flacPath = '/api/music-library/torrents/stream/-1081527/1.flac';
  const m4aPath = '/api/audio-zones/stream/az_abc123.m4a';

  // Same Filmio stream (even with query params or protocol differences) -> NOT takeover
  assert.equal(
    isExternalTrackUriTakeover(
      'http://192.168.2.92:8769/api/music-library/torrents/stream/-1081527/1.flac?targetRate=48000&targetBits=24',
      flacPath
    ),
    false
  );
  assert.equal(
    isExternalTrackUriTakeover(
      'http://192.168.2.92:8769/api/audio-zones/stream/az_abc123.m4a',
      m4aPath
    ),
    false
  );

  // Empty or NOT_IMPLEMENTED (normal when speaker stops) -> NOT takeover
  assert.equal(isExternalTrackUriTakeover('', flacPath), false);
  assert.equal(isExternalTrackUriTakeover('NOT_IMPLEMENTED', flacPath), false);
  assert.equal(isExternalTrackUriTakeover(undefined, flacPath), false);

  // External sources -> MUST detect takeover immediately
  assert.equal(
    isExternalTrackUriTakeover('x-sonos-spotify:spotify%3atrack%3a12345', flacPath),
    true
  );
  assert.equal(
    isExternalTrackUriTakeover('x-sonos-vli:RINCON_542A1BFD37FA01400:1,airplay:123', flacPath),
    true
  );
  assert.equal(
    isExternalTrackUriTakeover('x-sonos-htastream:RINCON_48A6B808238301400:spdif', flacPath),
    true
  );
  assert.equal(
    isExternalTrackUriTakeover('x-sonosapi-stream:s12345?sid=254', m4aPath),
    true
  );
});

test('pickNextQueueTrack advances sequentially, wraps around, respects repeat and shuffle without repeating current', () => {
  const q = [
    { id: 't1', title: 'Track 1', artist: 'Artist A' },
    { id: 't2', title: 'Track 2', artist: 'Artist B' },
    { id: 't3', title: 'Track 3', artist: 'Artist C' },
  ];

  // Sequential advance + wrap-around
  assert.equal(pickNextQueueTrack(q, q[0])?.id, 't2');
  assert.equal(pickNextQueueTrack(q, q[1])?.id, 't3');
  assert.equal(pickNextQueueTrack(q, q[2])?.id, 't1');

  // Repeat current track
  assert.equal(pickNextQueueTrack(q, q[1], { repeat: true })?.id, 't2');

  // Shuffle never picks the same track when queue > 1
  const shuf = pickNextQueueTrack(q, q[1], { shuffle: true, randomFn: () => 0.1 });
  assert.ok(shuf && shuf.id !== 't2');
});

test('computeZoneVolumeUpdate clamps 0..100, unmutes when raised above 0, and avoids false mute lock at 0', () => {
  // Raising volume while muted MUST unmute so sliders never snap back to 0%
  assert.deepEqual(computeZoneVolumeUpdate(25, true), {
    volume: 25,
    muted: false,
    shouldUnmute: true,
  });

  // Raising volume when already unmuted keeps muted=false and skips redundant unmute
  assert.deepEqual(computeZoneVolumeUpdate(42.6, false), {
    volume: 43,
    muted: false,
    shouldUnmute: false,
  });

  // Dragging down to 0% when unmuted does NOT lock muted=true
  assert.deepEqual(computeZoneVolumeUpdate(0, false), {
    volume: 0,
    muted: false,
    shouldUnmute: false,
  });

  // Staying at 0% while muted preserves muted state
  assert.deepEqual(computeZoneVolumeUpdate(0, true), {
    volume: 0,
    muted: true,
    shouldUnmute: false,
  });

  // Clamping & NaN safety
  assert.deepEqual(computeZoneVolumeUpdate(145, false), {
    volume: 100,
    muted: false,
    shouldUnmute: false,
  });
  assert.deepEqual(computeZoneVolumeUpdate(-12, false), {
    volume: 0,
    muted: false,
    shouldUnmute: false,
  });
  assert.deepEqual(computeZoneVolumeUpdate(Number.NaN, true), {
    volume: 0,
    muted: true,
    shouldUnmute: false,
  });
});

test('resolveSonosGroupHost always picks actively PLAYING Sonos coordinator over selected idle Roam 2', () => {
  const makeZone = (overrides: Partial<AudioZoneInfo> & { id: string; name: string }): AudioZoneInfo => ({
    uuid: overrides.id.replace(/^sonos:/, ''),
    kind: 'sonos',
    model: 'Sonos Speaker',
    subtitle: overrides.model || 'Sonos Speaker',
    ip: '192.168.2.10',
    port: 1400,
    online: true,
    groupId: overrides.id,
    coordinatorId: overrides.id,
    isCoordinator: true,
    groupMemberIds: [overrides.id],
    satellites: [],
    volume: 30,
    muted: false,
    transportState: 'STOPPED',
    elapsedSec: 0,
    durationSec: 0,
    maxSampleRateHz: 48000,
    maxBitDepth: 24,
    supportsGrouping: true,
    avTransportPath: '/MediaRenderer/AVTransport/Control',
    renderingControlPath: '/MediaRenderer/RenderingControl/Control',
    ...overrides,
  });

  const devialet = makeZone({
    id: 'devialet:1',
    name: 'Phantom Ultimate 108 dB',
    kind: 'devialet',
    model: 'Phantom Ultimate 108 dB',
    transportState: 'PLAYING',
    supportsGrouping: false,
  });
  const livingRoom = makeZone({
    id: 'sonos:ARC',
    name: 'Living Room',
    model: 'Sonos Arc',
    transportState: 'PLAYING',
  });
  const port = makeZone({
    id: 'sonos:PORT',
    name: 'Living Room 2',
    model: 'Sonos Port',
    transportState: 'STOPPED',
  });
  const roam2 = makeZone({
    id: 'sonos:ROAM2',
    name: 'Roam 2',
    model: 'Sonos Roam 2',
    transportState: 'STOPPED',
  });

  const zones = [devialet, livingRoom, port, roam2];

  // Exact regression case: user clicked Roam 2 (STOPPED) while Living Room (Arc) is PLAYING TV HDMI eARC!
  // Host MUST stay Living Room so Roam 2 joins Living Room, NEVER vice-versa.
  assert.equal(resolveSonosGroupHost(zones, 'sonos:ROAM2')?.id, 'sonos:ARC');

  // Local device selected while Living Room is playing -> host is Living Room
  assert.equal(resolveSonosGroupHost(zones, 'local')?.id, 'sonos:ARC');

  // If BOTH Port and Arc are playing, and user explicitly selected Port -> honor active playing Port
  const bothPlaying = [
    devialet,
    livingRoom,
    { ...port, transportState: 'PLAYING' as const },
    roam2,
  ];
  assert.equal(resolveSonosGroupHost(bothPlaying, 'sonos:PORT')?.id, 'sonos:PORT');
  // If user selected local while both Port and Arc play -> prefer soundbar Arc
  assert.equal(resolveSonosGroupHost(bothPlaying, 'local')?.id, 'sonos:ARC');

  // If Roam 2 is already a member of Living Room's group and selected -> return coordinator (Living Room)
  const grouped = [
    devialet,
    { ...livingRoom, groupMemberIds: ['sonos:ARC', 'sonos:ROAM2'] },
    port,
    {
      ...roam2,
      coordinatorId: 'sonos:ARC',
      isCoordinator: false,
      groupMemberIds: ['sonos:ARC', 'sonos:ROAM2'],
      transportState: 'PLAYING' as const,
    },
  ];
  assert.equal(resolveSonosGroupHost(grouped, 'sonos:ROAM2')?.id, 'sonos:ARC');

  // When NO Sonos is playing, honor active Sonos selection
  const allStopped = [
    devialet,
    { ...livingRoom, transportState: 'STOPPED' as const },
    port,
    roam2,
  ];
  assert.equal(resolveSonosGroupHost(allStopped, 'sonos:ROAM2')?.id, 'sonos:ROAM2');
  assert.equal(resolveSonosGroupHost(allStopped, 'local')?.id, 'sonos:ARC');
});

test('isHlsRadioStreamUrl and formatDevialetSourceLabel classify radio streams and DOS2 inputs accurately', () => {
  assert.equal(isHlsRadioStreamUrl('https://live4ro.antenaplay.ro/radiozu/radiozu-48000.m3u8'), true);
  assert.equal(isHlsRadioStreamUrl('https://cdn.example.com/stream.m3u8?token=abc'), true);
  assert.equal(isHlsRadioStreamUrl('https://stream.example.com/live', 'application/vnd.apple.mpegurl'), true);
  assert.equal(isHlsRadioStreamUrl('https://live.kissfm.ro/kissfm.aacp', 'audio/aacp'), false);
  assert.equal(isHlsRadioStreamUrl('https://stream.example.com/radio.mp3', 'audio/mpeg'), false);

  assert.equal(formatDevialetSourceLabel('optical'), 'Optical');
  assert.equal(formatDevialetSourceLabel('opticaljack'), 'Optical');
  assert.equal(formatDevialetSourceLabel('bluetooth'), 'Bluetooth');
  assert.equal(formatDevialetSourceLabel('upnp'), 'UPnP Hi-Fi');
  assert.equal(formatDevialetSourceLabel('airplay2'), 'AirPlay 2');
  assert.equal(formatDevialetSourceLabel(''), null);
});

test('computeAirPlaySyncGroupMutation manages cross-brand Devialet + Sonos sync membership cleanly', () => {
  const allOnlineIds = ['devialet:PHANTOM', 'sonos:ARC', 'sonos:PORT', 'sonos:ROAM2'];

  // Joining Phantom with Living Room creates a 2-speaker sync group
  const g1 = computeAirPlaySyncGroupMutation([], 'join', {
    coordinatorId: 'sonos:ARC',
    memberId: 'devialet:PHANTOM',
    validIds: allOnlineIds,
  });
  assert.deepEqual(g1, ['sonos:ARC', 'devialet:PHANTOM']);

  // Adding Roam 2 appends it without duplicates
  const g2 = computeAirPlaySyncGroupMutation(g1, 'join', {
    coordinatorId: 'sonos:ARC',
    memberId: 'sonos:ROAM2',
    validIds: allOnlineIds,
  });
  assert.deepEqual(g2, ['sonos:ARC', 'devialet:PHANTOM', 'sonos:ROAM2']);

  // Removing Roam 2 leaves the 2-speaker group intact
  const g3 = computeAirPlaySyncGroupMutation(g2, 'ungroup', {
    memberId: 'sonos:ROAM2',
    validIds: allOnlineIds,
  });
  assert.deepEqual(g3, ['sonos:ARC', 'devialet:PHANTOM']);

  // Removing Phantom drops below 2 members -> dissolves sync group cleanly to []
  const g4 = computeAirPlaySyncGroupMutation(g3, 'ungroup', {
    memberId: 'devialet:PHANTOM',
    validIds: allOnlineIds,
  });
  assert.deepEqual(g4, []);

  // group_all includes every online AirPlay-capable speaker (Devialet + all Sonos)
  const gAll = computeAirPlaySyncGroupMutation([], 'group_all', {
    validIds: allOnlineIds,
  });
  assert.deepEqual(gAll, allOnlineIds);

  // Signal path reflects honest PTP AirPlay 2 ALAC multi-room sync
  const sp = buildAirPlaySyncSignalPath(
    { title: 'Kiss FM Romania', isRadio: true, codec: 'MP3/AAC' },
    ['Phantom Ultimate 108 dB', 'Living Room', 'Roam 2']
  );
  assert.equal(sp.headline, 'AirPlay 2 Multi-Room Sync');
  assert.equal(sp.formatBadge, 'ALAC 16/44.1 · PTP');
  assert.equal(sp.stages.length, 3);
  assert.ok(sp.stages[2].detail.includes('Phantom Ultimate 108 dB'));
  assert.ok(sp.stages[2].detail.includes('Living Room'));
});

test('isClientOnHomeAudioLan exposes Home Sonos/Devialet ONLY on Home LAN and strictly blocks Office/4G/Tailscale', () => {
  const qnapLanIp = '192.168.2.92';
  const homeWanIp = '82.76.123.80';

  // 1. Direct Home LAN Wi-Fi device (192.168.2.57) -> ALLOWED
  assert.equal(
    isClientOnHomeAudioLan({ socketRemoteAddress: '::ffff:192.168.2.57', qnapLanIp, qnapPublicWanIp: homeWanIp }),
    true
  );

  // 2. At HOME using https://filmio.my via Cloudflare Tunnel (cf-connecting-ip === homeWanIp) -> ALLOWED
  assert.equal(
    isClientOnHomeAudioLan({
      socketRemoteAddress: '127.0.0.1',
      cfConnectingIp: '82.76.123.80',
      cfRay: 'abc123-OTP',
      qnapLanIp,
      qnapPublicWanIp: homeWanIp,
    }),
    true
  );

  // 3. At HOME using https://filmio.my via stream.filmio.my hairpin (WAN IP matches homeWanIp) -> ALLOWED
  assert.equal(
    isClientOnHomeAudioLan({
      socketRemoteAddress: '::ffff:82.76.123.80',
      qnapLanIp,
      qnapPublicWanIp: homeWanIp,
    }),
    true
  );

  // 4. At OFFICE using https://filmio.my via Cloudflare Tunnel (Office WAN IP != homeWanIp!) -> BLOCKED!
  assert.equal(
    isClientOnHomeAudioLan({
      socketRemoteAddress: '127.0.0.1',
      cfConnectingIp: '185.44.90.12',
      cfRay: 'xyz999-OTP',
      qnapLanIp,
      qnapPublicWanIp: homeWanIp,
    }),
    false
  );

  // 5. At OFFICE using https://filmio.my via stream.filmio.my (Office WAN IP != homeWanIp!) -> BLOCKED!
  assert.equal(
    isClientOnHomeAudioLan({
      socketRemoteAddress: '::ffff:185.44.90.12',
      qnapLanIp,
      qnapPublicWanIp: homeWanIp,
    }),
    false
  );

  // 6. Tailscale VPN (100.x.x.x) from Office / 4G -> BLOCKED!
  assert.equal(
    isClientOnHomeAudioLan({
      socketRemoteAddress: '::ffff:100.79.113.57',
      qnapLanIp,
      qnapPublicWanIp: homeWanIp,
    }),
    false
  );

  // 7. Different Office / WireGuard subnet (192.168.101.44 or 10.8.0.2) -> BLOCKED!
  assert.equal(
    isClientOnHomeAudioLan({
      socketRemoteAddress: '::ffff:192.168.101.44',
      qnapLanIp,
      qnapPublicWanIp: homeWanIp,
    }),
    false
  );

  // 8. Fail-closed when proxied via Cloudflare Tunnel and Home WAN IP is not yet resolved -> BLOCKED!
  assert.equal(
    isClientOnHomeAudioLan({
      socketRemoteAddress: '127.0.0.1',
      cfConnectingIp: '82.76.123.80',
      cfRay: 'abc123-OTP',
      qnapLanIp,
      qnapPublicWanIp: '',
    }),
    false
  );
});

test('computeNormalizedSpeakerDelayBytes compensates hardware deviceRenderMs and user syncOffsetMs with 4-byte frame precision', () => {
  // 1. Hardware render latency compensation: Sonos Arc reports 75ms render DSP, Devialet Phantom reports 0ms
  // -> Sonos Arc gets 0ms delay, Phantom gets +75ms exact 4-byte-aligned silence prefix so sound waves align!
  const hwComp = computeNormalizedSpeakerDelayBytes([
    { zoneId: 'devialet:phantom', syncOffsetMs: 0, deviceRenderMs: 0 },
    { zoneId: 'sonos:arc', syncOffsetMs: 0, deviceRenderMs: 75 },
  ]);
  assert.equal(hwComp['sonos:arc'].appliedDelayMs, 0);
  assert.equal(hwComp['sonos:arc'].delayBytes, 0);
  assert.equal(hwComp['devialet:phantom'].appliedDelayMs, 75);
  assert.equal(hwComp['devialet:phantom'].delayFrames, Math.round(75 * 44.1));
  assert.equal(hwComp['devialet:phantom'].delayBytes % 4, 0);
  assert.equal(hwComp['devialet:phantom'].delayBytes, hwComp['devialet:phantom'].delayFrames * 4);

  // 2. User hears Phantom 20ms behind Sonos -> sets Phantom syncOffsetMs = -20ms -> Sonos gets +20ms delay
  const userComp = computeNormalizedSpeakerDelayBytes([
    { zoneId: 'devialet:phantom', syncOffsetMs: -20, deviceRenderMs: 0 },
    { zoneId: 'sonos:kitchen', syncOffsetMs: 0, deviceRenderMs: 0 },
  ]);
  assert.equal(userComp['devialet:phantom'].appliedDelayMs, 0);
  assert.equal(userComp['sonos:kitchen'].appliedDelayMs, 20);
  assert.equal(userComp['sonos:kitchen'].delayBytes, Math.round(20 * 44.1) * 4);

  // 3. Combined hardware render latency (Arc 75ms) + user tweak (Phantom -30ms) -> Phantom gets 45ms delay
  const combined = computeNormalizedSpeakerDelayBytes([
    { zoneId: 'devialet:phantom', syncOffsetMs: -30, deviceRenderMs: 0 },
    { zoneId: 'sonos:arc', syncOffsetMs: 0, deviceRenderMs: 75 },
  ]);
  assert.equal(combined['sonos:arc'].appliedDelayMs, 0);
  assert.equal(combined['devialet:phantom'].appliedDelayMs, 45);
  assert.equal(combined['devialet:phantom'].delayBytes % 4, 0);

  // 4. Clamping safety [-250, +250]
  assert.equal(clampSpeakerSyncOffsetMs(999), 250);
  assert.equal(clampSpeakerSyncOffsetMs(-999), -250);
  assert.equal(clampSpeakerSyncOffsetMs(Number.NaN), 0);
});

test('computeAirPlaySyncStartUnixMs always schedules anchor safely past both PTP clock readiness and buffer lead depth', () => {
  const now = 1_750_000_000_000;

  // 1. Standard start with 1000ms latency & warm clocks: at least now + 1000 + 450
  const t1 = computeAirPlaySyncStartUnixMs({
    nowMs: now,
    readyAtUnixMsList: [now + 400, now + 650],
    leadMsList: [1000, 1000],
    configuredLatencyMs: 1000,
  });
  assert.equal(t1, now + 1450);

  // 2. Slow receiver reports ready_at_unix_ms further ahead -> anchor sits 350ms past slowest clock
  const t2 = computeAirPlaySyncStartUnixMs({
    nowMs: now,
    readyAtUnixMsList: [now + 900, now + 1800],
    leadMsList: [1000, 1100],
    configuredLatencyMs: 1000,
  });
  assert.equal(t2, now + 2150);

  // 3. Resume (unpause) NEVER uses unsafe 350ms lead time -> stays >= now + maxLead + 450
  const tResume = computeAirPlaySyncStartUnixMs({
    nowMs: now,
    readyAtUnixMsList: [],
    leadMsList: [1000, 1200],
    configuredLatencyMs: 1000,
    isResume: true,
  });
  assert.equal(tResume, now + 1650);
});

test('collectSonosSlavesToUngroupForAirPlaySync & expandAirPlaySyncGroupJoinMembers prevent Sonos relay double-buffering', () => {
  const makeZone = (overrides: Partial<AudioZoneInfo> & { id: string; name: string }): AudioZoneInfo => ({
    uuid: overrides.id.replace(/^(sonos|devialet):/, ''),
    kind: overrides.kind || 'sonos',
    model: 'Sonos',
    subtitle: 'Sonos',
    ip: '192.168.2.17',
    port: 1400,
    online: true,
    groupId: 'grp1',
    coordinatorId: overrides.id,
    isCoordinator: true,
    groupMemberIds: [overrides.id],
    satellites: [],
    volume: 30,
    muted: false,
    transportState: 'PLAYING',
    elapsedSec: 0,
    durationSec: 0,
    maxSampleRateHz: 48000,
    maxBitDepth: 24,
    supportsGrouping: true,
    avTransportPath: '/MediaRenderer/AVTransport/Control',
    renderingControlPath: '/MediaRenderer/RenderingControl/Control',
    ...overrides,
  });

  // Real household topology: Living Room (coord) + Sonos Kitchen (slave), plus Phantom (devialet) & Port (standalone)
  const phantom = makeZone({ id: 'devialet:phantom', name: 'Phantom Ultimate', kind: 'devialet', ip: '192.168.2.96', port: 80 });
  const living = makeZone({
    id: 'sonos:arc',
    name: 'Living Room',
    ip: '192.168.2.17',
    isCoordinator: true,
    coordinatorId: 'sonos:arc',
    groupMemberIds: ['sonos:arc', 'sonos:kitchen'],
  });
  const kitchen = makeZone({
    id: 'sonos:kitchen',
    name: 'Sonos Kitchen',
    ip: '192.168.2.192',
    isCoordinator: false,
    coordinatorId: 'sonos:arc',
    groupMemberIds: ['sonos:arc', 'sonos:kitchen'],
  });
  const port = makeZone({ id: 'sonos:port', name: 'Living Room 2', ip: '192.168.2.19' });
  const allZones = [phantom, living, kitchen, port];

  // Adding Phantom to active Living Room + Kitchen group MUST absorb Kitchen too so all 3 lock directly to PTP!
  const expanded = expandAirPlaySyncGroupJoinMembers(allZones, [], {
    coordinatorId: 'sonos:arc',
    memberId: 'devialet:phantom',
  });
  assert.deepEqual(expanded, ['sonos:arc', 'sonos:kitchen', 'devialet:phantom']);

  // Before AirPlay 2 Sync starts on [arc, kitchen, phantom], Kitchen (slave) MUST be ungrouped first!
  const slavesAll = collectSonosSlavesToUngroupForAirPlaySync(allZones, expanded);
  assert.deepEqual(slavesAll.map((z) => z.id), ['sonos:kitchen']);

  // Even if user only targets [arc, phantom], Kitchen is STILL slaved to arc and MUST ungroup so arc won't relay to Kitchen!
  const slavesPartial = collectSonosSlavesToUngroupForAirPlaySync(allZones, ['sonos:arc', 'devialet:phantom']);
  assert.deepEqual(slavesPartial.map((z) => z.id), ['sonos:kitchen']);
});

test('alignPcmFrameChunk enforces strict 4-byte stereo s16le boundaries across odd pipe reads', () => {
  const c1 = new Uint8Array([1, 2, 3, 4, 5, 6, 7]); // 7 bytes -> 4 aligned + 3 carry
  const r1 = alignPcmFrameChunk(new Uint8Array(0), c1, 4);
  assert.deepEqual(Array.from(r1.aligned), [1, 2, 3, 4]);
  assert.deepEqual(Array.from(r1.nextCarry), [5, 6, 7]);

  const c2 = new Uint8Array([8, 9, 10, 11, 12]); // 3 + 5 = 8 bytes -> 8 aligned + 0 carry
  const r2 = alignPcmFrameChunk(r1.nextCarry, c2, 4);
  assert.deepEqual(Array.from(r2.aligned), [5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(r2.nextCarry.length, 0);
});

test('computeAirPlaySyncSkewSummary detects perfect 0ms PTP lock vs mixed clock or reanchor drift', () => {
  const perfect = computeAirPlaySyncSkewSummary([
    { startedAtUnixMs: 1750000005000, timingMode: 'ptp', reanchors: 0 },
    { startedAtUnixMs: 1750000005001, timingMode: 'ptp', reanchors: 0 },
  ]);
  assert.deepEqual(perfect, {
    maxSkewMs: 1,
    timingMode: 'ptp',
    totalReanchors: 0,
    needsResync: false,
  });

  const drifted = computeAirPlaySyncSkewSummary([
    { startedAtUnixMs: 1750000005000, timingMode: 'ptp', reanchors: 0 },
    { startedAtUnixMs: 1750000005045, timingMode: 'ptp', reanchors: 0 },
  ]);
  assert.equal(drifted.maxSkewMs, 45);
  assert.equal(drifted.needsResync, true);

  const reanchored = computeAirPlaySyncSkewSummary([
    { startedAtUnixMs: 1750000005000, timingMode: 'ptp', reanchors: 0 },
    { startedAtUnixMs: 1750000005000, timingMode: 'ptp', reanchors: 1 },
  ]);
  assert.equal(reanchored.totalReanchors, 1);
  assert.equal(reanchored.needsResync, true);

  const mixedClock = computeAirPlaySyncSkewSummary([
    { startedAtUnixMs: 1750000005000, timingMode: 'ptp', reanchors: 0 },
    { startedAtUnixMs: 1750000005000, timingMode: 'ntp', reanchors: 0 },
  ]);
  assert.equal(mixedClock.timingMode, 'mixed');
  assert.equal(mixedClock.needsResync, true);
});

test('resolveDelegatedSonosCoordinator transfers playback to remaining Sonos member when coordinator leaves group', () => {
  const mk = (id: string, name: string, overrides: Partial<AudioZoneInfo> = {}): AudioZoneInfo => ({
    id,
    uuid: id.replace(/^sonos:/, ''),
    kind: 'sonos',
    name,
    model: 'Sonos',
    subtitle: 'Sonos',
    ip: '192.168.2.224',
    port: 1400,
    online: true,
    groupId: 'G1',
    coordinatorId: 'sonos:RINCON_LIVING',
    isCoordinator: false,
    groupMemberIds: ['sonos:RINCON_LIVING', 'sonos:RINCON_KITCHEN'],
    volume: 30,
    muted: false,
    transportState: 'PLAYING',
    elapsedSec: 45,
    durationSec: 210,
    avTransportPath: '/MediaRenderer/AVTransport/Control',
    renderingControlPath: '/MediaRenderer/RenderingControl/Control',
    ...overrides,
  });

  const living = mk('sonos:RINCON_LIVING', 'Living Room', { isCoordinator: true });
  const kitchen = mk('sonos:RINCON_KITCHEN', 'Sonos Kitchen', { ip: '192.168.2.228' });
  const port = mk('sonos:RINCON_PORT', 'Living Room 2', {
    ip: '192.168.2.225',
    coordinatorId: 'sonos:RINCON_PORT',
    isCoordinator: true,
    groupMemberIds: ['sonos:RINCON_PORT'],
    transportState: 'STOPPED',
  });

  // 1. Uses DelegatedGroupCoordinatorID from Sonos SOAP XML when present
  const xml =
    '<u:BecomeCoordinatorOfStandaloneGroupResponse><DelegatedGroupCoordinatorID>RINCON_KITCHEN</DelegatedGroupCoordinatorID></u:BecomeCoordinatorOfStandaloneGroupResponse>';
  const delegated = resolveDelegatedSonosCoordinator({
    ungroupedMember: living,
    soapResponseXml: xml,
    zones: [living, kitchen, port],
  });
  assert.equal(delegated?.id, 'sonos:RINCON_KITCHEN');

  // 2. Falls back to remaining group member when SOAP XML omits tag
  const fallback = resolveDelegatedSonosCoordinator({
    ungroupedMember: living,
    soapResponseXml: '',
    zones: [living, kitchen, port],
  });
  assert.equal(fallback?.id, 'sonos:RINCON_KITCHEN');

  // 3. Returns null when removing a non-coordinator slave (Living Room remains coordinator)
  const slaveResult = resolveDelegatedSonosCoordinator({
    ungroupedMember: kitchen,
    soapResponseXml: '',
    zones: [living, kitchen, port],
  });
  assert.equal(slaveResult, null);

  // 4. filterVisibleAudioZones cleanly splits hidden unwanted speakers from active list
  const split = filterVisibleAudioZones([living, kitchen, port], new Set(['sonos:RINCON_PORT']));
  assert.deepEqual(
    split.visible.map((z) => z.id),
    ['sonos:RINCON_LIVING', 'sonos:RINCON_KITCHEN']
  );
  assert.deepEqual(
    split.hidden.map((z) => z.id),
    ['sonos:RINCON_PORT']
  );
});

test('resolveLiveAirPlaySyncMemberIds clears ghost Phantom/Sonos sync group when no live session or worker is running', () => {
  const valid = ['devialet:phantom', 'sonos:living', 'sonos:kitchen'];

  // 1. No active AirPlay 2 session -> NEVER report ghost connected members!
  assert.deepEqual(
    resolveLiveAirPlaySyncMemberIds({
      configuredMemberIds: ['devialet:phantom', 'sonos:living'],
      validOnlineIds: valid,
      sessionActive: false,
      liveWorkerMemberIds: [],
    }),
    []
  );

  // 2. Session active, but Phantom worker disconnected -> dissolves group cleanly
  assert.deepEqual(
    resolveLiveAirPlaySyncMemberIds({
      configuredMemberIds: ['devialet:phantom', 'sonos:living'],
      validOnlineIds: valid,
      sessionActive: true,
      liveWorkerMemberIds: ['sonos:living'],
    }),
    []
  );

  // 3. Session active & both workers live -> keeps both members
  assert.deepEqual(
    resolveLiveAirPlaySyncMemberIds({
      configuredMemberIds: ['devialet:phantom', 'sonos:living'],
      validOnlineIds: valid,
      sessionActive: true,
      liveWorkerMemberIds: ['devialet:phantom', 'sonos:living'],
    }),
    ['devialet:phantom', 'sonos:living']
  );
});
