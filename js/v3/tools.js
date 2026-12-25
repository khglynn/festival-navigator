// Settings -> APP tools: bulk paste (round-trips with export), export picks,
// download the wall as a PNG. Kevin's explicit keeps live here.
import * as state from '../state.js';
import * as model from './model.js';
import { parseBulkLineV4, LEVEL_LABELS_V4 } from '../parse.js';
import { renderCard, applyWeekend, wallPlanFor } from './wall.js';
import { loadFolded } from './filters.js';
import { approxMark, venueGroupsOf, shortDateLabel, isCancelled, occOf, seasonLead, shelfSeasons, festWhenLine } from './events.js';
import { canAnimate, CASCADE_MS, STAGGER_MS, OUT_MS, EASE_ARRIVE, EASE_LEAVE } from './motion.js';
import { BY_TIME, sectionLayoutOf, timeBandsOf } from './events.js'; // the list by time (v94)
import { track } from '../errlog.js';

// The header's own gear (index.html, #gear-btn), for anywhere else Settings
// is named: the show menu's Settings row and How it works' last row (v93). A
// real SVG, never the "⚙" glyph, which iOS may draw as a colour emoji.
// currentColor: each place's stylesheet colours it; `size` is the text's.
const GEAR_PATH = 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z';
export function gearIcon(size = 12) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'gear');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size)); svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', size >= 16 ? '2' : '2.4'); svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const hub = document.createElementNS(NS, 'circle');
  hub.setAttribute('cx', '12'); hub.setAttribute('cy', '12'); hub.setAttribute('r', '3');
  const teeth = document.createElementNS(NS, 'path');
  teeth.setAttribute('d', GEAR_PATH);
  svg.append(hub, teeth);
  return svg;
}

// The menu bar's line glyphs (Phase 1, 2026-09-26 — Kevin: "an icon to the
// right of fest name that's a 3 line hamburger menu icon … a clear 'this
// opens a menu' affordance", and "I like the icon ones" for Board · List).
// One family: a 12-unit box, strokes at 1.4 with round caps, currentColor
// (each place's stylesheet colours it) — the gear's own manner, drawn in
// lines. MENU is also written into index.html's two fest links (the static
// shell paints before any module runs); a test holds the two the same.
export const GLYPHS = {
  menu: 'M1.5 2.75h9M1.5 6h9M1.5 9.25h9',
  board: 'M1.5 1.5v9M6 1.5v5M10.5 1.5v7', // stage columns, of different lengths
  list: 'M1.5 2.5h9M1.5 6h9M1.5 9.5h9', // rows
};
export function lineGlyph(kind, size = 12, className = 'glyph') {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('width', String(size)); svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.4'); svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', GLYPHS[kind]);
  svg.appendChild(path);
  return svg;
}

export const el = (tag, css, text) => {
  const n = document.createElement(tag);
  if (css) n.style.cssText = css;
  if (text !== undefined) n.textContent = text;
  return n;
};

// ONE festival row, for the create-flow picker and the Settings list both.
//
// There were two of these, hand-built, and they had drifted exactly the way two
// copies of one component always do: the create-flow version muted past
// festivals and gave them a PAST badge; the Settings version — sitting inside a
// fold literally labelled "Past festivals" — rendered them at full opacity with
// no badge, so five archived festivals shouted as loudly as the live one. Kevin
// asked for "the same component for past festivals in both places" on
// 2026-07-12; the FOLD was shared that day, but the row inside it was not, so
// the bug he actually saw survived the fix. This is the row.
//
// `sub` lets Settings add its pick counts without forking the component;
// `chev` lets it keep its drill-in affordance. Everything else is shared.
export function festRow(f, { muted = false, sub, chev = false, onPick, now = new Date() }) {
  const row = el('button', 'width: 100%;');
  row.className = 'fest-row';
  if (muted) row.style.opacity = '.72';

  const left = el('div', 'flex: 1; min-width: 0; text-align: left;');
  const nm = el('span', `font-family: var(--font-display); letter-spacing: .04em; font-size: var(--fs-day); color: rgb(${f.accent || '237, 234, 244'}); white-space: nowrap;`, f.name.toUpperCase());
  nm.appendChild(el('span', 'font-size: .65em; opacity: .75;', ' ' + (f.year || '')));
  left.appendChild(nm);
  // A city season's line says its window and when it was last updated; a
  // festival whose lineup is not out says when it is due (events.js festWhenLine).
  const subEl = el('div', '', sub !== undefined ? sub : festWhenLine(f, now));
  subEl.className = 'fest-dates';
  left.appendChild(subEl);
  row.appendChild(left);

  if (muted) {
    const badge = el('span', 'flex: none; color: var(--text-tertiary); font-size: 10px; font-weight: 800; letter-spacing: .08em; border: 1px solid var(--border-card); border-radius: var(--r-pill); padding: 3px 8px;', 'PAST');
    row.appendChild(badge);
  }
  if (chev) {
    const c = el('span', '', '›');
    c.className = 'chev';
    row.appendChild(c);
  }
  row.addEventListener('click', () => onPick(f));
  return row;
}

