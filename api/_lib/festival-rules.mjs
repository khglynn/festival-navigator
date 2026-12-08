// The festival-document rules, as a pure module — the SINGLE source of truth
// consumed by BOTH scripts/validate-festivals.mjs (CI) and api/festival-add.js
// (LLM-researched candidates). If a rule changes, it changes here once.
import { timeToMinutes, computeDayArtists } from '../../js/time.js';
import { parseEventTime, shortDate, LAYOUTS, BY_TIME, showsOnItsOwn } from '../../js/v3/events.js';
import { safeKey, FORBIDDEN_KEYS } from './crew-shared.mjs';

export const SLUG_RE = /^[a-z0-9-]{1,64}$/;
export const ACCENT_RE = /^\d{1,3}, \d{1,3}, \d{1,3}$/;
export const STATUSES = ['lineup', 'scheduled', 'archived'];
// A city season (2026-09-25, claude-plans/2026-09-25-season-v0/PLAN.md) is a
// festival-shaped file with no grid: every show is a dated section entry
// (`day` = its month, `date`, `venue`), and the wall draws each month as a
// lineup of cards sorted by date. A festival omits `kind`.
export const KINDS = ['season'];
// A clock time: 1–12 hours, 00–59 minutes. "13:00 PM" and "99:59 PM" used to
// pass the old \d{1,2} shape and parse into nonsense minutes (Codex gate,
// 2026-08-27).
const CLOCK = '(1[0-2]|0?[1-9])(:[0-5][0-9])? (AM|PM)';
export const TIME_RE = new RegExp(`^${CLOCK}( - (${CLOCK}|Close))?$`, 'i');

// ---------------------------------------------------------------------------
// Structured event fields (MODEL-V3 §1 and §5, added 2026-09-01).
//
// An artists[] EVENT entry (an afters or Folsom show) has always carried its
// room as a single string: `stage: "Sun · The Midway"`, which js/v3/wall.js
// splits on ' · ' to draw the card's sub-label. Phase 1 of the events build
// adds the split out as data — `night` + `venue` — so the day-first renderer
// can group by night and column by venue without re-parsing prose.
//
// That makes the pair a DENORMALIZATION, and the rule with teeth is therefore
// not "are they well-formed" but "do they still agree with `stage`". While
// both exist, drift is the whole risk: `stage` is what ships today, the pair
// is what phase 2 reads, and a file where they disagree renders one thing and
// plans another. Disagreement is an ERROR.
//
// `night` is checked against the weekday vocabulary, not against the fest's
// own days: a fest's event nights routinely fall OUTSIDE its grid (Portola
// plays Sat–Sun and its afters run Thu–Sun), and the only machine-readable
// day set — dayMeta — covers grid days only. A section's dates live in free
// text ("Sep 24-27"), which is not something to parse into a rule. The
// vocabulary check still catches what matters: phase 2 derives the day tabs
// from the union of grid days and event nights, so "Sunday" or "sun" where
// "Sun" belongs would mint a phantom tab.
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// doors/close are a single point on the clock, never a range.
const CLOCK_RE = new RegExp(`^${CLOCK}$`, 'i');
// A real calendar date, not just the shape of one: 2026-13-01 and 2026-09-31
// both pass a regex and name no day. Used by a section entry's `date` and by
// dayMeta's iso/isos.
const realDate = (s) => typeof s === 'string' && /^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(s)
  && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime())
  && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
// How a day label splits into the days it renders as ("Afters & Folsom").
const SPLIT_DAY = /\s*[&+/]\s*|\s+and\s+/i;
const dayParts = (day) => String(day).split(SPLIT_DAY).map((s) => s.trim()).filter(Boolean);
const startOf = (t) => String(t).split(' - ')[0];
// An event runs on the festival-day clock the wall draws it on (events.js:
// 9 AM starts the day, anything earlier is after midnight) — so a daytime
// room reads as daytime, and 2 AM still reads as later than 10 PM.
const eventMin = (t) => parseEventTime(t).startMin;

