// Notes surfaces (reshaped 2026-08-29): scope sheets (artist + day), the
// all-notes HOME, and the newest-note whisper on the wall (used under a room
// head AND for the festival — scope-neutral despite the name; wall.js imports it).
// The sheet opens with the card (card-facts.js) and reads as a conversation —
// no boxes, a note is text on a wash of its author's hue, replies indent one
// gutter under their root.
// Notes are edited/deleted through the tombstone model — an edit overwrites
// the same note id (author + ts unchanged, order stable); a delete writes
// {deleted:true} — and the server's id-prefix rule means you can only ever
// touch your own (NT-3).
// Since 2026-12-18 a pin is the crew's, not the phone's (model.js pinsOf):
// anyone pins or unpins any root note, it says who did, and it shows on the
// wall (pins.js). A note, or a reply, can carry one photo, PDF or video, drawn
// where the note is (media.js); one still on its way out is threaded with the
// rest and says so (outbox.js).
// A reply is a note with one extra key: re = its root's id (threadsFor).
// All doc-derived text renders via textContent (gate rule).
//
// Direction A (2026-08-30, comment-thread redesign). At rest a note is a name,
// a time and words — nothing else. Hover (mouse), press-and-hold (touch) or
// keyboard focus fades in ONE line of plain words under the words:
// `Reply · Pin`, or `Edit · Reply · Pin` on your own. Reply opens a composer
// INLINE at the foot of that thread; replying to a reply pre-fills `@Name` and
// still posts flat (one level, `re = replyTo.re || replyTo.id`). Edit turns the
// words editable in place and the same line becomes `Save · Cancel · Delete` —
// delete has no other door. The sheet's bottom composer is for NEW roots only.
//
// The cue line RESERVES its height and only its contents fade. A line that
// appeared would push every note below it down each time the cursor crossed a
// note — the list would shove itself under your mouse. The row earns its keep
// on threaded roots, where the reply count (information, not an action) lives
// in it at rest.
import * as state from '../state.js';
import * as crew from '../crew.js';
import { dayLabelParts } from '../time.js';
import * as model from './model.js';
import { hslOf, strokeOf } from './palette.js';
import { colorIndexOf } from './wall.js';
import { factsFor, sheetCard, shelfStep, refreshSheetCard, focusQuietly, handNow } from './card-facts.js';
import { GROW_MS, OUT_MS, CASCADE_MS, STAGGER_MS, EASE_SURFACE, canAnimate } from './motion.js';
import { router } from './router.js';
import { safeTop } from './foot.js';
import { saveLS, getLS, initialOf } from '../util.js';
import { track } from '../errlog.js';
import { isSeason } from './events.js'; // a city season's notes say its name (2026-09-25)
import { wordsInto } from './links.js';
import { mark, noteFile } from './media.js';
import { noteLine, pinsRow } from './pins.js';
import { filePicker } from './pick-file.js';
import { inSample } from '../sample-crew.js';
import { send as sendFile, waitingNotes, waitingTargets } from './outbox.js';
import { reportPanel } from './report.js';
import { setHidden } from './hidden.js';
import { wordProblem } from '../word-check.js';

// MODEL-V4 §4 + §3a.3 (Kevin, 2026-09-17). A note is written WHERE YOU ARE
// STANDING, and four places are standable: the festival, a date, a section on
// a date, an artist. A day note is keyed by its ISO DATE, so a two-weekend
// festival's two Fridays are two conversations; a section on a date is keyed
// `<iso>|<section label>`, so Folsom on Friday is its own. Nothing rolls up —
// a Folsom-on-Friday note does not appear under Friday.
// Old keys are read, never rewritten: a note under a weekday label renders
// under the date that label means — both dates on a two-weekend fest — and a
// note under a bare section label stays readable with no way to add to it. The
// mapping lives in model.js; the freeze is untouched.
// The all-notes sheet holds the festival composer and the targets that HAVE
// notes; it is a list of conversations, not a set of doors.
const NOTE_MAX = 500;
const COUNTER_FROM = 60;   // the counter stays out of the way until the cap is near
const HOLD_MS = 350;       // press-and-hold to reveal, on touch
const HOLD_SLOP = 8;       // px of travel that still counts as a press, not a scroll
const ARM_MS = 3000;       // "Sure?" stays armed this long
const DOOR_H = 44;         // the open door's height — also the touch floor

// Motion, the way the rest of the app moves: transforms and opacity, a beat of
// overshoot on the way in, quick and plain on the way out. Low Power and
// reduced-motion make every one of these instant, never broken.
const ARRIVE_MS = 260, UNFOLD_MS = 220, LEAVE_MS = 180;
const EASE_ARRIVE = 'cubic-bezier(.2, 1.15, .35, 1)';
const EASE_LEAVE = 'cubic-bezier(.4, 0, 1, 1)';

// Sheet dismissals go through history (FLOW-2) so browser back and the
// backdrop agree; the direct close stays as the desync-proof fallback.
const requestSheetClose = () => { if (!router || !router.requestClose()) closeSheet(); };


// ---- a date, said the short way -----------------------------------------------------
// "Sat · Sep 26". Every door, sheet title and label a date appears on uses this
// — never the storage key. The wall composes its own copy for a date's door and
// hands it down, so a date reads the same wherever you meet it.
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function shortDayLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return String(iso || '');
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime())) return String(iso);
  return `${WEEKDAYS_SHORT[d.getUTCDay()]} · ${MONTHS_SHORT[Number(m[2]) - 1]} ${Number(m[3])}`;
}

// The one law under all of this: a day note is written where you are standing —
// a DATE, or a SECTION ON a date (`2026-09-25|Folsom`, MODEL-V4 §3a.3). A
// target that is neither is something the festival used to call a day — a
// weekday label, a bare section — and it is read, never added to.
const isDate = (target) => model.ISO_DATE_RE.test(String(target));
const isDayTarget = (target) => isDate(target) || !!model.parseSectionDateKey(target);

// The keys one target's conversation reads from. The last is the target itself
// and the only one anything new is written to; the others are legacy weekday
// keys that still hold notes.
function dayReadKeys(ctx, target) {
  const keys = model.dayNoteKeysFor(state.fest(), target);
  const write = keys[keys.length - 1];
  return keys.filter((k) => k === write || model.noteCount(state.crewDoc, ctx.fid, 'day', k));
}

// Every live note on a target, across those keys, oldest first — what the
// whisper counts and whose newest voice it shows.
function dayNotesOn(ctx, target) {
  const out = [];
  for (const key of model.dayNoteKeysFor(state.fest(), target)) {
    out.push(...model.notesFor(state.crewDoc, ctx.fid, 'day', key));
  }
  return out.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
}

// What a target is CALLED, which is what the wall calls it: "Friday",
// "Folsom · Friday". The date's own name comes off the day axis the shell hands
// down (ctx.festDates) — the wall's date door, in its words — so the sheet says
// what the door said. Where two dates would answer to the same name (a
// two-weekend fest has two Fridays) the axis carries the dated form instead;
// that choice is made once, in the shell, not re-derived here.
function dateLabel(ctx, iso, fallback) {
  const hit = (ctx.festDates || []).find((d) => d && d.iso === iso);
  return (hit && hit.label) || fallback || shortDayLabel(iso);
}
// `fallback` is what the caller already has on screen — the wall hands down the
// day's own name, so a ctx with no axis still says a word rather than a date
// nobody asked for.
export function dayTargetLabel(ctx, target, fallback = null) {
  const sec = model.parseSectionDateKey(target);
  if (sec) return `${dayLabelParts(sec.section).head} · ${dateLabel(ctx, sec.iso, fallback)}`;
  if (isDate(target)) return dateLabel(ctx, target, fallback);
  return dayLabelParts(String(target)).head; // a legacy key, said the way the wall said it
}

// The dates this festival has, in order — grid days, section nights, a dated
// section's own dates. The shell composes the day axis and hands it down as
// ctx.festDates; with none (a tools export, an old caller) the dates dayMeta
// names are the honest fallback.
function festDates(ctx) {
  const seen = new Set();
  const out = [];
  const add = (iso, label) => {
    if (!model.ISO_DATE_RE.test(String(iso)) || seen.has(iso)) return;
    seen.add(iso);
    out.push({ iso, label: label || shortDayLabel(iso) });
  };
  if (Array.isArray(ctx.festDates)) {
    for (const d of ctx.festDates) if (d) add(d.iso, d.label);   // the shell's own order is the axis
  } else {
    const isos = new Set();
    for (const meta of Object.values((state.fest() || {}).dayMeta || {})) for (const iso of model.isosOfDayMeta(meta)) isos.add(iso);
    for (const iso of [...isos].sort()) add(iso);                // ISO strings sort as dates
  }
  // A date somebody already wrote on is a date the sheet must show, whatever
  // the axis says — a festival's days can be re-cut under a live crew doc.
  for (const key of Object.keys(state.crewDoc?.festivals?.[ctx.fid]?.notes?.day || {}).sort()) add(key);
  return out;
}

