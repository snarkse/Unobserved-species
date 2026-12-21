/* Stage 2A Phase 1 safeguard - declared views must exist in the page.
 *
 * The final shell correction verified the entryPoint CONTRACT (a
 * feature declaring views), but not the page: a feature could declare
 * a view, be presented, and still open onto an element that does not
 * exist. The safeguard closes that gap generically, in src/shell.js:
 * a feature is presentable only when it is enabled in the saved
 * layout, declares a valid surface, has its dependencies satisfied,
 * carries a valid entry-point contract, AND every declared view has a
 * corresponding element tagged data-feature-view in the DOM. Missing
 * views hide the entry point (applyShellEntries reports them in the
 * summary's missingViews) and refuse the open with the inspectable
 * reason 'missing-view-implementation' plus the missing view ids
 * (resolveOpen, given the page's existing view ids).
 *
 * These tests exercise the real mechanism - shellEntries +
 * applyShellEntries for PRESENTATION and resolveOpen + tab view
 * visibility for OPENING - against a stand-in DOM implementing exactly
 * the DOM surface the shell uses, mirroring how src/app.js wires it
 * (resolveOpen is always passed existingViewIds(document) there).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadConfig } from './helpers.mjs';
import { createFeatureRegistry, registerFeature, buildFeatureContext } from '../src/features.js';
import { buildDefaultLayout, validateLayout } from '../src/layout.js';
import { buildProfileRegistry, createSessionState, weatherContextForProfile } from '../src/profiles.js';
import { shellEntries, applyShellEntries, resolveOpen, tabViewVisibility, existingViewIds, missingDeclaredViews, ENTRY_ATTRIBUTE, VIEW_ATTRIBUTE } from '../src/shell.js';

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

// --- Stand-in DOM (same surface and semantics as stage2-shell.test.mjs) -----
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

function entryButton(id) {
  const b = new FakeElement('button');
  b.setAttribute(ENTRY_ATTRIBUTE, id);
  return b;
}
function viewSection(viewId, owners) {
  const s = new FakeElement('section');
  s.setAttribute('id', viewId);
  s.setAttribute(VIEW_ATTRIBUTE, owners);
  return s;
}
const entryEl = (root, id) => root.querySelectorAll(`[${ENTRY_ATTRIBUTE}]`)
  .find(e => e.getAttribute(ENTRY_ATTRIBUTE) === id);

// A page fragment carrying every built-in view section, minus any the
// scenario removes - so missingViews assertions name exactly the
// features the scenario blocks, no others.
const ALL_VIEWS = [
  ['list-view', 'unobserved-species saved-targets'],
  // Stage 2B.1: the Speculative feature's declared view joins the
  // built-in view set.
  ['speculative-view', 'speculative-species'],
  ['recent-view', 'recently-observed'],
  ['targets-view', 'saved-targets'],
  ['find-view', 'find-a-species'],
  ['info-view', 'information'],
  ['map-view', 'area-map']
];
function pageWithViews(except = []) {
  const root = new FakeElement('div');
  const main = new FakeElement('main');
  for (const [viewId, owners] of ALL_VIEWS) {
    if (!except.includes(viewId)) main.appendChild(viewSection(viewId, owners));
  }
  root.appendChild(main);
  return { root, main };
}
function withEntries(root, ...buttons) {
  const bar = new FakeElement('div');
  for (const b of buttons) bar.appendChild(b);
  root.appendChild(bar);
  return root;
}

// Register a test feature and enable it in the layout.
function enabledEntries(registry, featureId, context = configuredContext()) {
  const layout = validateLayout(buildDefaultLayout(createFeatureRegistry()), registry);
  const enabled = { ...layout, features: layout.features.map(f => f.featureId === featureId ? { ...f, enabled: true } : f) };
  return shellEntries(enabled, registry, context);
}

// --- Tab feature, view present ------------------------------------------------

test('views 1: a tab feature whose declared view exists is presented and opens', () => {
  const registry = createFeatureRegistry();
  const entries = shellEntries(buildDefaultLayout(registry), registry, configuredContext());
  const { root } = pageWithViews();
  withEntries(root, entryButton('unobserved-species'));
  // Presentation: shown, and not reported as missing anything.
  const summary = applyShellEntries(root, entries);
  assert.equal(entryEl(root, 'unobserved-species').style.display, '');
  assert.ok(summary.presented.includes('unobserved-species'));
  assert.deepEqual(summary.missingViews, {});
  // Opening: allowed, into exactly its declared view.
  assert.deepEqual(resolveOpen(entries, 'unobserved-species', existingViewIds(root)),
    { ok: true, featureId: 'unobserved-species', surface: 'tab', views: ['list-view'], label: 'Home' });
  assert.deepEqual(tabViewVisibility(entries, 'unobserved-species').show, ['list-view']);
});

// --- Tab feature, view missing --------------------------------------------------

test('views 2: a tab feature whose declared view is missing is hidden and refused', () => {
  const registry = createFeatureRegistry();
  const entries = shellEntries(buildDefaultLayout(registry), registry, configuredContext());
  // The page has every other view, but NOT recent-view.
  const { root } = pageWithViews(['recent-view']);
  withEntries(root, entryButton('recently-observed'));
  // Presentation: entry point hidden; the summary names the missing view.
  const summary = applyShellEntries(root, entries);
  assert.equal(entryEl(root, 'recently-observed').style.display, 'none');
  assert.ok(!summary.presented.includes('recently-observed'));
  assert.ok(summary.hidden.includes('recently-observed'));
  assert.deepEqual(summary.missingViews, { 'recently-observed': ['recent-view'] });
  // Opening: refused with the inspectable reason and the missing ids.
  assert.deepEqual(resolveOpen(entries, 'recently-observed', existingViewIds(root)),
    { ok: false, reason: 'missing-view-implementation', featureId: 'recently-observed', missingViews: ['recent-view'] });
});

// --- Pill feature, view present -------------------------------------------------

test('views 3: a pill feature whose declared view exists is presented and opens', () => {
  const registry = createFeatureRegistry();
  const entries = shellEntries(buildDefaultLayout(registry), registry, configuredContext());
  const { root } = pageWithViews();
  withEntries(root, entryButton('information'));
  const summary = applyShellEntries(root, entries);
  assert.equal(entryEl(root, 'information').style.display, '');
  assert.ok(summary.presented.includes('information'));
  assert.deepEqual(resolveOpen(entries, 'information', existingViewIds(root)),
    { ok: true, featureId: 'information', surface: 'pill', views: ['info-view'], label: 'Information' });
});

// --- Pill feature, view missing ---------------------------------------------------

test('views 4: a pill feature whose declared view is missing is hidden and refused', () => {
  const registry = createFeatureRegistry();
  const entries = shellEntries(buildDefaultLayout(registry), registry, configuredContext());
  const { root } = pageWithViews(['map-view']); // map-view absent
  withEntries(root, entryButton('area-map'));
  const summary = applyShellEntries(root, entries);
  assert.equal(entryEl(root, 'area-map').style.display, 'none');
  assert.deepEqual(summary.missingViews, { 'area-map': ['map-view'] });
  assert.deepEqual(resolveOpen(entries, 'area-map', existingViewIds(root)),
    { ok: false, reason: 'missing-view-implementation', featureId: 'area-map', missingViews: ['map-view'] });
});

// --- Multiple declared views, one missing -----------------------------------------

test('views 5: a feature declaring multiple views with one missing is hidden and refused', () => {
  const registry = createFeatureRegistry();
  const entries = shellEntries(buildDefaultLayout(registry), registry, configuredContext());
  // saved-targets declares only targets-view; without it, the feature is
  // unavailable even though Unobserved's list-view exists.
  const { root } = pageWithViews(['targets-view']);
  withEntries(root, entryButton('saved-targets'));
  const entry = entries.find(e => e.featureId === 'saved-targets');
  assert.deepEqual(missingDeclaredViews(entry, existingViewIds(root)), ['targets-view']);
  const summary = applyShellEntries(root, entries);
  assert.equal(entryEl(root, 'saved-targets').style.display, 'none');
  assert.deepEqual(summary.missingViews, { 'saved-targets': ['targets-view'] });
  assert.deepEqual(resolveOpen(entries, 'saved-targets', existingViewIds(root)),
    { ok: false, reason: 'missing-view-implementation', featureId: 'saved-targets', missingViews: ['targets-view'] });
  // The feature sharing the surviving view is unaffected: unobserved
  // declares only list-view, which exists.
  assert.equal(resolveOpen(entries, 'unobserved-species', existingViewIds(root)).ok, true);
});

// --- No entry-point contract -------------------------------------------------------

test('views 6: a feature with no entry-point contract stays unpresentable', () => {
  const registry = createFeatureRegistry();
  registerFeature(registry, {
    id: 'contract-less', name: 'Contract-less', description: 'Surface but no entryPoint.',
    dependencies: [], settings: {}, surface: 'pill'
  });
  const entries = enabledEntries(registry, 'contract-less');
  const entry = entries.find(e => e.featureId === 'contract-less');
  assert.equal(entry.presentable, false);
  assert.equal(entry.hasView, false);
  const { root } = pageWithViews();
  withEntries(root, entryButton('contract-less'));
  const summary = applyShellEntries(root, entries);
  assert.equal(entryEl(root, 'contract-less').style.display, 'none');
  // No views are declared, so nothing is "missing" - the refusal is
  // the contract one, with or without DOM knowledge.
  assert.deepEqual(summary.missingViews, {});
  assert.deepEqual(resolveOpen(entries, 'contract-less', existingViewIds(root)),
    { ok: false, reason: 'no-view-implementation', featureId: 'contract-less' });
});

// --- Unmet dependencies --------------------------------------------------------------

test('views 7: unmet dependencies still gate a feature whose views all exist', () => {
  const registry = createFeatureRegistry();
  const entries = shellEntries(buildDefaultLayout(registry), registry, configuredContext({ speciesPool: null }));
  const { root } = pageWithViews();
  withEntries(root, entryButton('unobserved-species'));
  const summary = applyShellEntries(root, entries);
  assert.equal(entryEl(root, 'unobserved-species').style.display, 'none');
  assert.deepEqual(summary.missingViews, {}); // the view exists; the gate is dependencies
  assert.deepEqual(resolveOpen(entries, 'unobserved-species', existingViewIds(root)),
    { ok: false, reason: 'dependencies-missing', featureId: 'unobserved-species', missing: ['species-pool'] });
});

// --- Disabled feature ------------------------------------------------------------------

test('views 8: a disabled feature is out of the plan, hidden, and cannot open', () => {
  const registry = createFeatureRegistry();
  const layout = buildDefaultLayout(registry);
  layout.features = layout.features.map(f => f.featureId === 'information' ? { ...f, enabled: false } : f);
  const entries = shellEntries(layout, registry, configuredContext());
  const { root } = pageWithViews();
  withEntries(root, entryButton('information'));
  const summary = applyShellEntries(root, entries);
  assert.equal(entryEl(root, 'information').style.display, 'none');
  assert.ok(summary.hidden.includes('information'));
  assert.deepEqual(resolveOpen(entries, 'information', existingViewIds(root)),
    { ok: false, reason: 'not-in-plan', featureId: 'information' });
});

// --- A valid new feature, shell unchanged ------------------------------------------------

test('views 9: a new feature with its view supplied is presented and opens with no shell change', async () => {
  const registry = createFeatureRegistry();
  registerFeature(registry, {
    id: 'field-journal', name: 'Field journal', description: 'Field notes.',
    dependencies: ['user-profile'], settings: {}, surface: 'pill',
    entryPoint: { label: 'Field journal', views: ['journal-view'] }
  });
  const entries = enabledEntries(registry, 'field-journal');
  const { root, main } = pageWithViews();
  withEntries(root, entryButton('field-journal'));
  main.appendChild(viewSection('journal-view', 'field-journal'));
  const summary = applyShellEntries(root, entries);
  assert.equal(entryEl(root, 'field-journal').style.display, '');
  assert.ok(summary.presented.includes('field-journal'));
  assert.deepEqual(resolveOpen(entries, 'field-journal', existingViewIds(root)),
    { ok: true, featureId: 'field-journal', surface: 'pill', views: ['journal-view'], label: 'Field journal' });
  // The same feature on a page that lost its view is safeguarded.
  const bare = new FakeElement('div');
  const bareActions = new FakeElement('div');
  bareActions.appendChild(entryButton('field-journal'));
  bare.appendChild(bareActions);
  const bareSummary = applyShellEntries(bare, entries);
  assert.equal(entryEl(bare, 'field-journal').style.display, 'none');
  assert.deepEqual(bareSummary.missingViews['field-journal'], ['journal-view']);
  // The safeguard itself is generic: the shell source names no feature.
  const shell = await readFile(new URL('../src/shell.js', import.meta.url), 'utf8');
  for (const id of [...createFeatureRegistry().ids(), 'field-journal']) {
    assert.ok(!shell.includes(id), `shell.js must not name feature ${id}`);
  }
  assert.ok(shell.includes('missing-view-implementation'));
});

// --- The real page satisfies the safeguard for every built-in feature ---------------------

test('views 10: every view the built-in features declare exists in the real index.html', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const domViews = new Set([...html.matchAll(/<section id="([^"]+)"[^>]*data-feature-view="[^"]*"/g)].map(m => m[1]));
  const registry = createFeatureRegistry();
  for (const feature of registry.list()) {
    for (const view of feature.entryPoint.views) {
      assert.ok(domViews.has(view), `${feature.id} declares ${view}, which must exist in index.html`);
    }
  }
  // And with the real page's view set, every built-in feature opens.
  const entries = shellEntries(buildDefaultLayout(registry), registry, configuredContext());
  for (const feature of registry.list()) {
    assert.equal(resolveOpen(entries, feature.id, domViews).ok, true, `${feature.id} must open against the real page`);
  }
});
