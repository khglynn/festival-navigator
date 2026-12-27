// The cities the season feed reads (scripts/season-cities.mjs, 2026-12-02),
// held to the rules that keep a second city from bleeding into the first.
// A season id starts with its city's id and the app groups a city's seasons
// by `location`, so an id that prefixes another, two cities sharing a
// location, or a season row whose location is not its city's would mix two
// cities' seasons on the chevrons and in the lists. Offline: no source is read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CITIES } from '../scripts/season-cities.mjs';
import {
  venueName, seasonOf, sourcesRun, ticketmasterWindows, ticketmasterUrl, ticketmasterShow, jamBaseUrl, jamBaseShow, mergeShows,
  isAddOn, keptOut, sortListings, scopeLines, saleBefore, tidyHeadliner, outOfRange,
} from '../scripts/season-feed.mjs';
import { placeOf } from '../scripts/season-alert.mjs';
import { seasonLead, seasonNeighbours, seasonOrder } from '../js/v3/events.js';

const cities = Object.values(CITIES);
const INDEX = JSON.parse(readFileSync(new URL('../data/festivals/index.json', import.meta.url), 'utf8'));
const SOURCES = ['jambase', 'ticketmaster'];

test('every city: an id that names it alone, its own location, a real zone, and only the sources we may read', () => {
  for (const c of cities) {
    assert.equal(CITIES[c.id], c, `${c.id} is filed under its own id`);
    assert.match(c.id, /^[a-z]+$/, `${c.id}: one lowercase word, so "<id>-" starts only its own seasons`);
    for (const o of cities) if (o !== c) assert.ok(!o.id.startsWith(c.id), `${c.id} is not the start of ${o.id}`);
    assert.ok(c.name && c.name.length <= 10, `${c.id}: a short name, the wall header prints "${c.name.toUpperCase()} WINTER '27"`);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('en-US', { timeZone: c.timezone }), `${c.id}: a real time zone`);
    assert.ok(c.center && Math.abs(c.center.lat) <= 90 && Math.abs(c.center.lon) <= 180 && c.center.miles > 0 && c.center.miles <= 40);
    assert.ok(c.sources.length, `${c.id} reads something`);
    for (const s of c.sources) assert.ok(SOURCES.includes(s), `${c.id}: ${s} is a source the feed has a reader for`);
    const { read, upcoming: [low, high], next90, gone } = c.expect;
    assert.ok(low > 0 && high > low && next90 > 0 && gone > 0, `${c.id}: an expected range`);
    for (const s of SOURCES) assert.ok(read[s] > 0, `${c.id}: the least ${s} may send, JamBase's too, for a run that asks for it`);
  }
  assert.equal(new Set(cities.map((c) => c.location)).size, cities.length, 'no two cities share a location');
});

test('the sources we never read stay unread (Do512, Do214 and Resident Advisor by robots.txt, Edmtrain by its API terms)', () => {
  const feed = readFileSync(new URL('../scripts/season-feed.mjs', import.meta.url), 'utf8');
  for (const host of ['do512.com', 'do214.com', 'edmtrain.com', 'ra.co', 'residentadvisor.net']) assert.ok(!feed.includes(host), `the feed has no ${host} URL`);
  for (const c of cities) for (const s of c.sources) assert.ok(!/do512|do214|edmtrain|resident/i.test(s), `${c.id} reads ${s}`);
});

test('each room name a city maps to is its own name again, and every hand-checked map is for one of its rooms', () => {
  for (const c of cities) {
    const names = new Set(c.rooms.map(([, n]) => n));
    for (const n of names) assert.equal(venueName(n, c), n, `${c.id}: "${n}" reads as itself`);
    for (const n of Object.keys(c.maps)) {
      assert.ok(names.has(n), `${c.id}: a map for ${n}, which is one of its rooms`);
      assert.match(c.maps[n], /^https:\/\/maps\.google\.com\/\?q=/);
    }
  }
});

