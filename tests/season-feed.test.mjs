// The season feed's judgment calls (2026-09-25), each pinned to the real
// listing that taught it. The feed (scripts/season-feed.mjs) merges JamBase,
// Ticketmaster and what the files still hold (Do512's shows) into one file per
// season, and every name it writes becomes a pick key that can never be
// renamed, so a wrong merge or a wrong split is permanent. These run offline:
// no source is read.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  keyOf, venueName, headlinerFromTitle, tidyHeadliner, nightOf, ticketsOf,
  nearName, mergeShows, heldShows, heldAlone, takenDown, clampName, monthOf, seasonOf,
} from '../scripts/season-feed.mjs';
import * as feed from '../scripts/season-feed.mjs';
import { CITIES } from '../scripts/season-cities.mjs';

const pickSeason = (s) => [s.id, s.name, s.year, s.startsOn, s.endsOn];

const show = (o) => ({ date: '2026-10-02', venue: 'Mohawk', title: o.headliner, with: [], ...o });
// A show a season file has from Do512, which no run reads any more, as the merge meets it.
const RUN = ['jambase', 'ticketmaster'];
const held = ({ id = 'd', sources = { do512: id }, ...o }) => heldShows([{ date: '2026-10-02', venue: 'Mohawk', ...o, sources }], RUN, '2026-01-01')[0];

test('one headliner in one room on one night is one show, whatever the two clocks say', () => {
  // Do512 had printed the doors (7 PM), Ticketmaster the start (8 PM): the trial
  // run of 2026-09-25 had "Fcukers 7 PM / Fcukers 8 PM" as two cards.
  const out = mergeShows([
    held({ id: '1', name: 'Fcukers', time: '7 PM', page: { url: 'https://do512.com/x', at: 'Do512' }, with: ['Opener'] }),
    show({ source: 'ticketmaster', id: 't1', headliner: 'Fcukers', time: '8 PM', presales: [] }),
  ]);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].sources, { do512: '1', ticketmaster: 't1' });
  assert.equal(out[0].time, '8 PM', 'the seller is read now, the file was read weeks ago');
  assert.deepEqual([out[0].page.at, out[0].with], ['Do512', ['Opener']], 'and what only the file knows stays');
});

test('one source listing an early and a late show keeps two shows, and each pairs with its own time', () => {
  const out = mergeShows([
    held({ id: 'e', name: 'Matt Mathews', time: '7 PM' }),
    held({ id: 'l', name: 'Matt Mathews', time: '10:15 PM' }),
    show({ source: 'ticketmaster', id: 'tl', headliner: 'Matt Mathews', time: '10:15 PM', tickets: { url: 'https://www.ticketmaster.com/l', at: 'Ticketmaster' } }),
  ]);
  assert.equal(out.length, 2);
  const late = out.find((s) => s.time === '10:15 PM');
  assert.equal(late.sources.ticketmaster, 'tl', 'the late listing joins the late show');
  assert.equal(out.find((s) => s.time === '7 PM').sources.ticketmaster, undefined);
});

test('two sources spelling one act differently in one room merge; different acts do not', () => {
  assert.equal(nearName(keyOf('Gable Price'), keyOf('Gable Price And Friends')), true);
  assert.equal(nearName(keyOf('Joy Oladukun'), keyOf('Joy Oladokun')), true);
  assert.equal(nearName(keyOf('Alaska Thunderfuck'), keyOf('Alaska Thunderf**k')), true);
  assert.equal(nearName(keyOf('Chat Pile'), keyOf('Virga')), false);
  // Short names are never fuzzy: one letter apart is a different band.
  assert.equal(nearName(keyOf('Muna'), keyOf('Mura')), false);
});

test('a source listing one show twice at the same minute is one show', () => {
  const out = mergeShows([
    show({ source: 'jambase', id: 'a', headliner: 'Alaska Thunderfuck', time: '8 PM' }),
    show({ source: 'jambase', id: 'b', headliner: 'Alaska Thunderf**k', time: '8 PM' }),
  ]);
  assert.equal(out.length, 1);
});

