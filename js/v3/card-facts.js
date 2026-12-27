// The card's facts — one component, three homes (2026-08-29 round, rebuilt
// 2026-08-30):
//   · the ZOOMED card on the wall (hover with intent on a mouse, focus on a
//     keyboard) — an OVERLAY that grows around the resting card's centre; the
//     wall never reflows,
//   · the notes shelf's HEADER — the same card, larger, still centred, with
//     the − · + row along its floor. A FINGER's tap opens the shelf straight
//     from the wall (the tap change, 2026-09-26); a mouse reaches it through
//     the zoom's notes door,
//   · the compact sub lines the day/fest sheets carry.
// Pure data + DOM builders. aura.js owns the gradient math; this file never
// invents a colour. The runtime-only import cycle with wall.js (for
// colorIndexOf and roomOf) is the same safe shape notes.js already uses.
import * as state from '../state.js';
import * as model from './model.js';
import { ordered, auraBackground, auraLayers, nameColor, subColor } from './aura.js';
import { LEVEL_LABELS_V4 } from '../parse.js';
import { hslOf } from './palette.js';
import { colorIndexOf, roomOf } from './wall.js';
import { record, track } from '../errlog.js';
import { runFactsOf, findEventEntry, shortDateLabel, shortDate, dateOf, venueOf, isCancelled, cancelledNames, linksOf, isSeason, weekdayOfIso, entriesNamed, isUnlisted, seasonLine } from './events.js';
import { festivalClock } from './now.js';
import { GROW_MS, CONTENT_FADE_MS, OUT_MS, CASCADE_MS, STAGGER_MS, REFRESH_MS, EASE_ARRIVE, EASE_LEAVE, EASE_SURFACE, canAnimate } from './motion.js';
import { whoSnapshot, whoMotion, whoSettle } from './who-motion.js';
import { footTop, safeTop, sideLeft } from './foot.js'; // Our plan: the zoom's floor is the dock or the peek on it; its right bound the laptop's open panel

// "9:00 PM - 10:15 PM" -> "9:00 – 10:15 PM" (the shared meridiem said once).
export function timeRange(t) {
  if (!t) return '';
  const [s, e] = t.split(' - ');
  if (!e) return t;
  const ps = s.trim().split(' '), pe = e.trim().split(' ');
  // "12 – 6 PM" drops the start's AM/PM only when both ends sit in the SAME
  // half-day, end after start. 10 AM to 12 AM is ten in the morning to
  // MIDNIGHT, and "10 – 12 AM" read as a two-hour brunch (the Kink.com
  // Penthouse Preview, Folsom Sunday, v94).
  const mins = (c) => { const [h, m] = String(c).split(':'); return (Number(h) % 12) * 60 + Number(m || 0); };
  return ps[1] === pe[1] && mins(pe[0]) > mins(ps[0]) ? `${ps[0]} – ${e.trim()}` : `${s.trim()} – ${e.trim()}`;
}

const shortDay = (fest, day) => (fest.dayMeta && fest.dayMeta[day] && fest.dayMeta[day].wd) || day;

// THE card model — everything a card says, resting or grown, computed once
// from ctx (never the DOM). wall.js renderCard and the zoom/sheet header both
// render from this object, so a detail the resting card carries cannot go
// missing from the grown one (Kevin, 2026-08-30: two rounds dropped details
// because two renderers derived them separately).
// `occ` is the occurrence the CARD represents ({day, stage, time, weekend,
// date, venue}) — an artist can play twice (a grid set AND an afters event,
// two grid days at EF, TWO late nights in two different rooms), and the first
// match is the wrong story for every card but the first (Codex gate,
// 2026-08-29). Without one, the first scheduled/listed occurrence stands in.
export function factsFor(artistName, ctx, occ = null) {
  const fest = state.fest() || {}; // a card can render before its fest file is known (tests, a stale index)
  let day = occ ? occ.day || null : null;
  let stage = occ ? occ.stage || null : null;
  let time = occ ? occ.time || null : null;
  let date = occ ? occ.date || null : null;
  let venue = occ ? occ.venue || null : null;
  const weekend = occ && (occ.weekend === 'W1' || occ.weekend === 'W2') ? occ.weekend : null;
  if (!occ) {
    for (const d of Object.keys(fest.days || {})) {
      const hit = (fest.days[d].artists || []).find((a) => a.name === artistName);
      if (hit) { day = d; stage = hit.stage || null; time = hit.time || null; break; }
    }
    if (!time) {
      // A live entry before a cancelled one: with no occurrence to ask, the
      // facts must not describe a called-off slot as if it were on.
      const named = (fest.artists || []).filter((x) => x.name === artistName);
      const a = named.find((x) => !isCancelled(x)) || named[0];
      if (a) { day = a.day || day; stage = a.stage || stage; time = a.time || time; date = dateOf(a) || date; venue = venueOf(a) || venue; }
    }
  }
  const picksMap = ctx.picks[artistName] || {};
  const peopleObj = state.people();
  const people = ordered(Object.entries(picksMap)
    .filter(([n, lvl]) => lvl >= 1 && state.isActivePerson(peopleObj[n]))
    .map(([n, lvl]) => ({ name: n, level: lvl, colorIndex: colorIndexOf(n, peopleObj[n]), isYou: n === ctx.meName })));
  const { background, animated } = auraBackground(people);
  const aff = ctx.affinity ? ctx.affinity[artistName.toLowerCase()] : null;
  const spotify = aff && (aff.songs > 0 || aff.followed)
    ? { songs: aff.songs || 0, followed: !!aff.followed, hot: !!aff.followed && (aff.songs || 0) >= 5 }
    : null;
  // A back-to-back run (MODEL-V3 §5): the entry this occurrence came from —
  // looked up by day + stage + time, never by name alone, because in Portola
  // a name can be a grid billing AND an event — says whether its time is a
  // guess, the room's real window, and where it sits in the order.
  const entry = occ ? findEventEntry(fest, artistName, occ) : null;
  // The entry's clock is the truth: an occurrence written before a data drop
  // (a notes sheet's history entry) can carry a time the file has since
  // moved, and findEventEntry still finds its venue show (LEDGER follow-up
  // 21). An exact match says the same time, so nothing changes for it.
  if (entry && typeof entry.time === 'string') time = entry.time;
  // A cancelled act (2026-09-23): the entry this card IS says so — or, with
  // no occurrence to ask (a list that only knows the name), the name has
  // nothing left anywhere (events.js cancelledNames). A cancelled card has
  // no run and no clock: it is not happening at any time.
  const offEntry = isCancelled(entry) ? entry
    : !occ && cancelledNames(fest).has(artistName) ? (fest.artists || []).find((a) => a.name === artistName && isCancelled(a)) : null;
  const cancelled = offEntry ? {
    text: `Announced ${shortDate(offEntry.cancelled.on)}`,
    url: typeof offEntry.cancelled.source === 'string' && /^https:\/\//.test(offEntry.cancelled.source) ? offEntry.cancelled.source : null,
    note: typeof offEntry.cancelled.note === 'string' ? offEntry.cancelled.note : null,
  } : null;
  const run = occ && !cancelled ? runFactsOf(entry) : null;
  // The show's doors out, "Tix $69 · Info" (events.js linksOf): only from
  // the entry this card IS. A card that knows only a name (a list,
  // an old link's notes sheet) takes its when and where from the grid, so
  // borrowing another show's links by name would put an afters' tickets under
  // a festival set (the review of #29: Overmono "Sun · Warehouse" with the
  // Public Works Tixr link). A festival's grid sets carry none.
  const links = linksOf(offEntry || entry, { cancelled: !!cancelled });
  if (cancelled) time = null;
  // The long form: when · day · where · which weekend. For a run member the
  // clock in WHEN is the venue's window, not the guessed slot (LOCKED copy,
  // Kevin 2026-09-01: "Sun · Runs 10 PM – 2 AM", then the order on its own
  // line as a door to the poster); a guess with no window keeps the tilde.
  // One clock for every shape — a dated show reads it the same way.
  const clock = run && run.window ? run.window : `${run && run.approx ? '~' : ''}${timeRange(time)}`;
  // WHERE comes from the occurrence's own venue when it has one, and only
  // falls back to parsing the legacy "Thu · Venue" stage string when it does
  // not (MODEL-V4 §6: "the structured pair wins when present"). ONE place
  // decides; nothing downstream re-derives a place from a string.
  //
  // WHAT SAYS WHEN depends on what the show is. A dated show has no weekday
  // label to borrow, so its own date speaks: "Thu · Oct 1 · Doors 7 PM". An
  // EVENT's stage carries the night — say when, then where, once. Anything
  // else is a day on the festival's own axis, and the day follows the clock.
  let when, where;
  // A city season's show (2026-09-25) says its start AND its doors — the
  // festival rule above lets a run's window stand in for the clock, and a
  // season show is never a run, so "Fri · Oct 9 · 8 PM · Doors 7 PM".
  const seasonShow = !!(date && entry && isSeason(fest));
  if (seasonShow) {
    when = [shortDateLabel(date), cancelled ? null : timeRange(time), !cancelled && entry.doors ? `Doors ${entry.doors}` : null].filter(Boolean).join(' · ');
    where = venue || '';
  } else if (date) {
    when = [shortDateLabel(date), clock].filter(Boolean).join(' · ');
    where = venue || '';
  } else if (stage && stage.includes(' · ')) {
    const bits = stage.split(' · ');
    when = [bits[0], clock].filter(Boolean).join(' · ');
    where = venue || bits.slice(1).join(' · ');
  } else {
    when = [timeRange(time), day ? shortDay(fest, day) : null].filter(Boolean).join(' · ');
    where = venue || stage || '';
  }
  // Cancelled leads WHEN, where the clock would be: "Cancelled · Sat".
  if (cancelled) when = ['Cancelled', when].filter(Boolean).join(' · ');
  // The weekend rides WHEN as plain text — a tag at the row's end read as the
  // resting chip flipping sides (Kevin, 2026-08-30); words don't flip.
  if (weekend) when = [when, weekend].filter(Boolean).join(' · ');
  const mapUrl = (where && fest.venues && fest.venues[where]) || null;
  return {
    ...(seasonShow ? seasonFactsOf(fest, entry, { cancelled: !!cancelled, now: ctx.now || new Date() }) : {}),
    name: artistName, day, stage, time, weekend, when, where, mapUrl,
    approx: !!(run && run.approx),
    order: run && run.orderText ? { text: run.orderText, url: run.orderUrl, confirmed: run.confirmed } : null,
    cancelled,
    people, background, animated, nameColor: nameColor(people), subColor: subColor(people),
    noteCount: model.noteCount(state.crewDoc, ctx.fid, 'artist', artistName),
    spotify,
    links,
  };
}

