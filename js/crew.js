// Crew identity + registry. A crew is reachable only through its capability
// token (the share link IS the access). This module owns:
//   - which crews this device knows (localStorage registry)
//   - which crew is active, and who "me" is within it
//   - create / fetch / join API calls
// Document state (the crew doc itself + pending changes) lives in state.js.

// getLS/removeLS, not raw localStorage: a storage-blocked browser (private
// mode, "block all cookies") throws on getItem ITSELF, and raw reads on the
// boot path turned that into the fatal screen instead of a from-link,
// memory-only session (gate find, 2026-08-23).
import { loadJSON, saveLS, getLS, removeLS, timeoutSignal, errorText } from './util.js';
import { hostKind } from './errlog.js';
import { NAME_LIMITS, validName } from './name-rules.mjs';

const K = {
  crews: 'fn_crews_v3',            // [{token, name}]
  active: 'fn_active_crew_v3',     // token
  me: (t) => `fn_me_v3_${t}`,      // my person name within crew t
};

export function knownCrews() { return loadJSON(K.crews, []); }

export function rememberCrew(token, name) {
  const crews = knownCrews().filter((c) => c.token !== token);
  crews.push({ token, name });
  saveLS(K.crews, JSON.stringify(crews));
}

export function forgetCrew(token) {
  saveLS(K.crews, JSON.stringify(knownCrews().filter((c) => c.token !== token)));
  meSeen.delete(token);
  removeLS(K.me(token));
  if (activeCrewToken() === token) removeLS(K.active);
}

export function activeCrewToken() { return getLS(K.active) || null; }
export function setActiveCrew(token) { saveLS(K.active, token); }

// Who I am in each crew, as this page last read or set it (v92, review round
// 3). A storage read that FAILS (a store that starts refusing mid-session)
// answers with the remembered name instead of "nobody" — a member keeps their
// name on the wall and keeps picking. Only a read that succeeds and finds
// nothing means nobody; setMe and clearMe keep the memory in step.
const meSeen = new Map();
export function me(token) {
  let name;
  try { name = localStorage.getItem(K.me(token)); }
  catch { return meSeen.get(token) || null; }
  if (name) meSeen.set(token, name); else meSeen.delete(token);
  return name || null;
}
export function setMe(token, name) { meSeen.set(token, name); saveLS(K.me(token), name); }
// "Not me" after a recognized entry: forget the claim on this device only —
// the crew stays remembered, and the join screen asks again.
export function clearMe(token) { meSeen.delete(token); removeLS(K.me(token)); }

