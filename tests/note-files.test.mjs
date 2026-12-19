// The files in notes, server side (2026-12-18): what a note may say about a
// file, who may reach one, the ceilings, and what goes when a note goes. The
// door (api/file.js) is driven with a pretend store and crew doc; the last
// part runs api/crew.js itself over a real Postgres (PGlite), the merge it
// really uses, with a pretend file store.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { makeFileHandler } from '../api/file.js';
import crewHandler from '../api/crew.js';
import { validateIncoming, deepMerge, newCrewDoc, LIMITS } from '../api/_lib/crew-shared.mjs';
import {
  FILE_LIMITS, filePath, previewPath, fileProblem, liveFiles, crewIsFull, orphanedFiles, removeOrphans, storeCeiling, strayFiles,
} from '../api/_lib/files.mjs';

const CREW_A = 'crewtoken_A_0123456789ab';
const CREW_B = 'crewtoken_B_0123456789ab';
const FID = 'portola-2026';
const TS = '2026-12-18T00:00:00.000Z';
const idOf = (n) => `file${String(n).padStart(18, '0')}`;
const photo = (n = 1, over = {}) => ({ id: idOf(n), k: 'photo', n: 900_000, w: 1536, h: 2048, pn: 40_000, ...over });
const note = (over = {}) => ({ author: 'Maya', ts: TS, text: 'the map', ...over });
const gone = (over = {}) => note({ text: '', deleted: true, ...over });
const inFest = (map) => ({ festivals: { [FID]: { notes: { fest: map } } } });
const write = (n) => validateIncoming(inFest({ 'Maya.1.aaaaaa': n }));
const allowed = (n) => assert.deepEqual(write(n), { ok: true });
const refused = (n, why) => assert.equal(write(n).ok, false, why);

// ---- what a note may say -------------------------------------------------------

test('a note carries one file of each kind, and a photo needs no words', () => {
  allowed(note({ file: photo() }));
  allowed(note({ file: photo(), text: '' }));
  allowed(note({ file: photo(), text: '', re: 'Maya.1.root00' }));
  allowed(note({ file: photo(1, { k: 'gif', pn: 0 }) }));
  allowed(note({ file: photo(1, { k: 'pdf', name: 'Gate map <v2> & parking.pdf', pages: 2 }) }));
  allowed(note({ file: photo(1, { k: 'video', secs: 12.48 }) }));
  refused(note({ text: '' }), 'no words and no file is still an empty note');
});

test('a tombstone may keep its file', () => {
  allowed(gone({ file: photo() }));
  allowed(gone());
});

test('a file that is not exactly our shape is refused', () => {
  for (const file of [null, 'x', 7, [], {}, true]) refused(note({ file }), JSON.stringify(file));
  for (const key of ['id', 'k', 'n', 'w', 'h', 'pn']) {
    const { [key]: _, ...missing } = photo();
    refused(note({ file: missing }), `${key} is required`);
  }
  const wrong = {
    id: ['short', `${idOf(1)}x`, '../../../../etc/passwd', `${idOf(1).slice(0, 21)}/`, `${idOf(1)}\n`, 12],
    k: ['heic', 'html', 'constructor', '__proto__', '', null, ['photo']],
    n: [0, -1, 1.5, '900', null, NaN, Infinity],
    w: [0, 8193, 1.5, '10'],
    h: [0, 8193],
    pn: [-1, 0.5, null],
    name: ['a\nb', 'a\u0000b', 'a\u007fb', 'x'.repeat(81), 4],
    pages: [0, 2001, 1.5],
    secs: [-1, 36001, NaN, '3'],
  };
  for (const [key, values] of Object.entries(wrong)) {
    for (const v of values) refused(note({ file: photo(1, { [key]: v }) }), `${key}: ${String(v)}`);
  }
  for (const extra of ['url', 'path', 'constructor', 'toString']) refused(note({ file: photo(1, { [extra]: 'x' }) }), extra);
  refused(note({ file: JSON.parse(`{"__proto__":{"x":1},${JSON.stringify(photo()).slice(1)}`) }), '__proto__');
});

