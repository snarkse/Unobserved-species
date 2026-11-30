/* Twin Cities Unobserved Species Search — data layer
 * Public iNaturalist API only. Pure pool logic is exported for deterministic tests.
 */
import { buildUserProfile, buildProfileRegistry, PROFILES_KEY, createBlankInstallation, createBlankSessionState, createSessionState, configDefinesInstallation } from './profiles.js';
import { createFeatureRegistry } from './features.js';
import { LAYOUT_KEY, buildDefaultLayout, validateLayout } from './layout.js';
export { LAYOUT_KEY };

export const API = 'https://api.inaturalist.org/v1';
export const MIN_AREA_OBSERVATIONS = 3;
export const RECENT_FINDS_START = '2026-11-21';
export const CACHE_KEY = 'tcus-data-v1';
export const CHECKPOINT_KEY = 'tcus-checkpoint-v1';
// Version 3 (taxonomic eligibility correction, 2026-11-30): checkpoints
// written by earlier versions hold rank-filtered species_counts rows.
// Resuming one into the corrected pipeline would silently mix the two
// counting semantics, so the bump invalidates them through the
// fingerprint below: an old checkpoint is discarded and the sync
// restarts under the corrected semantics.
// Version 4 (extension of the correction to personal observation
// history, 2026-11-30): version-3 checkpoints hold a rank-filtered
// 45-day observation scan and species-only Recent personal finds.
// Resuming either into the extended pipeline would silently keep the
// old recency and Recently Observed semantics, so the bump invalidates
// them the same way.
const CHECKPOINT_VERSION = 4;

// A checkpoint is only reused when it was written for exactly this
// configuration: same observer, same counties (names and place IDs, in
// order), and the same sync parameters. Anything else discards it. The
// observer component is the User Profile's numeric iNaturalist ID,
// supplied by the caller (see the user identity section below), so the
// fingerprint format - and therefore the validity of checkpoints written
// before Stage 1 - is unchanged for the existing installation. The first
// component is CHECKPOINT_VERSION, bumped to 3 by the taxonomic
// eligibility correction and to 4 by its extension to personal
// observation history: checkpoints written under the rank-filtered
// semantics are intentionally no longer valid (see CHECKPOINT_VERSION
// above).
export function checkpointFingerprint(config, userId) {
  const counties = config.area.counties.map(c => `${c.county}, ${c.state}:${c.place_id}`).join('|');
  return [CHECKPOINT_VERSION, userId, MIN_AREA_OBSERVATIONS, RECENT_FINDS_START, counties].join('::');
}
export const CACHE_MAX_AGE = 24 * 60 * 60 * 1000;
export { PROFILES_KEY };

// --- User identity (Stage 1) ---------------------------------------------
// The observer's identity is not a module-level constant any more. It is
// resolved from the User Profile built from data/config.json (see
// src/profiles.js) and configured here before any user-specific request
// is made. refreshData({ config }) configures it automatically from the
// config it already receives; the app and the tests may also call
// configureUserProfile directly. The configured ID is the single source
// for every user-specific API request (global observed set, in-area
// observed set, recent personal finds) and for the checkpoint
// fingerprint, and the refactor introduces no additional API requests.
let userProfile = null;
export function configureUserProfile(config) {
  userProfile = buildUserProfile(config);
  return userProfile;
}
export function getUserProfile() {
  return userProfile;
}
function activeUserId() {
  if (!userProfile) {
    throw new Error('User profile is not configured: pass the loaded config to refreshData, or call configureUserProfile(config) first.');
  }
  return userProfile.inaturalistUserId;
}

const LEAF_MINER_FAMILIES = new Set(['Agromyzidae','Gracillariidae','Nepticulidae','Tischeriidae']);
const LEAF_MINER_GENERA = new Set(['Fenusa','Heterarthrus']);
const GALL_FAMILIES = new Set(['Cecidomyiidae','Cynipidae']);
const GALL_ANCESTORS = new Set(['Aphididae','Psyllidae']);


export function parseMouChecklistHtml(html = '') {
  const rows = String(html).match(/<tr\b[\s\S]*?<\/tr>/gi) || [];
  const rowText = rows.map(row => row
    .replace(/<br\s*\/?\s*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&#39;|&apos;/gi, "'")
    .replace(/&rsquo;/gi, '’').replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/\s+/g, ' ').trim()).join('\n');
  return parseMouChecklistText(rowText);
}

export function parseMouChecklistText(text = '') {
  const statuses = {};
  const lines = String(text).split(/\r?\n/);
  for (let line of lines) {
    line = line.replace(/^\s*\|+\s*/, '').trim();
    const m = line.match(/^(.+?)\s+\(([^)]+)\)\s*(?:\|\s*|\t+|\s+)(R(?:[_\s{}r]+)?|C|A(?:[_\s{}o]+)?|E(?:[_\s{}s]+)?|X)\s*(?:\||$)/i);
    if (!m) continue;
    const common = m[1].replace(/^\*+\s*/, '').replace(/\s+/g, ' ').trim();
    const scientific = m[2].trim();
    const code = m[3].trim().toUpperCase()[0];
    const label = ({R:'Regular',C:'Casual',A:'Accidental',E:'Extirpated',X:'Extinct'})[code];
    if (label && common && scientific) { statuses[common] = label; statuses[scientific] = label; }
  }
  return statuses;
}

export function categoryForTaxon(taxon = {}) {
  const icon = String(taxon.iconic_taxon_name || '').toLowerCase();
  const lineage = [taxon, ...(taxon.ancestors || [])];
  const names = new Set(lineage.flatMap(x => [x.name, x.preferred_common_name]).filter(Boolean));
  const family = lineage.find(x => x.rank === 'family')?.name;
  const genus = lineage.find(x => x.rank === 'genus')?.name;
  if (icon === 'aves') return 'Birds';
  if (icon === 'insecta') {
    if (LEAF_MINER_FAMILIES.has(family) || LEAF_MINER_GENERA.has(genus)) return 'Leaf miners';
    if (GALL_FAMILIES.has(family) || GALL_ANCESTORS.has(family)) return 'Gall formers';
    return 'Other insects';
  }
  if (icon === 'arachnida') return 'Arachnids';
  if (icon === 'plantae') {
    const nonvascular = ['Bryophyta','Marchantiophyta','Anthocerotophyta'].some(n => names.has(n));
    return nonvascular ? 'Nonvascular plants' : 'Vascular plants';
  }
  if (icon === 'fungi') return names.has('Lichen') || names.has('Lichenized fungi') ? 'Lichens' : 'Other fungi';
  if (icon === 'mammalia') return 'Mammals';
  if (icon === 'reptilia') return 'Reptiles';
  if (icon === 'amphibia') return 'Amphibians';
  if (icon === 'actinopterygii' || icon === 'animalia' && [...names].some(n => /fish/i.test(n))) return 'Fish';
  return 'Miscellaneous';
}

