// One edit the server won't take never holds up the rest (2026-12-23). A push
// carries everything waiting and the server takes all of it or none, so one
// bad note used to stop every later pick on that phone, for good. Here the
// phone's own engine (js/state.js, js/sync.js) talks to the app's real server
// code and database, the safe copy's (scripts/local.mjs), with nothing faked
// between them but the signal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { startLocal } from '../scripts/local.mjs';

const local = await startLocal({ seed: false, quiet: true });
const serverFetch = globalThis.fetch;
test.after(() => local.close());

// The phone and the server share this process, so the database driver sees a
// window and warns, on every query, that it is in a browser.
const { warn } = console;
console.warn = (...a) => { if (!/directly from the browser/.test(String(a[0]))) warn(...a); };

const dom = new JSDOM('<!doctype html><html><body><div id="sync-label"></div></body></html>');
globalThis.window = dom.window;
globalThis.document = dom.window.document;
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.location = { origin: 'https://fest.kevinhg.com', hash: '', hostname: 'fest.kevinhg.com' };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });

const state = await import('../js/state.js');
const sync = await import('../js/sync.js');
const crew = await import('../js/crew.js');
const { FESTIVAL_INDEX } = await import('../js/festivals.js');
const FID = 'made-up-fest';
FESTIVAL_INDEX.push({ id: FID, status: 'lineup' });

let posts = 0;
let dieAfter = Infinity; // the signal goes after this many sends
let boardFull = false; // the crew takes a name and nothing more
globalThis.fetch = async (url, opts = {}) => {
  if (opts.method === 'POST') {
    if (posts >= dieAfter) throw new TypeError('Failed to fetch');
    posts += 1;
    if (boardFull && JSON.parse(opts.body).data?.festivals) {
      return new Response(JSON.stringify({ error: 'This crew\'s board is full (262144 bytes max) — clearing some notes will make room' }), { status: 413, headers: { 'Content-Type': 'application/json' } });
    }
  }
  // Every crew here is made from a phone of its own: ten an hour is the limit on one.
  const from = String(url) === '/api/crew' ? { 'x-forwarded-for': `10.0.0.${crews += 1}` } : {};
  return serverFetch(String(url).startsWith('/') ? local.origin + url : url, { ...opts, headers: { ...opts.headers, ...from } });
};
let crews = 0;
const told = [];
sync.initSync({ onSyncBlocked: (reason, edit) => told.push({ reason, edit }) });

