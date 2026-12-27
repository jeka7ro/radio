import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoAlignSubtitleCuesToReference,
  buildShiftedWebVttFromCues,
  buildSubtitleCalibrationStorageKey,
  computeSnapToCueCalibration,
  getActiveSubtitleTextAtTime,
  getNearbyDialogueCuesForSnap,
  rankOnlineSubtitlesForRelease,
  scoreOnlineSubtitleForRelease,
  transformSubtitleCues,
  type TimedSubtitleCue,
} from '../src/utils/subtitleSyncEngine.ts';

function buildSyntheticDialogue(count: number, seed = 7): TimedSubtitleCue[] {
  // Deterministic non-uniform speech rhythm (like real TV dialogue, not periodic metronome)
  const cues: TimedSubtitleCue[] = [];
  let t = 55.0;
  let state = seed;
  const nextRand = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const gap = nextRand() < 0.2 ? 6 + nextRand() * 18 : 0.3 + nextRand() * 3.8;
    const dur = 1.1 + nextRand() * 3.2;
    t += gap;
    cues.push({
      start: Number(t.toFixed(3)),
      end: Number((t + dur).toFixed(3)),
      text: `Line ${i + 1}`,
    });
    t += dur;
  }
  return cues;
}

test('getActiveSubtitleTextAtTime returns ALL overlapping dual-speaker lines without early break', () => {
  const cues: TimedSubtitleCue[] = [
    { start: 10.0, end: 14.0, text: 'Speaker A: Hello' },
    { start: 11.5, end: 15.0, text: 'Speaker B: Wait!' },
    { start: 11.5, end: 15.0, text: 'Speaker A: Hello' }, // duplicate text deduped
  ];
  assert.equal(getActiveSubtitleTextAtTime(cues, 10.5), 'Speaker A: Hello');
  assert.equal(
    getActiveSubtitleTextAtTime(cues, 12.0),
    'Speaker A: Hello\nSpeaker B: Wait!'
  );
  // With +2.0s offset, cue at 10.0 appears at mediaTime 12.0
  assert.equal(getActiveSubtitleTextAtTime(cues, 12.5, 2.0), 'Speaker A: Hello');
  assert.equal(getActiveSubtitleTextAtTime(cues, 9.5), null);
});

test('rankOnlineSubtitlesForRelease promotes matching NF WEB-DL 23.976fps group over 25fps HDTV/DVD', () => {
  const tracks = [
    {
      id: 'hdtv_25',
      langCode2: 'ro',
      langLabel: 'Română #1',
      fileName: 'Show.S01E01.720p.HDTV.x264-BIA.htm.txt',
      releaseName: 'Show.S01E01.720p.HDTV.x264-BIA',
      releaseFormat: 'HDTV',
      fpsMilli: 25000,
    },
    {
      id: 'dvd_23',
      langCode2: 'ro',
      langLabel: 'Română #2',
      fileName: 'Show.S01E01.DVDRip.XviD-ORPHEUS.srt',
      releaseName: 'Show.S01E01.DVDRip.XviD-ORPHEUS',
      releaseFormat: 'DVD',
      fpsMilli: 23976,
    },
    {
      id: 'nf_web_playweb',
      langCode2: 'ro',
      langLabel: 'Română #3',
      fileName: 'The.Gentlemen.S02E08.1080p.NF.WEB-DL.DDP5.1.H.264-playWEB.srt',
      releaseName: 'The.Gentlemen.S02E08.1080p.NF.WEB-DL.DDP5.1.H.264-playWEB',
      releaseGroup: 'playWEB',
      releaseFormat: 'WEB',
      fpsMilli: 23976,
    },
    {
      id: 'en_nf',
      langCode2: 'en',
      langLabel: 'English #1',
      fileName: 'The.Gentlemen.S02E08.NF.WEB-DL-playWEB.srt',
      releaseName: 'The.Gentlemen.S02E08.NF.WEB-DL-playWEB',
      fpsMilli: 23976,
    },
  ];

  const ranked = rankOnlineSubtitlesForRelease(
    tracks,
    'The.Gentlemen.2024.S02E08.1080p.NF.WEB-DL.DDP5.1.Atmos.H.264-playWEB.mkv'
  );
  assert.equal(ranked[0].id, 'nf_web_playweb');
  assert.equal(ranked[ranked.length - 1].id, 'en_nf'); // language priority preserved
  assert.ok(
    scoreOnlineSubtitleForRelease(tracks[2], 'The.Gentlemen.S02E08.NF.WEB-DL-playWEB.mkv') >
      scoreOnlineSubtitleForRelease(tracks[0], 'The.Gentlemen.S02E08.NF.WEB-DL-playWEB.mkv') + 80
  );
});

