// Sync (offline-first: local is instant, cloud catches up).
// Model: the remote crew document is the shared truth; our not-yet-pushed
// edits live in state.pendingChanges and always overlay on top of remote.
import * as state from './state.js';
import { isApiNotFound, me as myNameIn, myPerson } from './crew.js';
import { deepMerge, docOf } from './merge.js';
import { timeoutSignal as makeTimeoutSignal, errorText } from './util.js';
import { record, track } from './errlog.js';

// A sync that succeeded proves the network works and the radio is already
// awake: the moment crash reports waiting on this phone go out (js/errlog.js
// listens). An event rather than an import, so the sender stays the one
// module that decides whether anything may leave.
function announceSynced() {
  try { window.dispatchEvent(new window.Event('fn:synced')); } catch { /* no window (a test) */ }
}

let syncTimer = null, isSyncing = false, syncQueued = false;
let pushGen = 0; // bumped when a push APPLIES its merged doc — guards the poll race
let pollAfterPush = false; // afterServerWrite while a push was out: poll when it lands
// The newest server doc this phone has applied, per crew, as the pushGen its
// request LEFT at (a poll, or a push's answer). pushGen only rises, and
// afterServerWrite bumps it the moment an outside write is answered — so a
// request that left at that number or later carries that write: whatever it
// says about it (there, removed since, recoloured) is the server's word.
const heardAt = new Map(); // crew token → pushGen when the newest applied request left
function heard(token, gen) { if (!(heardAt.get(token) >= gen)) heardAt.set(token, gen); }
// Has this phone applied a doc that left after the write marked `mark`
// (afterServerWrite's return)? The Invite sheet's memory of an answered add
// asks this, and lets the add go once it is true (2026-09-26).
export function heardSince(token, mark) { return heardAt.get(token) >= mark; }
let onRemoteChange = () => {};
let onCrewGone = () => {};
let onSyncBlocked = () => {};

// The payload the server has already refused (400/413). A rejection like that
// is deterministic: re-sending the identical bytes gets the identical refusal.
// The old code "stopped the retry loop" only in its comment — pollSync still
// saw hasPending() and re-armed scheduleSync() every 25s, so one poisoned
// payload re-POSTed forever, re-toasting the same false reassurance and
// blocking every OTHER pending edit on the device behind it (finish pass,
// 2026-07-12).
//
// Remembering the exact refused payload (not just "we are blocked") is what
// keeps this from becoming a dead end: the moment the user changes ANYTHING,
// the payload differs, and we try again on our own. No stuck state to escape.
let refusedPayload = null;
let refusedFor = null; // the crew it was refused FOR — a refusal does not travel
const sig = (o) => JSON.stringify(o);
const isRefused = (payload, token) => refusedPayload !== null
  && refusedFor === token
  && sig(payload) === refusedPayload;
const clearRefused = () => { refusedPayload = null; refusedFor = null; };

