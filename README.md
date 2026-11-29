# Twin Cities Unobserved Species Search

A static single-page web application for GitHub Pages. It uses the public, read-only iNaturalist API and browser IndexedDB caching; no backend, API key, login, or account connection is required.

## Run locally

Use a local static server (ES modules and JSON fetches do not work from `file://`):

```bash
python -m http.server 8000
```

Then open `http://localhost:8000` from this directory.

## Deploy to GitHub Pages

1. Create a repository and copy the contents of this directory to its root.
2. In GitHub, open **Settings → Pages**.
3. Choose **Deploy from a branch**, select `main` and `/ (root)`, and save.
4. Open the published Pages URL. The first data sync can take several minutes because the app retrieves 35 county species-count sets, the observer's complete global species set, monthly county counts, recent observations, and taxon metadata. Later visits use the 24-hour browser cache and refresh when stale.

## Data and rules

- County place IDs, ecosystem tags, and colours are sourced verbatim from `data/`.
- The pool is Research Grade species with at least three observations across the 35 counties, minus every species in iNaturalist user ID `9701310`'s global species set.
- County counts are summed across the 35 non-overlapping counties. County mode filters the same globally excluded pool.
- Current-month counts are Research Grade only. The 45-day recency scan includes Research Grade and Needs ID.
- Bird rarity is imported from the Minnesota Ornithologists' Union Records Committee checklist page at `https://moumn.org/mourc/checklist.php`; the 2024 annotated checklist PDF is linked in the Information view. The browser parser maps R/Rare-Regular, C, A, E, and X to Regular, Casual, Accidental, Extirpated, and Extinct. If the MOU page cannot be fetched (for example due to a browser CORS restriction), a smaller bundled fallback list is used; unlisted birds are never assigned a guessed status.
- The map viewer clamps zoom to 1×–6× and clamps cursor-relative offsets after scale clamping.

## Tests

```bash
npm test
```

The automated suite tests the pool logic and MOU parser with synthetic fixtures. It does not claim live API acceptance. To run the live checks in a network-enabled Node environment:

```bash
npm run live-acceptance
```

The live acceptance script compares current counts with the 2026-11-28 reference ranges and prints the top-five species and recent personal finds. Counts naturally drift; review any failed check rather than forcing the data to match a hardcoded baseline.

## Known deployment constraints

A static app cannot run a scheduled refresh while the browser is closed. It refreshes on app open after 24 hours, when the tab becomes visible after becoming stale, and on **Sync now**. Older last-observed dates are fetched on demand in species detail; the complete 45-day recency set is refreshed in the background during sync.
