/* Post-approval refinements (Elijah, 2026-11-30): status pills
 * stacked beneath the species-count card; the weather card's
 * four-hourly strip replaced by +6h/+12h forecast pills with an
 * inclement-weather symbol and an anchor-timezone clock; the season
 * date centred in the season wheel in abbreviated form; the map
 * legend's shortened search-area entry; and the utility bar in
 * document flow at the page end, restyled as a dashboard card (the
 * D5 fixed bar, reversed at Elijah's direct instruction).
 *
 * The pill/clock logic lives in the pure module src/weather-pills.js
 * and is tested here against fixture hourly series; the placement
 * and restyle requirements are pinned structurally against the real
 * markup, app source, and stylesheet, in the style of the shell
 * suite's real-markup test.
 *
 * PHASE 2 UPDATE (2026-11-30, owner-approved): the +6h/+12h pills
 * were replaced by one natural-language outlook (src/weather-
 * outlook.js, tested in tests/weather-outlook.test.mjs), and the
 * dashboard cards moved from the shared header into the Home
 * dashboard region under the compact masthead. The structural tests
 * below that pinned the pills and the old header arrangement were
 * updated to the Phase 2 structure; the pill-selection and clock
 * unit tests are unchanged (inclementKind is reused by the outlook,
 * and selectForecastPills remains a tested utility of the shared
 * module even though the card no longer calls it).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { inclementKind, selectForecastPills, formatAnchorTime, INCLEMENT_WIND_MPH } from '../src/weather-pills.js';
import { buildGeoMapModel, geoMapCardHtml } from '../src/geo-map.js';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const geometry = JSON.parse(await readFile(new URL('../data/county-geometry.json', import.meta.url), 'utf8'));
const colors = JSON.parse(await readFile(new URL('../data/county_colors.json', import.meta.url), 'utf8'));
const config = JSON.parse(await readFile(new URL('../data/config.json', import.meta.url), 'utf8'));

// --- 1. The forecast-pill selection --------------------------------

function hourlyFixture() {
  // Two days of hourly entries, 2026-11-30 and 2026-12-01, in the
  // Open-Meteo shape. Defaults are fair; specific hours are set by
  // the individual tests via the returned mutators.
  const time = [], temperature_2m = [], weather_code = [], wind_speed_10m = [];
  for (const day of ['2026-11-30', '2026-12-01']) {
    for (let h = 0; h < 24; h++) {
      time.push(`${day}T${String(h).padStart(2, '0')}:00`);
      temperature_2m.push(20 + h);
      weather_code.push(2);
      wind_speed_10m.push(6);
    }
  }
  const hourly = { time, temperature_2m, weather_code, wind_speed_10m };
  const set = (iso, fields) => { const i = time.indexOf(iso); assert.ok(i >= 0, iso); for (const [k, v] of Object.entries(fields)) hourly[k][i] = v; };
  return { hourly, set };
}
const CHICAGO = 'America/Chicago';

test('pills: +6h and +12h select the correct fixture hours and temperatures', () => {
  const { hourly, set } = hourlyFixture();
  set('2026-11-30T14:00', { temperature_2m: 44 });
  set('2026-11-30T20:00', { temperature_2m: 35 });
  // 14:00 UTC is 8:00 AM in Chicago (CST): +6h is 2 PM, +12h is 8 PM.
  const pills = selectForecastPills(hourly, Date.parse('2026-11-30T14:00:00Z'), CHICAGO);
  assert.equal(pills.length, 2);
  assert.deepEqual(pills.map(p => [p.offsetHours, p.timeIso, p.hourLabel, p.tempF]),
    [[6, '2026-11-30T14:00', '2 PM', 44], [12, '2026-11-30T20:00', '8 PM', 35]]);
});

test('pills: selection crosses midnight into the second forecast day', () => {
  const { hourly } = hourlyFixture();
  // 02:00 UTC on Dec 1 is 8:00 PM on Nov 30 in Chicago: +12h lands
  // at 8:00 AM on Dec 1 - present only because two days are loaded.
  const pills = selectForecastPills(hourly, Date.parse('2026-12-01T02:00:00Z'), CHICAGO);
  assert.deepEqual(pills.map(p => [p.offsetHours, p.timeIso, p.hourLabel]),
    [[6, '2026-12-01T02:00', '2 AM'], [12, '2026-12-01T08:00', '8 AM']]);
});

test('pills: an offset beyond the loaded series is omitted, not invented', () => {
  const { hourly } = hourlyFixture();
  // 20:00 UTC on Dec 1 is 2:00 PM in Chicago: +12h (2 AM on Dec 2)
  // is outside the two loaded days, so only the +6h pill is returned.
  const pills = selectForecastPills(hourly, Date.parse('2026-12-01T20:00:00Z'), CHICAGO);
  assert.deepEqual(pills.map(p => p.offsetHours), [6]);
  assert.deepEqual(selectForecastPills(null, Date.now(), CHICAGO), []);
  assert.deepEqual(selectForecastPills({ time: [] }, Date.now(), CHICAGO), []);
});

test('pills: inclement kinds from the condition code, code before wind', () => {
  assert.equal(inclementKind(61, 5), 'rain');
  assert.equal(inclementKind(80, 5), 'rain');
  assert.equal(inclementKind(51, 5), 'rain');
  assert.equal(inclementKind(71, 5), 'snow');
  assert.equal(inclementKind(86, 5), 'snow');
  assert.equal(inclementKind(95, 5), 'storm');
  assert.equal(inclementKind(99, 5), 'storm');
  assert.equal(inclementKind(61, 40), 'rain', 'a rainy hour with strong wind still reports rain');
  assert.equal(inclementKind(null, null), null);
  assert.equal(inclementKind(2, 5), null, 'a fair, calm hour has no symbol');
  assert.equal(inclementKind(0, 0), null);
});

test('pills: high wind alone is inclement at and above the threshold', () => {
  assert.equal(inclementKind(2, INCLEMENT_WIND_MPH), 'wind');
  assert.equal(inclementKind(2, INCLEMENT_WIND_MPH - 1), null);
  assert.equal(inclementKind(3, 31), 'wind');
});

test('pills: symbol present for an inclement fixture hour, absent for a fair one', () => {
  const { hourly, set } = hourlyFixture();
  set('2026-11-30T14:00', { weather_code: 61 });
  set('2026-11-30T20:00', { weather_code: 2, wind_speed_10m: 31 });
  const pills = selectForecastPills(hourly, Date.parse('2026-11-30T14:00:00Z'), CHICAGO);
  assert.equal(pills[0].kind, 'rain');
  assert.equal(pills[1].kind, 'wind');
  const { hourly: fair } = hourlyFixture();
  const fairPills = selectForecastPills(fair, Date.parse('2026-11-30T14:00:00Z'), CHICAGO);
  assert.deepEqual(fairPills.map(p => p.kind), [null, null]);
});

test('pills: missing code/wind arrays degrade to no symbol', () => {
  const { hourly } = hourlyFixture();
  const bare = { time: hourly.time, temperature_2m: hourly.temperature_2m };
  const pills = selectForecastPills(bare, Date.parse('2026-11-30T14:00:00Z'), CHICAGO);
  assert.equal(pills.length, 2);
  assert.deepEqual(pills.map(p => [p.weatherCode, p.windMph, p.kind]), [[null, null, null], [null, null, null]]);
});

// --- 2. The anchor-timezone clock ----------------------------------

test('clock: formats the current time in the given zone, with its abbreviation', () => {
  assert.equal(formatAnchorTime(Date.parse('2026-11-30T14:00:00Z'), CHICAGO), '8:00 AM CST');
  assert.equal(formatAnchorTime(Date.parse('2026-07-15T15:00:00Z'), CHICAGO), '10:00 AM CDT');
  // A different zone yields that zone's time - nothing is hardcoded.
  assert.equal(formatAnchorTime(Date.parse('2026-11-30T14:00:00Z'), 'America/New_York'), '9:00 AM EST');
  assert.equal(formatAnchorTime(Date.parse('2026-11-30T14:00:00Z'), 'America/Los_Angeles'), '6:00 AM PST');
});

// --- 3. Placement and markup (structural) ---------------------------

test('markup: the status pills stack beneath the count card inside the count column', () => {
  const column = html.slice(html.indexOf('count-column'), html.indexOf('geo-map-card'));
  assert.ok(column.indexOf('count-card') >= 0, 'count card inside the column');
  assert.ok(column.indexOf('count-card') < column.indexOf('context-chips'), 'chips beneath the count card');
  assert.ok(column.indexOf('context-chips') < column.indexOf('sync-meta'), 'sync line beneath the chips');
  assert.equal((html.match(/id="sync-meta"/g) || []).length, 1, 'exactly one sync-meta element');
  assert.equal((html.match(/context-chips/g) || []).length, 1, 'exactly one context-chips element');
  // Phase 2 structure: the header navigation bar sits in the compact
  // masthead header, and the dashboard cards - the count column
  // included - live in the Home dashboard region beneath it. (Before
  // Phase 2 the cards shared the header and these assertions ran the
  // other way; the intent - the entry row and the sync stack each in
  // their own place, exactly once - is unchanged.)
  assert.ok(html.indexOf('header-nav') < html.indexOf('home-dashboard'), 'header navigation sits above the Home dashboard region');
  assert.ok(html.indexOf('home-dashboard') < html.indexOf('count-column'), 'the count column is inside the Home dashboard region');
  assert.ok(html.indexOf('header-nav') < html.indexOf('sync-meta'), 'the sync stack is below the navigation, inside the dashboard');
});

test('markup: weather card carries the clock and the outlook, and the pills and strip are gone', () => {
  assert.ok(html.includes('id="wx-clock"'), 'clock element present');
  assert.ok(html.includes('id="wx-outlook"'), 'outlook container present (Phase 2)');
  assert.ok(!html.includes('wx-pills'), 'the +6h/+12h pills container is removed (Phase 2)');
  assert.ok(!app.includes('wx-pills'), 'the pill rendering is removed from the app');
  assert.ok(!app.includes('renderForecastPills'), 'the pill renderer is retired');
  assert.ok(!css.includes('.weather-pill'), 'pill styling is retired');
  assert.ok(!html.includes('wx-hours'), 'the four-hourly strip element is removed');
  assert.ok(!app.includes('wx-hours'), 'the strip rendering is removed from the app');
});

test('markup: the app drives the outlook and clock from the shared forecast response', () => {
  assert.ok(app.includes("from './weather-pills.js'"), 'app imports the pure clock helper');
  assert.ok(app.includes("from './weather-outlook.js'"), 'app imports the pure outlook builder (Phase 2)');
  assert.ok(app.includes("hourly: 'temperature_2m,weather_code,wind_speed_10m'"), 'the forecast request still returns hourly temperatures, condition codes, and wind - the outlook reads all three');
  assert.ok(app.includes("forecast_days: '2'"), 'two forecast days are loaded so the 12-hour outlook window exists in the evening');
  assert.ok(app.includes('renderWeatherOutlook(w.hourly, ctx.timezone)'), 'outlook renders from the loaded response in the profile timezone');
  assert.ok(!app.includes('selectForecastPills('), 'the pill selection is no longer called by the app');
  assert.ok(app.includes('formatAnchorTime(Date.now(), ctx.timezone)'), 'clock formats in the profile timezone');
  assert.ok(!/formatAnchorTime\([^)]*'America\//.test(app), 'no timezone is hardcoded at the clock call site');
});

test('markup: the season date lives in the wheel centre, abbreviated, and nowhere else', () => {
  assert.ok(!html.includes('season-date'), 'the below-wheel date line is removed from the markup');
  assert.ok(!app.includes("$('#season-date')"), 'the app no longer writes the below-wheel line');
  assert.ok(app.includes('ring-date'), 'the wheel renders a centred date');
  assert.ok(app.includes("month:'short'"), 'the centred date uses the abbreviated month form');
  assert.ok(app.includes("$('#season-next')") && app.includes("$('#season-track')"), 'the next-season line and the season track are untouched');
});

// --- 4. Legend text --------------------------------------------------

test('legend: the search-area entry is shortened; the swatch keeps the anchor fill', () => {
  const model = buildGeoMapModel({ geometry, colors, anchorKey: `${config.centre.county}, ${config.centre.state}` });
  const card = geoMapCardHtml(model, { title: 'T', subtitle: 'S', anchorName: config.centre.county });
  assert.ok(card.includes(`Search area (${model.includedCount} counties)`), 'shortened legend entry with the dynamic count');
  assert.ok(!card.includes("anchor county's colour"), 'the parenthetical is removed');
  assert.ok(card.includes(`background:${model.areaFill}`), 'the swatch is still painted in the resolved anchor fill');
  assert.ok(card.includes('Anchor county'), 'the anchor legend entry is unchanged');
});

// --- 4b. The Sync control tops the stack ------------------------------

test('markup: the Sync control tops the stacked pills, enlarged, and stays out of the header navigation', () => {
  const pills = html.slice(html.indexOf('count-pills'), html.indexOf('geo-map-card'));
  assert.ok(pills.indexOf('sync-button') >= 0 && pills.indexOf('sync-button') < pills.indexOf('context-chips'), 'the sync control is the first item of the stack, above the county-count pill');
  assert.equal((html.match(/id="sync-button"/g) || []).length, 1, 'exactly one sync control');
  // The header entry row is the header navigation bar since the
  // 2026-11-30 navigation change (formerly the hero-actions row).
  const actions = html.slice(html.indexOf('header-nav'), html.indexOf('</header>'));
  assert.ok(!actions.includes('sync-button'), 'the header navigation does not carry the sync control');
  assert.ok(actions.includes('data-feature-entry="find-a-species"'), 'the page entries remain in the header navigation');
  const rule = /\.count-pills \.sync-button\{([^}]*)\}/.exec(css)?.[1] || '';
  assert.ok(rule.includes('border-radius:999px') && rule.includes('14.5px'), 'the stacked sync control is sized up as a pill, larger than the 11px status pills');
  assert.ok(app.includes("$('#sync-button').addEventListener('click'"), 'the click wiring is unchanged (app-side, by ID)');
  assert.ok(app.includes("b.classList.toggle('up-to-date'"), 'the state class logic is unchanged');
});

// --- 5. Utility bar: document flow, card restyle ---------------------

test('utility bar: in document flow at the page end, restyled as a dashboard card', () => {
  const barRule = /\.utility-bar\{([^}]*)\}/.exec(css)?.[1] || '';
  assert.ok(!barRule.includes('position:fixed'), 'the bar is not viewport-fixed');
  assert.ok(!barRule.includes('position:absolute'), 'the bar is not taken out of flow at all');
  assert.ok(barRule.includes('background:var(--surface)'), 'the bar uses the theme card surface token');
  assert.ok(barRule.includes('border:1px solid var(--border)'), 'the bar uses the card border treatment');
  assert.ok(barRule.includes('border-radius:12px'), 'the bar uses the dashboard cards\u2019 12px radius');
  // The bar markup sits inside the app shell, after the footer - the
  // end of the page content - not as a body-level overlay.
  const footerAt = html.indexOf('<footer>');
  const barAt = html.indexOf('id="utility-bar"');
  const dialogAt = html.indexOf('id="detail-dialog"');
  assert.ok(footerAt >= 0 && barAt > footerAt && barAt < dialogAt, 'bar follows the footer inside the page content');
  // The compensating clearance padding for the retired fixed bar is gone.
  assert.ok(!css.includes('padding-bottom:calc(96px'), 'desktop fixed-bar clearance padding removed');
  assert.ok(!css.includes('padding-bottom:calc(150px'), 'mobile fixed-bar clearance padding removed');
  // Contents and order unchanged inside the bar.
  const barHtml = html.slice(barAt, dialogAt);
  assert.ok(barHtml.indexOf('bg-toggle') < barHtml.indexOf('theme-toggle') && barHtml.indexOf('theme-toggle') < barHtml.indexOf('zoom-select'), 'bar contents keep their order: background, appearance, zoom');
});