test('too big is its own answer, for the file and for its preview', () => {
  assert.equal(fileProblem(photo(1, { n: FILE_LIMITS.bytes })), null);
  assert.equal(fileProblem(photo(1, { n: FILE_LIMITS.bytes + 1 })).code, 'big');
  assert.equal(fileProblem(photo(1, { pn: FILE_LIMITS.previewBytes + 1 })).code, 'big');
  assert.equal(fileProblem(photo(1, { n: FILE_LIMITS.bytes + 1, k: 'zip' })).code, 'bad', 'a wrong shape first');
});

test('a pin is who, when, and up or down, on any note in the crew', () => {
  const pins = (p) => validateIncoming({ festivals: { [FID]: { pins: p } } }).ok;
  const pin = { by: 'Ross', ts: TS, on: true };
  assert.equal(pins({ 'Maya.1.aaaaaa': pin, 'Ross.2.bbbbbb': { ...pin, on: false } }), true);
  for (const key of ['by', 'ts', 'on']) {
    const { [key]: _, ...missing } = pin;
    assert.equal(pins({ 'Maya.1.aaaaaa': missing }), false, `${key} is required`);
  }
  for (const bad of [{ by: '<b>' }, { by: '' }, { ts: 'nope' }, { on: 1 }, { on: 'true' }, { text: 'x' }]) {
    assert.equal(pins({ 'Maya.1.aaaaaa': { ...pin, ...bad } }), false, JSON.stringify(bad));
  }
  for (const id of ['short', 'constructor', 'has space 123', 'x'.repeat(81)]) assert.equal(pins({ [id]: pin }), false, id);
  for (const p of [null, [], [pin], 'x']) assert.equal(pins(p), false);
  const many = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`Maya.${i}.aaaaaa`, pin]));
  assert.equal(pins(many(LIMITS.pinsPerWrite)), true);
  assert.equal(pins(many(LIMITS.pinsPerWrite + 1)), false);
});

// ---- whose file it is ------------------------------------------------------------

test('a path is the crew’s hash, the id and the kind, and never the token', () => {
  assert.match(filePath(CREW_A, photo()), /^f\/[0-9a-f]{32}\/file0+1\.jpg$/);
  for (const [k, ext] of [['photo', 'jpg'], ['gif', 'gif'], ['pdf', 'pdf'], ['video', 'mp4']]) {
    assert.ok(filePath(CREW_A, photo(1, { k })).endsWith(`/${idOf(1)}.${ext}`));
    assert.ok(previewPath(CREW_A, photo(1, { k })).endsWith(`/${idOf(1)}.p.jpg`));
  }
  assert.ok(!filePath(CREW_A, photo()).includes(CREW_A));
  assert.notEqual(filePath(CREW_A, photo()).split('/')[1], filePath(CREW_B, photo()).split('/')[1]);
  for (const bad of [{ id: '../x', k: 'photo' }, { id: idOf(1), k: 'exe' }, { id: idOf(1), k: 'constructor' }]) {
    assert.throws(() => filePath(CREW_A, bad));
    assert.throws(() => previewPath(CREW_A, bad));
  }
});

// ---- the door -----------------------------------------------------------------------

