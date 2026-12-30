// The shell under MODEL-V4 (2026-09-16): the hidden-room state and its one door,
// the day tabs the axis asks for, the day the wall opens on, and the now mark
// on a stack card. The real index.html and the real app.js, booted the way a
// phone boots them, against Portola — a festival with a grid (Saturday,
// Sunday) and two rooms of its own (Afters, Folsom), which is exactly the
// shape every rule here exists for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bootShell, settle } from './helpers/shell-rig.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TOKEN = 'shellv4testtoken_0123456789'; // a made-up crew, never a real link
const FID = 'portola-2026';
const INDEX = JSON.parse(readFileSync(join(ROOT, 'data/festivals/index.json'), 'utf8'));
const FEST = JSON.parse(readFileSync(join(ROOT, `data/festivals/${FID}.json`), 'utf8'));

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const DOC = {
  v: 4, meta: { name: 'The Crew', inviteFestId: FID }, spotify: {}, affinity: {},
  people: { Kevin: { colorIndex: 0 } },
  festivals: { [FID]: { selections: {} } },
};

async function network(url) {
  const u = String(url);
  if (u === '/data/festivals/index.json') return json(INDEX);
  if (u === `/data/festivals/${FID}.json`) return json(FEST);
  if (u.startsWith('/api/crew?')) return json(DOC);
  if (u.startsWith('/api/festival-add?')) return json({ festivals: [] });
  return json({ error: 'not in this test' }, 503);
}

const shell = await bootShell({
  url: `https://fest.kevinhg.com/#g=${TOKEN}`,
  storage: {
    fn_crews_v3: JSON.stringify([{ token: TOKEN, name: 'The Crew' }]),
    [`fn_me_v3_${TOKEN}`]: 'Kevin',
    [`fn_crew_fest_v3_${TOKEN}`]: FID,
    fn_welcome_v1: '1', // the welcome card is not what this file is about
  },
  fetch: network,
  // The week's shape, not the hour: a week before Portola, so every day is
  // on the wall whenever this runs (the now-mark tests below pin their own).
  now: '2026-09-19T19:00:00Z',
});
test.after(() => shell.close());
const { $, dom } = shell;
for (let i = 0; i < 100 && $('screen-app').style.display === 'none'; i += 1) await settle(20);

const app = await import('../js/v3/app.js'); // the SAME instance the page booted
const filters = await import('../js/v3/filters.js');
const state = await import('../js/state.js'); // the SAME instance: its pendingChanges are the page's

