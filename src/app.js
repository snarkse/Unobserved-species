import { refreshData, readCache, currentMonthName, applyAreaMode, passesSearch, poolDiagnostics, parseMouChecklistHtml, CACHE_MAX_AGE } from './data.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
let config, colors, mou, mouStatusMap = {}, data = null, page = 1, activeTab = 'unobserved', toastTimer;
const PAGE_SIZE = 20;
const targetsKey = 'tcus-targets-v1';
let targets = new Set(JSON.parse(localStorage.getItem(targetsKey) || '[]'));
let lastSyncError = '';
let syncInFlight = false;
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
function lastSynced(){if(!data?.refreshedAt){$('#sync-meta').textContent=lastSyncError||'Not yet synced';syncState(false);return}const d=new Date(data.refreshedAt);const age=Date.now()-d.getTime();$('#sync-meta').textContent=`Last synced ${new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short'}).format(d)}${age>CACHE_MAX_AGE?' · refresh needed':''}${lastSyncError?` · ${lastSyncError}`:''}`;syncState(age<=CACHE_MAX_AGE)}
function updateHeader(){const count=data?.pool?.length ?? '—';$('#pool-count').textContent=typeof count==='number'?count.toLocaleString('en-US'):count;$('#target-count').textContent=targets.size;$('#month-label').textContent=`Seen in Current Month? (${data?.monthName || currentMonthName()})`;lastSynced()}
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
      <div class="species-meta"><span class="pill count-pill">${s.areaCount.toLocaleString()} ${$('#county-select')?.value==='all'?'Research Grade obs. in the 35 counties':`Research Grade obs. in ${safe($('#county-select').value)}`}</span>${topPills(s)}${intro}${rarity}${recentPill}</div>
    </div><div class="row-right">${opts.date?`<span class="recent-date">${dateLabel(opts.date)}</span>`:''}<button class="star-button ${starred?'starred':''}" data-star="${s.id}" aria-label="${starred?'Remove target':'Add target'}">${starred?'★':'☆'}</button></div>
  </article>`;
}
function selectedSpecies(){
  if(!data)return [];
  const view=activeTab==='targets'?applyAreaMode(data.pool,$('#county-select').value):applyAreaMode(data.pool,$('#county-select').value);
  const query=activeTab==='targets'?$('#target-search').value:$('#search').value;
  const category=$('#category-select').value, establishment=$('#establishment-select').value, rarity=$('#rarity-select').value, month=$('#month-filter').checked;
  let list=view.filter(s=>passesSearch(s,query));
  if(activeTab==='targets')list=list.filter(s=>targets.has(s.id));
  if(category!=='all')list=list.filter(s=>s.category===category);
  if(establishment==='native')list=list.filter(s=>String(s.establishment||'').toLowerCase()==='native');
  if(establishment==='introduced')list=list.filter(s=>s.introduced);
  if(rarity!=='all')list=list.filter(s=>s.category==='Birds'&&s.mouStatus===rarity);
  if(month){const key=$('#county-select').value;list=list.filter(s=>key==='all'?Object.values(s.monthCounts||{}).some(n=>n>0):(s.monthCounts?.[key]||0)>0)}
  if($('#sort-select').value==='name')list.sort((a,b)=>a.commonName.localeCompare(b.commonName));else list.sort((a,b)=>b.areaCount-a.areaCount);
  return list;
}
function renderList(){
  if(!data)return;
  const list=selectedSpecies();const total=list.length;const pages=Math.max(1,Math.ceil(total/PAGE_SIZE));page=Math.min(page,pages);
  const start=(page-1)*PAGE_SIZE;$('#result-count').textContent=`${total.toLocaleString()} species${total!==1?'':' '} · page ${page} of ${pages}`;
  $('#list-title').textContent=activeTab==='targets'?'Saved targets':'Unobserved species';
  $('#species-list').innerHTML=total?list.slice(start,start+PAGE_SIZE).map(s=>speciesRow(s)).join(''):`<div class="empty-state"><h3>${activeTab==='targets'?'No saved targets yet':'No species match these filters'}</h3><p>${activeTab==='targets'?'Star species in the Unobserved list to save them here.':'Try widening the area or clearing a filter.'}</p></div>`;
  $('#pagination').innerHTML=pages>1?`<button data-page="prev" ${page===1?'disabled':''} aria-label="Previous page">‹ Prev</button>${paginationItems(page,pages).map(n=>n==='…'?'<span class="page-ellipsis" aria-hidden="true">…</span>':`<button data-page="${n}" class="${page===n?'active':''}">${n}</button>`).join('')}<button data-page="next" ${page===pages?'disabled':''} aria-label="Next page">Next ›</button>`:'';
  updateHeader();
}
function renderRecent(){const list=data?.recentFinds||[];$('#recent-list').innerHTML=list.length?list.map((f,i)=>`<article class="species-row ${i===0?'recent-highlight':''}"><div class="species-photo recent-icon">${i===0?'✦':'•'}</div><div class="row-main"><a class="species-name detail-link" href="${safe(f.observationUrl)}" target="_blank" rel="noopener">${safe(f.taxon.preferred_common_name||f.taxon.name)}</a><div class="species-scientific">${safe(f.taxon.name)}</div><div class="species-meta"><span class="pill recent-pill">First observed ${dateLabel(f.firstObserved)}</span><span class="pill count-pill">${safe(f.county)}</span></div></div><div class="row-right"><a class="detail-link" href="${safe(f.observationUrl)}" target="_blank" rel="noopener">Observation ↗</a></div></article>`).join(''):'<div class="empty-state"><h3>No new finds in this period</h3><p>New species observations by the selected observer will appear here.</p></div>'}
function renderTargets(){const saved=selectedSpecies();$('#targets-list').innerHTML=saved.length?saved.map(s=>speciesRow(s)).join(''):'<div class="empty-state"><h3>No targets saved</h3><p>Return to Unobserved and star species you want to look for.</p></div>'}
function renderCountyKey(){const groups={};for(const c of data?.counties||[]){const k=c.region; (groups[k] ||= []).push(c)}const order=['core metro','inner ring','outer','wisconsin'];$('#county-key').innerHTML=order.map(k=>groups[k]?`<div class="key-group"><h4>${safe(k)}</h4><div class="key-items">${groups[k].map(c=>{const key=`${c.county}, ${c.state}`,x=countyColor(key);return `<div class="key-item"><span class="key-swatch" style="background:${x.hex}"></span><span><span class="key-name">${safe(c.county)}, ${c.state}</span><br><span class="key-colour">${safe(x.color_name)}</span></span><span class="key-colour">${x.hex}</span></div>`}).join('')}</div></div>`:'').join('')}
let currentView='#list-view';
function updatePanel(){const show=currentView==='#list-view'&&activeTab==='unobserved';$('#hero-panel')?.classList.toggle('hidden',!show);$('.hero-top')?.classList.toggle('panel-hidden',!show);$('#display-options')?.classList.toggle('hidden',currentView==='#map-view')}
function snapZoom(v){v=Number(v);if(!Number.isFinite(v))return 100;return Math.min(300,Math.max(25,Math.round(v/25)*25))}
function initDisplayControls(){
  const toggle=$('#theme-toggle'), zoomSel=$('#zoom-select');
  const applyThemeLabel=()=>{const dark=document.documentElement.dataset.theme==='dark';if(toggle){toggle.textContent=dark?'Light mode':'Dark mode';toggle.setAttribute('aria-pressed',String(dark))}const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.setAttribute('content',dark?'#0d1821':'#e9e1d2')};
  applyThemeLabel();
  toggle?.addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;try{localStorage.setItem('tcus-theme',next)}catch(e){}applyThemeLabel()});
  if(zoomSel){let saved=100;try{saved=snapZoom(localStorage.getItem('tcus-zoom')||100)}catch(e){}zoomSel.value=String(saved);document.body.style.zoom=String(saved/100);zoomSel.addEventListener('change',()=>{const v=snapZoom(zoomSel.value);zoomSel.value=String(v);document.body.style.zoom=String(v/100);try{localStorage.setItem('tcus-zoom',String(v))}catch(e){}})}
}
function showTab(tab){activeTab=tab;page=1;$$('.tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));$('#list-view').classList.toggle('hidden',!['unobserved','targets'].includes(tab));$('#recent-view').classList.toggle('hidden',tab!=='recent');$('#targets-view').classList.toggle('hidden',tab!=='targets');updatePanel();if(tab==='targets')renderTargets();else if(tab==='recent')renderRecent();else renderList()}
function showPage(view){currentView=view;$$('.view').forEach(x=>x.classList.add('hidden'));$(view).classList.remove('hidden');updatePanel()}
async function openDetail(id){const s=data.pool.find(x=>x.id===Number(id));if(!s)return;const countyRows=Object.entries(s.countyCounts||{}).sort((a,b)=>b[1]-a[1]);const conservation=(s.conservationStatuses||[]).map(x=>`${x.status_name||x.status||'Status'} (${x.authority?.name||x.authority_name||'Authority'})`).join('; ')||'No conservation status listed by iNaturalist.';const recent=s.lastObservedAt&&(Date.now()-new Date(`${s.lastObservedAt}T23:59:59Z`).getTime())<=45*86400000;
  $('#detail-content').innerHTML=`<div class="detail-hero"><img class="detail-photo" src="${safe(s.photo||'images/county-pills-on-blue.png')}" alt="" onerror="this.src='images/county-pills-on-blue.png'"><div><div class="detail-title">${safe(s.commonName)}</div><div class="detail-scientific">${safe(s.scientificName)}</div><div class="species-meta">${s.mouStatus?`<span class="pill rarity-pill">MOU · ${safe(s.mouStatus)}</span>`:''}</div></div></div>
  <div class="detail-section"><h4>${$('#county-select').value==='all'?'Research Grade obs. in the 35 counties':`Research Grade obs. in ${safe($('#county-select').value)}`}</h4><p><strong>${s.areaCount.toLocaleString()}</strong> observations in the current area view.</p><p>Top county: ${topPills(s)}${s.introduced?' <span class="pill introduced-pill" aria-label="Introduced or invasive">!</span>':''}</p>${countyRows.map(([k,n])=>`<p>${safe(k)}: ${n.toLocaleString()}</p>`).join('')}</div>
  <div class="detail-section"><h4>Taxonomy and status</h4><p>Category: ${safe(s.category)}</p><p>Establishment: ${safe(s.establishment||'Not listed')}</p><p>Conservation: ${safe(conservation)}</p>${s.mouStatus?`<p>Bird rarity: ${safe(s.mouStatus)} · Minnesota Ornithologists’ Union 2024 checklist.</p>`:''}</div>
  <div class="detail-section"><h4>Observation activity</h4><p data-last-observed>Last observed in the area: ${s.lastObservedAt?dateLabel(s.lastObservedAt):'Not in the 45-day observation scan; older date loads on demand.'}</p>${recent?'<p><span class="pill recent-pill">within 45 days</span></p>':''}</div>
  <div class="detail-section"><a class="detail-link" href="${safe(s.taxonUrl)}" target="_blank" rel="noopener">Open iNaturalist taxon page ↗</a></div>`;
  $('#detail-dialog').showModal();
  if(!s.lastObservedAt){const dateNode=$('#detail-content [data-last-observed]');if(dateNode)dateNode.textContent='Looking up the most recent Research Grade or Needs ID observation…';try{const params=new URLSearchParams({taxon_id:String(s.id),place_id:data.counties.map(c=>c.place_id).join(','),quality_grade:'research,needs_id',order_by:'observed_on',order:'desc',per_page:'1'});const res=await fetch(`https://api.inaturalist.org/v1/observations?${params}`);if(!res.ok)throw new Error('API lookup failed');const json=await res.json();const obs=json.results?.[0];if(obs){s.lastObservedAt=obs.observed_on;s.lastObservationId=obs.id;if(dateNode)dateNode.textContent=`Last observed in the area: ${dateLabel(obs.observed_on)}`;}else if(dateNode)dateNode.textContent='No Research Grade or Needs ID observation found.';}catch{if(dateNode)dateNode.textContent='Could not retrieve an older observation date right now.'}}
}
function toggleStar(id){id=Number(id);if(targets.has(id))targets.delete(id);else targets.add(id);localStorage.setItem(targetsKey,JSON.stringify([...targets]));renderList();if(activeTab==='targets')renderTargets();notify(targets.has(id)?'Added to targets':'Removed from targets')}
function renderData(){if(!data)return;const categoryValues=['Birds','Leaf miners','Gall formers','Other insects','Arachnids','Vascular plants','Nonvascular plants','Lichens','Other fungi','Mammals','Reptiles','Amphibians','Fish','Miscellaneous'];$('#category-select').innerHTML='<option value="all">All categories</option>'+categoryValues.map(x=>`<option>${x}</option>`).join('');$('#county-select').innerHTML='<option value="all">All 35 counties</option>'+data.counties.map(c=>`<option value="${safe(c.county+', '+c.state)}">${safe(c.county)}, ${c.state}</option>`).join('');renderCountyKey();renderList();renderRecent();renderTargets()}
async function sync(force=false){if(syncInFlight)return;syncInFlight=true;let cached=null;try{cached=await readCache();if(!force&&cached?.data&&Date.now()-cached.savedAt<CACHE_MAX_AGE){lastSyncError='';data=cached.data;renderData();return}syncState(false,true);lastSyncError='';$('#sync-meta').textContent='Refreshing from iNaturalist…';data=await refreshData({config,mouStatuses:mouStatusMap,onProgress:p=>{$('#sync-meta').textContent=`${p.label}: ${p.loaded.toLocaleString()}${p.total?` / ${p.total.toLocaleString()}`:''}`}});renderData();const d=poolDiagnostics(data);if(data.persisted===false){lastSyncError=data.checkpointSaved===false?'Sync completed, but the new data could not be saved on this device, and the checkpoint could not be saved either; recovery after closing or reloading is not guaranteed.':'Sync completed, but the new data could not be saved on this device; it is shown now but will not persist, and the checkpoint was kept.';notify(`Sync complete · ${d.poolSize.toLocaleString()} species · Warning: not saved locally`)}else{lastSyncError='';notify(`Sync complete · ${d.poolSize.toLocaleString()} species`)}}catch(e){console.error(e);const stageText=e?.stage?` during ${e.stage}`:'';lastSyncError=e?.checkpointSaved===false?`Sync failed${stageText}: ${e?.message||e} · Warning: progress could not be saved on this device, so recovery after closing or reloading is not guaranteed.`:`Sync failed${stageText}: ${e?.message||e} · Progress so far is saved; Sync now resumes.`;if(cached?.data){data=cached.data;renderData();notify(`Sync failed${stageText} · Showing saved data; details in the status line`)}else{notify(`Sync failed${stageText} · See the status line for details`)}}finally{syncInFlight=false;lastSynced()}}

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
  return `<svg viewBox="0 0 96 96" width="92" height="92" aria-hidden="true">${arcs}<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="5" fill="#16324f" stroke="#fff" stroke-width="2"/></svg>`;
}
function renderSeason(){
  const info = ecologicalSeason();
  $('#season-name').textContent = `${info.phase} ${info.season.name}`;
  $('#season-date').textContent = monthDayLabel(Date.UTC(info.today.y, info.today.m - 1, info.today.d));
  const nextLabel = monthDayLabel(info.nextAt);
  $('#season-next').textContent = (info.phase === 'Late' || info.daysToNext <= 21)
    ? `${info.next.name} is around the corner · begins ${nextLabel}`
    : `Next: ${info.next.name} · begins ${nextLabel}`;
  $('#season-ring').innerHTML = seasonRingSvg(info);
  const nextIsNear = info.phase === 'Late' || info.daysToNext <= 21;
  $('#season-track').innerHTML = ECO_SEASONS.map(s => `<span class="season-seg${s.name === info.season.name ? ' current' : ''}${nextIsNear && s.name === info.next.name ? ' next' : ''}" style="--seg:${s.color}">${s.name}${nextIsNear && s.name === info.next.name ? ' · next' : ''}</span>`).join('');
}
async function loadWeather(){
  try{
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=44.9537&longitude=-93.09&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&hourly=temperature_2m&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,wind_speed_10m_max&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America%2FChicago&forecast_days=1';
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error('weather unavailable');
    const w = await res.json(), c = w.current, d = w.daily;
    const fmtTime = iso => new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/Chicago'}).format(new Date(iso));
    $('#wx-now').textContent = `${Math.round(c.temperature_2m)}°F · ${weatherText(c.weather_code)}`;
    $('#wx-feels').textContent = `Feels like ${Math.round(c.apparent_temperature)}°F`;
    $('#wx-hilo').textContent = `High ${Math.round(d.temperature_2m_max[0])}° · Low ${Math.round(d.temperature_2m_min[0])}°`;
    $('#wx-precip').textContent = `Precipitation ${d.precipitation_probability_max?.[0] ?? 0}% chance`;
    $('#wx-wind').textContent = `Wind ${Math.round(c.wind_speed_10m)} mph now · ${Math.round(d.wind_speed_10m_max[0])} mph max`;
    $('#wx-sun').textContent = `Sunrise ${fmtTime(d.sunrise[0])} · Sunset ${fmtTime(d.sunset[0])}`;
    const hoursEl = $('#wx-hours');
    if (hoursEl) { const times = w.hourly?.time || [], temps = w.hourly?.temperature_2m || []; hoursEl.innerHTML = times.map((t, i) => ({ h: Number(t.slice(11, 13)), temp: temps[i] })).filter(x => x.temp != null && x.h % 4 === 0).map(x => `<span class="weather-hour">${x.h === 0 ? '12 AM' : x.h < 12 ? `${x.h} AM` : x.h === 12 ? '12 PM' : `${x.h - 12} PM`} · ${Math.round(x.temp)}°</span>`).join(''); }
  }catch{ const el = $('#wx-now'); if (el) el.textContent = 'Weather unavailable right now'; }
}

