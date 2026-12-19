// A picked file, made ready to send (2026-12-18). Friends add photos, GIFs,
// PDFs and short videos to their notes from every kind of phone and computer;
// prepare() takes whatever was picked and answers with something every
// friend's phone can show, or with why it can't.
//
// The promise this file keeps: where a photo or a video was taken never leaves
// the phone. A photo is drawn again, which leaves everything but the picture
// behind. A video can't be (minutes of work, and a worse picture), so it is
// taken apart box by box and only what plays is kept (stripMp4). Both fail
// closed: what can't be drawn or walked is refused, never sent as it was.
//
// What a file IS comes from its bytes. Phones lie about both its name and its
// type: an iPhone calls a JPEG "IMG_1.HEIC", Android sends an empty type.
//
// The heavy parts load only when a file needs them (vendor/README.md): pdf.js
// for a PDF, libheif for a HEIC photo this browser can't open.
//
// The pure parts (sniff, fit, cleanName, cleanGif, stripMp4) are exported for
// tests/attach.test.mjs; the app uses ACCEPT, MAX_BYTES, prepare and
// renderPdfPages.

import { ACCEPT, MAX_BYTES } from './file-rules.js';

export { ACCEPT, MAX_BYTES };
const PREVIEW_BYTES = 2 * 1024 * 1024;      // and previewBytes
const MAX_PX = 8192;                        // and px: either side
const PHOTO = { pixels: 5e6, side: 4096, readable: 1080 };
const PREVIEW_SIDE = 640;
const PDF_PIXELS = 3e6;    // the first page is also what opens full screen with no signal
const NAME_MAX = 80;
const PAGES_MAX = 2000;

// Each step's own clock, so nothing hangs the strip that says "Getting it
// ready". They are for a stuck decoder, not a slow phone.
const READ_MS = 30000;
const DECODE_MS = 30000;
const LIBRARY_MS = 30000;  // 2 MB on one bar
const HEIC_MS = 120000;    // the library and the decode: 12 megapixels took 10 s on a busy Mac
const PDF_MS = 30000;
const VIDEO_MS = 20000;   // WebKit took 6 s to open its first clip on a busy Mac

const stopped = () => Object.assign(new Error('stopped'), { name: 'AbortError' });
const refuse = (why) => Object.assign(new Error(why), { why });

// `work` raced against its clock and the caller's signal. `undo` runs when
// either wins, to end what is still going. A phone that was put away comes
// back with the clock long past and the work only paused, so a clock that
// runs out on a hidden page starts again.
function within(ms, signal, work, undo = () => {}) {
  if (signal && signal.aborted) return Promise.reject(stopped());
  return new Promise((resolve, reject) => {
    let timer = null;
    let rounds = 0;
    const end = (fn, v, late) => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', stop);
      if (late) { try { undo(); } catch { /* already over */ } }
      fn(v);
    };
    const stop = () => end(reject, stopped(), true);
    const arm = () => {
      timer = setTimeout(() => {
        const hidden = typeof document !== 'undefined' && document.hidden;
        if (hidden && (rounds += 1) < 20) arm();
        else end(reject, new Error('too slow'), true);
      }, ms);
    };
    arm();
    if (signal) signal.addEventListener('abort', stop, { once: true });
    Promise.resolve().then(work).then((v) => end(resolve, v), (e) => end(reject, e));
  });
}

const readBytes = async (blob, from = 0, to = blob.size) => new Uint8Array(await blob.slice(from, to).arrayBuffer());
const latin = (b, from, to) => { let s = ''; for (let i = from; i < to && i < b.length; i++) s += String.fromCharCode(b[i]); return s; };

// ---- what it is -----------------------------------------------------------------------
const HEIF = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs', 'mif1', 'mif2', 'msf1', 'miaf']);
const AVIF = new Set(['avif', 'avis']);
const NOT_VIDEO = new Set(['crx ', 'jp2 ', 'jpx ', 'M4A ', 'M4B ', 'M4P ']); // a raw photo, JPEG 2000, sound alone
// A QuickTime file from before `ftyp` opens on one of these.
const QT_FIRST = new Set(['moov', 'mdat', 'wide', 'free', 'skip', 'pnot']);

export function sniff(b) {
  const at = (s, i = 0) => latin(b, i, i + s.length) === s;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (at('\x89PNG\r\n\x1a\n')) return 'png';
  if (at('GIF87a') || at('GIF89a')) return 'gif';
  if (at('RIFF') && at('WEBP', 8)) return 'webp';
  if (at('ftyp', 4)) {
    const end = Math.min(b.length, ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0);
    const major = latin(b, 8, 12);
    const brands = [major];
    for (let i = 16; i + 4 <= end; i += 4) brands.push(latin(b, i, i + 4));
    // `mif1` is only "a HEIF of some kind": the list after it says which.
    if (AVIF.has(major) || (HEIF.has(major) && brands.some((x) => AVIF.has(x)))) return 'avif';
    if (HEIF.has(major)) return 'heic';
    return NOT_VIDEO.has(major) ? null : 'mp4';
  }
  if (QT_FIRST.has(latin(b, 4, 8))) return 'mp4';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm';
  if (at('II*\0') || at('MM\0*')) return 'tiff';
  if (at('BM') && b.length > 26 && !b[6] && !b[7] && !b[8] && !b[9]) return 'bmp';
  if ((b[0] === 0xff && b[1] === 0x0a) || at('\0\0\0\x0cJXL ')) return 'jxl';
  // The PDF mark may sit anywhere in the first kilobyte; readers allow it.
  if (latin(b, 0, 1024).includes('%PDF-')) return 'pdf';
  return null;
}
const KIND = { pdf: 'pdf', mp4: 'video', webm: 'video' }; // everything else sniffed is a photo

