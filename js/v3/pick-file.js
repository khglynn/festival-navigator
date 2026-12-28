// Adding a file to a note (2026-12-18): the + beside every note field, and the
// strip above the field that says what you've added. One per field, kept apart
// from the DOM a repaint rebuilds, so a friend's sync never drops a photo
// you're about to send.
//
// Nothing here dead-ends (Kevin: "I don't want the users hitting random misc
// blocks"). A file that can't go in a note turns the strip into one quiet line
// about why and the way that works: a shared link, pasted in the same field.
// The phone does the shrinking and the stripping (attach.js, loaded the first
// time anyone adds something).
import { ACCEPT, MAX_BYTES } from './file-rules.js';
import { mark, FILE_WORD, fileFact } from './media.js';
import { track } from '../errlog.js';
import { inSample } from '../sample-crew.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const mb = (n) => `${n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1024 ** 2))} MB`}`;

// The phone in the hand decides which app's words to use.
const ua = () => (typeof navigator !== 'undefined' ? navigator.userAgent : '');
const onApple = () => /iPhone|iPad|Macintosh/.test(ua());

// why → { title, body }: what happened, and what works.
export function insteadOf({ why, size, kind }) {
  const album = onApple()
    ? 'In Photos, select it, tap Share, then Copy iCloud Link, and paste it here.'
    : 'In Google Photos, tap Share, then Create link, and paste it here.';
  if (why === 'big') {
    const what = kind === 'video' ? 'That video' : kind === 'pdf' ? 'That PDF' : 'That photo';
    return {
      title: `${what} is ${mb(size)}, and notes hold up to ${MAX_BYTES / 1024 ** 2}`,
      body: kind === 'pdf' ? 'Share a link to it from Drive, iCloud or Dropbox, and paste it here.' : album,
    };
  }
  // ('kind' with a video is a WebM: a clip, but not one every phone plays.)
  if (kind !== 'other') {
    const what = kind === 'video' ? 'That video' : kind === 'pdf' ? 'That PDF' : 'That photo';
    return {
      title: why === 'kind' ? `${what} won’t play on every phone` : `${what} won’t open on this device`,
      body: kind === 'pdf' ? 'If it has a password, save a copy without one. Or paste a link to it here.' : album,
    };
  }
  return {
    title: 'Notes take photos, videos and PDFs',
    body: 'For anything else, share a link from Drive, iCloud or Dropbox and paste it here.',
  };
}

// opts: { onChange() — something Save depends on moved, onInstead() — put the
// caret in the field for the paste }
export function filePicker({ onChange, onInstead }) {
  const strip = el('div', 'f-strip');
  strip.hidden = true;
  strip.setAttribute('role', 'status');
  const button = el('button', 'f-add');
  button.type = 'button';
  button.setAttribute('aria-label', 'Add a photo, video or PDF');
  button.append(mark('add', 20));
  // The input lives in the button's own markup but is never seen or focused.
  const input = el('input');
  input.type = 'file';
  input.accept = ACCEPT;
  input.hidden = true;
  input.tabIndex = -1;
  button.addEventListener('click', () => input.click());
  input.addEventListener('change', () => { const f = input.files && input.files[0]; input.value = ''; if (f) take(f); });

  let made = null;      // attach.js's answer, once it's ready to send
  let working = null;   // the AbortController of the one being made ready
  let shown = null;     // an object URL the strip is using
  const clear = () => {
    if (working) { working.abort(); working = null; }
    made = null;
    strip.hidden = true;
    strip.textContent = '';
    strip.classList.remove('instead');
    if (shown) { URL.revokeObjectURL(shown); shown = null; }
  };
  const away = () => {
    const x = el('button', 'f-x', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', 'Remove');
    x.addEventListener('click', () => { clear(); onChange(); button.focus(); });
    return x;
  };
  const say = (face, title, body) => {
    strip.textContent = '';
    const words = el('div', 'f-words');
    words.append(el('div', 'f-title', title));
    if (body) words.append(el('div', 'f-body', body));
    if (face) strip.append(face);
    strip.append(words, away());
    strip.hidden = false;
  };
  const face = (kind, url) => {
    const f = el('span', `f-face k-${kind}`);
    f.append(mark(kind === 'gif' ? 'photo' : kind, 22));
    if (url) { const i = el('img'); i.alt = ''; i.src = url; f.append(i); }
    return f;
  };

  async function take(file) {
    clear();
    const mine = new AbortController();
    working = mine;
    const guess = /^video\//.test(file.type) ? 'video' : /pdf/.test(file.type) ? 'pdf' : 'photo';
    say(face(guess), 'Getting it ready…');
    onChange();
    let res;
    try {
      const { prepare } = await import('./attach.js');
      res = await prepare(file, { signal: mine.signal });
    } catch { res = { ok: false, why: 'unreadable', size: file.size, kind: guess }; }
    if (working !== mine) return; // taken back, or another was picked
    working = null;
    if (!res.ok) {
      const { title, body } = insteadOf(res);
      strip.classList.add('instead');
      say(face('link'), title, body);
      track('file_add', { kind: res.kind, result: res.why });
      onChange();
      onInstead();
      return;
    }
    made = res;
    const { meta } = res;
    const pic = res.preview || (meta.k === 'photo' ? res.blob : null);
    if (pic) shown = URL.createObjectURL(pic);
    // A photo was shrunk to send, so its size says nothing; a clip's is the wait.
    const facts = [fileFact(meta), /^(pdf|video)$/.test(meta.k) && meta.n > 1024 ** 2 ? mb(meta.n) : '',
      /^(photo|video)$/.test(meta.k) ? 'Location removed' : ''];
    say(face(meta.k, shown), meta.name || FILE_WORD[meta.k], facts.filter(Boolean).join(' · '));
    track('file_add', { kind: meta.k, result: 'ok' });
    onChange();
  }

  return {
    strip, button, input, take, clear,
    get made() { return made; },
    get busy() { return !!working; },
    get open() { return !strip.hidden; },
    // What a paste or a drop carries, if it carries a file. A copied web page
    // brings a picture of itself along with its words: words win. The sample
    // crew keeps words alone (v3.css takes its + away).
    from(data) {
      if (!data || inSample() || (data.types && [...data.types].includes('text/plain'))) return false;
      const f = data.files && data.files[0];
      if (f) take(f);
      return !!f;
    },
  };
}