export function relTime(ts) {
  const ms = Date.now() - Date.parse(ts);
  if (!Number.isFinite(ms) || ms < 0) return 'just now';
  const m = Math.floor(ms / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

export function avatarFor(name, size = 20, font = 8.5) {
  const p = state.people()[name];
  const av = document.createElement('span');
  av.className = 'avatar';
  av.style.width = `${size}px`; av.style.height = `${size}px`; av.style.fontSize = `${font}px`;
  const ci = colorIndexOf(name, p);
  av.style.background = hslOf(ci, 0.5);
  av.style.border = '1px solid ' + strokeOf(ci, false);
  av.textContent = initialOf(name);
  return av;
}

// ---- write helpers (the tombstone model, NT-3) --------------------------------------
// Usage (v108): which door and how long, in words from a list — never the note.
function noteTarget(scope, target) {
  return scope === 'day' ? (String(target || '').includes('|') ? 'section' : 'date') : scope;
}
function noteLen(text) {
  const n = String(text || '').length;
  return n < 40 ? 'short' : n < 200 ? 'medium' : 'long';
}
// Returns the new note's id so the caller can let it arrive (grow in) rather
// than simply be there on the next repaint.
// `made` is a file ready to go (pick-file.js): the note then waits in the
// outbox until the file has landed, and is drawn from there meanwhile.
function addNote(ctx, scope, target, text, { re = null, made = null, pin = false } = {}) {
  if (!ctx.meName) return null;
  const ts = new Date().toISOString();
  const note = re ? { author: ctx.meName, ts, text, re } : { author: ctx.meName, ts, text };
  const id = model.makeNoteId(ctx.meName, ts);
  if (made) sendFile({ noteId: id, fid: ctx.fid, scope, target, note, pin, made });
  else {
    state.recordNote(ctx.fid, scope, target, id, note);
    if (pin) state.recordPin(ctx.fid, id, { by: ctx.meName, ts, on: true });
  }
  track('note_write', { target: noteTarget(scope, target), kind: re ? 'reply' : 'new', len: noteLen(text) });
  if (pin) track('pin', { on: true, target: noteTarget(scope, target) });
  return id;
}

export function setPin(ctx, scope, target, noteId, on) {
  if (!ctx.meName) return;
  state.recordPin(ctx.fid, noteId, { by: ctx.meName, ts: new Date().toISOString(), on });
  track('pin', { on, target: noteTarget(scope, target) });
}

function editNote(ctx, scope, target, note, newText) {
  // Same id, same author, same ts (and same re) — order stays; only the words change.
  const next = { author: note.author, ts: note.ts, text: newText };
  if (note.re) next.re = note.re;
  if (note.file) next.file = note.file;
  state.recordNote(ctx.fid, scope, target, note.id, next);
  track('note_write', { target: noteTarget(scope, target), kind: 'edit', len: noteLen(newText) });
}

function deleteNote(ctx, scope, target, note) {
  const gone = { author: note.author, ts: note.ts, text: '', deleted: true };
  if (note.re) gone.re = note.re;
  if (note.file) gone.file = note.file; // the server deletes the file it names (api/crew.js)
  state.recordNote(ctx.fid, scope, target, note.id, gone);
  track('note_write', { target: noteTarget(scope, target), kind: 'delete' });
}

// ---- the small motion vocabulary ----------------------------------------------------
// Things grow from where they are and travel to where they are going.
function arriveIn(el, ctx) {
  if (!canAnimate(el, ctx)) return;
  el.animate(
    [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
    { duration: ARRIVE_MS, easing: EASE_ARRIVE },
  );
}

// The way out is quick and plain: the row thins, then the write lands.
function thinOut(el, ctx, done) {
  if (!el || !el.isConnected || !canAnimate(el, ctx)) { done(); return; }
  const h = el.getBoundingClientRect().height;
  const a = el.animate(
    [{ opacity: 1, maxHeight: `${h}px` }, { opacity: 0, maxHeight: '0px' }],
    { duration: LEAVE_MS, easing: EASE_LEAVE, fill: 'forwards' },
  );
  let fired = false;
  const go = () => { if (!fired) { fired = true; done(); } };
  a.addEventListener('finish', go);
  setTimeout(go, LEAVE_MS + 60);  // a cancelled animation must never strand the write
}

// The door unfolds INTO the composer: it grows from exactly the height the door
// was standing at, so the composer arrives from where the door already was
// rather than appearing over it.
function unfold(el, ctx, from = DOOR_H) {
  if (!canAnimate(el, ctx)) return;
  const h = el.getBoundingClientRect().height;
  if (!h || h <= from) return;
  el.animate(
    [{ height: `${from}px`, opacity: .6 }, { height: `${h}px`, opacity: 1 }],
    { duration: UNFOLD_MS, easing: EASE_ARRIVE },
  );
}

// ---- shared text field: one auto-growing textarea, one quiet counter -----------------
// 500 characters used to go into a single-line <input> with no wrap, no counter
// and no cue when the browser stopped accepting them (survey, 2026-08-30).
function growingField(value, label, { onInput, onEnter }) {
  const ta = document.createElement('textarea');
  ta.className = 'n-field';
  ta.rows = 1;
  ta.maxLength = NOTE_MAX;
  ta.value = value;
  ta.setAttribute('aria-label', label);
  const counter = document.createElement('span');
  counter.className = 'n-left';
  const grow = () => {
    // jsdom has no layout: scrollHeight is 0 there, and writing that back would
    // collapse the field. Only ever grow from a real measurement.
    ta.style.height = 'auto';
    const h = ta.scrollHeight;
    if (h) ta.style.height = `${Math.min(h, 132)}px`;
    const left = NOTE_MAX - ta.value.length;
    counter.textContent = left <= COUNTER_FROM ? `${left} left` : '';
    counter.classList.toggle('at-cap', left <= 0);
    counter.classList.remove('refused');
    counter.removeAttribute('role');
  };
  // Nothing that fails the word check is saved (word-check.js). The reason
  // stands where the counter does until the words change.
  const passes = () => {
    const problem = wordProblem(ta.value);
    if (!problem) return true;
    counter.textContent = problem;
    counter.classList.add('refused');
    counter.setAttribute('role', 'alert');
    ta.focus();
    return false;
  };
  ta.addEventListener('input', () => { grow(); if (onInput) onInput(ta.value); });
  ta.addEventListener('keydown', (e) => {
    // Enter sends, Shift+Enter is a new line — the grammar every chat field has.
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (onEnter) onEnter(); }
  });
  grow();
  return { ta, counter, grow, passes };
}

const caretToEnd = (el) => {
  el.focus();
  try { el.setSelectionRange(el.value.length, el.value.length); } catch { /* type quirks */ }
};

// ---- one note, the aura way ---------------------------------------------------------
// opts: { reply, pinned (the pin's record), onPinToggle, onOpenFile(from),
//         onEdit(note, text), onDelete(note, row), onBeginEdit, onCancelEdit,
//         editing, ui }
// `editing` is the sheet's per-open draft map (id -> {value, focus, armed}):
// the inline editor lives INSIDE the repainted list, so a remote sync used to
// eat a half-typed edit (Codex gate, 2026-08-29). The draft persists here and
// the editor re-renders from it, caret at the end — and since 2026-08-30 the
// Delete arm ("Sure?") rides in the same map, so a repaint landing inside its
// three seconds no longer silently disarms it.
//
// There is no Reply here, on purpose (Kevin, 2026-08-30). Replying happens at
// the thread's open door — see doorRow.
function noteRow(note, ctx, opts = {}) {
  const ui = opts.ui;
  const row = document.createElement('div');
  row.className = 'n-note' + (opts.reply ? ' n-reply' : '');
  row.dataset.note = note.id;
  const ci = colorIndexOf(note.author, state.people()[note.author]);
  row.style.setProperty('--wash', hslOf(ci, opts.reply ? 0.2 : 0.26));
  row.appendChild(avatarFor(note.author, opts.reply ? 16 : 20, opts.reply ? 7.5 : 8.5));

  const body = document.createElement('div');
  body.className = 'n-body';
  const head = document.createElement('div');
  head.className = 'n-head';
  const who = document.createElement('span');
  who.className = 'n-who';
  who.textContent = note.author === ctx.meName ? 'you' : note.author;
  head.append(who, relTime(note.ts));

  const text = document.createElement('div');
  text.className = 'n-text';
  wordsInto(text, note.text);
  text.hidden = !note.text;

  const mkAction = (label, cls = '') => {
    const b = document.createElement('button');
    b.className = 'note-action' + (cls ? ` ${cls}` : '');
    b.textContent = label;
    return b;
  };

  // Who pinned it is a FACT about the note: it sits with the name and the time
  // and never hides.
  if (opts.pinned) {
    const tag = document.createElement('span');
    tag.className = 'n-pinned';
    tag.append(mark('pin', 12), `Pinned by ${opts.pinned.by === ctx.meName ? 'you' : opts.pinned.by}`);
    head.append(tag);
  }

  // Actions live at the head line's trailing edge and are revealed by hover, a
  // press-and-hold, or keyboard focus — two quiet words at most (Kevin,
  // 2026-08-30). The head row already spans the note, so nothing has to be
  // reserved and nothing below ever moves.
  const acts = document.createElement('span');
  acts.className = 'n-acts';
  const addAct = (btn) => { if (acts.childNodes.length) acts.append(' · '); acts.append(btn); };

  const editing = opts.editing;
  const isEditing = !!(editing && editing.has(note.id));

  if (isEditing) {
    // Editing is a MODE: the words become a field in place, the head line holds
    // the two safe actions, and Delete waits in the opposite corner below —
    // never a neighbour of Save.
    const draft = editing.get(note.id);
    const doSave = () => {
      const v = field.ta.value.trim();
      if (!v && !note.file) return; // a photo may stand without words; a note may not
      if (!field.passes()) return;
      editing.delete(note.id);
      opts.onEdit(note, v);
    };
    const field = growingField(draft.value, 'Edit your note', {
      onInput: (v) => { draft.value = v; },
      onEnter: doSave,
    });
    const { ta, counter } = field;
    ta.dataset.editing = note.id;
    ta.addEventListener('focus', () => { draft.focus = true; if (ui) ui.focusOwner = `edit:${note.id}`; });
    ta.addEventListener('blur', () => { draft.focus = false; });
    text.hidden = false;
    text.replaceChildren(ta);
    // Focus is restored by renderThreads once the row is CONNECTED — a
    // focus() on a detached node is a no-op (Codex gate, 2026-08-29).

    const save = mkAction('Save', 'on');
    save.addEventListener('click', doSave);
    addAct(save);
    const cancel = mkAction('Cancel');
    cancel.addEventListener('click', () => { editing.delete(note.id); opts.onCancelEdit(); });
    addAct(cancel);
    acts.classList.add('open');   // a mode is not a hover state
    head.append(acts);

    const bar = document.createElement('div');
    bar.className = 'n-fieldbar';
    if (opts.onDelete) {
      const del = mkAction(draft.armed ? 'Sure?' : 'Delete', 'n-del');
      // The label changes meaning under a screen-reader user's focus, so say so.
      del.setAttribute('aria-live', 'polite');
      del.addEventListener('click', () => {
        if (!draft.armed) {
          draft.armed = true;
          del.textContent = 'Sure?';
          setTimeout(() => {
            if (!editing.has(note.id)) return;
            draft.armed = false;
            if (del.isConnected) del.textContent = 'Delete';
          }, ARM_MS);
          return;
        }
        editing.delete(note.id);
        opts.onDelete(note, row);
      });
      bar.append(del);
    }
    bar.append(counter);
    body.append(head, text);
    if (note.file) body.append(noteFile(note, { who: who.textContent, onOpen: opts.onOpenFile }));
    body.append(bar);
    row.appendChild(body);
    return row;
  }

  // A note still on its way out has its own two words, under its picture.
  if (note.author === ctx.meName && opts.onEdit && editing && !note.sending) {
    const edit = mkAction('Edit');
    edit.addEventListener('click', () => {
      editing.set(note.id, { value: note.text, focus: true, armed: false });
      if (ui) ui.focusOwner = `edit:${note.id}`;
      opts.onBeginEdit();
    });
    addAct(edit);
  }
  // Somebody else's note can be reported, or the person hidden (report.js).
  // Nobody wrote the sample crew's.
  const reporting = ui && ui.report && ui.report.id === note.id;
  if (note.author !== ctx.meName && ui && !note.sending && !reporting && !inSample()) {
    const report = mkAction('Report');
    report.addEventListener('click', () => { ui.report = { id: note.id, why: null, st: 'ask' }; opts.onReport(); bringUp(document.getElementById('artist-sheet'), note.id); });
    addAct(report);
  }
  if (opts.onPinToggle && !note.sending) {
    const pin = mkAction(opts.pinned ? 'Unpin' : 'Pin', opts.pinned ? 'on' : '');
    pin.addEventListener('click', opts.onPinToggle);
    addAct(pin);
  }
  if (acts.childNodes.length) {
    head.append(acts);
    wireReveal(row, note.id, ui);
  }

  body.append(head, text);
  if (note.file) body.append(noteFile(note, { who: who.textContent, onOpen: opts.onOpenFile }));
  if (reporting) {
    body.append(reportPanel(opts.where(note), ui.report, {
      onChange: opts.onReport,
      onClose: () => { ui.report = null; opts.onReport(); },
      onHide: () => opts.onHide(note, row),
      onUnsent: opts.onUnsent(ui.report),
    }));
  }
  row.appendChild(body);
  return row;
}

// ---- the open door (Kevin's pick, 2026-08-30) ----------------------------------------
// Every thread ends with this: a quiet, ALWAYS-VISIBLE full-width row in the
// current viewer's own colour at a whisper, with their avatar and the word
// "Reply…". It is the whole reply affordance — there is no Reply on any note.
//
// That is what makes "reply to a reply" a non-question. The old design put a
// Reply on every row and then had to explain, with an @mention, that your words
// would land somewhere other than where you pressed. One door per thread, at the
// place the note will actually appear, says the same thing structurally and says
// it before you type instead of after. One level deep stays law, and now the UI
// cannot even ask for anything else.
function doorRow(ctx, onOpen) {
  const b = document.createElement('button');
  b.className = 'n-door';
  const ci = colorIndexOf(ctx.meName, state.people()[ctx.meName]);
  b.style.setProperty('--wash', hslOf(ci, 0.08));
  b.appendChild(avatarFor(ctx.meName, 16, 7.5));
  const label = document.createElement('span');
  label.className = 'n-door-label';
  label.textContent = 'Reply…';
  b.append(label);
  b.setAttribute('aria-label', 'Reply to this thread');
  b.addEventListener('click', onOpen);
  return b;
}

// Hover is the mouse's trigger and lives in CSS; focus-within is the keyboard's
// and lives in CSS too. Touch has neither, so a press-and-hold marks ONE note
// revealed at a time (kept in per-open UI state so a repaint does not lose it).
// The hold is timing-only — it never calls preventDefault. The browser's own
// press-to-select used to run alongside it, and on iOS it won: the note lit up
// as a text selection and the reveal never came (Kevin on v88, 2026-09-25), so
// v3.css turns selection and the callout off on a note (not in its edit field).
function wireReveal(row, noteId, ui) {
  if (!ui) return;
  if (ui.revealed === noteId) row.classList.add('revealed');
  let timer = null, from = null, held = false;
  const clear = () => { if (timer) { clearTimeout(timer); timer = null; } from = null; };
  row.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;   // the mouse has hover
    from = { x: e.clientX, y: e.clientY };
    held = false;
    timer = setTimeout(() => {
      timer = null;
      // A repaint can tear this row out mid-press. A detached row's closest()
      // finds no sheet, and clearing `.revealed` from the LIVE list to mark a
      // row nobody can see would take the reveal off the note under the finger.
      if (!row.isConnected) return;
      ui.revealed = noteId;
      // One note revealed at a time — the sheet is never noisy.
      const scope = row.closest('.sheet') || row.ownerDocument;
      for (const other of scope.querySelectorAll('.n-note.revealed')) other.classList.remove('revealed');
      row.classList.add('revealed');
      held = true;
    }, HOLD_MS);
  });
  // A hold that began on a picture or a link was for the note: the click its
  // lift sends must not also open what was under the finger. The note's own
  // words and the Report panel are buttons to press, however slowly.
  row.addEventListener('click', (e) => {
    if (held && !e.target.closest('.n-acts, .n-report')) { e.preventDefault(); e.stopPropagation(); }
    held = false;
  }, true);
  row.addEventListener('pointermove', (e) => {
    if (!from) return;
    if (Math.abs(e.clientX - from.x) > HOLD_SLOP || Math.abs(e.clientY - from.y) > HOLD_SLOP) clear();
  });
  row.addEventListener('pointerup', clear);
  row.addEventListener('pointercancel', clear);
}

