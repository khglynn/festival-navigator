// The app on this computer, safe to tap freely: `npm run dev`.
//
//   npm run dev                                      today, on http://localhost:4173
//   npm run dev -- --at 2026-09-26T21:40:00-07:00    a page that believes it is then
//   npm run dev -- --port 5000
//
// It runs the real server code (every file in api/, unchanged) on a database
// of its own: Postgres inside this process (PGlite, the one the unit suite
// uses), made from db/schema.sql and filled with a made-up crew of eight
// (scripts/local-crew.mjs). Photos go to a store in memory. Nothing is written
// to disk and nothing leaves the computer; stop it and everything typed into it
// is gone, start it again and the same links open the same crew.
//
//   /as/Ana     the app as one of the eight (her "My link")
//   /join       the crew's invite link, as a stranger opens it
//   /doc        the crew document as the database holds it
//
// Why it exists (2026-12-23): the only other way to run the app here was
// `vercel dev`, which hands api/ the live DATABASE_URL, so every test tap
// landed on friends' real plans. Two locks now stand in the way:
//   1. Here, the database driver itself is replaced for this process (`neon()`
//      asks PGlite; a query meant for any other address is refused), and the
//      environment's own keys are dropped before api/ is loaded.
//   2. `vercel dev` runs package.json's `dev` script, which is this file: it
//      refuses, and a `vercel dev` whose dev script refused answers nothing.
//      `FN_REAL_DB=yes vercel dev` is the way to say you mean it.
import http from 'node:http';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serveStatic, TYPES } from '../tests/helpers/static-server.mjs';
import { shiftDate } from '../tests/helpers/test-clock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCAL_URL = 'postgres://local:local@local.invalid/festival';
// What api/ could reach out with, were it in the environment: the live
// database, the live photo store, Gemini, Slack.
const DOORS_OUT = ['DATABASE_URL', 'BLOB_READ_WRITE_TOKEN', 'GEMINI_API_KEY', 'SLACK_WEBHOOK_URL', 'APPROVE_SECRET', 'OWNER_SPOTIFY_CLIENT_ID', 'PUBLIC_BASE_URL'];
const BODY_MAX = 4.5 * 1024 * 1024; // Vercel's own limit on a request to a function

// A made-up credential that is the same on every start, so a browser that was
// here before still opens. It opens this computer's copy and nothing else.
export const madeUp = (what, length) => createHash('sha256').update(`festival-navigator, the local copy: ${what}`).digest('base64url').slice(0, length);

// ---- the database ----------------------------------------------------------------
// Neon's driver speaks JSON over HTTP; this answers it from PGlite. The driver
// is the real one, so api/ sees the types and the errors it sees in production.
async function database() {
  const { PGlite } = await import('@electric-sql/pglite');
  const { neonConfig } = await import('@neondatabase/serverless');
  const db = new PGlite();
  await db.exec(readFileSync(path.join(ROOT, 'db/schema.sql'), 'utf8'));
  const asText = new Proxy({}, { get: () => (v) => v }); // the driver parses; it wants Postgres's own text
  neonConfig.fetchFunction = async (_url, { body, headers }) => {
    if (new URL(headers['Neon-Connection-String']).host !== new URL(LOCAL_URL).host) throw new Error('the local copy talks to its own database only');
    const answer = (status, json) => new Response(JSON.stringify(json), { status });
    const { query, params, queries } = JSON.parse(body);
    if (queries) return answer(400, { message: 'the local copy does not run transactions yet' });
    try {
      const r = await db.query(query, params, { rowMode: 'array', parsers: asText });
      return answer(200, { fields: r.fields, rows: r.rows, rowCount: r.affectedRows ?? r.rows.length });
    } catch (e) { return answer(400, { message: e.message, code: e.code, constraint: e.constraint }); }
  };
  // Closed, the driver is left refusing: never handed back its road out.
  return { db, close: () => { neonConfig.fetchFunction = async () => { throw new Error('the local copy is closed'); }; return db.close(); } };
}

