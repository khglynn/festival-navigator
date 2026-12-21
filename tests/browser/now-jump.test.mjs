// NOW, in a real browser with a pinned clock (2026-09-24). Kevin: "where is
// ross likely right now … tapping ross on the top to highlight him and then
// clicking something in the scroll-to-time bar", and then: "the line and
// highlight combo" — the answer is the now line and Ross's highlighted card
// seen TOGETHER.
//
// Saturday 10:30 PM PDT at Portola: Soulwax and Prospa are on the grid, and
// across town the afters have opened (Milli Meng at Public Works, Galen at the
// Great Northern). Ross is at the afters; Nhu is at Pier 80 for Soulwax. The
// app is booted for real against a made-up crew; /api never leaves the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '../helpers/static-server.mjs';
import { lateStarts, launchBrowser, launchWebkit, NO_BROWSER, nowInView } from '../helpers/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await serveStatic(ROOT);
const browser = await launchBrowser();
// NOW is for a phone in a field, so the landings run in WebKit too (the
// iPhone's engine: its own smooth scroll, and scrollend only from iOS 26)
// where it is installed.
let webkit = null;
webkit = await launchWebkit();
test.after(async () => { if (browser) await browser.close(); if (webkit) await webkit.close(); await server.close(); });
const skip = browser ? false : NO_BROWSER;
const skipWebkit = webkit ? false : 'Playwright WebKit is not installed (npx playwright install webkit)';

const SAT_1030 = new Date('2026-09-26T22:30:00-07:00');
const SAT_9AM = new Date('2026-09-26T09:00:00-07:00');
const FRI_8PM = new Date('2026-09-25T20:00:00-07:00');
// Kat is only at the Warehouse (Prospa): the third column, off a phone's
// screen until the grid scrolls to it. Ross's early evening is Despacio — a
// set hours long, over by 9:45, so it never competes at 10:30.
// Dee, at 7:00 PM, has two sets on at once three columns apart: DJ Shadow
// (Crane Stage) and Despacio (the last column) — off each other's screen on
// a phone.
const SELECTIONS = { 'Milli Meng': { Ross: 3 }, Galen: { Ross: 1, Nhu: 2 }, Soulwax: { Nhu: 4 }, Prospa: { Nhu: 2, Kat: 3 }, Despacio: { Ross: 3, Dee: 4 }, 'DJ Shadow': { Dee: 2 } };

