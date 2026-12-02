// The server's side of the iOS app: the app's page (capacitor://localhost)
// calls the API across origins, so the cross-site guard lets that one origin
// through and vercel.json answers its CORS preflight. One string, two files;
// this holds them together.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crossSite, APP_ORIGIN } from '../api/_lib/guard.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const config = JSON.parse(read('vercel.json'));
const headersFor = (source) => Object.fromEntries(((config.headers.find((h) => h.source === source) || {}).headers || []).map((h) => [h.key, h.value]));
const req = (origin, host = 'fest.kevinhg.com') => ({ headers: origin === undefined ? { host } : { origin, host } });

test('the cross-site guard lets the iOS app in, and nobody new with it', () => {
  assert.equal(APP_ORIGIN, 'capacitor://localhost');
  assert.equal(crossSite(req(undefined)), false, 'no Origin: curl, same-origin GETs');
  assert.equal(crossSite(req('https://fest.kevinhg.com')), false, 'the site itself');
  assert.equal(crossSite(req(APP_ORIGIN)), false, 'the iOS app');
  for (const origin of ['https://evil.example', 'capacitor://evil.example', 'capacitor://localhost.evil.example',
    'http://localhost', 'https://localhost', 'ionic://localhost', 'null', 'capacitor://localhost/', 'CAPACITOR://LOCALHOST', '']) {
    if (origin === '') continue; // an empty Origin header is no header
    assert.equal(crossSite(req(origin)), true, origin);
  }
});

test('vercel.json answers the app’s preflight with the guard’s own origin', () => {
  const h = headersFor('/api/(.*)');
  assert.equal(h['Access-Control-Allow-Origin'], APP_ORIGIN);
  assert.notEqual(h['Access-Control-Allow-Credentials'], 'true', 'tokens ride in the request, never a cookie');
  for (const m of ['GET', 'POST', 'OPTIONS']) assert.match(h['Access-Control-Allow-Methods'], new RegExp(`\\b${m}\\b`));
});

test('every header the app sends to the API is one the preflight allows', () => {
  const allowed = headersFor('/api/(.*)')['Access-Control-Allow-Headers'].split(',').map((s) => s.trim().toLowerCase());
  const sent = new Set();
  const walk = (dir) => {
    for (const f of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      if (f.isDirectory()) { walk(`${dir}/${f.name}`); continue; }
      if (!/\.m?js$/.test(f.name)) continue;
      for (const m of read(`${dir}/${f.name}`).matchAll(/['"](X-[A-Za-z-]+|Content-Type)['"]\s*:/g)) sent.add(m[1].toLowerCase());
    }
  };
  walk('js');
  assert.ok(sent.has('x-person-token') && sent.has('content-type'), `the scan found the app's headers: ${[...sent]}`);
  for (const name of sent) assert.ok(allowed.includes(name), `${name} is sent by the app and missing from vercel.json's Access-Control-Allow-Headers`);
});

test('every API door the app calls answers a preflight before it judges the origin', () => {
  for (const f of readdirSync(join(ROOT, 'api')).filter((n) => n.endsWith('.js') && n !== 'share.js')) {
    const src = read(`api/${f}`);
    const options = src.indexOf("req.method === 'OPTIONS'");
    const guard = src.indexOf('crossSite(req)');
    assert.ok(options > 0 && guard > options, `api/${f}: OPTIONS is answered first, then crossSite`);
  }
});

test('festival files are readable from the app: public catalogue data, any origin', () => {
  assert.equal(headersFor('/data/festivals/(.*)')['Access-Control-Allow-Origin'], '*');
});
