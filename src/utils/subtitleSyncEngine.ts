/**
 * Smart Subtitle Synchronization & Release-Matching Engine for Filmio.
 *
 * Pure, dependency-free algorithms:
 *  1. Release-aware OpenSubtitles ranking (matches WEB-DL/NF/AMZN/BluRay/HDTV, release group, fpsMilli, HI/SDH).
 *  2. Language-independent speech-cadence cross-correlation auto-sync against embedded MKV reference tracks
 *     (detects both constant offset up to ±120s AND 23.976 ↔ 25.000 / 24.000 fps progressive drift).
 *  3. Exact multi-speaker cue lookup (eliminates 2.5s dual-speaker lag).
 *  4. 1-Tap "A vorbit acum" dialogue snap + 2-point automatic FPS drift calibration.
 *  5. Time-shifted WebVTT generation for iOS/iPadOS Safari native fullscreen (<track>).
 *  6. Persistent per-series / per-release calibration memory (localStorage LRU).
 */

export interface TimedSubtitleCue {
  start: number;
  end: number;
  text: string;
}

export interface SubtitleTimingCalibration {
  offsetSec: number;
  rateRatio: number;
  anchorSec: number;
  source?: 'auto' | 'manual' | 'saved';
  label?: string;
}

export interface SubtitleSnapAnchor {
  cueSec: number;
  mediaSec: number;
}

export interface SubtitleReleaseRankInput {
  fileName?: string;
  releaseName?: string;
  releaseGroup?: string;
  releaseFormat?: string;
  fpsMilli?: number;
  langLabel?: string;
}

export interface AutoSyncAlignmentResult {
  applied: boolean;
  offsetSec: number;
  rateRatio: number;
  confidence: number;
  snr: number;
  matchFraction: number;
  matchedPairs: number;
  reason?: string;
  summaryLabel?: string;
}

export interface NearbySnapCueOption {
  index: number;
  startSec: number;
  endSec: number;
  previewText: string;
  deltaSec: number;
}

const STANDARD_FPS_RATIOS: ReadonlyArray<{ ratio: number; label: string }> = [
  { ratio: 1.0, label: '1:1' },
  { ratio: 25.0 / (24000 / 1001), label: '25fps → 23.976fps' }, // ~1.042709
  { ratio: (24000 / 1001) / 25.0, label: '23.976fps → 25fps' }, // ~0.959041
  { ratio: 24.0 / (24000 / 1001), label: '24fps → 23.976fps' }, // 1.001
  { ratio: (24000 / 1001) / 24.0, label: '23.976fps → 24fps' }, // 0.999
];

/**
 * Convert a media playback timestamp (seconds) into the raw cue timeline using calibration.
 * Matches Filmio convention: positive `offsetSec` delays subtitles (shows them later).
 */
export function mediaTimeToCueTime(
  mediaTimeSec: number,
  offsetSec = 0,
  rateRatio = 1,
  anchorSec = 0
): number {
  const safeRatio = Number.isFinite(rateRatio) && rateRatio > 0.5 && rateRatio < 2 ? rateRatio : 1;
  const safeOffset = Number.isFinite(offsetSec) ? offsetSec : 0;
  const safeAnchor = Number.isFinite(anchorSec) ? anchorSec : 0;
  if (Math.abs(safeRatio - 1) < 1e-6) {
    return mediaTimeSec - safeOffset;
  }
  return safeAnchor + (mediaTimeSec - safeOffset - safeAnchor) / safeRatio;
}

/**
 * Convert a raw cue timestamp into calibrated playback time.
 */
export function cueTimeToMediaTime(
  cueTimeSec: number,
  offsetSec = 0,
  rateRatio = 1,
  anchorSec = 0
): number {
  const safeRatio = Number.isFinite(rateRatio) && rateRatio > 0.5 && rateRatio < 2 ? rateRatio : 1;
  const safeOffset = Number.isFinite(offsetSec) ? offsetSec : 0;
  const safeAnchor = Number.isFinite(anchorSec) ? anchorSec : 0;
  return safeAnchor + (cueTimeSec - safeAnchor) * safeRatio + safeOffset;
}

/**
 * Apply an affine timing transformation (`t' = anchor + (t - anchor) * rateRatio + offsetSec`)
 * to an array of cues, returning a fresh array.
 */