const click = (el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
const menu = (which) => $(`${which}-fest-wrap`).querySelector('.sort-pop');
const rows = (which) => [...menu(which).querySelectorAll('[data-room]')]
  .map((r) => [r.dataset.room, r.textContent, r.getAttribute('aria-selected')]);

test('the wall is up on Portola, with its three rooms', () => {
  assert.equal($('screen-app').style.display, '', 'the wall');
  const keys = [...new Set([...$('wall-root').querySelectorAll('.room[data-room]')].map((r) => r.dataset.room))];
  // Thursday and Friday are afters nights, so the festival's own room does not
  // appear until Saturday — which is why the show menu sorts it to the front
  // rather than taking the wall's order as read.
  assert.deepEqual(keys, ['Afters', 'Folsom', ':fest']);
});

// ---- the fold's state (MODEL-V4 §3) --------------------------------------------------

test('a fold persists per fest in localStorage, toggles cleanly, and survives a blocked store in memory', () => {
  const store = globalThis.localStorage;
  assert.deepEqual(filters.loadFolded('f1'), []);
  filters.saveFolded('f1', ['Folsom']);
  assert.equal(store.getItem('fn_fold_v1_f1'), '["Folsom"]', 'device-local, keyed per fest — never the crew doc');
  assert.deepEqual(filters.loadFolded('f1'), ['Folsom']);
  assert.deepEqual(filters.loadFolded('f2'), [], 'another fest is untouched');
  assert.deepEqual(filters.toggleFold(['Folsom'], filters.FEST_ROOM), ['Folsom', ':fest']);
  assert.deepEqual(filters.toggleFold(['Folsom', ':fest'], 'Folsom'), [':fest']);
  filters.saveFolded('f1', []);
  assert.equal(store.getItem('fn_fold_v1_f1'), null, 'nothing folded = nothing stored');
  store.setItem('fn_fold_v1_f3', '{"not":"a list"}');
  assert.deepEqual(filters.loadFolded('f3'), [], 'garbage reads as nothing folded');
  // A write that fails against a store that still READS (storage full):
  // memory wins until a write lands — the old stored value must not come
  // back on the next read (Codex, review round 2026-09-01).
  store.setItem('fn_fold_v1_f5', '["Folsom"]');
  assert.deepEqual(filters.loadFolded('f5'), ['Folsom']);
  const realSet = store.setItem;
  const quiet = console.warn;
  console.warn = () => {};
  store.setItem = () => { throw new DOMException('QuotaExceededError', 'QuotaExceededError'); };
  try {
    filters.saveFolded('f5', ['Folsom', 'Afters']);
    assert.deepEqual(filters.loadFolded('f5'), ['Folsom', 'Afters'], 'the write failed — memory is newer than storage and wins');
  } finally { store.setItem = realSet; console.warn = quiet; }
  filters.saveFolded('f5', ['Afters']);
  assert.equal(store.getItem('fn_fold_v1_f5'), '["Afters"]', 'a write that lands re-arms storage');
  store.setItem('fn_fold_v1_f5', '["Folsom"]');
  assert.deepEqual(filters.loadFolded('f5'), ['Folsom'], 'and storage is read again');
  // Two taps in a row apply at once — the second reads the first.
  const t1 = filters.applyFoldToggle('f6', filters.loadFolded('f6'), 'Folsom');
  assert.deepEqual(t1, { next: ['Folsom'], folding: true });
  const t2 = filters.applyFoldToggle('f6', filters.loadFolded('f6'), 'Afters');
  assert.deepEqual(t2, { next: ['Folsom', 'Afters'], folding: true });
  assert.equal(store.getItem('fn_fold_v1_f6'), '["Folsom","Afters"]', 'nothing was lost between the taps');
  assert.deepEqual(filters.applyFoldToggle('f6', filters.loadFolded('f6'), 'Folsom'), { next: ['Afters'], folding: false });
  // Blocked store: memory is the truth for the life of the page. (util.saveLS
  // warns on a failed write — expected here, kept out of the test output.)
  const warn = console.warn;
  const denied = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
  globalThis.localStorage = { getItem: denied, setItem: denied, removeItem: denied };
  console.warn = () => {};
  try {
    assert.doesNotThrow(() => filters.saveFolded('f4', ['Afters']));
    assert.deepEqual(filters.loadFolded('f4'), ['Afters'], 'a blocked store cannot make a tap do nothing');
  } finally { globalThis.localStorage = store; console.warn = warn; }
});

// ---- the show menu (MODEL-V4 §3.1) ---------------------------------------------------

test('the fest name opens the show menu: Show, a row per room, then Settings', () => {
  for (const which of ['dock', 'rail']) {
    const pop = menu(which);
    assert.ok(pop, `${which}: the popover is hung in the wrap`);
    assert.equal(pop.style.display, 'none', 'closed until it is asked for');
    assert.equal(pop.querySelector('.menu-label').textContent, 'Show', 'the menu\'s small label (one class, for every menu that names itself)');
    assert.deepEqual(rows(which), [
      [':fest', '✓Portola', 'true'],
      ['Afters', '✓Afters', 'true'],
      ['Folsom', '✓Folsom', 'true'],
    ], 'the festival by name, then its rooms by theirs — every one checked');
    assert.ok(pop.querySelector('.pop-div'), 'a divider');
    assert.match(pop.querySelector('.settings').textContent, /Settings/, 'and the door that tap used to be');
    assert.equal($(`${which}-fest-link`).getAttribute('aria-haspopup'), 'listbox');
  }
});

// A row that is a <div> or an <li> with a click listener is a row a keyboard
// cannot reach and a thumb under-measures: the 44px floor lives on `button`,
// and so does Enter/Space. Both come back by being the element, not by
// re-implementing either (the sort chip's roving keyboard stays its own).
test('the show menu\'s rows are real buttons, and still options in the listbox', () => {
  for (const which of ['dock', 'rail']) {
    const pop = menu(which);
    const els = [...pop.querySelectorAll('[data-room]'), pop.querySelector('.settings')];
    assert.equal(els.length, 4, 'three rooms and Settings');
    for (const el of els) {
      assert.equal(el.tagName, 'BUTTON', `${which}: a row is a button — the touch floor and the keyboard come with it`);
      assert.equal(el.type, 'button', 'never a submit');
      assert.equal(el.getAttribute('role'), 'option', 'the listbox presentation is unchanged');
    }
    assert.equal(pop.getAttribute('role'), 'listbox');
  }
  // Focusable with no tabindex of its own, which is the whole point. The menu
  // is open for it: nothing inside a closed one can take focus.
  click($('dock-fest-link'));
  const row = menu('dock').querySelector('[data-room="Folsom"]');
  row.focus();
  assert.equal(dom.window.document.activeElement, row, 'a keyboard can stand on a row');
  click($('dock-fest-link'));
  assert.equal(menu('dock').style.display, 'none', 'closed again for the next test');
});

// v93 (Kevin): the menu stays up while you choose, so it has ways out of its
// own — a tap outside, Escape, the fest name again. It is a popover, not a
// place: opening it makes no history entry, and a Back with it open does
// what Back does, with the menu gone.
const escape = () => dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
// A traversal lands when its popstate does — waited for, never guessed at: a
// fixed 40 ms held by daylight, and on a loaded runner at night (a live wall
// is more work per task) jsdom's traversal landed after it (v96, CI).
const traverse = (go) => new Promise((resolve) => {
  const timer = setTimeout(resolve, 3000);
  dom.window.addEventListener('popstate', () => { clearTimeout(timer); setTimeout(resolve, 0); }, { once: true });
  go();
});
test('a tap opens it; Escape, a tap outside and the fest name again each close it; opening it makes no history entry', async () => {
  const link = $('dock-fest-link');
  const pop = menu('dock');
  const h = dom.window.history;
  const ways = {
    Escape: () => escape(),
    'a tap outside': () => click($('wall-root')),
    'the fest name again': () => click(link),
  };
  const start = h.length;
  const found = JSON.stringify(h.state);
  for (const [way, go] of Object.entries(ways)) {
    click(link);
    assert.equal(pop.style.display, '', `${way}: open`);
    assert.equal(link.getAttribute('aria-expanded'), 'true');
    assert.equal(h.length, start, `${way}: no history entry of its own`);
    go();
    await settle(30);
    assert.equal(link.getAttribute('aria-expanded'), 'false', `${way} closes it`);
    assert.equal(pop.style.display, 'none');
    assert.equal(JSON.stringify(h.state), found, `${way}: history as it was`);
    assert.equal($('screen-app').style.display, '', 'and nothing under it moved');
  }
  assert.equal(h.length, start);
});

test('Back with the menu up does what Back does, and the menu, its busy flag and nothing else go with it', async () => {
  const h = dom.window.history;
  h.pushState(null, ''); // a step the app could go back to, the wall's own address
  const start = h.length;
  click($('dock-fest-link'));
  assert.equal($('dock-fest-link').getAttribute('aria-expanded'), 'true');
  assert.equal(dom.window.document.body.dataset.busy, 'show-menu', 'busy while it is up');
  assert.equal(h.length, start, 'opening it pushed nothing');
  await traverse(() => h.back());
  assert.equal($('dock-fest-link').getAttribute('aria-expanded'), 'false', 'the menu went with the step');
  assert.equal(menu('dock').style.display, 'none');
  assert.equal(dom.window.document.body.dataset.busy, undefined, 'and gave the reload back');
  assert.equal($('screen-app').style.display, '', 'still the wall');
});

// With the menu up, the tap that puts it away is often a tap on the wall —
// and a card under that tap must not hear it: a pick under your name on the
// way out of a menu is a write nobody meant.
test('a tap outside the open menu only closes it: the card under the tap is not picked', async () => {
  const card = $('wall-root').querySelector('.card[data-artist]');
  const pending = () => JSON.stringify(state.pendingChanges);
  const before = pending();
  let heard = 0;
  // Heard at the card and stopped there (capture, at the target): this test
  // proves the tap reaches the card once the menu is away, and must not make
  // a real pick doing it — a pick is a sync push 1.2 s later whose answer
  // repaints the wall, and on a loaded runner it landed inside the fold tests
  // below and took their arrivals with it (v96, CI).
  const hear = (e) => { heard += 1; e.stopImmediatePropagation(); };
  card.addEventListener('click', hear, true);
  try {
    click($('dock-fest-link'));
    click(card);
    await settle(30);
    assert.equal(heard, 0, 'the card never heard the tap');
    assert.equal($('dock-fest-link').getAttribute('aria-expanded'), 'false', 'the menu closed');
    click(card);
    assert.equal(heard, 1, 'and with the menu away, the next tap is the card\'s');
    assert.equal(pending(), before, 'and no write is left behind for a later test to trip over');
  } finally {
    card.removeEventListener('click', hear, true);
  }
});

// Anything else outside does what it was aimed at, on the same tap — a day
// tab here; a tap on an icon (the header's gear, its <svg>) reaches its
// button; a card grown in the zoom is a card, and only closes the menu.
test('a tap outside on a day tab or the gear closes the menu and still does its job; a grown card only closes it', async () => {
  const tab = $('dock-days').querySelector('.day-tab[data-day="Friday"]');
  let heard = 0;
  const hear = () => { heard += 1; };
  tab.addEventListener('click', hear);
  const gearPath = $('gear-btn').querySelector('path');
  let gearHeard = 0;
  const hearGear = (e) => { gearHeard += 1; e.stopImmediatePropagation(); };
  $('gear-btn').addEventListener('click', hearGear, true);
  const layer = dom.window.document.createElement('div');
  layer.id = 'zoom-layer';
  const grown = dom.window.document.createElement('div');
  layer.appendChild(grown);
  dom.window.document.body.appendChild(layer);
  let grownHeard = 0;
  grown.addEventListener('click', () => { grownHeard += 1; });
  try {
    click($('dock-fest-link'));
    click(tab);
    assert.equal($('dock-fest-link').getAttribute('aria-expanded'), 'false', 'the menu closed');
    assert.equal(heard, 1, 'and the tab heard its tap, once');
    click($('dock-fest-link'));
    gearPath.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    assert.equal($('dock-fest-link').getAttribute('aria-expanded'), 'false');
    assert.equal(gearHeard, 1, 'the gear heard the tap its icon took');
    click($('dock-fest-link'));
    click(grown);
    assert.equal($('dock-fest-link').getAttribute('aria-expanded'), 'false', 'the grown card closed the menu');
    assert.equal(grownHeard, 0, 'and never heard the tap');
  } finally {
    tab.removeEventListener('click', hear);
    $('gear-btn').removeEventListener('click', hearGear, true);
    layer.remove();
  }
});

test('the menu holds a new build\'s reload while it is up, and never takes another flow\'s flag', async () => {
  click($('dock-fest-link'));
  assert.equal(dom.window.document.body.dataset.busy, 'show-menu');
  escape();
  assert.equal(dom.window.document.body.dataset.busy, undefined);
  dom.window.document.body.dataset.busy = 'spotify-scan';
  try {
    click($('dock-fest-link'));
    escape();
    assert.equal(dom.window.document.body.dataset.busy, 'spotify-scan', 'another flow\'s busy flag is left alone');
  } finally {
    delete dom.window.document.body.dataset.busy;
  }
});

test('Settings from the menu: the menu goes, Settings takes one entry, and Back lands on the wall with no menu', async () => {
  const h = dom.window.history;
  const start = h.length;
  const found = JSON.stringify(h.state);
  click($('dock-fest-link'));
  click(menu('dock').querySelector('.settings'));
  await settle(30);
  assert.notEqual($('screen-settings').style.display, 'none', 'Settings is open');
  assert.equal(menu('dock').style.display, 'none', 'the menu is gone');
  assert.deepEqual(h.state, { layers: ['settings'] });
  assert.ok(h.length <= start + 1, 'one entry, Settings\' own — none for the menu');
  await traverse(() => h.back());
  assert.equal($('screen-app').style.display, '', 'Back: the wall');
  assert.equal(JSON.stringify(h.state), found);
  assert.equal($('dock-fest-link').getAttribute('aria-expanded'), 'false', 'and no menu comes back with it');
});

// The menu bar (Phase 1, 2026-09-26 — Kevin: "an icon to the right of fest
// name that's a 3 line hamburger menu icon and then move the dot to the
// left"): sync dot · FEST '26 · three lines, in the dock and the rail alike.
// The lines replace v93's caret; they are part of the button, shown only
// while the name opens a menu, and brand (never the accent) while it is open.
test('the fest link reads dot · name · three lines, in both doors, the lines only while it opens a menu', async () => {
  const { GLYPHS } = await import('../js/v3/tools.js');
  for (const door of ['dock', 'rail']) {
    const link = $(`${door}-fest-link`);
    const kids = [...link.children].map((k) => (k.getAttribute('class') || '').split(' ')[0]);
    assert.deepEqual(kids.slice(0, 3), ['sync-dot', 'fest-name', 'menu-glyph'], `${door}: the dot, the name, then the lines`);
    const glyph = link.querySelector('.menu-glyph');
    assert.equal(glyph.getAttribute('aria-hidden'), 'true', 'a picture, not a second name for the button');
    assert.equal(glyph.querySelector('path').getAttribute('d'), GLYPHS.menu, 'the static shell draws the family\'s own menu glyph');
    assert.equal(glyph.getAttribute('stroke'), 'currentColor', 'coloured by the stylesheet');
    assert.equal(link.getAttribute('aria-haspopup'), 'listbox', 'Portola has rooms, so the name opens a menu');
  }
  const css = readFileSync(join(ROOT, 'assets/v3.css'), 'utf8');
  assert.match(css, /\.fest-link \.menu-glyph \{[^}]*color: var\(--text-body\); opacity: \.72/, 'the body colour at .72, as drawn');
  assert.match(css, /\.fest-link\[aria-expanded="true"\] \.menu-glyph \{ color: rgb\(var\(--brand\)\)/, 'brand while the menu is open — never the accent');
  assert.match(css, /button:not\(\[aria-haspopup\]\) > \.menu-glyph \{ display: none; \}/, 'and gone where the button opens no menu');
  assert.equal(css.includes('menu-caret'), false, 'the caret it replaced is gone');
});

test('the Settings row wears the header\'s gear, left of its word, and it is only decoration', () => {
  for (const which of ['dock', 'rail']) {
    const row = menu(which).querySelector('.settings');
    const [check, word] = row.children;
    const gear = check.querySelector('svg.gear');
    assert.ok(gear, `${which}: a gear in the check column`);
    assert.equal(word.textContent, 'Settings', 'then the word');
    assert.equal(check.getAttribute('aria-hidden'), 'true', 'read as "Settings", never as a picture');
    assert.equal(gear.getAttribute('stroke'), 'currentColor', 'coloured by the stylesheet');
    const header = $('gear-btn').querySelector('path').getAttribute('d');
    assert.equal(gear.querySelector('path').getAttribute('d'), header, 'the header\'s own gear, not a lookalike');
    assert.equal(gear.getAttribute('width'), '12', 'at the size of the row\'s check');
  }
  const css = readFileSync(join(ROOT, 'assets/v3.css'), 'utf8');
  assert.match(css, /\.sort-pop \.settings \.check \{[^}]*color: var\(--text-secondary\)/, 'in the secondary text colour');
  // The menu's label (Kevin, v93): small, letter-spaced, the secondary grey —
  // a label, not a title — and one class the next menu can wear.
  assert.match(css, /\.menu-label \{[^}]*color: var\(--text-secondary\)[^}]*letter-spacing: var\(--track-label\)[^}]*text-transform: uppercase/, 'the label is the app\'s micro-label');
});

