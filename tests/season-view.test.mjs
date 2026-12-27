// The city season's view (2026-09-25, claude-plans/2026-09-25-season-v0/):
// a `kind: season` file renders as months of cards from today on, each month
// cut into Monday-to-Sunday weeks under one-line heads; the card says its
// date; the zoom says the rest; YOURS leads for someone who has connected
// Spotify; Austin sits after the festivals in every list. Rendered by the real
// modules in jsdom with the clock PINNED (ctx.now and the model's `today`) —
// never the real one, so the suite reads the same at 11 PM on a show night as
// it does at noon (memory: tests that pass by daylight).
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="wall-root"></div></body></html>');
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.CSS = dom.window.CSS;
globalThis.requestAnimationFrame = (fn) => fn();
globalThis.cancelAnimationFrame = () => {};
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};
globalThis.location = { origin: 'https://fest.kevinhg.com', hash: '' };
dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });

const state = await import('../js/state.js');
const model = await import('../js/v3/model.js');
const { FESTIVALS, FESTIVAL_INDEX, defaultFestivalId } = await import('../js/festivals.js');
const { renderWall, refreshCard, dayNavOf, wallPlanFor, roomsOf, seasonPlanOf } = await import('../js/v3/wall.js');
const { factsFor, sheetCard, festPlaceLine } = await import('../js/v3/card-facts.js');
const { seasonModelOf, weekHeadOf, seasonWhen, mondayOf, isSeason, seasonLocationsOf, findEventEntry, seasonLine, seasonLead, shelfSeasons, seasonIsOver, seasonNeighbours } = await import('../js/v3/events.js');
const { listHeadFor, appendPairs, festRow } = await import('../js/v3/tools.js');
const { validateFestivalDoc } = await import('../api/_lib/festival-rules.mjs');

// Friday 2026-09-25, 8 PM in Austin — a show night.
const NOW = new Date('2026-09-25T20:00:00-05:00');
const TODAY = '2026-09-25';
const show = (name, date, venue, more = {}) => ({ name, day: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(date.slice(5, 7)) - 1], date, venue, ...more });
const SEASON = {
  // A test season a little longer than a real one's three months, so one
  // fixture holds a month that is over, today and a month in the next year.
  id: 'season-test', kind: 'season', name: 'Austin Test', year: "'26", location: 'Austin, TX',
  dates: 'Aug 2026 – Jan 2027', updated: '2026-09-24', startsOn: '2026-08-01', endsOn: '2027-01-31', status: 'scheduled', timezone: 'America/Chicago', accent: '244, 114, 182', days: {},
  venues: { Mohawk: 'https://maps.google.com/?q=Mohawk' },
  artists: [
    show('Last Month', '2026-08-30', 'Parish', { time: '8 PM' }),                 // a month that is over
    show('Last Sunday', '2026-09-20', 'Parish', { time: '8 PM' }),                // this month, before today
    show('Late Tonight', TODAY, 'Mohawk', { time: '9 PM' }),
    show('Early Tonight', TODAY, 'Parish', { time: '7 PM', doors: '6 PM' }),
    show('No Clock', TODAY, 'Hotel Vegas'),
    show('Sunday Thing', '2026-09-27', 'Scoot Inn', { time: '8 PM' }),
    show('Monday Next', '2026-09-28', 'Mohawk', { time: '8 PM' }),
    show('Twice Band', '2026-10-01', 'Mohawk', { time: '8 PM' }),
    show('Called Off', '2026-10-06', 'Mohawk', { time: '8 PM', cancelled: { on: '2026-09-24', source: 'https://do512.com/x' }, page: { url: 'https://do512.com/called-off', at: 'Do512' } }),
    show('Tuesday Show', '2026-10-07', 'Parish', { time: '8 PM' }),
    show('Twice Band', '2026-10-20', 'Parish', { time: '9 PM' }),
    show('Rich Show', '2026-10-24', 'Mohawk', {
      time: '8 PM', doors: '7 PM', with: ['Opener One', 'Opener Two', 'Opener Three', 'Opener Four'],
      tickets: { url: 'https://www.ticketmaster.com/e/1', at: 'Ticketmaster' }, page: { url: 'https://do512.com/e/1', at: 'Do512' },
      onSale: '2026-10-02T10:00:00-05:00',
      presales: [{ name: 'Old', start: '2026-09-01T10:00:00-05:00' }, { name: 'Artist Presale', start: '2026-09-30T10:00:00-05:00' }],
    }),
    show('Sold Right Out', '2026-10-25', 'Parish', { time: '8 PM', soldOut: true, tickets: { url: 'https://www.axs.com/e/2', at: 'AXS' }, billedAs: 'ACL TV Taping: Sold Right Out' }),
    show('Denis O\u2019Donnell', '2026-10-27', 'Hole in the Wall', { time: '9 PM', billedAs: "Denis O'Donnell at Hole in the Wall" }),
    show('On Sale Already', '2026-10-26', 'Parish', { time: '8 PM', onSale: '2026-09-01T10:00:00-05:00' }),
    show('First Of November', '2026-11-01', 'Mohawk', { time: '8 PM' }),
    show('New Year Show', '2027-01-15', 'Parish', { time: '8 PM' }),
  ],
  dayMeta: {},
};
const FEST = {
  id: 'fest-test', name: 'Portola', status: 'scheduled', timezone: 'America/Los_Angeles',
  dayMeta: { Saturday: { wd: 'Sat', date: 'Sep 26', iso: '2026-09-26' } },
  artists: [{ name: 'Rich Show', day: 'Saturday' }, { name: 'Grid Act', day: 'Saturday' }],
  days: { Saturday: { stages: ['Main'], artists: [{ name: 'Rich Show', stage: 'Main', time: '8:00 PM - 9:00 PM' }, { name: 'Grid Act', stage: 'Main', time: '9:00 PM - 10:00 PM' }] } },
};

