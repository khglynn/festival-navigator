// The iPhone's widgets and its card on the lock screen (js/v3/glance.js,
// 2026-12-28): what the page hands the app, so a phone in a pocket with no
// signal says where to go next for the rest of the festival. All of the
// judgement about time is in that module; the Swift only draws. Every clock is
// passed in. What the Swift does with it: tests/native-glance-swift.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = { origin: 'capacitor://localhost', hostname: 'localhost', host: 'localhost', protocol: 'capacitor:', hash: '', href: 'capacitor://localhost/' };
globalThis.location = page;
globalThis.window = { location: page };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => ({ getItem: () => null, setItem() {}, removeItem() {} }) });

const G = await import('../js/v3/glance.js');
const { picksFor } = await import('../js/v3/model.js');
const { hexOf, strokeHexOf, strokeOf } = await import('../js/v3/palette.js');
const { auraLayers } = await import('../js/v3/aura.js');

const MIN = 60000;
const HOUR = 60 * MIN;
const FID = 'testfest-2027';
// A Friday and a Saturday in Los Angeles (PST, eight hours behind UTC).
const la = (day, h, m = 0) => Date.UTC(2027, 2, day, h + 8, m);
const FRI = 5;
const SAT = 6;
const FEST = {
  id: FID, name: 'Testfest', year: "'27", status: 'scheduled', timezone: 'America/Los_Angeles', dates: 'March 5–6, 2027', location: 'Los Angeles, CA',
  artists: ['The Early Ones', 'Skrillex', 'Charli xcx', 'Fisher', 'Late Owl', 'Last Act'].map((name) => ({ name, day: 'Friday' })),
  days: {
    Friday: {
      stages: ['T-Mobile', 'Snapchat', 'American Express'],
      artists: [
        { name: 'The Early Ones', stage: 'Snapchat', time: '7:10 PM - 8:30 PM' },
        { name: 'Skrillex', stage: 'T-Mobile', time: '8:15 PM - 9:30 PM' },
        { name: 'Charli xcx', stage: 'American Express', time: '8:40 PM' },
        { name: 'Fisher', stage: 'Snapchat', time: '8:40 PM - 9:40 PM' },
        { name: 'Late Owl', stage: 'T-Mobile', time: '12:30 AM - 1:30 AM' },
      ],
    },
    Saturday: { stages: ['T-Mobile'], artists: [{ name: 'Last Act', stage: 'T-Mobile', time: '3:00 PM - 4:00 PM' }] },
  },
  dayMeta: { Friday: { wd: 'Fri', iso: '2027-03-05', date: 'Mar 5' }, Saturday: { wd: 'Sat', iso: '2027-03-06', date: 'Mar 6' } },
};
const PICKS = { 'The Early Ones': 2, Skrillex: 4, 'Charli xcx': 3 };
const docOf = (mine, more = {}) => ({
  v: 4, people: { Kevin: { colorIndex: 0 }, Drew: { colorIndex: 2 } },
  festivals: { [FID]: { selections: Object.fromEntries([...Object.entries(mine).map(([n, level]) => [n, { Kevin: level }]), ...Object.entries(more)]) } },
});
const sourceOf = (doc, { me = 'Kevin', fest = FEST, folded = [], hides = null } = {}) => ({ fid: fest.id, fest, picks: picksFor(doc, fest.id), me, people: doc.people, folded, hides });
const told = (mine, now, opts) => { const doc = docOf(mine); return G.glanceOf([{ doc, me: 'Kevin' }], [sourceOf(doc, opts)], now); };
const nowOf = (mine, now, opts) => { const { glance, live } = told(mine, now, opts); return { ...glance.moments[0], names: glance.moments[0].rows.map((r) => glance.sets[r.set].name), sets: glance.sets, live }; };