// ---- sizes and names ------------------------------------------------------------------
// The size to draw w × h at: inside `pixels` and `side`. A long scrolling
// screenshot is the exception: held to 4096 its words are 400 px wide and
// unreadable, so its short side keeps `readable` px for as long as the pixels
// and MAX_PX allow.
export function fit(w, h, { pixels, side, readable = 0, grow = false }) {
  const long = Math.max(w, h);
  const sideK = Math.max(side / long, Math.min(readable / Math.min(w, h), MAX_PX / long));
  const k = Math.min(grow ? Infinity : 1, Math.sqrt(pixels / (w * h)), sideK);
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}
// The shape a note reserves, for a file kept at its own size.
const held = (w, h) => fit(w, h, { pixels: Infinity, side: MAX_PX });

// A file name as a label: no control characters, and none of the marks that
// turn text around (they can make "exe.pdf" read as "fdp.exe").
export function cleanName(name) {
  const s = String(name || '').normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ').trim();
  if (s.length <= NAME_MAX) return s;
  const ext = (/\.[A-Za-z0-9]{1,5}$/.exec(s) || [''])[0];
  return s.slice(0, NAME_MAX - 1 - ext.length).replace(/[\ud800-\udbff]$/, '').trimEnd() + '\u2026' + ext;
}

// ---- drawing --------------------------------------------------------------------------
function newCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
// iOS counts a canvas's memory until it is collected, so it goes back by hand.
const drop = (c) => { if (c) { c.width = 0; c.height = 0; } };

// Safari writes an Exif block of its own into what a canvas makes (the
// picture's size, so far). It has no business there: only what the picture
// needs stays, the JFIF header, the colours (ICC) and Adobe's colour flag.
const PICTURE_PARTS = new Set([0xe0, 0xe2, 0xee]);
async function bare(blob) {
  const b = await readBytes(blob, 0, Math.min(blob.size, 256 * 1024));
  const parts = [b.subarray(0, 2)];
  let i = 2;
  while (b[i] === 0xff && b[i + 1] !== 0xda && i + 4 < b.length) {
    const end = i + 2 + ((b[i + 2] << 8) | b[i + 3]);
    const words = b[i + 1] >= 0xe0 && b[i + 1] <= 0xef ? !PICTURE_PARTS.has(b[i + 1]) : b[i + 1] === 0xfe;
    if (!words) parts.push(b.subarray(i, end));
    i = end;
  }
  if (b[i] !== 0xff || b[i + 1] !== 0xda) return blob; // not laid out as any canvas writes one
  return new Blob([...parts, blob.slice(i)], { type: 'image/jpeg' });
}

function toJpeg(canvas, quality, signal) {
  return within(DECODE_MS, signal, async () => {
    const b = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', quality); });
    if (!b || !b.size || b.type !== 'image/jpeg') throw new Error('no jpeg');
    return bare(b);
  });
}

// A canvas an engine could not give memory to, or a frame it never decoded,
// draws nothing and says nothing. Read back small: `clear` is nothing at all,
// `dark` a black frame.
function glance(src) {
  const c = newCanvas(16, 16);
  try {
    const g = c.getContext('2d');
    g.drawImage(src, 0, 0, 16, 16);
    const { data } = g.getImageData(0, 0, 16, 16);
    let alpha = 0;
    let light = 0;
    for (let i = 0; i < data.length; i += 4) { alpha += data[i + 3]; light += data[i] + data[i + 1] + data[i + 2]; }
    return { clear: alpha === 0, dark: light / (256 * 3) < 10 };
  } finally { drop(c); }
}

// `src` on a canvas of its own, white behind anything see-through.
function drawn(src, { w, h }) {
  const c = newCanvas(w, h);
  try {
    const g = c.getContext('2d');
    if (!g) throw new Error('no canvas');
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, w, h);
    if (glance(c).clear) throw new Error('drew nothing');
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    return c;
  } catch (e) { drop(c); throw e; }
}

async function previewOf(src, w, h, signal) {
  const c = drawn(src, fit(w, h, { pixels: Infinity, side: PREVIEW_SIDE }));
  try { return await toJpeg(c, 0.8, signal); } finally { drop(c); }
}

// An <img> first: every engine turns one the right way up for its EXIF before
// it reaches a canvas, where createImageBitmap has not always.
async function openImage(blob, signal) {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  const done = () => { img.onload = null; img.onerror = null; img.removeAttribute('src'); URL.revokeObjectURL(url); };
  try {
    await within(DECODE_MS, signal, () => new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('decode failed'));
      img.decoding = 'async';
      img.src = url;
    }));
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('no size');
    return { src: img, w: img.naturalWidth, h: img.naturalHeight, done };
  } catch (e) {
    done();
    if (e.name === 'AbortError' || typeof createImageBitmap !== 'function') throw e;
    const b = await within(DECODE_MS, signal, () => createImageBitmap(blob, { imageOrientation: 'from-image' }));
    return { src: b, w: b.width, h: b.height, done: () => b.close() };
  }
}