const TOKEN = 'seasonviewtoken_0123456789';
FESTIVAL_INDEX.push({ id: 'season-test', kind: 'season', status: 'scheduled', startsOn: '2026-09-24', name: 'Austin' }, { id: 'fest-test', status: 'scheduled', startsOn: '2026-09-26', name: 'Portola' });
FESTIVALS['season-test'] = SEASON;
FESTIVALS['fest-test'] = FEST;
const DOC = {
  v: 4, meta: {}, spotify: {},
  people: { Kevin: { colorIndex: 0 }, Nhu: { colorIndex: 1 } },
  festivals: {
    'season-test': { selections: { 'Twice Band': { Nhu: 3 } } },
    // A pick at another festival makes a season show "yours" too.
    'fest-test': { selections: { 'Sunday Thing': { Kevin: 2 }, 'Monday Next': { Nhu: 4 } } },
  },
  affinity: { Kevin: { 'Rich Show': { songs: 12, followed: true }, 'Called Off': { songs: 3 } } },
};
state.activateCrew(TOKEN, DOC, 'season-test');

const ctxFor = (fid, over = {}) => {
  const ctx = {
    fid, meName: 'Kevin', affinity: state.affinityLookup('Kevin'), lowPower: true, sort: 'billing', query: '', weekend: 'all',
    filterPeople: [], folded: [], now: NOW, taps: [], opened: [],
    picks: model.picksFor(state.crewDoc, fid),
    onOpenNotes: (a) => ctx.opened.push(a), onNotesChange: null, onOpenDayNotes: () => {},
    ...over,
  };
  ctx.onTap = over.onTap || ((artist, el) => { ctx.taps.push(artist); return refreshCard(el, artist, ctx); });
  return ctx;
};
const render = (fid, over = {}) => {
  state.setActiveFestivalId(fid);
  const root = document.getElementById('wall-root');
  const ctx = ctxFor(fid, over);
  renderWall(root, ctx);
  return { root, ctx };
};
const heads = (root, block) => [...root.querySelectorAll(`.day-block[data-day="${block}"] .room-head`)]
  .map((h) => `${h.querySelector('.name').textContent}|${h.querySelector('.sub').textContent}`);
const cardsIn = (el) => [...el.querySelectorAll('.card')].map((c) => `${c.dataset.artist}|${c.querySelector('.time')?.textContent || ''}`);

test('the season file is a valid festival document', () => {
  const { errors } = validateFestivalDoc(SEASON, { filename: 'season-test.json' });
  assert.deepEqual(errors, []);
  assert.ok(isSeason(SEASON) && !isSeason(FEST));
});

test('the model: from today on — a month that is over is gone, and so are the days before today', () => {
  const m = seasonModelOf(SEASON, { today: TODAY });
  assert.deepEqual(m.months.map((x) => x.key), ['September', 'October', 'November', 'January'], 'August is over; the months follow the calendar');
  const names = m.months.flatMap((x) => x.weeks.flatMap((w) => w.entries.map((e) => e.name)));
  assert.ok(!names.includes('Last Sunday') && !names.includes('Last Month'));
  assert.equal(m.yours, null, 'no isYours, no YOURS at all');
  // A month whose every show is before today is over even in its own month.
  const late = seasonModelOf(SEASON, { today: '2026-09-30' });
  assert.equal(late.months[0].key, 'October');
});

test('the model: a month is its shows by date, then start, then file order — a show with no time last on its date', () => {
  const sep = seasonModelOf(SEASON, { today: TODAY }).months[0];
  assert.deepEqual(sep.weeks.map((w) => w.entries.map((e) => e.name)), [
    ['Early Tonight', 'Late Tonight', 'No Clock', 'Sunday Thing'],
    ['Monday Next'],
  ]);
});

test('the model: weeks run Monday to Sunday, clamped to the month and to today; this week and next say so', () => {
  const m = seasonModelOf(SEASON, { today: TODAY });
  const w = (k) => m.months.find((x) => x.key === k).weeks.map((x) => `${x.from}..${x.to}:${x.when || ''}`);
  assert.deepEqual(w('September'), ['2026-09-25..2026-09-27:this', '2026-09-28..2026-09-30:next'], 'this week starts today; next week stops at the month');
  assert.deepEqual(w('October').slice(0, 2), ['2026-10-01..2026-10-04:next', '2026-10-05..2026-10-11:'], 'the other half of next week, in its own month');
  assert.deepEqual(w('November'), ['2026-11-01..2026-11-01:'], 'a Sunday the month cuts to one day');
  assert.equal(mondayOf('2026-09-25'), '2026-09-21');
  assert.equal(mondayOf('2026-09-21'), '2026-09-21');
  assert.equal(mondayOf('2026-09-27'), '2026-09-21');
  assert.deepEqual(weekHeadOf({ from: '2026-10-05', to: '2026-10-11' }), { wd: 'OCT', label: '5 – 11' });
  assert.deepEqual(weekHeadOf({ from: '2026-11-01', to: '2026-11-01' }), { wd: 'NOV', label: '1' });
});

