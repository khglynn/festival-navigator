// The sample crew in a real browser: somebody who just walked in is one tap
// from the app at its best, and nothing they do there reaches the server, a
// real crew, or what the phone already holds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startLocal } from '../../scripts/local.mjs';
import { launchBrowser, launchWebkit, NO_BROWSER } from '../helpers/browser.mjs';
import { withPhones } from '../helpers/friend.mjs';
import { SAMPLE_ADDRESS, SAMPLE_FEST, SAMPLE_TOKEN } from '../../js/sample-crew.js';

const engines = { Chromium: await launchBrowser(), WebKit: await launchWebkit() };
test.after(async () => { for (const b of Object.values(engines)) if (b) await b.close(); });
const walk = (engine, name, fn, opts = {}) => test(`${engine}: ${name}`, { skip: engines[engine] ? false : NO_BROWSER }, async () => {
  const local = await startLocal({ quiet: true, ...opts });
  try { await withPhones(engines[engine], local, fn); } finally { await local.close(); }
});
const kept = (page) => page.evaluate(() => Object.fromEntries(Object.entries({ ...localStorage }).filter(([k]) => /^fn_(crews|active|me|person|crew_doc|crew_pending|crew_fest|welcome)/.test(k)).sort()));
const inTheSample = async (page) => {
  await page.waitForSelector('#wall-root .card', { state: 'visible' });
  await page.waitForFunction(() => window.__fnSample === true && document.getElementById('dock-fest-name').textContent === 'SAMPLE');
};

