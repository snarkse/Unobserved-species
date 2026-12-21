/* Twin Cities Unobserved Species Search — data layer
 * Public iNaturalist and GBIF sources. Pure pool logic is exported for deterministic tests.
 */
import { buildUserProfile, buildProfileRegistry, PROFILES_KEY, createBlankInstallation, createBlankSessionState, createSessionState, configDefinesInstallation } from './profiles.js';
import { createFeatureRegistry } from './features.js';
import { LAYOUT_KEY, buildDefaultLayout, validateLayout } from './layout.js';
import { passesSpeciesSearch } from './species-search.js';
import { normalizeINatOccurrence, matchGbifTaxon, fetchGbifOccurrences, groupOccurrenceEvidence } from './occurrence-evidence.js';
import { canReuseRefreshInputs, makeIncrementalSeed, packRefreshInputs, unpackRefreshInputs, DELTA_OVERLAP_MS, MAX_DELTA_PAGES } from './refresh-planning.js';
export { LAYOUT_KEY };

export const API = 'https://api.inaturalist.org/v1';
export const MIN_AREA_OBSERVATIONS = 3;
// The fixed date is retained only as a migration reference for old caches.
// New installations establish a per-user first-use baseline and keep it fixed.
export const LEGACY_RECENT_FINDS_START = '2026-11-21';
export const RECENT_FINDS_BACKFILL_DAYS = 7;
export const OCCURRENCE_EVIDENCE_MAX_AGE = 14 * 24 * 60 * 60 * 1000;
export const CACHE_KEY = 'tcus-data-v1';
export const CHECKPOINT_KEY = 'tcus-checkpoint-v1';
// Checkpoint versions advance when a change would make older saved batches
// unsafe to resume. Version 6 bounds source fields and records page progress,
// with profile-specific Recent Finds cursor and first-page detail semantics.
const CHECKPOINT_VERSION = 6;

// A checkpoint is only reused when it was written for exactly this
// configuration: same observer, same counties (names and place IDs, in
// order), and the same sync parameters. Anything else discards it. The
// observer component is the User Profile's numeric iNaturalist ID,
// supplied by the caller (see the user identity section below), so the
// fingerprint format changes only through CHECKPOINT_VERSION: changing
// observer, geographic coverage, or resume semantics invalidates old work.
export function checkpointFingerprint(config, userId) {
  const counties = config.area.counties.map(c => `${c.county}, ${c.state}:${c.place_id}`).join('|');
  return [CHECKPOINT_VERSION, userId, MIN_AREA_OBSERVATIONS, RECENT_FINDS_BACKFILL_DAYS, counties].join('::');
}
// Keep cached occurrence data fresh for five hours before automatic refresh is due.
export const CACHE_MAX_AGE = 5 * 60 * 60 * 1000;
const RECENT_FINDS_STATE_KEY = userId => `tcus-recent-finds-v2:${userId}`;
const DATA_CACHE_SCHEMA_VERSION = 4;

