// The tap change in a real engine (2026-09-26 — Kevin: "a tap on mobile …
// shows the notes shelf (with full controls) rather than a zoom with a notes
// button"). The REAL APP (index.html, never the gallery's copy of the
// routing), a member of a made-up crew on an iPhone profile, real touch input:
//
//   a tap on a card opens its shelf — the card, − and + in its bottom
//   corners, the thread — and grows no zoom and picks nothing; + climbs one level a press
//   to must and stops, − steps back to nothing and stops, and the row stands
//   still under the finger through every press (the card grows upward); the
//   dimmed wall and the system Back both close it, and the resting card's
//   meter then says the level; a hold is a slow tap; the WebKit ghost at the
//   lift point grows nothing; a sideways swipe on a stack row opens nothing;
//   and on a touch screen with a mouse (an iPad with a trackpad) the mouse
//   still hovers the zoom and a click still picks.
//
// WebKit is the engine that matters (iPhones): its touch tap sends
// pointerdown/pointerup as TOUCH and the click after them as MOUSE, so this
// is the proof that the hand is read from the press, not the click. CI
// installs WebKit (U0); a missing engine fails there and skips here.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '../helpers/static-server.mjs';
import { launchBrowser, launchWebkit, motionDone, NO_BROWSER } from '../helpers/browser.mjs';
import { shiftDate } from '../helpers/test-clock.mjs';
import { deepMerge } from '../../js/merge.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await serveStatic(ROOT);
const chromium = await launchBrowser();
let webkit = null;
let devices = {};
devices = (await import('playwright')).devices;
webkit = await launchWebkit();
test.after(async () => { if (chromium) await chromium.close(); if (webkit) await webkit.close(); await server.close(); });

const FID = 'portola-2026';
const ENGINES = [['WebKit (iPhone)', () => webkit], ['Chromium (touch)', () => chromium]];
const skipFor = (name, get) => (get() ? false : (name.startsWith('WebKit') ? 'Playwright WebKit is not installed (npx playwright install webkit)' : NO_BROWSER));

// `crowd`: four more friends on Robyn, so her who-row is one wide line at 390
// (the corners' column law has something to hold).
async function memberPhone(engine, { width = 390, height = 664, mouse = false, notes = null, view = null, crowd = false, bare = false, at = '2026-09-26T15:15:00-07:00' } = {}) {
  const CREW = randomBytes(20).toString('base64url'); // a made-up crew, never a real link
  const profile = devices['iPhone 13'] || { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 };
  const opts = { ...profile, viewport: { width, height }, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' };
  delete opts.defaultBrowserType;
  if (engine !== chromium || mouse) delete opts.isMobile; // WebKit takes no isMobile; an iPad with a mouse is not "mobile"
  const ctx = await engine.newContext(opts);
  if (view) await ctx.addInitScript((v) => { localStorage.setItem('fn_view_v1_portola-2026', v); }, view);
  await ctx.addInitScript((t) => {
    localStorage.setItem('fn_welcome_v1', '1');
    localStorage.setItem('fn_tap_news_v1', '1'); // the one-time line has its own unit case
    localStorage.setItem('fn_crews_v3', JSON.stringify([{ token: t, name: 'Tap Crew' }]));
    localStorage.setItem(`fn_me_v3_${t}`, 'Kevin');
    localStorage.setItem(`fn_crew_fest_v3_${t}`, 'portola-2026');
  }, CREW);
  let crewDoc = {
    v: 4, meta: { name: 'Tap Crew', inviteFestId: FID }, spotify: {}, affinity: {},
    people: { Kevin: { colorIndex: 0 }, Maya: { colorIndex: 3 }, ...(crowd ? { Jonah: { colorIndex: 6 }, Priya: { colorIndex: 9 }, Theo: { colorIndex: 12 }, Rosa: { colorIndex: 15 } } : {}) },
    festivals: { [FID]: { selections: { Fcukers: { Maya: 2 }, ...(crowd ? { Robyn: { Maya: 4, Jonah: 4, Priya: 3, Rosa: 3, Theo: 2 } } : {}) }, ...(notes ? { notes } : {}) } },
  };
  const writes = [];
  await ctx.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await ctx.route('**/api/crew**', (r) => {
    if (r.request().method() !== 'GET') {
      writes.push(r.request().url());
      try { crewDoc = deepMerge(crewDoc, JSON.parse(r.request().postData() || '{}').data || {}); } catch { /* not JSON */ }
    }
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify(crewDoc) });
  });
  await ctx.route('**/api/festival-add**', (r) => r.fulfill({ contentType: 'application/json', body: '{"festivals":[]}' }));
  await ctx.route('**/fn-i/**', (r) => r.fulfill({ status: 200, body: '{}' }));
  const page = await ctx.newPage();
  const errors = [];
  // A ResizeObserver loop notice is the browser's, not an error of the app's
  // — errlog.js isNoise drops it for the same reason. WebKit at 1280 raises
  // one at boot under load: the day rail's observer (wall.js wireScrollspy)
  // re-fits the row's gap inside its own callback, resizing what it observes;
  // the notification lands a frame later (run 36249100883, reproduced 4/6
  // locally under load, 2026-09-26; a follow-up for the rail, in TAP-BUILD).
  page.on('pageerror', (e) => { if (!/^ResizeObserver loop/.test(e.message)) errors.push(String(e)); });
  // `bare`: the festival as it is first announced, names and nothing else.
  if (bare) {
    await ctx.route(`**/data/festivals/${FID}.json`, async (r) => {
      const res = await r.fetch();
      const { days, venues, dayMeta, artists, ...fest } = await res.json();
      return r.fulfill({ response: res, json: { ...fest, status: 'lineup', dayMeta: {}, artists: artists.map((a) => ({ name: a.name })) } });
    });
  }
  await page.clock.setFixedTime(new Date(at));
  await page.goto(`${server.origin}/#g=${CREW}&f=${FID}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelectorAll('#wall-root .card').length > 20, null, { timeout: 15000 });
  await sleep(400);
  return { ctx, page, errors, writes };
}

// A card's centre, brought on screen and on top there.
const cardAt = (page, artist) => page.evaluate((a) => {
  const el = document.querySelector(`#wall-root .card[data-artist="${a}"]`);
  el.scrollIntoView({ block: 'center', inline: 'center' });
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + Math.min(r.height / 2, 30)) };
}, artist);
const shelf = (page) => page.evaluate(() => {
  const s = document.getElementById('artist-sheet');
  if (!s || s.classList.contains('join-shelf')) return null;
  const row = s.querySelector('.sheet-card .f-step-row');
  const b = (sel) => { const n = row && row.querySelector(sel); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, off: !!n.disabled }; };
  // Your level on the shelf: your own chip in its who-row ('0' = none) — the
  // meter that once stood between − and + was a second copy of it (Kevin, 2026-09-26).
  const you = s.querySelector('.sheet-card .f-who .f-nm.you');
  return { name: s.querySelector('.sheet-card .f-name')?.textContent, mine: you ? you.closest('.f-pill').dataset.level : '0', between: row ? row.children.length - 2 : null, minus: b('.f-step.minus'), plus: b('.f-step.plus'), notesButton: !!s.querySelector('.f-chip.notes') };
});
const zoomUp = (page) => page.evaluate(() => document.querySelectorAll('#zoom-layer .zoom-slot.shown').length);
const level = (page, artist) => page.evaluate(async (a) => {
  const st = await import('/js/state.js');
  return ((st.crewDoc.festivals['portola-2026'].selections[a] || {}).Kevin) || 0;
}, artist);
const restingMeter = (page, artist) => page.evaluate((a) => {
  const m = document.querySelector(`#wall-root .card[data-artist="${a}"] .chip-meter`);
  return m ? Number(m.dataset.level) : 0;
}, artist);
const tapAt = (page, p) => page.touchscreen.tap(Math.round(p.x), Math.round(p.y));
// The hand the page says decided the last click, and what decided it
// (card-facts.js sayHand: 'type' — the click's own pointerType; 'press' — the
// pointer press it answered; 'key'; 'none').
const handSaid = (page) => page.evaluate(() => [document.documentElement.dataset.hand, document.documentElement.dataset.handBy]);

