/* Prepare the display geometry asset for the Twin Cities dashboard.
 *
 * Offline, reproducible preparation step (Milestone 1 of the Refined
 * Balanced Dashboard). It reads the master county GeoJSON (US Census
 * cartographic boundaries via the Plotly counties GeoJSON), extracts
 * only Minnesota and Wisconsin, rounds every coordinate to 5 decimal
 * places, marks the configured search counties, and derives each
 * state's outline by edge cancellation (see GEOMETRY.md).
 *
 * The master file is only ever read, never written. The output
 * contains no timestamp or other wall-clock / environment data, so
 * the same input always produces a byte-identical asset.
 *
 * Usage:
 *   node scripts/prepare-geometry.mjs [masterPath] [outputPath]
 *
 * Defaults:
 *   masterPath  ~/workspace/twin-cities-unobserved-species/data/counties.json
 *   outputPath  ~/workspace/unobserved-species-dashboard/data/county-geometry.json
 *
 * The app config and county colours are always read from the data/
 * folder of the working copy that contains this script.
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROUNDING = 5;
const FACTOR = 10 ** ROUNDING;

const STATE_BY_FIPS = { '27': 'MN', '55': 'WI' };
const STATE_NAMES = { MN: 'Minnesota', WI: 'Wisconsin' };
const EXPECTED_STATE_COUNTS = { MN: 87, WI: 72 };
const EXPECTED_COUNTY_COUNT = 159;
const EXPECTED_INCLUDED_COUNT = 35;

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(scriptDir, '..', 'data');

const masterPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(homedir(), 'workspace', 'twin-cities-unobserved-species', 'data', 'counties.json');
const outputPath = process.argv[3]
  ? path.resolve(process.argv[3])
  : path.join(homedir(), 'workspace', 'unobserved-species-dashboard', 'data', 'county-geometry.json');

function fail(message) {
  throw new Error(`prepare-geometry: ${message}`);
}

function compareStrings(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function roundNumber(value) {
  const rounded = Math.round(value * FACTOR) / FACTOR;
  // Normalise -0 to 0 so the output is stable and clean.
  return rounded === 0 ? 0 : rounded;
}

/* Recursively round a GeoJSON coordinate structure. A coordinate is an
 * array whose first element is a number; anything else is a nested
 * array of coordinates / rings / polygons. */
function roundCoordinates(coords) {
  if (!Array.isArray(coords)) fail(`expected a coordinate array, got ${typeof coords}`);
  if (coords.length > 0 && typeof coords[0] === 'number') {
    return coords.map((value) => {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        fail(`non-finite coordinate value: ${value}`);
      }
      return roundNumber(value);
    });
  }
  return coords.map(roundCoordinates);
}

/* Every polygon ring of a (rounded) Polygon / MultiPolygon geometry,
 * as a flat list of rings. */
function ringsOf(geometry) {
  if (geometry.type === 'Polygon') return geometry.coordinates;
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.flat();
  fail(`unsupported geometry type: ${geometry.type}`);
}

function pointKey(point) {
  return `${point[0].toFixed(ROUNDING)},${point[1].toFixed(ROUNDING)}`;
}

function edgeKey(aKey, bKey) {
  return aKey < bKey ? `${aKey}|${bKey}` : `${bKey}|${aKey}`;
}

/* Derive a state's outline by edge cancellation.
 *
 * Collect every ring edge of every county in the state, with
 * quantised (rounded) endpoints and unordered orientation. An edge
 * shared by two counties of the same state is seen exactly twice and
 * cancels; an edge seen exactly once lies on the state boundary (the
 * outer border, the border with the other state, or the shore of an
 * interior hole such as a lake). Chain the surviving edges into
 * polylines deterministically: edges and neighbours are always taken
 * in lexicographic point-key order. */
function stateOutline(counties) {
  const edgeCounts = new Map(); // edgeKey -> occurrences
  const pointByKey = new Map(); // pointKey -> [lon, lat]

  for (const county of counties) {
    for (const ring of ringsOf(county.geometry)) {
      const pts = ring.slice();
      // GeoJSON rings are closed; close an unclosed ring defensively
      // so its final edge is not lost.
      if (pts.length > 1 && pointKey(pts[0]) !== pointKey(pts[pts.length - 1])) {
        pts.push(pts[0]);
      }
      for (let i = 0; i + 1 < pts.length; i += 1) {
        const aKey = pointKey(pts[i]);
        const bKey = pointKey(pts[i + 1]);
        if (aKey === bKey) continue; // degenerate edge created by rounding
        pointByKey.set(aKey, pts[i]);
        pointByKey.set(bKey, pts[i + 1]);
        const key = edgeKey(aKey, bKey);
        edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
      }
    }
  }

  const remaining = new Set();
  for (const [key, count] of edgeCounts) {
    if (count === 1) remaining.add(key);
  }

  function neighboursOf(pKey) {
    const result = [];
    for (const key of remaining) {
      const [a, b] = key.split('|');
      if (a === pKey) result.push(b);
      else if (b === pKey) result.push(a);
    }
    return result.sort(compareStrings);
  }

  const polylines = [];
  while (remaining.size > 0) {
    const firstEdge = [...remaining].sort(compareStrings)[0];
    remaining.delete(firstEdge);
    const [startKey, secondKey] = firstEdge.split('|');
    const lineKeys = [startKey, secondKey];

    // Extend at the end, then (if the line did not close) at the start.
    for (const atEnd of [true, false]) {
      for (;;) {
        const endKey = atEnd ? lineKeys[lineKeys.length - 1] : lineKeys[0];
        const otherKey = atEnd ? lineKeys[0] : lineKeys[lineKeys.length - 1];
        if (lineKeys.length > 2 && endKey === otherKey) break; // closed
        const candidates = neighboursOf(endKey);
        if (candidates.length === 0) break;
        const nextKey = candidates[0];
        remaining.delete(edgeKey(endKey, nextKey));
        if (atEnd) lineKeys.push(nextKey);
        else lineKeys.unshift(nextKey);
        if (nextKey === otherKey) break; // just closed the loop
      }
      if (lineKeys[0] === lineKeys[lineKeys.length - 1]) break;
    }

    polylines.push(lineKeys.map((key) => pointByKey.get(key)));
  }
  return polylines;
}

