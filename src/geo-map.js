/* Twin Cities Unobserved Species Search - static geographic map card
 * (Refined Balanced Dashboard, milestone 4)
 *
 * PRESENTATION ONLY, and non-interactive by construction: this module renders
 * an inline SVG from the prepared geometry asset, with a restrained
 * CSS-only pulse on the anchor marker
 * (data/county-geometry.json, see GEOMETRY.md) and the existing
 * county colour assignments (data/county_colors.json). It attaches
 * no event handlers, offers no click/hover/zoom/selection behaviour,
 * and reads nothing from the data layer. The existing Map VIEW (the
 * v8/v14 image maps) is a different, protected feature and is not
 * touched by this card.
 *
 * Everything geographic is derived from the inputs, never hardcoded:
 * the anchor county is the active profile's centre county, the
 * search-area set and colours come from the asset's included flags
 * and the colours file, and the neighbouring counties and state
 * outlines come from the asset. When the asset is missing or
 * malformed the model reports itself unavailable and the caller
 * renders the D4 placeholder instead - the card keeps its space, no
 * broken graphic is shown, and a valid asset on a later load renders
 * the map automatically.
 *
 * 2B.2 approved map-card rules (2026-12-03): use an area-centered
 * square viewport plus one adjacent county ring; retain all county
 * boundaries and state outlines intersecting that viewport; fade the
 * full map consistently from 100% through the inner 85% to 70% at
 * the frame. Selected, neighboring, and anchor counties use the
 * approved botanical palette and the anchor uses a double-ring marker.
 * Geometry, area bounds, state lines, and anchor remain input-driven so
 * the renderer can serve any later geographic profile.
 */

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Equirectangular projection scaled by cos(mean latitude), so county
// shapes keep their true proportions.
export function makeProjection(counties) {
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  const visit = ([lon, lat]) => { if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon; if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat; };
  for (const c of counties) eachCoord(c.geometry, visit);
  const kx = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
  const padX = (maxLon - minLon) * 0.02, padY = (maxLat - minLat) * 0.02;
  const x0 = minLon - padX, x1 = maxLon + padX, y0 = minLat - padY, y1 = maxLat + padY;
  return {
    project: ([lon, lat]) => [(lon - x0) * kx, y1 - lat],
    width: (x1 - x0) * kx,
    height: y1 - y0,
    bounds: { minLon: x0, maxLon: x1, minLat: y0, maxLat: y1 },
  };
}

function eachCoord(geometry, fn) {
  if (!geometry) return;
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
  for (const poly of polys) for (const ring of poly) for (const pt of ring) fn(pt);
}

function ringPath(ring, project) {
  return ring.map((pt, i) => { const [x, y] = project(pt); return `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`; }).join('') + 'Z';
}
function geometryPaths(geometry, project) {
  if (!geometry) return [];
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
  return polys.map(poly => poly.map(ring => ringPath(ring, project)).join(''));
}
function linePath(points, project) {
  return points.map((pt, i) => { const [x, y] = project(pt); return `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`; }).join('');
}