function normalizeTaxonName(s) { return String(s || '').normalize('NFKD').replace(/[’‘]/g, "'").toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(); }
function findMouStatus(statuses, taxon) {
  const names = [String(taxon.id), taxon.name, taxon.preferred_common_name].filter(Boolean);
  for (const n of names) if (statuses[n]) return statuses[n];
  const target = new Set(names.map(normalizeTaxonName));
  const found = Object.entries(statuses).find(([k]) => target.has(normalizeTaxonName(k)));
  return found?.[1] || null;
}

// --- Taxonomic eligibility: species-level aggregation ---------------------
// (Authoritative correction, approved by Elijah 2026-11-30; see
// TAXONOMIC-ELIGIBILITY-CORRECTION-SPEC.md in the project record.)
//
// The unit of pool eligibility is the parent species, not the rank at
// which an individual observation was identified. An observation counts
// toward a species when it was identified directly to that species or to
// a recognized infraspecies (subspecies, variety, form, subform) whose
// explicit iNaturalist ancestry contains that species. The same
// aggregation governs the observer's global exclusion set.
//
// Endpoint behaviour this relies on, verified live on 2026-11-30:
//  - observations/species_counts WITHOUT a rank parameter returns NO
//    infraspecies rows: observations identified below species level are
//    rolled up into their species row's count (Fundulus diaphanus: 20 RG
//    area observations, all identified to ssp. menona, produce a species
//    row of 20; Nymphalis l-album: 84 subspecies + 2 species observations
//    produce a species row of 86). With rank=species, the same rows count
//    only species-identified observations (N. l-album 2; F. diaphanus
//    absent entirely). County-wide cross-check (Ramsey): no-rank species
//    rows sum to 129,330 against 129,328 observations identified at
//    species/subspecies/variety/form rank (the +2 is attributable to
//    minor infraspecies ranks beyond those four), while rank=species
//    rows sum to exactly the 127,810 species-identified observations.
//  - Each observation contributes to at most one species row, and
//    resolution below maps each row to at most one species, so a summed
//    species total never counts an observation twice.
//  - Observations identified above species level appear as their own
//    rows (genus, subgenus, complex, hybrid, ...) only when the taxon
//    has no descendant rows in the result set; either way they never
//    enter a species row, and resolution discards them.
//  - species_counts taxon objects carry explicit parent_id and
//    ancestor_ids, so parent relationships come from iNaturalist's own
//    taxon identifiers - never from name similarity.
//
// Resolution is nevertheless explicit rather than a bare rank check: any
// infraspecies row that ever appears in a response is aggregated to its
// species parent through ancestor_ids, and a taxon whose species parent
// cannot be established from the available taxon records fails safe (it
// contributes nothing) instead of being guessed.
//
// Extension to personal observation history (approved by Elijah
// 2026-11-30): the same resolution governs the two observations-endpoint
// retrievals - the 45-day area scan and Recent personal finds. Neither
// sends a rank parameter any more, so observations identified to an
// infraspecies are retrieved; each one is resolved to its species
// parent through this same layer (the scan's recency attribution in
// buildPool, and the grouping in fetchRecentFinds). Endpoint behaviour
// verified live on 2026-11-30: observation taxon objects carry explicit
// ancestor_ids, and an observations query with taxon_id=<species>
// matches observations identified to that species' infraspecies too
// (ahoppe2025's Papilio polyxenes observations, both identified to ssp.
// asterius, are returned for taxon_id 58523), so the per-species
// first-find lookup sees the observer's complete history of the parent
// species. Recently Observed displays the parent species as the entry's
// identity and keeps the find observation's actual infraspecies
// identification alongside it as a qualification (the identifiedAs
// field); it never relabels an infraspecies observation as a
// species-rank one.
export const INFRASPECIES_RANKS = new Set(['subspecies', 'variety', 'form', 'subform']);

function taxonInfoLookup(taxonInfo, id) {
  if (!taxonInfo) return undefined;
  if (typeof taxonInfo.get === 'function') return taxonInfo.get(id) ?? taxonInfo.get(String(id));
  return taxonInfo[id] ?? taxonInfo[String(id)];
}

// Resolves a taxon to the ID of its species-level parent: its own ID for
// a species; for a recognized infraspecies, the nearest ancestor with an
// explicitly recorded species rank; and null for anything else
// (above-species ranks, hybrids, complexes, and infraspecies whose
// ancestry cannot be verified from taxonInfo). taxonInfo maps taxon IDs
// to taxon records ({ rank, ancestor_ids }); buildPool builds it from
// the fetched rows when the caller does not supply one, and refreshData
// completes it from the taxa endpoint for any row it cannot resolve
// locally. Resolution is by taxon identifier only.
export function resolveSpeciesParentId(taxon, taxonInfo) {
  if (!taxon) return null;
  const id = Number(taxon.id);
  if (!Number.isFinite(id)) return null;
  if (taxon.rank === 'species') return id;
  if (!INFRASPECIES_RANKS.has(taxon.rank)) return null;
  const ancestors = Array.isArray(taxon.ancestor_ids) ? taxon.ancestor_ids : [];
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const ancestorId = Number(ancestors[i]);
    if (ancestorId === id) continue;
    const ancestor = taxonInfoLookup(taxonInfo, ancestorId);
    if (!ancestor) continue; // unknown ancestor: keep walking; fail safe below
    if (ancestor.rank === 'species') return ancestorId;
    if (!INFRASPECIES_RANKS.has(ancestor.rank)) return null; // chain reaches above-species rank with no species found
  }
  return null;
}

// Builds the taxon-info map (ID -> taxon record) from species_counts row
// sets: each argument is an array of rows, an array of { rows } county
// bundles, or a single bundle.
export function buildTaxonInfo(...rowSets) {
  const info = new Map();
  const addTaxon = t => {
    if (t && Number.isFinite(Number(t.id)) && !info.has(Number(t.id))) info.set(Number(t.id), t);
  };
  const addRows = rows => { for (const row of rows || []) addTaxon(row?.taxon); };
  const visit = set => {
    if (!set) return;
    if (Array.isArray(set)) {
      for (const el of set) {
        if (el && Array.isArray(el.rows)) addRows(el.rows);
        else addTaxon(el?.taxon);
      }
      return;
    }
    if (Array.isArray(set.rows)) addRows(set.rows);
  };
  for (const set of rowSets) visit(set);
  return info;
}