// A root that is gone (tombstoned, or not yet synced) — its replies keep their
// context under this quiet stub. It carries no control of its own: the thread's
// open door sits below the replies and answers it like any other thread, so a
// conversation does not end because someone removed the first thing said in it.
// Someone hidden on this phone (hidden.js) leaves the same stub over what
// others answered them.
function stubRow(author, ctx, hidden) {
  const row = document.createElement('div');
  row.className = 'n-note stub';
  const av = document.createElement('span');
  av.className = 'avatar stub-avatar';
  const body = document.createElement('div');
  body.className = 'n-body';
  const text = document.createElement('div');
  text.className = 'n-text';
  const who = author === ctx.meName ? 'you' : author;
  text.textContent = hidden ? `${who}’s note is hidden on this phone` : who ? `${who} removed this note` : '…';
  body.appendChild(text);
  row.append(av, body);
  return row;
}

// A draft for a note a remote sync just tombstoned has nowhere to land, so it
// goes. The editing map belongs to the SHEET, and a sheet paints as many thread
// hosts as it has keys — a date reads a weekday label and its ISO, the all-notes
// home reads every date, every section and every artist — so the sweep runs ONCE
// against every note the sheet displayed. Inside a host it ran against that
// host's own key, which made each host throw away the others' drafts: Edit on a
// date-keyed note opened no editor at all (Codex, 2026-09-17).
function pruneEditing(editing, live) {
  if (!editing || !editing.size) return;
  for (const id of [...editing.keys()]) if (!live.has(id)) editing.delete(id);
}