function countyBounds(counties) {
  let minLon=Infinity,maxLon=-Infinity,minLat=Infinity,maxLat=-Infinity;
  for(const c of counties) eachCoord(c.geometry,([lon,lat])=>{minLon=Math.min(minLon,lon);maxLon=Math.max(maxLon,lon);minLat=Math.min(minLat,lat);maxLat=Math.max(maxLat,lat)});
  return Number.isFinite(minLon)?{minLon,maxLon,minLat,maxLat}:null;
}
function edgeKey(a,b) {
  const point=p=>`${Number(p[0]).toFixed(5)},${Number(p[1]).toFixed(5)}`;
  const pa=point(a),pb=point(b);
  return pa<pb?`${pa}|${pb}`:`${pb}|${pa}`;
}
function selectedAreaBoundaryPaths(counties, project) {
  const edges=new Map();
  for(const county of counties){
    const polygons=county.geometry?.type==='Polygon'?[county.geometry.coordinates]:county.geometry?.type==='MultiPolygon'?county.geometry.coordinates:[];
    for(const polygon of polygons)for(const ring of polygon)for(let i=0;i<ring.length-1;i++){
      const a=ring[i],b=ring[i+1],key=edgeKey(a,b);
      if(key.split('|')[0]===key.split('|')[1])continue;
      if(!edges.has(key))edges.set(key,{count:0,a,b});
      edges.get(key).count++;
    }
  }
  return [...edges.values()].filter(edge=>edge.count===1).map(edge=>linePath([edge.a,edge.b],project));
}
function countyEdges(county) {
  const out=[];
  const polys=county.geometry?.type==='Polygon'?[county.geometry.coordinates]:county.geometry?.type==='MultiPolygon'?county.geometry.coordinates:[];
  for(const poly of polys)for(const ring of poly)for(let i=0;i<ring.length-1;i++)out.push(edgeKey(ring[i],ring[i+1]));
  return out;
}
function adjacentCountyKeys(counties, includedKeys) {
  const edgeOwners=new Map();
  for(const c of counties)for(const edge of countyEdges(c)){if(!edgeOwners.has(edge))edgeOwners.set(edge,[]);edgeOwners.get(edge).push(c.key)}
  const included=new Set(includedKeys),adjacent=new Set();
  for(const owners of edgeOwners.values())if(owners.length>1&&owners.some(k=>included.has(k)))for(const k of owners)if(!included.has(k))adjacent.add(k);
  return adjacent;
}
function projectedBounds(bounds, project) {
  const corners=[project([bounds.minLon,bounds.minLat]),project([bounds.minLon,bounds.maxLat]),project([bounds.maxLon,bounds.minLat]),project([bounds.maxLon,bounds.maxLat])];
  return {minX:Math.min(...corners.map(p=>p[0])),maxX:Math.max(...corners.map(p=>p[0])),minY:Math.min(...corners.map(p=>p[1])),maxY:Math.max(...corners.map(p=>p[1]))};
}
function intersectsSquare(bounds, frame) {
  const b=projectedBounds(bounds,frame.project);
  return b.minX<=frame.x+frame.side&&b.maxX>=frame.x&&b.minY<=frame.y+frame.side&&b.maxY>=frame.y;
}
function squareViewport(counties,included,adjacent,project) {
  const area=countyBounds(counties.filter(c=>included.has(c.key)));
  const context=countyBounds(counties.filter(c=>included.has(c.key)||adjacent.has(c.key)));
  if(!area||!context)return null;
  const bounds=projectedBounds(context,project);
  const side=Math.max(bounds.maxX-bounds.minX,bounds.maxY-bounds.minY)*1.04;
  const cx=(bounds.minX+bounds.maxX)/2,cy=(bounds.minY+bounds.maxY)/2;
  return {x:cx-side/2,y:cy-side/2,side,area,project};
}

// Signed-area centroid of a ring (lon/lat space).
export function ringCentroid(ring) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i], [x1, y1] = ring[i + 1];
    const f = x0 * y1 - x1 * y0;
    a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
  }
  a /= 2;
  if (!a) return ring[0];
  return [cx / (6 * a), cy / (6 * a)];
}
export function geometryCentroid(geometry) {
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let best = null, bestArea = -1;
  for (const poly of polys) {
    const ring = poly[0];
    let a = 0;
    for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    if (Math.abs(a) > bestArea) { bestArea = Math.abs(a); best = ring; }
  }
  return ringCentroid(best);
}
export function pointInPolygon([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// WCAG relative luminance of a #rrggbb colour, used only to pick a
// boundary stroke tone that stays legible against the uniform fill,
// whatever colour a profile's anchor county happens to carry.
function relativeLuminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? '').trim());
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function starPoints(cx, cy, rOuter, rInner) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? rInner : rOuter;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

// Build the render model. Returns { ok: false } when the asset cannot
// support an honest map (missing, no counties, anchor absent) - the
// caller then shows the placeholder.
export const GEO_MAP_STYLE = Object.freeze({
  selected:'#DCEBDC', neighbor:'#F5F3EC', anchor:'#B8D1BA',
  countyLine:'#64796D', stateLine:'#547B87', areaOutline:'#365D46',
  areaOutlineHalo:'#FFFEFA', anchorLine:'#365D46',
  fullOpacity:1, frameOpacity:0.70, fadeStart:0.85,
});