let ipSeq = 0;
function call(handler, { method = 'POST', token = CREW_A, headers = {}, query = {}, body, deps } = {}) {
  const req = {
    method, body, query,
    headers: { host: 'fest.kevinhg.com', 'x-forwarded-for': `10.2.${ipSeq >> 8}.${ipSeq++ & 255}`, ...(token ? { 'x-crew-token': token } : {}), ...headers },
  };
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200, headers: {}, body: undefined,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      status(c) { this.statusCode = c; return this; },
      json(o) { this.body = o; return this; },
      end() { return this; },
    };
    Promise.resolve(handler(req, res, deps)).then(() => resolve(res), reject);
  });
}
// A store that signs by saying what it was asked for.
function rig({ docs = { [CREW_A]: newCrewDoc('A', TS), [CREW_B]: newCrewDoc('B', TS) }, on = true, fail = null, full = false } = {}) {
  const calls = { doc: [], put: [], get: [] };
  const store = {
    on: () => on,
    putUrl: async (path, k, bytes) => { if (fail) throw fail; calls.put.push([path, k, bytes]); return `put:${path}`; },
    getUrls: async (paths) => { if (fail) throw fail; calls.get.push(paths); return { urls: paths.map((p) => `get:${p}`), until: 123 }; },
  };
  const ceiling = { due: () => null, full: () => full };
  const handler = makeFileHandler({ store, ceiling, crewDoc: async (t) => { calls.doc.push(t); return docs[t] || null; } });
  return { handler, calls };
}
async function quietly(run) {
  const logged = [];
  const orig = console.error;
  console.error = (...a) => logged.push(a.map(String).join(' '));
  try { return { out: await run(), logged: logged.join('\n') }; } finally { console.error = orig; }
}

test('preflight, cross-site, method and a missing token are refused before anything is asked', async () => {
  const { handler, calls } = rig();
  const body = { op: 'get', files: [{ id: idOf(1), k: 'photo' }] };
  assert.equal((await call(handler, { method: 'OPTIONS' })).statusCode, 204);
  assert.equal((await call(handler, { body, headers: { origin: 'https://evil.example' } })).statusCode, 403);
  assert.equal((await call(handler, { body, headers: { origin: 'capacitor://localhost' } })).statusCode, 200, 'the iOS app');
  assert.equal((await call(handler, { method: 'GET' })).statusCode, 405);
  for (const token of [null, 'short', 'has spaces in it and is long']) assert.equal((await call(handler, { body, token })).statusCode, 401);
  assert.equal((await call(handler, { body, token: null, query: { t: CREW_A } })).statusCode, 401, 'never from the query');
  assert.equal(calls.doc.length + calls.put.length, 0);
  assert.equal(calls.get.length, 1, 'the app’s, and no other');
});

test('put signs the file for its declared bytes, and its preview when there is one', async () => {
  const { handler, calls } = rig();
  const r = await call(handler, { body: { op: 'put', file: photo() } });
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body, { put: `put:${filePath(CREW_A, photo())}`, preview: `put:${previewPath(CREW_A, photo())}` });
  assert.equal(r.headers['cache-control'], 'no-store');
  assert.deepEqual(calls.put, [[filePath(CREW_A, photo()), 'photo', 900_000], [previewPath(CREW_A, photo()), 'photo', 40_000]]);
  const bare = await call(handler, { body: JSON.stringify({ op: 'put', file: photo(2, { k: 'gif', pn: 0 }) }) });
  assert.deepEqual(bare.body, { put: `put:${filePath(CREW_A, photo(2, { k: 'gif' }))}` });
});

test('put says why not, by code, and signs nothing', async () => {
  const doc = deepMerge(newCrewDoc('A', TS), inFest({ 'Maya.1.aaaaaa': note({ file: photo(1) }), 'Maya.2.bbbbbb': gone({ file: photo(2) }) }));
  const { handler, calls } = rig({ docs: { [CREW_A]: doc } });
  const put = (file, token) => call(handler, { body: { op: 'put', file }, token });
  const says = async (r, status, code) => { const { statusCode, body } = await r; assert.deepEqual([statusCode, body.code], [status, code]); };
  await says(put(photo(3, { n: FILE_LIMITS.bytes + 1 })), 413, 'big');
  await says(put(photo(3, { k: 'exe' })), 400, 'bad');
  await says(put(undefined), 400, 'bad');
  await says(put(photo(1)), 409, 'taken');
  await says(put(photo(1, { k: 'pdf' })), 409, 'taken');
  await says(put(photo(3), CREW_B), 404, undefined);
  await says(call(handler, { body: { op: 'delete' } }), 400, 'bad');
  await says(call(handler, {}), 400, 'bad');
  assert.equal(calls.put.length, 0);
  assert.equal((await put(photo(2))).statusCode, 200, 'a removed note’s id is free');
});

