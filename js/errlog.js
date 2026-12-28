// The crash journal (2026-08-31), and since v88 (2026-09-24) the app's one
// door for sending errors out.
//
// The journal: twenty entries in localStorage, written by the global error
// hooks and by belt-and-suspenders catches (the zoom's airbag). It exists
// because a stranded UI in Safari was invisible to every tool we had — the
// suite is green, the server sees nothing, and the only witness was a screen
// recording. Settings → App → Diagnostics reads it back and copies a dump.
//
// The door: every recorded error also becomes one PostHog `$exception`
// event, queued on the phone and sent when there is signal — after a sync
// succeeds, when the page goes hidden, and on the browser's `online`. Kevin
// used to hear about a phone-only bug by word of mouth, if at all.
//
// Rules with teeth, all enforced here rather than trusted to callers:
//   - Nothing leaves that this file did not write. No SDK, no autocapture,
//     no page URL, no referrer, no DOM text. The report is built field by
//     field from the list in buildReport(). The one outside script a
//     visitor gets is Vercel's page-view counter (countVisits, v117), held by the same
//     switch, whose every event visitEvent() cuts to origin and path.
//   - Every string that can leave the phone (the message, each frame's
//     function and path, and the journal too, which Diagnostics hands to a
//     person to paste) goes through scrubText(): never a crew token, the
//     person token, a URL's query or hash, or a quoted snippet of a document
//     (claude-plans/2026-09-24-analytics/BUILD.md, decision 4).
//   - Off means nothing leaves: the "Send crash reports" toggle and Stay
//     offline are read from storage HERE, at every decision, so they hold
//     even when the rest of the app never loaded.
//   - A missing key, a blocked store, a dead network or a broken sender
//     never throws into the app. A journal must never be the thing that
//     throws.
//
// Written for old Safari on purpose: index.html loads this file in a module
// script of its own, before app.js, so it can report the parse error that
// stops the app's own modules from ever running. No lookbehind, no `?.`, no
// `??` — syntax an older iPhone cannot parse would take this file down with
// the rest.
const KEY = 'fn_errlog_v1';
const CAP = 20;

// App settings ({lowPower, stayOffline, crashReports}). The key lives here,
// in the leaf, because the reporter must read Off and Stay offline before any
// other module has run; settings.js imports it from here.
export const SETTINGS_KEY = 'fn_settings_v1';
// Where reports go: a same-origin path that vercel.json rewrites to PostHog's
// US ingestion host. The service worker never sees it (it only handles GETs,
// and this path is passed through untouched even for those).
export const REPORT_PATH = '/fn-i/batch';
const QUEUE_KEY = 'fn_telemetry_q_v1';
const DEVICE_KEY = 'fn_report_device_v1';
// The PostHog PROJECT key (`phc_…`) — a write-only ingestion key, public by
// design. It lives in index.html's `fn-report-key` meta, beside
// fn-canonical-host: one value, one home, and a fork that leaves it empty
// sends nothing. Only the `phc_` shape is accepted, so a personal API key
// (`phx_…`, a real secret) pasted there by mistake is never used.
const KEY_META = 'fn-report-key';
const KEY_RE = /^phc_[A-Za-z0-9_-]{20,80}$/;

// Queue bounds (DESIGN §2e). Errors expire after a week; usage events
// (not sent yet — they drop in later) after three days. When the queue is
// full the oldest usage event goes first, and errors are only ever pushed out
// by other errors.
const MAX_ENTRIES = 300;
const MAX_BYTES = 96 * 1024;
const ERROR_TTL = 7 * 24 * 3600 * 1000;
const USAGE_TTL = 3 * 24 * 3600 * 1000;
// One request carries at most this much. A page going hidden shares the
// browser's 64 KB keepalive budget with the crew's own last-second beacon
// (sync.js flushOnHide), so the report beacon stays small and goes second.
const BATCH_MAX = 50;
const FETCH_BYTES = 60 * 1024;
const BEACON_BYTES = 16 * 1024;
// A looping error must not flood the queue or slow the page: repeats fold
// into one report (its `count` grows) and are written at most once a
// second; one page load queues any one error at most PER_SESSION times and
// at most SESSION_CAP reports in all — the first ones, which are the ones
// that explain the rest; the journal keeps the first few of each. Measured
// before the caps (review, 2026-09-25): 2,000 errors whose message carried
// a changing index filled the queue to its byte cap and evicted the boot
// crash that caused them.
const PER_SESSION = 5;
const SESSION_CAP = 25;
const JOURNAL_REPEATS = 3;
const MAX_KEYS = 200;
const FOLD_WRITE_MS = 1000;
// A send that failed for a reason that may pass (no network, 408, 429, 5xx)
// waits before the next try: a minute, doubling, at most half an hour.
const BACKOFF_BASE_MS = 60 * 1000;
const BACKOFF_MAX_MS = 30 * 60 * 1000;
const SEND_TIMEOUT_MS = 15000;
const BUILD_WAIT_MS = 3000;

// ---- storage: every touch in a try, the getter included -------------------
// Chrome with site data blocked throws from the GETTER itself (project rule,
// 2026-08-27). The global `localStorage` first, because it is the one the
// rest of the app reads; `window.localStorage` is the same object in a
// browser.
function ls() {
  try { if (typeof localStorage !== 'undefined' && localStorage) return localStorage; } catch { /* blocked */ }
  try { return window.localStorage || null; } catch { return null; }
}
function lsGet(k) { try { const s = ls(); return s ? s.getItem(k) : null; } catch { return null; } }
function lsSet(k, v) { try { const s = ls(); if (!s) return false; s.setItem(k, v); return true; } catch { return false; } }
function lsRemove(k) { try { const s = ls(); if (s) s.removeItem(k); } catch { /* nothing stored anyway */ } }

// ---- the journal (local) ----------------------------------------------------
// The session's journal lives in MEMORY, seeded once from storage; storage is
// best-effort persistence on top — a browser where storage is refused still
// keeps this session's entries, which is exactly the session someone is
// debugging.
let mem = null;
function seed() {
  if (mem) return mem;
  try { mem = JSON.parse(lsGet(KEY) || '[]'); } catch { mem = []; }
  if (!Array.isArray(mem)) mem = [];
  return mem;
}

function journal(kind, d, known, at) {
  const list = seed();
  let stack = d.stack ? scrubText(d.stack, known).slice(0, 700) : null;
  if (!stack) {
    const f = eventFrame(at, known);
    if (f) stack = '@' + f.filename + ':' + (f.lineno || 0) + ':' + (f.colno || 0);
  }
  list.push({
    t: new Date().toISOString(),
    kind,
    msg: scrubText(d.value || 'unknown', known).slice(0, 300),
    stack: stack,
  });
  if (list.length > CAP) list.splice(0, list.length - CAP);
  lsSet(KEY, JSON.stringify(list));
}

// Scrubbed on the way out too: a journal written by v87 or earlier holds raw
// words, and this is what Diagnostics hands a person to paste.
export function recent() {
  try {
    const known = knownSecrets();
    return seed().map((e) => ({
      t: e.t,
      kind: e.kind,
      msg: scrubText(String(e.msg || ''), known),
      stack: e.stack ? scrubText(String(e.stack), known) : null,
    }));
  } catch { return []; }
}

// ---- what the app tells the reporter ----------------------------------------
// app.js hands over two functions at load: `context` ({fest, pid, name}) and
// `secrets` (every crew token and the person token this device holds). They
// are read at the moment of each report, never cached. Before app.js runs —
// or when it never does — both are empty, and the token-shape rule in
// scrubText is what stands between a token and the wire.
const provider = { context: null, secrets: null };
export function configureReports(p) {
  if (p && typeof p.context === 'function') provider.context = p.context;
  if (p && typeof p.secrets === 'function') provider.secrets = p.secrets;
}

function knownSecrets() {
  let list = [];
  try { list = provider.secrets ? provider.secrets() : []; } catch { list = []; }
  if (!Array.isArray(list)) return [];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (typeof s === 'string' && s.length >= 12 && out.indexOf(s) < 0) out.push(s);
  }
  return out.sort((a, b) => b.length - a.length); // longest first: a token inside a longer one goes whole
}

