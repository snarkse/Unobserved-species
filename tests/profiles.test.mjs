/* Stage 1 profile foundation: User Profile, Geographic Profile, Session
 * State. Covers acceptance tests 1-4 and the registry's ownership split.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUserProfile, buildGeographicProfile, buildProfileRegistry, createSessionState,
  PROFILES_KEY, PROFILE_MIGRATION_VERSION, TARGETS_STORAGE_KEY
} from '../src/profiles.js';
import { loadConfig } from './helpers.mjs';

const config = await loadConfig();

test('acceptance 2: User Profile resolves to ahoppe2025 and user ID 9701310', () => {
  const user = buildUserProfile(config);
  assert.equal(user.inaturalistUsername, 'ahoppe2025');
  assert.equal(user.inaturalistUserId, 9701310);
  assert.equal(user.kind, 'user-profile');
});

test('user profile carries history ownership, mode preference placeholder, and shared targets', () => {
  const user = buildUserProfile(config);
  assert.equal(user.observationHistory.owner, 'user-profile');
  assert.equal(user.observationHistory.scope, 'global');
  assert.equal(user.observationHistory.followsUser, true);
  // Stage 1 behaviour is the Global mode; 'local' is only a reserved
  // preference value for the future Global/Local toggle.
  assert.equal(user.preferences.mode, 'global');
  assert.deepEqual(user.preferences.supportedModes, ['global', 'local']);
  assert.equal(user.targets.owner, 'user-profile');
  assert.equal(user.targets.sharedAcrossProfiles, true);
  assert.equal(user.targets.storageKey, TARGETS_STORAGE_KEY);
  assert.equal(user.targets.storageKey, 'tcus-targets-v1');
});

test('acceptance 1: Home Base profile contains exactly the existing 35 counties, unaltered', () => {
  const geo = buildGeographicProfile(config);
  assert.equal(geo.type, 'home-base');
  assert.equal(geo.countyCount, 35);
  assert.equal(geo.counties.length, 35);
  assert.deepEqual(geo.counties, config.area.counties);
  // The place IDs are exactly the authoritative set recorded in the
  // config's own 2026-11-28 pool test block, in order.
  assert.deepEqual(geo.counties.map(c => c.place_id), config['pool_test_2026-11-28'].places);
});

test('geographic profile centre invents no coordinates the config does not carry', () => {
  const geo = buildGeographicProfile(config);
  assert.deepEqual(geo.centre, { city: 'St. Paul', county: 'Ramsey', state: 'MN', coordinates: null });
  assert.equal(geo.presentation.countyColorsSource, 'data/county_colors.json');
  assert.deepEqual(geo.presentation.ecosystemTags, config.ecosystem_tags);
});

test('geographic data ownership is distinct from user-level ownership', () => {
  const geo = buildGeographicProfile(config);
  assert.equal(geo.data.owner, 'geographic-profile');
  assert.equal(geo.data.databaseName, 'twin-cities-unobserved');
  assert.equal(geo.data.storeName, 'cache');
  assert.equal(geo.data.cacheKey, 'tcus-data-v1');
  assert.equal(geo.data.checkpointKey, 'tcus-checkpoint-v1');
});

test('acceptance 3: User Profile and Geographic Profile have distinct stable identifiers', () => {
  const a = buildProfileRegistry(config);
  const b = buildProfileRegistry(config);
  assert.notEqual(a.userProfile.id, a.geographicProfiles[0].id);
  assert.equal(a.userProfile.id, b.userProfile.id);
  assert.equal(a.geographicProfiles[0].id, b.geographicProfiles[0].id);
  assert.deepEqual(a, b);
});

test('registry shape: one user, exactly one geographic profile, versioned key', () => {
  const registry = buildProfileRegistry(config);
  assert.equal(registry.key, PROFILES_KEY);
  assert.equal(registry.key, 'tcus-profiles-v1');
  assert.equal(registry.migrationVersion, PROFILE_MIGRATION_VERSION);
  assert.equal(registry.geographicProfiles.length, 1);
  assert.equal(registry.homeBaseId, registry.geographicProfiles[0].id);
  assert.equal(registry.geographicProfiles[0].name, 'Home Base - Twin Cities');
});

test('acceptance 4: a fresh session initializes to Home Base', () => {
  const registry = buildProfileRegistry(config);
  const session = createSessionState(registry);
  assert.equal(session.activeGeographicProfileId, registry.homeBaseId);
  assert.equal(session.activeGeographicProfileId, registry.geographicProfiles[0].id);
  assert.equal(session.userProfileId, registry.userProfile.id);
  assert.equal(session.homeBaseId, registry.homeBaseId);
});

test('building a user profile from a config without identity fails loudly', () => {
  assert.throws(() => buildUserProfile({}), /inaturalist_login/);
  assert.throws(() => buildUserProfile({ data_subject: { inaturalist_login: 'x' } }), /inaturalist_login/);
});

/* Identity validation (Stage 1 review correction): the iNaturalist user ID
 * must be a positive safe integer and the username a nonblank string. */
