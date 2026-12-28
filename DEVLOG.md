# DEVLOG — festival-navigator

Newest first. One entry per meaningful unit of work.

## 2026-12-28 — v141: where to go next, with the phone locked

- **Why.** Kevin wasn't sure about a widget in September. The case he said yes
  to: it's loud, you have one hand, and this moves to your next set by itself
  with no signal. "Build it. Dynamic Island too".
- **What.** A Home Screen widget, wide and small, two on the lock screen, and a
  card there and in the Dynamic Island. How it works: `native/README.md`,
  "Widgets and the card".
- **The page thinks and the Swift draws**, because only the page's half can be
  tested off a Mac, and because the wall already knows what a set is.
  `alerts.js` lends its list of sets, so an alert and a widget can't disagree.
- **Friends are on it as he drew them**: letters and "are going too" on the wide
  widget, letters on the card, and every set in its own aura from the wall. A
  first build left them out, on a wrong brief. Never a name, and nobody he has
  hidden.
- **Where the drawings changed.** The island counts in seconds, 22:41, because
  iOS moves a clock by itself and not the word "min".
- **Not proven yet.** Written on a machine with no Xcode: the timing is tested,
  the look isn't, until the Simulator run and then a phone.

## 2026-12-28 — A sample crew, for somebody who just walked in (v140)

- **Why.** Kevin's own site is about to send people here, and what they found
  was an empty first page: a crew is reachable only by its link. Gabby's call,
  not Kevin's words.
- **What it is.** `/?sample`, and a row on the first page while a phone has no
  crews. Five invented friends (the names the design rigs already used) and
  "You" at Portola 2026, on its Saturday at 7:42 PM: sets on, a now line, and
  people who want different things. The visitor is already in it, so the first
  tap picks; nobody types a name.
- **How.** The app isn't told. `js/sample.js` runs before any module and swaps
  what the page stands on: storage for memory, `/api/` for a few lines that
  merge like the server (`js/sample-crew.js`), the clock for that night's. All
  of it or none: a browser that refuses one swap gets the ordinary app. The
  other way, a real crew anybody could open, was a public token to a row in the
  live database, for strangers to write in.
- **What had to be kept away from it.** The photos waiting to go
  (`js/v3/outbox.js`): a pretend server refusing a friend's real queued photo
  would have lost it, so the sample has no IndexedDB. And this tab's
  `fn_pending_absorb`, for the same reason. Usage isn't counted there; crash
  reports still are sent.
- **Left out.** Folsom, which shares Portola's weekend. Settings, invites,
  photos and Report: nothing in a pretend crew for them to do. The iPhone app's
  first page has no row for it: not tried on a phone.
- **What its review caught.** A page at a new address meets the build before
  it: v139's cached app, opened on `/?sample`, rewrote the address to a crew
  link nobody can open, and the reload into v140 said so. index.html reads that
  link as the sample's address, and `release-upgrade.test.mjs` now walks the
  sample over the live build. And a page that is a stand-in has to leave by a
  real load with no history entry of its own: with one, Back showed an ordinary
  first page at the sample's address.
- `shiftDate` moved from the tests to `js/shift-date.mjs`, one copy for both.

## 2026-12-26 — The iPhone app's icon is the timetable, at night

- **Why.** Kevin, of the five apps' icons: "they all need better icons", and
  then "Lift is the best because it's creative and unique. Festival nav needs
  one too." He was shown three made from the app's own screens and picked "Now
  playing": three stages, each set lit by who is going, the NOW line across.
- **How it is drawn** (`appIconSvg` in `scripts/brand-assets.mjs`). With the
  app's own colors, glow anchors and levels, so it is a wall in miniature and
  not a picture of one. The build still draws it; nothing is checked in.
- **Dark and tinted.** A phone's Home Screen can be either, and iOS makes up
  what an app leaves out. Dark is a shade down; tinted is a grey picture that
  iOS colors.
- **What stays as it was.** The site's tab, its web icons and every link
  preview keep the square mark: a preview with the timetable on it would be a
  new design, and he hasn't seen one.
- **How we know it is in the app.** The Mac check (`native/ci/simulator.sh`)
  reads the three back out of the built app and keeps the one a phone shows.

## 2026-12-26 — The season feed knows a comedian by the act, not the listing

- **Why.** The Dec 25 list (#162) let in some 17 stand-ups (Jimmy Carr, Taylor
  Tomlinson, Carrot Top) and "the Mobile Only 26", a seller's test. The lists
  are music and theatre.
- **How they got past.** Every stand-up came from Ticketmaster's theatre search,
  on listings it passes on for rooms another seller sells (ids starting with
  Z). The feed read the listing's genre, and on those it never says comedy.
- **The fix** (`scripts/season-feed.mjs`, `keptOut`). It asks what the act is
  filed under, for a theatre listing named after that act. Any sign of a staged
  work or a band (musical, opera, ballet, dance, classical, music) keeps it. A
  comic opera or play filed "Opera / Comedy" was dropped until now, and no
  longer is. A sale that opened four to ten years before the night is a test.
- **What is listed stays** (`sortListings`). Without that, a rule that starts
  refusing a show marks it `unlisted`, and the wall hides it with its picks.
  The Dec 25 lists served back with every theatre act filed as comedy, once as
  they were and once under new listing numbers: no music or theatre show went.
- **Not proven yet.** Ticketmaster's replies aren't kept and the key is the
  Air's, so nobody has seen what it files these acts under. `--dry` now prints
  every listing kept off, every listed one the rules would refuse, and what
  each is filed under: read that before the first real run, Dec 31.

## 2026-12-24 — v139: the iPhone app, ready for Apple

- **Why.** Kevin wants his apps up with a monthly tip and no obvious refusal.
  What Apple would have refused: notes with no report, block or filter
  (guideline 1.2), other companies' show lists (5.2.2), and a schedule photo
  sent to an AI nobody named (5.1.2(i)).
- **Notes**: Report, Hide and a word check, on the website too, because the
  notes are shared. Neither is counted in usage, because every event there
  carries a name.
- **The app leaves out** the city seasons, and every night around a festival
  that came off another company's listing: ACL's late nights, Portola's Afters
  and Folsom. A saved or linked season opens the crew's own festival there and
  says so. The website keeps them all, and season links stay in the browser.
- **Caught by the independent review:** a crew with nothing but a season would
  have had the catalog's default festival written into it, for everyone. It
  gets a stand-in for that open now, saved nowhere.
- **The tip**: the shared kit's files, unchanged, on Capacitor
  (`native/README.md`, "The monthly tip").
- **Caught by the edge check:** the bundled list names a season by id alone,
  and a page that didn't know it was the app fell over on the missing name.
  That list is now read the same way wherever it is opened.
- **Caught by the merge gate (Dec 27):** a slow press in the Report panel did
  nothing on a note that shows Pin, because the row took it for the hold that
  brings up a note's words. The panel's own buttons are let through now.
- **Nothing in `api/`, `vercel.json` or `data/`** moved. The server half of
  Report is #160: until it is live a report is an email, already written, that
  the person sends, and Privacy and Support say so.

## 2026-12-24 — v138: the public list takes no new JamBase shows, and credits the ones it has

- **Why.** JamBase's free plan is for "hobbyist sites with no revenue model"
  and bars handing its data on; this site has a coffee link and its files are
  public. The next weekly run would have added several hundred of their shows.
  Kevin, asked whether to pause it until they answer: "fork it and other stuff
  like it so I can keep using those features".
- **The feed.** `sources` in `scripts/season-cities.mjs` is Ticketmaster for
  both cities. JamBase's reader stays, for a run that asks by name
  (`--with-jambase`), which is how a private copy keeps it. A yes from JamBase
  is one word back in each city's list.
- **Nothing listed goes.** A JamBase show already in a file is carried like
  Do512's (`heldShows`): byte for byte until its night. On Dec 17's listings
  Ticketmaster alone makes 360 upcoming Austin shows, over the range check's 300.
- **The credit.** "Concert data by JamBase" closes a season's wall, and a search
  of it, whenever a show on it is theirs. Today that is Austin Fall '26 alone:
  the 23 ahead of us that JamBase listed were marked unlisted by the Dec 10 run,
  which read only Do512, so they are on no wall. A show's links are `nofollow`,
  the other half of their rule.

## 2026-12-24 — v137: the things a crew would trip on in a field

- **The number.** It waited on Kevin as v134 and v135 while others went out;
  no v135 was ever released.
- **Why.** Kevin asked for the app to be "something a stranger could be sent
  to tomorrow". Walked on the safe copy: thumb and keyboard, full and empty
  fests, a crew of one and of nine, dead and weak signal, big text, sideways.
- **Fixed, each seen first on the safe copy:**
  1. The card's ✕ lay under its + on a set with no time yet (six 2027 fests),
     so closing a card picked the artist.
  2. No signal is said as no signal: gray and a ring, never the red of a
     refused save (`sync.js` NoAnswerError; the worker marks its stand-in 503
     `X-FN-No-Signal`). The dot also has a shape per state: full, ring, square.
     The "red on sync" alert no longer counts a server nobody could reach.
  3. Pull to reload at the festival lands on now again (`maybeOpenOnDay`).
  4. The first open on weak signal showed nothing until the wall: 7.4 seconds
     at 400 kbps. It says "Loading your festivals…" at 4.4 now, and the wall is
     up at 6.4, because the picture maker waits until Day image wants it.
  5. "A tap opens the card now" is for people who knew the old tap. Someone new
     never sees it.
  6. On a laptop, "+ note" puts the caret in the field.
  7. Buttons and dates were in the browser's own font. They are in Inter.
  8. Crew names take a curly apostrophe; every screen has a heading a screen
     reader can jump to; Settings lost two gaps.
- **Tests.** `tap-news-newcomer.test.mjs` is new; new cases in
  `tap-shelf-contract`, `sync-status-honesty` and, for Day image,
  `made-up-crew`. `boot-watchdog`'s vendor-file case counted on the page
  loading the picture maker; it puts one on the page itself now.
- **Tried and taken out: naming every module up front** (`modulepreload`), for a
  board about 10% sooner on a weak first open. In Safari's engine the reload
  onto a new build ran the build before it: the new page and the new worker,
  over the old `app.js` (`release-upgrade`, WebKit). Chromium was fine.
- **Nothing in `api/`, `vercel.json` or `data/`** moved.

## 2026-12-24 — v136: a page nobody can see rests, and "Look it up anyway" is an answer

Two from the day's audit. v135 is #152's number, which waits on Kevin.

- **A hidden page stops polling.** Every ask is the whole crew document, and it
  went out every 25 seconds from a background tab. Now a beat is skipped while
  the page is hidden, unless this phone owes the crew something: a pick whose
  send failed is sent again by this beat and nothing else, so it goes on until
  it lands. `toSend()` in `sync.js` is the one answer to "is there anything to
  send?" (not a guest's queue, not an edit the server refused); the way out
  (`flushOnHide`) and the dot asked the same three questions by hand.
- **Low power would have paid for it.** Being picked up never made it ask, so
  news held back in a pocket would have waited five minutes more on the screen.
  Its five minutes are told by the clock now, not by counting beats (a phone
  asleep runs none, so this was already so on a phone): away longer than that,
  coming back asks at once.
- **"Look it up anyway" holds.** The flag was cleared before the lookup, so
  finding the same festival said "Already here" a second time. Add a festival
  remembers which one was passed over until you leave it, by its name and year
  (a crew's own copy is the same festival). A different listed one is still
  offered, and the preview still says the copy stays with your crew.

## 2026-12-24 — v134: a friend you add shows at once, and Reduce Motion is not Low power

Both found by #154's walks, which pressed what nobody had tested.

- **Settings follows the crew while it is open.** It names everyone twice (the
  festival's card and the crew's) and drew both once, so a friend added from
  the sheet over it, or one who joined on their own phone, was missing until
  you left and came back. One `peopleRow` paints both now and `refreshCrewShown`
  repaints it, and the crew's name, wherever a remote change repaints the wall.
  In place, never the page again: a half-typed name and its keys survive.
- **A newcomer goes last,** by + Invite someone, until Settings is next opened.
  In the crew doc's own order (Postgres sorts keys by length) one short name at
  the front sent nine chips flying past each other.
- **The page holds still.** A row that takes another line above what you are
  reading moved it 29px on an engine with no scroll anchoring (Safari), so one
  thing is held: the field you are typing in, or the first card or row you can
  see the top of (the review found the foot of a small screen, where no card's
  top shows).
- **Reduce Motion only stills things.** Since July 11 it had turned Low power
  on behind the switch, to stop the aura and the tab's icon "without the user
  hunting for a setting"; the five-minute poll came with it, and nothing says
  that was meant. `still(ctx)` in `motion.js` is the one answer to "hold
  still?" (Reduce Motion or Low power), and the poll reads Low power alone. The
  wall under Reduce Motion is the same picture, pixel for pixel. Low power now
  stills the Spotify scan's covers too, as its row promises.

## 2026-12-24 — Austin's show list carries on without Do512

- **Why.** Do512 closed the pages the feed read and its robots.txt now refuses
  AI readers, so an Austin run stopped there and wrote nothing (Dec 24's did).
  The question to Kevin went by its pick: carry on without it.
- **Two sources.** `scripts/season-cities.mjs` lists JamBase and Ticketmaster
  for both cities; Do512's reader, its rooms and its clock and bill rules are
  gone, and a test fails if its address comes back.
- **What Do512 last said is held, not lost.** `heldShows` puts each show the
  files have from a source a run doesn't read into the merge beside the live
  listings. Nobody else lists it: it stays exactly as it was until its night.
  Somebody does: one show, under the name its picks hang on, with the live
  facts first and the file filling the gaps (its page, its openers). A source
  that is read and drops a show still takes it down.
- **Live first changed three rules.** The order is Ticketmaster, JamBase, the
  file, so v133's special case for a start hours off went (the seller is read
  first). Ticketmaster also lists rooms AXS, Etix or Eventim sell, under ids
  that start with Z; that link gives way to the room's own seller. And every
  act a live source bills is on the bill, not only the first source's.
- **The range check** (`outOfRange`) counts only what the live sources sent,
  each against a floor of seven in ten of its Dec 17 read, so a broken one
  can't hide behind held shows, on the first run either. A JamBase read cut
  off at its call cap is now a failed read too.
- **Replayed** on Dec 17's stored listings (`b815cb80`) without Do512, from the
  file live today: of 291 upcoming shows 289 stay as the same name, night and
  room, 61 of them untouched because only Do512 listed them; one goes to its
  right night and one to the room it moved to; no name is lost; 416 are new. A
  second week changes nothing. With a third, half or all of a source missing,
  the run writes nothing.
- **What two sources can't do.** A show only Do512 listed that is called off or
  moved stays as it was; its Do512 page is still linked. Shows Do512 alone
  would have listed from now on are missed.

## 2026-12-24 — v133: the map link takes a finger, and the seller's clock wins

- **The map link** beside a festival's name (Pier 80) was a link, so the 44px
  floor on `button` never reached it: 16 points to a finger, on the wall and on
  the Settings card. It borrows 44 now and nothing moved. Three things were in
  the way: its line clamps to two and clips hit-testing too, so the line takes
  the reach inside its own box, masked so a third line can't show there; the
  back button stands right over it, 5px too close for 44 each, so the button
  keeps its 44 by reaching up and the line between them falls midway (the link
  has 38 to 40 right under the arrow, 44 past it); and the Settings roster, names
  nobody taps, took taps from the link above and Share invite below.
- **The season feed.** Do512 prints noon when it has no curtain time (Phantom
  of the Opera, Jan 20 2027, 7:30 PM on the tickets). Joined to a Ticketmaster
  listing an hour and a half or more away, a show now takes the seller's start,
  and the doors printed beside the wrong one go, whichever source prints them.
  Nearer than that is doors beside a start, as before; a matinee and an evening
  stay two shows. A start Ticketmaster flags as not announced is no clock, and
  two starts either side of midnight are as close as they are. Run over the 291
  Do512 shows on file with the Dec 17 Ticketmaster read, it changes Phantom and
  nothing else.
- **That rule is not at work yet.** It corrects a source read before
  Ticketmaster, and Do512 is the only one. An Austin run stops at Do512's closed
  pages and writes nothing until Kevin picks what replaces it. If he carries on
  without one, Ticketmaster is read first and its start shows anyway.
- **Tests.** `tests/season-feed.test.mjs`, and a walk in
  `tests/browser/made-up-crew.test.mjs` that taps the link's edges and the back
  button's at three widths in both engines. Both fail on v132.
- **Left as it is:** the doors on an opened card (order, place, Info) are 16
  points each and 20 apart. 44 there means a different card.

## 2026-12-23 — v132: a safe place to test, and what a friend would have hit

- **Why.** Kevin, on the clipped first screen (2026-12-21): "we should a, be
  catching that stuff." The only way to run the app here was `vercel dev`,
  on friends' real data, so nobody walked it end to end.
- **The safe copy.** `npm run dev` (`scripts/local.mjs`) runs the real pages
  and the real `api/` on an in-process Postgres (PGlite behind Neon's own
  driver) with a made-up crew of eight, three festivals, notes, a pin and
  photos (`scripts/local-crew.mjs`, seeded through the real handlers).
  `vercel dev` runs the `dev` script with the live env in hand, so that
  script is this one, and it refuses; proved with Vercel's own CLI against a
  stand-in API. The database race test moved to `SCRATCH_DATABASE_URL`.
- **What the walk found, all fixed, all live until now:**
  1. The first festival on the list could not be started: a crew is named
     after its festival, and "Sips & Sounds" holds an ampersand no crew name
     may ("meta.name invalid"). `crew.js` crewNameFor.
  2. A note pasted from a PDF or a slide can hold characters nobody sees. The
     server refused it, a push is all or nothing, and so that phone never sent
     another pick. Two cures: the note is cleaned (`state.js` plainText, and
     one already stuck is mended on open), and one refused edit never holds up
     the rest again (`sync.js` sendApart: names first, then halves).
  3. The same wedge from a friend added with no signal who was already in the
     crew in other letters (the todo of 2026-09-26). They are one person now.
     Your own name is asked about instead: it may be somebody else's.
  4. A pin put up with no signal undid the crew's newer unpin when the phone
     came back. A phone with pins waiting hears the crew first.
  5. Change color: 10 of the 24 colours were past the side of every phone.
  6. Pick your fests: the button that goes on stood two screens below the
     tap. It rides the bottom of the screen once something is picked.
  7. The gear fell onto a line of its own beside a long festival line.
  8. Toasts had half a phone to wrap in and left room for a dock only the wall
     has, so "Welcome back" stood five lines tall over the one row there was
     to tap, and took the tap; in the open menu it lay across Invite someone.
  9. Smaller: half an emoji on an avatar; a purple ring round the card after a
     reload; "Import from the Austin Winter app"; a link naming a festival no
     longer listed opened the list's first one, not the crew's.
- **Tests.** `tests/one-refused-edit.test.mjs` and
  `tests/browser/made-up-crew.test.mjs` run on the safe copy; every one of the
  first and six walks of the second fail on v131. The edge walk now also fails
  on anything past the side of the screen.
- **Nothing in `api/`, `vercel.json` or `data/`** moved: the iPhone app is
  with Apple. Left for after: BACKLOG, real fixes 13.

## 2026-12-22 — v131: Kevin's feedback orb

- **Why.** Kevin wants to tap a thing on any site of his, say what's wrong
  and have it reach Gabby, his assistant.
- **What.** `index.html` adds the orb's script only where his Gabby site has
  left its cookie; a visitor loads nothing (`tests/feedback-orb.test.mjs`),
  and the iOS app never sees that cookie. It stands above the dock, the
  welcome cards and Our plan's corner (`--rmb-places-room`, `v3.css`).
- **What it carries.** The words he taps, a picture of the screen and his
  note, never the page's address, so a crew link stays here.

## 2026-12-22 — The season feed stops listing one show twice

- **Why.** The Dec 17 run listed Noah Kahan's stadium night twice (two
  spellings of the stadium), MK twice (once as Marc Kinchen) and Dancing with
  the Stars twice. Two names are two pick keys, so friends' picks split. #130
  took that week's data out; the rule that made the doubles was still there.