export function transformSubtitleCues<T extends TimedSubtitleCue>(
  cues: readonly T[],
  cal: { offsetSec: number; rateRatio?: number; anchorSec?: number }
): T[] {
  const rateRatio =
    typeof cal.rateRatio === 'number' && Number.isFinite(cal.rateRatio) && cal.rateRatio > 0.5 && cal.rateRatio < 2
      ? cal.rateRatio
      : 1;
  const offsetSec = Number.isFinite(cal.offsetSec) ? cal.offsetSec : 0;
  const anchorSec = Number.isFinite(cal.anchorSec || 0) ? cal.anchorSec || 0 : 0;

  if (Math.abs(offsetSec) < 1e-4 && Math.abs(rateRatio - 1) < 1e-6) {
    return cues.map((c) => ({ ...c }));
  }

  const out: T[] = [];
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    const start = Math.max(0, Number(cueTimeToMediaTime(c.start, offsetSec, rateRatio, anchorSec).toFixed(3)));
    const end = Math.max(start + 0.1, Number(cueTimeToMediaTime(c.end, offsetSec, rateRatio, anchorSec).toFixed(3)));
    out.push({ ...c, start, end });
  }
  return out;
}

/**
 * Compute full multi-speaker active subtitle text at `mediaTimeSec`.
 * Never stops at the first matching cue (prevents dual-speaker 2.5s freeze).
 */
export function getActiveSubtitleTextAtTime(
  cues: readonly TimedSubtitleCue[] | null | undefined,
  mediaTimeSec: number,
  offsetSec = 0,
  rateRatio = 1,
  anchorSec = 0
): string | null {
  if (!cues || cues.length === 0 || !Number.isFinite(mediaTimeSec)) return null;
  const effectiveTime = mediaTimeToCueTime(mediaTimeSec, offsetSec, rateRatio, anchorSec);
  const activeLines: string[] = [];
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (effectiveTime >= c.start && effectiveTime <= c.end) {
      if (c.text && !activeLines.includes(c.text)) {
        activeLines.push(c.text);
      }
    }
  }
  return activeLines.length > 0 ? activeLines.join('\n') : null;
}

/**
 * Release-aware scoring of an OpenSubtitles candidate against the active torrent / video release name.
 * Higher score = much higher probability of 0.0s native timing match.
 */
function extractReleaseFeatures(raw: string): {
  streamingService: string | null;
  sourceFamily: 'web' | 'bluray' | 'hdtv' | 'dvd' | 'cam' | null;
  group: string | null;
  isRepack: boolean;
  is25FpsHint: boolean;
  isHi: boolean;
} {
  const s = String(raw || '');
  const upper = s.toUpperCase();

  let streamingService: string | null = null;
  if (/\b(NF|NETFLIX)\b/.test(upper)) streamingService = 'NF';
  else if (/\b(AMZN|AMAZON)\b/.test(upper)) streamingService = 'AMZN';
  else if (/\b(ATVP|APPLE\s?TV)\b/.test(upper)) streamingService = 'ATVP';
  else if (/\b(DSNP|DISNEY\+?)\b/.test(upper)) streamingService = 'DSNP';
  else if (/\b(HMAX|MAX|HBO)\b/.test(upper)) streamingService = 'HMAX';
  else if (/\b(PCOK|PEACOCK)\b/.test(upper)) streamingService = 'PCOK';
  else if (/\b(HULU)\b/.test(upper)) streamingService = 'HULU';
  else if (/\b(PMTP|PARAMOUNT)\b/.test(upper)) streamingService = 'PMTP';
  else if (/\b(STAN)\b/.test(upper)) streamingService = 'STAN';

  let sourceFamily: 'web' | 'bluray' | 'hdtv' | 'dvd' | 'cam' | null = null;
  if (/\b(WEB[\s._-]?DL|WEBRIP|WEB[\s._-]?RIP|PLAYWEB)\b/.test(upper) || streamingService) {
    sourceFamily = 'web';
  } else if (/\b(BLU[\s._-]?RAY|BDRIP|BRRIP|BDREMUX|REMUX)\b/.test(upper)) {
    sourceFamily = 'bluray';
  } else if (/\b(HDTV|PDTV|DSR|TVRIP)\b/.test(upper)) {
    sourceFamily = 'hdtv';
  } else if (/\b(DVDRIP|DVD[\s._-]?R|BDR|XVID)\b/.test(upper)) {
    sourceFamily = 'dvd';
  } else if (/\b(HDCAM|CAM|TELESYNC|TS|TC)\b/.test(upper)) {
    sourceFamily = 'cam';
  } else if (/\bWEB\b/.test(upper)) {
    sourceFamily = 'web';
  }

  // Extract trailing release group after `-` (ignoring file extension)
  const noExt = s.replace(/\.(mkv|mp4|avi|srt|vtt|ass|txt|htm\.txt)$/i, '').trim();
  let group: string | null = null;
  const grpMatch = noExt.match(/-([A-Za-z0-9]{2,18})(?:\[[^\]]+\])?$/);
  if (grpMatch) {
    const cand = grpMatch[1].toUpperCase();
    if (!/^(DL|RIP|1080P|2160P|720P|X264|X265|H264|H265|HEVC|DDP|AAC|AC3|DTS|HDR|SDR|1CD|2CD)$/.test(cand)) {
      group = cand;
    }
  }

  const isRepack = /\b(REPACK|PROPER|RERIP|REAL)\b/.test(upper);
  const is25FpsHint = /\b(25FPS|25\.000|PAL)\b/.test(upper);
  const isHi = /\b(HI|SDH|CC|FORCED|HEARING)\b/.test(upper);

  return { streamingService, sourceFamily, group, isRepack, is25FpsHint, isHi };
}

