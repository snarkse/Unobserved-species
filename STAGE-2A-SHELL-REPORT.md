# Stage 2A Shell Report - Final Shell Extensibility Correction

Date: 2026-11-29 (America/New_York). Scope: remove the hard-coded
feature-to-shell mappings (`TAB_FOR_FEATURE`, `PILL_FOR_FEATURE`) from
`src/app.js` and make the homepage shell genuinely feature-driven.
Local working copy only. No deploy, no git push/fetch, no GitHub
writes, live site untouched. Preserved ZIPs verified by md5 before and
after this work: Stage 1 `43f2d7a2844ab332f57a2ac1763f94a1`, first
Stage 2A `aa2b4d7018b583223ce88fe03b5593e1`, revised Stage 2A
`84e94225bf391054ee360f0fe1c45030` - all unchanged. This round ships
as `~/workspace/unobserved-species-stage2a-final.zip`.

## Test results (exact)

Full suite: **98 of 98 tests pass, 0 fail** (`node --test tests/*.test.mjs`).

Per file:

- `tests/api.test.mjs`: 9 of 9 (Stage 1, unchanged)
- `tests/migration.test.mjs`: 6 of 6 (Stage 1, unchanged)
- `tests/pool.test.mjs`: 9 of 9 (Stage 1, unchanged)
- `tests/profiles.test.mjs`: 22 of 22 (Stage 1, unchanged)
- `tests/refresh.test.mjs`: 3 of 3 (Stage 1, unchanged)
  - Stage 1 total: **49 of 49, unchanged**, including the
    byte-identical checkpoint fingerprint test.
- `tests/find-a-species.test.mjs`: 17 of 17 (Stage 2A, unchanged)
- `tests/stage2-architecture.test.mjs`: 12 of 12 (Stage 2A, unchanged)
- `tests/stage2-corrections.test.mjs`: 11 of 11 (one expectation
  corrected - see "One prior expectation corrected" below)
- `tests/stage2-shell.test.mjs`: 9 of 9 (NEW in this round)

All source files pass `node --check`.

## What changed

### The feature contract (src/features.js)

A feature now supplies everything the shell needs through one
contract, validated at registration:

- `id` - stable kebab-case identifier.
- `name`, `description` - display metadata.
- `dependencies` - named context dependencies.
- `settings` - the feature's own default settings.
- `surface` - 'tab', 'pill', or null.
- `entryPoint` - NEW: `{ label, views }`, the feature's shell entry
  point and its associated view(s): `label` is the entry point text;
  `views` names the ids of the view elements the feature owns (one
  for a pill feature; one or more for a tab feature - activating the
  tab shows exactly its views among the shell-managed tab views).

In the page markup, entry-point elements carry the generic attribute
`data-feature-entry="<feature id>"` and view elements carry
`data-feature-view="<feature id>"`, so the shell discovers them
generically.

**The view-implementation distinction, stated plainly:** the shell
composes entry points from this contract; it does not invent views. A
feature that declares a surface but no `entryPoint` has no view
implementation, so the shell presents NO entry point for it - a button
that opens nothing would be broken and misleading. Giving such a
feature an entry point means supplying its view markup/renderer and
declaring `entryPoint`; neither step touches the shell or any other
feature. A test (shell 7) proves the view-less case end to end.

**Built-in order corrected:** the registry's built-in order is the
default homepage order, but it listed `area-map` before `information`
while the header the page actually renders has always been Find a
species, Information, Map. The built-ins are now in the established
homepage order, so the layout the shell arranges from genuinely
represents the existing homepage. Each built-in also declares its
`entryPoint`; `saved-targets` declares both of its established views
(`list-view`, which it shares with Unobserved, plus `targets-view`),
preserving the Targets tab's existing presentation exactly.

### The generic shell (src/shell.js, NEW)

