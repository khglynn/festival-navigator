// js/v3/attach.js, the parts that need no browser (2026-12-18): what a file
// is from its bytes, the sizes and names it gets, and the promise that a
// video's location never leaves the phone. The MP4s here are built by hand,
// one box at a time, so each case says exactly which shape it is about;
// tests/browser/attach.test.mjs runs the rest in real engines.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sniff, fit, cleanName, cleanGif, stripMp4, prepare, ACCEPT, MAX_BYTES } from '../js/v3/attach.js';
import { PLACE, CLIP_MOV, CLIP_VP9, TURNED_HEIC, gifOf, pdfOf } from './fixtures/attach-files.mjs';
import { place } from '../vendor/place.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---- the vendored libraries -----------------------------------------------------------
place(); // npm install does this; a worktree on another's node_modules never ran one
test('pdf.js and libheif are upstream\'s bytes, and vendor/README.md names the same hashes', () => {
  const notes = readFileSync(join(ROOT, 'vendor/README.md'), 'utf8');
  for (const [file, sha] of [
    ['pdfjs/pdf.min.mjs', '44ec6f011027ee77791386b66c14876a5fc29e20bf0433c07c6726fff7212b72'],
    ['pdfjs/pdf.worker.min.mjs', 'bd88805178a26c729db8c0107a5b630cb900ec070f4d8c7529a3e45530afd41d'],
    ['libheif/libheif-bundle.mjs', '095194187be00d3e36335b8ad7f5552d70655e5e2159486d7d36cd4daa47bba9'],
  ]) {
    const body = readFileSync(join(ROOT, 'vendor', file), 'utf8').replace(/\r\n/g, '\n'); // a CRLF checkout hashes as LF
    assert.equal(createHash('sha256').update(body).digest('hex'), sha, file);
    assert.ok(notes.includes(`\`${file}\``) && notes.includes(sha), `vendor/README.md names ${file} and its hash`);
  }
  const worker = readFileSync(join(ROOT, 'vendor/pdfjs/pdf.worker.min.mjs'), 'utf8');
  const page = readFileSync(join(ROOT, 'vendor/pdfjs/pdf.min.mjs'), 'utf8');
  for (const s of [worker, page]) assert.ok(s.includes('4.10.38'), 'the page half and the worker half are one version');
});