// ---- a season show's own lines (2026-09-25, claude-plans/2026-09-25-season-v0/UX.md) ----
// "The zoom answers 'should I go, and how'": who else is on the bill, when the
// tickets go on sale while that is still ahead (and any presale before it),
// and the artist's other nights in the season — the pick covers them all
// (Kevin's call: one pick per artist). Only a season's shows carry these; a
// festival's zoom is exactly what it was.
const BILL_MAX = 3;
// The billing as the listing printed it, when it changes what the show is —
// "ACL TV Taping: Lola Young", "Olivia Rodrigo Night", "she's green w/
// Witches Exist & smush" (Witches Exist is the support). A billing that just
// leads with the artist's own name ("Denis O'Donnell at Hole in the Wall")
// says nothing the card does not, so it stays quiet. Compared folded:
// case, accents and the curly apostrophe a source prints for a straight one.
const plain = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[‘’]/g, "'").toLowerCase().trim();
function billOf(entry) {
  const lines = [];
  // A play or a touring musical in a city season says so first (Kevin,
  // 2026-11-29: "We're doing theatre shows too yeah?"): its name is the
  // show's, never an artist's, and the Spotify sync has nothing to match.
  if (entry.genre === 'theatre') lines.push('Theatre');
  if (typeof entry.billedAs === 'string' && entry.billedAs.trim() && !plain(entry.billedAs).startsWith(plain(entry.name))) lines.push(entry.billedAs.trim());
  const w = Array.isArray(entry.with) ? entry.with.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim()) : [];
  if (w.length) {
    const shown = w.slice(0, BILL_MAX);
    const more = w.length - shown.length;
    lines.push(`with ${more ? `${shown.join(', ')} +${more}` : listOf(shown)}`);
  }
  return lines.length ? lines : null;
}
// "Fri · Oct 2 · 10 AM" in the season's own zone (Austin's on-sale is Austin's
// 10 AM wherever you are), or null for a time that does not parse.
// Every season card's facts ask this (factsFor is the resting card's model
// too), so the formatter is built once per zone, never per card.
// The sale moments are the season's clock (Austin's 10 AM is 10 AM in
// Austin), shown to people anywhere — so the zone says itself: "10 AM CT"
// (Intl's generic short name; an engine without it gets "CDT"-style, and one
// without either gets the time alone).
const saleFormats = new Map();
const saleFormat = (timeZone) => {
  const key = timeZone || '';
  if (!saleFormats.has(key)) {
    const opts = { timeZone: timeZone || undefined, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
    let f = null;
    for (const zone of ['shortGeneric', 'short', null]) {
      try { f = new Intl.DateTimeFormat('en-US', zone ? { ...opts, timeZoneName: zone } : opts); break; } catch { /* the next form */ }
    }
    saleFormats.set(key, f);
  }
  return saleFormats.get(key);
};
function saleClock(isoStamp, timeZone) {
  const at = new Date(isoStamp);
  if (Number.isNaN(at.getTime())) return null;
  try {
    const p = Object.fromEntries(saleFormat(timeZone).formatToParts(at).map((x) => [x.type, x.value]));
    const zone = timeZone && p.timeZoneName ? ` ${p.timeZoneName}` : '';
    return { at, text: `${p.weekday} · ${p.month} ${p.day} · ${p.hour}${p.minute && p.minute !== '00' ? `:${p.minute}` : ''} ${p.dayPeriod}${zone}` };
  } catch { return null; }
}
// The tickets' own timeline, only while some of it is still ahead: the first
// presale still to come, then the general on-sale. Sold out says so instead;
// a cancelled show has no tickets to talk about.
function saleOf(entry, { cancelled, now, timeZone }) {
  if (cancelled) return null;
  if (entry.soldOut === true) return ['Sold out'];
  const lines = [];
  const pre = (Array.isArray(entry.presales) ? entry.presales : [])
    .map((p) => (p && typeof p.start === 'string' ? saleClock(p.start, timeZone) : null))
    .filter((c) => c && c.at > now)
    .sort((a, b) => a.at - b.at)[0];
  const sale = typeof entry.onSale === 'string' ? saleClock(entry.onSale, timeZone) : null;
  if (pre && (!sale || pre.at < sale.at)) lines.push(`Presale ${pre.text}`);
  if (sale && sale.at > now) lines.push(`On sale ${sale.text}`);
  return lines.length ? lines : null;
}
// The other nights by the same name still ahead — "Also Sat Oct 3 · Sun Oct 11
// at Mohawk" — the place said only where it differs from this card's.
const ALSO_MAX = 3;
function alsoOf(fest, entry, now) {
  // The file's shows by that name, from the index events.js keeps per file.
  const named = entriesNamed(fest, entry.name);
  if (named.length < 2) return null;
  const today = festivalClock(now, fest.timezone || null).iso;
  const others = named.filter((a) => a !== entry && !isCancelled(a) && !isUnlisted(a)
    && dateOf(a) && dateOf(a) >= today && !(dateOf(a) === dateOf(entry) && venueOf(a) === venueOf(entry)))
    .sort((a, b) => (dateOf(a) < dateOf(b) ? -1 : 1));
  if (!others.length) return null;
  const night = (a) => {
    const iso = dateOf(a);
    const here = venueOf(a) && venueOf(a) !== venueOf(entry) ? ` at ${venueOf(a)}` : '';
    return `${weekdayOfIso(iso) || ''} ${shortDate(iso)}${here}`.trim();
  };
  const shown = others.slice(0, ALSO_MAX).map(night);
  return `Also ${shown.join(' · ')}${others.length > ALSO_MAX ? ` +${others.length - ALSO_MAX}` : ''}`;
}
function seasonFactsOf(fest, entry, { cancelled, now }) {
  return {
    bill: billOf(entry),
    sale: saleOf(entry, { cancelled, now, timeZone: fest.timezone || null }),
    also: alsoOf(fest, entry, now),
  };
}

// The who-row: how much everyone wants this set (Kevin, 2026-09-23 — "cool
// blended chips if multiple people have the same vote ... in a wrapping row
// rather than a stack", then "aura and names: best mix of style and clarity").
// ONE chip per level anyone chose — MUST, then three bars, two, one — loudest
// first, in one wrapping row, so a crew of fifteen is at most four chips, not
// fifteen pills. Inside a chip: the card meter's own glyph (the same bars and
// the same MUST as wall.js meterChip, one set of CSS), then first names — You
// first when you are in it, the others alphabetically, two at most, then
// "+n". The fill is the card's
// own aura mix of the people at that level (aura.js auraLayers) over a scrim;
// one person alone is just their colour. The chip you are in wears `.you` (the
// white edge that means you everywhere). Every chip keeps `.f-pill` and says
// its level in `data-level`: the bloom cascade finds the chips as it found the
// pills, and the refresh matches a chip across a pick by its level (partKey),
// so a chip that stays slides and a level that appears grows in.
// Canvas and the rounds that led here: claude-plans/2026-09-23-rating-canvas.
const CHIP_NAMES = 2;
const listOf = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const firstWord = (name) => name.trim().split(/\s+/)[0];
// A first name, unless another member of the crew starts with the same word
// ("Drew Smith" and "Drew Jones"): then the whole name, which the 7em cap
// still ellipsizes. Compared by NAME, never by object — the people handed in
// here are rebuilt per render (aura.initialFor's identity trap).
const shownName = (p, crew) => {
  if (p.isYou) return 'You';
  const first = firstWord(p.name);
  const shared = crew.some((n) => n !== p.name && firstWord(n).toLowerCase() === first.toLowerCase());
  return shared ? p.name.trim() : first;
};
// `crew`: every active member's name (whose first words could collide);
// defaults to the pickers themselves.
export function whoChips(people, crew = people.map((p) => p.name)) {
  const chips = [];
  for (const level of [4, 3, 2, 1]) {
    const here = people.filter((p) => p.level === level);
    if (!here.length) continue;
    // You lead your own chip; everyone else alphabetically. NOT the doc's
    // order: the crew doc is Postgres jsonb, which stores keys shortest-first,
    // so "the order they picked in" is not what arrives — and a local pick
    // and the server's echo would disagree, swapping names under your eyes.
    const others = here.filter((p) => !p.isYou).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    const members = [...here.filter((p) => p.isYou), ...others];
    chips.push({
      level,
      members,
      you: members.some((p) => p.isYou),
      names: members.slice(0, CHIP_NAMES).map((p) => shownName(p, crew)),
      more: Math.max(0, members.length - CHIP_NAMES),
      label: `${LEVEL_LABELS_V4[level]}: ${listOf(members.map((p) => (p.isYou ? 'You' : p.name)))}`,
    });
  }
  return chips;
}
// --page (#0C0A14) at .28: the aura layers fade to transparent at their edges,
// and a chip sits on the grown card's own aura, so its body needs a little
// ground of its own for the names to read.
const CHIP_SCRIM = 'rgba(12, 10, 20, .28)';
// One person alone is their own colour, as bright as their level — the
// aura's own step up (.5/.75/1 for picks, 1 for must), set a notch softer and
// over the same scrim as a blend, so white names read on the lightest hues
// (amber, lime, aqua): a tap that carries a chip from ×2 to ×3 deepens it.
const SOLO_ALPHA = { 1: 0.45, 2: 0.6, 3: 0.72, 4: 0.85 };
function levelGlyph(level) {
  const g = document.createElement('span');
  g.setAttribute('aria-hidden', 'true');
  if (level === 4) {
    g.className = 'must';
    g.textContent = 'MUST';
    return g;
  }
  g.className = 'bars';
  for (let i = 1; i <= 3; i++) {
    const b = document.createElement('span');
    b.className = 'bar' + (i <= level ? ' on' : '');
    g.appendChild(b);
  }
  return g;
}
export function whoPills(facts) {
  const row = document.createElement('div');
  row.className = 'f-who';
  row.setAttribute('role', 'list');
  let crew;
  try { crew = state.activePeople().map(([n]) => n); } catch { crew = facts.people.map((p) => p.name); }
  for (const chip of whoChips(facts.people, crew)) {
    const c = document.createElement('span');
    c.className = 'f-pill' + (chip.you ? ' you' : '');
    c.dataset.level = String(chip.level);
    // Who is in it — the refresh's motion reads this to tell a chip you
    // joined from one you left (who-motion.js). Names, never tokens.
    c.dataset.people = JSON.stringify(chip.members.map((p) => p.name));
    c.setAttribute('role', 'listitem');
    c.setAttribute('aria-label', chip.label);
    // The fill is its own layer, under the glyph and the names, so a chip's
    // width can change as the fill's scale (who-motion.js) without ever
    // stretching a name — and so the fill, not a fact, is the one thing
    // that may crossfade.
    const fill = document.createElement('span');
    fill.className = 'f-fill';
    fill.setAttribute('aria-hidden', 'true');
    const solo = hslOf(chip.members[0].colorIndex, SOLO_ALPHA[chip.level]);
    fill.style.background = chip.members.length === 1
      ? `linear-gradient(${solo}, ${solo}), ${CHIP_SCRIM}`
      : `${auraLayers(chip.members)}, ${CHIP_SCRIM}`;
    const names = document.createElement('span');
    names.className = 'f-names';
    names.setAttribute('aria-hidden', 'true');
    chip.names.forEach((n, i) => {
      if (i) {
        const dot = document.createElement('span');
        dot.className = 'f-sep';
        dot.textContent = '·';
        names.appendChild(dot);
      }
      const who = chip.members[i];
      const nm = document.createElement('span');
      nm.className = 'f-nm' + (who.isYou ? ' you' : '');
      nm.dataset.person = who.name; // a name moves as itself across chips (who-motion.js)
      nm.dataset.color = hslOf(who.colorIndex, 0.6); // the bud under it when it crosses
      nm.textContent = n;
      names.appendChild(nm);
    });
    if (chip.more) {
      const more = document.createElement('span');
      more.className = 'f-more';
      more.dataset.level = String(chip.level);
      more.textContent = `+${chip.more}`;
      names.appendChild(more);
    }
    c.append(fill, levelGlyph(chip.level), names);
    row.appendChild(c);
  }
  return row;
}

const BOOKMARK_PATH = 'M1 1h8v11l-4-3-4 3z';
function bookmark() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '7'); svg.setAttribute('height', '9'); svg.setAttribute('viewBox', '0 0 10 13');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', BOOKMARK_PATH); path.setAttribute('fill', '#fff');
  svg.appendChild(path);
  return svg;
}

// The chips line: the SAME notes door the resting card carries (grown), and
// the Spotify chip with its flag sitting left of the word "following".
export function factChips(facts, { onOpenNotes = null, notesChip = true } = {}) {
  const row = document.createElement('div');
  row.className = 'f-chips';
  if (!notesChip) { if (facts.spotify) spotChip(row, facts); return row; }
  row.appendChild(notesDoor(facts, onOpenNotes, '+ note'));
  if (facts.spotify) spotChip(row, facts);
  return row;
}

// The notes door: a button when there is somewhere to go, a span otherwise.
// It stays `button.f-chip.notes` wherever it stands — the zoom's Tab handoff,
// the refresh's slide and the v89 first-tap fix all find it by that.
function notesDoor(facts, onOpenNotes, emptyLabel) {
  const notes = document.createElement(onOpenNotes ? 'button' : 'span');
  notes.className = 'f-chip notes';
  notes.textContent = facts.noteCount ? `${facts.noteCount} note${facts.noteCount === 1 ? '' : 's'}` : emptyLabel;
  if (onOpenNotes) {
    notes.type = 'button';
    notes.setAttribute('aria-label', facts.noteCount
      ? `${facts.noteCount} note${facts.noteCount === 1 ? '' : 's'} for ${facts.name}`
      : `Add a note for ${facts.name}`);
    notes.addEventListener('click', (e) => { e.stopPropagation(); onOpenNotes(facts.name); });
  }
  return notes;
}

// The zoom's own row (v92 — Kevin, 2026-09-25): [ − | + note | + ], the same
// three doors for everyone, on every hand — one segmented pill (the button
// study's winner, v3.css .f-step-row), each a third whose reach runs out to
// the card's edges, so there is no dead gap and no miss that lands on the
// card behind.
//   A member steps their level: + raises it through picked 1–3 to must and
//   stops there, − lowers it toward not picked and stops there — never a
//   wraparound, which is the tap cycle's job on the resting card (unchanged).
//   A door with nowhere to go is disabled, not hidden, so the row never
//   reflows under a thumb that is still tapping.
//   A guest has no level: all three ask who they are (the join shelf naming
//   the artist), and only + carries a pick through the join.
// step: { level, guest, onStep(dir) }
export const STEP_WORDS = {
  less: (name) => `Less for ${name}`,
  more: (name) => `More for ${name}`,
  must: (name) => `Must for ${name}`,
  note: '+ note', // the same words as the notes chip everywhere else ("2 notes" once there are some)
};
// `notesBetween`: the zoom's row carries the notes door between − and + (its
// default). The shelf's carries nothing there — its thread is already open
// underneath, and your level is on your own chip in the who-row just above
// (Kevin, 2026-09-26: the meter it once had there was "a 2nd copy").
function stepRow(facts, { onOpenNotes = null, step, notesBetween = true }) {
  const row = document.createElement('div');
  row.className = 'f-chips f-step-row';
  const side = (dir) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `f-step ${dir < 0 ? 'minus' : 'plus'}`;
    b.disabled = !step.guest && (dir < 0 ? step.level <= 0 : step.level >= 4);
    b.setAttribute('aria-label', dir < 0 ? STEP_WORDS.less(facts.name)
      : (!step.guest && step.level >= 3 ? STEP_WORDS.must(facts.name) : STEP_WORDS.more(facts.name)));
    const glyph = document.createElement('span');
    glyph.className = 'f-step-dot'; // the glyph dims when the door has nowhere to go; the third keeps its place
    glyph.textContent = dir < 0 ? '\u2212' : '+';
    b.appendChild(glyph);
    b.addEventListener('click', (e) => { e.stopPropagation(); if (!b.disabled) step.onStep(dir); });
    return b;
  };
  if (notesBetween) row.append(side(-1), notesDoor(facts, onOpenNotes, STEP_WORDS.note), side(1));
  else row.append(side(-1), side(1));
  return row;
}

// What − and + do for this viewer, on the zoom's row and on the shelf's: a
// member steps their level through ctx.onStep (`stepped` wraps it with the
// surface's own care); a guest's doors ask who they are (ctx.onGuestAsk,
// naming what the press meant — 'pick' for +, 'less' for −), and only + carries
// a pick through the join. Null when the ctx offers neither (an older host).
function stepBase(artist, ctx, stepped) {
  if (!ctx) return null;
  if (!ctx.meName) {
    if (!ctx.onGuestAsk) return null;
    return { guest: true, level: 0, onStep: (dir) => ctx.onGuestAsk(artist, dir > 0 ? 'pick' : 'less') };
  }
  if (!ctx.onStep) return null;
  return { guest: false, level: ((ctx.picks && ctx.picks[artist]) || {})[ctx.meName] || 0, onStep: stepped };
}

