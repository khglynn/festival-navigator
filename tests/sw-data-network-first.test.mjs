// The service worker's fetch strategies, run against the REAL
// service-worker.js in a sandbox.
//
// Festival JSONs live in a persistent cache that survives shell bumps — which
// is why they can't be served cache-first: a set-times drop would reach every
// phone one open late. So data is network-first with a bounded wait, and the
// cache answers when the network doesn't (Portola set-times drop, 2026-08-27).
// Every background cache write is registered with waitUntil SYNCHRONOUSLY, so
// a browser that reaps the worker after the response cannot discard the write
// (Codex gate, 2026-08-27).
//
// The shell is the worker's install snapshot and nothing else (2026-09-16):
// a hit in its own version cache is served with no network call and no write,
// and navigations are never stored. A background refresh used to write NEW
// build bytes into the OLD build's cache whenever a page opened after a
// deploy; if the new worker's install then failed, the next offline open ran
// half of one build's modules against half of the other's — a black screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appCoreFiles, assetStamp } from '../scripts/sw-stamp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SW_SRC = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
const ORIGIN = 'https://fest.kevinhg.com';
const CURRENT = SW_SRC.match(/CACHE_VERSION = '([^']+)'/)[1];
const DATA = SW_SRC.match(/DATA_CACHE = '([^']+)'/)[1];
const REPAIR_MS = Number(SW_SRC.match(/const REPAIR_MS = (\d+)/)[1]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A Request that keeps the signal it was GIVEN: Node 24's Request.signal is a
// follower of that one, and whether a follower has heard the abort yet is
// the runtime's business (it had not, on CI's Node 24, the moment the worker
// answered), not the worker's. The worker's promise is about its own signal.
class SignalledRequest extends Request {
  constructor(input, init) {
    super(input, init);
    this.given = (init && init.signal) || null;
  }
}

// Boot the worker with fake caches/fetch. Caches are real buckets: `open(name)`
// is that bucket, `caches.match` searches every bucket in creation order (as
// browsers do). `cached` seeds paths into the bucket they live in — festival
// data in the data cache, everything else in this worker's version cache;
// `older` seeds an older version's cache, created first. Timeouts are scaled
// down so the 4 s budget becomes ~40 ms — the ratio between "network" delays
// and the budget is what the strategy is about, not the wall-clock number.
// `scale: 1` keeps the worker's own clock: the repair tests whose subject is
// the ANSWER, not the deadline, take it, because the real work they drive
// (fetching ~50 files, hashing them, proving them) takes longer than the 20 s
// deadline scaled to 200 ms on a slow machine (Kevin's Air, 2026-11-27: up to
// four of them answered "timeout" there on main, alone or in the suite).
// `putHangAfter: n` makes every write after the n-th never settle, and
// `deadlineAtWrite: n` holds the repair's own deadlines (its 20 s abort and
// the backstop after it) until the n-th write lands, then fires them: the
// deadline lands mid-writes on any machine, never racing its speed.
function bootWorker({ cached = {}, shell = {}, older = null, fetchImpl, putDelay = 0, putHangAfter = Infinity, deadlineAtWrite = 0, registration = undefined, scale = 100 }) {
  const handlers = {};
  const buckets = new Map();
  const puts = [];
  let fetches = 0;
  let writes = 0;
  const held = new Set(); // the repair deadlines deadlineAtWrite holds
  const keyOf = (req) => (typeof req === 'string' ? new URL(req, ORIGIN).href : req.url);
  const bucket = (name) => {
    if (!buckets.has(name)) {
      const store = new Map();
      buckets.set(name, {
        store,
        match: async (req) => (store.has(keyOf(req)) ? new Response(store.get(keyOf(req))) : undefined),
        put: async (req, resp) => {
          const body = await resp.text();
          if (putDelay === Infinity || ++writes > putHangAfter) await new Promise(() => {}); // storage that never settles
          if (putDelay) await sleep(putDelay);
          puts.push(`${name} ${keyOf(req)}`); store.set(keyOf(req), body);
          if (puts.length === deadlineAtWrite) for (const h of [...held]) { held.delete(h); h.fn(); }
        },
        keys: async () => [], add: async () => {}, addAll: async () => {},
      });
    }
    return buckets.get(name);
  };
  if (older) for (const [path, body] of Object.entries(older)) bucket('festival-nav-v36').store.set(ORIGIN + path, body);
  for (const [path, body] of Object.entries(cached)) {
    bucket(path.startsWith('/data/festivals/') ? DATA : CURRENT).store.set(ORIGIN + path, body);
  }
  // `shell`: this worker's version cache exactly as its install left it
  // (since v123 the install puts the catalog in the data cache, not here).
  for (const [path, body] of Object.entries(shell)) bucket(CURRENT).store.set(ORIGIN + path, body);
  const ctx = {
    self: { addEventListener: (name, fn) => { handlers[name] = fn; }, skipWaiting: async () => {}, clients: { claim: async () => {} }, registration },
    caches: {
      open: async (name) => bucket(name),
      match: async (req) => {
        for (const b of buckets.values()) { const hit = await b.match(req); if (hit) return hit; }
        return undefined;
      },
      keys: async () => [...buckets.keys()], delete: async () => true,
    },
    fetch: (...args) => { fetches += 1; return fetchImpl(...args); },
    location: { origin: ORIGIN },
    setTimeout: (fn, ms) => {
      if (deadlineAtWrite && ms >= REPAIR_MS) { const h = { fn }; held.add(h); return h; }
      return setTimeout(fn, Math.round(ms / scale));
    },
    clearTimeout: (h) => (held.has(h) ? held.delete(h) : clearTimeout(h)),
    URL, Request: SignalledRequest, Response, Promise, console, AbortController, TextEncoder, TextDecoder, crypto: globalThis.crypto,
  };
  vm.runInNewContext(SW_SRC, ctx);
  return {
    handlers, puts, ctx, evalIn: (code) => vm.runInContext(code, ctx),
    get fetches() { return fetches; },
    cachedBody: (name, path) => bucket(name).store.get(ORIGIN + path),
  };
}

// Dispatch one fetch event. `waited` collects every promise the worker hands
// to waitUntil — the test's proof that a background write is held open.
async function dispatch(worker, path, init = {}) {
  let responded;
  const waited = [];
  // Node's Request refuses mode:'navigate'; the worker only reads url/method/
  // mode off the request, so a plain object stands in for a navigation.
  const request = init.mode === 'navigate'
    ? { url: ORIGIN + path, method: 'GET', mode: 'navigate' }
    : new Request(ORIGIN + path, init);
  worker.handlers.fetch({
    request,
    respondWith: (p) => { responded = Promise.resolve(p); },
    waitUntil: (p) => { waited.push(p); },
  });
  // Snapshot BEFORE the first await: a waitUntil that arrives after the
  // dispatch window is an InvalidStateError in real browsers.
  const registeredSync = waited.length;
  assert.ok(responded, `worker did not respondWith for ${path}`);
  const resp = await responded;
  const readable = resp && resp.type !== 'error' && typeof resp.text === 'function';
  return { resp, body: readable ? await resp.text() : null, waited, registeredSync };
}

const delayed = (body, ms, status = 200) => new Promise((resolve) => setTimeout(() => resolve(new Response(body, { status })), ms));
const never = () => new Promise(() => {});

test('festival data: a live network answer beats the cached copy, and refreshes the cache', async () => {
  const w = bootWorker({
    cached: { '/data/festivals/portola-2026.json': '{"status":"lineup"}' },
    fetchImpl: async () => new Response('{"status":"scheduled"}'),
  });
  const { body, waited } = await dispatch(w, '/data/festivals/portola-2026.json');
  assert.equal(body, '{"status":"scheduled"}');
  await Promise.all(waited);
  assert.equal(w.cachedBody(DATA, "/data/festivals/portola-2026.json"), '{"status":"scheduled"}', 'cache updated for next time');
});

test('festival data: a dead network serves the cached copy', async () => {
  const w = bootWorker({
    cached: { '/data/festivals/portola-2026.json': '{"status":"lineup"}' },
    fetchImpl: async () => { throw new TypeError('Failed to fetch'); },
  });
  const { body, waited } = await dispatch(w, '/data/festivals/portola-2026.json');
  assert.equal(body, '{"status":"lineup"}');
  await assert.doesNotReject(Promise.all(waited), 'the waitUntil promise never rejects');
});

test('festival data: a network that never answers serves the cached copy after the budget, not a blank page', async () => {
  const w = bootWorker({
    cached: { '/data/festivals/portola-2026.json': '{"status":"lineup"}' },
    fetchImpl: never,
  });
  const t0 = Date.now();
  const { body } = await dispatch(w, '/data/festivals/portola-2026.json');
  assert.equal(body, '{"status":"lineup"}');
  assert.ok(Date.now() - t0 < 1000, 'bounded wait — the scaled 4 s budget, not forever');
});

test('festival data: a LATE network answer still lands in the cache, and that write is held open by waitUntil', async () => {
  // Network answers after the (scaled) budget; the cache write itself is slow.
  const w = bootWorker({
    cached: { '/data/festivals/portola-2026.json': '{"status":"lineup"}' },
    fetchImpl: () => delayed('{"status":"scheduled"}', 80),
    putDelay: 40,
  });
  const { body, waited, registeredSync } = await dispatch(w, '/data/festivals/portola-2026.json');
  assert.equal(body, '{"status":"lineup"}', 'the phone got the cached copy at the budget');
  assert.equal(registeredSync, 1, 'exactly one background promise registered, synchronously, inside the dispatch window');
  assert.notEqual(w.cachedBody(DATA, "/data/festivals/portola-2026.json"), '{"status":"scheduled"}', 'not written yet — the network is still out');
  await Promise.all(waited);
  assert.equal(w.cachedBody(DATA, "/data/festivals/portola-2026.json"), '{"status":"scheduled"}', 'settled only after the late write landed');
});

test('festival data: nothing cached + slow network = wait for the network (a first open must not 503)', async () => {
  const w = bootWorker({ fetchImpl: () => delayed('{"status":"scheduled"}', 80) });
  const { body } = await dispatch(w, '/data/festivals/seismic-9.json');
  assert.equal(body, '{"status":"scheduled"}');
});

test('festival data: a non-OK network answer falls back to the cached copy', async () => {
  const w = bootWorker({
    cached: { '/data/festivals/portola-2026.json': '{"status":"lineup"}' },
    fetchImpl: async () => new Response('nope', { status: 502 }),
  });
  const { body } = await dispatch(w, '/data/festivals/portola-2026.json');
  assert.equal(body, '{"status":"lineup"}');
});

test('shell assets: a hit in this worker\'s own cache is served as-is — no network call, no write, nothing held open', async () => {
  const w = bootWorker({
    cached: { '/js/v3/app.js': 'this build' },
    fetchImpl: () => delayed('next build', 5),
  });
  const { body, waited } = await dispatch(w, '/js/v3/app.js');
  assert.equal(body, 'this build');
  await sleep(30); // long enough for any background refresh to have landed
  assert.equal(w.fetches, 0, 'no background request competing with /api/crew for one bar');
  assert.deepEqual(w.puts, [], 'the next build\'s bytes never enter this build\'s cache');
  assert.equal(waited.length, 0);
  assert.equal(w.cachedBody(CURRENT, '/js/v3/app.js'), 'this build');
});

test('shell assets: an OLDER version\'s cache never answers for this worker (caches.match searches oldest first)', async () => {
  // An old version cache survives an activate whose festival-data rescue
  // failed — and caches.match() would search it before the live one.
  const w = bootWorker({
    older: { '/js/v3/wall.js': 'older build' },
    cached: { '/js/v3/wall.js': 'this build' },
    fetchImpl: never,
  });
  const { body } = await dispatch(w, '/js/v3/wall.js');
  assert.equal(body, 'this build');
});

test('shell assets: a miss goes to the network and is kept in this worker\'s cache before the page gets it', async () => {
  const w = bootWorker({ fetchImpl: () => delayed('icon bytes', 10), putDelay: 10 });
  const { body } = await dispatch(w, '/icon-maskable-512.png');
  assert.equal(body, 'icon bytes');
  assert.equal(w.cachedBody(CURRENT, '/icon-maskable-512.png'), 'icon bytes', 'stored by the time the response was handed back — no late waitUntil');
  assert.deepEqual(w.puts, [`${CURRENT} ${ORIGIN}/icon-maskable-512.png`]);
});

test('shell assets: a miss on an install-list file is served from the network and never stored on its own', async () => {
  // One file at a time could be another build's bytes in this build's cache;
  // only install's addAll and a proved repair write the install list.
  const w = bootWorker({ fetchImpl: () => delayed('export const wall = "live";', 5) });
  const { body } = await dispatch(w, '/js/v3/wall.js');
  assert.equal(body, 'export const wall = "live";');
  assert.deepEqual(w.puts, [], 'nothing written');
  assert.equal(w.cachedBody(CURRENT, '/js/v3/wall.js'), undefined);
});

test('install seeds the festival catalog into the data cache, never into the stamped shell (v123)', async () => {
  // The catalog is data: a festival added to it is a data push, not a build.
  // It still has to be on every phone this worker controls, or a first
  // offline open after install has no list to boot from.
  const w = bootWorker({ fetchImpl: async () => new Response('[]') });
  const wrote = [];
  const open = w.ctx.caches.open;
  const pathOf = (req) => (typeof req === 'string' ? req : new URL(req.url).pathname);
  w.ctx.caches.open = async (name) => {
    const b = await open(name);
    return {
      ...b,
      addAll: async (list) => { for (const p of list) wrote.push(`${name} ${pathOf(p)}`); },
      add: async (req) => { wrote.push(`${name} ${pathOf(req)}`); },
    };
  };
  w.ctx.Request = class extends Request { constructor(input, init) { super(new URL(input, ORIGIN), init); } };
  let done;
  w.handlers.install({ waitUntil: (p) => { done = p; } });
  await done;
  assert.ok(wrote.includes(`${DATA} /data/festivals/index.json`), 'the catalog lands in the data cache');
  assert.ok(!wrote.includes(`${CURRENT} /data/festivals/index.json`), 'and never in the version-keyed shell');
  assert.ok(wrote.includes(`${CURRENT} /js/v3/app.js`), 'the shell itself still installs');
});

test('the platform\'s own scripts (/_vercel/) are never ours to cache — the browser fetches them untouched', async () => {
  // With no refresh on a hit, a cached copy of Vercel's analytics script would
  // be frozen until the next shell bump; like cross-origin, it is left alone.
  const w = bootWorker({ fetchImpl: () => delayed('insights', 5) });
  let responded = false;
  w.handlers.fetch({
    request: new Request(`${ORIGIN}/_vercel/insights/script.js`),
    respondWith: () => { responded = true; },
    waitUntil: () => {},
  });
  assert.equal(responded, false);
  assert.equal(w.fetches, 0);
});

test('the crash-report door (/fn-i/, rewritten to PostHog) is never answered or cached by the worker', () => {
  // Reports are POSTs, which the worker never handles; a GET there is left
  // alone too, so no future request on that path is ever served from a cache.
  const w = bootWorker({ fetchImpl: () => delayed('nope', 5) });
  for (const init of [{ method: 'POST', body: '{}' }, {}]) {
    let responded = false;
    w.handlers.fetch({ request: new Request(`${ORIGIN}/fn-i/batch`, init), respondWith: () => { responded = true; }, waitUntil: () => {} });
    assert.equal(responded, false, `${init.method || 'GET'} passes through`);
  }
  assert.equal(w.fetches, 0);
  assert.deepEqual(w.puts, []);
});

test('a page asking "which build am I?" gets this worker\'s version and stamp; anything else gets no answer', () => {
  const w = bootWorker({ fetchImpl: () => never() });
  const said = [];
  const source = { postMessage: (m) => said.push(m) };
  w.handlers.message({ data: { fn: 'build?' }, source });
  w.handlers.message({ data: 'hello', source });
  w.handlers.message({ data: { fn: 'build?' }, source: null });
  const stamp = SW_SRC.match(/ASSET_STAMP = '([0-9a-f]{8})'/)[1];
  assert.deepEqual(JSON.parse(JSON.stringify(said)), [{ fnBuild: CURRENT, fnStamp: stamp }]); // the worker's objects come from its own realm
});

test('shell assets: a cold miss with a dead network is an explicit error response, never respondWith(undefined)', async () => {
  const w = bootWorker({ fetchImpl: async () => { throw new TypeError('Failed to fetch'); } });
  const { resp } = await dispatch(w, '/js/v3/nowhere.js');
  assert.ok(resp, 'a Response object came back');
  assert.equal(resp.type, 'error');
});

test('navigations: the live page wins when the network answers, and it is never stored', async () => {
  const w = bootWorker({ cached: { '/': 'this build\'s shell' }, fetchImpl: () => delayed('live shell', 10) });
  const a = await dispatch(w, '/', { mode: 'navigate' });
  assert.equal(a.body, 'live shell');
  await Promise.all(a.waited);
  await sleep(30);
  assert.deepEqual(w.puts, [], 'a navigation never writes — the offline shell stays the one that matches this worker\'s JS');
  assert.equal(w.cachedBody(CURRENT, '/'), 'this build\'s shell');
});

test('navigations: offline, a hanging network, or a server error all open this worker\'s own precached shell', async () => {
  const shell = { cached: { '/': 'this build\'s shell' }, older: { '/': 'older shell' } };
  const offline = bootWorker({ ...shell, fetchImpl: async () => { throw new TypeError('offline'); } });
  assert.equal((await dispatch(offline, '/f/portola-2026', { mode: 'navigate' })).body, 'this build\'s shell', 'any path, offline: the shell');

  const hanging = bootWorker({ ...shell, fetchImpl: never });
  const t0 = Date.now();
  assert.equal((await dispatch(hanging, '/', { mode: 'navigate' })).body, 'this build\'s shell');
  assert.ok(Date.now() - t0 < 1000, 'bounded wait — the scaled 4 s budget, not the OS socket timeout');

  const erroring = bootWorker({ ...shell, fetchImpl: () => delayed('<h1>502</h1>', 5, 502) });
  assert.equal((await dispatch(erroring, '/', { mode: 'navigate' })).body, 'this build\'s shell');
});

test('navigations spend a shorter budget than data: a slow page gets the shell, slow data still gets the live copy', async () => {
  // Lie-fi (2026-09-23): the page is the first thing anyone waits for, before
  // even the loader, so a navigation gives up at 1.5 s where data waits 4 s
  // (scaled here to 15 ms and 40 ms). A network answering at 2.5 s (25 ms):
  const slow = (body) => () => delayed(body, 25);
  const nav = bootWorker({ cached: { '/': 'this build\'s shell' }, fetchImpl: slow('live shell') });
  assert.equal((await dispatch(nav, '/', { mode: 'navigate' })).body, 'this build\'s shell',
    'the page falls back to this worker\'s own shell');
  const data = bootWorker({ cached: { '/data/festivals/portola-2026.json': '{"old":true}' }, fetchImpl: slow('{"new":true}') });
  assert.equal((await dispatch(data, '/data/festivals/portola-2026.json')).body, '{"new":true}',
    'a data push still reaches a phone whose network answers within 4 s');
  // And with no shell cached (a first-ever open) the page waits for the network.
  const first = bootWorker({ fetchImpl: slow('live shell') });
  assert.equal((await dispatch(first, '/', { mode: 'navigate' })).body, 'live shell');
});

test('the page reads the same festival-data bucket the worker writes', async () => {
  const { DATA_CACHE_NAME } = await import('../js/festivals.js');
  assert.equal(DATA_CACHE_NAME, DATA, 'js/festivals.js DATA_CACHE_NAME must match service-worker.js DATA_CACHE');
});

test('navigations: a redirect or the 404 page is the server\'s real answer and passes straight through', async () => {
  // A navigation's fetch runs redirect:manual, so a 302 (/f/<unknown> -> /)
  // or a cleanUrls 308 reaches the worker as an opaqueredirect with status 0
  // and ok=false. "Not ok" must not mean "serve the shell" or the browser
  // never follows it.
  const opaque = { type: 'opaqueredirect', status: 0, ok: false };
  const redirect = bootWorker({ cached: { '/': 'shell' }, fetchImpl: async () => opaque });
  assert.equal((await dispatch(redirect, '/f/nope', { mode: 'navigate' })).resp, opaque);
  const missing = bootWorker({ cached: { '/': 'shell' }, fetchImpl: () => delayed('WYA?', 5, 404) });
  assert.equal((await dispatch(missing, '/nowhere', { mode: 'navigate' })).body, 'WYA?');
});

test('the data cache is a separate, persistent bucket and CACHE_VERSION was bumped for this drop', () => {
  assert.match(SW_SRC, /const DATA_CACHE = 'festival-nav-data-v1'/);
  const m = SW_SRC.match(/CACHE_VERSION = 'festival-nav-v(\d+)'/);
  assert.ok(m && Number(m[1]) >= 41, 'CACHE_VERSION >= v41 (the wall filters + now line shell)');
});

// ---- activate: the rescue migration must never delete a device's only copy ----

function bootForActivate({ oldEntries, putFails = false, openDataFails = false }) {
  const handlers = {};
  const deleted = [];
  const dataStore = new Map();
  const mkCache = (entries) => ({
    keys: async () => [...entries.keys()].map((u) => new Request(u)),
    match: async (req) => (entries.has(req.url) ? new Response(entries.get(req.url)) : undefined),
    put: async (req, resp) => { if (putFails) throw new Error('QuotaExceededError'); entries.set(req.url, await resp.text()); },
  });
  // The live shell cache is whatever CACHE_VERSION says today — read it from
  // the source so a version bump never turns the current cache into an "old"
  // one in this fixture.
  const CURRENT = SW_SRC.match(/CACHE_VERSION = '([^']+)'/)[1];
  const caches = {
    keys: async () => ['festival-nav-v36', 'festival-nav-data-v1', CURRENT],
    open: async (name) => {
      if (name === 'festival-nav-data-v1') { if (openDataFails) throw new Error('storage'); return mkCache(dataStore); }
      if (name === 'festival-nav-v36') return mkCache(oldEntries);
      return mkCache(new Map());
    },
    delete: async (name) => { deleted.push(name); return true; },
    match: async () => undefined,
  };
  const ctx = {
    self: { addEventListener: (name, fn) => { handlers[name] = fn; }, skipWaiting: async () => {}, clients: { claim: async () => {} } },
    caches, fetch: async () => new Response(''), location: { origin: ORIGIN }, setTimeout, clearTimeout,
    URL, Request, Response, Promise, console,
  };
  vm.runInNewContext(SW_SRC, ctx);
  const run = async () => {
    let done;
    handlers.activate({ waitUntil: (p) => { done = p; } });
    await done;
  };
  return { run, deleted, dataStore };
}

