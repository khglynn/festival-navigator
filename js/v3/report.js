// Report a note or a photo to Kevin (2026-12-24). Apple asks any app where
// people post to each other for a way to report, an answer to it, and a way to
// block (guideline 1.2); hidden.js is the block.
//
// It opens in place, under the note, the way Edit does. The server looks the
// note up in the crew itself (api/report.js), so what reaches Kevin is what was
// posted and not what this phone says was. When the server can't take it, the
// same report goes as an email the person sends themselves, so there is always
// a way through, signal or none.
import * as state from '../state.js';
import { FESTIVAL_INDEX } from '../festivals.js';
import { festLabelFor } from './model.js';
import { FILE_WORD } from './media.js';
import { appSettings } from './settings.js';
import { timeoutSignal } from '../util.js';

export const REPORT_EMAIL = 'ping@kevinhg.com'; // the one support.html and Lift give
// The same four words api/report.js takes (tests/report-api.test.mjs).
export const WHYS = [
  ['hateful', 'It’s hateful or a threat'],
  ['sexual', 'It’s sexual'],
  ['private', 'It shares something private'],
  ['other', 'Something else'],
];

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

export async function sendReport({ fid, scope, target, note, why }, { fetchImpl = (...a) => fetch(...a) } = {}) {
  if (appSettings().stayOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) return false;
  try {
    const res = await fetchImpl('/api/report', {
      method: 'POST',
      // The crew token rides a header, never the URL (platform logs keep URLs).
      headers: { 'Content-Type': 'application/json', 'X-Crew-Token': state.getCrewToken() },
      body: JSON.stringify({ fid, scope, target, noteId: note.id, why }),
      cache: 'no-store',
      signal: timeoutSignal(10000),
    });
    return res.ok && (await res.json()).sent === true;
  } catch { return false; }
}

// A crew link pasted in a note is the key to a crew, and a report is no place
// for one: its secret half goes (api/report.js does the same).
export const withoutKeys = (text, token = state.getCrewToken()) => {
  const s = token ? String(text).split(token).join('…') : String(text);
  return s.replace(/([#&?]|\b)((?:g|p|sp)=)[A-Za-z0-9_%-]{10,}/gi, '$1$2…');
};

// A note can carry a key with no `#g=` in front of it, or a link that was
// percent-encoded, so any run of characters long enough to be one goes. The
// note's own words only: a festival's id can be that long, and a note's is.
export const withoutCodes = (text) => String(text).replace(/[A-Za-z0-9_-]{20,}/g, '…');

// The same report as an email, everything in it already. Never the crew's link:
// Kevin can find the crew from the names.
export function reportMail({ fid, scope, target, note, why }) {
  const fest = festLabelFor(fid, FESTIVAL_INDEX);
  const lines = [
    `What’s wrong: ${(WHYS.find(([k]) => k === why) || WHYS[3])[1]}`,
    `Who wrote it: ${note.author}, ${new Date(note.ts).toLocaleString()}`,
    note.text ? `What it says: ${withoutCodes(note.text)}` : '',
    note.file ? `Attached: ${FILE_WORD[note.file.k]}` : '',
    `Where: ${[fest.name, fest.year].filter(Boolean).join(' ')}${scope === 'fest' ? '' : `, ${target}`}, in the crew “${state.crewName()}”`,
    `Note: ${note.id}`,
  ].filter(Boolean);
  return `mailto:${REPORT_EMAIL}?subject=${encodeURIComponent('Report from Festival Navigator')}&body=${encodeURIComponent(withoutKeys(lines.join('\n')))}`;
}

// The panel under a note. `open` is the sheet's own { id, why, st }, kept
// outside the DOM so a crew-mate's sync can redraw the thread around it.
//   ask → sending → sent, or failed (the email)
export function reportPanel(where, open, { onChange, onClose, onHide, onUnsent }) {
  const { note } = where;
  const box = el('div', 'n-report');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', `Report ${note.author}’s note`);
  const quiet = (word, fn) => { const b = el('button', 'note-action', word); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const hide = el('button', 'btn-ghost', `Hide ${note.author}’s notes and photos`);
  hide.type = 'button';
  hide.addEventListener('click', onHide);
  const line = (text) => { const p = el('p', 'n-report-line', text); p.setAttribute('role', 'status'); return p; };

  if (open.st === 'sent') {
    box.append(line('Sent to Kevin. He reads every one, and nobody in the crew is told.'));
  } else if (open.st === 'failed') {
    const mail = el('a', 'btn-tonal', 'Email it to Kevin');
    mail.href = reportMail({ ...where, why: open.why });
    box.append(line('It couldn’t send from here. An email gets to Kevin the same, and it’s already written.'), mail);
  } else {
    const send = el('button', 'btn-tonal', open.st === 'sending' ? 'Sending…' : 'Send to Kevin');
    send.type = 'button';
    const q = el('p', 'n-report-q', 'What’s wrong with it?');
    const group = el('div', 'n-report-whys');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', 'What’s wrong with it?');
    for (const [key, words] of WHYS) {
      const b = el('button', `seg${open.why === key ? ' active' : ''}`, words);
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(open.why === key));
      // In place, not a redraw: whoever got here by keyboard or VoiceOver stays on it.
      b.addEventListener('click', () => {
        open.why = key;
        for (const one of group.children) {
          one.classList.toggle('active', one === b);
          one.setAttribute('aria-checked', String(one === b));
        }
        send.disabled = open.st === 'sending';
      });
      group.append(b);
    }
    send.disabled = !open.why || open.st === 'sending';
    send.addEventListener('click', async () => {
      open.st = 'sending';
      onChange();
      const sent = await sendReport({ ...where, why: open.why });
      open.st = sent ? 'sent' : 'failed';
      onChange();
      if (!sent) onUnsent();
    });
    box.append(q, group, line('Kevin, who makes this app, sees the note, who wrote it and your crew’s name. Nobody in the crew is told.'), send);
  }
  box.append(hide, quiet(open.st === 'sent' ? 'Done' : 'Cancel', onClose));
  return box;
}