test('the model: a cancelled show stays on the wall, last in its week, and never counts as on', () => {
  const oct = seasonModelOf(SEASON, { today: TODAY }).months.find((x) => x.key === 'October');
  const week = oct.weeks.find((w) => w.monday === '2026-10-05');
  assert.deepEqual(week.entries.map((e) => e.name), ['Tuesday Show', 'Called Off'], 'the cancelled Oct 6 show sorts after Oct 7');
  assert.equal(oct.count, oct.weeks.reduce((s, x) => s + x.entries.length, 0) - 1);
});

test('the model: YOURS is Spotify and picks elsewhere, soonest first, never a cancelled show', () => {
  const picked = model.pickedElsewhere(state.crewDoc, 'Kevin', 'season-test');
  assert.deepEqual([...picked], ['sunday thing'], 'your own picks at other fests — never a crew-mate’s');
  const isYours = (n) => n === 'Rich Show' || n === 'Called Off' || picked.has(n.toLowerCase());
  const m = seasonModelOf(SEASON, { today: TODAY, isYours });
  assert.deepEqual(m.yours.map((e) => e.name), ['Sunday Thing', 'Rich Show']);
});

test('the card says its date, and its start when it has one; a cancelled show says so first', () => {
  const s = (name) => seasonWhen(SEASON.artists.find((a) => a.name === name));
  assert.equal(s('Early Tonight'), 'Fri · Sep 25 · 7 PM');
  assert.equal(s('No Clock'), 'Fri · Sep 25');
  assert.equal(s('Called Off'), 'Cancelled · Tue · Oct 6');
});

test('the wall: YOURS, then the months — each a block the tabs land on, each week under one head', () => {
  const { root } = render('season-test');
  const blocks = [...root.querySelectorAll(':scope > .day-block')].map((b) => `${b.dataset.day}:${b.dataset.kind}`);
  assert.deepEqual(blocks, ['yours:yours', 'September:month', 'October:month', 'November:month', 'January:month']);
  assert.deepEqual(heads(root, 'yours'), ['YOURS|From your Spotify and picks']);
  assert.deepEqual(heads(root, 'September'), ['SEP 25 – 27|This week', 'SEP 28 – 30|Next week']);
  assert.deepEqual(heads(root, 'October').slice(0, 2), ['OCT 1 – 4|Next week', 'OCT 5 – 11|']);
  const sep = root.querySelector('.day-block[data-day="September"]');
  assert.deepEqual(cardsIn(sep).slice(0, 3), ['Early Tonight|Fri · Sep 25 · 7 PM', 'Late Tonight|Fri · Sep 25 · 9 PM', 'No Clock|Fri · Sep 25']);
  // The same card a lineup draws, in the same grid; its occurrence is its show.
  const card = sep.querySelector('.card[data-artist="Early Tonight"]');
  assert.ok(card.closest('.wall-grid'));
  assert.equal(JSON.parse(card.dataset.occ).date, TODAY);
  // Nothing is split by location on the wall: no venue stacks, no venue heads.
  assert.equal(root.querySelectorAll('.venue-grid, .venue-group, .stage-head').length, 0);
  // An artist's two nights are two cards sharing one pick.
  assert.equal(root.querySelectorAll('.day-block[data-kind="month"] .card[data-artist="Twice Band"]').length, 2);
});

test('the tabs: YOURS, then a tab per month; none carries a date (no date notes in a season)', () => {
  state.setActiveFestivalId('season-test');
  const tabs = dayNavOf(SEASON, ctxFor('season-test'));
  assert.deepEqual(tabs.map((t) => `${t.key}:${t.short}:${t.long}`), [
    'yours:YOURS:YOURS', 'September:SEP:SEPTEMBER', 'October:OCT:OCTOBER', 'November:NOV:NOVEMBER', 'January:JAN:JANUARY ’27',
  ]);
  assert.ok(tabs.every((t) => t.dates.length === 0));
  assert.equal(wallPlanFor(SEASON, ctxFor('season-test')), null, 'a season is not a week of days');
  // The show menu's parts are the season's locations, busiest first.
  const rooms = roomsOf(SEASON, ctxFor('season-test'));
  assert.deepEqual(rooms.slice(0, 2).map((r) => `${r.key}:${r.count}`), ['location:Parish:6', 'location:Mohawk:5'], 'busiest first; a called-off show counts nothing');
  assert.ok(rooms.every((r) => r.key === `location:${r.label}`));
});

test('no Spotify, no YOURS — not even with picks at other festivals', () => {
  const { root } = render('season-test', { affinity: null });
  assert.equal(root.querySelector('.day-block[data-day="yours"]'), null);
  assert.equal(dayNavOf(SEASON, ctxFor('season-test', { affinity: null }))[0].key, 'September');
});

