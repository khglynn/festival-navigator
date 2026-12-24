// A phone in a friend's hand, on the safe copy (scripts/local.mjs): the real
// pages, the real server code and a real database with the made-up crew in it.
// tests/browser/made-up-crew.test.mjs walks a weekend with these, and
// yours-to-change and crew-hears walk the rest of what a friend does.
import assert from 'node:assert/strict';
import { fontsIn, lateStarts, motionDone } from './browser.mjs';
import { cutOff, IPHONES, wearEdges } from './iphone.mjs';

export const FID = 'portola-2026';
export const ACL = 'acl-2026';
export const SATURDAY = '2026-09-26T21:40:00-07:00'; // sets playing
const PHONE = IPHONES[2];
// How long one step may take before it is a failure. Closing Settings draws the
// whole wall again, and on a starved computer that alone went past 8 seconds
// (2026-12-24; a phone slowed 20 times shows it). A run that passes never waits.
const PATIENCE = 30000;
const NO_EDGES = { top: 0, bottom: 0, left: 0, right: 0 };

export async function phoneOf(browser, local, { size = PHONE, worker = false, moves = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: size.w, height: size.h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1,
    timezoneId: 'America/Los_Angeles', reducedMotion: moves ? 'no-preference' : 'reduce', serviceWorkers: worker ? 'allow' : 'block',
  });
  const chrome = browser.browserType().name() === 'chromium';
  if (chrome) await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  // Playwright's "no worker" answers register() with nothing, which no browser does.
  if (!worker) await ctx.addInitScript(() => { if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {}); });
  await lateStarts(ctx); // LATE_CLICK_MS and the rest: a busy runner, on any machine
  const page = await ctx.newPage();
  page.setDefaultTimeout(PATIENCE);
  const faults = [];
  page.on('pageerror', (e) => faults.push(String(e)));
  // Only Chrome can wear a phone's edges; and with them on, a page that opens
  // with no signal is told it has some, so the phone with a worker goes without.
  const edges = chrome && !worker ? size.up : NO_EDGES;
  if (edges !== NO_EDGES) await wearEdges(page, edges);
  const phone = {
    ctx, page, faults,
    async open(where, ready) {
      await page.goto(local.origin + where, { waitUntil: 'load' });
      await page.waitForSelector(ready, { state: 'visible' });
      await fontsIn(page);
    },
    // Fonts move the wall as they land, and a tap in that beat can miss.
    async reload() { await page.reload({ waitUntil: 'load' }); await fontsIn(page); },
    async asMember(name) {
      await phone.open(`/as/${name}`, '#screen-landing');
      await page.locator('#landing-fests').getByText('The local crew').tap();
      await page.waitForSelector('#wall-root .card', { state: 'visible' });
    },
    async looksWhole(where) {
      await motionDone(page);
      const cut = await cutOff(page, edges);
      assert.deepEqual(cut.map((c) => `${c.what} "${c.text}" is ${c.by}px past the ${c.side} (${c.at})`), [], `${where}: nothing is cut off`);
    },
    async openCard(artist) {
      await page.locator(`#wall-root .card[data-artist="${artist}"]`).first().tap();
      await page.waitForSelector('#artist-sheet');
      assert.equal(await page.locator('#artist-sheet .f-name').first().textContent(), artist, 'the card that was tapped');
    },
    async closeSheet() { await page.locator('.sheet .sheet-close:visible').first().tap(); await page.waitForSelector('.sheet', { state: 'detached' }); },
    async more(times = 1) { for (let n = 0; n < times; n += 1) await page.locator('#artist-sheet button').filter({ hasText: /^\+$/ }).first().tap(); },
    async note(text) {
      await page.locator('#artist-sheet textarea').first().fill(text);
      await page.locator('#artist-sheet .composer .btn-tonal').first().tap();
    },
    // Settings, from the wall, or where a reload has already put it back.
    async settings() {
      await page.waitForFunction(() => {
        const shown = (s) => !!document.querySelector(s)?.offsetParent;
        return shown('#settings-main') || (shown('#wall-root .card') && !(history.state && history.state.layers));
      });
      if (await page.locator('#settings-main').isVisible()) return;
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator('#gear-btn').tap();
      await page.waitForSelector('#settings-main', { state: 'visible' });
    },
    async back() { await page.getByRole('button', { name: 'Back to the wall' }).tap(); await page.waitForSelector('#wall-root .card', { state: 'visible' }); },
    // Who this phone says you are.
    is: (name) => page.locator('#settings-main .settings-card').filter({ hasText: 'Not you? Switch' }).getByText(name, { exact: true }).waitFor(),
    copied: () => page.evaluate(() => navigator.clipboard.readText()), // Chrome only
    dot: (says) => page.waitForFunction((w) => document.getElementById('sync-label')?.textContent === w, says),
  };
  return phone;
}

// One walk: as many phones as it asks for, no page error on any, all put away.
export async function withPhones(browser, local, fn) {
  const phones = [];
  try {
    await fn(local, async (o) => { const p = await phoneOf(browser, local, o); phones.push(p); return p; });
    for (const p of phones) assert.deepEqual(p.faults, [], 'no page errors on the walk');
  } finally { for (const p of phones) await p.ctx.close(); }
}

// The crew's own copy, as the database holds it, once `check` says yes.
export async function crewHas(local, what, check, token) {
  const end = Date.now() + PATIENCE;
  for (;;) {
    const doc = await local.doc(token);
    if (doc && check(doc)) return doc;
    if (Date.now() > end) assert.fail(`the crew never got it: ${what}`);
    await new Promise((r) => { setTimeout(r, 100); });
  }
}
export const inCrew = async (local, what, check) => (await crewHas(local, what, (d) => check(d.festivals[FID]))).festivals[FID];
export const notesOn = (f, artist) => Object.values(f.notes.artist[artist] || {});
