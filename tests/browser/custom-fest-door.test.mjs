// A festival the crew researched and saved has a door (v119, 2026-10-30).
// Settings' "Your festivals" listed only festivals the crew doc names, and the
// doc names one only after someone picks in it, so a custom saved a moment ago
// had no row anywhere: "Saved — find it under Your festivals" pointed at
// nothing, and Freaky Deaky had to be opened by hand. Now the crew's customs
// have rows, and a save goes straight to the festival it saved. Real clicks.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '../helpers/static-server.mjs';
import { launchBrowser, launchWebkit, NO_BROWSER, motionDone } from '../helpers/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const server = await serveStatic(ROOT);
const browser = await launchBrowser();
const webkit = await launchWebkit();
test.after(async () => {
  for (const b of [browser, webkit]) if (b) await b.close();
  await server.close();
});
const skip = browser ? false : NO_BROWSER;

const TOKEN = 'customfestdoorcontract12'; // a made-up crew
const FID = 'portola-2026';
const custom = (id, name) => ({
  id, name, year: "'26", status: 'lineup', subtitle: 'Expo Center', location: 'Austin, TX', dates: 'Oct 30-31, 2026',
  artists: [{ name: 'Restricted', day: 'Saturday' }, { name: 'Hannah Laing', day: 'Friday' }],
});

// shareKept: what the server says when a save asked for everyone (false is a
// full day, or the tables not on the database yet).
async function wallPhone({ saved = [], research = null, readFailsAfterSave = false, shareKept = true, on = browser } = {}) {
  const ctx = await on.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
  await ctx.addInitScript(([t, f]) => {
    navigator.serviceWorker.register = () => Promise.resolve({ update: () => Promise.resolve() });
    localStorage.setItem('fn_crews_v3', JSON.stringify([{ token: t, name: 'Door Crew' }]));
    localStorage.setItem(`fn_me_v3_${t}`, 'Kevin');
    localStorage.setItem(`fn_crew_fest_v3_${t}`, f);
    localStorage.setItem('fn_welcome_v1', '1');
  }, [TOKEN, FID]);
  const doc = { v: 4, meta: { name: 'Door Crew', inviteFestId: FID }, spotify: {}, affinity: {}, people: { Kevin: { colorIndex: 0 } }, festivals: { [FID]: { selections: {} } } };
  const stored = [...saved];
  const posts = []; // every POST body the add sent, in order
  let savedOnce = false;
  await ctx.route('**/api/crew**', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(doc) }));
  await ctx.route('**/api/person**', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await ctx.route('**/api/festival-add**', async (route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      if (readFailsAfterSave && savedOnce) return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ festivals: stored }) });
    }
    const body = JSON.parse(req.postData() || '{}');
    posts.push(body);
    if (body.confirm) { stored.push(body.festival); savedOnce = true; return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ saved: true, id: body.festival.id, shared: body.share === true && shareKept }) }); }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidate: research, warnings: [], sources: [], gridNote: null, added: [] }) });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.goto(`${server.origin}/#g=${TOKEN}&f=${FID}`, { waitUntil: 'load' });
  await page.waitForSelector('#screen-app', { state: 'visible', timeout: 10000 });
  await page.waitForSelector('#wall-root .card', { timeout: 10000 });
  await motionDone(page);
  return { ctx, page, posts };
}

async function openSettings(page) {
  await page.click('#dock-fest-link');
  await page.waitForSelector('#dock-fest-wrap .sort-pop', { state: 'visible' });
  await motionDone(page);
  await page.locator('#dock-fest-wrap .sort-pop button.settings').first().click();
  await page.waitForSelector('#screen-settings', { state: 'visible' });
  await page.waitForSelector('#settings-main .back-btn', { state: 'visible' });
}

const onWallOf = (page, name) => page.waitForFunction((n) => document.getElementById('screen-settings').style.display === 'none'
  && document.title.startsWith(n), name, { timeout: 6000 });

test('a saved custom festival has a row in Your festivals, and the row opens it', { skip }, async () => {
  const { ctx, page } = await wallPhone({ saved: [custom('door-fest-2026', 'Door Fest')] });
  try {
    await openSettings(page);
    const row = page.locator('#settings-main .fest-row', { hasText: /DOOR FEST/ });
    assert.equal(await row.count(), 1, 'the crew\'s own festival is listed once under Your festivals');
    await row.first().click();
    await onWallOf(page, 'Door Fest');
  } finally { await ctx.close(); }
});

