// Joining a season-only crew in the iPhone app with the join request failing:
// the offline join must leave the crew as alone as any other open does
// (native-season-crew.test.mjs). It queued the stand-in (review, 2026-12-25).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appCatalog } from '../js/app-content.js';
import { bootShell, settleUntil, settle } from './helpers/shell-rig.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/festivals/${f}`, import.meta.url), 'utf8'));
// The list as it ships in the app: a season is a name and nothing else.
const INDEX = read('index.json').map((f) => (f.kind === 'season' ? { id: f.id, kind: f.kind } : f));
const SEASON = INDEX.find((f) => f.kind === 'season').id;
const OURS = appCatalog(INDEX).list.map((f) => f.id);
const TOKEN = 'seasonjoin_guest1_01234'; // gitleaks:allow (made up for this test: no such crew)
const DOC = { v: 4, meta: { name: 'Season Crew' }, spotify: {}, affinity: {},
  people: { Kevin: { colorIndex: 0, pid: 'pid_kevin_001' } }, festivals: { [SEASON]: { selections: { Somebody: { Kevin: 3 } } } } };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const shell = await bootShell({
  url: `https://fest.kevinhg.com/#g=${TOKEN}`,
  storage: { fn_welcome_v1: '1' },
  fetch: async (url, opts = {}) => {
    const u = String(url);
    if (u === '/data/festivals/index.json') return json(INDEX);
    if (u.startsWith('/data/festivals/')) return json(read(u.split('/').pop()));
    if (u.startsWith('/api/crew') && opts.method === 'POST') throw new TypeError('Load failed');
    if (u.startsWith('/api/crew?')) return json(DOC);
    if (u.startsWith('/api/festival-add?')) return json({ festivals: [] });
    return json({ error: 'not in this test' }, 503);
  },
});
test.after(() => shell.close());
const state = await import('../js/state.js');

test('a join that fails queues the person and no festival, and the stand-in stays one', async () => {
  const { $ } = shell;
  await settleUntil(() => $('screen-app').style.display !== 'none', { timeout: 5000 });
  assert.equal(state.isShownForNow(), true, 'a guest, on a stand-in');
  const doc = shell.dom.window.document;
  const door = () => [...doc.querySelectorAll('button')].find((b) => /^(join|that.s me|pick)/i.test(b.textContent.trim()) && !b.closest('#screen-join'));
  await settleUntil(door, { timeout: 3000 });
  assert.ok(door(), `a door in: ${[...doc.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean).slice(0, 60).join(' | ')}`);
  door().click();
  const shelf = () => doc.querySelector('.join-shelf');
  await settleUntil(shelf, { timeout: 3000 });
  shelf().querySelector('.js-field').value = 'Newbie';
  shelf().querySelector('.js-field').dispatchEvent(new shell.dom.window.Event('input', { bubbles: true }));
  shelf().querySelector('.js-go').click();
  await settleUntil(() => (state.pendingChanges.people || {}).Newbie, { timeout: 4000 });
  await settle(400);
  assert.ok((state.pendingChanges.people || {}).Newbie, `they are in, on this phone: ${JSON.stringify(state.pendingChanges)}`);
  assert.deepEqual(state.pendingChanges.festivals || {}, {}, 'and no festival went with them');
  assert.equal(state.isShownForNow(), true);
  assert.equal(localStorage.getItem(`fn_crew_fest_v3_${TOKEN}`), null, 'nor kept as this phone’s choice');
});