for (const [name, get] of ENGINES) {
  test(`${name}: a tap opens the card's shelf; + climbs to must and − back to nothing with the row standing still; the wall and Back close it`, { skip: skipFor(name, get) }, async () => {
    const { ctx, page, errors } = await memberPhone(get());
    try {
      const at = await cardAt(page, 'Oskar Med K');
      await tapAt(page, at);
      await page.waitForFunction(() => !!document.querySelector('#artist-sheet .sheet-card'), null, { timeout: 4000 });
      await motionDone(page, { within: '#artist-sheet' }); // measured at rest, never mid-arrival
      await sleep(500);
      let s = await shelf(page);
      assert.equal(s.name, 'Oskar Med K', 'the tapped card’s shelf');
      assert.equal(s.mine, '0', 'no chip of yours yet');
      assert.equal(s.between, 0, 'nothing between − and +');
      assert.equal(s.minus.off, true);
      assert.equal(s.notesButton, false, 'no notes button of its own');
      assert.equal(await zoomUp(page), 0, 'no zoom');
      assert.equal(await level(page, 'Oskar Med K'), 0, 'a tap picks nothing');
      // The tap's click is the finger's — never classed as an unpaired
      // (assistive) activation, which would open the same shelf and hide a
      // broken route. Chromium types that click "touch" and it decides;
      // WebKit types it "mouse" (the iPhone's engine; bug 324397 on a real
      // iPad), so there the finger's press decides. Named per engine so a
      // WebKit that starts telling the truth shows up here as 'type'.
      const said = await handSaid(page);
      console.log(`  (${name}: the tap's click was classed ${said.join(' by ')})`);
      assert.equal(said[0], 'finger', 'the click was the finger\'s');
      if (name.startsWith('Chromium')) assert.equal(said[1], 'type', 'Chromium: the click said "touch" itself');
      else assert.ok(['press', 'type'].includes(said[1]), `WebKit: by its press, or by a truthful type (${said[1]})`);

      const rowY = s.plus.y;
      const plusAt = { x: s.plus.x, y: s.plus.y };
      const minusX = s.minus.x;
      for (const want of [1, 2, 3, 4]) {
        await tapAt(page, plusAt); // the same spot every time: the finger does not move
        await sleep(450);
        await motionDone(page, { within: '#artist-sheet' });
        s = await shelf(page);
        assert.ok(s, `the shelf stays up (+${want})`);
        assert.equal(await level(page, 'Oskar Med K'), want, `+ ×${want}`);
        assert.equal(s.mine, String(want), 'your own chip in the who-row says the level');
        // Within a pixel and a half: Linux's WebKit put the row 1.03px lower
        // after the first + on CI (run 36239935622, 2026-09-26) — the sheet's
        // snapped height against its content's fractional one — where macOS
        // WebKit and Chromium hold it to 0. No finger feels a pixel; the law's
        // teeth are the 22–29px jumps a who-row arriving used to cause.
        assert.ok(Math.abs(s.plus.y - rowY) <= 1.5, `the row did not move under the finger (+${want}: ${s.plus.y - rowY}px)`);
        // Nor sideways: a middle that sized to its content once re-divided the
        // row at must (the tap walk); the corners are fixed boxes now.
        assert.ok(Math.abs(s.plus.x - plusAt.x) <= 1.5 && Math.abs(s.minus.x - minusX) <= 1.5,
          `− and + kept their boxes (+${want}: +${(s.plus.x - plusAt.x).toFixed(1)}px, −${(s.minus.x - minusX).toFixed(1)}px)`);
      }
      assert.equal(s.plus.off, true, 'must: nowhere higher');
      const minusAt = { x: s.minus.x, y: s.minus.y };
      for (const want of [3, 2, 1, 0]) {
        await tapAt(page, minusAt);
        await sleep(450);
        await motionDone(page, { within: '#artist-sheet' });
        s = await shelf(page);
        assert.equal(await level(page, 'Oskar Med K'), want, `back to ${want}`);
        assert.ok(Math.abs(s.minus.y - rowY) <= 1.5, `the row stood still (−: ${s.minus.y - rowY}px)`);
      }
      assert.equal(s.minus.off, true);
      await tapAt(page, plusAt);
      await tapAt(page, plusAt);
      await sleep(450);
      assert.equal(await level(page, 'Oskar Med K'), 2, 'two quick presses, two levels');

      // The dimmed wall closes it, and nothing under that tap is touched.
      await tapAt(page, { x: 195, y: 40 });
      await page.waitForFunction(() => !document.getElementById('artist-sheet'), null, { timeout: 4000 });
      await sleep(400);
      assert.equal(await zoomUp(page), 0, 'nothing grew where the finger lifted');
      assert.equal(await restingMeter(page, 'Oskar Med K'), 2, 'the resting card’s meter says the level');

      // The system Back closes it too.
      await tapAt(page, await cardAt(page, 'Fcukers'));
      await page.waitForFunction(() => !!document.querySelector('#artist-sheet .sheet-card'), null, { timeout: 4000 });
      await motionDone(page, { within: '#artist-sheet' }); // measured at rest, never mid-arrival
      await sleep(400);
      await page.goBack();
      await page.waitForFunction(() => !document.getElementById('artist-sheet'), null, { timeout: 4000 });
      assert.equal(await level(page, 'Fcukers'), 0, 'looking wrote nothing');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });

  test(`${name}: the ghost a finger leaves grows nothing — not the tapped card, not one scrolled under the spot`, { skip: skipFor(name, get) }, async () => {
    const { ctx, page, errors } = await memberPhone(get());
    try {
      const at = await cardAt(page, 'Tove Lo');
      await tapAt(page, at);
      await page.waitForFunction(() => !!document.querySelector('#artist-sheet .sheet-card'), null, { timeout: 4000 });
      await motionDone(page, { within: '#artist-sheet' }); // measured at rest, never mid-arrival
      await sleep(400);
      await tapAt(page, { x: 195, y: 40 }); // close on the dimmed wall
      await page.waitForFunction(() => !document.getElementById('artist-sheet'), null, { timeout: 4000 });
      // What WebKit sends by itself after a tap: mouse-type events at the lift
      // point. Chromium never does, so there they are driven through the real
      // input layer (a trusted mouse move to the exact spot).
      if (get() === chromium) await page.mouse.move(at.x, at.y);
      await sleep(700);
      assert.equal(await zoomUp(page), 0, 'the ghost at the lift point grew nothing');
      await page.evaluate(() => window.scrollBy(0, 140));
      await sleep(700);
      assert.equal(await zoomUp(page), 0, 'no card grew under the still spot');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

// Kevin at Portola (2026-09-26): the meter between − and + was "a 2nd copy" of
// your own chip, "and then the cards can be less tall". So − and + stand in
// the card's two bottom corners, level with its last line: real 44px boxes on
// the card's floor, out to its side edges, covering no fact and no door, and
// costing the card no line of its own — whatever the last line is (the place,
// your chip, the Tix · Info doors), at 390 and at 320.
const corners = (page) => page.evaluate(() => {
  const card = document.querySelector('#artist-sheet .sheet-card');
  const R = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  const cs = getComputedStyle(card);
  const c = R(card);
  const inner = { left: c.left + parseFloat(cs.borderLeftWidth), right: c.right - parseFloat(cs.borderRightWidth), bottom: c.bottom - parseFloat(cs.borderBottomWidth) };
  const steps = [...card.querySelectorAll('.f-step-row > .f-step')].map((b) => ({ ...R(b), glyph: R(b.querySelector('.f-step-dot')) }));
  const facts = [...card.querySelectorAll('.f-name, .f-sub, .f-where, .f-links a, .f-who > .f-pill, .f-chips:not(.f-step-row) > *')]
    .filter((n) => n.getClientRects().length)
    .map((n) => ({ what: `${n.tagName.toLowerCase()}.${String(n.className).split(' ')[0]} "${n.textContent.trim().slice(0, 24)}"`, ...R(n) }));
  return { card: inner, steps, facts };
});
function assertCorners(m, where) {
  assert.equal(m.steps.length, 2, `${where}: − and +, nothing between`);
  const [minus, plus] = m.steps;
  const overlap = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  for (const st of m.steps) {
    assert.ok(st.width >= 44 && st.height >= 44, `${where}: a real 44px box (${st.width.toFixed(1)}×${st.height.toFixed(1)})`);
    assert.ok(Math.abs(st.bottom - m.card.bottom) <= 1, `${where}: on the card's floor (${(m.card.bottom - st.bottom).toFixed(1)}px above it)`);
    for (const f of m.facts) assert.ok(!overlap(st, f), `${where}: a corner covers no fact or door — ${f.what} ${JSON.stringify(f)} under ${JSON.stringify(st)}`);
  }
  assert.ok(Math.abs(minus.left - m.card.left) <= 1 && Math.abs(plus.right - m.card.right) <= 1, `${where}: each runs out to its side of the card`);
  const last = m.facts.reduce((a, f) => (f.bottom > a.bottom ? f : a));
  for (const st of m.steps) {
    const mid = (st.glyph.top + st.glyph.bottom) / 2;
    assert.ok(mid >= last.top - 2 && mid <= last.bottom + 2,
      `${where}: the glyph stands level with the last line, ${last.what} (${last.top.toFixed(1)}–${last.bottom.toFixed(1)}; glyph centre ${mid.toFixed(1)})`);
  }
  assert.ok(m.card.bottom - last.bottom <= 24, `${where}: no line of their own under the last fact (${(m.card.bottom - last.bottom).toFixed(1)}px to the floor)`);
}
for (const [name, get] of ENGINES) {
  for (const [width, height] of [[390, 664], [320, 568]]) {
    test(`${name} at ${width}: − and + stand in the card's bottom corners — level with its last line, over no fact or door, no line of their own`, { skip: skipFor(name, get) }, async () => {
      const { ctx, page, errors } = await memberPhone(get(), { width, height, crowd: true });
      try {
        const open = async (artist) => {
          await tapAt(page, await cardAt(page, artist));
          await page.waitForFunction(() => !!document.querySelector('#artist-sheet .sheet-card'), null, { timeout: 4000 });
          await motionDone(page, { within: '#artist-sheet' }); // measured at rest, never mid-arrival
        };
        const step = async () => {
          const p = (await shelf(page)).plus;
          await tapAt(page, p);
          await sleep(300);
          await motionDone(page, { within: '#artist-sheet' });
        };
        await open('Oskar Med K');
        assertCorners(await corners(page), `${width} unpicked (the last line is the place)`);
        await step();
        assert.equal(await level(page, 'Oskar Med K'), 1, 'the + under the finger picked');
        assertCorners(await corners(page), `${width} after + (the last line is your chip)`);
        await step(); await step(); await step();
        assert.equal(await level(page, 'Oskar Med K'), 4);
        assertCorners(await corners(page), `${width} at must`);
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.getElementById('artist-sheet'), null, { timeout: 4000 });
        // An afters show: its Tix · Info doors are its last line, beside the corners.
        await open('Boys Noize');
        const m = await corners(page);
        assert.ok(m.facts.some((f) => f.what.startsWith('a.')), 'the doors out are on the card');
        assertCorners(m, `${width} Boys Noize (the doors out)`);
        await step();
        assert.equal(await level(page, 'Boys Noize'), 1, 'a press on + beside the doors is the +');
        assert.equal(await page.locator('#artist-sheet').count(), 1, 'and nothing navigated away');
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.getElementById('artist-sheet'), null, { timeout: 4000 });
        // A crowd: at full width its three chips would make one wide last
        // line, under both corners; in the column it wraps between them.
        await open('Robyn');
        assertCorners(await corners(page), `${width} Robyn's crowd`);
        await step();
        assertCorners(await corners(page), `${width} Robyn's crowd, and you`);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }
}

// Chromium's touch input can hold a finger down for real (CDP): a hold is a
// slow tap — one shelf, no pick, no system callout — whether this engine
// ends the gesture with a click or with a context menu.
test('Chromium (touch): a hold then a release opens one shelf and picks nothing', { skip: chromium ? false : NO_BROWSER }, async () => {
  const { ctx, page, errors } = await memberPhone(chromium);
  try {
    const at = await cardAt(page, 'Tove Lo');
    await page.evaluate(() => { window.__menus = 0; document.addEventListener('contextmenu', () => { window.__menus += 1; }, true); });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
    await sleep(750);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(600);
    const s = await shelf(page);
    assert.ok(s, 'the hold opened the shelf');
    assert.equal(s.name, 'Tove Lo');
    assert.equal(await page.locator('#artist-sheet').count(), 1, 'one shelf');
    assert.equal(await zoomUp(page), 0, 'no zoom');
    assert.equal(await level(page, 'Tove Lo'), 0, 'and no pick');
    console.log(`  (this engine's hold sent ${await page.evaluate(() => window.__menus)} contextmenu event(s))`);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// A sideways swipe on a phone's stack row scrolls the row and opens nothing
// (a drag sends no click).
test('Chromium (touch): a sideways swipe on a stack row opens nothing', { skip: chromium ? false : NO_BROWSER }, async () => {
  const { ctx, page, errors } = await memberPhone(chromium);
  try {
    const at = await page.evaluate(() => {
      const row = [...document.querySelectorAll('#wall-root .stack-scroll')].find((r) => r.scrollWidth > r.clientWidth + 20);
      if (!row) return null;
      row.scrollIntoView({ block: 'center' });
      const r = row.getBoundingClientRect();
      return { x: Math.round(r.left + r.width * 0.7), y: Math.round(r.top + Math.min(40, r.height / 2)) };
    });
    if (!at) { console.log('  (no scrolling stack row on this day — nothing to swipe)'); return; }
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    for (let i = 1; i <= 6; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x - i * 30, y: at.y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(600);
    assert.equal(await page.locator('#artist-sheet').count(), 0, 'no shelf');
    assert.equal(await zoomUp(page), 0, 'no zoom');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// An iPad with a trackpad: the same device, two hands. A finger's tap opens
// the shelf; the mouse hovers the zoom as a desktop does, and a mouse click
// on the wall picks — decided by the press, never the width.
test('Chromium (a touch screen with a mouse): a finger opens the shelf, the mouse hovers the zoom and a click picks', { skip: chromium ? false : NO_BROWSER }, async () => {
  const { ctx, page, errors } = await memberPhone(chromium, { width: 820, height: 1180, mouse: true });
  try {
    const at = await cardAt(page, 'Tove Lo');
    await tapAt(page, at);
    await page.waitForFunction(() => !!document.querySelector('#artist-sheet .sheet-card'), null, { timeout: 4000 });
    await motionDone(page, { within: '#artist-sheet' }); // measured at rest, never mid-arrival
    await sleep(400);
    assert.equal((await shelf(page)).name, 'Tove Lo', 'the finger opened the shelf (a centred dialog at this width)');
    assertCorners(await corners(page), '820, the centred dialog');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('artist-sheet'), null, { timeout: 4000 });
    const other = await cardAt(page, 'Fcukers');
    await page.mouse.move(other.x - 60, other.y - 60);
    await page.mouse.move(other.x, other.y, { steps: 5 });
    await sleep(700);
    assert.equal(await zoomUp(page), 1, 'the mouse hovers the zoom');
    await page.mouse.click(other.x, other.y);
    await sleep(300);
    assert.equal(await level(page, 'Fcukers'), 1, 'a click on the (grown) card picks');
    assert.deepEqual(await handSaid(page), ['mouse', 'press'], 'a "mouse" click, and its mouse press says it is one');
    assert.equal(await page.locator('#artist-sheet').count(), 0, 'and opens no shelf');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// The review of the tap change (2026-09-26): a close during the rise leaves
// from wherever the rise has got to — the sheet never jumps up to its rest
// on its way out (nothing pops).
for (const [name, get] of ENGINES) {
  test(`${name}: closed during its rise, the shelf goes straight down from where it was`, { skip: skipFor(name, get) }, async () => {
    const { ctx, page, errors } = await memberPhone(get());
    try {
      const at = await cardAt(page, 'Tove Lo');
      // Sampled from here, round trip by round trip (this file fixes the
      // page's clock, and the page's own timers and frames go with it).
      const sample = () => page.evaluate(() => {
        const s = document.querySelector('.sheet:not(.join-shelf)');
        return s ? { top: s.getBoundingClientRect().top, rest: innerHeight - s.offsetHeight, closing: !s.id } : null;
      });
      await tapAt(page, at);
      await page.waitForFunction(() => !!document.getElementById('artist-sheet'), null, { timeout: 4000 });
      // Hold the rise halfway (its own animation, paused), so the close lands
      // mid-rise however loaded the machine is; then close it.
      await page.evaluate(() => {
        const sheet = document.getElementById('artist-sheet');
        const rise = sheet.getAnimations().find((a) => a.effect && a.effect.target === sheet);
        if (rise) { rise.pause(); rise.currentTime = 110; }
      });
      const tops = [];
      const held = await sample();
      tops.push(held);
      await page.evaluate(() => history.back());
      for (let i = 0; i < 60; i++) { const f = await sample(); if (!f) break; tops.push(f); }
      const closing = tops.filter((f) => f.closing);
      assert.ok(closing.length >= 2, `the way out was sampled (${closing.length} frames)`);
      assert.ok(held.top > held.rest + 40, `not vacuous: the close came mid-rise (${held.top} vs rest ${held.rest})`);
      assert.ok(closing[0].top >= held.top - 1, `the way out starts where the rise was (${held.top} → ${closing[0].top}; rest ${closing[0].rest}), not at its rest`);
      for (let i = 1; i < closing.length; i++) assert.ok(closing[i].top >= closing[i - 1].top - 1, `and only goes down (${closing[i - 1].top} → ${closing[i].top})`);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

// The real-input walk (2026-09-26): the shelf a mouse opens from the zoom's
// note door hands focus back to the card on Escape — the door is gone by then.
for (const [name, get] of ENGINES) {
  test(`${name.split(" ")[0]}, a desktop's mouse: the zoom's note door opens the shelf, and Escape hands focus back to the card with no zoom regrown`, { skip: skipFor(name, get) }, async () => {
    const engine = get();
    const CREW = randomBytes(20).toString('base64url'); // a made-up crew, never a real link
    const ctx = await engine.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
    try {
      await ctx.addInitScript((t) => {
        localStorage.setItem('fn_welcome_v1', '1');
        localStorage.setItem('fn_crews_v3', JSON.stringify([{ token: t, name: 'Tap Crew' }]));
        localStorage.setItem(`fn_me_v3_${t}`, 'Kevin');
        localStorage.setItem(`fn_crew_fest_v3_${t}`, 'portola-2026');
      }, CREW);
      const doc = { v: 4, meta: { name: 'Tap Crew', inviteFestId: FID }, spotify: {}, affinity: {}, people: { Kevin: { colorIndex: 0 } }, festivals: { [FID]: { selections: {} } } };
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
      await ctx.route('**/api/crew**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(doc) }));
      await ctx.route('**/api/festival-add**', (r) => r.fulfill({ contentType: 'application/json', body: '{"festivals":[]}' }));
      await ctx.route('**/fn-i/**', (r) => r.fulfill({ status: 200, body: '{}' }));
      const page = await ctx.newPage();
      await page.clock.setFixedTime(new Date('2026-09-26T15:15:00-07:00'));
      await page.goto(`${server.origin}/#g=${CREW}&f=${FID}`, { waitUntil: 'load' });
      await page.waitForFunction(() => document.querySelectorAll('#wall-root .card').length > 20, null, { timeout: 15000 });
      const at = await cardAt(page, 'Tove Lo');
      await page.mouse.move(at.x - 50, at.y - 50);
      await page.mouse.move(at.x, at.y, { steps: 6 });
      await page.waitForSelector('#zoom-layer .zoom-slot.shown', { timeout: 4000 });
      await sleep(600);
      const door = await page.locator('#zoom-layer .zoom-slot.shown .f-step-row .f-chip.notes').boundingBox();
      await page.mouse.click(door.x + door.width / 2, door.y + door.height / 2);
      await page.waitForSelector('#artist-sheet .sheet-card .f-step.plus', { timeout: 4000 });
      await sleep(400);
      // The mouse leaves the card's spot (resting on it, a hover would grow
      // its zoom again once the sheet is gone — hover's own rule); what is
      // pinned here is the keyboard's handed-back focus.
      await page.mouse.move(640, 24, { steps: 3 });
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.getElementById('artist-sheet'), null, { timeout: 4000 });
      await sleep(400);
      assert.equal(await page.evaluate(() => document.activeElement?.dataset?.artist || document.activeElement?.nodeName), 'Tove Lo', 'focus is back on the card');
      assert.equal(await zoomUp(page), 0, 'and no zoom regrew on it');
    } finally { await ctx.close(); }
  });
}

// The real-input walk (2026-09-26, WebKit): Safari's Tab skips buttons unless
// "Press Tab to highlight each item" is on, and the sheet's trap used to wait
// for focus to land on its last button — so Tab walked out of the shelf onto
// the wall. The sheet moves focus itself now: twenty Tabs never leave it.
for (const [name, get] of ENGINES) {
  test(`${name.split(' ')[0]}, the keyboard: Tab never walks out of the shelf, and Escape closes it`, { skip: skipFor(name, get) }, async () => {
    const engine = get();
    const CREW = randomBytes(20).toString('base64url'); // a made-up crew, never a real link
    const ctx = await engine.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
    try {
      await ctx.addInitScript((t) => {
        localStorage.setItem('fn_welcome_v1', '1');
        localStorage.setItem('fn_crews_v3', JSON.stringify([{ token: t, name: 'Tap Crew' }]));
        localStorage.setItem(`fn_me_v3_${t}`, 'Kevin');
        localStorage.setItem(`fn_crew_fest_v3_${t}`, 'portola-2026');
      }, CREW);
      const doc = { v: 4, meta: { name: 'Tap Crew', inviteFestId: FID }, spotify: {}, affinity: {}, people: { Kevin: { colorIndex: 0 } }, festivals: { [FID]: { selections: {} } } };
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
      await ctx.route('**/api/crew**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(doc) }));
      await ctx.route('**/api/festival-add**', (r) => r.fulfill({ contentType: 'application/json', body: '{"festivals":[]}' }));
      await ctx.route('**/fn-i/**', (r) => r.fulfill({ status: 200, body: '{}' }));
      // Saturday 3:15 PM, like every other test here, but not on Playwright's
      // clock: its fixed clock holds requestAnimationFrame too, and the sheet
      // takes focus in a frame (notes.js dialogize). So only Date moves
      // (shiftDate), and frames and timers stay the engine's. On the machine's
      // clock this test broke at 10 AM PDT on Portola Sunday (2026-09-27):
      // Saturday was over, folded behind the wall's Earlier line, and Tove Lo's
      // card left the DOM.
      await ctx.addInitScript(shiftDate, Date.parse('2026-09-26T15:15:00-07:00'));
      const page = await ctx.newPage();
      await page.goto(`${server.origin}/#g=${CREW}&f=${FID}`, { waitUntil: 'load' });
      await page.waitForFunction(() => document.querySelectorAll('#wall-root .card').length > 20, null, { timeout: 15000 });
      await cardAt(page, 'Tove Lo');
      await page.keyboard.press('Escape'); // a real key: the next focus is the keyboard's
      await page.focus('#wall-root .card[data-artist="Tove Lo"]');
      await page.waitForSelector('#zoom-layer .zoom-slot.shown', { timeout: 4000 });
      await page.focus('#zoom-layer .zoom-slot.shown .f-step-row .f-chip.notes');
      await page.keyboard.press('Enter');
      await page.waitForSelector('#artist-sheet .sheet-card .f-step.plus', { timeout: 4000 });
      await sleep(400);
      const inside = () => page.evaluate(() => !!document.getElementById('artist-sheet')?.contains(document.activeElement));
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press('Tab');
        assert.equal(await inside(), true, `Tab ${i + 1} stayed inside the shelf (on ${await page.evaluate(() => document.activeElement?.className || document.activeElement?.nodeName)})`);
      }
      await page.keyboard.press('Shift+Tab');
      assert.equal(await inside(), true, 'Shift+Tab too');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.getElementById('artist-sheet'), null, { timeout: 4000 });
      assert.equal(await page.evaluate(() => document.activeElement?.dataset?.artist), 'Tove Lo', 'focus back on the card');
    } finally { await ctx.close(); }
  });
}

// Sol 6's review (2026-09-26): an activation with no pointer press of its
// own — the shape VoiceOver's double-tap and Switch Control take — opens the
// card's shelf in a real engine too, and never picks unseen. (No engine here
// can drive VoiceOver itself; Kevin's iPhone check with VoiceOver on is the
// device proof.)
for (const [name, get] of ENGINES) {
  test(`${name}: an activation with no press of its own opens the card's shelf and picks nothing`, { skip: skipFor(name, get) }, async () => {
    const { ctx, page, errors } = await memberPhone(get());
    try {
      await cardAt(page, 'Tove Lo');
      const before = await level(page, 'Tove Lo');
      await page.evaluate(() => document.querySelector('#wall-root .card[data-artist="Tove Lo"]').click());
      await page.waitForFunction(() => !!document.querySelector('#artist-sheet .sheet-card'), null, { timeout: 4000 });
      assert.equal((await shelf(page)).name, 'Tove Lo');
      assert.equal(await level(page, 'Tove Lo'), before, 'nothing picked');
      assert.deepEqual(await handSaid(page), ['assistive', 'type'], 'the click said "" itself: no pointer, and no key');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

// Sol 6's review (2026-09-26): the composer under the iOS keyboard. No engine
// here draws a phone keyboard, so the page's visualViewport is swapped for one
// the test shrinks (the v92 walk's rig, tests/helpers/fake-keys.mjs's shape):
// the shelf's OWN listener (notes.js rideKeys, the join shelf's too) must keep
// the box you type in — and what you typed — above the keys, on a long thread.
for (const [name, get] of ENGINES) {
  test(`${name}: with the keys up, the shelf's composer and what you type stay above them`, { skip: skipFor(name, get) }, async () => {
    // A long thread: the shelf is at its full height, so the cap and the
    // sticky foot are what keep the box in view.
    const thread = Object.fromEntries(Array.from({ length: 10 }, (_, i) => {
      const ts = new Date(Date.UTC(2026, 8, 26, 18, i * 3)).toISOString();
      return [`Maya.${Date.parse(ts)}.k${i}`, { author: 'Maya', ts, text: `Note ${i + 1}: meet by the sound booth before the set, bring water.` }];
    }));
    const { ctx, page, errors } = await memberPhone(get(), { height: 844, notes: { artist: { 'Tove Lo': thread } } });
    try {
      await page.evaluate(() => {
        const et = new EventTarget();
        const vv = { offsetTop: 0, offsetLeft: 0, pageTop: 0, scale: 1, kb: 0,
          get width() { return innerWidth; }, get height() { return innerHeight - vv.kb; },
          addEventListener: (...a) => et.addEventListener(...a), removeEventListener: (...a) => et.removeEventListener(...a) };
        Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
        window.__keys = (kb) => { vv.kb = kb; et.dispatchEvent(new Event('resize')); };
      });
      await tapAt(page, await cardAt(page, 'Tove Lo'));
      await page.waitForSelector('#artist-sheet .composer-foot textarea', { timeout: 4000 });
      await sleep(400);
      await motionDone(page, { within: '#artist-sheet' });
      assert.ok(await page.evaluate(() => document.querySelectorAll('#artist-sheet .n-list .n-thread, #artist-sheet .n-list [data-note]').length >= 1 || document.getElementById('artist-sheet').textContent.includes('Note 10')), 'the thread is on the shelf');
      await page.locator('#artist-sheet .composer-foot textarea').tap();
      await page.keyboard.type('Pier by 6:45');
      await page.evaluate(() => window.__keys(336)); // an iPhone's keys at 390×844
      await sleep(250);
      const m = await page.evaluate(() => {
        const s = document.getElementById('artist-sheet');
        const box = s.querySelector('.composer-foot textarea').getBoundingClientRect();
        const save = s.querySelector('.composer-foot .btn-tonal').getBoundingClientRect();
        return { sheetBottom: s.getBoundingClientRect().bottom, keysTop: innerHeight - 336, box: box.bottom, save: save.bottom, typed: s.querySelector('.composer-foot textarea').value };
      });
      assert.ok(m.sheetBottom <= m.keysTop + 1, `the shelf stands on the keys (${JSON.stringify(m)})`);
      assert.ok(m.box <= m.keysTop && m.save <= m.keysTop, `the box and Save are above them (${JSON.stringify(m)})`);
      assert.equal(m.typed, 'Pier by 6:45');
      await page.evaluate(() => window.__keys(0));
      await sleep(150);
      assert.ok(await page.evaluate(() => Math.abs(document.getElementById('artist-sheet').getBoundingClientRect().bottom - innerHeight) < 1), 'keys down: back on the edge');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

// The List view (v97, merged 2026-09-26): its rows are the wall's own cards, so
// a tap there opens the same shelf, and its + picks.
for (const [name, get] of ENGINES) {
  test(`${name}: in the List view a tap opens the card's shelf, and its + picks`, { skip: skipFor(name, get) }, async () => {
    const { ctx, page, errors } = await memberPhone(get(), { view: 'list' });
    try {
      assert.equal(await page.locator('#wall-root[data-view="list"]').count(), 1, 'the List is up');
      await tapAt(page, await cardAt(page, 'Tove Lo'));
      await page.waitForFunction(() => !!document.querySelector('#artist-sheet .sheet-card'), null, { timeout: 4000 });
      await motionDone(page, { within: '#artist-sheet' }); // measured at rest, never mid-arrival
      await sleep(400);
      const s = await shelf(page);
      assert.equal(s.name, 'Tove Lo');
      await tapAt(page, s.plus);
      await sleep(400);
      assert.equal(await level(page, 'Tove Lo'), 1, '+ picked');
      assert.equal(await zoomUp(page), 0, 'no zoom');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

// Sol 6's re-review (2026-09-26), with real input: a mouse pressed on one
// card and released on another sends its click to what holds both — neither
// card opens or picks; and a press abandoned off the page, then an activation
// with no press of its own, is never taken for that mouse (it opens the shelf).
for (const [name, get] of ENGINES) {
  test(`${name.split(' ')[0]}, a mouse: pressed on one card and released on another, neither opens nor picks; an abandoned press lends no hand to a later activation`, { skip: skipFor(name, get) }, async () => {
    const { ctx, page, errors } = await memberPhone(get(), { width: 1280, height: 800, mouse: true });
    try {
      const a = await cardAt(page, 'Tove Lo');
      const b = await page.evaluate(() => {
        const el = document.querySelector('#wall-root .card[data-artist="Fcukers"]');
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + Math.min(r.height / 2, 30)) };
      });
      const ta = await level(page, 'Tove Lo');
      const tb = await level(page, 'Fcukers');
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 6 });
      await page.mouse.up();
      await sleep(500);
      assert.deepEqual(await handSaid(page), ['mouse', 'press'], 'the click that went to what holds both was the mouse\'s');
      assert.equal(await page.locator('#artist-sheet').count(), 0, 'no shelf');
      assert.equal(await level(page, 'Tove Lo'), ta, 'the card pressed: nothing');
      assert.equal(await level(page, 'Fcukers'), tb, 'the card released on: nothing');
      // A press on Tove Lo, dragged off the page and released out there…
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(-40, -40, { steps: 4 });
      await page.mouse.up();
      await sleep(200);
      // …then an activation with no press of its own on that card.
      await page.evaluate(() => document.querySelector('#wall-root .card[data-artist="Tove Lo"]').click());
      await page.waitForFunction(() => !!document.querySelector('#artist-sheet .sheet-card'), null, { timeout: 4000 });
      assert.equal(await level(page, 'Tove Lo'), ta, 'the shelf, never a pick in that press\'s name');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

// Sol 6's third review of the hand (2026-09-26): a finger and a mouse down on
// one card at once are two presses. With real input: a mouse button held on a
// card, a finger's tap on it — the finger's click opens the shelf and picks
// nothing, in both engines (Chromium's click says "touch"; WebKit's says
// "mouse", and the finger's own press decides) — then the mouse lets go.
for (const [name, get] of ENGINES) {
  test(`${name.split(' ')[0]}, a finger and a mouse down together: the finger's tap opens the shelf and picks nothing`, { skip: skipFor(name, get) }, async () => {
    const { ctx, page, errors } = await memberPhone(get(), { mouse: true });
    try {
      const at = await cardAt(page, 'Tove Lo');
      const before = await level(page, 'Tove Lo');
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();           // a mouse button goes down on the card and stays
      await tapAt(page, at);             // a finger taps the same card
      await page.waitForFunction(() => !!document.querySelector('#artist-sheet .sheet-card'), null, { timeout: 4000 });
      const said = await handSaid(page);
      console.log(`  (${name}: the finger's click was classed ${said.join(' by ')} with the mouse held)`);
      assert.equal(said[0], 'finger', 'the finger\'s click is the finger\'s');
      assert.equal((await shelf(page)).name, 'Tove Lo', 'its shelf');
      assert.equal(await level(page, 'Tove Lo'), before, 'nothing picked');
      await page.mouse.up();             // the mouse lets go (over the dimmed wall now)
      await sleep(300);
      assert.equal(await level(page, 'Tove Lo'), before, 'the mouse\'s release picks nothing either');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

// Sol 6's re-review (2026-09-26): a short screen with a tall keyboard — an SE
// (375×667, keys 291) and on its side (667×375, keys 206). The capped shelf is
// never taller than what shows (its padding counted), so its top stays on the
// screen, and the box you type in stays above the keys.
for (const [name, get] of ENGINES) {
  for (const [shape, width, height, kb] of [['SE', 375, 667, 291], ['SE on its side', 667, 375, 206]]) {
    test(`${name}: ${shape} with the keys up — the shelf's top stays on the screen and the box above the keys`, { skip: skipFor(name, get) }, async () => {
      const thread = Object.fromEntries(Array.from({ length: 8 }, (_, i) => {
        const ts = new Date(Date.UTC(2026, 8, 26, 18, i * 3)).toISOString();
        return [`Maya.${Date.parse(ts)}.s${i}`, { author: 'Maya', ts, text: `Note ${i + 1}: meet by the sound booth before the set.` }];
      }));
      const { ctx, page, errors } = await memberPhone(get(), { width, height, notes: { artist: { 'Tove Lo': thread } } });
      try {
        await page.evaluate(() => {
          const et = new EventTarget();
          const vv = { offsetTop: 0, offsetLeft: 0, pageTop: 0, scale: 1, kb: 0,
            get width() { return innerWidth; }, get height() { return innerHeight - vv.kb; },
            addEventListener: (...a) => et.addEventListener(...a), removeEventListener: (...a) => et.removeEventListener(...a) };
          Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
          window.__keys = (n) => { vv.kb = n; et.dispatchEvent(new Event('resize')); };
        });
        await tapAt(page, await cardAt(page, 'Tove Lo'));
        await page.waitForSelector('#artist-sheet .composer-foot textarea', { timeout: 4000 });
        await sleep(400);
        await motionDone(page, { within: '#artist-sheet' });
        await page.evaluate(() => document.querySelector('#artist-sheet .composer-foot textarea').scrollIntoView({ block: 'nearest' }));
        await page.locator('#artist-sheet .composer-foot textarea').tap();
        await page.keyboard.type('Pier by 6:45');
        await page.evaluate((n) => window.__keys(n), kb);
        await sleep(250);
        const m = await page.evaluate((n) => {
          const s = document.getElementById('artist-sheet');
          const r = s.getBoundingClientRect();
          const box = s.querySelector('.composer-foot textarea').getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, box: [box.top, box.bottom], keysTop: innerHeight - n };
        }, kb);
        assert.ok(m.top >= 0, `the shelf's top is on the screen (${JSON.stringify(m)})`);
        assert.ok(m.bottom <= m.keysTop + 1, `it stands on the keys (${JSON.stringify(m)})`);
        assert.ok(m.box[0] >= m.top && m.box[1] <= m.keysTop, `the box is inside it, above the keys (${JSON.stringify(m)})`);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }
}

// An act with no day, no place and no picks has a name and nothing else. Its
// card was 72px tall, the + lay over the middle of the ✕ in the corner above
// it, and closing the card picked the artist (2026-12-24).
for (const [name, get] of ENGINES) {
  test(`${name}: at a festival with names and no days yet, the ✕ closes the card and picks nothing`, { skip: skipFor(name, get) }, async () => {
    for (const width of [320, 390]) {
      const { ctx, page, errors } = await memberPhone(get(), { bare: true, width });
      try {
        await tapAt(page, await cardAt(page, 'Oskar Med K'));
        await page.waitForSelector('#artist-sheet .sheet-card .f-step.plus');
        await motionDone(page, { within: '#artist-sheet' });
        const box = (sel) => page.evaluate((s) => { const r = document.querySelector(`#artist-sheet .sheet-card ${s}`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top, bottom: r.bottom, height: r.height }; }, sel);
        const [x, plus] = [await box('.sheet-close'), await box('.f-step.plus')];
        assert.ok(x.y + 22 <= plus.top, `the ✕ has its whole 44 above the + at ${width}: ${JSON.stringify({ x, plus })}`);
        const before = await page.evaluate(() => document.querySelector('#artist-sheet .sheet-card').getBoundingClientRect().height);
        await tapAt(page, plus);
        await motionDone(page, { within: '#artist-sheet' });
        const after = await page.evaluate(() => document.querySelector('#artist-sheet .sheet-card').getBoundingClientRect().height);
        assert.ok(Math.abs(after - before) <= 6, `and the first pick doesn’t push the card about: ${before} to ${after}`);
        await tapAt(page, await box('.f-step.minus'));
        await tapAt(page, await box('.sheet-close'));
        await page.waitForFunction(() => !document.getElementById('artist-sheet'), null, { timeout: 4000 });
        assert.equal(await level(page, 'Oskar Med K'), 0, 'closing it picked nothing');
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
  });
}

// A phone lets go of a tab in a pocket and loads it again when it is looked
// at. The tab had landed on now once, so the reload used to stay at the top of
// the day: 1 PM, at 9:40 at night (2026-12-24).
test('Chromium (touch): a reload in the middle of the night lands on now again, not at the top of the day', { skip: chromium ? false : NO_BROWSER }, async () => {
  const { ctx, page, errors } = await memberPhone(chromium, { at: '2026-09-26T21:40:00-07:00' });
  const landed = () => page.waitForFunction(() => window.scrollY > 300, null, { timeout: 8000 }).then(() => page.evaluate(() => window.scrollY));
  try {
    const first = await landed();
    // The same tab, loaded again. (Not page.reload(): the address is /f/portola-2026
    // by now, which only Vercel answers with the page.)
    const hash = await page.evaluate(() => location.hash);
    await page.goto(`${server.origin}/favicon.png`);
    await page.goto(`${server.origin}/${hash}`, { waitUntil: 'load' });
    assert.ok(await page.evaluate(() => sessionStorage.length > 0), 'the tab remembers it landed once');
    const again = await landed();
    assert.ok(Math.abs(again - first) < 60, `the same place: ${first}, then ${again}`);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// "+ note" says write, and on a laptop the letters typed after it went nowhere
// (2026-12-24). A set with notes on it opens to be read, and keeps its focus.
test('Chromium (a laptop): "+ note" puts the caret in the field, "2 notes" does not', { skip: chromium ? false : NO_BROWSER }, async () => {
  const ts = '2026-09-26T21:00:00.000Z';
  const notes = { artist: { Robyn: { [`Maya.${Date.parse(ts)}.n1`]: { author: 'Maya', ts, text: 'front left' } } } };
  const { ctx, page, errors } = await memberPhone(chromium, { width: 1280, height: 800, mouse: true, notes });
  try {
    for (const [artist, door, want] of [['Oskar Med K', '+ note', 'hello'], ['Robyn', '1 note', '']]) {
      const at = await cardAt(page, artist);
      await page.mouse.move(at.x, at.y);
      await page.locator('#zoom-layer button', { hasText: door }).click();
      await page.waitForSelector('#artist-sheet .composer textarea');
      await sleep(400);
      await page.keyboard.type('hello');
      assert.equal(await page.inputValue('#artist-sheet .composer-foot textarea'), want, `${door} on ${artist}`);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.getElementById('artist-sheet'));
      await page.mouse.move(5, 5);
    }
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
