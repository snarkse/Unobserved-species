/* Stage 2A aesthetic integration, M3-M5 - seasonal theme pure logic
 * and the token-layer consistency gate.
 *
 * The pure sun-rule / override functions of src/seasonal-theme.js are
 * pinned here: day runs sunrise -> sunset, unknown sun times fall
 * back to day, an override wins only while the sun rule still stands
 * where it stood at choice time, and it is stale (to be cleared) once
 * a sun boundary has passed.
 *
 * The token gate checks the plan's M3 requirement: the banner token
 * group exists in styles.css with exactly the manifest's values (the
 * two transcriptions of the sampled token table must agree), the
 * --active-* pointer selectors exist for all four populated states,
 * and no baseline candidate token was removed or redefined.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sunPeriod, parseOverride, effectivePeriod, BG_OVERRIDE_KEY } from '../src/seasonal-theme.js';
import { resolveTheme } from '../src/theme-manifest.js';

const SUNRISE = Date.parse('2026-11-29T13:12:00Z'); // 7:12 AM Chicago
const SUNSET = Date.parse('2026-11-29T22:28:00Z');  // 4:28 PM Chicago
const NOON = Date.parse('2026-11-29T18:00:00Z');
const MIDNIGHT = Date.parse('2026-11-29T06:00:00Z');
const EVENING = Date.parse('2026-11-29T23:30:00Z');

test('sun rule: day from sunrise to sunset, night otherwise', () => {
  assert.equal(sunPeriod(NOON, SUNRISE, SUNSET), 'day');
  assert.equal(sunPeriod(SUNRISE, SUNRISE, SUNSET), 'day');
  assert.equal(sunPeriod(MIDNIGHT, SUNRISE, SUNSET), 'night');
  assert.equal(sunPeriod(EVENING, SUNRISE, SUNSET), 'night');
  assert.equal(sunPeriod(SUNSET, SUNRISE, SUNSET), 'night');
});

test('sun rule: unknown sun times fall back to day', () => {
  assert.equal(sunPeriod(NOON, NaN, SUNSET), 'day');
  assert.equal(sunPeriod(NOON, SUNRISE, NaN), 'day');
  assert.equal(sunPeriod(NOON, undefined, undefined), 'day');
  assert.equal(sunPeriod(NaN, SUNRISE, SUNSET), 'day');
});

test('override: record validation accepts only well-formed choices', () => {
  assert.deepEqual(parseOverride('{"period":"night","sunPeriod":"day"}'), { period: 'night', sunPeriod: 'day' });
  assert.equal(parseOverride(null), null);
  assert.equal(parseOverride(''), null);
  assert.equal(parseOverride('not json'), null);
  assert.equal(parseOverride('{"period":"dusk","sunPeriod":"day"}'), null);
  assert.equal(parseOverride('{"period":"night"}'), null);
  assert.equal(BG_OVERRIDE_KEY, 'tcus-bg-override');
});

test('override: wins within the sun period in which it was chosen', () => {
  const chosen = { period: 'night', sunPeriod: 'day' };
  assert.deepEqual(effectivePeriod('day', chosen), { period: 'night', overrideActive: true, overrideStale: false });
  const sameAsSun = { period: 'day', sunPeriod: 'day' };
  assert.deepEqual(effectivePeriod('day', sameAsSun), { period: 'day', overrideActive: false, overrideStale: false });
});

test('override: stale after the next sun boundary; sun rule resumes', () => {
  const chosenByDay = { period: 'night', sunPeriod: 'day' };
  assert.deepEqual(effectivePeriod('night', chosenByDay), { period: 'night', overrideActive: false, overrideStale: true });
  const chosenByNight = { period: 'day', sunPeriod: 'night' };
  assert.deepEqual(effectivePeriod('day', chosenByNight), { period: 'day', overrideActive: false, overrideStale: true });
  assert.deepEqual(effectivePeriod('day', null), { period: 'day', overrideActive: false, overrideStale: false });
});

test('token layer: styles.css carries the manifest token values verbatim', async () => {
  const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
  for (const [season, period] of [['Autumnal', 'day'], ['Autumnal', 'night'], ['Hibernal', 'day'], ['Hibernal', 'night']]) {
    const { tokens } = resolveTheme('twin-cities', season, period);
    const values = [tokens.fade.light, tokens.fade.dark, tokens.fadeBand,
      tokens.bubble.light, tokens.bubble.dark,
      tokens.headerAccent.light, tokens.headerAccent.dark,
      tokens.headerAccentText.light, tokens.headerAccentText.dark,
      tokens.band.light, tokens.band.dark];
    for (const v of values) assert.ok(css.includes(v), `styles.css must contain token value ${v} (${season}/${period})`);
    assert.ok(css.includes(`html[data-banner-season="${season.toLowerCase()}"][data-banner-period="${period}"]`),
      `pointer selector for ${season}/${period} must exist`);
  }
});

test('token layer: no baseline token removed and pointers default to the fallback', async () => {
  const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
  for (const token of ['--bg:#f7f5ef', '--pool:#16324f', '--card-translucent:rgba(255,254,250,.85)', '--tab-active-bg:#16324f']) {
    assert.ok(css.includes(token), `baseline token ${token} must be unchanged`);
  }
  assert.ok(css.includes('--active-fade:var(--bg)'), 'fallback pointer for --active-fade');
  assert.ok(css.includes('--fade-band-hib-night:#637aa0'), 'hibernal night fade-band token');
});
