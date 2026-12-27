// A whole run of the season feed, over listings made up here: what a week does
// to the file a crew's picks hang on. Austin's list came from Do512 alone until
// its two other sources took over (2026-12-24), so the file each run starts
// from is Do512's. The two-source weeks are a private copy's (--with-jambase);
// the public list's own week is the last test. No network: tests/helpers/season-apis.mjs answers for the
// two APIs and throws for anyone else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TODAY = '2026-12-24';
const WINTER = 'austin-winter-2027.json';
const day = (i) => new Date(Date.UTC(2026, 11, 26 + (i % 60))).toISOString().slice(0, 10);

const jb = (id, name, date, venue, o = {}) => ({ identifier: `jambase:${id}`, name, startDate: `${date}T${o.at || '20:00'}`, url: `https://www.jambase.com/show/${id}`, location: { name: venue }, performer: [name, ...(o.with || [])].map((n) => ({ name: n })), offers: o.link ? [{ url: o.link }] : [] });
const tm = (id, name, date, venue, o = {}) => ({ id, name, url: `https://www.ticketmaster.com/event/${id}`, dates: { start: { localDate: date, localTime: `${o.at || '20:00'}:00` }, status: { code: 'onsale' } }, _embedded: { venues: [{ name: venue }], attractions: [{ name }] } });
// Enough other shows to be a plausible week.
const CROWD = {
  jambase: Array.from({ length: 420 }, (_, i) => jb(i, `Jam Act ${i}`, day(i), `Room ${i}`)),
  ticketmaster: Array.from({ length: 600 }, (_, i) => tm(`G${i}`, `Ticket Act ${i}`, day(i), `Hall ${i}`)),
};
const file = (id, name, date, venue, o = {}) => ({ name, day: 'January', date, venue, time: '8 PM', page: { url: `https://do512.com/${id}`, at: 'Do512' }, ...o, sources: { do512: id } });

