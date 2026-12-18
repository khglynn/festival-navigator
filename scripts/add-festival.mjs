#!/usr/bin/env node
// Add a festival to the shared catalog in one command (v123, 2026-12-02;
// claude-plans/2026-11-29-season-2027/PLAN.md, "What adding a festival costs").
//
//   node scripts/add-festival.mjs "Electric Forest 2027"   research it (Gemini, GEMINI_API_KEY)
//   node scripts/add-festival.mjs --from <candidate.json>  a candidate researched any other way
//   options: --watch <https url>   the page its lineup is (or will be) posted on
//            --expect <YYYY-MM-DD> when the lineup (or its next wave) is expected
//            --starts <YYYY-MM-DD> its first day, when the candidate does not say
//            --name <short name>   the name people say, when the poster's is long
//            --dry                 say what would change, write nothing
// A researched candidate that fails a check is kept in a temp file, named in
// the message, to fix and run again with --from.
//
// What it does, in order: settles the candidate (the same research prompt and
// grid rules as the crew-scoped add in Settings, api/_lib/festival-research.mjs),
// writes data/festivals/<id>.json and its index.json row in date order,
// freezes its pick keys, and runs the validator — and puts every file back
// the way it was if the validator says no. Then you commit it and open a data
// PR. That is all a festival costs now: the catalog left the cached app shell
// in v123, so there is no restamp, no new build and no reload strip on anyone's
// phone; an online phone sees the festival on its next open.
//
// A festival whose lineup is not out yet is a WAITING row: a candidate with no
// artists becomes one (it needs --watch, or a watchUrl in the candidate), and
// its index row carries watchUrl and expectLineup for the lineup watch
// (gabby-fest-upkeep on the Air reads them there).
// Run it again for the same id when the lineup drops, a next wave does or
// the days come out: names are only ever ADDED — a name in the file is a pick
// key and stays, byte for byte (data/festivals/README.md) — a dayless act
// takes its day, an act already on another day is held for a person
// (mergeInto), and the row stops waiting. It prints what changed. A festival
// that already has a grid is a set-times drop, not an add:
// docs/fest-update-runbook.md.
//
// Its link preview (assets/og/<id>.jpg, the card a shared link unfurls with)
// is drawn here too, when the festival is new, has none yet, or a line the
// card prints changed (brand-assets.mjs cardFace: name, year, place, month,
// colour). The card never prints the lineup, so a lineup refill of a festival
// that has its card draws nothing and its PR carries no picture (a picture
// under assets/og takes the merge gate's picture lane, `.gabby/picture-folders`,
// checked by script since 2026-12-13). A draw that fails
// leaves the data written, takes away any old card (it would show the old
// lines) and says so: the link uses the default card until `npm run brand`
// draws it, and `npm run brand -- --missing` lists it meanwhile.
import { readFileSync, writeFileSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { validateFestivalDoc, festNameProblems, indexWatchProblems, SLUG_RE, ACCENT_RE } from '../api/_lib/festival-rules.mjs';
import { researchPrompt, settleGrid, extractJson } from '../api/_lib/festival-research.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// The accents a new festival picks from: the ones already in the catalog's
// look, so a new row never clashes with the app's own colours. The least used
// among the upcoming festivals wins; ties go to list order.
export const ACCENTS = [
  '16, 185, 129', '244, 114, 182', '167, 139, 250', '147, 197, 253', '250, 204, 21',
  '56, 189, 248', '34, 211, 238', '251, 146, 60', '236, 72, 153', '163, 230, 53',
];

// Only these reach the file. Index-only fields (startsOn, the watch's) and
// anything else a model invents are dropped, never trusted.
const FILE_KEYS = ['id', 'name', 'year', 'subtitle', 'location', 'locationUrl', 'dates', 'accent', 'status', 'timezone', 'artists', 'dayMeta', 'days', 'activities', 'meta'];
const ARTIST_KEYS = ['name', 'day', 'weekends', 'stage', 'time'];

const isoOk = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

// The festival's first day: the candidate's own startsOn, else its earliest
// dayMeta date. Null when neither says.
export function startsOnOf(candidate) {
  if (isoOk(candidate.startsOn)) return candidate.startsOn;
  const isos = [];
  for (const d of Object.values(candidate.dayMeta || {})) {
    if (d && isoOk(d.iso)) isos.push(d.iso);
    for (const v of Object.values((d && d.isos) || {})) if (isoOk(v)) isos.push(v);
  }
  return isos.sort()[0] || null;
}

export function pickAccent(index) {
  const used = new Map(ACCENTS.map((a) => [a, 0]));
  for (const f of index) if (f.status !== 'archived' && used.has(f.accent)) used.set(f.accent, used.get(f.accent) + 1);
  return [...used].sort((a, b) => a[1] - b[1])[0][0];
}

// Where a festival's row goes: among the upcoming festivals, in date order
// (the first upcoming one is the app's default for a newcomer); before the
// seasons and the past ones when it is the last of them.
export function placeInIndex(index, entry) {
  const upcoming = (f) => f.status !== 'archived' && f.kind !== 'season';
  const rest = index.filter((f) => f.id !== entry.id);
  const later = rest.findIndex((f) => upcoming(f) && String(f.startsOn) > entry.startsOn);
  if (later !== -1) return [...rest.slice(0, later), entry, ...rest.slice(later)];
  let last = -1;
  rest.forEach((f, i) => { if (upcoming(f)) last = i; });
  return [...rest.slice(0, last + 1), entry, ...rest.slice(last + 1)];
}

// The candidate as a festival file: known keys only, artists trimmed to the
// fields a lineup carries, never a season.
function asFile(candidate) {
  const fest = {};
  for (const k of FILE_KEYS) if (candidate[k] !== undefined) fest[k] = candidate[k];
  fest.artists = (Array.isArray(fest.artists) ? fest.artists : [])
    .filter((a) => a && typeof a.name === 'string' && a.name.trim())
    .map((a) => Object.fromEntries(ARTIST_KEYS.filter((k) => a[k] !== undefined).map((k) => [k, k === 'name' ? a.name.trim() : a[k]])));
  if (!fest.status || fest.status === 'archived') fest.status = fest.days && Object.keys(fest.days).length ? 'scheduled' : 'lineup';
  return fest;
}

// A festival already in the catalog: its names stay, new ones join after
// them, matched by NAME (the pick key), never by name and day — or a day
// split would list everyone twice, once with no day and once on it (#112
// review). So, for each act the news carries:
//   - already there on that day, or the news gives no day: nothing to do;
//   - there with no day yet: it takes the news's day (the name, the key, is
//     untouched; the new day label is frozen with the rest);
//   - there only on OTHER days: held, never added — a second night or a moved
//     set is a person's call (a moved set is a set-times job);
//   - not there at all: added.
// Returns the merged festival and what changed, for the data PR to show.
export function mergeInto(old, fresh) {
  if (old.days && Object.keys(old.days).length) {
    throw new Error(`${old.id} already has set times — that is a set-times drop, not an add: docs/fest-update-runbook.md`);
  }
  const artists = old.artists.map((a) => ({ ...a }));
  const change = { added: [], dayed: [], held: [] };
  for (const a of fresh.artists) {
    const mine = artists.filter((b) => b.name === a.name);
    if (!mine.length) { artists.push(a); change.added.push(a.name); continue; }
    if (!a.day || mine.some((b) => b.day === a.day)) continue;
    const open = mine.find((b) => !b.day);
    if (open) { open.day = a.day; if (a.weekends && !open.weekends) open.weekends = a.weekends; change.dayed.push(`${a.name} → ${a.day}`); continue; }
    change.held.push(`${a.name}: ${a.day}? (on ${mine.map((b) => b.day).join(', ')} already)`);
  }
  const meta = { ...(old.meta || {}), ...(fresh.meta || {}) };
  const sources = [...new Set([...((old.meta && old.meta.sources) || []), ...((fresh.meta && fresh.meta.sources) || [])])];
  if (sources.length) meta.sources = sources;
  // Identity stays the catalog's: the id, its name (the index and the share
  // links know it) and its colour. Dates, place and day labels take the news.
  const merged = { ...old, ...fresh, id: old.id, name: old.name, accent: old.accent || fresh.accent, artists, dayMeta: { ...(old.dayMeta || {}), ...(fresh.dayMeta || {}) }, meta };
  if (!Object.keys(merged.dayMeta).length) delete merged.dayMeta;
  return { fest: merged, change };
}

// The validator's ❌ lines for one checkout (none when it passes).
function validatorErrors(root) {
  try {
    const said = execFileSync(process.execPath, [join(root, 'scripts', 'validate-festivals.mjs')], { cwd: root, stdio: 'pipe' });
    return String(said).split('\n').filter(blocking);
  } catch (e) {
    const lines = String(e.stdout || '').split('\n').filter(blocking);
    return lines.length ? lines : [String(e.stderr || e.message)];
  }
}
// What stops an add: an error, and a duplicate act — only a warning to the
// validator (a hand-built file may mean it), but from this command always a
// mistake, and one the wall would show twice.
const blocking = (l) => l.startsWith('❌') || (l.startsWith('⚠️') && l.includes('duplicate artist'));

// What the shared catalog needs that the crew-scoped prompt never asks for:
// the first day (the index sorts on it), the zone, the days' dates before any
// set times, and for a festival with no lineup yet, the page to watch.
export const CATALOG_ASK = `
Also include, at the top level: "startsOn": "<YYYY-MM-DD, the festival's first day>", "timezone": "<IANA time zone of the venue>", and when the official lineup assigns acts to days, "dayMeta" with one entry per day label ({"wd": "Fri", "date": "Jun 25", "iso": "2027-06-25"}) even when set times are not out. If no lineup is announced yet, return "artists": [] and "watchUrl": "<https URL of the official page the lineup will be posted on>".`;

// `extra` asks for more at the top level (scripts/festival-asks.mjs adds the
// festival's own site, which it checks before adding one for everyone).
// The desk also hands in `model` (its stronger one), `gemini`, its metered
// call (api/_lib/gemini-spend.mjs; it answers `stopped` once the desk's
// share of the month is spent), and `grid: false`, to ask for the lineup
// alone (it never keeps a grid). Run by hand, research calls Gemini
// directly: the meter needs the database.
// A failure says which kind it is (`err.kind`), since the desk treats them
// differently: 'notFound' (the festival isn't there: refuse it), 'unusable'
// (two answers with no usable JSON: count a try), 'service' (Gemini failed,
// `err.upstream` its HTTP status: nothing to do with the festival), 'capped'
// (the month's Gemini money is spent).
const failed = (kind, message, more = {}) => Object.assign(new Error(message), { kind, ...more });
export async function research(name, extra = '', { model, gemini, grid: wantGrid = true } = {}) {
  if (!process.env.GEMINI_API_KEY) throw failed('service', 'research needs GEMINI_API_KEY in the environment — or research it another way and pass --from <file.json>');
  const call = gemini || (await import('../api/_lib/guard.mjs')).callGemini;
  for (const grid of wantGrid ? [true, false] : [false]) {
    let result;
    // A call that never got an answer (the network down, a timeout) is
    // Gemini failing too, never the festival's doing.
    try {
      result = await call(researchPrompt(name, { grid }) + CATALOG_ASK + extra, { grounded: true, ...(model ? { model } : {}) });
    } catch (e) {
      throw failed('service', `research failed: ${e.message || e}`);
    }
    if (result.stopped) throw failed('capped', result.error);
    if (result.error) throw failed('service', `research failed: ${result.error}`, { upstream: result.upstream });
    const candidate = extractJson(result.text);
    if (!candidate) continue;
    if (candidate.notFound) throw failed('notFound', `could not find "${name}"${candidate.closest ? ` — closest: ${candidate.closest.join(', ')}` : ''}`);
    candidate.meta = { ...(candidate.meta || {}), researchedAt: new Date().toISOString().slice(0, 10), sources: result.sources || [] };
    return candidate;
  }
  throw failed('unusable', 'research returned no usable data — try again, or --from a file');
}

// The whole add, against one checkout. Returns { code, out }.
// `draw` stands in for brand-assets' renderPreviews (a test's failing draw).
export async function addFestival(argv, { root = ROOT, researchFn = research, draw = null } = {}) {
  const dir = join(root, 'data', 'festivals');
  const indexPath = join(dir, 'index.json');
  const fixturePath = join(root, 'tests', 'fixtures', 'live-pick-keys.json');
  const out = [];
  const args = [...argv];
  const opt = (flag) => { const i = args.indexOf(flag); if (i === -1) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
  const dry = args.includes('--dry'); if (dry) args.splice(args.indexOf('--dry'), 1);
  const from = opt('--from');
  const watch = opt('--watch');
  const expect = opt('--expect');
  const starts = opt('--starts');
  const rename = opt('--name');
  const unknown = args.filter((a) => a.startsWith('--'));
  if (unknown.length || (!from && !args.length) || (from && args.length)) {
    return { code: 2, out: 'usage: node scripts/add-festival.mjs "<festival and year>" | --from <candidate.json>  [--watch <https url>] [--expect YYYY-MM-DD] [--starts YYYY-MM-DD] [--name <short name>] [--dry]' };
  }

  let candidate;
  try {
    candidate = from ? JSON.parse(readFileSync(from, 'utf8')) : await researchFn(args.join(' '));
  } catch (e) { return { code: 1, out: e.message }; }
  if (!candidate || typeof candidate !== 'object') return { code: 1, out: 'the candidate is not a JSON object' };
  // Research costs a call: when it fails a check below, keep what came back
  // so a person can fix it and run again with --from, not research it again.
  const kept = !from ? join(tmpdir(), `add-festival-${String(candidate.id || 'candidate').replace(/[^a-z0-9-]/gi, '')}.json`) : null;
  if (kept) writeFileSync(kept, JSON.stringify(candidate, null, 2) + '\n');
  const refuse = (msg) => ({ code: 1, out: kept ? `${msg}\nthe research is kept in ${kept}: fix it and run again with --from ${kept}` : msg });
  if (starts !== undefined) candidate.startsOn = starts;
  if (rename !== undefined) candidate.name = rename;
  delete candidate.kind; // a city season comes from its own feed (scripts/season-feed.mjs)
  let watchUrl = watch !== undefined ? watch : candidate.watchUrl;
  const expectLineup = expect !== undefined ? expect : candidate.expectLineup;
  const startsOn = startsOnOf(candidate);
  if (!startsOn) return refuse('no first day: pass --starts YYYY-MM-DD, or give the candidate "startsOn" or dated dayMeta');

  // settleGrid strips a candidate with no grid back to a bare lineup, as the
  // crew-scoped add wants. A shared file keeps its days' dates and its time
  // zone even before set times (a by-day lineup, seismic-9.json): the day
  // tabs say their dates and the wall reads "now" in the festival's zone.
  const { dayMeta, timezone } = candidate;
  const { gridNote } = settleGrid(candidate);
  if (dayMeta && !candidate.dayMeta) candidate.dayMeta = dayMeta;
  if (timezone && !candidate.timezone) candidate.timezone = timezone;
  if (gridNote) out.push(`grid dropped: ${gridNote}`);
  let fest = asFile(candidate);
  let change = null;
  if (!SLUG_RE.test(fest.id || '')) return refuse(`bad id ${JSON.stringify(fest.id)} — a lowercase slug with its year, e.g. electric-forest-2027`);

  const index = JSON.parse(readFileSync(indexPath, 'utf8'));
  const filePath = join(dir, `${fest.id}.json`);
  const listed = index.find((f) => f.id === fest.id);
  if (listed && listed.kind === 'season') return { code: 1, out: `${fest.id} is a city season; its feed writes it` };
  if (listed && listed.status === 'archived') return { code: 1, out: `${fest.id} is archived — a past festival is history, not an add` };
  // A refill keeps the page the watch reads unless told another; the expected
  // date goes unless given again (a full lineup is not expecting anything).
  if (watchUrl === undefined && listed) watchUrl = listed.watchUrl;
  if (existsSync(filePath)) {
    try { ({ fest, change } = mergeInto(JSON.parse(readFileSync(filePath, 'utf8')), fest)); } catch (e) { return { code: 1, out: e.message }; }
  }
  // A returning festival wears last year's colour; a new one the least used.
  const lastYear = index.find((f) => f.name === fest.name && f.id !== fest.id && ACCENT_RE.test(f.accent || ''));
  if (!ACCENT_RE.test(fest.accent || '')) fest.accent = lastYear ? lastYear.accent : pickAccent(index);

  const waiting = fest.artists.length === 0;
  const entry = {
    id: fest.id, name: fest.name, year: fest.year, startsOn, status: fest.status,
    dates: fest.dates, location: fest.location, accent: fest.accent,
    ...(waiting ? { waiting: true } : {}),
    ...(expectLineup ? { expectLineup } : {}),
    ...(watchUrl ? { watchUrl } : {}),
  };
  const problems = [
    ...validateFestivalDoc(fest, { filename: `${fest.id}.json` }).errors,
    ...festNameProblems(fest.name),
    ...indexWatchProblems(entry),
  ];
  if (problems.length) return refuse([`${fest.id}: not added —`, ...problems.map((p) => `  ${p}`)].join('\n'));

  const nextIndex = placeInIndex(index, entry);
  const what = `${listed ? 'updated' : 'added'} ${fest.id}: ${waiting ? `waiting row (lineup ${expectLineup ? `expected ${expectLineup}` : 'date unknown'})` : `${fest.artists.length} artists`}`;

  // The card: drawn for a festival new to the index, one with none, or one
  // whose printed lines changed; never for a lineup, which no card prints.
  // The drawing needs the dev dependencies (resvg); without them the data
  // still goes in and the message says how to draw it.
  const cardRel = `assets/og/${fest.id}.jpg`;
  let brand = null;
  try { brand = await import('./brand-assets.mjs'); } catch (e) { out.push(`WARNING: ${cardRel} not checked (${e.message}) — npm ci, then npm run brand`); }
  const card = !brand ? null
    : !listed ? 'a new festival'
      : !existsSync(join(root, cardRel)) ? 'it had no card'
        : brand.cardFace(listed) !== brand.cardFace(entry) ? 'a line it prints changed' : null;
  if (dry) return { code: 0, out: [...out, `dry run — would have ${what}${card ? `, and drawn ${cardRel} (${card})` : ''}`].join('\n') };

  // Write, freeze, validate; put every file back if anything new says no.
  // The validator checks the whole catalog, so an error that was already
  // there (another festival's) is reported, never blamed on this add.
  const before = new Map([indexPath, filePath, fixturePath].map((p) => [p, existsSync(p) ? readFileSync(p) : null]));
  // A file this run created goes again; one it changed gets its old bytes.
  const restore = () => { for (const [p, bytes] of before) if (bytes !== null) writeFileSync(p, bytes); else rmSync(p, { force: true }); };
  const already = new Set(validatorErrors(root));
  let fresh = [];
  try {
    writeFileSync(filePath, JSON.stringify(fest, null, 2) + '\n');
    writeFileSync(indexPath, JSON.stringify(nextIndex, null, 2) + '\n');
    execFileSync(process.execPath, [join(root, 'scripts', 'freeze-pick-keys.mjs'), fest.id], { cwd: root, stdio: 'pipe' });
    fresh = validatorErrors(root).filter((l) => !already.has(l));
  } catch (e) {
    fresh = [String((e.stdout || '') + (e.stderr || '')).trim() || e.message];
  }
  if (fresh.length) {
    restore();
    return refuse(`${fest.id}: the validator said no, nothing changed\n${fresh.join('\n')}`);
  }
  out.push(what);
  if (change) {
    const list = (xs) => (xs.length > 8 ? `${xs.slice(0, 8).join(', ')} and ${xs.length - 8} more` : xs.join(', '));
    out.push(`  names added: ${change.added.length ? list(change.added) : 'none'}`);
    if (change.dayed.length) out.push(`  days filled: ${list(change.dayed)}`);
    if (change.held.length) out.push(`  HELD for a person (an act already on another day): ${change.held.join('; ')}`);
  }
  // Drawn last, from the row as written: the same picture `npm run brand`
  // would draw from it. A failed draw keeps the data, and takes away an old
  // card that would show the old lines: the default card covers the link
  // meanwhile (api/share.js hasPreview), and --missing lists it.
  let drew = false;
  let removed = false;
  if (card) {
    try {
      const [{ bytes }] = await (draw || brand.renderPreviews)([entry]);
      mkdirSync(join(root, 'assets', 'og'), { recursive: true });
      writeFileSync(join(root, cardRel), bytes);
      drew = true;
      out.push(`  drew its link preview, ${cardRel} (${card})`);
    } catch (e) {
      removed = existsSync(join(root, cardRel));
      if (removed) rmSync(join(root, cardRel));
      out.push(`WARNING: ${cardRel} not drawn (${e.message})${removed ? ', and its old card is taken away' : ''}; its link uses the default card until npm run brand draws it`);
    }
  }
  if (already.size) out.push(`(the catalog already had ${already.size} validator error${already.size === 1 ? '' : 's'}, not this add's — node scripts/validate-festivals.mjs)`);
  const files = [`data/festivals/${fest.id}.json`, 'data/festivals/index.json', 'tests/fixtures/live-pick-keys.json', ...(drew ? [cardRel] : removed ? [`the removal of ${cardRel}`] : [])];
  const toCommit = `${files.slice(0, -1).join(', ')} and ${files[files.length - 1]}`;
  out.push(drew
    ? `next: npm test, then commit ${toCommit} in one PR (its picture takes the gate's picture lane). No restamp: the catalog is data since v123.`
    : `next: npm test, then commit ${toCommit} as a data PR. No restamp: the catalog is data since v123.`);
  return { code: 0, out: out.join('\n') };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  addFestival(process.argv.slice(2)).then(({ code, out }) => {
    (code ? console.error : console.log)(out);
    process.exit(code);
  }, (e) => { console.error(e); process.exit(1); });
}
