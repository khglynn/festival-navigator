// The App Store screenshots, drawn from the app's own code: the repo served
// as it is, a made-up crew of nine (tests/fixtures/plan-crew-nine.json, never
// real crew data) on Portola 2026, the clock held on its Saturday night, and
// every server call answered in the page so nothing reaches the live site.
//
//   node native/store/screenshots.mjs [out-dir]     (default: native/store/screenshots)
//
// Each shot is first drawn as the phone sees it (440 x 956 points at 3x, the
// 6.9-inch iPhone), then set on a page with its one line of caption
// (native/store/frame.html), at 1320 x 2868: the size App Store Connect asks
// for, and the one it scales down for every smaller iPhone. The captions are
// SHOTS below; the listing's words are native/store/listing.json.
import path from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '../../tests/helpers/static-server.mjs';
import { fontsIn, motionDone } from '../../tests/helpers/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || path.join(HERE, 'screenshots'));
const NINE = JSON.parse(readFileSync(path.join(ROOT, 'tests/fixtures/plan-crew-nine.json'), 'utf8'));
const FID = 'portola-2026';
const AT = new Date('2026-09-26T21:40:00-07:00'); // Saturday, 9:40 PM: Dog Blood on the Pier Stage
const PHONE = { width: 440, height: 956 };
// A city's season, a weekend in: the same crew with a few made-up picks on
// that weekend's shows (the first ones listed, whatever the season holds).
const CITY = 'austin-winter-2027';
const CITY_AT = new Date('2026-12-19T19:30:00-06:00');
const CITY_PICKS = (() => {
  const shows = JSON.parse(readFileSync(path.join(ROOT, `data/festivals/${CITY}.json`), 'utf8')).artists
    .filter((a) => a.date === '2026-12-19' || a.date === '2026-12-20').slice(0, 8);
  const who = [['Ana', 'Dot', 'Gus'], ['Ben'], ['Fay', 'Eli'], [], ['Cy', 'Hal', 'Ivy'], ['Gus'], [], ['Ana', 'Fay']];
  return Object.fromEntries(shows.map((s, i) => [s.name, Object.fromEntries((who[i] || []).map((n, j) => [n, j === 0 ? 4 : 2]))])
    .filter(([, p]) => Object.keys(p).length));
})();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A short made-up thread on the card the shelf shot opens (notes are keyed
// objects, author.ts.key, as notes.js writes them).
const note = (author, hhmm, text, re) => {
  const ts = new Date(`2026-09-26T${hhmm}:00-07:00`).toISOString();
  return [`${author}.${Date.parse(ts)}.s${hhmm.replace(':', '')}`, { author, ts, text, ...(re ? { re } : {}) }];
};
const FIRST = note('Ana', '18:12', 'Meet at the left speaker stack, 8:55. Dog Blood is the one set I am not missing.');
const NOTES = Object.fromEntries([
  FIRST,
  note('Fay', '18:20', 'In. Bringing the flag so you can find us.', FIRST[0]),
  note('Dot', '19:41', 'Soulwax is at 9:55 on Crane if anyone wants to bail early.'),
]);

const { chromium } = await import('playwright');
const browser = await chromium.launch({ headless: true });
const server = await serveStatic(ROOT);
mkdirSync(OUT, { recursive: true });

async function phone({ fid = FID, at = AT } = {}) {
  const token = randomBytes(20).toString('base64url'); // made up, never a real link
  const ctx = await browser.newContext({
    viewport: PHONE, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
    timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', colorScheme: 'dark',
  });
  const doc = {
    v: 4, meta: { name: 'Portola crew', inviteFestId: FID }, spotify: {}, affinity: {},
    people: Object.fromEntries(NINE.members.map((n, i) => [n, { colorIndex: i }])),
    festivals: {
      [FID]: { selections: NINE.picks, notes: { artist: { 'Dog Blood': NOTES } } },
      [CITY]: { selections: CITY_PICKS },
    },
  };
  await ctx.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await ctx.route('**/api/crew**', (r) => (r.request().method() === 'GET'
    ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(doc) })
    : r.fulfill({ status: 503, contentType: 'application/json', body: '{}' })));
  await ctx.route('**/fn-i/**', (r) => r.fulfill({ status: 200, body: '{}' }));
  await ctx.addInitScript(([t, fid]) => {
    localStorage.setItem('fn_crews_v3', JSON.stringify([{ token: t, name: 'Portola crew' }]));
    localStorage.setItem(`fn_me_v3_${t}`, 'Gus');
    localStorage.setItem(`fn_crew_fest_v3_${t}`, fid);
    localStorage.setItem('fn_welcome_v1', '1');
    localStorage.setItem('fn_welcome_joined_v1', '1');
    localStorage.setItem('fn_tap_news_v1', '1');
    localStorage.setItem('fn_settings_v1', JSON.stringify({ crashReports: false })); // errlog.js SETTINGS_KEY
  }, [token, fid]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await page.goto(`${server.origin}/#g=${token}&f=${fid}`, { waitUntil: 'load' });
  await fontsIn(page);
  await motionDone(page);
  await sleep(600);
  return { ctx, page };
}