// The app shell's list is every module app.js can reach by a written import
// (tests/app-shell-complete.test.mjs). 4 MB of decoders must never join it.
test('the heavy libraries load on need, never as part of the app shell', () => {
  const src = readFileSync(join(ROOT, 'js/v3/attach.js'), 'utf8');
  const statics = [...src.matchAll(/^\s*import\s.*from '([^']+)'/gm)].map((x) => x[1]);
  assert.deepEqual(statics, ['./file-rules.js'], 'no heavy static imports');
  assert.doesNotMatch(src, /import\(\s*['"]/, 'no import() the shell walker would follow');
  assert.match(src, /isEvalSupported: false/, 'a PDF never becomes code');
});

// ---- what it is -----------------------------------------------------------------------
const ftyp = (major, ...more) => Buffer.concat([Buffer.from([0, 0, 0, 16 + more.length * 4]), Buffer.from(`ftyp${major}\0\0\0\0${more.join('')}`, 'latin1')]);
test('a file is what its bytes say', () => {
  const cases = [
    ['jpeg', Buffer.from([0xff, 0xd8, 0xff, 0xe1])],
    ['png', Buffer.from('\x89PNG\r\n\x1a\n', 'latin1')],
    ['gif', gifOf([[1, 2, 3]])],
    ['webp', Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1')],
    ['heic', TURNED_HEIC],
    ['heic', ftyp('mif1', 'heic', 'mif1')],
    ['avif', ftyp('avif', 'mif1')],
    ['avif', ftyp('mif1', 'avif', 'miaf')],
    ['mp4', CLIP_MOV],
    ['mp4', CLIP_VP9],
    ['mp4', ftyp('3gp4', 'isom')],
    ['mp4', Buffer.from('\0\0\0\x08wide\0\0\0\x00mdat', 'latin1')],
    ['webm', Buffer.from([0x1a, 0x45, 0xdf, 0xa3])],
    ['pdf', pdfOf([[100, 100]])],
    ['pdf', Buffer.concat([Buffer.alloc(300, 32), pdfOf([[100, 100]])])],
    ['tiff', Buffer.from('II*\0', 'latin1')],
    [null, ftyp('crx ', 'isom')],     // a Canon raw photo
    [null, ftyp('M4A ', 'mp42')],
    [null, Buffer.from('PK\x03\x04', 'latin1')],
    [null, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    [null, Buffer.from('<!doctype html>')],
    [null, Buffer.alloc(0)],
  ];
  for (const [want, bytes] of cases) assert.equal(sniff(new Uint8Array(bytes)), want, JSON.stringify(bytes.subarray(0, 24).toString('latin1')));
});

test('ACCEPT never asks an iPhone for HEIC: naming it turns off Safari\'s own JPEG', () => {
  assert.doesNotMatch(ACCEPT, /hei[cf]/i);
  for (const t of ['image/*', 'video/*', 'application/pdf']) assert.ok(ACCEPT.split(',').includes(t), t);
});

// ---- sizes and names ------------------------------------------------------------------
const PHOTO = { pixels: 5e6, side: 4096, readable: 1080 };
test('a photo is drawn at 5 megapixels at most, 4096 on its long side, and a long screenshot stays readable', () => {
  assert.deepEqual(fit(1200, 900, PHOTO), { w: 1200, h: 900 }, 'never made bigger');
  const twelve = fit(4032, 3024, PHOTO);
  assert.ok(Math.abs(twelve.w * twelve.h - 5e6) < 5000 && Math.abs(twelve.w / twelve.h - 4 / 3) < 0.001, JSON.stringify(twelve));
  assert.deepEqual(fit(1179, 2556, PHOTO), { w: 1179, h: 2556 }, 'a phone screenshot is untouched');
  const wide = fit(12000, 3000, PHOTO);
  assert.ok(wide.w <= 8192 && wide.w * wide.h <= 5.01e6);
  const long = fit(1179, 12000, PHOTO);
  assert.ok(long.w >= 700 && long.h <= 8192 && long.w * long.h <= 5.01e6, `a long scroll keeps its words: ${JSON.stringify(long)}`);
  const strip = fit(20000, 10, PHOTO);
  assert.ok(strip.w <= 8192 && strip.h >= 1);
});

test('a PDF\'s name is a label: no control characters, nothing that turns text around, 80 at most', () => {
  assert.equal(cleanName('Map\u0000 of\n the\u007f grounds.pdf'), 'Map of the grounds.pdf');
  assert.equal(cleanName('\u202Efdp.exe'), 'fdp.exe');
  const long = cleanName(`${'a'.repeat(200)}.pdf`);
  assert.equal(long.length, 80);
  assert.match(long, /a\u2026\.pdf$/);
  const pair = cleanName(`${'a'.repeat(74)}\u{1F3AA}${'b'.repeat(40)}.pdf`);
  assert.ok(pair.length <= 80 && !/[\ud800-\udbff](?![\udc00-\udfff])/.test(pair), 'never half an emoji');
  assert.equal(cleanName(undefined), '');
});

// ---- GIF ------------------------------------------------------------------------------
test('a GIF keeps its frames and its loop, and leaves its comments, its XMP and its tail behind', () => {
  const src = gifOf([[255, 0, 0], [0, 255, 0], [0, 0, 255]]);
  assert.equal(src.toString('latin1').split(PLACE).length - 1, 3, 'the place is in there three times');
  const { w, h, frames, parts } = cleanGif(new Uint8Array(src));
  const out = Buffer.concat(parts);
  assert.deepEqual([w, h, frames], [8, 4, 3]);
  assert.ok(!out.includes(PLACE));
  assert.ok(out.includes('NETSCAPE2.0'));
  assert.equal(cleanGif(new Uint8Array(out)).frames, 3, 'and it is still a whole GIF');
  assert.deepEqual(Buffer.concat(cleanGif(new Uint8Array(out)).parts), out);
  assert.equal(cleanGif(new Uint8Array(gifOf([[1, 2, 3]]))).frames, 1);
  assert.equal(cleanGif(new Uint8Array(src.subarray(0, src.length - 60))).frames, 2, 'one cut short keeps what is whole');
  assert.throws(() => cleanGif(new Uint8Array(Buffer.from('GIF89a'))));
});

// ---- MP4: the boxes, by hand -----------------------------------------------------------
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };
const join2 = (parts) => Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p))));
const box = (type, ...parts) => { const body = join2(parts); return join2([u32(body.length + 8), type, body]); };
const bigBox = (type, ...parts) => { const body = join2(parts); return join2([u32(1), type, u64(body.length + 16), body]); };
const full = (type, ...parts) => box(type, u32(0), ...parts);

