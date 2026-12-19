// A file inside a note (2026-12-18): a photo, a GIF, a PDF's first page or a
// video's first frame, drawn in the thread where the note is, and the same
// picture small on a pin. Tapping one opens it full screen (viewer.js).
//
// The note reserves its picture's box from the numbers it carries, so a thread
// never jumps as pictures arrive. Nothing here knows how a file is fetched
// (outbox.js) or made (attach.js).
import { load, readyUrl, retry, drop } from './outbox.js';

const NS = 'http://www.w3.org/2000/svg';
const MARKS = {
  photo: ['M4 5h16v14H4z', 'm4 16 5-5 4 4 3-3 4 4', 'M9 9.2h.01'],
  pdf: ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M9 12h6', 'M9 16h6'],
  link: ['M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.300l-1 1', 'M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1'],
  words: ['M4 5h16v11H9l-5 4z'],
  pin: ['M9 3h6l-1 6 4 4H6l4-4z', 'M12 13v8'],
  add: ['M12 5v14', 'M5 12h14'],
  wait: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7.500V12l3 2'],
};
// Line marks for what a thing is. Never colour alone: each stands by its word.
export function mark(kind, size = 16) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `line-mark line-mark-${kind}`);
  if (kind === 'video') {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', 'M8 5.500v13l11-6.500z');
    p.setAttribute('fill', 'currentColor');
    svg.append(p);
    return svg;
  }
  for (const d of MARKS[kind] || MARKS.photo) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

// What a file is called in a sentence, and its one fact.
export const FILE_WORD = { photo: 'Photo', gif: 'GIF', pdf: 'PDF', video: 'Video' };
export function fileFact(file) {
  if (file.k === 'video' && file.secs) return `${Math.floor(file.secs / 60)}:${String(Math.round(file.secs) % 60).padStart(2, '0')}`;
  if (file.k === 'pdf' && file.pages) return `${file.pages} page${file.pages === 1 ? '' : 's'}`;
  return '';
}

// The picture itself: there now if this page has drawn it before, else faded
// in when it lands. `onMiss` hears when it can't be had (no signal).
export function picture(file, { onMiss = null } = {}) {
  const which = file.pn ? 'p' : (file.k === 'photo' || file.k === 'gif' ? 'f' : null);
  const img = el('img', 'n-pic');
  img.alt = '';
  img.draggable = false;
  img.decoding = 'async';
  if (!which) return null;
  const now = readyUrl(file, which);
  if (now) { img.src = now; return img; }
  img.classList.add('coming');
  const show = () => load(file, which).then((url) => {
    img.onload = () => img.classList.remove('coming');
    img.src = url;
  });
  show().catch(() => {
    if (onMiss) onMiss();
    // Signal back while the note is still on screen: it simply appears.
    const again = () => { if (!img.isConnected) return; show().then(() => { if (onMiss) onMiss(false); }).catch(() => window.addEventListener('online', again, { once: true })); };
    window.addEventListener('online', again, { once: true });
  });
  return img;
}

// Why a send stopped, in the words a person can act on.
const WHY = {
  big: 'Too big to send',
  full: 'This crew’s files are full — delete one to make room',
  off: 'Files can’t be sent right now',
  gone: 'This crew isn’t there any more',
};
function sendingLine(note) {
  const { st, pct, why } = note.sending;
  const line = el('div', 'n-sending');
  line.setAttribute('role', 'status');
  if (st === 'failed') {
    line.append(el('span', null, WHY[why] || 'Couldn’t send this'));
    const b = (word, fn) => { const x = el('button', 'note-action', word); x.addEventListener('click', fn); return x; };
    line.append(' · ', b('Try again', () => retry(note.id)), ' · ', b('Remove', () => drop(note.id)));
    return line;
  }
  if (st === 'waiting') line.append(mark('wait', 12), el('span', null, 'Waiting for signal. It sends itself when you’re back.'));
  else line.append(el('span', 'pct', pct ? `Sending ${pct}%` : 'Sending…'));
  return line;
}
// The number moves in place: a repaint of the whole thread for each percent
// would fight a finger scrolling it.
export function tickSending(id, pct) {
  for (const row of document.querySelectorAll('.n-note[data-note]')) {
    if (row.dataset.note !== id) continue;
    const n = row.querySelector('.n-sending .pct');
    if (n) n.textContent = pct ? `Sending ${pct}%` : 'Sending…';
  }
}

// A tall screenshot shows its top and a panorama its middle: past these the
// box crops, and the whole thing is one tap away.
const TALLEST = 0.8, WIDEST = 2.4, SIDE = 280;
export function noteFile(note, { who, onOpen }) {
  const { file } = note;
  const wrap = el('div', 'n-file');
  const b = el('button', `n-file-open k-${file.k}`);
  b.type = 'button';
  // No preview (an older phone couldn't draw it): a low card with its mark,
  // never a page-tall blank.
  const blank = !file.pn && (file.k === 'pdf' || file.k === 'video');
  const ratio = blank ? WIDEST : Math.min(WIDEST, Math.max(TALLEST, (file.w || 4) / (file.h || 3)));
  b.style.width = `${Math.round(ratio >= 1 ? SIDE : SIDE * ratio)}px`;
  const box = el('span', 'n-pic-box');
  box.style.aspectRatio = String(ratio);
  const miss = el('span', 'n-miss');
  const pic = picture(file, {
    onMiss: (gone = true) => { miss.textContent = gone ? 'Shows when you have signal' : ''; },
  });
  box.append(mark(file.k === 'gif' ? 'photo' : file.k, 26), miss);
  if (pic) box.append(pic);
  const fact = fileFact(file);
  if (file.k === 'video' || file.k === 'gif') {
    const tag = el('span', 'n-tag');
    if (file.k === 'video') tag.append(mark('video', 12));
    tag.append(file.k === 'gif' ? 'GIF' : fact);
    box.append(tag);
  }
  b.append(box);
  if (file.k === 'pdf') {
    const cap = el('span', 'n-cap');
    cap.append(el('span', 'name', file.name || 'PDF'), el('span', 'fact', fact));
    b.append(cap);
  }
  b.setAttribute('aria-label', `${file.k === 'pdf' && file.name ? file.name : FILE_WORD[file.k]} from ${who}${fact ? `, ${fact}` : ''}. Open full screen.`);
  b.addEventListener('click', () => onOpen(b));
  wrap.append(b);
  if (note.sending) wrap.append(sendingLine(note));
  return wrap;
}
