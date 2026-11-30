/* Twin Cities Unobserved Species Search — generic homepage shell
 * (Stage 2A, final shell correction)
 *
 * The shell is FEATURE-DRIVEN: it contains no feature ids and no
 * feature-specific branches or mappings. It composes the homepage's
 * entry points from three inputs only -
 *
 *   1. the feature registry (src/features.js): each feature's contract
 *      (stable id, surface, dependencies, settings, and its entryPoint
 *      { label, views }),
 *   2. the saved homepage layout (src/layout.js): which features are
 *      enabled, in what order,
 *   3. the current feature context: which declared dependencies are
 *      actually available right now.
 *
 * homepagePlan() (layout.js) already resolves (1)+(2)+(3) into the
 * operative plan; this module turns that plan into shell entries,
 * applies them to the page, and resolves open requests:
 *
 *   shellEntries(layout, registry, context)
 *     One entry per planned feature, in saved layout order, carrying
 *     everything the shell needs: surface, label, owned view ids,
 *     runnability and the dependencies it is missing, and whether the
 *     feature is PRESENTABLE - it declares a surface AND an entryPoint
 *     with views (a view implementation). A feature with a surface but
 *     no view implementation is never presented: the shell does not
 *     invent views, and an entry point that opens nothing would be
 *     broken and misleading.
 *
 *   applyShellEntries(root, entries)
 *     The DOM half. Entry-point elements are discovered through the
 *     generic attribute data-feature-entry="<feature id>" - never
 *     through a hard-coded selector per feature. Presented (enabled,
 *     runnable, view-implemented) entries are shown and re-sequenced
 *     within their container into saved layout order; every other
 *     discovered entry element (disabled, gated, view-less, or
 *     unregistered features) is hidden - and loses the `active` class:
 *     active state stays synchronized with the visible, active
 *     feature, so a hidden entry point never retains it. Uses only
 *     querySelectorAll, getAttribute, style, classList, and
 *     appendChild, so the exact code the app runs is exercised in
 *     tests against a stand-in DOM.
 *
 *   existingViewIds(root)
 *     The view ids that actually exist in a page: the id of every
 *     element tagged data-feature-view. This is the ground truth for
 *     the missing-view safeguard below - a declared view id counts as
 *     implemented only when a tagged element carries it.
 *
 *   resolveOpen(entries, featureId, domViews?)
 *     Whether a feature may open right now, and if so at which surface
 *     and into which views. Refusals name their reason: 'not-in-plan'
 *     (disabled or unregistered), 'no-view-implementation',
 *     'no-surface', 'missing-view-implementation' (with the missing
 *     view ids; only when the caller supplies the page's existing
 *     view ids), or 'dependencies-missing' (with the missing list).
 *
 * MISSING-VIEW SAFEGUARD: declaring views in the entryPoint contract
 * is not enough - the views must exist in the page. A feature is
 * presentable only when it is enabled in the saved layout, declares a
 * valid surface, has its dependencies satisfied, carries a valid
 * entry-point contract, AND every declared view has a corresponding
 * element tagged data-feature-view in the DOM. When any declared view
 * is missing, applyShellEntries hides the entry point and reports the
 * feature under `missingViews` in its summary, and resolveOpen (given
 * the page's view ids) refuses with 'missing-view-implementation' -
 * so no visible tab or pill can lead to an empty or nonexistent view.
 * The check is generic: it compares declared view ids against tagged
 * elements, with no feature-specific ids, mappings, or branches.
 *
 *   tabViewVisibility(entries, featureId)
 *     For tab activation: exactly the activated tab feature's declared
 *     views are shown; the union of all tab features' declared views
 *     not owned by it are hidden. A feature may own several views (the
 *     Targets tab presents the shared list view plus its own section).
 *
 *   activationVisibility(entries, featureId) / applyActivation(root,
 *   entries, featureId)  (Phase 2 addition, owner-approved 2026-11-30)
 *     The whole-homepage generalization of tabViewVisibility: the shell
 *     owns the authoritative active-page presentation state. Activating
 *     any feature - tab or page (pill) surface - shows exactly that
 *     feature's declared views and hides every other shell-managed view
 *     (the union of all presented features' declared views), so
 *     page-style views are mutually exclusive and a tab activation
 *     closes any open page view, through the one mechanism.
 *     applyActivation applies that set to the page and synchronizes
 *     the `active` class across every entry point: exactly the
 *     activated feature's entries carry it. Both functions are generic
 *     - they read only surfaces and declared views from the entries,
 *     never a feature id - and tabViewVisibility keeps its established
 *     contract alongside them, unchanged.
 *
 * Adding a feature therefore takes: register it (contract above),
 * enable it in the layout, and supply its markup - an entry element
 * carrying data-feature-entry and the view elements its entryPoint
 * names. The shell and every other feature stay untouched.
 */
