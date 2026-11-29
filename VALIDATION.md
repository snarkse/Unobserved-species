# Build validation report

## Build order followed

1. Implemented the data layer first (`src/data.js`).
2. Added deterministic tests for the pool rule, county aggregation, per-county mode, search, categories, MOU parsing, and Chicago-timezone month labels.
3. Ran those checks before creating the UI.
4. Built the static interface (`index.html`, `styles.css`, `src/app.js`) after the logic tests passed.

## Automated checks

**10/10 tests pass** with `npm test`.

The tests verify:

- Complete global exclusion is applied, not merely area-local exclusion.
- The threshold is exactly three Research Grade observations.
- County counts aggregate and tied top counties remain segmented.
- Single-county mode filters the same globally excluded pool.
- Search includes ancestor names.
- Leaf-miner and gall-former rules are applied.
- Unlisted birds are not assigned invented MOU statuses.
- MOU status codes R/Rare-Regular, C, A, E, and X map to the specified labels.
- Current month labels use America/Chicago.

## Live acceptance checks: pending

The live acceptance script is included as `npm run live-acceptance`. It was attempted in this build environment but could not run because external DNS/network access is disabled (`EAI_AGAIN api.inaturalist.org`; the MOU host was also unreachable). Therefore the following live reference figures have **not** been verified by this build session:

| BUILD.md reference | Baseline |
|---|---:|
| Area Research Grade species | 9,471 |
| ahoppe2025 in-area species | 1,987 |
| ahoppe2025 global species | 2,970 |
| Globally unobserved pool at 3+ RG observations | 4,277 |
| Pool species with introduced/invasive marker | 494 |
| Pool birds with MOU status | 266 |
| Casual pool birds | 28 |

Run `npm run live-acceptance` in a network-enabled Node environment after deployment. It reports the actual live counts and compares them to broad drift-aware ranges; review the printed figures rather than hardcoding baseline values.

## MOU source reconciliation

The MOU Records Committee's 2024 annotated checklist classifies **Townsend’s Solitaire as Regular** and **Limpkin as Casual**. BUILD.md gives Townsend's Solitaire as an example expected in the Casual filter. The app follows the official MOU checklist, not that conflicting acceptance example. The bundled fallback includes a limited verified set; on load, the app attempts to import the full official MOU checklist HTML page and parse all status codes. If the MOU site is unavailable or blocks cross-origin fetches, only the bundled fallback statuses are available and all other birds remain unlabelled.

Official source: https://moumn.org/mourc/MOURC%20Checklist.pdf

## Static deployment note

The app refreshes on open after 24 hours, when a stale tab becomes visible, and on manual Sync. A static GitHub Pages app cannot run a scheduled refresh while the browser is closed. Browser IndexedDB is used for cached data; targets are persisted in localStorage.