test('two rooms or two nights are never merged', () => {
  const out = mergeShows([
    held({ id: '1', name: 'ZHU', time: '9 PM', date: '2026-10-23' }),
    show({ source: 'ticketmaster', id: '2', headliner: 'ZHU', time: '9 PM', date: '2026-10-25' }),
    show({ source: 'ticketmaster', id: '3', headliner: 'ZHU', time: '9 PM', date: '2026-10-23', venue: "Stubb's" }),
  ]);
  assert.equal(out.length, 3);
});

test('what a listing adds to a name comes off, so night 2 shares night 1\'s pick', () => {
  assert.equal(tidyHeadliner('ZHU (Night 1) at The Concourse Project', 'Concourse Project'), 'ZHU');
  assert.equal(tidyHeadliner('Bob Schneider (Early Show)', 'Antone\'s'), 'Bob Schneider');
  // "at" that is not the room stays: it is part of the name.
  assert.equal(tidyHeadliner('Live at the Apollo Revue', 'Mohawk'), 'Live at the Apollo Revue');
  assert.equal(headlinerFromTitle('Official 2026 ACL Nights: Bleachers w/ Montclair'), 'Bleachers');
  assert.equal(headlinerFromTitle('An Evening with CG5'), 'CG5');
  assert.equal(headlinerFromTitle('An Intimate Evening with Bob Schneider w/ Guest'), 'Bob Schneider');
});

test('the sources\' spellings of a room land on one location', () => {
  assert.equal(venueName('The Mohawk-Austin'), 'Mohawk');
  assert.equal(venueName('Mohawk Austin'), 'Mohawk');
  assert.equal(venueName('Radio East'), 'Radio/East');
  assert.equal(venueName('ACL Live at The Moody Theater'), 'ACL Live');
  assert.equal(venueName('13th floor'), '13th Floor');
});

test('an after-midnight start belongs to the night before', () => {
  assert.equal(nightOf('2026-10-03', '01:30'), '2026-10-02');
  assert.equal(nightOf('2026-10-03', '21:00'), '2026-10-03');
  // A date with no clock stays on its date (JamBase's festivals, 2026-09-25).
  assert.equal(nightOf('2026-11-13', ''), '2026-11-13');
  assert.equal(nightOf('2026-11-13', undefined), '2026-11-13');
});

test('a ticket link names its seller, and resale sites are not sellers', () => {
  assert.deepEqual(ticketsOf('http://www.ticketmaster.com/event/1'), { url: 'https://www.ticketmaster.com/event/1', at: 'Ticketmaster' });
  assert.equal(ticketsOf('https://www.stubhub.com/x'), null);
  assert.equal(ticketsOf('not a url'), null);
});

test('a name longer than a pick key may be is cut at a word', () => {
  const long = `${'Word '.repeat(30)}End`;
  const cut = clampName(long);
  assert.ok(cut.length <= 100);
  assert.ok(!cut.endsWith(' '));
  assert.equal(clampName('MUNA'), 'MUNA');
});

test('a short name is not the start of a longer one (review, 2026-09-25)', () => {
  // "The Band" keys as "band"; "Band of Horses" in the same room that night is another act.
  assert.equal(nearName(keyOf('The Band'), keyOf('Band of Horses')), false);
  const out = mergeShows([
    held({ id: '1', name: 'The Band', time: '7 PM' }),
    show({ source: 'ticketmaster', id: '2', headliner: 'Band of Horses', time: '10 PM' }),
  ]);
  assert.equal(out.length, 2);
});

test('a near spelling hours apart is another show', () => {
  const out = mergeShows([
    held({ id: '1', name: 'Gable Price', time: '6 PM' }),
    show({ source: 'jambase', id: '2', headliner: 'Gable Price And Friends', time: '10 PM' }),
  ]);
  assert.equal(out.length, 2);
});

test('names with no Latin letters keep keys of their own, and never an empty one', () => {
  assert.notEqual(keyOf('坂本龍一'), '');
  assert.notEqual(keyOf('坂本龍一'), keyOf('宇多田ヒカル'));
  assert.equal(keyOf('!!!'), '!!!');
  const out = mergeShows([
    held({ id: '1', name: '坂本龍一', time: '8 PM' }),
    show({ source: 'ticketmaster', id: '2', headliner: '宇多田ヒカル', time: '8 PM' }),
  ]);
  assert.equal(out.length, 2);
});

