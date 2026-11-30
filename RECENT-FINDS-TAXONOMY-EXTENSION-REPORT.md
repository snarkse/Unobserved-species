# Extension of the Taxonomic Correction to Recently Observed - Report (2026-11-30)

Implements Elijah's approved Stage 2A extension of the taxonomic
eligibility correction to the personal observation history. The
correction round (`TAXONOMIC-CORRECTION-REPORT.md`) deliberately left
the two `observations`-endpoint retrievals - the 45-day area scan and
Recent personal finds - at `rank=species`, because they feed recency
and the Recently Observed list rather than pool eligibility, and
flagged the consequence for Elijah's decision: a species first recorded
at infraspecies rank left the pool but might not display in Recently
Observed. This round removes that boundary under his explicit
approval. Local work only: no GitHub, no deployment, no Space changes.

## The behaviour as implemented

- **Retrieval.** Neither observations-endpoint call sends a rank
  parameter any more, so observations identified to a subspecies,
  variety, form, or subform are retrieved alongside species-rank ones.
  Identification is resolved through iNaturalist taxon IDs and explicit
  `ancestor_ids` only - never names.
- **Resolution.** Both retrievals resolve through the correction's
  existing layer (`resolveSpeciesParentId` / `buildTaxonInfo` /
  `taxonInfoLookup`); no parallel mechanism was built. An infraspecies
  observation counts toward its nearest explicitly established
  species-level ancestor, once. Unresolved, ambiguous, or unsupported
  relationships fail safe and contribute nothing.
- **45-day scan.** `buildPool`'s recency pass now resolves each scan
  observation to its species parent: infraspecies observations
  contribute their parent's `last30DayCount`, county attribution, and
  last-observed date/ID. Above-species observations (genus and up)
  resolve to nothing and are ignored, exactly as their species_counts
  counterparts are.
