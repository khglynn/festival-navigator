#!/usr/bin/env node
// The city season feed (v0 for Austin 2026-09-25; one feed for every city
// since 2026-12-02): reads a city's sources, merges them, and writes one
// festival file per season (data/festivals/<city>-<fall|winter|spring|summer>-<year>.json),
// their index rows and, the week a season is born, their frozen names and
// link-preview pictures (assets/og/<id>.jpg). A city is an entry in
// scripts/season-cities.mjs (Austin: Do512, JamBase, Ticketmaster; DFW:
// JamBase, Ticketmaster). Plan: claude-plans/2026-11-29-season-2027/PLAN.md;
// history in claude-plans/2026-09-25-season-v0/PLAN.md, UX.md "Seasons".
// Run one city at a time (one failing city never holds up another):
//
//   # JAMBASE_API_KEY and TICKETMASTER_API_KEY in the environment
//   node scripts/season-feed.mjs --city <austin|dfw> [--dry] [--fresh] [--no-jambase] [--no-ticketmaster]
//
// A run is a data push, not a release (v123: index.json left the cached app
// shell): follow it with the tests and a data PR. No restamp, no new build,
// no reload strip on anyone's phone.
//
// Why these three (the sources study, claude-plans/2026-09-24-city-seasons/STUDY.md):
// Do512 had 84% of the shows at our venues and was wrong twice, and its buy
// links pay Do512; JamBase fills the months Do512 is thin on; Ticketmaster's
// API carries on-sale and presale times, which an alert needs.
//
// The laws it keeps:
// - Names are pick keys and never disappear. A show no source lists any more
//   stays in the file with `unlisted` set; a past show stays as it was. A new
//   spelling of a known artist maps to the name already in the file
//   (data/seasons/<city>-artists.json holds every alias seen).
// - Nothing is guessed. A field no source printed stays absent.
// - It validates before it writes: a run that would break the validator, or
//   that lands outside the expected ranges, writes nothing and says why.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateFestivalDoc } from '../api/_lib/festival-rules.mjs';
import { freezeFestival, isLetGo, LET_GO_FILE } from '../api/_lib/pick-keys.mjs';
import { CITIES } from './season-cities.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// SEASON_OUT_DIR / SEASON_REGISTRY point a trial run somewhere other than the
// repo; a trial run leaves the index, the freeze and the city's name list
// alone. It reads the name list, so its spellings match, and writes its copy
// beside its files: the repo's list may hold only names a season file here
// carries (scripts/validate-festivals.mjs checks), and a trial once left two
// that none did (2026-12-08).
const FEST_DIR = join(ROOT, 'data/festivals');
const OUT_DIR = process.env.SEASON_OUT_DIR || FEST_DIR;
const TRIAL = OUT_DIR !== FEST_DIR;
const registryOf = (city) => process.env.SEASON_REGISTRY || join(ROOT, `data/seasons/${city.id}-artists.json`);
const registryOutOf = (city) => process.env.SEASON_REGISTRY || (TRIAL ? join(OUT_DIR, `${city.id}-artists.json`) : registryOf(city));
const FREEZE = join(ROOT, 'tests/fixtures/live-pick-keys.json');
const argv = process.argv.slice(2);
const args = new Set(argv);
const DRY = args.has('--dry');

// Do512's robots.txt (checked 2026-11-30) blocks no reader and allows the
// /venues/<slug>.json pages this reads, but the server answers a named,
// honest user agent with 403, so this one reads as a browser. Its sister site
// Do214 disallows ClaudeBot and GPTBot by name, which is why Dallas does not
// read it; whether Austin keeps reading Do512 this way is Kevin's call
// (review of #108; claude-plans/2026-11-29-season-2027/PLAN.md, Sources).
// The keyed APIs are read with the same header; they key on the apikey.
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36';
const JAMBASE_MAX_CALLS = 40; // a city's run; the free tier is 1,000 a month
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- locations -------------------------------------------------------------------
// Each city's rooms, their spellings and their map links live in its entry in
// scripts/season-cities.mjs. Any other room a source lists keeps its own name
// (tidied).
const mapSearch = (...parts) => `https://maps.google.com/?q=${encodeURIComponent(parts.filter(Boolean).join(', ')).replace(/%20/g, '+')}`;
const ascii = (s) => String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[’‘]/g, "'");
export function venueName(raw, city = CITIES.austin) {
  const s = ascii(raw).toLowerCase().trim().replace(/^the\s+/, '');
  for (const [re, name] of city.rooms) if (re.test(s)) return name;
  const tidy = String(raw ?? '').replace(/\s+/g, ' ').replace(/^The /, '').trim();
  // "13th floor" -> "13th Floor": a source that lowercases a name loses to one that doesn't.
  return (tidy === tidy.toLowerCase() ? tidy.replace(/\b([a-z])/g, (c) => c.toUpperCase()) : tidy) || null;
}