- **The fix** (`scripts/season-feed.mjs`, every city). Two listings whose
  links carry one seller's event number are one show. Initials, spacing and
  filler words are spellings of one name, and a room's second spelling counts
  beside the same act. A listing keeps the name its season file already gave
  it, so a week's new spelling never strands picks on an unlisted show. DFW's
  room list gained the twelve rooms its first run spelled two ways.
- **Two shows stay two.** Closest starts pair first, so a matinee no longer
  folds into an evening only Do512 listed (it did, silently). A short name
  inside a longer word ("Ash" in "Nashville") no longer merges two acts.
- **Proof.** The Dec 17 listings of both cities (2,505) served back to the
  real script: 14 pairs became one show, none was lost, and every pair still
  sharing a room within two hours was read by hand. One double is left, in
  Dallas: "Harry Waters" and "Roger Waters Presents LEGACY" share a room and
  a minute, and nothing in the listings says they are one.
- **Do512.** Its `/venues/<slug>.json` pages answer 404 and its robots.txt now
  disallows ClaudeBot and GPTBot, as Do214's does. What replaces it is Kevin's
  call; until then an Austin run stops as a failed read and writes nothing.

## 2026-12-21 — v130: nothing under the clock

- **Why.** Kevin opened the iPhone app and the first screen was cut off at
  the top: "we should be catching that stuff."
- **Cause.** `viewport-fit=cover` and a clear status bar put the page under
  the clock, in the app and in the Home Screen web app, since v3. The bottom
  was padded for it; the top only in the photo viewer; the sides nowhere. So
  the wall's title, Settings and a long festival list sat under the clock,
  and on its side the phone's island covered the avatar, the title and the
  hour labels.
- **Why nobody saw it.** A computer's browser reads 0 for every inset, and
  the Simulator run pictured only the empty first screen, whose content is
  centred clear of the clock.
- **The fix.** The edges are tokens (`v3-tokens.css`), read by the gutter,
  the pinned bars, the jump offsets, the sheets and Our plan; a solid strip
  stands behind the clock. Script asks `foot.js` (`safeTop`, `jumpLine`)
  each time, never a kept number: iOS hands a page its insets late. Fixed on
  the way: the invite and all-notes sheets ended under the home indicator,
  and Our plan's corner card had no room for its row on a phone on its side.
- **The checks.** `tests/browser/safe-area.test.mjs` walks every screen, sheet
  and menu on five iPhones, both ways up, with real insets (Chromium's
  `Emulation.setSafeAreaInsetsOverride`); `native/edgecheck.js` asks the same
  question inside the app in the Simulator. Both were seen to fail with the
  fault in.
- **The review round.** The first open after a release is the new page over
  the last release's cached styles (navigations are network-first, styles
  come from the old worker). The page read the new edge tokens bare, and the
  old styles lack them, so the wall, Settings and the first screens lost all
  their padding, phone and laptop, until the reload. index.html now gives
  each read the env() it stands for as a fallback, and the real-pair walk
  (`PREV_BUILD`) checks both that every token the page reads bare is in the
  live build's styles and that its boxes pad the same over either. The
  import sheet's empty state on a laptop also gained the 16px at its foot
  that its top and sides have (the dashed box sat on the dialog's edge).

## 2026-12-21 — Cleanups: AGENTS.md under its cap, the WebKit cycle failure

- **AGENTS.md** had grown to 26 KB against its own "~24 KB" line (Codex
  reads at most 32 KiB). Trimmed to 23.7 KB by cutting incident stories and
  repeats, no rule dropped (a second read checked it rule by rule); the cap
  is a docs-truth test now, not a sentence.
- **The WebKit cycle failure of 2026-12-19** (CI 50438282291): the page came
  to rest a fifth of the way down to the Folsom cards, every scroller having
  said scrollend, and the cards pulsed there off screen. Once in about 35 CI
  runs, none in the 16 since #137; 0 in 20 here under every slow-runner
  switch. A probe in Mac WebKit ruled out the day row's glide cutting the
  page's short. A throwaway copy of the test that scrolls the page once,
  instantly, mid-glide gives the same failure to the pixel, so "another
  call stopped the glide" fits; WebKit saying scrollend early, or a target
  aimed short, would look the same at rest. No Linux WebKit here to tell
  them apart, and nothing to fix on a guess: the test now logs the page's
  scroll and scrollend events and every call that scrolls it, with its
  caller, and a failure prints that log and where the page stood 1.5 s
  later. The next one names its cause.

## 2026-12-20 — CI: the "390, Sunday 5:30 AM" flake

- **Why.** The browser job kept failing on code that never touched NOW
  (#127 three runs of four, #134, main, #136 twice), always with
  `never said scrollend: ["dock-days"]`.
- **Cause.** Every NOW test went to the top of the page, slept 100–300 ms
  and tapped. Under the pinned clock Playwright runs the page's
  `requestAnimationFrame` as a timer, and it fired about 400 ms late, so the
  scrollspy heard the jump to the top at the moment of the tap: the day row
  set off toward Saturday in the same breath as NOW's glide and its long
  task, and Chromium sometimes dropped that row glide 3px in with no
  scrollend. The app's NOW jump was never wrong; the test tapped before the
  app had caught up.
- **Fix.** `toTop` in `tests/browser/now-jump.test.mjs`: to the top, then
  wait until the row is lit and still on the top's day (`restedOn`, which
  now says whether it got there). Old wait 3 failures in 30, new 0 in 70.
  `settled` stays strict.
- **Found on the way.** The sideways-swipe case wheeled onto a card, whose
  hover zoom opens after 200 ms; on a busy machine the wheel came later and
  scrolled the zoom. It aims between cards now.
- **Not this.** The WebKit cycle failure of 2026-12-19 (CI 50438282291: the
  page at rest a fifth of the way down to the Folsom cards) has no day row in
  it and didn't reproduce; it stays open on its own line.

## 2026-12-18 — v129: photos, files, links and shared pins in notes

- **Why.** Kevin: "Support for image uploads ... any ability to pin a note to
  the top ... so that people can add little things like ... an upload of the
  map." His Go came with changes: the whole thread shows the pictures, pins
  and links in the normal flow; "solid file type support. Heic, pdf, etc.
  maybe video"; too big points at a shared album; no "random misc blocks".
- **What.** The + beside every note field takes a photo, HEIC, GIF, PDF or
  clip up to 50 MB. A pin belongs to the crew (`festivals[fid].pins`), says
  who pinned it, and stands as a tile over its day, the festival's over the
  day the wall opens on. Links read as where they go. Phone-only pins
  (`fn_pins_v1`) are gone, not carried over: nobody but the phone saw them.
- **The road.** The phone makes the file ready (`js/v3/attach.js`), the
  server signs a link (`api/file.js`), and the bytes go straight to a private
  store: no server in the middle, no public address. The note follows its
  file, so nobody opens a note whose picture isn't there; with no signal both
  wait in IndexedDB (`js/v3/outbox.js`), as ArrayBuffers because WebKit has
  lost Blobs. A deleted note's file goes with it, after the answer is sent.
- **Location.** A photo is drawn again. A video keeps only the boxes a player
  needs and the bytes that are picture or sound: GoPros write GPS between the
  frames every second. What can't be read is refused, never sent as it was.
  A PDF goes as it is.
- **Found on the way.** Pin, then unpin while the first is in flight, left
  half a record the server refuses, which blocks a crew's sync (a pin is
  atomic in the subtraction now). `.mark` was already the cards' class, and
  drew every icon 12px tall. A photo waiting for signal didn't show in All
  notes when it was the festival's first note.
- **The review's round** added a ceiling for the whole store (a crew's own
  limit stops nobody who starts more crews): Kevin hears at 10 GB, new files
  stop at 20 GB, about 40 cents a month. And `scripts/sweep-files.mjs`, by
  hand and never by itself: run against another database, every file would
  look unused.
- **The gate's round 1.** Reply on a full-screen picture opened the field
  without the caret: the sheet focused it before it was in the page, and the
  flag that said "you're in the reply" stayed on, so a later repaint pulled
  the caret there while you typed elsewhere. The field takes focus once the
  sheet is up, and the flag follows real focus. Also: the store's heads-up
  hands its mark back when Slack fails and clears it once swept; the phone
  sums its kept files one at a time instead of reading them all; a pinned
  PDF of several pages fetches pdf.js ahead; and a waiting first note shows
  in All notes on a date, section or artist too.
- **No big libraries in the repo.** pdf.js and libheif (4 MB, loaded only
  when a file needs one) are npm packages that `npm install` puts in
  `vendor/` (`vendor/place.mjs`): committed, they made the change too big
  for any review to read.
- **Known and left.** A file uploaded and never put in a note stays in the
  store, uncounted. A PDF's other pages need signal the first time, unless
  it is pinned. Two tabs on one waiting photo can put back its first caption. Never run
  on a real phone before the release: Low Power Mode and a 48 MP HEIC.

## 2026-12-18 — v128: an alert before a set you picked (the iOS app)

- **Why.** The app plan's first native piece ("alerts before a set"), and
  part of what earns the App Store listing (#131).
- **What.** Settings › Alerts before your sets, in the app only: Off ·
  Musts · All my picks, off by default, and iOS asks for permission at that
  tap, never at launch. Local notifications 15 minutes before each start,
  scheduled by the phone itself (Capacitor's Local Notifications 8.3.1): no
  server, no push certificate. Times are Our plan's places in the
  festival's own zone (`now.js` `zonedInstant`), so an alert says what the
  card says; the soonest 64 (iOS's limit), rolled forward on each open.
  The rules: `js/v3/alerts.js`; the tests: `tests/native-alerts.test.mjs`.
- **Whose picks.** Yours, in every crew this phone has a name in, so a
  friend's link opened as a guest or a switch of crew never cancels them
  (review round 1). What the show menu hides is skipped, as Our plan skips
  it: at ACL or Coachella the weekend you hid buzzes nothing.
- **Cheap to keep true.** A festival the catalog calls over is never read;
  one festival's alerts are rebuilt only when its file, your picks there or
  its fold changed.
- **The app differs from the site** (`native/README.md`): no coffee link
  until the app is approved (the plan's "revisit before an App Store
  listing"; 3.1.1 outside the US), no "Get the latest version" (a new build
  is the update), and the reports line drops "rough location" (Vercel's
  visit count runs only on the web hosts). Privacy and Support rows, web
  and app, link the pages #131 adds (Apple's 5.1.1(i)).
- **Proven** only once a TestFlight build is on a phone: the Simulator run
  checks the plugin is on the bridge and answers; nothing there fires.

## 2026-12-17 — v127: Gemini in dollars, a $20 heads-up and a $50 stop

- **Why.** Kevin, on #128's "20 second looks a month": "I think we need to
  think in dollar amounts ... notify me if Festival Navigator has spent more
  than $20 and cap it at ... $50 a month." Counts meant nothing to him.
- **What.** `api/_lib/gemini-spend.mjs` is the one door for a paid Gemini
  call (the lookup, its cut-off retry, the schedule read, the desk's second
  look). Each answer is priced from its own `usageMetadata` at the pricing
  page's rates (read 2026-12-17; Flash doubles on 2027-01-01, and the table
  says so), searches past the month's free 5,000 included, and added to
  `ask_counts` as `spend-usd` (millionths of a dollar). Past $20 one Slack
  heads-up through the app's existing hook (the Spotify requests'); at $50
  every paid call is refused until the 1st, and one more message. The desk
  stops at $20, since its looks can wait a month and a crew's can't.
- **Cut.** The app's 30-a-day and 120-a-month lookup counts, the desk's
  20-a-month calls, `spendDesk`/`refundDesk` (a refused call bills nothing,
  so the meter never counts it: no refund needed), the cut-off retry's
  separate count. Kept: three lookups per crew a day, three shared copies per
  crew a month, 30 shared copies a day (fairness, not money). The CHECK
  only widens (the retired keys stay allowed), so `db/schema.sql` can go
  to the live database before the deploy; narrowing is a later release's.
- **Priced only from listed models.** The answer's `modelVersion` is matched
  to the page's exact models; anything else (a new release behind the
  alias) is priced at the dearest row and named in the log, so the meter
  never runs low.
- **The phone's import** says "Reading is off until the 1st", with no
  retry, when the server answers 429 with `stopped` (stamped v127).
- **Read it:** `node scripts/gemini-spend.mjs` (this month and last); the
  desk's report carries the same line. The months' spend rows are never
  pruned.

## 2026-12-17 — v126: add yours, the desk's half

- **What.** `scripts/festival-asks.mjs check` looks a crew's festival up
  again on its own with a stronger model, adds it for everyone with
  add-festival when the two agree, refuses it with the reason when they
  don't; `settle` marks it published once Gabby's job has opened the PR.
  Written on branch `gabby/fest-add-desk` before #127's last round and
  replayed onto main after its merge.
- **The #127 review's finding 4, closed.** Each copy for everyone costs a
  second look, and the app took 30 a day (about 900 a month) with no
  per-crew limit. Now the desk spends at most 20 Gemini calls a month
  (`desk-month`, about $4 at worst on `gemini-4-neon`), and a crew sends
  at most three festivals for everyone a month (`share:<hash>`), so one
  crew can't fill the month. Both are keys in `ask_counts`, whose CHECK
  `db/schema.sql` now widens in a re-runnable block.
- **Failures sorted by whose they are.** Research says which kind it hit:
  a festival it can't find is refused at once (no three paid retries); an
  unusable answer counts a try; Gemini failing or the month spent ends
  the run with nothing counted against the festival. A key that can't
  reach the desk's model falls back to the app's.
- **The app's line** for a copy that couldn't go out now says "this time",
  not "today", since the crew's cap is a month.
