import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeIndexedDB, installFakeLocalStorage } from './helpers.mjs';
import { apiGet, readCache, writeCache } from '../src/data.js';

test('a failed offline request leaves the last complete snapshot available', async () => {
  installFakeIndexedDB();
  installFakeLocalStorage();
  const snapshot = {
    refreshedAt: '2026-12-20T12:00:00.000Z',
    counties: [{ county: 'Ramsey', state: 'MN', place_id: 13467 }],
    pool: [{ id: 1, commonName: 'Example', taxon: { id: 1, rank: 'species', name: 'Example species' } }],
    recentFinds: [], diagnostics: { poolSize: 1 }
  };
  assert.equal(await writeCache(snapshot), true);
  const previousFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => { requests++; throw new TypeError('Offline'); };
  try {
    await assert.rejects(apiGet('observations', {}, undefined, { maxAttempts: 1 }), /Offline/);
    const saved = await readCache();
    assert.equal(saved.data.pool[0].id, 1);
    assert.equal(saved.data.refreshedAt, snapshot.refreshedAt);
    assert.equal(requests, 1, 'reading the cache makes no network request');
    assert.equal(await writeCache({ ...snapshot, diagnostics: { poolSize: 2 } }), false);
    assert.equal((await readCache()).data.pool[0].id, 1);
  } finally { globalThis.fetch = previousFetch; }
});
