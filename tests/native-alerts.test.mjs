// Set alerts in the iOS app (js/v3/alerts.js, 2026-12-18): a notification 15
// minutes before a set you picked starts. The plugin is a stub here, an
// honest one: its methods throw "Illegal invocation" when called off the
// plugin object (as a bridged DOM-style method would), and one case runs with
// a storage getter that throws (AGENTS.md, "Node tests are blind to two
// browser rules"). Every clock is passed in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = { origin: 'capacitor://localhost', hostname: 'localhost', host: 'localhost', protocol: 'capacitor:', hash: '', href: 'capacitor://localhost/' };
globalThis.location = page;
globalThis.window = { location: page };
const store = new Map();
const plainStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => plainStorage });

const alerts = await import('../js/v3/alerts.js');
const { zonedInstant } = await import('../js/v3/now.js');
const { picksFor } = await import('../js/v3/model.js');
const { reportsLine } = await import('../js/v3/settings.js');

const onPage = (p, fn) => {
  const was = { ...page };
  Object.assign(page, p);
  try { return fn(); } finally { Object.assign(page, was); }
};
const setLevel = (level) => store.set('fn_settings_v1', JSON.stringify({ alerts: level }));
const Z = (s) => Date.parse(s);
const MIN = 60000;

// A small festival in Los Angeles with every shape the rules care about: a
// clash at 9, a set after midnight, an afters room with a guessed start, a
// cancelled act and an act whose room prints only its doors.
const FID = 'testfest-2027';
const FEST = {
  id: FID, name: 'Testfest', year: "'27", status: 'scheduled', timezone: 'America/Los_Angeles',
  artists: [
    { name: 'Dog Blood', day: 'Saturday' },
    { name: 'Fisher', day: 'Saturday' },
    { name: 'Late Owl', day: 'Saturday' },
    { name: 'Gone Act', day: 'Afters', date: '2027-03-06', venue: 'Public Works', time: '11:00 PM', cancelled: { on: '2027-03-01', source: 'https://example.com/off' } },
    { name: 'Guess DJ', day: 'Afters', date: '2027-03-06', venue: 'Public Works', time: '1:30 AM', approx: true },
    { name: 'Doors Only', day: 'Afters', date: '2027-03-06', venue: 'The Stud', doors: '10 PM', close: '4 AM' },
  ],
  days: {
    Saturday: {
      stages: ['Pier Stage', 'Bay Stage'],
      artists: [
        { name: 'Dog Blood', stage: 'Pier Stage', time: '9:00 PM - 10:30 PM' },
        { name: 'Fisher', stage: 'Bay Stage', time: '9:00 PM - 10:00 PM' },
        { name: 'Late Owl', stage: 'Pier Stage', time: '12:30 AM' },
      ],
    },
  },
  dayMeta: { Saturday: { wd: 'Sat', iso: '2027-03-06', date: 'Mar 6' } },
};
const DOC = {
  v: 4,
  people: { Kevin: {}, Drew: {} },
  festivals: {
    [FID]: {
      selections: {
        'Dog Blood': { Kevin: 4, Drew: 4 },
        Fisher: { Kevin: 2 },
        'Late Owl': { Drew: 4, Kevin: 0 },
        'Gone Act': { Kevin: 4 },
        'Guess DJ': { Kevin: 1 },
        'Doors Only': { Kevin: 4 },
      },
    },
  },
};
const SOURCES = [{ fid: FID, fest: FEST, picks: picksFor(DOC, FID) }];
const BEFORE = Z('2027-03-01T00:00:00Z');