test('a crew is full at 200 files or 1 GB, counting only what its notes still show', async () => {
  const crewOf = (n, over = {}, make = note) => deepMerge(newCrewDoc('A', TS), inFest(
    Object.fromEntries(Array.from({ length: n }, (_, i) => [`Maya.${i}.aaaaaa`, make({ file: photo(i, over) })]))));
  const ask = async (doc, file = photo(999)) => (await call(rig({ docs: { [CREW_A]: doc } }).handler, { body: { op: 'put', file } })).body.code || 'ok';
  assert.equal(await ask(crewOf(199)), 'ok');
  assert.equal(await ask(crewOf(200)), 'full');
  assert.equal(await ask(crewOf(200, {}, gone)), 'ok', 'removed notes hold nothing');
  assert.equal(await ask(crewOf(200), photo(5)), 'taken', 'a retry of one that landed is not told the crew is full');
  const fifty = { n: FILE_LIMITS.bytes, pn: 0 };
  assert.equal(await ask(crewOf(20, fifty), photo(999, { n: 24 * 1024 * 1024, pn: 0 })), 'ok', '20 × 50 MB and 24 MB is 1 GB');
  assert.equal(await ask(crewOf(20, fifty), photo(999, { n: 24 * 1024 * 1024, pn: 1 })), 'full');
  // Counted across festivals, artists and dates; a file two notes share is one.
  const spread = { festivals: {
    a: { notes: { fest: { n1: note({ file: photo(1) }) }, artist: { GRiZ: { n2: note({ file: photo(2) }), n3: note({ file: photo(1) }) } } } },
    b: { notes: { day: { '2026-09-25|Folsom': { n4: note({ file: photo(3) }), n5: note() } } } },
  } };
  assert.deepEqual([...liveFiles(spread).keys()], [idOf(1), idOf(2), idOf(3)]);
  assert.equal(liveFiles({}).size + liveFiles(null).size, 0);
  assert.equal(crewIsFull(new Map(), photo()), false);
});

test('get signs both links for each file, and never asks the database', async () => {
  const { handler, calls } = rig();
  const r = await call(handler, { body: { op: 'get', files: [{ id: idOf(1), k: 'photo' }, { id: idOf(2), k: 'video' }] } });
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body, { until: 123, urls: {
    [idOf(1)]: { url: `get:${filePath(CREW_A, photo(1))}`, preview: `get:${previewPath(CREW_A, photo(1))}` },
    [idOf(2)]: { url: `get:${filePath(CREW_A, photo(2, { k: 'video' }))}`, preview: `get:${previewPath(CREW_A, photo(2))}` },
  } });
  assert.equal(r.headers['cache-control'], 'no-store');
  assert.equal(calls.doc.length, 0);
  const many = (n) => Array.from({ length: n }, (_, i) => ({ id: idOf(i), k: 'photo' }));
  assert.equal((await call(handler, { body: { op: 'get', files: many(60) } })).statusCode, 200);
  for (const files of [many(61), [], null, {}, [null], ['x'], [{ id: '../x', k: 'photo' }], [{ id: idOf(1), k: 'exe' }]]) {
    assert.equal((await call(handler, { body: { op: 'get', files } })).statusCode, 400, JSON.stringify(files)?.slice(0, 60));
  }
});

test('the crew boundary: nothing in a request makes crew A’s token reach crew B’s file', async () => {
  const { handler, calls } = rig();
  const theirs = filePath(CREW_B, photo()).split('/')[1];
  const tries = [
    { op: 'get', files: [{ id: idOf(1), k: 'photo' }] },
    { op: 'get', files: [{ id: idOf(1), k: 'photo', token: CREW_B, t: CREW_B, path: filePath(CREW_B, photo()) }], token: CREW_B, crew: CREW_B },
    { op: 'get', files: [{ id: `../${theirs}/${idOf(1)}`, k: 'photo' }] },
    { op: 'get', files: [{ id: idOf(1), k: `jpg/../../${theirs}/x` }] },
    { op: 'put', file: photo(), token: CREW_B },
    { op: 'put', file: photo(1, { path: filePath(CREW_B, photo()) }) },
  ];
  for (const body of tries) {
    const r = await call(handler, { body, query: { t: CREW_B } });
    assert.ok(!JSON.stringify(r.body).includes(theirs), JSON.stringify(body));
  }
  const ours = filePath(CREW_A, photo()).split('/')[1];
  for (const path of [...calls.get.flat(), ...calls.put.map((c) => c[0])]) assert.equal(path.split('/')[1], ours, path);
  assert.ok(calls.get.length === 2 && calls.put.length === 2, 'the well-formed ones were answered, from A’s own folder');
});

