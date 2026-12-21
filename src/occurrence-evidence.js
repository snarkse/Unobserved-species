/* Bounded, source-aware occurrence records for Stage 2B.2.
 * Only fields consumed by the application are retained. Original taxon and
 * occurrence identifiers stay namespaced by source; uncertain records stay
 * separate rather than being merged by similar names or nearby coordinates.
 */

export const GBIF_OCCURRENCE_API = 'https://api.gbif.org/v1/occurrence/search';
export const GBIF_TAXON_MATCH_API = 'https://api.gbif.org/v1/species/match';
export const GBIF_PAGE_SIZE = 300;
export const GBIF_MAX_SEARCH_PAGES = 2;

const cleanNumber = value => value != null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
const cleanText = value => typeof value === 'string' && value.trim() ? value.trim() : null;

export function normalizeINatOccurrence(record, { retrievedAt = new Date().toISOString() } = {}) {
  if (!record || record.id == null) return null;
  return {
    source: 'inat',
    sourceRecordId: String(record.id),
    sourceTaxonId: record.taxon?.id == null ? null : String(record.taxon.id),
    taxon: {
      id: record.taxon?.id == null ? null : String(record.taxon.id),
      name: cleanText(record.taxon?.name),
      commonName: cleanText(record.taxon?.preferred_common_name),
      rank: cleanText(record.taxon?.rank),
      ancestorIds: Array.isArray(record.taxon?.ancestor_ids) ? record.taxon.ancestor_ids.map(String) : []
    },
    eventDate: cleanText(record.observed_on),
    eventDateTime: cleanText(record.time_observed_at),
    qualityGrade: cleanText(record.quality_grade),
    placeId: cleanNumber(record.place_id),
    placeIds: Array.isArray(record.place_ids) ? record.place_ids.map(cleanNumber).filter(Number.isFinite) : [],
    locality: cleanText(record.place_guess) || cleanText(record.place?.name),
    latitude: cleanNumber(record.latitude),
    longitude: cleanNumber(record.longitude),
    coordinateUncertaintyMeters: cleanNumber(record.positional_accuracy),
    sourceUrl: cleanText(record.uri) || `https://www.inaturalist.org/observations/${record.id}`,
    retrievedAt
  };
}

export function normalizeGbifOccurrence(record, { retrievedAt = new Date().toISOString() } = {}) {
  if (!record || record.key == null) return null;
  return {
    source: 'gbif',
    sourceRecordId: String(record.key),
    sourceTaxonId: record.taxonKey == null ? null : String(record.taxonKey),
    acceptedTaxonId: record.acceptedTaxonKey == null ? null : String(record.acceptedTaxonKey),
    taxon: {
      id: record.taxonKey == null ? null : String(record.taxonKey),
      acceptedId: record.acceptedTaxonKey == null ? null : String(record.acceptedTaxonKey),
      name: cleanText(record.scientificName),
      acceptedName: cleanText(record.acceptedScientificName),
      rank: cleanText(record.taxonRank)
    },
    eventDate: cleanText(record.eventDate),
    countryCode: cleanText(record.countryCode),
    stateProvince: cleanText(record.stateProvince),
    county: cleanText(record.county),
    locality: cleanText(record.locality),
    latitude: cleanNumber(record.decimalLatitude),
    longitude: cleanNumber(record.decimalLongitude),
    coordinateUncertaintyMeters: cleanNumber(record.coordinateUncertaintyInMeters),
    basisOfRecord: cleanText(record.basisOfRecord),
    occurrenceStatus: cleanText(record.occurrenceStatus),
    datasetKey: cleanText(record.datasetKey),
    datasetName: cleanText(record.datasetName),
    externalOccurrenceId: cleanText(record.occurrenceID),
    issueCodes: Array.isArray(record.issues) ? record.issues.map(String) : [],
    sourceUrl: `https://www.gbif.org/occurrence/${record.key}`,
    retrievedAt
  };
}

function inatIdReferencedByGbif(record) {
  const value = record.externalOccurrenceId || '';
  const match = value.match(/(?:inaturalist\.org\/(?:observations|observations\/show)\/|inat:)(\d+)/i);
  return match?.[1] || null;
}

// Group exact same-source duplicates, and cross-source records only when
// GBIF explicitly carries the exact iNaturalist observation identifier.
// Similar taxa, dates, or coordinates alone never cause a merge.
export function groupOccurrenceEvidence(records = []) {
  const groups = new Map();
  for (const record of records.filter(Boolean)) {
    const matchId = record.source === 'gbif' ? inatIdReferencedByGbif(record) : null;
    const key = matchId ? `inat:${matchId}` : `${record.source}:${record.sourceRecordId}`;
    if (!groups.has(key)) groups.set(key, { evidenceKey: key, matchBasis: matchId ? 'explicit shared observation ID' : 'source record ID', records: [] });
    const group = groups.get(key);
    if (!group.records.some(r => r.source === record.source && r.sourceRecordId === record.sourceRecordId)) group.records.push(record);
  }
  return [...groups.values()];
}

