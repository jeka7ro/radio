import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatLosslessBadge,
  isArtworkFilename,
  isSupportedAudioFilename,
  needsHardwareZoneFlacResample,
  parseFfmpegAudioMetadata,
  parseMagnetUriMetadata,
  parseMusicTorrentRelease,
  parseRutorMusicRowsHtml,
  parseTorrentTrackFilename,
  sanitizeMusicFolderName,
  sortMusicTorrentCandidates,
} from '../src/server/musicLibraryHelpers.ts';

test('parseMusicTorrentRelease classifies 24-bit Hi-Res FLAC, Vinyl FLAC, CD FLAC, and MP3 accurately', () => {
  const hiRes = parseMusicTorrentRelease({
    id: 957838,
    name: 'Eunike.Tanzil-See.You.Again-24BIT-WEB-FLAC-2025-ENRiCH',
    size: 182_000_000,
    seeders: 8,
  });
  assert.equal(hiRes.isLossless, true);
  assert.equal(hiRes.isHiRes24Bit, true);
  assert.equal(hiRes.formatLabel, '24-bit Hi-Res FLAC');
  assert.equal(hiRes.artist, 'Eunike Tanzil');
  assert.equal(hiRes.album, 'See You Again');
  assert.equal(hiRes.year, 2025);

  const daft = parseMusicTorrentRelease({
    id: 269371,
    name: 'Daft Punk - Random Access Memories-(Japan SICP 3817)-2013-FLAC-P2P',
    size: 513_802_240,
    seeders: 3,
  });
  assert.equal(daft.isLossless, true);
  assert.equal(daft.isHiRes24Bit, false);
  assert.equal(daft.artist, 'Daft Punk');
  assert.match(daft.album, /Random Access Memories/);
  assert.equal(daft.year, 2013);

  const vinyl = parseMusicTorrentRelease({
    id: 962040,
    name: 'Franck.Roger-Dont.Look.Down.EP-SL-109-VINYL-FLAC-2025-EMP',
    size: 463_000_000,
    seeders: 3,
  });
  assert.equal(vinyl.isLossless, true);
  assert.equal(vinyl.isVinyl, true);
  assert.equal(vinyl.formatLabel, 'Vinyl FLAC');

  const mp3 = parseMusicTorrentRelease({
    id: 845090,
    name: 'Daft.Punk-Deep.Cuts-2020',
    size: 228_000_000,
    seeders: 1,
  });
  assert.equal(mp3.isLossless, false);

  const hyphenated = parseMusicTorrentRelease({
    id: 462453,
    name: 'Jean-Michel Jarre - Oxygene - Trilogy (2016) [24-bit FLAC]',
    size: 2_061_584_302,
    seeders: 2,
  });
  assert.equal(hyphenated.artist, 'Jean-Michel Jarre');
  assert.equal(hyphenated.album, 'Oxygene - Trilogy');
  assert.equal(hyphenated.year, 2016);

  const hyphenatedScene = parseMusicTorrentRelease({
    id: 462453,
    name: 'Jean-Michel.Jarre-Oxygene-Trilogy-2016-24BIT-FLAC-P2P',
    size: 2_061_584_302,
    seeders: 2,
  });
  assert.equal(hyphenatedScene.artist, 'Jean-Michel Jarre');
  assert.equal(hyphenatedScene.album, 'Oxygene - Trilogy');

  const discTrack = parseTorrentTrackFilename('CD2/01. Oxygene, Pt. 7.flac', 6);
  assert.equal(discTrack.discNumber, 2);
  assert.equal(discTrack.trackNumber, 1);
  assert.equal(discTrack.title, 'Oxygene, Pt. 7');
  assert.equal(discTrack.folderKey, 'CD2');
});