const mvhd = (secs) => full('mvhd', u32(0), u32(0), u32(1000), u32(secs * 1000), Buffer.alloc(80));
const TURN = [0, 0x10000, 0, -0x10000, 0, 0, 0, 0, 0x40000000];
const FLAT = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];
const tkhd = (id, w, h, matrix = FLAT) => full('tkhd', u32(0), u32(0), u32(id), u32(0), u32(0), Buffer.alloc(16), ...matrix.map(u32), u32(w << 16), u32(h << 16));
// sizes: each sample's length; or { fixed, count } for the old one-size way.
const stbl = (chunks, sizes, { wide = false, extra = [] } = {}) => {
  const per = chunks.length ? (sizes.count || sizes.length) / chunks.length : 1;
  return box('stbl',
    full('stsd', u32(1), box('fake', Buffer.alloc(78))),
    full('stts', u32(0)),
    full('stsc', u32(chunks.length ? 1 : 0), ...(chunks.length ? [u32(1), u32(per), u32(1)] : [])),
    sizes.fixed ? full('stsz', u32(sizes.fixed), u32(sizes.count)) : full('stsz', u32(0), u32(sizes.length), ...sizes.map(u32)),
    wide ? full('co64', u32(chunks.length), ...chunks.map(u64)) : full('stco', u32(chunks.length), ...chunks.map(u32)),
    ...extra);
};
const trak = (id, what, table, { w = 0, h = 0, matrix, extra = [] } = {}) => box('trak',
  tkhd(id, w, h, matrix),
  box('mdia', full('mdhd', Buffer.alloc(20)), full('hdlr', u32(0), what, Buffer.alloc(13)), box('minf', box('dinf'), table)),
  ...extra);
const placeIn = (type) => box(type, `\xa9xyz${PLACE}/`);