// The small head a list puts over its city seasons (2026-09-25, UX.md §9):
// the seasons follow the festivals in every list, under their own name, so a
// rolling "starts today" season never reads as the next festival. A list whose
// past festivals follow its seasons closes the group with the same head saying
// "Past festivals", or they would read as seasons.
export function seasonsHead(text = 'City seasons') {
  const n = el('div', 'margin-top: 6px;', text);
  n.className = 'micro-label';
  return n;
}
// The tucked seasons' one quiet row, "Later seasons · 2", closed until
// tapped (Kevin, 2026-09-25: "just the next two seasons - we can have the
// others tucked away"). `row(item)` draws each one the list's own way.
export function laterSeasonsFold(items, row) {
  return disclosureFold(`Later seasons · ${items.length}`, (rows) => { for (const it of items) rows.appendChild(row(it)); });
}

// A landingPairs list drawn with its heads and its shelf — the landing and
// Settings share it. The seasons a person sees are the city's two soonest
// (events.js seasonLead) and any `kept` (a crew already has picks or notes in
// it); the rest wait in one "Later seasons" row at the end of the seasons.
// `row(pair)` draws one row the list's own way.
export function appendPairs(host, pairs, festIndex, { row, kept = () => false, now = new Date() }) {
  const { lead } = seasonLead(festIndex, now);
  const { later } = shelfSeasons(pairs, { lead, idOf: (p) => p.fid, isSeasonItem: (p) => !!p.season, kept });
  const tucked = new Set(later);
  let group = 'fest';
  let folded = false;
  const fold = () => { if (!folded && later.length) { host.appendChild(laterSeasonsFold(later, row)); folded = true; } };
  for (const pair of pairs) {
    const turn = listHeadFor(group, pair);
    if (group === 'season' && turn.group !== 'season') fold();
    if (turn.head) host.appendChild(seasonsHead(turn.head));
    group = turn.group;
    if (!tucked.has(pair)) host.appendChild(row(pair));
  }
  if (group === 'season') fold();
}

// Which head a landingPairs row needs before it, given the group the list is
// in: none while the list is still festivals (a list with no season has no
// heads at all, as before), then "City seasons", then "Past festivals" for
// archived ones, and "More" for anything else that sorts after them — a
// crew's own (AI-added) festival or a crew this device has never opened,
// which would otherwise read as a season or as past (review, 2026-09-25).
export function listHeadFor(group, pair) {
  // No season yet, no heads: a list without one reads exactly as it did.
  if (group === 'fest' && !pair.season) return { group, head: null };
  const next = pair.season ? 'season' : pair.past ? 'past' : 'more';
  if (next === group || next === 'fest') return { group: next, head: null };
  return { group: next, head: next === 'season' ? 'City seasons' : next === 'past' ? 'Past festivals' : 'More' };
}

