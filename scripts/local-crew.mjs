// The made-up crew the local copy opens with (scripts/local.mjs): eight people,
// three festivals, notes, a pinned map and photos. Nobody here is real. The
// picks start from the plan tests' crews (tests/fixtures/plan-crew-nine.json,
// plan-crew-acl.json), without the one on Folsom Street Fair.
//
// Everything goes in through the app's own server code, so a crew the real
// server would refuse can't be tried here either. The names are the awkward
// ones on purpose: one at the 24-character limit, one with accents, one with
// an emoji (a note id drops what isn't a plain letter).
import { readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import crew from '../api/crew.js';
import person from '../api/person.js';
import { filePath, previewPath } from '../api/_lib/files.mjs';
import { sanitizeAuthorForId } from '../api/_lib/crew-shared.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const NAMES = { Ana: 'Ana', Ben: 'Ben', Cy: 'Cy', Dot: 'Dorothea Featherstonehay', Eli: 'Eli 🪩', Fay: 'José Ángel', Gus: 'Gus', Hal: 'Hal' };
const EIGHT = Object.values(NAMES);
export const PORTOLA = 'portola-2026';
export const ACL = 'acl-2026';
export const CITY = 'austin-winter-2027';

const renamed = (picks, names) => Object.fromEntries(Object.entries(picks)
  .map(([artist, by]) => [artist, Object.fromEntries(Object.entries(by).filter(([n]) => names[n]).map(([n, l]) => [names[n], l]))])
  .filter(([, by]) => Object.keys(by).length));

function selections() {
  const nine = { ...read('tests/fixtures/plan-crew-nine.json').picks };
  delete nine['Folsom Street Fair'];
  const acl = read('tests/fixtures/plan-crew-acl.json');
  // A city's shows change with the weekly feed, so these are "every third one".
  const shows = read(`data/festivals/${CITY}.json`).artists.filter((_, i) => i % 3 === 0).slice(0, 60);
  return {
    [PORTOLA]: renamed(nine, NAMES),
    [ACL]: renamed(acl.picks, Object.fromEntries(acl.members.map((n, i) => [n, EIGHT[i]]))),
    [CITY]: Object.fromEntries(shows
      .map((s, i) => [s.name, Object.fromEntries(EIGHT.filter((_, j) => (i + j * 3) % 5 === 0).map((n, j) => [n, j ? 2 : 4]))])
      .filter(([, by]) => Object.keys(by).length)),
  };
}

// A picture that can be told apart from the next one: a field, a path across
// it and a sun, in one colour.
function draw(w, h, [r, g, b]) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const path = w * (0.3 + 0.25 * Math.sin((y / h) * 5));
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const sun = (x - w * 0.72) ** 2 + (y - h * 0.24) ** 2 < (Math.min(w, h) * 0.11) ** 2;
      const k = sun || Math.abs(x - path) < w * 0.03 ? 1.9 : 0.55 + (y / h) * 0.6;
      data[i] = Math.min(255, r * k); data[i + 1] = Math.min(255, g * k); data[i + 2] = Math.min(255, b * k); data[i + 3] = 255;
    }
  }
  return jpeg.encode({ width: w, height: h, data }, 72).data;
}

// One call to a function in api/, as Vercel would make it.
async function call(handler, { query = {}, headers = {}, body }, deps) {
  let status = 200; let out;
  const res = { status(s) { status = s; return res; }, json(v) { out = v; return res; }, setHeader() {}, end() { return res; } };
  await handler({ method: 'POST', query, headers, body }, res, deps);
  if (status >= 300) throw new Error(`the local copy's crew was refused: ${status} ${JSON.stringify(out)}`);
  return out;
}