const settle = async (page, within) => { await motionDone(page, within ? { within } : {}); await sleep(500); };
const tapCard = async (page, artist) => {
  const at = await page.evaluate((a) => {
    const el = document.querySelector(`#wall-root .card[data-artist="${a}"]`);
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + Math.min(r.height / 2, 30)) };
  }, artist);
  await page.touchscreen.tap(at.x, at.y);
};

// The shots, in the order the listing shows them. Captions use the app's
// words (picked / must / notes / fest); a title breaks only where its \n says.
const SHOTS = [
  {
    name: '1-board', title: 'Who’s going\nto what', sub: 'Every set, with your crew’s picks on it',
    draw: async (page) => {
      await page.mouse.move(220, 400);
      await page.mouse.wheel(0, -300); // up from NOW to the evening's run of picked sets
      await settle(page);
    },
  },
  {
    name: '2-notes', title: 'Plan it on the set', sub: 'Notes for your crew, right where they matter',
    draw: async (page) => {
      await tapCard(page, 'Dog Blood');
      await page.waitForSelector('#artist-sheet .sheet-card', { timeout: 6000 });
      await settle(page, '#artist-sheet');
    },
  },
  {
    name: '3-plan', title: 'Tonight, sorted', sub: 'The crew’s plan, stop by stop',
    draw: async (page) => {
      await page.waitForSelector('#plan[data-state="peek"]:not([hidden])', { timeout: 15000 });
      const g = await page.locator('#plan .plan-grab').boundingBox();
      await page.mouse.click(g.x + g.width / 2, g.y + g.height / 2);
      await settle(page, '#plan');
    },
  },
  {
    name: '4-city', title: 'Your city,\nall season', sub: 'Austin’s shows between the fests',
    fid: CITY, at: CITY_AT,
  },
];

const framer = await browser.newContext({ viewport: { width: 1320, height: 2868 }, deviceScaleFactor: 1 });
const frame = await framer.newPage();
const made = [];
for (const s of SHOTS) {
  const { ctx, page } = await phone({ fid: s.fid, at: s.at });
  if (s.draw) await s.draw(page);
  const png = await page.screenshot();
  await ctx.close();
  writeFileSync(path.join(OUT, `raw-${s.name}.png`), png);
  await frame.goto(`${server.origin}/native/store/frame.html`, { waitUntil: 'load' });
  await frame.evaluate(async ({ title, sub, src }) => {
    document.getElementById('title').textContent = title;
    document.getElementById('sub').textContent = sub;
    const img = document.getElementById('shot');
    img.src = src;
    await img.decode();
    await document.fonts.ready;
  }, { title: s.title, sub: s.sub, src: `data:image/png;base64,${png.toString('base64')}` });
  // JPEG: no alpha channel for App Store Connect to refuse.
  const file = path.join(OUT, `${s.name}.jpg`);
  await frame.screenshot({ path: file, type: 'jpeg', quality: 92 });
  made.push(file);
}

await browser.close();
await server.close();
console.log(made.join('\n'));
