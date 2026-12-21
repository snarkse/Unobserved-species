import { refreshData, readCache, loadSpeciesDetails, lookupHigherTaxa, currentMonthName, applyAreaMode, passesSearch, poolDiagnostics, parseMouChecklistHtml, CACHE_MAX_AGE, CACHE_KEY, CHECKPOINT_KEY, initializeInstallation, ensureLayoutConfig, readFindCache, writeFindCache } from './data.js';
import { isFeatureEnabled } from './layout.js';
import { shellEntries, applyShellEntries, resolveOpen, applyActivation, existingViewIds } from './shell.js';
import { createFeatureRegistry, buildFeatureContext, missingDependencies } from './features.js';
import { ONBOARDING_STEPS, weatherContextForProfile } from './profiles.js';
import { createSeasonalTheme } from './seasonal-theme.js';
import { buildGeoMapModel, geoMapCardHtml, geoMapPlaceholderHtml } from './geo-map.js';
import { formatAnchorTime } from './weather-pills.js';
import { buildWeatherOutlook } from './weather-outlook.js';
import { parseTargets, serializeTargets, toggleTarget, inatTargetIds, resolveTargetRows, inatSpeciesKey } from './targets.js';
import { speculativeSpecies, speculativeByKey, speculativeEmptyStateHtml, speculativeRowHtml, passesSpeculativeSearch } from './speculative.js';
import { weatherIllustration } from './weather-illustration.js';
import { buildModeLists, buildExploratoryAlternative, buildSupportingEvidence, evaluateCandidate, fetchWeather, rankingCacheKey, isRankingCacheFresh, buildRankingCache, selectSpotlightIndex, advanceSpotlight, habitatDirective, siteEvidence, fieldTechnique } from './find-a-species.js';
import { speciesTaxonomyLabel, selectTaxonomicGroups, matchingSpeciesWithGroups, matchingTaxonomicGroupLabel } from './species-search.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
let config, colors, mou, mouStatusMap = {}, data = null, page = 1, activeFeatureId = 'unobserved-species', toastTimer;
const listLocationScope = { recent: 'location', targets: 'location' };
let profileDataById = new Map();
let listDetailsPromise = null;
const detailPromises = new Map();
const taxonomySearchResults = new Map();
let taxonomySearchPendingKey = '', taxonomySearchErrorKey = '', taxonomySearchController = null, taxonomySearchTimer = null, taxonomySearchSequence = 0;
let recentTaxonomyPromise = null;
let targetDetailsPromise = null;
// The species list's page size (Phase 2): chosen through the list
// heading's selector (10 / 20 / 50 / 100), held in memory only - it
// persists across page navigation within the session and is never
// written to storage. Changing it resets pagination to page one.
let pageSize = 20;
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
// The last tab-surface feature activated: page (pill) activations do
// not replace it, so returning from a page (Back) restores the tab
// the user was on, with its views and dashboard, exactly as it was.
let lastTabFeatureId = 'unobserved-species';
// The surface of the currently active feature ('tab' or 'pill'), set
// by the one activation path; the Home dashboard region is presented
// exactly when a tab-surface feature is active.
let activeSurface = 'tab';
const targetsKey = 'tcus-targets-v1';
// Cross-category Targets (Stage 2B.1): the stored array is parsed by
// src/targets.js into entries carrying each target's speciesKey, its
// origin category (Unobserved or Speculative), and its original
// stored form - Stage 2A's bare numeric ids are interpreted as
// Unobserved-origin and are never rewritten (see src/targets.js).
// `targets` remains the numeric iNaturalist-id view of those entries:
// it is what the pool rows, the shared list filter, and the Find
// module's target flags have always read, with unchanged semantics.
let targetEntries = parseTargets(JSON.parse(localStorage.getItem(targetsKey) || '[]'));
let targets = inatTargetIds(targetEntries);
function persistTargets(){
  localStorage.setItem(targetsKey, JSON.stringify(serializeTargets(targetEntries)));
  targets = inatTargetIds(targetEntries);
}
let lastSyncError = '';
let syncInFlight = false;
let backgroundRefreshTimer = null;
let lastBackgroundRefreshAttemptAt = 0;
let sessionState = null;
let profileRegistry = null;
let layoutConfig = null;
let featureRegistry = null;
let installationBlank = false;
let blankInstallation = null;
let seasonalTheme = null;
let zoomers = [];

