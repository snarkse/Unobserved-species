# Phase 2 Masthead Fix - Animal-Visible Crop (2026-11-30)

Addendum to PHASE-2-REPORT.md, section 11, item 1 (the masthead crop
trade-off). At the owner's direction ("Let's keep the animals visible
to resolve the masthead shortfall"), the per-banner focal positions
in styles.css were re-tuned animal-first. Presentation only: no
banner assets, banner-to-palette associations, theme tokens,
navigation, layout, or JavaScript changed. `object-fit: cover` is
unchanged; the masthead height is unchanged
(`clamp(108px, 12.5vw, 150px)`, 104px on small screens).

## Method

Each populated slot's spotlight animal (the toggle animal named in
src/theme-manifest.js) was located in its 1920x1280 artwork by
bounding box (fractions of image width/height below). At desktop
width the masthead is 1136x150px, so the cover crop shows 19.8% of
the artwork's height; `object-position: 50% Y%` places the visible
window's top at Y% of the remaining 80.2%. The Y value for each slot
was chosen so the animal's full bounding box falls inside the
window, then verified by rendering every populated season x period
combination in the pinned headless Chrome harness (stubbed clock and
weather, local-only network), not just the current season.

Populated slots are six: Prevernal, Autumnal, and Hibernal, day and
night. Vernal, Estival, and Serotinal have no registered artwork
(they resolve to the neutral fallback, unchanged), so there is no
banner crop to tune for them.

## Per-banner focal choices

| Slot | Animal (artwork bbox, y) | object-position | Crop window (desktop) | Result |
|---|---|---|---|---|
| Autumnal day | Trumpeter Swan, y 0.830-0.951, x 0.625-0.763 | 50% 70% -> **50% 96%** | 0.770-0.968 | Swan fully in frame on the lake, right of the title bubble; shoreline rocks and reeds at the strip's top edge. |
| Autumnal night | American Beaver, y 0.917-0.970, x 0.640-0.750 | 50% 55% -> **50% 100%** | 0.802-1.000 | Beaver fully in frame at the water's edge with its dam, right of the title bubble. |
| Hibernal day | Fisher, y 0.884-0.948, x 0.507-0.644 | 50% 68% -> **50% 96%** | 0.770-0.968 | Fisher fully in frame on the snow with its tracks; snow-covered shoreline at the strip's top edge. |
| Hibernal night | Great Horned Owl, y 0.437-0.561, x 0.428-0.585 | 50% 45% -> **50% 50%** | 0.401-0.599 | Owl fully in frame mid-flight (at 45% its lower wingtip was just clipped). The crescent moon (y 0.498-0.553) is also inside the crop window. |
| Prevernal day | American Robin (two in flight, y 0.307-0.479) | 50% 40% -> **50% 37%** | 0.297-0.495 | Both flying robins fully in frame (at 40% the upper robin's raised wing was clipped), with the Northern Flicker and the hermit thrush. |
| Prevernal night | American Woodcock, y 0.878-0.978, x 0.220-0.330 | 50% 50% -> **50% 100%** | 0.802-1.000 | Woodcock fully inside the crop window on the icy shoreline (previously below the crop entirely). See the residual note below. |

The same values hold on mobile: the mobile crop shows a taller
fraction of the artwork (42.6% at 390px width), and every animal
above remains inside the mobile window (verified for the current
season, Autumnal day and night; the geometry was checked for all
six slots across phone, tablet, and desktop widths).

## Trade-offs forced, per the owner's priority rule

- **Autumnal day and Hibernal day:** the treeline band and the
  ground-level animal are mutually exclusive in a crop this shallow;
  the animal won. The crops now sit on the lake / snow surface with
  the shoreline at the top edge. The treeline is present only as
  shore-edge trunks and rocks.
- **Autumnal night:** the crescent moon (y 0.458-0.520) cannot
  coexist with the beaver in the crop; the moon is out of frame.
- **Prevernal night:** the crescent moon (y 0.428-0.491) likewise
  cannot coexist with the woodcock; the moon is out of frame.
- **Hibernal night:** no trade-off forced - owl and moon share the
  crop window. Note the moon's in-window position falls behind the
  translucent title bubble (below), so it reads faintly through the
  panel; the owl is unobstructed.
- **Prevernal day:** the perched American Robin at the artwork's
  bottom-left corner (y 0.808-0.914) cannot share the strip with
  the flying robins; the species is shown by the two in flight. Of
  those, the upper robin is fully clear of the title bubble; the
  lower one crosses behind the bubble's right edge and reads
  through its translucency.

## Residual note - the title bubble and the Prevernal night woodcock

One limitation focal tuning cannot remove: with `object-fit: cover`
the artwork's full width is always shown, so an animal's horizontal
position is fixed. The woodcock stands at the artwork's bottom-left
(x 0.220-0.330), which is exactly where the Phase 2 title bubble
sits (measured in-browser: x 21-409px, y 58-135px of the 1136x150px
desktop masthead; the woodcock's in-strip rect at 50% 100% is
x 250-375px, y 58-133px). The bird is therefore inside the crop but
largely behind the translucent, backdrop-blurred title panel, where
it reads as a dim mottled shape rather than a clear bird, in both
appearances (see screenshots 95 and 98). Before this fix it was
below the crop and not present at all. Making it fully clear would
require moving or shrinking the title panel - a layout change
outside this fix's authorized scope (focal tuning and, if needed,
masthead height only). The same bubble geometry veils the lower
strip on mobile, where the bubble spans most of the strip's width:
the Autumnal animals remain in the mobile crop (screenshots 96-97),
the swan reading clearly through the panel and the darker beaver
more faintly.

