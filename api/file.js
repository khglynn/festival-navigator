// The door to the files in notes (2026-12-18): it signs links, and the phone
// sends and fetches the bytes itself, straight to the private store.
//
//   POST /api/file   X-Crew-Token: <crew token>
//        {op: 'put', file: <note.file>}       -> {put, preview?}   upload links
//        {op: 'get', files: [{id, k}, ...]}   -> {urls: {<id>: {url, preview}}, until}
//
// The crew's token is the access control, as it is for the crew doc, and it
// rides a HEADER, never the query (platform logs keep URLs). Every path is
// built from that token (_lib/files.mjs), so `get` has no one to look up: a
// token nobody holds names a folder nobody has written to.
//
// What the phone reads, by `code`: 413 'big' (over a limit), 413 'full' (the
// crew is at its ceiling), 409 'taken' (a live note already shows this id: the
// upload landed, or the id is someone else's), 400 'bad' (not our shape, so
// asking again won't help), 503 'off' (no store configured, or the whole store
// is at its ceiling). Without one: 401
// no token, 403 cross-site, 404 no such crew, 405, 429 slow down, 500
// unconfigured, 502 the store or the database didn't answer.
//
// Nothing here logs a token, a link or a file's name.
import { neon } from '@neondatabase/serverless';
import { rateLimited, crossSite } from './_lib/guard.mjs';
import { TOKEN_RE } from './_lib/crew-shared.mjs';
import {
  blobStore, crewIsFull, errorKind, FILE_LIMITS, filePath, fileProblem, liveFiles, previewPath, storeCeiling, validFileRef,
} from './_lib/files.mjs';

const HOUR = 60 * 60 * 1000;

async function crewDocInStore(token) {
  if (!process.env.DATABASE_URL) throw Object.assign(new Error('Store not configured'), { status: 500 });
  const rows = await neon(process.env.DATABASE_URL)`SELECT doc FROM crews WHERE token = ${token}`;
  return rows.length ? rows[0].doc : null;
}

// The handler, with its two outside calls passed in so the tests drive it
// with neither a database nor a store (tests/note-files.test.mjs).
export function makeFileHandler({ crewDoc = crewDocInStore, store = blobStore, ceiling = storeCeiling(store) } = {}) {
  async function put(token, file, res) {
    const problem = fileProblem(file);
    const measuring = ceiling.due();
    if (measuring) (await import('@vercel/functions')).waitUntil(measuring);
    if (ceiling.full()) return res.status(503).json({ error: 'Files in notes are off just now', code: 'off' });
    if (problem) return res.status(problem.code === 'big' ? 413 : 400).json(problem);
    const doc = await crewDoc(token);
    if (!doc) return res.status(404).json({ error: 'Crew not found' });
    const live = liveFiles(doc);
    if (live.has(file.id)) return res.status(409).json({ error: 'That file is already in a note', code: 'taken' });
    if (crewIsFull(live, file)) return res.status(413).json({ error: 'This crew’s files are full — removing some will make room', code: 'full' });
    const [url, preview] = await Promise.all([
      store.putUrl(filePath(token, file), file.k, file.n),
      file.pn ? store.putUrl(previewPath(token, file), 'photo', file.pn) : null,
    ]);
    return res.status(200).json({ put: url, ...(preview ? { preview } : {}) });
  }

  async function get(token, files, res) {
    if (!Array.isArray(files) || !files.length || files.length > FILE_LIMITS.perGet || !files.every(validFileRef)) {
      return res.status(400).json({ error: `Ask for 1 to ${FILE_LIMITS.perGet} files`, code: 'bad' });
    }
    const { urls, until } = await store.getUrls(files.flatMap((f) => [filePath(token, f), previewPath(token, f)]));
    return res.status(200).json({
      urls: Object.fromEntries(files.map((f, i) => [f.id, { url: urls[i * 2], preview: urls[i * 2 + 1] }])),
      until,
    });
  }

  return async function handler(req, res) {
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (crossSite(req)) return res.status(403).json({ error: 'Cross-origin requests are not allowed' });
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    res.setHeader('Cache-Control', 'no-store'); // the answer is a set of keys
    const token = (req.headers['x-crew-token'] || '').toString();
    if (!TOKEN_RE.test(token)) return res.status(401).json({ error: 'Open your crew’s link first' });
    let body;
    try { body = req.body; } catch { body = null; }
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
    const op = body && body.op;
    if (op !== 'put' && op !== 'get') return res.status(400).json({ error: 'Ask to put or get a file', code: 'bad' });
    // Per serverless instance (guard.mjs), and a whole field of phones can
    // share one carrier address: loose, and looser for looking than for adding.
    if (rateLimited(req, `file-${op}`, op === 'put' ? 240 : 1200, HOUR)) return res.status(429).json({ error: 'Lots of files just now — try again in a few minutes' });
    if (!store.on()) return res.status(503).json({ error: 'Files in notes are off just now', code: 'off' });
    try {
      return await (op === 'put' ? put(token, body.file, res) : get(token, body.files, res));
    } catch (error) {
      console.error('file API error:', op, errorKind(error));
      if (error && error.status === 500) return res.status(500).json({ error: 'Store not configured' });
      return res.status(502).json({ error: 'Couldn’t reach the file store just now — try again' });
    }
  };
}

export default makeFileHandler();
