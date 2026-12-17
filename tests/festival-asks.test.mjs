// The desk's look at festivals crews added "for everyone" (add yours,
// 2026-12-16): scripts/festival-asks.mjs, with its SQL (api/_lib/add-asks.mjs)
// run on a real Postgres (PGlite) from db/schema.sql, and the second look and
// add-festival handed in, so nothing here calls Gemini or writes the repo.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PGlite } from '@electric-sql/pglite';
import { shareFestival, settleAsk, listAsks, capsToday, buckets, ASK_LIMITS, DESK_MAX_TRIES } from '../api/_lib/add-asks.mjs';
import { check, problems, forCatalog, officialProblem } from '../scripts/festival-asks.mjs';

let db;
const query = (text, params) => db.query(text, params);
const TODAY = '2026-12-16';
const NOW = new Date('2026-12-16T20:00:00Z');

// A checkout with the real festival list in it, and nothing else.
const root = mkdtempSync(join(tmpdir(), 'festival-asks-test-'));
mkdirSync(join(root, 'data', 'festivals'), { recursive: true });
copyFileSync(new URL('../data/festivals/index.json', import.meta.url), join(root, 'data', 'festivals', 'index.json'));

before(async () => {
  db = new PGlite();
  await db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
});
after(async () => { await db.close(); });
const reset = () => db.exec('DELETE FROM ask_counts; DELETE FROM festival_asks;');

const crewCopy = (over = {}) => ({
  id: 'shaky-knees-2027', name: 'Shaky Knees', year: "'27", status: 'lineup', location: 'Atlanta, GA', dates: 'May 7-9, 2027',
  artists: [{ name: 'The Strokes' }, { name: 'boygenius' }], ...over,
});
const secondLook = (over = {}) => ({
  id: 'shaky-knees-music-festival-2027', name: 'Shaky Knees Music Festival', year: "'27", location: 'Central Park, Atlanta, Georgia',
  startsOn: '2027-05-07', timezone: 'America/New_York', officialUrl: 'https://www.shakykneesfestival.com/',
  artists: [{ name: 'the strokes' }, { name: 'Boygenius' }, { name: 'Phoenix' }], meta: { sources: [] }, ...over,
});

test('the same festival, soon, with its own site, has no problems', () => {
  assert.deepEqual(problems(crewCopy(), secondLook(), { today: TODAY, index: [] }), []);
});

test('each way a second look can disagree is named', () => {
  const p = (crew, fresh, index = []) => problems(crewCopy(crew), secondLook(fresh), { today: TODAY, index }).join(' | ');
  assert.match(p({}, { name: 'Shaky Beats' }), /found "Shaky Beats '27"/);
  assert.match(p({}, { location: 'Chicago, IL' }), /the place differs/);
  assert.match(p({ startsOn: '2027-06-01' }, {}), /the first day differs/);
  assert.match(p({}, { startsOn: '2026-11-01' }), /already started/);
  assert.match(p({}, { startsOn: '2028-09-01' }), /more than 18 months/);
  assert.match(p({}, { startsOn: undefined }), /no first day/);
  assert.match(p({}, { officialUrl: 'https://www.ticketmaster.com/shaky' }), /sells tickets or lists events/);
  assert.match(p({}, { officialUrl: undefined }), /no site of its own/);
  assert.match(p({}, {}, [{ id: 'x', name: 'Shaky Knees', year: "'27", status: 'lineup' }]), /already has Shaky Knees/);
  assert.match(p({ name: 'Shit Fest' }, { name: 'Shit Fest' }), /word list/);
});

test('a site counts as its own unless a ticket or listings site holds it', () => {
  assert.equal(officialProblem('https://lostlandsfestival.com/'), null);
  assert.match(officialProblem('https://tickets.axs.com/x'), /sells tickets/);
  assert.match(officialProblem('http://example.com'), /not https/);
  assert.match(officialProblem('https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc'), /lists events/);
});

test('the list gets the crew\'s copy, so its picks carry over, plus what the second look adds', () => {
  const doc = forCatalog(crewCopy(), secondLook());
  assert.equal(doc.id, 'shaky-knees-2027', 'the crew\'s id');
  assert.equal(doc.name, 'Shaky Knees');
  assert.deepEqual(doc.artists.map((a) => a.name), ['The Strokes', 'boygenius', 'Phoenix'], 'the crew\'s spellings stand; a case-only twin is not added');
  assert.equal(doc.startsOn, '2027-05-07');
  assert.equal(doc.timezone, 'America/New_York');
  assert.equal(doc.officialUrl, undefined);
  assert.ok(doc.meta.sources.includes('https://www.shakykneesfestival.com/'));
});

