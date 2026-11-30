#!/usr/bin/env node
/* Live verification of the extension of the taxonomic eligibility
 * correction to personal observation history (2026-11-30).
 *
 * Runs the REAL refreshData pipeline from src/data.js against the public
 * iNaturalist API (read-only, the pipeline's own 1,100 ms request
 * spacing applies), with in-memory storage stand-ins from
 * tests/helpers.mjs and a counting fetch wrapper. It writes a JSON
 * report with the pool size and reconciliation (pool semantics are
 * unchanged by this extension; the run re-verifies them), the Recently
 * Observed entries the extended fetchRecentFinds produces, the 45-day
 * scan row count under the removed rank restriction, the per-phase API
 * request volume, and proof that no observations or species_counts
 * request carried a rank parameter.
 *
 * This is a verification harness, not part of the app. It performs a
 * full sync's worth of API requests; run it deliberately.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { installFakeIndexedDB, installFakeLocalStorage } from '../tests/helpers.mjs';
import * as data from '../src/data.js';

installFakeLocalStorage();
installFakeIndexedDB();
// Harness-only memory accommodation, as in the correction's live
// verification: identity cloning keeps the storage stand-ins' semantics
// this run depends on without the in-RAM clone multiplier. The app code
// under verification is untouched.
globalThis.structuredClone = v => v;

const config = JSON.parse(await readFile(new URL('../data/config.json', import.meta.url), 'utf8'));
const fixture = JSON.parse(await readFile(new URL('../tests/fixtures/discrepancy-taxa.json', import.meta.url), 'utf8'));

const counts = {};
const rankCarrying = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  const u = new URL(String(url));
  const path = u.pathname.replace('/v1/', '');
  let kind = path;
  if (path === 'observations/species_counts') {
    if (u.searchParams.has('user_id') && !u.searchParams.has('place_id')) kind = 'species_counts:global';
    else if (u.searchParams.has('user_id')) kind = 'species_counts:user-area';
    else if (u.searchParams.has('month')) kind = 'species_counts:month';
    else kind = 'species_counts:county';
  } else if (path === 'observations') {
    if (u.searchParams.has('taxon_id')) kind = 'observations:first-find';
    else if (u.searchParams.has('user_id')) kind = 'observations:recent-finds-window';
    else kind = 'observations:45-day-scan';
  }
  if (u.searchParams.has('rank')) rankCarrying.push(`${path}?${u.searchParams.toString()}`);
  counts[kind] = (counts[kind] || 0) + 1;
  return realFetch(url, options);
};

console.log('Starting live extended sync (this takes a while)...');
const started = Date.now();
const result = await data.refreshData({
  config,
  onProgress: ({ label, loaded, total }) => {
    if (loaded === total || loaded % 1000 === 0) console.log(`  ${label}: ${loaded}/${total}`);
  }
});
const poolIds = new Set(result.pool.map(s => s.id));
const nonSpecies = result.pool.filter(s => s.taxon?.rank !== 'species');
const reconciliation = fixture.entries.map(e => ({
  id: e.id, name: e.name, category: e.category,
  inPool: poolIds.has(e.id),
  liveAreaCount: result.pool.find(s => s.id === e.id)?.areaCount ?? null
}));
const byCategory = {};
for (const r of reconciliation) {
  byCategory[r.category] = byCategory[r.category] || { in: 0, out: 0, exceptions: [] };
  if (r.inPool) byCategory[r.category].in++;
  else byCategory[r.category].out++;
  const expectedIn = r.category === 'absent_infraspecies_only' || r.category === 'deflated_below_threshold';
  if (r.inPool !== expectedIn) byCategory[r.category].exceptions.push(r);
}
const escaped = fixture.entries.filter(e => e.category === 'escaped_exclusion');
const recentFinds = (result.recentFinds || []).map(f => ({
  taxonId: f.taxon?.id ?? null,
  taxonName: f.taxon?.name ?? null,
  taxonCommon: f.taxon?.preferred_common_name ?? null,
  identifiedAs: f.identifiedAs ?? null,
  firstObserved: f.firstObserved,
  county: f.county,
  observationId: f.observationId
}));
const report = {
  verifiedAt: new Date().toISOString(),
  durationMs: Date.now() - started,
  poolSize: result.pool.length,
  diagnostics: result.diagnostics,
  persisted: result.persisted,
  nonSpeciesPoolEntries: nonSpecies.map(s => ({ id: s.id, name: s.scientificName, rank: s.taxon?.rank })),
  recentFinds,
  escapedExclusionInPool: escaped.filter(e => poolIds.has(e.id)).map(e => e.id),
  escapedExclusionInRecentFinds: escaped.filter(e => recentFinds.some(f => f.taxonId === e.id)).map(e => e.id),
  rankCarryingRequests: rankCarrying,
  requestCounts: counts,
  totalRequests: Object.values(counts).reduce((a, b) => a + b, 0),
  reconciliationByCategory: byCategory,
  reconciliation
};
const outPath = new URL('../../twin-cities-unobserved-species/pool-diff/live-recent-finds-verification.json', import.meta.url);
await writeFile(outPath, JSON.stringify(report, null, 1));
console.log(`Pool: ${result.pool.length}`);
console.log(`Non-species pool entries: ${nonSpecies.length}`);
console.log(`Recent finds: ${recentFinds.length}`, JSON.stringify(recentFinds, null, 1));
console.log(`45-day scan rows: ${result.diagnostics.recent45DayObservationRows}`);
console.log(`Rank-carrying requests: ${rankCarrying.length}`);
console.log(`Total API requests: ${report.totalRequests}`, counts);
console.log('Reconciliation:', JSON.stringify(byCategory, null, 1));
console.log(`Report written to ${outPath.pathname}`);
