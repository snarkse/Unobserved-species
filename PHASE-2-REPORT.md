# Stage 2A UI Refinement - Phase 2 Implementation Report

Implemented 2026-11-30 under the owner's approved Phase 2 implementation
directive (which approved the Phase 1 diagnosis and proposal in
`PHASE-1-DIAGNOSIS-PROPOSAL.md`, root causes RC1-RC6). Nothing was
deployed, committed, pushed, or uploaded; GitHub was not touched.

## Result in one paragraph

The split-visibility defect family is repaired at its root: the shell
now owns one activation mechanism and every presentation-changing path
in the app routes through it, so page-style and tab-style views can no
longer stack, strand the Home dashboard panel, or disagree about which
entry is active. The header is the mockup's compact masthead with the
title and geographic identity integrated, the four dashboard cards live
in a Home-only dashboard region, the primary navigation reads Home,
Discover, Information, Map (with saved layouts normalized to that
order), the fixed "20 per page" label is a working 10/20/50/100
selector, the +6h/+12h weather pills are replaced by one
natural-language outlook, and the curated theme system gained automatic
Morning/Midday/Evening modifiers for the day slot. All protected files
verify byte-identical.

## 1. Navigation order, label, and saved-layout normalization

- `src/features.js`: the registry order is now unobserved-species,
  find-a-species, information, area-map, recently-observed,
  saved-targets. The find feature's entry-point label is "Discover";
  its stable name stays "Find a species", its ID stays
  `find-a-species`, and its dependencies, views, and logic are
  unchanged.
- `src/layout.js`: `validateLayout()` now applies
  `normalizePrimaryPageOrder()` (exported, with `PRIMARY_PAGE_ORDER`):
  the positions occupied by the four primary pages in a stored layout
  are refilled in the approved relative order, preserving the relative
  order and enabled state of every other entry. No storage key, format,
  or version change - the same `tcus-layout-v1` record validates as
  before, and a layout stored in the superseded morning order
  (Home, Map, Find a species, Information) presents as Home, Discover,
  Information, Map on load (unit- and browser-verified).

## 2. Shell additions (src/shell.js) - the only changes there

- `activationVisibility(entries, featureId)` (pure): the complete
  show/hide set for an activation, computed from registry-declared
  views and surfaces alone - show is exactly the activated feature's
  declared views; hide is every other shell-managed view.
- `applyActivation(root, entries, featureId)`: applies that set to a
  DOM-like root and synchronizes the `active` class across ALL
  `[data-feature-entry]` elements, composing with the existing
  entry-presentation behavior.
- `tabViewVisibility()` is retained with its existing contract and
  tests. `shellEntries()`, `resolveOpen()` (refusal reasons and
  semantics), `existingViewIds()`, `missingDeclaredViews()`, and
  `applyShellEntries()` are untouched. The shell stays fully generic:
  no feature IDs, no surface-specific branches, no profile assumptions
  (a synthetic feature is exercised against both new functions in the
  unit suite).

## 3. App integration (src/app.js)

- One activation path: `openFeature()` resolves the open first
  (refusals - dependencies missing, missing declared views - notify and
  mutate nothing), runs the feature's opener hook (an opener may
  decline by returning false, again before any presentation change),
  then applies `applyActivation`, records the activation state, and
  runs the activator hook. `activateTabFeature()`, `showPage()`, the
  separate `currentView` state, and `updatePanel()` are retired.
- Discover's gating is now atomic: a failed gate (no user profile, no
  geographic profile, pool not loaded) explains itself with a notice
  and leaves the current presentation exactly as it was, instead of
  navigating to a gate message. On success the loading state renders
  inside the find view and the async computation proceeds as before.
- Back buttons route through the same mechanism (`goBack()`): they
  re-activate the last active tab feature, restoring its views, its
  active entry, and the Home dashboard. A direct `applyActivation`
  fallback covers only the cold-start case where `resolveOpen` cannot
  run (no populated registry), where the list view is already the
  visible view.
- State distinctions preserved: `activeFeatureId` (app logic),
  `activeSurface` (drives the Home dashboard region), and
  `lastTabFeatureId` (Home → Map → Home restores the previously active
  Home tab, including Targets with its shared list-view + targets-view
  presentation). `applyHomepagePlan()`'s fallback routes through
  `openFeature()`.

## 4. Compact masthead (index.html, styles.css)

- The tall banner header is replaced by a compact masthead
  (`clamp(108px, 12.5vw, 150px)` tall; 104px on small screens) using
  the EXISTING seasonal banner images - no new artwork, no change to
  banner image-to-palette associations. The banner layer keeps its
  existing ids inside the masthead, so the theme module's behavior is
  unchanged.