test('activate: festival data in an old shell cache is rescued into the data cache, then the old cache goes', async () => {
  const old = new Map([[`${ORIGIN}/data/festivals/portola-2026.json`, '{"old":true}'], [`${ORIGIN}/js/v3/app.js`, 'shell']]);
  const w = bootForActivate({ oldEntries: old });
  await w.run();
  assert.equal(w.dataStore.get(`${ORIGIN}/data/festivals/portola-2026.json`), '{"old":true}');
  assert.deepEqual(w.deleted, ['festival-nav-v36']);
});

test('activate: when the rescue write FAILS, the old cache is kept — it is that device\'s only offline copy', async () => {
  const old = new Map([[`${ORIGIN}/data/festivals/portola-2026.json`, '{"old":true}']]);
  const w = bootForActivate({ oldEntries: old, putFails: true });
  await w.run();
  assert.deepEqual(w.deleted, [], 'nothing deleted');
  const w2 = bootForActivate({ oldEntries: old, openDataFails: true });
  await w2.run();
  assert.deepEqual(w2.deleted, [], 'nothing deleted when the data cache cannot even open');
});

test('activate: an old cache with no festival data is simply deleted', async () => {
  const w = bootForActivate({ oldEntries: new Map([[`${ORIGIN}/js/v3/app.js`, 'shell']]), openDataFails: true });
  await w.run();
  assert.deepEqual(w.deleted, ['festival-nav-v36']);
});

