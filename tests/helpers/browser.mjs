// The browser the real-input tests drive: Playwright's bundled Chromium, or
// Chrome (channel) as a fallback. CI sets BROWSER_TEST_REQUIRED, and there a
// missing browser is a failure; locally it is a skip, with the reason.
import { TEST_CLOCK, shiftDate } from './test-clock.mjs';

export const REQUIRED = !!process.env.BROWSER_TEST_REQUIRED;

// Every page a browser test opens believes it is TEST_CLOCK, a week before
// Portola, unless the test names its own moment (2026-09-27). The app is a
// festival clock: before this, a test that set no clock booted the wall at
// whatever hour the suite ran, and at 10 AM PDT on Portola Sunday three went
// red on every branch (Saturday's night had ended, the wall folded Saturday
// away, and its cards left the DOM); a gallery card rendered with no `now`
// read the machine's clock the same way. So each context this harness makes
// starts with shiftDate as its first init script: only Date moves, time keeps
// running, and frames and timers are the engine's. Every clock a test sets
// wins over it: page.clock (fixed before load, re-pinned after, installed and
// run), and a test's own shiftDate (tests/browser/clock-harness.test.mjs
// holds all of it, in both engines). `browser.newPage()` makes its context
// through newContext, so it is pinned too.
const machineContext = new WeakMap(); // browser → its own newContext, unpinned
export function pinByDefault(browser) {
  if (!browser) return browser;
  const newContext = browser.newContext.bind(browser);
  machineContext.set(browser, guardedContexts(newContext));
  browser.newContext = async (options) => {
    const ctx = await newContext(options);
    await ctx.addInitScript(shiftDate, Date.parse(TEST_CLOCK));
    return guardWaits(ctx);
  };
  return browser;
}

// Every page this harness hands out refuses a Promise from a waitForFunction
// predicate (2026-10-04). Playwright calls the predicate synchronously and
// stops at the first truthy result, and a Promise is truthy, so an async
// predicate — `async () => …`, `() => import(…).then(…)`, `() =>
// caches.has(…)`, a named one — ends the "wait" on its first poll, whatever
// the page holds. The predicate runs inside a wrapper that throws instead, so
// the mistake fails loudly at once in any shape; tests/browser-waits.test.mjs
// catches the shapes it can read before a browser runs. An async check
// belongs to waitForAsync below.
export const PROMISE_IN_WAIT = 'waitForFunction got a Promise: a Promise is truthy, so this wait would end at once. Use waitForAsync (tests/helpers/browser.mjs).';
const GUARDED = Symbol('waits guarded');
function guardPage(page) {
  if (!page || page[GUARDED]) return page;
  const own = page.waitForFunction.bind(page);
  page.waitForFunction = (fn, arg, options) => {
    if (typeof fn !== 'function') return own(fn, arg, options);
    // Playwright sends a function as its source anyway; this one wraps it.
    const body = `const r = (${fn.toString()})(arg); if (r && typeof r.then === 'function') throw new Error(${JSON.stringify(PROMISE_IN_WAIT)}); return r;`;
    return own(new Function('arg', body), arg, options);
  };
  page[GUARDED] = true;
  return page;
}
function guardWaits(ctx) {
  if (!ctx || typeof ctx.newPage !== 'function') return ctx; // a stand-in context (tests/test-clocks.test.mjs)
  const newPage = ctx.newPage.bind(ctx);
  ctx.newPage = async (...a) => guardPage(await newPage(...a));
  if (typeof ctx.on === 'function') ctx.on('page', guardPage); // popups and pages opened from the page
  return ctx;
}
function guardedContexts(newContext) {
  return async (options) => guardWaits(await newContext(options));
}