test('DFW: the sources\' spellings of its rooms land on one name, and a room it does not know keeps its own', () => {
  const dfw = CITIES.dfw;
  const cases = [
    ['Dos Equis Pavilion', 'Dos Equis Pavilion'], ['Gexa Energy Pavilion', 'Dos Equis Pavilion'],
    ['The Pavilion at Toyota Music Factory', 'Toyota Music Factory'], ['The Bomb Factory', 'Bomb Factory'],
    ['House of Blues Dallas', 'House of Blues Dallas'], ['Texas Trust CU Theatre at Grand Prairie', 'Texas Trust CU Theatre'],
    ['Verizon Theatre at Grand Prairie', 'Texas Trust CU Theatre'], ["Billy Bob's Texas", "Billy Bob's Texas"],
    ['Nancy Lee and Perry R. Bass Performance Hall', 'Bass Performance Hall'], ['It’ll Do Club', "It'll Do"],
    ['Trees', 'Trees'], ['Granada Theater', 'Granada Theater'],
    ['South Side Ballroom', 'South Side Ballroom'], ['South Side Music Hall', 'South Side Music Hall'],
    // The rooms the first keyed run (2026-12-17) spelled two ways.
    ['Dickies Arena', 'Ariat Arena'], ['The Studio at The Bomb Factory', 'Studio at the Factory'], ['The Kessler', 'Kessler Theater'],
    ['Morton H. Meyerson Symphony Center', 'Meyerson Symphony Center'], ['AM/FM Dallas', 'AM/FM'], ['Club DaDa', 'Club Dada'],
    ['Deep Ellum Art Co', 'Deep Ellum Art Co.'], ['Tulips FTW', 'Tulips'], ['Tannahill’s Tavern and Music Hall', "Tannahill's"],
    ['Post', 'Post at River East'], ['Legacy Hall - TX', 'Legacy Hall'], ['Longhorn Ballroom & Backyard Amphitheater', 'Longhorn Ballroom'],
    // A second room in the same building stays its own.
    ['The Lexus Box Garden at Legacy Hall', 'Lexus Box Garden at Legacy Hall'], ['Cambridge Room at House Of Blues', 'Cambridge Room at House Of Blues'],
  ];
  for (const [raw, want] of cases) assert.equal(venueName(raw, dfw), want, raw);
  assert.equal(venueName('Treesdale Tavern', dfw), 'Treesdale Tavern', 'a whole name, never the start of another word');
  // Austin's rooms are Austin's: a Dallas room named like one is left alone.
  assert.equal(venueName('Mohawk', dfw), 'Mohawk');
  assert.equal(venueName("Stubb's BBQ", dfw), "Stubb's BBQ");
});

test('a city runs in its own seasons: DFW Winter \'27 is dfw-winter-2027, beside Austin\'s', () => {
  const s = seasonOf('2026-12-15', CITIES.dfw);
  assert.deepEqual([s.id, s.name, s.year, s.startsOn, s.endsOn], ['dfw-winter-2027', 'DFW Winter', "'27", '2026-12-01', '2027-02-28']);
  assert.equal(seasonOf('2026-12-15', CITIES.austin).id, 'austin-winter-2027');
  assert.equal(seasonOf('2026-12-15', CITIES.dfw).accent, seasonOf('2026-12-15', CITIES.austin).accent, 'a season\'s colour says when, not where');
});

test('every season in the index belongs to a city here, and carries that city\'s location and zone', () => {
  for (const r of INDEX.filter((x) => x.kind === 'season')) {
    const c = cities.find((x) => r.id.startsWith(`${x.id}-`));
    assert.ok(c, `${r.id} is a season of a known city`);
    assert.equal(r.location, c.location, `${r.id}: the city's location, which is how the app groups it`);
    assert.equal(r.timezone, c.timezone, `${r.id}: the city's zone`);
    assert.ok(r.name.startsWith(`${c.name} `), `${r.id}: named for its city`);
  }
});