export async function seedCrew({ db, photos, madeUp }) {
  const token = madeUp('the crew', 27);
  const at = (day, hhmm) => new Date(`2026-09-${String(day).padStart(2, '0')}T${hhmm}:00-07:00`).toISOString();
  let n = 0;
  const note = (author, ts, text, more = {}) => {
    n += 1;
    return [`${sanitizeAuthorForId(author)}.${Date.parse(ts)}.local${n}`, { author, ts, text, ...more }];
  };
  const photo = (what, w, h, colour) => {
    const file = { id: madeUp(`photo ${what}`, 22), k: 'photo', w, h };
    const bytes = draw(w, h, colour);
    const small = draw(Math.round(w / 3), Math.round(h / 3), colour);
    Object.assign(file, { n: bytes.length, pn: small.length });
    const uploadedAt = at(20, '10:00');
    photos.held.set(filePath(token, file), { body: bytes, type: 'image/jpeg', uploadedAt });
    photos.held.set(previewPath(token, file), { body: small, type: 'image/jpeg', uploadedAt });
    return file;
  };

  const map = note('Ana', at(24, '09:12'), 'Map. Meet at the big tree by the Warehouse doors', { file: photo('the map', 900, 1200, [60, 120, 90]) });
  const first = note('Ana', at(26, '18:12'), 'Meet at the left speaker stack, 8:55. Dog Blood is the one set I am not missing.');
  const longest = `Two cars from the Mission, room for one more. ${'We leave at one sharp because the bridge backs up by two and nobody wants to stand in that queue again. '.repeat(5)}`.slice(0, 500).trim();
  const portola = {
    fest: Object.fromEntries([
      map,
      note('Gus', at(23, '20:40'), 'Lockers are 14 a day, order here https://portolamusicfestival.com/lockers'),
      note(NAMES.Dot, at(25, '11:05'), longest),
      note(NAMES.Eli, at(25, '11:20'), 'im in the second car'),
    ]),
    day: { '2026-09-26': Object.fromEntries([note('Ben', at(26, '12:01'), 'Doors at one, wristbands on before you leave the house')]) },
    artist: {
      'Dog Blood': Object.fromEntries([
        first,
        note(NAMES.Fay, at(26, '18:20'), 'In. Bringing the flag so you can find us.', { re: first[0] }),
        note(NAMES.Dot, at(26, '19:41'), 'Soulwax is at 9:55 on Crane if anyone wants to bail early.'),
      ]),
      Robyn: Object.fromEntries([note('Cy', at(26, '20:02'), 'From the rail', { file: photo('from the rail', 1200, 800, [150, 60, 120]) })]),
    },
  };

  const born = { v: 4, meta: { name: 'The local crew', createdAt: at(1, '09:00') }, spotify: {}, spotifyStats: {}, people: {}, festivals: {}, affinity: {} };
  await db.query('INSERT INTO crews (token, doc) VALUES ($1, $2::jsonb)', [token, JSON.stringify(born)]);
  const people = {};
  for (const [i, name] of EIGHT.entries()) {
    const pid = madeUp(`person ${i}`, 12);
    people[name] = { token: madeUp(`the link of person ${i}`, 27), pid };
    await db.query('INSERT INTO persons (id, token, doc) VALUES ($1, $2, $3::jsonb)', [pid, people[name].token, JSON.stringify({ v: 1, name, createdAt: at(1, '09:00'), crews: {} })]);
    await call(person, { headers: { 'x-person-token': people[name].token }, body: { data: { crews: { [token]: { name, crewName: born.meta.name } } } } });
  }
  const picks = selections();
  await call(crew, { query: { t: token }, body: { sv: 4, data: {
    meta: { inviteFestId: PORTOLA },
    people: Object.fromEntries(EIGHT.map((name, i) => [name, { colorIndex: i, pid: people[name].pid }])),
    festivals: {
      [PORTOLA]: { selections: picks[PORTOLA], notes: portola, pins: { [map[0]]: { by: 'Ana', ts: at(24, '09:13'), on: true } } },
      [ACL]: { selections: picks[ACL] },
      [CITY]: { selections: picks[CITY] },
    },
  } } }, { store: photos });
  return { crew: { token, festival: PORTOLA }, people };
}
