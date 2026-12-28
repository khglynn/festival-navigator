// Set alerts (the iOS app's first native piece, 2026-12-18): a notification on
// the phone 15 minutes before a set you picked starts. Only inside the app
// (errlog.js hostKind() === 'app', with Capacitor's Local Notifications
// plugin present); the website never shows or schedules anything.
//
// Local notifications are scheduled on the phone, by the phone: no server, no
// push certificate, no network call, nothing sent anywhere. What an alert
// needs is already on the phone — the crew doc and the festival files.
//
// The rules (tests/native-alerts.test.mjs pins each one):
//   · YOUR picks only, never the crew's: in each crew, the name this phone
//     has there (crew.js me). "Musts" is level 4; "All my picks" is 1 and up.
//   · Every crew this phone has a name in, and every festival of each where
//     you have such a pick, not only what is on screen: looking at a
//     friend's crew as a guest, switching crews, or looking ahead to next
//     month's festival must not silence this weekend's alerts. The crew on
//     screen counts as it stands (unsent picks too); each other crew from
//     this phone's saved copy plus its unsent picks. A crew where this
//     phone has no name adds nothing and takes nothing away. One set picked
//     in two crews is one alert.
//   · What the show menu hides, the alerts skip: the fold (filters.js
//     loadFolded) is read exactly as Our plan reads it, so at a two-weekend
//     festival the weekend you hid (the one you are not at) buzzes nothing.
//   · The times are the wall's own: Our plan's places (plan.js placesOf),
//     so the start is the one the card shows, and its night's date and the
//     festival's `timezone` make it an instant (now.js zonedInstant). No
//     second time parser.
//   · A festival that is over is skipped without reading its file (the
//     catalog says archived, or its last day is behind us), and a
//     festival's alerts are rebuilt only when its file, your picks there or
//     its fold changed: a file is replaced, never edited (festivals.js,
//     app.js), so the file object itself is the cache's key.
//   · A set has to say when it starts. An act on a bill with no time of its
//     own (a room that only prints doors) gets no alert; a guessed start
//     (`approx`, an afters run) gets one, saying "~" as its card does.
//   · A cancelled act is no place, so it gets none. Clashing picks each get
//     their own. Nothing is ever scheduled in the past, nor for a set that
//     starts in under 15 minutes (you are already in the app).
//   · iOS keeps at most 64 pending local notifications: the soonest 64 are
//     scheduled, and each open or resume rolls the window forward.
//   · Asking iOS for permission happens only when the person turns alerts on
//     in Settings, never at launch: nothing here calls schedule() unless
//     permission is already granted (the plugin's schedule() would ask).
//
// When it reschedules: whenever the app's view context is refreshed (a pick,
// a friend's pick, a festival file that changed, a crew switch — app.js
// refreshCtx), on every return to the app, and when the setting changes.
// Debounced, and a reschedule only touches what changed.
import { placesOf } from './plan.js';
import { zonedInstant, clockLabel } from './now.js';
import { picksFor } from './model.js';
import { hostKind, SETTINGS_KEY } from '../errlog.js';
import { loadJSON } from '../util.js';

export const LEAD_MIN = 15;
export const PENDING_MAX = 64; // iOS's own limit on pending local notifications
export const LEVELS = ['off', 'musts', 'picks'];
const FLOOR = { musts: 4, picks: 1 };
const KIND = 'set-alert'; // marks our notifications in extra, so a reschedule only ever touches its own
const SOON_MS = 1200;

// The level this phone chose (appSettings().alerts); anything else is off.
export function alertLevel(settings) {
  const v = settings && settings.alerts;
  return LEVELS.includes(v) ? v : 'off';
}

// A stable 31-bit id for an alert's key (FNV-1a): the same set gets the same
// id on every reschedule, so one that has not changed is left alone.
export function alertId(key) {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0) % 0x7fffffff || 1;
}

