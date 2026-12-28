// The door to the sample crew: /?sample. index.html loads this before anything
// else of the app's, and only at that address.
//
// The app that follows is the whole app, and it doesn't know: what changes is
// what it stands on. The phone's storage is swapped for memory and the server
// for sample-crew.js, so a stranger can pick and write notes, a friend with
// crews of their own can look at the sample, and neither can touch a real
// crew, a queued photo or a saved name. All that is sent is what the app sends
// from any page, a crash report and the page-view count (errlog.js), and a phone
// that turned those off, or stays offline, sends neither from here.
//
// All or nothing: every swap is made and checked before the page is called the
// sample. One that fails puts back the ones before it, and the page is the
// ordinary app at an ordinary address.
import { shiftDate } from './shift-date.mjs';
import { answer, asItWas, SAMPLE_FEST, SAMPLE_ME, SAMPLE_MOMENT, SAMPLE_TOKEN } from './sample-crew.js';

const SETTINGS = 'fn_settings_v1';
// index.html's own marks, in this tab: without them a build that can't start
// would repair itself for ever.
const PAGES_OWN = new Set(['fn_repaired_at', 'fn_fetch_once']);

function memoryStore(real = null) {
  const held = new Map();
  const store = (k) => (real && PAGES_OWN.has(k) ? real : null);
  return {
    getItem: (k) => { const s = store(k); return s ? s.getItem(k) : held.has(String(k)) ? held.get(String(k)) : null; },
    setItem: (k, v) => { const s = store(k); if (s) s.setItem(k, v); else held.set(String(k), String(v)); },
    removeItem: (k) => { const s = store(k); if (s) s.removeItem(k); else held.delete(String(k)); },
    clear: () => held.clear(),
    key: (i) => [...held.keys()][i] ?? null,
    get length() { return held.size; },
  };
}
const readable = (name) => { try { return window[name]; } catch { return null; } };

function swapIn(what) {
  const was = [];
  try {
    for (const [name, value] of Object.entries(what)) {
      was.push([name, Object.getOwnPropertyDescriptor(window, name)]);
      Object.defineProperty(window, name, { configurable: true, enumerable: true, writable: true, value });
      if (window[name] !== value) throw new Error(`the sample can't stand in for ${name}`);
    }
    return true;
  } catch (e) {
    for (const [name, d] of was) { if (d) Object.defineProperty(window, name, d); else delete window[name]; }
    console.warn(e);
    return false;
  }
}

function open() {
  const mine = readable('localStorage');
  // What this phone chose about itself, not about its crews. Stay offline isn't
  // carried, because the lineup has to come from somewhere; what it says about
  // reports and the count is.
  let chose = {};
  try {
    const { lowPower, crashReports, stayOffline } = JSON.parse(mine.getItem(SETTINGS)) || {};
    chose = { lowPower, crashReports: stayOffline ? false : crashReports };
  } catch { /* nothing chosen, or storage is blocked */ }
  const phone = memoryStore();
  phone.setItem(SETTINGS, JSON.stringify(chose));
  phone.setItem('fn_crews_v3', JSON.stringify([{ token: SAMPLE_TOKEN, name: 'A sample crew' }]));
  phone.setItem('fn_active_crew_v3', SAMPLE_TOKEN);
  phone.setItem(`fn_me_v3_${SAMPLE_TOKEN}`, SAMPLE_ME);
  phone.setItem(`fn_crew_fest_v3_${SAMPLE_TOKEN}`, SAMPLE_FEST);

  const realFetch = window.fetch.bind(window);
  const said = ({ status, json }) => new Response(JSON.stringify(json), { status, headers: { 'Content-Type': 'application/json' } });
  const parsed = (text) => { try { return JSON.parse(text); } catch { return null; } };
  const call = (url, method, body) => answer({ name: url.pathname.slice('/api/'.length), method, query: url.searchParams, body: parsed(body) });

  const fetchHere = async (input, options = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url || String(input), location.href);
    if (url.origin === location.origin && url.pathname.startsWith('/api/')) return said(call(url, (options.method || 'GET').toUpperCase(), options.body));
    const res = await realFetch(input, options);
    if (!res.ok || url.origin !== location.origin || !['index', SAMPLE_FEST].some((f) => url.pathname === `/data/festivals/${f}.json`)) return res;
    return said({ status: 200, json: asItWas(await res.json()) });
  };

  const swapped = swapIn({
    localStorage: phone,
    sessionStorage: memoryStore(readable('sessionStorage')),
    indexedDB: undefined, // the photos waiting to go (outbox.js) stay with their own crew
    fetch: fetchHere,
  });
  if (!swapped) return;

  // The last-second send as the page is put away (sync.js flushOnHide).
  const beacon = navigator.sendBeacon ? navigator.sendBeacon.bind(navigator) : null;
  navigator.sendBeacon = (to, body) => (new URL(to, location.href).pathname.startsWith('/api/') ? true : !!beacon && beacon(to, body));

  shiftDate(Date.parse(SAMPLE_MOMENT));
  // A real crew's link, your own or a new crew, opened in this tab: a page of
  // its own.
  window.addEventListener('hashchange', () => { if (/[#&][gp]=|^#new$/.test(location.hash)) location.replace(`/${location.hash}`); });
  document.documentElement.classList.add('is-sample');
  window.__fnSample = true;
}
open();
