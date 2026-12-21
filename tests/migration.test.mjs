/* Stage 1 profile migration: non-destructive and idempotent
 * (acceptance 6, 7, 8). Storage is a faithful stand-in; the migration
 * itself runs against the real data-layer code.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, loadDataModule, installFakeIndexedDB, installFakeLocalStorage } from './helpers.mjs';

const DB = 'twin-cities-unobserved';
const STORE = 'cache';
const config = await loadConfig();
const idb = installFakeIndexedDB();
const local = installFakeLocalStorage();
const data = await loadDataModule();
const completeSnapshot = () => ({
  refreshedAt: '2026-11-29T00:00:00.000Z',
  counties: [{ county: 'Ramsey', state: 'MN', place_id: 13467, key: 'Ramsey, MN' }],
  pool: [{ id: 101, taxon: { id: 101, rank: 'species', name: 'Test species' } }],
  recentFinds: [], diagnostics: { poolSize: 1 }
});

test('acceptance 6: existing cached data remains readable and untouched after migration', async () => {
  const cached = completeSnapshot();
  assert.equal(await data.writeCache(cached), true);
  const before = idb.peek(DB, STORE, data.CACHE_KEY);
  const result = await data.migrateProfiles(config);
  assert.equal(result.created, true);
  assert.equal(result.changed, true);
  assert.equal(result.persisted, true);
  const after = await data.readCache();
  assert.deepEqual(after, before, 'migration leaves the stored snapshot wrapper and payload unchanged');
  assert.deepEqual(idb.peek(DB, STORE, data.CACHE_KEY), before);
  const registry = await data.readProfileRegistry();
  assert.equal(registry.userProfile.inaturalistUserId, 9701310);
  assert.equal(registry.geographicProfiles.length, 1);
  assert.ok(registry.createdAt);
});

test('acceptance 8: running migration twice duplicates and damages nothing', async () => {
  const first = idb.peek(DB, STORE, data.PROFILES_KEY);
  const result = await data.migrateProfiles(config);
  assert.equal(result.created, false);
  assert.equal(result.changed, false);
  assert.deepEqual(idb.peek(DB, STORE, data.PROFILES_KEY), first);
});

test('acceptance 7: targets, theme, zoom, and the checkpoint record are preserved', async () => {
  assert.equal(await data.writeCache(completeSnapshot()), true);
  local.set('tcus-targets-v1', '[11,22]');
  local.set('tcus-theme', 'dark');
  local.set('tcus-zoom', '150');
  const checkpoint = { savedAt: 1760000000000, data: { fingerprint: 'keep-me', countyRows: {} } };
  idb.seed(DB, STORE, data.CHECKPOINT_KEY, checkpoint);
  await data.migrateProfiles(config);
  assert.equal(local.get('tcus-targets-v1'), '[11,22]');
  assert.equal(local.get('tcus-theme'), 'dark');
  assert.equal(local.get('tcus-zoom'), '150');
  assert.deepEqual(idb.peek(DB, STORE, data.CHECKPOINT_KEY), checkpoint);
  assert.deepEqual(
    idb.keys(DB, STORE).sort(),
    [data.CACHE_KEY, data.CHECKPOINT_KEY, data.PROFILES_KEY].sort()
  );
});

test('registry cache identity matches the data layer constants exactly', async () => {
  const registry = await data.readProfileRegistry();
  const geo = registry.geographicProfiles[0];
  assert.equal(geo.data.cacheKey, data.CACHE_KEY);
  assert.equal(geo.data.checkpointKey, data.CHECKPOINT_KEY);
  assert.equal(registry.userProfile.targets.storageKey, 'tcus-targets-v1');
  assert.notEqual(registry.userProfile.id, geo.id);
});

test('a drifted registry is repaired in place, keeping its original createdAt', async () => {
  const stored = idb.peek(DB, STORE, data.PROFILES_KEY);
  const createdAt = stored.createdAt;
  const tampered = JSON.parse(JSON.stringify(stored));
  tampered.userProfile.inaturalistUserId = 1;
  idb.seed(DB, STORE, data.PROFILES_KEY, tampered);
  const result = await data.migrateProfiles(config);
  assert.equal(result.created, false);
  assert.equal(result.changed, true);
  assert.equal(result.registry.createdAt, createdAt);
  assert.equal(result.registry.userProfile.inaturalistUserId, 9701310);
});

test('without IndexedDB the registry uses the localStorage fallback, like the data cache', async () => {
  const savedIndexedDB = globalThis.indexedDB;
  delete globalThis.indexedDB;
  try {
    local.clear();
    const fresh = await loadDataModule();
    const result = await fresh.migrateProfiles(config);
    assert.equal(result.persisted, true);
    const raw = local.get(fresh.PROFILES_KEY);
    assert.ok(raw, 'registry written to localStorage');
    assert.equal(JSON.parse(raw).userProfile.inaturalistUsername, 'ahoppe2025');
    const readBack = await fresh.readProfileRegistry();
    assert.equal(readBack.homeBaseId, 'home-base-twin-cities');
  } finally {
    globalThis.indexedDB = savedIndexedDB;
  }
});
