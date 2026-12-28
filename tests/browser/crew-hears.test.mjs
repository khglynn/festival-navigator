// What one friend does and the next one sees, on the safe copy: a crew made for
// two festivals at once, a friend added by name, a note and its answers, a pick
// made on the way into a pocket. Two phones, one real server between them, and
// nothing typed into the test about what either should hear.
//
// Chrome only, but for how often a phone asks, which each engine's page decides:
// the rest is what reached the other phone, the same code in both (made-up-crew
// walks the joining itself in both).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startLocal } from '../../scripts/local.mjs';
import { launchBrowser, launchWebkit, NO_BROWSER } from '../helpers/browser.mjs';
import { crewHas, FID, inCrew, notesOn, SATURDAY, withPhones } from '../helpers/friend.mjs';

const FESTIVALS = JSON.parse(readFileSync(new URL('../../data/festivals/index.json', import.meta.url), 'utf8'));
const engines = { Chromium: await launchBrowser(), WebKit: await launchWebkit() };
test.after(async () => { for (const b of Object.values(engines)) if (b) await b.close(); });
const walk = (name, fn, engine = 'Chromium') => test(name, { skip: engines[engine] ? false : NO_BROWSER }, async () => {
  const local = await startLocal({ at: SATURDAY, quiet: true });
  try { await withPhones(engines[engine], local, fn); } finally { await local.close(); }
});

