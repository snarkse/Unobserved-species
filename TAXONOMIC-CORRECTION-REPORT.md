# Taxonomic Eligibility Correction - Report (2026-11-30)

Implements Elijah's approved Authoritative Taxonomic Eligibility
Correction (spec: `TAXONOMIC-ELIGIBILITY-CORRECTION-SPEC.md` in
`~/workspace/twin-cities-unobserved-species/`, basis: the pool-diff
investigation in `~/workspace/twin-cities-unobserved-species/pool-diff/`).
This report is the correction's addendum record; the dashboard report
(`REFINED-DASHBOARD-REPORT.md`) is unchanged by this round.

## The rule as implemented

A species qualifies for the pool when it is a valid species-level taxon,
has at least 3 distinct Research Grade observations in the search area
counting observations identified directly to the species plus those
identified to a recognized infraspecies (subspecies, variety, form,
subform) whose explicit iNaturalist ancestry contains the species, and
the observer (ahoppe2025, ID 9701310) has not observed it anywhere,
including through any of its infraspecies. Parent relationships come
from iNaturalist taxon IDs and `ancestor_ids` only - never from names.
Genus, subgenus, complex, and hybrid taxa never enter the pool and never
contribute observations. Global-only behaviour is preserved; no
Local/Global functionality was introduced.

## Endpoint behaviour verified empirically (live, 2026-11-30)

Before any code changed, the investigation's claims were re-verified at
observation level against the public API:

1. `observations/species_counts` WITHOUT a rank parameter returns **no
   infraspecies rows** (9,474 combined area rows: 0 infraspecies; ranks
   present are species, genus, hybrid, complex, subgenus, and a few
   higher ranks). Observations identified below species level are rolled
   up into their species row's count.
2. Rollup confirmed per-observation: Fundulus diaphanus has 20 RG area
   observations, **all** identified to ssp. menona (taxon 205818), and
   its no-rank species row is 20 (with `rank=species` it is absent).
   Nymphalis l-album has 86 (84 ssp. j-album + 2 species), no-rank row
   86, `rank=species` row 2.
3. County-wide cross-check (Ramsey): no-rank species rows sum to
   129,330 against 129,328 observations identified at
   species/subspecies/variety/form rank (the +2 is attributable to minor
   infraspecies ranks beyond those four); `rank=species` rows sum to
   exactly the 127,810 species-identified observations. Each observation
   therefore contributes to at most one species row, and summing
   resolved species rows never double-counts.
4. Observations identified above species level appear as their own rows
   only when the taxon has no descendant rows in the result set
   (Arctium: 112 genus-level observations produce no row because its
   species rows are present; Xanthotype: 34 genus-level observations
   appear as a genus row). Either way they never enter a species row.
5. Taxon records carry explicit `parent_id` and `ancestor_ids`
   (menona's parent is 101053; j-album's is 198813).

## Strategy

- The four `species_counts` phases (per-county area, global observer
  exclusion, observer in-area, per-county current month) no longer send
  `rank=species`. Their species rows are therefore already aggregated
  over infraspecies observations, per finding 1-3.
