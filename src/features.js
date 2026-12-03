/* Twin Cities Unobserved Species Search — feature registry (Stage 2A)
 *
 * Features are independent modules, not logic embedded in the homepage or
 * the application shell. Each feature declares:
 *
 *   id           a stable identifier (never reused, never renamed)
 *   name         display name
 *   description  what the feature does
 *   dependencies the context/data it needs, named against the defined
 *                context interfaces below
 *   settings     its own default settings (overridable per user through
 *                the homepage layout configuration, see src/layout.js)
 *   surface      where the homepage shell presents the feature's entry
 *                point: 'tab' (a main tab), 'pill' (a header action), or
 *                null (no shell entry point).
 *   entryPoint   the feature's shell entry point and associated view:
 *                { label, views }. `label` is the entry point's text;
 *                `views` names the ids of the view elements the feature
 *                owns in the page (one for a pill feature; one or more
 *                for a tab feature - activating the tab shows exactly
 *                its views among the shell-managed tab views). In the
 *                page markup the entry-point element carries the generic
 *                attribute data-feature-entry="<feature id>" and view
 *                elements carry data-feature-view="<feature id>", so
 *                the shell (src/shell.js) discovers and manages them
 *                with no per-feature mapping anywhere.
 *
 * THE VIEW-IMPLEMENTATION DISTINCTION: the shell composes entry points
 * from this contract; it does not invent views. A feature that declares
 * a surface but no entryPoint has no view implementation, so the shell
 * presents NO entry point for it - a button that opens nothing would be
 * broken and misleading. Giving such a feature an entry point means
 * supplying its view markup/renderer and declaring entryPoint here;
 * neither step touches the shell or any other feature.
 *
 * Features receive user and geographic context only through the context
 * object built by buildFeatureContext(): a feature reads the User
 * Profile, the active Geographic Profile, the session, and named data
 * providers from there - it never reaches into another feature's module
 * or into storage directly.
 *
 * Registering a new feature is additive: registerFeature() adds it to the
 * registry without touching existing feature definitions, and the layout
 * layer decides where (or whether) it appears on a homepage.
 */

// The context interfaces a feature may depend on. 'user-profile' and
// 'geographic-profile' are the Stage 1 profile structures; 'session' is
// the session state; the rest are data providers the application shell
// supplies (the synced species pool, the user's saved targets, and the
// weather context for the active geographic profile).
export const FEATURE_DEPENDENCIES = [
  'user-profile',
  'geographic-profile',
  'session',
  'species-pool',
  'user-targets',
  'weather'
];

function validateFeature(feature) {
  if (!feature || typeof feature !== 'object') throw new Error('A feature must be an object');
  if (typeof feature.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(feature.id)) {
    throw new Error(`Feature id must be a stable kebab-case identifier, got: ${String(feature?.id)}`);
  }
  if (typeof feature.name !== 'string' || !feature.name.trim()) throw new Error(`Feature ${feature.id} needs a display name`);
  if (typeof feature.description !== 'string' || !feature.description.trim()) throw new Error(`Feature ${feature.id} needs a description`);
  const deps = feature.dependencies || [];
  if (!Array.isArray(deps)) throw new Error(`Feature ${feature.id} dependencies must be an array`);
  for (const dep of deps) {
    if (!FEATURE_DEPENDENCIES.includes(dep)) {
      throw new Error(`Feature ${feature.id} declares unknown dependency "${dep}"; known dependencies: ${FEATURE_DEPENDENCIES.join(', ')}`);
    }
  }
  if (feature.settings != null && (typeof feature.settings !== 'object' || Array.isArray(feature.settings))) {
    throw new Error(`Feature ${feature.id} settings must be an object`);
  }
  if (feature.surface != null && !['tab', 'pill'].includes(feature.surface)) {
    throw new Error(`Feature ${feature.id} surface must be 'tab' or 'pill' when declared, got: ${String(feature.surface)}`);
  }
  return {
    id: feature.id,
    name: feature.name,
    description: feature.description,
    dependencies: [...deps],
    settings: { ...(feature.settings || {}) },
    surface: feature.surface || null,
    entryPoint: validateEntryPoint(feature)
  };
}