function spotChip(row, facts) {
  const sp = document.createElement('span');
  sp.className = 'f-chip spot';
  if (facts.spotify.songs) sp.append(`${facts.spotify.songs} liked song${facts.spotify.songs === 1 ? '' : 's'}`);
  if (facts.spotify.followed) {
    if (facts.spotify.songs) sp.append(' · ');
    sp.appendChild(bookmark());
    sp.append(' following');
  }
  row.appendChild(sp);
}

// A place, said once: a pin and a name that open the map when the festival
// file knows where the place is (`venues[name]`, or the fest's own
// `locationUrl`), plain text when it doesn't. ONE builder for every home a
// place has — the zoomed card's WHERE line, the wall header's venue, the
// Settings fest card (Kevin, 2026-08-31: "main stage addresses in settings
// across all fests… a clickable location link"). A door, never a pick — the
// click stops here, same discipline as the notes chip.
export function placeDoor(text, url, className) {
  const w = document.createElement(url ? 'a' : 'span');
  w.className = className;
  if (url) {
    w.href = url;
    w.target = '_blank';
    w.rel = 'noopener';
    w.setAttribute('aria-label', `${text} — open the map`);
    w.addEventListener('click', (e) => e.stopPropagation());
    const pin = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    pin.setAttribute('class', 'pin'); pin.setAttribute('width', '9'); pin.setAttribute('height', '12'); pin.setAttribute('viewBox', '0 0 10 14');
    pin.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M5 0C2.2 0 0 2.2 0 5c0 3.7 5 9 5 9s5-5.3 5-9c0-2.8-2.2-5-5-5zm0 7a2 2 0 1 1 0-4 2 2 0 0 1 0 4z');
    path.setAttribute('fill', 'currentColor');
    pin.appendChild(path);
    w.appendChild(pin);
  }
  w.append(text);
  return w;
}

// The fest's own place line — "Pier 80 · September 26–27, 2026 · doors 1 PM"
// — with the venue as a door when `locationUrl` is known. A subtitle can
// carry an aside after the venue ("Zilker Park · both weekends"); only the
// venue is the door, the aside stays text. ONE builder for the wall header
// and the Settings fest card, so they can never say different things.
export function festPlaceLine(fest, className = 'fest-place', now = new Date()) {
  const frag = document.createDocumentFragment();
  // A city season describes itself by its window and when the feed last read
  // it — "Dec 2026 – Feb 2027 · updated Sep 25" (events.js seasonLine, the one
  // builder every list shares). Its name already says the city.
  if (isSeason(fest)) { frag.append(seasonLine(fest, now)); return frag; }
  const bits = [];
  const [venue, ...aside] = (fest.subtitle || '').split(' · ');
  const place = venue || fest.location || '';
  if (place) bits.push(placeDoor(place, fest.locationUrl || null, className));
  for (const a of aside) if (a) bits.push(a);
  if (fest.dates) bits.push(fest.dates);
  bits.forEach((b, i) => { if (i) frag.append(' · '); frag.append(b); });
  return frag;
}

// The grown lines — WHEN (with the weekend's quiet tag) · WHERE (a door to
// the map when the festival names the venue) · the who-row · the chips — in
// ONE builder, because the sheet header and the zoomed card must never
// drift apart again (the two-renderers disease, 2026-08-30).
// The order line of a back-to-back run — "Guessing they’re 3rd of 4" — is a
// DOOR to the poster or ticket page the order came from, the way a venue is
// a door to its map (same discipline: the click stops here, never a pick).
// Once the venue posts the order the word goes and the door stays.
// The cancellation's "Announced Sep 21" is the same kind of door, to the
// report it came from.
function sourceDoor({ text, url, at }, className, why) {
  const w = document.createElement(url ? 'a' : 'span');
  w.className = className;
  if (url) {
    w.href = url;
    w.target = '_blank';
    w.rel = 'noopener nofollow'; // nofollow is JamBase's rule for a show's links (wall.js sourceCredit)
    // Nobody sees the seller (events.js, 2026-09-26) — but the accessible
    // label may still name it ("Tix $69 — buy tickets at AXS"), since that
    // is not something a sighted person reads off the card.
    w.setAttribute('aria-label', at ? `${text} — ${why} at ${at}` : `${text} — ${why}`);
    w.addEventListener('click', (e) => e.stopPropagation());
  }
  w.textContent = text;
  return w;
}
const orderDoor = (order) => sourceDoor(order, 'f-order', 'open where the order came from');
// A pair's separator: shown only when the pair sits on one line.
function pairSep() {
  const dot = document.createElement('span');
  dot.className = 'f-sep';
  dot.textContent = '·';
  dot.setAttribute('aria-hidden', 'true');
  return dot;
}

// Each pair (the window · the order; the place · the doors out) goes on ONE
// line where it fits the card's column, and stacks where it does not — never
// wrapping inside an item, never leaving a separator at a line's end. Tried
// on one line, then read: one layout to write, one to read, one to settle.
// Runs wherever the zoom lays itself out (a bloom, a refresh). A sheet's card
// never runs it and keeps the stacked form.
function fitPairs(root) {
  const pairs = [...root.querySelectorAll('.f-pair')];
  if (!pairs.length) return;
  for (const p of pairs) p.classList.add('inline');
  const over = pairs.filter((p) => p.scrollWidth > p.clientWidth + 0.5);
  for (const p of over) p.classList.remove('inline');
}

// The standing zoom, laid out again from its rules: its size (the screen's
// width decides a finger's zoom), its pairs, its place. For what changes the
// measures under an open zoom — the viewport (a rotation, a resized window)
// and a late font (Inter landing after the zoom opened draws every
// statement wider; wall.js refits its cards for the same reason). One pass
// per frame, and nothing at all with no zoom open.
function relayoutZoom(z) {
  if (zoomed !== z || !z.el.isConnected) return;
  sizeSlot(z.slot, rect(z.el), doorsOf(z));
  fitPairs(z.card);
  place(z.slot, z.el);
}
let fontRaf = 0;
function refitForFonts() {
  if (!zoomed || fontRaf) return;
  fontRaf = requestAnimationFrame(() => { fontRaf = 0; if (zoomed) relayoutZoom(zoomed); });
}
let fontsWatched = false;
function watchFonts() {
  if (fontsWatched || typeof document === 'undefined' || !document.fonts) return;
  fontsWatched = true;
  const f = document.fonts;
  if (typeof f.addEventListener === 'function') f.addEventListener('loadingdone', refitForFonts);
  if (f.ready && typeof f.ready.then === 'function') f.ready.then(refitForFonts, () => {});
}

// "Tix $69 · Info": the show's doors out, one row under WHERE. Each is a
// sourceDoor, so a click opens the page and never reaches the card's pick (a
// click on the zoom picks, by design).
function linksRow(links) {
  const row = document.createElement('div');
  row.className = 'f-links';
  links.forEach((l, i) => {
    if (i) {
      const dot = document.createElement('span');
      dot.className = 'f-dot';
      dot.textContent = '·';
      dot.setAttribute('aria-hidden', 'true');
      row.appendChild(dot);
    }
    row.appendChild(sourceDoor(l, `f-link ${l.kind}`, l.kind === 'tix' ? 'buy tickets' : 'open the show page'));
  });
  return row;
}

// A season show's quiet line: the bill, the sale, the other nights — plain
// text in the WHEN family's voice. `lines` stack in one piece, like a run's
// window and order, so the bloom and the refresh move them as one.
function quietLine(className, lines) {
  const row = document.createElement('div');
  row.className = `f-quiet ${className}`;
  for (const text of [].concat(lines)) {
    const s = document.createElement('span');
    s.textContent = text;
    row.appendChild(s);
  }
  return row;
}

function grownBlock(facts, { onOpenNotes = null, notesChip = true, doorsBelow = false } = {}) {
  const grown = document.createElement('div');
  grown.className = 'f-grown';
  // Who else is on the bill sits right under the name it follows.
  if (facts.bill) grown.appendChild(quietLine('f-bill', facts.bill));
  if (facts.when) {
    const sub = document.createElement('div');
    sub.className = 'f-sub';
    if (facts.cancelled) {
      // Cancelled, then when it was announced (a door to the report), then
      // what happened around it — in ONE .f-sub, like a run's two lines, so
      // the bloom and the refresh move it as one piece.
      sub.classList.add('f-stack');
      const line = document.createElement('span');
      line.className = 'f-when';
      line.textContent = facts.when;
      sub.append(line, sourceDoor(facts.cancelled, 'f-cancel', 'open the report'));
      if (facts.cancelled.note) {
        const note = document.createElement('span');
        note.className = 'f-note';
        note.textContent = facts.cancelled.note;
        sub.appendChild(note);
      }
    } else if (facts.order) {
      // The window and the order in ONE .f-sub (the bloom's cascade and the
      // refresh bookkeeping both key on a single WHEN element, so the pair
      // travels as one piece) — a PAIR: one line when both fit, stacked
      // when they do not, never broken inside either (fitPairs).
      sub.classList.add('f-stack', 'f-pair');
      const line = document.createElement('span');
      line.className = 'f-when';
      line.textContent = facts.when;
      sub.append(line, pairSep(), orderDoor(facts.order));
    } else {
      sub.textContent = facts.when;
    }
    grown.appendChild(sub);
  }
  // WHERE and the show's doors out: a pair too (the place, then Tix · Info as
  // one unit that never splits), one line where they fit (Kevin, 2026-09-26:
  // "never line-break inside a statement… don't stack four items just
  // because we allowed multiple rows").
  const where = facts.where ? placeDoor(facts.where, facts.mapUrl, 'f-where') : null;
  const links = facts.links ? linksRow(facts.links) : null;
  if (where && links) {
    const pair = document.createElement('div');
    pair.className = 'f-pair f-place';
    pair.append(where, pairSep(), links);
    grown.appendChild(pair);
  } else if (where) grown.appendChild(where);
  else if (links) grown.appendChild(links);
  // Under the doors to the tickets, when they go on sale; then the other
  // nights this pick also covers (a city season's show).
  if (facts.sale) grown.appendChild(quietLine('f-sale', facts.sale));
  if (facts.also) grown.appendChild(quietLine('f-also', facts.also));
  // The who-row only when there are people: a pill arriving after a tap
  // slides in and its neighbours make room (the designed event). A reserved
  // empty row was tried on 2026-09-01 to keep the venue door from sliding
  // under a resting cursor after the first pick, and it left a ~34px hole on
  // every UNPICKED grown card — the common view. Reverted; the still-hand
  // answer belongs to the zoom's placement (PROGRESS, round-2 follow-up).
  if (facts.people.length) grown.appendChild(whoPills(facts));
  // In a zoom with its door row the notes door lives in that row (stepRow,
  // the card's floor); the Spotify chip is a fact and stays up here.
  const chips = factChips(facts, { onOpenNotes, notesChip: notesChip && !doorsBelow });
  if (chips.childNodes.length) grown.appendChild(chips);
  return grown;
}

// One builder, two homes: the name on the wash, then the grown lines (sub,
// who-row, chips) in one block so the zoom can fade them as a group. The
// aura string already ends in the opaque card base, so the same background
// covers whatever sits under the grown card. (Appending a second colour
// layer made the shorthand invalid and every zoomed card went black —
// caught on the 2026-08-30 preview.)
function factsCard(facts, { className, onClose = null, onOpenNotes = null, notesChip = true, step = null }) {
  const card = document.createElement('div');
  card.className = className + (facts.animated ? ' animated' : '') + (facts.cancelled ? ' cancelled' : '');
  card.style.background = facts.background;
  const grain = document.createElement('span');
  grain.className = 'card-grain';
  card.appendChild(grain);
  if (onClose) {
    const close = document.createElement('button');
    close.className = 'sheet-close';
    close.setAttribute('aria-label', 'Close');
    close.textContent = '✕';
    close.addEventListener('click', onClose);
    card.appendChild(close);
  }
  const name = document.createElement('div');
  name.className = 'f-name' + (facts.cancelled ? ' struck' : '');
  name.textContent = facts.name;
  card.appendChild(name);
  const grown = grownBlock(facts, { onOpenNotes, notesChip });
  card.appendChild(grown);
  // The shelf's − and + in the card's two bottom corners, level with its last
  // line (v3.css .sheet-card.steps): they cost the card no line of its own.
  if (step) {
    card.classList.add('steps');
    card.appendChild(stepRow(facts, { step, notesBetween: false }));
  }
  return card;
}

// The sheet header: the grown card once more, larger, breathing only when the
// card would (.animated — reduced-motion and low-power still win globally).
// `notesChip: false` drops the notes chip from the row and keeps Spotify — for
// the artist sheet, where the thread is already open underneath (MODEL-V4 §4,
// Kevin 2026-09-17: "confusing there cause we're already in notes"). The
// ZOOMED card on the wall keeps its chip: that one is a door to here.
// `step` (the tap change, 2026-09-26): the shelf's − and + — the one place a
// finger picks now (shelfStep builds it), in the card's bottom corners.
export function sheetCard(facts, { onClose, onOpenNotes = null, notesChip = true, step = null } = {}) {
  return factsCard(facts, { className: 'sheet-card', onClose, onOpenNotes, notesChip, step });
}

// The shelf's step (the tap change, 2026-09-26): what − and + do on the notes
// shelf's card. A member's press steps through ctx.onStep, then `stepped()`
// lets the shelf redraw its card in place (refreshSheetCard); a guest's asks
// who they are, like the zoom's.
export function shelfStep(artist, ctx, stepped) {
  return stepBase(artist, ctx, (dir) => {
    ctx.onStep(artist, dir);
    if (stepped) stepped(dir);
  });
}