// The token riding in the URL hash (#g=...), i.e. an opened share link.
export function tokenFromHash() {
  const m = (location.hash || '').match(/[#&]g=([A-Za-z0-9_-]{20,40})/);
  return m ? m[1] : null;
}

// "There is a crew link here, and it is broken" — which is a completely
// different thing from "there is no crew link here".
//
// A truncated link (chat apps clip long URLs; people paste half of one) failed
// tokenFromHash's shape check, returned null, and dropped the person on the
// plain landing page with no explanation at all — the app silently pretending
// they had never clicked anything. They are staring at the wrong screen with no
// idea why, holding what they believe is a valid invite (finish pass,
// 2026-07-12).
export function hashHasBrokenToken() {
  const hash = location.hash || '';
  if (!/[#&]g=/.test(hash)) return false;   // no crew link at all — landing is right
  return tokenFromHash() === null;          // a crew link that does not parse
}

// The festival context riding an invite link (#g=<token>&f=<festId>). Read it
// at boot, BEFORE enterApp's replaceState strips the hash down to #g=.
export function festFromHash() {
  const m = (location.hash || '').match(/[#&]f=([a-z0-9-]{1,64})(?:&|$)/);
  return m ? m[1] : null;
}

const FEST_ID_RE = /^[a-z0-9-]{1,64}$/;

// Share links carry the sharer's festival so a joiner on a fresh device lands
// on the crew's fest instead of the catalog default (FLOW-1). A personal link
// (`meName`) additionally carries WHO it's for: someone added on another
// member's phone opens their link and lands on their own circle, picks
// already theirs (Kevin note 5, 2026-07-12).
export function crewLink(token, festId, meName, show = null, view = null, { plan = null, origin = null } = {}) {
  const ok = Boolean(festId) && FEST_ID_RE.test(festId);
  // A fest-scoped share link puts the festival in the PATH:
  //   https://fest.kevinhg.com/f/edc-orlando-2026#g=<token>&f=edc-orlando-2026
  // A human glancing at that in a chat reads the festival before the noise
  // starts, which is the whole reason this work exists.
  //
  // It is a path under /f and NOT `/` with a query, and that is not a style
  // choice. Vercel gives the filesystem precedence over `rewrites` — its own
  // words: "The `source` property should NOT be a file because precedence is
  // given to the filesystem prior to rewrites being applied." So a rewrite on
  // `/` can never fire while index.html exists: the CDN answers first
  // (measured on a live preview 2026-08-30 — `x-vercel-cache: HIT`, default
  // OG block, function never invoked). Nothing sits at /f, so the rewrite
  // owns it and api/share.js can serve the shell with this festival's preview
  // tags. tests/brand-assets.test.mjs asserts that path stays file-free.
  //
  // The id ALSO stays in the hash, and that copy is load-bearing rather than
  // decorative: a truncated or unknown /f/<id> redirects to `/`, the browser
  // carries the fragment across, and the hash copy is the only thing left
  // telling the app which festival the link meant. It is also what the
  // running app reads (festFromHash), so the boot path never changed.
  //
  // The TOKEN never joins any of it. A path or query lands in platform access
  // logs and referrer headers, and a crew token IS that crew's data
  // (CLAUDE.md, with teeth). A festival id is public catalogue information; a
  // token is not. A crew-wide link with no festival keeps the plain `/#g=`.
  const at = origin || location.origin; // shareLink names the canonical host; the address bar never does
  const base = ok ? `${at}/f/${festId}` : `${at}/`;
  const f = ok ? `&f=${festId}` : '';
  const m = meName ? `&me=${encodeURIComponent(meName)}` : '';
  // The sharer's view (v92): which rooms the link opens on, as slugs
  // (filters.js roomSlug). Only beside a festival — a view is a view OF one —
  // and last, so every older parser still reads the parts before it.
  const slugs = ok && Array.isArray(show) ? show.filter((s) => SHOW_SLUG_RE.test(s)) : [];
  const v = slugs.length ? `&show=${slugs.join(',')}` : '';
  // The sharer's view of the wall (Phase 1, 2026-09-26): `&view=list` when
  // they are reading it as a List. Board is the default and sends nothing —
  // the same rule as `show` — and it goes LAST, so every parser before it
  // (an older build's included) reads the link exactly as it did.
  const l = ok && view === 'list' ? '&view=list' : '';
  // The plan's own Share (2026-09-26): `&plan=<date>`, the night its words
  // were about, so the link opens on Our picks for that night and no other
  // (Sol: a bare `&plan=open` opened whatever night it was when the link was
  // opened — a Saturday text opened on Sunday showed Sunday's plan). Only
  // that Share sends it, only beside a festival, and last of all, for the
  // same reason as the view.
  const o = ok && typeof plan === 'string' && PLAN_NIGHT_RE.test(plan) ? `&plan=${plan}` : '';
  return `${base}#g=${token}${f}${m}${v}${l}${o}`;
}

const SHOW_SLUG_RE = /^[a-z0-9-]{1,40}$/;
const PLAN_NIGHT_RE = /^\d{4}-\d{2}-\d{2}$/;

// Where the links this app HANDS OUT point (Kevin, 2026-10-02: yes to
// "every link the app builds says fest.kevinhg.com" — find your crew,
// question 2). The app answers on three production hosts, fest., festival.
// and crew.kevinhg.com; a link made on any of them names the canonical one,
// index.html's fn-canonical-host meta (read the way spotify.js reads it, the
// literal its fallback), so a chat, a QR and a pasted link all say one
// address. Anywhere else — a preview, staging, localhost, a fork — keeps its
// own origin: a test build's link must open that test build. Only for links
// handed to someone (shareLink): the address bar's own link (app.js wallUrl,
// boot's replaceState) stays crewLink on this page's origin, because
// history refuses a URL on another one.
// The iOS app is one of them: its own origin (capacitor://localhost) opens
// nothing on anyone else's phone, so a link made there names the canonical
// host as well.
const PROD_HOSTS = ['fest', 'festival', 'crew', 'app']; // errlog.js hostKind's names for them
// And one more: a private copy, this same site served behind its owner's own
// sign-in, which nobody else can open. Its server says so with a cookie. The
// cookie is a yes and never an address: a crew token goes only to the
// canonical host, whatever another site on the domain might set.
export function privateCopy() {
  try { return /(?:^|;\s*)fn_copy=1(?:;|$)/.test(document.cookie); } catch { return false; }
}
const HOST_NAME_RE = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
export function shareOrigin() {
  if (!PROD_HOSTS.includes(hostKind()) && !privateCopy()) return location.origin;
  let host = '';
  try { host = String((typeof document !== 'undefined' && document.querySelector('meta[name="fn-canonical-host"]')?.content) || '').trim(); } catch { host = ''; }
  return `https://${HOST_NAME_RE.test(host) ? host : 'fest.kevinhg.com'}`;
}
// crewLink, on the address a link handed to someone should say.
export function shareLink(token, festId, meName, show = null, view = null, opts = {}) {
  return crewLink(token, festId, meName, show, view, { ...opts, origin: shareOrigin() });
}

// The one line an invite carries beside its link (v92): the chat bubble says
// what this is before anyone opens it — the cheapest fix for "it's not clear
// what this is" (design brief §6, Codex's wording, trimmed). Both invite
// shares send it: the Invite sheet and Settings' Share invite.
export function inviteText(festName) {
  const fest = festName ? ` for ${festName}` : '';
  return `Come see what we’ve picked${fest}. You can just look, or add yourself and pick with us.`;
}

// The starting view riding a share link (#g=…&f=…&show=fest,afters). Read at
// boot, BEFORE enterApp's replaceState strips the hash down to #g=. A list of
// slugs, or null; anything that is not a slug is dropped, never guessed at.
// Only a view — app.js decides whether it may seed this phone's fold.
export function showFromHash() {
  const m = (location.hash || '').match(/[#&]show=([^&]*)/);
  if (!m) return null;
  let raw = m[1];
  try { raw = decodeURIComponent(raw); } catch { /* keep it as sent */ }
  const slugs = [...new Set(raw.split(',').map((s) => s.trim().toLowerCase()).filter((s) => SHOW_SLUG_RE.test(s)))];
  return slugs.length ? slugs.slice(0, 12) : null;
}



// The view riding a share link (#g=…&show=…&view=list). Read at boot beside
// showFromHash, BEFORE enterApp's replaceState strips the hash. 'list' or
// 'board', or null — anything else is dropped, never guessed at. Only a view:
// app.js decides whether it may seed this phone (seedViewOnce).
export function viewFromHash() {
  const m = (location.hash || '').match(/[#&]view=(list|board)(?:&|$)/);
  return m ? m[1] : null;
}

// The plan's Share link (#g=…&plan=2026-09-26): open Our picks for that
// night on arrival. Read at boot beside viewFromHash, BEFORE enterApp's
// replaceState strips the hash; app.js opens the plan once it has risen
// (after the welcome card, for a newcomer), only if it is on that night, and
// never writes it anywhere. The date, or null.
export function planFromHash() {
  const m = (location.hash || '').match(/[#&]plan=(\d{4}-\d{2}-\d{2})(?:&|$)/);
  return m ? m[1] : null;
}

// The member a personal invite link is for (#g=<token>&me=<name>). Read at
// boot, BEFORE enterApp's replaceState strips the hash down to #g=.
export function meFromHash() {
  const m = (location.hash || '').match(/[#&]me=([^&]+)/);
  if (!m) return null;
  try { return decodeURIComponent(m[1]).trim() || null; }
  catch { return null; }
}

// Which crew a boot should open. A cold start (first boot of this page load)
// resumes the remembered crew — reopening the PWA lands you where you were.
// Any LATER boot is an in-app navigation (hashchange, browser back): a bare
// URL then means the user deliberately left the crew, so it's the landing —
// resuming there made Back from the wall a re-entry loop (Kevin note 2).
export function bootTokenFor(hashToken, activeToken, isFirstBoot) {
  return hashToken || (isFirstBoot ? activeToken : null);
}

// "Crew not found" means OUR API said so (JSON 404). A routing/platform 404
// (HTML body — broken deploy, stale SW, misconfigured env) must read as a
// transient failure, or one bad deploy would wipe every device's remembered
// crews via the crew-gone path.
export function isApiNotFound(res) {
  return res.status === 404 && (res.headers.get('content-type') || '').includes('application/json');
}

// 8s timeout: boot awaits this before the first paint, and an associated-but-
// dead festival network neither resolves nor rejects — a phone with the whole
// crew doc in localStorage stared at a blank page for the OS socket timeout.
// A timed-out fetch throws, boot's catch falls back to the cached doc, and
// the 25s poll refreshes when the network comes back (gate find, 2026-08-23).
const BOOT_FETCH_TIMEOUT_MS = 8000;

export async function fetchCrew(token) {
  const res = await fetch(`/api/crew?t=${encodeURIComponent(token)}`, {
    cache: 'no-store', signal: timeoutSignal(BOOT_FETCH_TIMEOUT_MS),
  });
  if (isApiNotFound(res)) return null;
  if (!res.ok) throw new Error('crew fetch failed: ' + res.status);
  return await res.json();
}

// A new crew is named after its festival, and a festival is named by whoever
// runs it: "Sips & Sounds" carried an ampersand no crew name may have, so the
// first festival on the list could not be started at all ("meta.name invalid",
// 2026-12-23). The name is made one the crew takes: the straight ' of "'27" is
// not allowed in a name and the curly one is, so the year keeps its mark
// ("Opens straight into Coachella 27" read like a street address).
export function crewNameFor(meta) {
  const plain = `${(meta && meta.name) || ''} ${(meta && meta.year) || ''}`
    .replace(/&/g, ' and ').replace(/'/g, '\u2019').replace(/[\u0000-\u001f<>"'`\\]/g, '')
    .replace(/\s+/g, ' ').trim();
  const name = plain.slice(0, NAME_LIMITS.crewName).replace(/[\ud800-\udbff]$/, '').trim(); // never half an emoji
  return validName(name, NAME_LIMITS.crewName) ? name : 'Our crew';
}

export async function createCrew(crewName, myName, personObj, festId) {
  const res = await fetch('/api/crew', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: crewName,
      people: { [myName]: personObj },
      // Born knowing its fest: the returned (and cached) doc can render its
      // landing row before the board is ever opened (fest-first reshape).
      ...(festId ? { festivals: { [festId]: { selections: {} } } } : {}),
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(errorText(body, 'create failed: ' + res.status));
  }
  return await res.json(); // {token, doc}
}

// ---- person (the "me link") ---------------------------------------------
// One person across crews. The device keeps {token, id, name, crews} here;
// the server doc's crews registry is what a NEW device restores from. The
// person token is a MASTER KEY — its doc lists every crew token — so it
// travels only in the me link and this store, never in a crew doc (crew docs
// carry the public `pid` instead). The local `crews` mirror exists so
// stamping can skip the network when nothing changed.

const PERSON_KEY = 'fn_person_v1'; // {token, id, name, crews:{<crewToken>:{name,crewName}}}

export function myPerson() { return loadJSON(PERSON_KEY, null); }
export function setMyPerson(p) { saveLS(PERSON_KEY, JSON.stringify(p)); }

// Where a link that names THIS page points: the page's own origin, as ever,
// except in the iOS app, whose origin (capacitor://localhost) opens nothing in
// a browser or on another phone. There it is the canonical host. For a link a
// person reads, copies or carries to a new phone, never for history (which
// refuses another origin).
export function pageOrigin() {
  return hostKind() === 'app' ? shareOrigin() : location.origin;
}

export function meLink() {
  const p = myPerson();
  return p ? `${pageOrigin()}/#p=${p.token}` : null;
}

// The person token riding in the URL hash (#p=...), i.e. an opened me link.
export function personFromHash() {
  const m = (location.hash || '').match(/[#&]p=([A-Za-z0-9_-]{20,40})/);
  return m ? m[1] : null;
}

// Same contract as hashHasBrokenToken: "there is a me link here and it is
// broken" is different from "there is no me link here".
export function hashHasBrokenPersonLink() {
  const hash = location.hash || '';
  if (!/[#&]p=/.test(hash)) return false;
  return personFromHash() === null;
}

// The person token travels ONLY in this header — a query param would put the
// master key in platform logs and proxies (Codex gate, P1). Boot awaits this
// (a me link, a parked absorb), so it gets the same deadline as fetchCrew.
export async function fetchPerson(token) {
  const res = await fetch('/api/person', {
    headers: { 'X-Person-Token': token },
    cache: 'no-store', signal: timeoutSignal(BOOT_FETCH_TIMEOUT_MS),
  });
  if (isApiNotFound(res)) return null;
  if (!res.ok) throw new Error('person fetch failed: ' + res.status);
  return await res.json(); // {id, doc}
}

// Create-if-missing, silently. Identity plumbing must never block entering a
// crew — every failure path returns null and the next crew open retries.
// The in-flight memo collapses same-tab concurrent calls (double-tap, two
// stamps racing) to ONE create POST. Two separate TABS racing can still mint
// an orphan server row — accepted for Phase 1: the row is unreferenced,
// localStorage converges first-write-wins, and the pid only ever comes from
// the converged record. Server-idempotent creation is Phase 2 hardening.
let personCreateInFlight = null;
export async function ensurePerson(name) {
  const existing = myPerson();
  if (existing) return existing;
  if (personCreateInFlight) return personCreateInFlight;
  personCreateInFlight = createPersonOnce(name);
  try { return await personCreateInFlight; }
  finally { personCreateInFlight = null; }
}

async function createPersonOnce(name) {
  try {
    const res = await fetch('/api/person', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) return null;
    const { token, id, doc } = await res.json();
    // Re-check after EVERY await, flush against the write: another caller
    // (second tab, double-tap) may have stored a record while ours was in
    // flight. First write wins — our freshly minted row is abandoned
    // unreferenced, and every caller converges on ONE record before any pid
    // reaches a crew doc (Codex gate, P1; the check used to sit before
    // res.json(), and that one yield point was enough to lose the race).
    const raced = myPerson();
    if (raced) return raced;
    const p = { token, id, name: doc.name, crews: {} };
    setMyPerson(p);
    return p;
  } catch { return null; }
}

// May the identity stamp write for this (crew, name)? This device's person
// record belongs to ONE human, and a shared phone hands the picker to others
// (FLOW-8 switchIdentity) — so ownership is checked BOTH ways (Codex gate
// round 2, high):
//   - claimed crew: only the claimed name may restamp, and a rename is
//     honored only when it starts FROM that claimed name — a switched picker
//     invoking rename cannot transfer the record.
//   - unclaimed crew: open only to a picker matching the record's own name
//     (case-insensitive). A mismatched picker simply doesn't ride the me
//     link for that crew — the safe side of ambiguity.
export function mayStampPerson(person, crewToken, name, { renameFrom = null } = {}) {
  const mirror = person && (person.crews || {})[crewToken];
  if (mirror) return mirror.name === name || (!!renameFrom && mirror.name === renameFrom);
  return !!person && typeof person.name === 'string'
    && person.name.toLowerCase() === String(name).toLowerCase();
}

// Which member of this crew IS this device's person, by the record alone
// (2026-09-23). Crew docs carry the public pid at people.<Name>.pid, so a
// crew link opened on a device whose person is already a member does not
// need to ask "who are you?" — as long as the answer is unambiguous: exactly
// ONE active member carrying my id, and the record's own mirror for this crew
// (if it has one) not naming a DIFFERENT active member. Everything else
// returns null and the join screen asks, exactly as before. Read-only: the
// pid is public inside the circle, and the person token never comes near
// this.
export function recognizedMember(person, crewToken, doc) {
  if (!person || !person.id || !doc) return null;
  const people = doc.people || {};
  const active = (n) => !!people[n] && !people[n].removed;
  const mine = Object.keys(people).filter((n) => active(n) && people[n].pid === person.id);
  if (mine.length !== 1) return null;
  const claim = (person.crews || {})[crewToken];
  if (claim && claim.name && claim.name !== mine[0] && active(claim.name)) return null;
  return mine[0];
}

// Is this device's person IN this crew, whether or not recognizedMember can
// say who (v92, 2026-09-25)? The pid on any active member, or the record's
// own mirror naming an active member. Wall first opens a crew the phone does
// not know as a guest; a phone that IS in the crew, ambiguously (two members
// wearing its pid, a mirror naming another name), still gets the question —
// walking it in as a guest would read as the app forgetting it. Read-only.
export function personInCrew(person, crewToken, doc) {
  if (!person || !doc) return false;
  const people = doc.people || {};
  const active = (n) => !!people[n] && !people[n].removed;
  if (person.id && Object.keys(people).some((n) => active(n) && people[n].pid === person.id)) return true;
  const claim = (person.crews || {})[crewToken];
  return !!(claim && claim.name && active(claim.name));
}

// Record "in this crew I am <name>" on the person doc. Idempotent via the
// local mirror; offline-tolerant (false = try again next open, nothing lost).
export async function stampPersonCrew(crewToken, myName, crewName) {
  const p = myPerson();
  if (!p) return false;
  const cur = (p.crews || {})[crewToken];
  if (cur && cur.name === myName && cur.crewName === crewName) return true;
  try {
    const res = await fetch('/api/person', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Person-Token': p.token },
      body: JSON.stringify({ data: { crews: { [crewToken]: { name: myName, crewName } } } }),
    });
    if (!res.ok) return false;
    const { doc } = await res.json();
    setMyPerson({ ...p, name: doc.name || p.name, crews: doc.crews || {} });
    return true;
  } catch { return false; }
}
