# Build instructions - Twin Cities Unobserved Species Search

For ChatGPT (or any builder) constructing this tool from the package. Read `SPEC.md` first - it is the authority. This file is only the working order and the acceptance checks.

## Recommended form

A static single-page web app (HTML, CSS, and JavaScript in a small file set) that calls the public iNaturalist API directly from the browser - the API allows cross-origin reads and needs no key or login - and caches results in the browser. Host it anywhere static files can live (for example GitHub Pages). No server, database, or account is required. (The original was built as a hosted full-stack app with scheduled server refreshes; the behaviour in SPEC.md is what matters, not that machinery.)

## Package contents

- `SPEC.md` - the complete specification.
- `BUILD.md` - this file.
- `ADDON-find-a-species.md` - an optional add-on, built only after the base tool, when handed over separately.
- `config/counties.csv` - the 35 counties: place IDs, regions, ecosystem tags.
- `config/config.json` - machine-readable project config (data subject, area, pool rule).
- `config/county_colors.json` - the authoritative county colour table (name, hex, pill text per county).
- `images/twin-cities-area-map.jpg` - map v8, the region-coloured map (for the Map page).
- `images/twin-cities-area-map-v14.jpg` - map v14, the per-county-coloured map (for the Map page).
- `images/county-pills-on-blue.png` - reference sheet: every county pill rendered in its exact colours, for checking pill rendering.

## Build order

1. **Data layer first.** Implement the pool computation exactly as SPEC.md section 5: area species counts over the 35 place IDs (Research Grade, species rank), minus ahoppe2025's global observed set (fetch their species via the API by user ID 9701310), threshold >= 3. Add per-county counts, top county, month counts, establishment and conservation status, and last-observed dates.
2. **Acceptance check the data layer** against the figures below before building any interface.
3. **Interface.** List, search, filters, tabs, detail view, header and Sync styling, Information view with the colour key, Map page with the two supplied images and zoom.
4. **Refresh.** Daily background refresh plus Sync now, with the two-state Sync colours from SPEC.md section 12.

## Acceptance checks (verified 2026-11-28; counts drift slowly upward as new observations are added - treat small increases as normal, decreases or large jumps as bugs)

- Pool size: **4,277** species at the >= 3 threshold.
- ahoppe2025 global set: **2,970** species; their in-area set: 1,987; area Research Grade species overall: 9,471.
- Pool sanity: the top of the pool by area count is common birds and plants (American Robin, Red-winged Blackbird, Northern Cardinal, bloodroot, white snakeroot). If obscure species top the list instead, the global-exclusion step is wrong.
- A species ahoppe2025 observed only outside the area (for example a Florida species) must NOT appear in the pool.
- Bird rarity: the Casual filter returns **28** species, including Townsend's Solitaire and Limpkin; 266 pool birds carry an MOU status.
- Introduced pill: **494** pool species carry the magenta "!" pill.
- Current-month filter label shows the current month name and narrows the list substantially (in late November it narrowed a comparable list to roughly a fifth of the pool).
- Recently observed tab: contains *Neriene clathrata* (first observed 2026-11-24, Dakota County) and nothing first observed before 2026-11-21.
- County pills render in the exact hexes from `config/county_colors.json` - compare against `images/county-pills-on-blue.png`.
- Map page contains exactly the two supplied map images, each zoomable, and zooming to maximum and continuing to scroll or pinch must NOT move the image (the clamp-before-offset rule in SPEC.md section 10).

## Notes

- iNaturalist place IDs in the config are verified; do not re-resolve counties by name (same-name counties in other states are a known trap).
- Keep every rule in SPEC.md as written, especially: Research Grade only everywhere except the 45-day recency computation, which also counts Needs ID; establishment is a filter only; bird rarity labels are the MOU's verbatim.