export function subviewHead(title, onBack) {
  const head = el('div', 'display: flex; align-items: center; gap: 10px;');
  const back = el('button', '', '‹'); back.className = 'back-btn';
  back.addEventListener('click', onBack);
  const t = el('div', '', title); t.className = 'screen-title'; t.setAttribute('role', 'heading'); t.setAttribute('aria-level', '1');
  head.append(back, t);
  return head;
}

// ONE disclosure for tucked-away lists — past festivals use this on both the
// create screen and in settings (Kevin: same component, both places,
// 2026-07-12). Rows build lazily on first open.
export function disclosureFold(label, buildRows) {
  const wrap = el('div', 'display: flex; flex-direction: column; gap: 8px;');
  const btn = el('button', 'padding: 12px 14px; color: var(--text-secondary); font-size: 12.5px; font-weight: 700; display: flex; align-items: center; cursor: pointer; width: 100%; background: var(--card); border: 1px solid var(--border-card); border-radius: var(--r-settings); font-family: inherit; text-align: left;');
  btn.setAttribute('aria-expanded', 'false');
  const lbl = el('span', '', label);
  const caret = el('span', 'margin-left: auto; color: var(--text-tertiary);', '▸');
  btn.append(lbl, caret);
  const list = el('div', 'display: none; flex-direction: column; gap: 7px;');
  let built = false;
  // It opens in place with the app's motion (2026-09-25, "Later seasons"): the
  // rows rise in a beat apart under the row that opened them; closing is quick
  // and plain. Instant under Reduce Motion and Low power.
  const moves = () => canAnimate(list, { lowPower: document.body.classList.contains('low-power') });
  btn.addEventListener('click', () => {
    if (!built) { buildRows(list); built = true; }
    const open = list.style.display === 'none';
    caret.textContent = open ? '▾' : '▸';
    btn.setAttribute('aria-expanded', String(open));
    if (open) {
      list.style.display = 'flex';
      if (moves()) {
        [...list.children].forEach((row, i) => row.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }],
          { duration: CASCADE_MS, delay: Math.min(i, 6) * STAGGER_MS, easing: EASE_ARRIVE, fill: 'backwards' }));
      }
      return;
    }
    if (!moves()) { list.style.display = 'none'; return; }
    const a = list.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-4px)' }], { duration: OUT_MS, easing: EASE_LEAVE });
    const hide = () => { if (btn.getAttribute('aria-expanded') === 'false') list.style.display = 'none'; };
    a.onfinish = hide;
    a.oncancel = hide;
  });
  wrap.append(btn, list);
  return wrap;
}

// The "working" pulse: a tiny equalizer + a line of copy. Anything that used
// to be a bare gerund ("Creating…") gets stage lights instead.
export function eqLoader(labelText) {
  const wrap = el('span', 'display: inline-flex; align-items: center; gap: 8px;');
  const eq = el('span');
  eq.className = 'eq-loader';
  eq.append(el('span'), el('span'), el('span'));
  wrap.append(eq, el('span', '', labelText));
  return wrap;
}

// ---- export picks (function names keep the legacy likes wording) ---------------------------------------------------------------
export function exportLikesText(ctx) {
  const picks = model.picksFor(state.crewDoc, ctx.fid);
  // Active members only. Export's own caption calls this output "paste-ready for
  // Bulk paste" — and Bulk paste accepts active members ONLY, so every line we
  // emitted for a removed member came straight back as "Unknown people skipped".
  // The app was handing you a file and then refusing to read it. (Their picks
  // would not render anywhere even if re-imported: every reader filters
  // tombstoned people.) Finish pass, 2026-07-12.
  const isActive = (person) => state.isActivePerson(state.people()[person]);
  const byPerson = {};
  for (const [artist, byP] of Object.entries(picks)) {
    for (const [person, level] of Object.entries(byP)) {
      if (!isActive(person)) continue;
      (byPerson[person] = byPerson[person] || []).push({ artist, level });
    }
  }
  const blocks = [];
  for (const [person, list] of Object.entries(byPerson)) {
    list.sort((a, b) => b.level - a.level || a.artist.localeCompare(b.artist));
    blocks.push(list.map((x) => `${person}: ${x.artist} (${LEVEL_LABELS_V4[x.level]})`).join('\n'));
  }
  return blocks.join('\n\n');
}

