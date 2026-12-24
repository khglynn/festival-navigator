// What a phone asks the server, and what it counts on hearing back.
//
// The page and the server don't always change together. The iPhone app carries
// the page it was built with, a phone in a field runs last week's, and both
// talk to today's server. So these are the requests as the phones send them,
// written out here rather than built by the app's own code, against the real
// server code on a database of its own (the safe copy, scripts/local.mjs). A
// change to api/ that would strand a phone already out there goes red here
// even when the page was changed to match.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startLocal } from '../scripts/local.mjs';

const local = await startLocal({ seed: false, quiet: true });
test.after(() => local.close());

let phones = 0; // every phone has an address of its own: the server counts asks by address
const ask = async (path, { method = 'GET', headers = {}, body } = {}) => {
  const res = await fetch(local.origin + path, {
    method, redirect: 'manual',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), 'x-forwarded-for': `10.1.0.${phones += 1}`, ...headers },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON: the caller sees null */ }
  return { status: res.status, type: res.headers.get('content-type') || '', headers: res.headers, json };
};
const post = (path, body, headers) => ask(path, { method: 'POST', body, headers });
const FID = 'portola-2026';
const NOBODY = 'n'.repeat(27); // the shape of a crew's token, and no crew's

// A crew as the page makes one: named, with its maker and its festival in it.
const newCrew = async (me = 'Ana') => {
  const r = await post('/api/crew', { name: 'Portola 26', people: { [me]: { colorIndex: 0, pid: 'pid-of-ana-1' } }, festivals: { [FID]: { selections: {} } } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return r.json;
};
const picks = (artist, who, level) => ({ festivals: { [FID]: { selections: { [artist]: { [who]: level } } } } });

test('a new crew comes back with its key, and whoever opens the link finds its maker and its festival', async () => {
  const { token, doc } = await newCrew();
  assert.match(token, /^[A-Za-z0-9_-]{27}$/, 'a key too long to guess');
  const opened = await ask(`/api/crew?t=${token}`);
  assert.equal(opened.status, 200);
  assert.deepEqual(opened.json, doc, 'the maker’s phone and a friend’s start from the same crew');
  assert.equal(opened.json.v, 4);
  assert.equal(opened.json.meta.name, 'Portola 26');
  assert.deepEqual(opened.json.people, { Ana: { colorIndex: 0, pid: 'pid-of-ana-1' } });
  assert.deepEqual(opened.json.festivals, { [FID]: { selections: {} } });
  assert.match(opened.headers.get('cache-control'), /no-store/, 'nothing between here and the phone keeps an old crew');
});

test('a push lands, and its answer is the whole crew, everyone else’s picks included', async () => {
  const { token } = await newCrew();
  await post(`/api/crew?t=${token}`, { data: { people: { Ben: { colorIndex: 1, removed: false } }, ...picks('Robyn', 'Ben', 4) }, sv: 4 });
  const mine = await post(`/api/crew?t=${token}`, { data: picks('Robyn', 'Ana', 3), sv: 4 });
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.json.festivals[FID].selections, { Robyn: { Ana: 3, Ben: 4 } }, 'three bars stay three bars');
  assert.deepEqual(Object.keys(mine.json.people).sort(), ['Ana', 'Ben']);
  assert.deepEqual((await ask(`/api/crew?t=${token}`)).json, mine.json);
});

test('a phone from before must was its own level still says must', async () => {
  const { token } = await newCrew();
  const old = await post(`/api/crew?t=${token}`, { data: picks('Robyn', 'Ana', 3) }); // no sv: its 3 was “Must See”
  assert.equal(old.json.festivals[FID].selections.Robyn.Ana, 4);
});

test('a crew from the first summer is brought up to date once, and nobody’s must is lost', async () => {
  const token = 'first-summer-crew-0123456789';
  await local.db.query('INSERT INTO crews (token, doc) VALUES ($1, $2::jsonb)', [token, JSON.stringify({
    v: 3, meta: { name: 'Old friends' }, spotify: {}, people: { Ana: { color: '239, 68, 68' }, Ben: {} }, affinity: {},
    festivals: { [FID]: { selections: { Robyn: { Ana: 3, Ben: 1 }, Soulwax: { Ben: 2 } } }, 'acl-2026': { selections: { Lorde: { Ben: 3 } } } },
  })]);
  const up = await post(`/api/crew?t=${token}&op=migrate`, {});
  assert.equal(up.status, 200);
  assert.equal(up.json.v, 4);
  assert.deepEqual(up.json.festivals[FID].selections, { Robyn: { Ana: 4, Ben: 1 }, Soulwax: { Ben: 2 } });
  assert.deepEqual(up.json.festivals['acl-2026'].selections, { Lorde: { Ben: 4 } });
  assert.deepEqual(up.json.people, { Ana: { color: '239, 68, 68' }, Ben: {} });
  // Three bars picked since then are three bars, however often it is asked for.
  await post(`/api/crew?t=${token}`, { data: picks('Robyn', 'Ben', 3), sv: 4 });
  const again = await post(`/api/crew?t=${token}&op=migrate`, {});
  assert.deepEqual(again.json.festivals[FID].selections.Robyn, { Ana: 4, Ben: 3 });
});

// A phone takes “gone” from our own JSON 404 and from nothing else, and then it
// forgets the crew. So the server must say exactly that, and only when it is so.
test('a crew or a person that isn’t there is a JSON 404; a key cut short is not', async () => {
  for (const [what, r] of [
    ['reading', await ask(`/api/crew?t=${NOBODY}`)],
    ['a push', await post(`/api/crew?t=${NOBODY}`, { data: picks('Robyn', 'Ana', 1), sv: 4 })],
    ['bringing it up to date', await post(`/api/crew?t=${NOBODY}&op=migrate`, {})],
    ['a person', await ask('/api/person', { headers: { 'X-Person-Token': NOBODY } })],
    ['a person’s push', await post('/api/person', { data: { crews: {} } }, { 'X-Person-Token': NOBODY })],
  ]) {
    assert.equal(r.status, 404, what);
    assert.match(r.type, /application\/json/, `${what}: said by us, not by whatever stands in front of us`);
    assert.equal(typeof r.json.error, 'string', what);
  }
  assert.equal((await ask('/api/crew?t=cut-short')).status, 400);
  assert.equal((await ask('/api/person', { headers: { 'X-Person-Token': 'cut-short' } })).status, 400);
});

test('a write the crew can’t take is refused in words, and nothing of it lands', async () => {
  const { token, doc } = await newCrew();
  const taken = await post(`/api/crew?t=${token}`, { data: { people: { ana: { colorIndex: 2 } } }, sv: 4 });
  assert.equal(taken.status, 400);
  assert.match(taken.json.error, /already has that name/);
  const half = await post(`/api/crew?t=${token}`, { data: { ...picks('Robyn', 'Ana', 9) }, sv: 4 });
  assert.equal(half.status, 400);
  assert.equal(typeof half.json.error, 'string');
  const crowd = await post(`/api/crew?t=${token}`, { data: { people: Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`P${i}`, { colorIndex: i % 24 }])) }, sv: 4 });
  assert.equal(crowd.status, 413);
  assert.match(crowd.json.error, /full/);
  assert.deepEqual((await ask(`/api/crew?t=${token}`)).json, doc);
});