const safe = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// === pure-helpers:start ===
// Six-season ecological reckoning tuned to Minnesota and the Twin Cities
// (season windows per Minnesota Seasons): the year is read by local
// ecological transitions, not by calendar quarters. Hibernal runs from
// December 1 to March 1, so late November is Late Autumnal with Hibernal
// around the corner.
const ECO_SEASONS = [
  { name: 'Prevernal', start: [3, 1], color: '#b5c99a', note: 'pre-spring thaw' },
  { name: 'Vernal', start: [5, 1], color: '#58a05c', note: 'spring flush' },
  { name: 'Estival', start: [6, 15], color: '#2e7d4f', note: 'high summer' },
  { name: 'Serotinal', start: [8, 15], color: '#d9a441', note: 'late summer' },
  { name: 'Autumnal', start: [9, 15], color: '#c96f2e', note: 'fall transition' },
  { name: 'Hibernal', start: [12, 1], color: '#6fb7e8', note: 'winter dormancy' },
];
function chicagoToday(now = new Date()){
  const parts = new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(now);
  const get = t => Number(parts.find(p => p.type === t).value);
  return { y: get('year'), m: get('month'), d: get('day') };
}
function ecologicalSeason(now = new Date()){
  const { y, m, d } = chicagoToday(now);
  const today = Date.UTC(y, m - 1, d);
  const starts = [];
  for (const yy of [y - 1, y, y + 1]) for (const s of ECO_SEASONS) starts.push({ season: s, at: Date.UTC(yy, s.start[0] - 1, s.start[1]) });
  starts.sort((a, b) => a.at - b.at);
  let idx = starts.findIndex(x => x.at > today) - 1;
  if (idx < 0) idx = 0;
  const cur = starts[idx], nxt = starts[idx + 1];
  const durationDays = (nxt.at - cur.at) / 86400000;
  const elapsedDays = (today - cur.at) / 86400000;
  const fraction = elapsedDays / durationDays;
  const phase = fraction < 1 / 3 ? 'Early' : fraction < 2 / 3 ? 'Mid' : 'Late';
  return { season: cur.season, next: nxt.season, nextAt: nxt.at, phase, fraction, daysToNext: Math.round((nxt.at - today) / 86400000), today: { y, m, d } };
}
function monthDayLabel(ms){ return new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',timeZone:'UTC'}).format(new Date(ms)); }
// Abbreviated month-day for the season wheel's centre ("Nov 15"):
// three-letter month, day number, no ordinal suffix, no year.
function monthDayShortLabel(ms){ return new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(ms)); }
function weatherText(code){
  const map = {0:'Clear sky',1:'Mainly clear',2:'Partly cloudy',3:'Overcast',45:'Fog',48:'Rime fog',51:'Light drizzle',53:'Drizzle',55:'Dense drizzle',56:'Freezing drizzle',57:'Freezing drizzle',61:'Light rain',63:'Rain',65:'Heavy rain',66:'Freezing rain',67:'Freezing rain',71:'Light snow',73:'Snow',75:'Heavy snow',77:'Snow grains',80:'Light showers',81:'Showers',82:'Violent showers',85:'Snow showers',86:'Snow showers',95:'Thunderstorm',96:'Thunderstorm with hail',99:'Thunderstorm with hail'};
  return map[code] || 'Conditions unknown';
}
// Condensed pagination: first, last, and the current page's neighbours,
// with ellipses for the gaps, so hundreds of pages never overflow the row.
function paginationItems(page, pages){
  if (pages <= 7) return Array.from({length: pages}, (_, i) => i + 1);
  const keep = [...new Set([1, pages, page - 1, page, page + 1])].filter(n => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out = [];
  keep.forEach((n, i) => { if (i && n - keep[i - 1] > 1) out.push('…'); out.push(n); });
  return out;
}
// === pure-helpers:end ===
const dateLabel = s => s ? new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'America/Chicago'}).format(new Date(`${s}T12:00:00`)) : 'Not available';
function notify(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),2800)}
function syncState(isFresh, syncing=false){const b=$('#sync-button');b.classList.toggle('up-to-date',!!isFresh&&!syncing);b.classList.toggle('sync-needed',!isFresh||syncing);b.disabled=syncing;b.textContent=syncing?'↻ Syncing…':isFresh?'✓ Up to date':'↻ Sync now'}
function setSyncMeta(text){const m=$('#sync-meta');if(m)m.textContent=text;const s=$('#pills-summary-text');if(s)s.textContent=text}
function lastSynced(){if(data?.partial){setSyncMeta(`Gathering species · ${data.partial.completedCounties} of ${data.partial.totalCounties} counties ready`);syncState(false,true);return}if(!data?.refreshedAt){setSyncMeta(lastSyncError||'Not yet synced');syncState(false);return}const d=new Date(data.refreshedAt);const age=Date.now()-d.getTime();setSyncMeta(`Last synced ${new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short'}).format(d)}${age>CACHE_MAX_AGE?' · refresh needed':''}${lastSyncError?` · ${lastSyncError}`:''}`);syncState(age<=CACHE_MAX_AGE)}
function updateHeader(){const count=data?.pool?.length ?? '—';$('#pool-count').textContent=typeof count==='number'?count.toLocaleString('en-US'):count;$('#target-count').textContent=targetEntries.length;$('#month-label').textContent=`Seen in Current Month? (${data?.monthName || currentMonthName()})`;lastSynced()}
function countyColor(key){return colors[key] || {hex:'#596b75',pill_text:'#fff',color_name:'County'}}
function topPills(s){return `<span class="county-segments" aria-label="Top county: ${safe(s.topCounties.join(', '))}">${s.topCounties.map(k=>{const c=countyColor(k);return `<span style="background:${c.hex};color:${c.pill_text}">${safe(k.replace(/, (MN|WI)$/,''))}</span>`}).join('')}</span>`}
function speciesRow(s, opts={}){
  const starred=targets.has(s.id); const recent=s.lastObservedAt && (Date.now()-new Date(`${s.lastObservedAt}T23:59:59Z`).getTime())<=45*86400000;
  const intro=s.introduced?'<span class="pill introduced-pill" title="Introduced or invasive species" aria-label="Introduced or invasive species">!</span>':'';
  const rarity=s.mouStatus?`<span class="pill rarity-pill">MOU · ${safe(s.mouStatus)}</span>`:'';
  const recentPill=recent?`<span class="pill recent-pill">within 45 days · ${dateLabel(s.lastObservedAt)}</span>`:'';
  return `<article class="species-row ${opts.highlight?'recent-highlight':''}">
    <img class="species-photo" src="${safe(s.photo||'') || 'images/county-pills-on-blue.png'}" alt="" loading="lazy" onerror="this.src='images/county-pills-on-blue.png'">
    <div class="row-main"><button class="species-name plain-name" data-detail="${s.id}">${safe(s.commonName)}</button><div class="species-scientific">${safe(s.scientificName)}</div>
      <div class="species-meta"><span class="pill count-pill">${s.areaCount.toLocaleString()} ${activeFeatureId==='saved-targets'?(listLocationScope.targets==='global'?'Research Grade obs. across configured locations':'Research Grade obs. in this location'):$('#county-select')?.value==='all'?(data?.partial?'Research Grade obs. in completed counties':'Research Grade obs. in the 35 counties'):`Research Grade obs. in ${safe($('#county-select').value)}`}</span>${topPills(s)}${intro}${rarity}${recentPill}</div>
    </div><div class="row-right">${opts.date?`<span class="recent-date">${dateLabel(opts.date)}</span>`:''}<button class="star-button ${starred?'starred':''}" data-star="${s.id}" aria-label="${starred?'Remove target':'Add target'}">${starred?'★':'☆'}</button></div>
  </article>`;
}
function speciesPreviewRow(species){
  return `<article class="species-preview-row" aria-busy="true"><svg class="species-preview-icon" aria-hidden="true"><use href="assets/taxon-icons.svg#${taxonPreviewIcon(species)}"></use></svg><div class="species-preview-copy"><strong>${safe(species.commonName||species.scientificName||'Species')}</strong><span>${safe(species.scientificName||'Scientific name loading')}</span></div><span class="species-preview-status"><span class="preview-loader" aria-hidden="true"></span>Details loading</span></article>`;
}
function compactSearchRow(species, groups=[]){
  const taxonomy=speciesTaxonomyLabel(species)||matchingTaxonomicGroupLabel(species,groups);
  const target=targets.has(species.id);
  return `<article class="species-preview-row compact-search-row"><svg class="species-preview-icon" aria-hidden="true"><use href="assets/taxon-icons.svg#${taxonPreviewIcon(species)}"></use></svg><div class="species-preview-copy"><button class="species-name plain-name" data-detail="${species.id}" aria-label="Open details for ${safe(species.commonName||species.scientificName)}">${safe(species.commonName||species.scientificName)}</button><span>${safe(species.scientificName||'Scientific name unavailable')}</span>${taxonomy?`<small class="species-preview-taxonomy">${safe(taxonomy)}</small>`:''}</div><span class="species-preview-status"><span class="pill count-pill">${Number(species.areaCount||0).toLocaleString()} in area</span><button class="star-button ${target?'starred':''}" data-star="${species.id}" aria-label="${target?'Remove target':'Add target'}">${target?'★':'☆'}</button></span></article>`;
}
function taxonPreviewIcon(species){
  const taxon=species.taxon||{};
  const names=[taxon.name,...(taxon.ancestors||[]).map(ancestor=>ancestor.name),...(species.ancestorsSearch||[])].filter(Boolean).join(' ').toLowerCase();
  const iconic=String(taxon.iconic_taxon_name||'').toLowerCase();
  if(iconic==='aves'||species.category==='Birds')return 'bird';
  if(iconic==='amphibia'||species.category==='Amphibians')return 'amphibian';
  if(iconic==='reptilia'||species.category==='Reptiles')return 'reptile';
  if(iconic==='mammalia'||species.category==='Mammals')return 'mammal';
  if(['actinopterygii','chondrichthyes','myxini','petromyzontida','sarcopterygii'].includes(iconic)||/\bfish\b/.test(names)||species.category==='Fish')return 'fish';
  if(iconic==='mollusca'||/mollusc/.test(names))return 'mollusc';
  if(iconic==='arachnida'||iconic==='crustacea'||iconic==='chelicerata')return 'arthropod';
  if(['insecta','hexapoda','myriapoda'].includes(iconic))return 'hexapod';
  if(iconic==='plantae'||iconic==='chromista')return 'plant';
  if(species.category==='Lichens'||['protozoa','bacteria','archaea'].includes(iconic)||/lichen|protozoa|bacteria|archaea/.test(names))return 'lichen-microbe';
  if(iconic==='fungi')return 'fungi';
  if(iconic==='animalia'&&Number(taxon.observations_count)>1000&&!/chordata|arthropoda/.test(names))return 'mollusc';
  return 'unknown';
}
function selectedSpecies(){
  if(!data)return [];
  const isTargets=activeFeatureId==='saved-targets';
  const view=isTargets
    ? mergeProfileSpecies(listLocationScope.targets==='global'?[...profileDataById.values()]:[data])
    : applyAreaMode(data.pool,$('#county-select').value);
  const query=isTargets?$('#target-search').value:$('#search').value;
  const category=$('#category-select').value, establishment=$('#establishment-select').value, rarity=$('#rarity-select').value, month=$('#month-filter').checked;
  const taxonomyKey=String(query||'').normalize('NFKD').toLocaleLowerCase().trim();
  const matchedGroups=taxonomySearchResults.get(taxonomyKey);
  let list=matchingSpeciesWithGroups(view,query,matchedGroups||[]);
  if(isTargets)list=list.filter(s=>targets.has(s.id));
  if(category!=='all')list=list.filter(s=>s.category===category);
  if(establishment==='native')list=list.filter(s=>String(s.establishment||'').toLowerCase()==='native');
  if(establishment==='introduced')list=list.filter(s=>s.introduced);
  if(rarity!=='all')list=list.filter(s=>s.category==='Birds'&&s.mouStatus===rarity);
  if(month&&!isTargets){const key=$('#county-select').value;list=list.filter(s=>key==='all'?Object.values(s.monthCounts||{}).some(n=>n>0):(s.monthCounts?.[key]||0)>0)}
  if($('#sort-select').value==='name')list.sort((a,b)=>a.commonName.localeCompare(b.commonName));else list.sort((a,b)=>b.areaCount-a.areaCount);
  return list;
}
function mergeProfileSpecies(snapshots){
  const merged=new Map();
  for(const snapshot of snapshots){for(const species of snapshot?.pool||[]){
    let row=merged.get(species.id);
    if(!row){row={...species,countyCounts:{},monthCounts:{},profileIds:[]};merged.set(species.id,row)}
    const profileId=snapshot.profileId||snapshot.geographicProfileId||null;if(profileId&&!row.profileIds.includes(profileId))row.profileIds.push(profileId);
    for(const [county,count] of Object.entries(species.countyCounts||{}))row.countyCounts[county]=Math.max(row.countyCounts[county]||0,Number(count)||0);
    for(const [county,count] of Object.entries(species.monthCounts||{}))row.monthCounts[county]=Math.max(row.monthCounts[county]||0,Number(count)||0);
    const topCount=Math.max(0,...Object.values(row.countyCounts));
    row.topCounties=Object.entries(row.countyCounts).filter(([,count])=>count===topCount).map(([county])=>county);
    row.areaCount=Object.values(row.countyCounts).reduce((sum,count)=>sum+count,0);
  }}
  return [...merged.values()];
}
function startTaxonomySearch(query){
  const key=String(query||'').normalize('NFKD').toLocaleLowerCase().trim();
  if(key.length<3||taxonomySearchResults.has(key)||taxonomySearchPendingKey===key||taxonomySearchErrorKey===key)return;
  clearTimeout(taxonomySearchTimer);taxonomySearchController?.abort();
  const sequence=++taxonomySearchSequence;taxonomySearchPendingKey=key;taxonomySearchErrorKey='';
  taxonomySearchTimer=setTimeout(async()=>{
    const controller=new AbortController();taxonomySearchController=controller;
    try{
      const taxa=await lookupHigherTaxa(query,{signal:controller.signal});
      if(sequence!==taxonomySearchSequence)return;
      taxonomySearchResults.set(key,selectTaxonomicGroups(taxa,query));
      taxonomySearchPendingKey='';taxonomySearchController=null;renderList();
    }catch(error){
      if(sequence!==taxonomySearchSequence||controller.signal.aborted)return;
      console.warn('Could not resolve higher taxonomic search',error);
      taxonomySearchPendingKey='';taxonomySearchErrorKey=key;taxonomySearchController=null;renderList();
    }
  },250);
}
function renderList(){
  const started=performance.now();
  try{return renderListContents()}finally{
    const elapsed=performance.now()-started, node=$('#sync-performance'), p=data?.diagnostics?.syncPerformance;
    if(node&&p){const requests=Object.values(p.requestsByPath||{}).reduce((a,b)=>a+b,0);
      node.hidden=false;node.textContent='Last refresh: '+p.mode+' · '+(p.elapsedBeforeSaveMs/1000).toFixed(1)+' s before saving · '+(p.firstUsableMs===0?'cached rows available at start':'first rows '+(p.firstUsableMs/1000).toFixed(1)+' s')+' · '+requests+' iNaturalist requests · '+(p.estimatedCacheBytes/1048576).toFixed(1)+' MB estimated · list update '+elapsed.toFixed(1)+' ms';}
  }
}
function renderListContents(){
  const partialNotice=$('#partial-list-status');
  if(partialNotice){partialNotice.hidden=!data?.partial;partialNotice.textContent=data?.partial?`Partial results · ${data.partial.completedCounties} of ${data.partial.totalCounties} counties ready. Counts and rankings will change as sync continues.`:''}
  if(!data)return;
  const query=activeFeatureId==='saved-targets'?($('#target-search')?.value?.trim()||''):($('#search')?.value?.trim()||'');
  const taxonomyKey=String(query||'').normalize('NFKD').toLocaleLowerCase().trim();
  if(taxonomySearchPendingKey&&taxonomySearchPendingKey!==taxonomyKey){clearTimeout(taxonomySearchTimer);taxonomySearchController?.abort();taxonomySearchController=null;taxonomySearchPendingKey='';taxonomySearchSequence++}
  let list=selectedSpecies();
  const exactSpeciesMatch=list.some(s=>[s.commonName,s.scientificName].some(name=>String(name||'').normalize('NFKD').toLocaleLowerCase().trim()===taxonomyKey));
  if(query&&!exactSpeciesMatch&&taxonomyKey.length>=3&&!taxonomySearchResults.has(taxonomyKey)&&taxonomySearchErrorKey!==taxonomyKey)startTaxonomySearch(query);
  const total=list.length;const pages=Math.max(1,Math.ceil(total/pageSize));page=Math.min(page,pages);
  const start=(page-1)*pageSize;$('#result-count').textContent=`${total.toLocaleString()} species${total!==1?'':' '} · page ${page} of ${pages}`;
  $('#list-title').textContent=activeFeatureId==='saved-targets'?'Saved targets':'Unobserved species';
  const needsFullTaxonomy=$('#establishment-select')?.value!=='all';
  const idsToLoad=activeFeatureId==='saved-targets'?[]:needsFullTaxonomy
    ?data.pool.filter(species=>!species.detailLoaded).map(species=>species.id)
    :query?[]:list.slice(start,start+pageSize).filter(species=>!species.detailLoaded).map(species=>species.id);
  if(idsToLoad.length){
    const pageRows=query?[]:list.slice(start,start+pageSize);
    $('#species-list').innerHTML=query
      ?`<div class="empty-state detail-loading" role="status" aria-live="polite"><div class="loader"></div><h3>Searching species taxonomy</h3><p>Checking scientific names and higher taxonomic groups across the species pool.</p></div>`
      :page>1
        ?`<div class="species-preview-note" role="status" aria-live="polite"><div class="loader"></div><span>Temporary species preview · loading full details for this page</span></div>${pageRows.map(speciesPreviewRow).join('')}`
        :`<div class="empty-state detail-loading" role="status" aria-live="polite"><div class="loader"></div><h3>Preparing the first page</h3><p>Loading full information for the visible species.</p></div>`;
    if(!listDetailsPromise){
      listDetailsPromise=loadSpeciesDetails(data,idsToLoad,{onProgress:p=>setSyncMeta(`${query?'Taxonomy search':'Species details'}: ${p.loaded.toLocaleString()} / ${p.total.toLocaleString()}`)})
        .then(updated=>{data=updated;const profile=activeGeoProfile();if(profile)profileDataById.set(profile.id,data);listDetailsPromise=null;renderList();if(!listDetailsPromise)lastSynced()})
        .catch(error=>{console.warn('Could not load full species details',error);listDetailsPromise=null;$('#species-list').innerHTML='<div class="empty-state" role="alert"><h3>Species details could not be loaded</h3><p>The saved species list is still available. Try again when the connection is available.</p><button class="header-pill" type="button" data-retry-species-details>Try again</button></div>';setSyncMeta(`Species details unavailable: ${error?.message||error}`)});
    }
    $('#pagination').innerHTML=pages>1?`<button data-page="prev" ${page===1?'disabled':''} aria-label="Previous page">‹ Prev</button>${paginationItems(page,pages).map(n=>n==='…'?'<span class="page-ellipsis" aria-hidden="true">…</span>':`<button data-page="${n}" class="${page===n?'active':''}">${n}</button>`).join('')}<button data-page="next" ${page===pages?'disabled':''} aria-label="Next page">Next ›</button>`:'';
    return;
  }
  if(query&&!total&&taxonomySearchPendingKey===taxonomyKey){$('#species-list').innerHTML='<div class="empty-state detail-loading" role="status" aria-live="polite"><div class="loader"></div><h3>Checking higher taxonomic groups</h3><p>Looking up the group name, then matching its taxon ID against the saved species list.</p></div>';return}
  if(query&&!total&&taxonomySearchErrorKey===taxonomyKey){$('#species-list').innerHTML='<div class="empty-state" role="alert"><h3>Group search could not be completed</h3><p>Your saved species list is available. Check the connection and try again.</p><button class="header-pill" type="button" data-retry-taxonomy-search>Try again</button></div>';return}
  const matchedGroups=taxonomySearchResults.get(taxonomyKey)||[];
  $('#species-list').innerHTML=total?list.slice(start,start+pageSize).map(s=>query?compactSearchRow(s,matchedGroups):speciesRow(s)).join(''):`<div class="empty-state"><h3>${activeFeatureId==='saved-targets'?'No saved targets yet':'No species match these filters'}</h3><p>${activeFeatureId==='saved-targets'?'Star species in the Unobserved list to save them here.':'Try widening the area or clearing a filter.'}</p></div>`;
  $('#pagination').innerHTML=pages>1?`<button data-page="prev" ${page===1?'disabled':''} aria-label="Previous page">‹ Prev</button>${paginationItems(page,pages).map(n=>n==='…'?'<span class="page-ellipsis" aria-hidden="true">…</span>':`<button data-page="${n}" class="${page===n?'active':''}">${n}</button>`).join('')}<button data-page="next" ${page===pages?'disabled':''} aria-label="Next page">Next ›</button>`:'';
  updateHeader();
}
function mergedRecentFinds(){
  const groups=new Map();
  for(const snapshot of profileDataById.values())for(const find of snapshot?.recentFinds||[]){
    const key=`${find.sourceTaxonId||find.taxonId||find.key}`;let row=groups.get(key);
    if(!row){row={...find,locations:[]};groups.set(key,row)}
    row.locations.push(...(find.locations||[]));
    if(find.firstObserved&&(!row.firstObserved||find.firstObserved<row.firstObserved))Object.assign(row,{...find,locations:row.locations});
  }
  return [...groups.values()];
}
function recentFindCountyLabel(find){
  const profile=activeGeoProfile();
  const activeIds=new Set((profile?.counties||[]).map(county=>Number(county.place_id)).filter(Number.isFinite));
  const activeId=profile?.id;
  const relevant=listLocationScope.recent==='global'?(find.locations||[]):(find.locations||[]).filter(location=>location.profileId===activeId&&activeIds.has(Number(location.placeId)));
  const counties=[...new Set(relevant.map(location=>location.countyKey).filter(Boolean))];
  if(!counties.length)return find.county||'County unavailable';
  if(counties.length===1)return counties[0];
  if(counties.length<=3)return counties.join(' · ');
  const areas=new Set(relevant.map(location=>location.profileId).filter(Boolean));
  return listLocationScope.recent==='global'?`${counties.length} counties · ${areas.size} areas`:`${counties.length} counties`;
}
function loadRecentTaxonomyDetails(findRows){
  if(recentTaxonomyPromise)return recentTaxonomyPromise;
  const ids=[...new Set(findRows.map(find=>Number(find.taxonId||find.taxon?.id)).filter(id=>Number.isInteger(id)&&id>0))];
  const pool=ids.map(id=>{const find=findRows.find(item=>Number(item.taxonId||item.taxon?.id)===id);return {id,taxon:find?.taxon,commonName:find?.taxon?.preferred_common_name,scientificName:find?.taxon?.name,detailLoaded:false}});
  recentTaxonomyPromise=loadSpeciesDetails({pool},ids,{onProgress:p=>setSyncMeta(`Recently Found taxonomy: ${p.loaded.toLocaleString()} / ${p.total.toLocaleString()}`)})
    .then(updated=>{
      const details=new Map(updated.pool.map(species=>[Number(species.id),species.taxon]));
      const apply=snapshot=>{snapshot.recentFinds=(snapshot.recentFinds||[]).map(find=>{const taxon=details.get(Number(find.taxonId||find.taxon?.id));return taxon?{...find,taxon,taxonDetailLoaded:true}:find})};
      for(const snapshot of profileDataById.values())apply(snapshot);
      if(data)apply(data);
      recentTaxonomyPromise=null;renderRecent();lastSynced();
    })
    .catch(error=>{console.warn('Could not load Recently Found taxonomy',error);recentTaxonomyPromise=null;$('#recent-list').innerHTML='<div class="empty-state" role="alert"><h3>Taxonomy search is unavailable</h3><p>Try again when the connection is available.</p><button class="header-pill" type="button" data-retry-recent-taxonomy>Try again</button></div>';setSyncMeta(`Recently Found taxonomy unavailable: ${error?.message||error}`)});
  return recentTaxonomyPromise;
}
function renderRecent(){if(data?.partial){$('#recent-list').innerHTML='<div class="empty-state"><h3>Preparing recent finds</h3><p>Recently Found will be available when the first sync finishes.</p></div>';return}const all=listLocationScope.recent==='global'?mergedRecentFinds():(data?.recentFinds||[]);const query=$('#recent-search')?.value||'';const profile=activeGeoProfile();const activePlaceIds=new Set((profile?.counties||[]).map(county=>Number(county.place_id)).filter(Number.isFinite));const scoped=listLocationScope.recent==='global'?all:all.filter(f=>(f.locations||[]).some(loc=>loc.profileId===profile?.id&&activePlaceIds.has(Number(loc.placeId))));const missingTaxonomy=query?scoped.filter(find=>!find.taxonDetailLoaded):[];if(missingTaxonomy.length){$('#recent-list').innerHTML='<div class="empty-state" role="status" aria-live="polite"><div class="loader"></div><h3>Searching species taxonomy</h3><p>Checking common names, scientific names, and higher groups.</p></div>';loadRecentTaxonomyDetails(missingTaxonomy);return}const list=scoped.filter(f=>passesSearch({commonName:f.taxon?.preferred_common_name,scientificName:f.taxon?.name,taxon:f.taxon},query));updateScopeStatus('recent');$('#recent-list').innerHTML=list.length?list.map((f,i)=>`<article class="species-row ${i===0?'recent-highlight':''}"><div class="species-photo recent-icon">${i===0?'✦':'•'}</div><div class="row-main"><a class="species-name detail-link" href="${safe(f.observationUrl)}" target="_blank" rel="noopener">${safe(f.taxon.preferred_common_name||f.taxon.name)}</a><div class="species-scientific">${safe(f.taxon.name)}</div><div class="species-meta"><span class="pill recent-pill">First observed ${dateLabel(f.firstObserved)}</span><span class="pill count-pill">${safe(recentFindCountyLabel(f))}</span>${f.identifiedAs?`<span class="pill id-pill">Identified as ${safe(f.identifiedAs.preferred_common_name&&f.identifiedAs.name&&f.identifiedAs.preferred_common_name!==f.identifiedAs.name?`${f.identifiedAs.preferred_common_name} (${f.identifiedAs.name})`:(f.identifiedAs.preferred_common_name||f.identifiedAs.name||''))}</span>`:''}</div></div><div class="row-right"><a class="detail-link" href="${safe(f.observationUrl)}" target="_blank" rel="noopener">Observation ↗</a></div></article>`).join(''):`<div class="empty-state"><h3>${scoped.length?'No species match your search':'No new finds in this location'}</h3><p>${scoped.length?'Try another common or scientific name.':'New species first observed in this search area will appear here.'}</p></div>`}
function renderTargets(){
  if(data?.partial){$('#targets-list').innerHTML='<div class="empty-state"><h3>Preparing location data</h3><p>Your saved targets remain stored while the first sync finishes.</p></div>';return}
  const scopedSnapshots=listLocationScope.targets==='global'?[...profileDataById.values()]:[data];
  const candidateTargets=mergeProfileSpecies(scopedSnapshots).filter(species=>targets.has(species.id));
  const missingDetails=candidateTargets.filter(species=>!species.detailLoaded);
  if(activeFeatureId==='saved-targets'&&missingDetails.length){
    $('#targets-list').innerHTML='<div class="empty-state" role="status" aria-live="polite"><div class="loader"></div><h3>Loading saved species details</h3><p>Preparing complete target rows for these locations.</p></div>';
    if(!targetDetailsPromise){
      targetDetailsPromise=loadSpeciesDetails({pool:candidateTargets},missingDetails.map(species=>species.id),{onProgress:p=>setSyncMeta(`Target details: ${p.loaded.toLocaleString()} / ${p.total.toLocaleString()}`)})
        .then(updated=>{
          const details=new Map(updated.pool.filter(species=>species.detailLoaded).map(species=>[Number(species.id),species]));
          const apply=snapshot=>{snapshot.pool=(snapshot.pool||[]).map(species=>details.get(Number(species.id))||species)};
          for(const snapshot of profileDataById.values())apply(snapshot);
          if(data)apply(data);
          targetDetailsPromise=null;renderTargets();if(!listDetailsPromise)lastSynced();
        })
        .catch(error=>{console.warn('Could not load target details',error);targetDetailsPromise=null;$('#targets-list').innerHTML='<div class="empty-state" role="alert"><h3>Target details are unavailable</h3><p>Your saved targets remain stored. Try again when the connection is available.</p><button class="header-pill" type="button" data-retry-target-details>Try again</button></div>';setSyncMeta(`Target details unavailable: ${error?.message||error}`)});
    }
    return;
  }
  const saved=selectedSpecies();
  // Speculative-origin targets resolve against the Speculative set
  // and render with their Speculative identity preserved (the set is
  // empty in Stage 2B.1 - no species is qualified yet - so in
  // production this contributes no rows; the resolution path is the
  // one later milestones and fixtures feed). Pool targets render
  // exactly as before. A stored target whose species resolves in
  // neither set renders no row but stays stored and counted.
  const query=$('#target-search').value;
  updateScopeStatus('targets');
  const specRows=resolveTargetRows(targetEntries,{speculativeByKey:speculativeByKey()}).rows
    .filter(r=>r.kind==='speculative'&&passesSpeculativeSearch(r.species,query));
  const html=saved.map(s=>speciesRow(s)).join('')+specRows.map(r=>speculativeRowHtml(r.species,{starred:true})).join('');
  $('#targets-list').innerHTML=html||'<div class="empty-state"><h3>No targets yet</h3><p>Star a species you’re looking for in the Unobserved list and it will appear here.</p></div>';
}
function renderSpeculative(){
  const all=speculativeSpecies(),query=$('#speculative-search')?.value||'';
  const list=all.filter(r=>passesSpeculativeSearch(r,query));
  $('#speculative-list').innerHTML=list.length?list.map(r=>speculativeRowHtml(r,{starred:targetEntries.some(e=>e.key===r.speciesKey)})).join(''):all.length?'<div class="empty-state"><h3>No species match your search</h3><p>Try another common or scientific name.</p></div>':speculativeEmptyStateHtml();
}
function renderCountyKey(){const groups={};for(const c of data?.counties||[]){const k=c.region; (groups[k] ||= []).push(c)}const order=['core metro','inner ring','outer','wisconsin'];$('#county-key').innerHTML=order.map(k=>groups[k]?`<div class="key-group"><h4>${safe(k)}</h4><div class="key-items">${groups[k].map(c=>{const key=`${c.county}, ${c.state}`,x=countyColor(key);return `<div class="key-item"><span class="key-swatch" style="background:${x.hex}"></span><span><span class="key-name">${safe(c.county)}, ${c.state}</span><br><span class="key-colour">${safe(x.color_name)}</span></span><span class="key-colour">${x.hex}</span></div>`}).join('')}</div></div>`:'').join('')}
// The Home dashboard region (species count, county-area map, season,
// and weather cards) belongs to the Home page: it is presented
// exactly while a tab-surface feature is active - the Home page and
// its Recently observed / Targets tabs - and removed from document
// flow while a page feature (Discover, Information, Map) is active,
// so it never consumes layout space or affects a page's dimensions.
// Derived from the one activation state; there is no second
// visibility mechanism.
function updateHomeDashboard(){$('#home-dashboard')?.classList.toggle('hidden',activeSurface!=='tab')}
function snapZoom(v){v=Number(v);if(!Number.isFinite(v))return 100;return Math.min(300,Math.max(25,Math.round(v/25)*25))}
function initDisplayControls(){
  const toggle=$('#theme-toggle'), zoomSel=$('#zoom-select');
  const applyThemeLabel=()=>{const dark=document.documentElement.dataset.theme==='dark';if(toggle){toggle.textContent=dark?'Light mode':'Dark mode';toggle.setAttribute('aria-pressed',String(dark))}const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.setAttribute('content',dark?'#0d1821':'#e9e1d2')};
  applyThemeLabel();
  toggle?.addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;try{localStorage.setItem('tcus-theme',next)}catch(e){}applyThemeLabel()});
  if(zoomSel){let saved=100;try{saved=snapZoom(localStorage.getItem('tcus-zoom')||100)}catch(e){}zoomSel.value=String(saved);document.body.style.zoom=String(saved/100);zoomSel.addEventListener('change',()=>{const v=snapZoom(zoomSel.value);zoomSel.value=String(v);document.body.style.zoom=String(v/100);try{localStorage.setItem('tcus-zoom',String(v))}catch(e){}})}
}
async function openDetail(id){let s=data.pool.find(x=>x.id===Number(id));if(!s)return;if(!s.detailLoaded){const dialog=$('#detail-dialog');$('#detail-content').innerHTML='<div class="empty-state detail-loading" role="status" aria-live="polite"><div class="loader"></div><h3>Loading species details</h3><p>The saved name and taxonomy matched locally. Fetching the full species page now.</p></div>';if(!dialog.open)dialog.showModal();let pending=detailPromises.get(Number(id));if(!pending){pending=loadSpeciesDetails(data,[Number(id)],{onProgress:p=>setSyncMeta(`Species detail: ${p.loaded.toLocaleString()} / ${p.total.toLocaleString()}`)}).then(updated=>{data=updated;const profile=activeGeoProfile();if(profile)profileDataById.set(profile.id,data);lastSynced();return updated}).finally(()=>detailPromises.delete(Number(id)));detailPromises.set(Number(id),pending)}try{await pending}catch(error){console.warn('Could not load species detail',error);$('#detail-content').innerHTML='<div class="empty-state" role="alert"><h3>Species details could not be loaded</h3><p>The result remains in your saved list. Try opening it again when the connection is available.</p></div>';setSyncMeta(`Species details unavailable: ${error?.message||error}`);return}s=data.pool.find(x=>x.id===Number(id));if(!s)return}const countyRows=Object.entries(s.countyCounts||{}).sort((a,b)=>b[1]-a[1]);const conservation=(s.conservationStatuses||[]).map(x=>`${x.status_name||x.status||'Status'} (${x.authority?.name||x.authority_name||'Authority'})`).join('; ')||'No conservation status listed by iNaturalist.';const recent=s.lastObservedAt&&(Date.now()-new Date(`${s.lastObservedAt}T23:59:59Z`).getTime())<=45*86400000;
  $('#detail-content').innerHTML=`<div class="detail-hero"><img class="detail-photo" src="${safe(s.photo||'images/county-pills-on-blue.png')}" alt="" onerror="this.src='images/county-pills-on-blue.png'"><div><div class="detail-title">${safe(s.commonName)}</div><div class="detail-scientific">${safe(s.scientificName)}</div><div class="species-meta">${s.mouStatus?`<span class="pill rarity-pill">MOU · ${safe(s.mouStatus)}</span>`:''}</div></div></div>
  <div class="detail-section"><h4>${$('#county-select').value==='all'?(data?.partial?'Research Grade obs. in completed counties':'Research Grade obs. in the 35 counties'):`Research Grade obs. in ${safe($('#county-select').value)}`}</h4><p><strong>${s.areaCount.toLocaleString()}</strong> observations in the current area view.</p><p>Top county: ${topPills(s)}${s.introduced?' <span class="pill introduced-pill" aria-label="Introduced or invasive">!</span>':''}</p>${countyRows.map(([k,n])=>`<p>${safe(k)}: ${n.toLocaleString()}</p>`).join('')}</div>
  <div class="detail-section"><h4>Taxonomy and status</h4><p>Category: ${safe(s.category)}</p><p>Establishment: ${safe(s.establishment||'Not listed')}</p><p>Conservation: ${safe(conservation)}</p>${s.mouStatus?`<p>Bird rarity: ${safe(s.mouStatus)} · Minnesota Ornithologists’ Union 2024 checklist.</p>`:''}</div>
  <div class="detail-section"><h4>Observation activity</h4><p data-last-observed>Last observed in the area: ${s.lastObservedAt?dateLabel(s.lastObservedAt):'Not in the 45-day observation scan; older date loads on demand.'}</p>${recent?'<p><span class="pill recent-pill">within 45 days</span></p>':''}</div>
  <div class="detail-section"><a class="detail-link" href="${safe(s.taxonUrl)}" target="_blank" rel="noopener">Open iNaturalist taxon page ↗</a></div>`;
  if(!$('#detail-dialog').open)$('#detail-dialog').showModal();
  if(!s.lastObservedAt){const dateNode=$('#detail-content [data-last-observed]');if(dateNode)dateNode.textContent='Looking up the most recent Research Grade or Needs ID observation…';try{const params=new URLSearchParams({taxon_id:String(s.id),place_id:data.counties.map(c=>c.place_id).join(','),quality_grade:'research,needs_id',order_by:'observed_on',order:'desc',per_page:'1'});const res=await fetch(`https://api.inaturalist.org/v1/observations?${params}`);if(!res.ok)throw new Error('API lookup failed');const json=await res.json();const obs=json.results?.[0];if(obs){s.lastObservedAt=obs.observed_on;s.lastObservationId=obs.id;if(dateNode)dateNode.textContent=`Last observed in the area: ${dateLabel(obs.observed_on)}`;}else if(dateNode)dateNode.textContent='No Research Grade or Needs ID observation found.';}catch{if(dateNode)dateNode.textContent='Could not retrieve an older observation date right now.'}}
}
function toggleStar(id){toggleTargetKey(inatSpeciesKey(Number(id)),'unobserved')}
// Starring or unstarring changes ONLY the Targets list (src/targets.js):
// never observation history, eligibility, qualification, or ranking -
// and removing a target never removes the species from its category.
function toggleTargetKey(key,origin){
  const result=toggleTarget(targetEntries,key,origin);
  targetEntries=result.entries;persistTargets();
  renderList();
  if(activeFeatureId==='saved-targets')renderTargets();
  if(activeFeatureId==='speculative-species')renderSpeculative();
  if(activeFeatureId==='find-a-species')renderFind();
  notify(result.added?'Added to targets':'Removed from targets');
}

