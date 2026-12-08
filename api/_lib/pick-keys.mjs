// The keys a crew's data hangs off, and the freeze that keeps them stable.
//
// A crew doc references festival data by three strings and nothing else:
//   - the festival id           -> crewDoc.festivals[<id>]
//   - an artist's exact name    -> selections[<name>], notes.artist[<name>]
//   - a day's exact label       -> notes.day[<label>]
// The doc model is additive (jsonb_deep_merge never deletes), so there is no
// rename path: change any of these strings in a data file and every pick or
// note under the old string is orphaned for every crew, silently. This module
// is the tripwire. `freezeFestival` snapshots the strings a live festival
// exposes; `frozenKeyProblems` says which frozen strings a candidate file no
// longer carries. scripts/validate-festivals.mjs (CI) and
// tests/live-pick-keys.test.mjs both run it; scripts/freeze-pick-keys.mjs
// writes the snapshot. Removing a name from the fixture by hand is the ONE
// sanctioned way to rename — that edit is the decision, visible in the diff.

const SPLIT_DAY = /\s*[&+/]\s*|\s+and\s+/i;

// Day labels a crew could have written a day note under: every atomic
// artists[].day value, the parts of a combined label, and every days{} key.
export function dayLabelsOf(fest) {
  const labels = new Set();
  for (const a of fest.artists || []) {
    if (!a || typeof a.day !== 'string' || !a.day.trim()) continue;
    labels.add(a.day.trim());
    for (const part of a.day.split(SPLIT_DAY).map((s) => s.trim()).filter(Boolean)) labels.add(part);
  }
  for (const k of Object.keys(fest.days || {})) labels.add(k);
  return [...labels].sort();
}

export function artistNamesOf(fest) {
  return [...new Set((fest.artists || []).map((a) => a && a.name).filter((n) => typeof n === 'string' && n))].sort();
}

export function freezeFestival(fest, frozenAt) {
  return { frozenAt, id: fest.id, names: artistNamesOf(fest), days: dayLabelsOf(fest) };
}

// City seasons (2026-12-08). A season's freeze catches up only the week a
// season is born (scripts/season-feed.mjs freezeUpdate), so between those
// weeks two more guards hold its names. The weekly feed's PR skips the AI
// review (the merge gate's data lane), so these are what stands between a
// hand edit and an orphaned pick. Dropping a season name for good is Kevin's
// call, recorded with his words in tests/fixtures/season-names-let-go.json
// (`seasons.<season id>.<name>`: "Kevin, <date>: <what he said>"). That file
// is outside the data lane, so the change gets a review, and the feed reads
// it too, so a source still printing the name never brings it back.
export const LET_GO_FILE = 'tests/fixtures/season-names-let-go.json';
export const isLetGo = (letGo, seasonId, name) => Object.hasOwn((letGo && letGo[seasonId]) || {}, name);
// An entry is Kevin's yes, so it has to say whose words and when.
export function letGoProblems(letGo) {
  const problems = [];
  for (const [season, names] of Object.entries(letGo || {})) {
    if (!names || typeof names !== 'object' || Array.isArray(names)) { problems.push(`${season}: give an object of name -> "Kevin, YYYY-MM-DD: <his words>"`); continue; }
    for (const [name, yes] of Object.entries(names)) {
      if (typeof yes !== 'string' || !/^Kevin, \d{4}-\d{2}-\d{2}: \S/.test(yes)) problems.push(`${season}: ${JSON.stringify(name)} needs Kevin's yes as "Kevin, YYYY-MM-DD: <his words>"`);
    }
  }
  return problems;
}
const listed = (names, max = 8) => names.slice(0, max).map((n) => JSON.stringify(n)).join(', ') + (names.length > max ? ` and ${names.length - max} more` : '');
const PUT_BACK = `Season names are pick keys: put each show back as it was (git show origin/main:data/festivals/<season>.json). Shows are written by scripts/season-feed.mjs, never by hand; a show no source lists any more stays, marked \`unlisted\`. A new spelling of an act is an alias on the city's list (data/seasons/<city>-artists.json), never a rename. Dropping a name for good is Kevin's call: record his yes in ${LET_GO_FILE} in the same change, take the name off the city's list, and off the freeze (tests/fixtures/live-pick-keys.json) if it is frozen there`;

