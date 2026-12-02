# Stage 2B.1 — Final Verification Report

**Disposition:** final acceptance candidate returned for owner review; not accepted on the owner's behalf.

## Test results

- Final corrected-copy unit suite: **255 passed, 0 failed, 1 skipped (256 total)** across 25 test files. The skipped case is the geometry-provenance MD5 check; its master county GeoJSON is unavailable. The provenance metadata and all other geometry checks ran.
- Focused `tests/stage2b1.test.mjs`: **18 passed, 0 failed, 0 skipped**.
- Full run used the Node built-in test runner via the app's Node runtime, against a temporary copy of the final source tree. To work around a Windows file URL issue, only the temporary copy's `tests/helpers.mjs` used `import(tmpUrl.href)` in place of `import(pathToFileURL(tmpUrl.pathname).href)`. The packaged review copy's helper was not changed.

### Headless browser runner availability

The corrected-copy headless browser suite could not be run. The supplied project has no runnable browser suite:

- `package.json` defines `test` and `live-acceptance`; it has no browser test script or browser automation dependency.
- The original candidate ZIP and corrected copy contain `browser-validation/results.json` and screenshots, but no browser-suite script.
- The project materials and Downloads search found no runner. Earlier reports name `C:\Users\elija\workspace\pw-tools\run-browser-tests.mjs` and `run-browser-tests-dashboard-2b.mjs`; the documented `C:\Users\elija\workspace\pw-tools` directory is absent.

No test result was inferred from screenshots or copied from prior reports. The original candidate's 133/133 claim is Muse-reported; its included results file lists 126 passing records. Neither is a fresh result for this corrected copy. The visible-browser checks below are separate evidence, not headless-suite results. Reconstructing a missing test harness would exceed the bounded verification task.

## Visible-browser checks

The corrected copy was opened locally in the ChatGPT in-app browser. Its ordinary iNaturalist sync reported a timeout during Taxon metadata and stated that progress was saved. Selecting **Sync now** resumed the saved checkpoint; the page completed with **4,208 pool species** and “Last synced Nov 30, 2026, 10:45 PM.” The natural-language weather outlook loaded. This confirms the local app's resumable sync behavior; it is not a comprehensive live-API conformance check.

At the ready state, the visible tablist contained Unobserved, Speculative, Recently Found, and Targets in the approved order. Unobserved was selected by default. Rendered accessibility inspection confirmed tab roles, `aria-selected`, roving `tabindex`, `aria-controls`, and the active panel's `aria-labelledby` relationship.

Keyboard checks passed: Right moved Unobserved to Speculative; Down moved to Recently Found; Left returned to Speculative; Up returned to Unobserved; Home selected Unobserved; End selected Targets. Each action updated the selected tab and active panel. Home and End showed `:focus-visible` with a solid focus outline. No assistive technology was used.

At a 383 × 526 CSS-pixel viewport (368-pixel content width), Speculative showed its selected state and empty placeholder. Scroll width equalled client width, with no horizontal overflow. The full-page capture is `browser-validation/110-speculative-placeholder-mobile-reviewed-full.jpg`. This was responsive browser emulation, not a physical-device test. The earlier invalid screenshot 103 was not used.

Targets search regression tests cover matching and nonmatching pool and Speculative-origin rows, clearing the query, and Target-origin persistence across reload. The production Speculative provider remains empty, so no populated Speculative Target row was available for a live rendered-row check.

## Protected-file hashes

All nine protected Stage 1/Stage 2A source files match the frozen baseline's required MD5 values:

| File | Expected MD5 | Final MD5 | Result |
|---|---|---|---|
| `src/data.js` | `1506decf99734a8d80c0064bab41ab75` | `1506decf99734a8d80c0064bab41ab75` | Match |
| `src/find-a-species.js` | `eadd8b52277b0e5e2443212cc66cc6fc` | `eadd8b52277b0e5e2443212cc66cc6fc` | Match |
| `src/profiles.js` | `9788523017eed0428a13333381b98a8a` | `9788523017eed0428a13333381b98a8a` | Match |
| `src/shell.js` | `8fa0eb6de698644a7b4c6715b0da1a0b` | `8fa0eb6de698644a7b4c6715b0da1a0b` | Match |
| `src/geo-map.js` | `5dd748150452cc0d2e0279844d6930d1` | `5dd748150452cc0d2e0279844d6930d1` | Match |
| `src/seasonal-theme.js` | `2e0f366ecaf2b5306f17d21bfbfaedb9` | `2e0f366ecaf2b5306f17d21bfbfaedb9` | Match |
| `src/theme-manifest.js` | `e8f4a83e2b6d76f12da76e7000d8cdd8` | `e8f4a83e2b6d76f12da76e7000d8cdd8` | Match |
| `src/weather-outlook.js` | `0a018f9d898fbebf690fd2ddf9dc1851` | `0a018f9d898fbebf690fd2ddf9dc1851` | Match |
| `src/weather-pills.js` | `7968d460c601c47939d59234c5980964` | `7968d460c601c47939d59234c5980964` | Match |

This comparison covers the nine protected files only, not every file in either archive. The natural-language weather display and request contract remain unchanged; the hourly temperature strip was not restored. Existing Global observer exclusion, sync/checkpoint, cache, Day/Night ranking, class cap, and detectability code remains in the protected Stage 1/Stage 2A files and their suite checks passed.

## Artifact and boundaries

- Original candidate ZIP SHA-256 remains `719c70425b7525452635a87e126c54013b1663438b7e260e8b5e9aa25954a7be`.
- Frozen Stage 2A baseline ZIP SHA-256 remains `39be1aa50c54bf73fd15fb8eca922a4657de78ad5a2b9d95d848e252a58b887d`.
- The only file added during this finalization is this report. No source or test files changed after the final unit run.
- Final candidate archive integrity was checked against every file in the corrected review copy. All entries were readable, with no missing or extra files.
- No commit, push, deployment, or live-site modification occurred. Stage 2B.2 and Stage 3 were not started.
- Physical-device and assistive-technology testing remain unverified. Stage 2B.1 remains pending owner review and explicit acceptance.
