# Stage 1 Report — User Profile / Geographic Profile Foundation

**Scope:** Stage 1 only, as specified: User Profile, Geographic Profile, and
Session State foundations; removal of hardcoded user identity from the data
layer; non-destructive profile-aware persistence; restoration of the missing
automated test suite. No Travel Site interface, no Global/Local toggle, no
profile switching controls, no deployment. The existing Twin Cities
installation is the first Home Base profile and its user-facing behaviour is
unchanged.

**Working copy:** the local project at `~/workspace/unobserved-species-github`.
Nothing was pushed or deployed; the live GitHub Pages site and both Muse
Space artifacts were not modified.

---

## 1. Baseline (established before any change)

### 1.1 Source of truth check

The supplied final ZIP (`unobserved-species-github-updated.zip`) was extracted
to a scratch directory and recursively diffed against the local project copy:
**identical, file for file**. The ZIP was therefore treated as the baseline
and no reconciliation was needed.

### 1.2 Project inventory at baseline

| Path | Role |
| --- | --- |
| `index.html` | Single page; loads `src/app.js` as an ES module |
| `styles.css` | All styling, including the semantic light/dark theme variables |
| `src/app.js` | UI: list/detail rendering, filters, season and weather panel, maps, easter egg, theme/zoom display options, sync orchestration |
| `src/data.js` | Data layer: iNaturalist API client, request scheduler, pool logic, IndexedDB cache and sync checkpointing |
| `data/config.json` | Authoritative configuration: `data_subject` (ahoppe2025 / 9701310), 35 counties with place IDs, ecosystem tags, pool rule record |
| `data/counties.csv`, `data/county_colors.json`, `data/mou-status.json` | County list, county colours, MOU bird rarity fallback |
| `images/` | Map images (v8, v14), easter egg image |
| `package.json` | `npm test` → `node --test tests/*.test.mjs`; `npm run live-acceptance` → `node scripts/live-acceptance.mjs` |
| `README.md`, `SPEC.md`, `BUILD.md`, `ADDON-find-a-species.md`, `VALIDATION.md` | Project documentation |

### 1.3 Baseline behaviour recorded

- **Identity (the Stage 1 problem):** `src/data.js` hardcoded
  `USER_ID = 9701310` and `USERNAME = 'ahoppe2025'` as module-level constants,
  even though both values already exist in `data/config.json`
  (`data_subject`). The constants fed the global observed-species request,
  the in-area observed-species request, recent personal finds, and the
  checkpoint fingerprint. Verified by grep: nothing outside `src/data.js`
  referenced them.
- **Sync flow (`refreshData`):** per-county Research Grade species counts →
  global observer exclusion set → observer in-area set → per-county
  current-month counts → 45-day observation scan → pool build → taxon
  enrichment in batches of 100 → recent personal finds → single write to the
  main cache. Each completed phase is checkpointed; a later run resumes from
  the checkpoint; the checkpoint is cleared only after the main cache write
  succeeds.
- **Request scheduler:** one shared limiter, 1,100 ms minimum spacing;
  retries only for 429 and temporary 5xx (5 attempts, exponential backoff
  5 s → 60 s, `Retry-After` in seconds or HTTP-date honoured); HTTP 403 is
  never retried and surfaces the response body as diagnostics; 30 s
  per-attempt timeout combined with the caller's abort signal.
- **Pagination safeguard:** the `observations` endpoint uses sliding-window
  paging (`order_by=id`, `id_above`), because offset paging hits the API's
  10,000-result window; a non-advancing window throws instead of returning a
  partial scan, and a request limit with rows outstanding also throws. All
  other endpoints use plain page numbers.
- **Pool rule:** a species is in the pool iff it has at least 3 Research
  Grade observations across the 35 counties (recorded by other users) and
  the configured user has never observed it anywhere (global exclusion).
- **Persistence at baseline:** IndexedDB database `twin-cities-unobserved`
  (version 1, single `cache` object store) holding `tcus-data-v1` (main
  cache) and `tcus-checkpoint-v1` (sync checkpoint, checkpoint version 2,
  fingerprinted by checkpoint version + user ID + threshold + recent-finds
  start + county names/place IDs); localStorage keys `tcus-targets-v1`
  (targets), `tcus-theme`, `tcus-zoom`. Cache and checkpoint reads fall back
  to localStorage mirrors when IndexedDB is unavailable (checkpoints are
  written to IndexedDB only).
