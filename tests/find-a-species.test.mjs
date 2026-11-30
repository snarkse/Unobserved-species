/* Stage 2A Find a Species: Method A ranking, eligibility, Class
 * diversity, Day/Night modes, cache rules, weather make-or-break checks,
 * the advance path, the exploratory alternative, and target-indicator
 * neutrality.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDataModule } from './helpers.mjs';
import {
  methodAFactors, rankCandidates, applyDiversity, buildModeLists, mostPromisingCounty,
  evaluateCandidate, selectSpotlightIndex, advanceSpotlight, buildExploratoryAlternative,
  buildSupportingEvidence, summarizeWeather, moonPhase, rankingCacheKey,
  isRankingCacheFresh, buildRankingCache, classForTaxon, activityModes,
  RECENT_ACTIVITY_FACTOR_LABEL
} from '../src/find-a-species.js';

function sp({ id, name, cls = 'Insecta', order = null, family = null, iconic = 'Insecta', category = 'Other insects', month = {}, recent = 0, recentCounty = {}, counties = {}, lastObservedAt = null, lastObservationId = null }) {
  return {
    id, commonName: name, scientificName: `Species ${id}`, category,
    areaCount: Object.values(counties).reduce((a, b) => a + b, 0) || 25,
    countyCounts: counties, monthCounts: month, last30DayCount: recent, last30DayCountyCounts: recentCounty,
    lastObservedAt, lastObservationId, photo: null, taxonUrl: `https://www.inaturalist.org/taxa/${id}`,
    taxon: {
      id, name: `Species ${id}`, iconic_taxon_name: iconic,
      ancestors: [{ rank: 'class', name: cls }, ...(order ? [{ rank: 'order', name: order }] : []), ...(family ? [{ rank: 'family', name: family }] : [])]
    }
  };
}
// Factor table for the ranking fixtures (breadth / recent / strength):
// Alpha 3/0/30, Bravo 2/9/90, Charlie 1/5/1, Delta 3/5/45.
const pool = [
  sp({ id: 1, name: 'Alpha', month: { 'Ramsey, MN': 10, 'Hennepin, MN': 10, 'Dakota, MN': 10 }, recent: 0 }),                    // 3 / 0 / 30
  sp({ id: 2, name: 'Bravo', month: { 'Ramsey, MN': 45, 'Hennepin, MN': 45 }, recent: 9 }),                                        // 2 / 9 / 90
  sp({ id: 3, name: 'Charlie', month: { 'Ramsey, MN': 1, 'Hennepin, MN': 0, 'Dakota, MN': 0 }, recent: 5 }),                         // 1 / 5 / 1 (zero-count counties do not add breadth)
  sp({ id: 4, name: 'Delta', month: { 'Ramsey, MN': 20, 'Hennepin, MN': 20, 'Dakota, MN': 5 }, recent: 5 })                          // 3 / 5 / 45
];

test('Method A factors: breadth counts only counties with a current-month count above zero', () => {
  assert.deepEqual(methodAFactors(pool[0]), { breadth: 3, breadthCounties: ['Ramsey, MN', 'Hennepin, MN', 'Dakota, MN'], recent: 0, strength: 30 });
  assert.equal(methodAFactors(pool[2]).breadth, 1);
  assert.equal(methodAFactors(pool[2]).strength, 1);
  assert.ok(RECENT_ACTIVITY_FACTOR_LABEL.startsWith('Recent activity - the number of times the species has been observed in the area within the past 30 days'));
});

test('Method A ranking is ordinal: breadth first, then recent activity, then current-month strength', () => {
  const ranked = rankCandidates(pool);
  // Delta (3/5/45) > Alpha (3/0/30) > Bravo (2/9/90) > Charlie (1/5/1):
  // Bravo's far larger recent and strength counts cannot outrank a broader species.
  assert.deepEqual(ranked.map(e => e.species.id), [4, 1, 2, 3]);
});

test('single-county collapse: with one county, breadth drops out and recent activity leads', () => {
  const ranked = rankCandidates(pool, { singleCounty: true });
  // Bravo (recent 9) first; then Delta (5/45) over Charlie (5/1) on strength; Alpha (0) last.
  assert.deepEqual(ranked.map(e => e.species.id), [2, 4, 3, 1]);
});

test('diversity cap: no more than two species of one Class in the top five, taken in ranked order', () => {
  const many = [];
  for (let i = 0; i < 6; i++) many.push(sp({ id: 100 + i, name: `Insect ${i}`, month: { 'Ramsey, MN': 100 - i }, recent: 50 - i }));
  many.push(sp({ id: 200, name: 'Bird A', cls: 'Aves', iconic: 'Aves', category: 'Birds', month: { 'Ramsey, MN': 3 }, recent: 1 }));
  many.push(sp({ id: 201, name: 'Bird B', cls: 'Aves', iconic: 'Aves', category: 'Birds', month: { 'Ramsey, MN': 2 }, recent: 1 }));
  many.push(sp({ id: 300, name: 'Mammal A', cls: 'Mammalia', iconic: 'Mammalia', category: 'Mammals', month: { 'Ramsey, MN': 1 }, recent: 0 }));
  const top = applyDiversity(rankCandidates(many), { limit: 5, perClass: 2 });
  assert.equal(top.length, 5);
  const counts = {};
  for (const e of top) counts[classForTaxon(e.species)] = (counts[classForTaxon(e.species)] || 0) + 1;
  assert.ok(Object.values(counts).every(n => n <= 2));
  assert.equal(counts.Insecta, 2);
  assert.deepEqual(top.slice(0, 2).map(e => e.species.id), [100, 101]);
});

test('eligibility: only species in the synced pool can be recommended (pool rule unchanged)', async () => {
  const data = await loadDataModule();
  const taxon = (id, name) => ({ id, rank: 'species', name, preferred_common_name: name, iconic_taxon_name: 'Insecta', ancestors: [{ rank: 'class', name: 'Insecta' }] });
  const countyRows = [{ county: { key: 'Ramsey, MN', place_id: 1 }, rows: [
    { taxon: taxon(11, 'Below threshold'), count: 2 },
    { taxon: taxon(12, 'Eligible'), count: 5 },
    { taxon: taxon(13, 'Globally observed'), count: 9 }
  ] }];
  const built = data.buildPool({ countyRows, globalObservedIds: new Set([13]), monthRows: [], recentRows: [] });
  assert.deepEqual(built.map(s => s.id), [12]);
  const lists = buildModeLists(built, {});
  const recommended = [...lists.day, ...lists.night].map(e => e.species.id);
  assert.ok(recommended.every(id => id === 12));
});

test('Day/Night modes: owls and moths are night-only, butterflies day-only, each list ranked separately', () => {
  const owl = sp({ id: 21, name: 'Owl', cls: 'Aves', order: 'Strigiformes', iconic: 'Aves', category: 'Birds', month: { 'Ramsey, MN': 8 }, recent: 2 });
  const moth = sp({ id: 22, name: 'Moth', order: 'Lepidoptera', family: 'Erebidae', month: { 'Ramsey, MN': 9 }, recent: 3 });
  const butterfly = sp({ id: 23, name: 'Butterfly', order: 'Lepidoptera', family: 'Nymphalidae', month: { 'Ramsey, MN': 10 }, recent: 4 });
  const bird = sp({ id: 24, name: 'Bird', cls: 'Aves', iconic: 'Aves', category: 'Birds', month: { 'Ramsey, MN': 7 }, recent: 1 });
  assert.deepEqual(activityModes(owl), ['night']);
  assert.deepEqual(activityModes(moth), ['night']);
  assert.deepEqual(activityModes(butterfly), ['day']);
  const lists = buildModeLists([owl, moth, butterfly, bird], {});
  assert.deepEqual(lists.day.map(e => e.species.id), [23, 24]);
  assert.deepEqual(lists.night.map(e => e.species.id), [22, 21]);
  assert.equal(lists.day[0].taxonomy.order, 'Lepidoptera');
});

const baseWeather = () => ({
  source: 'Open-Meteo', sourceUrl: 'https://open-meteo.com/', fetchedAt: '2026-06-15T17:00:00.000Z', timezone: 'America/Chicago',
  current: { tempF: 72, humidity: 60, windMph: 6, cloudCover: 20, weatherCode: 1 },
  today: { highF: 80, lowF: 60, precipMm: 0, precipProbability: 10, windMaxMph: 8, weatherCode: 1, sunrise: '2026-06-15T05:25', sunset: '2026-06-15T20:55' },
  past14: { precipTotalMm: 20, precipLast3DaysMm: 0, drySpellDays: 2, meanTempEarlyF: 65, meanTempLateF: 70, tempTrendF: 5, coldSnap: false, lingeringCold: false },
  moon: { ageDays: 15, illumination: 1, name: 'Full moon', moonrise: null, moonset: null, timesNote: 'not supplied' },
  hoursSinceSunset: null
});
const june = new Date('2026-06-15T17:00:00.000Z');
const asCandidate = species => ({ species, factors: methodAFactors(species) });

test('weather: heavy rain invalidates a butterfly and the spotlight advances to the next candidate', () => {
  const butterfly = sp({ id: 23, name: 'Butterfly', order: 'Lepidoptera', family: 'Nymphalidae', month: { 'Ramsey, MN': 10 }, recent: 4 });
  const bird = sp({ id: 24, name: 'Bird', cls: 'Aves', iconic: 'Aves', category: 'Birds', month: { 'Ramsey, MN': 7 }, recent: 1 });
  const w = baseWeather();
  w.today.weatherCode = 65; w.today.precipMm = 12;
  const list = [asCandidate(butterfly), asCandidate(bird)].map(e => ({ ...e, evaluation: evaluateCandidate(e, w, { mode: 'day', now: june }) }));
  assert.equal(list[0].evaluation.status, 'invalidated');
  assert.notEqual(list[1].evaluation.status, 'invalidated');
  assert.equal(selectSpotlightIndex(list), 1);
  assert.equal(advanceSpotlight(list, 1), -1); // exhausted is a plain outcome, not a wrap-around
});

test('weather: wind and cold invalidate flying insects; a dry spell weakens fungi and rain favours them', () => {
  const insect = sp({ id: 31, name: 'Bee', order: 'Hymenoptera', month: { 'Ramsey, MN': 5 }, recent: 1 });
  const windy = baseWeather(); windy.today.windMaxMph = 40;
  assert.equal(evaluateCandidate(asCandidate(insect), windy, { mode: 'day', now: june }).status, 'invalidated');
  const cold = baseWeather(); cold.current.tempF = 35;
  assert.equal(evaluateCandidate(asCandidate(insect), cold, { mode: 'day', now: june }).status, 'invalidated');
  const fungus = sp({ id: 32, name: 'Morel', cls: 'Ascomycota', iconic: 'Fungi', category: 'Other fungi', month: { 'Ramsey, MN': 5 }, recent: 1 });
  const dry = baseWeather(); dry.past14.drySpellDays = 14;
  assert.equal(evaluateCandidate(asCandidate(fungus), dry, { mode: 'day', now: june }).status, 'weakened');
  const wet = baseWeather(); wet.past14.precipLast3DaysMm = 6; wet.past14.drySpellDays = 0;
  assert.equal(evaluateCandidate(asCandidate(fungus), wet, { mode: 'day', now: june }).status, 'favorable');
});

test('weather: bright moonlight is contextual for moths (weakened with explanation), never an automatic exclusion; deep cold invalidates', () => {
  const moth = sp({ id: 22, name: 'Moth', order: 'Lepidoptera', family: 'Erebidae', month: { 'Ramsey, MN': 9 }, recent: 3 });
  const bright = baseWeather(); // full moon fixture, cloudCover 20
  const verdict = evaluateCandidate(asCandidate(moth), bright, { mode: 'night', now: june });
  assert.equal(verdict.status, 'weakened');
  assert.ok(verdict.reasons.some(r => /not an exclusion/i.test(r)));
  const freezing = baseWeather(); freezing.today.lowF = 30; freezing.moon = { ...freezing.moon, illumination: 0.1 };
  assert.equal(evaluateCandidate(asCandidate(moth), freezing, { mode: 'night', now: june }).status, 'invalidated');
  const owl = sp({ id: 21, name: 'Owl', cls: 'Aves', order: 'Strigiformes', iconic: 'Aves', category: 'Birds', month: { 'Ramsey, MN': 8 }, recent: 2 });
  assert.equal(evaluateCandidate(asCandidate(owl), baseWeather(), { mode: 'night', now: june }).status, 'favorable');
});

test('weather: unavailable weather applies no check and says so', () => {
  const verdict = evaluateCandidate(asCandidate(pool[0]), null, { mode: 'day', now: june });
  assert.equal(verdict.status, 'ok');
  assert.ok(/unavailable/i.test(verdict.headline));
});

test('target indicator: targets never influence ranking, diversity, or eligibility - only the flag', () => {
  const withTargets = buildModeLists(pool, { targets: new Set([2, 4]) });
  const without = buildModeLists(pool, {});
  assert.deepEqual(withTargets.day.map(e => e.species.id), without.day.map(e => e.species.id));
  assert.deepEqual(withTargets.day.map(e => e.isTarget), withTargets.day.map(e => [2, 4].includes(e.species.id)));
  assert.ok(without.day.every(e => e.isTarget === false));
});

test('most promising county: current-month evidence beats a larger all-time total', () => {
  const s = sp({ id: 41, name: 'County test', counties: { 'Ramsey, MN': 100, 'Dakota, MN': 5 }, month: { 'Ramsey, MN': 0, 'Dakota, MN': 4 }, recentCounty: { 'Dakota, MN': 2 } });
  const best = mostPromisingCounty(s);
  assert.equal(best.county, 'Dakota, MN');
  assert.equal(best.monthCount, 4);
  assert.equal(best.totalCount, 5);
});

test('exploratory alternative: labeled, evidence-honest, drawn from the eligible pool outside the ranked lists', () => {
  const sleeper = sp({ id: 51, name: 'Sleeper', cls: 'Aves', iconic: 'Aves', category: 'Birds', month: { 'Ramsey, MN': 10 }, recent: 0 });
  // Two stronger birds fill the Aves diversity slots in the day list, so
  // the sleeper is ranked but diversity-skipped - outside both lists.
  const birdX = sp({ id: 52, name: 'Bird X', cls: 'Aves', iconic: 'Aves', category: 'Birds', month: { 'Ramsey, MN': 50 }, recent: 3 });
  const birdY = sp({ id: 53, name: 'Bird Y', cls: 'Aves', iconic: 'Aves', category: 'Birds', month: { 'Ramsey, MN': 40 }, recent: 2 });
  const fullPool = [...pool, sleeper, birdX, birdY];
  const lists = buildModeLists(fullPool, {});
  const excluded = new Set([...lists.day, ...lists.night].map(e => e.species.id));
  const alt = buildExploratoryAlternative(fullPool, { excludedIds: excluded, weather: baseWeather(), mode: 'day', now: june });
  assert.ok(alt);
  assert.equal(alt.species.id, 51);
  assert.equal(alt.exploratory, true);
  assert.ok(/Exploratory alternative/.test(alt.label));
  assert.ok(/trailing 30 days/.test(alt.missingEvidence));
  assert.ok(!/confidence|%/.test(alt.reasoning));
  // Species with recent activity are not exploratory candidates.
  const none = buildExploratoryAlternative([pool[1], pool[2], pool[3]], { excludedIds: new Set(), weather: baseWeather(), mode: 'day', now: june });
  assert.equal(none, null);
});

test('cache: fresh within six hours on the same Chicago day; stale across the day boundary or after six hours', () => {
  const computed = new Date('2026-06-15T15:00:00.000Z'); // 10:00 CDT, June 15
  const cache = buildRankingCache({ userId: 9701310, geographicProfileId: 'home-base-twin-cities', lists: { day: [], night: [] }, now: computed });
  assert.equal(cache.chicagoDate, '2026-06-15');
  assert.equal(isRankingCacheFresh(cache, new Date('2026-06-15T18:00:00.000Z')), true);  // 13:00 CDT same day
  assert.equal(isRankingCacheFresh(cache, new Date('2026-06-15T22:30:00.000Z')), false); // 17:30 CDT, > 6h
  assert.equal(isRankingCacheFresh(cache, new Date('2026-06-16T06:00:00.000Z')), false); // 01:00 CDT June 16: new day
  const lateCache = buildRankingCache({ userId: 9701310, geographicProfileId: 'home-base-twin-cities', lists: { day: [], night: [] }, now: new Date('2026-06-16T04:30:00.000Z') }); // 23:30 CDT June 15
  assert.equal(isRankingCacheFresh(lateCache, new Date('2026-06-16T06:00:00.000Z')), false); // 1.5h later but a new Chicago day
  assert.equal(rankingCacheKey({ userId: 9701310, geographicProfileId: 'home-base-twin-cities' }), 'tcus-find-v1:home-base-twin-cities:9701310');
});

test('weather summary: Open-Meteo fixture normalizes with today as the last day and honest pattern aggregates', () => {
  const days = Array.from({ length: 15 }, (_, i) => `2026-06-${String(i + 1).padStart(2, '0')}`);
  const raw = {
    current: { temperature_2m: 72, relative_humidity_2m: 55, weather_code: 1, wind_speed_10m: 6, cloud_cover: 15 },
    daily: {
      time: days,
      weather_code: days.map(() => 1),
      temperature_2m_max: days.map(() => 80), temperature_2m_min: days.map(() => 60),
      precipitation_sum: [...Array(10).fill(0), 5, 0, 0, 0, 0],
      precipitation_probability_max: days.map(() => 10),
      wind_speed_10m_max: days.map(() => 9),
      sunrise: days.map(d => `${d}T05:25`), sunset: days.map(d => `${d}T20:55`)
    }
  };
  const w = summarizeWeather(raw, { now: new Date('2026-06-15T17:00:00.000Z') });
  assert.equal(w.source, 'Open-Meteo');
  assert.equal(w.today.highF, 80);
  assert.equal(w.past14.precipTotalMm, 5);
  assert.equal(w.past14.precipLast3DaysMm, 0);
  assert.equal(w.past14.drySpellDays, 3);
  assert.equal(w.moon.moonrise, null);
});

test('moon phase: near-full and near-new illumination bounds', () => {
  assert.ok(moonPhase(new Date('2026-06-29T12:00:00.000Z')).illumination > 0.9);
  assert.ok(moonPhase(new Date('2026-06-15T12:00:00.000Z')).illumination < 0.1);
});

test('supporting evidence: counts, source attribution, latest-observation honesty, and absence-is-not-absence', () => {
  const withLatest = { ...asCandidate(pool[0]), species: { ...pool[0], lastObservedAt: '2026-11-20', lastObservationId: 123 } };
  const ev = buildSupportingEvidence(withLatest, { weather: baseWeather(), dataRefreshedAt: '2026-11-29T00:00:00.000Z', now: june });
  assert.equal(ev.factors.length, 3);
  assert.equal(ev.factors[0].value, 3);
  assert.equal(ev.latestInAreaObservation.url, 'https://www.inaturalist.org/observations/123');
  assert.ok(ev.sources.some(s => /iNaturalist/.test(s.name)));
  assert.ok(ev.sources.some(s => /Open-Meteo/.test(s.name)));
  const noLatest = buildSupportingEvidence(asCandidate(pool[0]), { weather: null, now: june });
  assert.equal(noLatest.latestInAreaObservation, null);
  assert.ok(/no outside-area record is substituted/i.test(noLatest.latestNote));
  assert.ok(/not evidence of absence/i.test(noLatest.evidenceKinds.negativeSurvey));
});
