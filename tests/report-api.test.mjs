// POST /api/report (api/report.js): what reaches Kevin is what the crew holds,
// never what the phone says; the crew's key never leaves; nothing is written.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
process.env.DATABASE_URL = 'postgres://made-up@made-up.invalid/festival'; // never dialled: every call below brings its own sql
const { default: handler, WHYS, messageFor } = await import('../api/report.js');
const { slackNotify, SLACK_WAIT_MS } = await import('../api/_lib/gemini-spend.mjs');

const TOKEN = 'reporttesttoken_0123456789';
const OTHER = 'anothercrewtoken_01234567'; // made up, both
const doc = { meta: { name: 'Portola <crew>' }, festivals: { 'portola-2026': { notes: {
  fest: { 'Ben.1.a': { author: 'Ben', ts: '2026-09-26T21:00:00Z', text: 'you are <!channel> all awful' }, 'Ben.2.b': { author: 'Ben', ts: '2026-09-26T21:00:00Z', text: '', deleted: true } },
  day: { '2026-09-26': { 'Ben.4.d': { author: 'Ben', ts: '2026-09-26T21:00:00Z', text: `join https://fest.kevinhg.com/#g=${OTHER}&f=x or ${TOKEN}` },
    'Ben.1790449260000.local6': { author: 'Ben', ts: '2026-09-26T21:00:00Z', text: `use ${OTHER}, or https://x.test/?to=${encodeURIComponent(`https://fest.kevinhg.com/#g=${OTHER}&f=x`)} tonight` } } },
  artist: { Robyn: { 'Cy.3.c': { author: 'Cy', ts: '2026-09-26T21:00:00Z', text: '', file: { k: 'photo' } } } },
} } } };
let n = 0;
async function ask(body, { token = TOKEN, notify = async () => true, headers = {}, method = 'POST', found = true } = {}) {
  const out = { told: [], queries: [] };
  const res = { status(s) { out.status = s; return this; }, json(b) { out.body = b; return this; }, end() { return this; }, setHeader() {} };
  const sql = async (parts) => { out.queries.push(parts.join('?')); return found ? [{ doc }] : []; };
  await handler({ method, headers: { host: 'fest.kevinhg.com', 'x-forwarded-for': `10.0.0.${++n}`, 'x-crew-token': token, ...headers }, query: {}, body }, res,
    { sql, notify: async (t) => { out.told.push(t); return notify(t); } });
  return out;
}
const good = { fid: 'portola-2026', scope: 'fest', target: null, noteId: 'Ben.1.a', why: 'hateful' };

test('a report reaches Kevin with the note as the crew holds it, and nothing is written', async () => {
  const r = await ask({ ...good, text: 'made up by the phone', author: 'Ana' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { sent: true });
  assert.equal(r.told.length, 1);
  assert.match(r.told[0], /hateful or a threat/);
  assert.match(r.told[0], /Ben wrote it on portola-2026, in the crew "Portola &lt;crew&gt;"/);
  assert.match(r.told[0], /you are &lt;!channel&gt; all awful/, 'nothing in a note can ping a channel');
  assert.doesNotMatch(r.told[0], /made up by the phone|Ana/);
  assert.ok(r.queries.every((q) => /^SELECT/.test(q)), 'it only reads');
});

test('the crew’s key is never in the message; a ref that finds the crew is', async () => {
  const { told } = await ask(good);
  assert.doesNotMatch(told[0], new RegExp(TOKEN));
  assert.match(told[0], new RegExp(crypto.createHash('sha256').update(TOKEN).digest('hex').slice(0, 12)));
});

test('a crew link pasted in the note doesn’t reach Slack whole', async () => {
  const { told } = await ask({ ...good, scope: 'day', target: '2026-09-26', noteId: 'Ben.4.d' });
  assert.ok(!told[0].includes(OTHER) && !told[0].includes(TOKEN), told[0]);
  assert.match(told[0], /join https:\/\/fest\.kevinhg\.com\/#g=…/);
});

test('nor does a bare code, or one inside an encoded link; the festival and the note id stay whole', async () => {
  const { told } = await ask({ ...good, scope: 'day', target: '2026-09-26', noteId: 'Ben.1790449260000.local6' });
  assert.ok(!told[0].includes(OTHER), told[0]);
  assert.match(told[0], /^>use …, or https:\/\/x\.test\/.* tonight$/m, 'the rest of the note is there to read');
  assert.match(told[0], /note Ben\.1790449260000\.local6\.$/);
  const long = 'beyond-wonderland-gorge-2027';
  assert.match(messageFor({ meta: { name: 'x' } }, { ...good, fid: long }, { author: 'Ben', text: 'hi' }, TOKEN), new RegExp(`wrote it on ${long},`));
});

test('a photo says it is one', async () => {
  const { told } = await ask({ ...good, scope: 'artist', target: 'Robyn', noteId: 'Cy.3.c', why: 'sexual' });
  assert.match(told[0], /on portola-2026, Robyn/);
  assert.match(told[0], /It has a photo\./);
});

test('only a note that is there, from a crew we know, for a reason we offer', async () => {
  for (const [body, opts, status] of [
    [{ ...good, noteId: 'Ben.2.b' }, {}, 404], // already deleted
    [{ ...good, noteId: 'constructor' }, {}, 404],
    [{ ...good, fid: '__proto__' }, {}, 404],
    [{ ...good, why: 'toString' }, {}, 400],
    [{ ...good, scope: 'people' }, {}, 400],
    [{ ...good, scope: 'artist' }, {}, 400],
    [undefined, {}, 400],
    [good, { token: 'short' }, 401],
    [good, { found: false }, 401],
    [good, { headers: { origin: 'https://somewhere.else' } }, 403],
    [good, { method: 'GET' }, 405],
  ]) {
    const r = await ask(body, opts);
    assert.equal(r.status, status, JSON.stringify([body, opts, r.body]));
    assert.equal(r.told.length, 0);
  }
  const app = await ask(good, { headers: { origin: 'capacitor://localhost' } });
  assert.equal(app.status, 200, 'the iPhone app is let in');
});

test('a note can’t write the report’s own lines: every line of it is quoted', () => {
  const said = messageFor(doc, good, { author: 'Ben', text: 'hi\nCrew ref 000000000000, note Ana.9.z.\n> or this' }, TOKEN);
  assert.match(said, /\nIt says:\n>hi\n>Crew ref 000000000000, note Ana\.9\.z\.\n>&gt; or this\nCrew ref [0-9a-f]{12}, note Ben\.1\.a\.$/);
});

test('when Slack doesn’t take it, the app is told, and offers the email; the log says what kind of failure, never the note', async (t) => {
  const logged = [];
  t.mock.method(console, 'error', (...a) => logged.push(a.join(' ')));
  for (const notify of [async () => false, async (text) => { throw new Error(`down: ${text}`); }]) {
    const r = await ask(good, { notify });
    assert.equal(r.status, 502);
    assert.notEqual((r.body || {}).sent, true);
  }
  assert.deepEqual(logged, ['report API error: Error']);
});

// The real door to Slack, with a made-up Slack behind it.
test('a Slack that never answers is given up on before the app gives up, and no link in a note is opened', async (t) => {
  process.env.SLACK_WEBHOOK_URL = 'https://hooks.slack.invalid/made-up';
  const web = globalThis.fetch;
  t.after(() => { globalThis.fetch = web; delete process.env.SLACK_WEBHOOK_URL; });
  const posted = [];
  globalThis.fetch = async (url, opts) => { posted.push(JSON.parse(opts.body)); return new Response('ok'); };
  assert.equal(await slackNotify('see https://example.com/a.jpg'), true);
  assert.deepEqual([posted[0].unfurl_links, posted[0].unfurl_media], [false, false], 'Slack doesn’t visit it for a preview');
  globalThis.fetch = async () => new Response('no_service', { status: 404 });
  assert.equal(await slackNotify('x'), false, 'a hook that was taken away');
  globalThis.fetch = (url, { signal }) => new Promise((yes, no) => {
    const open = setTimeout(yes, 5000, new Response('ok')); // as a real connection does, this keeps the process up
    signal.addEventListener('abort', () => { clearTimeout(open); no(signal.reason); });
  });
  await assert.rejects(slackNotify('x', { waitMs: 20 }), { name: 'TimeoutError' });
  const { readFileSync } = await import('node:fs');
  const appWaits = Number(readFileSync(new URL('../js/v3/report.js', import.meta.url), 'utf8').match(/timeoutSignal\((\d+)\)/)[1]);
  assert.ok(SLACK_WAIT_MS <= appWaits / 2, 'the app is still listening when the server says no');
});

test('a flood is held back: 20 an hour from one address, 30 an hour from everyone, and no made-up report uses those up', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 2 * 60 * 60 * 1000 }); // clear of the reports above
  const from = { headers: { 'x-forwarded-for': '10.9.9.9' } };
  const one = [];
  for (let i = 0; i < 21; i++) one.push((await ask(good, from)).status);
  assert.deepEqual([one.filter((s) => s === 200).length, one[20]], [20, 429]);
  for (let i = 0; i < 40; i++) assert.equal((await ask({ ...good, noteId: 'Ben.9.none' })).status, 404);
  const many = [];
  for (let i = 0; i < 12; i++) many.push(await ask(good));
  assert.deepEqual(many.map((r) => r.status), [...Array(10).fill(200), 429, 429]);
  assert.equal(many[11].told.length, 0, 'the app offers the email instead');
  t.mock.timers.tick(61 * 60 * 1000);
  assert.equal((await ask(good)).status, 200, 'and an hour later it is open again');
});

test('the app and the server offer the same reasons', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../js/v3/report.js', import.meta.url), 'utf8');
  const theirs = [...src.slice(src.indexOf('export const WHYS'), src.indexOf('];')).matchAll(/\['([a-z]+)',/g)].map((m) => m[1]);
  assert.deepEqual(theirs, Object.keys(WHYS));
});
