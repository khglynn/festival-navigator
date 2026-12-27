// What Festival Navigator spends on Gemini, in dollars (Kevin, 2026-12-17:
// "notify me if Festival Navigator has spent more than $20 and cap it at ...
// $50 a month ... it should be centered on cost"). Every paid call the app or
// Gabby's desk makes goes through meteredGemini below: it refuses once the
// month has reached its stop, and after each answer adds what Google will
// bill for it (the answer's own token counts, at the prices below) to the
// month's total in ask_counts. The first call that takes the month past
// $20 sends Kevin one heads-up; the one that reaches $50 sends one more.
//
// The SQL is ask_counts' (api/_lib/add-asks.mjs), and tests/gemini-spend.test.mjs
// runs these bytes against a real Postgres (PGlite), never a re-typed copy.
// Months are UTC, like every other count there.
//
// What it does not see: research run by hand without DATABASE_URL
// (scripts/add-festival.mjs on a laptop), and anyone else using the same key.
// Google's own Spend page (aistudio.google.com/spend) is the bill; this is
// the app's running estimate of its share, at list price, never under it.
import { callGemini } from './guard.mjs';

export const SPEND = Object.freeze({
  warnUsd: 20, // one heads-up to Kevin as the month passes it
  stopUsd: 50, // nothing paid runs past it until the 1st
  // The desk's second looks can wait a month and a crew's own lookup can't,
  // so the desk stops at the heads-up line and leaves the rest to the app.
  deskStopUsd: 20,
});

// Google's list prices, dollars per million tokens (aistudio.google.com/docs/pricing,
// read 2026-12-17), for the exact models the page lists. Matched on the
// model the answer says served it (`modelVersion`; the app asks the floating
// alias gemini-flash-latest, and the answer names the release behind it),
// else the one asked for; a dated suffix (`-001`, `-preview-06-17`) is the
// same model. A dated row takes over on its day (Flash doubles on
// 2027-01-01). Thinking tokens bill as output ("Output price (including
// thinking tokens)"); search grounding's tool tokens bill as input.
// Anything else, a new release behind the alias included, is priced at the
// dearest row and named in the log, so the meter only ever runs high until
// its row is added here.
export const PRICES = Object.freeze([
  { model: 'gemini-3.8-flash', inUsd: 0.75, outUsd: 3.75 },
  { model: 'gemini-3.8-flash', inUsd: 1.50, outUsd: 7.50, from: '2027-01-01' },
  { model: 'gemini-3.6-flash', inUsd: 0.75, outUsd: 3.75 },
  { model: 'gemini-3.6-flash', inUsd: 1.50, outUsd: 7.50, from: '2027-01-01' },
  { model: 'gemini-4-hydrogen', inUsd: 1.50, outUsd: 7.50 },
  { model: 'gemini-4-neon', inUsd: 3.00, outUsd: 15.00 }, // the desk's second look
  { model: 'gemini-4-carbon', inUsd: 4.00, outUsd: 20.00 }, // the dearest on the page
]);
const DEAREST = PRICES.reduce((a, b) => (b.outUsd > a.outUsd ? b : a));
const unpriced = new Set();

// Grounding with Google Search on the paid tier: 5,000 searches a month free
// (shared by every Gemini 3 and newer model on the billing account), then $14
// per 1,000. Counted per search the answer says it ran.
export const SEARCH = Object.freeze({ freePerMonth: 5000, usdPerSearch: 14 / 1000 });