// "Repair your copy" (v116, review round 3): a page whose copy cannot link
// asks the worker to fetch its whole install list again, prove it is this
// build's own (the page's fn-build, then ASSET_STAMP over every file), and
// only then write it over the old copy. The stamp function is the guard that
// matters most: if it ever drifted from scripts/sw-stamp.mjs, every repair
// would quietly say "mismatch" and fix nothing.
const STAMPED = appCoreFiles(SW_SRC);
const ASSET = SW_SRC.match(/ASSET_STAMP = '([0-9a-f]{8})'/)[1];
const BUILD = CURRENT.replace('festival-nav-', '');
const fileOf = (p) => readFileSync(join(ROOT, p === '/' ? '/index.html' : p));
// The network serving this tree, as a deploy of it would: `swap` replaces
// some paths' answers (bytes, an HTTP status, or a thrown error); `hold`
// makes a path wait for `gate`, honouring the request's abort unless `deaf`.
function serveTree({ swap = {}, hold = null, gate = null, deaf = false, seen = null } = {}) {
  return async (req) => {
    const p = new URL(req.url).pathname;
    const signal = req.given || req.signal;
    if (seen) seen.push({ p, cache: req.cache, signal });
    if (hold === p) {
      await new Promise((resolve, reject) => {
        gate.then(resolve);
        if (!deaf) signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    }
    if (Object.hasOwn(swap, p)) {
      const v = swap[p];
      if (v instanceof Error) throw v;
      if (typeof v === 'number') return new Response('nope', { status: v });
      return new Response(v);
    }
    return new Response(fileOf(p));
  };
}
const pageOf = (build) => readFileSync(join(ROOT, 'index.html'), 'utf8').replace(/(<meta name="fn-build" content=")v\d+(">)/, `$1${build}$2`);
// The page's ask, as index.html sends it: a port for the answers.
function askRepair(w) {
  const said = [];
  const waited = [];
  w.handlers.message({ data: { fn: 'repair' }, source: null, ports: [{ postMessage: (m) => said.push(JSON.parse(JSON.stringify(m))) }], waitUntil: (p) => waited.push(p) });
  assert.equal(waited.length, 1, 'the repair is held open by waitUntil');
  assert.deepEqual(said, [{ fnRepair: 'started' }], 'the first word comes at once');
  return Promise.all(waited).then(() => said.slice(1).map((m) => m.fnRepair));
}
const oldShell = () => Object.fromEntries(['/', ...STAMPED].map((p) => [p, `old ${p}`]));

test('repair: the worker\'s stamp over the real files IS ASSET_STAMP, over the same list in the same order', async () => {
  const w = bootWorker({ fetchImpl: () => never() });
  assert.deepEqual([...w.evalIn('STAMPED')], STAMPED, 'the worker stamps exactly the files sw-stamp.mjs stamps');
  assert.ok(STAMPED.length > 40 && STAMPED.includes('/index.html') && STAMPED.includes('/assets/fonts/inter-var-latin.woff2'), 'not vacuous: the real list, fonts and all');
  assert.equal(assetStamp(SW_SRC, ROOT), ASSET, 'not vacuous: the stamp is fresh');
  assert.equal(await w.ctx.stampOf(STAMPED.map((p) => fileOf(p))), ASSET);
});

test('repair: the worker\'s stamp matches sw-stamp.mjs on a CRLF file, a byte-order mark and a changed font', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fn-stamp-'));
  try {
    const odd = {
      '/js/util.js': Buffer.from(readFileSync(join(ROOT, 'js/util.js'), 'utf8').replace(/\n/g, '\r\n')),
      '/assets/v3.css': Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), readFileSync(join(ROOT, 'assets/v3.css'))]),
      '/assets/fonts/anton-400-latin.woff2': Buffer.concat([readFileSync(join(ROOT, 'assets/fonts/anton-400-latin.woff2')), Buffer.from([0xff, 0x0d, 0x0a])]),
    };
    for (const p of STAMPED) {
      mkdirSync(dirname(join(dir, p)), { recursive: true });
      writeFileSync(join(dir, p), odd[p] || fileOf(p));
    }
    const node = assetStamp(SW_SRC, dir);
    assert.notEqual(node, ASSET, 'not vacuous: the odd tree stamps differently (the BOM and the font count)');
    const w = bootWorker({ fetchImpl: () => never() });
    assert.equal(await w.ctx.stampOf(STAMPED.map((p) => readFileSync(join(dir, p)))), node);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('repair: the network serving this build — every file fetched fresh, proved, and written over the old copy', async () => {
  const seen = [];
  const w = bootWorker({ shell: oldShell(), scale: 1, fetchImpl: serveTree({ seen }) });
  assert.deepEqual(await askRepair(w), ['repaired']);
  assert.equal(seen[0].p, '/', 'the page first');
  assert.equal(seen.length, 1 + STAMPED.length, 'then every other file, once');
  assert.ok(seen.every((r) => r.cache === 'no-cache'), 'past every HTTP cache');
  assert.equal(w.puts.length, 1 + STAMPED.length);
  assert.ok(w.puts.every((x) => x.startsWith(`${CURRENT} `)), 'this build\'s cache only — never the data cache or another');
  assert.equal(w.cachedBody(CURRENT, '/'), fileOf('/').toString('utf8'), 'the page itself');
  assert.equal(w.cachedBody(CURRENT, '/js/v3/foot.js'), fileOf('/js/v3/foot.js').toString('utf8'));
  assert.ok(seen.every((r) => r.signal.aborted), 'nothing left in flight after the answer');
});

test('repair: the network serving ANOTHER build — only the page is fetched, nothing is written, the answer is "newer"', async () => {
  const seen = [];
  const w = bootWorker({ shell: oldShell(), scale: 1, fetchImpl: serveTree({ seen, swap: { '/': pageOf('v99999') } }) });
  assert.deepEqual(await askRepair(w), ['newer']);
  assert.deepEqual(seen.map((r) => r.p), ['/']);
  assert.deepEqual(w.puts, []);
});

test('repair: a page that is not ours at all (no fn-build: a Wi-Fi login page) is the signal\'s — nothing written', async () => {
  const seen = [];
  const w = bootWorker({ shell: oldShell(), scale: 1, fetchImpl: serveTree({ seen, swap: { '/': '<html>Log in to Pier 80 Wi-Fi</html>' } }) });
  assert.deepEqual(await askRepair(w), ['failed']);
  assert.equal(seen.length, 1);
  assert.deepEqual(w.puts, []);
});

test('repair: one file that is not this build\'s bytes, or a page that is not /index.html, and nothing is written', async () => {
  for (const swap of [{ '/js/v3/wall.js': 'export const wall = "another deploy";' }, { '/': `${pageOf(BUILD)}\n<!-- edge -->` }]) {
    const w = bootWorker({ shell: oldShell(), scale: 1, fetchImpl: serveTree({ swap }) });
    assert.deepEqual(await askRepair(w), ['mismatch'], Object.keys(swap)[0]);
    assert.deepEqual(w.puts, []);
    assert.equal(w.cachedBody(CURRENT, '/js/v3/wall.js'), 'old /js/v3/wall.js');
  }
});

test('repair: a file that does not arrive, or a server error, and nothing is written', async () => {
  for (const [swap, word] of [[{ '/js/v3/qr.js': new TypeError('Failed to fetch') }, 'failed'], [{ '/assets/v3.css': 503 }, 'server']]) {
    const seen = [];
    const w = bootWorker({ shell: oldShell(), scale: 1, fetchImpl: serveTree({ swap, seen }) });
    assert.deepEqual(await askRepair(w), [word]);
    assert.deepEqual(w.puts, []);
    assert.ok(seen.every((r) => r.signal.aborted), 'the rest of the batch is cancelled');
  }
});

test('repair: a network that hangs is ABORTED at the deadline — "timeout", every fetch cancelled, nothing written', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const seen = [];
  const w = bootWorker({ shell: oldShell(), fetchImpl: serveTree({ seen, hold: '/assets/fonts/inter-var-latin.woff2', gate }) });
  const t0 = Date.now();
  assert.deepEqual(await askRepair(w), ['timeout']);
  assert.ok(Date.now() - t0 < 2000, 'the deadline (20 s, scaled) ends it');
  assert.ok(seen.every((r) => r.signal.aborted), 'every request cancelled');
  release();
  await sleep(50);
  assert.deepEqual(w.puts, [], 'and nothing lands after');
});

