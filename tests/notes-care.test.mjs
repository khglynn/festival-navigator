// What Apple asks of any app where people post to each other (guideline 1.2),
// in the notes: report one, hide a person, and a word check before one is
// saved (js/v3/report.js, js/v3/hidden.js, js/word-check.js; 2026-12-24).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.CSS = dom.window.CSS;
globalThis.requestAnimationFrame = (fn) => fn();
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k), clear: () => store.clear(),
};
globalThis.location = { origin: 'https://fest.kevinhg.com', hash: '' };
dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });

const state = await import('../js/state.js');
const model = await import('../js/v3/model.js');
const crew = await import('../js/crew.js');
const { FESTIVALS, FESTIVAL_INDEX } = await import('../js/festivals.js');
const notes = await import('../js/v3/notes.js');
const { isHidden, setHidden, hiddenNames } = await import('../js/v3/hidden.js');
const { reportMail, sendReport, REPORT_EMAIL, WHYS } = await import('../js/v3/report.js');
const { wordProblem } = await import('../js/word-check.js');

const FID = 'care-fest';
const TOKEN = 'caretesttoken_0123456789';
FESTIVAL_INDEX.push({ id: FID, name: 'Care', year: "'27", status: 'lineup' });
FESTIVALS[FID] = { id: FID, name: 'Care', artists: [{ name: 'Robyn', day: 'Saturday' }] };
const note = (author, min, text, more = {}) => ({ author, ts: new Date(Date.UTC(2026, 8, 26, 20, min)).toISOString(), text, ...more });
const fresh = () => {
  store.clear();
  state.activateCrew(TOKEN, { v: 4, meta: { name: 'Care crew' }, spotify: {}, affinity: {},
    people: { Ana: { colorIndex: 0, pid: 'pid_ana_0001' }, Ben: { colorIndex: 1, pid: 'pid_ben_0001' }, Cy: { colorIndex: 2 } },
    festivals: { [FID]: { selections: { Robyn: { Ben: 3 } },
      notes: { fest: { 'Ben.1.a': note('Ben', 1, 'awful words'), 'Ana.2.b': note('Ana', 2, 'stop it', { re: 'Ben.1.a' }), 'Cy.3.c': note('Cy', 3, 'meet at the tree') } },
      pins: { 'Ben.1.a': { by: 'Ben', ts: '2026-09-26T20:01:00Z', on: true } } } } }, FID);
  crew.setMe(TOKEN, 'Ana');
};
let hid = [];
const ctx = { fid: FID, meName: 'Ana', picks: {}, affinity: null, lowPower: true, onNotesChange: () => {}, onHidden: (n) => hid.push(n) };
const sheet = () => document.getElementById('artist-sheet');
const row = (id) => [...sheet().querySelectorAll('.n-note')].find((n) => n.dataset.note === id);
const button = (root, words) => [...root.querySelectorAll('button, a')].find((b) => b.textContent === words);
const tap = (b) => b.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
const settled = () => new Promise((r) => setTimeout(r, 0));

test('Report is on everybody else’s note, never on your own', () => {
  fresh();
  notes.openFestNotes(ctx, () => {});
  assert.ok(button(row('Ben.1.a'), 'Report'));
  assert.ok(button(row('Cy.3.c'), 'Report'));
  assert.equal(button(row('Ana.2.b'), 'Report'), undefined);
  notes.closeSheet();
});

test('a report asks what’s wrong first, names the note and the crew to the server, and says it went', async () => {
  fresh();
  const asked = [];
  globalThis.fetch = async (url, opts) => { asked.push([url, opts]); return new Response(JSON.stringify({ sent: true }), { status: 200 }); };
  notes.openFestNotes(ctx, () => {});
  tap(button(row('Ben.1.a'), 'Report'));
  assert.equal(button(row('Ben.1.a'), 'Send to Kevin').disabled, true, 'nothing goes before a reason');
  tap(button(row('Ben.1.a'), WHYS[0][1]));
  notes.refreshOpenSheet(); // a crew-mate's sync redraws the thread: the question stays
  tap(button(row('Ben.1.a'), 'Send to Kevin'));
  await settled(); await settled();
  assert.equal(asked.length, 1);
  assert.equal(asked[0][0], '/api/report', 'the crew’s key is never in the address');
  assert.equal(asked[0][1].headers['X-Crew-Token'], TOKEN);
  assert.deepEqual(JSON.parse(asked[0][1].body), { fid: FID, scope: 'fest', target: null, noteId: 'Ben.1.a', why: 'hateful' });
  assert.match(row('Ben.1.a').textContent, /Sent to Kevin/);
  tap(button(row('Ben.1.a'), 'Done'));
  assert.equal(row('Ben.1.a').querySelector('.n-report'), null);
  notes.closeSheet();
});

