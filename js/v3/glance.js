// Where to go next, off the app: the Home Screen and lock screen widgets, and
// the card on the lock screen and in the Dynamic Island (2026-12-28). Only in
// the iPhone app; the website never sends any of it.
//
// A widget opens no page and asks no site, and a festival has no signal. So
// the page works out everything ahead of time, from what is already on the
// phone, and hands it to the app, which keeps it where the widgets read it
// (native/README.md, "Widgets and the card"). All the judgement about time is
// here, where the tests reach it; the Swift only draws.
//
// What it sends, to the app's `glance` handler:
//   { glance: { v, tint, sets, moments }, live: { night, first, then } | null }
//   glance: null   nobody here has a name: the widgets go back to "open the app"
//   sets      your picks that aren't over, soonest first (setsAhead)
//   moments   what to show from each moment something changes: a set starts or
//             ends, the next one gets near, the festival's day turns. The
//             widget walks these by itself, for days, with nobody asking.
//   live      the card (liveOf): the next set, and the one it turns to by
//             itself when that starts. iOS redraws a card once, at the time it
//             was given, so two sets is as far as it goes with no signal; each
//             open of the app hands it the next two.
//
// The rules (tests/native-glance.test.mjs):
//   · YOUR picks only, one to must, in every crew this phone has a name in:
//     the same sets, times and fold as the set alerts (alerts.js pickedSets).
//   · Who else is going is the wall's own answer: that crew's people who picked
//     it, in the wall's order, with the letter and the colour their mark has
//     there (aura.js), and the glow is that card's own aura. A set you picked in
//     two crews is the one on screen's: two crews' people are never put
//     together. Never a name, only its letter. Somebody hidden on this phone is
//     on the wall (hidden.js: their picks are the plan) but not on any of this.
//   · Every time is an instant, and every word for one is on the festival's
//     own clock, whatever clock the phone is on.
//   · A guessed start says "~", and a set says "till" only with a printed end.
//   · An app that can't take it isn't sent it: the handler is the app saying
//     it can (an older app has none, and neither has the web).
import { sourcesOf, pickedSets } from './alerts.js';
import { picksFor } from './model.js';
import { festivalClock, zonedInstant, clockLabel, DAY_ROLLOVER_HOUR } from './now.js';
import { weekdayOfIso } from './events.js';
import { colorIndexOf } from './wall.js';
import { PICK_ALPHA, ordered, initialFor } from './aura.js';
import { hexOf, strokeHexOf } from './palette.js';
import { initialOf } from '../util.js';
import { hostKind } from '../errlog.js';

const MIN = 60000;
const HOUR = 60 * MIN;
export const SETS_MAX = 64;          // as many as the alerts keep: more than a weekend of anyone's picks
export const SOON = 90 * MIN;        // from here the widget is a timetable with a NOW line; before it, a list
export const FAR = 36 * HOUR;        // past here it's the festival and its dates, not a set
export const LIVE_FROM = 3 * HOUR;   // the card comes up this long before a set (iOS takes any card down after 8)
const ROWS = 3;
const SOON_MS = 1200;

const plain = (label) => label.replace(/ [AP]M$/, '');
const printedEnd = (act) => typeof act.time === 'string' && / - (?!close)/i.test(act.time) && !act.endApprox;

const strengthOf = (level) => (level >= 4 ? 1 : PICK_ALPHA[level - 1]);

// Everyone on a set, as the wall's card has them (card-facts.js factsFor).
function peopleOn(name, { picks, me, people = {}, hides = null }) {
  return ordered(Object.entries(picks[name] || {})
    .filter(([n, level]) => level >= 1 && people[n] && !people[n].removed && (n === me || !(hides && hides(n))))
    .map(([n, level]) => ({ name: n, level, colorIndex: colorIndexOf(n, people[n]), isYou: n === me })));
}
// The card's glow, a light for each of them. The corners come round again after
// four, under the ones already there, so past eight there is nothing to see.
const LIGHTS = 8;
const auraOf = (people) => people.slice(0, LIGHTS).map((p) => ({ tint: hexOf(p.colorIndex), glow: strengthOf(p.level) }));
// Who else: up to three marks, or two and how many more. Null for nobody. Two
// people with one initial have two letters, as on the wall, unless that is all
// there is of a name.
export const PILLS = 3;
export function friendsOf(people) {
  const others = people.filter((p) => !p.isYou);
  if (!others.length) return null;
  const letterOf = (p) => { const l = initialFor(p, others); return l === initialOf(p.name, 99) ? initialOf(p.name) : l; };
  const shown = others.length > PILLS ? others.slice(0, PILLS - 1) : others;
  return {
    pills: shown.map((p) => ({ letter: letterOf(p), tint: hexOf(p.colorIndex), edge: strokeHexOf(p.colorIndex) })),
    more: others.length - shown.length,
    say: others.length === 1 ? 'is going too' : 'are going too',
  };
}

