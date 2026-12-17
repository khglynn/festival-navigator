#!/usr/bin/env node
// The desk's look at festivals crews added "for everyone" (add yours,
// 2026-12-16; claude-plans/2026-12-16-add-yours/README.md). Meant to run on
// the Air from gabby-fest-upkeep, in its own checkout, the way it runs the
// season feed; that step is the next part, not built yet (NOW.md item 10):
//
//   node scripts/festival-asks.mjs check [--limit N]
//       needs DATABASE_URL (festival_asks) and GEMINI_API_KEY (the second look)
//   node scripts/festival-asks.mjs settle <fest id> published|refused <note>
//
// `check` takes the oldest festivals still waiting (three a run), and for each
// looks the festival up again on its own (scripts/add-festival.mjs's research,
// asked for the lineup alone and for the festival's own site), then holds
// the two side by side:
//   - the same festival: the name, the year, the place, and its dates (a
//     first day within three days when the crew's copy has one; otherwise
//     the months the crew's dates name include the second look's first);
//   - a real one, soon: its own site answers (never a ticket seller or a
//     listings site; any answer but 404 or 410 counts, and one that can't
//     be reached counts a try), and it starts between today and 18 months
//     from now;
//   - not already listed, a name with nothing on the word list, and a short
//     name the list can use (shortName).
// A festival that passes is added with add-festival (its file, its index row,
// the pick-key freeze, its link picture): its facts from the second look
// (forCatalog), under the crew's own id and with the crew's spelling of every
// act, so the picks a crew already made carry over when the list's copy
// takes the place of theirs (js/festivals.js mergeCustoms). A crew's set
// times stand as the crew approved them (a later set-times drop is
// docs/fest-update-runbook.md's job); they and any act only the crew's copy
// has are named in the report, for the PR's review.
// One that fails is settled as refused, with the reason, and so is one the
// second look can't find at all. A look whose answers came back unusable
// counts a try, and so does one that breaks some other way (an answer of the
// wrong shape), so one odd festival never loses the run's report; the third
// try settles it as refused, and the report says refused. A look stopped by
// something that isn't the festival's doing (Gemini failing, the network or
// the database going away, or the desk's share of the month's Gemini money
// spent: SPEND.deskStopUsd in api/_lib/gemini-spend.mjs) counts nothing and
// ends the run; the festival waits for the next one.
// The second look asks DESK_MODEL (stronger than the app's); a key that
// can't reach it falls back to the app's model for the run (a refused call
// bills nothing, so the meter counts nothing), and the report says so
// (fellBack).
// The working tree is left with the adds for the job to commit as one PR; the
// job settles each as published, with the PR's link, once it has opened.
// Before db/schema.sql is applied (no festival_asks), it does nothing.
//
// It prints one JSON report:
//   { added, refused, held, shares, spend, model, fellBack?, stopped?, missing? }
// added: [{ id, name, year, asks, waiting, crewOnly, setTimes }], where
// crewOnly lists acts only the crew's copy had and setTimes says its set
// times went out as the crew approved them. refused and held: [{ id, why }].
// shares: today's copies for everyone ({ shareDay, full }). spend: the
// month's Gemini spend in one line (spendLine). fellBack: the desk's model,
// when the run fell back to the app's. stopped: why the run ended early
// ('spend' when the desk's share of the month is spent, or the Gemini
// failure); missing: true when the tables aren't there yet.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { listAsks, settleAsk, countTry, sharesToday, pruneCounts, missing } from '../api/_lib/add-asks.mjs';
import { meteredGemini, monthSpend, spendLine, SPEND } from '../api/_lib/gemini-spend.mjs';
import { matchFestival, nameKey, yearOf } from '../js/festival-match.mjs';
import { festNameProblems } from '../api/_lib/festival-rules.mjs';
import { nameKey as actKey } from '../api/_lib/festival-research.mjs';
import { addFestival, research as catalogResearch, startsOnOf } from './add-festival.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DAY_MS = 86400000;
const HORIZON_DAYS = 548; // 18 months

