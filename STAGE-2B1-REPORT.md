# Stage 2B.1 Report - Presentation Refinement and Species Category Plumbing

Completed 2026-11-30 (owner authorization: Stage 2B.1 directive, following the
approved Stage 2B.0 review in `STAGE-2B-INITIAL-REVIEW.md`). Work was done only
in this working copy (`~/workspace/unobserved-species-dashboard-2b/`). The Stage
2A candidate tree and the immutable baseline ZIP were not modified. No commit,
push, or deployment was made.

## Candidate package

The candidate ZIP is built from this tree (whole tree under the top
folder `unobserved-species-dashboard/`, mirroring prior packaging) and
was spot-checked by extracting it to a temporary directory and diffing
recursively against the tested tree - identical, including the
protected files at their required MD5s. The ZIP's own size and
checksums are reported in the delivery message rather than here: a
report inside the package cannot carry the package's final checksums.

## What was implemented (the four authorized work items, nothing more)

1. **Four species-list tabs** - Unobserved, Speculative, Recently Found,
   Targets, in that order, equal width (`.tabs .tab{flex:1 1 0}`), native
   `<button>` elements with the established active treatment. Unobserved is
   the default. Recently Found is the existing Recently Observed feature
   renamed (feature id `recently-observed` unchanged; same semantics).
   Speculative is a plumbing placeholder only: its own view
   (`#speculative-view`) with an explanatory empty state. It is not
   populated; there are no evidence pills, no evidence pages, and no GBIF
   integration. Tab switching runs through the unchanged Phase 2 activation
   mechanism.
2. **Cross-category Targets** - new pure module `src/targets.js` implementing
   the review's Q-4 design (see the migration section below).
3. **Nav label** - "Discover" renamed back to "Find a Species" (label only;
   feature id `find-a-species`, its logic, and the protected
   `src/find-a-species.js` are untouched). Consistent in the header bar, the
   page heading, and user-facing app strings.
4. **Consolidated weather + season card** - `#hero-panel` is now one
   dashboard card holding the season block above a hairline and the weather
   block below it. Every pre-existing element and id is preserved (season
   ring/name/next/track; wx-clock, wx-now, wx-feels, wx-hilo, wx-precip,
   wx-wind, wx-sun, wx-outlook). A small curated SVG illustration set (9
   original stroke-style icons, locally bundled under
   `assets/weather-illustrations/`) is selected from the current weather
   code of the same forecast response, via the new pure module
   `src/weather-illustration.js`; unavailable or unmapped conditions get
   the neutral fallback. The weather request is byte-identical (pinned
   verbatim in tests; exactly one Open-Meteo request site in the app).

Layout (§6): Speculative is introduced to pre-2B.1 saved layouts exactly
once, by `validateLayout()` in `src/layout.js` - when (and only when) a
stored layout has no entry for it, it is added enabled directly after the
Unobserved entry. A layout that already carries an entry (enabled or
disabled, any position) is respected exactly as saved. No storage key,
version, or record-shape change; no category-specific code in the shell
(`src/shell.js` is byte-identical to the baseline).

## §5 interpretation note (required by the directive)

The directive's phrase "existing hour and temperature information" is
interpreted as the information the weather card currently provides:
current conditions, the clock, and the natural-language outlook (plus
feels-like, high/low, precipitation, wind, and sunrise/sunset). The hourly
forecast strip was removed at owner instruction in an earlier round and
has **not** been resurrected. The consolidated card preserves the current
contents exactly; it changes only the chrome (two cards become one) and
adds the subordinate condition illustration.

## Changed and added files (exact)

Modified (MD5 after; baseline MD5 from the 2B.0 review manifest):

| File | Before | After |
| --- | --- | --- |
| `src/app.js` | `f5708778d97e7a94c7e9e5604252f1bb` | `52006712aeaf258856a5f75f2f9135eb` |
| `src/features.js` | `c5de7d2b936bc8900f02dabf2ac46766` | `677cf9eb0a9259d59d9db9dd6fab067f` |
| `src/layout.js` | `dd006e0bf6e7b4480be3669ab64c4512` | `83c2ade1658c7f946a21cc7506b213a3` |
| `index.html` | `41b89692c7b6d8a8b9f48fbd050f6e96` | `36d8fe6d8f069fd1daea4d3ba146e740` |
| `styles.css` | `3c1dcfbc97a29747f3b82ed539289cf5` | `7eb1b508f9b1a82f9ea7a84af871420e` |

Added:

- `src/targets.js` - cross-category Targets model (pure).
- `src/speculative.js` - Speculative category plumbing: an intentionally
  empty provider, the empty state, and fixture-ready row rendering.
- `src/weather-illustration.js` - condition-to-illustration mapping (pure).
- `assets/weather-illustrations/` - `clear.svg`, `partly-cloudy.svg`,
  `overcast.svg`, `fog.svg`, `drizzle.svg`, `rain.svg`, `snow.svg`,
  `thunderstorm.svg`, `neutral.svg` (original artwork for this site).
