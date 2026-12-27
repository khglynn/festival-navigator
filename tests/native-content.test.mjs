// What the iPhone app leaves out, and that it leaves it out everywhere it reads
// a festival file (js/app-content.js, 2026-12-24): the city seasons and the
// late-night lists Do512 and DoTheBay wrote. The website keeps them all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appCatalog, appFestival } from '../js/app-content.js';
import { buildWww } from '../native/build-www.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const data = (f) => JSON.parse(readFileSync(join(ROOT, 'data/festivals', f), 'utf8'));
const THEIRS = /do512\.com|dothebay\.com/i;
const page = { origin: 'capacitor://localhost', hostname: 'localhost', host: 'localhost', protocol: 'capacitor:', hash: '', href: 'capacitor://localhost/' };
globalThis.location = page;
globalThis.window = { location: page };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {}, clear() {} };

test('no season and no late-night list of theirs ships in the app, and every festival’s own lineup does', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fn-content-'));
  try {
    const out = join(dir, 'www');
    buildWww({ out });
    const shipped = readdirSync(join(out, 'data/festivals'));
    const index = JSON.parse(readFileSync(join(out, 'data/festivals/index.json'), 'utf8'));
    for (const f of data('index.json')) {
      if (f.kind === 'season') {
        assert.ok(!shipped.includes(`${f.id}.json`), `${f.id} stays on the website`);
        assert.deepEqual(index.find((x) => x.id === f.id), { id: f.id, kind: 'season' }, 'the app knows the name of what it left out, and nothing else about it');
      } else assert.ok(shipped.includes(`${f.id}.json`), `${f.id} ships`);
    }
    // A night off another company's listing carries that listing's page or its
    // tickets; a festival's own lineup never does.
    for (const f of shipped.filter((n) => n !== 'index.json')) {
      const around = JSON.parse(readFileSync(join(out, 'data/festivals', f), 'utf8')).artists.filter((a) => a.page || a.tickets);
      assert.deepEqual(around.map((a) => a.name), [], f);
    }
    // Only these two have any. A third means a festival's own acts got a link
    // of their own, and the app would drop them without a word.
    const cut = readdirSync(join(ROOT, 'data/festivals')).filter((n) => n.endsWith('.json') && n !== 'index.json' && data(n).kind !== 'season' && data(n).artists.some((a) => a.page || a.tickets));
    assert.deepEqual(cut, ['acl-2026.json', 'portola-2026.json']);
    for (const f of shipped) assert.doesNotMatch(readFileSync(join(out, 'data/festivals', f), 'utf8'), THEIRS, f);
    for (const id of ['acl-2026', 'portola-2026']) {
      const ours = JSON.parse(readFileSync(join(out, `data/festivals/${id}.json`), 'utf8'));
      assert.deepEqual(ours.days, data(`${id}.json`).days, `${id}'s own stages and times are whole`);
      const names = new Set(ours.artists.map((a) => a.name));
      assert.deepEqual(ours.artists, data(`${id}.json`).artists.filter((a) => !a.page && !a.tickets), `${id}: the rest of its lineup is untouched`);
      assert.ok(!Object.keys(ours.dayMeta).some((k) => /folsom|afters|late nights/i.test(k)), `${id}: no heading over nothing`);
      for (const d of Object.values(ours.days)) for (const s of d.artists || []) assert.ok(names.has(s.name), `${id}: ${s.name} is still in the lineup`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the live site’s files, which still carry it all, are read the same way inside the app; the website reads them whole', async () => {
  const live = { '/data/festivals/index.json': data('index.json'), '/data/festivals/acl-2026.json': data('acl-2026.json'), '/data/festivals/austin-winter-2027.json': data('austin-winter-2027.json') };
  globalThis.fetch = async (path) => new Response(JSON.stringify(live[path]), { status: live[path] ? 200 : 404 });
  const app = await import('../js/festivals.js?app');
  await app.loadFestivalIndex();
  assert.ok(app.FESTIVAL_INDEX.length > 20 && app.FESTIVAL_INDEX.every((f) => f.kind !== 'season'));
  assert.equal(app.notInApp('austin-winter-2027'), true);
  assert.equal(app.notInApp('acl-2026'), false);
  assert.doesNotMatch(JSON.stringify(await app.loadFestival('acl-2026')), THEIRS);
  assert.doesNotMatch(JSON.stringify(await app.fetchFestivalFile('acl-2026')), THEIRS);
  assert.equal(await app.fetchFestivalFile('austin-winter-2027'), null);
  await assert.rejects(app.loadFestival('austin-winter-2027'), /isn't in the app/);

  Object.assign(page, { protocol: 'https:', hostname: 'fest.kevinhg.com', host: 'fest.kevinhg.com', origin: 'https://fest.kevinhg.com' });
  const web = await import('../js/festivals.js?web');
  await web.loadFestivalIndex();
  assert.deepEqual(web.FESTIVAL_INDEX, live['/data/festivals/index.json']);
  assert.deepEqual(await web.loadFestival('austin-winter-2027'), live['/data/festivals/austin-winter-2027.json']);
  assert.match(JSON.stringify(await web.loadFestival('acl-2026')), THEIRS);
  assert.equal(web.notInApp('austin-winter-2027'), false);
});

test('nothing left out, nothing changed', () => {
  const plain = data('coachella-2027.json');
  assert.equal(appFestival(plain), plain, 'the same object');
  assert.equal(appFestival(null), null);
  assert.deepEqual(appCatalog([{ id: 'a' }, { id: 'b', kind: 'season' }]), { list: [{ id: 'a' }], left: ['b'] });
});
