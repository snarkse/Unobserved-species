/* Mobile Home compaction (owner-approved, 2026-11-30): Option A
 * (the county-area map card as a compact strip on mobile) and the
 * A2 sample (the count column's pills stack collapsible on mobile).
 * Both are mobile-only (max-width:760px); desktop rendering is
 * unchanged. These tests pin the structure against the real markup,
 * app source, and stylesheet; the rendered behaviour is covered by
 * the browser suite's phase2-mobile group.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');

// The mobile blocks for this feature live after the section banner.
const section = css.slice(css.indexOf('Mobile Home compaction'));
const mobileBlocks = [...section.matchAll(/@media\(max-width:760px\)\{([\s\S]*?)\n\}/g)].map(m => m[1]).join('\n');

// --- Option A: the map strip ---------------------------------------

test('mobile map: the strip rules live only inside the mobile media block', () => {
  assert.ok(mobileBlocks.includes('.geo-svg{height:78px'), 'county SVG pinned to the strip height on mobile');
  assert.ok(mobileBlocks.includes('.geo-map-card{min-height:0'), 'the desktop min-height is released on mobile');
  assert.ok(!section.slice(0, section.indexOf('@media')).includes('.geo-svg{height:78px'), 'no strip height outside the media block');
});

test('mobile map: the legend condenses to the anchor and search-area entries', () => {
  assert.ok(mobileBlocks.includes('.geo-legend li:nth-child(3),.geo-legend li:nth-child(4){display:none}'), 'entries 3 and 4 (Other counties, State boundary) drop on mobile');
  assert.ok(mobileBlocks.includes('.geo-legend{display:flex;flex-wrap:nowrap'), 'the remaining entries sit on one line');
});

// --- A2: the collapsible pills stack -------------------------------

test('pills markup: the summary row and the details wrapper wrap the stack, Sync outside', () => {
  const stack = html.slice(html.indexOf('id="count-pills"'), html.indexOf('</section>', html.indexOf('id="count-pills"')));
  const syncAt = stack.indexOf('id="sync-button"');
  const summaryAt = stack.indexOf('id="pills-toggle"');
  const detailsAt = stack.indexOf('id="pills-details"');
  const chipsAt = stack.indexOf('context-chips');
  const metaAt = stack.indexOf('id="sync-meta"');
  assert.ok(syncAt >= 0 && summaryAt > syncAt, 'summary row beneath the Sync button');
  assert.ok(detailsAt > summaryAt, 'details wrapper beneath the summary row');
  assert.ok(chipsAt > detailsAt && metaAt > chipsAt, 'chips then Last sync line inside the wrapper');
  assert.equal((html.match(/id="pills-toggle"/g) || []).length, 1, 'exactly one pills toggle');
  assert.equal((html.match(/id="pills-details"/g) || []).length, 1, 'exactly one pills details wrapper');
  assert.equal((html.match(/id="pills-summary-text"/g) || []).length, 1, 'exactly one summary text element');
});

test('pills markup: the toggle is a real button wired to the details region', () => {
  assert.ok(html.includes('<button type="button" class="pills-toggle" id="pills-toggle" aria-expanded="false" aria-controls="pills-details">Details</button>'), 'button with aria-expanded=false and aria-controls=pills-details');
});

test('pills css: desktop defaults keep the previous rendering exactly', () => {
  assert.ok(/\.pills-summary\{display:none\}/.test(section), 'summary row never renders by default');
  assert.ok(/\.pills-details\{display:contents\}/.test(section), 'wrapper is display:contents by default, so the stack lays out as before');
});

test('pills css: on mobile the stack is hidden until opened, and the summary text steps aside when open', () => {
  assert.ok(mobileBlocks.includes('.pills-summary{display:flex'), 'summary row renders on mobile');
  assert.ok(mobileBlocks.includes('.count-pills .pills-details{display:none}'), 'detail stack display:none on mobile (out of layout and the accessibility tree)');
  assert.ok(mobileBlocks.includes('.count-pills.pills-open .pills-details{display:flex'), 'open state restores the stack');
  assert.ok(mobileBlocks.includes('.count-pills.pills-open .pills-summary-text{display:none}'), 'summary text hides while open, so the Last sync line is not duplicated');
  assert.ok(mobileBlocks.includes('.pills-toggle{flex:0 0 auto;min-height:40px'), 'toggle tap target is at least 40px tall');
});

test('pills app: the summary text is written at the existing sync-meta write points, not observed', () => {
  assert.ok(app.includes('function setSyncMeta(text)'), 'a single writer mirrors #sync-meta into the summary');
  assert.ok(!app.includes("$('#sync-meta').textContent"), 'no direct #sync-meta writes remain outside the mirroring writer');
  assert.ok(app.includes("setSyncMeta('Refreshing from iNaturalist…')"), 'the refresh-start write goes through the mirror');
  assert.ok(app.includes("setSyncMeta(p.unit==='counties'"), 'county and phase progress go through the mirror');
  assert.ok(app.includes('`${p.label}: ${p.loaded.toLocaleString()}'), 'the current phase label and progress are shown');
  assert.ok(!app.includes('MutationObserver'), 'no MutationObserver was added for the mirror');
});

test('pills app: the toggle flips the open class, aria-expanded, and its label; nothing is stored', () => {
  assert.ok(app.includes("$('#pills-toggle')"), 'the app wires the toggle');
  assert.ok(app.includes("classList.toggle('pills-open')"), 'toggling flips .pills-open on the stack');
  assert.ok(app.includes("setAttribute('aria-expanded',String(open))"), 'aria-expanded follows the state');
  assert.ok(app.includes("'Hide details':'Details'"), 'the label flips between Details and Hide details');
  assert.ok(!/pills-(open|toggle|summary)[^;]*localStorage|localStorage[^;]*pills/.test(app), 'no storage key is written for the collapse state');
});