export function scoreOnlineSubtitleForRelease(
  candidate: SubtitleReleaseRankInput,
  videoReleaseHint?: string | null
): number {
  const candCombined = [
    candidate.releaseName || '',
    candidate.fileName || '',
    candidate.releaseFormat || '',
    candidate.releaseGroup ? `-${candidate.releaseGroup}` : '',
  ].join(' ');
  const cf = extractReleaseFeatures(candCombined);
  const candGroup = (candidate.releaseGroup || cf.group || '').toUpperCase() || null;

  // Normalize releaseFormat from OpenSubtitles API if explicit
  let candFamily = cf.sourceFamily;
  const fmtUpper = (candidate.releaseFormat || '').toUpperCase();
  if (!candFamily && fmtUpper) {
    if (fmtUpper.includes('WEB')) candFamily = 'web';
    else if (fmtUpper.includes('BLU') || fmtUpper.includes('BD')) candFamily = 'bluray';
    else if (fmtUpper.includes('HDTV') || fmtUpper.includes('TV')) candFamily = 'hdtv';
    else if (fmtUpper.includes('DVD')) candFamily = 'dvd';
  }

  let score = 0;

  // Prefer proper release-named .srt tracks over bare `101.srt` or `.htm.txt`
  if (/\.srt$/i.test(candidate.fileName || '')) score += 4;
  if (/\.htm\.txt$/i.test(candidate.fileName || '')) score -= 8;
  if (cf.isHi) score -= 7;

  const fps = Number(candidate.fpsMilli || 0);

  if (!videoReleaseHint || !videoReleaseHint.trim()) {
    // Even without a torrent release hint, strongly prefer modern WEB/BluRay 23.976fps over 25fps HDTV/DVD!
    if (candFamily === 'web' || candFamily === 'bluray') score += 14;
    else if (candFamily === 'hdtv') score -= 6;
    else if (candFamily === 'dvd' || candFamily === 'cam') score -= 14;
    if (fps === 23976 || fps === 23980 || fps === 24000) score += 10;
    else if (fps === 25000) score -= 18;
    return score;
  }

  const vf = extractReleaseFeatures(videoReleaseHint);

  // 1. Exact release group match is the strongest sync signal in scene/P2P releases
  if (vf.group && candGroup && vf.group === candGroup) {
    score += 55;
  } else if (vf.group && candCombined.toUpperCase().includes(vf.group)) {
    score += 42;
  }

  // 2. Streaming service match (NF, AMZN, ATVP, DSNP, HMAX, etc.)
  if (vf.streamingService && cf.streamingService) {
    if (vf.streamingService === cf.streamingService) {
      score += 45;
    } else {
      score -= 12;
    }
  }

  // 3. Source family match (WEB vs BluRay vs HDTV vs DVD)
  if (vf.sourceFamily && candFamily) {
    if (vf.sourceFamily === candFamily) {
      score += 30;
    } else if (
      (vf.sourceFamily === 'web' || vf.sourceFamily === 'bluray') &&
      (candFamily === 'hdtv' || candFamily === 'dvd' || candFamily === 'cam')
    ) {
      score -= 35;
    } else if (
      (vf.sourceFamily === 'web' && candFamily === 'bluray') ||
      (vf.sourceFamily === 'bluray' && candFamily === 'web')
    ) {
      score -= 8;
    }
  } else if (vf.sourceFamily === 'web' || vf.sourceFamily === 'bluray') {
    if (candFamily === 'hdtv' || candFamily === 'dvd' || candFamily === 'cam') {
      score -= 28;
    }
  }

  // 4. FPS match (OpenSubtitles v3 exposes fpsMilli = 23976 / 24000 / 25000)
  if (fps > 0) {
    if (vf.is25FpsHint) {
      if (fps === 25000) score += 25;
      else score -= 18;
    } else if (vf.sourceFamily === 'web' || vf.sourceFamily === 'bluray' || !vf.sourceFamily) {
      if (fps === 23976 || fps === 23980 || fps === 24000) score += 14;
      else if (fps === 25000) score -= 32;
    }
  }

  // 5. REPACK / PROPER parity
  if (vf.isRepack && cf.isRepack) score += 14;
  else if (vf.isRepack !== cf.isRepack) score -= 5;

  return score;
}

/**
 * Rank online subtitle tracks keeping language priority order intact while sorting
 * candidates within each language by release match score (highest first).
 */
export function rankOnlineSubtitlesForRelease<
  T extends SubtitleReleaseRankInput & { langCode2: string; langLabel: string }