test('a city runs in seasons, each its own entry with a window (Kevin, 2026-09-25)', () => {
  assert.deepEqual(pickSeason(seasonOf('2026-09-25')), ['austin-fall-2026', "Austin Fall", "'26", '2026-09-01', '2026-11-30']);
  // Winter wears the year of its January: December 2026 is Austin Winter '27.
  assert.deepEqual(pickSeason(seasonOf('2026-12-01')), ['austin-winter-2027', 'Austin Winter', "'27", '2026-12-01', '2027-02-28']);
  assert.deepEqual(pickSeason(seasonOf('2027-02-28')), ['austin-winter-2027', 'Austin Winter', "'27", '2026-12-01', '2027-02-28']);
  assert.equal(seasonOf('2028-01-10').endsOn, '2028-02-29', 'a leap February ends on the 29th');
  assert.equal(seasonOf('2027-03-01').id, 'austin-spring-2027');
  assert.equal(seasonOf('2027-08-31').id, 'austin-summer-2027');
  assert.equal(monthOf('2027-01-15'), 'January', 'a season is three months, so a month label is just its name');
});

test('the Long Center answers to its main hall’s name, so one show is never listed twice', () => {
  assert.equal(feed.venueName('Michael & Susan Dell Hall'), 'Long Center');
  assert.equal(feed.venueName('Dell Hall at the Long Center'), 'Long Center');
  assert.equal(feed.venueName('Long Center for the Performing Arts'), 'Long Center');
});

// One show under two spellings splits its picks (2026-12-22): the pairs below
// are the ones the 2026-12-17 run listed twice, and the ones that must stay two.
const tix = (url) => ({ tickets: ticketsOf(url) });
const MK = { venue: 'Concourse Project', date: '2027-04-16', time: '9 PM', title: 'MK at The Concourse Project' };
const SEE = (n) => `https://prod-nts-api.seeticketsusa.us/v1.0.0/promote/${Buffer.from(`aff:STUS-${n}:18`).toString('base64').replace(/=+$/, '')}/clickthru?utm_source=jambase`;
const EVENTIM = (n) => `https://wl.eventim.us/event/Some-Act-at-The-Concourse-Project/${n}?afflky=TheConcourseProject`;

test('a ticket link gives the seller\'s own number for the night, through any affiliate wrapper', () => {
  const tm = 'https://www.ticketmaster.com/crush40-dallas-texas-03-30-2027/event/0C00652416BED8DC';
  assert.equal(feed.ticketEventOf(tm), 'tm:0C00652416BED8DC');
  assert.equal(feed.ticketEventOf(`https://ticketmaster.evyy.net/c/252938/271177/4272?u=${encodeURIComponent(`${tm}?x=1`)}&utm_source=jambase`), 'tm:0C00652416BED8DC');
  assert.equal(feed.ticketEventOf(SEE(712468)), 'see:712468', 'JamBase wraps See Tickets\' number in base64');
  assert.equal(feed.ticketEventOf(EVENTIM(712468)), 'see:712468', 'and Eventim prints the same one');
  assert.equal(feed.ticketEventOf('https://etix.prf.hn/click/camref:1/destination:https://www.etix.com/ticket/p/62452046/starbenders?utm_source=jambase'), 'etix:62452046');
  assert.equal(feed.ticketEventOf('https://www.axs.com/events/1690509/babes-in-canyon-tickets?cid=x'), 'axs:1690509');
  for (const none of ['https://www.ticketmaster.com/moody-center-tickets-austin/venue/98912', 'https://www.axs.com/venues/1/3ten', '', null]) assert.equal(feed.ticketEventOf(none), null, `${none} names no one event`);
});

