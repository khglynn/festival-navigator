// scripts/add-festival.mjs, run end to end against a copy of the repo's
// rules in a scratch folder: one command writes the file and its index row,
// freezes the pick keys and validates — or changes nothing (v123).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addFestival, placeInIndex, startsOnOf, pickAccent, ACCENTS } from '../scripts/add-festival.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// A checkout with the real rules and scripts, and a two-festival catalog.
function sandbox() {
  const root = mkdtempSync(join(tmpdir(), 'add-fest-'));
  cpSync(join(ROOT, 'api', '_lib'), join(root, 'api', '_lib'), { recursive: true });
  cpSync(join(ROOT, 'js'), join(root, 'js'), { recursive: true });
  mkdirSync(join(root, 'scripts'));
  for (const f of ['validate-festivals.mjs', 'freeze-pick-keys.mjs', 'add-festival.mjs']) cpSync(join(ROOT, 'scripts', f), join(root, 'scripts', f));
  mkdirSync(join(root, 'data', 'festivals'), { recursive: true });
  mkdirSync(join(root, 'tests', 'fixtures'), { recursive: true });
  const fest = (id, startsOn, status) => ({ id, name: id.split('-')[0], year: "'27", dates: startsOn, location: 'Austin, TX', accent: ACCENTS[0], status, artists: [{ name: 'Someone' }] });
  const files = [fest('early-2027', '2027-03-01', 'lineup'), fest('old-2025', '2025-03-01', 'archived')];
  for (const f of files) writeFileSync(join(root, 'data', 'festivals', `${f.id}.json`), JSON.stringify(f));
  const index = files.map(({ artists, ...f }, i) => ({ ...f, startsOn: ['2027-03-01', '2025-03-01'][i] }));
  writeFileSync(join(root, 'data', 'festivals', 'index.json'), JSON.stringify(index));
  writeFileSync(join(root, 'tests', 'fixtures', 'live-pick-keys.json'), JSON.stringify({ festivals: { 'early-2027': { id: 'early-2027', names: ['Someone'], days: [], frozenAt: '2026-12-01' } } }));
  const read = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));
  const candidate = (obj) => { const p = join(root, 'candidate.json'); writeFileSync(p, JSON.stringify(obj)); return p; };
  return { root, read, candidate, done: () => rmSync(root, { recursive: true, force: true }) };
}

const FOREST = {
  id: 'forest-2027', name: 'Forest', year: "'27", subtitle: 'Sherwood', location: 'Rothbury, MI',
  dates: 'June 24–27, 2027', startsOn: '2027-06-24', status: 'lineup', artists: [],
  watchUrl: 'https://example.com/lineup', expectLineup: '2026-12-08', meta: { sources: ['https://example.com'] },
};

test('a festival with no lineup becomes a waiting row: its file, its index row in date order, frozen, valid', async () => {
  const s = sandbox();
  try {
    const { code, out } = await addFestival(['--from', s.candidate(FOREST)], { root: s.root });
    assert.equal(code, 0, out);
    const index = s.read('data/festivals/index.json');
    assert.deepEqual(index.map((f) => f.id), ['early-2027', 'forest-2027', 'old-2025'], 'after the earlier festival, before the past one');
    const row = index[1];
    assert.equal(row.waiting, true);
    assert.equal(row.watchUrl, 'https://example.com/lineup');
    assert.equal(row.expectLineup, '2026-12-08');
    assert.equal(row.startsOn, '2027-06-24');
    const file = s.read('data/festivals/forest-2027.json');
    assert.deepEqual(file.artists, []);
    assert.equal(file.watchUrl, undefined, 'the watch fields live on the index row, once');
    assert.equal(file.accent, row.accent, 'one colour in both places');
    assert.ok(s.read('tests/fixtures/live-pick-keys.json').festivals['forest-2027'], 'frozen');
  } finally { s.done(); }
});

