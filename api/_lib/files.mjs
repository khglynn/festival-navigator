// The files friends put in their notes (2026-12-18): a photo, a GIF, a PDF or
// a short video. The note carries what the file IS (its shape below); the
// bytes live in a private Vercel Blob store and never pass through here. The
// phone talks to the store itself, with links api/file.js signs.
//
// The access rule, and the whole of it: a file's path starts with a hash of
// its crew's token, and every path the server signs is built from the token
// the caller just sent. Another crew's file is not checked for and refused, it
// cannot be named. The hash, not the token, because a path travels in every
// link. (Storage was banned for the crew DOC because its reads lag its writes,
// AGENTS.md; a file is written once under a fresh id, so it has nothing to lag.)
//
// The top half is pure (tests/note-files.test.mjs); the store is at the foot.
import crypto from 'node:crypto';

const MB = 1024 * 1024;
export const FILE_LIMITS = {
  bytes: 50 * MB,         // one number for everything a person picks
  previewBytes: 2 * MB,
  crewFiles: 200,         // a crew's ceiling, counted from its live notes
  crewBytes: 1024 * MB,
  px: 8192,
  name: 80,
  pages: 2000,
  secs: 36000,
  perGet: 60,             // files one `get` may ask about
};

// The extension decides what the store says a file is (it reads the type off
// the path, whatever the upload claims), so nothing can be stored as a page.
const KINDS = {
  photo: { ext: 'jpg', type: 'image/jpeg' },
  gif: { ext: 'gif', type: 'image/gif' },
  pdf: { ext: 'pdf', type: 'application/pdf' },
  video: { ext: 'mp4', type: 'video/mp4' },
};
const FILE_ID_RE = /^[A-Za-z0-9_-]{22}$/;
const validKind = (k) => typeof k === 'string' && Object.hasOwn(KINDS, k);
export const validFileRef = (f) => !!f && typeof f === 'object'
  && typeof f.id === 'string' && FILE_ID_RE.test(f.id) && validKind(f.k);

const whole = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
const SHAPE = {
  id: (v) => typeof v === 'string' && FILE_ID_RE.test(v),
  k: validKind,
  n: (v) => whole(v, 1, Number.MAX_SAFE_INTEGER),
  w: (v) => whole(v, 1, FILE_LIMITS.px),
  h: (v) => whole(v, 1, FILE_LIMITS.px),
  pn: (v) => whole(v, 0, Number.MAX_SAFE_INTEGER),
  name: (v) => typeof v === 'string' && v.length <= FILE_LIMITS.name && !/[\u0000-\u001f\u007f]/.test(v),
  pages: (v) => whole(v, 1, FILE_LIMITS.pages),
  secs: (v) => Number.isFinite(v) && v >= 0 && v <= FILE_LIMITS.secs, // a video's length is rarely whole
};
const REQUIRED = ['id', 'k', 'n', 'w', 'h', 'pn'];

// What is wrong with a note's `file`, or null. Too big has its own code: the
// phone answers that one with a way round it, not a fault.
export function fileProblem(file) {
  if (file === null || typeof file !== 'object' || Array.isArray(file)) return { code: 'bad', error: 'file must be an object' };
  for (const key of REQUIRED) if (!Object.hasOwn(file, key)) return { code: 'bad', error: `file: ${key} is required` };
  for (const [key, v] of Object.entries(file)) {
    if (!Object.hasOwn(SHAPE, key)) return { code: 'bad', error: 'file: unknown key' };
    if (!SHAPE[key](v)) return { code: 'bad', error: `file: bad ${key}` };
  }
  if (file.n > FILE_LIMITS.bytes) return { code: 'big', error: `That file is too big (${FILE_LIMITS.bytes / MB} MB max)` };
  if (file.pn > FILE_LIMITS.previewBytes) return { code: 'big', error: 'That file’s preview is too big' };
  return null;
}

// Where a crew's file lives. They throw rather than build a path out of
// anything unchecked: this string is the wall between two crews.
const crewFolder = (token) => `f/${crypto.createHash('sha256').update(token).digest('hex').slice(0, 32)}`;
export function filePath(token, { id, k }) {
  if (!validFileRef({ id, k })) throw new Error('bad file ref');
  return `${crewFolder(token)}/${id}.${KINDS[k].ext}`;
}
export function previewPath(token, { id, k }) {
  if (!validFileRef({ id, k })) throw new Error('bad file ref');
  return `${crewFolder(token)}/${id}.p.jpg`;
}

// Every note in a crew doc, or in a delta to one, as [noteId, note].
function* eachNote(doc) {
  for (const entry of Object.values(doc?.festivals || {})) {
    const notes = entry?.notes || {};
    yield* Object.entries(notes.fest || {});
    for (const scope of ['artist', 'day']) {
      for (const map of Object.values(notes[scope] || {})) yield* Object.entries(map || {});
    }
  }
}

