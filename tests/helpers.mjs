/* Shared test helpers: fixtures, storage stand-ins, and fetch stubbing.
 *
 * The storage stand-ins are faithful in the ways the data layer depends
 * on: IndexedDB values are structured-cloned on write and on read (no
 * shared references), requests complete asynchronously, and transactions
 * fire oncomplete only after their queued operations finish. They are
 * still stand-ins: a real browser's IndexedDB engine gets its proof only
 * from running the app itself.
 */
import { readFile, writeFile, unlink } from 'node:fs/promises';

let counter = 0;

export async function loadConfig() {
  const text = await readFile(new URL('../data/config.json', import.meta.url), 'utf8');
  return JSON.parse(text);
}

// A small two-county configuration derived from the real one (same data
// subject, first two counties) so refreshData integration tests stay
// fast: the request scheduler's 1,100 ms spacing makes every request
// cost real time.
export function smallConfig(config, subjectOverride = null) {
  const copy = JSON.parse(JSON.stringify(config));
  copy.area = { ...copy.area, counties: copy.area.counties.slice(0, 2), county_count: 2 };
  if (subjectOverride) copy.data_subject = { ...copy.data_subject, ...subjectOverride };
  return copy;
}

// Loads src/data.js as a fresh module instance (fresh scheduler and
// profile state), optionally with extra export lines appended so tests
// can reach internals the app itself does not export. The copy lives in
// src/ so its relative import of ./profiles.js resolves exactly as in
// production; it is deleted again once the module has been imported.
export async function loadDataModule(extraExports = '') {
  const srcUrl = new URL('../src/data.js', import.meta.url);
  const code = await readFile(srcUrl, 'utf8');
  const tmpUrl = new URL(`../src/.data-under-test-${process.pid}-${counter++}.mjs`, import.meta.url);
  await writeFile(tmpUrl, `${code}\n${extraExports}\n`);
  try {
    // tmpUrl is already a file: URL. Converting its Windows pathname back
    // into a URL produces a malformed file:///C:/C:/... path on Windows.
    return await import(tmpUrl.href);
  } finally {
    await unlink(tmpUrl).catch(() => {});
  }
}

export function installFakeLocalStorage() {
  const map = new Map();
  globalThis.localStorage = {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: key => { map.delete(key); },
    clear: () => map.clear()
  };
  return map;
}

export function installFakeIndexedDB() {
  const databases = new Map(); // db name -> Map(store name -> Map(key -> value))
  const storesFor = name => {
    if (!databases.has(name)) databases.set(name, new Map());
    return databases.get(name);
  };
  const storeFor = (name, storeName) => {
    const stores = storesFor(name);
    if (!stores.has(storeName)) stores.set(storeName, new Map());
    return stores.get(storeName);
  };
  function makeDb(name) {
    return {
      name,
      createObjectStore(storeName) { storeFor(name, storeName); return {}; },
      transaction(storeName) {
        const store = storeFor(name, storeName);
        const tx = { oncomplete: null, onerror: null, error: null };
        let pending = 0;
        let completed = false;
        const maybeComplete = () => {
          if (pending === 0 && !completed) { completed = true; queueMicrotask(() => tx.oncomplete?.()); }
        };
        const schedule = fn => {
          pending++;
          queueMicrotask(() => { fn(); pending--; maybeComplete(); });
        };
        queueMicrotask(maybeComplete);
        tx.objectStore = () => ({
          get(key) {
            const req = { result: undefined, error: null, onsuccess: null, onerror: null };
            schedule(() => {
              req.result = store.has(key) ? structuredClone(store.get(key)) : undefined;
              req.onsuccess?.();
            });
            return req;
          },
          put(value, key) { schedule(() => { store.set(key, structuredClone(value)); }); return {}; },
          delete(key) { schedule(() => { store.delete(key); }); return {}; }
        });
        return tx;
      }
    };
  }
  globalThis.indexedDB = {
    open(name) {
      const req = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
      const isNew = !databases.has(name);
      queueMicrotask(() => {
        req.result = makeDb(name);
        if (isNew) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    }
  };
  return {
    databases,
    seed(dbName, storeName, key, value) { storeFor(dbName, storeName).set(key, structuredClone(value)); },
    peek(dbName, storeName, key) {
      const store = storesFor(dbName).get(storeName);
      return store?.has(key) ? structuredClone(store.get(key)) : undefined;
    },
    keys(dbName, storeName) { return [...(storesFor(dbName).get(storeName)?.keys() || [])]; }
  };
}

// Minimal fetch Response stand-in covering what the data layer reads:
// ok, status, headers.get (case-insensitive), json(), text().
export function jsonResponse(body, { status = 200, headers = {} } = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const lowered = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: name => lowered[String(name).toLowerCase()] ?? null },
    json: async () => JSON.parse(text),
    text: async () => text
  };
}

// Installs a fetch stub. handler(url, options) returns a response (or a
// promise of one, or throws). Every call's URL is recorded in `calls`.
export function installFetchStub(handler) {
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const u = new URL(String(url));
    calls.push(u);
    return handler(u, options);
  };
  return calls;
}