test('the lineup drops: the same command fills the row, names only ever added, and it stops waiting', async () => {
  const s = sandbox();
  try {
    await addFestival(['--from', s.candidate(FOREST)], { root: s.root });
    const lineup = {
      ...FOREST, watchUrl: undefined, expectLineup: undefined, name: 'Renamed', timezone: 'America/Detroit',
      artists: [{ name: 'Tycho', day: 'Friday' }, { name: 'Odesza', day: 'Saturday' }],
      dayMeta: { Friday: { wd: 'Fri', date: 'Jun 25', iso: '2027-06-25' }, Saturday: { wd: 'Sat', date: 'Jun 26', iso: '2027-06-26' } },
    };
    let r = await addFestival(['--from', s.candidate(lineup)], { root: s.root });
    assert.equal(r.code, 0, r.out);
    const row = s.read('data/festivals/index.json').find((f) => f.id === 'forest-2027');
    assert.equal(row.waiting, undefined);
    assert.equal(row.expectLineup, undefined, 'a full lineup expects nothing');
    assert.equal(row.watchUrl, 'https://example.com/lineup', 'the watch page stays unless told another');
    assert.equal(row.name, 'Forest', 'the name the catalog knows stays');
    const filled = s.read('data/festivals/forest-2027.json');
    assert.equal(filled.dayMeta.Friday.iso, '2027-06-25', 'a by-day lineup keeps its days\' dates before any set times');
    assert.equal(filled.timezone, 'America/Detroit');
    // A second wave that forgets a name keeps it: it is a pick key.
    r = await addFestival(['--from', s.candidate({ ...lineup, artists: [{ name: 'Bonobo', day: 'Sunday' }] })], { root: s.root });
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(s.read('data/festivals/forest-2027.json').artists.map((a) => a.name), ['Tycho', 'Odesza', 'Bonobo']);
    assert.deepEqual(s.read('tests/fixtures/live-pick-keys.json').festivals['forest-2027'].names.sort(), ['Bonobo', 'Odesza', 'Tycho']);
  } finally { s.done(); }
});

// The link preview. The card prints the name, year, place, month and colour
// (brand-assets.mjs cardFace), never the lineup, so a lineup refill must not
// carry a picture: a picture in a PR is one no reviewer reads.
test('a new festival gets its own link preview; a lineup refill draws nothing; a changed place redraws', async () => {
  const s = sandbox();
  const { renderPreviews } = await import('../scripts/brand-assets.mjs');
  const draws = [];
  const draw = (rows) => { draws.push(rows.map((r) => r.id)); return renderPreviews(rows); };
  const card = join(s.root, 'assets/og/forest-2027.jpg');
  try {
    let r = await addFestival(['--from', s.candidate(FOREST)], { root: s.root, draw });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /drew its link preview, assets\/og\/forest-2027\.jpg \(a new festival\)/);
    assert.match(r.out, /assets\/og\/forest-2027\.jpg in one PR/, 'the next step names the picture to commit');
    const first = readFileSync(card);
    assert.equal(first.readUInt16BE(0), 0xffd8, 'a JPEG');
    const row = s.read('data/festivals/index.json').find((f) => f.id === 'forest-2027');
    const [{ bytes }] = await renderPreviews([row]);
    assert.ok(first.equals(bytes), 'the same picture npm run brand draws from the row');

    // The lineup drops, then a second wave: names and days change, the card's lines do not.
    const lineup = { ...FOREST, watchUrl: undefined, expectLineup: undefined, artists: [{ name: 'Tycho' }, { name: 'Odesza' }] };
    r = await addFestival(['--from', s.candidate(lineup)], { root: s.root, draw });
    assert.equal(r.code, 0, r.out);
    r = await addFestival(['--from', s.candidate({ ...lineup, artists: [{ name: 'Bonobo' }] })], { root: s.root, draw });
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /drew|picture/);
    assert.deepEqual(draws, [['forest-2027']], 'a lineup refill draws nothing');
    assert.ok(readFileSync(card).equals(first), 'and leaves the card alone');

    // A line the card prints changes (the place): it is drawn again.
    r = await addFestival(['--from', s.candidate({ ...lineup, location: 'Manistee, MI' })], { root: s.root, draw });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /\(a line it prints changed\)/);
    assert.ok(!readFileSync(card).equals(first), 'the new place is on the card');
    assert.equal(draws.length, 2);

    // A festival listed without a card (added before cards were drawn here) gets one on its next run.
    rmSync(card);
    r = await addFestival(['--from', s.candidate({ ...lineup, location: 'Manistee, MI' })], { root: s.root, draw });
    assert.match(r.out, /\(it had no card\)/);
    assert.ok(existsSync(card));
  } finally { s.done(); }
});