- `object-fit: cover` throughout (never stretched), with per-banner
  focal positions tuned from the subject analysis: autumnal day
  50% 70%, autumnal night 50% 55%, hibernal day 50% 68%, hibernal
  night 50% 45%, prevernal day 50% 40%, prevernal night 50% 50%.
- The application title ("Unobserved Species") and geographic identity
  ("Twin Cities Search Area · Minnesota & Wisconsin") are integrated
  into the masthead in a translucent theme-surface bubble, legible in
  both appearances; the four nav tabs sit directly beneath (12px gap).
  The masthead is identical on all four pages.

## 5. Home-only dashboard

- All four cards (species count, geographic county-area map, seasonal,
  weather) moved out of the header into a dedicated Home dashboard
  region (`#home-dashboard`) that is visible exactly while a
  tab-surface feature is presented and hidden - removed from document
  flow - on Discover, Information, and Map. Home dashboard geometry
  after a Map round-trip is byte-for-byte restored (browser-verified:
  1136 x 433 before and after).
- The geographic map card's functionality and assets are unchanged and
  not duplicated on the Map page; fixed-height Map viewports and the
  JPEG map assets are preserved. The utility bar remains in ordinary
  document flow at the end of the page content.

## 6. Theme: curated daypart modifiers (src/theme-manifest.js, src/seasonal-theme.js)

- Architecture unchanged and extended with data only: each populated
  DAY slot (Prevernal, Autumnal, Hibernal) now declares curated
  `dayModifiers` overlays for morning, midday, and evening, per
  appearance. `resolveUiTokens` gained an optional fifth parameter
  (the daypart); the overlays touch ONLY the environmental tokens
  surface, raised, border, control, and accentMuted - never text,
  text2, onAccent, controlSelected, accent, accent2, focus, or the
  data-bearing `card` token.
- Character: morning slightly warmer/brighter, midday clearer/more
  neutral, evening warmer amber/copper, exactly as directed.
- `daypartFor(now, sunrise, sunset)` (exported, pure): morning is the
  first quarter of daylight, midday the middle half, evening the
  final quarter; null outside the day or when sun times are unknown,
  in which case the unmodified daytime palette applies. The controller
  computes it from the sun times it already holds, on its existing
  60-second tick - no new API requests, timers, storage keys, or
  infrastructure, and no runtime image sampling anywhere.
- Banner and palette still correspond through the EFFECTIVE period:
  the same effective period (automatic or manual Sunrise/Moonrise)
  selects artwork and palette together; there is no artwork-only
  override state. `tcus-bg-override` storage shape and lifecycle are
  unchanged. Night slots carry no modifiers.
- Every overlay variant passes the existing WCAG thresholds in both
  appearances (unit-verified numerically: all text pairs >= 4.5,
  all UI pairs >= 3.0, across 3 seasons x 2 appearances x 3 dayparts).
- Preserved: device prefers-color-scheme default, saved preference
  wins, independently curated Light/Dark, stable token names, neutral
  fallback for unpopulated seasons/profiles, blank installs
  instantiate no populated-profile theme and write nothing, theme
  follows the active profile (never a viewed map).

## 7. Page size selector (directive section 5)

- The fixed "20 per page" label is replaced by an accessible
  `<select id="page-size-select">` offering 10 / 20 / 50 / 100
  (20 preselected). Changing it updates the displayed list
  immediately and resets pagination to page one; the choice is held
  in app state and persists across primary-page navigation for the
  session. No storage keys were added. It operates only on
  already-loaded local data - no additional iNaturalist requests -
  and ranking, ordering, filtering, sorting, and saved-target
  behavior are unchanged (`renderList` slices by the same state
  variable the selector sets).

## 8. Weather outlook (directive section 6)