test('when it can’t send, an email with everything in it is offered, and never the crew’s key', async () => {
  fresh();
  for (const answer of [async () => new Response('<html>', { status: 404 }), async () => { throw new TypeError('no signal'); }, async () => new Response('{}', { status: 200 })]) {
    assert.equal(await sendReport({ fid: FID, scope: 'fest', target: null, note: { id: 'x' }, why: 'other' }, { fetchImpl: answer }), false);
  }
  globalThis.fetch = async () => new Response('nope', { status: 404 });
  notes.openFestNotes(ctx, () => {});
  tap(button(row('Ben.1.a'), 'Report'));
  tap(button(row('Ben.1.a'), WHYS[1][1]));
  tap(button(row('Ben.1.a'), 'Send to Kevin'));
  await settled(); await settled();
  const mail = button(row('Ben.1.a'), 'Email it to Kevin');
  assert.ok(mail.href.startsWith(`mailto:${REPORT_EMAIL}?`));
  const words = decodeURIComponent(mail.href);
  for (const has of ['It’s sexual', 'Ben', 'awful words', 'Care crew', 'Ben.1.a']) assert.ok(words.includes(has), has);
  assert.ok(!words.includes(TOKEN));
  notes.closeSheet();
  assert.match(decodeURIComponent(reportMail({ fid: FID, scope: 'artist', target: 'Robyn', note: { ...note('Cy', 1, ''), id: 'q', file: { k: 'photo' } }, why: 'other' })), /Attached: Photo[\s\S]*Robyn/);
});

test('a slow press works in the Report panel, on a note that shows Pin; a hold on the note itself still opens nothing', async () => {
  fresh();
  globalThis.fetch = async () => new Response('nope', { status: 404 });
  notes.openFestNotes(ctx, () => {});
  // A finger down for longer than the hold that shows a note's words (HOLD_MS),
  // then the click its lift sends. True when that click got through.
  const slowPress = async (el) => {
    const finger = (type) => el.dispatchEvent(Object.assign(new dom.window.MouseEvent(type, { bubbles: true, clientX: 5, clientY: 5 }), { pointerType: 'touch' }));
    finger('pointerdown');
    await new Promise((r) => setTimeout(r, 400));
    finger('pointerup');
    return el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  };
  tap(button(row('Ben.1.a'), 'Report'));
  assert.ok(button(row('Ben.1.a'), 'Unpin'), 'the note still has words of its own to hold for');
  await slowPress(button(row('Ben.1.a'), WHYS[0][1]));
  assert.equal(button(row('Ben.1.a'), 'Send to Kevin').disabled, false, 'the reason took');
  await slowPress(button(row('Ben.1.a'), 'Send to Kevin'));
  await settled(); await settled();
  const mail = button(row('Ben.1.a'), 'Email it to Kevin');
  assert.ok(mail, 'the report was tried, and the email is offered');
  assert.equal(await slowPress(mail), true, 'the email opens');
  assert.equal(await slowPress(row('Ben.1.a').querySelector('.n-text')), false, 'a hold on the note is for the note');
  await slowPress(button(row('Ben.1.a'), 'Cancel'));
  assert.equal(row('Ben.1.a').querySelector('.n-report'), null);
  notes.closeSheet();
});

test('a report that fails after its sheet is closed still says so', async () => {
  fresh();
  let answer, unsent = 0;
  globalThis.fetch = () => new Promise((r) => { answer = r; });
  const mine = { ...ctx, onReportUnsent: () => { unsent++; } };
  const send = () => { tap(button(row('Ben.1.a'), 'Report')); tap(button(row('Ben.1.a'), WHYS[0][1])); tap(button(row('Ben.1.a'), 'Send to Kevin')); };
  notes.openFestNotes(mine, () => {});
  send();
  notes.closeSheet();
  answer(new Response('', { status: 502 }));
  await settled(); await settled();
  assert.equal(unsent, 1);
  notes.openFestNotes(mine, () => {});
  send();
  tap(button(row('Ben.1.a'), WHYS[2][1]));
  assert.equal(button(row('Ben.1.a'), 'Sending…').disabled, true, 'a second reason while it sends doesn’t send twice');
  answer(new Response('', { status: 502 }));
  await settled(); await settled();
  assert.equal(unsent, 1, 'with the panel still there, the panel says it');
  assert.ok(button(row('Ben.1.a'), 'Email it to Kevin'));
  notes.closeSheet();
});

