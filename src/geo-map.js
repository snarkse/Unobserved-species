/* Twin Cities Unobserved Species Search - static geographic map card
 * (Refined Balanced Dashboard, milestone 4)
 *
 * PRESENTATION ONLY, and static by construction: this module renders
 * an inline SVG from the prepared geometry asset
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
 * Fill treatment (final refinement, 2026-11-30): the search area
 * renders in ONE uniform fill - the anchor county's own assigned
 * colour from the colours file - so the map stays legible at mobile
 * sizes, with the anchor kept distinct by its outline and star. The
 * per-county colour assignments in the data are NOT changed or
 * collapsed; only this renderer's fill choice is uniform. (The
 * per-county colours still appear in the Information view's county
 * key, which is a different presentation and is untouched.)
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
export function buildGeoMapModel({ geometry, colors, anchorKey } = {}) {
  const counties = geometry?.counties;
  if (!Array.isArray(counties) || !counties.length || !geometry.states) return { ok: false, reason: 'geometry asset missing or empty' };
  const anchor = counties.find(c => c.key === anchorKey);
  if (!anchor) return { ok: false, reason: `anchor county ${anchorKey} not in geometry asset` };
  const included = counties.filter(c => c.included);
  if (!included.length) return { ok: false, reason: 'no search-area counties in geometry asset' };
  for (const c of included) if (!colors?.[c.key]?.hex) return { ok: false, reason: `no colour assignment for ${c.key}` };
  if (!colors?.[anchorKey]?.hex) return { ok: false, reason: `no colour assignment for anchor county ${anchorKey}` };
  const proj = makeProjection(counties);
  // One uniform fill for the whole search area: the anchor county's
  // assigned colour (validated present above). The stroke tone follows
  // the fill's luminance so internal county boundaries stay legible
  // against any anchor colour a future profile might carry.
  const areaFill = colors[anchorKey].hex;
  const areaStroke = relativeLuminance(areaFill) > 0.32 ? 'rgba(20,30,25,.5)' : 'rgba(250,246,230,.55)';
  const countyModels = counties.map(c => ({
    key: c.key, name: c.name, state: c.state, included: !!c.included,
    fill: c.included ? areaFill : null,
    paths: geometryPaths(c.geometry, proj.project),
  }));
  const stateModels = Object.entries(geometry.states).map(([key, s]) => ({
    key, name: s.name,
    paths: (s.outline || []).map(line => linePath(line, proj.project)),
    label: stateLabelPosition(counties.filter(c => c.state === key), proj),
  }));
  const [alon, alat] = geometryCentroid(anchor.geometry);
  const [ax, ay] = proj.project([alon, alat]);
  return {
    ok: true,
    viewBox: `0 0 ${proj.width.toFixed(2)} ${proj.height.toFixed(2)}`,
    width: proj.width, height: proj.height,
    areaFill,
    areaStroke,
    counties: countyModels,
    includedCount: included.length,
    neighborCount: counties.length - included.length,
    states: stateModels,
    anchor: {
      key: anchor.key, name: anchor.name,
      paths: geometryPaths(anchor.geometry, proj.project),
      star: { x: ax, y: ay, points: starPoints(ax, ay, Math.max(0.09, proj.width * 0.023), Math.max(0.036, proj.width * 0.0092)) },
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
// Pure string building - no DOM, no handlers.
export function geoMapSvg(model) {
  const neighbors = model.counties.filter(c => !c.included).map(c => c.paths.map(d => `<path d="${d}"/>`).join('')).join('');
  const included = model.counties.filter(c => c.included).map(c => c.paths.map(d => `<path d="${d}" fill="${c.fill}"/>`).join('')).join('');
  const states = model.states.map(s => s.paths.map(d => `<path d="${d}"/>`).join('')).join('');
  const labels = model.states.map(s => `<text x="${s.label.x.toFixed(2)}" y="${s.label.y.toFixed(2)}" class="geo-state-label">${esc(s.key)}</text>`).join('');
  const anchorPaths = model.anchor.paths.map(d => `<path d="${d}"/>`).join('');
  return `<svg class="geo-svg" viewBox="${model.viewBox}" role="img" aria-label="Map of the search area: ${model.includedCount} counties shown in the anchor county colour, anchor county ${esc(model.anchor.name)} outlined and starred">
    <g class="geo-neighbors">${neighbors}</g>
    <g class="geo-included" style="--geo-area-stroke:${model.areaStroke}">${included}</g>
    <g class="geo-states">${states}</g>
    ${labels}
    <g class="geo-anchor">${anchorPaths}<polygon points="${model.anchor.star.points}" class="geo-star"/></g>
  </svg>`;
}

export function geoMapCardHtml(model, { title, subtitle, anchorName }) {
  return `<div class="geo-head"><h3 class="geo-title">${esc(title)}</h3><p class="geo-sub">${esc(subtitle)}</p></div>
  ${geoMapSvg(model)}
  <ul class="geo-legend">
    <li><span class="geo-swatch geo-swatch-star" aria-hidden="true">★</span>Anchor county (${esc(anchorName)})</li>
    <li><span class="geo-swatch geo-swatch-area" style="background:${model.areaFill}" aria-hidden="true"></span>Search area (${model.includedCount} counties)</li>
    <li><span class="geo-swatch geo-swatch-other" aria-hidden="true"></span>Other counties</li>
    <li><span class="geo-swatch geo-swatch-state" aria-hidden="true"></span>State boundary</li>
  </ul>`;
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