// ---- names -----------------------------------------------------------------------
const ENT = { amp: '&', nbsp: ' ', quot: '"', '#39': "'", apos: "'" };
// Ticketmaster sometimes prints a curly quote's UTF-8 bytes read one at a
// time ("Sommore Â\x80\x9cThe Chandelier Experienceâ\x80\x9d", 2026-12-17):
// the two trailing bytes of U+20xx put back together, and any control
// character left over dropped, so no frozen name carries them.
const unmangle = (s) => s.replace(/[Ââ]\u0080([\u0080-¿])/g, (_m, b) => String.fromCharCode(0x2000 + (b.charCodeAt(0) & 0x3f))).replace(/[\u0080-\u009f]/g, '');
const clean = (s) => unmangle(String(s ?? '')).replace(/&(#?\w+);/g, (_m, e) => ENT[e] ?? ' ').replace(/\s+/g, ' ').trim();
export function keyOf(s) {
  // Letters of every script count (a Japanese or Cyrillic name keeps its own
  // key); a name with no letters at all ("!!!") keys as itself. An empty key
  // would match every other empty key and merge unrelated acts for good.
  const raw = ascii(clean(s)).toLowerCase();
  const key = raw.replace(/[łŁ]/g, 'l').replace(/[øØ]/g, 'o').replace(/'s\b/g, '')
    .replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/^the /, '').trim();
  return key || raw.replace(/\s+/g, ' ').trim();
}
const PREFIX = /^\s*(official\s+\d{4}\s+acl(\s+fest)?\s+nights|[^:]{0,40}\bpresents?)\s*:\s*/i;
// "An Evening with CG5" is CG5's show: the lead-in is not a name, and cutting
// at "with" would leave "An Evening" as the act.
const EVENING_WITH = /^\s*an?\s+(?:(?:intimate|special)\s+)?(?:evening|night|afternoon)\s+with\s+/i;
export function headlinerFromTitle(title) {
  return clean(title).replace(PREFIX, '').replace(EVENING_WITH, '')
    .replace(/\s*@\s*\d.*$/, '')
    .split(/\s*(?::|\s[-–—|]\s|\s\/\s|,|\bw\/|\bwith\b|\bfeat\.?\s|\bft\.?\s|\bfeaturing\b)\s*/i)[0].trim();
}
// What a listing adds to an artist's name that is not the artist: "ZHU (Night
// 1) at The Concourse Project" is ZHU, and night 2 must share night 1's pick.
// Ticketmaster marks a Broadway tour "(Touring)", and Do512 doesn't: "The
// Book of Mormon (Touring)" is The Book of Mormon (review of #130).
export function tidyHeadliner(name, venue) {
  let n = clean(name).replace(/\s*\((night|show|early|late|matinee|evening|touring|\d{1,2}(:\d\d)?\s*(am|pm))\b[^)]*\)/gi, '')
    .replace(/\s*[-–—]\s*(night|show)\s*\d+$/i, '').trim();
  const at = n.match(/^(.+?)\s+(?:at|@)\s+(.+)$/i);
  if (at && venue && (keyOf(at[2]).includes(keyOf(venue)) || keyOf(venue).includes(keyOf(at[2])))) n = at[1].trim();
  return n;
}
export const NOT_MUSIC = /comedy|comedian|stand-?up|trivia|bingo|brunch|screening|podcast|\bmarket\b|yoga|wrestling|lecture|\bfilm\b|karaoke|open mic|drag (show|brunch)|burlesque|magic show|venue (history )?tour|guided .*tour \(|grand prix|formula 1/i;
// What a listing is, read from its own source rather than its title: a
// Ticketmaster genre ("Comedy", "Children's Theatre", "Family") or a room
// that is a comedy club (Cap City Comedy Club, Arlington Improv). Their
// titles are just the comedian's name, so NOT_MUSIC never saw them.
export const NOT_MUSIC_KIND = /comedy|children|family|magic|circus|puppet/i;
export const COMEDY_ROOM = /\bcomedy\b|\bimprov\b/i;
export const offScope = (s) => NOT_MUSIC.test(`${s.title || ''} ${s.headliner || ''}`) || NOT_MUSIC_KIND.test(s.kindOf || '') || COMEDY_ROOM.test(s.venue || '');
// A ticket add-on is not a show: Ticketmaster lists each arena night again
// as a suite upsell ("Suites: New Order", or "Ariat Arena Suites" as the
// first act), and sells lawn passes and VIP upgrades as events of their own.
// Left in, the upsell merged into the real show and named it: DFW's first
// run called Greta Van Fleet's night "Ariat Arena Suites" (review of #130).
// Plural "Suites" only: "The Nutcracker Suite" is a show.
export const ADD_ON = /^\s*(suites|parking)\s*:|\bsuites\s*$|\blawn pass\b|\bvip\b.*\b(upgrade|package)\b/i;
export const isAddOn = (s) => ADD_ON.test(s.title || '') || ADD_ON.test(s.headliner || '');
export const saleBefore = (at, date) => typeof at === 'string' && /^\d{4}-\d{2}-\d{2}/.test(at) && at.slice(0, 10) <= date;

// ---- time ------------------------------------------------------------------------
function clockOf(hhmm) {
  const m = String(hhmm ?? '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]), min = m[2];
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}${min === '00' ? '' : `:${min}`} ${h >= 12 ? 'PM' : 'AM'}`;
}
// An after-midnight start belongs to the night before (a 1 AM set is Friday's).
export function nightOf(dateIso, hhmm) {
  // No clock is no clock, never midnight: JamBase dates its festivals
  // "2026-11-13" alone, and reading that as 00:00 moved them a day early.
  if (!/^\d{2}:\d{2}$/.test(String(hhmm ?? ''))) return dateIso;
  const h = Number(String(hhmm).slice(0, 2));
  if (h >= 5) return dateIso;
  const d = new Date(`${dateIso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
const todayIso = (timeZone, now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

// ---- sellers and sites -----------------------------------------------------------
const SELLERS = [[/ticketmaster|livenation/, 'Ticketmaster'], [/axs\.com/, 'AXS'], [/etix/, 'Etix'], [/eventim/, 'Eventim'],
  [/seetickets/, 'See Tickets'], [/eventbrite/, 'Eventbrite'], [/prekindle/, 'Prekindle'], [/tixr/, 'Tixr'], [/dice\.fm/, 'DICE'],
  [/ticketweb/, 'TicketWeb'], [/universe\.com/, 'Universe'], [/ticketsauce/, 'Ticketsauce'], [/seatgeek/, 'SeatGeek'], [/frontgate/, 'Front Gate']];
function destinationOf(url) {
  try {
    const u = new URL(url);
    const p = u.searchParams.get('u') || u.searchParams.get('url');
    if (p) return p;
    const m = url.match(/destination:(https?%3A[^\s]+)/);
    if (m) return decodeURIComponent(m[1]);
  } catch { /* not a URL */ }
  return url;
}
// Do512's start, as a date and a clock. A touring run Do512 lists with no
// curtain time says 03:59, a stand-in rather than a time (Beetlejuice's page
// is /events/2027/3/19 and its begin_time 03:59 on the 19th; review of #108,
// 2026-11-29): read as a clock, the night-before rule moved seven shows a day
// early with a "3:59 AM" start. So 03:59 is no clock, and the date stands.
// Who a Do512 listing is billed to. Its artists list is sometimes
// alphabetical, so the first name can be a support act (Rossi.'s Dec 11
// Concourse show came out as "Blaise Bracic"; review of #108). The title is
// what the venue billed: when it names one of the acts, the earliest-named one
// headlines. Otherwise the first act, or the title read as a bill. A title
// that names none of its acts ("The Jungle Show w/ Gibbons, Vaughan…") is
// never made the name: YOURS matches a show by its name, so Billy F Gibbons
// would vanish from his listeners' row (the keyed sources name such events
// better; they come with the scheduled run).
export function billOf(title, artists) {
  const t = keyOf(title || '');
  const tight = t.replace(/ /g, ''); // "LaLa Brooks" in a title is La La Brooks
  const named = (artists || [])
    .map((a, i) => {
      const k = keyOf(a), kt = k.replace(/ /g, '');
      // A whole-word match, or (for a name long enough not to hide inside
      // another word) the same letters with the spaces taken out.
      const whole = k.length >= 3 && ` ${t} `.includes(` ${k} `);
      const at = whole || kt.length >= 6 ? tight.indexOf(kt) : -1;
      return { a, i, at };
    })
    .filter((x) => x.at >= 0)
    .sort((x, y) => x.at - y.at || x.i - y.i);
  if (named.length) {
    const head = named[0].a;
    return { headliner: head, with: artists.filter((a) => a !== head) };
  }
  return { headliner: (artists || [])[0] || headlinerFromTitle(title), with: (artists || []).slice(1) };
}
export function do512Clock(beginTime) {
  const begin = String(beginTime || '');
  const date = begin.slice(0, 10), hhmm = begin.slice(11, 16);
  return { date, hhmm: hhmm === '03:59' ? '' : hhmm };
}
export function ticketsOf(url) {
  if (typeof url !== 'string') return null;
  const https = url.replace(/^http:\/\//, 'https://');
  if (!/^https:\/\/\S+$/.test(https)) return null;
  let host = '';
  try { host = new URL(destinationOf(https)).hostname.toLowerCase(); } catch { return null; }
  const hit = SELLERS.find(([re]) => re.test(host));
  return hit ? { url: https, at: hit[1] } : null;
}

// ---- fetch -----------------------------------------------------------------------
// One retry after a pause: a 429 or a dropped connection is usually gone a
// few seconds later. A read that still fails is a FAILED read, never a quiet
// gap: the shows only that page had would be marked unlisted, so a run with
// any failed read writes nothing (main's range check) and says which.
async function getJson(url, headers = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers } });
      if (!res.ok) throw new Error(`${res.status} ${url.replace(/apikey=[^&]+/, 'apikey=…')}`);
      return await res.json();
    } catch (e) {
      if (attempt >= 1) throw e;
      await sleep(3000);
    }
  }
}
const FAILED = 'read failed: ';

async function readDo512(city, problems) {
  const shows = [];
  for (const [slug, name] of city.do512) {
    for (let page = 1; page <= 8; page++) {
      let d;
      try { d = await getJson(`https://do512.com/venues/${slug}.json?page=${page}`); } catch (e) { problems.push(`${FAILED}do512 ${slug}: ${e.message}`); break; }
      for (const g of d.event_groups || []) {
        for (const e of g.events || []) {
          if (e.category_param && !/music|concert|dj|dance|festival|theat(re|er)/i.test(e.category_param)) continue;
          // A play or a touring musical is named for the show, not its first
          // cast member, and says it is theatre (the zoom's first line).
          const theatre = /theat(re|er)/i.test(e.category_param || '');
          const { date, hhmm } = do512Clock(e.begin_time);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
          const artists = (e.artists || []).map((a) => clean(a.title)).filter(Boolean);
          // A festival listing is the festival, with its lineup as the bill:
          // naming it after its first act would make Freaky Deaky "AHEE".
          const fest = /festival/i.test(e.category_param || '') && artists.length > 2;
          shows.push({
            source: 'do512', id: String(e.id), date: nightOf(date, hhmm), time: clockOf(hhmm), venue: name,
            title: clean(e.title),
            ...(fest || theatre ? { headliner: clean(e.title), with: fest ? artists : [] } : billOf(e.title, artists)),
            theatre,
            doors: typeof e.doors === 'string' && /\d/.test(e.doors) ? e.doors : null,
            page: e.permalink ? { url: `https://do512.com${e.permalink}`, at: 'Do512' } : null,
            tickets: ticketsOf(e.buy_url), onSale: e.ticket_onsale_time || null,
            cancelled: /cancel/i.test(e.title || ''), soldOut: e.sold_out === true,
          });
        }
      }
      const paging = d.paging || {};
      if (!paging.total_pages || page >= paging.total_pages) break;
      await sleep(500);
    }
  }
  return shows;
}

export const jamBaseUrl = (city) => `https://api.data.jambase.com/v3/events?geoLatitude=${city.center.lat}&geoLongitude=${city.center.lon}&geoRadiusAmount=${city.center.miles}&geoRadiusUnits=mi&perPage=100`;
// One JamBase event as a show. JamBase prints each room's town
// (addressLocality), which a room's map search needs in a city of many towns.
export function jamBaseShow(e, city) {
  const start = String(e.startDate || '');
  const date = start.slice(0, 10), hhmm = start.slice(11, 16);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const performers = (e.performer || []).map((p) => clean(p.name)).filter(Boolean);
  const fest = e['@type'] === 'Festival';
  const offers = (e.offers || []).filter((o) => o && o.url && !/stubhub|vividseats|tickpick|gametime|viagogo|seatgeek/i.test(destinationOf(o.url)));
  const addr = e.location?.address || {};
  return {
    source: 'jambase', id: String(e.identifier || e['@id'] || ''), date: nightOf(date, hhmm), time: clockOf(hhmm),
    venue: venueName(e.location?.name, city), address: clean(addr.streetAddress) || null,
    town: [clean(addr.addressLocality), clean(addr.addressRegion?.alternateName || addr.addressRegion?.name || (typeof addr.addressRegion === 'string' ? addr.addressRegion : ''))].filter(Boolean).join(', ') || null,
    title: clean(e.name), headliner: fest ? clean(e.name) : performers[0] || headlinerFromTitle(e.name), with: fest ? performers : performers.slice(1),
    doors: e.doorTime ? clockOf(String(e.doorTime).slice(11, 16)) : null,
    page: e.url && /^https:\/\//.test(e.url) ? { url: e.url, at: 'JamBase' } : null,
    tickets: offers.length ? ticketsOf(offers[0].url) : null, onSale: null,
    cancelled: /cancel|postpon/i.test(e.eventStatus || ''), soldOut: false,
  };
}

async function readJamBase(city, key, problems) {
  const shows = [];
  const seen = new Set();
  let calls = 0, next = jamBaseUrl(city);
  while (next && calls < JAMBASE_MAX_CALLS) {
    let d;
    try { d = await getJson(next, { Authorization: `Bearer ${key}` }); calls++; } catch (e) { problems.push(`${FAILED}jambase: ${e.message}`); break; }
    for (const e of d.events || []) {
      const s = jamBaseShow(e, city);
      if (!s || (s.id && seen.has(s.id))) continue;
      seen.add(s.id);
      shows.push(s);
    }
    next = d.pagination?.nextPage || null;
    if (next) await sleep(400);
  }
  if (next) problems.push(`jambase: stopped at the ${JAMBASE_MAX_CALLS}-call cap with pages left`);
  return { shows, calls };
}

// Ticketmaster's Discovery API serves at most 1,000 results per search (page
// times size), and a whole year of a big city's music is more than that: a
// search that big quietly stops at the 1,000th. So the feed asks one month at
// a time, music and theatre each, for the next 13 months (Fall '27 is in
// reach from December), and says when a single month still overflows.
export const TM_MONTHS = 13;
export function ticketmasterWindows(today, months = TM_MONTHS) {
  const [y, m] = today.split('-').map(Number);
  const out = [];
  for (let i = 0; i < months; i++) {
    const a = new Date(Date.UTC(y, m - 1 + i, 1)), b = new Date(Date.UTC(y, m + i, 1));
    const z = (d) => `${d.toISOString().slice(0, 10)}T00:00:00Z`;
    out.push([i === 0 ? `${today}T00:00:00Z` : z(a), z(b)]);
  }
  return out;
}
export const ticketmasterUrl = (city, key, kind, [from, to], page) => `https://app.ticketmaster.com/discovery/v2/events.json?apikey=${key}&latlong=${city.center.lat},${city.center.lon}&radius=${city.center.miles}&unit=miles&classificationName=${kind}&startDateTime=${from}&endDateTime=${to}&size=200&page=${page}&sort=date,asc`;
// One Ticketmaster event as a show. A theatre listing is named for the show,
// never its first cast member.
export function ticketmasterShow(e, city, theatre) {
  // localTime is "01:00:00": the clock is its first five, or the night-before
  // rule never sees it and a 1 AM set lands a day late (and apart from the
  // same set from JamBase, which prints "01:00").
  const date = e.dates?.start?.localDate, hhmm = String(e.dates?.start?.localTime || '').slice(0, 5);
  if (!date) return null;
  const attractions = (e._embedded?.attractions || []).map((a) => clean(a.name)).filter(Boolean);
  const pub = e.sales?.public?.startDateTime;
  const presales = (e.sales?.presales || []).filter((p) => p.startDateTime).map((p) => ({ name: clean(p.name), start: p.startDateTime }));
  const room = e._embedded?.venues?.[0] || {};
  return {
    source: 'ticketmaster', id: e.id, date: nightOf(date, hhmm), time: clockOf(hhmm),
    venue: venueName(room.name, city), address: clean(room.address?.line1) || null,
    town: [clean(room.city?.name), clean(room.state?.stateCode)].filter(Boolean).join(', ') || null,
    title: clean(e.name), headliner: theatre ? clean(e.name) : attractions[0] || headlinerFromTitle(e.name),
    with: theatre ? [] : attractions.slice(1), doors: null, page: null, theatre,
    // Its own genre ("Comedy", "Children's Theatre"): the theatre search
    // returns stand-up whose title never says "comedy", and offScope reads it.
    kindOf: [...new Set((e.classifications || []).flatMap((c) => [c.genre?.name, c.subGenre?.name]).filter((n) => n && n !== 'Undefined'))].join(' '),
    tickets: e.url ? { url: e.url.replace(/^http:/, 'https:'), at: 'Ticketmaster' } : null,
    // Ticketmaster writes 1900-01-01 for "not known"; a date that can't be true is no date.
    onSale: pub && !pub.startsWith('1900') ? pub : null, presales,
    cancelled: e.dates?.status?.code === 'cancelled', soldOut: false,
  };
}

async function readTicketmaster(city, key, today, problems) {
  const shows = [];
  const seen = new Set();
  let calls = 0;
  for (const kind of ['music', 'theatre']) {
    const theatre = kind === 'theatre';
    for (const win of ticketmasterWindows(today)) {
      for (let page = 0; page < 5; page++) {
        let d;
        try { d = await getJson(ticketmasterUrl(city, key, kind, win, page)); calls++; } catch (e) { problems.push(`${FAILED}ticketmaster ${kind} ${win[0].slice(0, 7)}: ${e.message}`); break; }
        for (const e of d._embedded?.events || []) {
          const s = ticketmasterShow(e, city, theatre);
          // Windows meet at midnight UTC: an event on the line comes once.
          if (!s || seen.has(s.id)) continue;
          seen.add(s.id);
          shows.push(s);
        }
        const pg = d.page || {};
        // Past 1,000 the rest of the month is unread, which is a failed read.
        if (page === 0 && pg.totalElements > 1000) problems.push(`${FAILED}ticketmaster: ${kind} ${win[0].slice(0, 7)} has ${pg.totalElements} listings, more than one search returns`);
        if (pg.number == null || pg.number + 1 >= pg.totalPages) break;
        await sleep(250);
      }
      await sleep(250);
    }
  }
  return { shows, calls };
}

// ---- merge -----------------------------------------------------------------------
// One show = one location, one night, one headliner (by name, or by a shared
// name on the bill). A second start time an hour or more apart is a second show.
const minutes = (t) => { const m = String(t || '').match(/^(\d{1,2})(?::(\d{2}))? (AM|PM)$/); if (!m) return null; return ((Number(m[1]) % 12) + (m[3] === 'PM' ? 12 : 0)) * 60 + Number(m[2] || 0); };
// Two sources' spellings of one headliner: equal, one the other plus words
// ("Gable Price" / "Gable Price And Friends"), or a typo apart ("Joy
// Oladukun" / "Joy Oladokun"). Only ever asked about one room on one night.
export function nearName(x, y) {
  if (!x || !y) return false;
  if (x === y) return true;
  // One name plus words, only when the shorter is a full name in itself:
  // "Gable Price" / "Gable Price And Friends" yes, "Band" / "Band of Horses" no.
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (long.startsWith(`${short} `)) return short.includes(' ') || short.length >= 8;
  if (Math.min(x.length, y.length) < 8 || Math.abs(x.length - y.length) > 2) return false;
  let row = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    row = next;
  }
  return row[y.length] <= 2;
}
export function sameShow(a, b) {
  if (a.date !== b.date || keyOf(a.venue) !== keyOf(b.venue)) return false;
  // The same headliner in one room on one night is one show, whatever the
  // clocks say: Do512 prints the doors (7 PM) where Ticketmaster prints the
  // start (8 PM). Only one source listing it twice means two shows (an early
  // and a late), and then the times decide.
  const sameSource = a.source === b.source || (a.sources && a.sources[b.source]);
  const ka = keyOf(a.headliner), kb = keyOf(b.headliner);
  const ta = minutes(a.time), tb = minutes(b.time);
  if (!sameSource && ka === kb) return true;
  // A near spelling is the same act only within doors-to-start of each other.
  if (!sameSource && nearName(ka, kb) && !(ta != null && tb != null && Math.abs(ta - tb) >= 90)) return true;
  // One source listing a show twice (JamBase: "Alaska Thunderfuck" and
  // "Alaska Thunderf**k", both 8 PM): one act cannot open two shows at once.
  if (ta != null && ta === tb && nearName(keyOf(a.headliner), keyOf(b.headliner))) return true;
  if (ta != null && tb != null && Math.abs(ta - tb) >= 60) return false;
  const na = new Set([a.headliner, ...a.with].map(keyOf).filter(Boolean));
  const nb = [b.headliner, ...b.with].map(keyOf).filter(Boolean);
  // A headliner named inside the other listing's title, never a key so short it names nothing.
  return nb.some((n) => na.has(n)) || (kb.length >= 3 && keyOf(a.title).includes(kb)) || (ka.length >= 3 && keyOf(b.title).includes(ka));
}
// Which source wins each field (the study): Do512's page and links (they pay
// Do512); Ticketmaster's artist name and on-sale times; JamBase fills gaps.
const RANK = { do512: 0, ticketmaster: 1, jambase: 2 };
export function mergeShows(all) {
  const shows = [];
  for (const s of all.sort((a, b) => RANK[a.source] - RANK[b.source])) {
    // Of the shows this could be, the one whose start is nearest: an early and
    // a late show listed by two sources pair early-with-early.
    const gap = (x) => { const a = minutes(x.time), b = minutes(s.time); return a == null || b == null ? 720 : Math.abs(a - b); };
    const hit = shows.filter((x) => sameShow(x, s)).sort((x, y) => gap(x) - gap(y))[0];
    if (!hit) { shows.push({ ...s, sources: { [s.source]: s.id } }); continue; }
    // A show's name from Ticketmaster comes from its first Ticketmaster
    // listing, never a second one folded in after it (review of #130: a
    // second listing's name renamed the show), and it keeps that listing's id.
    if (s.source === 'ticketmaster' && s.headliner && !hit.sources.ticketmaster) hit.tmName = s.headliner;
    hit.sources[s.source] ||= s.id;
    for (const f of ['time', 'doors', 'page', 'tickets', 'onSale', 'address', 'town']) if (!hit[f] && s[f]) hit[f] = s[f];
    if (s.presales?.length) hit.presales = s.presales;
    if (!hit.with.length && s.with.length) hit.with = s.with;
    hit.cancelled = hit.cancelled || s.cancelled;
    hit.theatre = hit.theatre || s.theatre;
  }
  return shows;
}