// The one way out: a context on the machine's clock, for a test that is about
// today on purpose (tests/browser/machine-clock-smoke.test.mjs, and nothing
// else — tests/test-clocks.test.mjs holds the list). It wants a reason.
export async function onMachineClock(browser, options, why) {
  if (typeof why !== 'string' || !why.trim()) throw new Error('onMachineClock: say why this test must run on the machine\u2019s clock');
  const newContext = machineContext.get(browser);
  if (!newContext) throw new Error('onMachineClock: pass a browser from launchBrowser or launchWebkit');
  return newContext(options);
}

// `scrollbars`: draw scrollbars as the page styles them. Playwright hides
// every scrollbar in headless Chromium (--hide-scrollbars), a styled one
// included, so a case about a scrollbar that takes room (Windows, a Mac with
// a mouse) asks for them back and styles one (plan-days, 2026-09-27).
export async function launchBrowser({ scrollbars = false } = {}) {
  const { chromium } = await import('playwright');
  const opts = { headless: true, ...(scrollbars ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {}) };
  try { return pinByDefault(await chromium.launch(opts)); } catch (e) {
    try { return pinByDefault(await chromium.launch({ ...opts, channel: 'chrome' })); } catch {
      if (REQUIRED) throw e;
      return null;
    }
  }
}

export const NO_BROWSER = 'no browser available (npx playwright install chromium, or install Chrome)';

// Wait until nothing under `within` (the whole document by default) is still
// moving: every finite animation on the document's clock — Web Animations and
// CSS alike — has run out. Measure a place only once it has stopped. A loaded
// CI runner starts an arrival late: on Linux WebKit a room sat at its 6px
// start and a shelf's step row at its 8px start well after a fixed sleep
// (runs 36247465311 and 36247441879, 2026-09-26), where a Mac is long done.
// Scroll-driven animations (the strip's follow) and endless ones never finish
// and are not motion to wait for.
export async function motionDone(page, { within = null, timeout = 6000 } = {}) {
  await page.waitForFunction((sel) => {
    const root = sel ? document.querySelector(sel) : null;
    if (sel && !root) return true;
    const list = root ? root.getAnimations({ subtree: true }) : document.getAnimations();
    return !list.some((a) => a.timeline === document.timeline
      && (a.playState === 'running' || a.pending)
      && Number.isFinite(a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming().endTime : Infinity));
  }, within, { timeout, polling: 'raf' });
}

// Wait until an ASYNC check in the page comes back truthy (a module's state
// through import(), the Cache API), polling from here. page.waitForFunction
// cannot do this: it calls its predicate synchronously and stops at the first
// truthy result, and a Promise is truthy — `waitForFunction(async () =>
// false)` returns in ~30ms with false (2026-10-04; the error journal read one
// beat early on a busy Linux WebKit runner, CI run 37218538542).
// tests/browser-waits.test.mjs keeps async predicates out of waitForFunction.
// Every wait inside is bounded by the deadline: a check that never settles (a
// held module, a page going away) still ends in the named timeout, so the
// caller reaches its cleanup (Copilot on #87).
export async function waitForAsync(page, check, arg, { timeout = 5000, every = 100, what = 'the page' } = {}) {
  const end = Date.now() + timeout;
  const late = () => new Error(`waitForAsync: ${what} not true within ${timeout}ms`);
  for (;;) {
    const run = Promise.resolve().then(() => page.evaluate(check, arg));
    run.catch(() => {}); // left behind at the deadline, it may still reject (the context closing)
    let timer;
    let value;
    try {
      value = await Promise.race([run, new Promise((_, no) => { timer = setTimeout(() => no(late()), Math.max(0, end - Date.now())); })])
        .finally(() => clearTimeout(timer));
    } catch (e) {
      // A navigation mid-check is "not yet", as page.waitForFunction retries
      // through one; anything else (the deadline, a broken check) is the answer.
      if (!(e instanceof Error) || !/Execution context was destroyed/.test(e.message)) throw e;
      value = false;
    }
    if (value) return value;
    if (Date.now() >= end) throw late();
    await new Promise((r) => setTimeout(r, Math.min(every, Math.max(0, end - Date.now()))));
  }
}

