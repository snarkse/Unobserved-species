/* Stage 2A independent-review corrections:
 *   1. The feature registry + saved layout are OPERATIVE: homepagePlan()
 *      is the composition the shell renders - enabled features in saved
 *      layout order, dependency-gated, extensible by registration alone.
 *   2. The blank installation is a deliberate, gated state: in a blank
 *      context every built-in feature reports missing dependencies, so
 *      nothing user- or area-scoped can run.
 *   3. Geographic data isolation: DEFERRED, documented in src/data.js and
 *      src/profiles.js; the Home Base key identity asserted here is the
 *      existing installation's, unchanged.
 *   4. Weather context comes from the active geographic profile:
 *      coordinates AND timezone, or the weather dependency is unmet.
 *      fetchWeather refuses an incomplete context instead of defaulting.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, loadDataModule, installFakeIndexedDB, installFakeLocalStorage } from './helpers.mjs';
import { createFeatureRegistry, registerFeature, buildFeatureContext, missingDependencies, isWeatherContextComplete } from '../src/features.js';
import { buildDefaultLayout, validateLayout, homepagePlan } from '../src/layout.js';
import {
  buildProfileRegistry, buildGeographicProfile, createSessionState,
  createBlankInstallation, createBlankSessionState, weatherContextForProfile,
  HOME_BASE_WEATHER_CONTEXT
} from '../src/profiles.js';
import { fetchWeather } from '../src/find-a-species.js';

const config = await loadConfig();

function configuredContext(overrides = {}) {
  const registry = buildProfileRegistry(config);
  const session = createSessionState(registry);
  return buildFeatureContext({
    registry, session,
    providers: {
      speciesPool: [],
      userTargets: new Set(),
      weatherContext: weatherContextForProfile(registry.geographicProfiles[0]),
      ...overrides
    }
  });
}

// --- Correction 1: operative registry + layout ------------------------------

test('operative layout: the default plan is every registered feature, enabled, in registry order, all runnable', () => {
  const registry = createFeatureRegistry();
  const plan = homepagePlan(buildDefaultLayout(registry), registry, configuredContext());
  assert.deepEqual(plan.map(p => p.featureId), registry.ids());
  assert.ok(plan.every(p => p.runnable));
  assert.ok(plan.every(p => p.missing.length === 0));
  // Surfaces are declared per feature, so the shell renders entry points
  // generically. Plan order is the registry order: since the
  // owner-approved Phase 2 navigation order (2026-11-30) that is
  // Home (unobserved), Find a Species, Information, Map - with the
  // Stage 2B.1 Speculative tab registered directly after Unobserved.
  // Filtered by surface, the tabs are the approved four-category
  // order and the pills read Find a Species, Information, Map.
  assert.deepEqual(plan.filter(p => p.surface === 'tab').map(p => p.featureId),
    ['unobserved-species', 'speculative-species', 'recently-observed', 'saved-targets']);
  assert.deepEqual(plan.filter(p => p.surface === 'pill').map(p => p.featureId),
    ['find-a-species', 'information', 'area-map']);
});

test('operative layout: a disabled feature leaves the plan; saved order governs except the normalized primary pages', () => {
  const registry = createFeatureRegistry();
  const layout = buildDefaultLayout(registry);
  // Orders are pinned explicitly for all three tabs: the intended
  // sequence must not depend on the registry's default order values
  // (which changed under the 2026-11-30 navigation reorders).
  layout.features = layout.features.map(f =>
    f.featureId === 'find-a-species' ? { ...f, enabled: false }
    : f.featureId === 'saved-targets' ? { ...f, order: 0 }
    : f.featureId === 'recently-observed' ? { ...f, order: 1 }
    : f.featureId === 'unobserved-species' ? { ...f, order: 2 }
    : f);
  const plan = homepagePlan(layout, registry, configuredContext());
  assert.ok(!plan.some(p => p.featureId === 'find-a-species'));
  const tabs = plan.filter(p => p.surface === 'tab').map(p => p.featureId);
  // The non-primary tabs keep their saved relative order (Targets
  // before Recently observed, as saved). Home is a primary page, and
  // Phase 2's layout normalization places the primary pages in their
  // approved relative order within the positions they already
  // occupy. In the Stage 2A registry that moved Home ahead of
  // Recently observed in this pinned layout; since Stage 2B.1 the
  // Speculative tab occupies a saved slot ahead of both, the primary
  // pages' occupied positions shift, and Home's position - already
  // in approved relative order among the primaries - lands after
  // Recently observed. The mechanism is unchanged; the expectation
  // records the new composition. Speculative is not a primary page,
  // so normalization never moves it.
  assert.deepEqual(tabs, ['saved-targets', 'speculative-species', 'recently-observed', 'unobserved-species']);
});

test('operative layout: a newly registered feature joins by registration + layout alone', () => {
  const registry = createFeatureRegistry();
  registerFeature(registry, { id: 'field-journal', name: 'Field journal', description: 'Notes.', dependencies: ['user-profile'], settings: {}, surface: 'pill' });
  // A layout saved before the feature existed: validation appends it
  // disabled, so it is registered but NOT on the homepage yet.
  const stored = buildDefaultLayout(createFeatureRegistry());
  const validated = validateLayout(stored, registry);
  assert.ok(!homepagePlan(validated, registry, configuredContext()).some(p => p.featureId === 'field-journal'));
  // Enabling it in the layout is the only further step: it joins the
  // plan in its layout position, runnable, with no other entry changed.
  const before = homepagePlan(validated, registry, configuredContext()).map(p => p.featureId);
  const enabled = { ...validated, features: validated.features.map(f => f.featureId === 'field-journal' ? { ...f, enabled: true } : f) };
  const plan = homepagePlan(enabled, registry, configuredContext());
  assert.deepEqual(plan.map(p => p.featureId), [...before, 'field-journal']);
  assert.equal(plan.at(-1).runnable, true);
  assert.equal(plan.at(-1).surface, 'pill');
});

test('operative layout: dependency gating blocks exactly the features whose context is missing', () => {
  const registry = createFeatureRegistry();
  const layout = buildDefaultLayout(registry);
  // No synced pool yet: pool-dependent features are gated, others are not.
  const noPool = homepagePlan(layout, registry, configuredContext({ speciesPool: null }));
  const gated = Object.fromEntries(noPool.map(p => [p.featureId, p.runnable]));
  assert.deepEqual(gated, {
    'unobserved-species': false,
    // Stage 2B.1: Speculative declares the species-pool dependency,
    // so it gates with the other pool-dependent features.
    'speculative-species': false,
    'recently-observed': false,
    'saved-targets': true,
    'find-a-species': false,
    'area-map': true,
    'information': true
  });
  assert.deepEqual(noPool.find(p => p.featureId === 'unobserved-species').missing, ['species-pool']);
});

test('operative layout: plan order and enabled state survive a persistence round-trip', async () => {
  installFakeIndexedDB();
  installFakeLocalStorage();
  const data = await loadDataModule();
  const registry = createFeatureRegistry();
  const layout = buildDefaultLayout(registry);
  layout.features = layout.features.map(f =>
    f.featureId === 'area-map' ? { ...f, enabled: false }
    : f.featureId === 'saved-targets' ? { ...f, order: 0 }
    : f.featureId === 'recently-observed' ? { ...f, order: 1 }
    : f.featureId === 'unobserved-species' ? { ...f, order: 2 }
    : f);
  await data.saveLayoutConfig(layout, registry);
  const readBack = await data.readLayoutConfig(registry);
  const plan = homepagePlan(readBack, registry, configuredContext());
  assert.ok(!plan.some(p => p.featureId === 'area-map'));
  // Enabled state and the non-primary tabs' saved relative order
  // (Targets before Recently observed) survive the round-trip; the
  // primary pages are placed by the Phase 2 normalization within
  // their occupied positions, and the Speculative tab rides along at
  // its saved position (see the preceding test).
  assert.deepEqual(plan.filter(p => p.surface === 'tab').map(p => p.featureId),
    ['saved-targets', 'speculative-species', 'recently-observed', 'unobserved-species']);
});

// --- Correction 2: deliberate blank-installation state ----------------------

test('blank state: in a blank context every built-in feature is gated off', () => {
  const registry = createFeatureRegistry();
  const ctx = buildFeatureContext({ registry: createBlankInstallation(), session: createBlankSessionState(), providers: {} });
  assert.equal(ctx.blank, true);
  for (const feature of registry.list()) {
    const missing = missingDependencies(feature, ctx);
    assert.ok(missing.length > 0, `${feature.id} must not run on a blank installation`);
  }
  const plan = homepagePlan(buildDefaultLayout(registry), registry, ctx);
  assert.ok(plan.every(p => !p.runnable));
});

test('blank state: a blank initialization writes nothing, and a configured one still initializes afterwards', async () => {
  const idb = installFakeIndexedDB();
  installFakeLocalStorage();
  const data = await loadDataModule();
  const blank = await data.initializeInstallation({});
  assert.equal(blank.blank, true);
  assert.equal(blank.installation.onboarding.status, 'not-started');
  assert.deepEqual(blank.installation.onboarding.steps, ['user-identity', 'home-base']);
  // Nothing written, and unrelated pre-existing browser data untouched.
  assert.deepEqual(idb.keys('twin-cities-unobserved', 'cache'), []);
  // The same browser can still initialize the configured installation
  // later, with no cleanup of the blank attempt required.
  const existing = await data.initializeInstallation(config);
  assert.equal(existing.blank, false);
  assert.equal(existing.session.activeGeographicProfileId, 'home-base-twin-cities');
});

// --- Correction 4: weather context from the active profile ------------------

test('weather context: the Home Base profile carries its own St. Paul coordinates and timezone', () => {
  const geo = buildGeographicProfile(config);
  assert.deepEqual(geo.weather, HOME_BASE_WEATHER_CONTEXT);
  assert.deepEqual(weatherContextForProfile(geo),
    { latitude: 44.9537, longitude: -93.09, timezone: 'America/Chicago' });
});

test('weather context: a profile uses its own declared context, never the Home Base values', () => {
  const own = { id: 'elsewhere', weather: { latitude: 43.07, longitude: -89.4, timezone: 'America/Chicago' } };
  assert.deepEqual(weatherContextForProfile(own), { latitude: 43.07, longitude: -89.4, timezone: 'America/Chicago' });
  const configWithWeather = JSON.parse(JSON.stringify(config));
  configWithWeather.weather = { latitude: 46.8, longitude: -100.8, timezone: 'America/Chicago' };
  assert.deepEqual(buildGeographicProfile(configWithWeather).weather,
    { latitude: 46.8, longitude: -100.8, timezone: 'America/Chicago' });
});

test('weather context: an incomplete profile context is no context, and gates the weather dependency', () => {
  assert.equal(weatherContextForProfile({ id: 'x', weather: null }), null);
  assert.equal(weatherContextForProfile({ id: 'x' }), null);
  assert.equal(weatherContextForProfile({ id: 'x', weather: { latitude: 44.9, longitude: -93.1 } }), null); // no timezone
  assert.equal(weatherContextForProfile({ id: 'x', weather: { latitude: '44.9', longitude: -93.1, timezone: 'America/Chicago' } }), null); // non-numeric
  assert.equal(isWeatherContextComplete({ latitude: 44.9, longitude: -93.1 }), false);
  assert.equal(isWeatherContextComplete({ latitude: 44.9, longitude: -93.1, timezone: 'America/Chicago' }), true);
  // Through the feature context: find-a-species loses exactly 'weather'.
  const registry = buildProfileRegistry(config);
  const session = createSessionState(registry);
  const ctx = buildFeatureContext({
    registry, session,
    providers: { speciesPool: [], userTargets: new Set(), weatherContext: weatherContextForProfile({ id: 'x', weather: null }) }
  });
  assert.deepEqual(missingDependencies(createFeatureRegistry().get('find-a-species'), ctx), ['weather']);
  // And area-map (no weather dependency) is unaffected.
  assert.deepEqual(missingDependencies(createFeatureRegistry().get('area-map'), ctx), []);
});

test('weather context: fetchWeather refuses an incomplete context instead of defaulting', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; throw new Error('must not be called'); };
  await assert.rejects(() => fetchWeather({ latitude: 44.95, longitude: -93.09 }, { fetchImpl }), /timezone/);
  await assert.rejects(() => fetchWeather({ timezone: 'America/Chicago' }, { fetchImpl }), /latitude and longitude/);
  await assert.rejects(() => fetchWeather(null, { fetchImpl }), /latitude and longitude/);
  assert.equal(calls, 0);
});
