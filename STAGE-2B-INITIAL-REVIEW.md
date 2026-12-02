# Stage 2B - Initial Review (Milestone 2B.0: Baseline and Architecture Review)

Status: READ-ONLY REVIEW. No application source file, test, or candidate package was modified by this review. Implementation has not begun and must not begin until this review is presented and approved.

## Baseline verification (performed 2026-11-30)

- Candidate tree: `~/workspace/unobserved-species-dashboard/`
- Candidate ZIP: `~/workspace/unobserved-species-dashboard.zip` - MD5 `3cc25af00d46ae6cbb00d36a7f61780a` (verified), 34,913,410 bytes.
- Protected Stage 2A files verified byte-identical to their recorded MD5s:
  - `src/data.js` `1506decf99734a8d80c0064bab41ab75`
  - `src/find-a-species.js` `eadd8b52277b0e5e2443212cc66cc6fc`
  - `src/profiles.js` `9788523017eed0428a13333381b98a8a`
- Unit suite run in place with `TCUS_GEOMETRY_MASTER=/home/hatch/workspace/twin-cities-unobserved-species/data/counties.json`: **238 passed, 0 failed, 0 skipped** - the recorded baseline state, reproduced exactly.
- The tree reviewed includes Stage 2A Phase 2 (navigation repair, compact masthead, Home-only dashboard, daypart theme modifiers, page-size selector, weather outlook), the masthead animal focal fix, and the mobile Option A map strip + collapsible pills stack.

## Baseline preservation (the only writes this review made)

- Immutable baseline archive: `~/workspace/unobserved-species-stage2a-final-baseline.zip` - a byte-for-byte copy of the candidate ZIP, MD5 verified `3cc25af00d46ae6cbb00d36a7f61780a`.
- Stage 2B working copy: `~/workspace/unobserved-species-dashboard-2b/` - a full copy of the candidate tree. All future 2B implementation happens there. The candidate tree stays untouched.
- Working-copy checksum manifest at creation (must match at implementation start; any drift is a stop condition):

| File | MD5 |
|---|---|
| src/app.js | f5708778d97e7a94c7e9e5604252f1bb |
| src/data.js | 1506decf99734a8d80c0064bab41ab75 |
| src/features.js | c5de7d2b936bc8900f02dabf2ac46766 |
| src/find-a-species.js | eadd8b52277b0e5e2443212cc66cc6fc |
| src/geo-map.js | 5dd748150452cc0d2e0279844d6930d1 |
| src/layout.js | dd006e0bf6e7b4480be3669ab64c4512 |
| src/profiles.js | 9788523017eed0428a13333381b98a8a |
| src/seasonal-theme.js | 2e0f366ecaf2b5306f17d21bfbfaedb9 |
| src/shell.js | 8fa0eb6de698644a7b4c6715b0da1a0b |
| src/theme-manifest.js | e8f4a83e2b6d76f12da76e7000d8cdd8 |
| src/weather-outlook.js | 0a018f9d898fbebf690fd2ddf9dc1851 |
| src/weather-pills.js | 7968d460c601c47939d59234c5980964 |
| index.html | 41b89692c7b6d8a8b9f48fbd050f6e96 |
| styles.css | 3c1dcfbc97a29747f3b82ed539289cf5 |

---

## 1. Interpretation of the complete directive

Stage 2B has three parts that share one data foundation but must stay conceptually separate, per the governing principle: *expand the site's documented biodiversity knowledge without weakening the distinction between observation, independent occurrence evidence, ecological relationship, and current findability.*

**Part I - Presentation refinements (directive §§3-6).** A bounded UI milestone on the shipped Stage 2A interface:
- The species-list tab bar becomes four equal-width tabs in the order Unobserved / Speculative / Recently Found / Targets, with Unobserved the default. (In the shipped app these are the Home page's sub-views: today the tab bar carries only Recently observed and Targets buttons, and the Unobserved list is the Home page's default content with no tab button of its own. Recently Found is the existing Recently Observed tab renamed - a label change, not a semantics change.)
- Targets become cross-category: a Speculative species can be starred into Targets and keeps its Speculative identity, evidence pills, and evidence access there; removing a Target never affects source-category membership.
- The header navigation label "Discover" is renamed back to "Find a Species" (label only; feature id `find-a-species` unchanged).
- The season card and weather card (today two blocks inside one `#hero-panel` aside on the Home dashboard) are consolidated into one coordinated card, adding a local, curated weather-condition illustration chosen from the weather data the app already loads. No new weather API fields or requests.

**Part II - Independent Occurrence Qualification and Speculative (§§7-13).** A second, independent qualification pathway alongside the untouched iNaturalist pathway (≥3 area RG observations + Global personal-observation exclusion). Species with 0, 1, or 2 area RG observations may enter a separate Speculative list only when independent evidence meets a three-class standard: **A** confirmed documented occurrence, **B** historical occurrence with uncertain current persistence, **C** supporting-only evidence, which never qualifies a species alone. GBIF is the initial general-purpose aggregation source; specialist/primary sources join where reliably and lawfully obtainable from a static site (feasibility is assessed honestly in §6 of this review - several are fixture/manual-curation only in this stage). Every record carries full provenance; deduplication is conservative (the same specimen exposed by two portals is one record; uncertain duplicates stay separate and flagged; fields are never manufactured or borrowed). Geographic qualification is strict: county-level claims require coordinates or an authoritative locality resolution, uncertainty is preserved, and nothing is inferred. Recency, persistence, and findability are separate concepts; undated records stay undated; there is no global year cutoff and no opaque numeric confidence score. The Speculative UX is data-driven pills (source, record type, temporal status, geographic precision, iNat RG count) plus a detailed evidence page per species.

**Part III - Find a Species integration (§15).** Speculative candidates may enter the Day and Night top-five lists under a hard cap of one per list, as a maximum and never a quota, composed with the existing ordinal Method A ranking and the max-two-per-Class diversity cap, without inflating any iNaturalist metric, clearly labeled, with evidence access. Historical-only evidence does not by itself make a candidate suitable.

**Part IV - Host-relationship infrastructure (§§16-18).** Data infrastructure only, for Stage 2C: iNaturalist Host ID annotations extracted only from Research Grade observations; Observation Fields as a separate evidence channel without an automatic RG restriction; specialist databases and literature with citations; relationship classifications that keep observed association, documented host relationship, host specificity/breadth, evidence strength, scope, and conflicts distinct and visible. Co-occurrence alone is never evidence; host evidence never substitutes for geographic occurrence evidence. No Associates UI, ranking, or workflow is built in 2B.

**How the parts interact.** Parts II and IV share the new evidence layer (occurrence records, provenance, taxon identity resolution) but write to different stores with different semantics: occurrence evidence qualifies geography; relationship evidence describes ecology. Part III consumes Part II's qualification output read-only. Part I is independently testable and ships first (milestone 2B.1) because the Speculative tab and cross-category Targets are the visible surface Parts II-IV plug into.

**Explicitly out of scope** (directive §§2, 22, 23): Stage 2C Associates mode in any form (no mode, ranking, cards, or UI); Local/Global observation scope and any toggle (deferred to milestone 2C-0 - see Decision 1 in §8); Stage 3 onboarding, profile creation/switching, Travel Sites, nationwide geometry, GIS layers; any GitHub commit, push, or deployment without separate authorization; any change to Stage 1 sync semantics or to the iNaturalist pathway's definitions.

**Two owner decisions received during this review** are recorded as resolved in §8 (Decision 1: Global exclusion preserved everywhere, including Speculative; Decision 2: a narrow, bounded exception to find-a-species.js protection for §15 only). They are incorporated throughout this document, not left as open questions.

---

## 2. Exact files and modules expected to change or be added