// The files a crew's notes still show, by id.
export function liveFiles(doc) {
  const out = new Map();
  for (const [, note] of eachNote(doc)) {
    if (note?.file?.id && note.deleted !== true) out.set(note.file.id, note.file);
  }
  return out;
}

export function crewIsFull(live, file) {
  let bytes = file.n + file.pn;
  for (const f of live.values()) bytes += (f.n || 0) + (f.pn || 0);
  return live.size >= FILE_LIMITS.crewFiles || bytes > FILE_LIMITS.crewBytes;
}

// The files a merge just left with no note: `delta` says which notes it
// removed, the merged `doc` says what they held. Never the delta alone, since
// a phone on an older build removes a note without knowing it had a file.
export function orphanedFiles(delta, doc) {
  const removed = new Set();
  for (const [noteId, note] of eachNote(delta)) if (note?.deleted === true) removed.add(noteId);
  if (!removed.size) return [];
  const live = liveFiles(doc);
  const out = new Map();
  for (const [noteId, note] of eachNote(doc)) {
    if (!removed.has(noteId) || note?.deleted !== true || !validFileRef(note.file)) continue;
    if (!live.has(note.file.id)) out.set(note.file.id, note.file);
  }
  return [...out.values()];
}

// ---- the store -----------------------------------------------------------------

const PUT_MS = 60 * 60 * 1000;         // an upload link's life
const GET_MS = 60 * 60 * 1000;         // a reading link's
const READER_MS = 24 * 60 * 60 * 1000; // the key that signs reading links
const ASK_MS = 8000;
const REMOVE_MS = 20000;
const REMOVE_TRIES = 3;
const YEAR_S = 365 * 24 * 60 * 60;

// The SDK retries with waits between (up to ten times), and an abort is only
// noticed at the next try, so the bound is a race against a clock.
function within(ms, promise) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('storage took too long')), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

// Loaded when a file is first touched: api/crew.js imports this module on
// every pick, and the SDK is most of its weight.
const sdk = () => import('@vercel/blob');
// Named, not left to the SDK to find: with a store id in the environment it
// would go looking for Vercel's login token first.
const key = () => process.env.BLOB_READ_WRITE_TOKEN;

async function issue(options) {
  const { issueSignedToken } = await sdk();
  return within(ASK_MS, issueSignedToken({ token: key(), ...options }));
}

// Signing is local; only the key it signs with is a call to the store. This
// one can read the whole store, so it never leaves the server: a link made
// with it opens the one path it names (moved to another path, it is a 403).
let reader = null; // { until, token: a promise }
function readerToken() {
  if (!reader || reader.until - Date.now() < GET_MS + 60 * 1000) {
    const until = Date.now() + READER_MS;
    const mine = { until, token: issue({ pathname: '*', operations: ['get'], validUntil: until }) };
    reader = mine;
    mine.token.catch(() => { if (reader === mine) reader = null; });
  }
  return reader.token;
}

export const blobStore = {
  on: () => !!key(),

  // One path, one type, no more bytes than declared. Overwriting is allowed so
  // an upload whose answer was lost can simply go again; api/file.js signs
  // nothing for an id a live note already shows.
  async putUrl(pathname, k, bytes) {
    const validUntil = Date.now() + PUT_MS;
    const token = await issue({
      pathname, operations: ['put'], validUntil, allowedContentTypes: [KINDS[k].type], maximumSizeInBytes: bytes,
    });
    const { presignUrl } = await sdk();
    const { presignedUrl } = await presignUrl(token, {
      operation: 'put', pathname, access: 'private', validUntil,
      addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: YEAR_S,
    });
    return presignedUrl;
  },

  async getUrls(pathnames) {
    const token = await readerToken();
    const { presignUrl } = await sdk();
    const until = Date.now() + GET_MS;
    const urls = await Promise.all(pathnames.map(async (pathname) => (
      await presignUrl(token, { operation: 'get', pathname, access: 'private', validUntil: until })).presignedUrl));
    return { urls, until };
  },

  // Everything in the store, a thousand at a time: [{pathname, size, uploadedAt}].
  async *each() {
    const { list } = await sdk();
    let cursor;
    do {
      const page = await within(REMOVE_MS, list({ token: key(), cursor, limit: 1000 }));
      yield* page.blobs;
      cursor = page.hasMore ? page.cursor : null;
    } while (cursor);
  },
  // True the first time a mark is left, false ever after: the store refuses a
  // second write of the same path.
  async markOnce(name) {
    const { put } = await sdk();
    try {
      await within(ASK_MS, put(`marks/${name}`, 'sent', { token: key(), access: 'private', addRandomSuffix: false, allowOverwrite: false }));
      return true;
    } catch { return false; }
  },
  async unmark(names) {
    const { del } = await sdk();
    await within(ASK_MS, del(names.map((n) => `marks/${n}`), { token: key() }));
  },

  // Removing what isn't there is fine, so a repeat is harmless.
  async remove(pathnames) {
    const { del } = await sdk();
    await del(pathnames, { token: key() });
  },
};

