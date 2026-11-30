/* Refined Balanced Dashboard, milestone 2 - dynamic theme tokens (D6).
 *
 * The manifest now carries a full interface palette per populated
 * slot (the twelve required tokens plus onAccent), in independently
 * curated light and dark variants, and src/seasonal-theme.js applies
 * the resolved set at runtime as CSS custom properties. These tests
 * pin: completeness of every variant, the neutral fallback pair (the
 * application's original base palette), no palette borrowing across
 * seasons or collections, WCAG contrast of the text/control token
 * pairs in EVERY variant, and the pure variable mapping the runtime
 * applies.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UI_TOKEN_KEYS, FALLBACK_UI_TOKENS, resolveUiTokens } from '../src/theme-manifest.js';
import { cssVarsFor, hexToRgba } from '../src/seasonal-theme.js';
import { resolveTheme } from '../src/theme-manifest.js';

const SLOTS = [['Prevernal', 'day'], ['Prevernal', 'night'], ['Autumnal', 'day'], ['Autumnal', 'night'], ['Hibernal', 'day'], ['Hibernal', 'night']];
const HEX = /^#[0-9a-f]{6}$/i;

test('dynamic tokens: every populated slot x appearance carries the full token set', () => {
  for (const [season, period] of SLOTS) {
    for (const appearance of ['light', 'dark']) {
      const r = resolveUiTokens('twin-cities', season, period, appearance);
      assert.equal(r.fallback, false, `${season}/${period}/${appearance}`);
      assert.equal(r.source, 'banner');
      assert.equal(r.appearance, appearance);
      for (const key of UI_TOKEN_KEYS) assert.match(r.tokens[key], HEX, `${season}/${period}/${appearance} token ${key} must be a hex colour`);
    }
  }
});

test('dynamic tokens: unpopulated seasons and unknown collections resolve to the neutral fallback pair', () => {
  for (const season of ['Vernal', 'Estival', 'Serotinal']) {
    for (const appearance of ['light', 'dark']) {
      const r = resolveUiTokens('twin-cities', season, 'day', appearance);
      assert.equal(r.fallback, true, `${season}/${appearance}`);
      assert.equal(r.source, 'fallback');
      assert.deepEqual(r.tokens, FALLBACK_UI_TOKENS[appearance]);
    }
  }
  for (const id of ['wisconsin', null, 'no-such-collection']) {
    const r = resolveUiTokens(id, 'Autumnal', 'day', 'light');
    assert.equal(r.fallback, true);
    assert.deepEqual(r.tokens, FALLBACK_UI_TOKENS.light);
  }
});

test('dynamic tokens: no palette is borrowed across seasons', () => {
  const autumnalDay = resolveUiTokens('twin-cities', 'Autumnal', 'day', 'light').tokens;
  const hibernalDay = resolveUiTokens('twin-cities', 'Hibernal', 'day', 'light').tokens;
  assert.notDeepEqual(autumnalDay, hibernalDay);
  const estival = resolveUiTokens('twin-cities', 'Estival', 'day', 'light').tokens;
  assert.notDeepEqual(estival, autumnalDay);
  assert.notDeepEqual(estival, hibernalDay);
});

test('dynamic tokens: light and dark variants are independently curated, not inversions', () => {
  for (const [season, period] of SLOTS) {
    const light = resolveUiTokens('twin-cities', season, period, 'light').tokens;
    const dark = resolveUiTokens('twin-cities', season, period, 'dark').tokens;
    assert.notDeepEqual(light, dark, `${season}/${period} variants must differ`);
    assert.notEqual(light.accent, dark.accent);
  }
});

// WCAG contrast, computed from the token pairs the interface renders.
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

test('dynamic tokens: contrast requirements hold in every variant (banner and fallback)', () => {
  const variants = [];
  for (const [season, period] of SLOTS) for (const ap of ['light', 'dark']) variants.push([`${season}/${period}/${ap}`, resolveUiTokens('twin-cities', season, period, ap).tokens]);
  for (const ap of ['light', 'dark']) variants.push([`fallback/${ap}`, FALLBACK_UI_TOKENS[ap]]);
  for (const [label, tokens] of variants) {
    for (const [fg, bg] of TEXT_PAIRS) assert.ok(contrast(tokens[fg], tokens[bg]) >= 4.5, `${label}: ${fg} on ${bg} = ${contrast(tokens[fg], tokens[bg]).toFixed(2)} < 4.5`);
    for (const [fg, bg] of UI_PAIRS) assert.ok(contrast(tokens[fg], tokens[bg]) >= 3.0, `${label}: ${fg} on ${bg} = ${contrast(tokens[fg], tokens[bg]).toFixed(2)} < 3.0`);
  }
});

test('dynamic tokens: cssVarsFor maps the palette onto the application variables', () => {
  const resolved = resolveTheme('twin-cities', 'Autumnal', 'day');
  const { tokens } = resolveUiTokens('twin-cities', 'Autumnal', 'day', 'light');
  const vars = cssVarsFor(tokens, resolved, 'light');
  assert.equal(vars['--surface'], tokens.card);
  assert.equal(vars['--bg'], tokens.surface);
  assert.equal(vars['--text'], tokens.text);
  assert.equal(vars['--border'], tokens.border);
  assert.equal(vars['--tab-active-bg'], tokens.controlSelected);
  assert.equal(vars['--tab-active-text'], tokens.onAccent);
  assert.equal(vars['--focus-border'], tokens.focus);
  assert.equal(vars['--active-fade'], '#c6dbe1');
  assert.equal(vars['--active-header-accent'], tokens.accent);
  // Fallback state: the fade rests on the fallback surface, never on a banner colour.
  const fbResolved = resolveTheme('twin-cities', 'Estival', 'day');
  const fb = cssVarsFor(FALLBACK_UI_TOKENS.dark, fbResolved, 'dark');
  assert.equal(fb['--active-fade'], FALLBACK_UI_TOKENS.dark.surface);
  assert.equal(fb['--surface'], FALLBACK_UI_TOKENS.dark.card);
});

test('dynamic tokens: hexToRgba derives the focus ring from the focus token', () => {
  assert.equal(hexToRgba('#1f6f9f', 0.28), 'rgba(31, 111, 159, 0.28)');
  assert.equal(hexToRgba('not-a-color', 0.28), 'not-a-color');
});
