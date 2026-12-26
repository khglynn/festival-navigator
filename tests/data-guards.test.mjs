// The data guards added before Portola and ACL (2026-09-16) — mistakes a
// data session can make that the app would render silently wrong:
//   · the two weekend spellings: artists[] says `weekends`, a grid set says
//     `weekend`. Crossed, nothing reads the tag, and the timetable shows both
//     weekends at once — every stage double-booked (ST-3);
//   · a display date typed next to its ISO date and disagreeing with it (the
//     day rule shows one date, the now line keys on the other);
//   · a name crews can already pick that the pick-key freeze does not hold,
//     so a later rename would pass CI (Buck Wilson, 2026-09-01);
//   · index.json's copy of a festival's status drifting from the file's;
//   · a city-season show deleted or renamed by hand between freezes
//     (2026-12-08; its other half is tests/season-names-base.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateFestivalDoc } from '../api/_lib/festival-rules.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---- weekends ----------------------------------------------------------------------

const twoWeekends = () => ({
  id: 'x', name: 'X', status: 'scheduled', timezone: 'America/Chicago',
  artists: [{ name: 'Both', day: 'Friday', weekends: 'both' }, { name: 'One', day: 'Friday', weekends: 'W1' }],
  dayMeta: { Friday: { wd: 'Fri', dates: { W1: 'Oct 2', W2: 'Oct 9' }, isos: { W1: '2026-10-02', W2: '2026-10-09' } } },
  days: { Friday: { stages: ['A'], artists: [
    { name: 'Both', stage: 'A', time: '8:00 PM - 9:00 PM' },
    { name: 'One', stage: 'A', time: '9:00 PM - 10:00 PM', weekend: 'W1' },
  ] } },
});

test('a well-formed two-weekend schedule is clean', () => {
  assert.deepEqual(validateFestivalDoc(twoWeekends()), { errors: [], warnings: [] });
});