test('storage off is a 503 with its code; storage down is a 502, and the log names nothing', async () => {
  const off = rig({ on: false });
  for (const body of [{ op: 'put', file: photo() }, { op: 'get', files: [photo()] }]) {
    const r = await call(off.handler, { body });
    assert.deepEqual([r.statusCode, r.body.code], [503, 'off']);
  }
  assert.equal(off.calls.doc.length, 0);
  const down = rig({ fail: new TypeError(`fetch failed for ${filePath(CREW_A, photo())} ${CREW_A} map.pdf`) });
  for (const body of [{ op: 'put', file: photo(1, { k: 'pdf', name: 'map.pdf' }) }, { op: 'get', files: [photo()] }]) {
    const { out, logged } = await quietly(() => call(down.handler, { body }));
    assert.equal(out.statusCode, 502);
    assert.match(logged, /TypeError/);
    for (const secret of [CREW_A, idOf(1), 'map.pdf', 'f/']) assert.ok(!logged.includes(secret) && !JSON.stringify(out.body).includes(secret), secret);
  }
});

// ---- the whole store ---------------------------------------------------------------------

test('a full store signs no new upload, and everything in it still opens', async () => {
  const { handler, calls } = rig({ full: true });
  const r = await call(handler, { body: { op: 'put', file: photo() } });
  assert.deepEqual([r.statusCode, r.body.code, calls.put.length], [503, 'off', 0]);
  assert.equal((await call(handler, { body: { op: 'get', files: [{ id: idOf(1), k: 'photo' }] } })).statusCode, 200);
});

test('the store is measured once an hour, and Kevin hears once at each line', async () => {
  let size = 5;
  let lists = 0;
  const marks = new Set();
  const told = [];
  const store = {
    each: async function* each() {
      lists++;
      for (const m of marks) yield { pathname: `marks/${m}`, size: 0 };
      yield { pathname: 'f/a', size }; yield { pathname: 'f/b', size };
    },
    markOnce: async (name) => !marks.has(name) && !!marks.add(name),
    unmark: async (names) => { for (const n of names) marks.delete(n); },
  };
  const make = () => storeCeiling(store, { limit: { warn: 20, stop: 40 }, notify: async (text) => told.push(text) });
  const one = make();
  await one.due(1e12);
  assert.deepEqual([one.full(), told.length, one.due(1e12 + 1000)], [false, 0, null]);
  size = 10;
  await one.due(1e12 + 4e6);
  await make().due(1e12 + 4e6); // another server instance finds the same
  assert.deepEqual([one.full(), told.length], [false, 1]);
  size = 20;
  await one.due(1e12 + 8e6);
  assert.deepEqual([one.full(), told.length, lists], [true, 2, 4]);
  size = 1; // swept
  await one.due(1e12 + 12e6);
  assert.deepEqual([one.full(), [...marks]], [false, []], 'back under both lines, both marks go');
  // Filling up again is heard again; a send that fails hands its mark back,
  // so the next hour tries once more.
  size = 10;
  let up = false;
  const flaky = storeCeiling(store, { limit: { warn: 20, stop: 40 }, notify: async (text) => up && told.push(text) });
  await flaky.due(1e12);
  assert.deepEqual([told.length, [...marks]], [2, []], 'Slack down: no mark kept');
  up = true;
  await flaky.due(1e12 + 4e6);
  assert.deepEqual([told.length, [...marks]], [3, ['warned']]);
  const down = storeCeiling({ each() { throw new Error('storage is down'); } });
  await quietly(() => down.due(1e12));
  assert.equal(down.full(), false, 'a store that can’t be measured stops nobody');
});

