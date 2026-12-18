// The App Store listing (native/store/): its words fit Apple's limits, its
// links name pages the site serves, its screenshots are the ones the script
// draws, the push script can sign Apple's token and can never submit the app,
// and the build is the iPhone-only app the listing describes.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { generateKeyPairSync, verify } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { token } from '../native/store/push-listing.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const L = JSON.parse(read('native/store/listing.json'));

test('the listing fits Apple\'s limits', () => {
  assert.ok(L.name.length <= 30, 'name');
  assert.ok(L.subtitle.length <= 30, `subtitle is ${L.subtitle.length}`);
  assert.ok(L.promotionalText.length <= 170, `promotional text is ${L.promotionalText.length}`);
  assert.ok(L.description.length <= 4000, 'description');
  assert.ok(Buffer.byteLength(L.keywords) <= 100, `keywords are ${Buffer.byteLength(L.keywords)} bytes`);
  assert.ok(L.review.notes.length <= 4000, 'review notes');
  assert.equal(L.bundleId, JSON.parse(read('native/capacitor.config.json')).appId, 'the same app as the shell');
});

test('no festival\'s name in the keywords (guideline 2.3.7)', () => {
  const words = L.keywords.toLowerCase().split(',').map((w) => w.trim());
  const fests = JSON.parse(read('data/festivals/index.json')).map((f) => String(f.name).toLowerCase());
  for (const w of words) assert.ok(!fests.some((n) => n === w || n.split(/\s+/)[0] === w), `"${w}" is a festival's name`);
});

test('the listing\'s links are pages the site serves (cleanUrls: /privacy is privacy.html)', () => {
  const vercel = JSON.parse(read('vercel.json'));
  assert.equal(vercel.cleanUrls, true);
  for (const [field, file] of [['privacyPolicyUrl', 'privacy.html'], ['supportUrl', 'support.html']]) {
    assert.equal(new URL(L[field]).pathname, `/${file.replace('.html', '')}`, field);
    assert.ok(existsSync(path.join(ROOT, file)), `${file} exists`);
  }
  assert.match(read('privacy.html'), /href="\/support"/);
  assert.match(read('support.html'), /href="\/privacy"/);
});

test('the screenshots listed are the ones screenshots.mjs draws, in its order', () => {
  const drawn = [...read('native/store/screenshots.mjs').matchAll(/name: '(\d+-[a-z]+)'/g)].map((m) => `${m[1]}.png`);
  assert.deepEqual(L.screenshots.files, drawn);
});

test('push-listing signs an ES256 token Apple can check, and has no way to submit the app', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const p8 = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const jwt = token({ keyId: 'KEY123', issuer: 'issuer-uuid', p8, now: Date.UTC(2026, 11, 18) });
  const [h, b, s] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { alg: 'ES256', kid: 'KEY123', typ: 'JWT' });
  const body = JSON.parse(Buffer.from(b, 'base64url'));
  assert.equal(body.aud, 'appstoreconnect-v1');
  assert.ok(body.exp - body.iat <= 1200, 'Apple refuses a token that lives over 20 minutes');
  assert.ok(verify('sha256', Buffer.from(`${h}.${b}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));
  // Submitting publishes the app: that press is Kevin's, never this script's.
  const src = read('native/store/push-listing.mjs');
  for (const door of ['reviewSubmission', 'appStoreVersionSubmission', 'betaAppReviewSubmission']) assert.ok(!src.includes(door), `no ${door}`);
});

test('the build is iPhone-only, on 64-bit phones, as the listing (no iPad screenshots) says', () => {
  const pbx = read('native/ios/App/App.xcodeproj/project.pbxproj');
  const families = [...pbx.matchAll(/TARGETED_DEVICE_FAMILY = ([^;]+);/g)].map((m) => m[1]);
  assert.ok(families.length >= 2 && families.every((f) => f === '1'), `device family: ${families}`);
  const plist = read('native/ios/App/App/Info.plist');
  assert.match(plist, /<key>UIRequiredDeviceCapabilities<\/key>\s*<array>\s*<string>arm64<\/string>/);
  assert.doesNotMatch(plist, /~ipad/);
});
