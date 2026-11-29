/* Twin Cities Unobserved Species Search — data layer
 * Public iNaturalist API only. Pure pool logic is exported for deterministic tests.
 */
export const API = 'https://api.inaturalist.org/v1';
export const USER_ID = 9701310;
export const USERNAME = 'ahoppe2025';
export const MIN_AREA_OBSERVATIONS = 3;
export const RECENT_FINDS_START = '2026-11-21';
export const CACHE_KEY = 'tcus-data-v1';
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

let nextApiRequestAt = 0;
async function apiGet(path, params = {}, signal) {
  const wait = Math.max(0, nextApiRequestAt - Date.now());
  nextApiRequestAt = Math.max(Date.now(), nextApiRequestAt) + 1100;
  if (wait) await new Promise(r => setTimeout(r, wait));
  const url = new URL(`${API}/${path}`);
  for (const [k,v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`iNaturalist API ${response.status}: ${path}`);
  return response.json();
}

async function allPages(path, params, { signal, onProgress, label, maxPages = Infinity } = {}) {
  let page = 1, total = 0, results = [];
  while (page <= maxPages) {
    const data = await apiGet(path, { ...params, per_page: 200, page }, signal);
    const batch = data.results || [];
    results.push(...batch);
    total = data.total_results ?? results.length;
    onProgress?.({ label, loaded: results.length, total });
    if (batch.length < 200 || results.length >= total) break;
    page++;
    await new Promise(r => setTimeout(r, 180));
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
  } catch (e) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(value)); } catch { console.warn('Browser cache quota exceeded', e); }
  }
}

export async function refreshData({ config, mouStatuses = {}, onProgress, signal } = {}) {
  const counties = config.area.counties.map(c => ({ ...c, key: `${c.county}, ${c.state}` }));
  const countyRows = await mapLimit(counties, 3, async county => {
    const rows = await allPages('observations/species_counts', {
      place_id: county.place_id, quality_grade: 'research', rank: 'species'
    }, { signal, onProgress, label: `${county.county} Research Grade` });
    return { county, rows };
  });
  const globalObserved = await allPages('observations/species_counts', {
    user_id: USER_ID, rank: 'species'
  }, { signal, onProgress, label: 'Global observer exclusion' });
  const globalObservedIds = new Set(globalObserved.map(x => Number(x.taxon?.id)).filter(Boolean));
  const userArea = await allPages('observations/species_counts', {
    user_id: USER_ID, place_id: counties.map(c => c.place_id).join(','), rank: 'species'
  }, { signal, onProgress, label: 'Observer in-area species' });

  const month = currentMonthNumber();
  const monthRows = await mapLimit(counties, 3, async county => ({ county, rows: await allPages('observations/species_counts', {
    place_id: county.place_id, quality_grade: 'research', rank: 'species', month
  }, { signal, onProgress, label: `${county.county} month ${month}` }) }));

  const since = new Date(Date.now() - 45 * 86400000).toISOString().slice(0,10);
  const placeIds = counties.map(c => c.place_id).join(',');
  const recentRows = await allPages('observations', {
    place_id: placeIds, quality_grade: 'research,needs_id', rank: 'species', d1: since,
    order_by: 'observed_on', order: 'desc'
  }, { signal, onProgress, label: '45-day observation scan' });

  let pool = buildPool({ countyRows, globalObservedIds, monthRows, recentRows, mouStatuses });

  // Enrich the final pool with full taxon metadata (ancestry, conservation, establishment, photo).
  const ids = pool.map(s => s.id);
  const taxa = await mapLimit(Array.from({ length: Math.ceil(ids.length / 100) }, (_,i) => ids.slice(i*100,(i+1)*100)), 2,
    async batch => apiGet('taxa', { taxon_id: batch.join(','), per_page: 200, include_ancestors: true }, signal).then(x => x.results || []));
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

  const recentFinds = await fetchRecentFinds(signal, onProgress);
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
  await writeCache(data);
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