test('a stray is a day old and named by no live note in any crew', () => {
  const now = Date.parse('2026-12-20T00:00:00Z');
  const blob = (pathname, uploadedAt = '2026-12-18T00:00:00Z') => ({ pathname, uploadedAt, size: 1 });
  const doc = deepMerge(newCrewDoc('A', TS), inFest({ 'Maya.1.aaaaaa': note({ file: photo(1) }), 'Maya.2.bbbbbb': gone({ file: photo(2) }) }));
  const strays = strayFiles([
    blob(filePath(CREW_A, photo(1))), blob(previewPath(CREW_A, photo(1))),
    blob(filePath(CREW_A, photo(2))),                               // its cleanup failed
    blob(filePath(CREW_A, photo(3)), '2026-12-19T12:00:00Z'),        // its note may still be coming
    blob(filePath(CREW_B, photo(1))),                               // a crew that is gone
    blob('marks/warned'),
  ], [{ token: CREW_A, doc }], now);
  assert.deepEqual(strays.map((b) => b.pathname), [filePath(CREW_A, photo(2)), filePath(CREW_B, photo(1))]);
});

// ---- what goes when a note goes -------------------------------------------------------

test('a removed note’s file is an orphan, read from the merged doc whatever the phone sent', () => {
  const doc = deepMerge(newCrewDoc('A', TS), inFest({ 'Maya.1.aaaaaa': note({ file: photo(1) }), 'Maya.2.bbbbbb': note({ file: photo(2) }) }));
  for (const tombstone of [gone(), gone({ file: photo(1) })]) {
    const delta = inFest({ 'Maya.1.aaaaaa': tombstone });
    assert.deepEqual(orphanedFiles(delta, deepMerge(doc, delta)).map((f) => f.id), [idOf(1)]);
  }
  for (const delta of [{}, { people: {} }, inFest({ 'Maya.1.aaaaaa': note({ text: 'edited' }) }), inFest({ 'Maya.3.cccccc': gone() })]) {
    assert.deepEqual(orphanedFiles(delta, deepMerge(doc, delta)), []);
  }
});

test('a file another live note still shows is kept, until that note goes too', () => {
  const shared = { festivals: { [FID]: { notes: {
    fest: { 'Maya.1.aaaaaa': note({ file: photo(1) }) },
    artist: { GRiZ: { 'Maya.2.bbbbbb': note({ file: photo(1) }) } },
  } } } };
  const first = inFest({ 'Maya.1.aaaaaa': gone() });
  const afterFirst = deepMerge(shared, first);
  assert.deepEqual(orphanedFiles(first, afterFirst), []);
  const second = { festivals: { [FID]: { notes: { artist: { GRiZ: { 'Maya.2.bbbbbb': gone() } } } } } };
  assert.deepEqual(orphanedFiles(second, deepMerge(afterFirst, second)).map((f) => f.id), [idOf(1)]);
});

test('cleaning up never throws and never hangs on a slow store', async () => {
  const doc = inFest({ 'Maya.1.aaaaaa': gone({ file: photo(1) }) });
  const slow = { on: () => true, remove: () => new Promise(() => {}) };
  const broken = { on: () => true, remove: () => { throw new Error(`no such blob ${filePath(CREW_A, photo())}`); } };
  for (const store of [slow, broken]) {
    const { logged } = await quietly(async () => { const r = await removeOrphans(CREW_A, doc, doc, store, 20); if (r) await r.work; });
    assert.match(logged, /cleanup failed/);
    assert.ok(!logged.includes(idOf(1)) && !logged.includes('f/'), logged);
  }
});

// ---- api/crew.js, over a real Postgres ---------------------------------------------------

