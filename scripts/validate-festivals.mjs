#!/usr/bin/env node
// Validate data/festivals/*.json against the festival schema.
// Run:  node scripts/validate-festivals.mjs        (errors exit 1; warnings don't)
// Used by CI and by scripts/import-festival.mjs.
// The rules themselves live in api/_lib/festival-rules.mjs (single source of
// truth, shared with the /api/festival-add candidate validation).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateFestivalDoc, festNameProblems, indexWatchProblems } from '../api/_lib/festival-rules.mjs';
import { frozenKeyProblems, artistNamesOf, dayLabelsOf, seasonListProblems } from '../api/_lib/pick-keys.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'data', 'festivals');
const SEASONS = join(ROOT, 'data', 'seasons');
const FIXTURE = join(ROOT, 'tests', 'fixtures', 'live-pick-keys.json');

const errors = [];
const warnings = [];

if (!existsSync(DIR)) {
  console.log('No data/festivals/ directory yet — nothing to validate.');
  process.exit(0);
}

const files = readdirSync(DIR).filter((x) => x.endsWith('.json') && x !== 'index.json');
const index = JSON.parse(readFileSync(join(DIR, 'index.json'), 'utf8'));
const indexIds = new Set(index.map((e) => e.id));
const indexed = new Map(index.map((e) => [e.id, e]));

// The pick-key freeze (api/_lib/pick-keys.mjs): a live festival's id, artist
// names and day labels are the strings every crew's picks and notes hang off,
// and the crew doc cannot rename a key. This is the same check
// tests/live-pick-keys.test.mjs runs — repeated here so the ONE command every
// data-editing session is told to run catches a rename without the full suite.
let frozen = { festivals: {} };
try { frozen = JSON.parse(readFileSync(FIXTURE, 'utf8')); }
catch (e) { errors.push(`tests/fixtures/live-pick-keys.json unreadable: ${e.message}`); }

