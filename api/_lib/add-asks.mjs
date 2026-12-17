// Add yours (2026-12-16; claude-plans/2026-12-16-add-yours/README.md): the
// lookup limits a researched add spends against, and the copy of a festival a
// crew chose to add for everyone. The SQL lives here, as text, so
// tests/add-asks.test.mjs runs THESE bytes against a real Postgres (PGlite),
// the way tests/db-merge.test.mjs runs the crew merge: never a re-typed copy.
//
// Limits (Kevin's Go on the page, 2026-12-16): three lookups per crew a day,
// and for the whole app 30 Gemini calls a day and 120 a month, about $10 in
// the worst month (a lookup whose first answer comes back cut off asks again,
// and that second call counts against the app's day and month too). Counted
// in the database: the in-memory limiter in guard.mjs lives in one server
// instance and starts over whenever one starts. Copies kept for everyone are
// capped at 30 a day, since each costs Gabby's desk a second read.
// Days and months are UTC, so the people-facing words never say "tomorrow".
//
// Nobody is named. A crew's count is keyed by a hash of its token (the token
// is the crew's credential and never sits in another table), and the copy for
// everyone carries the festival alone: no crew, no person.
import { createHash } from 'node:crypto';

export const ASK_LIMITS = Object.freeze({ crewDay: 3, appDay: 30, appMonth: 120, shareDay: 30 });

// What each cap says to the person who hit it. Plain words; the app shows
// them as they are (errorText).
export const CAPPED = Object.freeze({
  crew: "That's your crew's three lookups for today. Try again later.",
  day: 'Lots of lookups today. Try again later.',
  month: 'Lookups are busy this month. Try again on the 1st.',
});

// $1 bucket (a date: the day, or the month's first day) · $2 key. One atomic
// upsert, so two lookups at once each get their own number.
export const COUNT_SQL = `
INSERT INTO ask_counts (bucket, key, n) VALUES ($1::date, $2, 1)
ON CONFLICT (bucket, key) DO UPDATE SET n = ask_counts.n + 1
RETURNING n`;

// $1 fest id · $2 doc · $3 source urls · $4 model. A festival asked for twice
// is one row with a count; once the desk has settled it (published or
// refused), a later ask adds to the count and leaves its answer alone.
export const SHARE_SQL = `
INSERT INTO festival_asks (fest_id, doc, source_urls, model)
VALUES ($1, $2::jsonb, $3::jsonb, $4)
ON CONFLICT (fest_id) DO UPDATE SET
  asks = festival_asks.asks + 1,
  doc = CASE WHEN festival_asks.status = 'new' THEN EXCLUDED.doc ELSE festival_asks.doc END,
  source_urls = CASE WHEN festival_asks.status = 'new' THEN EXCLUDED.source_urls ELSE festival_asks.source_urls END,
  model = CASE WHEN festival_asks.status = 'new' THEN EXCLUDED.model ELSE festival_asks.model END,
  updated_at = now()`;

export function crewKey(token) {
  return `crew:${createHash('sha256').update(String(token)).digest('hex').slice(0, 32)}`;
}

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
const missing = (err) => err && err.code === MISSING;

const bumper = (query) => async (bucket, key) => Number(rowsOf(await query(COUNT_SQL, [bucket, key]))[0]?.n);

// Spends one lookup for this crew, or says which cap it hit. The crew is
// counted first and alone, so a crew past its three doesn't eat the app's.
// With no token it spends only the app's day and month: the second Gemini
// call of a lookup whose first answer came back cut off.
// Returns null (go ahead) or { cap, error }.
export async function spendLookup(query, token, now = new Date()) {
  const { day, month } = buckets(now);
  const bump = bumper(query);
  try {
    if (token != null && await bump(day, crewKey(token)) > ASK_LIMITS.crewDay) return { cap: 'crew', error: CAPPED.crew };
    if (await bump(day, 'app-day') > ASK_LIMITS.appDay) return { cap: 'day', error: CAPPED.day };
    if (await bump(month, 'app-month') > ASK_LIMITS.appMonth) return { cap: 'month', error: CAPPED.month };
    return null;
  } catch (err) {
    if (missing(err)) { console.error('add-asks: ask_counts is missing; db/schema.sql has not been applied'); return null; }
    throw err;
  }
}

// Keeps a copy of a saved festival for the desk to check and add for
// everyone. Returns whether it was kept; a missing table or a full day is
// "not kept", never a failed save (the crew's own copy is already saved).
// A save spends no lookup, so the day's cap here is what keeps a scripted
// flood of shares from becoming the desk's bill.
export async function shareFestival(query, fest, sources, model, now = new Date()) {
  try {
    if (await bumper(query)(buckets(now).day, 'share-day') > ASK_LIMITS.shareDay) return false;
    await query(SHARE_SQL, [fest.id, JSON.stringify(fest), JSON.stringify(sources || []), model || null]);
    return true;
  } catch (err) {
    if (missing(err)) { console.error('add-asks: festival_asks is missing; db/schema.sql has not been applied'); return false; }
    throw err;
  }
}

// ---- the desk (scripts/festival-asks.mjs, run by gabby-fest-upkeep on the Air)
// It reads the festivals waiting for a second look, oldest first; settles
// each (published or refused, with a note it can show); counts a look that
// couldn't finish; reads the day's and month's counts so Gabby can say when a
// cap was hit; and lets old counts go.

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

// $1 day · $2 the month's first day
export const CAPS_SQL = `
SELECT key, n FROM ask_counts
WHERE (bucket = $1::date AND key IN ('app-day', 'share-day')) OR (bucket = $2::date AND key = 'app-month')`;

// $1 the oldest day kept
export const PRUNE_SQL = 'DELETE FROM ask_counts WHERE bucket < $1::date';

export async function listAsks(query, limit) {
  return rowsOf(await query(LIST_ASKS_SQL, [limit]));
}

export async function settleAsk(query, id, status, note) {
  return rowsOf(await query(SETTLE_SQL, [id, status, String(note || '').slice(0, 300)])).length === 1;
}

export async function countTry(query, id, note) {
  return rowsOf(await query(TRY_SQL, [id, String(note || '').slice(0, 300), DESK_MAX_TRIES]))[0] || null;
}

export async function capsToday(query, now = new Date()) {
  const { day, month } = buckets(now);
  const n = Object.fromEntries(rowsOf(await query(CAPS_SQL, [day, month])).map((r) => [r.key, Number(r.n)]));
  return {
    appDay: n['app-day'] || 0, appMonth: n['app-month'] || 0, shareDay: n['share-day'] || 0,
    hit: [
      ...((n['app-day'] || 0) >= ASK_LIMITS.appDay ? ['day'] : []),
      ...((n['app-month'] || 0) >= ASK_LIMITS.appMonth ? ['month'] : []),
      ...((n['share-day'] || 0) >= ASK_LIMITS.shareDay ? ['share'] : []),
    ],
  };
}

// Counts older than 40 days: the month cap needs this month's, nothing more.
export async function pruneCounts(query, now = new Date()) {
  const keep = new Date(now.getTime() - 40 * 86400000).toISOString().slice(0, 10);
  await query(PRUNE_SQL, [keep]);
}
