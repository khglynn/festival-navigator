// Crew links open the iOS app (Universal Links). Four pieces have to agree,
// and each lives somewhere else: the site's association file
// (.well-known/apple-app-site-association, which links Apple lets the app
// take), the app's entitlement (which hosts it claims), the link builder
// (js/crew.js crewLink, what a link looks like), and native/shell.js (what
// the app does with one). These hold them together, so none can drift, and
// keep Spotify's hop and every other link carrying a person token in the
// browser: the one person-token link the app takes is your own me link
// (Kevin's yes, 2026-12-18; AGENTS.md, the person token).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const AASA_PATH = '.well-known/apple-app-site-association';
const aasa = JSON.parse(read(AASA_PATH));
const SHELL = read('native/shell.js');

globalThis.location = { origin: 'https://fest.kevinhg.com', hash: '' };
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
const crew = await import('../js/crew.js');

// Made-up tokens in the crew token's shape (js/crew.js tokenFromHash).
const TOKEN = 'linktesttoken_0123456789012';
const PERSON = 'persontesttoken_012345678901';

// Apple's matching, as its applinks reference describes it: components are
// tried in order and the first match wins; a component matches when every
// key it names matches (a key it leaves out matches anything); `*` is zero
// or more characters, `?` exactly one; a pattern matches the whole part.
function patternRe(pattern) {
  return new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`);
}
function opensApp(link) {
  const u = new URL(link);
  for (const detail of aasa.applinks.details) {
    for (const c of detail.components) {
      if ('/' in c && !patternRe(c['/']).test(u.pathname)) continue;
      if ('#' in c && !patternRe(c['#']).test(u.hash.slice(1))) continue;
      if ('?' in c && !patternRe(c['?']).test(u.search.slice(1))) continue;
      return !c.exclude;
    }
  }
  return false;
}

const entitled = [...read('native/ios/App/App/App.entitlements').matchAll(/<string>applinks:([^<]+)<\/string>/g)].map((m) => m[1]);

function shell() {
  const sandbox = {};
  vm.runInNewContext(SHELL, sandbox);
  return sandbox.__fnNativeShell({ location: new URL('capacitor://localhost/'), URL, fetch: () => new Promise(() => {}) });
}

// Every kind of link the app hands a friend (js/v3/app.js inviteLink and the
// plan's Share; js/v3/settings.js).
const crewLinks = [
  crew.crewLink(TOKEN),
  crew.crewLink(TOKEN, 'portola-2026'),
  crew.crewLink(TOKEN, 'portola-2026', 'Drew B'),
  crew.crewLink(TOKEN, 'portola-2026', 'Zoë', ['fest', 'afters']),
  crew.crewLink(TOKEN, 'portola-2026', null, ['fest'], 'list'),
  crew.crewLink(TOKEN, 'portola-2026', null, null, null, { plan: '2026-09-26' }),
];

test('the association file names this app, and only crew links and the me link', () => {
  assert.deepEqual(Object.keys(aasa), ['applinks'], 'universal links only: no webcredentials, no other service');
  const team = read('native/ci/testflight.sh').match(/APPLE_TEAM_ID:-([A-Z0-9]{10})/)[1];
  const appId = JSON.parse(read('native/capacitor.config.json')).appId;
  assert.equal(aasa.applinks.details.length, 1);
  assert.deepEqual(aasa.applinks.details[0].appIDs, [`${team}.${appId}`], 'the team testflight.sh signs with, and the bundle ID');
  const taken = aasa.applinks.details[0].components.filter((c) => !c.exclude);
  for (const c of taken) {
    if (c['#'] === 'p=?*') assert.equal(c['/'], '/', 'the me link is only ever the bare site (js/crew.js meLink)');
    else assert.equal(c['#'], 'g=?*', 'every other link the app takes is a crew link: its hash starts with the crew token');
  }
  assert.equal(taken.filter((c) => c['#'] === 'p=?*').length, 1, 'one me-link pattern');
});

test('every crew link the app builds opens the app, on every host the app claims', () => {
  assert.deepEqual(entitled, ['fest.kevinhg.com', 'festival.kevinhg.com', 'crew.kevinhg.com']);
  const s = shell();
  for (const link of crewLinks) {
    for (const host of entitled) {
      const onHost = link.replace('https://fest.kevinhg.com', `https://${host}`);
      assert.ok(opensApp(onHost), `the association file lets ${onHost} open the app`);
      const hash = new URL(onHost).hash;
      assert.equal(s.linkHash(onHost), hash, `the app takes ${onHost}'s hash as it is`);
    }
  }
  assert.ok(opensApp(crew.shareLink(TOKEN, 'portola-2026')), 'shareLink, the one a person is handed');
});

