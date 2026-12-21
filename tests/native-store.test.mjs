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
import { main, token, requiredIn, NOT_A_QUESTION, FOLLOW_UP } from '../native/store/push-listing.mjs';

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
  const drawn = [...read('native/store/screenshots.mjs').matchAll(/name: '(\d+-[a-z]+)'/g)].map((m) => `${m[1]}.jpg`);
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

// The first TestFlight run (2026-12-20) died at the archive: Xcode's automatic
// signing signs an archive for development, and a development profile needs
// a phone registered with Apple. The archive is signed ad hoc and only the
// export talks to Apple, so a run never needs a device.
test('testflight.sh: the archive asks Apple for nothing; only the export signs, with the key', () => {
  const sh = read('native/ci/testflight.sh');
  const archive = sh.match(/xcodebuild archive [\s\S]*?archive\.log/)[0];
  assert.match(archive, /CODE_SIGN_IDENTITY=- /, 'an ad hoc signature');
  assert.match(archive, /CODE_SIGN_STYLE=Manual/);
  assert.doesNotMatch(archive, /allowProvisioningUpdates|AUTH|Automatic/, 'automatic signing at the archive makes a development profile');
  const exp = sh.match(/xcodebuild -exportArchive [\s\S]*?export\.log/)[0];
  assert.match(exp, /\$\{AUTH\[@\]\}/, 'the export signs with the API key');
  assert.match(sh, /<key>method<\/key><string>app-store-connect<\/string>/);
  assert.match(sh, /com\.apple\.developer\.associated-domains/, 'the archive is checked for the crew-link entitlement');
  // --archive-only stops before the key is ever written, and the Simulator
  // run (every iOS PR) runs it.
  assert.ok(sh.indexOf('exit 0', sh.indexOf('ARCHIVE_ONLY" ]; then\n  echo')) < sh.indexOf('ASC_KEY_P8" >'), '--archive-only stops before the key');
  assert.match(read('native/ci/simulator.sh'), /testflight\.sh" --archive-only/);
});

// push-listing against a stand-in for Apple's API (no network): what a run
// does with each state the App Store version can be in. Read-only mode, so it
// says what it would set; every request is answered here and recorded.
async function runAgainst(versions, ageRead = { ...L.ageRating.answers }) {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const env = { ...process.env };
  Object.assign(process.env, { ASC_KEY_ID: 'KEY123', ASC_ISSUER_ID: 'issuer', ASC_KEY_P8: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
  const seen = [];
  const lines = [];
  const realFetch = globalThis.fetch;
  const realLog = console.log;
  const ok = (data, links = {}) => new Response(JSON.stringify({ data, links }), { status: 200 });
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const p = u.pathname;
    seen.push(`${init.method || 'GET'} ${p}`);
    if (p === '/v1/apps') return ok([{ id: 'app1', attributes: { bundleId: L.bundleId, name: L.name, contentRightsDeclaration: L.contentRightsDeclaration } }]);
    if (p === '/v1/apps/app1/appStoreVersions') return ok(versions);
    if (p === '/v1/apps/app1/appInfos') return ok([{ id: 'info1', attributes: { state: 'PREPARE_FOR_SUBMISSION' }, relationships: { primaryCategory: { data: { id: L.primaryCategory } }, secondaryCategory: { data: { id: L.secondaryCategory } } } }]);
    if (p === '/v1/appInfos/info1/appInfoLocalizations') return ok([{ id: 'il1', attributes: { locale: L.locale, name: L.name, subtitle: L.subtitle, privacyPolicyUrl: L.privacyPolicyUrl } }]);
    if (p === '/v1/appInfos/info1/ageRatingDeclaration') return ok({ id: 'age1', attributes: ageRead });
    if (/^\/v1\/appStoreVersions\/[^/]+\/appStoreVersionLocalizations$/.test(p)) return ok([]);
    if (/appStoreReviewDetail$/.test(p)) return new Response('{"errors":[]}', { status: 404 });
    if (p === '/v1/apps/app1/appPriceSchedule') return ok({ id: 'ps1' });
    if (p === '/v1/appPriceSchedules/ps1/manualPrices') return ok([{ id: 'pr1' }]);
    if (p === '/v1/apps/app1/betaGroups') return ok([{ id: 'g1', attributes: { name: 'Kevin', isInternalGroup: true } }]);
    if (p === '/v1/users') return ok([{ attributes: { username: 'k@example.com', firstName: 'K', lastName: 'H' } }]);
    if (p === '/v1/betaGroups/g1/betaTesters') return ok([{ attributes: { email: 'k@example.com' } }]);
    return new Response(JSON.stringify({ errors: [{ title: 'unexpected', detail: p }] }), { status: 500 });
  };
  console.log = (...a) => { lines.push(a.join(' ')); };
  const exitCode = process.exitCode;
  try { await main(); } finally {
    globalThis.fetch = realFetch;
    console.log = realLog;
    process.env = env;
  }
  const code = process.exitCode;
  process.exitCode = exitCode;
  return { seen, out: lines.join('\n'), code };
}
const web = read('index.html').match(/<meta name="fn-build" content="v(\d+)">/)[1];

test('a version waiting for Apple\'s review: the listing is left alone, no new version is asked for, the run ends green', async () => {
  const r = await runAgainst([{ id: 'v1', attributes: { versionString: `1.${web}`, appVersionState: 'WAITING_FOR_REVIEW' } }]);
  assert.match(r.out, /is with Apple \(WAITING_FOR_REVIEW\): the listing is left alone/);
  assert.doesNotMatch(r.out, /a new version/);
  assert.ok(!r.seen.some((s) => s.includes('appInfoLocalizations') || s.includes('ageRatingDeclaration')), 'the locked listing is not even read');
  assert.ok(!r.code, 'no red run');
});

test('an editable version: the listing is read and the reviewer\'s missing contact is named as still to type, not a failure', async () => {
  const r = await runAgainst([{ id: 'v1', attributes: { versionString: '1.0', appVersionState: 'PREPARE_FOR_SUBMISSION', copyright: L.copyright } }]);
  assert.match(r.out, new RegExp(`would set: version: versionString 1\\.${web}`), 'Apple\'s waiting 1.0 takes the build\'s number');
  assert.match(r.out, /Still yours in App Store Connect, by design: .*reviewer's contact \(first name, last name, phone, email\)/);
  assert.ok(!r.code);
});

// Run 50691931968 (2026-12-20): Apple refused the age rating with a 409
// because the PATCH left out socialMedia, a question its read never showed.
test('age rating: socialMedia is answered no, and sent even when Apple\'s read leaves it out', async () => {
  assert.equal(L.ageRating.answers.socialMedia, false, 'a crew is one private link: no feed, no discovery');
  const editable = [{ id: 'v1', attributes: { versionString: `1.${web}`, appVersionState: 'PREPARE_FOR_SUBMISSION', copyright: L.copyright } }];
  const { socialMedia, ...readWithout } = L.ageRating.answers;
  const r = await runAgainst(editable, readWithout);
  assert.match(r.out, /would set: age rating: socialMedia$/m, 'only the one Apple didn\'t read back');
  assert.doesNotMatch(r.out, /no longer asks "socialMedia"/);
  // A retired question Apple still reads out is never sent, and a new one
  // nobody answered (null on the read) is named for a person, red.
  const r2 = await runAgainst(editable, { ...L.ageRating.answers, seventeenPlus: false, someNewQuestion: null });
  assert.doesNotMatch(r2.out, /would set: age rating/, 'nothing to change, and the retired one isn\'t sent');
  assert.equal(r2.code, 1);
});

test('push-listing: a 409 naming a required question Apple asks becomes a question for a person, not a crash', () => {
  // The run's own error text, as api() builds it from Apple's answer.
  assert.equal(requiredIn("PATCH /v1/ageRatingDeclarations/aad2 → 409 The provided entity is missing a required attribute: You must provide a value for the attribute 'socialMedia' with this request [/data/attributes/socialMedia]"), 'socialMedia');
  assert.equal(requiredIn('PATCH /v1/ageRatingDeclarations/aad2 → 409 STATE_ERROR: something else'), null, 'any other refusal still stops the run');
  assert.equal(requiredIn("GET /v1/apps → 401 NOT_AUTHORIZED: 'x'"), null);
});

test('age rating: a blank follow-up to a question answered no is not a question for anyone', async () => {
  const editable = [{ id: 'v1', attributes: { versionString: `1.${web}`, appVersionState: 'PREPARE_FOR_SUBMISSION', copyright: L.copyright } }];
  const r = await runAgainst(editable, { ...L.ageRating.answers, socialMediaAgeRestricted: null });
  assert.doesNotMatch(r.out, /socialMediaAgeRestricted/);
  assert.ok(!r.code, 'not red');
});

// Every attribute of AgeRatingDeclaration in Apple's App Store Connect API
// spec 4.6.1 (December 2026; the spec's own zip, developer.apple.com/
// sample-code/app-store-connect/app-store-connect-openapi-specification.zip).
// Build 3 (run 50741848750) stopped on three questions one at a time; this
// holds listing.json to the whole list at once. When Apple's spec grows,
// add the new names here and answer them.
const APPLE_AGE_ATTRIBUTES_4_6_1 = ['advertising', 'alcoholTobaccoOrDrugUseOrReferences', 'contests', 'datingAndRelationships', 'gambling', 'gamblingSimulated', 'gunsOrOtherWeapons', 'healthOrWellnessTopics', 'kidsAgeBand', 'lootBox', 'medicalOrTreatmentInformation', 'messagingAndChat', 'parentalControls', 'profanityOrCrudeHumor', 'ageAssurance', 'sexualContentGraphicAndNudity', 'sexualContentOrNudity', 'sharedLocation', 'socialMedia', 'socialMediaAgeRestricted', 'horrorOrFearThemes', 'matureOrSuggestiveThemes', 'unrestrictedWebAccess', 'userGeneratedContent', 'violenceCartoonOrFantasy', 'violenceRealisticProlongedGraphicOrSadistic', 'violenceRealistic', 'ageRatingOverride', 'ageRatingOverrideV2', 'koreaAgeRatingOverride', 'gracRatingClassificationNumber', 'developerAgeRatingInfoUrl'];

test('age rating: listing.json answers every content question in Apple\'s current spec', () => {
  const answers = L.ageRating.answers;
  const open = APPLE_AGE_ATTRIBUTES_4_6_1.filter((k) => !(k in answers) && !NOT_A_QUESTION.test(k) && !(FOLLOW_UP[k] && answers[FOLLOW_UP[k]] === false));
  assert.deepEqual(open, [], 'questions nobody has answered');
  assert.deepEqual(Object.keys(answers).filter((k) => !APPLE_AGE_ATTRIBUTES_4_6_1.includes(k)), [], 'answers to questions Apple no longer has');
  assert.equal(answers.sharedLocation, false, 'nothing shows one person where another is');
  assert.equal(answers.datingAndRelationships, false);
});

test('age rating: build 3\'s blanks (dating, shared location, the GRAC number) no longer stop a run', async () => {
  const editable = [{ id: 'v1', attributes: { versionString: `1.${web}`, appVersionState: 'PREPARE_FOR_SUBMISSION', copyright: L.copyright } }];
  const { datingAndRelationships, sharedLocation, ...rest } = L.ageRating.answers;
  const r = await runAgainst(editable, { ...rest, datingAndRelationships: null, sharedLocation: null, gracRatingClassificationNumber: null, koreaAgeRatingOverride: null });
  assert.match(r.out, /would set: age rating: datingAndRelationships, sharedLocation$/m);
  assert.doesNotMatch(r.out, /Apple asks what listing\.json doesn't answer/);
  assert.doesNotMatch(r.out, /gracRatingClassificationNumber/, 'the GRAC number is never sent');
  assert.ok(!r.code, 'not red');
});

test('every version out: a new one only for a new build number', async () => {
  const same = await runAgainst([{ id: 'v1', attributes: { versionString: `1.${web}`, appVersionState: 'READY_FOR_DISTRIBUTION' } }]);
  assert.match(same.out, /already out/);
  assert.doesNotMatch(same.out, /a new version/);
  const older = await runAgainst([{ id: 'v1', attributes: { versionString: '1.100', appVersionState: 'READY_FOR_DISTRIBUTION' } }]);
  assert.match(older.out, new RegExp(`would set: a new version 1\\.${web}`));
});