async function main() {
  const [masterBytes, configText, colorsText] = await Promise.all([
    readFile(masterPath),
    readFile(path.join(dataDir, 'config.json'), 'utf8'),
    readFile(path.join(dataDir, 'county_colors.json'), 'utf8')
  ]);
  const sourceMd5 = createHash('md5').update(masterBytes).digest('hex');
  const master = JSON.parse(masterBytes.toString('utf8'));
  const config = JSON.parse(configText);
  const colors = JSON.parse(colorsText);

  if (master.type !== 'FeatureCollection' || !Array.isArray(master.features)) {
    fail('master file is not a GeoJSON FeatureCollection');
  }

  const configuredKeys = config.area.counties.map((entry) => `${entry.county}, ${entry.state}`);
  const configuredSet = new Set(configuredKeys);
  if (configuredSet.size !== configuredKeys.length) fail('config area.counties contains duplicate keys');

  const counties = [];
  for (const feature of master.features) {
    const state = STATE_BY_FIPS[feature.properties?.STATE];
    if (!state) continue; // only MN (27) and WI (55)
    const name = feature.properties.NAME;
    if (!name) fail(`feature without a NAME in state ${state}`);
    const key = `${name}, ${state}`;
    counties.push({
      name,
      state,
      key,
      included: configuredSet.has(key),
      geometry: {
        type: feature.geometry.type,
        coordinates: roundCoordinates(feature.geometry.coordinates)
      }
    });
  }

  counties.sort((a, b) => compareStrings(a.state, b.state) || compareStrings(a.name, b.name));

  if (counties.length !== EXPECTED_COUNTY_COUNT) {
    fail(`expected ${EXPECTED_COUNTY_COUNT} MN+WI counties, found ${counties.length}`);
  }
  for (const state of Object.keys(EXPECTED_STATE_COUNTS)) {
    const count = counties.filter((c) => c.state === state).length;
    if (count !== EXPECTED_STATE_COUNTS[state]) {
      fail(`expected ${EXPECTED_STATE_COUNTS[state]} ${state} counties, found ${count}`);
    }
  }

  const foundKeys = new Set(counties.map((c) => c.key));
  for (const key of configuredSet) {
    if (!foundKeys.has(key)) fail(`configured county not found in master geometry: ${key}`);
  }
  const included = counties.filter((c) => c.included);
  if (included.length !== EXPECTED_INCLUDED_COUNT) {
    fail(`expected exactly ${EXPECTED_INCLUDED_COUNT} included counties, found ${included.length}`);
  }
  for (const county of included) {
    if (!Object.prototype.hasOwnProperty.call(colors, county.key)) {
      fail(`included county has no entry in county_colors.json: ${county.key}`);
    }
  }

  const anchorKey = `${config.centre.county}, ${config.centre.state}`;
  const anchor = counties.find((c) => c.key === anchorKey);
  if (!anchor) fail(`anchor county from config centre not found: ${anchorKey}`);
  if (!anchor.included) fail(`anchor county from config centre is not included: ${anchorKey}`);

  const states = {};
  for (const state of ['MN', 'WI']) {
    states[state] = {
      name: STATE_NAMES[state],
      outline: stateOutline(counties.filter((c) => c.state === state))
    };
    if (states[state].outline.length === 0) fail(`derived outline for ${state} is empty`);
  }

  const asset = {
    provenance: {
      source: 'twin-cities-unobserved-species/data/counties.json (US Census cartographic boundaries via Plotly counties GeoJSON)',
      sourceMd5,
      preparedBy: 'scripts/prepare-geometry.mjs',
      coordinateRounding: ROUNDING,
      countyCount: counties.length,
      includedCount: included.length,
      anchorKey
    },
    states,
    counties
  };

  await writeFile(outputPath, `${JSON.stringify(asset, null, 2)}\n`, 'utf8');
  const { size } = await stat(outputPath);

  console.log(`prepare-geometry: master ${masterPath}`);
  console.log(`prepare-geometry: source MD5 ${sourceMd5}`);
  console.log(`prepare-geometry: counties ${counties.length} (MN ${EXPECTED_STATE_COUNTS.MN}, WI ${EXPECTED_STATE_COUNTS.WI}), included ${included.length}, anchor ${anchorKey}`);
  console.log(`prepare-geometry: outline polylines MN ${states.MN.outline.length}, WI ${states.WI.outline.length}`);
  console.log(`prepare-geometry: wrote ${outputPath} (${size} bytes)`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