export function buildGeoMapModel({ geometry, colors: _colors, anchorKey, includedCountyKeys } = {}) {
  const counties = geometry?.counties;
  if (!Array.isArray(counties) || !counties.length || !geometry.states) return { ok: false, reason: 'geometry asset missing or empty' };
  const anchor = counties.find(c => c.key === anchorKey);
  if (!anchor) return { ok: false, reason: `anchor county ${anchorKey} not in geometry asset` };
  const requested = includedCountyKeys ? new Set(includedCountyKeys) : null;
  const included = counties.filter(c => requested ? requested.has(c.key) : !!c.included);
  if (!included.length) return { ok: false, reason: 'no search-area counties in geometry asset' };
  const proj = makeProjection(counties);
  const includedKeys=new Set(included.map(c=>c.key));
  if(!includedKeys.has(anchorKey))return {ok:false,reason:`anchor county ${anchorKey} is not in the selected search area`};
  const adjacent=adjacentCountyKeys(counties,includedKeys);
  const viewport=squareViewport(counties,includedKeys,adjacent,proj.project);
  if(!viewport)return {ok:false,reason:'selected area has no usable county bounds'};
  const visible=counties.filter(c=>{const b=countyBounds([c]);return b&&intersectsSquare(b,viewport)});
  const visibleKeys=new Set(visible.map(c=>c.key));
  const countyModels = visible.map(c => ({
    key: c.key, name: c.name, state: c.state, included: includedKeys.has(c.key),
    anchor: c.key===anchorKey,
    fill: c.key===anchorKey?GEO_MAP_STYLE.anchor:includedKeys.has(c.key)?GEO_MAP_STYLE.selected:GEO_MAP_STYLE.neighbor,
    paths: geometryPaths(c.geometry, proj.project),
  }));
  const stateModels = Object.entries(geometry.states).filter(([key])=>visible.some(c=>c.state===key)).map(([key, s]) => ({
    key, name: s.name,
    paths: (s.outline || []).map(line => linePath(line, proj.project)),
    label: stateLabelPosition(visible.filter(c => c.state === key), proj),
  }));
  const [alon, alat] = geometryCentroid(anchor.geometry);
  const [ax, ay] = proj.project([alon, alat]);
  return {
    ok: true, projection:proj,
    viewBox: `${viewport.x.toFixed(3)} ${viewport.y.toFixed(3)} ${viewport.side.toFixed(3)} ${viewport.side.toFixed(3)}`,
    frame:viewport,
    width: viewport.side, height: viewport.side,
    areaFill:GEO_MAP_STYLE.selected,
    anchorFill:GEO_MAP_STYLE.anchor,
    areaStroke:GEO_MAP_STYLE.countyLine,
    areaOutlinePaths:selectedAreaBoundaryPaths(included,proj.project),
    counties: countyModels,
    includedCount: included.length,
    neighborCount: countyModels.filter(c=>!c.included).length,
    states: stateModels,
    visibleCountyCount:visibleKeys.size,
    anchor: {
      key: anchor.key, name: anchor.name,
      paths: geometryPaths(anchor.geometry, proj.project),
      marker: { x:ax, y:ay, outerRadius:viewport.side*.029, innerRadius:viewport.side*.013 },
      centroidLonLat: [alon, alat],
      geometry: anchor.geometry,
    },
  };
}

function stateLabelPosition(stateCounties, proj) {
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const c of stateCounties) eachCoord(c.geometry, ([lon, lat]) => { if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon; if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat; });
  const [x, y] = proj.project([minLon + (maxLon - minLon) * 0.16, minLat + (maxLat - minLat) * 0.55]);
  return { x, y };
}

