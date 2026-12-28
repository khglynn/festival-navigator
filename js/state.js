// App state for the ACTIVE crew: the crew document, the pendingChanges
// overlay that makes sync offline-safe, and festival data access.
//
// Crew doc shape (v3, mirrors api/_lib/crew-shared.mjs):
//   { v, meta:{name,createdAt}, spotify:{clientId?},
//     people:  {name: {color, removed?}},                  // crew-wide
//     festivals: {fid: {selections: {artist: {person: level}}}},
//     affinity: {person: {artist: {songs?, followed?}}} }  // crew-wide
import { deepMerge, docOf, piecesOf, subtractLeaves } from './merge.js';
import { daySetsOf } from './time.js';
import { loadJSON, saveLS, getLS, removeLS } from './util.js';
import { FESTIVALS, FESTIVAL_INDEX, defaultFestivalId } from './festivals.js';

export { FESTIVALS };

export const COLOR_PALETTE = [
  '239, 68, 68', '59, 130, 246', '34, 197, 94', '251, 191, 36',
  '168, 85, 247', '236, 72, 153', '249, 115, 22', '20, 184, 166',
  '99, 102, 241', '132, 204, 22', '244, 63, 94', '14, 165, 233'
];

export const LS = {
  doc: (t) => `fn_crew_doc_v3_${t}`,
  pending: (t) => `fn_crew_pending_v3_${t}`,
  fest: (t) => `fn_crew_fest_v3_${t}`,
  geminiKey: 'geminiApiKey',
};

// ---- active crew context ----------------------------------------------------
let crewToken = null;
export let crewDoc = null;        // full crew document (remote truth + pending overlay)
export let pendingChanges = {};   // only locally-changed leaves not yet pushed
export let activeFestivalId = null;
// The festival this device ASKED for and the catalog no longer has — a fest
// dropped from index.json while a crew doc, a saved id or an old share link
// still names it (Lost Lands, 2026-09-16). activateCrew opens a fest that
// exists instead; this names the one it could not, so the app can say so
// rather than silently swapping the board under the person. Null on every
// ordinary boot, and null whenever the catalog itself is empty (offline with
// no cached index — then nothing is known and everything would look dropped).
export let missingFestivalId = null;
export let currentDay = null;
let editSeq = 0; // bumped on every local edit; guards the push/clear race
const dayCache = {}; // `${fid}|${day}` -> computed artists

export function getCrewToken() { return crewToken; }

// Who may write into the active crew from this phone (v92, first open). A
// guest — the crew's link, no name in it here — reads the crew and never
// writes to it: nothing queued for it (a festival row), nothing sent
// (sync.js asks before every send). app.js sets the rule; the default lets
// everyone write, which is what every caller before v92 assumed. A rule that
// throws answers no.
let writePolicy = () => true;
export function setWritePolicy(fn) { writePolicy = typeof fn === 'function' ? fn : () => true; }
export function mayWrite() {
  try { return !!writePolicy(); } catch { return false; }
}
export function getEditSeq() { return editSeq; }
export function setCurrentDay(d) { currentDay = d; }