// A phone's MP4: `mdat` first and `moov` at the end. Video and sound take
// turns, a track of GPS fixes rides between them, and bytes nobody points at
// sit in a gap, the way a dashcam hides its own.
const V = ['VIDEOONE', 'VIDEOTWO'].map((s) => Buffer.from(s.repeat(4)));
const A = ['soundone', 'soundtwo'].map((s) => Buffer.from(s.repeat(2)));
const G = [`GPS:${PLACE}`, `gps:${PLACE}`].map((s) => Buffer.from(s));
const HIDDEN = Buffer.from(`freeGPS ${PLACE}`);
function phoneClip({ big = false, moovFirst = false, moovExtra = [], trakExtra = [], after = [], gps = true, matrix = TURN, soundFixed = false, shift = 0, what = 'vide', split = {} } = {}) {
  const head = ftyp('isom', 'mp42');
  const build = (base) => {
    const at = {};
    let i = base;
    const order = [['v0', V[0]], ['a0', A[0]], ['g0', G[0]], ['v1', V[1]], ['hidden', HIDDEN], ['g1', G[1]], ['a1', A[1]]];
    for (const [name, b] of order) { at[name] = i + shift; i += b.length; }
    const payload = join2(order.map(([, b]) => b));
    const sound = soundFixed ? { fixed: 1, count: 8 } : [8, 8, 8, 8];
    const moov = box('moov', mvhd(2),
      trak(1, what, stbl([at.v0, at.v1], [16, 16, 16, 16], { wide: big }), { w: 1920, h: 1080, matrix, extra: trakExtra }),
      trak(2, 'soun', stbl([at.a0, at.a1], sound, { wide: big, ...split })),
      ...(gps ? [trak(3, 'meta', stbl([at.g0, at.g1], [G[0].length, G[1].length], { wide: big }))] : []),
      ...moovExtra);
    return { payload, moov };
  };
  const mdat = big ? bigBox : box;
  const mdatHead = big ? 16 : 8;
  if (!moovFirst) {
    const { payload, moov } = build(head.length + mdatHead);
    return join2([head, mdat('mdat', payload), moov, ...after]);
  }
  const size = build(0).moov.length;
  const { payload, moov } = build(head.length + size + mdatHead);
  return join2([head, moov, mdat('mdat', payload), ...after]);
}
const everywhere = {
  moovExtra: [placeIn('udta'), placeIn('meta'), box('uuid', Buffer.alloc(16, 7), `<x:xmpmeta exif:GPSLatitude="12,20N" ${PLACE}>`), box('loci', PLACE), box('newb', PLACE)],
  trakExtra: [placeIn('udta'), placeIn('meta')],
  after: [placeIn('meta'), box('uuid', Buffer.alloc(16, 9), PLACE), box('free', PLACE), box('skip', PLACE), box('sefd', PLACE)],
};

// Only what it read, so a 50 MB clip is never in memory.
function counted(bytes) {
  const whole = new Blob([bytes]);
  const seen = { read: 0 };
  const file = {
    size: whole.size, name: 'IMG_1.MOV', type: '',
    slice(...a) {
      const s = whole.slice(...a);
      const real = s.arrayBuffer.bind(s);
      s.arrayBuffer = () => { seen.read += s.size; return real(); };
      return s;
    },
  };
  return { file, seen };
}
const strip = async (bytes) => {
  const out = await stripMp4(new Blob([bytes]));
  return { ...out, bytes: Buffer.from(await out.blob.arrayBuffer()) };
};

for (const [name, opts] of Object.entries({
  'the index at the end, as a phone writes it': {},
  'the index first, as an editor writes it': { moovFirst: true },
  '64-bit sizes and offsets': { big: true },
  '64-bit, the index first': { big: true, moovFirst: true },
})) {
  test(`a video's place is gone from every byte, and its frames and sound are where they were: ${name}`, async () => {
    const src = phoneClip({ ...opts, ...everywhere });
    assert.ok(src.toString('latin1').split(PLACE).length - 1 >= 14, 'the place is all over it');
    const out = await strip(src);
    const s = out.bytes.toString('latin1');
    for (const gone of [PLACE, '12.3456', '\xa9xyz', 'GPS', 'gps:', 'xmpmeta', 'udta', 'uuid', 'loci', 'sefd', 'newb']) assert.ok(!s.includes(gone), `${gone} is gone`);
    assert.equal(out.bytes.length, src.length, 'nothing moved');
    for (const b of [...V, ...A]) assert.equal(out.bytes.indexOf(b), src.indexOf(b), 'a chunk of it is untouched');
    assert.deepEqual([out.w, out.h, out.secs], [1080, 1920, 2], 'held upright, as it is seen');
    assert.equal(out.blob.type, 'video/mp4');
    const again = await strip(out.bytes);
    assert.ok(again.bytes.equals(out.bytes), 'what comes out is clean by its own rule');
  });
}

test('sound written the old way (a "sample" of one byte) is kept whole, up to the next thing in the file', async () => {
  const src = phoneClip({ soundFixed: true });
  const out = await strip(src);
  for (const b of [...V, ...A]) assert.equal(out.bytes.indexOf(b), src.indexOf(b));
  assert.ok(!out.bytes.includes('12.3456'));
});

