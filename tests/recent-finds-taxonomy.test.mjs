/* Extension of the taxonomic eligibility correction to personal
 * observation history (approved by Elijah 2026-11-30).
 *
 * The 45-day observation scan and Recent personal finds no longer
 * restrict retrieval to species rank. An observation identified to a
 * recognized infraspecies is resolved to its parent species through
 * taxon IDs and explicit ancestry (the same resolution layer as pool
 * eligibility): the parent is the species the observer is treated as
 * having observed, and the Recently Observed entry keeps the
 * observation's actual infraspecies identification as a qualification
 * (identifiedAs) instead of relabelling it.
 *
 * The flying-squirrel fixtures mirror the owner's worked example: a
 * North Carolina observation uploaded as Carolina Northern Flying
 * Squirrel, an infraspecies of Northern Flying Squirrel.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildPool, buildTaxonInfo } from '../src/data.js';
import { loadConfig, smallConfig, loadDataModule, installFakeIndexedDB, installFakeLocalStorage, installFetchStub, jsonResponse } from './helpers.mjs';

const KINGDOM = { id: 1, rank: 'kingdom', name: 'Animalia', ancestor_ids: [1] };
const GENUS_FLY = { id: 4001, rank: 'genus', name: 'Glaucomys', ancestor_ids: [1, 4001] };
const SP_FLY = { id: 5001, rank: 'species', name: 'Glaucomys sabrinus', preferred_common_name: 'Northern Flying Squirrel', iconic_taxon_name: 'Mammalia', ancestor_ids: [1, 4001, 5001], ancestors: [], establishment_means: null, conservation_statuses: [], default_photo: null };
const SUB_FLY = { id: 5011, rank: 'subspecies', name: 'Glaucomys sabrinus coloratus', preferred_common_name: 'Carolina Northern Flying Squirrel', ancestor_ids: [1, 4001, 5001, 5011] };
const SUB_FLY2 = { id: 5012, rank: 'subspecies', name: 'Glaucomys sabrinus lucifugus', preferred_common_name: 'San Bernardino Flying Squirrel', ancestor_ids: [1, 4001, 5001, 5012] };
const GENUS_VOLANS = { id: 4002, rank: 'genus', name: 'Glaucomys', ancestor_ids: [1, 4002] };
// Name suggests Northern Flying Squirrel; ancestry says Southern. IDs win.
const SUB_TRAP = { id: 6011, rank: 'subspecies', name: 'Glaucomys sabrinus impostor', preferred_common_name: 'False Northern Flying Squirrel', ancestor_ids: [1, 4002, 6001, 6011] };
const SP_OTHER = { id: 6001, rank: 'species', name: 'Glaucomys volans', preferred_common_name: 'Southern Flying Squirrel', iconic_taxon_name: 'Mammalia', ancestor_ids: [1, 4002, 6001], ancestors: [], establishment_means: null, conservation_statuses: [], default_photo: null };
// Species ancestor 9999 does not exist; the taxa endpoint returns nothing for it.
const ORPHAN_SUB = { id: 7011, rank: 'subspecies', name: 'Glaucomys sabrinus ghost', ancestor_ids: [1, 4001, 9999, 7011] };
const GENUS_LINARIA = { id: 8001, rank: 'genus', name: 'Linaria', ancestor_ids: [1, 8001] };

const TAXA_BY_ID = { 1: KINGDOM, 4001: GENUS_FLY, 5001: SP_FLY, 4002: GENUS_VOLANS, 6001: SP_OTHER };

const obs = (id, taxon, observed_on, placeName = 'Ramsey County') => ({
  id, observed_on, quality_grade: 'research', taxon,
  place_ids: [13467], place: placeName ? { id: 13467, name: placeName } : null
});
const COUNTY_SCOPE = [{ county: 'Ramsey', state: 'MN', place_id: 13467, key: 'Ramsey, MN' }];
const FIRST_LOGIN_AT = '2026-11-28T12:00:00.000Z';
const fetchLocalFinds = data => data.fetchRecentFinds(9701310, COUNTY_SCOPE, { firstLoginAt: FIRST_LOGIN_AT });

// Fetch stub for fetchRecentFinds: the window retrieval honours the
// sliding-window contract (id ascending, id_above), the taxa endpoint
// answers by ID from the fixture map, and taxon_id lookups return the
// configured earliest observation (the real endpoint matches the
// species' infraspecies too - verified live 2026-11-30).
function findsHandler({ windowObs, earliestByTaxon = {} }) {
  return url => {
    const path = url.pathname.replace('/v1/', '');
    const q = url.searchParams;
    if (path === 'observations' && q.has('taxon_id')) {
      const e = earliestByTaxon[q.get('taxon_id')];
      return jsonResponse({ total_results: e ? 1 : 0, results: e ? [e] : [] });
    }
    if (path === 'observations') {
      const above = Number(q.get('id_above') || 0);
      const rest = windowObs.filter(o => o.id > above).sort((a, b) => a.id - b.id);
      return jsonResponse({ total_results: windowObs.length, results: rest.slice(0, 200) });
    }
    if (path === 'taxa') {
      return jsonResponse({ results: q.get('taxon_id').split(',').map(id => TAXA_BY_ID[id]).filter(Boolean) });
    }
    throw new Error(`unexpected request: ${url}`);
  };
}
const loadFinds = () => loadDataModule('export { fetchRecentFinds };');

test('extension 1: an in-area subspecies observation appears as its parent species', async () => {
  const data = await loadFinds();
  const subObs = obs(11, SUB_FLY, '2026-11-25');
  const calls = installFetchStub(findsHandler({ windowObs: [subObs], earliestByTaxon: { 5001: subObs } }));
  const finds = await fetchLocalFinds(data);
  assert.equal(finds.length, 1);
  assert.equal(finds[0].taxon.id, 5001, 'the entry identity is the parent species');
  assert.equal(finds[0].taxon.name, 'Glaucomys sabrinus');
  assert.equal(finds[0].taxon.preferred_common_name, 'Northern Flying Squirrel');
  assert.equal(finds[0].firstObserved, '2026-11-25');
  assert.equal(finds[0].county, 'Ramsey, MN');
  const windowCall = calls.find(u => u.pathname.endsWith('observations') && !u.searchParams.has('taxon_id'));
  assert.ok(windowCall, 'the window retrieval happened');
  assert.equal(windowCall.searchParams.get('user_id'), '9701310', 'observer identity preserved');
  assert.equal(windowCall.searchParams.get('d1'), '2026-11-21', 'seven-day first-login backfill preserved');
  assert.ok(!windowCall.searchParams.has('rank'), 'no rank restriction on the retrieval');
  assert.equal(windowCall.searchParams.get('place_id'), '13467', 'Recent Finds acquisition is scoped to the profile counties');
  assert.ok(calls.some(u => u.pathname.endsWith('taxa')), 'the missing ancestors were completed from the taxa endpoint');
});

test('extension 2: the entry preserves the actual infraspecies identification as a qualification', async () => {
  const data = await loadFinds();
  const subObs = obs(11, SUB_FLY, '2026-11-25');
  installFetchStub(findsHandler({ windowObs: [subObs], earliestByTaxon: { 5001: subObs } }));
  const finds = await fetchLocalFinds(data);
  assert.equal(finds.length, 1);
  assert.deepEqual(finds[0].identifiedAs, {
    id: 5011, name: 'Glaucomys sabrinus coloratus',
    preferred_common_name: 'Carolina Northern Flying Squirrel', rank: 'subspecies'
  });
  assert.notEqual(finds[0].taxon.id, 5011, 'the entry is not relabelled as the infraspecies');
  assert.equal(finds[0].taxon.rank, 'species', 'the entry identity stays at species rank');
});

test('extension 3: a species-rank personal observation behaves exactly as before', async () => {
  const data = await loadFinds();
  const spObs = obs(11, SP_FLY, '2026-11-26', 'Ramsey County');
  const calls = installFetchStub(findsHandler({ windowObs: [spObs], earliestByTaxon: { 5001: spObs } }));
  const finds = await fetchLocalFinds(data);
  assert.equal(finds.length, 1);
  assert.equal(finds[0].taxon.id, 5001);
  assert.equal(finds[0].identifiedAs, null, 'no qualification for a species-rank find');
  assert.equal(finds[0].firstObserved, '2026-11-26');
  assert.equal(calls.filter(u => u.pathname.endsWith('taxa')).length, 0, 'no ancestor completion is requested when nothing needs it');
});

test('extension 4: multiple infraspecies of one parent produce a single find, dated by the earliest form', async () => {
  const data = await loadFinds();
  const windowObs = [obs(11, SUB_FLY, '2026-11-28'), obs(12, SUB_FLY2, '2026-11-25'), obs(13, SP_FLY, '2026-11-29')];
  installFetchStub(findsHandler({ windowObs, earliestByTaxon: { 5001: obs(12, SUB_FLY2, '2026-11-25') } }));
  const finds = await fetchLocalFinds(data);
  assert.equal(finds.length, 1, 'one parent-species entry, not one per infraspecies');
  assert.equal(finds[0].taxon.id, 5001);
  assert.equal(finds[0].firstObserved, '2026-11-25', 'the earliest observation of the parent, in any form');
  assert.equal(finds[0].identifiedAs.id, 5012, 'the qualification names the form that was actually first');
});

test('extension 5: a similar name never assigns the wrong parent - ancestry decides', async () => {
  const data = await loadFinds();
  const trapObs = obs(11, SUB_TRAP, '2026-11-25');
  installFetchStub(findsHandler({ windowObs: [trapObs], earliestByTaxon: { 6001: trapObs } }));
  const finds = await fetchLocalFinds(data);
  assert.equal(finds.length, 1);
  assert.equal(finds[0].taxon.id, 6001, 'the parent is Southern Flying Squirrel, per the ancestry, not the name');
  assert.equal(finds[0].identifiedAs.id, 6011);
  assert.ok(!finds.some(f => f.taxon.id === 5001), 'Northern Flying Squirrel is not credited');
});

test('extension 6: an unresolvable taxon and an above-species observation form no find', async () => {
  const data = await loadFinds();
  const windowObs = [obs(11, ORPHAN_SUB, '2026-11-25'), obs(12, GENUS_LINARIA, '2026-11-25')];
  const calls = installFetchStub(findsHandler({ windowObs }));
  const finds = await fetchLocalFinds(data);
  assert.deepEqual(finds, [], 'nothing is guessed into a species');
  assert.equal(calls.filter(u => u.searchParams.has('taxon_id') && u.pathname.endsWith('observations')).length, 0, 'no first-find lookup is wasted on unresolvable taxa');
});

test('extension 7: sliding-window pagination retrieves an infraspecies observation on a later page', async () => {
  const data = await loadFinds();
  const filler = Array.from({ length: 205 }, (_, i) => obs(1000 + i, SP_OTHER, '2026-11-23', 'Ramsey County'));
  const subObs = obs(2000, SUB_FLY, '2026-11-25');
  const calls = installFetchStub(findsHandler({
    windowObs: [...filler, subObs],
    earliestByTaxon: { 6001: filler[0], 5001: subObs }
  }));
  const finds = await fetchLocalFinds(data);
  const windowCalls = calls.filter(u => u.pathname.endsWith('observations') && !u.searchParams.has('taxon_id'));
  assert.ok(windowCalls.length >= 2, 'the window paged');
  assert.ok(windowCalls.some(u => u.searchParams.has('id_above')), 'the sliding window advanced by id_above');
  assert.ok(calls.every(u => !u.searchParams.has('rank')), 'no request in the whole retrieval carries a rank parameter');
  const fly = finds.filter(f => f.taxon.id === 5001);
  assert.equal(fly.length, 1, 'the page-2 subspecies observation was retrieved and grouped');
  assert.equal(fly[0].identifiedAs.id, 5011);
  assert.equal(finds.filter(f => f.taxon.id === 6001).length, 1, 'the 205 same-species observations still form one find');
});

test('extension 8: a parent first observed before the window, through an infraspecies, is not a new find', async () => {
  const data = await loadFinds();
  const windowObs = [obs(11, SUB_FLY, '2026-11-25')];
  installFetchStub(findsHandler({ windowObs, earliestByTaxon: { 5001: obs(5, SUB_FLY, '2026-07-13') } }));
  const finds = await fetchLocalFinds(data);
  assert.deepEqual(finds, [], 'the species was already observed (as the subspecies) before the window opened');
});

test('extension 9: the 45-day scan attributes infraspecies recency to the parent species, once per observation', () => {
  const dayOffset = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  const taxonInfo = buildTaxonInfo([{ taxon: SP_FLY }, { taxon: SUB_FLY }, { taxon: SUB_FLY2 }, { taxon: GENUS_FLY }]);
  const RAMSEY = { key: 'Ramsey, MN', place_id: 13467 };
  const scanObs = (id, taxon, daysAgo, grade, placeId = 13467) => ({ id, taxon, observed_on: dayOffset(daysAgo), quality_grade: grade, place: placeId ? { id: placeId } : null });
  const pool = buildPool({
    countyRows: [{ county: RAMSEY, rows: [{ taxon: SP_FLY, count: 5 }] }],
    globalObservedIds: new Set(),
    taxonInfo,
    recentRows: [
      scanObs(33, SP_FLY, 2, 'needs_id'),        // no 30-day count (not Research Grade); recency candidate
      scanObs(31, SUB_FLY, 0, 'research'),       // counts toward the parent, with county; newest
      scanObs(32, SUB_FLY2, 5, 'research', null),// counts toward the parent; no place to attribute
      scanObs(34, GENUS_FLY, 0, 'research'),     // above species: ignored entirely
      scanObs(35, SUB_FLY, 40, 'research')       // in the 45-day scan but outside 30 days: no count
    ]
  });
  assert.equal(pool.length, 1);
  assert.equal(pool[0].id, 5001);
  assert.equal(pool[0].last30DayCount, 2, 'each infraspecies observation counts once toward its parent');
  assert.deepEqual(pool[0].last30DayCountyCounts, { 'Ramsey, MN': 1 });
  assert.equal(pool[0].lastObservedAt, dayOffset(0));
  assert.equal(pool[0].lastObservationId, 31, 'the most recent observation is the subspecies one');
});

test('extension 10: an out-of-area subspecies excludes the parent but is not a This Location find', async () => {
  installFakeLocalStorage();
  installFakeIndexedDB();
  const data = await loadDataModule();
  const config = smallConfig(await loadConfig());
  const subObs = { ...obs(41, SUB_FLY, '2026-11-25', 'Buncombe County, NC'), place_ids: [99999] };
  const page = rows => ({ total_results: rows.length, results: rows });
  const row = (taxon, count) => ({ taxon, count });
  const calls = installFetchStub(url => {
    const path = url.pathname.replace('/v1/', '');
    const q = url.searchParams;
    if (path === 'observations/species_counts') {
      if (q.get('user_id') && !q.get('place_id')) return jsonResponse(page([row(SUB_FLY, 1)])); // global set: the subspecies record only
      if (q.get('user_id') && q.get('place_id')) return jsonResponse(page([]));
      if (q.get('month')) return jsonResponse(page([]));
      return jsonResponse(page([row(SP_FLY, 40)])); // well observed in the area
    }
    if (path === 'observations') {
      if (q.has('taxon_id')) return jsonResponse({ total_results: 1, results: [subObs] });
      if (q.get('user_id')) return jsonResponse({ total_results: 0, results: [] }); // county-filtered Recent Finds window
      return jsonResponse({ total_results: 0, results: [] }); // 45-day area scan
    }
    if (path === 'taxa') {
      return jsonResponse({ results: q.get('taxon_id').split(',').map(id => TAXA_BY_ID[id]).filter(Boolean) });
    }
    throw new Error(`unexpected request: ${url}`);
  });
  const result = await data.refreshData({ config, firstLoginAt: FIRST_LOGIN_AT });
  assert.ok(!result.pool.some(s => s.id === 5001), 'the parent species is excluded from Unobserved Species');
  assert.equal(result.diagnostics.globalObservedSpecies, 1, 'the global set resolves the subspecies record to its parent');
  assert.equal(result.recentFinds.length, 0, 'no qualifying new observation belongs to this profile area');
  const observationCalls = calls.filter(u => u.pathname.endsWith('observations'));
  assert.ok(observationCalls.length >= 2, 'the area scan and profile-scoped finds window both ran');
  assert.ok(observationCalls.every(u => !u.searchParams.has('rank')), 'no observations request carries a rank parameter');
});

test('extension 11: the Recently Observed presentation renders the qualification only when identifiedAs is present', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('f.identifiedAs?'), 'renderRecent guards on the qualification field, so pre-extension cache entries render unchanged');
  assert.ok(app.includes('Identified as'), 'the qualification is labelled as the actual identification');
  const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.id-pill'), 'the qualification pill has its own theme-token style');
});
