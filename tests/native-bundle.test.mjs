// The iOS app's bundle and project (native/): the web app, copied whole into
// a Capacitor shell. These keep the promises native/README.md makes: the
// bundle is the service worker's own file list, the web page never loads the
// shell, the app never loads the site remotely, and nothing binary is
// checked in for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appCoreFiles } from '../scripts/sw-stamp.mjs';
import { bundleFiles, buildWww, nativePage, SHELL_TAG } from '../native/build-www.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const page = read('index.html');

test('the bundle is the service worker’s own shell list plus every festival file (what the app leaves out: native-content.test.mjs)', () => {
  const files = bundleFiles();
  for (const f of appCoreFiles(read('service-worker.js'))) {
    if (f !== '/') assert.ok(files.includes(f), `${f} is in APP_CORE and missing from the app`);
  }
  const seasons = new Set(JSON.parse(read('data/festivals/index.json')).filter((f) => f.kind === 'season').map((f) => `${f.id}.json`));
  for (const f of readdirSync(join(ROOT, 'data/festivals')).filter((n) => n.endsWith('.json') && !seasons.has(n))) {
    assert.ok(files.includes(`/data/festivals/${f}`), `${f}: every festival ships in the app, the floor under a phone with no signal`);
  }
  assert.ok(files.includes('/vendor/html2canvas.min.js'), 'the extras come along');
  assert.ok(!files.includes('/spotify-callback') && !files.includes('/404.html'), 'the web-only pages stay on the web');
  assert.ok(!files.includes('/service-worker.js'), 'there is no service worker in the app');
  for (const f of files) assert.ok(existsSync(join(ROOT, f)), `${f} exists`);
});

test('the app’s page loads the shell before any other script; the web’s page never loads it', () => {
  assert.ok(!page.includes('native-shell'), 'index.html, as the web serves it, knows nothing of the shell');
  const out = nativePage(page);
  assert.equal(out.split(SHELL_TAG).length, 2, 'exactly once');
  assert.ok(out.indexOf(SHELL_TAG) < out.indexOf('<script>'), 'before the first inline script');
  assert.ok(out.indexOf(SHELL_TAG) < out.indexOf('type="module"'), 'before any module');
  assert.equal(out.replace(`\n    ${SHELL_TAG}`, ''), page, 'and nothing else about the page changes');
});

test('a test build may send server calls to another https host, and only that', () => {
  const out = nativePage(page, { home: 'https://festival-navigator-git-x.vercel.app' });
  assert.ok(out.includes('window.__fnNativeHome="https://festival-navigator-git-x.vercel.app";'));
  assert.ok(out.indexOf('__fnNativeHome') < out.indexOf(SHELL_TAG), 'set before the shell reads it');
  for (const bad of ['http://plain.example', 'https://host/path', 'https://host"><script>', 'javascript:alert(1)']) {
    assert.throws(() => nativePage(page, { home: bad }), /https origin/, bad);
  }
});

test('a page that lost its anchor, or already loads the shell, fails the build out loud', () => {
  assert.throws(() => nativePage('<html><head></head></html>'), /exactly once/);
  assert.throws(() => nativePage(page + '<meta charset="UTF-8">'), /exactly once/);
  assert.throws(() => nativePage(nativePage(page)), /already loads/);
});

test('a real build: every file lands, the shell is the checked-in one, and the self-check page comes only when asked', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fn-www-'));
  try {
    const out = join(dir, 'www');
    const { files } = buildWww({ out });
    assert.equal(files, bundleFiles().length + 1);
    assert.equal(readFileSync(join(out, 'native-shell.js'), 'utf8'), read('native/shell.js'));
    assert.equal(readFileSync(join(out, 'index.html'), 'utf8'), nativePage(page));
    assert.equal(readFileSync(join(out, 'js/v3/app.js'), 'utf8'), read('js/v3/app.js'));
    assert.equal(readFileSync(join(out, 'data/festivals/coachella-2027.json'), 'utf8'), read('data/festivals/coachella-2027.json'));
    assert.ok(!existsSync(join(out, 'native-selfcheck.html')), 'never in a build someone installs');
    assert.ok(!existsSync(join(out, 'native-edgecheck.html')) && !existsSync(join(out, 'native-edgecheck.js')), 'nor the edge check');
    assert.ok(!existsSync(join(out, 'native-glancecheck.html')) && !existsSync(join(out, 'native-made-up-night.js')), 'nor the widgets’ made-up night');
    assert.ok(!existsSync(join(out, 'service-worker.js')));
    assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /<meta name="fn-report-key" content="phc_/, 'a real build reports as the web does');
    buildWww({ out, selfcheck: true });
    assert.ok(existsSync(join(out, 'native-selfcheck.html')));
    assert.ok(existsSync(join(out, 'gallery.html')), 'the fixture gallery, for the pictures');
    assert.ok(existsSync(join(out, 'native-glancecheck.html')) && existsSync(join(out, 'native-made-up-night.js')), 'and a night for the widgets');
    assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /<meta name="fn-report-key" content="" /, 'a test build sends no reports: a Simulator is not a person');
    assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /native-shell\.js"><\/script>\s*<script src="\/native-edgecheck\.js">/, 'and carries the edge check, right after the shell');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the app ships its web code inside it: no remote URL, and one app ID in both places', () => {
  const cap = JSON.parse(read('native/capacitor.config.json'));
  assert.equal(cap.webDir, 'www');
  assert.equal((cap.server || {}).url, undefined, 'never fest.kevinhg.com loaded remotely (claude-plans/2026-09-29-native-apps-stack.md)');
  const project = read('native/ios/App/App.xcodeproj/project.pbxproj');
  const ids = [...project.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)].map((m) => m[1]);
  // Debug and Release of three targets: the app, its widgets, and the Simulator's checks.
  assert.deepEqual([...new Set(ids)], [cap.appId, `${cap.appId}.widgets`, `${cap.appId}.checks`], 'the Xcode project and capacitor.config.json name one app');
  assert.equal(ids.length, 6);
  assert.match(read('native/ios/App/App/Info.plist'), new RegExp(`<key>CFBundleDisplayName</key>\\s*<string>${cap.appName}</string>`));
});