test('repair: a fetch that ignores the abort and answers after the deadline still writes nothing', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const w = bootWorker({ shell: oldShell(), fetchImpl: serveTree({ hold: '/js/v3/app.js', gate, deaf: true }) });
  const answer = askRepair(w);
  await sleep(400); // past the scaled 20 s deadline
  release(); // the late answer: the whole, correct set
  assert.deepEqual(await answer, ['timeout']);
  assert.deepEqual(w.puts, []);
});

test('repair: the deadline landing in the middle of the writes — "timeout", no reload, and only proven bytes written', async () => {
  // The run is proved and starts writing; three writes land, the fourth
  // never settles, and the deadline fires as the third lands, so it lands
  // partway whatever the machine's speed. (It was 10 ms a write against the
  // deadline scaled to 200 ms, and on a slow machine the proof alone outran
  // 200 ms: "partway: 0 of 50".)
  const w = bootWorker({ shell: oldShell(), fetchImpl: serveTree(), putHangAfter: 3, deadlineAtWrite: 3, scale: 1 });
  assert.deepEqual(await askRepair(w), ['timeout']);
  assert.ok(w.puts.length > 0 && w.puts.length < 1 + STAMPED.length, `partway: ${w.puts.length} of ${1 + STAMPED.length}`);
  for (const x of w.puts) {
    const p = new URL(x.split(' ')[1]).pathname;
    assert.equal(w.cachedBody(CURRENT, p), fileOf(p).toString('utf8'), `${p} is this tree's own bytes`);
  }
});

