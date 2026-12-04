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
