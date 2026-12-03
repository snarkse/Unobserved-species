/* Phase 2 (owner-approved, 2026-11-30): the shell's unified
 * activation mechanism and the saved-layout normalization.
 *
 * activationVisibility() / applyActivation() in src/shell.js are the
 * Phase 2 additions the directive approved - and the ONLY shell
 * change: they generalize tabViewVisibility across every surface so
 * the shell owns the authoritative active-page presentation state.
 * These tests pin: the exact show/hide set for each built-in feature,
 * the shared-view case (Targets owns list-view + targets-view),
 * page <-> tab exclusivity in both directions, active-entry
 * synchronization across surfaces, unknown/view-less features
 * activating nothing extra, generic behavior for a synthetic
 * feature, and - in src/layout.js - the normalization of saved
 * layouts to the approved primary-page order (Home, Discover,
 * Information, Map) with every other entry's relative order
 * preserved and no storage-format or version change.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from './helpers.mjs';
import { createFeatureRegistry, registerFeature, buildFeatureContext } from '../src/features.js';
import { buildDefaultLayout, validateLayout, PRIMARY_PAGE_ORDER, LAYOUT_KEY, LAYOUT_VERSION } from '../src/layout.js';
import { buildProfileRegistry, createSessionState, weatherContextForProfile } from '../src/profiles.js';
import { shellEntries, applyActivation, activationVisibility, tabViewVisibility, ENTRY_ATTRIBUTE, VIEW_ATTRIBUTE } from '../src/shell.js';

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
const defaultEntries = () => shellEntries(buildDefaultLayout(createFeatureRegistry()), createFeatureRegistry(), configuredContext());

// The shell-managed view union, in the order the entries declare
// them (registry order: Home, Speculative, Find a Species,
// Information, Map, Recently Found, Targets) - the order
// activationVisibility's hide lists follow. (Stage 2B.1 added the
// Speculative view and restored the Find a Species label; the
// mechanism is Phase 2's, unchanged.)
const ALL_VIEWS = ['list-view', 'speculative-view', 'find-view', 'info-view', 'map-view', 'recent-view', 'targets-view'];

// --- activationVisibility: exact sets ---------------------------------------

test('activation: each built-in feature shows exactly its declared views and hides every other managed view', () => {
  const entries = defaultEntries();
  const expected = {
    'unobserved-species': ['list-view'],
    'speculative-species': ['speculative-view'],
    'recently-observed': ['recent-view'],
    'saved-targets': ['list-view', 'targets-view'],
    'find-a-species': ['find-view'],
    'information': ['info-view'],
    'area-map': ['map-view']
  };
  for (const [id, show] of Object.entries(expected)) {
    const vis = activationVisibility(entries, id);
    assert.deepEqual(vis.show, show, `${id} show set`);
    assert.deepEqual(vis.hide, ALL_VIEWS.filter(v => !show.includes(v)), `${id} hide set`);
  }
});

test('activation: page -> tab closes the page view; tab -> page closes every tab view', () => {
  const entries = defaultEntries();
  // The Phase 1 defect paths, at the mechanism level: Map -> Home
  // must hide map-view; Find -> Home -> Targets must never leave
  // find-view or a stale tab view behind.
  assert.ok(activationVisibility(entries, 'unobserved-species').hide.includes('map-view'));
  assert.ok(activationVisibility(entries, 'unobserved-species').hide.includes('find-view'));
  const toTargets = activationVisibility(entries, 'saved-targets');
  assert.deepEqual(toTargets.show, ['list-view', 'targets-view']);
  assert.ok(toTargets.hide.includes('find-view') && toTargets.hide.includes('recent-view'));
  const toMap = activationVisibility(entries, 'area-map');
  assert.deepEqual(toMap.hide, ['list-view', 'speculative-view', 'find-view', 'info-view', 'recent-view', 'targets-view']);
});

test('activation: the shared list view survives a Home <-> Targets switch and only that switch', () => {
  const entries = defaultEntries();
  // list-view is declared by both features: it is in neither hide set.
  assert.ok(!activationVisibility(entries, 'unobserved-species').hide.includes('list-view'));
  assert.ok(!activationVisibility(entries, 'saved-targets').hide.includes('list-view'));
  // But Recently observed does not declare it, so it hides there.
  assert.ok(activationVisibility(entries, 'recently-observed').hide.includes('list-view'));
});

test('activation: unknown and view-less features show nothing and hide all managed views', () => {
  const entries = defaultEntries();
  assert.deepEqual(activationVisibility(entries, 'no-such-feature'), { show: [], hide: ALL_VIEWS });
  const registry = createFeatureRegistry();
  registerFeature(registry, { id: 'ghost-feature', name: 'Ghost', description: 'No view.', dependencies: [], settings: {}, surface: 'pill' });
  const layout = validateLayout(buildDefaultLayout(createFeatureRegistry()), registry);
  const enabled = { ...layout, features: layout.features.map(f => f.featureId === 'ghost-feature' ? { ...f, enabled: true } : f) };
  const withGhost = shellEntries(enabled, registry, configuredContext());
  assert.deepEqual(activationVisibility(withGhost, 'ghost-feature'), { show: [], hide: ALL_VIEWS });
});

test('activation: a synthetic feature activates through the same generic computation', () => {
  const registry = createFeatureRegistry();
  registerFeature(registry, {
    id: 'field-journal', name: 'Field journal', description: 'Notes.', dependencies: [], settings: {}, surface: 'tab',
    entryPoint: { label: 'Journal', views: ['journal-view'] }
  });
  const layout = validateLayout(buildDefaultLayout(createFeatureRegistry()), registry);
  const enabled = { ...layout, features: layout.features.map(f => f.featureId === 'field-journal' ? { ...f, enabled: true } : f) };
  const entries = shellEntries(enabled, registry, configuredContext());
  const vis = activationVisibility(entries, 'field-journal');
  assert.deepEqual(vis.show, ['journal-view']);
  assert.deepEqual(vis.hide, ALL_VIEWS);
  // And a built-in activation hides the synthetic view in return.
  assert.ok(activationVisibility(entries, 'unobserved-species').hide.includes('journal-view'));
});

test('activation: tabViewVisibility keeps its established contract alongside the generalization', () => {
  const entries = defaultEntries();
  // Stage 2B.1: the tab union includes the Speculative view, so it
  // joins the hide sets - the contract itself is unchanged.
  assert.deepEqual(tabViewVisibility(entries, 'saved-targets'), { show: ['list-view', 'targets-view'], hide: ['speculative-view', 'recent-view'] });
  assert.deepEqual(tabViewVisibility(entries, 'unobserved-species'), { show: ['list-view'], hide: ['speculative-view', 'recent-view', 'targets-view'] });
  assert.deepEqual(tabViewVisibility(entries, 'speculative-species'), { show: ['speculative-view'], hide: ['list-view', 'recent-view', 'targets-view'] });
  // The generalization agrees with the tab contract on the tab-owned
  // views and additionally covers the page views.
  const gen = activationVisibility(entries, 'saved-targets');
  assert.deepEqual(gen.show, tabViewVisibility(entries, 'saved-targets').show);
  assert.ok(gen.hide.includes('recent-view'));
});

// --- applyActivation against a stand-in DOM ----------------------------------
// Same stand-in pattern as the shell suites, extended with the
// getElementById surface applyActivation uses (a tree walk by id).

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
  getElementById(id) {
    let found = null;
    const walk = el => { for (const c of el.children) { if (found) return; if (c.getAttribute('id') === id) { found = c; return; } walk(c); } };
    walk(this);
    return found;
  }
}

function fakePage() {
  const root = new FakeElement('div');
  const bar = new FakeElement('nav');
  for (const id of ['unobserved-species', 'find-a-species', 'information', 'area-map']) {
    const b = new FakeElement('button');
    b.setAttribute(ENTRY_ATTRIBUTE, id);
    bar.appendChild(b);
  }
  const tabs = new FakeElement('nav');
  for (const id of ['unobserved-species', 'speculative-species', 'recently-observed', 'saved-targets']) {
    const b = new FakeElement('button');
    b.setAttribute(ENTRY_ATTRIBUTE, id);
    tabs.appendChild(b);
  }
  root.appendChild(bar);
  root.appendChild(tabs);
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
    if (viewId !== 'list-view') s.classList.add('hidden');
    main.appendChild(s);
  }
  root.appendChild(main);
  return root;
}
const visibleViews = root => ALL_VIEWS.filter(id => !root.getElementById(id).classList.contains('hidden'));
// Stage 2B.1: unobserved-species has TWO entry points in the page
// (the header bar's Home and the tab row's Unobserved), and the
// shell's activation synchronizes `active` across every entry point
// of the activated feature - so the invariant is stated per feature:
// exactly one feature's entries are active.
const activeEntries = root => [...new Set(root.querySelectorAll(`[${ENTRY_ATTRIBUTE}]`)
  .filter(el => el.classList.contains('active')).map(el => el.getAttribute(ENTRY_ATTRIBUTE)))];

test('applyActivation: Home -> Map -> Home restores exactly the Home presentation and active entry', () => {
  const entries = defaultEntries();
  const root = fakePage();
  applyActivation(root, entries, 'unobserved-species');
  assert.deepEqual(visibleViews(root), ['list-view']);
  assert.deepEqual(activeEntries(root), ['unobserved-species']);
  applyActivation(root, entries, 'area-map');
  assert.deepEqual(visibleViews(root), ['map-view']);
  assert.deepEqual(activeEntries(root), ['area-map']);
  applyActivation(root, entries, 'unobserved-species');
  assert.deepEqual(visibleViews(root), ['list-view']);
  assert.deepEqual(activeEntries(root), ['unobserved-species']);
});

test('applyActivation: the mandated transition sequences keep exactly one presentation at every step', () => {
  const entries = defaultEntries();
  const sequences = [
    ['unobserved-species', 'find-a-species', 'unobserved-species'],
    ['unobserved-species', 'information', 'unobserved-species'],
    ['unobserved-species', 'area-map', 'unobserved-species'],
    ['find-a-species', 'area-map', 'information', 'unobserved-species'],
    ['information', 'find-a-species', 'area-map', 'unobserved-species'],
    // Repeated transitions and tab changes interleaved with pages,
    // including the Targets shared-view case and a non-default tab.
    ['saved-targets', 'area-map', 'saved-targets', 'find-a-species', 'recently-observed', 'information', 'saved-targets']
  ];
  const expectedViews = {
    'unobserved-species': ['list-view'], 'recently-observed': ['recent-view'],
    'saved-targets': ['list-view', 'targets-view'], 'find-a-species': ['find-view'],
    'information': ['info-view'], 'area-map': ['map-view']
  };
  for (const seq of sequences) {
    const root = fakePage();
    for (const id of seq) {
      applyActivation(root, entries, id);
      assert.deepEqual(visibleViews(root), expectedViews[id], `${seq.join(' -> ')} at ${id}: views`);
      assert.deepEqual(activeEntries(root), [id], `${seq.join(' -> ')} at ${id}: exactly one active entry`);
    }
  }
});

// --- Layout normalization (src/layout.js) -------------------------------------

test('layout normalization: the approved primary-page order is the exported rule', () => {
  assert.deepEqual(PRIMARY_PAGE_ORDER, ['unobserved-species', 'find-a-species', 'information', 'area-map']);
});

test('layout normalization: a layout saved in the morning order is normalized, others keep relative order', () => {
  const registry = createFeatureRegistry();
  // The morning's saved order: Home, Map, Find, Information, then tabs.
  const stored = {
    features: ['unobserved-species', 'area-map', 'find-a-species', 'information', 'recently-observed', 'saved-targets']
      .map((featureId, order) => ({ featureId, enabled: true, order, settings: {} }))
  };
  const validated = validateLayout(stored, registry);
  // Stage 2B.1: this pre-2B.1 layout has no Speculative entry, so
  // the one-time introduction adds it enabled, directly after
  // Unobserved; the primary pages normalize around it as before.
  assert.deepEqual(validated.features.map(f => f.featureId),
    ['unobserved-species', 'speculative-species', 'find-a-species', 'information', 'area-map', 'recently-observed', 'saved-targets']);
  assert.equal(validated.features.find(f => f.featureId === 'speculative-species').enabled, true);
  // No storage-format or version change accompanies the normalization.
  assert.equal(validated.key, LAYOUT_KEY);
  assert.equal(validated.version, LAYOUT_VERSION);
  assert.deepEqual(validated.features.map(f => f.order), validated.features.map((_, i) => i));
});

test('layout normalization: a scrambled layout keeps non-primary relative order and enabled state', () => {
  const registry = createFeatureRegistry();
  const stored = {
    features: [
      { featureId: 'saved-targets', enabled: true, order: 0, settings: {} },
      { featureId: 'area-map', enabled: false, order: 1, settings: {} },
      { featureId: 'recently-observed', enabled: true, order: 2, settings: {} },
      { featureId: 'information', enabled: true, order: 3, settings: {} },
      { featureId: 'find-a-species', enabled: true, order: 4, settings: {} },
      { featureId: 'unobserved-species', enabled: true, order: 5, settings: {} }
    ]
  };
  const validated = validateLayout(stored, registry);
  const ids = validated.features.map(f => f.featureId);
  // Non-primaries keep their exact relative order (Targets, then Recently).
  assert.ok(ids.indexOf('saved-targets') < ids.indexOf('recently-observed'));
  assert.equal(ids[0], 'saved-targets');
  assert.equal(ids[2], 'recently-observed');
  // Primaries occupy the same positions they held, in approved order.
  const primaryPositions = [1, 3, 4, 5];
  assert.deepEqual(primaryPositions.map(i => ids[i]),
    ['unobserved-species', 'find-a-species', 'information', 'area-map']);
  // Enabled state is untouched by the reordering.
  assert.equal(validated.features.find(f => f.featureId === 'area-map').enabled, false);
});

test('layout normalization: appended (previously unseen) features join the normalization in place', () => {
  const registry = createFeatureRegistry();
  // A layout saved when only Information and Targets existed as far
  // as it knew: validation appends the rest disabled, then the
  // primary pages normalize within their occupied positions.
  const stored = {
    features: [
      { featureId: 'information', enabled: true, order: 0, settings: {} },
      { featureId: 'saved-targets', enabled: true, order: 1, settings: {} }
    ]
  };
  const validated = validateLayout(stored, registry);
  // Stage 2B.1: Speculative was also unseen by this layout, so it is
  // introduced enabled. The introduction splices it directly after
  // Unobserved's appended position; the primary-page normalization
  // then re-seats the four primary pages within the positions they
  // occupy, which in this two-entry stored layout moves Unobserved
  // to the front and Find a Species ahead of the introduced tab -
  // leaving Speculative after Find a Species here. The introduction
  // guarantees presence and enablement; final positions in a saved
  // layout follow the established normalization (the default layout
  // and ordinary saved layouts place Speculative directly after
  // Unobserved, as pinned in the Stage 2B.1 test file).
  assert.deepEqual(validated.features.map(f => f.featureId),
    ['unobserved-species', 'saved-targets', 'find-a-species', 'speculative-species', 'information', 'area-map', 'recently-observed']);
  assert.equal(validated.features.find(f => f.featureId === 'information').enabled, true);
  assert.equal(validated.features.find(f => f.featureId === 'area-map').enabled, false);
  assert.equal(validated.features.find(f => f.featureId === 'speculative-species').enabled, true);
});

test('layout normalization: the default layout already satisfies the rule (normalization is a no-op there)', () => {
  const registry = createFeatureRegistry();
  const validated = validateLayout(buildDefaultLayout(registry), registry);
  assert.deepEqual(validated.features.map(f => f.featureId), registry.ids());
});