test('two sources selling one ticket event list one show, whatever each calls it', () => {
  const dancing = mergeShows([
    held({ id: 'd', venue: 'Moody Center', name: 'Dancing with Stars: Live!', time: '7:30 PM', ...tix('https://www.ticketmaster.com/event/3A006538C5B915A0?utm_source=moodysite') }),
    show({ source: 'ticketmaster', id: 't', venue: 'Moody Center', headliner: 'Dancing with the Stars', title: 'Dancing with the Stars: Live! - 2027 Tour', time: '7:30 PM', ...tix('https://www.ticketmaster.com/dancing-with-the-stars-live-2027/event/3A006538C5B915A0') }),
  ]);
  assert.equal(dancing.length, 1);
  const strangers = mergeShows([
    show({ source: 'ticketmaster', id: 't', headliner: 'Ada', time: '7 PM', ...tix('https://www.ticketmaster.com/a/event/1A') }),
    show({ source: 'jambase', id: 'j', headliner: 'Bo', time: '8 PM', ...tix('https://www.ticketmaster.com/a/event/1A') }),
  ]);
  assert.equal(strangers.length, 1);
  assert.deepEqual(strangers[0].with, ['Bo'], 'the act the other source billed stays on the bill');
});

test('the same names without a ticket in common: initials, spacing and filler words are spellings of one act', () => {
  for (const [a, b] of [['MK', 'Marc Kinchen'], ['Crush40', 'Crush 40'], ['Dancing with Stars: Live!', 'Dancing with the Stars'], ['Reggae Rise Up Festival', 'Reggae Rise Up Texas (Dallas)']]) {
    assert.equal(nearName(keyOf(a), keyOf(b)), true, `${a} / ${b}`);
    assert.equal(mergeShows([held({ id: '1', name: a, time: '9 PM' }), show({ source: 'jambase', id: '2', headliner: b, time: '9 PM' })]).length, 1, `${a} / ${b}`);
  }
  for (const [a, b] of [['MK', 'Marc Kinchen Trio'], ['Dillstradamus', 'Flosstradamus'], ['Texas Live', 'Austin Tour'], ['The Blues Festival', 'Austin Blues'], ['Ballet Austin', 'Ballet Dallas']]) {
    assert.equal(nearName(keyOf(a), keyOf(b)), false, `${a} / ${b}`);
  }
});

test('one act in one room under two spellings of the room is one show; in two real rooms it is two', () => {
  const at = (venue, id, o = {}) => show({ source: 'ticketmaster', id, headliner: 'Noah Kahan', time: '6:30 PM', venue, ...o });
  assert.equal(mergeShows([at('Darrell K Royal - Memorial Stadium', '1'), at('Darrell K Royal Texas Memorial Stadium', '2')]).length, 1, 'even in a city list that knows neither');
  assert.equal(mergeShows([at('South Side Ballroom', '1'), at('South Side Music Hall', '2', { source: 'jambase' })]).length, 2);
  assert.equal(mergeShows([at('Darrell K Royal - Memorial Stadium', '1'), at('Darrell K Royal Texas Memorial Stadium', '2', { headliner: 'Texas Longhorns' })]).length, 2, 'a near room alone is never enough');
  for (const s of ['Darrell K Royal - Memorial Stadium', 'Darrell K. Royal–Texas Memorial Stadium']) assert.equal(venueName(s), 'Darrell K Royal Stadium');
  assert.equal(venueName('State Theater'), 'Paramount Theatre', 'the Stateside\'s old name');
});

test('a co-headliner is found by the act the ticket link is filed under', () => {
  const [one, ...rest] = mergeShows([
    held({ id: 'd', venue: '3TEN', name: 'Babes In Canyon', time: '8 PM' }),
    show({ source: 'jambase', id: 'j', venue: '3TEN', headliner: 'Smokey Brights', time: '8 PM', ...tix('https://www.axs.com/events/1690509/babes-in-canyon-tickets') }),
  ]);
  assert.equal(rest.length, 0);
  assert.deepEqual([one.held.name, feed.billBeside(one, one.held.name)], ['Babes In Canyon', ['Smokey Brights']], 'the name its picks hang on, and the act now billed first beside it');
});