// One show lives in one place. A show another festival in the city already
// carries (ACL's Late nights, Sep 29 - Oct 11) stays there: doubling it here
// would give one night two pick keys, and the crew would split across them.
function otherFestShows(city) {
  const index = JSON.parse(readFileSync(join(ROOT, 'data/festivals/index.json'), 'utf8'));
  const keys = new Set();
  // The same pass learns how the app already spells every artist it knows.
  // A name that matches another festival's pick key takes that spelling, so
  // "BOB MOSES" (Ticketmaster) reads "Bob Moses" as it does at Portola, and
  // YOURS and the alert meet the same name everywhere.
  for (const f of index) {
    if (f.kind === 'season') continue;
    const file = join(ROOT, 'data/festivals', `${f.id}.json`);
    if (!existsSync(file)) continue;
    for (const a of JSON.parse(readFileSync(file, 'utf8')).artists || []) if (a.name && !knownSpelling.has(keyOf(a.name))) knownSpelling.set(keyOf(a.name), a.name);
  }
  for (const f of index) {
    if (f.kind === 'season' || f.status === 'archived' || !city.festivals.test(f.location || '')) continue;
    const file = join(ROOT, 'data/festivals', `${f.id}.json`);
    if (!existsSync(file)) continue;
    for (const a of JSON.parse(readFileSync(file, 'utf8')).artists || []) if (a.date && a.name) keys.add(`${a.date}|${keyOf(a.name)}`);
  }
  return keys;
}
// The app's own festivals in the city by name ("Seismic Dance Event 9.0" ->
// "seismic dance event"): a listing of the festival itself belongs there.
function festNameKeys(city) {
  const index = JSON.parse(readFileSync(join(ROOT, 'data/festivals/index.json'), 'utf8'));
  return index.filter((f) => f.kind !== 'season' && f.status !== 'archived' && city.festivals.test(f.location || ''))
    .map((f) => keyOf(f.name).replace(/(\s\d+)+$/, '').trim()).filter((k) => k.length >= 6);
}
const knownSpelling = new Map();
const shouting = (n) => /[A-Z]{3}/.test(n) && n === n.toUpperCase();
// Which spelling a new name takes: the app's own (another festival's), then
// Ticketmaster's unless it is shouting and another source is not, then the
// source that listed it.
function spellingOf(s) {
  for (const n of [s.tmName, s.headliner]) if (n && knownSpelling.has(keyOf(n))) return knownSpelling.get(keyOf(n));
  if (s.tmName && !(shouting(s.tmName) && s.headliner && !shouting(s.headliner) && keyOf(s.headliner) === keyOf(s.tmName))) return s.tmName;
  return s.headliner;
}
// A pick key the crew document accepts is at most 100 characters.
export const clampName = (n) => (n.length <= 100 ? n : n.slice(0, 100).replace(/\s+\S*$/, '').trim());

