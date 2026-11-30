# County Geometry Asset - Provenance and Preparation

This document describes `data/county-geometry.json`, the display
geometry asset for the Twin Cities Unobserved Species Search, where it
came from, and how to regenerate it.

## Source

- Master file: `~/workspace/twin-cities-unobserved-species/data/counties.json`
- Origin: US Census cartographic county boundaries, as distributed in
  the Plotly counties GeoJSON (a single GeoJSON `FeatureCollection`
  of 3,221 county features for the whole United States, with
  properties `GEO_ID`, `STATE` (state FIPS code), `COUNTY`, `NAME`,
  `LSAD`, and `CENSUSAREA`, and longitude/latitude polygon geometry).
- Master MD5 at preparation time:
  `9de336f8036cf8c121b9ae8852c878dc` (also recorded inside the asset
  as `provenance.sourceMd5`, and re-verified by
  `tests/geometry.test.mjs` against the master file on disk).

The master file is the retained source of truth. It is never modified
or overwritten by the preparation step; the script only reads it.

## Preparation process

`scripts/prepare-geometry.mjs` builds the asset offline in one pass:

1. **Extraction.** Only the Minnesota (state FIPS `27`, 87 counties)
   and Wisconsin (state FIPS `55`, 72 counties) features are kept:
   159 counties in total.
2. **Inclusion marking.** A county is marked `included: true` exactly
   when its `"NAME, ST"` key (for example `"Ramsey, MN"`) appears in
   `data/config.json` under `area.counties`. The script fails loudly
   unless exactly 35 counties are included and every configured
   county was found in the master. It also checks that every included
   county has an entry in `data/county_colors.json`.
3. **Anchor check.** The anchor key is derived from the config
   `centre` (`"Ramsey, MN"` for the St. Paul centre) and must exist
   and be included.
4. **Rounding (derivative transformation).** Every coordinate is
   rounded to 5 decimal places (about 1 m precision, far finer than
   any display use). This rounding is applied only to the derived
   asset; the master stays at its original precision.
5. **State outlines by edge cancellation.** For each state, every
   polygon ring edge of every county is collected with quantised
   (rounded) endpoints, treated as unordered. An edge shared by two
   counties of the same state occurs exactly twice and cancels; an
   edge occurring exactly once lies on the state boundary - the outer
   border, the Minnesota-Wisconsin border, and the shores of interior
   holes such as lakes all survive. The surviving edges are chained
   deterministically (lexicographic point order) into polylines,
   stored per state as `states.MN.outline` and `states.WI.outline`
   (Minnesota: 1 closed polyline; Wisconsin: 6 closed polylines,
   including its island and peninsula pieces).

The output is one JSON file:

```json
{
  "provenance": {
    "source": "twin-cities-unobserved-species/data/counties.json (US Census cartographic boundaries via Plotly counties GeoJSON)",
    "sourceMd5": "<md5 of the master file>",
    "preparedBy": "scripts/prepare-geometry.mjs",
    "coordinateRounding": 5,
    "countyCount": 159,
    "includedCount": 35,
    "anchorKey": "Ramsey, MN"
  },
  "states": {
    "MN": { "name": "Minnesota", "outline": ["...polylines of [lon, lat] points"] },
    "WI": { "name": "Wisconsin", "outline": ["...polylines of [lon, lat] points"] }
  },
  "counties": [
    { "name": "...", "state": "MN", "key": "Name, MN", "included": true,
      "geometry": { "type": "Polygon", "coordinates": ["..."] } }
  ]
}
```

Counties are sorted by state, then name.

## Reproducibility

From the working copy root:

```sh
node scripts/prepare-geometry.mjs
```

This reads the default master path and writes the default output
path, `data/county-geometry.json`. Both paths can be overridden:
`node scripts/prepare-geometry.mjs [masterPath] [outputPath]`.

The asset contains no timestamp or other wall-clock or environment
data, and every ordering in it is deterministic, so the same master
input always produces a byte-identical output. Verify with:

```sh
md5sum data/county-geometry.json
node scripts/prepare-geometry.mjs
md5sum data/county-geometry.json   # must be unchanged
```

The data tests in `tests/geometry.test.mjs` (run as part of
`npm test`) pin the county and inclusion counts, the anchor county,
the outline ranges, the 5-decimal rounding, and the provenance MD5.

## Derivative note

`data/county-geometry.json` is a **derivative display asset**: it is
an extracted, rounded subset of the master boundaries, plus the
derived state outlines. It exists so the app can load two states of
geometry (and only the 35 search counties flagged) without shipping
or parsing the national master file. The master is retained
unsimplified and untouched in
`twin-cities-unobserved-species/data/counties.json`; if the asset and
the master ever disagree, the master wins and the asset is simply
regenerated.

## Preparing an asset for a future geographic collection

A future collection covering different states follows the same
pattern:

1. Keep the full master GeoJSON untouched as the source of truth,
   and record its MD5.
2. Point a preparation script at the master (as an argument, never by
   copying or editing it) and extract only the features for the
   collection's states, keyed by the same `"NAME, ST"` convention.
3. Mark inclusion from that collection's own config county list, and
   fail loudly unless every configured county is found and the
   included count matches the config exactly.
4. Apply the same documented rounding (5 decimal places) to the
   derivative only.
5. Derive each state's outline by the same edge-cancellation method:
   count unordered quantised ring edges within the state, keep the
   edges seen exactly once, and chain them into polylines.
6. Derive the anchor key from that collection's config centre and
   verify it exists and is included.
7. Write a single JSON asset with the same shape (provenance with
   source, source MD5, rounding, counts, and anchor key; state
   outlines; counties sorted by state then name) and no timestamp,
   then add data tests pinning the new collection's counts, anchor,
   coordinate ranges, and provenance MD5.