// The entry-point half of the feature contract: the label the shell
// presents and the view element ids the feature owns. Absent (null)
// means the feature has no view implementation and the shell presents
// no entry point for it, however it is registered or enabled.
function validateEntryPoint(feature) {
  const ep = feature.entryPoint;
  if (ep == null) return null;
  if (typeof ep !== 'object' || Array.isArray(ep)) throw new Error(`Feature ${feature.id} entryPoint must be an object`);
  if (typeof ep.label !== 'string' || !ep.label.trim()) throw new Error(`Feature ${feature.id} entryPoint needs a label`);
  if (!Array.isArray(ep.views) || ep.views.length === 0) {
    throw new Error(`Feature ${feature.id} entryPoint needs a non-empty views array (the view element ids it owns)`);
  }
  const views = [...new Set(ep.views)];
  for (const view of views) {
    if (typeof view !== 'string' || !view.trim()) throw new Error(`Feature ${feature.id} entryPoint views must be non-empty strings`);
  }
  return { label: ep.label, views };
}

// A registry is a plain ordered structure; createFeatureRegistry() with
// no arguments yields the application's built-in features, in homepage
// order. Callers may pass additional feature definitions to build an
// extended registry (used by tests and by future stages).
export function createFeatureRegistry(extraFeatures = []) {
  const features = new Map();
  const registry = {
    register(feature) {
      const normalized = validateFeature(feature);
      if (features.has(normalized.id)) throw new Error(`Feature id already registered: ${normalized.id}`);
      features.set(normalized.id, normalized);
      return normalized;
    },
    get(id) { return features.get(id) || null; },
    has(id) { return features.has(id); },
    list() { return [...features.values()]; },
    ids() { return [...features.keys()] }
  };
  for (const feature of builtinFeatures()) registry.register(feature);
  for (const feature of extraFeatures) registry.register(feature);
  return registry;
}

// Register one feature on an existing registry. Existing features are
// never modified by registering another one.
export function registerFeature(registry, feature) {
  if (!registry || typeof registry.register !== 'function') throw new Error('registerFeature needs a feature registry');
  return registry.register(feature);
}

// The built-in features, in the established Twin Cities homepage order.
// The registry order IS the default homepage order: the shell arranges
// each container's entry points from it, so this order is what makes
// the header navigation bar read Home, Find a Species, Information,
// Map (owner-approved Phase 2 order, 2026-11-30: the four primary
// pages lead, in that exact order; it supersedes the same morning's
// earlier Home, Map, Find a species, Information order), and the
// species-list tab row read Unobserved, Speculative, Recently Found,
// Targets (Stage 2B.1, 2026-11-30: the Speculative tab joins the row
// in second position - its feature is registered directly after
// Unobserved so the default layout carries the approved tab order;
// Recently observed is renamed Recently Found, a label change only).
// Feature ids, surfaces, dependencies, settings, and view contracts
// are unchanged by the reorder. Entry labels have changed across the
// day's authorized changes: the Unobserved dashboard's ("Unobserved"
// -> "Home"); Find a species' ("Find a species" -> "Discover" in
// Phase 2, then back to "Find a Species" in Stage 2B.1 - display
// labels only throughout: the feature id, its stable name, and all
// of its logic are unchanged); and Recently observed's ("Recently
// observed" -> "Recently Found", Stage 2B.1, likewise a label only -
// the feature id stays recently-observed).
export function builtinFeatures() {
  return [
    {
      id: 'unobserved-species',
      name: 'Unobserved species',
      description: 'The eligible unobserved species pool for the active geographic profile, with search and filters.',
      dependencies: ['user-profile', 'geographic-profile', 'session', 'species-pool'],
      settings: {},
      surface: 'tab',
      entryPoint: { label: 'Home', views: ['list-view'] }
    },
    {
      // Stage 2B.1 category plumbing: the Speculative tab exists as a
      // presentation placeholder in this milestone - its view explains
      // that independent occurrence evidence is being developed, and
      // no species is qualified into it yet (population arrives with
      // the Independent Occurrence Qualification milestone). It
      // declares the same context dependencies as the other
      // species-list tabs, so it is gated exactly as they are (and
      // never presented on a blank installation).
      id: 'speculative-species',
      name: 'Speculative species',
      description: 'Species that may occur in the active geographic profile on independent occurrence evidence, with fewer than three Research Grade iNaturalist observations in the area. Populated by a later Stage 2B milestone; a placeholder in 2B.1.',
      dependencies: ['user-profile', 'geographic-profile', 'session', 'species-pool'],
      settings: {},
      surface: 'tab',
      entryPoint: { label: 'Speculative', views: ['speculative-view'] }
    },
    {
      id: 'find-a-species',
      name: 'Find a species',
      description: 'Observation-history-led species recommendations for the active geographic profile, with Day and Night modes and weather checks.',
      dependencies: ['user-profile', 'geographic-profile', 'session', 'species-pool', 'user-targets', 'weather'],
      settings: { defaultMode: 'day' },
      surface: 'pill',
      entryPoint: { label: 'Find a Species', views: ['find-view'] }
    },
    {
      id: 'information',
      name: 'Information',
      description: 'About the tool, how the pool is calculated, and the county colour key.',
      dependencies: ['geographic-profile'],
      settings: {},
      surface: 'pill',
      entryPoint: { label: 'Information', views: ['info-view'] }
    },
    {
      id: 'area-map',
      name: 'Map',
      description: 'Maps of the active geographic profile\'s area and county colours.',
      dependencies: ['geographic-profile'],
      settings: {},
      surface: 'pill',
      entryPoint: { label: 'Map', views: ['map-view'] }
    },
    {
      id: 'recently-observed',
      name: 'Recently Found',
      description: 'Species the user has newly observed, leaving the unobserved pool.',
      dependencies: ['user-profile', 'geographic-profile', 'species-pool'],
      settings: {},
      surface: 'tab',
      entryPoint: { label: 'Recently Found', views: ['recent-view'] }
    },
    {
      id: 'saved-targets',
      name: 'Targets',
      description: 'The user\'s saved species targets, shared across geographic profiles.',
      dependencies: ['user-profile', 'user-targets'],
      settings: {},
      surface: 'tab',
      // The Targets tab presents the shared list view (titled and
      // filtered for targets) together with its own targets section -
      // the established behavior of the existing homepage.
      entryPoint: { label: 'Targets', views: ['list-view', 'targets-view'] }
    }
  ];
}