import { homepagePlan } from './layout.js';

export const ENTRY_ATTRIBUTE = 'data-feature-entry';
export const VIEW_ATTRIBUTE = 'data-feature-view';

// The shell's view of the operative plan: one entry per enabled
// feature, in saved layout order, resolved against the live context.
export function shellEntries(layout, registry, context = null) {
  return homepagePlan(layout, registry, context).map(entry => {
    const ep = entry.feature.entryPoint || null;
    const views = ep && Array.isArray(ep.views) ? [...ep.views] : [];
    const hasView = views.length > 0;
    return {
      featureId: entry.featureId,
      name: entry.feature.name,
      surface: entry.surface,
      order: entry.order,
      settings: entry.settings,
      runnable: entry.runnable,
      missing: [...entry.missing],
      label: ep?.label || entry.feature.name,
      views,
      hasView,
      // Presented only when the feature declares a surface AND a view
      // implementation. Runnability is applied separately (a gated
      // feature keeps its entry in the plan but is not shown).
      presentable: !!entry.surface && hasView
    };
  });
}

// The view ids that actually exist in a page (or a stand-in DOM in
// tests): the id attribute of every element tagged with the generic
// view attribute. A declared view counts as implemented only when a
// tagged element carries its id.
export function existingViewIds(root) {
  const ids = new Set();
  if (!root || typeof root.querySelectorAll !== 'function') return ids;
  for (const el of root.querySelectorAll(`[${VIEW_ATTRIBUTE}]`)) {
    const id = el.getAttribute('id');
    if (id) ids.add(id);
  }
  return ids;
}

// Which of an entry's declared views are absent from the given set of
// existing view ids. Empty when every declared view exists.
export function missingDeclaredViews(entry, domViews) {
  const available = domViews instanceof Set ? domViews : new Set(domViews || []);
  return (entry?.views || []).filter(v => !available.has(v));
}

// May this feature open right now? Returns { ok: true, featureId,
// surface, views, label } or { ok: false, reason, featureId, missing?,
// missingViews? }. When the caller supplies the page's existing view
// ids (see existingViewIds), a feature whose declared views are not
// all present is refused as 'missing-view-implementation' - the
// structural defect is reported before the transient dependency gate.
export function resolveOpen(entries, featureId, domViews = null) {
  const entry = (entries || []).find(e => e.featureId === featureId);
  if (!entry) return { ok: false, reason: 'not-in-plan', featureId };
  if (!entry.surface) return { ok: false, reason: 'no-surface', featureId };
  if (!entry.hasView) return { ok: false, reason: 'no-view-implementation', featureId };
  if (domViews) {
    const missingViews = missingDeclaredViews(entry, domViews);
    if (missingViews.length) return { ok: false, reason: 'missing-view-implementation', featureId, missingViews };
  }
  if (!entry.runnable) return { ok: false, reason: 'dependencies-missing', featureId, missing: [...entry.missing] };
  return { ok: true, featureId, surface: entry.surface, views: [...entry.views], label: entry.label };
}

// Which tab views an activation shows and hides: exactly the activated
// tab feature's declared views, against the union of every tab
// feature's declared views. Unknown or non-tab features show nothing.
export function tabViewVisibility(entries, featureId) {
  const tabEntries = (entries || []).filter(e => e.surface === 'tab' && e.hasView);
  const all = [...new Set(tabEntries.flatMap(e => e.views))];
  const active = tabEntries.find(e => e.featureId === featureId);
  const show = active ? [...active.views] : [];
  return { show, hide: all.filter(v => !show.includes(v)) };
}

