// A note's file, full screen (2026-12-18): a photo or a festival map you can
// pinch into, every page of a PDF, a video. One surface for all of them.
//
// Zoom is a real scroll: the picture sits in a scroller at `zoom` times its
// fitted width, so a pan is the phone's own (momentum, edges and all) and only
// the pinch and the double tap are ours. That is also what makes a PDF's pages
// and a photo the same thing.
//
// Back closes it: it is a `view:` layer in the app's one history model
// (router.js), over the wall or over the thread it was opened from.
import { load, readyUrl, releaseFull, streamUrl } from './outbox.js';
import { FILE_WORD } from './media.js';
import { wordsInto } from './links.js';
import { canAnimate, GROW_MS, OUT_MS, EASE_SURFACE, EASE_LEAVE } from './motion.js';

const MAX_ZOOM = 6;
const TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 300;

let live = null; // { root, undo, opener, note, from }
export function viewing() { return live ? live.note.id : null; }

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

// opts: { note, who, when, ctx, from (the tile or picture it grows out of),
//         avatar, replies, pinned, onThread, onPin, onReport, onClose }
// onThread, onPin and onReport are left out where they'd do nothing.
export function openViewer(opts) {
  closeViewer({ instant: true });
  const { note, ctx, from } = opts;
  const { file } = note;
  const undo = [];
  const on = (t, type, fn, o) => { t.addEventListener(type, fn, o); undo.push(() => t.removeEventListener(type, fn, o)); };
  const root = el('div', 'viewer');
  root.id = 'file-view';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', `${FILE_WORD[file.k]} from ${opts.who}`);

  const head = el('div', 'v-head');
  const by = el('div', 'v-by');
  by.append(el('span', 'v-who', opts.who), el('span', 'v-when', opts.when));
  const close = el('button', 'sheet-close', '✕');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  close.addEventListener('click', opts.onClose);
  head.append(opts.avatar, by, close);

  const stage = el('div', 'v-stage');
  const track = el('div', 'v-track');
  stage.append(track);
  const say = el('div', 'v-say');
  say.setAttribute('role', 'status');

  const foot = el('div', 'v-foot');
  if (note.text) {
    const words = el('div', 'v-words');
    wordsInto(words, note.text);
    foot.append(words);
  }
  const doors = el('div', 'v-doors');
  const door = (word, fn) => {
    const b = el('button', 'btn-tonal', word);
    b.type = 'button';
    b.addEventListener('click', () => fn(b));
    doors.append(b);
    return b;
  };
  if (opts.onThread) door(opts.replies ? `${opts.replies} repl${opts.replies === 1 ? 'y' : 'ies'}` : 'Reply', () => opts.onThread());
  if (opts.onPin) {
    let pinned = opts.pinned;
    door(pinned ? 'Unpin' : 'Pin', (b) => { pinned = !pinned; opts.onPin(pinned); b.textContent = pinned ? 'Unpin' : 'Pin'; });
  }
  door('Save', (b) => saveFile(file, b, say));
  if (opts.onReport) door('Report', () => opts.onReport());
  foot.append(doors);
  root.append(head, stage, say, foot);
  document.body.append(root);
  live = { root, undo, note, from, opener: document.activeElement, stop: new AbortController() };

  if (file.k === 'video') video(file, track, say, live);
  else pictures(file, track, say, live, on, stage);

  on(document, 'keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); opts.onClose(); return; }
    if (e.key !== 'Tab') return;
    const f = [...root.querySelectorAll('button, a[href], video')];
    const at = f.indexOf(document.activeElement);
    e.preventDefault();
    e.stopImmediatePropagation(); // the sheet under this one traps Tab too
    f[(at + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
  }, true);
  close.focus({ preventScroll: true });
  grow(root, track, from, ctx);
}

export function closeViewer({ instant = false } = {}) {
  if (!live) return;
  const { root, undo, note, from, opener, stop } = live;
  live = null;
  stop.abort();
  for (const u of undo) u();
  const v = root.querySelector('video');
  if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
  const gone = () => { root.remove(); if (note.file.k !== 'video') releaseFull(note.file); };
  if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  if (instant || !canAnimate(root, { lowPower: document.body.classList.contains('low-power') })) { gone(); return; }
  root.style.pointerEvents = 'none';
  const track = root.querySelector('.v-track');
  const to = from && from.isConnected ? between(track, from) : null;
  if (to) track.animate([{ transform: 'none' }, { transform: to }], { duration: OUT_MS + 50, easing: EASE_SURFACE, fill: 'forwards' });
  const a = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OUT_MS + 50, easing: EASE_LEAVE, fill: 'forwards' });
  let done = false;
  const end = () => { if (!done) { done = true; gone(); } };
  a.onfinish = end;
  setTimeout(end, OUT_MS + 200); // a cancelled animation must never strand the layer
}

