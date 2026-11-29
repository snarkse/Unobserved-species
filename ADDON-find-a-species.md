# Add-on: Find a species (for the Twin Cities Unobserved Species Search)

This is a self-contained add-on specification. It assumes the base tool built from `SPEC.md` in the same package and consumes its data; it changes nothing in the base tool. Hand it to the builder after the base tool exists.

## Purpose

A "Find a species" feature that spotlights the single unobserved species most likely to be found **today**, reasoning from the pool's observation data and recent weather, with an option to advance to a more likely species when conditions argue against the current pick.

## Entry point and card

- A button labelled "Find a species" in the header area. It opens a spotlight card showing: the species' photo, common and scientific names, top-county pill, a numbered reasoning list in the factor order below, a weather section, and - when the pick is weather-impeded - a button labelled "Find a more likely species" that advances to the next-ranked unimpeded species (repeatable until the ranked list is exhausted, which is stated plainly if reached).
- At the **bottom** of the card, a county drop-down (all 35 counties, default "all counties") restricts the spotlight to one county and re-runs it.

## Ranking factors, in strict order of importance

1. **County breadth in the current month** - the number of the area's counties in which the species has Research Grade observations in the current calendar month, pooled across all years on record. Highest first.
2. **Recent activity** - the number of times the species has been observed in the area within the past 30 days, so current presence outweighs historical pattern alone. (Research Grade observations in the trailing 30 days ending today; for birds, see the eBird rule below, which replaces this count.)
3. **Historical current-month strength** - the species' total Research Grade observations in the current calendar month across the area, all years pooled. Highest first.

In single-county mode the pool is that county's unobserved species; factor 1 collapses (every candidate scores 1 county) and the ranking is driven by factors 2 and 3 computed within that county.

All month logic uses the **America/Chicago** timezone.

## Weather assessment (after ranking; governs impeded flags and the advance path)

Data: the keyless Open-Meteo API for the St. Paul, MN area (approx. 44.95, -93.09) - today's conditions plus the **past 14 days** of daily high, low, and mean temperature and precipitation. Build a pattern assessment from the 14 days, not just today:

- Temperature trend between the two weeks and day-to-day swings.
- **Cold spell:** 3 or more consecutive days with a daily mean at or below the cold threshold or with a frost night. NOTE for Minnesota: a fixed threshold (the original demo used 6 degrees C, tuned to North Carolina) is meaningless in a Twin Cities winter, when weeks sit below it. Define cold spells relative to the season - for example against the 30-year normal daily mean for those dates, which Open-Meteo's archive can supply - so the flag means "unseasonably cold for now", in any month.
- **Lingering cold:** no sustained warm stretch in the 14 days, so soils have not warmed - in spring this argues spring wildflowers and morels are delayed relative to their historical month pattern.
- **Rain pattern:** 14-day precipitation total, rain within the last 3 days, or a dry spell.

Apply the assessment per group, alongside today's conditions (storms or heavy rain impede nearly all searching today; strong wind impedes birds and flying insects today):

- A recent cold spell in a migration month flags migratory bird picks as possibly running late against the historical record.
- Lingering spring cold flags spring wildflowers and morels (spring ephemerals generally) as likely delayed.
- Recent rain favours fungi; a dry spell suppresses them.
- Cold patterns suppress insects, reptiles, and amphibians.

A pick flagged by either today's weather or the 14-day pattern counts as **weather-impeded** for the advance button. The card's weather section shows: today's conditions, a plain-language 14-day summary, and how the pattern affected the shown pick (an impede reason, a favourable note such as recent rain for a fungus, or a plain statement that neither impedes it).

## Birds: eBird check (replaces factor 2's count for birds)

For bird candidates only, recent activity comes from **eBird**, and eBird evidence ranks **above** iNaturalist observations for birds:

- Check recent eBird reports for the trailing 30 days in the search area (the 35 counties, or the chosen county), matched to pool species by scientific name. A bird with eBird reports in the window carries its eBird count as its factor-2 value and outranks birds whose recency is iNaturalist-only; a bird with no eBird reports falls back to its iNaturalist count.
- Source order: (1) the official eBird API (`https://api.ebird.org/v2/data/obs/{region}/recent`), which requires a free API token - read it from configuration/environment (for example `EBIRD_API_TOKEN`) and use it only if present; (2) if no token is available, the keyless **GBIF occurrence API** filtered to the eBird Observation Dataset (dataset key for the "EOD - eBird Observation Dataset"), filtered by county using GADM admin ids (GBIF's plain county text parameter is unreliable), faceted or queried per species by scientific name.
- Honesty requirements, all mandatory: the card names the source that actually supplied a bird's count ("eBird reports", "eBird reports via GBIF", or iNaturalist); if GBIF supplied it, the card notes GBIF's ingestion lag caveat - GBIF's copy of eBird data can lag badly (at the time of writing it held no current-year records for this area at all), so a GBIF check may find nothing in-window even when birds are being reported; only if every eBird route fails do birds use iNaturalist counts with the card noting the eBird check was unavailable. **Never fabricate sightings or counts.**

## Caching

Cache the computed ranking (including weather and eBird results) for about 6 hours so repeat opens are fast; the weather pattern and recent-activity windows are date-based, so a stale cache must never survive into a new day.
