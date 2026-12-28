// The three places the app's own code asks which host it is on, inside the
// iOS app (native/), whose page is capacitor://localhost: crash reports name
// it 'app', a link handed to someone names the canonical host, and Spotify
// sign-in steps aside until it can come back to the app.
import test from 'node:test';
import assert from 'node:assert/strict';

const TOKEN = 'nativehosttoken_01234567890';
const page = { origin: 'capacitor://localhost', hostname: 'localhost', host: 'localhost', protocol: 'capacitor:', hash: '', href: 'capacitor://localhost/' };
globalThis.location = page;
globalThis.window = { location: page };
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };

const errlog = await import('../js/errlog.js');
const crew = await import('../js/crew.js');
const spotify = await import('../js/spotify.js');

const onPage = (p, fn) => {
  const was = { ...page };
  Object.assign(page, p);
  try { return fn(); } finally { Object.assign(page, was); }
};

test('inside the app the host kind is "app"; a developer’s localhost is still "local"', () => {
  assert.equal(errlog.hostKind(), 'app');
  onPage({ protocol: 'http:', origin: 'http://localhost:3000' }, () => assert.equal(errlog.hostKind(), 'local'));
  onPage({ protocol: 'https:', hostname: 'fest.kevinhg.com', origin: 'https://fest.kevinhg.com' }, () => assert.equal(errlog.hostKind(), 'fest'));
});

test('a link the app hands out says https://fest.kevinhg.com, never capacitor://localhost', () => {
  assert.equal(crew.shareOrigin(), 'https://fest.kevinhg.com');
  assert.equal(crew.shareLink(TOKEN, 'acl-2026'), `https://fest.kevinhg.com/f/acl-2026#g=${TOKEN}&f=acl-2026`);
  assert.doesNotMatch(crew.shareLink(TOKEN), /capacitor/);
});

test('the me link (carried to a new phone) and every link a person reads name the canonical host too; on the web they stay on the page’s own', () => {
  const was = globalThis.localStorage;
  globalThis.localStorage = { ...was, getItem: (k) => (k === 'fn_person_v1' ? JSON.stringify({ token: 'persontoken_native_0123456789', id: 'pid_native_1', name: 'Kevin', crews: {} }) : null) };
  try {
    assert.equal(crew.pageOrigin(), 'https://fest.kevinhg.com');
    assert.equal(crew.meLink(), 'https://fest.kevinhg.com/#p=persontoken_native_0123456789');
    onPage({ protocol: 'https:', hostname: 'festival.kevinhg.com', origin: 'https://festival.kevinhg.com' }, () => {
      assert.equal(crew.pageOrigin(), 'https://festival.kevinhg.com', 'the web is as it was: its own origin');
      assert.equal(crew.meLink(), 'https://festival.kevinhg.com/#p=persontoken_native_0123456789');
    });
  } finally { globalThis.localStorage = was; }
});

test('no module hands a person a link built on the page’s raw origin: the app’s opens nothing anywhere else', async () => {
  // The places a raw origin is right: history's own URL (crewLink's default,
  // which shareLink and pageOrigin override), pageOrigin itself, Spotify's
  // return address, which the app never reaches (availableHere), and the
  // sample asking whether a request is this page's own (it hands out no link).
  const { readFileSync, readdirSync } = await import('node:fs');
  const allowed = { 'js/crew.js': 3, 'js/spotify.js': 2, 'js/sample.js': 2 };
  const count = (file) => (readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').match(/location\.origin/g) || []).length;
  const files = [...readdirSync(new URL('../js', import.meta.url)).filter((f) => /\.m?js$/.test(f)).map((f) => `js/${f}`),
    ...readdirSync(new URL('../js/v3', import.meta.url)).filter((f) => /\.m?js$/.test(f)).map((f) => `js/v3/${f}`)];
  for (const file of files) {
    assert.equal(count(file), allowed[file] || 0, `${file}: a new location.origin. A link someone reads or carries asks crew.pageOrigin() or shareOrigin(); if this one is history's, raise the count here and say why`);
  }
});

test('a crash inside the app keeps its file names: frames on the app’s own scheme are the app’s', () => {
  const frames = errlog.parseStack('Error: x\n    at paint (capacitor://localhost/js/v3/wall.js:10:5)\n    at capacitor://localhost/vendor/uqr.mjs:1:1', []);
  const wall = frames.find((f) => f.filename === '/js/v3/wall.js');
  assert.ok(wall, JSON.stringify(frames));
  assert.equal(wall.in_app, true);
  assert.equal(frames.find((f) => f.filename === '/vendor/uqr.mjs').in_app, false);
});

test('the warm open reads the shell’s copies in the app (there are no worker caches there), and nothing changes without a shell', async () => {
  const festivals = await import('../js/festivals.js');
  assert.equal(await festivals.festivalFromCache('acl-2026'), null, 'no shell, no caches (Node): nothing held, as on a first web visit');
  const asked = [];
  globalThis.window.__fnNative = {
    copy: async (path) => {
      asked.push(path);
      if (path === '/data/festivals/index.json') return JSON.stringify([{ id: 'acl-2026', name: 'ACL' }]);
      if (path === '/data/festivals/acl-2026.json') return JSON.stringify({ id: 'acl-2026', artists: [] });
      if (path === '/data/festivals/broken.json') return '<html>';
      return null;
    },
  };
  try {
    assert.equal(await festivals.festivalIndexFromCache(), true);
    assert.deepEqual(festivals.FESTIVAL_INDEX.map((f) => f.id), ['acl-2026']);
    assert.deepEqual(await festivals.festivalFromCache('acl-2026'), { id: 'acl-2026', artists: [] });
    assert.equal(await festivals.festivalFromCache('broken'), null, 'a copy that is not JSON is no copy');
    assert.equal(await festivals.festivalFromCache('not-in-the-app'), null);
    assert.ok(asked.includes('/data/festivals/index.json') && asked.includes('/data/festivals/acl-2026.json'));
  } finally { delete globalThis.window.__fnNative; }
});

test('Spotify sign-in is not offered in the app, and connect() says where it works', async () => {
  assert.equal(spotify.availableHere(), false);
  await assert.rejects(spotify.connect(), /not in the app yet.*fest\.kevinhg\.com/);
  onPage({ protocol: 'https:', hostname: 'fest.kevinhg.com' }, () => assert.equal(spotify.availableHere(), true));
});
