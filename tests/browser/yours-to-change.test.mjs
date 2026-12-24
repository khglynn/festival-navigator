// What a friend changes about themselves, on the safe copy: their name, their
// colour, who this phone picks as, what it sends, which crew it is in, their
// picks as text, and Spotify. Each walk presses what a person presses, then
// looks where it counts: at the crew's own copy in the database, at this phone
// after a reload, and at another phone. Until 2026-12-24 no test pressed most
// of these, and a rename that lost every pick would have shipped green.
//
// Chrome only. What is checked here is what got kept and sent, which is the
// same code in both engines, and Chrome is the one that lets a test read what
// was copied.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { startLocal } from '../../scripts/local.mjs';
import { launchBrowser, NO_BROWSER } from '../helpers/browser.mjs';
import { ACL, crewHas, FID, SATURDAY, withPhones } from '../helpers/friend.mjs';

const browser = await launchBrowser();
test.after(async () => { if (browser) await browser.close(); });
const walk = (name, fn) => test(name, { skip: browser ? false : NO_BROWSER }, async () => {
  const local = await startLocal({ at: SATURDAY, quiet: true });
  try { await withPhones(browser, local, fn); } finally { await local.close(); }
});

// One person's picks in a crew: { festival: { artist: level } }, the ones that count.
const picksOf = (doc, who) => Object.fromEntries(Object.entries(doc.festivals).map(([fid, f]) => [fid,
  Object.fromEntries(Object.entries(f.selections).filter(([, by]) => by[who]).map(([artist, by]) => [artist, by[who]]))]));
const others = (doc, ...not) => Object.keys(doc.people).filter((n) => !not.includes(n)).map((n) => [n, doc.people[n], picksOf(doc, n)]);

walk('a new name takes your picks along on every festival, and your own link knows it', async (local, phone) => {
  const { page, ...me } = await phone();
  await me.asMember('Ana');
  const before = await local.doc();
  assert.ok(Object.keys(picksOf(before, 'Ana')[FID]).length > 5 && Object.keys(picksOf(before, 'Ana')[ACL]).length > 5, 'picks at two festivals');
  await me.settings();
  await page.getByText('Rename me', { exact: true }).tap();
  const save = async (name) => { await page.locator('#settings-main').getByLabel('Your name').fill(name); await page.getByRole('button', { name: 'Save', exact: true }).tap(); };
  await save('ben');
  await page.getByText('That name has been used in this crew').waitFor(); // or two friends' picks become one's
  await save('Anita');
  const after = await crewHas(local, 'the new name', (d) => d.people.Anita?.pid && d.people.Ana.removed);
  assert.deepEqual(after.people.Anita, before.people.Ana, 'the same person: colour and record');
  assert.deepEqual(picksOf(after, 'Anita'), picksOf(before, 'Ana'));
  assert.deepEqual(Object.values(picksOf(after, 'Ana')).map((p) => Object.keys(p).length), [0, 0, 0], 'none left under the old name');
  assert.deepEqual(others(after, 'Ana', 'Anita'), others(before, 'Ana'), 'nobody else moved');
  await page.reload({ waitUntil: 'load' });
  await me.settings();
  await me.is('Anita');
  // Ana’s own link, on a phone that has never seen any of this.
  const other = await phone();
  await other.asMember('Ana');
  await other.settings();
  await other.is('Anita');
});

walk('a new colour is the crew’s to see, and stays yours', async (local, phone) => {
  const { page, ...me } = await phone();
  await me.asMember('Ben');
  const { pid } = (await local.doc()).people.Ben;
  await me.settings();
  await page.getByText('Change color', { exact: true }).tap();
  assert.equal(await page.getByRole('button', { name: 'Color 1 (taken)' }).isDisabled(), true, 'Ana’s is not Ben’s to take');
  await page.getByRole('button', { name: 'Color 12', exact: true }).tap();
  const doc = await crewHas(local, 'the colour', (d) => d.people.Ben.colorIndex === 11);
  assert.deepEqual(doc.people.Ben, { colorIndex: 11, pid });
});

walk('Not you? Switch: this phone picks as somebody else, and nobody’s record moves', async (local, phone) => {
  const { page, ...me } = await phone();
  await me.asMember('Ana');
  const before = await local.doc();
  await me.settings();
  await page.getByText('Not you? Switch', { exact: true }).tap();
  await page.getByRole('button', { name: 'I’m Gus' }).tap();
  await me.is('Gus');
  await page.reload({ waitUntil: 'load' });
  await me.settings();
  await me.is('Gus');
  await me.back();
  const artist = Object.keys(before.festivals[FID].selections).find((a) => !before.festivals[FID].selections[a].Gus);
  await me.openCard(artist);
  await me.more();
  const after = await crewHas(local, 'the pick under Gus’s name', (d) => d.festivals[FID].selections[artist].Gus === 1);
  assert.deepEqual([picksOf(after, 'Ana'), after.people], [picksOf(before, 'Ana'), before.people]);
  const { rows } = await local.db.query('SELECT doc FROM persons WHERE token = $1', [local.people.Ana.token]);
  assert.equal(rows[0].doc.crews[local.crew.token].name, 'Ana', 'Ana’s own link still opens as Ana');
});