// `fold`: rooms folded away before the app opens (the show menu's own
// device-local setting, filters.js), e.g. ['Afters'] for the festival's room only.
async function openApp({ width = 390, height = 844, touch = true, now = SAT_1030, fest = 'portola-2026', engine = browser, wide = null, fold = null } = {}) {
  const ctx = await engine.newContext({ viewport: { width, height }, hasTouch: touch, serviceWorkers: 'block' });
  await lateStarts(ctx); // LATE_GLIDE_MS and friends: the loaded runner, on any machine
  const TOKEN = 'nowjumpcontract_0123456789'; // a made-up crew, never a real link
  // `wide`: every glyph in the dock drawn this much wider than
  // this engine draws it — a stand-in for an engine whose Inter and Anton
  // are wider (CI's Linux Chromium put ACL's dock row 15px narrower than a
  // Mac at every width, 2026-09-24; Android draws like Linux). The meter
  // contract's trick, aimed at the dock.
  if (wide) {
    await ctx.addInitScript((w) => {
      // Added to what each face already carries (the fest name's .04em).
      const css = `.dock .day-tab, .dock .now-tab .word { letter-spacing: ${w} !important; }
        .dock .fest-name { letter-spacing: calc(.04em + ${w}) !important; }`;
      const add = () => { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); };
      if (document.head) add(); else document.addEventListener('DOMContentLoaded', add);
    }, wide);
  }
  await ctx.addInitScript(([t, f, folded]) => {
    navigator.serviceWorker.register = () => Promise.resolve({ update: () => Promise.resolve() });
    localStorage.setItem('fn_crews_v3', JSON.stringify([{ token: t, name: 'Now' }]));
    localStorage.setItem(`fn_me_v3_${t}`, 'Kevin');
    localStorage.setItem(`fn_crew_fest_v3_${t}`, f);
    localStorage.setItem('fn_welcome_v1', '1');
    if (folded) localStorage.setItem(`fn_fold_v1_${f}`, JSON.stringify(folded));
    // Who called the wrapper that calls this: Chromium's stack opens with an
    // "Error" line and WebKit's does not, so count frames, not lines.
    const caller = () => ((new Error().stack || '').split('\n').filter((l) => l.trim() && !/^Error\b/.test(l.trim()))[2] || '').trim().replace(/https?:\/\/[^/]+/, '');
    // Every scroll the app asks of the dock's days row, for a failure message.
    window.__rowLog = [];
    const scrollToWas = Element.prototype.scrollTo;
    Element.prototype.scrollTo = function (...args) {
      if (this.id === 'dock-days') window.__rowLog.push([Math.round(performance.now()), JSON.stringify(args[0]), this.scrollLeft, this.clientWidth, (this.querySelector('.active') || {}).textContent, caller()]);
      return scrollToWas.apply(this, args);
    };
    // NOW's pulse, told apart from every other animation a card runs (a
    // picked card's aura, an arrival): a running scale on the card itself.
    // Every card NOW pulses, in order, as it starts (a pulse is a scale),
    // and where each card stood on the screen as its pulse began.
    window.__pulses = [];
    window.__pulseTop = new Map();
    // And the now line's own pulse (a tap that moved nothing): the line and
    // its time label on the rail, by class name.
    window.__linePulses = [];
    const animateWas = Element.prototype.animate;
    Element.prototype.animate = function (kf, opts) {
      if (this.classList && this.classList.contains('card') && JSON.stringify(kf).includes('scale(')) {
        window.__pulses.push(this);
        if (!window.__pulseTop.has(this)) window.__pulseTop.set(this, this.getBoundingClientRect().top);
      }
      if (this.classList && (this.classList.contains('now-line') || this.classList.contains('now-label')) && JSON.stringify(kf).includes('scale')) window.__linePulses.push(this.className);
      return animateWas.call(this, kf, opts);
    };
    // Every scroller still on its way, for `settled`: a scroll puts it here,
    // its scrollend takes it off.
    window.__moving = new Set();
    window.addEventListener('scroll', (e) => window.__moving.add(e.target), true);
    window.addEventListener('scrollend', (e) => window.__moving.delete(e.target), true);
    // The page's own scroll story, for a failure message: its scroll and
    // scrollend events and every call that moves it, with the caller. The
    // one CI failure of the cycle test after scrollend became the landing
    // (CI 50438282291, 2026-12-19) came to rest a fifth of the way down with
    // every scroller at rest; this says next time whether the glide was
    // stopped by another call, said scrollend early, or was aimed short.
    window.__winLog = [];
    const winLog = (...e) => { window.__winLog.push([Math.round(performance.now()), Math.round(scrollY), ...e]); if (window.__winLog.length > 60) window.__winLog.shift(); };
    window.addEventListener('scroll', (e) => { if (e.target === document) winLog('scroll'); }, true);
    window.addEventListener('scrollend', (e) => { if (e.target === document) winLog('scrollend'); }, true);
    for (const name of ['scrollTo', 'scrollBy', 'scroll']) {
      const was = window[name];
      window[name] = function (...args) { winLog(name, JSON.stringify(args), caller()); return was.apply(this, args); };
    }
    const intoViewWas = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (...args) { winLog('scrollIntoView', JSON.stringify(args), caller()); return intoViewWas.apply(this, args); };
    window.__pulsing = (c) => c.getAnimations().some((a) => a.playState === 'running' && a.effect
      && a.effect.target === c && a.effect.getKeyframes().some((k) => /scale\(/.test(k.transform || '')));
  }, [TOKEN, fest, fold]);
  // Each page gets its OWN copy of the picks: a test that changes `doc` (a
  // remote un-pick) must not change them for every test after it — sharing
  // SELECTIONS by reference turned Ross's Milli Meng to 0 for the Reduce
  // Motion case three tests later (CI, 2026-09-24).
  const doc = {
    v: 4, meta: { name: 'Now', inviteFestId: fest }, spotify: {}, affinity: {},
    people: { Kevin: { colorIndex: 0 }, Ross: { colorIndex: 5 }, Nhu: { colorIndex: 3 }, Kat: { colorIndex: 6 }, Dee: { colorIndex: 2 } },
    festivals: { [fest]: { selections: fest === 'portola-2026' ? structuredClone(SELECTIONS) : {} } },
  };
  // Playwright tries the LAST-registered matching route first: the catch-all goes first.
  await ctx.route('**/api/**', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await ctx.route('**/api/crew**', (route) => (route.request().method() === 'GET'
    ? route.fulfill({ contentType: 'application/json', body: JSON.stringify(doc) })
    : route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })));
  await ctx.route('**/api/festival-add**', (route) => route.fulfill({ contentType: 'application/json', body: '{"festivals":[]}' }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.clock.setFixedTime(now);
  await page.goto(`${server.origin}/#g=${TOKEN}`, { waitUntil: 'load' });
  await page.waitForSelector('#screen-app', { state: 'visible', timeout: 15000 });
  await page.waitForFunction(() => document.querySelectorAll('#wall-root .card').length > 20, null, { timeout: 15000 });
  // The fonts first: on the full Folsom wall (v94) a late font reflowed the
  // days above Saturday's grid between one tap and the next, and two landings
  // meant to share a height came out 3px apart. Every tap measures at rest.
  await page.evaluate(() => document.fonts.ready);
  await sleep(600); // the day-of open's own landing
  // `doc` is the crew the route serves: change it, then `pull(page)`, and the
  // app takes it as a real remote change (a poll that repaints the wall).
  return { ctx, page, doc, door: width >= 720 ? 'rail' : 'dock' };
}
const pull = (page) => page.evaluate(() => import('/js/sync.js').then((s) => s.pollSync()));

// Where things are now, against the part of the window a person can see:
// under the sticky chrome (and a grid's pinned stage strip), above the dock.
// `where` narrows the card — 'cell' for the grid's, else a room's name —
// because an artist can play twice (Soulwax is Thursday's afters AND
// Saturday's grid).
const view = (page, artist, where = null) => page.evaluate(([a, w]) => {
  const dockTop = Math.min(innerHeight, ...(document.getElementById('dock').getClientRects().length ? ['dock', 'plan'] : []).map((id) => document.getElementById(id)).filter((n) => n && n.getClientRects().length).map((n) => n.getBoundingClientRect().top).filter((y) => y > 0 && y < innerHeight)); // the dock, or Our plan's peek on it
  const rail = document.getElementById('day-rail');
  const railBottom = rail && getComputedStyle(rail).display !== 'none' ? rail.getBoundingClientRect().bottom : 0;
  const line = document.querySelector('#wall-root .now-line');
  const lr = line ? line.getBoundingClientRect() : null;
  const block = line ? line.closest('.tt-block') : null;
  const strip = block ? block.querySelector('.stage-strip').getBoundingClientRect() : null;
  const card = a ? [...document.querySelectorAll('#wall-root .card')].find((c) => c.dataset.artist === a && !c.classList.contains('dim')
    && (!w || (w === 'cell' ? c.classList.contains('cell') : c.closest('.room').dataset.room === w))) : null;
  const cr = card ? card.getBoundingClientRect() : null;
  return {
    dockTop, railBottom, innerWidth,
    line: lr && { top: lr.top, left: lr.left, right: lr.right }, stripBottom: strip ? strip.bottom : null,
    card: cr && { top: cr.top, bottom: cr.bottom, left: cr.left, right: cr.right, cell: card.classList.contains('cell'), room: card.closest('.room').dataset.room },
  };
}, [artist, where]);

// The landing is a smooth scroll (the page, and a grid sideways): wait for it
// to come to rest rather than for a fixed time — under a loaded CI box a
// glide can outlast any sleep (a 1.1 s sleep flaked once in the full suite).
// At rest is the engine's word, not a stillness: every scroller that moved
// has said scrollend since (window.__moving, kept from the page's first
// script). WebKit runs a glide off the page's thread and tells the page where
// it is only now and then — six frames at one scrollY on an idle Mac — and on
// CI's Linux WebKit a dozen still frames came a fifth of the way into a
// glide, so the cycle test read the page there (LATE_GLIDE_MS, 2026-12-16).
const settled = async (page) => {
  const stuck = await page.evaluate(() => new Promise((resolve) => {
  const where = () => scrollY + [...document.querySelectorAll('.times-scroll, .stack-scroll')].reduce((s, e) => s + e.scrollLeft * 1e-3, 0);
  // A scroller a repaint took off the page never says scrollend.
  const moving = () => [...window.__moving].filter((t) => t === document || t.isConnected);
  let last = NaN, still = 0;
  const t0 = performance.now();
  const step = () => {
    const w = where();
    still = w === last ? still + 1 : 0;
    last = w;
    if (still >= 12 && !moving().length) resolve(null);
    // Six seconds still and something never said scrollend: say which.
    else if (performance.now() - t0 > 6000) resolve(still >= 12 ? moving().map((t) => (t === document ? 'the page' : t.id || t.className)) : null);
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  }));
  const log = stuck ? await page.evaluate(() => window.__winLog.slice(-40)) : null;
  assert.ok(!stuck, `still for 6 s, but these never said scrollend: ${JSON.stringify(stuck)}; the page's scrolls: ${JSON.stringify(log)}`);
};
const tapNow = async (page, door) => {
  await nowInView(page, door); // on a phone NOW can rest past the row's edge (v103)
  await page.locator(`#${door}-now`).click();
  await sleep(150); // the glide starts
  await settled(page);
};
// The dock (or the rail) with `day` lit and its row at rest; true when it got
// there within 8 s. Polled from here, in real time: under the pinned clock
// the scrollspy lights a day a beat late, and then the row glides — a read in
// between sees a day that is not whole yet. At rest is the engine's word as
// well as a stillness: a row that has scrolled must have said scrollend
// (window.__moving, as `settled` reads it), since a held glide can sit still
// for longer than four reads (LATE_GLIDE_MS).
const restedOn = async (page, day, door = 'dock') => {
  const read = () => page.evaluate((d) => {
    const row = document.getElementById(`${d}-days`);
    const moving = window.__moving && window.__moving.has(row);
    return `${(row.querySelector('.active') || {}).dataset?.day}|${row.scrollLeft}|${row.clientWidth}|${moving ? 'moving' : 'rest'}`;
  }, door);
  let last = await read(), still = 0;
  for (let i = 0; i < 80 && still < 4; i++) {
    await sleep(100);
    const cur = await read();
    still = cur === last && cur.startsWith(`${day}|`) && cur.endsWith('|rest') ? still + 1 : 0;
    last = cur;
  }
  return still >= 4;
};
// The page to its top, then the day row at rest on the day the top shows,
// before any tap. Under the pinned clock (page.clock) the page's
// requestAnimationFrame is a timer the clock runs late, so the scrollspy
// hears a jump to the top a beat late — 400 ms later on a busy runner — and
// a tap after a fixed sleep went in at the very moment the row set off
// toward the top's day. Chromium then sometimes dropped that glide a few
// pixels in, with no scrollend, and `settled` waited on it for six seconds
// (the "390, Sunday 5:30 AM" flake, CI 50661614152 and 49968974662;
// 2026-12-20). Wait for the row, never a beat.
const toTop = async (page, door = 'dock') => {
  const day = await page.evaluate((d) => {
    window.scrollTo(0, 0);
    // The spy's own rule at the top (wall.js wireScrollspy): the first day
    // block on the wall that has a tab in the row.
    const tabs = new Set([...document.getElementById(`${d}-days`).querySelectorAll('.day-tab')].map((t) => t.dataset.day));
    const block = [...document.querySelectorAll('#wall-root .day-block[data-day]')].find((b) => tabs.has(b.dataset.day));
    return block ? block.dataset.day : null;
  }, door);
  assert.ok(day, 'a day on the wall with a tab in the row');
  assert.ok(await restedOn(page, day, door), `the row at rest on ${day} once the page is at its top`);
};
const highlight = async (page, ...names) => {
  const chip = (name) => page.locator('#person-chips .person-chip', { hasText: name }).first();
  if (await chip(names[0]).isVisible()) {
    for (const name of names) await chip(name).click();
  } else {
    // A phone has no people row (the people menu, 2026-09-26): the avatar —
    // or, with someone already highlighted, the pill's faces — opens
    // Highlight; a row toggles them; the avatar again puts it away.
    const door = (await page.locator('#dock-you').isVisible()) ? '#dock-you' : '#dock-you-wrap .hl-faces';
    await page.locator(door).click();
    for (const name of names) await page.locator(`#dock-you-wrap .hl-pop [data-person="${name}"]`).click();
    // Put it away: the avatar, or (opened from the pill) Escape.
    if (await page.locator('#dock-you').isVisible()) await page.locator('#dock-you').click();
    else await page.keyboard.press('Escape');
  }
  await sleep(400);
};
// ONE NOW under a highlight (Kevin, 2026-09-27, the plan-days build: "k ya
// that works"). A highlight is an input to Our plan (plan.js rule 10): one
// person highlighted is their own day at a bar of one, so a live pick of
// theirs is the peek's NOW, and the NOW tab steps aside for it (app.js
// paintNowTabs; the last tests in this file pin that). So the wall's NOW
// under a highlight is tested where the plan says nothing now: the person
// with the live pick is highlighted beside someone with nothing on at that
// minute. Two highlighted need both at a stop (plan.js GROUP_FLOOR), these
// two never pick the same act (outside Despacio, a drop-in, never a stop),
// so there is no stop, no peek, and the tab lands on the live pick exactly
// as it did for one person: the highlight lets both people's cards through
// (filters.js passesPeople), and the quiet one has none on.
const QUIET_1030 = 'Dee'; // at 10:30 PM: DJ Shadow and Despacio are over by 9:45
const QUIET_7PM = 'Nhu'; // at 7 PM: Soulwax, Prospa and Galen all start after 9

for (const [width, height, touch, engine, name] of [[390, 844, true, browser, ''], [1280, 800, false, browser, ''], [390, 844, true, webkit, 'WebKit ']]) {
  const skip = engine === webkit ? skipWebkit : browser ? false : NO_BROWSER;
  // v103 (Kevin, 2026-09-26): NOW is the day row's FIRST item, in one place
  // whatever the day, scrolling with the days — never pinned over them. On
  // the laptop's rail it is always whole; on a phone's dock on a Portola
  // Saturday the row cannot hold NOW and SAT together, so NOW rests past the
  // edge (the tap below is Playwright's, which brings it into view as a
  // finger's swipe would — the swipe itself is its own test further down).
  test(`${name}${width}: NOW is the day row's first item, is not a day, and a tap lands the now line in view`, { skip }, async () => {
    const { ctx, page, door } = await openApp({ width, height, touch, engine });
    try {
      await restedOn(page, 'Saturday', door);
      const tab = await page.evaluate((d) => {
        const now = document.getElementById(`${d}-now`);
        const days = document.getElementById(`${d}-days`);
        const r = now.getBoundingClientRect();
        const rr = days.getBoundingClientRect();
        return {
          shown: !now.hidden && r.width > 0, text: now.textContent.trim(), first: days.firstElementChild === now,
          whole: r.left >= rr.left - 0.5 && r.right <= rr.right + 0.5, seen: Math.max(0, Math.min(r.right, rr.right) - Math.max(r.left, rr.left)),
          day: now.dataset.day || null, color: getComputedStyle(now).color, dot: !!now.querySelector('.live'),
        };
      }, door);
      assert.ok(tab.shown, 'something is live, so NOW is there');
      assert.equal(tab.text, 'NOW');
      assert.ok(tab.first, 'the row\'s first item');
      if (door === 'rail') assert.ok(tab.whole, 'and whole on the rail');
      else assert.ok(tab.whole || tab.seen <= 6, `whole, or past the edge — never a sliver: ${JSON.stringify(tab)}`);
      assert.equal(tab.day, null, 'not a day: the scrollspy never lights it');
      assert.ok(tab.dot, 'with its live dot');
      await toTop(page, door);
      await tapNow(page, door);
      const v = await view(page, null);
      assert.ok(v.line, 'the line is on the wall');
      assert.ok(v.line.top > v.stripBottom && v.line.top < v.dockTop, `the line is in view: ${JSON.stringify(v)}`);
      assert.equal(await page.evaluate((d) => document.getElementById(`${d}-now`).classList.contains('active'), door), false);
    } finally { await ctx.close(); }
  });

  test(`${name}${width}: Ross highlighted (with Dee, nothing on) — NOW lands on his live pick in SAT AFTERS`, { skip }, async () => {
    const { ctx, page, door } = await openApp({ width, height, touch, engine });
    try {
      await highlight(page, 'Ross', QUIET_1030);
      await tapNow(page, door);
      const v = await view(page, 'Milli Meng', 'Afters');
      assert.ok(v.card, 'his card is on the wall, undimmed');
      assert.equal(v.card.room, 'Afters');
      const top = Math.max(v.railBottom, 0);
      assert.ok(v.card.top >= top && v.card.bottom <= v.dockTop, `his card sits in view below the chrome: ${JSON.stringify(v)}`);
      // Tap again, already there: nothing moves, and the card pulses at once.
      // With a mouse, the first click was made while the rail still sat below
      // the header; the jump stuck the rail to the top and left the pointer
      // over the wall, where hover grows whatever card is under it — and a
      // zoom blooms OVER the rail by design (z 36 > 25), covering NOW. A hand
      // moves off it first (Playwright would otherwise scroll to dodge it).
      await page.mouse.move(8, 8);
      await sleep(1000); // the zoom's grace close, and the first landing's pulse, are over
      const y = await page.evaluate(() => scrollY);
      await nowInView(page, door);
    await page.locator(`#${door}-now`).click();
      await sleep(80);
      const again = await page.evaluate(() => {
        const c = [...document.querySelectorAll('#wall-root .room[data-room="Afters"] .card')].find((x) => x.dataset.artist === 'Milli Meng');
        return { y: scrollY, pulsing: window.__pulsing(c) };
      });
      assert.ok(Math.abs(again.y - y) < 1, `a second tap does not move the page: ${y} -> ${again.y}`);
      assert.ok(again.pulsing, 'and the card pulses straight away — the pulse is the whole answer');
    } finally { await ctx.close(); }
  });

  test(`${name}${width}: Nhu highlighted (with Dee, nothing on) — her live pick on the grid and the now line are in view together`, { skip }, async () => {
    const { ctx, page, door } = await openApp({ width, height, touch, engine });
    try {
      await highlight(page, 'Nhu', QUIET_1030);
      await tapNow(page, door);
      const v = await view(page, 'Soulwax', 'cell');
      assert.ok(v.card && v.card.cell, 'Soulwax, on the grid');
      assert.ok(v.line.top > v.stripBottom && v.line.top < v.dockTop, `the line is in view: ${JSON.stringify(v)}`);
      assert.ok(v.card.top >= v.stripBottom - 1 && v.card.top < v.dockTop, `the card's top is in view: ${JSON.stringify(v)}`);
      assert.ok(v.card.top <= v.line.top && v.card.bottom >= v.line.top, 'and it crosses the line — it is playing now');
      assert.ok(v.card.left >= 0 && v.card.right <= v.innerWidth, `and across, its column is on screen: ${JSON.stringify(v)}`);
      assert.ok(v.line.left <= v.card.left + 1 && v.line.right >= v.card.right - 1, `and the line runs right across the card: ${JSON.stringify(v)}`);
    } finally { await ctx.close(); }
  });
}

// The line runs under EVERY column (Kevin's local demo, 2026-09-24: at 430
// the line stopped partway across the grid, and scrolled to Warehouse / Ship
// Tent there was none). It was `left:0; right:0` on a grid whose BOX was only
// the scroller's width while its tracks overflowed it — so it spanned the
// view at scroll 0, not the columns.
const lineVsColumns = (page) => page.evaluate(() => {
  const line = document.querySelector('#wall-root .now-line');
  const grid = line.closest('.times-grid');
  const scroller = grid.closest('.times-scroll');
  const cells = [...grid.querySelectorAll('.card.cell')];
  const col = (c) => Number(c.style.gridColumn) || 0;
  const lastCol = Math.max(...cells.map(col));
  const last = cells.find((c) => col(c) === lastCol).getBoundingClientRect();
  const l = line.getBoundingClientRect(), s = scroller.getBoundingClientRect();
  return { lastCol, line: [l.left, l.right], last: [last.left, last.right], seen: [s.left, s.right], scrollLeft: scroller.scrollLeft, max: scroller.scrollWidth - scroller.clientWidth };
});
for (const [width, height] of [[390, 844], [430, 932]]) {
  test(`${width}: the grid scrolled to its right end — the now line still crosses the last column`, { skip }, async () => {
    const { ctx, page } = await openApp({ width, height });
    try {
      await page.evaluate(() => {
        const s = document.querySelector('#wall-root .now-line').closest('.times-scroll');
        s.scrollLeft = s.scrollWidth;
      });
      await sleep(250);
      const r = await lineVsColumns(page);
      assert.ok(r.max > 0 && Math.abs(r.scrollLeft - r.max) < 2, `the grid really is at its right end: ${JSON.stringify(r)}`);
      assert.ok(r.line[0] <= r.last[0] + 1 && r.line[1] >= r.last[1] - 1, `the line crosses the last column (${r.lastCol}): ${JSON.stringify(r)}`);
      assert.ok(r.line[0] <= r.seen[0] + 1 && r.line[1] >= r.seen[1] - 1, `and runs the whole visible width: ${JSON.stringify(r)}`);
    } finally { await ctx.close(); }
  });
}

test('390: Kat highlighted (with Dee, nothing on) — NOW scrolls to her pick in the third column, and the line crosses it there', { skip }, async () => {
  const { ctx, page, door } = await openApp();
  try {
    await highlight(page, 'Kat', QUIET_1030);
    await tapNow(page, door);
    const v = await view(page, 'Prospa', 'cell');
    assert.ok(v.card && v.card.cell, 'Prospa, on the grid');
    assert.ok(v.card.left >= 0 && v.card.right <= v.innerWidth, `the grid scrolled her column on screen: ${JSON.stringify(v)}`);
    assert.ok(v.card.top <= v.line.top && v.card.bottom >= v.line.top, 'the card crosses the line — it is playing now');
    assert.ok(v.line.left <= v.card.left + 1 && v.line.right >= v.card.right - 1, `and the line runs right across it: ${JSON.stringify(v)}`);
  } finally { await ctx.close(); }
});

// Honest with a highlight (review, 2026-09-24): Kat's only pick (Prospa) is
// long over at 11:45 PM. NOW lands where it would for nobody — the first
// NOW card — pulses nothing, and says so in one quiet line on the app's
// toast. The same for you: "Nothing of yours".
for (const [who, says] of [['Kat', 'Nothing of Kat’s is on right now — here’s what is.'], ['Kevin', 'Nothing of yours is on right now — here’s what is.']]) {
  test(`${who} highlighted, nothing of theirs on (Sat 11:45 PM): no pulse, the quiet line, the landing anyone would get`, { skip }, async () => {
    const { ctx, page, door } = await openApp({ now: new Date('2026-09-26T23:45:00-07:00') });
    try {
      await highlight(page, who);
      await toTop(page, door);
      await nowInView(page, door);
    await page.locator(`#${door}-now`).click();
      await sleep(150);
      await settled(page);
      await sleep(900); // past the 750 ms pulse fallback
      const r = await page.evaluate(() => {
        const first = document.querySelector('#wall-root .venue-grid[data-iso] .card.now, #wall-root .time-list[data-iso] .card.now');
        const b = first.getBoundingClientRect();
        return {
          toast: (document.querySelector('#toast-root') || {}).textContent || '',
          pulsing: [...document.querySelectorAll('#wall-root .card')].filter((c) => window.__pulsing(c)).map((c) => c.dataset.artist),
          first: first.dataset.artist, top: b.top, bottom: b.bottom, dockTop: document.getElementById('dock').getBoundingClientRect().top,
        };
      });
      assert.equal(r.toast.trim(), says);
      assert.deepEqual(r.pulsing, [], 'nothing pulses — no stranger’s card passes for theirs');
      assert.ok(r.top >= 0 && r.bottom <= r.dockTop, `it lands on what IS on, the first NOW card (${r.first}): ${JSON.stringify(r)}`);
    } finally { await ctx.close(); }
  });
}

// The wall can replace the landing card mid-glide (a poll repaint, a pick).
// The pulse used to return early on the detached node — before it removed its
// scrollend listener, which then lived on the window for the life of the page
// with the old card in its closure (review, 2026-09-24). Now it cleans up
// first and pulses whatever node stands there when the glide lands.
test('390: the card is replaced mid-glide — the fresh one pulses, and no scrollend listener is left behind', { skip }, async () => {
  const { ctx, page, door } = await openApp();
  try {
    await highlight(page, 'Ross', QUIET_1030);
    await toTop(page, door);
    const cdp = await ctx.newCDPSession(page);
    const { result } = await cdp.send('Runtime.evaluate', { expression: 'window' });
    const scrollends = async () => (await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId }))
      .listeners.filter((l) => l.type === 'scrollend').length;
    const before = await scrollends();
    await nowInView(page, door);
    await page.locator(`#${door}-now`).click();
    const swapped = await page.evaluate(() => {
      const old = [...document.querySelectorAll('#wall-root .room[data-room="Afters"] .card')].find((c) => c.dataset.artist === 'Milli Meng');
      const fresh = old.cloneNode(true);
      fresh.id = 'swapped-in';
      old.replaceWith(fresh);
      return !old.isConnected && document.getElementById('swapped-in').isConnected;
    });
    assert.ok(swapped, 'the landing card was replaced while the page glided');
    await sleep(150);
    await settled(page);
    const pulsing = await page.evaluate(() => window.__pulsing(document.getElementById('swapped-in')));
    assert.ok(pulsing, 'the node that stands there when the glide lands is the one that pulses');
    await sleep(900);
    assert.equal(await scrollends(), before, 'no scrollend listener outlives the landing');
  } finally { await ctx.close(); }
});

