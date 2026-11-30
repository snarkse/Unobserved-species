# Refined Balanced Dashboard - Completion Report

Implemented 2026-11-30 in the new working copy `~/workspace/unobserved-species-dashboard/`, extracted from the preserved integrated baseline (`unobserved-species-integrated.zip`, MD5 `12b94cce4d68515bd55c806f012968e5`). Local work only: no GitHub changes, no deployment, no live-site changes. Governed by `REFINED-DASHBOARD-SPEC.md` (D1-D6) and `REFINED-DASHBOARD-AUDIT.md`.

## Milestone status

| # | Milestone | Status |
|---|---|---|
| 1 | Geometry asset preparation | Complete |
| 2 | Dynamic adaptive theme tokens (D6) | Complete |
| 3 | Dashboard composition | Complete |
| 4 | Static geographic map card | Complete |
| 5 | Fixed bottom utility bar (D5) | Complete |
| 6 | Search/species-list responsive composition | Complete |
| 7 | Full regression and visual verification | Complete - 143/143 unit, 60/60 browser |

## What was built

**M1 - Geometry.** `scripts/prepare-geometry.mjs` (offline, reproducible; run twice, byte-identical output) reads the master `~/workspace/twin-cities-unobserved-species/data/counties.json` (MD5 `9de336f8036cf8c121b9ae8852c878dc`, untouched) and writes `data/county-geometry.json` (676,064 bytes, MD5 `3da4c65ee877eac39bd0eacb46784800`): all 159 MN/WI counties (87 + 72), exactly the 35 configured search counties flagged included, coordinates rounded to 5 dp, MN/WI state outlines derived by edge cancellation (MN 1 closed polyline, WI 6), provenance (source MD5, process, counts, anchor key) embedded. Anchor `Ramsey, MN` is read from the config centre, never hardcoded in the asset. Provenance and the preparation process are documented in `GEOMETRY.md`. One honest correction: the real latitude span reaches 49.38436 (Minnesota's Northwest Angle), so the geometry test asserts 42.4-49.4 rather than the brief's approximate 47.1 ceiling.

**M2 - Dynamic theme tokens (D6).** `src/theme-manifest.js` now carries, per populated slot, a full interface palette - the twelve required tokens (surface, card, raised, text, text2, border, accent, accent2, accentMuted, control, controlSelected, focus) plus `onAccent` - in independently curated light AND dark variants drawn from each banner's own colour family, plus a neutral fallback pair whose values are the application's original base palette. `resolveUiTokens()` resolves profile collection → season → banner/period → appearance and never borrows a palette across seasons or collections. `src/seasonal-theme.js` applies the resolved set at runtime as inline CSS custom properties over the application's existing semantic variables (`cssVarsFor`), re-applying when the appearance changes (MutationObserver on `data-theme`). Hard-coded component surfaces were rewired onto the variables (weather card gradient, weather-hour chips, hero surface, toast, filter accent rule). Deliberately NOT themed (documented in code): county colours, ECO_SEASONS colours, status pills (rarity/recency/introduced), sync-state colours, Find verdict colours. All variants pass automated WCAG contrast checks in the unit suite (text pairs ≥ 4.5, accent/focus ≥ 3.0).

Precision note on D6: the styles.css banner token tables from the aesthetic integration remain in the stylesheet because the preserved test suite requires their values verbatim; they now serve only as the pre-script first-paint fallback for the banner's own fade/bubble values. Runtime delivery - the primary mechanism - is the dynamic resolver above, and no component palette depends on the CSS tables once the module has run. No new selector-table system was added, and the resolver contains no Minnesota/Twin Cities hardcoding.

**M3 - Composition.** The hero top is now a flex row of four cards - Species Count | Geographic Map | Season | Weather (targets: 1200 px content width, 12 px radius/gaps, 16 px padding, count 52 px desktop / 38 px mobile). `#season-track` moved inside the season card (same ID, same rendering code). Season/Weather remain inside `#hero-panel`, whose show/hide semantics are byte-for-byte the previous logic: Unobserved dashboard only (verified in the browser suite on Information, Map, and Find views); the count and map cards stay in the shared header on all views. At ≤1080 px the row wraps 2×2; at ≤760 px it stacks in exactly the order count, map, season, weather (browser-verified by document position). The count card is an opaque themed card; the per-element banner bubbles inside it are retired.

**M4 - Map card.** New module `src/geo-map.js` (pure, presentation-only): equirectangular projection scaled by cos(mean latitude); search-area counties filled with exactly their `data/county_colors.json` hex (browser-verified: the rendered fill set equals the file's 35 hex values); neighbouring counties faint (fill-opacity .45, boundary stroke-opacity .28 - inside the spec's 20-35% boundary band); state outlines at 57% opacity; anchor county (read from the active profile's centre) with a ~3 px-equivalent outline and a star whose centroid is unit-tested to lie inside the anchor polygon; state labels; a four-item legend (anchor / search area / other counties / state boundary). The card keeps its own parchment surface (#E8E0C9 light / #263B39 dark) while county colours are never themed. The SVG is static by construction - no links, handlers, or controls (unit- and browser-checked). D4: when the geometry asset is missing or unusable, the card keeps its dimensions and shows the placeholder text ("Map not currently available… will appear here automatically once its geometry is available"); a valid asset on a later load renders the map with no code change (browser-verified against a geometry-less copy). The existing Map VIEW, its JPEG assets, framing, and interactions are untouched.

**M5 - Utility bar.** `#theme-toggle`, `#zoom-select`, and the Sunrise/Moonrise group (`#bg-toggle`, unchanged element and semantics) are consolidated into `#utility-bar`, fixed to the viewport bottom on all views and seasons, surfaced from the resolved theme tokens, with safe-area insets. The banner group (and its divider) shows only when the active profile has at least two actual banner choices for the current season (D5) - shown in Autumnal/Hibernal, hidden in the four neutral seasons (browser-verified). Content reserves bottom padding (96 px desktop / 150 px mobile) so the bar never covers a page end (browser-verified: footer fully reachable, 20 px clearance). The toast now sits above the bar. `tcus-bg-override` / `tcus-theme` semantics and the override's sunrise/sunset expiration are unchanged (all inherited lifecycle checks pass). The deliberate, recorded behaviour change from the baseline: Display options are no longer hidden on the Map view - the bar is available there, as D5 requires. No new storage keys (key set verified identical to baseline).

**M6 - Search/list.** At ≥901 px the list view is a two-column grid (300 px filter sidebar beside results; the filter grid collapses to one column inside the sidebar); below that it stacks as before. Control IDs, order, behaviour, species-card content, and row dimensions are unchanged (browser-verified column geometry).

## Files added

- `data/county-geometry.json` - prepared geometry asset (M1)
- `scripts/prepare-geometry.mjs` - reproducible offline preparation (M1)
- `GEOMETRY.md` - provenance and process (M1)
- `src/geo-map.js` - static map card renderer (M4)
- `tests/geometry.test.mjs` (6 tests), `tests/theme-dynamic.test.mjs` (7 tests), `tests/geo-map.test.mjs` (5 tests) - new test files only; no existing test file was modified
- `browser-validation/` - fresh screenshot set and `results.json` from the dashboard harness run
- `REFINED-DASHBOARD-REPORT.md` - this report

## Files modified

- `src/theme-manifest.js` - UI token sets per slot + fallback pair + `resolveUiTokens` (existing exports and values untouched)
- `src/seasonal-theme.js` - runtime token application, appearance observer, D5 two-choice visibility rule (existing pure functions and override lifecycle untouched)
- `src/app.js` - map-card wiring (`initGeoMapCard`), `#season-track` host change is markup-side; `updatePanel` no longer hides display controls on the Map view (superseded by the utility bar); blank state hides `#utility-bar`
- `index.html` - count-card class, `#geo-map-card` slot, season-track inside the season card, utility bar markup (all existing IDs preserved)
- `styles.css` - dashboard sections M3-M6 appended; hard-coded surfaces rewired to theme variables (M2)

## Test results

- **Unit: 143/143 pass** (`npm test`) = 125 baseline (unchanged files) + 6 geometry + 7 dynamic-theme + 5 geo-map.
- **Browser: 60/60 pass** - the 47 inherited checks (default, shell, targets, information, map view, find, missing-view, new-feature, blank, full theme suite) plus 13 new dashboard checks (composition, runtime tokens light/dark/fallback, map colour fidelity, panel per-view scope, utility bar presence/clearance/zoom persistence, two-column layout, mobile stacking order, D4 placeholder). Harness: `~/workspace/pw-tools/run-browser-tests-dashboard.mjs` (adapted copy; pinned Chrome for Testing 158.0.8127.88 / Puppeteer 25.19.0; all non-local requests blocked - fonts.googleapis.com, moumn.org, api.open-meteo.com, api.inaturalist.org; temporary browser profile removed after the run). One harness-side fix during verification: the inherited appearance block leaves a Moonrise override in the shared browser profile, so the new dashboard blocks clear leaked preference state before asserting sun-rule state - the application's override behaviour itself is unchanged and its lifecycle checks pass.
- **Protected files: byte-identical** to the integrated baseline at the final comparison - `src/data.js` `1badf326f64effe7e729bcaf2c444f0f`, `src/features.js` `88193d2087f00598aba6d6a7a04f619f`, `src/shell.js` `9f05aed4e2e89db55e8bf5c481be8cf5`, `src/layout.js` `22f661aa790b20b85f1da6dfd5e50632`, `src/profiles.js` `9788523017eed0428a13333381b98a8a`, `src/find-a-species.js` `eadd8b52277b0e5e2443212cc66cc6fc`. No stop-and-document event occurred; no protected change was needed.
- **Exclusions verified absent:** no Local/Global functionality, controls, or labels (D1 - deferred to Stage 2C); no Associates; no new storage keys; Global-only exclusion behaviour unchanged (all inherited checks pass).
- **Preserved ZIPs re-verified unchanged** at delivery (see the delivery note for values).

## Screenshot inventory (`browser-validation/`)

Inherited set 01-13 and 20-27 (regenerated), plus the spec §9 dashboard set: `30-dashboard-desktop.png`, `31-dashboard-mobile.png`, `32-autumnal-sunrise-light.png`, `33-autumnal-sunrise-dark.png`, `34-autumnal-moonrise-light.png`, `35-autumnal-moonrise-dark.png`, `36-hibernal-sunrise.png`, `37-hibernal-moonrise.png`, `38-neutral-fallback-light.png`, `39-neutral-fallback-dark.png`, `40-map-placeholder.png`, `41-utility-bar-long-page.png`, and `results.json`.

## Deviations, limitations, unverified behaviour

- Final aesthetic approval is Elijah's and remains pending; this report claims functional and data fidelity, not visual approval. Palette values are curated approximations from the banner artwork, per D6.
- Headless Chromium verification is not a manual visible-browser test, not a real-device test, and not live API verification: all external requests were blocked and weather was stubbed, exactly as in the baseline validation. iNaturalist/Open-Meteo live behaviour is unverified here.
- The weather card's sunrise/sunset display under the stubbed payload reflects the baseline application's existing parsing (unchanged by this project).
- Map legibility was checked at 1280 px and 390 px widths in headless Chromium; intermediate widths use the 2×2 wrap at ≤1080 px, checked by layout rules rather than a dedicated screenshot.
- The legacy `.display-options` CSS rules remain in styles.css but match no element (the controls live in the utility bar now); they are inert.
- The dashboard ZIP is a local deliverable for Elijah's review and manual upload workflow; nothing was deployed.


---

## Addendum - Prevernal banners integrated (2026-11-30)

Elijah supplied the two Prevernal banner artworks on 2026-11-30. The Prevernal slot of the twin-cities collection is now populated; the banners appear purely from the app's existing season reckoning (`ecologicalSeason()` - the calendar and its boundaries are unchanged). Local work only: no GitHub, no deployment, no Space changes.

### Assets

A format conversion was applied - PNG to WebP at quality 92 (PIL, method 6), with no resizing, no cropping, and no recoloring. This is a format conversion, not an art change. Both outputs verified as WebP, 1920x1280.

| Slot | Source (media library) | Source MD5 | Source bytes | Installed asset | WebP MD5 | WebP bytes |
|---|---|---|---|---|---|---|
| Prevernal day | `minnesota-prevernal-day-1920x1280.png` (PNG, 1920x1280, RGB) | `b526f9d47f53c29cd83d4a9801823922` | 2,601,903 | `backgrounds/twin-cities/prevernal/day.webp` | `1bbb973cb3fdeb3dc33c9d209008cb65` | 284,416 |
| Prevernal night | `prevernal-night-exact-source-top-stars-1920x1280.png` (PNG, 1920x1280, RGBA) | `abaa84e28bf023e7e34b68053655c49a` | 1,916,034 | `backgrounds/twin-cities/prevernal/night.webp` | `c14e9a07ce0881dac9fded0539b21ff5` | 182,374 |

### Manifest changes (`src/theme-manifest.js` - the only source file changed)

- The `prevernal` slot is populated with the two asset paths above and the toggle animal names: day **American Robin**, night **American Woodcock**.
- Two new token sets (`prevernalDayTokens`, `prevernalNightTokens`) follow the exact structure of the autumnal/hibernal sets: the twelve required UI tokens plus `onAccent`, in independently curated light and dark variants, plus fade / fade-band / bubble / header-accent / band values. Tones were sampled from the actual artwork (day: pale sky `#adc3e1` and lake steel-blue `#7897b2` families, warm shore fade-band `#9e9089`, robin-orange secondary accent; night: deep navy `#13233b` / `#1f3251` family, ice blue-grey `#4d6182`, bottom-edge fade-band `#3b4559`) and curated for legibility - all variants pass the suite's WCAG contrast assertions.
- **No resolver change was needed or made:** `resolveTheme` / `resolveUiTokens` are data-driven and picked the new slot up as-is. **No CSS was added:** banner display and layout key off the generic `html[data-banner-season]` attribute, and runtime inline custom properties (D6) are the primary token delivery. One honest consequence: the legacy styles.css first-paint token tables still cover only Autumnal/Hibernal, so a Prevernal first paint uses the default pointers until the theme module runs (the same pre-script interval that exists by design); no season-specific CSS table was added for Prevernal, per the integration instruction.
- The manifest header comment and the seasons comment were updated to record that three seasons (Vernal, Estival, Serotinal) remain deliberately unpopulated.

### Consequences verified

- **D5 toggle in Prevernal:** with two real banner choices, the Sunrise/Moonrise group is now shown in Prevernal (browser-verified, day and night states, `controlHidden === false`); it remains hidden in the still-unpopulated seasons.
- **Neutral fallback intact:** Vernal, Estival, and Serotinal still resolve to `THEME_FALLBACK` / `FALLBACK_UI_TOKENS` (unit-asserted), and the browser suite's Estival fallback checks and neutral-fallback dashboard checks pass unchanged. The fallback examples in the suites were already Estival-based, so no fallback example had to be moved.

### Changed existing tests (each listed with its reason)

This is an artwork-population change, not a weakening: no assertion was removed without a populated-state counterpart, and total coverage grew (see counts below).

Unit suite:
1. `tests/theme-manifest.test.mjs` - header comment: "the four approved banner assets" → "the six approved banner assets" (documents this population change).
2. `tests/theme-manifest.test.mjs` - the `POPULATED` table gained the two Prevernal rows (asset paths + animals); the loop-driven tests over that table (populated slots resolve to the approved assets/animals; every populated token set carries light and dark variants; no asset path escapes the collection layout) now cover six slots instead of four.
3. `tests/theme-manifest.test.mjs` - "unpopulated seasons resolve to the neutral fallback, never borrowed artwork": `Prevernal` removed from the season list because it is now populated; Vernal, Estival, and Serotinal remain asserted as fallback for both periods.
4. `tests/theme-manifest.test.mjs` - "season names match case-insensitively": positional lookups updated `POPULATED[0]` → `POPULATED[2]` (Autumnal day) and `POPULATED[3]` → `POPULATED[5]` (Hibernal night) purely because the Prevernal rows were inserted above them; the asserted values are unchanged.
5. `tests/theme-dynamic.test.mjs` - the `SLOTS` table gained Prevernal day/night; the completeness, independent-curation, and WCAG contrast tests now cover six slots / fourteen variants (was four slots / ten variants, fallback pair included in the contrast test both times).
6. `tests/theme-dynamic.test.mjs` - "unpopulated seasons and unknown collections resolve to the neutral fallback pair": `Prevernal` removed from the season list (now populated); Vernal, Estival, and Serotinal remain asserted.

Browser harness (`~/workspace/pw-tools/run-browser-tests-dashboard.mjs`):
7. Season-boundary agreement check: the 2026-03-01 case's expected banner season changed from `null` to `'prevernal'` - the panel season (Prevernal) and the banner season must still agree, and Prevernal now has a banner. The other eight boundary dates are unchanged.

New browser checks added (4): Prevernal day by the sun rule with day tokens and the toggle shown (D5); Prevernal control aria-labels naming American Robin / American Woodcock; Prevernal day under dark appearance applying the dark Prevernal palette; Prevernal night by the sun rule with the toggle shown.

### Test results

- **Unit: 143/143 pass** (`npm test`). The test-case count is unchanged because the populated/fallback tests are loop-driven; their assertion coverage expanded as itemized above (six populated slots, fourteen contrast-checked variants).
- **Browser: 64/64 pass** (was 60/60: the 60 inherited checks, with the boundary expectation updated per item 7, plus the 4 new Prevernal checks). Harness: `~/workspace/pw-tools/run-browser-tests-dashboard.mjs`, pinned Chrome for Testing 158.0.8127.88 / Puppeteer 25.19.0, no new downloads, all non-local requests blocked, temporary profile removed after the run. `browser-validation/results.json` regenerated.
- **Protected files byte-identical** to the integrated baseline, re-verified after this change: `src/data.js` `1badf326f64effe7e729bcaf2c444f0f`, `src/features.js` `88193d2087f00598aba6d6a7a04f619f`, `src/shell.js` `9f05aed4e2e89db55e8bf5c481be8cf5`, `src/layout.js` `22f661aa790b20b85f1da6dfd5e50632`, `src/profiles.js` `9788523017eed0428a13333381b98a8a`, `src/find-a-species.js` `eadd8b52277b0e5e2443212cc66cc6fc`. Only `src/theme-manifest.js` changed among source files; `src/seasonal-theme.js`, `src/app.js`, `index.html`, and `styles.css` are untouched.
- **Preserved ZIPs re-verified unchanged:** integrated `12b94cce4d68515bd55c806f012968e5`, candidate `60906b29f27d0a5166b1e96bf9b8e0cb`, Stage 1 `43f2d7a2844ab332f57a2ac1763f94a1`, stage2a-final `a25b93c93937894628e59748dbfb0afc`, Space export `0c6f818c0841acce86441b3951d4e6b7`.

### Screenshots added (`browser-validation/`)

- `42-prevernal-day-desktop.png` - Prevernal Sunrise (robin banner) behind the dashboard, toggle shown.
- `43-prevernal-night-desktop.png` - Prevernal Moonrise (woodcock banner) by the sun rule.
- `44-prevernal-day-dark-desktop.png` - Prevernal day banner under dark appearance (dark Prevernal palette).

### Delivery

The dashboard ZIP is reissued at `~/workspace/unobserved-species-dashboard.zip` (same filename, replacing the pre-change package) containing this addendum, the two new assets, and the three new screenshots; its size, MD5, SHA-256, and file count are reported in the delivery handoff (a package cannot carry its own checksum). Final aesthetic approval remains Elijah's; headless verification is not a manual visible-browser or real-device test, and no live API behaviour was exercised (all external requests blocked, weather stubbed, as in the baseline validation).


---

## Addendum - Final refinements before visual approval (2026-11-30)

Three narrowly scoped refinements requested by Elijah after the Prevernal integration. Local work only: no GitHub, no deployment, no Space changes. The pre-refinement package (dashboard ZIP MD5 `e53902ff82488bb9f36b8af888af8356`) is the comparison point for the file diff below.

### Refinement 1 - Uniform search-area colour on the geographic map card

The multicoloured county display was too visually cluttered at mobile dimensions. The map renderer (`src/geo-map.js`) now paints all 35 configured search-area counties in ONE uniform fill derived from the active geographic profile's Anchor County colour in `county_colors.json`:

- The anchor is resolved from the profile exactly as before (the active profile's centre county); nothing about Ramsey County, Minnesota, or any hex value is hardcoded in the renderer. For the current Twin Cities profile the uniform fill resolves to the anchor's assigned colour, `#17573A` ("Capitol Canopy", Ramsey, MN) - observed in the browser evidence, not coded.
- The Anchor County stays distinct through its existing stronger outline and prominent star marker.
- Internal county boundaries remain legible against the uniform fill: the renderer picks the boundary stroke tone from the fill's relative luminance (light stroke on dark fills, dark stroke on light fills, so a future profile with a light anchor colour stays legible) and the stroke width rose from .012 to .016 viewBox units. Verified visually in the desktop and mobile screenshots.
- Neighbouring counties stay neutral and subdued, state boundaries and the geographic context are preserved, and the geometry, projection, card framing, responsive behaviour, and static non-interactive construction are unchanged.
- `county_colors.json` is NOT modified (MD5 `d9bbf1ae2d7b9502b893a67c20f2aa7d`, byte-identical to the pre-refinement package), and no individual assignment was removed or overwritten anywhere; the per-county colours still appear in the Information view's county key, a different presentation that is untouched. Only the map renderer's fill choice changed.
- The legend now reads "Search area (35 counties, in the anchor county's colour)" and its swatch is painted with the resolved uniform fill inline, replacing a hardcoded swatch colour in `styles.css`.

Changed files for this refinement: `src/geo-map.js`, `styles.css` (two rules: the included-county stroke now consumes the renderer-supplied `--geo-area-stroke` custom property, and the legend swatch's hardcoded background was removed), plus the tests and harness below.

### Refinement 2 - Portable geometry provenance testing

Independent review found that the geometry provenance test read the master county geometry from an absolute home-directory workspace path that does not exist in a review environment. `tests/geometry.test.mjs` now resolves the master portably: the `TCUS_GEOMETRY_MASTER` environment variable when set, otherwise the sibling project checkout next to this working copy (`../../twin-cities-unobserved-species/data/counties.json` relative to the test file). The old test was split in two so no substantive assertion was lost:

- "provenance records the master source and preparation process" always runs: source string, `preparedBy`, coordinate rounding, and that `sourceMd5` is a well-formed MD5 recorded at preparation time.
- "the recorded provenance MD5 matches the master file itself" keeps the original MD5-equality assertion verbatim and runs whenever the master is resolvable; only when the master is genuinely absent does it skip, with an explicit message naming the path tried and the environment variable to set.

Verified in three environments (exact counts in the results section): in this workspace the sibling checkout resolves, so the MD5 check RUNS (0 skipped); in a clean extraction of the package outside the workspace it skips with the explicit message while all other tests pass; in that same extraction with `TCUS_GEOMETRY_MASTER` pointed at the real master it runs and passes (0 skipped).

### Refinement 3 - Mobile utility-bar clearance review

Elijah's mobile screenshot appeared to show the fixed utility bar overlapping the season card in the initial viewport. Measured carefully at 390x844 in the browser harness (new check, below):

- **Verdict: verified compliant - no defect found, no code change required.** What the screenshot shows is the expected behaviour of a `position: fixed` bar: it overlays the bottom edge of the viewport while content scrolls beneath it. At rest the season card's bottom (y=956) sits below the bar's top (y=739) - and below the 844px fold itself, so part of the card is necessarily off-screen at scroll 0 regardless of the bar.
- Nothing is permanently obscured: scrolled by the measured amount, the season card sits fully above the bar (card bottom 733 vs bar top 739, card top 434), and at the end of the page the footer clears the bar by 45 px (footer bottom 694 vs bar top 739). The clearance budget is the mobile bottom padding of 150 px plus the safe-area inset, against a measured bar height of 95 px plus its 10 px bottom offset.
- The fixed positioning was not removed and the bar was not moved into document flow. A fresh screenshot, `45-mobile-season-card-above-bar.png`, shows the season card scrolled fully above the bar with every element readable.

### Changed tests (each with its reason)

Unit suite (`tests/geo-map.test.mjs`, `tests/geometry.test.mjs`):
1. `geo-map.test.mjs` - "every rendered search-area fill equals county_colors.json exactly" REPLACED by "every search-area county renders in the one uniform fill derived from the anchor county colour", per Elijah's explicit design change in Refinement 1: it now asserts the model's uniform fill equals the anchor's assigned hex, that exactly one fill is used across all 35 counties, and that the SVG paints no non-anchor county with its individual colour. The previous assertion described behaviour Elijah directed to change; the replacement asserts the new intended behaviour at the same strength.
2. `geo-map.test.mjs` - NEW test "the uniform fill is presentation-only - the colour assignments stay intact and unmutated": the colours file still holds 35 distinct per-county hexes (the data was not collapsed), and building the model does not mutate the assignments object.
3. `geometry.test.mjs` - the provenance test was split as described in Refinement 2 (metadata assertions always on; MD5 equality conditional on the master's presence with an explicit skip message). No assertion was weakened: the MD5 equality check is byte-for-byte the original comparison and runs in this workspace.

Browser harness (`~/workspace/pw-tools/run-browser-tests-dashboard.mjs`):
4. The map-fidelity check was rewritten to the uniform treatment: it fetches the real colours file and config, derives the anchor hex, and asserts the rendered included fills are exactly that single hex, alongside the unchanged anchor/star/neighbour/state/legend assertions (the legend assertion now also checks the new wording).
5. NEW check "mobile: season card scrolls fully above the fixed utility bar; page end clears the bar at 390x844" (Refinement 3), with the measurements recorded as evidence and screenshot `45-mobile-season-card-above-bar.png`.

Totals: unit 143 → 145 tests (one replaced, two added net across the two files: geo-map 5 → 6, geometry 6 → 7, after the Prevernal addendum's count-neutral 143); browser 64 → 65 checks (one rewritten, one added). Coverage grew; nothing was removed without a counterpart at equal or greater strength.

### Test results

- **Unit, this workspace: 145/145 pass, 0 skipped** (`npm test`) - the provenance MD5 check runs here.
- **Unit, clean extraction of the shipped package outside the workspace: 144 pass, 1 skipped, 0 fail** - the skipped test is the provenance MD5 comparison, skipped with the message "master county geometry not found at /tmp/clean-run/twin-cities-unobserved-species/data/counties.json - set TCUS_GEOMETRY_MASTER to its path to run the MD5 provenance check". With `TCUS_GEOMETRY_MASTER` set to the real master in that same extraction: **145/145 pass, 0 skipped**.
- **Browser: 65/65 pass** (the 64 Prevernal-era checks with the fidelity check rewritten per item 4, plus the new mobile clearance check). Harness: `~/workspace/pw-tools/run-browser-tests-dashboard.mjs`, pinned Chrome for Testing 158.0.8127.88 / Puppeteer 25.19.0, no new downloads, all non-local requests blocked, temporary profile removed after the run. `browser-validation/results.json` regenerated.
- **Protected files byte-identical** to the integrated baseline, re-verified after these refinements: `src/data.js` `1badf326f64effe7e729bcaf2c444f0f`, `src/features.js` `88193d2087f00598aba6d6a7a04f619f`, `src/shell.js` `9f05aed4e2e89db55e8bf5c481be8cf5`, `src/layout.js` `22f661aa790b20b85f1da6dfd5e50632`, `src/profiles.js` `9788523017eed0428a13333381b98a8a`, `src/find-a-species.js` `eadd8b52277b0e5e2443212cc66cc6fc`.
- **File diff against the pre-refinement package:** only `src/geo-map.js`, `styles.css`, `tests/geo-map.test.mjs`, and `tests/geometry.test.mjs` changed, plus regenerated browser-validation screenshots/`results.json` and the new screenshot 45. `index.html`, `src/app.js`, `data/county_colors.json`, `data/county-geometry.json`, `data/config.json`, and the `images/` assets are byte-identical - so the existing Map VIEW (framing, JPEG assets, interactions) is unchanged; its screenshot differs only because the shared header's map card above it now renders the uniform fill.
- **Exclusions re-verified:** no Local/Global functionality, controls, or labels; no Associates; no new storage keys (no storage code was touched - `src/app.js` is byte-identical to the pre-refinement package, and the suite's storage-key checks pass); Global-only exclusion behaviour unchanged.

### Screenshots added or regenerated (`browser-validation/`)

- `45-mobile-season-card-above-bar.png` - NEW: the season card scrolled fully above the fixed utility bar at 390x844 (Refinement 3 evidence).
- `30-dashboard-desktop.png` and `31-dashboard-mobile.png` - regenerated with the uniform-colour map; the full inherited set was regenerated by the suite run.

### Remaining limitations

- Final aesthetic approval is Elijah's and remains pending; this addendum claims functional and data fidelity, not visual approval. The uniform fill is exactly the anchor's assigned colour by design; whether that colour pleases at dashboard scale is part of his visual review.
- The boundary stroke tone is chosen by a luminance threshold (0.32) in the renderer; it is verified legible for the current anchor colour in both appearances (the fill does not change with appearance), and the rule is generic, but no second geographic profile exists yet to exercise the light-fill branch in a real render - that branch is covered by construction and by the renderer's pure-function design, not by a screenshot.
- Headless Chromium verification is not a manual visible-browser test, not a real-device test (the mobile safe-area inset is 0 in headless Chrome, so the inset portion of the clearance budget is verified by the CSS calculation, not by measurement), and not live API verification: all external requests were blocked and weather was stubbed, as in the baseline validation.
- The clean-extraction unit run verifies portability of the test suite in this machine's Node environment; it does not exercise the browser suite outside the workspace (the harness paths are workspace-based by design and were not in scope for this refinement).

## Addendum - Post-approval refinements: pill stack, weather pills and clock, season-wheel date, legend text, utility-bar reversal and restyle, Sync control (2026-11-30)

Seven changes confirmed by Elijah on 2026-11-30 after interpretation checks (11:01-11:12 EST) were implemented in this working copy. An eighth requested change (the header navigation bar) was NOT implemented; it hit the stop condition Elijah set for it, and the ownership evidence is recorded in item 8 below. Local work only: no GitHub, no deployment, no Space changes.

### 1. The four status pills stack beneath the species-count card

The three `.context-chips` spans ("35 counties · centered on St. Paul", "Research Grade · 3+ observations", "Global observer exclusion") and the `#sync-meta` "Last sync" line leave the row under the header and stack vertically in the left column, directly beneath the species-count card, as their own pills in a new `.count-pills` container inside a `.count-column` wrapper (the wrapper takes the count card's place as the first dashboard flex item; the card keeps its own styling inside it). Text generation and live behaviour are unchanged: the chips are still written by `renderContextChips()` and the sync line by `lastSynced()`, from the same sources, and the elements keep their classes and the `#sync-meta` ID. The hero actions (Find a species / Information / Map entry pills) stay where they were, and the tab row - including Recently observed - is untouched. The same stacking applies on mobile, where the count column is full width at the top. All element IDs preserved; the shell/feature system is unaffected.

### 2. Weather widget: forecast strip removed; +6h/+12h pills and an anchor-timezone clock added

- The hourly forecast strip (`#wx-hours`, the "Now / 12 PM / 1 PM ..." entries) is removed from the dashboard weather widget. Its markup, its rendering block in `loadWeather()`, and its (now inert) CSS rules follow the project's precedent for retired markup: the CSS stays, matching nothing. Everything else in the widget is exactly as before: current temperature, feels-like, condition text, high/low, precipitation, wind, sunrise/sunset, location label, and the loading behaviour. The strip was dashboard-only - it was rendered solely from `src/app.js`'s `loadWeather()`; Find a Species has its own separate weather logic in the protected `src/find-a-species.js`, which is byte-identical and untouched.
- Two small pills (`.weather-pill`, in a new `#wx-pills` row) show the forecast 6 and 12 hours ahead: an offset label (+6h / +12h), the forecast hour in the profile's timezone, and the temperature, selected from the same Open-Meteo hourly response by a new pure module, `src/weather-pills.js` (wall-clock arithmetic in the profile's timezone via `Intl`, so the pills stay correct across DST transitions and midnight; an offset beyond the loaded series is omitted rather than mislabelled).
- Request changes, recorded per the brief: the hourly field list gained `weather_code` and `wind_speed_10m` (the same endpoint, no new service), and `forecast_days` rose from 1 to 2 so the +12h pill exists in the evening; the daily series is still read at index 0 (today). These fields feed only the new pills.
- Each pill shows a small inline-SVG symbol beside the hour ONLY when inclement weather is expected at that hour - rain, snow, thunderstorm, or high wind - judged from that hour's own forecast condition code and wind value (`src/weather-pills.js`: condition codes take precedence over wind; the high-wind threshold is 25 mph). Fair hours carry no symbol. The glyphs are stroke-style SVGs in the app's icon manner, with text alternatives ("Rain expected", etc.) for assistive technology; no emoji.
- A current-time clock (`#wx-clock`) sits in the weather card's head and updates every 30 seconds. **Timezone source:** the active geographic profile's weather context - the Twin Cities profile declares `America/Chicago` in its weather context (`HOME_BASE_WEATHER_CONTEXT` in `src/profiles.js`), reached through the existing `weatherContextForProfile()` / `activeWeatherContext()` path the widget already uses for its location label and sun times. No county, state, or timezone string is hardcoded in the rendering logic; the clock re-reads the active profile's context on every tick, so it follows a profile change.

### 3. Season wheel: the date moves into the centre, abbreviated

The full-form date line below the season wheel ("November 15th", `#season-date`) is removed, and the date now renders inside the wheel's centre (the donut hole) in abbreviated form - "Nov 15" (three-letter month, day number, no ordinal, no year) - as an SVG `<text class="ring-date">` produced by `seasonRingSvg()` from a new `monthDayShortLabel()` beside the existing full-form helper. The date value comes from the same source and logic as before (`ecologicalSeason()`'s today, UTC calendar fields); only placement and format changed. The "Within: ..." / next-season line and the season track below the wheel are unchanged, and the full-form helper remains in use by the Find a Species results (protected file's consumer - not touched).

### 4. Legend text

The map legend's search-area entry loses its parenthetical and now reads "Search area (35 counties)" (the count stays dynamic from the active profile; the swatch is still painted with the resolved anchor fill; the Anchor County entry is unchanged). One string in `src/geo-map.js` plus the tests that asserted the old wording.

### 5. Utility bar: D5 reversed - the bar returns to document flow

At Elijah's direct instruction this reverses decision D5 of the dashboard spec. `#utility-bar` leaves `position: fixed` and sits in ordinary document flow at the end of the page content (its markup moved inside `.app-shell`, immediately after the footer). The compensating bottom padding that existed only to clear the fixed bar is removed (`.app-shell` bottom padding restored to 20 px desktop / 12 px mobile; the toast returns to `bottom: 22px`), while the safe-area inset padding stays inside the bar itself. Contents, order, behaviour, presence on all views, and the Sunrise/Moonrise >=2-banner-choices visibility rule are unchanged. The refinement round's fixed-bar clearance verification is superseded: screenshot `45-mobile-season-card-above-bar.png` is REMOVED from this package, replaced by `46-mobile-utility-bar-page-end.png` (mobile, scrolled to the page bottom, bar in place at the document end).

### 6. Utility bar restyle: a dashboard card, not a band

Appearance only, in the same change: the bar now uses the dashboard cards' own treatment - `background: var(--surface)`, `border: 1px solid var(--border)`, `border-radius: 12px`, the cards' shadow, and card-like padding - aligned with the page content width inside `.app-shell` rather than spanning edge to edge. Its controls are restyled to match the dashboard's pills and controls: the Sunrise/Moonrise group takes the tab-chip track treatment (`--tab-bg` track, `--tab-active-bg` / `--tab-active-text` for the active segment), so the whole bar follows the runtime theme tokens in light and dark like the rest of the UI.

### 7. The Sync control tops the stack

The Sync button (`#sync-button`, "Sync now" / "Up to date") moves out of the hero actions into the top of the stacked pills beneath the count card, above the county-count pill, sized up as the stack's primary item (pill radius, 12px 22px padding, 14.5 px bold - against the status pills' 11 px). Its behaviour is wholly unchanged: the app wires it by ID in `src/app.js` (`syncState()` state classes and text, the click handler, disabled/progress states), and no protected file references it - its placement was index.html markup only, verified by grep before the move. The "Last sync" pill remains in the stack below it.

### 8. NOT DONE - header navigation bar (stopped on Elijah's own condition)

Elijah asked for the view navigation to become a header bar ordered Home, Map, Find a species, Information, with the instruction to stop and report if the labels or order are owned by a protected file. They are, so this change was not attempted:

- The entry points, their labels, and their surfaces are declared in the protected `src/features.js` registry (lines 156-205): `unobserved-species` is a 'tab'-surface entry labelled "Unobserved"; `find-a-species`, `information`, and `area-map` are 'pill'-surface entries, in that registry order.
- The default presentation order is derived from that registry order by the protected `src/layout.js` (`buildDefaultLayout`), and a user's saved layout (`tcus-layout-v1`) can override it.
- The protected `src/shell.js` (`applyShellEntries`) enforces the order at runtime by re-appending each container's entry points in layout order. In any single shared container, the four entries would be re-sequenced to Home (unobserved), Find a species, Information, Map - the requested Map-before-Find order cannot be produced from markup, CSS, or `src/app.js` alone.

Producing the requested bar would require changing the registry order (or the layout defaults) in protected files, which Elijah's instruction reserved. The rename of the visible "Unobserved" tab text alone would be a markup change, but it was not made in isolation, since the bar it belongs to cannot be built this round. This item awaits Elijah's decision (for example, authorizing a protected-file change to the registry order, or accepting the registry order in the bar).

### Changed files

- `index.html` - `.count-column` / `.count-pills` structure (status pills + Sync control stacked under the count card); `#sync-button` moved out of `.hero-actions`; `#season-date` removed; `#wx-clock` added to the weather head; `#wx-hours` replaced by `#wx-pills`; `#utility-bar` moved inside `.app-shell` after the footer.
- `src/app.js` - imports the weather-pill helpers; `monthDayShortLabel()` added; `seasonRingSvg()` embeds the centred abbreviated date and `renderSeason()` no longer writes `#season-date`; `loadWeather()` requests hourly `temperature_2m,weather_code,wind_speed_10m` with `forecast_days: '2'` and renders the forecast pills instead of the strip; `renderForecastPills()`, `wxKindIcon()`, and `startAnchorClock()` added (clock started in `init()`, 30-second tick, timezone from the active profile's weather context each tick).
- `src/weather-pills.js` - NEW pure module: inclement classification, +6h/+12h selection in the profile timezone's wall-clock frame, and anchor-time formatting. No storage, no network.
- `src/geo-map.js` - legend string only ("Search area (N counties)").
- `styles.css` - the M5 utility-bar section rewritten (in-flow card; compensating paddings removed) and a new appended section for this round (count column/pills stack incl. the enlarged Sync pill, weather clock and pills, centred ring date, in-bar control restyle). Retired `.season-date` and `.weather-hours` rules remain as inert leftovers per project precedent.
- `tests/dashboard-refinements.test.mjs` - NEW (15 tests, itemised below).
- `tests/stage2-shell.test.mjs` - one slice bound updated (below).
- Browser harness `~/workspace/pw-tools/run-browser-tests-dashboard.mjs` - fixture and checks updated (below); it lives outside the package, as before.
- `browser-validation/` - screenshots regenerated; `46-mobile-utility-bar-page-end.png` added; `45-mobile-season-card-above-bar.png` removed (superseded, item 5); `results.json` regenerated.

### Changed and added tests (each with its reason)

Unit suite:
1. NEW `tests/dashboard-refinements.test.mjs` (15 tests): pill selection at +6h/+12h from fixture hours; midnight crossing into the second forecast day; out-of-range offset omitted; the inclement-kind table (rain/snow/storm codes, code-before-wind precedence, the 25 mph boundary, fair = no symbol); graceful degradation when hourly code/wind arrays are absent; clock formatting for America/Chicago in CST and CDT and for other zones; structural tests that the status pills and the Sync control sit inside the count column in stack order with exactly one `#sync-meta` / `.context-chips` / `#sync-button`, that the hero actions keep only the three entry pills, that `#wx-clock` / `#wx-pills` exist and `#wx-hours` / `#season-date` are gone from markup and app code, that the app imports the new module and requests the added hourly fields with `forecast_days '2'`, and that no timezone string is hardcoded at the clock call site; the legend test (shortened text, swatch still the resolved anchor fill, anchor entry unchanged); the utility-bar test (no fixed/absolute positioning, card surface/border/12 px radius tokens, markup after the footer, the old clearance paddings absent, bar contents order unchanged); and the Sync test (control tops the stack, enlarged pill rule present, click wiring and state-class logic unchanged).
2. `tests/stage2-shell.test.mjs` test 1b - the actions-fragment slice end changed from the `id="sync-meta"` marker to `</header>`: the sync line now precedes the hero actions in document order (item 1), so the old slice bound inverted. The test's assertions (the presented pill entries and their order) are unchanged.

Browser harness:
3. The weather fixture became a full two-day hourly series generator (`wxSeries`) carrying `temperature_2m`, `weather_code`, and `wind_speed_10m`, because the widget now loads `forecast_days=2` and reads codes/wind; the shared `wxPayload` keeps its signature and makes 3 PM rainy so the dashboard screenshots show one symbolled and one plain pill.
4. The map-fidelity legend assertion updated to the shortened legend text (item 4).
5. The fixed-bar check and the footer-clearance check REPLACED by in-flow checks (bar is `position: static`, follows the footer in document order, matches the count card's surface and 12 px radius, aligns with the content width, and is fully visible at full scroll) - reason: Elijah's explicit reversal of D5 (item 5). A matching dark-appearance check (bar surface equals the count card's under the dark tokens) was added.
6. The mobile fixed-bar clearance block REPLACED by a mobile page-end check with screenshot `46-mobile-utility-bar-page-end.png` - same reversal; screenshot 45 retired with it.
7. NEW refinements block (9 checks): forecast strip absent; +6h pill shows the rainy fixture hour (2 PM, 44°) with its symbol and +12h the fair hour (8 PM, 35°) without; clock reads "8:00 AM CST" for the stubbed instant; the wheel centre reads "Nov 30" with the old line absent and name/next/track unchanged; the four status pills measurably stacked beneath the count card on desktop and on mobile with the hero actions and tab order unmoved; a wind-only hour and a post-midnight snow hour carry their symbols; the Sync control tops the stack at 14.5 px in its up-to-date state, and clicking it engages the "Syncing..." state.

Weather-widget coverage did not shrink: the retired strip checks were replaced by the pill, symbol, clock, and structural checks above, which cover the widget's forecast behaviour more specifically than the strip's presence checks did.

### Test results

- **Unit: 160/160 pass, 0 skipped** (`npm test`; 145 baseline + 15 new).
- **Browser: 75/75 pass** (65 baseline; the legend, utility-bar, and mobile-clearance checks replaced as itemised; 10 checks added across the refinements block and the dark bar assertion). Harness: pinned Chrome for Testing 158.0.8127.88 / Puppeteer 25.19.0, no new downloads, all non-local requests blocked, temporary profile removed after the run. `browser-validation/results.json` regenerated.
- **Protected files byte-identical** to the integrated baseline, re-verified after this round: `src/data.js` `1badf326f64effe7e729bcaf2c444f0f`, `src/features.js` `88193d2087f00598aba6d6a7a04f619f`, `src/shell.js` `9f05aed4e2e89db55e8bf5c481be8cf5`, `src/layout.js` `22f661aa790b20b85f1da6dfd5e50632`, `src/profiles.js` `9788523017eed0428a13333381b98a8a`, `src/find-a-species.js` `eadd8b52277b0e5e2443212cc66cc6fc`.
- **Exclusions re-verified:** no Local/Global functionality, controls, or labels; no Associates; no new storage keys (the key set is unchanged: `tcus-data-v1`, `tcus-checkpoint-v1`, `tcus-targets-v1`, `tcus-find-v1`, `tcus-profiles-v1`, `tcus-layout-v1`, `tcus-theme`, `tcus-zoom`, `tcus-bg-override`, plus the `twin-cities-unobserved` IndexedDB database); `data/county_colors.json` unmodified (MD5 `d9bbf1ae2d7b9502b893a67c20f2aa7d`); the Map VIEW is unchanged (its card's legend text aside, `src/geo-map.js` differs by one string).
- **Preserved ZIPs re-verified unchanged:** integrated `12b94cce4d68515bd55c806f012968e5`, candidate `60906b29f27d0a5166b1e96bf9b8e0cb`, Stage 1 `43f2d7a2844ab332f57a2ac1763f94a1`, stage2a-final `a25b93c93937894628e59748dbfb0afc`, Space export `0c6f818c0841acce86441b3951d4e6b7`.

### Screenshots (`browser-validation/`)

- `30-dashboard-desktop.png` and `31-dashboard-mobile.png` - regenerated: the Sync pill enlarged atop the stack beneath the count card, the status pills below it, the weather card with its clock and +6h (symbolled) / +12h pills, "Nov 15" centred in the season wheel, and the shortened map legend.
- `41-utility-bar-long-page.png` - regenerated at full scroll: the restyled bar in flow at the page end.
- `46-mobile-utility-bar-page-end.png` - NEW: mobile page end with the restyled bar in place (supersedes the removed 45).

### Remaining limitations

- The header navigation bar (item 8) is not built; it awaits Elijah's decision on the protected registry/layout order.
- Headless Chromium verification is not a manual visible-browser test and not a real-device test: the mobile safe-area inset measures 0 in headless Chrome, so the bar's inset padding is verified by its CSS, not by measurement. All external requests were blocked and weather was stubbed, as in the baseline validation.
- The clock's 30-second tick means the displayed minute can lag the true minute by up to ~30 seconds; the brief's once-a-minute refresh allowance covers this.
- The +6h/+12h pills depend on the hourly series Open-Meteo returns; if a future response omits the code or wind arrays, the pills degrade to hour and temperature with no symbol (covered by unit test) rather than failing.

---

## Addendum - Header navigation bar (Option A, owner-authorized) and utility-bar lock (2026-11-30)

This round implements the one change the previous addendum stopped on (its item 8): the header navigation bar. The owner authorized narrowly scoped edits to `src/features.js` and, only if required, `src/layout.js`; `src/shell.js` was explicitly NOT authorized and remains byte-identical. The taxonomic eligibility correction is a separate workstream: `src/data.js` was not touched in this round and remains at its post-correction state. Local work only: no GitHub, no deployment, no Space changes.

### Feasibility determination (required first step)

The requested order CAN be produced through the existing shell contract, so no shell change was needed and `src/layout.js` did not need to change either:

- `applyShellEntries` (shell.js) re-sequences entry points only within their own container, walking the plan in layout order; entries in different containers never interleave.
- `buildDefaultLayout` (layout.js) derives the default layout order from the registry's built-in order, so reordering `builtinFeatures()` reorders the default plan.
- Therefore: putting the four page entries in ONE header container and leading the registry with those four features in navigation order makes the shell present them as Home, Map, Find a species, Information, while the Recently observed / Targets tab row (a separate container) keeps its own order from the same plan.

### The change

1. **`src/features.js`** (the only protected file edited, under the authorization): `builtinFeatures()` now leads with the four page features in navigation order - `unobserved-species`, `area-map`, `find-a-species`, `information` - followed by `recently-observed` and `saved-targets` in their established relative order. The `unobserved-species` entry-point label changed "Unobserved" -> "Home". Nothing else in the registry changed: feature ids, names, descriptions, dependencies, settings, surfaces ('tab' for unobserved/recent/targets, 'pill' for map/find/information), and declared views are all exactly as before (unit-asserted). The comment above `builtinFeatures()` was rewritten to describe the new order.
2. **`src/layout.js`**: NOT modified. Its default-layout derivation follows the registry automatically, so no edit was required to implement or preserve the order. (Its Stage 2A-era header comment describing Find a Species as "added after the existing tabs" is now historical; the file was left byte-identical because the authorization covered only functionally required edits.)
3. **`index.html`**: the `.hero-actions` row (Find / Information / Map pills) and the Unobserved tab left their old containers. A single `<nav class="header-nav" aria-label="Pages">` inside the header now holds the four entry buttons in markup order - Home (`data-feature-entry="unobserved-species"`, carrying the `active` class, as the tab button did), Map (`#map-button`), Find a species (`#find-button`), Information (`#info-button`) - with the same ids and the same generic `data-feature-entry` wiring. The `<nav class="tabs">` row keeps Recently observed and Targets only, unchanged otherwise.
4. **`styles.css`**: one appended section styles the bar with the design system's own tab-track treatment (`--tab-bg` track, `--tab-active-bg` / `--tab-active-text` for the current page, runtime theme tokens in both appearances), plus the banner-season treatment (translucent bubble track, header-accent active segment) mirroring what the tabs already receive, and a mobile rule. The retired `.hero-actions` rules remain as inert leftovers, per the project's precedent for retired markup (`.display-options`, `.season-date`, `.weather-hours`).

Behavior preserved, by construction and by test: Home is a tab activation into `list-view` (the existing Unobserved dashboard/list - heading, filters, hero panel rule, and the `renderList` activator are untouched); Map and Information open through `showPage` and Find a species through its registered opener, exactly as before; their views' Back buttons remain the return path, exactly as before. `src/app.js` needed no change at all: its generic `[data-feature-entry]` binding, `activateTabFeature`, and `applyHomepagePlan` fallback (first presented usable tab = Home under the default layout) all operate on the moved buttons unchanged.

### Utility bar - locked in document flow (owner's final decision)

Not reimplemented and not regressed. Verified in place this round: the bar's CSS carries no `position: fixed/sticky/absolute` (unit guard test), its markup still follows the footer inside `.app-shell`, and the browser suite confirms `position: static`, content-width card alignment, and full reachability at full scroll at desktop (1280 px) and mobile (390 px) widths. The CSS comments from the round-2 reversal stand.

### Changed and added tests (each with its reason)

Unit suite (baseline 176 -> 185; +9 new, 0 removed):

1. NEW `tests/header-navigation.test.mjs` (9 tests): the registry leads with the four page features in exact order with exact labels; ids/views/surfaces/dependencies unchanged for all six features and only the Home label changed; the default layout/plan puts Home first (the default-view fallback target); the shell re-sequences a deliberately SCRAMBLED stand-in header bar into the exact navigation order (proving the order comes through the shell contract, not from static markup); each navigation entry resolves open into its existing view with its navigation label, and Recently observed / Targets resolve exactly as before; real-markup tests (bar contents, order, exact visible labels, Home the only initially active entry, tabs row holding only Recently observed / Targets); a utility-bar guard (no fixed/sticky/absolute positioning; markup after the footer).
2. `tests/stage2-shell.test.mjs` - the fake homepage now mirrors the new markup (header navigation bar + two-entry tab row), with its comment updated. Test 1 asserts the new presented order per container (was: three pills in the actions row, three tabs in the nav); the retired assertion about a non-entry Sync button sharing the actions container was dropped because the mirrored real container no longer holds a non-entry sibling (the shell's re-sequencing code is unchanged and still moves only presented entries). Test 1b reads the new fragments (header-nav slice; the tabs slice end now searches from the tabs start, since the header nav's `</nav>` precedes it). Test 2 pins every feature's order explicitly (its partial overrides previously relied on default order values that the authorized reorder changed) and asserts per-container re-sequencing under the new structure. Tests 3 and 5: expected container orders updated to the new arrangement. The file's acceptance-point comment records the order change.
3. `tests/stage2-corrections.test.mjs` - the default-plan pill order is now `['area-map', 'find-a-species', 'information']` (comment updated); two tests that override tab orders now also pin `recently-observed` explicitly, so their intended sequence no longer depends on default order values.
4. `tests/stage2-shell-views.test.mjs` - views 1: the resolved label for `unobserved-species` is now 'Home'.
5. `tests/dashboard-refinements.test.mjs` - two markup tests updated from the retired hero-actions row to the header navigation bar (same assertions' intent: the header entry row unmoved; the Sync control stays out of it and tops the count-column stack).

Browser harness (`~/workspace/pw-tools/run-browser-tests-dashboard.mjs`, outside the package): the two entry-order records now assert the header navigation order and the two-entry tab row; a "Home entry is the active entry on load" record was added; the saved-layout reorder record asserts the reversal in the tab row and the unchanged navigation order; the fallback record's state scan now covers the header bar as well as the tab row (the disabled Home entry lives there now); the refinements block's hero-actions references became header-nav references and its tab-order record asserts the two-entry row. A new navigation block (9 records) proves: exact bar labels in order; Home active with the list view shown; Map, Information, and Find a species each open their existing views; Recently observed and Targets keep their tab behavior and Home returns to the list view active; on mobile all four entries are visible within the viewport with no horizontal overflow, and the utility bar's computed position is `static`. New screenshots `47-header-nav-desktop.png`, `48-header-nav-mobile.png`, `49-header-nav-map-desktop.png` (new filenames, per the same-name re-display lesson).

### Test results

- **Unit: 185/185 pass, 0 skipped** (`npm test`; 176 baseline + 9 new).
- **Browser: 85/85 pass** (75 baseline; the entry-order, reorder, fallback, and refinements records updated as itemized; 10 records added - 1 cached-start + 9 navigation). Harness: pinned Chrome for Testing 158.0.8127.88 / Puppeteer 25.19.0, no new downloads, all non-local requests blocked, temporary profile removed after the run. `browser-validation/results.json` regenerated; the full screenshot set was regenerated, plus the three new navigation screenshots.

### Protected-file status (updated documentation)

- `src/features.js` - EDITED under this round's explicit authorization (navigation order + Home label only). New MD5 `9d272083feb9ada7c4ca653e6a1687df`. The byte-identical guarantee is lifted for this file for this change.
- `src/layout.js` - UNCHANGED (MD5 `22f661aa790b20b85f1da6dfd5e50632`, still the integrated-baseline value): no edit was required, so none was made.
- `src/data.js` - UNCHANGED in this round; it remains at its post-taxonomic-correction state, MD5 `184a73826a0305fd3826f05d52f517f9` (changed earlier under that round's separate authorization).
- Still protected and verified byte-identical to the integrated baseline after this round: `src/shell.js` `9f05aed4e2e89db55e8bf5c481be8cf5`, `src/profiles.js` `9788523017eed0428a13333381b98a8a`, `src/find-a-species.js` `eadd8b52277b0e5e2443212cc66cc6fc`.
- `data/county_colors.json` unmodified (`d9bbf1ae2d7b9502b893a67c20f2aa7d`). No Local/Global, no Associates, no GBIF, no Stage 3; no new storage keys (no storage code touched).

### Files modified in this round

- `src/features.js` - registry order + Home label (authorized; above).
- `index.html` - header navigation bar markup; tabs row reduced to Recently observed / Targets.
- `styles.css` - appended header-navigation section only.
- `tests/header-navigation.test.mjs` - NEW.
- `tests/stage2-shell.test.mjs`, `tests/stage2-corrections.test.mjs`, `tests/stage2-shell-views.test.mjs`, `tests/dashboard-refinements.test.mjs` - updated as itemized.
- `browser-validation/` - regenerated screenshots + `results.json`; three new navigation screenshots.
- This report (addendum).
- (Outside the package) the browser harness `~/workspace/pw-tools/run-browser-tests-dashboard.mjs` - updated as itemized.

### Preserved behavior worth knowing (not introduced by this change)

Returning from the Map, Find a species, or Information page uses that view's Back button - the app's established path. Clicking a tab entry (Home, Recently observed, Targets) while a page view is open activates the tab's views but does not close the page view (verified by a direct probe this round: Map open, then Home clicked, leaves both `list-view` and `map-view` shown, with the list first). This is the pre-change behavior of the identical code paths (`activateTabFeature` / `tabViewVisibility` / `showPage` are untouched in `src/app.js` and `src/shell.js`, and were untouched by the two preceding rounds as well); this round preserved it rather than redefining activation semantics inside a navigation restyle. If the owner wants tab clicks to also close an open page view, that is a small, separate `src/app.js` change to request explicitly.

### Remaining limitations

- A layout a user previously saved (`tcus-layout-v1`) keeps its own stored order under the layout system's user-owned-data rules; the new navigation order is the DEFAULT layout's order (fresh installs, and any stored layout whose order matches it). Changing stored layouts was out of scope (and `src/data.js`, which owns layout persistence, was off-limits this round).
- Headless Chromium verification is not a manual visible-browser test and not a real-device test; all external requests were blocked and weather was stubbed, as in every prior round.
- Final aesthetic approval of the bar's styling remains Elijah's.
