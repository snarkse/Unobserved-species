# Stage 2A - Aesthetic Integration: Completion Report

**Status: implementation complete, verified locally. Final aesthetic
approval is NOT claimed** - Elijah's personal visual review remains
pending, after the Stage 2A and Stage 2B versions have been uploaded
for review (per Q3 and the authorization §6). Automated tests are
evidence of functional correctness, not a substitute for that review.

Work was performed in the separate working copy
`~/workspace/unobserved-species-integrated/`, extracted from the
immutable baseline `unobserved-species-candidate.zip`
(MD5 `60906b29f27d0a5166b1e96bf9b8e0cb`, never modified). No GitHub
changes, no deployment, no live-site changes, no Stage 2B work.

## Milestones

| Milestone | Status | Notes |
|---|---|---|
| M1 Asset transfer + integrity gate | ✅ Complete | Four banners copied from the export's `backgrounds/` copies; MD5 verified before AND after copying; byte-for-byte, no modification of any kind. |
| M2 Theme manifest | ✅ Complete | `src/theme-manifest.js`: collection registry as data (profile-id mapping, per-season day/night asset paths, spotlight animal names, sampled palette tokens, neutral fallback) + one pure resolver. 8 new unit tests. Not wired into the app at this milestone. |
| M3 Token layer | ✅ Complete | Banner-derived token group added to `styles.css` (fade, fade-band, bubble, header-accent + text, band; light + dark) plus the `--active-*` pointer selectors per banner state. Audit: zero collisions with baseline tokens; no baseline token renamed, removed, or redefined; the Space's base palette was NOT imported. |
| M4 Banner + header integration | ✅ Complete | Full-bleed banner layer outside `.app-shell` (grid-stacked page root), fade band below the artwork (day `min(42vw,560px)`, night `min(18vw,260px)`), translucent header bubbles, hero panel pinned to its existing untinted treatment, Sync button tint untouched, `--header-accent` on the pool numeral / active tab / observer name, search-card top band. `src/seasonal-theme.js` owns season/profile resolution and the sun rule; `src/app.js` wiring is minimal (see diff below). |
| M5 Sunrise/Moonrise control | ✅ Complete | Fixed segmented control (Sunrise / Moonrise + divided non-interactive "Background" label), manifest-sourced animal aria-labels, `tcus-bg-override` lifecycle per Q6: written only on an explicit choice, recorded with the sun-rule period at choice time, persists across reloads within the sun period, clears at the next sunrise/sunset boundary. Works on every view; z-index below the toast; safe-area padded. |
| M6 Season/weather presentation | ✅ Complete | Restyle in place only: panel blur over artwork, current season segment emphasis, weather-strip chip borders. Per Q2 the strip keeps hour + temperature, the Open-Meteo request is unchanged (no weather-code / precipitation-probability additions), and Find a Species' weather logic is untouched. Per Q3 the candidate's `ECO_SEASONS` colours are retained. |
| M7 Dark-default change | ⏭️ Skipped | Per Q1: not implemented. Device-preference fallback and saved-preference precedence verified unchanged by browser tests. |
| M8 Final verification | ✅ Complete | Full unit + browser suites, fresh screenshots, baseline file comparison (below). Per Q4 the Map is entirely unchanged (framing, JPEG assets, interactions). |

## Files added and modified (vs the baseline candidate ZIP)

**Added**
- `backgrounds/twin-cities/autumnal/day.webp`, `backgrounds/twin-cities/autumnal/night.webp`, `backgrounds/twin-cities/hibernal/day.webp`, `backgrounds/twin-cities/hibernal/night.webp`
- `src/theme-manifest.js`, `src/seasonal-theme.js`
- `tests/theme-manifest.test.mjs` (8 tests), `tests/seasonal-theme.test.mjs` (7 tests)
- `browser-validation/20-autumnal-day-desktop.png` … `27-autumnal-day-dark-desktop.png` (8 new screenshots)
- This report.