No feature ids, no per-feature branches or mappings - a test asserts
the module's source names no feature at all. It consumes
`homepagePlan()` (registry + saved layout + live context) and
provides the whole mechanism the app runs:

- `shellEntries(layout, registry, context)` - one entry per enabled
  feature in saved layout order: surface, label, owned views,
  runnability and missing dependencies, and presentability (surface
  AND view implementation).
- `applyShellEntries(root, entries)` - the DOM half: discovers entry
  elements through `data-feature-entry`, shows and re-sequences the
  presented ones within their containers into saved layout order,
  hides every other discovered entry element (disabled, gated,
  view-less, unregistered). Non-entry siblings (the Sync button) are
  never moved.
- `resolveOpen(entries, featureId)` - whether a feature may open now,
  and into which views; refusals name their reason (`not-in-plan`,
  `no-surface`, `no-view-implementation`, `dependencies-missing`
  with the missing list).
- `tabViewVisibility(entries, featureId)` - tab activation shows
  exactly the activated feature's declared views against the union of
  all tab features' declared views.

### The app wiring (src/app.js)

- `TAB_FOR_FEATURE` and `PILL_FOR_FEATURE` are deleted, as is the
  slug-based `showTab`. The active tab is now tracked by feature id.
- `applyHomepagePlan()` applies `applyShellEntries` and, once data
  exists, moves the active tab to the first presented runnable tab
  feature when its own is unavailable.
- `openFeature(featureId)` is the single generic open path, bound once
  to every `[data-feature-entry]` element: resolve the open, activate
  (tab) or open (pill), refuse with a stated reason when gated.