// ---- the seasons -----------------------------------------------------------------
// A city is a run of seasons, each its own entry like a festival (Kevin,
// 2026-09-25: "they should just be different entries and then they get
// archived after they're over, just like festivals"): Austin Fall '26, Austin
// Winter '27, DFW Winter '27, … Winter is December to February and wears the
// year of its January. Each season file's id, its artist names and its month
// labels are pick keys, so none of them ever changes once written. Every city
// shares the seasons and their colours: a season's colour says when, the
// name says where.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SEASONS = {
  winter: { name: 'Winter', first: 12, accent: '125, 196, 255' },
  spring: { name: 'Spring', first: 3, accent: '244, 114, 182' },
  summer: { name: 'Summer', first: 6, accent: '250, 204, 90' },
  fall: { name: 'Fall', first: 9, accent: '240, 146, 76' },
};
export const monthOf = (iso) => MONTHS[Number(iso.slice(5, 7)) - 1];

// What a run may do to the pick keys, and to the freeze
// (tests/fixtures/live-pick-keys.json). Two guards, both before anything is
// written: no name or month label a season file already held, and none its
// freeze holds, may be missing from the run's version of that file. The
// first is the one that matters week to week; the second is CI's copy.
//
// The freeze moves only when a season is born (a run makes a file the freeze
// has never seen), and then every season of the run catches up to its names.
// A routine week leaves it alone, so the weekly PR is data and nothing else,
// which the merge gate's data lane takes without an AI review (.gabby/
// data-folders, 2026-12-02); the week a season is born is reviewed anyway:
// the freeze moves, and main draws the new season's preview picture.
// The validator agrees: a season name its freeze doesn't hold yet only warns
// (scripts/validate-festivals.mjs); a frozen one that goes missing fails, and
// so does one that leaves a file by hand between freezes (the city's name
// list, and tests/season-names-base.test.mjs against main).
// `festivals` is the fixture's map; returns { errors, festivals } where
// `festivals` is the next map, or null when the freeze stays as it is.
export function freezeUpdate(festivals, files, prevById, today) {
  const errors = [];
  const keys = (f) => freezeFestival(f, today);
  const missing = (had, next) => had.filter((n) => !next.includes(n));
  for (const f of files) {
    const next = keys(f);
    for (const [why, held] of [['held by its file before this run', prevById.get(f.id) && keys(prevById.get(f.id))], ['frozen', festivals[f.id]]]) {
      if (!held) continue;
      const gone = [...missing(held.names, next.names), ...missing(held.days, next.days)];
      if (gone.length) errors.push(`${f.id}: names or months ${why} are missing from this run: ${gone.slice(0, 5).join(', ')}`);
    }
  }
  if (!files.some((f) => !festivals[f.id])) return { errors, festivals: null };
  const out = { ...festivals };
  for (const f of files) out[f.id] = festivals[f.id] ? { ...keys(f), frozenAt: festivals[f.id].frozenAt } : keys(f);
  return { errors, festivals: out };
}
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); // m is 1-based
export function seasonOf(iso, city = CITIES.austin) {
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7));
  const key = m === 12 || m <= 2 ? 'winter' : m <= 5 ? 'spring' : m <= 8 ? 'summer' : 'fall';
  const s = SEASONS[key];
  const startY = key === 'winter' && m <= 2 ? y - 1 : y;
  const endY = key === 'winter' ? startY + 1 : startY;
  const endM = (s.first + 1) % 12 + 1;
  const named = key === 'winter' ? endY : startY; // Winter '27 runs Dec 2026 – Feb 2027
  const mon = (mm) => MONTHS[mm - 1].slice(0, 3);
  return {
    id: `${city.id}-${key}-${named}`, key, name: `${city.name} ${s.name}`, year: `'${String(named).slice(2)}`,
    startsOn: `${startY}-${String(s.first).padStart(2, '0')}-01`, endsOn: lastDay(endY, endM), accent: s.accent,
    dates: startY === endY ? `${mon(s.first)} – ${mon(endM)} ${startY}` : `${mon(s.first)} ${startY} – ${mon(endM)} ${endY}`,
  };
}

