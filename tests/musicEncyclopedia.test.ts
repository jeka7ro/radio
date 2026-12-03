import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanPrimaryArtistName,
  filterAndDedupeArtistTopTracks,
  pickVerifiedAlbumArtwork,
  scoreArtistCandidate,
} from '../src/services/musicEncyclopediaHelpers.ts';
import {
  cleanTrackTitleForLyrics,
  findActiveLyricIndex,
  parseLrcSyncedLyrics,
} from '../src/services/hifiLyricsService.ts';

test('cleanPrimaryArtistName NEVER splits names containing "ft" or "feat" substrings like Daft Punk, Taylor Swift, Kraftwerk, Soft Cell', () => {
  assert.equal(cleanPrimaryArtistName('Daft Punk'), 'Daft Punk');
  assert.equal(cleanPrimaryArtistName('Taylor Swift'), 'Taylor Swift');
  assert.equal(cleanPrimaryArtistName('Kraftwerk'), 'Kraftwerk');
  assert.equal(cleanPrimaryArtistName('Soft Cell'), 'Soft Cell');
  assert.equal(cleanPrimaryArtistName('Leftfield'), 'Leftfield');
  assert.equal(cleanPrimaryArtistName('Simon & Garfunkel'), 'Simon & Garfunkel');
  assert.equal(cleanPrimaryArtistName('Above & Beyond'), 'Above & Beyond');
});

test('cleanPrimaryArtistName extracts primary artist before real feat/ft/with collaboration delimiters', () => {
  assert.equal(cleanPrimaryArtistName('Daft Punk feat. Pharrell Williams'), 'Daft Punk');
  assert.equal(cleanPrimaryArtistName('Daft Punk ft. Julian Casablancas'), 'Daft Punk');
  assert.equal(cleanPrimaryArtistName('Nils Lofgren featuring Bruce Springsteen'), 'Nils Lofgren');
  assert.equal(cleanPrimaryArtistName('Diana Krall with Tony Bennett'), 'Diana Krall');
  assert.equal(cleanPrimaryArtistName('Yosi Horikawa, Daisuke Tanabe'), 'Yosi Horikawa');
});

test('scoreArtistCandidate strictly rejects Leonardo da Vinci for Daft Punk and accepts genuine Daft Punk page', () => {
  const leonardoScore = scoreArtistCandidate(
    {
      title: 'Leonardo da Vinci',
      description: 'pictor, sculptor și arhitect italian',
      extract:
        'Leonardo di ser Piero da Vinci (n. 15 aprilie 1452, Vinci - d. 2 mai 1519, Amboise) a fost: pictor, sculptor, arhitect, muzician, inginer, inventator, anatomist.',
      lang: 'ro',
    },
    'Daft Punk',
    'Giorgio by Moroder',
    'Random Access Memories'
  );
  assert.ok(leonardoScore < 0, `Expected Leonardo da Vinci to be rejected (<0), got ${leonardoScore}`);

  const daftScore = scoreArtistCandidate(
    {
      title: 'Daft Punk',
      description: 'French electronic music duo (1993–2021)',
      extract:
        'Daft Punk were a French electronic music duo formed in 1993 in Paris by Thomas Bangalter and Guy-Manuel de Homem-Christo. Their 2013 studio album Random Access Memories featured Giorgio by Moroder.',
      lang: 'en',
    },
    'Daft Punk',
    'Giorgio by Moroder',
    'Random Access Memories'
  );
  assert.ok(daftScore >= 70, `Expected Daft Punk exact match to score >= 70, got ${daftScore}`);
});