// A real wheel of `dy` px over the scroller `sel` (in steps of at most 240,
// as a hand's notches arrive), and back once the scroll has LANDED: the
// scroller at where the wheel sent it (its start plus `dy`, held to its range,
// read again on every look since a resize can move the end), and a scroll
// event dispatched at that place, so the app's own scroll listener on it has
// run (a listener here, on the document's capture, runs in the same dispatch
// just before it). Both halves bit WebKit:
//   - `page.mouse.wheel` resolves when the event is sent, not when its scroll
//     lands, and a loaded Linux WebKit lands it late: the old helpers took
//     "unchanged for one 80 ms poll" as landed and their callers measured
//     again and sent the same distance twice (LATE_WHEEL_MS in lateStarts, below, has the runs).
//   - WebKit moves scrollTop before it dispatches the scroll event for it, by
//     more than two animation frames on a Mac under load (2026-12-13): a read
//     at scrollTop alone found the list on Sunday with the head still SAT.
// An engine that lands elsewhere, or an app that moves the scroller itself,
// is handed back at `timeout` where it is, for the caller to measure: the
// wait is for the landing, never a beat that stands in for it.
export async function wheelLands(page, sel, dy, { timeout = 4000 } = {}) {
  const box = await page.locator(sel).first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.6);
  const from = await page.evaluate((s) => {
    if (!window.__wheelSeen) {
      window.__wheelSeen = {};
      document.addEventListener('scroll', (e) => {
        if (!(e.target instanceof Element)) return;
        for (const k of Object.keys(window.__wheelSeen)) if (e.target.matches(k)) window.__wheelSeen[k] = e.target.scrollTop;
      }, { capture: true, passive: true });
    }
    window.__wheelSeen[s] = null;
    return document.querySelector(s).scrollTop;
  }, sel);
  for (let left = dy; Math.abs(left) > 0.5;) {
    const step = Math.sign(left) * Math.min(Math.abs(left), 240);
    await page.mouse.wheel(0, step);
    left -= step;
    await new Promise((r) => setTimeout(r, 40));
  }
  const end = Date.now() + timeout;
  for (;;) {
    const landed = await page.evaluate(([s, start, want]) => {
      const el = document.querySelector(s);
      const at = Math.max(0, Math.min(want, el.scrollHeight - el.clientHeight));
      const seen = window.__wheelSeen[s];
      return Math.abs(el.scrollTop - at) <= 1 && (Math.abs(at - start) <= 1 || (seen !== null && Math.abs(seen - el.scrollTop) <= 0.5));
    }, [sel, from, from + dy]);
    if (landed || Date.now() >= end) return;
    await new Promise((r) => setTimeout(r, 25));
  }
}

// The page's fonts in, and one whole frame run between two animation-frame
// callbacks: the page as a person sees it. A web font's arrival resizes boxes,
// and the ResizeObservers that answer it (Our plan's refit) run in the next
// frame, after its animation-frame callbacks and before it paints. A read in
// between (a test's evaluate) forces the new face's layout early and finds the
// old answer on it. While nothing moves, no frame paints that state. A loaded
// runner draws frames late, so that window is wide there: the peek read 23px
// above the dock on CI (run 36270686657). A Mac reading in a tight loop as
// the font landed caught the same numbers, while an observer inside the frame
// saw the row on the dock every time (2026-09-26). (A font landing during the
// plan's arrival is a different case: the refit waits for the motion, and that
// frame is painted. It is banked for the Share build.)
export async function fontsIn(page) {
  await page.evaluate(() => document.fonts.ready.then(() => new Promise((done) => {
    requestAnimationFrame(() => requestAnimationFrame(() => done()));
  })));
}