function checkEventFields(fest, err, warn) {
  const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const artists = Array.isArray(fest.artists) ? fest.artists : [];
  const venueMap = plain(fest.venues) ? fest.venues : null;
  // Runs are grouped by the room they happen in: one day, one night, one
  // venue. Nothing in the file declares a run — the grouping IS the run.
  const runs = new Map();
  // …and EVERY timed event set in a room, numbered or not, so a room that has
  // more than one show and no running order can be told about it (below).
  const rooms = new Map();
  // How many shows each room holds at all, timed or not.
  const acts = new Map();
  // A room is a venue on a night — a weekday (Portola's Afters) or a DATE
  // (ACL's Late nights, keyed by the date since 2026-09-29: before, a dated
  // room had no key and every run check below skipped it, LEDGER follow-up
  // 21). An entry that says both is refused above; the date wins here so it
  // still lands in one room.
  const roomKey = (a) => {
    const bits = typeof a.stage === 'string' && a.stage.includes(' · ') ? a.stage.split(' · ') : null;
    const night = realDate(a.date) ? a.date
      : WEEKDAYS.includes(a.night) ? a.night
        : bits && WEEKDAYS.includes(bits[0].trim()) ? bits[0].trim() : null;
    const venue = typeof a.venue === 'string' && a.venue.trim() ? a.venue.trim()
      : bits ? bits.slice(1).join(' · ').trim() : '';
    return night && venue ? `${a.day || ''}|${night}|${venue}` : null;
  };

  // MODEL-V4 §6 — where a section's cards go.
  //
  // A SECTION is an artists[].day label that is not one of the grid's days:
  // Portola's AFTERS and FOLSOM, ACL's LATE NIGHTS. A section sits in one of
  // two places, and its entries say which with exactly one field:
  //   `night`  a weekday — the section plays that night and joins the day tabs
  //   `date`   an ISO date — the section becomes its own tab, ruled by date
  // Both is two answers to one question. Neither is none, and a card with no
  // day is a card the wall drops without saying so. `venue` on top of that:
  // the section renders as a stack under the room it happens in.
  //
  // The pre-V4 `stage: "Thu · Regency Ballroom"` string answers both questions
  // on its own and still does — files written before the pair existed are
  // still files. The structured fields win where both are present, and the
  // drift check below keeps the two from ever saying different things.
  //
  // A festival with no grid has no sections: every day label on a lineup wall
  // is a lineup day, and none of this applies. A combined label counts as a
  // grid billing the moment one of its parts is a grid day ("Saturday &
  // Sunday"), so only a label with no grid day anywhere in it is a section —
  // erring toward the side that never fails a real billing.
  const gridDays = new Set(Object.keys(plain(fest.days) ? fest.days : {}).map((d) => d.toLowerCase()));
  const isSectionEntry = (a) => gridDays.size > 0
    && typeof a.day === 'string' && a.day.trim()
    && !dayParts(a.day).some((p) => gridDays.has(p.toLowerCase()));
  // section label -> the axes its entries claim. A section that sits on the
  // day tabs AND on its own tab is half a wall in each place.
  const sectionAxis = new Map();
  // A by-time section (checkLayouts) draws no rooms: its parties line up by
  // the clock, each its own show (events.js showsOnItsOwn — how the validator
  // knows is the section's own `dayMeta.layout`), so two parties in one venue
  // on one night are two parties, not a run missing its order.

  artists.forEach((a, i) => {
    if (!plain(a)) return;
    const at = `artists[${i}] (${safeKey(a.name)})`;
    const bits = typeof a.stage === 'string' && a.stage.includes(' · ') ? a.stage.split(' · ') : null;
    // A cancelled show is in the room and plays no part in it (events.js
    // venueGroupsOf): it is not an act of the run, a timed set of the room,
    // or a member the order has to account for.
    const rk = a.cancelled === undefined ? roomKey(a) : null;
    if (rk) acts.set(rk, (acts.get(rk) || 0) + 1);

    if (a.date !== undefined && !realDate(a.date)) err(`${at}: date must be a real YYYY-MM-DD date (got ${JSON.stringify(safeKey(a.date))})`);
    if (isSectionEntry(a)) {
      const onANight = a.night !== undefined || !!(bits && WEEKDAYS.includes(bits[0].trim()));
      const onADate = a.date !== undefined;
      if (onANight && onADate) err(`${at}: night and date — a section entry says one or the other: night puts it on that day's tab, date gives its section a tab of its own`);
      else if (!onANight && !onADate) err(`${at}: a section entry needs night (${WEEKDAYS.join('|')}) or date (YYYY-MM-DD) — without one there is no day to put the card on`);
      const room = typeof a.venue === 'string' && a.venue.trim() ? a.venue.trim()
        : bits ? bits.slice(1).join(' · ').trim() : '';
      if (!room) err(`${at}: a section entry needs venue — the wall stacks its cards under the room they happen in`);
      const axis = onADate ? 'date' : onANight ? 'night' : null;
      if (axis) for (const part of dayParts(a.day)) {
        if (!sectionAxis.has(part)) sectionAxis.set(part, new Set());
        sectionAxis.get(part).add(axis);
      }
    }

    if (a.night !== undefined) {
      if (!WEEKDAYS.includes(a.night)) err(`${at}: night must be one of ${WEEKDAYS.join('|')} (got ${JSON.stringify(safeKey(a.night))})`);
      else if (bits && bits[0].trim() !== a.night) err(`${at}: night ${JSON.stringify(a.night)} disagrees with stage ${JSON.stringify(safeKey(a.stage))} — the renderer still reads stage, so the two must say the same thing`);
    }
    if (a.venue !== undefined) {
      if (typeof a.venue !== 'string' || !a.venue.trim()) err(`${at}: venue must be a non-empty string`);
      else if (a.venue.length > 80) err(`${at}: venue over 80 chars`);
      else {
        if (bits && bits.slice(1).join(' · ').trim() !== a.venue) err(`${at}: venue ${JSON.stringify(safeKey(a.venue))} disagrees with stage ${JSON.stringify(safeKey(a.stage))} — the renderer still reads stage, so the two must say the same thing`);
        // venues{} holds a map link per room, and the zoom's place line opens
        // it. A room that is missing simply has nothing to tap — the card is
        // fine — so this is a warning, the same weight as a lineup artist
        // with no set yet. Nobody needs directions to a cancelled set.
        if (venueMap && a.cancelled === undefined && !Object.prototype.hasOwnProperty.call(venueMap, a.venue)) warn(`${at}: venue ${JSON.stringify(safeKey(a.venue))} has no entry in venues{} — its place line will not open a map`);
      }
    }

    // The part of town (v94): a by-time card says its own place under its
    // time — "Public Works · Mission" — because no room head says it for it.
    if (a.area !== undefined && (typeof a.area !== 'string' || !a.area.trim() || a.area.length > 40)) err(`${at}: area must be a short non-empty string (the neighbourhood, at most 40 chars)`);

    for (const k of ['approx', 'closeApprox']) {
      if (a[k] !== undefined && typeof a[k] !== 'boolean') err(`${at}: ${k} must be true or false`);
    }
    // `approx` says THIS SET'S TIME is our guess, so it needs a time to
    // qualify; `closeApprox` says the CLOSE is (they are separate because
    // Portola's doors are sourced and its close is not).
    if (a.approx === true && !a.time) err(`${at}: approx marks a guessed set time but the entry has no time`);
    if (a.closeApprox !== undefined && a.close === undefined) err(`${at}: closeApprox qualifies close, which is missing`);

    let doorsMin = null;
    let closeMin = null;
    for (const [k, set] of [['doors', (v) => { doorsMin = v; }], ['close', (v) => { closeMin = v; }]]) {
      if (a[k] === undefined) continue;
      if (typeof a[k] !== 'string' || !CLOCK_RE.test(a[k])) { err(`${at}: ${k} must be a single clock time like "10 PM" (got ${JSON.stringify(safeKey(a[k]))})`); continue; }
      set(eventMin(a[k]));
    }
    if (doorsMin !== null && closeMin !== null && closeMin <= doorsMin) err(`${at}: close ${JSON.stringify(a.close)} is not after doors ${JSON.stringify(a.doors)}`);
    // A set outside the room's own window is a data-entry slip, and a guessed
    // time landing there is the slip this shape exists to prevent.
    if (doorsMin !== null && closeMin !== null && typeof a.time === 'string' && TIME_RE.test(a.time)) {
      const t = eventMin(a.time);
      if (t < doorsMin || t > closeMin) err(`${at}: set time ${JSON.stringify(safeKey(a.time))} falls outside doors ${JSON.stringify(a.doors)} – close ${JSON.stringify(a.close)}`);
    }

    if (typeof a.time === 'string' && TIME_RE.test(a.time)) {
      if (rk) {
        if (!rooms.has(rk)) rooms.set(rk, []);
        rooms.get(rk).push(a);
      }
    }

    if (a.order !== undefined) {
      const o = a.order;
      if (!plain(o)) { err(`${at}: order must be an object { seq, of, source, confirmed }`); return; }
      const int = (v) => Number.isInteger(v);
      if (!int(o.of) || o.of < 2) err(`${at}: order.of must be a whole number of 2 or more (a run of one is not a run)`);
      if (!int(o.seq) || o.seq < 1 || (int(o.of) && o.seq > o.of)) err(`${at}: order.seq must be a whole number from 1 to ${int(o.of) ? o.of : 'of'} (got ${JSON.stringify(safeKey(o.seq))})`);
      // The order is a DOOR the zoom opens — it has to go somewhere real, and
      // over https, since the app is served over it.
      if (typeof o.source !== 'string' || !/^https:\/\/[^\s]+$/.test(o.source)) err(`${at}: order.source must be an https URL — the order line is a door to where the order came from`);
      if (typeof o.confirmed !== 'boolean') err(`${at}: order.confirmed must be true or false — whether the venue has posted this order, or it is still our read`);
      if (int(o.seq) && int(o.of) && rk) {
        if (!runs.has(rk)) runs.set(rk, []);
        runs.get(rk).push({ a, o, at });
      }
    }
  });

  for (const [label, axes] of sectionAxis) {
    if (axes.size > 1) err(`${safeKey(label)}: some entries say night and some say date — one section sits in one place: on the day tabs (night) or on a tab of its own (date)`);
  }

  // A venue-night is ONE ROOM and its artists play IN SEQUENCE (the one rule,
  // Kevin 2026-09-01), so the wall stacks every room as a vertical run. Two or
  // more timed sets with no running order leave it stacking by the clock
  // alone — and when they all carry the same time, that time is a DOORS time
  // somebody transcribed into the set-time field, which is the exact misread
  // MODEL-V3 §5 exists to correct. A warning, not an error: the wall still
  // renders it, it just cannot tell anyone who is on when.
  for (const [key, sets] of rooms) {
    if (sets.length < 2 || sets.every((a) => a.order !== undefined)) continue;
    if (showsOnItsOwn(fest, sets[0])) continue;
    const where = safeKey(key.replace(/\|/g, ' · '));
    const starts = new Set(sets.map((a) => startOf(a.time)));
    warn(starts.size === 1
      ? `${where}: all ${sets.length} sets say ${JSON.stringify([...starts][0])} — that reads as the room's DOORS time, not ${sets.length} set times; add the run shape (doors/close, approx, order {seq, of, source, confirmed})`
      : `${where}: ${sets.length} timed sets in one room and no running order — add the run shape (doors/close, approx, order {seq, of, source, confirmed}) so the stack says who is on when`);
  }

  // One room, one night: the sets that share it must tell one story.
  for (const [key, members] of runs) {
    const where = safeKey(key.replace(/\|/g, ' · '));
    // A single-act room may say its doors, its close and a guessed start —
    // a show page prints doors, not a set — but it has nothing to sequence.
    if (acts.get(key) === 1) { err(`${where}: one act in the room carries an order — there is nothing to sequence; drop \`order\` (doors, close and an approx time are fine)`); continue; }
    const ofs = new Set(members.map((m) => m.o.of));
    if (ofs.size > 1) err(`${where}: the sets disagree on how many are in the run (${[...ofs].sort().join(', ')})`);
    const seqs = members.map((m) => m.o.seq);
    const dupes = seqs.filter((s, i) => seqs.indexOf(s) !== i);
    if (dupes.length) err(`${where}: two sets both claim position ${[...new Set(dupes)].join(', ')} in the run`);
    for (const k of ['doors', 'close']) {
      const vals = new Set(members.map((m) => m.a[k]));
      if (vals.size > 1) err(`${where}: the sets disagree on ${k} (${[...vals].map((v) => (v === undefined ? '(none)' : JSON.stringify(safeKey(v)))).join(', ')}) — one room, one window`);
    }
    const of = members[0].o.of;
    if (ofs.size === 1 && members.length !== of) {
      warn(`${where}: ${members.length} of ${of} sets in the run carry an order — the rest of the run is missing or unnumbered`);
    }
    // A run is a sequence in TIME. If the clock disagrees with the numbering,
    // one of the two is wrong and no renderer can tell which.
    const timed = members
      .filter((m) => typeof m.a.time === 'string' && TIME_RE.test(m.a.time))
      .map((m) => ({ seq: m.o.seq, t: eventMin(m.a.time), at: m.at }))
      .sort((x, y) => x.seq - y.seq);
    for (let i = 1; i < timed.length; i++) {
      if (timed[i].t <= timed[i - 1].t) err(`${where}: ${timed[i].at} is ${timed[i].seq} of ${of} but starts no later than the set before it — the running order and the clock disagree`);
    }
  }
}

