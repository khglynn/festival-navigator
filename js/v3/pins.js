// Pins on the wall (2026-12-18, Kevin: "if it's a pinned note then it shows up
// with a little text preview above that day or at the top of the screen"). A
// pin follows its note and nothing rolls up: a festival note's stands at the
// top of the day the wall opens on, a day's or a section's under the head that
// opens it. An
// artist's has no place on the wall; it leads that artist's notes.
//
// A tile is the note's first words, with its picture when it has one. A tap on
// a picture opens the picture; on words, the thread at that note.
import * as state from '../state.js';
import * as model from './model.js';
import { plainWords, splitLinks } from './links.js';
import { mark, picture, fileFact, FILE_WORD } from './media.js';

const TITLE_MAX = 60; // a lone tile has the row to itself; CSS does the rest

// A note in a line: its words, else its file's name for itself.
export function noteLine(note) {
  const words = plainWords(note.text);
  if (words) return words;
  const f = note.file;
  if (!f) return '';
  return f.k === 'pdf' && f.name ? f.name : FILE_WORD[f.k];
}
// A tile's title is the note's first line or sentence: "Map. Meet at the big
// tree" is a tile that says Map.
export function pinTitle(note) {
  // (No lookbehind: a regex Safari before 16.4 can't parse takes the module down.)
  const first = (String(note.text || '').trim().match(/^.*?[.!?](?=\s|$)|^.+/) || [''])[0];
  const line = plainWords(first).replace(/[.:]$/, '') || noteLine(note);
  return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1).trimEnd()}…` : line;
}
function kindOf(note) {
  if (note.file) return note.file.k === 'gif' ? 'photo' : note.file.k;
  return splitLinks(note.text).some((p) => p.href) ? 'link' : 'words';
}
const KIND_WORD = { photo: 'photo', pdf: 'PDF', video: 'video', link: 'link', words: 'note' };

function tile(note, ctx, { scope, target, onThread }) {
  const kind = kindOf(note);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'pin-tile';
  b.dataset.pin = note.id;
  const face = document.createElement('span');
  face.className = `pin-face k-${kind}`;
  face.append(mark(kind, 20));
  const pic = note.file && picture(note.file);
  if (pic) face.append(pic);
  if (kind === 'video') face.append(mark('video', 14));
  const words = document.createElement('span');
  words.className = 'pin-words';
  const title = document.createElement('span');
  title.className = 'pin-title';
  title.textContent = pinTitle(note);
  const sub = document.createElement('span');
  sub.className = 'pin-sub';
  const who = note.author === ctx.meName ? 'you' : note.author;
  const fact = note.file ? fileFact(note.file) : '';
  sub.textContent = [KIND_WORD[kind], fact, who].filter(Boolean).join(' · ');
  words.append(title, sub);
  b.append(face, words);
  b.setAttribute('aria-label', `Pinned ${KIND_WORD[kind]} from ${who}: ${title.textContent}`);
  b.addEventListener('click', () => {
    if (note.file && ctx.onOpenFile) ctx.onOpenFile({ note, scope, target, from: face });
    else onThread(note.id);
  });
  return b;
}

// One place's pins, or null. `count` (with its words) is the door to the whole
// conversation, for where no whisper under the row already is one.
export function pinsRow(notes, ctx, { scope, target, onThread, count = null }) {
  if (!notes.length) return null;
  const row = document.createElement('div');
  row.className = `pins${notes.length === 1 ? ' one' : ''}`;
  row.dataset.pins = target || scope;
  for (const note of notes) row.append(tile(note, ctx, { scope, target, onThread }));
  if (count) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'pin-more';
    more.textContent = `${count} note${count === 1 ? '' : 's'} ›`;
    more.addEventListener('click', () => onThread(null));
    row.append(more);
  }
  return row;
}

// The festival's own (wall.js placeFestPins says where).
export function festPins(ctx) {
  if (!ctx.onOpenFestNotes) return null;
  const doc = state.crewDoc;
  return pinsRow(model.pinnedNotes(doc, ctx.fid, 'fest', null), ctx, {
    scope: 'fest', target: null, count: model.noteCount(doc, ctx.fid, 'fest', null),
    onThread: (at) => ctx.onOpenFestNotes(at ? { at } : {}),
  });
}