- On top of that, an explicit resolution layer
  (`resolveSpeciesParentId`, `buildTaxonInfo`,
  `resolveObservedSpeciesIds` in `src/data.js`) maps every returned row
  to its species parent: species rows to themselves, infraspecies rows
  to their nearest explicitly species-rank ancestor, everything else to
  nothing. The layer is what the tests exercise, and it keeps the
  pipeline correct if the endpoint ever returns infraspecies rows: they
  would be aggregated, not dropped (the old bug) and not accepted as
  species (the recount's bug). A taxon whose species parent cannot be
  established from the available taxon records fails safe and
  contributes nothing.
- `buildPool` aggregates county and month counts through the same
  resolution, so month counts (Find a Species seasonality) are
  consistent with area counts.
- Taxon-info completion: rows the locally built map cannot resolve get
  one bounded pass that fetches their missing ancestors from the taxa
  endpoint (batches of 100) and checkpoints them inside the existing
  checkpoint record. In the live verification this pass fired zero
  times (no infraspecies rows exist to resolve). Taxon records are
  cached only within a sync's checkpoint lifetime: taxonomy can change,
  and a new sync re-derives everything from fresh rows. That is the
  cache-invalidation rule.
- Preserved untouched: sliding-window `id_above` pagination,
  retry/backoff (403 not retried), re-entrancy protection, the 1,100 ms
  request spacing, RG-only eligibility, the >= 3 threshold, geographic
  boundaries, observer identity.

## Checkpoint version bump

`CHECKPOINT_VERSION` 2 -> 3. A version-2 checkpoint holds rank-filtered
rows; resuming one into the corrected pipeline would silently mix the
two counting semantics. The bump changes the checkpoint fingerprint, so
old checkpoints are discarded and the next sync restarts under the
corrected semantics. The storage key set is unchanged (the completion
pass stores its records in a `taxonInfo` field inside the existing
checkpoint record, not a new key).

## What changed in src/data.js (the only source file changed)

215 diff lines against the pre-correction package, confined to:

- `CHECKPOINT_VERSION` bump and its comments.
- A new taxonomic-resolution section: `INFRASPECIES_RANKS`,
  `resolveSpeciesParentId`, `buildTaxonInfo`,
  `resolveObservedSpeciesIds`, `representativeTaxon`, with the verified
  endpoint behaviour documented in the header comment.
- `buildPool`: rows are resolved to species parents before aggregation
  (county and month passes); the bare `rank !== 'species'` row filter
  and the month pass's overwrite semantics are gone (month counts now
  sum per resolved species, identical for one row per species).
- `refreshDataRun`: the `rank: 'species'` parameter removed from the
  four `species_counts` calls; the taxon-info build and bounded
  completion pass added; the global exclusion set is now
  `resolveObservedSpeciesIds(globalObserved, taxonInfo)`; diagnostics
  (`globalObservedSpecies`, `userAreaSpecies`,
  `areaResearchGradeSpecies`, `countySpeciesCounts`) now count resolved
  species instead of raw rows, keeping their names truthful.
- `src/app.js` is unchanged: the pool's shape did not change.

Scope boundary, deliberate: the two `observations`-endpoint calls (the
45-day scan and Recent personal finds) keep `rank=species`. They feed
recency metadata and the Recently Observed list, not eligibility, and
the correction spec does not cover them. A consequence worth knowing: a
species the observer first records at infraspecies rank now correctly
leaves the pool, but the Recently Observed list (which scans
species-rank identifications) may not display it. Flagged here for
Elijah's decision; not changed.

## Tests

New `tests/taxonomy.test.mjs` (16 tests): the spec's fourteen required
cases (threshold at species rank; 1 + 2 aggregation; multi-infraspecies
aggregation; no double counting through a variety -> subspecies ->
species chain; genus, subgenus, complex, and hybrid exclusion;
infraspecies-only and direct global exclusion; similar-name species not
merged; resolution by ID against a deliberately misnamed subspecies;
missing/ambiguous ancestry failing safe), a dataset regression over the
99 discrepant taxa (fixture `tests/fixtures/discrepancy-taxa.json`,
derived from the investigation's raw datasets; asserts membership
behaviour per taxon, never a hardcoded total), and a stubbed
refresh-level integration test (subspecies-only global row excludes its
species end to end; county species + subspecies rows aggregate; no
`species_counts` request carries a rank parameter).

Changed existing tests, with reasons:
- `tests/refresh.test.mjs` (acceptance 5) and
  `tests/stage2-architecture.test.mjs` (Stage 1 preservation): the
  expected checkpoint fingerprint's version component goes 2 -> 3.
  Reason: the deliberate checkpoint invalidation above. Every other
  formula component is asserted unchanged, and both tests now say so.

Totals: **unit 176/176** (was 160; +16 new, 0 removed), **browser
75/75** (unchanged; the harness seeds the data cache and needed no
fixture changes).

## Live verification (full corrected sync, public API, 2026-11-30)