for (const engine of Object.keys(engines)) {
  walk(engine, 'one tap from an empty first page is Saturday night, and you can join in', async (local, phone) => {
    const { page, ...me } = await phone();
    const asked = [];
    page.on('request', (r) => { if (/\/api\//.test(r.url())) asked.push(`${r.method()} ${r.url()}`); });
    await me.open('/', '#screen-landing');
    await me.looksWhole('the first page');
    await page.locator('.sample-row').tap();
    await inTheSample(page);
    const counted = []; // from here on: the first page's own count goes as it leaves
    page.on('request', (r) => { if (/\/fn-i\//.test(r.url())) counted.push(r.postData()); });
    await page.waitForSelector('#welcome-card');
    assert.match(await page.locator('#welcome-card').textContent(), /A sample crew.*the friends are made up/s);
    await me.looksWhole('the sample, just opened');
    assert.equal(await page.locator('.now-line').first().isVisible(), true, 'the night is going on');
    await page.getByRole('button', { name: 'Look around' }).tap();
    await page.waitForSelector('#welcome-card', { state: 'detached' });

    await me.openCard('Fatboy Slim');
    await me.more(2);
    await me.note('I’m with Theo');
    await page.locator('#artist-sheet').getByText('I’m with Theo').waitFor();
    assert.equal(await page.locator('#artist-sheet .f-add').first().isVisible(), false, 'no photo leaves a visitor’s phone');
    await me.looksWhole('a card and its notes');
    await me.closeSheet();
    await me.dot('online'); // the pretend server took it
    assert.match(await page.locator('#wall-root .card[data-artist="Fatboy Slim"]').first().getAttribute('aria-label'), /picked ×2, picked by 4 others, 4 notes/);
    assert.deepEqual(asked, [], 'and the real one was never asked');
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.deepEqual(counted, [], 'nor is a pretend pick counted as somebody’s');

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForSelector('#sample-strip', { state: 'visible' });
    assert.equal(await page.locator('#gear-btn').isVisible(), false);
    await me.looksWhole('the top of the sample');
    assert.equal(new URL(page.url()).search, '?sample', 'its address is the one to send on');

    await me.reload();
    await inTheSample(page);
    await me.openCard('Fatboy Slim');
    assert.equal(await page.locator('#artist-sheet').getByText('I’m with Theo').count(), 0, 'a reload starts it over');
  }, { seed: false });

  walk(engine, 'a friend with a crew of their own looks at it, and theirs is as they left it', async (local, phone) => {
    const { page, ...me } = await phone();
    await me.asMember('Ana');
    await me.dot('online');
    const mine = await kept(page);
    const crew = await local.doc();
    await me.open('/?sample', '#wall-root .card');
    await inTheSample(page);
    await page.locator('.welcome-join').waitFor();
    await page.getByRole('button', { name: 'Look around' }).tap();
    await page.waitForSelector('#welcome-card', { state: 'detached' });
    await me.openCard('Robyn');
    await me.more();
    await me.closeSheet();
    await me.dot('online');
    assert.equal(await page.evaluate(() => window.indexedDB), undefined, 'a photo waiting to go isn’t the sample’s to send');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('#fest-list-btn').tap();
    await page.waitForFunction(() => !window.__fnSample && !!document.querySelector('#wall-root .card')?.offsetParent);
    assert.equal(await page.locator('#dock-fest-name').textContent(), 'PORTOLA ’26'.replace('’', '\''), 'back on their own wall');
    assert.deepEqual(await kept(page), mine, 'nothing on the phone moved');
    assert.deepEqual(await local.doc(), crew, 'nor in the crew');
    await page.goBack();
    await inTheSample(page); // Back is the sample again, not a first page at its address
  });

  walk(engine, 'every way back into it is the sample, and every way out is a page of its own', async (local, phone) => {
    const { page, ...me } = await phone();
    const sent = [];
    await page.exposeFunction('sent', (what) => { sent.push(what); });
    await page.addInitScript(() => { Object.defineProperty(navigator, 'share', { configurable: true, value: async (what) => window.sent(what) }); });
    // What an old build leaves in the address bar.
    await me.open(`/f/${SAMPLE_FEST}#g=${SAMPLE_TOKEN}&f=${SAMPLE_FEST}`, '#wall-root .card');
    await inTheSample(page);
    const { pathname, search, hash } = new URL(page.url());
    assert.equal(pathname + search + hash, SAMPLE_ADDRESS);
    await page.getByRole('button', { name: 'Look around' }).tap();
    await page.waitForSelector('#welcome-card', { state: 'detached' });

    // A second start of the same page, as after a lost signal.
    await page.evaluate(() => { document.querySelector('#wall-root .card').dataset.was = 'first'; window.dispatchEvent(new HashChangeEvent('hashchange')); });
    await page.waitForFunction(() => !document.querySelector('#wall-root .card[data-was]') && !!document.querySelector('#wall-root .card')?.offsetParent);
    await inTheSample(page);

    await page.locator('#dock-fest-link').tap();
    await page.getByRole('option', { name: 'Share the link' }).tap();
    await page.waitForFunction(() => document.body.dataset.busy !== 'show-menu');
    assert.deepEqual(sent.map(({ text, url }) => [text, url.replace(local.origin, '')]), [['Have a look around: a real festival, and a made-up crew.', SAMPLE_ADDRESS]]);
    assert.equal(await page.locator('.plan-share').count(), 0, 'nobody’s picks to send');

    await page.evaluate(() => { location.hash = '#new'; });
    await page.waitForFunction(() => !window.__fnSample && !!document.querySelector('#create-fests .fest-row')?.offsetParent);
    assert.deepEqual(await kept(page), {}, 'and the sample left nothing behind');
  }, { seed: false });

  walk(engine, '“Start your own” is the real app again', async (local, phone) => {
    const { page, ...me } = await phone();
    await me.open('/?sample', '#wall-root .card');
    await inTheSample(page);
    await page.locator('.welcome-join').tap();
    await page.waitForSelector('#create-fests .fest-row', { state: 'visible' });
    assert.deepEqual(await page.evaluate(() => [!!window.__fnSample, typeof window.indexedDB, new Date().getMonth()]), [false, 'object', 8], 'its own storage, and its own clock (the tests’)');
    assert.deepEqual(await kept(page), {}, 'and the sample left nothing behind');
  }, { seed: false });
}

walk('Chromium', 'a phone that stays offline sends no report and no count from the sample either', async (local, phone) => {
  const { page, ctx, ...me } = await phone();
  await ctx.addInitScript(() => { if (location.protocol !== 'about:') localStorage.setItem('fn_settings_v1', JSON.stringify({ stayOffline: true, lowPower: true })); });
  await me.open('/?sample', '#wall-root .card');
  await inTheSample(page);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('fn_settings_v1'))), { lowPower: true, crashReports: false });
}, { seed: false });

walk('Chromium', 'a browser that won’t let the sample stand in opens the ordinary app instead', async (local, phone) => {
  const { page, ctx, ...me } = await phone();
  await ctx.addInitScript(() => { const s = window.sessionStorage; Object.defineProperty(window, 'sessionStorage', { configurable: false, get: () => s }); });
  await me.open('/?sample', '#screen-landing');
  assert.equal(await page.evaluate(() => window.__fnSample), undefined);
  assert.deepEqual(await page.evaluate(() => Object.keys({ ...localStorage }).filter((k) => /sample/.test(k))), [], 'and the storage it swapped first is the phone’s own again');
}, { seed: false });