test('autoAlignSubtitleCuesToReference detects constant offset (e.g. +38.4s recap cut) accurately to <0.1s', () => {
  const refEn = buildSyntheticDialogue(160, 42);
  // Simulate Romanian OpenSubtitles track shifted -38.4s earlier (missing recap) + ±0.08s human timing jitter + 10% dropped cues
  const onlineRo: TimedSubtitleCue[] = [];
  for (let i = 0; i < refEn.length; i++) {
    if (i % 11 === 0) continue; // missing line in RO translation
    const jitter = ((i % 5) - 2) * 0.03;
    const start = Math.max(0.5, refEn[i].start - 38.4 + jitter);
    const end = Math.max(start + 0.8, refEn[i].end - 38.4 + jitter);
    onlineRo.push({ start, end, text: `Replica RO ${i}` });
  }

  const res = autoAlignSubtitleCuesToReference(onlineRo, refEn);
  assert.equal(res.applied, true, `Expected applied=true, got ${JSON.stringify(res)}`);
  assert.equal(res.rateRatio, 1);
  assert.ok(
    Math.abs(res.offsetSec - 38.4) < 0.12,
    `Expected offsetSec ≈ +38.4, got ${res.offsetSec}`
  );
  assert.ok(res.snr >= 2.5, `Expected strong SNR, got ${res.snr}`);

  // Verify transformed cues line up with refEn (note i=0 was dropped, so aligned[5] corresponds to refEn[6])
  const aligned = transformSubtitleCues(onlineRo, res);
  assert.ok(Math.abs(aligned[5].start - refEn[6].start) < 0.15);
});

test('autoAlignSubtitleCuesToReference detects 25fps subtitle on 23.976fps video AND constant offset together', () => {
  const refEn = buildSyntheticDialogue(320, 99); // spans > 2000s (~33 min)
  const palToNtsc = 25.0 / (24000 / 1001); // ~1.042709
  // Online subtitle was timed for 25fps (runs 4.27% faster) AND starts 6.2s too late before stretch
  const onlineRo25fps: TimedSubtitleCue[] = refEn.map((c, i) => ({
    start: Math.max(0.2, (c.start - 6.2) / palToNtsc + ((i % 3) - 1) * 0.03),
    end: Math.max(0.8, (c.end - 6.2) / palToNtsc + ((i % 3) - 1) * 0.03),
    text: `RO 25fps #${i}`,
  }));

  const res = autoAlignSubtitleCuesToReference(onlineRo25fps, refEn);
  assert.equal(res.applied, true, `Expected applied=true, got ${JSON.stringify(res)}`);
  assert.ok(
    Math.abs(res.rateRatio - palToNtsc) < 0.0005,
    `Expected 25->23.976 ratio ${palToNtsc.toFixed(5)}, got ${res.rateRatio}`
  );
  assert.ok(
    Math.abs(res.offsetSec - 6.2) < 0.2,
    `Expected offsetSec ≈ +6.2, got ${res.offsetSec}`
  );

  const aligned = transformSubtitleCues(onlineRo25fps, res);
  // Check both beginning AND end of episode (>2000s later!) are tightly locked
  assert.ok(Math.abs(aligned[10].start - refEn[10].start) < 0.2);
  assert.ok(
    Math.abs(aligned[aligned.length - 10].start - refEn[refEn.length - 10].start) < 0.25
  );
});

test('autoAlignSubtitleCuesToReference does NOT shift an already-synced subtitle or random unrelated cues', () => {
  const refEn = buildSyntheticDialogue(120, 17);
  const alreadySynced = refEn.map((c) => ({ ...c, start: c.start + 0.08, end: c.end + 0.08 }));
  const syncRes = autoAlignSubtitleCuesToReference(alreadySynced, refEn);
  assert.equal(syncRes.applied, false);
  assert.equal(syncRes.reason, 'already_synced');

  // Completely unrelated episode rhythm should fail confidence gate (never corrupt!)
  const unrelated = buildSyntheticDialogue(120, 99991);
  const badRes = autoAlignSubtitleCuesToReference(unrelated, refEn);
  assert.equal(badRes.applied, false);
});