test('a failed draw keeps the festival and says the default card covers it; --dry names the card it would draw', async () => {
  const s = sandbox();
  try {
    const dry = await addFestival(['--from', s.candidate(FOREST), '--dry'], { root: s.root });
    assert.match(dry.out, /and drawn assets\/og\/forest-2027\.jpg \(a new festival\)/);
    assert.ok(!existsSync(join(s.root, 'assets/og/forest-2027.jpg')));
    const r = await addFestival(['--from', s.candidate(FOREST)], { root: s.root, draw: async () => { throw new Error('Anton did not load'); } });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /WARNING: assets\/og\/forest-2027\.jpg not drawn \(Anton did not load\)/);
    assert.match(r.out, /as a data PR/, 'nothing to commit but the data');
    assert.ok(existsSync(join(s.root, 'data/festivals/forest-2027.json')), 'the festival is in');
    assert.ok(!existsSync(join(s.root, 'assets/og/forest-2027.jpg')));

    // A redraw that fails takes the old card away: it would show the old place.
    await addFestival(['--from', s.candidate(FOREST)], { root: s.root });
    assert.ok(existsSync(join(s.root, 'assets/og/forest-2027.jpg')), 'drawn on the next run');
    const moved = await addFestival(['--from', s.candidate({ ...FOREST, location: 'Manistee, MI' })], { root: s.root, draw: async () => { throw new Error('Anton did not load'); } });
    assert.equal(moved.code, 0, moved.out);
    assert.match(moved.out, /its old card is taken away/);
    assert.match(moved.out, /the removal of assets\/og\/forest-2027\.jpg/);
    assert.ok(!existsSync(join(s.root, 'assets/og/forest-2027.jpg')), 'the default card covers it, and --missing lists it');
  } finally { s.done(); }
});

test('a candidate the rules refuse changes nothing at all', async () => {
  const s = sandbox();
  try {
    const before = readFileSync(join(s.root, 'data/festivals/index.json'), 'utf8');
    const cases = [
      [{ ...FOREST, name: 'Lightning in a Bottle' }, /21 chars/],
      [{ ...FOREST, watchUrl: undefined }, /watchUrl/],
      [{ ...FOREST, watchUrl: 'http://example.com' }, /https/],
      [{ ...FOREST, startsOn: undefined }, /startsOn/],
      [{ ...FOREST, id: 'Forest 2027' }, /bad id/],
      [{ ...FOREST, id: 'old-2025' }, /archived/],
    ];
    for (const [c, why] of cases) {
      const r = await addFestival(['--from', s.candidate(c)], { root: s.root });
      assert.equal(r.code, 1, `${JSON.stringify(c).slice(0, 60)} was accepted`);
      assert.match(r.out, why);
    }
    assert.equal(readFileSync(join(s.root, 'data/festivals/index.json'), 'utf8'), before);
    assert.ok(!existsSync(join(s.root, 'data/festivals/forest-2027.json')));
    assert.ok(!existsSync(join(s.root, 'assets/og')), 'and draws no card');
  } finally { s.done(); }
});

test('--dry says what it would do and writes nothing; research without a key says how else', async () => {
  const s = sandbox();
  try {
    const r = await addFestival(['--from', s.candidate(FOREST), '--dry'], { root: s.root });
    assert.equal(r.code, 0);
    assert.match(r.out, /would have added forest-2027: waiting row/);
    assert.ok(!existsSync(join(s.root, 'data/festivals/forest-2027.json')));
    const key = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const nokey = await addFestival(['Forest 2027'], { root: s.root });
      assert.equal(nokey.code, 1);
      assert.match(nokey.out, /GEMINI_API_KEY.*--from/);
    } finally { if (key !== undefined) process.env.GEMINI_API_KEY = key; }
  } finally { s.done(); }
});

test('the pieces: first day, colour, place in the list', () => {
  assert.equal(startsOnOf({ dayMeta: { Saturday: { iso: '2027-04-10' }, Friday: { isos: { W1: '2027-04-09', W2: '2027-04-16' } } } }), '2027-04-09');
  assert.equal(startsOnOf({}), null);
  assert.equal(pickAccent([{ status: 'lineup', accent: ACCENTS[0] }]), ACCENTS[1], 'the least used colour among the upcoming');
  const idx = [{ id: 'a', startsOn: '2027-01-01', status: 'lineup' }, { id: 's', kind: 'season', startsOn: '2026-12-01', status: 'scheduled' }, { id: 'p', startsOn: '2025-01-01', status: 'archived' }];
  assert.deepEqual(placeInIndex(idx, { id: 'n', startsOn: '2026-06-01' }).map((f) => f.id), ['n', 'a', 's', 'p']);
  assert.deepEqual(placeInIndex(idx, { id: 'n', startsOn: '2028-06-01' }).map((f) => f.id), ['a', 'n', 's', 'p']);
});