const vendored = (path) => new URL(`../../vendor/${path}`, import.meta.url).href;

// A HEIC this browser can't open (Chrome, Firefox, Android, Windows).
async function openHeic(blob, signal) {
  const bytes = await within(READ_MS, signal, () => readBytes(blob));
  const worker = new Worker(vendored('libheif/decode-worker.mjs'), { type: 'module' });
  try {
    const b = await within(HEIC_MS, signal, () => new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => (data.bitmap ? resolve(data.bitmap) : reject(new Error(data.error)));
      worker.onerror = () => reject(new Error('no decoder'));
      worker.postMessage({ bytes, maxPixels: PHOTO.pixels * 2 }, [bytes.buffer]);
    }));
    return { src: b, w: b.width, h: b.height, done: () => b.close() };
  } finally { worker.terminate(); }
}

const IMAGE_TYPE = { jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', heic: 'image/heic', bmp: 'image/bmp', tiff: 'image/tiff', jxl: 'image/jxl' };

// The picture open, then drawn. What fails to draw is as unopened as what
// fails to open: a HEIC goes on to libheif from either.
async function withPicture(blob, what, signal, step, use) {
  const typed = blob.slice(0, blob.size, IMAGE_TYPE[what]);
  const attempt = async (open) => {
    const pic = await open(typed, signal);
    try { return await use(pic); } finally { pic.done(); }
  };
  try { return await attempt(openImage); } catch (e) {
    if (what !== 'heic' || e.name === 'AbortError') throw e;
    step('library');
    return attempt(openHeic);
  }
}

async function photo(file, what, signal, step) {
  step('draw');
  return withPicture(file, what, signal, step, async ({ src, w, h }) => {
    const size = fit(w, h, PHOTO);
    const c = drawn(src, size);
    try {
      const blob = await toJpeg(c, 0.85, signal);
      step('preview');
      const preview = await previewOf(c, size.w, size.h, signal);
      return { meta: { k: 'photo', n: blob.size, w: size.w, h: size.h, pn: preview.size }, blob, preview };
    } finally { drop(c); }
  });
}

// ---- GIF ------------------------------------------------------------------------------
// A moving one is kept, a still one is a photo. The blocks are walked to count
// its frames, so the ones that only carry words about it (comments, XMP, where
// an editor may have copied a photo's location) are left behind on the way,
// and so is anything after the end.
const GIF_LOOPS = new Set(['NETSCAPE2.0', 'ANIMEXTS1.0']);
export function cleanGif(b) {
  if (b.length < 13) throw refuse('unreadable');
  const w = b[6] | (b[7] << 8);
  const h = b[8] | (b[9] << 8);
  const table = (flags) => (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0);
  const pastBlocks = (i) => { while (i < b.length && b[i]) i += b[i] + 1; return i + 1; };
  let at = 13 + table(b[10]);
  const parts = [b.subarray(0, at)];
  let frames = 0;
  while (at < b.length) {
    const from = at;
    let keep = true;
    if (b[at] === 0x2c) {
      at = pastBlocks(at + 10 + table(b[at + 9]) + 1);
      if (at <= b.length) frames += 1;
    } else if (b[at] === 0x21) {
      const label = b[at + 1];
      keep = label === 0xf9 || (label === 0xff && GIF_LOOPS.has(latin(b, at + 3, at + 14)));
      at = pastBlocks(at + 2);
    } else break; // the end, or a file cut short: what is whole still plays
    if (at > b.length) break;
    if (keep) parts.push(b.subarray(from, at));
  }
  if (!w || !h || !frames) throw refuse('unreadable');
  parts.push(new Uint8Array([0x3b]));
  return { w, h, frames, parts };
}

async function gif(file, signal, step) {
  if (file.size > MAX_BYTES) throw refuse('big');
  const bytes = await within(READ_MS, signal, () => readBytes(file));
  const { w, h, frames, parts } = cleanGif(bytes);
  if (frames < 2) return photo(file, 'gif', signal, step);
  const blob = new Blob(parts, { type: 'image/gif' });
  step('preview');
  const preview = await withPicture(blob, 'gif', signal, step, (pic) => previewOf(pic.src, pic.w, pic.h, signal));
  return { meta: { k: 'gif', n: blob.size, ...held(w, h), pn: preview.size }, blob, preview };
}

// ---- PDF ------------------------------------------------------------------------------
let pdfjs = null; // the library's promise, forgotten when it fails so the next PDF asks again
function loadPdfjs(signal) {
  if (!pdfjs) {
    pdfjs = import(vendored('pdfjs/pdf.min.mjs')).then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = vendored('pdfjs/pdf.worker.min.mjs');
      return lib;
    });
    pdfjs.catch(() => { pdfjs = null; });
  }
  return within(LIBRARY_MS, signal, () => pdfjs);
}
// A pinned map of several pages has to open whole in a field, and its pages
// past the first are drawn by the library: fetch both its files while there is
// signal, so the service worker keeps them (outbox.js fetchAhead).
export function pdfLibraryAhead() {
  return Promise.all(['pdfjs/pdf.min.mjs', 'pdfjs/pdf.worker.min.mjs']
    .map((p) => fetch(vendored(p)).then((r) => r.ok && r.arrayBuffer(), () => null)));
}