// Source responses are larger than this application needs. Project them at
// the cache boundary so checkpoints keep only consumed values and source IDs.
function boundedTaxon(taxon) {
  if (!taxon || typeof taxon !== 'object') return null;
  const ancestors = Array.isArray(taxon.ancestors) ? taxon.ancestors.map(a => ({
    id: Number(a.id) || null, rank: a.rank || null,
    name: a.name || null, preferred_common_name: a.preferred_common_name || null
  })) : [];
  const statuses = Array.isArray(taxon.conservation_statuses) ? taxon.conservation_statuses.map(s => ({
    status_name: s.status_name || null, status: s.status || null,
    authority_name: s.authority?.name || s.authority_name || null
  })) : [];
  return {
    id: Number(taxon.id) || null, rank: taxon.rank || null,
    name: taxon.name || null, preferred_common_name: taxon.preferred_common_name || null,
    observations_count: Number.isFinite(Number(taxon.observations_count)) ? Number(taxon.observations_count) : null,
    ancestor_ids: Array.isArray(taxon.ancestor_ids) ? taxon.ancestor_ids.map(Number).filter(Number.isFinite) : [],
    ancestors, iconic_taxon_name: taxon.iconic_taxon_name || null,
    establishment_means: taxon.establishment_means || null,
    conservation_statuses: statuses,
    default_photo: taxon.default_photo ? {
      medium_url: taxon.default_photo.medium_url || null,
      square_url: taxon.default_photo.square_url || null
    } : null
  };
}
function boundedCountRows(rows) {
  return (rows || []).map(row => ({ count: Number(row.count) || 0, taxon: boundedTaxon(row.taxon) })).filter(row => row.taxon?.id);
}
function boundedObservation(observation) {
  if (!observation || typeof observation !== 'object') return null;
  const placeIds = Array.isArray(observation.place_ids) ? observation.place_ids.map(Number).filter(Number.isFinite) : [];
  return {
    id: Number(observation.id) || null,
    taxon: boundedTaxon(observation.taxon),
    observed_on: observation.observed_on || null,
    time_observed_at: observation.time_observed_at || null,
    quality_grade: observation.quality_grade || null,
    place_id: Number(observation.place_id) || null,
    place_ids: placeIds,
    place: observation.place ? { id: Number(observation.place.id) || null, name: observation.place.name || null } : null,
    place_guess: observation.place_guess || null,
    latitude: observation.latitude != null && observation.latitude !== '' && Number.isFinite(Number(observation.latitude)) ? Number(observation.latitude) : null,
    longitude: observation.longitude != null && observation.longitude !== '' && Number.isFinite(Number(observation.longitude)) ? Number(observation.longitude) : null,
    positional_accuracy: observation.positional_accuracy != null && observation.positional_accuracy !== '' && Number.isFinite(Number(observation.positional_accuracy)) ? Number(observation.positional_accuracy) : null,
    uri: observation.uri || (observation.id ? `https://www.inaturalist.org/observations/${observation.id}` : null)
  };
}
function boundedObservations(rows) { return (rows || []).map(boundedObservation).filter(row => row?.id && row.taxon?.id); }
function boundedEvidenceRecord(record) {
  if (!record || !/^[a-z][a-z0-9_-]{1,31}$/i.test(String(record.source || '')) || !record.sourceRecordId) return null;
  return {
    source: record.source, sourceRecordId: String(record.sourceRecordId),
    sourceTaxonId: record.sourceTaxonId == null ? null : String(record.sourceTaxonId),
    acceptedTaxonId: record.acceptedTaxonId == null ? null : String(record.acceptedTaxonId),
    taxon: record.taxon ? Object.fromEntries(Object.entries(record.taxon).filter(([key])=>['id','acceptedId','name','commonName','acceptedName','rank','ancestorIds'].includes(key))) : null,
    eventDate: record.eventDate || null, eventDateTime: record.eventDateTime || null,
    qualityGrade: record.qualityGrade || null,
    countryCode: record.countryCode || null, stateProvince: record.stateProvince || null,
    county: record.county || null, locality: record.locality || null,
    placeId: record.placeId ?? null, placeIds: Array.isArray(record.placeIds) ? record.placeIds : [],
    latitude: record.latitude ?? null, longitude: record.longitude ?? null,
    coordinateUncertaintyMeters: record.coordinateUncertaintyMeters ?? null,
    basisOfRecord: record.basisOfRecord || null, occurrenceStatus: record.occurrenceStatus || null,
    datasetKey: record.datasetKey || null, datasetName: record.datasetName || null,
    externalOccurrenceId: record.externalOccurrenceId || null,
    issueCodes: Array.isArray(record.issueCodes) ? record.issueCodes : [],
    sourceUrl: record.sourceUrl || null, retrievedAt: record.retrievedAt || null
  };
}
function boundedCachedData(data) {
  if (!data || typeof data !== 'object') return data;
  const legacyFullTaxonomy = Number(data.cacheSchemaVersion || 0) < 4;
  const pool = Array.isArray(data.pool) ? data.pool.map(s => ({
    ...s, taxon: boundedTaxon(s.taxon),
    detailLoaded: s.detailLoaded ?? legacyFullTaxonomy,
    conservationStatuses: Array.isArray(s.conservationStatuses) ? s.conservationStatuses.map(status => ({
      status_name: status.status_name || null, status: status.status || null,
      authority_name: status.authority?.name || status.authority_name || null
    })) : []
  })) : [];
  const recentFinds = Array.isArray(data.recentFinds) ? data.recentFinds.map(f => ({
    key: f.key || (f.taxonId ? `inat:${f.taxonId}` : null),
    taxonId: Number(f.taxonId || f.taxon?.id) || null,
    taxon: boundedTaxon(f.taxon),
    taxonDetailLoaded: f.taxonDetailLoaded === true,
    identifiedAs: f.identifiedAs ? {
      id: Number(f.identifiedAs.id) || null, name: f.identifiedAs.name || null,
      preferred_common_name: f.identifiedAs.preferred_common_name || null,
      rank: f.identifiedAs.rank || null
    } : null,
    firstObserved: f.firstObserved || null, county: f.county || null,
    observationId: Number(f.observationId) || null,
    source: f.source || 'iNaturalist', sourceRecordId: String(f.sourceRecordId || f.observationId || ''),
    sourceTaxonId: f.sourceTaxonId == null ? String(f.taxonId || f.taxon?.id || '') : String(f.sourceTaxonId),
    observationUrl: f.observationUrl || (f.observationId ? `https://www.inaturalist.org/observations/${f.observationId}` : null),
    occurrenceEvidence: Array.isArray(f.occurrenceEvidence) ? f.occurrenceEvidence.map(boundedEvidenceRecord).filter(Boolean) : [],
    locations: Array.isArray(f.locations) ? f.locations.map(loc => ({
      profileId: loc.profileId || null, countyKey: loc.countyKey || null,
      placeId: Number(loc.placeId) || null, placeGuess: loc.placeGuess || null,
      latitude: loc.latitude ?? null, longitude: loc.longitude ?? null,
      positionalAccuracy: loc.positionalAccuracy ?? null,
      observedOn: loc.observedOn || null,
      sourceObservationId: Number(loc.sourceObservationId) || null,
      sourceUrl: loc.sourceUrl || (loc.sourceObservationId ? `https://www.inaturalist.org/observations/${loc.sourceObservationId}` : null)
    })) : []
  })).filter(f => f.taxonId && f.firstObserved) : [];
  const compactIndex = pool.map(species => ({
    id: Number(species.id) || null,
    taxonId: Number(species.taxon?.id || species.id) || null,
    commonName: species.commonName || species.taxon?.preferred_common_name || null,
    scientificName: species.scientificName || species.taxon?.name || null,
    category: species.category || species.taxon?.iconic_taxon_name || null,
    photoUrl: species.photo || species.taxon?.default_photo?.square_url || null
  })).filter(row => row.id);
  return { ...data, cacheSchemaVersion: DATA_CACHE_SCHEMA_VERSION, snapshotState: 'complete', pool, recentFinds, compactIndex };
}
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
        detailLoaded: false,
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
  return passesSpeciesSearch(species, query);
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

