# Stage 2A Report - Architecture + Core Find a Species

Date: 2026-11-29 (America/New_York). Scope: spec Part V, steps 1-12.
Local working copy only. No deploy, no git push/fetch, no GitHub writes.
Stage 1 ZIP (`~/workspace/unobserved-species-stage1.zip`) preserved
untouched; md5 re-verified after this work:
`43f2d7a2844ab332f57a2ac1763f94a1` (unchanged).

## Test results (exact)

Full suite: **78 of 78 tests pass, 0 fail** (`node --test tests/*.test.mjs`).

- Stage 1 suite: 49 of 49 pass (unchanged files: profiles, pool, api,
  migration, refresh test files).
- New Stage 2A tests: 29 of 29 pass
  - `tests/stage2-architecture.test.mjs`: 12 tests (feature registry,
    feature context, layout defaults/validation, blank slate,
    geographic independence x2, fingerprint byte-identity,
    initialization existing/blank, layout persistence).
  - `tests/find-a-species.test.mjs`: 17 tests (Method A factors,
    ordinal ranking, single-county collapse, diversity cap, pool
    eligibility, day/night separation, weather invalidation + advance,
    wind/cold, fungi dry/wet, moonlight contextual, weather
    unavailable, target neutrality, most promising county,
    exploratory alternative, cache rules, weather summary, moon
    phase, supporting evidence).

All changed/new JavaScript files pass `node --check`.

## Changed and new files

New modules (all pure, dependency-light, individually testable):

- `src/features.js` - feature registry. `createFeatureRegistry`,
  `registerFeature` (validates stable kebab-case id, name,
  description, dependencies drawn only from the known dependency
  list, settings object; duplicate ids throw), `buildFeatureContext`
  (the defined interface through which features receive user
  profile, geographic profiles, session, and data providers),
  `missingDependencies`. Built-in features in current homepage
  order: `unobserved-species`, `recently-observed`, `saved-targets`,
  `find-a-species` (dependencies: user-profile, geographic-profile,
  session, species-pool, user-targets, weather; setting
  `defaultMode: 'day'`), `area-map`, `information`.
- `src/layout.js` - homepage layout configuration (pure).
  `LAYOUT_KEY = 'tcus-layout-v1'`. `buildDefaultLayout` represents
  the current Twin Cities homepage exactly: every registered
  feature enabled, in registry order. `validateLayout` drops
  unknown features, appends missing registered features DISABLED
  (so a new feature never silently appears on an existing user's
  homepage), merges per-feature settings over registry defaults,
  re-sequences order, and throws on duplicates/non-array input.
- `src/find-a-species.js` - the Find a Species engine (see below).

Extended (existing exports and behavior untouched):

- `src/profiles.js` - blank-slate and independence helpers added:
  `ONBOARDING_STEPS = ['user-identity','home-base']`,
  `createBlankInstallation()` (state 'blank', null user, no
  geographic profiles, onboarding not-started),
  `isBlankInstallation()`, `createBlankSessionState()` (all ids
  null, `onboardingRequired: true`), `configDefinesInstallation()`
  (true iff the existing Stage 1 registry build succeeds, so the
  configured path is decided by the same validation as Stage 1),
  `geographicDataKeys(profile)` (Home Base returns the legacy
  `tcus-data-v1` / `tcus-checkpoint-v1` keys; any other profile
  mints `tcus-data-<id>-v1` / `tcus-checkpoint-<id>-v1`),
  `globalHistoryDescriptor(registry)` (user-owned, shared),
  `switchGeographicProfile(session, registry, id)` (user id and
  home base id carried over unchanged; throws on unknown profile,
  blank registry, or a session belonging to another user).
- `src/data.js` - generic record read/write added alongside the
  existing cache/checkpoint/profile records; `readLayoutConfig`,
  `ensureLayoutConfig` (writes the default layout only when
  absent; an invalid stored layout falls back to the default in
  memory without overwriting), `saveLayoutConfig`,
  `readFindCache(key)` / `writeFindCache(key, cache)`, and
  `initializeInstallation(config)` - the single startup decision:
  a config that defines an installation takes the exact Stage 1
  path (`migrateProfiles` + session on Home Base, state
  'existing'); any other config returns a blank installation and
  blank session and writes NOTHING. `LAYOUT_KEY` re-exported.
  Layout and find-cache records use their own keys precisely so
  the Stage 1 migration test's exact store key-set assertion
  ([cache, checkpoint, profiles]) stays green; `ensureLayoutConfig`
  is never called by `migrateProfiles`.

Wiring and presentation:

- `src/app.js` - startup now calls `initializeInstallation` +
  `ensureLayoutConfig`; the Find view is wired end to end
  (`computeFind`, `openFind`, `renderFind`, Day/Night mode switch,
  "Find a more likely species" advance, click delegation); the
  `#find-button` is hidden when the layout disables the
  find-a-species feature; a successful sync marks the find cache
  stale so the next open recomputes against the new pool;
  starring/unstarring a target re-renders the find view so the
  "Your target" indicator stays current. Weather context comes
  from `activeWeatherContext()`.
