// Preloaded into scripts/season-feed.mjs (node --import) by
// tests/season-feed-run.test.mjs: a whole run with no network. The day is
// SEASON_TODAY, JamBase and Ticketmaster answer from the listings in
// SEASON_APIS (a listing's `search` says which of Ticketmaster's two finds it,
// music unless it says theatre), any other host throws, and the feed's pauses are instant. The
// last line on stderr says which hosts were asked.
import { readFileSync } from 'node:fs';
import { shiftDate } from './test-clock.mjs';

const { jambase, ticketmaster } = JSON.parse(readFileSync(process.env.SEASON_APIS, 'utf8'));
shiftDate(Date.parse(`${process.env.SEASON_TODAY}T18:00:00Z`));
const realTimeout = setTimeout;
globalThis.setTimeout = (fn, _ms, ...a) => realTimeout(fn, 0, ...a);

const asked = new Set();
globalThis.fetch = async (url) => {
  const u = new URL(url), q = u.searchParams;
  asked.add(u.hostname);
  const reply = (body) => ({ ok: true, json: async () => body });
  if (u.hostname === 'api.data.jambase.com') {
    const page = Number(q.get('page') || 1), next = new URL(url);
    next.searchParams.set('page', page + 1);
    return reply({ events: jambase.slice((page - 1) * 100, page * 100), pagination: { nextPage: page * 100 < jambase.length ? String(next) : null } });
  }
  if (u.hostname === 'app.ticketmaster.com') {
    const at = (e) => `${e.dates.start.localDate}T00:00:00Z`;
    const events = ticketmaster.filter((e) => (e.search || 'music') === q.get('classificationName') && at(e) >= q.get('startDateTime') && at(e) < q.get('endDateTime'));
    return reply({ _embedded: { events }, page: { number: 0, totalPages: 1, totalElements: events.length } });
  }
  throw new Error(`no such source: ${u.hostname}`);
};
process.on('exit', () => console.error(`asked: ${[...asked].sort().join(' ')}`));
