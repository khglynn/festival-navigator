// Is anything cut off on a real iPhone page? (2026-12-21: Kevin opened the
// app and its first screen was under the clock. The Simulator run had always
// passed: the one screen it pictured is centred, and that hides the fault.)
//
// Only in a test build (native/build-www.mjs --selfcheck), first in the page
// after the shell, and asleep unless native-edgecheck.html sent the page here.
// Then it opens the festival list, a made-up crew's wall and Settings, asks of
// each whether a word or a control is under the clock, the island or the home
// indicator, says so on the app's console (FN-EDGE a finding, FN-EDGES the
// total, read by ci/simulator.sh) and ends on the wall, for the picture. The
// question is tests/helpers/iphone.mjs's own function, put in this page by the
// build; the edges are the phone's own. No crew is read or written: the crew
// call is answered here and every other server call is refused.
//
// On the way it stops three times, says FN-PICTURE and waits for ci/simulator.sh
// to take one: somebody else's note with Report open, Settings, and the monthly
// tip's sheet. A Simulator has no price from Apple, so that last one wears
// made-up amounts, put into what the app itself had just said.
(function () {
  'use strict';
  var crewHash = null;
  try { crewHash = sessionStorage.getItem('fn_edgecheck'); } catch (e) { /* no storage, no check */ }
  if (!crewHash) return;

  var FID = 'acl-2026';
  var doc = { v: 4, meta: { name: 'Edge crew', inviteFestId: FID }, spotify: {}, affinity: {},
    people: { Ada: { colorIndex: 0 }, Bo: { colorIndex: 3 } }, festivals: {} };
  doc.festivals[FID] = { selections: { Lorde: { Ada: 3, Bo: 4 } },
    notes: { artist: { Lorde: { 'Bo.1791057600000.a': { author: 'Bo', ts: '2026-10-03T20:00:00.000Z', text: 'A note somebody else wrote.' } } } } };
  var through = window.fetch;
  window.fetch = function (input, init) {
    var url = String((input && input.url) || input);
    if (!/\/(api|fn-i)\//.test(url)) return through.call(window, input, init);
    var crew = /\/api\/crew/.test(url) && (!init || !init.method || init.method === 'GET');
    return Promise.resolve(new Response(JSON.stringify(crew ? doc : {}), { status: crew ? 200 : 503, headers: { 'Content-Type': 'application/json' } }));
  };

  var pause = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var showing = function (sel) { var el = document.querySelector(sel); return el && el.getClientRects().length ? el : null; };
  async function until(sel) {
    for (var i = 0; i < 150; i++) { if (showing(sel)) return showing(sel); await pause(100); }
    throw new Error(sel + ' never showed');
  }
  function edges() {
    var probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(probe);
    var c = getComputedStyle(probe);
    var e = { top: parseFloat(c.paddingTop), right: parseFloat(c.paddingRight), bottom: parseFloat(c.paddingBottom), left: parseFloat(c.paddingLeft) };
    probe.remove();
    return e;
  }

  var looked = 0, found = 0, edge = null;
  async function look(name) {
    var spots = ['top', 'middle', 'end'];
    for (var i = 0; i < spots.length; i++) {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, [0, max * 0.4, max][i]);
      await pause(700); // past the arrivals' motion and WebKit's late sticky pass
      edge = edges();
      looked++;
      window.__fnCutOff(edge).forEach(function (c) {
        found++;
        console.log('FN-EDGE ' + name + ', ' + spots[i] + ': ' + c.what + ' "' + c.text + '" is ' + c.by + 'px under the ' + c.side + ' edge');
      });
    }
  }
  function cut(name) {
    window.__fnCutOff(edges()).forEach(function (c) {
      found++;
      console.log('FN-EDGE ' + name + ': ' + c.what + ' "' + c.text + '" is ' + c.by + 'px under the ' + c.side + ' edge');
    });
  }
  // Something open over the page: one look, and a picture while it stands.
  var app = !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.bridge);
  async function picture(name) {
    await pause(1200);
    cut(name);
    console.log('FN-PICTURE ' + name);
    // Stand still until ci/simulator.sh says it has it, by putting this file in
    // the installed app. A fixed wait was once too short (one took 11 seconds),
    // and so was a minute and a half: a busy Mac only began after 100 seconds.
    for (var i = 0; app && !(await there('/native-picture-' + name + '.txt')); i++) {
      if (i > 480) throw new Error('nobody took the picture of ' + name);
      await pause(500);
    }
  }
  function there(path) { // around the shell: XMLHttpRequest reads the app's own files
    return new Promise(function (resolve) {
      var x = new XMLHttpRequest();
      x.open('GET', path);
      x.onload = function () { resolve(x.status === 200 && x.responseText.trim() === 'taken'); };
      x.onerror = function () { resolve(false); };
      x.send();
    });
  }
  var shop = null;
  window.addEventListener('kevinhg:shop', function (e) { if (e.isTrusted === false && !(e.detail && e.detail.madeUp)) shop = e.detail; });
  async function tip() {
    for (var i = 0; i < 80 && !shop; i++) await pause(100);
    if (!shop) throw new Error('the tip’s door never answered');
    var prices = ['$1.11', '$2.22', '$3.33'];
    var say = function () {
      window.dispatchEvent(new CustomEvent('kevinhg:shop', { detail: Object.assign({}, shop, { madeUp: true, did: 'look', answer: 'prices', canBuy: true,
        items: shop.items.map(function (one, n) { return Object.assign({}, one, { price: prices[n % 3] }); }) }) }));
    };
    await pause(4000); // Apple's own answer (none, here) comes first
    say();
    (await until('.tip-row .tip-open')).scrollIntoView({ block: 'center' });
    await picture('settings');
    say();
    document.querySelector('.tip-row .tip-open').click();
    await until('.tip-sheet');
    await pause(4000);
    say();
    await picture('tip');
    document.querySelector('.tip-sheet .tip-close').click();
  }
  window.addEventListener('load', async function () {
    var broke = null;
    try {
      await until('#create-fests .fest-row');
      await look('the festival list');
      location.hash = crewHash;
      await until('#wall-root .card');
      await look('the wall');
      Array.prototype.find.call(document.querySelectorAll('#wall-root .card'), function (c) { return /Lorde/.test(c.textContent); }).click();
      var note = await until('#artist-sheet .n-note');
      Array.prototype.find.call(note.querySelectorAll('button'), function (b) { return b.textContent === 'Report'; }).click();
      await until('#artist-sheet .n-report');
      await picture('report');
      history.back();
      await pause(900);
      (await until('#gear-btn')).click();
      await until('#settings-main');
      await look('Settings');
      if (app) await tip();
      history.back();
      await until('#wall-root .card');
      window.scrollTo(0, 0);
      await pause(700);
    } catch (e) { broke = String((e && e.message) || e); }
    try { sessionStorage.removeItem('fn_edgecheck'); } catch (e) { /* the page is done with it either way */ }
    console.log('FN-EDGES ' + JSON.stringify({ looked: looked, found: found, edge: edge, broke: broke }));
  });
})();
