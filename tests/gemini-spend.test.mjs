// What Festival Navigator spends on Gemini, in dollars (Kevin, 2026-12-17):
// api/_lib/gemini-spend.mjs, its SQL run against a real Postgres (PGlite)
// built from db/schema.sql, with Google and Slack handed in, so nothing here
// calls either.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import {
  SPEND, SEARCH, STOPPED, priceFor, costOf, monthSpend, recordSpend, meteredGemini, spendLine,
} from '../api/_lib/gemini-spend.mjs';

let db;
const query = (text, params) => db.query(text, params);
const NOW = new Date('2026-12-17T20:00:00Z');

before(async () => {
  db = new PGlite();
  await db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
});
after(async () => { await db.close(); });
const reset = () => db.exec('DELETE FROM ask_counts;');
const setSpend = (usd, now = NOW) => db.query("INSERT INTO ask_counts (bucket, key, n) VALUES ($1, 'spend-usd', $2)", [`${now.toISOString().slice(0, 7)}-01`, Math.round(usd * 1e6)]);

// An answer Google might give: `usd` worth of output tokens on Neon ($15 per million).
const answer = (usd = 0.15) => ({ text: '{}', usage: { candidatesTokenCount: Math.round(usd / 15 * 1e6) }, model: 'gemini-4-neon', searches: 0 });

test('each listed model is priced from the pricing page, Flash doubling on New Year\'s Day, and anything else at the dearest', () => {
  assert.deepEqual([priceFor('gemini-3.8-flash', NOW).inUsd, priceFor('gemini-3.8-flash', NOW).outUsd], [0.75, 3.75]);
  assert.deepEqual([priceFor('gemini-3.6-flash', new Date('2027-01-01T00:00:00Z')).inUsd, priceFor('gemini-3.8-flash', new Date('2027-03-01T00:00:00Z')).outUsd], [1.50, 7.50]);
  assert.equal(priceFor('models/gemini-3.8-flash-001', NOW).outUsd, 3.75, 'a dated suffix is the same model');
  assert.equal(priceFor('gemini-4-neon', NOW).outUsd, 15);
  assert.equal(priceFor('gemini-4-hydrogen-preview', NOW).outUsd, 7.50);
  // A new release behind the alias, or the alias itself with no modelVersion: never priced low.
  assert.equal(priceFor('gemini-3.9-flash', NOW).outUsd, 20);
  assert.equal(priceFor('gemini-flash-latest', NOW).outUsd, 20);
});

test('a call costs its tokens in and out (thinking as output, grounding\'s tool tokens as input), and searches past the free 5,000', () => {
  const usage = { promptTokenCount: 2000, toolUsePromptTokenCount: 8000, candidatesTokenCount: 6000, thoughtsTokenCount: 4000 };
  // Flash in 2026: 10,000 in at $0.75 and 10,000 out at $3.75 per million = $0.045.
  assert.equal(costOf({ usage, model: 'gemini-3.8-flash', searches: 3 }, { now: NOW }), 45000);
  // The same call with the month's free searches gone: three at $14 per 1,000.
  assert.equal(costOf({ usage, model: 'gemini-3.8-flash', searches: 3 }, { searchesBefore: SEARCH.freePerMonth, now: NOW }), 45000 + 42000);
  assert.equal(costOf({ usage, model: 'gemini-3.8-flash', searches: 3 }, { searchesBefore: SEARCH.freePerMonth - 1, now: NOW }), 45000 + 28000, 'only the two past the line');
  assert.equal(costOf({ usage: null, model: 'gemini-3.8-flash' }, { now: NOW }), 0, 'no usage, nothing billed');
});

test('the meter adds each answer to the month and reads it back in one line', async () => {
  await reset();
  await recordSpend(query, answer(0.15), { now: NOW, notify: null });
  await recordSpend(query, answer(0.30), { now: NOW, notify: null });
  const s = await monthSpend(query, NOW);
  assert.equal(s.usd, 0.45);
  assert.equal(s.calls, 2);
  assert.equal(spendLine(s), 'Gemini, December 2026: $0.45 of the $50.00 stop (heads-up at $20.00), 2 calls');
  assert.equal((await monthSpend(query, new Date('2027-01-01T00:30:00Z'))).usd, 0, 'January starts over (UTC)');
});

test('Kevin hears once as the month passes $20, and once more at the $50 stop', async () => {
  await reset();
  const said = [];
  const notify = async (text) => { said.push(text); return true; };
  await setSpend(SPEND.warnUsd - 0.10);
  await recordSpend(query, answer(0.05), { now: NOW, notify });
  assert.equal(said.length, 0, '$19.95 is under the line');
  await recordSpend(query, answer(0.15), { now: NOW, notify });
  assert.equal(said.length, 1);
  assert.match(said[0], /spent \$20\.10 on Gemini in December 2026, past the \$20\.00 heads-up\. It stops at \$50\.00/);
  await recordSpend(query, answer(0.15), { now: NOW, notify });
  assert.equal(said.length, 1, 'once a month');
  await recordSpend(query, answer(30), { now: NOW, notify });
  assert.equal(said.length, 2);
  assert.match(said[1], /reached its \$50\.00 Gemini stop for December 2026/);
  assert.equal(spendLine(await monthSpend(query, NOW)), 'Gemini, December 2026: $50.25 of the $50.00 stop (stopped until the 1st), 4 calls');
});

