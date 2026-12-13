// City-season names checked against main (2026-12-08). A season's freeze
// catches up only the week a season is born, and the weekly feed's PR merges
// without an AI review (the merge gate's data lane), so between freezes a
// name could leave a season file by hand and nothing else would notice.
// The validator catches most of that offline (data/seasons/<city>-artists.json
// must find each of its names in a season file); this closes the rest: a name
// taken off the season file AND the list. How the base is found, and why it
// is never main's tip: tests/helpers/season-base.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seasonBaseProblems, isLetGo, letGoProblems, LET_GO_FILE } from '../api/_lib/pick-keys.mjs';
import { findBase, seasonBaseCheck } from './helpers/season-base.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('this tree keeps every city-season name and month it began with', (t) => {
  const found = findBase(ROOT);
  if (found.skip) return t.skip(found.skip);
  assert.ok(!found.error, found.error);
  const { checked, problems } = seasonBaseCheck(ROOT, found.base);
  t.diagnostic(`compared ${checked} season file(s) with ${found.base.slice(0, 12)} (${found.why})`);
  assert.deepEqual(problems, []);
});

// ---- the rule ----------------------------------------------------------------------

const season = (artists) => ({ id: 'town-winter-2027', kind: 'season', artists });
const show = (name, day = 'January') => ({ name, day, date: '2027-01-08', venue: 'Mohawk' });

test('a season name or month main held fails when it goes missing, and the message says how to put it back', () => {
  const was = season([show('Kept'), show('Dropped'), show('Only In Feb', 'February')]);
  assert.deepEqual(seasonBaseProblems(was, season([show('Kept'), show('Dropped'), show('Only In Feb', 'February'), show('New')])), [], 'growing is the normal week');

  const [p] = seasonBaseProblems(was, season([show('Kept'), show('Only In Feb', 'February')]));
  assert.match(p, /town-winter-2027: 1 name\(s\) or month\(s\) on main are missing here: "Dropped"/);
  assert.match(p, /scripts\/season-feed\.mjs, never by hand/);
  assert.match(p, new RegExp(LET_GO_FILE.replace(/\./g, '\\.')), 'and names the one sanctioned way to drop it');

  const [m] = seasonBaseProblems(was, season([show('Kept'), show('Dropped'), show('Only In Feb')]));
  assert.match(m, /"February"/, 'a month label is a key too (day notes hang on it)');

  const [r] = seasonBaseProblems(was, season([show('kept'), show('Dropped'), show('Only In Feb', 'February')]));
  assert.match(r, /"Kept"/, 'a change of case is a rename');

  assert.match(seasonBaseProblems(was, null)[0], /on main but gone from this tree/);
});

const yes = 'Kevin, 2026-12-10: "drop it, it was a karaoke night"';

test('a name the let-go file names for that season may leave; the same name in another season may not', () => {
  const was = season([show('Kept'), show('Dropped')]);
  const now = season([show('Kept')]);
  assert.deepEqual(seasonBaseProblems(was, now, { 'town-winter-2027': { Dropped: yes } }), []);
  assert.equal(seasonBaseProblems(was, now, { 'town-spring-2027': { Dropped: yes } }).length, 1);
  assert.ok(isLetGo({ 'town-winter-2027': { Dropped: yes } }, 'town-winter-2027', 'Dropped'), 'the feed asks the same question');
  assert.ok(!isLetGo({ 'town-winter-2027': { Dropped: yes } }, 'town-winter-2027', 'toString'), 'only names written there count');
});

