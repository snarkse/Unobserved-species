/* Twin Cities Unobserved Species Search — Find a Species (Stage 2A)
 *
 * An independent feature module (registered as 'find-a-species' in
 * src/features.js). It consumes the already-synced eligible species pool
 * and the active geographic profile's weather context through the feature
 * context interface; it issues NO per-candidate occurrence requests and
 * creates no second sync pathway. The only network call it makes is the
 * keyless Open-Meteo weather request, through an injectable fetch.
 *
 * Ranking is Method A, preserved exactly: an ordinal (lexicographic)
 * ranking on three observation-history factors, in this order -
 *   1. current-month county breadth
 *   2. recent activity (trailing 30 days)
 *   3. historical current-month strength
 * There is no composite score. Weather and ecology are make-or-break
 * checks applied AFTER ranking: they can weaken or invalidate a
 * candidate and drive the advance path, but they never reorder the
 * ranking. The exploratory alternative is separate from the ranking and
 * never presented as more likely than the primary recommendation.
 *
 * Eligibility is inherited, not re-decided: only species already in the
 * synced pool (globally unobserved by the user, at least 3 Research
 * Grade observations in the area) can be recommended.
 */

export const FIND_FEATURE_ID = 'find-a-species';
export const FIND_CACHE_KEY_PREFIX = 'tcus-find-v1';
export const RANKING_CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000;
export const RECENT_ACTIVITY_FACTOR_LABEL = 'Recent activity - the number of times the species has been observed in the area within the past 30 days, so current presence outweighs historical pattern alone';
export const FACTOR_LABELS = [
  'Current-month county breadth - the number of counties with Research Grade observations during the current calendar month, pooled across all years',
  RECENT_ACTIVITY_FACTOR_LABEL,
  'Historical current-month strength - total Research Grade observations in the search area during the current calendar month, across all years'
];