// A stub of Capacitor's LocalNotifications as the bridge exposes it. Every
// method checks its receiver, so a bare `const f = plugin.schedule; f()` fails
// here as it would in the app.
function stubPlugin({ display = 'granted', ask = 'granted', pending = [] } = {}) {
  const calls = [];
  const plugin = { pending: [...pending], display, calls };
  const own = (name, fn) => function (...args) {
    if (this !== plugin) throw new TypeError(`Illegal invocation: ${name}`);
    calls.push([name, ...args]);
    return fn(...args);
  };
  Object.assign(plugin, {
    checkPermissions: own('checkPermissions', async () => ({ display: plugin.display })),
    requestPermissions: own('requestPermissions', async () => { plugin.display = ask; return { display: ask }; }),
    getPending: own('getPending', async () => ({ notifications: plugin.pending.map((n) => ({ ...n })) })),
    cancel: own('cancel', async ({ notifications }) => {
      const ids = new Set(notifications.map((n) => n.id));
      plugin.pending = plugin.pending.filter((n) => !ids.has(n.id));
    }),
    schedule: own('schedule', async ({ notifications }) => {
      if (plugin.display !== 'granted') throw new Error('schedule() without permission would ask iOS at the wrong moment');
      for (const n of notifications) {
        assert.ok(n.schedule.at instanceof Date, 'a real Date: WebKit carries it to the plugin as an NSDate');
        plugin.pending = plugin.pending.filter((p) => p.id !== n.id).concat({ id: n.id, title: n.title, body: n.body, extra: n.extra });
      }
      return { notifications: notifications.map((n) => ({ id: n.id })) };
    }),
    addListener: own('addListener', async (event, fn) => { plugin.listener = { event, fn }; return { remove: async () => {} }; }),
  });
  return plugin;
}
const used = (plugin, name) => plugin.calls.filter((c) => c[0] === name).length;
const rootWith = (plugin) => ({ Capacitor: { Plugins: { LocalNotifications: plugin } }, document: { visibilityState: 'visible', addEventListener: () => {} } });
const wire = (plugin, extra = {}) => alerts.startAlerts({
  crews: () => [{ doc: DOC, me: 'Kevin' }], festOf: async (fid) => (fid === FID ? FEST : null), onTap: () => {}, ...extra,
}, rootWith(plugin));

test.afterEach(() => { alerts._resetAlerts(); store.clear(); });

test('the instant is read in the festival’s own zone, past midnight and across a clock change', () => {
  assert.equal(zonedInstant('2027-03-06', 21 * 60, 'America/Los_Angeles'), Z('2027-03-07T05:00:00Z'), '9 PM PST');
  assert.equal(zonedInstant('2027-03-06', 24 * 60 + 30, 'America/Los_Angeles'), Z('2027-03-07T08:30:00Z'), '12:30 AM is the next morning');
  // The night of March 13, 2027: 1 AM is still PST, 3 AM is already PDT.
  assert.equal(zonedInstant('2027-03-13', 25 * 60, 'America/Los_Angeles'), Z('2027-03-14T09:00:00Z'));
  assert.equal(zonedInstant('2027-03-13', 27 * 60, 'America/Los_Angeles'), Z('2027-03-14T10:00:00Z'));
  assert.equal(zonedInstant('2027-07-02', 20 * 60, 'Europe/Madrid'), Z('2027-07-02T18:00:00Z'), 'a festival abroad: its clock, not the phone’s');
  assert.equal(zonedInstant('not a date', 600, 'America/Chicago'), null);
});

test('musts: only your must, and never a cancelled act or one with no time of its own', () => {
  const got = alerts.alertsFor(SOURCES, { me: 'Kevin', level: 'musts', now: BEFORE });
  assert.deepEqual(got.map((a) => a.title), ['Dog Blood'], 'Gone Act is cancelled; Doors Only has only its room’s doors; Late Owl is Drew’s must, not yours');
  assert.equal(got[0].body, 'Pier Stage at 9:00 PM');
  assert.equal(got[0].at, Z('2027-03-07T05:00:00Z') - 15 * MIN, '15 minutes before 9 PM in Los Angeles');
});

test('all my picks: clashing picks each get their own, and a guessed start says so', () => {
  const got = alerts.alertsFor(SOURCES, { me: 'Kevin', level: 'picks', now: BEFORE });
  assert.deepEqual(got.map((a) => [a.title, a.body]), [
    ['Dog Blood', 'Pier Stage at 9:00 PM'],
    ['Fisher', 'Bay Stage at 9:00 PM'],
    ['Guess DJ', 'Public Works at ~1:30 AM'],
  ]);
  assert.equal(got[0].at, got[1].at, 'the clash: two alerts at the same minute');
  assert.notEqual(got[0].id, got[1].id);
  assert.equal(got[2].at, Z('2027-03-07T09:30:00Z') - 15 * MIN);
  assert.ok(got.every((a) => Number.isInteger(a.id) && a.id > 0 && a.id <= 0x7fffffff), 'ids fit the plugin’s int32');
  assert.deepEqual(alerts.alertsFor(SOURCES, { me: 'Drew', level: 'picks', now: BEFORE }).map((a) => a.title), ['Dog Blood', 'Late Owl'], 'each person’s own');
  assert.deepEqual(alerts.alertsFor(SOURCES, { me: 'Kevin', level: 'off', now: BEFORE }), []);
  assert.deepEqual(alerts.alertsFor(SOURCES, { me: null, level: 'picks', now: BEFORE }), [], 'a guest has no picks');
});

