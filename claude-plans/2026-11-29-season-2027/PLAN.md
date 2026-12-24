# The 2027 season: cities, festivals, and upkeep that costs almost nothing (2026-11-29)

**Status: building.** Kevin, 2026-11-29, answering the look page in his
Gabby thread: "Good stuff! Didn't change any of your picks but left some
notes thanks much. We're doing theatre shows too yeah?" So the six picks
stand as set, theatre is added, and his notes on the page are still to be
read (they couldn't be opened from the building session's login). Step 1 (the seasons onto main, theatre included) is
PR #108; steps 2 and 3 below are next, and step 1's own leftovers are listed
under it.

Kevin, 2026-11-29 (voice clip): get 2027 mapped, or at least the first six
months, for Austin and Dallas, including the festivals he plans to do, so
his Spotify sync can point him at shows early enough for good tickets. Build
Electric Forest 2027 if its lineup is out, else watch for it. Keep it
current cheaply, the way the voting guide does. List the festivals worth a
look with when each lineup drops, and how many of each lineup's artists he
listens to. "Do more rather than less to really stress test the build": if
adding a festival isn't cheap, making it cheap is part of the job.

## Where the earlier work landed

- **Austin seasons were built Sep 24–25 and never merged.** Branch
  `origin/seasons/austin-v0` (head c852b4b): `scripts/season-feed.mjs` (Do512
  + JamBase + Ticketmaster into one festival-shaped file per season),
  `kind: "season"` rendering (month tabs cut into weeks, a Yours row from
  Spotify, a location filter, previous/next season), `scripts/season-alert.mjs`
  (a Slack digest), the validator and freeze rules, and browser contracts.
  The plan, UX rules and view notes are in
  `claude-plans/2026-09-25-season-v0/` on that branch; the sources study
  (`STUDY.md`, graded against 17 venue calendars) is in
  `claude-plans/2026-09-24-city-seasons/` on `origin/seasons/kickoff`.
- **Why it isn't live:** Kevin's go was for Mon Sep 28, after Portola. The
  one-shot merge job never ran, the Portola/ACL release train (v89–v119)
  took over, and the branch is now 763 commits behind main (merge base
  ed4826b, v89). Production is healthy: v119 on all three hosts,
  2026-11-29.
- **The branch still works.** Its view was rendered on 2026-11-29 at 390 px
  with a fresh Do512-only feed (271 shows, run into a scratch folder through
  `SEASON_OUT_DIR`) and stubbed `/api`: Winter '27, "updated today", a Yours
  row of real matches.

## How far ahead the calendars reach (2026-11-29)

Main rooms, music only, shows listed per month:

| | Dec | Jan | Feb | Mar | Apr | May | Jun | Jul–Dec |
|---|---|---|---|---|---|---|---|---|
| Austin (16 rooms, Do512) | 96 | 25 | 46 | 36 | 38 | 22 | 11 | 8 |
| DFW (22 rooms, Do214) | 136 | 77 | 76 | 72 | 48 | 27 | 5 | 6 |

Furthest dates match Ticketmaster at big rooms (Moody Center 2027-09-26,
American Airlines Center 2027-07-21), so the edge is what venues have
announced, not aggregator lag. Austin's January is understated: Do512 lists
nightly residencies (Continental Club, Antone's) only a few weeks out.
**Recommendation:** map Jan–Jun 2027 now; a weekly refresh fills summer and
fall as tours announce.

## Sources

- **Austin:** JamBase API + Ticketmaster Discovery API. Do512 was the third
  until 2026-12-24: its pages closed and its robots.txt refuses AI readers
  (seen 2026-12-22), so it is not read again without DoStuff's OK. The shows
  only it listed stay in the files until their date.
- **Dallas–Fort Worth:** Do214 is a SvelteKit site with no `.json` venue
  route; `do214.com/venues/<slug>/__data.json?page=N` works (devalue-encoded,
  10 a page, unofficial). **Its robots.txt disallows GPTBot and ClaudeBot and
  sets `ai-train=no`**, so whether to read it is one of Kevin's calls (pick:
  not without DoStuff's OK; JamBase + Ticketmaster instead, and a note to
  DoStuff for Kevin to send).
  Electronic rooms on Do214: Silo, It'll Do, Ctrl Room, Ductwork, AM/FM;
  Sounders and the Green Elephant were only on Edmtrain. With Do214 and
  Edmtrain both out, check the first keyed run's room list for these small
  clubs. Stereo Live Dallas lists nothing anywhere (dormant?). Dickies
  Arena isn't on Do214.
- **Not Edmtrain** (read 2026-12-02): its API terms forbid combining its
  events with other sources in a discovery service, showing them more than
  24 hours old, and storing past events, which is everything the feed does.
- **Never:** Resident Advisor (robots.txt refuses Claude).

## Upkeep: three loops, AI only on a change

The voting guide's pattern (its `results-worker/`): plain fetchers on a
schedule, no model in the loop, alerts as posts.