let db;
let sql;
const origUrl = process.env.DATABASE_URL;
before(async () => {
  process.env.DATABASE_URL = 'postgres://unused.invalid/test'; // the handler asks only whether there is one
  db = new PGlite();
  await db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  // The two ways api/crew.js calls Neon: a tagged template, and .query(text, params).
  sql = async (parts, ...values) => (await db.query(parts.reduce((s, p, i) => `${s}$${i}${p}`), values)).rows;
  sql.query = async (text, params) => (await db.query(text, params)).rows;
});
after(async () => {
  if (origUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = origUrl;
  await db?.close();
});

async function crew(doc, remove = async () => {}) {
  await db.query('DELETE FROM crews');
  await db.query('INSERT INTO crews (token, doc) VALUES ($1, $2::jsonb)', [CREW_A, JSON.stringify(deepMerge(newCrewDoc('A', TS), doc))]);
  const removed = [];
  const store = { on: () => true, remove: async (paths) => { removed.push(paths); return remove(paths); } };
  const post = (data) => call(crewHandler, { token: null, query: { t: CREW_A }, body: { data, sv: 4 }, deps: { sql, store } });
  return { post, removed };
}

test('an older phone edits a photo’s note without knowing about the photo, and the photo stays', async () => {
  const { post, removed } = await crew(inFest({ 'Maya.1.aaaaaa': note({ text: '', file: photo(1) }) }));
  const r = await post(inFest({ 'Maya.1.aaaaaa': note({ text: 'gate B' }) }));
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body.festivals[FID].notes.fest['Maya.1.aaaaaa'], note({ text: 'gate B', file: photo(1) }));
  assert.deepEqual(removed, []);
});

test('an older phone removes a photo’s note: the photo and its preview go, and only those', async () => {
  const { post, removed } = await crew(inFest({ 'Maya.1.aaaaaa': note({ file: photo(1) }), 'Maya.2.bbbbbb': note({ file: photo(2) }) }));
  const r = await post(inFest({ 'Maya.1.aaaaaa': gone() }));
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body.festivals[FID].notes.fest['Maya.1.aaaaaa'].file, photo(1), 'the tombstone still says what it held');
  assert.deepEqual(removed, [[filePath(CREW_A, photo(1)), previewPath(CREW_A, photo(1))]]);
});

test('storage failing does not fail the write: the note is gone and the picks beside it landed', async () => {
  const { post } = await crew(inFest({ 'Maya.1.aaaaaa': note({ file: photo(1) }) }), async () => { throw new Error('storage is down'); });
  const delta = deepMerge(inFest({ 'Maya.1.aaaaaa': gone({ file: photo(1) }) }), { festivals: { [FID]: { selections: { GRiZ: { Maya: 4 } } } } });
  const { out } = await quietly(() => post(delta));
  assert.equal(out.statusCode, 200);
  assert.equal(out.body.festivals[FID].notes.fest['Maya.1.aaaaaa'].deleted, true);
  assert.equal(out.body.festivals[FID].selections.GRiZ.Maya, 4);
});

test('two people’s pins both land, a pin leaves the notes alone, and an unpin is a write', async () => {
  const { post, removed } = await crew(inFest({ 'Maya.1.aaaaaa': note({ file: photo(1) }) }));
  const pins = (p) => ({ festivals: { [FID]: { pins: p } } });
  await post(pins({ 'Maya.1.aaaaaa': { by: 'Ross', ts: TS, on: true } }));
  await post(pins({ 'Maya.2.bbbbbb': { by: 'Drew', ts: TS, on: true } }));
  const r = await post(pins({ 'Maya.1.aaaaaa': { by: 'Drew', ts: TS, on: false } }));
  assert.deepEqual(r.body.festivals[FID].pins, {
    'Maya.1.aaaaaa': { by: 'Drew', ts: TS, on: false }, 'Maya.2.bbbbbb': { by: 'Drew', ts: TS, on: true },
  });
  assert.deepEqual(r.body.festivals[FID].notes.fest['Maya.1.aaaaaa'], note({ file: photo(1) }));
  assert.deepEqual(removed, []);
});