// One refused edit never holds up the rest (2026-12-23). A push carries
// everything waiting, and the server takes all of it or none, so one edit it
// won't have used to stop every pick behind it: a queued array (2026-07-13), a
// playlist's fragment (2026-08-23), a note pasted from a PDF, a friend added
// offline whose name was taken. Now a refused push goes again in pieces
// (sendApart), all that can land lands, and only the edit itself stays, set
// aside here, until it changes or the crew does.
let aside = null; // { token, doc }
let toldAside = null; // the last set-aside the person heard about
const asideIn = (token) => (aside && aside.token === token ? aside.doc : null);
const owed = (token) => (asideIn(token) ? state.editsWithout(asideIn(token)) : state.pendingChanges);
const isOwed = (token) => Object.keys(owed(token)).length > 0;
const isStuck = (token) => isRefused(owed(token), token) || (!!asideIn(token) && !isOwed(token));
// Is there anything here the server would still take from this phone? Not a
// guest's queue (v92: it waits for its owner), and not an edit already refused,
// which waits for a change, here or in the crew.
export function toSend(token = state.getCrewToken()) {
  return !!token && state.mayWrite() && state.hasPending() && !isStuck(token);
}
const roster = () => sig(state.activePeople().map(([name]) => name).sort());
// After a push lands: what was set aside and has since been changed or sent is
// no longer waiting, and a crew whose people changed may take the rest.
function lookAgain(token, peopleChanged) {
  if (!asideIn(token)) return;
  const waiting = new Map(state.editsIn(state.pendingChanges).map((p) => [sig(p.path), sig(p.value)]));
  const held = state.editsIn(aside.doc).filter((p) => waiting.get(sig(p.path)) === sig(p.value));
  aside = held.length && !peopleChanged ? { token, doc: docOf(held) } : null;
}
// Something that may settle it has changed (a rename, picking as someone else).
export function tryAgain() { clearRefused(); aside = null; if (state.hasPending()) scheduleSync(); }
// "Stay offline" (manual, never auto-toggled): suppress every network
// attempt until switched off. Picks still save locally first, always.
let stayOffline = false;
export function setStayOffline(on) {
  stayOffline = !!on;
  if (stayOffline) setSyncStatus('offline');
}
// "This phone sends nothing" (Settings → Stay offline), as this page holds it —
// for a write that goes to the server outside this engine (the Invite sheet's add).
export function stayingOffline() { return stayOffline; }

export function initSync(opts) {
  if (opts && opts.onRemoteChange) onRemoteChange = opts.onRemoteChange;
  if (opts && opts.onCrewGone) onCrewGone = opts.onCrewGone;
  if (opts && opts.onSyncBlocked) onSyncBlocked = opts.onSyncBlocked;
}

// ONE observable sync state (PS-5): the dot, the settings label, and any
// future surface all read this — never a parallel computation that can lie.
let currentStatus = 'online';
export function syncState() { return currentStatus; }

// Usage (v108): the dot entering or leaving a state a person would notice —
// offline, error, blocked — and how long the last one lasted. The
// online↔syncing churn of every poll is not news.
const NOTICED = ['offline', 'error', 'blocked'];
let statusSince = Date.now();
export function setSyncStatus(s) {
  const was = currentStatus;
  if (s !== was) {
    if (NOTICED.includes(s) || NOTICED.includes(was)) track('sync_state', { from: was, to: s, secs_in_from: (Date.now() - statusSince) / 1000 });
    statusSince = Date.now();
  }
  currentStatus = s;
  // v3 has two dots (desktop header + mobile dock) — update every instance.
  document.querySelectorAll('.sync-dot').forEach((el) => { el.className = 'sync-dot sync-' + s; });
  const label = document.getElementById('sync-label');
  if (label) label.textContent = s;
}

// A hung fetch used to jam sync forever — isSyncing never cleared because the
// promise never settled (PS-4). 20s is generous for a crew-doc round trip.
// util.timeoutSignal carries the Safari 15.x fallback: AbortSignal.timeout
// arrived in Safari 16, and "no API" used to mean "no timeout", re-opening
// PS-4 on exactly the phones most likely to hang (gate find, 2026-08-23).
const SYNC_TIMEOUT_MS = 20000;
const timeoutSignal = () => makeTimeoutSignal(SYNC_TIMEOUT_MS);

export function scheduleSync() {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(pushSync, 1200);
}

class CrewGoneError extends Error {}