Architecture as inspected (Stage 2A shipped state): a generic feature registry (`src/features.js`) declares features with surfaces (`tab` / `pill`), entry points (label + owned view ids), and dependencies; the generic shell (`src/shell.js`) discovers entry points and views via `data-feature-entry` / `data-feature-view` attributes and owns activation via `activationVisibility` / `applyActivation`; the layout layer (`src/layout.js`) persists per-feature enable/order/settings under `tcus-layout-v1` and normalizes the four primary pages' relative order; `src/app.js` wires everything, renders all views, and owns the sync UI, weather, season, targets, and the species detail dialog; `src/data.js` owns all iNaturalist retrieval, checkpointing, the IndexedDB cache (`twin-cities-unobserved`, single `cache` store, version 1), and profile/layout/find-cache persistence; `src/find-a-species.js` is a pure ranking/evidence module with its own cache contract; presentation theming lives in `src/theme-manifest.js` / `src/seasonal-theme.js`; the Home map card is rendered by pure `src/geo-map.js`; weather summary logic is in `src/weather-outlook.js` / `src/weather-pills.js`.

### New modules (all additive; no existing contract changes)

| New file | Responsibility |
|---|---|
| `src/occurrence-sources.js` | Source adapters: GBIF occurrence search/facets and species match; per-source fetch with the app's retry/spacing discipline; source availability state (ok / unavailable / failed) kept distinct from empty results. No DOM, no storage. |
| `src/occurrence-model.js` | Pure occurrence-record normalization into the §3 schema, conservative deduplication, geographic assignment against the active profile's counties (using the existing county geometry asset for point-in-polygon checks), and per-record evidence classification inputs. Pure and fixture-testable. |
| `src/qualification.js` | Pure qualification engine: iNaturalist pathway (read-only view of the existing pool data) + Independent pathway (evidence classes A/B/C, per-species aggregation, Speculative membership), pill derivation, and the evidence-page view model. No network, no storage. |
| `src/evidence-store.js` | Persistence for occurrence records, qualification results, and host-relationship evidence in a NEW IndexedDB database (see §3), with freshness/provenance metadata and incremental-refresh bookkeeping. Deliberately separate from `src/data.js`'s cache so Stage 1 storage is untouched. |
| `src/host-evidence.js` | Host-relationship extraction and model: Host ID annotation extraction from RG observation payloads, Observation Fields channel, specialist/literature record shapes, relationship classification and conflict representation. Pure extraction + model; fetching reuses `src/data.js`'s `apiGet` discipline via the app layer. |
| `assets/weather-illustrations/` (new folder, local files) | Curated condition illustrations for §6, plus a neutral fallback. Local only; no remote fetch. Exact asset set is a 2B.1 deliverable (see open item O-4 in §8). |
| New test files | See §7. |

### Existing files expected to change

| File | Expected change | Milestone |
|---|---|---|
| `src/features.js` | Register one new feature, `speculative-species` (surface `tab`, own view `speculative-view`, dependencies user-profile / geographic-profile / session + a new declared dependency name for the evidence provider, added to `FEATURE_DEPENDENCIES`); rename the `recently-observed` entry label to "Recently Found"; rename the `find-a-species` entry label "Discover" → "Find a Species". Registry-order placement of the new feature determines default tab order (see the layout caveat below). | 2B.1 |
| `src/layout.js` | Only if required by the layout caveat below: a normalization rule so the new tab feature is enabled and correctly ordered for existing saved layouts. No key, version, or shape change proposed. | 2B.1 |
| `index.html` | Tab bar: four equal-width tab buttons (Unobserved, Speculative, Recently Found, Targets) in `nav.tabs`; new `<section id="speculative-view">`; season/weather consolidation markup inside `#hero-panel`; illustration `<img>` slot in the consolidated card. Header nav label text comes from the registry at runtime, but the static fallback text in the nav buttons should match ("Find a Species"). | 2B.1 |
| `styles.css` | Equal-width tab bar; Speculative row/pill styles reusing existing pill vocabulary; evidence detail styles; consolidated season/weather card chrome; illustration sizing. No token changes (dynamic theme tokens already runtime-resolved). | 2B.1 / 2B.3 |
| `src/app.js` | The integration point, as in every prior stage: tab activation for the new view; Speculative list rendering (own renderer reusing `speciesRow`-style markup with evidence pills); evidence detail rendering inside the existing `<dialog id="detail-dialog">` (extended, not replaced - see §8 item D-2); cross-category Targets rendering and star handling for non-pool species; Find integration glue (pass the speculative candidate set into `buildModeLists`); evidence refresh orchestration alongside (never inside) the Stage 1 sync; weather illustration selection from the existing outlook kind. | 2B.1-2B.4 |
| `src/find-a-species.js` | **Only** the bounded §15 change authorized by Decision 2 (§8): accept an optional speculative candidate set and apply the max-one cap during list construction. Smallest surface identified in §5. No other change. | 2B.3 |
| `src/weather-outlook.js` | Possibly no change: the consolidated card consumes the existing outlook result (`{status, sentence, kind}`) and the existing `wxKindIcon` mapping in app.js. Change only if the illustration selection needs kinds the outlook does not emit (e.g. a clear/fair kind when `kind` is null) - and then only an additive exported helper, no behavior change. | 2B.1 |
| `tests/*` (existing) | Extended where behavior legitimately changes (header-navigation label, tab composition); never weakened. New pins carry in-file reasons, per established precedent. | all |

### Files that stay untouched

