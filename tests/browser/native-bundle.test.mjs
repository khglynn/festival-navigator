// The iOS app's bundle in a real engine: the files native/build-www.mjs ships,
// served from an origin that is not the site, with no service worker — the
// app's own situation, minus the phone. tests/native-shell.test.mjs proves
// native/shell.js's logic with a fake page; this proves the real page boots on
// it: the catalog from the copy in the bundle when there is no signal, the
// live copy kept for the next open, and server calls arriving at the
// canonical host as they were sent. WebKit too: an iOS app IS WebKit.
//
// What this cannot show is a WKWebView on capacitor://localhost itself (the
// custom scheme, the real CORS answer from production). native/ci/simulator.sh
// and its self-check page do that, on a Mac.
//
// No request leaves the machine: every call to the canonical host is answered
// or refused by a route here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serveStatic } from '../helpers/static-server.mjs';
import { launchBrowser, launchWebkit, waitForAsync, NO_BROWSER } from '../helpers/browser.mjs';
import { IPHONES, viewportOf, wearEdges } from '../helpers/iphone.mjs';
import { buildWww } from '../../native/build-www.mjs';

const HOME = 'https://fest.kevinhg.com';
const dir = mkdtempSync(join(tmpdir(), 'fn-native-www-'));
buildWww({ out: dir });
const server = await serveStatic(dir);
const engines = [['Chromium', await launchBrowser()], ['WebKit', await launchWebkit()]];
test.after(async () => {
  for (const [, browser] of engines) if (browser) await browser.close();
  await server.close();
  rmSync(dir, { recursive: true, force: true });
});

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-person-token, x-crew-token', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const bundledIndex = JSON.parse(readFileSync(join(dir, 'data/festivals/index.json'), 'utf8'));
const LIVE_ONLY = { ...bundledIndex[0], id: 'zz-live-only-2027', name: 'Live Only' };

async function open(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
  const seen = [];
  // A phone with no signal, until a test says otherwise: every call home fails.
  await ctx.route(`${HOME}/**`, (route) => { seen.push(route.request().url()); return route.abort('internetdisconnected'); });
  const page = await ctx.newPage();
  return { ctx, page, seen };
}

const catalog = (page) => page.evaluate(() => import('/js/festivals.js').then((m) => m.FESTIVAL_INDEX.map((f) => f.id)));
const appRan = (page) => page.waitForFunction(() => window.__fnAppRan === true || window.__fnAppLoaded === true, null, { timeout: 20000 });
// The app at rest on this open: the landing, which boot shows only after its
// catalog request has settled (app.js: `await catalog()` then renderLanding).
// __fnAppRan is set when app.js's body starts, before that request has even
// left, so reading the catalog then is reading the app mid-boot: WebKit's
// IndexedDB open and the bundled copy's fetch made that read come back []
// on PR #119's CI (2026-12-13); a 400 ms delay on the bundled copy did it
// every time, in both engines. Wait for the screen, then read.
const landed = (page) => page.waitForFunction(() => document.getElementById('screen-landing').style.display !== 'none', null, { timeout: 20000 });