// Load a crew into the active slot (from cache; sync refreshes it after).
// NOTE: callers must `await loadFestival(state.activeFestivalId)` before
// rendering — the index tells us the id is valid, not that data is loaded.
// `festHint` (optional) is the invite's festival context — from the share
// link's &f= param or the doc's meta.inviteFestId. It only fills the void on
// a device with no saved fest for this crew; a returning device keeps its own.
// `festival` (the warm open only, 2026-09-23): the festival app.js canOpenWarm
// ADMITTED against the catalog this phone held. It is shown as given — a live
// catalog landing mid-activation must not re-decide it, nor write the saved
// choice (Codex round 4: it picked Portola and overwrote the saved festival).
// `insteadOf`: the festival this crew is really on, which this phone can't show
// (a city season, in the iPhone app). Whatever opens then is a stand-in: never
// saved, and never recorded in a crew that didn't ask for it (2026-12-24).
export function activateCrew(token, doc, festHint, { festival = null, insteadOf = null } = {}) {
  crewToken = token;
  shownForNow = null; // a stand-in belongs to the open that showed it
  crewDoc = doc || loadJSON(LS.doc(token), null) || { v: 3, meta: {}, spotify: {}, people: {}, festivals: {}, affinity: {} };
  pendingChanges = loadJSON(LS.pending(token), {});
  // Write a heal back to disk immediately: subtractLeaves can never match the
  // corrupted disk leaf against the healed pushed one, so without this the
  // stale blob survives every successful push and re-pushes on every boot.
  const healed = [healPlaylistArtists(pendingChanges), healNoteText(pendingChanges)].some(Boolean);
  if (healed) saveLS(LS.pending(token), JSON.stringify(pendingChanges));
  healPlaylistArtists(crewDoc); // rendered copy; persists via the normal paths
  crewDoc = deepMerge(crewDoc, pendingChanges);
  // Guarded read: a storage-blocked browser THROWS on getItem, and this
  // runs on every crew activation — a throw here is the fatal screen for a
  // device that has the whole doc in memory (Codex gate, 2026-08-27).
  const savedFest = getLS(LS.fest(token));
  const known = (id) => FESTIVAL_INDEX.some((f) => f.id === id);
  const hinted = (festHint && known(festHint)) ? festHint : null;
  // An id we were asked for and cannot honour. Only the SAVED id counts: a
  // hint is a suggestion from a link, but a saved id is this device's own
  // answer to "which festival am I looking at", and swapping it in silence is
  // the board lying. Its picks stay in the doc either way — the merge never
  // deletes, so the fest coming back brings them back. Assigned BEFORE the
  // fallback, which can throw on an empty catalog: a stale value left over
  // from the last crew would accuse the wrong festival.
  missingFestivalId = (!festival && FESTIVAL_INDEX.length && savedFest && !known(savedFest)) ? savedFest : null;
  activeFestivalId = festival || ((savedFest && known(savedFest)) ? savedFest : (hinted || defaultFestivalId()));
  if (!festival && hinted && activeFestivalId === hinted) saveLS(LS.fest(token), hinted);
  currentDay = null;
  Object.keys(dayCache).forEach((k) => delete dayCache[k]);
  if (insteadOf) { shownForNow = activeFestivalId; wantedForNow = insteadOf; }
  ensureFestivalState(activeFestivalId);
}

export function setActiveFestivalId(fid) {
  activeFestivalId = fid;
  shownForNow = null; // a festival chosen is no longer a stand-in
  // Chosen, a stand-in's own festival is a real one (LEDGER 42, v116): its
  // row made only to render it goes, so ensureFestivalState makes it again
  // and queues the membership like any festival added. A row with a pick or
  // a note on it is already real — those writes went out as writes — and is
  // simply un-marked.
  const row = crewDoc && crewDoc.festivals ? crewDoc.festivals[fid] : null;
  if (row && madeForNow.has(row)) {
    madeForNow.delete(row);
    if (madeRowIsEmpty(row)) delete crewDoc.festivals[fid];
  }
  saveLS(LS.fest(crewToken), fid);
}

// The offline fallback (CORE-12, reshaped 2026-10-01): a festival shown for
// THIS open only. Never saved — the person's own choice stands, so the next
// open with signal goes back to it — and no membership row queued, now or
// when a poll rebuilds the doc around it (applyRemoteDoc): the crew never
// asked for this festival, the phone just happened to hold it. A pick made on
// it is a real write and syncs as one.
let shownForNow = null;
let wantedForNow = null;
// The rows made only so a stand-in could render. A crew may really have the
// stand-in's festival, even with nothing picked in it yet: that row is the
// server's, never in here, and stays (Copilot's review of v107).
const madeForNow = new WeakSet();
export function showFestivalForNow(fid) {
  // A second stand-in before anything was chosen keeps the first one's wish:
  // the festival the person asked for is still the one links name.
  if (!isShownForNow()) wantedForNow = activeFestivalId;
  activeFestivalId = fid;
  shownForNow = fid;
  ensureFestivalState(fid);
}
export function isShownForNow() { return shownForNow !== null && shownForNow === activeFestivalId; }
// The festival a shared link or the crew's invite stamp should name: never a
// stand-in — the one this phone actually means (v107 review).
export function festivalForLinks() { return isShownForNow() ? wantedForNow : activeFestivalId; }
// …and the name an invite's words give it.
export function festivalNameForLinks() {
  if (!isShownForNow()) return (fest() || {}).name;
  const wanted = FESTIVAL_INDEX.find((f) => f.id === wantedForNow);
  return wanted ? wanted.name : undefined;
}