test('what’s next: the drawing’s own moment, 7:52 PM with one on and two to come', () => {
  const m = nowOf(PICKS, la(FRI, 19, 52));
  assert.equal(m.look, 'lanes');
  assert.deepEqual(m.names, ['The Early Ones', 'Skrillex', 'Charli xcx']);
  assert.deepEqual(m.rows.map((r) => r.say), ['Snapchat, till 8:30', 'T-Mobile', 'American Express']);
  assert.deepEqual(m.head, ['Next at', '8:15'], 'the app turns this into "Next in 23 min" itself, minute by minute');
  assert.equal(m.sets[m.next].at - la(FRI, 19, 52), 23 * MIN);
  assert.deepEqual(m.say, { top: 'Next', big: 'Skrillex', line: '8:15 · T-Mobile', foot: 'then Charli xcx, 8:40' });
  assert.equal(m.still, 'The Early Ones is still on', 'until 8:30, and Skrillex starts at 8:15');
});

test('two sets for the card: it counts to the first, and turns to the second by itself', () => {
  const { live } = nowOf(PICKS, la(FRI, 19, 52));
  assert.equal(live.first.name, 'Skrillex');
  assert.equal(live.first.at, la(FRI, 20, 15));
  assert.equal(live.first.after, 'then Charli xcx');
  assert.equal(live.then.name, 'Charli xcx');
  assert.equal(live.then.at, la(FRI, 20, 40));
  assert.equal(live.then.after, 'last one today');
  assert.deepEqual(['Skrillex', 'Charli xcx', 'Dog Blood', 'The Chainsmokers', 'Paris Paloma', 'The xx', 'Fisher b2b Chris Lake', 'The'].map(G.shortOf),
    ['Skrillex', 'Charli xcx', 'Dog Blood', 'Chainsmokers', 'Paris', 'xx', 'Fisher', 'The'], 'beside the camera');
  assert.ok(JSON.stringify(live).length < 3000, 'iOS turns away a card with more than 4 KB in it');
});

test('a clash: the one still on is said in words, and two at the same minute are a choice', () => {
  const eight20 = nowOf(PICKS, la(FRI, 20, 20));
  assert.deepEqual(eight20.names, ['The Early Ones', 'Skrillex', 'Charli xcx'], 'both that are on, and the next');
  assert.equal(eight20.still, 'Skrillex is still on');
  const eight35 = nowOf(PICKS, la(FRI, 20, 35));
  assert.deepEqual(eight35.say, { top: 'Next', big: 'Charli xcx', line: '8:40 · American Express', foot: 'last one today' });

  const both = nowOf({ 'Charli xcx': 2, Fisher: 4 }, la(FRI, 20));
  assert.equal(both.say.big, 'Fisher', 'the must comes first');
  assert.equal(both.say.foot, 'or Charli xcx, American Express');
  assert.equal(both.live.first.after, 'or Charli xcx');
  assert.equal(both.live.then, undefined, 'the card has nothing to turn to: the other one starts with it');
  const later = nowOf({ 'Charli xcx': 2, Fisher: 4, 'Late Owl': 1 }, la(FRI, 20));
  assert.equal(later.live.then.name, 'Late Owl', 'it turns to the next one that starts later');

  const noon = nowOf(PICKS, la(FRI, 12));
  assert.equal(noon.look, 'list');
  assert.deepEqual(noon.rows.map((r) => r.say), ['Snapchat', 'T-Mobile, while The Early Ones is on', 'American Express, while Skrillex is on']);
});

test('a set that’s on now, with nothing after it, and a set with no printed end', () => {
  const m = nowOf({ 'Charli xcx': 3 }, la(FRI, 20, 45));
  assert.equal(m.look, 'lanes');
  assert.equal(m.next, -1);
  assert.deepEqual(m.head, ['Last one', 'today']);
  assert.deepEqual(m.rows.map((r) => r.say), ['American Express, on now'], 'its end is our guess, so it isn’t said');
  assert.deepEqual(m.say, { top: 'On now', big: 'Charli xcx', line: 'American Express', foot: 'last one today' });
  assert.equal(m.live, null, 'nothing to count down to');
  const known = nowOf({ Skrillex: 1 }, la(FRI, 20, 45));
  assert.equal(known.say.line, 'T-Mobile, till 9:30');
});