test('only the headers and the index are read, never the frames', async () => {
  const pad = Buffer.alloc(3 * 1024 * 1024, 0x55);
  const { file, seen } = counted(join2([phoneClip(everywhere), box('free', pad)]));
  const out = await stripMp4(file);
  assert.equal(out.blob.size, file.size);
  assert.ok(seen.read < 4096, `read ${seen.read} of ${file.size}`);
  assert.ok(!Buffer.from(await out.blob.arrayBuffer()).includes(Buffer.alloc(64, 0x55)), 'padding is emptied too');
});

// A GoPro's GPS sits between every few frames: past 16 gaps the samples are
// read in 8 MB windows, so a frame and a gap each straddle a window's edge here.
test('hundreds of gaps, across the windows they are read in: the same answer', async () => {
  const n = 300;
  const frame = (i) => Buffer.alloc(30011, 1 + (i % 250));
  const fix = Buffer.alloc(30007, PLACE);
  const head = ftyp('isom');
  const frames = [];
  const fixes = [];
  const payload = [];
  let at = head.length + 8;
  for (let i = 0; i < n; i++) {
    frames.push(at); payload.push(frame(i)); at += 30011;
    fixes.push(at); payload.push(fix); at += 30007;
  }
  const src = join2([head, box('mdat', ...payload), box('moov', mvhd(2),
    trak(1, 'vide', stbl(frames, Array(n).fill(30011)), { w: 640, h: 360 }),
    trak(2, 'meta', stbl(fixes, Array(n).fill(30007))))]);
  assert.ok(src.length > 2 * 8 * 1024 * 1024);
  const out = await strip(src);
  assert.equal(out.bytes.length, src.length);
  for (let i = 0; i < n; i++) {
    assert.ok(out.bytes.subarray(frames[i], frames[i] + 30011).equals(frame(i)), `frame ${i}`);
    assert.ok(!out.bytes.subarray(fixes[i], fixes[i] + 30007).some(Boolean), `fix ${i}`);
  }
});

test('real clips from ffmpeg: every tag gone, the same length, the size as seen', async () => {
  for (const [clip, hidden] of [[CLIP_MOV, '12.3456'], [CLIP_VP9, 'loci']]) {
    assert.ok(clip.includes(hidden));
    const out = await strip(clip);
    assert.ok(!out.bytes.includes(hidden));
    assert.equal(out.bytes.length, clip.length);
    assert.deepEqual([out.w, out.h, out.secs], [64, 96, 1]);
  }
});

test('a clip in pieces (moof) is cleaned in each piece', async () => {
  const moov = box('moov', mvhd(0), trak(1, 'vide', stbl([], []), { w: 640, h: 360 }), box('mvex', full('trex', Buffer.alloc(20))), placeIn('udta'));
  const piece = (n) => [box('moof', full('mfhd', u32(n)), box('traf', full('tfhd', u32(1)), full('trun', u32(0)), placeIn('uuid')), placeIn('meta')), box('mdat', V[n - 1])];
  const src = join2([ftyp('iso5', 'mp41'), moov, ...piece(1), ...piece(2)]);
  const out = await strip(src);
  assert.ok(!out.bytes.includes('12.3456') && out.bytes.length === src.length);
  for (const b of V) assert.equal(out.bytes.indexOf(b), src.indexOf(b));
  // With a GPS track along, where its samples are can't be told: refused.
  const withGps = join2([ftyp('iso5', 'mp41'), box('moov', mvhd(0), trak(1, 'vide', stbl([], []), { w: 640, h: 360 }), trak(2, 'meta', stbl([100], [4])), box('mvex', full('trex', Buffer.alloc(20)))), ...piece(1)]);
  await assert.rejects(stripMp4(new Blob([withGps])), { why: 'unreadable' });
});