// --- Chicago calendar helpers (all month/day logic is America/Chicago) ---
const chicagoParts = (date) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', year: 'numeric', month: 'numeric', day: 'numeric'
  }).formatToParts(date);
  const get = t => Number(parts.find(p => p.type === t)?.value);
  return { year: get('year'), month: get('month'), day: get('day') };
};
export function chicagoDateKey(date = new Date()) {
  const { year, month, day } = chicagoParts(date);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
export function chicagoMonthNumber(date = new Date()) {
  return chicagoParts(date).month;
}

// --- Taxonomy -------------------------------------------------------------
function ancestorsOf(species) {
  return species?.taxon?.ancestors || species?.ancestors || [];
}
function ancestorName(species, rank) {
  return ancestorsOf(species).find(a => a.rank === rank)?.name || null;
}
const ICONIC_CLASS = {
  aves: 'Aves', insecta: 'Insecta', arachnida: 'Arachnida', mammalia: 'Mammalia',
  reptilia: 'Reptilia', amphibia: 'Amphibia', actinopterygii: 'Actinopterygii'
};
// The taxonomic Class used by the diversity cap. Resolved from the
// taxon's ancestry when present; otherwise from the iconic taxon; as a
// last resort the display category is the diversity key, so the cap
// still groups like with like rather than silently not applying.
export function classForTaxon(species) {
  const fromAncestry = ancestorName(species, 'class');
  if (fromAncestry) return fromAncestry;
  const iconic = String(species?.taxon?.iconic_taxon_name || '').toLowerCase();
  if (ICONIC_CLASS[iconic]) return ICONIC_CLASS[iconic];
  return species?.category || 'Unknown';
}
export function taxonomyPills(species) {
  return {
    class: classForTaxon(species),
    order: ancestorName(species, 'order'),
    family: ancestorName(species, 'family')
  };
}

// --- Activity period (Day / Night modes) -----------------------------------
// A species' search modes, from its taxonomy. This is a biological
// suitability filter applied before Method A ranking within each mode;
// it is documented, deterministic, and conservative: groups that can
// genuinely be searched in both periods carry both.
const BUTTERFLY_FAMILIES = new Set(['Papilionidae', 'Pieridae', 'Nymphalidae', 'Lycaenidae', 'Hesperiidae', 'Riodinidae']);
export function activityModes(species) {
  const order = ancestorName(species, 'order');
  const family = ancestorName(species, 'family');
  const cls = classForTaxon(species);
  const category = species?.category || '';
  if (order === 'Strigiformes' || order === 'Caprimulgiformes') return ['night'];
  if (order === 'Chiroptera') return ['night'];
  if (cls === 'Insecta' || category.includes('insect') || category === 'Leaf miners' || category === 'Gall formers') {
    if (order === 'Lepidoptera') return BUTTERFLY_FAMILIES.has(family) ? ['day'] : ['night'];
    if (family === 'Lampyridae') return ['night'];
    if (order === 'Orthoptera') return ['day', 'night'];
    return ['day'];
  }
  if (cls === 'Amphibia' || category === 'Amphibians') return ['day', 'night'];
  if (cls === 'Arachnida' || category === 'Arachnids') return ['day', 'night'];
  if (cls === 'Mammalia' || category === 'Mammals') return ['day', 'night'];
  if (cls === 'Reptilia' || category === 'Reptiles') return order === 'Squamata' ? ['day', 'night'] : ['day'];
  if (cls === 'Aves' || category === 'Birds') return ['day'];
  if (category === 'Lichens') return ['day'];
  if (category === 'Vascular plants' || category === 'Nonvascular plants') {
    return (family === 'Onagraceae' || family === 'Cactaceae') ? ['day', 'night'] : ['day'];
  }
  return ['day', 'night'];
}

// The ecological group the weather rules reason about.
export function groupForSpecies(species) {
  const order = ancestorName(species, 'order');
  const family = ancestorName(species, 'family');
  const cls = classForTaxon(species);
  const category = species?.category || '';
  if (order === 'Strigiformes') return 'owl';
  if (order === 'Chiroptera') return 'bat';
  if (cls === 'Aves' || category === 'Birds') return 'bird';
  if (order === 'Lepidoptera') return BUTTERFLY_FAMILIES.has(family) ? 'butterfly' : 'moth';
  if (cls === 'Insecta' || category.includes('insect') || category === 'Leaf miners' || category === 'Gall formers') return 'insect';
  if (category === 'Other fungi') return 'fungus';
  if (category === 'Lichens') return 'lichen';
  if (category === 'Vascular plants' || category === 'Nonvascular plants') return 'plant';
  if (cls === 'Amphibia' || category === 'Amphibians') return 'amphibian';
  if (cls === 'Reptilia' || category === 'Reptiles') return 'reptile';
  if (cls === 'Mammalia' || category === 'Mammals') return 'mammal';
  if (cls === 'Arachnida' || category === 'Arachnids') return 'spider';
  if (cls === 'Actinopterygii' || category === 'Fish') return 'fish';
  return 'general';
}

// --- Method A ranking -------------------------------------------------------
// The three supporting factors for one pool species, computed from the
// synced pool data only:
//   breadth  - counties with a current-month Research Grade count > 0
//              (monthCounts is exactly the pooled-all-years current-month
//              per-county Research Grade count from the sync)
//   recent   - Research Grade observations in the trailing 30 days
//              (last30DayCount from the sync's 45-day scan)
//   strength - total current-month Research Grade observations in area
export function methodAFactors(species) {
  const monthCounts = species?.monthCounts || {};
  const counties = Object.keys(monthCounts).filter(k => (monthCounts[k] || 0) > 0);
  return {
    breadth: counties.length,
    breadthCounties: counties,
    recent: species?.last30DayCount || 0,
    strength: Object.values(monthCounts).reduce((a, b) => a + (Number(b) || 0), 0)
  };
}

// Ordinal Method A ranking. When the active geographic profile has a
// single county, factor 1 collapses (every candidate's breadth is that
// one county) and the sort proceeds on factors 2 and 3 alone. Final
// tie-breaks (area total, then name) only order species the three
// factors leave exactly equal; they are determinism, not a fourth
// factor, and are documented as such.
export function rankCandidates(pool, { singleCounty = false } = {}) {
  const ranked = (pool || []).map(species => ({ species, factors: methodAFactors(species) }));
  ranked.sort((a, b) => {
    if (!singleCounty && b.factors.breadth !== a.factors.breadth) return b.factors.breadth - a.factors.breadth;
    if (b.factors.recent !== a.factors.recent) return b.factors.recent - a.factors.recent;
    if (b.factors.strength !== a.factors.strength) return b.factors.strength - a.factors.strength;
    if ((b.species.areaCount || 0) !== (a.species.areaCount || 0)) return (b.species.areaCount || 0) - (a.species.areaCount || 0);
    return String(a.species.commonName || '').localeCompare(String(b.species.commonName || ''));
  });
  return ranked;
}

// Class-diversity selection: walk the ranked list in order, taking a
// species only while its Class has fewer than `perClass` representatives,
// until `limit` species are taken or the list is exhausted. No rotation,
// no reordering: a skipped species is skipped only because its Class is
// full, and the walk continues into the sufficiently large ranked pool.
export function applyDiversity(ranked, { limit = 5, perClass = 2 } = {}) {
  const taken = [];
  const perClassCount = new Map();
  for (const entry of ranked) {
    if (taken.length >= limit) break;
    const cls = classForTaxon(entry.species);
    const n = perClassCount.get(cls) || 0;
    if (n >= perClass) continue;
    perClassCount.set(cls, n + 1);
    taken.push(entry);
  }
  return taken;
}

// The most promising county for a candidate, on the candidate's own
// county evidence in Method A order - current-month county count first,
// then recent county activity, then the all-time county total as the
// last resort. Counties are NOT ranked by raw totals alone: a county
// leading only on all-time totals loses to one leading this month.
export function mostPromisingCounty(species) {
  const monthCounts = species?.monthCounts || {};
  const recentCounty = species?.last30DayCountyCounts || {};
  const countyCounts = species?.countyCounts || {};
  const keys = new Set([...Object.keys(countyCounts), ...Object.keys(monthCounts), ...Object.keys(recentCounty)]);
  let best = null;
  for (const key of keys) {
    const evidence = {
      county: key,
      monthCount: monthCounts[key] || 0,
      recentCount: recentCounty[key] || 0,
      totalCount: countyCounts[key] || 0
    };
    if (!best
      || evidence.monthCount > best.monthCount
      || (evidence.monthCount === best.monthCount && evidence.recentCount > best.recentCount)
      || (evidence.monthCount === best.monthCount && evidence.recentCount === best.recentCount && evidence.totalCount > best.totalCount)) {
      best = evidence;
    }
  }
  return best;
}

// A concise field directive: the habitat/ecotype to search, from the
// most promising county's ecosystem tags (expanded through the profile
// config's tag dictionary when available) plus group-level habitat
// guidance. Site-level claims are never made here - see siteEvidence.
const GROUP_HABITAT = {
  owl: 'woodland edges and mature trees; listen at dusk rather than searching visually',
  bat: 'water edges, woodland edges, and roost structures at dusk',
  bird: 'the habitat mosaic of the county - edges, wetlands, and woodland openings',
  butterfly: 'sunny flower-rich openings, prairie remnants, and nectar plantings',
  moth: 'woodland edges and host-plant vegetation after dark; a light sheet on a calm night',
  insect: 'flower-rich and host-plant vegetation, swept or beaten over a sheet',
  fungus: 'moist woodland floor, decaying logs, and leaf litter, especially after rain',
  lichen: 'bark and rock surfaces in unshaded, unpolluted spots; test only with permission',
  plant: 'the county\'s remnant natural areas and roadless habitat edges in season',
  amphibian: 'wetland margins, ponds, and flooded low ground; listen for calls',
  reptile: 'sunny basking structure - rock outcrops, logs, and south-facing edges',
  mammal: 'trail edges, water, and sign - tracks, scat, and feeding sign - at dawn or dusk',
  spider: 'vegetation structure, webs on shrubs and grasses, and bark or litter by headlamp',
  fish: 'shoreline structure, inlets, and submerged vegetation from public access points',
  general: 'the county\'s natural areas and habitat edges'
};
export function habitatDirective(species, { ecosystemTags = {}, countyEntry = null } = {}) {
  const group = groupForSpecies(species);
  const tags = (countyEntry?.ecosystem_tags || []).map(code => ecosystemTags[code] || code).filter(Boolean);
  const where = tags.length ? `${tags.join('; ')} habitat` : 'its characteristic habitat';
  return `Search ${where}: ${GROUP_HABITAT[group] || GROUP_HABITAT.general}.`;
}

// What the synced data can honestly say about places. The sync carries
// county-level evidence only, so a specific public site can be named
// only when a caller supplies site-level evidence (Stage 2A supplies
// none and never invents a site record).
export function siteEvidence(species, county) {
  const documentedInCounty = !!county && ((species?.countyCounts?.[county] || 0) > 0);
  return {
    documentedAtSite: false,
    documentedInCounty,
    suitableHabitatOnly: !documentedInCounty,
    site: null,
    note: documentedInCounty
      ? `Documented in ${county} by Research Grade observations in the synced data. No site-level record is carried by the synced data, so no specific public site is claimed.`
      : 'No county-level record in the synced data for the named county; treat any site as suitable-habitat-only.'
  };
}

// Field technique, separated from the recommendation itself. Ordinary
// visual searching needs no equipment note; specialized techniques are
// named only when the group genuinely requires them.
export function fieldTechnique(species, mode) {
  const group = groupForSpecies(species);
  const base = { technique: 'Visual search', equipment: [], permits: 'Observe property rules and stay on public access; collect nothing without permission.' };
  switch (group) {
    case 'moth': return { technique: mode === 'night' ? 'Light attraction' : 'Host-plant search', equipment: mode === 'night' ? ['moth light sheet', 'UV or mercury-vapour light'] : [], permits: base.permits };
    case 'insect': return { technique: 'Sweep or beat vegetation over a sheet', equipment: ['insect net or beating sheet'], permits: base.permits };
    case 'lichen': return { technique: 'In-situ examination; spot tests only where permitted', equipment: ['hand lens', 'lichen spot-test reagents (K, C) where permitted'], permits: 'Spot testing samples tissue: do it only with land-manager permission, and prefer photo records.' };
    case 'amphibian': return { technique: 'Listening for calls; visual search at wetland margins', equipment: ['audio recorder or phone for call recording'], permits: base.permits };
    case 'owl': return { technique: 'Listening at dusk and after dark; no playback near nests', equipment: ['audio recorder or phone for call recording'], permits: 'Do not use call playback near known nest or roost sites.' };
    case 'fish': return { technique: 'Shoreline observation from public access', equipment: ['polarized glasses'], permits: 'Aquatic nets, traps, or sampling require permits and are not assumed.' };
    case 'fungus': return { technique: 'Visual search of substrate; microscopy for confirmation of some species', equipment: ['hand lens'], permits: 'Collecting fungi is restricted in many public areas; check the land manager\'s rules first.' };
    default: return base;
  }
}

// --- Moon -------------------------------------------------------------------
// Approximate lunar illumination from the synodic cycle (mean new moon
// 2000-01-06 18:14 UTC). Good to a few percent - sufficient for the
// contextual moonlight reasoning, and labelled approximate wherever shown.
const SYNODIC_DAYS = 29.530588853;
const NEW_MOON_EPOCH = Date.UTC(2000, 0, 6, 18, 14) / 86400000;
export function moonPhase(date = new Date()) {
  const days = date.getTime() / 86400000 - NEW_MOON_EPOCH;
  const age = ((days % SYNODIC_DAYS) + SYNODIC_DAYS) % SYNODIC_DAYS;
  const illumination = (1 - Math.cos(2 * Math.PI * age / SYNODIC_DAYS)) / 2;
  const names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
  const name = names[Math.floor(((age / SYNODIC_DAYS) * 8 + 0.5)) % 8];
  return { ageDays: age, illumination, name };
}

// --- Weather: fetch + normalize (Open-Meteo, keyless) ------------------------
// The weather context belongs to the geographic profile: coordinates and
// timezone come from the caller (the app passes the active profile's
// context), never from a global constant in this module, and never from a
// default: a context missing coordinates OR timezone is incomplete, the
// profile has no weather context, and this throws (Stage 2A corrections -
// callers gate on the weather dependency instead of reaching here).
export async function fetchWeather(weatherContext, { fetchImpl = fetch, now = new Date() } = {}) {
  const { latitude, longitude, timezone } = weatherContext || {};
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error('Weather context needs numeric latitude and longitude from the geographic profile');
  }
  if (typeof timezone !== 'string' || !timezone.trim()) {
    throw new Error('Weather context needs a timezone from the geographic profile');
  }
  const params = new URLSearchParams({
    latitude: String(latitude), longitude: String(longitude),
    current: 'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,cloud_cover',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset',
    temperature_unit: 'fahrenheit', wind_speed_unit: 'mph',
    timezone, past_days: '14', forecast_days: '1'
  });
  const res = await fetchImpl(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res?.ok) throw new Error(`Open-Meteo weather request failed${res?.status ? ` (${res.status})` : ''}`);
  const raw = await res.json();
  return summarizeWeather(raw, { now, timezone });
}

