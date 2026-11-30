# Aesthetic Integration Plan - Phase 4 (PLAN ONLY)

Status: for Elijah's review and approval before any implementation. This document
changes no code. It plans how the Twin Cities Muse Space's appearance would be
integrated into the Stage 2A application, whose architecture stays authoritative.

## Sources actually read

Space export (`~/workspace/twin-cities-space-export/`):

- `UI-DOCUMENTATION.md` - interface as implemented in `space/client/src/App.tsx`
  (3,758 lines) and `space/client/src/theme.css`.
- `SEASONAL-THEME-SYSTEM.md` - Geographic Seasonal Theme System design.
- `ASSET-MANIFEST.md` - assets, dimensions, MD5 checksums (quoted verbatim in §4).
- `EXPORT-REPORT.md` - export scope, exclusions, and its authority statement:
  the Space is the visual reference only; Stage 1 / Stage 2A remain authoritative.
- `space/DATA-PLAN.md` - found at exactly that path (`space/DATA-PLAN.md`, not at
  the export root); the Space's running record of UI decisions, including the
  banner, fade, palette, weather-strip, and dark-default edits of 2026-11-29/30.
- `space/client/src/App.tsx` (skimmed / grepped) - `ECO_SEASONS`, `seasonState`,
  `UserName`, the banner/fade block, the Sunrise/Moonrise toggle, `ZoomableMap`
  history as recorded in DATA-PLAN.
- `space/client/src/theme.css` (read in full) - the semantic token system.
- `screenshots/` - `homepage-desktop-2026-11-30.png`, `homepage-full-2026-11-30.png`,
  `homepage-mobile-2026-11-30.png`. All three are final-build audit captures
  (2026-11-30 02:39 UTC) showing Late Autumnal, Moonrise (Beaver), dark mode.
  No Hibernal in-situ capture exists; the Hibernal artwork files themselves do.

Stage 2A candidate (`~/workspace/unobserved-species-candidate/`):

- `index.html` - `.hero` / `.hero-panel` / `#season-ring` / `#season-track` /
  `#weather-card`, header pills and tabs carrying `data-feature-entry`, views
  carrying `data-feature-view`, `#display-options` (`#theme-toggle`,
  `#zoom-select`), `#map-view` with `[data-map]` viewports; pre-paint theme
  script using localStorage key `tcus-theme`.
- `styles.css` - the candidate's own semantic variables (`--bg`, `--surface`,
  `--pool`, `--lake`, `--tan`, `--card-translucent`, `--seg-bg`, dark set under
  `html[data-theme="dark"]`), `.season-card`, `.weather-card`, `.species-row`,
  `.map-viewport`, `.display-options`.
- `src/features.js` - feature registry, `entryPoint {label, views}` contract,
  `FEATURE_DEPENDENCIES`, `buildFeatureContext()`, `isWeatherContextComplete()`.
  Built-ins include `area-map` (pill, views `['map-view']`).
- `src/shell.js` - generic shell: `shellEntries()`, `applyShellEntries()`,
  `resolveOpen()`, `tabViewVisibility()`; discovers entries only via
  `data-feature-entry` / `data-feature-view`.
- `src/layout.js` - `homepagePlan()`, `LAYOUT_KEY = 'tcus-layout-v1'`.
- `src/profiles.js` - User Profile / Geographic Profile / session;
  `weatherContextForProfile()`, `HOME_BASE_WEATHER_CONTEXT`
  (St. Paul 44.9537, -93.09, `America/Chicago`, belonging to the Twin Cities
  Home Base profile only), `switchGeographicProfile()` (session-level only in
  Stage 2A), blank-installation model (`createBlankInstallation()`).
- `src/app.js` (skimmed) - existing `ECO_SEASONS` + `ecologicalSeason()` +
  `chicagoToday()`, `seasonRingSvg()`, hero weather loader reading the active
  profile's weather context, theme toggle (`tcus-theme`), zoom (`tcus-zoom`,
  25-300% in 25% steps), `initMaps()` (per-map pan/pinch/wheel zoom, 1x-6x).

Key pre-existing fact the plan builds on: the candidate already has a season
ring, a year track, a weather panel, light/dark theming, element zoom, and
zoomable maps. Phase 4 is a restyle and a banner/theme-system addition, not a
rebuild of those features.

## 1. Mapping table

Columns: (a) Space source - (b) Stage 2A destination - (c) transfers directly -
(d) requires adaptation - (e) Stage 2A behaviour to preserve - (f) test.

