/* Twin Cities Unobserved Species Search — cross-category Targets model
 * (Stage 2B.1)
 *
 * The stored array remains backwards compatible with Stage 2A numeric
 * targets. New Speculative-origin targets use a small object record so
 * their origin survives reload even when their canonical key is inat:<id>.
 * Legacy strings are still accepted, and unknown values remain inert and
 * preserved exactly as read.
 */

const INAT_KEY = /^inat:(\d+)$/;
const GBIF_KEY = /^gbif:(\d+)$/;
const ORIGINS = new Set(['unobserved', 'speculative']);

export function inatSpeciesKey(inatId) {
  return `inat:${inatId}`;
}

function recognizedKey(key, origin, stored) {
  const inat = INAT_KEY.exec(key);
  if (inat) return { key, origin, inatId: Number(inat[1]), stored };
  if (GBIF_KEY.test(key) && origin === 'speculative') return { key, origin, inatId: null, stored };
  return null;
}

export function parseTargetValue(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return { key: inatSpeciesKey(value), origin: 'unobserved', inatId: value, stored: value };
  }
  if (typeof value === 'string') {
    const inat = INAT_KEY.exec(value);
    if (inat) return { key: value, origin: 'unobserved', inatId: Number(inat[1]), stored: value };
    if (GBIF_KEY.test(value)) return { key: value, origin: 'speculative', inatId: null, stored: value };
  }
  if (value && typeof value === 'object' && !Array.isArray(value) &&
      typeof value.key === 'string' && ORIGINS.has(value.origin)) {
    const entry = recognizedKey(value.key, value.origin, value);
    if (entry) return entry;
  }
  return null;
}

export function parseTargets(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const entries = [];
  for (const value of raw) {
    const entry = parseTargetValue(value);
    if (!entry) {
      entries.push({ key: null, origin: null, inatId: null, stored: value });
      continue;
    }
    if (seen.has(entry.key)) continue;
    seen.add(entry.key);
    entries.push(entry);
  }
  return entries;
}

export function targetEntryForKey(key, origin = 'unobserved') {
  if (!ORIGINS.has(origin)) return null;
  const canonical = recognizedKey(key, origin, null);
  if (!canonical) return null;
  if (origin === 'speculative') {
    canonical.stored = { key, origin };
  } else if (canonical.inatId != null) {
    canonical.stored = canonical.inatId;
    canonical.origin = 'unobserved';
  } else {
    return null;
  }
  return canonical;
}

export function serializeTargets(entries) {
  return (entries || []).map(e => e.stored !== undefined ? e.stored : e.key);
}

export function toggleTarget(entries, key, origin = 'unobserved') {
  const list = entries || [];
  if (list.some(e => e.key === key)) {
    return { entries: list.filter(e => e.key !== key), added: false };
  }
  const entry = targetEntryForKey(key, origin);
  if (!entry) return { entries: [...list], added: false };
  return { entries: [...list, entry], added: true };
}

export function inatTargetIds(entries) {
  return new Set((entries || []).filter(e => e.inatId != null).map(e => e.inatId));
}

export function resolveTargetRows(entries, { poolById = new Map(), speculativeByKey = new Map() } = {}) {
  const rows = [];
  const unresolved = [];
  for (const entry of entries || []) {
    if (entry.inatId != null && poolById.has(entry.inatId)) {
      rows.push({ entry, kind: 'pool', species: poolById.get(entry.inatId) });
    } else if (speculativeByKey.has(entry.key)) {
      rows.push({ entry, kind: 'speculative', species: speculativeByKey.get(entry.key) });
    } else {
      unresolved.push(entry);
    }
  }
  return { rows, unresolved };
}