// Normalize an Open-Meteo forecast response (14 past days + today) into
// the pattern summary the checks reason about. Pure: tests feed fixtures.
export function summarizeWeather(raw, { now = new Date(), timezone = 'America/Chicago' } = {}) {
  const daily = raw?.daily || {};
  const n = (daily.time || []).length;
  if (!n) throw new Error('Open-Meteo response carried no daily data');
  const todayIdx = n - 1; // past_days=14, forecast_days=1: the last day is today
  const pastIdx = Array.from({ length: todayIdx }, (_, i) => i);
  const sum = (arr, idxs) => idxs.reduce((a, i) => a + (Number(arr?.[i]) || 0), 0);
  const precipPast14 = sum(daily.precipitation_sum, pastIdx);
  const precipLast3 = sum(daily.precipitation_sum, pastIdx.slice(-3));
  let drySpellDays = 0;
  for (let i = todayIdx - 1; i >= 0; i--) {
    if ((Number(daily.precipitation_sum?.[i]) || 0) < 1) drySpellDays++; else break;
  }
  const meanOf = idxs => idxs.length ? idxs.reduce((a, i) => a + (((Number(daily.temperature_2m_max?.[i]) || 0) + (Number(daily.temperature_2m_min?.[i]) || 0)) / 2), 0) / idxs.length : null;
  const earlyMean = meanOf(pastIdx.slice(0, 7));
  const lateMean = meanOf(pastIdx.slice(-7));
  const last3Mean = meanOf(pastIdx.slice(-3));
  const month = chicagoMonthNumber(now);
  const coldSnap = last3Mean != null && earlyMean != null && last3Mean <= earlyMean - 8;
  const lingeringCold = (month >= 3 && month <= 5) && pastIdx.every(i => (Number(daily.temperature_2m_max?.[i]) || 0) < 65);
  const moon = moonPhase(now);
  const sunset = daily.sunset?.[todayIdx] || null;
  const sunrise = daily.sunrise?.[todayIdx] || null;
  let hoursSinceSunset = null;
  if (sunset) {
    const sunsetTime = new Date(sunset).getTime();
    if (Number.isFinite(sunsetTime) && now.getTime() > sunsetTime) hoursSinceSunset = (now.getTime() - sunsetTime) / 3600000;
  }
  return {
    source: 'Open-Meteo',
    sourceUrl: 'https://open-meteo.com/',
    fetchedAt: now.toISOString(),
    timezone,
    current: {
      tempF: raw?.current?.temperature_2m ?? null,
      humidity: raw?.current?.relative_humidity_2m ?? null,
      windMph: raw?.current?.wind_speed_10m ?? null,
      cloudCover: raw?.current?.cloud_cover ?? null,
      weatherCode: raw?.current?.weather_code ?? null
    },
    today: {
      highF: daily.temperature_2m_max?.[todayIdx] ?? null,
      lowF: daily.temperature_2m_min?.[todayIdx] ?? null,
      precipMm: daily.precipitation_sum?.[todayIdx] ?? null,
      precipProbability: daily.precipitation_probability_max?.[todayIdx] ?? null,
      windMaxMph: daily.wind_speed_10m_max?.[todayIdx] ?? null,
      weatherCode: daily.weather_code?.[todayIdx] ?? null,
      sunrise, sunset
    },
    past14: {
      precipTotalMm: precipPast14,
      precipLast3DaysMm: precipLast3,
      drySpellDays,
      meanTempEarlyF: earlyMean,
      meanTempLateF: lateMean,
      tempTrendF: (earlyMean != null && lateMean != null) ? lateMean - earlyMean : null,
      coldSnap,
      lingeringCold
    },
    moon: { ...moon, moonrise: null, moonset: null, timesNote: 'Moonrise and moonset times are not supplied by Open-Meteo and are not estimated here.' },
    hoursSinceSunset
  };
}

