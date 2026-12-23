// No screen is cut off by the phone (2026-12-21). Kevin opened the app on his
// iPhone and the first screen's top was under the clock: "we should be
// catching that stuff". This walks every screen, sheet and menu on five
// iPhones, upright and on their side, with each phone's real edges
// (tests/helpers/iphone.mjs), and fails on any word, picture or control drawn
// under the clock, the island or the home indicator.
//
// A new screen, sheet or menu is a line in SCENES. To see what the walk sees:
//   FN_SHOTS=/some/folder node --test tests/browser/safe-area.test.mjs
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '../helpers/static-server.mjs';
import { fontsIn, launchBrowser, motionDone, NO_BROWSER } from '../helpers/browser.mjs';
import { cutOff, IPHONES, viewportOf, wearEdges } from '../helpers/iphone.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CREW = JSON.parse(readFileSync(path.join(ROOT, 'tests/fixtures/plan-crew-acl.json'), 'utf8')); // made-up people
const FID = 'acl-2026';
const LIVE = new Date('2026-10-10T16:00:00-05:00'); // sets playing: the NOW tab, Our plan and a now line are all up
const SHOTS = process.env.FN_SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const server = await serveStatic(ROOT);
const browser = await launchBrowser();
test.after(async () => { if (browser) await browser.close(); await server.close(); });

