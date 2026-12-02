# Stage 2B.1 Independent Review Corrections

**Disposition:** corrected review copy for owner review. The supplied
candidate ZIP remains unchanged. No commit, push, deployment, or live-site
change was made. Stage 2B.2 remains unauthorized.

## Corrections

- `src/targets.js` now stores new Speculative-origin targets as `{ key,
  origin }` records. This preserves origin across reloads for both `gbif:`
  and `inat:` keys. Existing Stage 2A numeric targets and previously written
  string values remain readable and retain their original stored forms.
- `index.html` gives the four species-list controls `tablist`/`tab` semantics,
  initial `aria-selected` state, roving tab stops, and labelled tab panels.
  The shared list panel label changes between Unobserved and Targets.
- `src/app.js` synchronizes selected state after feature activation and adds
  Left/Right/Up/Down, Home, and End keyboard activation for the species tabs.
- `tests/stage2b1.test.mjs` adds Target-origin reload/current-category checks
  and pins the tab semantics and keyboard bindings. Existing header-navigation
  and shell markup tests were updated for the tablist's new ID.
- `STAGE-2B1-REPORT.md` corrects the Target persistence description and marks
  the existing mobile screenshot as invalid evidence for the Speculative view.

## Independently reproduced checks

- Corrected-copy unit suite: **255 passed, 0 failed, 0 skipped** across 25 test
  files. This run used a temporary copy and a Windows-only test-helper URL
  adjustment; no test helper or candidate source was changed in this package.
- Frozen Stage 2A baseline unit suite: **238 passed, 0 failed, 0 skipped** in
  the same temporary-copy setup.
- All protected Stage 1/Stage 2A hashes match the frozen baseline.
- The supplied candidate ZIP passed archive entry reads. The original
  candidate and frozen baseline ZIPs were not modified.

## Still outstanding

- The supplied `103-speculative-placeholder-mobile.png` shows Home selected;
  it is not a mobile Speculative-state capture. Mobile Speculative behavior
  remains explicitly unverified.
- The corrected copy's headless browser suite was not rerun. The original
  candidate's 133/133 result is Muse-reported; its packaged result file
  contains 126/126 passing records, including its original ten Stage 2B.1
  records.
- A visible-browser accessibility-tree check of selected state and keyboard
  interaction remains required before acceptance. Unit tests verify markup
  and wiring, not assistive-technology behavior.
- Target search currently filters pool targets but does not filter any
  Speculative rows appended to the cross-category Targets view. The
  production Speculative provider is empty in 2B.1; keep this behavior under
  review before a populated Speculative list is authorized.
- No live API, deployed-site, or real-device acceptance was performed.

## Follow-up review gates (2026-11-30)

The owner-approved follow-up directive is aligned with the Stage 2B.1
scope and the prior review clarifications. This follow-up changes only the
separate corrected review copy; the original candidate and frozen baseline
remain unchanged.

### Targets search correction

- `src/speculative.js` adds `passesSpeculativeSearch`, using the same
  case-insensitive substring matching over common and scientific names as
  the pool's existing Targets search fields.
- `src/app.js` applies the current `#target-search` query before appending
  Speculative-origin rows. It does not populate the production provider,
  qualify species, or change origin metadata.
- `tests/stage2b1.test.mjs` adds focused coverage for matching and
  nonmatching pool and Speculative rows, empty-query restoration, the
  production render path, and origin persistence through reload.
- Focused Stage 2B.1 test file: **18 passed, 0 failed, 0 skipped**.

### Reproduced unit results

- Full suite: **255 passed, 0 failed, 1 skipped (256 total)** across 25
  test files. The skip is the geometry provenance test, which needs the
  unavailable master geometry file.
- The full run used a temporary copy and changed only that temporary
  copy's Windows URL construction in `tests/helpers.mjs` from
  `import(pathToFileURL(tmpUrl.pathname).href)` to `import(tmpUrl.href)`.
  The corrected review copy's helper was unchanged.

### Browser and accessibility evidence

- The corrected copy was opened from its local server in the ChatGPT
  in-app browser. The app began its normal iNaturalist refresh. After the
  browser inspection service timed out, the app displayed
  `Progress so far is saved; Sync now resumes.` The Sync now control
  resumed the saved checkpoint and the page reached **Last synced Nov 30,
  2026, 10:45 PM**, with a pool of 4,208 species. This confirms the app's
  existing resumable-sync behavior in this local session; it is not a
  separate API conformance test.
- At the ready state, the visible DOM had a `tablist` and four visible
  `tab` controls in order: Unobserved, Speculative, Recently Found,
  Targets. Unobserved was selected by default, had `tabindex=0`, and the
  visible shared panel was labelled by `tab-unobserved`. The other three
  tabs had `aria-selected=false` and `tabindex=-1`; their `aria-controls`
  referred to the corresponding panels.
- Keyboard verification on the rendered page passed: Right moved
  Unobserved to Speculative; Down moved to Recently Found; Left returned
  to Speculative; Up returned to Unobserved; Home selected Unobserved;
  End selected Targets. After each move, the focused tab was selected,
  was the sole `tabindex=0` stop, and its corresponding panel was shown.
  The shared list panel label changed to `tab-targets` on Targets. Home
  and End focused tabs matched `:focus-visible` and showed a solid focus
  outline. No assistive technology was used.
- At the in-app browser's **383 × 526 CSS-pixel viewport** (368-pixel
  document content width after scrollbar), Speculative was selected and
  showed the explanatory empty state, with no rows. Document scroll width
  equalled client width (368), so no horizontal overflow was present.
  A full-page mobile capture is included at
  `browser-validation/110-speculative-placeholder-mobile-reviewed-full.jpg`.
  This is responsive browser emulation, not a real-device test.
- The selected mobile Speculative view retained the existing Home
  dashboard above the tab panel, including the natural-language weather
  outlook; no hourly temperature strip appeared. The empty Speculative
  provider remained empty.
- The corrected-copy headless browser suite was **not run**: the package
  has no browser-suite runner (`package.json` exposes unit and
  live-acceptance scripts only; `browser-validation` contains previous
  records/screenshots, not the suite runner). The previous candidate's
  reported 133/133 and packaged 126/126 results remain inherited,
  pre-correction evidence only. No assistive-technology test was
  performed.
- No complete headless browser runner was present in the corrected package
  (`package.json` has unit and live-acceptance scripts only; the packaged
  `browser-validation` directory contains results and screenshots, not the
  suite runner). The corrected-copy headless browser suite therefore was
  **not run**. The previous candidate's reported 133/133 and packaged
  126/126 results remain inherited, pre-correction evidence only.

### Protected and external-state checks

- All nine Stage 1/Stage 2A protected source-file MD5 hashes still match
  the frozen baseline manifest.
- Original candidate ZIP SHA-256 remains
  `719c70425b7525452635a87e126c54013b1663438b7e260e8b5e9aa25954a7be`;
  frozen Stage 2A baseline ZIP SHA-256 remains
  `39be1aa50c54bf73fd15fb8eca922a4657de78ad5a2b9d95d848e252a58b887d`.
- No commit, push, deployment, or live-site modification occurred. The
  local browser page was closed after evidence capture.
