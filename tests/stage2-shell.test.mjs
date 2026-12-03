/* Stage 2A final correction - the generic, feature-driven shell.
 *
 * The shell mechanism lives in src/shell.js and is what src/app.js
 * actually runs: shellEntries() composes entry points from the
 * registry + saved layout + live context, applyShellEntries() applies
 * them to the page, and resolveOpen()/tabViewVisibility() decide every
 * open. These tests exercise THAT mechanism - against a stand-in DOM
 * implementing exactly the DOM surface applyShellEntries uses
 * (querySelectorAll, getAttribute, style, appendChild) - plus static
 * checks that the real markup and the real app carry the generic
 * contract (data-feature-entry attributes; no hard-coded mappings).
 *
 * The eight acceptance points from the review:
 *   1. Existing tab and pill entry points render in their established
 *      order. (The established order itself changed under the
 *      owner-authorized navigation changes, 2026-11-30: the header
 *      bar now reads Home, Find a Species, Information, Map - the
 *      Phase 2 order, superseding the same morning's earlier order,
 *      with the Find a Species label restored by Stage 2B.1 after a
 *      day as "Discover" - and the tab row holds the four species
 *      categories Unobserved, Speculative, Recently Found, Targets
 *      since Stage 2B.1 (previously Recently observed and Targets).
 *      Tests 1/1b assert the current order; the mechanism - order
 *      comes from the registry + saved layout - is unchanged, with
 *      one Phase 2 addition: src/layout.js normalizes the four
 *      primary pages to their approved relative order inside every
 *      validated layout, which is why test 2's primary-page sequence
 *      follows the approved order while its tab sequence still
 *      follows the saved order exactly.)
 *   2. Changing saved layout order changes the actual shell
 *      entry-point order.
 *   3. Disabling a feature removes its entry point.
 *   4. An unavailable dependency prevents the feature from opening.
 *   5. A newly registered feature is added and enabled without
 *      modifying the shared shell or adding a feature-specific
 *      mapping.
 *   6. A feature with its own valid entry point and view opens
 *      through the generic mechanism.
 *   7. A feature without a view implementation does not produce a
 *      broken or misleading entry point.
 *   8. Blank-installation behavior remains intact.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadConfig } from './helpers.mjs';
import { createFeatureRegistry, registerFeature, buildFeatureContext } from '../src/features.js';
import { buildDefaultLayout, validateLayout } from '../src/layout.js';
import { buildProfileRegistry, createSessionState, createBlankInstallation, createBlankSessionState, weatherContextForProfile } from '../src/profiles.js';
import { shellEntries, applyShellEntries, resolveOpen, tabViewVisibility, ENTRY_ATTRIBUTE, VIEW_ATTRIBUTE } from '../src/shell.js';

const config = await loadConfig();

function configuredContext(overrides = {}) {
  const registry = buildProfileRegistry(config);
  const session = createSessionState(registry);
  return buildFeatureContext({
    registry, session,
    providers: {
      speciesPool: [],
      userTargets: new Set(),
      weatherContext: weatherContextForProfile(registry.geographicProfiles[0]),
      ...overrides
    }
  });
}

// --- Stand-in DOM ------------------------------------------------------------
// Implements only what src/shell.js touches. Elements form a tree;
// appendChild re-parents (moves) a child exactly as the real DOM does,
// which is what the shell's re-sequencing relies on.
class FakeElement {
  constructor(tag = 'div') {
    this.tagName = tag;
    this.children = [];
    this.parentNode = null;
    this.attributes = new Map();
    this.style = {};
    const classes = new Set();
    this.classList = {
      add: (...cs) => cs.forEach(c => classes.add(c)),
      remove: (...cs) => cs.forEach(c => classes.delete(c)),
      toggle: (c, force) => { const on = force === undefined ? !classes.has(c) : !!force; on ? classes.add(c) : classes.delete(c); return on; },
      contains: c => classes.has(c)
    };
  }
  getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  appendChild(child) {
    if (child.parentNode) child.parentNode.children = child.parentNode.children.filter(c => c !== child);
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  querySelectorAll(selector) {
    const m = /^\[([a-z-]+)(?:="([^"]*)")?\]$/.exec(selector);
    assert.ok(m, `stand-in DOM only supports attribute selectors, got: ${selector}`);
    const [, attr, value] = m;
    const out = [];
    const walk = el => { for (const c of el.children) { if (c.getAttribute(attr) !== null && (value === undefined || c.getAttribute(attr) === value)) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
}

// A fake homepage mirroring index.html: the header navigation bar
// (the four page entry points - Home, Find a Species, Information,
// Map - in page order; returned as `actions`, the name the shell
// tests have always used for the header entry container), a tab nav
// (the four species-list tab entry points - Unobserved, Speculative,
// Recently Found, Targets - in page order; Unobserved's button is a
// second entry point for the unobserved-species feature, whose Home
// entry sits in the bar), and the seven view sections, each tagged
// data-feature-view with its owning feature ids exactly as in
// index.html. The view sections matter since the Phase 1 safeguard:
// applyShellEntries verifies every declared view against the tagged
// elements present in the page, so a stand-in page without them would
// (correctly) hide everything. (Structure updated for the
// owner-authorized header navigation changes, 2026-11-30: previously
// the header held a hero-actions row of the three pills and the tab
// nav held all three tabs; Stage 2B.1 added the Unobserved and
// Speculative buttons to the tab nav.)
function fakeHomepage() {
  const root = new FakeElement('div');
  const actions = new FakeElement('nav');
  for (const id of ['unobserved-species', 'find-a-species', 'information', 'area-map']) {
    const b = new FakeElement('button');
    b.setAttribute(ENTRY_ATTRIBUTE, id);
    actions.appendChild(b);
  }
  const nav = new FakeElement('nav');
  for (const id of ['unobserved-species', 'speculative-species', 'recently-observed', 'saved-targets']) {
    const b = new FakeElement('button');
    b.setAttribute(ENTRY_ATTRIBUTE, id);
    nav.appendChild(b);
  }
  root.appendChild(actions);
  root.appendChild(nav);
  const main = new FakeElement('main');
  for (const [viewId, owners] of [
    ['list-view', 'unobserved-species saved-targets'],
    ['speculative-view', 'speculative-species'],
    ['recent-view', 'recently-observed'],
    ['targets-view', 'saved-targets'],
    ['find-view', 'find-a-species'],
    ['info-view', 'information'],
    ['map-view', 'area-map']
  ]) {
    const s = new FakeElement('section');
    s.setAttribute('id', viewId);
    s.setAttribute(VIEW_ATTRIBUTE, owners);
    main.appendChild(s);
  }
  root.appendChild(main);
  return { root, actions, nav };
}

const entryOrder = container => container.children
  .filter(c => c.getAttribute(ENTRY_ATTRIBUTE))
  .map(c => c.getAttribute(ENTRY_ATTRIBUTE));
const entryEl = (root, id) => root.querySelectorAll(`[${ENTRY_ATTRIBUTE}]`)
  .find(e => e.getAttribute(ENTRY_ATTRIBUTE) === id);

// --- 1. Original order --------------------------------------------------------

test('shell 1: entry points render in the authorized navigation order', () => {
  const registry = createFeatureRegistry();
  const entries = shellEntries(buildDefaultLayout(registry), registry, configuredContext());
  // Stage 2B.1: the tab surface is the four species categories in
  // their approved order.
  assert.deepEqual(entries.filter(e => e.surface === 'tab').map(e => e.featureId),
    ['unobserved-species', 'speculative-species', 'recently-observed', 'saved-targets']);
  assert.deepEqual(entries.filter(e => e.surface === 'pill').map(e => e.featureId),
    ['find-a-species', 'information', 'area-map']);
  const { root, actions, nav } = fakeHomepage();
  const summary = applyShellEntries(root, entries);
  // The header navigation bar: Home, Find a Species, Information, Map.
  assert.deepEqual(entryOrder(actions), ['unobserved-species', 'find-a-species', 'information', 'area-map']);
  // The tab row: Unobserved, Speculative, Recently Found, Targets.
  assert.deepEqual(entryOrder(nav), ['unobserved-species', 'speculative-species', 'recently-observed', 'saved-targets']);
  assert.deepEqual(summary.presented, registry.ids());
  assert.deepEqual(summary.hidden, []);
  for (const el of root.querySelectorAll(`[${ENTRY_ATTRIBUTE}]`)) assert.equal(el.style.display, '');
});

test('shell 1b: the real markup carries the generic contract in the navigation order', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const entriesIn = fragment => [...fragment.matchAll(/data-feature-entry="([^"]+)"/g)].map(m => m[1]);
  const tabsStart = html.indexOf('<nav id="species-tabs"');
  const navFragment = html.slice(tabsStart, html.indexOf('</nav>', tabsStart));
  // Fragment boundary: the header navigation bar is a nav element of
  // its own inside the header (it replaced the hero-actions row in
  // the 2026-11-30 navigation change).
  const actionsFragment = html.slice(html.indexOf('<nav class="header-nav"'), html.indexOf('</nav>', html.indexOf('<nav class="header-nav"')));
  // Stage 2B.1: the tab row's markup carries the four category tabs
  // in approved order (previously Recently observed and Targets only).
  assert.deepEqual(entriesIn(navFragment), ['unobserved-species', 'speculative-species', 'recently-observed', 'saved-targets']);
  assert.deepEqual(entriesIn(actionsFragment), ['unobserved-species', 'find-a-species', 'information', 'area-map']);
  // Every view a built-in feature declares is tagged as that feature's
  // view in the markup (a view may serve two features, as list-view
  // serves Unobserved and Targets).
  const viewOwners = new Map();
  for (const m of html.matchAll(/<section id="([^"]+)"[^>]*data-feature-view="([^"]+)"/g)) {
    viewOwners.set(m[1], m[2].split(' '));
  }
  const registry = createFeatureRegistry();
  for (const feature of registry.list()) {
    for (const view of feature.entryPoint.views) {
      assert.ok(viewOwners.get(view)?.includes(feature.id), `${view} must be tagged as a view of ${feature.id}`);
    }
  }
  // The app consumes the generic shell and keeps no hard-coded mapping.
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.ok(!app.includes('TAB_FOR_FEATURE') && !app.includes('PILL_FOR_FEATURE'));
  assert.ok(app.includes("from './shell.js'"));
  assert.ok(app.includes('[data-feature-entry]'));
});

// --- 2. Saved layout order governs the shell ---------------------------------

test('shell 2: changing saved layout order changes the actual entry-point order', () => {
  const registry = createFeatureRegistry();
  const layout = buildDefaultLayout(registry);
  // Every feature's order is pinned explicitly, so the expected
  // sequence does not depend on the registry's default order values
  // (which changed under the 2026-11-30 navigation reorders).
  const explicit = { 'saved-targets': 0, 'recently-observed': 1, 'unobserved-species': 2, 'area-map': 3, 'information': 4, 'find-a-species': 5, 'speculative-species': 6 };
  layout.features = layout.features.map(f => ({ ...f, order: explicit[f.featureId] }));
  const entries = shellEntries(layout, registry, configuredContext());
  const { root, actions, nav } = fakeHomepage();
  applyShellEntries(root, entries);
  // Each container re-sequences its own entry points from the
  // validated layout: the tab row follows the saved order exactly
  // (Targets before Recently Found, as saved; Stage 2B.1 pinned the
  // Speculative tab last here, so it lands last - saved tab order
  // governs the row, as it always has). The header navigation bar
  // follows the Phase 2 layout rule instead: the four primary pages
  // are normalized to their approved relative order (Home, Find a
  // Species, Information, Map) within the positions they occupy, so
  // the saved scramble among them does not survive validation - that
  // normalization is the deliberate Phase 2 behavior this expectation
  // now records.
  assert.deepEqual(entryOrder(nav), ['saved-targets', 'recently-observed', 'unobserved-species', 'speculative-species']);
  assert.deepEqual(entryOrder(actions), ['unobserved-species', 'find-a-species', 'information', 'area-map']);
});

// --- 3. Disabled features lose their entry point ------------------------------

test('shell 3: disabling a feature removes its entry point and blocks opening', () => {
  const registry = createFeatureRegistry();
  const layout = buildDefaultLayout(registry);
  layout.features = layout.features.map(f => f.featureId === 'find-a-species' ? { ...f, enabled: false } : f);
  const entries = shellEntries(layout, registry, configuredContext());
  const { root, actions } = fakeHomepage();
  const summary = applyShellEntries(root, entries);
  assert.equal(entryEl(root, 'find-a-species').style.display, 'none');
  assert.ok(!summary.presented.includes('find-a-species'));
  assert.ok(summary.hidden.includes('find-a-species'));
  assert.deepEqual(entryOrder(actions).filter(id => id !== 'find-a-species'), ['unobserved-species', 'information', 'area-map']);
  assert.deepEqual(resolveOpen(entries, 'find-a-species'), { ok: false, reason: 'not-in-plan', featureId: 'find-a-species' });
});

// --- 4. Dependency gating prevents opening ------------------------------------

test('shell 4: an unavailable dependency hides the entry point and prevents opening', () => {
  const registry = createFeatureRegistry();
  const entries = shellEntries(buildDefaultLayout(registry), registry, configuredContext({ speciesPool: null }));
  const gated = entries.find(e => e.featureId === 'unobserved-species');
  assert.equal(gated.runnable, false);
  assert.deepEqual(gated.missing, ['species-pool']);
  const { root } = fakeHomepage();
  applyShellEntries(root, entries);
  assert.equal(entryEl(root, 'unobserved-species').style.display, 'none');
  assert.deepEqual(resolveOpen(entries, 'unobserved-species'),
    { ok: false, reason: 'dependencies-missing', featureId: 'unobserved-species', missing: ['species-pool'] });
  // A feature whose dependencies ARE met still opens.
  assert.equal(resolveOpen(entries, 'saved-targets').ok, true);
});

// --- 5. New features join without touching the shell ---------------------------

test('shell 5: a newly registered feature is added and enabled with no shell change and no mapping', async () => {
  const registry = createFeatureRegistry();
  registerFeature(registry, {
    id: 'field-journal', name: 'Field journal', description: 'Field notes.',
    dependencies: ['user-profile'], settings: {}, surface: 'pill',
    entryPoint: { label: 'Field journal', views: ['journal-view'] }
  });
  // A layout saved before the feature existed appends it disabled; the
  // user enabling it in the layout is the only further step.
  const validated = validateLayout(buildDefaultLayout(createFeatureRegistry()), registry);
  assert.ok(!shellEntries(validated, registry, configuredContext()).some(e => e.featureId === 'field-journal'));
  const enabled = { ...validated, features: validated.features.map(f => f.featureId === 'field-journal' ? { ...f, enabled: true } : f) };
  const entries = shellEntries(enabled, registry, configuredContext());
  // The feature supplies its own markup - the entry-point element AND
  // the view element its entryPoint names (the documented contract;
  // since the Phase 1 safeguard the shell verifies declared views
  // against the page). The shell discovers both through the generic
  // attributes alone.
  const { root, actions } = fakeHomepage();
  const btn = new FakeElement('button');
  btn.setAttribute(ENTRY_ATTRIBUTE, 'field-journal');
  actions.appendChild(btn);
  const view = new FakeElement('section');
  view.setAttribute('id', 'journal-view');
  view.setAttribute(VIEW_ATTRIBUTE, 'field-journal');
  root.appendChild(view);
  const summary = applyShellEntries(root, entries);
  assert.ok(summary.presented.includes('field-journal'));
  assert.equal(btn.style.display, '');
  assert.deepEqual(entryOrder(actions), ['unobserved-species', 'find-a-species', 'information', 'area-map', 'field-journal']);
  // Proof no mapping was added anywhere: the shell source names no
  // feature at all - not the new one, not any built-in.
  const shell = await readFile(new URL('../src/shell.js', import.meta.url), 'utf8');
  for (const id of [...createFeatureRegistry().ids(), 'field-journal']) {
    assert.ok(!shell.includes(id), `shell.js must not name feature ${id}`);
  }
});

// --- 6. Opening through the generic mechanism ----------------------------------

test('shell 6: a feature with its own entry point and view opens through the generic mechanism', () => {
  const registry = createFeatureRegistry();
  registerFeature(registry, {
    id: 'field-notes', name: 'Field notes', description: 'Notes tab.',
    dependencies: ['user-profile'], settings: {}, surface: 'tab',
    entryPoint: { label: 'Field notes', views: ['notes-view'] }
  });
  const layout = validateLayout(buildDefaultLayout(createFeatureRegistry()), registry);
  const enabled = { ...layout, features: layout.features.map(f => f.featureId === 'field-notes' ? { ...f, enabled: true } : f) };
  const entries = shellEntries(enabled, registry, configuredContext());
  // The generic open resolution: allowed, at the tab surface, into the
  // feature's own declared view.
  assert.deepEqual(resolveOpen(entries, 'field-notes'),
    { ok: true, featureId: 'field-notes', surface: 'tab', views: ['notes-view'], label: 'Field notes' });
  // Tab activation shows exactly the feature's views among the
  // shell-managed tab views - the computation the app's dispatcher
  // applies verbatim.
  const vis = tabViewVisibility(entries, 'field-notes');
  assert.deepEqual(vis.show, ['notes-view']);
  // Stage 2B.1: the tab-view union includes the Speculative view.
  assert.deepEqual(vis.hide, ['list-view', 'speculative-view', 'recent-view', 'targets-view']);
  const views = new Map(['list-view', 'speculative-view', 'recent-view', 'targets-view', 'notes-view'].map(id => {
    const el = new FakeElement('section');
    if (id !== 'list-view') el.classList.add('hidden');
    return [id, el];
  }));
  for (const id of vis.hide) views.get(id).classList.add('hidden');
  for (const id of vis.show) views.get(id).classList.remove('hidden');
  assert.deepEqual([...views].filter(([, el]) => !el.classList.contains('hidden')).map(([id]) => id), ['notes-view']);
  // The established tab behavior is the same mechanism: Targets shows
  // the shared list view plus its own section; Unobserved the list only.
  assert.deepEqual(tabViewVisibility(entries, 'saved-targets').show, ['list-view', 'targets-view']);
  assert.deepEqual(tabViewVisibility(entries, 'unobserved-species').show, ['list-view']);
  assert.deepEqual(resolveOpen(entries, 'information'),
    { ok: true, featureId: 'information', surface: 'pill', views: ['info-view'], label: 'Information' });
});

// --- 7. No view implementation, no entry point ---------------------------------

test('shell 7: a feature without a view implementation produces no entry point', () => {
  const registry = createFeatureRegistry();
  registerFeature(registry, {
    id: 'ghost-feature', name: 'Ghost', description: 'Registered and surfaced, but no view exists yet.',
    dependencies: [], settings: {}, surface: 'pill'
    // no entryPoint: no view implementation
  });
  const layout = validateLayout(buildDefaultLayout(createFeatureRegistry()), registry);
  const enabled = { ...layout, features: layout.features.map(f => f.featureId === 'ghost-feature' ? { ...f, enabled: true } : f) };
  const entries = shellEntries(enabled, registry, configuredContext());
  const ghost = entries.find(e => e.featureId === 'ghost-feature');
  assert.equal(ghost.hasView, false);
  assert.equal(ghost.presentable, false);
  // Even if markup for it somehow exists, the shell hides it rather
  // than presenting a button that opens nothing.
  const { root, actions } = fakeHomepage();
  const btn = new FakeElement('button');
  btn.setAttribute(ENTRY_ATTRIBUTE, 'ghost-feature');
  actions.appendChild(btn);
  const summary = applyShellEntries(root, entries);
  assert.equal(btn.style.display, 'none');
  assert.ok(!summary.presented.includes('ghost-feature'));
  assert.deepEqual(resolveOpen(entries, 'ghost-feature'),
    { ok: false, reason: 'no-view-implementation', featureId: 'ghost-feature' });
  // The contract itself is validated: a malformed entryPoint throws.
  assert.throws(() => registerFeature(createFeatureRegistry(), {
    id: 'bad-entry', name: 'Bad', description: 'Bad.', dependencies: [], settings: {}, surface: 'pill',
    entryPoint: { label: 'Bad', views: [] }
  }), /non-empty views/);
});

// --- 9. Active state stays synchronized with the visible, active feature ------
// Regression test for the defect recorded by the Phase 2 browser run
// (BROWSER-VALIDATION.md, results.json check "DEFECT (minor): hidden
// entry point retains the active class"): the Unobserved tab button is
// statically marked active in index.html; when its feature is disabled
// in the saved layout, the shell hid the button but left the `active`
// class on it, while the visible fallback tab was the real active
// feature. (The fallback's identity follows the tab order: Recently
// observed in Stage 2A; since Stage 2B.1 the Speculative tab is the
// next tab in the row, so it is the fallback now - the invariant is
// the same.) The invariant: the shell hides an entry
// point for ANY reason - disabled, gated, view-less, missing-view, or
// unregistered - and a hidden entry point must not retain `active`;
// a presented entry point's active state is activation's business and
// the shell must not strip it.

test('shell 9: disabling the active tab strips active from its hidden entry point; the visible fallback keeps it', () => {
  const registry = createFeatureRegistry();
  const { root } = fakeHomepage();
  const unobservedBtn = entryEl(root, 'unobserved-species');
  const fallbackBtn = entryEl(root, 'speculative-species');
  // Mirror index.html: the Unobserved button starts out marked active.
  unobservedBtn.classList.add('active');

  // Step 1: default layout - Unobserved is presented and legitimately
  // active; the shell leaves a presented entry point's active state
  // alone.
  let entries = shellEntries(buildDefaultLayout(registry), registry, configuredContext());
  applyShellEntries(root, entries);
  assert.equal(unobservedBtn.style.display, '');
  assert.equal(unobservedBtn.classList.contains('active'), true);

  // Step 2: the saved layout now disables Unobserved (the browser
  // scenario). The shell hides its entry point - and must not leave
  // the active class behind on the hidden button.
  const layout = buildDefaultLayout(registry);
  layout.features = layout.features.map(f => f.featureId === 'unobserved-species' ? { ...f, enabled: false } : f);
  entries = shellEntries(layout, registry, configuredContext());
  const summary = applyShellEntries(root, entries);
  assert.equal(unobservedBtn.style.display, 'none');
  assert.ok(summary.hidden.includes('unobserved-species'));
  assert.equal(unobservedBtn.classList.contains('active'), false,
    'a hidden entry point must not retain the active class');
  // Opening behavior matches presentation: the disabled feature
  // refuses to open, and the fallback tab is the first presented tab
  // (Stage 2B.1: Speculative, the next tab in the row).
  assert.deepEqual(resolveOpen(entries, 'unobserved-species'),
    { ok: false, reason: 'not-in-plan', featureId: 'unobserved-species' });
  const fallback = entries.find(e => summary.presented.includes(e.featureId) && e.surface === 'tab');
  assert.equal(fallback.featureId, 'speculative-species');
  assert.equal(resolveOpen(entries, 'speculative-species').ok, true);

  // Step 3: activation marks the visible fallback tab active (what
  // the app's activation path does); re-applying the shell must
  // preserve the presented tab's active class and keep the hidden
  // disabled tab free of it - exactly one visible active feature.
  fallbackBtn.classList.add('active');
  applyShellEntries(root, entries);
  assert.equal(fallbackBtn.style.display, '');
  assert.equal(fallbackBtn.classList.contains('active'), true,
    'the visible fallback tab retains the active class');
  assert.equal(unobservedBtn.style.display, 'none');
  assert.equal(unobservedBtn.classList.contains('active'), false);
});

test('shell 9b: a dependency-gated tab also loses the active class when the shell hides it', () => {
  const registry = createFeatureRegistry();
  const { root } = fakeHomepage();
  const unobservedBtn = entryEl(root, 'unobserved-species');
  unobservedBtn.classList.add('active');
  // No species pool: Unobserved is in the plan but not runnable, so
  // the shell hides its entry point - the same active-state invariant
  // applies whatever the reason for hiding.
  const entries = shellEntries(buildDefaultLayout(registry), registry, configuredContext({ speciesPool: null }));
  applyShellEntries(root, entries);
  assert.equal(unobservedBtn.style.display, 'none');
  assert.equal(unobservedBtn.classList.contains('active'), false,
    'a gated (hidden) entry point must not retain the active class');
});

// --- 8. Blank installation remains intact ---------------------------------------

test('shell 8: on a blank installation the shell presents nothing and opens nothing', () => {
  const registry = createFeatureRegistry();
  const blankContext = buildFeatureContext({
    registry: createBlankInstallation(), session: createBlankSessionState(), providers: {}
  });
  assert.equal(blankContext.blank, true);
  const entries = shellEntries(buildDefaultLayout(registry), registry, blankContext);
  assert.ok(entries.every(e => !e.runnable));
  const { root } = fakeHomepage();
  const summary = applyShellEntries(root, entries);
  assert.deepEqual(summary.presented, []);
  for (const el of root.querySelectorAll(`[${ENTRY_ATTRIBUTE}]`)) assert.equal(el.style.display, 'none');
  for (const feature of registry.list()) {
    const res = resolveOpen(entries, feature.id);
    assert.equal(res.ok, false, `${feature.id} must not open on a blank installation`);
    assert.equal(res.reason, 'dependencies-missing');
  }
});