// The complete show/hide set for activating one feature, across every
// surface: exactly the activated feature's declared views are shown;
// every other shell-managed view - the union of the declared views of
// every entry that declares views, tab and page surfaces alike - is
// hidden. A view the activated feature shares with another feature
// (the Targets tab's shared list view) is preserved, because it is one
// of the activated feature's own declared views. Unknown features and
// features without a view implementation activate nothing: show is
// empty and every managed view hides. Pure: no DOM access.
export function activationVisibility(entries, featureId) {
  const managed = (entries || []).filter(e => e.hasView);
  const all = [...new Set(managed.flatMap(e => e.views))];
  const active = managed.find(e => e.featureId === featureId);
  const show = active ? [...active.views] : [];
  return { show, hide: all.filter(v => !show.includes(v)) };
}

// Apply an activation to a page (or a stand-in DOM in tests): the
// views activationVisibility computes are hidden/shown by their
// element ids (the `hidden` class is the page's visibility switch),
// and the `active` entry presentation is synchronized across every
// entry point on every surface - the activated feature's entries
// carry `active`, every other entry loses it, composing with
// applyShellEntries (which owns which entries are presented at all,
// and already strips `active` from any entry it hides). Views are
// looked up by id under the root; a declared view with no element is
// skipped here - refusing such an activation is resolveOpen's
// missing-view safeguard, which the caller runs first.
export function applyActivation(root, entries, featureId) {
  const vis = activationVisibility(entries, featureId);
  if (root && typeof root.getElementById === 'function') {
    for (const id of vis.hide) root.getElementById(id)?.classList.add('hidden');
    for (const id of vis.show) root.getElementById(id)?.classList.remove('hidden');
  }
  if (root && typeof root.querySelectorAll === 'function') {
    for (const el of root.querySelectorAll(`[${ENTRY_ATTRIBUTE}]`)) {
      el.classList.toggle('active', el.getAttribute(ENTRY_ATTRIBUTE) === featureId);
    }
  }
  return vis;
}

// Apply shell entries to a page (or a stand-in DOM in tests): discover
// entry-point elements by the generic attribute, show + re-sequence
// the presented ones into saved layout order within their containers,
// and hide every other discovered entry element - removing its
// `active` class, so the active state always matches the visible,
// active feature and never survives on a hidden entry point. An entry is presented
// only when it is presentable, runnable, AND every view it declares
// exists in this page (the missing-view safeguard): an otherwise
// presented feature blocked by absent views is hidden and reported in
// the summary's `missingViews` ({ featureId: [missing view ids] }).
// Returns a summary of what was presented and hidden, for tests and
// diagnostics.
export function applyShellEntries(root, entries) {
  const domViews = existingViewIds(root);
  const presented = new Map();
  const missingViews = {};
  for (const entry of entries || []) {
    if (!entry.presentable || !entry.runnable) continue;
    const missing = missingDeclaredViews(entry, domViews);
    if (missing.length) { missingViews[entry.featureId] = missing; continue; }
    presented.set(entry.featureId, entry);
  }
  const elements = [...root.querySelectorAll(`[${ENTRY_ATTRIBUTE}]`)];
  const byFeature = new Map();
  for (const el of elements) {
    const id = el.getAttribute(ENTRY_ATTRIBUTE);
    if (!byFeature.has(id)) byFeature.set(id, []);
    byFeature.get(id).push(el);
  }
  for (const [id, els] of byFeature) {
    const show = presented.has(id);
    for (const el of els) {
      el.style.display = show ? '' : 'none';
      // Active-state synchronization: an entry point the shell does
      // not present - disabled, gated, view-less, blocked by the
      // missing-view safeguard, or unregistered - must not retain the
      // `active` class. Active belongs only to the visible, active
      // feature; leaving it on a hidden button was the cosmetic
      // defect the Phase 2 browser run recorded (the hidden default
      // tab kept `active` after the shell fell back to another tab).
      // Presented elements are untouched: which of them is active is
      // activation's decision, not the shell's.
      if (!show) el.classList.remove('active');
    }
  }
  // Re-sequence: appending a presented element to its own parent moves
  // it after its siblings, so walking the entries in saved layout
  // order leaves each container's entry points in that order. Non-entry
  // siblings (for example the Sync button among the header pills) are
  // never moved.
  for (const entry of entries || []) {
    if (!presented.has(entry.featureId)) continue;
    for (const el of byFeature.get(entry.featureId) || []) {
      if (el.parentNode) el.parentNode.appendChild(el);
    }
  }
  return {
    presented: (entries || []).filter(e => presented.has(e.featureId)).map(e => e.featureId),
    hidden: [...byFeature.keys()].filter(id => !presented.has(id)),
    missingViews
  };
}
