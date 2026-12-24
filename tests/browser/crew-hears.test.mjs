// What one friend does and the next one sees, on the safe copy: a crew made for
// two festivals at once, a friend added by name, a note and its answers, a pick
// made on the way into a pocket. Two phones, one real server between them, and
// nothing typed into the test about what either should hear.
//
// Chrome only: what is checked is what reached the other phone, which is the
// same code in both engines (made-up-crew walks the joining itself in both).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startLocal } from '../../scripts/local.mjs';
import { launchBrowser, NO_BROWSER } from '../helpers/browser.mjs';
import { crewHas, FID, inCrew, notesOn, SATURDAY, withPhones } from '../helpers/friend.mjs';

const FESTIVALS = JSON.parse(readFileSync(new URL('../../data/festivals/index.json', import.meta.url), 'utf8'));
const browser = await launchBrowser();
test.after(async () => { if (browser) await browser.close(); });
const walk = (name, fn) => test(name, { skip: browser ? false : NO_BROWSER }, async () => {
  const local = await startLocal({ at: SATURDAY, quiet: true });
  try { await withPhones(browser, local, fn); } finally { await local.close(); }
});

// The phone picked up again: what the browser tells a page that is back on screen.
const pickedUp = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
// Press and hold, which is how a finger finds a note's Edit.
async function hold(page, what) {
  const box = await what.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
  await page.waitForSelector('.n-note.revealed');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

walk('two festivals added at once are two crews, each opens its own, and My link carries both to a new phone', async (local, phone) => {
  const { page, ...me } = await phone();
  await me.open('/', '#screen-landing');
  await page.locator('#landing-add').tap();
  const names = [];
  for (const i of [0, 1]) {
    const row = page.locator('#create-fests > .fest-row').nth(i);
    names.push(await row.locator('span').first().innerText());
    await row.tap();
  }
  const [first, second] = names.map((n) => FESTIVALS.find((f) => `${f.name} ${f.year}`.toLowerCase() === n.toLowerCase()));
  await page.locator('#create-go-multi').tap();
  await page.locator('#create-name-input').fill('Sam');
  await page.locator('#create-name-input').press('Enter');
  await page.getByText(/^2 festivals ready/).waitFor({ timeout: 15000 });
  const { rows } = await local.db.query('SELECT token, doc FROM crews WHERE token <> $1', [local.crew.token]);
  const crewOf = Object.fromEntries(rows.map(({ token, doc }) => [Object.keys(doc.festivals).join(), { token, doc }]));
  assert.deepEqual(Object.keys(crewOf).sort(), [first.id, second.id].sort(), 'a crew each');
  const { pid } = crewOf[first.id].doc.people.Sam;
  assert.ok(pid, 'made by a person, not only a name');
  for (const { doc } of Object.values(crewOf)) assert.deepEqual(doc.people, { Sam: { colorIndex: 0, pid } }, 'one Sam, in both');

  // The second one opens the second festival, and a pick there goes there.
  const rowOf = (p, name) => p.locator('#landing-fests .fest-row').filter({ hasText: name });
  await rowOf(page, second.name).tap();
  const card = page.locator('#wall-root .card').first();
  await card.waitFor();
  assert.equal((await page.locator('#fest-name').textContent()).toLowerCase(), second.name.toLowerCase());
  const artist = await card.getAttribute('data-artist');
  await me.openCard(artist);
  await me.more();
  await crewHas(local, 'a pick at the second festival', (d) => d.festivals[second.id]?.selections[artist]?.Sam === 1, crewOf[second.id].token);
  await me.closeSheet();

  await page.locator('#fest-list-btn').tap();
  await page.getByRole('button', { name: 'My link' }).tap();
  const link = await me.copied();
  const { page: newer, ...sam } = await phone();
  await sam.open(link.replace(local.origin, ''), '#landing-fests .fest-row');
  await newer.getByText('Welcome back, Sam').waitFor();
  assert.equal(new URL(newer.url()).hash, '', 'the key to everything is out of the address');
  const called = (f) => crewOf[f.id].doc.meta.name; // a phone that has never opened a crew knows only its name
  assert.deepEqual([await rowOf(newer, called(first)).count(), await rowOf(newer, called(second)).count()], [1, 1]);
  await rowOf(newer, called(second)).tap();
  await newer.locator(`#wall-root .card[data-artist="${artist}"]`).first().waitFor();
  await sam.settings();
  await sam.is('Sam');
});

walk('a friend added by name is in the crew, and their own link makes them that friend', async (local, phone) => {
  const { page, ...ana } = await phone();
  await ana.asMember('Ana');
  await ana.settings();
  await page.getByRole('button', { name: '+ Invite someone' }).tap();
  await page.locator('.inv-friend').tap();
  await page.getByLabel('Their name').fill('Zed');
  await page.getByRole('button', { name: 'Add', exact: true }).tap();
  await page.getByText('ZED IS IN').waitFor();
  const added = await crewHas(local, 'Zed', (d) => d.people.Zed);
  assert.ok(!Object.entries(added.people).some(([n, p]) => n !== 'Zed' && p.colorIndex === added.people.Zed.colorIndex), 'in a colour of his own');
  const link = await page.getByLabel('Zed\'s personal invite link').inputValue();

  const { page: his, ...zed } = await phone();
  await zed.open(link.replace(local.origin, ''), '#screen-join');
  assert.match(await his.locator('#join-people .fest-row').first().innerText(), /Zed[\s\S]*this link is yours/i);
  await his.locator('#join-people .fest-row').first().tap();
  await his.waitForSelector('#wall-root .card', { state: 'visible' });
  const doc = await crewHas(local, 'whose Zed is', (d) => d.people.Zed.pid);
  assert.equal(Object.keys(doc.people).length, 9, 'the same Zed, not a second one');
  const ok = his.locator('#welcome-card .btn-tonal');
  if (await ok.count()) await ok.tap();
  await his.reload({ waitUntil: 'load' });
  await zed.settings();
  await zed.is('Zed');
});

walk('a note, its answer, a change of words and a change of mind: each reaches the other phone', async (local, phone) => {
  const [{ page, ...ana }, { page: his, ...ben }] = [await phone({ moves: true }), await phone({ moves: true })];
  await Promise.all([ana.asMember('Ana'), ben.asMember('Ben')]);
  await ana.openCard('Kettama');
  await ana.note('front left, by the pole');
  await inCrew(local, 'the note', (f) => notesOn(f, 'Kettama').length === 1);
  // Ben's phone was on the wall already, and hears it when he picks it up.
  await pickedUp(his);
  await his.locator('#wall-root .card[data-artist="Kettama"]').filter({ has: his.locator('.chip-notes') }).first().waitFor();
  await ben.openCard('Kettama');
  await his.getByText('front left, by the pole').waitFor();
  await his.locator('#artist-sheet .n-door').tap();
  await his.getByLabel('Write a reply').fill('with you in ten');
  await his.getByLabel('Write a reply').press('Enter');
  await ben.more();
  await inCrew(local, 'the answer and the pick', (f) => notesOn(f, 'Kettama').length === 2 && f.selections.Kettama?.Ben);
  // Ana's card has been open all along.
  await pickedUp(page);
  await page.locator('#artist-sheet .n-reply').getByText('with you in ten').waitFor();

  const hers = (p) => p.locator('#artist-sheet .n-note:not(.n-reply)');
  const edit = async () => { await hold(page, hers(page).locator('.n-text')); await hers(page).getByRole('button', { name: 'Edit' }).tap(); };
  await edit();
  await page.getByLabel('Edit your note').fill('back right, by the bar');
  await page.getByLabel('Edit your note').press('Enter');
  await inCrew(local, 'the new words', (f) => notesOn(f, 'Kettama').some((n) => n.text === 'back right, by the bar'));
  await pickedUp(his);
  await his.getByText('back right, by the bar').waitFor();
  assert.equal(await his.getByText('front left, by the pole').count(), 0);

  await edit();
  await page.getByRole('button', { name: 'Delete' }).tap();
  await page.getByRole('button', { name: 'Sure?' }).tap();
  await inCrew(local, 'the note taken back', (f) => notesOn(f, 'Kettama').some((n) => n.deleted && !n.text));
  await pickedUp(his);
  await his.getByText('Ana removed this note').waitFor();
  assert.equal(await his.locator('#artist-sheet .n-reply').getByText('with you in ten').count(), 1, 'his answer stays');
});

walk('a phone left open on the wall hears the crew without being touched', async (local, phone) => {
  const { page, ctx, ...me } = await phone({ moves: true });
  // Everything the page does every so often, fifty times as often.
  await ctx.addInitScript(() => { const own = window.setInterval; window.setInterval = (fn, ms, ...a) => own(fn, ms / 50, ...a); });
  await me.asMember('Ana');
  const bens = page.locator('#wall-root .card[data-artist="Soulwax"]').first();
  const before = await bens.getAttribute('aria-label');
  const had = (await local.doc()).festivals[FID].selections.Soulwax?.Cy || 0;
  const res = await fetch(`${local.origin}/api/crew?t=${local.crew.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { festivals: { [FID]: { selections: { Soulwax: { Cy: had ? 0 : 4 } } } } }, sv: 4 }) });
  assert.equal(res.status, 200);
  await page.waitForFunction((was) => document.querySelector('#wall-root .card[data-artist="Soulwax"]')?.getAttribute('aria-label') !== was, before);
});

walk('a pick made on the way into a pocket is in the crew', async (local, phone) => {
  const { page, ...me } = await phone();
  await me.asMember('Ana');
  await me.dot('online');
  const had = (await local.doc()).festivals[FID].selections.Kettama?.Ana || 0;
  await me.openCard('Kettama');
  await me.more();
  await page.goto('about:blank'); // gone inside the beat a pick waits before it is sent
  await inCrew(local, 'the pick', (f) => (f.selections.Kettama?.Ana || 0) !== had);
});