test('the public list never reads JamBase by itself; a run that asks for it by name does, and a flag still skips a source', () => {
  for (const c of cities) {
    assert.deepEqual(sourcesRun(c, new Set()), ['ticketmaster'], `${c.id}: JamBase waits for its yes (scripts/season-cities.mjs, sources)`);
    assert.deepEqual(sourcesRun(c, new Set(['--with-jambase'])), ['jambase', 'ticketmaster']);
  }
  assert.deepEqual(sourcesRun(CITIES.dfw, new Set(['--no-jambase'])), ['ticketmaster'], 'the flag older jobs pass changes nothing');
  assert.deepEqual(sourcesRun(CITIES.dfw, new Set(['--no-ticketmaster'])), [], 'the run refuses an empty list');
  assert.deepEqual(sourcesRun({ sources: ['jambase', 'ticketmaster'] }, new Set(['--with-jambase'])), ['jambase', 'ticketmaster'], 'read once, the day it is back in the list');
});

test('Austin\'s range check passes what its two sources sent on 2026-12-17 and stops a broken read', () => {
  const wrong = (o = {}, run = SOURCES) => outOfRange(CITIES.austin, run, { read: { jambase: 554, ticketmaster: 454, ...o.read }, upcoming: 644, next90: 388, unlisted: 3, ...o.made });
  assert.deepEqual(wrong(), []);
  // The counts are a replay of that day's listings with part of a source taken out.
  assert.match(wrong({ read: { jambase: 0 } }).join(), /JamBase sent 0 shows, under 400/);
  assert.match(wrong({ read: { jambase: 369 }, made: { upcoming: 524, next90: 268, unlisted: 2 } }).join(), /JamBase sent 369/, 'a third of it gone, on the first run, when nothing has vanished yet');
  assert.match(wrong({ read: { ticketmaster: 303 } }).join(), /Ticketmaster sent 303/);
  assert.match(wrong({ made: { unlisted: 120 } }).join(), /120 shows vanished/, 'enough sent, and the wrong shows');
  assert.match(wrong({ made: { upcoming: 40, next90: 12 } }).join(), /40 upcoming shows is outside.*only 12 shows/s);
  // One source skipped by its flag is asked nothing, and the other alone is a run.
  assert.deepEqual(wrong({ read: { jambase: 0 }, made: { upcoming: 360, next90: 179, unlisted: 0 } }, ['ticketmaster']), []);
});

test('Ticketmaster is asked a month at a time, so no search reaches its 1,000-result ceiling', () => {
  const w = ticketmasterWindows('2026-12-02');
  assert.equal(w.length, 13);
  assert.deepEqual(w[0], ['2026-12-02T00:00:00Z', '2027-01-01T00:00:00Z'], 'from today, not the first of the month');
  assert.deepEqual(w[1], ['2027-01-01T00:00:00Z', '2027-02-01T00:00:00Z']);
  for (let i = 1; i < w.length; i++) assert.equal(w[i][0], w[i - 1][1], 'the windows meet, with no gap');
  assert.equal(w.at(-1)[1], '2028-01-01T00:00:00Z', 'Fall \'27 is in reach');
  const url = new URL(ticketmasterUrl(CITIES.dfw, 'k', 'music', w[0], 0));
  assert.equal(url.searchParams.get('latlong'), `${CITIES.dfw.center.lat},${CITIES.dfw.center.lon}`);
  assert.equal(url.searchParams.get('radius'), String(CITIES.dfw.center.miles));
  assert.equal(url.searchParams.get('startDateTime'), '2026-12-02T00:00:00Z');
  assert.equal(Number(url.searchParams.get('size')) * 5, 1000, 'five pages of 200 is the ceiling');
  const jb = new URL(jamBaseUrl(CITIES.dfw));
  assert.equal(jb.searchParams.get('geoRadiusAmount'), String(CITIES.dfw.center.miles));
});