// A stand-in's empty row stays off the disk too: the cached doc is what the
// landing and Settings list a crew's festivals from, and the crew never had
// this one (v107 review). A pick or note on it is real, and is kept. EVERY
// such row, not only the current stand-in's (LEDGER 42, v116): a switch in
// Settings to another festival left the last one's made row behind, and the
// next save put it on disk.
const madeRowIsEmpty = (row) => !Object.keys(row.selections || {}).length && !row.notes;
export function persist() {
  saveLS(LS.doc(crewToken), JSON.stringify(withoutStandIns(crewDoc)));
}
export function withoutStandIns(doc) {
  let d = doc;
  const made = Object.entries(d.festivals || {}).filter(([, row]) => row && madeForNow.has(row) && madeRowIsEmpty(row));
  if (made.length) {
    d = { ...d, festivals: { ...d.festivals } };
    for (const [fid] of made) delete d.festivals[fid];
  }
  return d;
}

// Merge with what's already on disk, never a blind overwrite: two tabs on the
// same crew each hold their own in-memory pendingChanges, and last-writer-
// wins on the whole blob silently dropped the other tab's un-pushed edits
// (sweep, 2026-07-12). With the merge, the residual loss window is only a tab
// closing in the ~1s between the OTHER tab's clearPending and its own push.
export function persistPending() {
  const onDisk = loadJSON(LS.pending(crewToken), {});
  saveLS(LS.pending(crewToken), JSON.stringify(deepMerge(onDisk, pendingChanges)));
}

// ---- accessors ---------------------------------------------------------------
export function fest() { return FESTIVALS[activeFestivalId]; }
export function crewName() { return (crewDoc.meta && crewDoc.meta.name) || 'Your crew'; }
export function people() { return crewDoc.people; }
export function selections() { return crewDoc.festivals[activeFestivalId].selections; }
export function affinityFor(person) { return (crewDoc.affinity || {})[person] || null; }

// Case-insensitive affinity lookup for renderers: lineup names and Spotify
// names sometimes differ in casing.
export function affinityLookup(person) {
  const aff = person ? affinityFor(person) : null;
  if (!aff) return null;
  const map = {};
  for (const [name, v] of Object.entries(aff)) map[name.toLowerCase()] = v;
  return map;
}
export function spotifyClientId() { return (crewDoc.spotify || {}).clientId || ''; }

// A removed person is tombstoned ({removed:true}) rather than deleted,
// so the removal can sync (deep-merge can't express a key deletion).
export function isActivePerson(p) { return !!p && !p.removed; }
export function activePeople() { return Object.entries(people()).filter(([, p]) => isActivePerson(p)); }

export function ensureFestivalState(fid) {
  if (!crewDoc.festivals[fid]) {
    crewDoc.festivals[fid] = { selections: {} };
    if (fid === shownForNow) madeForNow.add(crewDoc.festivals[fid]);
    // A guest renders the row and records nothing (v92): the membership is a
    // write, and theirs waits until they have a name here. A stand-in shown
    // for this open (showFestivalForNow) is rendered and never recorded.
    if (!mayWrite() || fid === shownForNow) return;
    // Sync the membership, not just the local render: this write is what
    // makes "the crew has this festival" true for OTHER devices. Without it,
    // every added festival was a ghost only this device could see — The
    // Crew's server doc held one festival while Kevin's phone showed six
    // (live, 2026-07-13). An empty selections object merges as a key with no
    // leaves, which is exactly right.
    const pf = (pendingChanges.festivals = pendingChanges.festivals || {});
    pf[fid] = pf[fid] || { selections: {} };
    editSeq++; persistPending();
  }
  if (!crewDoc.festivals[fid].selections) crewDoc.festivals[fid].selections = {};
}

// ---- pending-change recorders (each also applies to the local doc) -----------
export function recordSelection(artist, person, level) {
  recordSelectionFor(activeFestivalId, artist, person, level);
}