test('`weekends` on a grid set is an error — the timetable reads `weekend`', () => {
  const fest = twoWeekends();
  const one = fest.days.Friday.artists[1];
  delete one.weekend;
  one.weekends = 'W1';
  const { errors } = validateFestivalDoc(fest);
  assert.ok(errors.some((e) => /Friday\.artists\[1\] \(One\): `weekends` is the lineup's tag — a grid set says `weekend`/.test(e)), errors.join('\n'));
});

test('`weekend` on a lineup entry is an error — artists[] reads `weekends`', () => {
  const fest = twoWeekends();
  fest.artists[1] = { name: 'One', day: 'Friday', weekend: 'W1' };
  const { errors } = validateFestivalDoc(fest);
  assert.ok(errors.some((e) => /artists\[1\] \(One\): `weekend` is a grid set's tag — a lineup entry says `weekends`/.test(e)), errors.join('\n'));
});

test('a lineup split by weekend over a grid with no weekend tags is an error — the wall would show both weekends at once', () => {
  const fest = twoWeekends();
  delete fest.days.Friday.artists[1].weekend;
  const { errors } = validateFestivalDoc(fest);
  assert.ok(errors.some((e) => /artists\[\] tag W1\/W2 but no days\{\} set carries a weekend/.test(e)), errors.join('\n'));
  // A single-weekend fest with no tags anywhere is the common case, and fine.
  const single = twoWeekends();
  for (const a of single.artists) delete a.weekends;
  delete single.days.Friday.artists[1].weekend;
  assert.deepEqual(validateFestivalDoc(single).errors, []);
});

test('a display date that disagrees with its ISO date warns — the day rule and the now line would name different days', () => {
  const fest = twoWeekends();
  fest.dayMeta.Friday.dates.W2 = 'Oct 10';
  const { errors, warnings } = validateFestivalDoc(fest);
  assert.deepEqual(errors, []);
  assert.ok(warnings.some((w) => /dayMeta\.Friday\.dates\.W2 "Oct 10" is not isos\.W2 2026-10-09 \(Oct 9\)/.test(w)), warnings.join('\n'));
  const single = { ...fest, dayMeta: { Friday: { wd: 'Fri', date: 'Oct 3', iso: '2026-10-02' } } };
  assert.ok(validateFestivalDoc(single).warnings.some((w) => /dayMeta\.Friday\.date "Oct 3" is not iso 2026-10-02 \(Oct 2\)/.test(w)));
  // A section's free-text range with no ISO beside it ("Sep 24-27") is not checked.
  const range = { ...fest, dayMeta: { ...twoWeekends().dayMeta, Afters: { date: 'Sep 24-27' } } };
  assert.deepEqual(validateFestivalDoc(range).warnings, []);
});

// ---- drop-in rooms (plan.js rule 9, 2026-09-26) -------------------------------------
// A room people drift in and out of (Portola's Despacio, open seven hours) is
// DECLARED with `"dropIn": true`; Our picks never guesses it from the shape.
// The shape is still a good question for the author, so a live festival with
// a stage whose whole day is one set, beside stages that run several, is asked
// once — and answering either way (true or false) is the answer.

const withRoom = (extra = {}) => ({
  id: 'x', name: 'X', status: 'scheduled', timezone: 'America/Los_Angeles',
  artists: [{ name: 'Opener', day: 'Saturday' }, { name: 'Closer', day: 'Saturday' }, { name: 'Long Room', day: 'Saturday' }],
  dayMeta: { Saturday: { wd: 'Sat', date: 'Sep 26', iso: '2026-09-26' } },
  days: { Saturday: { stages: ['Main', 'Room'], artists: [
    { name: 'Opener', stage: 'Main', time: '6:00 PM - 7:00 PM' },
    { name: 'Closer', stage: 'Main', time: '8:00 PM - 9:00 PM' },
    { name: 'Long Room', stage: 'Room', time: '2:00 PM - 10:00 PM', ...extra },
  ] } },
});
const asked = (r) => r.warnings.filter((w) => /dropIn/.test(w));

test('dropIn must be a boolean, on a grid set and on a section entry', () => {
  for (const ok of [true, false]) assert.deepEqual(validateFestivalDoc(withRoom({ dropIn: ok })), { errors: [], warnings: [] }, `dropIn: ${ok}`);
  for (const bad of ['true', 1, null, 'yes']) {
    const { errors } = validateFestivalDoc(withRoom({ dropIn: bad }));
    assert.ok(errors.some((e) => /Saturday\.artists\[2\] \(Long Room\): dropIn must be true or false/.test(e)), `${JSON.stringify(bad)}: ${errors.join('\n')}`);
  }
  const fest = withRoom({ dropIn: true });
  fest.dayMeta.Afters = { date: 'Sep 25-26' };
  fest.artists.push({ name: 'Invite', day: 'Afters', night: 'Fri', venue: 'Pier 80', time: '5:00 PM - 11:00 PM', dropIn: 'true' });
  const { errors } = validateFestivalDoc(fest);
  assert.ok(errors.some((e) => /artists \(Invite\): dropIn must be true or false/.test(e)), errors.join('\n'));
  fest.artists[3].dropIn = true;
  assert.deepEqual(validateFestivalDoc(fest).errors, []);
});

test('the one-set nudge: a live festival\'s lone all-day set beside busy stages is asked once; true or false answers it', () => {
  const [w, ...more] = asked(validateFestivalDoc(withRoom()));
  assert.deepEqual(more, []);
  assert.match(w, /Saturday: Long Room is the only set on Room all day — if people drift in and out, mark it "dropIn": true/);
  assert.match(w, /if it is a set people go to, "dropIn": false/);
  assert.deepEqual(asked(validateFestivalDoc(withRoom({ dropIn: true }))), []);
  assert.deepEqual(asked(validateFestivalDoc(withRoom({ dropIn: false }))), []);
  // Archived files are never asked (Lollapalooza 2025's 30-minute Bonus
  // Tracks set is a set, and nobody is editing that file).
  assert.deepEqual(asked(validateFestivalDoc({ ...withRoom(), status: 'archived' })), []);
  // A day of one-set stages is a small show, not a room beside a festival.
  const small = withRoom();
  small.days.Saturday.artists.splice(1, 1);
  assert.deepEqual(asked(validateFestivalDoc(small)), []);
});

test('Portola declares its three drop-in rooms and is clean; without the grid\'s two it is asked about exactly those', () => {
  const portola = JSON.parse(readFileSync(join(ROOT, 'data/festivals/portola-2026.json'), 'utf8'));
  // Portola is archived since v116, and archived files are never asked. Judge
  // it as the live file it was, which is what these declarations answered.
  portola.status = 'scheduled';
  const declared = [
    ...Object.entries(portola.days).flatMap(([day, d]) => (d.artists || []).filter((a) => a.dropIn === true).map((a) => `${day} ${a.stage} ${a.name} ${a.time}`)),
    ...portola.artists.filter((a) => a.dropIn === true).map((a) => `${a.day} ${a.venue} ${a.name} ${a.time}`),
  ];
  assert.deepEqual(declared, [
    'Saturday Despacio Despacio 2:45 PM - 9:45 PM',
    'Sunday Despacio Despacio 3:30 PM - 10:30 PM',
    'Afters Pier 80 (loyalty invite) Despacio 5 PM - 11 PM',
  ]);
  assert.deepEqual(validateFestivalDoc(portola, { filename: 'portola-2026.json' }).warnings, []);
  for (const d of Object.values(portola.days)) for (const a of d.artists || []) delete a.dropIn;
  const w = asked(validateFestivalDoc(portola, { filename: 'portola-2026.json' }));
  assert.equal(w.length, 2, w.join('\n'));
  assert.match(w[0], /Saturday: Despacio is the only set on Despacio all day/);
  assert.match(w[1], /Sunday: Despacio is the only set on Despacio all day/);
});

// ---- the CI command: freeze completeness and index.json ----------------------------

// A throwaway copy of the tree with one extra festival in it, run through the
// same command CI runs.
function guardTree({ file, index, frozen }) {
  const dir = mkdtempSync(join(tmpdir(), 'fest-guards-'));
  for (const d of ['data', 'scripts', 'api', 'js']) cpSync(join(ROOT, d), join(dir, d), { recursive: true });
  cpSync(join(ROOT, 'tests', 'fixtures'), join(dir, 'tests', 'fixtures'), { recursive: true });
  writeFileSync(join(dir, 'data/festivals/guard-fest.json'), JSON.stringify(file));
  const idx = JSON.parse(readFileSync(join(dir, 'data/festivals/index.json'), 'utf8'));
  writeFileSync(join(dir, 'data/festivals/index.json'), JSON.stringify([...idx, index]));
  const fixture = JSON.parse(readFileSync(join(dir, 'tests/fixtures/live-pick-keys.json'), 'utf8'));
  fixture.festivals['guard-fest'] = frozen;
  writeFileSync(join(dir, 'tests/fixtures/live-pick-keys.json'), JSON.stringify(fixture));
  return dir;
}
function validateWith(guard) {
  const dir = guardTree(guard);
  try {
    return { ok: true, out: execFileSync(process.execPath, [join(dir, 'scripts/validate-festivals.mjs')], { encoding: 'utf8' }) };
  } catch (e) {
    return { ok: false, out: e.stdout || '' };
  }
}
const guardFest = () => ({
  file: { id: 'guard-fest', name: 'Guard Fest', status: 'lineup', accent: '1, 2, 3', dates: 'Jan 1-2, 2027', artists: [{ name: 'Frozen', day: 'Friday' }, { name: 'Fresh', day: 'Saturday' }] },
  index: { id: 'guard-fest', name: 'Guard Fest', status: 'lineup', accent: '1, 2, 3', dates: 'Jan 1–2, 2027', startsOn: '2027-01-01' },
  frozen: { frozenAt: '2027-01-01', id: 'guard-fest', names: ['Fresh', 'Frozen'], days: ['Friday', 'Saturday'] },
});
const lines = (out, re) => out.split('\n').filter((l) => l.includes('guard-fest') && re.test(l));

test('the CI command passes the guard festival when the freeze holds every key and index.json agrees (display dates may differ)', () => {
  const r = validateWith(guardFest());
  assert.ok(r.ok, r.out);
  assert.deepEqual(lines(r.out, /./), []);
});

// The errors print after every warning, so a report cut short loses exactly the
// part that matters. A city's shows add warnings by the dozen, and the week
// Dallas joined, tests on GitHub got half the report (#162). The reader here is
// busy while the validator prints, as a loaded machine is.
test('a long report arrives whole, its errors and count included, however late the reader is', async () => {
  const g = guardFest();
  g.index.status = 'scheduled';
  for (let i = 0; i < 3000; i++) g.file.artists.push({ name: 'Fresh', day: 'Saturday' });
  const child = spawn(process.execPath, [join(guardTree(g), 'scripts/validate-festivals.mjs')], { stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
  const closed = new Promise((resolve) => { child.on('close', resolve); });
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
  assert.equal(await closed, 1);
  assert.equal(lines(out, /duplicate artist/).length, 3000);
  assert.ok(lines(out, /❌.*status "lineup" but index\.json says "scheduled"/).length, out.slice(-500));
  assert.match(out, /1 error\(s\), \d+ warning\(s\)\n$/);
});

test('a name or day label a crew can pick that the freeze does not hold fails CI, and says which command fixes it', () => {
  const g = guardFest();
  g.frozen.names = ['Frozen'];
  g.frozen.days = ['Friday'];
  const r = validateWith(g);
  assert.equal(r.ok, false);
  const [line] = lines(r.out, /not frozen/);
  assert.ok(line, r.out);
  assert.match(line, /"Fresh"/);
  assert.match(line, /"Saturday"/);
  assert.match(line, /run node scripts\/freeze-pick-keys\.mjs guard-fest/);
});

// A city season's freeze moves only the week a season is born, so the weekly
// feed's PR stays data alone (scripts/season-feed.mjs freezeUpdate): a name
// added since only warns, and a frozen one that goes missing still fails.
test('a city season may hold names its freeze does not yet; a frozen one it lost still fails CI', () => {
  const season = (g) => {
    for (const o of [g.file, g.index]) Object.assign(o, { kind: 'season', startsOn: '2027-01-01', endsOn: '2027-02-28', timezone: 'America/Chicago' });
    g.file.artists = [
      { name: 'Frozen', day: 'January', date: '2027-01-08', venue: 'Mohawk' },
      { name: 'Fresh', day: 'February', date: '2027-02-05', venue: 'Mohawk' },
    ];
    g.frozen.days = ['February', 'January'];
    return g;
  };
  const g = season(guardFest());
  g.frozen.names = ['Frozen'];
  g.frozen.days = ['January'];
  const r = validateWith(g);
  assert.ok(r.ok, r.out);
  assert.deepEqual(lines(r.out, /❌/), []);
  assert.ok(lines(r.out, /⚠️.*2 name\(s\) or month\(s\) added since its freeze/).length, r.out);

  const lost = season(guardFest());
  lost.file.artists = lost.file.artists.slice(1);
  const l = validateWith(lost);
  assert.equal(l.ok, false);
  assert.ok(lines(l.out, /❌.*FROZEN KEY/).length, l.out);
});

// …and between freezes, the city's name list holds the rest (2026-12-08):
// every name on data/seasons/<city>-artists.json must still be a show in one
// of the city's season files, because the feed only ever adds to both. Here a
// feed week adds a show (it passes), then a hand edit takes it out again.
function validateTree(edit) {
  const dir = mkdtempSync(join(tmpdir(), 'fest-guards-'));
  for (const d of ['data', 'scripts', 'api', 'js']) cpSync(join(ROOT, d), join(dir, d), { recursive: true });
  cpSync(join(ROOT, 'tests', 'fixtures'), join(dir, 'tests', 'fixtures'), { recursive: true });
  const json = (p, f) => { const doc = JSON.parse(readFileSync(join(dir, p), 'utf8')); f(doc); writeFileSync(join(dir, p), JSON.stringify(doc)); };
  edit(json);
  try {
    return { ok: true, out: execFileSync(process.execPath, [join(dir, 'scripts/validate-festivals.mjs')], { encoding: 'utf8' }) };
  } catch (e) {
    return { ok: false, out: e.stdout || '' };
  }
}
test('a city-season show deleted or renamed by hand fails CI though its freeze never held it; a feed week passes', () => {
  const index = JSON.parse(readFileSync(join(ROOT, 'data/festivals/index.json'), 'utf8'));
  const cities = readdirSync(join(ROOT, 'data/seasons')).filter((f) => f.endsWith('-artists.json')).map((f) => f.slice(0, -'-artists.json'.length));
  const row = index.find((r) => r.kind === 'season' && cities.some((c) => r.id.startsWith(`${c}-`)));
  assert.ok(row, 'a city season with a name list is in index.json');
  const city = cities.find((c) => row.id.startsWith(`${c}-`));
  const file = `data/festivals/${row.id}.json`;
  const LIST = `data/seasons/${city}-artists.json`;
  const feedWeek = (json) => {
    json(file, (f) => f.artists.push({ name: 'Guard Act', day: f.artists[0].day, date: f.artists[0].date, venue: f.artists[0].venue }));
    json(LIST, (r) => { r.names['Guard Act'] = []; });
  };
  const week = validateTree(feedWeek);
  assert.ok(week.ok, week.out);
  assert.ok(!/❌/.test(week.out), week.out);

  const dropped = validateTree((json) => { feedWeek(json); json(file, (f) => { f.artists = f.artists.filter((a) => a.name !== 'Guard Act'); }); });
  assert.equal(dropped.ok, false, dropped.out);
  const [line] = dropped.out.split('\n').filter((l) => l.startsWith(`❌ ${LIST}`));
  assert.ok(line, dropped.out);
  assert.match(line, new RegExp(`1 name\\(s\\) on it are in none of ${city}'s season files: "Guard Act"`));
  assert.match(line, /never by hand/);

  const recased = validateTree((json) => { feedWeek(json); json(file, (f) => { f.artists.find((a) => a.name === 'Guard Act').name = 'GUARD ACT'; }); });
  assert.equal(recased.ok, false, recased.out);
  assert.match(recased.out, /"Guard Act" is now spelled "GUARD ACT"/);
});

test('index.json\'s status and name must match the file; a drifted accent only warns', () => {
  const g = guardFest();
  g.index.status = 'scheduled';
  const r = validateWith(g);
  assert.equal(r.ok, false);
  assert.ok(lines(r.out, /❌.*status "lineup" but index\.json says "scheduled"/).length, r.out);

  // The name is an error since 2026-10-03 (Kevin's "short tight names"): the
  // landing and the link previews read index.json's, the wall the file's,
  // and a rename done in one file only is the drift that pass would leave.
  const n = guardFest();
  n.index.name = 'Guard';
  const named = validateWith(n);
  assert.equal(named.ok, false, named.out);
  assert.ok(lines(named.out, /❌.*name "Guard Fest" but index\.json says "Guard"/).length, named.out);

  const h = guardFest();
  h.index.accent = '9, 9, 9';
  const s = validateWith(h);
  assert.ok(s.ok, s.out);
  assert.ok(lines(s.out, /⚠️.*accent "1, 2, 3" but index\.json says "9, 9, 9"/).length, s.out);
});

// Short, tight names (api/_lib/festival-rules.mjs festNameProblems; the rule
// and the names we ship are tests/fest-names.test.mjs): the one command a
// data-editing session runs, and CI's, fails a name over 20 characters or
// one ending in "Festival" — said once, on the index entry.
test('a festival name over 20 characters, or one ending in "Festival", fails CI — in the file and index.json alike', () => {
  const long = guardFest();
  long.file.name = long.index.name = 'Guard Fest Dance Event 9.0';
  const r = validateWith(long);
  assert.equal(r.ok, false);
  const [tooLong] = lines(r.out, /❌ index\.json: guard-fest: name "Guard Fest Dance Event 9\.0" is 26 chars/);
  assert.ok(tooLong, r.out);
  assert.match(tooLong, /keep it to 20/);

  const fest = guardFest();
  fest.file.name = fest.index.name = 'Guard Music Festival';
  const f = validateWith(fest);
  assert.equal(f.ok, false);
  assert.ok(lines(f.out, /❌ index\.json: guard-fest: name "Guard Music Festival" ends in "Festival"/).length, f.out);

  assert.ok(validateWith(guardFest()).ok, 'and "Guard Fest" itself passes: short, and "Fest" is not "Festival"');
});
