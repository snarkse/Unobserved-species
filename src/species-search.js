// One name/taxonomy matcher shared by every species list. Records may be
// pool rows, occurrence-backed previews, or iNaturalist recent-find rows.
function taxonNames(value) {
  const taxon = value?.taxon || value;
  const ancestors = value?.ancestorsSearch || (taxon?.ancestors || []).flatMap(a => [a.name, a.preferred_common_name]);
  return [
    value?.commonName, value?.scientificName,
    taxon?.preferred_common_name, taxon?.name,
    ...ancestors,
  ].filter(Boolean);
}

export function passesSpeciesSearch(record, query) {
  const term = String(query ?? '').trim().toLocaleLowerCase();
  if (!term) return true;
  return taxonNames(record).some(name => String(name).toLocaleLowerCase().includes(term));
}

// A compact result can show useful placement without waiting for the full
// taxon detail request. Pool records already carry the lightweight ancestry
// returned with the regional species counts.
export function speciesTaxonomyLabel(record) {
  const taxon = record?.taxon || record;
  const ancestors = Array.isArray(taxon?.ancestors) ? taxon.ancestors : [];
  const usefulRanks = new Set(['family', 'order', 'class', 'phylum', 'kingdom']);
  const ranked = ancestors.filter(item => usefulRanks.has(String(item.rank || '').toLowerCase()));
  const selected = ranked.length
    ? ranked.slice(-2).reverse()
    : ancestors.slice(-2).reverse();
  const names = selected.map(item => item.preferred_common_name || item.name).filter(Boolean);
  if (!names.length) {
    const searchable = record?.ancestorsSearch || [];
    return searchable.slice(-2).reverse().join(' · ');
  }
  return [...new Set(names)].join(' · ');
}

const TAXONOMIC_GROUP_RANKS = new Set([
  'kingdom', 'phylum', 'subphylum', 'class', 'subclass', 'order', 'suborder',
  'infraorder', 'superfamily', 'family', 'subfamily', 'tribe', 'subtribe',
  'genus', 'subgenus'
]);
function normalizedTaxonName(value) {
  return String(value || '').normalize('NFKD').replace(/[’‘]/g, "'").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Prefer an exact higher-rank name, then a prefix match. Species-level results are omitted:
// those are already matched directly from the local pool.
export function selectTaxonomicGroups(taxa, query) {
  const term = normalizedTaxonName(query);
  if (!term) return [];
  const groups = (Array.isArray(taxa) ? taxa : [])
    .filter(taxon => Number(taxon?.id) > 0 && TAXONOMIC_GROUP_RANKS.has(String(taxon?.rank || '').toLowerCase()));
  const names = taxon => [taxon.name, taxon.preferred_common_name, taxon.common_name].map(normalizedTaxonName).filter(Boolean);
  const exact = groups.filter(taxon => names(taxon).includes(term));
  if (exact.length) return exact.slice(0, 10);
  const prefix = groups.filter(taxon => names(taxon).some(name => name.startsWith(term)));
  return prefix.slice(0, 10);
}

export function speciesMatchesTaxonomicGroups(species, groups) {
  const ids = new Set((Array.isArray(groups) ? groups : []).map(taxon => Number(taxon.id)).filter(id => id > 0));
  const ancestors = species?.taxon?.ancestor_ids || species?.ancestor_ids || [];
  if (ancestors.some(id => ids.has(Number(id)))) return true;
  const names = new Set((Array.isArray(species?.ancestorsSearch) ? species.ancestorsSearch : []).map(normalizedTaxonName));
  return (Array.isArray(groups) ? groups : []).some(taxon => [taxon.name, taxon.preferred_common_name, taxon.common_name]
    .filter(Boolean).some(name => names.has(normalizedTaxonName(name))));
}

// A local name match must not hide other members of a resolved group.
export function matchingSpeciesWithGroups(species, query, groups = []) {
  return species.filter(row => passesSpeciesSearch(row, query) ||
    (groups.length > 0 && speciesMatchesTaxonomicGroups(row, groups)));
}

export function matchingTaxonomicGroupLabel(species, groups) {
  const ancestors = new Set((species?.taxon?.ancestor_ids || species?.ancestor_ids || []).map(Number));
  const match = (Array.isArray(groups) ? groups : []).find(taxon => ancestors.has(Number(taxon.id)));
  if (!match) return '';
  const name = match.name || match.preferred_common_name || match.common_name;
  return name ? `${match.rank ? `${match.rank[0].toUpperCase()}${match.rank.slice(1)} · ` : ''}${name}` : '';
}
