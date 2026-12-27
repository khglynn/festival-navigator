// The season tests pass on any date, not just the pinned one (review of #108,
// 2026-11-30).
//
// `npm test` pins every test to TEST_CLOCK (tests/helpers/night-clock.mjs), so
// CI never sees the calendar move. But a season is made of dates: a test that
// lets a season helper read the clock ("updated today", "is it over yet?")
// passes at the pin and goes red the day a real season ends, the moment
// someone runs it at another hour or the pin moves. Twice in one review cycle
// a test leaned on the real date (the machine-clock smoke booting seasons,
// then a description line read without its `now`). So this file runs every
// test file that mentions a season again, in a fresh process each, at moments
// after the seasons in the data have ended, and each run must pass: a season
// test takes its date from the test, never from the day it runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HELPER = './tests/helpers/night-clock.mjs';
const SELF = path.basename(fileURLToPath(import.meta.url));

// Every unit test file that mentions a season, this one excepted, and two a
// rerun here would only repeat. The season feed's end-to-end run
// (season-preview) runs the feed on the machine's own date whatever the pinned
// clock says. The names check (season-names-base) reads no date; it fetches
// main from git, and two at once in one checkout fail on git's shallow.lock
// (#155's CI, 2026-12-24).
const NOT_DATED = new Set([SELF, 'season-preview.test.mjs', 'season-names-base.test.mjs']);
const SEASON_FILES = fs.readdirSync(path.join(ROOT, 'tests'))
  .filter((f) => f.endsWith('.test.mjs') && !NOT_DATED.has(f))
  .filter((f) => /season/i.test(fs.readFileSync(path.join(ROOT, 'tests', f), 'utf8')))
  .sort();

// The day after the first 2027 season ends (Winter, Feb 28, 2027: the gate's
// date), and a moment after every season in the data has ended.
const lastEnd = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/festivals/index.json'), 'utf8'))
  .filter((f) => f.kind === 'season' && typeof f.endsOn === 'string')
  .map((f) => f.endsOn).sort().pop();
const AFTER_ALL = new Date(Date.parse(`${lastEnd}T18:00:00Z`) + 400 * 86400000).toISOString();
const MOMENTS = ['2027-03-01T18:00:00Z', AFTER_ALL];

test('the season test files are found (the list is not vacuous)', () => {
  for (const f of ['season-view.test.mjs', 'season-feed.test.mjs', 'season-alert.test.mjs']) {
    assert.ok(SEASON_FILES.includes(f), `${f} is checked`);
  }
  assert.ok(lastEnd >= '2027-11-30', `the data's last season ends ${lastEnd}`);
});

for (const at of MOMENTS) {
  test(`every season test passes at ${at}, after the seasons it reads have ended`, () => {
    // A fresh runner of its own: NODE_TEST_CONTEXT (set by the runner this
    // file is in) makes a nested `node --test` report to a parent that is not
    // listening, and exit 0 whatever its tests did (found red-checking this).
    const env = { ...process.env, NIGHT_CLOCK: at };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ['--import', HELPER, '--test', '--test-reporter=spec', ...SEASON_FILES.map((f) => `tests/${f}`)],
      { cwd: ROOT, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
    // The spec reporter's own list of what failed, with each one's reason.
    const why = (r.stdout || '').split(/^✖ failing tests:$/m)[1] || '';
    assert.match(r.stdout || '', /ℹ pass [1-9]/, `the run at ${at} ran its tests:\n${(r.stdout || '').slice(-800)}${(r.stderr || '').slice(0, 800)}`);
    assert.equal(r.status, 0, `at ${at}, a season test failed (one that passes in the main run most likely read the real date):\n${why.slice(0, 6000)}\n${(r.stderr || '').slice(0, 2000)}`);
  });
}