// A tall pick on a small phone (review, 2026-09-24): at 9:15 PM Ross is at
// Despacio, a set hours long. Its top and the line cannot both fit a 320x568
// band, and the old landing pinned the line to the bottom of the band — just
// above the dock — with the card's top still off screen. The line keeps its
// third of the way down (the rule everywhere else: the strip names the
// stage), and the pulse on a card that tall is scaled down to a few pixels.
test('320x568, Ross at Despacio (a tall set): the line stays a third of the way down, and the pulse is small', { skip }, async () => {
  const { ctx, page, door } = await openApp({ width: 320, height: 568, now: new Date('2026-09-26T21:15:00-07:00') });
  try {
    await highlight(page, 'Ross');
    await toTop(page, door);
    await tapNow(page, door);
    const v = await view(page, 'Despacio', 'cell');
    assert.ok(v.card && v.card.cell, 'Despacio, on the grid');
    const band = v.dockTop - v.stripBottom;
    assert.ok(v.card.top < v.stripBottom, `a card taller than the band can show with its line: ${JSON.stringify(v)}`);
    const at = (v.line.top - v.stripBottom) / band;
    assert.ok(at > 0.2 && at < 0.45, `the line a third of the way down (${at.toFixed(2)}), not pinned above the dock: ${JSON.stringify(v)}`);
    assert.ok(v.card.bottom >= v.line.top && v.card.top <= v.line.top, 'and the card crosses it');
    const grow = await page.evaluate(() => {
      const c = [...document.querySelectorAll('#wall-root .card.cell')].find((x) => x.dataset.artist === 'Despacio');
      const a = c.getAnimations().find((x) => x.effect && x.effect.getKeyframes().some((k) => /scale\(/.test(k.transform || '')));
      const h = c.getBoundingClientRect().height;
      return a ? { scale: Math.max(...a.effect.getKeyframes().map((k) => parseFloat((/scale\(([\d.]+)\)/.exec(k.transform || '') || [0, 1])[1]))), h } : null;
    });
    assert.ok(grow, 'it pulses');
    assert.ok((grow.scale - 1) * grow.h <= 13, `a few pixels of growth on a ${Math.round(grow.h)}px card, not ${Math.round((grow.scale - 1) * grow.h)}px`);
  } finally { await ctx.close(); }
});

// ---- tap after tap (Kevin, 2026-09-24) -------------------------------------------
// "multiple taps on that scroll should move the user to the next now item if
// there are multiple at different heights on the page. if filtered to a person
// it should only go to nows for that person … by height because if items are
// side by side multiple now clicks won't scroll that that'll be weird."
// One tap: where the page came to rest, what pulsed (and whether each pulsed
// card is live, in view, and whose), where the line is, what the toast says.
// Where the page stands, down and across (every grid's sideways scroll).
const place = (page) => page.evaluate(() => `${Math.round(scrollY)}|${[...document.querySelectorAll('#wall-root .times-scroll, #wall-root .stack-scroll')].map((s) => Math.round(s.scrollLeft)).join(',')}`);
// `pulse`: 'maybe' polls for a pulse and returns as soon as one starts (a
// line's stop has none, so it waits the whole 1.5 s); 'none' holds a fixed
// window, for the checks that nothing pulses. Every wait is polled from here
// in real time — the page's own timers run on the pinned clock.
const tapAndLook = async (page, door, { pulse = 'maybe' } = {}) => {
  await nowInView(page, door);
  await page.evaluate(() => { window.__pulses = []; window.__pulseTop = new Map(); window.__winLog = []; });
  const from = await place(page);
  await page.locator(`#${door}-now`).click();
  // The move starts (down or across) — or, for a tap with nowhere to go, the
  // deadline passes.
  for (let t = 0; t < 15 && (await place(page)) === from; t++) await sleep(100);
  await settled(page);
  if (pulse === 'none') await sleep(900);
  else for (let t = 0; t < 15 && !(await page.evaluate(() => window.__pulses.length)); t++) await sleep(100);
  const look = await page.evaluate(() => {
    const bottom = Math.min(innerHeight, ...(document.getElementById('dock').getClientRects().length ? ['dock', 'plan'] : []).map((id) => document.getElementById(id)).filter((n) => n && n.getClientRects().length).map((n) => n.getBoundingClientRect().top).filter((y) => y > 0 && y < innerHeight)); // the dock, or Our plan's peek on it
    const line = document.querySelector('#wall-root .now-line');
    const lr = line && line.getBoundingClientRect();
    // A show is its artist and its occurrence: one show billed to two rooms
    // is one show (two cards, one data-occ).
    const show = (c) => `${c.dataset.artist}|${c.dataset.occ || ''}`;
    const pulsed = [...new Set(window.__pulses)].map((c) => {
      const r = c.getBoundingClientRect();
      // In view as its pulse began, too: a pulse played while the card was
      // still gliding in is a pulse nobody saw (the 750 ms timer, 2026-12-16).
      const began = window.__pulseTop.get(c);
      return { artist: c.dataset.artist, show: show(c), top: Math.round(r.top), began: Math.round(began), now: c.classList.contains('now') || c.classList.contains('cell'), inView: r.top >= 0 && r.top < bottom, seenAtStart: began >= 0 && began < bottom, across: r.left >= -1 && r.right <= innerWidth + 1, dim: c.classList.contains('dim') };
    });
    // Every live stack card a person can actually see right now, pulsed or
    // not: hit-tested near its top and a little further down, so a card under
    // the dock, the sticky chrome or off the side counts as not seen.
    const visible = (c) => {
      const r = c.getBoundingClientRect();
      const x = Math.min(innerWidth - 2, Math.max(1, r.left + r.width / 2));
      return [r.top + 4, r.top + Math.min(r.height - 4, 40)].every((y) => {
        if (y < 0 || y >= innerHeight) return false;
        const hit = document.elementFromPoint(x, y);
        return !!hit && c.contains(hit);
      });
    };
    const seen = [...document.querySelectorAll('#wall-root .venue-grid[data-iso] .card.now, #wall-root .time-list[data-iso] .card.now')].filter(visible).map(show);
    const sc = line && line.closest('.times-scroll');
    return { y: Math.round(scrollY), sl: sc ? Math.round(sc.scrollLeft) : null, pulsed, seen, line: lr ? Math.round(lr.top) : null, lineInView: !!lr && lr.top > 0 && lr.top < bottom, toast: ((document.getElementById('toast-root') || {}).textContent || '').trim() };
  });
  // A pulse nobody could see is about to fail the test: first, whether the
  // page went on after "at rest", and the page's scroll story (__winLog).
  if (look.pulsed.some((c) => !c.inView || !c.seenAtStart)) {
    await sleep(1500);
    look.after = await page.evaluate(() => ({ y: Math.round(scrollY), log: window.__winLog.slice(-40) }));
  }
  return look;
};
// Tap until the page comes back to where the first tap put it (the wrap).
const cycle = async (page, door, max = 7) => {
  const taps = [await tapAndLook(page, door)];
  while (taps.length < max) {
    const t = await tapAndLook(page, door);
    taps.push(t);
    if (Math.abs(t.y - taps[0].y) <= 2 && (t.sl == null || Math.abs(t.sl - taps[0].sl) <= 2)) break;
  }
  return taps;
};
const stopsOf = (taps) => taps.slice(0, -1);

for (const [width, height, touch, engine, name] of [[390, 844, true, browser, ''], [430, 932, true, browser, ''], [1280, 800, false, browser, ''], [390, 844, true, webkit, 'WebKit ']]) {
  const skip = engine === webkit ? skipWebkit : browser ? false : NO_BROWSER;
  test(`${name}${width}, nobody highlighted: NOW taps go down the page stop by stop — the line, then the afters — and wrap to the top`, { skip }, async () => {
    const { ctx, page, door } = await openApp({ width, height, touch, engine });
    try {
      await toTop(page, door);
      const taps = await cycle(page, door);
      const stops = stopsOf(taps);
      assert.ok(Math.abs(taps[taps.length - 1].y - taps[0].y) <= 2, `it wraps back to the first stop: ${taps.map((t) => t.y).join(' → ')}`);
      assert.ok(stops.length >= 2, `more than one stop at 10:30 PM: ${taps.map((t) => t.y).join(' → ')}`);
      assert.ok(taps[0].lineInView && !taps[0].pulsed.length, 'the first tap is the line, as ever — and a line does not pulse');
      for (let i = 1; i < stops.length; i++) {
        assert.ok(stops[i].y > stops[i - 1].y + 100, `each tap goes further down: ${taps.map((t) => t.y).join(' → ')}`);
        assert.ok(stops[i].pulsed.length, `stop ${i + 1} pulses what it landed on`);
        for (const c of stops[i].pulsed) assert.ok(c.now && c.inView && c.seenAtStart, `${c.artist}: live, and in view — as its pulse began, too: ${JSON.stringify(stops[i])}`);
      }
      // Side by side is one stop: every pair of live cards at one height on
      // the page lands together, in one tap (pulsed there, or seen there
      // without a pulse). Read off the page rather than assumed: on a phone
      // the afters rows always hold such a pair; at 1280 whether one exists
      // is the night's own shape (v94: Folsom reads by time, so Magnitude and
      // PERVERT XXL are two bands, one above the other, not two stacks side
      // by side).
      const livePos = await page.evaluate(() => [...document.querySelectorAll('#wall-root .venue-grid[data-iso] .card.now, #wall-root .time-list[data-iso] .card.now')]
        .map((c) => ({ show: `${c.dataset.artist}|${c.dataset.occ || ''}`, top: Math.round(c.getBoundingClientRect().top + scrollY) })));
      const pairs = livePos.flatMap((a, i) => livePos.slice(i + 1).filter((b) => b.show !== a.show && Math.abs(a.top - b.top) <= 1).map((b) => [a.show, b.show]));
      if (width < 720) assert.ok(pairs.length, 'a phone has live cards side by side at 10:30 PM');
      const at = (st, show) => st.pulsed.some((c) => c.show === show) || st.seen.includes(show);
      for (const [a, b] of pairs) assert.ok(stops.some((st) => at(st, a) && at(st, b)), `side by side, one tap: ${a} / ${b}`);
      // Every live show is brought into view by some tap — pulsed at its own
      // stop, or seen without a pulse where a stop (the line's, say) already
      // shows it — exactly the live ones, and none pulses twice. (The first cut
      // only checked that no more cards pulsed than were live, which passes
      // with a show never reached at all — Codex, 2026-09-24.)
      const live = await page.evaluate(() => [...new Set([...document.querySelectorAll('#wall-root .venue-grid[data-iso] .card.now, #wall-root .time-list[data-iso] .card.now')]
        .map((c) => `${c.dataset.artist}|${c.dataset.occ || ''}`))].sort());
      assert.ok(live.length >= 4, `the afters are on at 10:30 PM: ${live.length} live shows`);
      const seen = [...new Set(stops.flatMap((st) => st.seen))].sort();
      assert.ok(stops.every((st) => st.seen.length < live.length), `no one landing shows them all — the taps are what reach them: ${stops.map((st) => st.seen.length).join(', ')} of ${live.length}`);
      assert.deepEqual(seen, live, `every live show is seen at some stop: ${JSON.stringify(stops.map((st) => st.seen))}`);
      for (const st of stops) for (const c of st.pulsed) assert.ok(st.seen.includes(c.show), `${c.artist} pulses where it can be seen: ${JSON.stringify(st)}`);
      const pulsedShows = stops.flatMap((st) => st.pulsed.map((c) => c.show));
      assert.equal(new Set(pulsedShows).size, pulsedShows.length, `no show is a stop twice: ${JSON.stringify(pulsedShows)}`);
    } finally { await ctx.close(); }
  });
}

test('390, Nhu highlighted (with Dee, nothing on): the stops are her live picks only — Soulwax, then Prospa beside it, then Galen, then back', { skip }, async () => {
  const { ctx, page, door } = await openApp();
  try {
    await highlight(page, 'Nhu', QUIET_1030);
    await toTop(page, door);
    const taps = await cycle(page, door);
    const names = stopsOf(taps).map((t) => t.pulsed.map((c) => c.artist).sort());
    // Two columns side by side are wider than a 390 phone's grid (2 x 176px
    // in a 322px window): the must first, then the grid slides to Prospa at
    // the same height, then down to the afters.
    assert.deepEqual(names, [['Soulwax'], ['Prospa'], ['Galen']], `her picks, the must first, across then down: ${JSON.stringify(names)}`);
    assert.ok(taps[0].lineInView && taps[1].lineInView, 'the grid stops bring the line with them');
    assert.equal(taps[1].y, taps[0].y, 'Prospa is at the same height — the tap moves the grid across');
    assert.notEqual(taps[1].sl, taps[0].sl, 'and it does move');
    for (const t of taps) for (const c of t.pulsed) assert.ok(!c.dim && c.across, `${c.artist} is hers, and on screen across: ${JSON.stringify(c)}`);
  } finally { await ctx.close(); }
});

// The review's finding (2026-09-24): with a highlight, every live grid pick
// folded into one stop by height alone, so on a phone a pick three columns
// over was never slid into view — taps 2 and 3 stayed put and pulsed the one
// already showing. Sat 7:00 PM, Dee: DJ Shadow (Crane Stage) and Despacio
// (the last column), both on.
test('390, Dee highlighted at 7 PM (with Nhu, nothing on): two live picks three columns apart are two stops — each tap slides the grid to the next', { skip }, async () => {
  const { ctx, page, door } = await openApp({ now: new Date('2026-09-26T19:00:00-07:00') });
  try {
    await highlight(page, 'Dee', QUIET_7PM);
    await toTop(page, door);
    const taps = await cycle(page, door);
    const stops = stopsOf(taps);
    assert.deepEqual(stops.map((t) => t.pulsed.map((c) => c.artist)), [['Despacio'], ['DJ Shadow']], `the must first, then the other column: ${JSON.stringify(taps)}`);
    // One height, to the pixel the browser rounds a fractional landing to:
    // the full Folsom Friday above (v94) moved this grid by a fraction.
    assert.ok(Math.abs(stops[1].y - stops[0].y) <= 1, `one height: ${stops[1].y} vs ${stops[0].y}`);
    assert.ok(Math.abs(stops[1].sl - stops[0].sl) > 100, `the grid slid across: ${stops.map((t) => t.sl).join(' → ')}`);
    for (const t of stops) for (const c of t.pulsed) assert.ok(c.across && c.inView, `${c.artist} is on screen, down and across: ${JSON.stringify(c)}`);
    assert.ok(Math.abs(taps[taps.length - 1].sl - taps[0].sl) <= 2, 'and the third tap comes back to the first');
  } finally { await ctx.close(); }
});

test('390: a hand scroll between taps makes the next tap a fresh "take me to now", not "next"', { skip }, async () => {
  const { ctx, page, door } = await openApp();
  try {
    await toTop(page, door);
    const first = await tapAndLook(page, door);
    const second = await tapAndLook(page, door);
    assert.ok(second.y > first.y + 100, 'the second tap went on down');
    await page.mouse.wheel(0, 400); // the hand moves the page
    await page.evaluate(() => window.scrollBy(0, 400));
    await sleep(400);
    const fresh = await tapAndLook(page, door);
    assert.ok(Math.abs(fresh.y - first.y) <= 2, `back to the best answer, the line: ${first.y} / ${second.y} / ${fresh.y}`);
    assert.ok(fresh.lineInView);
  } finally { await ctx.close(); }
});

test('390, Kat highlighted with nothing on: the stops are everyone’s, nothing pulses, and the quiet line shows once', { skip }, async () => {
  const { ctx, page, door } = await openApp({ now: new Date('2026-09-26T23:45:00-07:00') });
  try {
    await highlight(page, 'Kat');
    await toTop(page, door);
    const first = await tapAndLook(page, door, { pulse: 'none' });
    assert.equal(first.toast, 'Nothing of Kat’s is on right now — here’s what is.');
    await page.evaluate(() => { document.getElementById('toast-root').textContent = ''; });
    const second = await tapAndLook(page, door, { pulse: 'none' });
    assert.ok(second.y > first.y + 100, `tap two goes on down through what IS on: ${first.y} → ${second.y}`);
    assert.equal(second.toast, '', 'the line is said once, not on every tap');
    assert.deepEqual([...first.pulsed, ...second.pulsed], [], 'and no stranger’s card pulses, ever');
  } finally { await ctx.close(); }
});

// The phone walk (2026-09-24): Sat 7:00 PM, nobody highlighted, the afters not
// yet open — the now line is the only stop. Tap 1 landed it; tap 2 neither
// moved (3072 → 3072) nor pulsed, because a line never pulsed: a dead button,
// on every daytime grid. A tap that moves nothing now pulses the line and its
// time label on the rail — and under Reduce Motion, nothing moves at all.
test('390, Sat 7 PM, the line the only stop: a repeat tap that moves nothing pulses the line and its time label', { skip }, async () => {
  // The festival's clock alone: Folsom folds, since Saturday's daytime
  // parties (DREAM HOUSE to 8 PM at The Stud, Daddy Day Care at SF Eagle —
  // v94's full Folsom) are really on at 7 PM and would be a second stop.
  const { ctx, page, door } = await openApp({ now: new Date('2026-09-26T19:00:00-07:00'), fold: ['Folsom'] });
  try {
    await toTop(page, door);
    const first = await tapAndLook(page, door);
    assert.ok(first.lineInView, 'tap 1 lands the line');
    await page.evaluate(() => { window.__linePulses = []; });
    const second = await tapAndLook(page, door);
    assert.equal(second.y, first.y, 'tap 2 has nowhere to go: the page stays');
    assert.equal(second.pulsed.length, 0, 'no card pulses — nothing is anyone’s');
    const lines = await page.evaluate(() => window.__linePulses);
    assert.ok(lines.includes('now-line') && lines.includes('now-label'), `but the line and its time label do: ${JSON.stringify(lines)}`);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => { window.__linePulses = []; });
    await tapAndLook(page, door, { pulse: 'none' });
    assert.deepEqual(await page.evaluate(() => window.__linePulses), [], 'Reduce Motion: no pulse at all');
  } finally { await ctx.close(); }
});

