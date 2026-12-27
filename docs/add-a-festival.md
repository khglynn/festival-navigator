# Adding a festival

*Updated 2026-12-16 — a festival a crew added for everyone (below).
2026-12-13 — the add draws the festival's link preview (step 4).
2026-10-03 — a festival's `name` is short and tight: the name
people say, never the poster's title (below). 2026-09-25 — a section can read by time (`layout: "by-time"` in its
`dayMeta`, below) and a card can say its part of town (`area`). 2026-09-23 — a
cancelled act keeps its entry and says so (`cancelled`, below). 2026-09-16 — MODEL-V4: a section entry says `night` or
`date`; one rule for guessed times; doors go in `doors`.*

## The one command (v123, 2026-12-02)

```
node scripts/add-festival.mjs "Electric Forest 2027"      # researches it (GEMINI_API_KEY)
node scripts/add-festival.mjs --from candidate.json        # or a candidate researched another way
  [--watch https://…/lineup] [--expect 2026-12-08] [--dry]
```

It writes the file and its `index.json` row in date order, freezes the pick
keys, runs the validator, and puts everything back if the validator says
no; then it draws the festival's link preview (step 4 below). Then
`npm test` and a PR — **no restamp, no new build**: the catalog
left the cached app shell in v123, so the festival reaches an online phone on
its next open with no reload strip. That is the whole cost of a festival.

- **No lineup yet? It becomes a waiting row**: the file with `"artists": []`
  and an index row with `"waiting": true`, `watchUrl` (the page the lineup
  will be posted on; required) and `expectLineup` (when it is expected, our
  read of past years). The lists say "lineup ~Dec 8", its wall says when to
  expect it, and Gabby's lineup watch on the Air (`gabby-fest-upkeep`, three
  times a day) reads `watchUrl` there and posts when the page changes. The
  validator holds `waiting` to exactly the festivals with an empty lineup.
- **The lineup drops, a next wave does, or the days come out:** run the same
  command for the same id. Names are only ever added and a dayless act takes
  its day (an act already on another day is held and printed, for a person);
  the row stops waiting; `watchUrl`
  stays unless you pass another, `expectLineup` goes unless you pass one (a
  partial lineup keeps both for its next wave).
- **Set times are not an add:** a festival with a grid takes the set-times
  drop below (`docs/fest-update-runbook.md`).
- **The candidate's `name` must already be short and tight** (below), and it
  needs a first day: `startsOn`, or dated `dayMeta`.

## A festival a crew added for everyone (add yours, 2026-12-16)

A crew that adds a festival in Settings leaves "Add it for everyone" ticked
or not; a ticked one waits in the database (`festival_asks`, the festival
alone). A job of Gabby's on the Air will run these in its own checkout,
once its step in `gabby-fest-upkeep` is built (NOW.md, item 10); until then
they can be run by hand:

```
node scripts/festival-asks.mjs check            # DATABASE_URL, GEMINI_API_KEY
node scripts/festival-asks.mjs settle <id> published <PR link>
```

`check` looks each one up again on its own (the lineup alone), and adds it
with the command above only when the two agree (name, year, place, and dates:
a first day within three days when the crew's copy has one, otherwise the
months its dates name), its own site answers (never a ticket or listings site), it starts in
the next 18 months, the list doesn't have it, and its name is clean and
short (a trailing "Music Festival" comes off; a name still too long is
refused, to be added by hand with `--name`). It goes on the list with the
second look's facts (place, time zone, the page to watch, and dates that
agree with its first day, or "Starts May 21, 2027" when no text does), under the
crew's id and with the crew's spelling of every act, so their picks carry
over; an act spelled with or without accents is one act. The report names
acts only the crew's copy had, and set times that came from the crew.
The rest are refused with the reason, in the table. The adds are committed
as one data PR, and each is settled as published with its link.

What it costs is metered in dollars (`api/_lib/gemini-spend.mjs`): the
second look asks a stronger model (`gemini-4-neon`, or `DESK_GEMINI_MODEL`),
each call is priced from its own token counts, and the desk stops once the
app's month passes $20 (crews' own lookups carry on to $50). A crew sends at
most three festivals for everyone a month (`api/_lib/add-asks.mjs`). When
the desk's share is spent, or Gemini, the network or the database fails, the
run stops with nothing counted and the rest wait for the next one; the
report says which (`stopped`), and carries the month's spend in one line
(`spend`). Before `db/schema.sql` is applied it does nothing
(`missing: true`).