// === Operative homepage shell (Stage 2A, final correction) ================
// The feature registry and the saved homepage layout GOVERN this shell
// through the generic mechanism in src/shell.js. There is no per-feature
// mapping or branch anywhere in the shell: entry-point elements carry
// the generic attribute data-feature-entry="<feature id>", each feature
// declares its label and owned views in its registry entryPoint, and
// the shell discovers, orders, shows/hides, and opens entry points from
// the registry + layout + live context alone. Registering a feature,
// enabling it in the layout, and supplying its markup (an entry element
// plus the views its entryPoint names) is sufficient for it to join the
// homepage - the shell never changes. A feature that declares a surface
// but no entryPoint has no view implementation and gets no entry point:
// the shell does not invent views. Nor is declaring views enough: the
// shell verifies every declared view against the page (the elements
// tagged data-feature-view) and hides/refuses any feature whose views
// are not all present ('missing-view-implementation'), so no visible
// entry point can lead to an empty or nonexistent view.
//
// Two hook maps live here, in the composition root, NOT in the shell:
// they are how individual features supply behavior beyond the generic
// open (a pill feature that must compute before it renders; a tab
// feature's render on activation). Each feature's own wiring registers
// its hook (see init); the shell mechanism never reads these maps, and
// a feature without a hook simply gets the generic behavior - show its
// declared view.
//
// Phase 2 (owner-approved): the shell owns the authoritative
// active-page presentation state through ONE activation mechanism -
// applyActivation() in src/shell.js. Every presentation-changing path
// in this file (entry-point clicks, Back buttons, the homepage plan's
// fallback) routes through openFeature() below; there is no second
// visibility mechanism and no app-private view state.
const featureOpeners = new Map();    // pill features: prepare before activation; may decline
const featureActivators = new Map(); // tab features: render on activation