test('Capacitor is one exact version everywhere it is named', () => {
  const pkg = JSON.parse(read('native/package.json'));
  const v = pkg.dependencies['@capacitor/core'];
  assert.match(v, /^\d+\.\d+\.\d+$/, 'pinned exactly');
  assert.equal(pkg.dependencies['@capacitor/ios'], v);
  assert.equal(pkg.devDependencies['@capacitor/cli'], v);
  assert.match(read('native/ios/App/CapApp-SPM/Package.swift'), new RegExp(`capacitor-swift-pm\\.git", exact: "${v.replace(/\./g, '\\.')}"`));
});

test('the iOS project asks for what the app uses, in words a person reads', () => {
  const plist = read('native/ios/App/App/Info.plist');
  for (const key of ['NSCameraUsageDescription', 'NSPhotoLibraryAddUsageDescription']) {
    assert.match(plist, new RegExp(`<key>${key}</key>\\s*<string>[A-Z][^<]{15,}\\.</string>`), key);
  }
  assert.match(plist, /<key>UIUserInterfaceStyle<\/key>\s*<string>Dark<\/string>/, 'the app is dark; so are its status bar and keyboard');
  assert.match(plist, /<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/);
});

test('nothing binary is checked in for the app: the launch screen is a colour and the icon is drawn at build time', async () => {
  const launch = read('native/ios/App/App/Base.lproj/LaunchScreen.storyboard');
  // Xcode tells a storyboard by its first lines: a comment before the root
  // element failed the first build on the Mac runner ("Interface Builder
  // can't determine the type", 2026-12-02).
  for (const board of [launch, read('native/ios/App/App/Base.lproj/Main.storyboard')]) {
    assert.match(board, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<document type="com\.apple\.InterfaceBuilder3\.CocoaTouch\.Storyboard\.XIB" /);
  }
  assert.doesNotMatch(launch, /<image[ V]/, 'no picture on the launch screen');
  assert.match(launch, /red="0\.0470\d*" green="0\.0392\d*" blue="0\.0784\d*"/, '--page, #0C0A14');
  assert.match(read('assets/v3-tokens.css'), /--page: #0C0A14;/, 'the token the launch screen copies');
  const icons = JSON.parse(read('native/ios/App/App/Assets.xcassets/AppIcon.appiconset/Contents.json'));
  // A phone's Home Screen is light, dark or tinted. A slot the build does not
  // fill fails the Mac build; a picture no slot names ships nowhere.
  const slots = icons.images.map((i) => [i.appearances?.[0].value ?? 'light', i.filename]);
  assert.deepEqual(slots.map(([look]) => look), ['light', 'dark', 'tinted']);
  const build = read('native/build-www.mjs');
  assert.match(read('native/ios/.gitignore'), /AppIcon-1024\*\.png/);
  const { appIconPng } = await import('../scripts/brand-assets.mjs');
  const drawn = slots.map(([look, file]) => {
    assert.ok(build.includes(`${look}: '${file}'`), `the build draws ${file}`);
    const png = appIconPng(look);
    assert.equal(png.readUInt32BE(16), 1024, look);
    assert.equal(png.readUInt32BE(20), 1024, look);
    assert.equal(png[24], 8, `${look}: 8 bits a channel`);
    assert.equal(png[25], 2, `${look}: colour type 2, RGB with no alpha channel, which App Store Connect requires of an icon`);
    return png.toString('latin1');
  });
  assert.equal(new Set(drawn).size, 3, 'three different pictures');
});

test('the app is built, never served: native/ stays off the deployed site and its bundle out of git', () => {
  assert.match(read('.vercelignore'), /^native\/$/m);
  assert.match(read('.gitignore'), /^native\/www\/$/m);
});