const run = (lookUp, add = async () => ({ code: 0, out: 'ok' }), answers = async () => true) =>
  check({ query, lookUp, add, answers, today: TODAY, root, now: NOW });

test('a festival that checks out is added under its own id; one that doesn\'t is refused with the reason', async () => {
  await reset();
  await shareFestival(query, crewCopy(), [], 'm', NOW);
  await shareFestival(query, crewCopy({ id: 'not-real-fest-2027', name: 'Not Real Fest' }), [], 'm', NOW);
  const added = [];
  const report = await run(
    async (name) => (name.startsWith('Shaky') ? secondLook() : secondLook({ name: 'Something Else' })),
    async (argv) => { added.push(JSON.parse(readFileSync(argv[1], 'utf8')).id); return { code: 0, out: 'added' }; },
  );
  assert.deepEqual(added, ['shaky-knees-2027']);
  assert.deepEqual(report.added.map((a) => a.id), ['shaky-knees-2027']);
  assert.deepEqual(report.refused.map((r) => r.id), ['not-real-fest-2027']);
  const rows = Object.fromEntries((await db.query('SELECT fest_id, status, note FROM festival_asks')).rows.map((r) => [r.fest_id, r]));
  assert.equal(rows['shaky-knees-2027'].status, 'new', 'published only once the job has opened its PR');
  assert.equal(rows['not-real-fest-2027'].status, 'refused');
  assert.match(rows['not-real-fest-2027'].note, /Something Else/);
  assert.equal(await settleAsk(query, 'shaky-knees-2027', 'published', 'https://github.com/x/y/pull/1'), true);
  assert.equal(await settleAsk(query, 'shaky-knees-2027', 'refused', 'again'), false, 'settled once stays settled');
});

test('a festival with no lineup yet is added as a waiting row, watched at its own site', async () => {
  await reset();
  await shareFestival(query, crewCopy({ artists: [] }), [], 'm', NOW);
  let argv;
  await run(async () => secondLook({ artists: [] }), async (a) => { argv = a; return { code: 0, out: 'ok' }; });
  assert.deepEqual(argv.slice(2), ['--watch', 'https://www.shakykneesfestival.com/']);
});

test('a second look that fails counts a try, and the last allowed try settles it', async () => {
  await reset();
  await shareFestival(query, crewCopy(), [], 'm', NOW);
  for (let i = 1; i <= DESK_MAX_TRIES; i++) {
    const report = await run(async () => { throw new Error('Gemini request failed: 503'); });
    if (i < DESK_MAX_TRIES) assert.equal(report.held.length, 1);
    else assert.equal(report.refused.length, 1);
  }
  assert.equal((await listAsks(query, 10)).length, 0);
});

test('a site that doesn\'t answer, or an add the validator refuses, is refused and leaves nothing waiting', async () => {
  await reset();
  await shareFestival(query, crewCopy(), [], 'm', NOW);
  let report = await run(async () => secondLook(), undefined, async () => false);
  assert.match(report.refused[0].why, /didn't answer/);
  await reset();
  await shareFestival(query, crewCopy(), [], 'm', NOW);
  report = await run(async () => secondLook(), async () => ({ code: 1, out: '❌ bad grid\nmore' }));
  assert.match(report.refused[0].why, /bad grid/);
});

test('the report says when a cap was hit, and old counts go', async () => {
  await reset();
  const { day, month } = buckets(NOW);
  await db.query("INSERT INTO ask_counts (bucket, key, n) VALUES ($1, 'app-day', $3), ($2, 'app-month', 7), ('2026-10-01', 'app-day', 4)", [day, month, ASK_LIMITS.appDay]);
  const report = await run(async () => secondLook());
  assert.deepEqual(report.caps.hit, ['day']);
  assert.equal(report.caps.appMonth, 7);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM ask_counts WHERE bucket = '2026-10-01'")).rows[0].n, 0);
  assert.deepEqual((await capsToday(query, NOW)).hit, ['day']);
});