const people = (...names) => Object.fromEntries(names.map((n, i) => [n, { colorIndex: i % 24 }]));
const ask = async (path, opts) => { const r = await serverFetch(local.origin + path, opts); return { status: r.status, body: await r.json() }; };
const anotherPhone = async (token, data) => {
  const r = await ask(`/api/crew?t=${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data, sv: 4 }) });
  assert.equal(r.status, 200, `the other phone's write lands: ${JSON.stringify(r.body).slice(0, 200)}`);
};
const onServer = async (token) => (await ask(`/api/crew?t=${token}`)).body;

// A crew on the server, and this phone in it as `me`.
async function phoneIn(me, names = [me]) {
  const { token, doc } = await crew.createCrew('Made up', names[0], { colorIndex: 0 }, FID);
  if (names.length > 1) await anotherPhone(token, { people: people(...names) });
  crew.setMe(token, me);
  state.activateCrew(token, names.length > 1 ? await onServer(token) : doc);
  state.setActiveFestivalId(FID);
  state.ensureFestivalState(FID);
  posts = 0; dieAfter = Infinity; boardFull = false; told.length = 0;
  return token;
}
const picksIn = (doc) => doc.festivals[FID].selections;
const TOO_LONG = 'x'.repeat(101); // no artist is this long, so the server says no

test('one bad edit among two hundred picks: the picks land, in a handful of sends, and it is said once', async () => {
  const token = await phoneIn('Ana');
  for (let i = 0; i < 200; i++) state.recordSelection(i === 77 ? TOO_LONG : `Act ${i}`, 'Ana', 1);
  await sync.pushSync();
  assert.equal(Object.keys(picksIn(await onServer(token))).length, 199, 'every other pick is with the crew');
  assert.ok(posts <= 20, `found by halving, not one by one (${posts} sends)`);
  assert.equal(sync.syncState(), 'blocked', 'the dot still says something needs a look');
  assert.equal(told.length, 1);
  assert.deepEqual(told[0].edit.path.slice(-2), [TOO_LONG, 'Ana'], 'and which edit it was');
  assert.ok(state.hasPending(), 'nothing local is thrown away');

  posts = 0;
  await sync.pushSync();
  await sync.pollSync();
  await sync.pushSync();
  assert.equal(posts, 0, 'an edit the server refused is not sent again and again');

  state.recordSelection('Robyn', 'Ana', 4);
  await sync.pushSync();
  assert.equal(posts, 1, 'the next pick goes straight through');
  assert.equal(picksIn(await onServer(token)).Robyn.Ana, 4);
  assert.equal(told.length, 1, 'and the bad edit is not announced twice');
});

test('a server that refuses everything is asked a bounded number of times, and nothing is lost', async () => {
  const token = await phoneIn('Ana');
  for (let i = 0; i < 150; i++) state.recordSelection(`${TOO_LONG}${i}`, 'Ana', 1);
  await sync.pushSync();
  assert.ok(posts <= 62, `${posts} sends`);
  assert.equal(told.length, 1);
  assert.equal(Object.keys(state.pendingChanges.festivals[FID].selections).length, 150, 'every one is still on the phone');
  posts = 0;
  await sync.pushSync();
  assert.equal(posts, 0);
  state.recordSelection('Robyn', 'Ana', 1);
  await sync.pushSync();
  assert.equal(picksIn(await onServer(token)).Robyn.Ana, 1, 'and a good one still goes');
});

test('a signal that dies halfway through loses nothing: the next push finishes it', async () => {
  const token = await phoneIn('Ana');
  for (let i = 0; i < 60; i++) state.recordSelection(i === 41 ? TOO_LONG : `Act ${i}`, 'Ana', 2);
  dieAfter = 4;
  await sync.pushSync();
  assert.equal(sync.syncState(), 'offline', 'no answer is no signal, not a fault');
  dieAfter = Infinity;
  await sync.pushSync();
  assert.equal(Object.keys(picksIn(await onServer(token))).length, 59);
});

test('your own name, taken by somebody else: your picks wait, everyone else’s go, and nobody is joined up', async () => {
  const token = await phoneIn('Ben');
  crew.setMe(token, 'maya'); // joined with no signal
  state.recordPerson('maya', { colorIndex: 3 });
  state.recordSelection('Robyn', 'maya', 4);
  state.recordSelection('Robyn', 'Ben', 1);
  await anotherPhone(token, { people: people('Maya'), festivals: { [FID]: { selections: { Robyn: { Maya: 2 } } } } });
  await sync.pushSync();
  let doc = await onServer(token);
  assert.deepEqual(picksIn(doc).Robyn, { Maya: 2, Ben: 1 }, 'Ben’s pick arrives; Maya’s own is hers');
  assert.equal(doc.people.maya, undefined);
  assert.deepEqual(told.map((t) => t.edit.path), [['people', 'maya']], 'the person is told it is the name');

  posts = 0;
  await sync.pushSync();
  assert.equal(posts, 0);
  // The other Maya turns out to be a mistake and is taken off the crew.
  await anotherPhone(token, { people: { Maya: { colorIndex: 0, removed: true } } });
  sync.tryAgain();
  await sync.pushSync();
  doc = await onServer(token);
  assert.equal(picksIn(doc).Robyn.maya, 4, 'and the picks that waited go in');
  assert.ok(doc.people.maya && !doc.people.maya.removed);
});

test('a friend added to a full crew with no signal: only they stay behind', async () => {
  const names = Array.from({ length: 24 }, (_, i) => `Friend ${i + 1}`);
  const token = await phoneIn('Friend 1', names);
  state.recordPerson('One Too Many', { colorIndex: 1 });
  state.recordSelection('Robyn', 'One Too Many', 1);
  state.recordSelection('Robyn', 'Friend 1', 4);
  await sync.pushSync();
  const doc = await onServer(token);
  assert.deepEqual(picksIn(doc).Robyn, { 'Friend 1': 4 });
  assert.deepEqual(told.map((t) => t.edit.path), [['people', 'One Too Many']]);
});

test('a pin put up hours ago with no signal does not undo the crew’s newer unpin', async () => {
  const token = await phoneIn('Ana', ['Ana', 'Ben']);
  const note = 'Ana.1234567890';
  await anotherPhone(token, { festivals: { [FID]: {
    notes: { fest: { [note]: { author: 'Ana', text: 'The big tree', ts: '2026-09-26T18:00:00Z' } } },
    pins: { [note]: { by: 'Ben', ts: '2026-09-26T21:00:00Z', on: false } },
  } } });
  state.recordPin(FID, note, { by: 'Ana', ts: '2026-09-26T19:00:00Z', on: true });
  state.recordSelection('Robyn', 'Ana', 1);
  await sync.pushSync();
  let doc = await onServer(token);
  assert.equal(doc.festivals[FID].pins[note].on, false, 'the newest move stands');
  assert.equal(picksIn(doc).Robyn.Ana, 1);
  state.recordPin(FID, note, { by: 'Ana', ts: '2026-09-26T22:00:00Z', on: true });
  await sync.pushSync();
  doc = await onServer(token);
  assert.equal(doc.festivals[FID].pins[note].on, true, 'and a newer one of yours still counts');
});

test('a note pasted from a PDF or a slide lands, and one an older build left waiting is mended', async () => {
  const token = await phoneIn('Ana');
  const at = { author: 'Ana', ts: '2026-09-26T18:00:00Z' };
  state.recordNote(FID, 'fest', null, 'Ana.0000000001', { ...at, text: 'Gate 3\u000bthen left\u0000\u0007' });
  await sync.pushSync();
  assert.equal((await onServer(token)).festivals[FID].notes.fest['Ana.0000000001'].text, 'Gate 3\nthen left');

  // What build 131 kept: the characters still in it, and refused ever since.
  store.set(state.LS.pending(token), JSON.stringify({ festivals: { [FID]: { notes: { fest: { 'Ana.0000000002': { ...at, text: 'Page one\u000cPage two' } } } } } }));
  state.activateCrew(token, await onServer(token));
  await sync.pushSync();
  assert.equal((await onServer(token)).festivals[FID].notes.fest['Ana.0000000002'].text, 'Page one\nPage two');
  assert.equal(told.length, 0, 'and nobody had to hear about it');
});

test('picking as somebody else, with nothing waiting, sends nothing', async (t) => {
  await phoneIn('Ana');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  sync.tryAgain();
  t.mock.timers.tick(5000);
  assert.equal(posts, 0);
});

test('and when that Maya is you: Switch brings your picks along, with the record this phone already has', async () => {
  const token = await phoneIn('Ben');
  crew.setMyPerson({ token: 'made-up-person-token-000', id: 'madeUpPid001', name: 'maya', crews: {} });
  crew.setMe(token, 'maya');
  state.recordPerson('maya', { colorIndex: 3, pid: 'madeUpPid001' }); // app.js stampIdentity puts it there
  state.recordSelection('Robyn', 'maya', 4);
  await anotherPhone(token, { people: people('Maya') });
  await sync.pushSync();
  assert.equal(sync.syncState(), 'blocked');
  crew.setMe(token, 'Maya'); // Settings, "Not you? Switch"
  sync.tryAgain();
  await sync.pushSync();
  await sync.pushSync();
  const doc = await onServer(token);
  assert.deepEqual(picksIn(doc).Robyn, { Maya: 4 });
  assert.equal(doc.people.maya, undefined, 'one of them');
  assert.equal(sync.syncState(), 'online');
  crew.setMyPerson(null);
});

test('a refused edit that is put right clears the dot at once', async () => {
  const token = await phoneIn('Ana');
  const id = 'Ana.0000000003', at = { author: 'Ana', ts: '2026-09-26T18:00:00Z' };
  state.recordNote(FID, 'fest', null, id, { ...at, text: 'x'.repeat(501) }); // one over what a note may hold
  await sync.pushSync();
  assert.equal(sync.syncState(), 'blocked');
  assert.equal(sync.toSend(), false, 'nothing to ask again for: a page put away rests');
  state.recordNote(FID, 'fest', null, id, { ...at, text: 'short' });
  assert.equal(sync.toSend(), true);
  await sync.pushSync();
  assert.equal((await onServer(token)).festivals[FID].notes.fest[id].text, 'short');
  assert.equal(sync.syncState(), 'online');
  state.recordSelection('Robyn', 'Ana', 1);
  await sync.pushSync();
  assert.equal(sync.syncState(), 'online');
});

test('a full board, with a name waiting too: said once, and not asked again', async () => {
  await phoneIn('Ana');
  boardFull = true;
  state.recordPerson('Zed', { colorIndex: 4 });
  state.recordSelection('Robyn', 'Zed', 1);
  state.recordSelection('Robyn', 'Ana', 1);
  await sync.pushSync();
  assert.equal(sync.syncState(), 'blocked');
  assert.equal(told.length, 1);
  assert.match(told[0].reason, /board is full/);
  posts = 0;
  await sync.pushSync();
  assert.equal(posts, 0);
  assert.equal(told.length, 1);
});

test('half an emoji in a note goes, and a whole one stays', async () => {
  const token = await phoneIn('Ana');
  state.recordNote(FID, 'fest', null, 'Ana.0000000004', { author: 'Ana', ts: '2026-09-26T18:00:00Z', text: 'see you\ud83e there 🪩\udea9' });
  await sync.pushSync();
  assert.equal((await onServer(token)).festivals[FID].notes.fest['Ana.0000000004'].text, 'see you there 🪩');
});