// The card's inner HTML: title block, the SVG map, and the legend.
// Pure string building - no DOM or handlers; the anchor pulse is CSS-only.
export function geoMapSvg(model) {
  const neighbors = model.counties.filter(c => !c.included).map(c => c.paths.map(d => `<path d="${d}"/>`).join('')).join('');
  const included = model.counties.filter(c => c.included && !c.anchor).map(c => c.paths.map(d => `<path d="${d}"/>`).join('')).join('');
  const states = model.states.map(s => s.paths.map(d => `<path d="${d}"/>`).join('')).join('');
  const labels = '';
  const anchorPaths = model.anchor.paths.map(d => `<path d="${d}"/>`).join('');
  const areaOutlineHalo=(model.areaOutlinePaths||[]).map(d=>`<path d="${d}"/>`).join('');
  const areaOutline=(model.areaOutlinePaths||[]).map(d=>`<path d="${d}"/>`).join('');
  const marker=model.anchor.marker, f=model.frame, maskId=`geo-frame-fade-${model.anchor.key.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`;
  const strip=f.side*0.15;
  const pulseRadius=marker.outerRadius*1.2;
  const anchorPulses=[0,1].map(i=>`<circle class="geo-anchor-pulse" cx="${marker.x}" cy="${marker.y}" r="${pulseRadius}" style="animation-delay:${i?-1.1:0}s"/>`).join('');
  return `<svg class="geo-svg" viewBox="${model.viewBox}" role="img" aria-label="Regional map of ${model.includedCount} selected counties, outlined around the outside. State borders are shown in blue-green over county lines. ${esc(model.anchor.name)} is marked with a pulsing double-ring anchor.">
    <defs>
      <linearGradient id="${maskId}-left"><stop offset="0" stop-color="#D9D9D9"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient>
      <linearGradient id="${maskId}-right" x1="1" x2="0"><stop offset="0" stop-color="#D9D9D9"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient>
      <linearGradient id="${maskId}-top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D9D9D9"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient>
      <linearGradient id="${maskId}-bottom" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#D9D9D9"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient>
      <mask id="${maskId}" x="${f.x}" y="${f.y}" width="${f.side}" height="${f.side}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" mask-type="luminance">
        <rect x="${f.x}" y="${f.y}" width="${f.side}" height="${f.side}" fill="#FFFFFF"/>
        <rect x="${f.x}" y="${f.y}" width="${strip}" height="${f.side}" fill="url(#${maskId}-left)"/>
        <rect x="${f.x+f.side-strip}" y="${f.y}" width="${strip}" height="${f.side}" fill="url(#${maskId}-right)"/>
        <rect x="${f.x}" y="${f.y}" width="${f.side}" height="${strip}" fill="url(#${maskId}-top)"/>
        <rect x="${f.x}" y="${f.y+f.side-strip}" width="${f.side}" height="${strip}" fill="url(#${maskId}-bottom)"/>
      </mask>
    </defs>
    <g mask="url(#${maskId})">
      <g class="geo-neighbors">${neighbors}</g>
      <g class="geo-included">${included}</g>
      <g class="geo-anchor">${anchorPaths}</g>
      <g class="geo-area-outline-halo" aria-hidden="true">${areaOutlineHalo}</g>
      <g class="geo-area-outline" aria-hidden="true">${areaOutline}</g>
      <g class="geo-states">${states}</g>
      ${labels}
      <g class="geo-anchor-marker" aria-hidden="true">${anchorPulses}<circle cx="${marker.x}" cy="${marker.y}" r="${marker.outerRadius}" class="geo-anchor-halo"/><circle cx="${marker.x}" cy="${marker.y}" r="${marker.innerRadius}" class="geo-anchor-dot"/></g>
    </g>
  </svg>`;
}

export function geoMapCardHtml(model, { title, subtitle, anchorName }) {
  return `<div class="geo-head"><h3 class="geo-title">${esc(title)}</h3><p class="geo-sub">${esc(subtitle)}</p></div>
  <div class="geo-content">${geoMapSvg(model)}
    <aside class="geo-meta" aria-label="Search area map key">
      <span class="geo-meta-kicker">Active search area</span><strong class="geo-meta-count">${model.includedCount} counties</strong>
      <div class="geo-anchor-label"><span class="geo-anchor-key" aria-hidden="true"><i></i></span><span><small>Anchor county</small><strong>${esc(anchorName)}</strong></span></div>
      <ul class="geo-legend">
        <li><span class="geo-swatch geo-swatch-area" aria-hidden="true"></span>Selected counties</li>
        <li><span class="geo-swatch geo-swatch-other" aria-hidden="true"></span>Surrounding counties</li>
        <li><span class="geo-swatch geo-swatch-state" aria-hidden="true"></span>State boundary</li>
        <li><span class="geo-swatch geo-swatch-outline" aria-hidden="true"></span>Selected-area outline</li>
      </ul>
    </aside>
  </div>`;
}

// D4 placeholder: the card keeps its space and dimensions and says
// plainly that the map is not currently available - without implying
// the geographic profile itself is invalid.
export function geoMapPlaceholderHtml({ title, subtitle }) {
  return `<div class="geo-head"><h3 class="geo-title">${esc(title)}</h3><p class="geo-sub">${esc(subtitle)}</p></div>
  <div class="geo-placeholder" role="status">
    <p class="geo-placeholder-title">Map not currently available</p>
    <p>The county geometry for this area has not been prepared yet, so the map cannot be drawn. Additional preparation or configuration is needed before it can display correctly; the search area itself is unaffected, and the map will appear here automatically once its geometry is available.</p>
  </div>`;
}
