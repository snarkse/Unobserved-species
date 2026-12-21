import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGeoMapModel, geoMapSvg } from '../src/geo-map.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const artifactRoot = path.resolve(root, '..');
const [geometry, colors, config] = await Promise.all([
  readFile(path.join(root, 'data/county-geometry.json'), 'utf8').then(JSON.parse),
  readFile(path.join(root, 'data/county_colors.json'), 'utf8').then(JSON.parse),
  readFile(path.join(root, 'data/config.json'), 'utf8').then(JSON.parse),
]);
const anchorKey = `${config.centre.county}, ${config.centre.state}`;
const model = buildGeoMapModel({ geometry, colors, anchorKey });
if (!model.ok) throw new Error(`Current candidate map could not render: ${model.reason}`);

// Derive the outside edge of the selected multi-county region. Shared
// county edges occur twice and cancel; only the visible perimeter remains.
const included = new Set(geometry.counties.filter(c => c.included).map(c => c.key));
const pointKey = p => `${Number(p[0]).toFixed(5)},${Number(p[1]).toFixed(5)}`;
const edgeKey = (a, b) => [pointKey(a), pointKey(b)].sort().join('|');
const edgeCounts = new Map();
for (const county of geometry.counties.filter(c => included.has(c.key))) {
  const polygons = county.geometry.type === 'Polygon' ? [county.geometry.coordinates] : county.geometry.coordinates;
  for (const polygon of polygons) for (const ring of polygon) for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i], b = ring[i + 1], key = edgeKey(a, b);
    if (!edgeCounts.has(key)) edgeCounts.set(key, { count: 0, a, b });
    edgeCounts.get(key).count++;
  }
}
const perimeter = [...edgeCounts.values()].filter(edge => edge.count === 1).map(({ a, b }) => {
  const [x1, y1] = model.projection.project(a), [x2, y2] = model.projection.project(b);
  return `<path d="M${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}"/>`;
}).join('');

const baseMap = geoMapSvg(model);
const marker = model.anchor.marker;
const pulses = [0, 1].map(i => `<circle class="concept-pulse" cx="${marker.x}" cy="${marker.y}" r="${(marker.outerRadius * 1.25).toFixed(2)}" style="animation-delay:${i * -1.1}s"/>`).join('');
const annotatedMap = baseMap.replace(/(<g class="geo-anchor">.*?<\/g>)/s,
  `$1<g class="concept-area-edge concept-edge-halo">${perimeter}</g><g class="concept-area-edge">${perimeter}</g><g class="concept-pulses">${pulses}</g>`);

