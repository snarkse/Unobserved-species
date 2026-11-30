/* Twin Cities Unobserved Species Search — profile foundation (Stage 1)
 *
 * Three foundational concepts live here:
 *
 *   User Profile        — who the observer is. It follows the user between
 *                         geographic locations: iNaturalist identity, global
 *                         observation-history ownership, preferences, and
 *                         the shared targets list.
 *   Geographic Profile  — one independently configured search area: a Home
 *                         Base now, a Travel Site in a later stage. It owns
 *                         its county configuration and its cache identity.
 *   Session State       — which geographic profile is active in this
 *                         session. A fresh session always starts on the
 *                         user's permanent Home Base; Stage 1 has no
 *                         switching controls.
 *
 * This module is pure: it builds profile structures from the loaded
 * data/config.json and touches no storage, DOM, or network. Persistence of
 * the profile registry lives in src/data.js (migrateProfiles), next to the
 * existing cache code, so IndexedDB access stays in one place.
 */

// Storage key for the profile registry record. It lives in the same
// IndexedDB 'cache' store (with the same localStorage fallback) as the
// existing data cache, and is versioned independently of the data cache
// and checkpoint keys.
export const PROFILES_KEY = 'tcus-profiles-v1';

// Version of the profile metadata migration. Bump when the registry shape
// changes; migrateProfiles in data.js then upgrades older records in
// place without touching the data cache, checkpoint, targets, or
// appearance preferences.
export const PROFILE_MIGRATION_VERSION = 1;

// The existing installation's storage identity, recorded in the Home Base
// geographic profile so future profiles can mint their own keys from the
// same pattern. The test suite asserts these literals against data.js's
// exported CACHE_KEY / CHECKPOINT_KEY, so the registry cannot silently
// drift from the keys the data layer actually uses.
export const HOME_BASE_CACHE_KEY = 'tcus-data-v1';
export const HOME_BASE_CHECKPOINT_KEY = 'tcus-checkpoint-v1';

// The Twin Cities Home Base's declared weather context: the St. Paul
// coordinates and America/Chicago timezone the application's weather
// features have always used for this profile. Stage 2A corrections moved
// them onto the Geographic Profile itself, so weather consumers read the
// ACTIVE profile's context (see weatherContextForProfile below) instead
// of consulting a global constant. These values belong to this profile
// only: no other profile inherits them, and a profile that declares no
// complete weather context has none (its weather-dependent features are
// gated off, never silently served St. Paul weather).
export const HOME_BASE_WEATHER_CONTEXT = { latitude: 44.9537, longitude: -93.09, timezone: 'America/Chicago' };

// A complete weather context carried by a config or profile: numeric
// latitude and longitude plus a nonblank IANA timezone. Anything less is
// not a weather context at all.
function completeWeatherContext(candidate) {
  if (!candidate || typeof candidate !== 'object') return null;
  const { latitude, longitude, timezone } = candidate;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (typeof timezone !== 'string' || !timezone.trim()) return null;
  return { latitude, longitude, timezone: timezone.trim() };
}

// The weather context a config declares for its geographic profile, if
// it declares a complete one: config.weather, or config.centre carrying
// numeric latitude/longitude and a timezone.
function declaredWeatherContext(config) {
  return completeWeatherContext(config?.weather)
    || completeWeatherContext(config?.centre)
    || null;
}

// The active geographic profile's weather context, or null when the
// profile declares none. This is the ONLY way weather consumers obtain
// coordinates and timezone: from the profile, never from a fallback to
// the Home Base's values.
export function weatherContextForProfile(geographicProfile) {
  return completeWeatherContext(geographicProfile?.weather);
}
export const TARGETS_STORAGE_KEY = 'tcus-targets-v1';
export const PROFILE_DATABASE_NAME = 'twin-cities-unobserved';

function subjectFrom(config) {
  const subject = config?.data_subject || {};
  const username = typeof subject.inaturalist_login === 'string' ? subject.inaturalist_login.trim() : '';
  // Strict about input types: the ID must arrive as a number, or as a
  // string of digits only (a JSON numeric string). Anything else -
  // booleans, arrays, objects, null - is rejected rather than coerced,
  // so values such as true or [1] can never become the valid ID 1.
  const rawId = subject.inaturalist_user_id;
  const userId = typeof rawId === 'number' ? rawId
    : typeof rawId === 'string' && /^[0-9]+$/.test(rawId.trim()) ? Number(rawId.trim())
    : NaN;
  if (!username || !Number.isSafeInteger(userId) || userId <= 0) {
    throw new Error('data/config.json data_subject must provide inaturalist_login (a nonblank username) and inaturalist_user_id (a positive integer)');
  }
  return { username, userId };
}