test('unchecking a room hides it on every day — the show menu is the one door', async () => {
  const stored = () => globalThis.localStorage.getItem(`fn_fold_v1_${FID}`);
  const row = (key) => [...menu('dock').querySelectorAll('[data-room]')].find((r) => r.dataset.room === key);

  const tabs = () => [...$('dock-days').querySelectorAll('.day-tab')].map((t) => t.dataset.day);
  const wall = () => [...new Set([...$('wall-root').querySelectorAll('.room')].map((r) => r.dataset.room))];

  click($('dock-fest-link'));
  click(row('Folsom'));
  assert.equal(stored(), '["Folsom"]', 'device-local, per fest — never the crew doc');
  assert.equal(menu('dock').style.display, '', 'the menu stays up for the next one (v93)');
  assert.equal($('dock-fest-link').getAttribute('aria-expanded'), 'true');
  assert.deepEqual(rows('dock').map((r) => r[2]), ['true', 'true', 'false'], 'and the menu says so');
  assert.deepEqual(rows('rail').map((r) => r[2]), ['true', 'true', 'false'], 'in both doors');
  assert.deepEqual(wall(), ['Afters', ':fest'], 'the wall repainted: Folsom renders nothing');
  assert.deepEqual(tabs(), ['Thursday', 'Friday', 'Saturday', 'Sunday'], 'the afters still play every night');

  // A second room, from the same open menu: each tap applies before the next
  // reads, so nothing is lost between two taps in a row.
  click(row('Afters'));
  assert.equal(stored(), '["Folsom","Afters"]');
  assert.deepEqual(rows('dock').map((r) => r[2]), ['true', 'false', 'false']);
  assert.deepEqual(wall(), [':fest'], 'only the festival is left on the wall');
  assert.deepEqual(tabs(), ['Saturday', 'Sunday'], 'Thursday and Friday have nothing visible, so they have no tab (Kevin: "not empty shells")');
  assert.deepEqual(rows('dock').map((r) => r[0]), [':fest', 'Afters', 'Folsom'], 'the menu still offers every room — that is where the state is visible');

  // And back — tapping a folded room's row unfolds it. Still the one menu.
  click(row('Afters'));
  click(row('Folsom'));
  assert.equal(stored(), null, 'nothing folded = nothing stored');
  assert.deepEqual(rows('dock').map((r) => r[2]), ['true', 'true', 'true']);
  assert.deepEqual(tabs(), ['Thursday', 'Friday', 'Saturday', 'Sunday'], 'and Thursday is back');
  assert.equal(menu('dock').style.display, '', 'four taps, and the menu never went away');
  escape();
  await settle(30);
  assert.equal(menu('dock').style.display, 'none');
});

