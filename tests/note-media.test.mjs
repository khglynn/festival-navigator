// Links, pins and files in notes, on the phone's side (2026-12-18). The server's
// side is tests/note-files.test.mjs; making a picked file ready is
// tests/attach.test.mjs. The one that matters most here is the way out: a note
// with a photo is never seen by the crew before its photo is there, and never
// lost because the field had no signal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://fest.kevinhg.com/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.requestAnimationFrame = (fn) => fn();
dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};
globalThis.location = { origin: 'https://fest.kevinhg.com', hash: '' };
const net = { onLine: true };
Object.defineProperty(globalThis, 'navigator', { value: net, configurable: true });
let made = 0;
URL.createObjectURL = () => `blob:${++made}`;
URL.revokeObjectURL = () => {};

// Storage and the server, as the phone meets them. `road` decides what happens.
const road = { put: 200, code: null, log: [] };
globalThis.fetch = async (url, { body }) => {
  const ask = JSON.parse(body);
  road.log.push(ask.op);
  const json = road.code ? { code: road.code, error: 'no' } : { put: 'https://files/f', preview: 'https://files/p' };
  return { ok: !road.code, status: road.code ? 409 : 200, json: async () => json };
};
globalThis.XMLHttpRequest = class {
  constructor() { this.upload = {}; }
  open(method, url) { this.url = url; }
  setRequestHeader() {}
  abort() { this.onabort(); }
  send() {
    road.log.push(this.url.slice(-1));
    setTimeout(() => {
      if (!road.put) { this.onerror(); return; }
      this.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 });
      this.status = road.put;
      this.onload();
    }, 1);
  }
};

const state = await import('../js/state.js');
const model = await import('../js/v3/model.js');
const { FESTIVALS, FESTIVAL_INDEX } = await import('../js/festivals.js');
const { splitLinks, plainWords, wordsInto } = await import('../js/v3/links.js');
const { pinTitle, noteLine } = await import('../js/v3/pins.js');
const { insteadOf } = await import('../js/v3/pick-file.js');
const { dayPins, dayWhisper } = await import('../js/v3/notes.js');
const { createRouter } = await import('../js/v3/router.js');
const outbox = await import('../js/v3/outbox.js');

const FID = 'media-fest';
FESTIVAL_INDEX.push({ id: FID, status: 'lineup' });
FESTIVALS[FID] = { id: FID, name: 'Media', dayMeta: { Saturday: { wd: 'Sat', date: 'Sep 26', iso: '2026-09-26' } }, artists: [{ name: 'GRiZ', day: 'Saturday' }] };
const TOKEN = 'mediatesttoken_012345678';
const open = () => state.activateCrew(TOKEN, {
  v: 4, meta: {}, spotify: {}, people: { Kevin: { colorIndex: 0 }, Drew: { colorIndex: 1 } },
  festivals: { [FID]: { selections: {} } }, affinity: {},
}, FID);
const TS = '2026-09-26T20:00:00.000Z';

// ---- links ---------------------------------------------------------------------------

test('a link in a note is a door, and the words around it are kept to the letter', () => {
  const text = 'Map (https://example.com/a_(b)), then www.portola.com. Not file:///etc or javascript:alert(1)';
  const parts = splitLinks(text);
  assert.deepEqual(parts.filter((p) => p.href).map((p) => p.href), ['https://example.com/a_(b)', 'https://www.portola.com/']);
  assert.equal(parts.filter((p) => p.text).map((p) => p.text).join('|'), 'Map (|), then |. Not file:///etc or javascript:alert(1)');
});

test('a link says where it goes: the known ones by name, the rest by the real host, never a query or a hash', () => {
  assert.equal(plainWords('see https://photos.app.goo.gl/Xy12 ok'), 'see Google Photos album ok');
  assert.equal(plainWords('https://share.icloud.com/photos/0abc'), 'iCloud photos');
  assert.equal(plainWords('https://maps.app.goo.gl/abc'), 'Google Maps');
  assert.equal(plainWords('https://good.com@bad.com/x'), 'bad.com/x');
  assert.equal(plainWords('https://fest.kevinhg.com/?a=1#g=SECRET'), 'fest.kevinhg.com');
});