async function openPdf(lib, bytes, signal) {
  const task = lib.getDocument({
    data: bytes,
    isEvalSupported: false, // a friend's PDF is a stranger's file: nothing in it becomes code
    isImageDecoderSupported: false, // one JPEG path in every browser
    enableXfa: false,
    disableAutoFetch: true,
    canvasMaxAreaInBytes: 4096 * 4096 * 4, // iOS draws nothing on a bigger one
    verbosity: 0,
  });
  const close = () => { try { Promise.resolve(task.destroy()).catch(() => {}); } catch { /* never opened */ } };
  try {
    const doc = await within(PDF_MS, signal, () => task.promise);
    return { doc, close };
  } catch (e) { close(); throw e; }
}

async function drawPage(doc, n, maxPixels, signal) {
  const page = await within(PDF_MS, signal, () => doc.getPage(n));
  const one = page.getViewport({ scale: 1 });
  const { w, h } = fit(one.width, one.height, { pixels: maxPixels, side: PHOTO.side, readable: PHOTO.readable, grow: true });
  const canvas = newCanvas(w, h);
  let task = null;
  try {
    await within(PDF_MS, signal, () => {
      task = page.render({
        canvasContext: canvas.getContext('2d', { alpha: false }),
        viewport: page.getViewport({ scale: w / one.width }),
      });
      return task.promise;
    }, () => task && task.cancel());
    return canvas;
  } catch (e) { drop(canvas); throw e; } finally { try { page.cleanup(); } catch { /* still stopping */ } }
}

async function pdf(file, signal, step) {
  if (file.size > MAX_BYTES) throw refuse('big');
  const blob = file.slice(0, file.size, 'application/pdf');
  const name = cleanName(file.name);
  const meta = { k: 'pdf', n: blob.size, w: 612, h: 792, pn: 0, ...(name ? { name } : {}) };
  // No signal for the library yet, an iPhone too old to run it, or a page too
  // heavy to draw here. The PDF is fine as far as anyone can tell, and the
  // phone's own reader opens it, so it goes without its picture.
  const plain = { meta, blob, preview: null };
  step('library');
  let open;
  try {
    const lib = await loadPdfjs(signal);
    step('preview');
    open = await openPdf(lib, await within(READ_MS, signal, () => readBytes(file)), signal);
  } catch (e) {
    if (e.name === 'AbortError' || /^(Password|InvalidPDF)/.test(e.name)) throw e;
    // Unless it says it is locked, which nobody's phone could open.
    const bytes = await within(READ_MS, signal, () => readBytes(file));
    for (let i = bytes.indexOf(0x2f); i >= 0; i = bytes.indexOf(0x2f, i + 1)) if (latin(bytes, i, i + 8) === '/Encrypt') throw refuse('unreadable');
    return plain;
  }
  try {
    meta.pages = Math.min(PAGES_MAX, open.doc.numPages);
    let c = null;
    try { c = await drawPage(open.doc, 1, PDF_PIXELS, signal); } catch (e) {
      if (e.name === 'AbortError') throw e;
      return plain;
    }
    try {
      meta.w = c.width;
      meta.h = c.height;
      // A scanned poster can pass 2 MB at a good quality; its words survive
      // a lower one better than fewer pixels.
      for (const q of [0.85, 0.75, 0.6, 0.45]) {
        const preview = await toJpeg(c, q, signal);
        if (preview.size <= PREVIEW_BYTES) return { meta: { ...meta, pn: preview.size }, blob, preview };
      }
      return plain;
    } finally { drop(c); }
  } finally { open.close(); }
}

// The other pages, for the full-screen view: each handed to
// `onPage(canvas, { page, pages })` as it is drawn. Resolves
// `{ pages, drawn }`; a page that won't draw is passed over. Throws when the
// PDF won't open at all, and stops quietly when `signal` does.
//
// An iPhone gives a page about 384 MB for every canvas it holds and then
// draws blanks, so a long PDF's pages get smaller, down to what is still
// readable, and past that it stops: `drawn < pages` is the reader's cue to
// offer the file itself.
const PAGES_PIXELS = 60e6;
const PAGE_PIXELS_MIN = 8e5;
export async function renderPdfPages(source, { from = 1, to = Infinity, maxPixels = 2e6, signal, onPage }) {
  let drawnPages = 0;
  let pages = 0;
  let pdfDoc = null;
  try {
    const lib = await loadPdfjs(signal);
    // pdf.js takes the bytes for its worker, so a caller's own are copied.
    const bytes = source instanceof Blob ? await within(READ_MS, signal, () => readBytes(source)) : new Uint8Array(source).slice();
    pdfDoc = await openPdf(lib, bytes, signal);
    pages = pdfDoc.doc.numPages;
    const last = Math.min(to, pages);
    const each = Math.min(maxPixels, Math.max(PAGE_PIXELS_MIN, PAGES_PIXELS / Math.max(1, last - from + 1)));
    const most = Math.floor(PAGES_PIXELS / each);
    for (let n = from; n <= last && n < from + most; n++) {
      let canvas;
      try { canvas = await drawPage(pdfDoc.doc, n, each, signal); } catch (e) {
        if (e.name === 'AbortError') throw e;
        continue;
      }
      drawnPages += 1;
      await onPage(canvas, { page: n, pages });
    }
  } catch (e) {
    if (!(signal && signal.aborted)) throw e;
  } finally { if (pdfDoc) pdfDoc.close(); }
  return { pages, drawn: drawnPages };
}

