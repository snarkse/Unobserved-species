/* Stage 2A aesthetic integration, M2 - the theme manifest resolver.
 *
 * src/theme-manifest.js is pure data + a pure resolver: these tests
 * pin the populated slots to the six approved banner assets (paths
 * per the integration plan §4.2), the unpopulated slots and
 * unregistered collections to the neutral fallback, the geographic
 * profile -> collection mapping, and the token tables' shape (light
 * and dark variants for every populated state).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEME_COLLECTIONS, THEME_FALLBACK, THEME_SEASON_KEYS, collectionForProfile, resolveTheme } from '../src/theme-manifest.js';

const POPULATED = [
  ['Prevernal', 'day', 'backgrounds/twin-cities/prevernal/day.webp', 'American Robin'],
  ['Prevernal', 'night', 'backgrounds/twin-cities/prevernal/night.webp', 'American Woodcock'],
  ['Autumnal', 'day', 'backgrounds/twin-cities/autumnal/day.webp', 'Trumpeter Swan'],
  ['Autumnal', 'night', 'backgrounds/twin-cities/autumnal/night.webp', 'American Beaver'],
  ['Hibernal', 'day', 'backgrounds/twin-cities/hibernal/day.webp', 'Fisher'],
  ['Hibernal', 'night', 'backgrounds/twin-cities/hibernal/night.webp', 'Great Horned Owl'],
];

test('manifest: populated slots resolve to the approved assets and animals', () => {
  for (const [season, period, asset, animal] of POPULATED) {
    const r = resolveTheme('twin-cities', season, period);
    assert.equal(r.fallback, false, `${season}/${period} must be populated`);
    assert.equal(r.asset, asset);
    assert.equal(r.animal, animal);
    assert.equal(r.collectionId, 'twin-cities');
    assert.equal(r.season, season.toLowerCase());
    assert.equal(r.period, period);
  }
});

test('manifest: season names match case-insensitively; unknown periods resolve as day', () => {
  assert.equal(resolveTheme('twin-cities', 'AUTUMNAL', 'day').asset, POPULATED[2][2]);
  assert.equal(resolveTheme('twin-cities', 'hibernal', 'night').asset, POPULATED[5][2]);
  assert.equal(resolveTheme('twin-cities', 'Autumnal', undefined).period, 'day');
  assert.equal(resolveTheme('twin-cities', 'Autumnal', 'dusk').period, 'day');
});

test('manifest: unpopulated seasons resolve to the neutral fallback, never borrowed artwork', () => {
  for (const season of ['Vernal', 'Estival', 'Serotinal']) {
    for (const period of ['day', 'night']) {
      const r = resolveTheme('twin-cities', season, period);
      assert.equal(r.fallback, true, `${season}/${period} must fall back`);
      assert.equal(r.asset, null);
      assert.equal(r.animal, null);
      assert.equal(r.tokens, null);
      assert.equal(r.season, season.toLowerCase());
    }
  }
});

test('manifest: unregistered collections and missing inputs resolve to the fallback', () => {
  for (const id of ['wisconsin', 'no-such-collection', null, undefined, '']) {
    const r = resolveTheme(id, 'Autumnal', 'day');
    assert.equal(r.fallback, true, `collection ${String(id)} must fall back`);
    assert.equal(r.asset, null);
    assert.equal(r.collectionId, null);
  }
  const noSeason = resolveTheme('twin-cities', 'NotASeason', 'day');
  assert.equal(noSeason.fallback, true);
  assert.equal(noSeason.season, null);
  assert.equal(THEME_FALLBACK.asset, null);
});

test('manifest: profile mapping follows the geographic profile id only', () => {
  assert.equal(collectionForProfile('home-base-twin-cities'), 'twin-cities');
  assert.equal(collectionForProfile('some-wisconsin-profile'), null);
  assert.equal(collectionForProfile(null), null);
  assert.equal(collectionForProfile(undefined), null);
  const collection = THEME_COLLECTIONS['twin-cities'];
  assert.equal(collection.homeState, 'MN');
  assert.deepEqual(collection.profileIds, ['home-base-twin-cities']);
});

test('manifest: every populated token set carries light and dark variants', () => {
  for (const [season, period] of POPULATED) {
    const { tokens } = resolveTheme('twin-cities', season, period);
    for (const key of ['fade', 'bubble', 'headerAccent', 'headerAccentText', 'band']) {
      assert.ok(tokens[key].light, `${season}/${period} tokens.${key}.light`);
      assert.ok(tokens[key].dark, `${season}/${period} tokens.${key}.dark`);
    }
    assert.ok(tokens.fadeBand, `${season}/${period} tokens.fadeBand (appearance-independent)`);
  }
});

test('manifest: token values match the approved sampled values', () => {
  const day = resolveTheme('twin-cities', 'Autumnal', 'day').tokens;
  assert.equal(day.fade.light, '#c6dbe1');
  assert.equal(day.fade.dark, '#2c4753');
  assert.equal(day.fadeBand, '#5d6b67');
  assert.equal(day.headerAccent.light, '#2f4f3e');
  const night = resolveTheme('twin-cities', 'Hibernal', 'night').tokens;
  assert.equal(night.fade.light, '#b1c0d8');
  assert.equal(night.fade.dark, '#12233b');
  assert.equal(night.fadeBand, '#637aa0');
  assert.equal(night.headerAccent.dark, '#aec6e8');
});

test('manifest: no asset path escapes the collection layout', () => {
  for (const collection of Object.values(THEME_COLLECTIONS)) {
    for (const season of Object.values(collection.seasons)) {
      for (const slot of Object.values(season)) {
        assert.ok(slot.asset.startsWith(`backgrounds/${collection.id}/`), slot.asset);
        assert.ok(slot.asset.endsWith('.webp'), slot.asset);
      }
    }
  }
  assert.deepEqual(THEME_SEASON_KEYS, ['prevernal', 'vernal', 'estival', 'serotinal', 'autumnal', 'hibernal']);
});