// Same, but for an explicit festival (person removal clears picks crew-wide).
export function recordSelectionFor(fid, artist, person, level) {
  const f = (pendingChanges.festivals = pendingChanges.festivals || {});
  const entry = (f[fid] = f[fid] || {});
  const s = (entry.selections = entry.selections || {});
  (s[artist] = s[artist] || {})[person] = level;
  editSeq++; persistPending();
}

// A paste can carry characters nobody can see: a slide's soft line break, a
// PDF's page break. The server refuses a note holding one (crew-shared.mjs
// validateNote), so a break becomes a line break and the rest go. Half an
// emoji goes too: the database can't hold one, and answers with a 500.
const plainText = (text) => String(text ?? '').replace(/\r\n?|[\u000b\u000c]/g, '\n').replace(/[\u0000-\u0008\u000e-\u001f]/g, '')
  .replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, (c) => (c.length === 2 ? c : ''));

// Notes are keyed objects (never arrays — deep-merge would eat concurrent
// writes). Double-write: local doc for instant render, pending for the push.
export function recordNote(fid, scope, target, noteId, written) {
  const note = { ...written, text: plainText(written.text) };
  const build = (root) => {
    const f = (root.festivals = root.festivals || {});
    const entry = (f[fid] = f[fid] || {});
    const notes = (entry.notes = entry.notes || {});
    const scoped = (notes[scope] = notes[scope] || {});
    const map = scope === 'fest' ? scoped : (scoped[target] = scoped[target] || {});
    map[noteId] = note;
  };
  build(pendingChanges);
  build(crewDoc);
  editSeq++; persistPending(); persist();
}

// A pin goes up or comes down for the whole crew (model.js pinsOf).
export function recordPin(fid, noteId, pin) {
  for (const root of [pendingChanges, crewDoc]) {
    const f = (root.festivals = root.festivals || {});
    const entry = (f[fid] = f[fid] || {});
    (entry.pins = entry.pins || {})[noteId] = pin;
  }
  editSeq++; persistPending(); persist();
}

export function recordPerson(name, obj) {
  const pe = (pendingChanges.people = pendingChanges.people || {});
  pe[name] = obj;
  editSeq++; persistPending();
}

export function recordAffinity(person, artistMap) {
  // Double-write like every other recorder: local doc for the immediate
  // render, pending for the sync push.
  (crewDoc.affinity = crewDoc.affinity || {})[person] = artistMap;
  const aff = (pendingChanges.affinity = pendingChanges.affinity || {});
  aff[person] = artistMap;
  editSeq++; persistPending();
}

export function recordSpotifyStats(person, stats) {
  // Crew-visible "who's connected" glance: {likedCount, artistCount,
  // lastSynced, user}. Dropped in the 2026-07-12 rebuild (badgeAllCrewFests
  // wrote affinity only) — the drill showed local-cache numbers while the
  // crew doc stayed empty, verified live 2026-07-13.
  (crewDoc.spotifyStats = crewDoc.spotifyStats || {})[person] = stats;
  const st = (pendingChanges.spotifyStats = pendingChanges.spotifyStats || {});
  st[person] = stats;
  editSeq++; persistPending();
}

// Crew-shared playlist registry: spotify.playlists[fid] = {id, url, mode, by,
// at, artists[]} — what lets a later-connecting member find, open, and
// auto-extend the crew playlist. Validated server-side (crew-shared).
export function recordSpotifyPlaylist(fid, meta) {
  crewDoc.spotify = crewDoc.spotify || {};
  (crewDoc.spotify.playlists = crewDoc.spotify.playlists || {})[fid] = meta;
  const sp = (pendingChanges.spotify = pendingChanges.spotify || {});
  (sp.playlists = sp.playlists || {})[fid] = meta;
  editSeq++; persistPending();
}
export function spotifyPlaylistFor(fid) {
  return crewDoc.spotify?.playlists?.[fid] || null;
}