// The feature context for the current installation state, built through
// the registry's defined interface. On a blank installation the registry
// and session are null, so every context-dependent feature reports its
// dependencies missing.
function currentFeatureContext(){
  return buildFeatureContext({
    registry: profileRegistry,
    session: sessionState,
    providers: {
      speciesPool: data?.pool ?? null,
      userTargets: targets,
      weatherContext: activeWeatherContext()
    }
  });
}

function currentShellEntries(){
  return shellEntries(layoutConfig, featureRegistry, currentFeatureContext());
}

const speciesTabFeatures = ['unobserved-species', 'speculative-species', 'recently-observed', 'saved-targets'];
function syncSpeciesTabA11y(featureId = activeFeatureId){
  const selectedId = speciesTabFeatures.includes(featureId) ? featureId : lastTabFeatureId;
  const tabs = $$('#species-tabs [role="tab"]');
  for (const tab of tabs) {
    const selected = tab.getAttribute('data-feature-entry') === selectedId;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
  const listView = $('#list-view');
  if (listView) listView.setAttribute('aria-labelledby', selectedId === 'saved-targets' ? 'tab-targets' : 'tab-unobserved');
}

function handleSpeciesTabKeydown(event){
  const current = event.target.closest?.('#species-tabs [role="tab"]');
  if (!current) return;
  const tabs = $$('#species-tabs [role="tab"]');
  const index = tabs.indexOf(current);
  if (index < 0) return;
  let nextIndex = index;
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % tabs.length;
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + tabs.length) % tabs.length;
  else if (event.key === 'Home') nextIndex = 0;
  else if (event.key === 'End') nextIndex = tabs.length - 1;
  else return;
  event.preventDefault();
  const next = tabs[nextIndex];
  if (openFeature(next.getAttribute('data-feature-entry'))) next.focus();
}

// Render the shell's entry points from the operative plan: entry points
// shown and re-sequenced into saved layout order only for enabled
// features whose dependencies are met and that carry a view - and, once
// data exists, the active tab moved to the first presented tab feature
// when its own feature is no longer available.
function applyHomepagePlan(){
  if (!layoutConfig || !featureRegistry) return;
  const entries = currentShellEntries();
  const summary = applyShellEntries(document, entries);
  if (data) {
    // A tab is usable only when the shell actually presented it: in
    // the plan, runnable, and not blocked by the missing-view
    // safeguard (a declared view absent from the page).
    const blocked = new Set(Object.keys(summary.missingViews));
    const usable = e => e.surface === 'tab' && e.presentable && e.runnable && !blocked.has(e.featureId);
    const active = entries.find(e => e.featureId === activeFeatureId);
    if (!active || !usable(active)) {
      const first = entries.find(usable);
      if (first && first.featureId !== activeFeatureId) openFeature(first.featureId);
    }
  }
}

// THE one activation path (Phase 2). Every presentation change - a tab
// activation, a page opening, a Back return, the homepage plan's
// fallback - goes through here:
//   1. resolveOpen() gates the open against the registry, the saved
//      layout, the live context, and the page's existing views. A
//      refusal is atomic: it happens before any presentation state is
//      touched, and it says why.
//   2. A pill feature's registered opener runs next, still before any
//      presentation change: it prepares the feature's content and may
//      decline (return false) - Discover's own gate does exactly
//      this - in which case nothing has moved.
//   3. applyActivation() applies the shell's authoritative visibility
//      set: exactly the activated feature's declared views are shown,
//      every other shell-managed view is hidden (page views mutually
//      exclusive; a tab activation closes any open page), and the
//      active entry presentation is synchronized across surfaces.
//   4. App state follows the activation: the active feature and its
//      surface, the last active tab (page activations never replace
//      it), pagination for tab activations, the Home dashboard
//      region, and the feature's activation hook.
function openFeature(featureId){
  const entries = currentShellEntries();
  const res = resolveOpen(entries, featureId, existingViewIds(document));
  if (!res.ok) {
    if (res.reason === 'dependencies-missing') notify(`That view is unavailable until this is ready: ${res.missing.join(', ')}.`);
    if (res.reason === 'missing-view-implementation') notify(`That view is unavailable: its page section is missing (${res.missingViews.join(', ')}).`);
    return false;
  }
  if (res.surface === 'pill') {
    const opener = featureOpeners.get(featureId);
    if (opener && opener(res) === false) return false;
  }
  applyActivation(document, entries, featureId);
  activeFeatureId = featureId;
  activeSurface = res.surface;
  if (res.surface === 'tab') {
    lastTabFeatureId = featureId;
    page = 1;
  }
  syncSpeciesTabA11y(res.surface === 'tab' ? featureId : lastTabFeatureId);
  updateHomeDashboard();
  featureActivators.get(featureId)?.();
  return true;
}