const seasons = [];
for (const file of files) {
  let fest;
  try { fest = JSON.parse(readFileSync(join(DIR, file), 'utf8')); }
  catch (e) { errors.push(`${file}: invalid JSON: ${e.message}`); continue; }
  if (fest.kind === 'season') seasons.push(fest);
  const r = validateFestivalDoc(fest, { filename: file });
  errors.push(...r.errors.map((m) => `${file}: ${m}`));
  warnings.push(...r.warnings.map((m) => `${file}: ${m}`));
  const listed = indexed.get(fest.id);
  if (!listed) errors.push(`${file}: festival not listed in index.json`);
  // index.json repeats a few of the file's fields for the landing. Status is
  // behaviour there (ordering, the default festival, muting), so a drift is an
  // error. So is the name since 2026-10-03: the landing and the share
  // previews read index.json's, the wall reads the file's, and a short name
  // in one with the old long one in the other is exactly the drift Kevin's
  // "short tight names" pass would leave (festNameProblems, below, holds the
  // index's). The accent is only looks. The display `dates` are free text
  // that already differ in punctuation, and nothing reads them as data.
  else {
    if (listed.status !== fest.status) errors.push(`${file}: status ${JSON.stringify(fest.status)} but index.json says ${JSON.stringify(listed.status)} — the landing reads index.json; change both`);
    if (listed.name !== fest.name) errors.push(`${file}: name ${JSON.stringify(fest.name)} but index.json says ${JSON.stringify(listed.name)} — the landing reads index.json, the wall the file; change both`);
    if (listed.accent !== fest.accent) warnings.push(`${file}: accent ${JSON.stringify(fest.accent)} but index.json says ${JSON.stringify(listed.accent)}`);
    // A season's row is behaviour too: the lists pick the season in progress
    // and the next one from these fields, in the season's own time zone.
    // A waiting row is a festival whose lineup is not out: exactly the ones
    // with an empty lineup, so the lists and the lineup watch can read it off
    // the index without opening every file (festival-rules indexWatchProblems).
    if (fest.kind !== 'season' && fest.status !== 'archived') {
      const empty = Array.isArray(fest.artists) && !fest.artists.length;
      if (empty && !listed.waiting) errors.push(`${file}: no lineup yet, but index.json does not say waiting — give its entry "waiting": true and a watchUrl (scripts/add-festival.mjs does)`);
      if (!empty && listed.waiting) errors.push(`${file}: has a lineup, but index.json still says waiting — drop "waiting" from its entry`);
    }
    if (fest.kind === 'season' || listed.kind === 'season') {
      for (const k of ['kind', 'startsOn', 'endsOn', 'timezone']) {
        if (listed[k] !== fest[k]) errors.push(`${file}: ${k} ${JSON.stringify(fest[k])} but index.json says ${JSON.stringify(listed[k])} — the lists read index.json; change both`);
      }
    }
  }
  const entry = frozen.festivals && frozen.festivals[fest.id];
  if (entry) {
    errors.push(...frozenKeyProblems(fest, entry, { indexIds }).map((m) => `${file}: FROZEN KEY — ${m}`));
    // …and the freeze must hold every key the file exposes. A name added
    // without a re-freeze is pickable at once, and nothing would notice it
    // being renamed (Buck Wilson, added 2026-09-01 and never frozen).
    const names = new Set(entry.names || []);
    const days = new Set(entry.days || []);
    const fresh = [...artistNamesOf(fest).filter((n) => !names.has(n)), ...dayLabelsOf(fest).filter((d) => !days.has(d))];
    // A city season is the exception (2026-12-02): its writer is the weekly
    // feed, whose PR must be data alone to take the merge gate's data lane, so
    // its freeze catches up only the week a season is born. What IS frozen
    // still holds above; names added since are held by the city's name list
    // (below) and by tests/season-names-base.test.mjs against main.
    if (fresh.length && fest.kind === 'season') warnings.push(`${file}: ${fresh.length} name(s) or month(s) added since its freeze; a season's freeze catches up the week the next season is born`);
    else if (fresh.length) errors.push(`${file}: not frozen yet: ${fresh.map((k) => JSON.stringify(k)).join(', ')} — crews can pick ${fresh.length === 1 ? 'it' : 'them'} now, so a rename would go unnoticed; run node scripts/freeze-pick-keys.mjs ${fest.id}`);
  } else if (fest.status !== 'archived') {
    errors.push(`${file}: live festival has no pick-key freeze — real people may be picking in it. Run: node scripts/freeze-pick-keys.mjs ${fest.id}`);
  }
}
// Each city's name list must still find every name in one of the city's
// season files (api/_lib/pick-keys.mjs seasonListProblems says why that
// catches a show deleted or renamed by hand).
if (existsSync(SEASONS)) {
  for (const f of readdirSync(SEASONS).filter((x) => x.endsWith('-artists.json'))) {
    const city = f.slice(0, -'-artists.json'.length);
    let registry;
    try { registry = JSON.parse(readFileSync(join(SEASONS, f), 'utf8')); }
    catch (e) { errors.push(`data/seasons/${f}: invalid JSON: ${e.message}`); continue; }
    errors.push(...seasonListProblems(registry, seasons.filter((s) => String(s.id).startsWith(`${city}-`)), { city, file: `data/seasons/${f}` }));
  }
}
for (const id of Object.keys((frozen.festivals) || {})) {
  if (!indexIds.has(id)) errors.push(`tests/fixtures/live-pick-keys.json: ${id} is frozen (live crews pick in it) but is no longer in index.json — ids never change`);
}
for (const entry of index) {
  if (!files.includes(`${entry.id}.json`)) errors.push(`index.json: lists ${entry.id} but ${entry.id}.json missing`);
  for (const k of ['id', 'name', 'status']) if (!entry[k]) errors.push(`index.json: ${entry.id || '?'}: missing ${k}`);
  // Short, tight names (api/_lib/festival-rules.mjs festNameProblems): held
  // here once, on the index — each file's name must equal its entry's (above).
  errors.push(...festNameProblems(entry.name).map((m) => `index.json: ${entry.id || '?'}: ${m}`));
  errors.push(...indexWatchProblems(entry).map((m) => `index.json: ${entry.id || '?'}: ${m}`));
  // startsOn drives the landing's date sort and its "Sep '26" labels —
  // free-text `dates` can't be sorted, so the ISO key is required, and it
  // must be a REAL calendar date (2026-99-99 sorts lexically and months
  // beyond Dec render as no month at all — shape alone isn't enough).
  const so = entry.startsOn || '';
  const parsed = new Date(`${so}T00:00:00Z`);
  const roundTrips = /^\d{4}-\d{2}-\d{2}$/.test(so)
    && !Number.isNaN(parsed.getTime()) // guard BEFORE toISOString — an invalid date THROWS there
    && parsed.toISOString().slice(0, 10) === so;
  if (!roundTrips) {
    errors.push(`index.json: ${entry.id || '?'}: startsOn must be a real YYYY-MM-DD date`);
  }
}

warnings.forEach((w) => console.log(`⚠️  ${w}`));
errors.forEach((e) => console.log(`❌ ${e}`));
console.log(`\n${files.length} festival file(s): ${errors.length} error(s), ${warnings.length} warning(s)`);
// Set the code and let Node end by itself: process.exit() here dropped whatever
// a piped reader had not taken yet, and the errors print last (#162, 2026-12-25:
// a report of some 240 lines reached a test on GitHub as 133, exit code 0).
process.exitCode = errors.length ? 1 : 0;
