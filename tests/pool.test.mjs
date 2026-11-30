/* Pool logic regression tests (acceptance 9, 10, 11). Fixture-based and
 * deterministic: identical fixtures must keep producing identical pools.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPool, applyAreaMode, passesSearch, categoryForTaxon, poolDiagnostics, MIN_AREA_OBSERVATIONS
} from '../src/data.js';

const RAMSEY = { key: 'Ramsey, MN', place_id: 13467 };
const HENNEPIN = { key: 'Hennepin, MN', place_id: 13470 };

function taxon(id, name, common, extra = {}) {
  return {
    id, rank: 'species', name, preferred_common_name: common,
    iconic_taxon_name: extra.icon || 'Insecta',
    ancestors: extra.ancestors || [],
    establishment_means: extra.establishment ?? null,
    conservation_statuses: extra.conservation || [],
    default_photo: extra.photo ? { medium_url: extra.photo } : null
  };
}

const A = taxon(101, 'Species alpha', 'Alpha Species');
const B = taxon(102, 'Species beta', 'Beta Species');
const C = taxon(103, 'Species gamma', 'Gamma Species');
const GLOBALLY_SEEN = taxon(104, 'Species delta', 'Delta Species');
const BELOW = taxon(105, 'Species epsilon', 'Epsilon Species');

function countyRowsFixture() {
  return [
    { county: RAMSEY, rows: [
      { taxon: A, count: 5 }, { taxon: B, count: 2 }, { taxon: GLOBALLY_SEEN, count: 40 }, { taxon: BELOW, count: 2 }
    ] },
    { county: HENNEPIN, rows: [
      { taxon: A, count: 1 }, { taxon: B, count: 1 }, { taxon: C, count: 3 }
    ] }
  ];
}

test('acceptance 10: the three-Research-Grade threshold is unchanged', () => {
  assert.equal(MIN_AREA_OBSERVATIONS, 3);
  const pool = buildPool({ countyRows: countyRowsFixture(), globalObservedIds: new Set() });
  const ids = pool.map(s => s.id).sort((x, y) => x - y);
  // B reaches exactly 3 across the area (2 + 1) and is in; BELOW has 2 and is out.
  assert.deepEqual(ids, [101, 102, 103, 104]);
});

test('acceptance 11: global observer exclusion is unchanged and total', () => {
  const pool = buildPool({ countyRows: countyRowsFixture(), globalObservedIds: new Set([104]) });
  assert.ok(!pool.some(s => s.id === 104), 'globally observed species excluded despite 40 area observations');
  assert.deepEqual(pool.map(s => s.id).sort((x, y) => x - y), [101, 102, 103]);
});

test('county counts aggregate across counties and tied top counties are all kept', () => {
  const pool = buildPool({ countyRows: countyRowsFixture(), globalObservedIds: new Set([104]) });
  const a = pool.find(s => s.id === 101);
  assert.equal(a.areaCount, 6);
  assert.deepEqual(a.countyCounts, { 'Ramsey, MN': 5, 'Hennepin, MN': 1 });
  assert.deepEqual(a.topCounties, ['Ramsey, MN']);
  const tied = buildPool({
    countyRows: [
      { county: RAMSEY, rows: [{ taxon: C, count: 4 }] },
      { county: HENNEPIN, rows: [{ taxon: C, count: 4 }] }
    ],
    globalObservedIds: new Set()
  });
  assert.deepEqual([...tied[0].topCounties].sort(), ['Hennepin, MN', 'Ramsey, MN']);
});

test('month counts and recent rows land on the right species', () => {
  const now = Date.now();
  const iso = daysAgo => new Date(now - daysAgo * 86400000).toISOString().slice(0, 10);
  const pool = buildPool({
    countyRows: countyRowsFixture(),
    globalObservedIds: new Set([104]),
    monthRows: [{ county: RAMSEY, rows: [{ taxon: A, count: 2 }] }],
    recentRows: [
      { id: 9001, taxon: A, observed_on: iso(2), quality_grade: 'research', place: { id: 13467 } },
      { id: 9002, taxon: A, observed_on: iso(40), quality_grade: 'research', place: { id: 13470 } },
      { id: 9003, taxon: A, observed_on: iso(1), quality_grade: 'needs_id', place: { id: 13467 } }
    ]
  });
  const a = pool.find(s => s.id === 101);
  assert.equal(a.monthCounts['Ramsey, MN'], 2);
  assert.equal(a.lastObservedAt, iso(1));
  // Only Research Grade rows inside 30 days count toward last30DayCount.
  assert.equal(a.last30DayCount, 1);
  assert.deepEqual(a.last30DayCountyCounts, { 'Ramsey, MN': 1 });
});

test('per-county mode filters the same globally excluded pool', () => {
  const pool = buildPool({ countyRows: countyRowsFixture(), globalObservedIds: new Set([104]) });
  const ramsey = applyAreaMode(pool, 'Ramsey, MN');
  assert.deepEqual(ramsey.map(s => s.id).sort((x, y) => x - y), [101, 102]);
  assert.equal(ramsey.find(s => s.id === 101).areaCount, 5);
  assert.equal(applyAreaMode(pool, 'all'), pool);
});

test('search matches common name, scientific name, and ancestor names', () => {
  const withAncestors = { ...buildPool({ countyRows: countyRowsFixture(), globalObservedIds: new Set([104]) })[0] };
  assert.equal(passesSearch(withAncestors, 'alpha'), true);
  assert.equal(passesSearch(withAncestors, 'Species beta'), false);
  const bird = { commonName: 'X', scientificName: 'Y', ancestorsSearch: ['Aves', 'Passeriformes'] };
  assert.equal(passesSearch(bird, 'passeriformes'), true);
  assert.equal(passesSearch(bird, ''), true);
});

test('category classification: birds, leaf miners, lichens, nonvascular plants', () => {
  assert.equal(categoryForTaxon(taxon(1, 'A a', 'A', { icon: 'Aves' })), 'Birds');
  assert.equal(categoryForTaxon(taxon(2, 'B b', 'B', {
    icon: 'Insecta',
    ancestors: [{ name: 'Agromyzidae', rank: 'family' }]
  })), 'Leaf miners');
  assert.equal(categoryForTaxon(taxon(3, 'C c', 'C', {
    icon: 'Fungi',
    ancestors: [{ name: 'Lichenized fungi', rank: 'class' }]
  })), 'Lichens');
  assert.equal(categoryForTaxon(taxon(4, 'D d', 'D', {
    icon: 'Plantae',
    ancestors: [{ name: 'Bryophyta', rank: 'phylum' }]
  })), 'Nonvascular plants');
  assert.equal(categoryForTaxon(taxon(5, 'E e', 'E', { icon: 'Plantae' })), 'Vascular plants');
});

test('introduced flag follows establishment means', () => {
  const pool = buildPool({
    countyRows: [{ county: RAMSEY, rows: [
      { taxon: taxon(201, 'Intro one', 'Intro One', { establishment: 'introduced' }), count: 3 },
      { taxon: taxon(202, 'Native one', 'Native One', { establishment: 'native' }), count: 3 }
    ] }],
    globalObservedIds: new Set()
  });
  assert.equal(pool.find(s => s.id === 201).introduced, true);
  assert.equal(pool.find(s => s.id === 202).introduced, false);
});

test('acceptance 9: identical fixtures produce the identical pool (golden snapshot)', () => {
  const run = () => buildPool({ countyRows: countyRowsFixture(), globalObservedIds: new Set([104]) })
    .map(s => ({ id: s.id, areaCount: s.areaCount, countyCounts: s.countyCounts, topCounties: s.topCounties, category: s.category }));
  const expected = [
    { id: 101, areaCount: 6, countyCounts: { 'Ramsey, MN': 5, 'Hennepin, MN': 1 }, topCounties: ['Ramsey, MN'], category: 'Other insects' },
    { id: 102, areaCount: 3, countyCounts: { 'Ramsey, MN': 2, 'Hennepin, MN': 1 }, topCounties: ['Ramsey, MN'], category: 'Other insects' },
    { id: 103, areaCount: 3, countyCounts: { 'Hennepin, MN': 3 }, topCounties: ['Hennepin, MN'], category: 'Other insects' }
  ];
  assert.deepEqual(run(), expected);
  assert.deepEqual(run(), run());
  const diag = poolDiagnostics({ pool: buildPool({ countyRows: countyRowsFixture(), globalObservedIds: new Set([104]) }) });
  assert.equal(diag.poolSize, 3);
});