// The Back buttons' return path: re-activate the last active tab
// feature through the one mechanism, restoring its declared views,
// its active entry presentation, and the Home dashboard - from any
// page, with any tab last active. When that tab cannot open through
// the gate right now (for example a cold start before any data
// exists, where the list view is the page's initial presentation and
// its feature is pool-gated), the activation is applied directly so
// the return still lands on the tab's declared presentation instead
// of stranding the user on the page they are leaving.
function goBack(){
  if (openFeature(lastTabFeatureId)) return;
  const entries = currentShellEntries();
  applyActivation(document, entries, lastTabFeatureId);
  activeFeatureId = lastTabFeatureId;
  activeSurface = 'tab';
  syncSpeciesTabA11y(lastTabFeatureId);
  updateHomeDashboard();
}

// === Blank installation state (Stage 2A corrections) =======================
// When no valid user identity and geographic profile are configured, the
// application presents this deliberate blank state INSTEAD of the Twin
// Cities homepage: the configured installation's chrome (hero with the
// observer's name and counts, the St. Paul season/weather panel, tabs,
// views, display options, footer) is hidden, no iNaturalist sync is
// started (sync() itself refuses), no weather is fetched, and the cached
// Twin Cities dataset is not even read. What remains is the onboarding
// entry point below, built from the installation's ONBOARDING_STEPS
// model. Nothing is written to storage in this state, and no other
// browser data is touched, so a configured installation can be
// initialized later exactly as before.
const ONBOARDING_STEP_LABELS = {
  'user-identity': 'Connect the observer\'s iNaturalist identity (username and numeric user ID)',
  'home-base': 'Define the home search area (the counties that make up the geographic profile)'
};
function renderBlankState(){
  document.title = 'Unobserved Species Search - setup';
  for (const selector of ['.hero', '#home-dashboard', '.tabs', '#utility-bar', 'footer']) {
    const el = $(selector);
    if (el) el.style.display = 'none';
  }
  $$('.view').forEach(v => v.classList.add('hidden'));
  const steps = blankInstallation?.onboarding?.steps || ONBOARDING_STEPS;
  const list = $('#blank-steps');
  if (list) list.innerHTML = steps.map((step, i) => `<li><strong>Step ${i + 1}:</strong> ${safe(ONBOARDING_STEP_LABELS[step] || step)}</li>`).join('');
  const view = $('#blank-view');
  if (view) view.classList.remove('hidden');
  $('#blank-begin')?.addEventListener('click', () => notify('Setup arrives in a later stage. Nothing was changed and no data was sent anywhere.'));
}

// === Find a species (Stage 2A feature module) ==============================
// The feature's logic lives in src/find-a-species.js; this section is only
// its presentation and wiring. Rankings are computed from the synced pool
// (no per-candidate requests), cached per (geographic profile, user) for
// about six hours and never across a Chicago day boundary, and recomputed
// on demand after a fresh sync. The "Your target" flag is re-attached from
// the live targets set at render time, so starring a species updates the
// indicator without recomputing (or influencing) any ranking.
let findMode = 'day';
let findResult = null;
let findStale = false;
let findIndex = { day: null, night: null };
let findNotice = '';
// The active geographic profile's weather context, read from the
// profile itself (Stage 2A corrections): the Twin Cities Home Base
// profile carries the St. Paul coordinates and America/Chicago timezone
// it has always used, as its own declared data. A profile that declares
// no complete coordinates + timezone yields null here - its weather
// dependency is then unmet and weather-dependent features are gated off
// (see applyHomepagePlan and openFind), never silently served St. Paul.
function activeWeatherContext(){ return weatherContextForProfile(activeGeoProfile()); }
function activeGeoProfile(){ return profileRegistry?.geographicProfiles?.find(p => p.id === sessionState?.activeGeographicProfileId) || null; }
async function loadProfileCaches(){
  profileDataById=new Map();
  const profiles=profileRegistry?.geographicProfiles||[];
  const loaded=await Promise.all(profiles.map(async profile=>{
    const cache=await readCache(profile.data?.cacheKey||CACHE_KEY);
    return cache?.data?{profile,data:{...cache.data,profileId:profile.id,cacheSavedAt:cache.savedAt}}:null;
  }));
  for(const item of loaded.filter(Boolean))profileDataById.set(item.profile.id,item.data);
}
function updateScopeStatus(list){
  const node=$(`#${list}-scope-status`);if(!node)return;
  const incomplete=(profileRegistry?.geographicProfiles||[]).filter(profile=>{
    const snapshot=profileDataById.get(profile.id);
    return !snapshot||Date.now()-(snapshot.cacheSavedAt||0)>=CACHE_MAX_AGE;
  });
  const show=listLocationScope[list]==='global'&&incomplete.length>0;
  node.textContent=show?`Global results may be incomplete until these locations sync: ${incomplete.map(p=>p.name).join(', ')}.`:'';
  node.classList.toggle('hidden',!show);
}

// Find a Species may run only when the feature is enabled in the saved
// layout and the current context satisfies every declared dependency.
function findGate(){
  if (!featureRegistry) return { ok: false, missing: ['session'] };
  if (layoutConfig && !isFeatureEnabled(layoutConfig, 'find-a-species')) return { ok: false, missing: [], disabled: true };
  const feature = featureRegistry.get('find-a-species');
  const missing = feature ? missingDependencies(feature, currentFeatureContext()) : ['session'];
  return { ok: missing.length === 0, missing };
}

async function computeFind(force = false){
  if (!data?.pool?.length || !profileRegistry || !sessionState) { findResult = null; return null; }
  const userId = profileRegistry.userProfile.inaturalistUserId;
  const geoId = sessionState.activeGeographicProfileId;
  const key = rankingCacheKey({ userId, geographicProfileId: geoId });
  if (!force && !findStale) {
    try { const stored = await readFindCache(key); if (stored && isRankingCacheFresh(stored)) { findResult = stored; return stored; } } catch (e) { console.warn('Find cache read failed', e); }
  }
  findStale = false;
  let weather = null;
  const weatherContext = activeWeatherContext();
  if (weatherContext) {
    try { weather = await fetchWeather(weatherContext); }
    catch (e) { console.warn('Find a species: weather unavailable; rankings rest on observation history alone', e); }
  }
  const geo = activeGeoProfile();
  const singleCounty = (geo?.countyCount ?? data.counties?.length ?? 0) <= 1;
  const lists = buildModeLists(data.pool, { targets, weather, singleCounty });
  const excluded = new Set([...lists.day, ...lists.night].map(e => e.species.id));
  const alternative = {
    day: buildExploratoryAlternative(data.pool, { excludedIds: excluded, weather, mode: 'day' }),
    night: buildExploratoryAlternative(data.pool, { excludedIds: excluded, weather, mode: 'night' })
  };
  findResult = buildRankingCache({ userId, geographicProfileId: geoId, lists, weather, alternative });
  findIndex = { day: null, night: null };
  try { await writeFindCache(key, findResult); } catch (e) { console.warn('Find cache write failed', e); }
  return findResult;
}

// Discover's opener hook, run by openFeature BEFORE the activation
// is applied (Phase 2): the feature's own gate is checked first, and
// a refusal declines the whole open - no presentation state has been
// touched, so the refusal is atomic and the user stays where they
// were, told why. When the gate passes, the loading state is written
// and the (async) computation is kicked off; openFeature then applies
// the activation, and the computation renders into the shown view
// when it lands - the same perceived behavior as before, with the
// view switch now owned by the one activation mechanism.
function openFind(){
  if(data?.partial){notify('Find a Species will be ready when the first sync finishes.');return false}
  const gate = findGate();
  if (!gate.ok) {
    notify(gate.disabled
      ? 'Find a Species is turned off in the saved homepage layout.'
      : `Find a Species cannot run yet: required context is unavailable (${gate.missing.join(', ')}). No recommendation is computed against an incomplete context.`);
    return false;
  }
  if (!data?.pool?.length) {
    notify('No synced pool yet: sync first - Find a Species ranks the synced unobserved pool.');
    return false;
  }
  $('#find-content').innerHTML = '<div class="empty-state"><div class="loader"></div><h3>Preparing recommendations</h3><p>Ranking by observation history and checking today\'s conditions.</p></div>';
  void (async () => { await computeFind(false); renderFind(); })();
  return true;
}

function findSpotlight(list){
  if (!list?.length) return { entry: null, index: -1 };
  let index = findIndex[findMode];
  if (index == null || index < 0 || index >= list.length) index = selectSpotlightIndex(list);
  if (index < 0) index = 0; // every candidate weather-invalidated: show the top one with its verdict stated
  return { entry: list[index], index };
}

