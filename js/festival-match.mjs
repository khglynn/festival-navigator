// "Already here": is the festival someone is about to look up already in the
// list? (Add yours, 2026-12-16: claude-plans/2026-12-16-add-yours/README.md.)
//
// Asked twice by Settings → Add a festival: on the typed name BEFORE a lookup
// is spent (a crew gets three a day), and on what the lookup found, which
// catches a spelling the first look missed ("electric forrest" comes back as
// Electric Forest 2027). Either way the answer is an offer, never a wall: the
// card says "Already here" with Open it, and "Look it up anyway" beside it,
// since a near name can be a different festival. Said once, that answer holds:
// the same festival isn't offered again on what the lookup found.
//
// Pure and DOM-free; the Node suite pins it (tests/festival-match.test.mjs).

// Words that say "festival" without naming one: "Electric Forest Festival"
// is Electric Forest.
const FILLER = new Set(['festival', 'fest', 'music', 'the', 'and', 'arts']);

// A year written any of the ways people type one: 2027, '27, ’27, and with
// punctuation around it ("Coachella (2027)", "Coachella 2027!").
const YEAR_RE = /(?:^|[^0-9a-z])(?:20(\d\d)|['\u2019](\d\d))(?![0-9a-z])/i;

export function yearOf(text) {
  const m = String(text || '').match(YEAR_RE);
  return m ? (m[1] || m[2]) : null;
}

// Letters and digits only, in words, with the year and the filler words gone.
export function nameKey(text) {
  return String(text || '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(YEAR_RE, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w && !FILLER.has(w))
    .join(' ');
}

// Edit distance with a cap: anything past `cap` is just "too far".
function within(a, b, cap) {
  if (Math.abs(a.length - b.length) > cap) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (row[j] < best) best = row[j];
    }
    if (best > cap) return false;
    prev = row;
  }
  return prev[b.length] <= cap;
}

// How far apart two names may be: none for a short name ("ACL" is never
// "AOL"), one typo from six letters, two from twelve.
const slack = (key) => (key.length >= 12 ? 2 : key.length >= 6 ? 1 : 0);

// The list entry `typed` names, or null. `entries` is FESTIVAL_INDEX's shape:
// { id, name, year: "'27", status, kind?, custom? }. A city season is
// never a match (its name is a city, and people add festivals here). When
// the typed name carries a year, only that year matches; without one, a
// current festival beats an archived one, and the later year wins.
export function matchFestival(typed, entries) {
  const key = nameKey(typed);
  if (key.length < 2) return null;
  const year = yearOf(typed);
  const hits = (Array.isArray(entries) ? entries : []).filter((f) => {
    if (!f || typeof f.name !== 'string' || f.kind === 'season') return false;
    if (year && yearOf(f.year) !== year) return false;
    const k = nameKey(f.name);
    return k === key || within(k, key, Math.min(slack(k), slack(key)));
  });
  if (!hits.length) return null;
  const rank = (f) => [f.status === 'archived' ? 0 : 1, Number(yearOf(f.year) || 0)];
  return hits.sort((a, b) => {
    const [ra, rb] = [rank(a), rank(b)];
    return rb[0] - ra[0] || rb[1] - ra[1];
  })[0];
}
