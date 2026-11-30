/* Refined Balanced Dashboard, milestone 4 - the static geographic
 * map card's data fidelity.
 *
 * The renderer (src/geo-map.js) is pure: these tests feed it the real
 * prepared geometry asset, the real county colour assignments, and
 * the real config, and pin: every search-area county is rendered in
 * ONE uniform fill derived from the anchor county's assigned colour
 * (final refinement, 2026-11-30 - the per-county fills were replaced
 * by the uniform treatment for mobile legibility; the colour DATA
 * itself is asserted intact and unmutated); the anchor is the config
 * centre county with its star inside the anchor polygon; neighbours
 * and both state outlines are present; the SVG is static (no links,
 * no handlers); and an unusable asset yields the not-ok model that
 * drives the D4 placeholder.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildGeoMapModel, geoMapSvg, geoMapPlaceholderHtml, pointInPolygon } from '../src/geo-map.js';

const geometry = JSON.parse(await readFile(new URL('../data/county-geometry.json', import.meta.url), 'utf8'));
const colors = JSON.parse(await readFile(new URL('../data/county_colors.json', import.meta.url), 'utf8'));
const config = JSON.parse(await readFile(new URL('../data/config.json', import.meta.url), 'utf8'));
const anchorKey = `${config.centre.county}, ${config.centre.state}`;
const model = buildGeoMapModel({ geometry, colors, anchorKey });

test('geo-map: model builds from the real asset, config and colours', () => {
  assert.equal(model.ok, true);
  assert.equal(model.includedCount, 35);
  assert.equal(model.neighborCount, 124);
  assert.equal(model.counties.length, 159);
  assert.deepEqual(model.states.map(s => s.key).sort(), ['MN', 'WI']);
  for (const s of model.states) assert.ok(s.paths.length >= 1, `${s.key} outline paths`);
});

test('geo-map: every search-area county renders in the one uniform fill derived from the anchor county colour', () => {
  const included = model.counties.filter(c => c.included);
  assert.equal(included.length, 35);
  const anchorHex = colors[anchorKey].hex;
  assert.equal(model.areaFill, anchorHex, 'the uniform fill is the anchor county colour taken from county_colors.json');
  const fills = new Set(included.map(c => c.fill));
  assert.deepEqual([...fills], [anchorHex], 'exactly one fill is used across the whole search area');
  for (const c of included) assert.ok(c.paths.length >= 1, `${c.key} has geometry paths`);
  const svg = geoMapSvg(model);
  assert.ok(svg.includes(`fill="${anchorHex}"`), 'SVG paints the search area with the anchor colour');
  for (const c of included) {
    if (c.key === anchorKey) continue;
    assert.ok(!svg.includes(`fill="${colors[c.key].hex}"`), `SVG must not paint ${c.key} with its individual colour ${colors[c.key].hex}`);
  }
});

test('geo-map: the uniform fill is presentation-only - the colour assignments stay intact and unmutated', () => {
  assert.equal(Object.keys(colors).length, 35, 'county_colors.json still holds all 35 assignments');
  assert.equal(
    new Set(Object.values(colors).map(c => c.hex)).size, 35,
    'the per-county assignments were not collapsed to one colour in the data'
  );
  const before = JSON.stringify(colors);
  buildGeoMapModel({ geometry, colors, anchorKey });
  assert.equal(JSON.stringify(colors), before, 'building the model does not mutate the colour assignments');
});

test('geo-map: anchor is the config centre county and its star lies inside the anchor polygon', () => {
  assert.equal(model.anchor.key, anchorKey);
  assert.equal(model.anchor.key, 'Ramsey, MN');
  const outerRing = model.anchor.geometry.type === 'Polygon' ? model.anchor.geometry.coordinates[0] : model.anchor.geometry.coordinates[0][0];
  assert.ok(pointInPolygon(model.anchor.centroidLonLat, outerRing), 'star centroid must be inside the anchor county');
  const svg = geoMapSvg(model);
  assert.ok(svg.includes('class="geo-anchor"'), 'anchor group rendered');
  assert.ok(svg.includes('class="geo-star"'), 'star rendered');
});

test('geo-map: the SVG is static - no links, handlers, or interactive elements', () => {
  const svg = geoMapSvg(model);
  assert.ok(!/<a[\s>]/.test(svg), 'no anchors');
  assert.ok(!/on(click|mouse|pointer|key)/i.test(svg), 'no event handlers');
  assert.ok(!/<(button|input|select)/.test(svg), 'no controls');
  assert.ok(svg.includes('class="geo-neighbors"') && svg.includes('class="geo-states"'), 'neighbour and state layers present');
});

test('geo-map: unusable assets yield the not-ok model (D4 placeholder path)', () => {
  assert.equal(buildGeoMapModel({ geometry: null, colors, anchorKey }).ok, false);
  assert.equal(buildGeoMapModel({ geometry: { counties: [] }, colors, anchorKey }).ok, false);
  assert.equal(buildGeoMapModel({ geometry, colors, anchorKey: 'Nowhere, MN' }).ok, false);
  assert.equal(buildGeoMapModel({ geometry, colors: {}, anchorKey }).ok, false);
  const html = geoMapPlaceholderHtml({ title: 'Home Base - 35 Counties', subtitle: 'Twin Cities Search Area' });
  assert.ok(html.includes('Map not currently available'), 'placeholder states the status plainly');
  assert.ok(html.includes('automatically'), 'placeholder promises automatic appearance when geometry is available');
});