- `tests/stage2b1.test.mjs` - 17 Stage 2B.1 unit tests after the independent-review corrections below.
- `STAGE-2B1-REPORT.md` - this report.
- `browser-validation/` - refreshed results and screenshots, including the
  new 101-109 series listed below.

Existing unit tests updated (each change carries an in-file comment giving
its reason; no assertion was silently weakened - expectations moved only
where Stage 2B.1 deliberately changed the pinned behavior):

- `tests/header-navigation.test.mjs` - registry order and labels (Speculative
  registered after Unobserved; Find a Species label), tab-row markup (four
  tabs), tab-view hide sets (the Speculative view joins the union).
- `tests/navigation-activation.test.mjs` - view union and hide sets gain
  `speculative-view`; the fake page gains the Speculative tab and view;
  the active-entries helper now asserts per feature (Unobserved has two
  entry points, both marked active by design); two layout expectations
  record the one-time introduction.
- `tests/stage2-corrections.test.mjs` - default-plan tab order, two saved-
  order tab expectations, and the dependency-gating map gain
  `speculative-species`.
- `tests/stage2-shell.test.mjs` - fake homepage gains the Speculative tab
  and view; tab-order expectations; shell 6 hide set; shell 9's fallback
  is now the Speculative tab (the next tab in the row - the invariant is
  unchanged).
- `tests/stage2-shell-views.test.mjs` - the stand-in page's view set gains
  `speculative-view`.

The browser harness was adapted as a copy
(`~/workspace/pw-tools/run-browser-tests-dashboard-2b.mjs`); the Stage 2A
runner was not modified. Updated pins carry comments at their sites; the
Stage 2B.1 scenario block (10 records, group `stage2b1`) is additive.

## Protected-file integrity (verified before and after)

| File | Required MD5 | After MD5 | Status |
| --- | --- | --- | --- |
| `src/data.js` | `1506decf99734a8d80c0064bab41ab75` | `1506decf99734a8d80c0064bab41ab75` | byte-identical |
| `src/find-a-species.js` | `eadd8b52277b0e5e2443212cc66cc6fc` | `eadd8b52277b0e5e2443212cc66cc6fc` | byte-identical (§15 exception NOT active this milestone; untouched) |
| `src/profiles.js` | `9788523017eed0428a13333381b98a8a` | `9788523017eed0428a13333381b98a8a` | byte-identical |
| `src/shell.js` | `8fa0eb6de698644a7b4c6715b0da1a0b` (review manifest) | `8fa0eb6de698644a7b4c6715b0da1a0b` | byte-identical |

Also verified unchanged against the review manifest: `src/geo-map.js`,
`src/seasonal-theme.js`, `src/theme-manifest.js`, `src/weather-outlook.js`,
`src/weather-pills.js`. Global observation exclusion is exactly as shipped;
nothing Local/Global was added anywhere.

## Target compatibility and migration explanation

There is **no migration**. The widening is reader-side only, in
`src/targets.js`:

- A bare number (every Stage 2A entry) is interpreted as an
  Unobserved-origin target with speciesKey `inat:<n>`. Parsing preserves
  each entry's original stored form verbatim, and serializing writes
  untouched entries back in exactly that form - the stored array is never
  rewritten except when the user stars or unstars, exactly as in Stage 2A,
  and new Unobserved entries are written as bare numbers, the same form
  Stage 2A wrote.
- Legacy strings `inat:<n>` and `gbif:<n>` remain accepted. For new
  Speculative-origin targets, the stored value is an object containing
  both the canonical key and `origin: 'speculative'`, so the source category
  survives reload even when the key is `inat:<n>`.
- Anything else is inert: it resolves to no row, contributes no id, and is
  **preserved verbatim** in the entry list (never discarded), so an
  unrecognized value survives round-trips. (During implementation, the
  first draft of the parser dropped such values; that was corrected to
  match the no-discarding rule before delivery. Non-positive and
  non-integer numbers are likewise treated as inert rather than as taxon
  ids.)
- Reversibility: Stage 2A code reading a 2B-written array treats string
  entries as non-matching ids (inert) and numeric entries exactly as
  before, so reverting to the Stage 2A build loses nothing.
- Semantics: target membership is independent of qualification. Toggling
  changes only the stored list; removing a target never removes the
  species from its source category; adding one never changes observation
  history, eligibility, or ranking. The numeric id view
  (`inatTargetIds`) preserves Stage 2A semantics for the pool rows and
  the protected Find module. A target whose species currently resolves
  in neither dataset renders no row but stays stored and counted in the
  tab badge. A species later personally observed keeps its target entry;
  its category membership and Recently Found behavior follow the existing
  rules (the pool is rebuilt from observation history on sync; targets
  are never touched by sync).

Browser-verified: seeding `[1001, 'gbif:2491534']` survives reload
verbatim, the badge counts 2, the pool target renders, and toggling the
pool target off and on leaves the `gbif:` entry untouched in place. A
fixture Speculative record, served through a provider double that differs
from production only in its one fixture record, renders in Targets with
its Speculative identity and starred state, and in the Speculative list
through the same provider.

## Test results