test('a heads-up that couldn\'t be sent goes out with the next call that can send it, and only once when calls race', async () => {
  await reset();
  await setSpend(SPEND.warnUsd + 1);
  await recordSpend(query, answer(), { now: NOW, notify: async () => false });
  await recordSpend(query, answer(), { now: NOW, notify: null }); // the desk, on the Air: no Slack hook
  assert.equal((await monthSpend(query, NOW)).warned, false);
  const said = [];
  const notify = async (text) => { await new Promise((r) => setTimeout(r, 5)); said.push(text); return true; };
  await Promise.all(Array.from({ length: 5 }, () => recordSpend(query, answer(), { now: NOW, notify })));
  assert.equal(said.length, 1);
  assert.equal((await monthSpend(query, NOW)).warned, true);
});

test('with no Slack hook set, nothing is claimed and nothing is sent', async () => {
  await reset();
  const hook = process.env.SLACK_WEBHOOK_URL;
  delete process.env.SLACK_WEBHOOK_URL;
  try {
    await setSpend(SPEND.warnUsd + 1);
    await recordSpend(query, answer(), { now: NOW }); // the default: the app's Slack hook
    assert.equal((await monthSpend(query, NOW)).warned, false);
  } finally { if (hook !== undefined) process.env.SLACK_WEBHOOK_URL = hook; }
});

test('a call goes through until the month reaches its stop, then nothing reaches Google until the 1st', async () => {
  await reset();
  let calls = 0;
  const google = async () => { calls++; return answer(0.50); };
  await setSpend(SPEND.stopUsd - 0.25);
  const ok = await meteredGemini(query, 'p', {}, { now: NOW, notify: null, call: google });
  assert.equal(ok.text, '{}');
  const refused = await meteredGemini(query, 'p', {}, { now: NOW, notify: null, call: google });
  assert.deepEqual(refused, { error: STOPPED, status: 429, stopped: true });
  assert.equal(calls, 1);
  const january = await meteredGemini(query, 'p', {}, { now: new Date('2027-01-01T00:30:00Z'), notify: null, call: google });
  assert.equal(january.text, '{}');
  // The desk's own stop is the heads-up line.
  await reset();
  await setSpend(SPEND.deskStopUsd);
  assert.equal((await meteredGemini(query, 'p', {}, { stopUsd: SPEND.deskStopUsd, now: NOW, notify: null, call: google })).stopped, true);
  assert.equal((await meteredGemini(query, 'p', {}, { now: NOW, notify: null, call: google })).text, '{}', 'crews carry on to $50');
});

test('a refused call costs nothing, and a meter that fails after the answer never takes the answer away', async () => {
  await reset();
  const refused = await meteredGemini(query, 'p', {}, { now: NOW, notify: null, call: async () => ({ error: 'Gemini request failed: 404', status: 502, upstream: 404 }) });
  assert.equal(refused.upstream, 404);
  assert.equal((await monthSpend(query, NOW)).calls, 0);
  let reads = 0;
  const flaky = async (text, params) => { if (/INSERT/.test(text)) throw new Error('connection reset'); reads++; return query(text, params); };
  const kept = await meteredGemini(flaky, 'p', {}, { now: NOW, notify: null, call: async () => answer() });
  assert.equal(kept.text, '{}');
  assert.equal(reads, 1);
});

test('before db/schema.sql is applied, calls go through unmetered, as they did before the meter', async () => {
  const bare = new PGlite();
  try {
    const r = await meteredGemini((t, p) => bare.query(t, p), 'p', {}, { now: NOW, notify: null, call: async () => answer() });
    assert.equal(r.text, '{}');
  } finally { await bare.close(); }
});

test('scripts/gemini-spend.mjs reads this month and the last, a line each', async () => {
  await reset();
  await setSpend(3.42);
  await setSpend(12.5, new Date('2026-11-20T00:00:00Z'));
  const { lines } = await import('../scripts/gemini-spend.mjs');
  assert.deepEqual(await lines(query, new Date('2026-12-31T23:00:00Z')), [
    'Gemini, December 2026: $3.42 of the $50.00 stop (heads-up at $20.00), 0 calls',
    'Gemini, November 2026: $12.50 of the $50.00 stop (heads-up at $20.00), 0 calls',
  ]);
  assert.match((await lines(query, new Date('2027-01-05T00:00:00Z')))[1], /^Gemini, December 2026: \$3\.42/, 'January\'s "before" is December');
});