test('past midnight: still Friday’s night, on the festival’s own day', () => {
  const picks = { ...PICKS, 'Late Owl': 1, 'Last Act': 4 };
  const eleven = nowOf(picks, la(FRI, 23, 50));
  assert.deepEqual(eleven.say, { top: 'Next', big: 'Late Owl', line: '12:30 · T-Mobile', foot: 'last one today' });
  assert.equal(eleven.sets[eleven.next].at, la(SAT, 0, 30));
  const one = nowOf(picks, la(SAT, 1));
  assert.equal(one.say.top, 'On now');
  assert.deepEqual(one.names, ['Late Owl'], 'Saturday’s isn’t next to one that’s on at 1 AM');
  const two = nowOf(picks, la(SAT, 2));
  assert.deepEqual(two.head, ['Next,', 'Sat 3:00 PM']);
  assert.equal(two.say.line, 'Sat 3:00 PM · T-Mobile');
  assert.equal(two.say.foot, '', 'one pick tomorrow is not "the last one today"');
  const six = nowOf(picks, la(SAT, 6));
  assert.deepEqual(six.head, ['Next at', '3:00'], 'the festival’s day turns at 5 AM');
});

test('the last set of the last day, and then nothing', () => {
  const { glance } = told({ 'Last Act': 4 }, la(SAT, 14, 30));
  assert.deepEqual(glance.moments.map((m) => [m.from ? (m.from - la(SAT, 14, 30)) / MIN : 0, m.look, m.say.top, m.say.big]), [
    [0, 'lanes', 'Next', 'Last Act'],
    [30, 'lanes', 'On now', 'Last Act'],
    [90, 'words', '', 'No picks ahead'],
  ]);
});

test('nothing picked, and nobody signed in', () => {
  const doc = docOf({});
  const none = G.glanceOf([{ doc, me: 'Kevin' }], [], la(FRI, 12));
  assert.deepEqual(none.glance.moments, [{ from: 0, look: 'words', head: ['', ''], next: -1, rows: [], still: '', say: { top: '', big: 'Nothing picked yet', line: 'Pick a set and it shows up here.', foot: '' } }]);
  assert.equal(none.live, null);
  assert.deepEqual(G.glanceOf([{ doc, me: null }], [], la(FRI, 12)), { glance: null, live: null }, 'a guest has no picks of their own');
  const gone = { ...doc, people: { Kevin: { removed: true } } };
  assert.deepEqual(G.glanceOf([{ doc: gone, me: 'Kevin' }], [], la(FRI, 12)), { glance: null, live: null });
});

test('a phone on another clock: the instant is right and the words are the festival’s', () => {
  const was = process.env.TZ;
  const here = JSON.stringify(told(PICKS, la(FRI, 19, 52)));
  try {
    for (const zone of ['Asia/Tokyo', 'Europe/London', 'America/New_York']) {
      process.env.TZ = zone;
      assert.equal(JSON.stringify(told(PICKS, la(FRI, 19, 52))), here, zone);
    }
  } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
  // Spring forward: 3 PM on Sunday, March 14 is an hour nearer to UTC.
  const spring = { ...FEST, days: { Saturday: FEST.days.Saturday }, dayMeta: { Saturday: { wd: 'Sun', iso: '2027-03-14' } } };
  assert.equal(nowOf({ 'Last Act': 1 }, Date.UTC(2027, 2, 14, 20), { fest: spring }).sets[0].at, Date.UTC(2027, 2, 14, 22));
});