test('a fold moves the days that go with it: a room and the day it emptied leave together, and come back together', async () => {
  // jsdom has no Element.animate(), which is why every other test here is the
  // instant path. A recording stub stands in and finishes on the next tick the
  // way a real animation would, so this is the path a phone takes. Portola's
  // Thursday is an afters-only night: hide Afters and Thursday goes with it —
  // it must LEAVE with the room, not vanish on the repaint (AGENTS.md: nothing
  // vanishes in place, nothing pops). A day is one block holding its rooms
  // (one-line heads, 2026-09-23), so a day the fold empties leaves as ONE
  // element, and the room inside it is not animated a second time. A weekend
  // has no room of its own and moves as its days; the same rule, exercised on
  // ACL in the browser walk.
  const Proto = dom.window.Element.prototype;
  const moved = [];
  Proto.animate = function animate(frames) {
    const a = { onfinish: null, oncancel: null };
    moved.push({ el: this, out: frames[0].opacity === 1 });
    setTimeout(() => { if (a.onfinish) a.onfinish(); }, 0);
    return a;
  };
  const row = (key) => [...menu('dock').querySelectorAll('[data-room]')].find((r) => r.dataset.room === key);
  const tabs = () => [...$('dock-days').querySelectorAll('.day-tab')].map((t) => t.dataset.day);
  const name = (m) => (m.el.classList.contains('day-block') ? `day:${m.el.dataset.day}` : m.el.classList.contains('room') ? `room:${m.el.dataset.room}` : m.el.className);
  // The wall's blocks only: the menu's own close is a motion too, and not this one.
  const take = (out) => { const got = moved.filter((m) => m.out === out && $('wall-root').contains(m.el)).map(name); moved.length = 0; return got; };
  try {
    // One open menu for all four taps (v93: it stays up while you choose).
    click($('dock-fest-link'));
    click(row('Afters'));
    assert.deepEqual(take(true), ['day:Thursday', 'room:Afters', 'room:Afters', 'room:Afters'], 'Thursday leaves whole, its only room inside it; the other nights keep their day');
    assert.deepEqual(tabs(), ['Thursday', 'Friday', 'Saturday', 'Sunday'], 'the repaint waits for the leave');
    await settle(30);
    assert.deepEqual(tabs(), ['Friday', 'Saturday', 'Sunday'], 'and then Thursday is gone');

    click(row('Folsom'));
    assert.deepEqual(take(true), ['day:Friday', 'room:Folsom', 'room:Folsom'], 'now Friday goes with Folsom, as one block');
    await settle(30);
    assert.deepEqual(tabs(), ['Saturday', 'Sunday']);

    click(row('Afters'));
    await settle(30);
    assert.deepEqual(take(false), ['day:Thursday', 'day:Friday', 'room:Afters', 'room:Afters'], 'Thursday and Friday arrive whole with Afters, in the wall\'s order');
    assert.deepEqual(tabs(), ['Thursday', 'Friday', 'Saturday', 'Sunday']);

    click(row('Folsom'));
    await settle(30);
    assert.deepEqual(take(false), ['room:Folsom', 'room:Folsom', 'room:Folsom'], 'a room whose nights were all still there arrives alone');
    assert.equal(globalThis.localStorage.getItem(`fn_fold_v1_${FID}`), null);
  } finally {
    escape();
    await settle(30);
    delete Proto.animate;
    filters.saveFolded(FID, []);
  }
});

