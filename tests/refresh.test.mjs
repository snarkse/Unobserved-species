/* refreshData integration tests with stubbed fetch and stand-in storage
 * (acceptance 5 and 12). A two-county slice of the real configuration
 * keeps the run small; the request scheduler's real 1,100 ms spacing
 * still applies, so this file takes on the order of half a minute.
 * Nothing here touches the network or the live API.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, smallConfig, loadDataModule, installFakeIndexedDB, installFakeLocalStorage, installFetchStub, jsonResponse } from './helpers.mjs';

const DB = 'twin-cities-unobserved';
const STORE = 'cache';
const config = await loadConfig();
const small = smallConfig(config);
installFakeLocalStorage();

const taxonA = { id: 101, rank: 'species', name: 'Species alpha', preferred_common_name: 'Alpha Species', iconic_taxon_name: 'Insecta', ancestors: [], establishment_means: null, conservation_statuses: [], default_photo: null };
const taxonB = { id: 102, rank: 'species', name: 'Species beta', preferred_common_name: 'Beta Species', iconic_taxon_name: 'Insecta', ancestors: [], establishment_means: null, conservation_statuses: [], default_photo: null };
const taxonG = { id: 104, rank: 'species', name: 'Species delta', preferred_common_name: 'Delta Species', iconic_taxon_name: 'Insecta', ancestors: [], establishment_means: null, conservation_statuses: [], default_photo: null };
const findTaxon = { id: 103, rank: 'species', name: 'Species gamma', preferred_common_name: 'Gamma Species' };
const findObs = { id: 6001, taxon: findTaxon, observed_on: '2026-11-25', place: { name: 'Ramsey County' } };
const scanObs = { id: 5001, taxon: { id: 101 }, observed_on: new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10), quality_grade: 'research', place: { id: 13467 } };

const page = rows => ({ total_results: rows.length, results: rows });
const row = (taxon, count) => ({ taxon, count });

function makeHandler(state) {
  return url => {
    const path = url.pathname.replace('/v1/', '');
    const q = url.searchParams;
    if (path === 'observations/species_counts') {
      const userId = q.get('user_id');
      const placeId = q.get('place_id');
      const month = q.get('month');
      if (userId && !placeId) return jsonResponse(page([row(taxonG, 7)])); // global observed set
      if (userId && placeId) return jsonResponse(page([])); // observer in-area set
      if (month) {
        if (state.failMonth) return jsonResponse('Result window is too large', { status: 403 });
        return jsonResponse(page(placeId === '13467' ? [row(taxonA, 2)] : []));
      }
      if (placeId === '13467') return jsonResponse(page([row(taxonA, 5), row(taxonG, 40)]));
      if (placeId === '13470') return jsonResponse(page([row(taxonA, 1), row(taxonB, 3)]));
    }
    if (path === 'observations') {
      if (q.get('user_id') && q.get('taxon_id')) return jsonResponse(page([findObs]));
      if (q.get('user_id')) return jsonResponse(page([findObs]));
      return jsonResponse(page([scanObs]));
    }
    if (path === 'taxa') {
      const byId = { 101: taxonA, 102: taxonB, 104: taxonG };
      return jsonResponse({ results: q.get('taxon_id').split(',').map(id => byId[id]).filter(Boolean) });
    }
    throw new Error(`unexpected request: ${url}`);
  };
}

const userIdParams = calls => calls.filter(u => u.searchParams.has('user_id')).map(u => u.searchParams.get('user_id'));

test('refresh builds the expected pool from the configured identity', async () => {
  const idb = installFakeIndexedDB();
  const data = await loadDataModule('export { allPages };');
  const calls = installFetchStub(makeHandler({ failMonth: false }));
  const result = await data.refreshData({ config: small });
  assert.deepEqual(result.pool.map(s => s.id).sort((a, b) => a - b), [101, 102]);
  assert.equal(result.pool.find(s => s.id === 101).areaCount, 6);
  assert.equal(result.diagnostics.globalObservedSpecies, 1);
  assert.equal(result.diagnostics.userAreaSpecies, 0);
  assert.equal(result.diagnostics.poolSize, 2);
  assert.equal(result.recentFinds.length, 1);
  assert.equal(result.recentFinds[0].taxon.id, 103);
  assert.equal(result.recentFinds[0].firstObserved, '2026-11-25');
  assert.equal(result.persisted, true);
  // Every user-specific request used the configured ID, and there were
  // several of them: global set, in-area set, recent finds list, and the
  // per-find first-observation lookup.
  const ids = userIdParams(calls);
  assert.ok(ids.length >= 4, `expected at least 4 user-specific requests, saw ${ids.length}`);
  assert.ok(ids.every(id => id === '9701310'));
  // A successful sync writes the main cache and clears the checkpoint.
  assert.ok(idb.peek(DB, STORE, data.CACHE_KEY));
  assert.equal(idb.peek(DB, STORE, data.CHECKPOINT_KEY), undefined);
  // The run configured the module's User Profile from the config.
  assert.equal(data.getUserProfile().inaturalistUsername, 'ahoppe2025');
  assert.equal(data.getUserProfile().inaturalistUserId, 9701310);
});

test('acceptance 5: changing the configured identity changes query inputs and the checkpoint fingerprint', async () => {
  installFakeIndexedDB();
  const data = await loadDataModule('export { allPages };');
  // Fingerprint: the identity is a component. The version component is 4
  // since the extension of the taxonomic eligibility correction to
  // personal observation history (2026-11-30; the correction itself set
  // 3): the bump deliberately invalidates checkpoints written under the
  // rank-filtered semantics (versions 1-3), which must never be resumed
  // into the corrected pipeline. Every other component is unchanged.
  const legacy = [
    4, 9701310, 3, '2026-11-21',
    config.area.counties.map(c => `${c.county}, ${c.state}:${c.place_id}`).join('|')
  ].join('::');
  assert.equal(data.checkpointFingerprint(config, 9701310), legacy);
  assert.notEqual(data.checkpointFingerprint(config, 424242), legacy);
  assert.ok(data.checkpointFingerprint(config, 424242).includes('::424242::'));
  // Query inputs: a full run under a different configured identity sends
  // that identity on every user-specific request.
  const variant = smallConfig(config, { inaturalist_login: 'someoneelse', inaturalist_user_id: 424242 });
  const calls = installFetchStub(makeHandler({ failMonth: false }));
  const result = await data.refreshData({ config: variant });
  const ids = userIdParams(calls);
  assert.ok(ids.length >= 4);
  assert.ok(ids.every(id => id === '424242'));
  assert.equal(result.diagnostics.poolSize, 2);
  assert.equal(data.getUserProfile().inaturalistUserId, 424242);
});

test('acceptance 12: a failed sync checkpoints, and the next run resumes without refetching finished phases', async () => {
  const idb = installFakeIndexedDB();
  const data = await loadDataModule('export { allPages };');
  const state = { failMonth: true };
  installFetchStub(makeHandler(state));
  const failure = await data.refreshData({ config: small }).then(
    () => { throw new Error('refresh should have failed'); },
    e => e
  );
  assert.match(failure.stage || '', /month/);
  assert.equal(failure.checkpointSaved, true);
  const checkpoint = idb.peek(DB, STORE, data.CHECKPOINT_KEY);
  assert.ok(checkpoint, 'checkpoint record preserved after failure');
  assert.equal(checkpoint.data.fingerprint, data.checkpointFingerprint(small, 9701310));
  assert.deepEqual(Object.keys(checkpoint.data.countyRows).sort(), ['Hennepin, MN', 'Ramsey, MN']);
  // Resume with the failure fixed: the per-county Research Grade phase,
  // the global set, and the in-area set come from the checkpoint and are
  // not requested again.
  state.failMonth = false;
  const calls = installFetchStub(makeHandler(state));
  const result = await data.refreshData({ config: small });
  assert.deepEqual(result.pool.map(s => s.id).sort((a, b) => a - b), [101, 102]);
  const countyPhaseCalls = calls.filter(u =>
    u.pathname.endsWith('observations/species_counts') && !u.searchParams.has('user_id') && !u.searchParams.has('month'));
  assert.equal(countyPhaseCalls.length, 0);
  assert.equal(userIdParams(calls).filter(id => id === '9701310').length, 2, 'only the recent-finds requests remain user-specific');
});
