# Mobile Map and Pills Compaction - Report (2026-11-30)

Owner-approved implementation of the two mobile Home changes sampled
in the option-preparation rounds: **Option A** (compact strip map)
and the **A2 sample** (collapsible pills stack). Baseline was the
masthead-fix tree (ZIP MD5 `591d13986f3ac669330d0a322dbdd64d`, unit
230/230, browser 114/114). Both changes are mobile-only
(`max-width: 760px`); desktop rendering is unchanged. Nothing was
deployed, committed, pushed, or uploaded; GitHub was not touched.

## What changed

### 1. Option A - compact strip map (mobile)

One `@media (max-width: 760px)` block in `styles.css` (in the new
"Mobile Home compaction" section at the end of the file):

- `.geo-map-card` loses its desktop `min-height` and tightens to
  `padding: 8px 12px`; the card renders **160px** tall (was 419px).
- `.geo-head` becomes a single baseline row (title 15.5px, subtitle
  beside it at 10.5px).
- `.geo-svg` is pinned to `height: 78px`, width auto, centred.
- `.geo-legend` becomes a one-line flex row carrying only the two
  entries the sample specified - the anchor-county star and
  "Search area (35 counties)"; entries 3 and 4 ("Other counties",
  "State boundary") are `display:none` at this width only. The full
  four-entry legend is unchanged on desktop and elsewhere.

`src/geo-map.js` needed **no** changes - Option A is CSS-only, as
the prep notes predicted (its MD5 is unchanged, see below).

### 2. A2 - collapsible pills stack (mobile)

- `index.html`: `.count-pills` gains `id="count-pills"`; the three
  context chips and `#sync-meta` are wrapped in
  `<div class="pills-details" id="pills-details">`; a summary row is
  added after `#sync-button`:
  `<div class="pills-summary"><span class="pills-summary-text" id="pills-summary-text">…</span><button type="button" class="pills-toggle" id="pills-toggle" aria-expanded="false" aria-controls="pills-details">Details</button></div>`.
  The Sync button itself is untouched and always visible.
- `styles.css`: two default rules keep every wider layout exactly as
  before - `.pills-summary{display:none}` and
  `.pills-details{display:contents}` (the wrapper is layout-neutral
  on desktop). Inside the mobile block: the summary row renders as a
  flex row (summary pill with ellipsis truncation + the toggle,
  `min-height: 40px` tap target); `.count-pills .pills-details` is
  `display:none` (out of layout **and** the accessibility tree, the
  same display convention the codebase uses for view switching);
  `.count-pills.pills-open .pills-details` restores the stack as a
  flex column; and `.pills-open .pills-summary-text` hides so the
  Last sync line is never shown twice.
- `src/app.js` (presentation-only, where the sync UI already lives):
  a single writer `setSyncMeta(text)` sets `#sync-meta` and mirrors
  the same text into `#pills-summary-text`. Every existing
  `#sync-meta` write point now goes through it - both branches of
  `lastSynced()`, the "Refreshing from iNaturalist…" write, and the
  sync-progress callback in `sync()`. No MutationObserver was needed
  (the write points proved practical, as the prep notes allowed).
  The toggle wiring sits beside the Sync button's own listener -
  which a blank installation never reaches (init returns early), so
  the blank-slate path is untouched: it flips `.pills-open` on
  `#count-pills`, `aria-expanded`, and the label
  ("Details" / "Hide details"). No storage keys, no persistence:
  collapsed is the CSS default on every mobile load.
- The sync **state** never hides: it lives on the Sync button's own
  label and colour ("✓ Up to date" / "↻ Sync now" / "↻ Syncing…"),
  driven by the unchanged `syncState()`. The mirrored summary line
  still surfaces the "· refresh needed" suffix and error text; during
  an active sync the collapsed pill truncates long progress text with
  an ellipsis, with the full text one tap away (as sampled).

## Files changed

| File | Change |
|---|---|
| `index.html` | `#count-pills` id; summary row + `#pills-details` wrapper around chips and `#sync-meta`. MD5 `41b89692c7b6d8a8b9f48fbd050f6e96` |
| `styles.css` | New "Mobile Home compaction" section: Option A strip block + A2 default rules and mobile collapse rules. MD5 `3c1dcfbc97a29747f3b82ed539289cf5` |
| `src/app.js` | `setSyncMeta()` mirror at the four existing write points; pills-toggle wiring beside the sync listener. MD5 `f5708778d97e7a94c7e9e5604252f1bb` |
| `tests/mobile-map-pills.test.mjs` | NEW - 8 structural unit tests. MD5 `ef769679cdd6949d7408ca3c3e4f7768` |
| `browser-validation/95-98-*.png` | NEW - the four screenshots below |
| `~/workspace/pw-tools/run-browser-tests-dashboard.mjs` | (Outside the package) 8 new `phase2-mobile` records + the refinements mobile record updated for A2 (see "Test pins") |

**Protected files verified byte-identical:**
`src/data.js` MD5 `1506decf99734a8d80c0064bab41ab75`,
`src/find-a-species.js` MD5 `eadd8b52277b0e5e2443212cc66cc6fc`,
`src/profiles.js` MD5 `9788523017eed0428a13333381b98a8a`,
`src/geo-map.js` MD5 `5dd748150452cc0d2e0279844d6930d1` (unchanged).

