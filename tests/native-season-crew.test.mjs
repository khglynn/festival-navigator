// The iPhone app opening a crew whose only festival is a city season, which the
// app leaves out (js/app-content.js). It shows something, says why, and writes
// nothing: opening the catalog's default for real put a festival nobody asked
// for into the crew, for every friend in it (review, 2026-12-24).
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
const TOKEN = 'seasoncrew_member_01234'; // made up
const DOC = { v: 4, meta: { name: 'Season Crew' }, spotify: {}, affinity: {}, // no invite festival stamped yet
  people: { Kevin: { colorIndex: 0, pid: 'pid_kevin_001' } }, festivals: { [SEASON]: { selections: { Somebody: { Kevin: 3 } } } } };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const posted = [];
const shell = await bootShell({
  url: 'https://fest.kevinhg.com/',
  storage: { fn_crews_v3: JSON.stringify([{ token: TOKEN, name: 'Season Crew' }]), fn_active_crew_v3: TOKEN,
    [`fn_crew_doc_v3_${TOKEN}`]: JSON.stringify(DOC), [`fn_me_v3_${TOKEN}`]: 'Kevin', fn_welcome_v1: '1' }, // no festival saved: a me link leaves none
  fetch: async (url, opts = {}) => {
    const u = String(url);
    if (u === '/data/festivals/index.json') return json(INDEX);
    if (u.startsWith('/data/festivals/')) return json(read(u.split('/').pop()));
    if (u.startsWith('/api/crew') && opts.method === 'POST') { posted.push(JSON.parse(opts.body)); return json(DOC); }
    if (u.startsWith('/api/crew?')) return json(DOC);
    if (u.startsWith('/api/festival-add?')) return json({ festivals: [] });
    return json({ error: 'not in this test' }, 503);
  },
});
test.after(() => shell.close());
const state = await import('../js/state.js');

test('a season-only crew opens on a stand-in, says so, and the crew is left alone', async () => {
  await settleUntil(() => shell.$('screen-app').style.display !== 'none' && shell.$('toast-root').textContent, { timeout: 5000 });
  assert.ok(OURS.includes(state.activeFestivalId), 'a festival the app has');
  assert.equal(state.isShownForNow(), true);
  assert.match(shell.$('toast-root').textContent, /is on the website, not in the app\. Showing .+ for now/);
  await settle(300);
  assert.deepEqual(state.pendingChanges.festivals || {}, {}, 'no festival queued for the crew');
  assert.equal((state.pendingChanges.meta || {}).inviteFestId, undefined, 'and no invite festival');
  for (const p of posted) assert.ok(!JSON.stringify(p).includes(state.activeFestivalId), JSON.stringify(p));
  assert.equal(localStorage.getItem(`fn_crew_fest_v3_${TOKEN}`), null, 'nor kept as this phone’s choice');
  assert.equal(state.festivalForLinks(), SEASON, 'a shared link still names the season');
});