// A step on the shelf redraws its card IN PLACE — the zoom's refresh grammar
// (refreshZoomInner), on the sheet: the new wash fades in under the old, every
// piece that stayed slides from where it was, a who-chip that appeared grows
// in (who-motion.js), and the − and + NEVER move under the finger that is
// stepping. They are the card's floor (its bottom corners) and everything else
// stands above them, so a first + that brings the who-row makes the card
// taller UPWARD: a bottom sheet
// sized to its content simply rises (nothing below the growth moves), and a
// sheet already at its full height and scrolled is scrolled by the same amount
// (`scroller`), so the row stays where the finger is. A focused − or + (a key)
// gets its focus back on the fresh row.
export function refreshSheetCard(card, facts, { onClose = null, notesChip = true, step = null, ctx = null, scroller = null } = {}) {
  if (!card || !card.isConnected) return;
  for (const a of card._anims || []) { try { a.cancel(); } catch { /* finished */ } }
  card._anims = [];
  whoSettle(card);
  for (const n of card.querySelectorAll('.sc-wash-old')) n.remove();
  const focused = card.contains(document.activeElement) ? document.activeElement : null;
  const focusSide = focused && focused.classList.contains('f-step') ? (focused.classList.contains('minus') ? 'minus' : 'plus') : null;
  const animate = canAnimate(card, ctx);
  // READS: where everything was.
  const before = animate ? snapshotParts(card) : null;
  const whoBefore = animate ? whoSnapshot(card) : null;
  const rowWas = card.querySelector('.f-step-row');
  const rowTop = rowWas ? rect(rowWas).top : null;
  const shelfWas = animate && scroller ? rect(scroller) : null;
  const oldBg = card.style.background;
  const oldAnimated = card.classList.contains('animated');
  const oldPos = animate && oldAnimated ? window.getComputedStyle(card).backgroundPosition : '';
  // WRITES: the card's own node stays (its breathing wash keeps its phase);
  // its class, wash and parts are the fresh card's.
  const fresh = sheetCard(facts, { onClose, notesChip, step });
  card.className = fresh.className;
  card.style.background = fresh.style.background;
  card.replaceChildren(...fresh.childNodes);
  const row = card.querySelector('.f-step-row');
  if (scroller && row && rowTop !== null) {
    const dy = rect(row).top - rowTop;
    if (Math.abs(dy) >= 0.5) scroller.scrollTop += dy;
  }
  if (focusSide) {
    const again = card.querySelector(`.f-step.${focusSide}:not([disabled])`) || card.querySelector('.f-step:not([disabled])');
    if (again) again.focus({ preventScroll: true });
  }
  if (!animate) return;

  // READS again (one layout): where everything is now.
  const anims = [];
  const shelfNow = scroller ? rect(scroller) : null;
  const moves = [];
  for (const el of card.querySelectorAll(REFRESH_PART_SEL)) {
    const k = partKey(el);
    if (!k) continue;
    const was = before.get(k);
    const now = rect(el);
    moves.push({ el, was: was ? was.rect : null, now });
  }
  // The old wash lingers over the new one and thins away (the breathing
  // animation on the card carries on underneath).
  if (oldBg && oldBg !== card.style.background) {
    const wash = document.createElement('span');
    wash.className = 'sc-wash-old' + (oldAnimated ? ' animated' : '');
    wash.style.background = oldBg;
    if (oldPos) wash.style.backgroundPosition = oldPos; // where the breathing wash stood, held still while it thins
    wash.setAttribute('aria-hidden', 'true');
    card.insertBefore(wash, card.firstChild);
    const fade = wash.animate([{ opacity: 1 }, { opacity: 0 }], { duration: REFRESH_MS * 0.6, easing: EASE_SURFACE, fill: 'forwards' });
    fade.onfinish = () => wash.remove();
    fade.oncancel = () => wash.remove();
    anims.push(fade);
  }
  // A shelf that rose to make room reveals its new top edge rather than
  // jumping to it (the zoom's surface unclip): only where its bottom is the
  // screen's bottom (a phone) — a centred dialog grows both ways.
  if (shelfWas && shelfNow && shelfNow.top < shelfWas.top - 0.5 && Math.abs(shelfNow.bottom - window.innerHeight) < 2) {
    const d = shelfWas.top - shelfNow.top;
    anims.push(scroller.animate(
      [{ clipPath: `inset(${d}px -60px -60px -60px round 20px 20px 0 0)` }, { clipPath: 'inset(0px -60px -60px -60px round 20px 20px 0 0)' }],
      { duration: REFRESH_MS, easing: EASE_SURFACE },
    ));
  }
  let arrivals = 0;
  for (const { el, was, now } of moves) {
    if (was && now.width && now.height) {
      const a = mid(was), b = mid(now);
      if (Math.abs(a.x - b.x) > 0.5 || Math.abs(a.y - b.y) > 0.5) {
        anims.push(el.animate([{ transform: `translate(${a.x - b.x}px, ${a.y - b.y}px)` }, { transform: 'none' }], { duration: REFRESH_MS, easing: EASE_ARRIVE }));
      }
    } else if (!was) {
      anims.push(el.animate(
        [{ transform: 'scale(.55)', opacity: 0 }, { opacity: 1, offset: 0.45 }, { transform: 'none', opacity: 1 }],
        { duration: REFRESH_MS + 60, delay: 50 + arrivals * STAGGER_MS * 0.6, easing: EASE_ARRIVE, fill: 'both' },
      ));
      arrivals += 1;
    }
  }
  // Your level moves on your own chip in the who-row (who-motion.js): the
  // name travels to its level's chip, or a chip of your own grows in.
  anims.push(...whoMotion(card, whoBefore));
  card._anims = anims;
}

// ---- the zoom: the bloom (2026-08-30 rebuild — the storyboard lives in
// claude-plans/2026-08-30-zoom-storyboard.md) --------------------------------
// The grown card is drawn in its own fixed layer, centred on the resting
// card's centre; only the screen's left and right edges push the BOX inward,
// and even then it still GROWS from the resting centre (true
// transform-origin). The wall's layout is untouched, so siblings never move.
//
// The law with teeth: ONE rendering of every fact, ever. The overlay
// measures exactly one thing about the resting card — its box. Nothing
// inside it is measured, cloned or crossfaded. (The v53–v58 morph did all
// three — resting pieces cloned into the overlay and crossfaded against
// their grown twins — and every double-printed time, mis-registered line
// and stutter came from keeping two renderings of one fact in flight.)
// What carries the "same card growing" illusion instead: the overlay wears
// the SAME aura background and blooms from the same centre — colour and
// origin are what the eye reads, never glyph registration.
//
// The bloom: the overlay is a finished card from frame 0 — opaque, bordered
// and shadowed — and only the BOX grows, k→1 (scale, a touch of overshoot);
// underneath, the resting card's CONTENT steps back through CSS while its
// wash stays (no hole in the wall). It used to fade 0→1 as it grew, which put
// a translucent card over opaque neighbours for the length of the fade:
// Kevin's "tucks behind its neighbours" (2026-08-31, again 2026-09-16),
// MODEL-V4 §5.
// Inside, the grown lines cascade a beat apart, each from its own corner —
// WHEN and WHERE rise, the people slide in from the right where the colour
// marks live, notes and Spotify from the left where their numbers live.
// The way out is quick and plain. Transform and opacity only; one easing
// in, one easing out. A tap on the grown card PICKS from the first frame;
// its notes chip and the maps door are the only other controls.
export const ZOOM_IN_MS = 200;   // hover intent — open slower than you close (300 read as a beat too long, Kevin 2026-09-01)
export const ZOOM_OUT_MS = 260;  // hover-out grace before the close
const RADIUS = 8; // --r-card
const MIN_W = 216, MAX_W = 360, MIN_H = 132;
const DOORS_MIN_W = 288; // with the door row: thirds of 96px at the least

