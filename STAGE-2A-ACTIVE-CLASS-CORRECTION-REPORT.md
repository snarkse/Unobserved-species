# Stage 2A - Active-Class Correction Report

Date: 2026-11-30 (America/New_York). Scope: the single targeted
correction Elijah approved after accepting the Phase 2 browser
validation results. Local working copy
(`~/workspace/unobserved-species-candidate/`) only. No deploy, no git
push/fetch, no GitHub writes, no aesthetic changes, no scope
expansion.

## The defect

Found by the Phase 2 real-browser run and recorded in
`BROWSER-VALIDATION.md` and `browser-validation/results.json` as
"DEFECT (minor): hidden entry point retains the active class":

When the active tab's feature is disabled in the saved layout and
the shell falls back to another tab, the hidden (display:none)
entry-point button of the disabled feature kept its `active` CSS
class. The visible active tab, the shown view, and all behavior
were correct; only class residue on an invisible element was wrong.

Root cause, in mechanism terms: the Unobserved tab button is
statically marked `class="tab active"` in `index.html`.
`applyShellEntries` (src/shell.js) hid the disabled feature's
button but never touched its classes, and the activation toggle in
`src/app.js` iterates only over features present in the current
plan - a disabled feature has no plan entry, so nothing ever
cleared its `active` class.

## The fix (generic)

One change, in `src/shell.js`, inside `applyShellEntries` - the
shell function that decides which entry points are presented:

- Every entry-point element the shell does **not** present now has
  the `active` class removed, in the same step that hides it. This
  applies uniformly to every reason an entry point is hidden:
  disabled in the layout, dependency-gated, view-less, blocked by
  the missing-view safeguard, or unregistered.
- Presented elements are untouched: which presented tab is active
  remains activation's decision (`activateTabFeature` in
  `src/app.js` already toggles `active` correctly across all
  in-plan tab entries), and the shell must not strip it.

The invariant is therefore enforced where visibility is decided:
**a hidden entry point never retains the active state; the active
state stays synchronized with the visible, active feature.** No
feature-specific IDs, mappings, branches, or exceptions were
introduced - the shell still names no feature. The module header
documentation was updated to state the invariant (two comment
blocks). `src/app.js` required no change.

Changed files:

- `src/shell.js` - the fix plus header documentation.
- `tests/stage2-shell.test.mjs` - two regression tests (below).
- `BROWSER-VALIDATION.md` - addendum recording this correction and
  the browser re-run.
- `browser-validation/` - `results.json` and all 13 screenshots
  refreshed by the re-run.
- `STAGE-2A-ACTIVE-CLASS-CORRECTION-REPORT.md` - this report.

## The regression test

`tests/stage2-shell.test.mjs`, exercised against the real shell
mechanism (`shellEntries` + `applyShellEntries` + `resolveOpen`)
with the file's stand-in DOM, mirroring the browser scenario:

- **shell 9** - the Unobserved entry element starts marked `active`
  (as in `index.html`). With the default layout it is presented and
  keeps `active`. The layout then disables Unobserved: the shell
  hides its entry point, and the test asserts the hidden button no
  longer carries `active`, that `resolveOpen` refuses it
  (`not-in-plan`), and that the fallback is the first presented tab
  (Recently observed). Activation's mark is then applied to the
  fallback element and the shell re-applied: the visible fallback
  retains `active` and stays visible; the hidden disabled tab stays
  free of it.
- **shell 9b** - the same invariant via a different hide reason: a
  dependency-gated tab (no species pool) carrying `active` loses it
  when the shell hides its entry point, proving the fix is generic
  across hide reasons rather than a disabled-feature special case.

Both tests were run **before** the fix and failed (the defect
reproduced); both pass after it.

## Unit test results (exact)

Full suite (`node --test tests/*.test.mjs`): **110 of 110 pass,
0 fail** (was 108; +2 regression tests). All source files pass
`node --check`. Per file:

- `tests/api.test.mjs`: 9 of 9 (Stage 1)
- `tests/migration.test.mjs`: 6 of 6 (Stage 1)
- `tests/pool.test.mjs`: 9 of 9 (Stage 1)
- `tests/profiles.test.mjs`: 22 of 22 (Stage 1)
- `tests/refresh.test.mjs`: 3 of 3 (Stage 1)
- `tests/find-a-species.test.mjs`: 17 of 17
- `tests/stage2-architecture.test.mjs`: 12 of 12
- `tests/stage2-corrections.test.mjs`: 11 of 11
- `tests/stage2-shell.test.mjs`: 11 of 11 (9 before + shell 9, 9b)
- `tests/stage2-shell-views.test.mjs`: 10 of 10

**Stage 1: 49 of 49 pass unchanged**, including the
checkpoint-fingerprint byte-identity test.

## Browser acceptance re-run

The complete suite was re-run on 2026-11-30 with the retained,
pinned setup - `cd ~/workspace/pw-tools && npm run test:browser`,
Chrome for Testing 158.0.8127.88 / Puppeteer 25.19.0, no new
downloads, fresh temporary profile (removed on completion), all
non-local requests blocked as before.

**Result: 24 of 24 checks pass.** The previously failing check is
resolved: in the fallback scenario the harness inspects every tab
entry element for hidden-but-`active` residue and records the
DEFECT check only when residue is observed - this run observed
none; the visible active tab is Recently observed and its view is
shown. (The earlier run's 25th record existed only because the
defect was present.) All other groups pass as in the accepted run:
default installation 10, Find a Species 2, feature shell 7,
responsive 2, blank installation 3. `results.json` and the 13
screenshots were refreshed. Headless validation remains real
rendering/interaction evidence, not a substitute for a manual test
in a visible browser; the unverified-behavior list in
`BROWSER-VALIDATION.md` is otherwise unchanged.

## Unchanged-behavior confirmations

- `src/find-a-species.js`: byte-identical to the Stage 2A final
  package - md5 `eadd8b52277b0e5e2443212cc66cc6fc`. Find a Species
  ranking, eligibility, caching, and weather logic untouched.
- Stage 1 behavior: `src/data.js` and `src/profiles.js` and all
  five Stage 1 test files (plus `tests/helpers.mjs`) are
  byte-identical to the supplied `unobserved-species-stage2a-final.zip`
  baseline. Observation collection, pagination, retries,
  checkpointing/fingerprinting, and migration behavior are
  unchanged.
- Total delta of the candidate against that baseline remains the
  previously delivered Phase 1 missing-view safeguard
  (`src/shell.js`, `src/app.js`, `tests/stage2-shell.test.mjs`,
  new `tests/stage2-shell-views.test.mjs`) plus this correction,
  which touches only `src/shell.js` and
  `tests/stage2-shell.test.mjs` on top of it.
- Preserved ZIPs re-verified after all work: Stage 1 md5
  `43f2d7a2844ab332f57a2ac1763f94a1`, Stage 2A final md5
  `a25b93c93937894628e59748dbfb0afc` - both unchanged.