// The User Profile: identity and everything that follows the user between
// geographic profiles. Initialized from the authoritative values already
// in data/config.json (data_subject). No setup interface exists yet.
export function buildUserProfile(config) {
  const { username, userId } = subjectFrom(config);
  return {
    id: `user-${username}`,
    kind: 'user-profile',
    inaturalistUsername: username,
    inaturalistUserId: userId,
    // The user's observation history belongs to the user, not to any one
    // geographic profile: the global observed-species set used for the
    // exclusion is computed from this identity wherever the user searches.
    observationHistory: { owner: 'user-profile', scope: 'global', followsUser: true },
    preferences: {
      // Current behaviour is the Global mode (global observer exclusion).
      // 'local' is reserved for the future Global/Local toggle; nothing in
      // Stage 1 reads this preference to change any result set.
      mode: 'global',
      supportedModes: ['global', 'local']
    },
    // Targets/favorites are user-level and shared across geographic
    // profiles. They keep their existing storage key in Stage 1.
    targets: { owner: 'user-profile', sharedAcrossProfiles: true, storageKey: TARGETS_STORAGE_KEY }
  };
}

// The Geographic Profile for the one existing installation: the Twin
// Cities Home Base. County configuration is the existing authoritative
// config, carried unaltered.
export function buildGeographicProfile(config) {
  const counties = config?.area?.counties;
  if (!Array.isArray(counties) || counties.length === 0) {
    throw new Error('data/config.json area.counties must list the profile counties');
  }
  const centre = config.centre || {};
  return {
    id: 'home-base-twin-cities',
    kind: 'geographic-profile',
    name: 'Home Base - Twin Cities',
    type: 'home-base',
    centre: {
      city: centre.city ?? null,
      county: centre.county ?? null,
      state: centre.state ?? null,
      // data/config.json carries no coordinates for the centre and none
      // are invented here; a later stage may add them to the config.
      coordinates: null
    },
    counties,
    countyCount: counties.length,
    // This profile's weather context (Stage 2A corrections): the
    // config's own declared context when it carries one, otherwise this
    // Home Base's established St. Paul context above. Stored on the
    // profile so the weather interface always reads the active
    // profile's coordinates and timezone.
    weather: declaredWeatherContext(config) || { ...HOME_BASE_WEATHER_CONTEXT },
    presentation: {
      countyColorsSource: 'data/county_colors.json',
      ecosystemTags: config.ecosystem_tags || {}
    },
    // Geographic data ownership and cache identity: this profile's
    // observation cache and sync checkpoint live under these keys,
    // distinct from user-level data such as targets.
    data: {
      owner: 'geographic-profile',
      databaseName: PROFILE_DATABASE_NAME,
      storeName: 'cache',
      cacheKey: HOME_BASE_CACHE_KEY,
      checkpointKey: HOME_BASE_CHECKPOINT_KEY
    }
  };
}

// The full registry persisted by the Stage 1 migration: one user profile
// and exactly one geographic profile, the Twin Cities Home Base.
export function buildProfileRegistry(config) {
  const userProfile = buildUserProfile(config);
  const homeBase = buildGeographicProfile(config);
  return {
    key: PROFILES_KEY,
    migrationVersion: PROFILE_MIGRATION_VERSION,
    userProfile,
    geographicProfiles: [homeBase],
    homeBaseId: homeBase.id
  };
}

// A fresh session always initializes its active geographic profile to the
// user's permanent Home Base. A future stage may start a session on a
// Travel Site instead, without changing the user's identity or global
// observation history; no switching controls exist in Stage 1.
export function createSessionState(registry) {
  if (!registry?.userProfile?.id || !registry?.homeBaseId) {
    throw new Error('createSessionState needs a profile registry with a user profile and a Home Base');
  }
  return {
    userProfileId: registry.userProfile.id,
    homeBaseId: registry.homeBaseId,
    activeGeographicProfileId: registry.homeBaseId
  };
}

// --- Stage 2A: blank-slate installation pathway ---------------------------
// The structures above describe a configured installation. Stage 2A adds
// the underlying model for an installation that has NOT been configured:
// no user identity and no geographic profile yet. A blank installation is
// a real, representable state - it is never silently "repaired" by
// inventing a user or an area, and nothing in it is persisted as if it
// were a configured profile. The visual onboarding experience that fills
// it in is a later stage; this stage provides the data model, the
// initialization pathway (see initializeInstallation in src/data.js), and
// the onboarding step list that pathway will walk.