export function priceFor(model, now = new Date()) {
  const name = String(model || '').toLowerCase().replace(/^models\//, '');
  const day = now.toISOString().slice(0, 10);
  // The latest row for this model already in force.
  const row = PRICES.filter((p) => (name === p.model || name.startsWith(`${p.model}-`)) && (!p.from || p.from <= day)).pop();
  if (row) return row;
  if (!unpriced.has(name)) {
    unpriced.add(name);
    console.error(`gemini-spend: no price for "${name}"; metered at the dearest row until one is added to PRICES`);
  }
  return DEAREST;
}

// What one answer costs, in millionths of a dollar (whole numbers, so the
// month's total adds up exactly in the database). `searchesBefore` is the
// month's count before this answer, for the free 5,000.
export function costOf({ usage, model, searches = 0 }, { searchesBefore = 0, now = new Date() } = {}) {
  const u = usage || {};
  const n = (k) => Math.max(0, Number(u[k]) || 0);
  const price = priceFor(model, now);
  const tokensIn = n('promptTokenCount') + n('toolUsePromptTokenCount');
  const tokensOut = n('candidatesTokenCount') + n('thoughtsTokenCount');
  const paidSearches = Math.max(0, searchesBefore + searches - Math.max(SEARCH.freePerMonth, searchesBefore));
  const usd = (tokensIn * price.inUsd + tokensOut * price.outUsd) / 1e6 + paidSearches * SEARCH.usdPerSearch;
  return Math.ceil(usd * 1e6);
}

// ---- the month's numbers, in ask_counts (bucket = the month's first day)
// spend-usd: millionths of a dollar · spend-searches: grounded searches ·
// spend-calls: answers metered · spend-warned / spend-stopped: 1 once that
// month's message went out (the first to count it to 1 sends it).

// $1 month · $2 key · $3 amount. One atomic upsert that answers the new total.
export const ADD_SQL = `
INSERT INTO ask_counts (bucket, key, n) VALUES ($1::date, $2, $3)
ON CONFLICT (bucket, key) DO UPDATE SET n = ask_counts.n + EXCLUDED.n
RETURNING n`;

// $1 month
export const MONTH_SQL = `
SELECT key, n FROM ask_counts
WHERE bucket = $1::date AND key IN ('spend-usd', 'spend-searches', 'spend-calls', 'spend-warned', 'spend-stopped')`;

// $1 month · $2 key: takes a message's turn back when it couldn't be sent.
export const RELEASE_SQL = 'DELETE FROM ask_counts WHERE bucket = $1::date AND key = $2';

const rowsOf = (r) => (Array.isArray(r) ? r : (r && r.rows) || []);
const monthOf = (now) => `${now.toISOString().slice(0, 7)}-01`;
const MISSING = '42P01'; // undefined_table: db/schema.sql not applied yet
const isMissing = (err) => Boolean(err && err.code === MISSING);
const add = async (query, month, key, amount) => Number(rowsOf(await query(ADD_SQL, [month, key, amount]))[0]?.n);

export async function monthSpend(query, now = new Date()) {
  const month = monthOf(now);
  const n = Object.fromEntries(rowsOf(await query(MONTH_SQL, [month])).map((r) => [r.key, Number(r.n)]));
  return {
    month,
    usd: (n['spend-usd'] || 0) / 1e6,
    calls: n['spend-calls'] || 0,
    searches: n['spend-searches'] || 0,
    warned: Boolean(n['spend-warned']),
    stopped: Boolean(n['spend-stopped']),
  };
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (month) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
const dollars = (usd) => `$${usd.toFixed(2)}`;

// The one line: "Gemini, December 2026: $3.42 of the $50 stop (heads-up at $20), 41 calls".
export function spendLine(s) {
  const state = s.usd >= SPEND.stopUsd ? 'stopped until the 1st' : `heads-up at ${dollars(SPEND.warnUsd)}${s.warned ? ', sent' : ''}`;
  return `Gemini, ${monthName(s.month)}: ${dollars(s.usd)} of the ${dollars(SPEND.stopUsd)} stop (${state}), ${s.calls} call${s.calls === 1 ? '' : 's'}`;
}

const MESSAGES = {
  'spend-warned': (s) => `Festival Navigator has spent ${dollars(s.usd)} on Gemini in ${monthName(s.month)}, past the ${dollars(SPEND.warnUsd)} heads-up. It stops at ${dollars(SPEND.stopUsd)}. Gabby's second looks already wait for next month; crews' own lookups carry on.`,
  'spend-stopped': (s) => `Festival Navigator reached its ${dollars(SPEND.stopUsd)} Gemini stop for ${monthName(s.month)} (${dollars(s.usd)}). Festival lookups and schedule reads are off until the 1st.`,
};

// Kevin's heads-up: the app's Slack hook, the one its Spotify requests
// already reach him on (api/access.js). False when it isn't set (Gabby's desk
// on the Air): the message then waits for the next metered call that can send it.
// A Slack that doesn't answer throws after `waitMs`: somebody is waiting on
// every one of these. And Slack opens no link for a preview, which it would by
// default: a reported note's (api/report.js) is nobody's to visit unasked.
export const SLACK_WAIT_MS = 5000;
export async function slackNotify(text, { waitMs = SLACK_WAIT_MS } = {}) {
  const url = process.env.SLACK_WEBHOOK_URL;
  if (!url) return false;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `🎪 ${text}`, unfurl_links: false, unfurl_media: false }),
    signal: AbortSignal.timeout(waitMs),
  });
  return r.ok;
}