test('the whole festival is in it: each change at its own minute, and no change said twice', () => {
  const { glance } = told({ ...PICKS, 'Late Owl': 1, 'Last Act': 4 }, la(FRI, 9));
  const at = (t) => glance.moments.filter((m) => m.from <= t).at(-1);
  assert.equal(at(la(FRI, 17, 39)).look, 'list');
  assert.equal(at(la(FRI, 17, 40)).look, 'lanes', 'an hour and a half before 7:10');
  assert.equal(at(la(FRI, 19, 9)).say.big, 'The Early Ones');
  assert.equal(at(la(FRI, 19, 10)).say.big, 'Skrillex', 'the minute one starts, the next one is next');
  assert.equal(at(la(FRI, 20, 30)).rows.length, 3);
  assert.deepEqual(at(la(FRI, 20, 30)).rows.map((r) => glance.sets[r.set].name), ['Skrillex', 'Charli xcx', 'Late Owl'], 'the early one is over');
  assert.equal(at(la(SAT, 15)).say.top, 'On now');
  assert.equal(at(la(SAT, 20)).say.big, 'No picks ahead');
  glance.moments.forEach((m, i) => {
    if (!i) return;
    assert.ok(m.from > glance.moments[i - 1].from, 'in order');
    assert.notDeepEqual({ ...m, from: 0 }, { ...glance.moments[i - 1], from: 0 }, 'each one is different from the last');
  });
  // Read again halfway, it says the same thing about what's left.
  const later = told({ ...PICKS, 'Late Owl': 1, 'Last Act': 4 }, la(FRI, 21)).glance;
  assert.deepEqual(later.moments.slice(1).map((m) => [m.from, m.say.big]), glance.moments.filter((m) => m.from > la(FRI, 21)).map((m) => [m.from, m.say.big]));
});

test('a festival with no set times yet is its name and its dates; the soonest wins', () => {
  const sips = { id: 'sips-2027', name: 'Sips & Sounds', status: 'lineup', dates: 'March 5–6, 2027', startsOn: '2027-03-05', location: 'Austin, TX', timezone: 'America/Chicago', artists: [{ name: 'Someone' }] };
  const bbk = { ...sips, id: 'bbk-2027', name: 'Bilbao BBK Live', dates: '~July 8–10, 2027 (Thursday–Saturday)', startsOn: '2027-07-08', location: 'Bilbao, Spain' };
  const doc = { v: 4, people: { Kevin: {} }, festivals: Object.fromEntries([bbk, sips].map((f) => [f.id, { selections: { Someone: { Kevin: 1 } } }])) };
  const { glance, live } = G.glanceOf([{ doc, me: 'Kevin' }], [bbk, sips].map((fest) => sourceOf(doc, { fest })), Date.UTC(2027, 0, 5));
  assert.deepEqual(glance.moments.map((m) => m.say), [
    { top: 'Your next one', big: 'Sips & Sounds', line: 'Mar 5–6 · Austin', foot: '' },
    { top: 'Your next one', big: 'Bilbao BBK Live', line: '~Jul 8–10 · Bilbao', foot: '' },
    { top: '', big: 'No picks ahead', line: 'Pick a set and it shows up here.', foot: '' },
  ]);
  assert.equal(live, null);
  // One with times out, still weeks away, is a festival too, until the day before.
  const far = told(PICKS, la(FRI, 12) - 20 * 24 * HOUR).glance.moments;
  assert.deepEqual(far[0].say, { top: 'Your next one', big: 'Testfest', line: 'Mar 5–6 · Los Angeles', foot: '' });
  assert.equal(far[1].from, la(FRI, 19, 10) - G.FAR);
  assert.deepEqual(far[1].head, ['Next,', 'Fri 7:10 PM']);
});

test('the card waits for the night: up three hours before a set, not the evening before', () => {
  assert.equal(nowOf(PICKS, la(FRI, 16, 9)).live, null);
  assert.equal(nowOf(PICKS, la(FRI, 16, 10)).live.first.name, 'The Early Ones');
  assert.equal(nowOf({ 'Late Owl': 1, 'Last Act': 4 }, la(FRI, 23)).live.then, undefined, 'tomorrow’s is not what comes after tonight’s last');
});