// The set of species-level IDs a species_counts row set resolves to:
// species rows contribute themselves, infraspecies rows their parent
// species, everything else nothing.
export function resolveObservedSpeciesIds(rows, taxonInfo) {
  const info = taxonInfo || buildTaxonInfo(rows);
  const ids = new Set();
  for (const row of rows || []) {
    const id = resolveSpeciesParentId(row?.taxon, info);
    if (id != null) ids.add(id);
  }
  return ids;
}

// The taxon record a pool entry should carry for a resolved species: the
// species' own record when one is at hand (from the row itself or the
// info map); a minimal placeholder otherwise. In the refresh flow the
// placeholder never survives: the taxon-metadata enrichment replaces the
// record for every pool species from the taxa endpoint.
function representativeTaxon(speciesId, rowTaxon, taxonInfo) {
  if (rowTaxon && Number(rowTaxon.id) === speciesId && rowTaxon.rank === 'species') return rowTaxon;
  const fromInfo = taxonInfoLookup(taxonInfo, speciesId);
  if (fromInfo && fromInfo.rank === 'species') return fromInfo;
  if (rowTaxon && Number(rowTaxon.id) === speciesId) return rowTaxon;
  return { id: speciesId, rank: 'species', name: null, preferred_common_name: null, iconic_taxon_name: null, ancestors: [], establishment_means: null, conservation_statuses: [], default_photo: null };
}

export function buildPool({ countyRows, globalObservedIds, monthRows = [], recentRows = [], mouStatuses = {}, taxonInfo = null }) {
  const global = globalObservedIds instanceof Set ? globalObservedIds : new Set(globalObservedIds || []);
  const info = taxonInfo || buildTaxonInfo(countyRows, monthRows);
  const byTaxon = new Map();
  const countyByPlaceId = new Map(countyRows.map(({county}) => [Number(county.place_id), county.key]));
  for (const { county, rows } of countyRows) {
    for (const row of rows) {
      const t = row.taxon;
      if (!t) continue;
      const speciesId = resolveSpeciesParentId(t, info);
      if (speciesId == null) continue;
      if (!byTaxon.has(speciesId)) byTaxon.set(speciesId, { id: speciesId, taxon: representativeTaxon(speciesId, t, info), areaCount: 0, countyCounts: {}, monthCounts: {}, lastObservedAt: null, lastObservationId: null, last30DayCount: 0, last30DayCountyCounts: {} });
      const item = byTaxon.get(speciesId);
      if (item.taxon?.rank !== 'species') {
        const rep = representativeTaxon(speciesId, t, info);
        if (rep?.rank === 'species') item.taxon = rep;
      }
      const count = Number(row.count || 0);
      item.areaCount += count;
      item.countyCounts[county.key] = (item.countyCounts[county.key] || 0) + count;
    }
  }
  for (const { county, rows } of monthRows) {
    for (const row of rows) {
      const speciesId = resolveSpeciesParentId(row.taxon, info);
      if (speciesId == null) continue;
      const item = byTaxon.get(speciesId);
      if (item) item.monthCounts[county.key] = (item.monthCounts[county.key] || 0) + Number(row.count || 0);
    }
  }
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0,10);
  for (const obs of recentRows) {
    // The 45-day scan carries no rank filter (extension, 2026-11-30), so
    // an observation identified to an infraspecies is attributed to its
    // resolved species parent, exactly like a species-count row; an
    // observation whose taxon resolves to no species (above-species
    // ranks, unverifiable ancestry) contributes nothing. Each scan row
    // resolves to at most one parent, so no observation is counted
    // twice.
    const id = resolveSpeciesParentId(obs.taxon, info);
    if (id == null) continue;
    const item = byTaxon.get(id);
    if (!item) continue;
    if (obs.observed_on >= thirtyDaysAgo && obs.quality_grade === 'research') {
      item.last30DayCount++;
      const countyKey = countyByPlaceId.get(Number(obs.place?.id || obs.place_id));
      if (countyKey) item.last30DayCountyCounts[countyKey] = (item.last30DayCountyCounts[countyKey] || 0) + 1;
    }
    if (!item.lastObservedAt || obs.observed_on > item.lastObservedAt) {
      item.lastObservedAt = obs.observed_on;
      item.lastObservationId = obs.id;
    }
  }
  return [...byTaxon.values()]
    .filter(x => x.areaCount >= MIN_AREA_OBSERVATIONS && !global.has(x.id))
    .map(x => {
      const entries = Object.entries(x.countyCounts).sort((a,b) => b[1] - a[1]);
      const max = entries[0]?.[1] || 0;
      const topCounties = entries.filter(([,n]) => n === max).map(([key]) => key);
      const taxon = x.taxon;
      const status = findMouStatus(mouStatuses, taxon) || null;
      return {
        ...x,
        commonName: taxon.preferred_common_name || taxon.name,
        scientificName: taxon.name,
        category: categoryForTaxon(taxon),
        topCounties,
        establishment: taxon.establishment_means || null,
        introduced: ['introduced','invasive'].includes(String(taxon.establishment_means || '').toLowerCase()),
        conservationStatuses: taxon.conservation_statuses || [],
        mouStatus: taxon.iconic_taxon_name === 'Aves' ? status : null,
        ancestorsSearch: (taxon.ancestors || []).flatMap(a => [a.name, a.preferred_common_name]).filter(Boolean),
        photo: taxon.default_photo?.medium_url || taxon.default_photo?.square_url || null,
        taxonUrl: `https://www.inaturalist.org/taxa/${taxon.id}`
      };
    });
}

export function applyAreaMode(pool, countyKey = 'all') {
  if (countyKey === 'all') return pool;
  return pool.filter(s => (s.countyCounts[countyKey] || 0) >= 1).map(s => {
    const count = s.countyCounts[countyKey] || 0;
    return { ...s, areaCount: count, topCounties: [countyKey], monthCounts: { [countyKey]: s.monthCounts[countyKey] || 0 } };
  });
}

export function passesSearch(species, query) {
  if (!query?.trim()) return true;
  const q = query.trim().toLocaleLowerCase();
  return [species.commonName, species.scientificName, ...(species.ancestorsSearch || [])]
    .filter(Boolean).some(v => String(v).toLocaleLowerCase().includes(q));
}

export function currentMonthName(date = new Date()) {
  return new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'America/Chicago' }).format(date);
}

export function currentMonthNumber(date = new Date()) {
  return Number(new Intl.DateTimeFormat('en-US', { month: 'numeric', timeZone: 'America/Chicago' }).format(date));
}

// Month checkpoints are keyed by month AND year: a checkpoint written in
// November 2026 must not satisfy the month phase in November 2027.
export function currentMonthKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { month: 'numeric', year: 'numeric', timeZone: 'America/Chicago' }).formatToParts(date);
  return `${parts.find(p => p.type === 'year')?.value}-${parts.find(p => p.type === 'month')?.value}`;
}