// ---- threads, rendered --------------------------------------------------------------
// A pinned root sorts to the top and is a note like any other there, its whole
// thread open under it (Kevin, 2026-12-18: "the full notes thread should show
// the images and pins and links and stuff like in the normal flow with the
// ability to threaded comment"; it used to fold its replies to a count).
// `ui` is the sheet's per-open, never-synced state — see openScopeSheet.
// The inline composer for a thread renders at that thread's FOOT, which is
// where the note will actually land: a note always appends at the end of its
// thread, so a field opened above three existing replies would promise a place
// it cannot keep. For a root with no replies the foot IS directly under the
// note you pressed, which is the common case.
//
// `quiet` suppresses the "No notes yet." caption: a date can read from two
// keys, and the caption belongs to the DATE, not to each key it happens to be
// stored under. `readOnly` takes the reply door away — a legacy section thread
// stays readable and stays exactly as long as it is.
function renderThreads(host, scope, target, ctx, { onChange, editing, ui, quiet = false, readOnly = false, live = null }) {
  host.textContent = '';
  const pins = model.pinsOf(state.crewDoc, ctx.fid);
  const waiting = waitingNotes(ctx.fid, scope, target);
  // One on its way out with its pin on already stands where it will land.
  for (const n of waiting) if (n.sending.pin) pins.set(n.id, { by: n.author, ts: n.ts, on: true });
  const threads = model.threadsFor(state.crewDoc, ctx.fid, scope, target, [...pins.keys()], waiting);
  // What this key still has, for the sheet's own prune (see pruneEditing): one
  // host knows one key, and one key is never the whole sheet.
  if (live) for (const n of model.notesFor(state.crewDoc, ctx.fid, scope, target)) live.add(n.id);
  // Exactly ONE field may claim the caret after a repaint. You can be editing
  // note A while a reply composer is open on thread B, and a restore that
  // simply focused the first live draft would yank the caret out of whichever
  // one you were actually typing in. `ui.focusOwner` records the last field
  // you touched; its own focus flag records whether you are still in it.
  const restoreFocus = () => {
    if (ui.focusOwner === 'reply') {
      const ta = ui.replyFocused && host.querySelector('.n-inline textarea');
      if (ta) { caretToEnd(ta); return; }
    }
    if (!editing) return;
    for (const field of host.querySelectorAll('textarea[data-editing]')) {
      const draft = editing.get(field.dataset.editing);
      if (draft && draft.focus) { caretToEnd(field); return; }
    }
  };
  if (!threads.length) {
    // A person who can write sees the composer right there — the emptiness
    // needs no caption (Kevin, 2026-08-31). Only a nameless viewer, who has
    // no composer, is told the quiet is real.
    if (!ctx.meName && !quiet) {
      const empty = document.createElement('div');
      empty.className = 'n-empty';
      empty.textContent = 'No notes yet.';
      host.appendChild(empty);
    }
    return;
  }

  const sameScope = (r) => r && r.scope === scope && r.target === target;
  const canWrite = !!ctx.meName && !readOnly;
  const noteOps = {
    onEdit: (note, text) => { editNote(ctx, scope, target, note, text); onChange(); },
    onDelete: (note, row) => {
      thinOut(row, ctx, () => { deleteNote(ctx, scope, target, note); onChange(); });
    },
    onBeginEdit: () => onChange({ localOnly: true }),
    onCancelEdit: () => onChange({ localOnly: true }),
    onReport: () => onChange({ localOnly: true }),
    // Only when the panel that would have said so is gone.
    onUnsent: (report) => () => { if ((activeSheetUi !== ui || ui.report !== report) && ctx.onReportUnsent) ctx.onReportUnsent(); },
    where: (note) => ({ fid: ctx.fid, scope, target, note }),
    onHide: (note, row) => {
      ui.report = null;
      thinOut(row, ctx, () => { setHidden(note.author, true); onChange({ localOnly: true }); if (ctx.onHidden) ctx.onHidden(note.author); });
    },
  };
  // A picture opens over its thread, which is still there when it closes.
  const opens = (note) => (from) => { if (ctx.onOpenFile) ctx.onOpenFile({ note, scope, target, from, inThread: true }); };
  // Opening a door: the row you tapped becomes the composer, in place. No
  // @Name to pre-fill — the door already sits under the thread it answers.
  const openDoor = (threadKey) => {
    dropReply(ui);
    ui.reply = { scope, target, threadKey, draft: '' };
    ui.focusOwner = 'reply';
    ui.replyFocused = true;
    ui.unfold = true;
    onChange({ localOnly: true });
  };

  for (const t of threads) {
    const threadKey = t.root ? t.root.id : (t.replies[0] && t.replies[0].re);
    const block = document.createElement('div');
    block.className = 'n-thread';
    const replying = canWrite && sameScope(ui.reply) && ui.reply.threadKey === threadKey;
    if (t.root) {
      const pinned = pins.get(t.root.id) || null;
      block.appendChild(noteRow(t.root, ctx, {
        ...noteOps,
        ui,
        pinned,
        editing,
        onOpenFile: opens(t.root),
        onPinToggle: canWrite ? () => { setPin(ctx, scope, target, t.root.id, !pinned); onChange(); } : null,
      }));
    } else {
      block.appendChild(stubRow(t.stubAuthor, ctx, t.stubHidden));
    }
    // No door under a note that hasn't gone out: there is nothing in the crew
    // for a reply to answer yet.
    const answerable = canWrite && !(t.root && t.root.sending);
    if (t.replies.length || answerable) {
      const replies = document.createElement('div');
      replies.className = 'n-replies';
      for (const n of t.replies) {
        replies.appendChild(noteRow(n, ctx, { ...noteOps, ui, reply: true, editing, onOpenFile: opens(n) }));
      }
      // The door, or the composer it became.
      if (replying) replies.appendChild(inlineComposer(scope, target, threadKey, ctx, ui, onChange));
      else if (answerable) replies.appendChild(doorRow(ctx, () => openDoor(threadKey)));
      block.appendChild(replies);
    }
    host.appendChild(block);
  }
  restoreFocus();
  if (ui.justAdded) {
    // Not a selector: a note id may hold `.` and `|`, and CSS.escape is not
    // everywhere jsdom goes.
    const fresh = [...host.querySelectorAll('.n-note')].find((n) => n.dataset.note === ui.justAdded);
    if (fresh) {
      arriveIn(fresh, ctx);
      ui.justAdded = null;
      // A pinned one leads the thread and a new one may be under the composer:
      // what you just wrote is always on screen.
      requestAnimationFrame(() => { if (typeof fresh.scrollIntoView === 'function') fresh.scrollIntoView({ block: 'nearest' }); });
    }
  }
  if (ui.unfold && ui.reply && sameScope(ui.reply)) {
    const box = host.querySelector('.n-inline');
    if (box) { unfold(box, ctx); ui.unfold = false; }
  }
}

// The composer that opens where you pressed — always at the foot of a thread,
// which is why it says "Reply…" and nothing else now. Its draft lives in `ui`,
// not in the DOM, so a remote repaint mid-sentence cannot eat it (audit 1.2).
// It took a label and a placeholder until 2026-09-17, for the date door at the
// foot of an all-notes section; that door is gone (§3a.3) and so are they.
// Its file lives in `ui` too, for the same reason.
function dropReply(ui) {
  if (ui.reply && ui.reply.file) ui.reply.file.clear();
  ui.reply = null;
}
function inlineComposer(scope, target, threadKey, ctx, ui, onChange) {
  const wrap = document.createElement('div');
  wrap.className = 'n-inline';
  wrap.dataset.target = target == null ? '' : target;
  wrap.dataset.thread = threadKey == null ? '' : threadKey;
  // Your avatar stays exactly where the door's was, and the field opens where
  // the word "Reply…" stood: the door BECOMES the composer rather than being
  // replaced by one.
  wrap.appendChild(avatarFor(ctx.meName, 16, 7.5));
  const inner = document.createElement('div');
  inner.className = 'n-inline-body';
  const reply = ui.reply;
  // Its two callbacks find the composer on screen NOW: a repaint builds a new
  // one around the same file.
  if (!reply.file) {
    reply.file = filePicker({
      onChange: () => { if (reply.paint) reply.paint(); },
      onInstead: () => { if (reply.ta) reply.ta.focus(); },
    });
  }
  const { file } = reply;
  const send = () => {
    const text = field.ta.value.trim();
    if (file.busy || (!text && !file.made) || !field.passes()) return;
    const id = addNote(ctx, scope, target, text, { re: threadKey, made: file.made });
    dropReply(ui);
    ui.justAdded = id;
    onChange();
  };
  const field = growingField(ui.reply.draft, 'Write a reply', {
    onInput: (v) => { if (ui.reply) ui.reply.draft = v; },
    onEnter: send,
  });
  field.ta.placeholder = 'Reply…';
  field.ta.addEventListener('focus', () => { ui.focusOwner = 'reply'; ui.replyFocused = true; });
  field.ta.addEventListener('blur', () => { ui.replyFocused = false; });
  const bar = document.createElement('div');
  bar.className = 'n-fieldbar';
  const post = document.createElement('button');
  post.className = 'note-action on';
  post.textContent = 'Save';
  post.addEventListener('click', send);
  const cancel = document.createElement('button');
  cancel.className = 'note-action';
  cancel.textContent = 'Cancel';
  cancel.addEventListener('click', () => { dropReply(ui); onChange({ localOnly: true }); });
  bar.append(post, ' · ', cancel, field.counter);
  const line = document.createElement('div');
  line.className = 'composer';
  line.append(file.button, field.ta);
  inner.append(file.strip, line, bar, file.input);
  takesFiles(wrap, field.ta, file);
  reply.ta = field.ta;
  reply.paint = () => { post.disabled = file.busy; };
  reply.paint();
  wrap.appendChild(inner);
  return wrap;
}

// The sheet's bottom composer writes NEW ROOT notes, and only those. Its reply
// state retired 2026-08-30 — replying now happens inline, at the thread you
// pressed, so this box can no longer silently re-aim an already-typed draft at
// a root you have scrolled away from.
// A guest has no composer (v92, first open): in its place, the door in —
// the same question a tap on an artist asks. Only where the shell offers one
// (ctx.onJoin), and never on a thread nobody writes to (a legacy key).
// On an artist's shelf the door names the artist, as its − and + do (the tap
// change, 2026-09-26): the join shelf asks "Join the crew for Robyn as…".
function joinDoor(ctx, artist = null) {
  if (ctx.meName || typeof ctx.onJoin !== 'function') return null;
  const b = document.createElement('button');
  b.className = 'btn-ghost join-door';
  b.style.cssText = 'font-size: 12px; padding: 9px 15px; align-self: center;';
  b.textContent = 'Add yourself to write a note';
  b.addEventListener('click', () => (artist && typeof ctx.onGuestAsk === 'function' ? ctx.onGuestAsk(artist, 'note') : ctx.onJoin()));
  return b;
}