test('a DFW listing from each keyed source becomes a show in the city\'s room, with the town its map needs', () => {
  // Shapes as the Discovery API v2 and JamBase v3 print them.
  const tm = ticketmasterShow({
    id: 'G5v', name: 'Tame Impala', url: 'http://www.ticketmaster.com/event/x',
    dates: { start: { localDate: '2027-04-10', localTime: '20:00:00' }, status: { code: 'onsale' } },
    sales: { public: { startDateTime: '1900-01-01T06:00:00Z' }, presales: [{ name: 'Artist Presale', startDateTime: '2026-12-08T16:00:00Z' }] },
    _embedded: { venues: [{ name: 'The Pavilion at Toyota Music Factory', address: { line1: '316 W Las Colinas Blvd' }, city: { name: 'Irving' }, state: { stateCode: 'TX' } }], attractions: [{ name: 'Tame Impala' }, { name: 'Fcukers' }] },
  }, CITIES.dfw, false);
  assert.deepEqual([tm.venue, tm.town, tm.date, tm.time, tm.headliner, tm.with], ['Toyota Music Factory', 'Irving, TX', '2027-04-10', '8 PM', 'Tame Impala', ['Fcukers']]);
  assert.equal(tm.onSale, null, 'Ticketmaster\'s 1900 is no date');
  assert.equal(tm.tickets.url, 'https://www.ticketmaster.com/event/x');
  const play = ticketmasterShow({ id: 'p', name: 'Hamilton', dates: { start: { localDate: '2027-05-01', localTime: '19:30:00' } }, _embedded: { venues: [{ name: 'Music Hall at Fair Park' }], attractions: [{ name: 'Lin-Manuel Miranda' }] } }, CITIES.dfw, true);
  assert.deepEqual([play.headliner, play.with, play.theatre, play.venue], ['Hamilton', [], true, 'Music Hall at Fair Park'], 'a play is named for the show');
  const jb = jamBaseShow({
    identifier: 'jambase:1', name: 'Khruangbin', startDate: '2027-03-20T20:00:00', url: 'https://www.jambase.com/show/x',
    location: { name: 'Dos Equis Pavilion', address: { streetAddress: '1818 1st Ave', addressLocality: 'Dallas', addressRegion: { alternateName: 'TX' } } },
    performer: [{ name: 'Khruangbin' }, { name: 'Men I Trust' }], offers: [{ url: 'https://www.stubhub.com/x' }, { url: 'https://www.livenation.com/event/y' }],
  }, CITIES.dfw);
  assert.deepEqual([jb.venue, jb.town, jb.address, jb.headliner, jb.with], ['Dos Equis Pavilion', 'Dallas, TX', '1818 1st Ave', 'Khruangbin', ['Men I Trust']]);
  assert.equal(jb.tickets.at, 'Ticketmaster', 'a resale offer is never the seller');
  assert.equal(jamBaseShow({ name: 'x', startDate: 'soon' }, CITIES.dfw), null, 'no date, no show');
});

test('a 1 AM set is the night before from both keyed sources, so the two listings are one show (review of #110)', () => {
  // Ticketmaster prints "01:00:00", JamBase "01:00".
  const tm = ticketmasterShow({ id: 't', name: 'Late Set', dates: { start: { localDate: '2027-01-16', localTime: '01:00:00' } }, _embedded: { venues: [{ name: "It'll Do Club", city: { name: 'Dallas' }, state: { stateCode: 'TX' } }], attractions: [{ name: 'Late Set' }] } }, CITIES.dfw, false);
  const jb = jamBaseShow({ identifier: 'j', name: 'Late Set', startDate: '2027-01-16T01:00', location: { name: "It'll Do", address: { streetAddress: '4322 Elm St', addressLocality: 'Dallas' } }, performer: [{ name: 'Late Set' }] }, CITIES.dfw);
  assert.deepEqual([tm.date, tm.time], ['2027-01-15', '1 AM']);
  assert.deepEqual([jb.date, jb.time], ['2027-01-15', '1 AM']);
  const [one, ...rest] = mergeShows([tm, jb]);
  assert.equal(rest.length, 0, 'one show');
  assert.equal(one.address, '4322 Elm St', 'the street JamBase printed fills Ticketmaster\'s gap');
  assert.equal(one.town, 'Dallas, TX');
});

test('a calendar invite names the room\'s real town from its map link, never the metro', () => {
  const fest = { location: 'Dallas–Fort Worth, TX', venues: { 'Toyota Music Factory': 'https://maps.google.com/?q=Toyota+Music+Factory%2C+316+W+Las+Colinas+Blvd%2C+Irving%2C+TX' } };
  assert.equal(placeOf('Toyota Music Factory', fest), 'Toyota Music Factory, 316 W Las Colinas Blvd, Irving, TX');
  assert.equal(placeOf('Club Dada', fest), 'Club Dada, Dallas–Fort Worth, TX', 'no link: the room and the city');
  assert.equal(placeOf('Mohawk', { venues: { Mohawk: 'not a url' } }), 'Mohawk');
});