async function wait(ms, signal) {
  if (signal?.aborted) throw signal.reason || new DOMException('Aborted', 'AbortError');
  await new Promise((resolve, reject) => {
    const done = () => { signal?.removeEventListener('abort', abort); resolve(); };
    const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); reject(signal.reason || new DOMException('Aborted', 'AbortError')); };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

let lastGbifRequestAt = 0;
async function gbifGet(url, signal) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const gap = 1100 - (Date.now() - lastGbifRequestAt);
    if (gap > 0) await wait(gap, signal);
    lastGbifRequestAt = Date.now();
    const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
    if (response.ok) return response.json();
    const error = new Error(`GBIF request failed (${response.status})`);
    error.status = response.status;
    if (![408, 425, 429, 500, 502, 503, 504].includes(response.status) || attempt === 3) throw error;
    const retryAfter = response.headers.get('Retry-After');
    const retrySeconds = Number(retryAfter);
    const retryDate = Date.parse(retryAfter || '');
    const serverDelay = Number.isFinite(retrySeconds) ? retrySeconds * 1000 : Number.isFinite(retryDate) ? retryDate - Date.now() : 0;
    await wait(Math.min(60000, Math.max(1100, serverDelay || 1100 * (attempt + 1))), signal);
  }
  throw new Error('GBIF request could not be completed.');
}

export async function matchGbifTaxon(scientificName, { signal } = {}) {
  const name = cleanText(scientificName);
  if (!name) return { status: 'unavailable', reason: 'No scientific name supplied', match: null };
  try {
    const url = new URL(GBIF_TAXON_MATCH_API);
    url.searchParams.set('name', name);
    url.searchParams.set('verbose', 'false');
    const match = await gbifGet(url, signal);
    if (!match?.usageKey || match.matchType === 'NONE') return { status: 'unresolved', match: null };
    return { status: 'available', match: {
      sourceTaxonId: String(match.usageKey), acceptedTaxonId: match.acceptedUsageKey == null ? null : String(match.acceptedUsageKey),
      name: cleanText(match.scientificName), rank: cleanText(match.rank), matchType: cleanText(match.matchType),
      sourceUrl: `https://www.gbif.org/species/${match.usageKey}`
    } };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: 'unavailable', reason: String(error.message || error), match: null };
  }
}

// Bounded taxon-and-area query for on-demand or checkpointed callers. GBIF
// allows at most 300 results per page and a 100,000-row offset window, so
// this adapter intentionally caps the number of pages per call.
export async function fetchGbifOccurrences({ taxonKey, geometry, fromYear, toYear, maxPages = 1, signal, onProgress } = {}) {
  if (!taxonKey || !geometry) return { status: 'unavailable', records: [], total: 0, error: 'A GBIF taxon key and county-area geometry are required.' };
  const pageLimit = Math.max(1, Math.min(GBIF_MAX_SEARCH_PAGES, Number(maxPages) || 1));
  const records = [];
  let total = 0;
  try {
    for (let page = 0; page < pageLimit; page++) {
      const url = new URL(GBIF_OCCURRENCE_API);
      url.searchParams.set('taxonKey', String(taxonKey));
      url.searchParams.set('geometry', geometry);
      url.searchParams.set('hasCoordinate', 'true');
      url.searchParams.set('occurrenceStatus', 'PRESENT');
      url.searchParams.set('limit', String(GBIF_PAGE_SIZE));
      url.searchParams.set('offset', String(page * GBIF_PAGE_SIZE));
      if (fromYear) url.searchParams.set('year', `${fromYear},${toYear || new Date().getUTCFullYear()}`);
      const result = await gbifGet(url, signal);
      total = Number(result.count) || 0;
      const normalized = (result.results || []).map(row => normalizeGbifOccurrence(row)).filter(Boolean);
      records.push(...normalized);
      onProgress?.({ loaded: records.length, total, page: page + 1, pageLimit });
      if (normalized.length < GBIF_PAGE_SIZE || records.length >= total) break;
    }
    return { status: records.length >= total ? 'complete' : 'partial', records, total, pages: Math.ceil(records.length / GBIF_PAGE_SIZE) };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: records.length ? 'partial' : 'unavailable', records, total, error: String(error.message || error) };
  }
}