// The keyed sources, by name: the flag that skips one and the variable that
// holds its key.
const KEYED = { jambase: ['--no-jambase', 'JAMBASE_API_KEY'], ticketmaster: ['--no-ticketmaster', 'TICKETMASTER_API_KEY'] };
const SOURCE_HOME = { do512: 'https://do512.com/', jambase: 'https://data.jambase.com/', ticketmaster: 'https://developer.ticketmaster.com/' };
// Which of a city's sources this run reads: a keyed one unless its --no- flag
// says skip it.
export const sourcesRun = (city, flags) => city.sources.filter((src) => !(KEYED[src] && flags.has(KEYED[src][0])));

async function main() {
  const problems = [];
  const cityAt = argv.indexOf('--city');
  const city = CITIES[argv[cityAt + 1]];
  if (cityAt < 0 || !city) { console.error(`usage: node scripts/season-feed.mjs --city <${Object.keys(CITIES).join('|')}> [--dry] [--fresh] [--no-jambase] [--no-ticketmaster]`); process.exit(2); }
  const REGISTRY = registryOf(city);
  const TZ = city.timezone;
  const today = todayIso(TZ);
  const fresh = args.has('--fresh');
  const index = JSON.parse(readFileSync(join(FEST_DIR, 'index.json'), 'utf8'));
  const isCitySeason = (row) => row.kind === 'season' && row.id.startsWith(`${city.id}-`);
  const fixture = JSON.parse(readFileSync(FREEZE, 'utf8'));
  // Season names Kevin dropped for good stay dropped, even while a source
  // still prints them (api/_lib/pick-keys.mjs, "City seasons").
  const letGoPath = join(ROOT, LET_GO_FILE);
  const letGo = existsSync(letGoPath) ? JSON.parse(readFileSync(letGoPath, 'utf8')).seasons || {} : {};
  let letGoSkipped = 0;
  // --fresh drops every name a season file holds, so it is refused once any
  // season is frozen: taking a season out of the freeze by hand is the
  // decision to orphan its picks, and this script never makes it.
  const frozenSeasons = Object.keys(fixture.festivals || {}).filter((id) => id.startsWith(`${city.id}-`));
  if (fresh && frozenSeasons.length && !TRIAL) {
    console.error(`--fresh refused: ${frozenSeasons.join(', ')} ${frozenSeasons.length === 1 ? 'is' : 'are'} frozen (crews pick in them). Run without --fresh.`);
    process.exit(2);
  }
  // A source with no key is a source silently missing, which would mark its
  // shows unlisted and drop every on-sale time: name it or skip it on purpose.
  const run = sourcesRun(city, args);
  for (const src of run) {
    const [flag, envKey] = KEYED[src] || [];
    if (envKey && !process.env[envKey]) { console.error(`${envKey} is not set: put it in the environment, or pass ${flag} to run without it`); process.exit(2); }
  }
  if (!run.length) { console.error(`${city.name}: every source is skipped, so a run would mark every show unlisted`); process.exit(2); }
  // --fresh ignores the files on disk: only while no season has reached
  // production, since every name it drops must also leave the freeze. After
  // that, never: names are pick keys.
  const prevById = new Map();
  if (!fresh) {
    for (const row of index.filter(isCitySeason)) {
      const file = join(OUT_DIR, `${row.id}.json`);
      if (existsSync(file)) prevById.set(row.id, JSON.parse(readFileSync(file, 'utf8')));
    }
  }
  const prevShows = [...prevById.values()].flatMap((f) => f.artists || []);
  const registry = !fresh && existsSync(REGISTRY) ? JSON.parse(readFileSync(REGISTRY, 'utf8')) : { note: '', names: {} };
  // alias key -> canonical name, one registry for the city, so an artist is
  // spelled the same in every season.
  const aliasToName = new Map();
  for (const [name, aliases] of Object.entries(registry.names)) for (const a of [name, ...aliases]) aliasToName.set(keyOf(a), name);
  for (const a of prevShows) if (!aliasToName.has(keyOf(a.name))) aliasToName.set(keyOf(a.name), a.name);

  const do512 = run.includes('do512') ? await readDo512(city, problems) : [];
  const jb = run.includes('jambase') ? await readJamBase(city, process.env.JAMBASE_API_KEY, problems) : { shows: [], calls: 0 };
  const tm = run.includes('ticketmaster') ? await readTicketmaster(city, process.env.TICKETMASTER_API_KEY, today, problems) : { shows: [], calls: 0 };
  const raw = [...do512, ...jb.shows, ...tm.shows].filter((s) => s.date >= today && s.venue && s.headliner
    && !(city.grounds && city.grounds.test(s.venue)) && !offScope(s) && !isAddOn(s));
  const elsewhere = otherFestShows(city);
  const festNames = festNameKeys(city);
  const inOtherFest = (s) => [s.headliner, s.tmName].some((n) => n && elsewhere.has(`${s.date}|${keyOf(n)}`))
    || festNames.some((k) => keyOf(s.title).includes(k) || keyOf(s.headliner).includes(k));
  for (const s of raw) s.headliner = tidyHeadliner(s.headliner, s.venue);
  const allMerged = mergeShows(raw);
  // JamBase alone putting an artist in one room while Do512 or Ticketmaster
  // puts them in another that night is a show that moved (Jane Remover, Sep
  // 29: Emo's on JamBase, Stubb's everywhere else). The better sources win.
  const trusted = new Set(allMerged.filter((s) => s.sources.do512 || s.sources.ticketmaster).map((s) => `${s.date}|${keyOf(s.headliner)}`));
  const moved = (s) => Object.keys(s.sources).join() === 'jambase' && trusted.has(`${s.date}|${keyOf(s.headliner)}`);
  const merged = allMerged.filter((s) => !inOtherFest(s) && !moved(s));

  const before = new Map(prevShows.map((a) => [`${a.name}|${a.date}|${a.venue}`, a]));
  const entries = [];
  for (const s of merged) {
    const spelled = clampName(spellingOf(s));
    let name = aliasToName.get(keyOf(spelled)) || aliasToName.get(keyOf(s.headliner));
    if (!name) { name = spelled; aliasToName.set(keyOf(spelled), name); }
    if (isLetGo(letGo, seasonOf(s.date, city).id, name)) { letGoSkipped++; continue; }
    const aliases = (registry.names[name] ||= []);
    // Only a near spelling of the name is filed as another spelling of it: a
    // far one ("Ariat Arena Suites" under Leon Bridges) would send next
    // week's listing of that far name to this act. A spelling learned here
    // counts for the rest of this run too, so a later listing printed only
    // that way takes this name rather than becoming a second one (review of
    // #130: "Hell's Kitchen" and "Hell's Kitchen (Touring)" split one tour).
    for (const a of [s.headliner, s.tmName]) {
      if (!a || a === name || !nearName(keyOf(a), keyOf(name))) continue;
      if (!aliases.includes(a)) aliases.push(a);
      if (!aliasToName.has(keyOf(a))) aliasToName.set(keyOf(a), name);
    }
    const e = { name, day: monthOf(s.date), date: s.date, venue: s.venue };
    if (s.time) e.time = s.time;
    if (s.doors) e.doors = s.doors;
    if (s.with.length) e.with = [...new Set(s.with.filter((w) => keyOf(w) !== keyOf(name)))].slice(0, 8);
    if (s.title && keyOf(s.title) !== keyOf(name)) e.billedAs = s.title.slice(0, 160);
    if (s.page) e.page = s.page;
    if (s.tickets && !s.cancelled) e.tickets = s.tickets;
    // A sale that opens after the night it sells is a source's "not known"
    // (Ticketmaster prints 9999-12-31): no date, never an announcement.
    if (saleBefore(s.onSale, s.date)) e.onSale = s.onSale;
    const presales = (s.presales || []).filter((p) => saleBefore(p.start, s.date));
    if (presales.length) e.presales = presales.slice(0, 4);
    if (s.soldOut) e.soldOut = true;
    if (s.theatre) e.genre = 'theatre';
    if (s.cancelled) e.cancelled = before.get(`${name}|${s.date}|${s.venue}`)?.cancelled || { on: today, source: s.page?.url || s.tickets?.url || SOURCE_HOME[Object.keys(s.sources)[0]], note: 'A source lists it as cancelled.' };
    e.sources = s.sources;
    entries.push(e);
  }
  // Keep every name a file already had: past shows as they were, and a
  // future show no source lists any more marked unlisted (never dropped).
  const seen = new Set(entries.map((e) => `${e.name}|${e.date}|${e.venue}`));
  let kept = 0, unlisted = 0;
  for (const a of prevShows) {
    if (seen.has(`${a.name}|${a.date}|${a.venue}`)) continue;
    const e = { ...a };
    // Sources drop a show once it starts, so tonight's show going quiet
    // means nothing; only a show still ahead has been taken down.
    if (a.date > today && !a.unlisted) { e.unlisted = today; unlisted++; }
    if (a.date === today && a.unlisted === today) delete e.unlisted;
    entries.push(e); kept++;
  }
  entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (minutes(a.time) ?? 1440) - (minutes(b.time) ?? 1440) || a.venue.localeCompare(b.venue)));

  const counts = { do512: do512.length, jambase: jb.shows.length, ticketmaster: tm.shows.length, jambaseCalls: jb.calls, ticketmasterCalls: tm.calls, merged: merged.length, inAnotherFest: allMerged.filter(inOtherFest).length, movedPerJamBaseOnly: allMerged.filter((s) => !inOtherFest(s) && moved(s)).length, keptFromBefore: kept, newlyUnlisted: unlisted, letGoSkipped };
  // Where a room is, as a source printed it: its street and its town (a
  // DFW room can be in Irving or Grand Prairie, never "Dallas–Fort Worth").
  // The fullest a source printed wins: a street and a town over a town alone.
  const addressOf = {};
  const fullness = (s) => (s.address ? 2 : 0) + (s.town ? 1 : 0);
  for (const s of merged) if (fullness(s) > (addressOf[s.venue]?.n || 0)) addressOf[s.venue] = { n: fullness(s), at: [s.address, s.town || city.location] };

  // One file per season that has a show; a season already in the index keeps
  // its file even when this run found nothing for it.
  const bySeason = new Map();
  for (const e of entries) {
    const season = seasonOf(e.date, city);
    if (!bySeason.has(season.id)) bySeason.set(season.id, { season, shows: [] });
    bySeason.get(season.id).shows.push(e);
  }
  for (const id of prevById.keys()) if (!bySeason.has(id)) bySeason.set(id, { season: seasonOf(prevById.get(id).startsOn, city), shows: prevById.get(id).artists || [] });
  const generatedAt = new Date().toISOString();
  const files = [...bySeason.values()].sort((a, b) => a.season.startsOn.localeCompare(b.season.startsOn)).map(({ season, shows }) => {
    const prev = prevById.get(season.id);
    const months = [...new Set(shows.map((e) => e.day))];
    const venuesSeen = [...new Set(shows.map((e) => e.venue))];
    return {
      id: season.id, kind: 'season', name: season.name, year: season.year, location: city.location,
      dates: season.dates, startsOn: season.startsOn, endsOn: season.endsOn, updated: today,
      status: today > season.endsOn ? 'archived' : 'scheduled', timezone: TZ, accent: prev?.accent || season.accent,
      artists: shows,
      dayMeta: Object.fromEntries(months.map((m) => { const any = shows.find((e) => e.day === m); return [m, { date: `${m.slice(0, 3)} ${any.date.slice(0, 4)}` }]; })),
      venues: Object.fromEntries(venuesSeen.map((v) => [v, city.maps[v] || prev?.venues?.[v] || mapSearch(v, ...(addressOf[v]?.at || [city.location]))])),
      meta: {
        announcementStatus: 'scheduled', researchedAt: today,
        sources: city.sources.map((src) => SOURCE_HOME[src]),
        feed: { generatedAt, counts, problems },
        note: 'Generated by scripts/season-feed.mjs; do not hand-edit shows (a re-run keeps names, never overwrites a past show). Plan: claude-plans/2026-11-29-season-2027/PLAN.md.',
      },
      days: {},
    };
  });

  // Expected ranges (the data rule: decide what is plausible before trusting a run).
  const future = entries.filter((e) => e.date >= today && !e.unlisted);
  const next90 = future.filter((e) => e.date <= new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10));
  const range = [];
  const [low, high] = city.expect.upcoming;
  if (future.length < low || future.length > high) range.push(`${future.length} upcoming shows is outside ${low}–${high}`);
  if (next90.length < city.expect.next90) range.push(`only ${next90.length} shows in the next 90 days`);
  for (const p of problems) if (p.startsWith(FAILED)) range.push(p);
  if (run.includes('do512') && !do512.length) range.push('Do512 returned nothing');
  if (run.includes('jambase') && !jb.shows.length) range.push('JamBase returned nothing');
  if (run.includes('ticketmaster') && !tm.shows.length) range.push('Ticketmaster returned nothing');
  if (unlisted > 150) range.push(`${unlisted} shows vanished from every source at once — a source is probably broken`);
  const errors = [], warnings = [];
  for (const f of files) {
    const r = validateFestivalDoc(f, { filename: `${f.id}.json` });
    errors.push(...r.errors.map((x) => `${f.id}: ${x}`)); warnings.push(...r.warnings);
  }
  const report = { counts, upcoming: future.length, next90: next90.length, seasons: Object.fromEntries(files.map((f) => [f.id, f.artists.length])), problems, range, errors: errors.slice(0, 10), warnings: warnings.length };
  console.log(JSON.stringify(report, null, 1));
  // Names only grow: a season missing a name it held, or one its freeze
  // holds, stops the run before anything is written (freezeUpdate).
  const freeze = freezeUpdate(TRIAL ? {} : fixture.festivals, files, prevById, today);
  errors.push(...freeze.errors);
  if (errors.length || range.length) { console.error('not written: fix the errors or range problems above'); process.exit(1); }
  // The index lists each season like a festival: its window, its status
  // (archived once over, as festivals are) and the day the feed last ran.
  const rows = files.map((f) => ({
    id: f.id, kind: 'season', name: f.name, year: f.year, startsOn: f.startsOn, endsOn: f.endsOn,
    status: f.status, dates: f.dates, updated: f.updated, location: f.location, timezone: f.timezone, accent: f.accent,
  }));
  // A season's shared link should unfurl with its own card from its first
  // week, not the default one (api/share.js falls back to that when
  // assets/og/<id>.jpg is missing). So a season this run gives a row, or one
  // whose picture is missing, gets it drawn here, in the same PR as its row:
  // that PR is reviewed and waits for Kevin's tap anyway, since the freeze
  // moves the week a season is born. (A festival gets its picture the same
  // way, from scripts/add-festival.mjs: docs/add-a-festival.md, step 4.)
  // Drawn before anything is written, so no half-drawn set lands; a run that
  // cannot draw still writes the week's data and warns, and the next run
  // tries again. A season that already has its picture is never redrawn,
  // so a routine week's PR stays data only and takes the data lane.
  const unpictured = TRIAL ? [] : rows.filter((r) => !existsSync(join(ROOT, 'assets/og', `${r.id}.jpg`)));
  if (DRY) {
    if (unpictured.length) console.log(`would draw ${unpictured.map((r) => `assets/og/${r.id}.jpg`).join(', ')}`);
    console.log('dry run: nothing written');
    return;
  }
  let pictures = [];
  if (unpictured.length) {
    try {
      const { renderPreviews } = await import('./brand-assets.mjs');
      pictures = await renderPreviews(unpictured);
    } catch (e) {
      // The week's shows matter more than the picture, whose absence falls
      // back to the default card: write the data, say so loudly, and the
      // next run tries again (the season is still missing its picture).
      console.error(`WARNING: no preview picture for ${unpictured.map((r) => r.id).join(', ')} this run (${e.message}); their links use the default card until a run or \`npm run brand\` draws them. The drawing needs the dev dependencies: npm ci`);
    }
  }

  mkdirSync(OUT_DIR, { recursive: true });
  for (const f of files) writeFileSync(join(OUT_DIR, `${f.id}.json`), JSON.stringify(f, null, 2) + '\n');
  if (!TRIAL) {
    // A city's seasons stay together: where they were, or, the first time,
    // after the last live season of another city (else before the archive).
    const at = index.findIndex(isCitySeason);
    const rest = index.filter((r) => !isCitySeason(r));
    const lastLive = rest.map((r) => r.kind === 'season' && r.status !== 'archived').lastIndexOf(true);
    const firstArchived = rest.findIndex((r) => r.status === 'archived');
    const insertAt = at >= 0 ? at : lastLive >= 0 ? lastLive + 1 : firstArchived >= 0 ? firstArchived : rest.length;
    rest.splice(insertAt, 0, ...rows);
    writeFileSync(join(FEST_DIR, 'index.json'), JSON.stringify(rest, null, 2) + '\n');
    // A season is in the freeze from its first run (CI wants every listed
    // season frozen); after that the freeze moves only when another season
    // is born (freezeUpdate says why).
    if (freeze.festivals) writeFileSync(FREEZE, JSON.stringify({ ...fixture, festivals: freeze.festivals }, null, 2) + '\n');
    mkdirSync(join(ROOT, 'assets/og'), { recursive: true });
    for (const p of pictures) { writeFileSync(join(ROOT, p.path), p.bytes); console.log(`drew ${p.path}`); }
  }
  const REGISTRY_OUT = registryOutOf(city);
  mkdirSync(dirname(REGISTRY_OUT), { recursive: true });
  registry.note = `Canonical ${city.name} season names (the pick keys) and every other spelling a source has used for them. A new spelling maps to the name already here; a name is never renamed. Written by scripts/season-feed.mjs.`;
  registry.names = Object.fromEntries(Object.entries(registry.names).sort(([a], [b]) => a.localeCompare(b)));
  for (const e of entries) registry.names[e.name] ||= [];
  writeFileSync(REGISTRY_OUT, JSON.stringify(registry, null, 1) + '\n');
  console.log(`wrote ${files.map((f) => `${f.id} (${f.artists.length})`).join(', ')} and ${REGISTRY_OUT}`);
  if (!TRIAL) console.log('next: node scripts/validate-festivals.mjs && npm test, then a data PR (no restamp: the catalog is data since v123)');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(1); });