## Screenshots (browser-validation/, new filenames)

Masthead-element captures, desktop 1280px, light appearance unless
noted, stubbed season/period per slot:

- `90-masthead-fix-autumnal-day-desktop-light.png` - swan in frame
- `91-masthead-fix-autumnal-night-desktop-light.png` - beaver in frame
- `92-masthead-fix-hibernal-day-desktop-light.png` - fisher in frame
- `93-masthead-fix-hibernal-night-desktop-light.png` - owl in frame
- `94-masthead-fix-prevernal-day-desktop-light.png` - flying robins in frame
- `95-masthead-fix-prevernal-night-desktop-light.png` - woodcock in crop (behind title bubble, see residual note)
- `96-masthead-fix-autumnal-day-mobile-light.png` - current season, mobile
- `97-masthead-fix-autumnal-night-mobile-light.png` - current season, mobile
- `98-masthead-fix-prevernal-night-desktop-dark.png` - woodcock slot, dark appearance (same residual)
- `99-masthead-fix-autumnal-day-desktop-light-full.png` - full page context: masthead, nav, and Home dashboard unchanged in composition
- `100-masthead-fix-prevernal-night-desktop-light-full.png` - full page context for the woodcock slot
- `masthead-fix-summary.json` - per-scenario stubbed season/period, computed object-position, and measured masthead/title-bubble geometry recorded during capture

Capture script: `~/workspace/pw-tools/masthead-shots.mjs` (outside
the packaged tree; same pinned Chrome, local-only request policy,
clock/weather stubbing, and IndexedDB seeding as the acceptance
harness).

## Tests

- Unit suite: **230 passed, 0 failed, 0 skipped** (unchanged from
  the Phase 2 baseline of 230; run with TCUS_GEOMETRY_MASTER set, so
  the geometry provenance test ran). No test assertions were
  changed: no test pinned the old focal values, and no masthead
  geometry (height, width, composition) changed.
- Browser suite (pinned Chrome acceptance harness): **114 passed,
  0 failed, 0 skipped** (unchanged from the Phase 2 baseline of
  114).

## Changed files

- `styles.css` - the six per-banner `object-position` values and
  their explanatory comment. Nothing else.
- `PHASE-2-MASTHEAD-FIX-REPORT.md` - this addendum (new).
- `browser-validation/` - the screenshots and summary JSON listed
  above (new); the acceptance harness also refreshed its own
  numbered screenshots during the suite run, as it does on every
  run.

Protected files verified byte-identical after the change:
`src/data.js` MD5 1506decf99734a8d80c0064bab41ab75,
`src/find-a-species.js` MD5 eadd8b52277b0e5e2443212cc66cc6fc,
`src/profiles.js` MD5 9788523017eed0428a13333381b98a8a.
No JavaScript file was modified at all.

## Package

One complete ZIP reissued at
`~/workspace/unobserved-species-dashboard.zip`, extracted and diffed
identical to the tested tree (size, MD5, and SHA-256 in the delivery
summary). Nothing was deployed, committed, pushed, or uploaded;
GitHub was not touched.