// --- Weather / ecology make-or-break checks ----------------------------------
// Returns { status, headline, reasons, dimensions } where status is one
// of 'favorable' | 'ok' | 'weakened' | 'invalidated'. The dimensions keep
// the four questions separate: is it likely PRESENT, is it ACTIVE, is it
// DETECTABLE today, and is a practical METHOD available. An 'invalidated'
// verdict means today's conditions make the search impractical - it never
// removes the species from the ranked list or reorders anything.
const HEAVY_RAIN_CODES = new Set([65, 67, 82, 95, 96, 99]);
export function evaluateCandidate(candidate, weather, { mode = 'day', now = new Date() } = {}) {
  const species = candidate.species || candidate;
  const group = groupForSpecies(species);
  const reasons = [];
  let status = 'ok';
  const weaken = (msg) => { reasons.push(msg); if (status === 'ok' || status === 'favorable') status = 'weakened'; };
  const favor = (msg) => { reasons.push(msg); if (status === 'ok') status = 'favorable'; };
  const invalidate = (msg) => { reasons.push(msg); status = 'invalidated'; };
  const dimensions = {
    present: 'Historical current-month presence in the area supports it being present in season.',
    active: 'No condition in the current data argues against normal activity.',
    detectable: 'No condition in the current data argues against detecting it with ordinary effort.',
    method: 'A practical search method is available (see field technique).'
  };
  if (!weather) {
    return { status: 'ok', headline: 'Weather unavailable - recommendation rests on observation history alone.', reasons: ['Weather data could not be loaded; no weather check was applied. Treat conditions on the day as unchecked, not as favourable.'], dimensions };
  }
  const month = chicagoMonthNumber(now);
  const code = weather.today?.weatherCode ?? weather.current?.weatherCode;
  const heavyRain = HEAVY_RAIN_CODES.has(code) || (weather.today?.precipMm || 0) >= 10;
  const wind = weather.today?.windMaxMph ?? weather.current?.windMph ?? 0;
  const tempNow = weather.current?.tempF ?? weather.today?.highF;
  const tempLow = weather.today?.lowF;
  const { precipLast3DaysMm, drySpellDays, coldSnap, lingeringCold } = weather.past14 || {};

  if (heavyRain) {
    if (['butterfly', 'insect', 'moth'].includes(group)) {
      invalidate('Heavy rain or storms today ground flying insects; searching for this species today is impractical.');
      dimensions.active = 'Grounded by heavy rain today.';
      dimensions.detectable = 'Not realistically detectable in heavy rain.';
    } else {
      weaken('Heavy rain or storms today will hamper searching and suppress activity.');
      dimensions.detectable = 'Reduced by heavy rain today.';
    }
  }
  if (wind >= 35 && ['butterfly', 'insect'].includes(group)) {
    invalidate(`Strong wind (up to ${Math.round(wind)} mph) keeps small flying insects down; a search today is unlikely to succeed.`);
    dimensions.active = 'Suppressed by strong wind.';
  } else if (wind >= 25 && ['butterfly', 'insect', 'moth', 'bird'].includes(group)) {
    weaken(`Wind up to ${Math.round(wind)} mph suppresses flight activity and makes detection harder.`);
    dimensions.active = 'Reduced by wind.';
  }
  if (['butterfly', 'insect'].includes(group)) {
    if (tempNow != null && tempNow < 40) { invalidate(`At ${Math.round(tempNow)}°F, flying insects are essentially inactive today.`); dimensions.active = 'Inactive at today\'s temperature.'; }
    else if (tempNow != null && tempNow < 50) { weaken(`At ${Math.round(tempNow)}°F, insect and pollinator activity is low; warm midday sun would be needed.`); dimensions.active = 'Low at today\'s temperature.'; }
  }
  if (group === 'moth' && mode === 'night') {
    if (tempLow != null && tempLow < 38) { invalidate(`Tonight's low of ${Math.round(tempLow)}°F is below moth flight temperature; light attraction will draw almost nothing.`); dimensions.active = 'Too cold for moth flight tonight.'; }
    else if (tempLow != null && tempLow < 45) { weaken(`Tonight's low of ${Math.round(tempLow)}°F will keep moth activity low.`); dimensions.active = 'Low at tonight\'s temperature.'; }
    const illum = weather.moon?.illumination;
    if (illum != null && illum > 0.8 && (weather.current?.cloudCover ?? 100) < 30) {
      weaken(`Bright moonlight (about ${Math.round(illum * 100)}% illuminated, clear sky) can reduce moth draw to a light sheet. This is context, not an exclusion: moths are still active, and shaded or moon-shadowed sheet placement helps.`);
      dimensions.detectable = 'Light-sheet draw may be reduced by bright moonlight.';
    }
  }
  if (group === 'fungus') {
    if (precipLast3DaysMm >= 2) favor(`Rain in the last 3 days (${precipLast3DaysMm.toFixed(1)} mm) favours fungal fruiting now.`);
    else if (drySpellDays >= 10) { weaken(`A ${drySpellDays}-day dry spell suppresses fungal fruiting; fruiting bodies will be scarce until rain returns.`); dimensions.active = 'Fruiting suppressed by the dry spell.'; }
  }
  if (group === 'plant' && lingeringCold) {
    weaken('A lingering cold pattern (no sustained warmth in the past 14 days) can delay flowering relative to the historical current-month pattern; the species may not be findable in flower yet.');
    dimensions.present = 'Present, but phenology may lag the historical pattern this year.';
  }
  if (coldSnap && ['insect', 'butterfly', 'amphibian', 'reptile'].includes(group)) {
    weaken('A recent cold snap (last 3 days notably colder than the week before) suppresses ectotherm activity below the historical pattern.');
    dimensions.active = 'Suppressed by the recent cold snap.';
  }
  if (group === 'reptile') {
    if (tempNow != null && tempNow < 45) { invalidate(`At ${Math.round(tempNow)}°F, reptiles will not be out basking; a search today is impractical.`); dimensions.active = 'Not basking at today\'s temperature.'; }
    else if (tempNow != null && tempNow < 55) { weaken(`At ${Math.round(tempNow)}°F, reptile activity is limited to the warmest sunlit structure.`); dimensions.active = 'Limited to warm sunlit spots.'; }
  }
  if (group === 'amphibian') {
    if (drySpellDays >= 10 && (tempNow ?? 99) < 50) { weaken('Cold, dry conditions suppress amphibian activity and calling.'); dimensions.active = 'Suppressed by cold, dry conditions.'; }
    else if ((weather.current?.humidity ?? 0) >= 70 && precipLast3DaysMm >= 1) { favor('Warm, humid, recently wet conditions favour amphibian activity and calling.'); }
  }
  if (group === 'bird' && coldSnap && [3, 4, 5, 9, 10, 11].includes(month)) {
    weaken('A recent cold snap in a migration month can hold migrants back, so arrivals may run late against the historical record.');
    dimensions.present = 'May not have arrived yet if migration is running late.';
  }
  if (group === 'owl' && mode === 'night' && !heavyRain && wind < 25) {
    favor('A calm, dry night favours owl calling and hunting activity.');
  }
  const headline = status === 'invalidated' ? 'Conditions today argue against this search.'
    : status === 'weakened' ? 'Conditions today weaken this recommendation.'
    : status === 'favorable' ? 'Conditions today support this search.'
    : 'No condition in the current data argues against this search.';
  return { status, headline, reasons, dimensions };
}

