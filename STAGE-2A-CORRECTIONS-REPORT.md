# Stage 2A Corrections Report - Independent Review Fixes

Date: 2026-11-29 (America/New_York). Scope: the five corrections from
the independent review of the Stage 2A package. Local working copy
only. No deploy, no git push/fetch, no GitHub writes, live site
untouched. The Stage 1 ZIP (`~/workspace/unobserved-species-stage1.zip`)
is preserved untouched; md5 re-verified before and after this work:
`43f2d7a2844ab332f57a2ac1763f94a1` (unchanged). The first Stage 2A ZIP
(`~/workspace/unobserved-species-stage2a.zip`) is also left as-is; this
round ships as `~/workspace/unobserved-species-stage2a-revised.zip`.

## Test results (exact)

Full suite: **89 of 89 tests pass, 0 fail** (`node --test tests/*.test.mjs`).

Per file:

- `tests/api.test.mjs`: 9 of 9 (Stage 1, unchanged)
- `tests/migration.test.mjs`: 6 of 6 (Stage 1, unchanged)
- `tests/pool.test.mjs`: 9 of 9 (Stage 1, unchanged)
- `tests/profiles.test.mjs`: 22 of 22 (Stage 1, unchanged)
- `tests/refresh.test.mjs`: 3 of 3 (Stage 1, unchanged)
- `tests/find-a-species.test.mjs`: 17 of 17 (Stage 2A, unchanged)
- `tests/stage2-architecture.test.mjs`: 12 of 12 (Stage 2A; one test
  fixture corrected - see Correction 4)
- `tests/stage2-corrections.test.mjs`: 11 of 11 (NEW in this round)

All changed/new JavaScript files pass `node --check`. Stage 1's 49
tests and the checkpoint-fingerprint byte-identity test pass
unchanged: pool eligibility, sync, sliding-window pagination, retry
rules, checkpoint resume, and the existing Twin Cities configuration
are all preserved.

## How each correction was resolved

### 1. Feature registry and layout are now operative

Before: the registry and layout existed as data plus one hard-coded
exception (init hid the Find button when the layout disabled it); the
homepage shell itself was static HTML.

Now:

- `src/features.js` - each feature additionally declares a `surface`
  ('tab' or 'pill'): where the shell presents its entry point.
  Validation rejects unknown surfaces.
- `src/layout.js` - new `homepagePlan(layout, registry, context)`: the
  operative composition. It returns the registered, enabled features
  in saved layout order, each with its surface, merged settings, and a
  `runnable` flag plus the list of declared dependencies the current
  feature context does not satisfy.
- `src/app.js` - `applyHomepagePlan()` renders the shell from the
  plan: tab buttons are re-sequenced into saved layout order; tab and
  pill entry points are shown only for planned features whose
  dependencies are met; once data exists, if the active tab's feature
  is unavailable the shell moves to the first runnable tab feature.
  It runs after data renders and on a cold start. `openFind()` also
  refuses to run when the feature is disabled in the layout or its
  context is incomplete, saying which dependency is missing. The
  Stage 2A one-off Find-button hide is removed; the plan covers it.
- A newly registered feature joins by registration + layout alone:
  validation appends it disabled to a stored layout (it never appears
  uninvited), and enabling it in the layout puts it in the plan in
  position - no shell or other-feature edits. A test proves all three
  steps.
- The default layout is unchanged, so the existing Twin Cities
  homepage appearance and behavior are preserved as the default.
- No visual layout editor was built (out of scope for this stage).

### 2. Deliberate blank-installation state

Before: a blank initialization existed as data structures only; had a
blank config ever reached the app, the static Twin Cities homepage
would still have rendered around it.

Now (`src/app.js`, `index.html`, `styles.css`):

- `init()` branches on the initialization result. On a blank result
  the app calls `renderBlankState()` and returns: the hero (observer
  name, pool count, St. Paul season/weather panel, Twin Cities chips),
  the tab bar, all configured views, display options, and footer are
  hidden; the page title changes; the cached dataset is not read;
  season and weather rendering never run.