test('a crew link pasted in a note never goes out in the email whole', () => {
  fresh();
  const other = 'anothercrewtoken_01234567';
  const mail = decodeURIComponent(reportMail({ fid: FID, scope: 'fest', target: null, why: 'other',
    note: { ...note('Ben', 1, `join https://fest.kevinhg.com/f/care-fest#g=${other}&f=care-fest or #p=${other} or ${TOKEN}`), id: 'x' } }));
  assert.ok(!mail.includes(other) && !mail.includes(TOKEN), mail);
  assert.match(mail, /join https:\/\/fest\.kevinhg\.com\/f\/care-fest#g=…&f=care-fest/);
  // The same key with nothing to say it is one, and inside an encoded link.
  const hidden = decodeURIComponent(reportMail({ fid: 'beyond-wonderland-gorge-2027', scope: 'fest', target: null, why: 'other',
    note: { ...note('Ben', 1, `use ${other}, or https://x.test/?to=${encodeURIComponent(`https://fest.kevinhg.com/#g=${other}&f=care-fest`)} tonight`), id: 'Ben.1790449260000.local6' } }));
  assert.ok(!hidden.includes(other), hidden);
  assert.match(hidden, /use …, or https:\/\/x\.test\//, 'the rest of the note is there to read');
  assert.match(hidden, /Beyond Wonderland/i, 'and so is a festival with a long id');
  assert.match(hidden, /Note: Ben\.1790449260000\.local6$/, 'and which note it was');
});

test('hiding somebody takes their notes, their pins and every count of them off this phone, and nothing goes to the crew', () => {
  fresh();
  hid = [];
  const before = JSON.stringify(state.pendingChanges);
  notes.openFestNotes(ctx, () => {});
  tap(button(row('Ben.1.a'), 'Report'));
  tap(button(row('Ben.1.a'), 'Hide Ben’s notes and photos'));
  assert.deepEqual(hid, ['Ben']);
  assert.equal(row('Ben.1.a'), undefined);
  assert.ok(row('Ana.2.b'), 'what others answered stays');
  assert.match(sheet().textContent, /Ben’s note is hidden on this phone/);
  assert.equal(model.noteCount(state.crewDoc, FID, 'fest', null), 2);
  assert.deepEqual(model.pinnedNotes(state.crewDoc, FID, 'fest', null), []);
  assert.equal(model.findNote(state.crewDoc, FID, 'Ben.1.a'), null);
  assert.equal(JSON.stringify(state.pendingChanges), before, 'the crew doc never hears of it');
  assert.equal(model.picksFor(state.crewDoc, FID).Robyn.Ben, 3, 'picks stay: they are the plan');
  notes.closeSheet();
  setHidden('Ben', false);
  assert.equal(model.noteCount(state.crewDoc, FID, 'fest', null), 3, 'and the way back brings it all back');
});

test('hidden is one crew’s, survives a rename, is never yourself, and is remembered', () => {
  fresh();
  setHidden('Ben', true);
  state.people().Benji = { colorIndex: 1, pid: 'pid_ben_0001' };
  state.people().Ben = { ...state.people().Ben, removed: true };
  assert.equal(isHidden('Benji'), true);
  assert.deepEqual(hiddenNames(), ['Benji']);
  setHidden('Benji', false);
  assert.equal(isHidden('Ben'), false, 'one way back for both names');
  setHidden('Ana', true);
  assert.equal(isHidden('Ana'), false);
  setHidden('Cy', true);
  state.activateCrew('anothercrewtoken_01234567', { v: 4, meta: {}, spotify: {}, affinity: {}, people: { Cy: {} }, festivals: {} }, FID);
  assert.equal(isHidden('Cy'), false, 'a Cy in another crew is another Cy');
  state.activateCrew(TOKEN, null, FID);
  assert.deepEqual(hiddenNames().sort(), ['Ana', 'Cy']);
});

test('a note that fails the word check isn’t saved, the words stay in the field, and it says why', () => {
  fresh();
  const bad = 'x'.replace('x', ['k', 'y', 's'].join(''));
  notes.openFestNotes(ctx, () => {});
  const count = () => model.noteCount(state.crewDoc, FID, 'fest', null);
  const was = count();
  const box = sheet().querySelector('.composer-wrap');
  const field = box.querySelector('textarea');
  field.value = bad;
  tap(button(box, 'Save'));
  assert.equal(count(), was);
  assert.equal(field.value, bad);
  assert.equal(box.querySelector('[role="alert"]').textContent, wordProblem(bad));
  field.value = 'see you at 9';
  field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.equal(box.querySelector('[role="alert"]'), null);
  tap(button(box, 'Save'));
  assert.equal(count(), was + 1);
  notes.closeSheet();
});

// Written turned round, like the list itself (js/word-check.js).
const said = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97));
const HARM = said('xvyy lbhefrys');
const SHORT = said('xlf');

test('telling a friend not to hurt themselves getting there is saved; telling them to is not', () => {
  for (const ok of [`don't ${HARM} getting there`, `don’t ${HARM} trying to make the first set`, `dont ${HARM} lol`, `Please do not ${HARM.toUpperCase()} over it`,
    `don't go ${HARM} for barricade`, `you don't have to ${HARM} to get there by 2`, `no need to ${HARM}, doors are at 1`, `never ${HARM} for an opener`,
    `try not to ${HARM} on those stairs`, `don't ${SHORT} over parking`, `you shouldn't ${HARM} for a wristband`,
    `don't you dare ${HARM} over parking`, `you didn't have to ${HARM} for that spot`, `let's not ${HARM} over it`, `don't literally ${HARM}`,
    `if you want to make it to Sunday don't ${HARM} tonight`, `don't go out there and ${HARM}`, `don't even try to ${HARM} for a spot`,
    `there's no reason to ${HARM} over parking`, `you should never ${HARM} for an opener`]) assert.equal(wordProblem(ok), null, ok);
  for (const no of [HARM, `go ${HARM}`, `just ${HARM} already`, `why don't you ${HARM}`, `why dont you go ${HARM}`, `if you don't, ${HARM}`, `don't come. ${HARM}`,
    `you can't even ${HARM} right`, `don't ${HARM}. actually ${HARM}`, SHORT,
    `there's no reason not to ${HARM}`, `no reason to not ${HARM}`, `you have no reason to not ${HARM}`, `there's no excuse not to ${HARM}`, `why not to ${HARM}`,
    `if you don't ${HARM} I will`, `unless you don't ${HARM}`, `you never even ${HARM}`, `why do you never ${HARM}`, `how come you never ${HARM}`,
    // An insult with no comma in it.
    `don't even try just ${SHORT}`, `you dont have to try just go ${HARM}`, `don't even try ${SHORT}`, `dont go there ${SHORT}`, `why don't you just ${HARM}`]) assert.ok(wordProblem(no), no);
});

test('Kike is somebody’s name', () => {
  for (const ok of ['Kike', 'Kike is bringing the tent', 'ask kike', 'at Kike’s', "Kike's car", 'KIKE!!']) assert.equal(wordProblem(ok), null, ok);
});

test('a note that is stopped says which words stopped it', () => {
  assert.equal(wordProblem(`ok ${HARM} then`), `“${HARM}” can’t go in a note. Change it and save again.`);
  assert.match(wordProblem(`well ${SHORT}!`), new RegExp(`^“${SHORT}” can’t`));
  const spelled = [...SHORT].join('.');
  assert.match(wordProblem(spelled), new RegExp(`^“${SHORT}” can’t`), 'one spelled out is named whole');
});

test('the word check lets friends swear, and never trips on a name in the catalog', () => {
  for (const ok of ['fuck yeah, see you there', 'this is shit', 'Niger', 'a spicy marg', 'Die Antwoord at 9', 'Dyke March, noon', 'a chink in the armor', 'spic and span', '', null]) assert.equal(wordProblem(ok), null, String(ok));
  const dir = new URL('../data/festivals/', import.meta.url);
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json') && n !== 'index.json')) {
    for (const a of JSON.parse(readFileSync(new URL(f, dir), 'utf8')).artists || []) {
      for (const words of [a.name, a.venue, a.billedAs, ...(a.with || [])]) assert.equal(wordProblem(words), null, `${f}: ${words}`);
    }
  }
});
