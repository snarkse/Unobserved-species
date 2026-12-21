# Stage 2B.2 implementation rules

Status: authorized and in progress. This note supplements the working roadmap and the accepted Stage 2B.1 candidate. Keep `sources/` reference material read-only.

## Home map card (approved 3 December 2026)

- Change only the Unobserved Home dashboard map card. Preserve the current banner, type, colors, navigation, other cards, full species rows and information pills, and separate Map page.
- Use an area-centered square viewport derived from the active profile's selected counties, expanded to include the adjacent-county context. Render every county geometry intersecting the viewport and clip the result to the rounded map frame.
- Derive selected counties, anchor, map bounds, and state outlines from profile and geometry inputs. Do not hardcode a particular state, county, or region. Missing or malformed geometry must show the existing honest unavailable placeholder.
- Use selected fill `#DCEBDC`, neighboring fill `#F5F3EC`, anchor fill `#B8D1BA`, county line `#64796D`, state line `#547B87`, selected-area outer outline `#365D46`, pale outline halo `#FFFEFA`, and anchor line `#365D46`. The selected-area outline and state line must remain distinct by color and meaning. State strokes are slightly stronger than county strokes. Keep county/state line weights screen-stable when the viewport scales.
- Derive the outside edge of the selected county union from shared geometry edges: cancel edges shared by two selected counties, then draw the remaining perimeter over the selected fills. Keep internal county divisions at the thinner county-line weight. This must recalculate for every active geographic profile and county selection.
- Mark the anchor with the approved double-ring symbol and a slow, low-contrast outward pulse in the anchor green. Keep the pulse decorative, keep the center marker visible, and disable the animation for `prefers-reduced-motion` while leaving a faint static ring.
- Keep county and state geometry at full opacity through the inner 85% of the frame, fading consistently and linearly to 70% at the edge. Do not omit county outlines at the frame.
- Mark the anchor with a double ring and a clear side label; do not use a star. Keep map and label inside the existing card frame.
- Add shared spacing tokens while preserving existing spacing values. Do not apply a broad aesthetic redesign.

## Data and performance scope

- Keep Stage 2B.2 within occurrence sources, taxonomic identity, conservative deduplication, provenance, partial/unavailable states, and bounded normalized evidence. Do not begin 2B.3–2B.5.
- O-5: store only consumed raw fields, source identifiers, and source URLs needed for re-retrieval; do not retain full source payloads.
- Use cache-first startup, checkpointed acquisition, atomic replacement of complete snapshots, bounded incremental refresh with periodic reconciliation, visible progress, an internal compact cache index, and lazy thumbnails/detail. Compact previews are only for species whose in-depth information is unloaded and must not replace full Unobserved rows.

## Shared search and location scope (approved 3 December 2026)

- Make Unobserved, Speculative, Recently Found, and Targets searchable. Reuse the existing Unobserved matcher and the same fields: common name, scientific name, and available taxonomy ancestors. Search both Unobserved-origin and Speculative-origin target records.
- Add **This Location** and **Global** pill filters to Recently Found and Targets. **This Location** is the default and scopes to the active Home Base or Travel Site county area. **Global** merges relevant entries across the user's configured geographic profiles.
- Deduplicate merged species by stable taxonomic identity while retaining which profiles/locations support each result and source provenance. A missing cache or unavailable source must not erase saved targets or appear as an empty successful result.
- Recently Found locality must be established from the user's qualifying new observation associated with the profile's included counties. Do not infer local presence from a globally earliest-observation date. Global aggregates qualifying new finds across configured profiles.
- Targets in This Location must have relevant evidence in the active profile; Global merges relevant targets across profiles while preserving saved target identity.
- Bind all scope to active-profile identity so future profile switching works without misattributing records. The existing Recently Found feed is global, so location-aware source acquisition and per-profile attribution must land before showing these pills as working controls.

## Recently Found baseline and tracking (owner direction, 3 December 2026)