// The spotlight is the first candidate whose weather verdict is not
// 'invalidated'. advanceSpotlight moves to the next such candidate;
// reaching the end is a plain outcome (-1), never a silent wrap-around.
export function selectSpotlightIndex(candidates) {
  return candidates.findIndex(c => c.evaluation?.status !== 'invalidated');
}
export function advanceSpotlight(candidates, currentIndex) {
  for (let i = currentIndex + 1; i < candidates.length; i++) {
    if (candidates[i].evaluation?.status !== 'invalidated') return i;
  }
  return -1;
}

// --- Exploratory ecological alternative --------------------------------------
// A species whose historical current-month presence and today's group
// conditions suggest a search, but whose recent occurrence evidence is
// limited. Explicitly exploratory: it is not part of the Method A list,
// is never ranked against the primary, and its missing evidence is
// stated. Eligibility is unchanged - it comes from the same pool.
export function buildExploratoryAlternative(pool, { excludedIds = new Set(), weather = null, mode = 'day', now = new Date() } = {}) {
  const candidates = (pool || [])
    .filter(s => !excludedIds.has(s.id))
    .filter(s => activityModes(s).includes(mode))
    .map(species => ({ species, factors: methodAFactors(species) }))
    .filter(e => e.factors.strength > 0 && e.factors.recent === 0)
    .sort((a, b) => b.factors.strength - a.factors.strength || b.factors.breadth - a.factors.breadth);
  for (const entry of candidates) {
    const evaluation = evaluateCandidate(entry, weather, { mode, now });
    if (evaluation.status === 'invalidated') continue;
    const county = mostPromisingCounty(entry.species);
    return {
      ...entry,
      evaluation,
      county,
      exploratory: true,
      label: 'Exploratory alternative - not a Method A recommendation',
      reasoning: `Historical current-month presence (${entry.factors.strength} Research Grade observations across all years, in ${entry.factors.breadth} ${entry.factors.breadth === 1 ? 'county' : 'counties'}) plus today's conditions for its group suggest a search could succeed, particularly in less-visited habitat where iNaturalist effort is thin. A lack of records is not evidence of absence.`,
      missingEvidence: `No Research Grade observations in the area in the trailing 30 days (recent activity 0), and no record in the most recent 45-day scan is carried for it. Current presence is unconfirmed; this rests on historical pattern and ecological suitability, not on a recent local record.`
    };
  }
  return null;
}

