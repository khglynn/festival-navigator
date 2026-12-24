// A friend's weekend, on the safe copy (scripts/local.mjs): the real pages, the
// real server code and a real database, with the made-up crew of eight in it.
// The other browser tests each pin one behaviour against an answer typed into
// the test; this one walks the way a person does, so what falls between them is
// caught too: the first walk (2026-12-23) found a festival nobody could start, a
// button two screens below the tap it answers, and a note that stopped a phone
// for good. After every step it also asks what a person would see at once: is
// anything cut off?
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startLocal } from '../../scripts/local.mjs';
import { fontsIn, launchBrowser, launchWebkit, motionDone, NO_BROWSER, waitForAsync } from '../helpers/browser.mjs';
import { cutOff, IPHONES, wearEdges } from '../helpers/iphone.mjs';

const FID = 'portola-2026';
const SATURDAY = '2026-09-26T21:40:00-07:00'; // sets playing
const engines = { Chromium: await launchBrowser(), WebKit: await launchWebkit() };
test.after(async () => { for (const b of Object.values(engines)) if (b) await b.close(); });

const PHONE = IPHONES[2];
const NO_EDGES = { top: 0, bottom: 0, left: 0, right: 0 };

// One phone in a friend's hand.
async function phoneOf(engine, local, { size = PHONE, worker = false } = {}) {
  const ctx = await engines[engine].newContext({
    viewport: { width: size.w, height: size.h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1,
    timezoneId: 'America/Los_Angeles', reducedMotion: 'reduce', serviceWorkers: worker ? 'allow' : 'block',
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const faults = [];
  page.on('pageerror', (e) => faults.push(String(e)));
  // Only Chrome can wear a phone's edges; and with them on, a page that opens
  // with no signal is told it has some, so the phone with a worker goes without.
  const edges = engine === 'Chromium' && !worker ? size.up : NO_EDGES;
  if (edges !== NO_EDGES) await wearEdges(page, edges);
  const phone = {
    ctx, page, faults,
    async open(where, ready) {
      await page.goto(local.origin + where, { waitUntil: 'load' });
      await page.waitForSelector(ready, { state: 'visible', timeout: 15000 });
      await fontsIn(page);
    },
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
    },
    async closeSheet() { await page.locator('.sheet .sheet-close:visible').first().tap(); await page.waitForSelector('.sheet', { state: 'detached' }); },
    more: () => page.locator('#artist-sheet button').filter({ hasText: /^\+$/ }).first().tap(),
    async note(text) {
      await page.locator('#artist-sheet textarea').first().fill(text);
      await page.locator('#artist-sheet .composer .btn-tonal').first().tap();
    },
    dot: (says) => page.waitForFunction((w) => document.getElementById('sync-label')?.textContent === w, says, { timeout: 15000 }),
  };
  return phone;
}

async function inCrew(local, what, check) { // the crew's own copy, as the database holds it
  const end = Date.now() + 15000;
  for (;;) {
    const f = (await local.doc()).festivals[FID];
    if (check(f)) return f;
    if (Date.now() > end) assert.fail(`the crew never got it: ${what}`);
    await new Promise((r) => { setTimeout(r, 100); });
  }
}
const notesOn = (f, artist) => Object.values(f.notes.artist[artist] || {});
const walk = (engine, name, fn, opts = {}) => test(`${engine}: ${name}`, { skip: engines[engine] ? false : NO_BROWSER }, async () => {
  const local = await startLocal({ at: SATURDAY, quiet: true, ...opts });
  const phones = [];
  try {
    await fn(local, async (o) => { const p = await phoneOf(engine, local, o); phones.push(p); return p; });
    for (const p of phones) assert.deepEqual(p.faults, [], 'no page errors on the walk');
  } finally { for (const p of phones) await p.ctx.close(); await local.close(); }
});

for (const engine of Object.keys(engines)) {
  walk(engine, 'a newcomer picks the first festival on the list, and gets in', async (local, phone) => {
    const { page, ...me } = await phone();
    await me.open('/', '#screen-landing');
    await me.looksWhole('the first page');
    await page.locator('#landing-add').tap();
    const first = page.locator('#create-fests .fest-row').first();
    await first.tap();
    await me.looksWhole('pick your fests');
    const reach = () => page.evaluate(() => {
      const go = document.getElementById('create-go-multi'), b = go.getBoundingClientRect();
      return { says: go.textContent, onTop: go.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)) };
    });
    assert.deepEqual(await reach(), { says: 'ADD 1 FESTIVAL →', onTop: true }, 'the button that goes on is on the screen, under the thumb');
    await first.tap();
    assert.equal((await reach()).onTop, false, 'with nothing picked it goes back to the end of the list');
    await first.tap();
    await page.locator('#create-go-multi').tap();
    await page.locator('#create-name-input').fill('🌈 Sam');
    await page.locator('#create-go-btn').tap();
    await page.waitForSelector('#screen-app', { state: 'visible' });
    await page.waitForSelector('.sheet'); // the invite, up at once
    await me.looksWhole('the invite');
    assert.equal(await page.locator('#dock-you').textContent(), '🌈', 'a name that starts with an emoji keeps the whole of it');
  }, { seed: false, at: null });

  walk(engine, 'a stranger opens the crew’s link, joins, picks, leaves a note, and the crew has it', async (local, phone) => {
    const { page, ...me } = await phone();
    await me.open('/join', '#wall-root .card');
    await me.looksWhole('the link, just opened');
    await page.locator('.welcome-join').tap();
    await page.locator('.js-field').fill('Bartholomew Wigglesworth');
    await me.looksWhole('who are you');
    await page.locator('.js-go').tap();
    await inCrew(local, 'the new friend', () => true);
    const ok = page.locator('#welcome-card .btn-tonal');
    if (await ok.count()) await ok.tap();
    await me.openCard('Dog Blood');
    await me.more();
    await me.note('I will be the one in the hat 🎩');
    await me.looksWhole('Dog Blood’s notes');
    const f = await inCrew(local, 'the pick and the note', (x) => x.selections['Dog Blood']?.['Bartholomew Wigglesworth'] && notesOn(x, 'Dog Blood').some((n) => /hat/.test(n.text)));
    assert.equal(notesOn(f, 'Dog Blood').length, 4, 'beside the three that were there');
  });

  walk(engine, 'two friends pick the same artist in the same second, and both count', async (local, phone) => {
    const [ana, ben] = [await phone(), await phone()];
    await Promise.all([ana.asMember('Ana'), ben.asMember('Ben')]);
    const before = (await local.doc()).festivals[FID].selections.Kettama || {};
    await Promise.all([ana.openCard('Kettama'), ben.openCard('Kettama')]);
    await Promise.all([ana.more(), ben.more()]);
    await inCrew(local, 'both picks', (f) => ['Ana', 'Ben'].every((n) => (f.selections.Kettama?.[n] || 0) !== (before[n] || 0)));
  });

  // The map link beside the festival's name was 16 points tall to a finger
  // until 2026-12-24. A tap just inside each edge of 44 opens the map, and what
  // stands around it still answers: the search field below, the back button above.
  walk(engine, 'the map link beside the festival’s name takes a finger, and so does the back button over it', async (local, phone) => {
    for (const size of [IPHONES[0], IPHONES[2], IPHONES[4]]) { // under the name, and beside it on the widest
      const { page, ...me } = await phone({ size });
      await me.asMember('Ana');
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        window.tapped = [];
        document.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); window.tapped.push(e.target.closest('a, button, .search-pill')?.className || e.target.id || e.target.tagName); }, true);
      });
      const tap = async (x, y) => {
        await page.evaluate(() => { window.tapped = []; });
        await page.touchscreen.tap(x, y);
        await page.waitForFunction(() => window.tapped.length > 0);
        return page.evaluate(() => window.tapped[0]);
      };
      const boxes = () => page.evaluate(() => Object.fromEntries([['map', '#fest-sub a'], ['search', '.search-pill'], ['back', '#fest-list-btn']].map(([k, s]) => [k, document.querySelector(s).getBoundingClientRect().toJSON()])));
      const { map, search, back } = await boxes();
      const x = map.right - 4; // past the back button, which stands over the rest of the link on a phone
      const end = map.bottom + 13; // where the search field begins, when the line is one line
      assert.ok(end <= search.top + 0.5, `at ${size.w} the link's reach stops where the search field starts`);
      assert.equal(await tap(x, end - 1), 'fest-place', `at ${size.w}, the bottom edge of 44`);
      assert.equal(await tap(x, end - 43), 'fest-place', `at ${size.w}, the top edge of 44`);
      assert.equal(await tap(search.left + 60, search.top + 1), 'search-pill', `at ${size.w}, the search field's first pixel is its own`);
      const arrow = back.left + back.width / 2;
      assert.equal(await tap(arrow, back.top + 25), 'back-btn', `at ${size.w}, the back button keeps its own 44, down to between the arrow and the link`);
      if (map.top > back.bottom) assert.equal(await tap(arrow, map.top - 6), 'fest-place', `at ${size.w}, and right above the link's words is the link's`);
      await page.close();
    }
    // The same link on the Settings card, over a roster of names nobody taps.
    const { page, ...me } = await phone();
    await me.asMember('Ana');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('#gear-btn').tap();
    await page.waitForSelector('.settings-card.current');
    await motionDone(page);
    const edges = await page.evaluate(() => {
      const a = document.querySelector('.settings-card.current a.fest-place'), b = a.getBoundingClientRect();
      const share = [...document.querySelectorAll('.settings-card.current button')].find((n) => n.textContent === 'Share invite'), s = share.getBoundingClientRect();
      const at = (px, y) => document.elementFromPoint(px, y)?.closest('a, button')?.textContent || null;
      return [at(b.left + b.width / 2, b.bottom + 12), at(b.left + b.width / 2, b.bottom - 30), at(s.left + s.width / 2, s.top + 1)];
    });
    assert.deepEqual(edges, ['Pier 80', 'Pier 80', 'Share invite']);
  });

  walk(engine, 'the bars and Settings hold a long festival and a crew of eight, on the smallest phones', async (local, phone) => {
    for (const size of [IPHONES[0], IPHONES[1]]) {
      const { page, ...me } = await phone({ size });
      await me.open('/as/Dorothea', '.undo-toast');
      const [row, word] = await page.evaluate(() => ['#landing-fests .fest-name', '.undo-toast'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
      assert.ok(word.top >= row.bottom, `at ${size.w} "Welcome back" leaves the crew's name to be read and tapped`);
      await me.asMember('Dorothea');
      await page.evaluate(() => window.scrollTo(0, 0));
      await me.looksWhole(`the board at ${size.w}`);
      const [gear, name] = await page.evaluate(() => ['#gear-btn', '#fest-name, .app-header h1, .app-header .fest-name'].map((s) => { const b = document.querySelector(s)?.getBoundingClientRect(); return b && { top: b.top, bottom: b.bottom }; }));
      assert.ok(gear.top < name.bottom, `at ${size.w} the gear stands beside the festival’s name, not on a line of its own`);
      await page.locator('#gear-btn').tap();
      await page.waitForSelector('#settings-main');
      await me.looksWhole(`Settings at ${size.w}`);
      assert.equal(await page.locator('#settings-main').getByText('Import from the Portola app').count(), 1);
      await page.locator('#settings-main').getByText('Change color', { exact: true }).tap();
      const reachable = await page.evaluate(() => [...document.querySelectorAll('.color-board button')].filter((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth; }).length);
      assert.equal(reachable, 24, `all 24 colours can be reached at ${size.w}`);
    }
  });

  // The picture maker is fetched when Day image opens, not on everybody's first
  // open (v134), so nothing else would notice if it stopped arriving.
  walk(engine, 'Day image fetches its tool when it opens, and a day saves as a picture', async (local, phone) => {
    const { page, ...me } = await phone();
    let asked = 0;
    page.on('request', (r) => { if (r.url().endsWith('/vendor/html2canvas.min.js')) asked += 1; });
    await me.asMember('Ana');
    assert.equal(asked, 0, 'the wall opens without it');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('#gear-btn').tap();
    await page.locator('#settings-main').getByText('Day image', { exact: true }).tap();
    const [saved] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: 'SATURDAY' }).tap()]);
    assert.equal(asked, 1);
    assert.match(saved.suggestedFilename(), /^portola-saturday\.png$/);
    const png = readFileSync(await saved.path());
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.equal(png.readUInt32BE(16), 2160, 'as wide as it has always been');
  });

  walk(engine, 'coming back: a reload with a card open, the next day, and an old link', async (local, phone) => {
    const { page, ...me } = await phone();
    await me.asMember('Ana');
    await me.openCard('Robyn');
    await page.waitForSelector('#artist-sheet img'); // Cy's photo from the rail
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#wall-root .card', { state: 'visible' });
    if (await page.locator('.sheet').count()) {
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.sheet')).outlineStyle), 'none', 'no ring round the whole card');
      await me.closeSheet();
    }
    local.believe('2026-09-27T14:00:00-07:00');
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#wall-root .card', { state: 'visible' });
    assert.match(await page.locator('#dock-days .day-tab.active').innerText(), /sun/i, 'Sunday opens on Sunday');
    await me.looksWhole('Sunday');
    // A city's season is nobody's app, so its Settings offer no schedule to bring in.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('#fest-list-btn').tap();
    await page.locator('#landing-fests').getByText('Winter').first().tap();
    await page.waitForFunction(() => /winter/i.test(document.querySelector('.app-header').innerText));
    await page.locator('#gear-btn').tap();
    await page.waitForSelector('#settings-main');
    assert.equal(await page.locator('#settings-main').getByText(/^Import from the/).count(), 0);
    // A link that names a festival the list no longer has opens the crew's own.
    const stranger = await phone();
    await stranger.open(`/#g=${local.crew.token}&f=gone-fest-2020`, '#wall-root .card');
    assert.match(await stranger.page.evaluate(() => document.querySelector('.app-header').innerText), /portola/i);
  });
}