// ---- the photo store ----------------------------------------------------------------
// The shape of api/_lib/files.mjs blobStore, and what the real store enforces:
// a link opens one path, for an hour, for one type and no more bytes than declared.
function photoStore(origin) {
  const held = new Map(); // path -> { body, type, uploadedAt }
  const links = new Map(); // key -> { path, op, until, type?, max? }
  const link = (l) => { const k = randomBytes(16).toString('hex'); links.set(k, { ...l, until: Date.now() + 36e5 }); return `${origin()}/__files/${k}`; };
  return {
    held,
    on: () => true,
    putUrl: async (p, kind, max) => link({ path: p, op: 'PUT', max, type: { photo: 'image/jpeg', gif: 'image/gif', pdf: 'application/pdf', video: 'video/mp4' }[kind] }),
    getUrls: async (paths) => ({ urls: paths.map((p) => link({ path: p, op: 'GET' })), until: Date.now() + 36e5 }),
    async* each() { for (const [pathname, f] of held) yield { pathname, size: f.body.length, uploadedAt: f.uploadedAt }; },
    markOnce: async () => false,
    unmark: async () => {},
    remove: async (paths) => { for (const p of paths) held.delete(p); },
    async answer(req, res, key) {
      const l = links.get(key);
      const end = (status, why = '') => { res.writeHead(status, { 'content-type': 'text/plain' }); res.end(why); };
      if (!l || l.until < Date.now() || (l.op !== req.method && !(l.op === 'GET' && req.method === 'HEAD'))) return end(403, 'link');
      if (l.op === 'GET') {
        const f = held.get(l.path);
        if (!f) return end(404, 'nothing here');
        res.writeHead(200, { 'content-type': f.type, 'content-length': f.body.length, 'cache-control': 'private, max-age=31536000' });
        return res.end(req.method === 'HEAD' ? undefined : f.body);
      }
      const body = await bodyOf(req, l.max);
      if (!body) return end(400, 'too large');
      if ((req.headers['content-type'] || '').split(';')[0] !== l.type) return end(400, 'type');
      held.set(l.path, { body, type: l.type, uploadedAt: new Date().toISOString() });
      return end(200, '{}');
    },
  };
}

// The request's bytes, or null past `max`.
async function bodyOf(req, max) {
  const parts = [];
  let n = 0;
  for await (const part of req) { n += part.length; if (n <= max) parts.push(part); }
  return n > max ? null : Buffer.concat(parts);
}

// ---- the server functions ----------------------------------------------------------
// The request and response Vercel hands a function in api/ (query, body,
// status, json, send), on Node's own.
async function callApi(handler, req, res, url, extraQuery) {
  const raw = await bodyOf(req, BODY_MAX);
  if (!raw) { res.writeHead(413, { 'content-type': 'text/plain' }); return res.end('FUNCTION_PAYLOAD_TOO_LARGE'); }
  const type = (req.headers['content-type'] || '').split(';')[0].trim();
  // A name given twice arrives as a list, as it does there.
  req.query = { ...extraQuery };
  for (const k of new Set(url.searchParams.keys())) { const all = url.searchParams.getAll(k); req.query[k] = all.length > 1 ? all : all[0]; }
  Object.defineProperty(req, 'body', { get() {
    if (type === 'application/json') {
      if (!raw.length) return {};
      try { return JSON.parse(raw); } catch { throw Object.assign(new Error('Invalid JSON'), { statusCode: 400 }); }
    }
    if (type === 'application/x-www-form-urlencoded') return Object.fromEntries(new URLSearchParams(raw.toString()));
    return type === 'application/octet-stream' ? raw : type === 'text/plain' ? raw.toString() : undefined;
  } });
  res.status = (s) => { res.statusCode = s; return res; };
  res.json = (v) => { res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(JSON.stringify(v)); return res; };
  res.send = (v) => { if (v && typeof v === 'object' && !Buffer.isBuffer(v)) return res.json(v); res.end(v); return res; };
  return handler(req, res);
}

