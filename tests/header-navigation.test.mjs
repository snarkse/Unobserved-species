/* Header navigation bar - owner-authorized changes (2026-11-30).
 *
 * The view navigation is a header bar of clickable page entries in
 * exactly this order: Home, Discover, Information, Map. (Phase 2,
 * 2026-11-30: this order and the "Discover" label supersede the same
 * morning's earlier Home, Map, Find a species, Information order -
 * the pins in this file were updated to the Phase 2 decision, with
 * the mechanism unchanged.) Home is the existing Unobserved
 * dashboard/list view (feature unobserved-species), renamed - same
 * feature id, same view, same behavior; it is the default and
 * initially active view. "Discover" is likewise a display label
 * only: the feature id stays find-a-species, as do its stable name,
 * dependencies, views, and logic. Recently observed and Targets are
 * NOT part of the bar and keep their tab-row behavior.
 *
 * The order is produced through the existing shell contract: the
 * feature registry's built-in order (the default layout derives from
 * it) leads with the four page features in navigation order, and
 * applyShellEntries re-sequences each container's entry points into
 * that layout order; src/layout.js additionally normalizes saved
 * layouts to this relative order for the four primary pages. These
 * tests prove the order, the labels, the Home default/active state,
 * and correct view activation at the registry, shell, and
 * real-markup levels.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadConfig } from './helpers.mjs';
import { createFeatureRegistry, buildFeatureContext } from '../src/features.js';
import { buildDefaultLayout, homepagePlan } from '../src/layout.js';
import { buildProfileRegistry, createSessionState, weatherContextForProfile } from '../src/profiles.js';
import { shellEntries, applyShellEntries, resolveOpen, tabViewVisibility, ENTRY_ATTRIBUTE, VIEW_ATTRIBUTE } from '../src/shell.js';

const config = await loadConfig();
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');

const NAV_IDS = ['unobserved-species', 'find-a-species', 'information', 'area-map'];
const NAV_LABELS = ['Home', 'Discover', 'Information', 'Map'];
const NAV_VIEWS = { 'unobserved-species': ['list-view'], 'area-map': ['map-view'], 'find-a-species': ['find-view'], 'information': ['info-view'] };

function configuredContext() {
  const registry = buildProfileRegistry(config);
  const session = createSessionState(registry);
  return buildFeatureContext({
    registry, session,
    providers: {
      speciesPool: [],
      userTargets: new Set(),
      weatherContext: weatherContextForProfile(registry.geographicProfiles[0])
    }
  });
}

// --- Registry contract --------------------------------------------------------

test('nav: the registry leads with the four page features in exact navigation order, with exact labels', () => {
  const registry = createFeatureRegistry();
  const first4 = registry.list().slice(0, 4);
  assert.deepEqual(first4.map(f => f.id), NAV_IDS);
  assert.deepEqual(first4.map(f => f.entryPoint.label), NAV_LABELS);
  // The remaining features keep their established relative order and
  // are not part of the navigation.
  assert.deepEqual(registry.list().slice(4).map(f => f.id), ['recently-observed', 'saved-targets']);
});

test('nav: feature ids, views, surfaces, and dependencies are unchanged by the rename and reorder', () => {
  const registry = createFeatureRegistry();
  const expected = {
    'unobserved-species': { surface: 'tab', views: ['list-view'], dependencies: ['user-profile', 'geographic-profile', 'session', 'species-pool'] },
    'area-map': { surface: 'pill', views: ['map-view'], dependencies: ['geographic-profile'] },
    'find-a-species': { surface: 'pill', views: ['find-view'], dependencies: ['user-profile', 'geographic-profile', 'session', 'species-pool', 'user-targets', 'weather'] },
    'information': { surface: 'pill', views: ['info-view'], dependencies: ['geographic-profile'] },
    'recently-observed': { surface: 'tab', views: ['recent-view'], dependencies: ['user-profile', 'geographic-profile', 'species-pool'] },
    'saved-targets': { surface: 'tab', views: ['list-view', 'targets-view'], dependencies: ['user-profile', 'user-targets'] }
  };
  for (const [id, exp] of Object.entries(expected)) {
    const f = registry.get(id);
    assert.ok(f, `${id} still registered`);
    assert.equal(f.surface, exp.surface, `${id} surface unchanged`);
    assert.deepEqual(f.entryPoint.views, exp.views, `${id} views unchanged`);
    assert.deepEqual(f.dependencies, exp.dependencies, `${id} dependencies unchanged`);
  }
  // Only entry labels changed (Home; Discover in Phase 2); the
  // features' stable names (their data-contract identity) are untouched.
  assert.equal(registry.get('unobserved-species').name, 'Unobserved species');
  assert.equal(registry.get('unobserved-species').entryPoint.label, 'Home');
  assert.equal(registry.get('find-a-species').name, 'Find a species');
  assert.equal(registry.get('find-a-species').entryPoint.label, 'Discover');
});

test('nav: the default layout and plan put Home first, so Home is the default view', () => {
  const registry = createFeatureRegistry();
  const layout = buildDefaultLayout(registry);
  assert.deepEqual(layout.features.map(f => f.featureId), registry.ids());
  const plan = homepagePlan(layout, registry, configuredContext());
  assert.deepEqual(plan.map(p => p.featureId), NAV_IDS.concat(['recently-observed', 'saved-targets']));
  // The app's applyHomepagePlan activates the first presented usable
  // tab when the active feature is unavailable; under the default
  // layout that fallback - and the initial active feature - is Home.
  const entries = shellEntries(layout, registry, configuredContext());
  const firstTab = entries.find(e => e.surface === 'tab' && e.presentable && e.runnable);
  assert.equal(firstTab.featureId, 'unobserved-species');
});

// --- Shell contract: order produced by re-sequencing, not by markup --------
// Stand-in DOM implementing exactly the surface applyShellEntries uses
// (same construction as tests/stage2-shell.test.mjs).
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

test('nav: the shell re-sequences a scrambled header bar into the exact navigation order', () => {
  const registry = createFeatureRegistry();
  const entries = shellEntries(buildDefaultLayout(registry), registry, configuredContext());
  const root = new FakeElement('div');
  const bar = new FakeElement('nav');
  // Deliberately scrambled markup order: the presented order must
  // come from the registry/layout through the shell, not from the
  // markup - this is what proves the change works through the
  // existing shell contract (applyShellEntries is unchanged by
  // Phase 2; the shell gained only the additive activation
  // functions, which this ordering path does not use).
  for (const id of ['information', 'find-a-species', 'unobserved-species', 'area-map']) {
    const b = new FakeElement('button');
    b.setAttribute(ENTRY_ATTRIBUTE, id);
    bar.appendChild(b);
  }
  const tabs = new FakeElement('nav');
  for (const id of ['saved-targets', 'recently-observed']) {
    const b = new FakeElement('button');
    b.setAttribute(ENTRY_ATTRIBUTE, id);
    tabs.appendChild(b);
  }
  root.appendChild(bar);
  root.appendChild(tabs);
  const main = new FakeElement('main');
  for (const [viewId, owners] of [
    ['list-view', 'unobserved-species saved-targets'],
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
  const summary = applyShellEntries(root, entries);
  const order = container => container.children.filter(c => c.getAttribute(ENTRY_ATTRIBUTE)).map(c => c.getAttribute(ENTRY_ATTRIBUTE));
  assert.deepEqual(order(bar), NAV_IDS, 'header bar in exact navigation order after shell re-sequencing');
  assert.deepEqual(order(tabs), ['recently-observed', 'saved-targets'], 'tab row keeps its order');
  assert.deepEqual(summary.hidden, []);
});

test('nav: each navigation entry opens its existing view; Home shows the list view alone among tab views', () => {
  const registry = createFeatureRegistry();
  const entries = shellEntries(buildDefaultLayout(registry), registry, configuredContext());
  for (const id of NAV_IDS) {
    const res = resolveOpen(entries, id);
    assert.equal(res.ok, true, `${id} opens`);
    assert.deepEqual(res.views, NAV_VIEWS[id], `${id} opens its existing view`);
    assert.equal(res.label, NAV_LABELS[NAV_IDS.indexOf(id)], `${id} carries its navigation label`);
  }
  // Home is the tab that renders the existing Unobserved list view.
  assert.deepEqual(tabViewVisibility(entries, 'unobserved-species'), { show: ['list-view'], hide: ['recent-view', 'targets-view'] });
  // Recently observed and Targets resolve exactly as before.
  assert.deepEqual(resolveOpen(entries, 'recently-observed'), { ok: true, featureId: 'recently-observed', surface: 'tab', views: ['recent-view'], label: 'Recently observed' });
  assert.deepEqual(resolveOpen(entries, 'saved-targets'), { ok: true, featureId: 'saved-targets', surface: 'tab', views: ['list-view', 'targets-view'], label: 'Targets' });
});

// --- Real markup ---------------------------------------------------------------

function fragmentBetween(startMarker, endMarker) {
  const start = html.indexOf(startMarker);
  assert.ok(start >= 0, `${startMarker} present`);
  const end = html.indexOf(endMarker, start);
  assert.ok(end > start, `${endMarker} follows ${startMarker}`);
  return html.slice(start, end);
}
const entryButtons = fragment => [...fragment.matchAll(/<button[^>]*data-feature-entry="([^"]+)"[^>]*>([^<]*)/g)]
  .map(m => ({ id: m[1], text: m[2].trim(), tag: m[0] }));

test('nav markup: the header bar holds exactly the four entries, in order, with exact visible labels', () => {
  const bar = fragmentBetween('<nav class="header-nav"', '</nav>');
  const buttons = entryButtons(bar);
  assert.deepEqual(buttons.map(b => b.id), NAV_IDS);
  assert.deepEqual(buttons.map(b => b.text), NAV_LABELS);
  // The bar lives inside the header.
  assert.ok(html.indexOf('<nav class="header-nav"') < html.indexOf('</header>'), 'the bar is inside the header');
  // The retired hero-actions row is gone.
  assert.ok(!html.includes('hero-actions'), 'no hero-actions row remains');
});

test('nav markup: Home is the initially active entry, and the only active one in the bar', () => {
  const bar = fragmentBetween('<nav class="header-nav"', '</nav>');
  const buttons = entryButtons(bar);
  const home = buttons.find(b => b.id === 'unobserved-species');
  assert.ok(/class="[^"]*\bactive\b/.test(home.tag), 'Home carries the active class on load');
  for (const b of buttons.filter(b => b.id !== 'unobserved-species')) {
    assert.ok(!/class="[^"]*\bactive\b/.test(b.tag), `${b.id} is not marked active on load`);
  }
});

test('nav markup: Recently observed and Targets stay in the tab row, out of the header bar', () => {
  const tabs = fragmentBetween('<nav class="tabs"', '</nav>');
  const buttons = entryButtons(tabs);
  assert.deepEqual(buttons.map(b => b.id), ['recently-observed', 'saved-targets']);
  assert.deepEqual(buttons.map(b => b.text), ['Recently observed', 'Targets']);
  const bar = fragmentBetween('<nav class="header-nav"', '</nav>');
  assert.ok(!bar.includes('recently-observed') && !bar.includes('saved-targets'), 'the tab features are not in the header bar');
});

// --- Utility bar guard (owner's final decision: ordinary document flow) -------

test('utility bar guard: still in ordinary document flow, after the footer, with no fixed/sticky positioning', () => {
  const rule = /\.utility-bar\{([^}]*)\}/.exec(css)?.[1] || '';
  assert.ok(rule.length > 0, 'utility bar rule present');
  assert.ok(!rule.includes('position:fixed') && !rule.includes('position:sticky') && !rule.includes('position:absolute'),
    'the bar is not fixed, sticky, or taken out of flow');
  const footerAt = html.indexOf('<footer>');
  const barAt = html.indexOf('id="utility-bar"');
  assert.ok(footerAt >= 0 && barAt > footerAt, 'the bar markup follows the footer at the end of the page content');
});