`scripts/live-taxonomic-verification.mjs` ran the real `refreshData`
pipeline end to end (storage stand-ins; the pipeline's own spacing,
retry, checkpoint, and enrichment logic). Full output:
`pool-diff/live-corrected-verification.json`.

- **Corrected pool: 4,208 species.**
- Difference from the old app total (4,194): **+14 net** = 21 genuine
  species regained (8 absent + 13 deflated) minus 7 species now
  correctly excluded.
- Difference from the recount total (4,279): **-71** = the non-species
  taxa the recount wrongly counted, all still excluded.
- Reconciliation of all 99 previously discrepant taxa, against live
  data, **zero exceptions**: 8/8 absent species in, 13/13 deflated
  species in, 71/71 non-species out, 7/7 escaped exclusions out.
- **No non-species taxa in the corrected pool** (every pool entry's
  enriched taxon rank is 'species').
- **Infraspecies personal observations exclude their parents**: the 7
  escaped-exclusion species are out precisely because the observer's
  infraspecies identifications now resolve to them; unit test
  'correction 10' covers the mechanism directly.
- Diagnostics: globalObservedSpecies 2,680 and
  areaResearchGradeSpecies 9,255 - identical to the recount datasets'
  species-rank row counts, as expected.
- Unresolved or ambiguous taxonomic relationships encountered: **none**
  in the live data. No infraspecies rows appeared in any response, so
  no row needed ancestor resolution and nothing failed to resolve. The
  fail-safe paths are covered by unit tests with synthetic fixtures.

### API request volume

Measured for the corrected full sync: **570 requests** - county
species_counts 382, global 15, observer in-area 10, month 53, 45-day
scan + recent finds 66, taxon enrichment 43, first-find lookup 1,
taxon-resolution completion 0. The old pipeline's measured equivalents
(investigation, same week): county 374 pages, global 14 pages; the
remaining phases are unchanged in structure and within a page or two.
The correction therefore costs roughly **+2% requests** (the no-rank
responses carry the extra non-species rows), and adds no new request
category in practice. Sync duration in the harness: about 12 minutes,
dominated by the preserved 1,100 ms spacing.

Harness note: the first verification attempt ran out of Node heap
inside the storage stand-ins (they structured-clone the growing
checkpoint on every write; a real browser's IndexedDB is disk-backed).
The rerun used identity cloning inside the stand-ins plus a larger
heap cap. The app code was not involved and was not changed for this.

## Verifications

- The other five protected files are byte-identical to the integrated
  baseline: features.js `88193d2087f00598aba6d6a7a04f619f`, shell.js
  `9f05aed4e2e89db55e8bf5c481be8cf5`, layout.js
  `22f661aa790b20b85f1da6dfd5e50632`, profiles.js
  `9788523017eed0428a13333381b98a8a`, find-a-species.js
  `eadd8b52277b0e5e2443212cc66cc6fc`. data.js changed only for this
  correction (summary above); its new MD5 is
  `184a73826a0305fd3826f05d52f517f9`.
- `data/county_colors.json` unmodified (`d9bbf1ae2d7b9502b893a67c20f2aa7d`);
  Map view, theme, and all presentation untouched (index.html and
  styles.css are byte-identical to the pre-correction package).
- No Local/Global or Associates functionality; no new storage keys
  (the nine `tcus-*` keys are the same set as before the correction).
- Preserved ZIPs re-verified unchanged (integrated `12b94cce...`,
  candidate `60906b29...`, Stage 1 `43f2d7a2...`, stage2a-final
  `a25b93c9...`, Space export `0c6f818c...`).
- Reissued package: see the delivery note accompanying this report for
  the new ZIP's size, MD5, and SHA-256; the ZIP was extracted and
  diffed identical to the tested tree.

## Limitations

- Headless/harness verification only; no real-browser sync was run by
  the developer side. The first post-upload sync in Elijah's browser is
  the real-device proof, and it will restart from scratch once (the
  checkpoint version bump) - expected, not a failure.
- The corrected count is a live-data figure: it will drift as
  observations arrive, exactly as both previous totals did. The
  reconciliation was exact at verification time.