// The second look's model: Google's frontier one below its most capable
// (gemini-4-neon, pricing page read 2026-12-17). An exact id, so it can be
// retired; DESK_GEMINI_MODEL overrides it without a code change, and a 404
// falls back to the app's own floating alias (api/_lib/guard.mjs).
export const DESK_MODEL = process.env.DESK_GEMINI_MODEL || 'gemini-4-neon';

// The one more thing the second look is asked for.
export const OFFICIAL_ASK = `
Also include, at the top level: "officialUrl": "<https URL of the festival's own official website, never a ticket seller or listings site>".`;

// Sites that sell tickets or list events: a page there says a festival is on
// sale, not that the festival is real. Matched on the host and its parents.
export const NOT_OFFICIAL = [
  'ticketmaster.com', 'livenation.com', 'axs.com', 'seetickets.us', 'seetickets.com', 'eventbrite.com',
  'stubhub.com', 'vividseats.com', 'seatgeek.com', 'songkick.com', 'bandsintown.com', 'jambase.com',
  'festicket.com', 'dice.fm', 'ra.co', 'residentadvisor.net', 'frontgatetickets.com', 'etix.com',
  'tixr.com', 'universe.com', 'showclix.com', 'do512.com', 'wikipedia.org', 'facebook.com',
  'instagram.com', 'x.com', 'twitter.com', 'tiktok.com', 'reddit.com', 'musicfestivalwizard.com',
  'festivalsunited.com', 'edmtrain.com', 'everfest.com', 'vertexaisearch.cloud.google.com',
];

// Words a festival's name never needs; the gate's review of the PR is the
// wider net. Whole words only.
const WORD_LIST = ['fuck', 'shit', 'cunt', 'nigger', 'nigga', 'faggot', 'fag', 'retard', 'kike', 'spic', 'chink', 'whore', 'slut', 'porn', 'nazi', 'hitler'];

