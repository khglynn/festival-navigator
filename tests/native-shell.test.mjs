// The iOS app's network layer (native/shell.js): what the service worker does
// on the web, done in the page. These run the file's own bytes, the ones
// native/build-www.mjs copies into the bundle, in a bare context with a fake
// page around them — never a copy of its logic.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = readFileSync(join(ROOT, 'native/shell.js'), 'utf8');
const PAGE = 'capacitor://localhost/';
const HOME = 'https://fest.kevinhg.com';

// The factory, from the file's own bytes, with no page around it (so it
// installs nothing).
function factory() {
  const sandbox = {};
  vm.runInNewContext(SOURCE, sandbox);
  return sandbox.__fnNativeShell;
}

// A minimal IndexedDB: one store, string values, callbacks on a later turn.
function fakeIndexedDB(seed = {}) {
  const rows = new Map(Object.entries(seed));
  const soon = (fn) => setImmediate(fn);
  const store = (tx) => ({
    get(key) {
      const req = { result: undefined };
      soon(() => { req.result = rows.get(key); if (req.onsuccess) req.onsuccess(); });
      return req;
    },
    put(value, key) { rows.set(key, value); soon(() => { if (tx.oncomplete) tx.oncomplete(); }); },
  });
  const db = { transaction() { const tx = {}; tx.objectStore = () => store(tx); return tx; }, createObjectStore() {} };
  return {
    rows,
    open() {
      const req = { result: db };
      soon(() => { if (req.onupgradeneeded) req.onupgradeneeded(); if (req.onsuccess) req.onsuccess(); });
      return req;
    },
  };
}

const json = (value, status = 200) => new Response(typeof value === 'string' ? value : JSON.stringify(value), { status });

// A shell over a scripted network. `net(url, init)` answers each real fetch;
// timers are the test's own, so the 4 s budget runs when the test says.
function shellWith({ net, idb = fakeIndexedDB(), home, meta = 'fest.kevinhg.com', beacon = null } = {}) {
  const calls = [];
  const timers = [];
  const shell = factory()({
    location: new URL(PAGE),
    document: { querySelector: (sel) => (sel === 'meta[name="fn-canonical-host"]' && meta != null ? { content: meta } : null) },
    home,
    URL, Request, Response,
    indexedDB: idb,
    fetch: (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
      calls.push({ url, init, input });
      return net(url, init, input);
    },
    sendBeacon: beacon,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: () => {},
  });
  const budgetRunsOut = () => { for (const t of timers.splice(0)) t.fn(); };
  return { shell, calls, timers, idb, budgetRunsOut };
}

const settle = () => new Promise((r) => setImmediate(() => setImmediate(() => setImmediate(r))));
const never = () => new Promise(() => {});

test('server calls go to the canonical host: /api and /fn-i, with the path and query as they were', () => {
  const { shell } = shellWith({ net: never });
  assert.deepEqual({ ...shell.route('/api/crew?t=abc') }, { kind: 'home', url: `${HOME}/api/crew?t=abc` });
  assert.deepEqual({ ...shell.route('/api/person') }, { kind: 'home', url: `${HOME}/api/person` });
  assert.deepEqual({ ...shell.route('/fn-i/batch') }, { kind: 'home', url: `${HOME}/fn-i/batch` });
  assert.deepEqual({ ...shell.route(`${PAGE}api/access?config=1`) }, { kind: 'home', url: `${HOME}/api/access?config=1` }, 'an absolute URL on the page’s own origin is the same call');
});

test('the app’s own files and every other host pass through untouched', () => {
  const { shell } = shellWith({ net: never });
  for (const url of ['/js/v3/app.js', '/index.html', '/assets/v3.css', '/apiary.js', '/', 'https://api.spotify.com/v1/me',
    'https://fest.kevinhg.com/api/crew', 'https://localhost/api/crew', 'capacitor://elsewhere/api/crew', 'data:text/plain,hi']) {
    assert.equal(shell.route(url).kind, 'pass', url);
  }
});

test('the host comes from the page’s fn-canonical-host meta, read when asked; a bad one falls back to the literal; a test build may name its own', () => {
  assert.equal(shellWith({ net: never }).shell.home(), HOME);
  assert.equal(shellWith({ net: never, meta: 'fork.example.org' }).shell.home(), 'https://fork.example.org');
  assert.equal(shellWith({ net: never, meta: null }).shell.home(), HOME, 'no meta: the literal');
  assert.equal(shellWith({ net: never, meta: 'evil.example/x?' }).shell.home(), HOME, 'never anything but a host name');
  assert.equal(shellWith({ net: never, home: 'https://preview-abc.vercel.app/' }).shell.home(), 'https://preview-abc.vercel.app');
  assert.equal(shellWith({ net: never, home: 'http://plain.example' }).shell.home(), HOME, 'a test host must be https');
});

