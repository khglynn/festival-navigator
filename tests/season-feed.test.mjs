// The Austin season feed's judgment calls (2026-09-25), each pinned to the
// real listing that taught it. The feed (scripts/season-feed.mjs) merges
// Do512, JamBase and Ticketmaster into one file per Austin season, and every
// name it writes becomes a pick key that can never be renamed, so a wrong
// merge or a wrong split is permanent. These run offline: no source is read.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  keyOf, venueName, headlinerFromTitle, tidyHeadliner, nightOf, ticketsOf,
  nearName, mergeShows, clampName, monthOf, seasonOf,
} from '../scripts/season-feed.mjs';
import * as feed from '../scripts/season-feed.mjs';
import { CITIES } from '../scripts/season-cities.mjs';

const pickSeason = (s) => [s.id, s.name, s.year, s.startsOn, s.endsOn];

const show = (o) => ({ date: '2026-10-02', venue: 'Mohawk', title: o.headliner, with: [], ...o });

test('one headliner in one room on one night is one show, whatever the two clocks say', () => {
  // Do512 printed the doors (7 PM), Ticketmaster the start (8 PM): the trial
  // run of 2026-09-25 had "Fcukers 7 PM / Fcukers 8 PM" as two cards.
  const out = mergeShows([
    show({ source: 'do512', id: '1', headliner: 'Fcukers', time: '7 PM', page: { url: 'https://do512.com/x', at: 'Do512' } }),
    show({ source: 'ticketmaster', id: 't1', headliner: 'Fcukers', time: '8 PM', presales: [] }),
  ]);
  assert.equal(out.length, 1);
  assert.deepEqual(Object.keys(out[0].sources).sort(), ['do512', 'ticketmaster']);
});

test('one source listing an early and a late show keeps two shows, and each pairs with its own time', () => {
  const out = mergeShows([
    show({ source: 'do512', id: 'e', headliner: 'Matt Mathews', time: '7 PM' }),
    show({ source: 'do512', id: 'l', headliner: 'Matt Mathews', time: '10:15 PM' }),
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
    show({ source: 'do512', id: '1', headliner: 'ZHU', time: '9 PM', date: '2026-10-23' }),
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
    show({ source: 'do512', id: '1', headliner: 'The Band', time: '7 PM' }),
    show({ source: 'ticketmaster', id: '2', headliner: 'Band of Horses', time: '10 PM' }),
  ]);
  assert.equal(out.length, 2);
});

test('a near spelling hours apart is another show', () => {
  const out = mergeShows([
    show({ source: 'do512', id: '1', headliner: 'Gable Price', time: '6 PM' }),
    show({ source: 'jambase', id: '2', headliner: 'Gable Price And Friends', time: '10 PM' }),
  ]);
  assert.equal(out.length, 2);
});