- `sync()` itself refuses to run while the installation is blank
  (defense in depth: no iNaturalist sync can start from incomplete
  configuration, whoever calls it), and `loadWeather()` likewise
  refuses, so no St. Paul weather is fetched or shown as user
  information.
- The blank view (new `#blank-view` section) is the onboarding entry
  point: it states plainly that no observer or search area is
  configured, lists the setup steps generated from the installation's
  own `ONBOARDING_STEPS` model ('user-identity', then 'home-base'),
  and its Begin setup button states honestly that the setup interface
  arrives in a later stage and that nothing was changed.
- Nothing is written to storage in the blank state and no other
  browser data is touched; a test proves a blank initialization
  writes zero records and that the configured installation still
  initializes afterwards in the same browser with no cleanup.
- The existing Twin Cities installation remains the default for the
  current deployment: the shipped config defines an installation, so
  this state is reached only by a genuinely unconfigured copy.

### 3. Geographic-profile data isolation - DEFERRED, documented honestly

Branch taken: **explicit deferral**, not wiring.

Why: wiring per-profile cache/checkpoint keys through `refreshData`
would touch the checkpoint fingerprint inputs, checkpoint resume, and
cache identity of the one operational installation - the exact
behaviors Stage 1 froze and the review requires preserved - to serve
a second profile that does not exist yet and cannot be created (no
profile-creation interface or switching UI is in scope). The risk to
the existing installation was real; the benefit was hypothetical.

What was done instead:

- `src/data.js` - a DEFERRED note at the data operations themselves
  states that every cache/checkpoint operation remains bound to the
  existing installation's keys (`tcus-data-v1` / `tcus-checkpoint-v1`,
  the Home Base identity), that `geographicDataKeys` and
  `switchGeographicProfile` are not wired into reads, writes, or
  refresh, and that exactly one geographic profile is operational.
- `src/profiles.js` - the geographic-independence section now carries
  the same deferral: `geographicDataKeys` is labeled identity
  definition only, and `switchGeographicProfile` is labeled
  session-level only (it changes no data operation). Earlier wording
  that implied operational switching was corrected.
- The Stage 2A report's acceptance language about "geographic
  independence" should be read with this correction: what is proven
  is identity separation and session-level switching semantics, not
  operational multi-profile data switching. That remains deferred
  work for the stage that adds a second operational profile.

No Vacation Mode and no geographic-profile creation interface were
introduced.

### 4. Weather context from the active geographic profile