// Map viewer: clamp requested scale before calculating cursor-relative pan offsets.
function initMaps(){zoomers=[];$$('[data-map]').forEach(el=>{const img=el.querySelector('img');let scale=1,x=0,y=0,pointers=new Map(),lastPinch=0;const apply=()=>{img.style.transform=`translate(${x}px,${y}px) scale(${scale})`};const clamp=(v)=>Math.max(1,Math.min(6,v));const zoom=(factor,cx=el.clientWidth/2,cy=el.clientHeight/2)=>{const rect=el.getBoundingClientRect(),px=cx-rect.left,py=cy-rect.top;const next=clamp(scale*factor);const ratio=next/scale;x=px-(px-x)*ratio;y=py-(py-y)*ratio;scale=next;const minX=el.clientWidth*(1-scale),minY=el.clientHeight*(1-scale);x=Math.min(0,Math.max(minX,x));y=Math.min(0,Math.max(minY,y));apply()};const reset=()=>{scale=1;x=0;y=0;apply()};el.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?1.15:1/1.15,e.clientX,e.clientY)},{passive:false});el.addEventListener('dblclick',e=>{if(scale>1)reset();else zoom(2,e.clientX,e.clientY)});el.addEventListener('pointerdown',e=>{el.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});el.dataset.panX=x;el.dataset.panY=y;if(pointers.size===2){const a=[...pointers.values()];lastPinch=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)}});el.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;const prev=pointers.get(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===1){x+=e.clientX-prev.x;y+=e.clientY-prev.y;x=Math.min(0,Math.max(el.clientWidth*(1-scale),x));y=Math.min(0,Math.max(el.clientHeight*(1-scale),y));apply()}else if(pointers.size===2){const a=[...pointers.values()];const dist=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);if(lastPinch)zoom(dist/lastPinch,(a[0].x+a[1].x)/2,(a[0].y+a[1].y)/2);lastPinch=dist}});['pointerup','pointercancel'].forEach(ev=>el.addEventListener(ev,e=>{pointers.delete(e.pointerId);if(pointers.size<2)lastPinch=0}));zoomers.push({el,zoom,reset})});$$('[data-zoom]').forEach(b=>b.addEventListener('click',()=>{const z=zoomers[$$('.map-card').indexOf(b.closest('.map-card'))];if(!z)return;if(b.dataset.zoom==='reset')z.reset();else z.zoom(b.dataset.zoom==='in'?1.25:1/1.25)}))}

