// The sample crew (/?sample) open in the iPhone app: you can pick in it, and
// none of it is on your lock screen. The widgets, the card and the set alerts
// stay on your own crews, which that page can't see (js/v3/app.js wireAlerts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { asTheApp } from './helpers/as-the-app.mjs';
import { pointerClick } from './helpers/pointer-click.mjs';
import { bootShell, settle, settleUntil } from './helpers/shell-rig.mjs';
import { answer, asItWas, sampleDoc, SAMPLE_FEST, SAMPLE_ME, SAMPLE_MOMENT, SAMPLE_TOKEN } from '../js/sample-crew.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/festivals/${f}`, import.meta.url), 'utf8'));
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('a pick in the sample is on its wall, and the phone’s widgets, card and alerts never hear of it', async (t) => {
  const told = [];
  globalThis.webkit = { messageHandlers: { glance: { postMessage: (m) => told.push(m) } } };
  const asked = [];
  globalThis.Capacitor = { Plugins: { LocalNotifications: new Proxy({}, { get: (_, k) => async () => { asked.push(k); return {}; } }) } };
  const shell = await bootShell({
    url: 'https://localhost/?sample',
    // js/sample.js as it leaves the page (tests/browser/sample-crew.test.mjs has the real one).
    setup: (dom) => { dom.window.__fnSample = true; asTheApp(dom); },
    now: SAMPLE_MOMENT,
    storage: { fn_welcome_v1: '1', fn_crews_v3: JSON.stringify([{ token: SAMPLE_TOKEN, name: 'A sample crew' }]), fn_active_crew_v3: SAMPLE_TOKEN,
      [`fn_me_v3_${SAMPLE_TOKEN}`]: SAMPLE_ME, [`fn_crew_fest_v3_${SAMPLE_TOKEN}`]: SAMPLE_FEST },
    fetch: async (to, opts = {}) => {
      const url = new URL(String(to), 'https://localhost');
      if (url.pathname.startsWith('/data/festivals/')) return json(asItWas(read(url.pathname.split('/').pop())));
      const { status, json: body } = answer({ name: url.pathname.slice('/api/'.length), method: opts.method || 'GET', query: url.searchParams, body: opts.body ? JSON.parse(opts.body) : null });
      return json(body, status);
    },
  });
  t.after(() => shell.close());
  const card = () => [...shell.dom.window.document.querySelectorAll('#wall-root .card')].find((c) => /Fatboy Slim/.test(c.textContent));
  assert.ok(await settleUntil(card, { timeout: 8000 }), 'its wall is up');
  pointerClick(shell.dom.window, card(), 'mouse');
  const picked = () => (sampleDoc().festivals[SAMPLE_FEST].selections['Fatboy Slim'] || {})[SAMPLE_ME];
  assert.ok(await settleUntil(picked, { timeout: 8000 }), 'and it took the pick, thirteen minutes before the set');
  shell.dom.window.document.dispatchEvent(new shell.dom.window.Event('visibilitychange'));
  await settle(1500); // glance.js SOON_MS, and a little
  assert.deepEqual(told, []);
  assert.deepEqual(asked, [], 'nor were your own alerts cleared');
});