- **Missing test suite:** `package.json` referenced `tests/` and
  `scripts/live-acceptance.mjs`, but **neither existed** in the supplied
  project. `VALIDATION.md` reports "10/10 tests pass" from the original
  build session; with the files absent, that result could not be
  independently verified and is **not** carried forward as verified. The
  restored suite in this stage supersedes it.

### 1.4 Known baseline limitations

- The reference pool figures recorded in `data/config.json` (pool 4,277 at
  the ≥3 RG rule, from 2026-11-28) were produced outside this project copy
  and have never been re-verified from this codebase; the live site's later
  count of 4,194 versus the 4,279 recount remains an open, unexplained
  discrepancy in the app pipeline. Stage 1 does not change pool logic, so
  whatever causes it is preserved exactly, for later investigation.
- `data/config.json` carries no coordinates for the area centre (city,
  county, state only).
- The species detail view in `src/app.js` makes one direct iNaturalist
  request of its own (a single taxon's most recent observation date). It
  carries no user identity and was left untouched.

---

## 2. What Stage 1 changed

### 2.1 Changed and created files

| File | Change | Why |
| --- | --- | --- |
| `src/profiles.js` | **Created** | The three foundational structures (User Profile, Geographic Profile, Session State) plus the profile registry builder and storage-key constants. Pure module: builds structures from the loaded config; no storage, DOM, or network. |
| `src/data.js` | **Modified** | (a) Removed the hardcoded `USER_ID`/`USERNAME` constants; identity is now resolved from the User Profile built from `data/config.json`, via new `configureUserProfile`/`getUserProfile`, and the configured ID flows into the global set request, the in-area request, recent personal finds, and `checkpointFingerprint` (now exported, with the ID as a parameter; the fingerprint string for the existing installation is byte-identical to the pre-refactor formula, so existing checkpoints stay valid). (b) Added the profile registry migration: `migrateProfiles` and `readProfileRegistry`. No other data-layer behaviour changed: scheduler, retry rules, pagination, checkpointing, and pool logic are untouched, and no API request was added. |
| `src/app.js` | **Modified** | Startup wiring only: after the config loads, `init()` runs the profile migration and creates the session state (active profile = Home Base). Wrapped so a migration failure can never block the existing experience. No interface change. |
| `tests/helpers.mjs` | **Created** | Fixtures and stand-ins: config loaders, a faithful in-memory IndexedDB (structured-clone semantics, async requests, transaction completion), a localStorage stand-in, a fetch stub, and a loader that imports `src/data.js` fresh with extra exports appended for internals. |
| `tests/profiles.test.mjs` | **Created** | Profile structure tests (acceptance 1–4, ownership split, registry shape). |
| `tests/pool.test.mjs` | **Created** | Pool logic regression tests with a golden fixture snapshot (acceptance 9, 10, 11). |
| `tests/api.test.mjs` | **Created** | Scheduler/retry/pagination regression tests (acceptance 12): 403 never retried with body diagnostics, 429/5xx retried, `Retry-After` parsing, sliding-window paging incl. shrinking `total_results`, stall and request-limit failures. |
| `tests/migration.test.mjs` | **Created** | Migration tests (acceptance 6, 7, 8): cache preserved, preferences/targets/checkpoint preserved, idempotency, drift repair, localStorage fallback. |
| `tests/refresh.test.mjs` | **Created** | `refreshData` integration tests with stubbed fetch (acceptance 5, 12): pool built from the configured identity, identity change alters query inputs and fingerprint, failed sync checkpoints and the next run resumes without refetching finished phases. |
| `scripts/live-acceptance.mjs` | **Created** | Restores the missing `package.json` reference. Offline by default (config and profile checks, no network); `--live` makes exactly one small user-lookup request. Never a sync. |
| `STAGE-1-REPORT.md` | **Created** | This report. |

Nothing else changed. Verified against the baseline extraction:
`index.html`, `styles.css`, `images/`, `data/`, and all documentation files
are byte-identical to the supplied ZIP. `package.json` needed no change:
both of its script references now resolve to real files.

### 2.2 The three new data structures (actual shapes)

**User Profile** — built by `buildUserProfile(config)` from
`config.data_subject`:

```json
{
  "id": "user-ahoppe2025",
  "kind": "user-profile",
  "inaturalistUsername": "ahoppe2025",
  "inaturalistUserId": 9701310,
  "observationHistory": { "owner": "user-profile", "scope": "global", "followsUser": true },
  "preferences": { "mode": "global", "supportedModes": ["global", "local"] },
  "targets": { "owner": "user-profile", "sharedAcrossProfiles": true, "storageKey": "tcus-targets-v1" }
}
```

`preferences.mode` records the current behaviour (`global`); `local` is a
reserved value for the future Global/Local toggle and is read by nothing in
Stage 1. Targets stay in their existing localStorage key; the profile
records their user-level ownership and cross-profile sharing.

**Geographic Profile** — built by `buildGeographicProfile(config)`; the
county array is the config's own array, unaltered (abbreviated here):

```json
{
  "id": "home-base-twin-cities",
  "kind": "geographic-profile",
  "name": "Home Base - Twin Cities",
  "type": "home-base",
  "centre": { "city": "St. Paul", "county": "Ramsey", "state": "MN", "coordinates": null },
  "counties": [
    { "county": "Ramsey", "state": "MN", "region": "core metro", "place_id": 13467,
      "display_name": "Ramsey County, US, MN", "ecosystem_tags": ["BW", "UR"] }
  ],
  "countyCount": 35,
  "presentation": { "countyColorsSource": "data/county_colors.json", "ecosystemTags": { "BW": "…", "PR": "…" } },
  "data": { "owner": "geographic-profile", "databaseName": "twin-cities-unobserved",
            "storeName": "cache", "cacheKey": "tcus-data-v1", "checkpointKey": "tcus-checkpoint-v1" }
}
```

`centre.coordinates` is `null` because the config carries no coordinates
and none were invented. The `data` block records this profile's cache
identity; a test asserts those literals equal the data layer's exported
`CACHE_KEY`/`CHECKPOINT_KEY` so the registry cannot drift from reality.
Future geographic profiles can mint their own keys from the same pattern
while user-level data (targets, preferences) keeps its distinct ownership.

**Session State** — built by `createSessionState(registry)`:

```json
{ "userProfileId": "user-ahoppe2025", "homeBaseId": "home-base-twin-cities",
  "activeGeographicProfileId": "home-base-twin-cities" }
```

A fresh session always initializes the active profile to the permanent
Home Base. There are no switching controls; a future Travel Site stage can
start a session on another profile without touching identity or history.

**Profile registry** — the persisted record (see §3):

```json
{ "key": "tcus-profiles-v1", "migrationVersion": 1,
  "userProfile": { "…": "as above" }, "geographicProfiles": [ { "…": "as above" } ],
  "homeBaseId": "home-base-twin-cities",
  "createdAt": "<first registration time>", "updatedAt": "<last repair time>" }
```

### 2.3 Identity refactor (spec section C)

`refreshDataRun` now begins by resolving the User Profile from the config
it already receives (`configureUserProfile(config)`), and the resulting
numeric ID is used for: the global observed-species request, the in-area
observed-species request, both recent-finds requests (list and per-find
first-observation lookup), and the checkpoint fingerprint. The request set
is identical in count, order, and parameters to the baseline for the
existing installation — only the source of the ID value changed. Changing
the configured identity changes every one of those inputs (acceptance 5).

---

## 3. Migration and recovery

- **What runs:** on app startup, after `data/config.json` loads,
  `migrateProfiles(config)` builds the desired registry from the config
  and reconciles it with the stored record under the new key
  `tcus-profiles-v1`, in the **same** IndexedDB database
  (`twin-cities-unobserved`) and `cache` object store as the existing
  data. The IndexedDB schema version is unchanged and no object store is
  created, altered, or cleared.
- **First run:** no record exists → the registry is written with
  `createdAt`/`updatedAt` stamps.
- **Later runs:** the stored registry (minus timestamps) is compared
  against the config-built registry with a key-sorted deep comparison.
  Equal → **no write at all**. Different (older migration version, edited
  config, tampering) → the record is rewritten in place under the same
  key, preserving the original `createdAt`. This makes the migration
  idempotent: running it any number of times converges to one registry
  record and never duplicates data.
- **What is never touched:** `tcus-data-v1` (main cache), `tcus-checkpoint-v1`
  (checkpoint), `tcus-targets-v1`, `tcus-theme`, `tcus-zoom`, and every
  other existing record. The existing app reads its cache exactly as
  before; the migration is metadata-only and does not move or rewrite the
  observation cache.
- **Storage fallback:** if IndexedDB is unavailable, the registry uses
  the same localStorage fallback pattern as the data cache
  (`readCache`/`writeCache`). If persistence fails entirely, startup
  continues and the sync is unaffected; the registry is simply registered
  again next time.
- **Recovery:** the registry is fully derivable from `data/config.json`.
  If the record is lost or corrupt, the next startup re-registers it; no
  other Stage 1 data depends on it. Deleting `tcus-profiles-v1` by hand
  is a safe reset of the profile metadata only.
- **Failure isolation:** `init()` wraps the migration in its own
  try/catch; a failure logs a warning and the Twin Cities experience
  proceeds unchanged.

---

## 4. Test results

Restored suite: Node's built-in test runner, zero new dependencies.
**49 tests, 49 passed, 0 failed** — the final result, after both
post-review corrections described in section 6. Run in the working copy
and in a clean checkout (project copied without `.git` or
`node_modules`; none are needed), both green in about 33 s.
Historical results, for the record: the original Stage 1 run passed 36
of 36 (pre-correction), and the first close correction brought the
suite to 43 of 43. The suite is slow by design:
scheduler tests honour the real 1,100 ms request spacing rather than
mocking the clock, so the refresh integration tests take ~10 s each.

Files: `tests/profiles.test.mjs` (22, including the 13
identity-validation tests added by the two close corrections),
`tests/pool.test.mjs` (9), `tests/api.test.mjs` (9),
`tests/migration.test.mjs` (6), `tests/refresh.test.mjs` (3).

`scripts/live-acceptance.mjs` was run in its default offline mode: all
checks passed (identity, 35-county Home Base, place-ID set, fresh session
on Home Base). Its `--live` single-request mode was **not** run in this
stage, per the no-live-sync instruction.

Syntax/build check: this project has no bundler or build step (static
site, zero dependencies). Every JavaScript file passes `node --check`,
and the suite imports the production modules directly. Acceptance item 14
is recorded as Passed on that basis.

### Acceptance results (spec section F)

| # | Criterion | Result |
| --- | --- | --- |
| 1 | Home Base profile contains exactly the existing 35 counties | **Passed** — profiles test deep-equals the config county array and its place-ID set |
| 2 | User Profile resolves to ahoppe2025 / 9701310 | **Passed** — profiles test |
| 3 | Geographic and User Profiles have distinct stable identifiers | **Passed** — profiles test, incl. rebuild stability |
| 4 | Fresh session initializes to Home Base | **Passed** — profiles test on `createSessionState` |
| 5 | Changing configured identity changes query inputs and checkpoint fingerprint | **Passed** — refresh test: full run under ID 424242 sends it on every user-specific request; fingerprint differs and embeds the ID |
| 6 | Existing cached data remains readable after migration | **Passed** — migration test: cache written before migration reads back identically; stored record byte-identical |
| 7 | Targets, theme, and zoom preferences remain intact | **Passed** — migration test, incl. checkpoint record and exact store key set |
| 8 | Migration runs twice without duplicating or damaging data | **Passed** — second run reports no change; stored record deep-equal |
| 9 | Pool logic produces the same results from identical fixtures | **Passed** — golden snapshot test in pool tests, run-to-run equality |
| 10 | Three-Research-Grade threshold unchanged | **Passed** — `MIN_AREA_OBSERVATIONS === 3`; boundary fixtures (2 out, 3 in) |
| 11 | Global observer exclusion unchanged | **Passed** — pool and refresh tests: globally observed species excluded at any area count |
| 12 | Synchronization behaviour and pagination safeguards intact | **Passed** — API tests (retry rules, 403 handling, Retry-After, sliding window, stall/limit failures) and refresh test (checkpoint after failure, resume without refetching finished phases, checkpoint cleared on success) |
| 13 | `npm test` runs successfully from a clean checkout | **Passed** — 49/49 in a `.git`-free copy (final count; the original pre-correction run was 36/36) |
| 14 | Build succeeds without errors | **Passed** — no build step exists; `node --check` clean on all JS files; suite imports production modules |
| 15 | Muse Space demonstration still presents the Twin Cities experience | **Not Yet Tested** — the Muse Space artifacts were explicitly out of scope for this stage and were not modified, so their presentation is unchanged by this work; no independent re-verification was performed |

No acceptance item is Failed or Blocked.

---

## 5. Known limitations and unresolved issues

1. **Live behaviour is unproven from this copy.** All Stage 1 verification
   is fixture/mock-based, per instructions. The storage stand-in is
   faithful in the semantics the data layer uses (structured clones,
   async requests, transaction completion), but a real browser's
   IndexedDB, and the migrated app end-to-end, get their proof only when
   Elijah uploads the changed files and runs a sync on the site — the
   same controlled validation still outstanding from earlier work,
   including the unresolved 4,194 vs 4,279 pool-count discrepancy, which
   Stage 1 deliberately does not touch.
2. **`VALIDATION.md` is now stale.** It describes a 10-test suite that was
   absent from the supplied project. It was left unedited (baseline
   preservation); a future cleanup could update it to point at this
   report.
3. **Removed exports:** `USER_ID` and `USERNAME` no longer exist on
   `src/data.js`. Nothing in the project referenced them (verified by
   grep before removal). Any external script importing them would need
   `configureUserProfile`/`getUserProfile` instead.
4. **Centre coordinates remain unknown** (`null` in the profile) until a
   later stage adds them to the config from an authoritative source.
5. **The registry is registered from config on every startup** (read +
   compare; a write only when absent or drifted). This is intentional —
   the config stays the source of truth — but it means a hand-edited
   registry does not survive a restart.

**Stop point:** Stage 1 is complete and stops here. No Travel Site,
Global/Local toggle, or later-stage work has been started.

## 6. Stage 1 close correction (post-review)

After independent review passed Stage 1 (36 of 36 tests, offline
acceptance checks, no blocking defects — that 36/36 figure is the
pre-correction result), one correction was applied
before closing the stage:

- **User identity validation tightened** in `subjectFrom()`
  (`src/profiles.js`). The iNaturalist user ID must now be a positive
  safe integer (`Number.isSafeInteger(userId) && userId > 0`), which
  rejects `0`, negative numbers, decimals, non-numeric values, `NaN`,
  and `Infinity`. The username must be a string that is nonblank after
  trimming whitespace, and is stored trimmed. The existing valid
  configuration (`ahoppe2025` / `9701310`) is unaffected.
- **Seven tests added** in `tests/profiles.test.mjs` covering: valid
  positive integer ID with nonblank username; a whitespace-padded
  username (trimmed and accepted); ID `0`; negative IDs; decimal IDs;
  non-numeric IDs; blank and whitespace-only usernames.
- **Full suite after this correction: 43 of 43 tests pass** (the
  original 36 plus the 7 new validation tests; that was the count at
  that point, superseded by the final correction below). No other
  behavior changed: the observation pool, API scheduler, pagination,
  checkpoint-resume behavior, and interface are untouched.

A second, final correction followed at the reviewer's request:

- **User ID validation made strict about input types** in
  `subjectFrom()`. The configured ID must now arrive as a number, or
  as a string of digits only (a JSON numeric string); booleans,
  arrays, objects, and null are rejected rather than coerced, so
  values such as `true` or `[1]` can no longer become the valid ID
  `1`. Decimals, zero, negative numbers, non-numeric strings, and
  unsafe integers remain rejected, and the stored ID remains a
  positive safe integer. The existing configuration (`9701310`, a
  JSON number) is unaffected. Username trimming and nonblank
  validation are unchanged.
- **Six tests added** in `tests/profiles.test.mjs` covering: boolean
  IDs; array IDs; object IDs; a null ID; a digits-only numeric
  string ID (accepted and stored as a number); and decimal and
  unsafe numeric strings (rejected, with an unsafe number input
  also rejected).
- **Final full suite: 49 of 49 tests pass.** This is the final
  Stage 1 test count stated throughout this report.

## 7. Future requirement recorded for the profile/data-layer work

Recorded at Stage 1 close, at the reviewer's direction. This is a
requirement for the future Travel Site / multi-region work; Stage 1
does not implement it and the current Twin Cities behavior is
unchanged.

- **Global observed-species history belongs to the User Profile** and
  must be shared across geographic profiles. It is a property of the
  user, not of any one search area.
- **Geographic observation datasets, sync checkpoints, and other
  area-specific cached data must remain independent for each
  Geographic Profile.** One profile's area data must not overwrite or
  contaminate another's.
- **Switching geographic profiles must not duplicate or fragment the
  user's global observation history.** The global history is stored
  and maintained once, under the User Profile, however many
  geographic profiles exist.