test('never in the past, nor for a set starting inside the 15 minutes', () => {
  const nine = Z('2027-03-07T05:00:00Z');
  const titles = (now) => alerts.alertsFor(SOURCES, { me: 'Kevin', level: 'picks', now }).map((a) => a.title);
  assert.deepEqual(titles(nine - 16 * MIN), ['Dog Blood', 'Fisher', 'Guess DJ']);
  assert.deepEqual(titles(nine - 15 * MIN), ['Guess DJ'], 'the alert’s own minute has come: it is not scheduled again');
  assert.deepEqual(titles(nine - 5 * MIN), ['Guess DJ']);
  assert.deepEqual(titles(Z('2027-03-08T00:00:00Z')), []);
});

test('iOS keeps 64: the soonest 64, in order', () => {
  const sets = [];
  for (let i = 0; i < 100; i++) {
    const h = 13 + Math.floor(i / 10); // 1 PM to 10 PM, ten stages
    sets.push({ name: `Act ${i}`, stage: `Stage ${i % 10}`, time: `${h > 12 ? h - 12 : h}:00 PM` });
  }
  const fest = { ...FEST, artists: sets.map((s) => ({ name: s.name, day: 'Saturday' })), days: { Saturday: { stages: [...new Set(sets.map((s) => s.stage))], artists: sets } } };
  const picks = Object.fromEntries(sets.map((s) => [s.name, { Kevin: 1 }]));
  const got = alerts.alertsFor([{ fid: 'big', fest, picks }], { me: 'Kevin', level: 'picks', now: BEFORE });
  assert.equal(got.length, 64);
  assert.ok(got.every((a, i) => i === 0 || got[i - 1].at <= a.at), 'soonest first');
  assert.equal(got.at(-1).at, zonedInstant('2027-03-06', 19 * 60, 'America/Los_Angeles') - 15 * MIN, 'the 64th is a 7 PM set; the 8 PM ones wait for a later open');
  assert.equal(new Set(got.map((a) => a.id)).size, 64);
});

test('a real festival file: every alert ahead of now, at most 64, each on a set the wall shows', () => {
  const fest = JSON.parse(readFileSync(new URL('../data/festivals/portola-2026.json', import.meta.url), 'utf8'));
  const picks = Object.fromEntries(fest.artists.map((a) => [a.name, { Kevin: 1 }]));
  const now = Z('2026-09-26T19:00:00Z'); // Saturday noon in San Francisco
  const got = alerts.alertsFor([{ fid: fest.id, fest, picks }], { me: 'Kevin', level: 'picks', now });
  assert.equal(got.length, 64);
  assert.ok(got.every((a) => a.at > now));
  const off = new Set(fest.artists.filter((a) => a.cancelled).map((a) => a.name));
  assert.ok(got.every((a) => !off.has(a.title) || fest.artists.some((x) => x.name === a.title && !x.cancelled)), 'no cancelled act');
  assert.ok(got.every((a) => / at ~?\d{1,2}:\d{2} [AP]M$/.test(a.body)), got.map((a) => a.body).join('\n'));
});

// ACL 2026: every grid day once per weekend. Turnstile plays Friday of both.
const ACL = JSON.parse(readFileSync(new URL('../data/festivals/acl-2026.json', import.meta.url), 'utf8'));
const BEFORE_ACL = Z('2026-09-30T00:00:00Z');

