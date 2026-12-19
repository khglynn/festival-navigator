// The files in notes, as this phone holds them (2026-12-18). Three jobs:
//   1. The way out. A note with a file is kept here first, words and bytes,
//      and goes to the crew only once its file has landed in storage — so no
//      friend ever opens a note whose picture isn't there, and a photo added
//      in a field waits for signal instead of failing. It survives a reload.
//   2. The way in. A file is fetched once, with a link the server signs for
//      this crew (api/file.js), and kept: storage has no public address, so
//      nothing here is ever a URL that could be passed on.
//   3. The map in a field. Pinned photos and PDFs are fetched ahead.
//
// Everything lives in IndexedDB, apart from the service worker's caches (its
// activate clears those), as ArrayBuffers: WebKit has lost the bytes behind a
// Blob read back from IndexedDB. Where the database is refused (a private
// window), the same code runs from memory and a reload forgets.
import * as state from '../state.js';
import { stayingOffline } from '../sync.js';
import { timeoutSignal } from '../util.js';

const DB = 'fn_files_v1';
const ASK_MS = 20000;          // the server's signed links: one small answer
const STALL_MS = 45000;        // an upload or download that moves nothing this long has lost its signal
const RETRY_MS = 30000;        // while something waits and the page is open
const KEEP_BYTES = 200 * 1024 * 1024; // what this phone keeps of other people's files
const AHEAD_BYTES = 12 * 1024 * 1024; // a pinned file bigger than this waits to be opened
const LINK_SLACK_MS = 5 * 60 * 1000;  // a signed link is asked for again this long before it ends

const online = () => !stayingOffline() && (typeof navigator === 'undefined' || navigator.onLine !== false);

// ---- the database, or memory ------------------------------------------------------
let dbp = null;
const memory = { queue: new Map(), files: new Map() };
function openDb() {
  if (!dbp) {
    dbp = new Promise((resolve) => {
      try {
        const req = window.indexedDB.open(DB, 1);
        req.onupgradeneeded = () => { req.result.createObjectStore('queue'); req.result.createObjectStore('files'); };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch { resolve(null); }
    });
  }
  return dbp;
}
async function tx(store, mode, run) {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve, reject) => {
    let out;
    const t = db.transaction(store, mode);
    const req = run(t.objectStore(store));
    if (req) req.onsuccess = () => { out = req.result; };
    t.oncomplete = () => resolve(out);
    t.onerror = t.onabort = () => reject(t.error || new Error('storage'));
  });
}
async function put(store, key, value) {
  memory[store].set(key, value);
  try { if (await openDb()) { await tx(store, 'readwrite', (s) => s.put(value, key)); memory[store].delete(key); return true; } } catch { /* full or refused: memory holds it */ }
  return false;
}
async function get(store, key) {
  if (memory[store].has(key)) return memory[store].get(key);
  try { return await tx(store, 'readonly', (s) => s.get(key)); } catch { return undefined; }
}
async function del(store, key) {
  memory[store].delete(key);
  try { await tx(store, 'readwrite', (s) => s.delete(key)); } catch { /* it goes with the next trim */ }
}
async function all(store) {
  let rows = [];
  try { rows = (await tx(store, 'readonly', (s) => s.getAll())) || []; } catch { rows = []; }
  return [...rows, ...memory[store].values()];
}
// What the kept files weigh, without holding them: a cursor reads one at a
// time and keeps only its size, where getAll would pull every byte this phone
// keeps (up to KEEP_BYTES) into memory at once, after every download.
async function kept() {
  const out = [];
  const note = (key, r) => { if (r && r.buf) out.push({ key, token: r.token, n: r.buf.byteLength, used: r.used || 0 }); };
  try {
    await tx('files', 'readonly', (s) => {
      const req = s.openCursor();
      req.onsuccess = () => { const c = req.result; if (c) { note(c.key, c.value); c.continue(); } };
    });
  } catch { /* refused: memory's are below */ }
  for (const [key, r] of memory.files) note(key, r);
  return out;
}

// ---- object URLs, one per file this page has shown ----------------------------------
const TYPES = { photo: 'image/jpeg', gif: 'image/gif', pdf: 'application/pdf', video: 'video/mp4' };
const fileKey = (id, which) => `${id}:${which}`; // which: 'p' the preview, 'f' the file
const urls = new Map();
function urlFor(key, blob) {
  if (!urls.has(key)) urls.set(key, URL.createObjectURL(blob));
  return urls.get(key);
}
// What can be drawn this instant, with no wait and so no flicker on a repaint.
export function readyUrl(file, which = 'p') { return urls.get(fileKey(file.id, which)) || null; }
// A full-size file is let go when its view closes; previews stay for the page.
export function releaseFull(file) {
  const key = fileKey(file.id, 'f');
  if (urls.has(key)) { URL.revokeObjectURL(urls.get(key)); urls.delete(key); }
}

