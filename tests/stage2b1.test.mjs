/* Stage 2B.1 - Presentation Refinement and Species Category Plumbing
 * (owner-authorized, 2026-11-30).
 *
 * Covers the milestone's own acceptance points (directive §7) that
 * the pre-existing suites do not already pin:
 *   - the four species-list tabs in approved order, equal width,
 *     Unobserved the default, and the one-time Speculative layout
 *     introduction (§6: introduced once for layouts that predate it;
 *     a saved choice about it is never overwritten);
 *   - the Speculative placeholder: an empty set, an explanatory
 *     empty state, and fixture-only row rendering (no species is
 *     qualified in this milestone);
 *   - cross-category Targets (src/targets.js): legacy Stage 2A
 *     values are interpreted as Unobserved-origin and are NEVER
 *     rewritten; Speculative-origin (gbif:) values are representable
 *     and resolvable; toggling changes only the Targets list;
 *   - the consolidated weather + season card: all pre-existing
 *     weather/season elements survive inside one card, the weather
 *     request contract is byte-identical (one request, the same
 *     field lists), and the locally bundled illustration set maps
 *     every supported condition group with a neutral fallback;
 *   - the Find a Species label, consistent in registry, markup, and
 *     user-facing app strings.
 * Tab-switching integrity (no overlapping or stale views) is pinned
 * by tests/navigation-activation.test.mjs through the Phase 2
 * activation mechanism, including the Speculative view.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { createFeatureRegistry } from '../src/features.js';
import { buildDefaultLayout, validateLayout } from '../src/layout.js';
import { passesSearch } from '../src/data.js';
import {
  inatSpeciesKey, parseTargetValue, parseTargets,
  targetEntryForKey, serializeTargets, toggleTarget, inatTargetIds,
  resolveTargetRows
} from '../src/targets.js';
import { speculativeSpecies, speculativeByKey, speculativeEmptyStateHtml, speculativeRowHtml, passesSpeculativeSearch } from '../src/speculative.js';
import { weatherIllustrationKind, weatherIllustration, WEATHER_ILLUSTRATION_DIR } from '../src/weather-illustration.js';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');

// --- The four tabs -----------------------------------------------------------

test('2B.1 tabs: registry, default layout, and markup agree on the four categories in approved order', () => {
  const registry = createFeatureRegistry();
  const tabs = registry.list().filter(f => f.surface === 'tab');
  assert.deepEqual(tabs.map(f => f.id), ['unobserved-species', 'speculative-species', 'recently-observed', 'saved-targets']);
  // The registry labels of the three tabs whose entry point lives
  // only in the row (Unobserved's registry label is 'Home' - its
  // entry point is shared with the header bar; the row's button
  // carries the category name, asserted from the markup below).
  assert.deepEqual(tabs.slice(1).map(f => f.entryPoint.label), ['Speculative', 'Recently Found', 'Targets']);
  // The default layout carries the same order.
  const layout = buildDefaultLayout(registry);
  assert.deepEqual(layout.features.filter(f => tabs.some(t => t.id === f.featureId)).map(f => f.featureId),
    ['unobserved-species', 'speculative-species', 'recently-observed', 'saved-targets']);
  // The markup's tab row matches, and Unobserved is the tab marked
  // active in the static markup (the default category).
  const navStart = html.indexOf('<nav id="species-tabs"');
  const nav = html.slice(navStart, html.indexOf('</nav>', navStart));
  assert.deepEqual([...nav.matchAll(/data-feature-entry="([^"]+)"/g)].map(m => m[1]),
    ['unobserved-species', 'speculative-species', 'recently-observed', 'saved-targets']);
  assert.deepEqual([...nav.matchAll(/<button[^>]*>([^<]+)/g)].map(m => m[1].trim()),
    ['Unobserved', 'Speculative', 'Recently Found', 'Targets']);
  assert.match(nav, /<nav id="species-tabs" class="tabs" role="tablist"/);
  assert.match(nav, /id="tab-unobserved" class="tab active" type="button" role="tab" aria-selected="true"/);
  assert.match(nav, /id="tab-speculative" class="tab" type="button" role="tab" aria-selected="false"/);
  assert.match(nav, /id="tab-recent" class="tab" type="button" role="tab" aria-selected="false"/);
  assert.match(nav, /id="tab-targets" class="tab" type="button" role="tab" aria-selected="false"/);
  for (const id of ['list-view', 'speculative-view', 'recent-view', 'targets-view']) {
    assert.match(html, new RegExp(`<section id="${id}"[^>]*role="tabpanel"`), `${id} exposes a tab panel`);
  }
  assert.match(appSource, /ArrowRight/);
  assert.match(appSource, /ArrowLeft/);
  assert.match(appSource, /event\.key === 'Home'/);
  assert.match(appSource, /event\.key === 'End'/);
  assert.match(appSource, /setAttribute\('aria-selected', String\(selected\)\)/);
});

test('2B.1 tabs: equal width and touch sizing come from the stylesheet', () => {
  // Each tab takes an equal share of the row at every width.
  assert.ok(css.includes('.tabs .tab{flex:1 1 0;min-width:0;text-align:center}'), 'tabs share the row equally');
  // Touch sizing is the established tab padding (11px vertical on a
  // 13px label - a ~40px tall target), and the tabs are native
  // <button> elements, so keyboard operation needs no extra code.
  assert.ok(css.includes('.tab{border:0;background:transparent;color:var(--tab-text);border-radius:999px;padding:11px 20px'), 'tabs keep their established touch padding');
  // Active styling is the shared .tab treatment (no per-tab rules).
  assert.ok(css.includes('.tab.active{background:var(--tab-active-bg);color:var(--tab-active-text)'), 'the active tab uses the shared treatment');
});

test('2B.1 layout introduction: a pre-2B.1 layout gains Speculative enabled, directly after Unobserved, exactly once', () => {
  const registry = createFeatureRegistry();
  // An ordinary Stage 2A saved layout: the six Stage 2A features, in
  // registry order, no Speculative entry.
  const stored = {
    features: ['unobserved-species', 'find-a-species', 'information', 'area-map', 'recently-observed', 'saved-targets']
      .map((featureId, order) => ({ featureId, enabled: true, order, settings: {} }))
  };
  const validated = validateLayout(stored, registry);
  const ids = validated.features.map(f => f.featureId);
  assert.equal(ids.indexOf('speculative-species'), ids.indexOf('unobserved-species') + 1,
    'introduced directly after Unobserved');
  assert.equal(validated.features.find(f => f.featureId === 'speculative-species').enabled, true);
  // Exactly once: validating the introduced layout again changes
  // nothing (the entry now exists, so the rule cannot fire again).
  assert.deepEqual(validateLayout(validated, registry), validated);
});

test('2B.1 layout introduction: a saved choice about Speculative is respected and never overwritten', () => {
  const registry = createFeatureRegistry();
  // The user has since disabled Speculative and moved it: both the
  // enabled flag and the position survive validation untouched.
  const stored = {
    features: [
      { featureId: 'unobserved-species', enabled: true, order: 0, settings: {} },
      { featureId: 'find-a-species', enabled: true, order: 1, settings: {} },
      { featureId: 'information', enabled: true, order: 2, settings: {} },
      { featureId: 'area-map', enabled: true, order: 3, settings: {} },
      { featureId: 'recently-observed', enabled: true, order: 4, settings: {} },
      { featureId: 'saved-targets', enabled: true, order: 5, settings: {} },
      { featureId: 'speculative-species', enabled: false, order: 6, settings: {} }
    ]
  };
  const validated = validateLayout(stored, registry);
  const spec = validated.features.find(f => f.featureId === 'speculative-species');
  assert.equal(spec.enabled, false, 'a disabled Speculative stays disabled');
  assert.equal(validated.features.at(-1).featureId, 'speculative-species', 'its saved position is kept');
});

// --- Speculative placeholder ---------------------------------------------------

test('2B.1 speculative: the set is empty in this milestone and the empty state explains the coming evidence', () => {
  assert.deepEqual(speculativeSpecies(), []);
  assert.equal(speculativeByKey().size, 0);
  const empty = speculativeEmptyStateHtml();
  assert.match(empty, /Speculative species are on the way/);
  assert.match(empty, /independent occurrence evidence/);
  assert.match(empty, /later stage of this project/);
  assert.match(empty, /no species is listed yet/);
});

test('2B.1 speculative: a fixture record renders with its Speculative identity (fixtures only - nothing is qualified)', () => {
  const fixture = { speciesKey: 'gbif:2491534', commonName: 'Fixture Moth', scientificName: 'Exemplaris ficta', inatRgCount: 2, evidenceClass: 'A', county: 'Ramsey County' };
  const row = speculativeRowHtml(fixture, { starred: true });
  assert.match(row, />Speculative</);
  assert.match(row, /2 iNat RG in the area/);
  assert.match(row, /Ramsey County/);
  assert.match(row, /Fixture Moth/);
  assert.match(row, /data-star-key="gbif:2491534"/);
  assert.match(row, /data-star-origin="speculative"/);
  assert.match(row, /class="star-button starred"/);
  // A record with no iNaturalist count yet renders no count pill.
  const bare = speculativeRowHtml({ ...fixture, inatRgCount: null, county: null }, { starred: false });
  assert.doesNotMatch(bare, /iNat RG in the area/);
});

test('2B.1 targets: search filters speculative rows by the same name fields as pool targets', () => {
  const poolMatch = { id: 41, commonName: 'Pool Finch', scientificName: 'Fringilla piscina', ancestorsSearch: [], areaCount: 4, topCounties: [], countyCounts: {}, monthCounts: {} };
  const poolMiss = { ...poolMatch, id: 42, commonName: 'Pool Heron', scientificName: 'Ardea piscina' };
  const specMatch = { speciesKey: 'inat:51', commonName: 'Speculative Finch', scientificName: 'Fringilla incerta' };
  const specMiss = { speciesKey: 'gbif:52', commonName: 'Speculative Heron', scientificName: 'Ardea incerta' };
  const entries = parseTargets([41, 42]);
  const resolved = resolveTargetRows(entries, {
    poolById: new Map([[41, poolMatch], [42, poolMiss]]),
    speculativeByKey: new Map([[specMatch.speciesKey, specMatch], [specMiss.speciesKey, specMiss]])
  }).rows.concat([
    { kind: 'speculative', entry: targetEntryForKey(specMatch.speciesKey, 'speculative'), species: specMatch },
    { kind: 'speculative', entry: targetEntryForKey(specMiss.speciesKey, 'speculative'), species: specMiss }
  ]);
  const visible = query => resolved.filter(row => row.kind === 'pool'
    ? passesSearch(row.species, query)
    : passesSpeculativeSearch(row.species, query));

  const matching = visible('finch');
  assert.deepEqual(matching.map(row => row.species.speciesKey || `inat:${row.species.id}`), ['inat:41', 'inat:51']);
  const nonmatching = visible('heron');
  assert.deepEqual(nonmatching.map(row => row.species.speciesKey || `inat:${row.species.id}`), ['inat:42', 'gbif:52']);
  assert.equal(visible('no such species').length, 0);
  assert.equal(visible('').length, 4, 'clearing the query restores every resolved target');
  assert.match(appSource, /passesSpeculativeSearch\(r\.species,query\)/);
  assert.match(appSource, /\$\('#target-search'\)\.addEventListener\('input',renderTargets\)/);

  const stored = serializeTargets(entries.concat(targetEntryForKey(specMatch.speciesKey, 'speculative')));
  const reloaded = parseTargets(JSON.parse(JSON.stringify(stored)));
  assert.equal(reloaded.find(e => e.key === specMatch.speciesKey)?.origin, 'speculative');
  assert.deepEqual(serializeTargets(reloaded), stored, 'origin metadata survives reload and filtering');
});

// --- Cross-category Targets ------------------------------------------------------

test('2B.1 targets: legacy Stage 2A values parse as Unobserved-origin and serialize back byte-identical', () => {
  const stored = [11, 22, 3501];
  const entries = parseTargets(stored);
  assert.deepEqual(entries.map(e => e.key), ['inat:11', 'inat:22', 'inat:3501']);
  assert.ok(entries.every(e => e.origin === 'unobserved'));
  // No silent rewriting: the stored form of every legacy entry is
  // the bare number Stage 2A wrote.
  assert.deepEqual(serializeTargets(entries), stored);
});

test('2B.1 targets: namespaced values parse to their origin; unknown values stay inert and preserved', () => {
  assert.deepEqual(parseTargetValue('inat:42'), { key: 'inat:42', origin: 'unobserved', inatId: 42, stored: 'inat:42' });
  assert.deepEqual(parseTargetValue('gbif:2491534'), { key: 'gbif:2491534', origin: 'speculative', inatId: null, stored: 'gbif:2491534' });
  assert.equal(parseTargetValue('nonsense'), null);
  assert.equal(parseTargetValue(-3), null);
  assert.equal(parseTargetValue(1.5), null);
  assert.equal(parseTargetValue(0), null);
  // Inert values are preserved verbatim in the entry list (never
  // discarded), and duplicates collapse to the first occurrence.
  const entries = parseTargets([11, 'nonsense', 11, 'gbif:9', 'inat:11']);
  assert.deepEqual(entries.map(e => e.key), ['inat:11', null, 'gbif:9']);
  assert.deepEqual(serializeTargets(entries), [11, 'nonsense', 'gbif:9']);
});

test('2B.1 targets: toggling adds and removes without touching other entries or their stored forms', () => {
  const entries = parseTargets([11, 'gbif:9']);
  const added = toggleTarget(entries, 'inat:22', 'unobserved');
  assert.equal(added.added, true);
  // The new Unobserved entry stores the bare number, exactly as
  // Stage 2A would have written it; the gbif entry is untouched.
  assert.deepEqual(serializeTargets(added.entries), [11, 'gbif:9', 22]);
  const removed = toggleTarget(added.entries, 'gbif:9', 'speculative');
  assert.equal(removed.added, false);
  assert.deepEqual(serializeTargets(removed.entries), [11, 22]);
  // Toggling is by key: re-adding an existing key under either
  // origin label removes the same single entry (no duplicates).
  const again = toggleTarget(removed.entries, 'inat:11', 'speculative');
  assert.equal(again.added, false);
  assert.deepEqual(serializeTargets(again.entries), [22]);
  // New entries carry the origin they were added under. A
  // Speculative-origin entry for a species with a known iNaturalist
  // identity stores the namespaced string form (its origin is on the
  // entry, not guessed from the key).
  assert.deepEqual(targetEntryForKey('gbif:5', 'speculative'),
    { key: 'gbif:5', origin: 'speculative', inatId: null, stored: { key: 'gbif:5', origin: 'speculative' } });
  assert.deepEqual(targetEntryForKey('inat:5', 'unobserved'),
    { key: 'inat:5', origin: 'unobserved', inatId: 5, stored: 5 });
  assert.deepEqual(targetEntryForKey('inat:5', 'speculative'),
    { key: 'inat:5', origin: 'speculative', inatId: 5, stored: { key: 'inat:5', origin: 'speculative' } });
});

test('2B.1 targets: Speculative origin metadata survives serialization and reload for inat keys', () => {
  const added = targetEntryForKey('inat:42', 'speculative');
  const stored = serializeTargets([added]);
  assert.deepEqual(stored, [{ key: 'inat:42', origin: 'speculative' }]);
  const reloaded = parseTargets(JSON.parse(JSON.stringify(stored)));
  assert.equal(reloaded[0].key, 'inat:42');
  assert.equal(reloaded[0].origin, 'speculative');
  assert.equal(reloaded[0].inatId, 42);
  assert.deepEqual(serializeTargets(reloaded), stored);
});

test('2B.1 targets: origin persists while current category resolution changes', () => {
  const reloaded = parseTargets([{ key: 'inat:42', origin: 'speculative' }]);
  const speculative = { speciesKey: 'inat:42', commonName: 'Fixture Moth' };
  const pool = { id: 42, commonName: 'Fixture Moth' };
  const whileSpeculative = resolveTargetRows(reloaded, { speculativeByKey: new Map([['inat:42', speculative]]) });
  assert.equal(whileSpeculative.rows[0].kind, 'speculative');
  assert.equal(whileSpeculative.rows[0].entry.origin, 'speculative');
  const afterQualification = resolveTargetRows(reloaded, { poolById: new Map([[42, pool]]) });
  assert.equal(afterQualification.rows[0].kind, 'pool');
  assert.equal(afterQualification.rows[0].entry.origin, 'speculative');
});

test('2B.1 targets: the numeric id view matches Stage 2A semantics, plus resolved cross-matches', () => {
  // Stage 2A behavior: bare numbers and inat: strings contribute
  // their ids; a gbif:-keyed entry contributes none. A Speculative
  // species whose iNaturalist identity is known is keyed inat:<id>
  // (see src/targets.js), so its id joins the view through that key.
  const crossMatched = targetEntryForKey('inat:33', 'speculative');
  const entries = [...parseTargets([11, 'inat:22', 'gbif:9']), crossMatched];
  assert.deepEqual([...inatTargetIds(entries)].sort((a, b) => a - b), [11, 22, 33]);
  assert.equal(inatSpeciesKey(7), 'inat:7');
});

test('2B.1 targets: resolution keeps each target with its originating category; unresolved entries stay stored', () => {
  const poolSpecies = { id: 11, commonName: 'Pool Bird', scientificName: 'Avis piscina' };
  const fixture = { speciesKey: 'gbif:9', commonName: 'Fixture Moth', scientificName: 'Exemplaris ficta', inatRgCount: 1, evidenceClass: 'B', county: 'Hennepin County' };
  const entries = parseTargets([11, 'gbif:9', 'gbif:404']);
  const { rows, unresolved } = resolveTargetRows(entries, {
    poolById: new Map([[11, poolSpecies]]),
    speculativeByKey: new Map([['gbif:9', fixture]])
  });
  assert.deepEqual(rows.map(r => r.kind), ['pool', 'speculative']);
  assert.equal(rows[0].species, poolSpecies);
  assert.equal(rows[1].species, fixture);
  // gbif:404 resolves nowhere today: it renders no row, but the
  // entry itself is not the resolver's to delete.
  assert.deepEqual(unresolved.map(e => e.key), ['gbif:404']);
  assert.deepEqual(serializeTargets(entries), [11, 'gbif:9', 'gbif:404']);
});

test('Targets tab owns only its own view and gives a clear empty-list instruction', () => {
  const targets = createFeatureRegistry().get('saved-targets');
  assert.deepEqual(targets.entryPoint.views, ['targets-view']);
  assert.match(html, /id="tab-targets"[^>]*aria-controls="targets-view"/);
  assert.match(html, /id="list-view"[^>]*data-feature-view="unobserved-species"/);
  assert.match(appSource, /No targets yet/);
  assert.match(appSource, /Star a species you’re looking for in the Unobserved list/);
});

// --- Consolidated weather + season card -------------------------------------------

test('2B.1 weather card: the season and weather blocks live in one card, with every established element id', () => {
  const panel = html.slice(html.indexOf('id="hero-panel"'), html.indexOf('</aside>'));
  assert.match(html, /<aside class="hero-panel weather-season-card" id="hero-panel"/);
  for (const id of ['season-ring', 'season-name', 'season-next', 'season-track',
    'weather-card', 'wx-clock', 'wx-now', 'wx-feels', 'wx-hilo', 'wx-precip', 'wx-wind', 'wx-sun', 'wx-outlook', 'wx-illustration']) {
    assert.ok(panel.includes(`id="${id}"`), `the consolidated card keeps #${id}`);
  }
  // The panel is a real card now, not display:contents.
  assert.ok(css.includes('.hero-panel{display:flex'), 'the consolidated card renders as one card');
  assert.ok(css.includes('.hero-panel .season-card'), 'the season block is an inner section of the card');
  assert.ok(css.includes('.hero-panel .weather-card'), 'the weather block is an inner section of the card');
  // The illustration starts on the neutral fallback.
  assert.ok(panel.includes('src="assets/weather-illustrations/neutral.svg"'));
});

test('2B.1 weather card: the weather request contract is unchanged - one request, the same field lists', () => {
  // Exactly one Open-Meteo request site in the app (the dashboard
  // card's); the illustration is selected from that response, so no
  // request or field was added for it. The full parameter set is
  // pinned verbatim - the byte-identical request contract.
  assert.equal(appSource.split('api.open-meteo.com').length - 1, 1);
  assert.ok(appSource.includes("current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m', hourly: 'temperature_2m,weather_code,wind_speed_10m', daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,wind_speed_10m_max', temperature_unit: 'fahrenheit', wind_speed_unit: 'mph', timezone: ctx.timezone, forecast_days: '2'"));
  // The illustration is set from the response's existing current
  // weather code - and to the neutral fallback on failure.
  assert.ok(appSource.includes('setWeatherIllustration(c.weather_code)'));
  assert.ok(appSource.includes('setWeatherIllustration(null)'));
});

test('2B.1 weather illustrations: every condition group maps, with a neutral fallback, and every asset exists locally', async () => {
  const groups = new Map([
    [0, 'clear'], [1, 'partly-cloudy'], [2, 'partly-cloudy'], [3, 'overcast'],
    [45, 'fog'], [48, 'fog'], [51, 'drizzle'], [57, 'drizzle'],
    [61, 'rain'], [67, 'rain'], [80, 'rain'], [82, 'rain'],
    [71, 'snow'], [77, 'snow'], [85, 'snow'], [86, 'snow'],
    [95, 'thunderstorm'], [99, 'thunderstorm']
  ]);
  for (const [code, kind] of groups) assert.equal(weatherIllustrationKind(code), kind, `WMO ${code}`);
  for (const bad of [null, undefined, NaN, 'rain', 4, 100, -1]) {
    assert.equal(weatherIllustrationKind(bad), 'neutral', `fallback for ${String(bad)}`);
  }
  assert.deepEqual(weatherIllustration(61), { kind: 'rain', file: `${WEATHER_ILLUSTRATION_DIR}/rain.svg`, label: 'Rain' });
  assert.equal(weatherIllustration(null).kind, 'neutral');
  // Every illustration in the set is a local file that exists.
  for (const kind of ['clear', 'partly-cloudy', 'overcast', 'fog', 'drizzle', 'rain', 'snow', 'thunderstorm', 'neutral']) {
    await access(new URL(`../${WEATHER_ILLUSTRATION_DIR}/${kind}.svg`, import.meta.url));
  }
});

// --- Find a Species label -----------------------------------------------------------

test('2B.1 label: Find a Species is consistent across registry, markup, and user-facing strings', () => {
  const registry = createFeatureRegistry();
  assert.equal(registry.get('find-a-species').entryPoint.label, 'Find a Species');
  assert.match(html, /<button id="find-button" class="nav-entry" data-feature-entry="find-a-species">Find a Species<\/button>/);
  assert.match(html, /<h2>Find a Species<\/h2>/);
  assert.ok(!html.includes('>Discover<'), 'no Discover label remains in the markup');
  assert.ok(appSource.includes('Find a Species is turned off in the saved homepage layout.'));
  assert.ok(appSource.includes('Find a Species ranks the synced unobserved pool.'));
  assert.ok(!appSource.includes('Discover is turned off') && !appSource.includes('reopen Discover'),
    'no user-facing string still calls the feature Discover');
});