test('a matinee and an evening stay two shows, even when another source lists only one, or one link sells both', () => {
  const tm = [show({ source: 'ticketmaster', id: 'm', headliner: 'Beetlejuice', time: '2 PM' }), show({ source: 'ticketmaster', id: 'e', headliner: 'Beetlejuice', time: '8 PM' })];
  const one = mergeShows([held({ id: 'd', name: 'Beetlejuice', time: '8 PM' }), ...tm.map((s) => ({ ...s }))]);
  assert.deepEqual(one.map((s) => [s.time, s.sources.ticketmaster, s.sources.do512]).sort(), [['2 PM', 'm', undefined], ['8 PM', 'e', 'd']]);
  const link = tix('https://www.prekindle.com/promo/id/-2852527948948570371');
  const shared = mergeShows([show({ source: 'jambase', id: 'm', headliner: 'Beetlejuice', time: '2 PM', ...link }), show({ source: 'jambase', id: 'e', headliner: 'Beetlejuice', time: '8 PM', ...link })]);
  assert.equal(shared.length, 2);
});

test('the seller\'s clock is the one shown, and doors beside another start stay out', () => {
  // Do512 printed noon when it had no curtain time: Phantom of the Opera,
  // Jan 20 2027, 7:30 PM on the tickets and on the theatre's own calendar.
  const at = { venue: 'Bass Concert Hall', date: '2027-01-20' };
  const noon = (o = {}) => held({ ...at, id: 'd', name: 'Phantom of the Opera', time: '12 PM', genre: 'theatre', ...o });
  const sold = (id, time, o = {}) => show({ ...at, source: 'ticketmaster', id, headliner: 'Phantom Of The Opera', title: 'Phantom Of The Opera (Touring)', time, theatre: true, ...o });
  const jam = (time, doors) => show({ ...at, source: 'jambase', id: 'j', headliner: 'Phantom of the Opera', time, doors });
  const seen = (all) => mergeShows(all).map((s) => [s.time, s.sources]).sort();
  assert.deepEqual(seen([noon(), sold('e', '7:30 PM')]), [['7:30 PM', { do512: 'd', ticketmaster: 'e' }]]);
  assert.deepEqual(seen([noon(), jam('7:30 PM')]), [['7:30 PM', { do512: 'd', jambase: 'j' }]], 'nor does the file outrank JamBase');
  assert.deepEqual(seen([noon(), sold('e', null)]), [['12 PM', { do512: 'd', ticketmaster: 'e' }]], 'a seller with no clock corrects nothing');
  assert.deepEqual(mergeShows([sold('e', '7:30 PM'), jam('12 PM')]).map((s) => s.time), ['7:30 PM'], 'JamBase sells nothing, so it never moves the clock');
  const doors = (...all) => mergeShows([sold('e', '7:30 PM'), ...all]).map((s) => [s.time, s.doors || null]);
  assert.deepEqual(doors(noon({ doors: '11 AM' }), jam('12 PM', '11 AM')), [['7:30 PM', null]], 'a 7:30 PM show never says doors at 11 AM');
  assert.deepEqual(doors(jam('7:30 PM', '6:30 PM')), [['7:30 PM', '6:30 PM']], 'a source that agrees on the start brings its doors');
  const late = mergeShows([sold('e', '12:30 AM'), noon({ time: '11:30 PM', doors: '11 PM' })]);
  assert.deepEqual(late.map((s) => [s.time, s.doors]), [['12:30 AM', '11 PM']], 'an hour apart across midnight is an hour');
  const flagged = (start) => feed.ticketmasterShow({ id: 'x', name: 'Phantom', dates: { start: { localDate: '2027-01-20', localTime: '12:00:00', ...start } } }, CITIES.austin, true);
  assert.deepEqual([flagged({}).time, flagged({ timeTBA: true }).time, flagged({ noSpecificTime: true }).time], ['12 PM', null, null], 'a start the seller has not announced is no clock');
  // The seller lists a matinee and an evening: two shows, whatever noon says.
  assert.deepEqual(seen([noon(), sold('m', '2 PM'), sold('e', '8 PM')]), [['2 PM', { do512: 'd', ticketmaster: 'm' }], ['8 PM', { ticketmaster: 'e' }]]);
  assert.deepEqual(seen([noon({ id: 'dm', time: '2 PM' }), noon({ id: 'de', time: '8 PM' }), sold('e', '8 PM')]), [['2 PM', { do512: 'dm' }], ['8 PM', { do512: 'de', ticketmaster: 'e' }]], 'nor does a matinee only the file has take the evening\'s clock');
});