async function openPhone(phone, held) {
  const token = randomBytes(20).toString('base64url'); // made up, never a real link
  const ctx = await browser.newContext({
    viewport: viewportOf(phone, held), hasTouch: true, isMobile: true, deviceScaleFactor: SHOTS ? 2 : 1,
    timezoneId: 'America/Chicago', serviceWorkers: 'block', reducedMotion: 'reduce',
  });
  const doc = {
    v: 4, meta: { name: 'Crew', inviteFestId: FID }, spotify: {}, affinity: {},
    people: Object.fromEntries(CREW.members.map((n, i) => [n, { colorIndex: i }])),
    festivals: { [FID]: { selections: structuredClone(CREW.picks), notes: { fest: { n1: { author: CREW.members[1], text: 'Meet at the big tree', ts: LIVE.getTime() - 6e5 } } } } },
  };
  const json = (r, body, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await ctx.route('**/api/**', (r) => json(r, {}, 503));
  await ctx.route('**/api/crew**', (r) => (r.request().method() === 'GET' ? json(r, doc) : json(r, {}, 503)));
  await ctx.route('**/api/festival-add**', (r) => json(r, { festivals: [] }));
  await ctx.route('**/fn-i/**', (r) => r.fulfill({ status: 200, body: '{}' }));
  await ctx.addInitScript(([t, f, me]) => {
    if (location.protocol === 'about:') return; // the blank page between two opens has no storage
    const many = Array.from({ length: 12 }, (_, i) => ({ token: `madeupcrew${i}_0123456789`, name: `Crew ${i + 1}` }));
    localStorage.setItem('fn_crews_v3', JSON.stringify([{ token: t, name: 'Crew' }, ...many]));
    localStorage.setItem(`fn_me_v3_${t}`, me);
    localStorage.setItem(`fn_crew_fest_v3_${t}`, f);
    for (const c of many) { localStorage.setItem(`fn_me_v3_${c.token}`, me); localStorage.setItem(`fn_crew_fest_v3_${c.token}`, f); }
    localStorage.setItem('fn_coach_v1', '1');
    localStorage.setItem('fn_welcome_v1', '1');
    localStorage.setItem('fn_errlog_off_v1', '1');
  }, [token, FID, CREW.me]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const faults = [];
  page.on('pageerror', (e) => faults.push(String(e)));
  await page.clock.setFixedTime(LIVE);
  await wearEdges(page, phone[held]);
  const go = async (hash, ready) => {
    await page.goto('about:blank');
    await page.goto(`${server.origin}/${hash}`, { waitUntil: 'load' });
    await page.waitForSelector(ready, { state: 'visible', timeout: 15000 });
    await fontsIn(page);
  };
  return { ctx, page, faults, go, wall: () => go(`#g=${token}&f=${FID}`, '#wall-root .card') };
}

const scrollTo = (page, where) => page.evaluate((w) => {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  window.scrollTo(0, w === 'end' ? max : w === 'middle' ? max * 0.4 : 0);
}, where);
// The door that is showing: the dock's on a phone held up, the rail's on its side.
const bar = (page, name) => page.locator(`#dock-${name}:visible, #rail-${name}:visible`).first();
const closeSheet = async (page) => { await page.locator('.sheet .sheet-close:visible').first().tap(); await page.waitForSelector('.sheet', { state: 'detached' }); };
// Screens no made-up crew can be walked to are shown as they stand in the page.
const showOnly = (page, id) => page.evaluate((s) => {
  for (const el of document.querySelectorAll('#screens > div')) el.style.display = el.id === s ? '' : 'none';
  window.scrollTo(0, 0);
}, id);

const SCENES = [
  ['your-festivals', async ({ go }) => { await go('', '#screen-landing'); }],
  ['your-festivals-end', async ({ page }) => { await scrollTo(page, 'end'); }],
  ['add-festivals', async ({ go, page }) => { await go('#new', '#create-fests .fest-row'); await scrollTo(page, 'top'); }],
  ['add-festivals-scrolled', async ({ page }) => { await scrollTo(page, 'middle'); }],
  ['add-festivals-picked', async ({ page }) => { await scrollTo(page, 'top'); await page.locator('#create-fests .fest-row').first().tap(); await page.waitForSelector('.create-foot.on'); }],
  ['add-festivals-end', async ({ page }) => { await scrollTo(page, 'end'); }],
  ['your-name', async ({ page }) => { await page.evaluate(() => { document.getElementById('create-step-1').style.display = 'none'; document.getElementById('create-step-2').style.display = 'flex'; }); await scrollTo(page, 'top'); }],
  ['join', async ({ page }) => { await showOnly(page, 'screen-join'); }],
  ['bad-link', async ({ go }) => { await go('#g=cut', '#screen-badlink'); }],
  ['error', async ({ page }) => { await showOnly(page, 'screen-error'); }],
  ['wall-live', async ({ wall, page }) => { await wall(); await page.waitForSelector('#plan:not([hidden])'); }], // opens on the now line
  ['wall-top', async ({ page }) => {
    await scrollTo(page, 'top');
    await settle(page);
    const row = await page.evaluate(() => {
      const r = document.querySelector('#plan .plan-row.tagged').getBoundingClientRect();
      return !!document.elementFromPoint(r.left + r.width * 0.3, r.top + 14)?.closest('.plan-row.tagged');
    });
    assert.ok(row, 'Our plan at rest shows its row');
  }],
  ['wall-day', async ({ page }) => { // a day tab's landing: the head clear of whatever is pinned
    await page.locator('#dock-days .day-tab:visible, #rail-days .day-tab:visible').nth(2).tap();
    await settle(page);
    const head = await page.evaluate(() => {
      const pins = [...document.querySelectorAll('.day-rail')].filter((n) => n.getClientRects().length).map((n) => n.getBoundingClientRect().bottom);
      const under = Math.max(0, ...pins);
      return Math.min(...[...document.querySelectorAll('.day-block')].map((b) => b.getBoundingClientRect().top - under).filter((d) => d > -30));
    });
    assert.ok(head >= 0 && head < 200, `a day lands under the pinned bars, not behind them (${head})`);
  }],
  ['people-menu', async ({ page }) => { await bar(page, 'you').tap(); await page.waitForSelector('.hl-pop:visible'); }],
  ['show-menu', async ({ page }) => { await bar(page, 'you').tap(); await bar(page, 'fest-link').tap(); await page.waitForSelector('.sort-pop:visible'); }],
  ['wall-end', async ({ page }) => { await page.keyboard.press('Escape'); await scrollTo(page, 'end'); }],
  ['plan-open', async ({ page, held, phone }) => {
    await scrollTo(page, 'top');
    const door = await page.locator(held === 'side' && phone.h >= 720 ? '#plan .plan-row.tagged' : '#plan .plan-grab').first().boundingBox();
    await page.touchscreen.tap(door.x + door.width * 0.4, door.y + door.height / 2);
    await page.waitForSelector('#plan[data-state="open"]');
  }],
  ['artist-sheet', async ({ wall, page }) => { await wall(); await page.waitForSelector('#plan:not([hidden])'); await page.locator('#wall-root .card:visible').first().tap(); await page.waitForSelector('#artist-sheet'); }],
  ['notes', async ({ page }) => { await closeSheet(page); await scrollTo(page, 'top'); await page.locator('#notes-chip').tap(); await page.waitForSelector('.sheet'); }],
  ['invite', async ({ page }) => { await closeSheet(page); await bar(page, 'you').tap(); await page.locator('.hl-pop:visible [data-act="invite"]').tap(); await page.waitForSelector('.invite-sheet'); }],
  ['pick-as', async ({ page }) => { await closeSheet(page); await bar(page, 'you').tap(); await page.locator('.hl-pop:visible [data-act="pick-as"]').tap(); await page.waitForSelector('.join-shelf'); }],
  ['welcome', async ({ wall, page }) => {
    await wall();
    await page.evaluate(async () => {
      const { showWelcome, welcomeCopy } = await import('/js/v3/welcome.js');
      showWelcome(document.getElementById('screen-app'), { copy: welcomeCopy({ crewName: 'Crew', festName: 'ACL', people: ['Ada', 'Bo'] }), onGotIt() {}, onHow() {}, onJoin() {} });
    });
    await page.waitForSelector('#welcome-card');
  }],
  ['toast', async ({ wall, page }) => { await wall(); await page.evaluate(async () => { const { showToast } = await import('/js/v3/wall.js'); showToast(document.getElementById('toast-root'), 'Copied', 60000); }); }],
  ['photo', async ({ page }) => {
    await page.evaluate(async () => {
      document.getElementById('toast-root').textContent = '';
      const { openViewer } = await import('/js/v3/viewer.js');
      const a = document.createElement('span'); a.className = 'avatar'; a.textContent = 'B';
      openViewer({ note: { text: 'The map', file: { id: 'x', k: 'photo', w: 1200, h: 1600 } }, ctx: { lowPower: true }, who: 'Ben', when: '10m', avatar: a, replies: 0, pinned: false, onThread() {}, onPin() {}, onClose() {} });
    });
    await page.waitForSelector('#file-view');
  }],
  ['settings', async ({ wall, page }) => { await wall(); await scrollTo(page, 'top'); await page.locator('#gear-btn').tap(); await page.waitForSelector('#settings-main'); }],
  ['import', async ({ page }) => { await page.getByText(/^Import from the/).tap(); await page.waitForSelector('.import-sheet'); }],
  ['settings-scrolled', async ({ page }) => { await closeSheet(page); await scrollTo(page, 'middle'); }],
  // What a button opens in place, which no walk had opened (2026-12-23).
  ...['Rename me', 'Change color', 'Rename'].map((words) => [`settings-${words}`, async ({ page }) => {
    const door = page.locator('#settings-main').getByText(words, { exact: true });
    await door.tap();
    await door.evaluate((n) => n.scrollIntoView({ block: 'center' }));
  }]),
  ['settings-member', async ({ page }) => { await page.locator('#settings-main .person-chip').last().tap(); }],
  ['settings-end', async ({ page }) => { await scrollTo(page, 'end'); }],
  ...['how', 'add-fest', 'bulk', 'export', 'day-image', 'spotify'].map((key) => [`settings-${key}`, async ({ page }) => {
    await page.evaluate(async (k) => { const s = await import('/js/v3/settings.js'); s.openSubviewByKey(`sub:${k}`, {}, {}); }, key);
  }]),
];

async function settle(page) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await motionDone(page);
}

// Three phones at a time: each walk is mostly waiting for its own page.
describe('the phone\'s edges', { concurrency: 3 }, () => {
for (const phone of IPHONES) {
  for (const held of ['up', 'side']) {
    test(`iPhone ${phone.name}, ${held === 'up' ? 'upright' : 'on its side'}: nothing is under its edges or off its side`, { skip: browser ? false : NO_BROWSER }, async () => {
      const it = { ...await openPhone(phone, held), held, phone };
      const bad = [];
      try {
        for (const [name, go] of SCENES) {
          try { await go(it); await settle(it.page); } catch (e) { bad.push(`${name}: could not get there: ${String(e.message).split('\n').slice(0, 3).join(' | ')}`); if (!SHOTS) break; continue; }
          if (SHOTS) await it.page.screenshot({ path: path.join(SHOTS, `${phone.w}-${held}-${name}.png`) });
          const cut = await cutOff(it.page, phone[held]);
          bad.push(...cut.slice(0, 4).map((c) => `${name}: ${c.what} "${c.text}" is ${c.by}px ${c.side === 'side' ? 'off the side of the screen' : `under the ${c.side} edge`} (${c.at})`));
          if (cut.length > 4) bad.push(`${name}: and ${cut.length - 4} more`);
        }
        assert.deepEqual(it.faults, [], 'no page errors on the walk');
        assert.equal(bad.length, 0, `\n  ${bad.join('\n  ')}`);
      } finally { await it.ctx.close(); }
    });
  }
}
});