// --- Supporting evidence -------------------------------------------------------
export function buildSupportingEvidence(candidate, { weather = null, dataRefreshedAt = null, mode = 'day', now = new Date() } = {}) {
  const species = candidate.species || candidate;
  const factors = candidate.factors || methodAFactors(species);
  const county = mostPromisingCounty(species);
  const latest = species.lastObservedAt
    ? {
        date: species.lastObservedAt,
        observationId: species.lastObservationId || null,
        url: species.lastObservationId ? `https://www.inaturalist.org/observations/${species.lastObservationId}` : null,
        scope: 'in-area'
      }
    : null;
  return {
    factors: [
      { label: FACTOR_LABELS[0], value: factors.breadth, detail: factors.breadthCounties?.length ? `Counties: ${factors.breadthCounties.join('; ')}` : 'No county with a current-month Research Grade count in the synced data.' },
      { label: FACTOR_LABELS[1], value: factors.recent, detail: 'Research Grade only, from the sync\'s 45-day observation scan.' },
      { label: FACTOR_LABELS[2], value: factors.strength, detail: 'Summed from the per-county current-month counts.' }
    ],
    mostPromisingCounty: county,
    latestInAreaObservation: latest,
    latestNote: latest
      ? `Latest in-area iNaturalist observation in the synced data: ${latest.date}${latest.url ? ` (${latest.url})` : ''}.`
      : 'No in-area observation in the most recent 45-day scan carried by the synced data. Older in-area records exist in the county counts, but the synced data does not carry their dates; no outside-area record is substituted.',
    sources: [
      { name: 'iNaturalist (synced pool data)', detail: dataRefreshedAt ? `Pool data refreshed ${dataRefreshedAt}.` : 'Pool data as last synced on this device.', url: species.taxonUrl || null },
      ...(weather ? [{ name: 'Open-Meteo', detail: `Weather fetched ${weather.fetchedAt} (${weather.timezone}).`, url: weather.sourceUrl }] : [{ name: 'Open-Meteo', detail: 'Weather unavailable for this view; no weather check was applied.', url: 'https://open-meteo.com/' }])
    ],
    weatherReasoning: candidate.evaluation?.reasons || [],
    habitatReasoning: habitatDirective(species, {}),
    evidenceKinds: {
      positive: factors.strength > 0 || factors.recent > 0
        ? 'Positive occurrence evidence exists (see factors above).'
        : 'No positive current-month or recent occurrence evidence in the synced data.',
      negativeSurvey: 'No structured survey with recorded effort is available in the synced data, so there is no meaningful negative survey evidence; missing records are unavailable evidence, not evidence of absence.',
      unavailable: latest ? null : 'The date of the most recent in-area observation is unavailable in the synced data (outside the 45-day scan window).'
    },
    limitations: [
      'Rankings use the synced pool data only; nothing was fetched per candidate.',
      'Observation counts reflect recorder effort as well as species presence; heavily visited places are over-represented in iNaturalist data.',
      'Absence of records is not evidence of absence without a structured survey of sufficient effort.'
    ]
  };
}