// A paste or a drop is the desktop's way of handing over a photo.
function takesFiles(zone, ta, file) {
  ta.addEventListener('paste', (e) => { if (file.from(e.clipboardData)) e.preventDefault(); });
  zone.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); zone.classList.add('over'); } });
  zone.addEventListener('dragleave', (e) => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('over'); });
  zone.addEventListener('drop', (e) => { zone.classList.remove('over'); if (file.from(e.dataTransfer)) e.preventDefault(); });
}

// onSave(text, { made, pin }). The + adds a photo, video or PDF; once there is
// something to save, one quiet switch under the field pins it for the crew.
function composer(placeholder, onSave) {
  const wrap = document.createElement('div');
  wrap.className = 'composer-wrap';
  const row = document.createElement('div');
  row.className = 'composer';
  let pin = false;
  const save = () => {
    const text = field.ta.value.trim();
    if (file.busy || (!text && !file.made) || !field.passes()) return;
    const { made } = file;
    field.ta.value = '';
    file.clear();
    const was = pin;
    setPinned(false);
    field.grow();
    paint();
    onSave(text, { made, pin: was });
  };
  const field = growingField('', placeholder, { onEnter: save, onInput: () => paint() });
  field.ta.placeholder = placeholder;
  const file = filePicker({ onChange: () => paint(), onInstead: () => field.ta.focus() });
  const btn = document.createElement('button');
  btn.className = 'btn-tonal';
  btn.style.cssText = 'font-size: 12px; padding: 9px 15px; flex: none;';
  btn.textContent = 'Save';
  btn.addEventListener('click', save);
  const pinner = document.createElement('button');
  pinner.type = 'button';
  pinner.className = 'note-action n-pinner';
  pinner.append(mark('pin', 12), 'Pin for everyone');
  const setPinned = (on) => {
    pin = on;
    pinner.setAttribute('aria-pressed', String(on));
    pinner.classList.toggle('on', on);
    pinner.lastChild.textContent = on ? 'Pinned for everyone' : 'Pin for everyone';
  };
  setPinned(false);
  pinner.addEventListener('click', () => setPinned(!pin));
  const bar = document.createElement('div');
  bar.className = 'n-fieldbar';
  bar.append(pinner, field.counter);
  const paint = () => {
    btn.disabled = file.busy;
    bar.hidden = !(field.ta.value.trim() || file.made || file.busy);
  };
  paint();
  row.append(file.button, field.ta, btn);
  wrap.append(file.strip, row, bar, file.input);
  takesFiles(wrap, field.ta, file);
  return wrap;
}

// Every sheet's head: its title and the ✕. No grabber and no drag to close
// (Kevin, from his iPhone at Portola, 2026-09-26: "doesn't work and isn't
// necessary" — the ✕, Escape, Back and a tap on the dimmed wall close every
// sheet). A sheet whose head is the card (the artist's shelf) has only the
// card's ✕. The join shelf (join-shelf.js) builds its own head.
export function sheetChrome(sheet, titleText) {
  const head = document.createElement('div');
  head.style.cssText = 'display: flex; align-items: center; gap: 9px;';
  const title = document.createElement('span');
  title.className = 'sheet-title';
  title.style.flex = '1';
  title.textContent = titleText;
  const close = document.createElement('button');
  close.className = 'sheet-close';
  close.setAttribute('aria-label', 'Close');
  close.textContent = '✕';
  close.addEventListener('click', requestSheetClose);
  head.append(title, close);
  sheet.append(head);
  return head;
}

// The open sheet's repaint hook: remote syncs call refreshOpenSheet() so a
// sheet someone is reading picks up the crew's new notes live (CORE-16).
let activeSheetRepaint = null;
export function refreshOpenSheet() {
  if (activeSheetRepaint) activeSheetRepaint();
}
// Report, asked for on a picture that is open over its own thread (viewer.js):
// the question stands under the note it is about, in the sheet still there.
let activeSheetUi = null;
export function reportInSheet(noteId) {
  if (!activeSheetUi) return;
  activeSheetUi.report = { id: noteId, why: null, st: 'ask' };
  refreshOpenSheet();
  bringUp(document.getElementById('artist-sheet'), noteId);
}
const rowOf = (sheet, noteId) => sheet && [...sheet.querySelectorAll('.n-note')].find((n) => n.dataset.note === noteId);
function bringUp(sheet, noteId) {
  const box = rowOf(sheet, noteId)?.querySelector('.n-report');
  if (box && typeof box.scrollIntoView === 'function') box.scrollIntoView({ block: 'nearest' });
}

// Dialog semantics + focus management (AX-4): the sheet is a modal — it takes
// focus on open, Tab cycles inside it, and focus returns where it was on close.
let restoreFocusTo = null;

// Whoever opened the sheet — captured ONCE, and deliberately not re-captured.
//
// Adding or deleting a note tears the sheet down and rebuilds it. The rebuild
// used to re-capture document.activeElement, which at that moment is the Delete
// button inside the sheet that is about to be destroyed — so on close, focus had
// nowhere to go and fell through to <body>. A keyboard user had to tab from the
// top of the page to find their place again, but only after they had actually
// USED the sheet (finish pass, 2026-07-12).
export function rememberOpener() {
  if (!document.getElementById('sheet-backdrop')) restoreFocusTo = document.activeElement;
}

// The one-time line (the tap change, 2026-09-26): a friend who learned "a tap
// lights it" is told once, inside the first shelf a tap opens, that picking
// moved to the + here. Only someone who has picked before (a fresh member
// never learned the old way), only from a finger or an assistive activation
// (a mouse click still picks), once per device. The marker is device-local
// and try-wrapped, never in the crew doc; an older build never reads it.
export const TAP_NEWS = 'A tap opens the card now — pick with + here.';
const LS_TAP_NEWS = 'fn_tap_news_v1';
let tapNewsSeen = false; // storage blocked: memory holds it for this visit
// "Picked before" is any festival in this crew, then any other crew this
// phone keeps — under the name this phone is in each (Sol 6's review: the
// open festival alone missed a friend whose picks were all at another fest).
// A few local reads, and only until the line has been shown once.
const pickedIn = (doc, me) => !!doc && !!me && Object.values(doc.festivals || {})
  .some((f) => Object.values((f && f.selections) || {}).some((by) => ((by || {})[me] || 0) > 0));
export function pickedBefore(meName) {
  if (pickedIn(state.crewDoc, meName)) return true;
  try {
    for (const { token } of crew.knownCrews() || []) {
      if (!token || token === state.getCrewToken()) continue;
      if (pickedIn(state.cachedDoc(token), crew.me(token))) return true;
    }
  } catch { /* storage blocked: this crew was the one to read */ }
  return false;
}
function tapNews(ctx) {
  const h = handNow();
  if (tapNewsSeen || !ctx.meName || (h !== 'finger' && h !== 'assistive')) return null;
  if (getLS(LS_TAP_NEWS) != null) { tapNewsSeen = true; return null; }
  // The first card a finger opens settles it. Someone who has not picked yet
  // never learned the old way, so for them "now" is news about nothing: it used
  // to wait, and met every new friend on the second card they opened.
  tapNewsSeen = true;
  try { localStorage.setItem(LS_TAP_NEWS, '1'); } catch { /* memory holds it */ }
  if (!pickedBefore(ctx.meName)) return null;
  const line = document.createElement('div');
  line.className = 'shelf-news';
  line.setAttribute('role', 'note');
  line.textContent = TAP_NEWS;
  return line;
}

// Remove the sheet WITHOUT touching focus — this is the re-render path.
// closeSheet() is the "we are really done here" path, and it restores.
function teardownSheet() {
  document.getElementById('sheet-backdrop')?.remove();
  document.getElementById('artist-sheet')?.remove();
  activeSheetRepaint = null;
  activeSheetUi = null;
  unride();
  unride = () => {};
}

// ---- the way in and the way out (the tap change, 2026-09-26) ----------------------------
// A finger's tap on any card opens the artist's shelf now, so this sheet is
// the phone's most-used surface, and it moves the way the join shelf does
// (join-shelf.js): on a phone it RISES from the bottom edge on the arrival
// curve while the wall dims, its parts landing a beat apart, and it leaves
// quick and plain, dropping back to the edge. A desktop's centred dialog keeps
// its scale-fade in (v3.css sheetIn) and fades out. A re-render never arrives
// again, and Low Power or Reduce Motion make both instant.
// The way out drops the ids at its START, so everything that asks "is a sheet
// up?" (closeSheet, rememberOpener, the join shelf, index.html's quiet())
// hears "no" at once, and a new sheet opening sweeps a leaving one away.
let sheetCtx = null; // the ctx of the sheet that is up — its Low Power decides the way out
const leavingSheets = new Set();
const phoneShelf = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && !window.matchMedia('(min-width: 720px)').matches;

