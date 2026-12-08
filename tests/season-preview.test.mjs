// The week a city season is born, its link-preview picture is drawn with it.
//
// The weekly feed (scripts/season-feed.mjs, run Thursdays by Gabby's upkeep
// job) adds a row to data/festivals/index.json the first time a season has a
// show. Nothing drew that season's assets/og/<id>.jpg: until v123 the brand
// test went red that week, and since then (a missing picture falls back to
// the default card) the season's shared link would have looked like no
// season in particular until somebody remembered `npm run brand`.
//
// So this runs the real feed, end to end, in a copy of this tree: Dallas–Fort
// Worth taken out (a city with no seasons yet), Ticketmaster answered by a
// stub, and then the copy's own validator and data, brand and season tests.
// A new season with no picture of its own, or one the brand test refuses, is
// a red build here. A second run is the routine week: it draws nothing and
// leaves every picture's bytes alone, so the weekly PR stays data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync, mkdtempSync, readFileSync, writeFileSync, readdirSync, existsSync, symlinkSync, rmSync, statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// What the feed and the checks below read: these folders, and the files at
// the root (the icons, index.html, vercel.json, .gitignore and the like),
// never a key file. Not the whole tree: native builds, screenshots and
// node_modules would make every run slow, and a .env has no business in tmp.
const FOLDERS = ['api', 'assets', 'data', 'js', 'scripts', 'tests', 'vendor', '.gabby'];
const KEY_FILE = /^\.env/;

// A stand-in for Ticketmaster's Discovery API: two music shows a night at
// three DFW rooms across whatever window the feed asks for, no theatre, one
// page each. Sleeps are made instant (the feed paces real calls at 250 ms).
const STUB = `
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, _ms, ...rest) => realSetTimeout(fn, 0, ...rest);
const ROOMS = [
  ['The Bomb Factory', '2713 Canton St', 'Dallas'],
  ['Granada Theater', '3524 Greenville Ave', 'Dallas'],
  ['Trees', '2709 Elm St', 'Dallas'],
];
globalThis.fetch = async (input) => {
  const url = new URL(String(input));
  if (url.hostname !== 'app.ticketmaster.com') throw new Error('stub: no network for ' + url.hostname);
  const events = [];
  if (url.searchParams.get('classificationName') === 'music') {
    const to = url.searchParams.get('endDateTime').slice(0, 10);
    for (let d = new Date(url.searchParams.get('startDateTime').slice(0, 10) + 'T12:00:00Z'); d.toISOString().slice(0, 10) < to; d.setUTCDate(d.getUTCDate() + 1)) {
      const day = d.toISOString().slice(0, 10);
      for (const n of [0, 1]) {
        const [room, line1, town] = ROOMS[(d.getUTCDate() + n) % ROOMS.length];
        const name = 'Probe Band ' + day.replaceAll('-', '') + (n ? ' B' : ' A');
        events.push({
          id: 'stub-' + day + '-' + n, name, url: 'https://www.ticketmaster.com/event/stub' + day + n,
          dates: { start: { localDate: day, localTime: '20:00:00' }, status: { code: 'onsale' } },
          sales: { public: { startDateTime: '2026-01-01T16:00:00Z' } },
          _embedded: {
            attractions: [{ name }],
            venues: [{ name: room, address: { line1 }, city: { name: town }, state: { stateCode: 'TX' } }],
          },
        });
      }
    }
  }
  const body = { _embedded: { events }, page: { number: 0, totalPages: 1, totalElements: events.length } };
  return { ok: true, status: 200, json: async () => body };
};
`;

const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const put = (p, v) => writeFileSync(p, JSON.stringify(v, null, 2) + '\n');