// The last room hidden: the week leaves, and the notice that says so arrives
// with the usual beat; the first room back takes the notice away, quick and
// plain, before the days arrive (2026-09-23 — nothing pops, nothing vanishes
// in place).
test('hiding the last room: the notice arrives with the beat, and leaves when a room comes back', async () => {
  const Proto = dom.window.Element.prototype;
  const moved = [];
  Proto.animate = function animate(frames) {
    const a = { onfinish: null, oncancel: null };
    moved.push({ el: this, out: frames[0].opacity === 1 });
    setTimeout(() => { if (a.onfinish) a.onfinish(); }, 0);
    return a;
  };
  const row = (key) => [...menu('dock').querySelectorAll('[data-room]')].find((r) => r.dataset.room === key);
  const tabs = () => [...$('dock-days').querySelectorAll('.day-tab')].map((t) => t.dataset.day);
  const notice = () => $('wall-root').querySelector('.wall-empty');
  const take = (out) => { const got = moved.filter((m) => m.out === out && $('wall-root').contains(m.el)).map((m) => (m.el.classList.contains('wall-empty') ? 'notice' : m.el.classList.contains('day-block') ? `day:${m.el.dataset.day}` : `room:${m.el.dataset.room}`)); moved.length = 0; return got; };
  try {
    click($('dock-fest-link'));
    for (const key of ['Afters', 'Folsom']) {
      click(row(key));
      await settle(30);
    }
    moved.length = 0;
    assert.equal(notice(), null, 'Portola still plays Saturday and Sunday');
    click(row(':fest'));
    assert.deepEqual(take(true), ['day:Saturday', 'day:Sunday'], 'the last two days leave whole');
    await settle(30);
    assert.ok(notice(), 'and the wall says why it is blank');
    assert.deepEqual(tabs(), [], 'no day, no tab — the 09-17 rule stands');
    assert.deepEqual(take(false), ['notice'], 'the notice arrives with the beat');
    assert.ok(notice().textContent.includes('PORTOLA \'26'), 'naming the door by the words on it');
    assert.equal(menu('dock').style.display, '', 'and the menu is still up, every room unchecked, to bring one back');
    assert.deepEqual(rows('dock').map((r) => r[2]), ['false', 'false', 'false']);

    click(row('Afters'));
    assert.deepEqual(take(true), ['notice'], 'the first room back takes the notice away first');
    await settle(30);
    assert.equal(notice(), null);
    assert.deepEqual(tabs(), ['Thursday', 'Friday', 'Saturday', 'Sunday']);
    assert.deepEqual(take(false), ['day:Thursday', 'day:Friday', 'day:Saturday', 'day:Sunday'], 'and the week arrives, in its order');
    for (const key of ['Folsom', ':fest']) {
      click(row(key));
      await settle(30);
    }
    assert.equal(globalThis.localStorage.getItem(`fn_fold_v1_${FID}`), null, 'the whole week back');
  } finally {
    delete Proto.animate;
    // Whatever an early failure left hidden comes back through the menu, so
    // the tests after this one see the whole week.
    for (const key of JSON.parse(globalThis.localStorage.getItem(`fn_fold_v1_${FID}`) || '[]')) {
      click(row(key));
      await settle(30);
    }
    escape();
    await settle(30);
    filters.saveFolded(FID, []);
  }
});

test('a room with a verbose key is billed in the menu the way the wall bills it', async () => {
  // A room key is frozen pick data, so it can carry a comma and a parenthetical
  // ("Wednesday, Sept 16 (Early Arrival Pre-Party)"). Portola's keys are one
  // clean word, which is exactly why this case has to be made rather than
  // waited for: the wall runs every section label through dayLabelParts, and
  // the menu naming the same room must say the same words. The menu reads
  // the FEST (wall.js roomsOf), never the wall — a hidden room renders
  // nothing, and the menu still has to offer it.
  const state = await import('../js/state.js');
  const { FESTIVALS, FESTIVAL_INDEX } = await import('../js/festivals.js');
  const WED = 'Wednesday, Sept 16 (Early Arrival Pre-Party)';
  FESTIVAL_INDEX.push({ id: 'verbose', status: 'lineup' });
  FESTIVALS.verbose = {
    id: 'verbose', name: 'Verbose', status: 'lineup',
    artists: [{ name: 'Chassi', day: WED }, { name: 'Late Night', day: 'Afters', night: 'Wed', venue: 'The Barn', time: '11 PM' }],
  };
  state.setActiveFestivalId('verbose');
  try {
    const labels = new Map(app.roomsOnWall().map((r) => [r.key, r.label]));
    assert.equal(labels.get('Afters'), 'Afters');
    assert.equal(labels.get(':fest'), 'Verbose', 'and the festival is still its own name');
    assert.deepEqual([...labels.keys()], [':fest', 'Afters'], 'the festival leads, then the rooms in the wall\'s order');
  } finally { state.setActiveFestivalId(FID); }
});

// ---- the day axis (MODEL-V4 §2) ------------------------------------------------------

test('the day tabs are the wall\'s own axis, in both navigations', () => {
  const dock = [...$('dock-days').querySelectorAll('.day-tab')];
  const rail = [...$('rail-days').querySelectorAll('.day-tab')];
  assert.deepEqual(dock.map((t) => t.dataset.day), ['Thursday', 'Friday', 'Saturday', 'Sunday'],
    'Portola: two afters nights, then the two grid days');
  assert.deepEqual(dock.map((t) => t.dataset.day), rail.map((t) => t.dataset.day),
    'one fact, two places — the dock and the rail can never disagree');
  assert.deepEqual(dock.map((t) => t.textContent), ['THU', 'FRI', 'SAT', 'SUN']);
  assert.equal(dock.every((t) => !t.querySelector('.num')), true, 'one weekend: no tab needs a date to tell it apart');
});

