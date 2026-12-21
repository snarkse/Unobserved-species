import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { passesSpeciesSearch, speciesTaxonomyLabel, selectTaxonomicGroups, speciesMatchesTaxonomicGroups, matchingTaxonomicGroupLabel } from '../src/species-search.js';

const orchid = {
  commonName: 'Showy Lady’s Slipper',
  scientificName: 'Cypripedium reginae',
  ancestorsSearch: ['Plantae', 'Asparagales', 'Orchidaceae', 'orchids'],
  taxon: { ancestors: [
    { rank: 'kingdom', name: 'Plantae' },
    { rank: 'order', name: 'Asparagales' },
    { rank: 'family', name: 'Orchidaceae', preferred_common_name: 'orchids' }
  ] }
};

test('compact species search matches higher taxonomy already present in the pool', () => {
  assert.equal(passesSpeciesSearch(orchid, 'orchids'), true);
  assert.equal(passesSpeciesSearch(orchid, 'Orchidaceae'), true);
  assert.equal(passesSpeciesSearch(orchid, 'Lady’s Slipper'), true);
  assert.equal(passesSpeciesSearch(orchid, 'lichen'), false);
});

test('compact results show a short useful taxonomic breadcrumb', () => {
  assert.equal(speciesTaxonomyLabel(orchid), 'orchids · Asparagales');
  assert.equal(speciesTaxonomyLabel({ ancestorsSearch: ['Plantae', 'Orchidaceae'] }), 'Orchidaceae · Plantae');
});

test('higher-group search resolves common/scientific family names and matches compact ancestry IDs', () => {
  const groups = selectTaxonomicGroups([
    { id: 10, rank: 'species', name: 'Orchidaceae alba' },
    { id: 20, rank: 'family', name: 'Orchidaceae', preferred_common_name: 'orchids' },
    { id: 21, rank: 'genus', name: 'Orchidaceae lookalike' }
  ], 'orchids');
  assert.deepEqual(groups.map(group => group.id), [20]);
  const species = { id: 300, taxon: { ancestor_ids: [1, 20, 29, 300] } };
  assert.equal(speciesMatchesTaxonomicGroups(species, groups), true);
  assert.equal(matchingTaxonomicGroupLabel(species, groups), 'Family · Orchidaceae');
  assert.equal(speciesMatchesTaxonomicGroups({ taxon: { ancestor_ids: [1, 99] } }, groups), false);
});

test('search results do not wait for every full species record; detail is requested for the clicked taxon', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /const needsFullTaxonomy=\$\('#establishment-select'\)\?\.value!=='all'/);
  assert.match(app, /map\(s=>query\?compactSearchRow\(s,matchedGroups\):speciesRow\(s\)\)/);
  assert.match(app, /loadSpeciesDetails\(data,\[Number\(id\)\]/);
  assert.match(app, /lookupHigherTaxa\(query,\{signal:controller\.signal\}\)/);
});

test('a direct name match does not hide other members of a matching group', async () => {
  const { matchingSpeciesWithGroups } = await import('../src/species-search.js');
  const rows = [
    { id: 1, commonName: 'Orchid bee', taxon: { ancestor_ids: [10] } },
    { id: 2, commonName: 'Other bee', taxon: { ancestor_ids: [10] } },
    { id: 3, commonName: 'Other insect', taxon: { ancestor_ids: [20] } }
  ];
  assert.deepEqual(matchingSpeciesWithGroups(rows, 'orchid', [{ id: 10 }]).map(x => x.id), [1, 2]);
});

test('unrelated autocomplete groups do not broaden a search', () => {
  assert.deepEqual(selectTaxonomicGroups([{ id: 1, rank: 'family', name: 'Rosaceae' }], 'orchids'), []);
});