- `index.html` - "Find a species" header pill and a `#find-view`
  section (back button + content container).
- `styles.css` - appended Stage 2A find-view rules only (modes,
  spotlight, taxonomy/target pills, factor line, verdict states
  good/warn/bad/ok + chips, notes, evidence/weather panels,
  alternatives). No existing rules modified.

New tests: `tests/stage2-architecture.test.mjs`,
`tests/find-a-species.test.mjs` (above).

## Find a Species - how each spec point is met

- Method A, ordinal only: `rankCandidates` sorts lexicographically
  by (1) current-month county breadth (counties with a
  current-month RG count above zero, pooled across years), (2)
  recent activity (trailing-30-day RG count), (3) historical
  current-month strength (total current-month RG, all years). No
  composite score exists anywhere. The approved factor wording is
  stored verbatim in `RECENT_ACTIVITY_FACTOR_LABEL` and shown in
  the UI. Calendar months are America/Chicago
  (`chicagoMonthNumber`, `chicagoDateKey` via Intl). Single-county
  collapse: when the active geographic profile has one county,
  the breadth key is skipped (`singleCounty` option). Eligibility
  is structural: ranking only ever receives the existing synced
  pool (globally unobserved by the user, at least 3 RG in area);
  a test drives the real `buildPool` and confirms a 2-RG species
  and a globally observed species can never be recommended. The
  three supporting counts are exposed per candidate
  (`methodAFactors`) and rendered.
- Day/Night: `activityModes` assigns each species day, night, or
  both from taxonomy (owls/nightjars/bats night-only; butterflies
  day, other moths night; fireflies night; orthopterans both;
  amphibians, arachnids, mammals, squamates both; other reptiles
  and birds day; lichens day; plants day except evening-primrose
  and cactus families both). `buildModeLists` ranks each mode
  separately, applies the Class diversity cap (max 2 per Class)
  AFTER ranking via `applyDiversity`, and returns top-5 lists
  (1 spotlight + 4 alternatives). No rotation of any kind.
- Cache: both mode lists are computed in one pass and cached
  together under `tcus-find-v1:<geoProfileId>:<userId>`.
  `isRankingCacheFresh` requires age at most 6 hours AND the same
  America/Chicago calendar date, so a ranking computed at 23:30 is
  stale at 01:00 the next day (tested). Mode switching reads the
  same cache - no new API requests. A completed sync invalidates
  the cache for the next open.
- Weather make-or-break: Open-Meteo, keyless, past 14 days + today
  (`fetchWeather` / pure `summarizeWeather`). `evaluateCandidate`
  returns favorable / ok / weakened / invalidated with plain
  reasons and separate present / active / detectable / method
  dimensions. Heavy rain or strong wind invalidates flying
  insects and butterflies; cold invalidates insects and reptiles;
  deep night cold invalidates moths; a long dry spell weakens
  fungi and recent rain favours them; lingering spring cold
  weakens plants; a cold snap weakens ectotherms and migrant
  birds; calm dry nights favour owls. Moonlight is contextual
  only: a bright moon with clear skies WEAKENS a moth pick with
  the explicit note that it is not an exclusion - it never
  invalidates. Moonrise/moonset are null with an explicit
  not-supplied note (Open-Meteo daily fields used here do not
  provide them). If weather is unavailable the verdict is 'ok'
  with an explicit "not checked" headline and the cached ranking
  is preserved and used. The UI shows a concise verdict block on
  the spotlight plus an expandable weather panel with source and
  fetch time. Advance path: `selectSpotlightIndex` /
  `advanceSpotlight` move to the next non-invalidated candidate;
  exhaustion returns -1 and the UI says so plainly (no wrap).
- Exploratory alternative: `buildExploratoryAlternative` picks a
  pool species outside both ranked lists with historical
  current-month strength but zero trailing-30-day records,
  skipping weather-invalidated candidates. It is labeled
  "Exploratory alternative - not a Method A recommendation",
  carries its ecological reasoning, and states the missing
  evidence (no in-area record in the trailing 30 days). No
  confidence percentages anywhere.
- Spotlight card: photo, common + scientific names, Class /
  Order / Family pills immediately below the image
  (`taxonomyPills`), most promising county chosen by
  current-month county count, then recent county count, then
  all-time county total (`mostPromisingCounty` - explicitly not
  raw totals alone; tested), latest in-area observation with date
  and iNaturalist link, or a plain statement that there is no
  recent in-area record (outside-area records are never
  substituted). Site honesty: the sync carries county-level data
  only, so `siteEvidence` reports documented-in-county with
  counts, `documentedAtSite` is always false in 2A, and the UI
  says plainly that no specific site record is claimed; habitat
  guidance comes from the config ecosystem tags for that county
  plus group habitat text (`habitatDirective`). No site is ever
  invented and no coordinates are produced, so sensitive species
  get no precise locations.