// ---- the app: two cities side by side ------------------------------------------------
const season = (city, key, startsOn, endsOn) => ({
  id: `${city.id}-${key}`, kind: 'season', name: `${city.name} ${key}`, startsOn, endsOn, status: 'scheduled', location: city.location, timezone: city.timezone,
});
const ROWS = [
  season(CITIES.austin, 'winter-2027', '2026-12-01', '2027-02-28'), season(CITIES.austin, 'spring-2027', '2027-03-01', '2027-05-31'),
  season(CITIES.austin, 'summer-2027', '2027-06-01', '2027-08-31'),
  season(CITIES.dfw, 'winter-2027', '2026-12-01', '2027-02-28'), season(CITIES.dfw, 'spring-2027', '2027-03-01', '2027-05-31'),
  season(CITIES.dfw, 'summer-2027', '2027-06-01', '2027-08-31'),
  { id: 'portola-2027', startsOn: '2027-09-25', endsOn: '2027-09-26', status: 'lineup', location: 'San Francisco, CA' },
];
const NOW = new Date('2026-12-10T18:00:00Z');

test('each city leads its own two seasons: a second city never tucks the first city\'s Spring away', () => {
  assert.deepEqual([...seasonLead(ROWS, NOW).lead].sort(), ['austin-spring-2027', 'austin-winter-2027', 'dfw-spring-2027', 'dfw-winter-2027']);
  // The real index, with DFW's Winter beside it: Austin's lead is unchanged.
  // DFW's own rows come out first, so the week the feed adds them to the
  // real index this still adds Winter once, not twice.
  const withoutDfw = INDEX.filter((r) => !r.id.startsWith(`${CITIES.dfw.id}-`));
  const real = seasonLead(withoutDfw, NOW).lead;
  const both = seasonLead([...withoutDfw, season(CITIES.dfw, 'winter-2027', '2026-12-01', '2027-02-28')], NOW).lead;
  for (const id of real) assert.ok(both.has(id), `${id} still leads`);
  assert.ok(both.has('dfw-winter-2027'));
});

test('the chevrons stay in their city, and a list reads one city\'s run, then the next', () => {
  const n = (id) => { const x = seasonNeighbours(ROWS, id); return [x.prev && x.prev.id, x.next && x.next.id]; };
  assert.deepEqual(n('austin-summer-2027'), ['austin-spring-2027', null], 'Austin\'s last season never turns into DFW\'s');
  assert.deepEqual(n('dfw-winter-2027'), [null, 'dfw-spring-2027']);
  const shuffled = [ROWS[3], ROWS[0], ROWS[4], ROWS[1], ROWS[5], ROWS[2]];
  assert.deepEqual([...shuffled].sort(seasonOrder(ROWS)).map((r) => r.id),
    ['austin-winter-2027', 'austin-spring-2027', 'austin-summer-2027', 'dfw-winter-2027', 'dfw-spring-2027', 'dfw-summer-2027']);
});

test('Home and Settings list a crew\'s seasons city by city too, as the add list does (review of #110)', async () => {
  const { landingPairs } = await import('../js/v3/model.js');
  const crews = ROWS.filter((r) => r.kind === 'season').reverse().map((r) => ({ token: `t-${r.id}`, name: r.name }));
  const docs = Object.fromEntries(crews.map((c) => [c.token, { people: { Kevin: {} }, festivals: { [c.token.slice(2)]: { selections: {} } } }]));
  const pairs = landingPairs(crews, (t) => docs[t], ROWS, { now: NOW });
  assert.deepEqual(pairs.map((p) => p.fid),
    ['austin-winter-2027', 'austin-spring-2027', 'austin-summer-2027', 'dfw-winter-2027', 'dfw-spring-2027', 'dfw-summer-2027']);
});

