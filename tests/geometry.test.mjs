/* Geometry asset tests (Refined Balanced Dashboard, Milestone 1).
 *
 * data/county-geometry.json is a prepared derivative of the master
 * county GeoJSON (see GEOMETRY.md and scripts/prepare-geometry.mjs).
 * These tests pin its shape against the app config and county colours
 * it was prepared from, and its provenance against the master file
 * itself, so a stale or hand-edited asset fails loudly.
 *
 * Portability (final refinement, 2026-11-30): the master file lives
 * OUTSIDE this package, so its location is resolved portably - the
 * TCUS_GEOMETRY_MASTER environment variable when set, otherwise the
 * sibling project checkout next to this working copy. When the
 * master is genuinely absent (for example a standalone extraction of
 * the shipped ZIP), the MD5 comparison test skips with an explicit
 * message instead of failing on a machine-specific path; the
 * provenance metadata assertions always run.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const asset = JSON.parse(readFileSync(new URL('../data/county-geometry.json', import.meta.url), 'utf8'));
const config = JSON.parse(readFileSync(new URL('../data/config.json', import.meta.url), 'utf8'));
const colors = JSON.parse(readFileSync(new URL('../data/county_colors.json', import.meta.url), 'utf8'));
const masterPath = process.env.TCUS_GEOMETRY_MASTER
  ? path.resolve(process.env.TCUS_GEOMETRY_MASTER)
  : fileURLToPath(new URL('../../twin-cities-unobserved-species/data/counties.json', import.meta.url));
const masterAvailable = existsSync(masterPath);

// Yield every [lon, lat] coordinate pair in a GeoJSON coordinate
// structure (Polygon or MultiPolygon nesting).
function* coordinatePairs(coords) {
  if (typeof coords[0] === 'number') {
    yield coords;
    return;
  }
  for (const child of coords) yield* coordinatePairs(child);
}

test('geometry: the asset holds exactly the 159 Minnesota and Wisconsin counties', () => {
  assert.equal(asset.counties.length, 159);
  assert.equal(asset.counties.filter((c) => c.state === 'MN').length, 87);
  assert.equal(asset.counties.filter((c) => c.state === 'WI').length, 72);
  assert.equal(asset.provenance.countyCount, 159);
  // Counties are sorted by state, then name.
  const keys = asset.counties.map((c) => `${c.state} ${c.name}`);
  assert.deepEqual(keys, [...keys].sort());
});

test('geometry: exactly the 35 configured counties are included, and every one has a colour', () => {
  const included = asset.counties.filter((c) => c.included);
  assert.equal(included.length, 35);
  assert.equal(asset.provenance.includedCount, 35);
  const configuredKeys = config.area.counties.map((entry) => `${entry.county}, ${entry.state}`);
  assert.deepEqual(
    included.map((c) => c.key).sort(),
    [...configuredKeys].sort()
  );
  for (const county of included) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(colors, county.key),
      `included county ${county.key} must have an entry in county_colors.json`
    );
  }
});

test('geometry: the anchor county from the config centre exists, is included, and has geometry', () => {
  const anchorKey = `${config.centre.county}, ${config.centre.state}`;
  assert.equal(asset.provenance.anchorKey, anchorKey);
  const anchor = asset.counties.find((c) => c.key === anchorKey);
  assert.ok(anchor, `anchor county ${anchorKey} must exist in the asset`);
  assert.equal(anchor.included, true);
  assert.ok(anchor.geometry, 'anchor county must have geometry');
  assert.ok([...coordinatePairs(anchor.geometry.coordinates)].length > 0, 'anchor geometry must be non-empty');
});

test('geometry: both state outlines are non-empty polylines inside the plausible coordinate range', () => {
  // Plausible range for MN + WI county land: longitude roughly
  // -97.3..-86.7, latitude from roughly 42.4 in the south to 49.4 in
  // the north (Minnesota's Canadian border, including the Northwest
  // Angle, reaches about 49.38, well above the state's bulk).
  for (const state of ['MN', 'WI']) {
    const { outline } = asset.states[state];
    assert.ok(Array.isArray(outline) && outline.length > 0, `${state} outline must be a non-empty array`);
    for (const line of outline) {
      assert.ok(Array.isArray(line) && line.length >= 2, `${state} outline polyline must have at least two points`);
      for (const [lon, lat] of line) {
        assert.ok(Number.isFinite(lon) && Number.isFinite(lat), `${state} outline point must be finite`);
        assert.ok(lon >= -97.3 && lon <= -86.7, `${state} outline longitude ${lon} out of range`);
        assert.ok(lat >= 42.4 && lat <= 49.4, `${state} outline latitude ${lat} out of range`);
      }
    }
  }
  // The asset as a whole stays inside the same plausible range.
  let minLon = Infinity; let maxLon = -Infinity; let minLat = Infinity; let maxLat = -Infinity;
  for (const county of asset.counties) {
    for (const [lon, lat] of coordinatePairs(county.geometry.coordinates)) {
      minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
      minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
    }
  }
  assert.ok(minLon >= -97.3 && maxLon <= -86.7, `asset longitude span ${minLon}..${maxLon}`);
  assert.ok(minLat >= 42.4 && maxLat <= 49.4, `asset latitude span ${minLat}..${maxLat}`);
});

test('geometry: every county geometry is a Polygon or MultiPolygon rounded to at most 5 decimals', () => {
  for (const county of asset.counties) {
    assert.ok(
      county.geometry.type === 'Polygon' || county.geometry.type === 'MultiPolygon',
      `${county.key} geometry type ${county.geometry.type}`
    );
    let seen = 0;
    for (const pair of coordinatePairs(county.geometry.coordinates)) {
      assert.equal(pair.length, 2, `${county.key} coordinate must be a [lon, lat] pair`);
      for (const value of pair) {
        assert.ok(Number.isFinite(value), `${county.key} coordinate ${value} must be finite`);
        assert.equal(
          Number(value.toFixed(5)), value,
          `${county.key} coordinate ${value} must be rounded to at most 5 decimal places`
        );
      }
      seen += 1;
    }
    assert.ok(seen > 0, `${county.key} geometry must be non-empty`);
  }
});

test('geometry: provenance records the master source and preparation process', () => {
  assert.equal(
    asset.provenance.source,
    'twin-cities-unobserved-species/data/counties.json (US Census cartographic boundaries via Plotly counties GeoJSON)'
  );
  assert.equal(asset.provenance.preparedBy, 'scripts/prepare-geometry.mjs');
  assert.equal(asset.provenance.coordinateRounding, 5);
  assert.match(asset.provenance.sourceMd5, /^[0-9a-f]{32}$/, 'provenance carries the master MD5 recorded at preparation time');
});

test(
  'geometry: the recorded provenance MD5 matches the master file itself',
  {
    skip: masterAvailable
      ? false
      : `master county geometry not found at ${masterPath} - set TCUS_GEOMETRY_MASTER to its path to run the MD5 provenance check`,
  },
  () => {
    const masterMd5 = createHash('md5').update(readFileSync(masterPath)).digest('hex');
    assert.equal(asset.provenance.sourceMd5, masterMd5);
  }
);