The rest of this page is what the command writes, for reading a file or
fixing one by hand.

## By hand

Two files:

1. **Create `data/festivals/<id>.json`** — id is a lowercase slug like
   `acl-2026`. Minimum viable (lineup announced, no set times yet):

```json
{
  "id": "my-fest-2026",
  "name": "My Fest",
  "year": "'26",
  "subtitle": "Some Venue",
  "location": "Austin, TX",
  "dates": "October 2-4, 2026",
  "accent": "16, 185, 129",
  "status": "lineup",
  "artists": [
    { "name": "Headliner" },
    { "name": "Support Act", "day": "Friday" }
  ]
}
```

   - `name`: **short and tight — the name people say** (Kevin, 2026-10-03:
     "For ACL we can just say 'ACL' with the year not ACL music festival.
     Music festival is implied lol"). `"ACL"`, not `"ACL Music Festival"`;
     `"Seismic"`, not `"Seismic Dance Event 9.0"`. The year goes in `year`
     (`"'26"`) and shows beside the name in the header, so it never goes in
     the name. The name rides into the room heads (`SAT ACL`), the Share's
     first line, the toasts and the link preview. The validator errors on a
     name over 20 characters or one ending in "Festival", and on a file
     whose name differs from its `index.json` entry's (the landing reads the
     index, the wall the file). A name is display only — never a pick key —
     so shortening one moves nobody's picks; re-render the preview (step 4).
   - `status`: `lineup` (no set times yet — app shows the sortable artist
     list), `scheduled` (full grid), or `archived` (past).
   - `artists[]` is always required (it feeds the list view). Optional per
     artist: `day`, `stage`, `time`, `weekends` (`"W1"|"W2"|"both"`, for
     two-weekend festivals — enables the weekend filter).
   - When set times drop, add `dayMeta` and `days{}` — each day carries its own `stages[]`; there is no top-level stages field (the renderer and validator only read `fest.days.<day>.stages`) (see
     `portola-2026.json` for the full scheduled shape, with afters sections;
     `electric-forest-2026.json` for a four-day grid with activities) and flip
     `status` to `scheduled` in BOTH the file and `index.json` (the validator
     errors when they differ). Times are
     `"6:30 PM"` or `"6:30 PM - 7:30 PM"`; a missing end is filled from the
     next set on that stage. The validator enforces on any live grid: every
     grid name is an `artists[]` name **byte for byte** (a case-only match is
     an error — it would split the crew's picks), no two sets overlap on one
     stage, no set ends before it starts; and it warns when a lineup artist
     billed on a grid day has no set there (usually a missed box — unless the
     act is cancelled, see **Cancelled acts** below).
   - **Set-times drop, in order (the Portola recipe, 2026-08-27):**
     1. `node scripts/freeze-pick-keys.mjs <id>` BEFORE editing — it snapshots
        the festival id, every artist name and every day label into
        `tests/fixtures/live-pick-keys.json`; the validator AND
        `tests/live-pick-keys.test.mjs` fail if any of them later disappears,
        and every non-archived festival must be frozen (`--all-live` does them
        all). Renaming is then a visible fixture edit, never an accident.
        Run it again after adding names: the validator fails with "not frozen
        yet" until the freeze holds every name and day label.
        Two-minute version for whoever edits data: `data/festivals/README.md`.
     2. Transcribe the official poster into `days{}` using the EXISTING
        `artists[]` spellings; billing extras ("(DJ Set)", "(Live)",
        "(Skrillex + Boys Noize)") go in `meta.note`, never in the name.
        `meta.note` is public, so keep it to what a visitor or the next agent
        needs: a source, a date, a billing extra. What someone said, who is
        going and working out loud go in project memory, which isn't in the repo.
        Read the poster more than once — two independent readings diffed
        box-by-box is the bar; the Portola drop used three.
     3. New names on the poster (Portola's Kaytree) get an `artists[]` entry too.
     4. Sections that are NOT grid days (Afters, Folsom, Late nights) each
        say where they go — `night` or `date`, and always `venue` (see
        **Event fields** below). A weekday section renders inside that day,
        under the festival's own room; a dated one takes a tab of its own
        after the days. Anything the festival bills with no set on the grid
        stays on its day too, as a stack rather than a column.
     5. Validate, `npm test`, eyeball a real browser. No `CACHE_VERSION`
        bump: festival files and the catalog are data, outside the stamped
        shell (v123).
        Festival JSONs are fetched network-first by the service worker (a
        bounded wait, cache as the offline fallback), so a data drop reaches
        an online phone on its first open — not the one after.
   - **Two-weekend fests (ACL), scheduled:** keep the SAME three day keys
     ("Friday"/"Saturday"/"Sunday" — never "Friday W1"; day notes key on the
     label) and tag each set with `weekend: "W1"|"W2"` — untagged or
     `"both"` plays every weekend, and an artist whose times differ across
     weekends is simply two entries. A scheduled two-weekend fest gets SIX
     dated tabs, one per date in `dayMeta[...].isos` (FRI 2 · SAT 3 · SUN 4 ·
     FRI 9 · SAT 10 · SUN 11); each tab draws its own weekend's sets, and an
     untagged set plays on both. A lineup-only two-weekend fest never had a
     grid to split, so it shows both weekends on one wall with the W1/W2 tags
     on the cards. Give each `dayMeta` entry
     `dates: { "W1": "Oct 2", "W2": "Oct 9" }` so each day's first head
     (`FRI ACL  Oct 2 · Weekend 1`) shows that weekend's real
     date. Keep `weekends` tags on the top-level
     `artists[]` — they drive the picker's presence and the search extras.
     The two spellings never cross (`weekend` on a grid set, `weekends` on
     `artists[]`): the validator errors on either one in the wrong place, and
     on a W1/W2 lineup over a grid with no W1/W2 set.
   - Optional `activities{}` for non-stage programming (workshops, silent
     disco) — renders as a time-sorted list under the grid.
   - **Give each grid day its calendar date** in `dayMeta`: `iso:
     "2026-09-26"` (two-weekend fests: `isos: { "W1": "2026-10-02", "W2":
     "2026-10-09" }`). That is what the "now" line and the day-of auto-scroll
     key on — a phone opened on that date (5 AM to 5 AM, festival time)
     draws the line at the festival's clock and lands on it once per open.
     No `iso`, no line, no guess. The validator rejects a date that isn't
     real.
   - **Give each grid day its published close** when the festival prints
     one (`dayMeta.<day>.close: "10 PM"`, a single clock time; `doors` the
     same way). A poster that prints a closer's START only (ACL's
     headliners) leaves the end to the app: a stage's last set with no
     printed end, starting no earlier than every printed set has begun,
     runs to that close (time.js `computeDayArtists`) — its grid cell, its
     ring, Our picks and the Share all read it, and each "till" wears the
     tilde (`till ~10 PM`) because the poster never said it. With no close
     the latest printed end that day can only lengthen such a set past the
     75-minute default. The validator rejects a close that is not one
     clock time and warns when a set starts at or after it (2026-09-29).
   - **Give the file its `timezone`** (IANA, e.g. `"America/Los_Angeles"`,
     ACL/Seismic: `"America/Chicago"`) — required as soon as `dayMeta`
     carries dates. "Now" is read in that zone, so a friend checking from
     another city sees the line where the crew actually is, and the day-of
     open lands on the right day. The validator rejects an unknown zone.

2. **Add an entry to `data/festivals/index.json`** (keep it ordered by date,
   archived last — the first non-archived entry that is not waiting on its
   lineup is the default festival),
   its `name` the file's own, character for character.
   Every index entry needs `startsOn: "YYYY-MM-DD"` (the festival's first
   day) — it drives the landing's date sort and its "Sep '26" labels; the
   validator rejects entries without it.

3. **Validate:** `node scripts/validate-festivals.mjs` — errors block CI.
   `scripts/import-festival.mjs` helps convert pasted lineup text.

4. **Its link preview:** `assets/og/<id>.jpg`, the card people see when the
   crew link is pasted into iMessage or Slack, drawn from the index row's
   name, year, location, start month and accent (never the lineup).
   `scripts/add-festival.mjs` draws it with the add, and again whenever one
   of those lines changes; a lineup refill draws nothing (unless the
   festival has no card yet), so its PR carries no picture. A picture under
   `assets/og` takes the merge gate's picture lane (`.gabby/picture-folders`,
   checked by script since 2026-12-13). By hand, `npm run brand` draws every card (and the app icons);
   `npm run brand -- --missing` lists the rows that have none, whose links
   unfurl with their own title over the default card (`api/share.js`
   hasPreview), never a blank one. A festival added in the app (Settings) is
   the crew's own and has no share page, so it has no card.
   Run `npm run brand` on its own in a pictures-only PR (the 2027 festivals got
   theirs that way, 2026-12-08), and commit only the new festivals' `.jpg`s.
   Cards already drawn should come out unchanged (on 2026-12-08 every one
   did, on an Intel Mac redrawing cards first made elsewhere); if one moves,
   leave it out.