// One festival's sets for one person, every one whatever the clock, soonest
// first: what the alerts are made from, and the widgets too (glance.js).
// Built from the shown places only (the fold), and kept per file object (a
// changed file is a new object) and per what it was built from: the names you
// picked at this level or above, how much, and the fold. A refresh that
// changed nothing here rebuilds nothing.
//   Each: { key, at (ms), level, fid, iso, zone, place, act }: `place` and
//   `act` as plan.js placesOf has them.
const built = new WeakMap(); // fest -> Map(signature -> sets)
const BUILT_MAX = 8; // signatures kept per file: a few crews and levels, never a pile
export function pickedSets({ fid, fest, picks, me, folded = [] }, floor = FLOOR.picks) {
  const mine = Object.keys(picks).map((n) => [n, (picks[n] || {})[me] || 0]).filter(([, level]) => level >= floor)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const sig = JSON.stringify([fid, folded, mine]);
  let memo = built.get(fest);
  if (!memo) { memo = new Map(); built.set(fest, memo); }
  if (memo.has(sig)) return memo.get(sig);
  const list = [];
  if (mine.length) {
    const picked = new Map(mine);
    const zone = fest.timezone || null;
    for (const place of placesOf(fest, folded)) {
      if (place.shown === false) continue; // the show menu hides it: the weekend or room you are not at
      if (!place.iso) continue; // a night the file gives no date: no instant to name
      for (const act of place.acts) {
        if (!picked.has(act.name)) continue;
        if (!act.time || !Number.isFinite(act.from)) continue; // on the bill, time unknown
        const at = zonedInstant(place.iso, act.from, zone);
        if (at == null) continue;
        list.push({ key: `${fid}|${place.id}|${act.name}|${act.from}`, at, level: picked.get(act.name), fid, iso: place.iso, zone, place, act });
      }
    }
    list.sort((a, b) => a.at - b.at);
  }
  if (memo.size >= BUILT_MAX) memo.delete(memo.keys().next().value);
  memo.set(sig, list);
  return list;
}

const alertOf = ({ key, at, fid, zone, place, act }, lead) => ({
  key, at: at - lead * 60000, title: act.name, body: `${place.place} at ${act.approx ? '~' : ''}${clockLabel(act.from)}`, fid, artist: act.name, zone,
});

// The alerts these picks call for, soonest first, at most `max`.
//   sources: [{ fid, fest, picks, me?, folded? }] — picks as model.picksFor
//     gives them; `me` this phone's name in that source's crew (else the
//     option's); `folded` the show menu's fold for that festival
//   me: this phone's name; level: 'musts' | 'picks' (else none)
//   now: ms since the epoch
// Each alert: { id, key, at (ms), title, body, fid, artist, zone, sig }.
export function alertsFor(sources, { me, level, now, lead = LEAD_MIN, max = PENDING_MAX } = {}) {
  const floor = FLOOR[level];
  if (!floor || !Number.isFinite(now)) return [];
  const out = [];
  const seen = new Set();
  for (const src of sources || []) {
    const who = src && (src.me || me);
    if (!who || !src.fest || !src.picks) continue;
    const folded = Array.isArray(src.folded) ? src.folded : [];
    for (const set of pickedSets({ ...src, me: who, folded }, floor)) {
      const a = alertOf(set, lead);
      if (a.at <= now || seen.has(a.key)) continue; // gone by, or the same set from another crew
      seen.add(a.key);
      out.push(a);
    }
  }
  out.sort((a, b) => a.at - b.at || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0) || (a.key < b.key ? -1 : 1));
  const ids = new Set();
  return out.slice(0, max).map((a) => {
    let id = alertId(a.key);
    while (ids.has(id)) id = (id % 0x7ffffffe) + 1; // two keys on one id: the later one steps aside
    ids.add(id);
    return { ...a, id, sig: `${a.at}|${a.title}|${a.body}` };
  });
}

// What the plugin is handed. `at` is a real Date: WebKit carries a Date
// across the bridge as an NSDate, which is what the iOS plugin reads.
export function toNotification(a) {
  return {
    id: a.id,
    title: a.title,
    body: a.body,
    schedule: { at: new Date(a.at), allowWhileIdle: true },
    threadIdentifier: a.fid,
    extra: { kind: KIND, fid: a.fid, artist: a.artist, sig: a.sig },
  };
}

// Bring what iOS has pending in line with `desired`: cancel ours that are no
// longer wanted or have changed, schedule what is missing, leave the rest.
// Never schedules without permission (the caller checks it).
export async function reconcile(plugin, desired) {
  const got = await plugin.getPending();
  const pending = (got && Array.isArray(got.notifications) ? got.notifications : [])
    .filter((n) => n && n.extra && n.extra.kind === KIND);
  const want = new Map(desired.map((a) => [a.id, a]));
  const stale = pending.filter((n) => { const a = want.get(n.id); return !a || n.extra.sig !== a.sig; });
  const kept = new Set(pending.filter((n) => !stale.includes(n)).map((n) => n.id));
  if (stale.length) await plugin.cancel({ notifications: stale.map((n) => ({ id: n.id })) });
  const add = desired.filter((a) => !kept.has(a.id));
  if (add.length) await plugin.schedule({ notifications: add.map(toNotification) });
  return { kept: kept.size, cancelled: stale.length, scheduled: add.length };
}