test('filterAndDedupeArtistTopTracks drops guest-artist albums (Starboy) and Radio Edit duplicates in favor of studio album version', () => {
  const cleaned = filterAndDedupeArtistTopTracks(
    [
      {
        title: 'Get Lucky (Radio Edit - feat. Pharrell Williams)',
        artist: 'Daft Punk',
        album: 'Get Lucky (Radio Edit)',
        durationSec: 248,
      },
      {
        title: 'Starboy (feat. Daft Punk)',
        artist: 'The Weeknd',
        album: 'Starboy',
        durationSec: 230,
      },
      {
        title: 'Get Lucky (feat. Pharrell Williams and Nile Rodgers)',
        artist: 'Daft Punk',
        album: 'Random Access Memories',
        durationSec: 367,
      },
      {
        title: 'One More Time',
        artist: 'Daft Punk',
        album: 'Discovery',
        durationSec: 320,
      },
      {
        title: 'Around the World',
        artist: 'Daft Punk',
        album: 'Homework',
        durationSec: 429,
      },
    ],
    'Daft Punk',
    10
  );

  assert.equal(cleaned.length, 3);
  assert.equal(cleaned[0].album, 'Random Access Memories');
  assert.equal(cleaned[0].durationSec, 367);
  assert.ok(!cleaned.some((t) => /starboy/i.test(t.title)));
  assert.deepEqual(
    cleaned.map((t) => t.title),
    [
      'Get Lucky (feat. Pharrell Williams and Nile Rodgers)',
      'One More Time',
      'Around the World',
    ]
  );
});

test('pickVerifiedAlbumArtwork matches exact Daft Punk / Pink Floyd covers and strictly rejects wrong artists like Lil Wayne', () => {
  const ramCover = pickVerifiedAlbumArtwork(
    [
      {
        artistName: 'Daft Punk',
        collectionName: 'Random Access Memories',
        artworkUrl: 'https://example.com/ram.jpg',
      },
      {
        artistName: 'Daft Punk',
        collectionName: 'Discovery',
        artworkUrl: 'https://example.com/discovery.jpg',
      },
    ],
    'Daft Punk',
    'Random Access Memories (Vinyl FLAC 24-bit)'
  );
  assert.equal(ramCover, 'https://example.com/ram.jpg');

  // Must reject unrelated artist even if only candidate returned
  const wrongArtist = pickVerifiedAlbumArtwork(
    [
      {
        artistName: 'Lil Wayne',
        collectionName: 'Tha Carter V',
        artworkUrl: 'https://example.com/lilwayne.jpg',
      },
    ],
    'Pink Floyd',
    'The Dark Side of the Moon'
  );
  assert.equal(wrongArtist, '');

  // Cleans "- Clean", "- Deluxe Edition", "- OST" suffixes and resolves unsplit "Artist Album" under Various Artists
  const starboy = pickVerifiedAlbumArtwork(
    [
      {
        artistName: 'The Weeknd',
        collectionName: 'Starboy',
        artworkUrl: 'https://example.com/starboy.jpg',
      },
    ],
    'The Weeknd',
    'Starboy - Clean'
  );
  assert.equal(starboy, 'https://example.com/starboy.jpg');

  const nightwish = pickVerifiedAlbumArtwork(
    [
      {
        artistName: 'Nightwish',
        collectionName: 'Imaginaerum',
        artworkUrl: 'https://example.com/imaginaerum.jpg',
      },
    ],
    'Various Artists',
    'Nightwish Imaginaerum'
  );
  assert.equal(nightwish, 'https://example.com/imaginaerum.jpg');
});

test('parseLrcSyncedLyrics & findActiveLyricIndex parse timestamps and highlight active lyric line accurately', () => {
  const parsed = parseLrcSyncedLyrics(
    '[00:12.50] Give life back to music\n[00:18.00] Let the music in tonight\n[01:02.25] Just turn on the music'
  );
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].timeSec, 12.5);
  assert.equal(parsed[2].timeSec, 62.25);
  assert.equal(findActiveLyricIndex(parsed, 5), -1);
  assert.equal(findActiveLyricIndex(parsed, 13), 0);
  assert.equal(findActiveLyricIndex(parsed, 20), 1);
  assert.equal(findActiveLyricIndex(parsed, 65), 2);
  assert.equal(cleanTrackTitleForLyrics('Keith Don’t Go (Live)'), 'Keith Don’t Go');
});
