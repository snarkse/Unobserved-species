/* Data-layer behaviour regression tests (acceptance 12): retry rules,
 * Retry-After parsing, the 1,100 ms scheduler constants, and the
 * sliding-window pagination safeguard. All fetch traffic is stubbed;
 * nothing here touches the network. The scheduler enforces real 1,100 ms
 * spacing, so this file intentionally keeps request counts small.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDataModule, installFetchStub, jsonResponse } from './helpers.mjs';

const EXTRA = 'export { allPages };';

test('scheduler constants are unchanged: 1,100 ms spacing, 5 attempts, 30 s timeout', async () => {
  const data = await loadDataModule(EXTRA);
  assert.equal(data.MIN_SPACING_MS, 1100);
  assert.equal(data.MAX_ATTEMPTS, 5);
  assert.equal(data.REQUEST_TIMEOUT_MS, 30000);
});

test('higher-taxonomy lookup uses one autocomplete request and caches the lightweight result', async () => {
  const data = await loadDataModule(EXTRA);
  const calls = installFetchStub(url => {
    assert.equal(url.pathname, '/v1/taxa/autocomplete');
    assert.equal(url.searchParams.get('q'), 'Orchidaceae');
    return jsonResponse([{ id: 47126, rank: 'family', name: 'Orchidaceae', preferred_common_name: 'orchids', ancestor_ids: [47126, 47125] }]);
  });
  const first = await data.lookupHigherTaxa('Orchidaceae');
  const second = await data.lookupHigherTaxa('Orchidaceae');
  assert.equal(first[0].id, 47126);
  assert.equal(first[0].rank, 'family');
  assert.deepEqual(second, first);
  assert.equal(calls.length, 1);
});

test('HTTP 403 is never retried and surfaces its response body as diagnostics', async () => {
  const data = await loadDataModule(EXTRA);
  const calls = installFetchStub(() => jsonResponse('Result window is too large, page x size must be less than or equal to [10000]', { status: 403 }));
  await assert.rejects(
    data.apiGet('observations', { page: 60 }),
    err => err instanceof data.ApiError && err.status === 403 && /Result window is too large/.test(err.bodySnippet)
  );
  assert.equal(calls.length, 1);
});

test('HTTP 429 is retried and a later success is returned', async () => {
  const data = await loadDataModule(EXTRA);
  let n = 0;
  const calls = installFetchStub(() => (++n === 1
    ? jsonResponse('slow down', { status: 429, headers: { 'Retry-After': '0' } })
    : jsonResponse({ total_results: 0, results: [] })));
  const out = await data.apiGet('observations/species_counts', { place_id: 13467 });
  assert.deepEqual(out.results, []);
  assert.equal(calls.length, 2);
});

test('temporary 5xx is retried up to the attempt limit, then throws ApiError', async () => {
  const data = await loadDataModule(EXTRA);
  const calls = installFetchStub(() => jsonResponse('upstream error', { status: 503, headers: { 'Retry-After': '0' } }));
  await assert.rejects(
    data.apiGet('taxa', {}, undefined, { maxAttempts: 2 }),
    err => err instanceof data.ApiError && err.status === 503
  );
  assert.equal(calls.length, 2);
});

test('parseRetryAfter handles seconds, HTTP-dates, and junk', async () => {
  const data = await loadDataModule(EXTRA);
  assert.equal(data.parseRetryAfter('2'), 2000);
  assert.equal(data.parseRetryAfter('0'), 0);
  assert.equal(data.parseRetryAfter(null), null);
  assert.equal(data.parseRetryAfter(''), null);
  assert.equal(data.parseRetryAfter('not a date'), null);
  const now = Date.now();
  const dateMs = data.parseRetryAfter(new Date(now + 3000).toUTCString(), now);
  assert.ok(dateMs >= 1500 && dateMs <= 3000, `HTTP-date Retry-After parsed to ${dateMs} ms`);
});

test('plain paging still walks page numbers for non-observation endpoints', async () => {
  const data = await loadDataModule(EXTRA);
  const calls = installFetchStub(url => {
    const page = Number(url.searchParams.get('page') || 1);
    const rows = Array.from({ length: page === 1 ? 200 : 50 }, (_, i) => ({ id: (page - 1) * 200 + i + 1 }));
    return jsonResponse({ total_results: 250, results: rows });
  });
  const rows = await data.allPages('observations/species_counts', { place_id: 13467 }, {});
  assert.equal(rows.length, 250);
  assert.deepEqual(calls.map(u => u.searchParams.get('page')), ['1', '2']);
});

test('sliding-window paging follows id_above and the shrinking total_results', async () => {
  const data = await loadDataModule(EXTRA);
  const all = Array.from({ length: 450 }, (_, i) => ({ id: i + 1 }));
  const calls = installFetchStub(url => {
    const idAbove = Number(url.searchParams.get('id_above') || 0);
    const remaining = all.filter(r => r.id > idAbove);
    // The live API reports total_results as the rows remaining after the
    // window; the loop must end on the short page, not on that total.
    return jsonResponse({ total_results: remaining.length, results: remaining.slice(0, 200) });
  });
  const rows = await data.allPages('observations', { place_id: 13467 }, {});
  assert.equal(rows.length, 450);
  assert.equal(rows[449].id, 450);
  assert.deepEqual(calls.map(u => u.searchParams.get('id_above')), [null, '200', '400']);
  assert.ok(calls.every(u => u.searchParams.get('page') === '1'));
  assert.ok(calls.every(u => u.searchParams.get('order_by') === 'id'));
});

test('sliding-window paging fails loudly when the window cannot advance', async () => {
  const data = await loadDataModule(EXTRA);
  installFetchStub(() => jsonResponse({
    total_results: 400,
    results: Array.from({ length: 200 }, (_, i) => ({ id: i + 1 }))
  }));
  await assert.rejects(data.allPages('observations', {}, {}), /Sliding-window paging on observations stalled/);
});

test('sliding-window paging refuses a partial dataset at the request limit', async () => {
  const data = await loadDataModule(EXTRA);
  const all = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1 }));
  installFetchStub(url => {
    const idAbove = Number(url.searchParams.get('id_above') || 0);
    const remaining = all.filter(r => r.id > idAbove);
    return jsonResponse({ total_results: remaining.length, results: remaining.slice(0, 200) });
  });
  await assert.rejects(
    data.allPages('observations', {}, { maxPages: 2 }),
    /reached the 2-request limit with results still outstanding/
  );
});