export function openExportLikes(host, ctx, onBack) {
  host.textContent = '';
  const col = el('div', 'display: flex; flex-direction: column; gap: 10px;');
  col.appendChild(subviewHead('EXPORT PICKS', onBack));
  const ta = document.createElement('textarea');
  ta.readOnly = true;
  ta.value = exportLikesText(ctx) || 'No picks yet.';
  ta.style.cssText = 'width: 100%; min-height: 220px; background: var(--card); border: 1px solid var(--border-input); border-radius: var(--r-settings); color: var(--text-body); font-size: 12px; font-family: var(--font-ui); padding: 12px; box-sizing: border-box;';
  const copy = el('button', 'font-size: 12px; padding: 9px 16px; align-self: flex-start;', 'Copy to clipboard');
  copy.className = 'btn-tonal';
  copy.addEventListener('click', async () => {
    track('share', { kind: 'export' });
    try { await navigator.clipboard.writeText(ta.value); copy.textContent = 'Copied ✓'; setTimeout(() => { copy.textContent = 'Copy to clipboard'; }, 1500); }
    catch { ta.select(); }
  });
  col.append(ta, copy,
    el('div', 'color: var(--text-tertiary); font-size: 11px; font-weight: 600;', 'Paste-ready for Bulk paste on another crew or fest.'));
  host.appendChild(col);
}

// ---- bulk paste -------------------------------------------------------------------
// Integrity rules (CORE-8): only known people, only artists actually in this
// fest (recorded under the lineup's canonical spelling), only understood
// levels — and if writes are gated (migration pending) NOTHING counts as
// applied. Every skip is reported, never silently dropped.
export function applyBulkText(text, record) {
  const people = new Set(Object.keys(state.people()).filter((n) => !state.people()[n].removed));
  const fest = state.fest();
  const canon = new Map(); // lowercase -> the lineup's canonical spelling
  for (const a of fest.artists || []) canon.set(a.name.toLowerCase(), a.name);
  for (const day of Object.keys(fest.days || {})) {
    for (const a of (fest.days[day].artists || [])) canon.set(a.name.toLowerCase(), a.name);
  }
  let applied = 0;
  let blocked = false;
  const unknownPeople = new Set();
  const unknownArtists = new Set();
  let badLines = 0;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const parsed = parseBulkLineV4(line);
    if (!parsed) { badLines++; continue; }
    if (!people.has(parsed.person)) { unknownPeople.add(parsed.person); continue; }
    const canonical = canon.get(parsed.artistName.toLowerCase());
    if (!canonical) { unknownArtists.add(parsed.artistName); continue; }
    if (record(canonical, parsed.person, parsed.level) === false) { blocked = true; break; }
    applied++;
  }
  return { applied, blocked, unknownPeople: [...unknownPeople], unknownArtists: [...unknownArtists], badLines };
}

export function openBulkPaste(host, actions) {
  host.textContent = '';
  const col = el('div', 'display: flex; flex-direction: column; gap: 10px;');
  col.appendChild(subviewHead('BULK PASTE PICKS', actions.back));
  col.appendChild(el('div', 'color: var(--text-tertiary); font-size: 11.5px; font-weight: 600; line-height: 1.5;',
    'One per line: Person: Artist (Must) · levels: Picked, Picked ×2, Picked ×3, Must. Old exports (Must See, Highlight, Nice to See) work too.'));
  const ta = document.createElement('textarea');
  ta.placeholder = 'Kevin: GRiZ (Must)';
  ta.setAttribute('aria-label', 'Bulk paste picks, one per line');
  ta.style.cssText = 'width: 100%; min-height: 160px; background: var(--card); border: 1px solid var(--border-input); border-radius: var(--r-settings); color: var(--text-primary); font-size: 12.5px; font-family: var(--font-ui); padding: 12px; box-sizing: border-box;';
  const status = el('div', 'color: var(--text-tertiary); font-size: 11.5px; font-weight: 600;');
  const go = el('button', 'font-size: 12px; padding: 9px 16px; align-self: flex-start;', 'Add / Update');
  go.className = 'btn-tonal';
  go.addEventListener('click', () => {
    const r = applyBulkText(ta.value, actions.recordPick);
    if (r.blocked) {
      status.textContent = 'This crew is still updating — nothing was applied. Try again in a moment.';
      return;
    }
    const parts = [`${r.applied} pick${r.applied === 1 ? '' : 's'} applied.`];
    if (r.unknownPeople.length) parts.push(`Unknown people skipped: ${r.unknownPeople.join(', ')}.`);
    if (r.unknownArtists.length) {
      const shown = r.unknownArtists.slice(0, 8).join(', ');
      parts.push(`Not in this lineup: ${shown}${r.unknownArtists.length > 8 ? '…' : ''}.`);
    }
    if (r.badLines) parts.push(`${r.badLines} line${r.badLines > 1 ? 's' : ''} not understood.`);
    status.textContent = parts.join(' ');
    if (r.applied) actions.afterApply();
  });
  col.append(ta, go, status);
  host.appendChild(col);
}

