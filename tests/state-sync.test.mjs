// CORE-6 regression: applyRemoteDoc must report a visible change when the
// remote diff is notes-only (or meta-only) — the old visible-slice hash
// skipped both, so live crew notes never repainted.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};
globalThis.location = { origin: 'https://fest.kevinhg.com', hash: '' };

const state = await import('../js/state.js');
const { FESTIVAL_INDEX } = await import('../js/festivals.js');
const { isApiNotFound } = await import('../js/crew.js');

test('crew-gone requires OUR API\'s JSON 404 — platform 404s are transient', () => {
  const res = (status, type) => ({ status, headers: { get: () => type } });
  assert.equal(isApiNotFound(res(404, 'application/json; charset=utf-8')), true);
  assert.equal(isApiNotFound(res(404, 'text/html')), false, 'routing 404 must not forget crews');
  assert.equal(isApiNotFound(res(404, null)), false);
  assert.equal(isApiNotFound(res(200, 'application/json')), false);
});

FESTIVAL_INDEX.push({ id: 'sync-fest', status: 'scheduled' });
const TOKEN = 'synctesttoken_0123456789';

const base = () => ({
  v: 4,
  meta: { name: 'Crew' },
  spotify: {},
  people: { Kevin: { colorIndex: 0 } },
  festivals: { 'sync-fest': { selections: {} } },
  affinity: {},
});

test('a note-only remote change repaints; an identical doc does not', () => {
  store.clear();
  state.activateCrew(TOKEN, base(), 'sync-fest');

  const withNote = base();
  withNote.festivals['sync-fest'].notes = {
    fest: { 'Kevin.1752266000000.abc123': { author: 'Kevin', ts: '2026-07-11T20:00:00.000Z', text: 'car camping list started' } },
  };
  assert.equal(state.applyRemoteDoc(withNote), true, 'note-only diff must repaint');
  assert.equal(state.applyRemoteDoc(withNote), false, 'no diff, no repaint');
});

test('a crew rename repaints', () => {
  store.clear();
  state.activateCrew(TOKEN, base(), 'sync-fest');
  const renamed = base();
  renamed.meta.name = 'The Crew, Renamed';
  assert.equal(state.applyRemoteDoc(renamed), true);
});

test('a second stand-in before anything is chosen keeps the first wish: links still name it', () => {
  // v107 review, round 3 (Sol): showFestivalForNow captured the active
  // festival every call, so a second stand-in recorded the first stand-in as
  // the wish and invite links named a festival nobody chose.
  FESTIVAL_INDEX.push({ id: 'held-a', status: 'scheduled' }, { id: 'held-b', status: 'scheduled' });
  state.activateCrew(TOKEN, base(), null, { festival: 'sync-fest' });
  assert.equal(state.festivalForLinks(), 'sync-fest');
  state.showFestivalForNow('held-a');
  state.showFestivalForNow('held-b');
  assert.equal(state.activeFestivalId, 'held-b');
  assert.equal(state.isShownForNow(), true);
  assert.equal(state.festivalForLinks(), 'sync-fest', 'the festival the person asked for');
  state.setActiveFestivalId('held-b');
  assert.equal(state.festivalForLinks(), 'held-b', 'a festival chosen is no longer a stand-in');
});

test('a stand-in festival the crew really has keeps its row on disk, even with nothing picked in it', () => {
  // Copilot's review of v107: the save stripped any empty row for the
  // stand-in, so a crew that had the festival (nothing picked yet) lost it
  // from this phone's copy, and Your crews stopped listing it. Only the row
  // made to render the stand-in comes off.
  FESTIVAL_INDEX.push({ id: 'held-real', status: 'scheduled' }, { id: 'held-made', status: 'scheduled' });
  const doc = base();
  doc.festivals['held-real'] = { selections: {} };
  state.activateCrew(TOKEN, doc, null, { festival: 'sync-fest' });
  state.showFestivalForNow('held-real');
  state.persist();
  let saved = JSON.parse(localStorage.getItem(`fn_crew_doc_v3_${TOKEN}`));
  assert.ok(saved.festivals['held-real'], 'the crew’s own row stays');

  state.activateCrew(TOKEN, base(), null, { festival: 'sync-fest' });
  state.showFestivalForNow('held-made');
  assert.ok(state.crewDoc.festivals['held-made'], 'rendered');
  state.persist();
  saved = JSON.parse(localStorage.getItem(`fn_crew_doc_v3_${TOKEN}`));
  assert.ok(!saved.festivals['held-made'], 'the row made to render it stays off the disk');
  assert.ok(saved.festivals['sync-fest']);
});

