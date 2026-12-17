// Add yours (2026-12-16): the add's lookup limits and the copy of a festival
// saved "for everyone", run as THE SQL api/festival-add.js runs
// (api/_lib/add-asks.mjs) against a real Postgres (PGlite) built from
// db/schema.sql: never a re-typed copy (AGENTS.md, the merge SQL bullet).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { spendLookup, shareFestival, crewKey, buckets, ASK_LIMITS, CAPPED } from '../api/_lib/add-asks.mjs';

let db;
const query = (text, params) => db.query(text, params);
const CREW_A = 'crew-a-for-tests';
const CREW_B = 'crew-b-for-tests';
const DAY = new Date('2026-12-16T20:00:00Z');

before(async () => {
  db = new PGlite();
  await db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
});
after(async () => { await db.close(); });

const reset = () => db.exec('DELETE FROM ask_counts; DELETE FROM festival_asks;');

test('a crew gets three lookups a day, and the fourth says so without touching the app\'s count', async () => {
  await reset();
  for (let i = 0; i < ASK_LIMITS.crewDay; i++) assert.equal(await spendLookup(query, CREW_A, DAY), null);
  assert.deepEqual(await spendLookup(query, CREW_A, DAY), { cap: 'crew', error: CAPPED.crew });
  const app = await db.query("SELECT n FROM ask_counts WHERE key = 'app-day'");
  assert.equal(app.rows[0].n, ASK_LIMITS.crewDay, 'the refused lookup never reached the app\'s count');
  // Another crew is not held by the first one's three.
  assert.equal(await spendLookup(query, CREW_B, DAY), null);
  // And the next day starts over.
  assert.equal(await spendLookup(query, CREW_A, new Date('2026-12-17T01:00:00Z')), null);
});

test('the app\'s day and month caps hold across crews', async () => {
  await reset();
  const { day, month } = buckets(DAY);
  await db.query("INSERT INTO ask_counts (bucket, key, n) VALUES ($1, 'app-day', $2)", [day, ASK_LIMITS.appDay]);
  assert.deepEqual(await spendLookup(query, CREW_A, DAY), { cap: 'day', error: CAPPED.day });
  await reset();
  await db.query("INSERT INTO ask_counts (bucket, key, n) VALUES ($1, 'app-month', $2)", [month, ASK_LIMITS.appMonth]);
  assert.deepEqual(await spendLookup(query, CREW_A, DAY), { cap: 'month', error: CAPPED.month });
  // The month is the calendar month (UTC): January starts over.
  assert.equal(await spendLookup(query, CREW_B, new Date('2027-01-01T00:30:00Z')), null);
});

test('the counts never hold a crew token, only its hash', async () => {
  await reset();
  await spendLookup(query, CREW_A, DAY);
  const keys = (await db.query('SELECT key FROM ask_counts')).rows.map((r) => r.key);
  assert.ok(keys.includes(crewKey(CREW_A)));
  assert.ok(keys.every((k) => !k.includes(CREW_A)));
  await assert.rejects(db.query("INSERT INTO ask_counts (bucket, key, n) VALUES ('2026-12-16', $1, 1)", [`crew:${CREW_A}`]),
    'the table itself refuses a key that is not a hash');
});

test('lookups at once each get their own number', async () => {
  await reset();
  const results = await Promise.all(Array.from({ length: 5 }, () => spendLookup(query, CREW_A, DAY)));
  assert.equal(results.filter((r) => r === null).length, ASK_LIMITS.crewDay);
  assert.equal(results.filter((r) => r && r.cap === 'crew').length, 2);
});

const fest = (id, extra = {}) => ({ id, name: 'Shaky Knees', year: "'27", artists: [], ...extra });

test('a festival shared twice is one row with a count, and carries no crew or person', async () => {
  await reset();
  assert.equal(await shareFestival(query, fest('shaky-knees-2027'), ['https://example.com/a'], 'gemini-x'), true);
  assert.equal(await shareFestival(query, fest('shaky-knees-2027', { dates: 'May 2027' }), [], 'gemini-y'), true);
  const { rows } = await db.query("SELECT * FROM festival_asks WHERE fest_id = 'shaky-knees-2027'");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].asks, 2);
  assert.equal(rows[0].status, 'new');
  assert.equal(rows[0].doc.dates, 'May 2027', 'an unsettled ask keeps the latest research');
  const columns = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'festival_asks'")).rows.map((r) => r.column_name);
  for (const who of ['token', 'created_by', 'person']) assert.ok(!columns.includes(who), `festival_asks has no ${who} column`);
});

test('once the desk has settled a festival, a later ask counts but changes nothing', async () => {
  await reset();
  await shareFestival(query, fest('settled-fest-2027'), [], 'm');
  await db.query("UPDATE festival_asks SET status = 'refused', note = 'no official page' WHERE fest_id = 'settled-fest-2027'");
  await shareFestival(query, fest('settled-fest-2027', { dates: 'later' }), [], 'm2');
  const { rows } = await db.query("SELECT * FROM festival_asks WHERE fest_id = 'settled-fest-2027'");
  assert.equal(rows[0].status, 'refused');
  assert.equal(rows[0].asks, 2);
  assert.equal(rows[0].doc.dates, undefined);
  assert.equal(rows[0].model, 'm');
});

test('before the tables exist, the add runs as it did: no limit spent, nothing shared, no error', async () => {
  const bare = new PGlite();
  try {
    const q = (text, params) => bare.query(text, params);
    assert.equal(await spendLookup(q, CREW_A, DAY), null);
    assert.equal(await shareFestival(q, fest('early-fest-2027'), [], 'm'), false);
  } finally { await bare.close(); }
});

test('a second Gemini call for a cut-off answer counts against the app, not the crew', async () => {
  await reset();
  assert.equal(await spendLookup(query, CREW_A, DAY), null);
  assert.equal(await spendLookup(query, null, DAY), null);
  const rows = Object.fromEntries((await db.query('SELECT key, n FROM ask_counts')).rows.map((r) => [r.key, r.n]));
  assert.equal(rows[crewKey(CREW_A)], 1, 'the crew spent one lookup');
  assert.equal(rows['app-day'], 2, 'the app counted two calls');
  assert.equal(rows['app-month'], 2);
});

test('copies kept for everyone are capped per day, since each costs the desk a read', async () => {
  await reset();
  const { day } = buckets(DAY);
  await db.query("INSERT INTO ask_counts (bucket, key, n) VALUES ($1, 'share-day', $2)", [day, ASK_LIMITS.shareDay]);
  assert.equal(await shareFestival(query, fest('one-too-many-2027'), [], 'm', DAY), false);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM festival_asks')).rows[0].n, 0);
  assert.equal(await shareFestival(query, fest('next-day-2027'), [], 'm', new Date('2026-12-17T03:00:00Z')), true);
});