test('a search answers by name or by location, in date order, and the answer says where', () => {
  const { root } = render('season-test', { query: 'mohawk' });
  assert.equal(root.querySelector('.day-block[data-day="yours"]'), null, 'a search is a list of answers, not YOURS');
  assert.equal(root.querySelectorAll('.room-head').length, 0, 'no week heads in a search');
  const all = cardsIn(root);
  assert.deepEqual(all.map((c) => c.split('|')[0]), ['Late Tonight', 'Monday Next', 'Twice Band', 'Called Off', 'Rich Show', 'First Of November']);
  assert.equal(all[0].split('|')[1], 'Fri · Sep 25 · 9 PM\nMohawk');
  const tabs = dayNavOf(SEASON, ctxFor('season-test', { query: 'mohawk' }), root);
  assert.deepEqual(tabs.map((t) => t.key), ['September', 'October', 'November']);
  const none = render('season-test', { query: 'zzzz' }).root;
  assert.match(none.textContent, /No shows match/);
});

test('JamBase\u2019s credit: the last line of a season with a show of theirs on it, a search included, and on no other', () => {
  const credit = (root) => root.querySelectorAll('.source-credit');
  assert.equal(credit(render('season-test').root).length, 0, 'none of theirs, no line');
  const theirs = SEASON.artists.find((a) => a.name === 'Tuesday Show');
  const last = SEASON.artists.find((a) => a.name === 'Last Sunday');
  try {
    last.sources = { jambase: 'jambase:0' };
    assert.equal(credit(render('season-test').root).length, 0, 'a show of theirs that is over is not on the wall');
    theirs.sources = { ticketmaster: 'G1', jambase: 'jambase:1' };
    for (const query of ['', 'tuesday']) {
      const { root } = render('season-test', { query });
      const [line, ...more] = credit(root);
      assert.equal(more.length, 0, 'one a screen');
      assert.equal(line, root.lastElementChild);
      assert.equal(line.textContent, 'Concert data by JamBase');
      const a = line.querySelector('a');
      assert.deepEqual([a.getAttribute('href'), a.rel, a.target], ['https://www.jambase.com', 'noopener nofollow', '_blank']);
    }
    assert.equal(credit(render('season-test', { query: 'early' }).root).length, 0, 'a search that answers with none of theirs');
  } finally { delete theirs.sources; delete last.sources; }
});

test('the zoom: date, start and doors; the bill; the presale still ahead then the on-sale; the other nights', () => {
  state.setActiveFestivalId('season-test');
  const ctx = ctxFor('season-test');
  const occ = (name, date) => {
    const e = SEASON.artists.find((a) => a.name === name && (!date || a.date === date));
    return { day: e.day, stage: null, time: e.time || null, weekend: null, date: e.date, venue: e.venue };
  };
  const rich = factsFor('Rich Show', ctx, occ('Rich Show'));
  assert.equal(rich.when, 'Sat · Oct 24 · 8 PM · Doors 7 PM');
  assert.equal(rich.where, 'Mohawk');
  assert.equal(rich.mapUrl, 'https://maps.google.com/?q=Mohawk');
  assert.deepEqual(rich.bill, ['with Opener One, Opener Two, Opener Three +1']);
  assert.deepEqual(rich.sale, ['Presale Wed · Sep 30 · 10 AM CT', 'On sale Fri · Oct 2 · 10 AM CT'], 'a past presale says nothing; Austin\u2019s clock says its zone');
  // The doors say Tix and Info, never the seller (Kevin, 2026-09-26, v104).
  assert.deepEqual(rich.links.map((l) => l.text), ['Tix', 'Info']);
  assert.equal(rich.also, null);
  const sold = factsFor('Sold Right Out', ctx, occ('Sold Right Out'));
  assert.deepEqual(sold.sale, ['Sold out']);
  assert.deepEqual(sold.bill, ['ACL TV Taping: Sold Right Out'], 'a billing that changes what the show is');
  assert.equal(factsFor('Denis O\u2019Donnell', ctx, occ('Denis O\u2019Donnell')).bill, null, 'a billing that only leads with the name stays quiet');
  assert.equal(factsFor('On Sale Already', ctx, occ('On Sale Already')).sale, null, 'an on-sale in the past is not news');
  assert.equal(factsFor('Twice Band', ctx, occ('Twice Band', '2026-10-01')).also, 'Also Tue Oct 20 at Parish');
  assert.equal(factsFor('Twice Band', ctx, occ('Twice Band', '2026-10-20')).also, 'Also Thu Oct 1 at Mohawk');
  const off = factsFor('Called Off', ctx, occ('Called Off'));
  assert.equal(off.when, 'Cancelled · Tue · Oct 6');
  assert.equal(off.sale, null);
  assert.deepEqual(off.links.map((l) => l.text), ['Info'], 'a cancelled show keeps its page, loses its tickets');
});

