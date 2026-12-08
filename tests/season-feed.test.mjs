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