// ---------------------------------------------------------------------------
// How a section reads (v94, 2026-09-25): `dayMeta[<section>].layout`.
//
// MODEL-V4's law — the data's shape picks the presentation, never a
// threshold — gains one declared shape. A section's cards stack under their
// venues (`by-venue`, the default) unless its own dayMeta entry says
// `"layout": "by-time"`, which lines the night's cards up by start time
// under time bands (Folsom weekend: 68 parties in 39 rooms). The declaration
// lives in ONE place per section, so a section cannot disagree with itself;
// a field on every entry could, and was not chosen for that reason. What can
// still go wrong is a declaration that lands nowhere, and each of those is an
// error, because the file would render differently from what it says:
//   · a value that is not a layout (a typo renders the default, silently)
//   · on a grid day — a grid day is a timetable, the one rule
//   · on a combined label ("Afters & Folsom") — it splits into its parts, and
//     the parts are what render; declare it on each part
//   · on a label no artists[] entry plays under — nothing to lay out
//   · on a festival with no grid — it has no sections, only lineup days
// A by-time entry with no clock at all is fine and says so as a warning: it
// renders last, under TIME TBA, rather than guessing a place for itself.
function checkLayouts(fest, err, warn) {
  const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!plain(fest.dayMeta)) return;
  const artists = Array.isArray(fest.artists) ? fest.artists.filter(plain) : [];
  const gridDays = new Set(Object.keys(plain(fest.days) ? fest.days : {}).map((d) => d.toLowerCase()));
  const played = new Set();
  for (const a of artists) if (typeof a.day === 'string') for (const p of dayParts(a.day)) played.add(p);
  for (const [label, meta] of Object.entries(fest.dayMeta)) {
    if (!plain(meta) || meta.layout === undefined) continue;
    const at = `dayMeta.${safeKey(label)}.layout`;
    if (!LAYOUTS.includes(meta.layout)) { err(`${at} must be one of ${LAYOUTS.join('|')} (got ${JSON.stringify(safeKey(meta.layout))})`); continue; }
    if (!gridDays.size) { err(`${at}: a festival with no grid has no sections to lay out — every day of a lineup is a lineup`); continue; }
    if (dayParts(label).length > 1) { err(`${at}: ${JSON.stringify(safeKey(label))} is a combined label, and its parts are what render — declare the layout on each part`); continue; }
    if (gridDays.has(label.toLowerCase())) { err(`${at}: ${JSON.stringify(safeKey(label))} is a grid day, and a grid day is its timetable — layout is for a section`); continue; }
    if (!played.has(label)) { err(`${at}: no artists[] entry plays under ${JSON.stringify(safeKey(label))} — the layout lays out nothing (check the spelling)`); continue; }
    if (meta.layout !== BY_TIME) continue;
    for (const a of artists) {
      if (typeof a.day !== 'string' || !dayParts(a.day).includes(label) || a.cancelled !== undefined) continue;
      const clock = (typeof a.time === 'string' && TIME_RE.test(a.time)) || (typeof a.doors === 'string' && CLOCK_RE.test(a.doors));
      if (!clock) warn(`${safeKey(a.name)} (${safeKey(label)}): no time and no doors — a by-time section shows it last, under TIME TBA`);
    }
  }
}

