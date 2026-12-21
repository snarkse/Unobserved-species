/* Helpers for safely reusing completed county data between full reconciliations. */
export const FULL_RECONCILE_MS = 24 * 60 * 60 * 1000;
export const DELTA_OVERLAP_MS = 10 * 60 * 1000;
export const MAX_DELTA_PAGES = 3;

// Store each distinct taxon once across county, monthly and recent rows.
// The recent scan only contributes identity, date, grade and county to the pool.
export function packRefreshInputs(inputs) {
  const taxa = [], indexes = new Map();
  const index = taxon => {
    const key = JSON.stringify(taxon || null);
    if (!indexes.has(key)) { indexes.set(key, taxa.length); taxa.push(taxon || null); }
    return indexes.get(key);
  };
  const packCounts = groups => Object.fromEntries(Object.entries(groups).map(([key, rows]) =>
    [key, rows.map(row => [row.count, index(row.taxon)])]));
  const countyRows = packCounts(inputs.countyRows), monthRows = packCounts(inputs.monthRows);
  const recentRows = inputs.recentRows.map(row => [row.id, index(row.taxon), row.observed_on, row.quality_grade, row.place?.id || row.place_id || null]);
  return { ...inputs, format: 1, taxa, countyRows, monthRows, recentRows };
}

export function unpackRefreshInputs(packed) {
  // Early version-one source records stored the same bounded rows directly.
  if (packed?.format == null && packed?.countyRows && packed?.monthRows && Array.isArray(packed.recentRows)) return packed;
  if (packed?.format !== 1 || !Array.isArray(packed.taxa)) return null;
  try {
    const unpackCounts = groups => Object.fromEntries(Object.entries(groups).map(([key, rows]) =>
      [key, rows.map(([count, i]) => ({ count, taxon: packed.taxa[i] }))]));
    return { ...packed, countyRows: unpackCounts(packed.countyRows), monthRows: unpackCounts(packed.monthRows),
      recentRows: packed.recentRows.map(([id, i, observed_on, quality_grade, place_id]) => ({ id, taxon: packed.taxa[i], observed_on, quality_grade, place_id })) };
  } catch { return null; }
}

export function canReuseRefreshInputs(inputs, snapshot, fingerprint, now = Date.now()) {
  const fullAt = Date.parse(inputs?.fullReconciledAt);
  const cursor = Date.parse(inputs?.scanStartedAt);
  return !!(inputs && snapshot?.refreshedAt && inputs.generation === snapshot.refreshedAt &&
    inputs.fingerprint === fingerprint && Number.isFinite(fullAt) && Number.isFinite(cursor) &&
    now >= cursor && now >= fullAt && now - fullAt < FULL_RECONCILE_MS &&
    inputs.countyRows && inputs.monthRows && Array.isArray(inputs.recentRows));
}

// An observation without usable county membership makes the delta unsafe.
// Fall back to a full acquisition instead of guessing its geographic scope.
export function makeIncrementalSeed(inputs, changes, counties, monthKey, since, projectObservation) {
  const countyIds = new Map(counties.map(c => [Number(c.place_id), c.key]));
  if (counties.some(c => !Array.isArray(inputs.countyRows[c.key]) || !Array.isArray(inputs.monthRows[c.key]))) return null;
  const dirty = new Set();
  for (const obs of changes) {
    const places = [...(Array.isArray(obs.place_ids) ? obs.place_ids : []), obs.place_id, obs.place?.id];
    const matched = places.map(Number).filter(id => countyIds.has(id));
    if (!obs.id || !matched.length) return null;
    for (const id of matched) dirty.add(countyIds.get(id));
  }
  const countyRows = {}, monthRows = {};
  for (const c of counties) {
    if (dirty.has(c.key)) continue;
    countyRows[c.key] = inputs.countyRows[c.key];
    if (inputs.monthKey === monthKey) monthRows[c.key] = inputs.monthRows[c.key];
  }
  const recent = new Map(inputs.recentRows.filter(o => o.observed_on >= since).map(o => [Number(o.id), o]));
  for (const raw of changes) {
    recent.delete(Number(raw.id));
    const obs = projectObservation(raw);
    if (obs?.taxon?.id && obs.observed_on >= since && ['research','needs_id'].includes(obs.quality_grade)) recent.set(Number(obs.id), obs);
  }
  return { countyRows, monthRows, monthKey, recentRows: [...recent.values()], scanSince: since,
    taxonInfo: inputs.taxonInfo || {}, fullReconciledAt: inputs.fullReconciledAt };
}