// The keys — ONE ride for every sheet (the join shelf's, lifted here: Sol 6's
// review of the tap change, 2026-09-26). A fixed sheet sits at the LAYOUT
// viewport's bottom, which on iOS is behind the keyboard, so while the keys
// are up a sheet follows the VISUAL viewport: a bottom sheet stands on the
// keys with its height capped to what still shows (the notes shelf's sticky
// composer, the join shelf's field and Join, stay above them); a centred
// dialog (an iPad, ≥720) centres in what shows instead of stretching. Nothing
// happens until the keys take more than 40px. Returns the undo; a sheet that
// has left the page stops listening at the next viewport event anyway.
export function rideKeys(sheet) {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  if (!vv || typeof vv.addEventListener !== 'function') return () => {};
  const off = () => {
    vv.removeEventListener('resize', fit);
    vv.removeEventListener('scroll', fit);
  };
  function fit() {
    if (!sheet.isConnected) { off(); return; }
    const keys = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    const up = keys > 40;
    const dialog = !phoneShelf();
    // The keys cover the home indicator: the room kept for it would be a blank band above them.
    if (up) sheet.style.setProperty('--safe-b', '0px'); else sheet.style.removeProperty('--safe-b');
    sheet.style.bottom = up && !dialog ? `${keys}px` : '';
    sheet.style.top = up && dialog ? `${Math.round(vv.offsetTop + (safeTop() + vv.height) / 2)}px` : '';
    // Never taller than what shows (Sol 6's re-review: a 200px floor overran
    // an SE's view with its keys up, and a phone on its side, and clipped the
    // sheet's top) — the margin gives way first, then the floor. max-height is
    // the CONTENT box (a sheet is content-box, 16px of padding each way), so
    // the padding and border come off too: framing an SE showed the sheet's
    // top 20px off the screen when they did not.
    let edge = 0;
    if (up) {
      const cs = window.getComputedStyle(sheet);
      edge = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth']
        .reduce((n, k) => n + (Number.parseFloat(cs[k]) || 0), 0);
    }
    // What shows starts under the clock (foot.js), wherever iOS has panned to.
    const shows = Math.round(vv.height - safeTop());
    const box = Math.min(shows, Math.max(120, shows - (dialog ? 24 : 12)));
    sheet.style.maxHeight = up ? `${Math.max(0, Math.floor(box - edge))}px` : '';
    // Capped, it scrolls — the join shelf is overflow: visible at rest (its
    // chips' rings), and what the cap cut off would hang under the keys.
    sheet.style.overflowY = up ? 'auto' : '';
    // The field being typed in stays in what shows: a sheet that just shrank
    // for the keys can leave it below its fold (a phone on its side).
    const typing = document.activeElement;
    if (up && typing && typing !== sheet && sheet.contains(typing) && typeof typing.scrollIntoView === 'function') {
      typing.scrollIntoView({ block: 'nearest' });
    }
  }
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  fit();
  return off;
}
let unride = () => {};
// A sheet built outside this file (app.js's Invite sheet) rides the keys the
// same way, and its ride ends where every sheet's does: leave() and
// teardownSheet() stop it before the way out, so a sheet on its way out is
// never fitted to the keys going down (the review of v112: the Invite sheet
// kept its own undo and dropped it, and leaving, it jumped the keyboard's
// height mid-exit).
export function rideSheetKeys(sheet) {
  unride();
  unride = rideKeys(sheet);
}
function sweepLeaving() {
  for (const n of leavingSheets) n.remove();
  leavingSheets.clear();
}
function arrive(sheet, backdrop, ctx, parts) {
  if (!canAnimate(sheet, ctx) || !phoneShelf()) return;
  sheet.classList.add('rising'); // the CSS scale-fade stands down: this is the way in
  backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: GROW_MS, easing: 'ease-out', fill: 'backwards' });
  // The box rises on the surface curve, never past its rest: a sheet this
  // tall overshooting 4% lifted its bottom edge ~25px off the screen's for a
  // few frames (the tap walk, 2026-09-26). The little life is its lines'.
  sheet.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: GROW_MS, easing: EASE_SURFACE, fill: 'backwards' });
  parts.filter(Boolean).forEach((n, i) => n.animate(
    [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
    { duration: CASCADE_MS, delay: GROW_MS / 2 + i * STAGGER_MS, easing: EASE_ARRIVE, fill: 'backwards' },
  ));
}
function leave(sheet, backdrop) {
  sheet.removeAttribute('id');
  backdrop.removeAttribute('id');
  activeSheetRepaint = null;
  activeSheetUi = null;
  unride();
  unride = () => {};
  sheet.style.pointerEvents = 'none';
  backdrop.style.pointerEvents = 'none';
  // On its way out it is no longer a dialog: nothing in it takes focus or is
  // read out (two modals at once during a guest's handoff to the join shelf).
  sheet.inert = true;
  sheet.setAttribute('aria-hidden', 'true');
  // A close during the rise leaves from wherever the rise has got to — never
  // snapping up to the rest first (read the live values, then stop the rise).
  const liveT = window.getComputedStyle(sheet).transform;
  const liveO = Number.parseFloat(window.getComputedStyle(backdrop).opacity);
  // …and a step change's height on its way (app.js stepSwapper) leaves at the
  // height it was showing, never the next step's (the review of the v115
  // head: 165px in one frame as the close began).
  const growing = sheet.getAnimations().some((a) => {
    try { return a.effect.getKeyframes().some((k) => 'height' in k); } catch { return false; }
  });
  const liveH = growing ? window.getComputedStyle(sheet).height : '';
  for (const a of [...sheet.getAnimations(), ...backdrop.getAnimations()]) { try { a.cancel(); } catch { /* finished */ } }
  if (liveH) Object.assign(sheet.style, { height: liveH, overflow: 'hidden' });
  leavingSheets.add(sheet);
  leavingSheets.add(backdrop);
  let done = false;
  const gone = () => {
    if (done) return;
    done = true;
    sheet.remove();
    backdrop.remove();
    leavingSheets.delete(sheet);
    leavingSheets.delete(backdrop);
  };
  backdrop.animate([{ opacity: Number.isFinite(liveO) ? liveO : 1 }, { opacity: 0 }], { duration: OUT_MS, easing: EASE_LEAVE, fill: 'forwards' });
  // Where the sheet stands: a rise in flight, or its rest.
  const from = liveT && liveT !== 'none' ? liveT : 'none';
  const out = phoneShelf()
    ? sheet.animate([{ transform: from }, { transform: 'translateY(100%)' }], { duration: OUT_MS, easing: EASE_LEAVE, fill: 'forwards' })
    : sheet.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.98)' }], { duration: OUT_MS, easing: EASE_LEAVE, fill: 'forwards' });
  out.onfinish = gone;
  out.oncancel = gone;
  setTimeout(gone, OUT_MS * 3 + 50); // a backgrounded tab must not leave a sheet behind
}

export function dialogize(sheet, label) {
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', label);
  sheet.tabIndex = -1;
  // Only if focus is not already inside: a finger can reach the composer
  // before this frame runs (a long task after the open), and taking focus
  // back then drops the keyboard mid-word (tests/dialogize-focus.test.mjs).
  requestAnimationFrame(() => { if (!sheet.contains(document.activeElement)) sheet.focus(); });
  // Tab walks the sheet's own controls in order and wraps — moved by the
  // sheet itself, never left to the browser: Safari's Tab skips buttons unless
  // "Press Tab to highlight each item" is on, so a trap that waited for focus
  // to land on its last button never fired there and Tab walked out of the
  // sheet onto the wall (the tap walk, WebKit, 2026-09-26). Links count — the
  // shelf's card carries the map, Tix and Info doors.
  sheet.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.defaultPrevented) return;
    const f = [...sheet.querySelectorAll('button, input, textarea, a[href], [tabindex="0"]')]
      .filter((n) => !n.disabled && !n.closest('[inert]') && n.getClientRects().length);
    if (!f.length) return;
    e.preventDefault();
    const at = f.indexOf(document.activeElement);
    const next = e.shiftKey ? (at <= 0 ? f[f.length - 1] : f[at - 1]) : (at < 0 || at === f.length - 1 ? f[0] : f[at + 1]);
    next.focus();
  });
}