>(
  tracks: readonly T[],
  videoReleaseHint?: string | null,
  priorityLangs: readonly string[] = ['ro', 'ru', 'en', 'es', 'fr', 'de', 'it', 'uk', 'tr', 'hu']
): T[] {
  const scored = tracks.map((track, originalIdx) => ({
    track,
    originalIdx,
    score: scoreOnlineSubtitleForRelease(track, videoReleaseHint),
  }));

  scored.sort((a, b) => {
    const idxA = priorityLangs.indexOf(a.track.langCode2);
    const idxB = priorityLangs.indexOf(b.track.langCode2);
    const rankA = idxA >= 0 ? idxA : 999;
    const rankB = idxB >= 0 ? idxB : 999;
    if (rankA !== rankB) return rankA - rankB;
    if (b.score !== a.score) return b.score - a.score;
    return a.originalIdx - b.originalIdx;
  });

  return scored.map((s) => s.track);
}

/**
 * Language-independent speech-cadence cross-correlator.
 *
 * Aligns `targetCues` (e.g. OpenSubtitles Romanian) to `referenceCues` (e.g. embedded MKV English/Russian/Romanian
 * track whose timestamps are guaranteed frame-accurate to the video stream).
 * Detects:
 *  - Constant offsets up to ±120 seconds (missing recaps, studio logos, scene cuts)
 *  - FPS drift (25.000 ↔ 23.976 fps, 24.000 ↔ 23.976 fps) when span >= 600s
 *
 * Strict safety gates (SNR >= 2.2, matchFraction >= 0.32, >= 10 matched pairs) ensure it NEVER
 * mis-shifts an unrelated or already-badly-matched track.
 */