test('your own link: made once, it holds your crews, and any phone with it gets them all', async () => {
  const me = await post('/api/person', { name: 'Ana' });
  assert.equal(me.status, 201);
  assert.match(me.json.token, /^[A-Za-z0-9_-]{27}$/);
  assert.match(me.json.id, /^[A-Za-z0-9_-]{12}$/);
  assert.equal(me.json.doc.name, 'Ana');
  const key = { 'X-Person-Token': me.json.token };
  const [one, two] = [await newCrew(), await newCrew()];
  await post('/api/person', { data: { crews: { [one.token]: { name: 'Ana', crewName: 'Portola 26' } } } }, key);
  const both = await post('/api/person', { data: { crews: { [two.token]: { name: 'Ana B', crewName: 'ACL 26' } } } }, key);
  const crews = { [one.token]: { name: 'Ana', crewName: 'Portola 26' }, [two.token]: { name: 'Ana B', crewName: 'ACL 26' } };
  assert.equal(both.status, 200);
  assert.deepEqual([both.json.id, both.json.doc.name, both.json.doc.crews], [me.json.id, 'Ana', crews], 'the phone keeps this answer');
  const elsewhere = await ask('/api/person', { headers: key });
  assert.deepEqual([elsewhere.status, elsewhere.json.id, elsewhere.json.doc.crews], [200, me.json.id, crews]);
  assert.match(elsewhere.headers.get('cache-control'), /no-store/);
  // It opens every crew that person is in, so it never rides in an address,
  // where logs would keep it.
  assert.equal((await ask(`/api/person?t=${me.json.token}`)).status, 400);
  assert.equal((await ask(`/api/person?token=${me.json.token}`)).status, 400);
});

