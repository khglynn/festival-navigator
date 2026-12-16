// A THROWAWAY CI PROBE (never merged): the double tap's timing in WebKit.
// The people menu with real input (2026-09-26): a finger on a phone, a mouse
// on a laptop, in Chromium and WebKit. The real app, a made-up crew, /api
// answered in the page (writes counted, never sent anywhere).
//
//   the avatar opens HIGHLIGHT on Show's line; a person is a tap, the menu
//   stays open and the wall dims live; a tap outside, the avatar again or
//   Escape put it away; with a highlight on, the slot is the pill — its faces
//   reopen the menu, its ✕ clears; Pick as someone else is two taps; the
//   Invite sheet's Copy and Share, its quiet Pick for a friend row and the
//   step it opens (a step, not a layer: it travels in, its ‹ travels back,
//   and Back still closes the sheet), and Add; Back does what Back always did; and at
//   320 with NOW live the pill leaves the day you are in and NOW whole.
// The jsdom twin (the rules without a layout engine): tests/people-menu.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '../helpers/static-server.mjs';
import { launchBrowser, launchWebkit, lateStarts, motionDone, NO_BROWSER, waitForAsync } from '../helpers/browser.mjs';
import { pillWidth } from '../../js/v3/people-menu.js';
import jpeg from 'jpeg-js';
import jsQR from 'jsqr';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await serveStatic(ROOT);
const chromium = await launchBrowser();
const webkit = await launchWebkit();
test.after(async () => { if (chromium) await chromium.close(); if (webkit) await webkit.close(); await server.close(); });

const FID = 'portola-2026';
const STEP_SETTLE_MS = 350; // app.js: how long a step that just arrived holds its taps
const CREW = 'peoplemenucontract_0123'; // made-up crews, never real links
const OTHER = 'peoplemenucontract_other';
const SAT = new Date('2026-09-26T16:15:00-07:00'); // Portola Saturday, the grid live: NOW is in the day row
// The other crew (`others`): Ana, and two people this crew does not have.
const OTHER_DOC = { v: 4, meta: { name: 'Other' }, spotify: {}, affinity: {}, people: { Ana: { colorIndex: 0 }, Drew: { colorIndex: 6 }, Kat: { colorIndex: 7 } }, festivals: {} };
const docFor = () => ({
  v: 4, meta: { name: 'Menu Crew', inviteFestId: FID }, spotify: {}, affinity: {},
  people: { Ana: { colorIndex: 0 }, Ben: { colorIndex: 1 }, Cy: { colorIndex: 2 }, Dot: { colorIndex: 3 }, Eli: { colorIndex: 4 } },
  festivals: { [FID]: { selections: { Robyn: { Ben: 2, Cy: 3 }, 'Dog Blood': { Cy: 3, Dot: 2 }, Soulwax: { Ana: 1 }, Tricky: { Eli: 2 }, 'Tove Lo': { Ben: 1 } } } },
});