// DFW's first run (review of #130): Ticketmaster lists each Ariat Arena night
// twice, the show and its suite upsell, and the upsell's name became the act.
const tmListing = (id, name, acts, more = {}) => ticketmasterShow({
  id, name, dates: { start: { localDate: '2027-03-15', localTime: '19:30:00' } },
  _embedded: { venues: [{ name: 'Ariat Arena', city: { name: 'Fort Worth' }, state: { stateCode: 'TX' } }], attractions: acts.map((n) => ({ name: n })) },
  ...more,
}, CITIES.dfw, false);
test('a ticket add-on is never a show, and a second Ticketmaster listing never renames the first', () => {
  const real = tmListing('real', '97.1 The Eagle Presents Greta Van Fleet: Into The Beginning Tour', ['Greta Van Fleet', 'The Kooks', 'Luna Li']);
  const suite = tmListing('suite', '97.1 The Eagle Presents Greta Van Fleet: Into The Beginning Tour', ['Ariat Arena Suites', 'The Kooks', 'Luna Li']);
  assert.equal(isAddOn(real), false);
  assert.equal(isAddOn(suite), true, 'a first act named "… Suites" is the upsell');
  for (const title of ['Suites: New Order', '2027 Live Nation Lawn Pass - Dos Equis Pavilion', "RuPaul's Drag Race VIP M&G Upgrade", 'Parking: Riley Green']) assert.equal(isAddOn({ title, headliner: title }), true, title);
  for (const title of ["Ballet Afrique presents Duke Ellington's The Nutcracker Suite", 'Tank - The Experience Tour', 'Suite: Judy Blue Eyes']) assert.equal(isAddOn({ title, headliner: title }), false, title);
  // Even if one slips past the filter, the first listing keeps the name and its id.
  const [one, ...rest] = mergeShows([real, suite]);
  assert.equal(rest.length, 0);
  assert.equal(one.headliner, 'Greta Van Fleet');
  assert.equal(one.sources.ticketmaster, 'real');
  // Whichever order the listings come in, Ticketmaster names the show.
  const jam = { source: 'jambase', id: 'j', date: real.date, venue: real.venue, time: '7:30 PM', title: 'GRETA VAN FLEET', headliner: 'GRETA VAN FLEET', with: [] };
  assert.equal(mergeShows([jam, real])[0].headliner, 'Greta Van Fleet');
});

test('stand-up from the theatre search reads as comedy by its own genre, and mangled quote bytes are mended', () => {
  const comic = tmListing('c', 'Sommore Â\u0080\u009cThe Chandelier Experienceâ\u0080\u009d', ['Sommore'], { classifications: [{ segment: { name: 'Arts & Theatre' }, genre: { name: 'Comedy' }, subGenre: { name: 'Comedy' } }] });
  assert.equal(comic.title, 'Sommore “The Chandelier Experience”');
  assert.equal(keptOut(comic), 'its genre');
  // Cap City's listings are the comedian's name, filed as theatre: the room says it.
  assert.equal(keptOut({ title: 'JT Parr', headliner: 'JT Parr', venue: 'Cap City Comedy Club', kindOf: '' }), 'a comedy room');
  assert.equal(keptOut({ title: 'Bluey', headliner: 'Bluey', venue: 'Bass Concert Hall', kindOf: "Children's Theatre" }), 'its genre');
  const band = tmListing('b', 'Greta Van Fleet', ['Greta Van Fleet'], { classifications: [{ segment: { name: 'Music' }, genre: { name: 'Rock' }, subGenre: { name: 'Undefined' } }] });
  assert.equal(band.kindOf, 'Rock');
  assert.equal(keptOut({ ...band, venue: 'Moody Center' }), null);
  assert.equal(tidyHeadliner('Rawayana - ¿Dónde Es El After?'), 'Rawayana - ¿Dónde Es El After?', 'real accents stay');
});