// The plugin, or null: on the web, in a browser, or in an app build without
// it. Read off Capacitor's own bridge object (the app has no bundler; the
// native side puts every plugin's methods on window.Capacitor.Plugins).
export function alertPlugin(root = globalThis) {
  if (hostKind() !== 'app') return null;
  try {
    const p = root.Capacitor && root.Capacitor.Plugins && root.Capacitor.Plugins.LocalNotifications;
    return p && typeof p.schedule === 'function' && typeof p.getPending === 'function' ? p : null;
  } catch { return null; }
}

// 'granted' | 'denied' | 'prompt', or null when it cannot be read.
export async function permissionOf(plugin) {
  try {
    const r = await plugin.checkPermissions();
    const d = r && r.display;
    return d === 'granted' || d === 'denied' ? d : 'prompt';
  } catch { return null; }
}

// Ask iOS, once, at the moment the person turns alerts on. iOS shows its
// prompt only the first time; after a refusal it answers 'denied' at once,
// and the way back is the Settings app (the row says so).
export async function askPermission(plugin) {
  try {
    const r = await plugin.requestPermissions();
    return r && r.display === 'granted' ? 'granted' : 'denied';
  } catch { return 'denied'; }
}

// ---- the running app -------------------------------------------------------------
// startAlerts wires this once (app.js, after the first wall is drawn). The
// app hands in how to read the crew, the name and the festivals, so this
// module keeps no copy of any of them.
let wiring = null;
let timer = null;
let running = null;
let again = false;
let lastRun = null; // { level, permission, count, next } — what the Settings row reports

const settingsNow = () => loadJSON(SETTINGS_KEY, {});

// Whether the catalog says a festival is over, so its file need not be read:
// archived, or its last day (`endsOn`, a city season's) two days behind the
// phone's clock — two, so no zone and no set after midnight is cut short. A
// festival the catalog does not know, or still calls upcoming, is read: its
// alerts, once built, are all behind now, and cost nothing after that.
const DAY_MS = 86400000;
export function catalogSaysOver(row, now) {
  if (!row || typeof row !== 'object') return false;
  if (row.status === 'archived') return true;
  if (typeof row.endsOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.endsOn) || !Number.isFinite(now)) return false;
  return row.endsOn < new Date(now - 2 * DAY_MS).toISOString().slice(0, 10);
}

// The festivals with a pick of yours at this level, across every crew this
// phone has a name in, with their files: the one this page loaded, else this
// phone's copy.
//   crews: [{ doc, me, hides? }] — a crew with no `me` (a guest view) adds
//     nothing; `hides(name)`: whether this phone hides them there (glance.js)
//   festOf: async fid => fest | null; folded: fid => keys; meta: fid => catalog row
export async function sourcesOf(crews, level, festOf, { folded = () => [], meta = () => null, now = Date.now() } = {}) {
  const floor = FLOOR[level];
  if (!floor) return [];
  const out = [];
  const files = new Map(); // fid -> fest | null: one read per festival, however many crews share it
  for (const { doc, me, hides = null } of crews || []) {
    if (!me || !doc || !doc.festivals) continue;
    const person = doc.people && doc.people[me];
    if (person && person.removed) continue; // a name this crew has removed picks nothing
    for (const fid of Object.keys(doc.festivals)) {
      const picks = picksFor(doc, fid);
      if (!Object.values(picks).some((by) => (by[me] || 0) >= floor)) continue;
      let row = null;
      try { row = meta(fid); } catch { row = null; }
      if (catalogSaysOver(row, now)) continue;
      if (!files.has(fid)) {
        let fest = null;
        try { fest = await festOf(fid); } catch { fest = null; }
        files.set(fid, fest || null);
      }
      const fest = files.get(fid);
      if (!fest) continue;
      let fold = [];
      try { fold = folded(fid); } catch { fold = []; }
      out.push({ fid, fest, picks, me, people: doc.people || {}, hides, folded: Array.isArray(fold) ? fold : [] });
    }
  }
  return out;
}

async function runOnce() {
  const w = wiring;
  if (!w) return null;
  const level = alertLevel(settingsNow());
  const permission = await permissionOf(w.plugin);
  let desired = [];
  if (level !== 'off' && permission === 'granted') {
    const now = Date.now();
    let crews = [];
    try { crews = w.crews() || []; } catch (e) { crews = []; console.warn('set alerts: crews', e); }
    const sources = await sourcesOf(crews, level, w.festOf, { folded: w.folded, meta: w.meta, now });
    desired = alertsFor(sources, { level, now });
  }
  // Off, or no permission: nothing of ours stays pending (a cancel never asks).
  await reconcile(w.plugin, desired);
  lastRun = { level, permission, count: desired.length, next: desired[0] || null };
  return lastRun;
}