let zoomed = null;      // { el, artist, ctx, occ, source, onOpenNotes, slot, card, anims, cleanup }
let dismissedKey = null; // a zoom put away on purpose: its card's identity, until the mouse is elsewhere
let layer = null;
const exitingSlots = new Set(); // overlays still shrinking away — a NEW zoom clears them ALL
// Where the mouse last was — the only way to judge a zoom restored under a
// hand that is not moving. One passive listener for the module's lifetime.
let lastMouse = null;
// The card the HAND is on: the card (or the zoom standing on it) under the
// pointer the last time the mouse actually MOVED — its identity (cardKey),
// so it survives the repaints that replace every node. Content that moves
// under a still pointer is not the hand arriving (2026-09-24, the v87
// review): a click on NOW glides the page, a day tab jumps it, a wheel or a
// trackpad scrolls it, and the engines answer with boundary events at the
// pointer's own pixel — Chromium even before it reports the scroll, WebKit
// with a pointermove at that same pixel. Hover intent believed them, so
// whatever card slid under the resting pointer grew over the rail and ate
// the next click there as a pick (Skepta, cancelled, picked by a NOW tap).
// So an entry at the pixel the hand last moved to arms a card only if the
// hand was already on that card (a repaint swapping its node under a resting
// hand, which must keep hovering); any other card waits for the hand to
// actually move. The same shape as the touch ghost below: a pointer event is
// only a hand when the hand is where it says.
let handEl = null;
let handCard = null;
const stillHand = (e) => !!lastMouse && Math.abs(e.clientX - lastMouse.x) < 0.5 && Math.abs(e.clientY - lastMouse.y) < 0.5;
// Which input the person used LAST — a key or a pointer. The keyboard route
// (wireCardFocusZoom) opens on this, never on `:focus-visible`: measured in
// Chrome 152 with real input (2026-09-02), a click focuses a card without the
// pseudo-class, but any later keypress — Escape to put a zoom away counts —
// flips the still-focused card to :focus-visible, and the script `focus()`
// every pick makes (refreshCard hands focus to the fresh node) INHERITS it.
// So click · Escape · click on one card grew a KEYBOARD zoom, which by design
// ignores hover-out: "it won't close until I click out". WebKit reads script
// focus more liberally still, and jsdom cannot evaluate the selector at all.
// One rule the module owns, every engine agrees on, the suite can drive.
// Capture phase, so a handler that stops propagation cannot blind it; a lone
// modifier (Cmd-Tab back into the window) says nothing and is ignored.
let lastInput = 'pointer';
// The hand behind the last press. A FINGER (or a pen) on a card opens its
// shelf — the card's facts, − · + and the thread (the tap change, Kevin
// 2026-09-26: "a tap on mobile … shows the notes shelf (with full controls)
// rather than a zoom with a notes button"); a mouse click or a key picks, as
// ever. Decided by the hand, never the screen width: an iPad with a mouse
// behaves like a desktop. This is the LAST press, for hover and the keyboard
// route; what each CLICK means is judged per click, below (clickHand).
let lastPointerType = 'mouse';
export const fingerHand = () => lastInput === 'pointer' && (lastPointerType === 'touch' || lastPointerType === 'pen');
// Whether the last input was a key (app.js: a focused row a keyboard is on).
export const keyHand = () => lastInput === 'keyboard';
// The hand behind each CLICK (the tap change, 2026-09-26; its reviews by Sol 6).
// A FINGER (or a pen) opens the card's shelf; a MOUSE picks; a KEY's click on
// a native button or link is the keyboard's; a click with no pointer and no
// key of its own — VoiceOver's double-tap, Switch Control, Voice Control — is
// ASSISTIVE and opens the shelf like a finger (the shelf's labelled − · + is
// the better control, and a pick made unseen is the worst kind).
//   The click says most of this itself (a PointerEvent since Chrome 92,
// Firefox 129 and Safari 18.2): 'touch' or 'pen' is a finger, '' is no
// pointer at all — a key
// if an Enter or Space on this element led to it in this same turn, otherwise
// assistive. Those answers are the engine's, not ours to infer.
//   'mouse' is the one answer an engine gets wrong: WebKit — every iPhone —
// types the click that follows a finger's tap as "mouse" (measured in
// Playwright's WebKit, 2026-09-26, and on a real iPad in WebKit bug 324397,
// 2026-09-16: "every other input event carries pointerType=touch, and only
// the click and the mouseout that follows it say mouse"). So a 'mouse' click
// — and a click with no pointerType at all, from an engine older than those
// (iOS and Safari 18.1 and earlier, Firefox 128 and earlier) — is judged by
// the pointer press it answers: a press that has LIFTED, within ANSWER_MS,
// where the click lands on (or holds) both the press and the lift. (Not by
// pointerId: WebKit's click after a finger carries the MOUSE's id.) Each
// pointer keeps its own press — a finger and a mouse down together are two
// presses, never one, and a lift only ever finishes its own pointer's — the
// latest lift wins, and a click spends the press it answers. A 'mouse' click
// that answers no press opens the shelf: the safe side, where nothing is
// written.
const ANSWER_MS = 600;       // a lift older than this answers no click
const PRESS_KEEP = 8;        // pointers remembered at once
const presses = new Map();   // pointerId → { hand, target, up: { target, at } | null }
const holds = (e, n) => !!n && !!e.target && typeof e.target.contains === 'function' && e.target.contains(n);
function answeredPress(e) {
  const now = performance.now();
  let best = null;
  for (const [id, p] of presses) {
    if (p.up && now - p.up.at > ANSWER_MS) { presses.delete(id); continue; }
    if (p.up && holds(e, p.target) && holds(e, p.up.target) && (!best || p.up.at > best.p.up.at)) best = { id, p };
  }
  if (!best) return null;
  presses.delete(best.id);
  return best.p.hand;
}
let keyTurn = null;          // the element an Enter or Space went to, until the end of that turn
const keyedHere = (e) => !!keyTurn && (e.target === keyTurn || holds(e, keyTurn));
function handOf(e) {
  const t = e.pointerType;
  if (t === 'touch' || t === 'pen') { presses.delete(e.pointerId); return { hand: 'finger', by: 'type' }; }
  if (t === '') return keyedHere(e) ? { hand: 'keyboard', by: 'key' } : { hand: 'assistive', by: 'type' };
  if (t === undefined && keyedHere(e)) return { hand: 'keyboard', by: 'key' };
  const paired = answeredPress(e);
  return paired ? { hand: paired, by: 'press' } : { hand: 'assistive', by: 'none' };
}
const clickHands = new WeakMap();
export function clickHand(e) {
  const h = e ? clickHands.get(e) : null;
  if (h) return h;
  // A click this module never saw (dispatched outside the document): the
  // last hand, as before there was a per-click rule.
  return lastInput === 'keyboard' ? 'keyboard' : fingerHand() ? 'finger' : 'mouse';
}
// What Diagnostics says (sayHand, below): the hand behind the last press, key
// or click, and what decided the last click's (data-hand-by: the click's own
// type, the press it answered, a key, or nothing — the safe side).
let saidHand = null;
export const handNow = () => saidHand;
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn', 'AltGraph', 'OS', 'Hyper', 'Super', 'Symbol', 'NumLock', 'ScrollLock']);
// A finger leaves a GHOST of a mouse where it lifted (2026-09-23). WebKit
// follows a touch tap with a click whose pointerType is "mouse", and when the
// pick's refreshCard swaps a fresh card in under that spot, with trusted
// mouse-type pointerover/pointerenter there — measured in Playwright's
// WebKit, and the same family is on WebKit's tracker for iOS 26 (bug 214609,
// comment 6). Hover intent believed them: the card you had just TAPPED grew
// as a mouse zoom a phone can never hover out of, or whatever card scrolled
// under the spot did (the meter walk's "wrong card"). So after a touch or pen
// press, mouse events AT A SPOT A FINGER RECENTLY LANDED OR LIFTED arm
// nothing — both points, because a real tap drifts a few px between the two,
// and the last few taps, because one remembered point can be moved away from
// where the engine's ghost still sits. A mouse that moves off them all, or
// presses, is a hand again at once. A desktop never sees a finger, so never
// meets this. tests/zoom-touch-ghost.test.mjs.
let touchAt = [];
const GHOST_SLOP = 3;   // px — a ghost reports a finger's point to the pixel; a hand arrives from elsewhere
const GHOST_POINTS = 6; // the last three taps, landing and lift
const ghostly = (e) => touchAt.some((p) => Math.hypot(e.clientX - p.x, e.clientY - p.y) <= GHOST_SLOP);
const fingerAt = (e) => {
  touchAt.push({ x: e.clientX, y: e.clientY });
  if (touchAt.length > GHOST_POINTS) touchAt.shift();
};
if (typeof document !== 'undefined') {
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (touchAt.length) {
      if (ghostly(e)) return; // the ghost is not where the mouse is
      touchAt = [];
    }
    // A pointermove at the pixel the mouse already stood on is the engine
    // restating the hand after the page moved under it (WebKit does, after a
    // scroll), not the hand: it does not move the hand onto a new card.
    const moved = !stillHand(e);
    lastMouse = { x: e.clientX, y: e.clientY };
    if (moved) {
      const on = isInsideZoom(zoomed, e.target) ? zoomed.el : (e.target.closest?.('.card[data-artist]') || null);
      if (on !== handEl) { handEl = on; handCard = cardKey(on); }
    }
    // The stay-away mark lifts the moment the mouse is over anything but the
    // card it put away — that card's node, the fresh node a repaint put in its
    // place, or a zoom standing on it.
    if (dismissedKey) {
      const over = isInsideZoom(zoomed, e.target) ? zoomed.el : e.target.closest?.('.card[data-artist]');
      if (cardKey(over) !== dismissedKey) dismissedKey = null;
    }
  }, { passive: true, capture: true });
  // The hand, said on the page for Diagnostics (js/errlog.js reads it, the way
  // it reads the strip's data-follow): the next "my tap picked" report carries
  // its own evidence. Written only when it changes.
  const sayHand = (said = null, by = null) => {
    const h = said || (lastInput === 'keyboard' ? 'keyboard' : fingerHand() ? 'finger' : 'mouse');
    saidHand = h;
    const root = document.documentElement;
    if (!root) return;
    if (root.dataset.hand !== h) root.dataset.hand = h;
    if (by && root.dataset.handBy !== by) root.dataset.handBy = by;
  };
  document.addEventListener('pointerdown', (e) => {
    lastInput = 'pointer';
    lastPointerType = e.pointerType || 'mouse';
    // A new press on a pointer replaces that pointer's old one (it can never
    // be answered now); the oldest pointer goes first past a handful.
    presses.delete(e.pointerId);
    if (presses.size >= PRESS_KEEP) presses.delete(presses.keys().next().value);
    presses.set(e.pointerId, { hand: lastPointerType === 'mouse' ? 'mouse' : 'finger', target: e.target, up: null });
    if (e.pointerType === 'mouse') touchAt = [];
    else fingerAt(e);
    sayHand();
  }, { passive: true, capture: true });
  document.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse') fingerAt(e);
    const p = presses.get(e.pointerId); // this pointer's own press, never another's
    if (p) p.up = { target: e.target, at: performance.now() };
  }, { passive: true, capture: true });
  // A press that became a scroll or a gesture answers no click.
  document.addEventListener('pointercancel', (e) => { presses.delete(e.pointerId); }, { passive: true, capture: true });
  // Enter clicks a button in its keydown's own turn, Space in its keyup's: the
  // key names its element for that turn only.
  const keyed = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const at = e.target;
    keyTurn = at;
    setTimeout(() => { if (keyTurn === at) keyTurn = null; }, 0);
  };
  document.addEventListener('keydown', (e) => {
    if (typeof e.key === 'string' && e.key && !MODIFIER_KEYS.has(e.key)) {
      lastInput = 'keyboard';
      keyed(e);
      sayHand();
    }
  }, { passive: true, capture: true });
  document.addEventListener('keyup', keyed, { passive: true, capture: true });
  document.addEventListener('click', (e) => {
    const { hand, by } = handOf(e);
    clickHands.set(e, hand);
    sayHand(hand, by);
  }, { passive: true, capture: true });
}

// What the BROWSER says is under the last known mouse position. Never
// `:hover`: Safari leaves stale hover chains after a DOM swap, and a stale
// match grew cards the pointer was nowhere near. This extracts the LOOKUP, not
// the rule — `null` means only "we cannot know" (no mouse movement yet, or no
// elementFromPoint), and what to do about that belongs to the caller: one site
// closes on a miss, the other declines to grow, and those are opposite
// policies. `lastMouse` is tested FIRST so a device that never moves a mouse
// never pays for a layout-forcing hit test. And elementFromPoint stays a
// member expression on `document`: a detached receiver throws "Illegal
// invocation" in every browser and nothing in Node (project rule, 2026-08-27).
const underMouse = () => (lastMouse && typeof document.elementFromPoint === 'function'
  ? document.elementFromPoint(lastMouse.x, lastMouse.y)
  : null);

// A card's identity across repaints, which replace every node: the artist, the
// occurrence and the room — the triple wall.js cardFor restores a zoom by.
const cardKey = (el) => (el ? JSON.stringify([el.dataset.artist, el.dataset.occ || '', roomOf(el)]) : null);

const rect = (n) => n.getBoundingClientRect();
const mid = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });

function zoomLayer() {
  if (layer && layer.isConnected) return layer;
  layer = document.getElementById('zoom-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'zoom-layer';
    document.body.appendChild(layer);
  }
  return layer;
}

export function zoomedCard() { return zoomed ? zoomed.el : null; }
// The zoom is two nodes — the resting card and its overlay — and "outside"
// means outside BOTH. A tap on the overlay is a pick, never a dismiss; focus or
// a pointer crossing between the two halves has not left anything. Five places
// asked this question and four of them spelled it out by hand; the one thing
// they must never disagree about is what counts as inside.
// (`contains` counts a node as containing itself, so the explicit `to === z.el`
// these sites used to carry is folded in, not lost.)
function isInsideZoom(z, node) {
  return !!(z && node && (z.el.contains(node) || z.slot.contains(node)));
}
export function zoomContains(node) {
  return isInsideZoom(zoomed, node);
}
// What a full-wall repaint needs to bring the same zoom back on the fresh
// card — a crew-mate's pick must not eat the card you are resting on.
export function zoomSnapshot() {
  return zoomed ? { artist: zoomed.artist, occ: zoomed.occ, source: zoomed.source, onOpenNotes: zoomed.onOpenNotes } : null;
}
export function dismissZoom() {
  if (!zoomed) return;
  // The "stay away" mark is a MOUSE rule: a mouse resting on the card it just
  // put away must not re-grow it — not even on the fresh node a repaint puts
  // under it — and the mark lifts when the mouse is elsewhere. A keyboard or
  // touch zoom has no mouse on the card, so a mark there would wait for a
  // leave that never comes — Tab to a card, Escape, and its first hover later
  // did nothing (the browser contract's random walk, 2026-09-02).
  if (zoomed.source === 'mouse') dismissedKey = cardKey(zoomed.el);
  unzoom({ why: 'dismissed (Escape)' });
}

// The clip that shows exactly the resting card's rect out of the overlay's.
function insetFor(r0, r1) {
  const t = Math.max(0, r0.top - r1.top), l = Math.max(0, r0.left - r1.left);
  const b = Math.max(0, r1.bottom - r0.bottom), r = Math.max(0, r1.right - r0.right);
  return `inset(${t}px ${r}px ${b}px ${l}px round ${RADIUS}px)`;
}

// The top edge of the phone's bottom chrome while it is showing (under 720px;
// display:none above it, and on the screens that hide it), else null. The one
// piece of bottom chrome a zoom has to clear: the zoom layer sits over the
// dock, so a card grown near the bottom hung across it (Kevin, 2026-09-24, a
// narrow desktop window under a mouse: "keep this from happening easily").
// Our plan (2026-09-26): the peek stands on the dock, so the floor is the
// higher of the two — foot.js footTop reads both.
const dockTop = footTop;

// The sticky chrome ABOVE a card, as the zoom layer sees it: the lowest
// bottom edge on screen of the desktop day rail (≥720, sticky at the top)
// and the card's OWN timetable's stage strip (one per .tt-block, sticky
// under the rail) — pinned, or still at its natural spot over the grid. Real
// boxes, never tokens. Null where there is none: a stack of cards (the
// afters) has only the rail on a desktop and nothing at all on a phone, and
// no ceiling is invented there. The zoom layer sits over all of it, so a
// card grown near the top covered the stage names (Kevin, 2026-09-24: the
// dock's floor "for the sticky headers too").
function chromeCeiling(el) {
  let bottom = safeTop() || null; // the clock's strip, where the phone has one
  const vh = window.innerHeight;
  const take = (n) => {
    if (!n || !n.getClientRects().length) return;
    const r = n.getBoundingClientRect();
    if (r.height > 0 && r.bottom > 0 && r.top < vh && (bottom === null || r.bottom > bottom)) bottom = r.bottom;
  };
  take(document.getElementById('day-rail'));
  const block = el && el.closest ? el.closest('.tt-block') : null;
  if (block) take(block.querySelector(':scope > .stage-strip'));
  return bottom;
}

// Centre the overlay on the resting card, then keep it off the chrome. The
// screen's left and right edges push it inward (an overlay cannot be read
// off-screen). The phone dock, when it is showing, is a FLOOR and the sticky
// chrome above the card a CEILING: a zoom that would come within 8px of
// either is MOVED — never shrunk or reshaped — and when it cannot clear both
// (taller than the band between them) the ceiling wins and the dock gives
// way, so its name and the stage names stay readable; as one continuous
// rule (max of min), it glides while the page scrolls under follow() instead
// of jumping between clamped and not. With no ceiling, a zoom too tall for
// the space above the dock stays where the arithmetic put it, and the
// screen's own top and bottom edges move nothing. Either way the bloom's
// origin is the card's own centre (originFor, from the box returned here),
// so a moved zoom still grows out of its card, as it does at the side edges.
// `floorAt`: keep the zoom's bottom edge there (a step's refresh — the door
// row is the card's floor, and a step never moves it); the dock and the
// chrome still win.
function place(slot, el, { floorAt = null } = {}) {
  const r0 = rect(el);
  // The overlay's own LAYOUT size, not its on-screen box: follow() re-places
  // it on every scroll, including mid-bloom, when the box is still scaled
  // down — and a scaled width centred it wrong and let the edge clamp pass a
  // box that then grew past the screen (3px over at 320 wide, found by the
  // zoom-chips browser contract, 2026-09-23). offsetWidth ignores transforms;
  // jsdom has no layout (0), so the measured box stands in there.
  const b = rect(slot);
  const w = slot.offsetWidth || b.width, h = slot.offsetHeight || b.height;
  const vw = window.innerWidth;
  let left = Math.round(r0.left + r0.width / 2 - w / 2);
  let top = floorAt !== null && Number.isFinite(floorAt) ? Math.round(floorAt - h) : Math.round(r0.top + r0.height / 2 - h / 2);
  // Our plan's open panel on a laptop is a right edge (the wall beside it
  // stays usable, and so does a zoom on it).
  const side = sideLeft();
  left = Math.max(8, Math.min(left, (side !== null ? side : vw) - 8 - w));
  const floor = dockTop();
  const ceiling = chromeCeiling(el);
  if (floor !== null && top + h > floor - 8 && (ceiling !== null || h <= floor - 16)) top = Math.floor(floor - 8 - h);
  if (ceiling !== null && top < ceiling + 8) top = Math.ceil(ceiling + 8);
  slot.style.left = `${Number.isFinite(left) ? left : r0.left}px`;
  slot.style.top = `${Number.isFinite(top) ? top : r0.top}px`;
  return { r0, r1: box(left, top, w, h) };
}

