/* Phase 2 §6 theme extension (owner-approved, 2026-11-30): curated
 * automatic daypart modifiers.
 *
 * Within the DAY slot only, the resolved palette is refined by an
 * automatic daypart - morning (first quarter of daylight, warmer /
 * brighter), midday (middle half, clearer / more neutral), evening
 * (final quarter, warmer amber / copper). The overlays are curated
 * data in src/theme-manifest.js, may touch only environmental tokens
 * (surface, raised, border, control, accentMuted), and must pass the
 * same WCAG thresholds as every other variant. Night slots get no
 * modifiers; unknown sun times fall back to the unmodified daytime
 * palette; no runtime image sampling exists anywhere in the design.
 *
 * These tests pin: the daypart boundaries (the pure daypartFor in
 * src/seasonal-theme.js), the resolver's overlay application rules,
 * overlay token discipline, contrast over every overlay variant in
 * both appearances, and the controller's end-to-end behavior against
 * a stand-in document (modifier applied on the existing tick inputs,
 * absent at night and when sun times are unknown).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UI_TOKEN_KEYS, DAYPARTS, DAYPART_TOKENS, FALLBACK_UI_TOKENS, resolveUiTokens } from '../src/theme-manifest.js';
import { daypartFor, createSeasonalTheme } from '../src/seasonal-theme.js';

// A ten-hour day: sunrise 13:00Z, sunset 23:00Z.
const SUNRISE = Date.parse('2026-11-15T13:00:00Z');
const SUNSET = Date.parse('2026-11-15T23:00:00Z');
const HOUR = 3600000;

test('daypart: boundaries - morning first quarter, midday middle half, evening final quarter', () => {
  assert.equal(daypartFor(SUNRISE, SUNRISE, SUNSET), 'morning');
  assert.equal(daypartFor(SUNRISE + 2.49 * HOUR, SUNRISE, SUNSET), 'morning');
  assert.equal(daypartFor(SUNRISE + 2.5 * HOUR, SUNRISE, SUNSET), 'midday');
  assert.equal(daypartFor(SUNRISE + 5 * HOUR, SUNRISE, SUNSET), 'midday');
  assert.equal(daypartFor(SUNRISE + 7.49 * HOUR, SUNRISE, SUNSET), 'midday');
  assert.equal(daypartFor(SUNRISE + 7.5 * HOUR, SUNRISE, SUNSET), 'evening');
  assert.equal(daypartFor(SUNSET - 1, SUNRISE, SUNSET), 'evening');
});

test('daypart: night and unknown sun times yield no modifier', () => {
  assert.equal(daypartFor(SUNRISE - HOUR, SUNRISE, SUNSET), null, 'before sunrise');
  assert.equal(daypartFor(SUNSET, SUNRISE, SUNSET), null, 'at sunset the day slot has ended');
  assert.equal(daypartFor(SUNSET + HOUR, SUNRISE, SUNSET), null, 'after sunset');
  assert.equal(daypartFor(SUNRISE + HOUR, NaN, SUNSET), null, 'unknown sunrise');
  assert.equal(daypartFor(SUNRISE + HOUR, SUNRISE, NaN), null, 'unknown sunset');
  assert.equal(daypartFor(NaN, SUNRISE, SUNSET), null, 'unknown instant');
  assert.equal(daypartFor(SUNRISE + HOUR, SUNSET, SUNRISE), null, 'inverted sun times');
});

test('daypart: the resolver applies the overlay only for day slots that declare one', () => {
  for (const season of ['Prevernal', 'Autumnal', 'Hibernal']) {
    for (const appearance of ['light', 'dark']) {
      const base = resolveUiTokens('twin-cities', season, 'day', appearance);
      for (const daypart of DAYPARTS) {
        const r = resolveUiTokens('twin-cities', season, 'day', appearance, daypart);
        assert.equal(r.daypart, daypart, `${season}/${appearance}/${daypart} applied`);
        assert.notDeepEqual(r.tokens, base.tokens, `${season}/${appearance}/${daypart} changes the palette`);
        // Token discipline: only environmental tokens may differ.
        for (const key of UI_TOKEN_KEYS) {
          if (DAYPART_TOKENS.includes(key)) continue;
          assert.equal(r.tokens[key], base.tokens[key], `${season}/${appearance}/${daypart}: ${key} is never modified`);
        }
      }
      // Night slot: a daypart input is ignored, palette unmodified.
      const nightBase = resolveUiTokens('twin-cities', season, 'night', appearance);
      const nightDp = resolveUiTokens('twin-cities', season, 'night', appearance, 'morning');
      assert.equal(nightDp.daypart, null);
      assert.deepEqual(nightDp.tokens, nightBase.tokens);
      // Omitted or unknown daypart: unmodified daytime palette.
      assert.equal(resolveUiTokens('twin-cities', season, 'day', appearance).daypart, null);
      const unknown = resolveUiTokens('twin-cities', season, 'day', appearance, 'dusk');
      assert.equal(unknown.daypart, null);
      assert.deepEqual(unknown.tokens, base.tokens);
    }
  }
  // Fallback states never take a modifier.
  const fb = resolveUiTokens('twin-cities', 'Estival', 'day', 'light', 'morning');
  assert.equal(fb.daypart, null);
  assert.deepEqual(fb.tokens, FALLBACK_UI_TOKENS.light);
});

// WCAG contrast, computed exactly as in tests/theme-dynamic.test.mjs.
function luminance(hex) {
  const c = hex.replace('#', '');
  const v = [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const TEXT_PAIRS = [['text', 'card'], ['text', 'surface'], ['text', 'raised'], ['text2', 'card'], ['text2', 'surface'], ['text', 'control'], ['text2', 'control'], ['onAccent', 'controlSelected'], ['onAccent', 'accent']];
const UI_PAIRS = [['accent', 'card'], ['accent', 'surface'], ['accent2', 'card'], ['focus', 'card'], ['focus', 'surface']];

test('daypart: every overlay variant passes the existing WCAG thresholds in both appearances', () => {
  for (const season of ['Prevernal', 'Autumnal', 'Hibernal']) {
    for (const appearance of ['light', 'dark']) {
      for (const daypart of DAYPARTS) {
        const { tokens } = resolveUiTokens('twin-cities', season, 'day', appearance, daypart);
        const label = `${season}/day/${appearance}/${daypart}`;
        for (const [fg, bg] of TEXT_PAIRS) assert.ok(contrast(tokens[fg], tokens[bg]) >= 4.5, `${label}: ${fg} on ${bg} = ${contrast(tokens[fg], tokens[bg]).toFixed(2)} < 4.5`);
        for (const [fg, bg] of UI_PAIRS) assert.ok(contrast(tokens[fg], tokens[bg]) >= 3.0, `${label}: ${fg} on ${bg} = ${contrast(tokens[fg], tokens[bg]).toFixed(2)} < 3.0`);
      }
    }
  }
});

// --- Controller behavior against a stand-in document --------------------------

function fakeThemeRoot() {
  const style = { values: {}, setProperty(k, v) { this.values[k] = v; } };
  return { dataset: {}, style };
}
function fakeStorage() {
  const map = new Map();
  return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
}
function controllerAt(nowMs) {
  const root = fakeThemeRoot();
  const doc = { documentElement: root, getElementById: () => null };
  const theme = createSeasonalTheme({
    getSeasonName: () => 'Autumnal',
    getProfileId: () => 'home-base-twin-cities',
    doc, storage: fakeStorage(), now: () => nowMs, tickMs: 60000
  });
  return { theme, root };
}

test('daypart: the controller applies the morning overlay from the held sun times', () => {
  const { theme, root } = controllerAt(Date.parse('2026-11-15T15:00:00Z')); // 2h into a 9.5h day
  theme.setSunTimes({ sunrise: '2026-11-15T13:05:00Z', sunset: '2026-11-15T22:35:00Z' });
  assert.equal(theme.current().daypart, 'morning');
  assert.equal(root.style.values['--ui-control'], '#f3ead2', 'morning overlay control token applied');
  theme.stop();
});

test('daypart: midday and evening overlays apply at their instants; night gets none', () => {
  const mid = controllerAt(Date.parse('2026-11-15T17:30:00Z'));
  mid.theme.setSunTimes({ sunrise: '2026-11-15T13:05:00Z', sunset: '2026-11-15T22:35:00Z' });
  assert.equal(mid.theme.current().daypart, 'midday');
  assert.equal(mid.root.style.values['--ui-control'], '#edeade');
  mid.theme.stop();
  const eve = controllerAt(Date.parse('2026-11-15T21:00:00Z'));
  eve.theme.setSunTimes({ sunrise: '2026-11-15T13:05:00Z', sunset: '2026-11-15T22:35:00Z' });
  assert.equal(eve.theme.current().daypart, 'evening');
  assert.equal(eve.root.style.values['--ui-control'], '#f0dfbc');
  eve.theme.stop();
  const night = controllerAt(Date.parse('2026-11-16T02:00:00Z'));
  night.theme.setSunTimes({ sunrise: '2026-11-15T13:05:00Z', sunset: '2026-11-15T22:35:00Z' });
  assert.equal(night.theme.current().period, 'night');
  assert.equal(night.theme.current().daypart, null, 'night slots carry no daypart');
  night.theme.stop();
});

test('daypart: unknown sun times fall back to the unmodified daytime palette', () => {
  const { theme, root } = controllerAt(Date.parse('2026-11-15T15:00:00Z'));
  // No setSunTimes call: the controller holds no sun times.
  assert.equal(theme.current().daypart, null);
  assert.equal(root.style.values['--ui-control'], '#efe8d3', 'base autumnal day control token, unmodified');
  theme.stop();
});