// The worker that answers with no signal is Chrome's here: Playwright's WebKit
// loses what a page's worker keeps (tests/browser/boot-repair.test.mjs).
walk('Chromium', 'no signal: a pick, a note and a cold start, and all of it arrives later', async (local, phone) => {
  const { page, ctx, ...me } = await phone({ worker: true });
  await me.asMember('Ana');
  await waitForAsync(page, async () => { const r = await navigator.serviceWorker.getRegistration(); return !!(r && r.active && navigator.serviceWorker.controller); }, null, { timeout: 20000, what: 'the worker' });
  local.signal(false);
  await ctx.setOffline(true);
  await me.openCard('Soulwax');
  const before = (await local.doc()).festivals[FID].selections.Soulwax?.Ana || 0;
  await me.more();
  await me.note('no signal here, but this should arrive');
  await me.dot('offline');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#wall-root .card', { state: 'visible' });
  assert.equal(await page.evaluate(() => navigator.onLine), false, 'the phone knows it has no signal');
  await me.looksWhole('opened again with no signal');
  if (!await page.locator('#artist-sheet').count()) await me.openCard('Soulwax');
  assert.match(await page.locator('#artist-sheet').innerText(), /this should arrive/, 'the note is still on the phone');
  assert.equal(notesOn((await local.doc()).festivals[FID], 'Soulwax').length, 0, 'and not with the crew yet');
  local.signal(true);
  await ctx.setOffline(false);
  await inCrew(local, 'the pick and the note', (f) => (f.selections.Soulwax?.Ana || 0) !== before && notesOn(f, 'Soulwax').length === 1);
  await me.dot('online');
});