const configWithSubject = (data_subject) => ({ data_subject });

test('identity validation: valid positive integer ID and nonblank username pass', () => {
  const user = buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: 9701310 }));
  assert.equal(user.inaturalistUsername, 'ahoppe2025');
  assert.equal(user.inaturalistUserId, 9701310);
});

test('identity validation: a whitespace-padded username is trimmed and accepted', () => {
  const user = buildUserProfile(configWithSubject({ inaturalist_login: '  ahoppe2025  ', inaturalist_user_id: 9701310 }));
  assert.equal(user.inaturalistUsername, 'ahoppe2025');
  assert.equal(user.id, 'user-ahoppe2025');
});

test('identity validation: ID of 0 is rejected', () => {
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: 0 })), /positive integer/);
});

test('identity validation: negative IDs are rejected', () => {
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: -1 })), /positive integer/);
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: -9701310 })), /positive integer/);
});

test('identity validation: decimal IDs are rejected', () => {
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: 9701310.5 })), /positive integer/);
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: 0.5 })), /positive integer/);
});

test('identity validation: non-numeric IDs are rejected', () => {
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: 'not-a-number' })), /positive integer/);
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: NaN })), /positive integer/);
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: undefined })), /positive integer/);
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: Infinity })), /positive integer/);
});

test('identity validation: blank or whitespace-only usernames are rejected', () => {
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: '', inaturalist_user_id: 9701310 })), /nonblank username/);
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: '   ', inaturalist_user_id: 9701310 })), /nonblank username/);
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: ' \t\n ', inaturalist_user_id: 9701310 })), /nonblank username/);
});

/* Identity validation, strict input types (final Stage 1 correction):
 * the ID must be a number or a digits-only numeric string; other types
 * are rejected rather than coerced. */
test('identity validation: boolean IDs are rejected, never coerced to 1 or 0', () => {
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: true })), /positive integer/);
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: false })), /positive integer/);
});

test('identity validation: array IDs are rejected, never coerced', () => {
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: [1] })), /positive integer/);
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: [9701310] })), /positive integer/);
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: [] })), /positive integer/);
});

test('identity validation: object IDs are rejected', () => {
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: {} })), /positive integer/);
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: { value: 9701310 } })), /positive integer/);
});

test('identity validation: null ID is rejected', () => {
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: null })), /positive integer/);
});

test('identity validation: a digits-only numeric string ID is accepted and stored as a number', () => {
  const user = buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: '9701310' }));
  assert.equal(user.inaturalistUserId, 9701310);
  assert.equal(typeof user.inaturalistUserId, 'number');
});

test('identity validation: decimal and unsafe numeric strings are rejected', () => {
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: '9701310.5' })), /positive integer/);
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: '9007199254740993' })), /positive integer/);
  assert.throws(() => buildUserProfile(configWithSubject({ inaturalist_login: 'ahoppe2025', inaturalist_user_id: 9007199254740993 })), /positive integer/);
});