**Masthead focal values preserved** (verified in the packaged
`styles.css` against PHASE-2-MASTHEAD-FIX-REPORT.md): autumnal day
`50% 96%`, autumnal night `50% 100%`, hibernal day `50% 96%`,
hibernal night `50% 50%`, prevernal day `50% 37%`, prevernal night
`50% 100%`.

## Measurements (390x844, same 3-species seed as the samples)

Measured on the real trees (baseline = the masthead-fix tree
extracted from its ZIP; new = this tree), document px from page top:

| State | First species row | Map card | Pills stack |
|---|---|---|---|
| Baseline (before) | 1,960 | 419 | 182 |
| New, pills collapsed (default) | **1,609** (−351) | **160** | **90** |
| New, pills expanded | 1,747 | 160 | 228 |

These reproduce the approved samples exactly (Option A alone was
1,701 / map 160; A2 collapsed 1,609 / pills 90; expanded 1,747 /
pills 228, the toggle row's standing cost while open). The browser
suite's 25-row seed measured the same collapsed/expanded pair
(1,609 / 1,747). No horizontal overflow in any state.

## Tests

- **Unit: 238 passed, 0 failed, 0 skipped** (baseline 230 + 8 new in
  `tests/mobile-map-pills.test.mjs`: strip rules mobile-only, legend
  condensation, wrapper/summary markup order, toggle button contract,
  desktop default rules, mobile collapse rules incl. the 40px target,
  mirror-at-write-points with no MutationObserver, toggle wiring with
  no storage). Run with `TCUS_GEOMETRY_MASTER` set, so the geometry
  provenance test ran rather than skipping.
  - Note: the very first post-edit unit run reported 1 failure whose
    name was cut off by truncated output; three subsequent full runs
    (including the final verification run) were 230/230 and 238/238
    clean. Treated as a flake; it did not reproduce.
- **Browser: 123 records, 123 passed, 0 failed, 0 skipped** (the
  harness has no skip concept; `results.json`, which the harness
  writes mid-run by design, holds the first 116 records, all passing;
  the remaining 7 are the daypart/outlook/screenshot records logged
  after that write - same behaviour as the baseline runs).
  New `phase2-mobile` records (8): desktop unchanged (map 433px,
  4 legend entries, wrapper `display:contents`, no summary row);
  mobile strip (map 160px vs desktop 433px, 2 legend entries);
  pills default collapsed with Sync visible and summary text equal to
  `#sync-meta`; sync state on the button ("✓ Up to date",
  `up-to-date` class); expand flips `aria-expanded`/label, shows the
  stack, hides the summary text (no duplicated Last sync line);
  expanding moves the first species row 1,609 → 1,747; re-collapse
  restores 1,609 exactly; mobile dark defaults to strip + collapsed.
  - One existing record failed on the first browser run and passed
    on the second: `[default] Targets tab shows shared list view
    plus targets view` (targets visible=false at the 400 ms sample).
    Nothing in this change touches view switching; treated as a
    timing flake, confirmed by the clean re-run.
  - **Test pin updated, with reason:** the existing
    `[refinements] mobile: status pills stack beneath the full-width
    count card` record asserted the chips and Last sync line are
    always visibly stacked on mobile - a premise the owner-approved
    A2 collapse supersedes. It now asserts the collapsed default
    (Sync + summary row beneath the card, details `display:none`)
    plus the original stacking geometry in the expanded state, as two
    records. The desktop stacking record above it is unchanged. This
    follows the project's Phase 2 precedent of updating pins whose
    premise an approved change replaces, with the reason recorded
    in a comment at the check.

## Screenshots (new filenames, in `browser-validation/`)

- `95-mobile-map-pills-light-collapsed.png` - mobile light Home, map
  strip + pills collapsed (the new default)
- `96-mobile-map-pills-light-expanded.png` - mobile light Home, pills
  expanded ("Hide details", full stack, single Last sync line)
- `97-mobile-map-pills-dark-collapsed.png` - mobile dark Home, collapsed
- `98-desktop-map-pills-light-home.png` - desktop light Home (unchanged)

Compared against the approved samples
(`option-a-mobile-home.png`, `sample-a2-mobile-collapsed.png`,
`sample-a2-mobile-expanded.png`): the composition matches - strip
map with the two-entry legend, Sync button on top, summary pill with
the verbatim Last sync text beside the Details button, and the full
stack on expansion. Differences are only those of the harness seed
(25-species pool vs the samples' 3) and the stubbed weather state,
not of layout.

## Limitations

- Verification is headless-browser only under the standing harness
  safeguards (local-only network, seeded data); a manual
  visible-browser pass on the owner's device remains the stronger
  check, as with Phase 2.
- During an active sync, long progress text truncates with an
  ellipsis in the collapsed summary pill (full text one tap away) -
  inherited from the approved sample, unchanged.
- The expanded pills stack is 46px taller than the pre-change stack
  (the toggle row's standing cost while open) - as sampled and
  approved.