walk('Stay offline keeps everything on the phone, a reload included, and switching it off sends it', async (local, phone) => {
  const { page, ...me } = await phone();
  await me.asMember('Ana');
  await me.settings();
  await page.getByRole('switch', { name: 'Stay offline' }).tap();
  await page.reload({ waitUntil: 'load' });
  await me.settings();
  assert.equal(await page.getByRole('switch', { name: 'Stay offline' }).getAttribute('aria-checked'), 'true');
  await me.back();
  const asked = [];
  page.on('request', (r) => { if (r.url().includes('/api/crew')) asked.push(`${r.method()} ${r.url()}`); });
  const had = (await local.doc()).festivals[FID].selections.Soulwax?.Ana || 0;
  await me.openCard('Soulwax');
  await me.more();
  await me.dot('offline');
  await page.waitForTimeout(2000); // past the beat a pick waits before it is sent
  assert.deepEqual(asked, []);
  await me.closeSheet();
  await me.settings();
  await page.getByRole('switch', { name: 'Stay offline' }).tap();
  await crewHas(local, 'the pick, once it may go', (d) => (d.festivals[FID].selections.Soulwax?.Ana || 0) !== had);
});

walk('forgetting a crew takes two taps, touches nothing in it, and its link brings you back as you', async (local, phone) => {
  const { page, ...me } = await phone();
  await me.asMember('Ana');
  await page.reload({ waitUntil: 'load' }); // whatever this open had to say to the crew is said
  await page.waitForSelector('#wall-root .card', { state: 'visible' });
  await me.dot('online');
  const before = await local.doc();
  await me.settings();
  await page.getByText('Forget this crew on this device').tap();
  assert.equal(await page.locator('#settings-main').isVisible(), true, 'one tap forgets nothing');
  await page.getByText('Tap again to forget this crew').tap();
  await page.waitForSelector('#screen-landing', { state: 'visible' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#screen-landing', { state: 'visible' });
  assert.equal(await page.locator('#landing-fests .fest-row').count(), 0);
  assert.deepEqual(await local.doc(), before);
  await me.open('/join', '#wall-root .card');
  await me.settings();
  await me.is('Ana');
});

walk('exported picks paste into another crew as they were, for the people it has', async (local, phone) => {
  // Ana and Ben again, in a crew with no picks yet.
  const made = await (await fetch(`${local.origin}/api/crew`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
    name: 'Just us two', people: { Ana: { colorIndex: 0, pid: local.people.Ana.pid }, Ben: { colorIndex: 1 } }, festivals: { [FID]: { selections: {} } },
  }) })).json();
  const { page, ...me } = await phone();
  await me.asMember('Ana');
  await me.settings();
  await page.getByText('Export picks', { exact: true }).tap();
  await page.getByRole('button', { name: 'Copy to clipboard' }).tap();
  const text = await me.copied();
  assert.match(text, /^Ana: .+ \(Must\)$/m);
  await page.goto('about:blank'); // the app put away, and opened again from the other crew's link
  await me.open(`/f/${FID}#g=${made.token}&f=${FID}`, '#wall-root .card');
  await me.settings();
  await page.getByText('Bulk paste picks', { exact: true }).tap();
  await page.getByLabel('Bulk paste picks, one per line').fill(`${text}\nAna: Nobody We Know (Must)`);
  await page.getByRole('button', { name: 'Add / Update' }).tap();
  const said = await page.locator('#settings-subview').innerText();
  assert.match(said, /Unknown people skipped: .*Gus/);
  assert.match(said, /Not in this lineup: Nobody We Know\./);
  const from = await local.doc();
  const want = Object.keys({ ...picksOf(from, 'Ana')[FID], ...picksOf(from, 'Ben')[FID] }).length;
  const there = await crewHas(local, 'the pasted picks', (d) => Object.keys(d.festivals[FID].selections).length >= want, made.token);
  for (const who of ['Ana', 'Ben']) assert.deepEqual(picksOf(there, who)[FID], picksOf(from, who)[FID], who);
});