- New pure module `src/weather-outlook.js`:
  `buildWeatherOutlook(hourly, nowMs, timeZone)` examines the
  wall-clock hours from the current hour through +12h in the profile
  timezone (the same frame the retired pills used) and returns one
  outlook: a short status phrase, one explanatory sentence, and a
  symbol kind where appropriate. Priority: precipitation moving in
  (named by kind and arrival hour) > precipitation clearing >
  precipitation continuing > a temperature swing of 6F or more >
  winds reaching 25 mph later > "Mostly stable". A meaningful
  temperature trend is appended to precipitation sentences.
  Insignificant fluctuations stay "Mostly stable"; fewer than four
  usable hours (or missing edge temperatures) returns null, and the
  card then says so cautiously ("Outlook unavailable - The forecast
  does not say enough yet to sum up the day.") rather than inventing
  a conclusion. Plain language throughout; the outlook is a general
  forecast, never a detectability recommendation.
- The +6h/+12h pills are gone from markup, rendering, and CSS. The
  mockup's day-ahead chips were NOT added, per the directive.
- The Open-Meteo request is byte-identical: every field it already
  requested is read by the outlook or another current feature
  (hourly weather_code, wind_speed_10m, temperature_2m; two forecast
  days are still needed for evening 12-hour windows), so no field
  was removed and no request was added. Find/Discover's own weather
  inputs live in protected `src/find-a-species.js`, which is
  untouched, and its behavior is unchanged.
- `selectForecastPills` remains in `src/weather-pills.js` as a tested
  utility but is no longer called by the app; `wallClockMs` and
  `localTimeMs` were exported from that module (additive only) so
  the outlook shares the exact wall-clock frame.

## 9. Working interpretations (stated, per the standing rule)

- "Home dashboard" visibility: the region is visible whenever a
  tab-surface feature is presented (the Home page, including its
  Recently observed and Targets tabs) and hidden on the three
  pill-surface pages. The directive's contrast is with Discover,
  Information, and Map; this also preserves the count's prior
  always-visible-on-tabs behavior.
- Daypart boundaries: first quarter / middle half / final quarter of
  the sunrise-to-sunset span (the directive named the three dayparts
  but not their boundaries).
- Discover gate refusals explain themselves via the app's existing
  notice mechanism instead of a gate page inside the find view -
  required by the directive's atomic-refusal rule.

## 10. Verification - exact counts

- Unit suite (`node --test tests/*.test.mjs`, run with
  TCUS_GEOMETRY_MASTER pointing at the retained Census master, so
  the geometry provenance test ran rather than skipping):
  **230 tests, 230 passed, 0 failed, 0 skipped.** (Baseline was 196;
  +34 net new/changed-scope tests: navigation-activation,
  weather-outlook, page-size, daypart-theme, plus updated pins in
  header-navigation, stage2-shell, stage2-corrections, and
  dashboard-refinements - each updated pin records its reason in the
  test file.)
- Browser suite (pinned Chrome for Testing 158, local-only network,
  `~/workspace/pw-tools/run-browser-tests-dashboard.mjs`):
  **114 checks, 114 passed, 0 failed.** (Baseline was 87; +27 net:
  the five mandated transition sequences, repeated cycles, Back
  coherence with non-default tabs, dashboard geometry restoration,
  masthead composition, saved-layout normalization, eight page-size
  checks, daypart end-to-end checks, outlook scenarios, and the
  screenshot tour.) Results: `browser-validation/results.json`.
- Coverage map: section 9.1 navigation - all mandated sequences,
  repeated transitions, tab changes, non-default-tab page navigation,
  last-tab restoration, Targets shared views, Back coherence, active
  indicators (exactly one active entry asserted at every step), Home
  dashboard geometry, no duplicate listeners or accumulated content
  (repeated Discover opens render identical content; species rows
  stable), saved-layout normalization, registry and missing-view
  safeguards (existing harness copies, still green), desktop and
  mobile, and sequences repeated after refresh. Section 9.3 theme -
  daypart boundaries, overlay token discipline, WCAG over every
  variant, controller end-to-end at stubbed morning/midday/evening
  instants, night and unknown-sun-times fallbacks, plus all
  pre-existing theme checks (override lifecycle, fade colors,
  blank-state theme behavior). Section 9.4 page size - each offered
  size, immediate update, pagination reset, navigation persistence,
  filter and sort interaction. Section 9.5 weather outlook -
  meaningful change, stable, insignificant fluctuation, cautious
  uncertainty, no pills remain, request unchanged (exactly one
  Open-Meteo request site, fields pinned), Find weather behavior
  unchanged (the find suite passes against the untouched module).
  Section 9.6 blank slate - only onboarding, zero storage writes, no
  Twin Cities assumptions, synthetic features compatible with the
  generic shell (all pre-existing blank/new-feature harness checks
  still green, plus unit coverage of the new shell functions against
  a synthetic feature).
- No test was skipped or left unrun in either suite.

## 11. Screenshots and the mockup comparison - differences itemized

Before (frozen Stage 2A baseline tree) and after (this build), Home /
Discover / Information / Map, desktop and mobile, Light and Dark -
32 files in `browser-validation/`: before `71-`/`75-`/`79-`/`83-`
series, after `55-`/`59-`/`63-`/`67-` series, plus
`53-phase2-home-desktop.png` and `54-phase2-pagesize-desktop.png`.

What matches the mockup: the compact landscape masthead strip with
integrated serif title and uppercase geographic subtitle; the four
nav tabs directly beneath in the approved order; the four dashboard
cards in a row beneath (count, map, season, weather) with the
mockup's grouping and proportions; the tab row and species list
below; the utility bar in flow at the foot.

Honest differences from the mockup:

1. **Masthead crop vs banner subjects.** At the strip's roughly
   7.6:1 aspect, a 1920x1280 banner shows only about a fifth of its
   height. Focal positions keep the treeline, lake, moons, the Great
   Horned Owl, and the Prevernal flight birds in frame, but the
   ground-level toggle animals - the Trumpeter Swan (autumnal day),
   Fisher (hibernal day), beaver (autumnal night), and American
   Woodcock (prevernal night) - fall below the crop. The mockup's
   own strip likewise shows landscape only. This is the one place
   the directive's "important subjects remain visible after
   cropping" is only partially met: in a strip this shallow, the
   treeline band and the ground-level animals are mutually
   exclusive, and the mockup's composition was followed. A different
   trade-off (for example, dropping the autumnal-day crop to the
   lake surface to include the swan's head and neck at the cost of
   the treeline) is a one-line change if the owner prefers it.
2. **Nav treatment.** The mockup draws four separate rounded tab
   pills with small icons; the app keeps its established single
   pill-track bar with a filled active segment and no icons. The
   order, placement, and prominence match; the iconography does not.
3. **Count card.** The mockup folds the sync control and status
   into the count card; the app keeps the established arrangement
   (count card, then the sync button and status pills stacked
   beneath it) from the morning's approved refinements round.
4. **Season card.** The mockup shows simple category chips; the app
   keeps its six-season wheel with the abbreviated date in the
   centre and the season track, per the established design.
5. **Weather card.** The outlook replaces the mockup's two
   day-ahead chips, which the directive explicitly rejected; the
   card's established grid (now, feels-like, high/low,
   precipitation, wind, sunrise/sunset, clock) is retained.