// vercel.json, read rather than copied: its rewrites and headers are part of
// what is being tried here.
const asPattern = (source) => new RegExp(`^${source.replace(/:([a-z]+)/gi, '(?<$1>[^/]+)')}$`);
function routing() {
  const conf = JSON.parse(readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const rewrites = (conf.rewrites || []).map((r) => ({ ...r, re: asPattern(r.source) }));
  const headers = (conf.headers || []).map((h) => ({ ...h, re: asPattern(h.source) }));
  return {
    headersFor: (p) => headers.filter((h) => h.re.test(p)).flatMap((h) => h.headers),
    rewrite(p) {
      for (const r of rewrites) {
        const m = r.re.exec(p);
        if (m) return r.destination.replace(/:([a-z]+)/gi, (_, k) => encodeURIComponent((m.groups || {})[k] || ''));
      }
      return null;
    },
  };
}

// Start it. `at`: the moment every page it serves believes it is (time moves on
// from there). `seed: false` starts with an empty database. One at a time in a
// process: api/ and the driver are the process's own, so two would share one
// database and the first to close would take it from the other.
let running = false;
export async function startLocal({ port = 0, at = null, seed = true, quiet = false } = {}) {
  if (running) throw new Error('one local copy at a time in a process');
  running = true;
  for (const k of DOORS_OUT) delete process.env[k];
  process.env.DATABASE_URL = LOCAL_URL;
  const data = await database();
  let origin = '';
  const photos = photoStore(() => origin);
  const mod = (f) => import(pathToFileURL(path.join(ROOT, 'api', f)).href);
  const crewApi = (await mod('crew.js')).default;
  const fileApi = (await mod('file.js')).makeFileHandler({ store: photos });
  const api = { crew: (q, s) => crewApi(q, s, { store: photos }), file: fileApi };
  const routes = routing();
  let clock = '';
  const believe = (moment) => {
    if (moment && !Number.isFinite(Date.parse(moment))) throw new Error(`--at: not a moment: ${moment}`);
    at = moment;
    clock = moment ? `<script>(${shiftDate})(${Date.parse(moment)})</script>` : '';
  };
  believe(at);
  const local = { crew: null, people: {} };
  let signal = true;

  const server = http.createServer(async (req, res) => {
    if (!signal) { req.socket.destroy(); return; }
    try {
      const url = new URL(req.url, 'http://localhost');
      let p = decodeURIComponent(url.pathname);
      for (const { key, value } of routes.headersFor(p)) res.setHeader(key, value);
      const to = (location) => { res.writeHead(302, { location, 'cache-control': 'no-store' }); res.end(); };

      if (p.startsWith('/as/')) {
        const who = Object.keys(local.people).find((n) => n.toLowerCase().startsWith(p.slice(4).toLowerCase()));
        return who ? to(`/#p=${local.people[who].token}`) : res.writeHead(404).end(`one of: ${Object.keys(local.people).join(', ')}`);
      }
      if (p === '/join' && local.crew) return to(`/f/${local.crew.festival}#g=${local.crew.token}&f=${local.crew.festival}`);
      if (p === '/doc' && local.crew) {
        const { rows } = await data.db.query('SELECT doc FROM crews WHERE token = $1', [local.crew.token]);
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify(rows[0].doc, null, 2));
      }
      if (p.startsWith('/__files/')) return await photos.answer(req, res, p.slice(9));

      // The filesystem first, then vercel.json's rewrites: Vercel's own order.
      let extra = {};
      if (!p.startsWith('/api/') && !existsSync(path.join(ROOT, p))) {
        const dest = routes.rewrite(p);
        if (dest && /^https?:/.test(dest)) { // the crash reports: taken here, sent nowhere
          await bodyOf(req, BODY_MAX);
          return res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
        }
        if (dest) { const d = new URL(dest, 'http://localhost'); p = d.pathname; extra = Object.fromEntries(d.searchParams); }
      }
      if (p.startsWith('/api/')) {
        const name = /^\/api\/([a-z-]+)$/.exec(p)?.[1];
        if (!name || !existsSync(path.join(ROOT, 'api', `${name}.js`))) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('NOT_FOUND'); }
        api[name] = api[name] || (await mod(`${name}.js`)).default;
        if (clock && name === 'share') { const send = res.end.bind(res); res.end = (b) => send(withClock(b, clock)); }
        return await callApi(api[name], req, res, url, extra);
      }
      return serveFile(p, req, res, { clock, at });
    } catch (e) {
      if (!res.headersSent) res.writeHead(e.statusCode || 500, { 'content-type': 'text/plain' });
      res.end(String(e.message || e));
      if (!e.statusCode && !quiet) console.error(e);
    }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  origin = `http://localhost:${server.address().port}`;

  if (seed) Object.assign(local, await (await import('./local-crew.mjs')).seedCrew({ db: data.db, origin, photos, madeUp }));
  return {
    origin, db: data.db, photos, ...local,
    doc: async (token = local.crew.token) => (await data.db.query('SELECT doc FROM crews WHERE token = $1', [token])).rows[0]?.doc,
    believe, // for the tests: the pages it serves from now on are at another moment (the next day)
    // No signal, for the tests: every request dies on the way. A browser's own
    // offline switch doesn't reach a service worker that has just started again.
    signal(on) { signal = on; if (!on) server.closeAllConnections(); },
    close: async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); await data.close(); running = false; },
  };
}