test('an axis entry\'s anchor and num reach the tab (a two-weekend fest\'s six, a dated section\'s one)', () => {
  const axis = [
    { key: 'Friday', short: 'FRI', long: 'FRIDAY · OCT 2', num: '2', anchor: 'Friday@W1' },
    { key: 'Friday', short: 'FRI', long: 'FRIDAY · OCT 9', num: '9', anchor: 'Friday@W2' },
    { key: 'Late nights', short: 'LATE', long: 'LATE NIGHTS' },
  ];
  const dock = axis.map((d) => app.dayTab(d, d.short, { withNum: true }));
  assert.deepEqual(dock.map((t) => t.dataset.day), ['Friday@W1', 'Friday@W2', 'Late nights'],
    'the anchor addresses the rule, because one key cannot address two Fridays');
  assert.deepEqual(dock.map((t) => t.textContent), ['FRI2', 'FRI9', 'LATE'], 'the date tells them apart');
  assert.deepEqual(dock.map((t) => (t.querySelector('.num') || {}).textContent), ['2', '9', undefined],
    'as the dock\'s small num, not part of the word');
  const rail = axis.map((d) => app.dayTab(d, d.long));
  assert.deepEqual(rail.map((t) => t.textContent), ['FRIDAY · OCT 2', 'FRIDAY · OCT 9', 'LATE NIGHTS'],
    'the rail\'s long label carries its own date, so it never needs the num');
  assert.equal(rail.every((t) => !t.querySelector('.num')), true);
  assert.deepEqual(rail.map((t) => t.dataset.day), ['Friday@W1', 'Friday@W2', 'Late nights'],
    'and both navigations jump to the same rule');
});

// ---- the day the wall opens on (MODEL-V4 §2) -----------------------------------------

test('the wall opens on the festival\'s first GRID day, not on the first thing that plays', () => {
  // The axis says which of its days carry a grid (dayNavOf's `grid`); the
  // picker never asks the fest, because a hidden grid day is not on the axis
  // and must not be the open (2026-09-17).
  const axis = [
    { key: 'Thursday' }, { key: 'Friday' }, { key: 'Saturday', grid: true }, { key: 'Sunday', grid: true }, { key: 'Late nights' },
  ];
  assert.equal(app.defaultDayOf(axis).key, 'Saturday',
    'Portola: Thursday and Friday are other people\'s warehouses');
  assert.equal(app.defaultDayOf([{ key: 'Thursday' }, { key: 'Friday' }]).key, 'Thursday',
    'a lineup fest has no grid — it opens on the first day it has');
  assert.equal(app.defaultDayOf([]), null, 'and a wall with no days has nowhere to land');
  // A two-weekend fest: the first grid day on the axis is the first
  // weekend's, because the axis is in order.
  const acl = [
    { key: 'Friday', anchor: 'Friday@W1', grid: true }, { key: 'Saturday', anchor: 'Saturday@W1', grid: true },
    { key: 'Friday', anchor: 'Friday@W2', grid: true }, { key: 'Late nights' },
  ];
  assert.equal(app.defaultDayOf(acl).anchor, 'Friday@W1');
  // Hidden parts: the first VISIBLE grid day. Portola with its grid hidden
  // has no grid day on the axis at all, and the first visible day is the open.
  assert.equal(app.defaultDayOf([{ key: 'Thursday' }, { key: 'Friday' }]).key, 'Thursday');
});

// During the festival with today's part hidden, the open is the next visible
// day — never a day that is not on the wall, never the first thing that plays.
test('the day-of open with today hidden lands on the next visible day; before the fest there is no "next"', () => {
  const axis = [{ key: 'Saturday', iso: '2026-09-26', grid: true }, { key: 'Sunday', iso: '2026-09-27', grid: true }];
  assert.equal(app.nextVisibleDay(axis, '2026-09-25'), null, 'the night before: nothing has begun, the first grid day opens');
  assert.equal(app.nextVisibleDay([{ key: 'Thursday', iso: '2026-09-24' }, ...axis], '2026-09-25').key, 'Saturday', 'Friday hidden mid-fest: Saturday is next');
  assert.equal(app.nextVisibleDay([{ key: 'Thursday', iso: '2026-09-24' }, ...axis], '2026-09-27').key, 'Sunday');
  assert.equal(app.nextVisibleDay(axis, '2026-09-28'), null, 'after the last day: nothing is next');
  assert.equal(app.nextVisibleDay([{ key: 'Late nights', dated: true, dates: ['2026-09-29'] }, ...axis], '2026-09-26').key, 'Saturday', 'a dated section is not a day');
});

// A date is called what the wall's day rule calls it (MODEL-V4 §3a.3) — except
// where that name would answer for two dates, which is the ambiguity date-keyed
// day notes exist to end.
test('the notes axis names a date the way the wall does, and dates a name that would answer twice', () => {
  assert.deepEqual(app.nameDates([
    { iso: '2026-09-25', label: 'Friday' },
    { iso: '2026-09-26', label: 'Saturday' },
  ]).map((d) => d.label), ['Friday', 'Saturday'], 'one of each: the friendly name stands');

  assert.deepEqual(app.nameDates([
    { iso: '2026-10-02', label: 'Friday' },
    { iso: '2026-10-03', label: 'Saturday' },
    { iso: '2026-10-09', label: 'Friday' },
    { iso: '2026-10-10', label: 'Saturday' },
  ]).map((d) => d.label), ['Fri \u00b7 Oct 2', 'Sat \u00b7 Oct 3', 'Fri \u00b7 Oct 9', 'Sat \u00b7 Oct 10'],
  'two weekends: every colliding name takes the date, never half of them');

  const two = [{ iso: '2026-10-02', label: 'Friday' }, { iso: '2026-10-09', label: 'Friday' }];
  app.nameDates(two);
  assert.deepEqual(two.map((d) => d.label), ['Friday', 'Friday'], 'pure — the caller\'s entries are not rewritten under it');
});

test('ACL as shipped: the Late nights tab starts Sep 29 and the wall still opens on Oct 2', async () => {
  // The cases above hand defaultDayOf an axis by hand, so they prove the
  // PICKER and take the axis order on trust. This one reads the real file and
  // builds the real axis, because the thing that could go wrong is the order:
  // ACL's Late nights run Sep 29 – Oct 10, and the earliest of them is three
  // days before the festival's first grid day. A wall that opened on the
  // earliest thing that plays would open ACL on a Tuesday in a bar.
  const { dayNavOf } = await import('../js/v3/wall.js');
  const ACL = JSON.parse(readFileSync(join(ROOT, 'data/festivals/acl-2026.json'), 'utf8'));
  const axis = dayNavOf(ACL, { query: '', sort: 'day', weekend: 'all', filterPeople: [], folded: [] });

  const late = axis.find((d) => d.key === 'Late nights');
  assert.ok(late && late.dated, 'the dated section is a tab of its own');
  assert.equal(late.dates[0], '2026-09-29', 'and it really does start before the fest');
  assert.equal(axis.at(-1).key, 'Late nights', 'it hangs off the END of the axis, after the days (§2)');
  assert.deepEqual(axis.filter((d) => !d.dated).map((d) => d.long),
    ['FRI 2', 'SAT 3', 'SUN 4', 'FRI 9', 'SAT 10', 'SUN 11'], 'six dated tabs, both weekends');

  const open = app.defaultDayOf(axis);
  assert.equal(open.iso, '2026-10-02', 'the wall opens on the first grid day, not on Sep 29');
  assert.equal(open.key, 'Friday|W1');
});