// The grown card's parts: a SURFACE (the wash and the border) under an
// unclipped hit target, so the whole grown box takes a tap from the first
// frame while the card is still blooming.
function buildParts(z, facts) {
  const surface = document.createElement('div');
  surface.className = 'z-surface' + (facts.animated ? ' animated' : '') + (facts.cancelled ? ' cancelled' : '');
  surface.style.background = facts.background;
  const grain = document.createElement('span');
  grain.className = 'card-grain';
  surface.appendChild(grain);
  const name = document.createElement('div');
  name.className = 'f-name' + (facts.cancelled ? ' struck' : '');
  name.textContent = facts.name;
  const step = stepFor(z);
  const onOpenNotes = notesFor(z, facts);
  const grown = grownBlock(facts, { onOpenNotes, doorsBelow: !!step });
  if (!step) return [surface, name, grown];
  // The door row is the card's floor, a part of its own: the name and the
  // facts stay centred in the room above it however tall the card grows.
  name.classList.add('over-doors');
  return [surface, name, grown, stepRow(facts, { onOpenNotes, step })];
}

// The zoom's − · note · + (stepRow). A member steps through ctx.onStep; a
// guest's doors ask who they are through ctx.onGuestAsk, naming what the tap
// meant ('pick' for +, 'less' for −, 'note'). A zoom whose ctx offers
// neither (a sheet's own card, an older host) keeps the plain chips line.
function stepFor(z) {
  const c = z.ctx;
  return stepBase(z.artist, c, (dir) => {
    if (!z.el.isConnected) return;
    // The step rebuilds the row it was pressed in. A door that took focus
    // on its press and then vanishes reads as focus leaving the zoom, which
    // closed it mid-pick once already (the links row, v88 walk): hand focus
    // to the resting card first, where an ordinary pick leaves it — and a
    // keyboard's focus comes back to the same door in the new row.
    const held = z.card.contains(document.activeElement);
    if (held) z.el.focus({ preventScroll: true });
    c.onStep(z.artist, dir);
    if (held && lastInput === 'keyboard' && zoomed === z) {
      const again = z.card.querySelector(`.f-step.${dir < 0 ? 'minus' : 'plus'}:not([disabled])`);
      if (again) again.focus({ preventScroll: true });
    }
  });
}
// A guest's notes door: an EMPTY one asks who they are (there is nothing to
// read, and writing is what joining is for); one with notes opens them to
// read, with the sheet's own "Add yourself" door waiting under them.
function notesFor(z, facts) {
  const c = z.ctx;
  if (c && !c.meName && c.onGuestAsk && !facts.noteCount) return () => c.onGuestAsk(z.artist, 'note');
  return z.onOpenNotes;
}

// The overlay never grows smaller than the card it grows out of.
// `doors`: the zoom carries the − · note · + row. (A finger never grows a
// zoom since the tap change — it opens the shelf — so the row is always under
// a mouse or a key.)
function sizeSlot(slot, r0, doors = null) {
  // Never wider than the screen with its 8px margins (a 320px phone — an SE,
  // or a mini under Display Zoom — lost the right 48px of a busy zoom), but
  // never narrower than the card it grows out of. The viewport is the same
  // read place() already makes; nothing inside the card is measured.
  const vw = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth - 16 : MAX_W;
  const most = Math.max(Math.min(MAX_W, vw), Math.ceil(r0.width));
  // A step must never move the doors under the hand that is stepping (the
  // still-hand law: content that moved decides nothing). The who-row is the
  // only row a pick changes, so with the door row it no longer sets the
  // zoom's width (v3.css .zoom-card.doors). Measured before this rule: a pick
  // widened the zoom and slid the + 22px sideways between two taps (390 walk,
  // 2026-09-25).
  const least = Math.min(most, Math.max(doors ? DOORS_MIN_W : MIN_W, Math.ceil(r0.width)));
  slot.style.minWidth = `${least}px`;
  slot.style.maxWidth = `${most}px`;
  slot.style.minHeight = `${Math.max(MIN_H, Math.ceil(r0.height))}px`;
}
// What a zoom's door row asks of its box (sizeSlot): null without one.
function doorsOf(z) {
  return z.card.querySelector('.f-step-row') ? 'hand' : null;
}

// Where the resting card's centre sits inside the overlay's box — the
// bloom's transform-origin, so the card grows from (and recedes toward) the
// spot it lives on the wall, even when a viewport edge nudged the box.
function originFor(slot, r0, r1) {
  slot.style.transformOrigin = `${r0.left + r0.width / 2 - r1.left}px ${r0.top + r0.height / 2 - r1.top}px`;
}
// The bloom's starting scale: resting height over grown height, clamped so
// the bloom never reads as tiny text blowing up.
const scaleFor = (r0, r1) => Math.min(0.95, Math.max(0.7, r0.height / r1.height));

// Usage (v108): a zoom a person opened and closed, by route and by why —
// never which card. A wall repaint closes and re-grows the same zoom
// instantly; its open time rides across so the real close reports the dwell.
let carriedOpenAt = 0;
const CLOSE_WHY = [
  [/Escape/, 'escape'],
  [/scroll|sticky/, 'scroll'],
  [/notes sheet|who you are|someone else/, 'door'],
  [/pointer left|outside|Tab moved|focus left|new zoom/, 'away'],
];
function closeWhy(why) {
  const w = String(why || '');
  for (const [re, code] of CLOSE_WHY) if (re.test(w)) return code;
  return 'other';
}
function zoomCardInner(el, artistName, ctx, { onOpenNotes = null, source = 'mouse', occ = null, instant = false } = {}) {
  if (zoomed && zoomed.el === el) return null;
  unzoom({ instant: true, why: 'a new zoom took the stage' });
  // EVERY overlay still shrinking away ends now — not just this card's.
  // Skimming across cards queued a ghost per leave, and clearing only the
  // re-entered card's ghost let grown surfaces overlap while a fresh one
  // grew (Kevin's GIF, 2026-08-30). New attention clears the stage.
  for (const g of exitingSlots) g.remove();
  exitingSlots.clear();

  const facts = factsFor(artistName, ctx, occ);
  const slot = document.createElement('div');
  slot.className = 'zoom-slot';
  const card = document.createElement('div');
  card.className = 'zoom-card';
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', `${facts.name} details`);
  slot.appendChild(card);
  const z = { el, artist: artistName, ctx, occ, source, onOpenNotes, slot, card, anims: [], cleanup: [] };
  card.append(...buildParts(z, facts));
  const doors = doorsOf(z);
  card.classList.toggle('doors', !!doors);

  // The ONE read of the resting card: its box. Then the writes.
  const animate = !instant && canAnimate(card, ctx);
  const r0 = rect(el);
  sizeSlot(slot, r0, doors);
  zoomLayer().appendChild(slot);
  fitPairs(card);
  watchFonts();
  const { r1 } = place(slot, el);
  el.classList.add('zoom-source'); // the resting CONTENT steps back; its wash stays
  zoomed = z;
  if (instant) { z.openedAt = carriedOpenAt; carriedOpenAt = 0; } else {
    carriedOpenAt = 0;
    z.openedAt = Date.now();
    track('zoom_open', { route: source === 'keyboard' ? 'keyboard' : 'mouse' });
  }
  wireSlot(z);
  slot.classList.add('shown'); // what tells the standing zoom from the ghosts still shrinking away (the browser rig and the gallery's slow-mo both read it; the shadow is static now)
  if (!animate) {
    // An instant restore (a wall repaint under a mouse zoom) can land after
    // the hand has already moved elsewhere, and a still hand sends no
    // pointermove for the belt to hear — ask the browser what is under the
    // last known mouse position and put the overlay away if that is neither
    // the card nor the overlay (Codex gate, 2026-08-31).
    if (instant && source === 'mouse' && lastMouse) {
      requestAnimationFrame(() => {
        if (zoomed !== z) return;
        const under = underMouse();
        if (under && !isInsideZoom(z, under)) unzoom({ instant: true, why: 'restored under a moved-away mouse' });
      });
    }
    return facts;
  }

  // The bloom: ONE animation on the box — k→1 from the resting centre. At the
  // start the overlay is resting-card-sized in the resting card's place,
  // wearing the same wash, fully opaque: two card-shaped washes of one
  // gradient in one spot, which is all the connection the eye needs.
  originFor(slot, r0, r1);
  const anims = [
    slot.animate([{ transform: `scale(${scaleFor(r0, r1)})` }, { transform: 'scale(1)' }], { duration: GROW_MS, easing: EASE_ARRIVE }),
  ];
  // The cascade: each grown line a beat apart, each from its own corner —
  // WHEN and WHERE rise, the people from the RIGHT where the colour marks
  // live, notes and Spotify from the LEFT where their numbers sit. All
  // relative to the CARD; wall coordinates are never consulted. The name
  // has no animation of its own — it IS the card and rides the scale.
  const arrive = (piece, x, y, delay) => anims.push(piece.animate(
    [{ transform: `translate(${x}px, ${y}px)`, opacity: 0 }, { opacity: 1, offset: 0.5 }, { transform: 'none', opacity: 1 }],
    { duration: CASCADE_MS, delay, easing: EASE_ARRIVE, fill: 'both' },
  ));
  // WHEN waits out the resting content's fade: the resting time line and the
  // grown one are the same fact, and the law says never two renderings at
  // once — the resting text is gone (CONTENT_FADE_MS) before its grown self
  // begins (Codex gate, 2026-08-30). The overlay no longer fades in, but the
  // clamp lets a tall resting card stand a little proud of the bloom's first
  // frame, so its own edges show underneath and the wait stands. WHERE and
  // the rest follow in family order.
  const sub = card.querySelector('.f-sub');
  const where = card.querySelector('.f-where');
  const links = card.querySelector('.f-links');
  // A season show's quiet lines (2026-09-25) rise with the family they sit
  // in: the bill with WHEN, the sale and the other nights after the links.
  const bill = card.querySelector('.f-bill');
  const sale = card.querySelector('.f-sale');
  const also = card.querySelector('.f-also');
  if (bill) arrive(bill, 0, 6, CONTENT_FADE_MS + 5);
  if (sub) arrive(sub, 0, 6, CONTENT_FADE_MS + 5);
  if (where) arrive(where, 0, 6, CONTENT_FADE_MS + 35);
  if (links) arrive(links, 0, 6, CONTENT_FADE_MS + 45);
  if (sale) arrive(sale, 0, 6, CONTENT_FADE_MS + 50);
  if (also) arrive(also, 0, 6, CONTENT_FADE_MS + 55);
  [...card.querySelectorAll('.f-pill')].forEach((p, i) => arrive(p, 14, 0, CONTENT_FADE_MS + 55 + i * (STAGGER_MS - 2)));
  const chips = [...card.querySelectorAll('.f-chip')].filter((c) => !c.closest('.f-step-row'));
  chips.forEach((c, i) => arrive(c, -14, 0, CONTENT_FADE_MS + 55 + i * STAGGER_MS));
  // The doors rise as one row, last: they are the card's floor, not a fact.
  const steps = card.querySelector('.f-step-row');
  if (steps) arrive(steps, 0, 6, CONTENT_FADE_MS + 55 + chips.length * STAGGER_MS + 20);
  z.anims = anims;
  return facts;
}

// A pick while zoomed keeps the zoom: the person is resting on the card,
// cycling to MUST while watching the chips. The fresh resting node takes the
// overlay's place underneath and the overlay's parts are rebuilt — and the
// rebuild is itself a small event (Kevin, 2026-08-30: "it should again
// animate in and slide things around"): the new wash fades in under the old,
// the box re-centres, every piece that stayed slides to its new spot (a
// who-chip is matched by its level), and a chip for a level that just
// appeared grows in with a little overshoot.
// Transform and opacity only, inside the overlay.
//
// WHICH parts move on a refresh; partKey below says HOW each is matched across
// the rebuild. Add a row to grownBlock — a genre line, a conflict warning — and
// you touch both: miss this selector and the row either animates as an arrival
// on every single pick or never moves at all, with no error and no failing test
// to say so.
// It is NOT the bloom's set, and the difference is deliberate. The cascade at
// the end of zoomCardInner animates `.f-chip` whole and no `.f-name` at all,
// because the name has no animation of its own — it IS the card and rides the
// scale. Using this constant there to "fix the inconsistency" would translate
// the name on every zoom, against a stated design law, and the bloom test would
// stay green while it happened.
// The who-row is NOT in this set: its chips split, merge and carry, and its
// names move between them as themselves, so it reconciles itself
// (who-motion.js, storyboard claude-plans/2026-09-23-zoom-chips-motion.md);
// the refresh below only hands it a before-snapshot and keeps its animations.
// The zoom's door row (− · note · +) moves as ONE part: its notes door rides
// the row and is never matched on its own, or it would slide twice.
const REFRESH_PART_SEL = '.f-name, .f-bill, .f-sub, .f-where, .f-links, .f-sale, .f-also, .f-step-row, .f-chip.notes, .f-chip.spot';
function partKey(el) {
  if (el.classList.contains('f-name')) return 'name';
  if (el.classList.contains('f-bill')) return 'bill';
  if (el.classList.contains('f-sub')) return 'sub';
  if (el.classList.contains('f-where')) return 'where';
  if (el.classList.contains('f-links')) return 'links';
  if (el.classList.contains('f-step-row')) return 'steps';
  if (el.classList.contains('f-sale')) return 'sale';
  if (el.classList.contains('f-also')) return 'also';
  if (el.classList.contains('notes')) return el.closest('.f-step-row') ? null : 'notes';
  if (el.classList.contains('spot')) return 'spot';
  return null;
}
function snapshotParts(card) {
  const out = new Map();
  for (const el of card.querySelectorAll(REFRESH_PART_SEL)) {
    const k = partKey(el);
    if (k) out.set(k, { rect: rect(el) });
  }
  return out;
}