**Modified**
- `index.html` - banner layer + page-stack wrapper, the Sunrise/Moonrise control markup, `observer-name` class on the two existing name renderings. The pre-paint script is unchanged (Q1).
- `styles.css` - M3 token layer + M4/M5/M6 presentation rules, all appended; no baseline rule changed.
- `src/app.js` - presentation wiring only: one import, one module variable, three `seasonalTheme?.setSunTimes(...)` hand-offs inside `loadWeather()` (success / failure / no-context), and the theme instantiation in `init()` after `renderSeason()`. Nothing else.
- `browser-validation/results.json` and screenshots 01-13 - regenerated against the integrated tree (the baseline scenarios re-run; blank-installation captures 12/13 are byte-identical to baseline, as designed).

**Unchanged** - everything else, including all Stage 1 / Stage 2A
documentation and reports carried over from the baseline.

## Asset integrity (M1 gate)

| Destination | Bytes | MD5 (source, before copy) | MD5 (destination, after copy) |
|---|---|---|---|
| `backgrounds/twin-cities/autumnal/day.webp` | 781,900 | `b4c6f0dd06aa5e2092845a8b5a539000` | `b4c6f0dd06aa5e2092845a8b5a539000` ✅ |
| `backgrounds/twin-cities/autumnal/night.webp` | 502,474 | `27ae45348f0d6d0bb5b4377f80f4bad4` | `27ae45348f0d6d0bb5b4377f80f4bad4` ✅ |
| `backgrounds/twin-cities/hibernal/day.webp` | 467,026 | `88e829f6c2cfef2430459547afdc1c53` | `88e829f6c2cfef2430459547afdc1c53` ✅ |
| `backgrounds/twin-cities/hibernal/night.webp` | 1,039,722 | `bd7b8879244bb195ef3b3439f2c2102f` | `bd7b8879244bb195ef3b3439f2c2102f` ✅ |

All four are 1920 × 1280, preserved unchanged - no cropping, resizing,
recoloring, or re-encoding.

## Unit tests - 125 of 125 pass

The baseline 110 pass unchanged (no test weakened or removed); 15 new
tests are additive. Per file: api 9/9, migration 6/6, pool 9/9,
profiles 22/22, refresh 3/3 (**Stage 1: 49 of 49**),
find-a-species 17/17, stage2-architecture 12/12,
stage2-corrections 11/11, stage2-shell 11/11, stage2-shell-views 10/10,
theme-manifest 8/8 (new), seasonal-theme 7/7 (new). All sources pass
`node --check`.

New coverage: populated/unpopulated/unregistered manifest resolution;
profile→collection mapping; token tables (light/dark variants, exact
sampled values, styles.css transcription agreement, pointer selectors);
sun rule (sunrise→sunset day, unknown-times day fallback); override
record validation, within-period precedence, boundary staleness.

## Browser acceptance - 47 of 47 pass

Harness: the retained pinned setup (Chrome for Testing 158.0.8127.88,
Puppeteer 25.19.0) via a new script,
`~/workspace/pw-tools/run-browser-tests-integrated.mjs`
(run: `cd ~/workspace/pw-tools && node run-browser-tests-integrated.mjs`),
serving the integrated tree locally, blocking all non-local requests
(blocked: fonts.googleapis.com, moumn.org, api.open-meteo.com,
api.inaturalist.org - the last two only on pages where weather was not
being stubbed), fresh temporary profile removed afterward. Viewports
1280 × 800 and 390 × 844.

- **Baseline suite re-run in full: 24 of 24** - cold start, cached
  start, entry-point order, every tab and pill, no empty views,
  layout reorder, disable/fallback (including no `active`-class
  residue), missing-view safeguard, new-feature registration, blank
  installation with zero storage writes, responsive checks.