// ---------------------------------------------------------------------------
// A cancelled act (2026-09-23 — Skepta, called off Portola's Saturday Crane
// Stage two days before, with three of the crew's picks on him).
//
// The artists[] entry STAYS: its name is a pick key with no rename path, and
// a card that vanished would leave those picks planning around a set that is
// not happening. It says so as data instead —
//   cancelled: { on: "YYYY-MM-DD", source: "https://…", note?: "…" }
// `on` is the day it was announced, `source` is where (the zoom's "Announced"
// line is a door to it), `note` one short line of what happened around it.
// The shape is small on purpose, so an unknown key is an error: a `date`
// written for `on` should fail here, not render "Announced" with no date.
//
// The set itself comes OFF the grid: a cancelled act is a card in the
// festival's room, never a column cell, so a cancelled name that still has a
// set on a grid day its entry names is an ERROR. The grid set never carries
// the field — one place says it, the entry. The name may still play another
// day or an afters; only its own day is checked.
const CANCEL_KEYS = new Set(['on', 'source', 'note']);
function checkCancelled(fest, err) {
  const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const days = plain(fest.days) ? fest.days : {};
  const gridDays = Object.keys(days);
  (Array.isArray(fest.artists) ? fest.artists : []).forEach((a, i) => {
    if (!plain(a) || a.cancelled === undefined) return;
    const at = `artists[${i}] (${safeKey(a.name)})`;
    const c = a.cancelled;
    if (!plain(c)) { err(`${at}: cancelled must be an object { on, source, note? }`); return; }
    for (const k of Object.keys(c)) {
      if (!CANCEL_KEYS.has(k)) err(`${at}: cancelled.${safeKey(k)} is not a field — cancelled carries on, source and an optional note`);
    }
    if (!realDate(c.on)) err(`${at}: cancelled.on must be the real YYYY-MM-DD date it was announced`);
    if (typeof c.source !== 'string' || !/^https:\/\/[^\s]+$/.test(c.source)) err(`${at}: cancelled.source must be an https URL — the zoom's "Announced" line is a door to it`);
    if (c.note !== undefined && (typeof c.note !== 'string' || !c.note.trim() || c.note.length > 140 || /[\x00-\x1f\x7f]/.test(c.note))) {
      err(`${at}: cancelled.note must be one short line of text (140 chars at most)`);
    }
    const parts = typeof a.day === 'string' && a.day.trim() ? dayParts(a.day).map((p) => p.toLowerCase()) : null;
    for (const d of gridDays.filter((g) => !parts || parts.includes(g.toLowerCase()))) {
      const sets = plain(days[d]) && Array.isArray(days[d].artists) ? days[d].artists : [];
      // Per weekend: a two-weekend fest can lose an act on one weekend and
      // keep its grid set on the other (the wall draws each weekend's own
      // sets). Untagged or "both" on either side overlaps everything.
      const overlaps = (s) => !s.weekend || s.weekend === 'both' || !a.weekends || a.weekends === 'both' || s.weekend === a.weekends;
      if (sets.some((s) => plain(s) && s.name === a.name && overlaps(s))) err(`${safeKey(d)}: ${safeKey(a.name)} is cancelled but still has a set on the grid — take the set off; the cancelled entry is where its card renders`);
    }
  });
  for (const [label, day] of Object.entries(days)) {
    if (!plain(day) || !Array.isArray(day.artists)) continue;
    day.artists.forEach((s, i) => {
      if (plain(s) && s.cancelled !== undefined) err(`${safeKey(label)}.artists[${i}] (${safeKey(s.name)}): a grid set is not cancelled in place — take it off the grid and mark its artists[] entry cancelled`);
    });
  }
}

// ---------------------------------------------------------------------------
// A show's doors out (2026-09-24, Kevin: "when it's afters or shows like this
// I naturally want to click through to the event page"; prices 2026-09-26).
// An artists[] entry may carry
//   page:    { url: "https://…", at: "DoTheBay" }                                 the show's own page
//   tickets: { url: "https://…", at: "AXS", price: 69, checked: "2026-09-26" }    where to buy
// and the zoom reads them as "Info" and "Tix $69" (events.js linksOf) —
// never the seller's name (Kevin, 2026-09-26: "I actually think we never need
// to see the name of the site where the tix are sold… Just tix if we don't
// know price or Tix $69 for example… some of these events are expensive").
// `at` is still required on both — it is provenance, written as data because
// a referral wrapper hides the seller's domain, even though the zoom no
// longer shows it. Both URLs must be https: the app is served over it, and a
// door that opens an insecure page is a door the browser may refuse. The
// shape is small, so an unknown key is an error; `tickets` alone may also
// carry `price` (whole US dollars, 0 meaning free) and `checked` (the
// YYYY-MM-DD date it was read), always together.
const LINK_KEYS = new Set(['url', 'at']);
const TICKET_KEYS = new Set([...LINK_KEYS, 'price', 'checked']);
function checkLinks(fest, err) {
  const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const gridDays = plain(fest.days) ? Object.keys(fest.days).map((d) => d.toLowerCase()) : [];
  (Array.isArray(fest.artists) ? fest.artists : []).forEach((a, i) => {
    if (!plain(a)) return;
    // A festival's own set has no page or tickets of its own (the festival is
    // the ticket): the doors belong to shows in a section.
    const parts = typeof a.day === 'string' && a.day.trim() ? dayParts(a.day).map((p) => p.toLowerCase()) : [];
    const onGrid = parts.length > 0 && parts.every((p) => gridDays.includes(p));
    for (const field of ['page', 'tickets']) {
      if (a[field] === undefined) continue;
      const at = `artists[${i}] (${safeKey(a.name)}).${field}`;
      if (onGrid) { err(`${at}: a festival set carries no ${field} — the doors belong to shows in a section (afters, late nights)`); continue; }
      const l = a[field];
      if (!plain(l)) { err(`${at} must be an object { url, at }`); continue; }
      const allowed = field === 'tickets' ? TICKET_KEYS : LINK_KEYS;
      for (const k of Object.keys(l)) {
        if (!allowed.has(k)) err(`${at}.${safeKey(k)} is not a field — ${field} carries ${field === 'tickets' ? 'url, at, price and checked' : 'url and at'}`);
      }
      if (typeof l.url !== 'string' || !/^https:\/\/[^\s]+$/.test(l.url)) err(`${at}.url must be an https URL — the zoom's line is a door to it`);
      if (typeof l.at !== 'string' || !l.at.trim() || l.at.length > 24 || /[\x00-\x1f\x7f]/.test(l.at)) {
        err(`${at}.at must name the site in a few words (24 chars at most), e.g. "DoTheBay" or "AXS"`);
      }
      if (field === 'tickets') {
        const hasPrice = l.price !== undefined;
        const hasChecked = l.checked !== undefined;
        if (hasPrice !== hasChecked) {
          err(`${at}: price and checked travel together — one with no other is not enough to show a price`);
        } else if (hasPrice) {
          if (!Number.isInteger(l.price) || l.price < 0 || l.price > 2000) err(`${at}.price must be a whole number 0–2000 US dollars (got ${JSON.stringify(safeKey(l.price))})`);
          if (!realDate(l.checked)) err(`${at}.checked must be the real YYYY-MM-DD date the price was read (got ${JSON.stringify(safeKey(l.checked))})`);
        }
      }
    }
  });
}

