# NOW — festival-navigator

**last-updated: 2026-12-25 · mode: off-season, building 2027** (the 2026
season is over; Kevin said Go on the 2027 plan on Nov 29, item 9 under Open
with Kevin. The seasons, the iOS app and the upkeep are being built in
parallel, each on its own PR)

Where things stand, on one screen. Change stale lines in place; the story of
how we got here belongs in DEVLOG.md, and the long list in BACKLOG.md.

## Live on production

- **Live:** v138 from `main` (#157, checked 2026-12-25;
  `node ops/prod-smoke.mjs` says what the three hosts serve): the weekly
  list takes no new JamBase shows, and credits theirs (DEVLOG).
- **v139** (live once #159 is merged): Report, Hide and a word check on notes,
  and the iPhone app made ready for Apple (DEVLOG).
- **v137** (2026-12-24): closing a card never picks
  the artist, no signal is gray and not red, a reload lands on now, and a weak
  first open says so early (DEVLOG). There was no v135.
- **v136** (2026-12-24): the app stops asking for news while nobody can see
  it, and "Look it up anyway" goes straight to the preview (DEVLOG).
- **v134** (2026-12-24): a friend you add shows in Settings at once, and Reduce
  Motion stops the movement without slowing the crew's news (DEVLOG).
- **Held for Apple's review** of the iPhone app: any merge that changes
  `api/`, `vercel.json` or `data/`, #160 aside. Version 1.0 isn't submitted
  yet (2026-12-25; #159 comes first). Whether the hold covers the weekly show
  list too (item 9) once it is, nobody has said: ask Gabby.
- **v116** (PR #96, 2026-10-19): Portola and ACL are archived, so a
  newcomer lands on EDC Orlando and an old crew reads "this wall is the
  memory"; Settings opens at the top; and a phone whose saved copy cannot
  start asks its worker to repair it from the network, proved against the
  build's own stamp, before reloading. Rollback: Vercel
  dpl_DEi98ibDvwomqPvfSeo9tpzGfpue (v115 + the Oct 19 deps and data).
  The season's releases and reviews: the LEDGER,
  `claude-plans/2026-09-25-portola-live/LEDGER.md` (closed as history).
- **The same pass:** server functions on Node 24 with neon 1.2 (#93); a
  Dependabot cooldown and, on npm 11.10+, a 7-day wait for new
  resolutions (#89); EDC Orlando and Seismic by day (#92);
  Dependabot on Thursdays (#88); the docs and README (#94). No open
  license: Kevin declined MIT (#91 closed, #98).
- **Smoke check for a release:** `node ops/prod-smoke.mjs` (all three hosts,
  build and asset stamp).
- **Alerts:** PostHog → Slack for a new error and one that came back
  (`ops/posthog/`), plus one usage rule: 3+ phones red on sync in an hour.
  From v137 a server nobody can reach shows gray, so that rule won't count it.
- **Read it:** the pinned PostHog dashboard "Festival health" (2163278):
  errors and phones by build, opens, speed, sync, features, devices.

## Off-season: what still moves

- **Set-time drops.** When a festival posts its times, it is a data-only
  push under the standing OK (validator + freeze + tests):
  `docs/fest-update-runbook.md`. Gabby's lineup watch reads only the
  waiting rows' pages, so a set-times drop for a listed festival waits for
  a session that hears "the set times are out"; a phone left open
  picks the data up when it comes back to the app (v116).
- **ACL's weekend 2** ran on the Aug 27 posters; it was never re-read. It
  is history now.

## The iOS app

Built 2026-12-02: today's app as a Capacitor iOS app, in `native/`
(`native/README.md` says how it works; the stack decision is
`claude-plans/2026-09-29-native-apps-stack.md`). The web code ships inside
the app; a small script stands in for the service worker
(`native/shell.js`), and the server lets the app's one origin in
(`api/_lib/guard.mjs`). It builds on GitHub's macOS runners, never a Mac of
Kevin's: `native/ci/simulator.sh` runs it in the Simulator and takes its
picture, `native/ci/testflight.sh` sends a build to TestFlight (the two
workflows that run them: `native/README.md`).

- **On the way to the App Store** (2026-12-18), so friends install it like
  any app, no TestFlight: "Festival Navigator", `com.kevinhg.festival`,
  iPhone only. The listing, its screenshots and the reviewer notes are
  `native/store/`; `/privacy` and `/support` are the site's pages for it.
  A TestFlight run (by hand: Actions, iOS TestFlight; Gabby's rails leave
  that press to Kevin) builds, uploads, sends the listing and puts the
  build on the version Apple reviews, signed with the team's API key (repo
  secrets `ASC_*`). Then only Kevin, typed once in App Store Connect: the
  App Privacy answers (from `listing.json`) and the reviewer's contact;
  then Submit for Review, which publishes the app. While a version is with
  Apple, a run leaves the listing alone and the build goes to TestFlight.
  Signing works since 2026-12-20 (archive signed ad hoc, Apple's cloud
  signs at export, `native/ci/testflight.sh`). Build 1.129 (4) is in
  TestFlight, and its screens run under the clock (Kevin hit it on the
  first page he opened, 2026-12-21); v130 fixes that, so the build Apple reviews is
  1.130 (5), looked at on a phone first.
- **Crew links open the app** (built 2026-12-13, Universal Links): a
  friend's link opens the app and joins there, and your own me link opens
  it as you (Kevin's yes, 2026-12-18). Proven only once a
  TestFlight build is on a phone (`native/README.md`, "Crew links").
- **Set alerts** (built 2026-12-18, v128): Settings › Alerts before your
  sets, Off · Musts · All my picks, 15 minutes before each start, on the
  phone alone (`js/v3/alerts.js`). Proven only once a TestFlight build is
  on a phone: the Simulator run builds it, nothing there fires an alert.
- **Ready for Apple** (v139, #159): Report, Hide and a word check on notes,
  festivals' own lineups only in the app, and a monthly tip in Settings. Seen
  in the Simulator on 2026-12-25, not yet on a phone: next is a TestFlight run
  from `main`. Before Submit: Report's server half (#160) live, and the tip's
  amounts in App Store Connect (its row stays hidden until then).
- **Not in the app yet**, each a part of its own, in this order: updates
  without a new build, Spotify sign-in, the person token in the Keychain,
  and the widget he is "not convinced about" (2026-09-29).

## Open with Kevin

Each has a default; "3: yes" is enough.

1. **Staging is paused** (2026-10-28, Kevin's ask): stage.fest.kevinhg.com
   answers 503 and its Vercel project skips every build (Ignored Build
   Step `exit 0`). `npm run dev` does its job now. Both undo from
   vercel.com/kevinhg/festival-navigator-staging/settings.
2. **Two List-view calls from Oct 4, never recorded** (his ring note and
   Pen checklist): "Default to list", and "in the List, highlighting should
   still just highlight" plus an always-reachable Picks view, which would
   reverse v104's rule that the List filters by highlight. Default: keep
   Board as the default and the List filter as shipped until he says.
3. **Crew codes** (find your crew, slice 3): a code he types or a shuffled
   three-word combo; the word list went to him Oct 3. Default: build the
   three-word combo once he OKs the list. Slice 2 (a home-screen row in
   Settings) waits on his test: Share → Add to Home Screen, open the icon:
   the board, or an empty start page?
   (`claude-plans/2026-10-02-find-your-crew.md`, Part A question 3).
4. **Product calls offered in September, no answer yet** (LEDGER 22–24;
   pinned notes is answered, item 11): a second import door in the just-joined welcome (default: yes); How it works
   without "White stroke = you" (default: keep it dropped); a tap on a
   grown card in Our picks (default: leave as is).
5. **v116 on his iPhone**, the first real phone on it: opening it lands on
   the app (no Try again screen); Settings opens at the top; Settings →
   Diagnostics says v116 from the worker; and v115's unconfirmed checks
   (Camera scans the Invite QR; long-press Save keeps the card; Pick for a
   friend → add a name). Default: whenever convenient.
6. **Housekeeping (Kevin: yes, 2026-10-19).** Done: no open license (#91
   closed, `UNLICENSED`), GitHub Pages off, branch auto-delete on, the
   `browser` job required beside `checks`, email addresses redacted on the
   kept `seasons/kickoff` and `live/plan-share` branches, and 91 merged and
   throwaway branches deleted (six kept as `archive/*` tags; left: main,
   `seasons/*`, `live/plan-share`, the open Dependabot branch). Neon,
   2026-10-28 (backup `backup-2026-10-28-pre-cleanup` first, plan reviewed
   by Codex): 39 single-member test crews and 54 orphaned test persons
   deleted, the 39 surviving crews byte-identical, 4 older backup branches
   deleted. Still for Kevin's hand: the `hg-vibe-code-test-festival-nav`
   Vercel project in the codercom team (his login; it deploys every push),
   and the 2026-08-27 and 2026-09-23 backup branches (auto mode refused
   those two deletes): console.neon.tech, project floral-meadow-70237530.
7. **Dependabot #106** (four minor and patch bumps) is red on `checks`,
   so the required checks keep it from merging. #105 took pglite and
   Playwright by hand and held jsdom back: its bump fails "the show menu's
   rows are real buttons, and still options in the listbox".
8. **Ray's fork (raypp2)**: before any of his code comes over, say in one
   line that the repo is all rights reserved since Oct 19 (#98); he forked
   under MIT.
9. **The 2027 season** (2026-11-29): his Go, on the look page's six picks
   ("Didn't change any of your picks"), plus theatre. v120 (PR #108,
   merged 2026-12-02) put the Austin seasons live, Fall '26 to Fall '27.
   v123 makes the festival list data, not a build: `node
   scripts/add-festival.mjs` adds one as a data push (no restamp, no reload
   strip), a festival whose lineup isn't out sits as a waiting row (dates,
   `expectLineup`, `watchUrl`), and the 2027 festivals are in.
   Dallas–Fort Worth is v121, #110 (the feed on a city config); its first
   five seasons came with the Dec 25 list, #162. Do512 closed its pages and
   refuses AI readers, so since 2026-12-24 it isn't read; the shows only it
   listed stay until their date. The public list takes no new JamBase show either (v138,
   its terms: `scripts/season-cities.mjs`, `sources`), so Austin and DFW
   grow from Ticketmaster alone until JamBase says yes. On the Air,
   `gabby-fest-upkeep` (Gabby's repo) runs the lineup watch three times a
   day and the season feed on Thursdays; each week's show-list PR merges by
   itself through the gate's data lane (since 2026-12-13; #119 first). The
   plan: `claude-plans/2026-11-29-season-2027/PLAN.md`.
10. **Add yours** (2026-12-16): people add a missing festival, and later a
   city in the voting guide, one way for both apps
   (`claude-plans/2026-12-16-add-yours/README.md`). His Go on 2026-12-16,
   on the page's picks. v125 builds the app's part (the tick, "Already
   here", limits in the database); its two new tables were approved
   2026-12-16, and `db/schema.sql` is applied to the live database right
   after the merge (until then shares are dropped and the limits live in
   memory only). v126 is the desk's half (`scripts/festival-asks.mjs`,
   three shared copies per crew a month). Gemini is capped in dollars
   (2026-12-17, `api/_lib/gemini-spend.mjs`): one Slack heads-up past $20
   a month, everything paid off at $50 until the 1st, the desk's second
   looks off past $20; read the month with
   `node scripts/gemini-spend.mjs`. Next: the step in Gabby's
   `gabby-fest-upkeep` that runs the desk, once the Air has a database
   address.

11. **Photos, files, links and pins in notes** (2026-12-18, his Go with
   changes the same day): v129, on `gabby/fest-pins-photos`. Pins show at
   the top of the wall and stay in the thread; files are kept private, in
   their own store on his Vercel plan. The merge is his Approve, because
   the app starts keeping people's photos. The plan and the contract:
   `claude-plans/2026-12-18-pins-photos.md`.

## Next, when there is time

1. `BACKLOG.md`, real fixes first: the crew playlist kept as keyed rows, not
   an array.
2. Add a show (`claude-plans/2026-09-02-add-a-show.md`) and the merged wall
   for two crews at one festival.

## Where the rest lives

- Rules: AGENTS.md. History: DEVLOG.md (search it; do not read it whole).
  The long list: BACKLOG.md. Specs and plans: `claude-plans/README.md`.
  Forking: `docs/fork-setup.md`.
- Backups: dated Neon branches (`backup-2026-09-23-prefest`,
  `backup-2026-09-26-pre-v101` and later ones), JSON exports outside the
  repo.
- NOW before 2026-09-16:
  `claude-plans/archive/2026/now-history-2026-07-07-to-2026-09-02.md`.
