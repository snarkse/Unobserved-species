# Browser Validation - Stage 2A Phase 1 Candidate

Date: 2026-11-29 (America/New_York). Subject: the Phase-1-corrected
Stage 2A application in this working copy (`unobserved-species-candidate`,
baseline `unobserved-species-stage2a-final.zip` plus the missing-view
shell safeguard).

## Outcome: browser acceptance testing RUN - 24 of 25 checks pass

The scenarios below were executed in a real (headless) Chrome browser
against the locally served candidate on 2026-11-29. One minor defect
was found (see Defects). Machine-readable results:
[`browser-validation/results.json`](browser-validation/results.json).

**Scope distinction, stated explicitly:** headless browser validation
is genuine evidence of actual rendering and interaction - the real
browser engine laid out the pages, ran the application JavaScript, and
responded to scripted clicks. It is **not** equivalent to a complete
manual test in a visible browser. Remaining unverified behavior is
listed at the end of this document.

## Setup record (approved, isolated, pinned)

- **Browser:** Chrome for Testing **158.0.8127.88** (the exact build
  Puppeteer 25.19.0 pins), `Google Chrome for Testing 158.0.8127.88`.
  - Source (official Google distribution only):
    `https://storage.googleapis.com/chrome-for-testing-public/158.0.8127.88/linux64/chrome-linux64.zip`,
    located through the official version metadata at
    `https://googlechromelabs.github.io/chrome-for-testing/158.0.8127.88.json`.
  - **Checksum verification (before extraction or execution):** Google
    publishes no separate SHA-256 file for this artifact; the download
    response carried Google's own `x-goog-hash: md5=wzZUs7pb+43cGs5o1Ua8pA==`
    and `ETag: "c33654b3ba5bfb8ddc1ace68d546bca4"`. The downloaded
    archive's MD5 is `c33654b3ba5bfb8ddc1ace68d546bca4` - **match
    confirmed before extraction**. Locally computed SHA-256 of the
    archive: `59e3b43f8b3aaa292238fbdcfb36a93127debd53e212510dcdc2cc8812b4b57e`
    (208,082,347 bytes).
  - Installed user-locally only:
    `~/workspace/pw-tools/browsers/chrome-158.0.8127.88/chrome-linux64/chrome`.
    No system-wide install; the system's existing browser untouched.
- **Driver:** Puppeteer **25.19.0**, exact pin (no version range) in
  `~/workspace/pw-tools/package.json`, official npm package. Node
  v24.22.1.
- **Isolation:** fresh temporary browser profile per run
  (`/tmp/tcus-bv-profile-*`), **removed on completion** (verified:
  directory gone after the run). No personal profile, cookies,
  passwords, tokens, or credentials were accessed or imported. The
  pinned browser, Puppeteer, test script, and harness copies are
  retained in `~/workspace/pw-tools` for reuse without re-downloading.
- **Run command:** `cd ~/workspace/pw-tools && npm run test:browser`
  (script: `run-browser-tests.mjs`; see `~/workspace/pw-tools/README.md`).

## Network restrictions - what was blocked

The candidate was served locally (one port per root: app 8077,
missing-view harness 8078, new-feature harness 8079, blank harness
8080; separate origins so browser storage could not leak between
scenarios). Puppeteer request interception **aborted every non-local
request**. Blocked during the final run:

| Host | Requests blocked | Purpose in the app |
|---|---|---|
| fonts.googleapis.com | 15 | font stylesheet |
| moumn.org | 14 | live MOU checklist fetch (bundled fallback used) |
| api.open-meteo.com | 13 | weather (Find and hero panel show the unavailable state) |
| api.inaturalist.org | 4 | sync attempts on cold start |