test('a two-weekend festival: the weekend the show menu hides buzzes nothing, as Our plan reads the fold', async () => {
  const picks = { Turnstile: { Kevin: 4 } };
  const at = (folded) => alerts.alertsFor([{ fid: ACL.id, fest: ACL, picks, folded }], { me: 'Kevin', level: 'musts', now: BEFORE_ACL })
    .map((a) => [a.body, new Date(a.at).toISOString()]);
  const w1 = ['T-Mobile at 6:15 PM', '2026-10-02T23:00:00.000Z']; // 6:15 PM in Austin (CDT), less 15 minutes
  const w2 = ['T-Mobile at 6:15 PM', '2026-10-09T23:00:00.000Z'];
  assert.deepEqual(at([]), [w1, w2], 'nothing hidden: one a weekend');
  assert.deepEqual(at(['weekend:W2']), [w1], 'at weekend 1: no buzz a week later');
  assert.deepEqual(at(['weekend:W1']), [w2]);

  // The running app reads the fold per festival, the show menu's own.
  const plugin = stubPlugin();
  setLevel('musts');
  const doc = { v: 4, people: { Kevin: {} }, festivals: { [ACL.id]: { selections: picks } } };
  const folds = { [ACL.id]: ['weekend:W2'] };
  wire(plugin, { crews: () => [{ doc, me: 'Kevin' }], festOf: async () => ACL, folded: (fid) => folds[fid] || [] });
  const realNow = Date.now;
  Date.now = () => BEFORE_ACL;
  try {
    assert.equal((await alerts.refreshAlerts()).count, 1);
    folds[ACL.id] = [];
    assert.equal((await alerts.refreshAlerts()).count, 2, 'showing weekend 2 again brings its alert back');
  } finally { Date.now = realNow; }
});

test('every crew this phone has a name in: a guest view or another crew never takes your alerts away', async () => {
  const plugin = stubPlugin();
  setLevel('musts');
  const friends = { v: 4, people: { Sam: {} }, festivals: { [FID]: { selections: { Fisher: { Sam: 4 } } } } };
  const other = { v: 4, people: { Kev: {} }, festivals: { [FID]: { selections: { 'Dog Blood': { Kev: 4 } } } } };
  let crews = [{ doc: DOC, me: 'Kevin' }];
  wire(plugin, { crews: () => crews });
  const realNow = Date.now;
  Date.now = () => BEFORE;
  try {
    assert.deepEqual((await alerts.refreshAlerts()).next.title, 'Dog Blood');
    // A friend's crew on screen, as a guest (no name there), with yours saved.
    crews = [{ doc: friends, me: null }, { doc: DOC, me: 'Kevin' }];
    await alerts.refreshAlerts();
    assert.deepEqual(plugin.pending.map((n) => n.title), ['Dog Blood'], 'the guest view adds nothing and cancels nothing');
    assert.equal(used(plugin, 'cancel'), 0);
    // The same set picked in two crews (under two names) is one alert.
    crews = [{ doc: other, me: 'Kev' }, { doc: DOC, me: 'Kevin' }];
    assert.equal((await alerts.refreshAlerts()).count, 1);
    // A name the crew has removed picks nothing.
    crews = [{ doc: { ...DOC, people: { Kevin: { removed: true } } }, me: 'Kevin' }];
    assert.equal((await alerts.refreshAlerts()).count, 0);
  } finally { Date.now = realNow; }
});