function renderFind(){
  const el = $('#find-content');
  if (!el) return;
  if (!findResult) { el.innerHTML = '<div class="empty-state"><h3>Recommendations unavailable</h3><p>Sync the pool, then reopen Find a Species.</p></div>'; return; }
  const lists = findResult.lists || {};
  const list = (lists[findMode] || []).map(e => ({ ...e, isTarget: targets.has(e.species.id) }));
  const weather = findResult.weather;
  const { entry: spot, index: spotIndex } = findSpotlight(list);
  const modeButtons = `<div class="find-modes" role="group" aria-label="Search mode">
    <button class="tab ${findMode === 'day' ? 'active' : ''}" data-find-mode="day">Daytime searching</button>
    <button class="tab ${findMode === 'night' ? 'active' : ''}" data-find-mode="night">Nighttime searching</button>
  </div>
  <p class="muted find-mode-note">${findMode === 'day' ? 'Daytime searching is the default. Night mode ranks species that can genuinely be searched after dark.' : 'Night mode is a functional search mode, separate from the Light/Dark appearance setting.'} Rankings computed ${safe(new Date(findResult.computedAt).toLocaleString('en-US'))} · cached for about six hours, never into a new day.</p>`;
  if (!spot) {
    el.innerHTML = `${modeButtons}<div class="empty-state"><h3>No ${findMode === 'night' ? 'nighttime' : 'daytime'} candidates</h3><p>No eligible pool species fits this search mode right now.</p></div>${findWeatherHtml(weather)}`;
    return;
  }
  const s = spot.species;
  const pills = spot.taxonomy;
  const taxPills = [pills.class && `Class · ${pills.class}`, pills.order && `Order · ${pills.order}`, pills.family && `Family · ${pills.family}`].filter(Boolean).map(p => `<span class="pill tax-pill">${safe(p)}</span>`).join('');
  const targetPill = spot.isTarget ? '<span class="pill target-pill">Your target</span>' : '';
  const ev = spot.evaluation || evaluateCandidate(spot, weather, { mode: findMode });
  const topRanked = list[0];
  const advancedNote = (spotIndex > 0 && topRanked?.evaluation?.status === 'invalidated')
    ? `<div class="find-note"><strong>Advanced past the top-ranked candidate.</strong> ${safe(topRanked.species.commonName)} ranks first on observation history, but today's conditions invalidate that search: ${safe((topRanked.evaluation.reasons || [])[0] || topRanked.evaluation.headline)}</div>` : '';
  const exhausted = findNotice === 'exhausted' ? '<div class="find-note">The ranked list is exhausted: no further candidate in this mode is free of a weather invalidation. The full ranked list is shown below.</div>' : '';
  const county = spot.county;
  const countyLine = county ? `<p><strong>Most promising county:</strong> ${safe(county.county)} <span class="muted">(${county.monthCount} Research Grade obs. this month across all years · ${county.recentCount} in the past 30 days · ${county.totalCount} all-time)</span></p>` : '';
  const latest = s.lastObservedAt
    ? `<p><strong>Latest in-area observation:</strong> ${dateLabel(s.lastObservedAt)}${s.lastObservationId ? ` · <a class="detail-link" href="https://www.inaturalist.org/observations/${s.lastObservationId}" target="_blank" rel="noopener">iNaturalist observation ↗</a>` : ''}</p>`
    : '<p><strong>Latest in-area observation:</strong> none in the most recent 45-day scan in the synced data. Older in-area records exist in the county counts; no outside-area record is substituted.</p>';
  const site = siteEvidence(s, county?.county);
  const siteLine = `<p><strong>Where to look:</strong> ${safe(habitatDirective(s, { ecosystemTags: config?.ecosystem_tags || {}, countyEntry: (config?.area?.counties || []).find(c => `${c.county}, ${c.state}` === county?.county) || null }))}</p><p class="muted">${safe(site.note)}</p>`;
  const technique = fieldTechnique(s, findMode);
  const techniqueLine = `<p><strong>Field technique:</strong> ${safe(technique.technique)}${technique.equipment.length ? ` · Equipment: ${safe(technique.equipment.join(', '))}` : ''}</p><p class="muted">${safe(technique.permits)}</p>`;
  const verdictClass = ev.status === 'invalidated' ? 'verdict-bad' : ev.status === 'weakened' ? 'verdict-warn' : ev.status === 'favorable' ? 'verdict-good' : 'verdict-ok';
  const canAdvance = (ev.status === 'invalidated' || ev.status === 'weakened');
  const alternatives = list.filter((_, i) => i !== spotIndex).map(e => {
    const es = e.species;
    const evv = e.evaluation || {};
    return `<article class="species-row">
      <img class="species-photo" src="${safe(es.photo || '') || 'images/county-pills-on-blue.png'}" alt="" loading="lazy" onerror="this.src='images/county-pills-on-blue.png'">
      <div class="row-main"><button class="species-name plain-name" data-detail="${es.id}">${safe(es.commonName)}</button><div class="species-scientific">${safe(es.scientificName)}</div>
      <div class="species-meta"><span class="pill tax-pill">Class · ${safe(e.taxonomy?.class || '')}</span>${e.isTarget ? '<span class="pill target-pill">Your target</span>' : ''}<span class="pill count-pill">${safe(e.county?.county || '')}</span><span class="pill verdict-chip ${evv.status || 'ok'}">${safe(evv.status || 'ok')}</span></div>
      <div class="muted find-factors">Breadth ${e.factors.breadth} · Recent (30d) ${e.factors.recent} · This month all years ${e.factors.strength}</div></div>
    </article>`;
  }).join('');
  const evidence = buildSupportingEvidence(spot, { weather, dataRefreshedAt: data?.refreshedAt || null, mode: findMode });
  const evidenceHtml = `<details class="card find-evidence"><summary>Supporting evidence</summary>
    ${evidence.factors.map(f => `<p><strong>${safe(f.label)}:</strong> ${f.value} <span class="muted">${safe(f.detail)}</span></p>`).join('')}
    <p>${safe(evidence.latestNote)}</p>
    <h4>Weather and seasonal reasoning</h4>${(evidence.weatherReasoning.length ? evidence.weatherReasoning : ['No weather check was applied.']).map(r => `<p>${safe(r)}</p>`).join('')}
    <h4>Habitat and ecological reasoning</h4><p>${safe(evidence.habitatReasoning)}</p>
    <h4>Evidence kinds</h4><p><strong>Positive:</strong> ${safe(evidence.evidenceKinds.positive)}</p><p><strong>Negative survey evidence:</strong> ${safe(evidence.evidenceKinds.negativeSurvey)}</p>${evidence.evidenceKinds.unavailable ? `<p><strong>Unavailable:</strong> ${safe(evidence.evidenceKinds.unavailable)}</p>` : ''}
    <h4>Sources</h4>${evidence.sources.map(src => `<p>${safe(src.name)} - ${safe(src.detail)}${src.url ? ` <a class="detail-link" href="${safe(src.url)}" target="_blank" rel="noopener">↗</a>` : ''}</p>`).join('')}
    <h4>Data limitations</h4>${evidence.limitations.map(l => `<p>${safe(l)}</p>`).join('')}
  </details>`;
  const alt = findResult.alternative?.[findMode];
  const altHtml = alt ? `<article class="card find-alt"><h3>${safe(alt.label)}</h3>
    <div class="row-main"><button class="species-name plain-name" data-detail="${alt.species.id}">${safe(alt.species.commonName)}</button><div class="species-scientific">${safe(alt.species.scientificName)}</div></div>
    ${targets.has(alt.species.id) ? '<span class="pill target-pill">Your target</span>' : ''}
    <p><strong>Most promising county:</strong> ${safe(alt.county?.county || '')}</p>
    <p>${safe(alt.reasoning)}</p><p class="muted"><strong>Missing evidence:</strong> ${safe(alt.missingEvidence)}</p>
    <p class="muted">This alternative is exploratory. It is not part of the Method A ranking and is not presented as more likely than the primary recommendation.</p></article>` : '';
  el.innerHTML = `${modeButtons}${advancedNote}${exhausted}
  <article class="card find-spotlight">
    <img class="detail-photo" src="${safe(s.photo || '') || 'images/county-pills-on-blue.png'}" alt="" onerror="this.src='images/county-pills-on-blue.png'">
    <div class="species-meta find-tax">${taxPills}${targetPill}</div>
    <div class="detail-title">${safe(s.commonName)}</div><div class="detail-scientific">${safe(s.scientificName)}</div>
    <div class="muted find-factors">Current-month county breadth ${spot.factors.breadth} · Recent activity (30 days) ${spot.factors.recent} · Historical current-month strength ${spot.factors.strength}</div>
    ${countyLine}${latest}${siteLine}
    <div class="find-verdict ${verdictClass}"><strong>${safe(ev.headline)}</strong>${(ev.reasons || []).map(r => `<p>${safe(r)}</p>`).join('')}</div>
    ${techniqueLine}
    ${canAdvance ? '<button class="header-pill" data-find-advance>Find a more likely species</button>' : ''}
  </article>
  ${alternatives ? `<h3 class="find-alts-title">Also ranked in this mode</h3><div class="species-list">${alternatives}</div>` : ''}
  ${evidenceHtml}${altHtml}${findWeatherHtml(weather)}`;
}

function findWeatherHtml(weather){
  if (!weather) return '<details class="card find-weather"><summary>Weather - unavailable</summary><p>Weather data could not be loaded, so no weather check was applied. Cached rankings and usable data are preserved; conditions on the day are unchecked, not favourable. Source: Open-Meteo.</p></details>';
  const c = weather.current, t = weather.today, p = weather.past14, m = weather.moon;
  return `<details class="card find-weather"><summary>Weather - ${c.tempF != null ? `${Math.round(c.tempF)}°F now` : 'current conditions'} · ${safe(weather.source)} · updated ${safe(new Date(weather.fetchedAt).toLocaleString('en-US'))}</summary>
    <p>Today: high ${t.highF != null ? Math.round(t.highF) : '-'}°F · low ${t.lowF != null ? Math.round(t.lowF) : '-'}°F · precipitation ${t.precipMm ?? '-'} mm (${t.precipProbability ?? '-'}% chance) · wind up to ${t.windMaxMph != null ? Math.round(t.windMaxMph) : '-'} mph · sunrise ${safe(t.sunrise ? new Date(t.sunrise).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '-')} · sunset ${safe(t.sunset ? new Date(t.sunset).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '-')}</p>
    <p>Past 14 days: ${p.precipTotalMm.toFixed(1)} mm precipitation (${p.precipLast3DaysMm.toFixed(1)} mm in the last 3 days) · dry spell ${p.drySpellDays} days · temperature trend ${p.tempTrendF != null ? `${p.tempTrendF >= 0 ? '+' : ''}${p.tempTrendF.toFixed(1)}°F` : 'unknown'}${p.coldSnap ? ' · cold snap in the last 3 days' : ''}${p.lingeringCold ? ' · lingering cold (no sustained warmth)' : ''}</p>
    <p>Night: moon ${safe(m.name)}, about ${Math.round(m.illumination * 100)}% illuminated (approximate)${weather.hoursSinceSunset != null ? ` · ${weather.hoursSinceSunset.toFixed(1)} hours since sunset` : ''}. ${safe(m.timesNote || '')} Cloud cover now ${c.cloudCover ?? '-'}% · humidity ${c.humidity ?? '-'}%.</p>
    <p class="muted">Source: <a class="detail-link" href="${safe(weather.sourceUrl)}" target="_blank" rel="noopener">Open-Meteo ↗</a> · ${safe(weather.timezone)} · fetched ${safe(weather.fetchedAt)}</p></details>`;
}
function renderData(){if(!data)return;const categoryValues=['Birds','Leaf miners','Gall formers','Other insects','Arachnids','Vascular plants','Nonvascular plants','Lichens','Other fungi','Mammals','Reptiles','Amphibians','Fish','Miscellaneous'];$('#category-select').innerHTML='<option value="all">All categories</option>'+categoryValues.map(x=>`<option>${x}</option>`).join('');$('#county-select').innerHTML='<option value="all">All 35 counties</option>'+data.counties.map(c=>`<option value="${safe(c.county+', '+c.state)}">${safe(c.county)}, ${c.state}</option>`).join('');renderCountyKey();renderList();renderRecent();renderTargets();renderSpeculative();applyHomepagePlan()}
async function sync(force=false){
  if(installationBlank||syncInFlight)return;
  syncInFlight=true;
  lastBackgroundRefreshAttemptAt=Date.now();
  let cached=null;
  const previousData=data;
  const activeProfile=activeGeoProfile();
  const cacheKey=activeProfile?.data?.cacheKey||CACHE_KEY;
  const checkpointKey=activeProfile?.data?.checkpointKey||CHECKPOINT_KEY;
  const restorePrevious=()=>{
    data=cached?.data?{...cached.data,profileId:activeProfile?.id||null,cacheSavedAt:cached.savedAt}:previousData;
    if(activeProfile&&data)profileDataById.set(activeProfile.id,data);
    if(data)renderData();
    else {const notice=$('#partial-list-status');if(notice){notice.hidden=true;notice.textContent=''}$('#pool-count').textContent='—';$('#result-count').textContent='No complete snapshot available';$('#species-list').innerHTML='<div class="empty-state"><h3>Sync did not finish</h3><p>Use Sync now to resume the saved progress.</p></div>'}
  };
  try{
    cached=await readCache(cacheKey);
    if(!force&&cached?.data&&Date.now()-cached.savedAt<CACHE_MAX_AGE){
      lastSyncError='';
      data={...cached.data,profileId:activeProfile?.id||null,cacheSavedAt:cached.savedAt};
      if(activeProfile)profileDataById.set(activeProfile.id,data);
      renderData();
      return;
    }
    syncState(false,true);
    lastSyncError='';
    setSyncMeta('Refreshing from iNaturalist…');
    const replacement=await refreshData({
      config,mouStatuses:mouStatusMap,cacheKey,checkpointKey,
      geographicProfileId:activeProfile?.id||null,
      firstLoginAt:profileRegistry?.userProfile?.firstLoginAt||null,
      onPartial:cached?.data?undefined:partial=>{const wasPartial=!!data?.partial;data=partial;if(wasPartial){renderList();updateHeader()}else renderData()},
      onProgress:p=>setSyncMeta(p.unit==='counties'
        ?`${p.label}: ${p.loaded.toLocaleString()} of ${p.total.toLocaleString()} counties complete`
        :`${p.label}: ${p.loaded.toLocaleString()}${p.total?` / ${p.total.toLocaleString()}`:''}`)
    });
    if(!replacement.persisted){
      restorePrevious();
      lastSyncError=replacement.checkpointSaved===false
        ?'Refresh finished, but the new complete data could not be saved. The previous saved data remains active, and safe recovery after reloading is not guaranteed because the checkpoint could not be saved.'
        :'Refresh finished, but the new complete data could not be saved. The previous saved data remains active; saved progress is available for retry.';
      notify('Refresh not saved · Keeping previous data');
      return;
    }
    replacement.profileId=activeProfile?.id||null;
    const committed=await readCache(cacheKey);
    replacement.cacheSavedAt=committed?.savedAt||Date.now();
    data=replacement;
    if(activeProfile)profileDataById.set(activeProfile.id,data);
    renderData();
    findStale=true;
    const diagnostics=poolDiagnostics(data);
    lastSyncError='';
    notify(`Sync complete · ${diagnostics.poolSize.toLocaleString()} species`);
  }catch(error){
    console.error(error);
    const stageText=error?.stage?` during ${error.stage}`:'';
    lastSyncError=error?.checkpointSaved===false
      ?`Sync failed${stageText}: ${error?.message||error} · Progress could not be saved on this device.`
      :`Sync failed${stageText}: ${error?.message||error} · The previous complete data remains active; saved progress can resume.`;
    restorePrevious();
    notify(`Sync failed${stageText} · Keeping previous data`);
  }finally{
    syncInFlight=false;
    lastSynced();
  }
}

