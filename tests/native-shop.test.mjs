// The monthly tip in the iPhone app (native/README.md, "The monthly tip"): its
// files are the shared kit's, unchanged; the app's project builds and wires
// them; and what it sells names this app, with no amount written down here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FILES, HERE, REPO, hashOf } from '../native/take-shop.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const taken = JSON.parse(readFileSync(`${HERE}taken.json`, 'utf8'));

test('the tip’s files are the kit’s, byte for byte: a fix goes there first (native/take-shop.mjs)', () => {
  assert.equal(taken.repo, REPO);
  assert.match(taken.commit, /^[0-9a-f]{40}$/);
  assert.deepEqual(Object.keys(taken.files).sort(), Object.keys(FILES).sort());
  for (const [name, hash] of Object.entries(taken.files)) assert.equal(hashOf(readFileSync(HERE + name)), hash, `${name} was changed here`);
});

test('the Xcode project builds every one of them, and the app opens the door before its page', () => {
  const project = read('native/ios/App/App.xcodeproj/project.pbxproj');
  for (const name of Object.keys(FILES)) {
    assert.ok(project.includes(`/* ${name} in ${name.endsWith('.swift') ? 'Sources' : 'Resources'} */ = {isa = PBXBuildFile`), name);
    assert.ok(project.includes(`path = ${name};`), name);
  }
  const app = read('native/ios/App/App/SceneDelegate.swift');
  for (const line of ['door.dress(pages)', 'pages.add(door, name: "kevinhg")', 'door.start()']) assert.ok(app.includes(line), line);
  assert.ok(app.indexOf('override func capacitorDidLoad') < app.indexOf('door.start()'), 'where Capacitor hasn’t loaded the page yet');
});

test('it sells monthly tips of this app’s, says who gets them, and writes no amount down: Apple holds those', () => {
  const list = readFileSync(`${HERE}products.json`, 'utf8');
  const { sheet, products } = JSON.parse(list);
  const id = JSON.parse(read('native/capacitor.config.json')).appId;
  assert.ok(products.length && products.every((p) => p.kind === 'monthly' && p.id.startsWith(`${id}.`)));
  assert.doesNotMatch(list, /\d+\.\d\d|\$\d/);
  assert.equal(sheet.privacy, JSON.parse(read('native/store/listing.json')).privacyPolicyUrl);
});

test('Settings has a place for it in the app and nowhere else, and the website keeps its coffee', () => {
  const settings = read('js/v3/settings.js');
  assert.match(settings, /if \(hostKind\(\) === 'app'\) \{\n\s+const tip = [^\n]+tip-row[^\n]+\n\s+tip\.appendChild\(document\.createElement\('tip-jar'\)\);/);
  assert.match(settings, /if \(hostKind\(\) !== 'app'\) list\.appendChild\(externalRow\('Buy Kevin a coffee/);
  assert.match(read('assets/v3.css'), /\.tip-row \{ display: none;[^\n]*\n\.tip-row:has\(\.tip-open\) \{ display: block; \}/);
});