1. **City refresh, weekly:** the feed for each city, opening a data-only PR
   the desk merges under the standing data OK. Precondition: a data change
   must not be a release (below). Data-only is literal (2026-12-02): the
   gate's data lane takes a PR whose files all sit under `.gabby/data-folders`
   (`data/festivals`, `data/seasons`), so the feed leaves the freeze in
   `tests/fixtures/` alone except the week a season is born, and refuses
   itself any run that drops a name its files held. The week a season is
   born, the feed also draws its link-preview picture (`assets/og/<id>.jpg`,
   2026-12-08), so the season's shared link has its own card from day one
   rather than the default; that PR is reviewed and waits for Kevin's tap
   anyway, for the freeze. `tests/season-preview.test.mjs` runs the feed end
   to end to hold it.
2. **Your-artist alert, same run:** a new show by an artist in Kevin's
   Spotify (top, followed, or 3+ liked songs) posts once to Slack with Tix /
   Info / Add to calendar (the September digest's design).
3. **Lineup watch, daily:** fetch each festival's `watchUrl` and compare; on a
   change, post, and a worker builds the festival through the add path below.

Runs on the Air as a Gabby scheduled job (pick), posting to #gaberts (pick).

## What adding a festival costs, and the change

Today a shared festival is a release: file, validator, freeze, `sw-stamp`
(because `data/festivals/index.json` is in `APP_CORE` and `ASSET_STAMP`
hashes it), tests, PR, review, merge, and a reload strip on every phone.
The crew-scoped add in Settings (`api/festival-add.js`, Gemini research) is
already cheap but private to one crew.

The build:
1. **Take `data/festivals/index.json` out of `APP_CORE`/`ASSET_STAMP`.** It is
   already served network-first (`isFestivalData` in `service-worker.js`);
   the offline answer stays the persistent cache. Then a data PR needs no
   restamp and no new build.
2. **`scripts/add-festival.mjs <name>`:** reuse `researchPrompt` from
   `api/_lib/festival-research.mjs`, write the file, freeze, validate, open a
   data PR.
3. **Waiting rows:** a festival in the index with dates, `expectLineup` and
   `watchUrl` but no artists (Tomorrowland Winter 2027 already sits like
   this). The lineup watch reads `watchUrl` from the index, one source for
   both.

## The festival list (2026-11-29)

Lineup already out for 2027: Primavera Sound (Jun 2–6, out Oct 6), Coachella
(Apr 9–11/16–18, Nov 11), Mad Cool (Jul 7–10), Tomorrowland Winter (Mar
20–27), Ubbi Dubbi (Apr 23–24, moved to Fort Worth, Nov 3), Sips & Sounds
(Austin, Mar 5–6, Nov 17), Forbidden Kingdom. Partly out: Glastonbury (Jun
23–27, 64 names; tickets sold out in Oct), Lightning in a Bottle (68), BBK
Live (45), SXSW (first 100), Sónar (30).

Expected drops: Electric Forest (Jun 24–27) Tue Dec 8 (Dec 5 2023, Dec 3
2024, ~Dec 8 2025); Movement mid-Dec; ILLfest Dec–Feb; JAMBALOO Dec;
Beyond Wonderland Gorge ~Jan 19; Tomorrowland Belgium late Jan (presale Feb
6); EDC Las Vegas early-mid Feb; Outside Lands and Lollapalooza March; ACL
early May (dates/presale early Dec); Lost Lands late May (dates ~Jan);
Seismic 10 (Nov 12–14, presale 2026-11-30) late May–June; Levitation ~May;
Lights All Night 2027 ~July; Holiday Hootenanny mid-July.

Not in 2027: Bonnaroo (the Farm's recovery year), Okeechobee, Breakaway in
Texas, Wicked Oaks (no 2026 either); Seismic Spring (May, Concourse) had a
2026 cancellation listed and nothing for 2027. Long dead: Euphoria, Float
Fest, Sound on Sound, Fun Fun Fun, Day for Night, Kaaboo Texas.

The per-festival research (lineups, drop history, watch URLs) and the
Spotify match were scratch work for the look page; the build re-pulls what
it needs, since lineups move.

## After his Go: the PRs

1. **Seasons onto main: done in PR #108** (2026-11-29): `seasons/austin-v0`
   merged onto main, theatre added, the Do512 feed run through Fall '27.
   The feed takes a city since 2026-12-02 (`scripts/season-cities.mjs`:
   Austin, and DFW on JamBase + Ticketmaster; `--city <id>`), and each city
   leads its own two seasons in the lists. Still open from this step: take
   the index out of the app shell, and the keyed run (JamBase, Ticketmaster),
   which goes with the scheduled job and is what writes DFW's first seasons.
2. **Festivals:** `add-festival`, waiting rows, and the festivals Kevin
   picks (default: every 2027 lineup that's out, plus waiting rows for the
   rest).
3. **The scheduled job** (in Gabby's repo, its own PR): weekly feed, alert,
   daily lineup watch, posting to the channel he picks.