test('names with no Latin letters keep keys of their own, and never an empty one', () => {
  assert.notEqual(keyOf('坂本龍一'), '');
  assert.notEqual(keyOf('坂本龍一'), keyOf('宇多田ヒカル'));
  assert.equal(keyOf('!!!'), '!!!');
  const out = mergeShows([
    show({ source: 'do512', id: '1', headliner: '坂本龍一', time: '8 PM' }),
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

test('a Do512 03:59 start is no clock: the touring run keeps its own date and gets no "3:59 AM" (review of #108)', () => {
  assert.deepEqual(feed.do512Clock('2027-03-19T03:59:00-05:00'), { date: '2027-03-19', hhmm: '' });
  assert.equal(feed.nightOf('2027-03-19', feed.do512Clock('2027-03-19T03:59:00-05:00').hhmm), '2027-03-19', 'never moved to the night before');
  assert.deepEqual(feed.do512Clock('2027-03-20T01:30:00-05:00'), { date: '2027-03-20', hhmm: '01:30' }, 'a real after-midnight start is still a clock');
  assert.equal(feed.nightOf('2027-03-20', '01:30'), '2027-03-19', 'and still belongs to the night before');
  assert.deepEqual(feed.do512Clock(null), { date: '', hhmm: '' });
});

test('the Long Center answers to its main hall’s name, so one show is never listed twice', () => {
  assert.equal(feed.venueName('Michael & Susan Dell Hall'), 'Long Center');
  assert.equal(feed.venueName('Dell Hall at the Long Center'), 'Long Center');
  assert.equal(feed.venueName('Long Center for the Performing Arts'), 'Long Center');
});

test('a Do512 bill: the act the title names headlines, else the first act (review of #108)', () => {
  assert.deepEqual(feed.billOf('Rossi. at The Concourse Project', ['Blaise Bracic', 'Rossi.']), { headliner: 'Rossi.', with: ['Blaise Bracic'] },
    'an alphabetical list does not crown the support act');
  assert.deepEqual(feed.billOf('The Jungle Show w/ Gibbons, Vaughan', ['Billy F Gibbons', 'Jimmie Vaughan', 'Mike Flanigin']), { headliner: 'Billy F Gibbons', with: ['Jimmie Vaughan', 'Mike Flanigin'] },
    'a title naming none of its acts is never the name: YOURS matches by name');
  assert.deepEqual(feed.billOf('Spoon with The Lemonheads', ['The Lemonheads', 'Spoon']), { headliner: 'Spoon', with: ['The Lemonheads'] }, 'the earliest-named act');
  assert.deepEqual(feed.billOf('An Evening of Songs', ['Ashe', 'Fink']), { headliner: 'Ashe', with: ['Fink'] }, 'two acts the title does not name: the first, as before');
  assert.deepEqual(feed.billOf('Sap at Mohawk', ['Sapphire Lane']), { headliner: 'Sapphire Lane', with: [] }, 'a name is matched whole, never inside another word');
  assert.equal(feed.billOf('Toadies', []).headliner, 'Toadies', 'no list: the title is the bill');
  assert.equal(feed.billOf("Antone's R&B Christmas: LaLa Brooks (The Crystals), Willie Buck & More", ['La La Brooks', 'Soul Man Sam', 'Willie Buck']).headliner, 'La La Brooks',
    'the same letters without the spaces: the act named first headlines');
  assert.equal(feed.billOf('Big Sapphire Night', ['Sap', 'Lone Star']).headliner, 'Sap', 'a short name never matches inside a word (nothing named: the first act)');
  assert.equal(feed.billOf('Big Sapphire Night', ['Lone Star', 'Sap']).headliner, 'Lone Star');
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
    show({ source: 'do512', id: 'd', venue: 'Moody Center', headliner: 'Dancing with Stars: Live!', time: '7:30 PM', ...tix('https://www.ticketmaster.com/event/3A006538C5B915A0?utm_source=moodysite') }),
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
    assert.equal(mergeShows([show({ source: 'do512', id: '1', headliner: a, time: '9 PM' }), show({ source: 'jambase', id: '2', headliner: b, time: '9 PM' })]).length, 1, `${a} / ${b}`);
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
    show({ source: 'do512', id: 'd', venue: '3TEN', headliner: 'Babes In Canyon', time: '8 PM' }),
    show({ source: 'jambase', id: 'j', venue: '3TEN', headliner: 'Smokey Brights', time: '8 PM', ...tix('https://www.axs.com/events/1690509/babes-in-canyon-tickets') }),
  ]);
  assert.equal(rest.length, 0);
  assert.deepEqual([one.headliner, one.with], ['Babes In Canyon', ['Smokey Brights']]);
});

test('a matinee and an evening stay two shows, even when another source lists only one, or one link sells both', () => {
  const tm = [show({ source: 'ticketmaster', id: 'm', headliner: 'Beetlejuice', time: '2 PM' }), show({ source: 'ticketmaster', id: 'e', headliner: 'Beetlejuice', time: '8 PM' })];
  const one = mergeShows([show({ source: 'do512', id: 'd', headliner: 'Beetlejuice', time: '8 PM' }), ...tm.map((s) => ({ ...s }))]);
  assert.deepEqual(one.map((s) => [s.time, s.sources.ticketmaster, s.sources.do512]).sort(), [['2 PM', 'm', undefined], ['8 PM', 'e', 'd']]);
  const link = tix('https://www.prekindle.com/promo/id/-2852527948948570371');
  const shared = mergeShows([show({ source: 'jambase', id: 'm', headliner: 'Beetlejuice', time: '2 PM', ...link }), show({ source: 'jambase', id: 'e', headliner: 'Beetlejuice', time: '8 PM', ...link })]);
  assert.equal(shared.length, 2);
});

test('hours apart on one start, the ticket seller\'s clock is the one shown; doors beside a start still stand', () => {
  // Do512 prints noon when it has no curtain time: Phantom of the Opera,
  // Jan 20 2027, 7:30 PM on the tickets and on the theatre's own calendar.
  const at = { venue: 'Bass Concert Hall', date: '2027-01-20', theatre: true };
  const noon = (o = {}) => show({ ...at, source: 'do512', id: 'd', headliner: 'Phantom of the Opera', time: '12 PM', ...o });
  const sold = (id, time) => show({ ...at, source: 'ticketmaster', id, headliner: 'Phantom Of The Opera', title: 'Phantom Of The Opera (Touring)', time });
  const seen = (all) => mergeShows(all).map((s) => [s.time, s.sources]);
  assert.deepEqual(seen([noon(), sold('e', '7:30 PM')]), [['7:30 PM', { do512: 'd', ticketmaster: 'e' }]]);
  assert.equal(mergeShows([noon({ time: '8 PM', doors: '7 PM' }), sold('m', '2 PM')])[0].doors, null, 'the wrong start takes its doors with it: never doors after the show');
  assert.deepEqual(seen([noon({ time: '7 PM' }), sold('e', '8 PM')]), [['7 PM', { do512: 'd', ticketmaster: 'e' }]], 'an hour apart is doors and start: nothing moves');
  assert.deepEqual(seen([noon(), sold('e', null)]), [['12 PM', { do512: 'd', ticketmaster: 'e' }]], 'a seller with no clock corrects nothing');
  assert.deepEqual(seen([noon(), sold('e', '7:30 PM'), show({ ...at, source: 'jambase', id: 'j', headliner: 'Phantom of the Opera', time: '12 PM' })]).map(([t]) => t), ['7:30 PM'], 'JamBase sells nothing, so it never moves the clock back');
  // JamBase comes last, and may share the wrong start: its doors stay out too.
  const jam = (time, doors) => show({ ...at, source: 'jambase', id: 'j', headliner: 'Phantom of the Opera', time, doors });
  const withJam = (j) => mergeShows([noon({ doors: '11 AM' }), sold('e', '7:30 PM'), j]).map((s) => [s.time, s.doors]);
  assert.deepEqual(withJam(jam('12 PM', '11 AM')), [['7:30 PM', null]], 'a 7:30 PM show never says doors at 11 AM');
  assert.deepEqual(withJam(jam('7:30 PM', '6:30 PM')), [['7:30 PM', '6:30 PM']], 'a source that agrees on the start still brings its doors');
  const late = mergeShows([noon({ time: '11:30 PM', doors: '11 PM' }), sold('e', '12:30 AM')]);
  assert.deepEqual(late.map((s) => [s.time, s.doors]), [['11:30 PM', '11 PM']], 'an hour apart across midnight is an hour');
  const flagged = (start) => feed.ticketmasterShow({ id: 'x', name: 'Phantom', dates: { start: { localDate: '2027-01-20', localTime: '12:00:00', ...start } } }, CITIES.austin, true);
  assert.deepEqual([flagged({}).time, flagged({ timeTBA: true }).time, flagged({ noSpecificTime: true }).time], ['12 PM', null, null], 'a start the seller has not announced is no clock');
  // The seller lists a matinee and an evening: two shows, whatever noon says.
  assert.deepEqual(seen([noon(), sold('m', '2 PM'), sold('e', '8 PM')]), [['2 PM', { do512: 'd', ticketmaster: 'm' }], ['8 PM', { ticketmaster: 'e' }]]);
  assert.deepEqual(seen([noon({ id: 'dm', time: '2 PM' }), noon({ id: 'de', time: '8 PM' }), sold('e', '8 PM')]), [['2 PM', { do512: 'dm' }], ['8 PM', { do512: 'de', ticketmaster: 'e' }]], 'nor does a matinee only Do512 lists take the evening\'s clock');
});

test('one source listing one start twice is one show, though another source prints its doors', () => {
  const out = mergeShows([
    show({ source: 'do512', id: 'd', headliner: 'New Order', time: '7 PM' }),
    show({ source: 'ticketmaster', id: 't1', headliner: 'New Order', time: '8 PM' }),
    show({ source: 'ticketmaster', id: 't2', headliner: 'New Order', time: '8 PM' }),
  ]);
  assert.equal(out.length, 1);
});

test('two acts in one room an hour apart stay two, and a short name inside another word is no match', () => {
  assert.equal(mergeShows([show({ source: 'do512', id: '1', headliner: 'Brooke Alexx', time: '5:30 PM' }), show({ source: 'do512', id: '2', headliner: 'DIIV', time: '6:30 PM' })]).length, 2);
  assert.equal(mergeShows([show({ source: 'do512', id: '1', headliner: 'Nashville Pussy', time: '8 PM' }), show({ source: 'jambase', id: '2', headliner: 'Ash', time: '8 PM' })]).length, 2);
});

test('two nights stay two; only one ticket event no source lists on both nights is one show, on the seller\'s date', () => {
  const night = (source, id, date, n, o = {}) => show({ ...MK, source, id, date, headliner: 'Silva Bumpa', title: 'Silva Bumpa', ...tix(source === 'do512' ? EVENTIM(n) : SEE(n)), ...o });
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
  assert.deepEqual(feed.billBeside({ headliner: 'Hell’s Kitchen', tmName: 'A Cast Member', with: [], theatre: true }, 'The Musical'), [], 'theatre is billed by its show alone');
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
