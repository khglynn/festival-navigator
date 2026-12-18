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
import { shareFestival, settleAsk, listAsks, sharesToday, buckets, ASK_LIMITS, DESK_MAX_TRIES } from '../api/_lib/add-asks.mjs';
import { SPEND } from '../api/_lib/gemini-spend.mjs';
import { check, problems, forCatalog, crewOnlyActs, datesFor, transport, officialProblem, shortName } from '../scripts/festival-asks.mjs';

let db;
const query = (text, params) => db.query(text, params);
const TODAY = '2026-12-16';
const NOW = new Date('2026-12-16T20:00:00Z');
const CREW = 'crew-for-desk-tests';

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
  // A crew's copy with no first day of its own (the usual case) is held to
  // the months its dates name.
  assert.match(p({ dates: 'Sep 18-20, 2027' }, {}), /the dates differ/);
  assert.equal(p({ dates: 'Apr 30 - May 2, 2027' }, { startsOn: '2027-04-30' }), '');
  assert.equal(p({ dates: 'TBA' }, {}), '', 'dates with no month say nothing either way');
});

test('the list states the second look\'s facts, never the crew\'s unchecked ones', () => {
  const doc = forCatalog(
    crewCopy({ dates: 'May 2027', location: 'Atlanta', timezone: 'Europe/Paris', watchUrl: 'https://evil.example/', subtitle: 'Best fest', locationUrl: 'https://evil.example/map', activities: { Sat: [] }, meta: { researchedAt: '2026-12-15', note: 'mine' } }),
    secondLook({ dates: 'May 7-9, 2027', watchUrl: 'https://www.shakykneesfestival.com/lineup' }),
  );
  assert.equal(doc.dates, 'May 7-9, 2027', 'the dates come with the first day they were checked against');
  assert.equal(doc.startsOn, '2027-05-07');
  assert.equal(doc.location, 'Central Park, Atlanta, Georgia');
  assert.equal(doc.timezone, 'America/New_York');
  assert.equal(doc.watchUrl, 'https://www.shakykneesfestival.com/lineup');
  for (const k of ['subtitle', 'locationUrl', 'activities']) assert.equal(doc[k], undefined, k);
  assert.equal(doc.meta.researchedAt, '2026-12-15');
  assert.doesNotMatch(doc.meta.note, /mine/);
});

