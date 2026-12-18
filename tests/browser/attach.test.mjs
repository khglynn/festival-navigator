// js/v3/attach.js in real engines (2026-12-18): a photo, a HEIC, a GIF, a PDF
// and a clip, each picked as a File and handed to prepare(), then read back
// the way a friend's phone will. What Node can prove about the bytes is in
// tests/attach.test.mjs; this is what only an engine can: which way up a
// photo lands, that a HEIC opens in a browser that has never heard of one,
// that a cleaned video still plays, that a PDF draws.
//
// Chromium stands in for Android and Windows, WebKit for the iPhone. Neither
// is one: what stays to be checked on a real phone is in attach.js's own
// comments (Low Power Mode, a 48-megapixel HEIC, what Safari hands over).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';
import { serveStatic } from '../helpers/static-server.mjs';
import { launchBrowser, launchWebkit, NO_BROWSER } from '../helpers/browser.mjs';
import { PLACE, turnedJpeg, TURNED_HEIC, CLIP_MOV, CLIP_VP9, gifOf, pdfOf } from '../fixtures/attach-files.mjs';
import { place } from '../../vendor/place.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
place();
const server = await serveStatic(ROOT);
const engines = { chromium: await launchBrowser(), webkit: await launchWebkit() };
test.after(async () => { for (const b of Object.values(engines)) if (b) await b.close(); await server.close(); });

// An empty page on the app's origin, with the module's answers made readable:
// the bytes as base64, and the colour at places across each picture.
async function open(browser, { block = null } = {}) {
  const page = await browser.newPage();
  const asked = [];
  const faults = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/vendor/')) asked.push(u.pathname); });
  page.on('pageerror', (e) => faults.push(String(e)));
  if (block) await page.route(block, (r) => r.abort());
  await page.route('**/attach-test', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>attach</title><body>' }));
  await page.goto(`${server.origin}/attach-test`);
  await page.evaluate(() => {
    const b64 = async (blob) => {
      const b = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
      return btoa(s);
    };
    window.spots = (src, w, h) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      g.drawImage(src, 0, 0);
      const at = (x, y) => [...g.getImageData(Math.floor(w * x), Math.floor(h * y), 1, 1).data];
      return { w, h, top: at(0.5, 0.1), bottom: at(0.5, 0.9), left: at(0.1, 0.5), right: at(0.9, 0.5) };
    };
    const look = async (blob) => {
      const img = new Image();
      img.src = URL.createObjectURL(blob);
      await img.decode();
      return window.spots(img, img.naturalWidth, img.naturalHeight);
    };
    window.file = (b, name, type = '') => new File([Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0))], name, { type });
    window.run = async (f) => {
      const { prepare } = await import('/js/v3/attach.js');
      const steps = [];
      const r = await prepare(f, { onStep: (s) => steps.push(s) });
      if (!r.ok) return { ...r, steps };
      return {
        ok: true, meta: r.meta, steps, type: r.blob.type, bytes: await b64(r.blob),
        preview: r.preview && { type: r.preview.type, bytes: await b64(r.preview), ...(await look(r.preview)) },
        seen: /^image/.test(r.blob.type) ? await look(r.blob) : null,
      };
    };
  });
  const prepare = async (bytes, name = 'IMG_1.HEIC', type = '') => {
    const r = await page.evaluate(([b, n, t]) => window.run(window.file(b, n, t)), [Buffer.from(bytes).toString('base64'), name, type]);
    if (r.bytes) r.bytes = Buffer.from(r.bytes, 'base64');
    if (r.preview) r.preview.bytes = Buffer.from(r.preview.bytes, 'base64');
    return r;
  };
  return { page, prepare, asked, faults };
}
const near = (got, want, why) => assert.ok(want.every((v, i) => Math.abs(got[i] - v) < 45), `${why}: ${got} is not ${want}`);
const RED = [220, 20, 20];
const BLUE = [20, 20, 220];
// What every answer owes the note it goes on (api/_lib/files.mjs SHAPE).
function owed(r, kind) {
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.meta.k, kind);
  assert.equal(r.meta.n, r.bytes.length);
  assert.equal(r.meta.pn, r.preview ? r.preview.bytes.length : 0);
  assert.ok(r.meta.pn <= 2 * 1024 * 1024);
  for (const side of [r.meta.w, r.meta.h]) assert.ok(Number.isInteger(side) && side >= 1 && side <= 8192, `${side}`);
  for (const b of [r.bytes, r.preview && r.preview.bytes]) {
    if (b && kind !== 'pdf') for (const gone of ['12.3456', 'Exif', 'xmpmeta', 'loci']) assert.ok(!b.includes(gone), `${gone} is gone`);
  }
}

