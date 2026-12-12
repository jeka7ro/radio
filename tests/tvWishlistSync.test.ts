import test from 'node:test';
import assert from 'node:assert/strict';

test('/api/tv-wishlist isolates Watchlist from Favorites, isolates per profileId, honors tombstones, handles bad JSON, and deduplicates Blob writes', async () => {
  const blobWrites: Array<{ key: string; value: unknown }> = [];
  const blobMem = new Map<string, unknown>();

  (globalThis as Record<string, unknown>).__aetherTestBlobStore = {
    async get(key: string) {
      return blobMem.has(key) ? structuredClone(blobMem.get(key)) : null;
    },
    async setJSON(key: string, value: unknown) {
      blobWrites.push({ key, value: structuredClone(value) });
      blobMem.set(key, structuredClone(value));
    },
  };

  try {
    const mod = await import(
      `../netlify/functions/tv-sync.mjs?wishlistTest=${Date.now()}`
    );
    const handler = mod.default as (req: Request) => Promise<Response>;

    const profA = `wish_prof_a_${Date.now()}`;
    const profB = `wish_prof_b_${Date.now()}`;
    const t1 = Date.now();
    const movieA = {
      id: 'tt15239678',
      name: 'Dune: Part Two',
      type: 'movie',
      savedAt: t1,
    };
    const movieB = {
      id: 'tt15398776',
      name: 'Oppenheimer',
      type: 'movie',
      savedAt: t1 + 10,
    };

    // 1. POST movieA to profA wishlist
    const r1 = await handler(
      new Request(`https://filmio.my/api/tv-wishlist?profileId=${profA}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([movieA]),
      })
    );
    assert.equal(r1.status, 200);
    const list1 = await r1.json();
    assert.equal(list1.length, 1);
    assert.equal(list1[0].id, movieA.id);

    // 2. Identical POST must NOT cause a redundant Blob write (Vector 6 write-dedupe)
    const writesAfterFirst = blobWrites.filter((w) => w.key === `wishlist_v1_${profA}`).length;
    assert.equal(writesAfterFirst, 1);
    const r1Dup = await handler(
      new Request(`https://filmio.my/api/tv-wishlist?profileId=${profA}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([movieA]),
      })
    );
    assert.equal(r1Dup.status, 200);
    const writesAfterDup = blobWrites.filter((w) => w.key === `wishlist_v1_${profA}`).length;
    assert.equal(writesAfterDup, 1, 'Duplicate identical wishlist POST must not rewrite Blob');

    // 3. Strict isolation from Favorites (/api/tv-saved) and from profB
    const rSavedA = await handler(
      new Request(`https://filmio.my/api/tv-saved?profileId=${profA}`)
    );
    const savedA = await rSavedA.json();
    assert.equal(
      savedA.some((x: { id?: string }) => x?.id === movieA.id),
      false,
      'Wishlist item must never leak into Favorites'
    );

    const rWishB = await handler(
      new Request(`https://filmio.my/api/tv-wishlist?profileId=${profB}`)
    );
    const wishB = await rWishB.json();
    assert.deepEqual(wishB, [], 'Wishlist must be isolated per profileId');

    // 4. Add movieB + remove movieA via X-Removed-Vod-Ids tombstone
    const removeTs = t1 + 1000;
    const r2 = await handler(
      new Request(`https://filmio.my/api/tv-wishlist?profileId=${profA}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Removed-Vod-Ids': JSON.stringify({ [movieA.id]: removeTs }),
        },
        body: JSON.stringify([movieB]),
      })
    );
    assert.equal(r2.status, 200);
    const list2 = await r2.json();
    assert.deepEqual(
      list2.map((x: { id: string }) => x.id),
      [movieB.id],
      'Removed wishlist title must stay deleted and not resurrect'
    );

    // 5. Re-add movieA with newer savedAt clears tombstone cleanly
    const reAddMovieA = { ...movieA, savedAt: removeTs + 500 };
    const r3 = await handler(
      new Request(`https://filmio.my/api/tv-wishlist?profileId=${profA}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([reAddMovieA, movieB]),
      })
    );
    assert.equal(r3.status, 200);
    const list3 = await r3.json();
    assert.deepEqual(
      list3.map((x: { id: string }) => x.id),
      [movieA.id, movieB.id]
    );

    // 6. Malformed JSON & null items handled gracefully with 200 OK
    const rBad = await handler(
      new Request(`https://filmio.my/api/tv-wishlist?profileId=${profA}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{bad-json',
      })
    );
    assert.equal(rBad.status, 200);
    const rNulls = await handler(
      new Request(`https://filmio.my/api/tv-wishlist?profileId=${profA}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([null, {}, { id: '' }]),
      })
    );
    assert.equal(rNulls.status, 200);
  } finally {
    delete (globalThis as Record<string, unknown>).__aetherTestBlobStore;
  }
});
