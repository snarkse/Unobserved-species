/* 2B.2 approved adaptive Home map card: area-centered square viewport,
 * adjacent county context, botanical fills, visible state outlines,
 * gradual edge fade, and a double-ring anchor. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildGeoMapModel, geoMapSvg, geoMapPlaceholderHtml, pointInPolygon, GEO_MAP_STYLE } from '../src/geo-map.js';

const geometry = JSON.parse(await readFile(new URL('../data/county-geometry.json', import.meta.url), 'utf8'));
const colors = JSON.parse(await readFile(new URL('../data/county_colors.json', import.meta.url), 'utf8'));
const config = JSON.parse(await readFile(new URL('../data/config.json', import.meta.url), 'utf8'));
const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const anchorKey = `${config.centre.county}, ${config.centre.state}`;
const model = buildGeoMapModel({ geometry, colors, anchorKey });

test('geo-map: model builds an area-centered square from the real geometry and config', () => {
  assert.equal(model.ok, true);
  assert.equal(model.includedCount, 35);
  assert.ok(model.neighborCount > 0, 'adjacent counties provide context around the selected area');
  assert.equal(model.counties.filter(c => c.included).length, 35);
  assert.ok(model.counties.length > model.includedCount, 'surrounding counties remain visible in the viewport');
  assert.equal(model.width, model.height, 'the map viewport is square');
  assert.deepEqual(model.states.map(s => s.key).sort(), ['MN', 'WI']);
  for (const s of model.states) assert.ok(s.paths.length >= 1, `${s.key} outline paths`);
});

test('geo-map: selected, surrounding, and anchor counties use the approved palette', () => {
  const included = model.counties.filter(c => c.included);
  assert.equal(included.length, 35);
  assert.equal(model.areaFill, '#DCEBDC');
  assert.equal(model.anchorFill, '#B8D1BA');
  assert.equal(GEO_MAP_STYLE.neighbor, '#F5F3EC');
  assert.equal(GEO_MAP_STYLE.frameOpacity, 0.70);
  assert.equal(GEO_MAP_STYLE.fadeStart, 0.85);
  assert.ok(included.some(c => c.anchor && c.fill === model.anchorFill));
  assert.ok(included.filter(c => !c.anchor).every(c => c.fill === model.areaFill));
  assert.ok(model.counties.filter(c => !c.included).every(c => c.fill === GEO_MAP_STYLE.neighbor));
  for (const c of included) assert.ok(c.paths.length >= 1, `${c.key} has geometry paths`);
  const svg = geoMapSvg(model);
  assert.ok(svg.includes('geo-frame-fade-'), 'the map fades consistently toward its frame');
  assert.ok(svg.includes('<g class="geo-included">') && css.includes(`.geo-included path{fill:${model.areaFill};`), 'selected counties use the botanical green fill');
  assert.ok(svg.includes('<g class="geo-anchor">') && css.includes(`.geo-anchor path{fill:${model.anchorFill};`), 'the anchor has a distinct lighter emphasis');
  assert.ok(svg.includes('<g class="geo-neighbors">') && css.includes(`.geo-neighbors path{fill:${GEO_MAP_STYLE.neighbor};`), 'surrounding counties remain visible');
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

test('geo-map: anchor is the config center and uses a double-ring marker', () => {
  assert.equal(model.anchor.key, anchorKey);
  assert.equal(model.anchor.key, 'Ramsey, MN');
  const outerRing = model.anchor.geometry.type === 'Polygon' ? model.anchor.geometry.coordinates[0] : model.anchor.geometry.coordinates[0][0];
  assert.ok(pointInPolygon(model.anchor.centroidLonLat, outerRing), 'anchor centroid must be inside its county');
  const svg = geoMapSvg(model);
  assert.ok(svg.includes('class="geo-anchor"'), 'anchor group rendered');
  assert.ok(svg.includes('class="geo-anchor-halo"'), 'outer ring rendered');
  assert.ok(svg.includes('class="geo-anchor-dot"'), 'inner marker rendered');
  assert.ok(!svg.includes('geo-star'), 'the previous star marker is removed');
});

test('geo-map: the SVG is static - no links, handlers, or interactive elements', () => {
  const svg = geoMapSvg(model);
  assert.ok(!/<a[\s>]/.test(svg), 'no anchors');
  assert.ok(!/on(click|mouse|pointer|key)/i.test(svg), 'no event handlers');
  assert.ok(!/<(button|input|select)/.test(svg), 'no controls');
  assert.ok(svg.includes('class="geo-neighbors"') && svg.includes('class="geo-states"'), 'neighbour and state layers present');
});

test('geo-map: card labels use light/dark theme-aware text colors', () => {
  assert.match(css, /\.geo-map-card\{[^}]*color:#3d3627;--geo-muted-text:#52645B/);
  assert.match(css, /html\[data-theme="dark"\] \.geo-map-card\{[^}]*color:#e6ddc4;--geo-muted-text:#c7c3b4/);
  assert.match(css, /\.geo-meta\{[^}]*color:inherit/);
  assert.match(css, /\.geo-anchor-label small\{[^}]*color:var\(--geo-muted-text\)/);
});

test('geo-map: invalid geometry or anchor yields the placeholder path', () => {
  assert.equal(buildGeoMapModel({ geometry: null, colors, anchorKey }).ok, false);
  assert.equal(buildGeoMapModel({ geometry: { counties: [] }, colors, anchorKey }).ok, false);
  assert.equal(buildGeoMapModel({ geometry, colors, anchorKey: 'Nowhere, MN' }).ok, false);
  assert.equal(buildGeoMapModel({ geometry, colors: {}, anchorKey }).ok, true, 'map colors come from the approved shared palette');
  const html = geoMapPlaceholderHtml({ title: 'Home Base - 35 Counties', subtitle: 'Twin Cities Search Area' });
  assert.ok(html.includes('Map not currently available'), 'placeholder states the status plainly');
  assert.ok(html.includes('automatically'), 'placeholder promises automatic appearance when geometry is available');
});

test('geo-map: selected perimeter adapts to the active county set', () => {
  const selected = geometry.counties.filter(c => c.included);
  const single = buildGeoMapModel({ geometry, colors, anchorKey, includedCountyKeys: [anchorKey] });
  const subset = buildGeoMapModel({ geometry, colors, anchorKey, includedCountyKeys: selected.slice(0, 10).map(c => c.key).concat(anchorKey) });
  assert.equal(single.ok, true);
  assert.equal(single.includedCount, 1);
  assert.ok(single.areaOutlinePaths.length > 0);
  assert.equal(subset.ok, true);
  assert.ok(subset.includedCount < model.includedCount);
  assert.notDeepEqual(subset.areaOutlinePaths, model.areaOutlinePaths);
  assert.ok(geoMapSvg(subset).includes('class="geo-area-outline"'));
});

test('geo-map: approved emphasis has distinct colors and respects reduced motion', () => {
  const svg = geoMapSvg(model);
  assert.equal((svg.match(/class="geo-anchor-pulse"/g) || []).length, 2);
  assert.notEqual(GEO_MAP_STYLE.stateLine, GEO_MAP_STYLE.areaOutline);
  assert.match(css, /\.geo-states path\{[^}]*stroke-width:2\.25px/);
  assert.match(css, /\.geo-anchor-pulse\{[^}]*stroke-width:1\.8px/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{\.geo-anchor-pulse\{animation:none/);
});