const withClock = (html, clock) => (typeof html === 'string' || Buffer.isBuffer(html) ? String(html).replace(/<head[^>]*>/i, (m) => m + clock) : html);

// A festival is marked past by hand once it is over, so at an earlier `--at`
// its file would say "already happened" on its own Saturday night. One that
// began no more than three weeks before then isn't past yet.
function asOf(body, at) {
  const rows = JSON.parse(readFileSync(path.join(ROOT, 'data/festivals/index.json'), 'utf8'));
  const since = new Date(Date.parse(at) - 21 * 864e5).toISOString().slice(0, 10);
  const notYet = new Set(rows.filter((r) => r.status === 'archived' && r.startsOn >= since).map((r) => r.id));
  const json = JSON.parse(body);
  for (const f of Array.isArray(json) ? json : [json]) if (notYet.has(f.id)) f.status = 'scheduled';
  return JSON.stringify(json);
}

// The repo as Vercel serves it: clean addresses, 404.html, and nothing hidden.
function serveFile(p, req, res, { clock, at }) {
  const hidden = p.split('/').some((s) => s.startsWith('.') && s !== '.well-known') || p.includes('\0');
  const file = [p === '/' ? '/index.html' : p, `${p}.html`].map((f) => path.join(ROOT, f))
    .find((f) => !hidden && f.startsWith(ROOT) && existsSync(f) && statSync(f).isFile());
  const send = file || path.join(ROOT, '404.html');
  const type = TYPES[path.extname(send)] || res.getHeader('content-type') || 'application/octet-stream';
  let body = readFileSync(send);
  if (clock && type.startsWith('text/html')) body = withClock(body, clock);
  if (clock && p.startsWith('/data/festivals/') && type.startsWith('application/json')) body = asOf(body, at);
  res.writeHead(file ? 200 : 404, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(req.method === 'HEAD' ? undefined : body);
}

// ---- from the command line -----------------------------------------------------------
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1]; };

async function main() {
  // `vercel dev` runs this script with the live environment in hand.
  if (process.env.VERCEL_ENV === 'development' && process.env.DATABASE_URL) {
    if (process.env.FN_REAL_DB !== 'yes') {
      console.error('\nStopped: `vercel dev` would run this on the live database, where friends\u2019 real plans are.\n'
        + 'For a copy you can tap freely:   npm run dev\n'
        + 'If you do mean the live one:     FN_REAL_DB=yes vercel dev\n');
      process.exitCode = 1;
      return;
    }
    // Meant: serve the files where `vercel dev` asks, and let it run api/.
    const s = await serveStatic(ROOT, Number(process.env.PORT));
    console.log(`On the LIVE database (FN_REAL_DB=yes). Every tap is real. Files: ${s.origin}`);
    return;
  }
  const at = arg('at');
  const local = await startLocal({ port: Number(arg('port') || 4173), at });
  console.log(`\nFestival Navigator, on a database of its own. Tap anything: nothing here is real.${at ? `\nThe pages believe it is ${at}.` : ''}\n`);
  console.log(`  A friend with the link   ${local.origin}/join`);
  for (const name of Object.keys(local.people)) console.log(`  ${name.padEnd(24)} ${local.origin}/as/${encodeURIComponent(name.split(' ')[0])}`);
  console.log('');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
