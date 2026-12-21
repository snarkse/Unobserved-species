import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canReuseRefreshInputs, makeIncrementalSeed, packRefreshInputs, unpackRefreshInputs, FULL_RECONCILE_MS } from '../src/refresh-planning.js';

const now = Date.parse('2026-12-20T12:00:00Z');
const stamp = new Date(now - 1000).toISOString();
const counties = [{key:'A',place_id:1},{key:'B',place_id:2}];
const inputs = {
  generation:stamp, fingerprint:'fp', scanStartedAt:stamp, fullReconciledAt:stamp,
  countyRows:{A:[{count:3}],B:[{count:5}]}, monthRows:{A:[],B:[]}, monthKey:'2026-12',
  recentRows:[{id:10,observed_on:'2026-12-19',quality_grade:'research',taxon:{id:1}}]
};

test('only matching, recent, complete source inputs can be reused', () => {
  assert.equal(canReuseRefreshInputs(inputs,{refreshedAt:stamp},'fp',now),true);
  assert.equal(canReuseRefreshInputs(inputs,{refreshedAt:'other'},'fp',now),false);
  assert.equal(canReuseRefreshInputs(inputs,{refreshedAt:stamp},'other',now),false);
  assert.equal(canReuseRefreshInputs(inputs,{refreshedAt:stamp},'fp',now+FULL_RECONCILE_MS),false);
  assert.equal(canReuseRefreshInputs(null,{refreshedAt:stamp},'fp',now),false);
});

test('changed counties are reacquired and recency is replaced by observation ID', () => {
  const changes = [
    {id:10,place_ids:[1],observed_on:'2026-12-19',quality_grade:'casual',taxon:{id:1}},
    {id:11,place_ids:[1],observed_on:'2026-12-20',quality_grade:'needs_id',taxon:{id:2}}
  ];
  const result = makeIncrementalSeed(inputs,changes,counties,'2026-12','2026-11-01',x=>x);
  assert.deepEqual(Object.keys(result.countyRows),['B']);
  assert.deepEqual(Object.keys(result.monthRows),['B']);
  assert.deepEqual(result.recentRows.map(x=>x.id),[11]);
  assert.equal(result.fullReconciledAt,stamp);
});

test('month rollover refreshes every monthly count; unknown locations require full refresh', () => {
  const result = makeIncrementalSeed(inputs,[],counties,'2027-01','2026-11-01',x=>x);
  assert.deepEqual(result.monthRows,{});
  assert.equal(makeIncrementalSeed(inputs,[{id:12,place_ids:[99]}],counties,'2026-12','2026-11-01',x=>x),null);
  assert.equal(makeIncrementalSeed({...inputs,countyRows:{}},[],counties,'2026-12','2026-11-01',x=>x),null);
});

test('source inputs deduplicate taxon metadata and retain pool fields', () => {
  const taxon = { id: 1, rank: 'species', name: 'Example' };
  const source = { ...inputs, countyRows: { A: [{ count: 3, taxon }], B: [] },
    monthRows: { A: [{ count: 1, taxon }], B: [] },
    recentRows: [{ id: 20, taxon, observed_on: '2026-12-19', quality_grade: 'research', place: { id: 1 } }] };
  const packed = packRefreshInputs(source);
  assert.equal(packed.taxa.length, 1);
  const restored = unpackRefreshInputs(packed);
  assert.deepEqual(restored.countyRows, source.countyRows);
  assert.deepEqual(restored.monthRows, source.monthRows);
  assert.deepEqual(restored.recentRows[0], { id: 20, taxon, observed_on: '2026-12-19', quality_grade: 'research', place_id: 1 });
  assert.equal(unpackRefreshInputs({ format: 999 }), null);
});
