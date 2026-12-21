/* Stage 2A architecture: feature registry, homepage layout configuration,
 * blank-slate initialization, geographic independence, and Stage 1
 * preservation (acceptance: profile/onboarding foundation + existing
 * functionality).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, loadDataModule, installFakeIndexedDB, installFakeLocalStorage } from './helpers.mjs';
import { createFeatureRegistry, registerFeature, buildFeatureContext, missingDependencies } from '../src/features.js';
import { buildDefaultLayout, validateLayout, enabledFeatures, featureSettings, isFeatureEnabled, LAYOUT_KEY } from '../src/layout.js';
import {
  buildProfileRegistry, createSessionState, createBlankInstallation, isBlankInstallation,
  createBlankSessionState, configDefinesInstallation, geographicDataKeys,
  globalHistoryDescriptor, switchGeographicProfile
} from '../src/profiles.js';

const DB = 'twin-cities-unobserved';
const STORE = 'cache';
const config = await loadConfig();
const completeSnapshot = id => ({
  refreshedAt: '2026-11-29T00:00:00.000Z',
  counties: [{ county: 'Ramsey', state: 'MN', place_id: 13467, key: 'Ramsey, MN' }],
  pool: [{ id, taxon: { id, rank: 'species', name: `Test species ${id}` } }],
  recentFinds: [], diagnostics: { poolSize: 1 }
});

test('feature registry: built-in features carry stable ids, names, descriptions, and declared dependencies', () => {
  const registry = createFeatureRegistry();
  const find = registry.get('find-a-species');
  assert.ok(find);
  assert.equal(find.name, 'Find a species');
  assert.ok(find.description.length > 0);
  assert.deepEqual(find.dependencies, ['user-profile', 'geographic-profile', 'session', 'species-pool', 'user-targets', 'weather']);
  assert.equal(find.settings.defaultMode, 'day');
  for (const id of ['unobserved-species', 'recently-observed', 'saved-targets', 'area-map', 'information']) {
    assert.ok(registry.has(id), id);
  }
});

test('feature registry: a new feature registers without modifying existing features', () => {
  const registry = createFeatureRegistry();
  const before = JSON.stringify(registry.get('find-a-species'));
  registerFeature(registry, { id: 'field-journal', name: 'Field journal', description: 'Notes.', dependencies: ['user-profile'], settings: { pageSize: 10 } });
  assert.ok(registry.has('field-journal'));
  assert.equal(JSON.stringify(registry.get('find-a-species')), before);
  assert.throws(() => registerFeature(registry, { id: 'field-journal', name: 'Dup', description: 'Dup.' }), /already registered/);
  assert.throws(() => registerFeature(registry, { id: 'bad-dep', name: 'Bad', description: 'Bad.', dependencies: ['telepathy'] }), /unknown dependency/);
});

test('feature context: configured installation resolves user and active geographic profile; blank resolves neither', () => {
  const registry = buildProfileRegistry(config);
  const session = createSessionState(registry);
  // Stage 2A corrections: a weather context is complete only with the
  // profile's coordinates AND timezone; the fixture now supplies both.
  const ctx = buildFeatureContext({ registry, session, providers: { speciesPool: [], userTargets: new Set(), weatherContext: { latitude: 44.95, longitude: -93.09, timezone: 'America/Chicago' } } });
  assert.equal(ctx.blank, false);
  assert.equal(ctx.userProfile.inaturalistUserId, 9701310);
  assert.equal(ctx.activeGeographicProfile.id, 'home-base-twin-cities');
  assert.deepEqual(missingDependencies(createFeatureRegistry().get('find-a-species'), ctx), []);

  const blankCtx = buildFeatureContext({ registry: createBlankInstallation(), session: createBlankSessionState(), providers: {} });
  assert.equal(blankCtx.blank, true);
  assert.equal(blankCtx.userProfile, null);
  assert.equal(blankCtx.activeGeographicProfile, null);
  const missing = missingDependencies(createFeatureRegistry().get('find-a-species'), blankCtx);
  assert.ok(missing.includes('user-profile') && missing.includes('geographic-profile') && missing.includes('species-pool'));
});

test('layout: the default layout represents the existing Twin Cities homepage, all features enabled in registry order', () => {
  const registry = createFeatureRegistry();
  const layout = buildDefaultLayout(registry);
  assert.equal(layout.key, LAYOUT_KEY);
  assert.equal(layout.owner, 'user-profile');
  assert.deepEqual(layout.features.map(f => f.featureId), registry.ids());
  assert.ok(layout.features.every(f => f.enabled));
  assert.deepEqual(layout.features.map(f => f.order), layout.features.map((_, i) => i));
  assert.deepEqual(enabledFeatures(layout, registry).map(f => f.id), registry.ids());
  assert.equal(featureSettings(layout, 'find-a-species', registry).defaultMode, 'day');
});

test('layout: validation drops unknown features, appends missing ones disabled, and merges settings', () => {
  const registry = createFeatureRegistry();
  const stored = {
    features: [
      { featureId: 'find-a-species', enabled: true, order: 0, settings: { defaultMode: 'night' } },
      { featureId: 'removed-feature', enabled: true, order: 1, settings: {} },
      { featureId: 'unobserved-species', enabled: false, order: 2, settings: {} }
    ]
  };
  const validated = validateLayout(stored, registry);
  assert.ok(!validated.features.some(f => f.featureId === 'removed-feature'));
  const appended = validated.features.find(f => f.featureId === 'area-map');
  assert.equal(appended.enabled, false);
  assert.equal(featureSettings(validated, 'find-a-species', registry).defaultMode, 'night');
  assert.equal(isFeatureEnabled(validated, 'unobserved-species'), false);
  assert.deepEqual(validated.features.map(f => f.order), validated.features.map((_, i) => i));
  assert.throws(() => validateLayout({ features: [{ featureId: 'a' }, { featureId: 'a' }] }, registry), /Duplicate/);
});

test('blank slate: a blank installation has no user, no geographic profile, and an explicit onboarding model', () => {
  const blank = createBlankInstallation();
  assert.ok(isBlankInstallation(blank));
  assert.equal(blank.userProfile, null);
  assert.deepEqual(blank.geographicProfiles, []);
  assert.equal(blank.homeBaseId, null);
  assert.equal(blank.onboarding.status, 'not-started');
  assert.deepEqual(blank.onboarding.steps, ['user-identity', 'home-base']);
  const session = createBlankSessionState();
  assert.equal(session.userProfileId, null);
  assert.equal(session.activeGeographicProfileId, null);
  assert.equal(session.onboardingRequired, true);
  assert.equal(configDefinesInstallation(config), true);
  assert.equal(configDefinesInstallation({}), false);
  assert.equal(configDefinesInstallation({ data_subject: { inaturalist_login: 'x', inaturalist_user_id: 1 } }), false);
});

test('geographic independence: switching profiles keeps the user and the global history descriptor identical', () => {
  const registry = buildProfileRegistry(config);
  const travel = { ...registry.geographicProfiles[0], id: 'travel-site-test', name: 'Travel Site - Test', type: 'travel-site' };
  const multi = { ...registry, geographicProfiles: [registry.geographicProfiles[0], travel] };
  const session = createSessionState(multi);
  const historyBefore = globalHistoryDescriptor(multi);
  const switched = switchGeographicProfile(session, multi, 'travel-site-test');
  assert.equal(switched.userProfileId, session.userProfileId);
  assert.equal(switched.homeBaseId, session.homeBaseId);
  assert.equal(switched.activeGeographicProfileId, 'travel-site-test');
  assert.deepEqual(globalHistoryDescriptor(multi), historyBefore);
  assert.throws(() => switchGeographicProfile(session, multi, 'no-such-profile'), /Unknown geographic profile/);
});

test('geographic independence: cache identity is legacy for Home Base and distinct per other profile', () => {
  const registry = buildProfileRegistry(config);
  const home = registry.geographicProfiles[0];
  assert.deepEqual(geographicDataKeys(home), { cacheKey: 'tcus-data-v1', checkpointKey: 'tcus-checkpoint-v1' });
  const other = geographicDataKeys({ id: 'travel-site-test' });
  assert.notEqual(other.cacheKey, 'tcus-data-v1');
  assert.notEqual(other.checkpointKey, 'tcus-checkpoint-v1');
  assert.ok(other.cacheKey.includes('travel-site-test'));
});

test('Stage 1 preservation: the checkpoint fingerprint reflects the approved backfill and checkpoint version', async () => {
  const data = await loadDataModule();
  const counties = config.area.counties.map(c => `${c.county}, ${c.state}:${c.place_id}`).join('|');
  // Version 6 records bounded fields and page-progress checkpoints;
  // the seven-day baseline replaces the retired fixed calendar date.
  const expected = [6, 9701310, 3, 7, counties].join('::');
  assert.equal(data.checkpointFingerprint(config, 9701310), expected);
});

test('initialization: an existing config takes the existing-installation path and preserves Stage 1 records', async () => {
  const idb = installFakeIndexedDB();
  installFakeLocalStorage();
  const data = await loadDataModule();
  const cached = completeSnapshot(7);
  assert.equal(await data.writeCache(cached), true);
  const storedCache = idb.peek(DB, STORE, data.CACHE_KEY);
  const checkpoint = { savedAt: 1760000000000, data: { fingerprint: 'keep-me' } };
  idb.seed(DB, STORE, data.CHECKPOINT_KEY, checkpoint);
  const result = await data.initializeInstallation(config);
  assert.equal(result.state, 'existing');
  assert.equal(result.blank, false);
  assert.equal(result.registry.userProfile.inaturalistUserId, 9701310);
  assert.equal(result.session.activeGeographicProfileId, 'home-base-twin-cities');
  assert.deepEqual(await data.readCache(), storedCache);
  assert.deepEqual(idb.peek(DB, STORE, data.CHECKPOINT_KEY), checkpoint);
});

test('initialization: a config with no user and no area initializes blank and writes nothing', async () => {
  const idb = installFakeIndexedDB();
  installFakeLocalStorage();
  const data = await loadDataModule();
  const result = await data.initializeInstallation({});
  assert.equal(result.state, 'blank');
  assert.equal(result.blank, true);
  assert.equal(result.registry, null);
  assert.equal(result.installation.userProfile, null);
  assert.equal(result.session.onboardingRequired, true);
  assert.deepEqual(idb.keys(DB, STORE), []);
});

test('layout persistence: ensure writes the default once, preserves other records, and round-trips changes', async () => {
  const idb = installFakeIndexedDB();
  const local = installFakeLocalStorage();
  const data = await loadDataModule();
  assert.equal(await data.writeCache(completeSnapshot(8)), true);
  const storedCache = idb.peek(DB, STORE, data.CACHE_KEY);
  local.set('tcus-targets-v1', '[5]');
  const first = await data.ensureLayoutConfig();
  assert.equal(first.created, true);
  assert.equal(first.persisted, true);
  const second = await data.ensureLayoutConfig();
  assert.equal(second.created, false);
  assert.deepEqual(second.layout, first.layout);
  const modified = { ...first.layout, features: first.layout.features.map(f => f.featureId === 'find-a-species' ? { ...f, enabled: false } : f) };
  const saved = await data.saveLayoutConfig(modified);
  assert.equal(saved.persisted, true);
  const readBack = await data.readLayoutConfig();
  assert.equal(readBack.features.find(f => f.featureId === 'find-a-species').enabled, false);
  // Layout work touched only its own key plus the pre-existing data cache.
  assert.deepEqual(idb.keys(DB, STORE).sort(), [data.CACHE_KEY, data.LAYOUT_KEY].sort());
  assert.equal(local.get('tcus-targets-v1'), '[5]');
  assert.deepEqual(await data.readCache(), storedCache);
});