let activeSyncMetrics = null;
export async function apiGet(path, params = {}, signal, { timeoutMs = REQUEST_TIMEOUT_MS, maxAttempts = MAX_ATTEMPTS } = {}) {
  const url = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await waitForSlot(signal);
    if (activeSyncMetrics) activeSyncMetrics.requestsByPath[path] = (activeSyncMetrics.requestsByPath[path] || 0) + 1;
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

async function allPages(path, params, { signal, onProgress, label, maxPages = Infinity, resumeState = null, onPage = null } = {}) {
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
  let page = resumeState?.nextPage || 1, total = resumeState?.total || 0;
  let results = [...(resumeState?.results || [])], idAbove = resumeState?.idAbove ?? null;
  let totalKnown = !!resumeState?.totalKnown, requests = resumeState?.requests || 0, runRequests = 0, hitLimit = false;
  while (true) {
    // Page stays 1 in sliding mode, so a finite maxPages needs its own
    // request counter there; page numbering already enforces it otherwise.
    // (No current caller passes a finite maxPages; this keeps the parameter
    // honest in both modes if one ever does.)
    if (runRequests >= maxPages || (!sliding && page > maxPages)) { hitLimit = true; break; }
    requests++;
    runRequests++;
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
    let nextPage=page;
    if (sliding) {
      const lastId = Number(batch[batch.length - 1]?.id);
      // A full page whose last id is missing or does not advance means the
      // window cannot move. That must fail loudly: treating it as the end
      // of the results would silently accept a partial scan as complete.
      if (!Number.isFinite(lastId) || lastId <= (idAbove ?? 0)) {
        throw new Error(`Sliding-window paging on ${path} stalled: a full page ended at id ${String(batch[batch.length - 1]?.id)}, which does not advance past ${idAbove ?? 0}`);
      }
      idAbove = lastId;
    } else { page++; nextPage=page; }
    const complete = batch.length < 200 || (!sliding && results.length >= total);
    await onPage?.({ batch, nextPage, total, totalKnown, idAbove, requests, resultsCount: results.length, complete });
    if (complete) break;
    await new Promise(r => setTimeout(r, 180));
  }
  // Reaching the request limit in sliding mode while rows may still be
  // outstanding must not return a partial dataset as if it were complete.
  if (hitLimit) {
    throw new Error(`Paging on ${path} reached the ${maxPages}-request limit with results still outstanding`);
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
export async function readCache(key = CACHE_KEY) {
  let indexedValue = null;
  try {
    const db = await openCacheDB();
    indexedValue = await new Promise((resolve, reject) => {
      const req = db.transaction('cache','readonly').objectStore('cache').get(key);
      req.onsuccess = () => resolve(req.result || null); req.onerror = () => reject(req.error);
    });
  } catch {}
  let localValue = null;
  try { localValue = JSON.parse(localStorage.getItem(key) || 'null'); } catch {}
  // A completed fallback write may be newer than IndexedDB if that store
  // became unavailable. Select the newest whole snapshot, never merge them.
  let value = !indexedValue || (localValue?.savedAt || 0) > (indexedValue?.savedAt || 0) ? localValue : indexedValue;
  if (!value?.data) return null;
  if (value.data.cacheSchemaVersion !== DATA_CACHE_SCHEMA_VERSION) {
    value = { ...value, data: boundedCachedData(value.data) };
    await storeCacheValue(value, key); // preserve the original savedAt time during migration
  }
  return value;
}
async function storeCacheValue(value, key = CACHE_KEY) {
  try {
    const db = await openCacheDB();
    await new Promise((resolve,reject) => {
      const tx = db.transaction('cache','readwrite'); tx.objectStore('cache').put(value,key);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (e) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { console.warn('Browser cache quota exceeded', e); return false; }
  }
}
export async function writeCache(data, key = CACHE_KEY) {
  if (!isCompleteSnapshot(data)) return false;
  return storeCacheValue({ savedAt: Date.now(), data: boundedCachedData(data) }, key);
}

function isCompleteSnapshot(data) {
  if (!data || !Array.isArray(data.counties) || !data.counties.length || !Array.isArray(data.pool) || !Array.isArray(data.recentFinds)) return false;
  const ids = new Set();
  for (const species of data.pool) {
    const id = Number(species?.id);
    if (!Number.isInteger(id) || id <= 0 || ids.has(id)) return false;
    ids.add(id);
  }
  return data.diagnostics?.poolSize === data.pool.length;
}

async function readCheckpoint(key = CHECKPOINT_KEY) {
  try {
    const db = await openCacheDB();
    const value = await new Promise((resolve, reject) => {
      const req = db.transaction('cache','readonly').objectStore('cache').get(key);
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
async function writeCheckpoint(data, key = CHECKPOINT_KEY) {
  try {
    const db = await openCacheDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('cache','readwrite'); tx.objectStore('cache').put({ savedAt: Date.now(), data }, key);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch { return false; }
}
async function clearCheckpoint(key = CHECKPOINT_KEY) {
  try {
    const db = await openCacheDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('cache','readwrite'); tx.objectStore('cache').delete(key);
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

// Future login integration calls this once when authentication succeeds.
// The first timestamp never advances when the user returns later.
export async function recordFirstLoginAt(userId, loggedInAt = new Date()) {
  const key = RECENT_FINDS_STATE_KEY(userId);
  const existing = await readRecord(key);
  if (existing?.firstLoginAt) return existing.firstLoginAt;
  const timestamp = Number.isFinite(Date.parse(loggedInAt)) ? new Date(loggedInAt) : new Date();
  const state = existing?.version === 2 ? existing : {
    version: 2, userId: Number(userId), firstLoginAt: timestamp.toISOString(),
    backfillStart: new Date(timestamp.getTime() - RECENT_FINDS_BACKFILL_DAYS * 86400000).toISOString().slice(0,10),
    lastScannedAt: null, lastObservationId: 0, finds: {}
  };
  if (!state.firstLoginAt) state.firstLoginAt = timestamp.toISOString();
  if (!state.backfillStart) state.backfillStart = new Date(Date.parse(state.firstLoginAt) - RECENT_FINDS_BACKFILL_DAYS * 86400000).toISOString().slice(0,10);
  await writeRecord(key, state);
  return state.firstLoginAt;
}

function evidenceScopeHash(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16);
}

const TAXON_DETAIL_CACHE_KEY = taxonId => `tcus-taxon-detail-v1:${Number(taxonId)}`;
const HIGHER_TAXON_SEARCH_TTL = 60 * 60 * 1000;
const higherTaxonSearchCache = new Map();
export async function lookupHigherTaxa(query, { signal } = {}) {
  const term = String(query || '').trim();
  if (term.length < 3) return [];
  const key = term.normalize('NFKD').toLocaleLowerCase();
  const cached = higherTaxonSearchCache.get(key);
  if (cached && Date.now() - cached.retrievedAt < HIGHER_TAXON_SEARCH_TTL) return cached.taxa;
  const response = await apiGet('taxa/autocomplete', { q: term }, signal);
  const taxa = (Array.isArray(response) ? response : response?.results || [])
    .filter(taxon => Number(taxon?.id) > 0)
    .map(taxon => ({
      id: Number(taxon.id), rank: taxon.rank || null,
      name: taxon.name || null,
      preferred_common_name: taxon.preferred_common_name || taxon.common_name || null,
      ancestor_ids: Array.isArray(taxon.ancestor_ids) ? taxon.ancestor_ids.map(Number).filter(Number.isFinite) : []
    }));
  higherTaxonSearchCache.set(key, { retrievedAt: Date.now(), taxa });
  return taxa;
}
function applyTaxonDetails(species, taxon) {
  if (!taxon) return species;
  const bounded = boundedTaxon(taxon);
  return {
    ...species, taxon: bounded,
    commonName: bounded.preferred_common_name || bounded.name || species.commonName,
    scientificName: bounded.name || species.scientificName,
    category: categoryForTaxon(bounded),
    establishment: bounded.establishment_means || null,
    introduced: ['introduced','invasive'].includes(String(bounded.establishment_means || '').toLowerCase()),
    conservationStatuses: bounded.conservation_statuses || [],
    ancestorsSearch: (bounded.ancestors || []).flatMap(ancestor => [ancestor.name,ancestor.preferred_common_name]).filter(Boolean),
    photo: bounded.default_photo?.medium_url || bounded.default_photo?.square_url || null,
    taxonUrl: `https://www.inaturalist.org/taxa/${bounded.id}`,
    detailLoaded: true
  };
}

// Full inaturalist taxon detail is global to the taxon, while counts and
// locality stay in the caller's geographic snapshot. Fetch only requested
// IDs, persist bounded detail records independently, and return a new pool.
export async function loadSpeciesDetails(data, taxonIds, { signal, onProgress } = {}) {
  if (!data?.pool || !Array.isArray(taxonIds)) throw new Error('Species details need a loaded pool and a list of taxon IDs.');
  const ids = [...new Set(taxonIds.map(Number).filter(id => Number.isInteger(id) && id > 0))];
  const existing = new Map(data.pool.map(species => [Number(species.id), species]));
  const details = new Map();
  const cached = await mapLimit(ids, 12, async id => [id, await readRecord(TAXON_DETAIL_CACHE_KEY(id))]);
  for (const [id, entry] of cached) {
    const age = entry?.retrievedAt ? Date.now() - Date.parse(entry.retrievedAt) : Infinity;
    if (entry?.taxon?.id && age >= 0 && age < OCCURRENCE_EVIDENCE_MAX_AGE) details.set(id, entry.taxon);
  }
  let completed = details.size;
  let missing = ids.filter(id => !details.has(id));
  const chunks = [];
  for (let i = 0; i < missing.length; i += 100) chunks.push(missing.slice(i, i + 100));
  const results = await mapLimit(chunks, 2, async (batch, index) => {
    const response = await apiGet('taxa', { taxon_id: batch.join(','), per_page: 200, include_ancestors: true }, signal);
    const taxa = (response.results || []).map(boundedTaxon).filter(taxon => taxon?.id);
    await Promise.all(taxa.map(taxon => writeRecord(TAXON_DETAIL_CACHE_KEY(taxon.id), { retrievedAt: new Date().toISOString(), taxon })));
    completed += taxa.length;
    onProgress?.({ label: 'Species details', loaded: Math.min(ids.length, completed), total: ids.length, batch: index + 1, batches: chunks.length });
    return taxa;
  });
  for (const taxon of results.flat()) details.set(Number(taxon.id), taxon);
  missing = ids.filter(id => !details.has(id));
  const pool = data.pool.map(species => details.has(Number(species.id))
    ? applyTaxonDetails(species, details.get(Number(species.id)))
    : species);
  return { ...data, pool, detailLoad: { requested: ids.length, loaded: ids.length - missing.length, missingIds: missing } };
}

async function loadINatOccurrenceEvidence({ taxon, profileId = 'default', placeIds = [], signal, maxPages = 1, onProgress } = {}) {
  const taxonId = Number(taxon?.id ?? taxon?.taxon?.id);
  const places = [...new Set(placeIds.map(Number).filter(Number.isInteger))].sort((a,b)=>a-b);
  if (!taxonId || !places.length) return { source: 'inat', status: 'unavailable', records: [], total: 0, error: 'An iNaturalist taxon ID and county place IDs are required.' };
  const pageLimit = Math.max(1, Math.min(3, Math.floor(Number(maxPages) || 1)));
  const cacheKey = `tcus-inat-occurrence-v2:${profileId}:${taxonId}:${places.join(',')}:pages-${pageLimit}`;
  const cached = await readRecord(cacheKey);
  const cacheAge = cached?.retrievedAt ? Date.now() - Date.parse(cached.retrievedAt) : Infinity;
  const cacheTtl = cached?.status === 'complete' ? OCCURRENCE_EVIDENCE_MAX_AGE : cached?.status === 'partial' ? 6 * 60 * 60 * 1000 : 15 * 60 * 1000;
  if (cached && cacheAge >= 0 && cacheAge < cacheTtl) return cached;
  const records = [];
  let total = 0;
  try {
    for (let page = 1; page <= pageLimit; page++) {
      const response = await apiGet('observations', {
        taxon_id: taxonId, place_id: places.join(','), per_page: 200, page,
        order_by: 'observed_on', order: 'desc'
      }, signal);
      total = Number(response.total_results) || 0;
      records.push(...(response.results || []).map(row => normalizeINatOccurrence(row)).filter(Boolean));
      onProgress?.({ loaded: records.length, total, page, pageLimit });
      if ((response.results || []).length < 200 || records.length >= total) break;
    }
    const result = {
      source: 'inat', status: records.length >= total ? 'complete' : 'partial', records, total,
      pages: Math.ceil(records.length / 200), retrievedAt: new Date().toISOString(), profileId
    };
    await writeRecord(cacheKey, result);
    return result;
  } catch (error) {
    if (signal?.aborted) throw error;
    const result = {
      source: 'inat', status: records.length ? 'partial' : 'unavailable', records, total,
      error: String(error?.message || error), retrievedAt: new Date().toISOString(), profileId
    };
    await writeRecord(cacheKey, result);
    return result;
  }
}

// Load normalized GBIF records for a taxon only when a downstream feature
// needs them. This avoids a thousands-of-requests bulk crawl at startup.
// Geographic scope is part of the cache key; matching is exact-only so an
// uncertain name match cannot silently broaden a species query.
export async function loadGbifOccurrenceEvidence({ taxon, geometry, profileId = 'default', signal, onProgress, maxPages = 1 } = {}) {
  const scientificName = taxon?.scientificName || taxon?.name || taxon?.taxon?.name;
  const sourceTaxonId = taxon?.id ?? taxon?.taxon?.id ?? null;
  const pageLimit = Math.max(1, Math.min(2, Math.floor(Number(maxPages) || 1)));
  const cacheKey = `tcus-gbif-occurrence-v2:${profileId}:${sourceTaxonId || evidenceScopeHash(String(scientificName || ''))}:${evidenceScopeHash(String(geometry || ''))}:pages-${pageLimit}`;
  const cached = await readRecord(cacheKey);
  const age = cached?.retrievedAt ? Date.now() - Date.parse(cached.retrievedAt) : Infinity;
  const keepFor = cached?.status === 'complete' ? OCCURRENCE_EVIDENCE_MAX_AGE : cached?.status === 'partial' ? 6 * 60 * 60 * 1000 : 15 * 60 * 1000;
  if (cached && age >= 0 && age < keepFor) return cached;
  if (!geometry || !scientificName) return { source: 'gbif', status: 'unavailable', records: [], retrievedAt: new Date().toISOString(), error: 'Taxon name or county geometry is unavailable.' };

  const matchResult = await matchGbifTaxon(scientificName, { signal });
  let result;
  if (matchResult.status !== 'available' || matchResult.match?.matchType !== 'EXACT' || matchResult.match?.rank !== 'SPECIES') {
    result = {
      source: 'gbif', status: matchResult.status === 'unavailable' ? 'unavailable' : 'unresolved',
      taxonMatch: matchResult.match || null, records: [], total: 0,
      error: matchResult.reason || (matchResult.match ? 'GBIF did not return an exact species-level taxon match.' : null),
      retrievedAt: new Date().toISOString(), profileId
    };
  } else {
    const fetched = await fetchGbifOccurrences({
      taxonKey: matchResult.match.sourceTaxonId, geometry, maxPages: pageLimit, signal, onProgress
    });
    const grouped = groupOccurrenceEvidence(fetched.records || []);
    result = {
      source: 'gbif', status: fetched.status, taxonMatch: matchResult.match,
      records: fetched.records || [], recordGroups: grouped, total: fetched.total || 0,
      pages: fetched.pages || 0, error: fetched.error || null,
      retrievedAt: new Date().toISOString(), profileId
    };
  }
  const bounded = {
    ...result,
    records: (result.records || []).map(boundedEvidenceRecord).filter(Boolean),
    recordGroups: (result.recordGroups || []).map(group => ({
      evidenceKey: group.evidenceKey, matchBasis: group.matchBasis,
      sourceRecordIds: group.records.map(record => `${record.source}:${record.sourceRecordId}`)
    }))
  };
  await writeRecord(cacheKey, bounded);
  return bounded;
}

// Add a source by registering a loader that returns normalized records and an
// explicit complete/partial/unavailable/unresolved status. The aggregator
// keeps each source's status separate and only groups records by exact source
// IDs or an explicit cross-source identifier.
const occurrenceSourceAdapters = new Map([
  ['inat', loadINatOccurrenceEvidence],
  ['gbif', loadGbifOccurrenceEvidence]
]);
export function registerOccurrenceSourceAdapter(sourceId, loader) {
  const key = String(sourceId || '').trim().toLowerCase();
  if (!/^[a-z][a-z0-9_-]{1,31}$/.test(key) || typeof loader !== 'function') throw new Error('Occurrence source needs a short stable ID and a loader function.');
  occurrenceSourceAdapters.set(key, loader);
  return () => { if (occurrenceSourceAdapters.get(key) === loader) occurrenceSourceAdapters.delete(key); };
}
export async function loadOccurrenceEvidence({ taxon, geometry, profileId = 'default', sourceIds = ['gbif'], signal, onProgress, sourceOptions = {} } = {}) {
  const sources = {};
  const records = [];
  for (const sourceId of [...new Set(sourceIds.map(id => String(id).toLowerCase()))]) {
    const loader = occurrenceSourceAdapters.get(sourceId);
    if (!loader) {
      sources[sourceId] = { source: sourceId, status: 'unavailable', records: [], total: 0, error: 'This source is not configured.' };
      continue;
    }
    try {
      const result = await loader({ taxon, geometry, profileId, signal, ...sourceOptions[sourceId], onProgress: progress => onProgress?.({ source: sourceId, ...progress }) });
      const bounded = {
        source: sourceId,
        status: ['complete','partial','unavailable','unresolved'].includes(result?.status) ? result.status : 'unavailable',
        records: (result?.records || []).map(boundedEvidenceRecord).filter(Boolean),
        total: Number(result?.total) || 0,
        retrievedAt: result?.retrievedAt || new Date().toISOString(),
        profileId,
        taxonMatch: result?.taxonMatch || null,
        pages: Number(result?.pages) || 0,
        error: result?.error || null
      };
      sources[sourceId] = bounded;
      records.push(...bounded.records);
    } catch (error) {
      if (signal?.aborted) throw error;
      sources[sourceId] = { source: sourceId, status: 'unavailable', records: [], total: 0, retrievedAt: new Date().toISOString(), profileId, error: String(error?.message || error) };
    }
  }
  const states = Object.values(sources).map(source => source.status);
  const status = states.length && states.every(state => state === 'complete') ? 'complete'
    : states.some(state => state === 'complete' || state === 'partial') ? 'partial'
    : states.includes('unresolved') ? 'unresolved' : 'unavailable';
  return { status, profileId, taxonId: taxon?.id ?? taxon?.taxon?.id ?? null, sources, records, recordGroups: groupOccurrenceEvidence(records), retrievedAt: new Date().toISOString() };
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
  activeSyncMetrics = { startedAt: Date.now(), requestsByPath: {}, firstUsableMs: null };
  const sharedState = { checkpointSaved: false };
  activeRefresh = refreshDataRun(args, sharedState)
    .catch(e => { if (e && typeof e === 'object' && e.checkpointSaved === undefined) e.checkpointSaved = sharedState.checkpointSaved; throw e; })
    .finally(() => { activeRefresh = null; activeRefreshSignal = null; activeSyncMetrics = null; });
  return activeRefresh;
}

async function refreshDataRun({ config, mouStatuses = {}, onProgress, onPartial, signal, geographicProfileId = null, firstLoginAt = null, cacheKey = CACHE_KEY, checkpointKey = CHECKPOINT_KEY } = {}, sharedState = { checkpointSaved: false }) {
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
  let checkpoint = await readCheckpoint(checkpointKey);
  if (!checkpoint || checkpoint.fingerprint !== fingerprint) {
    checkpoint = { fingerprint, scanStartedAt: new Date().toISOString() };
    // A separate, generation-matched source record permits incremental refresh.
    // Missing, old or incompatible source records always use a full scan.
    const [previous, packedInputs] = await Promise.all([readCache(cacheKey), readRecord(`${cacheKey}:refresh-inputs-v1`)]);
    if (previous?.data && activeSyncMetrics) activeSyncMetrics.firstUsableMs = 0;
    const inputs = unpackRefreshInputs(packedInputs);
    if (canReuseRefreshInputs(inputs, previous?.data, fingerprint)) {
      try {
        onProgress?.({ label: 'Checking changed observations', loaded: 0 });
        const updatedSince = new Date(Date.parse(inputs.scanStartedAt) - DELTA_OVERLAP_MS).toISOString();
        const changes = await allPages('observations', {
          place_id: counties.map(c => c.place_id).join(','), updated_since: updatedSince
        }, { signal, onProgress, label: 'Checking changed observations', maxPages: MAX_DELTA_PAGES });
        const since = new Date(Date.now() - 45 * 86400000).toISOString().slice(0,10);
        const seed = makeIncrementalSeed(inputs, changes, counties, currentMonthKey(), since, boundedObservation);
        if (seed) Object.assign(checkpoint, seed, { refreshMode: 'incremental' });
      } catch (error) {
        if (signal?.aborted) throw error;
        // A large or unavailable delta cannot establish a safe checkpoint.
        // Reacquire the complete data instead.
      }
    }
    checkpoint.fullReconciledAt ||= checkpoint.scanStartedAt;
    await writeCheckpoint(checkpoint, checkpointKey);
  } else sharedState.checkpointSaved = true;
  onProgress?.({ label: 'Gathering species', loaded: Object.keys(checkpoint.countyRows || {}).length, total: counties.length, unit: 'counties' });
  let checkpointWrite = Promise.resolve();
  const saveCheckpoint = () => { checkpointWrite = checkpointWrite.then(async () => { sharedState.checkpointSaved = await writeCheckpoint(checkpoint, checkpointKey); }); return checkpointWrite; };
  const checkpointedPages = async (key, path, params, label, project) => {
    checkpoint.pageProgress ||= {};
    const resumeState = checkpoint.pageProgress[key] || null;
    const rows = await allPages(path, params, {
      signal, onProgress, label, resumeState,
      onPage: async batchState => {
        const previous = checkpoint.pageProgress[key]?.results || [];
        checkpoint.pageProgress[key] = {
          results: [...previous, ...project(batchState.batch)],
          nextPage: batchState.nextPage, total: batchState.total,
          totalKnown: batchState.totalKnown, idAbove: batchState.idAbove,
          requests: batchState.requests
        };
        await saveCheckpoint();
      }
    });
    delete checkpoint.pageProgress[key];
    await saveCheckpoint();
    return project(rows);
  };

  const month = currentMonthNumber();
  const monthKey = currentMonthKey();
  if (!checkpoint.monthRows || checkpoint.monthKey !== monthKey) { checkpoint.monthRows = {}; checkpoint.monthKey = monthKey; }
  const since = new Date(Date.now() - 45 * 86400000).toISOString().slice(0,10);
  const placeIds = counties.map(c => c.place_id).join(',');
  const ensureRecentRows = async () => {
    if (checkpoint.recentRows && checkpoint.scanSince !== since) delete checkpoint.recentRows;
    if (!checkpoint.recentRows) {
      checkpoint.recentRows = await stage('45-day observation scan', () => checkpointedPages(`recent-area:${since}`,'observations', {
        place_id: placeIds, quality_grade: 'research,needs_id', d1: since, order_by: 'observed_on', order: 'desc'
      }, '45-day observation scan', boundedObservations));
      checkpoint.scanSince = since;
      await saveCheckpoint();
    }
    return checkpoint.recentRows;
  };
  const ensureMonthRows = async county => {
    if (!checkpoint.monthRows[county.key]) {
      checkpoint.monthRows[county.key] = await stage(`${county.county} month ${month}`, () => checkpointedPages(`month:${monthKey}:${county.key}`,'observations/species_counts', {
        place_id: county.place_id, quality_grade: 'research', month
      }, `${county.county} month ${month}`, boundedCountRows));
      await saveCheckpoint();
    }
    return { county, rows: checkpoint.monthRows[county.key] };
  };
  // On a first build, establish global exclusion and recency before showing
  // any county rows. Every displayed row then has all required fields for
  // its explicitly labeled subset of completed counties.
  if (onPartial) {
    if (!checkpoint.globalObserved) {
      checkpoint.globalObserved = await stage('Global observer exclusion', () => checkpointedPages('global-observed','observations/species_counts', {
        user_id: userId
      }, 'Global observer exclusion', boundedCountRows));
      await saveCheckpoint();
    }
    if (!checkpoint.userArea) {
      checkpoint.userArea = await stage('Observer in-area species', () => checkpointedPages('user-area','observations/species_counts', {
        user_id: userId, place_id: placeIds
      }, 'Observer in-area species', boundedCountRows));
      await saveCheckpoint();
    }
    await ensureRecentRows();
  }
  let partialBucket = -1, partialWork = Promise.resolve();
  const publishPartial = () => {
    if (!onPartial) return Promise.resolve();
    const ready = counties.filter(c => Array.isArray(checkpoint.countyRows?.[c.key]) && Array.isArray(checkpoint.monthRows[c.key]));
    const bucket = ready.length === 1 ? 0 : Math.floor(ready.length * 4 / counties.length);
    if (!ready.length || ready.length === counties.length || bucket <= partialBucket) return partialWork;
    partialBucket = bucket;
    const countyRows = ready.map(county => ({ county, rows: checkpoint.countyRows[county.key] }));
    const monthRows = ready.map(county => ({ county, rows: checkpoint.monthRows[county.key] }));
    partialWork = partialWork.then(async () => {
      const info = buildTaxonInfo(countyRows, monthRows, checkpoint.globalObserved, checkpoint.userArea);
      for (const [id, t] of Object.entries(checkpoint.taxonInfo || {})) info.set(Number(id), t);
      const rows = [...countyRows.flatMap(x => x.rows), ...monthRows.flatMap(x => x.rows), ...checkpoint.globalObserved, ...checkpoint.userArea];
      // Unresolved ancestry can compromise global exclusion. Wait for the
      // normal resolution pass if any such row is present.
      if (rows.some(r => INFRASPECIES_RANKS.has(r?.taxon?.rank) && resolveSpeciesParentId(r.taxon, info) == null)) return;
      const pool = buildPool({ countyRows, monthRows, globalObservedIds: resolveObservedSpeciesIds(checkpoint.globalObserved, info), recentRows: checkpoint.recentRows, mouStatuses, taxonInfo: info });
      const ids = [...pool].sort((a,b)=>b.areaCount-a.areaCount).slice(0,20).map(s=>s.id);
      const details = await loadSpeciesDetails({ pool }, ids, { signal });
      if (details.detailLoad.missingIds.length || !details.pool.length) return;
      if (activeSyncMetrics && activeSyncMetrics.firstUsableMs == null) activeSyncMetrics.firstUsableMs = Date.now() - activeSyncMetrics.startedAt;
      onPartial({ pool: details.pool, counties, recentFinds: [], month, monthName: currentMonthName(), profileId: geographicProfileId,
        partial: { completedCounties: ready.length, totalCounties: counties.length } });
    }).catch(error => { if (signal?.aborted) throw error; console.warn('Partial preview unavailable', error); });
    return partialWork;
  };

  if (!checkpoint.countyRows) checkpoint.countyRows = {};
  const countyRows = await mapLimit(counties, 3, async county => {
    let rows = checkpoint.countyRows[county.key];
    if (!rows) {
      rows = await stage(`${county.county} Research Grade`, () => checkpointedPages(`county:${county.key}`,'observations/species_counts', {
      place_id: county.place_id, quality_grade: 'research'
      }, `${county.county} Research Grade`, boundedCountRows));
      checkpoint.countyRows[county.key] = rows;
      await saveCheckpoint();
    }
    if (onPartial) { await ensureMonthRows(county); await publishPartial(); }
    onProgress?.({ label: 'County data ready', loaded: Object.keys(checkpoint.countyRows).length, total: counties.length, unit: 'counties' });
    return { county, rows };
  });
  if (!checkpoint.globalObserved) {
    checkpoint.globalObserved = await stage('Global observer exclusion', () => checkpointedPages('global-observed','observations/species_counts', {
      user_id: userId
    }, 'Global observer exclusion', boundedCountRows));
    await saveCheckpoint();
  }
  const globalObserved = checkpoint.globalObserved;
  if (!checkpoint.userArea) {
    checkpoint.userArea = await stage('Observer in-area species', () => checkpointedPages('user-area','observations/species_counts', {
      user_id: userId, place_id: counties.map(c => c.place_id).join(',')
    }, 'Observer in-area species', boundedCountRows));
    await saveCheckpoint();
  }
  const userArea = checkpoint.userArea;

  const monthRows = await mapLimit(counties, 3, ensureMonthRows);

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
      for (const raw of x.results || []) { const t = boundedTaxon(raw); if (t?.id) { checkpoint.taxonInfo[Number(t.id)] = t; taxonInfo.set(Number(t.id), t); } }
    }
    if (missingList.length) await saveCheckpoint();
  }
  const globalObservedIds = resolveObservedSpeciesIds(globalObserved, taxonInfo);

  const recentRows = await ensureRecentRows();

  let pool = buildPool({ countyRows, globalObservedIds, monthRows, recentRows, mouStatuses, taxonInfo });

  // Load full taxon detail for the first visible list page only. Later pages
  // and taxonomy-wide searches hydrate on demand from the shared detail cache.
  const firstPageIds = [...pool].sort((a,b)=>b.areaCount-a.areaCount).slice(0,20).map(species=>species.id);
  const firstPageDetails = await stage('First page species details', () => loadSpeciesDetails({ pool }, firstPageIds, {
    signal, onProgress: progress => onProgress?.({ ...progress, label: 'First page species details' })
  }));
  if (firstPageDetails.detailLoad.missingIds.length) throw new Error(`Full details were unavailable for ${firstPageDetails.detailLoad.missingIds.length} first-page species.`);
  pool = firstPageDetails.pool;

  if (!checkpoint.recentFinds) {
    checkpoint.pageProgress ||= {};
    const findProgressKey = `recent-finds:${userId}:${geographicProfileId || 'active'}`;
    checkpoint.recentFinds = await stage('Recently Found history', () => fetchRecentFinds(userId, counties, {
      signal, onProgress, geographicProfileId, firstLoginAt,
      resumeState: checkpoint.pageProgress[findProgressKey] || null,
      onPage: async batchState => {
        const previous = checkpoint.pageProgress[findProgressKey]?.results || [];
        checkpoint.pageProgress[findProgressKey] = {
          results: [...previous, ...boundedObservations(batchState.batch)],
          nextPage: batchState.nextPage, total: batchState.total,
          totalKnown: batchState.totalKnown, idAbove: batchState.idAbove,
          requests: batchState.requests
        };
        await saveCheckpoint();
      }
    }));
    delete checkpoint.pageProgress[findProgressKey];
    await saveCheckpoint();
  }
  const recentFinds = checkpoint.recentFinds;
  const data = {
    refreshedAt: new Date().toISOString(), profileId: geographicProfileId, month, monthName: currentMonthName(), counties,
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
  // Publish source inputs before the snapshot. If either write fails, their
  // generation mismatch prevents reuse on the next run. The complete snapshot
  // remains the only data exposed to the interface.
  const packedInputs = packRefreshInputs({
    generation: data.refreshedAt, fingerprint, scanStartedAt: checkpoint.scanStartedAt,
    fullReconciledAt: checkpoint.fullReconciledAt,
    countyRows: checkpoint.countyRows, monthRows: checkpoint.monthRows,
    monthKey: checkpoint.monthKey, recentRows: checkpoint.recentRows,
    taxonInfo: checkpoint.taxonInfo || {}
  });
  if (activeSyncMetrics) {
    const bytes = value => new TextEncoder().encode(JSON.stringify(value)).byteLength;
    data.diagnostics.syncPerformance = {
      mode: checkpoint.refreshMode || 'full',
      elapsedBeforeSaveMs: Date.now() - activeSyncMetrics.startedAt,
      firstUsableMs: activeSyncMetrics.firstUsableMs ?? (Date.now() - activeSyncMetrics.startedAt),
      requestsByPath: { ...activeSyncMetrics.requestsByPath },
      estimatedCacheBytes: bytes(data) + bytes(packedInputs)
    };
  }
  await writeRecord(cacheKey + ':refresh-inputs-v1', packedInputs);
  const saved = await writeCache(data, cacheKey);
  if (saved) await clearCheckpoint(checkpointKey);
  // "Data retrieved" and "data persisted" are different outcomes: when the
  // save failed, the checkpoint is retained above, and this flag is how the
  // interface learns not to announce a clean Sync complete.
  data.persisted = saved;
  data.checkpointSaved = sharedState.checkpointSaved;
  return data;
}

async function fetchRecentFinds(userId, counties, { signal, onProgress, geographicProfileId, firstLoginAt, resumeState = null, onPage = null } = {}) {
  const stateKey = RECENT_FINDS_STATE_KEY(userId);
  let state = await readRecord(stateKey);
  if (!state || state.version !== 2) {
    // Login is not yet part of the product. Until it is, first configured
    // use is the baseline event; the future login flow can provide its
    // timestamp through firstLoginAt without changing the stored format.
    const baseline = Number.isFinite(Date.parse(firstLoginAt)) ? new Date(firstLoginAt) : new Date();
    state = {
      version: 2, userId: Number(userId), firstLoginAt: baseline.toISOString(),
      backfillStart: new Date(baseline.getTime() - RECENT_FINDS_BACKFILL_DAYS * 86400000).toISOString().slice(0,10),
      lastScannedAt: null, lastObservationId: 0, profiles: {}, finds: {}
    };
    await writeRecord(stateKey, state);
  }
  const scanProfileKey = geographicProfileId || 'default';
  if (!state.profiles) {
    state.profiles = {};
    // A legacy single cursor cannot identify its geography. Assign it once to
    // the first profile that migrates it; all later profiles start at baseline.
    if (state.lastScannedAt) state.profiles[scanProfileKey] = { lastScannedAt: state.lastScannedAt, lastObservationId: state.lastObservationId || 0 };
  }
  const profileScan = state.profiles[scanProfileKey] ||= { lastScannedAt: null, lastObservationId: 0 };
  const countyPlaceIds = counties.map(c => Number(c.place_id)).filter(Number.isFinite);
  const areaFingerprint = countyPlaceIds.slice().sort((a,b)=>a-b).join(',');
  if (profileScan.areaFingerprint && profileScan.areaFingerprint !== areaFingerprint) profileScan.lastScannedAt = null;
  profileScan.areaFingerprint = areaFingerprint;
  if (!countyPlaceIds.length) return Object.values(state.finds || {});
  const scanStart = profileScan.lastScannedAt
    ? new Date(Math.max(Date.parse(state.backfillStart), Date.parse(profileScan.lastScannedAt) - 86400000)).toISOString().slice(0,10)
    : state.backfillStart;
  const observations = await allPages('observations', {
    user_id: userId, place_id: countyPlaceIds.join(','), d1: scanStart,
    order_by: 'observed_on', order: 'desc'
  }, { signal, onProgress, label: 'Recently Found · this area', resumeState, onPage });
  const localById = new Map(observations.map(o => [Number(o.id), o]));

  // Resolve infraspecies to parent species using source IDs and ancestry,
  // never name similarity. Source responses remain transient here.
  const taxonInfo = buildTaxonInfo(observations.map(o => ({ taxon: o.taxon })));
  const missing = new Set();
  for (const obs of observations) {
    const t = obs.taxon;
    if (!t || !INFRASPECIES_RANKS.has(t.rank) || resolveSpeciesParentId(t, taxonInfo) != null) continue;
    for (const ancestorId of t.ancestor_ids || []) {
      const id = Number(ancestorId);
      if (id !== Number(t.id) && !taxonInfo.has(id)) missing.add(id);
    }
  }
  const missingList = [...missing];
  for (let i = 0; i < missingList.length; i += 100) {
    const response = await apiGet('taxa', { taxon_id: missingList.slice(i, i + 100).join(','), per_page: 200 }, signal);
    for (const raw of response.results || []) {
      const taxon = boundedTaxon(raw);
      if (taxon?.id) taxonInfo.set(Number(taxon.id), taxon);
    }
  }
  const groups = new Map();
  for (const observation of observations) {
    const parentId = resolveSpeciesParentId(observation.taxon, taxonInfo);
    if (parentId == null) continue;
    if (!groups.has(parentId)) groups.set(parentId, { parentId, taxon: taxonInfoLookup(taxonInfo, parentId) || observation.taxon, observations: [] });
    groups.get(parentId).observations.push(observation);
  }
  const newGroups = [...groups.values()].filter(g => !state.finds[`inat:${g.parentId}`]);
  // New location scans may add locality for an already-known global find.
  // Retain one source observation reference per profile/county combination.
  for (const group of groups.values()) {
    const existing = state.finds[`inat:${group.parentId}`];
    if (!existing) continue;
    existing.locations ||= [];
    for (const observation of group.observations) {
      const bounded = boundedObservation(observation);
      const county = counties.find(c => bounded?.place_ids.includes(Number(c.place_id))) || null;
      const locationKey = `${scanProfileKey}|${county?.key || ''}`;
      if (existing.locations.some(loc => `${loc.profileId || 'default'}|${loc.countyKey || ''}` === locationKey)) continue;
      existing.locations.push({
        profileId: geographicProfileId || null, countyKey: county?.key || null,
        placeId: county ? Number(county.place_id) : null, placeGuess: bounded?.place_guess || null,
        latitude: bounded?.latitude ?? null, longitude: bounded?.longitude ?? null,
        positionalAccuracy: bounded?.positional_accuracy ?? null, observedOn: bounded?.observed_on || null,
        sourceObservationId: Number(bounded?.id) || null, sourceUrl: bounded?.uri || null
      });
    }
  }
  const finds = await mapLimit(newGroups, 3, async ({ parentId, taxon }) => {
    const response = await apiGet('observations', {
      user_id: userId, taxon_id: parentId, order_by: 'observed_on', order: 'asc', per_page: 1
    }, signal);
    const earliest = response.results?.[0];
    if (!earliest?.observed_on || earliest.observed_on < state.backfillStart) return null;
    // A globally new species belongs to This Location only when that
    // earliest observation itself came from this profile's county set.
    const localFirst = localById.get(Number(earliest.id));
    if (!localFirst) return null;
    const boundedFirst = boundedObservation(localFirst);
    const county = counties.find(c => boundedFirst.place_ids.includes(Number(c.place_id))) || null;
    const taxonId = Number(parentId);
    const identifiedAs = INFRASPECIES_RANKS.has(earliest.taxon?.rank) && resolveSpeciesParentId(earliest.taxon, taxonInfo) === taxonId
      ? { id: Number(earliest.taxon.id), name: earliest.taxon.name || null, preferred_common_name: earliest.taxon.preferred_common_name || null, rank: earliest.taxon.rank }
      : null;
    return {
      key: `inat:${taxonId}`, taxonId, taxon: boundedTaxon(taxon), identifiedAs,
      taxonDetailLoaded: false,
      firstObserved: earliest.observed_on,
      county: county?.key || boundedFirst.place?.name || boundedFirst.place_guess || 'County unavailable',
      observationId: Number(earliest.id), source: 'iNaturalist',
      sourceRecordId: Number(earliest.id), sourceTaxonId: taxonId,
      observationUrl: `https://www.inaturalist.org/observations/${earliest.id}`,
      occurrenceEvidence: [normalizeINatOccurrence(localFirst)].filter(Boolean),
      locations: [{
        profileId: geographicProfileId || null, countyKey: county?.key || null,
        placeId: county ? Number(county.place_id) : null,
        placeGuess: boundedFirst.place_guess || null,
        latitude: boundedFirst.latitude, longitude: boundedFirst.longitude,
        positionalAccuracy: boundedFirst.positional_accuracy,
        observedOn: boundedFirst.observed_on, sourceObservationId: Number(boundedFirst.id) || null,
        sourceUrl: boundedFirst.uri || `https://www.inaturalist.org/observations/${boundedFirst.id}`
      }]
    };
  });
  for (const find of finds.filter(Boolean)) state.finds[find.key] = find;
  profileScan.lastScannedAt = new Date().toISOString();
  profileScan.lastObservationId = Math.max(profileScan.lastObservationId || 0, ...observations.map(o => Number(o.id) || 0));
  // Retain the old summary fields for migration compatibility; future scans
  // advance only the cursor stored under their own geographic profile ID.
  state.lastScannedAt = profileScan.lastScannedAt;
  state.lastObservationId = Math.max(state.lastObservationId || 0, profileScan.lastObservationId);
  const persisted = await writeRecord(stateKey, state);
  if (!persisted) onProgress?.({ label: 'Recently Found history could not be saved', loaded: Object.keys(state.finds).length, total: Object.keys(state.finds).length });
  return Object.values(state.finds).sort((a,b) => b.firstObserved.localeCompare(a.firstObserved));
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


