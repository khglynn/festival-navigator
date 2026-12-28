// The whole app, open as the iPhone app opens it, telling its widgets where to
// go next (js/v3/glance.js, wired in js/v3/app.js): the wall comes up, the app
// hears about tonight, and a pick made on the wall is in what it hears next.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pointerClick } from './helpers/pointer-click.mjs';
import { bootShell, settleUntil } from './helpers/shell-rig.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/festivals/${f}`, import.meta.url), 'utf8'));
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ACL = 'acl-2026';
const INDEX = read('index.json').map((f) => (f.id === ACL ? { ...f, status: 'scheduled' } : f)); // as it was that night
const TOKEN = 'glancecrew_member_0123'; // gitleaks:allow (made up for this test: no such crew)
const DOC = { v: 4, meta: { name: 'Glance Crew', inviteFestId: ACL }, spotify: {}, affinity: {},
  people: { Kevin: { colorIndex: 0, pid: 'pid_kevin_001' }, Drew: { colorIndex: 2 } },
  festivals: { [ACL]: { selections: { Lorde: { Kevin: 4, Drew: 4 }, Bleachers: { Kevin: 1 }, Turnstile: { Drew: 3 } } } } };

test('the wall comes up, and the widgets know tonight; a pick made there reaches them', async (t) => {
  const told = [];
  globalThis.webkit = { messageHandlers: { glance: { postMessage: (m) => told.push(structuredClone(m)) } } };
  const shell = await bootShell({
    url: 'https://localhost/',
    // jsdom gives a page on capacitor:// no history to write, so the address is an
    // ordinary one, and only errlog.js hostKind(), which reads window.location, is
    // told it's the app's.
    setup: (dom) => {
      const whole = (of, over) => new Proxy(of, { get: (_, k) => {
        if (k in over) return over[k];
        const v = Reflect.get(of, k, of);
        return typeof v === 'function' && /^[a-z]/.test(String(k)) ? v.bind(of) : v;
      } });
      globalThis.window = whole(dom.window, { location: whole(dom.window.location, { protocol: 'capacitor:' }) });
    },
    now: '2026-10-03T23:40:00Z', // Saturday of ACL's first weekend, 6:40 PM in Austin: Bleachers is on, Lorde is at 8:15
    storage: { fn_welcome_v1: '1', fn_crews_v3: JSON.stringify([{ token: TOKEN, name: 'Glance Crew' }]), fn_active_crew_v3: TOKEN,
      [`fn_crew_doc_v3_${TOKEN}`]: JSON.stringify(DOC), [`fn_me_v3_${TOKEN}`]: 'Kevin', [`fn_crew_fest_v3_${TOKEN}`]: ACL },
    fetch: async (url, opts = {}) => {
      const u = String(url);
      if (u === '/data/festivals/index.json') return json(INDEX);
      if (u.startsWith('/data/festivals/')) return json(read(u.split('/').pop()));
      if (u.startsWith('/api/crew') && opts.method === 'POST') return json(DOC);
      if (u.startsWith('/api/crew?')) return json(DOC);
      if (u.startsWith('/api/festival-add?')) return json({ festivals: [] });
      return json({ error: 'not in this test' }, 503);
    },
  });
  t.after(() => shell.close());
  assert.ok(await settleUntil(() => told.length, { timeout: 8000 }), 'the app was told');
  const { glance, live } = told.at(-1);
  assert.deepEqual(glance.moments[0].rows.map((r) => [glance.sets[r.set].name, r.say]), [['Bleachers', 'T-Mobile, till 7:15'], ['Lorde', 'T-Mobile']]);
  assert.equal(glance.moments[0].say.line, '8:15 · T-Mobile');
  assert.equal(live.first.name, 'Lorde');
  assert.deepEqual(live.first.friends.pills.map((p) => p.letter), ['D'], 'Drew has it too');
  assert.equal(live.first.aura.length, 2);
  assert.equal(glance.sets.find((s) => s.name === 'Bleachers').friends, undefined);
  assert.doesNotMatch(JSON.stringify(told), /Turnstile|Drew/, 'a letter, not a name; and not a set only Drew picked');

  // A pick, the way a card makes one: Turnstile again, on weekend 2's Friday.
  const before = told.length;
  const card = [...shell.dom.window.document.querySelectorAll('#wall-root .card')].find((c) => /Turnstile/.test(c.textContent));
  assert.ok(card, 'its card is on the wall');
  pointerClick(shell.dom.window, card, 'mouse');
  await settleUntil(() => told.length > before, { timeout: 8000 });
  assert.ok(told.at(-1).glance.sets.some((s) => s.name === 'Turnstile'), 'the pick is in what the app heard next');

  // Hidden on this phone, Drew is off the lock screen as the app is put away.
  const { setHidden } = await import('../js/v3/hidden.js');
  setHidden('Drew', true);
  const { refreshGlance } = await import('../js/v3/glance.js');
  await refreshGlance();
  assert.equal(told.at(-1).live.first.friends, undefined);
  assert.equal(told.at(-1).live.first.aura.length, 1);
});