- At the user's very first login, capture one immutable baseline timestamp. Login is not implemented yet; the profile/data framework must anticipate adding this baseline event.
- Initially include newly found species whose qualifying first observation falls within the seven days before that timestamp. After the baseline, accumulate qualifying new finds from that fixed point onward; do not move the cutoff at later logins.
- Persist the fixed baseline, incremental cursor, and deduplicated find records across sessions. Interrupted syncs and cache refreshes must not lose captured entries or replay old ones as new.
- Retain observation date, observation/source ID, and location evidence for This Location and Global filters. Accumulated finds do not silently expire after inactivity.
- Existing behavior is different: `RECENT_FINDS_START` is a fixed `2026-11-21`, not login-relative. The separate 45-day area scan is only used for Unobserved list recency pills.

## Implementation progress (3 December 2026)

The isolated candidate now has shared search for all four species lists, This Location/Global scope for Recently Found and Targets, per-profile cache/checkpoint keys, bounded cache and checkpoint records, page-level progress persistence, a fixed first-use/first-login baseline seam for cumulative Recently Found, and profile-tagged normalized iNaturalist occurrence evidence. A cached on-demand GBIF adapter returns exact-match, partial, unresolved, or unavailable outcomes without bulk-loading GBIF during startup. The approved adaptive Home map card is present in the candidate.

The milestone is still in progress. Atomic snapshot replacement, the compact internal index, on-demand source adapters, lazy detail loading, profile-specific state, and shared search/location scopes are now present in the candidate. Remaining work includes first-build partial-list presentation, live timing and visual acceptance, GBIF cached-wrapper/downstream review without implementing 2B.3 qualification, and profile/cache migration edge cases. Do not treat the candidate as accepted or ready for promotion. The first configured sync is a temporary baseline fallback because login is not implemented; later login must set the immutable first-login timestamp before user-data sync.

## Freshness window update (3 December 2026)

The owner initially set a one-hour freshness threshold; this was superseded by the five-hour choice below. At that point the app had no timer for a long-open page; a visible-page monitor has since been implemented as recorded in the progress sections.

**Superseding update (3 December 2026):** The main cache freshness threshold is now five hours, replacing the previously recorded one-hour choice. A missing or five-hour-old cache is stale. Refresh remains limited to the open site; the candidate checks on page startup and with a one-minute visible-page monitor. It uses the configured observer session, not real authentication; login gating remains future work.

## Implementation progress update (3 December 2026)

- Atomic refresh is implemented for the active app snapshot: keep the last complete cache/list active while refreshing; validate the replacement and write it as one whole cache record; only then swap the in-memory list. If validation or persistence fails, retain the old complete list and the resumable checkpoint.
- The five-hour freshness threshold is checked at startup and by a one-minute monitor while the page is visible. It runs only when the existing configured observer session is present and waits ten minutes before retrying a failed attempt. This is not an authenticated login gate; the login flow remains future work.
- iNaturalist and GBIF now share a normalized source envelope with source-specific status, bounded records, provenance, and conservative cross-source grouping. GBIF is exact-species and bounded; iNaturalist is bounded to a small number of pages. A source registry allows future provider adapters to plug in. Fetches are on demand and cached by taxon/profile; startup does not crawl GBIF.
- Cache schema v4 stores a compact internal index alongside full normalized data. Existing full Unobserved rows and lazy image loading remain.

Remaining 2B.2 work: first-build partial-result treatment, review profile/cache migration, measure load/search timings, and complete live acceptance. The adaptive map refinements are now locally implemented as recorded below. Evidence qualification and user-facing qualification pages remain Stage 2B.3. Candidate remains unaccepted and is not ready for promotion.

## First-build progress presentation (3 December 2026)

While there is no complete cache, the existing styled spinner and placeholder remain in place. Sync progress now reports “Gathering species” and the number of county datasets complete as each county finishes. It does not expose partial counts as complete list rows. A compact taxon-class species preview remains pending because current refresh builds the necessary exclusion/count/taxonomy details before producing a valid species row; adding the preview requires a staged summary/detail data path. Existing full Unobserved rows are preserved.

## Location history and lazy detail (3 December 2026)