export const MIN_SPACING_MS = 1100;
export const REQUEST_TIMEOUT_MS = 30000;
export const MAX_ATTEMPTS = 5;
const BACKOFF_BASE_MS = 5000;
const BACKOFF_MAX_MS = 60000;
// Only these failures are retried: 429 (rate limited) and temporary 5xx.
// HTTP 403 is NOT retried: it can indicate a persistent access restriction,
// so it is surfaced at once, with the response body kept as diagnostics.
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

export class ApiError extends Error {
  constructor(status, path, bodySnippet) {
    super(`iNaturalist API ${status}: ${path}${bodySnippet ? ` - ${bodySnippet}` : ''}`);
    this.name = 'ApiError';
    this.status = status;
    this.path = path;
    this.bodySnippet = bodySnippet || '';
  }
}

// Shared request scheduler. nextRequestAt enforces the minimum spacing
// between requests. backoffUntil is a global pause deadline imposed when a
// request is told to slow down. waitForSlot re-reads both deadlines after
// every wait, so a backoff imposed after a request started queueing still
// applies to that queued request.
let nextRequestAt = 0;
let backoffUntil = 0;

function sleep(ms, signal) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => { cleanup(); resolve(); }, ms);
    const onAbort = () => { cleanup(); reject(signal.reason); };
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function waitForSlot(signal) {
  for (;;) {
    const now = Date.now();
    const earliest = Math.max(nextRequestAt, backoffUntil);
    if (now >= earliest) { nextRequestAt = now + MIN_SPACING_MS; return; }
    await sleep(earliest - now, signal);
  }
}

function imposeBackoff(ms) {
  backoffUntil = Math.max(backoffUntil, Date.now() + ms);
}

// Retry-After arrives either as a number of seconds or as an HTTP-date.
export function parseRetryAfter(value, now = Date.now()) {
  if (!value) return null;
  const trimmed = String(value).trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const when = Date.parse(trimmed);
  if (!Number.isNaN(when)) return Math.max(0, when - now);
  return null;
}

function backoffFor(attempt, retryAfterMs) {
  if (retryAfterMs != null) return retryAfterMs;
  return Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (attempt - 1));
}

// Per-attempt signal: whichever aborts first, the caller's signal or the
// attempt timeout, cancels the fetch. The timeout signal is returned too so
// the caller can tell a timeout apart from a user cancellation. dispose()
// removes every listener this attempt added - in the fallback path the
// listeners sit on the caller's long-lived signal and on the timeout signal,
// so without cleanup each of the sync's hundreds of attempts would leave two
// behind. Callers must invoke dispose() once the fetch settles.
function attemptSignal(signal, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return { signal: timeout, timeout, dispose() {} };
  if (typeof AbortSignal.any === 'function') return { signal: AbortSignal.any([signal, timeout]), timeout, dispose() {} };
  const controller = new AbortController();
  const onCallerAbort = () => controller.abort(signal.reason);
  const onTimeout = () => controller.abort(timeout.reason);
  const dispose = () => {
    signal.removeEventListener('abort', onCallerAbort);
    timeout.removeEventListener('abort', onTimeout);
  };
  if (signal.aborted) controller.abort(signal.reason);
  else signal.addEventListener('abort', onCallerAbort, { once: true });
  timeout.addEventListener('abort', onTimeout, { once: true });
  return { signal: controller.signal, timeout, dispose };
}

async function responseSnippet(response) {
  try {
    const text = await response.text();
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    return clean.length > 300 ? `${clean.slice(0, 300)}…` : clean;
  } catch { return ''; }
}

export async function apiGet(path, params = {}, signal, { timeoutMs = REQUEST_TIMEOUT_MS, maxAttempts = MAX_ATTEMPTS } = {}) {
  const url = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await waitForSlot(signal);
    const attemptCtx = attemptSignal(signal, timeoutMs);
    let response;
    try {
      response = await fetch(url, { signal: attemptCtx.signal, headers: { Accept: 'application/json' } });
    } catch (e) {
      if (signal?.aborted) throw e; // caller cancelled: never retry
      if (attempt === maxAttempts) {
        throw attemptCtx.timeout.aborted
          ? new Error(`iNaturalist request timed out after ${timeoutMs} ms: ${path}`)
          : e;
      }
      imposeBackoff(backoffFor(attempt, null));
      continue;
    } finally {
      attemptCtx.dispose();
    }
    if (response.ok) return response.json();
    const snippet = await responseSnippet(response);
    if (!RETRYABLE_STATUSES.has(response.status) || attempt === maxAttempts) {
      throw new ApiError(response.status, path, snippet);
    }
    imposeBackoff(backoffFor(attempt, parseRetryAfter(response.headers.get('Retry-After'))));
  }
}