// #162's first Dallas week: every comedian who got in came from the theatre
// search on a listing whose own genre never says comedy, so the act's is asked.
const filedAs = (segment, genre, subGenre, subType) => ({ segment: { name: segment }, genre: { name: genre }, subGenre: { name: subGenre }, ...(subType && { type: { name: 'Individual' }, subType: { name: subType } }) });
const PLAIN = filedAs('Arts & Theatre', 'Theatre', 'Miscellaneous');
const COMIC = filedAs('Arts & Theatre', 'Comedy', 'Comedy');
const staged = (name, acts, event = PLAIN, theatre = true) => ticketmasterShow({
  id: `Z-${name}`, name, dates: { start: { localDate: '2027-03-15', localTime: '19:00:00' } }, classifications: [event],
  _embedded: { venues: [{ name: 'Majestic Theatre' }], attractions: acts.map(([n, ...filed]) => ({ name: n, classifications: filed })) },
}, CITIES.dfw, theatre);
test('stand-up on a listing that never says so is known by its act', () => {
  for (const [title, act] of [['Jimmy Carr', 'Jimmy Carr'], ['Jimmy O. Yang Has No Friends Tour - Ages 18+', 'Jimmy O. Yang'],
    ['Eric Andre (18 and Over)', 'Eric André'], ['An Evening with Carrot Top', 'Carrot Top'], ['Jimmy O. Yang', 'Jimmy O Yang']]) {
    assert.equal(keptOut(staged(title, [[act, COMIC]])), 'a comedy act', title);
  }
  assert.equal(keptOut(staged('Adam Ray w/ Andrew Santino', [['Andrew Santino', COMIC], ['Adam Ray', COMIC]])), 'a comedy act', 'whichever act is listed first');
  assert.equal(keptOut(staged('Whitney Cummings', [['Whitney Cummings', filedAs('Arts & Theatre', 'Miscellaneous', 'Undefined', 'Comedian')]])), 'a comedy act', 'by who they are, when the genre says nothing');
});
test('a band, a musical, a comic opera or a play is never dropped because its act has a comic side', () => {
  const musical = filedAs('Arts & Theatre', 'Theatre', 'Musical'), rock = filedAs('Music', 'Rock', 'Rock');
  for (const [why, show] of Object.entries({
    'a musical by the listing\'s word': staged('Beetlejuice', [['Beetlejuice', COMIC]], musical),
    'a musical by the act\'s word': staged('The Book of Mormon (Touring)', [['The Book of Mormon', COMIC, musical]]),
    'a comic opera': staged('The Barber of Seville', [['The Barber of Seville', COMIC]], filedAs('Arts & Theatre', 'Opera', 'Comic')),
    'a musical by its title': staged('Shrek - The Musical', [['Shrek', COMIC]]),
    'a musical by a troupe': staged("Monty Python's Spamalot", [['Monty Python', COMIC], ["Monty Python's Spamalot", musical]]),
    'a comic opera by the listing\'s word': staged('Gianni Schicchi', [['Gianni Schicchi']], filedAs('Arts & Theatre', 'Opera', 'Comedy')),
    'a comic play': staged('Noises Off', [['Noises Off', filedAs('Arts & Theatre', 'Theatre', 'Comedy')]], filedAs('Arts & Theatre', 'Theatre', 'Comedy')),
    'a play with a comedian in it': staged('Waiting for Godot', [['Jimmy Carr', COMIC]]),
    'a play by a comedian': staged("Steve Martin's Picasso at the Lapin Agile", [['Steve Martin', COMIC]]),
    'a show by a comedian whose name ends in s': staged("Mel Brooks' Young Frankenstein", [['Mel Brooks', COMIC]]),
    'a band filed under both': staged('Tenacious D', [['Tenacious D', rock, COMIC]]),
    'a band filed under comedy, from the music search': staged('Wheeler Walker Jr.', [['Wheeler Walker Jr.', COMIC]], filedAs('Music', 'Country', 'Country'), false),
    'an act Ticketmaster says nothing about': staged('Bridget Everett', [['Bridget Everett']]),
    'a listing with no act': staged('Shen Yun', []),
  })) assert.equal(keptOut(show), null, why);
});
test('a listing on sale four or more years ahead is a seller\'s test', () => {
  const sale = (at) => keptOut({ ...staged('the Mobile Only 26', [], PLAIN, false), date: '2027-11-20', onSale: at });
  assert.equal(sale('2021-11-13T16:00:00Z'), 'a seller\'s test');
  for (const at of ['2024-12-18T16:00:00Z', '2000-01-01T06:00:00Z', '9999-12-31T06:00:00Z', null]) assert.equal(sale(at), null, `${at}`);
});
test('a show already on the list stays when a rule would now keep it off, and a dry run says so', () => {
  const [carr, taylor, hamilton] = [staged('Jimmy Carr', [['Jimmy Carr', COMIC]]), staged('Taylor Tomlinson', [['Taylor Tomlinson', COMIC]]), staged('Hamilton', [['Hamilton', PLAIN]])];
  const onFile = (name, id, more) => ({ name, date: '2027-03-15', venue: 'Majestic Theatre', sources: { ticketmaster: id }, ...more });
  const names = (prev) => { const r = sortListings([carr, taylor, hamilton], prev); return [r.live, r.out, r.stays].map((l) => l.map((s) => s.headliner)); };
  assert.deepEqual(names([]), [['Hamilton'], ['Jimmy Carr', 'Taylor Tomlinson'], []]);
  assert.deepEqual(names([onFile('Jimmy Carr', carr.id)]), [['Jimmy Carr', 'Hamilton'], ['Taylor Tomlinson'], ['Jimmy Carr']]);
  assert.deepEqual(names([onFile('Jimmy Carr', 'its id before this week')])[2], ['Jimmy Carr'], 'under a new listing number too');
  assert.deepEqual(names([onFile('Jimmy Carr', 'another', { venue: 'Winspear Opera House' })])[2], [], 'but another room\'s show is another show');
  assert.deepEqual(names([onFile('Jimmy Carr', carr.id, { unlisted: '2026-12-20' })])[2], ['Jimmy Carr'], 'one Ticketmaster left out for a week comes back');
  const late = staged('Jimmy Carr (Late Show)', [['Jimmy Carr', COMIC]]);
  assert.equal(sortListings([late], [onFile('Jimmy Carr', 'before')]).stays.length, 1, 'whatever the listing adds to the name');
  // An add-on is no show, even beside a real one of the same act that night.
  const lawn = tmListing('lawn', 'Greta Van Fleet Lawn Pass', ['Greta Van Fleet']);
  assert.match(lawn.filed, /^filed under nothing; the act under nothing$/, 'a music listing says its filing too');
  assert.equal(sortListings([lawn], [onFile('Greta Van Fleet', 'lawn')]).live.length, 0);
  const said = scopeLines(sortListings([carr, taylor, hamilton], [onFile('Jimmy Carr', carr.id)]));
  assert.deepEqual(said, [
    'kept off the list: 1',
    '  a comedy act · Taylor Tomlinson · Majestic Theatre · 2027-03-15 · filed under Arts & Theatre / Theatre / Miscellaneous; the act under Arts & Theatre / Comedy',
    'on the list already, so they stay; new, they would be kept off: 1',
    '  a comedy act · Jimmy Carr · Majestic Theatre · 2027-03-15 · filed under Arts & Theatre / Theatre / Miscellaneous; the act under Arts & Theatre / Comedy',
    'theatre listings that belong: 1',
    '  Hamilton · Majestic Theatre · 2027-03-15 · filed under Arts & Theatre / Theatre / Miscellaneous; the act under Arts & Theatre / Theatre / Miscellaneous',
  ]);
});

test('a tour Ticketmaster marks "(Touring)" is the same show another source names plainly', () => {
  assert.equal(tidyHeadliner('The Book of Mormon (Touring)'), 'The Book of Mormon');
  assert.equal(tidyHeadliner("Hell's Kitchen (Touring)"), "Hell's Kitchen");
});

test('a sale that opens after the night it sells is no date (Ticketmaster\'s 9999 is "not known")', () => {
  assert.equal(saleBefore('9999-12-31T06:00:00Z', '2027-06-09'), false);
  assert.equal(saleBefore('2026-12-12T16:00:00Z', '2027-06-09'), true);
  assert.equal(saleBefore('2027-06-09T15:00:00Z', '2027-06-09'), true, 'a sale on the day still counts');
  assert.equal(saleBefore(null, '2027-06-09'), false);
});