test('a city season’s link stays in the browser: the app has no seasons (js/app-content.js)', () => {
  const seasons = JSON.parse(read('data/festivals/index.json')).filter((f) => f.kind === 'season').map((f) => f.id);
  // A city whose first season isn't in the list yet counts too.
  const cities = [...read('scripts/season-cities.mjs').matchAll(/^  id: '([a-z0-9]+)',$/gm)].map((m) => `${m[1]}-winter-2030`);
  assert.ok(seasons.length && cities.length >= 2);
  for (const id of [...seasons, ...cities]) assert.equal(opensApp(crew.crewLink(TOKEN, id)), false, id);
});

test('your own me link opens the app, on every host the app claims, and the page strips it there', () => {
  // js/crew.js meLink, as a person copies it (in the app too: pageOrigin is the
  // canonical host there).
  globalThis.localStorage.getItem = (k) => (k === 'fn_person_v1' ? JSON.stringify({ token: PERSON, id: 'pid_x', name: 'Drew' }) : null);
  let me;
  try { me = crew.meLink(); } finally { globalThis.localStorage.getItem = () => null; }
  assert.equal(me, `https://fest.kevinhg.com/#p=${PERSON}`);
  const s = shell();
  for (const host of entitled) {
    const onHost = me.replace('https://fest.kevinhg.com', `https://${host}`);
    assert.ok(opensApp(onHost), `the association file lets ${onHost} open the app`);
    assert.equal(s.linkHash(onHost), `#p=${PERSON}`, `the app takes ${onHost}'s hash`);
  }
  // Cut short, it still comes in, so the app says so (hashHasBrokenPersonLink).
  assert.ok(opensApp('https://fest.kevinhg.com/#p=abc'));
  assert.equal(s.linkHash('https://fest.kevinhg.com/#p=abc'), '#p=abc');
  // Only on the bare site, the way meLink makes it.
  assert.equal(opensApp(`https://fest.kevinhg.com/f/portola-2026#p=${PERSON}`), false);
  assert.equal(s.linkHash(`https://fest.kevinhg.com/f/portola-2026#p=${PERSON}`), null);
  // The page strips it before its first await, so it never sits in the address
  // or the history inside the app either (js/v3/app.js boot).
  assert.match(read('js/v3/app.js'), /if \(personToken \|\| personLinkBroken\) \{\n\s+history\.replaceState\(null, '', hopCrewToken \? `\/#g=\$\{hopCrewToken\}` : '\/'\);/);
});

test('a TestFlight or App Store build logs nothing from the bridge, so the me link’s token never reaches the phone’s log', () => {
  // Capacitor's default ('debug') logs in Debug builds only: the Simulator
  // self-check (ci/simulator.sh, a Debug build) reads its results from that
  // log, and ci/testflight.sh archives Release. 'production' would log there.
  const logging = JSON.parse(read('native/capacitor.config.json')).loggingBehavior;
  assert.ok(logging === undefined || logging === 'debug' || logging === 'none', `loggingBehavior ${logging}`);
  assert.match(read('native/ci/testflight.sh'), /-configuration Release/);
  assert.doesNotMatch(SHELL, /console\./, 'shell.js logs nothing, links least of all');
});

test('every other link carrying a person token, and Spotify’s hop, stay in the browser', () => {
  const s = shell();
  // js/spotify.js canonicalHopUrl and connect's returnTo: both carry &sp=, the
  // hop carries the person token too. The file still builds them that way:
  const spotify = read('js/spotify.js');
  assert.match(spotify, /#g=\$\{token\}&f=\$\{state\.activeFestivalId\}\$\{p \? `&p=\$\{p\.token\}` : ''\}&sp=\$\{sp\}/);
  assert.match(spotify, /#g=\$\{token\}&f=\$\{state\.activeFestivalId\}&sp=1/);
  const browserOnly = [
    `https://fest.kevinhg.com/#g=${TOKEN}&f=portola-2026&p=${PERSON}&sp=connect`,
    `https://fest.kevinhg.com/#g=${TOKEN}&f=portola-2026&sp=1`,
    `https://fest.kevinhg.com/#g=${TOKEN}&f=portola-2026&p=${PERSON}`,
    `https://fest.kevinhg.com/#p=${PERSON}&g=${TOKEN}`, // a person token with more after it is not a me link
    `https://fest.kevinhg.com/#p=${PERSON}&sp=connect`,
    `https://fest.kevinhg.com/#p=${PERSON}#g=${TOKEN}`,
    // A second # inside the hash: split on & it has no p part, but the page
    // reads the person token (js/crew.js personFromHash) and the hop flag
    // straight out of it.
    `https://fest.kevinhg.com/#g=${TOKEN}&me=Drew#p=${PERSON}`,
    `https://fest.kevinhg.com/f/portola-2026#g=${TOKEN}#p=${PERSON}`,
    `https://fest.kevinhg.com/#g=${TOKEN}&f=portola-2026#sp=1`,
  ];
  for (const link of browserOnly) {
    assert.equal(opensApp(link), false, `${link} stays in the browser`);
    assert.equal(s.linkHash(link), null, `and the app refuses it if it ever arrives`);
  }
});

test('nothing else on the site opens the app', () => {
  const s = shell();
  for (const link of [
    'https://fest.kevinhg.com/',
    'https://fest.kevinhg.com/f/portola-2026',
    'https://fest.kevinhg.com/#new',
    'https://fest.kevinhg.com/gallery.html#g=' + TOKEN,
    'https://fest.kevinhg.com/spotify-callback?code=x#g=' + TOKEN,
    'https://fest.kevinhg.com/api/crew#g=' + TOKEN,
  ]) {
    assert.equal(opensApp(link), false, link);
    assert.equal(s.linkHash(link), null, link);
  }
});

test('the app takes a link only from the hosts it claims, over https', () => {
  const s = shell();
  for (const link of [
    `https://stage.fest.kevinhg.com/#g=${TOKEN}`,
    `https://fest.kevinhg.com.evil.example/#g=${TOKEN}`,
    `https://evil.example/#g=${TOKEN}`,
    `http://fest.kevinhg.com/#g=${TOKEN}`,
    `https://fest.kevinhg.com:8443/#g=${TOKEN}`,
    `https://user@fest.kevinhg.com/#g=${TOKEN}`,
    `capacitor://localhost/#g=${TOKEN}`,
    `javascript:location.hash='#g=${TOKEN}'`,
    'not a url', '', null, undefined, 42,
  ]) assert.equal(s.linkHash(link), null, String(link));
  const listed = SHELL.match(/var LINK_HOSTS = \[([^\]]*)\]/)[1].match(/'([^']+)'/g).map((h) => h.slice(1, -1));
  assert.deepEqual(listed, entitled, 'native/shell.js LINK_HOSTS is the entitlement’s list');
});

test('a link whose token was cut short still comes in, so the app can say so', () => {
  assert.equal(shell().linkHash('https://fest.kevinhg.com/#g=abc'), '#g=abc');
  assert.ok(opensApp('https://fest.kevinhg.com/#g=abc'));
});

test('opening a link puts its hash on the page, once', () => {
  const loc = new URL('capacitor://localhost/');
  const sandbox = {};
  vm.runInNewContext(SHELL, sandbox);
  const s = sandbox.__fnNativeShell({ location: loc, URL, fetch: () => new Promise(() => {}) });
  const link = crewLinks[2];
  assert.equal(s.openLink(link), new URL(link).hash);
  assert.equal(loc.hash, new URL(link).hash);
  assert.equal(s.openLink(link), null, 'the page is already there: nothing changes');
  assert.equal(s.openLink(`https://fest.kevinhg.com/#g=${TOKEN}&p=${PERSON}&sp=connect`), null);
  assert.equal(loc.hash, new URL(link).hash, 'a refused link leaves the page as it was');
  assert.equal(s.openLink(`https://fest.kevinhg.com/#p=${PERSON}`), `#p=${PERSON}`, 'the me link opens');
  assert.equal(loc.hash, `#p=${PERSON}`);
});

// The page itself: Capacitor's App plugin as the bridge injects it
// (window.Capacitor.Plugins.App, before any page script).
function page({ capacitor } = {}) {
  const listeners = [];
  const win = {
    document: { querySelector: () => ({ content: 'fest.kevinhg.com' }) },
    location: new URL('capacitor://localhost/'),
    URL, Request, Response,
    navigator: {},
    fetch() { return new Promise(() => {}); },
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
  };
  if (capacitor) {
    win.Capacitor = { Plugins: { App: { addListener(name, fn) { listeners.push([name, fn]); return { remove() {} }; } } } };
  }
  vm.runInNewContext(SHELL, { window: win });
  return { win, listeners };
}

test('in the app’s page, a link from the App plugin opens the crew', () => {
  const { win, listeners } = page({ capacitor: true });
  assert.deepEqual(listeners.map((l) => l[0]), ['appUrlOpen'], 'one listener, from the first script on the page');
  const open = listeners[0][1];
  open({ url: crewLinks[1] });
  assert.equal(win.location.hash, new URL(crewLinks[1]).hash);
  open({ url: `https://fest.kevinhg.com/#g=${TOKEN}&p=${PERSON}&sp=connect` });
  assert.equal(win.location.hash, new URL(crewLinks[1]).hash, 'the Spotify hop’s person token never comes in');
  open({ url: `https://fest.kevinhg.com/#p=${PERSON}` });
  assert.equal(win.location.hash, `#p=${PERSON}`, 'your own me link does');
  assert.doesNotThrow(() => { open(null); open({}); open({ url: 7 }); }, 'a malformed event changes nothing');
});

test('a page with no plugin bridge (the web, a test page) runs as before', () => {
  let win;
  assert.doesNotThrow(() => { win = page({ capacitor: false }).win; });
  assert.equal(typeof win.fetch, 'function', 'the network layer is still installed');
  assert.equal(win.location.hash, '');
});

test('the Xcode project signs with the entitlement, in every configuration', () => {
  const project = read('native/ios/App/App.xcodeproj/project.pbxproj');
  const set = [...project.matchAll(/CODE_SIGN_ENTITLEMENTS = ([^;]+);/g)].map((m) => m[1]);
  assert.deepEqual(set, ['App/App.entitlements', 'App/App.entitlements', 'Widgets/Widgets.entitlements', 'Widgets/Widgets.entitlements'], 'Debug and Release, of the app and of its widgets');
  assert.ok(existsSync(join(ROOT, 'native/ios/App', set[0])));
});

test('the site serves the association file as JSON, at its exact path, with nothing in the way', () => {
  const config = JSON.parse(read('vercel.json'));
  const rule = config.headers.find((h) => h.source === `/${AASA_PATH}`);
  assert.ok(rule, 'vercel.json names the file');
  assert.deepEqual(rule.headers, [{ key: 'Content-Type', value: 'application/json' }], 'an extensionless file is not JSON to a CDN unless told');
  for (const r of [...(config.rewrites || []), ...(config.redirects || [])]) {
    assert.ok(!/well-known|^\/\(\.\*\)$|^\/:path\*$/.test(r.source), `${r.source}: Apple refuses a redirect, and a rewrite would serve something else`);
  }
  const ignored = read('.vercelignore').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  assert.ok(!ignored.some((l) => l.startsWith('.well-known')), 'deployed');
  assert.ok(Buffer.byteLength(read(AASA_PATH)) < 128 * 1024, 'Apple reads at most 128 KB');
});

test('the App plugin is pinned exactly, to Capacitor’s major, and in the Swift package', () => {
  const pkg = JSON.parse(read('native/package.json'));
  const app = pkg.dependencies['@capacitor/app'];
  assert.match(app, /^\d+\.\d+\.\d+$/, 'pinned exactly');
  assert.equal(app.split('.')[0], pkg.dependencies['@capacitor/core'].split('.')[0], 'the plugin line that goes with this Capacitor');
  assert.match(read('native/ios/App/CapApp-SPM/Package.swift'), /\.package\(name: "CapacitorApp", path: "\.\.\/\.\.\/\.\.\/node_modules\/@capacitor\/app"\)/);
});