test('a let-go entry is Kevin\'s yes, so it must say his words and the date; the file itself is well formed', () => {
  assert.deepEqual(letGoProblems({ 'town-winter-2027': { Dropped: yes } }), []);
  assert.match(letGoProblems({ 'town-winter-2027': { Dropped: 'ok' } })[0], /needs Kevin's yes as "Kevin, YYYY-MM-DD/);
  assert.match(letGoProblems({ 'town-winter-2027': ['Dropped'] })[0], /give an object/);
  const letGo = JSON.parse(readFileSync(join(ROOT, LET_GO_FILE), 'utf8'));
  assert.equal(typeof letGo.note, 'string');
  assert.deepEqual(letGoProblems(letGo.seasons), []);
});

// ---- finding the base, in a throwaway repo -----------------------------------------

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'season-base-'));
  const run = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const put = (names) => {
    mkdirSync(join(dir, 'data/festivals'), { recursive: true });
    writeFileSync(join(dir, 'data/festivals/index.json'), '[]');
    writeFileSync(join(dir, 'data/festivals/town-winter-2027.json'), JSON.stringify(season(names.map((n) => show(n)))));
    writeFileSync(join(dir, 'data/festivals/some-fest.json'), JSON.stringify({ id: 'some-fest', artists: [{ name: 'Not A Season', day: 'Friday' }] }));
  };
  run('init', '-q', '-b', 'main');
  return { dir, run, put };
}
const local = {}; // no GITHUB_ACTIONS: a laptop's or the merge gate's run

test('in a clone: a hand edit that drops a season name fails, uncommitted or committed', () => {
  const { dir, run, put } = repo();
  put(['A', 'B']); run('add', '-A'); run('commit', '-qm', 'main');
  run('update-ref', 'refs/remotes/origin/main', 'HEAD');
  run('switch', '-qc', 'edit');
  put(['A']);
  const found = findBase(dir, local);
  assert.ok(found.base, JSON.stringify(found));
  const r = seasonBaseCheck(dir, found.base);
  assert.equal(r.checked, 1, 'only season files are read');
  assert.match(r.problems[0], /"B"/);
  run('commit', '-qam', 'drop B');
  assert.match(seasonBaseCheck(dir, findBase(dir, local).base).problems[0], /"B"/);
});

test('in a clone: a branch cut before main gained a name has dropped nothing (CI runs on branch pushes too)', () => {
  const { dir, run, put } = repo();
  put(['A']); run('add', '-A'); run('commit', '-qm', 'one');
  run('branch', 'older');
  put(['A', 'C']); run('commit', '-qam', 'the weekly feed adds C');
  run('update-ref', 'refs/remotes/origin/main', 'HEAD');
  run('switch', '-q', 'older');
  writeFileSync(join(dir, 'README'), 'code change'); run('add', '-A'); run('commit', '-qm', 'unrelated');
  const found = findBase(dir, local);
  assert.deepEqual(seasonBaseCheck(dir, found.base).problems, [], 'compared with where the branch left main, not main\'s tip');
});

test('in a pull_request run: the base is the merge commit\'s first parent (main), and other Actions runs skip', () => {
  const { dir, run, put } = repo();
  put(['A', 'B']); run('add', '-A'); run('commit', '-qm', 'main');
  const main = run('rev-parse', 'HEAD');
  run('switch', '-qc', 'pr');
  put(['A']); run('commit', '-qam', 'drop B');
  run('switch', '-q', 'main');
  run('merge', '-q', '--no-ff', '--no-edit', 'pr'); // what actions/checkout puts at HEAD for a PR
  const ci = { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'pull_request' };
  const found = findBase(dir, ci);
  assert.equal(found.base, main);
  assert.match(seasonBaseCheck(dir, found.base).problems[0], /"B"/);
  assert.match(findBase(dir, { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push' }).skip, /pull request's run checks/);
  run('reset', '-q', '--hard', main); // no merge commit at HEAD: say so rather than guess
  assert.match(findBase(dir, ci).error, /merge commit/);
});

test('with no origin/main the check says why it skipped; SEASON_NAMES_BASE picks a base by hand', () => {
  const { dir, run, put } = repo();
  put(['A', 'B']); run('add', '-A'); run('commit', '-qm', 'main');
  assert.match(findBase(dir, local).skip, /no origin\/main/);
  const first = run('rev-parse', 'HEAD');
  assert.equal(findBase(dir, { SEASON_NAMES_BASE: first }).base, first);
  assert.match(findBase(dir, { SEASON_NAMES_BASE: 'nope' }).error, /not a commit/);
});