test('a server call keeps everything it was sent with: method, headers, body, signal', async () => {
  const { shell, calls } = shellWith({ net: () => Promise.resolve(json({ ok: true })) });
  const ctl = new AbortController();
  const init = { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Person-Token': 'p' }, body: '{"a":1}', signal: ctl.signal, cache: 'no-store' };
  const res = await shell.fetch('/api/person', init);
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${HOME}/api/person`);
  assert.equal(calls[0].init, init, 'the very same init object: nothing dropped, nothing added');
});

test('a Request object is re-aimed, not flattened to its URL', async () => {
  const { shell, calls } = shellWith({ net: () => Promise.resolve(json({})) });
  await shell.fetch(new Request(`${HOME.replace('https://fest.kevinhg.com', 'capacitor://localhost')}/api/crew?t=x`, { method: 'POST', body: 'b' }));
  assert.equal(calls[0].url, `${HOME}/api/crew?t=x`);
  assert.equal(calls[0].input.method, 'POST');
});

test('festival data: the live file when it answers in time, and the phone keeps it', async () => {
  const live = [{ id: 'acl-2026' }];
  const { shell, calls, idb } = shellWith({ net: (url) => (url.startsWith(HOME) ? Promise.resolve(json(live)) : Promise.reject(new Error('the bundle was not asked'))) });
  const res = await shell.fetch('/data/festivals/index.json');
  assert.deepEqual(await res.json(), live);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${HOME}/data/festivals/index.json`);
  assert.equal(calls[0].init.credentials, 'omit');
  await settle();
  assert.equal(idb.rows.get('/data/festivals/index.json'), JSON.stringify(live), 'kept under the path, for the next open with no signal');
});

test('festival data: a network that hangs past the budget answers from the copy this phone fetched last', async () => {
  const idb = fakeIndexedDB({ '/data/festivals/acl-2026.json': '{"id":"acl-2026","from":"last time"}' });
  const { shell, timers, budgetRunsOut, calls } = shellWith({ idb, net: (url) => (url.startsWith(HOME) ? never() : Promise.reject(new Error('the bundle was not asked'))) });
  const pending = shell.fetch('/data/festivals/acl-2026.json');
  await settle();
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 4000, 'the worker’s own budget');
  budgetRunsOut();
  const res = await pending;
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { id: 'acl-2026', from: 'last time' });
  assert.equal(calls.length, 1, 'the bundled copy is under the fetched one, not asked while the phone holds a newer one');
});

test('festival data: no signal and nothing fetched yet answers from the copy that shipped in the app', async () => {
  const { shell, calls } = shellWith({
    net: (url) => (url.startsWith(HOME) ? Promise.reject(new TypeError('Load failed')) : Promise.resolve(json({ id: 'acl-2026', from: 'the app' }))),
  });
  const res = await shell.fetch('/data/festivals/acl-2026.json');
  assert.deepEqual(await res.json(), { id: 'acl-2026', from: 'the app' });
  assert.deepEqual(calls.map((c) => c.url), [`${HOME}/data/festivals/acl-2026.json`, '/data/festivals/acl-2026.json']);
});

test('festival data: a festival newer than the app, on a slow network, waits for the network rather than failing', async () => {
  let land;
  const slow = new Promise((r) => { land = r; });
  const { shell, budgetRunsOut } = shellWith({
    net: (url) => (url.startsWith(HOME) ? slow : Promise.resolve(new Response('not found', { status: 404 }))),
  });
  const pending = shell.fetch('/data/festivals/new-fest-2027.json');
  await settle();
  budgetRunsOut();
  await settle();
  land(json({ id: 'new-fest-2027' }));
  const res = await pending;
  assert.deepEqual(await res.json(), { id: 'new-fest-2027' });
});

test('festival data: a live 5xx or 404 answers from a copy when there is one, and is itself the answer when there is none', async () => {
  const idb = fakeIndexedDB({ '/data/festivals/acl-2026.json': '{"id":"acl-2026"}' });
  const held = shellWith({ idb, net: (url) => Promise.resolve(url.startsWith(HOME) ? new Response('bad gateway', { status: 502 }) : json({})) });
  assert.deepEqual(await (await held.shell.fetch('/data/festivals/acl-2026.json')).json(), { id: 'acl-2026' });
  const none = shellWith({ net: () => Promise.resolve(new Response('gone', { status: 404 })) });
  assert.equal((await none.shell.fetch('/data/festivals/renamed.json')).status, 404, 'a real 404 stays loud (js/festivals.js treats it as a fault)');
});

test('a captive portal’s 200 login page is never kept as a festival', async () => {
  const { shell, idb } = shellWith({ net: () => Promise.resolve(new Response('<html>Sign in to Wi-Fi</html>', { status: 200 })) });
  await shell.fetch('/data/festivals/acl-2026.json');
  await settle();
  assert.equal(idb.rows.size, 0);
});

