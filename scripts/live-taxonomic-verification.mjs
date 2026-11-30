#!/usr/bin/env node
/* Live verification of the taxonomic eligibility correction (2026-11-30).
 *
 * Runs the REAL refreshData pipeline from src/data.js against the public
 * iNaturalist API (read-only, the pipeline's own 1,100 ms request
 * spacing applies), with in-memory storage stand-ins from
 * tests/helpers.mjs and a counting fetch wrapper. It writes a JSON
 * report with the corrected pool size, the pipeline diagnostics, the
 * per-phase API request volume, and a per-taxon reconciliation of the
 * 99 discrepant taxa from the pool-diff investigation fixture.
 *
 * This is a verification harness, not part of the app. It performs a
 * full sync's worth of API requests (~1,000); run it deliberately.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { installFakeIndexedDB, installFakeLocalStorage } from '../tests/helpers.mjs';
import * as data from '../src/data.js';

installFakeLocalStorage();
installFakeIndexedDB();
// Harness-only memory accommodation: the storage stand-ins structured-
// clone on every read and write, and a full sync checkpoints after every
// county and metadata batch, so the in-RAM clone multiplier exhausts the
// default heap long before the (disk-backed, in a real browser) data
// itself would. Identity cloning keeps the stand-ins' semantics that
// this run depends on (async completion, key isolation) without the
// multiplier. The app code under verification is untouched.
globalThis.structuredClone = v => v;

const config = JSON.parse(await readFile(new URL('../data/config.json', import.meta.url), 'utf8'));
const fixture = JSON.parse(await readFile(new URL('../tests/fixtures/discrepancy-taxa.json', import.meta.url), 'utf8'));

const counts = {};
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
    kind = u.searchParams.has('taxon_id') ? 'observations:first-find' : 'observations:scan-or-finds';
  }
  counts[kind] = (counts[kind] || 0) + 1;
  return realFetch(url, options);
};

console.log('Starting live corrected sync (this takes a while)...');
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
  inCorrectedPool: poolIds.has(e.id),
  liveAreaCount: result.pool.find(s => s.id === e.id)?.areaCount ?? null
}));
const byCategory = {};
for (const r of reconciliation) {
  byCategory[r.category] = byCategory[r.category] || { in: 0, out: 0, exceptions: [] };
  if (r.inCorrectedPool) byCategory[r.category].in++;
  else byCategory[r.category].out++;
  const expectedIn = r.category === 'absent_infraspecies_only' || r.category === 'deflated_below_threshold';
  if (r.inCorrectedPool !== expectedIn) byCategory[r.category].exceptions.push(r);
}
const report = {
  verifiedAt: new Date().toISOString(),
  durationMs: Date.now() - started,
  correctedPoolSize: result.pool.length,
  diagnostics: result.diagnostics,
  persisted: result.persisted,
  nonSpeciesPoolEntries: nonSpecies.map(s => ({ id: s.id, name: s.scientificName, rank: s.taxon?.rank })),
  requestCounts: counts,
  totalRequests: Object.values(counts).reduce((a, b) => a + b, 0),
  reconciliationByCategory: byCategory,
  reconciliation
};
const outPath = new URL('../../twin-cities-unobserved-species/pool-diff/live-corrected-verification.json', import.meta.url);
await writeFile(outPath, JSON.stringify(report, null, 1));
console.log(`Corrected pool: ${result.pool.length}`);
console.log(`Non-species pool entries: ${nonSpecies.length}`);
console.log(`Total API requests: ${report.totalRequests}`, counts);
console.log('Reconciliation:', JSON.stringify(byCategory, null, 1));
console.log(`Report written to ${outPath.pathname}`);