export function officialProblem(url) {
  let u;
  try { u = new URL(String(url || '')); } catch { return 'no site of its own came back'; }
  if (u.protocol !== 'https:') return 'its site is not https';
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (NOT_OFFICIAL.some((d) => host === d || host.endsWith(`.${d}`))) return `${host} sells tickets or lists events; it is not the festival's own site`;
  return null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// The months a free-text date names ("Sep 30-Oct 2, 2027" is 9 and 10).
export function monthsIn(text) {
  const found = new Set();
  for (const m of String(text || '').toLowerCase().matchAll(/\b([a-z]{3})[a-z]*\.?/g)) {
    const i = MONTHS.indexOf(m[1]);
    if (i !== -1) found.add(i + 1);
  }
  return found;
}

const words = (text) => new Set(nameKey(text).split(' ').filter((w) => w.length > 1 && !/^[a-z]{2}$/.test(w) && !/^\d+$/.test(w)));
const day = (iso) => Date.parse(`${iso}T00:00:00Z`);

// Why the crew's copy and the second look are not the same festival, soon,
// with a real site; [] when they are. `today` is YYYY-MM-DD.
export function problems(crew, fresh, { today, index = [] } = {}) {
  const why = [];
  const asListed = (doc) => `${doc.name || ''} ${doc.year || ''}`.trim();
  if (!matchFestival(asListed(crew), [{ id: 'fresh', name: fresh.name, year: fresh.year, status: 'lineup' }])) {
    why.push(`the second look found "${asListed(fresh)}", not "${asListed(crew)}"`);
  }
  if (yearOf(crew.year) && yearOf(fresh.year) && yearOf(crew.year) !== yearOf(fresh.year)) why.push('the year differs');
  const a = words(crew.location); const b = words(fresh.location);
  if (a.size && b.size && ![...a].some((w) => b.has(w))) why.push(`the place differs ("${crew.location}" and "${fresh.location}")`);
  const freshStart = startsOnOf(fresh);
  const crewStart = startsOnOf(crew);
  if (!freshStart) why.push('the second look found no first day');
  else {
    if (crewStart && Math.abs(day(crewStart) - day(freshStart)) > 3 * DAY_MS) why.push(`the first day differs (${crewStart} and ${freshStart})`);
    // A crew's copy rarely carries a first day (the app keeps one only with
    // set times), so its dates are text: the months it names must include
    // the second look's first month. The list's dates are then held to the
    // checked first day (datesFor), never the crew's text on its own.
    if (!crewStart) {
      const months = monthsIn(crew.dates);
      const first = Number(freshStart.slice(5, 7));
      if (months.size && !months.has(first)) why.push(`the dates differ ("${crew.dates}" and ${freshStart})`);
    }
    if (day(freshStart) < day(today)) why.push('it has already started');
    if (day(freshStart) > day(today) + HORIZON_DAYS * DAY_MS) why.push('it is more than 18 months away');
  }
  const site = officialProblem(fresh.officialUrl);
  if (site) why.push(site);
  const listed = index.find((f) => f.id === crew.id) || matchFestival(asListed(crew), index.filter((f) => f.kind !== 'season'));
  if (listed) why.push(`the list already has ${listed.name} ${listed.year}`);
  const name = nameKey(`${crew.name} ${fresh.name}`).split(' ');
  if (name.some((w) => WORD_LIST.includes(w))) why.push('the name has a word on the word list');
  return why;
}

// The crew's acts the second look didn't find: kept, and named in the report.
export function crewOnlyActs(crew, fresh) {
  const found = new Set((Array.isArray(fresh.artists) ? fresh.artists : []).filter((x) => x && typeof x.name === 'string').map((x) => actKey(x.name)));
  return (Array.isArray(crew.artists) ? crew.artists : []).map((x) => x && x.name).filter((n) => typeof n === 'string' && !found.has(actKey(n)));
}

// The dates the list prints, held to the first day it was checked against
// (2026-12-17, the #128 review's rounds 2 and 3: choosing between the crew's
// text and the second look's twice let a date that disagreed with the first
// day through). A text that names the first day's month and its day of the
// month stands, being the fuller line ("May 7-9, 2027"); anything else, or
// none, is written from the first day itself ("Starts May 21, 2027"). So no
// free text reaches the list unless it agrees with the checked day.
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function datesFor(text, startsOn) {
  const month = Number(startsOn.slice(5, 7));
  const dayOf = Number(startsOn.slice(8, 10));
  const year = startsOn.slice(0, 4);
  if (typeof text === 'string' && text.trim()) {
    const t = text.trim();
    const days = new Set([...t.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\b/gi)].map((m) => Number(m[1])));
    const years = [...t.matchAll(/\b(20\d\d)\b/g)].map((m) => m[1]);
    if (monthsIn(t).has(month) && days.has(dayOf) && years.every((y) => y === year)) return t;
  }
  return `Starts ${MONTH_NAMES[month - 1]} ${dayOf}, ${year}`;
}

