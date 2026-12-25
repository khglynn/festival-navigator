// Somebody reported a note or a photo (js/v3/report.js, 2026-12-24).
//
//   POST /api/report   X-Crew-Token: <crew token>
//        {fid, scope: 'fest'|'day'|'artist', target, noteId, why}
//     -> 200 {sent: true}   Kevin has it, in Slack
//
// It reads the note from the crew itself, so what reaches Kevin is what was
// posted, and a report about a note that isn't there goes nowhere. It writes
// nothing: no table, nothing in the crew, and nobody in the crew can tell.
// Anything but {sent: true} and the app offers the same report as an email.
//
// The crew's link is the key to the crew, so the message carries `ref`
// instead: the first 12 letters of the token's SHA-256. To find that crew:
//   SELECT doc->'meta'->>'name' FROM crews
//   WHERE left(encode(sha256(token::bytea), 'hex'), 12) = '<ref>';
import crypto from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { rateLimited, crossSite } from './_lib/guard.mjs';
import { TOKEN_RE } from './_lib/crew-shared.mjs';
import { slackNotify } from './_lib/gemini-spend.mjs';

// The words js/v3/report.js offers, as they read in a sentence.
export const WHYS = { hateful: 'hateful or a threat', sexual: 'sexual', private: 'sharing something private', other: 'something else' };
const FILES = { photo: 'a photo', gif: 'a GIF', pdf: 'a PDF', video: 'a video' };
const SCOPES = new Set(['fest', 'day', 'artist']);

const own = (o, k) => (o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
const said = (v) => typeof v === 'string' && v.length > 0 && v.length <= 200;
// Slack's own three (api/access.js escapes the same ones).
const slackText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// A crew link pasted in the note itself is a key too: its secret half goes, as
// it does from the email (js/v3/report.js withoutKeys).
const withoutKeys = (text, token) => String(text).split(token).join('…')
  .replace(/([#&?]|\b)((?:g|p|sp)=)[A-Za-z0-9_%-]{10,}/gi, '$1$2…');

// …and one with no `#g=` in front of it, or inside a percent-encoded link, so
// any run of characters long enough to be a key goes (crew-shared.mjs TOKEN_RE:
// 20 and up). From the note's own words only: a festival's id can be that long,
// and the last line's note id is how Kevin finds it.
const withoutCodes = (text) => String(text).replace(/[A-Za-z0-9_-]{20,}/g, '…');

export function noteIn(doc, { fid, scope, target, noteId }) {
  const notes = own(own(own(own(doc, 'festivals'), fid), 'notes'), scope);
  const note = own(scope === 'fest' ? notes : own(notes, target), noteId);
  return note && note.deleted !== true ? note : null;
}

export function messageFor(doc, asked, note, token) {
  const ref = crypto.createHash('sha256').update(token).digest('hex').slice(0, 12);
  const where = [asked.fid, asked.scope === 'fest' ? '' : asked.target].filter(Boolean).join(', ');
  const file = note.file && FILES[note.file.k];
  return [
    `Somebody reported a note as ${WHYS[asked.why]}.`,
    `${note.author} wrote it on ${where}, in the crew "${(doc.meta || {}).name || 'no name'}".`,
    note.text ? `It says: ${withoutCodes(note.text)}` : '',
    file ? `It has ${file}.` : '',
    `Crew ref ${ref}, note ${asked.noteId}.`,
  ].filter(Boolean).map((line) => slackText(withoutKeys(line, token))).join('\n');
}

export default async function handler(req, res, deps = {}) {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (crossSite(req)) return res.status(403).json({ error: 'Cross-origin requests are not allowed' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (rateLimited(req, 'report', 20, 60 * 60 * 1000)) return res.status(429).json({ error: 'Too many reports from here. Email ping@kevinhg.com' });

  const token = (req.headers['x-crew-token'] || '').toString();
  if (!TOKEN_RE.test(token)) return res.status(401).json({ error: 'Open your crew’s link first' });
  const { fid, scope, target = null, noteId, why } = req.body || {};
  const asked = { fid, scope, target, noteId, why };
  if (!said(fid) || !said(noteId) || !SCOPES.has(scope) || !(typeof why === 'string' && Object.hasOwn(WHYS, why)) || (scope !== 'fest' && !said(target))) {
    return res.status(400).json({ error: 'That report is missing something' });
  }
  if (!process.env.DATABASE_URL) return res.status(500).json({ error: 'Store not configured (DATABASE_URL missing)' });
  const sql = deps.sql || neon(process.env.DATABASE_URL);
  try {
    const rows = await sql`SELECT doc FROM crews WHERE token = ${token}`;
    if (!rows.length) return res.status(401).json({ error: 'Open your crew’s link first' });
    const note = noteIn(rows[0].doc, asked);
    if (!note) return res.status(404).json({ error: 'That note isn’t there any more' });
    const sent = await (deps.notify || slackNotify)(messageFor(rows[0].doc, asked, note, token));
    return sent ? res.status(200).json({ sent: true }) : res.status(502).json({ error: 'It couldn’t be sent just now' });
  } catch (error) {
    console.error('report API error:', error && error.message);
    return res.status(502).json({ error: 'It couldn’t be sent just now' });
  }
}