for (const [name, browser] of engines) {
  const skip = browser ? false : (name === 'WebKit' ? 'WebKit is not installed (npx playwright install webkit)' : NO_BROWSER);

  test(`${name}: with no signal and nothing fetched yet, the app opens on the catalog that shipped in it`, { skip }, async () => {
    const { ctx, page, seen } = await open(browser);
    try {
      await page.goto(`${server.origin}/`, { waitUntil: 'load' });
      await appRan(page);
      await landed(page);
      assert.equal(await page.evaluate(() => typeof window.__fnNative), 'object', 'the shell is installed in the bundled page');
      assert.deepEqual(await catalog(page), bundledIndex.filter((f) => f.kind !== 'season').map((f) => f.id), 'the seasons in it are names to know, not festivals to show');
      assert.ok(seen.some((u) => u === `${HOME}/data/festivals/index.json`), `the live catalog was asked for first: ${seen}`);
      // A festival's own file, the same way: live refused, the bundled copy answers.
      const fid = bundledIndex.find((f) => f.kind !== 'season').id;
      const got = await page.evaluate((id) => import('/js/festivals.js').then((m) => m.loadFestival(id)).then((f) => f.id), fid);
      assert.equal(got, fid);
    } finally { await ctx.close(); }
  });

  test(`${name}: online, the live catalog wins and the phone keeps it — it is still the answer when the signal goes`, { skip }, async () => {
    const { ctx, page } = await open(browser);
    try {
      let online = true;
      await ctx.route(`${HOME}/data/festivals/index.json`, (route) => (online
        ? route.fulfill({ contentType: 'application/json', headers: CORS, body: JSON.stringify([LIVE_ONLY, ...bundledIndex]) })
        : route.abort('internetdisconnected')));
      await page.goto(`${server.origin}/`, { waitUntil: 'load' });
      await appRan(page);
      await landed(page);
      assert.ok((await catalog(page)).includes(LIVE_ONLY.id), 'the live copy, not the bundled one');
      await waitForAsync(page, async () => {
        const text = await window.__fnNative.held('/data/festivals/index.json');
        return typeof text === 'string' && text.includes('zz-live-only-2027');
      }, null, { what: 'the phone keeping the live catalog' });
      online = false;
      await page.reload({ waitUntil: 'load' });
      await appRan(page);
      await landed(page);
      assert.ok((await catalog(page)).includes(LIVE_ONLY.id), 'no signal: the copy this phone fetched, which is newer than the one in the app');
    } finally { await ctx.close(); }
  });

  test(`${name}: a server call from the page arrives at the canonical host as it was sent, and so does a hide-time beacon`, { skip }, async () => {
    const { ctx, page } = await open(browser);
    try {
      const calls = [];
      await ctx.route(`${HOME}/api/**`, (route) => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
        calls.push({ url: req.url(), method: req.method(), body: req.postData(), person: req.headers()['x-person-token'] || null });
        return route.fulfill({ contentType: 'application/json', headers: CORS, body: '{"ok":true}' });
      });
      await page.goto(`${server.origin}/`, { waitUntil: 'load' });
      await appRan(page);
      const answer = await page.evaluate(() => fetch('/api/person', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Person-Token': 'not-a-real-token' }, body: '{"data":{}}',
      }).then((r) => r.json()));
      assert.deepEqual(answer, { ok: true });
      assert.deepEqual(calls, [{ url: `${HOME}/api/person`, method: 'POST', body: '{"data":{}}', person: 'not-a-real-token' }]);
      const queued = await page.evaluate(() => navigator.sendBeacon('/api/crew?t=beacon', new Blob(['{"sv":4}'], { type: 'application/json' })));
      assert.equal(queued, true);
      await assert.doesNotReject(async () => {
        for (let i = 0; i < 50 && calls.length < 2; i++) await new Promise((r) => setTimeout(r, 100));
      });
      assert.equal(calls.length, 2, 'the beacon arrived');
      assert.equal(calls[1].url, `${HOME}/api/crew?t=beacon`);
      assert.equal(calls[1].method, 'POST');
      // Playwright's WebKit hands a route no post data when the body is a
      // Blob (null in CI, 2026-12-02; the string body above arrives whole).
      // There the arrival, the address and the method are the proof, and
      // Chromium proves the bytes.
      if (name !== 'WebKit' || calls[1].body !== null) assert.equal(calls[1].body, '{"sv":4}');
    } finally { await ctx.close(); }
  });
}

// The Simulator's edge check (native/edgecheck.js), run here first with a 17's
// edges, and again with the clock's strip taken back out of the page: a check
// that cannot fail would be the one we had.
test('Chromium: the edge check walks the app and finds nothing, and finds the old fault put back', { skip: engines[0][1] ? false : NO_BROWSER }, async () => {
  const out = mkdtempSync(join(tmpdir(), 'fn-native-check-'));
  buildWww({ out, selfcheck: true });
  const site = await serveStatic(out);
  const phone = IPHONES.find((p) => p.name.startsWith('17'));
  const tokens = readFileSync(join(out, 'assets/v3-tokens.css'), 'utf8');
  const walk = async (css) => {
    const ctx = await engines[0][1].newContext({ viewport: viewportOf(phone, 'up'), hasTouch: true, serviceWorkers: 'block' });
    try {
      await ctx.route(`${HOME}/**`, (route) => route.abort('internetdisconnected'));
      await ctx.route('**/assets/v3-tokens.css', (route) => route.fulfill({ contentType: 'text/css', body: tokens + css }));
      const page = await ctx.newPage();
      await wearEdges(page, phone.up);
      const said = [], pictures = [];
      const done = new Promise((r) => page.on('console', (m) => {
        const line = m.text();
        if (line.startsWith('FN-EDGE ')) said.push(line);
        if (line.startsWith('FN-PICTURE ')) pictures.push(line.slice(11));
        if (line.startsWith('FN-EDGES ')) r(JSON.parse(line.slice(9)));
      }));
      await page.goto(`${site.origin}/native-edgecheck.html`);
      return { ...await done, said, pictures };
    } finally { await ctx.close(); }
  };
  try {
    const [now, before] = await Promise.all([walk(''), walk(':root { --safe-t: 0px; }')]);
    assert.deepEqual([now.broke, now.looked, now.edge && now.edge.top, now.said], [null, 9, 62, []]);
    assert.deepEqual(now.pictures, ['report'], 'Report opens on somebody else’s note; the tip’s two wait for the app');
    assert.ok(before.said.some((l) => l.includes('fest-name')), `the wall's title under the clock is caught: ${before.said.slice(0, 5).join('; ')}`);
    assert.ok(before.said.some((l) => l.includes('SETTINGS')), 'and Settings');
  } finally { await site.close(); rmSync(out, { recursive: true, force: true }); }
});