// A festival's name is short and tight (Kevin, 2026-10-03: "For ACL we can
// just say 'ACL' with the year not ACL music festival. Music festival is
// implied lol. Pretty much all our fests should have short tight names"):
// the name people say. The header shows it with the year beside it ("ACL
// '26"), and it rides into the room heads, the Share's first line, the
// toasts and the link previews. At most FEST_NAME_MAX characters, never
// ending in "Festival". Held for the files we curate by
// scripts/validate-festivals.mjs (CI), not by validateFestivalDoc below:
// /api/festival-add candidates come named the way their sites name them,
// and a rule there would refuse a festival rather than shorten its name.
// A missing name is validateFestivalDoc's error, said once.
export const FEST_NAME_MAX = 20;
export function festNameProblems(name) {
  if (typeof name !== 'string' || !name.trim()) return [];
  const problems = [];
  if (name.length > FEST_NAME_MAX) problems.push(`name ${JSON.stringify(name)} is ${name.length} chars — keep it to ${FEST_NAME_MAX}, the name people say ("ACL", "Seismic"); the year shows beside it`);
  if (/\bfestival\s*$/i.test(name)) problems.push(`name ${JSON.stringify(name)} ends in "Festival" — it is implied; drop it`);
  return problems;
}

// The lineup watch's fields on an index entry (v123, 2026-12-02). A festival
// whose lineup is not out yet is a WAITING row: in the index with its dates,
// `waiting: true`, the page its lineup will be posted on (`watchUrl`) and,
// when known, the day it is expected (`expectLineup`). A partial lineup keeps
// `watchUrl` and `expectLineup` for its next wave. The lists say "lineup
// ~Dec 8" from them, and the daily lineup watch (on the Air, not built yet)
// will read them there, so they live there once, not in the festival file.
// Held by scripts/validate-festivals.mjs against each entry's file too
// (waiting exactly when the lineup is empty); scripts/add-festival.mjs writes them.
export function indexWatchProblems(entry) {
  const problems = [];
  if (entry.waiting !== undefined && entry.waiting !== true) problems.push('waiting is true or absent');
  if (entry.expectLineup !== undefined && !realDate(entry.expectLineup)) problems.push('expectLineup must be a real YYYY-MM-DD date');
  if (entry.watchUrl !== undefined) {
    let ok = false;
    try { ok = typeof entry.watchUrl === 'string' && new URL(entry.watchUrl).protocol === 'https:'; } catch { ok = false; }
    if (!ok) problems.push('watchUrl must be an https URL');
  }
  if (entry.waiting && !entry.watchUrl) problems.push('a waiting festival needs a watchUrl — the page its lineup will be posted on');
  if (entry.waiting && entry.status === 'archived') problems.push('an archived festival is not waiting for anything');
  return problems;
}

