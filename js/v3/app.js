// v3 app shell: boot flow, screen switching (landing / create / join / wall /
// settings / lost states — all six render HERE), wall wiring, sync cadence,
// sheets (the Invite sheet), and the server-side v4 migration call.
// wall.js renders the wall's CONTENT; settings.js and notes.js own their
// surfaces and mount into hosts this shell controls.
import * as state from '../state.js';
import * as crew from '../crew.js';
import * as sync from '../sync.js';
import * as spotify from '../spotify.js';
import * as model from './model.js';
import { loadFestivalIndex, loadFestival, fetchCustomFestivals, mergeCustoms, FESTIVAL_INDEX, defaultFestivalId, notInApp } from '../festivals.js';
import { renderWall, listOffered, refreshCard, showToast, wireScrollspy, restDayRow, holdDayRowEdges, colorIndexOf, positionNowLines, positionNowMarks, scrollToNowLine, dayNavOf, roomsOf, cardFor, roomOf, isStripScroller, DAY_ANCHOR, wallAnchors, pickWallAnchor, resolveWallAnchor, festLinkLabel, nowLanding, nowStops, nowStep, nowPulseable, nowLabelOf, nowSaid, stackRowKey, listFilters, rowKey, dockLinkLabel, LOCATION_KEY } from './wall.js';
import { loadPeopleFilter, savePeopleFilter, togglePerson, pruneToActive, loadFolded, saveFolded, applyFoldToggle, showOf, foldFromShow, showLabel, foldIsSet, showSeeded, rememberShowSeeded, loadView, saveView, viewIsSet, LIST, BOARD } from './filters.js';
import { GROW_MS, OUT_MS, CASCADE_MS, STAGGER_MS, EASE_ARRIVE, EASE_LEAVE, EASE_SURFACE, canAnimate, still } from './motion.js';
import { scrolledBefore, rememberScrolled, dayOfScrollKey, festivalClock } from './now.js';
import { dayLabelParts } from '../time.js';
import { disclosureFold, eqLoader, festRow, gearIcon, lineGlyph, seasonsHead, appendPairs, laterSeasonsFold } from './tools.js';
import { openArtistSheet, openDayNotes, openAllNotes, openFestNotes, closeSheet, refreshOpenSheet, reportInSheet, sheetChrome, dialogize, rememberOpener, shortDayLabel, rideSheetKeys, avatarFor, relTime, setPin } from './notes.js';
import { openViewer, closeViewer } from './viewer.js';
import { initOutbox, fetchAhead, forgetFiles } from './outbox.js';
import { tickSending } from './media.js';
import { renderSettings, refreshCrewShown, appSettings, openSubviewByKey } from './settings.js';
import { onStorageWriteFail, saveLS, errorText, timeoutSignal, initialOf } from '../util.js';
import { router, encodeNotesKey, decodeNotesKey } from './router.js';
import { wireCardZoom, wireCardFocusZoom, zoomCard, unzoom, dismissZoom, zoomedCard, zoomContains, zoomSnapshot, refreshZoom, festPlaceLine, fingerHand, keyHand, focusQuietly } from './card-facts.js';
import { hookGlobalErrors, configureReports, record, track, hostKind } from '../errlog.js';
import { isSeason, seasonLine, seasonLead, seasonOrder, seasonIsOver, seasonNeighbours, lineupDue } from './events.js'; // a city season (2026-09-25); a waiting festival (v123)
// The crash journal listens from the first module tick — an error during
// boot is exactly the kind nobody can describe later (2026-08-31). index.html
// hooks it earlier still, from a module script of its own; this second call
// is a no-op there and the hook everywhere else (the jsdom rigs).
hookGlobalErrors();
// What a crash report may say about who and where (v88, Kevin 2026-09-24:
// the public pid and the person's name in the crew ride along), and every
// secret this device holds, so the reporter can cut each one out of an
// error's words by exact match. Read at the moment of each report.
configureReports({
  context: () => {
    const fid = state.activeFestivalId;
    const listed = fid ? FESTIVAL_INDEX.find((f) => f.id === fid) : null;
    const token = state.getCrewToken();
    const person = crew.myPerson();
    return {
      // A catalogue id is public; a crew's own festival is only 'custom'.
      fest: !fid ? null : (listed ? (listed.custom ? 'custom' : fid) : 'unlisted'),
      pid: (person && person.id) || null,
      name: (token && crew.me(token)) || null,
    };
  },
  secrets: () => {
    const out = [];
    // Each source on its own: one that throws (a blocked store, a mangled
    // list) never costs the others.
    const add = (read) => { try { out.push(...[].concat(read())); } catch { /* the rest still count */ } };
    add(() => crew.knownCrews().map((c) => c && c.token));
    add(() => { const p = crew.myPerson(); return p ? [p.token, ...Object.keys(p.crews || {})] : []; });
    add(() => state.getCrewToken());
    add(() => crew.activeCrewToken());
    add(() => window.sessionStorage.getItem('fn_pending_absorb'));
    return out;
  },
});
import { createSortControl } from './sort-control.js';
// The people menu (2026-09-26): your avatar opens Highlight, the twin of Show.
import { buildHighlightMenu, paintHighlightMenu, menuActionRow, ensurePill, setSlot, markRects, marksFromFaces, faceRects, PEOPLE_WORDS, PILL_FACES, pillWidth } from './people-menu.js';
import { passesPeople } from './filters.js';
import { nameProblem, ACTIVE_PEOPLE_MAX } from '../name-rules.mjs';
import { startFavicon } from './favicon.js';
import { hslOf, strokeOf, nextColorIndex } from './palette.js';
// Entering a crew you already have a life in (2026-09-23): recognized on
// open, and the one-time offer to bring your picks from another crew.
import { planBringPicks, bringFromSource, bringOfferCopy, bringDoneLine, bringAnswered, rememberBringAnswer, showBringOffer, settleBringOffer, dismissBringOffer, bringOfferCard } from './crew-entry.js';
import { showActionToast } from './wall.js';
import { openImportSheet } from './import.js'; // picks from a festival app's schedule export (2026-09-26)
// First open, wall first (v92, 2026-09-25): a guest's welcome, once per phone.
import { welcomeCopy, welcomeSeen, rememberWelcomeSeen, joinedWelcomeSeen, rememberJoinedWelcomeSeen, showWelcome, dismissWelcome, welcomeCard, WORDS, SAMPLE_WORDS } from './welcome.js';
// The sample crew (2026-12-28): what a stranger is shown. js/sample.js stands in for the phone and the server; here is only what the page says differently.
import { inSample, SAMPLE_ADDRESS, SAMPLE_FEST, SAMPLE_FRIENDS } from '../sample-crew.js';
// The guest shelf round (v92, 2026-09-25): a guest is asked on a shelf over the wall.
import { showJoinShelf, joinShelf } from './join-shelf.js';
// Our plan (2026-09-26): the model, the phone's peek-and-day shelf, and the
// floor they change (the dock plus the peek).
import { planOf, planAt, peekOf, isoAfter } from './plan.js';
import { shortDate } from './events.js';
import { thinnedWords } from './wall.js'; // the List's words for a highlight with nothing here (v103's)
import { paintPlanShelf, planIsOpen, planShowsNow, planHere, planNight, openPlan, afterArrival, closePlan, dropPlan, hidePlanShelf, planDragging, refitPlanShelf, glyph, canShare, holdForShare, dropShares, SHARE_MARK, COPY_MARK } from './plan-shelf.js';
import { footTop, jumpLine, measureFoot, measureOffer, safeBottom, safeTop } from './foot.js';
// The warm open (2026-09-23): paint from what this phone holds, freshen after.
import { festivalIndexFromCache, festivalFromCache, fetchFestivalFile, cachedCustomFestivals, heldFestivalId, peekFestival } from '../festivals.js';
import { startAlerts, alertsSoon } from './alerts.js'; // the iOS app's set alerts (2026-12-18)
import { startGlance, glanceSoon } from './glance.js'; // and its widgets (2026-12-28)
import { hidesIn, isHidden } from './hidden.js'; // who stays off them
import { getLS } from '../util.js';
import { deepMerge } from '../merge.js'; // another crew's saved doc plus its unsent picks, as state.js reads its own

// This module's body is running, so every file it imports arrived and linked.
// index.html's watchdog reads it: an app that never got here is a black page,
// and the page has to say so itself (2026-10-01).
try { window.__fnAppRan = true; window.__fnAppFailed = false; } catch { /* no window: a test's import */ }

const $ = (id) => document.getElementById(id);

// Who may write into the crew on screen (v92). A guest reads — polls, sees
// the crew move — and never writes: no festival row queued, nothing sent, and
// any edits already queued on this phone (an earlier owner's) left untouched
// for their owner (state.js mayWrite; sync.js asks it before every send).
//
// "Guest" is a FACT about this session, set once at the moment it entered the
// crew as one (enterApp, "Not me") and cleared by any join — never re-read
// from storage (review round 3, 2026-09-26). A storage read that starts
// failing after a member's wall painted answers "no name", and a rule derived
// from it silently stopped that member's picks from sending while the dot
// said online. Fail-open for members: only a session that entered as a guest
// is ever held back.
let guestOf = null; // the crew token this session is a guest in, or null
state.setWritePolicy(() => !(guestOf && guestOf === state.getCrewToken()));

// ---- view context ---------------------------------------------------------------
const ctx = {
  fid: null,
  meName: null,
  picks: {},
  affinity: null,
  query: '',
  sort: 'billing',
  lowPower: false,
  migrationPending: false,
  // The wall filter (design option A, 2026-08-27): whose picks the wall
  // highlights. Per-fest, per-tab (filters.js).
  filterPeople: [],
  // The fold (MODEL-V4 §3, 2026-09-16): which of the fest's rooms (the
  // festival itself, Afters, Folsom …) are hidden on every day. Device-local,
  // persisted per fest (filters.js) — never in the crew doc. One door writes
  // it: the show menu on the fest name (§3a.2, Kevin 2026-09-17).
  folded: [],
  // The view (Phase 1, 2026-09-26): 'board' (the wall as it always was) or
  // 'list' (every room by time, a card to a row). Device-local, persisted per
  // fest (filters.js loadView) — never in the crew doc. One door writes it:
  // the Board · List row in the show menu. A fest with no clock has nothing
  // to list by time, so it is always the board there (wall.js listOffered).
  view: BOARD,
  // The past (Phase 1): the clock the fold was last judged at (wall.js
  // foldPast), held still between the moments recomputePast moves it — a
  // boot, a resume, the festival day turning, a NOW tap long after — and what
  // this page has opened (`<iso>|<room>`, 'days'). Memory only: a reveal was
  // a moment, not a choice, and a reload folds the past again.
  pastAt: null,
  pastOpen: new Set(),
  onPast: (key) => togglePast(key),
  now: null, // tests pin the clock; null = new Date() at render
  onTap: handleTap,
  onOpenNotes: (artist, occ = null) => {
    // From the zoom's note door, focus goes back to the card the zoom stood
    // on when the shelf closes — the door itself is gone by then (the tap
    // walk, 2026-09-26: Escape left focus on <body>). Handed over quietly, so
    // it grows no keyboard zoom, before the sheet records its opener.
    const stood = zoomedCard();
    unzoom({ why: 'notes sheet opened', meant: true });
    const a = document.activeElement;
    if (stood && stood.isConnected && (!a || a === document.body || (a.closest && a.closest('#zoom-layer')))) focusQuietly(stood);
    openArtistSheet(artist, ctx, onNotesChange, occ);
    track('notes_open', { target: 'artist' });
    // The occurrence rides in the route key (router.encodeNotesKey — a tagged
    // payload no name can imitate), so back, forward and a refresh reopen
    // THIS set for an artist who plays twice.
    router.push(encodeNotesKey(artist, occ));
  },
  // `target` is a date or a section-on-a-date key (`2026-09-25|Folsom`). The
  // route carries the key itself, so back, forward and a refresh reopen the
  // same thread — the label is only what the door was wearing, and the sheet
  // finds it again off the axis.
  // `at`: the note to land on ({ at, reply }), from a pin's tile or a picture.
  onOpenDayNotes: (target, label = null, at = {}) => {
    openDayNotes(target, label, ctx, onNotesChange, at);
    track('notes_open', { target: String(target).includes('|') ? 'section' : 'date' });
    router.push(`sheet:day:${target}`);
  },
  onOpenFestNotes: (at = {}) => {
    openFestNotes(ctx, onNotesChange, at);
    track('notes_open', { target: 'fest' });
    router.push('sheet:fest');
  },
  // A note's photo, PDF or video, full screen: from a pin's tile on the wall
  // or from the thread it's in. Its own layer, so Back closes it.
  onOpenFile: (what) => {
    unzoom({ instant: true, why: 'file opened' });
    showFile(what);
    track('file_open', { kind: what.note.file.k, from: what.inThread ? 'thread' : 'pin' });
    router.push(`view:${ctx.fid}|${what.note.id}`);
  },
  onNotesChange: () => onNotesChange(),
  // A report that failed after its sheet was closed: nothing is left on screen
  // to say so, and the person believes it went.
  onReportUnsent: () => showToast($('toast-root'), 'Your report didn’t send. Open the note and tap Report to try again.', 8000),
  onHidden: (name) => {
    glanceSoon();
    repaintWall();
    refreshOpenSheet();
    showToast($('toast-root'), `${name}’s notes and photos are hidden on this phone. Settings brings them back.`, 6000);
  },
  openingKey: () => { const day = openingDay(); return day ? day.anchor || day.key : null; },
  // A guest's door in from a notes sheet (v92): the join shelf, no pick waiting.
  onJoin: () => joinFromLayer(),
  // − and + (v92 — Kevin, 2026-09-25): on the zoom's row and, since the tap
  // change, on the notes shelf's card. A member steps their level; a guest's
  // doors ask who they are on the shelf, naming the artist — and only +
  // carries a pick through.
  onStep: (artist, dir) => stepPick(artist, dir),
  onGuestAsk: (artist, intent) => askToJoin(artist, { intent }),
  // ---- the zoom (2026-08-29): hover with intent on a mouse, focus on a key ----
  // wall.js hands every card here; card-facts.js owns the timing and the grow.
  // A finger never grows a zoom: its tap opens the shelf (handleTap).
  wireZoom: (el, artist, occ) => {
    const opts = { onOpenNotes: (a) => ctx.onOpenNotes(a, occ), occ };
    wireCardZoom(el, artist, ctx, opts);
    wireCardFocusZoom(el, artist, ctx, opts);
  },
  // A HOLD is a slow tap (the long-press went with the tap change,
  // 2026-09-26): iOS sends the click on release, and the tap opens the shelf.
  // Where an engine turns a finger's hold into a context menu instead
  // (Android Chrome; Chromium's touch emulation), wall.js hands the card's
  // `contextmenu` here — the same shelf — and a click that engine may still
  // send at the lift is eaten: it would land on the dimmed wall and close the
  // shelf it had just opened.
  onHold: (artist, el, occ) => { eatLiftClick(); handleTap(artist, el, occ, 'finger'); },
};

// Our plan's cache (2026-09-26): the model, whether refreshCtx has made it
// stale, and a generation the shelf compares so a minute tick on an unchanged
// plan never rebuilds a row. Declared up here, beside ctx, because refreshCtx
// writes planDirty and runs before the Our plan block below is reached.
let planDirty = true;
let planModel = null;
let planGen = 0;

// The one click a hold's lift may still send (ctx.onHold): eaten if it comes
// within a beat of the finger lifting, wherever it lands. Gone at the next
// press, at that click, a beat after the lift, or — a finger held on and on —
// after a few seconds regardless.
// An engine that sends the menu on the RELEASE (Windows' press-and-hold) has
// no lift still to come, so the beat also runs from the start; a key, a
// cancelled gesture or the next press stand it down at once (the review of
// the tap change: an Enter's click must never be eaten).
function eatLiftClick() {
  let beat = null;
  const disarm = () => {
    clearTimeout(beat);
    clearTimeout(cap);
    document.removeEventListener('click', eat, true);
    document.removeEventListener('pointerup', lifted, true);
    document.removeEventListener('pointerdown', disarm, true);
    document.removeEventListener('pointercancel', disarm, true);
    document.removeEventListener('keydown', disarm, true);
  };
  const eat = (e) => { disarm(); e.stopPropagation(); e.preventDefault(); };
  const lifted = () => { clearTimeout(beat); beat = setTimeout(disarm, 400); };
  const cap = setTimeout(disarm, 1500);
  document.addEventListener('click', eat, true);
  document.addEventListener('pointerup', lifted, true);
  document.addEventListener('pointerdown', disarm, true);
  document.addEventListener('pointercancel', disarm, true);
  document.addEventListener('keydown', disarm, true);
}

// One zoom at a time, dismissed the way previews are everywhere: a tap or
// press anywhere outside it (the resting card AND its overlay), or Escape.
// Capture-phase so it runs before the tap it is judging. A press OUTSIDE is
// a plain close, never a "stay away" — the pointer is by definition not on
// the card, so nothing would re-grow it, and marking the card dismissed
// poisoned its next hover: leave the overlay, click elsewhere before the
// grace close fires, and the first re-entry did nothing (Codex gate,
// 2026-08-31). Escape keeps the mark — the hand is still on the card there.
// (A finger's tap on another card used to only close a guest's finger zoom
// and eat the click, v92. A finger grows no zoom since the tap change, so the
// only zoom a finger can meet is a mouse's or a key's on a touch screen, and
// its tap there means what it means anywhere: this card's shelf.)
document.addEventListener('pointerdown', (e) => {
  if (!zoomedCard() || zoomContains(e.target)) return;
  const finger = e.pointerType && e.pointerType !== 'mouse';
  unzoom({ why: 'press outside the zoom', meant: finger });
}, true);
// Escape closes ONE layer: a live zoom eats the press before any sheet or
// router handler sees it (capture phase) — never both in one keypress.
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && zoomedCard()) { dismissZoom(); e.stopImmediatePropagation(); e.preventDefault(); }
}, true);

function onNotesChange() {
  sync.scheduleSync();
  repaintWall();
}

// What the full-screen view needs to know about a note, and where its two
// doors lead. `inThread` leaves out the door to the thread it is already in.
function showFile({ note, scope, target, from = null, inThread = false }) {
  const root = !note.re;
  const thread = root ? model.threadsFor(state.crewDoc, ctx.fid, scope, target).find((t) => t.root && t.root.id === note.id) : null;
  const replies = thread ? thread.replies.length : 0;
  const toThread = ({ report = false } = {}) => {
    const at = report ? { at: note.id, report } : { at: note.re || note.id, reply: !replies };
    closeViewer({ instant: true });
    if (scope === 'fest') ctx.onOpenFestNotes(at);
    else if (scope === 'day') ctx.onOpenDayNotes(target, null, at);
    else { openArtistSheet(target, ctx, onNotesChange, null, at); router.push(encodeNotesKey(target, null)); }
  };
  openViewer({
    note, ctx, from, replies,
    who: note.author === ctx.meName ? 'you' : note.author,
    when: relTime(note.ts),
    avatar: avatarFor(note.author, 26, 11),
    pinned: model.pinsOf(state.crewDoc, ctx.fid).has(note.id),
    onThread: inThread ? null : toThread,
    onPin: root && ctx.meName && !note.sending ? (on) => { setPin(ctx, scope, target, note.id, on); onNotesChange(); refreshOpenSheet(); } : null,
    onReport: note.author === ctx.meName || note.sending ? null
      : inThread ? () => { if (!router.requestClose()) closeViewer(); reportInSheet(note.id); }
        : () => toThread({ report: true }),
    onClose: () => { if (!router.requestClose()) closeViewer(); },
  });
}

// Files on their way out (outbox.js). One that has landed lets its note go to
// the crew, pinned if it was sent that way.
function startOutbox() {
  initOutbox({
    onChange: (moved) => { if (moved) tickSending(moved.id, moved.pct); else refreshOpenSheet(); },
    onLanded: (e) => {
      state.recordNote(e.fid, e.scope, e.target, e.id, e.note);
      if (e.pin) state.recordPin(e.fid, e.id, { by: e.note.author, ts: e.note.ts, on: true });
      track('file_sent', { kind: e.note.file.k });
      onNotesChange();
    },
  });
}
// The pinned photos and PDFs of the festival on screen, fetched before anyone
// needs them: the map has to open in a field. A beat after the wall settles.
let aheadTimer = null;
function pinsAhead() {
  clearTimeout(aheadTimer);
  aheadTimer = setTimeout(() => {
    const files = [...model.pinsOf(state.crewDoc, ctx.fid).keys()]
      .map((id) => model.findNote(state.crewDoc, ctx.fid, id)).filter((f) => f && f.note.file).map((f) => f.note.file);
    if (files.length) fetchAhead(files);
  }, 3000);
}

// A fresh start for the layers: the history model forgets them, and a file
// still full screen goes with it (the sheets have their own closer).
function resetLayers() { router.reset(); closeViewer({ instant: true }); }

function refreshCtx() {
  ctx.fid = state.activeFestivalId;
  ctx.meName = crew.me(state.getCrewToken());
  ctx.picks = model.picksFor(state.crewDoc, ctx.fid);
  ctx.affinity = state.affinityLookup(ctx.meName);
  // A remembered filter for someone no longer in the crew would blank the
  // wall with no chip to explain it — prune to the people who are here.
  const stored = loadPeopleFilter(ctx.fid);
  ctx.filterPeople = pruneToActive(stored, state.activePeople().map(([n]) => n));
  // Write the pruned list back, or a departed member's filter would sit in
  // storage and silently reactivate the day they rejoin.
  if (ctx.filterPeople.length !== stored.length) savePeopleFilter(ctx.fid, ctx.filterPeople);
  ctx.folded = loadFolded(ctx.fid);
  ctx.view = listOffered(state.fest()) ? loadView(ctx.fid) : BOARD;
  ctx.festDates = festDatesOf();
  // Every path that changes what Our plan counts comes through here — a pick
  // (which never repaints the wall), a friend's pick, a fold, a member, a new
  // festival file — so this is where the cached plan goes stale.
  planDirty = true;  // The same paths change what the iOS app's set alerts and widgets should say (a
  // no-op until wireAlerts has wired them, and everywhere but the app).
  alertsSoon();
  glanceSoon();
}

// Every date on the day axis, in the wall's order — the grid days (both
// weekends), the nights of a weekday-keyed section, and each date of a dated
// section. This is the list the all-notes sheet opens a door on (MODEL-V4
// §4), so it reads the axis the tabs read rather than dayMeta directly: a
// Portola afters night has a date the wall derives and dayMeta never names.
// The query is stripped deliberately — searching narrows the wall, never the
// dates a crew has notes on.
// A date is CALLED what its door on the wall calls it — "Friday" — because that
// is the door you wrote through, and the sheet has to agree with the door
// (MODEL-V4 §3a.3). The exception is the one that made §4 date-key day notes in
// the first place: a two-weekend fest has two Fridays, and two rows both saying
// "Friday" in a list with no wall under them is the ambiguity the dates were
// meant to end — so where a name would answer for more than one date, EVERY
// date takes the dated form ("Fri · Oct 2"). Decided once, here, where the whole
// axis is visible; notes.js reads the answer and never re-derives it.
function festDatesOf() {
  const fest = state.fest();
  // A city season has no date doors (its months carry no dates), so there is
  // nothing to list — and no reason to build its model on every tap.
  if (!fest || isSeason(fest)) return [];
  const out = [];
  const seen = new Set();
  // The fold is stripped too: a hidden day renders nothing on the wall, but a
  // note already written on it is still a conversation the sheet lists, and
  // it is called what its door would call it.
  for (const day of dayNavOf(fest, { ...ctx, query: '', folded: [] })) {
    for (const iso of day.dates || []) {
      if (!model.ISO_DATE_RE.test(String(iso)) || seen.has(iso)) continue;
      seen.add(iso);
      // A dated section's tab covers many dates, so its own name cannot stand
      // for any one of them; each date says itself.
      out.push({ iso, label: day.dated ? shortDayLabel(iso) : dayLabelParts(day.dayKey || day.key).head });
    }
  }
  return nameDates(out);
}

// The collision pass, on its own so it can be held to account: a name that
// answers for more than one date is no name at all, so every date takes the
// dated form instead. Pure, order-preserving, and it never half-renames — one
// Friday saying "Friday" beside another saying "Fri · Oct 9" would be worse
// than either.
export function nameDates(entries) {
  const taken = new Map();
  for (const d of entries) taken.set(d.label, (taken.get(d.label) || 0) + 1);
  return entries.map((d) => (taken.get(d.label) > 1 ? { ...d, label: shortDayLabel(d.iso) } : d));
}

// ---- the fold (MODEL-V4 §3, §3a.2) -----------------------------------------------
// The show menu on the fest name is the ONE door: unchecking a room hides it on
// every day, and a hidden room renders nothing (2026-09-17) — so the room
// blocks the wall stamps with the key (`.room[data-room]`) are what leaves,
// and what arrives when it comes back — with any day that goes with them
// (foldBlocksOf).
function roomBlocksOf(key) {
  return [...document.querySelectorAll(`#wall-root .room[data-room="${CSS.escape(key)}"]`)];
}
// The tabs the plan gives the wall right now, by key — read before and after
// a fold, so the days a fold takes or gives back are the difference of two
// plans and never a guess read off the DOM. A dated section (Late nights) is
// a tab too, so hiding it takes its block whole.
function planDayKeys() {
  return new Set(dayNavOf(state.fest(), ctx).map((t) => t.key));
}
// The named days as they stand on the wall: one `.day-block` each, holding
// everything the day shows — its rooms, their heads and whispers (one-line
// heads, 2026-09-23). A block is a day, so a day that goes is one element.
function dayBlocksOf(keys) {
  return [...$('wall-root').children].filter((el) => el.classList.contains('day-block') && keys.has(el.dataset.day));
}
// What a fold moves, in the wall's order: every day that goes with it, whole,
// and the room blocks stamped with the key on the days that stay — a room
// inside a day that is leaving already leaves with its day, and moving it
// twice would double its motion. A weekend has no room of its own — it leaves
// and returns as its three days; a Portola Thursday whose only room was
// hidden leaves as its day instead of vanishing on the repaint (Kevin,
// 2026-08-30: nothing vanishes in place, nothing pops).
function foldBlocksOf(key, dayKeys) {
  const days = new Set(dayBlocksOf(dayKeys));
  const rooms = new Set(roomBlocksOf(key).filter((room) => !days.has(room.closest('.day-block'))));
  return [...$('wall-root').querySelectorAll('.day-block, .room')].filter((el) => days.has(el) || rooms.has(el));
}
// The rooms of the festival week the menu offers, hidden or not, in the
// wall's order (wall.js roomsOf reads the fest through the wall's own plan).
export function roomsOnWall() {
  return roomsOf(state.fest(), ctx);
}

// Hiding a room is a small event (Kevin, 2026-08-30: nothing vanishes in place,
// nothing pops): the room leaves quick and plain before the repaint; on the
// way back it arrives with the usual beat. Transforms and opacity only;
// instant under Low Power and reduced motion. The repaint is the wall's own
// path — the days and their tabs are re-read from the plan, so a day with
// nothing visible left goes with its rooms.
// A fold whose room is still on its way out: at most one. Whatever wants the
// page next — the next tick, NOW, a day tab — finishes it first (settleFold),
// so it acts on the wall as it will be and nothing lands on the page after it.
let pendingFold = null; // { finish }
function settleFold() { if (pendingFold) pendingFold.finish(); }
function toggleFoldFlow(key) {
  settleFold();
  settleThin();
  // The setting lands NOW — memory, storage and ctx; only the room's leaving
  // is deferred.
  const { next, folding } = applyFoldToggle(ctx.fid, ctx.folded || [], key);
  // The days before and after, from the plan: what the fold takes with it
  // (a day whose last visible room went; a weekend's three days) and what it
  // gives back.
  const daysBefore = planDayKeys();
  ctx.folded = next;
  keepWallAddress(); // the address says the rooms it is showing (wallUrl)
  const daysAfter = planDayKeys();
  const diff = (a, b) => new Set([...a].filter((k) => !b.has(k)));
  // Where the person is standing, read before anything moves: the element at
  // the top of what they see (wall.js pickWallAnchor). Read now, not after the
  // fade — a room that is leaving is lifted 4px by it.
  let place = takeWallPlace();
  const tookAt = window.scrollY;
  // The everything-hidden notice (wall.js) is the wall's one line when the
  // last room goes: it arrives with the beat once the week has left, and it
  // is the first thing to leave when a room comes back.
  const notice = () => $('wall-root').querySelector(':scope > .wall-empty');
  const arrive = arriveBlocks;
  const anims = [];
  let done = false;
  const fold = {};
  const finish = () => {
    if (done) return;
    done = true;
    if (pendingFold === fold) pendingFold = null;
    // A newer scroll wins (Sol 6's re-review): the page moved since the place
    // was read — a hand scroll during the fade — so the place is read again,
    // where the person is now, with the leaving rooms put back at rest first
    // so their lift does not count. Keeping the old place would pull the page
    // back from where they scrolled.
    if (Math.abs(window.scrollY - tookAt) >= 1) {
      for (const a of anims) { a.onfinish = null; a.oncancel = null; try { a.cancel(); } catch { /* done */ } }
      place = takeWallPlace();
    }
    repaintWall({ place });
    if (!folding) arrive(foldBlocksOf(key, diff(daysAfter, daysBefore)));
    else if (notice()) arrive([notice()]);
  };
  fold.finish = finish;
  const leaving = (folding ? foldBlocksOf(key, diff(daysBefore, daysAfter)) : [notice()].filter(Boolean))
    .filter((block) => canAnimate(block, ctx));
  if (!leaving.length) { finish(); return; }
  pendingFold = fold;
  let pending = leaving.length;
  const settle = () => { pending -= 1; if (pending <= 0) finish(); };
  for (const room of leaving) {
    const a = room.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px)' }],
      { duration: OUT_MS, easing: EASE_LEAVE, fill: 'forwards' });
    a.onfinish = settle;
    a.oncancel = settle;
    anims.push(a);
  }
  setTimeout(finish, OUT_MS * 3 + 50); // a backgrounded tab must not hang the fold
}

// A room coming back arrives with the usual beat (the fold flow's way in).
function arriveBlocks(blocks) {
  blocks.forEach((block, i) => {
    if (!canAnimate(block, ctx)) return;
    block.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
      { duration: CASCADE_MS, delay: i * STAGGER_MS, easing: EASE_ARRIVE, fill: 'backwards' });
  });
}

// "Show all" (v92): the toast a share link's starting view leaves behind
// brings every room back at once — the fold flow's way back, for all of them.
// Nothing leaves, so there is nothing to wait for: the wall repaints, the
// page stays on the day it was on, and what came back arrives with the beat.
function unfoldAll() {
  settleFold();
  const keys = [...(ctx.folded || [])];
  if (!keys.length) return;
  const daysBefore = planDayKeys();
  const place = takeWallPlace();
  saveFolded(ctx.fid, []);
  ctx.folded = [];
  keepWallAddress();
  const daysAfter = planDayKeys();
  const fresh = new Set([...daysAfter].filter((k) => !daysBefore.has(k)));
  repaintWall({ place });
  arriveBlocks([...new Set(keys.flatMap((key) => foldBlocksOf(key, fresh)))]);
}

// ---- the past: one line that flips (Phase 1, 2026-09-26) ---------------------------
// A tap on "EARLIER · 7 SETS" brings that room's past back into its bands,
// for this page only; the same line, in the same spot, now reads "HIDE
// EARLIER" — and a tap folds it again. THE LINE HOLDS STILL under the finger
// both ways (so the flip is a flip, and a second tap needs no aim): opening,
// the past comes down out of it — the cards arrive with the beat, 30 ms apart,
// nearest the line first — and the words cross-fade as the caret turns;
// folding is quick and plain, the past fades and the rows close up under the
// line. The days line at the top of the wall does the same with whole days.
// Low Power and Reduce Motion: instant, the line still held.
let pendingPast = null; // { finish } while a fold's past is fading
function settlePast() { if (pendingPast) pendingPast.finish(); }
const PAST_STAGGER_MS = 30;
function togglePast(key) {
  settleFold();
  settleView();
  settlePast();
  settleThin();
  const root = $('wall-root');
  const lineOf = () => root.querySelector(`.past-line[data-past="${CSS.escape(key)}"]`);
  const line = lineOf();
  if (!line) return;
  const opening = !ctx.pastOpen.has(key);
  const top = line.getBoundingClientRect().top;
  const focused = document.activeElement === line;
  // What the line holds back: whole days (the days line) or a room's cards.
  const pastOf = () => (key === 'days'
    ? [...root.querySelectorAll(':scope > .day-block.past-day')]
    : [...((lineOf() || { parentElement: null }).parentElement || root).querySelectorAll('.card.past')]);
  const land = () => {
    const l = lineOf();
    if (!l) return null;
    const d = l.getBoundingClientRect().top - top;
    if (Math.abs(d) >= 1) window.scrollTo({ top: Math.max(0, window.scrollY + d), behavior: 'auto' });
    if (focused) l.focus({ preventScroll: true });
    if (canAnimate(l, ctx)) {
      l.querySelector('.past-label').animate([{ opacity: 0, transform: 'translateY(3px)' }, { opacity: 1, transform: 'none' }],
        { duration: CASCADE_MS, easing: EASE_ARRIVE });
    }
    return l;
  };
  if (opening) {
    ctx.pastOpen.add(key);
    repaintWall();
    const l = land();
    if (!l || !canAnimate(l, ctx)) return;
    pastOf().forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }],
      { duration: CASCADE_MS, delay: Math.min(i, 12) * PAST_STAGGER_MS, easing: EASE_ARRIVE, fill: 'backwards' }));
    return;
  }
  const leaving = pastOf().filter((el) => canAnimate(el, ctx));
  let done = false;
  const fold = {};
  const finish = () => {
    if (done) return;
    done = true;
    if (pendingPast === fold) pendingPast = null;
    if (document.body.dataset.busy === 'past') delete document.body.dataset.busy;
    ctx.pastOpen.delete(key);
    repaintWall();
    land();
  };
  fold.finish = finish;
  if (!leaving.length) { finish(); return; }
  pendingPast = fold;
  // Busy while it fades (index.html quiet()): a new build's reload must not
  // land in the middle of it.
  if (!document.body.dataset.busy) document.body.dataset.busy = 'past';
  let pending = leaving.length;
  const settle = () => { pending -= 1; if (pending <= 0) finish(); };
  for (const el of leaving) {
    const a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OUT_MS, easing: EASE_LEAVE, fill: 'forwards' });
    a.onfinish = settle;
    a.oncancel = settle;
  }
  setTimeout(finish, OUT_MS * 3 + 50); // a backgrounded tab must not hang the fold
}
// Judge the past again, now, holding the page by time: a set that ended
// while the phone was locked folds away, and the set at the top of what you
// saw — or the nearest one after it — stays where it was on screen. Only
// when nothing is in progress: a zoom, a sheet (a share's included), the menu
// or a fold in flight keep the wall as it is until the next chance.
function pastMayMove() {
  return $('screen-app').style.display !== 'none' && !ctx.query && !document.body.dataset.busy && !document.body.dataset.sharing
    && !zoomedCard() && !document.getElementById('artist-sheet') && !pendingFold && !pendingView && !pendingPast && !pendingThin;
}
function recomputePast() {
  ctx.pastAt = new Date();
  const place = takeWallPlace();
  repaintWall({ place, byTime: true });
}

// ---- the List's highlight: a filter that moves (v103, 2026-09-26) ------------------------
// Kevin: "when in list view — let's have highlight actually filter — only show
// that person(s) picks." wall.js thinByPeople decides what stays; this is how
// the change looks (the motion law): the rows the highlight takes away leave
// quick and plain; then the wall is drawn again with the page held where you
// were standing, the rows that stayed glide from where they were to where they
// are (a FLIP of what is on screen — transforms only), and the rows a wider
// highlight brings back arrive with the beat. What was off screen, before or
// after, just is where it is. Low Power and Reduce Motion: instant, the place
// still held. The highlight itself landed already (filters.js, this tab only).
let pendingThin = null; // { finish } while the rows a highlight took are fading
function settleThin() { if (pendingThin) pendingThin.finish(); }
// Everything that moves when rows come and go, by a key that survives the
// rebuild: the wall's own anchors (heads and cards — wallAnchors), and the
// lines between them (a band's hour, a room's EARLIER, a day's whisper).
function thinItems(root) {
  const where = (el) => {
    const room = el.closest('.room');
    return `${(el.closest('.day-block') || { dataset: {} }).dataset.day || ''}|${room ? room.dataset.room : ''}|${room && room.dataset.iso ? room.dataset.iso : ''}`;
  };
  const items = wallAnchors(root);
  for (const el of root.querySelectorAll('.band-head, .past-line, .day-whisper, .pins, .list-head')) {
    let key;
    if (el.classList.contains('band-head')) key = `band|${where(el)}|${(el.closest('.time-band') || { dataset: {} }).dataset.band || ''}`;
    else if (el.classList.contains('past-line')) key = `past|${el.dataset.past}`;
    else if (el.classList.contains('day-whisper')) key = `whisper|${where(el)}`;
    else if (el.classList.contains('pins')) key = `pins|${el.dataset.pins}`;
    else key = `list|${el.textContent}`;
    items.push({ key, el });
  }
  return items;
}
// `anchor`: the card the person is on (a zoom, a mouse, a keyboard) — the page
// is held by IT, so a row leaving above it never moves what is under the
// pointer (Sol's re-review of v103); without one, by the top of what you see.
function thinBefore({ anchor = null } = {}) {
  const root = $('wall-root');
  const at = new Map();
  const items = thinItems(root);
  for (const { key, el } of items) at.set(key, el.getBoundingClientRect().top);
  let place = null;
  if (anchor) {
    const anchors = wallAnchors(root);
    const i = anchors.findIndex((a) => a.el === anchor);
    if (i >= 0) {
      const el = anchors[i].el;
      place = { key: anchors[i].key, top: el.getBoundingClientRect().top, after: anchors.slice(i + 1).map((a) => a.key),
        day: dayKeyOf(el), room: (el.closest('.room') || { dataset: {} }).dataset.room || null,
        from: el.dataset.nowFrom != null ? Number(el.dataset.nowFrom) : null };
    }
  }
  return { at, place: place || takeWallPlace(), y: window.scrollY };
}
// `keep`: rows the person is still on (row keys) — they stay, dimmed, while
// the rest go.
function thinFlow(before, { keep = rowsInHand() } = {}) {
  settleFold();
  settleView();
  settlePast();
  const root = $('wall-root');
  const vh = window.innerHeight || 0;
  const onScreen = (el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.bottom > 0 && r.top < vh; };
  const people = ctx.filterPeople || [];
  const stays = (card) => passesPeople(ctx.picks, card.dataset.artist, people) || keep.has(rowKey(card));
  // What leaves: the rows the new highlight does not keep, and with them the
  // lines that belong to nothing any more — a band's hour whose rows all go,
  // a room's whisper and EARLIER when the room goes quiet.
  const going = new Set([...root.querySelectorAll('.card[data-artist]')].filter((c) => !stays(c)));
  const allGo = (host) => { const cards = [...host.querySelectorAll('.card[data-artist]')]; return cards.length > 0 && cards.every((c) => going.has(c)); };
  for (const band of root.querySelectorAll('.time-band')) if (allGo(band)) band.querySelectorAll('.band-head').forEach((h) => going.add(h));
  for (const room of root.querySelectorAll('.room')) if (allGo(room)) room.querySelectorAll('.day-whisper, .pins, .past-line').forEach((l) => going.add(l));
  const leaving = [...going].filter((el) => onScreen(el) && canAnimate(el, ctx));
  let done = false;
  const flow = {};
  const anims = [];
  const finish = () => {
    if (done) return;
    done = true;
    if (pendingThin === flow) pendingThin = null;
    if (document.body.dataset.busy === 'thin') delete document.body.dataset.busy;
    for (const a of anims) { a.onfinish = null; a.oncancel = null; try { a.cancel(); } catch { /* done */ } }
    // A hand scroll during the fade wins: the place is read again, there.
    const place = Math.abs(window.scrollY - before.y) >= 1 ? takeWallPlace() : before.place;
    repaintWall({ place });
    if (!canAnimate(root, ctx)) return;
    const arriving = [];
    const moves = [];
    for (const { key, el } of thinItems(root)) {
      if (!onScreen(el)) continue;
      const was = before.at.get(key);
      // Off screen before (or not there at all): it arrives where it is.
      if (was == null || was > vh || was < -el.getBoundingClientRect().height) { arriving.push(el); continue; }
      const dy = was - el.getBoundingClientRect().top;
      if (Math.abs(dy) >= 1) moves.push([el, dy]);
    }
    // Rows closing up after others left are the way out, crisp; rows making
    // room for ones coming back are the way in, with its touch of overshoot.
    const easing = arriving.length ? EASE_ARRIVE : EASE_SURFACE;
    for (const [el, dy] of moves) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: CASCADE_MS, easing });
    arriving.forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
      { duration: CASCADE_MS, delay: STAGGER_MS + Math.min(i, 12) * PAST_STAGGER_MS, easing: EASE_ARRIVE, fill: 'backwards' }));
  };
  flow.finish = finish;
  if (!leaving.length) { finish(); return; }
  pendingThin = flow;
  // Busy while it fades (index.html quiet()): a new build's reload must not
  // land in the middle of it.
  if (!document.body.dataset.busy) document.body.dataset.busy = 'thin';
  let pending = leaving.length;
  const settle = () => { pending -= 1; if (pending <= 0) finish(); };
  for (const el of leaving) {
    const a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OUT_MS, easing: EASE_LEAVE, fill: 'forwards' });
    a.onfinish = settle;
    a.oncancel = settle;
    anims.push(a);
  }
  setTimeout(finish, OUT_MS * 3 + 50); // a backgrounded tab must not hang the filter
}

// Land on picks just made elsewhere (the schedule import, Phase 1 — Sol's
// review of v97): the first of `names` that is on the wall, in the order
// given. A pick that is over is folded and not in the page, so when none of
// them is, the fold that holds the first one is opened — that room's line, or
// the days line — and the wall lands there; nothing else opens. A pick in a
// room the Show menu hid stays hidden: nothing is shown against a choice.
// Returns the card it landed on, or null.
export function landOnPicks(names) {
  const root = $('wall-root');
  const wanted = (names || []).filter(Boolean);
  const cardOf = (n) => root.querySelector(`.card[data-artist="${CSS.escape(n)}"]`);
  const land = (card) => { card.scrollIntoView({ block: 'center', behavior: 'auto' }); return card; };
  for (const n of wanted) { const card = cardOf(n); if (card) return land(card); }
  const shut = [...root.querySelectorAll('.past-line[aria-expanded="false"]')].map((l) => l.dataset.past);
  if (!wanted.length || !shut.length) return null;
  // Which fold holds it: open them all for one render to find out, then keep
  // only that one open.
  const was = new Set(ctx.pastOpen);
  shut.forEach((k) => ctx.pastOpen.add(k));
  repaintWall();
  let key = null;
  for (const n of wanted) {
    const card = cardOf(n);
    if (!card) continue;
    const list = card.closest('.time-list[data-iso]');
    const room = card.closest('.room');
    key = card.closest('.day-block.past-day') ? 'days' : list && room ? `${list.dataset.iso}|${room.dataset.room}` : null;
    if (key) break;
  }
  ctx.pastOpen.clear();
  was.forEach((k) => ctx.pastOpen.add(k));
  if (key) ctx.pastOpen.add(key);
  repaintWall();
  if (!key) return null;
  for (const n of wanted) { const card = cardOf(n); if (card) return land(card); }
  return null;
}

// ---- Board ↔ List (Phase 1, 2026-09-26) --------------------------------------------
// The show menu's view row. The choice lands at once (memory and storage,
// and the row's own words), then the switch is a small event (Kevin, the
// motion law): the old wall fades out quick and plain, the new one is drawn
// with the page held BY TIME — the set at the top of what you saw is at the
// same spot, a grid cell become a row or a row become a cell — and the rooms
// in view rise with the fold's own beat. No card travels from its cell to its
// row: that would be a layout the whole wall redoes (sixty FLIPs), which the
// law rules out. Low Power and Reduce Motion: instant, the place still held.
// The menu stays up behind it (v93's popover), for the next choice.
let pendingView = null; // { finish } while the old wall is fading
function settleView() { if (pendingView) pendingView.finish(); }
// The place the last switch held, and where the page stood after it. Flipping
// Board · List · Board without scrolling in between comes back EXACTLY: each
// switch reusing the first one's place, rather than re-reading "the card at
// the top" of a view whose top card is a different set at nearly the same
// time (the round trip drifted ~60px in the browser contract before this).
// Any scroll since, and the place is read again, where you are.
let viewPlace = null; // { place, y }
function switchView(next) {
  settleFold();
  settleView();
  settleThin();
  if (ctx.view === next || !listOffered(state.fest())) return;
  const root = $('wall-root');
  let place = viewPlace && Math.abs(window.scrollY - viewPlace.y) < 1 ? viewPlace.place : takeWallPlace();
  const tookAt = window.scrollY;
  saveView(ctx.fid, next);
  ctx.view = next;
  track('view_switch', { to: next === LIST ? 'list' : 'board' });
  for (const b of document.querySelectorAll('.sort-pop .view-row [data-view]')) {
    b.setAttribute('aria-selected', b.dataset.view === next ? 'true' : 'false');
  }
  let fade = null;
  let done = false;
  const sw = {};
  const finish = () => {
    if (done) return;
    done = true;
    if (pendingView === sw) pendingView = null;
    // A hand scroll during the fade wins: the place is read again, there.
    if (Math.abs(window.scrollY - tookAt) >= 1) place = takeWallPlace();
    repaintWall({ place, byTime: true });
    if (fade) { fade.onfinish = null; fade.oncancel = null; try { fade.cancel(); } catch { /* done */ } }
    viewPlace = place ? { place, y: window.scrollY } : null;
    arriveBlocks(inView(root));
    keepWallAddress(); // the address says the view it is showing (wallUrl)
  };
  sw.finish = finish;
  if (!canAnimate(root, ctx)) { finish(); return; }
  pendingView = sw;
  fade = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OUT_MS, easing: EASE_LEAVE, fill: 'forwards' });
  fade.onfinish = finish;
  fade.oncancel = finish;
  setTimeout(finish, OUT_MS * 3 + 50); // a backgrounded tab must not hang the switch
}
// What is on screen of the new wall, in its order: the rooms (a day's unit of
// meaning) and anything that stands on its own at the wall's top level (the
// days line, the notes at the foot). What is off screen needs no arrival.
function inView(root) {
  const vh = window.innerHeight || 0;
  return [...root.querySelectorAll('.room, :scope > :not(.day-block)')].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.height > 0 && r.bottom > 0 && r.top < vh;
  });
}

// Where the page stands after the wall changed shape under it (v93): where it
// stood. The element at the top of what you saw — a card or a room's head —
// is back at the same spot on screen, whatever the rooms above it did; if it
// went with the room you hid, the next thing after it takes its spot; with
// nothing left below, the last thing left does. At the top of the page
// nothing moves, and with everything hidden the page goes to the top, where
// the wall says so. No glide: the list changes under a page that stands
// still. (Until v93 this landed on the top of your day whenever you were
// scrolled at all — once per menu when a tick closed the menu, and on every
// tick once the menu stayed up: 3400 -> 552 -> 2812 -> 552 in the walk.)
//
// The place also remembers its TIME (Phase 1): the day, the room and the
// start of the card at the top, so a switch between Board and List — where
// the same set is a grid cell in one and a row in the other — holds the page
// by time (keepWallPlace `byTime`).
function takeWallPlace() {
  const bandTop = jumpLine();
  const anchors = wallAnchors($('wall-root'));
  const items = anchors.map(({ key, el }) => ({ key, top: el.getBoundingClientRect().top }));
  const place = pickWallAnchor(items, bandTop, window.scrollY);
  if (!place) return null;
  const el = anchors.find((a) => a.key === place.key).el;
  return { ...place, day: dayKeyOf(el), room: (el.closest('.room') || { dataset: {} }).dataset.room || null,
    from: el.dataset.nowFrom != null ? Number(el.dataset.nowFrom) : null };
}
const dayKeyOf = (el) => (el.closest('.day-block') || { dataset: {} }).dataset.day || null;
// The same moment on the other view: the card itself when it is drawn there
// too (a List row carries its grid cell's occurrence, so the keys match);
// else, in the same room on the same day, the set that starts nearest it —
// at or after it first (the one you were about to read), else just before.
function atTheSameTime(place, anchors) {
  const same = anchors.find((a) => a.key === place.key);
  if (same) return same.el;
  if (place.from == null) return null;
  let best = null;
  let cost = Infinity;
  for (const { el } of anchors) {
    if (el.dataset.nowFrom == null || dayKeyOf(el) !== place.day) continue;
    if ((el.closest('.room') || { dataset: {} }).dataset.room !== place.room) continue;
    const gap = Number(el.dataset.nowFrom) - place.from;
    const c = gap >= 0 ? gap : 0.5 - gap;
    if (c < cost) { cost = c; best = el; }
  }
  return best;
}
function keepWallPlace(place, { byTime = false } = {}) {
  if (!place) return;
  const was = window.scrollY;
  const anchors = wallAnchors($('wall-root'));
  let el = byTime ? atTheSameTime(place, anchors) : null;
  if (!el) {
    const key = resolveWallAnchor(place, anchors.map((a) => a.key));
    el = key ? anchors.find((a) => a.key === key).el : null;
  }
  if (!el) { if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'auto' }); }
  else {
    const delta = el.getBoundingClientRect().top - place.top;
    if (Math.abs(delta) >= 1) window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior: 'auto' });
  }
  // NOW's "still there" is measured in page offsets, and the page's offsets
  // just moved under a view that did not: where the last NOW left the page
  // moves with them, so the next NOW tap goes on to the next stop rather
  // than starting over (Sol 6's re-review).
  const moved = window.scrollY - was;
  if (nowCycle && Math.abs(moved) >= 1) nowCycle.y += moved;
}

// ---- tap cycle -------------------------------------------------------------------
// A multi-day artist has one card under EACH day — a pick must repaint every
// sibling, or the others go stale and invite double-cycling (CORE-15).
function refreshArtistCards(artistName) {
  const els = [...document.querySelectorAll(`#wall-root .card[data-artist="${CSS.escape(artistName)}"]`)];
  if (!els.length) { repaintWall(); return; }
  // The people filter dims and never hides (2026-09-17), so a pick under it
  // is still a single-card refresh: renderCard recomputes the dim from ctx,
  // and no card anywhere has to appear or vanish.
  // A pick while zoomed keeps the zoom: the person is still resting on the
  // card, cycling to MUST while watching the pills. The refreshed node of THE
  // zoomed occurrence (an artist can play twice) slides under the overlay
  // and the overlay's lines are rebuilt in place — no intent delay, no morph.
  const zi = els.indexOf(zoomedCard());
  els.forEach((el, i) => refreshCard(el, artistName, ctx, {
    // The zoom takes the fresh node while the old one is still in the DOM —
    // see refreshCard: the old node's removal blur must find a zoom that has
    // already moved on.
    onSwap: i === zi ? (fresh) => refreshZoom(fresh, ctx) : null,
  }));
  // A refreshed card can be a NEW node, and the now mark rides the node: pick
  // the artist who is playing and the ring would go out until the next tick.
  positionNowMarks($('wall-root'), ctx.now || new Date());
  // A pick changes Our plan's counts, and this path never repaints the wall
  // (so never reaches renderDayNav): the peek is painted here.
  paintPlan();
  // In a List filtered by a highlight, a row that stopped being theirs has
  // just dimmed where it is (refreshCard): it leaves once you leave it.
  watchLeftovers();
}

// ---- a row that stops belonging (Sol's review of v103; call 2d) -------------------
// Filtered to yourself, you un-pick a row: it DIMS where it is — nothing jumps
// under your finger — and it LEAVES at the first natural moment once you have
// let it go: the shelf closed, the zoom gone, the pointer off it, the focus
// moved on (checked every 400 ms while one waits), or the minute tick; any
// repaint in between (a friend's change on the poll) keeps it while you are
// still on it. Each row settles on its OWN (Sol's re-review): one you are
// still on is no reason to keep one you have left, and the page is held by
// the row you are on, so nothing under the pointer moves as another leaves.
// It leaves the way the filter's own changes do (thinFlow): it fades, the rows
// close up, and the room's words and its EARLIER count are right again. While
// the tab is hidden nothing is scanned or reshaped: the watch sleeps, and a
// row let go meanwhile leaves when the page is seen again. No leftover, no timer.
const listThinned = () => $('wall-root').dataset.view === 'list' && listFilters(ctx);
const leftoverRows = () => (listThinned()
  ? [...$('wall-root').querySelectorAll('.card[data-artist]')].filter((c) => !passesPeople(ctx.picks, c.dataset.artist, ctx.filterPeople || []))
  : []);
const pageHidden = () => document.visibilityState === 'hidden';
// The whole wall waits while a sheet is up over it (the finger's shelf — the
// List does not reshape under it) or a zoom is still shrinking away (a
// quarter second, and its card is no longer marked). Only a slot really
// moving counts: a slot left behind with nothing running must never hold the
// wall for good.
const shrinking = (slot) => typeof slot.getAnimations === 'function'
  && slot.getAnimations().some((a) => a.playState === 'running');
const wallHeld = () => !!document.getElementById('artist-sheet')
  || (!zoomedCard() && [...document.querySelectorAll('#zoom-layer .zoom-slot')].some(shrinking));
// The person is on THIS row: its zoom stands, a keyboard is on it (focus, with
// a key the last input — a closed shelf hands focus back to its card for every
// hand, and that is not a finger still there), or a mouse rests on it (never
// a finger's lingering hover).
function inHand(card) {
  if (zoomedCard() === card) return true;
  const a = document.activeElement;
  if (keyHand() && a && (a === card || card.contains(a))) return true;
  try { return !fingerHand() && card.matches(':hover'); } catch { return false; }
}
// Row keys (wall.js rowKey — occurrence and room, never the name: one set in
// two rooms is two rows, and holding one never holds the other).
function rowsInHand() {
  const rows = leftoverRows();
  return new Set((wallHeld() ? rows : rows.filter(inHand)).map(rowKey));
}
// The card the person is on, if any, anywhere on the wall: the page is held by
// it. A mouse between rows holds the card nearest it — the one it is on its way
// to — so a row leaving above never slides the target out from under an
// approaching pointer (the browser contract caught exactly that).
let mouseY = null;
document.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') mouseY = e.clientY; }, { passive: true, capture: true });
function cardInHand() {
  const z = zoomedCard();
  if (z && z.isConnected) return z;
  const root = $('wall-root');
  if (!fingerHand()) {
    const hovered = [...root.querySelectorAll('.card[data-artist]:hover')].pop();
    if (hovered) return hovered;
  }
  const a = document.activeElement;
  if (keyHand() && a && root.contains(a)) return a.closest('.card[data-artist]');
  if (fingerHand() || mouseY == null) return null;
  let best = null;
  let gap = Infinity;
  for (const c of root.querySelectorAll('.card[data-artist]')) {
    const r = c.getBoundingClientRect();
    if (!r.height) continue;
    const d = mouseY < r.top ? r.top - mouseY : mouseY > r.bottom ? mouseY - r.bottom : 0;
    if (d < gap) { gap = d; best = c; }
  }
  return best;
}
let leftoverTimer = 0;
function stopLeftovers() { clearInterval(leftoverTimer); leftoverTimer = 0; }
function watchLeftovers() {
  if (pageHidden() || leftoverTimer || !leftoverRows().length) return;
  leftoverTimer = setInterval(settleLeftovers, 400);
}
function settleLeftovers() {
  if (pageHidden()) { stopLeftovers(); return; } // sleeps; the page shown again wakes it (startClock)
  const rows = leftoverRows();
  if (!rows.length) { stopLeftovers(); return; }
  watchLeftovers(); // awake while any wait (a tick or a wake may be what found them)
  if (document.body.dataset.busy || pendingFold || pendingView || pendingPast || pendingThin) return;
  if (wallHeld()) return;
  const anchor = cardInHand();
  let going = rows.filter((c) => !inHand(c));
  // A row that leaves ABOVE the card the person is on is taken back by
  // scrolling the page up by its height — unless the page is too near its top
  // to scroll that far, and then it would pull the held card up under the
  // pointer. Those wait for the held card to be let go (rows below it never
  // move it, so they always go).
  if (anchor && going.length) {
    const top = anchor.getBoundingClientRect().top;
    const above = going.filter((c) => c.getBoundingClientRect().top < top);
    if (above.length && heightLeaving(above, top) > window.scrollY + 0.5) going = going.filter((c) => !above.includes(c));
  }
  if (!going.length) return;
  if (going.length === rows.length) stopLeftovers();
  const keep = new Set(rows.filter((c) => !going.includes(c)).map(rowKey));
  thinFlow(thinBefore({ anchor }), { keep });
}
// How much of the page above `top` goes with `cards`: a room they empty goes
// to its quiet line (all of it below its head), an hour they empty goes whole,
// and a single row takes its own slot (to the next row's top).
function heightLeaving(cards, top) {
  const gone = new Set(cards);
  const slot = (el) => {
    const r = el.getBoundingClientRect();
    const n = el.nextElementSibling;
    return (n ? n.getBoundingClientRect().top : r.bottom) - r.top;
  };
  let h = 0;
  const rooms = new Set(cards.map((c) => c.closest('.room')).filter(Boolean));
  for (const room of rooms) {
    const all = [...room.querySelectorAll('.card[data-artist]')];
    const head = room.querySelector(':scope > .room-head');
    if (all.every((c) => gone.has(c)) && head && room.getBoundingClientRect().top < top) {
      h += room.getBoundingClientRect().bottom - head.getBoundingClientRect().bottom;
      continue;
    }
    for (const band of room.querySelectorAll('.time-band')) {
      if (band.getBoundingClientRect().top >= top) continue;
      const inBand = [...band.querySelectorAll('.card[data-artist]')];
      if (inBand.length && inBand.every((c) => gone.has(c))) { h += slot(band); continue; }
      for (const c of inBand) if (gone.has(c) && c.getBoundingClientRect().top < top) h += slot(c);
    }
  }
  return h;
}

// What a press on a card means (the tap change, Kevin 2026-09-26: "a tap on
// mobile … shows the notes shelf (with full controls) rather than a zoom with
// a notes button. On desktop we should keep hover with the notes button").
//   A FINGER opens the card: ONE shelf from the bottom with its facts, the
// − · + row and the thread — for members and guests alike. Picking lives on
// its − and +, which step and never wrap. Touching the wall is engaging, so
// the welcome goes.
//   A mouse click or a key picks, as it always has: a member cycles
// (nothing → 1 → 2 → 3 → must → nothing); a guest is asked who they are.
//   An ASSISTIVE activation — a click with no pointer and no key of its
// own: VoiceOver's double-tap, Switch Control — opens the shelf too, on a
// phone and a desktop alike (Sol 6's review, 2026-09-26): the shelf's
// labelled − · + is the better control, and a pick made unseen is the worst
// kind.
// `hand` is what card-facts.js clickHand says of this click (the card's own
// keydown says 'keyboard'): the click's own pointerType where it can be
// believed, the press it answers where it cannot — WebKit types a finger's
// click "mouse".
function handleTap(artistName, el = null, occ = null, hand = null) {
  const h = hand || (fingerHand() ? 'finger' : 'mouse');
  // Any activation from a card (el) — even a node a repaint replaced between
  // the finger's press and its click — opens the shelf for a finger or an
  // assistive press: they never pick by activating a card (the review of the
  // tap change).
  if (el && (h === 'finger' || h === 'assistive')) {
    if (welcomeCard()) { rememberWelcomeSeen(); dismissWelcome({ ctx }); }
    ctx.onOpenNotes(artistName, occ);
    return;
  }
  if (!ctx.meName) { askToJoin(artistName); return; }
  const current = (ctx.picks[artistName] || {})[ctx.meName] || 0;
  setLevel(artistName, model.nextTapLevel(current), { via: h === 'keyboard' ? 'key' : 'click', surface: surfaceOf(el) });
  // No undo toast when a must clears (Kevin, 2026-09-25: "unnecessary for
  // removing a must. it's not that destructive"): tapping again starts the
  // cycle over from the first bar.
}

// − / + (v92, Kevin 2026-09-25): one level down or up and never a wraparound
// — 0 not picked, 1–3 picked, 4 must. On the zoom's row (a mouse, a key) and
// on the notes shelf's card (every hand; a finger's only way to pick).
function stepPick(artistName, dir) {
  if (!ctx.meName) { askToJoin(artistName, { intent: dir > 0 ? 'pick' : 'less' }); return; }
  const current = (ctx.picks[artistName] || {})[ctx.meName] || 0;
  setLevel(artistName, Math.max(0, Math.min(4, current + (dir > 0 ? 1 : -1))), { via: 'step' });
}

// The one write path for YOUR pick (the plan's §2.2, the part the tap change
// needs): the tap cycle, − / + and the pick a guest's tap promised all land
// here, behind the migration gate, in one order. Bulk paste and bring write
// for a named person in a batch, and keep their own paths (REVIEW-1 #1).
function setLevel(artistName, level, how = null) {
  if (ctx.migrationPending) {
    showToast($('toast-root'), 'Updating this crew — picks unlock in a moment');
    return false;
  }
  const current = (ctx.picks[artistName] || {})[ctx.meName] || 0;
  if (level === current) return false;
  state.recordSelection(artistName, ctx.meName, level);
  applyLocalPick(artistName, ctx.meName, level);
  refreshCtx();
  refreshArtistCards(artistName);
  sync.scheduleSync();
  if (how) track('pick', { from: current, to: level, via: how.via, surface: how.surface });
  return true;
}

// ---- a guest joins (v92, first open, wall first) ------------------------------------
// A crew link on a phone the crew does not know opens the wall as a guest,
// and the name is asked only when it is needed: a tap on an artist (that
// artist becomes their pick), the dashed + in the dock, "Add yourself" in
// Settings. Tonight the question is today's join screen — the sheet over the
// wall (F2c) is after Portola — so the wall is left and come back to, and
// where the person was standing comes back with it: the page, and each
// timetable's sideways scroll (a hidden wall can forget both).
let pendingJoin = null; // { token, fid, artist, place } while the join screen asks for a guest
// How long a join's POST may take, response included, before it is treated as
// the network failure it is (the offline join). Longer than a boot fetch
// (8 s): a join is a write, and a slow yes is worth waiting a little for.
const JOIN_DEADLINE_MS = 12000;

function wallPlace() {
  const lefts = new Map();
  for (const s of document.querySelectorAll('#wall-root .times-scroll')) {
    if (isStripScroller(s)) continue; // the strip follows its grid; it is never scrolled itself
    const key = s.dataset.sync || '*';
    if (!lefts.has(key)) lefts.set(key, s.scrollLeft);
  }
  // A phone's clocked stack rows scroll sideways too (v91), each named by
  // where it stands (wall.js stackRowKey) — the repaint boundary's own key.
  const rows = new Map();
  for (const s of document.querySelectorAll('#wall-root .stack-scroll')) rows.set(stackRowKey(s), s.scrollLeft);
  return { y: window.scrollY || window.pageYOffset || 0, lefts, rows };
}

function restorePlace(place) {
  if (!place) return;
  for (const s of document.querySelectorAll('#wall-root .times-scroll')) {
    if (isStripScroller(s)) continue;
    const left = place.lefts.get(s.dataset.sync || '*');
    if (left != null && s.scrollLeft !== left) s.scrollLeft = left;
  }
  for (const s of document.querySelectorAll('#wall-root .stack-scroll')) {
    const left = place.rows.get(stackRowKey(s));
    if (left != null && s.scrollLeft !== left) s.scrollLeft = left;
  }
  window.scrollTo({ top: place.y, behavior: 'auto' });
}

// `intent` is what the guest's tap meant: 'pick' (a card, or the zoom's +)
// carries the artist through the join as their first pick; 'less' and 'note'
// (the zoom's other doors) name the artist on the shelf and just join.
function askToJoin(artist = null, { intent = 'pick' } = {}) {
  const token = state.getCrewToken();
  if (!token || ctx.meName) return;
  // Asked from the notes shelf (its − / + or its note door — the tap change):
  // the join shelf takes the notes shelf's place AND its history entry, so
  // "Look around" and the system Back land on the wall, never on a sheet the
  // page no longer shows. The notes shelf drops as the question rises.
  const layered = !!document.getElementById('artist-sheet') && !joinShelf() && `${router.top() || ''}`.startsWith('sheet:');
  if (layered) { resetLayers(); closeSheet(); }
  const opener = shelfOpener(artist); // before the zoom and the welcome go: where focus returns
  // The question comes up over the wall, which never moves: a zoom shrinks
  // back into its card as the shelf rises, and the welcome has done its job.
  unzoom({ why: 'asked who you are', meant: true });
  closeShowMenu({ instant: true });
  rememberWelcomeSeen();
  dismissWelcome({ ctx });
  pendingJoin = { token, fid: ctx.fid, artist: intent === 'pick' ? artist : null, place: wallPlace() };
  openJoinShelf(token, artist, intent, opener, { replace: layered });
}
// "Pick as someone else" (the people menu, 2026-09-26): the join shelf itself,
// in a member's words — your chip marked "you", a name, then "I'm Ben" beside
// "Stay Ana". Two taps on purpose, the rule that stopped friends picking as
// each other; the switch is Settings → You's own (switchIdentity). The shelf
// keeps its own history entry, as it does for a guest (Back takes it down).
function openPickAs() {
  const token = state.getCrewToken();
  const me = ctx.meName;
  if (!token || !me) return;
  const opener = shelfOpener();
  unzoom({ why: 'pick as someone else', meant: true });
  const people = state.activePeople().map(([name, p]) => {
    const ci = colorIndexOf(name, p);
    return { name, bg: hslOf(ci, 0.5), stroke: strokeOf(ci, name === me) };
  });
  let shelf = null;
  shelf = showJoinShelf({
    me, people, ctx, opener,
    onLook: () => popShelfEntry(),
    onClaim: (name) => {
      if (!shelf || shelf.isClosed()) return;
      shelf.close();
      popShelfEntry();
      // Only for the crew and the person this shelf was opened for, and only
      // to someone still in it (a crew-mate removed while the shelf was up
      // is nobody to be — Codex's review of a1612a0).
      const still = state.activePeople().some(([n]) => n === name);
      if (state.getCrewToken() === token && ctx.meName === me && name !== me && still) switchIdentity(name);
    },
  });
  shelfUp = shelf;
  shelfJoins = false; // Pick as someone else: not a join, so never a join_shelf step
  try { history.pushState({ joinShelf: true }, '', location.href); } catch { /* no history: Back leaves, as before */ }
}

// Where keyboard focus goes back to when the shelf closes: what had it (a
// button in Settings, the dashed +), or the card a zoom's door (or its notes
// shelf's door) asked about — never a node on its way out (the zoom's own
// door, the notes shelf, the welcome card), and failing all of those the
// "you" slot, where the question lives.
function shelfOpener(artist = null) {
  const a = document.activeElement;
  if (a && a !== document.body && a.isConnected && !a.closest('#zoom-layer, #welcome-card, #artist-sheet, .sheet')) return a;
  const card = zoomedCard() || (artist ? document.querySelector(`#wall-root .card[data-artist="${CSS.escape(artist)}"]`) : null);
  if (card) return card;
  const you = [$('dock-you'), $('rail-you'), ...document.querySelectorAll('.you-wrap > .hl-pill .hl-faces')].find((n) => n && n.offsetParent !== null); // the pill's faces stand in the slot while a highlight is on
  return you || $('dock-you');
}

// The join shelf (v92, the guest shelf round): the production bottom sheet
// over the wall, asking the same question with the same answers as the join
// screen (joinAnswers). A history entry of its own, so the system Back closes
// it rather than leaving the app; the shelf's own ways out pop that entry.
function openJoinShelf(token, artist, intent = 'pick', opener = null, { replace = false } = {}) {
  track('join_shelf', { step: 'open' });
  const doc = state.crewDoc || {};
  const people = Object.entries(doc.people || {}).filter(([, p]) => !(p && p.removed))
    .map(([name, p]) => { const ci = colorIndexOf(name, p); return { name, bg: hslOf(ci, 0.5), stroke: strokeOf(ci, false) }; });
  const offline = (typeof navigator !== 'undefined' && navigator.onLine === false) || !!appSettings().stayOffline;
  let shelf = null;
  const answers = joinAnswers(token, doc, {
    festHint: ctx.fid,
    hold: (on) => { if (shelf) shelf.setBusy(on); },
    say: (x) => { if (shelf) shelf.say(x); },
    // In: the shelf goes back down, then the pick lands on the card it named.
    entered: () => { if (shelf) shelf.close(); dropShelfEntry(); },
  });
  shelf = showJoinShelf({
    artist, intent, people, offline, ctx, opener,
    onLook: () => { track('join_shelf', { step: 'look' }); pendingJoin = null; popShelfEntry(); planAfterShelf(); },
    onClaim: (name) => answers.claimName(name),
    onAnswer: (typed) => answers.answer(typed),
  });
  shelfUp = shelf;
  shelfJoins = true;
  try {
    if (replace) history.replaceState({ joinShelf: true }, '', location.href); // the notes shelf's entry becomes this one
    else history.pushState({ joinShelf: true }, '', location.href);
  } catch { /* no history: Back leaves, as before */ }
}
let shelfUp = null; // the join shelf's handle while it is up
let shelfJoins = false; // it is a guest's join shelf (usage: join_shelf), not Pick as someone else
// ONE close decision for the shelf, whoever asks — Escape, the system Back,
// or its own ways out (review of 963e599: Escape mid-join took the shelf down
// and the late answer joined Ana behind the person's back; Escape left the
// shelf's history entry behind, so a later Back landed on it). While an
// answer is in flight nothing closes it: that answer decides where this goes.
// Otherwise the question is dropped, the shelf goes down, and its history
// entry is consumed exactly once — by Back itself, or here.
// `via`: 'back' when the entry is already gone. True when the press was the
// shelf's (up, whether or not it closed).
function leaveShelf(via = 'escape') {
  const shelf = shelfUp && !shelfUp.isClosed() ? shelfUp : null;
  if (!shelf) return false;
  if (shelf.isBusy()) {
    // Back already took the entry: put it back, so the history still says
    // "the shelf is up" and the next Back (after the answer) behaves.
    if (via === 'back') { try { history.pushState({ joinShelf: true }, '', location.href); } catch { /* no history */ } }
    return true;
  }
  shelf.leave();
  pendingJoin = null;
  if (shelfJoins) track('join_shelf', { step: 'look' });
  if (via !== 'back') popShelfEntry();
  planAfterShelf();
  return true;
}
// A plan link's wish waited behind the join shelf (openPlanForLink): the
// shelf left without a join, so the plan the link came for opens now, as
// the shelf goes down. Nothing else repaints the plan at this moment.
function planAfterShelf() { if (planOpenFor) paintPlan(); }
// The shelf's history entry, popped by its own ways out (Look around, the
// wall, the handle) so Back never lands on a dead step. After a join, the
// entry is already the wall's (enterApp rewrote it) and is left alone.
function popShelfEntry() {
  if (history.state && history.state.joinShelf) history.back();
}
function dropShelfEntry() {
  if (history.state && history.state.joinShelf) history.replaceState(null, '', location.href);
}

// After a join from the wall: back where they were standing, and the artist
// they tapped becomes their pick. `claim` is the question this join answered
// (taken by the answer that consumed it — renderJoin), and `name` the name
// that answer set: the pick is only ever made for that person.
function finishJoin(token, claim, name) {
  if (!claim || claim.token !== token || state.getCrewToken() !== token || ctx.meName !== name) return;
  if (claim.fid !== ctx.fid) return;
  track('join_shelf', { step: 'joined' });
  restorePlace(claim.place);
  if (!claim.artist) return;
  waitingPick = { token, fid: claim.fid, artist: claim.artist, name };
  applyWaitingPick();
}

// The pick a guest's tap promised, made the moment it can be: at once after
// the join, or when a legacy crew's one-shot update lands (picks are locked
// until then) — kept, never dropped for being early (review, 2026-09-25).
// Only for the person, crew and festival it was promised to, only onto a card
// still on the wall, and only from nothing: someone who tapped their own name
// in already has a level there, and a tap would move it. Through the ordinary
// pick path.
let waitingPick = null; // { token, fid, artist, name }
function applyWaitingPick() {
  const w = waitingPick;
  if (!w || ctx.migrationPending) return;
  waitingPick = null;
  if (state.getCrewToken() !== w.token || ctx.fid !== w.fid || ctx.meName !== w.name) return;
  if (!document.querySelector(`#wall-root .card[data-artist="${CSS.escape(w.artist)}"]`)) return;
  if (((ctx.picks[w.artist] || {})[ctx.meName] || 0) > 0) return;
  // The data path, never the routing: after a finger's tap the routing would
  // open a shelf instead of making the pick that was promised.
  setLevel(w.artist, 1, { via: 'waiting' });
}

// "Look around" (the join screen's way back): onto the wall as a guest. From the wall (a tap, the +,
// Settings) the wall is still behind the join screen — show it again where it
// was. From anywhere else (a personal link, "Not me") enter the crew fresh.
function lookAround(token, doc) {
  const p = pendingJoin;
  pendingJoin = null;
  if (p && p.token === token && state.getCrewToken() === token && !crew.me(token)) {
    show('screen-app');
    refreshCtx();
    renderPersonChips();
    renderYou();
    repaintWall();
    restorePlace(p.place);
    return;
  }
  enterApp(token, doc).catch((e) => failedEntry('join:look', e));
}

// "Add yourself" from inside a layer — Settings → You, a notes sheet's door.
// The layer is dropped from the model first (its history entry stays, and
// reconciles to nothing), so "Look around" comes back to the wall, never to
// a layer the history no longer holds.
// The wall's own address keeps the festival in its path (/f/<fest>#g=…), the
// same shape a share link has (crew.js crewLink), so a link copied from the
// address bar or sent from the browser's share button previews as that
// festival ("Portola '26", its image) instead of the bare app (Kevin, 2026-09-26:
// a link he sent from the address bar previewed as plain "Festival Navigator").
// The rewrite had written `/#g=` since July, dropping the /f/ path a share link
// arrived with. /f/<id> is served by api/share.js online and by the worker's
// precached shell offline (every navigation falls back to it), so a reload
// there works in a field. The token stays in the hash, never the path.
//
// It carries the VIEW too (Phase 1, Sol's review of v97): `&view=list` while
// this phone reads the festival as a List, nothing on the Board — so a link
// copied from the bar, or sent with the browser's own Share, opens the way
// the invite link does. Read for the festival the address names (the view is
// per festival), never from ctx: coming back from a festival switch, ctx
// still holds the last festival's until the repaint. "Seeded once" holds on a
// reload of your own address because seeding asks the PHONE, not the link:
// only a phone that has never shown this festival (festShownBefore — this
// one has: its crew points at it) and has no seed marker is ever seeded, and
// even then only the parts it has no choice of its own for; so the reload
// shows no "Opened as a list." and never undoes a Board chosen since (which
// also rewrote the address without the view).
//
// And the ROOMS (v116, LEDGER follow-up 10): `&show=` when this phone hides
// some, exactly as shareView puts them on the crew link, read from this
// festival's own fold for the same reason the view is.
function wallUrl(token) {
  // A festival standing in for this open is never the address: a reload or a
  // copied link asks for the one this phone wanted (v107).
  const fid = state.festivalForLinks();
  const own = !!fid && !state.isShownForNow();
  const list = own && listOffered(state.fest()) && loadView(fid) === LIST;
  // A city season's location filter stays on this phone (UX.md: device-local
  // like every fold); fifty-odd locations in a link would outgrow its QR.
  const show = own && !isSeason(state.fest()) ? showOf(roomsOnWall(), loadFolded(fid)) : null;
  return crew.crewLink(token, fid, null, show, list ? LIST : null);
}

function joinFromLayer() {
  letGoOfWallPlace(); // Add yourself from Settings: the wall again, by another door
  resetLayers();
  history.replaceState(null, '', wallUrl(state.getCrewToken()));
  closeSheet();
  show('screen-app');
  askToJoin(null);
}

// The dashed + where a guest's avatar will be: one soft pulse after "Got it",
// so the eye learns where the door is. Instant-off under Low Power and
// reduced motion, like every motion here.
function pulseJoinRing() {
  for (const id of ['dock-you', 'rail-you']) {
    const ring = $(id);
    if (!ring || !ring.classList.contains('guest') || !canAnimate(ring, ctx)) continue;
    ring.animate([{ transform: 'none' }, { transform: 'scale(1.22)' }, { transform: 'none' }],
      { duration: 520, delay: OUT_MS, easing: EASE_ARRIVE });
  }
}

// recordSelection writes pending; mirror into the local doc for instant render.
function applyLocalPick(artist, person, level) {
  state.ensureFestivalState(ctx.fid);
  const sels = state.crewDoc.festivals[ctx.fid].selections;
  (sels[artist] = sels[artist] || {})[person] = level;
  state.persist();
}

// ---- set alerts (the iOS app, 2026-12-18) -----------------------------------------
// Wired once, after the first wall is drawn and landed, so a tap on an alert
// that launched the app finds the wall to land on (alerts.js: the plugin
// holds that tap until this asks). Off the app it does nothing at all.
// YOUR picks in every crew this phone has a name in (alertCrews), each
// festival's fold as the show menu left it; a festival this page has not
// opened is read from this phone's copy without opening it (festivals.js
// peekFestival), and one the catalog calls over is not read at all.
// The widgets read the same picks the same way (glance.js), alerts on or off.
// The sample crew's are nobody's (/?sample): neither is wired there, so what
// this phone has from its own crews stays as it was.
function wireAlerts() {
  if (inSample()) return;
  const picks = {
    crews: alertCrews,
    festOf: (fid) => peekFestival(fid),
    folded: (fid) => loadFolded(fid),
    meta: (fid) => FESTIVAL_INDEX.find((f) => f.id === fid) || null,
  };
  startGlance(picks);
  startAlerts({
    ...picks,
    // Landing on the set: only on the festival on screen, with the wall up and
    // nothing over it. Anything else just opens the app, as iOS already has.
    onTap: ({ fid, artist }) => {
      if (!artist || fid !== state.activeFestivalId) return;
      if ($('screen-app').style.display === 'none' || zoomedCard()) return;
      landOnPicks([artist]);
    },
  });
}

// The crews the alerts read: the one on screen as it stands (its unsent
// picks too), then every other crew this phone has a name in, from its saved
// copy plus its unsent picks (state.js keeps both per crew). A crew where
// this phone is a guest has no name here and adds nothing, so a friend's
// link opened as a guest, or a switch of crew, never cancels your alerts.
function alertCrews() {
  const active = state.getCrewToken();
  const out = active && state.crewDoc ? [{ doc: state.crewDoc, me: crew.me(active), hides: isHidden }] : [];
  for (const c of crew.knownCrews()) {
    if (!c || !c.token || c.token === active) continue;
    const me = crew.me(c.token);
    if (!me) continue;
    const saved = state.cachedDoc(c.token);
    if (!saved) continue;
    const doc = deepMerge(saved, state.cachedPending(c.token));
    out.push({ doc, me, hides: hidesIn(c.token, doc.people) });
  }
  return out;
}

// ---- header / toolbar / dock ------------------------------------------------------
function applyFestTheme() {
  const fest = state.fest();
  document.body.style.setProperty('--fest', fest.accent || '192, 132, 252');
  // A city season's chrome (the chevrons' fixed ends): CSS reads this class.
  document.body.classList.toggle('is-season', isSeason(fest));
  $('fest-name').textContent = fest.name.toUpperCase();
  $('fest-year').textContent = fest.year || '';
  $('fest-sub').replaceChildren(festPlaceLine(fest)); // the venue is a door to the map when the fest file knows where it is
  // Dock (mobile bottom) and day rail (desktop top) carry the same fest
  // name + sync dot — one component vocabulary, two positions (note 1.1).
  // The sample crew says so there, where it is on screen wherever you scroll.
  $('dock-fest-name').textContent = inSample() ? 'SAMPLE' : dockLinkLabel(fest);
  $('rail-fest-name').textContent = inSample() ? 'SAMPLE' : festLinkLabel(fest);
  holdSeasonNameWidth(fest);
  document.title = `${fest.name} — Festival Navigator`;
  startFavicon(fest.accent, { still: still(ctx) });
}

// On a city season the name at the end of the dock and the rail is as wide
// as the widest of the city's seasons ("AUSTIN WINTER '27"), so turning from
// Fall to Winter never shoves the › chevron beside it (Kevin: the chevrons
// "stay put"). Measured on the live element, one label at a time; a festival
// gets its natural width back.
function holdSeasonNameWidth(fest) {
  for (const [id, label] of [['dock-fest-name', dockLinkLabel], ['rail-fest-name', festLinkLabel]]) {
    const el = $(id);
    if (!el) continue;
    el.style.minWidth = '';
    if (!isSeason(fest) || !el.getClientRects().length) continue;
    const mine = el.textContent;
    let widest = 0;
    for (const r of FESTIVAL_INDEX.filter((x) => x.kind === 'season' && (x.location || '') === (fest.location || ''))) {
      el.textContent = label(r);
      widest = Math.max(widest, el.getBoundingClientRect().width);
    }
    el.textContent = mine;
    if (widest) el.style.minWidth = `${Math.ceil(widest)}px`;
  }
}
// The display face can land after the first paint, and every width changes
// with it: measure again then (a fallback face's width held the › 32px off).
try {
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { const f = state.fest && state.fest(); if (f) holdSeasonNameWidth(f); }, () => {});
    if (typeof document.fonts.addEventListener === 'function') {
      document.fonts.addEventListener('loadingdone', () => { const f = state.fest && state.fest(); if (f) holdSeasonNameWidth(f); });
    }
  }
} catch { /* a font set that cannot be asked keeps the first measure */ }

// A member chip has ONE job (2026-08-29): TAP = the people filter (design
// option A, 2026-08-27) — the wall shows only what that person picked; tap
// more chips to combine; your own chip is "my picks". A view, so it is cheap
// to try and cheap to undo (the "everyone ✕" chip at the end of the row).
// Picking AS someone else lives in Settings → You: people rarely switch, and
// a hold-arm-confirm dance on the wall was machinery for a rare act (Kevin).
function renderPersonChips() {
  const row = $('person-chips');
  row.textContent = '';
  const filter = ctx.filterPeople || [];
  for (const [name, p] of state.activePeople()) {
    const isMe = name === ctx.meName;
    const chip = document.createElement('button');
    chip.className = 'person-chip' + (isMe ? ' you' : '');
    const ci = colorIndexOf(name, p);
    chip.style.background = hslOf(ci, 0.5);
    chip.style.border = '1px solid ' + strokeOf(ci, isMe);
    chip.textContent = name;
    const selected = filter.includes(name);
    if (selected) chip.classList.add('selected');
    else if (filter.length) chip.classList.add('faded');
    chip.setAttribute('aria-pressed', selected ? 'true' : 'false');
    const whose = isMe ? 'your' : `${name}'s`;
    chip.setAttribute('aria-label', selected
      ? (filter.length > 1 ? `Remove ${name} from the filter` : `Showing only ${whose} picks; tap to show everyone`)
      : `Show only ${whose} picks`);
    chip.addEventListener('click', () => togglePeopleFilter(name));
    row.appendChild(chip);
  }
  if (filter.length) {
    const all = document.createElement('button');
    all.className = 'person-chip everyone';
    all.setAttribute('aria-label', 'Show everyone’s picks');
    all.append('everyone');
    const x = document.createElement('span');
    x.className = 'x';
    x.textContent = '✕';
    all.appendChild(x);
    all.addEventListener('click', () => setPeopleFilter([]));
    row.appendChild(all);
  }
  // Add-on-their-behalf lives right where the crew is visible (note 5) —
  // only for claimed devices; a spectator can't grow the crew. The plus says
  // what it does (v93, Kevin: "Invite someone I think, not add someone"): a
  // bare "+ Add" beside a row of names could as well have meant a pick, a
  // note or a festival — and what it hands you is their invite link.
  if (ctx.meName && !inSample()) {
    const add = document.createElement('button');
    add.className = 'person-chip add';
    add.textContent = '+ Invite someone';
    add.setAttribute('aria-label', 'Invite someone to the crew');
    add.dataset.restore = 'invite'; // redrawn when an add lands: focus finds the new one (notes.js)
    add.style.cursor = 'pointer';
    add.addEventListener('click', () => { openAddMember(); router.push('sheet:add-member'); });
    row.appendChild(add);
  }
  paintHighlight(); // the people menu and the avatar's pill say the same thing (2026-09-26)
}

// A highlight is a VIEW: filters.js keeps it in this tab (sessionStorage, per
// festival), never in the crew doc (fests × circles × you, law 2). The wall
// dims in place (people menu, 2026-09-26): the cards whose dim changes step
// back or forward while the menu stays open over them, instead of a
// repaint's cut. The rule is the one wall.js renders with (`passesPeople`,
// cardFor's `.dim`), so a later repaint draws exactly this; a standing zoom
// takes the repaint path, which knows how to keep it.
//
// In the List a highlight is a FILTER (v103): the rows it takes away leave and
// the rest close up (thinFlow), for the same `passesPeople` rule.
function setPeopleFilter(names) {
  settleThin();
  const list = $('wall-root').dataset.view === 'list';
  const before = list ? thinBefore() : null; // where the List stands, read before anything changes
  savePeopleFilter(ctx.fid, names);
  refreshCtx();
  renderPersonChips();
  if (zoomedCard()) { repaintWall(); return; }
  if (list) thinFlow(before);
  else dimInPlace();
  paintPlan(); // the plan re-plans for them (plan.js rule 10), and the one NOW follows (planAnswer)
}
let dimSettle = 0;
function dimInPlace() {
  const root = $('wall-root');
  const people = ctx.filterPeople || [];
  if (canAnimate(root, ctx)) {
    root.classList.add('hl-shift');
    clearTimeout(dimSettle);
    dimSettle = setTimeout(() => root.classList.remove('hl-shift'), GROW_MS + 80);
  }
  for (const card of root.querySelectorAll('.card[data-artist]')) {
    card.classList.toggle('dim', people.length > 0 && !passesPeople(ctx.picks, card.dataset.artist, people));
  }
}
function togglePeopleFilter(name) { setPeopleFilter(togglePerson(ctx.filterPeople || [], name)); }

// ---- the now line's clock and the day-of open ------------------------------------
// One ticker for the app: every minute (and the moment the tab comes back
// from the background) the now line moves and the now mark hops to whoever is
// playing — both without a repaint. Cheap when nothing is today's:
// positionNowLines and positionNowMarks find nothing to do. Both are the
// wall's: it drew the line and stamped the windows, and the shell's job here
// is the clock, not a second opinion about what is playing.
let clockTimer = null;
function startClock() {
  if (clockTimer) return;
  clockTimer = setInterval(tickClock, 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    // Back from the lock screen: the past is judged again (Phase 1) — the
    // sets that ended while the phone slept fold, the page held by time.
    if (state.getCrewToken() && pastMayMove()) recomputePast();
    tickClock();
  });
}
function tickClock(date = new Date()) {
  // The festival day turned (5 AM) under an open page: judge the past again.
  // The minute tick itself never moves it — a set that ends while you read
  // stays where it is until one of the fold's own moments.
  const tz = (state.fest() || {}).timezone || null;
  if (ctx.pastAt && !ctx.now && festivalClock(date, tz).iso !== festivalClock(ctx.pastAt, tz).iso && pastMayMove()) recomputePast();
  // A 'show-menu' busy flag with no menu open is a leftover (it would hold
  // every new build's reload on this phone for good): given back here, at the
  // minute tick and whenever the page is shown again.
  if (document.body.dataset.busy === 'show-menu' && !openMenu) delete document.body.dataset.busy;
  if (document.body.dataset.busy === 'plan-drag' && !planDragging()) delete document.body.dataset.busy;
  // A city season's wall is "from today on": when its day turns (a phone
  // resumed the next morning, or open past 5 AM), yesterday's shows and THIS
  // WEEK have to go — a repaint, which holds the week you are reading. Only
  // the day's turn repaints, never the minute.
  const fest = state.fest();
  const app = $('screen-app');
  if (fest && isSeason(fest) && app && app.style.display !== 'none') {
    const day = festivalClock(ctx.now || date, fest.timezone || null).iso;
    if (seasonDay && day !== seasonDay) repaintWall();
  }
  positionNowLines($('wall-root'), date);
  positionNowMarks($('wall-root'), date);
  settleLeftovers(); // a row that stopped belonging, once nobody is on it
  paintPlan(date); // the same minute decides the peek, and then whether NOW is there at all
}
// The season day the wall was last drawn for (repaintWall writes it).
let seasonDay = null;

// ---- NOW: the jump to what is playing (Kevin, 2026-09-24) -------------------------
// "an option to the left of the days … if you tap it goes to now. A use case
// I'm thinking about is like 'where is ross likely right now' — tapping ross
// on the top to highlight him and then clicking something in the scroll to
// time bar." NOW is in the now line's violet with a live dot (brand, never
// the fest accent: it is app chrome), and only there while something is live
// on the wall you are looking at: a now line on today's grid or a NOW mark on
// a stack (wall.js nowLanding decides what, and whether). It is not a day, so
// the scrollspy never lights it.
//
// WHERE (v103, Kevin, 2026-09-26: "move the now to the far left in the day bar
// — just not pinned over everything — don't have it move between days"): NOW
// is the day row's FIRST item, in the dock and the rail alike, in one place
// whatever the day, and it scrolls with the days. v90 pinned it before the
// row and the pin cost the days their room (at 320 it shrank to a ringed dot);
// v93 put it after the live day (`SAT · NOW`), which moved it every day. In
// the row it takes no room from anything, the fest name never gives way, and
// the row's resting rule (wall.js restingLeft) keeps the day you are in whole
// first and NOW whole second — so where both fit, the row rests at its start.
// index.html puts NOW in the row for good; a rebuild (every repaint) replaces
// only the day tabs after it, so NOW never leaves the row and never flickers.
const NOW_DOORS = [['dock-now', 'dock-days'], ['rail-now', 'rail-days']];
// ONE NOW (Our plan, 2026-09-26): once the plan carries a NOW row where a
// person can see it — the phone's peek, the laptop's corner card or panel —
// the NOW tab beside the day steps aside: two doors to one moment is one too
// many. (planShowsNow asks whether the plan is on screen, so each door answers
// for its own layout: the dock under 720, the rail above.) The tab stays
// wherever the plan is not saying NOW (nothing today, a live set that is no
// stop of ours, a NEXT peek). A highlight filters both doors (Kevin,
// 2026-09-26: "the filters should filter the now too"): under a highlight
// the plan is theirs (plan.js rule 10), so the peek says NOW only for a stop
// of theirs, and where it does not, the tab comes back as "what is on for
// Ross right now".
function paintNowTabs(date = ctx.now || new Date()) {
  const live = !!nowLanding($('wall-root'), ctx, date) && !planShowsNow();
  for (const [tab, row] of NOW_DOORS) showNowTab($(tab), $(row), live);
}
// ---- Our plan (2026-09-26 — Kevin's call #5) ----------------------------------
// Where most of us will be, as a route of stops, from everyone's picks
// (plan.js), shown as the peek on the dock that drags up into the day
// (plan-shelf.js). The model is built lazily and cached until refreshCtx
// says something it counts has changed; the minute tick only asks it where
// the clock is. SPEC: claude-plans/2026-09-26-unified-build/our-plan/SPEC-ui.md.
function currentPlan() {
  if (planDirty || !planModel) {
    const fest = state.fest();
    // The highlight is an input (plan.js rule 10): it filters the route to
    // the highlighted people, and bodies are still seated on the whole crew.
    planModel = fest ? planOf(fest, { picks: ctx.picks, members: state.activePeople().map(([n]) => n), folded: ctx.folded,
      people: ctx.filterPeople || [] }) : null;
    planDirty = false;
    planGen += 1;
  }
  return planModel;
}

// What the peek shows right now, or null for no peek. The model answers
// "tonight, else the next night with a stop"; the shell decides which of those
// a person sees:
//   · not while a search is on — the search wall has no clock (NOW goes too);
//   · not while the welcome card or the bring-your-picks offer is up — one
//     thing at a time at the bottom of the screen; the peek rises when it goes;
//   · a night ahead only when it is TOMORROW's — after tonight's last stop the
//     peek says where we start tomorrow, and the days before a festival have
//     no peek at all (Kevin, 2026-09-26: "tomorrow only, as built");
//   · with a highlight on, the plan is theirs (plan.js rule 10): the peek
//     reads their route, and nothing dims.
function planAnswer(date) {
  const fest = state.fest();
  if (!fest || !state.getCrewToken() || ctx.query) return null;
  // Any card still in the screen counts, a leaving one included: its removal
  // is what lets the peek rise (the observer in wire-up).
  if ($('screen-app').querySelector(':scope > .bring-offer')) return null;
  const plan = currentPlan();
  if (!plan || !plan.available) return null;
  let peek = peekOf(plan, fest, date);
  const at = planAt(plan, fest, date);
  const tonight = at ? at.night.iso : festivalClock(date, fest.timezone || null).iso;
  if (peek && !peek.today && peek.night.iso !== isoAfter(tonight)) peek = null;
  if (!peek) {
    // An open plan a highlight has emptied stays open on the day it was on
    // (the plan-days round: a menu over the plan must never take it away);
    // closing it lets it go. Closed, no peek is no shelf, as before.
    if (!planIsOpen() || !plan.nights.length) return null;
    const on = (at && at.night) || plan.night((plan.nights.find((n) => n.iso && n.iso >= tonight) || plan.nights[plan.nights.length - 1]).id);
    // Past 5 AM after the festival's last night, a plan left open stays on
    // that night as a night BEFORE today (Sol's important on 0f076a6: it came
    // back whole and undimmed, its Share on, as if still to come): drawn past
    // under its head, as an opened Earlier draws one, and its Share names it
    // and sends it whole, as a past night's does. Not closed by the clock —
    // a tick never takes an open plan from under its reader (the menu rule
    // above) — and a close lets it go (no peek to close to).
    const past = !at && !!on.iso && on.iso < tonight;
    peek = { night: on, stop: null, tag: null, count: 0, today: !!at && at.night.id === on.id, past };
  }
  const entry = plan.nights.find((n) => n.id === peek.night.id) || {};
  // "also Thu" on Portola, "also Oct 9" where two nights share a weekday
  // (ACL's two weekends): a night is called what tells it apart.
  const wdCount = new Map();
  for (const n of plan.nights) wdCount.set(n.wd, (wdCount.get(n.wd) || 0) + 1);
  const nightLabelOf = (id) => {
    const n = plan.nights.find((x) => x.id === id);
    if (!n) return '';
    return wdCount.get(n.wd) > 1 && n.iso ? shortDate(n.iso) : (n.wd || '');
  };
  // Whose picks the head says (rule 10): the crew's count, or the
  // highlighted people by name on this screen (never in the Share's words).
  const who = pickingWords(plan);
  const landing = peek.night.id;
  const nowMin = peek.today && at && at.night.id === peek.night.id ? at.minutes : null;
  // A night's head and the Share's word for it (the plan-days round). The
  // head is the wall's grammar — SUN, then its date and whose picks — and
  // the Share names the day it sends: today's, Sunday's, Sat Oct 10's.
  const dayOf = (id) => {
    const n = plan.nights.find((x) => x.id === id) || {};
    const date = n.iso ? shortDate(n.iso) : '';
    const isToday = id === landing && peek.today;
    const name = isToday ? 'today' : (wdCount.get(n.wd) > 1 && n.iso ? `${n.wd || ''} ${date}` : (FULL_DAY[n.wd] || n.wd || ''));
    // A day with no stop has nothing to send: the Share says so and rests.
    // Today's is sent from now, so today with every stop behind it rests too
    // (an open plan a highlight emptied; the last night after its last stop).
    const route = n.id ? (id === peek.night.id ? peek.night : plan.night(id)) : null;
    const bare = !!route && !route.items.some((i) => i.kind === 'stop' && (!isToday || nowMin == null || i.to > nowMin));
    return { weekday: String(n.wd || '').toUpperCase(), date, sub: [date, who].filter(Boolean).join(' · '), share: `${name}’s`, name, bare };
  };
  // A night with no stop says why, in one quiet line (plan.js night().why).
  const emptyWords = (route) => {
    if (route.why === 'over') return 'Nothing left today';
    if (route.why === 'no-times') return 'No set times yet';
    if (route.why === 'unpicked') return plan.group ? capital(thinnedWords(plan.highlight, ctx.meName)) : 'Nothing picked yet';
    return plan.group ? 'Never together — no stop' : 'Scattered all day';
  };
  return {
    plan, peek, route: peek.night, gen: planGen, nowMin, past: !!peek.past,
    weekday: String(entry.wd || '').toUpperCase(),
    sub: dayOf(landing).sub,
    dayWord: peek.today ? '' : (entry.wd || ''),
    nightLabelOf, dayOf, emptyWords, who,
    // The Share's words (plan-rows.js planText): "for Sat Portola", the night
    // called what tells it apart, and the link that opens on the plan.
    // `linkOf(id)`: the link opens on the night the Share sends (the day at the
    // top of the open plan, plan-shelf.js sharePlan), the peek's by default.
    fest: fest.name || '', day: nightLabelOf(peek.night.id),
    // On a stand-in there is no link to send: the words are about a festival
    // the crew never chose, and a plan link opens the one it did (v107).
    linkOf: state.isShownForNow() ? null : (id) => planLink(((plan.nights || []).find((n) => n.id === id) || peek.night).iso),
    // And with no link, the foot promises nothing a link would open on.
    opens: state.isShownForNow() ? '' : plan.group ? opensForHighlight() : opensLine(),
    // The Share's first step: this paint again at the tap's minute, so the
    // words come from the rows on screen (plan-shelf.js sharePlan).
    repaint: () => paintPlan(),
    // Rows that waited for a hand are drawn when it lets go (plan-shelf.js
    // flushHeld): the NOW tab asks again then, of the rows on screen.
    onDrawn: () => paintNowTabs(),
  };
}
const FULL_DAY = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
const capital = (w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w);
// "9 picking" for the crew; under a highlight, who: "Gus", "you + Cy",
// "Ana, Cy + Hal", "5 of us".
function pickingWords(plan) {
  if (!plan.group) return `${plan.us.length} picking`;
  const names = (plan.highlight || []).map((p) => (p === ctx.meName ? 'you' : p));
  if (names.length === 1) return `just ${names[0]}`;
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} + ${names[names.length - 1]}`;
  return `${names.length} of us`;
}

// ONE paint for the peek and then the NOW tab, on one date — so they can never
// disagree across a minute (the tab reads whether the peek says NOW). Called
// from every repaint (renderDayNav), a pick (refreshArtistCards), the minute
// tick and an empty NOW tap.
// The plan rides on the wall and never takes it down: a throw in it is
// recorded, the peek goes away, and the NOW tab paints as it did before Our
// plan existed.
function paintPlan(date = ctx.now || new Date()) {
  if ($('screen-app').style.display !== 'none') {
    let answer = null;
    try { answer = planAnswer(date); paintPlanShelf($('screen-app'), ctx, answer); } catch (e) {
      record('plan:paint', e);
      answer = null;
      try { hidePlanShelf({ instant: true }); } catch { /* already gone */ }
    }
    openPlanForLink(answer);
  }
  paintNowTabs(date);
  // The people menu offers Our plan only while there is one: a plan that
  // comes or goes (the minute past the last stop, the welcome card leaving)
  // redraws the menu's rows, an open menu's included (Codex, 2026-09-26).
  if ((planHere() && !planIsOpen()) !== menuHasPlan) paintHighlight();
}

// `&plan=<date>` (the plan's Share link, crew.js planFromHash): the first
// paint with this crew's plan on screen opens it — a member's as soon as the
// peek has risen (plan-shelf.js afterArrival: the rise, then the plan grows),
// a newcomer's once the welcome card has gone and the peek has risen — when
// the plan lands on the link's night, or on an earlier one: the open plan
// holds every night from today on, so a Sunday text read on Saturday opens
// scrolled to Sunday (the plan-days build, BUILD.md P2). A night already over
// (a Saturday text opened on Sunday) lands on the wall with its peek: the
// words were about a day that is gone. A paint
// that finds nothing to open with nothing in the way (the festival's over,
// or no stop left today or tomorrow) drops the wish: a plan that turns up
// later is not what the link opened on. While a card is up, the join shelf
// is asking, a search is on, or the festival is still loading, it waits.
// The wish is for the link's festival: a phone that keeps this crew on
// another one lands there (the saved festival wins, state.activateCrew) and
// the wish goes — that festival's plan is not what the link was about.
let planOpenFor = null; // { token, fest, night } while a link's wish is pending
function openPlanForLink(answer) {
  if (!planOpenFor) return;
  if (planOpenFor.token !== state.getCrewToken() || planOpenFor.fest !== state.activeFestivalId) { planOpenFor = null; return; }
  // The welcome is decided before the wall's first paint and mounts after
  // it: a peek that rose in between is about to step aside for the card.
  if (welcomeDue()) return;
  // "Pick shows" on the welcome card: the card is read and gone, and the
  // join shelf is asking. The plan opens once it has its answer — after the
  // join's own welcome, or as soon as the shelf is left (planAfterShelf).
  if (joinShelf()) return;
  if (planHere()) {
    const { token, fest, night } = planOpenFor;
    planOpenFor = null;
    // The open waits for the peek's rise, and the page can move on meanwhile:
    // it opens only on the wall, on the crew, festival and night the link
    // named (Sol, 2026-09-26: Settings opened mid-rise got the plan opened
    // behind it, there when the reader came back).
    const landed = answer && answer.route ? answer.route.iso : null;
    const later = !!landed && night > landed && answer.plan.nights.find((n) => n.iso === night);
    const still = () => $('screen-app').style.display !== 'none' && !planIsOpen()
      && state.getCrewToken() === token && state.activeFestivalId === fest && planNight() === landed;
    if ((landed === night || later) && !planIsOpen()) afterArrival(() => { if (still()) openPlan({ night: later ? later.id : null, via: 'link' }); });
    return;
  }
  const waiting = !state.fest() || ctx.query || $('screen-app').querySelector(':scope > .bring-offer');
  if (!answer && !waiting) planOpenFor = null;
}

// Everything in a row that NOW changes slides from where it was to where it
// lands (a FLIP: transform only, the layout and the row's new resting scroll
// are already done). Tab by tab, never the row: the row that fits is centred
// by its margins and the row that scrolls re-rests, so each tab moves its own
// distance — the days after NOW making room for it, or closing up after it.
const tabLefts = (row) => new Map(row ? [...row.children].map((t) => [t, t.getBoundingClientRect().left]) : []);
const EDGES = ['overflowing', 'more-left', 'more-right'];
// `edges`: the row's edge fades before the change, held through the slide
// (wall.js holdDayRowEdges).
function slideTabs(row, before, edges, { out = false } = {}) {
  const slides = [];
  for (const [t, left] of before) {
    if (!t.isConnected || t.hidden) continue;
    const dx = left - t.getBoundingClientRect().left;
    if (Math.abs(dx) < 1 || !canAnimate(t, ctx)) continue;
    // The way in has the arrival's touch of overshoot; the room closing up
    // after NOW has gone is the way out, crisp and plain.
    slides.push(t.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }],
      { duration: CASCADE_MS, easing: out ? EASE_SURFACE : EASE_ARRIVE }));
  }
  if (slides.length) holdDayRowEdges(row, edges, Promise.all(slides.map((a) => Promise.resolve(a && a.finished).catch(() => {}))));
}
const edgesOf = (row) => EDGES.filter((k) => row.classList.contains(k));
// `live`: whether NOW is there at all — something live on this wall, and Our
// plan not already saying NOW (paintNowTabs). NOW never moves (v103): it is
// the row's first item, so it only ever arrives or leaves, and the days after
// it make room or close up.
function showNowTab(tab, row, live) {
  if (!tab || !row) return;
  const shown = !tab.hidden && !tab.dataset.leaving;
  if (live) {
    if (shown) return;
    // Arriving, or coming back while leaving (a leave cut short).
    delete tab.dataset.leaving;
    if (tab.getAnimations) tab.getAnimations().forEach((a) => a.cancel());
    const before = tabLefts(row);
    const edges = edgesOf(row);
    before.delete(tab); // it arrives by its own motion, below
    tab.hidden = false;
    restDayRow(row);
    slideTabs(row, before, edges);
    if (canAnimate(tab, ctx)) {
      // It fades in from 6px left, in its own place at the row's start, a
      // beat after the days start to slide over and make room for it.
      tab.animate([{ opacity: 0, transform: 'translateX(-6px)' }, { opacity: 1, transform: 'none' }],
        { duration: CASCADE_MS, delay: STAGGER_MS, easing: EASE_ARRIVE, fill: 'backwards' });
    }
    return;
  }
  if (!shown) return;
  tab.dataset.leaving = '1';
  const gone = () => {
    if (!tab.dataset.leaving) return; // it came back while leaving
    delete tab.dataset.leaving;
    const before = tabLefts(row);
    const edges = edgesOf(row);
    before.delete(tab);
    tab.hidden = true;
    if (tab.getAnimations) tab.getAnimations().forEach((a) => a.cancel());
    restDayRow(row);
    slideTabs(row, before, edges, { out: true });
  };
  if (!canAnimate(tab, ctx)) { gone(); return; }
  const a = tab.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-6px)' }],
    { duration: OUT_MS, easing: EASE_LEAVE, fill: 'forwards' });
  a.onfinish = gone;
  a.oncancel = gone;
}

// Where a person can see: under the sticky chrome — inside a grid, under its
// pinned stage strip too — and above the dock on a phone.
function seenBand(inGrid) {
  let top = jumpLine();
  if (inGrid) {
    const block = inGrid.closest('.tt-block');
    const strip = block ? block.querySelector('.stage-strip') : null;
    const rail = $('day-rail');
    top = safeTop() + (rail ? rail.offsetHeight : 0) + (strip ? strip.offsetHeight : 0);
  }
  // The floor is the dock's top, or Our plan's above it — the peek, or the
  // open plan, which covers the wall below its top edge (foot.js).
  const floor = footTop();
  return { top, bottom: floor == null ? window.innerHeight : floor };
}

// Tap NOW: land on what is playing (wall.js nowLanding says what, nowStops
// says where each tap after it goes).
//   · the now line — a third of the way down what you can see, the day-of
//     open's own landing, so the sets crossing it (playing) and the next hour
//     are both on screen;
//   · a highlighted person's pick on the grid — the LINE AND THE CARD
//     together (Kevin: "the line and highlight combo"); the grid slid
//     sideways to frame the stop's cells when they are off screen;
//   · a card in a stack — its NOW mark is its line: the card a quarter of the
//     way down under the chrome, its venue's head above it.
// TAP AGAIN (Kevin, 2026-09-24: "multiple taps … should move the user to the
// next now item … by height"): while the page still sits where the last NOW
// left it — down and across, within 4px, or still gliding there — and that
// stop is still live, the next tap goes to the next stop (down the page;
// across a grid where a highlighted person's picks sit in columns that do not
// fit the screen together), and after the last back to the top. Scroll away
// by hand, either way, and the next tap is a fresh "take me to now" — the
// best answer again. One stop only: a repeat tap pulses in place — while the
// page still shows it; once the clock has walked it off screen, the tap
// brings it back (wall.js nowStep).
// What it lands on pulses (transform only; none under Reduce Motion or Low
// Power): the highlighted person's picks in that stop, or the stop's NOW
// cards; a line landing does not — the glide there is its answer. A tap that
// moves nothing at all still answers: where no card pulses, the stop's line
// and its time label on the rail do (the phone walk, 2026-09-24: Sat 7 PM,
// nobody highlighted, the line the only stop — tap 2 neither moved nor
// pulsed, a dead button). A highlight with nothing on gets the quiet
// line once, on the first tap, and no card pulse on any tap — a stranger's
// card pulsing reads as "Kat is here" (review, 2026-09-24); the line is not
// anyone's, so it may.
// Where the last NOW left the page, for the next tap (wall.js stillThere
// says what it holds and why the grid is named by its day).
let nowCycle = null;
// Every tap is numbered; a tap's pulse waits for its glide, and a later tap
// cancels it (two quick taps pulsed the first stop's cards on the second's).
let nowSeq = 0;
const pageGeo = (root) => ({
  scrollY: window.scrollY,
  maxY: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
  now: performance.now(),
  // A card's LAYOUT box, never its pulsed one. NOW's pulse scales a card
  // about its centre for ~0.9 s, and a tap inside that window read the grown
  // box: a time list (v94) pulses a whole band at once, and the next stop
  // regrouped around the few pixels the pulse added — the same show landed
  // twice (the browser cycle test, 2026-09-26). The centre is where a scale
  // leaves it; the size is the layout's.
  box: (el) => {
    const r = el.getBoundingClientRect();
    if (!el.classList || !el.classList.contains('card')) return r;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (!w || !h || (Math.abs(r.width - w) < 0.5 && Math.abs(r.height - h) < 0.5)) return r;
    const cx = (r.left + r.right) / 2;
    const cy = (r.top + r.bottom) / 2;
    return { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2, width: w, height: h };
  },
  band: (grid) => seenBand(grid),
  scroller: (cell) => {
    const el = cell.closest('.times-scroll');
    if (!el) return null;
    return { el, x: el.getBoundingClientRect().left, left: el.scrollLeft, width: el.clientWidth, max: Math.max(0, el.scrollWidth - el.clientWidth) };
  },
  gridLeft: (iso) => {
    const grid = root.querySelector(`.times-grid[data-iso="${CSS.escape(iso)}"]`);
    const el = grid && grid.closest('.times-scroll');
    return el ? el.scrollLeft : null;
  },
  // A stack card's sideways row (a clocked stack on a phone, v91), named by
  // where it stands so the name survives a repaint, as a grid's day does.
  row: (card) => {
    const el = card.closest('.stack-scroll');
    if (!el) return null;
    return { el, key: stackRowKey(el), x: el.getBoundingClientRect().left + el.clientLeft, left: el.scrollLeft, width: el.clientWidth, max: Math.max(0, el.scrollWidth - el.clientWidth) };
  },
  rowLeft: (key) => {
    const el = [...root.querySelectorAll('.stack-scroll')].find((r) => stackRowKey(r) === key);
    return el ? el.scrollLeft : null;
  },
});
function jumpToNow() {
  settleFold(); // a room still leaving goes now: NOW lands on the wall as it will be
  settleView();
  settlePast();
  settleThin();
  // A NOW tap long after the past was judged (Phase 1): judge it first, so
  // NOW lands on the wall as it is now, not with an hour of ended sets above.
  if (ctx.pastAt && !ctx.now && Date.now() - ctx.pastAt.getTime() > 5 * 60 * 1000 && pastMayMove()) recomputePast();
  const seq = ++nowSeq;
  const root = $('wall-root');
  const geo = pageGeo(root);
  const plan = nowStops(root, ctx, ctx.now || new Date(), geo);
  if (!plan || !plan.stops.length) {
    track('now_tap', { stops: 0, highlight: !!(ctx.filterPeople && ctx.filterPeople.length), landed: 'none' });
    nowCycle = null; paintPlan(); return;
  }
  const { best } = plan;
  // Which stop, led by what, landing where: wall.js nowStep. A stop lands the
  // same way every time it is reached — first tap, next tap or wrap — at its
  // own landing (its top member's). Landing on the answer's own spot instead
  // put the first tap and the wrap a few hundred px apart when the answer was
  // not the stop's top card (Fri 11:30 PM at 1280: 618 vs 418).
  const { fresh, stop, lead, target } = nowStep(plan, nowCycle, geo);
  track('now_tap', { stops: plan.stops.length, highlight: !!(ctx.filterPeople && ctx.filterPeople.length), landed: lead && lead.card ? 'card' : lead && lead.line ? 'line' : 'none' });
  const quiet = fresh && best.match === false ? nothingOnFor(ctx.filterPeople || []) : null;
  if (quiet) showToast($('toast-root'), quiet);
  // Said as well as shown (Codex, 2026-09-24: NOW announced nothing — the
  // page moved under a screen reader in silence). The quiet line leads when
  // there is one; the toast is unchanged, and it is not a live region, so it
  // is heard once, from here.
  sayNow(quiet ? `${quiet} ${nowSaid(plan, stop)}` : nowSaid(plan, stop));
  const smooth = canAnimate(root, ctx);
  const behavior = smooth ? 'smooth' : 'auto';
  // Across: a stop of grid cells slides its grid to frame them (wall.js
  // frameSlide) — only when some of them are out of view, so a grid you are
  // already looking at stays put.
  let slid = false;
  let sc = null;
  let sl = 0;
  if (stop.frame && stop.frame.sc.el.isConnected) {
    sc = stop.frame.sc.el;
    sl = sc.scrollLeft;
    const inView = stop.frame.lo >= sl + 8 && stop.frame.hi <= sl + sc.clientWidth - 8;
    if (!inView) {
      sl = stop.slide;
      if (Math.abs(sl - sc.scrollLeft) >= 1) { sc.scrollTo({ left: sl, behavior }); slid = true; }
    }
  }
  // Across, for the stop's stack cards (v91): a phone's clocked stack row
  // scrolls sideways by its lead space, and its right-hand card runs off the
  // screen at rest. Each row holding one of them slides just enough to show
  // them whole (wall.js rowSlide) — and not at all when they already are.
  const rowsSlid = [];
  for (const r of stop.rows || []) {
    if (!r.el.isConnected || Math.abs(r.slide - r.el.scrollLeft) < 1) continue;
    r.el.scrollTo({ left: r.slide, behavior });
    rowsSlid.push(r.el);
  }
  const moves = Math.abs(target - window.scrollY) >= 1;
  if (moves) window.scrollTo({ top: target, behavior });
  // Anything this tap moved: the page, a grid, a stack row.
  const moved = moves || slid || rowsSlid.length > 0;
  nowCycle = {
    lead: lead.key, y: target, grid: sc ? stop.frame.iso : null, sl,
    rows: (stop.rows || []).map((r) => [r.key, r.slide]),
    until: moved && smooth ? performance.now() + 1500 : 0,
  };
  // The "still gliding there" grace lasts only as long as the glide: when it
  // ends (both glides, if the grid slid too), where the page stands is the
  // whole answer again — so a hand scroll right after a landing makes the
  // next tap fresh, however quick (CI, 2026-09-24: a hand scroll inside the
  // old fixed 1.5 s was taken for "still there" and the tap went on to the
  // next stop). Engines without scrollend (WebKit before 26) keep the 1.5 s cap.
  // The same landing is when the pulse plays (`landed`, below).
  let landed = null;
  if (nowCycle.until) {
    const mine = nowCycle;
    // Every scroller still on its way. One a repaint took off the page mid-glide
    // never says scrollend, so it counts as landed once another has.
    const gliding = new Set([...(moves ? [window] : []), ...(slid ? [sc] : []), ...rowsSlid]);
    const off = () => gliding.forEach((el) => el.removeEventListener('scrollend', onEnd));
    function onEnd(e) {
      e.currentTarget.removeEventListener('scrollend', onEnd);
      gliding.delete(e.currentTarget);
      for (const el of gliding) if (el !== window && !el.isConnected) { el.removeEventListener('scrollend', onEnd); gliding.delete(el); }
      if (gliding.size) return;
      if (nowCycle === mine) mine.until = 0;
      if (landed) landed();
    }
    gliding.forEach((el) => el.addEventListener('scrollend', onEnd));
    // No listener outlives the cap (an engine with no scrollend never calls them).
    setTimeout(off, 1600);
  }
  // What pulses: the stop's cards — the highlighted person's picks, or, for
  // nobody, the NOW cards of a stop a card leads. Never a line's stop, and
  // never with no match — except that a tap that moved nothing pulses the
  // stop's line, so no tap is dead.
  const pulses = best.match === true || (best.match === null && lead.card);
  const cards = pulses ? stop.members.filter((m) => m.card).map((m) => m.card) : [];
  const bumps = cards.filter((c) => canAnimate(c, ctx));
  if (!bumps.length) {
    if (!moved) pulseLine((stop.members.find((m) => m.line) || {}).line || null);
    return;
  }
  // Who to pulse, by identity rather than by node: the wall can replace a
  // card during the glide (a poll repaint, a pick), and the pulse belongs on
  // whatever node stands there when it lands.
  const who = bumps.map((c) => ({ card: c, artist: c.dataset.artist, occ: c.dataset.occ || '', room: roomOf(c) }));
  let pulsed = false;
  const pulse = () => {
    if (pulsed) return;
    pulsed = true;
    // A later NOW tap owns the page: this tap's pulse would land on its stop.
    if (seq !== nowSeq) return;
    // Only what still answers when the glide lands, by the rule that chose it
    // (wall.js nowPulseable): the wall can change under a glide, and a pick
    // dropped mid-glide must not pulse as though it were still theirs.
    const answers = new Set(nowPulseable(root, ctx, ctx.now || new Date(), best.match));
    for (const w of who) {
      let target = w.card;
      if (!target.isConnected) {
        let occ = null;
        try { occ = w.occ ? JSON.parse(w.occ) : null; } catch { occ = null; }
        target = cardFor(root, w.artist, occ, { room: w.room });
      }
      if (!target || !answers.has(target) || !canAnimate(target, ctx)) continue;
      // 6% of an ordinary card is a few pixels; 6% of a six-hour slab is forty.
      // The pulse grows a card by at most ~12px on its longer side.
      const size = target.getBoundingClientRect();
      const grow = Math.min(0.06, 12 / Math.max(1, size.width, size.height));
      target.animate([{ transform: 'scale(1)' }, { transform: `scale(${(1 + grow).toFixed(4)})`, offset: 0.4 }, { transform: 'scale(1)' }],
        { duration: 460, iterations: 2, easing: EASE_SURFACE });
    }
  };
  // Already there (a repeat tap on the one stop): the pulse is the whole answer,
  // at once — and so for a jump with no glide.
  if (!moved || !nowCycle.until) { pulse(); return; }
  // Otherwise when the glide lands: every scroller this tap moved has said
  // scrollend (counted above). A fixed 750 ms used to stand in for that
  // everywhere, and a glide that ran longer — a busy phone, CI's loaded Linux
  // WebKit (2026-12-16) — pulsed its cards while they were still off screen
  // below, so they arrived still. An engine without scrollend (WebKit before
  // 26) keeps that 750 ms, about its glide; 1.5 s caps a scrollend that never
  // comes (the grace's own cap).
  landed = pulse;
  setTimeout(pulse, 'onscrollend' in window ? 1500 : 750);
}
// The polite status region (index.html #now-status). A live region speaks
// when its text CHANGES, so a repeat tap that lands on the same words would
// be silent: the region is emptied, then filled a beat later — and only by
// the latest tap, when taps come quicker than the beat.
let sayTimer = null;
function sayNow(text) {
  const region = $('now-status');
  if (!region) return;
  region.textContent = '';
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { region.textContent = text; }, 100);
}
// The line's pulse, for a tap that moved nothing and pulses no card: the line
// thickens and its time label on the rail swells, twice, on the card pulse's
// beat and curve — transform only (the label keeps its own centring
// translate), and nothing at all under Reduce Motion or Low Power.
function pulseLine(line) {
  if (!line || !line.isConnected || !canAnimate(line, ctx)) return;
  const beat = { duration: 460, iterations: 2, easing: EASE_SURFACE };
  line.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(2)', offset: 0.4 }, { transform: 'scaleY(1)' }], beat);
  const label = nowLabelOf(line);
  if (label) label.animate([{ transform: 'translateY(-50%) scale(1)' }, { transform: 'translateY(-50%) scale(1.15)', offset: 0.4 }, { transform: 'translateY(-50%) scale(1)' }], beat);
}

// The quiet line when the highlighted people have nothing on: "Nothing of
// Kat’s is on right now — here’s what is." Yours, one name, two names, or
// "theirs" past that; the landing below it is what is on.
function nothingOnFor(people, meName = ctx.meName) {
  let whose;
  if (people.length === 1 && people[0] === meName) whose = 'yours';
  else if (people.length === 1) whose = `${people[0]}’s`;
  else if (people.length === 2) whose = `${people[0]}’s or ${people[1]}’s`;
  else whose = 'theirs';
  return `Nothing of ${whose} is on right now — here’s what is.`;
}

// Where a day tab lands on the wall, in the wall's own words (DAY_ANCHOR):
// its day's block, whose first head names the day.
const anchorFor = (key) => `#wall-root ${DAY_ANCHOR.replace('[data-day]', `[data-day="${CSS.escape(key)}"]`)}`;

// Which day the wall opens on (MODEL-V4 §2): the festival's first VISIBLE grid
// day. The day axis leads with whatever plays first — Portola's Thursday
// afters — and opening a festival on somebody else's warehouse party is the
// wrong answer. The axis is the visible week (a hidden day is not on it) and
// each tab says whether it carries a grid, so the fest is never asked. During
// the festival the day-of rule below wins instead.
export function defaultDayOf(days) {
  if (!days || !days.length) return null;
  return days.find((d) => d.grid) || days[0];
}

// During the festival, with today's part hidden (the day-of scroll found no
// block for today): the next visible day. Before the festival nothing has
// begun and there is no "next" — the first grid day is the open; after it,
// likewise. A dated section is a tab, not a day.
export function nextVisibleDay(days, todayIso) {
  const dated = (days || []).filter((d) => !d.dated && d.iso);
  if (!dated.some((d) => d.iso <= todayIso)) return null;
  return dated.find((d) => d.iso >= todayIso) || null;
}

// The day the wall opens on. During the festival: today, or with today hidden
// the next visible day. Before it and after it: the first visible grid day.
// The wall asks too (ctx.openingKey): the festival's pins stand at the top of
// this day, so they are what an open lands on, and one tap on today's tab away.
function openingDay() {
  const tabs = dayNavOf(state.fest(), ctx);
  return nextVisibleDay(tabs, festivalClock(new Date(), state.fest().timezone || null).iso) || defaultDayOf(tabs);
}

// Land a day's block where a day-tab jump lands it: below the sticky chrome
// (--jump-offset, measured into every block's scroll-margin-top).
function landOnDay(block) {
  const pageY = block.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0);
  const offset = (typeof window.getComputedStyle === 'function')
    ? parseFloat(window.getComputedStyle(block).scrollMarginTop) || 0 : 0;
  window.scrollTo({ top: Math.max(0, pageY - offset), behavior: 'auto' });
}

// The open: land on the festival, ONCE per festival-day per tab — a re-render
// after a pick must never yank the scroll, and a phone resumed from the
// background keeps its place. A fresh open (new tab, a PWA cold start) lands
// again, which is the point. Never while searching.
const openedHere = new Set(); // the opens this page has seen; the claim is the tab's, and outlives a reload
function maybeOpenOnDay() {
  if (ctx.query) return;
  // One claim per festival per festival-day: the morning landing on today's
  // header, the afternoon landing on the now line and the week-before landing
  // on the first grid day are all the same open. Marked only after a real
  // scroll, so an open with nothing to land on doesn't spend the claim.
  const tz = state.fest().timezone || null; // the festival's clock, not the phone's
  const key = dayOfScrollKey(ctx.fid, new Date(), tz);
  // The claim outlives a reload, and the scroll it stood for doesn't: the wall
  // is drawn after the browser has given up putting the page back. So a tab
  // the phone let go of in a pocket came back to 1 PM at the top of the day,
  // at 9:40 at night. This page's first open lands if it is still at its top.
  const first = !openedHere.has(key);
  openedHere.add(key);
  if (scrolledBefore(key) && !(first && window.scrollY <= 0)) return;
  // A season opens on today (Kevin, at kickoff): the month it is, from
  // today — which is the first month block, since the wall starts today. The
  // one thing that can sit above it is YOURS, whose tab arrives in the dock
  // to say it is there; with no YOURS today is already the top of the page,
  // and the season's name stays in view.
  if (isSeason(state.fest())) {
    const month = document.querySelector('#wall-root .day-block[data-kind="month"]');
    if (!month) return;
    if (month.previousElementSibling) landOnDay(month);
    rememberScrolled(key);
    return;
  }
  // During the festival: the now line, or today's first head before doors —
  // a Late nights date counts as today when no grid day is (wall.js
  // scrollToNowLine).
  if (scrollToNowLine($('wall-root'), { timeZone: tz })) {
    rememberScrolled(key);
    // The live landing is a day view too — the one that matters most at a
    // festival (the Claude review of v108: it returned before counting).
    try {
      const iso = festivalClock(new Date(), tz).iso;
      const on = dayNavOf(state.fest(), ctx).find((d) => (d.dates || []).includes(iso));
      if (on) trackDay(on, 'boot');
    } catch { /* a count is never worth a landing */ }
    landAgainWithFonts(() => scrollToNowLine($('wall-root'), { timeZone: tz }));
    return;
  }
  const day = openingDay();
  if (!day) return;
  const anchor = anchorFor(day.anchor || day.key);
  const block = document.querySelector(anchor);
  if (!block) return;
  landOnDay(block);
  rememberScrolled(key);
  trackDay(day, 'boot');
  landAgainWithFonts(() => { const again = document.querySelector(anchor); if (again) landOnDay(again); });
}

// The open usually lands before the web fonts do (a cold phone, a first
// visit). When they arrive every card's text re-sets, and each grid day above
// the landing grows a few pixels: on ACL's laptop wall, six days × 6px put
// tonight's Late nights room 36px under the chrome and the day row on SUN 11
// (2026-09-29). Chromium's scroll anchoring holds the landing through that;
// WebKit has none, so the open lands once more when the fonts are in — only
// if nothing has happened since: the page is where the open left it, no hand
// has touched it, no sheet is up and it is the same festival. A second
// landing on a page that did not move is the same landing.
const HANDS = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
function landAgainWithFonts(land) {
  const fonts = document.fonts;
  if (!fonts || fonts.status !== 'loading' || !fonts.ready || typeof fonts.ready.then !== 'function') return;
  const fid = ctx.fid;
  const at = window.scrollY;
  let touched = false;
  const touch = () => { touched = true; };
  HANDS.forEach((t) => window.addEventListener(t, touch, { capture: true, passive: true }));
  fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).then(() => {
    HANDS.forEach((t) => window.removeEventListener(t, touch, { capture: true }));
    if (touched || ctx.fid !== fid || ctx.query || window.scrollY !== at) return;
    // An open plan (a Share link's landing, say) is the page now: the wall
    // behind it stays where it is (Sol on v106).
    if (document.getElementById('sheet-backdrop') || $('screen-app').style.display === 'none' || planIsOpen()) return;
    land();
  }, () => HANDS.forEach((t) => window.removeEventListener(t, touch, { capture: true })));
}

// The explicit identity switch (FLOW-8), called from Settings.
function switchIdentity(name) {
  crew.setMe(state.getCrewToken(), name);
  withdrawBringOffer(); // an offer of one person's picks is never another's
  sync.tryAgain(); // someone the crew couldn't take under the last name may be this one
  // The wall is painted per identity (your level in every label, the white
  // stroke on your marks) — Settings → You is the ONLY switch now, so the
  // repaint lives here, not in a caller (Codex gate, 2026-08-29).
  repaintWall();
  renderYou();
  showToast($('toast-root'), `You’re ${name} on this device now.`);
}

// Paints BOTH "you" avatars — mobile dock and desktop day rail — from the
// same identity fact (unified chrome, note 1.1).
// A guest's slot is a dashed + (v92): the standing door to join — the
// avatar's place, empty and asking. On join the + gives way to the letter.
function renderYou() {
  const guest = !ctx.meName && !!state.getCrewToken();
  for (const id of ['dock-you', 'rail-you']) {
    const you = $(id);
    const wasGuest = you.classList.contains('guest');
    const wasName = you.title || '';
    you.textContent = '';
    you.classList.toggle('guest', guest);
    // The avatar opens the people menu, for a guest too (2026-09-26): jump
    // to top retired with no door (PEOPLE-BUILD.md).
    you.setAttribute('aria-haspopup', 'listbox');
    if (!you.hasAttribute('aria-expanded')) you.setAttribute('aria-expanded', 'false');
    you.setAttribute('aria-label', PEOPLE_WORDS.avatar(ctx.meName));
    if (!ctx.meName) {
      // No name: nothing of the last person's colour stays behind.
      you.style.background = '';
      you.removeAttribute('title');
      if (guest) you.textContent = '+';
      continue;
    }
    const p = state.people()[ctx.meName];
    const ci = colorIndexOf(ctx.meName, p);
    you.style.background = hslOf(ci, 0.5);
    you.textContent = initialOf(ctx.meName);
    you.title = ctx.meName;
    // The + becoming you — or you becoming someone else (Pick as someone
    // else) — is a small event: the letter grows in where the last one was,
    // rather than swapping under the eye.
    const changed = wasGuest || (wasName && wasName !== ctx.meName);
    if (changed && canAnimate(you, ctx) && you.offsetParent !== null) {
      you.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }],
        { duration: GROW_MS, easing: EASE_ARRIVE });
    }
  }
  paintHighlight();
}

// Sticky-chrome geometry, measured not hardcoded: the stage strip pins below
// the day rail (--rail-h; 0 on mobile where the rail is display:none), and
// day jumps land headers below rail + strip (--jump-offset via
// scroll-margin-top). Neither counts the clock's strip: the CSS adds --safe-t
// and scripts ask foot.js jumpLine(), because that inset can change without a
// repaint or a resize. Re-measured every repaint and on resize — fluid type
// makes both heights breakpoint-dependent.
function measureStickyChrome() {
  const rail = $('day-rail');
  const railH = rail && rail.offsetHeight ? rail.offsetHeight : 0;
  const strip = document.querySelector('.stage-strip');
  // On a day-first wall every strip is scoped to its own timetable block
  // (`.tt-block`), so no strip ever sits above a day's first head — a jump
  // lands against the rail alone.
  const scoped = !!document.querySelector('#wall-root .tt-block');
  const stripH = strip && !scoped ? strip.offsetHeight : 0;
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--rail-h', `${railH}px`);
  rootStyle.setProperty('--jump-offset', `${railH + stripH + 6}px`);
}

let unspy = () => {};
// One day list feeds BOTH navigations: the mobile dock and the desktop day
// rail (DT-1). The axis is the wall's own (wall.js dayNavOf) so the tabs and
// the wall can never disagree: the days something plays on, then a tab per
// dated section (LATE) after them (MODEL-V4 §2).
//
// Two fields are optional and mean nothing to a single-weekend fest:
// `anchor` is the day block this tab jumps to when it is not the day's key —
// a two-weekend fest renders Friday twice and one key cannot address both —
// and `num` is the date the dock tab wears to tell those two apart
// (FRI 2 · SAT 3 · SUN 4 · FRI 9 · SAT 10 · SUN 11). The rail's long label
// carries its own date, so it never needs the num.
export function dayTab({ key, num = null, anchor = null }, label, { withNum = false } = {}) {
  const tab = document.createElement('button');
  tab.className = 'day-tab';
  tab.dataset.day = anchor || key;
  tab.textContent = label;
  if (withNum && num) {
    const n = document.createElement('span');
    n.className = 'num';
    n.textContent = String(num);
    tab.appendChild(n);
    tab.setAttribute('aria-label', `${label} ${num}`); // read as "FRI 2", not "FRI2"
  }
  return tab;
}

// A season's YOURS tab arrives the way NOW does (VIEW-BRIEF, 2026-09-25): it
// fades in from 6px to the left with the beat, and the months beside it slide
// over to make room, tab by tab — never on a repaint that changed nothing, so
// the rows are rebuilt as always and only the difference moves. Leaving is
// quick and plain: the months slide back. Which fests last painted a YOURS,
// for the life of the page: the first paint of a season with one is its
// arrival too, as NOW's first appearance is.
const yoursPainted = new Map();
const lefts = (row) => new Map([...row.children].map((t) => [t.dataset.day, t.getBoundingClientRect().left]));
function yoursMoves(rows, before, had) {
  for (const [i, row] of rows.entries()) {
    const yours = [...row.children].find((t) => t.dataset.day === 'yours');
    for (const t of row.children) {
      if (t === yours || !canAnimate(t, ctx)) continue;
      const was = before[i].get(t.dataset.day);
      if (was == null) continue;
      const dx = was - t.getBoundingClientRect().left;
      if (Math.abs(dx) >= 1) t.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: CASCADE_MS, easing: EASE_ARRIVE });
    }
    if (yours && !had && canAnimate(yours, ctx)) {
      yours.animate([{ opacity: 0, transform: 'translateX(-6px)' }, { opacity: 1, transform: 'none' }],
        { duration: CASCADE_MS, delay: STAGGER_MS, easing: EASE_ARRIVE, fill: 'backwards' });
    }
  }
}

function renderDayNav() {
  const dock = $('dock-days');
  const rail = $('rail-days');
  // Every repaint comes through here (a friend's pick on the poll, a
  // highlight), so the rebuilt rows start where the old ones rested. Only the
  // day tabs are rebuilt: NOW is the row's first item for good (v103), so it
  // never leaves the row, and a keyboard on it keeps its place.
  const rested = NOW_DOORS.map(([, row]) => $(row).scrollLeft);
  // The day lit before the rebuild: what the row shows until the spy has
  // read the placed page (wall.js wireScrollspy's initial claim).
  const was = ((dock.querySelector('.day-tab.active') || rail.querySelector('.day-tab.active') || {}).dataset || {}).day || null;
  // Where the tabs stood, for YOURS's arrival — read only on a season: on a
  // festival it would be a layout read on every repaint for nothing.
  const season = isSeason(state.fest()) && !ctx.query;
  const before = season ? [lefts(dock), lefts(rail)] : null;
  for (const row of [dock, rail]) for (const t of [...row.children]) if (!t.classList.contains('now-tab')) t.remove();
  // The wall is painted first on every path that gets here, so it can be the
  // answer to "which days are there": while a search is on, the tabs are the
  // days it answered and nothing else.
  const tabs = dayNavOf(state.fest(), ctx, $('wall-root'));
  if (season) {
    const has = tabs.some((t) => t.kind === 'yours');
    const had = !!yoursPainted.get(ctx.fid);
    yoursPainted.set(ctx.fid, has);
    // A season arriving by the chevrons brings its YOURS with the page turn;
    // only a YOURS that changes under a season you are on arrives on its own.
    if (has !== had && !seasonStep) queueMicrotask(() => yoursMoves([dock, rail], before, had));
  }
  for (const day of tabs) {
    const at = day.anchor || day.key;
    const jump = () => {
      trackDay(day, 'tap');
      settleFold(); // a room still leaving goes now: the day lands on the wall as it will be
      settleView();
      settlePast();
      settleThin();
      let target = document.querySelector(anchorFor(at));
      // A day that is over sits behind the days line (Phase 1): its tab stays
      // in the row (it is navigation), and a tap opens the line and lands.
      if (!target && $('wall-root').querySelector(':scope > .past-line[data-past="days"]')) {
        ctx.pastOpen.add('days');
        repaintWall();
        target = document.querySelector(anchorFor(at));
      }
      if (target) target.scrollIntoView({ behavior: still(ctx) ? 'auto' : 'smooth', block: 'start' });
    };
    for (const [host, tab] of [[dock, dayTab(day, day.short, { withNum: true })], [rail, dayTab(day, day.long)]]) {
      tab.addEventListener('click', jump);
      host.appendChild(tab);
    }
  }
  NOW_DOORS.forEach(([, row], i) => { $(row).scrollLeft = rested[i]; });
  unspy();
  unspy = wireScrollspy([dock, rail], $('wall-root'), { was });
  // NOW rides with the tabs: it is there exactly while this wall has
  // something live (a repaint, a search, a hidden room can all change that).
  // Our plan's peek paints first, so the one-NOW rule reads this pass's peek.
  paintPlan();
  paintSeasonSteps();
}

// ---- a season's previous / next (Kevin, 2026-09-25) --------------------------------
// "a next season, previous season thing … little chevron style to the left and
// right of our months list … And then we can just slide over into the next
// season. That would be sick with a nice little transition." The storyboard:
// claude-plans/2026-09-25-season-v0/SLIDE-STORYBOARD.md. The chevrons walk the
// city's seasons in date order (events.js seasonNeighbours — every season,
// tucked or over); a festival never shows them.
const SEASON_STEPS = [['dock-season-prev', -1], ['dock-season-next', 1], ['rail-season-prev', -1], ['rail-season-next', 1]];
let seasonStep = null; // the slide in flight: { pending } — a tap during it is remembered
function paintSeasonSteps() {
  const fest = state.fest();
  const on = !!fest && isSeason(fest);
  const { prev, next } = on ? seasonNeighbours(FESTIVAL_INDEX, fest.id) : { prev: null, next: null };
  for (const [id, dir] of SEASON_STEPS) {
    const b = $(id);
    if (!b) continue;
    b.hidden = !on;
    const to = dir < 0 ? prev : next;
    const was = !b.classList.contains('none');
    b.classList.toggle('none', !to);
    if (to) {
      const label = `${dir < 0 ? 'Previous' : 'Next'} season: ${to.name} ${to.year || ''}`.trim();
      b.setAttribute('aria-label', label);
      b.title = label;
      b.tabIndex = 0;
      // A chevron that gains somewhere to go arrives with the beat.
      if (on && !was && canAnimate(b, ctx)) b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CASCADE_MS, delay: STAGGER_MS * 3, easing: EASE_ARRIVE, fill: 'backwards' });
    } else {
      b.removeAttribute('aria-label');
      b.removeAttribute('title');
      b.tabIndex = -1; // nothing there: out of the tab order as well as out of sight
    }
  }
}
// Prefetch the neighbours once a season is on screen, so a turn never waits
// on the network (the file is in memory by the time a thumb reaches ›).
function prefetchSeasonNeighbours() {
  const fest = state.fest();
  if (!fest || !isSeason(fest)) return;
  const { prev, next } = seasonNeighbours(FESTIVAL_INDEX, fest.id);
  for (const r of [prev, next]) if (r) loadFestival(r.id).catch(() => { /* offline: the tap will say so */ });
}
// The pieces the page turn moves (SLIDE-STORYBOARD.md): the wall, the month
// rows, and the season's name wherever it is written.
const slidePieces = () => ({
  wall: [$('wall-root')],
  tabs: [$('dock-days'), $('rail-days')].filter(Boolean),
  name: [document.querySelector('.app-header .title'), $('fest-sub'), $('dock-fest-name'), $('rail-fest-name')].filter(Boolean),
});
const animations = (els, frames, opts) => els.filter((el) => el.getClientRects().length).map((el) => el.animate(frames, opts));
// Wait for a set of animations to finish. The one reason to stop waiting
// early is a page that stops drawing (a hidden tab never finishes an
// animation) — never a clock, which cut the exit short under DevTools'
// slow motion and would on a phone dropping frames.
const settle = (anims) => new Promise((resolve) => {
  let done = false;
  const end = () => { if (done) return; done = true; document.removeEventListener('visibilitychange', onHide); resolve(); };
  const onHide = () => { if (document.visibilityState === 'hidden') end(); };
  if (document.visibilityState === 'hidden') { end(); return; }
  document.addEventListener('visibilitychange', onHide);
  Promise.all(anims.map((a) => a.finished.catch(() => {}))).then(end);
});
async function stepSeason(dir) {
  if (seasonStep) { seasonStep.pending = dir; return; } // the last tap wins, after this turn lands
  const fest = state.fest();
  if (!fest || !isSeason(fest)) return;
  const { prev, next } = seasonNeighbours(FESTIVAL_INDEX, fest.id);
  const to = dir < 0 ? prev : next;
  if (!to) return;
  seasonStep = { pending: 0 };
  try {
    // The file first, with nothing moving: a turn is never half a page. The
    // load is a wait, and the person can leave meanwhile (another crew, a
    // link): a turn that finds its crew or boot changed does nothing at all,
    // as the Settings switch does.
    const token = state.getCrewToken();
    const gen = bootGeneration;
    const stillHere = () => state.getCrewToken() === token && bootGeneration === gen
      && state.activeFestivalId === fest.id;
    try { await loadFestival(to.id); }
    catch {
      if (stillHere()) showToast($('toast-root'), 'Can’t open that season offline yet — it loads once you’re back online.');
      return;
    }
    if (!stillHere()) return;
    unzoom({ instant: true, why: 'season step' });
    closeShowMenu({ instant: true });
    const moves = canAnimate($('wall-root'), ctx);
    const p = slidePieces();
    const s = dir; // +1: the page leaves left, the next comes from the right
    let outs = [];
    if (moves) {
      const leave = (els, dx) => animations(els, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-s * dx}px)` }], { duration: OUT_MS, easing: EASE_LEAVE, fill: 'forwards' });
      outs = [...leave(p.wall, 28), ...leave(p.tabs, 16), ...leave(p.name, 8)];
      await settle(outs);
    }
    // The swap: one task, nothing visible (the OUT animations hold their last
    // frame until the IN ones exist). The accent changes here, where nothing
    // wearing it can be seen.
    const atTop = window.scrollY < 4;
    enterFestival(to.id, 'season_step');
    repaintWall();
    // The address follows the season shown (review of #108): boot wrote
    // `&f=<the season it opened>`, and that hint wins at boot, so a reload or
    // a copied link went back to the season before (v96's bug, on the arrows).
    keepWallAddress();
    landSeason(atTop);
    if (moves) {
      const arrive = (els, dx, opts) => animations(els, [{ opacity: 0, transform: `translateX(${s * dx}px)` }, { opacity: 1, transform: 'none' }], { easing: EASE_ARRIVE, fill: 'backwards', ...opts });
      const ins = [
        ...arrive(p.wall, 36, { duration: GROW_MS + 40 }),
        ...arrive(p.tabs, 20, { duration: CASCADE_MS + 60, delay: STAGGER_MS }),
        ...arrive(p.name, 8, { duration: CASCADE_MS, delay: STAGGER_MS * 2 }),
      ];
      for (const a of outs) a.cancel();
      await settle(ins);
    }
    sync.pollSync();
    maybeOfferBringPicks(); // a season switch is entering that season here, like any festival switch
  } finally {
    const pending = seasonStep ? seasonStep.pending : 0;
    seasonStep = null;
    if (pending) stepSeason(pending);
  }
}
// Where a turned-to season lands (SLIDE-STORYBOARD.md): its first month (today,
// its first month ahead, or its start) at the top of what you see — the page
// turns where you were reading, under YOURS when there is one — and from the
// top of the page, at the top: the turn stays a turn in place.
function landSeason(atTop) {
  const month = document.querySelector('#wall-root .day-block[data-kind="month"]');
  if (atTop || !month) window.scrollTo({ top: 0, behavior: 'auto' });
  else landOnDay(month);
  // The open has happened for today: a later close of Settings must not yank.
  const key = dayOfScrollKey(ctx.fid, new Date(), state.fest().timezone || null);
  openedHere.add(key);
  rememberScrolled(key);
}

// ---- the show menu (MODEL-V4 §3.1) ------------------------------------------------
// The fest name at the end of the dock (phone) and of the day rail (desktop)
// is the door to what the wall shows: `Show`, a row per room of the festival
// week with a check, then Settings — because that tap opened Settings before
// V4 and nothing may be lost. Unchecking a room folds it on every day, which
// is the SAME state a tap on that room's header writes. A fest with one room
// has no menu: the tap goes straight to Settings, as it always did.
//
// The sort chip's popover component, reused (`.sort-wrap` + `.sort-pop`) —
// one control vocabulary. On the phone it opens upward above the dock; on
// desktop it hangs under the rail (both from the CSS).
//
// It STAYS OPEN while you choose (v93, Kevin: tick a room, the wall changes
// behind it, tick another). It closes on a tap outside it, on Escape and on
// the fest name again — and it is a popover, not a place: it has no history
// entry. A Back with it open does what Back always did, and the menu goes
// with the page (popstate, pagehide, any screen but the wall, a boot). A
// menu that Back itself closes — an entry of its own — was built and cut in
// v93 (four review rounds on its history); it is banked in the v93 Log for
// the unified build's shelf primitive.
const SHOW_MENUS = [['dock-fest-wrap', 'dock-fest-link'], ['rail-fest-wrap', 'rail-fest-link']];
let openMenu = null;

// A menu on its way out (the fade after a close): at most one. Its end hides
// the menu and lets its bar step back — unless that same menu is open again
// by then. Closed and reopened inside the 130 ms fade, the old fade's end used
// to hide the NEW menu while aria-expanded said open and the dock stayed
// raised (the re-review of b29aac0). Now a fade ends early the moment the
// menu is reopened (or another fade starts), and its end never touches the
// menu that is open.
let menuExit = null; // { pop, bar, anim }
function hideShowMenu(pop, bar) {
  if (!(openMenu && openMenu.pop === pop)) pop.style.display = 'none';
  if (bar && !(openMenu && openMenu.bar === bar)) bar.classList.remove('menu-up');
}
function settleMenuExit() {
  const x = menuExit;
  if (!x) return;
  menuExit = null;
  x.anim.onfinish = null;
  x.anim.oncancel = null;
  try { x.anim.cancel(); } catch { /* already done */ }
  x.unguard();
  hideShowMenu(x.pop, x.bar);
}

// The fade's footprint eats taps (2026-09-26, after the tap change): with the
// rows gone quiet, a quick second tap where a row had been fell through to
// the card beneath — which now opens its shelf — so the place the menu is
// still visibly leaving from takes no tap at all until it has gone.
function guardFade(pop) {
  const r = pop.getBoundingClientRect();
  if (!r.width || !r.height) return () => {}; // nothing drawn, nothing to guard
  const door = pop.parentElement; // the menu's own wrap: its door reopens it, never eaten
  const eat = (e) => {
    if (door && e.target instanceof Node && door.contains(e.target) && !pop.contains(e.target)) return;
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener('click', eat, true);
  return () => document.removeEventListener('click', eat, true);
}

function closeShowMenu({ instant = false } = {}) {
  // Nothing open: an instant close still ends a fade in flight (a crew switch,
  // the shelf rising), so the bar is never left raised behind it.
  if (!openMenu) { if (instant) settleMenuExit(); return; }
  const { pop, link, bar, onClose } = openMenu;
  openMenu = null;
  catchStrayTaps(false);
  link.setAttribute('aria-expanded', 'false');
  if (document.body.dataset.busy === 'show-menu') delete document.body.dataset.busy;
  // A keyboard standing on a row goes back to the fest name that opened the
  // menu, not to the top of the page (Escape from a row is the usual way out).
  if (pop.contains(document.activeElement)) link.focus({ preventScroll: true });
  // A menu on its way out takes no more taps: its rows stayed live through
  // the 130 ms fade, so a tap there still moved a room or a highlight after
  // the menu had closed (Codex's review of a1612a0). Given back on open.
  pop.style.pointerEvents = 'none';
  // The people menu's close (2026-09-26): its slot turns into the pill while
  // the menu is still there to measure (its marks are where the faces start).
  if (onClose) onClose({ pop, instant: instant || !canAnimate(pop, ctx) });
  settleMenuExit(); // an earlier menu still fading ends now
  // The way out is quick and plain.
  if (instant || !canAnimate(pop, ctx)) { hideShowMenu(pop, bar); return; }
  const anim = pop.animate([{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(4px)' }],
    { duration: OUT_MS, easing: EASE_LEAVE });
  const exit = { pop, bar, anim, unguard: guardFade(pop) };
  menuExit = exit;
  const done = () => { if (menuExit !== exit) return; menuExit = null; exit.unguard(); hideShowMenu(pop, bar); };
  anim.onfinish = done;
  anim.oncancel = done;
}

// WebKit sends a tap's click only where something under the finger listens
// for one (the iPhone's rule), and the menus' outside tap is a DOCUMENT
// listener, which does not count: a tap on the wall's empty space (a gutter,
// the time rail) left a menu open in WebKit and on an iPhone while Chromium
// closed it (measured 2026-09-26, the people menu's walk). While a menu is
// up the wall listens, and its tap highlight is off, so a closing tap never
// flashes the whole wall grey; neither outlives the menu.
const strayTap = () => {};
function catchStrayTaps(on) {
  const app = document.getElementById('screen-app');
  if (!app) return;
  app.classList.toggle('menu-open', on);
  if (on) app.addEventListener('click', strayTap);
  else app.removeEventListener('click', strayTap);
}

function openShowMenu(wrap, link, pop, { onClose = null } = {}) {
  closeShowMenu({ instant: true });
  // The plan-days round (Kevin, 2026-09-26: "filtering while viewing the
  // picks view is just as valid as in the grid / list views"): both menus
  // open OVER the open plan, and the route re-plans as rooms hide and people
  // are highlighted. (Before: closePlan() here — SPEC-ui §7.)
  settleMenuExit(); // reopened mid-fade: that fade ends here, before this open, so it can never hide it
  // The bar the menu lives in (the dock, the day rail) is a stacking context:
  // its menu paints at the bar's own level, which put the dock's upward menu
  // UNDER the welcome card and the bring-picks offer (z38) — a guest tapping
  // the fest name with the welcome up got a menu they could not use (the
  // code map, 2026-09-26). While the menu is up the bar stands above them
  // (v3.css .menu-up); it steps back once the menu has gone.
  const bar = wrap.closest('.dock, .day-rail');
  if (bar) bar.classList.add('menu-up');
  openMenu = { wrap, link, pop, bar, onClose };
  catchStrayTaps(true);
  pop.style.pointerEvents = '';
  pop.style.display = '';
  link.setAttribute('aria-expanded', 'true');
  // The way in has the beat.
  if (canAnimate(pop, ctx)) {
    pop.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: CASCADE_MS, easing: EASE_ARRIVE, fill: 'backwards' });
  }
  // Busy while you choose (index.html's quiet()): a new build's reload must
  // not pull the menu out from under a tick. The flag is shared — only taken
  // when free, only given back when it is the menu's (closeShowMenu).
  if (!document.body.dataset.busy) document.body.dataset.busy = 'show-menu';
}

// A row is a native <button>, which is where its keyboard and its 44px floor
// come from — not from a second roving-focus controller lifted out of
// sort-control.js, and not from a list of selectors in the stylesheet. The
// popover keeps its listbox presentation; the <li> around each button is
// packaging, so the button carries the option role.
function showMenuRow(label, { key = null, on = null, settings = false, chev = settings } = {}) {
  const li = document.createElement('li');
  li.setAttribute('role', 'presentation');
  const row = document.createElement('button');
  row.type = 'button';
  row.setAttribute('role', 'option');
  if (key != null) row.dataset.room = key;
  if (on != null) row.setAttribute('aria-selected', on ? 'true' : 'false');
  if (settings) row.className = 'settings';
  const check = document.createElement('span');
  check.className = 'check';
  // The Settings row's gear (v93, Kevin: "a little gear to the left of the
  // settings line"), in the check column, so "Settings" lines up with the
  // room names above it.
  if (settings) check.appendChild(gearIcon());
  else check.textContent = on ? '✓' : '';
  check.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.textContent = label;
  row.append(check, text);
  if (chev) {
    const mark = document.createElement('span');
    mark.className = 'chev';
    mark.textContent = '›';
    mark.setAttribute('aria-hidden', 'true');
    row.appendChild(mark);
  }
  li.appendChild(row);
  return row;
}

// ---- a season's locations (2026-09-25, UX.md §3) ----------------------------------
// On a city season the fest name's menu lists its LOCATIONS (Kevin: "Let's
// call this location … in pretty much every context"), busiest first with
// their counts, under "Show · 64 of 69 locations". People have home rooms, so
// a tap keeps the menu open — unticking five rooms is one visit, not five —
// and the wall moves under it: that location's cards leave quick and plain,
// and the cards that stay slide into the room they left (slideSeasonCards).
// "All locations" leads: one tap back from any filter, or a clean wall to
// build one up from. Device-local like every fold, never the crew doc.
const ALL_LOCATIONS = `${LOCATION_KEY}*`;
function paintLocationMenu(pop, rooms, folded) {
  const shown = rooms.filter((r) => !folded.has(r.key)).length;
  const head = pop.querySelector('.menu-label');
  if (head) head.textContent = `Show · ${shown} of ${rooms.length} locations`;
  for (const row of pop.querySelectorAll('[data-room]')) {
    const on = row.dataset.room === ALL_LOCATIONS ? shown === rooms.length : !folded.has(row.dataset.room);
    row.setAttribute('aria-selected', on ? 'true' : 'false');
    row.querySelector('.check').textContent = on ? '✓' : '';
  }
}
function buildLocationMenu(rooms, folded) {
  const pop = document.createElement('ul');
  pop.className = 'sort-pop locations';
  pop.setAttribute('role', 'listbox');
  pop.setAttribute('aria-label', 'Locations on the wall');
  // The same signature paintShowMenus compares, or every repaint rebuilds it.
  pop.dataset.rooms = menuSignature(rooms, listOffered(state.fest()));
  pop.style.display = 'none';
  const head = document.createElement('li');
  head.className = 'menu-label';
  head.setAttribute('role', 'presentation');
  pop.appendChild(head);
  const all = showMenuRow('All locations', { key: ALL_LOCATIONS, on: true });
  all.addEventListener('click', () => {
    const hiddenNow = rooms.some((r) => (ctx.folded || []).includes(r.key));
    const others = (ctx.folded || []).filter((k) => !k.startsWith(LOCATION_KEY));
    setSeasonLocations(hiddenNow ? others : [...others, ...rooms.map((r) => r.key)]);
  });
  pop.appendChild(all.parentElement);
  for (const room of rooms) {
    const row = showMenuRow(room.label, { key: room.key, on: !folded.has(room.key) });
    const n = document.createElement('span');
    n.className = 'count';
    n.textContent = String(room.count);
    n.setAttribute('aria-label', `${room.count} show${room.count === 1 ? '' : 's'}`);
    row.appendChild(n);
    row.addEventListener('click', () => {
      const cur = ctx.folded || [];
      setSeasonLocations(cur.includes(room.key) ? cur.filter((k) => k !== room.key) : [...cur, room.key]);
    });
    pop.appendChild(row.parentElement);
  }
  const divider = document.createElement('li');
  divider.className = 'pop-div';
  divider.setAttribute('role', 'presentation');
  divider.setAttribute('aria-hidden', 'true');
  pop.appendChild(divider);
  const settings = showMenuRow('Settings', { settings: true });
  settings.addEventListener('click', () => {
    closeShowMenu({ instant: true });
    openSettings();
    router.push('settings');
  });
  pop.appendChild(settings.parentElement);
  paintLocationMenu(pop, rooms, folded);
  return pop;
}

// The cards a person can see (and a screen either side), by the identity a
// repaint keeps — artist, show, room — with where each one is now.
const cardIdentity = (c) => `${c.dataset.artist}|${c.dataset.occ || ''}|${roomOf(c) || ''}`;
function cardsInView() {
  const out = new Map();
  const h = window.innerHeight;
  for (const c of document.querySelectorAll('#wall-root .card[data-artist]')) {
    const r = c.getBoundingClientRect();
    if (r.bottom > -h / 2 && r.top < h * 1.5) out.set(cardIdentity(c), { card: c, r });
  }
  return out;
}
// After the repaint: a card that stayed in its row (or its column) slides from
// where it was — the neighbours making room. A card the reflow carried to
// another row AND column does not travel: a diagonal across the grid runs it
// over its neighbours mid-flight (watched in slow motion, 2026-09-25). It
// fades in where it now is, pushed a little from the side it came from — the
// next row's start (from the right) or the last row's end (from the left). A
// card that arrived (a location ticked back on) rises in with the beat.
// Transforms and opacity only, and only the cards on screen.
function slideSeasonCards(before) {
  let arrivals = 0;
  for (const [id, { card, r }] of cardsInView()) {
    if (!canAnimate(card, ctx)) return;
    const was = before.get(id);
    if (was) {
      const dx = was.r.left - r.left;
      const dy = was.r.top - r.top;
      const moved = Math.abs(dx) >= 1 || Math.abs(dy) >= 1;
      if (moved && (Math.abs(dx) < 1 || Math.abs(dy) < 1)) {
        card.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: CASCADE_MS + 80, easing: EASE_ARRIVE });
      } else if (moved) {
        card.animate([{ opacity: 0, transform: `translateX(${dy > 0 ? 14 : -14}px)` }, { opacity: 1, transform: 'none' }],
          { duration: CASCADE_MS + 40, delay: STAGGER_MS * 2, easing: EASE_ARRIVE, fill: 'backwards' });
      }
    } else if (r.bottom > 0 && r.top < window.innerHeight) {
      card.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
        { duration: CASCADE_MS, delay: OUT_MS + Math.min(arrivals, 8) * STAGGER_MS, easing: EASE_ARRIVE, fill: 'backwards' });
      arrivals += 1;
    }
  }
}
function setSeasonLocations(next) {
  const was = new Set(ctx.folded || []);
  const hiding = new Set(next.filter((k) => !was.has(k)).map((k) => k.slice(LOCATION_KEY.length)));
  // The setting lands now — memory, storage and ctx; only the leaving is deferred.
  ctx.folded = next;
  saveFolded(ctx.fid, next);
  const before = cardsInView();
  const finish = () => {
    repaintWall();
    slideSeasonCards(before);
  };
  const venueOfCard = (c) => { try { return JSON.parse(c.dataset.occ || '{}').venue || null; } catch { return null; } };
  const leaving = [...before.values()].map((x) => x.card)
    .filter((c) => hiding.has(venueOfCard(c)) && canAnimate(c, ctx));
  if (!leaving.length) { finish(); return; }
  let done = false;
  const go = () => { if (!done) { done = true; finish(); } };
  let pending = leaving.length;
  for (const c of leaving) {
    const a = c.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.96)' }], { duration: OUT_MS, easing: EASE_LEAVE, fill: 'forwards' });
    a.onfinish = () => { pending -= 1; if (pending <= 0) go(); };
    a.oncancel = a.onfinish;
  }
  setTimeout(go, OUT_MS * 3 + 50); // a backgrounded tab must not hang the filter
}

// The menu (Phase 1, 2026-09-26): the rooms and their checks, a line, the
// Board · List row, a line, Settings. Each part only where it has something
// to choose: the rooms where there are two or more (one room cannot be
// hidden — wallPlanFor ignores it), the view row where the fest has a clock
// to list by (wall.js listOffered). There is no Earlier row: the past folds
// on the wall itself, behind a line you tap (Kevin: "just default to hide
// with this little expand option").
const menuDivider = () => {
  const divider = document.createElement('li');
  divider.className = 'pop-div';
  divider.setAttribute('role', 'presentation');
  divider.setAttribute('aria-hidden', 'true');
  return divider;
};
function viewRow() {
  const li = document.createElement('li');
  li.className = 'view-row';
  li.setAttribute('role', 'group');
  li.setAttribute('aria-label', 'View');
  for (const [view, label] of [[BOARD, 'Board'], [LIST, 'List']]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'option');
    b.dataset.view = view;
    b.setAttribute('aria-selected', ctx.view === view ? 'true' : 'false');
    const word = document.createElement('span');
    word.textContent = label;
    b.append(lineGlyph(view, 12), word);
    // The menu stays up (v93's popover): the wall changes behind it.
    b.addEventListener('click', () => switchView(view));
    li.appendChild(b);
  }
  return li;
}
function buildShowMenu(rooms, folded, { views = false } = {}) {
  if (isSeason(state.fest())) return buildLocationMenu(rooms, folded);
  const pop = document.createElement('ul');
  pop.className = 'sort-pop';
  pop.setAttribute('role', 'listbox');
  pop.setAttribute('aria-label', 'Show on the wall');
  pop.dataset.rooms = menuSignature(rooms, views);
  pop.style.display = 'none';
  if (rooms.length > 1) {
    const head = document.createElement('li');
    head.className = 'menu-label';
    head.setAttribute('role', 'presentation');
    head.textContent = 'Show';
    pop.appendChild(head);
  }
  for (const room of rooms.length > 1 ? rooms : []) {
    const row = showMenuRow(room.label, { key: room.key, on: !folded.has(room.key) });
    // A row tap moves the room and the menu stays up for the next one (v93):
    // its check turns at once, and the fold flow owns the wall's motion
    // behind it, on every day at once, keeping your place.
    row.addEventListener('click', () => {
      const on = row.getAttribute('aria-selected') !== 'true';
      row.setAttribute('aria-selected', on ? 'true' : 'false');
      row.querySelector('.check').textContent = on ? '✓' : '';
      toggleFoldFlow(room.key);
    });
    pop.appendChild(row.parentElement);
  }
  if (rooms.length > 1) pop.appendChild(menuDivider());
  if (views) pop.append(viewRow(), menuDivider());
  pop.append(shareLinkRow().parentElement, menuDivider());
  // A sample crew has nothing to set; its way on is a crew of your own.
  const last = inSample() ? showMenuRow('Start your own', { chev: true }) : showMenuRow('Settings', { settings: true });
  last.addEventListener('click', () => {
    if (inSample()) { startYourOwn(); return; }
    closeShowMenu({ instant: true });
    openSettings();
    router.push('settings');
  });
  pop.appendChild(last.parentElement);
  return pop;
}

// Share the crew link (the Share round, Kevin's pick 2026-09-26): the invite
// sheet's link, one tap from the fest name. The phone's share sheet, or a copy
// and "Copied ✓" on the row where there is none. The link carries what this
// phone is showing, and the row says so under its words (the v92 rule: every
// place that hands out a link says what it opens on) — repainted with the
// checks, since a room tapped in the open menu changes it.
const SHARE_ROW_WORDS = () => `${canShare() ? 'Share' : 'Copy'} the ${inSample() ? '' : 'crew '}link`;
function shareLinkRow() {
  const row = showMenuRow(SHARE_ROW_WORDS());
  row.classList.add('share-link');
  const check = row.querySelector('.check');
  check.textContent = '';
  check.appendChild(glyph(canShare() ? SHARE_MARK : COPY_MARK));
  const words = row.children[1];
  words.className = 'words';
  const said = document.createElement('span');
  said.className = 'w';
  said.textContent = SHARE_ROW_WORDS();
  said.setAttribute('aria-live', 'polite');
  const opens = document.createElement('span');
  opens.className = 'opens';
  words.replaceChildren(said, opens);
  paintShareRow(row);
  let timer = 0;
  const say = (text) => {
    clearTimeout(timer);
    said.textContent = text;
    timer = setTimeout(() => { said.textContent = SHARE_ROW_WORDS(); }, 1800);
  };
  // The menu stays up under the share sheet and goes once the sheet has its
  // answer, sent or dismissed; a sheet the browser refused copies instead and
  // says so in the menu, like a browser with no sheet at all. A new build
  // waits for either: the share holds its own mark for its length
  // (plan-shelf.js holdForShare), so neither the menu going early nor any
  // other owner of the page's busy mark letting go can drop the guard.
  const done = () => { if (openMenu && openMenu.pop.contains(row)) closeShowMenu(); };
  row.addEventListener('click', async () => {
    track('share', { kind: 'crew_link' });
    const link = inviteLink();
    stampInviteFest();
    const letGo = holdForShare('crew');
    try {
      if (canShare()) {
        try { await navigator.share({ title: 'Festival Navigator', text: crew.inviteText(state.festivalNameForLinks()), url: link }); done(); return; }
        catch (e) { if (e && e.name === 'AbortError') { done(); return; } }
      }
      try { await navigator.clipboard.writeText(link); say('Copied ✓'); } catch { say('Couldn’t copy'); }
    } finally {
      letGo();
    }
  });
  return row;
}
function paintShareRow(row) {
  const opens = row && row.querySelector('.opens');
  if (!opens) return;
  const line = opensLine();
  if (opens.textContent !== line) opens.textContent = line;
  opens.hidden = !line;
  row.classList.toggle('says', !!line);
}

// A menu leaving the page (its rooms changed): closed and its fade ended
// first, so neither an open state nor a raised bar outlives it.
function dropShowMenu(pop) {
  if (openMenu && openMenu.pop === pop) closeShowMenu({ instant: true });
  if (menuExit && menuExit.pop === pop) settleMenuExit();
  pop.remove();
}

// What a menu was built for: its rooms and whether it carries the view row.
const menuSignature = (rooms, views) => `${rooms.map((r) => r.key).join('|')}#${views ? 'views' : ''}`;
function paintShowMenus() {
  // A search wall has no rooms, and the fest name must not change what it
  // does while someone is typing — the festival's rooms are the same rooms.
  if (ctx.query) return;
  const rooms = roomsOnWall();
  const views = listOffered(state.fest());
  const folded = new Set(ctx.folded || []);
  const signature = menuSignature(rooms, views);
  for (const [wrapId, linkId] of SHOW_MENUS) {
    const wrap = $(wrapId);
    const link = $(linkId);
    if (!wrap || !link) continue;
    const existing = wrap.querySelector('.sort-pop');
    if (rooms.length < 2 && !views) {
      if (existing) dropShowMenu(existing);
      link.removeAttribute('aria-haspopup');
      link.removeAttribute('aria-expanded');
      link.setAttribute('aria-label', 'Open settings');
      continue;
    }
    link.setAttribute('aria-haspopup', 'listbox');
    link.setAttribute('aria-label', 'Show on the wall');
    // A repaint on the 25 s poll must not snatch an open menu away: while the
    // rooms are the same list, the checks are repainted in place.
    if (existing && existing.dataset.rooms === signature && existing.classList.contains('locations')) {
      paintLocationMenu(existing, rooms, folded);
      continue;
    }
    if (existing && existing.dataset.rooms === signature) {
      for (const row of existing.querySelectorAll('[data-room]')) {
        const on = !folded.has(row.dataset.room);
        row.setAttribute('aria-selected', on ? 'true' : 'false');
        row.querySelector('.check').textContent = on ? '✓' : '';
      }
      for (const b of existing.querySelectorAll('.view-row [data-view]')) {
        b.setAttribute('aria-selected', b.dataset.view === ctx.view ? 'true' : 'false');
      }
      paintShareRow(existing.querySelector('.share-link'));
      continue;
    }
    if (existing) dropShowMenu(existing);
    link.setAttribute('aria-expanded', 'false');
    wrap.appendChild(buildShowMenu(rooms, folded, { views }));
  }
}

// A season's wall can change height ABOVE where you are standing without you
// doing anything: YOURS arrives when your Spotify scan lands, grows when a
// feed adds a show by someone you love. A festival repaint redraws the same
// shape, but a season's must not carry the months you are reading down the
// page. So the week you are in (the first room still on screen under the
// chrome) is read before the repaint and held where it was after it — a
// no-op when nothing above it changed. Nothing to hold at the top of the page,
// or when the room you were in is gone.
function seasonPlace() {
  if (!isSeason(state.fest()) || !(window.scrollY > 0)) return null;
  const top = jumpLine();
  const room = [...document.querySelectorAll('#wall-root .room')].find((r) => r.getBoundingClientRect().bottom > top);
  if (!room) return null;
  return { room: room.dataset.room, week: room.dataset.week || '', top: room.getBoundingClientRect().top };
}
function holdSeasonPlace(place) {
  if (!place) return;
  const room = [...document.querySelectorAll('#wall-root .room')]
    .find((r) => r.dataset.room === place.room && (r.dataset.week || '') === place.week);
  if (!room) return;
  const dy = room.getBoundingClientRect().top - place.top;
  if (Math.abs(dy) >= 1) window.scrollTo({ top: window.scrollY + dy, behavior: 'auto' });
}


// ---- the people menu (2026-09-26) ------------------------------------------------
// Your avatar, at the LEFT of the dock and of the laptop's day rail, opens
// HIGHLIGHT — the twin of the fest name's SHOW on the right (Kevin: "pretty
// similar, so it's clear it has a similar action pattern"). The rows, the
// pill and the slot's motion are people-menu.js's; this wires them. It opens
// and closes through the Show menu's own openShowMenu / closeShowMenu, so
// one menu is open at a time, a tap outside / Escape / the avatar again
// close it, it takes no history entry, and it holds a new build's reload
// while it is up. Unlike Show it is multi-select: a tap on a person leaves it
// open, and the wall dims live behind it (setPeopleFilter).
// Design: claude-plans/2026-09-25-portola-live/design/people-shelf/BRIEF.md;
// every call the design did not cover: PEOPLE-BUILD.md beside PEOPLE-BRIEF.md.
const YOU_SLOTS = [['dock-you-wrap', 'dock-you', 'dock-days'], ['rail-you-wrap', 'rail-you', 'rail-days']];
const hlPop = (wrap) => (wrap ? wrap.querySelector(':scope > .hl-pop') : null);
const highlightOpenIn = (wrap) => !!(openMenu && openMenu.wrap === wrap);

// Our plan's row, above Pick as someone else / Join the crew (the design's
// "Our plan ›", read as "Our picks ›" since 2026-09-26 — the other way in). The menu gives way and
// the plan rises from where it already is — the peek over the dock, the
// laptop's corner card. It is offered only while there is a plan on screen
// (peopleMenuData); opening a menu closes an open plan to its peek, so the
// row always has somewhere to go. A click with no pointer behind it (Enter,
// Space, a screen reader) takes the focus into the plan with it.
function peopleMenuPlanRow() {
  const r = menuActionRow({ label: PEOPLE_WORDS.plan, chev: true, act: 'plan', cls: 'plan' });
  r.b.addEventListener('click', (e) => { closeShowMenu(); openPlan({ focus: e.detail === 0, via: 'menu' }); });
  return r;
}

let menuHasPlan = false; // whether the people menu was last drawn with Our plan's row (paintPlan)
function peopleMenuData() {
  const guest = !ctx.meName;
  // Offered while there is a plan to open, not while it is open (the menu
  // opens over the open plan now — the row would only close the menu).
  menuHasPlan = planHere() && !planIsOpen();
  const active = state.activePeople();
  return {
    people: active.map(([name, p]) => ({ name, color: hslOf(colorIndexOf(name, p)) })),
    me: inSample() ? null : ctx.meName, // its "You" is already the name
    guest,
    highlighted: ctx.filterPeople || [],
    // Nobody else in the crew: nobody to pick as (PEOPLE-BUILD.md).
    pickAs: !guest && !inSample() && active.some(([n]) => n !== ctx.meName),
    invite: !guest && !inSample(),
    plan: menuHasPlan ? peopleMenuPlanRow : null,
  };
}
const PEOPLE_DOORS = {
  toggle: (name) => setPeopleFilter(togglePerson(ctx.filterPeople || [], name)),
  everyone: () => setPeopleFilter([]),
  pickAs: () => { closeShowMenu(); openPickAs(); },
  invite: () => { closeShowMenu(); openAddMember(); router.push('sheet:add-member'); },
  // The menu first, so focus is back on the + before the shelf asks where it
  // should return (a row about to hide is no place to come back to).
  join: () => { closeShowMenu(); if (state.getCrewToken()) askToJoin(null); },
};

// Paints both menus (built once, then in place) and both slots. Idempotent:
// renderPersonChips and renderYou call it after every people or highlight
// change, a poll's included.
function paintHighlight() {
  const data = peopleMenuData();
  for (const [wrapId] of YOU_SLOTS) {
    const wrap = $(wrapId);
    if (!wrap) continue;
    let pop = hlPop(wrap);
    if (!pop) { pop = buildHighlightMenu(); wrap.appendChild(pop); }
    paintHighlightMenu(pop, { ...data, animate: highlightOpenIn(wrap) && canAnimate(pop, ctx), on: PEOPLE_DOORS });
  }
  paintSlots();
}

// The avatar's slot is the pill while a highlight is on and its menu is shut
// (design §2). `sources`: where the faces travel from (the menu's marks).
// `instant`: a close that asked for no motion (Back, a boot, a crew switch).
function paintSlots({ sources = null, instant = false } = {}) {
  const names = new Set(ctx.filterPeople || []);
  const faces = state.activePeople().filter(([n]) => names.has(n)).map(([name, p]) => {
    const ci = colorIndexOf(name, p);
    return { name, bg: hslOf(ci, 0.5), stroke: strokeOf(ci, name === ctx.meName) };
  });
  for (const [wrapId, , rowId] of YOU_SLOTS) {
    const wrap = $(wrapId);
    if (!wrap) continue;
    ensurePill(wrap, { onFaces: () => openHighlight(wrap), onClear: () => setPeopleFilter([]) });
    const row = $(rowId);
    // The first paint, and a bar that is not on screen (the dock on a
    // laptop, the dock while the search field has the keyboard), change
    // without motion.
    const animate = !instant && !!wrap.dataset.slot && wrap.offsetParent !== null && canAnimate(wrap, ctx);
    const before = animate && row ? tabLefts(row) : null;
    const edges = row ? edgesOf(row) : [];
    const cap = pillCap(wrap, row, faces.length);
    const changed = setSlot(wrap, { pill: faces.length > 0 && !highlightOpenIn(wrap), people: faces, cap, sources, animate });
    if (changed && row) {
      restDayRow(row);
      if (before) slideTabs(row, before, edges, { out: !faces.length || highlightOpenIn(wrap) });
    }
  }
}

// How many discs the pill may hold (design §2: "up to three"): as many as
// leave the day row its promise (wall.js restingLeft, rules 1-2) — room for
// the day you are in whole, and while something is live room for NOW whole
// too. Since v103 NOW is the row's first item, not the day's neighbour, so
// its room is asked for as its own width and one gap beside the day's —
// whether or not the row happens to rest with the two together (at 390 on a
// Portola Saturday it cannot: THU and FRI sit between). That keeps the ask
// the same size as v93's `SAT · NOW` pair, so the pill holds as many discs as
// it did, and it keeps the rule's one property: fewer discs only ever for
// less room — promising NOW only where it fits made a narrower dock show MORE
// discs than a wider one (ACL: two at 320, one at 360), so NOW's room is
// always asked for while it is live. Where not even one disc and its ✕ leave
// that room, the pill folds to the avatar's own size (one disc in the ring,
// no ✕ — Everyone in the menu clears), so a highlight never costs the row
// more than the avatar did. The laptop's rail has room.
function pillCap(wrap, row, n) {
  if (!n || !row || !wrap.closest('.dock') || wrap.offsetParent === null) return PILL_FACES;
  const room = row.clientWidth + wrap.getBoundingClientRect().width; // the row and the slot share this width
  const tabs = [...row.children].filter((t) => !t.hidden);
  const active = tabs.find((t) => t.classList.contains('day-tab') && t.classList.contains('active')) || null;
  // A NOW on its way out still takes its room until it is gone — the pill
  // refits the moment it is (the watch on NOW's `hidden`, below in wire-up).
  const now = tabs.find((t) => t.classList.contains('now-tab')) || null;
  const gap = parseFloat(window.getComputedStyle(row).columnGap) || 0;
  const need = (active ? active.offsetWidth : 0) + (now ? now.offsetWidth + (active ? gap : 0) : 0);
  for (let k = PILL_FACES; k >= 1; k -= 1) if (pillWidth(Math.min(k, n)) + need <= room) return k;
  return 0;
}

function openHighlight(wrap) {
  const you = wrap.querySelector(':scope > .you-avatar');
  const from = faceRects(wrap); // opened from the pill: the faces travel back up
  refreshCtx(); // the crew as it is now: someone who left has no row, and their highlight is let go
  paintHighlight();
  const pop = hlPop(wrap);
  if (!you || !pop) return;
  openShowMenu(wrap, you, pop, { onClose: ({ pop: p, instant }) => paintSlots({ instant, sources: instant ? null : markRects(p, ctx.filterPeople || []) }) });
  paintSlots(); // this slot is the avatar while its menu is up
  alignHighlightMenu(wrap, pop);
  marksFromFaces(pop, from, canAnimate(pop, ctx));
}
function toggleHighlight(wrap) {
  if (highlightOpenIn(wrap)) closeShowMenu();
  else openHighlight(wrap);
}

// The mirror of Show (design §1): its LEFT edge on the avatar's left edge
// (v3.css), and its far edge on the same line as Show's — the bottom in the
// dock (it opens upward), the top under the rail. The two wraps are
// different heights, so the line is measured, and the menu never runs off
// the screen: past the room there is, it scrolls.
function alignHighlightMenu(wrap, pop) {
  const bar = wrap.closest('.dock, .day-rail');
  const fest = bar && bar.querySelector('.sort-wrap:not(.you-wrap)');
  pop.style.top = '';
  pop.style.bottom = '';
  pop.style.maxHeight = '';
  if (!bar || !fest) return;
  const w = wrap.getBoundingClientRect();
  const f = fest.getBoundingClientRect();
  if (bar.classList.contains('dock')) {
    const gap = 8 + (w.top - f.top);
    pop.style.bottom = `calc(100% + ${gap}px)`;
    pop.style.maxHeight = `${Math.max(160, Math.floor(w.top - gap - 12 - safeTop()))}px`;
  } else {
    const gap = 6 + (f.bottom - w.bottom);
    pop.style.top = `calc(100% + ${gap}px)`;
    pop.style.maxHeight = `${Math.max(160, Math.floor(window.innerHeight - (w.bottom + gap) - Math.max(12, safeBottom())))}px`;
  }
}

// A keyboard keeps its place through a repaint. Every node on the wall is a
// new one, and a focused node taken out drops the focus to <body>: the next
// Tab starts at the top of the page, and a keyboard zoom handed to the fresh
// card stands on with nothing focused in it (v103's walk: a row leaving under
// a keyboard-held row, in both engines — and then the row itself leaving
// while the keyboard stood on the room head after it). The same place takes
// the focus back: a card by its row (wall.js rowKey), anything else a Tab
// reaches by its day, room and kind — the nth of its key — quietly (no fresh
// keyboard zoom; a standing one is handed over by repaintWall itself), and
// only when the focus went nowhere. A place that is gone keeps nothing.
// The keyboard inside a standing zoom (its −, "+ note", +, a Tix link) goes
// back to the SAME control in the rebuilt zoom — found by its kind (tag and
// class: `f-step minus`, `f-chip notes`) and its place among its kind, never
// its words, which change with the level ("More" becomes "Must"). Only when
// that control is gone, or can no longer take the focus (a − with nowhere to
// go is disabled), does the card the zoom stands on take it — Sol, on
// 5af0f3e: a keyboard or VoiceOver user is never moved off the control they
// were on by a friend's poll.
const TABBABLE = 'button, a[href], [tabindex]:not([tabindex="-1"]), .card[data-artist]';
function placeKey(el) {
  const card = el.closest('.card[data-artist]');
  if (card) return `card|${rowKey(card)}`;
  const room = el.closest('.room');
  const day = el.closest('.day-block');
  return [day ? day.dataset.day : '', room ? room.dataset.room : '', room && room.dataset.iso ? room.dataset.iso : '',
    el.tagName, el.classList[0] || '', el.dataset.past || ''].join('|'); // never its words: a count in them is what changes
}
function placesLike(key) {
  const root = $('wall-root');
  const pool = key.startsWith('card|') ? root.querySelectorAll('.card[data-artist]') : root.querySelectorAll(TABBABLE);
  return [...pool].filter((el) => placeKey(el) === key);
}
const zoomControlKey = (el) => `${el.tagName}|${el.className}`;
const zoomControls = (key) => [...document.querySelectorAll('#zoom-layer .zoom-slot.shown ' + TABBABLE)]
  .filter((el) => zoomControlKey(el) === key);
function focusedPlace() {
  let a = document.activeElement;
  let control = null;
  const z = zoomedCard();
  if (a && a.closest && a.closest('#zoom-layer') && z && z.isConnected) {
    const own = a.closest(TABBABLE);
    if (own) {
      const key = zoomControlKey(own);
      control = { key, n: Math.max(0, zoomControls(key).indexOf(own)) };
    }
    a = z;
  }
  if (!a || !a.closest || !$('wall-root').contains(a) || a === $('wall-root')) return null;
  const el = a.closest('.card[data-artist]') || a;
  const key = placeKey(el);
  return { key, n: Math.max(0, placesLike(key).indexOf(el)), control };
}
function refocusPlace(was) {
  if (!was) return;
  const a = document.activeElement;
  if (a && a !== document.body && a.isConnected) return; // it went somewhere real
  const same = placesLike(was.key);
  const el = same[was.n] || same[0];
  if (!el) return;
  if (was.control && zoomedCard() === el) {
    const ctl = zoomControls(was.control.key)[was.control.n];
    if (ctl && !ctl.disabled) {
      focusQuietly(ctl);
      if (document.activeElement === ctl) return;
    }
  }
  focusQuietly(el);
}

// `place` (takeWallPlace, or thinBefore's anchor): the page is held there
// BEFORE a standing zoom is grown again on its fresh card. The other order
// grew it where its card sat for the moment between the repaint and the
// hold: a List row leaving above Robyn put Robyn's zoom one row too high,
// under a hand that never moved, where it closed or snapped back and a click
// meant for its − picked the card (2026-09-29, the CI red on list-view).
function repaintWall({ place = null, byTime = false } = {}) {
  pinsAhead();
  // Rows the person is still on stay through the repaint in a filtered List
  // (a friend's pick arriving on the poll must not pull the row you just
  // un-picked out from under you) — read before the zoom is let go.
  const hold = rowsInHand();
  const focused = focusedPlace();
  // A full repaint replaces every card. A zoom that was standing comes back
  // on the fresh card at once (a crew-mate's pick arriving on the 25 s poll
  // must not eat the card you are resting on); a card that is gone — a
  // filter hid it, a fest switch — takes its zoom with it.
  const keep = zoomSnapshot();
  // Which room the zoom was standing in, read BEFORE the wall is torn down —
  // a combined-day show is one occurrence rendered in two rooms, so the room
  // is what tells its two identical cards apart (wall.js cardFor).
  const keepRoom = keep ? roomOf(zoomedCard()) : null;
  unzoom({ instant: !!keep, why: 'wall repaint' });
  refreshCtx();
  // A season holds the week you are reading when nothing else asked for a
  // place (seasonPlace); a festival's place comes from the caller.
  const seasonAt = place ? null : seasonPlace();
  const fest = state.fest();
  seasonDay = fest && isSeason(fest) ? festivalClock(ctx.now || new Date(), fest.timezone || null).iso : null;
  ctx.holdRows = hold;
  try { renderWall($('wall-root'), ctx); } finally { ctx.holdRows = null; }
  if (hold.size) watchLeftovers(); // what was held leaves once it is let go
  if (place) keepWallPlace(place, { byTime });
  else holdSeasonPlace(seasonAt);
  if (keep) {
    const again = cardFor($('wall-root'), keep.artist, keep.occ, { room: keepRoom });
    if (again) zoomCard(again, keep.artist, ctx, { ...keep, instant: true });
  }
  refocusPlace(focused);
  renderDayNav();
  paintShowMenus();
  prefetchSeasonNeighbours();
  positionNowMarks($('wall-root'), ctx.now || new Date());
  $('notes-count').textContent = String(model.totalNoteCount(state.crewDoc, ctx.fid));
  // A timetable has one true order — a sort control there would be a lie
  // (CORE-5). Searching a scheduled fest sorts chronologically by design. A
  // season is a calendar: its one order is the date's.
  const scheduled = !!(state.fest().days && Object.keys(state.fest().days).length);
  $('sort-control').style.display = scheduled || isSeason(state.fest()) ? 'none' : '';
  updateMigrationBanner();
  updateArchiveNote();
  measureStickyChrome();
  measureFoot(); // Our plan: the shell's padding follows the dock and the peek
  // Once more at the end: a strip above the wall (the archive note, the
  // migration banner) or the chrome just measured can move it. Nothing moved,
  // nothing scrolls; if it did, a standing zoom follows its card as it does
  // any scroll.
  if (place) keepWallPlace(place, { byTime });
}

// The first-wall coach mark (CT-1) lived here until v92: one strip in the
// toolbar, which the day-of open scrolled out of sight before anyone read it
// (design brief §1.6, measured). The welcome card above the dock
// (welcome.js, maybeWelcome) says it instead, where the thumb is.

// An archived fest reads as a memory, not a live plan (ST-5).
//
// The banner is keyed to the fest it was written for. It used to bail out with
// `if (existing) return`, so switching from one archived festival straight to
// another left the PREVIOUS festival's name sitting above the new one's wall —
// the screen calmly saying you were looking at Electric Forest while showing
// you Lollapalooza (finish pass, 2026-07-12).
function updateArchiveNote() {
  if (inSample()) { showSampleStrip(); return; }
  const existing = document.getElementById('archive-note');
  const fest = state.fest();
  if (fest.status !== 'archived') { if (existing) existing.remove(); return; }

  const text = `${fest.name} ${fest.year || ''} already happened — this wall is the memory. Picks still work for the record.`.replace('  ', ' ');
  if (existing) {
    if (existing.dataset.fid !== fest.id) {
      existing.dataset.fid = fest.id;
      existing.textContent = text;
    }
    return;
  }
  const bar = document.createElement('div');
  bar.id = 'archive-note';
  bar.dataset.fid = fest.id;
  bar.style.cssText = 'margin-top: 11px; padding: 9px 13px; border: 1px solid var(--border-card); border-radius: var(--r-row); color: var(--text-secondary); font-size: 12px; font-weight: 600; line-height: 1.45; background: var(--card);';
  bar.textContent = text;
  insertStrip(bar);
}


// The sample crew (/?sample) says what it is at the top of the wall, for good:
// the welcome card said it once, and is gone at the first tap.
function showSampleStrip() {
  if (document.getElementById('sample-strip')) return;
  const bar = document.createElement('div');
  bar.id = 'sample-strip';
  const msg = document.createElement('span');
  msg.textContent = 'A sample: real festival, made-up friends. Nothing you do here is kept.';
  const own = document.createElement('button');
  own.className = 'btn-tonal';
  own.textContent = SAMPLE_WORDS.join;
  own.addEventListener('click', startYourOwn);
  bar.append(msg, own);
  insertStrip(bar);
}
// Out of the sample is a page of its own: this one's storage and server are
// pretend (js/sample.js), and only a real load has the phone's own back.
function startYourOwn() { location.assign('/#new'); }


// Toolbar strips insert in call order (audit 1.4): each lands after the last
// existing strip, so priority order in code IS priority order on screen.
function insertStrip(bar) {
  bar.classList.add('toolbar-strip');
  const strips = document.querySelectorAll('#screen-app .toolbar-strip');
  const anchor = strips.length ? strips[strips.length - 1] : document.querySelector('#screen-app .toolbar');
  anchor.after(bar);
}

// While a legacy crew's server-side migration is pending, picking is gated —
// a persistent banner says so instead of leaving taps mysteriously dead
// (CORE-18). Notes and reading work throughout.
function updateMigrationBanner() {
  const existing = document.getElementById('migration-banner');
  if (!ctx.migrationPending) { if (existing) existing.remove(); return; }
  let bar = existing;
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'migration-banner';
    bar.style.cssText = 'display: flex; align-items: center; gap: 10px; margin-top: 11px; padding: 10px 13px; border: 1px solid rgba(245, 158, 11, .35); border-radius: var(--r-row); background: rgba(245, 158, 11, .08);';
    const msg = document.createElement('span');
    msg.className = 'msg';
    msg.style.cssText = 'flex: 1; color: var(--text-body); font-size: 12px; font-weight: 600; line-height: 1.45;';
    const retry = document.createElement('button');
    retry.className = 'btn-tonal';
    retry.style.cssText = 'font-size: 11.5px; padding: 7px 13px; flex: none;';
    retry.textContent = 'Try now';
    retry.addEventListener('click', async () => {
      retry.disabled = true;
      await sync.requestMigration();
      ctx.migrationPending = model.needsMigration(state.crewDoc);
      retry.disabled = false;
      if (!ctx.migrationPending) { repaintWall(); applyWaitingPick(); }
      else updateMigrationBanner();
    });
    bar.append(msg, retry);
    insertStrip(bar);
  }
  bar.querySelector('.msg').textContent = navigator.onLine
    ? 'Updating this crew to the new pick format — picks unlock in a moment.'
    : 'You’re offline — picks unlock after one online update. Notes and reading work now.';
}

// A new build took over this tab while something was in progress (a note
// half-typed, a sheet open, a card grown). index.html's worker glue reloads by
// itself the moment the page is quiet; until then this strip says so, and it
// stays until the reload — a strip, not a toast, because the next toast of any
// kind cleared the shared slot and left the tab on the old build for good.
function showNewBuildStrip() {
  if (document.getElementById('new-build-strip')) return;
  const bar = document.createElement('div');
  bar.id = 'new-build-strip';
  bar.style.cssText = 'display: flex; align-items: center; gap: 10px; margin-top: 11px; padding: 10px 13px; border: 1px solid var(--border-emphasis); border-radius: var(--r-row); background: var(--card);';
  const msg = document.createElement('span');
  msg.style.cssText = 'flex: 1; color: var(--text-body); font-size: 12px; font-weight: 600; line-height: 1.45;';
  msg.textContent = 'Updated behind the scenes — refresh to run the latest.';
  const refresh = document.createElement('button');
  refresh.className = 'btn-tonal';
  refresh.style.cssText = 'font-size: 11.5px; padding: 7px 13px; flex: none;';
  refresh.textContent = 'Refresh';
  refresh.addEventListener('click', () => { track('new_build', { action: 'strip_tapped' }); location.reload(); });
  bar.append(msg, refresh);
  insertStrip(bar);
  track('new_build', { action: 'strip_shown' });
}

// ---- usage (v108): how the app is used, never what is in it -----------------------
// Every event and value is on errlog.js's allowlist (USAGE); track() drops the
// rest and never throws. These helpers only decide WHICH word to send.
// app_open: a boot's first screen names the path the open took.
let openPending = null; // { pageLoad, warm, offline } from boot() until its first screen
let festViewPending = false; // boot() arms one fest_view; the wall's first paint spends it
let wallFirst = false; // the page's first screen was the wall (first_paint is about that, nothing else)
const OPEN_PATHS = { 'screen-landing': 'landing', 'screen-join': 'join', 'screen-badlink': 'badlink', 'screen-create': 'create' };
function noteOpen(screen) {
  const o = openPending;
  if (!o) return;
  openPending = null;
  if (o.pageLoad) wallFirst = screen === 'screen-app';
  const path = screen === 'screen-app' ? (o.warm ? 'warm' : 'cold')
    : screen === 'screen-error' ? (o.offline ? 'offline' : 'fatal')
      : OPEN_PATHS[screen];
  if (path) track('app_open', { path, page_load: o.pageLoad, build_changed: buildChanged() });
  // How often an OPEN lands on Your festivals (the landing), and with how many crews (the
  // find-your-crew question, 2026-10-01) — never a trip back to it from
  // Settings, Create or an error screen (Copilot's review of v108).
  if (path === 'landing') {
    let crews;
    try { crews = crew.knownCrews().length; } catch { crews = undefined; }
    track('landing_view', { crews, context: standaloneApp() ? 'standalone' : 'browser' });
  }
}
// Did this phone open a different build last time? Read once a page load;
// the store is a convenience, so a blocked one just says no.
let buildChangedMemo = null;
function buildChanged() {
  if (buildChangedMemo !== null) return buildChangedMemo;
  let now = null;
  let last = null;
  try { now = document.querySelector('meta[name="fn-build"]').getAttribute('content'); } catch { now = null; }
  try { last = localStorage.getItem('fn_last_build_v1'); } catch { last = null; }
  try { if (now) localStorage.setItem('fn_last_build_v1', now); } catch { /* a convenience */ }
  buildChangedMemo = !!(now && last && last !== now);
  return buildChangedMemo;
}
// first_paint: the first wall this page painted, once.
let paintedOnce = false;
function noteFirstPaint(warm) {
  if (paintedOnce) return;
  paintedOnce = true;
  // A wall reached from Your festivals, a join or Create is minutes of a person
  // in between, not load time (the Claude review of v108).
  if (!wallFirst) return;
  let nav = null;
  let now;
  try { nav = performance.getEntriesByType('navigation')[0] || null; } catch { nav = null; }
  try { now = performance.now(); } catch { now = undefined; }
  track('first_paint', { ms_to_wall: now, nav_ms: nav ? nav.responseEnd : undefined, path: warm ? 'warm' : 'cold' });
}
function standaloneApp() {
  try { if (window.matchMedia('(display-mode: standalone)').matches) return true; } catch { /* no media queries */ }
  try { return navigator.standalone === true; } catch { return false; }
}
// day_view: a day tab tapped, or the open landing on a day.
function trackDay(day, via) {
  let today = null;
  try { today = festivalClock(new Date(), (state.fest() || {}).timezone || null).iso; } catch { today = null; }
  track('day_view', { via, day_kind: day.dated ? 'dated' : day.grid ? 'grid' : 'stack', is_today: !!today && (day.dates || []).includes(today) });
}
// pick: where the card a pick came from lives.
function surfaceOf(el) {
  try {
    if (!el) return undefined;
    if (el.closest('#zoom-layer')) return 'zoom';
    return el.classList.contains('row') ? 'row' : 'card';
  } catch { return undefined; }
}

// ---- screens ----------------------------------------------------------------------
const SCREENS = ['screen-landing', 'screen-join', 'screen-create', 'screen-app', 'screen-settings', 'screen-badlink', 'screen-error'];
function show(screen) {
  $('screen-boot')?.remove(); // the cold-open loader's job ends with the first screen
  noteOpen(screen);
  if (screen !== 'screen-error') { stopOfflineRetry(); offlineTries = 0; offlineDoc = null; offlineUnshown = null; } // any other screen: past it
  // The Show menu belongs to the wall's screen, and goes with it: left open,
  // it came back up over the wall the next time that screen showed. An open
  // Our plan goes back to its peek the same way.
  if (screen !== 'screen-app') { closeShowMenu({ instant: true }); dropPlan(); }
  for (const id of SCREENS) {
    $(id).style.display = id === screen ? '' : 'none';
  }
  document.body.classList.toggle('no-dock', screen !== 'screen-app'); // a toast has no bar to stand on (v3.css)
}
const anyScreenVisible = () => SCREENS.some((id) => $(id).style.display !== 'none');

// A cold open waits on the network before it knows which screen is right —
// on one bar that is seconds, and every screen starts display:none. The page
// shows the app's loader meanwhile, never black. It arrives after a beat, so a
// quick boot goes straight to its screen without a flash. index.html shows the
// same words while this file is still on its way (#screen-first), and takes
// them down itself, because an older app.js under a new page doesn't know them.
function showBootLoader() {
  const screen = document.createElement('div');
  screen.id = 'screen-boot';
  screen.className = 'entry-screen';
  const col = document.createElement('div');
  col.className = 'center-col';
  col.style.alignItems = 'center';
  col.appendChild(eqLoader('Loading your festivals…'));
  screen.appendChild(col);
  // The page's own first words (index.html #screen-first) are these ones. If
  // they are up already, this takes their place without fading in again.
  const first = $('screen-first');
  const up = !!first && Number(window.getComputedStyle(first).opacity) > 0;
  if (first) first.remove();
  document.body.prepend(screen);
  if (!up && canAnimate(screen, ctx)) {
    screen.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CASCADE_MS, delay: 400, easing: EASE_SURFACE, fill: 'backwards' });
  }
}

// ---- create (spec F2, reshaped 2026-07-14): multi-pick fests, name once ------------

// The shared row (tools.js). This used to be a second hand-built copy, and the
// copy is how Settings ended up showing past festivals at full weight while
// this screen muted them.
function festPickRow(f, { muted = false, onPick }) {
  return festRow(f, { muted, onPick });
}

// Multi-pick (fests × circles × you, decision 2): tap toggles a fest into the
// selection, one button creates a board per fest. "Add all the fests I'm
// going to, then quickly add people to them" — the people step is gone from
// here entirely; people questions live on each fest's + Invite someone.
const createSel = new Set();
function renderCreate() {
  show('screen-create');
  createSel.clear();
  $('create-step-1').style.display = 'flex';
  $('create-step-2').style.display = 'none';
  $('create-status').textContent = '';
  const list = $('create-fests');
  list.textContent = '';
  const goBtn = document.createElement('button');
  goBtn.id = 'create-go-multi';
  goBtn.className = 'btn-tonal';
  goBtn.style.cssText = 'font-size: 15px; padding: 13px 24px; width: 100%;';
  // The list is two screens long on a phone and the button stood after it, so
  // the first tap changed a number nobody could see. With something picked it
  // rides the bottom of the screen; with nothing, it waits at the list's end.
  const foot = document.createElement('div');
  foot.className = 'create-foot';
  foot.appendChild(goBtn);
  const top = () => foot.getBoundingClientRect().top;
  let riding = false;
  const ride = (on) => {
    if (on === riding) return;
    riding = on;
    for (const a of foot.getAnimations?.() || []) a.cancel();
    const from = top();
    foot.classList.toggle('on', on);
    const far = Math.min(Math.abs(from - top()), foot.offsetHeight);
    if (!far || !canAnimate(foot, ctx)) return;
    const away = { transform: `translateY(${far}px)` };
    if (on) { foot.animate([away, { transform: 'none' }], { duration: GROW_MS, easing: EASE_ARRIVE }); return; }
    foot.classList.add('on'); // it leaves from where it stood
    foot.animate([{ transform: 'none' }, away], { duration: OUT_MS, easing: EASE_LEAVE })
      .onfinish = () => foot.classList.remove('on');
  };
  const paintGo = () => {
    const n = createSel.size;
    ride(n > 0);
    // The server rate-limits crew creation at 10/hour per IP — a batch it
    // cannot finish must not start (Codex reshape gate, P2). 8 leaves
    // headroom for singles in the same hour.
    goBtn.disabled = !n || n > 8;
    // Austin alone is not "1 festival" (UX.md §6: a season says its own name).
    const picked = FESTIVAL_INDEX.filter((f) => createSel.has(f.id));
    const onlySeasons = picked.length && picked.every((f) => f.kind === 'season');
    goBtn.textContent = !n ? 'Pick your fests'
      : n > 8 ? '8 at a time is the max'
        : onlySeasons ? `ADD ${picked.length === 1 ? picked[0].name.toUpperCase() : `${n} SEASONS`} →`
          : `ADD ${n} FESTIVAL${n === 1 ? '' : 'S'} →`;
  };
  const pick = (f, rowEl) => {
    if (createSel.has(f.id)) createSel.delete(f.id);
    else createSel.add(f.id);
    rowEl.classList.toggle('sel-fest', createSel.has(f.id));
    paintGo();
  };
  // The upcoming festivals, then the city seasons under their own small head
  // (UX.md §9) — never in the index's order, which is by start date.
  // Of the seasons, only each city's next two show; the rest wait in one
  // "Later seasons" row (Kevin, 2026-09-25), city by city, soonest first. A
  // season whose window is over is a past festival, even before the feed has
  // marked it.
  const { today, lead } = seasonLead(FESTIVAL_INDEX);
  const isPast = (x) => x.status === 'archived' || seasonIsOver(x, today);
  const upcoming = FESTIVAL_INDEX.filter((x) => !isPast(x));
  const seasons = upcoming.filter((x) => x.kind === 'season').sort(seasonOrder(FESTIVAL_INDEX));
  const seasonRow = (f) => { const rowEl = festPickRow(f, { onPick: () => pick(f, rowEl) }); return rowEl; };
  // The festivals whose lineup is not out yet wait in one row of their own,
  // after the ones you can pick artists in today (v123): pickable all the
  // same (notes work before a lineup), each saying when its lineup is due.
  const fests = upcoming.filter((x) => x.kind !== 'season');
  for (const f of fests.filter((x) => !x.waiting)) list.appendChild(seasonRow(f));
  const waiting = fests.filter((x) => x.waiting);
  if (waiting.length) list.appendChild(disclosureFold(`Lineups coming · ${waiting.length}`, (rows) => { for (const f of waiting) rows.appendChild(seasonRow(f)); }));
  if (seasons.length) list.appendChild(seasonsHead());
  for (const f of seasons.filter((x) => lead.has(x.id))) list.appendChild(seasonRow(f));
  const later = seasons.filter((x) => !lead.has(x.id));
  if (later.length) list.appendChild(laterSeasonsFold(later, seasonRow));
  // Past festivals stay reachable (spec F2/F12) but folded: full-size rows
  // gave history the same weight as the fests you'd actually plan — the
  // wrong emphasis on the doorway screen (Kevin note 8).
  const past = FESTIVAL_INDEX.filter(isPast);
  if (past.length) {
    list.appendChild(disclosureFold(`Past festivals · ${past.length}`, (rows) => {
      for (const f of past) {
        const rowEl = festPickRow(f, { muted: true, onPick: () => pick(f, rowEl) });
        rows.appendChild(rowEl);
      }
    }));
  }
  list.appendChild(foot);
  paintGo();
  goBtn.addEventListener('click', () => {
    if (!createSel.size || createInFlight) return;
    // A device that already knows who it is skips the name step forever.
    const p = crew.myPerson();
    if (p && p.name) { batchCreateFlow(p.name); return; }
    createStepName();
  });
}

function chosenFestChip(f) {
  const chip = document.createElement('span');
  chip.style.cssText = `display: inline-flex; align-items: baseline; gap: 6px; border: 1.5px solid rgba(${f.accent || '192, 132, 252'}, .55); border-radius: var(--r-pill); padding: 8px 16px; font-family: var(--font-display); letter-spacing: .04em; font-size: 15px; color: rgb(${f.accent || '237, 234, 244'});`;
  chip.textContent = `${f.name.toUpperCase()} ${f.year || ''}`.trim();
  return chip;
}

// Name step — only ever seen ONCE per device (no person record yet). After
// that, the me link knows who you are and multi-pick goes straight to boards.
function createStepName() {
  $('create-step-1').style.display = 'none';
  $('create-step-2').style.display = 'flex';
  $('create-status').textContent = '';
  const chosen = $('create-chosen');
  chosen.textContent = '';
  for (const fid of createSel) {
    const meta = FESTIVAL_INDEX.find((f) => f.id === fid);
    if (meta) chosen.appendChild(chosenFestChip(meta));
  }
  $('create-name-input').focus();
}

// One board per picked fest, each its own circle of one (decision 2 — a fest
// never lands in an existing circle from here; deliberate multi-fest circles
// use Settings → Your festivals → + Add a festival). Sequential creates so
// a mid-batch failure reports exactly what made it and what didn't.
// Re-entrancy: guarded module-wide — a double-tap must never mint duplicate
// circles (Codex reshape gate, P1). Cross-tab double-creates remain possible
// (no server idempotency key yet) — accepted at this app's scale, the rate
// limiter caps the damage.
let createInFlight = false;
async function batchCreateFlow(myName) {
  if (createInFlight) return;
  const status = $('create-status');
  const problem = nameProblem(myName);
  if (problem) { createStepName(); status.textContent = problem; return; }
  createInFlight = true;
  // Busy (index.html's quiet()): a new build's reload waits for the batch —
  // a reload mid-loop strands boards that exist but never reached this device.
  document.body.dataset.busy = 'create';
  const goBtns = ['create-go-multi', 'create-go-btn'].map((id) => $(id)).filter(Boolean);
  goBtns.forEach((b) => { b.disabled = true; });
  try {
    const fids = [...createSel];
    const made = [];
    let failed = null;
    status.textContent = '';
    status.appendChild(eqLoader('Setting the stage…'));
    // AWAITED, not fire-and-forget: every board must land on the person
    // record before we leave this screen, or a My-link restore can't recover
    // unopened boards (Codex reshape gate, P1). Born linked when possible —
    // the create body carries the pid.
    const person = await crew.ensurePerson(myName);
    for (const fid of fids) {
      const meta = FESTIVAL_INDEX.find((f) => f.id === fid);
      if (!meta) continue;
      try {
        const crewName = crew.crewNameFor(meta);
        const { token, doc } = await crew.createCrew(crewName, myName,
          { colorIndex: 0, ...(person ? { pid: person.id } : {}) }, fid);
        crew.setMe(token, myName);
        crew.rememberCrew(token, crewName);
        saveLS(state.LS.fest(token), fid);
        // Cache the doc so the landing can render this fest's row immediately
        // (the fest-first landing reads cached docs for its pairs).
        saveLS(state.LS.doc(token), JSON.stringify(doc));
        // The stamp returns false on failure rather than throwing — check it,
        // retry once, and never report a board as recovery-linked when it
        // isn't (Codex verify round, high). An unstamped board still lives on
        // this device; the enterApp backfill stamps it on first open — the
        // only true loss window is device-wipe-before-open, and the toast
        // below says so instead of pretending.
        let stamped = false;
        if (person) {
          stamped = await crew.stampPersonCrew(token, myName, crewName)
            || await crew.stampPersonCrew(token, myName, crewName);
        }
        made.push({ token, doc, fid, name: meta.name, stamped });
      } catch (e) {
        failed = { name: meta.name, err: String(e.message || e) };
        break; // stop the batch — the same failure would repeat (rate limit, offline)
      }
    }
    if (!made.length) {
      const raw = failed ? failed.err : 'Nothing was created.';
      status.textContent = /fetch|network|load/i.test(raw) && !/crew|name|festival/i.test(raw)
        ? 'Couldn’t reach the crew service — check your connection and try again.'
        : raw;
      return;
    }
    if (made.length === 1 && !failed) {
      // Single fest keeps today's arc: straight onto the board, share moment
      // up. The board EXISTS by now — an activation failure (fest asset
      // uncached + offline) must not strand the create screen inviting a
      // duplicate retry (Codex reshape gate, P2): fall back to the landing,
      // where the new row already is.
      const { token, doc, fid } = made[0];
      try {
        await enterApp(token, doc, undefined, undefined, { holdOffer: true });
        state.recordInviteFest(fid); // invites resolve on fresh devices (FLOW-1)
        sync.scheduleSync();
        openShareMoment();
        router.push('sheet:share');
        maybeOfferBringPicks(); // waits for the share moment to close — never both at once
      } catch {
        history.replaceState(null, '', '/');
        renderLanding();
        showToast($('toast-root'), 'Board created — it couldn’t open just now, but it’s on your list.', 6000);
      }
      return;
    }
    // Several boards born: land on the festival list where they all are —
    // "add all the fests I'm going to, then quickly add people to them."
    history.replaceState(null, '', '/');
    renderLanding();
    const unstamped = made.filter((m) => !m.stamped).length;
    let note = failed
      ? `${made.length} ready — ${failed.name} didn’t make it (${failed.err}). It’s still in the picker.`
      : `${made.length} festivals ready — tap one and add your people.`;
    if (unstamped) note += ` (${unstamped} not on your My link yet — opening each fixes that.)`;
    showToast($('toast-root'), note, 8000);
  } finally {
    createInFlight = false;
    delete document.body.dataset.busy;
    goBtns.forEach((b) => { b.disabled = false; });
  }
}


// ---- what a link sent from here opens on (v92, SD1) ---------------------------------
// A share link carries the sharer's current view: the rooms this phone is
// showing, as `&show=` beside `g=` (filters.js showOf, crew.js crewLink).
// Everything showing sends no view at all. Whoever receives it gets it once,
// on a phone that has never shown this festival (seedViewOnce) — and every
// place that hands out a link says so in one line, because someone who hid
// Folsom for themselves would otherwise send it hidden without knowing.
// The view rides the same link (Phase 1): `&view=list` when this phone reads
// the wall as a List; Board, the default, sends nothing.
function shareView() {
  // A stand-in's rooms and view are another festival's: a link for the one
  // this phone wants carries none of them (Copilot's review of v107). Nor does
  // the sample's, which is one plain address.
  if (state.isShownForNow() || inSample()) return null;
  const rooms = roomsOnWall();
  const folded = ctx.folded || [];
  const show = isSeason(state.fest()) ? null : showOf(rooms, folded); // a season's locations stay on the phone
  const list = ctx.view === LIST;
  return show || list ? { show, label: show ? showLabel(rooms, folded) : null, list } : null;
}
// Handed to someone, so on the canonical host from any production one
// (crew.js shareLink); the address bar's own link is wallUrl's.
function inviteLink(meName = null) {
  const view = shareView();
  return crew.shareLink(state.getCrewToken(), state.festivalForLinks(), meName, view ? view.show : null, view && view.list ? LIST : null);
}
// The open plan's Share: the same link and view, opening on Our picks for
// the night the words are about (`&plan=<date>`, read once at boot). It says
// no one's name (no `&me=`).
function planLink(night) {
  const view = shareView();
  return crew.shareLink(state.getCrewToken(), state.festivalForLinks(), null, view ? view.show : null, view && view.list ? LIST : null, { plan: night });
}
// "Opens on Portola + Afters, as a list — what you’re showing now." — the
// rooms, the view, or both; nothing when the link opens on everything as a board.
function opensLine() {
  const view = shareView();
  if (!view) return '';
  return view.label ? `Opens on ${view.label}${view.list ? ', as a list' : ''}` : 'Opens as a list';
}
// Under a highlight the plan's link still opens on everyone's picks: a
// highlight is this phone's lens and never rides in a link (it would carry
// names). The foot says so, so the sender is not surprised (rule 10).
function opensForHighlight() {
  const view = shareView();
  return `Opens on everyone’s picks${view && view.label ? ` in ${view.label}` : ''}${view && view.list ? ', as a list' : ''}`;
}
function inviteViewLine() {
  const opens = opensLine();
  return opens ? `${opens} — what you’re showing now.` : '';
}
// Only a member stamps the crew's invite festival: a guest writes nothing
// into the crew until they join (v92). Every door that hands out the crew
// link does it (the invite sheet, the Show menu's row).
function stampInviteFest() {
  // A stand-in shown for this open is never stamped into the crew (v107).
  if (!ctx.meName || state.isShownForNow() || (state.crewDoc.meta || {}).inviteFestId === state.activeFestivalId) return;
  state.recordInviteFest(state.activeFestivalId);
  sync.scheduleSync();
}

// The first-open extras (v92) — the link's view, the welcome — are never
// worth a friend's entry: whatever they throw is recorded and the wall opens
// without them, rather than on boot's fatal screen.
function safely(what, fn) {
  try { return fn(); } catch (e) { record(`first-open:${what}`, e); return null; }
}

// Where a guest lands when neither the link nor the crew names a festival:
// where the crew's picks are, or else any festival the crew already holds.
// Opening a festival the crew does not have records it in the doc
// (state.ensureFestivalState) — a write a guest must never make.
function guestFestOf(doc) {
  const known = FESTIVAL_INDEX.map((f) => f.id);
  return model.busiestFestival(doc, known)
    || Object.keys((doc && doc.festivals) || {}).find((id) => known.includes(id))
    || null;
}

// The other end of a link's view: has this phone shown this festival before —
// any crew it knew, pointed at it? Then its own view of the festival is its
// choice (even "everything", which stores nothing), and a link never moves it.
function festShownBefore(fid) {
  return crew.knownCrews().some((c) => c && c.token && getLS(state.LS.fest(c.token)) === fid);
}

// Seed THIS phone's view from a link's, once per festival: viewer-side by law
// (filters.js — never the crew doc). Each part on its own: the rooms never
// over a fold of its own, never a view that would hide every room, and only
// rooms this festival file knows; the List never over a view of its own, and
// only on a fest that has a clock to list by. One marker records that the
// link was applied (a second link never re-seeds). Returns what it opened on
// — { rooms: 'Folsom' | null, list: bool } — or null when it did nothing.
function seedViewOnce(fid, { show = null, view = null } = {}) {
  if (showSeeded(fid)) return null;
  let rooms = null;
  if (show && !foldIsSet(fid)) {
    const all = roomsOf(state.fest(), ctx);
    const folded = foldFromShow(all, show);
    if (folded) {
      saveFolded(fid, folded);
      rooms = showLabel(all, folded);
    }
  }
  const list = view === LIST && !viewIsSet(fid) && listOffered(state.fest());
  if (list) saveView(fid, LIST);
  if (!rooms && !list) return null;
  rememberShowSeeded(fid);
  return { rooms, list };
}

// ---- import from a festival app's schedule export (2026-09-26) ----------------------
// A pick a Settings tool makes — Bulk paste, the schedule import — goes the
// way a tap's does: the same migration gate (nothing counts while a legacy
// crew is being updated, and the tool says so), the same pending write and
// local mirror. The caller schedules the sync once, after its whole batch.
function recordToolPick(artist, person, level) {
  if (ctx.migrationPending) return false; // same gate as handleTap
  state.recordSelection(artist, person, level);
  applyLocalPick(artist, person, level);
  return true;
}

// The sheet (js/v3/import.js) reads the images, lands the levels, and hands
// back only the picks the person chose, for them alone. Once they are added:
// one sync, then the wall — every layer down at once (history.go through
// the router's own stack, so Back never lands on a dead Settings) — and a
// line saying what happened. False when there is nothing to open (a guest,
// a festival with no lineup yet).
function openImport() {
  refreshCtx();
  const fest = state.fest();
  const token = state.getCrewToken();
  if (!ctx.meName || !token || !fest || !(fest.artists || []).length) return false;
  const me = ctx.meName;
  const fid = ctx.fid;
  openImportSheet({
    ctx, fest, token, me,
    // Only ever the person importing, and only on the festival it opened on.
    record: (name, level) => (state.getCrewToken() === token && state.activeFestivalId === fid && ctx.fid === fid && ctx.meName === me
      ? recordToolPick(name, me, level) : false),
    close: () => { if (!router.requestClose()) closeSheet(); },
    done: (n, { stay = false, first = null, added = null } = {}) => {
      sync.scheduleSync();
      refreshCtx();
      if (stay) { repaintWall(); return; }
      // The picks are the point, so the wall opens on the first one added
      // (a closed Settings otherwise leaves the wall at its top — true of
      // every Settings close today, noted in IMPORT-BUILD.md).
      const land = () => landOnPicks(added && added.length ? added : [first]);
      const depth = router.depth();
      if (depth > 0) {
        // The browser restores the wall entry's own scroll just AFTER
        // popstate (a scroll to its top, measured 2026-09-26), undoing a
        // scroll made in the handler. So the landing rides that restoring
        // scroll event — it runs before the frame paints, so the top of the
        // wall is never shown — with a timer behind it for an engine that
        // restores nothing.
        // One landing, never two (a second would yank someone already
        // scrolling), and a listener that outlives a traversal that never
        // came is dropped rather than left for some later Back.
        let timer = 0;
        const once = () => { clearTimeout(timer); land(); };
        const onPop = () => {
          clearTimeout(forget);
          window.addEventListener('scroll', once, { once: true, passive: true });
          timer = setTimeout(() => { window.removeEventListener('scroll', once); land(); }, 350);
        };
        const forget = setTimeout(() => window.removeEventListener('popstate', onPop), 1500);
        window.addEventListener('popstate', onPop, { once: true });
        history.go(-depth);
      } else { closeSheet(); if ($('screen-settings').style.display !== 'none') closeSettings(); else repaintWall(); land(); }
      showToast($('toast-root'), `Added ${n} pick${n === 1 ? '' : 's'} from your ${fest.name} schedule.`, 5000);
    },
  });
  return true;
}

// ---- the Invite sheet (2026-09-26) ----------------------------------------------------
// ONE sheet, wherever someone is invited — + Invite someone in the people
// menu, the laptop's people row and Settings, and the moment a crew is made.
// Kevin's order (LEDGER call 8): the crew link FIRST (Copy / Share), then a
// name (their own link, as the add-someone sheet always gave), then the
// people from your other fests. It replaced two sheets that said the same
// thing twice: the share moment ("ONE LINK MAKES IT A CREW", after create)
// and add-someone ("INVITE SOMEONE").
//
// Two steps since 2026-10-03 (Kevin: "change the 'pick for a friend' section
// to be a bit cleaner and more subtle since this shelf is so busy now… And
// then the next step shows our people / add name shelf"): the link's step is
// the line, the QR, the link and Share, with ONE quiet row under them for a
// member; the row moves the same sheet to the friend step — the crew already
// in, the name field, your other fests. A step, not a layer: no history
// entry, so Back, Escape, the ✕ and the dimmed wall close the whole sheet as
// they always did (AGENTS.md, "Browser history is shared state"), and the
// step's own ‹ goes back to the link.
//
// The link is VISIBLE — share sheets fail silently, a printed URL never does
// (FLOW-12). `moment`: opened by the making of a crew, the sheet keeps that
// moment's title and its "Later". A guest (Settings can open the link) sees
// the link only: a guest writes nothing into the crew until it joins (v92) —
// no name to add, no invite-festival stamp. openShareMoment / openAddMember
// stay the router's and Settings' two names for it.
function openShareMoment() { openInvite({ moment: true }); }
function openAddMember() { openInvite(); }

// The words (copy pass 2026-09-26, Kevin: "Sometimes picking as someone is a
// stop gap but an end state… a note for us that they're going there"). Adding
// someone by name is a whole thing on its own — a friend the crew picks for,
// who may never open the app — not a waiting room until they join, so the
// section is a peer of the link ("Invite someone… or add a friend"), and
// their link is an "if ever", said where the link is. The title stays the
// door's name (+ Invite someone, Kevin's word over "Add", v93).
const INVITE_WORDS = {
  title: 'INVITE SOMEONE',
  momentTitle: 'ONE LINK MAKES IT A CREW',
  opens: (crewName) => `Opens straight into ${crewName}. No accounts needed.`,
  share: 'Share the link',
  // Picking for a friend (Kevin, 2026-10-03: "pick for your friend (they can
  // join anytime later) << probs tighter copy"): the row's two lines are new;
  // the step it opens keeps the words the section always had (Kevin, same
  // day: "I didn't think we'd change the copy on the pick a person or add
  // name shelf") — only its "Or" went, with the link it followed.
  friend: 'Pick for a friend',
  friendSub: 'They can join anytime',
  friendTitle: 'ADD A FRIEND',
  friendLine: 'You pick for them; the crew sees where they’re going.',
  inCrew: 'Already in',
  back: 'Back to the crew link',
  adding: (who) => `Adding ${who}…`,
  field: 'Their name',
  others: 'From your other fests',
  // Settings → Crew says the same sentence for a friend with no link opened
  // yet (tests/share-copy.test.mjs holds the two together).
  claim: (who) => `If ${who} ever wants to pick, send this link. Opening it makes the picks theirs.`,
  notYet: (who) => `The crew sees ${who} once this phone is online again.`,
  // The QR (find your crew, slice 1): what scanning it does, said plainly —
  // the link is the crew's whole credential, and so is a photo of the QR.
  qrAlt: 'QR code for the crew link',
  qrCaption: 'Point a phone camera here to join. Anyone who scans it is in.',
};

function inviteLinkRow(link, label) {
  const row = document.createElement('div');
  row.className = 'inv-link';
  const box = document.createElement('input');
  box.readOnly = true;
  box.value = link;
  box.setAttribute('aria-label', label);
  box.addEventListener('focus', () => box.select());
  const copy = document.createElement('button');
  copy.className = 'btn-tonal inv-copy';
  copy.textContent = 'Copy';
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link); copy.textContent = 'Copied ✓'; setTimeout(() => { copy.textContent = 'Copy'; }, 1800); }
    catch { box.select(); }
  });
  row.append(box, copy);
  return row;
}
// The crew link as a QR, on top of the box that prints it (find your crew,
// slice 1 — Kevin, 2026-10-02: "just use the existing path of inviting
// people… and just put on top of it a QR code and people can take a
// screenshot or whatever"). It draws exactly the link in the box, so the
// sheet carries one link whichever way it leaves: a camera, Copy, Share.
// Never a personal (&me=) link — a QR of Drew's tells whoever scans it "this
// is yours" — so the IS IN state has none; Drew scans the crew's and taps his
// own name. No Save button: a long-press on the image (Save to Photos), a
// right-click, or a screenshot keeps it, and a button would push the friend
// row further below the sheet's fold.
//
// The QR is the app's own card (v112, qr.js): the hero's aura around a
// light panel that holds the code in a deep brand ink. The tile is square
// from the sheet's first frame, so nothing under it moves when the card
// lands; until then it is a soft, still version of the card with an empty
// window (v3.css). The module is warmed after the wall paints (warmQr), so
// the QR is almost always drawn at once; one drawn late crossfades in,
// opacity only (the tokens' kill rules make it instant under Low power and
// Reduce Motion). It is drawn to the room its tile really has on this
// screen, and shown at its own pixels in the middle of it (qr.js qrPng):
// whole device pixels a module, never a bitmap stretched to fill the tile —
// sized by its width alone, its height following from the image's own
// ratio (a taller card, with slice 3's code line, needs nothing new here).
// A QR that cannot be drawn, or has not come by its deadline, takes its tile
// with it and the link stands alone, as it always did; a failure's record
// says so in the error's own words, never with the link in them.
const QR_ROOM_PX = 208; // the room at its widest — the whole 208px tile — where the page cannot be measured
// The room the tile gives the image, in CSS px, measured on the page: the
// tile is min(208px, 54vw), smaller on shorter screens (v3.css), and an
// <img> not yet drawn fills its room's width exactly. A computed width,
// never a bounding box: the sheet's way in scales it.
function qrRoom(img) {
  try {
    const v = window.getComputedStyle(img).width; // a used length on a page; '100%' or '' off one
    const w = /px$/.test(v) ? parseFloat(v) : 0;
    if (w > 0) return w;
  } catch { /* not on a page */ }
  return QR_ROOM_PX;
}
let qrModule = null;
let qrLoading = null;
// js/v3/qr.js, only ever through import(): its vendored encoder is the one
// file here an old engine might not parse, and that must cost the sheet its
// QR, never the app its boot (a static import would put it in app.js's graph).
function loadQr() {
  if (qrModule) return Promise.resolve(qrModule);
  if (!qrLoading) {
    qrLoading = import('./qr.js').then((m) => { qrModule = m; return m; }, (e) => { qrLoading = null; throw e; });
  }
  return qrLoading;
}
// After the wall paints, when the phone is idle: a sheet opened later finds
// the encoder loaded. A failure here is the sheet's to report, if it opens.
function warmQr() {
  if (qrModule || qrLoading) return;
  const go = () => { loadQr().catch(() => {}); };
  try { if (typeof window.requestIdleCallback === 'function') { window.requestIdleCallback(go, { timeout: 4000 }); return; } } catch { /* no idle callbacks */ }
  setTimeout(go, 1500);
}
// A module this late is not coming soon (the festival files' own budget):
// the tile folds away and the link stands alone. A slow one may still land
// for the next sheet; a request that fails at last is recorded then. A
// FAILED import is not retried on this page — engines keep a failed module
// in the page's module map, so later sheets fail at once and show the link
// alone until the app next loads (the review of 116ab8e).
const QR_WAIT_MS = 4000;
const QR_FOLD_MS = 260; // the tile's way out: it fades, then its room closes
// The words the saved card carries (qr.js qrSaveCard): the crew's name, and
// the short name and year of the fest the link opens — the header's own
// words. Never the link, which is the crew's credential.
function saveCardWords() {
  const fid = state.festivalForLinks();
  const f = (fid && (FESTIVAL_INDEX.find((x) => x.id === fid) || state.FESTIVALS[fid])) || state.fest() || {};
  return { crew: state.crewName(), fest: f.name || '', year: f.year || '' };
}
// After the sheet's card is in and the phone is idle: the card a long-press
// keeps. It lies under the card on screen, its own size scaled to the same
// box (never seen — the screen's card covers it), and the screen's card lets
// a press through to it (.keep, v3.css), so Save to Photos, a right-click's
// Save Image and Copy Image all take the card made for keeping. Until it is
// in, they take the screen's card, as before; if it cannot be drawn, they
// still do, and the failure is recorded in its own words, never the link's.
const KEEP_IDLE_MS = 1200;
function offerKeep(fig, tile, img, link, words, isGone) {
  const go = () => {
    if (isGone() || !fig.isConnected || !qrModule || typeof qrModule.qrSaveCard !== 'function') return;
    qrModule.qrSaveCard(link, words).then(({ src }) => {
      if (isGone() || !fig.isConnected) return;
      const keep = document.createElement('img');
      keep.className = 'inv-qr-keep';
      keep.alt = '';
      keep.setAttribute('aria-hidden', 'true');
      keep.style.width = img.style.width;
      keep.style.height = img.style.width;
      keep.addEventListener('load', () => { if (!isGone()) fig.classList.add('keep'); }, { once: true });
      keep.addEventListener('error', () => keep.remove(), { once: true });
      keep.src = src;
      tile.appendChild(keep); // after the card on screen, so the first image is still the one shown; the z-order puts it under
    }, (e) => record('invite:qr-keep', e));
  };
  try { if (typeof window.requestIdleCallback === 'function') { window.requestIdleCallback(go, { timeout: KEEP_IDLE_MS }); return; } } catch { /* no idle callbacks */ }
  setTimeout(go, 300);
}
function inviteQr(link, words) {
  // A plain box, not a <figure>: a figure takes its name from its caption,
  // and a screen reader heard the caption twice (the review of 1b80842). The
  // image's alt says what it is; the caption says what scanning it does.
  const fig = document.createElement('div');
  fig.className = 'inv-qr';
  const tile = document.createElement('div');
  tile.className = 'inv-qr-tile';
  const img = document.createElement('img');
  img.alt = INVITE_WORDS.qrAlt;
  tile.appendChild(img);
  const caption = document.createElement('div');
  caption.className = 'inv-qr-cap';
  caption.textContent = INVITE_WORDS.qrCaption;
  fig.append(tile, caption);
  // Until the image is in (`.in`), the tile is a soft, still card with an
  // empty window that holds the room and promises nothing: no modules, no
  // white square, no "point a phone camera here" over an empty one (v3.css).
  let gone = false;
  let said = false;
  let seen = false; // painted at least once: from then on it leaves by folding away
  let deadline = null;
  try { window.requestAnimationFrame(() => { seen = true; }); } catch { /* no frames here: never seen */ }
  const report = (e) => { if (!said) { said = true; record('invite:qr', e); } };
  // Out of the sheet: at once where nobody has seen it, or motion is off;
  // otherwise it fades, then its room closes, gap and all, so the link
  // travels up into its place — it went in one frame before, 230px (the
  // walk of 1b80842).
  const leave = () => {
    if (gone) return;
    gone = true;
    clearTimeout(deadline);
    if (!seen || !fig.isConnected || !canAnimate(fig, ctx)) { fig.remove(); return; }
    let gap = 12; // the sheet's own gap (v3.css .sheet)
    try { gap = parseFloat(window.getComputedStyle(fig.parentNode).rowGap) || 0; } catch { /* keep 12 */ }
    const h = fig.offsetHeight; // laid out, not scaled
    fig.style.overflow = 'hidden';
    let a;
    try {
      a = fig.animate([
        { opacity: 1, height: `${h}px`, marginBottom: '0px' },
        { opacity: 0, height: `${h}px`, marginBottom: '0px', offset: 0.35 },
        { opacity: 0, height: '0px', marginBottom: `${-gap}px` },
      ], { duration: QR_FOLD_MS, easing: EASE_SURFACE, fill: 'forwards' });
    } catch { fig.remove(); return; } // an engine that refuses the fold still loses the tile
    const done = () => fig.remove();
    a.onfinish = done;
    a.oncancel = done;
    setTimeout(done, QR_FOLD_MS * 3 + 50); // a backgrounded tab must not hang it
  };
  const fail = (e) => { report(e); leave(); };
  img.addEventListener('load', () => {
    if (gone) return;
    clearTimeout(deadline);
    fig.classList.add('in');
    offerKeep(fig, tile, img, link, words, () => gone);
  }, { once: true });
  img.addEventListener('error', () => fail(new Error('qr: the image did not load')), { once: true });
  const draw = (qr) => {
    const { src, cssPx } = qr.qrPng(link, qrRoom(img));
    img.style.width = `${cssPx}px`;
    img.src = src;
  };
  deadline = setTimeout(leave, QR_WAIT_MS); // slow is not an error: nothing recorded
  if (qrModule) {
    // Drawn the moment the sheet is on the page, so its tile can be measured:
    // openInvite puts it there before this microtask runs, and the browser
    // paints no frame in between. A failure takes the figure away before
    // anyone has seen it. (A resolved promise's job, not queueMicrotask,
    // which an old engine lacks: the same microtask queue either way.)
    Promise.resolve().then(() => {
      if (gone) return;
      try { draw(qrModule); } catch (e) { fail(e); }
    });
    return fig;
  }
  loadQr().then((qr) => { if (!gone) draw(qr); }).catch(fail);
  return fig;
}
function sheetDismiss(word) {
  const b = document.createElement('button');
  b.className = 'btn-ghost inv-done';
  b.textContent = word;
  b.addEventListener('click', () => { if (!router.requestClose()) closeSheet(); });
  return b;
}

// ---- one sheet, two steps (the Invite sheet's link and its friend step, 2026-10-03) ----
// A step change is a small event (AGENTS.md, "How this app moves"): the step
// that leaves stays where it stands, lifted out of the sheet's flow, and
// travels a little toward where it is going as it fades — quick and plain;
// the step that arrives comes in from the other side, its parts a beat
// apart, on the arrival curve; the sheet's height travels from the one to
// the other. The title crosses the same way, and the ‹ arrives or leaves
// with the friend step. Transforms and opacity, and the sheet's own height
// (a fixed sheet: nothing behind it lays out again). Instant under Low Power
// and Reduce Motion, and wherever an engine refuses the motion. Nothing here
// touches history: a step is not a layer.
const STEP_SHIFT = 24; // px a step travels sideways on its way out or in
// A double tap's second half lands on the step that just arrived — at 390
// the friend step's "+ Drew" sits where the row's words were, and a bounced
// thumb added Drew to the crew (the walk of this build, 2026-10-03). So the
// arriving step takes no taps while it moves (.stepping) nor for this long
// after the swap, motion or none (.settling, v3.css).
const STEP_SETTLE_MS = 350;
// `backAfter`: whether the ‹ stands once the step has changed (the friend
// step's, by default; the add's answer has no step to go back to). `text`
// is the new title, or its parts (a name and a phrase kept whole, F5 of the
// review of v112). `drop`: the leaving step is taken off the page once it
// has gone — the add's answer is where the sheet ends.
function stepSwapper(sheet, title, back) {
  let flight = null; // the swap still moving: land() puts it at rest at once
  let settled = 0;
  const swap = ({ from, to, forward, scrollTo = 0, text, backAfter = forward, drop = false }) => {
    if (flight) flight.land();
    from.classList.remove('settling');
    to.classList.add('settling');
    clearTimeout(settled);
    settled = setTimeout(() => to.classList.remove('settling'), STEP_SETTLE_MS);
    const began = performance.now(); // the page's own clock, never the festival's (a pinned Date)
    const backWas = !back.hidden;
    const backArrives = backAfter && !backWas;
    const leaving = backWas && !backAfter ? [from, back] : [from]; // the ‹ leaves with the step it belongs to
    const say = () => title.replaceChildren(...(Array.isArray(text) ? text : [text]));
    const gone = (n) => { if (drop && n === from) n.remove(); };
    const still = () => {
      for (const n of leaving) { n.hidden = true; gone(n); }
      to.hidden = false;
      back.hidden = !backAfter;
      say();
      sheet.scrollTop = scrollTo;
    };
    if (!sheet.isConnected || !canAnimate(sheet, ctx)) { still(); return; }
    // Every read before a single write: the sheet's height, and where each
    // leaving part stands on the screen (offsets are the sheet's: it is
    // fixed, so it is their containing block; transforms do not move them).
    const cs = window.getComputedStyle(sheet);
    const h0 = parseFloat(cs.height);
    const spot = (n) => ({ top: n.offsetTop - sheet.scrollTop, left: n.offsetLeft, width: n.offsetWidth });
    const spots = leaving.map(spot);
    const titleSpot = spot(title);
    const ghost = title.cloneNode(true); // the old title, crossing out while the new one comes in
    ghost.setAttribute('aria-hidden', 'true');
    const parked = [...leaving, ghost];
    const moving = [];
    let landed = false;
    // At rest: the leaving parts hidden and put back in the flow, the ghost
    // gone. Brought early (a second swap, an add's answer), whatever is
    // still moving stops where it would have ended. Come to rest on its own,
    // past the double tap's window, the new step takes taps at once — never
    // left waiting on a timer a busy phone runs late (the add's answer once
    // stood untappable after its motion had ended).
    const land = (early = true) => {
      if (landed) return;
      landed = true;
      if (flight === me) flight = null;
      clearTimeout(timer);
      if (!early && performance.now() - began >= STEP_SETTLE_MS) to.classList.remove('settling');
      for (const a of moving) { try { a.cancel(); } catch { /* finished */ } }
      ghost.remove();
      for (const n of leaving) {
        n.hidden = true;
        n.inert = false;
        n.removeAttribute('aria-hidden');
        for (const k of ['position', 'top', 'left', 'width', 'margin', 'pointerEvents']) n.style[k] = '';
        gone(n);
      }
      sheet.classList.remove('stepping');
    };
    const me = { land: () => land(true) };
    flight = me;
    const timer = setTimeout(() => land(false), GROW_MS * 3 + 50); // a backgrounded tab must not hang it
    // The writes. The leaving parts are lifted where they stood; the new
    // step takes the flow, at its own scroll (the friend step's top; the
    // link's step where it was left).
    sheet.classList.add('stepping');
    for (const n of leaving) {
      n.inert = true; // on its way out it is no longer a control
      n.setAttribute('aria-hidden', 'true');
      Object.assign(n.style, { position: 'absolute', margin: '0', pointerEvents: 'none' });
    }
    Object.assign(ghost.style, { position: 'absolute', margin: '0', pointerEvents: 'none', whiteSpace: 'nowrap' });
    sheet.appendChild(ghost);
    to.hidden = false;
    if (backArrives) back.hidden = false; // one leaving is lifted with its step and hidden when it lands
    say();
    sheet.scrollTop = scrollTo;
    [...leaving, ghost].forEach((n, i) => {
      const at = n === ghost ? titleSpot : spots[i];
      Object.assign(n.style, { top: `${at.top + sheet.scrollTop}px`, left: `${at.left}px`, width: `${at.width}px` });
    });
    const h1 = parseFloat(window.getComputedStyle(sheet).height);
    const dir = forward ? 1 : -1;
    try {
      if (Math.abs(h1 - h0) >= 1) {
        moving.push(sheet.animate([{ height: `${h0}px` }, { height: `${h1}px` }], { duration: GROW_MS, easing: EASE_SURFACE }));
      }
      for (const n of parked) {
        moving.push(n.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-dir * STEP_SHIFT}px)` }], { duration: OUT_MS, easing: EASE_LEAVE, fill: 'forwards' }));
      }
      // The arrivals, once the leaving step has gone (two steps' words
      // crossing read as a smear on the walk, 2026-10-03): the title (and
      // the ‹, coming in with its step) first, then the step's parts, a beat
      // apart.
      const arriving = [[title, backArrives ? back : null], ...[...to.children].filter((n) => !n.hidden).map((n) => [n])];
      arriving.forEach((group, i) => {
        for (const n of group.filter(Boolean)) {
          moving.push(n.animate([{ opacity: 0, transform: `translateX(${dir * STEP_SHIFT}px)` }, { opacity: 1, transform: 'none' }],
            { duration: CASCADE_MS, delay: OUT_MS + i * STAGGER_MS, easing: EASE_ARRIVE, fill: 'backwards' }));
        }
      });
    } catch { land(true); return; } // an engine that refuses the motion still lands the step
    // At rest once everything has: the height travelled, the leaving parts
    // gone, the last arrival in. Until then the sheet holds its scroll on
    // both axes (.stepping): an arrival on its way in from the side would
    // otherwise lend the sheet a sideways scroll for a moment.
    Promise.all(moving.map((a) => a.finished)).then(() => land(false), () => land(false));
  };
  swap.land = () => { if (flight) flight.land(); };
  return swap;
}

function openInvite({ moment = false } = {}) {
  rememberOpener();
  closeSheet();
  const member = !!ctx.meName;
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.id = 'sheet-backdrop';
  backdrop.addEventListener('click', () => { if (!router.requestClose()) closeSheet(); });
  const sheet = document.createElement('div');
  sheet.className = 'sheet invite-sheet';
  sheet.id = 'artist-sheet'; // closeSheet + the router's sheet kind own this id
  // The shared chrome from notes.js — the title and a real ✕ (no grabber
  // since 2026-09-26: the ✕, Escape, Back and the dimmed wall close it).
  const linkTitle = moment ? INVITE_WORDS.momentTitle : INVITE_WORDS.title;
  const head = sheetChrome(sheet, linkTitle);

  // 1. The crew link: anyone who opens it is in.
  const linkStep = document.createElement('div');
  linkStep.className = 'inv-step inv-link-step'; // two columns on a phone on its side (v3.css)
  const sub = document.createElement('div');
  sub.className = 'inv-sub';
  sub.textContent = INVITE_WORDS.opens(state.crewName());
  const viewLine = inviteViewLine();
  if (viewLine) sub.append(document.createElement('br'), viewLine);
  const link = inviteLink();
  stampInviteFest();
  const actions = document.createElement('div');
  actions.className = 'inv-actions';
  if (navigator.share) {
    const shareBtn = document.createElement('button');
    shareBtn.className = 'btn-tonal inv-share';
    shareBtn.textContent = INVITE_WORDS.share;
    shareBtn.addEventListener('click', async () => {
      track('share', { kind: 'invite' });
      try { await navigator.share({ title: 'Festival Navigator', text: crew.inviteText(state.festivalNameForLinks()), url: link }); }
      catch { /* dismissed — the visible link is the fallback */ }
    });
    actions.appendChild(shareBtn);
  }
  actions.appendChild(sheetDismiss(moment ? 'Later' : 'Done'));
  linkStep.append(sub, inviteQr(link, saveCardWords()), inviteLinkRow(link, 'Crew invite link'), actions);
  sheet.append(linkStep); // chrome (title + ✕) is already on
  dialogize(sheet, moment ? 'Share your crew link' : 'Invite someone to the crew');
  document.body.append(backdrop, sheet);
  if (!member) return;
  // The friend step's field takes the keys: the sheet stands on them, and
  // closeSheet's way out ends the ride before the sheet leaves (notes.js).
  rideSheetKeys(sheet);

  // 2. Pick for a friend — one who may never open the app (Kevin's Folsom
  // friends: "just a note for us that they're going there"), a shared phone,
  // a friend not on their phone. ONE quiet row under the link: a hairline
  // box, its words and a chevron, never a tonal pill beside Share. A button,
  // so the 44px floor comes with it.
  const friendRow = document.createElement('button');
  friendRow.type = 'button';
  friendRow.className = 'inv-friend';
  const friendText = document.createElement('span');
  friendText.className = 'inv-friend-text';
  const friendName = document.createElement('span');
  friendName.className = 'inv-friend-name';
  friendName.textContent = INVITE_WORDS.friend;
  const friendSub = document.createElement('span');
  friendSub.className = 'inv-friend-sub';
  friendSub.textContent = INVITE_WORDS.friendSub;
  friendText.append(friendName, ' ', friendSub); // the space: one name read aloud, never "friendThey"
  const chev = document.createElement('span');
  chev.className = 'inv-friend-chev';
  chev.setAttribute('aria-hidden', 'true');
  chev.textContent = '›';
  friendRow.append(friendText, chev);
  linkStep.appendChild(friendRow);

  // Its step: what it does, who is already in, a name, your other fests.
  // Complete as it stands. Server-first like the join screen (FLOW-5), so
  // the people cap answers here; offline falls back to the local doc + sync.
  // Success mints the per-person claim link (&me=), for if they ever want
  // it: opening it lands them on their circle with every pick already
  // theirs. The name field takes the focus when the step opens — it is what
  // the step is for — and never on the link's step, where the keys would
  // cover the link.
  const token = state.getCrewToken();
  const friendStep = document.createElement('div');
  friendStep.className = 'inv-step';
  friendStep.hidden = true;
  const line = document.createElement('div');
  line.className = 'inv-sub';
  line.textContent = INVITE_WORDS.friendLine;
  // Our people, read-only, in their own colours — Settings' roster chip
  // (settings.js) — so you see who is in before you type a name.
  const ours = document.createElement('div');
  ours.className = 'inv-group';
  const oursLabel = document.createElement('div');
  oursLabel.className = 'micro-label';
  oursLabel.textContent = INVITE_WORDS.inCrew;
  const people = document.createElement('div');
  people.className = 'inv-people';
  for (const [name, p] of state.activePeople()) {
    const chip = document.createElement('span');
    chip.className = `person-chip static${name === ctx.meName ? ' you' : ''}`;
    chip.textContent = name;
    const ci = colorIndexOf(name, p);
    chip.style.background = hslOf(ci, 0.5);
    chip.style.border = `1px solid ${strokeOf(ci, name === ctx.meName)}`;
    people.appendChild(chip);
  }
  ours.append(oursLabel, people);
  const row = document.createElement('div');
  row.className = 'inv-name';
  const input = document.createElement('input');
  input.maxLength = 24;
  input.placeholder = INVITE_WORDS.field;
  input.setAttribute('aria-label', INVITE_WORDS.field);
  input.autocomplete = 'off';
  input.setAttribute('autocapitalize', 'words');
  input.setAttribute('enterkeyhint', 'done');
  const addBtn = document.createElement('button');
  addBtn.className = 'btn-tonal inv-add';
  // Its word keeps its width while the bars stand in for it (setWaiting).
  const addWord = document.createElement('span');
  addWord.className = 'inv-add-word';
  addWord.textContent = 'Add';
  addBtn.appendChild(addWord);
  row.append(input, addBtn);
  const status = document.createElement('div');
  status.className = 'inv-status';
  status.setAttribute('aria-live', 'polite');
  friendStep.append(line, ours, row, status);
  // 3. Recurring humans, one tap (fests × circles × you, decision 4): the
  // people from your OTHER fests — Drew doesn't get retyped a third time.
  const others = model.otherFestPeople(
    state.getCrewToken(), crew.knownCrews(), state.cachedDoc, state.people(), ctx.meName,
  );
  if (others.length) {
    const pickWrap = document.createElement('div');
    pickWrap.className = 'inv-group';
    const pickLabel = document.createElement('div');
    pickLabel.className = 'micro-label';
    pickLabel.textContent = INVITE_WORDS.others;
    const chips = document.createElement('div');
    chips.className = 'inv-others';
    for (const { name } of others.slice(0, 12)) {
      const chip = document.createElement('button');
      chip.className = 'btn-tonal';
      chip.textContent = `+ ${name}`;
      chip.addEventListener('click', () => { if (waiting) return; input.value = name; doAdd(); });
      chips.appendChild(chip);
    }
    pickWrap.append(pickLabel, chips);
    friendStep.appendChild(pickWrap);
  }
  sheet.appendChild(friendStep);

  // Between the steps: the row in, the ‹ (before the title, as Settings'
  // is) back out — no history entry either way.
  const title = head.querySelector('.sheet-title');
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'sheet-back';
  back.setAttribute('aria-label', INVITE_WORDS.back);
  back.textContent = '‹';
  back.hidden = true;
  head.insertBefore(back, title);
  const swap = stepSwapper(sheet, title, back);
  let linkScroll = 0; // where the link's step was scrolled when it was left
  friendRow.addEventListener('click', () => {
    if (!friendStep.hidden) return;
    linkScroll = sheet.scrollTop;
    swap({ from: linkStep, to: friendStep, forward: true, text: INVITE_WORDS.friendTitle });
    // In the tap itself: a phone raises its keys for a focus a gesture
    // made, never for a later one.
    input.focus({ preventScroll: true });
  });
  back.addEventListener('click', () => {
    if (friendStep.hidden) return;
    swap({ from: friendStep, to: linkStep, forward: false, scrollTo: linkScroll, text: linkTitle });
    friendRow.focus({ preventScroll: true });
  });

  // The add's answer is the sheet's last step (the review of v112: it
  // emptied the sheet and rebuilt it, so the friend step vanished in place
  // and IS IN popped in, 126px in one frame). Whichever step is up leaves for
  // it — the friend step, or the link's on a sheet reopened while the add was
  // out — the way the ‹ and the row move the sheet; the step hidden behind it
  // goes at once, and the one that leaves goes once it has. The head stays:
  // its title crosses to IS IN, the ✕ stays, the ‹ leaves with its step.
  const succeed = (canonical, offline = false) => {
    swap.land(); // a step still moving comes to rest before the answer travels in
    const from = friendStep.hidden ? linkStep : friendStep;
    for (const st of [linkStep, friendStep]) if (st !== from) st.remove();
    const doneStep = document.createElement('div');
    doneStep.className = 'inv-step';
    doneStep.hidden = true;
    const explain = document.createElement('div');
    explain.className = 'inv-sub';
    // Done as it stands: the link is for if they ever want to pick. Kept on
    // this phone for now (offline, or Stay offline): the crew hears of them
    // when the phone sends again, and the line says so first.
    explain.textContent = offline
      ? `${INVITE_WORDS.notYet(canonical)} ${INVITE_WORDS.claim(canonical)}`
      : INVITE_WORDS.claim(canonical);
    const theirs = inviteLink(canonical); // a personal link carries the sharer's view too (v92)
    const done = document.createElement('div');
    done.className = 'inv-actions';
    if (navigator.share) {
      const shareBtn = document.createElement('button');
      shareBtn.className = 'btn-tonal inv-share';
      shareBtn.textContent = `Share ${canonical}’s link`;
      shareBtn.addEventListener('click', async () => {
        track('share', { kind: 'member_link' });
        try { await navigator.share({ title: 'Festival Navigator', url: theirs }); }
        catch { /* dismissed — the visible link is the fallback */ }
      });
      done.appendChild(shareBtn);
    }
    done.appendChild(sheetDismiss('Done'));
    doneStep.append(explain, inviteLinkRow(theirs, `${canonical}'s personal invite link`), done);
    sheet.appendChild(doneStep);
    // "IS IN" stays one phrase: at 320 a long name left "IN" alone on a
    // second line (F5 of the review of v112).
    const phrase = document.createElement('span');
    phrase.className = 'inv-nowrap';
    phrase.textContent = 'IS IN';
    // The focus was in the step that leaves (the field, and a phone its
    // keys), or lost already (Add, disabled while it waited, let it go): the
    // dialog keeps it, and the keys go down.
    const focusGoes = from.contains(document.activeElement) || !sheet.contains(document.activeElement);
    swap({ from, to: doneStep, forward: true, backAfter: false, drop: true, text: [`${canonical.toUpperCase()} `, phrase] });
    if (focusGoes) sheet.focus({ preventScroll: true });
  };

  // Every way in — the button, Enter, the chips — waits while this crew has
  // an add on its way (addInFlight, below: one per crew, for the page, not
  // for this sheet), and a sheet opened while one is out says so — on its
  // row as well as its step — and takes its answer when it lands.
  let waiting = false;
  // While an add is out nothing on the sheet moves (the review of v112: its
  // "Adding Zed…" line arriving under the field shoved the step 29px in one
  // frame): the Add button carries the wait — its bars where its word was, at
  // the word's width — and the status line says it to a screen reader from
  // out of the flow (.heard). A plain word after (taken, full, no signal)
  // still takes the line's place, as it always did.
  const bars = document.createElement('span');
  bars.className = 'inv-add-wait';
  bars.setAttribute('aria-hidden', 'true');
  const eq = document.createElement('span');
  eq.className = 'eq-loader';
  eq.append(document.createElement('span'), document.createElement('span'), document.createElement('span'));
  bars.appendChild(eq);
  const setWaiting = (on, who = '') => {
    waiting = on;
    addBtn.disabled = on;
    input.readOnly = on; // not disabled: the field keeps its focus and the keyboard stays up
    for (const b of sheet.querySelectorAll('.inv-others button')) b.disabled = on;
    addBtn.classList.toggle('waiting', on);
    if (on) { addBtn.appendChild(bars); addBtn.setAttribute('aria-label', INVITE_WORDS.adding(who)); }
    else { bars.remove(); addBtn.removeAttribute('aria-label'); }
    status.classList.toggle('heard', on);
    status.textContent = on ? INVITE_WORDS.adding(who) : '';
    friendSub.textContent = on ? INVITE_WORDS.adding(who) : INVITE_WORDS.friendSub;
  };
  const follow = (add) => {
    setWaiting(true, add.canonical);
    add.waiters.add((outcome) => {
      // A sheet that has closed, or a crew that has changed, takes nothing.
      if (!sheet.isConnected || state.getCrewToken() !== token) return;
      setWaiting(false);
      if (outcome.ok) succeed(outcome.canonical, !!outcome.offline);
      else if (outcome.message) status.textContent = outcome.message;
    });
  };
  const doAdd = () => {
    if (waiting || addInFlight.has(token)) return;
    const name = input.value.trim();
    const problem = nameProblem(name);
    if (problem) { status.textContent = problem; return; }
    const people = state.people();
    const answered = addedNotYetHere(token); // in the crew, not yet on this phone
    const activeMatch = Object.entries(people)
      .find(([n, p]) => n.toLowerCase() === name.toLowerCase() && state.isActivePerson(p))
      || answered.map((a) => [a.name]).find(([n]) => n.toLowerCase() === name.toLowerCase());
    if (activeMatch) { status.textContent = `${activeMatch[0]} is already in this crew.`; return; }
    // A removed member returning keeps their old key — resurrecting brings
    // their history back, same as the join screen's reclaim path.
    const removedMatch = Object.entries(people)
      .find(([n]) => n.toLowerCase() === name.toLowerCase());
    const canonical = removedMatch ? removedMatch[0] : name;
    const taken = [...Object.values(people), ...answered.map((a) => a.person)].map((p) => p.colorIndex).filter(Number.isInteger);
    follow(addPerson(token, canonical, { colorIndex: nextColorIndex(taken), removed: false }));
  };
  const pending = addInFlight.get(token);
  if (pending) follow(pending);
  addBtn.addEventListener('click', doAdd);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') doAdd(); });
}

// ---- adding someone by name (the Invite sheet; Sol's reviews of b78b274 → bcaacb3) ----
// Server-first, and the server's answer is NOT written into this phone's crew
// doc — cut, not patched, after three review rounds on exactly that (a sheet
// guard reset by reopening; an older answer landing last; a late answer
// replacing a newer removal, colour or pid). The add path wrote server docs
// into local state beside the sync engine since July, with none of its
// ordering. Now: the POST is what answers "the crew is full" and "name taken";
// on success the sheet takes only the name it sent (the personal link is built
// from it); and the doc itself comes the one ordered way every doc comes —
// sync.afterServerWrite: any poll already out is stale and discarded, and a
// fresh one runs now (or right after a push that is out). The menu, the people
// row and Settings under the sheet repaint when it lands, like any other remote
// change.
//
// One add per crew at a time, for the page (a reopened sheet reads it:
// "Adding Mo…", every way in waiting), and never for longer than the join's
// deadline: a request that hangs is let go with a plain word, and the entries
// are live again. Offline is as it always was: a local pending edit, pushed by
// sync when the phone is back.
const ADD_DEADLINE_MS = JOIN_DEADLINE_MS;
const addInFlight = new Map(); // crew token → { canonical, waiters: Set<(outcome) => void> }
// Answered, not yet in this phone's doc (the ordered poll has not landed):
// the sheet counts them as here — "Mo is already in this crew", and the next
// person does not take Mo's colour. Memory only; the doc stays sync's.
//
// Each is let go the moment this phone has applied a doc that left AFTER the
// add was answered (sync.heardSince, the mark afterServerWrite handed back):
// from then on this phone's doc is the server's word on that person, whatever
// it says — here, or removed since by another phone. Not "once they look
// active here": a removed member being brought back already has an entry
// (removed: true), so that let a reopened sheet send the same add twice (Sol,
// 58e75fe); and a success nobody re-checked while it was active stayed
// forever, so a person another phone then removed could not be added back —
// "already in this crew", no POST, where production re-adds (Codex, 6178e38).
const addedHere = new Map(); // crew token → Map(lower-case name → { name, person, mark })
function addedNotYetHere(token) {
  const mine = addedHere.get(token);
  if (!mine) return [];
  for (const [k, a] of [...mine]) if (sync.heardSince(token, a.mark)) mine.delete(k);
  return [...mine.values()];
}
function addPerson(token, canonical, person) {
  const add = { canonical, waiters: new Set() };
  addInFlight.set(token, add);
  const finish = (outcome) => {
    if (addInFlight.get(token) === add) addInFlight.delete(token);
    for (const w of add.waiters) {
      try { w(outcome); } catch (e) { record('invite:add', e); }
    }
  };
  // The offline path: a local pending edit, pushed by sync when this phone
  // sends again. Local-only, so the people cap is checked here, the way the
  // server would have (the server's own words), before a link is promised.
  // The local entry is merged, never replaced: bringing back a removed member
  // keeps their pid (the old replacement dropped it — Sol, 0e51b06).
  const keepHere = () => {
    const active = new Set(state.activePeople().map(([n]) => n.toLowerCase()));
    for (const a of addedNotYetHere(token)) active.add(a.name.toLowerCase());
    if (!active.has(canonical.toLowerCase()) && active.size + 1 > ACTIVE_PEOPLE_MAX) {
      finish({ ok: false, message: `This crew is full (${ACTIVE_PEOPLE_MAX} people max).` });
      return;
    }
    state.recordPerson(canonical, person);
    state.crewDoc.people[canonical] = { ...(state.crewDoc.people[canonical] || {}), ...person };
    state.persist();
    sync.scheduleSync();
    refreshCtx(); renderPersonChips(); repaintWall(); refreshCrewShown();
    finish({ ok: true, canonical, offline: true });
  };
  // Stay offline means this phone sends nothing: no POST at all — the add is
  // the offline one (Sol's re-review of 58e75fe: it POSTed, said IS IN, and
  // the ordered poll never ran under the setting, so the server had the
  // person and this phone did not).
  if (sync.stayingOffline()) {
    Promise.resolve().then(keepHere); // after the sheet is listening
    return add;
  }
  const deadline = timeoutSignal(ADD_DEADLINE_MS);
  (async () => {
    try {
      const res = await fetch(`/api/crew?t=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { people: { [canonical]: person } }, sv: 4 }),
        signal: deadline,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        // A crew switched mid-flight abandons the result (sync.js's own convention).
        if (state.getCrewToken() !== token) { finish({ gone: true }); return; }
        finish({ ok: false, message: errorText(body, 'The crew service hiccuped — give it a second and try again.') });
        return;
      }
      if (state.getCrewToken() !== token) { finish({ gone: true }); return; }
      // The doc, the ordered way (it waits under Stay offline); the mark says
      // when a doc that carries this add has reached this phone.
      const mark = sync.afterServerWrite();
      const mine = addedHere.get(token) || new Map();
      mine.set(canonical.toLowerCase(), { name: canonical, person, mark });
      addedHere.set(token, mine);
      // Stay offline switched on while this was out: the server has the
      // person, and nothing is queued here — a pending copy could bring back
      // someone another phone then removes, or undo a newer colour (Sol,
      // 0e51b06). The sheet says the crew arrives once the phone is online
      // again, and the ordered poll brings them when sync resumes.
      finish({ ok: true, canonical, offline: sync.stayingOffline() });
    } catch {
      if (state.getCrewToken() !== token) { finish({ gone: true }); return; }
      if (deadline && deadline.aborted) {
        finish({ ok: false, message: 'Didn’t reach the crew — try again.' });
        return;
      }
      // Offline: local-first add, sync catches up — same as every pick.
      keepHere();
    }
  })();
  return add;
}

// The heading's ‹ returns to the fest list (Kevin note 5, "like we had
// before") as a REAL history entry — browser back from the landing returns
// to the wall you left.
function goToFestList() {
  if (inSample()) { renderLanding(); return; } // the page it opens is the entry: one of ours under it would give Back the wrong page
  closeSheet();
  resetLayers();
  history.pushState(null, '', '/');
  renderLanding();
}

// ---- settings (one page, two doors) -----------------------------------------------
function applyLowPower(on) {
  ctx.lowPower = !!on;
  document.body.classList.toggle('low-power', ctx.lowPower);
  if (state.getCrewToken()) startFavicon(state.fest()?.accent, { still: still(ctx) });
}

// The most recent settings actions object — the router's forward re-open of
// a settings drill needs it (openSettings rebuilds it on every render).
let settingsActions = null;
// Coming back from Settings may mean a festival switch — land on the new
// fest's own day (its now line if it is on today), once per fest-day, like a
// fresh open.
// A welcome that could not show (a refresh restored Settings over the wall)
// gets its turn here, v92; the offer still waits for its "Got it".
function closeSettings() {
  document.querySelector('.tip-sheet')?.close(); // the app's tip sheet stands over Settings, and Back takes both (tips.js)
  const back = settingsLeftWall;
  show('screen-app');
  keepWallAddress();
  // The wall Settings was opened from comes back where it stood — the same
  // crew on the same festival only: a festival switched in there is a new
  // wall, and maybeOpenOnDay lands it.
  const same = back && back.token === state.getCrewToken() && back.fid === state.activeFestivalId;
  repaintWall({ place: same ? back.place : null });
  if (same && !back.place && Math.abs(window.scrollY - back.y) >= 1) window.scrollTo({ top: back.y, behavior: 'auto' });
  // The browser's own restore for this entry again, once this Back is done
  // with it (a later task: the restore it skips runs right after popstate).
  letGoOfWallPlace({ later: true });
  maybeOpenOnDay();
  safely('welcome', maybeWelcome);
}
// Settings is a screen of its own over a wall that scrolls the PAGE, and
// showing it used to leave the page's scroll where the wall had it: opened
// from the middle of a day, Settings came up at its own bottom, title and back
// chevron above the fold (the off-season walk, v116). So it opens at its top,
// and the wall's place is kept here for the way back.
let settingsLeftWall = null;
function leaveWallForSettings() {
  settingsLeftWall = null;
  if ($('screen-app').style.display === 'none') return;
  let place = null;
  try { place = takeWallPlace(); } catch { place = null; } // a place is never worth a Settings that won't open
  settingsLeftWall = { token: state.getCrewToken(), fid: state.activeFestivalId, place, y: window.scrollY };
  // The browser keeps a scroll for the wall's history entry and puts it back
  // AFTER the popstate that closes Settings — the Settings page's 0, written
  // over the place closeSettings just restored. The wall's entry is still the
  // current one here (the router pushes Settings after this), so it alone
  // stops restoring until the wall is back (closeSettings hands it back).
  try { history.scrollRestoration = 'manual'; } catch { /* a history that will not say: the place still lands without Back */ }
}
// The other half, on EVERY way out of Settings, not only its Back (v116
// review): Switch crew, Forget this crew, Add a festival, another crew's board
// and Add yourself all leave Settings without closeSettings, and used to leave
// the current history entry on 'manual' — and every entry pushed after it
// copies that, so nothing the person went on to open had its scroll restored
// — and a stale wall place for the next close to misread. scrollRestoration
// belongs to ONE history entry: this hands back the current one. On those
// exits the wall's own entry, left behind in history, keeps 'manual' until a
// boot runs on it (Back to it is a popstate in this same page, which runs
// none) — known and accepted (v116 review, round 3); closeSettings' Back is
// the one exit standing on the wall's entry, so it hands that one back.
// renderLanding and boot call it too, as the backstop for an exit added later.
// `later`: closeSettings' own Back, whose skipped restore runs after popstate.
function letGoOfWallPlace({ later = false } = {}) {
  settingsLeftWall = null;
  const auto = () => { try { if (history.scrollRestoration !== 'auto') history.scrollRestoration = 'auto'; } catch { /* as above */ } };
  if (later) setTimeout(auto, 0); else auto();
}
// The wall's address follows its festival (v96 — Sol's review of 3599950):
// a festival switched in Settings is no boot, so nothing rewrote the address,
// and it kept the old one — a link copied from the bar previewed the old
// festival, and a reload went back to it (the address's &f= is a hint, and a
// hint wins at boot). Rewritten here, as the wall comes back: by then the
// Settings entry is gone and the page stands on the wall's own entry (and on
// any other layer's, the address is the wall's too). Its state is kept.
function keepWallAddress() {
  const token = state.getCrewToken();
  if (!token) return;
  try {
    const url = wallUrl(token);
    if (url !== location.href) history.replaceState(history.state, '', url);
  } catch { /* an address this history will not take: the next boot writes it */ }
}

// Entering a festival from a wall that is already up: the Settings switch and
// the season arrows (review of #108: the arrows had their own copy, which
// skipped the address, the view count and the per-wall reset). Only a switch
// that completed gets here; an abandoned load returned before calling it.
function enterFestival(fid, via) {
  state.setActiveFestivalId(fid);
  state.ensureFestivalState(fid);
  state.setCurrentDay(null);
  track('fest_view', { via });
  // A festival opened here is a new wall (Phase 1, Sol's review of v97):
  // its past is judged now, nothing opened on the last one stays open, and
  // the last one's view switch leaves no place behind.
  ctx.pastAt = new Date();
  ctx.pastOpen.clear();
  viewPlace = null;
  // Drop the search query with the festival it belonged to. It used to
  // survive the switch, so arriving at a festival you had never searched
  // showed you "No artists match" over a full lineup — the app reporting an
  // empty festival because of something you typed on a different one.
  ctx.query = '';
  const searchBox = $('search-input');
  if (searchBox) searchBox.value = '';
  // The scanned library is a device asset: a festival you just added or
  // switched to badges itself from the library already on this device, no
  // reconnect, no rescan (SPOT-5; Kevin, 2026-07-12: "If I add fests later
  // Spotify should just pull").
  if (ctx.meName && spotify.isConnected() && spotify.libraryMap()) {
    try {
      const names = spotify.artistNamesOf(state.fest());
      if (spotify.applyAffinityToCrew(ctx.meName, [...names]) > 0) sync.scheduleSync();
    } catch { /* stale map — "Read it again" in Settings is the recovery */ }
  }
  applyFestTheme();
}

function openSettings() {
  closeSheet();
  refreshCtx();
  // Arriving, as against re-rendering in place (a toggle, Back from a drill):
  // only an arrival takes the page to the top.
  const arriving = $('screen-settings').style.display === 'none';
  if (arriving) leaveWallForSettings();
  show('screen-settings');
  settingsActions = {
    close: () => { if (!router.requestClose()) closeSettings(); },
    rerender: openSettings,
    switchFestival: async (fid) => {
      // Load BEFORE persisting the switch: an offline device must never be
      // left pointing at a festival it cannot render (CORE-12). The load is a
      // wait, and the person can leave meanwhile ("Switch crew", another
      // festival's board, a link): a switch that finds its Settings gone, its
      // crew changed or a newer boot does nothing at all — no festival saved,
      // no wall over the fest list, no address written (Sol's review of
      // 688d9b1: the old crew's wall came up over the list at "/").
      const token = state.getCrewToken();
      const gen = bootGeneration;
      const stillHere = () => state.getCrewToken() === token && bootGeneration === gen
        && $('screen-settings').style.display !== 'none';
      try { await loadFestival(fid); }
      catch {
        if (stillHere()) showToast($('toast-root'), 'Can’t open that festival offline yet — it loads once you’re back online.');
        return;
      }
      if (!stillHere()) return;
      enterFestival(fid, 'switch');
      if (!router.requestClose()) closeSettings();
      sync.pollSync();
      maybeOfferBringPicks(); // a festival switch is entering that festival here
    },
    onLowPower: (on) => { applyLowPower(on); },
    onStayOffline: (on) => {
      sync.setStayOffline(on);
      if (on) return;
      sync.pushSync();
      // Back online by choice: the refresh an offline open skipped runs now —
      // the live catalog, the crew's own festivals, the festival file on
      // screen (Codex review, 2026-09-23).
      const token = state.getCrewToken();
      const gen = bootGeneration;
      if (token) freshenFromNetwork(token, () => loadFestivalIndex().catch(() => { /* the cached list stays */ }), () => gen === bootGeneration);
    },
    recordPick: (artist, person, level) => recordToolPick(artist, person, level),
    afterBulk: () => { sync.scheduleSync(); refreshCtx(); },
    // Import from the festival app's schedule export (2026-09-26): a sheet
    // over Settings, a history entry of its own like every sheet.
    openImport: () => { if (openImport()) router.push('sheet:import'); },
    // Every link Settings hands out carries this phone's view (v92, SD1), and
    // says so in one line.
    inviteLink: (meName = null) => inviteLink(meName),
    inviteViewLine: () => inviteViewLine(),
    // A guest's "Add yourself" (v92): the join screen, from Settings. The
    // settings layer is dropped from the model first — "Look around" comes
    // back to the wall, never to a Settings the history no longer holds.
    join: () => joinFromLayer(),
    // FLOW-8: identity change is an explicit, named action — never a chip tap.
    switchIdentity: (name) => switchIdentity(name),
    // Add-on-their-behalf (note 5): the sheet opens OVER settings.
    addMember: () => { openAddMember(); router.push('sheet:add-member'); },
    // FLOW-6: the landing is the crew switcher; the current crew stays remembered.
    switchCrew: () => {
      letGoOfWallPlace();
      resetLayers();
      history.replaceState(null, '', '/');
      renderLanding();
    },
    // Fest-first: settings lists YOUR boards; adding goes to the shared
    // multi-pick page, and a board in another circle opens like a landing row.
    addFestival: () => {
      letGoOfWallPlace();
      resetLayers();
      location.hash = '#new';
      boot();
    },
    openBoard: (token, fid) => {
      saveLS(state.LS.fest(token), fid);
      let stored = null;
      try { stored = localStorage.getItem(state.LS.fest(token)); } catch { /* read denied */ }
      if (stored !== fid) {
        showToast($('toast-root'), 'This device’s storage is blocked — couldn’t point the board at that festival.', 6000);
        return;
      }
      letGoOfWallPlace();
      resetLayers();
      location.hash = `#g=${token}`;
      boot();
    },
    leaveCrew: () => {
      const t = state.getCrewToken();
      crew.forgetCrew(t); forgetFiles(t);
      letGoOfWallPlace();
      resetLayers();
      history.replaceState(null, '', '/');
      renderLanding();
      showToast($('toast-root'), 'Crew forgotten on this device — the invite link gets you back in.', 6000);
    },
    // Self-rename (FLOW-11): a person IS their key in the doc, so renaming is
    // new person + tombstone old + picks (and Spotify badges) migrated through
    // the normal additive merge. Old notes keep the old byline — honest history.
    renameSelf: (newName) => {
      const old = ctx.meName;
      const person = state.people()[old];
      state.recordPerson(newName, { colorIndex: colorIndexOf(old, person) });
      // recordPerson writes pending only — mirror into the local doc so the
      // rename is visible before the sync round-trip (recorder convention).
      state.crewDoc.people[newName] = { colorIndex: colorIndexOf(old, person) };
      for (const [fid, entry] of Object.entries(state.crewDoc.festivals || {})) {
        for (const [artist, byPerson] of Object.entries(entry.selections || {})) {
          const level = model.readLevel(state.crewDoc, byPerson[old]);
          if (level > 0) {
            state.recordSelectionFor(fid, artist, newName, level);
            // Tombstone the OLD name's pick too (level 0) — "your picks move
            // with you" means MOVE: without this, Export Likes ghosts the old
            // name forever and a reused name would double-render picks
            // (Codex ship gate, P2).
            state.recordSelectionFor(fid, artist, old, 0);
            state.ensureFestivalState(fid);
            const sels = state.crewDoc.festivals[fid].selections;
            (sels[artist] = sels[artist] || {})[newName] = level;
            sels[artist][old] = 0;
          }
        }
      }
      const aff = state.affinityFor(old);
      if (aff) state.recordAffinity(newName, aff);
      state.recordPerson(old, { removed: true });
      if (state.crewDoc.people[old]) state.crewDoc.people[old].removed = true;
      state.persist();
      crew.setMe(state.getCrewToken(), newName);
      withdrawBringOffer(); // it was made for the old name
      sync.tryAgain();
      refreshCtx();
      renderPersonChips();
      renderYou();
      stampIdentity(state.getCrewToken(), () => true, { renameFrom: old }); // the record follows a self-rename
      showToast($('toast-root'), `You’re ${newName} now — picks came with you.`);
    },
    changeColor: (idx) => {
      // Spread the queued entry: recordPerson REPLACES pending.people[name],
      // and a color change must not eat a not-yet-pushed pid stamp (or vice
      // versa — stampIdentity spreads for the same reason).
      const queuedColor = (state.pendingChanges.people || {})[ctx.meName] || {};
      state.recordPerson(ctx.meName, { ...queuedColor, colorIndex: idx });
      const mine = state.people()[ctx.meName];
      if (mine) mine.colorIndex = idx; // local doc mirror for instant render
      state.persist();
      sync.scheduleSync();
      refreshCtx();
      renderPersonChips();
      renderYou();
    },
  };
  renderSettings($('settings-root'), ctx, settingsActions);
  if (arriving && window.scrollY !== 0) window.scrollTo({ top: 0, behavior: 'auto' });
}

// Union a fetched person doc into this device: remember every crew, claim
// unclaimed names, store the person. Never removes anything. Shared by the
// me-link restore (renders landing after) and the canonical-host hop absorb
// (falls through into the crew flow instead).
function absorbPersonDoc(token, fetched, { replaceIdentity = true } = {}) {
  const doc = fetched.doc || {};
  if (replaceIdentity || !crew.myPerson()) {
    crew.setMyPerson({ token, id: fetched.id, name: doc.name || '', crews: doc.crews || {} });
  }
  for (const [ct, entry] of Object.entries(doc.crews || {})) {
    const known = crew.knownCrews().find((c) => c.token === ct);
    crew.rememberCrew(ct, (entry && entry.crewName) || (known && known.name) || '');
    if (entry && entry.name && !crew.me(ct)) crew.setMe(ct, entry.name);
  }
  return Object.keys(doc.crews || {}).length;
}

// Opening a me link on any device: pull the person record, register every
// crew it lists (union — never removes anything this device already knows),
// claim the names, land on the landing with the lot. boot() strips the hash
// before calling this — the master key never survives past the first frame.
// `current` is boot's generation guard: a stale restore racing a newer boot
// must not write a word (the sync.js tokenAtStart convention).
async function restoreFromMeLink(token, current = () => true) {
  let fetched = null, failed = false;
  // Busy: the link is already out of the address bar, so a new build's
  // reload mid-fetch would lose it with nothing on screen to say so.
  document.body.dataset.busy = 'me-link';
  try { fetched = await crew.fetchPerson(token); } catch { failed = true; } finally { delete document.body.dataset.busy; }
  if (!current()) return;
  if (!fetched) {
    renderLanding();
    showToast($('toast-root'), failed
      ? 'Couldn’t reach the server — open your link again once you’re online.'
      : 'That link doesn’t work anymore.', 6000);
    return;
  }
  const total = absorbPersonDoc(token, fetched);
  const doc = fetched.doc || {};
  renderLanding();
  showToast($('toast-root'), total
    ? `Welcome back${doc.name ? ', ' + doc.name : ''} — ${total} crew${total === 1 ? '' : 's'} on this device now.`
    : 'Link saved — crews you join will follow you from here.', 6000);
}

function renderLanding() {
  if (inSample()) { location.assign('/'); return; } // your own list is a page of its own (startYourOwn)
  letGoOfWallPlace();
  show('screen-landing');
  document.title = 'Festival Navigator';

  // YOU card (21a + me link): who this device is, and the one link that
  // rebuilds everything on a new one. Only renders once a person exists —
  // a fresh visitor sees the pitch, not plumbing.
  const youBox = $('landing-you');
  youBox.textContent = '';
  const person = crew.myPerson();
  if (person) {
    const card = document.createElement('div');
    card.className = 'landing-you-card';
    const av = document.createElement('span');
    av.className = 'avatar lg';
    av.style.background = 'rgba(192, 132, 252, .28)';
    av.style.border = '1px solid rgba(192, 132, 252, .6)';
    av.textContent = initialOf(person.name || 'Y');
    const mid = document.createElement('div');
    mid.style.cssText = 'flex: 1; min-width: 0;';
    const nm = document.createElement('div');
    nm.style.cssText = 'color: #fff; font-weight: 700; font-size: 14px;';
    nm.textContent = person.name || 'You';
    const hint = document.createElement('div');
    hint.className = 'mini-copy';
    // The me link is a master key: the warning stays, in fewer words.
    hint.textContent = 'Open this on a new phone to get everything back. Keep it to yourself — it makes whoever opens it you.';
    mid.append(nm, hint);
    const copyBtn = document.createElement('button');
    copyBtn.className = 'btn-tonal';
    copyBtn.style.cssText = 'font-size: 12px; padding: 9px 14px; flex: none;';
    copyBtn.textContent = 'My link';
    copyBtn.addEventListener('click', async () => {
      track('share', { kind: 'my_link' });
      try {
        await navigator.clipboard.writeText(crew.meLink());
        copyBtn.textContent = 'Copied ✓';
      } catch {
        copyBtn.textContent = crew.meLink() ? 'See below' : 'No link yet';
        if (crew.meLink()) hint.textContent = crew.meLink();
      }
      setTimeout(() => { copyBtn.textContent = 'My link'; }, 1800);
    });
    card.append(av, mid, copyBtn);
    youBox.appendChild(card);
  }

  // FESTIVAL rows, not crew rows (fests × circles × you, 2026-07-14): every
  // (crew, fest) pair is one row in festival-index order — tapping Seismic
  // opens Seismic, whatever circle it lives in. Two circles at one fest =
  // two rows, told apart by their people (unfused until the merged-board arc).
  const list = $('landing-fests');
  list.textContent = '';
  const crews = crew.knownCrews();
  // One row per (crew, fest) pair. The seasons come after the festivals
  // (landingPairs orders them) under their own small head, only the next two
  // unless a crew already has something in one (tools.js appendPairs).
  const landingRow = (pair) => {
    const row = document.createElement('button');
    row.className = 'fest-row';
    row.style.width = '100%';
    if (pair.past) row.style.opacity = '.55'; // past fests stay, quietly (Kevin, 2026-07-14)
    const left = document.createElement('div');
    left.style.cssText = 'flex: 1; min-width: 0; text-align: left;';
    const nm = document.createElement('span');
    nm.className = 'fest-name';
    const label = pair.fid ? model.festLabelFor(pair.fid, FESTIVAL_INDEX) : null;
    const festColor = label && label.accent ? `rgb(${label.accent})` : 'var(--text-header)';
    nm.style.cssText = `font-family: var(--font-display); letter-spacing: .04em; font-size: var(--fs-day); color: ${festColor};`;
    if (label) {
      nm.textContent = label.name;
      if (label.year) {
        const yr = document.createElement('span');
        yr.className = 'yr';
        yr.textContent = ` ${label.year}`;
        nm.appendChild(yr);
      }
    } else {
      nm.textContent = pair.crewName || 'Your crew';
    }
    left.appendChild(nm);
    const sub = document.createElement('div');
    sub.className = 'fest-dates';
    const names = pair.people.map((x) => x.name);
    sub.textContent = pair.fid
      ? (names.length > 1
        ? names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : '')
        : 'just you — add your people inside')
      : 'tap to open';
    // A city season says its window and when it was last updated, above the
    // people (UX.md, 2026-09-25: the description line); a festival whose
    // lineup is not out says when it is due (v123).
    const meta = pair.fid ? FESTIVAL_INDEX.find((f) => f.id === pair.fid) : null;
    const whenText = !meta ? '' : meta.kind === 'season' ? seasonLine(meta) : lineupDue(meta);
    if (whenText) {
      const when = document.createElement('div');
      when.className = 'fest-dates';
      when.textContent = whenText;
      left.appendChild(when);
    }
    left.appendChild(sub);
    const cluster = document.createElement('span');
    cluster.className = 'avatar-cluster';
    for (const { name, p } of pair.people.slice(0, 5)) {
      const a = document.createElement('span');
      a.className = 'avatar';
      const ci = colorIndexOf(name, p);
      a.style.background = hslOf(ci, 0.5);
      a.style.border = '1px solid ' + strokeOf(ci, false);
      a.textContent = initialOf(name);
      cluster.appendChild(a);
    }
    if (pair.people.length > 5) {
      const more = document.createElement('span');
      more.className = 'avatar';
      more.style.background = 'rgba(255,255,255,.08)';
      more.textContent = `+${pair.people.length - 5}`;
      cluster.appendChild(more);
    }
    const chev = document.createElement('span');
    chev.className = 'chev';
    chev.textContent = '›';
    row.append(left, cluster, chev);
    row.addEventListener('click', () => {
      // Land on THIS fest, not the crew's last-open one — the row's whole
      // promise is "tap Seismic, get Seismic" (Kevin, 2026-07-14). The write
      // is VERIFIED before navigating: with storage full/blocked, booting
      // anyway would open whatever fest the crew last had — the row lying.
      // Stop and say so instead (Codex reshape gate, P2).
      if (pair.fid) {
        saveLS(state.LS.fest(pair.token), pair.fid);
        // The read-back is guarded too: storage-denied browsers throw on
        // READS as well as writes, and an uncaught throw here would kill
        // every row (Codex verify round). Write-fail, read-fail, and
        // mismatch all take the same honest exit.
        let stored = null;
        try { stored = localStorage.getItem(state.LS.fest(pair.token)); } catch { /* read denied */ }
        if (stored !== pair.fid) {
          showToast($('toast-root'), 'This device’s storage is blocked — couldn’t point the board at that festival.', 6000);
          return;
        }
      }
      $('toast-root').textContent = ''; // said about this list ("3 festivals ready"); the wall is its own place
      location.hash = `#g=${pair.token}`;
      boot();
    });
    return row;
  };
  const hasSomething = (pair) => {
    const doc = state.cachedDoc(pair.token);
    return !!doc && (Object.keys(model.picksFor(doc, pair.fid)).length > 0 || model.totalNoteCount(doc, pair.fid) > 0);
  };
  appendPairs(list, model.landingPairs(crews, state.cachedDoc, FESTIVAL_INDEX, { skip: notInApp }), FESTIVAL_INDEX, { row: landingRow, kept: hasSomething });
  // Nobody's yet: a sample to look at. Not in the iPhone app, where it hasn't
  // been tried on a phone (2026-12-28).
  const sample = !crews.length && hostKind() !== 'app';
  $('landing-fests-label').textContent = sample ? 'Or look at one first' : 'Your festivals';
  $('landing-empty').style.display = crews.length || sample ? 'none' : '';
  if (sample) list.appendChild(sampleRow());
}

// The sample crew's door, in a festival row's own shape: what you would have.
function sampleRow() {
  const row = document.createElement('a');
  row.className = 'fest-row sample-row';
  row.href = SAMPLE_ADDRESS;
  const label = model.festLabelFor(SAMPLE_FEST, FESTIVAL_INDEX);
  const left = document.createElement('div');
  left.className = 'words';
  const nm = document.createElement('span');
  nm.className = 'fest-name';
  if (label.accent) nm.style.color = `rgb(${label.accent})`;
  nm.textContent = label.name;
  if (label.year) {
    const yr = document.createElement('span');
    yr.className = 'yr';
    yr.textContent = ` ${label.year}`;
    nm.appendChild(yr);
  }
  const sub = document.createElement('div');
  sub.className = 'fest-dates';
  sub.textContent = 'A sample crew, Saturday night';
  left.append(nm, sub);
  const faces = document.createElement('span');
  faces.className = 'avatar-cluster';
  faces.setAttribute('aria-hidden', 'true');
  for (const { name, colorIndex } of SAMPLE_FRIENDS) {
    const a = document.createElement('span');
    a.className = 'avatar';
    a.style.background = hslOf(colorIndex, 0.5);
    a.style.border = `1px solid ${strokeOf(colorIndex, false)}`;
    a.textContent = initialOf(name);
    faces.appendChild(a);
  }
  const chev = document.createElement('span');
  chev.className = 'chev';
  chev.textContent = '›';
  row.append(left, faces, chev);
  return row;
}

// Recognize you (2026-09-23). A crew link this device had no claim in used to
// ask "who are you?" even when the crew doc already carried this device's
// person id — someone who forgot the crew here, or joined on another phone
// holding the same me link, re-introducing themselves to their own crew. An
// unambiguous match (crew.recognizedMember) now walks straight in. A personal
// link naming someone ELSE (&me=Drew, opened on Kevin's phone) is its own
// answer to the question, so that one still asks.
function recognizeOnOpen(token, doc) {
  const known = crew.recognizedMember(crew.myPerson(), token, doc);
  if (!known) return null;
  if (pendingMeHint && pendingMeHint.toLowerCase() !== known.toLowerCase()) return null;
  return known;
}

// Nothing needs doing after a recognized entry, so the acknowledgement is a
// toast (it may fade) — carrying the one door a borrowed phone needs for as
// long as it shows.
function welcomeRecognized(token, name) {
  showActionToast($('toast-root'), `Welcome back, ${name}.`, 'Not me', () => notMe(token), 6000);
}

// "Not me": forget the claim on this device and ask, exactly as the join
// screen always has. The crew stays remembered; nothing in the shared doc
// changes (the recognition only ever READ the pid).
function notMe(token) {
  if (state.getCrewToken() !== token) return; // the toast outlived its crew
  crew.clearMe(token);
  guestOf = token; // nobody's name is on this phone here now: it reads, it does not send
  withdrawBringOffer();
  refreshCtx();
  renderPersonChips();
  renderYou();
  renderJoin(token, state.crewDoc);
}

// Bring your picks (2026-09-23). Entering a crew at a festival where this
// device knows ANOTHER crew holding your picks offers — once per crew ×
// festival — to bring them over. The rules live in crew-entry.js; this is
// the glue: the plan reads only this device's cache, and the write is the
// ordinary pick path, so sync and the merge see nothing but taps.
function bringContext() {
  return {
    token: state.getCrewToken(), fid: state.activeFestivalId, doc: state.crewDoc,
    meName: ctx.meName, person: crew.myPerson(), crews: crew.knownCrews(),
    docFor: state.cachedDoc, meFor: crew.me,
  };
}

// The offer on screen, and the plan it was made from: the tap is held to the
// crew, festival, names and picks the card was showing (crew-entry.js
// bringFromSource) — never re-planned into a different crew.
let standingOffer = null; // { key, plan }
const offerKey = () => `${state.getCrewToken()}|${state.activeFestivalId}|${ctx.meName || ''}`;

function maybeOfferBringPicks() {
  const token = state.getCrewToken();
  const fid = state.activeFestivalId;
  const key = offerKey();
  const standing = bringOfferCard();
  if (standing && standing.dataset.key !== key) dismissBringOffer({ instant: true });
  if (!token || !fid || !ctx.meName || ctx.migrationPending || bringAnswered(token, fid)) return;
  if (bringOfferCard()) return; // already asking, here
  // The welcome goes first where there is one (v92): while it is up, or due
  // for someone new here, the offer does not ask — the welcome's left button
  // asks it. A member who knows the crew never has one, so theirs asks as in
  // v91.
  if (welcomeCard() || welcomeDue()) return;
  if (document.getElementById('artist-sheet')) { offerWhenSheetCloses(); return; }
  const plan = planBringPicks(bringContext());
  if (!plan) return;
  standingOffer = { key, plan };
  showBringOffer($('screen-app'), {
    copy: bringOfferCopy(plan, (state.fest() || {}).name),
    key,
    ctx,
    onBring: () => bringPicksHere(key),
    onDecline: () => rememberBringAnswer(token, fid, 'declined'),
  });
}

// One thing at a time at the bottom of the screen: an offer that would come
// up while a sheet is open waits for the sheet to close, then arrives with
// its usual beat. The post-create share moment opened at the same instant
// and covered the card — a real tap on "Bring it" hit the sheet (WebKit
// walk, iPhone 15, 2026-09-23). Sheets live on <body>, so its child list
// says when the last one has gone.
let offerWaiter = null;
function offerWhenSheetCloses() {
  const Observer = typeof window !== 'undefined' ? window.MutationObserver : undefined;
  if (offerWaiter || typeof Observer !== 'function') return;
  offerWaiter = new Observer(() => {
    if (document.getElementById('artist-sheet')) return;
    offerWaiter.disconnect();
    offerWaiter = null;
    maybeOfferBringPicks();
  });
  offerWaiter.observe(document.body, { childList: true });
}

// ---- the welcome (v92) ------------------------------------------------------------
// For someone new here only, each card once per phone: a guest's ('guest'),
// and a fresh join's ('joined' — a name new to the crew, never someone who
// took their own existing name). Two markers, because the guest card is read
// before any join can land (welcome.js). Like the offer it waits for an open
// sheet, then arrives with its beat; its button is when the offer may ask.
let welcomeWaiter = null;
let welcomeHere = null; // 'guest' | 'joined' | 'sample' | null — who this entry is, set by enterApp
const welcomeDue = () => (welcomeHere === 'guest' || welcomeHere === 'sample' ? !welcomeSeen()
  : welcomeHere === 'joined' ? !joinedWelcomeSeen() : false);
function maybeWelcome() {
  if (!welcomeDue() || welcomeCard() || !state.getCrewToken()) return;
  if ($('screen-app').style.display === 'none') return;
  if (document.getElementById('artist-sheet')) { welcomeWhenSheetCloses(); return; }
  const people = state.activePeople();
  const picked = Object.keys(model.picksFor(state.crewDoc, ctx.fid)).length > 0;
  const copy = inSample() ? SAMPLE_WORDS : welcomeCopy({
    crewName: state.crewName(), festName: (state.fest() || {}).name,
    people: people.map(([n]) => n), picked, guest: !ctx.meName, meName: ctx.meName,
  });
  const faces = people.map(([name, p]) => {
    const ci = colorIndexOf(name, p);
    return { name, bg: hslOf(ci, 0.5), stroke: strokeOf(ci, name === ctx.meName) };
  });
  if (welcomeHere === 'joined') rememberJoinedWelcomeSeen(); // once: shown is seen
  showWelcome($('screen-app'), {
    copy, faces, ctx,
    onGotIt: () => { pulseJoinRing(); maybeOfferBringPicks(); },
    onJoin: () => (inSample() ? startYourOwn() : askToJoin(null)),
    onHow: () => {
      openSettings();
      router.push('settings');
      openSubviewByKey('sub:how', ctx, settingsActions);
      router.push('sub:how');
    },
  });
}
function welcomeWhenSheetCloses() {
  const Observer = typeof window !== 'undefined' ? window.MutationObserver : undefined;
  if (welcomeWaiter || typeof Observer !== 'function') return;
  welcomeWaiter = new Observer(() => {
    if (document.getElementById('artist-sheet')) return;
    welcomeWaiter.disconnect();
    welcomeWaiter = null;
    maybeWelcome();
  });
  welcomeWaiter.observe(document.body, { childList: true });
}

// Someone else is picking on this phone now (Settings → You, a rename): the
// offer was made for the name before, so it goes. Unanswered — the next entry
// asks the right person.
function withdrawBringOffer() {
  standingOffer = null;
  dismissBringOffer({ instant: true });
}

function bringPicksHere(key) {
  const token = state.getCrewToken();
  const fid = state.activeFestivalId;
  const card = bringOfferCard();
  const offer = standingOffer;
  // The card must still be about the crew, festival and picker on screen, and
  // picks must be writable — anything else and it quietly goes, unanswered.
  if (!card || card.dataset.key !== key || !offer || offer.key !== key || key !== offerKey() || ctx.migrationPending) {
    withdrawBringOffer();
    return;
  }
  const tap = bringFromSource(offer.plan, bringContext());
  if (!tap) { withdrawBringOffer(); return; }
  rememberBringAnswer(token, fid, 'brought');
  standingOffer = null;
  // applyLocalPick's two steps, with the doc written to disk ONCE at the end:
  // persisting the whole crew doc per pick is fine for a tap and a stall for
  // fifty of them at once.
  if (tap.count) {
    state.ensureFestivalState(fid);
    const sels = state.crewDoc.festivals[fid].selections;
    for (const [artist, level] of Object.entries(tap.picks)) {
      state.recordSelection(artist, ctx.meName, level);
      (sels[artist] = sels[artist] || {})[ctx.meName] = level;
    }
    state.persist();
    sync.scheduleSync();
    repaintWall();
  }
  // Nothing left from the crew the card named (all decided here meanwhile):
  // the card says so rather than reaching into another crew.
  settleBringOffer(bringDoneLine(tap.count), { ctx });
}

// The answers to "who are you?" (v92) — ONE set, for both places a guest is
// asked: the join shelf over the wall (a guest's tap or zoom door) and the full join
// screen (a personal link, the ambiguous-person case, "Not me"). Moved out of
// renderJoin, not rewritten: one answer at a time (review round 2), the
// waiting question bound to the answer that takes it and given back if the
// server refuses the join, the deadline and the offline join awaited inside
// held doors (round 3). The place supplies `hold` (every door off while an
// answer settles), `say` (the status line: a string, or the loader) and
// `entered` (what the place does once the entry has landed — the shelf goes
// back down), and takes `claimName(name)` and `answer(typed)` back.
function joinAnswers(token, doc, { festHint = null, hold = () => {}, say = () => {}, entered: onEntered = () => {} } = {}) {
  let answering = false;
  const lock = (on) => { answering = on; hold(on); };
  const takeQuestion = () => { const q = pendingJoin; pendingJoin = null; return q; };
  // Never throws into the join's own error path: a failed pick after a good
  // join must not be mistaken for a failed join (the offline branch below
  // would record the person a second time).
  const entered = (entering, claim, name) => Promise.resolve(entering).then(() => {
    try { onEntered(); } catch (e) { record('join:entered', e); }
    try { finishJoin(token, claim, name); } catch (e) { record('join:finish', e); }
  });
  // A name already in the crew, tapped or typed: a member taking their own
  // name — never new here, so never the welcome (review: members never get it).
  const claimName = (name) => {
    if (answering) return;
    lock(true);
    const claim = takeQuestion();
    crew.setMe(token, name);
    guestOf = null;
    entered(enterApp(token, doc, undefined, undefined, { member: true }), claim, name)
      .catch((e) => failedEntry('join:claim', e))
      .finally(() => lock(false));
  };
  const joinNew = async (name) => {
    // The answer decides where this goes: every door waits for it, "Look
    // around" included (a join the server already took would land anyway).
    lock(true);
    const claim = takeQuestion();
    say(eqLoader('Finding your people…'));
    const taken = Object.values(doc.people || {})
      .map((p) => p.colorIndex).filter(Number.isInteger);
    // removed:false explicitly: deep-merge can't delete a tombstone, so a
    // joiner reclaiming a previously-removed name would otherwise merge onto
    // removed:true and enter the crew invisible. Holding the link IS the
    // capability — rejoining resurrects.
    const person = { colorIndex: nextColorIndex(taken), removed: false };
    document.body.dataset.busy = 'join'; // a new build's reload waits for the answer
    try {
      // The first write happens BEFORE entry (FLOW-5): if the server says no
      // (people cap, doc size), the joiner hears it here — not as a forever-
      // gray sync dot after picking twenty artists that never left the phone.
      // A deadline (review round 3): a request that never settles — one bar
      // of signal, or a page backgrounded mid-join — used to hold every door
      // shut for good. The signal bounds the response read too. Past it, this
      // is the network failure it is: the offline join below.
      const res = await fetch(`/api/crew?t=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { people: { [name]: person } }, sv: 4 }),
        signal: timeoutSignal(JOIN_DEADLINE_MS),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        say(errorText(body, 'The crew service hiccuped — give it a second and tap Join again.'));
        pendingJoin = claim; // no join: the question is still open
        return;
      }
      const merged = await res.json();
      crew.setMe(token, name);
      guestOf = null;
      // A name new to the crew: someone new here, who gets the welcome.
      try {
        await entered(enterApp(token, merged, undefined, undefined, { joined: true, member: true }), claim, name);
      } catch (e) {
        // In, but the festival cannot be reached yet: the calm screen, not
        // the offline-join branch below (which would record them twice).
        if (e && e.offline) { failedEntry('join:new', e); return; }
        throw e;
      }
    } catch {
      // Network failure (or no answer by the deadline): offline-first join,
      // sync catches up (old behavior). The name is set first, so the crew is
      // theirs to write to from here. Awaited, with the doors held, so no
      // second answer can land while this one is still entering (review
      // round 3). And said plainly: the crew hasn't seen them yet.
      crew.setMe(token, name);
      guestOf = null;
      // A stand-in is no more the crew's here than on any other open (state.js):
      // not its row, and not as the festival this join asked for.
      const kept = state.withoutStandIns(doc);
      const asked = state.getCrewToken() === token && state.isShownForNow() ? state.festivalForLinks() : festHint;
      const at = festivalFor(token, kept, asked);
      state.activateCrew(token, kept, at.festHint, { insteadOf: at.standIn });
      state.recordPerson(name, person);
      try {
        await entered(enterApp(token, state.crewDoc, undefined, undefined, { joined: true, member: true }), claim, name);
      } catch (e) {
        if (e && e.offline) { failedEntry('join:offline', e); return; }
        record('join:offline', e);
      }
      sync.scheduleSync();
      if (state.getCrewToken() === token && ctx.meName === name) {
        showToast($('toast-root'), 'You’re in on this phone — the crew sees you once there’s signal.', 6000);
      }
    } finally {
      delete document.body.dataset.busy;
      lock(false);
    }
  };
  // A typed name: the same rule the server enforces (FLOW-5) answers here,
  // never a 400; an existing member's name, any capitalisation, is a
  // returning member recognising themselves — a claim, never a second member.
  const answer = (typed) => {
    if (answering) return;
    const name = String(typed || '').trim();
    const problem = nameProblem(name);
    if (problem) { say(problem); return; }
    const existing = Object.entries(doc.people || {})
      .find(([n, p]) => n.toLowerCase() === name.toLowerCase() && p && !p.removed);
    if (existing) { claimName(existing[0]); return; }
    joinNew(name);
  };
  return { claimName, answer, busy: () => answering };
}

// The full join screen: a personal link (it names who it is for — "this link
// is yours"), a phone that is in the crew ambiguously, "Not me". A guest on
// the wall is asked on the shelf instead (askToJoin).
function renderJoin(token, doc, { fid = null } = {}) {
  show('screen-join');
  const forLine = $('join-for');
  if (forLine) { forLine.textContent = ''; forLine.style.display = 'none'; }
  // "Look around" (v92): the way onto the wall without a name, from every
  // join screen.
  const look = $('join-look');
  if (look) {
    look.textContent = WORDS.look; // the welcome card's words for looking (welcome.js)
    look.onclick = () => lookAround(token, doc);
  }
  // The invite names the FESTIVAL (FLOW-10) — the fest is why you came; the
  // crew is who with. Fest context comes from the link's &f= or the doc stamp.
  const hintId = fid || pendingFestHint || (doc.meta && doc.meta.inviteFestId) || null;
  const festMeta = hintId ? FESTIVAL_INDEX.find((f) => f.id === hintId) : null;
  const crewLabel = (doc.meta && doc.meta.name) || 'your crew';
  const headline = $('join-fest-name');
  if (festMeta) {
    headline.textContent = `${festMeta.name.toUpperCase()} ${festMeta.year || ''}`.trim();
    headline.style.color = `rgb(${festMeta.accent || '192, 132, 252'})`;
    $('join-crew-sub').textContent = `with ${crewLabel}`;
  } else {
    headline.textContent = crewLabel;
    headline.style.color = '';
    $('join-crew-sub').textContent = '';
  }
  const status = $('join-status');
  status.textContent = '';
  const doors = () => [...$('join-people').querySelectorAll('button'), $('join-add-btn'), $('join-look'), $('join-name-input')].filter(Boolean);
  const answers = joinAnswers(token, doc, {
    festHint: hintId,
    hold: (on) => { for (const d of doors()) d.disabled = on; },
    say: (x) => { if (typeof x === 'string') status.textContent = x; else status.replaceChildren(x); },
  });
  const list = $('join-people');
  list.textContent = '';
  // A personal link (&me=Drew) floats Drew's circle to the top and marks it —
  // their picks are already waiting behind that tap (Kevin note 5).
  const meHint = pendingMeHint ? pendingMeHint.toLowerCase() : null;
  const entries = Object.entries(doc.people || {}).filter(([, p]) => !(p && p.removed));
  entries.sort(([a], [b]) => (b.toLowerCase() === meHint) - (a.toLowerCase() === meHint));
  for (const [name, p] of entries) {
    const row = document.createElement('button');
    row.className = 'fest-row';
    row.style.width = '100%';
    const av = document.createElement('span');
    av.className = 'avatar lg';
    const ci = colorIndexOf(name, p);
    av.style.background = hslOf(ci, 0.5);
    av.style.border = '1px solid ' + strokeOf(ci, false);
    av.textContent = initialOf(name);
    const nm = document.createElement('span');
    nm.style.cssText = 'color: #fff; font-weight: 700; font-size: 15px;';
    nm.textContent = name;
    row.append(av, nm);
    if (meHint && name.toLowerCase() === meHint) {
      // --brand: "this link is yours" is about a PERSON, on the join screen,
      // before any festival is even on screen. Not one of the accent's four.
      row.style.border = '1.5px solid rgba(var(--brand), .7)';
      const hint = document.createElement('span');
      hint.style.cssText = 'margin-left: auto; color: rgb(var(--brand)); font-size: 11px; font-weight: 800; flex: none;';
      hint.textContent = 'this link is yours';
      row.appendChild(hint);
    }
    row.addEventListener('click', () => answers.claimName(name));
    list.appendChild(row);
  }
  for (const d of doors()) d.disabled = false;
  $('join-add-btn').onclick = () => answers.answer($('join-name-input').value);
}

// `current` threads boot's generation guard through the awaits: if a newer
// boot started (rapid crew-link switch), this activation aborts instead of
// swapping page-level state under a wall the user can still see and tap —
// which could attribute a tap on the OLD crew's card to the NEW crew's
// pendingChanges (Codex P6 gate, finding P1-2).
// Me link: every crew this device enters stamps itself onto the person
// record — create, join, and every pre-existing crew alike, so the registry
// backfills one open at a time with no migration event. Silent and
// non-blocking: identity plumbing never stands between a person and their
// wall; a failure here just retries on the next open.
async function stampIdentity(token, current = () => true, { renameFrom = null } = {}) {
  const name = ctx.meName;
  if (!name) return;
  try {
    const p = await crew.ensurePerson(name);
    // Re-check EVERYTHING after the await: crew switched, boot superseded,
    // or the picker changed mid-flight — any of those and this stamp would
    // write the wrong identity into the wrong place (Codex gate, P1).
    if (!p || !current() || state.getCrewToken() !== token || ctx.meName !== name) return;
    // Shared-phone guard: the record belongs to one human; switchIdentity
    // must never rewrite the owner's claim or take their pid. A rename is
    // honored only FROM the currently-claimed name (renameSelf passes it).
    if (!crew.mayStampPerson(p, token, name, { renameFrom })) return;
    crew.stampPersonCrew(token, name, state.crewName());
    // The crew doc points back with the PUBLIC id only — never the person
    // token (crew docs are readable by everyone holding that crew's link).
    // And only into an EMPTY slot: a differing pid belongs to someone else's
    // person record, and overwriting it would merge two humans.
    const me = state.people()[name];
    if (me && !me.removed && !me.pid) {
      const queued = (state.pendingChanges.people || {})[name] || {};
      state.recordPerson(name, { ...queued, pid: p.id });
      me.pid = p.id; // local doc mirror, recorder convention
      sync.scheduleSync();
    }
  } catch { /* next open retries */ }
}

// Which festival a crew opens on when this phone's own choice doesn't say:
// `festHint` for activateCrew, and, in the iPhone app, the season it can't show.
function festivalFor(token, doc, linked) {
  // Invite festival context (FLOW-1): the link's &f= wins (freshest), then the
  // doc's stamp. Consumed once — only fills the void on a fest-less device.
  // A guest (v92) with neither — an old link, an old doc — lands where the
  // crew's picks are rather than on the catalog's default, which is also a
  // festival the crew may not have (and opening one records it in the doc).
  // Failing that (a crew with no picks yet), any festival the crew already
  // holds — never one it doesn't (review, 2026-09-25).
  // Each only if the catalog still has it: a link to a festival since taken off
  // the list opened the catalog's default, an empty wall of somebody else's
  // festival (2026-12-23), when the crew's own was there to open.
  const listed = (id) => !!id && (!FESTIVAL_INDEX.length || FESTIVAL_INDEX.some((f) => f.id === id));
  // A city season the website has and the iPhone app doesn't (festivals.js
  // notInApp): the crew's own festival opens in its place, and the toast below
  // says so. A crew with nothing the app can show gets a stand-in for this open
  // only: opening the catalog's default for real would write that festival into
  // the crew, for everyone (review, 2026-12-24).
  const savedFest = getLS(state.LS.fest(token));
  const stamped = (doc.meta && doc.meta.inviteFestId) || null;
  const seasonsHeld = Object.keys(doc.festivals || {}).filter(notInApp);
  const here = [linked, savedFest].find(listed) || null; // what this phone or its link asked for, and the app has
  const websiteOnly = [linked, savedFest, here ? null : stamped].find(notInApp)
    || (here || listed(stamped) || guestFestOf(doc) ? null : seasonsHeld[0]) || null;
  const festHint = [linked, stamped, crew.me(token) && !websiteOnly ? null : guestFestOf(doc)].find(listed) || null;
  const standIn = websiteOnly && !here && !festHint ? websiteOnly : null;
  return { festHint, websiteOnly, standIn, seasonsHeld };
}

// `customs` is the crew's custom-festival fetch — boot starts it beside the
// catalog; any other entry starts it here. Merged only now, catalog in hand.
// `recognized` (boot only): the name recognizeOnOpen claimed for this device.
// `warm` (boot only): the festival canOpenWarm admitted, `{ fid, fest }` —
// painting from this phone's own copy, so nothing below may wait on the
// network, and nothing re-decides the festival (see boot's warm open).
// `joined` (v92): this entry is the join screen's answer — someone new to the
// crew, who gets the welcome (once per phone) like a guest does.
async function enterApp(token, doc, current = () => true, customs = fetchCustomFestivals(token), { recognized = null, warm = null, holdOffer = false, joined = false, member = false } = {}) {
  // A stand-in's empty row is never the crew's festival (state.js). Some doors
  // hand this the page's own doc, which holds one (taking a name on the shelf,
  // "Not me", an offline join), so it goes here, where all of them pass: read
  // as the crew's, it was written into the crew for everyone (2026-12-25).
  doc = state.withoutStandIns(doc);
  // Guest or member, decided ONCE, here, for this session in this crew — read
  // before activation, which asks it (a guest queues no festival row).
  // `member`: the caller has just set this phone's name (a join), and a
  // storage write that did not land must not make them a guest.
  guestOf = member || crew.me(token) ? null : token;
  dismissBringOffer({ instant: true }); // an offer is about the crew it was made in — never the next one
  dismissWelcome({ instant: true });    // nor does a card from one crew sit over the next
  hidePlanShelf({ instant: true });     // Our plan: one crew's day never shows over the next
  welcomeHere = null;                   // decided below, once the name is known
  // A share link's starting view (v92): consumed once, like the fest hint,
  // and only ever for a phone that has never shown the link's festival — read
  // before this entry remembers anything about it.
  const showHint = pendingShowHint;
  const viewHint = pendingViewHint;
  pendingShowHint = null;
  pendingViewHint = null;
  // A link that opens on Our picks: the wish belongs to this crew, and it
  // outlives a join's re-entry (a guest who joins from the welcome card
  // still came for the plan). Any other crew's entry ends it.
  planOpenFor = pendingPlanOpen && pendingFestHint ? { token, fest: pendingFestHint, night: pendingPlanOpen }
    : planOpenFor && planOpenFor.token === token ? planOpenFor : null;
  pendingPlanOpen = null;
  // A festival the calm screen stood in for was saved but never shown: its
  // retry still gets the link's view (v107 review).
  const neverShown = (fid) => !festShownBefore(fid) || (offlineUnshown && offlineUnshown.token === token && offlineUnshown.fid === fid);
  const firstShow = pendingFestHint && neverShown(pendingFestHint) ? pendingFestHint : null; // read before activation saves it
  const showFor = (showHint || viewHint) && firstShow ? firstShow : null;
  crew.setActiveCrew(token);
  crew.rememberCrew(token, (doc.meta && doc.meta.name) || '');
  mergeCustoms(await customs); // crew-private fests join the catalog first
  if (!current()) return;
  const { festHint, websiteOnly, standIn, seasonsHeld } = festivalFor(token, doc, pendingFestHint);
  const festByLink = !!pendingFestHint;
  pendingFestHint = null;
  state.activateCrew(token, doc, festHint, { festival: warm ? warm.fid : null, insteadOf: standIn });
  // Backfill (audit re-run finding): crews older than the fix never got the
  // stamp, so THEIR links — the ones already in group chats — still showed
  // joiners no festival. Any claimed member's boot heals the doc once, from
  // the crew's busiest fest (where the picks live), through the sanctioned
  // carve-out field. Share invite keeps refreshing it afterwards.
  // (Not from the app while the crew holds a season: the app can't tell which
  // festival is busiest without it. The website does it on its next open.)
  if (crew.me(token) && !(state.crewDoc.meta && state.crewDoc.meta.inviteFestId) && !seasonsHeld.length) {
    const stamp = model.busiestFestival(state.crewDoc, FESTIVAL_INDEX.map((f) => f.id))
      || state.activeFestivalId;
    if (FESTIVAL_INDEX.some((f) => f.id === stamp)) {
      state.recordInviteFest(stamp);
      sync.scheduleSync();
    }
  }
  // Migrate BEFORE the wall becomes interactive: a raw 3 written onto a
  // still-v3 doc would later be rewritten to 4 by the migrate op — silently
  // corrupting a genuine "picked x3" into "must" (Codex P6 gate, finding 1).
  // Offline/failed migration -> writes stay gated (ctx.migrationPending) and
  // the poll loop retries; reads are safe throughout (readLevel maps by v).
  if (model.needsMigration(state.crewDoc) && warm) {
    // A warm open never waits on the network: picks stay gated (the banner
    // says so) until the one-shot op lands — here, or on the 25 s loop. Under
    // Stay offline it is not asked for here at all.
    ctx.migrationPending = true;
    if (!appSettings().stayOffline) {
      sync.requestMigration().then(() => {
        if (!current() || state.getCrewToken() !== token) return;
        ctx.migrationPending = model.needsMigration(state.crewDoc);
        if (!ctx.migrationPending) { repaintWall(); applyWaitingPick(); }
      });
    }
  } else if (model.needsMigration(state.crewDoc) && crew.me(token)) {
    await sync.requestMigration();
    if (!current()) return;
    ctx.migrationPending = model.needsMigration(state.crewDoc);
  } else {
    // A guest (v92) never asks for the one-shot migration: it is a write, and
    // a guest writes nothing. Reads are safe on a v3 doc, a guest has no picks
    // to gate, and joining re-enters here with a name, which runs it.
    ctx.migrationPending = false;
  }
  try {
    // A warm open arrives with its festival's file in hand (canOpenWarm), so
    // this answers from memory.
    if (warm && !state.FESTIVALS[warm.fid]) state.FESTIVALS[warm.fid] = warm.fest;
    await loadFestival(state.activeFestivalId);
  } catch (e) {
    // This festival did not load: not live, not from the copy this phone
    // holds (loadFestival asks both). Rather than strand a blank wall, open
    // one the phone already HOLDS (CORE-12) — for this open only. Never
    // fetched: the network just failed, and fetching a festival this friend
    // never opened (Portola, the catalog's default) was the fatal screen on
    // 2026-10-01. Never saved: their own choice stands, so it opens again the
    // next time there is signal (the old fallback saved Portola over it).
    const wanted = state.activeFestivalId;
    const wantedName = model.festLabelFor(wanted, FESTIVAL_INDEX).name;
    const held = await heldFestivalId(wanted);
    if (!current()) return;
    if (!held) {
      // Nothing to show. No signal is not a crash: boot says so calmly and
      // tries again by itself. Anything else (a 404, a broken file) stays
      // the loud fatal it is.
      if (e && e.network) {
        if (firstShow === wanted) offlineUnshown = { token, fid: wanted };
        throw offlineBoot(wantedName, token, e, null, doc);
      }
      throw e;
    }
    // A file that came back broken or missing is a fault, not the signal:
    // the friend still gets a wall, and Kevin hears of it (Copilot's review).
    if (!(e && e.network)) record('festival:stand-in', e);
    state.showFestivalForNow(held);
    const heldName = model.festLabelFor(held, FESTIVAL_INDEX).name;
    showToast($('toast-root'), `Couldn’t reach ${wantedName} — showing ${heldName} for now. ${wantedName} opens the next time you open the app with signal.`, 7000);
  }
  festivalKept(); // a first visit's festival, kept once the worker has claimed the page
  // A festival this device was pointed at and the catalog has since dropped.
  // We opened a real one instead; say which, and say the picks survived —
  // otherwise the board just changes underneath the person and the landing
  // row that promised "tap this fest, get this fest" has quietly lied.
  // (Never on a warm open: it only runs when the saved festival IS listed.)
  if (websiteOnly) {
    const away = model.festLabelFor(websiteOnly, FESTIVAL_INDEX).name;
    const opened = model.festLabelFor(state.activeFestivalId, FESTIVAL_INDEX).name;
    showToast($('toast-root'), standIn
      ? `${away} is on the website, not in the app. Showing ${opened} for now. Your crew’s picks are safe.`
      : `${away} is on the website, not in the app. Opened ${opened} instead. Your picks are safe.`, 6000);
  } else if (state.missingFestivalId) {
    const gone = model.festLabelFor(state.missingFestivalId, FESTIVAL_INDEX).name;
    const here = model.festLabelFor(state.activeFestivalId, FESTIVAL_INDEX).name;
    showToast($('toast-root'), `${gone} isn’t in the lineup any more — opened ${here} instead. Its picks are still saved.`, 6000);
  }
  if (!current()) return;
  // Captured before replaceState rewrites the entry: which layers were open
  // when the page was refreshed (spec F10 — refresh restores the same
  // surface). The entry must KEEP representing those layers — writing null
  // here made one Back collapse the whole restored stack and killed Forward
  // (Codex trailing review, P1, reproduced).
  const savedLayers = (history.state && history.state.layers) || null;
  // Seeded BEFORE the first paint, so the wall opens already on the view the
  // link carried — nothing folds away under the person's eyes.
  const opened = showFor && state.activeFestivalId === showFor ? safely('show-seed', () => seedViewOnce(showFor, { show: showHint, view: viewHint })) : null;
  show('screen-app');
  applyFestTheme();
  refreshCtx();
  // The past is judged at the first paint (Phase 1), and nothing this page
  // opened in another crew stays open in this one.
  ctx.pastAt = new Date();
  ctx.pastOpen.clear();
  // New here (v92): a guest, or the join screen's answer. A phone that knows
  // you or recognizes you lands as it did in v91, with no card.
  welcomeHere = inSample() ? 'sample' : !ctx.meName ? 'guest' : joined ? 'joined' : null;
  renderPersonChips();
  renderYou();
  repaintWall();
  noteFirstPaint(!!warm);
  warmQr(); // the Invite sheet's QR, ready before anyone asks for it
  // Once per boot (and per switch, in Settings): a join, a claim or Create
  // coming back through here is the same festival still on screen.
  if (festViewPending) {
    festViewPending = false;
    track('fest_view', { via: state.isShownForNow() ? 'stand_in' : festByLink ? 'link' : 'boot' });
  }
  maybeOpenOnDay();
  startClock();
  wireAlerts();
  history.replaceState(savedLayers ? { layers: savedLayers } : null, '', wallUrl(token));
  sync.pollSync();
  resetLayers();
  if (savedLayers) router.restore(savedLayers);
  // Badges are per-crew, the scanned library is per-device: opening a crew
  // this library has never badged fills it in right here — connect on one
  // crew and every crew you open follows (Kevin's report, 2026-07-13: The
  // Crew showed no likes after he connected on another crew). No-op when
  // nothing changed; badgeAllCrewFests skips the write itself.
  if (ctx.meName && spotify.isConnected() && spotify.libraryMap()) {
    spotify.badgeAllCrewFests(ctx.meName).then(({ changed }) => {
      if (changed && current()) { sync.scheduleSync(); refreshCtx(); repaintWall(); }
    }).catch((e) => console.warn('crew badge sweep:', e));
  }
  // Me link — fire-and-forget by design. A first join only becomes provably
  // "mine" once the stamp writes this device's pid onto the name, so the
  // picks offer asks again when it lands (a no-op if it is already up).
  stampIdentity(token, current).then(() => {
    if (!holdOffer && current() && state.getCrewToken() === token) maybeOfferBringPicks();
  });
  // Said once, on arrival, with the one door back to everything (v92). A
  // recognized phone's "Not me" outranks it — the next line replaces it.
  if (opened && opened.rooms) {
    // Bound to the crew and festival it was said about: a switch inside the
    // toast's six seconds must not unfold another festival's own view.
    const fid = state.activeFestivalId;
    showActionToast($('toast-root'), `Opened on ${opened.rooms}${opened.list ? ', as a list' : ''}.`, 'Show all', () => {
      if (state.getCrewToken() === token && ctx.fid === fid) unfoldAll();
    }, 6000);
  } else if (opened && opened.list) {
    // The List alone: said, with no door on the toast — the fest name's menu
    // is where Board is, one tap away, and a second door would be a second
    // control for one state.
    showToast($('toast-root'), 'Opened as a list.');
  }
  if (recognized) welcomeRecognized(token, recognized);
  // After the toasts: the cards step up over them. `holdOffer`: the caller is
  // about to open a sheet (the create flow's share moment), and asks for the
  // welcome and the offer itself once that sheet is up, so they wait for it.
  // The welcome first — the offer never asks before it has been read.
  if (!holdOffer) { safely('welcome', maybeWelcome); maybeOfferBringPicks(); }
  // A hop from an alias domain mid-Spotify-setup (SPOT-1): reopen the drill
  // so the member lands exactly where they left off. A MEMBER: a guest (the
  // hop's absorb failed, so this phone has no name here yet) keeps it waiting
  // — Spotify badges your own picks — and joining picks it back up here.
  if (pendingSpotifyOpen && ctx.meName) {
    const auto = pendingSpotifyOpen === 'connect';
    pendingSpotifyOpen = false;
    openSettings();
    router.push('settings');
    openSubviewByKey('sub:spotify', ctx, settingsActions);
    router.push('sub:spotify');
    // They already pressed Connect on the other host. Do not make them press it
    // again — the hop is our plumbing, not their errand.
    if (auto && !spotify.isConnected()) {
      spotify.connect().catch((e) => {
        showToast($('toast-root'), String(e.message || e), 6000);
      });
    }
  }
}

// ---- the warm open (2026-09-23) --------------------------------------------------
// STRICT by design (round 4 — the coordinator's call the day before the
// festival: fewer moving parts beats clever reconciliation). A warm open
// paints only EXACTLY the wall the person left: a name this device claimed
// in the crew, the crew's cached doc, the saved festival listed in the
// CACHED catalog (a crew's own festival: in its locally stored list), and
// that festival's file in hand. Anything missing and boot takes the ordinary
// path and waits for the network, as it always did. So a warm open never
// switches festivals, never writes the saved choice and never loads a
// different festival — the round-3 reconciliation that did those things is
// gone, with the bugs it grew (a note re-aimed into another festival, a
// fallback confirmed before the facts arrived, a request under Stay offline).
//
// The ADMITTED festival — `{ fid, fest }`, its id and its file — when this
// device can paint that wall now; null when it cannot. The admission travels
// into activation as it is (enterApp → activateCrew's `festival`): the live
// catalog can land while this is still reading the cache, and nothing after
// this point may re-decide the festival on it (Codex round 4, 2026-09-23).
let warmMiss = null; // why the last canOpenWarm said no (usage: warm_open)
async function canOpenWarm(token) {
  warmMiss = null;
  if (!crew.me(token)) { warmMiss = 'no_member'; return null; }
  if (!state.cachedDoc(token)) { warmMiss = 'no_cached_doc'; return null; }
  const saved = getLS(state.LS.fest(token));
  if (!saved) { warmMiss = 'no_saved_fest'; return null; } // no saved choice: which wall was "left" is not known
  if (!(await festivalIndexFromCache())) { warmMiss = 'no_cached_catalog'; return null; }
  const listed = FESTIVAL_INDEX.some((f) => f.id === saved && !f.custom);
  // A crew's own festival: the locally stored list IS its file.
  const fest = listed
    ? await festivalFromCache(saved)
    : cachedCustomFestivals(token).find((f) => f && f.id === saved);
  if (!fest) warmMiss = 'no_cached_fest_file';
  return fest ? { fid: saved, fest } : null;
}

// After a warm paint (and whenever "Stay offline" is switched back off) the
// network may only REFRESH what is on screen — never change which festival
// is showing. Stay offline is read at the moment each request would fire:
// while it is on, nothing is asked; switching it off runs this again.
//   - The festival file on screen (network-first through the worker, as
//     ever — a data push still reaches an online phone on this very open).
//   - The catalog, for later switches. If the live catalog no longer lists
//     the festival on screen, it STAYS on screen: the next cold open resolves
//     it, with its usual toast. Moving someone's wall under them — with a note
//     half-typed — is the worse failure.
//   - The crew's own festivals: rejoin the replaced catalog, then fresh.
//   The crew doc needs nothing here: enterApp's poll is its path.
function freshenFromNetwork(token, catalog, current) {
  const live = () => current() && state.getCrewToken() === token;
  const online = () => !appSettings().stayOffline;
  if (!online()) return;
  refreshFestivalFile(state.activeFestivalId);
  (async () => {
    await catalog();
    if (!live()) return;
    mergeCustoms(cachedCustomFestivals(token)); // the live list replaced the cached one wholesale
    if (!online()) return;
    const fresh = await fetchCustomFestivals(token);
    if (live()) applyFreshCustoms(fresh);
  })().catch((e) => { console.warn('warm open: catalog', e); record('warm-open:catalog', e); });
}

// A festival file, fresh from the network. The file is shared by every crew
// at that festival, so a changed one is kept, its computed days forgotten,
// and whichever wall is SHOWING that festival now repaints — whatever crew's
// open happened to ask (Codex round 3, new B: A's answer landed while B was
// on screen, and B's identical answer then changed nothing).
function refreshFestivalFile(fid) {
  festAskedAt = Date.now();
  fetchFestivalFile(fid).then((fest) => {
    if (!fest || JSON.stringify(fest) === JSON.stringify(state.FESTIVALS[fid])) return;
    state.FESTIVALS[fid] = fest;
    state.forgetComputedDays(fid);
    if (state.activeFestivalId === fid) { applyFestTheme(); repaintFromRemote(); }
  }).catch((e) => { console.warn('warm open: festival file', e); record('warm-open:fest-file', e); });
}

// The same refresh when a phone left open comes back to the page (v116,
// LEDGER follow-up 52): a pocket phone stays open on the wall for days, and
// a set-times drop used to reach it only once it was closed and opened
// again. At most once in five minutes (every boot asks for the file it
// opens, so the clock starts at load); never under Stay offline; never while
// something is in progress (a crew being made, a join, a share) — the next
// resume asks instead. A crew's own festival has no file to ask for: its
// list is the crew's (applyFreshCustoms).
const FEST_REFRESH_MS = 5 * 60 * 1000;
let festAskedAt = Date.now();
function refreshFestivalOnResume() {
  if (document.visibilityState !== 'visible') return;
  if (Date.now() - festAskedAt < FEST_REFRESH_MS) return;
  if (appSettings().stayOffline) return;
  const fid = state.activeFestivalId;
  if (!fid || !state.getCrewToken() || $('screen-app').style.display === 'none') return;
  if (document.body.dataset.busy || document.body.dataset.sharing) return;
  if (!FESTIVAL_INDEX.some((f) => f.id === fid && !f.custom)) return;
  refreshFestivalFile(fid);
}
document.addEventListener('visibilitychange', refreshFestivalOnResume);

// The crew's own festivals, fresh from the server. One that changed is a data
// push like any other: its computed days go, and if it is on screen the wall
// repaints (Codex review, 2026-09-23 — 8:00 PM live, 9:00 PM on screen).
function applyFreshCustoms(list) {
  const ids = list.filter((f) => f && f.id).map((f) => f.id);
  const before = new Map(ids.map((id) => [id, JSON.stringify(state.FESTIVALS[id] || null)]));
  mergeCustoms(list);
  let onScreen = false;
  for (const [id, was] of before) {
    if (JSON.stringify(state.FESTIVALS[id] || null) === was) continue;
    state.forgetComputedDays(id);
    if (id === state.activeFestivalId) onScreen = true;
  }
  if (onScreen) { applyFestTheme(); repaintFromRemote(); }
}

// ---- lost states (spec F16) --------------------------------------------------------
// A link that doesn't resolve gets a real screen with a way forward — never a
// silent fall to landing (FLOW-3). `gone` = the server said 404 (deleted or
// retyped). Otherwise: offline OR a server error — and the copy must not
// blame the user's connection for the server's problem (audit re-run finding:
// a 500 used to read as "you're offline" while navigator.onLine was true).
function renderBadLink(token, { gone, malformed }) {
  show('screen-badlink');
  document.title = 'Festival Navigator';
  $('badlink-msg').textContent = malformed
    // The commonest cause by far: a chat app clipped the link, or only half of
    // it got pasted. Name that, and give them the one thing that fixes it.
    ? 'That crew link looks cut off — messaging apps sometimes clip long links. Paste the whole thing here, ending in a long jumble of letters.'
    : gone
      ? 'It may have been retyped, or the crew was deleted. Ask your crew for a fresh link and paste it here.'
      : (navigator.onLine
        ? 'The crew service hit an error — it’s not you, and your link is probably fine. Try again in a minute.'
        : 'You’re offline and this crew isn’t saved on this device yet. Reconnect, then open the link again.');
  if (gone) { crew.forgetCrew(token); forgetFiles(token); } // dead crews don't haunt the landing list
  else if (!malformed) $('badlink-input').value = crew.crewLink(token, null, null, null, null, { origin: crew.pageOrigin() }); // a link a person reads: never the iOS app's own origin
  else $('badlink-input').value = ''; // nothing worth pre-filling from a broken link
  $('badlink-status').textContent = '';
  $('badlink-open').onclick = () => {
    const m = ($('badlink-input').value || '').match(/g=([A-Za-z0-9_-]{20,40})/);
    if (!m) { $('badlink-status').textContent = 'That doesn’t look like a crew link — it has a #g= part.'; return; }
    const target = `#g=${m[1]}`;
    if (location.hash === target) boot();
    else location.hash = target; // hashchange boots
  };
  $('badlink-home').onclick = () => { history.replaceState(null, '', '/'); renderLanding(); };
}

// The last-resort screen (FLOW-4): an exception escaping boot/enterApp used
// to leave every screen display:none — a permanently blank page.
// `offline` ({ festName, token }): not a crash — the phone has no signal and
// does not hold the festival yet. The screen says that, and tries again by
// itself while it is up (2026-10-01).
const FATAL_WORDS = 'The app hit an error while loading. Your picks are safe on this device.';
function renderFatal({ offline = null } = {}) {
  try {
    if (openPending && offline) openPending.offline = true;
    show('screen-error');
    if (offline && !offlineTries) track('calm_screen', { step: 'shown' });
    document.title = 'Festival Navigator';
    // The buttons first: if anything below throws, the last-resort screen
    // still has working buttons.
    $('error-retry').onclick = () => location.reload();
    // Your festivals means it: an automatic retry already under way is cancelled
    // with the timer, or it would land its wall — or the calm screen — over
    // the crews a moment later (v107 final review).
    $('error-home').onclick = () => { stopOfflineRetry(); bootGeneration++; history.replaceState(null, '', '/'); renderLanding(); };
    $('error-home').style.display = ''; // index.html's watchdog hides it while no app is running
    const msg = $('error-msg'); // absent from an older index.html (an old worker's shell)
    if (msg) {
      msg.textContent = !offline ? FATAL_WORDS
        : appSettings().stayOffline
          ? `${offline.festName} isn’t saved on this phone yet, and Stay offline is on. Tap Try again once you have signal.`
          : `${offline.festName} isn’t saved on this phone yet, and it can’t be reached right now — usually no signal. It opens by itself as soon as it can.`;
    }
    if (offline) startOfflineRetry(offline.token, offline.fid);
  } catch { /* even the error screen failed — nothing safe left to render */ }
}

// No signal at boot (2026-10-01). A boot that cannot reach a festival this
// phone has never held throws this; boot records it as `boot:offline` (still
// paged red: a friend is locked out of their festival) and shows the calm
// screen, which re-boots this crew when signal plausibly came back — the
// browser says online, the phone comes back to the app, or a backoff timer
// (iOS on a connected-but-dead festival network never says online).
// `doc`: the crew doc this open already had. A guest's is never on disk (only
// a member's writes persist it), so a retry that cannot fetch it again falls
// back to this one instead of the bad-link screen (v107 review).
let offlineDoc = null;
let offlineUnshown = null; // { token, fid }: a festival saved by the failed entry, never on screen
function offlineBoot(festName, token, cause, fid = null, doc = null) {
  const e = new Error(`${festName} unreachable`);
  e.offline = { festName, token, fid };
  e.cause = cause;
  if (doc) offlineDoc = { token, doc };
  return e;
}
// An entry from the join screen (a name tapped, Look around) that cannot
// reach its festival gets the same calm screen as a boot that could not.
function failedEntry(kind, e) {
  const off = e && e.offline ? e.offline : null;
  if (!off) record(kind, e);
  else if (!offlineTries) record('boot:offline', e.cause || e);
  renderFatal({ offline: off });
}
const OFFLINE_RETRY_MS = [15000, 30000, 60000, 120000];
let offlineTries = 0;    // re-boots since the calm screen first showed; only the first is reported
let offlineRetry = null; // the armed retry: { timer, off }
function stopOfflineRetry() {
  const r = offlineRetry;
  offlineRetry = null;
  if (!r) return;
  clearTimeout(r.timer);
  r.off();
}
function startOfflineRetry(token, fid = null) {
  stopOfflineRetry();
  if (appSettings().stayOffline) return; // they chose no network: Try again is theirs to press
  const r = { timer: null, off: () => {} };
  const again = () => {
    if (offlineRetry !== r) return;
    stopOfflineRetry();
    const screen = $('screen-error');
    if (!screen || screen.style.display === 'none') return;
    track('calm_screen', { step: 'retried' });
    // A later boot does not resume the active crew on a bare URL, so name it,
    // with the festival a first visit's link asked for (its activation never
    // ran to save it). A link already naming this crew stays as it is: its
    // view, its &me, its plan are all still wanted (v107 review).
    if (crew.tokenFromHash() !== token) history.replaceState(null, '', crew.crewLink(token, fid));
    boot();
  };
  const onOnline = () => again();
  const onVisible = () => { if (document.visibilityState === 'visible') again(); };
  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onVisible);
  r.off = () => {
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisible);
  };
  r.timer = setTimeout(again, OFFLINE_RETRY_MS[Math.min(offlineTries, OFFLINE_RETRY_MS.length - 1)]);
  offlineTries++;
  offlineRetry = r;
}

// ---- boot -----------------------------------------------------------------------
let bootGeneration = 0;
let firstBoot = true; // cold start resumes the active crew; later boots don't (note 2)
let pendingFestHint = null; // &f= from the opened invite link, consumed by enterApp
let pendingMeHint = null; // &me= from a personal invite link, consumed by renderJoin
let pendingShowHint = null; // &show= — the view a share link carries (v92), consumed by enterApp
let pendingViewHint = null; // &view= — Board or List (Phase 1), consumed by enterApp beside it
let pendingPlanOpen = null; // &plan=<date> — the plan's Share link, consumed by enterApp (planOpenFor)
let pendingSpotifyOpen = false; // &sp=1 from the canonical-domain hop (SPOT-1)
export async function boot() {
  closeShowMenu({ instant: true }); // a boot rebuilds the wall: a menu over the old one goes with it
  stopOfflineRetry(); // one boot at a time: a retry armed for an earlier one never fires over this one
  const gen = ++bootGeneration;
  const current = () => gen === bootGeneration;
  const isFirst = firstBoot;
  firstBoot = false;
  openPending = { pageLoad: isFirst, warm: false, offline: false };
  festViewPending = true;
  letGoOfWallPlace(); // no Settings survives a boot (router.reset, next line)
  resetLayers();
  // Capture before any await: enterApp's replaceState strips the hash to #g=.
  pendingFestHint = crew.festFromHash();
  pendingMeHint = crew.meFromHash();
  pendingShowHint = crew.showFromHash();
  pendingViewHint = crew.viewFromHash();
  pendingPlanOpen = crew.planFromHash();
  pendingJoin = null; // a guest's question belongs to the wall it was asked on
  // sp=1 -> reopen the drill. sp=connect -> reopen it AND continue the connect
  // the person already asked for on the other host.
  const spMatch = /[#&]sp=(connect|1)(?:&|$)/.exec(location.hash || '');
  pendingSpotifyOpen = spMatch ? spMatch[1] : false;
  // The me link is a MASTER KEY: capture and strip it synchronously, before
  // the first await can leave it sitting in the address bar and history while
  // the network dawdles (Codex gate, P1). Routed before crew links; a broken
  // one says so — same contract as broken crew links. A URL carrying BOTH a
  // person and a crew token is a canonical-host hop (Spotify OAuth): the
  // strip keeps the crew part so the connect flow continues after the absorb.
  const personToken = crew.personFromHash();
  const personLinkBroken = crew.hashHasBrokenPersonLink();
  const hopCrewToken = personToken ? crew.tokenFromHash() : null;
  if (personToken || personLinkBroken) {
    history.replaceState(null, '', hopCrewToken ? `/#g=${hopCrewToken}` : '/');
  }
  try {
    // The catalog leaves now and nothing waits on it alone: a crew boot sends
    // its own two requests beside it (below). Each branch that renders from
    // the catalog awaits it first. Under "Stay offline" it leaves only when a
    // branch actually needs the network (2026-09-23): a warm open asks the
    // network for nothing.
    const fetchCatalog = () => loadFestivalIndex().catch(() => { /* offline with cache: proceed */ });
    let catalogRequest = appSettings().stayOffline ? null : fetchCatalog();
    const catalog = () => catalogRequest || (catalogRequest = fetchCatalog());

    if (personLinkBroken) {
      await catalog();
      if (!current()) return;
      renderLanding();
      showToast($('toast-root'), 'That link looks cut off — copy it again from your other device.', 6000);
      return;
    }
    if (personToken && !hopCrewToken) { await catalog(); await restoreFromMeLink(personToken, current); return; }
    // Quiet absorb — from the hop URL, or from a previous boot's absorb that
    // failed offline (the token waits in sessionStorage: session-scoped
    // master-key hygiene, dies with the tab, never re-enters a URL). Landing
    // on the canonical host with one crew and none of the rest is how a
    // whole map "disappeared" (2026-07-14); a swallowed absorb failure would
    // re-open that trap wearing an offline costume (Codex round 4, P2).
    const pendingAbsorb = personToken && hopCrewToken
      ? personToken
      : (() => { try { return sessionStorage.getItem('fn_pending_absorb'); } catch { return null; } })();
    if (pendingAbsorb) {
      // Park FIRST, synchronously: the URL is already stripped, so if a newer
      // boot supersedes this one mid-fetch, the parked copy is the only one
      // left anywhere (Codex round 5, P2). Success — by whichever generation
      // survives — clears it.
      try { sessionStorage.setItem('fn_pending_absorb', pendingAbsorb); } catch { /* private mode — me link reopens */ }
      let fetched = null;
      let failed = false;
      try { fetched = await crew.fetchPerson(pendingAbsorb); } catch { failed = true; }
      // The generation guard comes BEFORE any mutation: a stale response
      // must not replace the device's identity after a newer boot started
      // (Codex round 4, P1 — same law as restoreFromMeLink).
      if (!current()) return;
      if (fetched) {
        // Quiet absorb unions the boards but never DETHRONES an identity the
        // destination already holds — replacing is the explicit me-link
        // restore's job, not a side effect of connecting Spotify.
        absorbPersonDoc(pendingAbsorb, fetched, { replaceIdentity: false });
        try { sessionStorage.removeItem('fn_pending_absorb'); } catch { /* fine */ }
      } else if (failed) {
        showToast($('toast-root'), 'Couldn’t bring your other boards over yet — they’ll follow once you’re online.', 6000);
      } else {
        // The server SAID the person doesn't exist — retrying a dead link
        // every boot would just re-toast forever.
        try { sessionStorage.removeItem('fn_pending_absorb'); } catch { /* fine */ }
      }
    }

    // Every branch re-checks it is still the current boot after its await: a
    // boot superseded meanwhile (the person opened a crew) renders nothing
    // over the newer wall (Codex round 4, 2026-09-23 — inherited from main).
    if (location.hash === '#new') { await catalog(); if (current()) renderCreate(); return; }
    // A crew link that is present but malformed (truncated by a chat app, half
    // pasted) must say so. Falling through to the landing page told the person
    // nothing at all — the app quietly acting as if they had never clicked.
    if (crew.hashHasBrokenToken()) { renderBadLink('', { gone: false, malformed: true }); return; }
    const token = crew.bootTokenFor(crew.tokenFromHash(), crew.activeCrewToken(), isFirst || inSample()); // the sample's address names no crew: every boot there is of the sample
    if (!token) { await catalog(); if (current()) renderLanding(); return; }

    // The warm open (2026-09-23). When this phone can paint EXACTLY the wall
    // the person left (canOpenWarm), it paints it NOW and the network lands
    // the ordinary way whenever it answers: enterApp's poll is the
    // remote-change path (repaint, chips, an open sheet), and our API's JSON
    // 404 is still the crew-gone path — one poll after the first paint rather
    // than before it, which is the trade. At Pier 80 the network hangs rather
    // than fails, and the path below spent up to ~16 s of loader on files that
    // were already here. Anything short of that exact wall takes the path
    // below and waits, as it always did.
    const admitted = await canOpenWarm(token);
    // Only a boot that is still the page's says how its open went.
    if (current()) track('warm_open', admitted ? { result: 'hit' } : { result: 'miss', miss_reason: warmMiss || undefined });
    if (admitted) {
      if (!current()) return;
      if (openPending) openPending.warm = true;
      await enterApp(token, state.cachedDoc(token), current, Promise.resolve(cachedCustomFestivals(token)), { warm: admitted });
      if (current()) freshenFromNetwork(token, catalog, current);
      return;
    }

    // The crew doc and the crew's own festivals leave beside the catalog, so
    // a network that hangs costs the slowest wait (8 s), never the sum of
    // three. The customs merge later, in enterApp, once the catalog is in.
    const customs = fetchCustomFestivals(token);
    let doc = null;
    let gone = false;
    const fetched = crew.fetchCrew(token).then((d) => { doc = d; gone = d === null; }, () => { /* network failure — try the cache below */ });
    await Promise.all([catalog(), fetched]);
    if (!current()) return;
    // A deleted crew is deleted NOW — don't re-enter the app on a stale
    // cached doc just to bounce out one sync later (Codex trailing review).
    if (gone) { renderBadLink(token, { gone: true }); return; }
    if (!doc) doc = state.cachedDoc(token);
    // The calm screen's retry, still without signal: the doc this page had.
    if (!doc && offlineDoc && offlineDoc.token === token) doc = offlineDoc.doc;
    if (!doc) { renderBadLink(token, { gone }); return; }
    // A first visit whose catalog never arrived: activation needs one, and
    // its absence is the network (index.json is precached for every phone a
    // worker controls), not a fault — so the calm screen, not a crash
    // (2026-10-01; it threw from defaultFestivalId on an empty list).
    if (!FESTIVAL_INDEX.length && !(await festivalIndexFromCache())) {
      throw offlineBoot('Your festival', token, Object.assign(new Error('festival catalog unreachable'), { network: true }), pendingFestHint, doc);
    }
    if (!current()) return;
    let recognized = null;
    if (!crew.me(token)) {
      recognized = recognizeOnOpen(token, doc);
      if (recognized) crew.setMe(token, recognized);
      // Wall first (v92): a phone the crew does not know opens onto the wall
      // as a guest, and is asked its name when it taps an artist. Two still
      // ask first, as they always did: a personal link (it names who it is
      // for — "this link is yours"), and a phone that IS in the crew but
      // cannot be told which member (walking it in as a guest would read as
      // the app forgetting it).
      else if (pendingMeHint || crew.personInCrew(crew.myPerson(), token, doc)) { renderJoin(token, doc); return; }
    }
    await enterApp(token, doc, current, customs, { recognized });
  } catch (e) {
    console.error('boot failed', e);
    // The worst failure the app can have, and a CAUGHT one never reaches the
    // global hooks — so it names itself (DESIGN §1: before v88 the crash
    // that locks a friend out was the one Diagnostics could not see).
    // A boot a newer one already replaced (a hashchange mid-boot) was never
    // on screen: still worth knowing, but not "the app won't open".
    // No signal and no copy of the festival is its own kind, reported once
    // per stretch of the calm screen rather than once per automatic retry.
    const offline = e && e.offline ? e.offline : null;
    if (!current()) { if (!offline) record('boot:superseded', e); } // a retry left behind is not news
    else if (!offline) record('boot', e);
    else if (!offlineTries) record('boot:offline', e.cause || e);
    if (current()) renderFatal({ offline });
  }
}

// Everything that renders identity/state repaints together — the dock avatar
// was the one holdout showing a stale color (audit 1.5). The remote-change
// path, and the warm open's fresh festival file takes it too.
// A sheet whose step is still moving (stepSwapper: the Invite sheet's) holds
// it: the add's own poll brings the new person straight back, and a whole
// wall's repaint inside the step froze the sheet's height travel, then
// dropped it 52px in one frame (the review of the v115 head). The wall is
// behind the dimmed backdrop, so waiting for the step to land costs nothing
// anyone sees; never longer than the swapper's own bound.
let repaintHeld = false;
function repaintFromRemote() {
  const moving = document.querySelector('.sheet.stepping');
  if (moving && typeof MutationObserver === 'function') {
    if (repaintHeld) return;
    repaintHeld = true;
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      watch.disconnect();
      clearTimeout(cap);
      repaintHeld = false;
      repaintFromRemote();
    };
    const watch = new MutationObserver(() => { if (!moving.classList.contains('stepping')) go(); });
    watch.observe(moving, { attributes: true, attributeFilter: ['class'] });
    const cap = setTimeout(go, GROW_MS * 3 + 50);
    return;
  }
  repaintWall(); renderPersonChips(); renderYou(); refreshOpenSheet(); refreshCrewShown();
}

// ---- wiring ----------------------------------------------------------------------
export function init() {
  startOutbox();
  sync.initSync({
    onRemoteChange: repaintFromRemote,
    onCrewGone: (token) => {
      // The server said this crew no longer exists — a dead row on the
      // landing list would just 404 again (FLOW-3).
      crew.forgetCrew(token); forgetFiles(token);
      // A late answer about a crew you have since left (a warm open's first
      // poll, answering after you opened another crew): forget it, but the
      // crew on screen stays on screen (Codex review, 2026-09-23).
      if (state.getCrewToken() !== token) return;
      renderLanding();
      showToast($('toast-root'), 'That crew link no longer works — removed from your festivals.', 6000);
    },
    // A limit/validation rejection stops the retry loop (sync.js) — the
    // human hears the server's own reason instead of a forever-gray dot.
    // The server's reason is a sentence fragment as often as not, so punctuate
    // it here rather than running two sentences together ("...hit a limit Your
    // changes are safe").
    // One edit the crew won't take (`edit`, sync.js sendApart): everything else
    // went, so say which one stayed and what to do about it. The server's own
    // reason for a note is a line of code, so it goes in the report, not here.
    onSyncBlocked: (reason, edit = null) => {
      if (edit) {
        const [kind, name] = edit.path;
        const mine = kind === 'people' && name === ctx.meName;
        const full = `This crew is full (${ACTIVE_PEOPLE_MAX} people max)`;
        showToast($('toast-root'), kind !== 'people' ? 'One change can’t be sent, so it stays on this phone. Everything else is in.'
          : /crew is full/.test(reason) ? `${full}, so ${mine ? 'your picks stay' : `${name} stays`} on this phone.`
            : mine ? `This crew already has a ${name}. In Settings, tap “Not you? Switch” if that’s you, or “Rename me”. Your picks are safe here.`
              : `${name} can’t be added to this crew. Everything else is in.`, 9000);
        return;
      }
      const said = /[.!?]$/.test(reason.trim()) ? reason.trim() : `${reason.trim()}.`;
      showToast($('toast-root'), `${said} Your picks are safe on this phone — they'll sync as soon as the crew has room.`, 8000);
    },
  });

  window.addEventListener('fn:new-build', showNewBuildStrip);
  // A localStorage write that fails is the one way a pick can vanish without a
  // trace: the edit is in memory, the push is 1.2s away, and the on-disk copy
  // that would survive a reload never happened. It used to console.warn. Now
  // the person holding the phone finds out.
  onStorageWriteFail(() => {
    showToast($('toast-root'), 'This phone’s storage is full, so picks can’t be saved offline. They still sync while you have signal.', 9000);
  });

  // Browser navigation models the layer stack (FLOW-2): back closes the top
  // layer, forward re-opens it, refresh restores it (spec F10).
  router.registerKind('settings', () => openSettings(), () => closeSettings());
  // A guest's Settings has no door to the member-only drills (v92) — and a
  // history entry or a refresh must not open one either (review, 2026-09-25):
  // it lands on Settings itself.
  const MEMBER_ONLY = new Set(['sub:bulk', 'sub:spotify', 'sub:add-fest']);
  router.registerKind('sub:', (key) => {
    openSettings();
    if (!ctx.meName && MEMBER_ONLY.has(key)) return;
    openSubviewByKey(key, ctx, settingsActions);
  }, () => openSettings());
  router.registerKind('view:', (key) => {
    const bar = key.indexOf('|');
    if (key.slice('view:'.length, bar) !== ctx.fid) return;
    const hit = model.findNote(state.crewDoc, ctx.fid, key.slice(bar + 1));
    if (hit && hit.note.file) showFile({ ...hit, inThread: router.current().some((k) => k.startsWith('sheet:')) });
  }, () => closeViewer());
  router.registerKind('sheet:', (key) => {
    refreshCtx();
    if (key === 'sheet:all') openAllNotes(ctx);
    else if (key === 'sheet:share') openShareMoment();
    else if (key === 'sheet:add-member') { if (ctx.meName) openAddMember(); } // a guest adds nobody (v92)
    else if (key === 'sheet:import') openImport(); // your picks only: a member's sheet (it opens nothing for a guest)
    else if (key === 'sheet:fest') openFestNotes(ctx, onNotesChange);
    else if (key.startsWith('sheet:day:')) openDayNotes(key.slice('sheet:day:'.length), null, ctx, onNotesChange);
    else if (key.startsWith('sheet:notes:')) {
      const d = decodeNotesKey(key);
      if (d) openArtistSheet(d.artist, ctx, onNotesChange, d.occ);
    }
  }, () => closeSheet());
  window.addEventListener('popstate', (e) => router.onPopState(e.state));
  // The system Back with the join shelf up takes the shelf down (v92): the
  // question is dropped, the wall is where it was.
  window.addEventListener('popstate', (e) => {
    if (e.state && e.state.joinShelf) return;
    if (leaveShelf('back')) return;
    // A shelf this module no longer holds (never in practice): take it down.
    if (joinShelf()) { pendingJoin = null; closeSheet(); }
  });
  $('search-input').addEventListener('input', (e) => {
    ctx.query = e.target.value;
    unzoom({ instant: true, why: 'wall switched' });
    renderWall($('wall-root'), ctx);
    renderDayNav(); // scrollspy re-wires against the filtered day blocks (gate F8)
    measureStickyChrome(); // search mode drops the stage strip — jump offset shrinks
  });
  // A late font changes how wide the days and NOW draw, and so where their
  // row rests (the corners' refit does the same, wall.js). The row's own box
  // may not change size, so its resize watch would not see it. (Our plan
  // watches its own boxes: WebKit's event came before the font's layout.)
  if (document.fonts && typeof document.fonts.addEventListener === 'function') {
    document.fonts.addEventListener('loadingdone', () => { NOW_DOORS.forEach(([, row]) => restDayRow($(row))); });
  }
  // The dock's height moves on its own — a late font, the NOW tab stepping
  // aside for the peek, whatever the dock comes to hold — and the plan stands
  // on it and the page's padding follows it. Watch the box itself rather than
  // each cause (a browser run once caught the peek 1px under a dock that had
  // grown after the last measure).
  if (typeof window.ResizeObserver === 'function') {
    new window.ResizeObserver(() => { measureFoot(); refitPlanShelf(); }).observe($('dock'));
  }
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      measureStickyChrome();
      refitPlanShelf();
      measureFoot();
      // Each scroller clamps its own scrollLeft during a resize, which can
      // desync the mirrored columns from the strip (Kevin's wide-screen
      // wonk screenshot, 2026-07-12) — re-mirror each group to its first.
      // Groups are wall.js's (`data-sync`, no key = one group): a rotation
      // must not drag Friday's venue-night room to Thursday's position.
      // Day scrollers only: the stage strip follows its grid by transform
      // (wall.js followStrip) and is never scrolled itself.
      const leads = new Map();
      for (const sc of document.querySelectorAll('#wall-root .times-scroll')) {
        if (isStripScroller(sc)) continue;
        const key = sc.dataset.sync || '*';
        if (!leads.has(key)) leads.set(key, sc.scrollLeft);
        else if (sc.scrollLeft !== leads.get(key)) sc.scrollLeft = leads.get(key);
      }
    }, 150);
  });
  const sortCtl = createSortControl({ initial: ctx.sort, onChange: (v) => { ctx.sort = v; repaintWall(); } });
  $('sort-control').appendChild(sortCtl.el);
  const dock = $('dock');
  // The search field hides the dock while it has focus (the keyboard is up)
  // and Our plan's peek with it; blur brings both back. Each is a change in
  // whether the peek's NOW can be seen, so the one-NOW rule reads it again —
  // or a query cleared in the field left the dock's NOW beside the peek's
  // after the blur (Codex, 2026-09-26).
  $('search-input').addEventListener('focus', () => { dock.classList.add('hidden'); $('screen-app').classList.add('searching'); paintNowTabs(); });
  $('search-input').addEventListener('blur', () => { dock.classList.remove('hidden'); $('screen-app').classList.remove('searching'); measureFoot(); paintNowTabs(); });
  // Our plan waits for the card above the dock — the welcome, the bring-your-
  // picks offer — and rises when it has gone (one thing at a time down there).
  // Both mount into #screen-app and leave by being removed, so their coming
  // and going is the whole signal. The Spotify pill stands above the card
  // (foot.js measureOffer): on its arrival, whenever its size changes (its
  // text changes after an answer), and whenever the floor is measured.
  let offerSize = null;
  const watchOffer = () => {
    if (offerSize) { offerSize.disconnect(); offerSize = null; }
    const card = $('screen-app').querySelector(':scope > .bring-offer');
    if (card && typeof window.ResizeObserver === 'function') {
      offerSize = new window.ResizeObserver(() => measureOffer());
      offerSize.observe(card);
    }
    measureOffer();
  };
  const Observer = typeof window !== 'undefined' ? window.MutationObserver : undefined;
  if (typeof Observer === 'function') {
    const isCard = (n) => n.nodeType === 1 && n.classList.contains('bring-offer');
    new Observer((records) => {
      if (records.some((r) => [...r.addedNodes, ...r.removedNodes].some(isCard))) { paintPlan(); watchOffer(); }
    }).observe($('screen-app'), { childList: true });
  }
  watchOffer();
  // The "you" slot opens the people menu (2026-09-26) — a guest's dashed +
  // too, whose menu ends in Join the crew. Jump to top retired with no door
  // (PEOPLE-BUILD.md): its real job was reaching the people row.
  for (const [wrapId, youId] of YOU_SLOTS) $(youId).addEventListener('click', () => toggleHighlight($(wrapId)));
  // The pill holds what the day row can spare (pillCap), and the row changes
  // under it: NOW arrives or leaves on the minute tick, a repaint rebuilds
  // the tabs, a phone turns. Each refits a pill that is up (Codex's review of
  // a1612a0: NOW arriving after a three-disc pill could not be whole at 320).
  // NOW's coming and going is its `hidden` since v103 (it never leaves the
  // row), so that is watched as well as the row's children — without it a
  // pill kept the room NOW had asked for after NOW had gone, and the other way
  // round (the CI red of v103's first head).
  const refitPill = () => { if ((ctx.filterPeople || []).length) paintSlots(); };
  const Watch = typeof window !== 'undefined' ? window.MutationObserver : undefined;
  if (typeof Watch === 'function') {
    const rows = new Watch(refitPill);
    for (const [, , rowId] of YOU_SLOTS) if ($(rowId)) rows.observe($(rowId), { childList: true });
    for (const [id] of NOW_DOORS) if ($(id)) rows.observe($(id), { attributes: true, attributeFilter: ['hidden'] });
  }
  let refitTimer = 0;
  window.addEventListener('resize', () => { clearTimeout(refitTimer); refitTimer = setTimeout(refitPill, 160); });
  for (const [id] of NOW_DOORS) $(id).addEventListener('click', jumpToNow);
  for (const [id, dir] of SEASON_STEPS) { const b = $(id); if (b) b.addEventListener('click', () => stepSeason(dir)); }
  const openSettingsLayer = () => { openSettings(); router.push('settings'); };
  $('gear-btn').addEventListener('click', openSettingsLayer);
  // The fest name opens the show menu when the fest has rooms to choose
  // between, and Settings when it does not (MODEL-V4 §3.1).
  for (const [wrapId, linkId] of SHOW_MENUS) {
    $(linkId).addEventListener('click', () => {
      const wrap = $(wrapId);
      const pop = wrap && wrap.querySelector('.sort-pop');
      if (!pop) { openSettingsLayer(); return; }
      if (openMenu && openMenu.pop === pop) closeShowMenu();
      else openShowMenu(wrap, $(linkId), pop);
    });
  }
  // A tap outside closes it, like every other popover in the app, and the tap
  // still does its job (a day tab, NOW, the +, Notes) — except on a card, the
  // rule a guest's close-tap follows (v92): the menu stays up while you
  // choose, so the tap that puts it away is often a tap on the wall, and a
  // pick under your name on the way out is a write nobody meant. A card on
  // the wall or grown in the zoom only closes the menu.
  document.addEventListener('click', (e) => {
    if (!openMenu || openMenu.wrap.contains(e.target)) return;
    const onCard = e.target.closest && e.target.closest('#wall-root .card, #zoom-layer');
    closeShowMenu();
    if (onCard) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  // It is not a history layer: a Back or Forward with it open goes where it
  // always did, and the menu goes with the page — as it does when the page
  // is put away.
  window.addEventListener('popstate', () => closeShowMenu({ instant: true }));
  window.addEventListener('pagehide', () => { closeShowMenu({ instant: true }); dropPlan(); dropShares(); });
  $('fest-list-btn').addEventListener('click', goToFestList);
  $('notes-chip').addEventListener('click', () => { refreshCtx(); openAllNotes(ctx); track('notes_open', { target: 'all' }); router.push('sheet:all'); });
  $('create-go-btn').addEventListener('click', () => batchCreateFlow($('create-name-input').value.trim()));
  $('create-back').addEventListener('click', () => { history.replaceState(null, '', '/'); renderLanding(); });
  $('create-back-2').addEventListener('click', () => renderCreate());
  // Enter submits every entry form (FLOW-13) — the keyboard's Go button on
  // mobile is the same event.
  const enterClicks = (inputId, btnId) => {
    $(inputId).addEventListener('keydown', (e) => { if (e.key === 'Enter') $(btnId).click(); });
  };
  enterClicks('create-name-input', 'create-go-btn');
  enterClicks('join-name-input', 'join-add-btn');
  enterClicks('badlink-input', 'badlink-open');
  const saved = appSettings();
  applyLowPower(saved.lowPower); // the switch alone: Reduce Motion stills things by itself (motion.js still)
  sync.setStayOffline(saved.stayOffline);
  // Poll every 25s normally; low power stretches to every 5 min (design 21h),
  // told by the clock, because a phone in a pocket may run no timers at all.
  const LOW_POWER_MS = 5 * 60 * 1000 - 5000; // the twelfth beat, even one that comes a hair early
  let askedAt = Date.now(); // the boot below asks for itself
  const due = () => !ctx.lowPower || Date.now() - askedAt >= LOW_POWER_MS;
  const askCrew = () => { askedAt = Date.now(); sync.pollSync(); };
  // A page nobody can see rests: every ask is the whole crew doc, battery and
  // data for news no one is reading. Not while this phone owes the crew
  // something (a pick that hasn't landed, the migration): this beat is what
  // sends it again.
  const resting = () => document.hidden && !ctx.migrationPending && !sync.toSend();
  setInterval(async () => {
    if (!due() || resting()) return;
    // Retry the one-shot migration until it lands (offline first-open case),
    // then unlock writes.
    if (ctx.migrationPending && navigator.onLine) {
      if (await sync.requestMigration()) {
        ctx.migrationPending = model.needsMigration(state.crewDoc);
        if (!ctx.migrationPending) { repaintWall(); applyWaitingPick(); }
      }
    }
    askCrew();
  }, 25000);
  document.addEventListener('visibilitychange', () => {
    // Back on screen, ask at once. Low power keeps its 5 minutes: coming back
    // sooner than that doesn't bypass them.
    if (!document.hidden && due()) askCrew();
    // Going away is the dangerous direction: a pick made inside the 1.2s
    // debounce dies with a backgrounded tab. Beacon it out before we lose the
    // chance — this is the last code that is guaranteed to run.
    if (document.hidden) sync.flushOnHide();
  });
  // pagehide covers the cases visibilitychange does not: bfcache, tab close,
  // and iOS Safari, where it is often the only one that fires at all.
  window.addEventListener('pagehide', () => sync.flushOnHide());
  window.addEventListener('hashchange', () => { closeSheet(); boot(); });
  window.addEventListener('online', () => { sync.pushSync(); updateMigrationBanner(); });
  // The dot goes gray the moment the radio does — not five minutes later at
  // the next poll (PS-3).
  window.addEventListener('offline', () => { sync.setSyncStatus('offline'); updateMigrationBanner(); });
  // Escape is universal back: pops the top layer through history so the
  // browser's back button and the keyboard always agree (FLOW-2). The show
  // menu is not a history layer — it is a popover, so Escape takes it first
  // and nothing below it moves.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (openMenu) { closeShowMenu(); return; }
    if (leaveShelf('escape')) return; // the shelf decides, busy or not (never a bare closeSheet)
    // An open Our plan comes after any sheet over it (a sheet paints above the
    // plan, so it is the top thing) and before the router's layers.
    if (planIsOpen() && !$('sheet-backdrop') && $('screen-app').style.display !== 'none') { closePlan(); return; }
    if (!router.requestClose()) closeSheet();
  });
  // Last-resort net (FLOW-4): an early crash used to leave every screen
  // display:none. Only fires when nothing is rendered — a background sync
  // hiccup must never nuke a working wall.
  window.addEventListener('error', () => { if (!anyScreenVisible()) renderFatal(); });
  window.addEventListener('unhandledrejection', () => { if (!anyScreenVisible()) renderFatal(); });
  // index.html's watchdog may have put its "still loading" screen up while
  // this app was on its way (a download slower than its 10 s net): the app is
  // here now, so its own loader takes over.
  $('screen-error').style.display = 'none';
  showBootLoader();
  keepFestivalForOffline();
  boot();
}

// A first visit fetches its festival before the worker controls the page, so
// the worker's data cache never sees it, and the next open on a dead network
// had nothing to fall back to (2026-10-01: the iPhone that could not open ACL
// had opened it fine the day before). Once BOTH have happened — the worker's
// first claim and a festival on the wall — the festival goes through the
// worker once, which keeps it. Never under Stay offline; never a crew's own
// festival (those live with the crew, not under /data/festivals).
let keepFestival = null;
function keepFestivalForOffline() {
  try {
    const sw = navigator.serviceWorker;
    if (!sw || sw.controller) return; // a controlled page fetched through the worker already
    keepFestival = { claimed: false, done: false };
    sw.addEventListener('controllerchange', () => {
      if (keepFestival) keepFestival.claimed = true;
      festivalKept();
    }, { once: true });
  } catch { /* no worker here: nothing to keep */ }
}
function festivalKept() {
  try {
    const k = keepFestival;
    if (!k || k.done || !k.claimed) return;
    const fid = state.activeFestivalId;
    if (!fid || !state.FESTIVALS[fid] || appSettings().stayOffline) return;
    if (FESTIVAL_INDEX.some((f) => f.id === fid && f.custom)) return;
    k.done = true;
    fetchFestivalFile(fid); // network-first through the worker, which stores it; never rejects
  } catch { /* a convenience: never the thing that throws */ }
}

init();