// A Mac stand-in for that loaded runner (2026-09-26): every Web Animation the
// page starts holds its first frame for `ms` before it runs, the way Linux
// WebKit on CI left Our picks' panel at its corner-card start 700ms after a
// click (runs 36266741642 and 36266745098). It keeps the animation `running`
// (its start is only moved later, with a backwards fill holding the first
// frame), so the app and motionDone see what they would see there. Set
// LATE_ANIMATIONS_MS to run a suite this way: a test that measures after a
// fixed beat fails here as it would on CI; one that waits for the motion
// passes.
export const LATE_MS = Number(process.env.LATE_ANIMATIONS_MS) || 0;
// LATE_FINISH_MS is the other end of the same runner (2026-10-04): an
// animation's `finished` promise and its onfinish land `ms` after it stops
// running. Code that puts a thing at rest there (app.js stepSwapper's land,
// which hides the leaving step and takes .stepping off) is still mid-way when
// motionDone, which only asks whether anything is running, says it is done:
// Linux WebKit read the link's step still up between the two (CI run
// 37223242001). A test that waits for the state the app sets at rest passes
// here; one that reads after motionDone alone fails as it would on CI. Use
// 200, not 350: at 350 the step's own backstop lands first.
export const LATE_FINISH_MS = Number(process.env.LATE_FINISH_MS) || 0;
// LATE_WHEEL_MS is the same runner's wheel (2026-12-13): `page.mouse.wheel`
// resolves when the event is sent, not when the scroll it causes lands, and a
// loaded Linux WebKit applied that scroll late. A helper that took "unchanged
// for one 80 ms poll" as landed re-measured too early and sent the distance
// again: plan-days' head line rose, fell back to Saturday and rose again
// (CI 39255995847, 39270943595, 48534961387, 49153754289), and the reader's
// four 60px steps up landed as -60 -60 +60 +60, back on Sunday's head at the
// very px it started from (46925426578, 49149662985). Here every wheel over a
// scroller is held and its scroll applied `ms` later, as one instant
// scrollBy; the event itself still fires at once, so the app's own wheel
// listeners hear the hand when they would. wheelLands (above) passes here.
// WebKit only, the engine it stands in for: Chromium at deviceScaleFactor 2
// reports a 240px wheel's deltaY as 120, so a held scroll there lands short.
export const LATE_WHEEL_MS = Number(process.env.LATE_WHEEL_MS) || 0;
// LATE_GLIDE_MS is the same runner's smooth scroll (2026-12-16): a glide the
// page asks for (`scrollTo({ behavior: 'smooth' })`) runs off the page's
// thread, and the page reads where it is only now and then — every ~100 ms on
// an idle Mac (six frames at one scrollY), and on the loaded Linux runner the
// first reading came about a fifth of the way along and the next much later.
// NOW's cycle test took a dozen still frames for "landed" and read there:
// every Folsom card it pulsed off screen below, the page about 255px into a
// 1277px glide (CI 46924311695, 48000825422, 49188940117: y 2001, 1982,
// 1976). Here every smooth scrollTo or scrollBy goes a fifth of the way at
// once and the rest `ms` later, its scrollend held until it lands; any later
// scroll call on the same scroller takes over, as a new scroll aborts a
// glide. (scrollIntoView keeps the engine's own glide.)
export const LATE_GLIDE_MS = Number(process.env.LATE_GLIDE_MS) || 0;
// LATE_CLICK_MS is the same runner's busy click (2026-12-16): the page's
// thread stays busy `ms` after the app has handled a click, so a tap's round
// trip comes back that late. The double-tap case awaited its first tap before
// timing the second, and on CI the pair landed 577 and 582 ms apart, past the
// window it tests (48015603860, 48042643055).
export const LATE_CLICK_MS = Number(process.env.LATE_CLICK_MS) || 0;
export async function lateStarts(ctx, ms = LATE_MS, finish = LATE_FINISH_MS, wheel = LATE_WHEEL_MS, glide = LATE_GLIDE_MS, click = LATE_CLICK_MS) {
  if (click) {
    await ctx.addInitScript((lag) => {
      window.addEventListener('click', () => {
        const until = performance.now() + lag;
        while (performance.now() < until) { /* the busy runner */ }
      });
    }, click);
  }
  if (glide) {
    await ctx.addInitScript((lag) => {
      const pending = new Map(); // scroller → its glide's timer
      // A held glide's own scrollend (the fifth's) never reaches the page.
      window.addEventListener('scrollend', (e) => {
        const at = e.target === document ? document.scrollingElement : e.target;
        if (pending.has(at)) e.stopImmediatePropagation();
      }, true);
      const wrap = (proto, name) => {
        const own = proto[name];
        proto[name] = function lateGlide(...args) {
          const el = this === window ? document.scrollingElement : this;
          clearTimeout(pending.get(el));
          pending.delete(el);
          const o = args[0];
          if (!o || typeof o !== 'object' || o.behavior !== 'smooth') return own.apply(this, args);
          const by = name === 'scrollBy';
          const y0 = el.scrollTop;
          const x0 = el.scrollLeft;
          const y = o.top == null ? y0 : (by ? y0 + o.top : o.top);
          const x = o.left == null ? x0 : (by ? x0 + o.left : o.left);
          const go = (top, left) => own.call(this, { ...(by ? { top: top - el.scrollTop, left: left - el.scrollLeft } : { top, left }), behavior: 'instant' });
          go(y0 + (y - y0) / 5, x0 + (x - x0) / 5);
          pending.set(el, setTimeout(() => { pending.delete(el); go(y, x); }, lag));
          return undefined;
        };
      };
      for (const p of [window, Element.prototype]) for (const n of ['scrollTo', 'scrollBy']) wrap(p, n);
    }, glide);
  }
  if (wheel) {
    await ctx.addInitScript((lag) => {
      if (/Chrome\//.test(navigator.userAgent)) return;
      const scroller = (n) => {
        for (let e = n instanceof Element ? n : null; e; e = e.parentElement) {
          const oy = getComputedStyle(e).overflowY;
          if ((oy === 'auto' || oy === 'scroll') && e.scrollHeight > e.clientHeight) return e;
        }
        return document.scrollingElement;
      };
      window.addEventListener('wheel', (ev) => {
        // A pinch is the engine's zoom, not a scroll; a wheel the page may not
        // cancel scrolls now whatever this does (held too, it would scroll twice).
        if (ev.ctrlKey || !ev.cancelable) return;
        const s = scroller(ev.target);
        if (!s) return;
        ev.preventDefault();
        const top = ev.deltaY;
        const left = ev.deltaX;
        setTimeout(() => s.scrollBy({ top, left, behavior: 'instant' }), lag);
      }, { capture: true, passive: false });
    }, wheel);
  }
  if (finish) {
    await ctx.addInitScript((lag) => {
      const done = Object.getOwnPropertyDescriptor(Animation.prototype, 'finished');
      if (done && done.get) {
        Object.defineProperty(Animation.prototype, 'finished', {
          configurable: true,
          get() { return done.get.call(this).then((v) => new Promise((r) => setTimeout(() => r(v), lag))); },
        });
      }
      const on = Object.getOwnPropertyDescriptor(Animation.prototype, 'onfinish');
      if (on && on.set) {
        Object.defineProperty(Animation.prototype, 'onfinish', {
          configurable: true,
          get() { return on.get.call(this); },
          set(fn) { on.set.call(this, typeof fn === 'function' ? function lateFinish(e) { setTimeout(() => fn.call(this, e), lag); } : fn); },
        });
      }
    }, finish);
  }
  if (!ms) return;
  await ctx.addInitScript((lag) => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function lateAnimate(...args) {
      const a = animate.apply(this, args);
      try {
        const fill = a.effect.getTiming().fill;
        a.effect.updateTiming({ fill: fill === 'forwards' || fill === 'both' ? 'both' : 'backwards' });
        a.startTime = document.timeline.currentTime + lag;
      } catch { /* an animation this cannot move runs as it would */ }
      return a;
    };
  }, ms);
}