// Who else is on Skrillex, by the order they were written in.
const CREW = { Jess: 1, Max: 3, Lena: 2, Jonah: 4, Al: 5, Ana: 6, J: 7 };
const withFriends = (levels, more = {}) => {
  const doc = docOf(PICKS, more);
  for (const [n, c] of Object.entries(CREW)) doc.people[n] = { colorIndex: c, pid: `pid_${n}` };
  Object.assign(doc.festivals[FID].selections.Skrillex, levels);
  return doc;
};
const skrillexIn = (doc, opts) => G.glanceOf([{ doc, me: 'Kevin' }], [sourceOf(doc, opts)], la(FRI, 12)).glance.sets.find((s) => s.name === 'Skrillex');
const lettersIn = (doc, opts) => { const { friends } = skrillexIn(doc, opts); return friends && [friends.pills.map((p) => p.letter).join(' '), friends.more, friends.say]; };

test('who else is going: a letter and a colour each, up to three, then two and how many more', () => {
  assert.equal(lettersIn(withFriends({})), undefined, 'nobody: nothing there');
  assert.deepEqual(lettersIn(withFriends({ Jess: 4 })), ['J', 0, 'is going too']);
  assert.deepEqual(lettersIn(withFriends({ Jess: 4, Max: 1 })), ['J M', 0, 'are going too'], 'the drawing’s own');
  assert.deepEqual(lettersIn(withFriends({ Jess: 1, Max: 1, Lena: 4 })), ['L J M', 0, 'are going too'], 'musts first, as on the wall');
  assert.deepEqual(lettersIn(withFriends({ Jess: 1, Max: 1, Lena: 1, Drew: 1 })), ['J M', 2, 'are going too']);
  const [pill] = skrillexIn(withFriends({ Jess: 4 })).friends.pills;
  assert.deepEqual(pill, { letter: 'J', tint: hexOf(1), edge: strokeHexOf(1) });
  assert.equal(strokeOf(1), 'hsl(221,85%,82%)');
  assert.equal(strokeHexOf(1), '#aac3f8', 'the same edge the wall draws');
});

test('the letters are the wall’s: two for two people with one initial, and never the whole of a name', () => {
  assert.deepEqual(lettersIn(withFriends({ Jess: 1, Jonah: 1 })), ['JE JO', 0, 'are going too']);
  assert.deepEqual(lettersIn(withFriends({ Al: 1, Ana: 1 })), ['A AN', 0, 'are going too'], '"AL" would be all of Al');
  const doc = withFriends({ Jess: 4, Max: 2, Lena: 3, Jonah: 1, Drew: 4 }, { Fisher: { Drew: 4 } });
  doc.festivals[FID].notes = { artist: { Skrillex: { n1: { by: 'Drew', text: 'meet at the pole' } } } };
  const said = JSON.stringify(G.glanceOf([{ doc, me: 'Kevin' }], [sourceOf(doc)], la(FRI, 19, 52)));
  assert.doesNotMatch(said, /Jess|Max|Lena|Jonah|Drew|Kevin|pole|pid_/i, 'no name, not even yours, and nothing anyone wrote');
  assert.doesNotMatch(said, /Fisher/, 'a set only a friend picked isn’t yours to be sent to');
});

test('nobody who is hidden here or gone from the crew: no letter, and no light in the glow', () => {
  const doc = withFriends({ Jess: 4, Max: 2 });
  const hides = (n) => n === 'Jess' || n === 'Kevin';
  assert.deepEqual(lettersIn(doc, { hides }), ['M', 0, 'is going too']);
  assert.equal(skrillexIn(doc, { hides }).aura.length, 2, 'you are never hidden from yourself');
  doc.people.Max.removed = true;
  assert.equal(lettersIn(doc, { hides }), undefined);
  assert.deepEqual(skrillexIn(doc, { hides }).aura, [{ tint: hexOf(0), glow: 1 }]);
  assert.equal(lettersIn(withFriends({ Stranger: 4 })), undefined, 'a pick with nobody behind it');
});