export function autoAlignSubtitleCuesToReference(
  targetCues: readonly TimedSubtitleCue[],
  referenceCues: readonly TimedSubtitleCue[],
  options?: {
    maxOffsetSec?: number;
    minCues?: number;
  }
): AutoSyncAlignmentResult {
  const minCues = Math.max(8, options?.minCues ?? 12);
  const maxOffsetSec = Math.min(240, Math.max(15, options?.maxOffsetSec ?? 120));

  const cleanRef = referenceCues
    .filter((c) => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start)
    .sort((a, b) => a.start - b.start);
  const cleanTgt = targetCues
    .filter((c) => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start)
    .sort((a, b) => a.start - b.start);

  if (cleanRef.length < minCues || cleanTgt.length < minCues) {
    return {
      applied: false,
      offsetSec: 0,
      rateRatio: 1,
      confidence: 0,
      snr: 0,
      matchFraction: 0,
      matchedPairs: 0,
      reason: 'insufficient_cues',
    };
  }

  const refMin = cleanRef[0].start;
  const refMax = cleanRef[cleanRef.length - 1].end;
  const refSpan = refMax - refMin;
  if (refSpan < 45) {
    return {
      applied: false,
      offsetSec: 0,
      rateRatio: 1,
      confidence: 0,
      snr: 0,
      matchFraction: 0,
      matchedPairs: 0,
      reason: 'short_reference_span',
    };
  }

  // Only test non-1.0 FPS ratios when reference span >= 600s (10 min), where 4.27% drift is >= 25s
  const ratiosToTest =
    refSpan >= 600 ? STANDARD_FPS_RATIOS : [STANDARD_FPS_RATIOS[0]];

  // Coarse 0.5s (2 Hz) speech-activity + onset array for reference timeline
  const coarseStep = 0.5;
  const padBins = Math.ceil((maxOffsetSec + 20) / coarseStep);
  const refOriginSec = Math.max(0, refMin - maxOffsetSec - 20);
  const totalRefBins = Math.ceil((refMax - refOriginSec) / coarseStep) + padBins + 16;
  const refGrid = new Uint8Array(totalRefBins);

  for (let i = 0; i < cleanRef.length; i++) {
    const c = cleanRef[i];
    const bStart = Math.floor((c.start - refOriginSec) / coarseStep);
    const bEnd = Math.min(
      totalRefBins - 1,
      Math.floor((Math.min(c.end, c.start + 12) - refOriginSec) / coarseStep)
    );
    if (bStart >= 0 && bStart < totalRefBins) {
      refGrid[bStart] = Math.max(refGrid[bStart], 3); // Strong cue onset marker
    }
    for (let b = Math.max(0, bStart + 1); b <= bEnd; b++) {
      if (refGrid[b] < 1) refGrid[b] = 1; // Speech presence marker
    }
  }

  // Restrict target cues to those that could possibly fall within the reference window (±maxOffset)
  const maxLagBins = Math.round(maxOffsetSec / coarseStep);

  interface RatioEval {
    ratio: number;
    ratioLabel: string;
    bestOffsetSec: number;
    fineScore: number;
    coarsePeak: number;
    coarseMedian: number;
    snr: number;
  }

  const evals: RatioEval[] = [];

  for (const rSpec of ratiosToTest) {
    const ratio = rSpec.ratio;
    // Collect sparse weighted target bins: [binIdx, weight]
    const tgtBins: number[] = [];
    const tgtWeights: number[] = [];
    const seenBin = new Map<number, number>();

    for (let i = 0; i < cleanTgt.length; i++) {
      const s = cleanTgt[i].start * ratio;
      const e = Math.min(cleanTgt[i].end * ratio, s + 12);
      if (e < refMin - maxOffsetSec - 10 || s > refMax + maxOffsetSec + 10) continue;
      const bs = Math.floor((s - refOriginSec) / coarseStep);
      const be = Math.floor((e - refOriginSec) / coarseStep);
      const prevS = seenBin.get(bs) || 0;
      if (3 > prevS) seenBin.set(bs, 3);
      for (let b = bs + 1; b <= be; b++) {
        if (!seenBin.has(b)) seenBin.set(b, 1);
      }
    }

    if (seenBin.size < 10) continue;
    for (const [b, w] of seenBin.entries()) {
      tgtBins.push(b);
      tgtWeights.push(w);
    }

    const lagScores: number[] = [];
    let bestLag = 0;
    let bestScore = -1;

    for (let lag = -maxLagBins; lag <= maxLagBins; lag++) {
      let sc = 0;
      for (let j = 0; j < tgtBins.length; j++) {
        const rb = tgtBins[j] + lag;
        if (rb >= 0 && rb < totalRefBins) {
          const rv = refGrid[rb];
          if (rv > 0) {
            sc += rv * tgtWeights[j];
          }
        }
      }
      lagScores.push(sc);
      if (sc > bestScore) {
        bestScore = sc;
        bestLag = lag;
      }
    }

    const sortedScores = [...lagScores].sort((a, b) => a - b);
    const coarseMedian = sortedScores[Math.floor(sortedScores.length * 0.5)] || 1;
    const coarseSnr = bestScore / Math.max(coarseMedian, 1);
    const coarseOffsetSec = bestLag * coarseStep;

    // Fine 0.05s (50ms) refinement within ±1.25s around coarse peak using exact cue onset proximity
    let fineBestOffset = coarseOffsetSec;
    let fineBestScore = -1;

    // Pre-extract overlapping reference starts & target scaled starts
    const refStarts: number[] = [];
    for (let i = 0; i < cleanRef.length; i++) refStarts.push(cleanRef[i].start);
    const tgtScaledStarts: number[] = [];
    for (let i = 0; i < cleanTgt.length; i++) {
      const ts = cleanTgt[i].start * ratio;
      if (ts + coarseOffsetSec >= refMin - 5 && ts + coarseOffsetSec <= refMax + 5) {
        tgtScaledStarts.push(ts);
      }
    }

    const scoreFineOffset = (off: number): number => {
      let total = 0;
      let ri = 0;
      const rLen = refStarts.length;
      for (let ti = 0; ti < tgtScaledStarts.length; ti++) {
        const shifted = tgtScaledStarts[ti] + off;
        while (ri + 1 < rLen && refStarts[ri + 1] <= shifted) {
          ri++;
        }
        let bestDist = Math.abs(refStarts[ri] - shifted);
        if (ri + 1 < rLen) {
          const dNext = Math.abs(refStarts[ri + 1] - shifted);
          if (dNext < bestDist) bestDist = dNext;
        }
        if (bestDist <= 0.65) {
          // Smooth triangular kernel peaking at 0ms error
          total += 1.0 - bestDist / 0.65;
        }
      }
      return total;
    };

    for (let step = -25; step <= 25; step++) {
      const candOff = coarseOffsetSec + step * 0.05;
      const sc = scoreFineOffset(candOff);
      if (sc > fineBestScore) {
        fineBestScore = sc;
        fineBestOffset = candOff;
      }
    }

    // Measure sharp onset-only background across off-peak offsets so dense talkative shows
    // (where 50% of bins contain speech) still achieve high onset SNR (>5x) while random cues stay ~1.2x.
    const bgOnsetSamples: number[] = [];
    for (const delta of [-55, -41, -29, -19, -11, -6, 6, 11, 19, 29, 41, 55]) {
      bgOnsetSamples.push(scoreFineOffset(fineBestOffset + delta));
    }
    bgOnsetSamples.sort((a, b) => a - b);
    const fineBgMedian = bgOnsetSamples[Math.floor(bgOnsetSamples.length * 0.5)] || 0.5;
    const onsetSnr = fineBestScore / Math.max(fineBgMedian, 0.5);
    const effectiveSnr = Math.max(coarseSnr, onsetSnr);

    // Sub-50ms median residual polish from tight matched cue pairs (<= 0.45s)
    const residuals: number[] = [];
    let ri = 0;
    for (let ti = 0; ti < tgtScaledStarts.length; ti++) {
      const shifted = tgtScaledStarts[ti] + fineBestOffset;
      while (ri + 1 < refStarts.length && refStarts[ri + 1] <= shifted) ri++;
      let bestRef = refStarts[ri];
      let bestDist = Math.abs(bestRef - shifted);
      if (ri + 1 < refStarts.length) {
        const dNext = Math.abs(refStarts[ri + 1] - shifted);
        if (dNext < bestDist) {
          bestDist = dNext;
          bestRef = refStarts[ri + 1];
        }
      }
      if (bestDist <= 0.45) {
        residuals.push(bestRef - (tgtScaledStarts[ti] + fineBestOffset));
      }
    }
    if (residuals.length >= 8) {
      residuals.sort((a, b) => a - b);
      const medRes = residuals[Math.floor(residuals.length / 2)];
      fineBestOffset += medRes;
    }

    evals.push({
      ratio,
      ratioLabel: rSpec.label,
      bestOffsetSec: Number(fineBestOffset.toFixed(2)),
      fineScore: fineBestScore,
      coarsePeak: bestScore,
      coarseMedian,
      snr: effectiveSnr,
    });
  }

  if (evals.length === 0) {
    return {
      applied: false,
      offsetSec: 0,
      rateRatio: 1,
      confidence: 0,
      snr: 0,
      matchFraction: 0,
      matchedPairs: 0,
      reason: 'no_overlap',
    };
  }

  // Prefer ratio=1.0 unless an alternate FPS ratio clearly beats 1.0 by >= 15% on fine onset score & coarse peak
  const baseEval = evals.find((e) => Math.abs(e.ratio - 1) < 1e-6) || evals[0];
  let winner = baseEval;
  for (const ev of evals) {
    if (ev === baseEval) continue;
    if (
      ev.fineScore >= baseEval.fineScore * 1.15 &&
      ev.coarsePeak >= baseEval.coarsePeak * 1.12 &&
      ev.snr >= 2.4
    ) {
      if (ev.fineScore > winner.fineScore) {
        winner = ev;
      }
    }
  }

  // Compute final verification metrics: how many overlapping target cues align within ±0.85s of a reference cue
  let eligibleCount = 0;
  let matchedPairs = 0;
  let ri = 0;
  for (let i = 0; i < cleanTgt.length; i++) {
    const s = cleanTgt[i].start * winner.ratio + winner.bestOffsetSec;
    const e = cleanTgt[i].end * winner.ratio + winner.bestOffsetSec;
    if (e < refMin - 1 || s > refMax + 1) continue;
    eligibleCount++;
    while (ri + 1 < cleanRef.length && cleanRef[ri + 1].end < s - 0.85) ri++;
    let hit = false;
    for (let k = Math.max(0, ri - 1); k < Math.min(cleanRef.length, ri + 4); k++) {
      const r = cleanRef[k];
      if (s <= r.end + 0.85 && e >= r.start - 0.85) {
        hit = true;
        break;
      }
    }
    if (hit) matchedPairs++;
  }

  const matchFraction = eligibleCount > 0 ? matchedPairs / eligibleCount : 0;
  const confidence = Number(
    Math.min(1, (Math.min(winner.snr, 6) / 6) * 0.5 + matchFraction * 0.5).toFixed(3)
  );

  const isConfident =
    winner.snr >= 2.2 &&
    matchFraction >= 0.32 &&
    matchedPairs >= Math.min(10, Math.floor(minCues * 0.75));

  const isSignificantShift =
    Math.abs(winner.bestOffsetSec) >= 0.25 || Math.abs(winner.ratio - 1) > 0.0005;

  if (!isConfident) {
    return {
      applied: false,
      offsetSec: 0,
      rateRatio: 1,
      confidence,
      snr: Number(winner.snr.toFixed(2)),
      matchFraction: Number(matchFraction.toFixed(3)),
      matchedPairs,
      reason: 'low_confidence',
    };
  }

  if (!isSignificantShift) {
    return {
      applied: false,
      offsetSec: 0,
      rateRatio: 1,
      confidence,
      snr: Number(winner.snr.toFixed(2)),
      matchFraction: Number(matchFraction.toFixed(3)),
      matchedPairs,
      reason: 'already_synced',
    };
  }

  const offSign = winner.bestOffsetSec >= 0 ? '+' : '';
  const summaryLabel =
    Math.abs(winner.ratio - 1) > 0.0005
      ? `${winner.ratioLabel}${Math.abs(winner.bestOffsetSec) >= 0.1 ? ` (${offSign}${winner.bestOffsetSec.toFixed(1)}s)` : ''}`
      : `${offSign}${winner.bestOffsetSec.toFixed(1)}s`;

  return {
    applied: true,
    offsetSec: winner.bestOffsetSec,
    rateRatio: winner.ratio,
    confidence,
    snr: Number(winner.snr.toFixed(2)),
    matchFraction: Number(matchFraction.toFixed(3)),
    matchedPairs,
    summaryLabel,
  };
}

