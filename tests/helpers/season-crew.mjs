// A made-up crew whose only festival is a city season, opened as the iPhone app
// opens it: the season is a name in the list and nothing else (js/app-content.js).
// Whatever stands in for it is never the crew's: tests/native-season-*.test.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bootShell, settle, settleUntil } from './shell-rig.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../../data/festivals/${f}`, import.meta.url), 'utf8'));
const INDEX = read('index.json').map((f) => (f.kind === 'season' ? { id: f.id, kind: f.kind } : f));
export const SEASON = INDEX.find((f) => f.kind === 'season').id;
export const OURS = INDEX.filter((f) => f.kind !== 'season').map((f) => f.id);
export const DOC = { v: 4, meta: { name: 'Season Crew' }, spotify: {}, affinity: {}, // no invite festival stamped yet
  people: { Kevin: { colorIndex: 0, pid: 'pid_kevin_001' } }, festivals: { [SEASON]: { selections: { Somebody: { Kevin: 3 } } } } };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// `me`: a member of the crew on this phone; without it, a guest on the crew's
// bare link. `post`: what the server does with a write (default: takes it).
export async function openSeasonCrew(token, { me = null, post = () => json(DOC) } = {}) {
  const sent = [];
  const shell = await bootShell({
    url: me ? 'https://fest.kevinhg.com/' : `https://fest.kevinhg.com/#g=${token}`,
    storage: { fn_welcome_v1: '1', ...(me ? { fn_crews_v3: JSON.stringify([{ token, name: 'Season Crew' }]), fn_active_crew_v3: token,
      [`fn_crew_doc_v3_${token}`]: JSON.stringify(DOC), [`fn_me_v3_${token}`]: me } : {}) }, // no festival saved: a me link leaves none
    fetch: async (url, opts = {}) => {
      const u = String(url);
      if (u === '/data/festivals/index.json') return json(INDEX);
      if (u.startsWith('/data/festivals/')) return json(read(u.split('/').pop()));
      if (u.startsWith('/api/crew') && opts.method === 'POST') { sent.push(String(opts.body)); return post(); }
      if (u.startsWith('/api/crew?')) return json(DOC);
      if (u.startsWith('/api/festival-add?')) return json({ festivals: [] });
      return json({ error: 'not in this test' }, 503);
    },
  });
  const state = await import('../../js/state.js');
  await settleUntil(() => shell.$('screen-app').style.display !== 'none' && shell.$('toast-root').textContent, { timeout: 5000 });
  const page = shell.dom.window.document;
  return {
    shell, state, page, sent,
    // A guest's way in: the shelf the wall's own join door opens.
    async shelf() {
      const door = () => [...page.querySelectorAll('button')].find((b) => /^join/i.test(b.textContent.trim()) && !b.closest('#screen-join'));
      await settleUntil(door, { timeout: 3000 });
      door().click();
      await settleUntil(() => page.querySelector('.join-shelf'), { timeout: 3000 });
      return page.querySelector('.join-shelf');
    },
    // The one thing every open must leave true: the crew was not touched.
    async leftAlone() {
      await settle(400);
      assert.ok(OURS.includes(state.activeFestivalId), 'a festival the app has is on screen');
      assert.equal(state.isShownForNow(), true, 'as a stand-in');
      assert.deepEqual(state.pendingChanges.festivals || {}, {}, 'no festival queued for the crew');
      assert.equal((state.pendingChanges.meta || {}).inviteFestId, undefined, 'and no invite festival');
      for (const s of sent) assert.ok(!s.includes(state.activeFestivalId), s);
      assert.equal(localStorage.getItem(`fn_crew_fest_v3_${token}`), null, 'nor kept as this phone’s choice');
      assert.equal(state.festivalForLinks(), SEASON, 'a shared link still names the season');
    },
  };
}