| Element | (a) Source in the Space | (b) Destination in Stage 2A | (c) Transfers directly | (d) Requires adaptation | (e) Must preserve | (f) Test |
|---|---|---|---|---|---|---|
| Seasonal banner presentation | `App.tsx` page-background block: banner `<img key={bannerUrl}>` at page top, `aria-hidden`, no overlay on the artwork; pair chosen by `seasonState(...).season.key === "hibernal"`, else Autumnal pair. UI-DOC §4. | New presentation module (§2) rendering into `index.html` page root / `.hero` region of the list view; artwork files under a new `backgrounds/` asset folder in the candidate. | The selection rule (current season picks the pair; day/night picks within the pair), the "artwork shown fully clear, no gradient or overlay" rule, and keyed swap with no cross-fade animation (UI-DOC §7). | Space serves Autumnal as the non-Hibernal default; Phase 4 must NOT copy that masking. Only Autumnal and Hibernal slots are populated; the other four seasons resolve to the neutral fallback (§4). React/Tailwind markup becomes plain DOM/CSS. | No banner on a blank installation; banner never gates, delays, or alters sync, the pool, or any feature's runnability (`missingDependencies` logic untouched). | For each of the six seasons (clock stubbed), the resolved asset or fallback matches §4; Autumnal/Hibernal show the manifest files; Prevernal/Vernal/Estival/Serotinal show the fallback and no broken image. |
| Banner scaling and positioning | UI-DOC §1/§4/§6: full page width, natural proportions (`h-auto w-full`), never stretched or cropped; list-view header `min-height: 66.67vw` (the 1920x1280 aspect); header cluster lowered by `margin-top: clamp(18px, 3.75vw, 60px)` so sky shows above it and the low spotlight organism stays clear. | `styles.css` rules for the banner layer and `.hero`; `index.html` header structure (`.hero-top`, tally cluster, `#hero-panel`). | The vw-based sizing relationships (66.67vw header height on the list view, the clamp() top margin, full-width natural-aspect image). | Candidate `.hero` is currently a boxed card (border, radius, gradient background) inside `.app-shell` (max-width 1260px). The banner is a page-background layer, so the hero card treatment must give way on the list view; boxed-card styling stays for content cards below the banner. | Existing responsive breakpoints, condensed header dimensions, and the rule that `#hero-panel` shows only on the main (Unobserved) page. | Desktop, tablet, and phone screenshots against `screenshots/homepage-*.png` proportions: image undistorted, cluster in the upper sky, organism unobscured, no horizontal overflow. |
| Bottom fade into page background | `theme.css` tokens `--fade-day #c6dbe1`, `--fade-night #a9bfd1`, `--fade-hib-day #cfdbec`, `--fade-hib-night #b1c0d8` (with deepened dark-mode values, e.g. `--fade-night #1d354c`, `--fade-hib-night #12233b`); bottom-edge tones `--fade-band-day #5d6b67`, `--fade-band-night #192b3c`, `--fade-band-hib-day #bcc4d2`, `--fade-band-hib-night #637aa0` (average of each artwork's bottom 5%, same in both modes). Fade band sits entirely BELOW the image: day `min(42vw, 560px)`, night `min(18vw, 260px)`, from `--fade-band-*` into `--fade-*`, which then is the page background. UI-DOC §4. | New banner token block in `styles.css`; page-root background and a fade-band element added by the presentation module. | Token values, the below-image-only placement, the day/night band-height asymmetry and its vw/px caps, and "fade colour becomes the page background for the rest of the page". | Tokens must be namespaced/merged into the candidate's existing variable set without renaming or redefining candidate tokens that current components already use; fallback season uses the plain theme background as its fade colour. | Candidate's existing light/dark page backgrounds outside the banner region; tab bar and filter card begin at the banner's bottom edge on the list view, as in the Space. | Visual check in all four combinations (light/dark x day/night, per populated pair): band starts at the image's bottom edge, no seam or overlay on the artwork, content below sits on the fade colour. |
| Translucent header bubbles | `theme.css` `.text-bubble` (`background: var(--bubble-bg)`, `backdrop-filter: blur(4px)`); `--bubble-bg` at 60% surface opacity; banner-tinted variants `--bubble-day rgb(224 238 238 / 0.62)`, `--bubble-night rgb(208 224 238 / 0.62)`, `--bubble-hib-day rgb(168 185 207 / 0.62)`, `--bubble-hib-night rgb(115 143 187 / 0.62)` (dark variants in the dark token blocks); `--bubble-weather` is the original untinted bubble. UI-DOC §2/§4. | Candidate header elements in `index.html` (`.pool-count`, `.hero-sub`, `.context-chips`, `.hero-actions` pills, `#sync-meta` line) and a bubble class in `styles.css`. | The bubble recipe (surface at reduced opacity + 4px backdrop blur) and the per-banner-state tint values, light and dark variants. | Candidate header text currently sits on the solid hero card; bubbles only make sense once the header sits over artwork (see banner row). The season/weather panel exclusion carries over: `#hero-panel` keeps the untinted bubble (`--bubble-weather` equivalent; candidate analogue is its existing `--card-translucent` treatment). | Sync pill keeps its own state colours and never follows the banner tint (candidate: `.sync-button` amber `#b45309` / border `#451a03` needed state, navy up-to-date state). Text legibility over artwork. | Toggle Sunrise/Moonrise and light/dark: bubbles, chips, and inactive pills retint; `#hero-panel` and the Sync pill do not; text remains readable over the brightest (Hibernal day) artwork. |
| Responsive color palettes | `theme.css` semantic tokens: light `:root` set and dark set under `:root[data-theme="dark"]` plus a `prefers-color-scheme` block; banner-responsive pointing of `--bubble-bg`, `--header-accent`, `--header-accent-text` at `--header-accent-day #2f4f3e`, `--header-accent-night #274b66`, `--header-accent-hib-day #313e33`, `--header-accent-hib-night #12233b` (dark variants e.g. `--header-accent-day #a9c795`); search-card bands `--band-day`, `--band-night`, `--band-hib-day`, `--band-hib-night`; meaningful data colours (county colours, category dots, season colours, magenta `#ff00ff`) constant in both themes. | `styles.css` - a new banner-palette token group alongside the candidate's existing variables; the page root sets the active `--bubble-bg` / `--header-accent` / band pointers, as the Space's root does. | Token values for the banner-derived group (fade, band, bubble, header-accent, each with light/dark variants) and the principle that components never hard-code theme colours. | Do NOT import the Space's base palette: the Space's `theme.css` base is the WNC green-grey palette (`--bg #f4f6f0`, `--accent #2e4a2f`), which is not the candidate's tan-and-blue palette. Only banner-derived tokens transfer; they must be re-checked for contrast against the candidate's surfaces. Tailwind `@theme` text scale does not transfer. | Candidate's existing palette, county identity colours, category dots, season segment colours in `app.js` `ECO_SEASONS`, and the magenta introduced pill (`#ff00ff`) stay constant across themes. | All four light/dark x day/night combinations per populated pair render fully styled; a token audit finds no component hard-coding a banner colour. |
| Sunrise/Moonrise control | `App.tsx`: fixed bottom-of-viewport segmented control in bubble styling, on every view; third segment is a divided, non-interactive "Background" label; aria-labels name the active pair's animals (e.g. "Sunrise background (Trumpeter Swan)", "Moonrise background (American Beaver)"; Hibernal: Fisher / Great Horned Owl). Override stored as `tc-bg-override` together with the sun-rule state at choice time; wins entirely, survives reload within the same day/night period, clears only at the next real sunrise/sunset boundary. UI-DOC §4. | New control in `index.html` (fixed footer-position element, sibling of `#display-options` / `#toast`), wired in the presentation module; storage key chosen in the candidate's namespace (candidate convention is `tcus-*`, e.g. `tcus-bg-override` - decide at implementation, do not reuse the Space's `tc-*` keys). | The interaction contract: segmented two-option control + non-interactive "Background" label, animal-naming aria-labels, override semantics (win entirely; persist within the period; clear at the next sun boundary). | Sun times come from the candidate's existing profile-driven weather payload (hero weather in `src/app.js`, sunrise/sunset already fetched), not the Space's `getWeather` server action. Storage key and DOM idiom are the candidate's. On the neutral fallback there is no artwork to override: the control is hidden or disabled, never pointing at another season's art. | Day/night artwork state stays independent of the light/dark UI theme; the control appears on every view, as in the Space, without entering the feature registry (it is presentation, not a feature - see §2). | Choose Moonrise by day: night artwork + night tokens apply immediately and after reload; at the next sunset/sunrise boundary (clock stubbed) the override clears and the sun rule resumes; fallback season shows no active override control. |
| Day/night appearance (independent of artwork; dark is the default) | UI-DOC §3: two independent axes - `data-theme` on `<html>` vs banner state. Dark is the default: pre-paint inline script in `space/client/index.html` reads `localStorage["tc-theme"]`; a saved choice wins, anything else resolves to dark regardless of device setting. Banner cosmetics have light/dark variants for every banner state. | `index.html` pre-paint script, `#theme-toggle` in `#display-options`, dark token set in `styles.css` (`html[data-theme="dark"]`). | The independence rule and the four-combination token coverage. | FLAGGED CHANGE, needs Elijah's explicit approval at implementation: the candidate's pre-paint script currently defaults to the system preference (`matchMedia('(prefers-color-scheme: dark)')`) when no `tcus-theme` value is saved. Adopting the Space behaviour means changing only that fallback to dark; the `tcus-theme` key and the saved-choice-wins rule stay. This is the one intentional behaviour change in this row, not a silent side effect. | Saved `tcus-theme` choices keep winning in both directions; `#theme-toggle` behaviour and label logic in `src/app.js`; zoom persistence (`tcus-zoom`) untouched; no flash of the wrong theme before paint. | Fresh profile (no saved keys): page paints dark. Saved light: paints light. Each combined with day and night artwork: four combinations, no unstyled state. |
| Season ring and year track | `App.tsx` `ECO_SEASONS` / `seasonState` (America/Chicago, Early/Mid/Late thirds) and the ring component: six SVG arcs in `--season-prevernal #84b04c`, `--season-vernal #35965e`, `--season-estival #e0a51f`, `--season-serotinal #c96a1e`, `--season-autumnal #a63a28`, `--season-hibernal #4a86a0`, sized by season length, current arc thicker and full strength, today dot, phase + season name + "day N of M" in the centre; six-segment year track with the next season tagged. Panel pinned to `--bubble-weather`. UI-DOC §5. | Already implemented in the candidate: `#season-ring`, `#season-track`, `.season-card` in `index.html` / `styles.css`; `seasonRingSvg()`, `ecologicalSeason()`, `ECO_SEASONS` in `src/app.js`. Destination is restyle-in-place, not a new component. | Visual refinements only: arc emphasis for the current season, centre label composition, and the panel's untinted-bubble pinning over the new banner. | The candidate's season colours differ from the Space's tokens (candidate `ECO_SEASONS`: Prevernal `#b5c99a`, Vernal `#58a05c`, Estival `#2e7d4f`, Serotinal `#d9a441`, Autumnal `#c96f2e`, Hibernal `#6fb7e8`). Phase 4 does not silently recolour data-bearing elements: adopting the Space's `--season-*` values is a listed decision for Elijah, defaulting to keeping the candidate's. | The candidate's existing season computation is the ONLY calendar (see §3): same windows, same phase thirds, same "Late phase / within 21 days means next season is around the corner" transition line (`#season-next`). Ring/track stay on the Unobserved tab's panel only. | Ring and track agree with `ecologicalSeason()` at stubbed dates on every season boundary (Mar 1, May 1, Jun 15, Aug 15, Sep 15, Dec 1, Feb 28/29); the theme system (§3) reads the same season value the ring displays. |
| Weather presentation | `App.tsx` `SeasonWeatherPanel` + `getWeather` action: current temperature, feels-like, condition glyph, high/low, today-only forecast strip at four-hour intervals (hour, condition, rain chance; NO temperatures in the strip), "unavailable" note on failure; St. Paul sun times from the same payload drive the banner day/night rule, re-evaluated every minute, day banner as fallback. UI-DOC §4/§5; DATA-PLAN 2026-11-29 four-hour strip edit. | Candidate `#weather-card` (`#wx-now`, `#wx-feels`, `#wx-hilo`, `#wx-precip`, `#wx-wind`, `#wx-sun`, `#wx-hours`) and the hero weather loader in `src/app.js`, which already fetches Open-Meteo with the active profile's coordinates/timezone and already derives sunrise/sunset. | Panel composition and the four-hour, today-only strip shape; the principle that one weather payload feeds both the panel and the sun rule. | Two presentation deltas: (1) the candidate's strip currently renders hour + temperature (`#wx-hours` spans); matching the Space means hour, condition, and rain chance with no temperatures - a visible change to existing behaviour, listed here for approval, not assumed. (2) Data source stays the candidate's direct Open-Meteo fetch; the Space's managed weather channel and `getWeather` action do not transfer. The banner sun rule consumes the sunrise/sunset the candidate already fetches. | Profile-driven location/timezone (see §5); weather degrades to an honest unavailable note; Find a Species weather logic, caching, and verdicts in `src/find-a-species.js` are completely untouched - the banner's sun rule is a read-only consumer of the hero payload, never of Find's ranking cache. | Panel and banner agree: stubbed payload before sunrise shows Moonrise artwork, after sunrise shows Sunrise; failed fetch shows the unavailable note and the day-artwork fallback; strip shows four-hour spacing for today only. |
| Header, tabs, pills, and cards | `App.tsx` + `theme.css`: tally cluster in bubbles (pool numeral in `.font-display` Georgia serif at 6xl-7xl in `--header-accent`; sentence; three context chips; pill row Sync now / Information / Map; muted "Last synced …" line); `UserName` component colouring the observer name with `--header-accent` everywhere; segmented tab bar (Unobserved / Recently observed / Targets) in a solid surface at the banner's bottom edge, active tab a filled accent pill; search/filter card with banner-following top band (`--band-day` / `--band-night` / `--band-hib-*`); species cards 12px radius with county flag chips, magenta "!" badge beside Top County, blue "within 45 days" pill, star toggle; display options at page bottom (theme toggle + Zoom 25-300% in 25% steps, `tc-zoom`). UI-DOC §1/§2. | `index.html` `.hero`, `.tabs`, `.filters.card`, `#species-list` rows, `#display-options`; `styles.css` `.pool-count`, `.context-chips`, `.header-pill`, `.sync-button`, `.tab`, `.species-row`, `.pill`, `.county-segments`, `.introduced-pill`; entry points remain the `data-feature-entry` elements the shell manages. | Bubble treatment of the tally cluster, `--header-accent` colouring of the numeral / active pills / observer name, the search card's banner-following top band, and the solid tab bar beginning at the banner's bottom edge. | The candidate's header order and contents differ (eyebrow line, context chips read "35 counties · centered on St. Paul" etc., Find a species pill exists) - restyle in place, do not re-copy Space copy or remove the Find a species pill. Observer name colouring applies to the candidate's existing name renderings (hero sentence, Information view), sourced from the User Profile (§5), not a new `UserName` component. Candidate keys stay `tcus-theme` / `tcus-zoom`. | Shell behaviour is untouched: tabs and pills are still presented, ordered, and gated solely by `src/shell.js` + `src/layout.js` + the registry; Sync pill's own state colours; species-row data treatments (county segments, introduced pill, recency pill, star toggle) unchanged in meaning. | With each tab/pill activated through the shell, styling follows the active banner state; disabling or gating a feature in the layout hides its entry exactly as before; display options (theme, zoom 25-300%) work on every view. |
| Map presentation and zoom interaction | `App.tsx` Map view: only the two map images (v8 / v14), page widens to `max-w-6xl`; `ZoomableMap` per map - framed viewport at the posters' natural aspect (6800/5312 in the final Space assets), translate + scale clamped 1x-6x, pan clamped, wheel zoom about the cursor, pinch zoom about the midpoint, double-click/double-tap reset, Reset pill while zoomed, hint chip at full view; scroll-triggered easter egg below a 55vh runway, latched by an IntersectionObserver sentinel with hysteresis. Assets `map-v8.webp` / `map-v14.webp`, 6800x5312 (ASSET-MANIFEST rows 5-6). UI-DOC §1/§6/§7. | The existing Map feature only: `area-map` registry entry (`surface: 'pill'`, views `['map-view']`), `#map-view` in `index.html` (`.map-grid`, `.map-viewport[data-map]`, `[data-zoom]` controls, egg sentinels/runway/egg card), `initMaps()` in `src/app.js`, `.map-*` rules in `styles.css`, images in `images/`. NO parallel navigation: the Map view is reached exactly as now, through the shell's pill entry point. | The interaction contract (independent per-map zoom, 1x-6x clamp, zoom-about-point, clamped pan, reset affordances) and the easter-egg latch pattern, both of which the candidate already implements in substance. | Candidate maps are `images/twin-cities-area-map.jpg` and `images/twin-cities-area-map-v14.jpg` in fixed-height (400px) viewports, not the Space's 6800x5312 WebP files at natural aspect. Any move to natural-aspect framing or higher-resolution assets is a separate, explicitly scoped decision; it is not required for the aesthetic integration and no asset swap is assumed by this plan. The candidate's `initMaps()` zoom derives translation from the clamped scale already in effect on its wheel path; the Space's DATA-PLAN fling-at-maximum fix (clamp scale BEFORE deriving translation, bound wheel factor per event) is the reference if a like bug is ever reproduced - not a reason to rewrite working code. | Map stays a shell-managed pill view; maps-only content on the Map view; the easter egg, its runway, and its caption behaviour; per-map independent zoom state. | Open Map via the header pill: both maps zoom (wheel, pinch/buttons), pan clamped, reset works, zooming one does not move the other; at 6x, repeated zoom-in input does not fling the view; scrolling to the bottom reveals the egg and scrolling back restores the maps; leaving via Back returns to the list with shell state intact. |

## 2. Proposed Phase 4 component/module structure

Discipline: small cohesive modules; presentation separated from application
state and data behaviour; no new registry, no second navigation mechanism, no
copy of the Space's monolithic `App.tsx` (3,758 lines), and none of its React
runtime, Hatch SDK, server actions, Drizzle DB, or RPC architecture
(`space/server/src/actions.ts`, `space/server/src/schema.ts`, `drizzle/` -
all explicitly non-transferring per EXPORT-REPORT.md).

Proposed additions/changes, and nothing else:

1. `src/theme-manifest.js` (new, pure data + pure resolution)
   - The collection registry as data: collection id, the geographic-profile /
     state mapping key, per-season day/night asset references, and the palette
     tokens sampled from each artwork (fade, fade-band, bubble, header-accent,
     band; light/dark variants), plus the neutral-fallback entry.
   - One pure resolver: (collection, season key, lighting period) -> asset +
     token set, or the fallback. No DOM, no storage, no fetch, no conditionals
     keyed on state or season names beyond the manifest lookup itself.
2. `src/seasonal-theme.js` (new, presentation only)
   - Reads: the active geographic profile (via the existing feature context /
     session in `src/app.js`), the app's existing season value
     (`ecologicalSeason()` in `src/app.js`), the hero weather payload's
     sunrise/sunset, and the Sunrise/Moonrise override (its own `tcus-*`
     storage key).
   - Owns: resolving the active collection + asset (via `theme-manifest.js`),
     applying the banner image, fade band, and banner token pointers to the
     page root, rendering/updating the fixed Sunrise/Moonrise control, and
     re-evaluating on the Space's cadence (season/sun checks on a one-minute
     tick; override clearing at sun boundaries).
   - It is NOT a feature: it declares no registry entry, no `entryPoint`, no
     tab or pill. The shell and layout neither know nor need to know it
     exists. It must not import `src/data.js` sync internals or
     `src/find-a-species.js`.
3. `index.html` (markup deltas only)
   - A banner layer element (image + fade band) behind the header on the list
     view; the fixed Sunrise/Moonrise control element; the pre-paint theme
     script's fallback changed to dark (the flagged change in §1), keeping
     the `tcus-theme` key.
4. `styles.css` (token and rule deltas only)
   - The banner token group (fade / fade-band / bubble / header-accent / band,
     light + dark variants, values from `theme.css` as mapped in §1), bubble
     rules for the header cluster, banner/fade layout rules, and the fixed
     control's styling. Existing candidate tokens are not renamed.
5. `backgrounds/` (new asset folder)
   - Only the active collection's populated assets (§4), laid out as
     `backgrounds/{collection}/{season}/{day|night}.webp`, per
     SEASONAL-THEME-SYSTEM.md §2. Loaded on demand for the current
     season/lighting slot only.
6. `src/app.js` (minimal wiring only)
   - Instantiate the presentation module alongside the existing hero
     season/weather rendering and hand it the already-computed season value
     and weather payload. No changes to sync, rendering of species data, or
     feature gating.

Explicitly not created: no theme feature in `src/features.js`, no layout
entries in `src/layout.js`, no shell changes in `src/shell.js`, no profile
schema changes in `src/profiles.js` (the theme reads profiles; it does not
extend them in Phase 4).

## 3. Geographic Seasonal Theme System (independent presentation capability)

Six distinct concerns, kept separate exactly as SEASONAL-THEME-SYSTEM.md §4
requires; confusing any two of them is a defect:

1. **Active geographic profile** - owned by Stage 2A (`src/profiles.js`,
   session `activeGeographicProfileId`). The theme only reads it.
2. **Artwork collection** - the registered collection that profile maps to
   (manifest data in `src/theme-manifest.js`).
3. **Seasonal calendar** - the project's six-season reckoning. There is NO
   second calendar: the theme consumes the season value the app already
   computes (`ecologicalSeason()` / `ECO_SEASONS` in `src/app.js`, judged in
   the active profile's timezone context as the app already does). Windows,
   exactly as the export defines them for the Twin Cities panel:

   | Season | Window |
   |---|---|
   | Prevernal | Mar 1 - Apr 30 (61 days) |
   | Vernal | May 1 - Jun 14 (45 days) |
   | Estival | Jun 15 - Aug 14 (61 days) |
   | Serotinal | Aug 15 - Sep 14 (31 days) |
   | Autumnal | Sep 15 - Nov 30 (77 days) |
   | Hibernal | Dec 1 - end of February (90 days, absorbs the leap day) |

   Early/Mid/Late phase is presentation detail from the same computation,
   not a separate artwork slot.
4. **Day/night state** - the sun rule over the active profile's sunrise/
   sunset (from the existing hero weather payload), plus the manual
   Sunrise/Moonrise override (§1). Independent of the light/dark UI theme.
5. **Selected asset** - collection + season + lighting period -> one asset
   or the neutral fallback, resolved by the manifest resolver.
6. **Visual presentation** - positioning, scaling, fade, and token cosmetics
   (§1). The light/dark appearance preference combines with any of the
   above through per-state light/dark token variants.

Artwork selection rules (keyed to the active geographic profile, never to
the user's physical or account location):

- Twin Cities Home Base -> the Minnesota (Twin Cities) collection.
- A Minnesota travel site (when such profiles exist in a later stage) ->
  the Minnesota collection.
- A Wisconsin profile -> the Wisconsin collection, when populated; until
  then, the neutral fallback (never Minnesota artwork borrowed silently).
- A Home Base outside Minnesota -> its configured state's collection.
- Returning to a Minnesota Home Base restores the Minnesota artwork,
  because selection follows whichever profile is active at render time.
- Phase 4 wires the reading of the active profile only; profile switching
  itself is Stage 2A's existing session-level mechanism and is not extended
  (see §5).

Scaling design: the manifest is data-driven, so the design anticipates
50 states x 12 assets (600 backgrounds) with no code change per state or
season and no hard-coded state/season image conditionals anywhere in the
renderer. Only the active collection's currently needed asset is loaded;
nothing is preloaded across collections or seasons.

## 4. Populated artwork and the neutral fallback

Only Autumnal and Hibernal artwork exists: four approved banners, all
1920x1280, flat Minnesota lake scenes with extended sky - Autumnal Sunrise:
Trumpeter Swan; Autumnal Moonrise: American Beaver; Hibernal Sunrise:
Fisher (single size-accurate track trail); Hibernal Moonrise: Great Horned
Owl (soaring, brightly lit). Filenames and MD5 checksums verbatim from
ASSET-MANIFEST.md:

| Asset (Space source path `space/client/src/assets/`) | MD5 |
|---|---|
| `banner-autumnal-day.webp` | `b4c6f0dd06aa5e2092845a8b5a539000` |
| `banner-autumnal-night.webp` | `27ae45348f0d6d0bb5b4377f80f4bad4` |
| `banner-hibernal-day.webp` | `88e829f6c2cfef2430459547afdc1c53` |
| `banner-hibernal-night.webp` | `bd7b8879244bb195ef3b3439f2c2102f` |

The export also carries byte-identical copies at
`backgrounds/twin-cities/autumnal/day.webp`,
`backgrounds/twin-cities/autumnal/night.webp`,
`backgrounds/twin-cities/hibernal/day.webp`,
`backgrounds/twin-cities/hibernal/night.webp` - the layout Phase 4 adopts.
Before any asset is copied into the candidate, its MD5 is re-verified
against the table above; a mismatch stops the integration.

Fallback rule: Prevernal, Vernal, Estival, and Serotinal slots are
unpopulated. When the active collection has no artwork for the current
season/lighting slot, the presentation is the deliberate neutral fallback
from SEASONAL-THEME-SYSTEM.md §5: a plain theme-coloured background, the
standard fade into the page background colour, and untinted (default)
cosmetic tokens. Never a broken image, and never artwork borrowed from
another season or another state. (This deliberately differs from the live
Space, where the Autumnal pair serves as the non-Hibernal default; that
masking does not transfer.) Any future within-collection default pair
would be a manifest metadata decision, not renderer behaviour.

## 5. Explicit removals / adaptations (hard-coded Space content)

These Space hard-codings must NOT carry over (EXPORT-REPORT.md names them
directly):

- **St. Paul weather and sun-time assumptions.** `App.tsx` takes sun times
  from its St. Paul `getWeather` payload and DATA-PLAN/config transcribe
  St. Paul as the weather location. In Phase 4, location and timezone come
  from the active geographic profile: `weatherContextForProfile()` in
  `src/profiles.js` (coordinates + IANA timezone), the same context the
  hero weather and Find a Species already use. A profile with no complete
  weather context has no sun rule; the day/fallback presentation applies
  and no other profile's sun times are substituted.
- **Hard-coded observer name / iNaturalist ID.** The Space's `UserName`
  component and `space/server/src/config.ts` hard-code ahoppe2025 /
  9701310. In the candidate, identity comes only from the User Profile
  (`buildUserProfile()` in `src/profiles.js`, sourced from
  `data/config.json` `data_subject`). The theme system needs no identity
  at all; where header styling colours the displayed name
  (`--header-accent`), the name text itself is whatever the existing
  profile-driven rendering already produces. Likewise the candidate's
  remaining literal name/place strings in `index.html` are pre-existing
  Stage 2A content, out of Phase 4's scope to change, and Phase 4 adds
  no new literals of this kind.
- **Space runtime pieces.** No `getWeather`/`getOverview`/`searchSpecies`
  server actions, no React Query, no `.hatch-space-root` shell behaviours,
  no `tc-theme` / `tc-zoom` / `tc-bg-override` storage keys (candidate
  equivalents are the existing `tcus-theme` / `tcus-zoom` and a new
  `tcus-`-prefixed override key).

## 6. NOT in Phase 4

- No Vacation Mode.
- No Travel Site creation.
- No geographic-profile creation UI (and no onboarding UI changes; the
  blank-installation pathway stays as Stage 2A left it).
- No nationwide artwork generation or population: no new artwork for any
  state or season, no Wisconsin collection population, no asset creation
  of any kind. Only the four manifest banners in §4 are in scope.
- No Stage 1 / Stage 2A behaviour changes. Protected, byte-for-byte in
  behaviour:
  - iNaturalist sync, including sliding-window pagination, retries,
    checkpointing and checkpoint fingerprint, and migrations
    (`src/data.js`, profile migration in `src/profiles.js` /
    `PROFILES_KEY`, `PROFILE_MIGRATION_VERSION`).
  - The feature registry, generic shell, and homepage layout
    (`src/features.js`, `src/shell.js`, `src/layout.js`) - no new
    registrations, no shell branches, no layout format change.
  - Blank-installation safeguards: a blank installation shows no
    configured installation's data, starts no sync and no weather fetch,
    and (new in presentation only) shows no Twin Cities artwork.
  - Find a Species eligibility, ranking, caching, and weather logic
    (`src/find-a-species.js` and its wiring in `src/app.js`).
  - The existing season computation, hero weather behaviour (except the
    two flagged presentation deltas in §1: dark-default fallback and the
    forecast-strip contents - each separately approved), map zoom
    behaviour, and display-options behaviour.
- No GitHub push, no deployment, no changes outside this working copy.

## 7. Phase 5 verification outline (after integration)

1. **Browser scenarios repeated**: the full pre-integration scenario set
   re-run against the integrated build - first load, sync (needed and
   up-to-date states), tab switching (Unobserved / Recently observed /
   Targets), Find a species / Information / Map pill flows through the
   shell, species detail open/close, pagination, filters, display
   options - confirming identical behaviour with the new presentation.
2. **Six-season resolution checks**: with the clock stubbed into each of
   the six seasons x day/night, verify Autumnal and Hibernal resolve to
   the MD5-verified manifest assets and Prevernal, Vernal, Estival, and
   Serotinal resolve to the neutral fallback, with no borrowed artwork
   and no broken image; boundary dates (Feb 28/29, Mar 1, Nov 30, Dec 1)
   checked explicitly.
3. **Override persistence**: Sunrise/Moonrise override applies
   immediately, survives reload within the same day/night period, and
   clears at the next sun boundary; fallback season exposes no active
   override.
4. **Light/dark independence**: all four combinations (light/dark x
   Sunrise/Moonrise) per populated pair, plus fallback season in both
   themes; fresh profile paints dark by default; a saved `tcus-theme`
   choice wins in both directions.
5. **Profile-driven artwork switching**: with a second geographic profile
   present in a test registry, activating it switches the collection per
   §3 (Wisconsin/unpopulated -> fallback), and returning to the Minnesota
   Home Base restores the Minnesota artwork; selection never follows
   device/account location.
6. **Blank installation**: a blank installation renders the setup state
   with the neutral presentation only - no Twin Cities artwork, no
   weather, no sync, no configured data.
7. **Automated suite re-run**: the candidate's full suite
   (`npm test` - `tests/*.test.mjs`, including `stage2-architecture`,
   `stage2-corrections`, `stage2-shell`, `profiles`, `migration`,
   `pool`, `refresh`, `find-a-species`) passes unmodified; new pure
   tests for the manifest resolver may be added, existing tests may not
   be weakened.
8. **Stage 1 file comparison**: diff the integrated tree against the
   stage2a-final baseline (`~/workspace/unobserved-species-stage2a-final.zip`,
   the baseline named in STAGE-2A-SHELL-REPORT.md) and confirm the diff
   contains only the §2 files: the two new presentation modules, the
   `backgrounds/` assets, and the presentation deltas in `index.html`,
   `styles.css`, and the minimal wiring in `src/app.js`. `src/data.js`,
   `src/features.js`, `src/shell.js`, `src/layout.js`, `src/profiles.js`,
   and `src/find-a-species.js` must be unchanged.