// The picture grows out of the one you tapped, and goes back to it.
function between(track, from) {
  const a = track.getBoundingClientRect(), b = from.getBoundingClientRect();
  if (!a.width || !b.width || b.bottom < 0 || b.top > window.innerHeight) return null;
  const k = Math.max(b.width / a.width, 0.05);
  return `translate(${b.left + b.width / 2 - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(${k})`;
}
function grow(root, track, from, ctx) {
  if (!canAnimate(root, ctx)) return;
  root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: OUT_MS, easing: EASE_SURFACE });
  const at = from && between(track, from);
  if (at) track.animate([{ transform: at }, { transform: 'none' }], { duration: GROW_MS, easing: EASE_SURFACE });
}

// ---- photos, GIFs and PDFs ---------------------------------------------------------------
function pictures(file, track, say, me, on, stage) {
  const ratio = (file.w || 3) / (file.h || 4);
  let zoom = 1;
  // At rest the whole picture is on screen; a PDF of several pages fits its
  // width and reads down.
  // A PDF the adder's phone couldn't draw has no preview and no page count:
  // this phone draws all of it.
  const bare = file.k === 'pdf' && !file.pn;
  const many = bare || (file.k === 'pdf' && (file.pages || 1) > 1);
  const fitted = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    return many || !h ? w : Math.min(w, h * ratio);
  };
  const size = () => { track.style.width = `${fitted() * zoom}px`; stage.classList.toggle('zoomed', zoom > 1.01); };
  // Zoom about a point on the glass: what is under it stays under it.
  const zoomTo = (next, x, y) => {
    const was = track.getBoundingClientRect();
    const fx = (x - was.left) / was.width, fy = (y - was.top) / was.height;
    zoom = Math.min(MAX_ZOOM, Math.max(1, next));
    size();
    const now = track.getBoundingClientRect();
    stage.scrollLeft += now.left + fx * now.width - x;
    stage.scrollTop += now.top + fy * now.height - y;
  };

  const img = el('img', 'v-pic');
  img.alt = '';
  img.draggable = false;
  img.style.aspectRatio = String(ratio);
  if (!bare) track.append(img);
  const small = readyUrl(file, 'p');
  if (small) img.src = small;
  size();
  on(window, 'resize', size);

  // A PDF's first page is its preview, drawn big when it was added; the rest
  // are drawn here as they come. A photo starts as its preview and sharpens.
  const still = () => live === me;
  const swap = (url) => { if (still()) img.src = url; };
  const full = bare ? null : load(file, file.k === 'pdf' ? 'p' : 'f');
  if (!small) say.textContent = 'Opening…';
  if (!bare) full.then((url) => { swap(url); if (!many) say.textContent = ''; }).catch(() => {
    if (!still()) return;
    if (file.k !== 'pdf' && file.pn && !small) load(file, 'p').then(swap).catch(() => {});
    say.textContent = small ? 'Sharper when you have signal' : 'Opens when you have signal';
  });
  if (many) {
    say.textContent = bare ? 'Opening…' : 'Opening the other pages…';
    const first = bare ? 1 : 2;
    Promise.all([import('./attach.js'), load(file, 'f')]).then(async ([{ renderPdfPages }, url]) => {
      const bytes = await (await fetch(url)).blob();
      const { pages, drawn } = await renderPdfPages(bytes, {
        from: first, to: file.pages || Infinity, maxPixels: 2000000, signal: me.stop.signal,
        onPage: (canvas) => { if (still()) { canvas.className = 'v-pic'; track.append(canvas); say.textContent = ''; } },
      });
      if (still()) say.textContent = drawn + first - 1 < pages ? 'Save it to read the rest' : '';
    }).catch(() => {
      if (!still()) return;
      if (navigator.onLine === false) say.textContent = bare ? 'Opens when you have signal' : 'The other pages open when you have signal';
      else say.textContent = bare ? 'Save it to open it' : 'Save it to read the rest';
    });
  }

  // Two fingers: ours. One finger: the scroller's own.
  let pinch = null;
  const span = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const mid = (t) => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
  on(stage, 'touchstart', (e) => { pinch = e.touches.length === 2 ? { d: span(e.touches), z: zoom } : null; }, { passive: true });
  on(stage, 'touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    zoomTo(pinch.z * (span(e.touches) / pinch.d), ...mid(e.touches));
  }, { passive: false });
  on(stage, 'touchend', (e) => { if (e.touches.length < 2) pinch = null; }, { passive: true });
  // Safari's own page pinch would zoom the whole app out from under this.
  on(stage, 'gesturestart', (e) => e.preventDefault(), { passive: false });
  // A trackpad's pinch arrives as ctrl + wheel, everywhere.
  on(stage, 'wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); zoomTo(zoom * Math.exp(-e.deltaY / 120), e.clientX, e.clientY); }, { passive: false });
  let last = null;
  on(stage, 'click', (e) => {
    const twice = last && e.timeStamp - last.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30;
    last = twice ? null : { t: e.timeStamp, x: e.clientX, y: e.clientY };
    if (twice) zoomTo(zoom > 1.01 ? 1 : TAP_ZOOM, e.clientX, e.clientY);
  });
}