// Codex (2026-09-24): a one-stop cycle parked at a stale time. 320x568, the
// festival's room only: a tap at 3 PM, a tap at 7 PM with the page untouched.
// The page was still where NOW left it, so the repeat tap kept the old landing
// while the line had walked four hours down the grid, under the dock. The
// repeat tap stays only while its landing still shows the stop.
test('320x568, the festival’s room only: a tap at 3 PM, the clock to 7 PM, a tap — the line comes back into view', { skip }, async () => {
  // The festival's room only: Folsom folds too, since Big Muscle (Sat 1-7 PM,
  // added 2026-09-25) is a live Folsom card at 3 PM.
  const { ctx, page, door } = await openApp({ width: 320, height: 568, now: new Date('2026-09-26T15:00:00-07:00'), fold: ['Afters', 'Folsom'] });
  try {
    await toTop(page, door);
    const first = await tapAndLook(page, door);
    assert.ok(first.lineInView, `3 PM: the line in view (${first.line})`);
    await page.clock.setFixedTime(new Date('2026-09-26T19:00:00-07:00'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // the app's ticker, now
    await sleep(300);
    const moved = await view(page, null);
    assert.equal(Math.round(await page.evaluate(() => scrollY)), first.y, 'nobody touched the page');
    assert.ok(moved.line.top > moved.dockTop, `the clock walked the line under the dock: ${JSON.stringify(moved)}`);
    const second = await tapAndLook(page, door);
    const v = await view(page, null);
    assert.ok(second.y > first.y + 100, `the tap moved the page down to it: ${first.y} → ${second.y}`);
    assert.ok(v.line.top > v.stripBottom && v.line.top < v.dockTop, `7 PM: the line back in view, under the strip and above the dock: ${JSON.stringify(v)}`);
  } finally { await ctx.close(); }
});

// Codex (2026-09-24): a repaint mid-glide that CHANGES the answer. Ross
// highlighted, NOW gliding to Milli Meng — and the poll brings Ross's un-pick
// of it. The repaint dims the fresh card; the pulse found it by name and
// pulsed it anyway, "Ross is here" on a card he had just left. What pulses is
// decided again when the glide lands.
test('390: Ross drops the pick NOW is gliding to — the dimmed card does not pulse', { skip }, async () => {
  const { ctx, page, doc, door } = await openApp();
  try {
    await highlight(page, 'Ross', QUIET_1030);
    await toTop(page, door);
    await page.evaluate(() => { window.__pulses = []; });
    doc.festivals['portola-2026'].selections['Milli Meng'] = { Ross: 0 }; // on the server, not yet here
    // The poll lands as the glide starts: the first scroll event of the glide asks for it.
    await page.evaluate(() => {
      window.__pulled = null;
      addEventListener('scroll', () => {
        import('/js/sync.js').then((s) => s.pollSync()).then(() => {
          const c = [...document.querySelectorAll('#wall-root .room[data-room="Afters"] .card')].find((x) => x.dataset.artist === 'Milli Meng');
          window.__pulled = { y: scrollY, dim: !!c && c.classList.contains('dim'), pulsesSoFar: window.__pulses.length };
        });
      }, { once: true });
    });
    await nowInView(page, door);
    await page.locator(`#${door}-now`).click();
    for (let t = 0; t < 30 && !(await page.evaluate(() => window.__pulled)); t++) await sleep(50);
    await settled(page);
    await sleep(900);
    const r = await page.evaluate(() => ({ pulled: window.__pulled, y: scrollY, pulses: window.__pulses.map((c) => ({ artist: c.dataset.artist, dim: c.classList.contains('dim') })) }));
    assert.ok(r.pulled && r.pulled.dim, `the un-pick arrived and the fresh card is dimmed: ${JSON.stringify(r)}`);
    assert.ok(r.pulled.pulsesSoFar === 0 && Math.abs(r.pulled.y - r.y) > 50, `and it arrived mid-glide, before any pulse: ${JSON.stringify(r)}`);
    assert.ok(!r.pulses.some((p) => p.artist === 'Milli Meng'), `the card Ross left does not pulse: ${JSON.stringify(r.pulses)}`);
    assert.ok(r.pulses.every((p) => !p.dim), `nothing dimmed pulses: ${JSON.stringify(r.pulses)}`);
  } finally { await ctx.close(); }
});

// Codex (2026-09-24): after a repaint, a sideways hand scroll stopped
// restarting the cycle — the cycle held the scroller node, a repaint replaced
// it, and the detached node read as "unchanged" forever. The cycle names the
// grid by its day now. Dee at 7 PM: Despacio (the must, the last column) and
// DJ Shadow (Crane Stage), three columns apart.
test('390, Dee at 7 PM (with Nhu, nothing on): a repaint keeps the cycle; after one, a sideways hand scroll makes the next tap fresh', { skip }, async () => {
  const { ctx, page, doc, door } = await openApp({ now: new Date('2026-09-26T19:00:00-07:00') });
  try {
    await highlight(page, 'Dee', QUIET_7PM);
    await toTop(page, door);
    const grid = () => page.evaluate(() => { const s = document.querySelector('#wall-root .now-line').closest('.times-scroll'); s.dataset.probe = s.dataset.probe || String(Math.random()); return s.dataset.probe; });
    const repaint = async (level) => {
      const before = await grid();
      doc.festivals['portola-2026'].selections.Prospa = { Nhu: 2, Kat: level }; // someone else's pick: nothing of Dee's moves
      await pull(page);
      await sleep(300);
      assert.notEqual(await grid(), before, 'the repaint replaced the grid’s scroller');
    };
    const t1 = await tapAndLook(page, door);
    assert.deepEqual(t1.pulsed.map((c) => c.artist), ['Despacio'], 'the must first');
    await repaint(4);
    assert.equal(Math.round(await page.evaluate(() => document.querySelector('#wall-root .now-line').closest('.times-scroll').scrollLeft)), t1.sl, 'the repaint put the grid back where NOW slid it');
    const t2 = await tapAndLook(page, door);
    assert.deepEqual(t2.pulsed.map((c) => c.artist), ['DJ Shadow'], 'a page nobody moved keeps its cycle through a repaint: on to the next stop');
    const t3 = await tapAndLook(page, door);
    assert.deepEqual(t3.pulsed.map((c) => c.artist), ['Despacio'], 'and wraps');
    await repaint(3);
    // The hand swipes the new grid back toward DJ Shadow's column — on the
    // grid itself, just under the line (the pinned stage strip above it is a
    // follower that never scrolls), and between cards: a mouse resting on a
    // card grows its zoom after the hover intent (card-facts ZOOM_IN_MS), and
    // on a busy runner the wheel came after it and scrolled the zoom, not the
    // grid (2026-12-20).
    const box = await page.evaluate(() => {
      const line = document.querySelector('#wall-root .now-line');
      const sc = line.closest('.times-scroll');
      const r = sc.getBoundingClientRect();
      const top = line.getBoundingClientRect().top + 12;
      for (let y = top; y < Math.min(innerHeight - 60, top + 240); y += 8) {
        for (let x = r.left + 4; x < Math.min(innerWidth, r.right) - 4; x += 6) {
          const hit = document.elementFromPoint(x, y);
          if (hit && sc.contains(hit) && !hit.closest('.card')) return { x, y };
        }
      }
      return null;
    });
    assert.ok(box, 'a spot on the grid under the line that is not a card');
    const gridLeft = () => page.evaluate(() => document.querySelector('#wall-root .now-line').closest('.times-scroll').scrollLeft);
    const before = await gridLeft();
    await page.mouse.move(box.x, box.y);
    await page.mouse.wheel(-(t3.sl - t2.sl), 0);
    // `wheel` resolves when the event is sent, not when its scroll lands:
    // wait for the grid to move from where it stood, then for it to rest. A
    // wheel that never lands still fails below.
    await page.waitForFunction((from) => Math.abs(document.querySelector('#wall-root .now-line').closest('.times-scroll').scrollLeft - from) > 1, before, { timeout: 4000, polling: 50 }).catch(() => {});
    await settled(page);
    const swiped = Math.round(await gridLeft());
    assert.ok(Math.abs(swiped - t3.sl) > 100, `the hand moved the grid: ${t3.sl} → ${swiped}`);
    const t4 = await tapAndLook(page, door);
    assert.deepEqual(t4.pulsed.map((c) => c.artist), ['Despacio'], `a fresh "take me to now": the best answer again, not the next stop (${JSON.stringify(t4)})`);
    assert.ok(Math.abs(t4.sl - t1.sl) <= 2, `the grid slid back to it: ${t4.sl} (first ${t1.sl})`);
  } finally { await ctx.close(); }
});

// Codex (2026-09-24): NOW announced nothing — the page moved under a screen
// reader in silence. A polite status region, there from the first paint and
// visually hidden, says where each tap landed (the quiet line first, when
// there is one); focus stays on NOW, and the visible toast is unchanged.
// Every text the region is given, in order (a live region speaks on change).
const listen = (page) => page.evaluate(() => {
  window.__said = [];
  const region = document.getElementById('now-status');
  new MutationObserver(() => { if (region.textContent) window.__said.push(region.textContent); })
    .observe(region, { childList: true, characterData: true, subtree: true });
});
const saidAfter = async (page, n) => {
  for (let t = 0; t < 30 && (await page.evaluate(() => window.__said.length)) < n; t++) await sleep(50);
  return page.evaluate(() => window.__said);
};
test('390: NOW says where it landed in a polite status region — the quiet line first; focus stays on NOW', { skip }, async () => {
  const { ctx, page, door } = await openApp({ now: new Date('2026-09-26T23:45:00-07:00') });
  try {
    const region = await page.evaluate(() => {
      const el = document.getElementById('now-status');
      const r = el && el.getBoundingClientRect();
      return el && { role: el.getAttribute('role'), live: el.getAttribute('aria-live'), atomic: el.getAttribute('aria-atomic'), w: r.width, h: r.height, text: el.textContent };
    });
    assert.deepEqual(region && { role: region.role, live: region.live, atomic: region.atomic, text: region.text }, { role: 'status', live: 'polite', atomic: 'true', text: '' }, 'there from the first paint, polite, empty');
    assert.ok(region.w <= 1 && region.h <= 1, `and visually hidden: ${JSON.stringify(region)}`);
    await highlight(page, 'Kat');
    await toTop(page, door);
    await listen(page);
    const first = await tapAndLook(page, door, { pulse: 'none' });
    const [said1] = await saidAfter(page, 1);
    assert.ok(said1 && said1.startsWith(`${first.toast} Playing now: `), `the quiet line, then what is on: ${JSON.stringify(said1)} (toast ${JSON.stringify(first.toast)})`);
    assert.match(said1, / 1 of \d+\.$/, 'and which stop');
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), `${door}-now`, 'focus stays on NOW');
    await tapAndLook(page, door, { pulse: 'none' });
    const said2 = (await saidAfter(page, 2))[1];
    assert.ok(said2 && said2.startsWith('Playing now: ') && / 2 of \d+\.$/.test(said2), `tap two: the next stop, the quiet line not again: ${JSON.stringify(said2)}`);
  } finally { await ctx.close(); }
});

