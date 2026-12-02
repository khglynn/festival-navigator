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

test('a crash inside the app keeps its file names: frames on the app’s own scheme are the app’s', () => {
  const frames = errlog.parseStack('Error: x\n    at paint (capacitor://localhost/js/v3/wall.js:10:5)\n    at capacitor://localhost/vendor/uqr.mjs:1:1', []);
  const wall = frames.find((f) => f.filename === '/js/v3/wall.js');
  assert.ok(wall, JSON.stringify(frames));
  assert.equal(wall.in_app, true);
  assert.equal(frames.find((f) => f.filename === '/vendor/uqr.mjs').in_app, false);
});

test('Spotify sign-in is not offered in the app, and connect() says where it works', async () => {
  assert.equal(spotify.availableHere(), false);
  await assert.rejects(spotify.connect(), /not in the app yet.*fest\.kevinhg\.com/);
  onPage({ protocol: 'https:', hostname: 'fest.kevinhg.com' }, () => assert.equal(spotify.availableHere(), true));
});