// LEDGER follow-up 42 (v116). Offline, the open shows a stand-in; the person
// then switches in Settings to ANOTHER festival the phone holds and picks.
// The save only stripped the CURRENT stand-in's made row, so the old one —
// still empty, and never the crew's — landed on disk, and Your festivals
// listed it.
test('a switch away from a stand-in leaves its empty made row off the disk too', () => {
  FESTIVAL_INDEX.push({ id: 'held-left', status: 'scheduled' }, { id: 'held-next', status: 'scheduled' });
  const doc = base();
  doc.festivals['held-next'] = { selections: {} };
  state.activateCrew(TOKEN, doc, null, { festival: 'sync-fest' });
  state.showFestivalForNow('held-left');
  assert.ok(state.crewDoc.festivals['held-left'], 'the stand-in is rendered');
  state.setActiveFestivalId('held-next'); // Settings, still offline
  state.ensureFestivalState('held-next');
  state.recordSelection('Robyn', 'Kevin', 2);
  state.persist();
  const saved = JSON.parse(localStorage.getItem(`fn_crew_doc_v3_${TOKEN}`));
  assert.ok(!saved.festivals['held-left'], 'the row made for the stand-in never reaches the disk');
  assert.ok(saved.festivals['held-next'], 'the festival switched to is there');
});

// A private copy's own season (`onlyHere` on its row): a friend can't open it,
// so looking at it tells the crew nothing, and a pick still goes out.
test('a season only a private copy has: opening it queues nothing, a pick in it does', () => {
  FESTIVAL_INDEX.push({ id: 'copy-only', status: 'scheduled', onlyHere: true });
  localStorage.removeItem(`fn_crew_pending_v3_${TOKEN}`);
  state.activateCrew(TOKEN, base(), null, { festival: 'sync-fest' });
  state.setActiveFestivalId('copy-only');
  state.ensureFestivalState('copy-only');
  assert.ok(state.crewDoc.festivals['copy-only'], 'it renders');
  assert.equal((state.pendingChanges.festivals || {})['copy-only'], undefined, 'and the crew hears nothing');
  state.recordSelection('Robyn', 'Kevin', 2);
  assert.deepEqual(state.pendingChanges.festivals['copy-only'], { selections: { Robyn: { Kevin: 2 } } }, 'a pick is a real write');
});

// …and choosing the stand-in's OWN festival in Settings makes it a real one:
// its row joins the crew like any festival added, membership queued — the
// made row used to stay, so the choice saved without telling anyone.
test('choosing the stand-in\'s own festival queues its membership like any added festival', () => {
  FESTIVAL_INDEX.push({ id: 'held-chosen', status: 'scheduled' });
  localStorage.removeItem(`fn_crew_pending_v3_${TOKEN}`);
  state.activateCrew(TOKEN, base(), null, { festival: 'sync-fest' });
  state.showFestivalForNow('held-chosen');
  assert.equal((state.pendingChanges.festivals || {})['held-chosen'], undefined, 'a stand-in queues nothing');
  state.setActiveFestivalId('held-chosen');
  state.ensureFestivalState('held-chosen');
  assert.deepEqual((state.pendingChanges.festivals || {})['held-chosen'], { selections: {} }, 'chosen: the membership is queued');
  state.persist();
  const saved = JSON.parse(localStorage.getItem(`fn_crew_doc_v3_${TOKEN}`));
  assert.ok(saved.festivals['held-chosen'], 'and its row is the crew\'s now, on disk');
});