test('the grown card draws the season lines in order, and a festival zoom draws none of them', () => {
  state.setActiveFestivalId('season-test');
  const { root } = render('season-test');
  const card = root.querySelector('.day-block[data-kind="month"] .card[data-artist="Rich Show"]');
  const f = factsFor('Rich Show', ctxFor('season-test'), JSON.parse(card.dataset.occ));
  const grown = sheetCard(f, { onClose: () => {} }).querySelector('.f-grown');
  assert.deepEqual([...grown.children].map((n) => n.classList[0] === 'f-quiet' ? n.classList[1] : n.classList[0]),
    ['f-bill', 'f-sub', 'f-pair', 'f-sale', 'f-chips'], 'the bill under the name, the place and its doors as one pair, the sale under them');
  assert.deepEqual([...grown.querySelectorAll('.f-sale > span')].map((n) => n.textContent), f.sale, 'one line each');
  // The festival: the same name, a grid set — no season keys at all.
  state.setActiveFestivalId('fest-test');
  const fest = factsFor('Rich Show', ctxFor('fest-test'), { day: 'Saturday', stage: 'Main', time: '8:00 PM - 9:00 PM', weekend: null });
  assert.equal(fest.bill, undefined);
  assert.equal(fest.sale, undefined);
  assert.equal(fest.also, undefined);
});

test('the plan reads the season’s own clock: at 1 AM Saturday it is still Friday night in Austin', () => {
  state.setActiveFestivalId('season-test');
  const plan = seasonPlanOf(SEASON, ctxFor('season-test', { now: new Date('2026-09-26T01:00:00-05:00') }));
  assert.equal(plan.today, TODAY);
  assert.equal(plan.months[0].weeks[0].entries[0].name, 'Early Tonight');
});

test('a location the show menu unticks leaves the months, YOURS and a search; every location unticked says so', () => {
  const folded = ['location:Mohawk'];
  const { root } = render('season-test', { folded });
  const venues = [...root.querySelectorAll('.card')].map((c) => JSON.parse(c.dataset.occ).venue);
  assert.ok(venues.length && !venues.includes('Mohawk'), 'no Mohawk card anywhere');
  assert.equal(root.querySelector('.card[data-artist="Rich Show"]'), null, 'a Mohawk show is gone from YOURS too');
  assert.equal(render('season-test', { folded, query: 'mohawk' }).root.querySelectorAll('.card').length, 0, 'a hidden location never answers a search');
  const all = roomsOf(SEASON, ctxFor('season-test')).map((r) => r.key);
  const empty = render('season-test', { folded: all }).root;
  assert.equal(empty.querySelectorAll('.card').length, 0);
  assert.match(empty.querySelector('.wall-empty').textContent, /Everything\u2019s hidden\..*bring locations back/);
  assert.deepEqual(dayNavOf(SEASON, ctxFor('season-test', { folded: all })), [], 'no tabs over an empty wall');
});

test('lists: the season follows the upcoming festivals and precedes the past ones; it is never the default', () => {
  const index = [
    { id: 'austin-fall-2026', kind: 'season', status: 'scheduled', startsOn: '2026-09-01', endsOn: '2026-11-30' },
    { id: 'portola', status: 'scheduled', startsOn: '2026-09-26' },
    { id: 'acl', status: 'scheduled', startsOn: '2026-10-02' },
    { id: 'ef', status: 'archived', startsOn: '2026-06-25' },
  ];
  const doc = { festivals: { 'austin-fall-2026': {}, portola: {}, acl: {}, ef: {} }, people: {} };
  const pairs = model.landingPairs([{ token: 't', name: 'c' }], () => doc, index, { now: NOW });
  assert.deepEqual(pairs.map((p) => `${p.fid}:${p.season ? 'season' : p.past ? 'past' : 'fest'}`), ['portola:fest', 'acl:fest', 'austin-fall-2026:season', 'ef:past']);
  // Once its window is over it is past, like the festival it sits beside —
  // before the feed has marked it archived.
  const dec = model.landingPairs([{ token: 't', name: 'c' }], () => doc, index, { now: new Date('2026-12-01T12:00:00-06:00') });
  assert.deepEqual(dec.map((p) => `${p.fid}:${p.season ? 'season' : p.past ? 'past' : 'fest'}`).slice(2), ['austin-fall-2026:past', 'ef:past']);
  const saved = FESTIVAL_INDEX.splice(0);
  try {
    FESTIVAL_INDEX.push(...index);
    assert.equal(defaultFestivalId(), 'portola', 'a season leading the index is still not the default');
  } finally {
    FESTIVAL_INDEX.splice(0, FESTIVAL_INDEX.length, ...saved);
  }
});

// ---- round 2 (the review, 2026-09-25) ------------------------------------------------
// A second season: a show no source lists any more, and a September a year on
// under a label that is not a bare month name ("September 2027") — the model
// keys by the label and reads what a tab says off the dates.
const FAR = {
  ...SEASON, id: 'season-far',
  artists: [
    show('Moved Band', '2026-10-02', 'Mohawk', { time: '8 PM', unlisted: '2026-09-25' }), // its old date
    show('Moved Band', '2026-10-09', 'Parish', { time: '8 PM' }),                         // its new one
    show('Gone Quiet', '2026-10-03', 'Hole in the Wall', { time: '9 PM', unlisted: '2026-09-25' }),
    show('This September', '2026-09-28', 'Parish', { time: '8 PM' }),
    { ...show('Next September', '2027-09-10', 'Mohawk', { time: '8 PM' }), day: 'September 2027' },
  ],
};
FESTIVAL_INDEX.push({ id: 'season-far', kind: 'season', status: 'scheduled', startsOn: '2026-09-24', name: 'Austin' });
FESTIVALS['season-far'] = FAR;