// The onboarding steps a blank installation must complete before it
// becomes a configured installation, in order. Architecture only: no
// interface collects them in Stage 2A.
export const ONBOARDING_STEPS = ['user-identity', 'home-base'];

export function createBlankInstallation() {
  return {
    key: PROFILES_KEY,
    migrationVersion: PROFILE_MIGRATION_VERSION,
    state: 'blank',
    userProfile: null,
    geographicProfiles: [],
    homeBaseId: null,
    onboarding: { status: 'not-started', steps: [...ONBOARDING_STEPS], completedSteps: [] }
  };
}

export function isBlankInstallation(installation) {
  return !!installation && installation.userProfile == null
    && Array.isArray(installation.geographicProfiles) && installation.geographicProfiles.length === 0
    && installation.homeBaseId == null;
}

// A session for a blank installation: no user, no active geographic
// profile, and an explicit flag that onboarding is required before any
// user- or area-scoped feature can run.
export function createBlankSessionState() {
  return {
    userProfileId: null,
    homeBaseId: null,
    activeGeographicProfileId: null,
    onboardingRequired: true
  };
}

// True when a config carries everything a configured installation needs:
// a valid data subject and at least one county. Used by the Stage 2A
// initialization pathway to choose between the existing-installation path
// and the blank-slate path. Pure inspection - it builds nothing.
export function configDefinesInstallation(config) {
  try {
    buildProfileRegistry(config);
    return true;
  } catch {
    return false;
  }
}

// --- Stage 2A: geographic independence and profile switching --------------
// The Stage 1 report (section 7) recorded the requirement that global
// observed-species history belongs to the User Profile and is shared
// across geographic profiles, while each geographic profile's datasets,
// checkpoints, and caches stay independent. These helpers make that
// ownership explicit at the profile/session level.
//
// DEFERRED (Stage 2A corrections): multi-profile DATA switching is not
// operational in this stage. The data layer (src/data.js) still binds
// every cache and checkpoint operation to the existing installation's
// keys (the Twin Cities Home Base identity); geographicDataKeys below
// defines the key identity a future stage will wire through, and
// switchGeographicProfile changes session state only - it does not
// redirect any data read, write, or refresh. Exactly one geographic
// profile is operational. See the matching note in src/data.js and
// STAGE-2A-CORRECTIONS-REPORT.md.

// The cache identity for one geographic profile. The existing Twin
// Cities Home Base keeps its legacy keys exactly (existing checkpoints
// and caches stay valid); any other profile mints distinct keys from the
// same pattern, so one profile's data can never overwrite another's.
// Identity definition only (see DEFERRED note above): the data layer
// does not yet key its operations off this.
export function geographicDataKeys(geographicProfile) {
  if (!geographicProfile?.id) throw new Error('geographicDataKeys needs a geographic profile with an id');
  if (geographicProfile.id === 'home-base-twin-cities') {
    return { cacheKey: HOME_BASE_CACHE_KEY, checkpointKey: HOME_BASE_CHECKPOINT_KEY };
  }
  return {
    cacheKey: `tcus-data-${geographicProfile.id}-v1`,
    checkpointKey: `tcus-checkpoint-${geographicProfile.id}-v1`
  };
}

// The user's global observation history, described as user-level data:
// one shared history, owned by the User Profile, independent of whichever
// geographic profile is active. Switching profiles returns a session
// whose history descriptor is unchanged.
export function globalHistoryDescriptor(registry) {
  const user = registry?.userProfile;
  if (!user?.id) throw new Error('globalHistoryDescriptor needs a registry with a user profile');
  return {
    owner: 'user-profile',
    userProfileId: user.id,
    scope: 'global',
    sharedAcrossProfiles: true,
    followsUser: true
  };
}

// Switch the session's active geographic profile. The user identity and
// the global history descriptor are untouched by construction: the new
// session carries the same userProfileId and homeBaseId, and only the
// active profile changes. No data is copied, moved, or duplicated.
// Session-level only (see DEFERRED note above): no data operation in
// this stage follows the switch, and no switching interface exists.
export function switchGeographicProfile(session, registry, geographicProfileId) {
  if (!registry?.userProfile?.id) throw new Error('switchGeographicProfile needs a configured installation (a registry with a user profile)');
  const target = (registry.geographicProfiles || []).find(p => p.id === geographicProfileId);
  if (!target) throw new Error(`Unknown geographic profile: ${geographicProfileId}`);
  if (!session || session.userProfileId !== registry.userProfile.id) {
    throw new Error('switchGeographicProfile needs a session belonging to this registry\'s user');
  }
  return {
    userProfileId: session.userProfileId,
    homeBaseId: registry.homeBaseId,
    activeGeographicProfileId: target.id
  };
}