test('a note is never read as markup', () => {
  const host = document.createElement('div');
  wordsInto(host, '<img src=x onerror=alert(1)> https://a.com/"><b>');
  assert.equal(host.querySelector('img, b'), null);
  const a = host.querySelector('a');
  assert.deepEqual([a.target, a.rel], ['_blank', 'noopener noreferrer']);
});

// ---- what a pin and a whisper say --------------------------------------------------------

test('a pin’s title is the note’s first line, else what the file calls itself', () => {
  assert.equal(pinTitle({ text: 'Map. Meet at the big tree' }), 'Map');
  assert.equal(pinTitle({ text: 'Set times: https://drive.google.com/x' }), 'Set times: Google Drive');
  assert.equal(pinTitle({ text: 'Doors at 4.30 by gate 2' }), 'Doors at 4.30 by gate 2');
  assert.equal(pinTitle({ text: '', file: { k: 'pdf', name: 'Shuttle.pdf' } }), 'Shuttle.pdf');
  assert.equal(noteLine({ text: '', file: { k: 'video' } }), 'Video');
  assert.ok(pinTitle({ text: 'long '.repeat(40) }).length <= 60);
});

test('a day’s pins stand over its whisper, which never says the same note twice', () => {
  open();
  const ctx = { fid: FID, meName: 'Kevin' };
  const add = (id, text) => state.recordNote(FID, 'day', '2026-09-26', id, { author: 'Drew', ts: TS, text });
  add('Drew.1.aaaaaa', 'Lockers by gate 2');
  state.recordPin(FID, 'Drew.1.aaaaaa', { by: 'Kevin', ts: TS, on: true });
  assert.equal(dayPins('2026-09-26', ctx, () => {}).querySelector('.pin-title').textContent, 'Lockers by gate 2');
  assert.equal(dayWhisper('2026-09-26', 'Saturday', ctx, () => {}), null, 'the tile already says it');
  add('Drew.2.bbbbbb', 'who is in?');
  const w = dayWhisper('2026-09-26', 'Saturday', ctx, () => {});
  assert.equal(w.querySelector('.text').textContent, 'who is in?');
  assert.match(w.querySelector('.more').textContent, /^2 notes/, 'it still counts the whole conversation');
});

test('a pin and a quick unpin leave a whole record to send, never a piece of one', () => {
  open();
  const id = 'Drew.1.aaaaaa';
  state.recordPin(FID, id, { by: 'Kevin', ts: TS, on: true });
  const sent = structuredClone(state.pendingChanges);
  state.recordPin(FID, id, { by: 'Kevin', ts: '2026-09-26T20:00:01.000Z', on: false });
  state.clearPending(sent);
  assert.deepEqual(state.pendingChanges.festivals[FID].pins[id], { by: 'Kevin', ts: '2026-09-26T20:00:01.000Z', on: false });
});

// ---- a file that can't go: the way that works, never a dead end -----------------------------

test('every file that can’t go in a note says what works instead', () => {
  const big = insteadOf({ why: 'big', size: 180 * 1024 * 1024, kind: 'video' });
  assert.equal(big.title, 'That video is 180 MB, and notes hold up to 50');
  for (const why of ['big', 'kind', 'unreadable']) {
    for (const kind of ['photo', 'video', 'pdf', 'other']) {
      const { title, body } = insteadOf({ why, kind, size: 6e7 });
      assert.ok(title && /paste (it|a link to it) here/.test(body), `${why} ${kind}: ${body}`);
    }
  }
});

// ---- Back and the full-screen file ----------------------------------------------------------

test('Back from a file opened in a thread is the thread; from a pin, the wall', () => {
  const log = [];
  const router = createRouter({ pushState() {}, replaceState() {}, back() {} });
  router.registerKind('sheet:', (k) => log.push(`open ${k}`), (k) => log.push(`close ${k}`));
  router.registerKind('view:', (k) => log.push(`open ${k}`), (k) => log.push(`close ${k}`));
  router.push('sheet:notes');
  router.push('view:a');
  assert.deepEqual(router.current(), ['sheet:notes', 'view:a']);
  router.onPopState({ layers: ['sheet:notes'] });
  assert.deepEqual(log, ['close view:a']);
  router.onPopState(null);
  router.push('view:b');
  router.push('sheet:thread'); // its Reply: the thread takes the picture's place
  assert.deepEqual(router.current(), ['sheet:thread']);
});