- `src/data.js` - **untouched.** Stage 1 retrieval, checkpointing, cache, and profile/layout persistence keep their exact current behavior. All new persistence goes through the new `src/evidence-store.js` and a separate IndexedDB database; all new network access goes through new source modules. (The 1-2 RG candidate signal the Speculative pathway needs is obtained by the new evidence layer's own bounded iNaturalist species_counts queries, not by altering the sync - see §6.)
- `src/profiles.js` - untouched. The active geographic profile already exposes the county list (name, state, iNaturalist place_id) the evidence layer needs; GBIF geography is derived from county names/states plus the existing geometry asset (see §6).
- `src/shell.js` - untouched. The shell is generic over `data-feature-entry` elements; a new tab feature needs no shell change. (One verification task for 2B.1, not a change: the Unobserved tab button inside `nav.tabs` would be a second element carrying `data-feature-entry="unobserved-species"` alongside the header Home button. The shell's activation functions operate on all matching elements, so this is expected to work; it must be proven by test before the markup ships - see §8 item D-1.)
- `src/geo-map.js`, `src/theme-manifest.js`, `src/seasonal-theme.js`, `src/weather-pills.js` - untouched. The Map page, themes, and weather pill helpers are not in 2B scope.
- All `data/` assets (`config.json`, `county-geometry.json`, `county_colors.json`, `mou-status.json`, `counties.csv`) - untouched. The evidence layer reads county geometry read-only for point-in-polygon assignment.
- The candidate ZIP and the baseline archive - untouched; 2B produces its own candidate from the working copy at 2B.5.

### Layout caveat (material, found in inspection)

`validateLayout()` in `src/layout.js` appends registered features that are missing from a saved layout as **disabled** ("a stored layout never gains a visible feature the user has not seen configured"). Consequence: registering `speculative-species` alone would leave the Speculative tab invisible for every existing installation, including the owner's. The default layout (fresh installs) derives from registry order and is unaffected. 2B.1 must therefore include an explicit, minimal layout treatment for the new tab feature - the natural precedent is the Phase 2 primary-page normalization: a rule inside `validateLayout()` that enables and positions the four tab features (Unobserved, Speculative, Recently Found, Targets) in their approved relative order within the tab container's positions, preserving all other entries. This changes no storage key, version, or shape. It is listed here so the approval of this review covers it knowingly; if the owner prefers a different mechanism, that is a 2B.1 decision (see §8 item D-3).

---

## 3. Data model

### 3.1 Stable taxon identity across iNaturalist and GBIF

The two taxonomies are different namespaces and both use bare integers, so identity must be namespaced everywhere in new storage:

- `taxonRef`: `{ namespace: 'inaturalist' | 'gbif', id: number }`.
- A **canonical species record** (the unit Speculative membership, Targets, and Find all reference) is keyed by a composite `speciesKey` string: `inat:<id>` when an iNaturalist species-level taxon id is known, else `gbif:<speciesKey>`. The record carries both refs when both are known, plus the scientific name and the GBIF accepted-name resolution (below). This prevents the real collision risk between an iNaturalist taxon id and an unrelated GBIF speciesKey with the same integer value.
- **GBIF resolution:** names are resolved through the GBIF species match API (`/v1/species/match`), which returns a usageKey, matchType (EXACT / FUZZY / HIGHERRANK / NONE), confidence, and - for synonyms - the accepted usageKey. Rules: only EXACT or high-confidence matches with rank SPECIES (or an infraspecies whose accepted species is returned) create a GBIF ref; FUZZY matches below the confidence threshold and HIGHERRANK matches are stored as *unresolved* and never silently treated as the species (mirroring the Stage 2A taxonomic correction's fail-safe: explicit parent/accepted relationships only, never name-string inference). Synonymy is preserved as data: `submittedName` (as the source gave it), `gbifUsageKey`, `gbifAcceptedUsageKey`, `gbifScientificName`, `matchType`, `matchConfidence`.
- **iNaturalist resolution:** where a GBIF-evidenced species needs an iNaturalist identity (to compute its area RG count of 0/1/2 and to key Targets/Find), the app queries the iNaturalist taxa endpoint by scientific name (accepted GBIF name first, then the submitted name) and accepts only an exact species-rank name match. Failure to resolve is a stored state (`inatTaxonId: null`), not an error: a species can be Speculative with no iNaturalist taxon page match, and its iNat RG count is then 0 by construction (no taxon, no observations) - recorded as `inatRgCount: 0, inatRgCountBasis: 'no-taxon-match'` so the distinction from a counted 0 stays auditable.
- The existing Stage 2A species-resolution layer in `src/data.js` (`resolveSpeciesParentId`, ancestor-based, fail-safe) is not modified or reused for GBIF data; the evidence layer implements the same *principles* against GBIF's accepted-key relationships in `src/occurrence-model.js`.

### 3.2 Occurrence record schema

One record per underlying documented occurrence (post-deduplication), stored per geographic profile. Fields, mapped to the directive §10 list; every field is nullable and null means "the source did not supply it" - never backfilled from another record or source:

```
{
  recordId: string,            // stable local id: hash of (sourceId, sourceRecordId) or (sourceId, gbifKey)
  speciesKey: string,          // canonical species (§3.1)
  source: {
    sourceId: string,          // 'gbif' | specialist source ids as added
    sourceName: string,        // display name
    datasetName: string|null,  // contributing dataset title
    datasetKey: string|null,   // GBIF dataset UUID where applicable
    sourceRecordId: string,    // GBIF occurrence key / source's own id
    sourceUrl: string|null,    // direct link to the original record
    retrievedAt: string,       // ISO timestamp of retrieval
    license: string|null       // record/dataset license as supplied
  },
  identification: {
    submittedName: string,     // original scientific identification, verbatim
    submittedTaxonRef: {...}|null,
    acceptedName: string|null, // canonical resolution, stored separately (§3.1)
    identifiedBy: string|null,
    verificationStatus: string|null  // source-supplied verification/identification info
  },
  basisOfRecord: string,       // PRESERVED_SPECIMEN | HUMAN_OBSERVATION | MACHINE_OBSERVATION |
                               // LITERATURE | MATERIAL_SAMPLE | UNKNOWN (source vocabulary preserved verbatim in rawBasisOfRecord)
  recordType: 'specimen'|'observation'|'survey'|'published'|'unknown',  // derived for pills, derivation rule documented
  event: {
    date: string|null,         // ISO date as supplied; null when undated - never invented
    datePrecision: 'day'|'month'|'year'|'range'|'unknown',
    year: number|null
  },
  geography: {
    decimalLatitude: number|null, decimalLongitude: number|null,
    coordinateUncertaintyInMeters: number|null,
    verbatimLocality: string|null,
    countyAssignment: { countyKey: string, basis: 'coordinates'|'authoritative-locality' } | null,
    assignmentState: 'assigned'|'outside-area'|'unresolved',   // unresolved is preserved, never forced
    precisionClass: 'exact-locality'|'county-level'|'broader-regional'  // for pills; regional never supports a county claim
  },
  quality: {
    sourceFlags: string[],     // e.g. GBIF issues[] verbatim
    expertVerified: boolean|null
  },
  dedupe: {
    dedupeGroupId: string|null,   // set when records were reconciled as the same underlying occurrence
    duplicateState: 'unique'|'reconciled-duplicate'|'possible-duplicate-unresolved',
    specimenFingerprint: string|null  // institutionCode+collectionCode+catalogNumber+eventDate hash where supplied
  },
  raw: object                  // the source record as received, for audit (size-bounded; see §6 storage note)
}
```

Deduplication (directive §10): two records are reconciled into one **only** on a strong specimen fingerprint (same institution + collection + catalog number, or the same GBIF key exposed through two portals, i.e. same underlying `gbifID`). The surviving record retains all contributing source references in a `contributingSources[]` list, so provenance is never lost and the evidence count is never inflated. Anything weaker (same species, similar locality/date, no catalog identity) is marked `possible-duplicate-unresolved`, both records are kept, and the evidence assessment text (§13 of the directive) discloses the unresolved pair. Merging is never silent: reconciliation decisions are computed deterministically from stored fields and can be re-derived and audited.

### 3.3 Qualification model

Per species, per geographic profile, computed by `src/qualification.js` from (a) the existing iNaturalist sync outputs and (b) stored occurrence records:

```
{
  speciesKey, inatTaxonId: number|null, gbifSpeciesKey: number|null,
  scientificName, commonName: string|null, category, className,
  inatRgCount: number,               // 0, 1, 2, or >=3 (exact count retained)
  globalObserved: boolean,           // from the existing Global exclusion set - the same set the pool uses
  inatPathway: 'unobserved'|'excluded-observed'|'below-threshold',
  independentEvidence: {
    class: 'A'|'B'|'C'|'none',       // highest class attained; per-record classes retained underneath
    qualifyingRecordIds: string[],   // records that establish class A or B
    supportingRecordIds: string[],   // class C context records
    temporalStatus: 'recent'|'historical'|'date-uncertain'|'mixed',
    mostRecentDatedRecord: string|null,
    countiesWithEvidence: string[]   // county keys with assigned records only
  },
  speculative: boolean,              // derived: inatRgCount < 3 AND NOT globalObserved AND class A or B
  findability: {                     // kept distinct from qualification, per directive §11
    recentPersistenceEvidence: boolean,
    basis: string                    // explainable text inputs, never a numeric score
  },
  computedAt, evidenceRetrievedAt    // freshness, per source
}
```

Evidence classification rules (directive §8), implemented as explicit, fixture-tested rules over stored record fields - not a score:
- **Class A** requires at least one record that is (i) assigned to a county inside the configured area (`assignmentState: 'assigned'`), (ii) of a qualifying kind: preserved specimen with usable locality, published specimen record, vetted survey record, expert-verified observation with adequate locality/identification, or a specialist-database record with a traceable underlying record - as expressed by `basisOfRecord` + `recordType` + `expertVerified` + dataset provenance, and (iii) not carrying disqualifying source flags (e.g. GBIF `TAXON_ID_NOT_FOUND` / fuzzy-only identification, or coordinate issues that invalidate the locality). One exceptionally well-documented specimen can qualify alone; there is no minimum record count.
- **Class B** is Class-A-quality evidence whose temporal context does not establish current persistence: all qualifying records are historical for the organism's biology/generation time and habitat context, or undated. Because the directive forbids a universal age cutoff, the A/B boundary is expressed as a documented, per-category rule set (taxon-group-aware recency windows, stored as data with rationale, defaulting conservatively to B when persistence cannot be supported) - flagged as open item O-2 in §8 because the exact rule set needs owner approval before 2B.3.
- **Class C** is everything else that is suggestive but not occurrence-establishing: range maps, unsourced lists, unverified identifications, suitability-only material, records whose geography is `broader-regional` or `unresolved`. Class C records are stored and displayed as context; they never qualify a species and never raise another record's class.
- **Global exclusion gate (Decision 1):** `speculative` is false for any species in the Global observed set, regardless of evidence class - the same exclusion set the Unobserved pool uses, applied identically.

Speculative membership is therefore a *derived view* over stored qualification records, recomputed when either input changes (iNaturalist sync refresh, evidence refresh). No duplicate membership is possible by construction: `inatPathway: 'unobserved'` (≥3 RG, not globally observed) and `speculative: true` (≤2 RG) are mutually exclusive on `inatRgCount`, and a unit test pins the invariant over fixtures.

### 3.4 Targets extension

Today `tcus-targets-v1` stores a bare JSON array of numeric iNaturalist taxon ids, and `selectedSpecies()` in app.js resolves them **only against `data.pool`** - a Speculative species is by definition not in the pool, so today it could be starred but would never render in Targets. The extension:

- **Storage:** `tcus-targets-v1` keeps its key and remains a JSON array. Existing entries (bare numbers) are interpreted as `inat:<n>` - zero migration, full backward compatibility (see §4). New entries added from Speculative are stored as namespaced strings (`inat:<id>` when an iNaturalist id is known, else `gbif:<speciesKey>`). The reader normalizes both forms into a Set of `speciesKey` strings. This is a reader-side widening of an existing key's value domain, not a new key or version - and it is called out here explicitly because it touches a Stage 2A storage contract (see §8 item D-4 for the one question it raises).
- **Rendering:** Targets resolves each key against the union of the pool and the Speculative qualification set. A Speculative target renders with its Speculative card (identity pill + evidence pills + evidence access), an Unobserved target with the existing card. Removing a Target deletes only the key; qualification and category membership are untouched (they are derived, never stored in Targets).
- **Snapshots:** to render a target whose species is temporarily absent from both datasets (e.g. evidence refresh pending), Targets stores no snapshot in 2B - the row renders only when its species resolves, and the target count reflects stored keys. (If the owner wants orphaned targets to render with names, a minimal snapshot field is the alternative; flagged in §8 item D-4.)

### 3.5 Host-relationship model

Stored separately from occurrence records (different semantics; a relationship is not an occurrence). Channels are never pooled:

```
{
  relationshipId: string,
  associateRef: taxonRef,            // the organism (e.g. leaf miner, gall former, parasite)
  hostRef: taxonRef,                 // the host organism
  channel: 'inat-host-id'|'inat-observation-field'|'specialist-database'|'literature',
  classification:
    'observed-association'           // recorded on one particular observation
    | 'documented-host-relationship' // a source asserts the relationship generally
    | 'host-specificity-claim',      // a source asserts specificity/breadth - carries breadth detail
  breadth: 'single-host'|'few-hosts'|'broad'|'unknown'|null,   // only for specificity claims / documented relationships
  evidence: {
    sourceName, sourceRecordId: string|null, sourceUrl: string|null,
    citation: string|null,           // literature: full citation; database: dataset + retrieval date
    observationId: number|null,      // inat channels: the source observation
    fieldName: string|null, fieldValue: string|null,  // observation-field channel, verbatim
    qualityGrade: string|null,       // inat channels: the observation's grade (Host ID channel: 'research' only)
    strength: 'direct'|'reported'|'uncertain'
  },
  scope: { geographicScope: string|null, taxonomicScope: string|null },
  conflict: { state: 'none'|'conflicting'|'questionable', note: string|null, conflictingIds: string[] },
  retrievedAt: string
}
```

Rules enforced by the model: a relationship record requires an explicit annotation, structured field, specialist source, or literature support - there is no code path that creates one from co-occurrence (the sync's per-county co-occurrence data is never read by `src/host-evidence.js`); an `inat-host-id` record can only be created from an observation whose `quality_grade` is `research`; observation-field records carry their grade as data rather than being filtered by it; conflicts are first-class stored state and are rendered as conflicts, never resolved by recency or source prestige; a relationship record contains no geographic-occurrence claim and the qualification engine never reads the relationship store (host evidence cannot qualify a species for Speculative - that requires §3.2 occurrence records).

### 3.6 Storage design

- **New IndexedDB database** `twin-cities-unobserved-evidence` (version 1), stores: `occurrence-records` (keyPath `recordId`, index on `speciesKey`), `qualification` (keyPath `speciesKey` + profile id composite), `relationships` (keyPath `relationshipId`, index on `associateRef`), `source-state` (per-source, per-profile freshness: last retrieval, last success, availability state, request counts). A separate database - rather than a version bump of the existing `twin-cities-unobserved` DB - guarantees the Stage 1 cache/checkpoint code paths cannot be affected by 2B storage failures, and a 2B storage failure degrades Speculative to its unavailable state without touching Unobserved.
- **No new localStorage keys**, except none at all: tab/page-size/etc. state stays as-is; evidence data is too large for localStorage and belongs in IndexedDB.
- **Size discipline:** occurrence records for a 35-county area are bounded by the candidate strategy in §6 (evidence is fetched per candidate species, not for every GBIF record in the area). The `raw` field is stored truncated to the fields the schema consumes plus ids - full raw payloads are not retained, to keep the database proportionate; the source URL and ids always allow re-retrieval. (If full-raw retention is preferred for audit, that is a storage-size trade-off for the owner - §8 item O-5.)

---

## 4. Migration and preservation of existing Stage 2A state

**No migration of existing state is required, and none is proposed.** Item by item, against the shipped storage contracts:

- **Saved Targets (`tcus-targets-v1`):** preserved exactly. The 2B reader accepts both the existing bare-number form and the new namespaced-string form (§3.4); existing targets resolve against the pool exactly as today. Nothing is rewritten on load; the file is only rewritten when the user next stars/unstars, at which point entries are written in normalized namespaced form (values equivalent, ids unchanged). A fixture test with a Stage 2A-format targets file pins this.
- **Layout (`tcus-layout-v1`):** key, version, and shape unchanged. The one behavioral interaction is the §2 layout caveat: newly registered features are appended disabled by `validateLayout()`. The proposed 2B.1 normalization (approved-order tab features enabled within their container positions) operates inside the existing validation function and preserves every other entry's relative order, exactly as the Phase 2 primary-page normalization did. Existing saved layouts keep working; the four primary pages' approved order is untouched.
- **Theme (`tcus-theme`, `tcus-bg-override`, `tcus-zoom`):** untouched. 2B adds no theme state. The consolidated season/weather card consumes the same runtime tokens.
- **Data cache and checkpoints (IndexedDB `twin-cities-unobserved`, `tcus-data-v1`, `tcus-checkpoint-v1`, `tcus-find-v1`, `tcus-profiles-v1`):** untouched, in the existing database, under the existing code. The Find ranking cache gains a new input (the speculative candidate set) in 2B.3 - handled by including a speculative-set fingerprint (hash of the qualified speculative speciesKeys + their classes) in the cache record's stored metadata and treating a fingerprint mismatch as stale, rather than changing the cache key format or the 6-hour / same-Chicago-day freshness rule. Existing cached rankings without a fingerprint are treated as stale once (they predate the feature) and recomputed; no user-visible state is lost because the cache is disposable by design.
- **Blank installs:** unchanged behavior. On a blank installation nothing in 2B runs: no evidence fetches, no evidence database creation, no storage writes - the evidence layer initializes only when a populated profile context exists, exactly as the seasonal theme module does today. The Speculative feature declares the same context dependencies as other data features, so the shell's missing-dependency gating keeps it unpresented on blank installs. A blank-slate test (only onboarding renders, zero storage writes, no Twin Cities defaults) is in the acceptance plan (§7).
- **Rollback:** because 2B writes only to its own new database plus the widened Targets value domain, reverting to the Stage 2A baseline is clean: Stage 2A code reads namespaced Targets entries it doesn't recognize as non-matching ids (they simply don't resolve against the pool - no crash, and bare-number entries are unaffected). This property is worth stating plainly: deploying 2B and later reverting does not corrupt Stage 2A state. (Verified by reading the Stage 2A `toggleStar`/`selectedSpecies` code paths during this review: unknown ids are inert.)

---

## 5. Find a Species: the max-one-Speculative cap design

### How the shipped pipeline works (inspected)

`buildModeLists(pool, {targets, weather, singleCounty, mode, now})` in `src/find-a-species.js` builds each mode's list independently: filter the pool by `activityModes(species)` for the mode → `rankCandidates()` (pure ordinal Method A sort: current-month county breadth, then recent activity, then historical current-month strength, then area count, then name) → `applyDiversity(ranked, {limit: 5, perClass: 2})` (a single in-order walk taking a species only while its Class has <2 representatives) → per-candidate weather evaluation. Lists are cached per (user, geographic profile) with a 6-hour / same-America/Chicago-day freshness rule.

### Where the cap applies

The cap is a **selection-stage constraint inside `buildModeLists`' per-mode build**, not a ranking change:

1. The standard pipeline runs exactly as today on the Unobserved pool alone, producing the ranked list and the diversity-selected top five. When no suitable Speculative candidate exists, the output is byte-for-byte the current behavior (pinned by regression fixtures - see below).
2. Speculative candidates arrive as a separate, pre-ranked input: each carries its own Method-A-comparable factors computed **only from its iNaturalist data** (its 0/1/2 RG observations give it breadth/recent/strength factors on the same definitions; its independent evidence contributes nothing to these factors, so external records cannot inflate iNaturalist metrics, per directive §15). Suitability (below) is evaluated in `src/qualification.js`, not in the Find module.
3. Merge rule: the best-ranked suitable Speculative candidate is considered for insertion into the top five **only if** it would displace the fifth standard candidate under the same ordinal factor comparison, AND the Class cap remains satisfiable (its Class must have <2 representatives in the resulting five, counting itself). If inserted, exactly one standard candidate (the lowest-ranked selected one whose removal keeps the Class cap valid) is displaced. If the Speculative candidate's Class is already at cap, or it does not out-rank the fifth standard candidate, the list stays purely standard. The result: at most one Speculative per list, the Class cap is never violated, the other four positions are always standard candidates, and the cap behaves as a maximum, never a quota - nothing is ever forced in.
4. The inserted candidate is marked `speculative: true` with its evidence class and a reference to its qualification record; app.js renders it with a Speculative label and an evidence link opening the §13 evidence detail. Its rationale factors render identically to standard candidates (same transparent ordinal rationale), with the Speculative identification shown alongside, never instead.

### What "suitable" means operationally

A Speculative species is a Find candidate only when **all** of these hold (evaluated in the qualification layer, fixture-tested):
- Evidence class A, **or** class B with at least one record dated within a taxon-group recency window (the same conservative windows used for the A/B boundary, §3.3) - i.e. there is positive recent-persistence evidence, not merely historical occurrence. A purely historical (class B, no recent record) species is **not** suitable: historical occurrence alone does not make a strong spotlight candidate (directive §15).
- It is active in the mode being built (`activityModes` on its iNaturalist taxon data, same function as standard candidates).
- It is not globally observed (already guaranteed by qualification) and not already in the standard list (impossible by construction: disjoint `inatRgCount` ranges).

### Cache and invalidation

`buildModeLists` output shape gains an optional field per entry (`speculative`, evidence ref); `buildRankingCache` stores lists as today plus the speculative-set fingerprint (§4). `isRankingCacheFresh` is unchanged (6 hours + same Chicago day); the fingerprint check is an additional staleness condition evaluated by the caller in app.js, where the cache is read - so the Find module's freshness function itself needs no change. Weather evaluation, spotlight advancement, exploratory alternative, and fallback behavior (stale cache retained and disclosed on refresh failure) are untouched.

### The smallest change surface in `src/find-a-species.js` (Decision 2 scope)

Exactly three touch points, all inside the one file, no refactoring:
1. `buildModeLists` signature gains an optional `speculativeCandidates = []` parameter (default empty = current behavior for all existing callers and tests).
2. The per-mode `build()` gains the merge step after `applyDiversity` (a small helper, e.g. `applySpeculativeCap(top, rankedSpeculative, {limit: 5, perClass: 2})`, exported for fixture tests).
3. `buildRankingCache` records the speculative fingerprint passed in by the caller (one added field; the function already takes an options object).

`rankCandidates`, `applyDiversity`, `methodAFactors`, `evaluateCandidate`, `activityModes`, and every other export keep their current code and contracts. Binding requirements from Decision 2 are adopted verbatim as acceptance criteria: existing ranking logic and weights preserved; max one Speculative per top five; max-two-per-Class preserved; never forced; detectability/eligibility/cache/invalidation/fallback preserved; Speculative candidates clearly identified with evidence access; focused regression tests proving recommendations are unchanged when no suitable Speculative candidate qualifies; and the 2B completion report must include a precise diff summary of every change to this file with per-change justification and the regression results.

---

## 6. Source integration feasibility

The application is a static client-side site: no server, no API keys, no accounts, browser `fetch` only, CORS-dependent. Every feasibility statement below is against that constraint.

### 6.1 GBIF - feasible as the primary source, with stated limits

Verified against GBIF's published API behavior during this review:

- **Occurrence search API** (`https://api.gbif.org/v1/occurrence/search`): keyless, CORS-enabled (`Access-Control-Allow-Origin: *`), page size max 300, and a hard ceiling of 100,000 records per query (offset + limit). Suitable for per-species evidence fetches and bounded area queries. The app's existing request discipline (1,100 ms spacing precedent, retry with backoff, Retry-After honored) applies; GBIF publishes no numeric quota but returns 429 under load.
- **Facets:** the same endpoint supports `facet=speciesKey` with `facetLimit`/`facetOffset` paging - the only keyless way to enumerate species-with-counts for an area without downloading records. Facet pages are small (order 100 values per page), so enumerating an area's species is tens to low-hundreds of requests per partition (see volumes below).
- **Species match API** (`/v1/species/match`): keyless, one request per name - the taxon-resolution mechanism of §3.1. Results are cached in the evidence store by name, so each name is matched at most once per installation lifetime (plus refresh policy).
- **Downloads API: NOT available.** Occurrence downloads (the unlimited route) require a GBIF account with HTTP Basic auth. A keyless static app cannot use them, and creating an account on the user's behalf is out of scope. All 2B GBIF access is therefore search-API-only, and the 100k-per-query ceiling is a hard design constraint, handled by partitioning (per county, per basis-of-record, per taxon group) rather than by downloads.
- **Excluding iNaturalist-sourced records:** the search API's `datasetKey` filter is positive-only (there is no NOT operator in the search API). The iNaturalist Research-Grade Observations dataset is itself a GBIF dataset, so exclusion is done **client-side**: every returned record's `datasetKey` is compared against the iNaturalist RG dataset's key (to be pinned by lookup against the GBIF dataset API during 2B.2 and stored as a named constant with its source URL), and matching records are discarded from the independent-evidence set (they are the same observations the iNaturalist pathway already counts; counting them again as "independent" would be double-counting). Client-side exclusion means iNaturalist records still cost bandwidth inside mixed pages - acceptable at per-species volumes, and a second reason candidate generation (below) filters by basis of record where possible. Note the symmetric subtlety: iNaturalist *Needs ID / casual* observations also flow into other GBIF datasets in some cases; the dedupe fingerprint and the "aggregator is not independent confirmation" rule (§3.2) are the safeguards, and evidence assessment text must not describe GBIF presence alone as independent of iNaturalist without the dataset check.
- **Geographic querying:** the geographic profile stores county names/states and iNaturalist place_ids only - no GBIF-native geography. Three query shapes, in preference order: (i) `geometry` WKT polygons derived from the app's own county geometry asset (`data/county-geometry.json`, already in the app, read-only) - precise, but WKT for 35 counties is large; per-county simplified polygons or per-county bounding boxes with client-side point-in-polygon refinement against the same asset are the practical form; (ii) `stateProvince` + GBIF's interpreted `county` field - cheap, but county interpretation coverage is inconsistent, so results are treated as *candidate* geography and still verified against coordinates/locality before any county assignment (§3.2 rules); (iii) coordinate bounding boxes per county with client-side refinement (same as (i) but coarser server-side). Records without coordinates can only enter via an authoritative locality string that resolves to a county - the model stores them `unresolved` otherwise, per directive §9.
- **Licensing/attribution:** GBIF data is CC0 / CC BY / CC BY-NC per dataset; the app must (and the schema does) retain dataset name, license, and record URL per record, and the evidence page renders attribution per source (directive §13.5). GBIF's terms ask for a descriptive User-Agent/contact - browser `fetch` cannot set a User-Agent header; this limitation is noted honestly: the app identifies itself via the Referer the browser sends and keeps request volumes conservative, which is the practical compliance available to a static site.

**Candidate generation strategy (bounded, with limits stated openly).** The unconstrained set - every GBIF-recorded species in 35 metro counties, all datasets, all eras - is very large (certainly tens of thousands of species including plants, fungi, and invertebrates recorded once by a herbarium). Fetching evidence for all of them is neither bounded nor useful. The proposed strategy, in order:
1. **From the iNaturalist side first (cheapest, exact):** species with exactly 1 or 2 area RG observations are already visible in the sync's own species_counts rows - `buildPool` discards them at the ≥3 filter, but the rows exist upstream. The evidence layer runs its own light species_counts pass (same endpoints, same spacing discipline) to enumerate 1-2 RG candidates precisely. Species at 0 RG come only from step 2.
2. **From GBIF facets, evidence-shaped:** facet `speciesKey` over the area geometry, partitioned per county group, restricted server-side to evidence-bearing bases of record (`PRESERVED_SPECIMEN`, `LITERATURE`, `MATERIAL_SAMPLE`, and human observations only from non-iNaturalist datasets - the last applied client-side per above). This bounds candidates to species with at least one potentially qualifying record, rather than every recorded species.
3. **Per-species evidence fetch on demand and on schedule:** full occurrence records are fetched per candidate species (paged at 300, almost always 1 page for sub-3-RG species), classified, and stored. Species whose fetched evidence classifies as C-only are retained as C context and not re-fetched on every refresh (incremental policy: historical records are stable; refresh re-checks counts cheaply via `limit=0` before re-paging).
4. **Open limit, stated plainly:** even evidence-shaped, the Speculative list for 35 counties will plausibly number in the **thousands** of species (herbarium-rich groups especially). The directive sets no size cap and forbids arbitrary minimum record counts. Whether a multi-thousand-species Speculative list is the intended product shape - versus, say, an initial rollout scoped to specimen/literature-backed (Class A/B) species only, which is what step 2 already approximates - is raised as owner question O-1 in §8. The infrastructure proposed here supports either answer; the list-size consequence should be chosen knowingly.

**Realistic request volumes (estimates, to be measured in 2B.2 and reported against the §19 comparison requirement):**
- Stage 1 sync baseline for comparison: a full iNaturalist sync is 592 requests (measured in Stage 2A).
- Candidate enumeration: iNaturalist 1-2 RG pass ≈ 35 county requests (species_counts, paged - realistically 35-70). GBIF facet enumeration ≈ 35 counties × (species facet pages at ~100/page for evidence-shaped subsets) - order **100-400 requests**, once per evidence refresh cycle, cached thereafter.
- Per-species evidence: 1-3 requests per candidate (occurrence pages + at most one species match, cached). For an initial candidate set of, say, 3,000 species, that is 3,000-9,000 requests for a *first* full build - the dominant cost of 2B, and the reason the evidence build must be incremental, resumable, and spread over time (checkpointed like the Stage 1 sync, with its own separate checkpoint in the evidence store), rather than a blocking first-run operation. Subsequent refreshes are count-checks (1 request per species) plus re-pages only where counts changed.
- Per-user steady state after build: small - dozens of requests per refresh.

### 6.2 Specialist and primary sources - honest per-class assessment

| Source class | Feasible in 2B from a static site? | Basis |
|---|---|---|
| Museum/university collections **via GBIF** | **Yes** - this is most of GBIF's specimen content (institution/collection codes and catalog numbers are first-class GBIF fields; the dedupe fingerprint uses them). | Covered by §6.1. |
| Museum/university collections **direct portals** (e.g. iDigBio) | **Partially.** iDigBio has a public, keyless, CORS-enabled search API and is a legitimate second aggregator - but it substantially overlaps GBIF's US specimen content, so its marginal value is dedupe verification, not new evidence; and the directive warns against treating a second portal as independent confirmation. Proposed: **defer** direct-portal integration; the schema already supports a second sourceId when it is added. | Avoids double-count risk in stage one of the infrastructure. |
| Peer-reviewed literature / taxonomic revisions | **Fixture/manual-curation only.** There is no lawful, keyless, structured API that yields specimen-level occurrence claims from papers at runtime. Literature evidence enters 2B as curated records (hand-entered with full citation into a bundled JSON the qualification engine consumes like any other source), not as runtime fetching. The schema's `LITERATURE` basis and citation fields exist for exactly this. | No runtime source exists; curation is honest, fabrication would not be. |
| Government / university biodiversity surveys | **Mostly via GBIF** (many such surveys publish as GBIF datasets - identifiable by dataset and usable immediately). Direct agency portals are heterogeneous, often non-CORS or download-only: **fixture/curation only** beyond GBIF in this stage. State heritage-program data in particular is frequently access-restricted and sometimes sensitive-species-redacted; do not scrape. | Licensing and access constraints, directive §10. |
| Specialist taxon databases (e.g. moth host/occurrence resources such as HOSTS, BugGuide, MPG) | **Fixture/curation only in 2B.** These are HTML resources without stable keyless occurrence APIs; some prohibit automated access. They are, however, prime sources for the **host-relationship** channel (§6.3) as curated citations. Runtime scraping is rejected on terms/reliability grounds. | Terms of use + no API. |
| Expert-verified photographic records (e.g. BugGuide, OdonataCentral-type resources) | **Via iNaturalist/GBIF only** in 2B (their content that flows into those aggregators, with provenance intact). Direct integration deferred for the same reasons as specialist databases. | - |

Summary: in 2B, **GBIF is the only runtime-fetched independent occurrence source.** Everything else is either reached through GBIF or enters as curated fixture-grade records with full citations. The data model is source-general from day one, so adding a runtime source later is an adapter, not a redesign. This is a narrower reading of directive §10's "support specialist and primary sources where their data can be obtained reliably and lawfully" than a maximal one - it is the honest consequence of the static-site constraint, and it is flagged here for owner acknowledgment (not as a conflict: the directive's own qualifier, "where their data can be obtained reliably and lawfully", is what produces this outcome).

### 6.3 iNaturalist Host ID and Observation Fields - feasibility and cost

- The observations API returns observation fields (`ofvs`) and annotations on observation payloads; the species_counts endpoints the sync is built on do **not** carry them. Nothing in the current codebase reads `ofvs` or annotations (verified by inspection) - this channel is greenfield.
- **Host ID annotations:** "Host ID" on iNaturalist exists as an observation field (a taxon-valued field observers fill on the observation) - the extraction reads `ofvs` entries whose field name/id matches the Host ID field (the exact field id to be pinned during 2B.4 against the live field registry, and stored as a named constant). Only observations with `quality_grade=research` produce `inat-host-id` records (directive §16).
- **Observation Fields channel:** all other structured fields are captured as their own channel with field identity, value, source observation, and the observation's quality grade stored as data - the RG restriction is not imposed on this channel (directive §16).
- **Cost reality:** field data requires observation-level payloads. The sync's 45-day observation scan already retrieves full observation payloads for recent area observations - Host ID / field extraction from *that* stream is free (zero added requests) but covers only recent observations. Historical depth requires per-species observation queries (`observations?taxon_id=…&quality_grade=research&per_page=200`, paged), which across a 4,208-species pool is thousands of requests for full coverage. Proposed 2B scope: (i) opportunistic extraction from observations the app already fetches (45-day scan + recent finds), (ii) targeted extraction for species that enter the Speculative/Find pipeline, (iii) the store and classification model complete, so coverage grows incrementally. Full-pool historical host extraction is **not** proposed for 2B; it is a volume decision the owner should make knowingly (question O-3, §8).
- Specialist/literature host evidence (§17) enters as curated records with citations, per §6.2 - the relationship schema (§3.5) treats curated and extracted records identically apart from `channel`.

---

## 7. Test and acceptance plan

### Regression gates (every milestone, non-negotiable)

- Full existing unit suite: **238 tests** at baseline - all must pass; count may only grow. Run with `TCUS_GEOMETRY_MASTER` set so the geometry provenance test runs (0 skipped is part of the gate, as in Stage 2A practice).
- Full existing browser suite: **123 checks** at baseline - all must pass, under the established pinned-Chrome harness safeguards (local-only network, stubbed services).
- Protected-file integrity at every milestone: `src/data.js`, `src/profiles.js`, `src/shell.js`, `src/geo-map.js`, `src/theme-manifest.js`, `src/seasonal-theme.js` byte-identical to the §0 manifest; `src/find-a-species.js` byte-identical until 2B.3, thereafter differing only within the Decision 2 surface, with the diff published in the completion report.
- Blank-slate gate: blank install renders only onboarding, performs zero storage writes (including no evidence-database creation), and shows no Twin Cities defaults - as a unit test and a browser record, per Stage 2A precedent.
- Stage 2A behavior pins that 2B legitimately supersedes (header-navigation label test for "Discover", tab-composition records) are updated with the reason recorded in-file, following the established precedent - never silently edited.

### New fixture suites, mapped to directive §20

| Directive §20 area | New test file(s) | Fixture content |
|---|---|---|
| Occurrence qualification (0/1/2 RG + evidence; ≥3 RG pathway; <3 without evidence ineligible; historical; recent; undated) | `tests/qualification.test.mjs` | Hand-built qualification inputs per case, incl. Decision 1's Global-exclusion gate (a globally observed species with Class A evidence must NOT be Speculative) and the Unobserved/Speculative disjointness invariant |
| Partial GBIF records; missing coordinates; uncertain county; conflicting identifications; synonyms/accepted changes; duplicates across aggregators; unresolved duplicates; outside-area records | `tests/occurrence-model.test.mjs` | Recorded-shape GBIF payload fixtures (sanitized, committed as JSON under `tests/fixtures/`), incl. same-specimen-two-portals (reconciled, one record, both sources retained) and near-duplicate (kept separate, flagged) pairs |
| Source failures and unavailable data | `tests/gbif-source.test.mjs` | Adapter against stubbed fetch: HTTP errors, 429 with Retry-After, malformed payloads → source state `unavailable`/`failed`, never an empty evidence set; iNaturalist-dataset exclusion applied client-side |
| Category and Target behavior (no duplicates; Recently Found semantics; Speculative targetable; mixed Targets; pills/identity persist; removal keeps category; personal-observation updates) | `tests/targets-cross-category.test.mjs` + browser records | Includes a Stage 2A-format `tcus-targets-v1` fixture (bare numeric ids) proving zero-migration compatibility, and reload/sync persistence checks in the browser suite |
| Find a Species (Day ≤1 Speculative; Night ≤1; no forced candidate; Class cap intact; metrics not inflated; evidence accessible; cache behavior) | `tests/find-speculative-cap.test.mjs` | Ranked-pool fixtures where a Speculative candidate (a) qualifies and displaces #5, (b) is Class-blocked, (c) does not out-rank #5, (d) is absent - case (d) asserts the output equals the pre-2B fixture exactly (the Decision 2 regression proof) |
| Host relationships (RG-only Host ID; Observation Fields separate; provenance; specificity distinctions; conflicts visible; no co-occurrence inference; host ≠ occurrence) | `tests/host-evidence.test.mjs` | Observation payload fixtures with `ofvs`/annotations: RG with Host ID → record; non-RG with Host ID → no `inat-host-id` record but an observation-field record; conflicting sources → conflict state retained; a co-occurrence-only fixture asserting zero relationships are created |
| Presentation (four equal tabs, order, Unobserved default; Find a Species label; consolidated card; local illustration + fallback; no added weather requests; accessible tab state) | `tests/stage2b-presentation.test.mjs` + browser records + screenshots | Browser records assert tab order/widths/`aria-selected`, the consolidated card's contents (season designation, date info, outlook, clock all still present), illustration selection per outlook kind incl. fallback, and a network log assertion that weather requests are byte-identical to the Stage 2A contract |

### Fixture vs live validation - kept distinct, as required

- All suites above run on **fixtures** (recorded or hand-built payloads). Reports will label them fixture tests and will never describe them as live-source validation.
- **Live acceptance** is a separate, explicitly invoked step (following the existing `scripts/live-acceptance.mjs` precedent): a bounded live GBIF run for a small set of known species (e.g. one specimen-backed species with 0-2 RG, one Class C-only species, one globally-observed control) verifying real record quality and interpretation, plus the request-volume measurement below. Live results are reported in their own section with dates and counts, separate from fixture counts.
- **Request-volume comparison (directive §19):** the source adapters carry request counters per source/operation. Method: record (i) the Stage 1 sync baseline (592 requests, measured in Stage 2A), (ii) evidence enumeration requests, (iii) first-build per-species requests for the live-acceptance candidate set extrapolated to the full candidate count, (iv) steady-state refresh requests. Reported as a table in the 2B.5 report with the caching/incremental policy's effect shown (count-checks vs re-pages).
- **Performance/cache behavior:** evidence database size after the live-acceptance build, qualification recompute time over the stored set, and Speculative list render time at the measured list size are reported in 2B.5; if the list size from question O-1 is large, pagination reuses the existing page-size selector pattern rather than inventing a new one.

### Milestone acceptance shape (per directive Part IX)

2B.1 presentation (tabs, labels, cross-category Targets plumbing, consolidated card) → 2B.2 occurrence/taxonomic infrastructure (GBIF adapter, identity, dedupe, store) → 2B.3 qualification + Speculative UX + Find cap → 2B.4 host infrastructure → 2B.5 full acceptance: complete suites, source safeguards, desktop/mobile screenshot set for all affected views in Light and Dark, implementation report, candidate ZIP from the working copy. Each milestone is independently testable and leaves the app shippable.

---

## 8. Conflicts, decisions, and clarification requests

Nothing in this section was resolved by the reviewer. Items marked RESOLVED were decided by the owner; items marked OPEN are presented with the smallest question that resolves them; items marked VERIFIED are inspection findings that a suspected conflict does not exist.

### RESOLVED - Decision 1: Global exclusion preserved (suspected conflict (a) - closed)

The directive §3 defined Unobserved as species the user "has not personally observed in that area" (a Local exclusion), while the shipped application implements **Global** exclusion and the approved Stage 2C roadmap defers Local/Global scope to milestone 2C-0.

**Owner decision (2026-11-30), recorded verbatim in substance:** the §3 wording was imprecise and is NOT a scope change. The shipped Global exclusion is preserved exactly throughout Stage 2B: organisms the configured user has observed ANYWHERE are excluded from Unobserved regardless of local observation. The same Global exclusion applies to Speculative: a species with fewer than three local RG observations may qualify via independent evidence ONLY if it also passes the existing Global personal-observation exclusion. No Local exclusion, no Local/Global toggle, and no personal-observation semantic changes in 2B. Targets remain a saved cross-category collection and must not override exclusion rules or alter qualification status. Local/Global is deferred to Stage 2C-0.

**Corrected §3 Unobserved definition (to be used in all 2B work):** *"Unobserved: species meeting the existing minimum of three Research Grade iNaturalist observations in the configured area that the user has not personally observed anywhere."*

**Other directive sections affected by this correction:**
- §7 (Independent Occurrence pathway): the pathway's eligibility rule is "fewer than three qualifying RG observations in the configured area **and not personally observed by the user anywhere**" - the Global gate in §3.3 of this review implements exactly this.
- §3 (Speculative bullet): Speculative's "independently satisfy the qualification standard" includes the Global gate.
- §15 (Find integration): a globally observed species can never be a Speculative Find candidate, because it can never be Speculative (already reflected in the suitability rules, §5).
- §20 (fixtures): a Global-gate fixture is added to the qualification suite (§7).

### RESOLVED - Decision 2: narrow protected-file exception for §15 (find-a-species.js - closed)

**Owner decision (2026-11-30), recorded verbatim in substance:** modifying `src/find-a-species.js` is authorized ONLY to the minimum extent necessary for the §15 Speculative candidate integration; Stage 2A byte-identical protection is superseded only within that scope. Binding requirements: identify the smallest change surface before editing (done - §5 of this review: three touch points); preserve existing Day/Night ranking logic and weights; enforce max one Speculative per top five; preserve max-two-per-Class; never force a Speculative candidate; preserve detectability, eligibility, cache, invalidation, and fallback behavior; clearly identify Speculative candidates with evidence access; add focused regression tests proving existing recommendations are unchanged when no suitable Speculative candidate qualifies. No general refactoring or unrelated changes to that file. All other Stage 1/2A protected boundaries remain in force; any additional protected-file modification needs separate identification, justification, and approval. The implementation completion report must include a precise diff summary of every change to `src/find-a-species.js` with justification per change and the regression results.

### OPEN - (b) The weather-strip sentence in directive §6

Directive §6 says: "Preserve the existing hour + temperature weather-strip contract." Inspection finding: **no such strip exists in the shipped application.** The hourly strip was removed at owner instruction on 2026-11-30 (dashboard refinements round 2); the +6/+12h pills that briefly replaced it were themselves replaced by the natural-language outlook in Phase 2 §9. The shipped weather card shows: current conditions, feels-like, high/low, precipitation chance, wind, sunrise/sunset, a local clock, and one natural-language outlook - all from a single Open-Meteo request whose field set is pinned by an existing test ("the weather request is unchanged - no new requests, no fields removed"). So "the existing contract" that can actually be preserved is the **request contract** (same endpoint, same fields, same single request) plus the card's current information set - not a strip.

> **Question Q-1 (smallest):** In §6, should "preserve the existing hour + temperature weather-strip contract" be read as "preserve the existing weather *request* contract and the shipped card's current information set (conditions, clock, outlook)" - with consolidation changing only the card's chrome and adding the illustration? If instead a strip is genuinely wanted back, that is a separate scope item and contradicts two earlier owner instructions; it should be named explicitly.

### VERIFIED - (c) Discover → Find a Species is a clean label-only reversal

Inspection confirms no residue: the label lives in exactly two places - the `find-a-species` entryPoint label in `src/features.js` and the static fallback text of the header nav button in `index.html` (runtime text is registry-driven). Feature id, cache keys (`tcus-find-v1` family), layout entries (feature ids, not labels), tests' structural references, and all logic use the id, not the label. Saved layouts store no labels, so no migration exists. Two cosmetic traces will be updated as part of the label change and are not behavior: the label-history comment in `features.js`, and any user-facing strings in app.js that say "Discover" (to be grepped at implementation; the Find view's own headings already use the feature's established terminology). The Phase 2 rename's other half - the tab order and navigation structure - is unaffected: §5 changes text only. **No clarification needed.**

### Structural assumptions in the directive that the shipped app does not have (d)

- **D-1 - The Unobserved tab button.** The directive's four-tab bar assumes four tab entries. The shipped tab bar (`nav.tabs`) contains only Recently observed and Targets; Unobserved is the Home page's default content, and its feature's single entry point is the header "Home" button. Giving Unobserved a tab button means a second element carrying `data-feature-entry="unobserved-species"` in a different container. The shell's activation model operates on all elements bearing the attribute, so this is expected to work without shell changes - but it has never been exercised with two entries for one feature, and 2B.1 must prove it by test before relying on it (fallback, if the shell surprises: the tab button activates the feature through the same app-level `openFeature` path the header button uses, which is app code, not shell code). *No owner decision needed unless the proof fails.*
- **D-2 - The evidence "page" is a dialog.** The directive §13 specifies an evidence *page*. The app has no per-species routing; it has one modal `<dialog id="detail-dialog">` whose content is rendered per species (`openDetail`). Proposal: the Speculative evidence breakdown renders as the detail dialog's Speculative mode (same open/close, focus, and accessibility behavior; sections exactly as §13 lists). This satisfies every content requirement; only the word "page" differs. **Question Q-2:** Is the evidence breakdown in the existing detail dialog acceptable as the §13 "evidence page", or is a separately routed full view required (which would be a new shell surface and a larger change)?
- **D-3 - New features start disabled in saved layouts.** As detailed in §2: `validateLayout()` appends unregistered-in-layout features as disabled, so the Speculative tab would be invisible to existing users without a layout normalization. The proposed treatment (enable + order the four tab features within their container positions inside `validateLayout`, no storage change) follows the Phase 2 primary-page precedent. **Question Q-3:** Approve that layout treatment for the tab features, or should the Speculative tab instead be enabled by a different mechanism (e.g. a one-time settings default) - and should Recently Found / Targets ordering be pinned by the same rule?
- **D-4 - Targets storage widening.** §3.4 widens `tcus-targets-v1` values from bare numbers to namespaced strings (reader accepts both; no migration). This is a change to a Stage 2A storage contract's value domain, though not to its key or shape. **Question Q-4:** Approve the widening as described - or prefer a separate `tcus-targets-v2` key with a one-time read-merge (cleaner separation, more moving parts)? And: should a target whose species currently resolves in neither dataset render as a name-only row (requires storing a minimal name snapshot per target) or stay hidden until it resolves (current proposal)?

### Additional open items found in inspection

- **O-1 - Speculative list scale.** §6.1 estimates the evidence-shaped candidate set for 35 counties in the thousands of species. The directive sets no cap and forbids arbitrary minimums. **Question:** Is a Speculative list of that scale the intended product shape for 2B (with the existing search/filter/pagination UI carrying it), or should 2B.3 initially surface only Class A/B species (the infrastructure stores Class C context regardless) - and is any taxonomic scoping wanted for the first rollout?
- **O-2 - The Class A/B boundary rule set.** The directive forbids a universal year cutoff and requires biology-aware interpretation. The implementation needs a concrete, stored rule set (per taxon-group recency windows + habitat-stability notes) before 2B.3 can classify. **Question:** Should the reviewer draft that rule set for owner approval at the 2B.2/2B.3 boundary (recommended), or does the owner want to specify the windows directly?
- **O-3 - Host-evidence depth.** §6.3 proposes opportunistic + targeted extraction in 2B, not a full-pool historical Host ID sweep (thousands of requests). **Question:** Confirm that depth for 2B, with full-pool extraction left as a separately approved future job?
- **O-4 - Weather illustration assets.** §6 requires a curated local clip-art repository. The app already ships a small inline-SVG weather icon vocabulary (`wxKindIcon` in app.js: rain, snow, storm, wind, sun). **Question:** Should the "curated repository" be a set of local SVG illustration files in that same visual language, created for this stage (with a neutral fallback), or will the owner supply artwork? (File format, count of conditions, and licensing follow from the answer.)
- **O-5 - Raw payload retention.** §3.6 proposes storing occurrence records with `raw` truncated to consumed fields + ids (URLs retained for re-retrieval) rather than full source payloads, to bound database size. **Question:** Accept truncated raw, or is full-payload audit retention worth the storage growth?
- **O-6 - GBIF facet paging limit.** Facet enumeration volumes in §6.1 are estimates: published material confirms `facet`/`facetLimit`/`facetOffset` paging on occurrence search but sources differ on the per-page facet maximum (order 100). The 2B.2 live acceptance will measure the real limit and re-state volumes before any full enumeration is run. *No decision needed; recorded so the estimates are not mistaken for measurements.*

### What is NOT in conflict (verified during inspection)

- The four-tab order and cross-category Targets do not disturb the Phase 2 navigation repair: tab activation runs through the same shell activation path, and the Home dashboard visibility rule (shown while a Home tab surface is active) already covers a new Home tab.
- The consolidated season/weather card does not disturb the theme system: both blocks already live inside `#hero-panel`, consume runtime tokens, and the daypart modifiers act on tokens, not markup.
- The Speculative pathway does not touch Stage 1 sync: candidate enumeration for 1-2 RG species uses the evidence layer's own bounded queries; `src/data.js` is unmodified (§2).
- Recently Found is a pure rename of Recently observed: same feature id (`recently-observed`), same view (`recent-view`), same personal-observation semantics (directive §3's "according to existing personal-observation logic" - which, per Decision 1, is the Global-exclusion-based recent-finds pipeline as shipped).

---

## Reviewer's closing note

The directive is implementable on the shipped architecture without touching the Stage 1 data layer, the shell, profiles, or theming, and with exactly one bounded protected-file exception (Decision 2). The three genuine unknowns that most affect the build are Q-1 (weather wording), Q-2 (evidence page vs dialog), and O-1 (list scale) - everything else is either decided, verified, or schedulable. Implementation should not begin until the owner has approved this review and answered the open questions they wish to answer; the rest can be carried as stated assumptions at the owner's direction.