// ---- scrubbing ----------------------------------------------------------------
// In order (BUILD.md decision 4): the device's own secrets, exactly; every
// URL's query and hash; any leftover `?x=`/`#x=`/`&x=` parameter; email
// addresses; a JSON parse message's quoted snippet (V8 quotes a window of the
// bad input, and that input can be a crew doc holding notes); and any run of
// 20+ token characters — TOKEN_RE's shape (api/_lib/crew-shared.mjs,
// {20,40}), unbounded above so a token glued to a key name goes with it.
// PID-shaped runs (10–16) are left alone on purpose: the pid is public, it
// rides along by Kevin's decision, and PID_RE's range is disjoint from
// TOKEN_RE's precisely so the two can never be confused (decision 5).
const TOKEN_RUN = /[A-Za-z0-9_-]{20,}/g;
const URL_TAIL = /([a-z][a-z0-9+.-]*:\/\/[^\s?#'"<>()]*)[?#][^\s'"<>()]*/gi;
const PARAM = /[?#&][A-Za-z_][A-Za-z0-9_.-]*=[^\s&#'"<>()]*/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
export const MARK = { token: '‹token›', param: '‹param›', email: '‹email›', text: '‹text›' };

export function scrubText(input, known) {
  let s = typeof input === 'string' ? input : String(input);
  const list = known || knownSecrets();
  for (let i = 0; i < list.length; i++) s = s.split(list[i]).join(MARK.token);
  s = s.replace(URL_TAIL, '$1');
  s = s.replace(PARAM, MARK.param);
  s = s.replace(EMAIL, MARK.email);
  // V8 quotes a string's own content when code sets a property on it
  // ("Cannot create property 'x' on string '<the text>'").
  s = s.replace(/ on string '[\s\S]*'/, ' on string \'' + MARK.text + '\'');
  if (/JSON/i.test(s)) {
    // First quote to last, greedily; with no closing quote, everything after
    // the lone one.
    const paired = s.replace(/["“][\s\S]*["”]/, '"' + MARK.text + '"');
    s = paired !== s ? paired : s.replace(/["“][\s\S]*$/, '"' + MARK.text);
  }
  return s.replace(TOKEN_RUN, MARK.token);
}

// ---- stacks -------------------------------------------------------------------
// V8:     `    at fn (https://host/js/a.js:12:34)` or `    at https://host/js/a.js:12:34`
// WebKit and Gecko: `fn@https://host/js/a.js:12:34`, `@…`, `forEach@[native code]`
// Frames come back outermost first, the throw last (PostHog's order). Each
// keeps only the PATH of its URL; a line that parses as neither is dropped,
// never sent raw.
const V8_LINE = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/;
const AT_LINE = /^\s*(.*?)@(.+?):(\d+):(\d+)\s*$/;
const AT_NATIVE = /^\s*(.*?)@\[native code\]\s*$/;
const MAX_FRAMES = 40;

function where(loc, known) {
  if (loc === '[native code]' || loc === '<anonymous>') return { filename: loc, inApp: false };
  try {
    const u = new URL(loc);
    // The iOS app's own files are on its scheme; without it every frame of
    // a crash there would read "capacitor:" and nothing else.
    if (u.protocol !== 'http:' && u.protocol !== 'https:' && u.protocol !== APP_SCHEME) return { filename: u.protocol, inApp: false };
    const path = scrubText(u.pathname, known);
    let here = '';
    try { here = window.location.host; } catch { here = ''; }
    return { filename: path, inApp: u.host === here && path.indexOf('/vendor/') !== 0 };
  } catch {
    return { filename: '<other>', inApp: false };
  }
}

function frame(fn, loc, line, col, known) {
  const w = where(loc, known);
  const f = {
    platform: 'custom',
    lang: 'javascript',
    function: (fn ? scrubText(fn, known) : '').slice(0, 120) || '?',
    filename: w.filename,
    in_app: w.inApp,
  };
  if (line) { f.lineno = line; f.colno = col; }
  return f;
}

export function parseStack(stack, known) {
  const frames = [];
  if (typeof stack !== 'string' || !stack) return frames;
  const lines = stack.split('\n');
  for (let i = 0; i < lines.length && frames.length < MAX_FRAMES; i++) {
    const line = lines[i];
    let m = V8_LINE.exec(line);
    if (!m && line.indexOf('@') >= 0) m = AT_LINE.exec(line);
    if (m) { frames.push(frame(m[1], m[2], Number(m[3]), Number(m[4]), known)); continue; }
    const n = AT_NATIVE.exec(line);
    if (n) frames.push(frame(n[1], '[native code]', 0, 0, known));
  }
  return frames.reverse();
}

// ---- the device, coarse on purpose -------------------------------------------
// Enough to know where to test; the user agent itself never leaves. In
// PostHog's own keys and values (posthog-js's names: 'iOS', 'Mobile Safari',
// 'Chrome iOS' …), so the shared Slack template and PostHog's filters read
// both apps the same way (slack-alert-design.md §5). Versions are MAJOR only.
// `engine` is ours: every browser on an iPhone is WebKit underneath, which is
// what a WebKit-only bug needs to know.
let deviceFacts = null; // the user agent doesn't change within a page load
function device() {
  if (deviceFacts) return deviceFacts;
  deviceFacts = readDevice();
  return deviceFacts;
}
function readDevice() {
  let ua = '';
  try { ua = String(window.navigator.userAgent || ''); } catch { ua = ''; }
  let touch = 0;
  try { touch = Number(window.navigator.maxTouchPoints) || 0; } catch { touch = 0; }
  const iPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1); // iPadOS asks for the desktop site
  const iOS = iPad || /iPhone|iPod/.test(ua);
  const android = /Android/.test(ua);
  let os = null;
  let m = null;
  if (iOS) { os = 'iOS'; m = /OS (\d+)_/.exec(ua) || /Version\/(\d+)/.exec(ua); }
  else if (android) { os = 'Android'; m = /Android (\d+)/.exec(ua); }
  else if (/CrOS/.test(ua)) os = 'Chrome OS';
  else if (/Mac OS X/.test(ua)) os = 'Mac OS X'; // frozen at 10_15 in every browser: no version worth sending
  else if (/Windows/.test(ua)) os = 'Windows';
  else if (/Linux/.test(ua)) os = 'Linux';
  const osVersion = m ? m[1] : null;
  let browser = null;
  let b = null;
  if (/EdgiOS\/|EdgA\/|Edg\//.test(ua)) { browser = 'Microsoft Edge'; b = /(?:EdgiOS|EdgA|Edg)\/(\d+)/.exec(ua); }
  else if (/CriOS\//.test(ua)) { browser = 'Chrome iOS'; b = /CriOS\/(\d+)/.exec(ua); }
  else if (/FxiOS\//.test(ua)) { browser = 'Firefox iOS'; b = /FxiOS\/(\d+)/.exec(ua); }
  else if (/SamsungBrowser\//.test(ua)) { browser = 'Samsung Internet'; b = /SamsungBrowser\/(\d+)/.exec(ua); }
  else if (/Firefox\//.test(ua)) { browser = 'Firefox'; b = /Firefox\/(\d+)/.exec(ua); }
  else if (/Chrome\//.test(ua)) { browser = 'Chrome'; b = /Chrome\/(\d+)/.exec(ua); }
  // A home-screen app's user agent has no Version/: Safari's major is iOS's.
  else if (iOS) { browser = 'Mobile Safari'; b = /Version\/(\d+)/.exec(ua) || (osVersion ? [null, osVersion] : null); }
  else if (/Safari\//.test(ua)) { browser = 'Safari'; b = /Version\/(\d+)/.exec(ua); }
  let engine = 'other';
  if (iOS) engine = 'webkit';
  else if (browser === 'Firefox') engine = 'gecko';
  else if (browser === 'Chrome' || browser === 'Microsoft Edge' || browser === 'Samsung Internet') engine = 'blink';
  else if (/AppleWebKit\//.test(ua)) engine = 'webkit';
  return {
    $device: iPad ? 'iPad' : (/iPhone/.test(ua) ? 'iPhone' : (/iPod/.test(ua) ? 'iPod Touch' : (android ? 'Android' : null))),
    $device_type: iPad || (android && !/Mobile/.test(ua)) ? 'Tablet' : (iOS || android ? 'Mobile' : 'Desktop'),
    $os: os,
    $os_version: osVersion,
    $browser: browser,
    $browser_version: b ? Number(b[1]) : null,
    engine: engine,
  };
}

const round50 = (n) => Math.round((Number(n) || 0) / 50) * 50;

function standalone() {
  try { if (window.matchMedia('(display-mode: standalone)').matches) return true; } catch { /* no media queries */ }
  try { return window.navigator.standalone === true; } catch { return false; }
}

// Which screen is showing (app.js show() flips display on these).
const SCREEN_NAMES = [
  ['screen-app', 'wall'], ['screen-settings', 'settings'], ['screen-landing', 'landing'],
  ['screen-join', 'join'], ['screen-create', 'create'], ['screen-badlink', 'badlink'], ['screen-error', 'error'],
];
function screenNow() {
  try {
    for (let i = 0; i < SCREEN_NAMES.length; i++) {
      const el = window.document.getElementById(SCREEN_NAMES[i][0]);
      if (el && el.style.display !== 'none') return SCREEN_NAMES[i][1];
    }
    return window.document.getElementById('screen-boot') ? 'loading' : 'none';
  } catch { return null; }
}

// The sync dot's own word (sync.js setSyncStatus writes it here).
const SYNC_STATES = ['online', 'syncing', 'offline', 'error', 'blocked'];
function syncNow() {
  try {
    const el = window.document.getElementById('sync-label');
    const s = el ? String(el.textContent || '').trim() : '';
    return SYNC_STATES.indexOf(s) >= 0 ? s : null;
  } catch { return null; }
}

// Which deployment the page is on, so Kevin's own testing can be filtered.
// crew.js shareOrigin asks it too: the three production hosts are named
// here, once. 'app' is the iOS app (native/): its page is the bundled copy,
// on capacitor://localhost, and the scheme is the only thing that tells it
// from a developer's localhost.
export const APP_SCHEME = 'capacitor:';
export function hostKind() {
  let h = '';
  let scheme = '';
  try { h = window.location.hostname; scheme = window.location.protocol; } catch { h = ''; }
  if (scheme === APP_SCHEME) return 'app';
  if (h === 'fest.kevinhg.com' || h === 'festival.kevinhg.com' || h === 'crew.kevinhg.com') return h.split('.')[0];
  if (/(^|\.)stage\.fest\.kevinhg\.com$/.test(h)) return 'stage';
  if (/\.vercel\.app$/.test(h)) return 'preview';
  if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]') return 'local';
  return 'other';
}

// ---- which build threw ----------------------------------------------------------
// The worker that controlled this page when it loaded served its modules, so
// its CACHE_VERSION and ASSET_STAMP are this page's build — even after a
// newer worker takes over (the "v75 shell judging v76 code" case, 2026-09-01).
// It answers a postMessage (service-worker.js). No controller, or one that
// never answers: the page's OWN build — index.html's fn-build meta, which
// scripts/sw-stamp.mjs writes beside CACHE_VERSION, so the HTML that loaded
// these modules says which release it is (LEDGER follow-up 2, 2026-09-26:
// every report that night said build null, sw "none"). Only a page with no
// such meta falls back to the cache names, a guess. `sw` says whether a
// worker was in control; `from` says which answer it was ('worker', 'page',
// 'cache-guess', or null for none) — the Diagnostics paste shows it (v116).
let buildInfo = null;
let buildStarted = false;
let buildWaiters = [];
const awaitingBuild = [];

function settleBuild(version, stamp, sw, from) {
  if (buildInfo) return;
  const v = typeof version === 'string' ? /^festival-nav-(v\d+)$/.exec(version) : null;
  buildInfo = {
    build: v ? v[1] : null,
    stamp: typeof stamp === 'string' && /^[0-9a-f]{8}$/.test(stamp) ? stamp : null,
    sw: sw,
    from: v ? from : null,
  };
  // Reports queued before the answer arrived were made by THIS page: give
  // them its build now, before anything sends them.
  if (awaitingBuild.length) {
    const ids = awaitingBuild.splice(0);
    withQueue((q) => {
      for (let i = 0; i < q.length; i++) {
        const p = q[i].e && q[i].e.properties;
        if (p && ids.indexOf(q[i].id) >= 0 && p.build == null) { p.build = buildInfo.build; p.stamp = buildInfo.stamp; p.sw = buildInfo.sw; }
      }
    });
  }
  const w = buildWaiters.splice(0);
  for (let i = 0; i < w.length; i++) { try { w[i](); } catch { /* a waiter */ } }
}

// "v105" from the page's own meta, or null. Only that shape is ever sent.
function metaBuild() {
  try {
    const el = window.document.querySelector('meta[name="fn-build"]');
    const v = el && el.getAttribute('content');
    return typeof v === 'string' && /^v\d{1,6}$/.test(v) ? v : null;
  } catch { return null; }
}

function buildFromCaches(sw) {
  const own = metaBuild();
  if (own) { settleBuild('festival-nav-' + own, null, sw, 'page'); return; }
  try {
    window.caches.keys().then((keys) => {
      let hit = null;
      for (let i = 0; i < keys.length; i++) if (/^festival-nav-v\d+$/.test(keys[i])) { hit = keys[i]; break; }
      settleBuild(hit, null, sw, 'cache-guess');
    }, () => settleBuild(null, null, sw, null));
  } catch { settleBuild(null, null, sw, null); }
}

function askBuild() {
  if (buildStarted) return;
  buildStarted = true;
  try {
    const container = window.navigator.serviceWorker;
    const controller = container && container.controller;
    if (!controller) { buildFromCaches('none'); return; }
    container.addEventListener('message', (e) => {
      const d = e && e.data;
      if (d && typeof d.fnBuild === 'string') settleBuild(d.fnBuild, d.fnStamp, 'controlled', 'worker');
    });
    try { if (typeof container.startMessages === 'function') container.startMessages(); } catch { /* auto-started */ }
    controller.postMessage({ fn: 'build?' });
    // An older worker (v87 and before) never answers.
    setTimeout(() => { if (!buildInfo) buildFromCaches('controlled'); }, BUILD_WAIT_MS);
  } catch { buildFromCaches(null); }
}

function buildReady() {
  askBuild();
  if (buildInfo) return Promise.resolve();
  return new Promise((resolve) => {
    buildWaiters.push(resolve);
    setTimeout(resolve, BUILD_WAIT_MS + 500);
  });
}

// The build THIS page runs ("v89"), or null when nothing can say. Read-only:
// Settings' "Get the latest version" row names it (v90). Nothing leaves the
// phone for it. The question is asked at boot whether reports are on or not
// (hookGlobalErrors, v116), so a newer worker that takes the page over later
// is never the one that answers.
export function pageBuild() {
  return buildReady().then(() => (buildInfo && buildInfo.build) || null);
}

// ---- identity -----------------------------------------------------------------
function uuid() {
  let c = null;
  try { c = window.crypto || null; } catch { c = null; }
  try { if (c && typeof c.randomUUID === 'function') return c.randomUUID(); } catch { /* insecure context */ }
  const b = new Uint8Array(16);
  try { c.getRandomValues(b); } catch { for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256); }
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [];
  for (let i = 0; i < 16; i++) h.push((b[i] + 0x100).toString(16).slice(1));
  return h.slice(0, 4).join('') + '-' + h.slice(4, 6).join('') + '-' + h.slice(6, 8).join('') + '-' + h.slice(8, 10).join('') + '-' + h.slice(10).join('');
}

const SESSION = uuid(); // one page load
let deviceMemo = null;
function deviceId() {
  if (deviceMemo) return deviceMemo;
  const stored = lsGet(DEVICE_KEY);
  if (stored && /^[0-9a-f-]{36}$/.test(stored)) { deviceMemo = stored; return stored; }
  deviceMemo = uuid();
  lsSet(DEVICE_KEY, deviceMemo);
  return deviceMemo;
}

// ---- settings and the key -------------------------------------------------------
// When a settings write does NOT land (storage blocked or full — the app
// carries on from memory), settings.js hands the choice over here, so Off and
// Stay offline still hold for this page (review F3, 2026-09-25).
let memSettings = null;
export function noteSettings(value, landed) {
  memSettings = !landed && value && typeof value === 'object' ? value : null;
}
function settings() {
  if (memSettings) return memSettings;
  try {
    const v = JSON.parse(lsGet(SETTINGS_KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch { return {}; }
}

// The key only works on the hosts it was issued for: the meta's `data-hosts`
// (domains; each one's subdomains count) plus a machine's own localhost. A
// fork that pulls upstream gets the key AND the hosts, and on its own domain
// the key is inert — its people's names and errors never reach this
// project's Slack (review, 2026-09-25). No `data-hosts`: localhost only.
function hostAllowed(m) {
  let h = '';
  try { h = String(window.location.hostname || ''); } catch { h = ''; }
  if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]') return true;
  const list = String(m.getAttribute('data-hosts') || '').split(',');
  for (let i = 0; i < list.length; i++) {
    const d = list[i].trim().toLowerCase();
    if (d && (h === d || h.slice(-(d.length + 1)) === '.' + d)) return true;
  }
  return false;
}

export function reportKey() {
  try {
    const m = window.document.querySelector('meta[name="' + KEY_META + '"]');
    const k = m ? String(m.getAttribute('content') || '').trim() : '';
    return KEY_RE.test(k) && hostAllowed(m) ? k : null;
  } catch { return null; }
}

// The toggle: on unless the person switched it off.
export function reportsOn() { return settings().crashReports !== false; }
// Reports are being collected: a key is set and the person hasn't said no.
export function reporting() { return !!reportKey() && reportsOn(); }

function online() {
  try { return window.navigator.onLine !== false; } catch { return true; }
}
function maySend() {
  if (!reporting()) return false;
  if (settings().stayOffline === true) return false;
  return online();
}

// ---- visit counts (Vercel Web Analytics, v117; Kevin, 2026-10-28) ---------------
// Vercel's cookie-free page-view counter, loaded through this door and held
// by this switch: only on the three production hosts, only while reports are
// on and Stay offline is off, and only once the page is idle. Its script
// sends `location.href` whole, and here the hash is `#g=<crew token>`, so
// every event passes visitEvent() first: origin and path only, never the
// query or hash, re-checked against the switch at send time. A path that the
// scrubber would touch is dropped, not sent. Page views only: no custom
// events, and never identify or group (the only calls that write storage).
const VISIT_SCRIPT = '/_vercel/insights/script.js';
const VISIT_HOSTS = ['fest', 'festival', 'crew'];
const VISIT_IDLE_MS = 2000;

export function visitEvent(event) {
  try {
    if (!reporting() || settings().stayOffline === true) return null;
    const u = new URL(String(event && event.url));
    if (scrubText(u.pathname) !== u.pathname) return null;
    return Object.assign({}, event, { url: u.origin + u.pathname });
  } catch { return null; }
}

let visitsAsked = false;
export function countVisits() {
  if (visitsAsked) return;
  visitsAsked = true;
  try {
    if (VISIT_HOSTS.indexOf(hostKind()) < 0 || !maySend()) return;
    const start = () => {
      try {
        if (!maySend()) return;
        const w = window;
        if (typeof w.va !== 'function') w.va = function () { (w.vaq = w.vaq || []).push(arguments); };
        w.va('beforeSend', visitEvent);
        const s = w.document.createElement('script');
        s.defer = true;
        s.src = VISIT_SCRIPT;
        w.document.head.appendChild(s);
      } catch { /* a visit uncounted is fine; a throw is not */ }
    };
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(start, { timeout: VISIT_IDLE_MS * 2 });
    else setTimeout(start, VISIT_IDLE_MS);
  } catch { /* a journal must never be the thing that throws */ }
}

// ---- the queue --------------------------------------------------------------------
// Storage is the source of truth whenever it works (two tabs share one
// queue); memory holds it when storage is refused — and when the last write
// did not land (a full store reads fine and refuses every write, and reading
// back the older copy would quietly lose what memory holds).
let memQueue = [];
let memHolds = false;
function readQueue() {
  if (memHolds) return memQueue;
  const raw = lsGet(QUEUE_KEY);
  if (raw == null) return ls() ? [] : memQueue;
  try {
    const q = JSON.parse(raw);
    return Array.isArray(q) ? q.filter((x) => x && typeof x.id === 'string' && x.e && typeof x.t === 'string') : [];
  } catch { return []; }
}
function writeQueue(q) {
  memQueue = q;
  if (!q.length) { lsRemove(QUEUE_KEY); memHolds = false; return; }
  memHolds = !lsSet(QUEUE_KEY, JSON.stringify(q));
}
function withQueue(fn) {
  const q = readQueue();
  const out = fn(q);
  bound(q);
  writeQueue(q);
  return out;
}

function bound(q) {
  const now = Date.now();
  for (let i = q.length - 1; i >= 0; i--) {
    const age = now - Date.parse(q[i].t);
    if (!(age < (q[i].k === 'usage' ? USAGE_TTL : ERROR_TTL))) q.splice(i, 1);
  }
  const sizes = q.map((x) => JSON.stringify(x).length + 1);
  let total = sizes.reduce((a, b) => a + b, 2);
  while (q.length && (q.length > MAX_ENTRIES || total > MAX_BYTES)) {
    let idx = -1;
    for (let i = 0; i < q.length; i++) if (q[i].k !== 'error') { idx = i; break; }
    if (idx < 0) idx = 0;
    total -= sizes[idx];
    sizes.splice(idx, 1);
    q.splice(idx, 1);
  }
}

// Errors waiting — Diagnostics' "did Kevin already get this?". Usage has its
// own line there (usageCounts), so taps never read as reports in flight.
export function pendingReports() {
  try { const q = readQueue(); bound(q); return q.filter((x) => x.k !== 'usage').length; } catch { return 0; }
}

// Switching reports off throws away what was waiting: off means nothing
// leaves, including what was queued before the switch.
export function clearReports() {
  memQueue = [];
  memHolds = false;
  usageBuf = [];
  if (usageTimer) { clearTimeout(usageTimer); usageTimer = null; }
  for (const k in tallies) delete tallies[k];
  stretchClean = false; // what this stretch counted before Off is gone with it
  lsRemove(QUEUE_KEY);
}

// This page load's errors, in MEMORY only and keyed on their raw words
// (never stored): how many journal lines and reports each has had, and the
// report its repeats fold into. A repeat costs a Map lookup, not a report
// build and a queue rewrite.
const seen = new Map();
let sessionReports = 0;
let sessionDropped = 0;
const pendingFolds = new Map(); // report id -> repeats not yet written
let foldTimer = null;

function applyFolds() {
  if (foldTimer) { clearTimeout(foldTimer); foldTimer = null; }
  if (!pendingFolds.size) return;
  const folds = new Map(pendingFolds);
  pendingFolds.clear();
  const at = new Date().toISOString();
  withQueue((q) => {
    for (let i = 0; i < q.length; i++) {
      const n = folds.get(q[i].id);
      if (n) { q[i].n = (q[i].n || 1) + n; q[i].last = at; }
    }
  });
}
function scheduleFolds() {
  if (!foldTimer) foldTimer = setTimeout(() => { foldTimer = null; applyFolds(); }, FOLD_WRITE_MS);
}

// A report on its way (fetched, or handed to a beacon) takes no more
// repeats: one folded into a report that is then dropped as sent would be
// lost with it (review F5). The next repeat starts a new report.
function retarget(ids) {
  seen.forEach((v) => { if (v.target && ids.indexOf(v.target) >= 0) v.target = null; });
}

// The one place an error is queued. Allowlisted usage events (`track`,
// below) are written in batches by writeUsage, with kind 'usage', the same
// base properties and the same bounds.
function enqueue(kind, event, properties) {
  const id = uuid();
  if (properties.build == null) awaitingBuild.push(id);
  withQueue((q) => {
    q.push({ id: id, k: kind, t: new Date().toISOString(), n: 1, s: SESSION, e: { event: event, properties: properties } });
  });
  return id;
}

// Every report carries these (DESIGN §2b/§2c). Future usage events share it.
function baseProps() {
  const b = buildInfo || { build: null, stamp: null, sw: null };
  const d = device();
  const motion = motionFacts();
  let vw = 0;
  let vh = 0;
  try { vw = window.innerWidth; vh = window.innerHeight; } catch { /* no window */ }
  const p = {
    distinct_id: deviceId(),
    $process_person_profile: false,
    $geoip_disable: true,
    $lib: 'festival-navigator',
    build: b.build,
    stamp: b.stamp,
    sw: b.sw,
    session: SESSION,
    host: hostKind(),
    screen: screenNow(),
    sync_state: syncNow(),
    online: online(),
    standalone: standalone(),
    $device: d.$device,
    $device_type: d.$device_type,
    $os: d.$os,
    $os_version: d.$os_version,
    $browser: d.$browser,
    $browser_version: d.$browser_version,
    engine: d.engine,
    viewport: round50(vw) + 'x' + round50(vh),
    reduced_motion: motion.reducedMotion,
    low_power: motion.lowPower,
    strip_route: motion.stripRoute,
    strip_animation: motion.stripAnimation,
    fest: null,
    pid: null,
    member_name: null, // the person's name in the crew (Eachie's key for it)
  };
  let c = null;
  try { c = provider.context ? provider.context() : null; } catch { c = null; }
  if (c && typeof c === 'object') {
    // Each is checked for its shape before it rides: a festival id (or
    // 'custom'/'unlisted' for a crew's own), a pid (PID_RE — disjoint from
    // every token's length, so a token can never pass here), a short name.
    if (typeof c.fest === 'string' && /^[a-z0-9-]{1,64}$/.test(c.fest)) p.fest = c.fest;
    if (typeof c.pid === 'string' && /^[A-Za-z0-9_-]{10,16}$/.test(c.pid)) p.pid = c.pid;
    if (typeof c.name === 'string' && c.name.length && c.name.length <= 40) p.member_name = c.name;
  }
  return p;
}

// ---- turning a thrown value into a report ------------------------------------------
function describe(kind, err) {
  if (err && typeof err === 'object') {
    const hasMessage = err.message !== undefined && err.message !== null;
    let text = '';
    try { text = hasMessage ? String(err.message) : String(err); } catch { text = 'unknown'; }
    let type = '';
    try { type = typeof err.name === 'string' ? err.name : ''; } catch { type = ''; }
    let stack = null;
    try { stack = typeof err.stack === 'string' ? err.stack : null; } catch { stack = null; }
    return { type: type || 'Error', value: text || 'unknown', stack: stack };
  }
  let text = 'unknown';
  try { text = err === undefined || err === null || err === '' ? 'unknown' : String(err); } catch { text = 'unknown'; }
  // A bare string names its own kind (`zoom-close-after-click: dismissed
  // (Escape)`); an error event without an Error object reads as an Error.
  return { type: kind === 'error' || kind === 'promise' ? 'Error' : kind, value: text, stack: null };
}

// Browser notices that are not the app's errors, and would only page Kevin.
function isNoise(d) {
  if (/^ResizeObserver loop/.test(d.value)) return true;
  return d.value === 'Script error.' && !d.stack; // a cross-origin script's, with nothing in it
}

const UNHANDLED = ['error', 'promise', 'module-load'];
// `boot:offline` is fatal too: a friend who cannot see their festival is
// locked out, whatever the cause (no signal and no copy on the phone yet).
const LEVEL = { boot: 'fatal', 'boot:offline': 'fatal', 'module-load': 'fatal', 'zoom-close-after-click': 'warning' };
// A readable issue name where the error's own type says little
// (slack-alert-design.md §5.3). PostHog uses it only on the event that opens
// an issue, for the issue list and the Slack headline. Never for `boot`: the
// template already heads that one "App won't open".
const ISSUE_NAMES = {
  'zoom-close-after-click': 'Zoom closed right after a click',
  'sync:blocked': 'Server refused a sync',
  'module-load': 'App code didn’t load',
  'boot:offline': 'Festival unreachable and not on the phone yet',
  'festival:stand-in': 'A festival file is broken or missing',
};
// The words each engine uses for "the request never got an answer".
const NETWORK_FAILURE = /^(?:Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?|The network connection was lost\.?|The Internet connection appears to be offline\.?)$/;
function issueName(kind, value) {
  if (kind === 'boot') return null;
  if (ISSUE_NAMES[kind]) return ISSUE_NAMES[kind];
  return NETWORK_FAILURE.test(value) ? 'Network request failed' : null;
}

// The error event's own file, line and column, when the error brought no
// stack worth parsing — a module that failed to PARSE (the old-Safari case)
// arrives exactly like that, and the file is the whole story.
function eventFrame(at, known) {
  if (!at || typeof at.filename !== 'string' || !at.filename) return null;
  const line = Number(at.lineno) || 0;
  return frame('?', at.filename, line, Number(at.colno) || 0, known);
}

// A kind (and the type a bare string takes from it) is a name the code wrote
// — `zoom-close-after-click`, `sync:blocked` — never data a person typed. The
// 20-character token rule cut it to ‹token› (Kevin's first live reports,
// 2026-09-25), so a lower-case, hyphen- or colon-joined word name keeps its
// words; the device's own secrets are still cut from it first, and anything
// else still goes through the full scrubber.
const CODE_NAME = /^[a-z][a-z0-9]*(?:[-:][a-z0-9]+)*$/;
function nameText(text, known) {
  if (!CODE_NAME.test(text) || text.length > 60) return scrubText(text, known);
  const list = known || knownSecrets();
  let t = text;
  for (let i = 0; i < list.length; i++) t = t.split(list[i]).join(MARK.token);
  return t;
}

function buildReport(kind, d, known, at) {
  const value = scrubText(d.value, known).slice(0, 300);
  const type = nameText(d.type, known).slice(0, 60) || 'Error';
  let frames = parseStack(d.stack, known);
  let synthetic = !d.stack;
  if (!frames.length) {
    const f = eventFrame(at, known);
    if (f) { frames = [f]; synthetic = true; }
  }
  const exception = {
    type: type,
    value: value,
    mechanism: { handled: UNHANDLED.indexOf(kind) < 0, synthetic: synthetic, type: 'generic' },
  };
  if (frames.length) exception.stacktrace = { type: 'raw', frames: frames };
  const props = baseProps();
  props.$exception_list = [exception];
  props.$exception_level = LEVEL[kind] || 'error';
  props.kind = nameText(String(kind), known).slice(0, 60);
  const named = issueName(kind, value);
  if (named) props.$issue_name = named;
  // With no stack there is nothing for PostHog to group on but the words, so
  // each cause is its own issue (DESIGN §2c.8).
  if (!frames.length) props.$exception_fingerprint = (props.kind + ':' + type + ':' + value).slice(0, 400);
  return props;
}

// What makes two errors "the same" for this page load: kind, type, the words
// with every number blurred (a loop's changing index or pixel count), and the
// first two frames. Raw, so in memory only — never stored, never sent.
function sameKey(kind, d, at) {
  let where = '';
  if (d.stack) {
    const lines = d.stack.split('\n');
    for (let i = 0, got = 0; i < lines.length && got < 2; i++) {
      if (/:\d+:\d+/.test(lines[i])) { where += lines[i].trim() + '|'; got++; }
    }
  }
  if (!where && at && at.filename) where = at.filename + ':' + at.lineno + ':' + at.colno;
  return kind + '|' + d.type + '|' + String(d.value).replace(/\d+/g, '#').slice(0, 200) + '|' + where;
}

// `at` (optional): the error event's {filename, lineno, colno}.
export function record(kind, err, at) {
  try {
    const d = describe(kind, err);
    if (isNoise(d)) return;
    const key = sameKey(kind, d, at);
    let e = seen.get(key);
    if (!e) {
      if (seen.size >= MAX_KEYS) { sessionDropped++; return; }
      e = { journaled: 0, queued: 0, target: null };
      seen.set(key, e);
    }
    let known = null;
    // The journal keeps the first few of each: a loop must not push every
    // other entry out of its twenty slots.
    if (e.journaled < JOURNAL_REPEATS) {
      e.journaled++;
      known = knownSecrets();
      try { journal(kind, d, known, at); } catch { /* the journal is best-effort */ }
    }
    if (!reporting()) return;
    if (e.target) {
      pendingFolds.set(e.target, (pendingFolds.get(e.target) || 0) + 1);
      scheduleFolds();
      return;
    }
    if (e.queued >= PER_SESSION || sessionReports >= SESSION_CAP) { sessionDropped++; return; }
    e.queued++;
    sessionReports++;
    askBuild();
    e.target = enqueue('error', '$exception', buildReport(kind, d, known || knownSecrets(), at));
  } catch { /* a journal must never be the thing that throws */ }
}

// ---- usage (v108) ----------------------------------------------------------------
// track(name, props): how the app is used, never what is in it (DESIGN §2b;
// Kevin, 2026-10-01: "do it now"). Only the events and values below can
// leave: an unknown event, an unknown property, or a value outside its shape
// is dropped and counted — never sent, never coerced. There is no free text
// here at all: every value is a boolean, a bounded whole number, a rounded
// duration, or one word from its own list. The same switch as crash reports
// (Settings: "Send crash reports and usage to Kevin"); the same queue, which
// already sends usage after errors and evicts it first. track() never throws
// and never waits: a counter must never be the thing that breaks a pick.
const B = 'b';   // true / false
const N = 'n';   // a whole number, 0..999
const MS = 'ms'; // a duration: rounded to 50 ms, at most 10 minutes
const SECS = 's'; // a long duration: whole seconds, at most a day
const PATHS = ['warm', 'cold', 'landing', 'join', 'badlink', 'create', 'fatal', 'offline'];
const DAY_KINDS = ['grid', 'stack', 'dated'];
const NOTE_TARGETS = ['fest', 'date', 'section', 'artist', 'all'];
const FILE_KINDS = ['photo', 'gif', 'pdf', 'video', 'other'];
const SYNC_WORDS = ['online', 'syncing', 'offline', 'error', 'blocked'];
export const USAGE = {
  app_open: { path: PATHS, page_load: B, build_changed: B }, // page_load false: a retry or crew switch in an open page
  warm_open: { result: ['hit', 'miss'], miss_reason: ['no_member', 'no_cached_doc', 'no_saved_fest', 'no_cached_catalog', 'no_cached_fest_file'] },
  first_paint: { ms_to_wall: MS, nav_ms: MS, path: ['warm', 'cold'] },
  fest_view: { via: ['boot', 'link', 'switch', 'season_step', 'stand_in'] },
  day_view: { via: ['tap', 'boot'], day_kind: DAY_KINDS, is_today: B },
  view_switch: { to: ['board', 'list'] },
  pick: { from: N, to: N, via: ['click', 'key', 'step', 'waiting'], surface: ['card', 'row', 'zoom'] },
  now_tap: { stops: N, highlight: B, landed: ['line', 'card', 'none'] },
  zoom_open: { route: ['mouse', 'keyboard'] },
  zoom_close: { why: ['escape', 'away', 'scroll', 'door', 'other'], dwell_ms: MS },
  notes_open: { target: NOTE_TARGETS },
  note_write: { target: NOTE_TARGETS, kind: ['new', 'reply', 'edit', 'delete'], len: ['short', 'medium', 'long'] },
  pin: { on: B, target: NOTE_TARGETS },
  // Reporting a note and hiding a person are counted nowhere: every event here
  // carries the member's name, and who did either is nobody's to read.
  // Files in notes (2026-12-18): what kind, and how it went. Never a name, a
  // size or a word about what is in one.
  file_add: { kind: FILE_KINDS, result: ['ok', 'big', 'kind', 'unreadable'] },
  file_sent: { kind: FILE_KINDS },
  file_open: { kind: FILE_KINDS, from: ['pin', 'thread'] },
  plan_open: { via: ['peek', 'link', 'menu', 'drag'] },
  spotify: { action: ['connect_start', 'scan_start', 'scan_done', 'scan_fail', 'playlist_make', 'access_request'] },
  sync_state: { from: SYNC_WORDS, to: SYNC_WORDS, secs_in_from: SECS }, // offline can last hours
  new_build: { action: ['strip_shown', 'strip_tapped', 'update_checked'] },
  share: { kind: ['invite', 'member_link', 'copy_link', 'my_link', 'export', 'day_image', 'plan', 'crew_link'] },
  setting: { setting: ['low_power', 'stay_offline', 'set_alerts'], on: B, level: ['off', 'musts', 'picks'] }, // level: set_alerts only, the one that took
  join_shelf: { step: ['open', 'look', 'joined'] },
  calm_screen: { step: ['shown', 'retried'] },
  landing_view: { crews: N, context: ['standalone', 'browser'] },
  session_end: { duration_s: SECS, picks: N, zooms: N, now_taps: N, notes: N, shares: N, dropped: N },
};
const USAGE_CAP = 400;        // usage events one page load may queue
const USAGE_EVENT_CAP = 60;   // any one event, per page load (hovers zoom a lot)
const USAGE_WRITE_MS = 2000;  // taps gather in memory and reach storage together
const USAGE_SEND_MS = 2 * 60 * 1000; // a queue of usage alone goes at most this often
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function usageValue(shape, v) {
  if (shape === B) return typeof v === 'boolean' ? v : undefined;
  if (shape === N || shape === MS || shape === SECS) {
    if (typeof v !== 'number' || !isFinite(v) || v < 0) return undefined;
    if (shape === SECS) return Math.min(Math.round(v), 86400);
    return shape === N ? Math.min(Math.round(v), 999) : Math.min(Math.round(v / 50) * 50, 600000);
  }
  if (Array.isArray(shape)) return typeof v === 'string' && shape.indexOf(v) >= 0 ? v : undefined;
  return undefined;
}

// The error report's own base, minus what usage has no use for.
// What every usage event carries, NAMED — never "the error base minus a few":
// a field someone adds to baseProps for a crash report reaches usage only by
// being written here too. (The name in the crew rides by Kevin's decision of
// 2026-09-24, and Settings says so.)
export const USAGE_BASE = ['distinct_id', '$process_person_profile', '$geoip_disable', '$lib', 'build', 'stamp', 'sw',
  'session', 'host', 'screen', 'online', 'standalone', '$device', '$device_type', '$os', '$os_version',
  '$browser', '$browser_version', 'engine', 'viewport', 'reduced_motion', 'low_power', 'fest', 'pid', 'member_name'];
function usageBase() {
  const b = baseProps();
  const p = {};
  for (let i = 0; i < USAGE_BASE.length; i++) if (has(b, USAGE_BASE[i])) p[USAGE_BASE[i]] = b[USAGE_BASE[i]];
  return p;
}

let usageCount = 0;
let usageDropped = 0;
const usageByEvent = Object.create(null);
let usageBuf = [];
let usageTimer = null;
// The pace of usage alone. A fetch waits two minutes from the page's load or
// its last send, so an open's first sync never shares a festival field's
// network with a tap count. The hide beacon waits only on the last send, so a
// short open still delivers — once per two minutes however often the phone
// goes in and out of a pocket.
let lastSentAt = 0; // this page's last accepted send, fetch or beacon
const pageLoadAt = Date.now();
// Counts for session_end: kept even when the detail was capped away.
const tallies = Object.create(null);
let visibleSince = Date.now();
let droppedBefore = 0;      // usageDropped when this stretch began
let stretchOpen = true;   // ended once, by whichever of hidden / pagehide comes first
let stretchClean = true;  // reports stayed on for the whole stretch

export function track(name, props) {
  try {
    if (typeof name !== 'string' || !has(USAGE, name)) { usageDropped++; return; }
    if (window.__fnSample === true) return; // the sample crew (js/sample.js): nobody's real picks or crew to count
    // Off counts nothing, and a stretch that saw Off sends no summary.
    if (!reporting()) { stretchClean = false; return; }
    tallies[name] = (tallies[name] || 0) + 1;
    const n = usageByEvent[name] || 0;
    // The caps hold the detail; the stretch summaries are what survives a
    // home-screen page left open all festival day (DESIGN §2b), so they are
    // never capped — there is at most one per time the page is hidden.
    if (name !== 'session_end' && (usageCount >= USAGE_CAP || n >= USAGE_EVENT_CAP)) { usageDropped++; return; }
    usageByEvent[name] = n + 1;
    if (name !== 'session_end') usageCount++; // the summaries never use up the detail's room
    const spec = USAGE[name];
    const p = usageBase();
    if (props && typeof props === 'object') {
      for (const k in props) {
        if (!has(props, k) || props[k] === undefined) continue; // not given: not a refusal
        const v = has(spec, k) ? usageValue(spec[k], props[k]) : undefined;
        if (v === undefined) usageDropped++;
        else p[k] = v;
      }
    }
    usageBuf.push({ t: new Date().toISOString(), event: name, p: p });
    if (!usageTimer) usageTimer = setTimeout(writeUsage, USAGE_WRITE_MS);
  } catch { /* a counter must never be the thing that throws */ }
}

// The gathered taps go to the queue in one write.
function writeUsage() {
  if (usageTimer) { clearTimeout(usageTimer); usageTimer = null; }
  if (!usageBuf.length) return;
  const items = usageBuf;
  usageBuf = [];
  try {
    if (!reporting()) return;
    askBuild();
    withQueue((q) => {
      for (let i = 0; i < items.length; i++) {
        const id = uuid();
        if (items[i].p.build == null) awaitingBuild.push(id);
        q.push({ id: id, k: 'usage', t: items[i].t, n: 1, s: SESSION, e: { event: items[i].event, properties: items[i].p } });
      }
    });
  } catch { /* best-effort */ }
}

// The page goes hidden: what this stretch of looking held, in counts. A
// stretch with nothing in it sends nothing.
function openStretch() {
  if (stretchOpen) return;
  stretchOpen = true;
  stretchClean = true;
  visibleSince = Date.now();
  droppedBefore = usageDropped;
}
function endStretch() {
  try {
    if (!stretchOpen) { writeUsage(); return; }
    stretchOpen = false;
    if (!stretchClean || !reporting()) { for (const k in tallies) delete tallies[k]; writeUsage(); return; }
    const secs = Math.round((Date.now() - visibleSince) / 1000);
    const c = (k) => tallies[k] || 0;
    const dropped = usageDropped - droppedBefore;
    const any = c('pick') + c('zoom_open') + c('now_tap') + c('notes_open') + c('share') + dropped;
    if (secs >= 2 || any) {
      track('session_end', {
        duration_s: secs, picks: c('pick'), zooms: c('zoom_open'), now_taps: c('now_tap'),
        notes: c('notes_open'), shares: c('share'), dropped: dropped,
      });
    }
    for (const k in tallies) delete tallies[k];
    droppedBefore = usageDropped;
    writeUsage();
  } catch { /* best-effort */ }
}

// Diagnostics: this page's usage so far, by event — counts only.
export function usageCounts() {
  const out = {};
  for (const k in usageByEvent) out[k] = usageByEvent[k];
  return { queued: usageCount, dropped: usageDropped, byEvent: out };
}

// ---- sending ------------------------------------------------------------------------
function pick(queue, budget, skipBeaconed) {
  // Errors first, whatever came before them: a boot crash's only way out may
  // be a 16 KB beacon, and days of a field's tap counts must not fill it (the
  // Claude review of v108). Each kind keeps its own order.
  const q = queue.filter((x) => x.k !== 'usage').concat(queue.filter((x) => x.k === 'usage'));
  const chosen = [];
  let bytes = 80;
  for (let i = 0; i < q.length && chosen.length < BATCH_MAX; i++) {
    if (skipBeaconed && q[i].b) continue;
    const ev = toEvent(q[i]);
    const size = JSON.stringify(ev).length + 1;
    if (bytes + size > budget) {
      if (!chosen.length && size + 80 > budget && !skipBeaconed) chosen.push({ id: q[i].id, ev: null }); // too big to ever go: let it drop
      break;
    }
    bytes += size;
    chosen.push({ id: q[i].id, ev: ev });
  }
  return chosen;
}

function toEvent(x) {
  const properties = {};
  const src = x.e.properties || {};
  for (const k in src) if (Object.prototype.hasOwnProperty.call(src, k)) properties[k] = src[k];
  properties.count = x.n || 1;
  return { uuid: x.id, event: x.e.event, timestamp: x.t, properties: properties };
}

function body(key, events) {
  return JSON.stringify({ api_key: key, sent_at: new Date().toISOString(), batch: events });
}

function drop(ids) {
  if (!ids.length) return;
  withQueue((q) => {
    for (let i = q.length - 1; i >= 0; i--) if (ids.indexOf(q[i].id) >= 0) q.splice(i, 1);
  });
}

let inFlight = false;
let retryAt = 0;
let failures = 0;
function backoff() {
  failures++;
  retryAt = Date.now() + Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * Math.pow(2, failures - 1));
}

// Send what is waiting over fetch. Resolves true when a batch was accepted;
// never rejects — an unhandled rejection from here would be recorded as an
// error, and that is a loop.
export async function flushReports() {
  if (inFlight || Date.now() < retryAt) return false;
  inFlight = true;
  try {
    if (!maySend()) return false;
    await buildReady();
    if (!maySend()) return false;
    applyFolds();
    writeUsage();
    const key = reportKey();
    const waiting = readQueue();
    // Usage alone waits its turn: a radio woken every poll for a tap count is
    // a battery cost at a festival. An error goes at once and takes usage along.
    if (!waiting.some((x) => x.k !== 'usage') && Date.now() - Math.max(lastSentAt, pageLoadAt) < USAGE_SEND_MS) return false;
    const chosen = pick(waiting, FETCH_BYTES, false);
    const poisoned = chosen.filter((c) => !c.ev).map((c) => c.id);
    const events = chosen.filter((c) => c.ev).map((c) => c.ev);
    if (poisoned.length) drop(poisoned);
    if (!events.length) return false;
    const ids = events.map((ev) => ev.uuid);
    retarget(ids);
    let ctl = null;
    try { ctl = typeof AbortController === 'function' ? new AbortController() : null; } catch { ctl = null; }
    const timer = ctl ? setTimeout(() => { try { ctl.abort(); } catch { /* done */ } }, SEND_TIMEOUT_MS) : null;
    let res = null;
    try {
      res = await window.fetch(REPORT_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body(key, events),
        credentials: 'omit',
        cache: 'no-store',
        signal: ctl ? ctl.signal : undefined,
      });
    } catch { res = null; } finally { if (timer) clearTimeout(timer); }
    if (!res) { backoff(); return false; }
    if (res.ok) { failures = 0; lastSentAt = Date.now(); drop(ids); return true; }
    // Refused for good — a malformed batch, no key, no door on this host
    // (401/403/404): the same bytes get the same answer every time, and
    // retrying them would stall everything behind them. A 408, a 429 or a
    // 5xx may pass: kept, and the next try waits (review F2).
    const s = res.status;
    if (s >= 400 && s < 500 && s !== 408 && s !== 429) drop(ids);
    else backoff();
    return false;
  } catch {
    return false;
  } finally {
    inFlight = false;
  }
}

// The page is going away: hand what is waiting to the browser, which finishes
// a beacon even after the page is gone. A beacon's answer can't be read, so
// its reports stay queued, marked, and the next fetch sends them again with
// the SAME uuid and timestamp — PostHog's documented way to make a resend
// count once. A lost report is worse than a double-counted one.
export function beaconReports() {
  try {
    // Low power does not hold a report back: one exists only after an error,
    // and a boot crash — no sync will ever succeed — has only this way out
    // (review F4).
    if (!maySend()) return false;
    const nav = window.navigator;
    if (!nav || typeof nav.sendBeacon !== 'function') return false;
    applyFolds();
    writeUsage();
    const key = reportKey();
    const waiting = readQueue();
    // Usage alone keeps its pace, and Low power sends it only after a sync
    // (DESIGN §2e.3); an error goes regardless and takes usage along.
    if (!waiting.some((x) => x.k !== 'usage' && !x.b)
      && (Date.now() - lastSentAt < USAGE_SEND_MS || motionFacts().lowPower === true)) return false;
    const chosen = pick(waiting, BEACON_BYTES, true).filter((c) => c.ev);
    if (!chosen.length) return false;
    // text/plain: a CORS-safelisted type in every browser; PostHog reads the
    // JSON regardless.
    const blob = new window.Blob([body(key, chosen.map((c) => c.ev))], { type: 'text/plain;charset=UTF-8' });
    let ok = false;
    // Called ON navigator: a bare or re-homed sendBeacon throws Illegal
    // invocation in every browser (CLAUDE.md, WebIDL receivers).
    try { ok = nav.sendBeacon(REPORT_PATH, blob) === true; } catch { ok = false; }
    if (ok) {
      const ids = chosen.map((c) => c.id);
      retarget(ids);
      lastSentAt = Date.now();
      // An error a beacon carried stays, marked, and goes again by fetch with
      // the same uuid (a lost report is worse than a double-counted one).
      // Usage does not: a tap count sent twice reads double until PostHog
      // merges it, and losing one to a beacon that never landed costs little.
      withQueue((q) => {
        for (let i = q.length - 1; i >= 0; i--) {
          if (ids.indexOf(q[i].id) < 0) continue;
          if (q[i].k === 'usage') q.splice(i, 1);
          else q[i].b = 1;
        }
      });
    }
    return ok;
  } catch { return false; }
}

// ---- the hooks ----------------------------------------------------------------------
let hooked = false;
function flushSoon() { flushReports().then(() => {}, () => {}); }

export function hookGlobalErrors() {
  if (hooked) return;
  hooked = true;
  try {
    window.addEventListener('error', (e) => record('error', e.error || e.message, e));
    window.addEventListener('unhandledrejection', (e) => record('promise', e.reason));
    // A module script that fails to LOAD (a file missing from the worker's
    // shell, a 404 on a bad deploy) fires on its <script>, not on window, and
    // leaves a blank page — so it is caught on the way down.
    window.addEventListener('error', (e) => {
      const t = e && e.target;
      if (!t || t === window || t.tagName !== 'SCRIPT' || t.type !== 'module') return;
      let path = '?';
      try { path = new URL(t.src).pathname; } catch { path = '?'; }
      // Chrome fires on the entry script whichever of its files failed.
      record('module-load', 'a file the app needs did not load (from ' + path + ')');
    }, true);
    // Send after a sync succeeds (the network works and the radio is awake),
    // and when the browser says it is back online — never on a timer. Low
    // power doesn't hold reports back: they only exist after an error.
    window.addEventListener('fn:synced', flushSoon);
    window.addEventListener('online', flushSoon);
    // The hide beacon goes AFTER the crew's own (sync.js flushOnHide, wired
    // by app.js on the document): both share the browser's 64 KB keepalive
    // budget, and a pick outranks a crash report. visibilitychange bubbles
    // from the document to the window, so a window listener runs after every
    // document listener whenever it was added. pagehide fires at the window
    // itself, so that one is wired at `load`, after app.js has wired its own.
    // The stretch ends at whichever comes first — iOS Safari can fire only
    // pagehide (Copilot's review of v108) — and starts again when the page is
    // seen again, a back-forward restore included.
    window.addEventListener('visibilitychange', () => {
      if (window.document.visibilityState === 'hidden') { endStretch(); beaconReports(); }
      else openStretch();
    });
    window.addEventListener('pageshow', (e) => { if (e && e.persisted) openStretch(); });
    // A page that loads hidden (a background tab) starts with no stretch: the
    // first time it is seen opens one, so its time unseen is never counted.
    if (window.document.visibilityState === 'hidden') stretchOpen = false;
    const wirePagehide = () => { window.addEventListener('pagehide', () => { endStretch(); beaconReports(); }); };
    if (window.document.readyState === 'complete') wirePagehide();
    else window.addEventListener('load', wirePagehide, { once: true });
    // Which build this page runs, asked now, whether reports are on or not:
    // the worker in control at boot served these modules, and a newer one
    // that takes over later would answer for ITS build (the Diagnostics
    // paste and the "Get the latest version" row read this, v116). A message
    // to this phone's own worker: nothing leaves.
    askBuild();
  } catch { /* a journal must never be the thing that throws */ }
}

// The motion facts behind a "the stage names stutter" report (2026-09-23), so
// the next one answers itself in one paste: whether the phone asks for
// reduced motion, whether the app's Low power is on, and which way the stage
// strip on the current wall follows its columns — 'timeline' (the compositor
// moves it with the grid), 'transform' (a scroll handler, a frame behind on a
// phone) or 'none' (no grid on the wall right now). The route is the one the
// wall TOOK (wall.js followStrip writes it on the strip); `stripAnimation` is
// the engine's own word for the follow's animation, so a rule that froze it
// would show here as 'none'. Unknown is null, never a guess.
function motionFacts() {
  const facts = { reducedMotion: null, lowPower: null, stripRoute: 'none', stripAnimation: null, hand: null, handBy: null };
  // The hand behind the last press, key or click — 'finger' (a tap opens a
  // card's shelf), 'mouse' or 'keyboard' (a click or Enter picks), or
  // 'assistive' (a click with no pointer and no key of its own — VoiceOver,
  // Switch Control — which opens the shelf too) — and what decided the last
  // click's: 'type' (the click's own pointerType), 'press' (the pointer press
  // it answered: WebKit types a finger's click "mouse"), 'key', or 'none' — as
  // the zoom module says them on the page (card-facts.js sayHand, the tap
  // change, 2026-09-26). Null until the first press.
  try {
    const d = window.document.documentElement.dataset;
    facts.hand = d.hand || null;
    facts.handBy = d.handBy || null;
  } catch { /* no document */ }
  try { facts.reducedMotion = !!window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* no media queries */ }
  try { facts.lowPower = window.document.body.classList.contains('low-power'); } catch { /* no body yet */ }
  try {
    const strip = window.document.querySelector('#wall-root .stage-strip[data-follow]');
    if (strip) {
      facts.stripRoute = strip.dataset.follow;
      const row = strip.querySelector('.times-grid');
      facts.stripAnimation = (row && window.getComputedStyle(row).animationName) || null;
    }
  } catch { /* a journal must never be the thing that throws */ }
  return facts;
}

// The shareable dump: enough to see what a phone saw, nothing private. Since
// v88 it also says whether reports are on and how many are still waiting, so
// a friend's paste answers "did Kevin already get this?". Since v116 its
// build is the one crash reports carry — the worker that served this page,
// else the page's own fn-build meta, else a guess from the cache names — and
// `buildFrom` says which ('worker', 'page', 'cache-guess' or 'unknown').
// Before, it was always the guess: the first festival-nav-v* cache name,
// which right after an update can be either version.
export async function diagnostics() {
  let build = null;
  let buildFrom = 'unknown';
  try {
    await buildReady();
    if (buildInfo && buildInfo.build) { build = buildInfo.build; buildFrom = buildInfo.from || 'unknown'; }
  } catch { /* no worker, no meta, no caches: unknown */ }
  let ua = '';
  try { ua = window.navigator.userAgent; } catch { ua = ''; }
  return Object.assign({
    build: build,
    buildFrom: buildFrom,
    ua: ua,
    viewport: window.innerWidth + 'x' + window.innerHeight,
    online: online(),
  }, motionFacts(), {
    reports: reportKey() ? (reportsOn() ? 'on' : 'off') : 'not set up',
    reportsWaiting: pendingReports(),
    reportsHeldBack: sessionDropped,
    usage: usageCounts(), // this page's usage, by event — counts only (v108)
    at: new Date().toISOString(),
    errors: recent(),
  });
}