// Your picks that aren't over, soonest first, a must before a maybe at the same
// minute. One set picked in two crews is one set, at the most you want it.
export function setsAhead(sources, now) {
  const byKey = new Map();
  for (const src of sources || []) {
    const tint = hexOf(colorIndexOf(src.me, (src.people || {})[src.me]));
    for (const { key, at, level, fid, iso, zone, place, act } of pickedSets(src)) {
      const to = Number.isFinite(act.to) && act.to > act.from ? at + (act.to - act.from) * MIN : at + HOUR;
      if (to <= now) continue;
      const known = byKey.get(key);
      if (known) { if (level > known.level) Object.assign(known, { level, tint, glow: strengthOf(level) }); continue; }
      const people = peopleOn(act.name, src);
      const label = clockLabel(act.from);
      const about = act.approx ? '~' : '';
      byKey.set(key, {
        name: act.name, stage: place.place || '', at, to,
        starts: about + plain(label), full: `${weekdayOfIso(iso)} ${about}${label}`,
        ends: printedEnd(act) && Number.isFinite(act.to) ? plain(clockLabel(act.to)) : '',
        tint, glow: strengthOf(level), aura: auraOf(people), friends: friendsOf(people),
        level, fid, night: iso, zone, dropIn: !!place.dropIn,
      });
    }
  }
  return [...byKey.values()].sort((a, b) => a.at - b.at || b.level - a.level || (a.name < b.name ? -1 : 1));
}

// The festivals with a pick of yours and no set times yet, soonest first.
const MONTHS = /\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]+/g;
export const datesLine = ({ dates, location } = {}) => [
  String(dates || '').replace(/\s*\(.*\)\s*$/, '').replace(/,? \d{4}$/, '').replace(MONTHS, '$1'),
  String(location || '').split(',')[0].trim(),
].filter(Boolean).join(' · ');
export function festsAhead(sources, meta = () => null) {
  const out = new Map();
  for (const src of sources || []) {
    if (out.has(src.fid) || pickedSets(src).length) continue;
    const row = { ...src.fest, ...(meta(src.fid) || {}) };
    const starts = zonedInstant(row.startsOn, 12 * 60, src.fest.timezone || null);
    // No last day is written down for most, so one is over on its fourth.
    out.set(src.fid, { name: row.name, line: datesLine(row), at: starts ?? Infinity, until: starts == null ? Infinity : starts + 3 * 24 * HOUR });
  }
  return [...out.values()].sort((a, b) => a.at - b.at);
}

const words = (say) => ({ look: 'words', head: ['', ''], next: -1, rows: [], still: '', say: { top: '', line: '', foot: '', ...say } });