test('a refresh that changed nothing rebuilds nothing, and a festival that is over is never read', async () => {
  // Count the file's reads: building the week reads `days`.
  let reads = 0;
  const counted = (base) => { const f = { ...base }; Object.defineProperty(f, 'days', { enumerable: true, get: () => { reads++; return base.days; } }); return f; };
  const fest = counted(FEST);
  const picks = picksFor(DOC, FID);
  const run = (p = picks, f = fest, folded = []) => alerts.alertsFor([{ fid: FID, fest: f, picks: p, folded }], { me: 'Kevin', level: 'picks', now: BEFORE });
  assert.equal(run().length, 3);
  const once = reads;
  assert.ok(once > 0);
  run(); run(picksFor(DOC, FID));
  assert.equal(reads, once, 'same file, same picks, same fold: the built alerts are reused');
  run({ ...picks, 'Late Owl': { Kevin: 1 } });
  assert.ok(reads > once, 'a new pick rebuilds');
  const twice = reads;
  run(picks, fest, ['weekend:W2']);
  assert.ok(reads > twice, 'a new fold rebuilds');
  const thrice = reads;
  assert.equal(run(picks, counted(FEST)).length, 3);
  assert.ok(reads > thrice, 'a new file (a set-times drop is a new object) rebuilds');
  const settled = reads;
  assert.equal(run({ ...picks, Fisher: { Kevin: 2, Drew: 4 } }).length, 3);
  assert.equal(reads, settled, 'a friend’s pick changes nothing of yours: nothing rebuilt');

  // Over by the catalog: archived, or a last day two days gone. Not read at all.
  const now = Z('2026-12-18T18:00:00Z');
  assert.equal(alerts.catalogSaysOver({ status: 'archived' }, now), true);
  assert.equal(alerts.catalogSaysOver({ status: 'scheduled', endsOn: '2026-12-15' }, now), true);
  assert.equal(alerts.catalogSaysOver({ status: 'scheduled', endsOn: '2026-12-17' }, now), false, 'a day of grace for zones and sets past midnight');
  assert.equal(alerts.catalogSaysOver({ status: 'lineup', startsOn: '2027-04-09' }, now), false);
  assert.equal(alerts.catalogSaysOver(null, now), false, 'a festival the catalog does not know is read');
  const asked = [];
  const festOf = async (fid) => { asked.push(fid); return FEST; };
  const meta = (fid) => (fid === FID ? { id: FID, status: 'archived' } : null);
  assert.deepEqual(await alerts.sourcesOf([{ doc: DOC, me: 'Kevin' }], 'picks', festOf, { meta, now }), []);
  assert.deepEqual(asked, [], 'an archived festival’s file is never read');
  const two = await alerts.sourcesOf([{ doc: DOC, me: 'Kevin' }, { doc: DOC, me: 'Kevin' }], 'picks', festOf, { now });
  assert.equal(two.length, 2);
  assert.deepEqual(asked, [FID], 'two crews at one festival: its file is read once');
});

test('nothing on the web: no plugin is used even when one is on the page, and nothing is wired', () => {
  const plugin = stubPlugin();
  onPage({ protocol: 'https:', hostname: 'fest.kevinhg.com', origin: 'https://fest.kevinhg.com' }, () => {
    assert.equal(alerts.alertPlugin(rootWith(plugin)), null);
    assert.equal(wire(plugin), false);
  });
  assert.equal(plugin.calls.length, 0);
  assert.equal(alerts.alertPlugin({}), null, 'in the app without the plugin: nothing either');
});

test('a reschedule touches only what changed, and only our own', async () => {
  const foreign = { id: 7, title: 'someone else', body: '', extra: null };
  const plugin = stubPlugin({ pending: [foreign] });
  setLevel('picks');
  assert.equal(wire(plugin), true);
  const first = await alerts.refreshAlerts();
  assert.equal(first.count, 3);
  assert.equal(used(plugin, 'schedule'), 1);
  assert.deepEqual(plugin.pending.map((n) => n.title).sort(), ['Dog Blood', 'Fisher', 'Guess DJ', 'someone else']);
  await alerts.refreshAlerts();
  assert.equal(used(plugin, 'schedule'), 1, 'nothing changed: nothing scheduled again');
  assert.equal(used(plugin, 'cancel'), 0);
  // Unpick Fisher, and the set times move Dog Blood to 9:30.
  const was = DOC.festivals[FID].selections.Fisher.Kevin;
  const set = FEST.days.Saturday.artists[0];
  const wasTime = set.time;
  DOC.festivals[FID].selections.Fisher.Kevin = 0;
  set.time = '9:30 PM - 10:30 PM';
  SOURCES[0].picks = picksFor(DOC, FID);
  try {
    await alerts.refreshAlerts();
    assert.deepEqual(plugin.pending.map((n) => [n.title, n.body]).sort(), [['Dog Blood', 'Pier Stage at 9:30 PM'], ['Guess DJ', 'Public Works at ~1:30 AM'], ['someone else', '']]);
    assert.ok(plugin.pending.some((n) => n.id === 7), 'a notification that is not ours is never cancelled');
  } finally {
    DOC.festivals[FID].selections.Fisher.Kevin = was;
    set.time = wasTime;
    SOURCES[0].picks = picksFor(DOC, FID);
  }
  setLevel('off');
  const off = await alerts.refreshAlerts();
  assert.equal(off.count, 0);
  assert.deepEqual(plugin.pending.map((n) => n.id), [7], 'Off cancels every alert of ours');
});