function copyWithoutDfw() {
  const dir = mkdtempSync(join(tmpdir(), 'season-preview-'));
  for (const name of readdirSync(ROOT)) {
    const from = join(ROOT, name);
    if (FOLDERS.includes(name) || (statSync(from).isFile() && !KEY_FILE.test(name))) {
      cpSync(from, join(dir, name), { recursive: true, filter: (src) => !KEY_FILE.test(basename(src)) });
    }
  }
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'), 'dir');
  const isDfw = (name) => name.startsWith('dfw-');
  const indexFile = join(dir, 'data/festivals/index.json');
  put(indexFile, json(indexFile).filter((r) => !isDfw(r.id)));
  const freezeFile = join(dir, 'tests/fixtures/live-pick-keys.json');
  const freeze = json(freezeFile);
  freeze.festivals = Object.fromEntries(Object.entries(freeze.festivals).filter(([id]) => !isDfw(id)));
  put(freezeFile, freeze);
  for (const sub of ['data/festivals', 'assets/og']) {
    for (const f of readdirSync(join(dir, sub))) if (isDfw(f)) rmSync(join(dir, sub, f));
  }
  rmSync(join(dir, 'data/seasons/dfw-artists.json'), { force: true });
  writeFileSync(join(dir, 'ticketmaster-stub.mjs'), STUB);
  return dir;
}

function feed(dir) {
  const r = spawnSync(process.execPath, ['--import', './ticketmaster-stub.mjs', 'scripts/season-feed.mjs', '--city', 'dfw', '--no-jambase'], {
    cwd: dir, encoding: 'utf8', timeout: 120_000,
    env: { ...process.env, TICKETMASTER_API_KEY: 'stub', SEASON_OUT_DIR: '', SEASON_REGISTRY: '' },
  });
  assert.equal(r.status, 0, `the feed failed:\n${r.stdout.slice(-2000)}\n${r.stderr.slice(-2000)}`);
  return r.stdout;
}

const pictures = (dir) => Object.fromEntries(readdirSync(join(dir, 'assets/og')).map((f) => [f, readFileSync(join(dir, 'assets/og', f))]));

test('a feed run that creates a city season leaves a tree whose data and brand tests pass, with a picture for each new season', { timeout: 240_000 }, (t) => {
  const dir = copyWithoutDfw();
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const out = feed(dir);
  const born = json(join(dir, 'data/festivals/index.json')).filter((r) => r.id.startsWith('dfw-')).map((r) => r.id);
  assert.ok(born.length >= 4, `expected the stub's 13 months to make DFW seasons, got ${born.join(', ') || 'none'}`);
  for (const id of born) {
    assert.ok(existsSync(join(dir, 'assets/og', `${id}.jpg`)), `${id} was added to the index without assets/og/${id}.jpg`);
    assert.match(out, new RegExp(`assets/og/${id}\\.jpg`), `the run should say it drew ${id}'s picture`);
  }

  // The copy's own checks, the way CI runs them.
  // NODE_TEST_CONTEXT would make the inner run report to this runner instead
  // of failing on its own.
  const { NODE_TEST_CONTEXT: _ctx, ...env } = process.env;
  const node = (...args) => execFileSync(process.execPath, args, { cwd: dir, env, encoding: 'utf8', stdio: 'pipe' });
  node('scripts/validate-festivals.mjs');
  // The files a new season's rows can trip, chosen to stay quick; the whole
  // suite on a fed copy was run once by hand when this was written (2026-12-08).
  node('--import', './tests/helpers/night-clock.mjs', '--test',
    'tests/brand-assets.test.mjs', 'tests/live-pick-keys.test.mjs', 'tests/data-guards.test.mjs',
    'tests/season-cities.test.mjs', 'tests/festival-index-order.test.mjs');

  // The routine week: every season already has its picture, so none is drawn
  // and none changes (a weekly PR with a binary in it would wait on Kevin).
  const before = pictures(dir);
  const again = feed(dir);
  assert.doesNotMatch(again, /assets\/og\//, 'a routine week drew a picture');
  const after = pictures(dir);
  assert.deepEqual(Object.keys(after).sort(), Object.keys(before).sort());
  for (const [f, bytes] of Object.entries(before)) assert.ok(after[f].equals(bytes), `${f} changed on a routine week`);
});