// `wide`: every glyph in the dock drawn this much wider than this engine
// draws it — a stand-in for Linux and Android, whose Inter and Anton are wider
// than a Mac's (CI put the 320 pill at one disc where the Mac fit two,
// 2026-09-26). now-jump's trick, aimed at the same dock.
async function openApp(engine, { width = 390, height = 844, guest = false, wide = null, fid = FID, now = SAT, reducedMotion = 'no-preference', routes = null, others = false, touch = width < 720 } = {}) {
  const ctx = await engine.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch && engine === chromium, deviceScaleFactor: 2, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', reducedMotion });
  await lateStarts(ctx);
  const doc = docFor();
  if (fid !== FID) doc.festivals[fid] = { selections: { Turnstile: { Ben: 2, Cy: 3 } } };
  const posts = [];
  if (wide) {
    await ctx.addInitScript((w) => {
      const css = `.dock .day-tab, .dock .now-tab .word { letter-spacing: ${w} !important; }
        .dock .fest-name { letter-spacing: calc(.04em + ${w}) !important; }`;
      const add = () => { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); };
      if (document.head) add(); else document.addEventListener('DOMContentLoaded', add);
    }, wide);
  }
  await ctx.addInitScript(([t, o, f, g, od]) => {
    // The worker is blocked here; the page's new-build check still asks it to update.
    if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.resolve({ update: () => Promise.resolve() });
    localStorage.setItem('fn_crews_v3', JSON.stringify([{ token: t, name: 'Menu Crew' }, { token: o, name: 'Other' }]));
    for (const x of [t, o]) { if (!g) localStorage.setItem(`fn_me_v3_${x}`, 'Ana'); localStorage.setItem(`fn_crew_fest_v3_${x}`, f); }
    // The other crew's people, on this phone: the Invite sheet's "From your other fests".
    if (od) localStorage.setItem(`fn_crew_doc_v3_${o}`, JSON.stringify(od));
    for (const k of ['fn_welcome_v1', 'fn_welcome_joined_v1', 'fn_coach_v1', 'fn_errlog_off_v1']) localStorage.setItem(k, '1');
    // The share sheet, where this engine has none: a stand-in that records.
    window.__shared = [];
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (data) => { window.__shared.push(data); } });
  }, [CREW, OTHER, fid, guest, others ? OTHER_DOC : null]);
  await ctx.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await ctx.route('**/api/festival-add**', (r) => r.fulfill({ contentType: 'application/json', body: '{"festivals":[]}' }));
  await ctx.route('**/api/crew**', (r) => {
    const req = r.request();
    if (req.method() !== 'GET') {
      posts.push(req.postDataJSON());
      const data = (req.postDataJSON() || {}).data || {};
      Object.assign(doc.people, data.people || {});
    }
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify(doc) });
  });
  await ctx.route('**/fn-i/**', (r) => r.fulfill({ status: 204, body: '' }));
  if (routes) await routes(ctx); // a test's own: a module held or refused from the first request
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // What the page fetched, by path (the faked clock empties the page's own
  // resource timing, so the test listens from outside).
  const fetched = [];
  page.on('requestfinished', (r) => { try { fetched.push(new URL(r.url()).pathname); } catch { /* not a URL */ } });
  await page.clock.setFixedTime(now);
  await page.goto(`${server.origin}/#g=${CREW}&f=${fid}`, { waitUntil: 'load' });
  await page.waitForSelector('#screen-app', { state: 'visible', timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('#wall-root .card').length > 5, null, { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  await sleep(600);
  const phone = touch;
  // The dock under 720 wide, the rail from there — a phone on its side is a
  // finger on the rail.
  const bar = await page.evaluate(() => (document.getElementById('dock-you')?.getBoundingClientRect().width ? 'dock' : 'rail'));
  // Real input: a finger's tap, or a mouse's click, at the middle of the thing.
  const press = async (sel) => {
    const b = await page.locator(sel).first().boundingBox();
    assert.ok(b, `${sel} is on screen`);
    if (phone) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    else await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await sleep(350);
    // A menu arrives with a 4px slide and a touch of overshoot; on a busy
    // machine it can still be moving at 350 ms, and a box read then is off
    // by the slide (a full local run, 2026-09-26: "the tops on one line
    // (40.6 / 38.5)", green alone three times). Read geometry at rest.
    // And a menu on its way out is at rest when it has GONE, not when its
    // fade stops running: until the fade's onfinish hides it, its footprint
    // eats taps by design (app.js guardFade), and the Invite sheet's friend
    // row and Share sit inside the Highlight menu's. A late finish (the
    // LATE_FINISH_MS stand-in) left those taps eaten.
    await page.waitForFunction(() => [...document.querySelectorAll('.hl-pop, .sort-pop')]
      .every((p) => p.getAnimations().every((a) => a.playState !== 'running')
        && (p.style.pointerEvents !== 'none' || getComputedStyle(p).display === 'none')), null, { timeout: 3000 }).catch(() => {});
  };
  // Outside the menu, far from it: a card on the wall clear of the menu —
  // where a thumb puts a menu away, and where the tap only closes it (the
  // card is not picked). Not beside the menu (a finger's tap is pulled onto
  // the nearest target), and not the empty gutter: WebKit sends no click for
  // a tap on nothing clickable, the iPhone's own rule.
  const outside = async () => {
    const at = await page.evaluate(() => {
      const pop = [...document.querySelectorAll('.hl-pop, .sort-pop')].find((p) => getComputedStyle(p).display !== 'none');
      const x = ((pop ? pop.getBoundingClientRect().right : 0) + innerWidth) / 2;
      const dock = document.getElementById('dock');
      const bottom = (dock && dock.getBoundingClientRect().height ? dock.getBoundingClientRect().top : innerHeight) - 12;
      for (let y = 90; y < bottom; y += 16) {
        const el = document.elementFromPoint(x, y);
        const card = el && el.closest('#wall-root .card');
        if (card && !(pop && pop.contains(el))) return { x, y, artist: card.dataset.artist };
      }
      return null;
    });
    assert.ok(at, 'a card to tap beside the menu');
    if (phone) await page.touchscreen.tap(at.x, at.y);
    else await page.mouse.click(at.x, at.y);
    // Wait for the menu to have gone, not a fixed time: on a loaded Linux
    // runner WebKit's close had not landed 450 ms after the tap (CI run
    // 36263155410, 2026-09-26; 4/4 locally). The pill's motion then settles.
    await page.waitForFunction(() => ![...document.querySelectorAll('.hl-pop, .sort-pop')].some((p) => getComputedStyle(p).display !== 'none'), null, { timeout: 4000 }).catch(() => {});
    await sleep(250);
    return at.artist;
  };
  return { ctx, page, errors, posts, phone, bar, press, outside, width, fetched };
}

const sheetStill = (page) => page.waitForFunction(() => {
  const s = document.querySelector('.invite-sheet');
  if (!s) return false;
  const cs = getComputedStyle(s);
  return cs.transform === 'none' && cs.opacity === '1';
}, null, { timeout: 4000, polling: 'raf' });
for (let n = 0; n < 3; n++) for (const reducedMotion of ['no-preference', 'reduce']) {
  test(`PMPROBE ${n} ${reducedMotion}`, { skip: webkit ? false : 'no webkit' }, async () => {
    const { ctx, page, posts, press, phone } = await openApp(webkit, { width: 390, reducedMotion, others: true });
    try {
      await press('#dock-you');
      await press('#dock-you-wrap .hl-pop [data-act="invite"]');
      await page.waitForSelector('.invite-sheet .inv-qr.in', { timeout: 4000 });
      await motionDone(page, { within: '.invite-sheet' });
      await sheetStill(page);
      const { x, y } = await page.evaluate(() => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('.invite-sheet .inv-friend-name'));
        const t = range.getBoundingClientRect();
        const r = document.querySelector('.invite-sheet .inv-friend').getBoundingClientRect();
        return { x: t.left + Math.min(40, t.width / 2), y: r.top + r.height / 2 };
      });
      const tapAt = () => (phone ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
      await page.evaluate(() => { window.__clicks = []; document.addEventListener('click', () => window.__clicks.push(performance.now()), { capture: true }); });
      for (const mode of ['seq', 'conc']) for (const gap of [120, 200]) {
        await page.evaluate(() => { window.__clicks = []; });
        const t0 = Date.now();
        let t1;
        if (mode === 'seq') { await tapAt(); t1 = Date.now(); await sleep(gap); await tapAt(); }
        else { const first = tapAt().then(() => { t1 = Date.now(); }); await sleep(gap); await tapAt(); await first; }
        const t2 = Date.now();
        const apart = await page.evaluate(() => (window.__clicks.length >= 2 ? Math.round(window.__clicks[1] - window.__clicks[0]) : null));
        await sleep(700);
        const title = await page.locator('.invite-sheet .sheet-title').textContent();
        console.log(`PMPROBE ${n} ${reducedMotion} ${mode} gap=${gap} tap1=${t1 - t0} total=${t2 - t0} apart=${apart} posts=${posts.length} title=${title}`);
        if (title === 'ADD A FRIEND') { await press('.invite-sheet .sheet-back'); await motionDone(page, { within: '.invite-sheet' }); await sleep(400); }
        else break;
      }
    } finally { await ctx.close(); }
  });
}
