# Stage 2B.2 completion report

## Status

Implementation and local verification are complete. The candidate is ready for a separate review upload. Owner acceptance and any promotion to main remain pending. Stage 2B.3 qualification work is the next milestone after acceptance.

## What changed

- First builds display standard species rows for completed counties while synchronization continues. Global observer exclusion and recency are acquired first. The interface labels the coverage and warns that counts and rankings can change. Incomplete snapshots are never saved as complete.
- Refreshes check a bounded iNaturalist change feed, reacquire affected counties, and reuse unchanged county data. Global observer exclusion is refreshed in full. The change feed has a ten-minute overlap and a three-page limit. An unavailable, oversized or ambiguous feed triggers a full acquisition.
- Full reconciliation is due after 24 hours. Moves out of a county, deletions and taxonomy changes can remain reflected in the old county counts until that reconciliation. The existing complete snapshot remains visible until its replacement is saved.
- Source inputs are stored with deduplicated taxon metadata and a generation matching the complete snapshot. Missing or mismatched inputs trigger a full refresh.
- Sync details record request counts, estimated serialized cache size, time before saving, first-row readiness and list-update time. Cache estimates exclude browser database overhead.

## Verification

- Automated suite — 274 passed, 0 failed, 0 skipped, including the county-source checksum. The standalone package may skip that provenance check unless TCUS_GEOMETRY_MASTER points to the recorded master.
- Fresh local-browser build — 4,226 species. First partial rows were ready after 233.9 seconds. Full data was ready for saving after 705.0 seconds, with 517 iNaturalist requests and approximately 17.2 MB of serialized cache data.
- A subsequent live incremental refresh retained 4,226 species and completed data assembly in 298.9 seconds before saving, with 256 iNaturalist requests and approximately 17.3 MB of serialized cache data. The previous complete list remained visible during refresh.
- List update measurements on reload were 18.2 ms for the full snapshot and 12.8 ms after the incremental refresh. These measure JavaScript and DOM updates, not browser paint.
- Live iNaturalist change-feed checks confirmed county IDs in returned records. The earlier bounded GBIF check returned an exact match and reused its cached partial result.
- Fixture tests cover failed requests, retry after HTTP 429, checkpoint resume, offline cache preservation, changed county reacquisition, month rollover, source packing and complete-snapshot protection. A live browser outage and forced rate-limit response were not tested.
- The local browser showed partial rows, completed sync, cache reload and incremental refresh. The last small UI wording and Find guard changes were checked by automated tests.

## Review and next milestone

Cold and incremental refreshes remain slow on this connection. The partial list makes the first build usable sooner, and cached startup preserves the completed list. The measurements are single runs and should not be treated as guaranteed timings.

Upload the review candidate to a separate branch for owner review. Preserve the accepted 2B.1 main branch for rollback. After acceptance, 2B.3 adds conservative evidence qualification, Speculative evidence pages and Find a Species integration. No GitHub branch or published site was changed during this work.
