# Stage 2A UI Refinement - Phase 1: Read-Only Diagnosis and Implementation Proposal

**Status:** Phase 1 deliverable. Diagnosis and proposal only. **No source file, markup, CSS, script, configuration, or asset has been modified.** The only new file is this document.

**Method.** All findings below come from (1) full reads of `src/shell.js`, `src/features.js`, `src/layout.js`, `src/seasonal-theme.js`, `src/theme-manifest.js`, `index.html`, `styles.css`, and the navigation/theme/weather sections of `src/app.js`; (2) the existing unit suite run in place (196/196 pass, 0 skipped - the suite's temporary module copies self-delete, and all source checksums were re-verified identical afterwards); and (3) a live transition probe run in a headless Chrome against a **scratch copy** of the tree at `/tmp/phase1/app` (the packaged tree and its `browser-validation/` artifacts were never served or written). Probe conditions: seeded cache fixture (3-species pool, the harness's own `seedData()`), Open-Meteo stubbed with the harness's payload shape, clock stubbed to 2026-11-15 15:00 UTC (Autumnal, day period), desktop 1280x800 and mobile 390x844. Probe states are labelled D0-D8 (desktop), L1 (saved layout), M0-M2 (mobile) and quoted throughout. Every claim is marked **verified** (code read + probe, or code read alone where the mechanism is deterministic) or **hypothesis** (owner-reported, not reproduced).

**Baseline checksums (unchanged before and after this diagnosis):** `src/data.js` `1506decf99734a8d80c0064bab41ab75`; `src/shell.js` `9f05aed4e2e89db55e8bf5c481be8cf5`; `src/features.js` `9d272083feb9ada7c4ca653e6a1687df`; `src/app.js` `f9a6edff0f568bae6b5995a0c98b2b17`; `src/layout.js` `22f661aa790b20b85f1da6dfd5e50632`; `index.html` `a289a6461a800dc82c8370dca3a90e42`; `styles.css` `93116b9808519def92abca1be980235a`.

---

## A. Navigation diagnosis

### A.1 The ten questions, answered

**1. Who currently owns page-style presentation state?**
The application, not the shell - and it owns it in **two independent variables** in `src/app.js`:
- `currentView` (app.js:128), a CSS-selector string (`'#list-view'` initially), written only by `showPage()` (app.js:138).
- `activeFeatureId` (app.js:16), a feature id (`'unobserved-species'` initially), written only by `activateTabFeature()` (app.js:224) and read by `updatePanel()`, `toggleStar()`, and `applyHomepagePlan()`.

The shell (`src/shell.js`) owns no presentation state at all. It is a set of pure functions plus one entry-point applicator: `shellEntries()` (plan resolution), `resolveOpen()` (open permission), `tabViewVisibility()` (which **tab-surface** views an activation shows/hides), and `applyShellEntries()` (entry-point show/hide and re-sequencing). Nothing in the shell knows which page is open.

**2. How do shell and app coordinate opening and closing views?**
Through exactly one generic click binding (app.js:649): every `[data-feature-entry]` click calls `openFeature(featureId)` (app.js:247), which asks the shell's `resolveOpen()` for permission, then dispatches **by surface**:
- `surface === 'tab'` → `activateTabFeature()` (app.js:224): uses the shell's `tabViewVisibility()` to hide/show views **within the tab-surface view union only** (`list-view`, `recent-view`, `targets-view`), toggles the `active` class on **tab-surface entry elements only** (app.js:234-237), sets `activeFeatureId`, and runs the feature's registered activator hook.
- `surface === 'pill'` (the three page features) → a registered opener from the app-owned `featureOpeners` map, or the generic fallback `showPage('#' + views[0])` (app.js:258). Find a Species registers `openFind()` (app.js:355), whose first act is `showPage('#find-view')`. Map and Information have no opener and use the generic path.

`showPage()` (app.js:138) is an app-private primitive: it adds `hidden` to **every** `.view` element and removes it from the one named, sets `currentView`, and calls `updatePanel()`. The shell is not consulted and does not learn the result. The page views' Back buttons bypass the feature system entirely: they are bound directly to `showPage('#list-view')` (app.js:639).

**3. How do page-style and tab-style transitions interact?**
Asymmetrically, and this is the defect (root cause RC1 below):
- **Tab → page:** works. `showPage()` hides all views, so no tab view survives.
- **Page → page:** works for visibility (same reason).
- **Tab → tab:** works. `tabViewVisibility()` covers the whole tab union.
- **Page → tab:** **broken.** `activateTabFeature()` hides only tab-union views. The open page view (`find-view`, `info-view`, or `map-view`) is not in that union, is never hidden, and remains in normal document flow beneath the tab content.
- **Page → Back button:** visibility works, state does not (see RC5).

**4. Are containers re-appended or reordered during transitions?**
Not during clicks - but yes at plan application. `applyShellEntries()` (shell.js) re-appends every presented entry element to its own parent, in layout order, each time `applyHomepagePlan()` runs (from `init()` and from `renderData()` after every sync, app.js:469). Re-sequencing is **per container**: the `.header-nav` bar and the `.tabs` row are ordered independently from the one global layout sequence. This is how the current bar order is produced, and it is also why a saved layout controls the bar (question 8). View sections themselves are never re-appended.

**5. Do classes, inline styles, or attributes persist after transitions?**
Yes, several, by different owners:
- `currentView` and `activeFeatureId` persist independently and can disagree with the displayed view (RC2).
- Entry `active` classes: set/cleared only by `activateTabFeature()`, only for tab-surface entries. Page (pill-surface) entries **never** receive `active` management anywhere in the codebase (verified: the only entry-`active` write is app.js:236). `showPage()` touches no entry classes, so stale `active` survives page transitions (probe D1, D7, D8).
- Inline `style.display` on entry elements is written by `applyShellEntries()` and re-applied at each plan application - shell-managed, consistent, not a transition defect.
- `.hero-top.panel-hidden`: toggled by `updatePanel()` on every transition. Its only CSS rule (`.hero-top.panel-hidden{grid-template-columns:minmax(0,1fr)}`) is **inert** - `.hero-top` is a flex container in the current composition, so the class flips without visual effect. It is a stale leftover of the earlier grid composition.
- Theme inline custom properties on `<html>` are written by `src/seasonal-theme.js` and are navigation-independent (they persist across transitions by design and are never touched by navigation code).
- `document.body.style.zoom` persists across transitions (user preference, by design). Map pan/zoom `img.style.transform` persists per map (by design).

**6. Do listeners or rendered content accumulate?**
No - **verified**. All listeners are bound once in `init()` (entries, Back buttons, filters, the delegated document click handler, `#find-content` delegation). No transition path binds a listener. All renderers replace `innerHTML` (`renderList`, `renderRecent`, `renderTargets`, `renderFind` via `#find-content`), so content does not accumulate; `openFind()` replaces `#find-content` on every open. The one repeated-binding pattern, `renderBlankState()` binding `#blank-begin`, runs once on a terminal path. The Map easter-egg `IntersectionObserver` is created once.

**7. Does page-specific CSS change shared masthead or navigation dimensions?**
No page-scoped selector touches the header - **verified** by full read of `styles.css` (409 lines): there are no `#find-view …`, `#info-view …`, or `#map-view …` rules affecting `.hero`, `.hero-top`, or `.header-nav`. The header geometry changes across transitions come from composition and state, not page CSS (RC4): `#hero-panel` is `display:contents` inside the shared `.hero-top` flex row, so when `updatePanel()` hides it, its two cards (Season, Weather) leave the row and the two shared cards (count column, geo-map card) absorb the freed flex space. Separately, when a banner state is active, `html[data-banner-season] .hero{min-height:min(66.67vw,860px)}` applies on **all** views equally (probe: hero height constant 853px on desktop in every state).

