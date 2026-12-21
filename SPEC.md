# Twin Cities Unobserved Species Search - Complete Specification

This document is the full, self-contained specification for building the Twin Cities Unobserved Species Search. It assumes no prior context. Everything load-bearing is stated here or in the accompanying config files (`config/counties.csv`, `config/config.json`, `config/county_colors.json`).

## 1. Purpose

A searchable web tool that shows every species recorded in a 35-county area around St. Paul, Minnesota, that one specific iNaturalist user has **never observed anywhere**, so that user can find new species to look for near home.

## 2. Data subject

- iNaturalist username: **ahoppe2025**
- iNaturalist user ID: **9701310**
- All "observed / unobserved" logic refers to this user and no one else.

## 3. Data source

- The public iNaturalist API only (`https://api.inaturalist.org/v1/`), read-only, no login, no OAuth, no API key. The tool never posts, edits, or identifies anything.
- Key endpoints: `observations/species_counts` (species lists and counts per place), `observations` (recent finds, last-observed dates), `taxa` (names, photos, ancestry, conservation and establishment status), `places` (verification only).
- Respect the API's rate guidance: paginate with `per_page` up to 200, cache aggressively (see section 13), and never re-fetch the full pool on every page view.

## 4. The area - 35 counties

The area is the 35 counties in `config/counties.csv`, each with its verified iNaturalist place ID, region, and ecosystem tags. Summary:

- **Core metro (7, MN):** Ramsey 13467, Hennepin 13470, Dakota 13394, Washington 13521, Anoka 13522, Scott 13441, Carver 13426
- **Inner ring (12, MN):** Wright 13497, Sherburne 13475, Isanti 13421, Chisago 13449, McLeod 13493, Sibley 13397, Le Sueur 13436, Rice 13496, Benton 13447, Steele 13511, Nicollet 13494, Dodge 13414
- **Outer (9, MN):** Stearns 13503, Mille Lacs 13472, Kanabec 13491, Pine 13396, Meeker 13478, Goodhue 13464, Wabasha 13416, Olmsted 13422, Winona 13482
- **Wisconsin (7):** St. Croix 1157, Pierce 2848, Pepin 2461, Dunn 1502, Polk 1154, Burnett 844, Buffalo 2457

Centre: St. Paul, MN (Ramsey County). Wisconsin is included deliberately: the St. Croix River is a state line, not an ecological boundary.

**Place ID warnings:** county names repeat across states (there is a Ramsey County, ND; Washington, Polk, Dodge and Dakota exist elsewhere). Always use the numeric place IDs in the config, never name lookups. Three counties (Hennepin, Sherburne, Mille Lacs) appear in the API under the display format "X County, MN, US"; the rest use "X County, US, MN". The IDs above are verified and final.