// The phone put away and picked up again: what the browser tells a page that has
// left the screen, and one that is back on it.
const seen = (page, hidden) => page.evaluate((away) => {
  Object.defineProperty(document, 'hidden', { value: away, configurable: true });
  Object.defineProperty(document, 'visibilityState', { value: away ? 'hidden' : 'visible', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
const putAway = (page) => seen(page, true);
const pickedUp = (page) => seen(page, false);
// Somebody else's phone, telling the crew.
async function tell(local, data) {
  const res = await fetch(`${local.origin}/api/crew?t=${local.crew.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data, sv: 4 }) });
  assert.equal(res.status, 200, await res.text());
}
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
  await page.getByText(/^2 festivals ready/).waitFor();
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

walk('the home list: tap a festival, get that festival, though the crew was last on another', async (local, phone) => {
  const { page, ...me } = await phone();
  await me.asMember('Ana');
  for (const name of ['ACL', 'Portola']) {
    await page.locator('#fest-list-btn').tap();
    await page.locator('#landing-fests .fest-row').filter({ hasText: name }).tap();
    await page.locator('#fest-name').getByText(name).waitFor();
    await page.waitForSelector('#wall-root .card', { state: 'visible' });
  }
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
  assert.ok(!Object.entries(added.people).some(([n, p]) => n !== 'Zed' && p.colorIndex === added.people.Zed.colorIndex), 'in a colour of their own');
  const link = await page.getByLabel('Zed\'s personal invite link').inputValue();
  await ana.closeSheet(); // on Settings again, which was under the sheet all along
  await page.getByRole('button', { name: 'Zed — get their personal link' }).tap();
  await page.getByRole('button', { name: 'Copy Zed’s link' }).tap();
  await page.getByRole('button', { name: 'Copied ✓' }).waitFor();
  assert.equal(await ana.copied(), link, 'the same link from their name in Settings');

  const { page: theirs, ...zed } = await phone();
  await zed.open(link.replace(local.origin, ''), '#screen-join');
  assert.match(await theirs.locator('#join-people .fest-row').first().innerText(), /Zed[\s\S]*this link is yours/i);
  await theirs.locator('#join-people .fest-row').first().tap();
  await theirs.waitForSelector('#wall-root .card', { state: 'visible' });
  const doc = await crewHas(local, 'whose Zed is', (d) => d.people.Zed.pid);
  assert.equal(Object.keys(doc.people).length, 9, 'the same Zed, not a second one');
  const ok = theirs.locator('#welcome-card .btn-tonal');
  if (await ok.count()) await ok.tap();
  await zed.reload();
  await zed.settings();
  await zed.is('Zed');
  await zed.back();

  // Zed never made a crew; the link Zed keeps carries the one they were added to.
  await theirs.locator('#fest-list-btn').tap();
  await theirs.getByRole('button', { name: 'My link' }).tap();
  const mine = await zed.copied();
  const { page: next, ...again } = await phone();
  await again.open(mine.replace(local.origin, ''), '#landing-fests .fest-row');
  await next.locator('#landing-fests .fest-row').filter({ hasText: doc.meta.name }).tap();
  await next.waitForSelector('#wall-root .card', { state: 'visible' });
  await again.settings();
  await again.is('Zed');
});

walk('Settings left open: who comes and goes shows in its crew list, and nothing you were doing there is lost', async (local, phone) => {
  const { page, ...ana } = await phone({ moves: true });
  await ana.asMember('Ana');
  await ana.settings();
  const names = page.locator('#settings-main button.person-chip:not(.add)');
  const onTheFestival = page.locator('#settings-main .person-chip.static'); // the same people, on its card above
  const crew = await names.allTextContents();
  assert.equal(crew.length, 8, 'the made-up crew');

  // Half way through a new name for the crew, one friend joins and one is taken off.
  await page.getByRole('button', { name: 'Rename', exact: true }).tap();
  const typing = page.getByLabel('Crew name');
  await typing.fill('Half a na');
  await tell(local, { people: { Yaz: { colorIndex: 20 }, Hal: { removed: true } }, meta: { name: 'Named by Yaz' } });
  await pickedUp(page);
  await names.getByText('Yaz').waitFor();
  assert.deepEqual((await names.allTextContents()).sort(), [...crew.filter((n) => n !== 'Hal'), 'Yaz'].sort(), 'Yaz in, Hal out');
  assert.deepEqual(await onTheFestival.allTextContents(), await names.allTextContents());
  await page.locator('#settings-main').getByText('Named by Yaz', { exact: true }).waitFor();
  assert.equal(await typing.inputValue(), 'Half a na', 'what was being typed is still there');
  assert.ok(await typing.evaluate((el) => el === document.activeElement), 'and so are the keys');

  // Names that take another line don't move what is under the thumb: not the name
  // being typed, and not the foot of the page, where a small screen shows the
  // last list without its top. (Chrome holds a page by itself and Safari
  // doesn't, so here it may not.)
  await page.addStyleTag({ content: '* { overflow-anchor: none !important; }' });
  await page.setViewportSize({ width: 390, height: 600 });
  const at = (what) => what.evaluate((n) => Math.round(n.getBoundingClientRect().top));
  const joined = async (what, where, ...people) => {
    const [stood, tall] = [await at(what), await page.evaluate(() => document.body.scrollHeight)];
    await tell(local, { people: Object.fromEntries(people.map((n, i) => [n, { colorIndex: 21 + i }])) });
    await pickedUp(page);
    await names.getByText(people.at(-1)).waitFor();
    assert.ok(await page.evaluate(() => document.body.scrollHeight) > tall, 'the page grew');
    assert.equal(await at(what), stood, `and ${where} stayed put`);
  };
  await typing.evaluate((n) => window.scrollBy(0, n.getBoundingClientRect().top - 20)); // the card's top is off the screen
  await joined(typing, 'the name being typed', 'Maximiliana', 'Bartholomew');
  await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, document.body.scrollHeight); });
  await joined(page.getByRole('button', { name: 'Get the latest version' }), 'the foot of the page', 'Wilhelmina', 'Montgomery');

  // A friend who is only on this phone so far is in the list all the same.
  await page.getByRole('switch', { name: 'Stay offline' }).tap();
  await page.getByRole('button', { name: '+ Invite someone' }).tap();
  await page.locator('.inv-friend').tap();
  await page.getByLabel('Their name').fill('Zed');
  await page.getByRole('button', { name: 'Add', exact: true }).tap();
  await page.getByText('ZED IS IN').waitFor();
  await ana.closeSheet();
  await names.getByText('Zed').waitFor();
  assert.deepEqual([await names.count(), await onTheFestival.count()], [13, 13]);
  assert.equal((await local.doc()).people.Zed, undefined, 'and nothing was sent');
});

walk('a note, its answer, a change of words and a change of mind: each reaches the other phone', async (local, phone) => {
  const [{ page, ...ana }, { page: theirs, ...ben }] = [await phone({ moves: true }), await phone({ moves: true })];
  await Promise.all([ana.asMember('Ana'), ben.asMember('Ben')]);
  await ana.openCard('Kettama');
  await ana.note('front left, by the pole');
  await inCrew(local, 'the note', (f) => notesOn(f, 'Kettama').length === 1);
  // Ben's phone was on the wall already, and hears it once it is picked up.
  await pickedUp(theirs);
  await theirs.locator('#wall-root .card[data-artist="Kettama"]').filter({ has: theirs.locator('.chip-notes') }).first().waitFor();
  await ben.openCard('Kettama');
  await theirs.getByText('front left, by the pole').waitFor();
  await theirs.locator('#artist-sheet .n-door').tap();
  await theirs.getByLabel('Write a reply').fill('with you in ten');
  await theirs.getByLabel('Write a reply').press('Enter');
  await ben.more();
  await inCrew(local, 'the answer and the pick', (f) => notesOn(f, 'Kettama').length === 2 && f.selections.Kettama?.Ben);
  // Ana's card has been open all along.
  await pickedUp(page);
  await page.locator('#artist-sheet .n-reply').getByText('with you in ten').waitFor();

  const written = (p) => p.locator('#artist-sheet .n-note:not(.n-reply)');
  const edit = async () => { await hold(page, written(page).locator('.n-text')); await written(page).getByRole('button', { name: 'Edit' }).tap(); };
  await edit();
  await page.getByLabel('Edit your note').fill('back right, by the bar');
  await page.getByLabel('Edit your note').press('Enter');
  await inCrew(local, 'the new words', (f) => notesOn(f, 'Kettama').some((n) => n.text === 'back right, by the bar'));
  await pickedUp(theirs);
  await theirs.getByText('back right, by the bar').waitFor();
  assert.equal(await theirs.getByText('front left, by the pole').count(), 0);

  await edit();
  await page.getByRole('button', { name: 'Delete' }).tap();
  await page.getByRole('button', { name: 'Sure?' }).tap();
  await inCrew(local, 'the note taken back', (f) => notesOn(f, 'Kettama').some((n) => n.deleted && !n.text));
  await pickedUp(theirs);
  await theirs.getByText('Ana removed this note').waitFor();
  assert.equal(await theirs.locator('#artist-sheet .n-reply').getByText('with you in ten').count(), 1, 'the answer stays');
});

walk('a note reported reaches Kevin on Slack and nobody in the crew; with Slack down, the email is there instead', async (local, phone) => {
  const web = globalThis.fetch;
  const slack = 'https://hooks.slack.invalid/made-up';
  const heard = [];
  let up = true;
  process.env.SLACK_WEBHOOK_URL = slack;
  globalThis.fetch = async (url, opts) => {
    if (String(url) !== slack) return web(url, opts);
    heard.push(JSON.parse(opts.body).text);
    return new Response('', { status: up ? 200 : 503 });
  };
  try {
    const { page, ...ana } = await phone();
    await ana.asMember('Ana');
    await ana.openCard('Dog Blood');
    const before = await local.doc();
    const note = page.locator('#artist-sheet .n-note').filter({ hasText: 'Soulwax is at 9:55' });
    const report = async () => {
      await hold(page, note.locator('.n-text'));
      await note.getByRole('button', { name: 'Report' }).tap();
      await note.getByRole('radio', { name: 'It shares something private' }).tap();
      await note.getByRole('button', { name: 'Send to Kevin' }).tap();
    };
    await report();
    await note.getByText(/^Sent to Kevin\./).waitFor();
    assert.equal(heard.length, 1);
    assert.match(heard[0], /reported a note as sharing something private\.\nDorothea Featherstonehay wrote it on portola-2026, Dog Blood, in the crew "The local crew"\.\nIt says:\n>Soulwax is at 9:55/);
    assert.ok(!heard[0].includes(local.crew.token) && !heard[0].includes('Ana'), 'not the crew’s key, nor who reported it');

    await note.getByRole('button', { name: 'Done' }).tap();
    up = false;
    await report();
    await note.getByRole('link', { name: 'Email it to Kevin' }).waitFor();
    assert.deepEqual(await local.doc(), before, 'nothing is written, either time');
  } finally {
    globalThis.fetch = web;
    delete process.env.SLACK_WEBHOOK_URL;
  }
});

// How often a phone asks for news is Low power's business alone. Reduce Motion
// used to turn Low power on behind its switch, and a friend's pick took five
// minutes to show. And a phone nobody is looking at doesn't ask at all: it used to
// fetch the whole crew every 25 seconds in a pocket. The page's 25 second beat is
// held here and struck by hand, the page's clock moved on by as much each time, so
// this counts beats, not how fast the computer is. A phone that sleeps right
// through (asleep) has no beats, only a later clock.
const holdTheBeat = (ctx) => ctx.addInitScript(() => {
  const own = window.setInterval, now = Date.now;
  let on = 0;
  Date.now = () => now() + on;
  window.later = (secs) => { on += secs * 1000; };
  window.setInterval = (fn, ms, ...a) => { if (ms !== 25000) return own(fn, ms, ...a); window.beat = fn; return 0; };
});
const beats = (page, n) => page.evaluate(async (times) => { for (let i = 0; i < times; i += 1) { window.later(25); await window.beat(); } }, n);
const asleep = (page, minutes) => page.evaluate((m) => window.later(m * 60), minutes);
const asks = (page) => {
  const count = { n: 0 };
  page.on('request', (r) => { if (r.method() === 'GET' && r.url().includes('/api/crew')) count.n += 1; });
  return count;
};
const SUNDAY = 'Parcels'; // tomorrow's, so nothing on the card changes with the clock
const CARD = `#wall-root .card[data-artist="${SUNDAY}"]`;

for (const engine of Object.keys(engines)) {
  for (const [which, { moves, low }] of Object.entries({
    'a phone left open': { moves: true, low: false },
    'one with Reduce Motion on': { moves: false, low: false },
    'one with Low power on': { moves: true, low: true },
  })) {
    const often = low ? 'every five minutes, and when it is picked up after longer' : 'every beat, and when it is picked up';
    walk(`${engine}: ${which} hears the crew ${often}`, async (local, phone) => {
      const { page, ctx, ...me } = await phone({ moves });
      await holdTheBeat(ctx);
      await me.asMember('Ana');
      await me.settings();
      const lowPower = page.getByRole('switch', { name: 'Low power' });
      if (low) await lowPower.tap();
      assert.equal(await lowPower.getAttribute('aria-checked'), String(low), 'what Settings says');
      await me.back();
      await me.dot('online');

      const asked = asks(page);
      const says = () => page.locator(CARD).first().getAttribute('aria-label');
      // Cy picks, or takes it back; `heard` is this phone's card saying so.
      let had = (await local.doc()).festivals[FID].selections[SUNDAY]?.Cy || 0;
      let was;
      const cyPicks = async () => {
        was = await says();
        had = had ? 0 : 4;
        await tell(local, { festivals: { [FID]: { selections: { [SUNDAY]: { Cy: had } } } } });
      };
      const heard = () => page.waitForFunction(([card, old]) => { const c = document.querySelector(card); return c && c.getAttribute('aria-label') !== old; }, [CARD, was]);

      await cyPicks();
      if (low) { await putAway(page); await pickedUp(page); await beats(page, 11); assert.equal(asked.n, 0, 'not yet'); }
      await beats(page, 1);
      await heard();
      assert.equal(asked.n, 1);

      // Twenty minutes in a pocket, awake and then asleep, and not one ask. It
      // hears what it missed the moment it is picked up, on Low power too.
      for (const away of [() => beats(page, 48), () => asleep(page, 20)]) {
        const before = asked.n;
        await cyPicks();
        await putAway(page);
        await away();
        assert.equal(asked.n, before, 'nobody was looking');
        await pickedUp(page);
        await heard();
        assert.equal(asked.n, before + 1);
      }
      if (!low) return;
      await beats(page, 11);
      await putAway(page);
      await pickedUp(page);
      assert.equal(asked.n, 3, 'and then its five minutes start over');
    }, engine);
  }

  walk(`${engine}: a pick the road dropped still goes from a pocket, and then the phone rests`, async (local, phone) => {
    const { page, ctx, ...me } = await phone();
    await holdTheBeat(ctx);
    await ctx.addInitScript(() => { navigator.sendBeacon = () => false; }); // the last word on the way out is lost too
    await me.asMember('Ana');
    await me.dot('online');
    let dropped = 0;
    const road = (route) => { if (route.request().method() !== 'POST') return route.continue(); dropped += 1; return route.abort(); };
    await ctx.route('**/api/crew**', road);
    const { selections } = (await local.doc()).festivals[FID];
    const cards = await page.locator('#wall-root .card').evaluateAll((all) => all.map((c) => c.dataset.artist));
    const artist = cards.find((a) => !selections[a]?.Ana);
    await me.openCard(artist);
    await me.more();
    await putAway(page);
    await page.waitForFunction(() => ['error', 'offline'].includes(document.getElementById('sync-label')?.textContent));
    assert.equal(dropped, 1);

    await ctx.unroute('**/api/crew**', road);
    await beats(page, 1);
    await inCrew(local, 'the pick, sent from the pocket', (f) => f.selections[artist]?.Ana === 1);
    await me.dot('online');
    const asked = asks(page);
    await beats(page, 48);
    assert.equal(asked.n, 0, 'nothing left to send');
  }, engine);
}

walk('a pick made on the way into a pocket is in the crew', async (local, phone) => {
  // Both inside the beat a pick waits before it is sent. A phone that locks tells
  // the page it is hidden and stops it there: not one more line of it runs.
  // (Chrome won't freeze a page a test is watching, so the debugger stops it.)
  const locked = async (page) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Debugger.enable');
    await putAway(page);
    await cdp.send('Debugger.pause');
  };
  const closed = (page) => page.goto('about:blank');
  for (const [who, away] of [['Ana', locked], ['Ben', closed]]) {
    const { page, ...me } = await phone();
    await me.asMember(who);
    await me.dot('online');
    const { selections } = (await local.doc()).festivals[FID];
    const cards = await page.locator('#wall-root .card').evaluateAll((all) => all.map((c) => c.dataset.artist));
    const artist = cards.find((a) => !selections[a]?.[who]);
    await me.openCard(artist);
    await me.more(3);
    await away(page);
    await inCrew(local, `${who}’s three bars, the phone ${away.name}`, (f) => f.selections[artist]?.[who] === 3);
  }
});

walk('at the door: a friend taken off the list comes back as themselves, a full crew says so, and ben is Ben', async (local, phone) => {
  const stranger = async (types) => {
    const p = await phone();
    await p.open('/join', '#wall-root .card');
    await p.page.locator('.welcome-join').tap();
    await types(p.page);
    return p;
  };
  const say = async (page, name) => { await page.locator('.js-field').fill(name); await page.locator('.js-go').tap(); };

  await tell(local, { people: { Hal: { removed: true } } });
  await stranger(async (page) => {
    assert.equal(await page.locator('.js-name').filter({ hasText: 'Hal' }).count(), 0, 'off the list');
    await say(page, 'Hal');
  });
  // The name lands first and whose phone it is a moment later: wait for both.
  const back = await crewHas(local, 'Hal, back', (d) => d.people.Hal.removed === false && d.people.Hal.pid);
  assert.equal(Object.keys(back.people).length, 8);

  await tell(local, { people: Object.fromEntries(Array.from({ length: 15 }, (_, i) => [`Friend ${i}`, { colorIndex: i + 8 }])) });
  await stranger((page) => say(page, 'Zoe'));
  const full = await crewHas(local, 'Zoe, the last one in', (d) => d.people.Zoe?.pid);
  assert.ok(!Object.entries(full.people).some(([n, p]) => n !== 'Zoe' && p.colorIndex === full.people.Zoe.colorIndex), 'in a colour nobody has');
  const late = await stranger(async (page) => {
    await say(page, 'Max');
    await page.locator('.js-status').getByText('This crew is full (24 people max)').waitFor();
    assert.deepEqual((await local.doc()).people, full.people, 'nobody is let in by half');
    await say(page, 'ben'); // no new person: Ben has been in all along
  });
  await late.page.waitForSelector('.js-go', { state: 'detached' });
  await late.settings();
  await late.is('Ben');
  assert.deepEqual(Object.keys((await local.doc()).people), Object.keys(full.people));
});
