// The safe copy (`npm run dev`, scripts/local.mjs) stays safe, and stays the
// real app: its own database and a made-up crew, no door to the live one, and
// the same routes production has. If one of these goes red, somebody's test tap
// could land on friends' real plans.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const json = (f) => JSON.parse(readFileSync(path.join(ROOT, f), 'utf8'));
const LIVE = 'postgres://someone:made-up-password@live.invalid/festival'; // stands in for the live address

// Set before anything is loaded, as a terminal that had them would.
const KEYS = ['DATABASE_URL', 'BLOB_READ_WRITE_TOKEN', 'GEMINI_API_KEY', 'SLACK_WEBHOOK_URL'];
for (const k of KEYS) process.env[k] = LIVE;
const { startLocal } = await import('../scripts/local.mjs');
const local = await startLocal({ quiet: true });
test.after(() => local.close());
const get = (p, opts) => fetch(local.origin + p, { redirect: 'manual', ...opts });

test('`vercel dev`, with the live database in hand, is refused before it serves anything', () => {
  assert.equal(json('package.json').scripts.dev, 'node scripts/local.mjs', 'vercel dev runs this script, so this script can say no');
  const env = { ...process.env, VERCEL_ENV: 'development', DATABASE_URL: LIVE, FN_REAL_DB: '' };
  const r = spawnSync(process.execPath, ['scripts/local.mjs'], { cwd: ROOT, env, encoding: 'utf8', timeout: 20000 });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /npm run dev/, 'it says what to run instead');
  assert.match(r.stderr, /FN_REAL_DB=yes/, 'and how to say you mean it');
  assert.doesNotMatch(r.stderr + r.stdout, /made-up-password/, 'and never prints the address');
});

test('said on purpose, `vercel dev` gets its files, and is told every tap is real', async () => {
  const env = { ...process.env, VERCEL_ENV: 'development', DATABASE_URL: LIVE, FN_REAL_DB: 'yes', PORT: '0' };
  const p = spawn(process.execPath, ['scripts/local.mjs'], { cwd: ROOT, env });
  try {
    const said = await new Promise((resolve, reject) => {
      let out = '';
      p.stdout.on('data', (d) => { out += d; if (/http:\S+/.test(out)) resolve(out); });
      p.on('exit', (code) => reject(new Error(`it stopped (${code}): ${out}`)));
    });
    assert.match(said, /LIVE database/);
    const page = await fetch(said.match(/http:\S+/)[0]);
    assert.equal(page.status, 200);
  } finally { p.kill(); }
});

test('nothing in this process can reach another database, and the keys to the other services are gone', async () => {
  const { neon } = await import('@neondatabase/serverless');
  await assert.rejects(neon(LIVE)`SELECT 1`, /its own database only/);
  assert.doesNotMatch(process.env.DATABASE_URL, /live\.invalid/);
  for (const k of KEYS.slice(1)) assert.equal(process.env[k], undefined, k);
  await assert.rejects(startLocal(), /one local copy at a time/, 'two would share one database');
});

test('the made-up crew: eight people, three festivals, notes, a pin and photos', async () => {
  const doc = await local.doc();
  assert.equal(Object.keys(doc.people).length, 8);
  assert.ok(Object.keys(doc.people).some((n) => n.length === 24), 'one name is as long as a name can be');
  const fests = Object.entries(doc.festivals);
  assert.equal(fests.length, 3);
  for (const [fid, f] of fests) assert.ok(Object.keys(f.selections).length >= 10, `${fid} has a board to look at`);
  assert.doesNotMatch(JSON.stringify(doc), /Folsom Street Fair/, 'left out on purpose');
  const portola = doc.festivals['portola-2026'];
  assert.equal(Object.values(portola.pins).filter((p) => p.on).length, 1);
  const notes = [...Object.values(portola.notes.fest), ...Object.values(portola.notes.artist).flatMap((m) => Object.values(m))];
  assert.equal(notes.filter((n) => n.file).length, 2);
  assert.ok(notes.some((n) => n.text.length > 480), 'one note is about as long as a note can be');
});

test('it answers every address production answers, and sends nothing on', async () => {
  const { rewrites } = json('vercel.json');
  assert.ok(rewrites.length >= 3);
  for (const r of rewrites) {
    const res = await get(r.source.replace(':id', 'portola-2026'), /^https?:/.test(r.destination) ? { method: 'POST', body: '{}' } : {});
    assert.ok(res.status < 400, `${r.source}: ${res.status}`); // a bare /f goes home
  }
  const page = await get('/');
  assert.equal(page.headers.get('x-frame-options'), 'SAMEORIGIN', 'vercel.json’s headers are on');
  assert.equal((await get('/privacy')).status, 200, 'clean addresses');
  assert.equal((await get('/no-such-page')).status, 404);
  for (const p of ['/.git/config', '/.env', '/..%2f..%2fetc/passwd']) assert.equal((await get(p)).status, 404, p);
});

test('the doors on it open the crew: the invite, and any of the eight', async () => {
  assert.match((await get('/join')).headers.get('location'), /^\/f\/portola-2026#g=/);
  for (const name of Object.keys(local.people)) {
    assert.match((await get(`/as/${encodeURIComponent(name.split(' ')[0])}`)).headers.get('location') || '', /^\/#p=/, name);
  }
});

test('no signal is a dead line, and it comes back', async () => {
  local.signal(false);
  await assert.rejects(get('/'));
  local.signal(true);
  assert.equal((await get('/')).status, 200);
});