test('an unlisted show is on no wall, in no YOURS, no count, no location list and no "also"', () => {
  const m = seasonModelOf(FAR, { today: TODAY, isYours: () => true });
  const names = m.months.flatMap((x) => x.weeks.flatMap((w) => w.entries.map((e) => `${e.name}@${e.date}`)));
  assert.ok(!names.includes('Moved Band@2026-10-02') && names.includes('Moved Band@2026-10-09'), 'the moved show stands once, at its new date');
  assert.ok(!names.some((n) => n.startsWith('Gone Quiet')));
  assert.ok(!m.yours.some((e) => e.unlisted), 'not in YOURS');
  assert.equal(m.months.find((x) => x.key === 'October').count, 1);
  assert.ok(!seasonLocationsOf(FAR, { today: TODAY }).some((l) => l.venue === 'Hole in the Wall'), 'a location with only unlisted shows is not a row');
  state.setActiveFestivalId('season-far');
  const e = FAR.artists[1];
  const f = factsFor('Moved Band', ctxFor('season-far'), { day: e.day, stage: null, time: e.time, weekend: null, date: e.date, venue: e.venue });
  assert.equal(f.also, null, 'the old, unlisted date is not "also"');
});

test('a month a year on carries its year in its label: its own tab, told apart from this one, never parsed as a bare month', () => {
  const m = seasonModelOf(FAR, { today: TODAY });
  const sep = m.months.filter((x) => x.short === 'SEP');
  assert.deepEqual(sep.map((x) => `${x.key}|${x.long}|${x.num || ''}`), ['September|SEPTEMBER|', 'September 2027|SEPTEMBER ’27|’27']);
  const last = m.months[m.months.length - 1];
  assert.deepEqual(last.weeks.map((w) => weekHeadOf(w)), [{ wd: 'SEP', label: '6 – 12' }], 'its week head reads off its dates');
  const { root } = render('season-far');
  assert.ok(root.querySelector('.day-block[data-day="September 2027"] .card[data-artist="Next September"]'));
  const tabs = dayNavOf(FAR, ctxFor('season-far'));
  assert.deepEqual(tabs.filter((t) => t.short === 'SEP').map((t) => `${t.key}:${t.num || ''}`), ['September:', 'September 2027:’27'], 'the dock tells two SEPs apart');
  // A file whose month label is missing still gets a dated key, never a bare
  // month that a later year could collide with.
  const bare = seasonModelOf({ ...FAR, artists: [{ ...FAR.artists[4], day: undefined }] }, { today: TODAY });
  assert.equal(bare.months[0].key, 'September 2027');
});

test('the season plan is built once per repaint and anew the next', () => {
  state.setActiveFestivalId('season-test');
  const ctx = ctxFor('season-test');
  assert.equal(seasonPlanOf(SEASON, ctx), seasonPlanOf(SEASON, ctx), 'the wall, the tabs and the menu share one build');
  const next = { ...ctx, picks: model.picksFor(state.crewDoc, 'season-test') }; // what the next repaint's refreshCtx makes
  assert.notEqual(seasonPlanOf(SEASON, next), seasonPlanOf(SEASON, ctx));
  assert.notEqual(seasonPlanOf(SEASON, { ...ctx, query: 'mohawk' }).months.length, 0);
});

test('findEventEntry answers from the name index exactly as the scan did', () => {
  const e = SEASON.artists.find((a) => a.name === 'Twice Band' && a.date === '2026-10-20');
  const occ = { day: e.day, stage: null, time: e.time, weekend: null, date: e.date, venue: e.venue };
  assert.equal(findEventEntry(SEASON, 'Twice Band', occ), e);
  assert.equal(findEventEntry(SEASON, 'Nobody', occ), null);
});

test('list heads after the seasons: City seasons, then Past festivals, then More — and none on a list without a season', () => {
  const heads = (pairs) => {
    let group = 'fest';
    const out = [];
    for (const p of pairs) { const t = listHeadFor(group, p); if (t.head) out.push(t.head); group = t.group; }
    return out;
  };
  const fest = { season: false, past: false };
  const season = { season: true, past: false };
  const past = { season: false, past: true };
  assert.deepEqual(heads([fest, fest, past, fest]), [], 'a festival list keeps no heads');
  assert.deepEqual(heads([fest, season, past, fest]), ['City seasons', 'Past festivals', 'More']);
  assert.deepEqual(heads([fest, season, fest]), ['City seasons', 'More'], 'a crew’s own festival after the seasons is not a season');
});