test('an act spelled with and without accents, or with a billing extra, is one act', () => {
  const doc = forCatalog(
    crewCopy({ artists: [{ name: 'Tiësto' }, { name: 'RÜFÜS DU SOL' }, { name: 'Sabrina Carpenter' }] }),
    secondLook({ artists: [{ name: 'Tiesto' }, { name: 'Rufus Du Sol' }, { name: 'Sabrina Carpenter (DJ Set)' }, { name: 'Phoenix' }] }),
  );
  assert.deepEqual(doc.artists.map((a) => a.name), ['Tiësto', 'RÜFÜS DU SOL', 'Sabrina Carpenter', 'Phoenix']);
  assert.deepEqual(crewOnlyActs(crewCopy({ artists: [{ name: 'Tiësto' }, { name: 'Made Up Act' }] }), secondLook({ artists: [{ name: 'Tiesto' }] })), ['Made Up Act']);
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

// notify: null, so no run here can reach the app's Slack hook.
const run = (lookUp, add = async () => ({ code: 0, out: 'ok' }), answers = async () => true) =>
  check({ query, lookUp, add, answers, today: TODAY, root, now: NOW, notify: null });

test('a festival that checks out is added under its own id; one that doesn\'t is refused with the reason', async () => {
  await reset();
  await shareFestival(query, CREW, crewCopy(), [], 'm', NOW);
  await shareFestival(query, CREW, crewCopy({ id: 'not-real-fest-2027', name: 'Not Real Fest' }), [], 'm', NOW);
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
  await shareFestival(query, CREW, crewCopy({ artists: [] }), [], 'm', NOW);
  let argv;
  await run(async () => secondLook({ artists: [] }), async (a) => { argv = a; return { code: 0, out: 'ok' }; });
  assert.deepEqual(argv.slice(2), ['--watch', 'https://www.shakykneesfestival.com/']);
});

// What research throws (scripts/add-festival.mjs): an Error with its kind.
const failure = (kind, message, more = {}) => Object.assign(new Error(message), { kind, ...more });

test('a second look whose answers are unusable counts a try, and the last allowed try settles it', async () => {
  await reset();
  await shareFestival(query, CREW, crewCopy(), [], 'm', NOW);
  for (let i = 1; i <= DESK_MAX_TRIES; i++) {
    const report = await run(async () => { throw failure('unusable', 'research returned no usable data'); });
    if (i < DESK_MAX_TRIES) assert.equal(report.held.length, 1);
    else assert.equal(report.refused.length, 1);
  }
  assert.equal((await listAsks(query, 10)).length, 0);
});

test('a site that says its page is gone, or an add the validator refuses, is refused with the whole reason', async () => {
  await reset();
  await shareFestival(query, CREW, crewCopy(), [], 'm', NOW);
  let report = await run(async () => secondLook(), undefined, async () => false);
  assert.match(report.refused[0].why, /page is gone/);
  await reset();
  await shareFestival(query, CREW, crewCopy(), [], 'm', NOW);
  // add-festival's own shape: a header, then the reasons on the lines below.
  report = await run(async () => secondLook(), async () => ({ code: 1, out: 'shaky-knees-2027: not added —\n  grid day "Sat" has no dayMeta\n  watchUrl must be an https URL' }));
  assert.match(report.refused[0].why, /not added — grid day "Sat" has no dayMeta watchUrl must be/);
  assert.match((await db.query('SELECT note FROM festival_asks')).rows[0].note, /has no dayMeta/);
});

test('a site that can\'t be reached counts a try rather than refusing', async () => {
  await reset();
  await shareFestival(query, CREW, crewCopy(), [], 'm', NOW);
  const report = await run(async () => secondLook(), undefined, async () => null);
  assert.deepEqual(report.held.map((h) => h.id), ['shaky-knees-2027']);
  assert.equal((await db.query('SELECT tries, status FROM festival_asks')).rows[0].tries, 1);
});

test('a name the list can\'t use is shortened, or refused to be named by hand', async () => {
  assert.equal(shortName('Shaky Knees Music Festival', 'x'), 'Shaky Knees');
  assert.equal(shortName('Bonnaroo Music & Arts Festival', 'x'), 'Bonnaroo');
  assert.equal(shortName('Electric Forest Festival', 'x'), 'Electric Forest');
  assert.equal(shortName('Lightning in a Bottle', 'LIB'), 'LIB', 'the second look\'s name when the crew\'s is too long');
  assert.equal(shortName('Shaky Knees', 'whatever'), 'Shaky Knees', 'a name that fits stands');
  assert.equal(shortName('Electric Daisy Carnival Las Vegas', 'Electric Daisy Carnival'), null);
  await reset();
  await shareFestival(query, CREW, crewCopy({ name: 'Shaky Knees Music Festival' }), [], 'm', NOW);
  let added;
  await run(async () => secondLook(), async (argv) => { added = JSON.parse(readFileSync(argv[1], 'utf8')); return { code: 0, out: 'ok' }; });
  assert.equal(added.name, 'Shaky Knees');
  assert.equal(added.id, 'shaky-knees-2027', 'the id, and so the picks, stand');
  await reset();
  await shareFestival(query, CREW, crewCopy({ name: 'Shaky Knees Atlanta Weekender' }), [], 'm', NOW);
  const report = await run(async () => secondLook({ name: 'Shaky Knees Atlanta Weekender' }));
  assert.match(report.refused[0]?.why || '', /needs shortening by hand/);
});

test('the report says today\'s copies and the month\'s spend; old counts go, old spend stays', async () => {
  await reset();
  const { day, month } = buckets(NOW);
  await db.query("INSERT INTO ask_counts (bucket, key, n) VALUES ($1, 'share-day', $3), ($2, 'spend-usd', 3420000), ($2, 'spend-calls', 41), ('2026-10-01', 'share-day', 4), ('2026-10-01', 'spend-usd', 900000)", [day, month, ASK_LIMITS.shareDay]);
  const report = await run(async () => secondLook());
  assert.deepEqual(report.shares, { shareDay: ASK_LIMITS.shareDay, full: true });
  assert.equal(report.spend, 'Gemini, December 2026: $3.42 of the $50.00 stop (heads-up at $20.00), 41 calls');
  const october = (await db.query("SELECT key FROM ask_counts WHERE bucket = '2026-10-01'")).rows.map((r) => r.key);
  assert.deepEqual(october, ['spend-usd'], 'October\'s count is pruned; its bill is kept');
  assert.deepEqual(await sharesToday(query, NOW), { shareDay: ASK_LIMITS.shareDay, full: true });
});

test('a festival the second look can\'t find is refused at once, costing no more looks', async () => {
  await reset();
  await shareFestival(query, CREW, crewCopy(), [], 'm', NOW);
  const report = await run(async () => { throw failure('notFound', 'could not find "Shaky Knees 2027"'); });
  assert.deepEqual(report.refused.map((r) => r.id), ['shaky-knees-2027']);
  assert.match((await db.query('SELECT note FROM festival_asks')).rows[0].note, /couldn't find it/);
});

test('Gemini failing is not the festival\'s doing: no try, the run ends, and it waits', async () => {
  await reset();
  await shareFestival(query, CREW, crewCopy(), [], 'm', NOW);
  await shareFestival(query, CREW, crewCopy({ id: 'other-fest-2027', name: 'Other Fest' }), [], 'm', NOW);
  let looks = 0;
  const report = await run(async () => { looks++; throw failure('service', 'research failed: Gemini request failed: 503', { upstream: 503 }); });
  assert.equal(looks, 1, 'the run stopped at the first failure');
  assert.match(report.stopped, /503/);
  assert.deepEqual(report.held.map((h) => h.id), ['shaky-knees-2027']);
  assert.deepEqual((await db.query('SELECT tries FROM festival_asks')).rows.map((r) => r.tries), [0, 0]);
  assert.equal((await listAsks(query, 10)).length, 2);
});

test('a key that can\'t reach the desk\'s model falls back to the app\'s for the run, at no cost, and says so', async () => {
  await reset();
  await shareFestival(query, CREW, crewCopy(), [], 'm', NOW);
  const asked = [];
  const report = await check({
    query, add: async () => ({ code: 0, out: 'ok' }), answers: async () => true, today: TODAY, root, now: NOW, notify: null,
    // Google refuses the desk's model (no usage: nothing billed), then answers the app's.
    callGemini: async (prompt, { model }) => (model ? { error: 'Gemini request failed: 404', status: 502, upstream: 404 } : { text: '{}', usage: { promptTokenCount: 1000, candidatesTokenCount: 1000 }, model: 'gemini-3.8-flash' }),
    lookUp: async (name, { model, gemini, grid }) => {
      asked.push([model, grid]);
      const r = await gemini('prompt', model ? { model } : {});
      if (r.error) throw failure('service', `research failed: ${r.error}`, { upstream: r.upstream });
      return secondLook();
    },
  });
  assert.deepEqual(asked, [['gemini-4-neon', false], [null, false]], 'the lineup alone, both times');
  assert.equal(report.model, null);
  assert.equal(report.fellBack, 'gemini-4-neon');
  assert.match(report.spend, /: \$0\.00 of .*, 1 call$/, 'the 404 cost nothing; the flash answer, under a cent');
  assert.deepEqual(report.added.map((a) => a.id), ['shaky-knees-2027']);
});

test('one odd answer is held with a try and the run goes on, so the report still prints', async () => {
  await reset();
  await shareFestival(query, CREW, crewCopy({ id: 'odd-fest-2027', name: 'Odd Fest' }), [], 'm', NOW);
  await new Promise((r) => setTimeout(r, 5));
  await shareFestival(query, CREW, crewCopy(), [], 'm', NOW);
  const report = await run(async (name) => (name.startsWith('Odd')
    ? secondLook({ name: 'Odd Fest', artists: { not: 'a list' }, location: 'Atlanta' })
    : secondLook()), async (argv) => {
    if (argv[1].includes('odd-fest')) throw new Error('boom');
    return { code: 0, out: 'ok' };
  });
  assert.deepEqual(report.held.map((h) => h.id), ['odd-fest-2027']);
  assert.match(report.held[0].why, /broke: boom/);
  assert.deepEqual(report.added.map((a) => a.id), ['shaky-knees-2027']);
  assert.deepEqual(report.added[0].crewOnly, [], 'every act the crew had was found again');
  assert.equal(report.added[0].setTimes, false);
  assert.equal((await db.query("SELECT tries FROM festival_asks WHERE fest_id = 'odd-fest-2027'")).rows[0].tries, 1);
});

test('the desk stops at the heads-up line: spent before a look, or in the middle of one', async () => {
  await reset();
  await shareFestival(query, CREW, crewCopy(), [], 'm', NOW);
  const { month } = buckets(NOW);
  // Google, answering for 10,000 tokens in and 2,000 out on the desk's model: $0.06.
  const google = async () => ({ text: '{}', usage: { promptTokenCount: 10000, candidatesTokenCount: 2000 }, model: 'gemini-4-neon', searches: 2 });
  // A look that calls like research does: twice when the first answer is cut off.
  const twice = async (name, { gemini }) => {
    for (let i = 0; i < 2; i++) {
      const r = await gemini('prompt', {});
      if (r.stopped) throw failure('capped', r.error);
    }
    return secondLook();
  };
  const desk = (lookUp, now = NOW) => check({ query, lookUp, callGemini: google, notify: null, add: async () => ({ code: 0, out: 'ok' }), answers: async () => true, today: now.toISOString().slice(0, 10), root, now });
  await db.query("INSERT INTO ask_counts (bucket, key, n) VALUES ($1, 'spend-usd', $2)", [month, SPEND.deskStopUsd * 1e6 - 10000]);
  let report = await desk(twice);
  assert.equal(report.stopped, 'spend', 'the second call found the desk\'s share spent');
  assert.deepEqual(report.held.map((h) => h.id), ['shaky-knees-2027']);
  assert.match(report.spend, /\$20\.05 of the \$50\.00 stop/);
  assert.equal((await db.query('SELECT tries FROM festival_asks')).rows[0].tries, 0);
  let looked = false;
  report = await desk(async () => { looked = true; return secondLook(); });
  assert.equal(looked, false, 'a spent month starts no look at all');
  assert.equal(report.stopped, 'spend');
  report = await desk(twice, new Date('2027-01-02T12:00:00Z'));
  assert.equal(report.stopped, undefined, 'a new month looks again');
  assert.match(report.spend, /January 2027: \$0\.12 /);
});

test('before db/schema.sql is applied, the desk does nothing and says so', async () => {
  const bare = new PGlite();
  try {
    let looked = false;
    const report = await check({ query: (t, p) => bare.query(t, p), lookUp: async () => { looked = true; }, add: async () => ({ code: 0 }), today: TODAY, root, now: NOW });
    assert.equal(report.missing, true);
    assert.equal(looked, false);
    assert.deepEqual([report.added, report.refused, report.held], [[], [], []]);
  } finally { await bare.close(); }
});

test('research says which kind of failure it was, stops when the meter says so, and uses the model it is handed', async () => {
  const { research } = await import('../scripts/add-festival.mjs');
  const realFetch = globalThis.fetch;
  const hadKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key-not-real';
  const calls = [];
  const answer = (status, text) => new Response(JSON.stringify(status === 200 ? { candidates: [{ content: { parts: [{ text }] } }] } : { error: { status: 'X' } }), { status });
  const kindOf = (p) => p.then(() => 'ok', (e) => `${e.kind}${e.upstream ? `:${e.upstream}` : ''}`);
  try {
    let replies = [];
    globalThis.fetch = async (url) => { calls.push(String(url).split('/models/')[1].split(':')[0]); return replies.shift(); };
    replies = [answer(404)];
    assert.equal(await kindOf(research('X Fest', '', { model: 'desk-model' })), 'service:404');
    assert.deepEqual(calls, ['desk-model']);
    replies = [answer(200, '{"notFound": true}')];
    assert.equal(await kindOf(research('X Fest')), 'notFound');
    replies = [answer(200, 'no json'), answer(200, 'still none')];
    assert.equal(await kindOf(research('X Fest')), 'unusable');
    replies = [answer(200, 'no json')];
    assert.equal(await kindOf(research('X Fest', '', { grid: false })), 'unusable', 'the lineup alone: one ask, not two');
    assert.equal(replies.length, 0);
    // The desk's metered call: the first answer cut off, the second refused.
    const metered = [{ text: 'cut off' }, { error: 'spent', status: 429, stopped: true }];
    let made = 0;
    assert.equal(await kindOf(research('X Fest', '', { gemini: async () => { made++; return metered.shift(); } })), 'capped', 'the second call found the month spent');
    assert.equal(made, 2);
  } finally {
    globalThis.fetch = realFetch;
    if (hadKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = hadKey;
  }
});

test('the printed dates always agree with the checked first day', () => {
  assert.equal(datesFor('May 7-9, 2027', '2027-05-07'), 'May 7-9, 2027');
  assert.equal(datesFor('Sep 30 - Oct 2, 2027', '2027-09-30'), 'Sep 30 - Oct 2, 2027');
  assert.equal(datesFor('May 7-9, 2027', '2027-05-21'), 'Starts May 21, 2027', 'the wrong days');
  assert.equal(datesFor('May 21-23, 2028', '2027-05-21'), 'Starts May 21, 2027', 'the wrong year');
  assert.equal(datesFor(undefined, '2027-05-21'), 'Starts May 21, 2027');
  // The review's case: the crew says May 7-9, the second look starts May 21
  // and prints no dates of its own.
  const doc = forCatalog(crewCopy({ dates: 'May 7-9, 2027' }), secondLook({ startsOn: '2027-05-21', dates: undefined }));
  assert.equal(doc.startsOn, '2027-05-21');
  assert.equal(doc.dates, 'Starts May 21, 2027');
  // A second look whose own text disagrees with its own first day.
  assert.equal(forCatalog(crewCopy(), secondLook({ startsOn: '2027-05-21', dates: 'May 7-9, 2027' })).dates, 'Starts May 21, 2027');
});

test('an outage of the network or the database ends the run with no try counted', async () => {
  assert.equal(transport(new TypeError('fetch failed')), true);
  assert.equal(transport(Object.assign(new Error('x'), { cause: { code: 'ECONNRESET' } })), true);
  assert.equal(transport(Object.assign(new Error('timed out'), { name: 'TimeoutError' })), true);
  assert.equal(transport(new TypeError('Cannot read properties of undefined')), false);
  for (const where of ['lookUp', 'add']) {
    await reset();
    await shareFestival(query, CREW, crewCopy(), [], 'm', NOW);
    await new Promise((r) => setTimeout(r, 5));
    await shareFestival(query, CREW, crewCopy({ id: 'other-fest-2027', name: 'Other Fest' }), [], 'm', NOW);
    let looks = 0;
    const report = await run(
      async () => { looks++; if (where === 'lookUp') throw new TypeError('fetch failed'); return secondLook(); },
      async () => { throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }); },
    );
    assert.equal(looks, 1, `${where}: the run stopped at the first outage`);
    assert.match(report.stopped, /fetch failed|ECONNREFUSED/);
    assert.deepEqual(report.held.map((h) => h.id), ['shaky-knees-2027']);
    assert.deepEqual((await db.query('SELECT tries, status FROM festival_asks ORDER BY fest_id')).rows.map((r) => [r.tries, r.status]), [[0, 'new'], [0, 'new']], where);
  }
});

test('research counts a call that never got an answer as Gemini failing', async () => {
  const { research } = await import('../scripts/add-festival.mjs');
  const realFetch = globalThis.fetch;
  const hadKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key-not-real';
  try {
    globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
    await assert.rejects(research('X Fest', '', { grid: false }), (e) => e.kind === 'service');
  } finally {
    globalThis.fetch = realFetch;
    if (hadKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = hadKey;
  }
});

test('a festival refused on its last try is reported refused, not waiting', async () => {
  await reset();
  await shareFestival(query, CREW, crewCopy(), [], 'm', NOW);
  const odd = async () => secondLook();
  const boom = async () => { throw new TypeError('Cannot read properties of undefined'); };
  let report;
  for (let i = 1; i <= DESK_MAX_TRIES; i++) {
    report = await run(odd, boom);
    if (i < DESK_MAX_TRIES) assert.deepEqual([report.held.length, report.refused.length], [1, 0], `try ${i}`);
  }
  assert.deepEqual([report.held.length, report.refused.length], [0, 1], 'the last try');
  assert.match(report.refused[0].why, /broke/);
  assert.equal((await db.query('SELECT status FROM festival_asks')).rows[0].status, 'refused');
});