// ---- the now mark (MODEL-V4 §1.2) ----------------------------------------------------
// ONE implementation, and it is the wall's. The wall stamps each stack card
// with the window it plays in (data-now-from / data-now-to, minutes on the
// festival-day axis) and reads the date and the timezone off the .venue-grid
// those cards sit in. The shell carried a second one that expected all four on
// every CARD; it therefore matched nothing, and ran right after every repaint
// and on every tick — so the marks the wall had just drawn were wiped before
// anyone saw them.

const RealDate = globalThis.Date;
// Saturday 2026-09-26, 11:30 PM in San Francisco (PDT is UTC-7) — the hour
// Portola's afters are the whole festival.
const SAT_LATE = RealDate.UTC(2026, 8, 27, 6, 30);
function atFestivalTime(ms, fn) {
  class Pinned extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(ms); }
    static now() { return ms; }
  }
  globalThis.Date = Pinned;
  try { return fn(); } finally { globalThis.Date = RealDate; }
}
const marked = () => [...$('wall-root').querySelectorAll('.card.now')].map((c) => c.dataset.artist).sort();
// The app's one ticker: a minute passing, or the tab coming back. jsdom never
// renders, so its document sits at 'prerender' forever and the ticker's
// visibility guard would never let one through.
Object.defineProperty(dom.window.document, 'visibilityState', { value: 'visible', configurable: true });
const tick = () => document.dispatchEvent(new dom.window.Event('visibilitychange'));

test('the now mark survives the ticker and a pick — the shell reads the wall\'s marks, never its own', async () => {
  atFestivalTime(SAT_LATE, () => {
    tick();
    const playing = marked();
    assert.ok(playing.length > 0, 'somebody is playing at 11:30 PM on the Saturday of Portola');
    for (const name of playing) {
      const card = $('wall-root').querySelector(`.card.now[data-artist="${name}"]`);
      assert.equal(card.querySelector('.now-label'), null, 'the ring is the mark — no tag in the corner');
      assert.ok(card.getAttribute('aria-label').endsWith(', playing now'), 'and its name says so');
      assert.ok(card.closest('.venue-grid[data-iso], .time-list[data-iso]'), 'a mark only ever lives on a stack card (or a by-time card, v94)');
    }

    tick();
    assert.deepEqual(marked(), playing, 'the ticker moves the mark, it does not clear it');

    // A pick replaces the card's node. The window rides the node, so a refresh
    // that dropped it would put the ring out until the next full repaint.
    const first = $('wall-root').querySelector(`.card.now[data-artist="${playing[0]}"]`);
    // A mouse's pick, press and all: a click with no press of its own is an
    // assistive activation, which opens the card instead (the tap change).
    first.dispatchEvent(new dom.window.PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }));
    first.dispatchEvent(new dom.window.PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse' }));
    first.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    assert.deepEqual(marked(), playing, 'and a pick keeps every mark, the picked card included');
    const fresh = $('wall-root').querySelector(`.card[data-artist="${playing[0]}"].now`);
    assert.ok(fresh && fresh !== first, 'it really is a new node');
    assert.ok(fresh.dataset.nowFrom && fresh.dataset.nowTo, 'carrying its window');
    assert.ok(fresh.getAttribute('aria-label').endsWith(', playing now'), 'and "playing now" in its fresh name, once');
    assert.equal(fresh.getAttribute('aria-label').split('playing now').length, 2, 'not twice');
  });
  // The pick armed a real push (1.2 s). Let it land while the shell is still
  // standing, rather than after test.after() has pulled the DOM out from under it.
  await settle(1500);
});

test('after the last set, nobody — and a wall with nothing playing costs nothing', () => {
  // 6 AM the morning after the week's LAST night (Monday). Not Sunday 6 AM
  // any more: a night's cards stay live to their own printed end past the
  // 5 AM rollover (v94 — Aftershock, Saturday's after-hours, runs to 10 AM
  // Sunday), and Sunday's last party, Real Bad 37, ends at 5 AM Monday.
  atFestivalTime(RealDate.UTC(2026, 8, 28, 13, 0), () => {
    tick();
    assert.deepEqual(marked(), []);
    assert.equal([...$('wall-root').querySelectorAll('.card')].filter((c) => (c.getAttribute('aria-label') || '').includes('playing now')).length, 0, '"playing now" goes with the ring');
  });
});

// The show menu names every room of the WEEK — roomsOnWall() reads the fest
// through the wall's own plan with nothing folded, so a hidden room (which
// renders nothing) is still offered, and a room the wall draws is a room the
// menu offers. Runs last: it stands ACL's wall up in place of Portola's, and
// puts Portola back.
test('the show menu names every room the wall shows — ACL\'s dated section included', async () => {
  const state = await import('../js/state.js');
  const { renderWall } = await import('../js/v3/wall.js');
  const { FESTIVALS, FESTIVAL_INDEX } = await import('../js/festivals.js');
  const ACL = JSON.parse(readFileSync(join(ROOT, 'data/festivals/acl-2026.json'), 'utf8'));
  const ONE_ROOM = {
    id: 'one-room', name: 'One Room', status: 'scheduled',
    dayMeta: { Friday: { wd: 'Fri', date: 'Oct 2', iso: '2026-10-02' } },
    artists: [{ name: 'Solo', day: 'Friday' }],
    days: { Friday: { stages: ['A'], artists: [{ name: 'Solo', stage: 'A', time: '8:00 PM - 9:00 PM' }] } },
  };
  FESTIVAL_INDEX.push({ id: 'acl-2026', status: 'scheduled' }, { id: 'one-room', status: 'scheduled' });
  FESTIVALS['acl-2026'] = ACL;
  FESTIVALS['one-room'] = ONE_ROOM;
  const wall = $('wall-root');
  const portolaWall = [...wall.childNodes];
  const stand = (fid) => {
    state.setActiveFestivalId(fid);
    renderWall(wall, {
      fid, meName: 'Kevin', picks: {}, affinity: null, lowPower: true,
      sort: 'day', query: '', weekend: 'all', filterPeople: [], folded: [],
      onTap: () => {}, onOpenDayNotes: () => {}, onNotesChange: null,
    });
    return app.roomsOnWall();
  };
  try {
    assert.deepEqual(stand('acl-2026').map((r) => [r.key, r.label]),
      [['weekend:W1', 'Weekend 1'], ['weekend:W2', 'Weekend 2'], ['Late nights', 'Late nights']],
      'a weekend row each in place of the festival\'s own room, then the dated section — so there IS a menu');
    assert.deepEqual(stand('one-room').map((r) => r.key), [':fest'],
      'one room: below two the shell drops the menu and the fest name goes to Settings, as it always did');
  } finally {
    state.setActiveFestivalId(FID);
    wall.replaceChildren(...portolaWall);
  }
});