- **What goes public is what was checked** (the gate's second round). A
  crew's copy rarely has a first day, so its dates were never compared and
  went out beside the second look's first day; now the months its dates
  name must agree, and the list takes the second look's dates, place, time
  zone and watch page, with none of the crew's subtitle, links or notes.
  Acts match the way a schedule matches a lineup (`nameKey` in
  `api/_lib/festival-research.mjs`), so "Tiesto" never joins "Tiësto" as a
  second pick key. The first crew's waiting copy stands; one odd answer is
  held with a try instead of losing the run's report; the desk asks for the
  lineup alone; a 404 on its model hands the call back.
- **Third round (Codex):** choosing between the crew's date text and the
  second look's let a wrong one through twice, so that choice is gone: the
  printed dates must name the checked first day (`datesFor`), or are written
  from it ("Starts May 21, 2027"). A network or database outage ends the run
  with no try counted, like a Gemini failure, and a festival refused on its
  last try is reported refused.

## 2026-12-16 — v125: add yours, the app's part (#127)

- **What.** Kevin's Go on "add yours" (`claude-plans/2026-12-16-add-yours/`):
  the add's preview has "Add it for everyone", ticked, and the save keeps a
  copy of the festival alone (`festival_asks`, no crew or person) for
  Gabby's desk to check again and add to the list. "Already here" answers a
  name the list has, before a lookup is spent and again on what the lookup
  found (`js/festival-match.mjs`). Lookups are counted in the database
  (`ask_counts`, `api/_lib/add-asks.mjs`): three per crew a day, 30 Gemini
  calls a day and 120 a month for the app, 30 shared copies a day.
- **Why the database.** The old limit lived in each server instance's
  memory and started over whenever one started, so it bounded nothing.
- **Order-proof.** Until `db/schema.sql` reaches the live database
  (Postgres answers 42P01), the add runs as it did: nothing shared, the
  in-memory limit only. The two tables wait for Kevin's tap at merge.
- **Review round 1** (the gate's dry run) found a copy of a listed festival
  could still be shared after a retried save, shares spent no lookup, and a
  cut-off answer's second call went uncounted; all three are closed and
  tested.

## 2026-12-16 — v124: NOW's pulse waits for the glide to land (#125)

- **What.** NOW pulsed its cards on `scrollend` or after a fixed 750 ms,
  whichever came first, so a glide that ran longer (a busy phone, CI's
  loaded Linux WebKit) pulsed the cards while they were still off screen
  and they arrived still. The pulse now plays when every scroller the tap
  moved has said `scrollend`; 750 ms is kept only for engines without it
  (iOS before 26), and 1.5 s caps one that never comes.
- **Found by** the last two WebKit flakes in the `browser` job: the NOW
  cycle test (it also read a dozen still frames as "landed", and WebKit
  tells the page where a glide is only every few frames) and the invite
  sheet's double tap (its gap held the first tap's round trip). Stand-ins
  `LATE_GLIDE_MS` and `LATE_CLICK_MS` reproduce both on a Mac.

## 2026-12-08 — v123: festivals are data (#112)

- **What.** Adding a festival is one command (`node scripts/add-festival.mjs`)
  and a data PR, not an app release: `data/festivals/index.json` left the
  stamped shell, so phones get a new festival on their next open with no
  reload. Festivals whose lineup isn't out yet wait in their own "Lineups
  coming" row, each saying when its lineup is due; the 2027 festivals are in.
- **Why v123.** The branch was built as v121, but main shipped its own v121
  (the season feed's cities, #110) and v122 (the iOS foundation, #111) while
  it waited, so the merge took the next number and its notes say v123.

## 2026-12-07 — v122: the iOS app's foundation

- **Why.** Kevin wants the festival app on his and his crew's home screens
  as a real app, "mainly for home screen widgets, notifications, native
  stuff" (2026-10-28). The stack was decided in September
  (`claude-plans/2026-09-29-native-apps-stack.md`); the Mac session that was
  to build it never ran, and the only Mac to hand has no Xcode.
- **What.** `native/`: a Capacitor 8 project around today's app, made to
  build on GitHub's macOS runners (the workflow files that do it are their
  own PR, #111). The web code ships inside the app. Three things
  differ from the web and each has one home: `native/shell.js` stands in for
  the service worker; the server lets the app's origin in
  (`api/_lib/guard.mjs` APP_ORIGIN, vercel.json's `/api` headers); and
  `hostKind()` answers `'app'`, so crash reports say so, handed-out links
  name fest.kevinhg.com, and Spotify steps aside until sign-in can come back
  to the app. The web app's behaviour is unchanged; v122 is a stamp because
  four shell files gained those lines.
- **Calls.** Capacitor 8.6.2, not 9.0.0: 9 was two days old and the repo
  waits seven. Swift Package Manager, no CocoaPods. Nothing binary checked
  in: the launch screen is the page colour and the icon is drawn at build
  time by the brand script (as an RGB PNG; App Store Connect refuses alpha).
  No plugins yet: the page's own requests with CORS, not Capacitor's native
  HTTP, so `AbortSignal`, `keepalive` and the app's own timeouts behave as
  they do in Safari.
- **Found on the way.** A branch preview answers 302 to Vercel's login, so
  the app cannot be pointed at one: its server checks pass only against
  production, after the merge. `native/build-www.mjs --home` stays for a
  host that is open.
- **Proof.** `tests/native-shell.test.mjs` runs shell.js's own bytes (the
  4 s budget, each fallback, receiver-strict globals);
  `tests/native-bundle.test.mjs`, `tests/native-server.test.mjs` and
  `tests/native-host.test.mjs` hold the bundle, the CORS pair and the host
  kind; `tests/browser/native-bundle.test.mjs` boots the real page from the
  bundle in Chromium and WebKit with no worker and no signal.
- **In a real WKWebView** (GitHub run 46928001883, an iPhone 17 Simulator on
  iOS 26.5, from PR #111's workflow, before this was live): the project
  builds, the app opens on its landing, the page loads once, the live
  catalog arrives, the phone keeps it, and with no signal the wall opens
  from the bundled copy. Its two server calls failed, as they must until
  the server change here is live; the run after the merge is their proof.
  What that first run taught: Xcode refuses a comment before a storyboard's
  root element, and the app's file server fails a request for a file it does
  not have where a web server answers 404.
- **Tidied.** NOW.md (it still said v118 and carried the paste for the Mac
  session); the three September season notes that lacked their superseded
  banner; the plans index; a where-things-live table in the README.

## 2026-12-02 — v121: the season feed takes a city, and Dallas–Fort Worth is the second

- **Why.** Kevin, 2026-11-29: "I'd also do events and festivals that are in
  Dallas", and adding a festival or a city should be cheap. The feed was
  Austin through and through (its rooms, its center, its season ids, its
  registry), so a second city would have been a fork of the script.
- **What.** `scripts/season-cities.mjs` holds each city: rooms and their
  spellings, map links, center and radius, sources, expected ranges.
  `season-feed.mjs` and `season-alert.mjs` take `--city`. DFW reads JamBase
  and Ticketmaster within 32 miles of the midpoint of the two downtowns;
  never Do214 (robots.txt, ai-train=no) or Edmtrain (its API terms forbid
  combining, keeping past events and showing data a day old). Ticketmaster
  is now asked a month at a time, music and theatre each, because one
  search stops at 1,000 results and a big city's year is more. In the app,
  each city leads its own two seasons and a list reads a city's run, then
  the next; the chevrons already stayed within a city.
- **Not yet.** DFW's seasons are written by the first keyed run (JamBase
  and Ticketmaster keys), which no worker could make; until then the city
  is config only.
- **Measured.** Spotify matches cost a crew file about 45 bytes per matched
  artist per person, against a 256 KB cap: Austin's biggest season (574
  names) is 25 KB a person if every name matched. A DFW season of ~2,000
  names would be ~18 KB a person at a heavy listener's 20%; fine for a
  small crew, the ceiling to watch past about ten heavy listeners.
- **Proof.** `tests/season-cities.test.mjs` (every city's rules, DFW's room
  spellings, both keyed sources' listings as DFW shows, the per-city lead
  and order); an Austin dry run from Do512 still finds 364 shows.

## 2026-11-27 — the suite in half the time (no build: tests and tooling)

- **Why.** Gabby's nightly Map reads how much of the month's changed code the
  tests ran, from a coverage run on Kevin's Air capped at 8 minutes. On the
  Air `npm test` took 19 min 52 s (3 min on GitHub's runners), and three or
  four of the worker's repair tests failed there on main.
- **Causes, from CPU profiles.** (1) `tests/plan-text.test.mjs`'s Share
  sweep cached its drawn rows by the minute, so it redrew the whole open
  plan in jsdom at every five-minute step: 483 s of one test on the Air,
  57 s on GitHub. (2) The sweeps in it and `plan-stop-ends.test.mjs` drew
  every night after the one they read and threw those rows away. (3) The
  app's `wallClock` (`js/v3/now.js`) built a new `Intl.DateTimeFormat` at
  every call: 45% of plan-stop-ends. (4) The worker's repair tests ran its
  20 s deadline 100x fast, 200 ms, which fetching and hashing ~50 real files
  outruns on a slow machine.
- **What.** The Share sweep keys on the shelf's own repaint signature
  (`rowsKey` and the peek's row, as plan-stop-ends already did); both sweeps
  draw through the night they read (`tests/helpers/plan-through.mjs`); the
  clock keeps one formatter per zone, which v120 (#108, the Austin seasons)
  shipped on its own while this waited, so this PR merged into it and
  changes no app file and takes no stamp; the repair
  tests about the answer keep the worker's real clock, and the mid-writes one
  holds its writes instead of racing them. `npm run coverage` is new: the
  same suite on the same pin, Node's coverage into `coverage/lcov.info`.
- **Proof.** One-off copies compared the old and new drawing at every step:
  12,349 repaint-keyed reads and 2,500 cut-plan draws, identical. On the
  Air: the suite 19:52 to under 11 min, CPU 1,698 s to under 1,200 s; the
  coverage run 11 to 12 min, still past the Map's 8-minute cap, so the
  Map's reading of this app changes on Gabby's side (her ledger).

## 2026-10-30 — v119: a researched festival has a door

- **Why.** Adding Freaky Deaky through v118's research worked end to end
  (66 sets on four stages, every one matching Festival Dust), and then there
  was no way to open it. Settings' Your festivals lists what the crew doc
  names, and the doc names a festival only once someone picks in it, so a
  custom saved a moment ago had no row: "Saved — find it under Your
  festivals" pointed at nothing. It was opened by hand.
- **What.** Your festivals also lists this crew's own researched festivals
  (`cachedCustomFestivals`), each a row that switches to it. A save makes
  the new festival current: the switch closes the research drill, so
  Settings comes back with it on top, one Back from its wall.
- **Proof.** `tests/browser/custom-fest-door.test.mjs`, real clicks, red on
  v118 (no row; the save left the old festival current).

## 2026-10-30 — v118: the research add brings set times back

- **Why.** Kevin wanted Freaky Deaky (Austin, Oct 30–31) on the board the
  night before for a friend going Saturday. The add path's prompt only ever
  asked Gemini for a lineup (name and day per artist), so stages and set
  times had nowhere to land even when the schedule was on the page it read.
- **What.** The prompt moved to `api/_lib/festival-research.mjs` and now
  asks for `days{}`, `dayMeta` and `timezone` when a published schedule
  prints set times, never estimated. `settleGrid` settles the grid before
  validation: a case-only grid spelling takes the lineup's (no one has picked
  in a preview), an act only the schedule shows joins `artists[]` on its day,
  and the grid stands whole or is dropped back to the lineup with a one-line
  `gridNote`. A half grid is no grid, because uncovered days' artists would
  read as sections with no night or venue. The Settings preview says how many
  sets came back on how many stages, folds every set for review, or shows
  the note.
- **Review (Opus, on the PR head) and what it changed.** Day labels and
  dayMeta keys now take the grid's exact spelling (the wall matches labels
  exactly, so "friday" beside "Friday" drew two Fridays); grid names match
  the lineup through `searchFold` with billing extras set aside, so
  "Tiesto (DJ Set)" never mints a second Tiësto, and the acts research did
  add are listed in the preview; the validator now refuses a non-string
  grid name or stage and a non-string `dayMeta` wd/date/sub (a numeric `wd`
  threw in `eventModelOf` for the whole crew once saved); an unparseable
  reply retries once with the lineup-only ask; the preview names the
  timezone and each day's date. Left for Kevin: re-researching a festival
  the crew already saved upserts over it, and a respelled name there would
  strand its picks.
- **Proof.** `tests/festival-research.test.mjs` (the module did not exist;
  red on the old code by import), plus a test per review fix.

## 2026-10-28 — v117: Vercel's visit count, through the one door

- **Why.** Kevin asked for Vercel Web Analytics on his live sites (the
  rollout brief in the voting-guide workbench). This app's law is that
  `js/errlog.js` is the only door out, because every analytics script
  records `location.href` and here the hash is the crew token; the Sep 24
  design removed a dead Vercel tag for that reason.
- **What.** `countVisits()` in errlog.js loads `/_vercel/insights/script.js`
  once the page is idle, on fest, festival and crew.kevinhg.com only, and
  only while "Send crash reports and usage to Kevin" is on and Stay offline
  is off. Every event passes `visitEvent()`, which keeps origin and path
  and re-reads the switch at send time. Page views only. index.html starts
  it beside the error hook; the Settings line and the README's privacy
  section now name the rough location Vercel works out.
- **Proof.** `tests/visit-count.test.mjs` (red with the URL passed
  through). A one-off Chrome walk served the page as crew.kevinhg.com with
  `#g=<fake token>` and Vercel's real production script: the view POST
  carried `{"o":"https://crew.kevinhg.com/"}`, and with reports Off the
  script was never requested.
- **Kevin's side.** Flip Web Analytics on for the `festival-navigator`
  project in Vercel; until then the script 404s quietly (a classic script,
  so the module-load hook never journals it).

## 2026-10-28 — the project goes on ice

- **Ray (raypp2)** got the season update; the correspondence lives in
  Kevin's own notes, as of 2026-10-19.
- **A count corrected.** AGENTS.md said Folsom weekend was "68 one-party
  rooms"; the data has 64 parties in 34 venues, Fri to Sun (9 of the 54
  venue-nights hold more than one party). The 68 was MODEL-V4's research
  list, which now notes what shipped.
- **Housekeeping, at Kevin's ask.** Staging paused, its builds skipped.
  Neon: a backup branch, then a plan Codex reviewed (it asked for a
  reverse check that no deleted person's id is still a member in a
  surviving crew, and for shape guards on every delete). Deleted 39
  single-member test crews (members named Test or HG Test, the zz- fixture
  crews, and Kevin's empty crews for festivals that are over) and 54 test
  persons left with no live crew; pruned the deleted crews out of Kevin's 5
  real person rows; the 39 surviving crews hash the same before and after.
  Kept every multi-member crew, everyone else's solo crews, Kevin's solo
  crews with picks, and his empty crews for festivals still ahead.
- **Iced** with EDC Orlando's set times not yet out and Dependabot #97 red
  on a jsdom-sensitive test; both are in NOW.md.

## 2026-10-19 — the off-season polish pass: v116, the front door and the docs

The season is over (Portola Sep 26–27, ACL Oct 2–11) and Ray, who forked
the app in July, is about to be pointed at the repo. A read-only audit came
first: nine auditors and a critic (front door, secrets, docs truth, code,
the ledger, production, Kevin's Pen, the facts for Ray, an off-season
browser walk). Five builders followed in their own worktrees, and every PR
passed an independent review (Codex gpt-6.1-sol and an Opus reviewer) and
CI before its merge.

- **v116 (PR #96, rollback dpl_DEi98ibDvwomqPvfSeo9tpzGfpue).** Portola and
  ACL archived: a newcomer lands on EDC Orlando, an old crew reads "this
  wall is the memory". Settings opens at the top, and every way out of it
  hands scroll restoration back. "Your festivals" on the bad-link screen; a
  `<main>` landmark; the address keeps `&show=`; "Earlier · N sets" leaves
  out cancelled acts; a stand-in's empty row never reaches the disk
  (LEDGER 42); Diagnostics names the build the worker or page reports and
  says which; a phone left open refreshes festival data when it comes back,
  at most every 5 minutes; Ray credited as Ray (raypp2); dead exports gone
  (and, with #94, the retired `/api/selections` stub).
- **The boot recovery took three review rounds, and the third changed the
  mechanism.** v107 allowed one reload when a phone's cached modules could
  not link. Round one: deleting the cache and reloading left no offline
  shell. Round two: dropping the code and topping the copy up on every
  boot could still write two builds into one cache. Round three replaced
  both with one mechanism, repair then reload: the worker fetches '/',
  stops if the live build is not its own, fetches the rest and writes only
  when the set hashes to its own `ASSET_STAMP`; the page reloads only on
  "repaired". Codex then found the older static-miss path could still
  write a single install-list file, unproven, so that writer was cut:
  APP_CORE is written only by install or by a repair that first proves the
  whole set (now an AGENTS.md law; a repair's writes are not atomic, so a
  deadline mid-write leaves proven files only). CI's browser job walks
  the real previous build to this one (`PREV_BUILD`), and fails loudly if
  a released version is ever re-stamped.
- **Also merged:** #93 (neon 1.2, jsdom 30.1, Playwright 1.63, css-color
  7.1.7, which fixed the radial gradients jsdom dropped; server functions
  on Node 24 to match CI; two browser tests made robust to 1.63's WebKit);
  #89 (Gabby's Dependabot cooldown and a 7-day wait for new resolutions,
  which only npm 11.10+ honours; the engine-strict that enforced it went,
  because Vercel's npm 10 refused it); #92 (EDC Orlando and Seismic by day, re-checked
  slot for slot against the official posters); #88 (Dependabot on
  Thursdays).
- **Found and left for Kevin** (NOW.md, "Open with Kevin"): the MIT
  LICENSE (#91); staging
  frozen at v35 on the production database; a stray Vercel project in the
  codercom team deploying every push; GitHub Pages serving a broken copy;
  ~90 merged branches; test-walk debris in Neon; Dependabot merging to
  production with no review.

- **Kevin's calls the next morning:** no open license (#91 closed;
  `package.json` says `UNLICENSED`); yes to the rest. Done from here: GitHub
  Pages off, branch auto-delete on, the `browser` job required beside
  `checks` (Dependabot still merges patch and minor bumps with no review),
  email addresses redacted on the two kept branches. Kevin ran the branch
  cleanup himself (the auto-mode checker refuses deletes to an agent): 91
  branches deleted, six unmerged throwaways kept as `archive/*` tags. Still
  for his hand: pausing staging and the production-data cleanup.

The docs lane:

- **The front door.** The README is written for a visitor now: the pitch,
  the live link, a picture of the wall (`docs/img/wall.jpg`, the gallery's
  fixture Saturday), a dated status line, how it works as of v115, privacy
  in plain words, running and forking it, adding a festival. New
  CONTRIBUTING.md and SECURITY.md. `docs/fork-setup.md` says what the code
  does today (the report key is inert on a fork's domain but live on its
  localhost; the Spotify redirect URI; `GEMINI_MODEL`; a merge to main is
  production). The live site stops serving AGENTS.md, CLAUDE.md, docs/,
  ops/, db/ and .gitignore (`.vercelignore`).
- **Off-season docs.** NOW.md is an off-season screen. The Portola LEDGER
  is closed as history, its open follow-ups in a new root BACKLOG.md.
  Finished build logs moved to `claude-plans/archive/2026/`; the plans
  index, MODEL-V4's status, the unified build's arc NOW and the native-apps
  plan say what is true now. The missing Sep 3–17 entry is below.
- **Privacy at HEAD.** Kevin's correspondence with Ray (two archived files)
  moved to Kevin's own notes; Ray is credited as "Ray (raypp2)" in the
  plans and docs; a work email left a design doc. History is unchanged.
- **AGENTS.md went from 25.3 KB to under 24 KB** (Codex reads at most
  32 KiB; the workspace aims under 24). No rule was dropped except the
  long-press half of the browser-test traps, moot since v98 removed the
  long-press. The two Claude-Code-only lines moved to CLAUDE.md. It also
  says how Dependabot PRs really land (patch and minor merge themselves
  after the `checks` job). The incidents the rules came from stay here:
  - The festival accent had crept into seven places by 2026-07-12,
    including the loader shown while a crew was being created.
  - Before 2026-07-12 the merge SQL sat inline in api/crew.js, and the
    suite tested a JS "reference twin" that production never ran.
  - 2026-07-12: `vercel dev` served an old app.js until a restart; every
    fix read "not applied" in a browser until the service worker was
    unregistered. 2026-07-14: the ES-module cache survived
    `Network.clearBrowserCache`. 2026-08-29: the gate-round fixes shipped
    under an unbumped v43.
  - The 44px floor once named six selectors: chips at 26px, the "+ ✎" note
    chip at 17px and every button in Settings got nothing.
  - 2026-09-23: CI put Robyn's corners 1.4px apart, because Linux draws
    Inter wider than the Chromium-on-macOS measurements the width table
    used.
  - 2026-09-26: under `page.clock` the long-press timer ran late on a big
    wall (tests held a fixed 650 ms); moot since v98.
  - 2026-10-04: four Linux WebKit flakes in v115's tests in one day taught
    "wait for the state at rest, never a beat".
  - 2026-09-01: "hover is broken again" was a v75 shell judging v76 code.
  - Chrome 152 grew a keyboard zoom on click · Escape · click; Safari before
    18.2 sends no pointerType; before `touchAt` (2026-09-23) a tapped card
    zoomed itself.
  - 2026-09-02: without `-webkit-user-select`, a long-press on iOS raised
    the Copy/Search callout over the zoom.
  - Before MODEL-V4, three layout engines shared one card and a numeric
    threshold picked, so one Sunday rendered three ways. ACL's Late nights
    (Sep 29 to Oct 10) are why a section can carry a date, not a weekday.
  - 2026-08-27: festival JSONs were cache-first, so a set-times drop
    reached an online phone one open late.
  - Copying a venue-registry URL onto an event once made a run guess look
    like a printed close.

## 2026-10-04 — v115: the Invite sheet (find your crew, slice 1)

Slice 1 of the find-your-crew plan (Oct 2), one of its two easy pieces:
the crew link as a QR on the Invite sheet. On Oct 3, from his phone at
ACL, Kevin asked for a cooler, branded code, a quieter friend section,
short fest names, and a downloadable image worth keeping, with the crew
code baked in once codes exist (the card's code line waits for them). Merged on his OK on W1 Sunday
morning.

- **The QR** (`js/v3/qr.js`, vendored uqr 0.1.3): the crew link the box
  prints, never My link, drawn in the hero's aura on a light panel with
  deep brand ink. Three designs went to a panel that judged them and
  stress-decoded each one. `qrLayout` is a pure rule: never fewer pixels
  per module than the plain v111 code had on the same screen. It is core
  in APP_CORE although app.js only `import()`s it, so a field phone has it
  offline. If it can't draw, it folds away and leaves the link.
- **The card to keep.** Long-press Save keeps a separate ~1080×1400 card
  (crew name, short fest name and year in Anton, no link text) that sits
  under the on-screen code, which lets presses through. The one thing a
  browser here can't test is iOS's long-press callout; it is Kevin's check.
- **The friend part** is one quiet row now, opening ADD A FRIEND in the
  same sheet. Kevin asked for the old words back on that step, so it says
  what the section always said. Adding moves on to NAME IS IN.
- **Short names:** ACL and Seismic; ids and URLs untouched, and the
  validator now errors on a long or "…Festival" name. Share links say
  fest.kevinhg.com from all three production hosts (previews and staging
  keep their own).
- **The day row.** "ACL" shortened the dock's fest name, which moved the
  day row, and a Saturday rest at 375–390 ended halfway through SUN 4. The
  gaps between tabs now give within 15–30px, by as little as clears the
  sliver (`restingGap`, pure, beside `restingLeft`); clean rows keep 24px.
  Where no gap in bounds clears it, the row keeps 24px (ACL with Late
  nights active, at the narrowest rows, can still show part of SAT 10:
  LEDGER 58).
- **What the reviews caught** (each fixed red-first): on a phone on its
  side, Pick for a friend left the link step up and the field off screen
  (`[hidden]` lost to the two-column grid's `display`); the add's own poll
  repainted the wall mid-step and dropped the answer 52px (remote repaints
  now wait for the step to land); a day change that shortened the row's
  scroll range jumped it 47px; two card draws could revoke each other's
  image; a sheet closed mid-step snapped its height; a long crew name was
  cut mid-word.
- **CI, again: Linux WebKit's page timers run late on a busy runner.**
  Two tests that measured after a `setTimeout` read nothing; a diagnostic
  run proved the keyboard ride was never dropped. They now wait for the
  event (`__keysUp`, a MutationObserver on the sheet leaving), not the
  clock. The day rail's known "ResizeObserver loop" notice (LEDGER 37) is
  filtered at 844, as elsewhere.
- **After the merge, four more CI flakes, all in v115's own tests and all
  the same mistake: reading before the app was at rest** (PR #87, tests
  only).
  - The QR "module never comes" test used an async `waitForFunction`.
    Playwright takes its Promise as truthy, so the wait returned at once.
    `waitForAsync` replaces it, and a source scan plus a runtime wrapper
    now refuse the shape.
  - Back's sheet was counted after a fixed 300 ms.
  - The keys went down on a 20 ms page timer.
  - The friend step was read after `motionDone`, while its land waited on
    the animations' late `finished` promises.
  - A new stand-in, `LATE_FINISH_MS`, reproduced that last one locally,
    in Chromium.
    Sweeping the suite with it found people-menu's `press()` tapping into a
    closing menu whose footprint still ate taps.
  - Each one now waits for the state the app sets, and the rule is in
    AGENTS.md.
  - Left as is: the warm-open test's 1 s jsdom budget under full-suite
    load (LEDGER 59).
- **Numbering:** the branch's previews used v109–v112 while v113 and v114
  shipped from main, so it merged main twice and stamped v115.
- **Left as is** (LEDGER 55–58; 59 is a test budget): a half-pixel QR
  card offset in Chromium, the people menu's fold on a phone on its side,
  and Safari's missing
  `requestIdleCallback` (the card draws ~300 ms after the sheet opens),
  and the narrowest rows' Late-nights sliver.
- **Not built, waiting on Kevin:** crew codes (slice 3; he wants
  three-word combos, fun over strength, v1 word list sent) and the
  home-screen row (slice 2).

## 2026-10-03 (evening) — v114: ACL Sunday W1 re-timed for Oct 4

Kevin asked what changed in the Oct 2 Sunday poster; the answer became
tomorrow's data. Same method as Saturday, W1 only.

- **Source.** ACL26-Schedule-Wk1-Sun_v10.02-B.webp from
  aclfestival.com/schedule. The schedule page shows a scraper only the
  current day's tab, so the poster was read through Yandex's image view,
  with its OCR as a cross-check. Three independent readers agreed on all 35
  boxes, and a poster skeptic and a data skeptic re-checked each
  difference.
- **What moved.** The T-Mobile / Miller Lite run from 4:30 moved about 10
  minutes earlier: Audrey Hobert 4:30–5:20, Saint Motel 5:20–6:20, Geese
  6:20–7:20, Parcels 7:20–8:35, The xx 8:35. Britton moved from Beatbox
  2:00 to Snapchat 3:30–4:30. Flight by Nothing moved to W1 (Beatbox
  2:00–2:45; the 9.30 admat bills it [W1], and Kevin Atwater has that slot
  on W2).
- **Replaced on W1** (entries kept and marked cancelled, picks kept):
  - Rubio → Vinny Tovar (BMI 12:45; BMI's festival page, updated Sep 24).
  - Paloma Morphy → girlsweetvoiced (Tito's 2:00; her US fall tour was
    postponed).
  - Keys are the artists' own names ("Vinny Tovar", although the poster
    prints "VINNY"; "girlsweetvoiced" in the artist's lowercase).
  - Paloma's W2 set stays until W2 is re-read.
- **W2's grid untouched.** Each untagged set that moved is split, and W2
  keeps its old time byte for byte. (Moving Flight by Nothing's billing to
  W1 does take its untimed card off Oct 11, where Kevin Atwater has that
  slot: a correction.) A script guard asserts W2 is identical. Pins
  updated: Oct 4's plan rows (The xx 8:35) and plan-model's set counts
  (39/50/52 → 33/57/58).
- **The build bump** (v114, data plus a stamp only) makes an open phone
  reload into tonight's file instead of keeping Saturday's (follow-up 52).
- **Not entered:** the Bonus Tracks column, as on Saturday. **Still to
  re-read:** W2 Fri (10.01), Sat and Sun (9.30).
- **Shipped** 2026-10-03 6:17 PM PT (#83), all three hosts on v114. CI
  green on both engines. Review: a three-lens Claude workflow (poster,
  rules, app), each finding sent to a skeptic: 0 confirmed. One note kept:
  the poster DRAWS the 4:30 run about 5 minutes later than it prints (The
  xx's box starts at 8:30, printed 8:35). Entered as printed, like
  Saturday's Ryan Beatty; recorded in meta.note and LEDGER follow-up 54.

## 2026-10-03 — v113: ACL Saturday W1 re-timed after the mud delay

Kevin: "There was a schedule change today for ACL… preserving people's
saves." Two days of rain; ACL pushed Saturday's doors from noon to 2 PM and
posted a revised Weekend One Saturday poster (V10.03-B) around 12:30 PM CT.

- **Source.** The poster on aclfestival.com/schedule (the container can't
  reach the CDN, so it was captured through a page screenshot, ~810 px).
  Two independent readings plus a pixel check of every box against the hour
  axis: 29 music sets, 0 disagreements.
- **What moved.** Every set before 4 PM but Don West's went later; Night Tapes to Beatbox
  4:25, Palace to Miller Lite 5:15, Snow Strippers to Beatbox 7:35, Ryan
  Beatty to 5:50. Some of this predates the delay (fans noticed a Saturday
  change days earlier) — the Aug 27 posters were stale on W1 Saturday.
- **Cancelled on W1** (entries kept, picks kept): Left Lucid and Fightmaster
  (KVUE), Fakemink (on no box; no announcement found, so the poster is the
  source). Fakemink's W2 set stays. **New:** LeTrainiump (Beatbox 2:25, W1).
- **W2 untouched**: each untagged set that moved on W1 is split, W2 byte for
  byte as before. Pins updated: plan-acl's Saturday rows, plan-model's
  set counts (49/42/42 → 39/50/52).
- **One conflict on the poster**: Ryan Beatty prints 5:50–6:50 but is drawn
  at ~5:25–6:25; entered as printed (fans asked ACL the same, no answer).
- **Why it became a build (v113).** The browser suite caught it: a
  cancelled card has no window, so on its own host (the stack under the
  grid) it was over only at the 5 AM rollover. Saturday, done at 10 PM,
  stayed on the wall for its three cancelled cards, and an 11:30 PM open
  landed on it instead of tonight's Late nights. wall.js `roomPast`: once
  every timed card in a room is over, its cancelled cards are too (an
  untimed card that is not cancelled still waits for its night). Red first
  in list-past.test. Numbered v113 because PR #80's previews used v109–v112.
- **Not done**: W1 Sunday (v10.02-B) and W2 (9.30/10.01) posters are newer
  than this file and were not re-read — the page only renders today's tab.

## 2026-10-02 — v108: usage, through the one door

Kevin, 2026-10-01: "Let's not hold till after ACL for the full tracking —
do it now." Shipped the morning ACL opened (PR #78). Rows, reviews and
follow-ups: the LEDGER.

- **What leaves now.** Besides errors, how the app is used: 22 events built
  by `track()` in errlog.js from an allowlist (`USAGE`) on a named base
  (`USAGE_BASE`). Every value is a boolean, a bounded number, or a word from
  its list — never an artist, a note, a URL or a token. The crew name and
  pid ride, by Kevin's 2026-09-24 call, and Settings says so ("Send crash
  reports and usage to Kevin"). One switch for both; Off counts nothing.
- **How it travels.** The same queue as errors (kind `usage`, 3-day TTL,
  evicted first, errors always first in a send). A queue of usage alone
  goes by fetch at most every two minutes, never in an open's first two
  (that sync is the network's busiest moment at a festival); the hide
  beacon carries a short open, once per two minutes, and never under Low
  power. Each time the page is hidden, one `session_end` sums the stretch.
- **Lessons.** (1) Three reviewers found three different classes of bug —
  Sol (a subtractive base would inherit future fields), Copilot (lifecycle:
  pagehide-only Safari, Off mid-stretch, the drag-open), the Claude
  reviewer (an error stuck behind a day of tap counts in the 16 KB beacon;
  counts that lie). (2) A browser test caught what all three missed: a
  healthy open now sent usage at its first sync. (3) The CI red that "was
  a flake on main since Sep 26" (LEDGER 40) was a real bug: the welcome
  card left only on its animation's finish, so a page whose timeline never
  ticked kept the card up and the plan under it, for good.
- **Read it: "Festival health"** (PostHog dashboard 2163278, pinned).
  Fifteen charts in DESIGN §2g's order — errors by build, phones by build,
  opens, how opens begin (landing = the find-your-crew question), time to
  the wall warm vs cold, the warm-open hit rate and its misses, sync health,
  what people use, picks by level, notes by door, Spotify, time in the app,
  day views, phones by engine and OS. The sync rule (DESIGN §2f rule 4)
  is an hourly alert, "Fest: 3+ phones can't sync", posting to the Slack
  channel the error alerts use. First read, 9:55 AM PT: two phones, both
  joiners opening a crew link (warm open missed on `no_member`, by design);
  no v107 or v108 errors; two phones still on v106 in the last day.

## 2026-10-01 — v107: opening on bad signal, the day before ACL

Kevin on his phone, a cloud session, friends already using the app for ACL
(Oct 2–4, 9–11). PostHog showed two live failures; both are fixed in v107
(PR #76). Rows, reviews and follow-ups 42–46: the LEDGER.

- **The iPhone fatal.** A returning guest's ACL file had never reached the
  worker's data cache: a first visit fetches it before the worker claims the
  page. On a weak network the fetch failed. The old CORE-12 fallback then
  saved Portola (the catalog default) as the phone's festival and fetched it
  over the same dead network, uncaught. Now a festival the phone already
  holds stands in for one open and is never saved, queued or shared. With
  nothing held there is a calm screen that retries by itself, and the first
  visit's festival is fetched through the worker once it claims the page.
- **The Android black page.** One module of app.js's graph never arrived on
  a first visit, so app.js never ran and the page had nothing to tap. Now an
  inline watchdog in index.html, running before the modules, shows Try again
  (plus one automatic second try where the worker serves the page), and the
  worker's first claim reloads an app that never started.
- **Lessons.** (1) A fallback that fetches is not a fallback on a dead
  network; the only safe fallback is what the phone already holds. (2) A
  "safety net" around the app must prove it can tell a broken app from an
  older working one: the first draft of the 10 s net would have covered
  every returning phone's first open after the release (caught by the
  Claude review with skeptics). It must also count only the app's own
  errors (vendor, extension and cross-origin errors are not the app's).
  (3) A temporary state (the stand-in festival) leaks through every path
  that reads the "current" value: links, share text, the address bar, the
  saved copy. List the readers before shipping one; four rounds found them
  one at a time. (4) The cloud session can't reach the production hosts
  (CONNECT 403), but the Vercel MCP's fetch can, which is enough to verify
  all three.

## 2026-09-26 — Portola Saturday: v92 to v103 in one day

Kevin at Portola on his phone; one coordinator session released, builders
worked in worktrees, a sibling session built Our picks. Per-release rows,
reviews and his calls: `claude-plans/2026-09-25-portola-live/LEDGER.md`.

- **Overnight (v92–v97):** the guest first open, Folsom weekend by time
  (every verified party), ticket doors that show the price and never the
  seller, NOW in the day row, the Show menu as a popover, Invite someone, the
  Portola-app import, and Phase 1 of the unified build — the List view and
  the menu bar.
- **Daytime (v98–v102):** a phone tap opens the notes shelf (after Kevin's
  own iPhone test), the people menu and the Invite sheet, one left edge on
  laptops, Our picks (renamed from Our plan after a friend said her picks
  are interest, not a promise to be there), and the Spotify playlist names.
  Data #56 gave ACL's Late nights run times.
- **Lessons.** (1) Cut a mechanism only after listing what reads it: cutting
  fallback closes for ACL concerts fixed a review finding and silently
  shortened NOW rings. (2) A sibling session's gate is not a gate until CI
  has run it: v101 passed locally and failed four Linux WebKit tests, one a
  real bug. (3) When review keeps finding ordering races, stop applying the
  racing thing — the people menu's add now never applies its own server
  answer; an ordered poll does. (4) Read festival data from `origin/main`: a
  map built from a five-releases-old local checkout found 10 Folsom parties
  instead of 64.
- **Evening (v103, data #63, v104 held):** nine more ticket prices went
  into the data and onto a Google My Map of the Folsom parties and afters
  (link-shared, in Kevin's personal account). The Share for Our picks took
  five Sol rounds and shipped at 10:18 PM; v104 (NOW first in the day row,
  the List filter, the playlist fix) passed three rounds and a walk and waits
  for Monday so NOW doesn't move on the festival's last day.
- **Lessons from the evening.** (5) A feature that computes in parallel with
  what is on screen will disagree with it at every edge: the Share's rounds
  one to three were the same class until it read the rows the plan had just
  drawn. (6) A CI failure that only happens on one branch, twice fixed and
  still red, is the mechanism talking: cutting the v101 window catches
  cleared a resize test that had failed on six heads. (7) Round three on
  Spotify's ambiguous writes cut the resume path instead of patching it —
  record once, at the end. (8) Cleaning up worktrees broke a live builder's
  symlinked node_modules; link new worktrees to the root's install.

## 2026-09-24 → 26 — v87 to v91 during Portola, and the live-ops lane

Moved here from NOW.md on 2026-09-26, when NOW became a cursor for the live
lane again. Per-release detail, reviews and Kevin's calls live in
`claude-plans/2026-09-25-portola-live/LEDGER.md`; the ship and undo rules in
the RUNBOOK beside it.

- **v87** — the NOW jump: a NOW tab before the day tabs while something is
  live; taps go down the page stop by stop and wrap; with a person
  highlighted, only their live picks (MODEL-V4 §3d) —
  `claude-plans/2026-09-24-now-jump-build.md`. Also the full-width now line,
  the zoom clearing the sticky rail and stage strip as well as the dock
  (`claude-plans/2026-09-24-zoom-chrome-build.md`), and an untimed act in a
  timed room never lit as playing.
- **v88** — event-page and ticket doors in the zoom for every afters, Folsom
  and Late-nights show ("Event pages and tickets" in
  `docs/add-a-festival.md`); the app reporting its own errors to PostHog
  project 627900 through `js/errlog.js`, crew links and notes scrubbed, a
  Settings switch (`claude-plans/2026-09-24-analytics/BUILD.md`); no
  zoom-on-focus on iPhone (iOS alone gets `maximum-scale=1`), no double-tap
  zoom, the search box shaped like a text field. The walk's one bug (a door
  tapped in the settle beat closed the zoom) fixed before ship; Kevin checked
  it live.
- **v89** (Kevin's v88 feedback, 2026-09-25) — the zoom's notes chip opens on
  the first tap on iPhone (Safari's unfocused button had sent focus nowhere
  and closed the zoom — diagnosed from his phone's own PostHog reports);
  holding a note reveals its actions instead of selecting text on touch; no
  undo toast when a must clears; error kinds read as words in PostHog.
- **The live-ops lane** (from 2026-09-25 ~5 PM PT, Kevin at Portola on his
  phone): one session, a worktree per release, gates of CI (unit in three
  clocks + browser) → Codex Sol 6 review → a real-browser walk → merge →
  `ops/prod-smoke.mjs`. Shipped: **v90** (6:32 PM — stacks under a clock line
  up on desktop, taller notes button, Settings → Get the latest version),
  the MÜLL / Big Muscle / Aftershock parties (#40), **v91** (7:59 PM — phone
  afters line up under the timetable and scroll sideways, NOW frames a
  phone's stack row, search ignores accents), and the PostHog → Slack alerts
  (#45, #46 — each alert says what the error means in plain words).

## 2026-09-23 — the pre-Portola round: data re-read, one line per room, Skepta cancelled, your meter, the warm open

- **Data first, live the same morning (PR #23).** A readiness check against
  official sources found two whole Portola Week nights missing (added to the
  feed Sep 17, after our Sep 16 pass) and 21 billed openers; Kevin's
  screenshots of the official app and a friend's AXS link confirmed them.
  ACL Fest Nights moved to the official 9.21 graphic. Lesson: a week-before
  re-read of every official surface is worth its hour; feeds change daily.
- **Skepta was cancelled Sep 21 and three crew members had picked him**, so a
  silent removal (the pick-key law) was never on the table: `cancelled` is a
  data state now — off the grid, struck card, picks visible, zoom says why.
- **The warm open went through four Codex rounds.** The first design paints
  from cache and then *reconciled* the festival choice when the live catalog
  landed; each round found new races in the reconciliation (a note typed on
  a provisional wall saved into another fest). The fix that held was to cut
  scope: warm-open only when the exact wall is cached, never switch after.
  Lesson: when review keeps finding races in a reconciliation, delete the
  reconciliation.
- **The meter's fit trusted a width table measured on macOS**; Linux CI drew
  Inter wider and the corners crowded. It now reads back what rendered (and
  refits on font load). Lesson: a width table is a first guess, never truth,
  on an app that runs on every engine.
- **Walker false alarms, caught by checking screenshots**: a "missing
  strike-through" was a class name the walker invented; "never paints on
  bad signal" was the walker's own `context.route` holding the navigation
  before the service worker could answer. A proxy harness that hangs page and
  worker alike measured 1.6 s in Chromium and WebKit
  (`claude-plans/archive/2026/2026-09-23-crew-join-build/liefi-harness.mjs`).

## 2026-09-03 → 17 — v74 to v85: the wall simplified, shipped before Portola

*(Written 2026-10-19 from git, PR #18 and PR #19; no entry was kept at the
time.)* Production stayed on v73 from Sep 2 until Sep 17. v74 to v79 and
v81 to v84 were branch and preview builds, never live; Kevin looked at the
v83 and v84 previews and his notes went into v85.

- **The spec came first.** Kevin picked direction A of the Sep 16 "The
  Wall, Simplified" canvas, written up as
  `claude-plans/2026-09-16-wall-v4/MODEL-V4.md`: stage columns on a clock
  only where a festival publishes a stage grid, venue stacks of artist cards
  in play order everywhere else; the data's shape decides, never a
  threshold. Days are the days (dated sections such as ACL's late nights
  get a tab of their own), the fest name opens the show menu, a NOW ring
  marks who is playing in a stack, one card width everywhere, highlighting
  dims and never filters, and notes are written where you are (a festival,
  a date, a section on a date, an artist). Stage solo, the deck, the bucket
  filter, the header fold and the inline tilde whisper were deleted.
- **v80 (PR #18, Sep 17)** shipped the offline-cache fix a day ahead on its
  own: a cache hit never refreshes the shell, a navigation always gets the
  shell, and the worker leaves `/_vercel/` alone.
- **v85 (PR #19, Sep 17)** shipped everything since v73 on one branch:
  MODEL-V4, refreshed data (Portola afters re-timed from venue pages with
  `~` where guessed, ACL set times for both weekends, Lost Lands removed on
  Kevin's call, pick keys frozen), and the fix round (the shell reload
  rule, cold-boot loader, Low Power, rotation, the ACL weekend guard).
  Gates: 613 unit tests (Tokyo too), the browser suite 19/19, a Codex
  ship-readiness round, real-browser walks on both engines.
- Between the two, on Sep 13, the repo enrolled in the shared Dependabot
  auto-merge (PR #17).

## 2026-09-02 — the hover was fine; the shell was old. Then the two hazards under it, a contract that runs in a browser, and Kevin's phone notes

- **"Hover broken again" was a v75 shell judging v76 code.** Kevin's
  Diagnostics paste named the build (v75) and the branch alias; his tab had
  been open long enough that the browser never asked for a new worker, and
  the reload-once guard only covered a page's first 20 s. Real-input walks in
  his Chrome 152 of his exact sequences (hover, fast click on a resting card,
  a pick on the grown card, click·Escape·click, a held mouse, the Afters
  columns, a 24-card random walk) pass on v76 and reproduce his journal on
  v75. Fixed the delivery: index.html asks for a new worker on
  visibilitychange and every ten minutes, reloads when nothing is in
  progress, and raises a refresh toast otherwise. Lesson in CLAUDE.md: read
  the build line before believing a report.
- **Two latent hazards found while tracing, both real, both fixed.** (1)
  Chrome flips a focused card to `:focus-visible` after ANY keypress, Escape
  included, and the script `focus()` every pick makes inherits it — so
  click·Escape·click on one card grew a KEYBOARD zoom, which by design never
  closes on hover-out. card-facts.js now tracks the last input the document
  saw (a real key, or a press) and the focus route opens only after a key.
  (2) The long-press timer armed on a mouse: a slow click opened a
  touch-style zoom with the same stuck behaviour. Both pinned in jsdom
  (`zoom-modality`, `long-press`); intent 300 → 200 ms (Kevin: a beat long).
- **The hover contract runs in a real browser now, in CI.**
  `tests/browser/hover-contract.test.mjs` drives Playwright's input layer
  through Kevin's sequences against gallery.html (no network); `npm run
  test:browser`, a separate CI job with Chromium. Every "walked clean"
  before this was a script somebody ran by hand; the jsdom suite cannot see
  boundary events, removal blurs or focus heuristics, which is exactly where
  the zoom kept breaking with a green suite. Also swept every card on all
  four Portola days with the prior session's rig: 112 hoverable cards, 0
  misbehave.
- **Kevin's phone notes, in order.** The stage strip stuttered a frame
  behind the grid on his iPhone: it was a second scroller mirrored from
  scroll events; now it follows the lead grid by a CSS scroll-driven
  animation (WebKit 26 and Chromium 152 verified with real wheel input) or a
  transform where the engine lacks ScrollTimeline or motion is reduced. iOS
  raised the text callout on hold: WebKit only honours
  `-webkit-user-select`, now beside every `user-select: none`. Offline
  walked clean (worker precaches, offline reload shows the wall, an offline
  pick syncs when the network returns). "Buy Kevin a coffee ☕" sits at the
  foot of Settings → App. The Electric Forest "EVERYTHING ELSE" column is
  becoming a card section (an Opus agent, branch `ee-section-2`). Add-a-show
  is a proposal (`claude-plans/2026-09-02-add-a-show.md`) waiting on three
  calls.
- **Venue norms feed the run guesses.** 14 Sonnet researchers + 14
  refuters profiled every Portola Week room (routine close, late ceiling,
  doors-to-first-act, set lengths, sources; banked under
  `claude-plans/2026-09-02-venue-profiles/`); `data/venues/index.json` is the
  durable registry; `scripts/guess-run-times.mjs` turns doors + registry into
  set-time guesses as a reviewable diff, never at render time. Findings a
  data editor acted on (Kevin's calls): The Midway Sun prints 10pm–3am on
  19hz — recorded as an EVIDENCED guess (`close: 3 AM`, tilde kept, the
  listing as `closeSource`; the guesser honours it over the venue default);
  AXS's dedicated Doors field says Regency Sat 9 PM, not 10 — taken, the
  order door now points at AXS. NOT added: KAVARI. 19hz still lists them,
  but the Midway's own Tixr page and AXS both bill four names today (the
  Tixr slug still carries "kavari"; the canonical URL dropped it) — off the
  bill. The halls (Regency, GAMH) publish no close anywhere.

## 2026-09-01 (late) — the blink under every pick, and one rule for club nights

- **A pick on a focused card blinked the zoom, on production, since the
  bloom shipped.** Kevin's Diagnostics journal read "focus left the card"
  twice a second; the real-input trace showed why: click a resting card (it
  focuses), the next click on the grown card picks, `refreshCard` swaps the
  node, and Chrome fires the OLD node's blur from inside the removal steps —
  still attached, relatedTarget null. The zoom still pointed at the old node
  and closed; the hover intent re-grew it a beat later. Fixed in #14 by
  handing the fresh node to the zoom before the old one is removed (an
  `onSwap` on `refreshCard`; the rig mirrors it). The test replays Chrome's
  removal blur, red on the old order. Merged; prod v73; his sequence leaves
  the journal empty. Lesson banked in the walk rig: walk the sequences people
  use — nobody's walk had clicked the resting card first.
- **Every multi-artist venue-night in Portola's afters is a doors-time
  bill, not simultaneous sets.** Kevin: "it's a mix of all 3 ideas scattered
  around." The deck and the afters lanes go; a venue night is a vertical
  run; the main grid keeps lanes. Rebuild in progress on #16; the deck's
  panel stays in the back pocket (gallery picture + the commit that has it).

## 2026-09-01 — Promoted: the notes/desktop round is live, and the two follow-ups are queued

- **PR #13 squashed to main (b4f6283) on Kevin's "ya go"; prod is v71.**
  Threads, the bloom, per-fest link previews, the focus-blur click fix he
  confirmed, venue map doors, the crash journal + Diagnostics. The preview
  card is proven on the real host (`/f/portola-2026` → poster JPEG).
- **Ray's fork paid us back:** his `guard.mjs` floated the Gemini model and
  made the error name WHICH failure (404 model / 429 quota / key). Ported,
  credited. I first wrote that Google retires the pinned model for everyone
  on Oct 16 — wrong; that date is Vertex AI's lifecycle, and the Developer
  API page lists no date. What is true: new keys already 404 on it.
  `GEMINI_MODEL` now reads the environment first.
- **Two review-driven PRs from background Opus agents, both rebased onto
  the squash:** #14 (zoom: 59 tests written against the current code, then
  the four extractions an adversarial review proved safe; SW v72; gated on a
  real-browser Tab walk) and #15 (events data phase 1: `night`/`venue`,
  the Midway back-to-back shape with guessed times and an order-with-source,
  validator teeth, frozen-key proof).
- **Provider question answered with sources, not memory:** Gemini stays for
  the add-a-festival research call (grounded citations, free at our volume,
  now Gemini 3.5 Flash via the alias); Claude + web search is the quality
  upgrade if lineups come back wrong; OpenRouter's search path is deprecated
  in favour of a beta tool and adds a hop. Kevin's larger idea — a
  multi-pass, vision + grounding import graded against the fests we already
  ship — is banked in NOW.
- **Cleanup:** link previews lost their who-corner ticks; Dependabot #9, #8,
  #5 merged; the Neon test-row sweep is partial (two multi-row deletes were
  refused by the auto-mode classifier — SQL for Kevin in NOW).

## 2026-08-31 — Kevin's review of the bloom: what synthetic tests can't see, a regression of mine, and the click that closed the zoom

- **Three bugs the frame-stepping could not see, all real-input only:** a 1px
  trackpad scroll dismissed AND poisoned the zoom (now it follows its card);
  an overlay restored by a repaint under a moved-away hand never heard a
  boundary event (any outside movement now closes it); and the one Kevin kept
  hitting — "hover and click, it closes… then stuck" — which Codex and a live
  event log root-caused together: a click on the resting card focuses it,
  `refreshCard` restores that focus to the fresh node (right, for keyboard
  users), and the next click on the overlay (a plain div) blurs the card, so
  the keyboard route's `focusout` closes the zoom before the click can land.
  The overlay cancels mousedown's default now.
- **The "stuck" half was a full-wall repaint after every pick.** Postgres
  hands back jsonb keys length-then-alphabet; a local pick appends its key;
  `applyRemoteDoc`'s stringify compare called the own-edit echo a remote
  change — measured live at 2.0 s after a pick, 110 cards rebuilt, zoom torn
  down, focus dumped, hover intents killed. The compare is order-insensitive.
- **My 08-30 "full-bleed strip" broke the timetable at any window wider than
  the shell** — the strip already had the grids' geometry via its `times-wrap`
  class; my override made it narrower, drifting every stage head 35px per
  column and letting cards scroll out beside the rail. Reverted to <720 only;
  the rail took the same full-viewport geometry. Tall sets (Despacio, 7h) now
  read like a printed grid: name at the top edge, "until 9:45 PM" at the
  bottom.
- **Stale-worker trap closed:** the first open after every deploy ran the
  previous build (cache-first shell). index.html reloads once when a new
  worker claims the page in its first 20 s. Every "still broken" of the day
  is suspect in hindsight.
- **A fest's place is a door** — `placeDoor()`/`festPlaceLine()` serve the
  zoom's WHERE, the wall header and the Settings card; a Sonnet teammate
  sourced `locationUrl` for all 11 fests and 16 Portola afters venues, and
  caught my test fixture that assumed Portola had no address.
- **Lessons banked:** a real-pointer walk before every push (the memory
  already said so; it was skipped twice); a venue teammate starved for 45 min
  with no bank file — TaskStop + respawn with bank-first as the literal first
  tool call worked in 20 min.

## 2026-08-30 (late) — the bloom: the zoom's motion rebuilt once, from a storyboard

- Kevin's verdict on the evening's v58: "it's worse... there HAS to be
  something rotten under the hood." There was, and it was architectural:
  the zoom ran a shared-element morph between two DOM trees — resting
  pieces measured (rects + eight font properties each), CLONED into the
  overlay, crossfaded against their grown twins, with a frame-0 twin and an
  exit-ghost set papering over the seams. Two renderings of one fact in
  flight is why "4:45 PM" and "4:45 – 6:00 PM · Sat" printed together, why
  lines mis-registered, and why every patch (v55–58) moved the problem
  instead of closing it.
- The rebuild follows the banked lesson (storyboard → build once → watch
  slow-mo → ONE push): `claude-plans/2026-08-30-zoom-storyboard.md` first,
  then ~180 lines of seam-hiding deleted from card-facts.js. New law in the
  file header: ONE rendering of every fact, ever — the overlay measures
  only the resting card's box. The bloom: scale k→1 from the resting centre
  (true transform-origin at viewport edges too) + 90ms materialise, the
  same aura wash carrying the "same card" read; resting CONTENT steps back
  via CSS while its wash stays (`zoom-source` hides children now, not the
  card — no hole, no twin); grown lines cascade from their corners relative
  to the CARD. The way out recedes from wherever the bloom has got to
  (live-value read before the exit, so a fast skim never pops).
- Watched frame-by-frame before pushing: DevTools `currentTime` stepping at
  0/45/95/160/230/330ms on the gallery's richest state, plus skim (≤1
  overlay), pick-while-zoomed (zoom holds, pill FLIPs in), low-power (zero
  animations), Escape, console — all clean. Suite 306/307 green.

## 2026-08-30 — the clean round: a survey with skeptics, nine teammates, and the zoom rebuilt three times in daylight

- **The survey came first** (ultracode): ten Sonnet readers over every
  subsystem, a skeptic re-reading every finding at its file:line, two web
  researchers (comment-UI patterns across 15 products; what ACL/Seismic/Lost
  Lands have actually published), one Opus synthesis. 55 findings, 0 refuted,
  1 P0 — the zoomed card swallowed every click after the first, four readers
  reaching the same line independently. The P0 and the row-reflow were
  exactly Kevin's two complaints, now with mechanisms attached.
- **The zoom was rebuilt live against Kevin's eyes, three times** — overlay
  (no reflow), then colour/one-model (an appended background layer had made
  the CSS shorthand invalid: every grown card went black; the deeper fix
  made `factsFor` the ONE card model both renderers draw from), then
  personality (cross-fade frame 0, corner-origin arrivals, stagger +
  overshoot, uniform-scale hops after the time line smeared). Codex reviewed
  the architecture before a line was written and its four corrections all
  proved load-bearing.
- **A usage pause silently starved nine teammates for an hour** — alive in
  the pane list, zero bank files, queued wake-ups never draining. TaskStop
  ×9, respawn with the same briefs plus one new law: create the bank file
  BEFORE the first edit. The relaunched set delivered everything; the law is
  now in hg-save-it's agent-brief pattern.
- **Verification kept earning its keep**: the settings agent's disconnect
  fix would have bricked sync (null is refused by `validateAffinity` and
  IGNORED by the merge — zeroed writes are the mechanic); the link-preview
  agent's local harness missed that Vercel serves the filesystem before
  rewrites (caught by reading the live preview's served bytes; the fix moved
  links to `/f/<fest-id>`, docs-confirmed, with tests proven red against two
  broken configs — and its own first shadow test had passed on the broken
  config); the walker's 8 FAILs split into 3 real zoom bugs (hold-lift
  picked: armed one event early; keyboard growth gated by the pointer's
  dismissed rule; scroll-dismiss unreproducible under a scripted real
  scroll — flagged for a real-wheel re-check) and 5 items that were just
  v48 walking ahead of uncommitted work.
- **Design flowed through a canvas Kevin could argue with**: mechanics
  directions (A/B/C), then arrangement paradigms on his "root in use cases"
  note, then his pick — A, pin on hover in the top row — built by the same
  Opus teammate that owned notes.js all day. His motion standard is now the
  project CLAUDE.md's "How this app moves"; GIFs became watchable via
  ffmpeg contact sheets.
- **Shipped beyond the app**: the Tecovas Fable fan-out guard (SessionStart
  rules + a PreToolUse ask on Workflow/Agent, transcript-sniffed, fails
  open) to the whole-workforce marketplace; the latitude-scales-with-model
  rule to both global CLAUDE.mds; the agent-brief pattern to hg-save-it;
  Ray's issue #6 closed in code with a fork runbook; per-fest link previews
  with the mark replacing the last of the old green grid.

## 2026-08-29 — the notes/desktop round: four design rounds, one build, three Codex gates

- **Design that landed.** The 08-27 canvas failed on fidelity, so the rig
  in `claude-plans/2026-08-29-notes-desktop-canvas/` renders every artboard
  through production code (jsdom + state.js/wall.js/notes.js). Round 1
  covered all six asks and Kevin's verdict was "no elegance" — boxes and
  stacked pills. Round 2 offered three vibes (ink / aura / script); he chose
  Aura. Round 3 refined it and carried it into the open decisions. Round 4
  answered his notes: dials, a rounded header, the live morph. Then his own
  look at the preview drove two more turns: recompose the morph around the
  centre (the name never leaves the middle; hover becomes a small open
  header), and rebuild the transition as a real shared-element morph —
  things slide and scale into place, nothing fades-then-reappears.
- **Two things got simpler by his call.** Pick-as moved to Settings → You
  only (the chip hold, the arm, the hover door and their tests are gone —
  people rarely switch); the existing notes button stays the one door to
  comments and rides along in the zoom.
- **The build** (branch `notes-desktop-round`, SW v44): threads (`re`),
  card-facts.js (one component: the zoom and the sheet header), the aura
  sheet, the whisper replacing the inline bars, occurrence identity on every
  card, tagged route keys, the approved share copy, two-line event cards,
  "picked by N others" labels, and `scripts/sw-stamp.mjs` — an asset stamp
  the suite enforces, born from shipping gate fixes under an unbumped
  version.
- **Codex, three rounds, NO SHIP each time, 19 findings taken** — the
  lesson class again: a repaint between a hold arming and its release could
  confirm an identity switch (a press record now outlives its hold); a
  duplicate performance zoomed into the first match's set (the occurrence
  rides the card, the route key, the sheet); a live sync ate an in-flight
  edit (drafts live outside the painted list); an unfinished teardown
  stacked grown blocks (the record owns its node); the clamp used content
  bounds not the scrollport; a JSON-looking artist name could collide with
  the route key (a tagged payload no name can hold); Settings → You left the
  wall stale once the chip path was gone; lane cards snapped on the way out.
  Every finding was re-read in the file before the fix.
- **Research for the interaction grammar** (five Sonnet studies, brief
  banked): tap = primary with zero delay; hover-in 300–500 ms and always
  slower than hover-out; hold 500 ms / 10 px (the OS constants production
  already used); gestures keyed off the event's pointer type, never a media
  query; actions inside a preview need stopPropagation AND a target guard.
- **Walkers.** The first (production reference screenshots) used scripted
  clicks for picks despite the brief and reported two "bugs" the crew's own
  document disproved — real input for everything is now the standing brief.
  A second walker died in a usage pause with nothing banked (bank-as-you-go
  is why that cost nothing). The gate walk on the final preview (real mouse,
  real touch via CDP, real keys): 9 of 11 clean — hover intent, threads,
  whisper, chips, keyboard, mobile, two-line event cards, zero app console
  errors. Its two findings were real: resting pieces ghosted mid-morph (the
  hop started from an identity transform, not from where the flipped layout
  had moved the piece), and a hover zoom grew back under a resting pointer
  after Escape or a pick (a dismissed zoom now waits for the pointer to
  leave; a pick keeps the zoom and re-grows the fresh card at once). It also
  found a tracked accessibility-tree dump a walker had committed — removed.
- **PR #13** carries the round; Kevin merges (the 2026-08-29 workspace rule).

## 2026-08-27 (late) — the browser-only bugs, the festival timezone, gate rounds 4–5

- **Round closed at 21:10 with the next brief banked, nothing built.** Kevin's
  six asks for the notes/desktop round (hover facts, the notes sheet as an
  expanded card, day notes without the bars, threading, a share-copy pass,
  the desktop chip grammar) are in NOW.md's NEXT ROUND section with the
  proposals made in chat. A design canvas for the day-notes paths was
  rejected ("not up to snuff") — a fresh session redoes it at production
  fidelity. One race worth remembering: the main session deleted the
  walker's test crew while the walker was still on a follow-up, and the
  walker raised it as a P0; the database was fine. Stop the walker first.
- **Promoted 21:01 CT.** PR #12 (carrying #11) merged to `main` as a
  merge commit; v42 on all three domains within 90 s; the walker's final
  report A–E PASS on real clicks; throwaway rows deleted; merged branches
  deleted. CI now runs the suite twice — UTC and Asia/Tokyo — after the
  runner's zone caught a test that Austin could not.
- **What only a real tap could find.** Three Codex rounds and 256 Node
  tests passed a people filter that did nothing in a browser. `chipGesture`
  stored the bare `clearTimeout` on its hold record and called it as
  `hold.clearTimer(...)`; WebIDL wants the window as receiver, so every
  browser threw "Illegal invocation" on every real tap on another member's
  chip. Your own chip never wires the pointer handlers — which is exactly
  why the checker's own-chip checks passed and why the bug survived. Fix:
  arrow-wrapped timer defaults; the regression test installs a
  receiver-strict stub so Node refuses the same way a browser does. Two
  knock-ons closed with it: the filter was saved before the throw and
  surfaced minutes later on an unrelated repaint; a touch-type tap could arm
  pick-as with no hold.
- **The day tab lied after a repaint.** The scrollspy's first claim was
  "tab 0" — true at load, false on every re-wire, and both new filters
  re-wire. Now: geometry when scrolled, first tab at scroll 0, and one
  requestAnimationFrame re-sync because search adds/drops the sticky strip
  after the wire (`--jump-offset` moves).
- **The arm is in place now.** Arming used to rebuild the chip row under
  the finger that armed it; where the release lands as a click after that
  is browser-specific, and on an armed chip a click is the confirm. The
  chip updates in place; the row is rebuilt only after the arm expires.
- **Codex round 4, browser-only failure modes — NO SHIP, four taken.**
  Time P1: the now line used the phone's clock. Storage P1: `typeof
  sessionStorage` does not guard a getter that throws (Chrome, site data
  blocked) — a blocked phone would have hit the fatal screen on enterApp.
  Scroll P2: the stale offset above. CSS P2: "Warehouse" clipped in a
  34×44 rail with no hover to recover it. **Round 5 (delta)**: all four
  FIXED; its one leftover — two rails reading the same — closed: four
  letters, then initials ("BL" / "BLB"), then a digit ("MS" / "MS2").
- **The timezone decision, reversed.** The first cut said the phone's clock
  IS the festival's clock, the person being at the festival. True at Pier
  80; false for a friend checking from Austin (line two hours late) and for
  the day-of open near the 5 AM rollover. Festival files carry an IANA
  `timezone` now, the validator requires it once dayMeta carries dates, the
  grids carry it as `data-tz` for the ticker, and tests pin instants
  (`Z` / `-07:00`) so they pass in any zone — including the DST-end hour in
  America/Chicago that ACL and Seismic will live through. No zone, or an
  unknown one, still reads the device clock.
- **Walk notes not acted on, by decision:** How-it-works row 9 names three
  of five sync states (red covers both error and blocked — the right
  simplification for that screen); the Vercel preview toolbar occludes a
  row at 390px on previews only.
- **A Sonnet walker re-walked the fixed preview with real clicks**: tapping
  another member's chip filters (64 of 64 dim for a member with no picks,
  no console error), combining works, everyone ✕ clears. The first walker's
  Chrome was still holding the Playwright profile an hour after it finished
  — "Browser is already in use" means kill that `mcp-chrome-*` pid.

## 2026-08-27 (evening) — wall filters (A + D), the now line, the day-of open

- **Kevin picked A + D from the canvas** and added: on festival day, open
  on the current time with a now line. Built on branch `wall-filters`.
- **A · tap a member chip → the wall shows only their picks** (tap more to
  combine; your own chip = "my picks"; an "everyone ✕" chip returns). On
  the timetable non-matching cards DIM (the clock keeps its shape, and a
  dimmed card still takes a tap); on the lists (afters, Folsom, lineup-only
  fests) they hide, with "No picks here from Kat" where that empties a
  section. Per-fest, per-tab (sessionStorage) — a filter that survived a
  reload would read as "where did everyone go?" — and pruned to members
  still in the crew.
- **The wrinkle the code had waiting**: member chips already switched
  identity on tap ("Pick as Drew?" then a second tap, Kevin's 2026-07-12
  shared-phone flow). Resolved with the app's own grammar — cards tap to
  pick and hold for notes, so chips **tap to filter and hold to pick-as**;
  the hold arms the same two-step confirm, Settings keeps the explicit
  switch for keyboards. Flagged to Kevin as the one call to veto.
- **D · tap a stage name in the sticky strip → solo that stage**: the
  column goes wide, the others fold to 34px rails with the name set
  vertically (tap a rail to move the solo), the pressed head says "✕ all
  stages". One `columnsTemplate` feeds the strip and every day, so a solo
  holds top to bottom; a remembered stage that no longer exists is ignored,
  never a blank wall. Stage heads are real buttons (aria-pressed), opted out
  of the 44px floor like the other in-row controls, with vertical-only
  borrowed space so a tap can't land on the neighbour.
- **The now line**: `js/v3/now.js` is the festival clock — a day runs to
  5 AM (a phone opened at 12:40 AM Sunday is still living Saturday's grid,
  matching time.js's after-midnight reading), the phone's local clock IS the
  festival clock (the person this is for is standing there; files carry no
  timezone on purpose), and a grid day knows its date from `dayMeta.iso`
  (`isos: {W1, W2}` for two-weekend fests; validated as real dates; Portola
  carries them). Today's grid draws a brand-violet line with a "5:42 PM"
  label on the hour rail; a one-minute ticker (and the tab coming back from
  the background) moves it without a repaint, and drops it once the day is
  over. No iso, no line, no guess.
- **The day-of open**: a fresh open lands the now line a third of the way
  down the viewport — once per festival-day per tab, so a repaint after a
  pick never yanks the scroll; a PWA resumed from the background keeps its
  place; never while searching. Coming back from Settings after a festival
  switch counts as an open for that fest.
- Design canvas got the second look's fixes (the phone artboard now scrolls
  its five columns like the real app instead of clipping three of them;
  Option B's choices are a popover, as its note promised) and records the
  decision.
- **Codex gate round 1: NO SHIP, five P1s — all real.** The v40 worker
  cached app.js and wall.js but not the two modules they had just grown, so
  an offline boot after the update would have died on the first import
  (→ APP_CORE + v41, and `tests/app-shell-complete.test.mjs` walks the
  static + dynamic import graph from app.js against the atomic core list —
  and proves it would catch a missing module). Storage-blocked Safari swallowed the
  filter's write and re-read nothing, so a chip tap did nothing (→ memory
  is the truth for the life of the page, storage the reload copy; same for
  the scroll-once flag). Clearing your last pick on a list card under a
  filter left it dimmed, not hidden (→ filtered taps on list cards repaint);
  scheduled search ignored the filter (→ it hides like every list). Stage
  heads had a 32px tap target because overflow:hidden clipped the ::after
  (→ ellipsis on an inner label, head overflow visible). And the pick-as
  arm lived in the chip's DOM closure, so a remote repaint mid-confirm
  turned the confirming tap into a filter toggle (→ `chipGesture` in
  filters.js is a pure state machine with the arm keyed by name, tested
  with a fake clock). Plus the P2s: pruned filters written back, dayMeta
  dates bounded and unique, iso XOR isos, both weekends required, a morning
  set warns, before-doors day-of open lands on today's header.
- **Codex round 2 (verify): still NO SHIP — round 1 had left real gaps.**
  The 32px stage target was still 32px: the borrowed ::after can't escape
  the strip's own scroll container (→ on touch devices the strip row is a
  real 44px; desktop keeps 32). A repaint mid-HOLD left the old chip's timer
  alive, arming a chip nobody could see, so the next plain tap switched
  identity with no confirm (→ one pending hold for the whole row, cancelled
  on every rebuild, its orphaned release swallowed; arming rebuilds the row
  so the armed chip renders from `armedName()`; all driven by a fake clock
  in tests). The scroll-once used two keys (day header vs now line) so a
  morning open plus an afternoon Settings close scrolled twice, and an open
  before the festival spent the claim on nothing (→ one key per fest per
  festival-day, marked only after a real landing). Under a filter that
  includes you, picking a card from the grid didn't surface its afters
  twin (→ a filtered tap by a filtered person repaints). Search extras
  counted matches before the people filter (→ after). `iso` vs `isos`
  duplicates across days weren't compared (→ a plain iso claims both
  weekends). And the copy pass had put a ♪ in the Spotify demo — the one
  glyph the repo bans (→ the green pill). Accepted, documented: time.js
  reads every AM set as after-midnight while the clock rolls at 5 AM — no
  grid has a morning set and the validator warns the day one does; an
  activities-only day under solo is unreachable from a valid file.
- **Codex round 3: SHIP WITH FIXES** — two interleavings left in the hold
  state machine: a deliberate press inside the 800 ms suppression left by a
  cancelled hold was swallowed, and an older pointer's release on the same
  chip could clear a newer press's timer. Every press now resets the
  suppression and carries a token; a release clears only its own hold.
  Both are fake-clock regression tests (1bf672f). PR #12 opened.
- **Kevin's copy pass on How it works** (his voice, trimmed): billing/sort
  gone, rows for tap-a-name / hold-to-pick-as / tap-a-stage / the now line
  / + Add and the crew link / Spotify in Settings, the dock row says only
  "green dot = synced", and a "cool stuff in Settings" close. The coach mark
  carries his line. 234 → 254 tests. SW v39 → v41.
- **Still open when this entry was written**: a `[object Object]` status
  seen once in the create flow on the branch-alias preview — under
  investigation by a UI-walk teammate (see NOW.md).

## 2026-08-27 (after the promote) — the pick-key guard grows teeth for whoever edits data next

- **Kevin's ask**: make it very hard for a future session — a smaller
  model, a cloud run, the drop-watcher automation — to break existing crew
  selections. The rule now lives in the tools those sessions are told to
  run, not in memory: `api/_lib/pick-keys.mjs` freezes a live festival's
  id, every artist name and every day label (atomic values, combined-label
  parts, grid keys) into `tests/fixtures/live-pick-keys.json`, and BOTH
  `scripts/validate-festivals.mjs` (the one command every data edit runs;
  CI) and `tests/live-pick-keys.test.mjs` fail when a frozen string is
  gone — with a full-sentence message naming what breaks and the
  sanctioned fix. Every non-archived festival must be frozen (the
  validator says which command to run if one isn't); all six are.
  `scripts/freeze-pick-keys.mjs` only ever adds — dropping a string is a
  hand edit to the fixture, visible in the diff. `data/festivals/README.md`
  is the two-minute version, sitting where a data editor will look.
  Proven by mutation: case-drifting one live name fails the validator.
- **Header copy** says the fest once: `Pier 80 · September 26–27, 2026 ·
  doors 1 PM` (the afters/Folsom dates live on their section rules; they
  were being read twice). Data is network-first, so no SW bump.
- **Filtering the wall** — four options drafted on the real header as a
  design canvas (chips-as-filter · stage solo · a Showing menu · search
  tokens), recommendation A + D. Kevin's pick decides the build.

## 2026-08-27 — Portola set times: the drop, and what the drop exposed

- **Portola's official set-times posters went up** (site + Instagram,
  Aug 27 afternoon; the crew chat lit up within the hour). Transcribed from
  the 1080px official JPGs by three readers — two independent model
  readers in a workflow plus a third pass — and reconciled box by box: all
  64 sets agreed on stage, start and end; stage membership also matched
  the four official per-stage lineup images. `portola-2026.json` gained
  `days{}` (Sat/Sun, five columns as printed incl. Despacio as one block),
  `status: scheduled`, and one new name (Kaytree, Ship Tent Sun 1:40).
  Every one of the crew's 49 live pick keys is on the grid under the same
  bytes; all 62 names that prod served are still present.
- **The drop exposed two real gaps in the cloud branch it landed on**, both
  fixed with regression tests that fail on the pre-change code:
  1. *A scheduled wall deleted the afters.* `renderWall` rendered only
     `days{}` in scheduled mode — the 38 Afters and 8 Folsom cards the crew
     had been picking on would have vanished the moment set times shipped,
     and the tab bar with them. Now the grid renders the festival days, then
     every remaining `artists[].day` group as card sections (`extraSectionsOf`,
     shared by browse, search and the day tabs), then anything billed on a
     grid day but missing from the grid under EVERYTHING ELSE.
  2. *The persistent data cache was cache-first.* Festival JSONs were moved
     to a version-proof cache on 08-23 (right) but served cache-first
     (wrong for data): a set-times drop reached an online phone one open
     LATE — "app is updated" → open → last week's lineup. Data is now
     network-first with a 4 s budget, cache as the offline answer, and a
     first open with nothing cached waits for the network instead of 503ing.
     Tested against the real `service-worker.js` in a vm sandbox.
- **Validator grew teeth for grids**: grid names must match `artists[]` byte
  for byte (a case-only match is an ERROR — it would split picks), no
  overlapping sets on one stage, no set ending before it starts, and a
  warning for a lineup artist billed on a grid day with no set there. The
  rules key on `days{}` presence, like the renderer, not on status.
- **The pick-key freeze**: `scripts/freeze-pick-keys.mjs` snapshots a live
  festival's names into `tests/fixtures/live-pick-keys.json`;
  `tests/live-pick-keys.test.mjs` fails if any later disappears. A rename
  becomes a visible fixture edit. Portola frozen (81 names). Run it for ACL
  and Seismic the day real people start picking there.
- **Backups before touching anything**: Neon branch
  `backup-2026-08-27-pre-portola-drop` (full DB, point-in-time, no compute)
  plus a JSON export of all 36 crews and Kevin's crew doc in
  `~/.claude/plans/festival-navigator-backups/2026-08-27/` (outside the
  repo — it holds tokens).
- **Two Codex gate rounds over the whole branch diff** (`git diff
  origin/main...HEAD`, high effort, ~9 min each). Round 1: no P0 — every
  live pick key intact — but three P1s and six P2s, all fixed the same
  night: the late-network cache write in the new SW path was fire-and-
  forget (a reaped worker could discard the fresh copy → held open with a
  synchronous `waitUntil`, shell and navigation paths too); three raw
  `localStorage` reads survived the 08-23 hardening and crashed a storage-
  blocked Safari on crew activation (→ every read in `js/` now goes through
  the guarded helpers); Day Image lost Afters/Folsom the moment Portola
  went scheduled (→ it draws from `extraSectionsOf` like the wall); the
  activate-time rescue could delete a device's only offline copy after a
  failed migration (→ an old cache is kept until its festival entries are
  rescued); malformed `days{}` / `stages` could 500 festival-add; TIME_RE
  accepted 13:00 PM; overlap detection missed point-times and would have
  flagged archived Lolla's two genuine simultaneous listings (→ judged on
  renderer-resolved spans, as a WARNING; Portola held to zero); dupe
  detection compared raw labels instead of rendered days. Round 2 verified
  #1–#4 and #10 fixed and the rest partial; the partials closed in one more
  commit (renderer-consistent split, `stages` guard, AM/PM case in
  `timeToMinutes`, navigation lifetime, explicit error on a cold miss).
  **Still Kevin's call**: history from commit `8f4a09d` until `22657b8`
  (which redacted them) carries two email addresses in the Ray checkpoint
  doc, Ray's and Kevin's public one (corrected 2026-10-19: this line used
  to name `66c4eed`, which carries none; the doc itself left the repo for
  Kevin's notes the same day). Rewriting a public branch's history is a
  bigger act than the exposure.
- **Live preview walk** (Playwright, the real Vercel preview, the real
  Neon merge): SAT / SUN / AFTERS / FOLSOM tabs; 64 grid cells; 38 + 8
  section cards with venue · hours; tapping Overmono on the grid repainted
  the Afters Overmono card too and the pick landed in the server doc; SW
  v39 controlling with the persistent data cache beside it. A throwaway
  "Portola 26" crew (member `zz-preview-walk`) was created in the prod DB
  for the walk — delete on Kevin's word.
- 191 → 227 tests (226 pass, 1 env-gated skip). SW v38 → v39. Branch
  `portola-set-times` = cloud branch + v31-polish docs + this.

## 2026-08-23 — Portola Week + Folsom on the board, ACL made drop-ready, a field-hardening gate

- **The Portola board now holds the crew's whole weekend**: the official
  Portola Week program (21 Goldenvoice shows, Thu Sept 24 – Sun Sept 27,
  announced Aug 18) as an AFTERS section and Folsom Street Fair weekend
  (the fair + Horse Meat Disco, Magnitude, PERVERT XXL, DEVIANTS, Real
  Bad 37, BRUT, Disco Daddy) as a FOLSOM section — on the same board, same
  picks. Horse Meat Disco (the crew ask): **Fri Sept 25, Public Works,
  9 PM–3 AM**, verified against multiple listings; a stale 2024 Tixr link
  circulates, the real tickets are at sickening.events. Mechanism: an
  afters appearance is its own artists[] entry; a name matching a lineup
  artist unifies the pick/aura/notes on purpose, and lineup cards learned
  a venue · time sub-label. Friday is conflict-free — that's HMD night.
- **ACL set times ARE out** (week of Aug 17, both weekends) — and NOT
  ingested, on purpose: this cloud session's egress policy can't reach the
  JS-rendered schedule page, and 14 research agents + a 3-agent snippet-
  mining round recovered only the evening headline blocks (~6 of ~30
  sets/day). A 10%-populated grid lies harder than an honest lineup view.
  Instead the two-weekend scheduled SHAPE shipped end to end (per-set
  weekend tags, weekday day keys so day notes survive the flip, one
  weekend on the grid at a time, per-weekend day-rule dates, validator +
  docs + tests) — **pasting the grids from aclfestival.com/schedule is now
  a pure data drop**, with verified evening anchors in acl-2026.json's
  meta.note to cross-check against.
- **An adversarial gate over the sync/offline/multi-user surface** (three
  find lenses, every finding independently re-verified in code; 18
  confirmed, 1 refuted, 36 invariants held). Fixed with regression tests:
  the playlist-entry pending-subtraction wedge (the note-fragment bug's
  twin — reproduced, then fixed atomically); festival JSONs moving to a
  persistent SW cache so a CACHE_VERSION bump no longer wipes every
  festival an offline device had opened (+ a rescue migration); 8s boot
  fetch timeouts (dead festival WiFi = blank page, cache had the doc all
  along); Safari 15.x getting NO sync timeout at all; the blocked-state
  dot honestly staying blocked through unchanged polls; prototype-shaped
  festival ids; storage-blocked boot crash; clientId clobbering pending.
  Deferred with writeups: merge-SQL null semantics, octet_length vs
  JSON.stringify cap mismatch, DIAGNOSE race misattribution, beacon
  re-push leaf revert, poll teardown after leaving a crew, offline-first
  boot.
- 176 → 191 tests (190 pass, 1 env-gated skip). SW v36→v38. Branch
  `claude/festival-lineup-integration-zs0s8l`, preview only — promote is
  Kevin's call. No Codex CLI in the remote container; the gate ran as
  independent adversarial agents instead.

## 2026-07-14 — The identity night: me link → model pivot → fest-first, four gates

- **One overnight session moved the app onto Kevin's real model.** It started
  as "one link that restores everything" (the me link: persons table,
  header-auth API, public pid vs secret token, #p= restore), got live-tested
  by Kevin the same night, and his feedback pivoted the whole IA: **fests ×
  circles × you** — home lists FESTIVALS, a "crew" is a backstage circle (one
  cluster, one link, the consent boundary), and every person is the center of
  their own map (Google+ Circles, remembered right). Direction doc:
  `claude-plans/2026-07-14-fests-circles-you-direction.md`; the confirmed
  visual explainer lives as a claude.ai artifact linked from it.
- **Built and staged in the same session**: fest-first landing (date-sorted
  via new `startsOn` in index.json, "Sep '26" beside each name, past fests
  sinking muted), multi-pick create (name asked ONCE per device ever; boards
  born knowing their fest AND their person), "WHO'S THIS WITH?" deleted the
  night after it shipped, + Add sheet with the recurring-humans picker,
  settings listing YOUR boards instead of the catalog, and connect-once →
  EVERY board badges (badgeEveryKnownCrew sweeps across crews).
- **The staging→prod Spotify hop trap, found by Kevin live**: OAuth's
  canonical-host hop moved him to an origin that knew one crew, and his map
  "disappeared." The hop now announces itself and carries the me link; boot
  absorbs the person quietly (master key stripped in the same synchronous
  frame) and continues into the drill. Verified live on a wiped browser.
- **Four Codex gate rounds, every one earned**: master key in URLs → header
  auth; a TOCTOU in my own race fix caught by the test the gate demanded; my
  ownership guard's two open doors (empty-mirror inheritance, rename bypass);
  re-entrant create minting duplicate circles; batch boards missing the me
  link; a storage read-back that could throw. NO SHIP verdicts are the
  system working.
- Also that night, before all this: the array-eating deepMerge (a sync-
  blocked device from one "harmless" toast) — both JS twins now replace
  arrays like the SQL, with a three-way byte-parity test.
- 175 tests (174 pass, 1 env-gated skip). Staging = v35 across the arc's
  final state; **prod stays at v31 until Kevin promotes** after his
  fest-month shakedown. Phase B banked: merged fest board + join-picker/mute.

## 2026-07-13 — Production promote + Spotify proven live + same-day polish

- The whole v3.1 arc reached production (v14 → v29 in one afternoon, three
  domains, each deploy verified by served CACHE_VERSION — never HTTP 200).
- Spotify's last unverifiable mile closed: Kevin registered the one canonical
  redirect URI, connected live, 6,180 artists scanned, every crew fest badged
  in one pass. Root causes of his "still broken" report were prod being 14
  versions stale + the dashboard field — zero code bugs in the rebuilt flow.
- His first-connect feedback shipped same-day: scan ticker with album covers
  (data was already in the pages — zero extra API calls), playlist card that
  reports where you can see it (old status line rendered below the fold —
  "Make playlist" wasn't broken, it was invisible), collaborative crew
  playlists in the doc (spotify.playlists — members auto-join on connect),
  affinity corner-glow tiers, restored spotifyStats write.
- Verification found the stats write missing by diffing the LIVE crew doc
  against what the drill displayed — the drill was reading local cache and
  looked fine. Check the store, not the screen.
- Also: dead BLOB token removed from all Vercel envs; Codex gained
  network-by-default + a CDP browser bridge (helper/guides/
  codex-capabilities.md) after its sandbox blindness showed in the audit.

## 2026-07-12 (latest) — Spotify flow: connect once, badge everything

Kevin tried the real flow after the finish pass shipped and it was broken: OAuth
`redirect_uri: Not matching configuration`, a confusing two-hop connect with a
second button on a sparse page showing raw client-ID plumbing, and the gear icon
stranded far-left under Lost Lands' long date string. His model was right and the
app wasn't honoring it: connect once, every festival badges, add a festival later
and it just pulls from the library already on the device.

Fixed: the gear pin (a `≥720px` rule stripped its `margin-left:auto` whenever the
header wrapped — verified live on the exact festival from his screenshot), the
connect hop (now one press, `sp=connect` auto-continues on the canonical host
instead of showing a second Connect button), and the core promise —
`badgeAllCrewFests()` reads the library once and badges every festival the crew
has in a single write, and a festival added later self-badges via the existing
`switchFestival` path. The drill itself got rebuilt around one shared
`connectCard` (says what it does, no raw client-ID on the first screen) with the
plumbing folded under Advanced.

5 new tests prove the actual promise: a non-active festival gets badged, a
newly-added one self-badges, badging one never wipes another's, the whole sweep
is one doc write not N. What could NOT be verified this session: the real 3-door
owner-app flow only renders where the Spotify env vars exist (production, not
staging), and the real OAuth round-trip needs Kevin's own login. The
`redirect_uri` error itself was never a code bug — it's one field in Kevin's
Spotify dashboard, queued in NOW.md since earlier today.

Session ended here — usage-limited, switched to Sonnet, wrapped clean rather than
push further. Tests 141 passing + 1 skipped (Neon-only). Rig crew created for
verification deleted; no real crew touched.

## 2026-07-12 (late) — THE FINISH PASS: 86 findings, and what they were really about

A 12-agent audit against the taste rubric: 6 browser walkers (every surface at
390 and 1440, driving a seeded rig crew with deliberately messy data — 5 members
incl. a tombstone, picks at every level, notes at all three scopes) plus 6
code/test/doc dimensions. 86 findings, zero agent failures, 2.7M tokens.

**The pattern:** almost nothing was crashing. Nearly everything was the app
quietly saying something untrue, or quietly losing a tap. That is exactly the
class of bug a green test suite cannot see, and it is why the suite was green.

### Data loss (the only bug that really matters here)
- `saveLS()` swallowed every localStorage failure with a `console.warn`. Quota
  exceeded or private mode → the edit lives only in memory, and the push is 1.2s
  behind it. Lock the phone in that window and the pick is gone, silently. It
  reports now.
- The 1.2s debounce was a grave for a backgrounded tab. `flushOnHide()` beacons
  pending picks on pagehide; we keep pending afterwards (a beacon's reply is
  unreadable) and re-send next boot — safe precisely because the merge is
  idempotent. Sending twice is free; not sending once loses a pick.
- **A 400/413 permanently poisoned the pending queue.** The comment in sync.js
  said "the retry loop stops". It did not: `pollSync` saw `hasPending()` and
  re-armed `scheduleSync()` every 25s, re-POSTing the same doomed payload
  forever and blocking every *other* edit on that device behind it. We now
  remember the exact refused payload, stop asking, and let any NEW edit earn a
  fresh attempt — so there is no dead end to escape. New `blocked` sync state.
- `clearPending()` blind-wrote `'{}'`, re-opening on the clear path the exact
  last-writer-wins race `persistPending()` had been fixed to close. It now
  subtracts only the ACKED leaves, from memory and disk both.
- "Drew" and "drew" forked into two permanent identities. Each client checked
  for it against its own in-memory doc, which cannot see the other phone joining
  in the same breath. The invariant moved to the merge — the only place both
  writes are visible. Checked the live store FIRST: no existing crew holds such a
  pair, or the rule would have bricked every future write to it.

### The SQL was never tested
`jsonb_deep_merge` — the function every concurrency guarantee rests on — was
executed by ZERO tests. "6 of 6 concurrent merges survive" had been a comment,
not a fact, since July, and the suite tested a JS "reference twin" whose own
comments admit it is not what production enforces. The statements moved to
`api/_lib/crew-sql.mjs`; `tests/db-merge.test.mjs` runs **those exact bytes**
against real Postgres via **PGlite** (in-process, no server, no secrets, runs in
CI). 6-of-6 now proven. So is arrays-are-replaced-wholesale — which is *why*
notes must be keyed objects — and every WHERE-clause invariant.
Verified `sql.query()` returns rows the same shape as the tagged template, and
that both statements plan against the real production schema, before shipping the
call-shape change.

### Calibration: don't build on an agent's claim either
An agent called the 256KB doc cap "structurally guaranteed" to be hit and
recommended a compaction subsystem. Queried the live store: the busiest real crew
is **1,643 bytes — 0.6% of cap**. The failure mode was real; the stated cause was
not. No compaction built. Taking it on faith would have meant real complexity and
real risk, at ship time, to solve a problem 0.6% of the way to existing.

### The lies (rubric 8)
Archived-fest banner froze on the *first* archived fest's name (`if (existing)
return`) — the screen calmly saying Electric Forest while showing Lollapalooza.
The day-tab scrollspy watched a 10%-band and any big scroll cleared it in one go,
so the tab said Thursday while you stood in Sunday. Export promised "paste-ready
for Bulk paste" while emitting removed members' picks that Bulk paste refuses.
Search survived a fest switch → "No artists match" over a full lineup. The sync
dot painted `error` gray while the Settings label painted it red.

### The touch floor was a list nobody edits
Three walkers found it in three places, which is the tell it was never three
bugs. The 44px rule NAMED six selectors — and the naming was the bug: every
control added since (chips 26px, "+ ✎" 17px, all of Settings, the whole desktop
day rail) got nothing. It applies to `button` now, so new controls inherit it by
being what they are. Tuned against real geometry afterwards: -5px horizontal made
neighbouring chips (5px apart) overlap across the whole gap — a tap swallowed by
the wrong person's chip is worse than the small target it fixed.

### Docs that cannot lie
The README described an app that had not existed for two releases: a deleted
`js/render/`, an `npm run css` Tailwind step for a framework v3 dropped, removed
API endpoints, the pre-v3 pick vocabulary. `VERCEL_SETUP.md` was a confident
setup guide for **Vercel Blob** — the backend we BANNED for losing writes ("Vercel
Blob is perfect!" it said). Deleted. The durable half is
`tests/docs-truth.test.mjs`: paths must exist, no doc may name an npm script that
does not exist, no doc may present Tailwind/Blob as current, and the festival list
lives ONLY in index.json. All six failed against the docs as they were.

`.gitignore` claimed to ignore `.claude/` while git tracked seven files inside it
— a rule that read as protection while providing none. Codex reviews moved to
`claude-plans/codex-reviews/`; `*.png` now denied by default (a walker run dumped
50 screenshots into the repo root, and audit artifacts can carry crew tokens).

### The Codex gate found two P1s — and shot down my best test
Full write-up: `claude-plans/2026-07-12-codex-finish-gate.md`.

- **The touch-target fix was a hazard.** Settings rows stack with no gaps, so a
  universal `button::after { inset: -15px }` grew every row's hit area 15px into
  its neighbours, and the later-painted sibling wins an overlap. A tap near the
  bottom of "Switch crew" could arm the destructive "Forget this crew". A touch
  fix that hands you a destructive mis-tap is not a fix. Default inverted: real
  `min-height: 44px` (cannot overlap) unless a control opts out; borrowed space
  only where there is room. Verified in-browser — zero overlaps, 31 controls.
- **The sync block never lifted.** The toast promised "they'll sync as soon as the
  crew has room" and nothing ever retried unchanged pending bytes, so a phone
  stayed stuck even after another member freed up room. The app was making a
  promise it had no mechanism to keep. A poll seeing a CHANGED remote doc now
  clears the refusal (bounded: one retry per real change).
- **My concurrency test was a rubber stamp, and Codex proved it empirically** — it
  swapped in the banned pre-lock CTE, reran the six-way Promise.all 50 times, and
  lost zero writes. PGlite is one connection; Promise.all serialises. The real
  test (`tests/db-concurrency.test.mjs`) uses Neon's HTTP driver — one independent
  session per request — and carries a CONTROL asserting the banned CTE *does* lose
  writes there, so the harness is provably able to see a lost write. Without that
  control we would just be trusting a green tick a second time.

And one P0 I caught in my own new code before Codex got to it: `subtractLeaves`
recursed into note objects, so editing a note mid-push sent back `{text}` with no
author/ts — which the server rejects, which the brand-new refusal guard then turns
into a permanently blocked device. Two correct-looking fixes combining into
something worse than either solved. Notes travel whole now.

### Three lessons for next time
1. **The service worker lies to you after a deploy.** Every fix read as "not
   applied" in the browser while `curl | md5` proved the server had the new bytes:
   the old SW was serving its stale cache. It fooled me twice. Unregister +
   `caches.delete()` before believing any browser check.
2. **Green tests are necessary, not sufficient.** The focus-restore fix was
   complete and correct across three files, all tests passed — and it was still
   broken live, because `closeSheet()` nulled the opener it had just been handed.
   jsdom has no real focus model to break. Only the actual browser found it.
3. **A test you cannot fail is a test you cannot trust.** Two of the best things
   here came from proving a test could FAIL: reverting a fix to watch its
   regression test go red, and the CTE control that proves the concurrency harness
   can see a lost write. A green tick is evidence of nothing until you have seen
   it go red for the right reason.

Tests 95 → 136 (+1 skipped in CI: the Neon concurrency test). Rig crew and both
walker-created crews deleted at teardown; no real crew was ever written to.

## 2026-07-12 (evening) — round-2 review + copy pass + finish-pass approved

- Kevin's staging review round: cells re-centered (safe-center keeps the
  clip-proof fallback), person chips switch identity via two-tap confirm
  (pick for who you just added, no settings trip), canonicalHopUrl inverted
  from allowlist to hop-everything-but-canonical (staging OAuth sent Spotify
  a stage redirect URI), one disclosureFold for past fests both places,
  fest-notes strip removed (Notes chip owns it), eq-loader wait states,
  near-opaque sticky chrome, resize re-mirrors the timetable scrollers.
- Spotify Feb-2026 policy landed in the model: 5 authorized users, ONE
  dev-mode app per account, Premium required, endpoint cuts postponed for
  existing apps. The in-app own-app guide (spotifyAppSteps) now teaches the
  real flow incl. User Management; NO staging redirect URI needed by design.
  Kevin's one dashboard task: add fest.kevinhg.com/spotify-callback to MCP HG.
- Copy pass (Opus teammate): full string inventory, zero lying strings,
  "genuinely close" verdict. Tier-1 applied (Export/Bulk paste PICKS —
  vocabulary rule; flavored indeterminate waits; one "How it works") +
  Kevin approved; "Rescan my Spotify" + 404 "YOUR FESTIVALS" applied as
  recommendations; manifest "plan" + Portola example deliberately kept.
- Taste rubric written and APPROVED (claude-plans/2026-07-12-taste-rubric.md)
  — the finish pass closes every surface against it; that arc is next.

## 2026-07-12 — Kevin's notes arc: all 8 notes + sweep, staging born, memory explainer

- **Staging is live: https://stage.fest.kevinhg.com** — its own Vercel
  project (`festival-navigator-staging`) whose PRODUCTION branch is
  v31-polish, so the URL is public (Standard Protection exempts production
  custom domains) while the main project's preview protection stays intact.
  Only v31-polish builds there (ignore-command); Cloudflare A record,
  unproxied. Discovered on the way: custom domains on preview branches AND
  custom environments stay SSO-protected; the per-env `deploymentProtection:
  "disabled"` field stores but the edge ignores it (add-on-gated). The
  dedicated-project pattern is the reliable public-staging recipe.
- **Clear-eyed sweep** (5 Sonnet lenses + adversarial verify + main-loop
  synthesis after the Opus agent hit a schema retry cap; results recovered
  from the workflow journal): honest verdict + findings in
  claude-plans/2026-07-12-v31-sweep-findings.md. Lens grades B-/B-/B-/B-/C+;
  model layer elegant, screen-assembly layer frayed, timetable was the C+.
- **All 8 of Kevin's notes shipped in 5 clusters** (each committed + tested +
  staged): (A) canonical cross-day stage columns + ONE sticky stage strip +
  mirrored horizontal scroll; lane splits contained by border-box; clipped
  names killed (real cause: flex-shrink squeezing the name box — measured
  live); day-rail unified with the dock (avatar + fest name + sync dot).
  (B) back-button truth (bootTokenFor: resume only on cold start), heading ‹
  to the fest list, add-member-on-their-behalf with personal &me= claim
  links + case-insensitive claiming (Drew scenario verified end-to-end on
  staging). (C) sync hardening: 413/400 stop retrying + speak, pushGen kills
  the stale-poll rollback, create-path caps, Slack mrkdwn escape, two-tab
  pending merge; dead artist-info.js deleted. (D) Spotify three-door access
  model (owner app from /api/access?config=1 = main path; request-access
  door; BYO in a fold — api/access.js was already the recordOS-style
  backend), fest-notes strip at the wall top, past-fests weight rebalance.
  (E) legibility per the ground-it guide: util.js became the real shared
  home (5 hand-rolled LS pairs consolidated, unguarded writes fixed),
  el/subviewHead shared, legacy parseBulkLine deleted, comment lies fixed.
- Codex arc gate caught a real P1: the 2-row readability floor could stack
  two time-disjoint short sets — lane math now runs on display extents
  (regression test added).
- Tests 89 → 95. SW v16 → v19. Memory explainer published as a Claude
  artifact (the link/device/cloud story, built in the app's own tokens).
- Browser-walk gotchas banked: the Playwright MCP's evaluate runs in an
  isolated world (page fetch stubs need browser_run_code_unsafe +
  page.evaluate), goto to the same URL+hash is a same-document navigation
  (modules keep state — go via about:blank to truly reload), and SW-origin
  requests bypass page.route.

## 2026-07-12 — Stage-4 audit re-run PASSED + full response pass

- The gate's proof landed: 71-agent re-run (3 viewport walkers + offline
  prober + code finders → review lenses → adversarial verify) against the
  cc37d7d preview found **0 P0 and ZERO of the 73 discovery findings** —
  whack-a-mole broken. 42 new findings (4 P1 / 10 P2 / 28 P3), full list +
  disposition: claude-plans/2026-07-12-v31-stage4-audit-backlog.md.
- Response pass (this session): the repaint boundary now preserves ephemeral
  state — timetable scrollLeft per day, composer drafts (value+focus+caret),
  keyboard focus through card refresh — so a crew member's sync can never
  yank your scroll or eat your half-typed note; scrollspy only observes real
  day headers, defaults to day one, and carries aria-current; sort popover
  clamps to the viewport; OAuth returns land back IN the drill with the
  banked error shown; transient Spotify 5xx no longer nukes valid sessions;
  card accessible names carry crew picks/notes/Spotify; archived disclosure
  is a real button; asymmetric timetable bleed fills wide windows; join gets
  the wordmark; misses/sources/plurals/copy all report honestly; data +
  validator + docs hygiene (Lolla dayMeta, dead fields dropped, activities
  time format enforced, stages[] doc corrected).
- Three infra lessons banked to memory the hard way: workflow args can
  arrive as a JSON string (script now fails fast), Vercel share links die on
  every new deployment (mint after the last push), and preview needed
  DATABASE_URL added to its env scope.
- Deliberate non-fixes flagged for Kevin in the banked backlog: settings
  column width (atlas says 560 on purpose), entry-screen composition, saved-
  fest provenance surface.

## 2026-07-12 — Codex ship gate: fix-first verdict, all 7 findings addressed

- Verdict was 0 P1 / 4 P2 / 3 P3 (clean on data-loss, cross-crew writes, XSS,
  SW core list, OAuth leakage). Fixed: renameSelf now TOMBSTONES the old
  name's picks (Export Likes ghosts + reused-name double-render); rename
  blocks previously-used names entirely (merge can't delete tombstones);
  Spotify setup is open to any member — "lead" is copy flavor, never a gate
  (the first-position heuristic broke when the founder renamed themselves);
  sort control's first arrow press opens without advancing, and the popover
  closes on focusout; join-with-a-formerly-removed-name resurrects explicitly
  (removed:false) instead of entering invisible; wall.js tidies.
- DELIBERATE non-fix (Codex P2-4): switchCrew/leaveCrew leave stale history
  entries; Back after leaving re-opens that crew's link (the join screen).
  That's coherent capability-model behavior (back = reopen the link), and the
  "real" fix needs async history collapse with worse failure modes. Instead
  the router's reconcile is hardened: every layer open/close is individually
  guarded, so a stale key from any old entry can never crash the app.
- Audit re-run infra: preview env lacked DATABASE_URL (the NOW.md standing
  fact, finally connected) — added to Preview scope; server 500s no longer
  render as "you're offline" (13ef1ce). Workflow args once arrived as a JSON
  string (walkers got literal "undefined" prompts) — the rerun script now
  parses string args and FAILS FAST on missing values.

## 2026-07-12 (early) — PWA/SYNC honesty + first-run content

- **PS-3/4/5**: the dot goes gray the instant the radio does (offline event);
  every sync fetch carries a 20s AbortSignal timeout so a hung request can
  never jam isSyncing forever; sync state is ONE observable (sync.syncState())
  — the settings label reads it instead of recomputing from hasPending (which
  lied offline) and shows synced/syncing/offline/sync-error honestly.
- **PS-6**: every hot-path localStorage write in state.js + crew.js goes
  through a quota-guarded saveLS — a full store degrades to memory-only +
  console warning, never a throw mid-tap.
- **PS-7**: manifest orientation lock dropped (landscape timetable reading is
  legit); theme/background colors corrected to the v3 --page (#0C0A14 — they
  still carried the pre-v3 gray).
- **CT-1**: one-time dismissible coach mark on the first wall (pick mechanic +
  long-press + a link into How-it-works). CT-2: research preview shows the
  FULL lineup behind a review fold, source hostnames only when real (no more
  "0 sources"), discard clears state and refocuses, error copy stops promising
  a manual path that doesn't exist. CT-3: empty-state sweep.
- (PS-1/PS-2 shipped with the Spotify commit — same SW file.)

## 2026-07-12 (early) — SPOTIFY: five states, one OAuth origin, honest SW

- **The drill is a state machine now (SPOT-2)**: five explicit states, each
  one sentence + one action. Not-set-up members are pointed at the likely
  crew lead; the lead gets the one-time setup with a how-to fold (redirect
  URI + dev-mode limits); ready state explains what's read and what's never
  posted; connected state keeps stats/refresh/playlist/disconnect; failures
  land IN the app with the reason and a retry — spotify-callback.html banks
  the error and bounces home instead of dead-ending (state 5).
- **One OAuth origin (SPOT-1)**: PKCE runs only on fest.kevinhg.com; the prod
  aliases show "Continue on fest.kevinhg.com" which hops WITH crew + fest +
  an sp=1 flag that reopens the drill after landing (sessionStorage is
  per-origin — the dance can't span hosts). ⚠️ Kevin action queued in NOW.md:
  register https://fest.kevinhg.com/spotify-callback in the Spotify dashboard.
- **Config is correctable (SPOT-3)**: the crew app row shows the masked id
  with Change + two-tap Clear in both ready and connected states.
- **SW honesty (SPOT-4 + PS-1/PS-2, pulled forward)**: cross-origin requests
  are no longer touched (cache-first api.spotify.com made every re-scan one
  scan stale); core shell install is ATOMIC (addAll — no more offline-ready
  claims over a half-cached shell); navigations are network-first with cache
  fallback so a stale shell can't pin. v14 → v15.
- **Badges follow the library, not the fest (SPOT-5)**: applyAffinity MERGES
  (a per-fest apply used to wipe other fests' badges locally) and fest
  switches auto-badge from the cached scan — no rescan. Playlists keep the
  UI's one-track-per-artist promise (SPOT-7). SPOT-6 (access requests)
  consciously parked — dashboard allowlisting is Kevin's fast-follow.

## 2026-07-12 (early) — NOTES + SET-TIMES: the experience classes

- **Notes**: one scope sheet serves artists AND days (NT-2 — day headers carry
  a ✎ chip with count); notes are editable and deletable through the tombstone
  model (edit keeps id+ts so order holds; the server's id-prefix rule already
  means only your own) (NT-3); pins work in every surface (NT-4); sheets get a
  real close ✕ and the grabber actually swipes down to close (NT-5). The
  all-notes view is the notes HOME (NT-1): festival composer first — present
  even (especially) in the empty state.
- **Set-times**: the below-grid activity list died — activities and any set
  with an unknown stage (previously silently DROPPED) live in one neutral
  "EVERYTHING ELSE" column, chronological (ST-2). Day rules show real dates
  from dayMeta (ST-4). Archived fests carry a memory banner (ST-5).
- **Weekends (ST-3)**: fests with W1/W2 artists get a Weekend view (Both/One/
  Two, persisted per fest per device); W1/W2-only artists carry a quiet tag in
  Both view so a wrong-weekend must can't sneak in. Verified live on ACL.
- **Data honesty (ST-6)**: Lolla '25 got its year + dates back (file + index);
  the validator now warns on archived fests missing either, and on combined
  day strings that won't split (comma dropped from the separator set — commas
  live inside single-day labels like Lost Lands' pre-party days).

## 2026-07-11 (night) — FLOWS 5–13: joins that can't strand, settings with two doors

- **FLOW-5**: js/name-rules.mjs is now the ONE name rule — client forms and
  the server validator import the same module (drift impossible; parity test
  probes 17 names incl. the classic O'Brien). Join's first write happens
  BEFORE entry: the server's answer reaches the joiner as form copy, never as
  a forever-gray sync dot; offline falls back to local-first join.
- **FLOW-9/13**: create is two real steps (pick → NOW YOU with chosen-fest
  chip in accent border; past fests reachable in a muted section with PAST
  badges). Enter submits every entry form.
- **FLOW-10**: the join screen names the FESTIVAL (from &f= or the doc stamp),
  in the fest's accent, with "with <crew>" under it — verified live.
- **FLOW-7/12**: post-create share moment (dialog with the URL VISIBLE +
  copy + native share); settings share falls back to clipboard on non-abort
  failures; the crew door prints the invite link permanently.
- **FLOW-8**: person chips are presence display only — identity switching is
  an explicit Settings action with a toast.
- **FLOW-6/11**: settings has the spec's two doors. CREW: rename (validated),
  members, visible link, Switch crew (landing), two-tap Forget-on-this-device
  (device-local; back can undo it via history — that's honest). YOU: switch
  identity, self-rename (new person + tombstone + picks/affinity migrate
  through additive merges; old notes keep the old byline), 24-board color
  picker with taken colors disabled.

## 2026-07-11 (late evening) — DESKTOP + A11Y foundations: the app gets a desktop body

- **Tokens** (design-direction doc): fluid type scale --fs-display/screen/day/
  card/body/micro, --shell-max 960→1080 @1100, --sp-gutter clamp. AX-3 contrast
  retune COMPUTED (scratchpad script, WCAG math): --text-tertiary #5D5578
  (2.84:1) → #877FA4 — same hue/sat, ≥4.5:1 on all three surfaces (worst 4.61).
  aura.js subColor follows (text legibility, not gradient math). Taste-pass
  note: tertiary now sits near secondary — watch the gray ladder.
- **A11Y layer**: cards are role=button + tabIndex + Enter/Space + pick level
  in the accessible name (AX-1); one :focus-visible language, inline
  outline:none purged (AX-2); sheets are real dialogs w/ focus trap + restore
  (AX-4); labels on every input (AX-5); 44px coarse-pointer hit areas via
  ::after + dock tabs scroll-safe centering (AX-6); settings rows/toggles are
  named buttons (AX-7). prefers-reduced-motion rides the low-power path.
- **Desktop body**: sticky day rail ≥720 (YOU ↑ + Anton micro tabs, shared
  scrollspy with the dock — one observer, two containers) (DT-1); sheets
  become centered dialogs ≥720, 150ms fade+scale, reduced-motion kills it
  (DT-2); wall grid auto-fills ~176px columns (DT-3); entry screens center
  via margin-block:auto overflow-safe (DT-4); the timetable goes FULL-BLEED
  ≥720 with rail aligned to the shell edge — body overflow-x:clip makes
  horizontal page scroll structurally impossible (DT-5); hover ✎ chip on
  fine pointers, keyboard-reachable (DT-6); native select replaced by
  js/v3/sort-control.js — chip + popover listbox, arrows/Enter/Esc/typeahead
  (DT-7).
- Verified live at 1440 + 390 on the Audit Rig crew (localhost vercel dev,
  which — correction to earlier note — has FULL cloud env: /api works against
  real Neon; the "deleted crew" toasts in smoke were genuinely-deleted test
  crews, correct behavior). Browser-back closed an open dialog in the real
  browser with the #g= link intact (FLOW-2 live check).

## 2026-07-11 (evening) — CORE class (18) + FLOW-2/3/4 + ST-1: the broken-behavior sweep

- **Cards**: refreshCard now reproduces the original render exactly — placement
  styles copied, render opts stashed in dataset (CORE-1: set-times vanish);
  renderCard renders its time line (CORE-3); long-press hardened with
  pointercancel + isConnected (CORE-15); a pick repaints every sibling card of
  a multi-day artist. groupByDay splits "Saturday & Sunday" into real days
  against known day names — wall sections and dock tabs share the logic (ST-1).
- **Set-times**: hour rail moved OUTSIDE the horizontal scroller (sticky-in-grid
  is a no-op — a grid item's containing block is its own area), rail + grid
  share one rows template (CORE-2). Search in a scheduled fest renders per-day
  chronological results with stage · time on each card (CORE-4); the sort
  control hides in timetable view rather than silently no-op (CORE-5 — a
  timetable has one true order; search results sort by time).
- **Sync honesty**: applyRemoteDoc's visible slice now includes notes + meta
  (CORE-6); open sheets repaint on remote change (CORE-16). NEW from smoke
  testing: crew-gone now requires the API's own JSON 404 — a platform/routing
  404 (broken deploy, stale SW) must never wipe remembered crews.
- **Navigation (FLOW-2)**: js/v3/router.js — history-backed layer stack
  (settings / drills / sheets), back closes top layer, forward re-opens,
  refresh restores, Escape = universal back, #g= survives. Pure diff logic
  unit-tested with a simulated session history.
- **Lost states**: bad/expired links get a real screen with paste-a-link
  recovery; dead crews are forgotten with a toast (FLOW-3). Boot has an error
  boundary + global no-screen-visible net (FLOW-4). Offline fest-switch loads
  before persisting; boot falls back to a loadable fest with a toast (CORE-12).
- **Tools**: bulk paste is an integrity gate — strict level labels, lineup-only
  artists recorded under canonical spelling, migration-gate blocks the whole
  batch, every skip reported (CORE-8). Day image rebuilt: offscreen fixed-width
  render per day, real error surfacing (CORE-7 — old path shipped 0-byte PNGs).
  Pick counts use picksFor, dropping tombstones (CORE-13).
- **Misc**: custom fests can't shadow canonical ids (client guard at save +
  read — server-side guard deliberately skipped: token holders only hurt their
  own crew's view, and read-time canonical-wins makes shadowing impossible)
  (CORE-9); empty-lineup fests keep the notes composer (CORE-10); add-festival
  save try/catches (CORE-11); Spotify Client-ID save double-writes + re-renders
  the drill (CORE-14); honest no-button toast + migration banner w/ retry
  (CORE-17/18).
- Tests 63 → 87 (jsdom added as devDependency for DOM regressions).

## 2026-07-11 (evening) — v3.1 fix phase begins: FLOW-1 (the P0) on v31-polish

- Branch `v31-polish` off main. FLOW-1 fixed per the decided hybrid: share
  links now carry `&f=<festId>` (crewLink + festFromHash, captured at boot
  before enterApp's replaceState strips it), and `meta.inviteFestId` — the one
  carve-out from the doc-shape freeze — is stamped at crew creation and
  refreshed on Share invite, through the normal validated merge path.
- activateCrew takes the hint only when the device has no saved fest for that
  crew (returning devices keep their own context); unknown ids fall through to
  the old default. Validator: meta accepts exactly name + inviteFestId.
- 7 regression tests in tests/invite-context.test.mjs, incl. an end-to-end
  check that recordInviteFest's overlay passes validateIncoming. 63/63 green.

## 2026-07-11 (afternoon) — v3.1 discovery: audit-first, findings banked

- Kevin's morning pass found ~10 real problems the overnight gates missed
  (incl. a set-times vanish bug and broken Spotify OAuth) → run restructured
  audit-FIRST at his direction: "don't play whack-a-mole; robust, top to
  bottom." His findings became the calibration set for the machinery.
- Discovery engines: (1) 54-agent design-audit workflow — 3 Playwright walkers
  on prod at 390/768/1440 as throwaway crew "Audit Rig" + code finders +
  reviewer lenses + opus dedupe + adversarial verify → 34 confirmed findings
  in 8 classes (claude-plans/2026-07-11-v31-backlog-workflow.md); (2) blind Codex gpt-5.6-sol
  whole-repo UX pass → 51 findings (claude-plans/2026-07-11-codex-v31-ux-review.md).
- Calibration: 15/16 of Kevin's findings independently rediscovered. One
  structural miss (Spotify redirect — rig had no Client ID, walkers died one
  step early); lesson: Stage-4 re-run must seed a Client ID + walk offline.
- Cross-model headline: both engines independently flagged the same P0 —
  invites lose festival context on new devices (joiner lands on Lost Lands).
- Merged, re-judged, sequenced: claude-plans/2026-07-11-v31-backlog.md — 1 P0 / 24 P1 / 32 P2
  in 9 fix classes. Supporting docs shipped same run: docs/user-flows.md (the
  executable spec — mismatch is always a finding), design direction, fix-phase
  grounding (hg-save-it lens), frontend-design skill installed to hg-agents.
- Deliberate boundary: ZERO app-code edits this session — findings cite
  file:line against a stable tree; the fix phase starts from a cleared
  context reading the banked docs (NOW.md has the read order).

## 2026-07-10 (overnight) — v3 SHIPPED TO PRODUCTION (main)

- Full arc in one overnight run: P0 grounding -> P1 design system -> P2 data
  layer (Codex gate: 3 P0s fixed structurally) -> P3 all screens (walk gate)
  -> P4 festival-add API -> P5 SW v13 + living favicon -> P6 final gate +
  live migrate integrity -> merge to main -> production -> all three real
  crews pre-migrated to v4. Morning report:
  claude-plans/2026-07-10-v3-morning-report.md.
- Review economics that worked: bank-as-you-go reviewer files (two reviewers
  "vanished" from the registry but were merely slow — both delivered), gates
  at phase boundaries, every finding dispositioned same-night with the fix
  cited back to its finding number.
- The guard + classifier stack worked as designed: blocked a CREATE TABLE on
  an ON DELETE CASCADE word-match, then correctly refused a credential-
  materializing workaround — table creation deferred to Kevin rather than
  routed around. Layered defenses > my in-the-moment reasoning.

## 2026-07-10 (overnight) — v3 P3: THE WALL SHIPS (branch `v3-design`)

- index.html replaced wholesale with the v3 shell (landing 21a, join 21b,
  wall 21c). js/v3/app.js orchestrates boot -> join -> wall; js/v3/wall.js
  renders day sections of aura cards from live picks (model.js reads), owns
  the tap cycle (0-4-0 with undo toast on the 5th tap), search/sort, and the
  dock scrollspy (IntersectionObserver). Legacy person colors map onto the
  24-board deterministically (old palette position -> board slot, no writes).
- sync.js: sv:4 semantics declaration on every push; requestMigration() calls
  the server-side op; setSyncStatus feeds both dots. All doc-derived strings
  render via textContent (gate rule).
- LIVE-VERIFIED on the branch API (vercel dev :3111 + throwaway v4 crew):
  join -> claim -> 117-artist wall -> tap x5 = alpha ladder/must-pill/clear+
  toast in the DOM -> server doc shows level 4, v:4, sync online. The one
  test hiccup was the July-7 service worker still controlling old tabs —
  expected; skipWaiting converges on the second load.

## 2026-07-10 (overnight) — v3 P0+P1+P2: grounding, rig, design system, data layer (branch `v3-design`)

- **P2**: doc v4 semantics (picks 0-4, keyed-object notes, spotifyStats,
  colorIndex) + version-aware client reads. Codex gate (blocking) found 3
  P0s; all fixed STRUCTURALLY: migration moved server-side (?op=migrate, one
  atomic SQL transform, v never client-writable), note ids must carry their
  author prefix, sv:4 semantics declarations with SQL choosing the mapped
  delta for stale clients. 56/56 tests incl. concurrent-notes both-orders.
- **P4 core**: /api/festival-add — Gemini search-grounded research ->
  validated candidate + sources -> user-confirm -> crew-private upsert.
  Festival rules extracted to api/_lib/festival-rules.mjs (single source of
  truth with CI validator). custom_festivals DDL deferred to Kevin (guard
  false-positive on ON DELETE CASCADE; classifier rightly blocked the
  workaround).

- **P0**: four foundation docs deep-read → distillation in the grounding doc;
  compaction hooks + Neon destructive-op guard installed and behavior-tested;
  design atlas read in full → `assets/v3-tokens.css` + `claude-plans/
  v3-inventory.md`; @vercel/blob + migrate-legacy.mjs deleted (prod deps = 1);
  Anton/Inter self-hosted (Inter as one variable woff2); CI now runs on all
  branch pushes.
- **P1**: `js/v3/palette.js` (24-board from the design project's 12a AURA,
  canonical first four; stable colorIndex) + `js/v3/aura.js` (pure-function
  port of the atlas renderVals — 9 tests pin the EXACT gradient strings) +
  `assets/v3.css` (every component: cards/cells, corners, chips, toolbar,
  sheet, dock, settings, notes, segmented, toggles) + `gallery.html`
  exercising the production stylesheet with atlas-verbatim data. Verified in
  Playwright: computed backgrounds match the engine, self-hosted fonts load,
  full-page screenshot eyeballed against the atlas.
- Palette nuance worth remembering: slot 3 is the README's curated green
  hsl(150,70%,50%), NOT the board's naive 150-bright — greens at 90% sat fail
  the 0.5-alpha-on-#141021 legibility rule.

## 2026-07-09 — Data archaeology + archive fests (branch `rescue-and-archives`)

- **Root-caused the "missing EF saves"**: the legacy blob was clobbered to 402
  bytes at 09:10:14 on Jul 7 — sixty seconds before `migrate-legacy.mjs` ran —
  so the migration's byte-for-byte verify faithfully copied an already-emptied
  doc. The 3 surviving picks were all that reached Neon. (The Blob write-loss
  failure mode, again; it destroyed real data before the ban was written.)
- **Recovered Lollapalooza 2025**: two independent survivors — `lollaSelections`
  in Chrome Profile 2's LevelDB (10 artists/17 picks, read via classic-level on
  a copy) + the Aug-2025 blob (4 more artists). Union validated against the
  shipped lineup (0 orphans), written as new crew "Lolla 2025" (6 people,
  21 picks, verified leaf-by-leaf). Token in chat only — repo is public.
- **recover.html**: self-serve rescue page for device localStorage (all key
  generations: `fn_data_v2`/`fn_pending_v2`, `lollaSelections`,
  `fn_spotify_libmap_v1`). Preview → merge via existing `/api/crew` → read-back
  verify; EF id remap, tombstone drop, unknown-people skip, never-lower rule.
  E2E-tested with Playwright against a throwaway prod crew (then deleted via
  Neon). Exists because phones that synced at EF still hold the crew's picks.
- **Three archived festivals** researched + adversarially verified (6-agent
  workflow, ~766K tokens): `ubbi-dubbi-2026` (50 acts; Day 2 weather-cancelled
  mid-event), `wicked-oaks-2025` (68 acts; 4 announced-but-cut excluded),
  `acl-2025` (124 acts, day + W1/W2 flags; final performed lineup incl. Killers
  headliner swap). Principle: final published set times are truth.
- **Learned the level semantics**: 1=Nice to See, **2=Highlight, 3=Must See**
  (`js/ai.js:84`, tap cycle `js/app.js:423-425`) — don't assume 2=Must.
- **Security**: The Crew's token is in this public repo's git history (NOW.md).
  Removed from HEAD; rotation queued as Kevin's decision. New rule in project
  memory: grep for `#g=` before committing docs.
- SW cache v11→v12 (tailwind.css grew recover.html's classes).

## 2026-07-07 — Prime-time build (P1–P7, one session)

- **Crews shipped**: capability-link model (160-bit token = access), landing/join flows,
  per-device "me", crew switcher + share button. Legacy global doc migrated into Kevin's
  crew (verified byte-for-byte, twice) and `/api/selections` retired with a 410.
- **Storage pivoted mid-build, on evidence**: Vercel Blob (plan A) measurably lost writes —
  eventually-consistent reads even with cache-busting (stress test: 3/6 stale, 1 write gone
  permanently). Rebuilt on Neon Postgres: single inline atomic `UPDATE` via
  `jsonb_deep_merge()` (source: `db/schema.sql`). A CTE draft lost 2/6 concurrent merges
  (snapshot-before-lock); inline survives 18/18. Do not reintroduce a CTE read.
- **Festival model v3**: per-festival JSON + validator + importer; sortable artist list view
  for lineup-only festivals (ACL weekend filter); overlap-aware grid lanes replace the
  "also happening" workaround (activities list stays, data-driven). Six 2026-27 festivals
  researched from official sources and loaded.
- **Spotify via PKCE**: per-crew Client ID, zero server secrets, tokens device-local,
  library scan → per-person badges, playlist-from-picks on the member's own account.
  Verified to the OAuth boundary; live round-trip needs Kevin's allowlisted app.
- **AI hardening**: raw-prompt `/api/gemini` deleted; structured `/api/optimize`; shared
  per-IP rate limits + same-origin checks; AI HTML passes a tag whitelist.
- **Reviews**: two Codex passes (first hung, respawn delivered) + a background security
  review + a final 4-dimension workflow fan-out. All confirmed findings fixed same-day:
  prototype-pollution key handling, compressed-vs-text size gate, outgoing-crew flush on
  switch, boot re-entrancy guard, offline-join cache fallback, escaping gaps.
- **Gotchas that cost time**: `vercel dev` doesn't serve files created after start (restart
  it); the Write tool serialized literal `\x00` bytes twice when regex escapes were meant;
  old CLI's `--yes` created a stray project from a wrong cwd (cleanup: Kevin deletes
  `festivals` project in Vercel dashboard).

## 2026-07-07 — Prime-time build kickoff (P0)

- Grounded in hg-ground-it four-doc pass; plan at `claude-plans/2026-07-07-prime-time.md`.
- Verified external constraints from primary sources: Spotify dev-mode = 5 users/app + owner Premium (Mar 2026); Vercel Blob Hobby = ~5GB / 100K simple / 10K advanced ops per month, pause-not-bill.
- Decisions locked with Kevin: capability-link crews (no accounts), Spotify via PKCE with per-crew client IDs (zero server-held secrets, playlists on the member's own account), stay on Vercel.
- Known defects to fix (found in code read): del-then-put data-loss window + write race in `api/selections.js`; world-writable global doc, CORS `*`; `/api/gemini` = open LLM proxy; Kevin-only baked Spotify affinity; no lineup-only view; grid cannot render same-stage overlaps (the real reason the "also happening" list exists).
- Branch `prime-time` created; durable-build state files + compaction hooks installed.