// No answer came back: the request died on the way, or hung past its time. In
// a field that is a phone with bars and no data, which the browser still calls
// online, so navigator.onLine alone painted it red ("something's wrong", a
// person is needed) all afternoon. It is offline: gray, and it still works. An
// answer that is wrong (a 500, a wifi login page where the crew should be)
// stays an error. Only the request itself is judged here: a fault in our own
// code is a TypeError too, and must not pass for a quiet radio.
class NoAnswerError extends Error {}
async function ask(url, options) {
  let res;
  try { res = await fetch(url, { ...options, signal: timeoutSignal() }); } catch (e) { throw new NoAnswerError(String((e && e.message) || e), { cause: e }); }
  if (res.headers?.get?.('X-FN-No-Signal') === '1') throw new NoAnswerError('no signal'); // the service worker's stand-in answer
  return res;
}
// The road can die halfway through an answer too. Words that arrived whole and
// are not JSON are a wrong answer; anything else here is one that never finished.
async function read(res) {
  try { return await res.json(); } catch (e) { throw e instanceof SyntaxError ? e : new NoAnswerError(String((e && e.message) || e), { cause: e }); }
}
const statusFor = (e) => (stayOffline || !navigator.onLine || e instanceof NoAnswerError ? 'offline' : 'error');

async function fetchRemote() {
  const token = state.getCrewToken();
  const res = await ask(`/api/crew?t=${encodeURIComponent(token)}`, { cache: 'no-store' });
  // Only OUR API's JSON 404 means the crew is gone — a platform/routing 404
  // (broken deploy, stale SW) is transient and must never forget crews.
  if (isApiNotFound(res)) throw new CrewGoneError();
  if (!res.ok) throw new Error('GET failed: ' + res.status);
  return read(res);
}

function applyRemote(remote) {
  if (state.applyRemoteDoc(remote)) onRemoteChange();
}

export async function pushSync() {
  if (!state.getCrewToken()) return;
  // A guest reads and never sends (v92): whatever is queued on this phone —
  // an earlier owner's edits, say — stays queued, untouched, for its owner.
  // Not a fault and not "syncing": the dot says what the radio says.
  if (!state.mayWrite()) { setSyncStatus(stayOffline || !navigator.onLine ? 'offline' : 'online'); return; }
  if (stayOffline) { setSyncStatus('offline'); return; }
  if (!navigator.onLine) { setSyncStatus('offline'); return; }
  if (isSyncing) { syncQueued = true; return; }

  const tokenAtStart = state.getCrewToken();

  // Already refused, unchanged since. Sending it again would produce the same
  // rejection and the same toast, forever. Stay put — visibly — until an edit
  // changes the payload or the crew frees up room. The refusal is remembered
  // against the CREW it happened to: switching crews must not inherit another
  // crew's blocked state.
  if (isStuck(tokenAtStart)) { setSyncStatus('blocked'); return; }

  isSyncing = true; setSyncStatus('syncing');
  const genAtStart = pushGen; // when this left (heardAt)
  try {
    // A pin is anyone's to move, and this phone may have been away for hours:
    // hear the crew first, so an old pin here can't undo a newer one there.
    if (state.hasPendingPins()) {
      const remote = await fetchRemote();
      if (state.getCrewToken() !== tokenAtStart) return;
      state.dropOlderPins(remote);
      applyRemote(remote);
    }
    // Freeze the payload. state.pendingChanges is live and can gain leaves while
    // the request is in flight; both the refusal check and the post-success
    // subtraction have to talk about the exact bytes we actually sent.
    const payload = JSON.parse(JSON.stringify(owed(tokenAtStart)));
    let answer = await post(tokenAtStart, payload);
    // A validation refusal is deterministic: the same bytes will be refused
    // every time. So find the edit it is about and send the others. (A crew
    // at its people limit refuses a name the same way, with a 413.)
    if (answer.status === 400 || (answer.status === 413 && payload.people)) answer = await sendApart(tokenAtStart, payload, answer);
    // The crew may have been switched while the request was in flight —
    // never apply one crew's document to another crew's state.
    if (state.getCrewToken() !== tokenAtStart) return;
    // A limit (413) is about the whole crew, not one edit. Remember the bytes
    // so we stop asking, tell the human plainly, and leave the door open: any
    // new edit changes the payload and we retry by ourselves. Nothing is lost:
    // the edits are still on disk and still pending.
    if (answer.status === 413) {
      refusedPayload = sig(answer.left || payload);
      refusedFor = tokenAtStart;
      // Refused after "Stay offline" was switched on: the refusal is kept
      // (these bytes are never re-sent), but the dot says what the person
      // asked for; switching it off shows blocked again (Codex round 4).
      setSyncStatus(stayOffline ? 'offline' : 'blocked');
      // A deterministic refusal is a bug or a crew at its limit, and either
      // way Kevin wants to know before a friend has to say so. The server's
      // reasons name people and paths, never note text (crew-shared.mjs).
      record('sync:blocked', new Error(`413: ${answer.reason}`));
      onSyncBlocked(answer.reason);
      return;
    }
    if (answer.doc) {
      clearRefused(); // the server is accepting our writes again
      // Subtract exactly what was ACKED from memory and disk. Anything left over
      // is either an edit made during the round-trip or another tab's write —
      // both real, both still owed a push.
      if (!answer.apart) state.clearPending(payload);
      heard(tokenAtStart, genAtStart);
      const were = roster();
      applyRemote(answer.doc);
      pushGen++;
      lookAgain(tokenAtStart, !answer.apart && roster() !== were); // apart: just asked, of this very crew
    }
    // "Stay offline" switched on while this was in flight: what arrived is
    // kept, but nothing more is asked, and the dot says what was asked for.
    if (stayOffline) { setSyncStatus('offline'); return; }
    if (isOwed(tokenAtStart)) scheduleSync();
    setSyncStatus(isOwed(tokenAtStart) ? 'syncing' : asideIn(tokenAtStart) ? 'blocked' : 'online');
    announceSynced();
  } catch (e) {
    // Thread the token: this 404 is about the crew the request was FOR,
    // which may no longer be the active one after a mid-flight switch.
    if (e instanceof CrewGoneError) { onCrewGone(tokenAtStart); return; }
    console.error('sync push failed', e);
    setSyncStatus(statusFor(e));
  } finally {
    isSyncing = false;
    if (syncQueued) { syncQueued = false; scheduleSync(); }
    if (pollAfterPush) { pollAfterPush = false; pollSync(); }
  }
}