test('390, Sat 7 PM, one stop: a repeat tap is said again, not swallowed as unchanged text', { skip }, async () => {
  // One stop needs the festival's clock alone: Folsom's daytime parties are
  // on at 7 PM (v94's full Folsom), so it folds.
  const { ctx, page, door } = await openApp({ now: new Date('2026-09-26T19:00:00-07:00'), fold: ['Folsom'] });
  try {
    await toTop(page, door);
    await listen(page);
    await tapAndLook(page, door);
    await tapAndLook(page, door);
    const said = await saidAfter(page, 2);
    assert.equal(said.length, 2, `said twice: ${JSON.stringify(said)}`);
    assert.equal(said[0], said[1], 'the same words — the region was emptied between, so it speaks again');
    assert.match(said[0], /^Now, 7:00 PM\. Playing now: .+\.$/, said[0]);
  } finally { await ctx.close(); }
});

test('Reduce Motion: NOW lands at once and nothing pulses; the live dot is still', { skip }, async () => {
  const { ctx, page, door } = await openApp();
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await highlight(page, 'Ross', QUIET_1030);
    await toTop(page, door);
    await nowInView(page, door);
    await page.locator(`#${door}-now`).click();
    await sleep(60);
    const r = await page.evaluate((d) => {
      const c = [...document.querySelectorAll('#wall-root .room[data-room="Afters"] .card')].find((x) => x.dataset.artist === 'Milli Meng');
      const b = c.getBoundingClientRect();
      const dot = getComputedStyle(document.querySelector(`#${d}-now .live`));
      return { y: scrollY, top: b.top, bottom: b.bottom, dockTop: document.getElementById('dock').getBoundingClientRect().top,
        pulsing: window.__pulsing(c), dotAnimation: dot.animationName };
    }, door);
    assert.ok(r.y > 0 && r.top >= 0 && r.bottom <= r.dockTop, `landed already, no glide: ${JSON.stringify(r)}`);
    assert.equal(r.pulsing, false, 'no pulse');
    assert.equal(r.dotAnimation, 'none', 'the dot does not breathe');
  } finally { await ctx.close(); }
});

