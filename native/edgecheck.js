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
(function () {
  'use strict';
  var crewHash = null;
  try { crewHash = sessionStorage.getItem('fn_edgecheck'); } catch (e) { /* no storage, no check */ }
  if (!crewHash) return;

  var FID = 'acl-2026';
  var doc = { v: 4, meta: { name: 'Edge crew', inviteFestId: FID }, spotify: {}, affinity: {},
    people: { Ada: { colorIndex: 0 }, Bo: { colorIndex: 3 } }, festivals: {} };
  doc.festivals[FID] = { selections: { Lorde: { Ada: 3, Bo: 4 } } };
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
  window.addEventListener('load', async function () {
    var broke = null;
    try {
      await until('#create-fests .fest-row');
      await look('the festival list');
      location.hash = crewHash;
      await until('#wall-root .card');
      await look('the wall');
      (await until('#gear-btn')).click();
      await until('#settings-main');
      await look('Settings');
      history.back();
      await until('#wall-root .card');
      window.scrollTo(0, 0);
      await pause(700);
    } catch (e) { broke = String((e && e.message) || e); }
    try { sessionStorage.removeItem('fn_edgecheck'); } catch (e) { /* the page is done with it either way */ }
    console.log('FN-EDGES ' + JSON.stringify({ looked: looked, found: found, edge: edge, broke: broke }));
  });
})();