// ---- video ----------------------------------------------------------------------------
// An MP4 or a MOV is boxes in boxes. The picture and the sound are samples in
// `mdat`; `moov` says where each one is, by its offset in the file. So nothing
// may move, and nothing needs to: a box that goes is turned into `free`, the
// format's own word for padding, at the same size with zeros inside.
//
// The lists below name what STAYS, the parts a player needs. A list of what
// goes (udta, meta, ©xyz, loci, XMP...) would be one phone maker's new box
// away from sending a location.
//
// The samples get the same rule. A GoPro or a drone writes its GPS once a
// second into a track of its own, and dashcams hide theirs between the
// frames, so every byte of `mdat` that isn't a frame or a sound goes to zero.
const TOP = new Set(['ftyp', 'styp', 'moov', 'moof', 'mdat', 'sidx', 'ssix', 'mfra', 'wide']);
const INSIDE = {
  moov: new Set(['mvhd', 'trak', 'mvex', 'iods']),
  trak: new Set(['tkhd', 'mdia', 'edts', 'tref', 'tapt', 'load', 'trgr']),
  mdia: new Set(['mdhd', 'hdlr', 'minf', 'elng']),
  minf: new Set(['vmhd', 'smhd', 'hdlr', 'dinf', 'stbl']),
  stbl: new Set(['stsd', 'stts', 'ctts', 'cslg', 'stsc', 'stsz', 'stz2', 'stco', 'co64', 'stss', 'stps', 'stsh', 'sdtp', 'sbgp', 'sgpd', 'subs', 'saiz', 'saio', 'stdp', 'padb']),
  moof: new Set(['mfhd', 'traf']),
  traf: new Set(['tfhd', 'tfdt', 'trun', 'sdtp', 'sbgp', 'sgpd', 'subs', 'saiz', 'saio', 'senc']),
};
const PLAYS = new Set(['vide', 'soun']);
const MAX_INDEX = 32 * 1024 * 1024; // a moov is a few MB at most; past this it isn't one
const MAX_BOXES = 20000;
// What a location looks like written out, wherever it is: "+30.2672-097.7431".
const PLACE = /[+-]\d{1,2}\.\d{3,}[+-]\d{2,3}\.\d{3,}|ISO6709|\u00a9xyz/;
const hasPlace = (b) => PLACE.test(new TextDecoder('latin1').decode(b));

const u32 = (b, i) => {
  if (i < 0 || i + 4 > b.length) throw refuse('unreadable');
  return b[i] * 0x1000000 + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);
};
const u64 = (b, i) => {
  const n = u32(b, i) * 0x100000000 + u32(b, i + 4);
  if (!Number.isSafeInteger(n)) throw refuse('unreadable');
  return n;
};
// One box header at `i`, with `room` bytes left for the whole box.
function boxAt(b, i, room) {
  let size = u32(b, i);
  let head = 8;
  if (size === 1) { size = u64(b, i + 8); head = 16; }
  const type = latin(b, i + 4, i + 8);
  if (size === 0) size = room; // the last box may say "to the end"
  if (size < head || size > room) throw refuse('unreadable');
  return { type, head, size };
}
function* boxesIn(b, from, to) {
  for (let i = from; i < to;) {
    // QuickTime may close a list with a bare zero.
    if (to - i < 8) { if (b.subarray(i, to).some(Boolean)) throw refuse('unreadable'); return; }
    const box = boxAt(b, i, to - i);
    yield { type: box.type, at: i, body: i + box.head, end: i + box.size };
    i += box.size;
  }
}
const FREE = [0x66, 0x72, 0x65, 0x65];
function blank(b, box) { b.set(FREE, box.at + 4); b.fill(0, box.body, box.end); }

// The children of `box` by type, with everything not on its list blanked.
function keepOnly(b, box, list, hit = () => {}) {
  const kids = [];
  for (const k of boxesIn(b, box.body, box.end)) {
    if (list.has(k.type)) kids.push(k); else { blank(b, k); hit(k); }
  }
  return kids;
}
const one = (kids, type) => {
  const found = kids.filter((k) => k.type === type);
  if (found.length !== 1) throw refuse('unreadable');
  return found[0];
};
const peek = (b, box, type) => one([...boxesIn(b, box.body, box.end)], type);