test('copy: what the phone holds with no network asked — the copy it fetched last, else the one that shipped, else nothing', async () => {
  const idb = fakeIndexedDB({ '/data/festivals/acl-2026.json': '{"id":"acl-2026","from":"last time"}' });
  const { shell, calls } = shellWith({
    idb,
    net: (url) => {
      if (url.startsWith(HOME)) return Promise.reject(new Error('copy() must never ask the network'));
      if (url === '/data/festivals/portola-2026.json') return Promise.resolve(json({ id: 'portola-2026', from: 'the app' }));
      if (url === '/data/festivals/broken.json') return Promise.resolve(new Response('<html>', { status: 200 }));
      return Promise.resolve(new Response('not found', { status: 404 }));
    },
  });
  assert.deepEqual(JSON.parse(await shell.copy('/data/festivals/acl-2026.json')), { id: 'acl-2026', from: 'last time' });
  assert.equal(calls.length, 0, 'the fetched copy needs no request at all');
  assert.deepEqual(JSON.parse(await shell.copy('/data/festivals/portola-2026.json')), { id: 'portola-2026', from: 'the app' });
  assert.equal(await shell.copy('/data/festivals/new-fest-2027.json'), null, 'a festival newer than the app: nothing held');
  assert.equal(await shell.copy('/data/festivals/broken.json'), null, 'never a copy that is not JSON');
  assert.equal(await shell.copy('/js/v3/app.js'), null, 'festival files only');
  assert.equal(await shell.copy(undefined), null);
  assert.ok(calls.every((c) => !c.url.startsWith(HOME)), 'no request left the phone');
});

test('a phone whose storage is blocked still gets its festival: every store failure is "no copy"', async () => {
  const throwing = { open() { throw new Error('SecurityError'); } };
  const { shell } = shellWith({ idb: throwing, net: (url) => (url.startsWith(HOME) ? Promise.reject(new TypeError('Load failed')) : Promise.resolve(json({ id: 'acl-2026' }))) });
  assert.deepEqual(await (await shell.fetch('/data/festivals/acl-2026.json')).json(), { id: 'acl-2026' });
  const noIdb = shellWith({ idb: null, net: () => Promise.resolve(json({ id: 'x' })) });
  assert.deepEqual(await (await noIdb.shell.fetch('/data/festivals/x.json')).json(), { id: 'x' });
});

test('a hide-time beacon to the server is a keepalive fetch with no credentials; any other beacon is the browser’s own', () => {
  const sent = [];
  const { shell, calls } = shellWith({ net: () => Promise.resolve(json({})), beacon: (url, data) => { sent.push([url, data]); return true; } });
  const body = new Blob(['{}'], { type: 'application/json' });
  assert.equal(shell.sendBeacon('/api/crew?t=abc', body), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${HOME}/api/crew?t=abc`);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.keepalive, true);
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(calls[0].init.body, body);
  assert.equal(sent.length, 0);
  assert.equal(shell.sendBeacon('https://elsewhere.example/hit', 'x'), true);
  assert.deepEqual(sent, [['https://elsewhere.example/hit', 'x']]);
});

// The page itself: the file run where a window is, with DOM functions that
// refuse a wrong receiver the way every browser does (Illegal invocation).
test('in a page, the shell replaces fetch and sendBeacon, and calls the real ones on their own objects', async () => {
  const seen = [];
  const win = {
    document: { querySelector: () => ({ content: 'fest.kevinhg.com' }) },
    location: new URL(PAGE),
    URL, Request, Response,
    indexedDB: fakeIndexedDB(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
  };
  win.fetch = function (input, init) {
    if (this !== win) throw new TypeError('Illegal invocation');
    seen.push(['fetch', String(input), init]);
    return Promise.resolve(json({ ok: true }));
  };
  const nav = {};
  Object.setPrototypeOf(nav, {
    sendBeacon(url) {
      if (this !== nav) throw new TypeError('Illegal invocation');
      seen.push(['beacon', String(url)]);
      return true;
    },
  });
  win.navigator = nav;
  const nativeFetch = win.fetch;
  vm.runInNewContext(SOURCE, { window: win });
  assert.notEqual(win.fetch, nativeFetch);
  assert.equal(typeof win.__fnNative.home, 'function');
  await win.fetch('/api/access?config=1');
  await win.fetch('/js/v3/app.js');
  assert.equal(nav.sendBeacon('https://elsewhere.example/hit', 'x'), true);
  assert.equal(nav.sendBeacon('/fn-i/batch', 'x'), true);
  assert.deepEqual(seen.map((s) => `${s[0]} ${s[1]}`), [
    `fetch ${HOME}/api/access?config=1`,
    'fetch /js/v3/app.js',
    'beacon https://elsewhere.example/hit',
    `fetch ${HOME}/fn-i/batch`,
  ]);
});

test('the file is a classic script: no import, no export, nothing a WKWebView would refuse before running it', () => {
  assert.doesNotMatch(SOURCE, /^\s*(import|export)\s/m);
  assert.doesNotThrow(() => new vm.Script(SOURCE));
});