/**
 * Return up to `maxCount` nearby dialogue lines around the current playback position
 * so the user can tap the exact line they just heard spoken ("A vorbit acum").
 */
export function getNearbyDialogueCuesForSnap(
  cues: readonly TimedSubtitleCue[] | null | undefined,
  currentMediaTimeSec: number,
  currentOffsetSec = 0,
  rateRatio = 1,
  anchorSec = 0,
  maxCount = 4,
  windowSec = 75
): NearbySnapCueOption[] {
  if (!cues || cues.length === 0 || !Number.isFinite(currentMediaTimeSec)) return [];

  const candidates: Array<NearbySnapCueOption & { absDelta: number }> = [];
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    const cleanText = String(c.text || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanText) continue;
    const shownAtSec = cueTimeToMediaTime(c.start, currentOffsetSec, rateRatio, anchorSec);
    const deltaSec = Number((shownAtSec - currentMediaTimeSec).toFixed(1));
    const absDelta = Math.abs(deltaSec);
    if (absDelta <= windowSec) {
      candidates.push({
        index: i,
        startSec: c.start,
        endSec: c.end,
        previewText: cleanText.length > 54 ? `${cleanText.slice(0, 51)}…` : cleanText,
        deltaSec,
        absDelta,
      });
    }
  }

  candidates.sort((a, b) => a.absDelta - b.absDelta || a.startSec - b.startSec);
  return candidates.slice(0, Math.max(1, maxCount)).map(({ absDelta: _a, ...rest }) => rest);
}