// ---- day image (share a day's wall as a PNG) ----------------------------------------
// The old exporter captured #wall-root — display:none from Settings, so it
// shipped 0-byte PNGs silently, and it grabbed EVERY day at once (CORE-7).
// This one builds one day offscreen at a fixed share-friendly width, checks
// the canvas is real, and says out loud when it can't.

// The wall's own plan for this fest — the exporter offers what the tabs show.
// Every weekend, always: there is no weekend preference left to honour. A
// two-weekend SCHEDULED fest gives each weekend its own tab (MODEL-V4 §2), and
// a lineup-only one shows both, so the strip that used to store a choice in
// `fn_weekend_v1_<fid>` went with the weekend row. This read outlived the
// write and could only ever answer 'all'.
// The fold too (2026-09-17): a share image is the wall you see. A hidden room
// renders nothing on the wall, so it is not in a day's image either, and a
// day the fold emptied is not offered — the one rule, on the one surface it
// had missed (skeptic, ship round).
function planFor(fest) {
  return wallPlanFor(fest, { sort: 'day', query: '', weekend: 'all', folded: loadFolded(fest.id) });
}

// The days a share image can be built for, in the wall's own order, each with
// the label the rail gives it. Flipping Portola to scheduled used to drop
// Afters and Folsom from this list while the wall kept showing them (Codex
// gate, 2026-08-27) — the exporter and the wall draw from one source.
export function dayImageChoices(fest) {
  const plan = planFor(fest);
  if (!plan) return [];
  const out = [];
  if (looseOf(plan).length) out.push({ key: '', label: plan.scheduled ? 'EVERYTHING ELSE' : 'THE LINEUP' });
  for (const d of plan.model.days) out.push({ key: d.key, label: d.sub || d.long });
  for (const e of plan.model.extras) out.push({ key: e.key, label: e.long });
  return out;
}

// The day-less names a scheduled fest still owes the list (a lineup entry
// with no set on any grid); on a lineup fest, THE LINEUP block.
function looseOf(plan) {
  if (!plan.scheduled) return plan.model.looseNoDay;
  const onGrid = new Set();
  for (const d of plan.model.days) if (d.grid) for (const a of state.getDayArtists(d.dayKey, d.weekend)) onGrid.add(a.name);
  return plan.model.looseNoDay.filter((a) => !onGrid.has(a.name));
}