**8. Does saved layout ordering (tcus-layout-v1) expose or change the defect?**
It does not cause the visibility defect, but it fully controls entry order, including the navigation bar - **verified by probe (L1)**. The stored layout at probe start held the registry order (`unobserved:0, area-map:1, find:2, information:3, recently:4, targets:5`). After the stored order of the four page features was reversed and the page reloaded, the header bar's DOM order became **Information, Find a species, Map, Home** - the saved layout re-sequenced the bar exactly, and the reversed order persisted into a subsequent fresh mobile page in the same browser profile (M0). `validateLayout()` (layout.js) preserves a stored layout's sequence (it sorts by stored `order` and re-sequences 0..n-1); it never reconciles stored order against the registry's current default. Consequence for the approved reorder: **any installation with an existing saved layout will keep its stored bar order** unless the implementation explicitly addresses stored layouts (decision OD-2, section D).

**9. Do dependency checks or missing-view safeguards interact with presentation?**
They gate entry points, atomically, and neither cause nor mitigate the defect - **verified**:
- `resolveOpen()` is consulted before any state mutation in both `activateTabFeature()` and `openFeature()`; a refusal (not-in-plan, no-surface, no-view-implementation, missing-view-implementation, dependencies-missing) changes nothing and only notifies. No partial state is possible on refusal.
- `applyShellEntries()` presents an entry only when it is presentable, runnable, and all its declared views exist in the DOM; otherwise the entry is hidden (`style.display='none'`) and, per the Stage 2A active-class correction, stripped of `active`.
- Presentation is therefore context-dependent by design: on a cold start with no pool, the pool-dependent entries (Home, Find, Recently observed) are hidden until data exists (the harness's cold-start check records exactly this).
- One interaction deserves note: `applyHomepagePlan()` (app.js:203) contains a data-driven fallback - if the active tab feature becomes unusable after a data event, it activates the first usable tab. If that ever fires while a page view is open (e.g. a sync completing while the user is on Map), it would take the same broken page→tab path and stack a tab view over the page view. This is a code-verified mechanism; it was not live-probed (the probe's API is stubbed, so no sync completes mid-session).

**10. Does every primary-page transition behave consistently?**
No - **verified**, by code and by probe. The consistency matrix:

| From → To | Views correct? | Active entry correct? | Hero panel correct? |
|---|---|---|---|
| Tab → Tab | Yes | Yes | Yes |
| Tab → Page | Yes | **No** (previous tab entry keeps `active`; page entry never gets it) | Panel hides (by design), shared cards resize (RC4) |
| Page → Page | Yes | **No** (stale `active` from before) | Yes (stays hidden) |
| Page → Tab | **No** (two views visible) | Partial (tab entry set; page view still shown) | **No** (panel stays hidden after returning Home) |
| Page → Back | Yes | **No** (active tab unchanged, may not match shown view) | **No** when active tab is not Home |

### A.2 Reproduction steps

Against any configured install (or the probe environment described above):

1. Load the app. Home shows: only `list-view` visible, season/weather cards present, Home entry active. *(Probe D0.)*
2. Click **Map**. Only `map-view` shows - but the Home entry still carries the active styling, the Map entry does not, and the count and map cards in the header roughly double in width. *(D1.)*
3. Click **Home**. **Both** `list-view` and `map-view` are now visible, stacked in the page; the season/weather cards do **not** return. Document height grows from 1,704px (initial) to 2,701px. *(D2.)*
4. Click **Find a species**, then the **Recently observed** tab. `recent-view` and `find-view` are both visible; no header-nav entry is active. *(D4.)*
5. Click **Home**, then **Targets**. Three sections are visible at once: `list-view`, `targets-view` (Targets legitimately owns both list and targets sections) **and the still-open `find-view`**. *(D5, D6.)*
6. Click **Targets**, then **Map**, then the Map page's **Back** button. Only `list-view` shows, but the Targets tab is still marked active, `targets-view` is hidden despite Targets being the "active" feature, and the season/weather cards are still missing. *(D7, D8.)*

### A.3 Root causes (verified unless marked)

**RC1 - Split visibility ownership; no page-exclusivity mechanism. (Primary.)**
Two visibility systems partition the views by surface and never reconcile: `showPage()` (app.js:138) manages **all** `.view` elements but is only invoked on page-ward paths; `tabViewVisibility()` (shell.js) manages only the tab-surface union and is only invoked on tab-ward paths. There is no code path that hides page views when a tab activates. Evidence: probe D2 (`list-view` + `map-view`), D4 (`recent-view` + `find-view`), D5 (`list-view` + `find-view`), D6 (three sections), M2 (same defect on mobile).

**RC2 - Split presentation state; `updatePanel()` reads a stale conjunction.**
Hero-panel visibility is derived from `currentView === '#list-view' && activeFeatureId === 'unobserved-species'` (app.js:129). Tab activation never updates `currentView`; page opening never updates `activeFeatureId`. After any page visit, `currentView` still names the page, so returning Home via its nav entry leaves the panel hidden (probe D2, D5: `heroPanelHidden: true` on the Home view). "Returning Home does not restore the original layout" is this cause plus RC1.

**RC3 - Page entries have no active-state management.**
The only entry-`active` write in the app (app.js:236) is scoped to tab-surface entries during tab activation. Page entries can never display active, and whatever tab entry was last active keeps the styling across page views (probe D1: Home active while Map displayed; D7/D8: Targets active while Map, then list, displayed; D4: nothing active in the header nav).

**RC4 - The shared header's flex row mixes shared cards with Home-only cards.**
`.hero-top` is a flex row (dashboard composition, styles.css "Refined Balanced Dashboard" section) containing the count column (flex 1), the geo-map card (flex 1.4), and `#hero-panel` as `display:contents`, whose Season (1.1) and Weather (1.05) cards join the same row. Hiding the panel on non-Home states redistributes the row: measured at 1280px, count card 207px → 413px (Map) / 432px (Find) / 375px (post-Back); map card 324px → 612px / 638px / 559px. On mobile the cards stack, so hiding the panel instead shrinks the hero (measured height 1,375px → 862px), displacing everything below it. This is the verified mechanism behind "header dimensions change", "cards compressed/distorted", and "navigation displaced" (on mobile). The residual width variance between different non-Home states (413 vs 432 vs 375) is measured but its mechanism was not isolated; it is not needed to explain the symptom class. The hero's own height on desktop does **not** change (banner min-height dominates, 853px in all probe states).

**RC5 - Back buttons bypass the feature system.**
`[data-back]` buttons call `showPage('#list-view')` directly (app.js:639). They update `currentView` but not `activeFeatureId`, not tab `active` classes, and not tab-view visibility beyond showPage's blanket hide - which also hides `targets-view` while Targets remains the marked-active feature (probe D8). Three state holders (displayed view, `activeFeatureId`, entry classes) end in three-way disagreement.

**RC6 - Saved layouts own the bar order (contributing, and decisive for the reorder).**
See question 8. Not a defect in itself - the layout is user-owned data - but it means registry-order changes alone do not deliver the approved navigation order to existing installs.

**Hypotheses not verified.** A literal narrowing of the species list itself was **not** reproduced: in every probe state the list section's own layout (including its ≥901px two-column grid) was unchanged; the list only ever shared the page with a stale page view or lost its header panel. The owner's report of narrowing may reflect their real viewport, real data volume, or a persisted zoom value; it is not explained by RC1-RC6 and should be re-examined against the owner's environment if it persists after the RC1-RC5 repair. "Find a Species content remains visible beneath Home content" is RC1 (verified). "Layout dimensions drift across transitions" is RC4 plus document-height growth from stacked views (probe: 1,704 → 2,701 → 3,193px across D0→D2→D6).

### A.4 Complete transition trace (one representative broken path)

Map → Home, as executed today:
1. Click on `[data-feature-entry="area-map"]` (earlier) → `openFeature('area-map')` → `resolveOpen` ok, surface `pill`, no opener → `showPage('#map-view')`: all `.view` get `hidden`; `#map-view` unhidden; `currentView='#map-view'`; `updatePanel()` hides `#hero-panel` (RC4 width change). `activeFeatureId` still `'unobserved-species'`; entry classes untouched (Home still `active`, RC3).
2. Click on `[data-feature-entry="unobserved-species"]` → `openFeature` → `resolveOpen` ok, surface `tab` → `activateTabFeature('unobserved-species')`: `activeFeatureId='unobserved-species'`; `tabViewVisibility` returns show `[list-view]`, hide `[recent-view, targets-view]` - **`map-view` is not in either list**; `list-view` unhidden; tab entries' `active` synced; `updatePanel()` computes `currentView==='#list-view'` → false (still `'#map-view'`) → panel stays hidden (RC2); activator hook `renderList()` runs.
3. Result: two views in flow, Home panel missing, document ~1,000px taller than Home initial. No error is raised anywhere; every individual function behaved as written.

### A.5 Affected files and functions

| File | Functions / regions | Role in the defect |
|---|---|---|
| `src/app.js` | `showPage` (138), `updatePanel` (129), `activateTabFeature` (224), `openFeature` (247), `applyHomepagePlan` fallback (203), Back binding (639), state vars (16, 128) | Owns both state variables and both visibility paths; the defect lives here and in the shell contract it consumes |
| `src/shell.js` | `tabViewVisibility` (tab-union only), `resolveOpen`, `applyShellEntries` | The shell offers no page-exclusivity primitive; not a shell bug - an incomplete shell contract the app works around with `showPage` |
| `src/features.js` | Registry surfaces/views | Declares pages as `pill` and tabs as `tab`; the surface split is what partitions the two visibility systems |
| `styles.css` | `.hero-top` flex row + `#hero-panel{display:contents}` (dashboard M3 section); inert `.hero-top.panel-hidden` rule | RC4 geometry coupling; one dead rule |
| `index.html` | `.header-nav` inside `header.hero`; view sections in `<main>` | Structure is sound; the nav already sits outside page containers |

---

## B. Shell repair proposal

**Confirmation of the agreed architecture.** In the proposed architecture the shell owns the authoritative active-page presentation state: it - not the app - computes, for any feature activation, the complete set of views to show and hide across **all** surfaces, and synchronizes the `active` state of **all** entry points. Page-style views become mutually exclusive by construction; tab-style views remain independently managed within the same computation (a tab feature's declared views, including Targets' shared `list-view` + `targets-view` pairing, are shown exactly as today). The shell stays generic: the new logic operates only on registry-declared surfaces and view ids, with no feature ids, no per-feature branches, and no profile assumptions.

**Explicit statement: no shell changes have been made.** `src/shell.js` is byte-identical to the baseline (`9f05aed4e2e89db55e8bf5c481be8cf5`), verified after all diagnosis work. Everything in this section is a proposal for owner approval.

### B.1 Exact proposed shell changes (narrowest scope)

Two additions to `src/shell.js`, both in the module's established style (pure computation + a stand-in-DOM-testable applicator, mirroring `tabViewVisibility` / `applyShellEntries`):

1. **`activationVisibility(entries, featureId)`** (pure). Generalizes `tabViewVisibility`: given the shell entries and the feature being activated, return `{ show, hide }` where `show` is the feature's declared views and `hide` is the union of **every other shell-managed feature's declared views** (tab and pill surfaces alike), minus `show`. For tab features this reduces to today's tab-union behavior plus the page views; for page features it yields exactly their one view against everything else. `tabViewVisibility` is retained as a thin compatible wrapper (its existing unit tests pin its contract) or re-implemented on top of the new function with identical tab-surface results.
2. **`applyActivation(root, entries, featureId)`** (applicator). Applies an `activationVisibility` result to the page: adds `hidden` to every view element in `hide`, removes it from `show`, and toggles the `active` class on **every** discovered `[data-feature-entry]` element to match the activated feature (presented entries only; it composes with, and does not replace, `applyShellEntries`' presentation/active-stripping rules). Returns a summary like `applyShellEntries` does, for tests and diagnostics.

Nothing else in the shell changes: `shellEntries`, `resolveOpen` (including all refusal reasons and the missing-view safeguard), `existingViewIds`, `missingDeclaredViews`, and `applyShellEntries` are untouched. No registry-contract, surface-vocabulary, or dependency-semantics change: surfaces remain `'tab' | 'pill'`, entryPoint contracts are unchanged, and no feature declaration is edited for the repair itself.

### B.2 App-side changes the shell change requires (summary; detail in section E)

The shell addition only repairs the defect if the app routes **every** presentation change through it: `openFeature` and `activateTabFeature` collapse into one activation path (`resolveOpen` → opener/activator hooks → `applyActivation`); `showPage()` is retired; the Back buttons activate the currently active tab feature through the same path instead of calling `showPage` directly; `currentView` is deleted and `updatePanel()` derives panel visibility from the single `activeFeatureId`; `applyHomepagePlan()`'s fallback uses the same activation path. Find's compute-then-render opener is preserved as a hook around activation, exactly as activators are today.

### B.3 Why an app-level-only repair is not sufficient

A local fix is *possible* - e.g. `activateTabFeature` could additionally hide every `.view` not in its show list. It is not sufficient, for four reasons:
1. **It duplicates shell knowledge in the app.** Which views exist, which feature owns them, and how the missing-view safeguard treats them are the shell's declared domain (`existingViewIds`, `missingDeclaredViews`, the entryPoint contracts). An app-side "hide all `.view` except…" hardcodes the page/tab partition in a second place; the two copies will drift the first time a feature declares multiple views or a new surface appears.
2. **It leaves a second caller broken.** `applyHomepagePlan()`'s data-driven fallback activates tabs outside the click path; an app-only patch must remember to fix that path too, and any future caller reintroduces the defect. A shell-owned activation makes the correct behavior the only behavior the mechanism offers.
3. **Active-state synchronization is already a shell responsibility.** The Stage 2A correction deliberately put entry `active` stripping in `applyShellEntries`; leaving activation-time `active` sync for page entries in the app splits one responsibility across two modules again - the same split that produced RC3.
4. **The owner has already decided the architecture.** The Phase 1 brief records the agreed decision that the shell owns authoritative active-page state because it coordinates the shared experience. An app-only fix would contradict that decision while appearing to work.

### B.4 Risks and the tests that retire them

| Risk | Assessment | Retiring evidence |
|---|---|---|
| Registry contracts | None expected: no contract, surface, or declaration change | Existing registry/layout/shell unit tests pass unmodified except order pins (section E) |
| Dependency semantics | None: `resolveOpen` and gating are reused verbatim; refusals stay atomic (checked before any activation is applied) | Existing shell test suites + refusal-path browser checks |
| Blank-slate behavior | The blank path (`renderBlankState`) does not use activation and is untouched; risk is only via shared imports | Blank browser checks (onboarding-only render, zero storage writes) re-run and passing |
| Saved layouts | `applyShellEntries` ordering is untouched; activation is order-independent. Separately, stored order vs the approved reorder is a data question (OD-2), not a shell risk | Saved-layout browser scenario re-run; L1-style probe repeated post-implementation |
| Profile independence | The new functions consume only registry/layout/context inputs, like the existing shell; no ids or geography | Existing new-feature/missing-view harness variants re-run; shell unit tests with synthetic registries (already the established pattern) |
| Targets' shared `list-view` | The union computation must never hide a view the activated feature also declares (set difference handles this; Targets activating shows `list-view` + `targets-view`, Home activating hides `targets-view` but shows `list-view`) | Dedicated unit tests for the shared-view case + the five transition sequences in section F |

### B.5 What this proposal deliberately does not do

No change to how entry points are presented or ordered; no change to the layout system; no new storage keys; no change to `src/data.js`; no CSS-only hiding (the repair is a state/visibility-mechanism change - the existing `.hidden{display:none!important}` already removes inactive views from flow completely, so once the right views are hidden, no layout space remains).


---

## C. Theme diagnosis and proposal

### C.1 Current theme and banner-selection flow (verified from code)

1. **Pre-paint:** an inline script in `index.html` reads `tcus-theme` (saved preference) or the device `prefers-color-scheme` and sets `data-theme` on `<html>` before first paint. Read-only; no write.
2. **Controller:** on a configured install only, `init()` creates the seasonal theme controller (`createSeasonalTheme` in `src/seasonal-theme.js`), handing it two live getters: the app's own ecological season (`ecologicalSeason()` in app.js - the sole six-season calendar) and the **session's active geographic profile id**. On a blank install `init()` returns before this point, so no controller, no artwork, and no theme storage access occur.
3. **Sun rule:** `loadWeather()` hands the active profile's daily sunrise/sunset to the controller via `setSunTimes()`. `sunPeriod(now, sunrise, sunset)` yields `day`/`night`; unknown sun times fall back to `day`. The controller re-evaluates on a 60-second tick.
4. **Override:** `tcus-bg-override` stores `{period, sunPeriod}` only on an explicit user click on the Sunrise/Moonrise control. `effectivePeriod()` lets the override win while the sun-rule period still equals the period recorded at choice time; at the next real sunrise/sunset boundary the record is stale, is removed, and the sun rule resumes.
5. **Resolution:** `resolveTheme(collectionId, season, period)` in `src/theme-manifest.js` maps the **active profile** to a collection (`collectionForProfile`), then season + period to a slot: asset path, spotlight animal, and that slot's curated token bundle. Unpopulated seasons (Vernal, Estival, Serotinal), unregistered collections, and unknown profiles resolve to `THEME_FALLBACK` - never to a neighbouring season's or collection's artwork or palette. Six slots are populated (Prevernal, Autumnal, Hibernal × day/night); each carries a full 13-token UI palette in independently curated light and dark variants, plus fade/fade-band/bubble/header-accent/band values sampled from the artwork.
6. **Application:** `applyTokens()` resolves the UI token set for the current appearance (`data-theme`) and writes the semantic CSS custom properties as inline properties on `<html>` (`cssVarsFor` mapping). A `MutationObserver` on `data-theme` re-applies when the user toggles Light/Dark. The banner `<img>` is pointed at the single resolved asset (only that asset is ever requested); `data-banner-season`/`data-banner-period` attributes drive the CSS banner-token pointer layer, which remains only as the pre-script first-paint fallback.
7. **Deliberately unthemed:** county colours, ECO_SEASONS colours, status pills (rarity/recency/introduced), sync-state colours, and Find verdict colours keep their own meanings in every state.

### C.2 Current relationship between the background override and semantic tokens (precision note)

The override record itself stores only a period choice; it has no token payload and no independent token path. However, palette resolution consumes the **effective** period - `applyTokens()` is called with the override-resolved period - so choosing Moonrise during the day changes the artwork **and** applies the night slot's curated palette together, through the single resolver. The two cannot diverge in the current code. This matters for wording: the Phase 1 brief describes the override as one that "does not independently alter semantic theme tokens". If that phrase means "has no token mechanism of its own", the current code already complies. If it means "the palette must stay on the sun-rule period while only the artwork is overridden", that would be a **behavior change** from the current candidate, not a preservation. This is listed as owner decision OD-3; the implementation proposal preserves the current behavior until the owner says otherwise.

### C.3 Curated manifest extension proposal

Keep `src/theme-manifest.js` + `src/seasonal-theme.js` exactly as the architecture. Extensions, in order of necessity:

1. **Documented sampling/curation procedure (required process change, no code).** Add a short procedure note (manifest header or a companion doc) recording how a new banner/background gets its palette: sample the artwork's dominant and accent colours at asset-preparation time; curate them into the 13 UI tokens + fade/band/bubble values for **both** appearances; verify with the existing WCAG contrast assertions before the slot is populated. This formalizes what was done by hand for the six existing slots and is the mechanism by which future geographic profiles and supported user-selected backgrounds acquire palettes - as manifest data, never as runtime analysis.
2. **No structural manifest change is required for future profiles/backgrounds.** Collections are already keyed by profile id; a future supported background is a new slot (asset + animal + curated tokens) in a collection. Unpopulated slots already resolve to the neutral fallback. Nothing in the resolver needs to change to admit more collections.
3. **Midday/Sunset modifiers (the only functional theme addition; see C.5).** Optional per-slot curated overlays, resolved deterministically from data the controller already holds.

**Confirmation: no runtime image sampling, canvas extraction, or dominant-colour analysis is proposed or required, and no additional API requests of any kind are introduced.** Theme resolution remains a deterministic table lookup over (active profile, season, effective period, appearance[, daypart]).

### C.4 Light/Dark and contrast behavior

Unchanged by this proposal. Both appearances exist for every populated slot as independently curated variants of the same environmental family (not inversions); the neutral fallback pair is the application's original base palette in both appearances. Preference behavior is preserved exactly: device `prefers-color-scheme` when no saved preference exists; a saved `tcus-theme` preference wins; the pre-paint script prevents a flash of the wrong appearance. Every token variant - including any future modifier overlay (C.5) - must pass the existing automated WCAG assertions (text pairs ≥ 4.5, accent/focus ≥ 3.0) in the unit suite; a variant that fails is adjusted, never shipped with a weakened threshold.

### C.5 Sunrise/Moonrise plus automatic Midday/Sunset modifiers

**Agreed constraint:** Sunrise and Moonrise remain the only user-facing temporal states and the only control. Midday/Sunset are automatic, subtle, and daytime-only.

**Feasibility from existing data (verified):** the controller already holds the active profile's sunrise and sunset instants (handed over by `loadWeather()`), the current time (its 60-second tick), and the effective period. A **daypart** can be computed purely from those three values - e.g. *morning* from sunrise through the first quarter of daylight, *midday* through the middle half, *evening* through the final quarter to sunset - with no new request, timer, storage, or infrastructure. When sun times are unknown, the existing rule already falls back to `day`; the modifier layer would fall back to the unmodified day palette.

**Proposed shape (curated, deterministic):**
- Each populated **day** slot in the manifest may carry an optional `dayModifiers` entry: three small token overlays (`morning`, `midday`, `evening`) in the established style - morning warmer/brighter, midday clearer/more neutral, evening warmer amber/copper. Overlays may touch only environmental tokens (surface family, accents, fade, bubble, band). They must not touch text tokens except within the contrast-validated envelope, and must never touch the deliberately unthemed data-bearing colours.
- `resolveUiTokens` gains the daypart as a final resolution input: base slot palette → appearance variant → modifier overlay (absent overlay = today's behavior, bit for bit).
- The controller computes the daypart inside its existing `apply()` tick and passes it through; modifier boundaries therefore take effect within the existing 60-second re-evaluation, with no layout shift (only custom-property values change) and no interaction with the override: an override selects a period; modifiers exist only inside the day period and follow the sun geometry, not the override. If the owner prefers the modifiers to follow the *effective* day (e.g. an overridden day artwork at night), that is a variant to state at approval time; the default proposal keeps modifiers purely sun-driven and daytime-only.
- Night slots carry no modifiers in this proposal (Moonrise is already the cooler/deeper expression).

**Risk note:** modifier overlays multiply the contrast-validation surface (each populated day slot × 3 overlays × 2 appearances). The existing loop-driven contrast tests extend naturally over the overlays; slots without overlays add no surface. This is the main cost of the feature and the reason it is specified as optional per slot.

### C.6 Future geographic-profile and background palette association

No implementation now; the architecture already supports it and the proposal changes nothing about it: `collectionForProfile(profileId)` selects artwork + palette by profile; a future profile with no registered collection resolves to the neutral fallback (never borrowed Minnesota artwork); a future explicitly supported background selection would be a manifest slot with an associated curated palette, resolved by the same path. Any future mechanism that selects artwork **and** palette together must be built as its own feature and kept distinct from the artwork-period override (`tcus-bg-override`), whose stored shape and lifecycle are not modified by this refinement.

### C.7 Active profile versus viewed map

Compliant by construction today, and preserved: the theme controller's only geographic input is `sessionState.activeGeographicProfileId` (app.js `init`). The Map view displays the active profile's maps; the codebase has no concept of viewing another profile's map, and nothing in this proposal introduces one. When Stage 3 eventually adds Travel Site map viewing, the theme inputs must remain the active profile - this is recorded here as a constraint on that future work, not as work for this stage.

### C.8 Blank-install and neutral-fallback behavior

Preserved exactly: on a blank install the theme controller is never constructed (no artwork request, no control, no storage write; the pre-paint script only *reads* `tcus-theme`); the layout/profile initialization that does occur on configured installs is untouched. Unpopulated seasons and unregistered collections resolve to the neutral fallback palette and no banner layer, as today (browser-verified for the Estival fallback in the existing suite).

---

## D. Visual reconciliation - conflicts presented for owner review (not resolved)

### D.1 The weather card: the directive's premise is stale on two points (CONFLICT W-1)

The Phase 1 brief (§5, "preserve existing decisions") describes an **"existing hour + temperature weather strip"** and **"no additional hourly weather-code or precipitation-probability requests"**. The current candidate matches neither clause:

- **There is no hourly strip.** At the owner's direct instruction earlier today (dashboard refinements round 2, item 2), the `#wx-hours` strip was removed from the dashboard weather widget and replaced by two pills showing the forecast **+6h and +12h** (hour + temperature, with an inclement-weather symbol beside the hour when that hour is inclement). The strip's markup and rendering code are gone; only inert CSS rules remain, per the project's retired-markup precedent. (Find a Species has its own separate weather logic in protected `src/find-a-species.js`, untouched.)
- **The weather request does ask for the "forbidden" fields.** `loadWeather()` (app.js:596) requests hourly `temperature_2m,weather_code,wind_speed_10m` with `forecast_days=2`, and daily fields including `precipitation_probability_max`. The hourly `weather_code` and `wind_speed_10m` exist specifically to drive the pills' inclement symbols; the daily precipitation probability drives the card's "Precipitation % chance" line.

So the directive text describes the pre-refinement application. **Decision OD-1:** (a) ratify the current state - pills, `weather_code`/`wind_speed_10m` hourly fields, `forecast_days=2` - and treat the directive's weather clauses as superseded; or (b) restore the hour+temperature strip and remove the code/wind hourly fields, accepting that the pills lose their inclement symbols (the `src/weather-pills.js` module and its tests would be retired or reduced). A related sub-item: the **mockup's** weather card shows neither the strip nor the +6h/+12h pills - it shows current conditions, high/low, wind, humidity, and two day-ahead mini-chips ("Wed 37°/28°", "Thu 33°/24°") that the application does not currently produce (its daily series is read at index 0 only). Whether those chips are a requirement or mockup illustration is part of OD-1.

### D.2 County-map space: earlier approved composition vs the mockup (CONFLICT M-1)

**Earlier approved (Refined Dashboard spec §2/§4, implemented and reported):** a four-card row - Count | Map | Season | Weather - in the **shared header**, four-across on desktop at ~1200px content width. The count and map cards are present **on all four views**; only Season and Weather are Home-only (inside `#hero-panel`). The map card is the row's largest element (flex 1.4, min-height 190px), present at full size on every page.

**The mockup:** a compact masthead strip (artwork band + integrated title/geographic identity + nav directly beneath) with **no cards in it**; the four cards form a Home dashboard region below the masthead, the map card a compact card among equals; and the new directive states Home dashboard components must not appear on other pages.

**Differences:** map visibility (all views → Home only), position (shared header → Home dashboard), dimensions (largest card, ~612px wide on non-Home states today → one of four equal-ish cards), and dashboard space (other pages currently carry the count+map header on desktop and the full stacked card column on mobile before any page content; Home-only cards would remove that from Find/Information/Map entirely). Desktop implication: other pages gain vertical room and lose the persistent pool-count/area-map presence the earlier spec deliberately kept. Mobile implication: other pages become substantially shorter before content - arguably the mockup's intent - while Home keeps the full dashboard.

**Decision OD-4:** confirm that the count and map cards become Home-only (mockup + directive), superseding spec §2/§4; or retain count+map in the shared header and keep only Season/Weather Home-only (the current behavior). Note the interaction with RC4: Home-only cards also remove the header width redistribution on page transitions, because the shared header would then contain only the masthead and nav.

### D.3 Banner presentation: tall header artwork vs compact masthead (CONFLICT B-1)

**Earlier approved (aesthetic integration Q7):** the seasonal banner sits **behind the persistent header on all four views**, header region only, fading below into the page background. As implemented, that region is tall: `html[data-banner-season] .hero{min-height:min(66.67vw,860px)}` - 853px at a 1280px viewport in the probe - with the header content overlaid on the artwork's upper region in translucent bubbles (largely retired for the dashboard cards, which are opaque now).

**The mockup:** a compact landscape strip, roughly a tenth of that height at equivalent width, with the application title ("Unobserved Species") and geographic identity ("Twin Cities Search Area · Minnesota & Wisconsin") integrated into the strip, and the navigation bar immediately beneath it. The current application has **no visible title element** in its header at all - identity exists only as the eyebrow text inside the count card and the document `<title>`.

**Decision OD-5:** adopt the compact masthead (superseding the tall-banner header), including: the integrated title/geographic-identity element; whether the strip still appears on all four views (the directive's "persistent masthead" language suggests yes; the mockup depicts Home only); and how much of the existing fade/bubble token treatment carries to strip height. The adaptive palette system is unaffected by this decision - it changes the artwork's container, not its token resolution.

### D.4 Saved layouts vs the approved navigation reorder (DECISION OD-2)

Settled as a direction (the order going forward is Home, Find a species, Information, Map), but RC6/probe L1 prove a stored layout preserves its own order indefinitely. Options: (a) leave stored layouts untouched - existing installs keep whatever order they hold, new installs get the approved order; (b) a one-time re-sequence of the four page features inside `validateLayout()` (layout.js) so stored layouts are normalized to the approved relative order for page features while preserving everything else - no storage-format change, no `src/data.js` edit; (c) a layout version bump with migration in the data layer (touches protected `src/data.js`; not recommended). The file-by-file plan in section E assumes (b) if the owner wants existing installs to actually receive the approved order, and (a) otherwise.

### D.5 Override semantics wording (DECISION OD-3)

As set out in C.2: does "the override does not independently alter semantic theme tokens" describe the current mechanism (no separate token path; palette follows the effective period through the one resolver - **preserve**), or mandate that the palette remain on the sun-rule period while artwork is overridden (**change**)? The plan preserves current behavior pending the answer.

### D.6 Mockup details that are new functionality, not composition (DECISION OD-6)

Two mockup elements depict behavior the app does not have: a **"20 per page" selector** (the app renders a fixed "20 per page" label; page size is a constant) and the weather day-ahead chips (D.1). Both are listed so the owner can explicitly adopt or mark them illustrative; the plan treats them as illustrative unless adopted. Conversely, the mockup's data values are illustrative throughout (it shows the pre-correction pool count 4,194; the verified pool is 4,208) and impose no requirement.

### D.7 Items checked and found NOT in conflict

- Device appearance fallback with saved preference winning - current code complies (C.4).
- Fixed-height Map viewports (400px desktop / 300px mobile) and the v8/v14 JPEG assets - current code complies; nothing in the mockup or this proposal changes them.
- `#hero-panel` Unobserved-only behavior - current code complies; the mockup's Home dashboard is consistent with it (the OD-4 question concerns the count/map cards, which are not in `#hero-panel`).
- Utility bar in ordinary document flow at the page bottom - the mockup shows the same placement; its bar reads as a full-width dark band while the current bar is a content-width themed card (owner-approved restyle, 2026-11-30). A cosmetic difference only; flagged here so it is a choice, not an oversight, if the owner wants the bar restyled toward the mockup.
- Sunrise/Moonrise control availability rule (shown only when a season has two real banner choices) - preserved in all proposals.


---

## E. File-by-file implementation proposal

Required vs optional is marked per file. "Untouched" lists are commitments, not aspirations: anything not listed as changed stays byte-identical unless the owner approves otherwise at decision time.

### E.1 `src/features.js` - REQUIRED (reorder only)

- **Current responsibility:** the feature registry; its built-in order is the default homepage order from which the layout derives.
- **Exact change:** reorder `builtinFeatures()` to lead with `unobserved-species`, `find-a-species`, `information`, `area-map` (the owner-approved order: Home, Find a species, Information, Map), followed by `recently-observed`, `saved-targets` in their established relative order. Update the block comment to record the new authorization and date. No other edit.
- **Why:** the registry order is the default layout order; this is the same mechanism that produced the current bar order without touching the shell.
- **Must remain untouched:** every feature id, name, description, dependency list, settings, surface, and entryPoint (labels and views) - including the existing `Home` label.
- **Regression risks:** tests that pin the morning's order (`tests/header-navigation.test.mjs`) must be updated to the new order (a deliberate, recorded change); any code assuming registry position (none found - all lookups are by id) would surface in the suite.
- **Tests:** updated header-navigation unit tests (order, labels, Home default/active, per-feature view activation at registry/shell level); full unit suite.

### E.2 `src/shell.js` - REQUIRED (narrow addition; owner approval of section B scope is the gate)

- **Current responsibility:** generic shell - plan resolution, entry presentation/ordering, open resolution with dependency and missing-view safeguards, tab-view visibility computation.
- **Exact change:** add `activationVisibility(entries, featureId)` (pure; section B.1) and `applyActivation(root, entries, featureId)` (applicator). `tabViewVisibility` retained with its exact current tab-surface results (implemented as a wrapper or left as-is alongside).
- **Why:** completes the shell's visibility contract so page-style views are mutually exclusive through the same generic mechanism that already governs tab views; implements the agreed "shell owns active-page state" decision.
- **Must remain untouched:** `shellEntries`, `resolveOpen`, `existingViewIds`, `missingDeclaredViews`, `applyShellEntries` - signatures, semantics, refusal reasons, safeguard behavior.
- **Regression risks:** low; the additions are new exports consumed by app.js. The shared-view case (Targets owning `list-view`) is the one subtle computation and gets dedicated tests.
- **Tests:** new unit tests (stand-in DOM, the module's established pattern): activation for each of the six features; shared-view difference; page→tab and tab→page visibility sets; `active` synchronization across both surfaces; unknown/non-presented feature activates nothing.

### E.3 `src/app.js` - REQUIRED (activation routing; no data or feature logic changes)

- **Current responsibility:** application behavior and page-specific coordination; currently also (wrongly) owns page visibility via `showPage`/`currentView`.
- **Exact changes:**
  1. Collapse `openFeature`/`activateTabFeature` into one activation path: `resolveOpen` → run the feature's opener hook if any (Find's `openFind` becomes a post-resolution hook that computes/renders, with the view switch performed by the shared path) → `applyActivation` → run activator hooks for tab features as today.
  2. Retire `showPage()` and delete `currentView`; every former caller (generic pill path, `openFind`, Back buttons) routes through the activation path. `toggleStar`'s `currentView==='#find-view'` read is replaced by the equivalent `activeFeatureId`-based check (Find's feature id) - same behavior, single state source.
  3. Back buttons activate the **currently active tab feature** through the activation path (restoring its views, panel state, and entry classes coherently) instead of forcing `#list-view`.
  4. `updatePanel()` derives from `activeFeatureId` alone (panel shown iff the active feature is `unobserved-species` and its view is the shown one - which the activation guarantees).
  5. `applyHomepagePlan()`'s unusable-active fallback calls the same activation path.
- **Why:** RC1, RC2, RC3, RC5 all live at this layer's seams; the shell addition (E.2) only takes effect if every presentation change flows through it.
- **Must remain untouched:** all renderers' content and markup generation, Find computation/caching/gating logic, weather loading and sun-times handover, season rendering, map viewers, easter egg, sync wiring, blank-state rendering, display controls (theme toggle/zoom) behavior.
- **Regression risks:** medium - this is the behavioral core of the repair. Find's async opener must not leave a half-activated state if its gate refuses (the current code checks the gate inside `openFind` after `showPage`; the unified path must run gate checks before activation or roll back cleanly - the proposal runs `findGate()` as part of the opener **before** activation is applied, preserving today's refusal atomicity). The five transition sequences (section F) exist precisely to retire this risk.
- **Tests:** browser transition sequences; Find open/close with gate refused and gate passed; Back from each page with each tab active; full browser suite.

### E.4 `index.html` - REQUIRED (nav markup order) + DECISION-GATED (masthead/dashboard restructure)

- **Current responsibility:** page structure - header (four-card row + header nav), tab row, the seven view sections, footer, utility bar.
- **Required change:** reorder the `.header-nav` buttons to Home, Find a species, Information, Map so first paint (before `applyShellEntries` re-sequences) already matches the approved order. Element ids, classes, and `data-feature-entry` attributes unchanged.
- **Decision-gated changes:** if OD-5 is approved - restructure the header into the compact masthead (banner strip container with integrated title/geographic-identity element, nav immediately beneath). If OD-4 is approved - move the count column and geo-map card out of the shared header into a Home dashboard region associated with the Home view (they would show/hide with the Home activation like other page content; the geo-map card's rendering code and `#geo-map-card` id are unchanged). Both are markup moves only; no view section id or `data-feature-view` tag changes (the shell's missing-view safeguard keys on them).
- **Must remain untouched:** all view section ids and `data-feature-view` attributes; utility bar contents and order; `#hero-panel` internal structure (season/weather cards); blank-view markup; the pre-paint theme script.
- **Regression risks:** moving the count/map cards (if OD-4) changes `applyShellEntries`' container landscape not at all (they are not entry points) but changes `updatePanel`'s remit (panel + dashboard region visibility) - covered by the dashboard browser checks, which must be updated to the decided composition.
- **Tests:** updated dashboard composition browser checks; screenshot set (section F).

### E.5 `styles.css` - REQUIRED (composition + retirement of dead rules)

- **Current responsibility:** all presentation, including the layered historical sections (several retired rule sets remain inert by project precedent).
- **Exact changes (base):** (1) remove the inert `.hero-top.panel-hidden` rule (dead since the flex composition; the class itself is no longer toggled once `updatePanel` is simplified - or keep the class and drop only the rule; either way the dead pairing is cleaned up); (2) navigation active/hover/focus treatment per the mockup (the bar already uses the tab-track tokens; ensure the page entries' active state - newly meaningful after E.2/E.3 - is visually unmistakable in both appearances and banner states); (3) any spacing/typography standardization the mockup comparison in the implementation phase identifies, recorded item-by-item in that phase's report.
- **Decision-gated changes:** compact masthead rules replacing the tall-banner hero treatment (OD-5): strip height, title treatment, fade at strip scale, retirement of the `min-height:min(66.67vw,860px)` hero rule and the per-element bubble rules it supported. Home dashboard region composition (OD-4): the four-card row as a Home-region grid with the mockup's proportions (equal-height cards, map card compact), replacing the shared-header flex row; the ≤1080px wrap and ≤760px stack behaviors re-expressed for the region.
- **Must remain untouched:** county colours and the geo-map card's cartographic identity; Map view viewport heights and JPEG presentation; species-row dimensions (the mockup's density matches the current rows); the token variable names (the theme system writes them at runtime).
- **Regression risks:** the stylesheet's layered history means selector collisions are the main risk; mitigated by the full screenshot set and the harness's computed-style checks.
- **Tests:** browser suite incl. dashboard composition, banner states, dark/light, mobile stacking.

### E.6 `src/theme-manifest.js` - REQUIRED for the theme extension (modifiers) + process documentation

- **Current responsibility:** pure data + resolver for collections, slots, curated token bundles, neutral fallback.
- **Exact changes:** (1) header documentation of the sampling/curation procedure (C.3.1); (2) optional `dayModifiers` overlays (`morning`/`midday`/`evening`) on populated day slots, curated per slot, environmental tokens only; (3) `resolveUiTokens` accepts an optional daypart and applies the overlay when present. No change to any existing token value, slot, asset, animal, collection mapping, or the fallback.
- **Why:** implements the agreed curated direction and the Midday/Sunset refinement without touching the resolver's architecture.
- **Must remain untouched:** all existing token values (they are the approved palettes), `THEME_FALLBACK`, `FALLBACK_UI_TOKENS`, `collectionForProfile` semantics.
- **Regression risks:** low; overlays are additive and absent-by-default. Contrast surface grows per C.5's note.
- **Tests:** theme-manifest/theme-dynamic unit tests extended - modifier resolution (present/absent), daypart boundaries, contrast assertions over every overlay variant in both appearances, fallback unaffected.

### E.7 `src/seasonal-theme.js` - REQUIRED for the theme extension (daypart computation only)

- **Current responsibility:** presentation controller - sun rule, override lifecycle, token application, banner img/control management.
- **Exact change:** inside `apply()`, compute the daypart from the already-held sun times and `now()` (pure helper, e.g. `daypartFor(nowMs, sunriseMs, sunsetMs)` exported for tests) and pass it into the token resolution. No new timers, requests, storage keys, or observers.
- **Must remain untouched:** override read/write/clear semantics and storage shape; sun-rule and fallback behavior; the `data-theme` MutationObserver; control visibility (D5 two-choice rule); `setSunTimes` contract with app.js.
- **Regression risks:** low; the change is additive inside one function, and the module's pure helpers are already unit-tested in isolation.
- **Tests:** seasonal-theme unit tests - daypart boundaries (sunrise, quarter, midday, three-quarter, sunset, unknown sun times → no modifier), override + modifier interaction per the approved OD-3 semantics.

### E.8 `src/layout.js` - OPTIONAL, decision-gated (OD-2 only)

- **Only if OD-2(b) is chosen:** in `validateLayout()`, after the stored sequence is established, re-sequence the four page features to the approved relative order (stable for all other entries). No format or version change. If OD-2(a) is chosen, this file is **not modified**.
- **Tests (if changed):** layout unit tests with stored layouts in the morning's order and in scrambled orders; saved-layout browser scenario.

### E.9 Files with NO proposed change

`src/data.js` (protected; retrieval, sync, pagination, checkpointing, taxonomy, layout storage - untouched in every variant of this proposal, including OD-2(b), which is deliberately placed in layout.js), `src/find-a-species.js` (protected; ranking/Day-Night/evidence), `src/profiles.js`, `src/geo-map.js`, `src/weather-pills.js` (unless OD-1(b) is chosen, in which case its retirement is a separate, explicitly scoped change), `data/*`, `backgrounds/*`, `images/*`.

### E.10 Test files

- `tests/header-navigation.test.mjs` - REQUIRED update: new order pins; activation-visibility expectations.
- New `tests/navigation-activation.test.mjs` - REQUIRED: shell activation unit coverage (E.2).
- `tests/stage2-shell.test.mjs`, `tests/stage2-shell-views.test.mjs` - expected to pass unmodified (`tabViewVisibility` contract preserved); any change here is a red flag to report, not a routine edit.
- `tests/theme-manifest.test.mjs`, `tests/theme-dynamic.test.mjs`, `tests/seasonal-theme.test.mjs` - REQUIRED extensions for modifiers (E.6/E.7); existing assertions unmodified.
- `tests/dashboard-refinements.test.mjs` - updated only where a decided composition change (OD-4/OD-5) alters what it pins.
- Browser harness (`~/workspace/pw-tools/run-browser-tests-dashboard.mjs`, outside the package) - REQUIRED additions: the transition-sequence block (section F), masthead/header geometry stability checks, Back-path checks, saved-layout scenario; dashboard composition checks updated per OD-4/OD-5 outcomes. Screenshots regenerated into `browser-validation/` by the implementation phase, including before/after sets for Home, Find, Information, Map in both appearances.

---

## F. Verification plan

Reporting rules, binding on the implementation phase: exact passed / failed / skipped / unrun counts are reported for every suite; a skipped or unrun test is never described as passed; the one known conditional skip (the geometry provenance MD5 test when `TCUS_GEOMETRY_MASTER` is unset and no sibling master exists) is reported by name whenever it occurs; headless-Chromium results are never represented as a manual visible-browser or real-device test.

**Navigation (browser, against the candidate, seeded fixture as in this diagnosis):**
- The five mandated sequences, each step asserting exactly one page/tab view-set visible, correct active entry on both surfaces, hero panel present iff Home is the active feature, and header geometry (masthead height, nav position, card widths where applicable) stable: (1) Home → Find → Home; (2) Home → Information → Home; (3) Home → Map → Home; (4) Find → Map → Information → Home; (5) Information → Find → Map → Home. **All five repeated after a browser refresh.**
- Every page entered and exited repeatedly (3 cycles) with no two page-style views ever simultaneously visible; tab views switch independently within Home (Recently observed ↔ Targets ↔ Home) including the Targets shared-`list-view` case.
- Back button from each page, with each tab last-active: displayed view, active tab, and panel state mutually consistent.
- No stale state: after each transition, no leftover `hidden`-class disagreement, no entry with `active` other than the current feature's, document height returns to the Home baseline on returning Home.
- No duplicate listeners / accumulated content: species row counts and `#find-content` child counts stable across repeated Find opens; entry click handlers fire once per click (behavioral check via view state).
- Saved-layout scenario: a stored layout (including one in the morning's order, per OD-2's outcome) loads with correct presentation and working transitions.
- Missing-view and dependency safeguards: the harness `missing` variant (a declared view absent) still hides/refuses correctly; cold start with no pool still gates pool-dependent entries.
- Desktop 1280x800 and mobile 390x844 for all of the above; intermediate width spot checks at the composition breakpoints.

**Blank slate and extensibility:**
- Blank variant: renders only the onboarding entry point; zero storage writes (key set asserted); no theme controller instantiation, no artwork request, no populated-profile theme.
- Registry declarations/dependencies unchanged (unit); a synthetic new feature still joins via registry + layout + markup alone (harness `newfeature` variant); shell functions exercised against synthetic registries with non-Twin-Cities profiles (unit).

**Themes:**
- Every populated banner state (Prevernal/Autumnal/Hibernal × Sunrise/Moonrise) resolves its own asset + palette; unpopulated seasons resolve to the neutral fallback; no palette is borrowed across seasons/collections.
- Light and Dark variants of every state pass the WCAG contrast assertions (unit), including every Midday/Sunset overlay variant in both appearances.
- Device-preference default and saved-preference precedence verified (browser, both directions).
- Override: changes artwork (and, per OD-3's decided semantics, the palette) only; persists across reload within the sun period; clears at the next actual sunrise/sunset boundary (clock-stubbed browser checks, as in the existing suite); does not alter zoom, layout, profile, or data (storage key set asserted unchanged).
- Daypart modifiers: boundary behavior unit-tested (C.5/E.7); browser spot checks at stubbed morning/midday/evening instants show the overlay applied and legible; unknown sun times → unmodified day palette.
- Viewing the Map page does not change the theme (active-profile input only); navigation between all four pages in each appearance leaves no stale token values (computed-style spot checks on shared components).
- No additional network requests: the harness's blocked-request log shows no new external calls attributable to theming; no image-sampling code exists in the tree (grep-verifiable).

**Protected behavior:**
- Full existing unit suite (196 tests at baseline) and full browser suite (87 checks at baseline) run and reported with exact counts; the only permitted assertion changes are the order pins (E.1), composition checks tied to OD-4/OD-5 outcomes, and additions - each change itemized with its reason in the implementation report, as in prior rounds.
- Find a Species rankings/results byte-identical on the seeded fixture before/after (the harness's find checks); weather request URL fields unchanged unless OD-1(b) is chosen (in which case the change is itself the tested deliverable).
- Map view assets, viewport heights, and interactions unchanged; data-layer checksums (`src/data.js`, `src/find-a-species.js`, `src/profiles.js`) identical to this document's baseline values at delivery.

**Visual acceptance:** before/after screenshots of Home, Find a Species, Information, and Map at desktop and mobile, in light and dark appearances, compared against the mockup for composition, masthead proportion, nav placement/prominence, card proportions/grouping, typography, spacing, density, legibility, and cohesion - with differences itemized rather than smoothed over, and final aesthetic approval reserved to the owner.

---

## G. Scope and risk summary

**Smallest sufficient implementation scope.** (1) `src/shell.js`: two additive functions (activation visibility + applicator). (2) `src/app.js`: one unified activation path; `showPage`/`currentView` retired; Back and fallback rerouted. (3) `src/features.js`: registry reorder. (4) `index.html`: nav markup reorder. (5) `styles.css`: dead-rule cleanup + nav state treatment. (6) Theme: manifest `dayModifiers` + resolver daypart input; seasonal-theme daypart computation; procedure documentation. (7) Tests: one new unit file, order-pin updates, theme extensions, harness transition block. Decision-gated additions only as approved: masthead restructure (OD-5) and dashboard-region move (OD-4) in `index.html`/`styles.css`; layout normalization (OD-2b) in `src/layout.js`.

**Changes to avoid.** Any edit to `src/data.js`, `src/find-a-species.js`, or `src/profiles.js`; registry-contract or dependency-semantics changes; new storage keys or preference-semantics changes; runtime image sampling in any form; CSS-only "fixes" that hide views without repairing state (`.hidden` already removes views from flow - the defect is state, not styling); collapsing tab state into page state (Targets' two-view presentation is a feature, not a bug); implementing any Stage 2B/2C/3 functionality, including profile switching, Travel Sites, or nationwide geometry.

**Remaining owner decisions** (section D): OD-1 weather card (ratify pills + request fields vs restore strip; mockup day-ahead chips in or out); OD-2 saved-layout handling for the reorder; OD-3 override/palette semantics wording; OD-4 count/map cards Home-only vs shared header; OD-5 compact masthead adoption and its details; OD-6 mockup embellishments (page-size selector) in or out. Plus approval of the section B shell scope itself, which is the gate for E.2/E.3.

**Risks that cannot be fully retired until implementation testing.** (i) Find's asynchronous opener interacting with unified activation under slow weather responses - refusal atomicity is designed in, but only the browser sequences prove it. (ii) The stylesheet's layered history: masthead/dashboard restructuring (if OD-4/OD-5 approved) may surface selector interactions the current screenshot set does not cover; intermediate-width behavior (901-1080px) is checked by rules more than by screenshots today. (iii) Saved layouts in the wild may hold orders beyond the two probed here; OD-2(b) normalization is written against the general mechanism, but only the stored layouts we can construct are testable. (iv) Modifier-overlay contrast on the fallback-adjacent slots can only be fully validated once the overlays are curated. (v) All browser evidence is headless Chromium with stubbed network and clock; real-device Safari/Chrome behavior (notably `display:contents` removal if the dashboard region is restructured, and safe-area insets) remains unverifiable in this environment and is stated as such, as in prior rounds.

**Phase 1 completion statement.** This document is the complete Phase 1 deliverable: diagnosis with reproduced evidence, a narrowly scoped shell proposal under the owner's agreed architecture, a curated-theme extension proposal, the conflicts requiring owner input, a file-by-file plan, and a verification plan. No files have been edited. Implementation begins only on the owner's explicit approval of the stated scope and the OD decisions.