test('a waiting row says when its lineup is due, and "soon" once that day has passed', async () => {
  const { festWhenLine, lineupDue } = await import('../js/v3/events.js');
  const row = { dates: 'June 24–27, 2027', waiting: true, expectLineup: '2026-12-08', timezone: 'America/Detroit' };
  const dec2 = new Date('2026-12-02T18:00:00Z');
  assert.equal(festWhenLine(row, dec2), 'June 24–27, 2027 · lineup ~Dec 8');
  assert.equal(lineupDue(row, new Date('2026-12-09T18:00:00Z')), 'lineup soon');
  assert.equal(lineupDue({ waiting: true }, dec2), 'lineup soon', 'no date, no guess');
  assert.equal(festWhenLine({ ...row, waiting: undefined }, dec2), 'June 24–27, 2027', 'a festival with a lineup says its dates alone');
});

test('an error the catalog already had is reported, never blamed on the add', async () => {
  const s = sandbox();
  try {
    // early-2027 loses its lineup without becoming a waiting row: a standing error.
    const p = join(s.root, 'data/festivals/early-2027.json');
    writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), artists: [] }));
    const r = await addFestival(['--from', s.candidate(FOREST)], { root: s.root });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /added forest-2027[\s\S]*already had 2 validator errors/);
    assert.ok(existsSync(join(s.root, 'data/festivals/forest-2027.json')));
  } finally { s.done(); }
});

test('the days come out: every dayless act takes its day, nobody is listed twice, a second night is held (#112 review)', async () => {
  const s = sandbox();
  try {
    const wave = { ...FOREST, watchUrl: 'https://example.com/lineup', artists: [{ name: 'Tycho' }, { name: 'Odesza' }, { name: 'Bonobo', day: 'Friday' }] };
    assert.equal((await addFestival(['--from', s.candidate(wave)], { root: s.root })).code, 0);
    const split = { ...wave, artists: [{ name: 'Tycho', day: 'Friday' }, { name: 'Odesza', day: 'Saturday' }, { name: 'Bonobo', day: 'Sunday' }, { name: 'Fresh', day: 'Sunday' }] };
    const r = await addFestival(['--from', s.candidate(split)], { root: s.root });
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(s.read('data/festivals/forest-2027.json').artists, [
      { name: 'Tycho', day: 'Friday' }, { name: 'Odesza', day: 'Saturday' }, { name: 'Bonobo', day: 'Friday' }, { name: 'Fresh', day: 'Sunday' },
    ]);
    assert.match(r.out, /names added: Fresh/);
    assert.match(r.out, /days filled: Tycho → Friday, Odesza → Saturday/);
    assert.match(r.out, /HELD for a person[^\n]*Bonobo: Sunday\?/);
    // A research re-run that comes back without days adds nothing.
    const bare = { ...wave, artists: [{ name: 'Tycho' }, { name: 'Odesza' }] };
    assert.equal((await addFestival(['--from', s.candidate(bare)], { root: s.root })).code, 0);
    assert.equal(s.read('data/festivals/forest-2027.json').artists.length, 4);
  } finally { s.done(); }
});

test('research: the catalog asks for a first day; --starts and --name fix a candidate; a refused one is kept for --from', async () => {
  const { CATALOG_ASK } = await import('../scripts/add-festival.mjs');
  assert.match(CATALOG_ASK, /"startsOn"/);
  assert.match(CATALOG_ASK, /"watchUrl"/);
  const s = sandbox();
  try {
    const researched = { ...FOREST, id: 'long-2027', name: 'A Festival With A Long Name', startsOn: undefined };
    const r = await addFestival(['Long 2027'], { root: s.root, researchFn: async () => structuredClone(researched) });
    assert.equal(r.code, 1);
    const kept = /kept in (\S+): fix it/.exec(r.out);
    assert.ok(kept, r.out);
    assert.equal(JSON.parse(readFileSync(kept[1], 'utf8')).name, 'A Festival With A Long Name', 'what research returned, as it returned it');
    const ok = await addFestival(['--from', kept[1], '--starts', '2027-06-24', '--name', 'Long'], { root: s.root });
    assert.equal(ok.code, 0, ok.out);
    const row = s.read('data/festivals/index.json').find((f) => f.id === 'long-2027');
    assert.deepEqual([row.name, row.startsOn], ['Long', '2027-06-24']);
    rmSync(kept[1], { force: true });
  } finally { s.done(); }
});