function initEasterEgg(){const egg=document.getElementById('easter-egg'),showMark=document.getElementById('egg-show'),hideMark=document.getElementById('egg-hide');if(!egg||!showMark||!hideMark||!('IntersectionObserver' in window))return;const latch=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;if(entry.target===showMark)egg.classList.remove('hidden');else if(entry.target===hideMark)egg.classList.add('hidden')}},{threshold:0});latch.observe(showMark);latch.observe(hideMark)}
async function init(){try{[config,colors,mou]=await Promise.all([fetch('data/config.json').then(r=>r.json()),fetch('data/county_colors.json').then(r=>r.json()),fetch('data/mou-status.json').then(r=>r.json())]);mouStatusMap={...mou.by_common_name};try{const mr=await fetch('https://moumn.org/mourc/checklist.php',{signal:AbortSignal.timeout(10000)});if(mr.ok){const html=await mr.text();const parsed=parseMouChecklistHtml(html);if(Object.keys(parsed).length>=800){mouStatusMap={...mouStatusMap,...parsed};console.info(`Loaded ${Object.keys(parsed).length/2|0} MOU checklist species statuses`)}else console.warn('MOU checklist parser returned an incomplete set; using bundled status fallback')}}catch(e){console.warn('Could not retrieve live MOU checklist; using bundled status fallback',e)}}catch(e){console.error(e);notify('Configuration files could not be loaded');return}
  $('#sync-button').addEventListener('click',()=>sync(true));$('#info-button').addEventListener('click',()=>showPage('#info-view'));$('#map-button').addEventListener('click',()=>showPage('#map-view'));$$('[data-back]').forEach(b=>b.addEventListener('click',()=>showPage('#list-view')));
  $$('.tab').forEach(b=>b.addEventListener('click',()=>showTab(b.dataset.tab)));
  ['#search','#county-select','#category-select','#establishment-select','#rarity-select','#sort-select','#month-filter'].forEach(s=>$(s).addEventListener('input',()=>{page=1;renderList()}));$('#target-search').addEventListener('input',renderTargets);$('#clear-filters').addEventListener('click',()=>{$('#search').value='';$('#county-select').value='all';$('#category-select').value='all';$('#establishment-select').value='all';$('#rarity-select').value='all';$('#sort-select').value='count';$('#month-filter').checked=false;page=1;renderList()});
  document.addEventListener('click',e=>{const detail=e.target.closest('[data-detail]');if(detail)openDetail(detail.dataset.detail);const star=e.target.closest('[data-star]');if(star)toggleStar(star.dataset.star);const pg=e.target.closest('[data-page]');if(pg&&!pg.disabled){const v=pg.dataset.page;page=v==='prev'?page-1:v==='next'?page+1:Number(v);renderList();window.scrollTo({top:$('#list-view').offsetTop-20,behavior:'smooth'})}});
  $('.dialog-close').addEventListener('click',()=>$('#detail-dialog').close());$('#detail-dialog').addEventListener('click',e=>{if(e.target===$('#detail-dialog'))$('#detail-dialog').close()});
  initMaps();initEasterEgg();updatePanel();initDisplayControls();renderSeason();loadWeather();const cache=await readCache();if(cache?.data){data=cache.data;renderData();lastSynced()}else{updateHeader()};sync(false);
}
init();