// --- Mode lists + cache ---------------------------------------------------------
// Build both mode lists from the pool in one pass, so switching modes
// needs no further requests. Each entry carries its factors, taxonomy,
// county evidence, target flag, and (when weather is supplied) its
// weather evaluation. The target flag is informational only: it is
// attached AFTER ranking and diversity, and cannot influence either.
export function buildModeLists(pool, { targets = new Set(), weather = null, singleCounty = false, mode = null, now = new Date() } = {}) {
  const targetSet = targets instanceof Set ? targets : new Set(targets || []);
  const build = (m) => {
    const eligible = (pool || []).filter(s => activityModes(s).includes(m));
    const ranked = rankCandidates(eligible, { singleCounty });
    const top = applyDiversity(ranked, { limit: 5, perClass: 2 });
    return top.map(entry => {
      const evaluation = evaluateCandidate(entry, weather, { mode: m, now });
      return {
        ...entry,
        mode: m,
        taxonomy: taxonomyPills(entry.species),
        county: mostPromisingCounty(entry.species),
        evaluation,
        isTarget: targetSet.has(entry.species.id)
      };
    });
  };
  if (mode === 'day' || mode === 'night') return { [mode]: build(mode) };
  return { day: build('day'), night: build('night') };
}

// Cache identity and freshness. A cached ranking is fresh only within
// about six hours AND within the same America/Chicago calendar day it
// was computed in: a ranking must never persist into a new day without
// recalculation, because the recent-activity window and the weather
// pattern are date-based.
export function rankingCacheKey({ userId, geographicProfileId }) {
  return `${FIND_CACHE_KEY_PREFIX}:${geographicProfileId}:${userId}`;
}
export function isRankingCacheFresh(cache, now = new Date()) {
  if (!cache?.computedAt) return false;
  const computed = new Date(cache.computedAt);
  if (Number.isNaN(computed.getTime())) return false;
  if (now.getTime() - computed.getTime() > RANKING_CACHE_MAX_AGE_MS) return false;
  return chicagoDateKey(computed) === chicagoDateKey(now);
}
export function buildRankingCache({ userId, geographicProfileId, lists, weather = null, alternative = null, now = new Date() }) {
  return {
    version: 1,
    computedAt: now.toISOString(),
    chicagoDate: chicagoDateKey(now),
    userId,
    geographicProfileId,
    lists,
    weather,
    alternative
  };
}