// ---- How it works (MODEL-V4 §3a.4, ship round 2026-09-17) -----------------------------
// Rendered by the real Settings on the real shell, with Portola open — so the
// fixed label is proven fixed against a fest that is not ACL.
test('How it works: nine rows, the fest link says ACL \'26 whatever fest is open, wears brand not the accent, and no picture can leave its cell', () => {
  click($('gear-btn'));
  const how = [...$('screen-settings').querySelectorAll('button')].find((b) => (b.querySelector('.row-title') || {}).textContent === 'How it works');
  assert.ok(how, 'the row that opens the drill');
  click(how);
  const sub = $('settings-subview');
  const rows = [...sub.querySelectorAll('.settings-card > div')];
  assert.equal(rows.length, 9, 'nine rows — the stage row went with stage solo; the dot took one of its own (v93)');
  const link = sub.querySelector('.fest-link');
  assert.ok(link && link.tagName === 'SPAN', 'the real component, as a picture');
  assert.equal(link.querySelector('.fest-name').textContent, "ACL '26", 'the one coded-in name, with Portola open');
  assert.ok(link.querySelector('.sync-dot'), 'and the dot beside it');
  assert.ok(link.querySelector('.menu-glyph'), 'with the three lines the real one wears while it opens a menu (Phase 1)');
  assert.deepEqual([...link.children].map((k) => (k.getAttribute('class') || '').split(' ')[0]), ['sync-dot', 'fest-name', 'menu-glyph'], 'in the real one\'s order');
  // The dot's own row: the real dot in its three states (v93).
  const dotRow = rows.find((r) => /Sync, at a glance\./.test(r.textContent));
  assert.ok(dotRow, 'the dot has a row of its own');
  assert.deepEqual([...dotRow.firstElementChild.querySelectorAll('.sync-dot')].map((d) => d.className), ['sync-dot', 'sync-dot sync-offline', 'sync-dot sync-error']);
  assert.equal(link.style.getPropertyValue('--fest'), 'var(--brand)', 'the accent re-scoped to brand on the picture — the drill is not one of the accent\'s four homes');
  for (const row of rows) {
    const cell = row.firstElementChild;
    assert.equal(cell.style.minWidth, '0px', 'a picture\'s cell can shrink');
    assert.equal(cell.style.overflow, 'hidden', 'and clips what does not fit');
  }
  assert.match(sub.textContent, /red = something’s wrong\./, 'red means something is wrong, not that the reader is needed');
  // The last row's gear is the header's own SVG, never the "⚙" glyph (iOS
  // can draw it as a colour emoji — v93).
  const gear = rows.at(-1).firstElementChild.querySelector('svg.gear');
  assert.ok(gear, 'the gear is a picture of the real one');
  assert.equal(gear.querySelector('path').getAttribute('d'), $('gear-btn').querySelector('path').getAttribute('d'));
  assert.doesNotMatch(sub.textContent, /\u2699/, 'no gear glyph anywhere in the drill');
  assert.doesNotMatch(sub.textContent, /Tap a stage/, 'no stage lesson');
  // Back out, so the tests after this one find the wall.
  dom.window.history.back();
  dom.window.history.back();
});

// ---- the stylesheet answers for what this shell draws ---------------------------------
// Node sees classes toggled, never pixels: `.card.now` and the show menu's rows
// both passed every test above while having no rule in the stylesheet at all,
// and shipped invisible. The gap was found by a human reading the diff. This
// case is the teeth — a selector the shell's JS writes and the stylesheet does
// not answer for is a red build, not a review finding.
test('every class this shell writes for visual effect has a rule in v3.css', () => {
  const css = readFileSync(join(ROOT, 'assets/v3.css'), 'utf8');
  for (const sel of [
    '.menu-label {',         // the show menu's "Show" (and the menus to come)
    '.sort-pop .pop-div',    // the divider before Settings
    '.sort-pop .chev',       // the › on the Settings row
    '.card.now',             // the now mark's ring
  ]) assert.ok(css.includes(sel), `${sel} is drawn by the shell and styled by nothing`);
  assert.ok(!css.includes('.now-label.in-card'), 'the in-card NOW tag is gone (2026-09-24), and so is its rule');
  // The dock is fixed to the bottom of the phone. A popover that opens
  // downward from it opens off the screen — the show menu's own surface.
  const dockPop = /\.dock \.sort-pop\s*\{([^}]*)\}/.exec(css);
  assert.ok(dockPop, 'the dock\'s popover needs a rule of its own');
  assert.match(dockPop[1], /bottom:\s*calc\(100%/, 'it opens upward, above the dock');
  assert.match(dockPop[1], /top:\s*auto/, 'and lets go of the downward default');
});

// Two definitions of one thing is the same bug as none: v3.css described the
// now mark twice, and the later block silently won — so the ring and the glow
// on screen were not the ones the first block (and MODEL-V4 §1.2) describe,
// and editing the first one looked like it did nothing at all.
test('the now mark is defined once, and wears the now line\'s own glow', () => {
  const css = readFileSync(join(ROOT, 'assets/v3.css'), 'utf8');
  const blocks = (re) => [...css.matchAll(re)].map((m) => m[1]);
  const shadowOf = (block) => /box-shadow:\s*([^;]+);/.exec(block)[1].replace(/\s+/g, ' ').trim();

  const mark = blocks(/\.card\.now\s*\{([^}]*)\}/g);
  assert.equal(mark.length, 1, 'one .card.now block — a second one wins silently and makes the first unfixable');

  // The design: a 1.5px ring in brand — the card's own 1px border recoloured
  // plus half a pixel of spread, so no layout moves — and the now line's glow,
  // because the line and the mark are one idea in two places.
  const lineGlow = shadowOf(blocks(/\.now-line\s*\{([^}]*)\}/g)[0]);
  const markShadow = shadowOf(mark[0]);
  assert.match(mark[0], /border-color:\s*rgb\(var\(--brand\)\)/, 'the ring is the card\'s own border, recoloured');
  assert.match(markShadow, /^0 0 0 \.5px rgb\(var\(--brand\)\)/, 'plus half a pixel of spread');
  assert.ok(markShadow.endsWith(lineGlow), `the mark wears the line's glow — got "${markShadow}" against "${lineGlow}"`);
});