- Behavior beyond the generic open is supplied by the features' own
  wiring through two hook maps in the composition root
  (`featureOpeners`, `featureActivators`, registered in `init` next to
  the features' wiring): Find a Species registers its compute-then-
  render opener; each tab feature registers its render-on-activation.
  The shell mechanism never reads these maps, and a feature without a
  hook gets the generic behavior - show its declared view. Registering
  a hook is part of a feature's own implementation, not a shell
  change: the shell contains no feature-specific code to edit.
- Everything else in the app is untouched: Stage 1 sync, pagination,
  retries, checkpointing, migration, Find a Species logic, blank-
  installation safeguards, and the weather refactor behave as before
  (the blank state still returns before any entry point is bound).

### Markup (index.html)

The three tab buttons and three header pills carry
`data-feature-entry`; the six feature views carry `data-feature-view`
(`list-view` is tagged for both of its features). The obsolete
`data-tab` attributes are removed. No other markup, text, or styling
changed; `styles.css` is untouched.

## Acceptance tests (the review's eight points)

All in `tests/stage2-shell.test.mjs`, exercising `src/shell.js` - the
exact functions `src/app.js` calls - against a stand-in DOM that
implements only the DOM surface the shell uses (querySelectorAll,
getAttribute, style, appendChild with real re-parenting semantics):

1. **Original order** - the default plan and the applied fake DOM
   both render tabs [Unobserved, Recently observed, Targets] and
   pills [Find, Information, Map]; a companion test parses the real
   `index.html` and asserts the same order in the actual markup, that
   every declared view is tagged `data-feature-view` for its feature,
   and that `src/app.js` contains no `TAB_FOR_FEATURE` /
   `PILL_FOR_FEATURE` and binds `[data-feature-entry]`.
2. **Layout order governs** - reordering the saved layout reorders
   the fake DOM's actual entry elements, tabs and pills alike.
3. **Disabled removes the entry point** - the element is hidden, the
   applied summary excludes it, and `resolveOpen` refuses it.
4. **Missing dependency prevents opening** - with no species pool,
   Unobserved is hidden and `resolveOpen` returns
   `dependencies-missing` naming `species-pool`; a feature whose
   dependencies are met still opens.
5. **New feature, no shell change** - a `field-journal` pill is
   registered, enabled in the layout, and given markup; the shell
   presents it in position and resolves its open, and the test
   asserts `src/shell.js` names no feature (new or built-in).
6. **Generic open works** - a new tab feature with its own entry
   point and view opens through `resolveOpen` + `tabViewVisibility`:
   exactly its view shows, the built-in tab views hide; the same
   computation reproduces the established Targets/Unobserved view
   behavior.
7. **No view, no entry point** - a registered, enabled, surfaced
   feature without `entryPoint` is marked unpresentable, its element
   (if any) is hidden, and its open is refused as
   `no-view-implementation`; malformed `entryPoint`s throw at
   registration.
8. **Blank installation intact** - in a blank context every entry is
   unrunnable, the shell presents nothing, and every built-in open is
   refused; the prior rounds' blank-state tests also pass unchanged.

## One prior expectation corrected

`tests/stage2-corrections.test.mjs` asserted the default plan's pill
order as [find-a-species, area-map, information] - the registry's
Stage 2A draft order, which never matched the rendered header. With
the built-in order corrected to the established homepage order, that
one expectation now reads [find-a-species, information, area-map],
with the reason recorded in the test. No Stage 1 test was touched;
no other Stage 2A expectation changed.

## Browser validation - UNAVAILABLE, stated explicitly

Browser validation was **not performed**. The only Chromium in this
environment is the platform's managed payload at
`/opt/meta-chromium`, which refuses standalone startup ("Hatch WebGL
domain policy is required for browser startup", with and without
WebGL-disabling flags); there is no other browser binary and no
Playwright/Puppeteer installation. A CDP-driven validation script
(default homepage cold start and with a seeded cache, entry-point
clicks, blank state) was prepared but could not be run. The unit
tests above are NOT browser acceptance testing: they verify the
shell mechanism the app runs, the real markup's contract attributes
and order, and the app's source-level use of the generic mechanism -
not the rendered page in a real browser. That remains the one
unverified surface of this correction, as it has been throughout
Stage 2A.

## Changed and new files

- `src/shell.js` - NEW: the generic shell mechanism.
- `src/features.js` - the `entryPoint` contract + validation;
  built-in `entryPoint` declarations; built-in order corrected to
  the established homepage order.
- `src/app.js` - mappings and `showTab` deleted; shell-driven
  `applyHomepagePlan`, `openFeature`, `activateTabFeature`; hook
  registration in `init`; active tab tracked by feature id.
- `index.html` - `data-feature-entry` / `data-feature-view`
  attributes; obsolete `data-tab` attributes removed.
- `tests/stage2-shell.test.mjs` - NEW: 9 shell acceptance tests.
- `tests/stage2-corrections.test.mjs` - one expectation corrected
  (pill order; see above).
- `STAGE-2A-SHELL-REPORT.md` - NEW: this report.

Unchanged: `src/data.js`, `src/profiles.js`, `src/layout.js`,
`src/find-a-species.js`, `styles.css`, `data/`, `images/`,
`scripts/`, `package.json`, all Stage 1 behavior, and the three
preserved ZIPs on disk.

## Preserved behavior and remaining limitations

- Stage 1 observation collection, sliding-window pagination, retry
  rules, checkpointing/fingerprint, and migration: untouched, 49/49.
- Twin Cities configuration and default homepage layout: unchanged;
  the default shell output is the existing homepage, entry order
  included.
- Find a Species ranking, eligibility, caching, and weather logic:
  untouched (its open still runs through its own registered opener
  and its own gate).
- Blank-installation safeguards: untouched and re-verified at the
  shell level (test 8).
- Operational multi-profile data switching: still explicitly
  deferred, exactly as documented in the corrections round.
- GBIF, Vacation Mode, visual onboarding, and the visual layout
  editor: still out of scope, not introduced.
- Remaining limitation: no real-browser rendering validation (see
  above) - the rendered appearance of the shell-driven homepage in a
  browser is verified by mechanism and markup tests only.