// What goes on the list. Everything the list states about the festival
// comes from the second look, the checked answer: its first day and dates,
// place, zone, the page to watch and its days. The crew's copy gives its id
// and its spelling of every act (so the picks a crew made carry over), its
// grid (set times it approved, which the second look isn't asked for), and
// acts the second look didn't find, which are kept so no pick is stranded
// and listed in the report (crewOnly) for the PR's review to see. Acts are
// matched the way the app matches a schedule to a lineup (case, accents,
// spacing and a billing extra set aside), so "Tiesto" never joins "Tiësto".
// Nothing else of the crew's rides along: no subtitle, links, activities or
// notes it wrote.
const CREW_KEEPS = ['id', 'name', 'year', 'status', 'artists', 'days', 'dayMeta', 'accent'];
export function forCatalog(crew, fresh) {
  const doc = {};
  for (const k of CREW_KEEPS) if (crew[k] !== undefined) doc[k] = JSON.parse(JSON.stringify(crew[k]));
  const crewStart = startsOnOf(crew);
  doc.startsOn = crewStart || startsOnOf(fresh);
  // A grid's first day is the crew's dayMeta, checked within three days of
  // the second look's; with no grid, it is the second look's. Either way the
  // printed dates agree with it (datesFor), from whichever text does.
  doc.dates = datesFor(crewStart ? crew.dates : fresh.dates, doc.startsOn);
  const location = fresh.location || crew.location;
  if (location) doc.location = location;
  if (!doc.days) delete doc.dayMeta;
  if (!doc.dayMeta && fresh.dayMeta) doc.dayMeta = fresh.dayMeta;
  for (const k of ['timezone', 'watchUrl']) {
    const v = fresh[k] || (doc.days ? crew[k] : undefined);
    if (v) doc[k] = v;
  }
  const seen = new Set((doc.artists || []).map((x) => actKey(String((x && x.name) || ''))));
  doc.artists = [...(doc.artists || [])];
  for (const x of Array.isArray(fresh.artists) ? fresh.artists : []) {
    if (!x || typeof x.name !== 'string' || !x.name.trim()) continue;
    const key = actKey(x.name);
    if (seen.has(key)) continue;
    doc.artists.push({ name: x.name.trim(), ...(x.day && !doc.days && doc.dayMeta ? { day: x.day } : {}) });
    seen.add(key);
  }
  doc.meta = {
    ...(crew.meta?.researchedAt ? { researchedAt: crew.meta.researchedAt } : {}),
    note: 'Added for everyone from a crew\'s add (add yours): the festival\'s facts from a second look on its own, the crew\'s spelling of every act; acts the second look found that the crew\'s copy lacked were added.',
    sources: [...new Set([...(Array.isArray(fresh.meta?.sources) ? fresh.meta.sources : []), ...(fresh.officialUrl ? [fresh.officialUrl] : [])])],
  };
  const name = shortName(crew.name, fresh.name);
  if (name) doc.name = name;
  return doc;
}

// The list's names are short and tight (festNameProblems: the name people
// say, at most 20 characters, never ending in "Festival"), while a crew's
// copy is named the way its site names it. The crew's name, then the second
// look's, each as it is and with a trailing "Music & Arts Festival" taken
// off; the first that fits, or null when none does (refused, to be named by
// hand). Picks are keyed by the festival's id and the acts, so a new name
// loses none.
const TRAILING_FESTIVAL = /(?:\s+(?:music|arts?|and|&|\+|film|food|wine|beer|camping))*\s+festival\s*$/i;
export function shortName(crewName, freshName) {
  for (const n of [crewName, freshName]) {
    if (typeof n !== 'string' || !n.trim()) continue;
    for (const c of [n.trim(), n.replace(TRAILING_FESTIVAL, '').trim()]) {
      if (c && !festNameProblems(c).length) return c;
    }
  }
  return null;
}

// Whether the festival's own site is there: true when it answers at all (a
// page behind a bot check answers 403 to a script, and is still a site),
// false when it says the page is gone (404, 410), and null when it can't be
// reached (a timeout, a network failure), which counts a try rather than
// refusing a festival for one bad minute.
async function siteAnswers(url) {
  try {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'festival-navigator desk (a check that the festival\'s own site is up)' } });
    return r.status !== 404 && r.status !== 410;
  } catch { return null; }
}

// An error from the wire, not from what came back: fetch's own failure, a
// timeout, a socket or name lookup that failed (Node's codes, on the error or
// its cause), or the database's driver losing its connection.
const TRANSPORT_CODES = /^(ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EPIPE|ENETUNREACH|EHOSTUNREACH|UND_ERR)/;
export function transport(e) {
  if (!e || typeof e !== 'object') return false;
  if (e.name === 'AbortError' || e.name === 'TimeoutError') return true;
  const codes = [e.code, e.cause && e.cause.code].filter((c) => typeof c === 'string');
  if (codes.some((c) => TRANSPORT_CODES.test(c))) return true;
  return /\bfetch failed\b|network|socket hang up|connection (?:terminated|refused|reset)/i.test(String(e.message || ''));
}