// v90's dock squeezed the fest name to an ellipsis where the days needed the
// room (ACL's long name at 305). D1 retired the squeeze and NOW's dot: the
// fest name never gives way. On a row too narrow for SAT 3 and NOW together
// the day you are in stays whole and NOW waits past the edge — whole or not
// shown, never a sliver — and when nothing is live NOW is hidden where it
// always is, first in the row (v103).
test('ACL at 305: the fest name never gives way; the day you are in stays whole, NOW past the edge not a sliver; NOW hidden in its place when nothing is live', { skip }, async () => {
  const { ctx, page } = await openApp({ fest: 'acl-2026', width: 305, height: 640, now: new Date('2026-10-03T20:00:00-05:00') });
  // Poll (from here, in real time) until the state reads as asserted, or 5 s.
  const until = async (read, ok) => { let v = await read(); for (let t = 0; t < 50 && !ok(v); t++) { await sleep(100); v = await read(); } return v; };
  try {
    const state = () => page.evaluate(() => {
      const f = document.getElementById('dock-fest-name');
      const row = document.getElementById('dock-days');
      const now = document.getElementById('dock-now');
      const r = row.getBoundingClientRect();
      const seen = (el) => { const b = el.getBoundingClientRect(); return Math.max(0, Math.min(b.right, r.right) - Math.max(b.left, r.left)); };
      const on = row.querySelector('.day-tab.active');
      return {
        now: !now.hidden, inRow: now.parentElement === row, nowSeen: now.hidden ? 0 : Math.round(seen(now)), nowW: Math.round(now.getBoundingClientRect().width),
        activeWhole: !!on && seen(on) >= on.getBoundingClientRect().width - 1, active: on && on.dataset.day,
        squeezed: document.getElementById('dock').classList.contains('squeezed'), cut: f.scrollWidth > f.clientWidth + 1,
      };
    });
    await restedOn(page, 'Saturday|W1');
    const live = await until(state, (v) => v.now && v.active === 'Saturday|W1');
    assert.ok(live.now && live.inRow, `live: NOW is in the row: ${JSON.stringify(live)}`);
    assert.ok(live.activeWhole, `the day you are in is whole: ${JSON.stringify(live)}`);
    assert.ok(live.nowSeen <= 6 || live.nowSeen >= live.nowW - 1, `NOW whole or past the edge, never a sliver: ${JSON.stringify(live)}`);
    assert.equal(live.cut, false, 'the fest name is whole');
    assert.equal(live.squeezed, false, 'and there is no squeeze');
    // Next morning, nothing on; the app re-reads the clock when the page is
    // shown again (the minute ticker's other door).
    await page.clock.setFixedTime(new Date('2026-10-04T09:00:00-05:00'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const after = await until(state, (v) => !v.now); // NOW's quick exit
    assert.equal(after.now, false, 'NOW gone');
    assert.equal(after.inRow, true, 'still the row\'s first item, only hidden');
    assert.equal(after.cut, false, 'the name whole');
  } finally { await ctx.close(); }
});

test('outside the live window there is no NOW (Saturday 9 AM)', { skip }, async () => {
  const { ctx, page, door } = await openApp({ now: SAT_9AM });
  try {
    const shown = await page.evaluate((d) => { const n = document.getElementById(`${d}-now`); return !n.hidden && n.getBoundingClientRect().width > 0; }, door);
    assert.equal(shown, false);
  } finally { await ctx.close(); }
});

// Past the festival clock's 5 AM rollover a night is not over (Sol's review of
// v94, 2026-09-26): Saturday's after-hours run to their own printed ends —
// PERVERT XXL to 6 AM, Aftershock to 10 AM Sunday. At 5:30 AM Sunday NOW is
// there, and a real tap lands on and pulses them, under Saturday. Before the
// fix their rings went out at 5:00 on the dot and NOW left with them.
test('390, Sunday 5:30 AM: Saturday\'s after-hours are still on — NOW is there and a tap lands on them, under Saturday', { skip }, async () => {
  const { ctx, page, door } = await openApp({ now: new Date('2026-09-27T05:30:00-07:00') });
  try {
    const shown = await page.evaluate((d) => { const n = document.getElementById(`${d}-now`); return !n.hidden && n.getBoundingClientRect().width > 0; }, door);
    assert.equal(shown, true, 'NOW is there: parties are open');
    const rings = await page.evaluate(() => [...document.querySelectorAll('#wall-root .card.now')].map((c) => `${c.dataset.artist}@${c.closest('.day-block').dataset.day}`));
    assert.deepEqual(rings.sort(), ['Aftershock@Saturday', 'PERVERT XXL@Saturday'], `exactly the two running past 5 AM: ${rings}`);
    await toTop(page, door);
    const t = await tapAndLook(page, door);
    assert.ok(t.pulsed.length > 0, `the tap lands on them and pulses: ${JSON.stringify(t)}`);
    for (const c of t.pulsed) assert.ok(c.now && c.inView && ['Aftershock', 'PERVERT XXL'].includes(c.artist), `${c.artist}: live and in view`);
  } finally { await ctx.close(); }
});

test('320: the dock is you · the day row with NOW first in it · the fest name — nothing overlapping', { skip }, async () => {
  const { ctx, page } = await openApp({ width: 320, height: 640 });
  try {
    await restedOn(page, 'Saturday');
    const r = await page.evaluate(() => {
      const box = (id) => document.getElementById(id).getBoundingClientRect();
      const now = box('dock-now'), days = box('dock-days'), fest = box('dock-fest-link'), you = box('dock-you');
      return { now: [now.left, now.right], days: [days.left, days.right], fest: [fest.left, fest.right], you: [you.left, you.right], width: innerWidth,
        first: document.getElementById('dock-days').firstElementChild === document.getElementById('dock-now') };
    });
    assert.ok(r.you[1] <= r.days[0] && r.days[1] <= r.fest[0], `in a row, no overlap: ${JSON.stringify(r)}`);
    assert.ok(r.first, 'NOW is the row\'s first item');
    // A Saturday at 320: the row holds SAT and not NOW beside it, so NOW rests
    // past the row's left edge, inside its scroller — never over the avatar.
    const whole = r.now[0] >= r.days[0] - 0.5 && r.now[1] <= r.days[1] + 0.5;
    assert.ok(whole || r.now[1] <= r.days[0] + 6, `NOW whole in the row, or past its left edge: ${JSON.stringify(r)}`);
    assert.ok(r.fest[1] <= r.width, 'nothing off the right edge');
  } finally { await ctx.close(); }
});

// The dock's day row with NOW first in it (v103 — Kevin, 2026-09-26: "move
// the now to the far left in the day bar — just not pinned over everything —
// don't have it move between days"). Where the row rests is wall.js
// restingLeft (its numbers are tests/day-row.test.mjs); this is the same rule
// fed by a real engine's widths: the day you are in whole; NOW whole wherever
// the row can hold it and the day you are in together; no tab at an edge
// shows as a sliver (a hint of <= 6px, or all but <= 6px); and the fest name
// never gives way — v90's dot and its squeeze are gone. ACL is measured on
// Saturday Oct 3, a day in the middle of its seven tabs.
const dockRow = (page) => page.evaluate(() => {
  const row = document.getElementById('dock-days');
  const r = row.getBoundingClientRect();
  const tabs = [...row.children].filter((t) => !t.hidden).map((t) => {
    const b = t.getBoundingClientRect();
    const seen = Math.max(0, Math.min(b.right, r.right) - Math.max(b.left, r.left));
    return { name: t.classList.contains('now-tab') ? 'NOW' : t.textContent, active: t.classList.contains('active'), w: b.width, seen, x: t.offsetLeft };
  });
  const f = document.getElementById('dock-fest-name');
  return {
    tabs, rowW: Math.round(r.width), scrollLeft: row.scrollLeft,
    festCut: f.scrollWidth > f.clientWidth + 1, festRight: document.getElementById('dock-fest-wrap').getBoundingClientRect().right, innerWidth,
    squeezed: document.getElementById('dock').classList.contains('squeezed'),
    compact: document.getElementById('dock-now').classList.contains('compact'),
  };
});
const ACL_SAT = new Date('2026-10-03T20:00:00-05:00');
const LINUX = process.platform === 'linux'; // CI: Inter draws wider there (AGENTS.md, the two bottom corners)
// `shows`: what this engine shows at that width, as Kevin's frames name it
// (null: only the contract — the glyphs decide, as they do on Linux).
for (const [fest, width, height, now, shows] of [
  ['portola-2026', 430, 932, SAT_1030, ['NOW', 'THU', 'FRI', 'SAT', 'SUN']], // a row that nearly fits, fits: its gaps tighten
  // NOW to SAT is wider than the row from here down: the day you are in
  // wins, and the row rests on whole days with NOW past its left edge.
  ['portola-2026', 390, 844, SAT_1030, ['THU', 'FRI', 'SAT', 'SUN']],
  ['portola-2026', 375, 667, SAT_1030, ['THU', 'FRI', 'SAT']],
  ['portola-2026', 320, 640, SAT_1030, ['FRI', 'SAT', 'SUN']],
  // ACL's frames went with its long name (ACL MUSIC FESTIVAL → ACL,
  // 2026-10-03): the row is wider at every width now, and where it rests is
  // the contract alone until a Mac re-measures them (Linux cannot stand in:
  // narrowing its glyphs by the 0.7px misses Portola's frames at 390 and 375).
  ['acl-2026', 430, 932, ACL_SAT, null],
  ['acl-2026', 390, 844, ACL_SAT, null],
  ['acl-2026', 375, 667, ACL_SAT, null],
  ['acl-2026', 320, 640, ACL_SAT, null],
]) for (const wide of LINUX ? [null] : [null, '0.7px']) {
  // Each case twice: as this engine draws, and with every dock glyph 0.7px
  // wider — which reproduces CI's Linux rows to the pixel. With wider glyphs
  // only the contract is asserted: which tabs fit is the engine's. On Linux
  // itself (CI) the engine already draws that wide, so each case runs once,
  // as drawn, on the contract alone — Kevin's frames name what macOS and a
  // phone show, and widening Linux again drew rows no device does (v96 CI:
  // ACL at 320, its day cut by a pixel).
  const exact = wide || LINUX ? null : shows;
  test(`${fest} at ${width}${wide ? ', glyphs wider (as Linux draws them)' : ''}: ${exact ? exact.join(' ') : 'the row\'s contract'}, the day you are in whole, no sliver, the fest name whole`, { skip }, async () => {
    const { ctx, page } = await openApp({ fest, width, height, now, wide });
    try {
      // The day-of open lands, the scrollspy lights today, the row rests:
      // wait for today to be lit and the row to be still (polled from here,
      // in real time — the page's own timers run on the pinned clock).
      await restedOn(page, fest === 'acl-2026' ? 'Saturday|W1' : 'Saturday');
      const f = await dockRow(page);
      const said = JSON.stringify(f.tabs.map((t) => `${t.name}${t.active ? '*' : ''}:${Math.round(t.seen)}/${Math.round(t.w)}`));
      const on = f.tabs.find((t) => t.active);
      const now = f.tabs.find((t) => t.name === 'NOW');
      assert.ok(now, 'something is live, so NOW is in the row');
      assert.ok(on && on.seen >= on.w - 1, `the day you are in is whole: ${said}`);
      assert.equal(f.tabs.indexOf(now), 0, `NOW is the row's first item: ${said}`);
      const span = on.x + on.w - now.x; // NOW, every day up to the one you are in, and the gaps
      if (f.rowW >= span + 2) assert.ok(now.seen >= now.w - 1, `the row can hold NOW and the day you are in together, so NOW is whole: ${said}`);
      // A pixel over the rule's 6px: it reasons in whole pixels, a real
      // engine draws fractions.
      for (const t of f.tabs) assert.ok(t.seen <= 7 || t.seen >= t.w - 7 || t === now, `${t.name} is not a sliver at an edge: ${said}`);
      if (now.seen < now.w - 1) assert.ok(now.seen <= 7, `NOW whole, or past the edge — never a sliver: ${said}`);
      if (exact) {
        const whole = f.tabs.filter((t) => t.seen >= t.w - 7).map((t) => t.name);
        assert.deepEqual(whole, exact, `the row shows ${exact.join(' ')}: ${said}`);
      }
      assert.equal(f.festCut, false, 'the fest name never gives way');
      assert.equal(f.squeezed, false, 'no squeeze');
      assert.equal(f.compact, false, 'no dot');
      assert.ok(f.festRight <= f.innerWidth + 0.5, 'and it stays on screen');
    } finally { await ctx.close(); }
  });
}

// The air between the tabs gives where a resting row would leave a sliver
// (wall.js restingGap, v112): at 375 ACL's Saturday rests on a tighter row
// than its Sunday (this engine: SUN 4 came in whole; CI's Linux: it went
// out), so the day change moves the gap — and a tab never jumps for it. Each
// tab that moved starts its slide where it was (its layout's move undone
// by a transform) and ends where it is laid out now; the glide's scroll is
// the row's own. Proven from the slide itself, not by counting frames
// (WebKit on Linux paints animations in coarse steps — AGENTS.md).
test('ACL at 375: a day change that moves the air between the tabs slides them there — no tab jumps', { skip }, async () => {
  const { ctx, page } = await openApp({ fest: 'acl-2026', width: 375, height: 667, now: ACL_SAT });
  try {
    await restedOn(page, 'Saturday|W1');
    const before = await page.evaluate(() => {
      window.__gapSlides = [];
      const orig = Element.prototype.animate;
      Element.prototype.animate = function animate(...args) {
        const a = orig.apply(this, args);
        queueMicrotask(() => { if (a.id === 'day-row-gap') window.__gapSlides.push({ el: this, a, at: this.offsetLeft }); });
        return a;
      };
      const row = document.getElementById('dock-days');
      return { gap: getComputedStyle(row).columnGap, lefts: [...row.children].filter((t) => !t.hidden).map((t) => t.offsetLeft) };
    });
    await page.locator('#dock-days .day-tab[data-day="Sunday|W1"]').tap();
    await restedOn(page, 'Sunday|W1');
    const r = await page.evaluate((was) => {
      const row = document.getElementById('dock-days');
      const tabs = [...row.children].filter((t) => !t.hidden);
      const slides = window.__gapSlides.map(({ el, a, at }) => {
        const m = /translateX\((-?[\d.]+)px\)/.exec(a.effect.getKeyframes()[0].transform || '');
        return { i: tabs.indexOf(el), dx: m ? Number(m[1]) : NaN, at, end: a.effect.getKeyframes().at(-1).transform, ms: a.effect.getTiming().duration };
      });
      return { gap: getComputedStyle(row).columnGap, lefts: tabs.map((t) => t.offsetLeft), slides, was };
    }, before);
    const said = JSON.stringify(r);
    assert.notEqual(r.gap, before.gap, `the gap moved between Saturday and Sunday (else this checks nothing): ${said}`);
    const moved = r.lefts.map((x, i) => [i, before.lefts[i] - x]).filter(([, d]) => Math.abs(d) >= 1);
    assert.ok(moved.length, `tabs moved: ${said}`);
    for (const [i, d] of moved) {
      const sl = r.slides.filter((x) => x.i === i);
      assert.equal(sl.length, 1, `tab ${i} moved ${d}px and slid there, once: ${said}`);
      // Within a pixel and a half: layout offsets are whole pixels before and
      // after the move (each rounds its fraction of a 19.5px gap), and the
      // day lit before the row rests (SUN 4 takes the active look) is the app's
      // snapshot, not this one.
      assert.ok(Math.abs(sl[0].dx - d) <= 1.5, `tab ${i}'s slide starts where it was (${sl[0].dx} for ${d}): ${said}`);
      assert.equal(sl[0].end, 'none', 'and ends where it is laid out');
      assert.ok(sl[0].ms > 0 && sl[0].ms <= 400, 'a quick slide');
    }
  } finally { await ctx.close(); }
});

// …and a day change whose new gap leaves the row a shorter scroll range than
// where it stood (the review of the v115 head): the browser clamps the
// scroll at once — on the base gap's transient layout too — and a FLIP that
// undid only the layout's move let every tab jump the clamp, 8 to 47px in
// one frame, before the glide set off. Each tab starts its slide where it
// was last drawn: read the moment the rest begins (its first act takes the
// gap off) and again once the rest has been set going, before any frame.
const glideFrom = async (page, fromTab, toTab) => {
  // A tab by its words as the row draws them ("SUN11": the day and its date in two spans).
  const tab = async (name) => {
    const i = await page.evaluate((n) => [...document.getElementById('dock-days').children].filter((t) => !t.hidden)
      .findIndex((t) => t.textContent.replace(/\s+/g, '') === n), name);
    assert.ok(i >= 0, `the row has ${name}`);
    return page.locator('#dock-days > :not([hidden])').nth(i);
  };
  await (await tab(fromTab)).tap();
  await sleep(900);
  await page.evaluate(() => {
    const row = document.getElementById('dock-days');
    const lefts = () => [...row.children].filter((t) => !t.hidden).map((t) => t.getBoundingClientRect().left);
    window.__glides = [];
    let before = null;
    const rp = CSSStyleDeclaration.prototype.removeProperty;
    CSSStyleDeclaration.prototype.removeProperty = function removeProperty(name) {
      if (name === '--gap' && this === row.style && !before) before = { lefts: lefts(), scroll: row.scrollLeft };
      return rp.call(this, name);
    };
    const st = Element.prototype.scrollTo;
    Element.prototype.scrollTo = function scrollTo(...args) {
      const smooth = this === row && args[0] && args[0].behavior === 'smooth';
      const out = st.apply(this, args);
      if (smooth && before) {
        const b = before;
        before = null;
        queueMicrotask(() => window.__glides.push({ before: b.lefts, after: lefts(), scroll: [b.scroll, row.scrollLeft], gap: getComputedStyle(row).columnGap }));
      } else if (this === row) before = null;
      return out;
    };
  });
  await (await tab(toTab)).tap();
  await sleep(900);
  return page.evaluate(() => window.__glides);
};
for (const [width, height, from, to] of [[320, 640, 'SUN11', 'LATE'], [375, 667, 'LATE', 'SAT10']]) {
  test(`ACL at ${width}: ${from} → ${to}, a glide onto a shorter scroll range — every tab starts from where it was drawn`, { skip }, async () => {
    const { ctx, page } = await openApp({ fest: 'acl-2026', width, height, now: ACL_SAT });
    try {
      await restedOn(page, 'Saturday|W1');
      const glides = await glideFrom(page, from, to);
      assert.ok(glides.length >= 1, `the row glided: ${JSON.stringify(glides)}`);
      for (const g of glides) {
        const worst = Math.max(...g.after.map((x, i) => Math.abs(x - g.before[i])));
        assert.ok(worst <= 1, `no tab jumps as the glide sets off (worst ${worst.toFixed(1)}px): ${JSON.stringify(g)}`);
      }
    } finally { await ctx.close(); }
  });
}

// The 44px floor, for NOW in the row (review, 2026-09-25): the day row
// scrolls sideways, and a scroller clips hit-testing too, so the tabs'
// borrowed 14px above and below were cut at the row's edge and NOW answered
// a finger only on its text. A finger 12px off the text's middle, above or
// below, is NOW's (and the day tab's) — in Chromium and WebKit.
// (A Friday evening: NOW rests whole at the row's start there, beside FRI.)
for (const [engine, name] of [[browser, ''], [webkit, 'WebKit ']]) {
  const skip = engine === webkit ? skipWebkit : browser ? false : NO_BROWSER;
  test(`${name}390: NOW and the day tabs take a finger 12px above and below their words — the row does not clip their reach`, { skip }, async () => {
    const { ctx, page } = await openApp({ engine, now: FRI_8PM });
    try {
      await restedOn(page, 'Friday');
      const r = await page.evaluate(() => {
        const at = (el, dy) => { const b = el.getBoundingClientRect(); const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2 + dy); return !!hit && el.contains(hit); };
        const now = document.getElementById('dock-now');
        const sat = document.querySelector('#dock-days .day-tab.active');
        const row = document.getElementById('dock-days');
        return { now: [at(now, -12), at(now, 12)], sat: [at(sat, -12), at(sat, 12)], scrollsY: row.scrollHeight - row.clientHeight };
      });
      assert.deepEqual(r.now, [true, true], `NOW: ${JSON.stringify(r)}`);
      assert.deepEqual(r.sat, [true, true], `SAT: ${JSON.stringify(r)}`);
      assert.equal(r.scrollsY, 0, 'and the row never scrolls up and down');
    } finally { await ctx.close(); }
  });
}

// Where the row cannot hold NOW beside the day you are in (390, a Portola
// Saturday), NOW rests just past the row's left edge — it scrolls with the
// days, it is not pinned over them (v103). A finger's swipe on the row brings
// it into view whole, where it always is, and a tap on it lands. Real input:
// CDP touches, the drag ending with the finger still (a flick's fling eats the
// next tap on Linux — AGENTS.md).
test('390, Saturday: NOW rests past the row\'s left edge; a finger\'s swipe brings it whole, and a tap on it lands on what is playing', { skip }, async () => {
  const { ctx, page } = await openApp();
  try {
    await restedOn(page, 'Saturday');
    const read = () => page.evaluate(() => {
      const row = document.getElementById('dock-days');
      const now = document.getElementById('dock-now');
      const r = row.getBoundingClientRect();
      const b = now.getBoundingClientRect();
      return { seen: Math.max(0, Math.min(b.right, r.right) - Math.max(b.left, r.left)), w: b.width, left: row.scrollLeft, y: r.top + r.height / 2, x: r.left, scrollY };
    });
    const at = await read();
    assert.ok(at.seen <= 6, `at rest NOW is past the edge, not a sliver: ${JSON.stringify(at)}`);
    await toTop(page);
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const x0 = at.x + 30;
    await touch('touchStart', [{ x: x0, y: at.y }]);
    for (let i = 1; i <= 12; i++) { await sleep(16); await touch('touchMove', [{ x: x0 + (140 * i) / 12, y: at.y }]); }
    await sleep(120); // the finger stops before it lifts: no fling
    await touch('touchEnd', []);
    await sleep(500);
    const swiped = await read();
    assert.ok(swiped.seen >= swiped.w - 1, `the swipe brought NOW into view whole: ${JSON.stringify(swiped)}`);
    const b = await page.locator('#dock-now').boundingBox();
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await sleep(150);
    await settled(page);
    const v = await view(page, null);
    assert.ok(v.line && v.line.top > v.stripBottom && v.line.top < v.dockTop, `the tap landed the now line in view: ${JSON.stringify(v)}`);
  } finally { await ctx.close(); }
});

// NOW arriving and leaving with the clock (v103): it comes in at the row's
// start — the one place it ever is — and the days slide over to make room;
// when nothing is live it leaves and they close up. A Friday evening at 390,
// where the row rests at its start, so the arrival is on screen (on a
// Saturday at 390 NOW arrives past the left edge and nothing visible moves).
// In Chromium, with the motion on: NOW fades in from 6px left and the tabs
// slide from where they were (transforms only); under Reduce Motion there is
// no animation at all.
const FRI_9AM = new Date('2026-09-25T09:00:00-07:00');
for (const reduce of [false, true]) {
  test(`390${reduce ? ', Reduce Motion' : ''}: the clock brings NOW in at the row's start and takes it out again, the days making room`, { skip }, async () => {
    const { ctx, page } = await openApp({ now: FRI_9AM });
    if (reduce) await page.emulateMedia({ reducedMotion: 'reduce' });
    const until = async (read, ok) => { let v = await read(); for (let t = 0; t < 50 && !ok(v); t++) { await sleep(100); v = await read(); } return v; };
    try {
      await page.evaluate(() => {
        window.__rowAnims = [];
        const was = Element.prototype.animate;
        Element.prototype.animate = function (kf, opts) {
          if (this.closest && this.closest('#dock-days')) window.__rowAnims.push([this.classList.contains('now-tab') ? 'NOW' : this.textContent, JSON.stringify(kf)]);
          return was.call(this, kf, opts);
        };
      });
      const before = await dockRow(page);
      assert.equal(before.tabs.some((t) => t.name === 'NOW'), false, '9 AM: nothing live, no NOW');
      await page.clock.setFixedTime(FRI_8PM);
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      const state = () => page.evaluate(() => {
        const now = document.getElementById('dock-now');
        const row = document.getElementById('dock-days');
        return { live: !now.hidden, first: row.firstElementChild === now };
      });
      const live = await until(state, (v) => v.live);
      assert.deepEqual(live, { live: true, first: true }, 'NOW arrives, first in the row');
      await restedOn(page, 'Friday');
      const f = await dockRow(page);
      const whole = f.tabs.filter((t) => t.seen >= t.w - 7).map((t) => t.name);
      // What else fits beside NOW and FRI is the engine's (Linux draws wider).
      if (LINUX) assert.ok(whole[0] === 'NOW' && whole.includes('FRI'), `and the row rests at its start, NOW and FRI whole: ${JSON.stringify(f.tabs)}`);
      else assert.deepEqual(whole, ['NOW', 'THU', 'FRI', 'SAT'], `and the row rests at its start: ${JSON.stringify(f.tabs)}`);
      const arrived = await page.evaluate(() => window.__rowAnims.splice(0));
      if (reduce) assert.deepEqual(arrived, [], 'Reduce Motion: nothing moves, it is just there');
      else {
        assert.ok(arrived.some(([n, kf]) => n === 'NOW' && /"opacity":0/.test(kf) && /translateX\(-6px\)/.test(kf)), `NOW fades in from 6px left: ${JSON.stringify(arrived)}`);
        assert.ok(arrived.some(([n, kf]) => n !== 'NOW' && /translateX/.test(kf)), 'and the days slide over from where they were');
        assert.ok(arrived.every(([, kf]) => !/"(left|width|margin)/.test(kf)), 'transforms and opacity only');
      }
      await page.clock.setFixedTime(new Date('2026-09-28T05:00:00-07:00'));
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      const gone = await until(state, (v) => !v.live);
      assert.deepEqual(gone, { live: false, first: true }, 'nothing live: NOW is hidden, still first in the row');
      await sleep(500);
      const g = await dockRow(page);
      assert.deepEqual(g.tabs.map((t) => t.name), ['THU', 'FRI', 'SAT', 'SUN'], 'the row shows its days again');
      assert.ok(g.tabs.every((t) => t.seen >= t.w - 7), `and at 390 all four are back in view: ${JSON.stringify(g.tabs)}`);
      if (!reduce) {
        const left = await page.evaluate(() => window.__rowAnims.splice(0));
        assert.ok(left.some(([n, kf]) => n === 'NOW' && /"opacity":0/.test(kf)), `NOW fades out: ${JSON.stringify(left)}`);
        assert.ok(left.some(([n, kf]) => n !== 'NOW' && /translateX/.test(kf)), 'and the days close up by sliding, not jumping');
      }
    } finally { await ctx.close(); }
  });
}

// A right-hand afters card on a small phone (review, 2026-09-25). On a phone
// a clocked stack row scrolls sideways by its lead space (v91), and at rest
// its right-hand card runs off the screen by it: at 320, Milli Meng's afters
// card ran to x=344 in a row ending at 306, and NOW landed there with its
// right 38px — the crew corner included — out of sight. NOW now slides the
// row just enough to show the card whole: smoothly, or at once under Reduce
// Motion, like the timetable's own framing; and not at all when it already is.
const AFTERS_ROW = '#wall-root .day-block[data-day="Saturday"] .room[data-room="Afters"] .stack-scroll';
const rowView = (page) => page.evaluate((sel) => {
  const row = document.querySelector(sel);
  const card = [...row.querySelectorAll('.card')].find((c) => c.dataset.artist === 'Milli Meng');
  const r = row.getBoundingClientRect(), c = card.getBoundingClientRect();
  const dockTop = Math.min(innerHeight, ...(document.getElementById('dock').getClientRects().length ? ['dock', 'plan'] : []).map((id) => document.getElementById(id)).filter((n) => n && n.getClientRects().length).map((n) => n.getBoundingClientRect().top).filter((y) => y > 0 && y < innerHeight)); // the dock, or Our plan's peek on it
  return {
    row: { left: r.left, right: r.right, scrollLeft: row.scrollLeft, max: row.scrollWidth - row.clientWidth },
    card: { left: c.left, right: c.right, top: c.top, bottom: c.bottom }, innerWidth, dockTop,
  };
}, AFTERS_ROW);
// Every sideways scroll the app asks of a stack row, as asked.
const watchRows = (page) => page.evaluate(() => {
  window.__rowScrolls = [];
  if (window.__rowWatch) return;
  window.__rowWatch = true;
  const was = Element.prototype.scrollTo;
  Element.prototype.scrollTo = function (...args) {
    if (this.classList && this.classList.contains('stack-scroll')) window.__rowScrolls.push(args[0]);
    return was.apply(this, args);
  };
});
for (const [engine, name] of [[browser, ''], [webkit, 'WebKit ']]) {
  const skip = engine === webkit ? skipWebkit : browser ? false : NO_BROWSER;
  test(`${name}320: Ross highlighted (with Dee, nothing on) — NOW slides SAT AFTERS just enough that his right-hand card is whole inside its row`, { skip }, async () => {
    const { ctx, page, door } = await openApp({ width: 320, height: 568, engine });
    try {
      await highlight(page, 'Ross', QUIET_1030);
      await toTop(page, door);
      const rest = await rowView(page);
      assert.equal(rest.row.scrollLeft, 0, 'the row at rest');
      assert.ok(rest.row.max > 30, `the row scrolls by its lead space (${rest.row.max}px)`);
      assert.ok(rest.card.right > rest.row.right + 30, `at rest his card runs off its row: ${JSON.stringify(rest)}`);
      await watchRows(page);
      await page.evaluate(() => { window.__pulses = []; });
      await tapNow(page, door);
      // Judge the row at rest, after NOW's pulse: it scales the card it lands
      // on (460 ms, twice), and a scaled card widens its row's scroll — 38px
      // at rest, 42 at the pulse's height (Chromium, sampled per frame). The
      // pulse has to have run and finished: "unscaled on this frame" is not
      // "done" — the pulse starts at scale 1 and passes through it between
      // its two beats, and WebKit's scroll width trails the frame (CI on
      // 1d97bde and 116ab8e: "38 of 42", "38 of 41", the card already whole).
      await page.waitForFunction((sel) => {
        const c = [...document.querySelector(sel).querySelectorAll('.card')].find((x) => x.dataset.artist === 'Milli Meng');
        return window.__pulses.some((p) => p.dataset.artist === 'Milli Meng')
          && !window.__pulses.some((p) => window.__pulsing(p)) && !window.__pulsing(c);
      }, AFTERS_ROW, { timeout: 4000, polling: 'raf' });
      const v = await rowView(page);
      assert.ok(v.card.left >= v.row.left - 0.5 && v.card.right <= v.row.right + 0.5, `the card is whole inside its row: ${JSON.stringify(v)}`);
      assert.ok(v.card.right <= v.innerWidth, 'and on the screen');
      assert.ok(Math.abs(v.row.scrollLeft - v.row.max) <= 1, `just enough: the far end of the row (${v.row.scrollLeft} of ${v.row.max}): ${JSON.stringify(v)}`);
      assert.ok(v.card.top >= 0 && v.card.bottom <= v.dockTop, `and in view top to bottom: ${JSON.stringify(v)}`);
      assert.deepEqual(await page.evaluate(() => window.__rowScrolls.map((a) => a.behavior)), ['smooth'], 'one slide, and a glide');
      // Again, already whole: the row is not asked to move.
      await page.mouse.move(4, 4);
      await sleep(900);
      await page.evaluate(() => { window.__rowScrolls = []; });
      await tapNow(page, door);
      assert.deepEqual(await page.evaluate(() => window.__rowScrolls), [], 'a card already whole moves no row');
    } finally { await ctx.close(); }
  });
}

test('320, Reduce Motion: NOW brings the right-hand afters card in at once', { skip }, async () => {
  const { ctx, page, door } = await openApp({ width: 320, height: 568 });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await highlight(page, 'Ross', QUIET_1030);
    await toTop(page, door);
    await watchRows(page);
    await nowInView(page, door);
    await page.locator(`#${door}-now`).click();
    await sleep(60);
    const v = await rowView(page);
    assert.deepEqual(await page.evaluate(() => window.__rowScrolls.map((a) => a.behavior)), ['auto'], 'no glide');
    assert.ok(Math.abs(v.row.scrollLeft - v.row.max) <= 1 && v.card.right <= v.row.right + 0.5, `already whole, one frame after the tap: ${JSON.stringify(v)}`);
  } finally { await ctx.close(); }
});

// ONE NOW under a highlight (Kevin, 2026-09-27): Ross alone, at 10:30 PM,
// is his own day (plan.js rule 10, a bar of one), so his live pick is the
// plan's NOW — the peek on a phone, the corner card on a laptop names it —
// and the NOW tab steps aside: two doors to one moment is one too many. With
// Dee highlighted beside him (nothing on), the plan says nothing now and the
// tab is back, landing on the same card (the cases above). Everyone again:
// the crew never gathers its bar of three, no plan, and the tab stays.
for (const [width, height, touch, engine, name] of [[390, 844, true, browser, ''], [1280, 800, false, browser, ''], [390, 844, true, webkit, 'WebKit ']]) {
  const skip = engine === webkit ? skipWebkit : browser ? false : NO_BROWSER;
  test(`${name}${width}: Ross alone highlighted — his live pick is the plan's NOW, the plan names it, and the NOW tab steps aside; with Dee beside him the tab is back`, { skip }, async () => {
    const { ctx, page, door } = await openApp({ width, height, touch, engine });
    const doors = () => page.evaluate((d) => {
      const tab = document.getElementById(`${d}-now`);
      const plan = document.getElementById('plan');
      const row = plan && !plan.hidden ? plan.querySelector('.plan-row[data-tag="now"]') : null;
      const seen = (el) => !!el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      return { tab: seen(tab), now: seen(row) ? row.getAttribute('aria-label') : null, text: seen(row) ? row.textContent : '' };
    }, door);
    const until = async (ok, what) => {
      let v = await doors();
      for (let t = 0; t < 60 && !ok(v); t++) { await sleep(100); v = await doors(); }
      assert.ok(ok(v), `${what}: ${JSON.stringify(v)}`);
      return v;
    };
    try {
      await restedOn(page, 'Saturday', door);
      await until((v) => v.tab && !v.now, 'nobody highlighted: no plan (the crew never gathers three), and NOW is there');
      await highlight(page, 'Ross');
      const v = await until((v) => !!v.now, 'Ross alone: the plan says NOW');
      // A room's row is its venue, the acts under it (plan-rows.js stopRow).
      assert.match(v.now, /^Now: Public Works, till /, 'the plan names his live pick’s room');
      assert.match(v.text, /Milli Meng/, 'and his act in it');
      assert.equal(v.tab, false, 'and the NOW tab steps aside for it');
      await highlight(page, QUIET_1030);
      await until((v) => v.tab && !v.now, 'Ross + Dee: nothing of theirs together now, so no NOW in the plan, and the tab is back');
    } finally { await ctx.close(); }
  });
}