// ---- scope sheet (artist, date or fest) — one surface, three scopes (21g / NT-2) -----
// opts: { occ, label, at (a note to land on), reply (open its reply field), report (open its report) }. `target` for a day sheet is the ISO date, and `label`
// is what the wall's door called the date ("Saturday", "Sat · Sep 26"). It may read
// from more than one key — the date, plus any legacy weekday key that maps to
// it — so the threads render into one host per key, in one list. New notes only
// ever land on the date.
function openScopeSheet(scope, target, ctx, onChange, opts = {}) {
  const occ = opts.occ || null;
  rememberOpener();  // no-op on a re-render — the original opener is kept
  const swapping = !!document.getElementById('artist-sheet'); // one sheet replacing another: no second arrival
  sweepLeaving();
  teardownSheet();   // NOT closeSheet(): a re-render must not restore focus
  sheetCtx = ctx;
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.id = 'sheet-backdrop';
  backdrop.addEventListener('click', requestSheetClose);
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.id = 'artist-sheet';

  // Per-open UI state that must survive live repaints (never synced).
  const editing = new Map(); // note id -> { value, focus, armed } — inline edit drafts
  // revealed: the held note's id (touch only — hover and focus live in CSS).
  // reply:    where the inline composer sits, and its draft, kept OUT of the DOM.
  const ui = { revealed: null, reply: null, justAdded: null, unfold: false, focusOwner: null, replyFocused: false,
    report: opts.report ? { id: opts.at, why: null, st: 'ask' } : null };

  let paintHeader = () => {};
  let headerHost = null;
  if (scope === 'artist') {
    // The header IS the card, grown once more; the ✕ lives in its corner
    // (Kevin's alignment note, 2026-08-29), and nothing sits above it.
    headerHost = document.createElement('div');
    sheet.appendChild(headerHost);
    // The shelf (the tap change, Kevin 2026-09-26): the card carries − and
    // + in its two bottom corners — the one place a finger picks (his round
    // after trying it: no meter between them; your level is your own chip).
    // A step redraws the card in place, with the zoom's motion, and never
    // moves − or + under the finger (refreshSheetCard).
    // No notes chip on the header: this sheet IS the thread (§4).
    let card = null;
    const stepped = () => refreshSheetCard(card, factsFor(target, ctx, occ), { ...cardOpts(), ctx, scroller: sheet });
    const cardOpts = () => ({ onClose: requestSheetClose, notesChip: false, step: shelfStep(target, ctx, stepped) });
    // A repaint (a crew-mate's sync, a note added) redraws the card IN PLACE
    // and instantly: a focused − or + keeps its focus and the row its place
    // (the review of the tap change: a rebuild dropped a key's focus to <body>).
    paintHeader = () => {
      if (card && card.isConnected) {
        refreshSheetCard(card, factsFor(target, ctx, occ), { ...cardOpts(), ctx: { lowPower: true }, scroller: sheet });
        return;
      }
      card = sheetCard(factsFor(target, ctx, occ), cardOpts());
      headerHost.replaceChildren(card);
    };
    paintHeader();
    const news = swapping ? null : tapNews(ctx);
    if (news) sheet.appendChild(news);
  } else {
    // A day target says itself the way the wall said it; the festival says its
    // name. Neither ever shows a storage key.
    const title = scope === 'day' ? (opts.label || dayTargetLabel(ctx, target)) : state.fest().name;
    sheetChrome(sheet, String(title).toUpperCase());
  }

  // A day sheet on anything but a date or a section-on-a-date is history: a
  // bare section label, or a day whose festival file never carried a date. It
  // reads and takes nothing new.
  const readOnly = scope === 'day' && !isDayTarget(target);
  const keys = scope === 'day' ? dayReadKeys(ctx, target) : [target];
  const wrap = document.createElement('div');
  // The same 14px a thread keeps from its neighbour, so two keys read as one
  // conversation rather than two lists.
  wrap.style.cssText = 'display: flex; flex-direction: column; gap: 14px;';
  const hosts = keys.map((key) => {
    const host = document.createElement('div');
    host.className = 'n-list';
    wrap.appendChild(host);
    return { key, host };
  });
  sheet.appendChild(wrap);

  // The composer lives OUTSIDE paint() — a remote sync repainting the list
  // must never eat a half-typed note (audit 1.2). localOnly changes (an edit
  // begun, a reply opened) repaint without pushing anything. It writes to the
  // LAST key, which for a date is the date itself.
  const writeTo = keys[keys.length - 1];
  const box = ctx.meName && !readOnly ? composer('Add a note…', (text, more) => {
    ui.justAdded = addNote(ctx, scope, writeTo, text, more);
    paint();
    onChange();
  }) : null;
  // The scope sheet's composer is its foot, and sticks there (v3.css
  // .composer-foot); All notes keeps its composer at the top, in the flow.
  if (box) box.classList.add('composer-foot');

  const paint = () => {
    paintHeader();
    const live = new Set();
    for (const { key, host } of hosts) {
      renderThreads(host, scope, key, ctx, {
        onChange: (o = {}) => { paint(); if (!o.localOnly) onChange(); },
        editing,
        ui,
        quiet: true,
        readOnly,
        live,
      });
    }
    pruneEditing(editing, live);
    // The caption belongs to the scope, not to each key it reads from — and
    // only a nameless viewer, who has no composer, needs telling.
    if (!ctx.meName && !hosts.some(({ key }) => model.noteCount(state.crewDoc, ctx.fid, scope, key))) {
      const empty = document.createElement('div');
      empty.className = 'n-empty';
      empty.textContent = 'No notes yet.';
      hosts[0].host.appendChild(empty);
    }
  };
  if (opts.reply && opts.at && ctx.meName && !readOnly) {
    const key = keys.find((k) => model.notesFor(state.crewDoc, ctx.fid, scope, k).some((n) => n.id === opts.at));
    // The field takes the caret below, once the sheet is in the page: a field
    // that isn't attached can't be focused, and a replyFocused set here would
    // stay true with nothing to clear it, so a later repaint (a save from the
    // composer, a friend's sync) pulled the caret into this field mid-word.
    if (key !== undefined) { ui.reply = { scope, target: key, threadKey: opts.at, draft: '' }; ui.focusOwner = 'reply'; }
  }
  paint();
  let door = null;
  if (box) sheet.appendChild(box);
  else if (!readOnly) { door = joinDoor(ctx, scope === 'artist' ? target : null); if (door) sheet.appendChild(door); }
  document.body.append(backdrop, sheet);
  const spoken = scope === 'artist' ? target
    : scope === 'day' ? (opts.label || dayTargetLabel(ctx, target))
      : state.fest().name;
  dialogize(sheet, scope === 'artist' ? spoken : `${spoken} notes`);
  activeSheetRepaint = paint;
  activeSheetUi = ui;
  unride = rideKeys(sheet);
  if (opts.at) landOn(sheet, opts.at, ctx);
  // Its own focus listener sets replyFocused, so the flag is only ever true
  // while the field really has the caret. dialogize leaves focus inside alone.
  if (ui.reply) { const ta = sheet.querySelector('.n-inline textarea'); if (ta) caretToEnd(ta); }
  // "+ note" on a set nobody has written about: there is nothing to read, so the
  // caret is in the field and you just type. Only for a mouse or a key: on a
  // phone the keyboard would jump up over the card you tapped to look at.
  else if (box && !swapping && scope === 'artist' && ['mouse', 'keyboard'].includes(handNow()) && !model.noteCount(state.crewDoc, ctx.fid, scope, target)) box.querySelector('textarea').focus();
  if (!swapping) arrive(sheet, backdrop, ctx, [headerHost || sheet.querySelector('.sheet-title'), wrap, box || door]);
}

// Opened for one note (a pin's tile, a picture's Reply): the thread stands at
// it, and it glows once so the eye finds it.
function landOn(sheet, noteId, ctx) {
  const row = rowOf(sheet, noteId);
  if (!row) return;
  const to = sheet.scrollTop + row.getBoundingClientRect().top - sheet.getBoundingClientRect().top - 24;
  if (to > 90) sheet.scrollTop = to; // the first note is already in view, under the sheet's title
  if (canAnimate(row, ctx)) row.animate([{ filter: 'brightness(1.7)' }, { filter: 'none' }], { duration: 900, easing: 'ease-out' });
}

export function openArtistSheet(artistName, ctx, onChange, occ = null, at = {}) {
  openScopeSheet('artist', artistName, ctx, onChange, { occ, ...at });
}

// `target` is the date, or the section-on-a-date key (§3a.3); `label` is what
// the wall already showed on the door that opened it. A caller restoring a
// route has only the key and passes null — the label comes back off the axis.
export function openDayNotes(target, label, ctx, onChange, at = {}) {
  openScopeSheet('day', target, ctx, onChange, { label, ...at });
}

export function openFestNotes(ctx, onChange, at = {}) {
  openScopeSheet('fest', null, ctx, onChange, at);
}

export function closeSheet() {
  const wasOpen = document.getElementById('artist-sheet');
  const back = document.getElementById('sheet-backdrop');
  // The ctx of the sheet that is up decides Low Power; a sheet app.js built
  // itself (share, add someone) has none here, and the body's class says it.
  const lp = sheetCtx || { lowPower: document.body.classList.contains('low-power') };
  if (wasOpen && back && wasOpen.isConnected && canAnimate(wasOpen, lp)) leave(wasOpen, back);
  else teardownSheet();
  sheetCtx = null;
  // Nothing was open, so there is nothing to restore — and crucially, nothing to
  // FORGET either. Callers open a sheet with `rememberOpener(); closeSheet();`
  // (belt-and-braces against a sheet already being up), and an unconditional
  // `restoreFocusTo = null` here threw the opener away a moment after it was
  // captured. Caught on staging: the ✕ closed the sheet and focus fell to <body>
  // even though every piece of the fix was in place (finish pass, 2026-07-12).
  if (!wasOpen) return;
  // Quietly: a card the focus returns to must not read it as keyboard
  // navigation and grow a zoom (card-facts.js focusQuietly).
  // A card replaced while the sheet was up — a pick on the shelf's − / +
  // refreshes the wall behind it (the tap change), a crew-mate's poll repaints
  // it — is found again by what it is: the same artist, the same occurrence.
  let back2 = restoreFocusTo;
  if (back2 && !back2.isConnected && back2.dataset && back2.dataset.artist) {
    const same = [...document.querySelectorAll('#wall-root .card[data-artist]')]
      .filter((c) => c.dataset.artist === back2.dataset.artist);
    back2 = same.find((c) => (c.dataset.occ || '') === (back2.dataset.occ || '')) || same[0] || null;
  }
  // Any other opener a repaint replaced is found by the key it says to come
  // back to (data-restore): the people row's + Invite someone is redrawn when
  // an add lands, so focus goes to the new chip, never to <body> (Codex on the
  // tap change's last round, 2026-09-26).
  if (back2 && !back2.isConnected && back2.dataset && back2.dataset.restore) {
    const key = back2.dataset.restore;
    const same = [...document.querySelectorAll('[data-restore]')].filter((n) => n.dataset.restore === key);
    // A shown one first; if the window narrowed so the people row is hidden,
    // the avatar that opens the people menu (where Invite lives on a phone).
    const shown = (n) => n && n.offsetParent !== null;
    back2 = same.find(shown) || [document.getElementById('dock-you'), document.getElementById('rail-you')].find(shown) || same[0] || null;
  }
  if (back2 && back2.isConnected) focusQuietly(back2, {});
  restoreFocusTo = null;
}