test('sortMusicTorrentCandidates ranks seeded 24-bit FLAC > seeded CD FLAC > seeded MP3 > 0-seeder dead releases', () => {
  const deadHiRes = parseMusicTorrentRelease({
    id: 1,
    name: 'Artist-Album-24BIT-FLAC-2024-GRP',
    size: 800_000_000,
    seeders: 0,
  });
  const seededMp3 = parseMusicTorrentRelease({
    id: 2,
    name: 'Artist-Album-320-MP3-2024-GRP',
    size: 120_000_000,
    seeders: 15,
  });
  const seededFlac = parseMusicTorrentRelease({
    id: 3,
    name: 'Artist-Album-CD-FLAC-2024-GRP',
    size: 420_000_000,
    seeders: 4,
  });
  const seededHiRes = parseMusicTorrentRelease({
    id: 4,
    name: 'Artist-Album-24BIT-FLAC-2024-GRP',
    size: 920_000_000,
    seeders: 6,
  });

  const sorted = sortMusicTorrentCandidates([deadHiRes, seededMp3, seededFlac, seededHiRes]);
  assert.deepEqual(
    sorted.map((x) => x.id),
    [4, 3, 2, 1]
  );
});

test('parseFfmpegAudioMetadata extracts real FLAC 24-bit/96kHz tags, duration, bitrate and embedded cover', () => {
  const sampleStderr = `
Input #0, flac, from '/share/CACHEDEV6_DATA/Samsung/Music/Pink Floyd - Dark Side/06 - Money.flac':
  Metadata:
    TITLE           : Money
    ARTIST          : Pink Floyd
    ALBUM           : The Dark Side of the Moon
    DATE            : 1973
    GENRE           : Progressive Rock
    track           : 6/10
    disc            : 1/1
  Duration: 00:06:22.84, start: 0.000000, bitrate: 3042 kb/s
  Stream #0:0: Audio: flac, 96000 Hz, stereo, s32 (24 bit)
  Stream #0:1: Video: mjpeg (Baseline), yuvj420p, 1000x1000
`;
  const parsed = parseFfmpegAudioMetadata(sampleStderr, '06 - Money.flac', 'Pink Floyd - Dark Side');
  assert.equal(parsed.title, 'Money');
  assert.equal(parsed.artist, 'Pink Floyd');
  assert.equal(parsed.album, 'The Dark Side of the Moon');
  assert.equal(parsed.year, 1973);
  assert.equal(parsed.trackNumber, 6);
  assert.equal(parsed.durationSec, 383);
  assert.equal(parsed.codec, 'FLAC');
  assert.equal(parsed.sampleRateHz, 96000);
  assert.equal(parsed.bitDepth, 24);
  assert.equal(parsed.bitrateKbps, 3042);
  assert.equal(parsed.hasEmbeddedCover, true);
});

test('needsHardwareZoneFlacResample keeps Devialet 192kHz & Sonos <=48kHz Bit-Perfect while resampling 96kHz on Sonos', () => {
  // Devialet 192kHz/24-bit -> never resamples 96/24 or 192/24
  assert.equal(
    needsHardwareZoneFlacResample({
      codec: 'FLAC',
      sampleRateHz: 192000,
      bitDepth: 24,
      maxSampleRateHz: 192000,
      maxBitDepth: 24,
    }),
    false
  );
  // Sonos S2 48kHz/24-bit -> CD 44.1/16 and Studio 48/24 stay Bit-Perfect!
  assert.equal(
    needsHardwareZoneFlacResample({
      codec: 'FLAC',
      sampleRateHz: 44100,
      bitDepth: 16,
      maxSampleRateHz: 48000,
      maxBitDepth: 24,
    }),
    false
  );
  assert.equal(
    needsHardwareZoneFlacResample({
      codec: 'FLAC',
      sampleRateHz: 48000,
      bitDepth: 24,
      maxSampleRateHz: 48000,
      maxBitDepth: 24,
    }),
    false
  );
  // Sonos S2 48kHz/24-bit -> Hi-Res 96/24 triggers clean 48/24 FLAC resample
  assert.equal(
    needsHardwareZoneFlacResample({
      codec: 'FLAC',
      sampleRateHz: 96000,
      bitDepth: 24,
      maxSampleRateHz: 48000,
      maxBitDepth: 24,
    }),
    true
  );
});