test('a show the file has from a source no longer read is held; one still read, over or unlisted is not', () => {
  const at = { name: 'Ada', venue: 'Mohawk', date: '2027-01-09' };
  const file = [{ ...at, sources: { do512: '1' } }, { ...at, name: 'Bo', sources: { do512: '2', ticketmaster: 't' } }, { ...at, name: 'Cy', sources: { jambase: 'j' } },
    { ...at, name: 'Dee', date: '2026-12-23', sources: { do512: '3' } }, { ...at, name: 'Eve', unlisted: '2026-12-10', sources: { do512: '4' } }];
  assert.deepEqual(heldShows(file, RUN, '2026-12-24').map((s) => [s.source, s.id, s.headliner]), [['do512', '1', 'Ada'], ['do512', '2', 'Bo']]);
  assert.deepEqual(heldShows(file, ['ticketmaster'], '2026-12-24').map((s) => s.headliner), ['Ada', 'Bo', 'Cy'], 'a keyed source its flag skips can\'t take a show down either');
  // A skipped source's word stands until it is read again; Do512's gives way to a seller still selling.
  const off = { cancelled: { on: '2026-12-17' }, presales: [{ name: 'Fans', start: '2026-12-28T16:00:00Z' }] };
  const [skipped] = heldShows([{ ...at, ...off, sources: { do512: '1', ticketmaster: 't' } }], ['jambase'], '2026-12-24');
  assert.deepEqual([skipped.source, skipped.cancelled, skipped.presales], ['ticketmaster', true, off.presales]);
  const on = show({ ...at, source: 'jambase', id: 'j', headliner: 'Ada', cancelled: false });
  assert.equal(mergeShows([{ ...on }, skipped])[0].cancelled, true);
  assert.ok(!mergeShows([{ ...on }, heldShows([{ ...at, ...off, sources: { do512: '1' } }], RUN, '2026-12-24')[0]])[0].cancelled);
  // Nobody live lists either now: Ada was only ever Do512's, but Ticketmaster dropped Bo.
  const [ada, bo] = mergeShows(heldShows(file, RUN, '2026-12-24'));
  assert.deepEqual([heldAlone(ada, RUN), takenDown(ada, RUN)], [true, false]);
  assert.deepEqual([heldAlone(bo, RUN), takenDown(bo, RUN)], [true, true]);
  const [again] = mergeShows([...heldShows([file[1]], RUN, '2026-12-24'), show({ ...at, source: 'jambase', id: 'j', headliner: 'Bo' })]);
  assert.deepEqual([heldAlone(again, RUN), takenDown(again, RUN), again.held.name], [false, false, 'Bo'], 'another live source still lists it');
});

test('Ticketmaster\'s page for a room another seller sells gives way to that seller\'s', () => {
  const at = { venue: 'ACL Live', headliner: 'Wheeler Walker Jr.', time: '8 PM' };
  const tm = (event) => show({ ...at, source: 'ticketmaster', id: event, ...tix(`https://www.ticketmaster.com/event/${event}`) });
  const axs = tix('https://www.axs.com/events/1479213/wheeler-walker-jr-tickets');
  const seller = (...all) => mergeShows(all)[0].tickets.at;
  assert.equal(seller(tm('Z7r9jZ1A7Poo9'), show({ ...at, source: 'jambase', id: 'j', ...axs })), 'AXS');
  assert.equal(seller(tm('Z7r9jZ1A7Poo9'), held({ venue: at.venue, name: at.headliner, time: at.time, ...axs })), 'AXS', 'the link the file already had counts');
  assert.equal(seller(tm('3A0064D4B74DB03F'), show({ ...at, source: 'jambase', id: 'j', ...axs })), 'Ticketmaster', 'its own sale stands');
  assert.equal(seller(tm('Z7r9jZ1A7Poo9'), show({ ...at, source: 'jambase', id: 'j' })), 'Ticketmaster', 'with no other link, it is better than none');
});

