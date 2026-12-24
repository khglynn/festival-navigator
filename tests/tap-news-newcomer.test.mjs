// The one-time "A tap opens the card now" line is for a friend who learned the
// old tap (tests/tap-shelf.test.mjs has them). A new member never did, and it
// used to wait for their first pick and meet them on the next card they
// opened (2026-12-24). The first card a finger opens settles it, both ways.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bootShell, settle } from './helpers/shell-rig.mjs';
import { pointerClick } from './helpers/pointer-click.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../data/festivals/${p}.json`, import.meta.url), 'utf8'));
const FID = 'portola-2026';
const CREW = 'tapnewcomer_crew_01234567'; // made up, never a real link
const DOC = { v: 4, meta: { name: 'Tap Crew', inviteFestId: FID }, spotify: {}, affinity: {}, people: { Ana: { colorIndex: 0 } }, festivals: { [FID]: { selections: {} } } };
const FILES = { '/data/festivals/index.json': read('index'), [`/data/festivals/${FID}.json`]: read(FID) };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const shell = await bootShell({
  url: `https://fest.kevinhg.com/#g=${CREW}&f=${FID}`,
  storage: { fn_welcome_v1: '1', fn_crews_v3: JSON.stringify([{ token: CREW, name: 'Tap Crew' }]), [`fn_me_v3_${CREW}`]: 'Ana', [`fn_crew_fest_v3_${CREW}`]: FID },
  fetch: async (url, opts = {}) => {
    const u = String(url);
    if (FILES[u]) return json(FILES[u]);
    if (u.startsWith('/api/crew?') && (opts.method || 'GET') === 'GET') return json(DOC);
    return json({ festivals: [] }, u.startsWith('/api/festival-add?') ? 200 : 503);
  },
});
test.after(() => shell.close());
const { pickedBefore } = await import('../js/v3/notes.js');
await settle(160);

const open = async (artist) => {
  pointerClick(shell.dom.window, document.querySelector(`#wall-root .card[data-artist="${artist}"]`), 'touch', { engine: 'webkit' });
  await settle(20);
  return document.getElementById('artist-sheet');
};

test('a new member picks their first artist and opens another: no news about a tap they never knew', async () => {
  const first = await open('Robyn');
  assert.ok(first, 'the shelf is up');
  assert.equal(first.querySelector('.shelf-news'), null);
  first.querySelector('.sheet-card .f-step.plus').click();
  history.back();
  await settle(60);
  assert.equal(pickedBefore('Ana'), true, 'now they have picked');
  const second = await open('Fcukers');
  assert.equal(second.querySelector('.sheet-card .f-name').textContent, 'Fcukers');
  assert.equal(second.querySelector('.shelf-news'), null, 'and still nothing to tell them');
});
