/* Twin Cities Unobserved Species Search — data layer
 * Public iNaturalist API only. Pure pool logic is exported for deterministic tests.
 */
export const API = 'https://api.inaturalist.org/v1';
export const USER_ID = 9701310;
export const USERNAME = 'ahoppe2025';
export const MIN_AREA_OBSERVATIONS = 3;
export const RECENT_FINDS_START = '2026-11-21';
export const CACHE_KEY = 'tcus-data-v1';
export const CHECKPOINT_KEY = 'tcus-checkpoint-v1';
const CHECKPOINT_VERSION = 2;

// A checkpoint is only reused when it was written for exactly this
// configuration: same observer, same counties (names and place IDs, in
// order), and the same sync parameters. Anything else discards it.
function checkpointFingerprint(config) {
  const counties = config.area.counties.map(c => `${c.county}, ${c.state}:${c.place_id}`).join('|');
  return [CHECKPOINT_VERSION, USER_ID, MIN_AREA_OBSERVATIONS, RECENT_FINDS_START, counties].join('::');
}
export const CACHE_MAX_AGE = 24 * 60 * 60 * 1000;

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

export function buildPool({ countyRows, globalObservedIds, monthRows = [], recentRows = [], mouStatuses = {} }) {
  const global = globalObservedIds instanceof Set ? globalObservedIds : new Set(globalObservedIds || []);
  const byTaxon = new Map();
  const countyByPlaceId = new Map(countyRows.map(({county}) => [Number(county.place_id), county.key]));
  for (const { county, rows } of countyRows) {
    for (const row of rows) {
      const t = row.taxon;
      if (!t || t.rank !== 'species') continue;
      const id = Number(t.id);
      if (!byTaxon.has(id)) byTaxon.set(id, { id, taxon: t, areaCount: 0, countyCounts: {}, monthCounts: {}, lastObservedAt: null, lastObservationId: null, last30DayCount: 0, last30DayCountyCounts: {} });
      const item = byTaxon.get(id);
      const count = Number(row.count || 0);
      item.areaCount += count;
      item.countyCounts[county.key] = (item.countyCounts[county.key] || 0) + count;
    }
  }
  for (const { county, rows } of monthRows) {
    for (const row of rows) {
      const id = Number(row.taxon?.id);
      const item = byTaxon.get(id);
      if (item) item.monthCounts[county.key] = Number(row.count || 0);
    }
  }
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0,10);
  for (const obs of recentRows) {
    const id = Number(obs.taxon?.id);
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
  const counties = config.area.counties.map(c => ({ ...c, key: `${c.county}, ${c.state}` }));
  // Checkpointing: each phase's results are saved to IndexedDB as soon as the
  // phase (or county, for the per-county phases) completes. If the sync fails
  // partway, the checkpoint is preserved and the next Sync now resumes from
  // the last completed phase, even after a browser reload. The checkpoint is
  // cleared only after the complete dataset has been written to the main
  // cache, and ignored once it is older than CACHE_MAX_AGE or was written
  // for a different configuration (see checkpointFingerprint).
  const fingerprint = checkpointFingerprint(config);
  let checkpoint = await readCheckpoint();
  if (!checkpoint || checkpoint.fingerprint !== fingerprint) checkpoint = { fingerprint };
  else sharedState.checkpointSaved = true; // a valid stored checkpoint was read and accepted
  let checkpointWrite = Promise.resolve();
  const saveCheckpoint = () => { checkpointWrite = checkpointWrite.then(async () => { sharedState.checkpointSaved = await writeCheckpoint(checkpoint); }); return checkpointWrite; };

  if (!checkpoint.countyRows) checkpoint.countyRows = {};
  const countyRows = await mapLimit(counties, 3, async county => {
    if (checkpoint.countyRows[county.key]) return { county, rows: checkpoint.countyRows[county.key] };
    const rows = await stage(`${county.county} Research Grade`, () => allPages('observations/species_counts', {
      place_id: county.place_id, quality_grade: 'research', rank: 'species'
    }, { signal, onProgress, label: `${county.county} Research Grade` }));
    checkpoint.countyRows[county.key] = rows;
    await saveCheckpoint();
    return { county, rows };
  });
  if (!checkpoint.globalObserved) {
    checkpoint.globalObserved = await stage('Global observer exclusion', () => allPages('observations/species_counts', {
      user_id: USER_ID, rank: 'species'
    }, { signal, onProgress, label: 'Global observer exclusion' }));
    await saveCheckpoint();
  }
  const globalObserved = checkpoint.globalObserved;
  const globalObservedIds = new Set(globalObserved.map(x => Number(x.taxon?.id)).filter(Boolean));
  if (!checkpoint.userArea) {
    checkpoint.userArea = await stage('Observer in-area species', () => allPages('observations/species_counts', {
      user_id: USER_ID, place_id: counties.map(c => c.place_id).join(','), rank: 'species'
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
      place_id: county.place_id, quality_grade: 'research', rank: 'species', month
    }, { signal, onProgress, label: `${county.county} month ${month}` }));
    checkpoint.monthRows[county.key] = rows;
    await saveCheckpoint();
    return { county, rows };
  });

  const since = new Date(Date.now() - 45 * 86400000).toISOString().slice(0,10);
  const placeIds = counties.map(c => c.place_id).join(',');
  // The scan window rolls daily, so a saved scan is only reused when it was
  // calculated for this exact start date; yesterday's checkpoint must not
  // silently satisfy today's scan.
  if (checkpoint.recentRows && checkpoint.scanSince !== since) delete checkpoint.recentRows;
  if (!checkpoint.recentRows) {
    checkpoint.recentRows = await stage('45-day observation scan', () => allPages('observations', {
      place_id: placeIds, quality_grade: 'research,needs_id', rank: 'species', d1: since,
      order_by: 'observed_on', order: 'desc'
    }, { signal, onProgress, label: '45-day observation scan' }));
    checkpoint.scanSince = since;
    await saveCheckpoint();
  }
  const recentRows = checkpoint.recentRows;

  let pool = buildPool({ countyRows, globalObservedIds, monthRows, recentRows, mouStatuses });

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
    checkpoint.recentFinds = await stage('Recent personal finds', () => fetchRecentFinds(signal, onProgress));
    await saveCheckpoint();
  }
  const recentFinds = checkpoint.recentFinds;
  const data = {
    refreshedAt: new Date().toISOString(), month, monthName: currentMonthName(), counties,
    pool, recentFinds,
    diagnostics: {
      globalObservedSpecies: globalObservedIds.size,
      userAreaSpecies: userArea.length,
      areaResearchGradeSpecies: new Set(countyRows.flatMap(x => x.rows.map(r => r.taxon?.id))).size,
      poolSize: pool.length,
      countySpeciesCounts: countyRows.map(x => ({ county: x.county.key, species: x.rows.length })),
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

async function fetchRecentFinds(signal, onProgress) {
  const observations = await allPages('observations', {
    user_id: USER_ID, d1: RECENT_FINDS_START, rank: 'species', order_by: 'observed_on', order: 'desc'
  }, { signal, onProgress, label: 'Recent personal finds' });
  const firstByTaxon = new Map();
  for (const obs of observations) {
    if (!obs.taxon || obs.taxon.rank !== 'species') continue;
    const id = Number(obs.taxon.id);
    if (!firstByTaxon.has(id)) firstByTaxon.set(id, obs);
  }
  const finds = await mapLimit([...firstByTaxon.values()], 3, async obs => {
    const first = await apiGet('observations', { user_id: USER_ID, taxon_id: obs.taxon.id, order_by: 'observed_on', order: 'asc', per_page: 1 }, signal);
    const earliest = first.results?.[0] || obs;
    if (earliest.observed_on < RECENT_FINDS_START) return null;
    return { taxon: obs.taxon, firstObserved: earliest.observed_on, county: earliest.place?.name || obs.place?.name || 'County unavailable', observationUrl: `https://www.inaturalist.org/observations/${earliest.id}`, observationId: earliest.id };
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