// ---- all-notes: the notes HOME (spec F8 / NT-1) --------------------------------------
// You can always ADD a festival note right here — composer first, then the
// scope sections. The empty state is an invitation, never a redirect.
export function openAllNotes(ctx) {
  rememberOpener();
  const swapping = !!document.getElementById('artist-sheet');
  sweepLeaving();
  teardownSheet();
  sheetCtx = ctx;
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.id = 'sheet-backdrop';
  backdrop.addEventListener('click', requestSheetClose);
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.id = 'artist-sheet';
  sheetChrome(sheet, 'ALL NOTES');

  const editing = new Map(); // note id -> { value, focus, armed } — inline edit drafts
  // One `ui` across every section: the inline composer names its own scope +
  // target, so replying works here for artist and day threads too — it used to
  // be fest-only because the one shared composer could only aim at one scope.
  const ui = { revealed: null, reply: null, justAdded: null, unfold: false, focusOwner: null, replyFocused: false };

  // The composer lives OUTSIDE paint() — a remote sync repainting the list
  // must never eat a half-typed festival note (audit 1.2, same discipline as
  // the scope sheet).
  // A city season's notes are called by its name (UX.md §6: "Austin notes",
  // never "festival notes").
  const season = isSeason(state.fest());
  const seasonName = season ? state.fest().name : '';
  const box = ctx.meName ? composer(season ? `Add ${/^[aeiou]/i.test(seasonName) ? 'an' : 'a'} ${seasonName} note…` : 'Add a festival note…', (text, more) => {
    ui.justAdded = addNote(ctx, 'fest', null, text, more);
    paint();
    ctx.onNotesChange();
  }) : null;
  if (box) sheet.appendChild(box);
  else { const door = joinDoor(ctx); if (door) sheet.appendChild(door); }
  const body = document.createElement('div');
  body.style.cssText = 'display: flex; flex-direction: column; gap: 10px;';
  sheet.appendChild(body);

  const repaint = (o = {}) => { paint(); if (!o.localOnly) ctx.onNotesChange(); };

  const paint = () => {
    body.textContent = '';
    const doc = state.crewDoc;
    const fest = state.fest();
    const notes = doc?.festivals?.[ctx.fid]?.notes || {};
    const dates = festDates(ctx);
    const live = new Set();
    let any = false;

    const labelRow = (text) => {
      const lbl = document.createElement('div');
      lbl.className = 'micro-label';
      lbl.textContent = text;
      body.appendChild(lbl);
    };
    const threadsInto = (parent, scope, target, extra = {}) => {
      const host = document.createElement('div');
      host.className = 'n-list grouped';
      parent.appendChild(host);
      renderThreads(host, scope, target, ctx, {
        onChange: repaint, editing, ui, quiet: true, live, ...extra,
      });
      return host;
    };
    const section = (label, scope, target, extra = {}) => {
      if (!model.noteCount(doc, ctx.fid, scope, target) && !waitingNotes(ctx.fid, scope, target).length) return;
      any = true;
      labelRow(label);
      threadsInto(body, scope, target, extra);
    };

    section(season ? seasonName : 'This festival', 'fest', null);

    // Only the targets somebody has WRITTEN on, in wall order: each date, then
    // the sections written on that date (MODEL-V4 §3a.3). Before this the sheet
    // listed every date the festival has with an "+ Add a note for…" door under
    // each — a column of empty rows on a fest with three notes, and a second
    // way to start a thread that was never where you were standing. You write a
    // date's note from the festival's head on that date and a section's from
    // its head on that day (one-line heads, 2026-09-23); the sheet is the list
    // of what has been written — including a date whose wall has no festival
    // room and so no date door (Portola's Thursday) — and the festival
    // composer above is the one composer it holds.
    // A photo still waiting for signal counts as written: it is the note.
    const waitingDay = waitingTargets(ctx.fid, 'day');
    for (const d of dates) {
      const keys = model.dayNoteKeysFor(fest, d.iso).filter((k) => model.noteCount(doc, ctx.fid, 'day', k) || waitingDay.has(k));
      if (keys.length) {
        any = true;
        labelRow(d.label);
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display: flex; flex-direction: column; gap: 10px;';
        body.appendChild(wrap);
        // A legacy weekday note reads as part of its date's conversation, the
        // same way the wall's whisper counts it.
        for (const key of keys) threadsInto(wrap, 'day', key);
      }
      const sections = model.sectionDateKeysOn(doc, ctx.fid, d.iso);
      for (const key of waitingDay) {
        const parsed = key && model.parseSectionDateKey(key);
        if (parsed && parsed.iso === d.iso && !sections.some((s) => s.key === key)) sections.push({ key, section: parsed.section });
      }
      sections.sort((a, b) => a.section.localeCompare(b.section));
      for (const { key, section: label } of sections) {
        section(`${dayLabelParts(label).head} · ${d.label}`, 'day', key);
      }
    }

    // What is left under notes.day: the bare section labels (Afters, Folsom,
    // Late nights) written before a section note knew which night it was on.
    // Readable, and that is all — there is no door back to a target that no
    // longer exists.
    for (const key of model.sectionNoteKeys(doc, ctx.fid, fest, dates.map((d) => d.iso))) {
      section(dayLabelParts(key).head, 'day', key, { readOnly: true });
    }

    for (const artist of new Set([...Object.keys(notes.artist || {}), ...waitingTargets(ctx.fid, 'artist')])) section(artist, 'artist', artist);

    pruneEditing(editing, live);

    if (!any) {
      const empty = document.createElement('div');
      empty.className = 'n-empty';
      // One sentence for every hand (the tap change, 2026-09-26): a finger
      // opens an artist's notes with a tap, a mouse through the zoom's note
      // door — the copy never branches by device.
      empty.textContent = ctx.meName
        ? 'No notes yet — add the first above, or open any artist’s notes.'
        : 'No notes yet.';
      body.appendChild(empty);
    }
  };
  paint();
  document.body.append(backdrop, sheet);
  dialogize(sheet, 'All notes');
  activeSheetRepaint = paint;
  activeSheetUi = ui;
  unride = rideKeys(sheet);
  if (!swapping) arrive(sheet, backdrop, ctx, [...sheet.children].slice(1, 4));
}

// ---- the whisper (2026-08-29, replaces the inline bars) -----------------------------
// Nothing until someone writes; then the NEWEST note (root or reply) as one
// soft wash pinned directly under the room head that opens the thread — Kevin's
// call, 2026-08-29. Tapping it opens that conversation. The head itself is the
// other door (one-line heads, 2026-09-23); the ✎ chips that sat on the day rule
// and on every section header are long gone.
// `pinned`: the ids already standing as tiles right above it, which it never
// says twice. It is still a count of the whole conversation.
function whisperRow(list, ctx, onOpen, aria, pinned = null) {
  const fresh = pinned ? list.filter((n) => !pinned.has(n.id)) : list;
  if (!fresh.length) return null;
  const newest = fresh[fresh.length - 1];
  const line = noteLine(newest);
  const btn = document.createElement('button');
  btn.className = 'day-whisper';
  const ci = colorIndexOf(newest.author, state.people()[newest.author]);
  btn.style.setProperty('--wash', hslOf(ci, 0.26));
  btn.setAttribute('aria-label',
    `${aria}: ${list.length} note${list.length === 1 ? '' : 's'}. Newest — ${newest.author}: ${line.slice(0, 80)}`);
  btn.appendChild(avatarFor(newest.author, 18, 8));
  const who = document.createElement('span');
  who.className = 'who';
  who.textContent = newest.author === ctx.meName ? 'you' : newest.author;
  const text = document.createElement('span');
  text.className = 'text';
  text.textContent = line;
  const more = document.createElement('span');
  more.className = 'more';
  more.textContent = `${list.length} note${list.length === 1 ? '' : 's'} ›`;
  btn.append(who, text, more);
  btn.addEventListener('click', onOpen);
  return btn;
}

// A DAY TARGET's whisper — a date under its rule, a section-on-a-date under
// that section's header on that day, never anywhere else. `label` is what the
// door it sits under is already wearing — the one the aria says out loud,
// because a storage key never appears in the interface. The count spans every
// key the target reads from, so a legacy weekday note is part of the same
// conversation.
export function dayWhisper(target, label, ctx, onOpen) {
  if (!isDayTarget(target)) return null;   // only a real target has a day's notes
  return whisperRow(dayNotesOn(ctx, target), ctx, onOpen, `Notes for ${label || dayTargetLabel(ctx, target)}`,
    model.pinsOf(state.crewDoc, ctx.fid));
}

// A day target's pins, under the same head and above its whisper. Read across
// the same keys the whisper counts.
export function dayPins(target, ctx, onThread) {
  if (!isDayTarget(target)) return null;
  const notes = model.dayNoteKeysFor(state.fest(), target)
    .flatMap((key) => model.pinnedNotes(state.crewDoc, ctx.fid, 'day', key));
  return pinsRow(notes, ctx, { scope: 'day', target, onThread });
}

// The festival's own whisper, at the foot of the wall.
export function festWhisper(ctx, onOpen) {
  return whisperRow(model.notesFor(state.crewDoc, ctx.fid, 'fest', null), ctx, onOpen, 'Notes');
}