- Recently Found is accumulated per user, with per-geographic-profile scan cursors. Each profile keeps its own last scan date and observation ID; a new profile begins at the fixed baseline rather than inheriting another area's cursor. The legacy cursor can only be assigned once to the first profile that migrates it because older state did not record geography.
- Existing Recently Found taxa may gain a new profile/county reference on later scans. Each location reference keeps a representative iNaturalist observation ID, source URL, date, and locality fields. Global rows merge these references while This Location filters by active profile identity.
- Full taxon details load for the first 20 results (the default first page). Other pages load their details when opened. A species search loads remaining taxonomy details to match ancestor names. Individual taxon details share a global cache; geographic counts and locations remain in profile-specific snapshots. Existing full species rows remain the presentation after loading.
- Acceptance timing should compare page-one load with larger preload sizes and the time required for full taxonomy search. Do not assume the 20-item strategy is final until those timings are reviewed.

- A county-set fingerprint is stored on each profile scan cursor. If that profile's included county IDs change, its own cursor returns to the fixed baseline; other locations retain their progress. This Location uses the active profile ID plus currently included county place IDs, so a removed county does not continue to appear in that location. Anchor changes do not force an occurrence rescan.
- Detail hydration is used on Unobserved page turns, Unobserved taxonomy search, Recently Found search, and Targets. Only the first 20 items are guaranteed detailed at initial sync. Remaining details load when required and are cached globally by iNaturalist taxon ID for 14 days. Acceptance timing must compare first-page-only loading with larger preloads and full taxonomy search cost.

- Later Unobserved pages show a temporary compact preview only while their full taxon details are loading. Page one and page-one filter results show the normal full row after details load; compact previews do not replace the regular first-page display.
- The temporary preview uses the approved 12-class monochrome taxonomy symbols from a local SVG sprite. Taxa that cannot yet be assigned confidently use the general symbol until details are available. It does not request or require an iNaturalist photo.

## Live-test decisions and results (3 December 2026)

The owner approved testing 2B.2 from a separate branch with `main` preserved for rollback. The Pages publishing source now temporarily points to `stage-2b2-live-review`; this is the public project URL, not an isolated preview hostname. Keep `main` at the accepted 2B.1 version until the owner approves any promotion.

For first build, show clearly labeled partial county results while remaining county checks continue, if the presentation remains clear. Measure total sync time and compare the progressive view with waiting for all county data before deciding. The current candidate still waits for a complete pool before showing rows, so this behavior is not complete.

A live GBIF smoke test succeeded for exact taxon matching and bounded occurrence fetch: 300 normalized records from a 29,904-record local query returned as `partial` without an error. This exercises the low-level adapter only. Cache-wrapper behavior and any later user-facing evidence display remain unverified; qualification UI belongs to 2B.3. The temporary check page is branch-only and must be removed before promotion.

The visible map requires follow-up: the live rendering appeared to retain the previous broad map and star legend despite the candidate's double-ring, square-viewport renderer. Resolve whether this is browser asset caching or an implementation/configuration mismatch before accepting the map work.

## Completed refresh and first-build behavior

- The main pool keeps a compact, generation-matched source record alongside the complete snapshot. A bounded iNaturalist change scan identifies counties to reacquire. Global observer exclusion is refreshed in full on every run.
- The change scan is limited to three pages with a ten-minute overlap. An oversized, unavailable or geographically ambiguous change feed falls back to a full acquisition. A full reconciliation is due 24 hours after the previous full scan, catching deletions, moves and taxonomy changes that cannot be found reliably through the change feed.
- A change that moves an observation out of a county can leave its old county count until the next full reconciliation. The active snapshot stays complete and is replaced atomically after successful validation and storage.
- First builds acquire global exclusion and recency before publishing standard rows for completed counties. The interface labels the number of completed counties and warns that counts and rankings can change. Partial rows are never written as a complete snapshot. Unresolved ancestry or missing first-page details defer the preview.
- The sync summary records elapsed time before saving, time until rows are ready, iNaturalist request counts, estimated serialized cache size and list update time. The estimate excludes browser database overhead.