// Where a track's bytes are: [start, end) for each chunk. `loose` is sound
// whose sizes are written in QuickTime's old way (a "sample" of 1 byte that is
// really a frame of 2 or 4), so only where each chunk starts can be believed.
function chunksOf(b, stbl) {
  const kids = [...boxesIn(b, stbl.body, stbl.end)];
  const find = (t) => kids.find((k) => k.type === t);
  const sizes = find('stsz') || find('stz2');
  const starts = find('stco') || find('co64');
  if (!sizes || !starts) throw refuse('unreadable');
  const stsc = one(kids, 'stsc');
  const fits = (box, from, n, each) => { if (from + n * each > box.end) throw refuse('unreadable'); return n; };
  const s = sizes.body;
  const count = u32(b, s + 8);
  let sizeOf;
  let fixed = 0;
  if (sizes.type === 'stsz') {
    fixed = u32(b, s + 4);
    if (!fixed) fits(sizes, s + 12, count, 4);
    sizeOf = fixed ? () => fixed : (i) => u32(b, s + 12 + i * 4);
  } else {
    const bits = b[s + 7];
    if (![4, 8, 16].includes(bits)) throw refuse('unreadable');
    fits(sizes, s + 12, count, bits / 8);
    sizeOf = (i) => (bits === 16 ? (b[s + 12 + i * 2] << 8) | b[s + 13 + i * 2]
      : bits === 8 ? b[s + 12 + i] : (b[s + 12 + (i >> 1)] >> (i % 2 ? 0 : 4)) & 15);
  }
  const wide = starts.type === 'co64';
  const nChunks = fits(starts, starts.body + 8, u32(b, starts.body + 4), wide ? 8 : 4);
  const nRuns = fits(stsc, stsc.body + 8, u32(b, stsc.body + 4), 12);
  const out = [];
  let sample = 0;
  for (let r = 0; r < nRuns; r++) {
    const run = stsc.body + 8 + r * 12;
    const first = u32(b, run);
    const until = r + 1 < nRuns ? u32(b, run + 12) : nChunks + 1;
    const per = u32(b, run + 4);
    if (first !== out.length + 1 || until < first || until > nChunks + 1) throw refuse('unreadable');
    for (let c = first; c < until; c++) {
      const n = Math.min(per, count - sample); // the last chunk may be short
      const start = wide ? u64(b, starts.body + 8 + (c - 1) * 8) : u32(b, starts.body + 8 + (c - 1) * 4);
      let size = 0;
      if (fixed) size = fixed * n; else for (let i = 0; i < n; i++) size += sizeOf(sample + i);
      sample += n;
      out.push([start, start + size]);
    }
  }
  if (out.length !== nChunks || sample !== count) throw refuse('unreadable');
  return { chunks: out, loose: fixed > 0 };
}

// The picture's size as it is seen: a phone held upright records on its side
// and writes a quarter turn into the track's matrix.
function shown(b, tkhd, stsd) {
  const m = tkhd.body + (b[tkhd.body] === 1 ? 52 : 40);
  let w = u32(b, m + 36) >>> 16;
  let h = u32(b, m + 40) >>> 16;
  if (!w || !h) { w = (b[stsd.body + 40] << 8) | b[stsd.body + 41]; h = (b[stsd.body + 42] << 8) | b[stsd.body + 43]; }
  return u32(b, m) === 0 && u32(b, m + 16) === 0 ? { w: h, h: w } : { w, h };
}

// A frame's description (`stsd`) is how to decode it, with room for boxes of
// its own. None of ours has ever carried words there, so one that does is not
// worth reading further.
function plainFormats(b, stsd) {
  const s = latin(b, stsd.body, stsd.end);
  if (/udta|meta|uuid|XMP_/.test(s)) throw refuse('unreadable');
}

// One `moov`, cleaned where it lies. Answers where the kept samples are.
function cleanMoov(b) {
  const moov = { body: boxAt(b, 0, b.length).head, end: b.length };
  const kept = [];
  const gone = [];
  let size = null;
  for (const t of [...boxesIn(b, moov.body, moov.end)]) {
    if (t.type === 'cmov') throw refuse('unreadable'); // a zipped index: nothing in it can be seen
  }
  const kids = keepOnly(b, moov, INSIDE.moov);
  const mvhd = one(kids, 'mvhd');
  const v1 = b[mvhd.body] === 1;
  const rate = u32(b, mvhd.body + (v1 ? 20 : 12));
  const length = v1 ? u32(b, mvhd.body + 24) * 0x100000000 + u32(b, mvhd.body + 28) : u32(b, mvhd.body + 16);
  for (const trak of kids.filter((k) => k.type === 'trak')) {
    const mdia = peek(b, trak, 'mdia');
    const hdlr = peek(b, mdia, 'hdlr');
    const stbl = peek(b, peek(b, mdia, 'minf'), 'stbl');
    const { chunks, loose } = chunksOf(b, stbl);
    const what = latin(b, hdlr.body + 8, hdlr.body + 12);
    if (!PLAYS.has(what)) {
      for (const c of chunks) gone.push(c);
      blank(b, trak);
      continue;
    }
    keepOnly(b, trak, INSIDE.trak);
    const media = keepOnly(b, mdia, INSIDE.mdia);
    const minf = keepOnly(b, one(media, 'minf'), INSIDE.minf);
    const table = keepOnly(b, one(minf, 'stbl'), INSIDE.stbl);
    const stsd = one(table, 'stsd');
    plainFormats(b, stsd);
    for (const c of chunks) kept.push({ from: c[0], to: c[1], loose: loose && what === 'soun' });
    if (what === 'vide' && !size) size = shown(b, peek(b, trak, 'tkhd'), stsd);
  }
  if (!size) throw refuse('kind'); // sound alone
  if (hasPlace(b)) throw refuse('unreadable');
  return { kept, gone, ...size, secs: rate ? length / rate : 0, live: kids.some((k) => k.type === 'mvex') };
}

