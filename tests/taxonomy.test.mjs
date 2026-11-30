/* Taxonomic eligibility correction tests (approved 2026-11-30).
 *
 * The unit of pool eligibility is the parent species: observations
 * identified to a recognized infraspecies count toward their species,
 * for regional counts and for the observer's global exclusion alike.
 * Resolution is by explicit taxon ID and ancestor data only.
 *
 * The dataset regression at the end is driven by the discrepancy
 * investigation fixture (tests/fixtures/discrepancy-taxa.json, derived
 * from pool-diff on 2026-11-30): it asserts membership behaviour for the
 * 99 discrepant taxa, never a hardcoded pool total.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  buildPool, resolveSpeciesParentId, resolveObservedSpeciesIds, buildTaxonInfo, INFRASPECIES_RANKS
} from '../src/data.js';
import { loadConfig, smallConfig, loadDataModule, installFakeIndexedDB, installFakeLocalStorage, installFetchStub, jsonResponse } from './helpers.mjs';

const RAMSEY = { key: 'Ramsey, MN', place_id: 13467 };

// A small explicit taxonomy. Ancestor chains are ID lists ending in the
// taxon's own ID, exactly as the API returns them.
const GENUS = { id: 3001, rank: 'genus', name: 'Salix', ancestor_ids: [1, 3001] };
const SP_A = { id: 2001, rank: 'species', name: 'Salix alba', preferred_common_name: 'White Willow', iconic_taxon_name: 'Plantae', ancestor_ids: [1, 3001, 2001], ancestors: [], establishment_means: null, conservation_statuses: [], default_photo: null };
const SP_B = { id: 2002, rank: 'species', name: 'Salix albida', preferred_common_name: 'Pale Willow', iconic_taxon_name: 'Plantae', ancestor_ids: [1, 3001, 2002], ancestors: [], establishment_means: null, conservation_statuses: [], default_photo: null };
const SUB_A = { id: 2011, rank: 'subspecies', name: 'Salix alba vitellina', ancestor_ids: [1, 3001, 2001, 2011] };
const SUB_A2 = { id: 2012, rank: 'subspecies', name: 'Salix alba tristis', ancestor_ids: [1, 3001, 2001, 2012] };
const VAR_A = { id: 2021, rank: 'variety', name: 'Salix alba vitellina lutea', ancestor_ids: [1, 3001, 2001, 2011, 2021] };
const SUB_B = { id: 2013, rank: 'subspecies', name: 'Salix albida minor', ancestor_ids: [1, 3001, 2002, 2013] };
// Name suggests species A; ancestry says species B. IDs must win.
const SUB_MISNAMED = { id: 2014, rank: 'subspecies', name: 'Salix alba fakei', ancestor_ids: [1, 3001, 2002, 2014] };
const SUBGENUS = { id: 3002, rank: 'subgenus', name: 'Salix (Vetrix)', ancestor_ids: [1, 3001, 3002] };
const COMPLEX = { id: 3003, rank: 'complex', name: 'Salix alba complex', ancestor_ids: [1, 3001, 3003] };
const HYBRID = { id: 3004, rank: 'hybrid', name: 'Salix × rubens', ancestor_ids: [1, 3001, 3004] };
const ORPHAN_SUB = { id: 2031, rank: 'subspecies', name: 'Salix incerta sedis', ancestor_ids: [1, 3001, 9999, 2031] }; // species ancestor 9999 unknown
const GENUS_CHILD_SUB = { id: 2032, rank: 'subspecies', name: 'Salix oddity', ancestor_ids: [1, 3001, 2032] }; // chain reaches genus, no species

const INFO = buildTaxonInfo([{ taxon: SP_A }, { taxon: SP_B }, { taxon: GENUS }, { taxon: SUB_A }, { taxon: SUB_A2 }, { taxon: VAR_A }, { taxon: SUB_B }]);
const poolWith = (rows, globalObservedIds = new Set(), taxonInfo = INFO) =>
  buildPool({ countyRows: [{ county: RAMSEY, rows }], globalObservedIds, taxonInfo });

test('correction 1: three species-level Research Grade observations qualify', () => {
  const pool = poolWith([{ taxon: SP_A, count: 3 }]);
  assert.deepEqual(pool.map(s => s.id), [2001]);
  assert.equal(pool[0].areaCount, 3);
});

test('correction 2: two species-level observations do not qualify', () => {
  assert.deepEqual(poolWith([{ taxon: SP_A, count: 2 }]), []);
});

test('correction 3: one species-level plus two infraspecies observations qualify', () => {
  const pool = poolWith([{ taxon: SP_A, count: 1 }, { taxon: SUB_A, count: 2 }]);
  assert.deepEqual(pool.map(s => s.id), [2001]);
  assert.equal(pool[0].areaCount, 3);
  assert.deepEqual(pool[0].countyCounts, { 'Ramsey, MN': 3 });
});

test('correction 4: observations across multiple infraspecies of one species aggregate', () => {
  // No species-level row at all: two subspecies and a variety (whose
  // chain passes through one of the subspecies) reach the threshold.
  const pool = poolWith([{ taxon: SUB_A, count: 1 }, { taxon: SUB_A2, count: 1 }, { taxon: VAR_A, count: 1 }]);
  assert.deepEqual(pool.map(s => s.id), [2001]);
  assert.equal(pool[0].areaCount, 3);
  assert.equal(pool[0].taxon, SP_A, 'the pool entry carries the species taxon record');
});

test('correction 5: one observation is never counted more than once toward its parent', () => {
  // The variety's ancestry has three below-genus levels (subspecies and
  // species above it); its 3 observations count once toward the species,
  // not once per ancestor level.
  const pool = poolWith([{ taxon: VAR_A, count: 3 }]);
  assert.equal(pool.find(s => s.id === 2001)?.areaCount, 3);
  assert.equal(resolveSpeciesParentId(VAR_A, INFO), 2001);
});

test('correction 6: genus-level observations do not contribute to a species', () => {
  const pool = poolWith([{ taxon: SP_A, count: 2 }, { taxon: GENUS, count: 50 }]);
  assert.deepEqual(pool, [], 'the genus row neither enters the pool nor lifts the species over the threshold');
  assert.equal(resolveSpeciesParentId(GENUS, INFO), null);
});

test('correction 7: subgenus-level observations do not contribute', () => {
  assert.deepEqual(poolWith([{ taxon: SUBGENUS, count: 10 }]), []);
  assert.equal(resolveSpeciesParentId(SUBGENUS, INFO), null);
});

test('correction 8: unresolved complexes do not become species entries', () => {
  assert.deepEqual(poolWith([{ taxon: COMPLEX, count: 10 }]), []);
  assert.equal(resolveSpeciesParentId(COMPLEX, INFO), null);
});

test('correction 9: unresolved hybrids do not become species entries', () => {
  assert.deepEqual(poolWith([{ taxon: HYBRID, count: 10 }]), []);
  assert.equal(resolveSpeciesParentId(HYBRID, INFO), null);
});

test('correction 10: a species observed only through an infraspecies identification is excluded globally', () => {
  const globalIds = resolveObservedSpeciesIds([{ taxon: SUB_A, count: 1 }], INFO);
  assert.deepEqual([...globalIds], [2001]);
  const pool = poolWith([{ taxon: SP_A, count: 40 }], globalIds);
  assert.deepEqual(pool, []);
});

test('correction 11: the same species is excluded when observed directly at species rank', () => {
  const globalIds = resolveObservedSpeciesIds([{ taxon: SP_A, count: 1 }], INFO);
  assert.deepEqual([...globalIds], [2001]);
  assert.deepEqual(poolWith([{ taxon: SP_A, count: 40 }], globalIds), []);
});

test('correction 12: unrelated species with similar names are not aggregated together', () => {
  const pool = poolWith([{ taxon: SP_A, count: 2 }, { taxon: SP_B, count: 2 }, { taxon: SUB_B, count: 1 }]);
  assert.deepEqual(pool.map(s => s.id), [2002], 'only species B reaches 3, through its own subspecies');
});

test('correction 13: resolution follows taxon IDs and ancestry, never names', () => {
  assert.equal(resolveSpeciesParentId(SUB_MISNAMED, INFO), 2002);
  const pool = poolWith([{ taxon: SP_A, count: 2 }, { taxon: SP_B, count: 2 }, { taxon: SUB_MISNAMED, count: 1 }]);
  assert.deepEqual(pool.map(s => s.id), [2002], 'the misnamed subspecies counts toward its real parent, species B');
});

test('correction 14: missing or ambiguous parent relationships fail safely', () => {
  assert.equal(resolveSpeciesParentId(ORPHAN_SUB, INFO), null, 'species ancestor not in the taxon records');
  assert.equal(resolveSpeciesParentId(GENUS_CHILD_SUB, INFO), null, 'ancestry reaches genus rank with no species');
  assert.equal(resolveSpeciesParentId({ id: 2040, rank: 'subspecies', name: 'Salix noancestry' }, INFO), null, 'no ancestor data at all');
  assert.deepEqual(poolWith([{ taxon: ORPHAN_SUB, count: 99 }]), [], 'an unresolvable taxon contributes nothing, however many observations');
  assert.ok(INFRASPECIES_RANKS.has('subspecies') && INFRASPECIES_RANKS.has('variety') && INFRASPECIES_RANKS.has('form'));
});

// --- Dataset regression: the 99 discrepant taxa ---------------------------
// Rows are modelled exactly as the corrected pipeline consumes them: the
// recount's no-rank species_counts counts (species rows already aggregate
// infraspecies observations) for the regional side, and the recount's
// global row set for the exclusion side.
test('dataset regression: the 21 genuine species enter, the 71 non-species and 7 escaped exclusions stay out', async () => {
  const fixture = JSON.parse(await readFile(new URL('./fixtures/discrepancy-taxa.json', import.meta.url), 'utf8'));
  const entries = fixture.entries;
  assert.equal(entries.length, 99);
  const taxonOf = e => ({ id: e.id, rank: e.recountAreaRank, name: e.name, preferred_common_name: e.common, iconic_taxon_name: 'Insecta', ancestors: [], establishment_means: null, conservation_statuses: [], default_photo: null });
  const countyRows = [{ county: RAMSEY, rows: entries.map(e => ({ taxon: taxonOf(e), count: e.recountAreaCount })) }];
  const globalRows = entries.filter(e => e.inRecountGlobal).map(e => ({ taxon: taxonOf(e), count: 1 }));
  const globalIds = resolveObservedSpeciesIds(globalRows, buildTaxonInfo(countyRows, globalRows));
  const pool = buildPool({ countyRows, globalObservedIds: globalIds });
  const poolIds = new Set(pool.map(s => s.id));
  const byCategory = cat => entries.filter(e => e.category === cat);
  assert.equal(byCategory('absent_infraspecies_only').length, 8);
  assert.equal(byCategory('deflated_below_threshold').length, 13);
  assert.equal(byCategory('non_species').length, 71);
  assert.equal(byCategory('escaped_exclusion').length, 7);
  for (const e of [...byCategory('absent_infraspecies_only'), ...byCategory('deflated_below_threshold')]) {
    assert.ok(poolIds.has(e.id), `${e.name} (${e.id}) must be in the corrected pool`);
    assert.equal(pool.find(s => s.id === e.id).areaCount, e.recountAreaCount);
  }
  for (const e of byCategory('non_species')) {
    assert.ok(!poolIds.has(e.id), `${e.name} (${e.id}, ${e.recountAreaRank}) must not enter the pool`);
  }
  for (const e of byCategory('escaped_exclusion')) {
    assert.ok(globalIds.has(e.id), `${e.name} (${e.id}) must be in the resolved global exclusion set`);
    assert.ok(!poolIds.has(e.id), `${e.name} (${e.id}) must be excluded from the pool`);
  }
  assert.ok(pool.every(s => entries.find(e => e.id === s.id)?.recountAreaRank === 'species'), 'no non-species taxon entered the pool');
});

// --- Refresh-level integration --------------------------------------------
// A stubbed sync in which the global set contains ONLY a subspecies row
// for a well-observed species, and a county response contains a species
// row plus its subspecies row. The species must be excluded (correction
// 10 end to end), the aggregated species must qualify (correction 3 end
// to end), and no species_counts request may carry a rank parameter.
test('refresh integration: infraspecies exclusion and aggregation through the full pipeline', async () => {
  installFakeLocalStorage();
  installFakeIndexedDB();
  const data = await loadDataModule('export { allPages };');
  const config = smallConfig(await loadConfig());
  const spKeep = { id: 2001, rank: 'species', name: 'Salix alba', preferred_common_name: 'White Willow', iconic_taxon_name: 'Plantae', ancestor_ids: [1, 3001, 2001], ancestors: [], establishment_means: null, conservation_statuses: [], default_photo: null };
  const subKeep = { id: 2011, rank: 'subspecies', name: 'Salix alba vitellina', ancestor_ids: [1, 3001, 2001, 2011] };
  const spSeen = { id: 2002, rank: 'species', name: 'Salix albida', preferred_common_name: 'Pale Willow', iconic_taxon_name: 'Plantae', ancestor_ids: [1, 3001, 2002], ancestors: [], establishment_means: null, conservation_statuses: [], default_photo: null };
  const subSeen = { id: 2013, rank: 'subspecies', name: 'Salix albida minor', ancestor_ids: [1, 3001, 2002, 2013] };
  const page = rows => ({ total_results: rows.length, results: rows });
  const row = (taxon, count) => ({ taxon, count });
  const calls = installFetchStub(url => {
    const path = url.pathname.replace('/v1/', '');
    const q = url.searchParams;
    if (path === 'observations/species_counts') {
      if (q.get('user_id') && !q.get('place_id')) return jsonResponse(page([row(subSeen, 1)])); // global: subspecies only
      if (q.get('user_id') && q.get('place_id')) return jsonResponse(page([]));
      if (q.get('month')) return jsonResponse(page([]));
      if (q.get('place_id') === '13467') return jsonResponse(page([row(spKeep, 1), row(subKeep, 2), row(spSeen, 40)]));
      return jsonResponse(page([]));
    }
    if (path === 'observations') return jsonResponse(page([]));
    if (path === 'taxa') {
      const byId = { 2001: spKeep, 2002: spSeen };
      return jsonResponse({ results: q.get('taxon_id').split(',').map(id => byId[id]).filter(Boolean) });
    }
    throw new Error(`unexpected request: ${url}`);
  });
  const result = await data.refreshData({ config });
  assert.deepEqual(result.pool.map(s => s.id), [2001], 'aggregated species qualifies; infraspecies-observed species excluded');
  assert.equal(result.pool[0].areaCount, 3);
  assert.equal(result.diagnostics.globalObservedSpecies, 1, 'the subspecies-only global row resolves to its parent species');
  const countCalls = calls.filter(u => u.pathname.endsWith('observations/species_counts'));
  assert.ok(countCalls.length > 0);
  assert.ok(countCalls.every(u => !u.searchParams.has('rank')), 'no species_counts request carries a rank parameter');
});