test('saving a researched festival makes it the current one: Settings comes back with it on top, one Back from its wall', { skip }, async () => {
  const { ctx, page } = await wallPhone({ research: custom('fresh-fest-2026', 'Fresh Fest') });
  try {
    await openSettings(page);
    await page.locator('#settings-main button', { hasText: /Research \+ add it to this board/ }).first().click();
    await page.fill('#settings-subview input[aria-label="Festival name"]', 'Fresh Fest 2026');
    await page.locator('#settings-subview button', { hasText: /^Research$/ }).click();
    await page.locator('#settings-subview button', { hasText: /Looks right/ }).click();
    await page.waitForFunction(() => {
      const main = document.getElementById('settings-main');
      const cur = main && main.querySelector('.settings-card.current');
      return main && getComputedStyle(main).display !== 'none' && cur && /FRESH FEST/.test(cur.textContent);
    }, null, { timeout: 6000 });
    await page.click('#settings-main .back-btn');
    await onWallOf(page, 'Fresh Fest');
  } finally { await ctx.close(); }
});

test('a save whose follow-up read fails still lands on the festival it saved (v119 review)', { skip }, async () => {
  const { ctx, page } = await wallPhone({ research: custom('flaky-fest-2026', 'Flaky Fest'), readFailsAfterSave: true });
  try {
    await openSettings(page);
    await page.locator('#settings-main button', { hasText: /Research \+ add it to this board/ }).first().click();
    await page.fill('#settings-subview input[aria-label="Festival name"]', 'Flaky Fest 2026');
    await page.locator('#settings-subview button', { hasText: /^Research$/ }).click();
    await page.locator('#settings-subview button', { hasText: /Looks right/ }).click();
    await page.waitForFunction(() => {
      const cur = document.querySelector('#settings-main .settings-card.current');
      return cur && /FLAKY FEST/.test(cur.textContent);
    }, null, { timeout: 6000 });
  } finally { await ctx.close(); }
});

// Add yours (2026-12-16): a festival saved from the add goes for everyone
// unless the crew unticks it, and one the list already has is offered before
// a lookup is spent. Real clicks.
async function openAdd(page) {
  await openSettings(page);
  await page.locator('#settings-main button', { hasText: /Research \+ add it to this board/ }).first().click();
}

// The save has landed: Settings is back and the festival on top is the one
// just saved. Settings' current card is on the page all along (the add only
// hides it), so the wait names the saved festival: Portola's card passes
// nothing. The switch runs after the save's answer, so the POST is recorded
// by then; the poll proves it rather than trusting the order.
async function savedAs(page, posts, nameRe) {
  await page.waitForFunction((src) => {
    const main = document.getElementById('settings-main');
    const cur = main && main.querySelector('.settings-card.current');
    return main && getComputedStyle(main).display !== 'none' && cur && new RegExp(src).test(cur.textContent);
  }, nameRe.source, { timeout: 6000 });
  const until = Date.now() + 2000;
  while (!posts.some((b) => b.confirm) && Date.now() < until) await new Promise((r) => setTimeout(r, 25));
  const saved = posts.find((b) => b.confirm);
  assert.ok(saved, 'the save was sent');
  return saved;
}

const NOT_SHARED = /Saved for your crew — it couldn’t go out for everyone this time/;

test('the save says share by default, an untick keeps it to the crew, and a share the server could not keep says so', { skip }, async () => {
  for (const [variant, untick, shareKept] of [['a', false, true], ['b', true, true], ['c', false, false]]) {
    const { ctx, page, posts } = await wallPhone({ research: custom(`share-fest-${variant}-2026`, 'Share Fest'), shareKept });
    try {
      await openAdd(page);
      await page.fill('#settings-subview input[aria-label="Festival name"]', 'Share Fest 2026');
      await page.locator('#settings-subview button', { hasText: /^Research$/ }).click();
      const row = page.locator('#settings-subview label', { hasText: /Add it for everyone/ });
      await row.waitFor({ state: 'visible' });
      assert.equal(await row.locator('input[type="checkbox"]').isChecked(), true, 'ticked to start');
      if (untick) await row.click();
      await page.locator('#settings-subview button', { hasText: /Looks right/ }).click();
      const saved = await savedAs(page, posts, /SHARE FEST/);
      assert.equal(saved.share, !untick);
      // Only a share that was asked for and not kept speaks; the toast is
      // written before the switch, so it is on the page by now.
      assert.equal(NOT_SHARED.test(await page.locator('#toast-root').textContent()), variant === 'c', `variant ${variant}`);
    } finally { await ctx.close(); }
  }
});

