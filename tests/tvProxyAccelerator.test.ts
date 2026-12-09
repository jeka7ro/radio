import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveVkStreamWindowConfig,
  createBackpressuredSliceStream,
} from '../netlify/functions/tv-proxy.mjs';

test('resolveVkStreamWindowConfig streams full file continuously on QNAP (zero LG webOS premature 206 EOF) and keeps 3.5MB/192KB cap on serverless Netlify', () => {
  const qnapMp4 = resolveVkStreamWindowConfig({
    isServerless: false,
    isTsSeg: false,
    hasRange: true,
    totalBytes: 2_123_090_942,
  });
  assert.equal(qnapMp4.maxWindow, 2_123_090_942);
  assert.equal(qnapMp4.sliceBytes, 512 * 1024);
  assert.equal(qnapMp4.maxConc, 12);
  assert.ok(qnapMp4.maxLookahead >= 12 && qnapMp4.maxLookahead <= 24);

  const netlifyMp4 = resolveVkStreamWindowConfig({
    isServerless: true,
    isTsSeg: false,
    hasRange: true,
    totalBytes: 2_123_090_942,
  });
  assert.equal(netlifyMp4.maxWindow, 3.5 * 1024 * 1024);
  assert.equal(netlifyMp4.sliceBytes, 196608);
  assert.equal(netlifyMp4.maxConc, 12);

  const tsSeg = resolveVkStreamWindowConfig({
    isServerless: false,
    isTsSeg: true,
    hasRange: false,
    totalBytes: 8 * 1024 * 1024,
  });
  assert.equal(tsSeg.maxWindow, 25 * 1024 * 1024);
});

test('createBackpressuredSliceStream supports lazy byte ranges for multi-GB files with constant bounded memory', async () => {
  const ac = new AbortController();
  const seenRanges = [];
  const stream = await createBackpressuredSliceStream({
    startByte: 0,
    endByte: 1000 * 1024 - 1, // 1000 KB total
    firstSliceBytes: 64 * 1024,
    sliceBytes: 256 * 1024,
    maxConc: 3,
    maxLookahead: 4,
    abortController: ac,
    fetchSlice: async (s, e) => {
      seenRanges.push([s, e]);
      return new Uint8Array(e - s + 1);
    },
  });

  const reader = stream.getReader();
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
  }
  assert.equal(total, 1000 * 1024);
  assert.deepEqual(seenRanges[0], [0, 64 * 1024 - 1]);
  assert.deepEqual(seenRanges[1], [64 * 1024, 320 * 1024 - 1]);
  assert.equal(seenRanges[seenRanges.length - 1][1], 1000 * 1024 - 1);
});

test('createBackpressuredSliceStream delivers ordered bytes and strictly respects lookahead backpressure', async () => {
  const slices = Array.from({ length: 24 }, (_, i) => [i * 10, i * 10 + 9]);
  let maxStartedIdx = -1;
  const startedIndices = [];
  const ac = new AbortController();

  const stream = await createBackpressuredSliceStream({
    slices,
    maxConc: 3,
    maxLookahead: 4,
    abortController: ac,
    fetchSlice: async (s, e) => {
      const idx = Math.floor(s / 10);
      startedIndices.push(idx);
      if (idx > maxStartedIdx) maxStartedIdx = idx;
      await new Promise((r) => setTimeout(r, 4));
      return new Uint8Array([idx, e - s + 1]);
    },
  });

  // Give workers a moment while consumer has NOT read past first chunk yet
  await new Promise((r) => setTimeout(r, 40));
  // With readIdx=1, maxLookahead=4, workers must NOT have fetched all 24 slices into RAM!
  assert.ok(
    maxStartedIdx < 12,
    `Expected backpressure to cap lookahead well below 24, got maxStartedIdx=${maxStartedIdx}`
  );

  // Now drain the full stream and verify exact sequential order of all 24 slices
  const reader = stream.getReader();
  const received = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received.push(value[0]);
  }
  assert.deepEqual(
    received,
    Array.from({ length: 24 }, (_, i) => i)
  );
});

test('createBackpressuredSliceStream aborts cleanly when consumer cancels mid-stream', async () => {
  const slices = Array.from({ length: 30 }, (_, i) => [i * 10, i * 10 + 9]);
  const ac = new AbortController();
  let fetchedCount = 0;

  const stream = await createBackpressuredSliceStream({
    slices,
    maxConc: 3,
    maxLookahead: 4,
    abortController: ac,
    fetchSlice: async (s) => {
      fetchedCount++;
      await new Promise((r) => setTimeout(r, 5));
      return new Uint8Array([Math.floor(s / 10)]);
    },
  });

  const reader = stream.getReader();
  const first = await reader.read();
  assert.equal(first.done, false);
  assert.equal(first.value[0], 0);
  await reader.cancel();
  assert.equal(ac.signal.aborted, true);
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(fetchedCount < 20, `Expected cancel to halt remaining fetches, got ${fetchedCount}`);
});