test('repair: storage that never settles still answers "timeout" in time, and the next ask is a fresh run', async () => {
  const seen = [];
  const w = bootWorker({ shell: oldShell(), fetchImpl: serveTree({ seen }), putDelay: Infinity });
  const t0 = Date.now();
  assert.deepEqual(await askRepair(w), ['timeout']);
  assert.ok(Date.now() - t0 < 2000, 'bounded: the run\'s deadline plus a moment, scaled');
  const firstBatch = seen.length;
  assert.deepEqual(await askRepair(w), ['timeout'], 'the next ask is answered too, not stuck behind the first');
  assert.ok(seen.length > firstBatch, 'a fresh run fetched again');
});

test('repair: a second ask while one runs is the same run, and both pages hear its answer', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const seen = [];
  const w = bootWorker({ shell: oldShell(), scale: 1, fetchImpl: serveTree({ seen, hold: '/', gate }) });
  const first = askRepair(w);
  const second = askRepair(w);
  release();
  assert.deepEqual(await Promise.all([first, second]), [['repaired'], ['repaired']]);
  assert.equal(seen.length, 1 + STAMPED.length, 'one batch, not two');
  assert.deepEqual(await askRepair(w), ['repaired'], 'and once it settles, a later ask runs again');
});

test('repair: a new build installing or waiting — "newer" with no network at all', async () => {
  for (const registration of [{ installing: {} }, { waiting: {} }]) {
    const w = bootWorker({ shell: oldShell(), registration, fetchImpl: () => { throw new Error('no fetch'); } });
    assert.deepEqual(await askRepair(w), ['newer']);
    assert.equal(w.fetches, 0);
    assert.deepEqual(w.puts, []);
  }
});

test('repair: an ask with no port to answer on is ignored — no network, no write', () => {
  const w = bootWorker({ fetchImpl: () => { throw new Error('no fetch'); } });
  const waited = [];
  w.handlers.message({ data: { fn: 'repair' }, source: null, ports: [], waitUntil: (p) => waited.push(p) });
  assert.equal(waited.length, 0);
  assert.equal(w.fetches, 0);
});