function refreshZoomInner(fresh, ctx) {
  if (!zoomed || !fresh) return;
  const z = zoomed;
  z.refreshedAt = Date.now(); // this zoom's own clock: a new zoom starts settled
  for (const a of z.anims) { try { a.cancel(); } catch { /* finished */ } }
  z.anims = [];
  whoSettle(z.card); // cancel reports a frame late; the snapshot below must read a settled row
  z.el.classList.remove('zoom-source');
  z.el = fresh;
  z.ctx = ctx;
  fresh.classList.add('zoom-source');
  const facts = factsFor(z.artist, ctx, z.occ);
  z.card.setAttribute('aria-label', `${facts.name} details`);

  const animate = canAnimate(z.card, ctx);
  // READS: where everything was.
  const before = animate ? snapshotParts(z.card) : null;
  const whoBefore = animate ? whoSnapshot(z.card) : null;
  const hadDoors = !!z.card.querySelector('.f-step-row');
  const slotBefore = animate || hadDoors ? rect(z.slot) : null;
  const oldSurface = z.card.querySelector('.z-surface');
  // WRITES: the new parts, the box re-centred — or, with the door row, held
  // by its floor, so the doors stay under the hand that is stepping.
  z.card.replaceChildren(...buildParts(z, facts));
  const doors = doorsOf(z);
  z.card.classList.toggle('doors', !!doors);
  sizeSlot(z.slot, rect(fresh), doors);
  fitPairs(z.card);
  place(z.slot, fresh, { floorAt: doors && hadDoors && slotBefore ? slotBefore.bottom : null });
  if (!animate) return;

  // READS again (one layout): where everything is now.
  const slotAfter = rect(z.slot);
  const surface = z.card.querySelector('.z-surface');
  const anims = [];
  // The old wash lingers over the new one and thins away; the box's growth
  // is revealed by the new surface unclipping from the old box.
  if (oldSurface) {
    oldSurface.classList.add('z-surface-old');
    oldSurface.style.left = `${slotBefore.left - slotAfter.left}px`;
    oldSurface.style.top = `${slotBefore.top - slotAfter.top}px`;
    oldSurface.style.width = `${slotBefore.width}px`;
    oldSurface.style.height = `${slotBefore.height}px`;
    z.card.appendChild(oldSurface);
    const fade = oldSurface.animate(
      [{ opacity: 1, clipPath: 'inset(0px round 8px)' },
       { opacity: 0, clipPath: insetFor(slotAfter, slotBefore) }],
      { duration: REFRESH_MS * 0.5, easing: EASE_SURFACE, fill: 'forwards' },
    );
    fade.onfinish = () => oldSurface.remove();
    fade.oncancel = () => oldSurface.remove();
    anims.push(fade);
  }
  const moved = Math.abs(slotBefore.width - slotAfter.width) > 1 || Math.abs(slotBefore.height - slotAfter.height) > 1
    || Math.abs(slotBefore.left - slotAfter.left) > 1 || Math.abs(slotBefore.top - slotAfter.top) > 1;
  if (moved) {
    anims.push(surface.animate(
      [{ clipPath: insetFor(slotBefore, slotAfter) }, { clipPath: `inset(0px round ${RADIUS}px)` }],
      { duration: REFRESH_MS, easing: EASE_SURFACE },
    ));
  }
  // Every piece: the ones that stayed slide from where they were; the ones
  // that arrived grow in a beat later.
  let arrivals = 0;
  for (const el of z.card.querySelectorAll(REFRESH_PART_SEL)) {
    const k = partKey(el);
    if (!k) continue; // rides a part that moves it (the door row's notes)
    const was = before.get(k);
    const now = rect(el);
    if (was && now.width && now.height) {
      const a = mid(was.rect), b = mid(now);
      if (Math.abs(a.x - b.x) > 0.5 || Math.abs(a.y - b.y) > 0.5) {
        anims.push(el.animate([{ transform: `translate(${a.x - b.x}px, ${a.y - b.y}px)` }, { transform: 'none' }], { duration: REFRESH_MS, easing: EASE_ARRIVE }));
      }
    } else if (!was) {
      anims.push(el.animate(
        [{ transform: 'scale(.55)', opacity: 0 }, { opacity: 1, offset: 0.45 }, { transform: 'none', opacity: 1 }],
        { duration: REFRESH_MS + 60, delay: 50 + arrivals * STAGGER_MS * 0.6, easing: EASE_ARRIVE, fill: 'both' },
      ));
      arrivals += 1;
    }
  }
  anims.push(...whoMotion(z.card, whoBefore));
  z.anims = anims;
}

let lastOverlayPress = 0; // a close right after an overlay press is the suspicious pattern — journal its cause
// Safari does not focus a button or link it is pressed on, so a press on the
// zoom's notes chip (or a door) moves focus from the card to NOWHERE, and the
// focusout guards read "nowhere" as the person leaving — the zoom closed and
// the chip's click landed on nothing (Kevin on v88, 2026-09-25: "clicking notes
// was harder"; his phone's reports: two "focus left the card" closes, then the
// notes sheet on the third tap). Focus that goes nowhere within a moment of a
// press on the zoom is that press, not a departure. performance.now, not
// Date.now: a pinned test clock freezes Date.
let overlayPressAt = -Infinity;
const OVERLAY_PRESS_GRACE_MS = 600;
const pressedOverlayJustNow = (e) => e.relatedTarget == null
  && typeof performance !== 'undefined' && performance.now() - overlayPressAt < OVERLAY_PRESS_GRACE_MS;
// A door that has only just arrived under the hand is not a door yet (review
// of the links row, 2026-09-25). A pick re-centres the zoom as its chip
// arrives, which slides the rows up under a finger that is still tapping its
// way to MUST; the second tap then opened AXS instead of picking. For a beat
// after a pick's refresh, a press on any door in the zoom (the links, the
// map, the order, the cancellation) picks, like the rest of the card. The
// same principle as the still hand: content that moved, not the person,
// decides nothing.
export const DOOR_SETTLE_MS = 700;
const ZOOM_DOORS = 'a.f-link, a.f-where, a.f-order, a.f-cancel';
function unzoomInner({ instant = false, why = 'unspecified', meant = false } = {}) {
  if (!zoomed) return;
  overlayPressAt = -Infinity; // a press on this zoom never shields the next one
  // Kevin's "every click closes the hover" journaled itself as NOTHING —
  // no throw, so one of these legitimate close paths fires wrongly on his
  // machine. Every close names its cause; only the click-adjacent ones are
  // worth the journal's 20 slots (2026-08-31). `meant`: this close IS the
  // press's purpose (the notes door opening its sheet, a guest's door asking
  // who you are, a finger's tap outside) — journaling those filled the queue
  // with false alarms in the guest shelf round's rig (2026-09-25).
  if (!meant && Date.now() - lastOverlayPress < 1000) record('zoom-close-after-click', why);
  const z = zoomed;
  zoomed = null;
  if (why === 'wall repaint') carriedOpenAt = z.openedAt || 0;
  else if (z.openedAt) track('zoom_close', { why: closeWhy(why), dwell_ms: Date.now() - z.openedAt });
  const animate = !instant && z.el.isConnected && canAnimate(z.card, z.ctx);
  // A dismissal mid-bloom leaves from wherever the bloom has got to — read
  // the live values BEFORE anything else, or a fast skim pops the card to
  // full size for one frame on its way out.
  let fromT = 'scale(1)', fromO = 1;
  if (animate) {
    const cs = window.getComputedStyle(z.slot);
    if (cs.transform && cs.transform !== 'none') fromT = cs.transform;
    // The way out starts from whatever opacity the slot is actually wearing.
    // Number.isFinite, not `|| 1`: an unreadable value must not flash the
    // overlay fully opaque on its way out (Codex gate, 2026-08-30). Since
    // MODEL-V4 §5 the bloom no longer fades the slot in, so this reads 1
    // every time in production — the guard is what keeps the exit honest if
    // anything ever makes the slot translucent again.
    const o = Number.parseFloat(cs.opacity);
    if (Number.isFinite(o)) fromO = o;
  }
  for (const off of z.cleanup) off();
  z.el.classList.remove('zoom-source');
  if (!animate) {
    for (const a of z.anims) { try { a.cancel(); } catch { /* finished */ } }
    z.slot.remove();
    return;
  }
  // The way out is quick and plain: the card recedes toward its resting
  // centre and dissolves while the resting content returns through the same
  // CSS fade underneath. No overshoot. The in-flight anims are left running
  // on purpose: the slot-level out below overrides the slot's own (newest
  // animation wins), an interior cascade simply keeps playing as the card
  // recedes, and everything dies with the slot's removal — cancelling here
  // instead snapped half-arrived lines to full opacity for a frame.
  // offset* not rect(): with the in-flight scale still running, rects are
  // the TRANSFORMED box, and the recede's origin would drift mid-skim.
  const r0 = rect(z.el);
  const r1 = box(z.slot.offsetLeft, z.slot.offsetTop, z.slot.offsetWidth, z.slot.offsetHeight);
  z.card.style.pointerEvents = 'none';
  z.slot.classList.remove('shown');
  originFor(z.slot, r0, r1);
  const kOut = scaleFor(r0, r1);
  const out = z.slot.animate(
    // Partway home, not all the way — receding, already gone before it lands.
    [{ transform: fromT, opacity: fromO }, { transform: `scale(${kOut + (1 - kOut) * 0.4})`, opacity: 0 }],
    { duration: OUT_MS, easing: EASE_LEAVE, fill: 'forwards' },
  );
  exitingSlots.add(z.slot);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    z.slot.remove();
    exitingSlots.delete(z.slot);
  };
  out.onfinish = finish;
  out.oncancel = finish;
  // An animation that never finishes (a backgrounded tab) must not leave a
  // ghost. Generous on purpose: the gallery watches exits at ×4 slow motion,
  // and a tight belt amputated the way out there; a stuck ghost living
  // ~600ms instead of ~200ms costs nothing (pointer-blind, and a new zoom
  // sweeps it instantly).
  setTimeout(finish, OUT_MS * 4 + 80);
}

// The airbag (2026-08-31). Kevin's Safari recording showed two stranded
// states — a resting card left content-invisible with no overlay, and a slot
// stuck unplaced at the viewport's top — the wreckage of an exception thrown
// MIDWAY through a zoom: the class was on, the slot was in the DOM, and the
// throw skipped everything after. The suite was green and no tool saw it.
// So the three entry points never strand the page: any throw is recorded in
// the crash journal and the stage is swept clean — every slot out, every
// zoom-source off, state zeroed. A missed zoom is a non-event; a stranded
// wall is a broken app.
function zoomBail(where, e) {
  record(`zoom:${where}`, e);
  const z = zoomed;
  zoomed = null;
  if (z) {
    for (const off of z.cleanup) { try { off(); } catch { /* half-wired */ } }
    try { z.slot.remove(); } catch { /* never attached */ }
    try { z.el.classList.remove('zoom-source'); } catch { /* detached */ }
  }
  for (const g of exitingSlots) { try { g.remove(); } catch { /* gone */ } }
  exitingSlots.clear();
  const layerEl = document.getElementById('zoom-layer');
  if (layerEl) for (const s of [...layerEl.querySelectorAll('.zoom-slot')]) s.remove();
  for (const c of [...document.querySelectorAll('.card.zoom-source')]) c.classList.remove('zoom-source');
}
export function zoomCard(...args) {
  try { return zoomCardInner(...args); } catch (e) { zoomBail('grow', e); return null; }
}
export function refreshZoom(...args) {
  try { return refreshZoomInner(...args); } catch (e) { zoomBail('refresh', e); }
}
export function unzoom(...args) {
  try { return unzoomInner(...args); } catch (e) { zoomBail('shrink', e); }
}