export function recordSpotifyClientId(clientId) {
  // Double-write like every other recorder — spotifyClientId() reads the
  // local doc, so a pending-only write left the drill stuck on the setup
  // state until the next full sync round-trip (CORE-14).
  crewDoc.spotify = crewDoc.spotify || {};
  crewDoc.spotify.clientId = clientId;
  // Merge, never replace: a whole-subtree assign silently dropped a pending
  // playlist entry recorded seconds earlier in the same drill session
  // (gate find, 2026-08-23).
  (pendingChanges.spotify = pendingChanges.spotify || {}).clientId = clientId;
  editSeq++; persistPending(); persist();
}

export function recordCrewName(name) {
  crewDoc.meta = crewDoc.meta || {};
  crewDoc.meta.name = name;
  (pendingChanges.meta = pendingChanges.meta || {}).name = name;
  editSeq++; persistPending();
}

// Where new joiners land (FLOW-1): stamped at crew creation, refreshed when
// an invite is shared — so even old token-only links resolve to the right fest.
export function recordInviteFest(fid) {
  crewDoc.meta = crewDoc.meta || {};
  crewDoc.meta.inviteFestId = fid;
  (pendingChanges.meta = pendingChanges.meta || {}).inviteFestId = fid;
  editSeq++; persistPending();
}

export function hasPending() { return Object.keys(pendingChanges).length > 0; }

// Drop the leaves the server just accepted — and ONLY those.
//
// This used to write '{}' unconditionally, which re-opened on the clear path
// the exact race persistPending() closed on the write path: a second tab that
// recorded a pick to disk while our push was in flight had it erased, and if
// that tab closed before its own debounced push, the pick was gone for good.
// Subtracting the acked payload leaf-by-leaf leaves a concurrent tab's newer
// edits on disk to sync next round (finish pass, 2026-07-12).
//
// `pushed` is the exact payload the server accepted. Omitting it clears
// everything, which is only correct when there is nothing else to protect
// (crew switch, forget-crew).
// Two things in this document are valid ONLY complete and must travel whole:
// notes, and playlist registry entries.
//
// The server requires `author` and `ts` on every note it accepts (validateNote,
// api/_lib/crew-shared.mjs). Everything else in the crew doc is either a plain
// value (a pick level) or an object whose keys are independently optional (a
// person's colour, a Spotify stat). Notes are not: they are valid only complete.
//
// So subtraction must not descend into one. Edit a note while a push is in
// flight and a naive leaf-by-leaf subtraction drops the unchanged author and ts
// and leaves `{text: "..."}` — a fragment the server rejects with a 400, which
// (thanks to the refused-payload guard) would then wedge that device's sync
// entirely. Found by reading the two fixes against each other, before Codex did.
//
// path: festivals.<fid>.notes.<scope>.<target>.<noteId>   (fest scope has no target)
const NOTE_IS_ATOMIC = (path) => {
  if (path[0] !== 'festivals' || path[2] !== 'notes') return false;
  return path[3] === 'fest' ? path.length === 5 : path.length === 6;
};

// path: spotify.playlists.<fid> — a playlist entry is the same shape of trap:
// the server requires id and url on every entry it accepts (validateSpotifyPlaylist).
// Record the playlist, pick once more while the POST is in flight, then hit
// "Update" (or let the post-connect auto-extend run): the second record differs
// from the acked one ONLY in artists[], so leaf subtraction kept {artists} and
// dropped id/url — a fragment the server 400s, which the refused-payload guard
// turns into a permanently blocked device wearing a reassuring toast
// (gate find, 2026-08-23 — reproduced against the real modules).
const PLAYLIST_IS_ATOMIC = (path) => path[0] === 'spotify' && path[1] === 'playlists' && path.length === 3;

// path: festivals.<fid>.pins.<noteId> — a pin is {by, ts, on}, all three or
// refused: pin, then unpin while the first is in flight, and subtraction would
// leave {ts, on} (found reading the server half against this, 2026-12-18).
const PIN_IS_ATOMIC = (path) => path[0] === 'festivals' && path[2] === 'pins' && path.length === 4;

const IS_ATOMIC = (path) => NOTE_IS_ATOMIC(path) || PLAYLIST_IS_ATOMIC(path) || PIN_IS_ATOMIC(path);