// What an error log may say about a file: the kind of failure. The message can
// carry a path, and a request's can carry a signed link.
export const errorKind = (error) => (error && error.constructor && error.constructor.name) || 'unknown';

// ---- the whole store's ceiling ---------------------------------------------------
// A crew has its own limit, but anyone can start a crew, and a file uploaded
// and never put in a note is counted by none. So the store has one too: past
// `warn` Kevin hears once, past `stop` nothing new is signed (the app says
// files can't be sent right now; everything already there still opens). At 2
// cents per GB a month, `stop` is about 40 cents a month.
export const STORE_LIMIT = { warn: 10 * 1024 * MB, stop: 20 * 1024 * MB };
const MEASURE_MS = 60 * 60 * 1000;

// Measured behind the answer, at most once an hour on each server instance: a
// person adding a photo never waits for it, and an instance that hasn't
// measured yet says yes.
//
// Each heads-up is a mark in the store, so one instance sends it however many
// are measuring. A send that fails hands its mark back, so the next measure
// tries again, and a mark goes once the store is back under its line (swept),
// so filling up a second time is heard a second time. The marks show up in the
// store's own listing, so a quiet hour costs no extra call.
export function storeCeiling(store = blobStore, { limit = STORE_LIMIT, notify = null } = {}) {
  let at = 0;
  let full = false;
  async function measure() {
    let bytes = 0;
    const marks = new Set();
    for await (const b of store.each()) {
      if (b.pathname && b.pathname.startsWith('marks/')) marks.add(b.pathname.slice(6));
      bytes += b.size;
      if (bytes >= limit.stop) break;
    }
    full = bytes >= limit.stop;
    const over = [...marks].filter((m) => (m === 'warned' && bytes < limit.warn) || (m === 'stopped' && !full));
    if (over.length) await store.unmark(over);
    const mark = full ? 'stopped' : 'warned';
    if (!notify && !process.env.SLACK_WEBHOOK_URL) return; // nowhere to tell, so no mark to hand back each hour
    if (bytes < limit.warn || !(await store.markOnce(mark))) return;
    const gb = (n) => Math.round(n / (1024 * MB));
    let sent = false;
    try {
      const tell = notify || (await import('./gemini-spend.mjs')).slackNotify;
      sent = await tell(full
        ? `Festival Navigator: files in notes reached ${gb(limit.stop)} GB, so nobody can add new ones. Old ones still open. \`node scripts/sweep-files.mjs\` shows what no note uses.`
        : `Festival Navigator: files in notes passed ${gb(limit.warn)} GB. New ones stop at ${gb(limit.stop)} GB.`);
    } catch (error) { console.error('note file store heads-up not sent:', errorKind(error)); }
    if (!sent) await store.unmark([mark]);
  }
  return {
    full: () => full,
    // Resolves when the measuring is done; null when it isn't due.
    due(now = Date.now()) {
      if (now - at < MEASURE_MS) return null;
      at = now;
      return measure().catch((error) => { console.error('note file store not measured:', errorKind(error)); });
    },
  };
}

// What no live note names, a day after it arrived (an upload's note follows
// it, and a phone can lose signal between the two): deleted crews, cleanups
// that failed, uploads nobody finished. scripts/sweep-files.mjs shows and
// removes them.
export function strayFiles(blobs, crews, now = Date.now()) {
  const named = new Set();
  for (const { token, doc } of crews) {
    for (const f of liveFiles(doc).values()) if (validFileRef(f)) named.add(filePath(token, f)).add(previewPath(token, f));
  }
  return blobs.filter((b) => b.pathname.startsWith('f/') && !named.has(b.pathname) && now - Date.parse(b.uploadedAt) > 24 * 60 * 60 * 1000);
}

// After a merge: a removed note's file goes with it. The crew's write is
// already safe by now and stays so: nothing here throws, and the answer never
// waits on it. Vercel keeps the function alive until the work it was handed is
// done (waitUntil), so a store that is slow or stumbles is asked again.
async function removeFiles(paths, store, ms) {
  for (let go = 1; ; go++) {
    try { await within(ms, store.remove(paths)); return; } catch (error) {
      if (go < REMOVE_TRIES) continue;
      console.error('note file cleanup failed:', errorKind(error));
      return;
    }
  }
}
export async function removeOrphans(token, delta, doc, store = blobStore, ms = REMOVE_MS) {
  try {
    if (!store.on()) return null;
    const gone = orphanedFiles(delta, doc);
    if (!gone.length) return null;
    const work = removeFiles(gone.flatMap((f) => [filePath(token, f), previewPath(token, f)]), store, ms);
    const { waitUntil } = await import('@vercel/functions');
    waitUntil(work);
    return { work }; // for the tests, which wait for it
  } catch (error) {
    console.error('note file cleanup failed:', errorKind(error));
    return null;
  }
}