Picks are keyed by artist name, and lookups are EXACT — case included
(`picksFor`/`noteCount` do no folding; only the Spotify affinity map is
case-insensitive). So keep names byte-stable between the lineup and scheduled
phases: ANY spelling change, capitalization included, orphans existing picks
and artist notes for that artist. If a name must change, accept the orphaning
knowingly — there is no migration path in the doc model (additive merge can't
delete the old key). The freeze in `tests/fixtures/live-pick-keys.json` is
what makes "knowingly" real: the rename shows up as a fixture edit in the diff.

Day notes are keyed by day LABEL the same way. When set times drop and you
flip `lineup` → `scheduled`, keep the `days{}` keys byte-identical to the day
strings the lineup phase used in `artists[].day` ("Friday", not "Fri" or
"Friday W1") — renamed day keys silently strand every day note the crew has
written.

An `artists[]` entry can also be an EVENT (an afterparty, a street-fair
party): give it its night and its room (below) and the wall renders it as a
card in that room's stack. A same-name entry on a *different* day
is a reappearance (a lineup artist playing an afters show) — picks, auras and
notes unify by exact name on purpose, and the validator only flags same-day or
day-less duplicates. See `portola-2026.json` (the Afters/Folsom sections) for
the worked example.

### Cancelled acts (2026-09-23)