function checkBackgroundRefresh(){
  // This app currently has a configured observer session, not a real login.
  // Keep refresh work inside an open, visible page and leave auth gating to
  // the future login/session implementation.
  if(document.visibilityState!=='visible'||!sessionState?.userProfileId||!profileRegistry?.userProfile?.id)return;
  const stale=!data?.cacheSavedAt||Date.now()-data.cacheSavedAt>=CACHE_MAX_AGE;
  const retryDue=Date.now()-lastBackgroundRefreshAttemptAt>=10*60*1000;
  if(stale&&retryDue)sync(false);
}
function startBackgroundRefreshMonitor(){
  if(backgroundRefreshTimer)clearInterval(backgroundRefreshTimer);
  backgroundRefreshTimer=setInterval(checkBackgroundRefresh,60*1000);
  document.addEventListener('visibilitychange',checkBackgroundRefresh);
}

// === Static geographic map card (Refined Balanced Dashboard, M4) =====
// A static, non-interactive header card drawn from the prepared
// geometry asset and the existing county colour assignments. The
// anchor county is the active geographic profile's centre county -
// read from the profile, never hardcoded here. When the geometry
// asset is unavailable or cannot support an honest map, the card
// keeps its space and shows the D4 placeholder instead; a valid
// asset on a later load renders the map automatically. Never runs
// on a blank installation (init returns before this is called, and
// the whole header is hidden there in any case).
async function initGeoMapCard(){
  const el = $('#geo-map-card');
  if (!el) return;
  const profile = activeGeoProfile();
  const kindLabel = (profile?.name || 'Home Base').split(' - ')[0];
  const areaName = (profile?.name || '').split(' - ')[1] || '';
  const countyCount = config?.area?.county_count ?? profile?.countyCount ?? 0;
  const title = `${kindLabel} - ${countyCount} Counties`;
  const anchorKey = profile?.centre?.county && profile?.centre?.state ? `${profile.centre.county}, ${profile.centre.state}` : null;
  try {
    if (!anchorKey) throw new Error('active profile declares no centre county');
    const res = await fetch('data/county-geometry.json');
    if (!res.ok) throw new Error(`geometry asset HTTP ${res.status}`);
    const geometry = await res.json();
    const includedCountyKeys=(profile?.counties||config?.area?.counties||[]).map(c=>`${c.county}, ${c.state}`);
    const model = buildGeoMapModel({ geometry, anchorKey, includedCountyKeys });
    if (!model.ok) throw new Error(model.reason);
    const stateNames = [...new Set(model.states.map(s => s.name))].join(' & ');
    const subtitle = `${areaName ? `${areaName} Search Area` : 'Search Area'}${stateNames ? ` · ${stateNames}` : ''}`;
    el.innerHTML = geoMapCardHtml(model, { title, subtitle, anchorName: profile.centre.county });
  } catch (e) {
    console.warn('Geographic map card: geometry unavailable, showing placeholder', e);
    el.innerHTML = geoMapPlaceholderHtml({ title, subtitle: areaName ? `${areaName} Search Area` : 'Search Area' });
  }
}

function seasonRingSvg(info){
  const { y } = info.today;
  const yearStart = Date.UTC(y, 0, 1), yearDays = (Date.UTC(y + 1, 0, 1) - yearStart) / 86400000;
  const angle = ms => ((ms - yearStart) / 86400000) / yearDays * 360 - 90;
  const polar = (a, r) => [48 + r * Math.cos(a * Math.PI / 180), 48 + r * Math.sin(a * Math.PI / 180)];
  const arc = (a0, a1, r) => { const [x0, y0] = polar(a0, r), [x1, y1] = polar(a1, r); return `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 ${(a1 - a0) % 360 > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`; };
  const arcs = ECO_SEASONS.map((s, i) => {
    const next = ECO_SEASONS[(i + 1) % ECO_SEASONS.length];
    const startMs = Date.UTC(y, s.start[0] - 1, s.start[1]);
    const endMs = next === ECO_SEASONS[0] ? Date.UTC(y + 1, next.start[0] - 1, next.start[1]) : Date.UTC(y, next.start[0] - 1, next.start[1]);
    const current = s.name === info.season.name;
    return `<path d="${arc(angle(startMs), angle(endMs), 38)}" fill="none" stroke="${s.color}" stroke-width="${current ? 12 : 7}" stroke-linecap="round" opacity="${current ? 1 : .5}"><title>${s.name}</title></path>`;
  }).join('');
  const [mx, my] = polar(angle(Date.UTC(y, info.today.m - 1, info.today.d)), 38);
  // The current date sits in the wheel's centre (the donut hole), in
  // abbreviated form - it moved here from the line below the wheel
  // (2026-11-30 refinement); the same date value drives both.
  const dateLabel = monthDayShortLabel(Date.UTC(y, info.today.m - 1, info.today.d));
  return `<svg viewBox="0 0 96 96" width="92" height="92" aria-hidden="true">${arcs}<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="5" fill="#16324f" stroke="#fff" stroke-width="2"/><text class="ring-date" x="48" y="48" text-anchor="middle" dominant-baseline="central">${dateLabel}</text></svg>`;
}
function renderSeason(){
  const info = ecologicalSeason();
  $('#season-name').textContent = `${info.phase} ${info.season.name}`;
  const nextLabel = monthDayLabel(info.nextAt);
  $('#season-next').textContent = (info.phase === 'Late' || info.daysToNext <= 21)
    ? `${info.next.name} is around the corner · begins ${nextLabel}`
    : `Next: ${info.next.name} · begins ${nextLabel}`;
  $('#season-ring').innerHTML = seasonRingSvg(info);
  const nextIsNear = info.phase === 'Late' || info.daysToNext <= 21;
  $('#season-track').innerHTML = ECO_SEASONS.map(s => `<span class="season-seg${s.name === info.season.name ? ' current' : ''}${nextIsNear && s.name === info.next.name ? ' next' : ''}" style="--seg:${s.color}">${s.name}${nextIsNear && s.name === info.next.name ? ' · next' : ''}</span>`).join('');
}
// Small stroke glyphs for the weather outlook's symbol, in the
// app's inline-SVG style (the season wheel, the map card). One per
// outlook kind from src/weather-outlook.js, plus a sun for a stable
// outlook; a temperature-swing outlook carries no symbol.
function wxKindIcon(kind){
  const paths = {
    rain: '<path d="M6.5 13.5a4.3 4.3 0 1 1 .8-8.5A5.3 5.3 0 0 1 17.4 6.2a3.7 3.7 0 0 1-.6 7.3"/><path d="M8.2 16.8l-1 2.6M12.6 16.8l-1 2.6M17 16.8l-1 2.6"/>',
    snow: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"/>',
    storm: '<path d="M13 2.5L4.8 13.8h6L9.4 21.5 18.8 10h-6.2L13 2.5z" fill="currentColor" stroke="none"/>',
    wind: '<path d="M3 8.2h9.2a2.9 2.9 0 1 0-2.9-2.9M2 13h13.2a2.9 2.9 0 1 1-2.9 2.9"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5 5l1.8 1.8M17.2 17.2L19 19M19 5l-1.8 1.8M6.8 17.2L5 19"/>'
  };
  const labels = { rain: 'Rain expected', snow: 'Snow expected', storm: 'Thunderstorm expected', wind: 'High wind expected', sun: 'Fair conditions expected' };
  return `<svg class="wx-outlook-icon" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${labels[kind]}"><title>${labels[kind]}</title>${paths[kind]}</svg>`;
}
// The weather card's outlook (Phase 2): ONE concise natural-language
// summary of the rest of the day - a short status phrase plus one
// explanatory sentence, with a simple symbol where appropriate -
// replacing the +6h/+12h pills. It is computed by the pure
// src/weather-outlook.js from the hourly series of the same forecast
// response this card already loads: no additional requests, and no
// day-ahead chips. When the forecast cannot support a reliable
// conclusion the card says so cautiously rather than inventing one.
// It is a general forecast summary, never a detectability
// recommendation.
function renderWeatherOutlook(hourly, timeZone){
  const el = $('#wx-outlook');
  if (!el) return;
  const outlook = buildWeatherOutlook(hourly, Date.now(), timeZone);
  if (!outlook) {
    el.innerHTML = '<p class="wx-outlook-status">Outlook unavailable</p><p class="wx-outlook-text">The forecast does not say enough yet to sum up the day.</p>';
    return;
  }
  const icon = outlook.kind ? wxKindIcon(outlook.kind) : outlook.status === 'Mostly stable' ? wxKindIcon('sun') : '';
  el.innerHTML = `<p class="wx-outlook-status">${icon}<span>${safe(outlook.status)}</span></p><p class="wx-outlook-text">${safe(outlook.sentence)}</p>`;
}
// The weather card's clock: the current time locked to the Anchor
// County's timezone, resolved from the ACTIVE geographic profile's
// weather context (the same source loadWeather uses - for the Twin
// Cities Home Base that is America/Chicago, declared on the profile;
// no zone is named here). Refreshed every 30 seconds; each tick
// re-reads the context, so the clock follows a profile change.
let anchorClockTimer = null;
function startAnchorClock(){
  const el = $('#wx-clock');
  if (!el) return;
  const tick = () => {
    const ctx = activeWeatherContext();
    if (!ctx?.timezone) { el.textContent = ''; return; }
    el.textContent = formatAnchorTime(Date.now(), ctx.timezone);
  };
  tick();
  if (anchorClockTimer) clearInterval(anchorClockTimer);
  anchorClockTimer = setInterval(tick, 30000);
}
// The consolidated card's condition illustration (Stage 2B.1):
// selected from the current weather code of the SAME forecast
// response the card renders - no added fields, no added requests -
// from the locally bundled set in assets/weather-illustrations/.
// Unavailable or unmapped conditions get the neutral fallback.
function setWeatherIllustration(code){
  const img = $('#wx-illustration');
  if (!img) return;
  const ill = weatherIllustration(code);
  img.src = ill.file;
  img.alt = ill.label;
}
async function loadWeather(){
  if (installationBlank) return; // no configured area, so no weather location exists to show
  // The hero weather reads the ACTIVE geographic profile's weather
  // context (coordinates + timezone declared on the profile). For the
  // Twin Cities Home Base that is St. Paul / America/Chicago, exactly as
  // before; a profile without a complete context gets no weather panel
  // rather than another profile's weather.
  const ctx = activeWeatherContext();
  if (!ctx) { seasonalTheme?.setSunTimes(null); setWeatherIllustration(null); const el = $('#wx-now'); if (el) el.textContent = 'Weather unavailable for this area'; return; }
  try{
    const params = new URLSearchParams({ latitude: String(ctx.latitude), longitude: String(ctx.longitude), current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m', hourly: 'temperature_2m,weather_code,wind_speed_10m', daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,wind_speed_10m_max', temperature_unit: 'fahrenheit', wind_speed_unit: 'mph', timezone: ctx.timezone, forecast_days: '2' });
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error('weather unavailable');
    const w = await res.json(), c = w.current, d = w.daily;
    const fmtTime = iso => new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone:ctx.timezone}).format(new Date(iso));
    $('#wx-now').textContent = `${Math.round(c.temperature_2m)}°F · ${weatherText(c.weather_code)}`;
    $('#wx-feels').textContent = `Feels like ${Math.round(c.apparent_temperature)}°F`;
    $('#wx-hilo').textContent = `High ${Math.round(d.temperature_2m_max[0])}° · Low ${Math.round(d.temperature_2m_min[0])}°`;
    $('#wx-precip').textContent = `Precipitation ${d.precipitation_probability_max?.[0] ?? 0}% chance`;
    $('#wx-wind').textContent = `Wind ${Math.round(c.wind_speed_10m)} mph now · ${Math.round(d.wind_speed_10m_max[0])} mph max`;
    $('#wx-sun').textContent = `Sunrise ${fmtTime(d.sunrise[0])} · Sunset ${fmtTime(d.sunset[0])}`;
    seasonalTheme?.setSunTimes({ sunrise: d.sunrise[0], sunset: d.sunset[0] });
    renderWeatherOutlook(w.hourly, ctx.timezone);
    setWeatherIllustration(c.weather_code);
  }catch{ seasonalTheme?.setSunTimes(null); setWeatherIllustration(null); const el = $('#wx-now'); if (el) el.textContent = 'Weather unavailable right now'; }
}