for (const [engine, browser] of Object.entries(engines)) {
  const opts = { skip: browser ? false : NO_BROWSER, timeout: 120000 };

  test(`${engine}: a photo is sent upright, without its place, and nothing heavy loads for it`, opts, async () => {
    const { page, prepare, asked, faults } = await open(browser);
    const src = turnedJpeg(jpeg, 96, 64);
    assert.ok(src.includes(PLACE));
    const r = await prepare(src);
    owed(r, 'photo');
    assert.deepEqual([r.meta.w, r.meta.h, r.type], [64, 96, 'image/jpeg']);
    for (const pic of [r.seen, r.preview]) { near(pic.top, RED, 'top'); near(pic.bottom, BLUE, 'bottom'); }
    assert.deepEqual(asked, []);
    assert.deepEqual(faults, []);
    await page.close();
  });

  test(`${engine}: a HEIC is sent as a JPEG, upright, whether or not the browser can open one`, opts, async () => {
    const { page, prepare, asked } = await open(browser);
    const r = await prepare(TURNED_HEIC);
    owed(r, 'photo');
    assert.deepEqual([r.meta.w, r.meta.h, r.type], [64, 96, 'image/jpeg']);
    near(r.seen.top, RED, 'top');
    near(r.seen.bottom, BLUE, 'bottom');
    if (engine === 'chromium') assert.ok(asked.includes('/vendor/libheif/libheif-bundle.mjs'), 'through libheif');
    const broken = await prepare(TURNED_HEIC.subarray(0, 450));
    assert.deepEqual([broken.ok, broken.why, broken.kind], [false, 'unreadable', 'photo']);
    await page.close();
  });

  test(`${engine}: libheif opens it here too, where the browser's own way is shut`, opts, async () => {
    const { page, prepare, asked } = await open(browser);
    await page.evaluate(() => {
      // An engine with no HEIC: an <img> and createImageBitmap that refuse one.
      const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
      const make = URL.createObjectURL.bind(URL);
      const heic = new Set();
      URL.createObjectURL = (b) => { const u = make(b); if (b.type === 'image/heic') heic.add(u); return u; };
      Object.defineProperty(HTMLImageElement.prototype, 'src', { ...src, set(v) { src.set.call(this, heic.has(v) ? 'data:image/png,no' : v); } });
      const bitmap = window.createImageBitmap.bind(window);
      window.createImageBitmap = (b, ...a) => (b && b.type === 'image/heic' ? Promise.reject(new Error('no heic')) : bitmap(b, ...a));
    });
    const r = await prepare(TURNED_HEIC);
    owed(r, 'photo');
    assert.deepEqual([r.meta.w, r.meta.h], [64, 96]);
    near(r.seen.top, RED, 'top');
    near(r.seen.bottom, BLUE, 'bottom');
    assert.ok(asked.includes('/vendor/libheif/decode-worker.mjs'));
    await page.close();
  });

  test(`${engine}: a huge PNG comes down to 5 megapixels, white behind what was see-through`, opts, async () => {
    const { page } = await open(browser);
    const r = await page.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 4600; c.height = 3000;
      const g = c.getContext('2d');
      g.fillStyle = 'rgb(220,20,20)';
      g.fillRect(0, 0, 4600, 1500);
      const b = await new Promise((done) => { c.toBlob(done, 'image/png'); });
      const out = await window.run(new File([b], 'map.png'));
      return { ...out, bytes: out.bytes.length, preview: { ...out.preview, bytes: 0 } };
    });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.ok(r.meta.w * r.meta.h <= 5.01e6 && r.meta.w * r.meta.h > 4.9e6 && r.meta.w <= 4096, JSON.stringify(r.meta));
    assert.deepEqual([r.seen.w, r.seen.h], [r.meta.w, r.meta.h]);
    near(r.seen.top, RED, 'top');
    near(r.seen.bottom, [255, 255, 255], 'bottom');
    assert.equal(Math.max(r.preview.w, r.preview.h), 640);
    await page.close();
  });

  test(`${engine}: a moving GIF keeps moving, a still one is a photo`, opts, async () => {
    const { page, prepare } = await open(browser);
    const moving = await prepare(gifOf([RED, BLUE]), 'a.gif', 'image/gif');
    owed(moving, 'gif');
    assert.deepEqual([moving.meta.w, moving.meta.h, moving.type, moving.preview.type], [8, 4, 'image/gif', 'image/jpeg']);
    assert.ok(moving.bytes.includes('NETSCAPE2.0'));
    near(moving.preview.top, RED, 'its first frame');
    const still = await prepare(gifOf([BLUE]), 'a.gif', 'image/gif');
    owed(still, 'photo');
    near(still.seen.top, BLUE, 'still');
    await page.close();
  });

  test(`${engine}: a PDF goes as it is, with its name, its pages and its first page drawn big`, opts, async () => {
    const { page, prepare, asked } = await open(browser);
    const src = pdfOf([[600, 400], [300, 600], [300, 600]]);
    const r = await prepare(src, 'Site\u0007 map.pdf', 'application/pdf');
    owed(r, 'pdf');
    assert.ok(r.bytes.equals(src));
    assert.deepEqual([r.meta.name, r.meta.pages, r.type], ['Site map.pdf', 3, 'application/pdf']);
    assert.ok(Math.abs(r.meta.w / r.meta.h - 1.5) < 0.01 && r.meta.w * r.meta.h > 2.9e6 && r.meta.w * r.meta.h < 3.1e6, JSON.stringify(r.meta));
    assert.deepEqual([r.preview.w, r.preview.h], [r.meta.w, r.meta.h]);
    near(r.preview.top, [255, 0, 0], 'page 1, its top');
    near(r.preview.bottom, [255, 255, 255], 'page 1, its foot');
    assert.deepEqual(asked.filter((p) => p.includes('pdfjs')).sort(), ['/vendor/pdfjs/pdf.min.mjs', '/vendor/pdfjs/pdf.worker.min.mjs'], 'two files and no more');

    for (const [name, bytes] of [['locked', pdfOf([[600, 400]], { locked: true })], ['broken', Buffer.from('%PDF-1.4\nnothing here')]]) {
      const no = await prepare(bytes, 'x.pdf');
      assert.deepEqual([no.ok, no.why, no.kind], [false, 'unreadable', 'pdf'], name);
    }
    await page.close();
  });

  test(`${engine}: the viewer's pages arrive in order, and stop when it closes`, opts, async () => {
    const { page } = await open(browser);
    const src = pdfOf([[600, 400], [300, 600], [300, 600], [300, 600]]).toString('base64');
    const r = await page.evaluate(async (b) => {
      const { renderPdfPages } = await import('/js/v3/attach.js');
      const got = [];
      const bytes = window.file(b, 'x.pdf');
      const all = await renderPdfPages(bytes, { from: 2, to: 4, maxPixels: 200000, onPage: (c, at) => got.push({ ...at, ...window.spots(c, c.width, c.height) }) });
      const stop = new AbortController();
      const few = [];
      const cut = await renderPdfPages(await bytes.arrayBuffer(), { signal: stop.signal, onPage: (c, at) => { few.push(at.page); if (at.page === 2) stop.abort(); } });
      let threw = null;
      try { await renderPdfPages(new Blob(['%PDF-1.4 no']), { onPage() {} }); } catch (e) { threw = e.name; }
      return { got, all, few, cut, threw };
    }, src);
    assert.deepEqual(r.got.map((p) => [p.page, p.pages]), [[2, 4], [3, 4], [4, 4]]);
    assert.deepEqual(r.all, { pages: 4, drawn: 3 });
    for (const p of r.got) {
      assert.ok(p.w * p.h > 190000 && p.w * p.h < 210000, `${p.w} x ${p.h}`);
      near(p.top, [0, 0, 255], 'top');
      near(p.bottom, [255, 255, 255], 'bottom');
    }
    assert.deepEqual([r.few, r.cut], [[1, 2], { pages: 4, drawn: 2 }]);
    assert.ok(r.threw, 'a PDF that won\'t open says so');
    await page.close();
  });

  test(`${engine}: with no signal for the PDF library, the PDF still goes, without its picture`, opts, async () => {
    const { page, prepare } = await open(browser, { block: '**/vendor/pdfjs/**' });
    const r = await prepare(pdfOf([[600, 400]]), 'map.pdf');
    owed(r, 'pdf');
    assert.deepEqual([r.preview, r.meta.pn, r.meta.name], [null, 0, 'map.pdf']);
    const locked = await prepare(pdfOf([[600, 400]], { locked: true }), 'map.pdf');
    assert.deepEqual([locked.ok, locked.why], [false, 'unreadable'], 'one that says it is locked still can\'t');
    await page.close();
  });

  test(`${engine}: a clip goes without its place and still plays, upright, with a frame to show`, opts, async (t) => {
    const { page, prepare } = await open(browser);
    const can = await page.evaluate(() => {
      const v = document.createElement('video');
      return { mov: !!v.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'), vp9: !!v.canPlayType('video/mp4; codecs="vp09.00.10.08"') };
    });
    for (const [name, clip] of [['mov', CLIP_MOV], ['vp9', CLIP_VP9]]) {
      const r = await prepare(clip, 'IMG_2.MOV', 'video/quicktime');
      owed(r, 'video');
      t.diagnostic(`${name}: says it plays ${can[name]}, frame ${r.preview ? `${r.preview.w} x ${r.preview.h}` : 'none'}`);
      assert.deepEqual([r.meta.w, r.meta.h, Math.round(r.meta.secs), r.type], [64, 96, 1, 'video/mp4'], name);
      assert.equal(r.bytes.length, clip.length);
      if (r.preview) {
        assert.deepEqual([r.preview.w, r.preview.h], [64, 96], `${name}: upright`);
        assert.ok(new Set([r.preview.top, r.preview.bottom, r.preview.left, r.preview.right].map(String)).size > 2, 'a picture, not a blank');
      }
    }
    // One of the two has to have drawn here, or this proved nothing about frames.
    const vp9 = await prepare(CLIP_VP9);
    if (engine === 'chromium') assert.ok(vp9.preview, 'Chromium decodes VP9');
    assert.equal(await page.evaluate(() => document.querySelectorAll('video').length), 0, 'and it leaves nothing on the page');
    await page.close();
  });

  test(`${engine}: what can't be opened says so, and one that is stopped stops`, opts, async () => {
    const { page, prepare } = await open(browser);
    const torn = await prepare(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7)]), 'IMG.JPG', 'image/jpeg');
    assert.deepEqual([torn.ok, torn.why, torn.kind, torn.size], [false, 'unreadable', 'photo', 404]);
    const other = await prepare(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'), 'logo.png', 'image/png');
    assert.deepEqual([other.ok, other.why, other.kind], [false, 'kind', 'other']);
    const stopped = await page.evaluate(async (b) => {
      const { prepare: go } = await import('/js/v3/attach.js');
      const stop = new AbortController();
      const asked = go(window.file(b, 'a.heic'), { signal: stop.signal, onStep: () => stop.abort() });
      return asked;
    }, TURNED_HEIC.toString('base64'));
    assert.deepEqual([stopped.ok, stopped.stopped], [false, true]);
    await page.close();
  });
}