// What sync.js needs when the server refuses a push and it looks for the one
// edit at fault: the edits as pieces, whose each one is, and the edits left
// once some are set aside. A person's row travels whole.
const PIECE_IS_WHOLE = (path) => IS_ATOMIC(path)
  || (path.length === 2 && (path[0] === 'people' || path[0] === 'affinity' || path[0] === 'spotifyStats'));
export const editsIn = (doc) => piecesOf(doc, PIECE_IS_WHOLE);
// Without `aside`, and without anything more done under a name that is in it:
// a pick can't go ahead of the person whose it is.
export function editsWithout(aside, edits = pendingChanges) {
  const left = subtractLeaves(edits, aside, PIECE_IS_WHOLE);
  const out = new Set(Object.keys(aside.people || {}).filter((n) => !(left.people && n in left.people)));
  return out.size ? docOf(editsIn(left).filter((p) => !out.has(whoseEdit(p)))) : left;
}
export function whoseEdit({ path, value }) {
  if (path[0] === 'people' || path[0] === 'affinity' || path[0] === 'spotifyStats') return path[1];
  if (NOTE_IS_ATOMIC(path)) return value && value.author;
  if (PIN_IS_ATOMIC(path)) return value && value.by;
  return path[2] === 'selections' ? path[4] : undefined;
}

// Change what is waiting to go, in memory and on disk alike: another tab's
// edits are on disk, and persistPending only ever adds.
function rewritePending(change) {
  const onDisk = loadJSON(LS.pending(crewToken), {});
  change(pendingChanges);
  change(onDisk);
  saveLS(LS.pending(crewToken), JSON.stringify(onDisk));
  editSeq++;
}

// A friend added here with no signal as "drew", in a crew that turns out to
// have a Drew: they are Drew, as they would have been with signal. What was
// picked for them here comes along, except where the crew already has Drew's
// own pick.
export function pendingNameIs(from, to, remote) {
  rewritePending((p) => {
    if (p.people) delete p.people[from];
    for (const [fid, entry] of Object.entries(p.festivals || {})) {
      for (const [artist, by] of Object.entries(entry.selections || {})) {
        if (!(from in by)) continue;
        const theirs = remote?.festivals?.[fid]?.selections?.[artist]?.[to];
        if (theirs === undefined && !(to in by)) by[to] = by[from];
        delete by[from];
        if (!Object.keys(by).length) delete entry.selections[artist];
      }
    }
    if (p.people && !Object.keys(p.people).length) delete p.people;
  });
}

// Anyone may move any pin, so the newest move is the one that counts: a pin
// put up here hours ago, with no signal, must not undo the crew's later one.
export function hasPendingPins() { return Object.values(pendingChanges.festivals || {}).some((e) => e.pins); }
export function dropOlderPins(remote) {
  rewritePending((p) => {
    for (const [fid, entry] of Object.entries(p.festivals || {})) {
      for (const [id, pin] of Object.entries(entry.pins || {})) {
        const theirs = remote?.festivals?.[fid]?.pins?.[id];
        if (theirs && Date.parse(theirs.ts) > Date.parse(pin.ts)) delete entry.pins[id];
      }
      if (entry.pins && !Object.keys(entry.pins).length) delete entry.pins;
      if (!Object.keys(entry).length) delete p.festivals[fid];
    }
    if (p.festivals && !Object.keys(p.festivals).length) delete p.festivals;
  });
}

export function clearPending(pushed) {
  if (!pushed) {
    pendingChanges = {};
    saveLS(LS.pending(crewToken), '{}');
    return;
  }
  // Subtract from BOTH copies, never blank either one:
  //   memory — an edit made while the push was in flight lives here, and
  //            blanking it would drop the edit from the next push entirely.
  //   disk   — another tab's edit lives here, and blanking it would drop that.
  pendingChanges = subtractLeaves(pendingChanges, pushed, IS_ATOMIC);
  const onDisk = loadJSON(LS.pending(crewToken), {});
  saveLS(LS.pending(crewToken), JSON.stringify(subtractLeaves(onDisk, pushed, IS_ATOMIC)));
}

