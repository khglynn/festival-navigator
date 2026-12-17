// Add yours (2026-12-16; claude-plans/2026-12-16-add-yours/README.md): the
// lookup limits a researched add spends against, and the copy of a festival a
// crew chose to add for everyone. The SQL lives here, as text, so
// tests/add-asks.test.mjs runs THESE bytes against a real Postgres (PGlite),
// the way tests/db-merge.test.mjs runs the crew merge: never a re-typed copy.
//
// Money is in dollars, in api/_lib/gemini-spend.mjs (Kevin, 2026-12-17: a
// heads-up past $20 a month, a stop at $50), which every Gemini call goes
// through. What is left here is fairness, so one crew can't crowd out the
// rest: three lookups per crew a day (Kevin's Go on the page, 2026-12-16),
// and, since each copy kept for everyone costs Gabby's desk a second look,
// three copies per crew a month, with 30 copies a day for the whole app as
// the backstop against many crews at once (the #127 review's finding 4).
// A copy the desk doesn't reach this month waits in festival_asks for the
// next one, oldest first. Counted in the database: the in-memory limiter in
// guard.mjs lives in one server instance and starts over whenever one starts.
// Days and months are UTC, so the people-facing words never say "tomorrow".
//
// Nobody is named. A crew's counts are keyed by a hash of its token (the token
// is the crew's credential and never sits in another table), and the copy for
// everyone carries the festival alone: no crew, no person.
import { createHash } from 'node:crypto';

export const ASK_LIMITS = Object.freeze({ crewDay: 3, shareDay: 30, shareCrewMonth: 3 });

// What each cap says to the person who hit it. Plain words; the app shows
// them as they are (errorText).
export const CAPPED = Object.freeze({
  crew: "That's your crew's three lookups for today. Try again later.",
});

// $1 bucket (a date: the day, or the month's first day) · $2 key. One atomic
// upsert, so two lookups at once each get their own number.
export const COUNT_SQL = `
INSERT INTO ask_counts (bucket, key, n) VALUES ($1::date, $2, 1)
ON CONFLICT (bucket, key) DO UPDATE SET n = ask_counts.n + 1
RETURNING n`;

// $1 bucket · $2 key: hands one back (a copy the app's day had no room for).
export const UNCOUNT_SQL = 'UPDATE ask_counts SET n = n - 1 WHERE bucket = $1::date AND key = $2 AND n > 0';

// $1 fest id: whether the desk already has it (waiting or settled).
export const ASKED_SQL = 'SELECT 1 FROM festival_asks WHERE fest_id = $1';

// $1 fest id · $2 doc · $3 source urls · $4 model. A festival asked for twice
// is one row with a count, and the FIRST crew's copy stands (2026-12-17, the
// #128 review): its spellings are the ones that go on the list, so the picks
// of the crew that asked first carry over, and a later save (another crew's,
// which costs no cap) can't swap in different spellings for free.
export const SHARE_SQL = `
INSERT INTO festival_asks (fest_id, doc, source_urls, model)
VALUES ($1, $2::jsonb, $3::jsonb, $4)
ON CONFLICT (fest_id) DO UPDATE SET asks = festival_asks.asks + 1, updated_at = now()`;

const tokenHash = (token) => createHash('sha256').update(String(token)).digest('hex').slice(0, 32);
// A crew's lookups today, and its copies for everyone this month.
export const crewKey = (token) => `crew:${tokenHash(token)}`;
export const shareKey = (token) => `share:${tokenHash(token)}`;

// Days and months in UTC, the database's clock.
export function buckets(now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  return { day, month: `${day.slice(0, 7)}-01` };
}

// neon's sql.query answers with the rows; PGlite's db.query with { rows }.
const rowsOf = (r) => (Array.isArray(r) ? r : (r && r.rows) || []);

// Postgres "undefined_table": the code reached production before the two
// tables did. The add then runs as it did before them (the in-memory limit
// only, nothing shared) rather than failing for everyone.
const MISSING = '42P01';
export const missing = (err) => Boolean(err && err.code === MISSING);

const bumper = (query) => async (bucket, key) => Number(rowsOf(await query(COUNT_SQL, [bucket, key]))[0]?.n);

// Spends one of this crew's lookups for the day, or says it's out.
// The lookup's Gemini calls are paid for in dollars (gemini-spend.mjs),
// a second call for a cut-off first answer included.
// Returns null (go ahead) or { cap, error }.
export async function spendLookup(query, token, now = new Date()) {
  try {
    if (await bumper(query)(buckets(now).day, crewKey(token)) > ASK_LIMITS.crewDay) return { cap: 'crew', error: CAPPED.crew };
    return null;
  } catch (err) {
    if (missing(err)) { console.error('add-asks: ask_counts is missing; db/schema.sql has not been applied'); return null; }
    throw err;
  }
}

