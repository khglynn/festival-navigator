# Add yours: people add a festival or a city, both apps one way (2026-12-16)

*A look before building, for Kevin's Go. Worker `20261216-133837-festival-shows-merge` (Gabby's ledger
lines `2026-12-13-festival-weekly-show`, part 2, and `2026-12-13-fest-add-mine`). Nothing in either app
changes until he says Go. The page: see "The page" below; its source is `page-spec.json` beside this
file.*

## His words

- 2026-12-13, on a call: "Users should add festivals or cities themselves, Gemini grabs the details,
  kept up to date; same in the voting app; share rails."
- 2026-12-13, the "Live, fast apps" page (Gabby's repo, `claude-plans/2026-12-13-live-rails/`): his Go on
  row 3, "Shared, festival first, voting guide stricter", and on row 6, "No window" (no election-time hold
  on the voting guide).

## What each app has today

- **Festival app:** Settings → Add a festival researches a name with Gemini and Google Search
  (`api/festival-add.js`, `api/_lib/festival-research.mjs`), checks it with the app's own validator, shows
  a preview, and on "Looks right" saves it for that crew only (`custom_festivals`, keyed by crew token).
  Limits are per server instance and per IP, in memory (`api/_lib/guard.mjs` `rateLimited`: 5 researches
  and 20 saves an hour), so they reset whenever an instance starts. For everyone, a festival is added by
  hand on the Air with `scripts/add-festival.mjs` (the same research prompt), and Gabby's lineup watch
  (`gabby-fest-upkeep`, three times a day) reads each waiting row's `watchUrl`; a big change puts a work
  line on her list, which costs a session.
- **Voting guide:** no server code and no model calls in the app. "Request a city" posts to a Google Form
  on Kevin's personal Google account; cities are researched by hand in the workbench and land as reviewed PRs. "Add a
  source" is the one live path: a request code, a status the form's script answers, and the asker sees the
  source on their ballot from the branch's Vercel preview before it merges (`src/model/adds.ts`). A city
  is four or five linked files (`data/places`, `data/contests`, `data/measures`, `data/endorsers-*`,
  `data/endorsements-*`) plus ZIP routing, checked by `scripts/check-data.mjs`; the 2026-11-03 election is
  written into that check and the results code.

## The plan

One path for both apps, six steps. Each app keeps its own form, research prompt, validator and data
files; what's shared is the path and the desk that runs its careful half.

1. **Ask**, in the app. Festival: the Settings add as now. City: "Request a city" becomes "Add my city"
   with a request code and a status, the way Add a source already works.
2. **Research:** Gemini with Google Search fills the app's own shape. Festival: on the app's server, about
   20 seconds, as now. City: on the desk (step 5), since a city is several files.
3. **Check:** the app's own validator, the same one hand-made data passes. A fail is "couldn't find that
   one", never a half entry. Research never writes ticket links or prices (true today).
4. **The asker sees it now.** Festival: on their crew's list (today). City: on their ballot from the
   branch preview, marked "Draft, being checked" (Add a source's banner).
5. **Everyone, through the desk.** One job of Gabby's on the Air (`gabby-add-desk`, beside
   `gabby-fest-upkeep`) takes the asks that want sharing, reads each again with a stronger Gemini against
   the official page it cites, runs the app's own add script and validator, and opens a data PR. The merge
   gate merges it by itself (since gabby#936): the festival file and index row are data; the pick-key
   freeze and the link picture take the review and picture lanes. One line in #gaberts per add, so Kevin
   sees what went public. Who asked is never in the PR or the app.
6. **Kept current.** Festival: its row's `watchUrl` joins the lineup watch, and when the page changes the
   desk runs the research again itself (names only added, and the first set times when printed) instead
   of waiting for a Gabby session. Two limits the build has to settle: the watch reads only waiting rows
   today, so a festival whose lineup is out needs its page to stay watched for the set times; and
   `scripts/add-festival.mjs` refuses a festival that already has set times (`mergeInto`), so a re-timing
   stays a set-times drop under `docs/fest-update-runbook.md` and its two-readings bar. City: read again
   when its county posts the sample ballot, and again before election day.

## Keeping junk out (the picks)

- **Who asks:** a crew (festival) or a device with a request code (city). Three lookups per crew a day,
  kept in the database (not one server's memory).
- **What it costs is capped in dollars**, replacing the call counts first planned here. Kevin's voice
  note, 2026-12-17: "I think we need to think in dollar amounts ... notify me if Festival Navigator has
  spent more than $20 and cap it at, I don't know, $50 a month." Every Gemini call is priced from its
  own token counts and added to the month
  (`api/_lib/gemini-spend.mjs`). Kevin hears once past $20; at $50 lookups are off until the 1st, and
  he hears that too. The desk's second looks stopping at $20, so crews keep the rest, is the
  build's pick (PR #129), not his words.
- **Bot check:** caps only at launch; Cloudflare Turnstile added the day junk shows up (the pick; row 2 on his page).
- **What reaches everyone:** an official page found (the festival's own site, never a ticket reseller),
  dates inside the next 18 months, not already listed (a near match opens the one that's there), the
  second read agrees on name, dates and place, a word filter on the name, and the gate's review of the PR.
  A crew can still keep anything that passes the validator for itself.
- **Who asked is never shared:** the "for everyone" copy is written without the crew or the person's name.
- **Pulling one:** archived by a one-line data change (as Portola and ACL were), through the same gate.

## The voting guide, stricter

Voting facts only from the official election office and each group's own endorsement page; every line
the second read can't find on its cited page stays marked unchecked and out of the shared copy; ZIP and
district routing only from the county's own lookup, and a city whose routing the desk can't settle waits
for a person rather than guessing (a wrong one puts a voter on the wrong ballot). No election-time hold
(his answer on 12-13). It waits on the guide learning its next election: today the 2026-11-03 election is
written into its checks and results code, so a city added now has nothing to show.

## What his Go starts

**His Go: 2026-12-16, evening, on the page's picks** (row 1: shared for everyone, with an untick; row 2:
the bot check later).

1. **Festival, first PR (built):** "Add it for everyone" ticked on the add's preview
   (`js/v3/settings.js`); "Already here" on the typed name before a lookup is spent and on what the lookup
   found (`js/festival-match.mjs`); the limits counted in the database and the copy for everyone
   (`api/_lib/add-asks.mjs`, its SQL run by `tests/add-asks.test.mjs`); the two tables in `db/schema.sql`.
   The PR that adds them still asks him at the merge gate, since it changes a production database outside
   his health apps. Until `db/schema.sql` is applied to the live database the add runs as before (the
   in-memory limit, nothing shared), never failing; applying it is Gabby's step right after the merge.
   A copy that shadows a listed festival (kept as `<id>-crew` after "Show what it found") is never sent
   for everyone.
2. **The desk, in two halves.**
   - **This repo (built; v126, the PR after #127):**
     `scripts/festival-asks.mjs check` does the look itself: the second lookup, the checks, add-festival
     under the crew's id and spelling, refusals with reasons, tries, the spend report, pruning;
     `settle <id> published <PR link>`. It reads the database directly with `DATABASE_URL` rather than
     through a new endpoint with a new key (one less thing exposed on the public app). The second look
     asks `gemini-4-neon` (or `DESK_GEMINI_MODEL`; a key that can't reach it falls back to the app's
     model), each call metered in dollars with the app's (`api/_lib/gemini-spend.mjs`), and the desk
     stops once the month passes $20; a crew sends at most three festivals for everyone a month (the
     #127 review's finding 4), so one crew can't fill the desk's month. A festival it can't find is
     refused at once; Gemini, the network or the database failing, or the desk's $20 spent, ends the run
     with nothing counted against the festival (`stopped` in the report: `'spend'`, or the failure);
     before `db/schema.sql` is applied it does nothing (`missing: true`).
   - **Gabby's repo (next):** a step in `gabby-fest-upkeep`, after the lineup watch, in the feed's own
     checkout: skip while a `gabby/festival-asks-` PR is open; run `check` with `DATABASE_URL` and
     `GEMINI_API_KEY` in its environment; commit whatever it added as one data PR (`Festivals added for
     everyone, <day>`), open it with gabby-pr-create and start its merge with gabby-pr-merge, as `ship()`
     does for the feed; `settle` each as published with the PR's link; one line in #gaberts per add and
     per refusal, and one when the report's `shares.full` says today's 30 copies are taken, or
     `stopped` is `'spend'`, that it hasn't told today. The report's `spend` is the month in one line
     (Kevin's $20 heads-up itself goes from the app, through its Slack hook). Its keys: the
     database's address in the Air's Keychain (a read-and-settle role limited to the two tables is the
     right shape; creating it and saving it are Kevin's steps), and the Gemini key gabby-gemini already
     reads (its calls counted in her spend like gabby-gemini's). At most three looks a run, and no
     more once the month passes $20 whatever the runs. The role needs to read and write `festival_asks`
     and `ask_counts` (the desk meters its spend there and prunes old counts), and nothing else.
   - **Then:** the lineup watch looks a festival up again itself when its page changes (step 6).
3. **Voting guide, after its next-election groundwork:** "Add my city" on the same desk.

## The page

https://claude.ai/artifact/D3XaTdqVJE3AojPn33RSPz (owned by Kevin's work Claude account). Built with hg-artifacts'
`review_page.py` from `page-spec.json`, `path.html` and `phones.html` beside this file; his answers are the
`answers` doc in its `decisions` collection, counted when `sent` is true and the fingerprint is
`db2ab02bcf4c`. His two rows: 1, does a crew's add go to everyone by default (pick: yes, with an untick);
2, Cloudflare's bot check now or the day junk shows up (pick: later).