test('who is hidden is asked of each crew, by name and by the person, whichever is on screen', async () => {
  const { hidesIn } = await import('../js/v3/hidden.js');
  const kept = { fn_hidden_v1_one: JSON.stringify([{ name: 'Jess', pid: 'pid_1' }]), fn_hidden_v1_bad: '{"no":1}' };
  const was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => ({ getItem: (k) => kept[k] ?? null, setItem() {}, removeItem() {} }) });
  try {
    const people = { Jessie: { pid: 'pid_1' }, Max: { pid: 'pid_2' }, Bo: {} };
    const one = hidesIn('one', people);
    assert.deepEqual(['Jess', 'Jessie', 'Max', 'Bo'].map(one), [true, true, false, false], 'renamed, she is still hidden');
    assert.deepEqual(['two', 'bad', null].map((token) => hidesIn(token, people)('Jess')), [false, false, false]);
  } finally { Object.defineProperty(globalThis, 'localStorage', was); }
});

test('the glow is the wall’s own aura for that card, light for light', () => {
  const levels = { Jess: 2, Max: 4, Lena: 1 };
  const doc = withFriends(levels);
  const { aura } = skrillexIn(doc);
  const wall = auraLayers([['Kevin', 4], ...Object.entries(levels)].map(([name, level]) => ({ name, level, colorIndex: doc.people[name].colorIndex })));
  const lights = [...wall.matchAll(/at [^,]+, hsla\((\d+),(\d+)%,(\d+)%,([\d.]+)\) 0%/g)].map((m) => [m[1], Number(m[4])]);
  assert.deepEqual(aura.map((l) => l.glow), lights.map(([, a]) => a), 'in the same order, as strong');
  assert.deepEqual(aura.map((l) => l.tint), [0, 3, 1, 2].map(hexOf), 'you and Max want it most');
  assert.equal(lights.length, 4);
});

test('a crowd: eight lights at the most, and a card iOS will always take', () => {
  const doc = docOf({ Skrillex: 4, 'Charli xcx': 4 });
  for (let i = 0; i < 24; i++) {
    doc.people[`Person ${i}`] = { colorIndex: i };
    for (const set of ['Skrillex', 'Charli xcx']) doc.festivals[FID].selections[set][`Person ${i}`] = 4;
  }
  const { live, glance } = G.glanceOf([{ doc, me: 'Kevin' }], [sourceOf(doc)], la(FRI, 19, 52));
  assert.equal(live.first.aura.length, 8);
  assert.deepEqual([live.first.friends.pills.length, live.first.friends.more], [2, 22]);
  assert.ok(Buffer.byteLength(JSON.stringify(live)) < 2048, `${Buffer.byteLength(JSON.stringify(live))} bytes; iOS turns away 4 KB`);
  assert.ok(live.then.friends && glance.sets[0].aura);
});