// add-festival's refusal, whole: its first line is a header ("<id>: not
// added —") and the reasons follow it.
const sayNo = (out) => String(out || '').split('\n').map((l) => l.trim()).filter(Boolean).join(' ').slice(0, 280);

// The whole look, with every outside thing handed in so the suite can run it.
// `lookUp(name, { model, gemini, grid })` is research's shape
// (scripts/add-festival.mjs); `model` null means the app's own, `gemini` the
// metered call, stopping at the desk's share of the month (SPEND.deskStopUsd),
// and `grid` is always false: the desk keeps the crew's set times and never
// the second look's, so it asks for the lineup alone (a shorter answer, cut
// off less, so cheaper). `callGemini` and `notify` stand in for Google and
// Slack in the suite (undefined: the real ones).
export async function check({ query, lookUp, add, answers = siteAnswers, today, limit = 3, root = ROOT, now = new Date(), model = DESK_MODEL, callGemini, notify }) {
  const index = JSON.parse(readFileSync(join(root, 'data', 'festivals', 'index.json'), 'utf8'));
  const report = { added: [], refused: [], held: [], model };
  const call = (prompt, opts) => meteredGemini(query, prompt, opts, { stopUsd: SPEND.deskStopUsd, now, ...(callGemini ? { call: callGemini } : {}), ...(notify !== undefined ? { notify } : {}) });
  const readSpend = async () => { report.spend = spendLine(await monthSpend(query, now)); };
  let asks;
  try {
    report.shares = await sharesToday(query, now);
    const month = await monthSpend(query, now);
    report.spend = spendLine(month);
    const spent = month.usd >= SPEND.deskStopUsd;
    if (spent) report.stopped = 'spend';
    asks = spent ? [] : await listAsks(query, limit);
  } catch (e) {
    if (missing(e)) return { ...report, missing: true };
    throw e;
  }
  const scratch = mkdtempSync(join(tmpdir(), 'festival-asks-'));
  const STOP = Symbol('stop');
  const tryAgain = async (id, why) => {
    const t = await countTry(query, id, why);
    (t && t.status === 'refused' ? report.refused : report.held).push({ id, why });
  };

  const lookAt = async (ask) => {
    const id = ask.fest_id;
    const crew = { ...ask.doc, id };
    const name = `${crew.name} ${yearOf(crew.year) ? `20${yearOf(crew.year)}` : ''}`.trim();
    let fresh;
    try {
      try {
        fresh = await lookUp(name, { model: report.model, gemini: call, grid: false });
      } catch (e) {
        // A key that can't reach the desk's model: the app's, for the rest of
        // the run (Google bills no 404, so the meter counted nothing). The
        // report says so (fellBack): the second look is then the same model
        // as the crew's, so the Air's line names it.
        if (e.kind !== 'service' || e.upstream !== 404 || report.model === null) throw e;
        report.fellBack = report.model;
        report.model = null;
        fresh = await lookUp(name, { model: null, gemini: call, grid: false });
      }
    } catch (e) {
      const why = String(e.message || e).slice(0, 200);
      if (e.kind === 'notFound') {
        await settleAsk(query, id, 'refused', `the second look couldn't find it: ${why}`);
        report.refused.push({ id, why });
        return null;
      }
      if (e.kind === 'unusable') return tryAgain(id, `the second look failed: ${why}`);
      if (e.kind !== 'service' && e.kind !== 'capped') throw e;
      // Not the festival's doing: it waits, untouched, and the run ends.
      report.held.push({ id, why });
      report.stopped = e.kind === 'capped' ? 'spend' : why;
      return STOP;
    }
    if (!fresh || typeof fresh !== 'object' || Array.isArray(fresh)) return tryAgain(id, 'the second look answered something that is not a festival');
    const why = problems(crew, fresh, { today, index });
    if (!why.length && !shortName(crew.name, fresh.name)) why.push(`its name ("${crew.name}") needs shortening by hand: the list's names are at most 20 characters, never ending in "Festival"`);
    if (!why.length) {
      const site = await answers(fresh.officialUrl);
      if (site === null) return tryAgain(id, `its site (${fresh.officialUrl}) couldn't be reached`);
      if (!site) why.push(`its site (${fresh.officialUrl}) says the page is gone`);
    }
    if (why.length) {
      await settleAsk(query, id, 'refused', why.join('; '));
      report.refused.push({ id, why: why.join('; ') });
      return null;
    }
    const file = join(scratch, `${id}.json`);
    const doc = forCatalog(crew, fresh);
    writeFileSync(file, JSON.stringify(doc, null, 2) + '\n');
    const argv = ['--from', file, ...(doc.artists.length ? [] : ['--watch', doc.watchUrl || fresh.officialUrl])];
    const { code, out } = await add(argv, { root });
    if (code !== 0) {
      // add-festival puts every file back when it says no.
      await settleAsk(query, id, 'refused', `add-festival said no: ${sayNo(out)}`);
      report.refused.push({ id, why: sayNo(out) });
      return null;
    }
    report.added.push({
      id, name: doc.name, year: doc.year, asks: ask.asks, waiting: doc.artists.length === 0,
      // For the PR and its line: what went out on the crew's word alone.
      crewOnly: crewOnlyActs(crew, fresh), setTimes: Boolean(doc.days && Object.keys(doc.days).length),
    });
    index.push({ id, name: doc.name, year: doc.year, status: doc.status });
    return null;
  };

  for (const ask of asks) {
    let step;
    try {
      step = await lookAt(ask);
    } catch (e) {
      const why = String(e.message || e).slice(0, 160);
      // The network or the database going away mid-look is an outage, not
      // the festival's doing: it waits untouched, and the run ends, the way
      // a Gemini failure does.
      if (transport(e)) {
        report.held.push({ id: ask.fest_id, why });
        report.stopped = why;
        break;
      }
      // Anything else odd about this one (an answer of the wrong shape): it
      // waits with a try counted (its last try refuses it, and says so), and
      // the run goes on, so the report of what was already added still prints.
      try { await tryAgain(ask.fest_id, `the desk's look broke: ${why}`); } catch { report.held.push({ id: ask.fest_id, why }); }
      continue;
    }
    if (step === STOP) break;
  }
  try { report.shares = await sharesToday(query, now); await readSpend(); } catch { /* the opening read stands */ }
  try { await pruneCounts(query, now); } catch { /* next run prunes */ }
  return report;
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  if (!process.env.DATABASE_URL) return { code: 2, out: 'needs DATABASE_URL in the environment' };
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(process.env.DATABASE_URL);
  const query = (text, params) => sql.query(text, params);
  if (cmd === 'settle') {
    const [id, status, ...note] = rest;
    if (!id || !['published', 'refused'].includes(status)) return { code: 2, out: 'usage: settle <fest id> published|refused <note>' };
    return (await settleAsk(query, id, status, note.join(' '))) ? { code: 0, out: `${id}: ${status}` } : { code: 1, out: `${id} is not waiting` };
  }
  if (cmd === 'check') {
    const i = rest.indexOf('--limit');
    const limit = i === -1 ? 3 : Math.max(1, Math.min(10, Number(rest[i + 1]) || 3));
    const report = await check({
      query, limit, today: new Date().toISOString().slice(0, 10),
      lookUp: (name, opts) => catalogResearch(name, OFFICIAL_ASK, opts),
      add: (args, opts) => addFestival(args, opts),
    });
    return { code: 0, out: JSON.stringify(report) };
  }
  return { code: 2, out: 'usage: node scripts/festival-asks.mjs check [--limit N] | settle <fest id> published|refused <note>' };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).then(({ code, out }) => {
    console.log(out);
    process.exitCode = code;
  }, (e) => { console.error(e.message || e); process.exitCode = 1; });
}