When a festival calls an act off, **never delete its `artists[]` entry** —
the name is a pick key, and a card that vanished would leave everyone who
picked it planning around a set that is not happening (Skepta, Portola
Saturday, called off 2026-09-21 with three of the crew's picks on him). Mark
the entry instead, and take its set off the grid:

```json
{ "name": "Skepta", "day": "Saturday", "venue": "Crane Stage",
  "cancelled": { "on": "2026-09-21", "source": "https://www.sfchronicle.com/…",
                 "note": "No replacement. The earlier Crane Stage sets run longer." } }
```

| Field | What |
|---|---|
| `cancelled.on` | The real `YYYY-MM-DD` date it was announced. The zoom says "Announced Sep 21". |
| `cancelled.source` | An `https` link to where it was announced — that line is a door to it. |
| `cancelled.note` | Optional. One short line (140 chars at most) about what happened around it: a replacement, sets that moved. |

Keep the entry's `day`. Give it a `venue` when it had a stage — the card lands
in the festival's own room under that stage's name, below the grid; without
one it lands under the festival's site. It works the same on an afters or
dated section entry, which keeps its `night`/`date` and `venue`. A cancelled
show in a numbered run drops its `order`, and the live sets are renumbered
(`seq`, `of`) — the validator and `scripts/guess-run-times.mjs` leave a
cancelled entry out of the run, so the old numbering would warn as a gap. On
a two-weekend fest, an act lost on one weekend keeps its other weekend's grid
set: tag the cancelled entry `weekends: "W1"` (or `"W2"`) and the set
`weekend` for the one it still plays.

What the app does with it: the card stays (struck through, "Cancelled" where
the time goes, the crew's marks still on it), sorts last in its room, is never
lit as playing now, answers a search as cancelled, is marked in the day
image, and never goes into a playlist made from picks. Tapping it picks like
any card. Re-time the sets around it from the new poster the same day, and
add a dated line with the source to `meta.note`.

The validator errors on a malformed `cancelled` (not an object, an unknown
key, `on` not a real date, `source` not https, a note that is long or
multi-line), on a cancelled name that still has a set on a grid day its entry
names, and on `cancelled` written on a grid set. It does not warn that the act
has no set on the grid, or that its venue has no map.

### A room people drift through — `dropIn` (2026-09-26)

Some rooms are not a set you go to at a time; they are a place you drop into
between sets. Portola's Despacio is one stage with one "set" from 2:45 to
9:45 PM. Our picks cannot tell that from a seven-hour headline set, and on
2026-09-26 it kept seating the crew there: seven people picked Despacio and
the crew's Saturday lost six real sets. So the file says it, on the grid set
or on the section entry:

```json
{ "name": "Despacio", "stage": "Despacio", "time": "2:45 PM - 9:45 PM", "dropIn": true }
```

| `dropIn` | What Our picks does |
|---|---|
| `true` | Seats a person there only in a minute none of their real picks is on, never lets it hold anyone against a trip, and never makes it a stop, an "or" or the peek. It gets one quiet line a night ("Despacio · drop in till 9:45 PM · 7 picked"), and a stretch between stops where the crew drifts there says so ("Between sets · Despacio"). |
| `false`, or left off | A set like any other. Write `false` when the validator asks and the answer is no. |

A venue in a section is a drop-in room only when every act in it is. The
grid does not change: the card is still one tall card. A drop-in never goes
into the Share. The name is still the pick key, so a festival that bills the
same room again elsewhere (Portola's Friday "Pier 80 (loyalty invite)" is
also `"Despacio"`) declares each entry; a pick on one counts at all of them.

The validator errors on a `dropIn` that is not `true` or `false`. On a live
festival it also asks, once, about any stage whose whole day is one set beside
stages that run several: answer `true` or `false` and it stops asking. An
archived file is never asked, and a day where every stage has one set is a
small show, not a room beside a festival. The rule is plan.js rule 9.

### Event pages and tickets (2026-09-24; prices 2026-09-26)

A show that is not the festival's own set — an afters night, a Folsom party,
a Late nights gig — can say where to read about it and where to buy. Kevin:
"when it's afters or shows like this I naturally want to click through to the
event page… and what about before tix are available." The zoom shows one
line under the place, **Tix $69 · Info** — never the seller's name (Kevin,
2026-09-26, from Portola: "I actually think we never need to see the name of
the site where the tix are sold. No necessary info. Just tix if we don't
know price or Tix $69 for example… some of these events are expensive"):

```json
{ "name": "Six Sex", "day": "Afters", "night": "Fri", "venue": "Great American Music Hall",
  "page":    { "url": "https://dothebay.com/events/2026/9/25/six-sex-tickets", "at": "DoTheBay" },
  "tickets": { "url": "https://www.axs.com/events/1579125/six-sex-tickets?cid=usaffdostuff", "at": "AXS", "price": 69, "checked": "2026-09-26" } }
```

| Field | What |
|---|---|
| `page` | The show's own page for people: the whole bill, the details, and the one place to look before tickets exist. A DoStuff listing (DoTheBay, Do512) when there is one, else the venue's or promoter's page. `at` is the site as a person says it — never shown, but required (provenance: a referral wrapper hides the seller's domain). |
| `tickets` | Where to buy, exactly as the listing printed it. Keep a referral tag (`SharedId=DoStuff`, `pubref:dostuff`): it pays the small company that listed the show. `at` is the seller the link lands on (`AXS`, `Ticketmaster`, `Tixr`, `Eventim`) — required for the same reason as `page.at`, but likewise never shown on the card. |
| `tickets.price` | Optional, with `checked` (both or neither). Whole US dollars — the cheapest ticket on sale when checked, rounded cents up (never understate). `0` means free/RSVP. Drives the door's text: no price → "Tix", `69` → "Tix $69", `0` → "Tix free". Read it from the seller the link lands on, with any fee it lists separately added in (PERVERT XXL: $130 + $23.40 → 154). Resale sites and aggregators (Gametime, TickPick, Event Tickets Center, Jambase) are never a source: one show read $71, $81 and $84 across three of them, none of them face value (2026-09-26). A seller that walls automation (Ticketmaster, AXS) means no price, and an honest "Tix" beats a guess; walls come and go (Eventim rendered an hour after blocking), so one retry later is fair. Method: `claude-plans/2026-09-25-portola-live/TIX-PRICES.md`. |
| `tickets.checked` | Optional, with `price`. The `YYYY-MM-DD` date the price was read — not shown, just how stale a price can be judged. |

Leave `tickets` off a free night, a door-only night, or a sold-out one with no
resale link — the page is then the only door, which is the point. One room on
one night with one doors time is one show: every name on that bill carries
the same `page` and `tickets`, so a name added to a bill takes the bill's
links, and an opener found on the venue's own page takes its headliner's
(`tests/show-links.test.mjs` fails otherwise, naming the show). Two doors
times in one room are two shows and may differ. When the
page and the tickets are the same page, the zoom shows one door. A cancelled
show keeps its page and drops the tickets door. The validator errors on
anything but `{ url, at, price?, checked? }` on `tickets` (`{ url, at }` on
`page`), a URL that is not `https`, an empty `at`, an `at` longer than 24
characters, `price` without `checked` or vice versa, a `price` that is not a
whole number 0–2000, a `checked` that is not a real date, and either field on
a festival set (an entry whose day is a grid day). Research for a new
festival never writes them: `api/festival-add.js` drops both from what the
model returns, because a page it read could steer it to a look-alike ticket
site or a stale price.

### Event fields — where a section goes (MODEL-V4 §6)

A SECTION is an `artists[].day` label that is not one of the grid's days:
Portola's AFTERS and FOLSOM, ACL's LATE NIGHTS. Its entries carry the room
and the night as data rather than as prose, and that is what places them.
Every section entry says where its section sits with **exactly one** of
`night` or `date`, plus `venue`.

| Field | What |
|---|---|
| `night` | `Mon`…`Sun` — the night it plays. The section renders inside that day, under the festival's own room, and the day tabs are the union of the grid days and these nights. Must equal the part of `stage` before ` · `. |
| `date` | `YYYY-MM-DD`, a real calendar date. The section takes a tab of its own after the days, one head per date (`TUE LATE NIGHTS  Sep 29`). Use it when a section runs longer than a week, where one weekday would mean two different nights — ACL Fest Nights runs Sep 29 to Oct 10, so "Fri" would be both Oct 2 and Oct 9. |
| `venue` | The room. The wall stacks the section's cards under it, in play order. Must equal the part of `stage` after ` · `, and wants an entry in `venues{}` so the card's place line opens a map. |

`night` and `date` are two different places on the screen, so an entry never
carries both, never neither, and one section's entries never disagree — the
validator errors on all three. The pre-2026-09-01 `stage: "Thu · Regency
Ballroom"` string answers both questions on its own and still does, so no
existing file has to be rewritten; `stage` also stays authoritative where it
is present, which makes `night`/`venue` a denormalization of it, and a
disagreement between them an ERROR.

A dated section carries its own range and its sub line in `dayMeta`, keyed
by the section's label:

```json
"dayMeta": { "Late nights": { "date": "Sep 29 – Oct 10", "sub": "around Austin" } }
```

A dated entry renders under its date, not under the section label, so one
artist playing two nights is two cards and one pick. Only the same name on
the same date is a duplicate.

### How a section reads — by venue or by time (v94, 2026-09-25)

A section's cards stack under the room they happen in (below). That is right
when a night is a handful of rooms, each with a run of acts: Portola's afters.
It is wrong when a night is many one-party rooms: Folsom weekend is 68
parties in 39 venues, and only two or three rooms host more than one party a
night. So a section can say, **once, in its own `dayMeta` entry**, that it
reads by time:

```json
"dayMeta": { "Folsom": { "date": "Sep 25-27", "layout": "by-time" } }
```

| `layout` | What the wall draws for each night of the section |
|---|---|
| `by-venue` (the default; leaving it off means this) | A stack of cards under each venue, in play order. |
| `by-time` | The night's cards in start order, wrapping across the one card column (two on a phone), under fixed bands: DAYTIME (before 5 PM), EVENING (5–9), 9 PM, 10 PM, LATE (11 PM to 2 AM), AFTER-HOURS (2 AM on), then TIME TBA for a card with no clock. Each card says its own place under its time: `9 PM – 3 AM` / `Public Works · Mission`. |

It is the section's choice, not each entry's: one declaration cannot
disagree with itself. The validator errors on a value that is not a layout,
on a grid day (that's a timetable), on a combined label like `Afters & Folsom`
(declare it on each part), on a label no entry plays under, and on a
festival with no grid (no sections). A by-time entry with neither `time` nor
`doors` gets a warning: it shows last, under TIME TBA.

What a by-time entry carries is what any section entry carries, plus one
optional field:

| Field | What |
|---|---|
| `area` | The part of town, `"SoMa"`, `"Castro"` (≤ 40 chars). The card says it after the venue, because no venue head sits above a by-time card. |

Keep `venue` short, the name a person would say ("Power Exchange"), with the
street address in `venues{}` as the map link. A party that starts after
midnight belongs to the night before, so its `night` is that night (3 AM
Sunday is Saturday's `"Sat"`, `"3 AM"`), and it shows under that night's
AFTER-HOURS. A printed end (`"9 PM - 3 AM"`) is when the card's now ring goes
out. Without one, the ring lasts an hour, or until the room's `close` when the
entry has one, and the card then reads `9:30 PM – ~2 AM` with `closeApprox`.
The rule below about a room with two shows needing a running order does not
apply here: two parties in one venue on one night are two parties, not a run.

**A venue-night is ONE ROOM, and its artists play IN SEQUENCE** (Kevin,
2026-09-01). The wall draws every room as a vertical run — stacked in the time
bands, each set its own tappable card, never side by side. So a room with two
or more shows needs to say who is on when; if it does not, the validator warns
(and names the shared start, because a time repeated on every act is a DOORS
time somebody transcribed into the set-time field). The run is recorded as
data, never guessed at render time (MODEL-V3 §5):

| Field | What |
|---|---|
| `time` | This set's start — the venue's, or our guess. |
| `approx` | `true` when that time is our guess, not the venue's. |
| `doors` / `close` | The room's window, each a single clock time (`"10 PM"`, never a range). |
| `closeApprox` | `true` when the CLOSE is our guess — `approx` scopes to `time` only, and the two are separate because a poster usually prints doors and not an end. |
| `order` | `{ seq, of, source, confirmed }` — position in the run (1…`of`), an `https` link to where the order came from, and whether the venue has posted it or it is still our read. |

The validator holds a run together: every set sharing a day + night + venue
must agree on `of`, `doors` and `close`, claim a distinct `seq`, sit inside
the window, and run in the same direction on the clock as in the numbering.
Never merge the sets into one card — artist separation is law, because a
combined card eats the crew's picks.

**Guessing the times and the order**, when the page prints neither:

- **A printed doors time goes in `doors`, never in `time`** — a show page
  prints doors, not a set, and a time in `time` reads as a set start. A room
  with one act may carry `doors`, a `close` and a guessed `time`, but no
  `order`.
- **The order follows the billing:** the billed headliner closes and the rest
  run in descending print. Record it as `order` with `confirmed: false` until
  the venue posts it.
- **The clocks are `node scripts/guess-run-times.mjs <id>`** — one rule, a
  dry-run diff, `--write` to record. A room is a venue on one `night`, or on
  one `date` in a dated section. For every room with an `order` — and every
  one-act room that already has a time — it lays the bill from `doors`
  against the close (the printed close; else one a listing printed for that
  night, `closeApprox` with its https `closeSource`; else the venue's close
  from `data/venues/index.json` — for that date, that weekday, or by default —
  which the event names by rule, never by URL) and marks each guess
  `approx: true`.
  How it lays the bill depends on the room: a club night runs back from the
  close, a concert (a hall or outdoor venue — the registry's `kind`, or its
  `shape`) runs forward from the first act and treats the close as a curfew,
  because a guess later than the show makes a friend miss it. Only a close
  the venue gave (printed, or its registry hours) is a curfew; with none, a
  concert's close is a window — the later of the kind's default and its
  closer's planned set — which keeps the ring on and schedules nobody. A set with a
  time and no `approx` is posted, never touched, and a fixed point the
  guesses around it respect — so re-run it whenever a room or the registry
  changes. A show with no `time` at all is fine — it is a card with no clock
  in its venue's stack.