// The defined interface through which a feature accesses user and
// geographic context. `providers` carries the data dependencies the shell
// supplies (species pool, targets, weather); a feature declares what it
// needs and reads only that. On a blank installation the user profile,
// geographic profile, and session are null and `blank` is true: features
// must not run in that state, and nothing here invents a substitute.
export function buildFeatureContext({ registry = null, session = null, providers = {} } = {}) {
  const userProfile = registry?.userProfile || null;
  const geographicProfiles = registry?.geographicProfiles || [];
  const activeGeographicProfile = session?.activeGeographicProfileId
    ? geographicProfiles.find(p => p.id === session.activeGeographicProfileId) || null
    : null;
  return {
    blank: !userProfile || !activeGeographicProfile,
    userProfile,
    geographicProfiles,
    activeGeographicProfile,
    session,
    providers
  };
}

// A weather context counts as provided only when it is COMPLETE for the
// active geographic profile: numeric coordinates AND a timezone, taken
// from the profile (see weatherContextForProfile in src/profiles.js). A
// profile without them has no weather context - the weather dependency
// is unmet and weather-dependent features are gated off, rather than
// being served another profile's weather.
export function isWeatherContextComplete(weatherContext) {
  return !!weatherContext
    && Number.isFinite(weatherContext.latitude)
    && Number.isFinite(weatherContext.longitude)
    && typeof weatherContext.timezone === 'string'
    && weatherContext.timezone.trim().length > 0;
}

// Which of a feature's declared dependencies a context actually provides.
// Used to keep a feature from running against a context that cannot serve
// it (for example any user-scoped feature on a blank installation).
export function missingDependencies(feature, context) {
  const available = {
    'user-profile': !!context?.userProfile,
    'geographic-profile': !!context?.activeGeographicProfile,
    'session': !!context?.session,
    'species-pool': Array.isArray(context?.providers?.speciesPool),
    'user-targets': context?.providers?.userTargets instanceof Set || Array.isArray(context?.providers?.userTargets),
    'weather': isWeatherContextComplete(context?.providers?.weatherContext)
  };
  return (feature?.dependencies || []).filter(dep => !available[dep]);
}
