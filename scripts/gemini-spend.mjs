#!/usr/bin/env node
// What Festival Navigator spent on Gemini, one line a month (api/_lib/gemini-spend.mjs):
//
//   node scripts/gemini-spend.mjs          this month and the one before
//       needs DATABASE_URL
//
//   Gemini, December 2026: $3.42 of the $50.00 stop (heads-up at $20.00), 41 calls
//
// The app's own estimate at Google's list prices. The bill is Google's Spend
// page (aistudio.google.com/spend), which also counts anything else on the key.
import { fileURLToPath } from 'node:url';
import { monthSpend, spendLine } from '../api/_lib/gemini-spend.mjs';

export async function lines(query, now = new Date()) {
  const before = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return [spendLine(await monthSpend(query, now)), spendLine(await monthSpend(query, before))];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  (async () => {
    if (!process.env.DATABASE_URL) { console.error('needs DATABASE_URL in the environment'); process.exitCode = 2; return; }
    const { neon } = await import('@neondatabase/serverless');
    const sql = neon(process.env.DATABASE_URL);
    console.log((await lines((text, params) => sql.query(text, params))).join('\n'));
  })().catch((e) => { console.error(e.message || e); process.exitCode = 1; });
}