// What the widgets show at `t`:
//   look   'lanes' a timetable with a NOW line · 'list' the next few, in order · 'words'
//   head   the wide one's first line, in two inks. The app says "Next in 23 min"
//          itself, inside the hour before `next`
//   next   which set is counted down to, or -1
//   rows   which sets are drawn, and the small line on each
//   say    the small one and the lock screen: a word over it, the big name, where
//          and when, and what comes after
//   still  the clash, in words
export function momentAt(sets, fests, t, { nameOf = () => null, none = 'No picks ahead' } = {}) {
  // A room open all day (plan.js rule 9) is there when nothing else is, and clashes with nothing.
  const on = sets.filter((s) => s.at <= t && t < s.to).sort((a, b) => b.dropIn - a.dropIn || a.at - b.at);
  const ahead = sets.filter((s) => s.at > t);
  let next = ahead[0] || null;
  const index = (s) => (s ? sets.indexOf(s) : -1);

  if (!on.length && (!next || next.at - t > FAR)) {
    const dated = [...fests.filter((f) => f.until > t), ...(next ? [{ at: next.at, ...nameOf(next.fid) }] : [])]
      .filter((f) => f.name).sort((a, b) => a.at - b.at)[0];
    return words(dated ? { top: 'Your next one', big: dated.name, line: dated.line || '' } : { big: none, line: 'Pick a set and it shows up here.' });
  }

  const isToday = (s) => festivalClock(new Date(t), s.zone).iso === s.night;
  if (on.length && next && !isToday(next)) next = null; // tomorrow's can wait for this one to end
  const today = !!next && isToday(next);
  const same = next ? ahead.filter((s) => s.night === next.night && s.fid === next.fid) : [];
  const shown = [...on.slice(-2), ...same].slice(0, ROWS);
  const lanes = on.length > 0 || next.at - t <= SOON;
  const rows = shown.map((s, i) => {
    if (on.includes(s)) return { set: index(s), say: `${s.stage}, ${s.ends ? `till ${s.ends}` : 'on now'}` };
    const over = lanes ? null : shown.slice(0, i).find((o) => !o.dropIn && o.to > s.at);
    return { set: index(s), say: over ? `${s.stage}, while ${over.name} is on` : s.stage };
  });
  const clash = today ? on.find((o) => !o.dropIn && o.to > next.at) : null;
  const last = on.at(-1);
  return {
    look: lanes ? 'lanes' : 'list',
    head: !next ? ['Last one', 'today'] : today ? ['Next at', next.starts] : ['Next,', next.full],
    next: index(next),
    rows,
    still: clash ? `${clash.name} is still on` : '',
    say: next
      ? { top: 'Next', big: next.name, line: `${today ? next.starts : next.full} · ${next.stage}`, foot: after(next, same, true) || (today ? LAST : '') }
      : { top: 'On now', big: last.name, line: `${last.stage}${last.ends ? `, till ${last.ends}` : ''}`, foot: LAST },
  };
}

// What follows a set on its night: another at the same minute is a choice.
const LAST = 'last one today';
function after(set, night, withTime = false) {
  const then = night[night.indexOf(set) + 1];
  if (!then) return '';
  return `${then.at === set.at ? 'or' : 'then'} ${then.name}${withTime ? `, ${then.at === set.at ? then.stage : then.starts}` : ''}`;
}

// Every moment from now until there is nothing left to say, each different from
// the one before it.
export function momentsOf(sets, fests, now, about = {}) {
  const edges = new Set(fests.map((f) => f.until).filter(Number.isFinite));
  for (const s of sets) {
    for (const t of [s.at - FAR, s.at - SOON, s.at, s.to, zonedInstant(s.night, DAY_ROLLOVER_HOUR * 60, s.zone)]) edges.add(t);
  }
  const out = [];
  let was = '';
  for (const t of [now, ...[...edges].filter((e) => e > now).sort((a, b) => a - b)]) {
    const m = momentAt(sets, fests, t, about);
    const is = JSON.stringify(m);
    if (is !== was) out.push({ from: out.length ? t : 0, ...m });
    was = is;
  }
  return out;
}

// A name for the space left of an iPhone's camera, about ten letters: its first
// words, without a "The".
export function shortOf(name) {
  const words = name.replace(/^the (?=\S)/i, '').split(/\s+/);
  let short = words.shift();
  while (words.length && `${short} ${words[0]}`.length <= 10) short += ` ${words.shift()}`;
  return short.replace(/ (?:b2b|x|vs\.?)$/i, '').replace(/[,&+]$/, '');
}

// The card: the next set, and the one after it. Null until it's near.
export function liveOf(sets, now) {
  const ahead = sets.filter((s) => s.at > now);
  const [first] = ahead;
  if (!first || first.at - now > LIVE_FROM) return null;
  const night = ahead.filter((s) => s.night === first.night && s.fid === first.fid);
  const then = night.find((s) => s.at > first.at);
  const card = (s) => ({ ...sent(s), short: shortOf(s.name), after: after(s, night) || LAST });
  return { night: `${first.fid} ${first.night}`, first: card(first), ...(then ? { then: card(then) } : {}) };
}