function runs(prev, weeks, flags = ['--with-jambase']) {
  const dir = mkdtempSync(join(tmpdir(), 'season-run-'));
  try {
    writeFileSync(join(dir, WINTER), JSON.stringify({ id: 'austin-winter-2027', startsOn: '2026-12-01', artists: prev }));
    return weeks.map(({ jambase = [], ticketmaster = [], crowd = CROWD, today = TODAY }) => {
      writeFileSync(join(dir, 'apis.json'), JSON.stringify({ jambase: [...jambase, ...crowd.jambase], ticketmaster: [...ticketmaster, ...crowd.ticketmaster] }));
      const r = spawnSync(process.execPath, ['--import', join(ROOT, 'tests/helpers/season-apis.mjs'), join(ROOT, 'scripts/season-feed.mjs'), '--city', 'austin', ...flags], {
        encoding: 'utf8', env: { ...process.env, SEASON_OUT_DIR: dir, SEASON_APIS: join(dir, 'apis.json'), SEASON_TODAY: today, JAMBASE_API_KEY: 'x', TICKETMASTER_API_KEY: 'x' },
      });
      const { artists } = JSON.parse(readFileSync(join(dir, WINTER), 'utf8'));
      return { code: r.status, out: r.stdout, err: r.stderr, artists, of: (name) => artists.filter((a) => a.name === name) };
    });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('Austin runs without Do512: what it alone listed stays until its night, and what another source lists keeps its name', () => {
  const alone = file('1', 'Only Do512', '2027-01-09', 'Mohawk', { with: ['Opener'], tickets: { url: 'https://www.etix.com/ticket/p/1/x', at: 'Etix' } });
  const both = file('2', 'Marc Kinchen', '2027-01-15', 'Concourse Project', { with: ['Support'] });
  const listing = jb('mk', 'MK', '2027-01-15', 'The Concourse Project', { at: '21:00' });
  const billing = (...acts) => ({ ...listing, performer: ['MK', ...acts].map((name) => ({ name })) });
  const [first, second, billed, rebilled, dropped, after] = runs([alone, both], [
    { jambase: [listing] }, { jambase: [listing], today: '2026-12-31' }, { jambase: [billing('Bo')], today: '2027-01-01' }, { jambase: [billing('Cy')], today: '2027-01-02' },
    { today: '2027-01-07' }, { today: '2027-01-14' },
  ]);
  for (const week of [first, second, billed, rebilled, dropped, after]) assert.equal(week.code, 0, week.err);
  assert.match(first.err, /^asked: api\.data\.jambase\.com app\.ticketmaster\.com$/m, 'Do512 is asked nothing');
  assert.deepEqual(first.of('Only Do512'), [alone], 'byte for byte as it was');
  const [mk, ...twice] = first.of('Marc Kinchen');
  assert.equal(twice.length, 0);
  assert.equal(first.of('MK').length, 0, 'never a second time under the other source\'s spelling');
  assert.deepEqual([mk.time, mk.page.at, mk.with, mk.sources], ['9 PM', 'JamBase', ['Support'], { jambase: 'jambase:mk', do512: '2' }]);
  assert.deepEqual([second.of('Marc Kinchen'), second.of('Only Do512')], [[mk], [alone]], 'a second week changes neither');
  assert.deepEqual([billed, rebilled].map((week) => week.of('Marc Kinchen')[0].with), [['Bo'], ['Cy']], 'an act that leaves the bill leaves the card');
  // JamBase drops one: that show is off. The other's night passes, and it is a past show.
  assert.equal(dropped.of('Marc Kinchen')[0].unlisted, '2027-01-07');
  assert.deepEqual(after.of('Only Do512'), [alone], 'with nothing for anyone to do');
});

test('a broken read writes nothing, however many shows the file still holds', () => {
  const prev = Array.from({ length: 400 }, (_, i) => file(String(i), `Held ${i}`, day(i), `Club ${i}`, { day: { 12: 'December', '01': 'January', '02': 'February' }[day(i).slice(5, 7)] }));
  const [good, bad] = runs(prev, [{}, { crowd: { ...CROWD, jambase: CROWD.jambase.slice(0, 100) }, today: '2026-12-31' }]);
  assert.equal(good.code, 0, good.err);
  assert.equal(bad.code, 1);
  assert.match(bad.err, /not written/);
  assert.deepEqual(bad.artists, good.artists);
  // Enough listings to pass each source's floor, most of them long over: the
  // 400 shows the file holds would make this look like a full list.
  const stale = { jambase: Array.from({ length: 340 }, (_, i) => jb(i, `Over ${i}`, '2026-12-01', `Room ${i}`)), ticketmaster: Array.from({ length: 280 }, (_, i) => tm(`G${i}`, `Far ${i}`, '2027-09-10', `Hall ${i}`)) };
  const [thin] = runs(prev, [{ crowd: stale }]);
  assert.equal(thin.code, 1);
  assert.match(thin.out, /280 upcoming shows is outside.*only 0 shows in the next 90 days/s);
  assert.deepEqual(thin.artists, prev);
});

test('the public week: JamBase is never asked, and nothing it already listed goes', () => {
  const jam = (id, name, date, o = {}) => ({ name, day: 'January', date, venue: 'Mohawk', time: '8 PM', page: { url: `https://www.jambase.com/show/${id}`, at: 'JamBase' }, ...o, sources: { jambase: `jambase:${id}` } });
  const [ahead, hidden, past] = [jam('a', 'Jam Ahead', '2027-01-09'), jam('h', 'Jam Hidden', '2027-01-10', { unlisted: '2026-12-10' }), jam('p', 'Jam Past', '2026-12-05', { day: 'December' })];
  const both = jam('b', 'Jam And Tickets', '2027-01-12');
  const listed = tm('GB', 'Jam And Tickets', '2027-01-12', 'Mohawk');
  const [first, second] = runs([ahead, hidden, past, both], [{ ticketmaster: [listed] }, { ticketmaster: [listed], today: '2026-12-31' }], []);
  for (const week of [first, second]) {
    assert.equal(week.code, 0, week.err);
    assert.match(week.err, /^asked: app\.ticketmaster\.com$/m);
    for (const show of [ahead, hidden, past]) assert.deepEqual(week.of(show.name), [show], `${show.name}, byte for byte`);
    assert.deepEqual(week.of('Jam And Tickets').map((a) => a.sources), [{ ticketmaster: 'GB', jambase: 'jambase:b' }], 'still one show, and JamBase still credited for it');
    assert.ok(!week.artists.some((a) => a.name.startsWith('Jam Act')), 'no new JamBase show');
  }
});

test('a comedian already on the list stays through the weeks, picks and all; a new one never gets on', () => {
  const theatre = (id, name, date, genre) => ({ ...tm(id, name, date, 'Majestic Hall'), search: 'theatre',
    _embedded: { venues: [{ name: 'Majestic Hall' }], attractions: [{ name, classifications: [{ segment: { name: 'Arts & Theatre' }, genre: { name: genre } }] }] } });
  const listed = { name: 'Jimmy Carr', day: 'January', date: '2027-01-09', venue: 'Majestic Hall', time: '8 PM', tickets: { url: 'https://www.ticketmaster.com/event/Z1', at: 'Ticketmaster' }, genre: 'theatre', sources: { ticketmaster: 'Z1' } };
  const ticketmaster = [theatre('Z1', 'Jimmy Carr', '2027-01-09', 'Comedy'), theatre('Z2', 'Carrot Top', '2027-01-10', 'Comedy'), theatre('Z3', 'Hamilton', '2027-01-11', 'Theatre')];
  const weeks = runs([listed], [{ ticketmaster }, { ticketmaster, today: '2026-12-31' }], []);
  for (const week of weeks) {
    assert.equal(week.code, 0, week.err);
    assert.deepEqual(week.of('Jimmy Carr'), [listed], 'never marked unlisted, which would hide it and its picks');
    assert.equal(week.of('Carrot Top').length, 0);
    assert.equal(week.of('Hamilton').length, 1);
  }
  const [dry] = runs([listed], [{ ticketmaster }], ['--dry']);
  assert.match(dry.out, /^kept off the list: 1\n {2}a comedy act · Carrot Top · .*\n.*stay.*: 1\n {2}a comedy act · Jimmy Carr · /m);
  assert.deepEqual(dry.artists, [listed], 'and a dry run writes nothing');
});
