// The other half of the iPhone's widgets: what the page said (js/v3/glance.js)
// becomes the pictures iOS puts up by itself, for days, with no signal
// (native/ios/App/Shared/Drawing.swift). That file is plain Swift, so it runs
// here, wherever there's a Swift compiler: GitHub's Linux runners have one, and
// SWIFTC names one kept elsewhere. Without one this is skipped, out loud.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const page = { origin: 'capacitor://localhost', hostname: 'localhost', host: 'localhost', protocol: 'capacitor:', hash: '', href: 'capacitor://localhost/' };
globalThis.location = page;
globalThis.window = { location: page };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => ({ getItem: () => null, setItem() {}, removeItem() {} }) });
const { momentsOf } = await import('../js/v3/glance.js');

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SWIFTC = process.env.SWIFTC || 'swiftc';
const skip = spawnSync(SWIFTC, ['--version']).status === 0 ? false : 'no Swift compiler here (set SWIFTC to one)';

const MIN = 60000;
const at = (h, m = 0) => Date.UTC(2027, 2, 6, h, m); // 7 PM is 3 AM the next day, here: only the gaps matter
const set = (name, from, to) => ({ name, stage: `${name}’s`, at: from, to, starts: '8:15', full: 'Fri 8:15 PM', ends: '', tint: '#f56447', glow: 1, night: '2027-03-05', zone: 'America/Los_Angeles', fid: 'x', dropIn: false });

test('the pictures: a minute at a time while it matters, right ones after that, and none that lies', { skip }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fn-drawings-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const shared = join(ROOT, 'native/ios/App/Shared');
  execFileSync(SWIFTC, ['-parse-as-library', join(shared, 'Glance.swift'), join(shared, 'Drawing.swift'), join(ROOT, 'tests/helpers/drawings.swift'), '-o', join(dir, 'drawings')], { stdio: ['ignore', 'ignore', 'pipe'] });
  const draw = (sets, said, ...nows) => {
    const file = join(dir, 'facts.json');
    writeFileSync(file, sets === null ? 'null' : JSON.stringify({ v: 1, tint: '#f56447', sets, moments: momentsOf(sets, [], said, {}) }));
    return JSON.parse(execFileSync(join(dir, 'drawings'), [file, ...nows.map(String)], { encoding: 'utf8' }));
  };
  const night = [set('A', at(3), at(4)), set('B', at(4, 15), at(5, 30)), set('C', at(4, 40), at(6)), set('D', at(8), at(9))];

  await t.test('23 minutes before a set, and on until there is nothing left', () => {
    const [{ drawings, again }] = draw(night, at(0), at(3, 52) + 19000);
    assert.equal(drawings[0].at, at(3, 52) + 19000, 'one is up at once');
    assert.equal(drawings[0].minutes, 23, '22 minutes and 41 seconds');
    assert.equal(drawings[0].next, 'B');
    assert.deepEqual(drawings.slice(1, 4).map((d) => [(d.at - at(3, 53)) / MIN, d.minutes]), [[0, 22], [1, 21], [2, 20]], 'then on each minute');
    const eight15 = drawings.find((d) => d.at === at(4, 15));
    assert.deepEqual([eight15.next, eight15.minutes, eight15.rows], ['C', 25, ['B', 'C', 'D']], 'the minute it starts, the next is next');
    assert.ok(drawings.filter((d) => d.exact).length <= 60);
    const rough = drawings.filter((d) => !d.exact);
    assert.equal(again, rough[0].at, 'asked again when the minutes run out');
    assert.ok(rough.every((d) => d.minutes === undefined || d.minutes === null), 'one that may be up for hours counts no minutes');
    assert.equal(drawings.at(-1).big, 'No picks ahead');
    assert.equal(drawings.at(-1).at, at(9));
    drawings.forEach((d, i) => assert.ok(!i || d.at > drawings[i - 1].at, 'in order'));
  });

  await t.test('at any minute of the night, however late iOS is, the next set is the next one', () => {
    const [{ drawings }] = draw(night, at(0), at(0));
    for (let now = at(0); now < at(9); now += MIN) {
      const up = drawings.filter((d) => d.at <= now).at(-1);
      const next = night.find((s) => s.at > now);
      assert.equal(up.next ?? null, next ? next.name : null, new Date(now).toISOString());
      if (up.minutes) assert.equal(up.minutes, Math.ceil((next.at - now) / MIN), new Date(now).toISOString());
    }
  });

  await t.test('hours off: one picture until it’s near, and the minutes are kept for then', () => {
    const [{ drawings }] = draw(night, at(-6), at(-6));
    assert.equal(drawings[0].look, 'list');
    const near = drawings.find((d) => d.exact);
    assert.equal(near.at, at(1, 30), 'an hour and a half before the first');
    assert.equal(drawings.filter((d) => d.at < at(2) && d.exact).length, 6, 'every five minutes until the last hour');
    assert.ok(drawings.length <= 100);
  });

  await t.test('facts from this morning, read tonight; facts from before, read after; and none at all', () => {
    const [{ drawings }] = draw(night, at(-6), at(4, 20));
    assert.deepEqual([drawings[0].next, drawings[0].minutes], ['C', 20]);
    const [{ drawings: after, again }] = draw(night, at(0), at(20));
    assert.deepEqual([after.length, after[0].big, again], [1, 'No picks ahead', undefined]);
    const [{ drawings: never }] = draw(null, 0, at(0));
    assert.deepEqual(never.map((d) => d.look), ['never told']);
  });

  await t.test('a page from before the friends, one with them, and one with more than this app knows', () => {
    const [{ drawings: [before] }] = draw(night, at(0), at(3, 52));
    assert.deepEqual([before.next, before.friends, before.lights], ['B', undefined, undefined], 'nothing about them, and it still draws');
    const pill = (letter) => ({ letter, tint: '#5185f5', edge: '#a9c1f9' });
    const going = (pills, more, say) => night.map((s) => ({ ...s, aura: [{ tint: s.tint, glow: 1 }, { tint: '#5185f5', glow: 0.5, later: 'something' }], friends: { pills: pills.map(pill), more, say, later: 1 } }));
    const said = (...args) => draw(going(...args), at(0), at(3, 52))[0].drawings[0];
    assert.equal(said(['J'], 0, 'is going too').friends, 'J is going too');
    assert.equal(said(['J', 'M'], 0, 'are going too').friends, 'J and M are going too');
    assert.equal(said(['J', 'M'], 3, 'are going too').friends, 'J, M and 3 more are going too', 'what VoiceOver reads');
    assert.equal(said(['J'], 0, 'is going too').lights, 2);
  });
});