// ---- asking the server ----------------------------------------------------------------
class Refused extends Error { constructor(code, status) { super(code || String(status)); this.code = code; this.status = status; } }
async function ask(token, body) {
  const res = await fetch('/api/file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Crew-Token': token },
    body: JSON.stringify(body),
    signal: timeoutSignal(ASK_MS),
  });
  let json = null;
  try { json = await res.json(); } catch { /* a platform page */ }
  if (res.ok && json) return json;
  // A 5xx, a 429 and a body that isn't ours are the road, not an answer.
  if (json && json.code) throw new Refused(json.code, res.status);
  if (res.status === 404 && json) throw new Refused('gone', 404);
  throw new Error(`file ${res.status}`);
}

// Signed links, asked for in one go for everything a paint needs.
const links = new Map(); // `${token}|${id}` -> { url, preview, until }
let batch = null;
function linksFor(token, file) {
  const key = `${token}|${file.id}`;
  const hit = links.get(key);
  if (hit && hit.until - LINK_SLACK_MS > Date.now()) return Promise.resolve(hit);
  if (!batch || batch.token !== token || batch.files.size >= 60) {
    const b = { token, files: new Map() };
    b.done = new Promise((r) => { setTimeout(r, 20); }).then(() => {
      if (batch === b) batch = null;
      return ask(token, { op: 'get', files: [...b.files.values()] });
    }).then((answer) => {
      for (const [id, l] of Object.entries(answer.urls || {})) links.set(`${token}|${id}`, { ...l, until: Number(answer.until) || 0 });
    });
    batch = b;
  }
  batch.files.set(file.id, { id: file.id, k: file.k });
  return batch.done.then(() => {
    const l = links.get(key);
    if (!l) throw new Error('no link');
    return l;
  });
}
// A video plays from its link as it arrives; nothing that size is kept.
export async function streamUrl(file) {
  const ready = readyUrl(file, 'f');
  if (ready) return ready;
  const waiting = [...entries.values()].find((e) => e.note.file.id === file.id);
  const held = await get('files', fileKey(file.id, 'f')) || waiting;
  if (held && held.buf) return urlFor(fileKey(file.id, 'f'), new Blob([held.buf], { type: TYPES[file.k] }));
  if (!online()) throw new Error('offline');
  return (await linksFor(state.getCrewToken(), file)).url;
}