test('a festival a crew adds is that crew’s alone, comes back whole, and saving it again replaces it', async () => {
  const [ours, theirs] = [await newCrew(), await newCrew()];
  const fest = {
    id: 'backyard-2027', name: 'Backyard', year: '2027', status: 'lineup', dates: 'May 1, 2027', startsOn: '2027-05-01', endsOn: '2027-05-01',
    location: 'Austin, TX', accent: '236, 72, 153', artists: [{ name: 'The Neighbors' }, { name: 'Aunt Linda' }],
  };
  const save = (t, festival) => post(`/api/festival-add?t=${t}`, { confirm: true, festival, sources: ['https://example.com/lineup'] });
  const saved = await save(ours.token, fest);
  assert.deepEqual([saved.status, saved.json?.saved, saved.json?.id], [200, true, fest.id], JSON.stringify(saved.json));
  assert.deepEqual((await ask(`/api/festival-add?t=${ours.token}`)).json, { festivals: [fest] });
  assert.deepEqual((await ask(`/api/festival-add?t=${theirs.token}`)).json, { festivals: [] }, 'nobody else’s crew sees it');
  const timed = { ...fest, artists: [...fest.artists, { name: 'DJ Dad' }] };
  await save(ours.token, timed);
  assert.deepEqual((await ask(`/api/festival-add?t=${ours.token}`)).json, { festivals: [timed] });
  assert.equal((await ask(`/api/festival-add?t=${NOBODY}`)).status, 404);
});

test('reading a schedule picture is for a crew we know, and the door knows them by their key', async () => {
  const { token } = await newCrew();
  const image = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(80)]).toString('base64');
  const from = (t) => post('/api/import-schedule', { image }, { 'X-Crew-Token': t });
  assert.equal((await from(NOBODY)).status, 401);
  assert.notEqual((await from(token)).status, 401, 'a crew’s own phone gets past the door (there is no model behind it here)');
});