// Keeps a copy of a saved festival for the desk to check and add for
// everyone. Returns whether it was kept; a missing table or a full cap is
// "not kept", never a failed save (the crew's own copy is already saved).
// A save spends no lookup, so these caps are what keep a scripted flood of
// shares off the desk: the crew's month first and alone (a crew past its
// three doesn't eat the app's day), then the app's day (a full day hands the
// crew its one back). A festival already in the table costs the desk no new
// look, so asking for it again (another crew, or a retried save) spends
// nothing and only adds to its count.
export async function shareFestival(query, token, fest, sources, model, now = new Date()) {
  const { day, month } = buckets(now);
  const bump = bumper(query);
  const keep = () => query(SHARE_SQL, [fest.id, JSON.stringify(fest), JSON.stringify(sources || []), model || null]);
  try {
    if (rowsOf(await query(ASKED_SQL, [fest.id])).length) { await keep(); return true; }
    if (await bump(month, shareKey(token)) > ASK_LIMITS.shareCrewMonth) return false;
    if (await bump(day, 'share-day') > ASK_LIMITS.shareDay) {
      await query(UNCOUNT_SQL, [month, shareKey(token)]);
      return false;
    }
    await keep();
    return true;
  } catch (err) {
    if (missing(err)) { console.error('add-asks: festival_asks is missing; db/schema.sql has not been applied'); return false; }
    throw err;
  }
}

// ---- the desk (scripts/festival-asks.mjs; its step in gabby-fest-upkeep on
// the Air is the next part, NOW.md item 10)
// It reads the festivals waiting for a second look, oldest first; settles
// each (published or refused, with a note it can show); counts a look that
// couldn't finish; reads the day's copies so Gabby can say when that cap was
// hit; and lets old counts go. Its Gemini calls go through gemini-spend.mjs.

export const DESK_MAX_TRIES = 3;

// $1 how many
export const LIST_ASKS_SQL = `
SELECT fest_id, doc, source_urls, asks, tries, created_at FROM festival_asks
WHERE status = 'new' ORDER BY created_at, fest_id LIMIT $1`;

// $1 fest id · $2 published | refused · $3 note. Only a row still new: a
// festival settled once stays settled.
export const SETTLE_SQL = `
UPDATE festival_asks SET status = $2, note = $3, updated_at = now()
WHERE fest_id = $1 AND status = 'new' AND $2 IN ('published', 'refused')
RETURNING fest_id`;

// $1 fest id · $2 note · $3 max tries. A look that couldn't finish; the last
// one allowed settles it as refused, so it stops costing a lookup.
export const TRY_SQL = `
UPDATE festival_asks SET tries = tries + 1, note = $2, updated_at = now(),
  status = CASE WHEN tries + 1 >= $3 THEN 'refused' ELSE status END
WHERE fest_id = $1 AND status = 'new'
RETURNING tries, status`;

// $1 day
export const CAPS_SQL = "SELECT n FROM ask_counts WHERE bucket = $1::date AND key = 'share-day'";

// $1 the oldest day kept. The months' spend (spend-*) stays, a few rows a
// month, so last month's bill can still be read.
export const PRUNE_SQL = "DELETE FROM ask_counts WHERE bucket < $1::date AND key NOT LIKE 'spend-%'";

export async function listAsks(query, limit) {
  return rowsOf(await query(LIST_ASKS_SQL, [limit]));
}

export async function settleAsk(query, id, status, note) {
  return rowsOf(await query(SETTLE_SQL, [id, status, String(note || '').slice(0, 300)])).length === 1;
}

export async function countTry(query, id, note) {
  return rowsOf(await query(TRY_SQL, [id, String(note || '').slice(0, 300), DESK_MAX_TRIES]))[0] || null;
}

// The copies for everyone kept today, and whether the day's 30 are taken.
export async function sharesToday(query, now = new Date()) {
  const n = Number(rowsOf(await query(CAPS_SQL, [buckets(now).day]))[0]?.n) || 0;
  return { shareDay: n, full: n >= ASK_LIMITS.shareDay };
}

// Counts older than 40 days: the month's caps need this month's, nothing more.
export async function pruneCounts(query, now = new Date()) {
  const keep = new Date(now.getTime() - 40 * 86400000).toISOString().slice(0, 10);
  await query(PRUNE_SQL, [keep]);
}