// One write: { status: 200, doc }, or { status, reason } where the server
// understood and said no. Anything else is the road, and throws.
async function post(token, data) {
  const res = await ask(`/api/crew?t=${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // sv:4 declares v4 pick semantics (1-3 picked, 4 must) — without it the
    // server treats level 3 as legacy "Must See" and maps it on v4 docs.
    body: JSON.stringify({ data, sv: 4 }),
  });
  if (isApiNotFound(res)) throw new CrewGoneError();
  if (res.status === 413 || res.status === 400) {
    const body = await res.json().catch(() => ({}));
    return { status: res.status, reason: errorText(body, 'These changes can’t sync — the crew may have hit a limit.') };
  }
  if (!res.ok) throw new Error('POST failed: ' + res.status);
  return { status: 200, doc: await read(res) };
}

// A refused push, sent again in halves until each bad edit stands alone: a
// handful of requests for one bad edit among hundreds. Names go first, because
// what a name did (its picks, its notes) must not land in a crew that refused
// the name. Whatever lands is cleared as it lands, so a signal that dies
// halfway loses nothing. One bad edit in a thousand takes about twenty sends;
// past MOST_SENDS it is not one edit, and what hasn't landed waits together.
const MOST_SENDS = 60;
async function sendApart(token, payload, first) {
  const still = () => state.getCrewToken() === token && !stayOffline;
  let doc = null;
  let full = null;
  const landed = new Set();
  const refused = []; // [{ path, value, reason }]
  const no = (pieces, { reason }) => refused.push(...pieces.map((p) => ({ ...p, reason })));
  let sends = 0;
  const send = async (pieces, said = null) => {
    if (!pieces.length || full || !still()) return;
    if (!said && ++sends > MOST_SENDS) { no(pieces, first); return; }
    const answer = said || await post(token, docOf(pieces));
    if (!still()) return;
    if (answer.doc) { doc = answer.doc; state.clearPending(docOf(pieces)); pieces.forEach((p) => landed.add(p)); return; }
    if (answer.status === 413 && pieces[0].path[0] !== 'people') { full = answer; return; }
    if (pieces.length === 1) { no(pieces, answer); return; }
    const half = Math.ceil(pieces.length / 2);
    await send(pieces.slice(0, half));
    await send(pieces.slice(half));
  };
  const pieces = state.editsIn(payload);
  const names = pieces.filter((p) => p.path[0] === 'people');
  const rest = pieces.filter((p) => p.path[0] !== 'people');
  await send(names, rest.length ? null : first);
  if (refused.length && still()) {
    // The crew has this name in other letters, and it isn't the one you go by:
    // a friend added here who was already in, or you, once you have said the
    // crew's one is you (Settings, Switch). They are one person (state.js), and
    // the next push, a beat from now, says so.
    const remote = await fetchRemote();
    if (!still()) return { apart: true };
    const inCrew = Object.keys(remote.people || {}).filter((n) => state.isActivePerson(remote.people[n]));
    let settled = false;
    for (const { path: [, name], value } of refused) {
      const theirs = inCrew.find((n) => n !== name && n.toLowerCase() === name.toLowerCase());
      const somebody = value.pid && value.pid !== (myPerson() || {}).id; // their own record, not just a name
      if (!theirs || name === myNameIn(token) || somebody) continue;
      state.pendingNameIs(name, theirs, remote);
      settled = true;
    }
    if (settled) return { apart: true, doc: remote };
  }
  const outside = new Set(refused.map((r) => r.path[1]));
  const waits = rest.filter((p) => outside.has(state.whoseEdit(p)));
  const goes = rest.filter((p) => !waits.includes(p));
  await send(goes, !names.length ? first : null);
  if (!still()) return { apart: true };
  if (full) return { ...full, left: docOf(pieces.filter((p) => !landed.has(p))) };
  if (refused.length) {
    aside = { token, doc: deepMerge(asideIn(token) || {}, docOf([...refused, ...waits])) };
    if (sig(aside.doc) !== toldAside) {
      toldAside = sig(aside.doc);
      for (const r of refused) record('sync:blocked', new Error(`400: ${r.reason}`));
      onSyncBlocked(refused[0].reason, refused[0]);
    }
  }
  return { apart: true, doc };
}

// A write that reached the server OUTSIDE this engine (the Invite sheet's
// add by name, 2026-09-26 — server-first, because its answer is the people
// cap's and "name taken"). The doc it changed comes to this phone the one
// ordered way: a poll already out carries a snapshot older than that write,
// so it must not apply (the same rule a completed push makes — pushGen); a
// fresh poll runs now, or, while a push is out, right after it lands, so no
// answer that left before the write has the last word. Returns the write's
// mark: heardSince(token, mark) is true once a doc that left after it has
// been applied here.
export function afterServerWrite() {
  pushGen++;
  const mark = pushGen;
  if (isSyncing) pollAfterPush = true;
  else pollSync();
  return mark;
}

// Last call before the page dies.
//
// Every edit sits in a 1.2s debounce before pushSync() even starts, and the
// most ordinary thing anyone does at a festival — pick a set, lock the phone,
// put it in a pocket — lands squarely inside that window. A backgrounded tab
// can be reaped by the OS with no further JS run, and an in-flight fetch() dies
// with it. sendBeacon is the one send the browser promises to finish anyway.
//
// We deliberately ignore the response: we cannot read it, so pending stays
// pending and the next boot pushes it again. That is safe precisely because the
// merge is idempotent — re-sending the same delta lands the same document.
// Sending twice is free; not sending once loses somebody's pick.
export function flushOnHide() {
  if (stayOffline || !navigator.onLine) return false;
  const token = state.getCrewToken();
  if (!toSend(token)) return false;
  if (typeof navigator.sendBeacon !== 'function') return false;
  try {
    const body = new Blob(
      [JSON.stringify({ data: owed(token), sv: 4 })],
      { type: 'application/json' },
    );
    return navigator.sendBeacon(`/api/crew?t=${encodeURIComponent(token)}`, body);
  } catch {
    return false;
  }
}

// One-shot server-side v3->v4 migration (atomic + idempotent server-side;
// see api/crew.js op=migrate). Called by boot when the loaded doc is v3.
export async function requestMigration() {
  const token = state.getCrewToken();
  if (!token || !navigator.onLine) return false;
  if (!state.mayWrite()) return false; // the migration is a write; a guest sends nothing (v92)
  try {
    const res = await fetch(`/api/crew?t=${encodeURIComponent(token)}&op=migrate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      signal: timeoutSignal(),
    });
    if (!res.ok) return false;
    const doc = await res.json();
    if (state.getCrewToken() !== token) return false;
    applyRemote(doc);
    return true;
  } catch { return false; }
}

