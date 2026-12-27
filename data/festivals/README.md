# data/festivals — read this before editing a live festival file

*Written 2026-08-27, the night Portola's set times shipped. Full authoring
guide: `docs/add-a-festival.md`. This file is the two-minute version for
whoever (or whatever) is about to edit a file in this folder.*

Real people have picks and notes in these festivals. A crew's data references
a festival file by exactly three strings, and the crew doc cannot rename a key
(its merge only ever adds). So:

1. **An artist's `name` is a pick key.** Change one byte — capitalization
   included — and every pick and note under it is orphaned for every crew.
   When set times drop, copy the spellings that are already in `artists[]`
   into `days{}`; put billing extras ("(DJ Set)", "(Live)") in `meta.note`.
   That field is public: a source, a date or a billing extra, never what
   someone said, who is going or working out loud (that goes in project
   memory, which isn't in the repo).
2. **A day label is a day-note key.** `days{}` keys must equal the
   `artists[].day` values the lineup phase used ("Saturday", never "Sat" or
   "Saturday W1"). Combined labels ("Saturday & Sunday") are fine — they
   split on render.
3. **The festival `id` is the board key.** Never rename one.
4. **A cancelled act keeps its entry.** Take its set off the grid and add
   `cancelled: { on, source, note? }` to its `artists[]` entry — never delete
   the name (2026-09-23; `docs/add-a-festival.md`, "Cancelled acts").

These are enforced, not advisory: `tests/fixtures/live-pick-keys.json`
freezes every live festival's id, names and day labels, and both
`node scripts/validate-festivals.mjs` and `npm test` fail when a frozen
string disappears — the message says what to do. Every non-archived festival
in `index.json` must have a freeze entry, and the validator also fails while
a name or day label in the file is missing from it.

City seasons are the exception: their freeze catches up only when a new
season starts, so a name added since then only warns there. Two other
checks hold those names, and both fail CI:

- `node scripts/validate-festivals.mjs`: every name on the city's list,
  `data/seasons/<city>-artists.json`, must still be a show in one of the
  city's season files. The feed only ever adds to both, so a show deleted
  or renamed by hand fails here, offline.
- `npm test` (`tests/season-names-base.test.mjs`): every name and month a
  season file held where the change began (the pull request's base, or
  where a local branch left `origin/main`) must still be there. This catches
  a name taken off the season file and the list together.

Never hand-edit a season's shows; the weekly feed writes them and refuses a
run that drops one. A new spelling of an act is an alias on the city's list,
never a rename. Dropping a name for good is Kevin's call: record his yes
under its season in `tests/fixtures/season-names-let-go.json` (the file's
note gives the shape), take it off the city's list, and off the freeze if
it is frozen there. That file sends the change to review, and the feed
skips the name from then on, even while a source still prints it.

The routine for any data change:

```
node scripts/freeze-pick-keys.mjs <id>    # BEFORE editing, and again after adding names
# ...edit data/festivals/<id>.json...
node scripts/validate-festivals.mjs       # structure + set-time rules + frozen keys
npm test
```

If you truly must rename a string, delete it from the fixture by hand in the
same change — that edit is the decision, visible in the diff — and know that
the picks under the old string are gone for good.

Adding a festival, or filling one whose lineup just dropped:
`node scripts/add-festival.mjs` (it freezes and validates for you; a data
push, no restamp) — `docs/add-a-festival.md`. Set-times drop recipe: same doc,
"Set-times drop, in order". Worked example with afters sections:
`portola-2026.json`.