6. **Data values.** The mockup shows the pre-correction count
   4,194; the app shows the live pool (4,208 in production; 3 in
   the seeded test data used for screenshots).

## 12. Files changed and checksums

Modified: `index.html` (1a1d215db19c23c7ba9b90c2c40c7a33),
`styles.css` (1f8ee06098b39f78157a47b591f66b03),
`src/app.js` (4dcc2c9ccab039b0f9a843349828f348),
`src/shell.js` (8fa0eb6de698644a7b4c6715b0da1a0b),
`src/layout.js` (dd006e0bf6e7b4480be3669ab64c4512),
`src/features.js` (c5de7d2b936bc8900f02dabf2ac46766),
`src/theme-manifest.js` (e8f4a83e2b6d76f12da76e7000d8cdd8),
`src/seasonal-theme.js` (2e0f366ecaf2b5306f17d21bfbfaedb9),
`src/weather-pills.js` (7968d460c601c47939d59234c5980964,
additive exports only).

Added: `src/weather-outlook.js` (0a018f9d898fbebf690fd2ddf9dc1851),
`tests/navigation-activation.test.mjs`, `tests/weather-outlook.test.mjs`,
`tests/page-size.test.mjs`, `tests/daypart-theme.test.mjs`,
this report.

Updated tests: `tests/header-navigation.test.mjs`,
`tests/stage2-shell.test.mjs`, `tests/stage2-corrections.test.mjs`,
`tests/dashboard-refinements.test.mjs` (pin updates only where
Phase 2 superseded the pinned behavior, each with its reason
recorded in the file).

Protected - verified byte-identical to the Phase 2 baseline:
`src/data.js` MD5 1506decf99734a8d80c0064bab41ab75,
`src/find-a-species.js` MD5 eadd8b52277b0e5e2443212cc66cc6fc,
`src/profiles.js` MD5 9788523017eed0428a13333381b98a8a.
Also unchanged: `src/geo-map.js` (5dd748150452cc0d2e0279844d6930d1),
all data files, all banner assets, `config/county_colors.json`.

No unavoidable dependency on a protected file was encountered; no
protected file was edited.

## 13. Package

One complete ZIP reissued at `~/workspace/unobserved-species-dashboard.zip`,
extracted and diffed identical to the tested tree (see the delivery
summary for size, MD5, and SHA-256). It replaces the frozen Stage 2A
baseline ZIP at that path, as directed.

## 14. Limitations and remaining risks

- Headless-browser verification only (the standing safeguard): the
  pinned Chrome harness blocks all non-local requests and uses
  stubbed clock/weather; a manual visible-browser pass on the
  owner's device remains the stronger check, as before.
- The masthead crop trade-off in section 11, item 1, is a design
  judgment the owner may wish to revisit per banner.
- Daypart boundaries (quarter/half/quarter of daylight) are an
  interpretation of the directive's three named dayparts; they are
  isolated in one pure function and one manifest structure if the
  owner wants different boundaries.
- Saved layouts written by OLDER builds with non-primary entries
  interleaved among the four primary pages keep those entries'
  relative order; only the primary pages' relative order is
  normalized, as directed.