// `tint` and `glow`, yours alone, are what an app from before `aura` draws with.
const sent = ({ name, stage, at, to, starts, ends, tint, glow, aura, friends }) => ({ name, stage, at, to, starts, ends, tint, glow, aura, ...(friends ? { friends } : {}) });

// Everything the app is told, for these crews' picks at this moment.
export function glanceOf(crews, sources, now, { meta = () => null } = {}) {
  const mine = (crews || []).filter((c) => c && c.me && c.doc && !((c.doc.people || {})[c.me] || {}).removed);
  if (!mine.length) return { glance: null, live: null };
  const all = setsAhead(sources, now);
  const sets = all.slice(0, SETS_MAX);
  const fests = festsAhead(sources, meta);
  const files = new Map((sources || []).map((s) => [s.fid, s.fest]));
  const nameOf = (fid) => { const row = { ...files.get(fid), ...(meta(fid) || {}) }; return { name: row.name, line: datesLine(row) }; };
  const picked = mine.some(({ doc, me }) => Object.keys(doc.festivals || {})
    .some((fid) => Object.values(picksFor(doc, fid)).some((by) => (by[me] || 0) > 0)));
  let moments = momentsOf(sets, fests, now, { nameOf, none: picked ? 'No picks ahead' : 'Nothing picked yet' });
  // More picks than are sent: near the end of them this would say "last one"
  // of one that isn't, so it stops short, and any open sends the next ones.
  if (all.length > sets.length) {
    const end = sets.at(-ROWS - 1).at;
    moments = [...moments.filter((m) => m.from < end), { from: end, ...words({ big: 'More picks inside', line: 'Open Festival and they’re here too.' }) }];
  }
  const [{ doc, me }] = mine;
  return {
    glance: { v: 1, tint: hexOf(colorIndexOf(me, (doc.people || {})[me])), sets: sets.map(sent), moments },
    live: liveOf(sets, now),
  };
}

// ---- the running app -------------------------------------------------------------
// The app's handler, or null: on the web, in an app from before the widgets, or
// on an iPhone too old for them (the app only adds the handler where they work).
export function glanceDoor(root = globalThis) {
  if (hostKind() !== 'app') return null;
  try {
    const door = root.webkit && root.webkit.messageHandlers && root.webkit.messageHandlers.glance;
    return door && typeof door.postMessage === 'function' ? door : null;
  } catch { return null; }
}

let wiring = null;
let timer = null;
let running = null;
let again = false;

async function runOnce() {
  const { door, crews, festOf, folded, meta } = wiring;
  const here = crews() || [];
  const now = Date.now();
  const sources = await sourcesOf(here, 'picks', festOf, { folded, meta, now });
  if (wiring) door.postMessage(glanceOf(here, sources, now, { meta }));
}

// Tell the app now (one at a time: a call while one runs makes one more after).
export function refreshGlance() {
  if (!wiring) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do { again = false; await runOnce(); } while (again && wiring);
    } catch (e) {
      console.warn('widgets:', e);
    } finally { running = null; }
  })();
  return running;
}

// Soon: many picks in a row make one telling.
export function glanceSoon() {
  if (!wiring) return;
  clearTimeout(timer);
  timer = setTimeout(() => { timer = null; refreshGlance(); }, SOON_MS);
}

// Wired once, with what the set alerts are wired with (alerts.js startAlerts).
export function startGlance(opts, root = globalThis) {
  if (wiring) { glanceSoon(); return true; }
  const door = glanceDoor(root);
  if (!door) return false;
  wiring = { door, folded: () => [], meta: () => null, ...opts };
  try {
    root.document.addEventListener('visibilitychange', () => {
      // On the way out too, and at once: the phone is about to be in a pocket,
      // and a pick made a second ago has to be on it.
      if (root.document.visibilityState === 'visible') glanceSoon();
      else { clearTimeout(timer); timer = null; refreshGlance(); }
    });
  } catch { /* no document: the next change tells it */ }
  glanceSoon();
  return true;
}

// For the tests: forget the wiring.
export function _resetGlance() { clearTimeout(timer); timer = null; wiring = null; running = null; again = false; }