function cleanMoof(b) {
  const moof = { body: boxAt(b, 0, b.length).head, end: b.length };
  for (const k of keepOnly(b, moof, INSIDE.moof)) if (k.type === 'traf') keepOnly(b, k, INSIDE.traf);
}

// What to keep of the samples, sorted and joined.
function spans(kept, gone, mdats) {
  const starts = [...kept.map((k) => k.from), ...gone.map((g) => g[0])].sort((a, b) => a - b);
  const home = (from, to) => mdats.find((m) => from >= m.body && to <= m.end);
  const after = (x) => { // the first chunk that starts past x
    let lo = 0;
    let hi = starts.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (starts[mid] > x) hi = mid; else lo = mid + 1; }
    return starts[lo];
  };
  const all = kept.filter((k) => k.to > k.from).map(({ from, to, loose }) => {
    const m = home(from, to);
    if (!m) throw refuse('unreadable'); // a sample outside the samples: not a file we understand
    if (!loose) return [from, to];
    const next = after(from);
    return [from, Math.max(to, next === undefined ? m.end : Math.min(next, m.end))];
  }).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [from, to] of all) {
    const last = out[out.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to); else out.push([from, to]);
  }
  // Both lists run in order, so one pass finds a chunk that is in each.
  const lost = gone.filter(([from, to]) => to > from).sort((a, b) => a[0] - b[0]);
  for (let i = 0, j = 0; i < out.length && j < lost.length;) {
    if (lost[j][0] < out[i][1] && out[i][0] < lost[j][1]) throw refuse('unreadable');
    if (out[i][1] < lost[j][1]) i++; else j++;
  }
  return out;
}

const ZEROS = new Uint8Array(64 * 1024);
function pushZeros(parts, n) {
  for (; n >= ZEROS.length; n -= ZEROS.length) parts.push(ZEROS);
  if (n > 0) parts.push(ZEROS.subarray(0, n));
}

// The samples between `from` and `to`, with zeros wherever `keep` doesn't
// reach. Slices of the file, never read here, unless the gaps are many: a
// GoPro leaves one every few frames, and each slice costs Chrome about 3 ms of
// a frozen page (2,455 of them took 9 s, 2026-12-18). Then it is read a window
// at a time and each window handed straight to a Blob.
const MANY_GAPS = 16;
const WINDOW = 8 * 1024 * 1024;
async function pushSamples(parts, file, from, to, keep) {
  let at = from;
  if (keep.length <= MANY_GAPS) {
    for (const [a, z] of keep) {
      pushZeros(parts, a - at);
      parts.push(file.slice(a, z));
      at = z;
    }
    pushZeros(parts, to - at);
    return;
  }
  for (let i = 0; at < to;) {
    const end = Math.min(to, at + WINDOW);
    const b = await readBytes(file, at, end);
    let clean = at; // everything before this is settled
    for (; i < keep.length && keep[i][0] < end; i++) {
      if (keep[i][0] > clean) b.fill(0, clean - at, keep[i][0] - at);
      clean = Math.max(clean, Math.min(keep[i][1], end));
      if (keep[i][1] > end) break; // it runs on into the next window
    }
    b.fill(0, clean - at);
    parts.push(new Blob([b]));
    at = end;
  }
}

// The whole of it: a File in, a Blob of exactly the same length out, with the
// frames, the sound and nothing else. Only the headers and the index are read
// (and see pushSamples). Throws `why` when it isn't sure.
export async function stripMp4(file) {
  const boxes = [];
  for (let at = 0; at < file.size;) {
    if (boxes.length >= MAX_BOXES) throw refuse('unreadable');
    const b = await readBytes(file, at, Math.min(at + 16, file.size));
    const box = boxAt(b, 0, file.size - at);
    // Four zeros is padding to the end; anything else unprintable is not a
    // box at all, and the walk has lost its place.
    if (!/^[\x20-\x7e\xa9]{4}$/.test(box.type) && !(box.type === '\0\0\0\0' && u32(b, 0) === 0)) throw refuse('unreadable');
    boxes.push({ type: box.type, at, body: at + box.head, end: at + box.size });
    at += box.size;
  }
  const index = one(boxes, 'moov');
  const readWhole = async (box) => {
    if (box.end - box.at > MAX_INDEX) throw refuse('unreadable');
    return readBytes(file, box.at, box.end);
  };
  const moov = await readWhole(index);
  const info = cleanMoov(moov);
  const mdats = boxes.filter((x) => x.type === 'mdat');
  // In pieces (`moof`): each piece has its own index, so where a dropped
  // track's bytes are can't be told from here.
  const pieces = info.live || boxes.some((x) => x.type === 'moof');
  if (pieces && info.gone.length) throw refuse('unreadable');
  const keep = pieces ? mdats.map((m) => [m.body, m.end]) : spans(info.kept, info.gone, mdats);

  const parts = [];
  let next = 0;
  for (const box of boxes) {
    if (box === index) { parts.push(moov); continue; }
    if (box.type === 'moof') {
      const b = await readWhole(box);
      cleanMoof(b);
      parts.push(b);
    } else if (box.type === 'mdat') {
      parts.push(file.slice(box.at, box.body));
      const first = next;
      while (next < keep.length && keep[next][0] < box.end) next++;
      await pushSamples(parts, file, box.body, box.end, keep.slice(first, next));
    } else if (TOP.has(box.type)) {
      const b = await readWhole(box);
      if (hasPlace(b)) throw refuse('unreadable');
      parts.push(b);
    } else {
      const head = await readBytes(file, box.at, box.body);
      head.set(FREE, 4);
      parts.push(head);
      pushZeros(parts, box.end - box.body);
    }
  }
  const blob = new Blob(parts, { type: 'video/mp4' });
  if (blob.size !== file.size) throw refuse('unreadable');
  return { blob, w: info.w, h: info.h, secs: info.secs };
}