const positionedMap = annotatedMap.replace('<svg class="geo-svg" viewBox=', '<svg class="geo-svg" x="88" y="261" width="630" height="630" viewBox=');
const output = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1760" height="1010" viewBox="0 0 1760 1010" role="img" aria-labelledby="title desc">
<title id="title">Map card clarity refinements — proposal</title>
<desc id="desc">A review diagram based on the current adaptive county map in the 2B.2 candidate. It proposes a soft pulse around the anchor county marker, slightly stronger contrasting state borders, and an outside-only outline around the selected county area.</desc>
<style>
  .board{fill:#edf3f2}.card{fill:#E8E0C9;stroke:#B5A98D;stroke-width:1.4}.ink{fill:#3d3627}.muted{fill:#52645B}.serif{font-family:Georgia,'Times New Roman',serif}.sans{font-family:'DM Sans',Arial,sans-serif}
  .map-frame{fill:#f4f5ed;stroke:#d9e1d5;stroke-width:2}.geo-neighbors path{fill:#F5F3EC;stroke:#64796D;stroke-width:1px;stroke-opacity:.92;vector-effect:non-scaling-stroke}.geo-included path{fill:#DCEBDC;stroke:#64796D;stroke-width:1px;stroke-opacity:.92;vector-effect:non-scaling-stroke}.geo-states path{fill:none;stroke:#547B87;stroke-width:2.25px;stroke-opacity:.96;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}.geo-anchor path{fill:#B8D1BA;stroke:#365D46;stroke-width:1.5px;vector-effect:non-scaling-stroke}.geo-anchor-halo{fill:#fffefa;stroke:#365D46;stroke-width:.035}.geo-anchor-dot{fill:#365D46;stroke:#fffefa;stroke-width:.012}
  .concept-area-edge path{fill:none;stroke:#365D46;stroke-width:2.5px;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}.concept-edge-halo path{stroke:#fffefa;stroke-width:5px}.concept-pulse{fill:none;stroke:#365D46;stroke-width:2.4px;opacity:.42;vector-effect:non-scaling-stroke;transform-box:fill-box;transform-origin:center;animation:anchor-pulse 2.2s ease-out infinite}.concept-pulse:nth-child(2){animation-delay:-1.1s}@keyframes anchor-pulse{0%{transform:scale(.7);opacity:.5}100%{transform:scale(2.5);opacity:0}}
  .swatch-area{fill:#DCEBDC;stroke:#64796D;stroke-width:1.2}.swatch-neighbor{fill:#F5F3EC;stroke:#64796D;stroke-width:1.2}.swatch-anchor{fill:#B8D1BA;stroke:#365D46;stroke-width:1.2}.leader{fill:none;stroke:#7b887e;stroke-width:1.5;stroke-dasharray:5 5}.number{fill:#365D46}.number-text{fill:#fffefa;font:700 14px 'DM Sans',Arial,sans-serif;text-anchor:middle;dominant-baseline:central}.rule-line{stroke:#d5d0bf;stroke-width:1}
  @media (prefers-reduced-motion:reduce){.concept-pulse{animation:none;opacity:.24;transform:none}}
</style>
<rect class="board" width="1760" height="1010"/>
<text x="62" y="62" class="sans muted" font-size="13" font-weight="700" letter-spacing="2.4">MAP INSERT · DESIGN REVIEW</text>
<text x="62" y="108" class="serif ink" font-size="34">Clearer boundaries, a quieter anchor pulse</text>
<text x="64" y="137" class="sans muted" font-size="15">Proposal drawn on the current adaptive county map and candidate geometry · review only</text>

<!-- Map card proportions follow the current dashboard insert. -->
<rect x="58" y="174" width="1012" height="770" rx="18" class="card"/>
<text x="88" y="220" class="serif ink" font-size="23">Home Base · 35 Counties</text>
<text x="89" y="243" class="sans muted" font-size="13">Twin Cities Search Area · Minnesota &amp; Wisconsin</text>
<rect x="88" y="261" width="630" height="630" rx="18" class="map-frame"/>
${positionedMap}

<text x="756" y="292" class="sans muted" font-size="11" font-weight="700" letter-spacing="1.6">ACTIVE SEARCH AREA</text>
<text x="756" y="328" class="serif ink" font-size="25">35 counties</text>
<g transform="translate(756 363)"><circle r="14" fill="#fffefa" stroke="#B8D1BA" stroke-width="3"/><circle r="8" fill="none" stroke="#365D46" stroke-width="1.5"/><circle r="3" fill="#365D46"/></g>
<text x="782" y="360" class="sans muted" font-size="10">ANCHOR COUNTY</text>
<text x="782" y="380" class="sans ink" font-size="14" font-weight="700">Ramsey, Minnesota</text>
<line x1="756" y1="411" x2="1038" y2="411" class="rule-line"/>

<text x="756" y="445" class="sans ink" font-size="13" font-weight="700">Map key</text>
<rect x="758" y="464" width="16" height="16" rx="4" class="swatch-area"/><text x="785" y="477" class="sans ink" font-size="12">Selected counties</text>
<rect x="758" y="490" width="16" height="16" rx="4" class="swatch-neighbor"/><text x="785" y="503" class="sans ink" font-size="12">Surrounding counties</text>
<rect x="758" y="516" width="16" height="16" rx="4" class="swatch-anchor"/><text x="785" y="529" class="sans ink" font-size="12">Anchor county</text>
<line x1="758" y1="552" x2="774" y2="552" stroke="#547B87" stroke-width="3"/><text x="785" y="556" class="sans ink" font-size="12">State boundary</text>
<line x1="758" y1="578" x2="774" y2="578" stroke="#365D46" stroke-width="2.6"/><text x="785" y="582" class="sans ink" font-size="12">Selected-area outline</text>
<circle cx="766" cy="606" r="5" fill="none" stroke="#365D46" stroke-width="1.8" opacity=".38"/><text x="785" y="610" class="sans ink" font-size="12">Anchor pulse (animation)</text>
<text x="756" y="660" class="sans muted" font-size="11">Selected-area outline traces only</text>
<text x="756" y="677" class="sans muted" font-size="11">the outside edge; county lines stay</text>
<text x="756" y="694" class="sans muted" font-size="11">light inside the highlighted region.</text>

<!-- Numbered notes explain each proposed change. -->
<rect x="1110" y="174" width="592" height="770" rx="18" fill="#f8faf8" stroke="#d3dfdc" stroke-width="1.4"/>
<text x="1150" y="225" class="sans muted" font-size="11" font-weight="700" letter-spacing="1.8">PROPOSED ADJUSTMENTS</text>
<circle cx="1172" cy="290" r="18" class="number"/><text x="1172" y="290" class="number-text">1</text>
<text x="1210" y="286" class="serif ink" font-size="20">Pulse on the anchor</text>
<text x="1210" y="314" class="sans muted" font-size="14">Soft, slow rings expand around the existing</text>
<text x="1210" y="335" class="sans muted" font-size="14">double-ring marker, then fade in the current</text>
<text x="1210" y="356" class="sans muted" font-size="14">deep green. The center marker stays visible.</text>
<line x1="1150" y1="390" x2="1660" y2="390" class="rule-line"/>

<circle cx="1172" cy="443" r="18" class="number"/><text x="1172" y="443" class="number-text">2</text>
<text x="1210" y="439" class="serif ink" font-size="20">State borders stand apart</text>
<text x="1210" y="467" class="sans muted" font-size="14">A slightly heavier blue-green stroke sits</text>
<text x="1210" y="488" class="sans muted" font-size="14">above the finer county lines while staying</text>
<text x="1210" y="509" class="sans muted" font-size="14">subtle against both selected and nearby fills.</text>
<line x1="1150" y1="543" x2="1660" y2="543" class="rule-line"/>

<circle cx="1172" cy="596" r="18" class="number"/><text x="1172" y="596" class="number-text">3</text>
<text x="1210" y="592" class="serif ink" font-size="20">Selected area gets an outside edge</text>
<text x="1210" y="620" class="sans muted" font-size="14">A narrow pale halo and green outline trace</text>
<text x="1210" y="641" class="sans muted" font-size="14">the union of selected counties. Internal</text>
<text x="1210" y="662" class="sans muted" font-size="14">county divisions remain thin and readable.</text>
<line x1="1150" y1="697" x2="1660" y2="697" class="rule-line"/>

<text x="1150" y="744" class="sans muted" font-size="11" font-weight="700" letter-spacing="1.4">VISUAL PRIORITY</text>
<line x1="1152" y1="780" x2="1192" y2="780" stroke="#547B87" stroke-width="3"/><text x="1208" y="785" class="sans ink" font-size="13">State boundary · slate blue</text>
<line x1="1152" y1="812" x2="1192" y2="812" stroke="#365D46" stroke-width="2.4"/><text x="1208" y="817" class="sans ink" font-size="13">Area perimeter · distinct outline</text>
<line x1="1152" y1="844" x2="1192" y2="844" stroke="#64796D" stroke-width="1"/><text x="1208" y="849" class="sans ink" font-size="13">County lines · light internal detail</text>
<text x="1150" y="901" class="sans muted" font-size="12">The map remains static apart from the anchor pulse.</text>
</svg>`;

const outPath = path.join(artifactRoot, 'map-card-clarity-review.svg');
await writeFile(outPath, output, 'utf8');
console.log(`Wrote ${outPath}`);
