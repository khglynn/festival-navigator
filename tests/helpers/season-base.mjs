// The city seasons' names checked against main (2026-12-08): every name and
// month a season file held where this change began must still be on disk,
// unless tests/fixtures/season-names-let-go.json lets it go. The rule itself
// is api/_lib/pick-keys.mjs seasonBaseProblems; this file only finds "where
// this change began" and reads the season files there from git.
//
// Where a change begins is NOT main's tip. CI runs on every branch push too,
// and a branch cut before a weekly data merge lacks the names that merge
// added without having dropped any. So:
//   - a pull_request run in GitHub Actions checks out the PR merged into
//     main; that merge commit's first parent is main as the merge saw it.
//     The checkout is one commit deep, so the parent is fetched by its sha.
//   - any other Actions run (a branch push) skips: the PR's own run checks.
//   - anywhere else (a laptop, the merge gate's machine): the merge base of
//     HEAD and origin/main, when this clone has both, else skip and say why.
//   - SEASON_NAMES_BASE=<commit> picks the base by hand.
// No workflow change: CI's checkout already leaves `origin` fetchable.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { seasonBaseProblems, LET_GO_FILE } from '../../api/_lib/pick-keys.mjs';

const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 << 20 }).trim();
const tryGit = (root, args) => { try { return git(root, args); } catch { return null; } };
const isCommit = (root, ref) => tryGit(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]) !== null;

// -> { base, why } or { skip } or { error }
export function findBase(root, env = process.env) {
  if (env.SEASON_NAMES_BASE) {
    return isCommit(root, env.SEASON_NAMES_BASE) ? { base: env.SEASON_NAMES_BASE, why: 'SEASON_NAMES_BASE' } : { error: `SEASON_NAMES_BASE=${env.SEASON_NAMES_BASE} is not a commit in this clone` };
  }
  if (env.GITHUB_ACTIONS === 'true') {
    if (env.GITHUB_EVENT_NAME !== 'pull_request') return { skip: `a ${env.GITHUB_EVENT_NAME || 'non-PR'} run; the pull request's run checks against main` };
    const parents = (tryGit(root, ['cat-file', '-p', 'HEAD']) || '').split('\n').filter((l) => l.startsWith('parent ')).map((l) => l.slice(7));
    if (parents.length !== 2) return { error: `a pull_request run should check out a merge commit, but HEAD has ${parents.length} parent(s)` };
    const [main] = parents;
    if (!isCommit(root, main)) {
      try { git(root, ['fetch', '--no-tags', '--depth=1', 'origin', main]); }
      catch (e) { return { error: `could not fetch main (${main}) to compare season names with: ${(e.stderr || e.message).trim()}` }; }
    }
    return { base: main, why: 'the pull request\'s base' };
  }
  if (!isCommit(root, 'HEAD')) return { skip: 'not a git checkout' };
  if (!isCommit(root, 'origin/main')) return { skip: 'no origin/main in this clone (git fetch origin main, then run it again)' };
  const base = tryGit(root, ['merge-base', 'HEAD', 'origin/main']);
  return base ? { base, why: 'where this branch left origin/main' } : { skip: 'HEAD and origin/main share no history in this clone' };
}

// The problems this tree has against `base`: season files there (kind
// 'season') read from git, this tree's copies read from disk, uncommitted
// edits included.
export function seasonBaseCheck(root, base) {
  const letGoPath = join(root, LET_GO_FILE);
  const letGo = existsSync(letGoPath) ? JSON.parse(readFileSync(letGoPath, 'utf8')).seasons || {} : {};
  const dir = join(root, 'data/festivals');
  const here = new Map(readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => [f, join(dir, f)]));
  const problems = [];
  let checked = 0;
  const listing = git(root, ['ls-tree', '--name-only', base, 'data/festivals/']).split('\n').filter(Boolean);
  for (const path of listing) {
    const file = path.slice('data/festivals/'.length);
    if (!file.endsWith('.json') || file === 'index.json') continue;
    let was;
    try { was = JSON.parse(git(root, ['show', `${base}:${path}`])); } catch { continue; } // not JSON on main: the validator's business
    if (was.kind !== 'season') continue;
    checked++;
    const now = here.has(file) ? JSON.parse(readFileSync(here.get(file), 'utf8')) : null;
    problems.push(...seasonBaseProblems(was, now, letGo));
  }
  return { checked, problems };
}