- **Recent personal finds.** `fetchRecentFinds` groups the window's
  observations by resolved parent species, so several infraspecies of
  one species produce a single find. The taxon-info map is seeded from
  the retrieved observations; ancestors a retrieved infraspecies taxon
  needs but the set lacks are fetched once from the taxa endpoint
  (batched at 100, bounded by the retrieved taxa's own ancestry),
  mirroring the refresh pipeline's completion pass. The per-species
  first-find lookup is unchanged in shape (`taxon_id`, earliest first)
  and now runs per parent species; because `taxon_id` matches the
  species' infraspecies too (verified live, below), it returns the
  observer's earliest observation of the parent in any of its forms,
  and the pre-window check (`< RECENT_FINDS_START`) keeps its exact
  previous meaning. There is still no place filter: a find anywhere in
  the world counts, matching the Global observer exclusion it mirrors.
- **Presentation.** A find entry gains an `identifiedAs` field: when
  the find observation (the earliest observation of the parent) was
  identified to an infraspecies of that species, the entry carries that
  taxon (`{ id, name, preferred_common_name, rank }`); otherwise it is
  `null`. `renderRecent` displays the parent species as the entry's
  identity as before, and - only when `identifiedAs` is present - a
  qualification pill: "Identified as Carolina Northern Flying Squirrel
  (Glaucomys sabrinus coloratus)". The observation is never relabelled
  as species-rank, and nothing implies the other infraspecies were
  documented. Entries written before this extension (no `identifiedAs`
  field) render exactly as before.

## Endpoint behaviour verified empirically (live, 2026-11-30)

Before coding, two behaviours the design relies on were probed against
the public API (a handful of requests, spaced):

1. Observation taxon objects carry explicit `ancestor_ids` (e.g. the
   subspecies record's chain ends [..., 58523, 54900]).
2. `observations?taxon_id=<species>` matches infraspecies
   identifications: ahoppe2025's two Papilio polyxenes observations,
   both identified to ssp. asterius (taxon 54900), are returned for
   `taxon_id=58523`. The first-find lookup therefore sees the complete
   history of the parent species with no extra requests.
3. The recent-finds window currently holds exactly two personal
   observations (2026-11-24): a genus-rank Linaria and the species-rank
   Neriene clathrata. A Ramsey County sample of the 45-day scan window
   holds 2,582 observations at all ranks against 1,716 at
   `rank=species` (18 of them infraspecies-rank: 11 subspecies, 7
   variety), quantifying what the old scan never retrieved.

## Checkpoint version bump

`CHECKPOINT_VERSION` 3 -> 4. A version-3 checkpoint holds a
rank-filtered 45-day scan and species-only recent finds; resuming
either into the extended pipeline would silently keep the old recency
and Recently Observed semantics. The bump changes the checkpoint
fingerprint, so old checkpoints are discarded and the next sync
restarts under the extended semantics. The storage key set is
unchanged. The two fingerprint assertions (`tests/refresh.test.mjs`
acceptance 5, `tests/stage2-architecture.test.mjs` Stage 1
preservation) were updated 3 -> 4 with the reason recorded in their
comments, mirroring the correction round's update.

## What changed

Against the header-navigation round's package (ZIP MD5
`5627ad3c70df449a305476049cd7b913`), the complete diff is:

- `src/data.js` (127 diff lines) - the only data-layer file changed:
  `CHECKPOINT_VERSION` bump and comments; the taxonomic resolution
  section's header comment extended to document the personal-history
  behaviour and the live verifications; `buildPool`'s recency pass
  resolves scan observations to species parents; the 45-day scan call
  drops `rank: 'species'`; `fetchRecentFinds` rewritten (no rank
  parameter, taxon-info seeding plus bounded ancestor completion,
  grouping by resolved parent, per-parent first-find lookup,
  `identifiedAs` on the returned entries).
- `src/app.js` (2 diff lines) - `renderRecent` only: the guarded
  qualification pill described above. Nothing else in the app changed;
  the navigation round's work is untouched.
- `styles.css` (6 diff lines) - one appended rule, `.id-pill`, built
  from the existing chip theme tokens so it follows the runtime theme
  in both appearances.
- `tests/recent-finds-taxonomy.test.mjs` - NEW (11 tests, below).
- `tests/refresh.test.mjs`, `tests/stage2-architecture.test.mjs` - the
  fingerprint version component 3 -> 4, with comments (above).
- `scripts/live-recent-finds-verification.mjs` - NEW live-verification
  harness (below).
- `browser-validation/` - regenerated screenshots and `results.json`;
  three new screenshots (50, 51, 52).
- (Outside the package) the browser harness
  `~/workspace/pw-tools/run-browser-tests-dashboard.mjs` - the seeded
  recentFinds gained the flying-squirrel find with its `identifiedAs`,
  and two records were added (below).
- This report.

## Tests

New `tests/recent-finds-taxonomy.test.mjs` (11 tests), mapped to the
acceptance list:

1. A subspecies observation is retrieved and appears in Recently
   Observed as its parent species - with the window request carrying
   the observer identity and date window, no rank parameter, and no
   place filter.
2. The entry preserves the actual infraspecies identification
   (`identifiedAs` deep-equal) and is not relabelled.
3. A species-rank personal observation behaves exactly as before
   (`identifiedAs: null`, and no ancestor-completion request is made
   when nothing needs one).
4. Multiple infraspecies of one parent (plus a species-rank
   observation) produce a single find, dated by the earliest form,
   with the qualification naming that form.
5. A similar name never assigns the wrong parent: a subspecies named
   for Northern Flying Squirrel whose ancestry is Southern Flying
   Squirrel resolves to Southern - ancestry decides.
6. An unresolvable taxon (species ancestor absent from the taxa
   endpoint) and a genus-rank observation form no find, and no
   first-find lookup is wasted on them.
7. Sliding-window pagination retrieves an infraspecies observation on
   a later page (206 window observations); no request in the whole
   retrieval carries a rank parameter; the 205 same-species
   observations still form one find.
8. A parent first observed before the window, through an infraspecies,
   is not a new find (the lookup's pre-window check, extended).
9. The 45-day scan attributes infraspecies recency to the parent,
   once per observation: two infraspecies Research Grade observations
   give `last30DayCount` 2 with correct county attribution; a
   Needs-ID species observation and an out-of-window observation do
   not count; a genus observation is ignored; the newest observation
   (a subspecies one) sets `lastObservedAt`/`lastObservationId`.
10. Refresh-level integration: a county well-observed species whose
    only global record is an out-of-area (North Carolina) subspecies
    observation is excluded from Unobserved Species
    (`globalObservedSpecies` 1) and listed in Recently Observed with
    its qualification; no observations request in the sync carries a
    rank parameter.
11. Presentation structure: `renderRecent` guards on `f.identifiedAs?`
    (pre-extension cache entries render unchanged) and the `.id-pill`
    style exists.

Existing date-window, observer-identity, pagination, checkpoint/resume,
rate-limit, and refresh behaviour is covered by the unchanged existing
suites (all passing, below) plus tests 1, 7, and 10 above.

Browser harness: the seeded fixture's second find is the owner's
worked example (Northern Flying Squirrel, identified as Carolina
Northern Flying Squirrel). Two records added: the qualification pill
renders with the exact text on desktop, and still renders at mobile
width. Screenshots: `50-recent-infraspecies-desktop.png`,
`51-recent-infraspecies-mobile.png`, and
`52-recent-infraspecies-mobile-scrolled.png` (a standalone capture with
the list scrolled into view, showing both entries and the in-flow
utility bar at the page end).

Totals: **unit 196/196 pass, 0 fail, 0 skipped** (185 baseline + 11
new); **browser 87/87 pass, 0 fail** (85 baseline + 2 new; the harness
has no skip mechanism - every record is pass/fail, and none failed).
Nothing was skipped in either suite, so there are no skipped tests to
explain.

## Live verification (full extended sync, public API, 2026-11-30)

`scripts/live-recent-finds-verification.mjs` ran the real `refreshData`
pipeline end to end (storage stand-ins; the pipeline's own spacing,
retry, checkpoint, and enrichment logic). Full output:
`pool-diff/live-recent-finds-verification.json` in the project record.

- **Pool: 4,208 species** - unchanged from the correction round, with
  the reconciliation of all 99 discrepant taxa again exact, zero
  exceptions (8/8 absent in, 13/13 deflated in, 71/71 non-species out,
  7/7 escaped exclusions out) and zero non-species pool entries. Pool
  semantics were not touched by this round; the run re-verifies them.
- **Recently Observed: exactly 1 find** - Neriene clathrata, first
  observed 2026-11-24, `identifiedAs: null`. That is precisely what
  the live window contains: the observer's only other window
  observation is the genus-rank Linaria, which correctly forms no
  find. (Its county renders "County unavailable": the API's payload
  for that observation carries no place name, and the fallback chain
  is the pre-existing one, unchanged.)
- **The 7 escaped-exclusion species do not surface in Recently
  Observed** - as expected, not as a gap: each was first observed by
  ahoppe2025 well before the 2026-11-21 window (Papilio polyxenes'
  earliest, for example, is 2026-07-13, from the probe above), so none
  is a recent find; all 7 remain excluded from the pool.
- **45-day scan: 17,351 rows** retrieved with no rank parameter (the
  rank-filtered scan measured ~12,800 rows in the root-cause
  investigation), of which the Ramsey sample indicates roughly 1 in
  140 is an infraspecies identification now attributed to its parent.
- **No request in the entire sync carried a rank parameter** (0
  rank-carrying requests recorded across observations and
  species_counts alike).
- **API volume: 592 requests** (county 382, month 53, global 15,
  user-area 10, 45-day scan 87, taxa enrichment 43, recent-finds
  window 1, first-find 1, ancestor completion 0) against the
  correction round's 570 - the increase is the wider scan (87 pages;
  the correction round's combined scan-and-finds figure was 66). The
  recent-finds completion fired zero times because the live window
  currently contains no infraspecies observation. Sync duration about
  13 minutes, dominated by the preserved 1,100 ms spacing.

Stated plainly: today's live data contains no infraspecies personal
observation inside the recent-finds window, so the live run proves the
extended retrieval end to end and confirms output equivalence on
current data, while the infraspecies find path itself is proven by the
unit and integration tests above and by the live endpoint probes
(subtree `taxon_id` matching on the real Papilio polyxenes records).
The first live infraspecies find will appear when the observer next
uploads one inside a future window.

## Verifications

- `src/shell.js` byte-identical: MD5
  `9f05aed4e2e89db55e8bf5c481be8cf5`.
- Navigation work untouched: `src/features.js` remains at the
  navigation round's MD5 `9d272083feb9ada7c4ca653e6a1687df`;
  `index.html` is byte-identical to the navigation round's package.
- Still at their protected baselines: `src/layout.js`
  `22f661aa790b20b85f1da6dfd5e50632`, `src/profiles.js`
  `9788523017eed0428a13333381b98a8a`, `src/find-a-species.js`
  `eadd8b52277b0e5e2443212cc66cc6fc`.
- `src/data.js` changed under this round's authorization; new MD5
  `1506decf99734a8d80c0064bab41ab75`.
- `data/county_colors.json` unmodified
  (`d9bbf1ae2d7b9502b893a67c20f2aa7d`); no new storage keys (the
  checkpoint content gains nothing new - recentFinds entries simply
  carry the added field inside the existing records); no Local/Global
  or Associates functionality.
- Preserved ZIPs re-verified unchanged (integrated `12b94cce...`,
  candidate `60906b29...`, Stage 1 `43f2d7a2...`, stage2a-final
  `a25b93c9...`, Space export `0c6f818c...`).
- Reissued package: see the delivery note accompanying this report for
  the new ZIP's size, MD5, and SHA-256; the ZIP was extracted and
  diffed identical to the tested tree.

## Limitations

- Headless/harness verification only; no real-browser sync was run by
  the developer side. The first post-upload sync in Elijah's browser
  is the real-device proof, and it will restart from scratch once (the
  checkpoint version bump) - expected, not a failure.
- The wider scan is a real cost: about 35% more scan rows and ~4%
  more requests per sync at current volumes, inherent to retrieving
  every rank. Recency results change only where an infraspecies
  observation is a pool species' most recent or a 30-day contributor.
- Live figures are live-data figures: the window contents, the scan
  total, and the pool count will drift as observations arrive.
