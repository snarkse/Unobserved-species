/* Twin Cities Unobserved Species Search — Speculative category
 * plumbing (Stage 2B.1)
 *
 * The Speculative category is the second, independent occurrence-
 * qualification pathway of Stage 2B: species with fewer than three
 * Research Grade iNaturalist observations in the configured area that
 * credible independent evidence supports as potentially occurring
 * there. Stage 2B.1 builds ONLY the category plumbing - the tab, its
 * view, and the cross-category Targets resolution. No species is
 * qualified into the category in this milestone: the provider below
 * returns an empty set, and the view renders its explanatory empty
 * state. Population (GBIF evidence, qualification classes, evidence
 * pills and pages) arrives in later Stage 2B milestones, which will
 * feed this same provider interface.
 *
 * A Speculative species record, as later milestones will supply it
 * and as test fixtures supply it now:
 *   { speciesKey,            // canonical key ('inat:<id>' or 'gbif:<key>')
 *     commonName, scientificName,
 *     inatRgCount,           // 0, 1, or 2 - never 3+ (that is the pool)
 *     evidenceClass,         // 'A' | 'B' | null (C never qualifies)
 *     county }               // a county with assigned evidence, or null
 *
 * Pure presentation/model helpers: no DOM writes, no storage, no
 * network. Rendering produces the same species-row markup family as
 * the Unobserved list, with the species' Speculative identity carried
 * on the row - the identity a target keeps when it is starred into
 * Targets (see src/targets.js).
 */

const safe = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Keep the cross-category Targets search aligned with the existing
// Unobserved search fields, even though Stage 2B.1's production provider
// is empty. Speculative records do not carry the pool's taxonomy ancestors.
export function passesSpeculativeSearch(record, query) {
  if (!query?.trim()) return true;
  const q = query.trim().toLocaleLowerCase();
  return [record.commonName, record.scientificName]
    .filter(Boolean).some(value => String(value).toLocaleLowerCase().includes(q));
}

// The qualified Speculative species for the active profile. Stage
// 2B.1: deliberately empty - the category is plumbing only, and no
// qualification has been performed or should be implied.
export function speculativeSpecies() {
  return [];
}

// The same set keyed by speciesKey - the lookup cross-category
// Targets resolution consumes (src/targets.js resolveTargetRows).
export function speculativeByKey() {
  return new Map(speculativeSpecies().map(r => [r.speciesKey, r]));
}

// The empty state the Speculative view presents in this milestone:
// the category exists, its meaning is stated, and its population is
// honestly described as in development - no species is listed and
// none is implied.
export function speculativeEmptyStateHtml() {
  return `<div class="empty-state"><h3>Speculative species are on the way</h3><p>This list will hold species recorded in the search area on independent occurrence evidence - museum specimens, published records, and vetted surveys - that have fewer than three Research Grade iNaturalist observations here and that the observer has not personally observed anywhere. That evidence is being developed in a later stage of this project, so no species is listed yet.</p></div>`;
}

// One Speculative species row, in the species-list row family, with
// the Speculative identity pill and - when the record carries them -
// its iNaturalist RG count and evidence county. `starred` reflects
// Target membership only; it never alters the record. The star button
// carries the speciesKey (not a bare id), so a Speculative target is
// stored namespaced and keeps its origin (src/targets.js).
export function speculativeRowHtml(record, { starred = false } = {}) {
  const pills = ['<span class="pill speculative-pill">Speculative</span>'];
  if (record.inatRgCount != null) pills.push(`<span class="pill count-pill">${record.inatRgCount} iNat RG in the area</span>`);
  if (record.county) pills.push(`<span class="pill count-pill">${safe(record.county)}</span>`);
  return `<article class="species-row speculative-row">
    <div class="species-photo speculative-icon" aria-hidden="true">◎</div>
    <div class="row-main"><span class="species-name">${safe(record.commonName || record.scientificName || '')}</span><div class="species-scientific">${safe(record.scientificName || '')}</div>
      <div class="species-meta">${pills.join('')}</div>
    </div><div class="row-right"><button class="star-button ${starred ? 'starred' : ''}" data-star-key="${safe(record.speciesKey)}" data-star-origin="speculative" aria-label="${starred ? 'Remove target' : 'Add target'}">${starred ? '★' : '☆'}</button></div>
  </article>`;
}