// Map viewer: clamp requested scale before calculating cursor-relative pan offsets.
function initMaps(){zoomers=[];$$('[data-map]').forEach(el=>{const img=el.querySelector('img');let scale=1,x=0,y=0,pointers=new Map(),lastPinch=0;const apply=()=>{img.style.transform=`translate(${x}px,${y}px) scale(${scale})`};const clamp=(v)=>Math.max(1,Math.min(6,v));const zoom=(factor,cx=el.clientWidth/2,cy=el.clientHeight/2)=>{const rect=el.getBoundingClientRect(),px=cx-rect.left,py=cy-rect.top;const next=clamp(scale*factor);const ratio=next/scale;x=px-(px-x)*ratio;y=py-(py-y)*ratio;scale=next;const minX=el.clientWidth*(1-scale),minY=el.clientHeight*(1-scale);x=Math.min(0,Math.max(minX,x));y=Math.min(0,Math.max(minY,y));apply()};const reset=()=>{scale=1;x=0;y=0;apply()};el.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?1.15:1/1.15,e.clientX,e.clientY)},{passive:false});el.addEventListener('dblclick',e=>{if(scale>1)reset();else zoom(2,e.clientX,e.clientY)});el.addEventListener('pointerdown',e=>{el.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});el.dataset.panX=x;el.dataset.panY=y;if(pointers.size===2){const a=[...pointers.values()];lastPinch=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)}});el.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;const prev=pointers.get(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===1){x+=e.clientX-prev.x;y+=e.clientY-prev.y;x=Math.min(0,Math.max(el.clientWidth*(1-scale),x));y=Math.min(0,Math.max(el.clientHeight*(1-scale),y));apply()}else if(pointers.size===2){const a=[...pointers.values()];const dist=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);if(lastPinch)zoom(dist/lastPinch,(a[0].x+a[1].x)/2,(a[0].y+a[1].y)/2);lastPinch=dist}});['pointerup','pointercancel'].forEach(ev=>el.addEventListener(ev,e=>{pointers.delete(e.pointerId);if(pointers.size<2)lastPinch=0}));zoomers.push({el,zoom,reset})});$$('[data-zoom]').forEach(b=>b.addEventListener('click',()=>{const z=zoomers[$$('.map-card').indexOf(b.closest('.map-card'))];if(!z)return;if(b.dataset.zoom==='reset')z.reset();else z.zoom(b.dataset.zoom==='in'?1.25:1/1.25)}))}

function initEasterEgg(){const egg=document.getElementById('easter-egg'),showMark=document.getElementById('egg-show'),hideMark=document.getElementById('egg-hide');if(!egg||!showMark||!hideMark||!('IntersectionObserver' in window))return;const latch=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;if(entry.target===showMark)egg.classList.remove('hidden');else if(entry.target===hideMark)egg.classList.add('hidden')}},{threshold:0});latch.observe(showMark);latch.observe(hideMark)}
async function init(){try{[config,colors,mou]=await Promise.all([fetch('data/config.json').then(r=>r.json()),fetch('data/county_colors.json').then(r=>r.json()),fetch('data/mou-status.json').then(r=>r.json())]);mouStatusMap={...mou.by_common_name};try{const mr=await fetch('https://moumn.org/mourc/checklist.php',{signal:AbortSignal.timeout(10000)});if(mr.ok){const html=await mr.text();const parsed=parseMouChecklistHtml(html);if(Object.keys(parsed).length>=800){mouStatusMap={...mouStatusMap,...parsed};console.info(`Loaded ${Object.keys(parsed).length/2|0} MOU checklist species statuses`)}else console.warn('MOU checklist parser returned an incomplete set; using bundled status fallback')}}catch(e){console.warn('Could not retrieve live MOU checklist; using bundled status fallback',e)}}catch(e){console.error(e);notify('Configuration files could not be loaded');return}
  // Stage 1 profile foundation, Stage 2A initialization pathway: an
  // existing installation runs the non-destructive profile migration and
  // starts on its Home Base; a configuration that defines no user and no
  // area initializes blank and presents the deliberate blank state
  // (renderBlankState) instead of this homepage - no sync, no weather,
  // no configured identity shown. The Twin Cities config defines an
  // existing installation. A failure here must never block the existing
  // experience.
  try {
    featureRegistry = createFeatureRegistry();
    const initResult = await initializeInstallation(config);
    sessionState = initResult.session;
    profileRegistry = initResult.registry;
    if (initResult.blank) {
      installationBlank = true;
      blankInstallation = initResult.installation;
    } else {
      const layoutResult = await ensureLayoutConfig(featureRegistry);
      layoutConfig = layoutResult.layout;
    }
  } catch (e) { console.warn('Profile registration skipped', e); }
  if (installationBlank) { renderBlankState(); return; }
  await loadProfileCaches();
  $('#sync-button').addEventListener('click',()=>sync(true));$$('[data-back]').forEach(b=>b.addEventListener('click',()=>goBack()));
  // Mobile pills collapse (owner-approved A2 sample, 2026-11-30):
  // presentation only. On mobile the context chips and the Last sync
  // line fold into the summary row; the toggle flips the stack open
  // and closed. No storage, no persistence - collapsed is simply the
  // CSS default at mobile widths, and on desktop the summary row
  // never renders. The sync STATE stays on the Sync button itself.
  const pillsToggle=$('#pills-toggle');if(pillsToggle)pillsToggle.addEventListener('click',()=>{const wrap=$('#count-pills');if(!wrap)return;const open=wrap.classList.toggle('pills-open');pillsToggle.setAttribute('aria-expanded',String(open));pillsToggle.textContent=open?'Hide details':'Details'});
  // The page-size selector: changing it re-renders the already-loaded
  // list at the new size and resets pagination to page one. The
  // selection lives in memory (pageSize), so it persists across
  // primary-page navigation with no storage key and no new requests.
  $('#page-size-select')?.addEventListener('change',e=>{const v=Number(e.target.value);if(PAGE_SIZE_OPTIONS.includes(v)){pageSize=v;page=1;renderList()}});
  // Feature hooks, registered by each feature's own wiring: Discover
  // prepares (and may decline) before its activation, and each tab
  // feature renders on activation. Features without a hook get the
  // shell's generic open.
  featureOpeners.set('find-a-species', openFind);
  featureActivators.set('unobserved-species', renderList);
  featureActivators.set('speculative-species', renderSpeculative);
  featureActivators.set('recently-observed', renderRecent);
  featureActivators.set('saved-targets', renderTargets);
  // One generic binding for every shell entry point, discovered through
  // the data-feature-entry attribute - no per-feature listeners.
  $$('[data-feature-entry]').forEach(b=>b.addEventListener('click',()=>openFeature(b.getAttribute('data-feature-entry'))));
  $('#species-tabs')?.addEventListener('keydown', handleSpeciesTabKeydown);
  syncSpeciesTabA11y(lastTabFeatureId);
  $('#find-content').addEventListener('click',e=>{
    const modeBtn = e.target.closest('[data-find-mode]');
    if (modeBtn) { findMode = modeBtn.dataset.findMode; findNotice = ''; renderFind(); return; }
    if (e.target.closest('[data-find-advance]')) {
      const list = findResult?.lists?.[findMode] || [];
      const { index } = findSpotlight(list);
      const next = advanceSpotlight(list, index);
      if (next < 0) { findNotice = 'exhausted'; } else { findIndex[findMode] = next; findNotice = ''; }
      renderFind();
    }
  });
  ['#search','#county-select','#category-select','#establishment-select','#rarity-select','#sort-select','#month-filter'].forEach(s=>$(s).addEventListener('input',()=>{page=1;renderList()}));$('#target-search').addEventListener('input',renderTargets);$('#recent-search').addEventListener('input',renderRecent);$('#speculative-search').addEventListener('input',renderSpeculative);$('#clear-filters').addEventListener('click',()=>{$('#search').value='';$('#county-select').value='all';$('#category-select').value='all';$('#establishment-select').value='all';$('#rarity-select').value='all';$('#sort-select').value='count';$('#month-filter').checked=false;page=1;renderList()});
  document.addEventListener('click',e=>{const detail=e.target.closest('[data-detail]');if(detail)openDetail(detail.dataset.detail);const star=e.target.closest('[data-star]');if(star)toggleStar(star.dataset.star);const starKey=e.target.closest('[data-star-key]');if(starKey)toggleTargetKey(starKey.dataset.starKey,starKey.dataset.starOrigin||'speculative');const pg=e.target.closest('[data-page]');if(pg&&!pg.disabled){const v=pg.dataset.page;page=v==='prev'?page-1:v==='next'?page+1:Number(v);renderList();window.scrollTo({top:$('#list-view').offsetTop-20,behavior:'smooth'})}});
  document.addEventListener('click',e=>{const scope=e.target.closest('[data-location-scope]');if(!scope)return;const list=scope.dataset.locationList;listLocationScope[list]=scope.dataset.locationScope;$$(`[data-location-list="${list}"]`).forEach(button=>{const active=button===scope;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active))});if(list==='recent')renderRecent();else renderTargets()});
  document.addEventListener('click',e=>{if(e.target.closest('[data-retry-species-details]'))renderList()});document.addEventListener('click',e=>{if(e.target.closest('[data-retry-recent-taxonomy]'))renderRecent()});document.addEventListener('click',e=>{if(e.target.closest('[data-retry-target-details]'))renderTargets()});
  $('.dialog-close').addEventListener('click',()=>$('#detail-dialog').close());$('#detail-dialog').addEventListener('click',e=>{if(e.target===$('#detail-dialog'))$('#detail-dialog').close()});
  initMaps();initEasterEgg();updateHomeDashboard();initDisplayControls();renderSeason();
  // Seasonal banner presentation (Stage 2A aesthetic integration):
  // presentation only - it reads the active profile id and the app's
  // own season value, and loadWeather() hands it the sun times. It is
  // never created on a blank installation (the init above returned
  // early), so a blank install gets no artwork, no control, and no
  // theme storage writes.
  seasonalTheme = createSeasonalTheme({ getSeasonName: () => ecologicalSeason().season.name, getProfileId: () => sessionState?.activeGeographicProfileId || null });
  initGeoMapCard();
  startAnchorClock();
  loadWeather();const activeProfile=activeGeoProfile();const cache=await readCache(activeProfile?.data?.cacheKey||CACHE_KEY);if(cache?.data){data={...cache.data,profileId:activeProfile?.id||null,cacheSavedAt:cache.savedAt};if(activeProfile)profileDataById.set(activeProfile.id,data);renderData();lastSynced()}else{updateHeader();applyHomepagePlan()};sync(false);startBackgroundRefreshMonitor();
}
init();

