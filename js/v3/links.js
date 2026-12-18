// Links in notes (2026-12-18). A note is plain text, and a web address in it
// is a door: this splits the words from the addresses and says what each one
// is, in words ("iCloud album") where the address itself says nothing.
// Pure: no DOM, no network. Nothing is ever fetched about a link — asking a
// site for its title would tell it who is reading the crew's notes.
//
// https and http only, with or without the scheme on the few hosts whose
// share buttons copy a bare address, and `www.`. Anything else stays words.

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"“”]+/gi;

// The sentence's own punctuation, not the address's: "see https://x.com/a."
// A closing bracket belongs to the address only when it was opened in it.
function trimTail(s) {
  let out = s;
  for (;;) {
    const last = out[out.length - 1];
    if (/[.,;:!?'’*_]/.test(last)) { out = out.slice(0, -1); continue; }
    if (last === ')' || last === ']') {
      const open = last === ')' ? '(' : '[';
      if (out.split(open).length <= out.split(last).length - 1) { out = out.slice(0, -1); continue; }
    }
    return out;
  }
}

const NAMES = [
  [/^photos\.app\.goo\.gl$|^photos\.google\.com$/, 'Google Photos album'],
  [/^share\.icloud\.com$/, 'iCloud photos', /^\/photos/],
  [/^(?:www\.)?icloud\.com$/, 'iCloud album', /^\/(?:sharedalbum|photos)/],
  [/^(?:www\.)?icloud\.com$/, 'iCloud Drive', /^\/iclouddrive/],
  [/^maps\.app\.goo\.gl$|^maps\.google\.[a-z.]+$/, 'Google Maps'],
  [/^(?:www\.)?google\.[a-z.]+$/, 'Google Maps', /^\/maps/],
  [/^maps\.apple(?:\.com)?$/, 'Apple Maps'],
  [/^drive\.google\.com$/, 'Google Drive'],
  [/^docs\.google\.com$/, 'Google Doc', /^\/document/],
  [/^docs\.google\.com$/, 'Google Sheet', /^\/spreadsheets/],
  [/^(?:www\.)?dropbox\.com$/, 'Dropbox'],
];
const LABEL_MAX = 38;

// What a person reads for an address. The host always comes from the parsed
// URL, so `https://good.com@bad.com/` reads as bad.com, and the query and hash
// are never shown (a crew link's hash is its key).
export function linkLabel(url) {
  for (const [host, name, path] of NAMES) {
    if (host.test(url.hostname) && (!path || path.test(url.pathname))) return name;
  }
  const host = url.hostname.replace(/^www\./, '');
  let path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '');
  try { path = decodeURI(path); } catch { /* shown as it is */ }
  const whole = host + path;
  return whole.length > LABEL_MAX ? `${whole.slice(0, LABEL_MAX - 1)}…` : whole;
}

// text -> [{ text } | { href, label }], in order; the texts join back to every
// word that is not an address.
export function splitLinks(text) {
  const s = String(text || '');
  const out = [];
  let at = 0;
  for (const m of s.matchAll(URL_RE)) {
    const raw = trimTail(m[0]);
    let url = null;
    try { url = new URL(/^https?:/i.test(raw) ? raw : `https://${raw}`); } catch { url = null; }
    if (!url || !/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) continue;
    if (m.index > at) out.push({ text: s.slice(at, m.index) });
    out.push({ href: url.href, label: linkLabel(url) });
    at = m.index + raw.length;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}

// The note on one line, its addresses said as their names: what a whisper, a
// tile and a screen reader say.
export function plainWords(text) {
  return splitLinks(text).map((p) => p.label || p.text).join('').replace(/\s+/g, ' ').trim();
}

// The thread's own words: text nodes and real links, built node by node (the
// gate rule: nothing a person typed is ever parsed as markup).
export function wordsInto(host, text, doc = document) {
  host.textContent = '';
  for (const part of splitLinks(text)) {
    if (!part.href) { host.append(part.text); continue; }
    const a = doc.createElement('a');
    a.className = 'n-link';
    a.href = part.href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = part.label;
    host.append(a);
  }
}