**Ecosystem tags** (per county, in `config/counties.csv`; the FIRST tag is the county's primary group and drives its colour group): BW = Big Woods deciduous forest, PR = prairie and prairie pothole, NM = northern mixed conifer-hardwood, SC = St. Croix valley, BL = bluff country / Driftless edge, UR = urban (dense metro core; assigned to all 7 core metro counties as an additional tag).

## 5. The pool rule (exact)

A species is in the pool if and only if BOTH hold:

1. It has **at least 3 Research Grade observations** across the 35 counties combined, recorded by any users (`quality_grade=research`, species rank only, casual observations excluded), AND
2. ahoppe2025 has **never observed it anywhere** - their complete global observed species set is excluded in full.

Consequences that must be honoured:

- A species ahoppe2025 saw outside the area (for example in Florida) is NOT in the pool, even if others recorded it in the area.
- There is no "seen elsewhere" subcategory and no two-way status split.
- The same global exclusion applies in per-county mode (section 8).
- There are NO pinned sub-threshold exceptions. No species below the 3-observation threshold is ever shown.

**Reference figures (verified 2026-11-28; they drift slowly as new observations are added):** Research Grade species in the area: 9,471. ahoppe2025 species in the area: 1,987. ahoppe2025 global species set: 2,970. Pool at the >= 3 threshold: **4,277 species**. Threshold sensitivity, for context only: >= 1 gives 7,213; >= 2 gives 5,150.

**Observer-pattern note:** ahoppe2025 is a specialist (mostly spiders and insects). Common birds and common plants legitimately top the pool (they have exactly 1 American Robin observation ever). This is the intended output, not a data error.

## 6. Categories

Each pool species belongs to exactly one category, derived from its iNaturalist iconic taxon and ancestry:

- Birds
- Insects, split into three subcategories: **Leaf miners**, **Gall formers**, **Other insects**. Leaf miners and gall formers are assigned from a curated family/genus-level list of taxa whose larvae feed inside leaves or induce galls (for example leaf miners: Agromyzidae, Gracillariidae, Nepticulidae, Tischeriidae, leaf-mining Tenthredinidae such as *Fenusa* and *Heterarthrus*; gall formers: Cecidomyiidae, Cynipidae, gall-inducing aphids and psyllids). An insect matching neither list is Other insects.
- Arachnids
- Vascular plants
- Nonvascular plants
- Lichens
- Other fungi
- Mammals
- Reptiles
- Amphibians
- Fish
- Miscellaneous (anything not covered above)

Search must also match **higher groups**: a query matches a species if it matches the species' common name, scientific name, or any ancestor's name or common name (family, order, class, genus) - so "Orchidaceae" finds every orchid and "orchids" works too.

## 7. Per-species display

Each species row (and its detail view) shows:

- Photo (from iNaturalist), common name, scientific name.
- **Area count:** the number of Research Grade observations in the 35 counties, labelled exactly "Research Grade obs. in the 35 counties".
- **Top county:** the county with the most Research Grade observations of the species, shown as a pill in that county's colour (section 11). Tied top counties are shown as a segmented pill, one segment per tied county in its own colour.
- **Conservation status**, when iNaturalist carries one for the taxon in this region, with the authority named (for example IUCN, NatureServe, US ESA, Minnesota state status).
- **Bird rarity** (birds only, section 9).
- **45-day pill:** if the species' most recent observation in the area (by any user) was within the last 45 days, show a blue pill reading "within 45 days" and the last-observed date. IMPORTANT: this recency computation counts Research Grade **and Needs ID** observations (`quality_grade=research,needs_id`). Everything else in the tool - pool, counts, top county, month data - is Research Grade only. The pill is just a pill: no outline or highlight box on the row.
- **Introduced/invasive pill:** if the species' establishment status is "introduced" or "invasive", show a bright magenta (#ff00ff) pill whose entire label is a single exclamation mark: **!** (with an accessible label "Introduced or invasive species"). Native, endemic, and unlisted species get no pill. At build time, 494 pool species carried the introduced label; none carried the literal value "invasive", but both values must trigger the pill through the same check.

## 8. Modes, filters, sort, pagination

- **Area mode:** all 35 counties combined (default) or a **single county** chosen from a drop-down. In single-county mode the pool is the same global-exclusion pool filtered to species recorded in that county, and counts, top county, and month data refer to that county.
- **Filters:** text search (section 6); category; establishment (native / introduced) as a FILTER ONLY - establishment is never a status split of the list; bird rarity (birds, section 9); and the **current-month filter**, labelled "Seen in Current Month? (November)" - the words "Seen in Current Month?" followed by the current month name in parentheses, computed server-side in the **America/Chicago** timezone and rolling automatically each month. A species passes if it has Research Grade observations in that calendar month (any year on record) in the current view area (the 35 counties, or the selected county).
- **Sort:** by area count, highest first (default); or by name A-Z.
- **Pagination:** numbered pages, **20 species per page**.

## 9. Bird rarity - Minnesota Ornithologists' Union

Bird rarity uses the Minnesota Ornithologists' Union (MOU) Checklist of the Birds of Minnesota status labels **verbatim** - do not substitute any other scheme's labels:

- **Regular** - species recorded frequently in proper habitat and season.
- **Casual** - recorded in 3 to 8 of the past 10 years (MOU definition).
- **Accidental** - recorded in 0 to 2 of the past 10 years, or far outside normal range.
- **Extirpated**, **Extinct** where the checklist so lists.

Source: the MOU checklist including Records Committee changes through August 2024. Rarity appears as a filter, a row badge, and a sourced section in the bird's detail view. Birds the checklist does not cover get no badge - never invent one. Reference figure: the Casual filter returns 28 pool species (examples: Townsend's Solitaire, Limpkin). 266 pool birds carry an MOU status.