Consequences, by design: the cold-start sync could not complete (the
app reported the failure and gated pool-dependent features); the
cached-start scenarios used a **seeded cache** (a small three-species
dataset written to the app's own IndexedDB cache record
`tcus-data-v1` in exactly the shape a real sync writes), after which
the app's sync short-circuits on the fresh cache and needs no network;
Find a Species computed rankings from the seeded pool with weather
unavailable, which it discloses in its UI. The only external network
activity in this whole setup was the one-time browser download and
the earlier npm package installation. No deployment, no GitHub
changes.

## Results by scenario group

Viewports: desktop **1280x800**, mobile **390x844** (emulated mobile,
touch enabled). Screenshots in `browser-validation/`.

### Default Twin Cities installation - PASS (9 of 9)

- Cold start renders the homepage hero; the sync status reports the
  (blocked) refresh attempt. `01-cold-start-desktop.png`
- Cold start with no pool: pool-dependent features are gated - the
  Find pill and Unobserved tab are hidden while the `species-pool`
  dependency is unmet (no cache, API blocked).
- Cached start renders the seeded pool: pool count 3, three species
  rows. `02-cached-home-desktop.png`
- Entry-point order verified in the rendered DOM: tabs
  Unobserved / Recently observed / Targets; pills Find a species /
  Information / Map.
- Recently observed tab opens its view (seeded recent find shown) and
  hides the list view.
- Targets tab shows the shared list view **and** the targets view
  together (the established shared-view behavior). `03-targets-desktop.png`
- Unobserved tab returns to the list view only.
- Information pill opens the info view `04-information-desktop.png`;
  Map pill opens the map view `05-map-desktop.png`.

### Feature shell - PASS, with one minor defect (7 of 8)

- No visible entry point opens to an empty view: every presented tab
  and pill was clicked and landed on a non-empty view.
- Saved-layout reorder changes the actual tab order in the DOM
  (Targets / Recently observed / Unobserved after reversal).
  `08-reordered-tabs-desktop.png`
- Active-tab fallback: with the default Unobserved tab disabled in
  the saved layout, its entry point is hidden, the visible active tab
  becomes Recently observed, and the recent view is shown.
- Disabling a feature (Map) removes its entry point.
- Missing declared view (harness copy with the `map-view` section
  removed from the page): the Map pill is hidden by the
  `missing-view-implementation` safeguard, while the Information pill
  remains available. `10-missing-view-desktop.png`
- Valid new feature (harness copy registering a `field-journal`
  feature at the composition root only, with its own button and view
  markup; the shell untouched): after enabling it in the saved
  layout, its tab appears and opens its own view through the generic
  mechanism. `11-new-feature-desktop.png`
- **Minor defect:** see Defects below.

### Find a Species - PASS (2 of 2)

- Opens through its own registered opener and renders the Day/Night
  mode controls with computed rankings from the seeded pool.
  `06-find-day-desktop.png`
- Nighttime selection switches the mode and its explanatory note.
  `07-find-night-desktop.png`
- Ranking, eligibility, cache, and weather logic are unchanged by the
  shell correction: `src/find-a-species.js` is byte-identical to the
  Stage 2A final package, and its 17 unit tests pass unchanged (unit
  evidence; the browser run exercised opening, rendering, and mode
  switching only).

### Blank installation - PASS (3 of 3)

Harness copy whose `data/config.json` defines no observer and no area,
served on its own origin:

- The blank homepage appears: onboarding entry point visible, page
  title "Unobserved Species Search - setup". `12-blank-desktop.png`,
  `13-blank-mobile.png`
- No Twin Cities chrome: hero and tab bar hidden (`display:none`), no
  observer identity text presented.
- **No storage writes:** on the fresh origin the blank state created
  no IndexedDB records and no localStorage keys (verified after load).

### Responsive - PASS (2 of 2)

- Desktop 1280x800: no horizontal overflow (scrollWidth 1280).
- Mobile 390x844: no horizontal overflow (scrollWidth 390); all three
  tabs rendered within the viewport (x-ranges 17-142, 146-257,
  261-373). `09-home-mobile.png`

