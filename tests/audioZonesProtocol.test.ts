import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDidlLiteMetadata,
  buildSignalPath,
  buildSoapEnvelope,
  extractSoapTagValue,
  formatHhMmSs,
  isValidPrivateLanIpv4,
  parseHhMmSs,
  parseSonosZoneGroupStateXml,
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