// Spotify lets in only the people on the app owner's list. A friend asks from
// Settings, Kevin gets a Slack message with one button, and the friend's phone
// asks how it stands until he has pressed it.
test('asking for Spotify: Kevin hears once per ask, only his own button says yes, and a yes stays a yes', async (t) => {
  const SLACK = 'https://hooks.slack.invalid/made-up';
  Object.assign(process.env, { SLACK_WEBHOOK_URL: SLACK, APPROVE_SECRET: 'made-up-secret', OWNER_SPOTIFY_CLIENT_ID: 'c'.repeat(32), PUBLIC_BASE_URL: 'https://fest.example' });
  const web = globalThis.fetch;
  const heard = [];
  globalThis.fetch = async (url, opts) => {
    if (String(url) !== SLACK) return web(url, opts);
    heard.push(JSON.parse(opts.body));
    return new Response('ok');
  };
  t.after(() => {
    globalThis.fetch = web;
    for (const k of ['SLACK_WEBHOOK_URL', 'APPROVE_SECRET', 'OWNER_SPOTIFY_CLIENT_ID', 'PUBLIC_BASE_URL']) delete process.env[k];
  });
  const stands = async (email) => (await ask(`/api/access?email=${encodeURIComponent(email)}`)).json.status;
  const buttonOf = (message) => new URL(JSON.stringify(message).match(/https:\/\/fest\.example\/[^"]+/)[0]);

  assert.deepEqual((await ask('/api/access?config=1')).json, { enabled: true, ownerClientId: 'c'.repeat(32) });
  assert.equal(await stands('dot@example.com'), 'none');
  assert.equal((await post('/api/access', { email: 'Dot@Example.com' })).json.status, 'pending');
  assert.equal(await stands('dot@example.com'), 'pending');
  assert.equal(heard.length, 1);
  assert.match(JSON.stringify(heard[0]), /dot@example\.com/);
  await post('/api/access', { email: 'eli@example.com' });

  // Somebody else's button, a made-up one and an old one open nothing.
  const button = buttonOf(heard[0]);
  const press = (change) => { const u = new URL(button); for (const [k, v] of Object.entries(change)) u.searchParams.set(k, v); return ask(u.pathname + u.search); };
  assert.equal((await press({ email: 'eli@example.com' })).status, 403);
  assert.equal((await press({ sig: 'x'.repeat(button.searchParams.get('sig').length) })).status, 403);
  assert.equal((await press({ exp: String(Number(button.searchParams.get('exp')) + 1) })).status, 403);
  assert.deepEqual([await stands('dot@example.com'), await stands('eli@example.com')], ['pending', 'pending']);

  const yes = await press({});
  assert.equal(yes.status, 302);
  assert.match(yes.headers.get('location'), /^https:\/\/developer\.spotify\.com\//, 'on to where he adds the email');
  assert.deepEqual([await stands('dot@example.com'), await stands('eli@example.com')], ['approved', 'pending']);
  assert.equal((await post('/api/access', { email: 'dot@example.com' })).json.status, 'approved', 'asked again from a new phone');
  assert.equal(await stands('dot@example.com'), 'approved');
  assert.equal(heard.length, 2, 'and Kevin isn’t asked again');
});

test('another site’s page gets nothing from any door', async () => {
  const { token, doc } = await newCrew();
  const elsewhere = { origin: 'https://somewhere.example' };
  for (const [method, path, body] of [
    ['GET', `/api/crew?t=${token}`], ['POST', `/api/crew?t=${token}`, { data: picks('Robyn', 'Ana', 1), sv: 4 }], ['POST', '/api/person', { name: 'Ana' }],
    ['GET', `/api/festival-add?t=${token}`], ['POST', '/api/file', { op: 'get', files: [] }], ['POST', '/api/import-schedule', { image: 'AAAA' }], ['GET', '/api/access?config=1'],
  ]) assert.equal((await ask(path, { method, body, headers: elsewhere })).status, 403, `${method} ${path.split('?')[0]}`);
  assert.deepEqual((await ask(`/api/crew?t=${token}`)).json, doc);
  assert.equal((await ask(`/api/crew?t=${token}`, { headers: { origin: 'capacitor://localhost' } })).status, 200, 'the iPhone app is ours');
});

test('a house full of friends on one wifi can each start a crew and a link', async () => {
  const wifi = { 'x-forwarded-for': '10.2.0.1' };
  for (let friend = 0; friend < 8; friend += 1) {
    assert.equal((await post('/api/crew', { name: 'x' }, wifi)).status, 201, `crew ${friend + 1} of 8`);
    assert.equal((await post('/api/person', { name: 'Ana' }, wifi)).status, 201, `link ${friend + 1} of 8`);
  }
});
