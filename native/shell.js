// The native shell's network layer: what the service worker does on the web,
// done in the page, because a WKWebView on capacitor://localhost has no
// service worker. native/build-www.mjs puts this file first in the bundled
// page's <head>, as a classic script, so it is in place before any module
// asks for anything. It is never loaded on the web.
//
// Four jobs, and nothing else:
//   1. Server calls go home. The app asks for `/api/…` and `/fn-i/…` on its
//      own origin; inside the app that origin is the bundle, so those two
//      prefixes are sent to the canonical host (index.html's
//      fn-canonical-host). The server allows this one origin: api/_lib/guard.mjs
//      APP_ORIGIN and vercel.json's /api headers.
//   2. Festival data is network-first, exactly the worker's rule
//      (service-worker.js dataNetworkFirst): the live file when it answers
//      inside 4 s, else the last copy this phone fetched, else the copy that
//      shipped in the app, else the network however long it takes. So a
//      set-times drop reaches an online phone on its next open, and a phone
//      in a field always has a wall. The same copies are handed to the app's
//      warm open with no network in the way (window.__fnNative.copy, read by
//      js/festivals.js), as the worker's caches are on the web: on a jammed
//      network the wall paints at once and refreshes when the live file lands.
//   3. sendBeacon for those server paths becomes a keepalive fetch without
//      credentials: a beacon always sends credentials, and a credentialed
//      cross-origin request needs a looser CORS answer than this API gives.
//   4. A crew link a friend taps opens here (Universal Links), and so does
//      a person's own me link. iOS hands the
//      app the https link (the site's /.well-known/apple-app-site-association
//      and ios/App/App/App.entitlements name which ones); Capacitor's App
//      plugin passes it to the page as `appUrlOpen`, and this script puts the
//      link's hash on the page, so the app's own boot reads it exactly as a
//      browser opening the link would. The same on a cold start: a link that
//      launches the app is held by the plugin until this listener asks.
//      Only a crew link's hash comes in, or the me link's (`#p=<person token>`
//      alone, on `/`: Kevin's yes, 2026-12-18, so someone who used the site
//      first arrives in the app as themselves; the page strips it from the
//      address before its first await, as on the web). No other link with a
//      person token: the Spotify hop and any crew link carrying one stay in
//      the browser (AGENTS.md, the person token).
//
// Everything else (the app's own files, other hosts) passes through untouched.
// tests/native-shell.test.mjs runs this file's own bytes.
(function (root) {
  'use strict';

  var DATA_PREFIX = '/data/festivals/';
  var HOME_PREFIXES = ['/api/', '/fn-i/'];
  var DATA_BUDGET_MS = 4000; // service-worker.js gives the live file the same 4 s
  var DB_NAME = 'fn_native_data_v1';
  var STORE = 'files';
  var HOST_RE = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
  // The hosts whose crew links open the app: exactly the applinks domains in
  // ios/App/App/App.entitlements (tests/native-links.test.mjs holds the two
  // together). The site answers on all three; links made today say fest.
  var LINK_HOSTS = ['fest.kevinhg.com', 'festival.kevinhg.com', 'crew.kevinhg.com'];
  // The paths a crew link has (js/crew.js crewLink): `/` for a crew-wide
  // link, `/f/<festival id>` for a festival's. As wide as the association
  // file's own patterns (`/` and `/f/?*`), so no link the phone sends here is
  // dropped on the floor; the app reads the festival from the hash anyway.
  var LINK_PATH_RE = /^\/(?:f\/.+)?$/;
  var LINK_HASH_MAX = 2048;
  // A person token or the Spotify flag anywhere the page would find one. This
  // is the page's own reading (js/crew.js personFromHash, `[#&]p=`; js/v3/
  // app.js, `[#&]sp=`), not a split on `&`: a fragment can hold a second `#`,
  // so `#g=…&me=x#p=<token>` has no `p` part when split, yet the page reads
  // the person token straight out of it.
  var PERSON_OR_HOP_RE = /[#&](?:p|sp)=/;
  // The me link's hash, and nothing after it (js/crew.js meLink: `/#p=<token>`).
  // No `&` and no second `#`: a hash that carries more than the person token
  // is not a me link, and the association file keeps it in the browser too
  // (its `p=*&*` and `*#*` excludes). A token cut short still comes in, so
  // the app says the link looks cut off (js/crew.js hashHasBrokenPersonLink).
  var ME_HASH_RE = /^#p=[^&#]+$/;

  function make(env) {
    var loc = env.location;
    // Arrow-style wrappers, never the bare functions: a DOM global called off
    // another object throws Illegal invocation (AGENTS.md, WebIDL receivers).
    var realFetch = env.fetch;
    var realBeacon = env.sendBeacon || null;
    var later = env.setTimeout;
    var db = null; // a promise for the open database, made on first use

    // Where server calls go. A test build may name another host
    // (window.__fnNativeHome, written by build-www.mjs --home); otherwise the
    // page's canonical host, read when asked: this script runs before the
    // <meta> below it has been parsed.
    function home() {
      if (typeof env.home === 'string' && /^https:\/\//.test(env.home)) return env.home.replace(/\/+$/, '');
      var host = '';
      try {
        var m = env.document && env.document.querySelector('meta[name="fn-canonical-host"]');
        host = String((m && m.content) || '').trim();
      } catch (e) { host = ''; }
      return 'https://' + (HOST_RE.test(host) ? host : 'fest.kevinhg.com');
    }

    // What a request is: 'home' (a server call), 'data' (a festival file) or
    // 'pass'. Only requests to this page's own origin are ever rerouted.
    // Scheme and host are compared, never `origin`: a URL on a custom scheme
    // has the origin "null".
    function route(input) {
      var raw = typeof input === 'string' ? input : (input && typeof input.url === 'string' ? input.url : String(input));
      var u;
      try { u = new env.URL(raw, loc.href); } catch (e) { return { kind: 'pass' }; }
      if (u.protocol !== loc.protocol || u.host !== loc.host) return { kind: 'pass' };
      var rest = u.pathname + u.search;
      for (var i = 0; i < HOME_PREFIXES.length; i++) {
        if (u.pathname.indexOf(HOME_PREFIXES[i]) === 0) return { kind: 'home', url: home() + rest };
      }
      if (u.pathname.indexOf(DATA_PREFIX) === 0) return { kind: 'data', path: u.pathname, url: home() + rest };
      return { kind: 'pass' };
    }

    function isRequest(input) {
      return !!input && typeof input === 'object' && typeof input.url === 'string' && typeof input.method === 'string';
    }

    function methodOf(input, init) {
      return String((init && init.method) || (isRequest(input) && input.method) || 'GET').toUpperCase();
    }

    // ---- the phone's own copies (IndexedDB; every failure is "no copy") ----
    function open() {
      if (db) return db;
      db = new Promise(function (resolve) {
        try {
          var req = env.indexedDB.open(DB_NAME, 1);
          req.onupgradeneeded = function () { req.result.createObjectStore(STORE); };
          req.onsuccess = function () { resolve(req.result); };
          req.onerror = function () { resolve(null); };
          req.onblocked = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
      return db;
    }

    function held(path) {
      return open().then(function (d) {
        if (!d) return null;
        return new Promise(function (resolve) {
          try {
            var req = d.transaction(STORE, 'readonly').objectStore(STORE).get(path);
            req.onsuccess = function () { resolve(typeof req.result === 'string' ? req.result : null); };
            req.onerror = function () { resolve(null); };
          } catch (e) { resolve(null); }
        });
      });
    }

    // Kept only when it is JSON: a captive portal answers 200 with a login
    // page, and that must never replace a festival this phone can open.
    function keep(path, text) {
      try { JSON.parse(text); } catch (e) { return Promise.resolve(false); }
      return open().then(function (d) {
        if (!d) return false;
        return new Promise(function (resolve) {
          try {
            var tx = d.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put(text, path);
            tx.oncomplete = function () { resolve(true); };
            tx.onerror = function () { resolve(false); };
            tx.onabort = function () { resolve(false); };
          } catch (e) { resolve(false); }
        });
      });
    }

    function fromText(text) {
      return new env.Response(text, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
    }

    // The copy that shipped in the app, as text; null when the app carries
    // none (a festival newer than this build) or it is not JSON.
    function shipped(path) {
      return realFetch(path).then(function (res) {
        return res && res.ok ? res.text() : null;
      }).then(function (text) {
        if (text === null) return null;
        try { JSON.parse(text); return text; } catch (e) { return null; }
      }, function () { return null; });
    }

    // What this phone holds of a festival file, with no network in the way:
    // the copy it fetched last, else the one that shipped. The web app's warm
    // open reads the worker's caches for its first paint (js/festivals.js
    // cachedJSON); in the app it reads this. Never rejects.
    function copy(path) {
      if (typeof path !== 'string' || path.indexOf(DATA_PREFIX) !== 0) return Promise.resolve(null);
      return held(path).then(function (text) { return text !== null ? text : shipped(path); });
    }

    // The value of `p` if it settles inside `ms`, else null. Never rejects.
    function inTime(p, ms) {
      return new Promise(function (resolve) {
        var done = false;
        var t = later(function () { if (!done) { done = true; resolve(null); } }, ms);
        p.then(function (v) {
          if (done) return;
          done = true;
          try { env.clearTimeout(t); } catch (e) { /* no timer to clear */ }
          resolve(v);
        }, function () {
          if (done) return;
          done = true;
          try { env.clearTimeout(t); } catch (e) { /* no timer to clear */ }
          resolve(null);
        });
      });
    }

    function festivalData(path, liveUrl) {
      // The download is never cut off: a slow file still lands in the phone's
      // copy for the next open, as the worker's does under waitUntil.
      var live = realFetch(liveUrl, { cache: 'no-cache', credentials: 'omit' }).then(function (res) {
        if (res && res.ok) {
          try { res.clone().text().then(function (text) { return keep(path, text); }).catch(function () {}); } catch (e) { /* an answer that cannot be cloned is still an answer */ }
        }
        return res;
      });
      live.catch(function () { /* the race below reads it; the loser must not surface as unhandled */ });
      return inTime(live, DATA_BUDGET_MS).then(function (res) {
        if (res && res.ok) return res;
        return held(path).then(function (text) {
          if (text !== null) return fromText(text);
          // The copy that shipped in the app. A festival newer than this
          // build has none; then the network's own answer, however long.
          return realFetch(path).then(function (bundled) {
            return bundled && bundled.ok ? bundled : live;
          }, function () { return live; });
        });
      });
    }

    function shellFetch(input, init) {
      var r = route(input);
      if (r.kind === 'home') return realFetch(isRequest(input) ? new env.Request(r.url, input) : r.url, init);
      if (r.kind === 'data' && methodOf(input, init) === 'GET') return festivalData(r.path, r.url);
      return realFetch(input, init);
    }

    function shellBeacon(url, data) {
      var r = route(url);
      if (r.kind !== 'home') return realBeacon ? realBeacon(url, data) : false;
      try {
        realFetch(r.url, { method: 'POST', body: data, keepalive: true, credentials: 'omit', cache: 'no-store' })
          .catch(function () { /* a beacon never reports back */ });
        return true;
      } catch (e) { return false; }
    }

    // ---- crew links (job 4) ----
    // The hash a tapped link should put on this page, or null when the link
    // is not a crew link. Its first part is `g=`, as every crew link's is; a
    // token that is cut short still comes in, so the app says the link looks
    // cut off, as the web does (js/crew.js hashHasBrokenToken). A link with a
    // person token (`p=`, the Spotify hop) or the Spotify flag (`sp=`) never
    // does: the site's association file keeps those in the browser, and this
    // is the second lock on the same door. The one exception is the me link
    // itself, on `/` and holding nothing but the person token (ME_HASH_RE).
    // The hash is never logged here: it is the master key.
    function linkHash(raw) {
      if (typeof raw !== 'string' || !raw) return null;
      var u;
      try { u = new env.URL(raw); } catch (e) { return null; }
      if (u.protocol !== 'https:' || u.port || u.username || u.password) return null;
      if (LINK_HOSTS.indexOf(u.hostname.toLowerCase()) < 0) return null;
      if (!LINK_PATH_RE.test(u.pathname)) return null;
      var hash = u.hash;
      if (!hash || hash.length > LINK_HASH_MAX) return null;
      if (u.pathname === '/' && ME_HASH_RE.test(hash)) return hash;
      if (hash.indexOf('#g=') !== 0) return null;
      if (PERSON_OR_HOP_RE.test(hash)) return null;
      return hash;
    }

    // Open a tapped link in this page: its hash goes on, and the app's
    // hashchange listener boots it, as an in-app open does (js/v3/app.js
    // sets location.hash the same way). A link to where the page already is
    // changes nothing: the person is looking at it. Returns the hash it put
    // on, or null.
    function openLink(raw) {
      var hash = linkHash(raw);
      if (hash === null) return null;
      if (loc.hash === hash) return null;
      loc.hash = hash;
      return hash;
    }

    return { fetch: shellFetch, sendBeacon: shellBeacon, route: route, home: home, held: held, keep: keep, copy: copy, linkHash: linkHash, openLink: openLink };
  }

  // The tests take the factory; the page installs it.
  root.__fnNativeShell = make;
  if (!root.document || !root.location || typeof root.fetch !== 'function') return;

  var nativeFetch = root.fetch;
  var nav = root.navigator;
  var nativeBeacon = nav && typeof nav.sendBeacon === 'function' ? nav.sendBeacon : null;
  var idb = null;
  try { idb = root.indexedDB || null; } catch (e) { idb = null; } // a storage getter can throw
  var shell = make({
    location: root.location,
    document: root.document,
    home: root.__fnNativeHome,
    URL: root.URL,
    Request: root.Request,
    Response: root.Response,
    indexedDB: idb,
    fetch: function (input, init) { return nativeFetch.call(root, input, init); },
    sendBeacon: nativeBeacon ? function (url, data) { return nativeBeacon.call(nav, url, data); } : null,
    setTimeout: function (fn, ms) { return root.setTimeout(fn, ms); },
    clearTimeout: function (t) { return root.clearTimeout(t); },
  });
  root.fetch = shell.fetch;
  if (nativeBeacon) {
    try {
      Object.defineProperty(nav, 'sendBeacon', { value: shell.sendBeacon, configurable: true, writable: true });
    } catch (e) { /* then a hide-time beacon goes nowhere; the edits stay pending and ride the next sync (js/sync.js flushOnHide) */ }
  }
  root.__fnNative = { home: shell.home, route: shell.route, held: shell.held, copy: shell.copy };

  // Crew links (job 4). Capacitor puts its plugins on window.Capacitor before
  // any page script runs, so the listener is in place from the first line of
  // the page; on a cold start the plugin has held the launching link
  // (retainUntilConsumed) and hands it over the moment this asks. The URL is
  // never logged: its hash is a crew's key.
  var cap = root.Capacitor;
  var appPlugin = cap && cap.Plugins && cap.Plugins.App;
  if (appPlugin && typeof appPlugin.addListener === 'function') {
    try {
      var listening = appPlugin.addListener('appUrlOpen', function (event) {
        try { shell.openLink(event && event.url); } catch (e) { /* a link that cannot open leaves the page as it was */ }
      });
      if (listening && typeof listening.then === 'function') listening.then(null, function () {});
    } catch (e) { /* no plugin bridge: links open Safari, as before */ }
  }
})(typeof window !== 'undefined' ? window : globalThis);