// Crew links (native/README.md, "Crew links"): Capacitor's App plugin hands
// the page a tapped link as `appUrlOpen`. Here a stand-in plugin is on
// window.Capacitor before any page script, as the native bridge puts the real
// one, and the proof is the app's own boot asking the server for that crew.
const LINK_TOKEN = 'linktesttoken_0123456789012'; // made up, in the token's shape
const linkFid = bundledIndex.find((f) => f.kind !== 'season').id;
const LINK = `${HOME}/f/${linkFid}#g=${LINK_TOKEN}&f=${linkFid}`;
const ME_TOKEN = 'persontesttoken_012345678901'; // made up, in the person token's shape
const ME_LINK = `${HOME}/#p=${ME_TOKEN}`;

async function withPlugin(ctx, { coldLink = null } = {}) {
  await ctx.addInitScript((cold) => {
    const listeners = [];
    window.__fnTapLink = (url) => { for (const fn of listeners) fn({ url }); };
    window.Capacitor = { Plugins: { App: { addListener(name, fn) {
      if (name === 'appUrlOpen') listeners.push(fn);
      // A cold start: the plugin held the launching link and hands it over,
      // a turn later, once the page asks.
      if (cold && name === 'appUrlOpen') setTimeout(() => fn({ url: cold }), 0);
      return { remove() {} };
    } } } };
  }, coldLink);
}

for (const [name, browser] of engines) {
  const skip = browser ? false : (name === 'WebKit' ? 'WebKit is not installed (npx playwright install webkit)' : NO_BROWSER);
  const crewAsked = `${HOME}/api/crew?t=${LINK_TOKEN}`;

  test(`${name}: a crew link that launches the app opens that crew`, { skip }, async () => {
    const { ctx, page, seen } = await open(browser);
    try {
      await withPlugin(ctx, { coldLink: LINK });
      await page.goto(`${server.origin}/`, { waitUntil: 'load' });
      await appRan(page);
      for (let i = 0; i < 100 && !seen.includes(crewAsked); i++) await new Promise((r) => setTimeout(r, 100));
      assert.ok(seen.includes(crewAsked), `the app's boot asked for the linked crew: ${seen}`);
      assert.match(await page.evaluate(() => location.hash), new RegExp(`^#g=${LINK_TOKEN}`));
    } finally { await ctx.close(); }
  });

  test(`${name}: a crew link tapped while the app is open opens that crew; the Spotify hop, person token and all, changes nothing`, { skip }, async () => {
    const { ctx, page, seen } = await open(browser);
    try {
      await withPlugin(ctx);
      await page.goto(`${server.origin}/`, { waitUntil: 'load' });
      await appRan(page);
      await page.evaluate((u) => window.__fnTapLink(u), `${HOME}/#g=${LINK_TOKEN}&p=persontesttoken_012345678901&sp=connect`);
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(await page.evaluate(() => location.hash), '', 'the Spotify hop, person token and all, never comes in');
      assert.ok(!seen.includes(crewAsked));
      await page.evaluate((u) => window.__fnTapLink(u), LINK);
      for (let i = 0; i < 100 && !seen.includes(crewAsked); i++) await new Promise((r) => setTimeout(r, 100));
      assert.ok(seen.includes(crewAsked), `the app's boot asked for the linked crew: ${seen}`);
    } finally { await ctx.close(); }
  });

  // Your own me link opens the app too (Kevin's yes, 2026-12-18): boot reads
  // the person token, strips it from the address before its first await, and
  // asks the server for the person with the token in its header, never in the
  // address it calls.
  for (const cold of [true, false]) {
    test(`${name}: a me link ${cold ? 'that launches the app' : 'tapped while the app is open'} asks for that person, token in the header only`, { skip }, async () => {
      const { ctx, page, seen } = await open(browser);
      const asked = [];
      try {
        await ctx.route(`${HOME}/api/person**`, (route) => {
          const req = route.request();
          // The header makes it a cross-origin preflight first: answered, not counted.
          if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
          asked.push({ url: req.url(), method: req.method(), person: req.headers()['x-person-token'] || null });
          return route.abort('internetdisconnected');
        });
        await withPlugin(ctx, { coldLink: cold ? ME_LINK : null });
        await page.goto(`${server.origin}/`, { waitUntil: 'load' });
        await appRan(page);
        if (!cold) await page.evaluate((u) => window.__fnTapLink(u), ME_LINK);
        for (let i = 0; i < 100 && !asked.length; i++) await new Promise((r) => setTimeout(r, 100));
        assert.deepEqual(asked[0], { url: `${HOME}/api/person`, method: 'GET', person: ME_TOKEN }, 'the person, asked for with the token in its header');
        assert.ok(!seen.some((u) => u.includes(ME_TOKEN)) && !asked.some((a) => a.url.includes(ME_TOKEN)), 'no address the app called carries the token');
        assert.ok(!(await page.evaluate(() => location.href)).includes(ME_TOKEN), 'and the page’s own address no longer does');
      } finally { await ctx.close(); }
    });
  }
}