// Sends a month's message once: the first caller to count its key to 1 sends
// it, and hands the turn back if the send fails, so a later call tries again.
async function tell(query, month, key, s, notify) {
  if (!notify || (notify === slackNotify && !process.env.SLACK_WEBHOOK_URL)) return;
  if ((await add(query, month, key, 1)) !== 1) return;
  let sent = false;
  try { sent = await notify(MESSAGES[key](s)); } catch (err) { console.error('gemini-spend: heads-up failed:', err && err.message); }
  if (!sent) await query(RELEASE_SQL, [month, key]);
}

// Adds one answer to the month, then sends whichever message is due and
// unsent. Returns the month's numbers.
export async function recordSpend(query, result, { now = new Date(), notify = slackNotify } = {}) {
  const month = monthOf(now);
  const searches = Math.max(0, Number(result.searches) || 0);
  // Only a search can cross the free 5,000, so only a search needs the count.
  const searchesBefore = searches ? (await add(query, month, 'spend-searches', searches)) - searches : 0;
  await add(query, month, 'spend-calls', 1);
  await add(query, month, 'spend-usd', costOf(result, { searchesBefore, now }));
  const s = await monthSpend(query, now);
  if (!s.warned && s.usd >= SPEND.warnUsd) await tell(query, month, 'spend-warned', s, notify);
  if (!s.stopped && s.usd >= SPEND.stopUsd) await tell(query, month, 'spend-stopped', s, notify);
  return s;
}

// What a person sees when the month is spent. Plain words; the app shows it
// as it is (errorText).
export const STOPPED = 'Lookups are off for the rest of this month. Try again on the 1st.';

// The one way a paid Gemini call is made. Refuses (429, `stopped: true`) once
// the month has reached `stopUsd`; otherwise calls, and meters a good answer
// (a refused call, a 404 or a 429, bills nothing and costs nothing here).
// Before db/schema.sql is applied (no ask_counts), it calls unmetered, as the
// app did before the meter, and says so in the log.
export async function meteredGemini(query, prompt, opts = {}, { stopUsd = SPEND.stopUsd, now = new Date(), notify = slackNotify, call = callGemini } = {}) {
  let metered = true;
  try {
    if ((await monthSpend(query, now)).usd >= stopUsd) return { error: STOPPED, status: 429, stopped: true };
  } catch (err) {
    if (!isMissing(err)) throw err;
    console.error('gemini-spend: ask_counts is missing; db/schema.sql has not been applied');
    metered = false;
  }
  const result = await call(prompt, opts);
  if (metered && !result.error) {
    // The answer is in hand and paid for: a meter that fails now must not
    // take it away from the person who asked.
    try { await recordSpend(query, result, { now, notify }); } catch (err) { console.error('gemini-spend: could not record:', err && err.message); }
  }
  return result;
}