export async function pollSync() {
  if (!state.getCrewToken()) return;
  if (stayOffline) { setSyncStatus('offline'); return; }
  if (!navigator.onLine) { setSyncStatus('offline'); return; }
  if (isSyncing) return; // a push already has the latest in flight
  const tokenAtStart = state.getCrewToken();
  const genAtStart = pushGen;
  // Work not yet on the server is syncing from the moment this leaves — a
  // warm wall with unsynced picks said "online" while its first poll hung
  // (Codex round 4). Work the server already refused stays blocked: no
  // blocked → syncing → blocked flicker (gate find, 2026-08-23).
  // A guest's queue is not being sent (v92), so it is never "syncing".
  const sending = state.mayWrite();
  if (toSend(tokenAtStart)) setSyncStatus('syncing');
  try {
    const remote = await fetchRemote();
    if (state.getCrewToken() !== tokenAtStart) return;
    // A push that COMPLETED while this GET was in flight applied a doc newer
    // than the one this poll is carrying — applying the stale snapshot rolled
    // freshly-synced picks back for a visible ~25s (sweep P1, 2026-07-12).
    if (pushGen !== genAtStart) return;

    heard(tokenAtStart, genAtStart);
    const changed = state.applyRemoteDoc(remote);
    if (changed) {
      onRemoteChange();
      // The crew moved, so a refusal made against the OLD crew document may no
      // longer hold: the commonest case is exactly the one the toast promises —
      // the crew was full, somebody deleted some notes, and now there is room.
      // Without this, "they'll sync as soon as the crew has room" was a lie:
      // unchanged pending bytes had no retry path at all, and only an unrelated
      // local edit or a full reload would ever clear it (Codex gate, 2026-07-12).
      // Clearing on a CHANGED remote bounds the retries: one attempt per real
      // change to the crew, not a 25s loop.
      clearRefused();
      aside = null; // likewise: the name may be free now
    }
    // Stay offline switched on while this poll was out (2026-09-23): the doc
    // it brought is applied above, but the dot keeps saying offline and no
    // push is scheduled.
    if (stayOffline) { setSyncStatus('offline'); return; }
    if (state.hasPending() && sending) {
      // An unchanged remote plus unchanged refused bytes is still BLOCKED.
      // Reporting 'syncing' here and re-arming the push made the dot flip
      // blocked -> syncing -> blocked every 25s — the UI claiming progress
      // nothing was making, forever (gate find, 2026-08-23). The two real
      // exits both already work: a NEW edit changes the payload, and a
      // CHANGED remote cleared the refusal above.
      if (isStuck(tokenAtStart)) { setSyncStatus('blocked'); announceSynced(); return; }
      setSyncStatus('syncing');
      scheduleSync();
    } else {
      setSyncStatus('online');
    }
    announceSynced();
  } catch (e) {
    if (e instanceof CrewGoneError) { onCrewGone(tokenAtStart); return; }
    setSyncStatus(statusFor(e));
  }
}