const heard = (target, type) => new Promise((resolve, reject) => {
  target.addEventListener(type, resolve, { once: true });
  target.addEventListener('error', () => reject(new Error('video failed')), { once: true });
});

// A frame near the start, or null where this browser can't play the clip (an
// iPhone's HEVC in Firefox): the friends whose phones can still get it.
async function firstFrame(blob, signal) {
  const url = URL.createObjectURL(blob);
  const v = document.createElement('video');
  // All of these, and in the page: an iPhone loads no frame of a clip that
  // isn't muted and inline, and may draw nothing from one that isn't attached.
  v.muted = true;
  v.defaultMuted = true;
  v.playsInline = true;
  v.setAttribute('muted', '');
  v.setAttribute('playsinline', '');
  v.setAttribute('aria-hidden', 'true');
  v.tabIndex = -1;
  v.preload = 'auto';
  v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';
  const step = (ms, work) => within(ms, signal, work);
  try {
    const sized = heard(v, 'loadedmetadata');
    const ready = heard(v, 'loadeddata');
    ready.catch(() => {});
    v.src = url;
    document.body.append(v);
    v.load();
    await step(VIDEO_MS, () => sized);
    const w = v.videoWidth;
    const h = v.videoHeight;
    const secs = v.duration;
    if (!w || !h) return null; // the sound plays and the picture can't
    if (v.readyState < 2) {
      // WebKit can hold the first frame back until something plays. A phone
      // may refuse to play (Low Power Mode) and send the frame all the same.
      v.play().catch(() => {});
      await step(VIDEO_MS, () => ready);
      v.pause();
    }
    // Past a fade from black, when there is one.
    const last = Number.isFinite(secs) ? secs : 0;
    for (const t of [Math.min(0.2, last / 2), Math.min(1.5, last / 2)]) {
      if (Math.abs(v.currentTime - t) > 0.01) {
        const there = heard(v, 'seeked');
        v.currentTime = t;
        await step(VIDEO_MS, () => there);
      }
      // `seeked` can come a frame before the picture does.
      for (let i = 0; i < 10 && glance(v).clear; i++) await step(VIDEO_MS, () => new Promise((r) => setTimeout(r, 100)));
      if (!glance(v).dark) break;
    }
    return { w, h, secs, preview: await previewOf(v, w, h, signal) };
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    return null;
  } finally {
    v.pause();
    v.removeAttribute('src');
    v.load();
    v.remove();
    URL.revokeObjectURL(url);
  }
}

async function video(file, signal, step) {
  if (file.size > MAX_BYTES) throw refuse('big');
  step('clean');
  const { blob, ...told } = await within(READ_MS, signal, () => stripMp4(file));
  step('preview');
  const seen = await firstFrame(blob, signal);
  const { w, h } = seen || told;
  if (!w || !h) throw refuse('unreadable');
  const secs = seen && Number.isFinite(seen.secs) ? seen.secs : told.secs;
  const meta = { k: 'video', n: blob.size, ...held(w, h), pn: seen ? seen.preview.size : 0 };
  if (secs > 0) meta.secs = Math.min(36000, Math.round(secs * 10) / 10);
  return { meta, blob, preview: seen ? seen.preview : null };
}

// ---- the one door ---------------------------------------------------------------------
// `{ ok: true, meta, blob, preview }`, or `{ ok: false, why, size, kind }`:
// `big` (over MAX_BYTES as it would be sent), `kind` (not something a note
// holds), `unreadable` (it is, and this one can't be opened or made safe).
// Never throws, never hangs. `onStep` hears 'draw', 'library', 'clean',
// 'preview' as it goes. A run its own `signal` stopped answers `unreadable`
// with `stopped: true`.
export async function prepare(file, { signal, onStep } = {}) {
  const step = (s) => { try { if (onStep) onStep(s); } catch { /* a caller's slip never costs the file */ } };
  const size = (file && file.size) || 0;
  let kind = 'other';
  let what = null;
  try {
    what = sniff(await within(READ_MS, signal, () => readBytes(file, 0, 4096)));
    if (what) kind = KIND[what] || 'photo';
    // A WebM can carry a location in its tags, every browser's own recorder
    // writes it differently, and an iPhone may not play it.
    if (!what || what === 'webm') throw refuse('kind');
    const make = { gif, pdf, mp4: video }[what];
    const made = await (make ? make(file, signal, step) : photo(file, what, signal, step));
    if (made.meta.n > MAX_BYTES) throw refuse('big');
    if (signal && signal.aborted) throw stopped();
    return { ok: true, ...made };
  } catch (e) {
    const why = (e && e.why) || 'unreadable';
    if (why === 'kind' && what !== 'webm') kind = 'other'; // an MP4 with no picture is a sound file
    return { ok: false, why, size, kind, ...(e && e.name === 'AbortError' ? { stopped: true } : {}) };
  }
}