- **Corrected-copy unit suite, independently run:** 255 passed, 0 failed,
  0 skipped. This is the Stage 2A baseline suite (238) plus 17 Stage 2B.1
  tests. The Windows test-helper path adjustment was made only in a
  temporary test copy, not in this package.
- **Original candidate browser result (Muse-reported, pre-correction):**
  133/133 headless checks. The packaged `results.json` contains 126
  passing records. The corrected copy's browser suite was not rerun.
- The existing mobile screenshot `103-speculative-placeholder-mobile.png`
  shows Home selected and is not evidence of the Speculative state. Mobile
  Speculative acceptance remains unverified.
- See `STAGE-2B1-REVIEW-CORRECTIONS.md` for the correction file list and
  remaining visible-browser/accessibility checks.

## Screenshots (in `browser-validation/`)

New Stage 2B.1 series:

- `101-four-tabs-desktop.png` - the four tabs, Unobserved active.
- `102-speculative-placeholder-desktop.png` - Speculative tab active,
  empty state, consolidated card visible on Home.
- `103-speculative-placeholder-mobile.png` - this capture shows Home
  selected; it is retained as supplied but is invalid as Speculative-state
  evidence. Mobile Speculative presentation remains unverified.
- `104-consolidated-card-desktop-light.png` - consolidated card with the
  partly-cloudy illustration, all weather/season information present.
- `105-consolidated-card-desktop-dark.png` - dark appearance.
- `106-consolidated-card-mobile.png` - mobile.
- `107-targets-cross-category-desktop.png` - Targets with the seeded
  legacy + Speculative-origin entries (badge 2, pool target rendered).
- `108-targets-speculative-fixture-desktop.png` - Targets rendering the
  fixture Speculative target with its identity pill (fixture only).
- `109-speculative-fixture-desktop.png` - the Speculative list rendering
  the fixture record through the same provider (fixture only).

The full pre-existing screenshot series was also refreshed by the suite
run (desktop/mobile, light/dark, all four pages).

## Independent corrected-copy follow-up (2026-11-30)

The follow-up corrected `src/app.js` and `src/speculative.js` so the active
Targets search also filters Speculative-origin rows, using the same
case-insensitive common/scientific-name matching used for pool rows.
`tests/stage2b1.test.mjs` now checks matching and nonmatching rows from both
origins, empty-query restoration, the app render path, and persistence of
Speculative origin through reload. Focused result: **18/18 passed**.

Full corrected-copy unit result: **255 passed, 0 failed, 1 skipped (256
total)** across 25 files. The geometry provenance test is skipped because
the master geometry file is unavailable. The run used a temporary copy and
a Windows-only URL-helper correction there; the review copy's helper was
not changed.

The in-app browser ran the normal local iNaturalist sync. When the browser
inspection service timed out, the app preserved its checkpoint and exposed
“Sync now resumes”; resuming completed with 4,208 pool species and a
“Last synced Nov 30, 2026, 10:45 PM” status. This verifies resumability in
the local UI session, not full live-API conformance.

At the ready state the visible tablist had all four tabs in the approved
order, with Unobserved selected by default. Rendered keyboard checks passed
for ArrowRight, ArrowDown, ArrowLeft, ArrowUp, Home, and End. Each move
updated `aria-selected`, the sole `tabindex=0` stop, focus, and the active
panel relationship. Home and End showed a visible focus outline. Clicking
Speculative displayed its empty placeholder and selected state. No
assistive-technology test was performed.

At a 383 × 526 CSS-pixel mobile viewport (368-pixel content width), the
Speculative placeholder was usable, selected, and had no horizontal
overflow. The full-page capture is
`browser-validation/110-speculative-placeholder-mobile-reviewed-full.jpg`;
it is browser responsive emulation, not real-device evidence. The existing
invalid screenshot 103 was not reused. The corrected headless browser suite
was not run because no runner is packaged; prior 133/133 reported and
126/126 packaged browser results are not evidence for this corrected copy.

The Target-search fix does not populate the Speculative provider, qualify
species, change origin metadata, alter the Global observer exclusion, or
change the Stage 2A natural-language weather outlook. All nine protected
Stage 1/Stage 2A source hashes still match the frozen baseline. The original
candidate ZIP and frozen baseline ZIP remain unchanged. No commit, push,
deployment, or live-site change occurred. Stage 2B.1 remains pending owner
acceptance.

## Known limitations and deferred work

- The Speculative list is empty by design in this milestone; its provider
  returns an empty set. No GBIF, no qualification, no populated
  Speculative list, no evidence pills or evidence pages, no Find
  spotlight candidates (the §15 exception was not used and
  `src/find-a-species.js` is untouched), no host extraction, no
  Associates, no Local/Global, no Stage 3 work - the directive's §9 list
  remains deferred to its own milestones.
- Verification is headless-only, as in prior rounds; a manual
  visible-browser/device pass remains the stronger check and is still
  outstanding.
- The Prevernal-night title-bubble limitation from Phase 2 is unchanged
  (no layout change was authorized in this milestone).
- Design note: Unobserved now has two entry points (header Home and the
  Unobserved tab); the shell's activation marks both active together,
  which is the shell's established per-feature behavior. The unit and
  browser helpers assert active state per feature accordingly.