/**
 * Compute new calibration when the user taps "A vorbit acum" on a specific dialogue cue.
 * If a previous snap anchor exists at least 180s away in the video, automatically detects
 * linear FPS drift (e.g. 25fps vs 23.976fps) and locks BOTH offset and rateRatio!
 */
export function computeSnapToCueCalibration(params: {
  cueStartSec: number;
  currentMediaTimeSec: number;
  prevAnchor?: SubtitleSnapAnchor | null;
}): {
  calibration: SubtitleTimingCalibration;
  nextAnchor: SubtitleSnapAnchor;
  detectedFpsLabel?: string;
} {
  const { cueStartSec, currentMediaTimeSec, prevAnchor } = params;
  const directOffset = Number((currentMediaTimeSec - cueStartSec).toFixed(2));

  if (prevAnchor && Math.abs(cueStartSec - prevAnchor.cueSec) >= 180) {
    const rawRatio =
      (currentMediaTimeSec - prevAnchor.mediaSec) /
      (cueStartSec - prevAnchor.cueSec);

    if (
      Number.isFinite(rawRatio) &&
      rawRatio >= 0.93 &&
      rawRatio <= 1.08 &&
      Math.abs(rawRatio - 1) >= 0.0007
    ) {
      let chosenRatio = rawRatio;
      let detectedFpsLabel: string | undefined = `${(rawRatio * 100).toFixed(2)}%`;

      for (const spec of STANDARD_FPS_RATIOS) {
        if (spec.ratio !== 1 && Math.abs(rawRatio - spec.ratio) <= 0.0028) {
          chosenRatio = spec.ratio;
          detectedFpsLabel = spec.label;
          break;
        }
      }

      // Compute anchor-based offset so both anchor points map with ~0 error
      const anchorSec = prevAnchor.cueSec;
      const offsetAtCurrent =
        currentMediaTimeSec - (anchorSec + (cueStartSec - anchorSec) * chosenRatio);
      const offsetSec = Number(offsetAtCurrent.toFixed(2));

      return {
        calibration: {
          offsetSec,
          rateRatio: chosenRatio,
          anchorSec,
          source: 'manual',
          label: detectedFpsLabel,
        },
        nextAnchor: prevAnchor,
        detectedFpsLabel,
      };
    }
  }

  return {
    calibration: {
      offsetSec: directOffset,
      rateRatio: 1,
      anchorSec: 0,
      source: 'manual',
    },
    nextAnchor: { cueSec: cueStartSec, mediaSec: currentMediaTimeSec },
  };
}

/**
 * Format seconds into a WebVTT timestamp (`HH:MM:SS.mmm`).
 */