- "Your target": `isTarget` is attached AFTER ranking and
  diversity in `buildModeLists`; a test proves the ranked order
  is byte-identical with and without targets. Rendered as a pill
  on the spotlight and alternatives. Zero influence on
  eligibility, ranking, or diversity.
- Supporting Evidence: `buildSupportingEvidence` returns the
  three Method A factors with labels and plain-language details,
  the latest in-area observation (or the explicit none-recent
  note), source attribution (iNaturalist with the pool refresh
  time; Open-Meteo with fetch time), weather and habitat
  reasoning, evidence kinds (positive / negative survey /
  unavailable) with the standing line that absence of records is
  not evidence of absence and that no structured absence survey
  data is available, and a limitations list. Rendered as an
  expandable section on the spotlight.
- Field techniques: `fieldTechnique` is separate from the
  recommendation and names specialized techniques only where
  genuinely required - moth light sheet at night, net / beating
  sheet for insects, lichen spot tests with a permission caveat,
  audio for amphibians and owls, shoreline-only guidance and a
  permit note for fish, hand lens and collecting-rules note for
  fungi; the default is a plain visual search.
- API efficiency: ranking consumes only the already-synced pool
  (which already carries month, county, and trailing-30-day
  aggregates from the Stage 1 sync); there are no per-candidate
  occurrence calls and no second sync pathway. The only new
  network call is one Open-Meteo request per recompute. On API
  failure the usable cache is preserved and the limitation is
  disclosed in the verdict/evidence text.

## Acceptance checks (Stage-2A-relevant)

- Existing Twin Cities installations keep working: Stage 1
  migration, checkpoint, and fingerprint tests pass unchanged;
  the fingerprint formula is additionally asserted byte-identical
  against a hand-recomputed value in the new architecture tests.
  Layout/find records live under new keys and never touch
  `tcus-data-v1`, `tcus-checkpoint-v1`, `tcus-targets-v1`, or
  `tcus-profiles-v1` (asserted by key-set in tests).
- User identity independent of geography: profile switching
  tests prove the user id, home base id, and global history
  descriptor are identical across a switch, and that non-Home-Base
  profiles get distinct cache/checkpoint keys while Home Base
  keeps the legacy keys.
- Blank slate: `initializeInstallation({})` returns a blank
  installation with onboarding required and writes zero records
  (asserted against the store key set). Nothing is invented: no
  username, no county list, no profile.
- Feature registry: registering a new feature does not modify
  existing features (asserted by serialized comparison); invalid
  dependencies and duplicate ids throw.
- Layout: the default layout reproduces the current homepage;
  user changes persist and round-trip; layout work touches only
  its own key.
- Find a Species: all spec behaviors above are covered by the 17
  find tests listed.

## Assumptions (conservative choices, per the brief)

1. Weather coordinates: the geographic profile config carries no
   coordinates (`coordinates: null` in Stage 1, none invented).
   `activeWeatherContext()` therefore uses the St. Paul
   coordinates (44.9537, -93.09) and America/Chicago timezone
   that the app's existing weather panel already uses for the
   Twin Cities profile. When a future profile supplies
   coordinates, this is the single place to read them from.
2. Site-level recommendations are county-level in 2A: the synced
   data has no site dimension, so the app claims
   documented-in-county only and says so, rather than naming
   parks it cannot evidence. Documented-at-site support is
   structured (`siteEvidence`) for a later stage.
3. Moonrise/moonset are reported as unavailable: the Open-Meteo
   daily response used does not include them; the summary states
   this instead of estimating them. Moon phase/illumination are
   computed astronomically and labeled approximate.
4. The layout record is stored in the same IndexedDB cache store
   under its own key (`tcus-layout-v1`), consistent with the
   existing profile registry storage pattern.

## Not completed / not claimed

- ZIP deliverable: PENDING. The full Stage 2A ZIP at
  `~/workspace/unobserved-species-stage2a.zip` was not created in
  this pass because a security check flagged the working-copy
  directory listing result during final packaging; creating the
  archive needs an explicit go-ahead. The working copy itself is
  complete and tested.
- No browser validation was performed: no live migration in a
  real browser, no live iNaturalist or Open-Meteo calls, no
  deployment. All verification is the Node test suite plus
  syntax checks. The find view's rendered appearance in a real
  browser is untested.
- Out of scope and not implemented, per the brief: GBIF (2B),
  Vacation Mode, geographic-profile creation UI, visual homepage
  editor, visual onboarding, eBird.
- The pre-existing 85-species pool discrepancy (site 4,194 vs
  recount 4,279) is untouched by this stage; ranking consumes
  whatever pool the existing sync produces.