// ---- the way in --------------------------------------------------------------------------
const loading = new Map();
// One file or its preview, as an object URL: from this page, this phone, or
// the network, in that order. Rejects when it can't be had now.
export function load(file, which = 'p') {
  const key = fileKey(file.id, which);
  if (urls.has(key)) return Promise.resolve(urls.get(key));
  if (!loading.has(key)) loading.set(key, fetchFile(file, which, key).finally(() => loading.delete(key)));
  return loading.get(key);
}
async function fetchFile(file, which, key) {
  const type = which === 'p' ? 'image/jpeg' : TYPES[file.k];
  const held = await get('files', key);
  if (held) {
    if (Date.now() - held.used > 86400000) put('files', key, { ...held, used: Date.now() });
    return urlFor(key, new Blob([held.buf], { type }));
  }
  // One of your own, still on its way out: it's all here already.
  const mine = [...entries.values()].find((e) => e.note.file.id === file.id);
  const bytes = mine && (which === 'p' ? mine.preview : mine.buf);
  if (bytes) return urlFor(key, new Blob([bytes], { type }));
  if (!online()) throw new Error('offline');
  const token = state.getCrewToken();
  const buf = await download(token, file, which);
  // Kept only if this page is still in the crew that asked: forgetting a crew
  // takes its files off the phone, and a late answer must not bring one back.
  if (state.getCrewToken() === token) { await put('files', key, { key, token, buf, used: Date.now() }); trim(); }
  return urlFor(key, new Blob([buf], { type }));
}
async function download(token, file, which) {
  for (let go = 0; ; go++) {
    const l = await linksFor(token, file);
    const ctrl = new AbortController();
    let timer = setTimeout(() => ctrl.abort(), STALL_MS);
    try {
      const res = await fetch(which === 'p' ? l.preview : l.url, { signal: ctrl.signal });
      if (res.ok) {
        if (!res.body || !res.body.getReader) return await res.arrayBuffer();
        const reader = res.body.getReader();
        const parts = [];
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value);
          clearTimeout(timer);
          timer = setTimeout(() => ctrl.abort(), STALL_MS);
        }
        return await new Blob(parts).arrayBuffer();
      }
      links.delete(`${token}|${file.id}`); // a link past its time: one fresh one
      if (go) throw new Error(`file ${res.status}`);
    } finally { clearTimeout(timer); }
  }
}
// The oldest looked-at go first once this phone holds too much.
let trimming = false;
async function trim() {
  if (trimming) return;
  trimming = true;
  try {
    const rows = (await kept()).sort((a, b) => b.used - a.used);
    let sum = 0;
    for (const r of rows) { sum += r.n; if (sum > KEEP_BYTES) await del('files', r.key); }
  } finally { trimming = false; }
}
// Everything pinned, ahead of time, so it opens with no signal. Quietly, one
// at a time, and never on a phone asking to save data.
let ahead = Promise.resolve();
export function fetchAhead(files) {
  const c = typeof navigator !== 'undefined' && navigator.connection;
  if (!online() || (c && c.saveData)) return ahead;
  ahead = ahead.then(async () => {
    for (const f of files) {
      for (const which of ['p', 'f']) {
        if ((which === 'p' ? !f.pn : f.k === 'video' || f.n > AHEAD_BYTES)) continue;
        const key = fileKey(f.id, which);
        try {
          if (urls.has(key) || (await get('files', key))) continue;
          await load(f, which);
          if (which === 'f') releaseFull(f);
        } catch { if (!online()) return; }
      }
    }
    if (files.some((f) => f.k === 'pdf' && (f.pages || 1) > 1 && f.n <= AHEAD_BYTES)) {
      try { await (await import('./attach.js')).pdfLibraryAhead(); } catch { /* the next boot tries again */ }
    }
  });
  return ahead;
}
// A crew forgotten on this phone takes its files with it.
export async function forgetFiles(token) {
  for (const [id, e] of [...entries]) if (e.token === token) { entries.delete(id); await del('queue', id); }
  for (const r of await kept()) if (r.token === token) await del('files', r.key);
}

// ---- the way out --------------------------------------------------------------------------
// entry: { id (the note's), token, fid, scope, target, note, pin, buf, preview }
// and, in memory only, `st`: 'waiting' | 'sending' | 'failed', with `pct` and
// `why` (the server's code).
const entries = new Map();
let onChange = () => {};
let onLanded = () => {};
let timer = null;

export function initOutbox(opts) {
  onChange = opts.onChange;   // something a note shows has moved
  onLanded = opts.onLanded;   // (entry) the file is up: the note may go
  window.addEventListener('online', flush);
  window.addEventListener('fn:synced', flush);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) flush(); });
  return all('queue').then((rows) => {
    for (const e of rows) if (e && e.id && !entries.has(e.id)) entries.set(e.id, { ...e, st: 'waiting' });
    if (entries.size) { onChange(); flush(); }
  });
}

export function newFileId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').slice(0, 22);
}

// `made` is attach.js's answer; the note is whole but for its file.
export async function send({ noteId, fid, scope, target, note, pin, made }) {
  const file = { id: newFileId(), ...made.meta };
  const e = { id: noteId, token: state.getCrewToken(), fid, scope, target, pin: !!pin, note: { ...note, file } };
  // Shown at once, from what is already in hand.
  urlFor(fileKey(file.id, 'p'), made.preview || made.blob);
  entries.set(noteId, { ...e, blob: made.blob, st: online() ? 'sending' : 'waiting', pct: 0 });
  const live = entries.get(noteId);
  live.buf = await made.blob.arrayBuffer();
  live.preview = made.preview ? await made.preview.arrayBuffer() : null;
  delete live.blob;
  await put('queue', noteId, { ...e, buf: live.buf, preview: live.preview });
  flush();
}

// The notes of one conversation that are still on their way, in the shape a
// thread draws, each with `sending: { st, pct, why }`.
export function waitingNotes(fid, scope, target) {
  const token = state.getCrewToken();
  const out = [];
  for (const e of entries.values()) {
    if (e.token !== token || e.fid !== fid || e.scope !== scope || (e.target || null) !== (target || null)) continue;
    out.push({ id: e.id, ...e.note, sending: { st: e.st, pct: e.pct || 0, why: e.why || null, pin: e.pin } });
  }
  return out;
}
// The targets of one scope with a note still on its way: All notes lists what
// the crew has, and a waiting first note isn't in the crew yet.
export function waitingTargets(fid, scope) {
  const token = state.getCrewToken();
  const out = new Set();
  for (const e of entries.values()) if (e.token === token && e.fid === fid && e.scope === scope) out.add(e.target || null);
  return out;
}
export function retry(id) { const e = entries.get(id); if (e) { e.st = 'waiting'; e.why = null; onChange(); flush(); } }
export async function drop(id) {
  const e = entries.get(id);
  if (!e) return;
  entries.delete(id);
  if (e.xhr) e.xhr.abort();
  await del('queue', id);
  onChange();
}