// Reschedule now (serialized: a call while one runs makes one more run after).
export function refreshAlerts() {
  if (!wiring) return Promise.resolve(null);
  if (running) { again = true; return running; }
  running = (async () => {
    let r = null;
    try {
      do { again = false; r = await runOnce(); } while (again);
    } catch (e) {
      console.warn('set alerts:', e);
    } finally { running = null; }
    return r;
  })();
  return running;
}

// Reschedule soon: many changes in a row (a run of picks) make one pass.
export function alertsSoon() {
  if (!wiring) return;
  clearTimeout(timer);
  timer = setTimeout(() => { timer = null; refreshAlerts(); }, SOON_MS);
}

// The Settings row's choice. Turning alerts on asks iOS for permission if it
// never has; a refusal (now or earlier) leaves the setting Off, and the row
// says where to turn notifications back on — once, there, never a nag.
// `save(level)` writes the device setting (settings.js owns appSettings).
// Returns { level, permission, count, next } as lastAlerts() does, plus
// `refused: true` when permission is what stopped it.
export async function chooseAlerts(level, { save }) {
  const plugin = wiring ? wiring.plugin : alertPlugin();
  const want = LEVELS.includes(level) ? level : 'off';
  if (!plugin) return { level: 'off', permission: null, count: 0, next: null };
  if (want !== 'off') {
    let permission = await permissionOf(plugin);
    if (permission !== 'granted' && permission !== 'denied') permission = await askPermission(plugin);
    if (permission !== 'granted') {
      save('off');
      await refreshAlerts();
      return { level: 'off', permission: 'denied', count: 0, next: null, refused: true };
    }
  }
  save(want);
  return (await refreshAlerts()) || { level: want, permission: null, count: 0, next: null };
}

export function lastAlerts() { return lastRun; }

// What the Settings row's second line says, from chooseAlerts / lastAlerts.
const NOTE = '15 minutes before each one starts, on this phone';
export function alertsLine(r, lead = LEAD_MIN) {
  if (!r) return NOTE;
  if (r.permission === 'denied') return 'Notifications are off for Festival on this iPhone. Turn them on in Settings › Notifications › Festival.';
  if (r.level === 'off') return NOTE;
  if (!r.count) return `Nothing coming up: none of your ${r.level === 'musts' ? 'musts' : 'picks'} has a set time ahead`;
  const n = r.next;
  let day = '';
  try {
    day = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: n.zone || undefined })
      .format(new Date(n.at + lead * 60000)).replace(',', '');
  } catch { day = ''; }
  return `${r.count} coming up · next: ${n.title}${day ? `, ${day}` : ''}`;
}
export function alertsHere() { return !!(wiring || alertPlugin()); }

// { crews: () => [{ doc, me }] (every crew this phone has a name in),
//   festOf: async fid => fest, folded: fid => the show menu's fold,
//   meta: fid => catalog row, onTap: ({ fid, artist }) => void }.
// A no-op off the app, and wired once.
export function startAlerts(opts, root = globalThis) {
  if (wiring) { alertsSoon(); return true; }
  const plugin = alertPlugin(root);
  if (!plugin) return false;
  wiring = { plugin, ...opts };
  // A tap on an alert opens the app (iOS does that); this lands on the set.
  // The plugin holds a tap that launched the app until this listener asks.
  try {
    const p = plugin.addListener('localNotificationActionPerformed', (e) => {
      const n = e && e.notification;
      const x = n && n.extra;
      if (!x || x.kind !== KIND || (e.actionId && e.actionId !== 'tap')) return;
      try { if (wiring.onTap) wiring.onTap({ fid: x.fid, artist: x.artist }); } catch (err) { console.warn('set alert tap:', err); }
    });
    if (p && typeof p.then === 'function') p.then(null, () => {});
  } catch { /* no tap landing; the alert still opens the app */ }
  try {
    root.document.addEventListener('visibilitychange', () => {
      if (root.document.visibilityState === 'visible') alertsSoon();
    });
  } catch { /* no document: the next change reschedules */ }
  alertsSoon();
  return true;
}

// For the tests: forget the wiring.
export function _resetAlerts() { clearTimeout(timer); timer = null; wiring = null; running = null; again = false; lastRun = null; }