// ---- round 3: a city is a run of seasons (Kevin, 2026-09-25) ---------------------------
// A fixed snapshot of the city's index rows as of 2026-09-25 (the review,
// round 2: the live index.json changes under the feed — the first run on or
// after Dec 1 archives Fall — so a test that read it would go red by itself).
const REAL_INDEX = [
  { id: 'portola-2026', name: 'Portola', year: "'26", startsOn: '2026-09-26', status: 'scheduled', dates: 'September 26–27, 2026', location: 'San Francisco, CA', accent: '56, 189, 248' },
  { id: 'austin-fall-2026', kind: 'season', name: 'Austin Fall', year: "'26", startsOn: '2026-09-01', endsOn: '2026-11-30', status: 'scheduled', dates: 'Sep – Nov 2026', updated: '2026-09-25', location: 'Austin, TX', timezone: 'America/Chicago', accent: '240, 146, 76' },
  { id: 'austin-winter-2027', kind: 'season', name: 'Austin Winter', year: "'27", startsOn: '2026-12-01', endsOn: '2027-02-28', status: 'scheduled', dates: 'Dec 2026 – Feb 2027', updated: '2026-09-25', location: 'Austin, TX', timezone: 'America/Chicago', accent: '125, 196, 255' },
  { id: 'austin-spring-2027', kind: 'season', name: 'Austin Spring', year: "'27", startsOn: '2027-03-01', endsOn: '2027-05-31', status: 'scheduled', dates: 'Mar – May 2027', updated: '2026-09-25', location: 'Austin, TX', timezone: 'America/Chicago', accent: '244, 114, 182' },
  { id: 'austin-summer-2027', kind: 'season', name: 'Austin Summer', year: "'27", startsOn: '2027-06-01', endsOn: '2027-08-31', status: 'scheduled', dates: 'Jun – Aug 2027', updated: '2026-09-25', location: 'Austin, TX', timezone: 'America/Chicago', accent: '250, 204, 90' },
  { id: 'electric-forest-2026', name: 'Electric Forest', year: "'26", startsOn: '2026-06-25', status: 'archived', dates: 'Jun 25–28', location: 'Rothbury, MI', accent: '16, 185, 129' },
];
const CT = (iso, hm = '12:00') => new Date(`${iso}T${hm}:00-05:00`);

test('the description line: its window, then when the feed last read it — today, yesterday, or the date', () => {
  const winter = REAL_INDEX.find((f) => f.id === 'austin-winter-2027');
  const m = { ...winter, updated: '2026-09-25', timezone: 'America/Chicago' };
  assert.equal(seasonLine(m, CT('2026-09-25', '20:00')), 'Dec 2026 – Feb 2027 · updated today');
  assert.equal(seasonLine(m, CT('2026-09-26', '09:00')), 'Dec 2026 – Feb 2027 · updated yesterday');
  assert.equal(seasonLine(m, CT('2026-10-01')), 'Dec 2026 – Feb 2027 · updated Sep 25');
  assert.equal(seasonLine(m, CT('2027-01-03')), 'Dec 2026 – Feb 2027 · updated Sep 25, 2026');
  assert.equal(seasonLine({ ...m, status: 'archived' }, CT('2027-03-03')), 'Dec 2026 – Feb 2027', 'a season that is over is not read any more');
  assert.equal(seasonLine(m, CT('2027-03-03')), 'Dec 2026 – Feb 2027', '— over by its window, before the feed has marked it archived');
  // Every place it shows says the same words, at the same moment: the header /
  // Settings card line, and the Settings / add-a-fest rows. The moment is
  // passed, never read off the clock (review of #108: past Feb 28, 2027 the
  // real clock drops "updated" and the test would go red on a date).
  const at = CT('2026-09-25', '20:00');
  const host = document.createElement('div');
  host.appendChild(festPlaceLine(m, 'fest-place', at));
  assert.equal(host.textContent, seasonLine(m, at));
  assert.equal(festRow(m, { onPick: () => {}, now: at }).querySelector('.fest-dates').textContent, seasonLine(m, at));
  const over = CT('2027-03-03');
  const after = document.createElement('div');
  after.appendChild(festPlaceLine(m, 'fest-place', over));
  assert.equal(after.textContent, 'Dec 2026 – Feb 2027', 'and the same words once it is over');
  assert.equal(festRow(m, { onPick: () => {}, now: over }).querySelector('.fest-dates').textContent, 'Dec 2026 – Feb 2027');
  // A season's label is its name and year: no month from startsOn ("Dec '27").
  assert.deepEqual(model.festLabelFor('austin-winter-2027', REAL_INDEX), { name: 'Austin Winter', year: "'27", accent: winter.accent });
});

test('the shelf: the season in progress and the one after it; later seasons tucked; a crew’s own season always shows', () => {
  const lead = (iso) => [...seasonLead(REAL_INDEX, CT(iso)).lead].sort();
  assert.deepEqual(lead('2026-09-25'), ['austin-fall-2026', 'austin-winter-2027'], 'Sep 25: Fall and Winter');
  assert.deepEqual(lead('2026-12-01'), ['austin-spring-2027', 'austin-winter-2027'], 'Dec 1: Winter and Spring (Fall is over)');
  assert.ok(seasonIsOver(REAL_INDEX.find((f) => f.id === 'austin-fall-2026'), '2026-12-01'));
  // The landing's list for a crew that has all four, one of them with picks.
  const doc = {
    people: { Kevin: { colorIndex: 0 } },
    festivals: {
      'austin-fall-2026': { selections: {} }, 'austin-winter-2027': { selections: {} },
      'austin-spring-2027': { selections: { Spoon: { Kevin: 2 } } }, 'austin-summer-2027': { selections: {} },
    },
  };
  const pairs = model.landingPairs([{ token: 't', name: 'c' }], () => doc, REAL_INDEX, { now: CT('2026-09-25') });
  const host = document.createElement('div');
  const has = (p) => Object.keys(model.picksFor(doc, p.fid)).length > 0;
  appendPairs(host, pairs, REAL_INDEX, { row: (p) => { const r = document.createElement('div'); r.className = 'row'; r.textContent = p.fid; return r; }, kept: has, now: CT('2026-09-25') });
  const flat = [...host.children].map((n) => (n.classList.contains('row') ? n.textContent : n.className === 'micro-label' ? `[${n.textContent}]` : `<${n.querySelector('button span').textContent}>`));
  assert.deepEqual(flat, ['[City seasons]', 'austin-fall-2026', 'austin-winter-2027', 'austin-spring-2027', '<Later seasons · 1>'], 'Spring has picks, so it shows; Summer waits');
  // Without the picks, Spring waits too.
  const bare = shelfSeasons(pairs, { lead: seasonLead(REAL_INDEX, CT('2026-09-25')).lead, idOf: (p) => p.fid, isSeasonItem: (p) => !!p.season });
  assert.deepEqual(bare.later.map((p) => p.fid), ['austin-spring-2027', 'austin-summer-2027']);
  // The tucked row opens in place and draws the rows it held.
  const fold = host.lastElementChild;
  fold.querySelector('button').click();
  assert.deepEqual([...fold.querySelectorAll('.row')].map((r) => r.textContent), ['austin-summer-2027']);
});