- **New theme checks: 23 of 23** - Autumnal day/night and Hibernal
  day/night artwork + token selection by the sun rule; on-demand
  loading (only the selected asset is ever requested); banner behind
  the header on all four views; Map zoom/reset unchanged; Estival
  neutral fallback (no banner, no control, zero `backgrounds/`
  requests); season boundaries (Feb 28, Feb 29, Mar 1, May 1, Jun 15,
  Aug 15, Sep 15, Nov 30, Dec 1 - panel and banner always agree);
  override lifecycle (nothing written before an explicit choice;
  animal aria-labels; choice applies immediately, persists across
  reload within the sun period, clears at the next boundary);
  light/dark × day/night token combinations; device-preference
  fallback and saved-preference precedence (Q1 behavior intact);
  mobile banner/control placement; blank installation (no banner
  state, control hidden, zero theme storage writes, no artwork
  requests).

Harness notes (test-tooling only, no application change): the weather
stub must return an `Access-Control-Allow-Origin` header, as the real
Open-Meteo API does, or the browser rejects the fetch; and stubbed
scenario instants are chosen inside the stubbed sunrise/sunset window
(the app parses the payload's local ISO sun times exactly as it
already did for display). Two interim runs failed on those harness
points and passed once corrected; the final run is 47 of 47.

## M8 baseline comparison

Full recursive diff of the integrated tree against
`unobserved-species-candidate.zip`: the difference contains **only**
the planned additions and presentation changes listed above.

Protected files - **byte-identical to the baseline** (MD5):
- `src/data.js` `1badf326f64effe7e729bcaf2c444f0f`
- `src/features.js` `88193d2087f00598aba6d6a7a04f619f`
- `src/shell.js` `9f05aed4e2e89db55e8bf5c481be8cf5`
- `src/layout.js` `22f661aa790b20b85f1da6dfd5e50632`
- `src/profiles.js` `9788523017eed0428a13333381b98a8a`
- `src/find-a-species.js` `eadd8b52277b0e5e2443212cc66cc6fc`

No unexpected protected-file change occurred at any milestone; no
stop-and-report event was triggered. No existing storage key was
renamed, repurposed, or migrated; the only new key is
`tcus-bg-override`.

## Screenshots (fresh, for human review)

In `browser-validation/`: the regenerated baseline set (01-13) plus
20 Autumnal day (desktop), 21 Autumnal night (desktop), 22 Hibernal
day (desktop), 23 Hibernal night (desktop), 24 neutral-fallback
Estival (desktop), 25 Autumnal day (mobile), 26 Hibernal night
(mobile), 27 Autumnal day in dark appearance (desktop), 12/13 blank
installation (desktop/mobile). `results.json` holds the
machine-readable record.

## Deviations, limitations, unresolved issues

- **Q3 is provisional by decision**: the candidate's `ECO_SEASONS`
  colours are retained for this implementation; Elijah reviews the
  finished appearance after Stage 2A + Stage 2B upload. Nothing in
  this integration treats the colour decision as final aesthetic
  approval.
- **Human visual assessment remains pending** (authorization §6):
  artwork composition, header readability over the brightest
  (Hibernal day) artwork, fade quality, palette harmony against the
  candidate's surfaces, and control placement are for Elijah's eyes
  on the supplied screenshots. Headless evidence is real
  rendering/interaction evidence, not a manual visible-browser test.
- **Not performed**: live API verification (all external requests
  were blocked or stubbed locally by design) and real-device testing
  (touch/pinch, real Google Fonts rendering, and screen-reader
  behavior beyond basic reachability remain unverified).
- The banner sun rule consumes only the hero weather payload's sun
  times. When weather is unavailable or a profile declares no weather
  context, the day artwork is the fallback - the reference
  implementation's own rule, recorded in the plan (§9.2).
- `ecologicalSeason()` judges dates in America/Chicago regardless of
  profile; correct for the only populated profile and unchanged by
  this integration (plan §1.6).
- The known 85-species pool discrepancy in the deployed app is
  unrelated to presentation and untouched here; the data layer is
  byte-identical to the baseline.