## Defects found

1. **Minor, cosmetic:** when the active tab's feature is disabled and
   the shell falls back to another tab, the hidden (display:none)
   button of the disabled feature keeps its `active` CSS class. The
   visible active tab, the shown view, and all behavior are correct;
   only the class residue on an invisible element is wrong. Recorded
   as a failing check in `results.json` ("DEFECT (minor): hidden
   entry point retains the active class") so it is not silently
   passed. No fix was made in this task (validation scope only).

No other defects were found. No scenario was left unrun.

## Screenshot inventory

`browser-validation/`: `01-cold-start-desktop.png`,
`02-cached-home-desktop.png`, `03-targets-desktop.png`,
`04-information-desktop.png`, `05-map-desktop.png`,
`06-find-day-desktop.png`, `07-find-night-desktop.png`,
`08-reordered-tabs-desktop.png`, `09-home-mobile.png`,
`10-missing-view-desktop.png`, `11-new-feature-desktop.png`,
`12-blank-desktop.png`, `13-blank-mobile.png`, plus `results.json`.

## What remains unverified (headless is not a manual visible-browser test)

- Visual appearance as a human would judge it in a visible browser:
  screenshot capture proves layout and content, not aesthetic quality,
  font rendering with the real Google Fonts stylesheet (blocked
  here), or animation smoothness.
- A live sync against the real iNaturalist API end to end (blocked
  by design in this run; sync behavior is covered by the Stage 1/2A
  unit and integration tests, and the app's failure path was observed
  live in the cold-start scenario).
- Real-device behavior: touch gestures (map pinch-zoom), Safari and
  other browser engines, and the map easter-egg scroll interaction.
- Accessibility tooling (screen readers, keyboard-only navigation)
  beyond basic tab reachability at both viewports.
- The minor `active`-class defect above is unfixed, by scope.

## Preserved artifacts

Spot-checked after the run: Stage 1 ZIP md5
`43f2d7a2844ab332f57a2ac1763f94a1` and Stage 2A final ZIP md5
`a25b93c93937894628e59748dbfb0afc` - both unchanged. The candidate
working copy's application code was not modified by this validation;
the only candidate files written are this document and the
`browser-validation/` evidence folder.

## Addendum - active-class correction and re-run (2026-11-30)

The minor defect recorded above has been corrected, generically, in
`src/shell.js`: `applyShellEntries` - the shell function that decides
which entry points are presented - now removes the `active` class
from every entry-point element it hides (for any reason: disabled,
dependency-gated, view-less, missing-view-blocked, or unregistered),
so the active state stays synchronized with the visible, active
feature. Presented elements are untouched. A regression test
(`tests/stage2-shell.test.mjs`, "shell 9" and "shell 9b") reproduces
the defect against the real shell mechanism: it failed before the
fix and passes after. Full detail:
`STAGE-2A-ACTIVE-CLASS-CORRECTION-REPORT.md`.

The complete browser acceptance suite was re-run on 2026-11-30 with
the same pinned setup (`cd ~/workspace/pw-tools && npm run
test:browser`; Chrome for Testing 158.0.8127.88, Puppeteer 25.19.0,
no new downloads). **Result: 24 of 24 checks pass.** The fallback
scenario now finds no hidden element retaining `active` (the harness
records the DEFECT check only when such residue is observed; none
was), the visible active tab is Recently observed, and its view is
shown. All other scenario groups pass as before. `results.json` and
all 13 screenshots in `browser-validation/` were refreshed by this
re-run; the temporary browser profile was removed on completion.

Unit suite after the correction: **110 of 110 pass** (was 108; the
two new tests are the regression tests above), Stage 1 still 49 of
49 unchanged, and `src/find-a-species.js` verified byte-identical to
the Stage 2A final package. The "remains unverified" list above is
unchanged except that the `active`-class defect is now fixed.