// ---- video ----------------------------------------------------------------------------------
function video(file, track, say, me) {
  const v = el('video', 'v-pic');
  v.controls = true;
  v.playsInline = true;
  v.preload = 'metadata';
  if (file.w && file.h) v.style.aspectRatio = `${file.w} / ${file.h}`;
  const poster = readyUrl(file, 'p');
  if (poster) v.poster = poster;
  track.classList.add('film');
  track.append(v);
  v.addEventListener('error', () => {
    if (live === me && v.getAttribute('src')) say.textContent = 'This clip won’t play here. Save it to watch it.';
  });
  streamUrl(file).then((url) => {
    if (live !== me) return;
    v.src = url;
    v.play().catch(() => { /* the person presses play */ });
  }).catch(() => { if (live === me) say.textContent = 'Plays when you have signal'; });
}

// ---- save -----------------------------------------------------------------------------------
const EXT = { photo: 'jpg', gif: 'gif', pdf: 'pdf', video: 'mp4' };
async function saveFile(file, button, say) {
  const name = file.name ? (/\.pdf$/i.test(file.name) ? file.name : `${file.name}.pdf`) : `festival-${file.k === 'video' ? 'clip' : 'photo'}.${EXT[file.k]}`;
  button.disabled = true;
  try {
    const blob = await (await fetch(await (file.k === 'video' ? streamUrl(file) : load(file, 'f')))).blob();
    const f = new File([blob], name, { type: blob.type });
    // A phone's share sheet is where "Save to Photos" and "Save to Files" live.
    if (navigator.canShare && navigator.canShare({ files: [f] }) && window.matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ files: [f] });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    // A share sheet opens only right after a tap, and a big file can take
    // longer than that to arrive. It's here now, so the next tap is quick.
    if (e && e.name === 'NotAllowedError') say.textContent = 'Ready. Tap Save again.';
    else if (e && e.name !== 'AbortError') say.textContent = 'Couldn’t save this just now';
  } finally { button.disabled = false; }
}