test('an app from before the friends still has what it draws with', () => {
  const { live, glance } = G.glanceOf([{ doc: withFriends({ Jess: 4 }), me: 'Kevin' }], [sourceOf(withFriends({ Jess: 4 }))], la(FRI, 19, 52));
  for (const s of [...glance.sets, live.first, live.then]) assert.ok(/^#[0-9a-f]{6}$/.test(s.tint) && s.glow > 0, s.name);
  assert.equal(glance.v, 1, 'only added to');
});

test('your colour at your pick’s own strength; one set in two crews is one, at the most you want it', () => {
  const [early, skrillex, charli] = nowOf(PICKS, la(FRI, 12)).sets;
  assert.deepEqual([early.glow, skrillex.glow, charli.glow], [0.75, 1, 1]);
  assert.equal(skrillex.tint, hexOf(0));
  assert.equal(hexOf(0), '#f56447', 'hsl(10, 90%, 62%)');
  const a = docOf({ Skrillex: 1 });
  const b = docOf({ Skrillex: 4 });
  for (const docs of [[a, b], [b, a]]) {
    const { glance } = G.glanceOf(docs.map((doc) => ({ doc, me: 'Kevin' })), docs.map((doc) => sourceOf(doc)), la(FRI, 12));
    assert.deepEqual(glance.sets.map((s) => [s.name, s.glow]), [['Skrillex', 1]]);
  }
  // Two crews' people are never put together: the crew on screen, which comes first, speaks for it.
  a.festivals[FID].selections.Skrillex.Drew = 4;
  b.people.Zed = { colorIndex: 9 };
  b.festivals[FID].selections.Skrillex.Zed = 4;
  const seen = (docs) => G.glanceOf(docs.map((doc) => ({ doc, me: 'Kevin' })), docs.map((doc) => sourceOf(doc)), la(FRI, 12)).glance.sets[0].friends.pills.map((p) => p.letter);
  assert.deepEqual([seen([a, b]), seen([b, a])], [['D'], ['Z']]);
});

test('a real two-weekend festival: the weekend you hid isn’t in it, and more picks than fit stop short of saying "last one"', () => {
  const acl = JSON.parse(readFileSync(new URL('../data/festivals/acl-2026.json', import.meta.url), 'utf8'));
  const doc = { v: 4, people: { Kevin: { colorIndex: 1 } }, festivals: { [acl.id]: { selections: Object.fromEntries(acl.artists.map((a) => [a.name, { Kevin: 1 }])) } } };
  const tell = (folded) => G.glanceOf([{ doc, me: 'Kevin' }], [sourceOf(doc, { fest: acl, folded })], Date.UTC(2026, 9, 2, 17)).glance;
  const all = tell([]);
  assert.equal(all.sets.length, G.SETS_MAX);
  assert.equal(all.moments.at(-1).say.big, 'More picks inside');
  const saturday = all.moments.filter((m) => m.from > Date.UTC(2026, 9, 3, 12)).slice(0, -1);
  assert.ok(saturday.length > 3 && saturday.every((m) => m.say.foot !== 'last one today' && m.rows.length === 3), 'cut in the middle of Saturday, it never calls one the last');
  assert.ok(JSON.stringify(all).length < 150000, `${JSON.stringify(all).length} bytes for a phone to read each time`);
  const one = { ...doc, festivals: { [acl.id]: { selections: { Turnstile: { Kevin: 4 } } } } };
  const sets = (folded) => G.glanceOf([{ doc: one, me: 'Kevin' }], [sourceOf(one, { fest: acl, folded })], Date.UTC(2026, 9, 2, 17)).glance.sets.length;
  assert.equal(sets([]), 2);
  assert.equal(sets(['weekend:W2']), 1);
});

test('a room that’s open all day steps back: it clashes with nothing, and shows when nothing else is on', () => {
  const set = (name, from, to, more = {}) => ({ name, stage: `${name}’s`, at: la(FRI, from), to: la(FRI, to), starts: `${from - 12}:00`, full: '', ends: '', night: '2027-03-05', zone: 'America/Los_Angeles', fid: FID, dropIn: false, ...more });
  const sets = [set('Despacio', 14, 22, { dropIn: true }), set('A', 18, 19), set('B', 18.5, 20), set('C', 21, 22)];
  assert.equal(G.momentAt(sets, [], la(FRI, 17)).still, '', 'eight hours of "Despacio is still on" would say nothing');
  assert.deepEqual(G.momentAt(sets, [], la(FRI, 18, 40)).rows.map((r) => sets[r.set].name), ['A', 'B', 'C']);
  assert.equal(G.momentAt(sets, [], la(FRI, 21, 30)).say.big, 'C');
  assert.equal(G.momentAt(sets, [], la(FRI, 15)).rows[0].say, 'Despacio’s, on now');
});

// ---- the running app ---------------------------------------------------------------
// A stub of WebKit's handler: called off its own object, a real one throws.
function rootWith({ door = true } = {}) {
  const sent = [];
  const handler = { postMessage(m) { if (this !== handler) throw new TypeError('Illegal invocation'); sent.push(structuredClone(m)); } };
  const listeners = [];
  const document = { visibilityState: 'visible', addEventListener: (name, fn) => listeners.push(fn) };
  return { sent, document, turn: (to) => { document.visibilityState = to; for (const fn of listeners) fn(); }, webkit: { messageHandlers: door ? { glance: handler } : { kevinhg: {} } } };
}
const wire = (root, doc = docOf(PICKS)) => G.startGlance({ crews: () => [{ doc, me: 'Kevin' }], festOf: async () => FEST }, root);

test('an app that can’t take it isn’t sent it: an older app, and the website', async () => {
  const older = rootWith({ door: false });
  assert.equal(wire(older), false);
  const web = rootWith();
  Object.assign(page, { protocol: 'https:', hostname: 'fest.kevinhg.com', origin: 'https://fest.kevinhg.com' });
  try { assert.equal(wire(web), false); } finally { Object.assign(page, { protocol: 'capacitor:', hostname: 'localhost', origin: 'capacitor://localhost' }); }
  await G.refreshGlance();
  assert.deepEqual([older.sent, web.sent], [[], []]);
  assert.equal(G.glanceDoor({ get webkit() { throw new Error('no'); } }), null);
});

test('it’s told on the way out, at once, with the pick just made', async (t) => {
  t.after(() => G._resetGlance());
  const root = rootWith();
  const doc = docOf(PICKS);
  t.mock.timers.enable({ apis: ['Date'], now: la(FRI, 19, 52) });
  assert.equal(wire(root, doc), true);
  doc.festivals[FID].selections['Late Owl'] = { Kevin: 1 };
  root.turn('hidden');
  await G.refreshGlance();
  const { glance, live } = root.sent.at(-1);
  assert.deepEqual(glance.sets.map((s) => s.name), ['The Early Ones', 'Skrillex', 'Charli xcx', 'Late Owl']);
  assert.equal(live.then.name, 'Charli xcx');
  assert.equal(root.sent.length, 2, 'a change while one was being told is told once after it, not lost');
});

// ---- the Simulator's looks --------------------------------------------------------------
test('what the Simulator draws is what the page says now (node tests/helpers/nights.mjs writes it again)', async () => {
  const { nights, written, FILE } = await import('./helpers/nights.mjs');
  assert.equal(readFileSync(FILE, 'utf8'), written(await nights()));
});

test('the made-up night is an evening whatever hour the check runs at, with its first set where it was asked for', async () => {
  const { madeUpNight, eveningZone, ME } = await import('../native/made-up-night.mjs');
  for (let hour = 0; hour < 24; hour++) {
    for (const minute of [0, 29, 59]) {
      const now = Date.UTC(2026, 11, 31, hour, minute, 12);
      const first = (Math.floor(now / MIN) + 4) * MIN;
      const { fest, doc } = madeUpNight(now, first);
      const { glance, live } = G.glanceOf([{ doc, me: ME }], [sourceOf(doc, { me: ME, fest })], now);
      assert.deepEqual([live.first, live.then].map(({ friends }) => [friends.pills.map((p) => p.letter).join(''), friends.more]), [['JM', 0], ['LEJ', 2]]);
      assert.equal(live.first.name, 'Skrillex', `${hour}:${minute}`);
      assert.equal(live.first.at, first, eveningZone(now).zone);
      assert.equal(live.then.name, 'Charli xcx');
      assert.deepEqual(glance.moments[0].rows.map((r) => glance.sets[r.set].name), ['The Chainsmokers', 'Skrillex', 'Charli xcx']);
      assert.match(live.first.starts, /^[78]:/);
    }
  }
});