// One row per card the wall would draw, in the wall's order: the grid in
// clock order with stage · start, the billed-but-untimed, then each section's
// shows as section · venue · time — the tilde riding a guessed time.
//
// A CANCELLED act is in the image, marked, last in its block (2026-09-23).
// The image is the wall you see, and a group chat is exactly where a crew-mate
// who has not opened the app learns their pick is off; leaving the card out
// would be the silent disappearance the cancelled state exists to prevent.
// Its row carries its occurrence, so the card the image draws is the struck
// one — every other row stays name + time.
const offRow = (e, ...where) => ({ name: e.name, time: [...where, 'Cancelled'].filter(Boolean).join(' · '), occ: occOf(e) });
const liveFirst = (list) => [...list.filter((a) => !isCancelled(a)), ...list.filter(isCancelled)];
// A section's members in the order its room on the wall shows them: venue
// by venue for the stacks, by start time for a by-time section (v94) — the
// image is the wall you see. Each member carries its venue either way.
function membersOf(fest, key, list) {
  if (sectionLayoutOf(fest, key) === BY_TIME) return timeBandsOf(list).flatMap((b) => b.members);
  return venueGroupsOf(list).flatMap((g) => g.members.map((m) => ({ ...m, venue: g.venue })));
}
function sectionRows(plan, dayKey, out) {
  const fest = state.fest();
  for (const sec of plan.model.sections) {
    for (const m of membersOf(fest, sec.key, sec.byDay.get(dayKey) || [])) {
      out.push(m.cancelled ? offRow(m.e, sec.label, m.venue)
        : { name: m.e.name, time: [sec.label, m.venue, m.e.time ? approxMark(m.e, m.e.time) : null].filter(Boolean).join(' · ') });
    }
  }
}

export function dayArtistsFor(day) {
  const fest = state.fest();
  const plan = planFor(fest);
  if (!plan) return [];
  const d = plan.model.days.find((x) => x.key === day);
  if (d) {
    const out = [];
    if (d.grid) {
      const onGrid = new Set();
      for (const a of [...state.getDayArtists(d.dayKey, d.weekend)].sort((x, y) => x.startMin - y.startMin)) {
        onGrid.add(a.name);
        out.push({ name: a.name, time: `${a.stage} · ${a.startStr}` });
      }
      for (const a of liveFirst(applyWeekend(d.billing || [], d.weekend))) {
        if (!onGrid.has(a.name) && !out.some((o) => o.name === a.name)) out.push(isCancelled(a) ? offRow(a, a.stage || a.venue) : { name: a.name });
      }
    } else {
      for (const a of liveFirst(d.billing || [])) out.push(isCancelled(a) ? offRow(a, a.stage || a.venue) : { name: a.name });
    }
    sectionRows(plan, d.key, out);
    return out;
  }
  const extra = plan.model.extras.find((x) => x.key === day);
  if (extra) {
    // A dated section's image is its WHOLE run — ACL's Late nights span twelve
    // days — so every row says which night, in the date's short form. One
    // artist can play two of them a week apart, and a list that dropped the
    // dates could not tell the crew which door to walk through.
    const dated = extra.byDate ? [...extra.byDate] : [[null, extra.entries || []]];
    const out = [];
    for (const [iso, list] of dated) {
      for (const m of membersOf(fest, extra.key, list)) {
        out.push(m.cancelled ? offRow(m.e, iso && shortDateLabel(iso), m.venue) : {
          name: m.e.name,
          time: [iso && shortDateLabel(iso), m.venue, m.e.time ? approxMark(m.e, m.e.time) : null]
            .filter(Boolean).join(' · '),
        });
      }
    }
    return out;
  }
  if (!day) return liveFirst(looseOf(plan)).map((a) => (isCancelled(a) ? offRow(a, a.stage || a.venue) : { name: a.name }));
  return [];
}

// The one thing that draws a page as a picture: 46 KB over the air that only
// this screen uses, so it is fetched here and not on everybody's first open.
// The worker keeps a copy (APP_EXTRAS), so it works with no signal.
let drawing = null;
function loadCanvasTool() {
  if (typeof window.html2canvas === 'function') return Promise.resolve();
  if (!drawing) {
    drawing = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/vendor/html2canvas.min.js';
      const missing = () => { clearTimeout(hung); drawing = null; s.remove(); reject(new Error('html2canvas-missing')); }; // the next tap asks again
      const hung = setTimeout(missing, 20000); // as long as a sync waits
      s.onload = () => { clearTimeout(hung); if (typeof window.html2canvas === 'function') resolve(); else missing(); }; // a wifi login page loads too
      s.onerror = missing;
      document.head.appendChild(s);
    });
  }
  return drawing;
}