- `src/profiles.js` - the Geographic Profile now carries its own
  weather context. `buildGeographicProfile` sets `weather` from the
  config's declared context when complete (`config.weather`, or a
  centre carrying numeric latitude/longitude plus timezone),
  otherwise to the Home Base's established context
  (`HOME_BASE_WEATHER_CONTEXT`: St. Paul 44.9537, -93.09,
  America/Chicago - the values the app has always used for this
  profile, now stored as the profile's own data).
  `weatherContextForProfile(profile)` is the single accessor: it
  returns a complete `{ latitude, longitude, timezone }` or null.
- `src/features.js` - the 'weather' dependency counts as provided
  only when the context is complete (coordinates AND timezone;
  `isWeatherContextComplete`). A profile lacking either gates
  weather-dependent features off.
- `src/find-a-species.js` - `fetchWeather` no longer defaults the
  timezone to America/Chicago: an incomplete context throws before
  any request is made.
- `src/app.js` - `activeWeatherContext()` now reads the active
  profile via `weatherContextForProfile` (was a hard-coded literal);
  both weather consumers (the hero panel via `loadWeather`, rebuilt
  to take its URL and time formatting from the profile context, and
  Find a Species via `computeFind`) use it. For the Home Base the
  coordinates, timezone, and displayed weather are exactly as before.
- One existing test fixture was corrected to match this rule:
  `tests/stage2-architecture.test.mjs`'s feature-context test now
  supplies a timezone in its weather context (previously coordinates
  only, which correction 4 defines as incomplete). The test's intent
  and assertions are unchanged.

### 5. Verification and delivery

- Complete suite run: 89 of 89 (above). New tests cover the operative
  plan (default order/surfaces, disabled exclusion, saved order,
  register-and-enable extensibility, dependency gating, persistence
  round-trip), the blank state (every built-in feature gated in a
  blank context; blank init writes nothing; configured init still
  works afterwards), and the weather context (Home Base values,
  per-profile values, incomplete = none, gating, fetchWeather
  refusal).
- This report and the revised ZIP are the delivery. Nothing was
  deployed, pushed, or written to GitHub; the live site is untouched.

## Changed and new files

- `src/features.js` - `surface` declaration + validation; strict
  weather completeness in dependency gating (`isWeatherContextComplete`).
- `src/layout.js` - `homepagePlan()` (operative composition).
- `src/profiles.js` - profile-carried weather context
  (`HOME_BASE_WEATHER_CONTEXT`, `weatherContextForProfile`, `weather`
  on the geographic profile); correction-3 deferral wording.
- `src/find-a-species.js` - `fetchWeather` requires a complete
  context (no timezone default).
- `src/data.js` - correction-3 DEFERRED note at the data operations.
  No behavior change.
- `src/app.js` - operative plan rendering (`applyHomepagePlan`,
  `currentFeatureContext`), Find gating (`findGate`), blank state
  (`renderBlankState`, init branch, sync/weather guards), profile
  weather context for both weather consumers.
- `index.html` - `#blank-view` onboarding section.
- `styles.css` - appended blank-state step list rules only.
- `tests/stage2-corrections.test.mjs` - NEW: 11 correction tests.
- `tests/stage2-architecture.test.mjs` - one fixture corrected
  (weather context gains a timezone; see Correction 4).
- `STAGE-2A-CORRECTIONS-REPORT.md` - NEW: this report.

Unchanged: `data/` (config, counties, colours, MOU status),
`images/`, `scripts/`, `package.json`, all Stage 1 source behavior,
and the Stage 1 / first Stage 2A ZIPs on disk.

## Assumptions (conservative choices)

1. Dependency gating of entry points uses the live context: before
   the first sync completes on a cache-less cold start, pool-dependent
   entry points (Unobserved, Recently observed, Find a species) are
   hidden until the pool exists, then appear when data renders. With
   a cache present (the normal existing-installation case) they are
   available from first render. This is correction 1's gating applied
   literally; the alternative (treating an absent pool as available)
   would let features run against a context that cannot serve them.
2. A feature with a declared surface still needs its view markup in
   `index.html` to do anything when opened; the plan governs entry
   points, ordering, and run-gating. Building views dynamically per
   feature was judged a larger shell rewrite than this correction
   requires; the report states this rather than implying registration
   alone creates a view.
3. The Begin setup button in the blank state does not start a setup
   flow (no onboarding interface exists in this stage, per the
   review); it states that plainly instead of presenting a dead form.

## Remaining deferred work (stated plainly)

- Multi-profile data switching (correction 3): per-profile cache and
  checkpoint identities are defined but not wired through the data
  layer; one operational geographic profile.
- Visual onboarding / setup interface for the blank state (the blank
  state and entry point exist; the flow that completes
  ONBOARDING_STEPS does not).
- Visual homepage layout editor (the layout is operative and
  persisted; no editor UI).
- GBIF integration (Stage 2B), Vacation Mode, geographic-profile
  creation UI: untouched, as scoped.

## Not claimed

- No browser validation was performed: the blank state, plan-driven
  shell, and weather refactor are verified by the Node test suite
  (which covers the pure plan/context/profile logic) plus
  `node --check` on every source file. `src/app.js` is browser code
  and is not imported by the test suite; its rendering behavior in a
  real browser - including the blank state against a genuinely blank
  config - has not been exercised live.
- No live iNaturalist or Open-Meteo calls were made; no deployment
  of any kind.
- The pre-existing 85-species pool discrepancy (site 4,194 vs
  recount 4,279) is untouched by this round.
