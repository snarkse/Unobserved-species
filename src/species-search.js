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