// Playwright's WebKit — the engine iPhones run. CI installs it (U0 of the
// unified build, 2026-09-26: before, every WebKit case skipped itself on Linux
// and ran only on one Mac), so under BROWSER_TEST_REQUIRED a missing WebKit is
// a failure, never a quiet skip. Locally it is null, and those cases skip
// with the reason. (Linux WebKit is not iOS Safari: a case that diverges gets a
// named, dated reason in its test, never a silent skip.)
export async function launchWebkit() {
  try {
    const { webkit } = await import('playwright');
    return pinByDefault(await webkit.launch({ headless: true }));
  } catch (e) {
    if (REQUIRED) throw e;
    return null;
  }
}

// NOW is the day row's FIRST item (v103), and on a phone it can rest past the
// row's left edge — where a person swipes the row to its start before tapping
// it (tests/browser/now-jump.test.mjs proves that swipe with real touches).
// For the tests whose subject is what a tap on NOW does, this is that swipe's
// stand-in: the row to its start, then wait until NOW is whole and the row is
// still, so the tap that follows lands on NOW and not where it was a frame
// ago (Linux WebKit's taps missed it, v103's first CI runs). The app can
// bring the row back to rest after that first scroll — a highlight's pill
// arriving refits and re-rests the row (CI caught exactly that once this
// helper stopped hiding its timeout) — so, as a person would swipe again,
// a row that has come to rest with NOW still cut is taken back to its start.
// When NOW never comes whole and still it FAILS, with where NOW and the row
// are — it used to swallow its timeout and let the tap go ahead, which moved
// the failure somewhere with no clue in it (Sol's review of v103).
export async function nowInView(page, door = 'dock', { timeout = 8000 } = {}) {
  await page.evaluate((d) => {
    const row = document.getElementById(`${d}-days`);
    const now = document.getElementById(`${d}-now`);
    if (!row || !now || now.hidden) return;
    const r = row.getBoundingClientRect();
    const b = now.getBoundingClientRect();
    if (b.left < r.left - 0.5 || b.right > r.right + 0.5) row.scrollTo({ left: 0, behavior: 'auto' });
  }, door);
  try {
    await page.waitForFunction((d) => {
      const row = document.getElementById(`${d}-days`);
      const now = document.getElementById(`${d}-now`);
      if (!row || !now || now.hidden) return true;
      const r = row.getBoundingClientRect();
      const b = now.getBoundingClientRect();
      const w = window.__nowStill || (window.__nowStill = { left: NaN, n: 0 });
      if (row.scrollLeft !== w.left) { w.left = row.scrollLeft; w.n = 0; return false; }
      w.n += 1;
      if (w.n < 3) return false;
      if (b.left >= r.left - 0.5 && b.right <= r.right + 0.5) return true;
      row.scrollTo({ left: 0, behavior: 'auto' }); // at rest with NOW cut: swipe again
      w.n = 0;
      return false;
    }, door, { timeout, polling: 50 });
  } catch (e) {
    const at = await page.evaluate((d) => {
      const row = document.getElementById(`${d}-days`);
      const now = document.getElementById(`${d}-now`);
      const box = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { left: Math.round(b.left * 10) / 10, right: Math.round(b.right * 10) / 10 }; };
      return { now: box(now), row: row && { ...box(row), scrollLeft: row.scrollLeft, scrollWidth: row.scrollWidth, clientWidth: row.clientWidth } };
    }, door).catch(() => null);
    throw new Error(`nowInView(${door}): NOW never came whole and still in ${timeout} ms — ${JSON.stringify(at)} (${e.message.split('\n')[0]})`);
  } finally {
    await page.evaluate(() => { delete window.__nowStill; }).catch(() => {});
  }
}