// One at a time, oldest first: two 40 MB clips side by side on one bar is how
// neither arrives. A second tab stands back (navigator.locks).
let flushing = false;
export function flush() {
  clearTimeout(timer);
  if (flushing || !entries.size) return;
  const run = async () => {
    flushing = true;
    try {
      for (const e of [...entries.values()]) {
        if (e.st === 'failed' || e.token !== state.getCrewToken() || !e.buf) continue;
        if (!online() || !state.mayWrite()) { if (e.st !== 'waiting') { e.st = 'waiting'; onChange(); } continue; }
        await sendOne(e);
      }
    } finally { flushing = false; }
    if ([...entries.values()].some((e) => e.st === 'waiting')) timer = setTimeout(flush, RETRY_MS);
  };
  const locks = typeof navigator !== 'undefined' && navigator.locks;
  if (locks) locks.request('fn-outbox', { ifAvailable: true }, (l) => { if (l) return run(); timer = setTimeout(flush, RETRY_MS); return null; }).catch(() => {});
  else run();
}

async function sendOne(e) {
  const { file } = e.note;
  const step = (st, pct = 0, why = null) => {
    const said = e.st !== st || e.why !== why;
    e.st = st; e.pct = pct; e.why = why;
    onChange(said ? null : e);
  };
  step('sending');
  try {
    const to = await ask(e.token, { op: 'put', file });
    if (e.preview && to.preview) await upload(e, to.preview, e.preview, 'image/jpeg');
    await upload(e, to.put, e.buf, TYPES[file.k], (pct) => step('sending', pct));
  } catch (err) {
    if (!entries.has(e.id)) return; // dropped while it was going
    // The note is already in the crew: an earlier try landed and this page
    // never heard. Nothing is left to do but let it go.
    if (err.code === 'taken') { await landed(e); return; }
    // Storage itself saying no (not the road): once is a link past its time,
    // twice is an answer. Trying a third time would send 40 MB for nothing.
    if (err.status >= 400 && err.status < 500 && !(err instanceof Refused)) e.nos = (e.nos || 0) + 1;
    if (err instanceof Refused) step('failed', 0, err.code);
    else if (e.nos >= 2) { e.nos = 0; step('failed', 0, 'refused'); } else step('waiting');
    return;
  }
  if (entries.has(e.id)) await landed(e);
}
async function landed(e) {
  // The crew on screen may have changed while the file went up. The file is
  // safe where it is; the note goes when this crew is open again.
  if (state.getCrewToken() !== e.token) { e.st = 'waiting'; return; }
  const { file } = e.note;
  const row = (which, buf) => ({ key: fileKey(file.id, which), token: e.token, buf, used: Date.now() });
  onLanded(e);
  entries.delete(e.id);
  await del('queue', e.id);
  if (e.preview) await put('files', fileKey(file.id, 'p'), row('p', e.preview));
  if (file.k !== 'video') await put('files', fileKey(file.id, 'f'), row('f', e.buf));
  onChange();
}

// XHR, because fetch can't say how much has gone up.
function upload(e, url, buf, type, onPct = null) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    e.xhr = xhr;
    let stall = null;
    const alive = () => { clearTimeout(stall); stall = setTimeout(() => xhr.abort(), STALL_MS); };
    const done = (fn, v) => { clearTimeout(stall); e.xhr = null; fn(v); };
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', type);
    let shown = -1;
    xhr.upload.onprogress = (p) => {
      alive();
      const pct = p.lengthComputable ? Math.min(99, Math.round((p.loaded / p.total) * 100)) : 0;
      if (onPct && pct !== shown) { shown = pct; onPct(pct); }
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? done(resolve) : done(reject, Object.assign(new Error('put'), { status: xhr.status })));
    xhr.onerror = () => done(reject, new Error('put'));
    xhr.onabort = () => done(reject, new Error('put stopped'));
    alive();
    xhr.send(buf);
  });
}

// For tests: a page starts with nothing.
export function resetOutbox() { entries.clear(); memory.queue.clear(); memory.files.clear(); urls.clear(); links.clear(); batch = null; dbp = null; clearTimeout(timer); flushing = false; }