// Validate one festival document. `filename` is optional (CI passes it to
// enforce filename-matches-id; API candidates have no file).
export function validateFestivalDoc(fest, { filename } = {}) {
  const errors = [];
  const warnings = [];
  const err = (msg) => errors.push(msg);
  const warn = (msg) => warnings.push(msg);

  if (!fest || typeof fest !== 'object' || Array.isArray(fest)) {
    return { errors: ['festival must be an object'], warnings };
  }
  // FORBIDDEN_KEYS too: 'constructor' is all-lowercase and passes the slug
  // regex, but a festival id becomes an object key in every crew doc that
  // picks in it — the one namespace that must never carry a prototype key.
  if (!fest.id || !SLUG_RE.test(fest.id) || FORBIDDEN_KEYS.has(fest.id)) err(`bad id ${JSON.stringify(fest.id)}`);
  if (filename && filename !== `${fest.id}.json`) err(`filename must match id (${fest.id}.json)`);
  if (!fest.name) err('missing name');
  // Length caps on free-text fields — LLM-researched candidates flow through
  // here too, and unbounded strings are a doc-bloat / UI-overflow vector.
  for (const [k, cap] of [['name', 80], ['year', 8], ['subtitle', 120], ['location', 80], ['dates', 200], ['accent', 20]]) {
    if (fest[k] !== undefined && (typeof fest[k] !== 'string' || fest[k].length > cap)) err(`${k} must be a string of at most ${cap} chars`);
  }
  if (!STATUSES.includes(fest.status)) err(`status must be one of ${STATUSES.join('|')}`);
  if (fest.kind !== undefined && !KINDS.includes(fest.kind)) err(`kind must be one of ${KINDS.join('|')}, or absent for a festival`);
  const isSeason = fest.kind === 'season';
  if (isSeason) {
    const plainObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
    if (plainObj(fest.days) && Object.keys(fest.days).length) err('a season has no grid: days{} must be empty');
    // A season is a stretch of time like a festival's weekend (Austin Winter
    // '27 = Dec 2026 – Feb 2027): it names its window, every show sits inside
    // it, and it is archived once the window is over.
    const window = realDate(fest.startsOn) && realDate(fest.endsOn) && fest.startsOn <= fest.endsOn;
    if (!window) err('a season needs startsOn and endsOn (YYYY-MM-DD, in order)');
    if (fest.updated !== undefined && !realDate(fest.updated)) err('updated must be a YYYY-MM-DD date');
    (Array.isArray(fest.artists) ? fest.artists : []).forEach((a, i) => {
      if (!plainObj(a)) return;
      if (!realDate(a.date) || !a.venue) err(`artists[${i}] (${safeKey(a.name)}): every show in a season carries a date and a venue`);
      else if (window && (a.date < fest.startsOn || a.date > fest.endsOn)) err(`artists[${i}] (${safeKey(a.name)}): ${a.date} is outside the season (${fest.startsOn} – ${fest.endsOn})`);
    });
  }
  if (fest.accent && !ACCENT_RE.test(fest.accent)) err(`accent must be "R, G, B" (got ${safeKey(fest.accent)})`);
  if (!Array.isArray(fest.artists)) err('artists[] must be an array');
  else if (fest.artists.length === 0) {
    if (fest.status === 'lineup') warn('empty lineup (festival announced but no artists yet)');
    else err(`artists[] must be non-empty for status=${fest.status}`);
  }

  // Archived fests are the crew's memories — a memory without a date rots
  // into "which year was that?" (ST-6).
  if (fest.status === 'archived') {
    for (const k of ['year', 'dates']) {
      if (!fest[k]) warn(`archived festival missing ${k} — memories need dates`);
    }
  }

  // No comma in the separator set — commas live inside single-day labels
  // ("Wednesday, Sept 16 (pre-party)"); combinations use & / + / "and".
  const knownDays = new Set(
    (Array.isArray(fest.artists) ? fest.artists : [])
      .map((a) => a && a.day)
      .filter((d) => typeof d === 'string' && !/[&+/]|\s+and\s+/i.test(d)),
  );
  // name -> Set of day strings seen. A same-name entry on a DIFFERENT day is
  // a real reappearance (a lineup artist playing an afters/Folsom show) —
  // picks/auras/notes unify by exact name on purpose. The warning stays for
  // true dupes: same day, or no day to tell the two apart.
  const knownLower = new Set([...knownDays].map((d) => d.toLowerCase()));
  const renderedDays = (dayStr) => {
    if (!dayStr) return [''];
    const split = dayStr.split(/\s*[&+/]\s*|\s+and\s+/i).map((s) => s.trim().toLowerCase()).filter(Boolean);
    return split.length > 1 && split.every((p) => knownLower.has(p)) ? split : [dayStr.trim().toLowerCase()];
  };
  const artistNames = new Map();
  (Array.isArray(fest.artists) ? fest.artists : []).forEach((a, i) => {
    if (!a || !a.name || typeof a.name !== 'string') err(`artists[${i}]: missing name`);
    else if (a.name.length > 100) err(`artists[${i}]: name over 100 chars`);
    // A name is a pick key, a note key and a route key — control characters
    // (a newline, a tab, NUL) have no place in one (Codex gate, 2026-08-29).
    else if (/[\x00-\x1f\x7f]/.test(a.name)) err(`artists[${i}]: name holds a control character`);
    else {
      const key = a.name.toUpperCase();
      const dayStr = typeof a.day === 'string' ? a.day : '';
      // Compare RENDERED days, not raw labels: "Saturday & Sunday" splits into
      // a card per day, so a second "Saturday" entry for the same name is a
      // dupe on the Saturday wall even though the strings differ. Split
      // exactly as the renderer does (wall.js splitDays): only when EVERY part
      // is a known day — otherwise the label stays one literal section. No
      // day at all collides with everything.
      // A DATED section entry renders under its date, not under its section
      // label, so one artist playing two nights of ACL Fest Nights is two
      // cards under two date rules — a reappearance, exactly like an afters
      // set. Only the same name on the same date is a duplicate. A NIGHT
      // section entry is the same story one level up: it renders inside that
      // night's day, so Strawbry at Monarch on Friday and at The Great
      // Northern on Saturday are two cards on two days (Portola Week,
      // 2026-09-23) — only the same name on the same night is a duplicate.
      const parts = renderedDays(dayStr).map((p) => (typeof a.date === 'string' ? `${p} ${a.date}`
        : typeof a.night === 'string' ? `${p} ${a.night}` : p));
      const seen = artistNames.get(key);
      if (seen && seen.some((prev) => prev.includes('') || parts.includes('') || prev.some((p) => parts.includes(p)))) {
        warn(`duplicate artist in artists[]: ${a.name}${dayStr ? ` (day ${JSON.stringify(dayStr)})` : ''}`);
      }
      if (seen) seen.push(parts);
      else artistNames.set(key, [parts]);
      // A room people drift through (Despacio) is DECLARED; the plan never
      // guesses it (plan.js rule 9, 2026-09-26).
      if (a.dropIn !== undefined && typeof a.dropIn !== 'boolean') err(`artists (${safeKey(a.name)}): dropIn must be true or false`);
    }
    if (a && a.time && !TIME_RE.test(a.time)) err(`artists[${i}] (${safeKey(a.name)}): unparseable time ${JSON.stringify(safeKey(a.time))}`);
    if (a && a.weekends && !['W1', 'W2', 'both'].includes(a.weekends)) err(`artists[${i}] (${safeKey(a.name)}): weekends must be W1|W2|both`);
    // Two spellings, one idea: nothing reads the other one, so a crossed tag
    // is not a typo the wall tolerates — it is a tag that is not there.
    if (a && a.weekend !== undefined) err(`artists[${i}] (${safeKey(a.name)}): \`weekend\` is a grid set's tag — a lineup entry says \`weekends\` (W1|W2|both)`);
    // Combined day strings ("Saturday & Sunday") render split (ST-1) — but
    // only when every part matches a real day; flag the ones that won't.
    if (a && typeof a.day === 'string' && /[&+/]|\s+and\s+/i.test(a.day)) {
      const parts = a.day.split(/\s*[&+/]\s*|\s+and\s+/i).map((s) => s.trim()).filter(Boolean);
      if (!parts.every((p) => [...knownDays].some((d) => d.toLowerCase() === p.toLowerCase()))) {
        warn(`artists[${i}] (${safeKey(a.name)}): combined day ${JSON.stringify(safeKey(a.day))} has parts that match no known day — it will render as a literal section`);
      }
    }
  });

  // The structured event fields (night/venue/approx/doors/close/order) —
  // artists[] only, since a grid set's room is its `stage` column.
  checkEventFields(fest, err, warn);
  checkCancelled(fest, err);
  checkLinks(fest, err);
  checkLayouts(fest, err, warn);

  const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  // days{} is an object keyed by day label. An array or a scalar here used to
  // sail through (nothing iterated), and a null day entry threw — which
  // api/festival-add.js turned into a 500 instead of a rejection.
  if (fest.days !== undefined && !isPlain(fest.days)) {
    err('days must be an object keyed by day label');
    return { errors, warnings };
  }
  if (fest.status === 'scheduled' && !isSeason && (!fest.days || Object.keys(fest.days).length === 0)) {
    err('scheduled festival needs days{}');
    return { errors, warnings };
  }
  // The renderer keys on days{} PRESENCE, not on status — so the structural
  // rules run for ANY grid. Archived fests are memories: their grid names are
  // the keys the crew's picks already live under, so a spelling mismatch
  // there is reported but never enforced (correcting it would orphan the
  // picks), and schedule-quality checks skip them.
  if (fest.days) {
    const live = fest.status !== 'archived';
    // Exact bytes, on purpose: picks, auras and notes are keyed by the
    // artists[] name and lookups do no case folding (docs/add-a-festival.md).
    // A grid entry that matches the lineup only case-insensitively is the
    // worst kind of typo — the card renders, the tap "works", and the pick
    // lands on a key nobody else's device shares.
    const lineupExact = new Set((Array.isArray(fest.artists) ? fest.artists : []).map((a) => a && a.name).filter(Boolean));
    const gridNamesByDay = {};
    for (const [label, day] of Object.entries(fest.days)) {
      gridNamesByDay[label] = new Set();
      if (!isPlain(day)) { err(`${safeKey(label)}: must be an object with stages[] and artists[]`); continue; }
      // stages must be a real array — `{}` or `7` is diagnosed AND must not
      // reach .includes() below (a throw here is a 500 for an API candidate).
      const stages = Array.isArray(day.stages) ? day.stages : [];
      if (!stages.length) err(`${safeKey(label)}: missing stages[]`);
      // Types, not just presence (v118 review): researched grids come from a
      // model, and a number where the wall expects a string throws inside the
      // render — for the whole crew, every open — once it is saved.
      if (stages.some((s) => typeof s !== 'string' || !s.trim())) err(`${safeKey(label)}: every stage must be a non-empty string`);
      if (!Array.isArray(day.artists) || !day.artists.length) { err(`${safeKey(label)}: missing artists[]`); continue; }
      day.artists.forEach((a, i) => {
        if (!isPlain(a)) { err(`${safeKey(label)}.artists[${i}]: must be an object`); return; }
        if (!a.name) err(`${safeKey(label)}.artists[${i}]: missing name`);
        else if (typeof a.name !== 'string') err(`${safeKey(label)}.artists[${i}]: name must be a string`);
        if (a.stage && typeof a.stage !== 'string') err(`${safeKey(label)}.artists[${i}]: stage must be a string`);
        // Two-weekend fests tag sets with the weekend they play; untagged or
        // 'both' plays every weekend. Day KEYS stay the plain weekdays — day
        // notes are keyed by day label, and renamed keys strand them.
        if (a.weekend && !['W1', 'W2', 'both'].includes(a.weekend)) err(`${safeKey(label)}.artists[${i}] (${safeKey(a.name)}): weekend must be W1|W2|both`);
        if (a.weekends !== undefined) err(`${safeKey(label)}.artists[${i}] (${safeKey(a.name)}): \`weekends\` is the lineup's tag — a grid set says \`weekend\` (W1|W2|both); untagged, it plays every weekend`);
        if (!a.stage) err(`${safeKey(label)}.artists[${i}] (${safeKey(a.name)}): missing stage`);
        else if (!stages.includes(a.stage)) err(`${safeKey(label)}.artists[${i}] (${safeKey(a.name)}): stage ${JSON.stringify(safeKey(a.stage))} not in day stages`);
        if (a.dropIn !== undefined && typeof a.dropIn !== 'boolean') err(`${safeKey(label)}.artists[${i}] (${safeKey(a.name)}): dropIn must be true or false`);
        if (!a.time || !TIME_RE.test(a.time)) err(`${safeKey(label)}.artists[${i}] (${safeKey(a.name)}): bad time ${JSON.stringify(safeKey(a.time))}`);
        else { try { timeToMinutes(a.time.split(' - ')[0]); } catch { err(`${safeKey(label)}.artists[${i}]: time did not parse`); } }
        if (a.name && typeof a.name === 'string') {
          gridNamesByDay[label].add(a.name);
          if (!lineupExact.has(a.name)) {
            const report = live ? err : warn;
            if (artistNames.has(a.name.toUpperCase())) report(`${safeKey(label)}: ${safeKey(a.name)} differs from its artists[] spelling by case — picks key on exact bytes, so this would split the crew's picks`);
            else report(`${safeKey(label)}: ${safeKey(a.name)} plays but is missing from artists[]`);
          }
        }
      });
      if (live) {
        const wellFormed = day.artists.filter((a) => isPlain(a) && a.name && a.stage && typeof a.time === 'string' && TIME_RE.test(a.time));
        // The SHAPE of a drop-in room — a stage whose whole day is one set —
        // is a question for the data author, never an answer for the plan (a
        // one-set special stage is not a room anyone drifts through; plan.js
        // rule 9). Asked once; "dropIn": false says "no, it's a set". The shape
        // is one set on a stage BESIDE stages that run several (a day of
        // one-set stages is a small show, not a room beside a festival).
        const perStage = new Map();
        for (const a of wellFormed) perStage.set(a.stage, [...(perStage.get(a.stage) || []), a]);
        const busy = [...perStage.values()].some((sets) => sets.length > 1);
        for (const [stage, sets] of perStage) {
          if (busy && sets.length === 1 && sets[0].dropIn === undefined) warn(`${safeKey(label)}: ${safeKey(sets[0].name)} is the only set on ${safeKey(stage)} all day — if people drift in and out, mark it "dropIn": true (Our picks then treats it as a room to drop into, not a stop); if it is a set people go to, "dropIn": false`);
        }
        for (const a of wellFormed) {
          if (!a.time.includes(' - ') || /close$/i.test(a.time)) continue;
          const [s, e] = a.time.split(' - ');
          if (timeToMinutes(e) <= timeToMinutes(s)) err(`${safeKey(label)}: ${safeKey(a.name)} ends before it starts (${safeKey(a.time)})`);
        }
        // One stage, one act at a time — judged on the spans the RENDERER
        // resolves (a missing end is filled from the next set on that stage,
        // so two point-times on one stage still collide), per weekend so W1
        // and W2 sets on the same stage are not each other's clash. A warning,
        // not an error: archived Lollapalooza carries two genuine simultaneous
        // listings, so the poster CAN print it — but on a fresh transcription
        // it is nearly always a slipped box, and the Portola test holds that
        // file to zero warnings.
        const tags = new Set(wellFormed.map((a) => a.weekend).filter((w) => w === 'W1' || w === 'W2'));
        const views = tags.size ? [...tags] : [null];
        const flagged = new Set();
        for (const wk of views) {
          const subset = wellFormed.filter((a) => !wk || !a.weekend || a.weekend === 'both' || a.weekend === wk);
          let resolved;
          try { resolved = computeDayArtists({ artists: subset }); } catch { continue; }
          for (let x = 0; x < resolved.length; x++) {
            for (let y = x + 1; y < resolved.length; y++) {
              const a = resolved[x], b = resolved[y];
              if (a.stage !== b.stage || !(a.startMin < b.endMin && b.startMin < a.endMin)) continue;
              const k = `${a.stage}|${[a.name, b.name].sort().join('|')}`;
              if (flagged.has(k)) continue;
              flagged.add(k);
              warn(`${safeKey(label)}: ${safeKey(a.name)} and ${safeKey(b.name)} overlap on ${safeKey(a.stage)} — two acts on one stage at once is usually a slipped box`);
            }
          }
        }
      }
      if (fest.dayMeta && !fest.dayMeta[label]) warn(`dayMeta missing entry for ${label}`);
    }
    // A lineup split by weekend over a grid that is not: the timetable only
    // picks a weekend when some set is tagged W1/W2 (wall.js
    // scheduledWeekendOf), so it would draw both weekends' sets at once.
    const split = (list, k) => (Array.isArray(list) ? list : []).some((a) => isPlain(a) && (a[k] === 'W1' || a[k] === 'W2'));
    if (split(fest.artists, 'weekends') && !Object.values(fest.days).some((d) => isPlain(d) && split(d.artists, 'weekend'))) {
      err('artists[] tag W1/W2 but no days{} set carries a weekend tag — the timetable would show both weekends at once; tag each grid set weekend: "W1"|"W2" (untagged plays both)');
    }
    // The other direction: a lineup artist billed on a grid day with no set
    // on that grid is invisible on the timetable. Usually a missed box —
    // warn, don't block (partial drops are real). Live fests only. A
    // cancelled act is off the grid on purpose (checkCancelled).
    if (live) {
      (Array.isArray(fest.artists) ? fest.artists : []).forEach((a) => {
        if (!a || !a.name || typeof a.day !== 'string' || a.cancelled !== undefined) return;
        const parts = a.day.split(/\s*[&+/]\s*|\s+and\s+/i).map((s) => s.trim()).filter(Boolean);
        for (const part of parts) {
          const dayKey = Object.keys(fest.days).find((d) => d.toLowerCase() === part.toLowerCase());
          if (dayKey && gridNamesByDay[dayKey] && !gridNamesByDay[dayKey].has(a.name)) warn(`${safeKey(a.name)} is billed on ${safeKey(dayKey)} but has no set on that day's grid`);
        }
      });
    }
  }

  // The festival's clock. A file whose dayMeta carries dates draws a "now"
  // line and lands the day-of open on it — read in THIS zone, so a phone in
  // another one (a friend in Austin, a Portola crew before the flight) is not
  // hours off. IANA name, checked against the runtime's own zone table.
  const validZone = (z) => { try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return true; } catch { return false; } };
  const datesPresent = isPlain(fest.dayMeta) && Object.values(fest.dayMeta).some((m) => isPlain(m) && (m.iso !== undefined || m.isos !== undefined));
  if (fest.timezone !== undefined) {
    if (typeof fest.timezone !== 'string' || !validZone(fest.timezone)) err('timezone must be an IANA zone name like America/Los_Angeles');
  } else if (datesPresent) err('timezone is required once dayMeta carries dates — the now line needs the festival\'s clock');

  // dayMeta dates: `iso` (single weekend) or `isos: {W1, W2}` (two weekends)
  // give a grid day its calendar date — what the "now" line and the day-of
  // auto-scroll key on. Optional, but when present it must be a real date:
  // a typo here would put the now line on the wrong day, silently.
  if (fest.dayMeta !== undefined && !isPlain(fest.dayMeta)) err('dayMeta must be an object keyed by day label');
  else if (fest.dayMeta) {
    // Two grid days on one date would draw two now lines — each date is one
    // day's, per weekend.
    // A plain `iso` is that day's date on EVERY weekend, so it collides with
    // the same date under either weekend of an `isos` day, and vice versa.
    const seen = { W1: new Set(), W2: new Set() };
    const claim = (wk, date, label) => {
      const buckets = wk ? [wk] : ['W1', 'W2'];
      if (buckets.some((b) => seen[b].has(date))) err(`dayMeta.${safeKey(label)}: date ${date} is already another day's${wk ? ` (${wk})` : ''}`);
      for (const b of buckets) seen[b].add(date);
    };
    for (const [label, meta] of Object.entries(fest.dayMeta)) {
      if (!isPlain(meta)) { err(`dayMeta.${safeKey(label)}: must be an object`); continue; }
      // The heads and tabs slice and print these (events.js eventModelOf): a
      // number here throws at render time, not at save time (v118 review).
      for (const k of ['wd', 'date', 'sub']) {
        if (meta[k] !== undefined && (typeof meta[k] !== 'string' || meta[k].length > 60)) err(`dayMeta.${safeKey(label)}.${k} must be a short string`);
      }
      if (meta.iso !== undefined && meta.isos !== undefined) err(`dayMeta.${safeKey(label)}: iso OR isos, not both`);
      if (meta.iso !== undefined) {
        if (!realDate(meta.iso)) err(`dayMeta.${safeKey(label)}.iso must be a real YYYY-MM-DD date`);
        else claim('', meta.iso, label);
      }
      if (meta.isos !== undefined) {
        if (!isPlain(meta.isos)) err(`dayMeta.${safeKey(label)}.isos must be {W1, W2}`);
        else {
          for (const wk of ['W1', 'W2']) if (meta.isos[wk] === undefined) err(`dayMeta.${safeKey(label)}.isos needs both W1 and W2`);
          for (const [wk, v] of Object.entries(meta.isos)) {
            if (!['W1', 'W2'].includes(wk)) err(`dayMeta.${safeKey(label)}.isos: unknown weekend ${safeKey(wk)}`);
            else if (!realDate(v)) err(`dayMeta.${safeKey(label)}.isos.${wk} must be a real YYYY-MM-DD date`);
            else claim(wk, v, label);
          }
        }
      }
      // A grid day's published doors and close (2026-09-29): the grid spans
      // them (wall.js renderScheduledDayBody) and a stage's last set with no
      // printed end runs to the close (time.js computeDayArtists), so each is
      // one clock time, and a close no set starts before is a slip.
      for (const k of ['doors', 'close']) {
        if (meta[k] === undefined) continue;
        if (typeof meta[k] !== 'string' || !CLOCK_RE.test(meta[k])) { err(`dayMeta.${safeKey(label)}.${k} must be a single clock time like "10 PM" (got ${JSON.stringify(safeKey(meta[k]))})`); continue; }
        const day = isPlain(fest.days) ? fest.days[label] : null;
        if (k === 'close' && isPlain(day) && Array.isArray(day.artists)) {
          const close = timeToMinutes(meta.close);
          const late = day.artists.filter((a) => isPlain(a) && typeof a.time === 'string' && TIME_RE.test(a.time) && timeToMinutes(a.time.split(' - ')[0]) >= close);
          if (late.length) warn(`dayMeta.${safeKey(label)}.close ${JSON.stringify(meta.close)} is not after ${safeKey(late[0].name)}'s start (${safeKey(late[0].time)}) — the close would not reach that set`);
        }
      }
      // Each date is typed twice — once to show (the day rule), once as ISO
      // (the now line). Two copies that disagree name two different days.
      const typedTwice = [['date', meta.date, 'iso', meta.iso]];
      if (isPlain(meta.dates) && isPlain(meta.isos)) for (const wk of ['W1', 'W2']) typedTwice.push([`dates.${wk}`, meta.dates[wk], `isos.${wk}`, meta.isos[wk]]);
      for (const [shown, value, isoKey, iso] of typedTwice) {
        if (typeof value === 'string' && realDate(iso) && value !== shortDate(iso)) warn(`dayMeta.${safeKey(label)}.${shown} ${JSON.stringify(safeKey(value))} is not ${isoKey} ${iso} (${shortDate(iso)}) — the day rule and the now line would name different days`);
      }
    }
  }
  // Morning sets: time.js reads EVERY AM time as after-midnight (a 9 AM set
  // lands at 33:00, the next morning), while the now line's clock rolls the
  // day at 5 AM. No live grid has a set between 5:00 and 11:59 AM; if one
  // ever does, the two need one axis — say so rather than let the line lie.
  for (const [label, day] of Object.entries(isPlain(fest.days) ? fest.days : {})) {
    if (!isPlain(day) || !Array.isArray(day.artists)) continue;
    for (const a of day.artists) {
      if (!isPlain(a) || typeof a.time !== 'string' || !TIME_RE.test(a.time)) continue;
      const start = a.time.split(' - ')[0];
      const m = start.match(/^(\d{1,2})(?::(\d{2}))? (AM)$/i);
      if (m && Number(m[1]) >= 5 && Number(m[1]) !== 12) warn(`${safeKey(label)}: ${safeKey(a.name)} starts at ${safeKey(start)} — the schedule axis reads AM as after-midnight, the now line reads 5 AM+ as morning; give them one axis before shipping a morning grid`);
    }
  }

  if (fest.activities) {
    for (const [label, list] of Object.entries(fest.activities)) {
      if (!Array.isArray(list)) { err(`activities.${label} must be an array`); continue; }
      list.forEach((a, i) => {
        if (!a.name || !a.time || !a.venue) err(`activities.${label}[${i}]: needs name, time, venue`);
        // The everything-else column sorts by parsed time — a free-text time
        // would scramble it silently (audit 12.4).
        else if (!TIME_RE.test(a.time)) err(`activities.${safeKey(label)}[${i}] (${safeKey(a.name)}): unparseable time ${JSON.stringify(safeKey(a.time))}`);
      });
    }
  }

  // Day labels render in one-line heads built for weekday-length text (a
  // section's label is a room's name: `SAT AFTERS`); a sentence-length label
  // ellipsizes to nothing useful on a phone (audit 12.5; one-line heads,
  // 2026-09-23).
  (Array.isArray(fest.artists) ? fest.artists : []).forEach((a, i) => {
    if (a && typeof a.day === 'string' && a.day.length > 48) {
      warn(`artists[${i}] (${safeKey(a.name)}): day label is ${a.day.length} chars — the wall's one-line heads are designed for short labels`);
    }
  });

  return { errors, warnings };
}