## 10. Tabs and views

- **Unobserved** (default): the pool list with all filters above.
- **Recently observed:** species that LEFT the pool because ahoppe2025 observed them for the first time (globally) on or after the fixed start date **2026-11-21**. This date is a data rule only - it is never displayed in the interface. Each entry shows the species, the date first observed, the county, and a link to the iNaturalist observation. The most recent find is highlighted. (At build time this tab held exactly one find: the sheetweb spider *Neriene clathrata*, first observed 2026-11-24 in Dakota County.)
- **Targets:** species the user has starred (favourites), persisting across sessions, with the same search and filters as the main list.
- **Information** (a pill in the header, not a tab): the About view - what the tool is, the pool rule in plain words, the data sources, and the full county colour key (section 11) grouped by region.
- **Map** (a pill in the header, not a tab): a page containing ONLY two map images - the v8 region map and the v14 per-county map (both supplied in this package) - side by side on wide screens, stacked on narrow ones. Each image is independently zoomable: pinch or scroll to zoom (maximum 6x), drag to pan, double-tap/double-click or a Reset control returns to full view. IMPLEMENTATION NOTE from a real bug: clamp the scale to its allowed range BEFORE computing the pan offset from it; computing the offset from the unclamped requested scale makes repeated zoom input at maximum fling the image into a corner.
- **Species detail view:** photo, names, area count, top county, conservation status, establishment, rarity (birds), last-observed date and 45-day status, and a link to the species' iNaturalist taxon page.

## 11. County colours

Every county has its own named colour, used for the Top County pills and the Information colour key. The full table - colour name, hex, and pill text colour - is `config/county_colors.json` and is authoritative; use it verbatim. The palette's construction rules, for understanding only: (1) a county groups under its primary ecosystem tag; (2) within the group, hues run across a family range (Big Woods: greens through olive and gold into maple reds; Prairie: straws, golds, oranges, rusts; Northern mixed: spruce blues; Bluff: a slate-to-chalk gradient; Wisconsin: purples throughout, with the three bluff-tagged Wisconsin counties - Pierce, Pepin, Buffalo - greyed toward the Minnesota slate steps while keeping a purple cast); (3) pill text is white or dark #1C2420, chosen per county by WCAG contrast (both values are in the config).

## 12. Header layout and Sync

The header, in order: a very large serif numeral showing the current pool count; a subheader sentence of the form "species [the user] has never observed anywhere." (it ends with that word and a period - no trailing clause); context chips (area, pool rule); a pill row containing **Sync now**, **Information**, and **Map**; and a muted "Last synced ..." line. Below the header sits a full-width segmented tab bar (Unobserved / Recently observed / Targets) with the active segment shown as a filled pill.

**Sync now** has its own two-state colours used nowhere else, plus a 2px border in both states:

- Sync needed (never synced, or data more than 24 hours old): warm amber background #b45309, dark brown border #451a03.
- Up to date: deep navy background #16324f, light lake-blue border #7cc3ea.

Overall palette: tan and blue. The design should stay close to this layout system: rounded cards with subtle borders for filters, muted small labels above full-width select drop-downs, filter chips as pills (active = filled accent, inactive = dark).

## 13. Refresh and caching

- The data (pool, counts, statuses, last-observed dates, recent finds) is cached in the browser and becomes stale after five hours. While the page is visible and an observer session is configured, refresh in the background; also offer Sync now. Keep the last complete cache visible during refresh and do not block a warm startup on a full re-fetch.
- Last-observed dates for the 45-day pill cover every species with any area record at Needs ID or better; this is the largest dataset and may refresh in stages.
- Seasonal context for whoever maintains the tool: Minnesota has a hard winter shutdown and a sharp May to September peak, with spring and fall migration pulses on the Mississippi flyway. Winter lists will be short and bird-heavy; that is correct behaviour, not missing data.

## 14. Add-on hook

A companion add-on, **Find a species**, is specified in `ADDON-find-a-species.md` in this package and may be handed over separately after the base tool is built. Build the base tool so the add-on can consume: the pool list with categories, per-county and area-wide current-month counts per species, per-species last-30-days observation counts, and the county list. No other provision is required.