test('a season whose window is over shows all of its shows, with no THIS WEEK; a future one is all of itself', () => {
  state.setActiveFestivalId('season-test');
  const after = seasonPlanOf(SEASON, ctxFor('season-test', { now: new Date('2027-03-05T12:00:00-06:00') }));
  assert.ok(after.over);
  assert.equal(after.months[0].key, 'August', 'from its first month');
  assert.ok(after.months.every((m) => m.weeks.every((w) => !w.when)));
  const before = seasonPlanOf(SEASON, ctxFor('season-test', { now: new Date('2026-07-01T12:00:00-05:00') }));
  assert.equal(before.over, false);
  assert.equal(before.months[0].key, 'August', 'a season still ahead opens on its first month, nothing hidden');
  assert.equal(before.months.reduce((n, m) => n + m.weeks.reduce((k, w) => k + w.entries.length, 0), 0), SEASON.artists.length);
});

test('an over season marks a month with its year only when that year is not the reader\'s (#108 review r4.3)', () => {
  state.setActiveFestivalId('season-test');
  // Feb 2027: the season (Aug 2026 – Jan 2027) is over and reads from its
  // first week, but the reader is still in 2027 — January is this year's.
  const after = seasonPlanOf(SEASON, ctxFor('season-test', { now: new Date('2027-02-10T12:00:00-06:00') }));
  assert.ok(after.over);
  const long = Object.fromEntries(after.months.map((m) => [m.key, m.long]));
  assert.equal(long.January, 'JANUARY', 'this year\'s month carries no year mark');
  assert.equal(long.August, 'AUGUST ’26', 'last year\'s does');
});

test('a season never keeps a festival\'s List marker: its cards are not squeezed into the reading column (#108 review r4.1)', () => {
  const root = document.getElementById('wall-root');
  root.dataset.view = 'list'; // what a festival's List left on the root
  render('season-test');
  assert.equal(root.dataset.view, undefined);
});

// ---- round 4: previous / next season (Kevin, 2026-09-25) ---------------------------------
test('a season’s neighbours: the city’s seasons in date order, every one; a gap is skipped, the ends have none, a festival has none', () => {
  const rows = [
    ...REAL_INDEX,
    { id: 'austin-fall-2025', kind: 'season', name: 'Austin Fall', year: "'25", startsOn: '2025-09-01', endsOn: '2025-11-30', status: 'archived', location: 'Austin, TX' },
    // Another city's season never joins Austin's run.
    { id: 'sf-fall-2026', kind: 'season', name: 'SF Fall', year: "'26", startsOn: '2026-09-01', endsOn: '2026-11-30', status: 'scheduled', location: 'San Francisco, CA' },
  ];
  const n = (id, list = rows) => { const x = seasonNeighbours(list, id); return [x.prev && x.prev.id, x.next && x.next.id]; };
  assert.deepEqual(n('austin-fall-2025'), [null, 'austin-fall-2026'], 'the first: nothing before; an archived season is still on the road');
  assert.deepEqual(n('austin-fall-2026'), ['austin-fall-2025', 'austin-winter-2027']);
  assert.deepEqual(n('austin-spring-2027'), ['austin-winter-2027', 'austin-summer-2027'], 'tucked seasons are travelled through');
  assert.deepEqual(n('austin-summer-2027'), ['austin-spring-2027', null], 'the last: nothing after');
  // A gap (no Winter file this year): Fall's next is Spring.
  assert.deepEqual(n('austin-fall-2026', rows.filter((r) => r.id !== 'austin-winter-2027')), ['austin-fall-2025', 'austin-spring-2027']);
  assert.deepEqual(n('sf-fall-2026'), [null, null], 'a city of one season');
  assert.deepEqual(n('portola-2026'), [null, null], 'a festival has none');
  assert.deepEqual(n('nobody'), [null, null]);
  // Index order does not matter: the dates do.
  assert.deepEqual(n('austin-fall-2026', [...rows].reverse()), ['austin-fall-2025', 'austin-winter-2027']);
});