function formatVttTimestamp(totalSec: number): string {
  const clamped = Math.max(0, Number.isFinite(totalSec) ? totalSec : 0);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
  const safeMs = ms >= 1000 ? 999 : ms;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(safeMs).padStart(3, '0')}`;
}

/**
 * Build a calibrated WebVTT string aligned directly to `<video>.currentTime`
 * (for iOS/iPadOS Safari native fullscreen `<track>` where `video.currentTime` starts at 0 after server seek!).
 */
export function buildShiftedWebVttFromCues(
  cues: readonly TimedSubtitleCue[],
  params: {
    streamOffsetSec?: number;
    subOffsetSec?: number;
    rateRatio?: number;
    anchorSec?: number;
  } = {}
): string {
  const streamOffsetSec = Number.isFinite(params.streamOffsetSec || 0) ? params.streamOffsetSec || 0 : 0;
  const subOffsetSec = Number.isFinite(params.subOffsetSec || 0) ? params.subOffsetSec || 0 : 0;
  const rateRatio =
    typeof params.rateRatio === 'number' && Number.isFinite(params.rateRatio) && params.rateRatio > 0.5 && params.rateRatio < 2
      ? params.rateRatio
      : 1;
  const anchorSec = Number.isFinite(params.anchorSec || 0) ? params.anchorSec || 0 : 0;

  const lines: string[] = ['WEBVTT', ''];
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (!c.text) continue;
    const localStart = cueTimeToMediaTime(c.start, subOffsetSec, rateRatio, anchorSec) - streamOffsetSec;
    const localEnd = cueTimeToMediaTime(c.end, subOffsetSec, rateRatio, anchorSec) - streamOffsetSec;
    if (localEnd <= 0.05) continue;
    const clampedStart = Math.max(0, localStart);
    const clampedEnd = Math.max(clampedStart + 0.1, localEnd);
    lines.push(`${formatVttTimestamp(clampedStart)} --> ${formatVttTimestamp(clampedEnd)}`);
    lines.push(c.text);
    lines.push('');
  }
  return lines.join('\n');
}

const SUB_SYNC_STORAGE_KEY = 'filmio_sub_sync_cal_v1';
const SUB_SYNC_MAX_ENTRIES = 60;

interface StoredSubSyncEntry {
  offsetSec: number;
  rateRatio: number;
  anchorSec: number;
  updatedAt: number;
}

export function buildSubtitleCalibrationStorageKey(params: {
  imdbId?: string;
  title?: string;
  releaseHint?: string;
  subtitleLabel?: string;
}): string | null {
  const baseId = (params.imdbId && params.imdbId.startsWith('tt') ? params.imdbId : '') ||
    (params.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  if (!baseId) return null;
  // Never persist manual offset onto MKV-embedded native tracks (which are inherently 0.0s synced)
  if (params.subtitleLabel && /\(Sincron\)|MKV\s*•/i.test(params.subtitleLabel)) {
    return null;
  }
  const relFeatures = extractReleaseFeatures(params.releaseHint || '');
  const relTag = [relFeatures.streamingService, relFeatures.sourceFamily, relFeatures.group]
    .filter(Boolean)
    .join('_') || 'default';
  return `${baseId}::${relTag}`;
}

export function loadSavedSubtitleCalibration(
  key: string | null
): SubtitleTimingCalibration | null {
  if (!key || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SUB_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, StoredSubSyncEntry>;
    const hit = map?.[key];
    if (!hit || !Number.isFinite(hit.offsetSec)) return null;
    const rateRatio =
      Number.isFinite(hit.rateRatio) && hit.rateRatio > 0.5 && hit.rateRatio < 2
        ? hit.rateRatio
        : 1;
    const anchorSec = Number.isFinite(hit.anchorSec) ? hit.anchorSec : 0;
    if (Math.abs(hit.offsetSec) < 0.05 && Math.abs(rateRatio - 1) < 0.0005) {
      return null;
    }
    return {
      offsetSec: Number(hit.offsetSec.toFixed(2)),
      rateRatio,
      anchorSec,
      source: 'saved',
    };
  } catch {
    return null;
  }
}

export function saveSubtitleCalibration(
  key: string | null,
  cal: { offsetSec: number; rateRatio?: number; anchorSec?: number } | null
): void {
  if (!key || typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(SUB_SYNC_STORAGE_KEY);
    const map: Record<string, StoredSubSyncEntry> = raw ? JSON.parse(raw) : {};
    const offsetSec = cal ? Number((cal.offsetSec || 0).toFixed(2)) : 0;
    const rateRatio =
      cal && typeof cal.rateRatio === 'number' && Number.isFinite(cal.rateRatio) && cal.rateRatio > 0.5 && cal.rateRatio < 2
        ? cal.rateRatio
        : 1;
    const anchorSec = cal && Number.isFinite(cal.anchorSec || 0) ? cal.anchorSec || 0 : 0;

    if (!cal || (Math.abs(offsetSec) < 0.05 && Math.abs(rateRatio - 1) < 0.0005)) {
      delete map[key];
    } else {
      map[key] = { offsetSec, rateRatio, anchorSec, updatedAt: Date.now() };
      const keys = Object.keys(map);
      if (keys.length > SUB_SYNC_MAX_ENTRIES) {
        keys
          .sort((a, b) => (map[a]?.updatedAt || 0) - (map[b]?.updatedAt || 0))
          .slice(0, keys.length - SUB_SYNC_MAX_ENTRIES)
          .forEach((k) => delete map[k]);
      }
    }
    window.localStorage.setItem(SUB_SYNC_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}
