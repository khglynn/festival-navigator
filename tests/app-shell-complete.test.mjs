// The offline app shell must carry every module the app imports — a worker
// that caches app.js and wall.js but not the two modules they just grew
// boots online and dies offline on the first missing import (Codex gate,
// 2026-08-27). This walks the static import graph from the entry module and
// fails when service-worker.js's APP_CORE falls behind, so adding a module
// without caching it is a red build, not a field failure.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY = '/js/v3/app.js';

// Static imports, re-exports AND dynamic `import('./x.js')` calls — a module
// only ever loaded lazily still has to be in the offline shell.
function staticImports(file) {
  const src = readFileSync(join(ROOT, file), 'utf8');
  const out = [];
  for (const m of src.matchAll(/^\s*(?:import|export)\s+[^'"]*?from\s+['"](\.{1,2}\/[^'"]+)['"]/gm)) out.push(m[1]);
  for (const m of src.matchAll(/^\s*import\s+['"](\.{1,2}\/[^'"]+)['"]/gm)) out.push(m[1]);
  for (const m of src.matchAll(/\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) out.push(m[1]);
  return out.map((spec) => '/' + relative(ROOT, resolve(join(ROOT, dirname(file)), spec)).split('\\').join('/'));
}

// Only the atomic core counts: a module demoted to the best-effort
// APP_EXTRAS list would still be missing on a phone whose install skipped it.
function appCore(sw) {
  const block = sw.match(/const APP_CORE = \[([\s\S]*?)\];/);
  assert.ok(block, 'service-worker.js declares APP_CORE');
  return new Set([...block[1].matchAll(/'(\/[^']+)'/g)].map((m) => m[1]));
}

function walk(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const dep of staticImports(file)) walk(dep, seen);
  return seen;
}

test('every module reachable from js/v3/app.js by static import is in the service worker\'s APP_CORE', () => {
  const sw = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
  const core = appCore(sw);
  const reachable = [...walk(ENTRY)].sort();
  assert.ok(reachable.length > 20, `walked ${reachable.length} modules — the walker found the graph`);
  const missing = reachable.filter((f) => !core.has(f));
  assert.deepEqual(missing, [], `add to APP_CORE in service-worker.js (and bump CACHE_VERSION): ${missing.join(', ')}`);
});

test('the festival catalog is data, never shell: adding a festival is not a build (v123)', () => {
  // In APP_CORE the catalog was hashed into ASSET_STAMP, so every festival
  // added to the list needed a restamp and put a reload strip on every phone.
  // The install seeds it into the data cache instead (service-worker.js CATALOG).
  const sw = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
  const core = appCore(sw);
  const data = [...core].filter((f) => f.startsWith('/data/'));
  assert.deepEqual(data, [], `festival data in APP_CORE makes a data push a release: ${data.join(', ')}`);
  assert.match(sw, /const CATALOG = '\/data\/festivals\/index\.json';/, 'the install still seeds the catalog');
});

test('the walker would catch a module that is imported but not cached', () => {
  const sw = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
  const core = appCore(sw);
  assert.ok(core.has('/js/v3/filters.js') && core.has('/js/v3/now.js'), 'the two modules v40 forgot are in the core');
  // Remove one from a copy of the core and the same check must fail.
  const without = new Set([...core].filter((f) => f !== '/js/v3/now.js'));
  const missing = [...walk(ENTRY)].filter((f) => !without.has(f));
  assert.deepEqual(missing, ['/js/v3/now.js']);
});

// Changing a cached asset without bumping CACHE_VERSION ships bytes existing
// installs never fetch (Codex gate, 2026-08-29). The stamp is a hash of every
// APP_CORE file; scripts/sw-stamp.mjs writes it and bumps the version in one
// go, so this failing means: run that script.
test('the service worker stamp matches the cached assets (run node scripts/sw-stamp.mjs after changing any)', async () => {
  const { assetStamp, readStamp } = await import('../scripts/sw-stamp.mjs');
  const sw = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
  assert.equal(readStamp(sw), assetStamp(sw), 'cached assets changed — node scripts/sw-stamp.mjs bumps CACHE_VERSION and re-stamps');
});

test('index.html asks at once for every file the first open needs, and only those', async () => {
  const { firstModules, withPreloads } = await import('../scripts/sw-stamp.mjs');
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const [block] = html.match(/<!-- PRELOAD:BEGIN[\s\S]*?PRELOAD:END -->/);
  const asked = [...block.matchAll(/^\s*'(\/js\/[^']+)',$/gm)].map((m) => m[1]);
  assert.deepEqual(asked, firstModules(ROOT), 'run node scripts/sw-stamp.mjs');
  assert.ok(asked.length > 40, `the walker found the graph (${asked.length})`);
  assert.ok(!asked.includes('/js/v3/attach.js'), 'a file fetched when it is wanted is not asked for up front');
  assert.equal(withPreloads(html, ROOT), html, 'a second run changes nothing');
});