test('formatLosslessBadge, filename filters, and folder sanitizer handle edge cases safely', () => {
  assert.equal(formatLosslessBadge('FLAC', 24, 96000), 'Hi-Res 24/96 FLAC');
  assert.equal(formatLosslessBadge('FLAC', 16, 44100), 'FLAC 16/44.1');
  assert.equal(isSupportedAudioFilename('01. Track.FLAC'), true);
  assert.equal(isSupportedAudioFilename('info.nfo'), false);
  assert.equal(isArtworkFilename('Folder.jpg'), true);
  assert.equal(sanitizeMusicFolderName('../../etc/passwd'), '.. .. etc passwd');

  const p1 = parseTorrentTrackFilename('CD1/1-04 - Atlas, Rise!.flac', 0);
  assert.equal(p1.discNumber, 1);
  assert.equal(p1.trackNumber, 4);
  assert.equal(p1.title, 'Atlas, Rise!');

  const p2 = parseTorrentTrackFilename(
    '01-eunike_tanzil-have_yourself_a_merry_little_christmas-536ab23f.flac',
    0
  );
  assert.equal(p2.trackNumber, 1);
  assert.ok(!p2.title.includes('536ab23f'));
  assert.ok(p2.title.includes('have yourself a merry little christmas'));
});

test('parseRutorMusicRowsHtml parses Rutor 24-bit Hi-Res FLAC rows into negative-ID items', () => {
  const sampleHtml = `
    <table>
      <tr class="gai">
        <td>03 Дек 26</td>
        <td>
          <a href="magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&amp;dn=Pink+Floyd">M</a>
          <a href="/torrent/1045123/pink-floyd-pulse">Pink Floyd – Pulse [2021 REMASTERED, 24-bit Hi-Res] (2026) FLAC</a>
        </td>
        <td align="right">2.45&nbsp;GB</td>
        <td><span class="green">&nbsp;25</span><span class="red">&nbsp;3</span></td>
      </tr>
    </table>
  `;
  const rows = parseRutorMusicRowsHtml(sampleHtml);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, -1045123);
  assert.equal(rows[0].source, 'rutor');
  assert.equal(rows[0].artist, 'Pink Floyd');
  assert.equal(rows[0].album, 'Pulse');
  assert.equal(rows[0].isLossless, true);
  assert.equal(rows[0].isHiRes24Bit, true);
  assert.equal(rows[0].seeders, 25);
  assert.equal(rows[0].infoHash, '0123456789abcdef0123456789abcdef01234567');
  assert.ok(rows[0].sizeBytes > 2_400_000_000);
});

test('parseMagnetUriMetadata validates hex/Base32 Magnet links and rejects malformed input', () => {
  const hexMag = parseMagnetUriMetadata(
    'magnet:?xt=urn:btih:ABCDEF0123456789ABCDEF0123456789ABCDEF01&dn=Daft+Punk+-+RAM+FLAC&tr=http%3A%2F%2Fbt.t-ru.org%2Fann&tr=javascript:alert(1)'
  );
  assert.ok(hexMag);
  assert.equal(hexMag.infoHash, 'abcdef0123456789abcdef0123456789abcdef01');
  assert.equal(hexMag.displayName, 'Daft Punk - RAM FLAC');
  assert.deepEqual(hexMag.trackers, ['http://bt.t-ru.org/ann']);

  // Base32 32-char btih (all 'A' = 20 zero bytes)
  const b32Mag = parseMagnetUriMetadata(`magnet:?xt=urn:btih:${'A'.repeat(32)}`);
  assert.ok(b32Mag);
  assert.equal(b32Mag.infoHash, '0'.repeat(40));

  // Invalid inputs must return null safely
  assert.equal(parseMagnetUriMetadata('https://rutracker.org/forum/tracker.php?f=1756'), null);
  assert.equal(parseMagnetUriMetadata('magnet:?xt=urn:btih:too-short'), null);
  assert.equal(parseMagnetUriMetadata(''), null);
});