test('every act a live source bills is on the bill, the file\'s only where they have none, and a play never bills its cast', () => {
  const at = { headliner: 'Ada', time: '8 PM' };
  const file = held({ name: 'Ada', time: '8 PM', with: ['Dee'] });
  const [one] = mergeShows([show({ ...at, source: 'ticketmaster', id: 't', with: ['Bo'] }), show({ ...at, source: 'jambase', id: 'j', with: ['BO', 'Cy'] }), file]);
  assert.deepEqual(one.with, ['Bo', 'Cy'], 'Dee was last week\'s');
  assert.deepEqual(mergeShows([show({ ...at, source: 'ticketmaster', id: 't' }), file])[0].with, ['Dee']);
  const [play] = mergeShows([show({ ...at, source: 'ticketmaster', id: 't', theatre: true }), show({ ...at, source: 'jambase', id: 'j', with: ['A Cast Member'] })]);
  assert.deepEqual(play.with, []);
});

test('one source listing one start twice is one show, though another source prints its doors', () => {
  const out = mergeShows([
    held({ id: 'd', name: 'New Order', time: '7 PM' }),
    show({ source: 'ticketmaster', id: 't1', headliner: 'New Order', time: '8 PM' }),
    show({ source: 'ticketmaster', id: 't2', headliner: 'New Order', time: '8 PM' }),
  ]);
  assert.equal(out.length, 1);
});

test('two acts in one room an hour apart stay two, and a short name inside another word is no match', () => {
  assert.equal(mergeShows([held({ id: '1', name: 'Brooke Alexx', time: '5:30 PM' }), held({ id: '2', name: 'DIIV', time: '6:30 PM' })]).length, 2);
  assert.equal(mergeShows([held({ id: '1', name: 'Nashville Pussy', time: '8 PM' }), show({ source: 'jambase', id: '2', headliner: 'Ash', time: '8 PM' })]).length, 2);
});

test('two nights stay two; only one ticket event no source lists on both nights is one show, on the live listing\'s date', () => {
  const night = (source, id, date, n) => (source === 'do512' ? held({ ...MK, id, date, name: 'Silva Bumpa', ...tix(EVENTIM(n)) })
    : show({ ...MK, source, id, date, headliner: 'Silva Bumpa', title: 'Silva Bumpa', ...tix(SEE(n)) }));
  const one = mergeShows([night('do512', 'd', '2027-03-13', 712486), night('jambase', 'j', '2027-03-12', 712486)]);
  assert.deepEqual(one.map((s) => s.date), ['2027-03-12'], 'Do512 had the wrong night; the venue\'s calendar says the 12th');
  assert.equal(mergeShows([night('do512', 'd', '2027-03-13', 1), night('jambase', 'j', '2027-03-12', 2)]).length, 2, 'two ticket events');
  assert.equal(mergeShows([night('do512', 'd1', '2027-03-12', 1), night('do512', 'd2', '2027-03-13', 1), night('jambase', 'j', '2027-03-12', 1)]).length, 2, 'a two-night run on one link');
  assert.equal(mergeShows([night('do512', 'd', '2027-03-20', 1), night('jambase', 'j', '2027-03-12', 1)]).length, 2, 'a week apart is a reschedule or another show');
});

test('a listing keeps the name its file gave it, so a week\'s new spelling never leaves its picks behind', () => {
  const [now] = mergeShows([show({ source: 'ticketmaster', id: 't', date: '2027-02-27', headliner: 'Rumours ATL', time: '8 PM' }), show({ source: 'jambase', id: 'j', date: '2027-02-27', headliner: 'Rumours ATL', time: '8 PM' })]);
  const was = { name: 'Rumours ATL: A Fleetwood Mac Tribute', date: '2027-02-27', sources: { jambase: 'j' } };
  assert.equal(feed.nameBefore(now, [was]), was.name);
  assert.equal(feed.nameBefore(now, [{ ...was, date: '2027-02-28' }]), null, 'another night is another listing');
  assert.equal(feed.nameBefore(now, [{ ...was, name: 'Mirage' }]), null, 'a listing that now bills someone else takes the new name');
  assert.equal(feed.nameBefore(now, [{ ...was, name: 'Rumours', unlisted: '2026-12-10' }, was]), was.name, 'the name still on the wall comes first');
  // A show only Do512 listed, met again through another source: the ticket says it is the same one.
  const [mk] = mergeShows([show({ ...MK, source: 'jambase', id: 'j', headliner: 'MK', ...tix(SEE(712468)) })]);
  assert.equal(feed.nameBefore(mk, [{ name: 'Marc Kinchen', date: MK.date, sources: { do512: 'd' }, ...tix(EVENTIM(712468)) }]), 'Marc Kinchen');
});