test('a festival the list has is "Already here" before any lookup, and Look it up anyway still looks', { skip }, async () => {
  const { ctx, page, posts } = await wallPhone({ research: custom('forrest-fest-2027', 'Forrest Fest') });
  try {
    await openAdd(page);
    await page.fill('#settings-subview input[aria-label="Festival name"]', 'electric forrest');
    await page.locator('#settings-subview button', { hasText: /^Research$/ }).click();
    const card = page.locator('#settings-subview .settings-card', { hasText: /Already here/ });
    await card.waitFor({ state: 'visible' });
    assert.match(await card.textContent(), /Electric Forest '27 is on the list/);
    assert.equal(posts.length, 0, 'no lookup spent');
    await card.locator('button', { hasText: /Look it up anyway/ }).click();
    await page.locator('#settings-subview button', { hasText: /Looks right/ }).waitFor({ state: 'visible' });
    assert.equal(posts.length, 1, 'one lookup, on purpose');
  } finally { await ctx.close(); }
});

for (const [engine, on] of [['Chromium', browser], ['WebKit', webkit]]) {
  test(`${engine}: Look it up anyway is an answer: finding that festival goes straight to the preview, and another one is still offered`, { skip: on ? false : NO_BROWSER }, async () => {
    const listed = (id, name) => ({ ...custom(id, name), year: "'27" });
    for (const [finds, asksAgain] of [[listed('electric-forest-2027', 'Electric Forest'), false], [listed('coachella-2027', 'Coachella'), true]]) {
      const { ctx, page, posts } = await wallPhone({ research: finds, on });
      try {
        await openAdd(page);
        await page.fill('#settings-subview input[aria-label="Festival name"]', 'electric forrest');
        const research = page.locator('#settings-subview button', { hasText: /^Research$/ });
        const card = page.locator('#settings-subview .settings-card', { hasText: /Already here/ });
        const save = page.locator('#settings-subview button', { hasText: /Looks right/ });
        await research.click();
        await card.locator('button', { hasText: /Look it up anyway/ }).click();
        if (asksAgain) {
          await card.getByText(/^Coachella '27 is on the list/).waitFor();
          assert.equal(await save.count(), 0, 'nobody has been asked about this one');
          continue;
        }
        await save.waitFor({ state: 'visible' });
        assert.equal(await card.count(), 0, 'not asked twice');
        assert.equal(await page.locator('#settings-subview').getByText('this copy stays with your crew').count(), 1, 'the preview says the list has it');
        // Looking again without leaving is the same answer.
        await page.locator('#settings-subview button', { hasText: /^Discard$/ }).click();
        await research.click();
        await save.waitFor({ state: 'visible' });
        assert.equal(posts.length, 2);
        await save.click();
        const saved = await savedAs(page, posts, /ELECTRIC FOREST/);
        assert.deepEqual([saved.festival.id, saved.share], ['electric-forest-2027-crew', false], 'the crew’s own copy, never sent for everyone');
      } finally { await ctx.close(); }
    }
  });
}

test('a lookup that finds a festival the list has offers it instead of a copy', { skip }, async () => {
  const { ctx, page, posts } = await wallPhone({ research: { ...custom('electric-forest-2027', 'Electric Forest'), year: "'27" } });
  try {
    await openAdd(page);
    await page.fill('#settings-subview input[aria-label="Festival name"]', 'that michigan forest one');
    await page.locator('#settings-subview button', { hasText: /^Research$/ }).click();
    const card = page.locator('#settings-subview .settings-card', { hasText: /Already here/ });
    await card.waitFor({ state: 'visible' });
    assert.equal(await page.locator('#settings-subview button', { hasText: /Looks right/ }).count(), 0);
    await card.locator('button', { hasText: /Show what it found/ }).click();
    await page.locator('#settings-subview button', { hasText: /Looks right/ }).click();
    const saved = await savedAs(page, posts, /ELECTRIC FOREST/);
    assert.equal(saved.festival.id, 'electric-forest-2027-crew', 'kept as the crew\'s own copy');
    assert.equal(saved.share, false, 'and never sent for everyone: the list already has it');
  } finally { await ctx.close(); }
});