async function allPages(path, params, { signal, onProgress, label, maxPages = Infinity } = {}) {
  // iNaturalist refuses offset pagination past a 10,000-result window
  // (page x per_page), answering 403 "Result window is too large" - the
  // 45-day scan holds ~12,800 rows, so plain paging can never finish it.
  // For the observations endpoint, use the sliding window the API itself
  // prescribes: order by id ascending and pass id_above = the largest id
  // returned so far, keeping page at 1. Downstream consumers of these rows
  // (buildPool's recency pass, fetchRecentFinds) are order-independent:
  // they count rows and take max/min dates rather than relying on order.
  // Every other endpoint keeps plain page numbering.
  const sliding = path === 'observations';
  const effectiveParams = sliding ? { ...params, order_by: 'id', order: 'asc' } : params;
  let page = 1, total = 0, results = [], idAbove = null, totalKnown = false, requests = 0, hitLimit = false;
  while (true) {
    // Page stays 1 in sliding mode, so a finite maxPages needs its own
    // request counter there; page numbering already enforces it otherwise.
    // (No current caller passes a finite maxPages; this keeps the parameter
    // honest in both modes if one ever does.)
    if (sliding ? requests >= maxPages : page > maxPages) { hitLimit = true; break; }
    requests++;
    const query = { ...effectiveParams, per_page: 200, page: sliding ? 1 : page };
    if (sliding && idAbove !== null) query.id_above = idAbove;
    const data = await apiGet(path, query, signal);
    const batch = data.results || [];
    results.push(...batch);
    // Under id_above, the API's total_results counts only the rows remaining
    // after the window, so it shrinks with every page (verified live: a
    // 12,818-row scan reported 6,418 partway through). In sliding mode only
    // the first response's total describes the whole set, and the loop must
    // end on a short page - never on a comparison against that moving total,
    // which would stop the scan about halfway through.
    if (!sliding || !totalKnown) { total = data.total_results ?? results.length; totalKnown = true; }
    onProgress?.({ label, loaded: results.length, total });
    if (batch.length < 200) break;
    if (!sliding && results.length >= total) break;
    if (sliding) {
      const lastId = Number(batch[batch.length - 1]?.id);
      // A full page whose last id is missing or does not advance means the
      // window cannot move. That must fail loudly: treating it as the end
      // of the results would silently accept a partial scan as complete.
      if (!Number.isFinite(lastId) || lastId <= (idAbove ?? 0)) {
        throw new Error(`Sliding-window paging on ${path} stalled: a full page ended at id ${String(batch[batch.length - 1]?.id)}, which does not advance past ${idAbove ?? 0}`);
      }
      idAbove = lastId;
    } else page++;
    await new Promise(r => setTimeout(r, 180));
  }
  // Reaching the request limit in sliding mode while rows may still be
  // outstanding must not return a partial dataset as if it were complete.
  if (hitLimit && sliding && !(totalKnown && results.length >= total)) {
    throw new Error(`Sliding-window paging on ${path} reached the ${maxPages}-request limit with results still outstanding`);
  }
  return results;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length); let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) { const i = cursor++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

// --- Geographic data identity: multi-profile switching DEFERRED ------------
// (Stage 2A corrections.) Every cache and checkpoint operation in this
// module is bound to the existing installation's keys - CACHE_KEY and
// CHECKPOINT_KEY, the Twin Cities Home Base identity the Home Base
// geographic profile records. The profile layer defines per-profile key
// identities (geographicDataKeys in src/profiles.js) and a session-level
// profile switch (switchGeographicProfile), but those are NOT wired into
// the read/write/refresh operations here: exactly one geographic profile
// is operational in this stage, and changing a session's active profile
// would not redirect any data operation. Wiring per-profile identities
// through sync and checkpointing is deferred to the stage that adds a
// second operational profile, because it must not disturb this
// installation's checkpoint fingerprint or resume behavior. Nothing in
// this module should be read as making profile switching operational.
function openCacheDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) return reject(new Error('IndexedDB unavailable'));
    const request = indexedDB.open('twin-cities-unobserved', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('cache');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function readCache() {
  try {
    const db = await openCacheDB();
    return await new Promise((resolve, reject) => {
      const req = db.transaction('cache','readonly').objectStore('cache').get(CACHE_KEY);
      req.onsuccess = () => resolve(req.result || null); req.onerror = () => reject(req.error);
    });
  } catch {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { return null; }
  }
}
export async function writeCache(data) {
  const value = { savedAt: Date.now(), data };
  try {
    const db = await openCacheDB();
    await new Promise((resolve,reject) => {
      const tx = db.transaction('cache','readwrite'); tx.objectStore('cache').put(value,CACHE_KEY);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (e) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(value)); return true; }
    catch { console.warn('Browser cache quota exceeded', e); return false; }
  }
}

async function readCheckpoint() {
  try {
    const db = await openCacheDB();
    const value = await new Promise((resolve, reject) => {
      const req = db.transaction('cache','readonly').objectStore('cache').get(CHECKPOINT_KEY);
      req.onsuccess = () => resolve(req.result || null); req.onerror = () => reject(req.error);
    });
    if (!value || Date.now() - (value.savedAt || 0) > CACHE_MAX_AGE) return null;
    return value.data || null;
  } catch { return null; }
}
// Returns true only when the checkpoint was actually persisted. A failed
// write must not break the sync, but it is never silent: the result is
// tracked by the caller and reported, because recovery after a reload is
// only guaranteed when this returns true.
async function writeCheckpoint(data) {
  try {
    const db = await openCacheDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('cache','readwrite'); tx.objectStore('cache').put({ savedAt: Date.now(), data }, CHECKPOINT_KEY);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch { return false; }
}
async function clearCheckpoint() {
  try {
    const db = await openCacheDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('cache','readwrite'); tx.objectStore('cache').delete(CHECKPOINT_KEY);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
  } catch { /* ignore */ }
}

// --- Profile registry migration (Stage 1) --------------------------------
// Non-destructive, idempotent metadata migration. It registers the User
// Profile and the Twin Cities Home Base Geographic Profile under
// PROFILES_KEY in the existing IndexedDB 'cache' store (same localStorage
// fallback pattern as the data cache). It never deletes, moves, or
// overwrites the data cache (CACHE_KEY), the sync checkpoint
// (CHECKPOINT_KEY), the targets list, or any localStorage preference, and
// the IndexedDB schema version is unchanged, so every existing record
// stays exactly where and how it was. Running it again after a successful
// run changes nothing: the stored registry is compared against the
// registry built from the current config and left untouched when they
// match. If a stored registry has drifted (older migration version,
// edited config), it is rewritten in place under the same key with its
// original createdAt preserved; the data cache is never part of the
// migration. Recovery: if the registry record is lost or corrupt, the
// next startup simply registers it again from data/config.json; no other
// data depends on it in Stage 1.
function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}
async function readProfileRecord() {
  try {
    const db = await openCacheDB();
    return await new Promise((resolve, reject) => {
      const req = db.transaction('cache','readonly').objectStore('cache').get(PROFILES_KEY);
      req.onsuccess = () => resolve(req.result || null); req.onerror = () => reject(req.error);
    });
  } catch {
    try { return JSON.parse(localStorage.getItem(PROFILES_KEY) || 'null'); } catch { return null; }
  }
}
async function writeProfileRecord(record) {
  try {
    const db = await openCacheDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('cache','readwrite'); tx.objectStore('cache').put(record, PROFILES_KEY);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (e) {
    try { localStorage.setItem(PROFILES_KEY, JSON.stringify(record)); return true; }
    catch { console.warn('Profile registry could not be saved', e); return false; }
  }
}
export async function readProfileRegistry() {
  return readProfileRecord();
}
export async function migrateProfiles(config) {
  const desired = buildProfileRegistry(config);
  const existing = await readProfileRecord();
  if (!existing) {
    const now = new Date().toISOString();
    const record = { ...desired, createdAt: now, updatedAt: now };
    const persisted = await writeProfileRecord(record);
    return { registry: record, created: true, changed: true, persisted };
  }
  const { createdAt, updatedAt, ...existingCore } = existing;
  if (stableStringify(existingCore) === stableStringify(desired)) {
    return { registry: existing, created: false, changed: false, persisted: true };
  }
  const record = { ...desired, createdAt: createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
  const persisted = await writeProfileRecord(record);
  return { registry: record, created: false, changed: true, persisted };
}

// --- Generic record access (Stage 2A) --------------------------------------
// The Stage 2A records (homepage layout, Find a Species ranking cache)
// live in the same IndexedDB 'cache' store under their own keys, with the
// same localStorage fallback as the profile registry. These helpers are
// key-generic versions of the profile record pattern; the existing
// profile/data/checkpoint functions above are untouched.
async function readRecord(key) {
  try {
    const db = await openCacheDB();
    return await new Promise((resolve, reject) => {
      const req = db.transaction('cache','readonly').objectStore('cache').get(key);
      req.onsuccess = () => resolve(req.result || null); req.onerror = () => reject(req.error);
    });
  } catch {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
  }
}
async function writeRecord(key, value) {
  try {
    const db = await openCacheDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('cache','readwrite'); tx.objectStore('cache').put(value, key);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (e) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { console.warn('Record could not be saved', key, e); return false; }
  }
}

// --- Homepage layout persistence (Stage 2A) ----------------------------------
// The layout is user-owned data under its own key (LAYOUT_KEY), fully
// independent of the geographic data cache, checkpoint, targets, and the
// profile registry: ensuring or saving a layout never reads or writes
// any of those records. First run writes the default layout, which
// represents the current Twin Cities homepage exactly. A stored layout
// is validated against the feature registry on every read; an invalid
// stored layout falls back to the default in memory (the stored record
// is left alone rather than silently overwritten).
export async function readLayoutConfig(registry = createFeatureRegistry()) {
  const stored = await readRecord(LAYOUT_KEY);
  if (!stored) return null;
  try { return validateLayout(stored, registry); }
  catch { return buildDefaultLayout(registry); }
}
export async function ensureLayoutConfig(registry = createFeatureRegistry()) {
  const existing = await readRecord(LAYOUT_KEY);
  if (existing) {
    try { return { layout: validateLayout(existing, registry), created: false, persisted: true }; }
    catch { return { layout: buildDefaultLayout(registry), created: false, persisted: false }; }
  }
  const layout = buildDefaultLayout(registry);
  const persisted = await writeRecord(LAYOUT_KEY, layout);
  return { layout, created: true, persisted };
}
export async function saveLayoutConfig(layout, registry = createFeatureRegistry()) {
  const validated = validateLayout(layout, registry);
  const persisted = await writeRecord(LAYOUT_KEY, validated);
  return { layout: validated, persisted };
}

// --- Find a Species ranking cache persistence (Stage 2A) ----------------------
// One cache record per (geographic profile, user) pair, under a key
// minted by the feature module. Freshness (six hours, same Chicago day)
// is the feature module's rule (isRankingCacheFresh); this layer only
// stores and returns the record. A failed weather or ranking refresh
// never deletes the stored record: callers keep using it with its age
// disclosed.
export async function readFindCache(key) {
  if (!key) return null;
  return readRecord(key);
}
export async function writeFindCache(key, cache) {
  if (!key) return false;
  return writeRecord(key, cache);
}

// --- Installation initialization (Stage 2A) -----------------------------------
// The single entry point that decides which installation pathway an app
// start takes:
//   - Existing installation: the config defines a user and an area, so
//     the Stage 1 profile migration runs exactly as before and the
//     session starts on the Home Base. Existing identity, targets,
//     preferences, caches, and checkpoints are preserved by that
//     migration's non-destructive design; nothing here re-onboards an
//     existing user.
//   - New installation: the config defines neither a usable user nor an
//     area, so the app initializes BLANK - no user profile, no
//     geographic profile, nothing written to storage, and a session that
//     flags onboarding as required. No assumed user or area is silently
//     created; the onboarding data model (createBlankInstallation) is
//     what a later stage's interface will complete.
export async function initializeInstallation(config) {
  if (configDefinesInstallation(config)) {
    const migration = await migrateProfiles(config);
    return {
      state: 'existing',
      blank: false,
      registry: migration.registry,
      migration,
      session: createSessionState(migration.registry),
      installation: migration.registry
    };
  }
  const installation = createBlankInstallation();
  return {
    state: 'blank',
    blank: true,
    registry: null,
    migration: null,
    session: createBlankSessionState(),
    installation
  };
}

// Tags a failure with the synchronization stage that produced it, so the
// interface can report which stage failed instead of a generic message.
async function stage(label, fn) {
  try { return await fn(); }
  catch (e) { if (e && typeof e === 'object' && !e.stage) e.stage = label; throw e; }
}

// Re-entrancy guard: overlapping calls share the one in-flight run, so two
// sync attempts can never interleave checkpoint writes or fetch twice.
// Ownership belongs to the first caller: its AbortSignal controls the run.
// A second caller with a different signal never controls the run - its
// signal can only cancel its own wait for the shared result.
let activeRefresh = null;
let activeRefreshSignal = null;
export function refreshData(args = {}) {
  if (activeRefresh) {
    const signal = args?.signal;
    if (!signal || signal === activeRefreshSignal) return activeRefresh;
    let onAbort = null;
    const wait = new Promise((_, reject) => {
      if (signal.aborted) { reject(signal.reason); return; }
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
    });
    return Promise.race([activeRefresh, wait]).finally(() => {
      if (onAbort) signal.removeEventListener('abort', onAbort);
    });
  }
  activeRefreshSignal = args?.signal || null;
  const sharedState = { checkpointSaved: false };
  activeRefresh = refreshDataRun(args, sharedState)
    .catch(e => { if (e && typeof e === 'object' && e.checkpointSaved === undefined) e.checkpointSaved = sharedState.checkpointSaved; throw e; })
    .finally(() => { activeRefresh = null; activeRefreshSignal = null; });
  return activeRefresh;
}

async function refreshDataRun({ config, mouStatuses = {}, onProgress, signal } = {}, sharedState = { checkpointSaved: false }) {
  // The User Profile is resolved from this run's configuration, and its
  // numeric ID drives every user-specific request below and the
  // checkpoint fingerprint.
  const profile = configureUserProfile(config);
  const userId = profile.inaturalistUserId;
  const counties = config.area.counties.map(c => ({ ...c, key: `${c.county}, ${c.state}` }));
  // Checkpointing: each phase's results are saved to IndexedDB as soon as the
  // phase (or county, for the per-county phases) completes. If the sync fails
  // partway, the checkpoint is preserved and the next Sync now resumes from
  // the last completed phase, even after a browser reload. The checkpoint is
  // cleared only after the complete dataset has been written to the main
  // cache, and ignored once it is older than CACHE_MAX_AGE or was written
  // for a different configuration (see checkpointFingerprint).
  const fingerprint = checkpointFingerprint(config, userId);
  let checkpoint = await readCheckpoint();
  if (!checkpoint || checkpoint.fingerprint !== fingerprint) checkpoint = { fingerprint };
  else sharedState.checkpointSaved = true; // a valid stored checkpoint was read and accepted
  let checkpointWrite = Promise.resolve();
  const saveCheckpoint = () => { checkpointWrite = checkpointWrite.then(async () => { sharedState.checkpointSaved = await writeCheckpoint(checkpoint); }); return checkpointWrite; };

  if (!checkpoint.countyRows) checkpoint.countyRows = {};
  const countyRows = await mapLimit(counties, 3, async county => {
    if (checkpoint.countyRows[county.key]) return { county, rows: checkpoint.countyRows[county.key] };
    const rows = await stage(`${county.county} Research Grade`, () => allPages('observations/species_counts', {
      place_id: county.place_id, quality_grade: 'research'
    }, { signal, onProgress, label: `${county.county} Research Grade` }));
    checkpoint.countyRows[county.key] = rows;
    await saveCheckpoint();
    return { county, rows };
  });
  if (!checkpoint.globalObserved) {
    checkpoint.globalObserved = await stage('Global observer exclusion', () => allPages('observations/species_counts', {
      user_id: userId
    }, { signal, onProgress, label: 'Global observer exclusion' }));
    await saveCheckpoint();
  }
  const globalObserved = checkpoint.globalObserved;
  if (!checkpoint.userArea) {
    checkpoint.userArea = await stage('Observer in-area species', () => allPages('observations/species_counts', {
      user_id: userId, place_id: counties.map(c => c.place_id).join(',')
    }, { signal, onProgress, label: 'Observer in-area species' }));
    await saveCheckpoint();
  }
  const userArea = checkpoint.userArea;

  const month = currentMonthNumber();
  const monthKey = currentMonthKey();
  if (!checkpoint.monthRows || checkpoint.monthKey !== monthKey) { checkpoint.monthRows = {}; checkpoint.monthKey = monthKey; }
  const monthRows = await mapLimit(counties, 3, async county => {
    if (checkpoint.monthRows[county.key]) return { county, rows: checkpoint.monthRows[county.key] };
    const rows = await stage(`${county.county} month ${month}`, () => allPages('observations/species_counts', {
      place_id: county.place_id, quality_grade: 'research', month
    }, { signal, onProgress, label: `${county.county} month ${month}` }));
    checkpoint.monthRows[county.key] = rows;
    await saveCheckpoint();
    return { county, rows };
  });

  // Taxonomic resolution (correction, 2026-11-30): the species_counts
  // phases above run WITHOUT a rank parameter, so their species rows
  // already aggregate observations identified to infraspecies (see the
  // resolution section above buildPool). The taxon-info map built from
  // the fetched rows resolves every row to its species parent, for the
  // pool and for the observer exclusion alike. Rows the map cannot
  // resolve - in practice none, because the endpoint returns no
  // infraspecies rows - get one bounded completion pass: their missing
  // ancestors are fetched from the taxa endpoint and checkpointed, so a
  // resumed sync does not refetch them. Taxon records are cached only
  // for this checkpoint's lifetime (per-sync in effect): taxonomy can
  // change, and a new sync re-derives them from fresh rows.
  const taxonInfo = buildTaxonInfo(countyRows, monthRows, globalObserved, userArea);
  const allCountRows = [...countyRows.flatMap(x => x.rows), ...monthRows.flatMap(x => x.rows), ...globalObserved, ...userArea];
  const unresolvedRows = allCountRows.filter(row => row?.taxon && INFRASPECIES_RANKS.has(row.taxon.rank) && resolveSpeciesParentId(row.taxon, taxonInfo) == null);
  if (unresolvedRows.length) {
    if (!checkpoint.taxonInfo) checkpoint.taxonInfo = {};
    for (const [id, t] of Object.entries(checkpoint.taxonInfo)) taxonInfo.set(Number(id), t);
    const stillUnresolved = unresolvedRows.filter(row => resolveSpeciesParentId(row.taxon, taxonInfo) == null);
    const missing = new Set();
    for (const row of stillUnresolved) {
      for (const a of row.taxon.ancestor_ids || []) {
        const aid = Number(a);
        if (aid !== Number(row.taxon.id) && !taxonInfo.has(aid)) missing.add(aid);
      }
    }
    const missingList = [...missing];
    for (let i = 0; i < missingList.length; i += 100) {
      const batch = missingList.slice(i, i + 100);
      const x = await stage('Taxon resolution', () => apiGet('taxa', { taxon_id: batch.join(','), per_page: 200 }, signal));
      for (const t of x.results || []) { checkpoint.taxonInfo[Number(t.id)] = t; taxonInfo.set(Number(t.id), t); }
    }
    if (missingList.length) await saveCheckpoint();
  }
  const globalObservedIds = resolveObservedSpeciesIds(globalObserved, taxonInfo);

  const since = new Date(Date.now() - 45 * 86400000).toISOString().slice(0,10);
  const placeIds = counties.map(c => c.place_id).join(',');
  // The scan window rolls daily, so a saved scan is only reused when it was
  // calculated for this exact start date; yesterday's checkpoint must not
  // silently satisfy today's scan.
  if (checkpoint.recentRows && checkpoint.scanSince !== since) delete checkpoint.recentRows;
  if (!checkpoint.recentRows) {
    // No rank parameter (extension of the taxonomic correction to
    // personal observation history, 2026-11-30): the scan must retrieve
    // observations identified to infraspecies so buildPool can
    // attribute their recency to the parent species. Rows that resolve
    // to no species are ignored there, so the wider net changes nothing
    // else about the scan.
    checkpoint.recentRows = await stage('45-day observation scan', () => allPages('observations', {
      place_id: placeIds, quality_grade: 'research,needs_id', d1: since,
      order_by: 'observed_on', order: 'desc'
    }, { signal, onProgress, label: '45-day observation scan' }));
    checkpoint.scanSince = since;
    await saveCheckpoint();
  }
  const recentRows = checkpoint.recentRows;

  let pool = buildPool({ countyRows, globalObservedIds, monthRows, recentRows, mouStatuses, taxonInfo });

  // Enrich the final pool with full taxon metadata (ancestry, conservation, establishment, photo).
  // Completed batches are checkpointed too, keyed to this exact pool ID list,
  // so a failure during enrichment resumes with only the missing batches.
  const ids = pool.map(s => s.id);
  const idsHash = ids.join(',');
  if (!checkpoint.taxa || checkpoint.taxaIdsHash !== idsHash) { checkpoint.taxa = {}; checkpoint.taxaIdsHash = idsHash; }
  const taxa = await mapLimit(Array.from({ length: Math.ceil(ids.length / 100) }, (_,i) => ids.slice(i*100,(i+1)*100)), 2,
    async (batch, i) => {
      if (checkpoint.taxa[i]) return checkpoint.taxa[i];
      const x = await stage('Taxon metadata', () => apiGet('taxa', { taxon_id: batch.join(','), per_page: 200, include_ancestors: true }, signal));
      const rows = x.results || [];
      checkpoint.taxa[i] = rows;
      await saveCheckpoint();
      return rows;
    });
  const taxonById = new Map(taxa.flat().map(t => [Number(t.id), t]));
  pool = pool.map(s => {
    const t = taxonById.get(s.id);
    if (!t) return s;
    return { ...s, taxon: t, commonName: t.preferred_common_name || t.name,
      scientificName: t.name, category: categoryForTaxon(t), establishment: t.establishment_means || null,
      introduced: ['introduced','invasive'].includes(String(t.establishment_means || '').toLowerCase()),
      conservationStatuses: t.conservation_statuses || [], ancestorsSearch: (t.ancestors || []).flatMap(a => [a.name,a.preferred_common_name]).filter(Boolean),
      photo: t.default_photo?.medium_url || t.default_photo?.square_url || null,
      taxonUrl: `https://www.inaturalist.org/taxa/${t.id}` };
  });

  if (!checkpoint.recentFinds) {
    checkpoint.recentFinds = await stage('Recent personal finds', () => fetchRecentFinds(userId, signal, onProgress));
    await saveCheckpoint();
  }
  const recentFinds = checkpoint.recentFinds;
  const data = {
    refreshedAt: new Date().toISOString(), month, monthName: currentMonthName(), counties,
    pool, recentFinds,
    diagnostics: {
      globalObservedSpecies: globalObservedIds.size,
      userAreaSpecies: resolveObservedSpeciesIds(userArea, taxonInfo).size,
      areaResearchGradeSpecies: new Set(countyRows.flatMap(x => [...resolveObservedSpeciesIds(x.rows, taxonInfo)])).size,
      poolSize: pool.length,
      countySpeciesCounts: countyRows.map(x => ({ county: x.county.key, species: resolveObservedSpeciesIds(x.rows, taxonInfo).size })),
      recent45DayObservationRows: recentRows.length
    }
  };
  const saved = await writeCache(data);
  if (saved) await clearCheckpoint();
  // "Data retrieved" and "data persisted" are different outcomes: when the
  // save failed, the checkpoint is retained above, and this flag is how the
  // interface learns not to announce a clean Sync complete.
  data.persisted = saved;
  data.checkpointSaved = sharedState.checkpointSaved;
  return data;
}

async function fetchRecentFinds(userId, signal, onProgress) {
  // No rank parameter (extension of the taxonomic correction to personal
  // observation history, 2026-11-30): the observer's finds include
  // observations identified to an infraspecies, grouped under their
  // resolved parent species below. There is deliberately no place
  // filter: a find anywhere counts, matching the Global observer
  // exclusion it mirrors.
  const observations = await allPages('observations', {
    user_id: userId, d1: RECENT_FINDS_START, order_by: 'observed_on', order: 'desc'
  }, { signal, onProgress, label: 'Recent personal finds' });
  // Resolution uses the same layer as pool eligibility. The taxon-info
  // map is seeded from the retrieved observations themselves; any
  // ancestor a retrieved infraspecies taxon needs but the set does not
  // contain is fetched once from the taxa endpoint (batched, bounded by
  // the retrieved taxa's own ancestry), mirroring the refresh pipeline's
  // completion pass. A taxon whose species parent still cannot be
  // established fails safe: it forms no find and is never assigned a
  // parent by name.
  const taxonInfo = buildTaxonInfo(observations.map(o => ({ taxon: o.taxon })));
  const missing = new Set();
  for (const obs of observations) {
    const t = obs.taxon;
    if (!t || !INFRASPECIES_RANKS.has(t.rank)) continue;
    if (resolveSpeciesParentId(t, taxonInfo) != null) continue;
    for (const a of t.ancestor_ids || []) {
      const aid = Number(a);
      if (aid !== Number(t.id) && !taxonInfo.has(aid)) missing.add(aid);
    }
  }
  const missingList = [...missing];
  for (let i = 0; i < missingList.length; i += 100) {
    const x = await apiGet('taxa', { taxon_id: missingList.slice(i, i + 100).join(','), per_page: 200 }, signal);
    for (const t of x.results || []) taxonInfo.set(Number(t.id), t);
  }
  // Group the window's observations by resolved parent species, so
  // several infraspecies of one species produce a single find. The
  // first observation met per parent is the group's representative,
  // kept only for the county fallback below; the find itself is dated
  // by the earliest-observation lookup, so retrieval order does not
  // affect the result.
  const groups = new Map();
  for (const obs of observations) {
    if (!obs.taxon) continue;
    const parentId = resolveSpeciesParentId(obs.taxon, taxonInfo);
    if (parentId == null) continue;
    if (!groups.has(parentId)) {
      const taxon = taxonInfoLookup(taxonInfo, parentId);
      groups.set(parentId, { parentId, taxon: taxon && taxon.rank === 'species' ? taxon : obs.taxon, rep: obs });
    }
  }
  const finds = await mapLimit([...groups.values()], 3, async ({ parentId, taxon, rep }) => {
    // taxon_id matches the species' infraspecies too (verified live,
    // see the taxonomic resolution section), so this lookup returns the
    // observer's earliest observation of the parent species in any of
    // its forms - the same lookup the species-only version made.
    const first = await apiGet('observations', { user_id: userId, taxon_id: parentId, order_by: 'observed_on', order: 'asc', per_page: 1 }, signal);
    const earliest = first.results?.[0] || rep;
    if (earliest.observed_on < RECENT_FINDS_START) return null;
    // Preserve the find observation's actual identification: when it was
    // identified to an infraspecies of this species, the entry carries
    // that taxon as a qualification (identifiedAs). The parent species
    // stays the entry's identity; the observation is never relabelled
    // as though it had been uploaded at species rank, and observing one
    // infraspecies is not presented as documenting the others.
    let identifiedAs = null;
    const et = earliest.taxon;
    if (et && INFRASPECIES_RANKS.has(et.rank) && resolveSpeciesParentId(et, taxonInfo) === parentId) {
      identifiedAs = { id: Number(et.id), name: et.name || null, preferred_common_name: et.preferred_common_name || null, rank: et.rank };
    }
    return { taxon, identifiedAs, firstObserved: earliest.observed_on, county: earliest.place?.name || rep.place?.name || 'County unavailable', observationUrl: `https://www.inaturalist.org/observations/${earliest.id}`, observationId: earliest.id };
  });
  return finds.filter(Boolean).sort((a,b) => b.firstObserved.localeCompare(a.firstObserved));
}

export function poolDiagnostics(data) {
  const pool = data.pool || [];
  return {
    poolSize: pool.length,
    casualBirds: pool.filter(s => s.category === 'Birds' && s.mouStatus === 'Casual').length,
    birdsWithMouStatus: pool.filter(s => s.category === 'Birds' && s.mouStatus).length,
    introduced: pool.filter(s => s.introduced).length,
    topFive: [...pool].sort((a,b) => b.areaCount-a.areaCount).slice(0,5).map(s => s.commonName)
  };
}