async function buildDayCanvas(day, ctx, dayLabel) {
  await loadCanvasTool();
  const fest = state.fest();
  // Offscreen but laid out (html2canvas can't capture display:none), fixed
  // width so the share artifact is identical from any device.
  const node = el('div', 'position: absolute; left: -10000px; top: 0; width: 1080px; background: #0C0A14; padding: 36px 40px 28px; box-sizing: border-box; font-family: var(--font-ui);');
  const head = el('div', 'display: flex; align-items: baseline; gap: 14px; margin-bottom: 20px;');
  head.appendChild(el('span', `font-family: var(--font-display); letter-spacing: .05em; font-size: 40px; color: rgb(${fest.accent || '192, 132, 252'});`, fest.name.toUpperCase()));
  head.appendChild(el('span', 'color: #8E86A8; font-size: 16px; font-weight: 700;', String(dayLabel || 'THE LINEUP').toUpperCase()));
  node.appendChild(head);
  const grid = el('div', 'display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px;');
  // lowPower ctx: grain + animation lean on mix-blend / keyframes that
  // html2canvas renders unreliably — the flat aura is the honest export.
  const exportCtx = { ...ctx, lowPower: true, onOpenNotes: null, onHold: null, onTap: () => {} };
  for (const a of dayArtistsFor(day)) grid.appendChild(renderCard(a.name, exportCtx, { time: a.time, occ: a.occ }));
  node.appendChild(grid);
  node.appendChild(el('div', 'margin-top: 18px; color: #877FA4; font-size: 12px; font-weight: 700; letter-spacing: .08em;', `${state.crewName().toUpperCase()} · FESTIVAL NAVIGATOR`));
  document.body.appendChild(node);
  try {
    const canvas = await window.html2canvas(node, { backgroundColor: '#0C0A14', scale: 2, width: 1080, windowWidth: 1080 });
    if (!canvas || !canvas.width || !canvas.height) throw new Error('empty-canvas');
    return canvas;
  } finally {
    node.remove();
  }
}

export function openDayImage(host, ctx, onBack) {
  host.textContent = '';
  const col = el('div', 'display: flex; flex-direction: column; gap: 10px;');
  col.appendChild(subviewHead('DAY IMAGE', onBack));
  col.appendChild(el('div', 'color: var(--text-tertiary); font-size: 11.5px; font-weight: 600; line-height: 1.5;',
    'Pick a day — you get a PNG of its wall with everyone’s picks, sized for a group chat.'));
  loadCanvasTool().catch(() => { /* the tap below asks again, and says so */ });
  const status = el('div', 'color: var(--text-tertiary); font-size: 11.5px; font-weight: 600;');
  const fest = state.fest();
  const days = dayImageChoices(fest);
  if (!days.length) status.textContent = 'No lineup yet — nothing to export.';
  for (const { key: day, label: dayLabel } of days) {
    const row = el('button', 'width: 100%;');
    row.className = 'fest-row';
    const label = el('span', 'flex: 1; text-align: left; color: var(--text-primary); font-weight: 700; font-size: 13.5px;', dayLabel);
    const chev = el('span', '', '›'); chev.className = 'chev';
    row.append(label, chev);
    row.addEventListener('click', async () => {
      row.disabled = true;
      status.textContent = 'Framing your wall…';
      try {
        const canvas = await buildDayCanvas(day, ctx, dayLabel);
        const a = document.createElement('a');
        const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        a.download = `${slug(fest.name)}${day ? `-${slug(dayLabel)}` : ''}.png`;
        a.href = canvas.toDataURL('image/png');
        a.click();
        track('share', { kind: 'day_image' });
        status.textContent = 'Saved — check your downloads or share sheet.';
      } catch (e) {
        status.textContent = String(e.message).includes('html2canvas')
          ? 'The image tool didn’t load — check your connection and try again.'
          : 'Couldn’t build the image — try again.';
      } finally {
        row.disabled = false;
      }
    });
    col.appendChild(row);
  }
  col.appendChild(status);
  host.appendChild(col);
}