// The pre-v31 deepMerge object-ified arrays ({"0":..,"1":..}) whenever one
// landed on a key that wasn't already an array. The playlist artists ledger
// is the only array that travels through pending, and a blob corrupted that
// way was refused by the server on every push — sync-blocking the device
// (live, 2026-07-13). The merge is fixed; this rebuilds blobs the old code
// already wrote to disk. Idempotent, drops nothing.
function healPlaylistArtists(container) {
  const lists = container && container.spotify && container.spotify.playlists;
  if (!lists) return false;
  let changed = false;
  for (const meta of Object.values(lists)) {
    const a = meta && meta.artists;
    if (a && typeof a === 'object' && !Array.isArray(a)) {
      meta.artists = Object.keys(a).sort((x, y) => Number(x) - Number(y)).map((k) => a[k]);
      changed = true;
    }
  }
  return changed;
}

// Notes queued by a build before plainText (v131), so a phone one of them was
// holding up lets go on its next open.
function healNoteText(container) {
  let changed = false;
  for (const { path, value } of piecesOf(container, NOTE_IS_ATOMIC)) {
    if (!NOTE_IS_ATOMIC(path) || !value || value.text === plainText(value.text)) continue;
    value.text = plainText(value.text);
    changed = true;
  }
  return changed;
}

// Cached copy of a crew doc (for offline joins / crew switching).
export function cachedDoc(token) { return loadJSON(LS.doc(token), null); }
export function cachedPending(token) {
  const p = loadJSON(LS.pending(token), {});
  healPlaylistArtists(p);
  return p;
}
export function clearCachedPending(token) { removeLS(LS.pending(token)); }

// Rebuild local doc from remote + our pending overlay. Returns true if the
// visible slice actually changed (so callers repaint only when needed).
export function applyRemoteDoc(remote) {
  // The "visible slice" must cover everything the wall renders — notes and
  // meta included, or a note-only remote change never repaints (CORE-6).
  // Order-insensitive on purpose. Postgres returns jsonb keys in ITS order
  // (length, then alphabet), while a local pick appends its key wherever it
  // lands — so a plain stringify called every own-edit echo a "change", and
  // the whole wall repainted 2–6 s after every pick: 110 cards rebuilt, the
  // zoom torn down and restored, focus dumped, hover intents killed (found
  // chasing "hover and click, it closes… then stuck", 2026-08-31).
  const sorted = (_, v) => (v && typeof v === 'object' && !Array.isArray(v))
    ? Object.fromEntries(Object.keys(v).sort().map((kk) => [kk, v[kk]]))
    : v;
  const visible = () => JSON.stringify({
    p: crewDoc.people,
    s: (crewDoc.festivals[activeFestivalId] || {}).selections || {},
    n: (crewDoc.festivals[activeFestivalId] || {}).notes || {},
    pin: (crewDoc.festivals[activeFestivalId] || {}).pins || {},
    a: crewDoc.affinity || {},
    m: crewDoc.meta || {},
  }, sorted);
  const before = visible();
  crewDoc = deepMerge(remote || {}, pendingChanges);
  ensureFestivalState(activeFestivalId);
  persist();
  return visible() !== before;
}

// A festival file replaced under a running page (the warm open's live copy
// landing after the cached one painted) makes every day computed from the old
// copy stale — that festival's (`fid`), or every festival's.
export function forgetComputedDays(fid = null) {
  Object.keys(dayCache).forEach((k) => { if (!fid || k.startsWith(`${fid}|`)) delete dayCache[k]; });
}

// Returns computed artists for a day with startMin/endMin resolved (cached).
//
// `weekend` ('W1'|'W2') filters a TWO-WEEKEND scheduled fest (ACL): a set may
// carry weekend: 'W1'|'W2' — untagged (or 'both') sets play every weekend.
// Day keys stay the plain weekdays ("Friday", never "Friday W1") on purpose:
// day NOTES are keyed by day label, and renamed keys silently strand every
// note a crew has written (gate find, 2026-08-23). No weekend = no filter.
export function getDayArtists(day, weekend) {
  const key = `${activeFestivalId}|${day}|${weekend || 'all'}`;
  if (dayCache[key]) return dayCache[key];
  // time.js daySetsOf: the weekend's sets and the day's close, the one call
  // Our picks makes too (plan.js), so a set ends in the same place on both.
  const computed = daySetsOf(fest(), day, weekend);
  dayCache[key] = computed;
  return computed;
}
