/* Twin Cities Unobserved Species Search — homepage layout configuration
 * (Stage 2A)
 *
 * The homepage's composition is user-owned data, persisted independently
 * of geographic observation data (its own storage key, written and read
 * through src/data.js). It records which registered features are enabled,
 * in what order, and with what per-feature settings - the architecture a
 * future visual editor will manipulate. Stage 2A builds no editor.
 *
 * The default layout represents the current Twin Cities homepage exactly:
 * every existing view enabled, in its existing order, with Find a Species
 * added after the existing tabs. Applying the default therefore changes
 * nothing about the established experience beyond the new feature the
 * stage adds.
 *
 * This module is pure: it builds and validates layout structures and
 * touches no storage, DOM, or network.
 */
import { createFeatureRegistry, missingDependencies } from './features.js';

export const LAYOUT_KEY = 'tcus-layout-v1';
export const LAYOUT_VERSION = 1;

// The approved relative order of the four primary pages (owner-approved
// Phase 2 navigation order, 2026-11-30: Home, Discover, Information,
// Map). Saved layouts are normalized to this relative order for these
// four features inside validateLayout() - see normalizePrimaryPageOrder
// below. This is a layout-mechanism rule, not a storage change: the key,
// version, and record shape are untouched, and every other entry keeps
// its relative order exactly as saved.
export const PRIMARY_PAGE_ORDER = ['unobserved-species', 'find-a-species', 'information', 'area-map'];

// Re-sequence the primary pages within an established entry sequence:
// the positions the primary pages occupy stay the same positions, but
// the primary pages are placed into them in the approved relative
// order; every other entry keeps its exact place (and therefore its
// relative order). Entries for features outside the approved set -
// including features registered later - are never moved by this rule.
function normalizePrimaryPageOrder(entries) {
  const rank = new Map(PRIMARY_PAGE_ORDER.map((id, i) => [id, i]));
  const positions = [];
  const primaries = [];
  entries.forEach((entry, index) => {
    if (rank.has(entry.featureId)) { positions.push(index); primaries.push(entry); }
  });
  primaries.sort((a, b) => rank.get(a.featureId) - rank.get(b.featureId));
  positions.forEach((position, i) => { entries[position] = primaries[i]; });
  return entries;
}

// The default homepage layout, derived from the feature registry so it
// can never name a feature that does not exist. Order follows the
// registry's built-in order (the existing homepage order, with Find a
// Species after the tabs it joins).
export function buildDefaultLayout(registry = createFeatureRegistry()) {
  return {
    key: LAYOUT_KEY,
    version: LAYOUT_VERSION,
    owner: 'user-profile',
    features: registry.list().map((feature, index) => ({
      featureId: feature.id,
      enabled: true,
      order: index,
      settings: { ...feature.settings }
    }))
  };
}

// Validate a layout against a registry and normalize it: entries for
// unknown features are dropped (a layout must not resurrect a removed
// feature), and registered features missing from the layout are appended
// disabled, so a stored layout never gains a visible feature the user
// has not seen configured. Order values are re-sequenced to a clean
// 0..n-1 in the entries' existing sequence. Finally, the four primary
// pages are normalized to their approved relative order (Phase 2,
// 2026-11-30) within the positions they already occupy, so a layout
// saved under an earlier navigation order presents the approved order
// without disturbing any other entry's relative order, the storage
// format, or the version. Throws on structurally invalid input
// (non-object, features not an array, duplicate feature ids).
export function validateLayout(layout, registry = createFeatureRegistry()) {
  if (!layout || typeof layout !== 'object' || Array.isArray(layout)) throw new Error('Layout must be an object');
  if (!Array.isArray(layout.features)) throw new Error('Layout features must be an array');
  const seen = new Set();
  const entries = [];
  for (const entry of layout.features) {
    if (!entry || typeof entry.featureId !== 'string') throw new Error('Layout entries need a featureId string');
    if (seen.has(entry.featureId)) throw new Error(`Duplicate layout entry for feature: ${entry.featureId}`);
    seen.add(entry.featureId);
    const feature = registry.get(entry.featureId);
    if (!feature) continue; // unknown feature: dropped, not resurrected
    entries.push({
      featureId: entry.featureId,
      enabled: entry.enabled !== false,
      order: Number.isFinite(entry.order) ? entry.order : entries.length,
      settings: { ...feature.settings, ...(entry.settings && typeof entry.settings === 'object' ? entry.settings : {}) }
    });
  }
  entries.sort((a, b) => a.order - b.order);
  for (const feature of registry.list()) {
    if (!seen.has(feature.id)) {
      entries.push({ featureId: feature.id, enabled: false, order: entries.length, settings: { ...feature.settings } });
    }
  }
  normalizePrimaryPageOrder(entries);
  entries.forEach((entry, index) => { entry.order = index; });
  return { key: LAYOUT_KEY, version: LAYOUT_VERSION, owner: 'user-profile', features: entries };
}

// The enabled features of a layout, in display order, resolved against
// the registry (entries whose feature no longer exists are skipped).
export function enabledFeatures(layout, registry = createFeatureRegistry()) {
  const normalized = validateLayout(layout, registry);
  return normalized.features
    .filter(entry => entry.enabled)
    .map(entry => ({ ...registry.get(entry.featureId), settings: { ...entry.settings }, order: entry.order }));
}

// One feature's effective settings in a layout (registry defaults merged
// with the layout's overrides), or null when the feature is not in the
// layout / registry.
export function featureSettings(layout, featureId, registry = createFeatureRegistry()) {
  const feature = registry.get(featureId);
  if (!feature) return null;
  const entry = (layout?.features || []).find(e => e.featureId === featureId);
  return { ...feature.settings, ...(entry?.settings || {}) };
}

export function isFeatureEnabled(layout, featureId) {
  const entry = (layout?.features || []).find(e => e.featureId === featureId);
  return entry ? entry.enabled !== false : false;
}

// --- Operative homepage plan (Stage 2A corrections) -------------------------
// The registry + saved layout GOVERN the homepage through this plan: the
// application shell renders exactly the plan's entries - the registered,
// enabled features in saved layout order - and runs only the entries
// whose declared dependencies the current feature context satisfies.
// The shell contains no per-feature composition logic: it walks this
// list and presents each entry at the feature's declared surface, so a
// newly registered feature joins the homepage by registration + layout
// alone, without the shell or any other feature changing.
//
// Each entry: { featureId, feature, surface, order, settings, runnable,
// missing } - `missing` names the declared dependencies the context does
// not provide (empty when runnable). With no context supplied, dependency
// gating is skipped and every enabled feature is runnable.
export function homepagePlan(layout, registry = createFeatureRegistry(), context = null) {
  return enabledFeatures(layout, registry).map(feature => {
    const missing = context ? missingDependencies(feature, context) : [];
    return {
      featureId: feature.id,
      feature,
      surface: feature.surface || null,
      order: feature.order,
      settings: feature.settings,
      runnable: missing.length === 0,
      missing
    };
  });
}