test('a show that keeps its name keeps the act another source bills first', () => {
  const bill = { date: '2027-03-19', time: '7 PM', title: 'The Metal Saint Tour' };
  const [now] = mergeShows([show({ ...bill, source: 'ticketmaster', id: 't', headliner: 'Metal Church', with: ['Armored Saint', 'Opener'] }), show({ ...bill, source: 'jambase', id: 'j', headliner: 'Armored Saint', with: ['Metal Church'] })]);
  const name = feed.nameBefore(now, [{ name: 'Armored Saint', date: bill.date, sources: { jambase: 'j' } }]);
  assert.equal(name, 'Armored Saint');
  assert.deepEqual(feed.billBeside(now, name), ['Metal Church', 'Opener']);
  assert.deepEqual(feed.billBeside({ headliner: 'ALASKA', with: [] }, 'Alaska Thunderfuck'), [], 'a shorter spelling of the name is not another act');
  assert.deepEqual(feed.billBeside({ headliner: 'Hell’s Kitchen', with: [], theatre: true }, 'The Musical'), [], 'theatre is billed by its show alone');
});

// The freeze moves only when a season is born, so a routine week's PR is data
// alone and takes the merge gate's data lane (.gabby/data-folders, 2026-12-02).
const seasonFile = (id, names) => ({ id, artists: names.map(([name, date]) => ({ name, date, day: monthOf(date) })) });
test('a routine week leaves the freeze alone; a season born moves it, and every season catches up', () => {
  const was = seasonFile('austin-winter-2027', [['Ada', '2026-12-04']]);
  const now = seasonFile('austin-winter-2027', [['Ada', '2026-12-04'], ['Bo', '2027-01-09']]);
  const frozen = { 'austin-winter-2027': { frozenAt: '2026-12-01', id: 'austin-winter-2027', names: ['Ada'], days: ['December'] } };
  const routine = feed.freezeUpdate(frozen, [now], new Map([[was.id, was]]), '2026-12-03');
  assert.deepEqual(routine, { errors: [], festivals: null });

  const born = seasonFile('austin-spring-2027', [['Cy', '2027-03-02']]);
  const grown = feed.freezeUpdate(frozen, [now, born], new Map([[was.id, was]]), '2026-12-10');
  assert.deepEqual(grown.errors, []);
  assert.deepEqual(grown.festivals['austin-winter-2027'], { frozenAt: '2026-12-01', id: 'austin-winter-2027', names: ['Ada', 'Bo'], days: ['December', 'January'] });
  assert.equal(grown.festivals['austin-spring-2027'].frozenAt, '2026-12-10');
});

test('a run missing a name its file held stops, frozen or not (names are pick keys)', () => {
  const was = seasonFile('austin-winter-2027', [['Ada', '2026-12-04'], ['Bo', '2027-01-09']]);
  const now = seasonFile('austin-winter-2027', [['Ada', '2026-12-04']]);
  const frozen = { 'austin-winter-2027': { frozenAt: '2026-12-01', id: 'austin-winter-2027', names: ['Ada'], days: ['December'] } };
  const out = feed.freezeUpdate(frozen, [now], new Map([[was.id, was]]), '2026-12-10');
  assert.equal(out.errors.length, 1);
  assert.match(out.errors[0], /held by its file before this run.*Bo.*January/);
  const lostFrozen = feed.freezeUpdate(frozen, [seasonFile('austin-winter-2027', [['Bo', '2027-01-09']])], new Map(), '2026-12-10');
  assert.match(lostFrozen.errors[0], /frozen.*Ada, December/);
});
