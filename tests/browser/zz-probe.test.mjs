// A THROWAWAY CI PROBE (never merged): the WebKit NOW cycle, logged.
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
import { launchBrowser, launchWebkit, NO_BROWSER, nowInView } from '../helpers/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await serveStatic(ROOT);
const browser = await launchBrowser();
// NOW is for a phone in a field, so the landings run in WebKit too (the
// iPhone's engine: no scrollend, its own smooth scroll) where it is installed.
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
    // Every scroll the app asks of the dock's days row, for a failure message.
    window.__rowLog = [];
    const scrollToWas = Element.prototype.scrollTo;
    Element.prototype.scrollTo = function (...args) {
      if (this.id === 'dock-days') window.__rowLog.push([Math.round(performance.now()), JSON.stringify(args[0]), this.scrollLeft, this.clientWidth, (this.querySelector('.active') || {}).textContent, (new Error().stack.split('\n')[3] || '').trim().replace(/https?:\/\/[^/]+/, '')]);
      return scrollToWas.apply(this, args);
    };
    // NOW's pulse, told apart from every other animation a card runs (a
    // picked card's aura, an arrival): a running scale on the card itself.
    // Every card NOW pulses, in order, as it starts (a pulse is a scale).
    window.__pulses = [];
    // And the now line's own pulse (a tap that moved nothing): the line and
    // its time label on the rail, by class name.
    window.__linePulses = [];
    const animateWas = Element.prototype.animate;
    Element.prototype.animate = function (kf, opts) {
      if (this.classList && this.classList.contains('card') && JSON.stringify(kf).includes('scale(')) { window.__pulses.push(this); if (window.__L) window.__L('pulse', this.dataset.artist); }
      if (this.classList && (this.classList.contains('now-line') || this.classList.contains('now-label')) && JSON.stringify(kf).includes('scale')) window.__linePulses.push(this.className);
      return animateWas.call(this, kf, opts);
    };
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
  await ctx.addInitScript(() => {
    const T = () => Math.round(performance.now());
    window.__log = [];
    const L = (...a) => { if (window.__log.length < 4000) window.__log.push([T(), ...a]); };
    window.__L = L;
    const st = () => (new Error().stack || '').split('\n').slice(2, 5).map((x) => x.trim().replace(/https?:\/\/[^/]+/, '').replace(/^.*@/, '')).join(' < ');
    const nm = (e) => e === window ? 'win' : (e.id || (typeof e.className === 'string' ? e.className.split(' ')[0] : e.nodeName));
    const ws = window.scrollTo; window.scrollTo = function (...a) { L('win.scrollTo', JSON.stringify(a[0]), Math.round(scrollY), st()); return ws.apply(this, a); };
    const wb = window.scrollBy; window.scrollBy = function (...a) { L('win.scrollBy', JSON.stringify(a[0]), st()); return wb.apply(this, a); };
    for (const k of ['scrollTo', 'scrollBy', 'scrollIntoView']) { const f = Element.prototype[k]; Element.prototype[k] = function (...a) { L('el.' + k, nm(this), JSON.stringify(a[0]), st()); return f.apply(this, a); }; }
    const fo = HTMLElement.prototype.focus; HTMLElement.prototype.focus = function (...a) { L('focus', nm(this), JSON.stringify(a[0] || null), st()); return fo.apply(this, a); };
    for (const k of ['scrollTop', 'scrollLeft']) { const d = Object.getOwnPropertyDescriptor(Element.prototype, k); Object.defineProperty(Element.prototype, k, { configurable: true, get() { return d.get.call(this); }, set(v) { L(k + '=', nm(this), Math.round(v), st()); d.set.call(this, v); } }); }
    addEventListener('scroll', (e) => { if (e.target === document) L('ev.scroll', Math.round(scrollY)); }, true);
    addEventListener('scrollend', (e) => { L('ev.scrollend', e.target === document ? 'doc' : nm(e.target), Math.round(scrollY)); }, true);
    const ro = () => { L('raf', Math.round(scrollY), document.documentElement.scrollHeight); requestAnimationFrame(ro); };
    window.__rafOn = () => { if (!window.__rafLive) { window.__rafLive = 1; requestAnimationFrame(ro); } };
  });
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
const settled = (page) => page.evaluate(() => new Promise((resolve) => {
  const where = () => scrollY + [...document.querySelectorAll('.times-scroll, .stack-scroll')].reduce((s, e) => s + e.scrollLeft * 1e-3, 0);
  let last = NaN, still = 0;
  const t0 = performance.now();
  const step = () => {
    const w = where();
    still = w === last ? still + 1 : 0;
    last = w;
    if (still >= 12 || performance.now() - t0 > 6000) resolve();
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}));
const tapNow = async (page, door) => {
  await nowInView(page, door); // on a phone NOW can rest past the row's edge (v103)
  await page.locator(`#${door}-now`).click();
  await sleep(150); // the glide starts
  await settled(page);
};
// The dock (or the rail) with today lit and its row at rest. Polled from
// here, in real time: under the pinned clock the scrollspy lights the day the
// open landed on a beat late, and then the row glides — a read in between
// sees a day that is not whole yet.
const restedOn = async (page, day, door = 'dock') => {
  const read = () => page.evaluate((d) => {
    const row = document.getElementById(`${d}-days`);
    return `${(row.querySelector('.active') || {}).dataset?.day}|${row.scrollLeft}|${row.clientWidth}`;
  }, door);
  let last = await read(), still = 0;
  for (let i = 0; i < 80 && still < 4; i++) {
    await sleep(100);
    const cur = await read();
    still = cur === last && cur.startsWith(`${day}|`) ? still + 1 : 0;
    last = cur;
  }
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
  await page.evaluate(() => { window.__pulses = []; window.__log = []; window.__rafOn(); window.__L('tap'); });
  const from = await place(page);
  await page.locator(`#${door}-now`).click();
  await page.evaluate(() => window.__L('click-returned'));
  // The move starts (down or across) — or, for a tap with nowhere to go, the
  // deadline passes.
  for (let t = 0; t < 15 && (await place(page)) === from; t++) await sleep(100);
  await page.evaluate(() => window.__L('moved'));
  await settled(page);
  await page.evaluate(() => window.__L('settled'));
  if (pulse === 'none') await sleep(900);
  else for (let t = 0; t < 15 && !(await page.evaluate(() => window.__pulses.length)); t++) await sleep(100);
  return page.evaluate(() => {
    const bottom = Math.min(innerHeight, ...(document.getElementById('dock').getClientRects().length ? ['dock', 'plan'] : []).map((id) => document.getElementById(id)).filter((n) => n && n.getClientRects().length).map((n) => n.getBoundingClientRect().top).filter((y) => y > 0 && y < innerHeight)); // the dock, or Our plan's peek on it
    const line = document.querySelector('#wall-root .now-line');
    const lr = line && line.getBoundingClientRect();
    // A show is its artist and its occurrence: one show billed to two rooms
    // is one show (two cards, one data-occ).
    const show = (c) => `${c.dataset.artist}|${c.dataset.occ || ''}`;
    const pulsed = [...new Set(window.__pulses)].map((c) => {
      const r = c.getBoundingClientRect();
      return { artist: c.dataset.artist, show: show(c), top: Math.round(r.top), now: c.classList.contains('now') || c.classList.contains('cell'), inView: r.top >= 0 && r.top < bottom, across: r.left >= -1 && r.right <= innerWidth + 1, dim: c.classList.contains('dim') };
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
    window.__L('read');
    const log = window.__log.slice();
    return { log, y: Math.round(scrollY), sl: sc ? Math.round(sc.scrollLeft) : null, pulsed, seen, line: lr ? Math.round(lr.top) : null, lineInView: !!lr && lr.top > 0 && lr.top < bottom, toast: ((document.getElementById('toast-root') || {}).textContent || '').trim() };
  });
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

for (let n = 0; n < 8; n++) {
  test(`PROBE ${n} WebKit 390 cycle`, { skip: skipWebkit }, async () => {
    const { ctx, page, door } = await openApp({ width: 390, height: 844, touch: true, engine: webkit });
    try {
      await page.evaluate(() => window.scrollTo(0, 0));
      await sleep(200);
      const taps = await cycle(page, door);
      const bad = !!process.env.PROBE_ALL || taps.slice(1, -1).some((t) => t.pulsed.some((c) => !c.inView));
      console.log(`PROBE ${n} ${bad ? 'BAD' : 'ok'} ys=${taps.map((t) => t.y).join(',')}`);
      for (const [i, t] of taps.entries()) {
        if (!bad && i !== 2) continue;
        const rafs = t.log.filter((x) => x[1] === 'raf');
        const other = t.log.filter((x) => x[1] !== 'raf');
        console.log(`PROBE ${n} tap ${i} y=${t.y} pulsed=${JSON.stringify(t.pulsed.map((c) => [c.artist.slice(0, 14), c.top, c.inView]))}`);
        for (const x of other) console.log(`PROBE ${n} tap ${i}   ${JSON.stringify(x)}`);
        console.log(`PROBE ${n} tap ${i}   rafs ${rafs.filter((x, j) => j === 0 || x[2] !== rafs[j - 1][2] || j === rafs.length - 1).map((x) => `${x[0]}:${x[2]}`).join(' ')} (${rafs.length} frames)`);
      }
    } finally { await ctx.close(); }
  });
}