// Everything the overlay listens for while it stands. `cleanup` undoes it.
// Always `z.el`, never a captured node: a pick swaps the resting card for a
// fresh one under the same overlay (refreshZoom), and a listener holding the
// old node would see it as gone.
function wireSlot(z) {
  // `card` only: z.card is stable across a pick (refreshZoom replaces its
  // CHILDREN, never the node), while every read of the resting card goes
  // through z.el at event time — see the rule above.
  const { card } = z;

  // The grown card's own controls: the notes chip and the maps door. Everything
  // else on the face IS the card, and a press on the card means pick. Both press
  // handlers below have to agree on that line, and they used to draw it in two
  // slightly different inks.
  const isOwnControl = (target) => target !== card && !!target.closest?.('button, a');

  // The overlay never steals focus. A click on the RESTING card focuses it
  // (role=button), and refreshCard hands that focus to the fresh node on
  // purpose (keyboard users keep their place). The next click, on this
  // overlay — a plain div — would blur that card; wireCardFocusZoom reads
  // the blur as "focus left the card" and CLOSES the zoom before the click
  // arrives, and the pick is lost. Kevin (2026-08-31): "hover and click, it
  // closes." Cancelling mousedown's default keeps focus where it was; the
  // notes chip and the maps door keep their own defaults.
  card.addEventListener('pointerdown', () => { if (typeof performance !== 'undefined') overlayPressAt = performance.now(); });
  card.addEventListener('mousedown', (e) => {
    lastOverlayPress = Date.now();
    // Also here: on iOS this mousedown comes when the finger LIFTS, right
    // before the focus move, so a slow tap still lands inside the grace.
    if (typeof performance !== 'undefined') overlayPressAt = performance.now();
    if (isOwnControl(e.target)) return;
    e.preventDefault();
  });

  // A door that a pick just slid under the hand picks (DOOR_SETTLE_MS). Capture,
  // so it runs before the door's own click (which stops the event there).
  // A MOUSE's click only: the beat is about a pointer that content slid a door
  // under, and a key or an assistive activation names the door it means.
  card.addEventListener('click', (e) => {
    if (zoomed !== z || !z.refreshedAt || Date.now() - z.refreshedAt >= DOOR_SETTLE_MS) return;
    if (clickHand(e) !== 'mouse') return;
    if (!e.target.closest?.(ZOOM_DOORS)) return;
    e.preventDefault();
    e.stopPropagation();
    if (!z.el.isConnected) return;
    // The door took focus on its own mousedown (doors keep their default so a
    // settled click really opens). The pick's refresh rebuilds the door row,
    // and a focused node that vanishes reads as "focus left the zoom", which
    // closed the zoom mid-pick (v88 walk, 2026-09-25). Hand focus back to the
    // card first: where an ordinary pick on the zoom leaves it.
    if (card.contains(document.activeElement)) z.el.focus({ preventScroll: true });
    z.ctx.onTap(z.artist, z.el, z.occ, 'mouse');
  }, true);

  // A click on the grown card means what it means on the resting card — the
  // same call (ctx.onTap), with the press behind THIS click (clickHand): a
  // mouse picks; a finger (a touch screen with a mouse zoom standing) or an
  // assistive activation opens the shelf. Its buttons and links are their
  // own controls.
  card.addEventListener('click', (e) => {
    if (zoomed !== z) return;
    if (isOwnControl(e.target)) return;
    if (!z.el.isConnected) { unzoom({ instant: true, why: 'clicked a card that left the DOM' }); return; }
    z.ctx.onTap(z.artist, z.el, z.occ, clickHand(e));
  });

  // Hover bookkeeping: the pointer lands on the overlay the instant it
  // appears (the card underneath gets a pointerleave for it — ignored in
  // wireCardZoom). Leaving the OVERLAY closes after the grace period; coming
  // back cancels it. Keyboard and touch zooms do not close on hover-out.
  let outT = null;
  card.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse' && outT) { clearTimeout(outT); outT = null; }
  });
  card.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse' || zoomed !== z || z.source !== 'mouse') return;
    if (e.relatedTarget && z.el.contains(e.relatedTarget)) return;
    if (outT) clearTimeout(outT);
    outT = setTimeout(() => { outT = null; if (zoomed === z) unzoom({ why: 'pointer left the overlay' }); }, ZOOM_OUT_MS);
  });
  // The belt under the boundary events: an overlay can be BORN with the
  // pointer already elsewhere — a sync echo repaints the wall and restores
  // the zoom instantly after the hand moved on — and a card that never saw
  // the pointer enter never hears it leave, so the zoom stood until the
  // next click (Kevin, 2026-08-31: "after click, it doesn't un-hover").
  // Any mouse movement outside the zoom starts the same grace close the
  // leave would have; movement back inside cancels it.
  const onMove = (e) => {
    if ((e.pointerType && e.pointerType !== 'mouse') || zoomed !== z || z.source !== 'mouse') return;
    if (isInsideZoom(z, e.target)) {
      if (outT) { clearTimeout(outT); outT = null; }
      return;
    }
    if (!outT) outT = setTimeout(() => { outT = null; if (zoomed === z) unzoom({ why: 'mouse moved outside (belt)' }); }, ZOOM_OUT_MS);
  };
  document.addEventListener('pointermove', onMove, { passive: true, capture: true });
  z.cleanup.push(() => {
    document.removeEventListener('pointermove', onMove, true);
    if (outT) { clearTimeout(outT); outT = null; }
  });

  // Scrolling never kills the zoom — the overlay is ANCHORED to its card
  // and follows it. Dismissing on any scroll event read as "hover is fully
  // broken" on a trackpad, where micro-deltas fire constantly while the
  // hand rests: the card grew, vanished on a 1px jiggle, and the dismissal
  // poisoned it with the stay-away mark (found on the 2026-08-31 review round).
  // The overlay closes only when its card has actually left the viewport —
  // or gone entirely under the sticky chrome (the pinned stage strip and
  // rail above, the dock below), which is the same thing to the eye: the
  // zoom stands clamped against that chrome while its card slides under it,
  // and a zoom whose card cannot be seen any more is an orphan (2026-09-24).
  // Capture phase so an inner scroller's scroll (which does not bubble) is
  // heard too; rAF-throttled, one re-place per frame.
  let followRaf = 0;
  let refitNext = false; // the viewport changed: size and pairs are measured again, not just the place
  const follow = () => {
    followRaf = 0;
    if (zoomed !== z) return;
    if (!z.el.isConnected) { unzoom({ instant: true, why: 'card left the DOM (scroll)' }); return; }
    // A zero-size viewport is a transient (a DevTools metrics override mid-
    // screenshot, a backgrounded window), not a card that scrolled away.
    if (!window.innerWidth || !window.innerHeight) return;
    const r = rect(z.el);
    if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) {
      unzoom({ instant: true, why: 'card scrolled off screen' });
      return;
    }
    const ceiling = chromeCeiling(z.el), floor = dockTop(), side = sideLeft(); // side: Our plan's open panel
    if ((ceiling !== null && r.bottom <= ceiling) || (floor !== null && r.top >= floor) || (side !== null && r.left >= side)) {
      unzoom({ instant: true, why: 'card scrolled under the sticky chrome' });
      return;
    }
    // A rotation or a resized window changes what the zoom may be (a finger's
    // zoom is as wide as the screen allows) and so what its pairs fit — the
    // re-review of a73df70: a pair kept the layout it was opened with.
    if (refitNext) { refitNext = false; relayoutZoom(z); return; }
    place(z.slot, z.el);
  };
  const onScroll = () => { if (!followRaf) followRaf = requestAnimationFrame(follow); };
  const onResize = () => { refitNext = true; onScroll(); };
  window.addEventListener('scroll', onScroll, { passive: true, capture: true });
  window.addEventListener('resize', onResize);
  z.cleanup.push(() => {
    if (followRaf) cancelAnimationFrame(followRaf);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', onResize);
  });

  // Keyboard: Tab from the zoomed card reaches the notes chip inside the
  // overlay (the door to a FIRST note needs no pointer); Tab again continues
  // after the card, Shift+Tab returns to it. ONE delegated handler that reads
  // z.el and re-queries the chip on every press, so a refreshZoom may rebuild
  // EITHER side underneath it. It used to be two listeners on two nodes, and
  // because a pick replaces the resting card (refreshCard -> el.replaceWith),
  // the resting one needed a whole re-wiring lifecycle to stay current — the
  // exact shape the rule above ("always z.el, never a captured node") exists to
  // avoid, and the same fix already applied to the click, leave, belt and
  // follow handlers.
  // Capture phase, so the zoom sees Tab before anything else in the app can:
  // nothing else claims Tab today (notes.js's is scoped to a sheet, and a sheet
  // and a zoom cannot coexist), but a future global keyboard layer would lose
  // Tab to a standing zoom and should know that from here.
  // With the door row (− · note · +) Tab walks its live doors in order; a
  // door with nowhere to go (disabled) is skipped, so a card you have not
  // picked still reaches its notes door first.
  const onTabKey = (e) => {
    if (e.key !== 'Tab' || zoomed !== z) return;
    const doors = [...card.querySelectorAll('.f-step-row > button:not([disabled]), button.f-chip.notes')];
    if (!doors.length) return; // no onOpenNotes and no row: the chip is a span, and both routes go inert
    if (e.target === z.el && !e.shiftKey) { e.preventDefault(); doors[0].focus(); return; }
    const i = doors.indexOf(e.target);
    if (i < 0) return;
    e.preventDefault();
    if (e.shiftKey) { (i > 0 ? doors[i - 1] : z.el).focus(); return; }
    if (i < doors.length - 1) { doors[i + 1].focus(); return; }
    const next = nextFocusableAfter(z.el);
    unzoom({ why: 'Tab moved on' });
    if (next) next.focus();
  };
  document.addEventListener('keydown', onTabKey, true);
  z.cleanup.push(() => document.removeEventListener('keydown', onTabKey, true));
  card.addEventListener('focusout', (e) => {
    if (zoomed !== z) return;
    if (isInsideZoom(z, e.relatedTarget)) return;
    if (pressedOverlayJustNow(e)) return;
    unzoom({ why: 'focus left the zoom' });
  });
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function nextFocusableAfter(el) {
  const all = [...document.querySelectorAll(FOCUSABLE)].filter((n) => !n.closest('#zoom-layer') && n.offsetParent !== null);
  const i = all.indexOf(el);
  return i >= 0 ? all[i + 1] || null : null;
}

// Hover wiring for one card (pointer-fine by EVENT, never by media query).
// Kevin's rule (2026-08-29): a real intent delay, or cards pop like crazy.
export function wireCardZoom(el, artistName, ctx, { onOpenNotes = null, occ = null } = {}) {
  let inT = null;
  const arm = () => {
    if (zoomed && zoomed.el === el) return;
    if (dismissedKey === cardKey(el)) return; // put away on purpose; the mouse leaving lifts it
    if (inT) clearTimeout(inT);
    inT = setTimeout(() => {
      inT = null;
      // Never under a sheet: on a touch screen with a trackpad, a finger can
      // open a shelf inside the intent's 200ms, and a zoom grown under the
      // dimmed wall stood unseen and held a new build's reload (the review of
      // the tap change).
      if (el.isConnected && !document.getElementById('sheet-backdrop')) zoomCard(el, artistName, ctx, { onOpenNotes, source: 'mouse', occ });
    }, ZOOM_IN_MS);
  };
  // A finger's ghost entering arms nothing (`touchAt`), and a pointer already
  // inside gets no second pointerenter — so when the ghost walked in, the
  // first REAL move over the card is the hand's entry (a trackpad nudged on
  // the card a finger just tapped still hovers it).
  let ghosted = false;
  // Content slid this card under a still hand (see `handCard`): where it
  // came to rest under the pointer. The first move AWAY from that pixel is
  // the hand's entry — one small nudge on the card grows it as usual.
  let slidAt = null;
  el.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (ghostly(e)) { ghosted = true; return; }
    if (stillHand(e) && cardKey(el) !== handCard) { slidAt = { x: e.clientX, y: e.clientY }; return; }
    arm();
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (ghosted && !ghostly(e)) { ghosted = false; arm(); return; }
    if (slidAt && (Math.abs(e.clientX - slidAt.x) >= 0.5 || Math.abs(e.clientY - slidAt.y) >= 0.5)) { slidAt = null; arm(); }
  }, { passive: true });
  // A card born UNDER a resting pointer never hears pointerenter — the wall
  // repaints on every sync echo and refreshCard swaps the node under a pick,
  // and the browser fires boundary events only on the next movement. The old
  // node's intent timer dies with it, so hover did nothing until the hand
  // moved off and back (Kevin, 2026-08-31: "then it's stuck"). One frame
  // late on purpose: renderCard wires the card BEFORE inserting it. The
  // check asks elementFromPoint under the LAST KNOWN mouse position, never
  // :hover — Safari is notorious for stale :hover chains after DOM swaps,
  // and a stale match here would grow cards the pointer is nowhere near.
  // Only the card the hand was ON: a repaint swapping that card's node keeps
  // it hovering, but a different card that a scroll or a relayout brought
  // under the still pointer waits for the hand to move (`handCard`).
  requestAnimationFrame(() => {
    if (!el.isConnected || touchAt.length) return; // a finger was the last hand here, not a resting mouse
    const under = underMouse();
    if (under && el.contains(under) && cardKey(el) === handCard) arm();
  });
  el.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse') return;
    ghosted = false;
    slidAt = null;
    if (inT) { clearTimeout(inT); inT = null; }
  });
}

// Keyboard route (2026-08-29): focusing a card grows it too, so Tab reaches
// the notes chip inside — the door to a FIRST note needs no pointer at all.
// focusout only unzooms when focus truly left the card and its overlay.
// A focus the APP hands back — a layer closing and returning focus to what
// opened it (the join shelf, a notes sheet) — is not the person navigating.
// The keyboard route below grows a card on keyboard focus, and the Escape that
// closed the layer had just set lastInput to 'keyboard', so the returning
// focus grew a fresh zoom over the card the person had just left (the
// independent walk of b29aac0 — the same class as click · Escape · click).
// Every programmatic return goes through here; the route ignores it. A Back
// with no key pressed was already fine and stays so.
let quietFocus = null;
export function focusQuietly(el, opts = { preventScroll: true }) {
  if (!el || typeof el.focus !== 'function') return;
  quietFocus = el;
  try { el.focus(opts); } catch { /* not focusable */ } finally { quietFocus = null; }
}

export function wireCardFocusZoom(el, artistName, ctx, { onOpenNotes = null, occ = null } = {}) {
  el.addEventListener('focusin', () => {
    if (zoomed && zoomed.el === el) return;
    if (quietFocus && (quietFocus === el || el.contains(quietFocus))) return; // handed back, not navigated to
    // The stay-away mark is a MOUSE rule and deliberately not read here — Tab
    // is fresh intent, and gating it made keyboard growth look off-by-one-card
    // (real-browser walk, 2026-08-30).
    // KEYBOARD focus only: a mouse click and a finger tap also focus the
    // card, and zooming there would bypass the hover-intent delay and grow
    // the card under every pick — and a script focus that follows a click
    // (refreshCard, after every pick) is that click's focus, not a key's.
    // The module's own last-input tracker decides (see `lastInput`), never
    // `:focus-visible`, which Chrome flips on a focused card after ANY key.
    if (lastInput !== 'keyboard') return;
    zoomCard(el, artistName, ctx, { onOpenNotes, source: 'keyboard', occ });
  });
  el.addEventListener('focusout', (e) => {
    if (!zoomed || zoomed.el !== el) return;
    if (isInsideZoom(zoomed, e.relatedTarget)) return;
    if (pressedOverlayJustNow(e)) return;
    unzoom({ why: 'focus left the card' });
  });
}