// ---- the way out ---------------------------------------------------------------------------

const until = async (ok) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => { setTimeout(r, 5); }); assert.ok(ok()); };
const photo = () => ({ meta: { k: 'photo', n: 4, w: 4, h: 3, pn: 2 }, blob: new Blob(['full']), preview: new Blob(['pv']) });
const landed = [];
let id = 0;
async function start() {
  outbox.resetOutbox();
  open();
  Object.assign(road, { put: 200, code: null, log: [] });
  net.onLine = true;
  landed.length = 0;
  await outbox.initOutbox({ onChange: () => {}, onLanded: (e) => landed.push(e) });
}
const send = (more = {}) => outbox.send({
  noteId: `Kevin.${++id}.aaaaaa`, fid: FID, scope: 'fest', target: null, pin: true, made: photo(),
  note: { author: 'Kevin', ts: TS, text: 'Map' }, ...more,
});
const waiting = () => outbox.waitingNotes(FID, 'fest', null);

test('a photo’s note goes to the crew only once its preview and itself are stored', async () => {
  await start();
  await send();
  assert.equal(waiting().length, 1, 'on your own screen at once');
  assert.equal(landed.length, 0);
  await until(() => landed.length);
  assert.deepEqual(road.log, ['put', 'p', 'f']);
  assert.equal(landed[0].pin, true);
  assert.match(landed[0].note.file.id, /^[A-Za-z0-9_-]{22}$/);
  await until(() => !waiting().length);
});

test('no signal: it waits, says so, and sends itself when the phone is back', async () => {
  await start();
  net.onLine = false;
  await send();
  assert.equal(waiting()[0].sending.st, 'waiting');
  assert.match(await outbox.load(waiting()[0].file, 'f'), /^blob:/, 'and it opens whole: the photo is on this phone');
  assert.deepEqual(road.log, []);
  net.onLine = true;
  window.dispatchEvent(new window.Event('online'));
  await until(() => landed.length);
});

test('signal lost half way is a wait, not a failure, and the next try finishes it', async () => {
  await start();
  road.put = 0;
  await send();
  await until(() => waiting()[0].sending.st === 'waiting');
  assert.equal(landed.length, 0);
  road.put = 200;
  outbox.flush();
  await until(() => landed.length);
});

test('the server’s no is said, and the person can try again or take it back', async () => {
  await start();
  road.code = 'full';
  await send();
  await until(() => waiting()[0].sending.st === 'failed');
  assert.equal(waiting()[0].sending.why, 'full');
  road.code = null;
  outbox.retry(waiting()[0].id);
  await until(() => landed.length);
  road.code = 'full';
  await send();
  await until(() => waiting()[0].sending.st === 'failed');
  await outbox.drop(waiting()[0].id);
  assert.equal(waiting().length, 0);
});

test('an upload that landed without this page hearing is finished, never sent twice', async () => {
  await start();
  road.code = 'taken';
  await send();
  await until(() => landed.length);
  assert.deepEqual(road.log, ['put'], 'no bytes went again');
});

test('a note still on its way is threaded by time with the crew’s, and takes no reply yet', async () => {
  await start();
  net.onLine = false;
  state.recordNote(FID, 'fest', null, 'Drew.9.bbbbbb', { author: 'Drew', ts: '2026-09-26T21:00:00.000Z', text: 'later' });
  await send();
  const threads = model.threadsFor(state.crewDoc, FID, 'fest', null, [], waiting());
  assert.deepEqual(threads.map((t) => t.root.text), ['Map', 'later']);
  assert.ok(threads[0].root.sending);
  outbox.resetOutbox();
});

test('All notes finds a waiting first note on a section and an artist, not only the festival', async () => {
  await start();
  net.onLine = false;
  await send({ scope: 'day', target: '2026-09-26|Afters' });
  await send({ scope: 'artist', target: 'Four Tet' });
  assert.deepEqual([...outbox.waitingTargets(FID, 'day')], ['2026-09-26|Afters']);
  assert.deepEqual([...outbox.waitingTargets(FID, 'artist')], ['Four Tet']);
  assert.deepEqual([...outbox.waitingTargets('another-fest', 'artist')], []);
  outbox.resetOutbox();
});
