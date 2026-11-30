/* Phase 2 §5 (owner-approved, 2026-11-30): the page-size selector.
 *
 * The fixed "20 per page" label is replaced by a working selector
 * (10 / 20 / 50 / 100). The behavior itself - immediate re-render at
 * the new size, pagination reset to page one, persistence across
 * primary-page navigation, and interaction with filters/sorting -
 * is exercised end-to-end in the browser suite; these unit tests pin
 * the contract the browser behavior rests on: the selector's markup
 * and options, the app state it drives (an in-memory pageSize, never
 * a storage key), renderList slicing by that state, and the change
 * handler's page reset. Ranking, ordering, filtering, sorting, and
 * saved-target behavior are untouched by the change (their code is
 * not referenced by any of these pins).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');

test('page size: the selector offers exactly 10 / 20 / 50 / 100 with 20 preselected', () => {
  const m = /<select id="page-size-select"[^>]*>([\s\S]*?)<\/select>/.exec(html);
  assert.ok(m, 'selector present in the list heading');
  const options = [...m[1].matchAll(/<option value="(\d+)"([^>]*)>/g)].map(x => ({ value: Number(x[1]), selected: x[2].includes('selected') }));
  assert.deepEqual(options.map(o => o.value), [10, 20, 50, 100]);
  assert.deepEqual(options.filter(o => o.selected).map(o => o.value), [20], '20 remains the default');
  assert.ok(html.includes('aria-label="Species per page"'), 'the selector is labelled for assistive technology');
  assert.ok(!html.includes('20 per page'), 'the fixed label is gone');
});

test('page size: the app state is the four options, held in memory only', () => {
  assert.ok(app.includes('const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];'), 'the option set is declared once');
  assert.ok(app.includes('let pageSize = 20;'), 'page size state starts at the established default');
  // No storage key is created for the selection: nothing in the app
  // persists anything under a page-size key.
  assert.ok(!/localStorage\.setItem\([^)]*page/i.test(app), 'no page-size value is written to localStorage');
  assert.ok(!app.includes("tcus-page"), 'no page-size storage key exists');
});

test('page size: renderList slices and paginates by the selected size', () => {
  assert.ok(app.includes('Math.ceil(total/pageSize)'), 'page count derives from the selected size');
  assert.ok(app.includes('list.slice(start,start+pageSize)'), 'the rendered slice uses the selected size');
  assert.ok(app.includes('const start=(page-1)*pageSize'), 'the slice offset uses the selected size');
});

test('page size: changing the selector updates the size and resets pagination to page one', () => {
  const at = app.indexOf("$('#page-size-select')?.addEventListener('change'");
  assert.ok(at >= 0, 'the change handler is wired in init');
  const handler = app.slice(at, at + 220);
  assert.ok(handler.includes('PAGE_SIZE_OPTIONS.includes(v)'), 'only the four offered sizes are accepted');
  assert.ok(handler.includes('pageSize=v'), 'the state updates immediately');
  assert.ok(handler.includes('page=1'), 'pagination resets to page one');
  assert.ok(handler.includes('renderList()'), 'the already-loaded list re-renders at once - no request is made');
});