// Spotify's own two addresses, answered here: its sign-in page (a person taps
// Agree or Cancel), and the few things the app asks it for.
async function madeUpSpotify(page) {
  const seen = { asked: null, code: null, library: 0 };
  const json = (route, body) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type' }, contentType: 'application/json', body: JSON.stringify(body) });
  const song = (...artists) => ({ track: { uri: `spotify:track:${artists[0]}`, album: { images: [] }, artists: artists.map((name) => ({ name })) } });
  await page.route('https://accounts.spotify.com/authorize?**', (route) => {
    seen.asked = Object.fromEntries(new URL(route.request().url()).searchParams);
    const back = (q) => `${seen.asked.redirect_uri}?${new URLSearchParams({ state: seen.asked.state, ...q })}`;
    const answers = { Agree: { code: 'one-time-code' }, Cancel: { error: 'access_denied' }, 'A link from someone else': { code: 'one-time-code', state: 'not-what-this-phone-asked' } };
    return route.fulfill({ contentType: 'text/html', body: Object.entries(answers).map(([says, q]) => `<p><a href="${back(q)}">${says}</a></p>`).join('') });
  });
  await page.route('https://accounts.spotify.com/api/token', (route) => {
    const sent = new URLSearchParams(route.request().postData());
    seen.code = Object.fromEntries(sent);
    // What Spotify checks: the phone that brings the code is the one that asked.
    const proof = createHash('sha256').update(seen.code.code_verifier || '').digest('base64url');
    if (seen.code.code !== 'one-time-code' || proof !== seen.asked.code_challenge) return route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    return json(route, { access_token: 'made-up-access', refresh_token: 'made-up-refresh', expires_in: 3600 });
  });
  await page.route('https://api.spotify.com/v1/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (route.request().method() !== 'OPTIONS' && route.request().headers().authorization !== 'Bearer made-up-access') return route.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    if (pathname === '/v1/me/tracks') { seen.library += 1; return json(route, { total: 4, next: null, items: [song('Robyn'), song('robyn', 'Kettama'), song('Nobody At Portola')] }); }
    if (pathname === '/v1/me/following') return json(route, { artists: { items: [{ name: 'Soulwax' }], cursors: { after: null } } });
    return json(route, { id: 'ana-on-spotify' });
  });
  return seen;
}

walk('Spotify: ask for a spot, change your mind, sign in, and what you listen to is on the wall', async (local, phone) => {
  const web = globalThis.fetch;
  const slack = 'https://hooks.slack.invalid/made-up';
  Object.assign(process.env, { SLACK_WEBHOOK_URL: slack, APPROVE_SECRET: 'made-up-secret', OWNER_SPOTIFY_CLIENT_ID: 'c'.repeat(32), PUBLIC_BASE_URL: 'https://fest.example' });
  globalThis.fetch = (url, opts) => (String(url) === slack ? Promise.resolve(new Response('ok')) : web(url, opts));
  try {
    const { page, ...me } = await phone();
    const spotify = await madeUpSpotify(page);
    await me.asMember('Ana');
    await me.settings();
    await page.getByRole('button', { name: 'Spotify settings' }).tap();
    // Not on the list yet: ask, and hear back once Kevin has said yes.
    await page.getByLabel('Your Spotify account email').fill('Ana@Example.com');
    await page.getByRole('button', { name: 'Request access' }).tap();
    await page.getByText(/^Sent ✓/).waitFor();
    await local.db.query("UPDATE access_requests SET status = 'approved' WHERE email = 'ana@example.com'");
    await page.locator('#settings-subview .back-btn').tap();
    await page.getByRole('button', { name: 'Spotify settings' }).tap();
    await page.getByText('Access request sent for ana@example.com.').waitFor();
    await page.getByRole('button', { name: 'Check status' }).tap();
    await page.getByText(/^Approved ✓/).waitFor();

    // Cancel at Spotify's own page: back in the app, told so, and able to try again.
    await page.getByRole('button', { name: 'Connect my Spotify' }).tap();
    await page.getByText('Cancel').tap();
    await page.getByText('Spotify said: access_denied').waitFor({ timeout: 15000 });
    // An answer to a question this phone never asked signs nobody in.
    await page.getByRole('button', { name: 'Try connecting again' }).tap();
    await page.getByText('A link from someone else').tap();
    await page.getByText('Auth state mismatch').waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Try connecting again' }).tap();
    await page.getByText('Agree').tap();
    await page.getByText(/^Badged 3 artists across 3 festivals/).waitFor({ timeout: 15000 });
    assert.equal(spotify.asked.client_id, 'c'.repeat(32));
    assert.equal(spotify.asked.redirect_uri, `${local.origin}/spotify-callback`, 'the one address Spotify will come back to');
    assert.equal(spotify.library, 1, 'the library is read once');

    const doc = await crewHas(local, 'what Ana listens to', (d) => d.affinity.Ana && d.spotifyStats.Ana);
    assert.deepEqual(doc.affinity.Ana, { Robyn: { songs: 2 }, Kettama: { songs: 1 }, Soulwax: { followed: true } }, 'only who is playing, never the rest of the library');
    assert.equal(doc.spotify.clientId, 'c'.repeat(32), 'the crew’s app, for the next friend');
    assert.doesNotMatch(JSON.stringify(doc), /made-up-(access|refresh)/, 'the keys stay on the phone');
    await page.locator('#settings-subview .back-btn').tap();
    await me.back();
    await page.waitForSelector('#wall-root .card[data-artist="Robyn"] .chip-spotify');
  } finally {
    globalThis.fetch = web;
    for (const k of ['SLACK_WEBHOOK_URL', 'APPROVE_SECRET', 'OWNER_SPOTIFY_CLIENT_ID', 'PUBLIC_BASE_URL']) delete process.env[k];
  }
});