test('what it cannot be sure of, it refuses', async () => {
  const ok = phoneClip();
  const refused = {
    'cut short': ok.subarray(0, ok.length - 20),
    'cut inside the samples': ok.subarray(0, 60),
    'no index': join2([ftyp('isom'), box('mdat', V[0])]),
    'two indexes': join2([phoneClip(), box('moov', mvhd(1))]),
    'a zipped index': join2([ftyp('isom'), box('moov', box('cmov', PLACE))]),
    'samples outside the samples': phoneClip({ shift: 4000 }),
    'something after the end that is not a box': join2([ok, Buffer.from([0, 0, 0, 20, 1, 2, 3, 4]), Buffer.alloc(12)]),
    'a box bigger than its parent': phoneClip({ moovExtra: [join2([u32(900), 'udta'])] }),
    'a place in a part that has to stay': phoneClip({ split: { extra: [box('sdtp', PLACE)] } }),
    'a place in a frame\'s description': (() => { const b = Buffer.from(ok); const i = b.indexOf('fake'); b.write('udta', i + 20, 'latin1'); return b; })(),
  };
  for (const [name, bytes] of Object.entries(refused)) await assert.rejects(stripMp4(new Blob([bytes])), { why: 'unreadable' }, name);
  await assert.rejects(stripMp4(new Blob([phoneClip({ what: 'soun' })])), { why: 'kind' }, 'sound alone is not a video');
});

// Whatever arrives, the answer is a clean file or a refusal: never a throw of
// another kind, never a hang, never the place.
test('three hundred damaged clips: refused or clean, nothing else', async () => {
  const src = phoneClip(everywhere);
  let seed = 7;
  const roll = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const moov = src.indexOf('moov') - 4;
  let clean = 0;
  for (let i = 0; i < 300; i++) {
    const b = Buffer.from(src);
    for (let k = 0; k <= roll(3); k++) b[moov + roll(b.length - moov)] = roll(256);
    try { await stripMp4(new Blob([b])); clean += 1; } catch (e) { assert.ok(e.why, e.stack); }
  }
  assert.ok(clean > 0 && clean < 300, `${clean} of 300 came out`);
});

// ---- the door -------------------------------------------------------------------------
test('prepare answers, whatever it is handed', async () => {
  const named = (bytes, name, type = '') => Object.assign(new Blob([bytes], { type }), { name });
  const zip = await prepare(named('PK\x03\x04', 'photo.jpg', 'image/jpeg'));
  assert.deepEqual(zip, { ok: false, why: 'kind', size: 4, kind: 'other' });
  assert.deepEqual(await prepare(named(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0]), 'a.webm')), { ok: false, why: 'kind', size: 5, kind: 'video' });
  const sound = phoneClip({ what: 'soun' });
  assert.deepEqual(await prepare(named(sound, 'a.mp4')), { ok: false, why: 'kind', size: sound.length, kind: 'other' });
  for (const nothing of [null, undefined, {}, named('', 'empty')]) {
    const r = await prepare(nothing);
    assert.equal(r.ok, false);
  }
  const gone = { size: 10, name: 'x', slice: () => ({ arrayBuffer: () => Promise.reject(new Error('NotReadableError')) }) };
  assert.deepEqual(await prepare(gone), { ok: false, why: 'unreadable', size: 10, kind: 'other' });
  const big = (bytes) => ({ size: MAX_BYTES + 1, name: 'x', slice: (a, z, t) => new Blob([bytes]).slice(a, z, t) });
  assert.deepEqual(await prepare(big(CLIP_MOV)), { ok: false, why: 'big', size: MAX_BYTES + 1, kind: 'video' });
  assert.deepEqual(await prepare(big(pdfOf([[10, 10]]))), { ok: false, why: 'big', size: MAX_BYTES + 1, kind: 'pdf' });
});

test('prepare stops when it is told to, even inside a read that never ends', async () => {
  const stuck = { size: 10, name: 'x', slice: () => ({ arrayBuffer: () => new Promise(() => {}) }) };
  const stop = new AbortController();
  const asked = prepare(stuck, { signal: stop.signal });
  stop.abort();
  assert.deepEqual(await asked, { ok: false, why: 'unreadable', size: 10, kind: 'other', stopped: true });
});
