// The iPhone's widgets and the card, as the Xcode project puts them together
// (native/ios/App/Widgets, 2026-12-28). Only a Mac builds them; these hold the
// parts that have to agree with each other, where a slip would build, install
// and quietly show nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WIDGET_FONTS, sumsRight, tablesOf, widgetFonts } from '../native/fonts.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const APP = JSON.parse(read('native/capacitor.config.json')).appId;
const IOS = 'native/ios/App/';
const project = read(`${IOS}App.xcodeproj/project.pbxproj`);
const swiftIn = (dir) => readdirSync(join(ROOT, IOS, dir)).filter((f) => f.endsWith('.swift'));

test('the app and its widgets share one folder, and it’s named after the app', () => {
  const groups = (f) => read(IOS + f).match(/application-groups<\/key>\s*<array>\s*<string>([^<]+)<\/string>\s*<\/array>/)[1];
  assert.equal(groups('App/App.entitlements'), `group.${APP}`);
  assert.equal(groups('Widgets/Widgets.entitlements'), `group.${APP}`);
  // The Swift works the name out from its own bundle id, the widgets' less its ending.
  assert.match(read(`${IOS}Shared/SharedFolder.swift`), /"group\." \+ id/);
  assert.ok(project.includes(`PRODUCT_BUNDLE_IDENTIFIER = ${APP}.widgets;`));
  assert.match(read('native/ci/testflight.sh'), new RegExp(`group\\.${APP.replaceAll('.', '\\.')}`), 'and the archive is checked for it');
});

test('the widgets go inside the app, and every file they need is in them', () => {
  assert.match(project, /dstSubfolderSpec = 13;\s*files = \(\s*[0-9A-F]{24} \/\* FestivalWidgets\.appex in Embed Foundation Extensions \*\/,/, 'PlugIns, where iOS looks');
  assert.match(read(`${IOS}Widgets/Info.plist`), /<key>NSExtensionPointIdentifier<\/key>\s*<string>com\.apple\.widgetkit-extension<\/string>/);
  assert.match(read(`${IOS}App/Info.plist`), /<key>NSSupportsLiveActivities<\/key>\s*<true\/>/, 'or iOS turns every card away');
  const files = (target, phase) => {
    const [, list] = project.match(new RegExp(`/\\* ${target} \\*/ = \\{\\s*isa = PBXNativeTarget;[\\s\\S]*?buildPhases = \\(([\\s\\S]*?)\\);`));
    const [id] = list.match(new RegExp(`[0-9A-F]{24}(?= /\\* ${phase} \\*/)`));
    const [, body] = project.match(new RegExp(`${id} /\\* ${phase} \\*/ = \\{[\\s\\S]*?files = \\(([\\s\\S]*?)\\);`));
    return [...body.matchAll(/\/\* (\S+) in /g)].map((m) => m[1]);
  };
  const widgets = files('FestivalWidgets', 'Sources');
  for (const f of [...swiftIn('Widgets'), ...swiftIn('Shared')]) assert.ok(widgets.includes(f), `${f} is built into the widgets`);
  assert.deepEqual(files('FestivalWidgets', 'Resources').sort(), Object.keys(WIDGET_FONTS).sort());
  const app = files('App', 'Sources');
  for (const f of ['Glances.swift', 'Glance.swift', 'SharedFolder.swift', 'SetAttributes.swift']) assert.ok(app.includes(f), `${f} is built into the app`);
  const checks = files('Checks', 'Sources');
  for (const f of swiftIn('Checks')) assert.ok(checks.includes(f), `${f} is built into the checks`);
});

test('the page and the app name the same door, and the app puts it there before the page loads', () => {
  const scene = read(`${IOS}App/SceneDelegate.swift`);
  assert.match(scene, /if #available\(iOS 17\.0, \*\) \{ pages\.add\(Glances\(home: home\), name: "glance"\) \}/);
  assert.ok(scene.indexOf('override func capacitorDidLoad') < scene.indexOf('Glances(home'));
  assert.ok(scene.indexOf('Glances(home') < scene.indexOf('guard let door = ShopDoor'), 'a shop that won’t open doesn’t shut the widgets out');
  assert.match(read('js/v3/glance.js'), /messageHandlers\.glance;/);
});

test('a widget asks nobody for anything', () => {
  for (const f of [...swiftIn('Widgets').map((n) => `Widgets/${n}`), ...swiftIn('Shared').map((n) => `Shared/${n}`)]) {
    assert.doesNotMatch(read(IOS + f), /URLSession|URLRequest|https?:\/\//, f);
  }
});

test('the typefaces are the site’s own, made as the app is built, by the names the Swift asks for', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fn-fonts-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  await widgetFonts(dir);
  const look = read(`${IOS}Widgets/Look.swift`);
  const plist = read(`${IOS}Widgets/Info.plist`);
  for (const name of Object.keys(WIDGET_FONTS)) {
    assert.ok(plist.includes(`<string>${name}</string>`), `${name} is in the widgets’ list`);
    const b = readFileSync(join(dir, name));
    assert.equal(b.readUInt32BE(0), 0x00010000, 'TrueType');
    assert.ok(sumsRight(b), `${name}: a file whose sums are wrong is one iOS may turn away`);
    const at = tablesOf(b).name.from;
    const names = [];
    for (let i = 0; i < b.readUInt16BE(at + 2); i++) {
      const r = at + 6 + i * 12;
      if (b.readUInt16BE(r) !== 3 || b.readUInt16BE(r + 6) !== 6) continue;
      const from = at + b.readUInt16BE(at + 4) + b.readUInt16BE(r + 10);
      names.push(Buffer.from(b.subarray(from, from + b.readUInt16BE(r + 8))).swap16().toString('utf16le'));
    }
    assert.equal(names.length, 1);
    assert.ok(look.includes(`.custom("${names[0]}"`), `the Swift asks for ${names[0]}`);
  }
  // Anton's line is as tall as its letters, and the letters are untouched.
  const anton = readFileSync(join(dir, 'Anton.ttf'));
  const { head, hhea } = tablesOf(anton);
  const em = anton.readUInt16BE(head.from + 18);
  assert.equal(anton.readInt16BE(hhea.from + 4) - anton.readInt16BE(hhea.from + 6), em);
  assert.match(read('native/ios/.gitignore'), /^App\/Widgets\/\*\.ttf$/m, 'never checked in');
  assert.match(read('native/build-www.mjs'), /await widgetFonts\(\);/);
});

test('the Simulator’s made-up night never ships', () => {
  assert.ok(existsSync(join(ROOT, 'native/glancecheck.html')));
  const swift = read(`${IOS}App/Glances.swift`) + swiftIn('Widgets').map((f) => read(`${IOS}Widgets/${f}`)).join('');
  assert.doesNotMatch(swift, /Skrillex|made.?up/i);
  assert.match(read(`${IOS}App.xcodeproj/xcshareddata/xcschemes/App.xcscheme`), /BuildableName = "Checks\.xctest"/, 'the checks are run by the app’s scheme');
  const [, archived] = read(`${IOS}App.xcodeproj/xcshareddata/xcschemes/App.xcscheme`).match(/<BuildActionEntries>([\s\S]*?)<\/BuildActionEntries>/);
  assert.doesNotMatch(archived, /Checks/, 'and aren’t in what goes to Apple');
});
