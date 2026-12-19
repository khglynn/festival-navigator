// Photos and pins in notes, in the real app and a real engine (2026-12-18):
// the whole road a friend's map travels. Picked with the +, shrunk, sent to
// storage, then to the crew; drawn in its thread; pinned at the top of the day
// the wall opens on; opened full screen; and, with no signal, kept until there
// is some. Storage and the server are stand-ins here: the bytes' own road is
// tests/browser/attach.test.mjs and the server's is tests/note-files.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '../helpers/static-server.mjs';
import { launchBrowser, launchWebkit, motionDone, NO_BROWSER } from '../helpers/browser.mjs';
import { deepMerge } from '../../js/merge.js';
import { validateIncoming } from '../../api/_lib/crew-shared.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FID = 'portola-2026';
const server = await serveStatic(ROOT);
const engines = [['Chromium', await launchBrowser()], ['WebKit', await launchWebkit()]];
test.after(async () => { for (const [, b] of engines) if (b) await b.close(); await server.close(); });

async function phone(browser) {
  const CREW = randomBytes(20).toString('base64url'); // a made-up crew, never a real link
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript(([t, fid]) => {
    localStorage.setItem('fn_welcome_v1', '1');
    localStorage.setItem('fn_tap_news_v1', '1');
    localStorage.setItem('fn_crews_v3', JSON.stringify([{ token: t, name: 'Photo Crew' }]));
    localStorage.setItem(`fn_me_v3_${t}`, 'Kevin');
    localStorage.setItem(`fn_crew_fest_v3_${t}`, fid);
  }, [CREW, FID]);
  const it = { stored: {}, refused: [], faults: [], doc: {
    v: 4, meta: { name: 'Photo Crew', inviteFestId: FID }, spotify: {}, affinity: {},
    people: { Kevin: { colorIndex: 0 }, Maya: { colorIndex: 3 } }, festivals: { [FID]: { selections: {} } },
  } };
  const json = (r, body, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await ctx.route('**/api/**', (r) => json(r, {}, 503));
  await ctx.route('**/api/crew**', (r) => {
    if (r.request().method() === 'POST') {
      const { data } = r.request().postDataJSON();
      const ok = validateIncoming(data);
      if (!ok.ok) it.refused.push(ok.error); else it.doc = deepMerge(it.doc, data);
    }
    return json(r, it.doc);
  });
  await ctx.route('**/api/file', (r) => {
    const q = r.request().postDataJSON();
    const at = (id) => `${server.origin}/__files/${id}`;
    if (q.op === 'put') return json(r, { put: at(q.file.id), preview: at(`${q.file.id}.p`) });
    return json(r, { until: Date.now() + 36e5, urls: Object.fromEntries(q.files.map((f) => [f.id, { url: at(f.id), preview: at(`${f.id}.p`) }])) });
  });
  await ctx.route('**/__files/**', (r) => {
    const id = r.request().url().split('/__files/')[1];
    if (r.request().method() === 'PUT') { it.stored[id] = r.request().postDataBuffer(); return r.fulfill({ status: 200, body: '{}' }); }
    return it.stored[id] ? r.fulfill({ contentType: 'image/jpeg', body: it.stored[id] }) : r.fulfill({ status: 404, body: '' });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => it.faults.push(String(e)));
  await page.goto(`${server.origin}/#g=${CREW}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelectorAll('#wall-root .card').length > 0);
  const jpg = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1200; c.height = 1600;
    const g = c.getContext('2d');
    g.fillStyle = '#264'; g.fillRect(0, 0, 1200, 1600);
    return c.toDataURL('image/jpeg').split(',')[1];
  });
  it.photo = { name: 'IMG_1.HEIC', mimeType: 'image/heic', buffer: Buffer.from(jpg, 'base64') }; // an iPhone's own mislabel
  it.notes = () => Object.entries(it.doc.festivals[FID].notes?.fest || {}).map(([id, n]) => ({ id, ...n }));
  return { ctx, page, it };
}
const until = async (ok, what) => {
  for (let i = 0; i < 300; i++) { if (ok()) return; await new Promise((r) => { setTimeout(r, 100); }); }
  assert.fail(`never: ${what}`);
};
async function add(page, photo, words, { pin = false } = {}) {
  const box = page.locator('#artist-sheet .composer-wrap');
  await box.locator('input[type=file]').setInputFiles(photo);
  await box.locator('.f-strip', { hasText: 'Location removed' }).waitFor({ timeout: 30000 });
  await box.locator('textarea').fill(words);
  if (pin) await box.locator('.n-pinner').tap();
  await box.locator('.btn-tonal').tap();
}

for (const [name, browser] of engines) {
  test(`${name}: a map goes from the + to the top of the wall, and opens from there`, { skip: browser ? false : NO_BROWSER }, async () => {
    const { ctx, page, it } = await phone(browser);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: /^Notes/ }).first().tap();
    await page.waitForSelector('#artist-sheet');
    await motionDone(page);
    await add(page, it.photo, 'Map. Meet at the big tree', { pin: true });
    await until(() => it.notes().length === 1, 'the note reaches the crew');
    const [note] = it.notes();
    assert.deepEqual([note.file.k, note.file.w, note.file.h], ['photo', 1200, 1600]);
    assert.equal(it.stored[note.file.id].length, note.file.n, 'the note counts the bytes it stored');
    assert.equal(it.stored[`${note.file.id}.p`].length, note.file.pn);
    assert.equal(it.doc.festivals[FID].pins[note.id].by, 'Kevin');
    const row = page.locator('#artist-sheet .n-note').first();
    assert.equal(await row.locator('.n-pinned').innerText(), 'Pinned by you');
    await row.locator('.n-file-open img:not(.coming)').waitFor();

    // Full screen over its thread: one Back is the thread, the next the wall.
    await row.locator('.n-file-open').tap();
    await page.waitForSelector('#file-view');
    await page.goBack();
    await page.waitForSelector('#file-view', { state: 'detached' });
    assert.equal(await page.locator('#artist-sheet').count(), 1);
    await page.goBack();
    await page.waitForSelector('.sheet', { state: 'detached' });

    // On the wall it is a tile over the opening day, and a tap is the map.
    const tile = page.locator('.day-block > .pins .pin-tile').first();
    assert.equal(await tile.locator('.pin-title').innerText(), 'Map');
    await tile.tap();
    await page.waitForSelector('#file-view');
    await motionDone(page);
    const fits = await page.evaluate(() => {
      const p = document.querySelector('.v-pic').getBoundingClientRect(), s = document.querySelector('.v-stage').getBoundingClientRect();
      return p.width > 100 && p.top >= s.top - 1 && p.bottom <= s.bottom + 1 && p.left >= -1 && p.right <= innerWidth + 1;
    });
    assert.ok(fits, 'the whole map is on screen at rest');
    // Its Reply is the thread, standing at it with the field open.
    await page.locator('.v-doors button').first().tap();
    await page.waitForSelector('#artist-sheet .n-inline textarea');
    await motionDone(page);
    assert.ok(await page.evaluate(() => document.activeElement === document.querySelector('#artist-sheet .n-inline textarea')),
      'the reply field has the caret, no second tap');
    // Typing in the sheet's own box instead, a repaint (this save) leaves the
    // caret where it is: the reply field never takes it back.
    const foot = page.locator('#artist-sheet .composer-foot textarea');
    await foot.tap();
    await foot.fill('See you there');
    await page.locator('#artist-sheet .composer-foot .btn-tonal').tap();
    await until(() => it.notes().length === 2, 'the second note reaches the crew');
    assert.ok(await page.evaluate(() => !document.activeElement.closest('.n-inline')), 'the caret stays out of the reply field');
    assert.deepEqual([it.refused, it.faults], [[], []]);
    await ctx.close();
  });

  test(`${name}: with no signal a photo waits in its thread, and goes by itself when there is some`, { skip: browser ? false : NO_BROWSER }, async () => {
    const { ctx, page, it } = await phone(browser);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: /^Notes/ }).first().tap();
    await page.waitForSelector('#artist-sheet');
    await motionDone(page);
    await page.evaluate(() => import('/js/v3/attach.js')); // the phone has the app's own files already
    await ctx.setOffline(true);
    await add(page, it.photo, 'From the field');
    await page.locator('.n-sending', { hasText: 'Waiting for signal' }).waitFor();
    assert.equal(it.notes().length, 0);
    await ctx.setOffline(false);
    await until(() => it.notes().length === 1, 'the note goes by itself');
    await page.waitForFunction(() => !document.querySelector('.n-sending'));
    assert.equal(await page.locator('#artist-sheet .n-text', { hasText: 'From the field' }).count(), 1, 'once, not twice');
    assert.deepEqual([it.refused, it.faults], [[], []]);
    await ctx.close();
  });
}
