import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGbifOccurrenceEvidence, loadOccurrenceEvidence } from '../src/data.js';
import { installFakeLocalStorage } from './helpers.mjs';

test('occurrence cache distinguishes requested page depth and reuses identical queries', async () => {
  installFakeLocalStorage();
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async url => {
    const u = new URL(url);
    requests.push(u);
    if (u.pathname.includes('/species/match')) return { ok: true, json: async () => ({ usageKey: 42, matchType: 'EXACT', rank: 'SPECIES', scientificName: 'Example species' }) };
    const offset = Number(u.searchParams.get('offset'));
    return { ok: true, json: async () => ({ count: 900, results: Array.from({ length: 300 }, (_, i) => ({ key: offset + i + 1 })) }) };
  };
  try {
    const options = { taxon: { id: 42, scientificName: 'Example species' }, geometry: 'POLYGON((0 0,1 0,1 1,0 0))', profileId: 'cache-test' };
    const first = await loadGbifOccurrenceEvidence({ ...options, maxPages: 1 });
    const second = await loadGbifOccurrenceEvidence({ ...options, maxPages: 2 });
    const count = requests.length;
    const repeat = await loadGbifOccurrenceEvidence({ ...options, maxPages: 2 });
    assert.equal(first.records.length, 300);
    assert.equal(second.records.length, 600);
    assert.equal(second.status, 'partial');
    assert.equal(repeat.records.length, 600);
    assert.equal(requests.length, count);
  } finally { globalThis.fetch = originalFetch; }
});