// 1. The city's name list, data/seasons/<city>-artists.json. Only the feed
// writes it and only ever adds to it, and every name it adds is a show it
// wrote into one of the city's season files, which keep every show they ever
// held. So a name on the list that no season file carries is a show that was
// deleted or renamed by hand. It needs nothing but the tree, so the validator
// runs it, offline included. Its gap: a name taken off the file AND the list.
export function seasonListProblems(registry, seasons, { city, file }) {
  const names = new Set(seasons.flatMap((f) => artistNamesOf(f)));
  const lower = new Map([...names].map((n) => [n.toLowerCase(), n]));
  const gone = Object.keys((registry && registry.names) || {}).filter((n) => !names.has(n));
  if (!gone.length) return [];
  const respelled = gone.filter((n) => lower.has(n.toLowerCase())).slice(0, 3)
    .map((n) => `${JSON.stringify(n)} is now spelled ${JSON.stringify(lower.get(n.toLowerCase()))}`);
  return [`${file}: ${gone.length} name(s) on it are in none of ${city}'s season files: ${listed(gone)}${respelled.length ? ` (${respelled.join('; ')})` : ''}. ${PUT_BACK}. A name that never was a show (git log -S on it finds no "name": line) just comes off ${file}`];
}

// 2. Against main: every name and month a season file on main carries is
// still in this tree's copy, unless the let-go file names it. This closes the
// list's gap. tests/season-names-base.test.mjs runs it with main from git.
export function seasonBaseProblems(base, fest, letGo = {}) {
  if (!fest) return [`${base.id}: this season file is on main but gone from this tree — its id, names and months are pick keys; restore it`];
  const names = new Set(artistNamesOf(fest));
  const days = new Set(dayLabelsOf(fest));
  const gone = [...artistNamesOf(base).filter((n) => !names.has(n)), ...dayLabelsOf(base).filter((d) => !days.has(d))]
    .filter((k) => !isLetGo(letGo, base.id, k));
  return gone.length ? [`${base.id}: ${gone.length} name(s) or month(s) on main are missing here: ${listed(gone)} — every crew's picks and notes under them would be orphaned. ${PUT_BACK}`] : [];
}

// Problems = frozen strings the candidate file no longer exposes. Each is a
// full sentence that says what would break and what the sanctioned fix is,
// because the reader is often a small model or a cloud run with no memory of
// why this rule exists.
export function frozenKeyProblems(fest, frozen, { indexIds } = {}) {
  const problems = [];
  if (!frozen) return problems;
  if (frozen.id && fest.id !== frozen.id) {
    problems.push(`festival id changed ${JSON.stringify(frozen.id)} → ${JSON.stringify(fest.id)} — every crew's picks live under the old id; ids never change`);
  }
  if (frozen.id && indexIds && !indexIds.has(frozen.id)) {
    problems.push(`festival ${JSON.stringify(frozen.id)} is frozen (live crews pick in it) but is no longer listed in index.json`);
  }
  const names = new Set(artistNamesOf(fest));
  const lower = new Map([...names].map((n) => [n.toLowerCase(), n]));
  for (const n of frozen.names || []) {
    if (names.has(n)) continue;
    const near = lower.get(n.toLowerCase());
    problems.push(near
      ? `artist ${JSON.stringify(n)} is now spelled ${JSON.stringify(near)} — picks and notes key on exact bytes, so this splits the crew's picks; keep the frozen spelling`
      : `artist ${JSON.stringify(n)} was removed or renamed — picks and notes under it would be orphaned for every crew. If that is intended, delete it from tests/fixtures/live-pick-keys.json in the same change`);
  }
  const days = new Set(dayLabelsOf(fest));
  for (const d of frozen.days || []) {
    if (days.has(d)) continue;
    problems.push(`day label ${JSON.stringify(d)} no longer exists — day notes key on the label; keep it byte-identical (a scheduled grid's days{} keys must match the lineup phase's artists[].day values)`);
  }
  return problems;
}