test('no permission: nothing is scheduled and iOS is never asked outside the Settings row', async () => {
  for (const display of ['prompt', 'denied']) {
    const plugin = stubPlugin({ display });
    setLevel('musts');
    wire(plugin);
    const r = await alerts.refreshAlerts();
    assert.equal(used(plugin, 'schedule'), 0, display);
    assert.equal(used(plugin, 'requestPermissions'), 0, `${display}: a launch or a resume never asks`);
    assert.equal(r.permission, display);
    alerts._resetAlerts();
  }
});

test('the Settings row: turning alerts on asks once; a refusal leaves it Off and says where to turn it back on', async () => {
  const saved = [];
  const save = (v) => { saved.push(v); setLevel(v); };
  const refusing = stubPlugin({ display: 'prompt', ask: 'denied' });
  wire(refusing);
  const no = await alerts.chooseAlerts('musts', { save });
  assert.equal(used(refusing, 'requestPermissions'), 1);
  assert.equal(no.level, 'off');
  assert.equal(no.refused, true);
  assert.deepEqual(saved, ['off']);
  assert.match(alerts.alertsLine(no), /Settings › Notifications › Festival/);
  const again = await alerts.chooseAlerts('picks', { save });
  assert.equal(used(refusing, 'requestPermissions'), 1, 'after a refusal iOS will not ask again, so neither do we: the line says the way');
  assert.equal(again.refused, true);
  assert.equal(used(refusing, 'schedule'), 0);
  alerts._resetAlerts();

  saved.length = 0;
  const yes = stubPlugin({ display: 'prompt', ask: 'granted' });
  wire(yes);
  const on = await alerts.chooseAlerts('musts', { save });
  assert.deepEqual(saved, ['musts']);
  assert.equal(on.level, 'musts');
  assert.equal(on.count, 1);
  assert.deepEqual(yes.pending.map((n) => n.title), ['Dog Blood']);
  assert.match(alerts.alertsLine(on), /^1 coming up · next: Dog Blood, Sat Mar 6$/);
  assert.equal(alerts.alertsLine({ level: 'picks', permission: 'granted', count: 0, next: null }), 'Nothing coming up: none of your picks has a set time ahead');
  assert.equal(alerts.alertsLine(null), '15 minutes before each one starts, on this phone');
});

test('a tap on an alert lands on its set; a tap on anything else is left alone', async () => {
  const plugin = stubPlugin();
  const taps = [];
  wire(plugin, { onTap: (t) => taps.push(t) });
  assert.equal(plugin.listener.event, 'localNotificationActionPerformed');
  plugin.listener.fn({ actionId: 'tap', notification: { id: 1, extra: { kind: 'set-alert', fid: FID, artist: 'Dog Blood' } } });
  plugin.listener.fn({ actionId: 'tap', notification: { id: 2, extra: { kind: 'other' } } });
  plugin.listener.fn({ actionId: 'dismiss', notification: { id: 1, extra: { kind: 'set-alert', fid: FID, artist: 'Dog Blood' } } });
  assert.deepEqual(taps, [{ fid: FID, artist: 'Dog Blood' }]);
});

test('a storage getter that throws reads as Off, and the run still finishes', async () => {
  const plugin = stubPlugin({ pending: [{ id: 99, title: 'x', body: 'y', extra: { kind: 'set-alert', sig: 'old' } }] });
  wire(plugin);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw new Error('SecurityError: storage is blocked'); } });
  try {
    const r = await alerts.refreshAlerts();
    assert.equal(r.level, 'off');
    assert.deepEqual(plugin.pending, [], 'Off: what was ours is cancelled');
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => plainStorage });
  }
});

test('what the plugin is handed: a Date, our mark, and the festival as the thread', () => {
  const [a] = alerts.alertsFor(SOURCES, { me: 'Kevin', level: 'musts', now: BEFORE });
  const n = alerts.toNotification(a);
  assert.ok(n.schedule.at instanceof Date);
  assert.equal(n.schedule.at.getTime(), a.at);
  assert.equal(n.threadIdentifier, FID);
  assert.deepEqual(n.extra, { kind: 'set-alert', fid: FID, artist: 'Dog Blood', sig: a.sig });
});

test('the reports switch claims a rough location only where Vercel’s visit count runs: on the web, never in the app', () => {
  assert.doesNotMatch(reportsLine('app'), /location/);
  assert.match(reportsLine('app'), /your name, phone type and what you tap · never notes or crew links/);
  assert.match(reportsLine('fest'), /rough location/);
});