test('computeSnapToCueCalibration performs 1-tap snap and 2-point automatic FPS drift lock', () => {
  const palToNtsc = 25.0 / (24000 / 1001);
  // 1st snap at cue 100s when actor actually speaks at 105.0s -> +5.0s offset
  const first = computeSnapToCueCalibration({
    cueStartSec: 100,
    currentMediaTimeSec: 105.0,
    prevAnchor: null,
  });
  assert.equal(first.calibration.offsetSec, 5.0);
  assert.equal(first.calibration.rateRatio, 1);

  // 2nd snap at cue 1100s (1000s later) when actor speaks at 105 + 1000 * 1.042709 = 1147.71s
  const second = computeSnapToCueCalibration({
    cueStartSec: 1100,
    currentMediaTimeSec: 105.0 + 1000 * palToNtsc,
    prevAnchor: first.nextAnchor,
  });
  assert.ok(Math.abs(second.calibration.rateRatio - palToNtsc) < 0.0005);
  assert.equal(second.detectedFpsLabel, '25fps → 23.976fps');

  // Verify cue 2100s maps accurately to 105 + 2000 * palToNtsc!
  const cues: TimedSubtitleCue[] = [{ start: 2100, end: 2103, text: 'End line' }];
  const targetMedia = 105.0 + 2000 * palToNtsc + 0.5;
  assert.equal(
    getActiveSubtitleTextAtTime(
      cues,
      targetMedia,
      second.calibration.offsetSec,
      second.calibration.rateRatio,
      second.calibration.anchorSec
    ),
    'End line'
  );
});

test('getNearbyDialogueCuesForSnap returns closest lines around playback time', () => {
  const cues: TimedSubtitleCue[] = [
    { start: 10, end: 12, text: 'Far past' },
    { start: 95, end: 98, text: 'Just before' },
    { start: 102, end: 105, text: 'Right after' },
    { start: 112, end: 115, text: 'Soon' },
    { start: 300, end: 303, text: 'Way later' },
  ];
  const nearby = getNearbyDialogueCuesForSnap(cues, 100, 0, 1, 0, 3, 60);
  assert.equal(nearby.length, 3);
  assert.equal(nearby[0].previewText, 'Right after');
  assert.equal(nearby[0].deltaSec, 2);
  assert.equal(nearby[1].previewText, 'Just before');
  assert.equal(nearby[1].deltaSec, -5);
});

test('buildShiftedWebVttFromCues shifts cues cleanly to local video time for iOS native fullscreen', () => {
  const cues: TimedSubtitleCue[] = [
    { start: 60.0, end: 62.5, text: 'Before seek' },
    { start: 390.0, end: 393.5, text: 'Condoleanțe, Edoardo.' },
  ];
  const vtt = buildShiftedWebVttFromCues(cues, {
    streamOffsetSec: 383.958,
    subOffsetSec: 1.0,
  });
  assert.ok(vtt.startsWith('WEBVTT'));
  assert.ok(!vtt.includes('Before seek'));
  // 390.0 + 1.0 - 383.958 = 7.042s -> 00:00:07.042
  assert.ok(vtt.includes('00:00:07.042 --> 00:00:10.542'), `Unexpected VTT:\n${vtt}`);
  assert.ok(vtt.includes('Condoleanțe, Edoardo.'));
});

test('buildSubtitleCalibrationStorageKey returns null for MKV embedded synced tracks and stable key for online tracks', () => {
  assert.equal(
    buildSubtitleCalibrationStorageKey({
      imdbId: 'tt13210838',
      releaseHint: 'The.Gentlemen.S02E08.1080p.NF.WEB-DL-playWEB.mkv',
      subtitleLabel: 'MKV • Română (Sincron)',
    }),
    null
  );
  assert.equal(
    buildSubtitleCalibrationStorageKey({
      imdbId: 'tt13210838',
      releaseHint: 'The.Gentlemen.S02E08.1080p.NF.WEB-DL-playWEB.mkv',
      subtitleLabel: 'Română #1',
    }),
    'tt13210838::NF_web_PLAYWEB'
  );
});
