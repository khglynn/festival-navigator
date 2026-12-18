# festival-navigator — agent notes

**Start here:** NOW.md says where things stand (one screen); then the laws
below. Specs and plans are indexed in `claude-plans/README.md`; the
off-season list is `BACKLOG.md`.

Non-inferable facts only (the code answers everything else — read it). The
incidents behind these rules are in DEVLOG.md; search it by the date.

- **v3 design system**: static tokens in `assets/v3-tokens.css`, screen map +
  aura algorithm in `claude-plans/v3-inventory.md` — look values up, never
  invent them. Styling is hand-written CSS (`assets/v3.css` for components):
  no build step, no framework (Tailwind was dropped in v3; there is no
  `npm run css`). UI vocabulary is exactly: picked / must / notes / fest.
  Pick levels are 0–4 (0 tombstone, 1–3 picked at alpha .5/.75/1, 4 must);
  legacy v3-doc levels map 1→1, 2→2, 3→4 at read time (old "Must See"=3 IS
  must — labels, not alphas, carry the semantics). Never a music-note glyph
  (Spotify is the green pill). Notes are stored as keyed objects, never
  arrays (jsonb_deep_merge replaces arrays — an array eats concurrent notes).

- **The festival accent (`--fest`) appears in exactly FOUR places**: the fest
  name, the active day tab, stage headers, and the current-fest border in
  Settings. Anything else that wants to look selected or "ours" uses
  `--brand`. (It once crept into seven places, including the loader shown
  while a crew is being created, before any festival was chosen.)

- **One card column, one token.** `--col-w` in `v3-tokens.css` is the width of
  every card column on the wall — the stage grid's, the sticky strip's, and the
  venue stacks' — so a set card and an afters card are never two widths. It is
  an absolute length on purpose: a percentage in a custom property resolves at
  the USE site, which is how one rule produced 158px in the grid and 178px in
  the stack. Don't write a second number; the grid not filling a wide window is
  the intended cost (it is a horizontal scroller, MODEL-V4 §3a.1).

- **A note is written where you are standing, and nothing rolls up.** Four
  targets: the festival, a DATE (ISO), a SECTION ON a date
  (`<iso>|<section label>`, e.g. `2026-09-25|Folsom`), an artist. The doors are
  the room heads — one line per room, `SAT PORTOLA` / `SAT AFTERS` (2026-09-23,
  `claude-plans/2026-09-23-one-line-heads.md`): the festival's head on a date
  opens that DATE, a section's head on a day opens that section on that date,
  a Late nights head opens its date — and the card's zoom. Real buttons,
  nothing added to them but the hit; each whisper sits directly under the head
  that opens it. A date with no festival room (Portola's Thu/Fri) has no date
  door. A `Folsom · Friday` note never appears or counts under `Friday`.
  Legacy keys (a weekday label, a bare section) are READ, never written: no
  migration, no rename, the freeze untouched. The all-notes sheet lists only
  targets that have notes — it is not a set of doors (MODEL-V4 §3a.3).

- **The two bottom corners share one line, and a card that is too narrow for
  both gives way in the order `js/v3/aura.js` GIVE_WAY names** (2026-09-23):
  your meter on the left, everyone else's marks on the right — the crew
  corner never carries you, so its "+n" is other people. The fit's FIRST
  GUESS is a width table in aura.js that mirrors `assets/v3.css` (chip
  padding, type sizes, Inter's digit widths); then wall.js reads back what
  each card really drew and gives way further wherever the corners crowd,
  and refits when a late font lands — because Linux draws Inter wider and so
  will real phones. Keep the table close anyway (a good guess is one pass);
  `tests/browser/meter-contract.test.mjs` measures every card in a real
  browser, including a run with wider glyphs than this engine draws.

- **The 44px touch floor is applied to `button`, not to a list of selectors.**
  It used to name six, and the naming WAS the bug — every control added after
  those six silently got nothing. If you add a control, it inherits the floor
  by being a button. Do not go back to enumerating. Cards are excluded on
  purpose (expanding them steals taps from neighbouring picks); the narrow
  *glyph* buttons get a wider horizontal upgrade, and that list only ever
  upgrades — forgetting to add to it still leaves a control safe.

- **The model is fests × circles × you (2026-07-14):** the UI is
  festival-first; a "crew" is internally a circle — one cluster, one link,
  the consent boundary — and the word barely surfaces. Two laws with teeth:
  (1) nobody ever sees people in circles they're not in — suggestions may
  rank what a person can already see, never expand it; (2) mute/hide is
  viewer-side only (device/person record), NEVER written to the shared doc.
  Direction doc: `claude-plans/2026-07-14-fests-circles-you-direction.md`.
- **The person token is a master key** (its doc lists every crew token): it
  reaches the server ONLY in the `X-Person-Token` header — never a query
  param (platform logs), never in a crew doc (crew-readable). The one link
  that carries it is the me link (`/#p=`, stripped from the address before
  boot's first await), and that is the one person-token link the iOS app
  takes (Kevin's pick, 2026-12-18, so someone who used the site first
  arrives in the app as themselves); every other link with `p=` stays in
  the browser.
  Crew docs carry the public `pid` only; PID_RE/TOKEN_RE length ranges are
  deliberately disjoint so one can never pass as the other.

- **Crew store is Neon Postgres**, project `floral-meadow-70237530` (Kevin's
  personal org). Merges MUST stay a single inline atomic `UPDATE` through
  `jsonb_deep_merge()` — a CTE-based read merges against a pre-lock snapshot
  and measurably lost 2/6 concurrent writes (2026-07-07). Schema source of
  truth: `db/schema.sql`.
- **The merge SQL lives in `api/_lib/crew-sql.mjs`, and that is deliberate**:
  `tests/db-merge.test.mjs` executes THOSE EXACT BYTES against a real Postgres
  (PGlite — in-process, no server, no secrets, runs in CI). If you change the
  merge, change it there, and the test follows automatically. Never re-type
  the SQL into a test — a test against a copy passes through exactly the
  regression it exists to catch (the suite once tested a JS "reference twin"
  that production never ran).
- **Files in notes** (2026-12-18, `claude-plans/2026-12-18-pins-photos.md`):
  bytes go phone to private store and back on links `api/file.js` signs for
  that crew; there is no public address and no other door. The note's `file`
  is numbers, never a URL. Where a photo was taken never leaves the phone:
  `js/v3/attach.js` draws it again (a video is cut box by box) and refuses
  what it can't, never sends it as it was. A note goes to the crew only after
  its file has landed (`js/v3/outbox.js`). A pin is the crew's, kept beside
  the notes (`festivals[fid].pins`), because only an author may write a note;
  an unpin writes `on: false`.
- **Active member names must be unique case-insensitively.** "Drew" and "drew"
  are one person to every human and two forever to the document, splitting their
  picks down the middle. Enforced in the merge's WHERE clause (the only place
  both concurrent writes are visible) as well as in validateMergedDoc.
- **Vercel Blob is banned for the crew doc.** Its read path is eventually
  consistent even with cache-busting query params; rapid merges lost writes
  outright (measured 2026-07-07). Files in notes live there because each is
  written once and never changed.
- **Sync states are online / syncing / offline / error / blocked.** `offline` is
  gray because it is a state, not a fault (you are in a field; we expected this).
  `error` and `blocked` are red because a human is needed. `blocked` means the
  server understood us and said no — a deterministic rejection, so re-sending the
  same bytes is pointless; sync.js remembers the refused payload and waits for a
  NEW edit rather than re-POSTing forever.
- **Docs cannot lie any more, and that is enforced**: the present-tense docs
  (README, CLAUDE.md, this file, and NOW.md's size and paths) are asserted
  against the code they describe by `tests/docs-truth.test.mjs` — read it for
  the current list rather than a copy here, which is the drift this bullet
  keeps inviting. Two of its rules bind whoever writes THIS file: NOW.md
  stays a one-screen cursor (the test holds the cap), and every repo path
  NOW.md or AGENTS.md cites in backticks must exist. Keep this file under
  ~24 KB: Codex reads at most 32 KiB of it. History files (DEVLOG,
  claude-plans) are exempt — they are supposed to talk about what we
  dropped.
- `vercel dev` does not serve files created after it starts, and can serve
  STALE copies of edited files too — when in doubt, restart it, and verify
  with `curl | md5` against the local file. It also refuses to run if
  package.json has a `dev` script that calls `vercel dev` (recursion check),
  which is why there is no `dev` script. Local `vercel dev` pulls the REAL
  cloud env (DATABASE_URL included) — localhost /api hits the production
  Neon DB; treat writes accordingly.
- **The service worker will serve you a stale app while you are testing.** After
  deploying, a browser that already has the old SW keeps serving the OLD cached
  JS/CSS even though the server has the new bytes. `curl | md5` says the
  server is right; the browser is lying. Unregister + `caches.delete()` + hard
  reload before believing a browser check. **Even with the SW gone,
  hash-only navigations (`#g=…` → `#new`) keep the page's module map —
  edited JS only reloads on a REAL document load (hop via about:blank), and
  the ES-module cache also survives `Network.clearBrowserCache`.**
  **After any cached-asset change run `node scripts/sw-stamp.mjs`** — it bumps
  `CACHE_VERSION`, writes the same number into index.html's `fn-build` meta
  (the build a crash report names when no worker controls the page), and
  writes `ASSET_STAMP` (a hash of every APP_CORE file);
  `tests/app-shell-complete.test.mjs` recomputes it, so a stale stamp is a red
  build. A released version is never re-stamped with `--keep` (the worker's
  repair proves copies against it). **APP_CORE is written only by install's
  addAll or a repair that first proves the whole set**, never one unproven
  file: a lone write can be another build's bytes (v116).
- **Staging (stage.fest.kevinhg.com preview deploys) shares the PRODUCTION
  DATABASE_URL** — verified empirically 2026-07-14 (a person row created on
  staging was deleted through the prod Neon connection). Staging writes are
  prod writes; test with throwaway crews/persons and delete them after. The
  staging project is paused and skips builds (2026-10-28); give it its own
  database branch before anyone unpauses it.
- **Node tests are blind to two browser rules** (both bit on 2026-08-27,
  three Codex rounds and 256 green tests deep): (1) WebIDL receivers — a DOM
  global stored on an object or record and called as a method
  (`hold.clearTimer(id)`) throws "Illegal invocation" in every browser and
  nothing in Node; store arrow wrappers, never the bare function. (2)
  Storage GETTERS throw — Chrome with site data blocked raises SecurityError
  from `window.sessionStorage` itself, and `typeof sessionStorage` does not
  guard it; every touch of a storage object, the getter included, sits in a
  try. The suite carries receiver-strict and throwing-getter stubs now, but
  the defence with teeth is a real-browser walk (a Sonnet teammate, real
  pointer input, never `element.click()`) before any promote.
- **A CDP touch flick leaves a fling**, so a quick tap after it only stops
  the coast (Chromium on Linux drops that click): end the drag with the
  finger still, as `tests/browser/guest-tap-route.test.mjs` does. To chase
  a CI-only flake, log every input in a copy of the test, throttle the CPU
  (CDP `Emulation.setCPUThrottlingRate`) and bisect across builds on a
  quiet machine; another agent's browser run alongside gave false results.
- **"Nothing is moving" is not "at rest."** The app settles things in an
  animation's `finished`/`onfinish`, in page timers and on `scrollend`
  (a step takes `.stepping` off, NOW's pulse plays), and a busy runner
  delivers all of them late: a read after `motionDone`, a fixed sleep or a
  run of still frames lands in between (WebKit tells the page where a
  glide is only every few frames). Wait for the state the app or the
  engine sets at rest, never a beat. `lateStarts` in
  `tests/helpers/browser.mjs` reproduces the runner on any machine, each
  switch's story beside it: `LATE_ANIMATIONS_MS=700`, `LATE_FINISH_MS=200`
  (not 350: the step's own backstop lands first), `LATE_WHEEL_MS=450`
  (WebKit only; scroll with `wheelLands`), `LATE_GLIDE_MS=1000`,
  `LATE_CLICK_MS=300`. And `page.waitForFunction` never waits on an async
  check (a Promise is truthy): use `waitForAsync`.
- **Browser history is shared state the app cannot fully own** (2026-09-26).
  Entries older builds wrote live on friends' phones, two visits to one URL
  are two real places, a native link bypasses the router, and "skip the
  dead entry" can step out of the app. So a menu or popover takes no entry
  of its own: the Show menu has none (v93 spent four review rounds on Back
  bugs before cutting its entry). Layers Back must close (Settings and its
  drills, the note sheets) ride one designed model, `js/v3/router.js`, and
  the join shelf keeps its own entry; anything new that Back must close
  joins the router with those four cases as its tests, not a patch
  mid-release.
- **This repo is PUBLIC.** A crew token (`#g=…`) IS the credential for that
  crew's data. Never commit one; scan before every commit with `&&` (never `;`,
  which runs the commit even when the scan trips). `.gitignore` denies images
  by default and allowlists only what actually ships — read the file for the
  list — because an audit run once dumped 50 screenshots into the repo root.
- **`js/errlog.js` is the only door out (v88, 2026-09-24).** An error leaves
  the phone as one PostHog `$exception` built field by field there, queued on
  the phone, sent through `/fn-i/batch` (a vercel.json rewrite, key in
  index.html's `fn-report-key` meta). No analytics SDK, no autocapture, no
  replay: every SDK records `location.href`, which here carries
  `#g=<crew token>`, and click text, which carries names. The one outside
  script, Vercel's page-view count (v117, `countVisits`), loads from there
  on the production hosts only, and `visitEvent` cuts every URL it sends to
  origin and path. An error goes
  through `record()`, whose scrubber cuts tokens, queries, hashes and quoted
  snippets; usage (v108) goes through `track(name, props)`, which takes only
  what its allowlist `USAGE` names — every value a boolean, a bounded number
  or a word from its list, never free text — and drops the rest.
  `tests/usage-track.test.mjs` fails if a `track()` call and the list
  disagree. A new event is a line on that list, never a string from the
  page. The public pid and the name in the crew may ride along (Kevin,
  2026-09-24); note text and artist names never. One switch covers all three
  ("Send crash reports and usage to Kevin"); Off and Stay offline are read
  inside errlog.js, so they hold even when app.js never loaded. Why each
  rule: `claude-plans/2026-09-24-analytics/BUILD.md`.
- **The iOS app (`native/`) is the web app copied into a Capacitor shell,
  never a second app** (2026-12-02; `native/README.md`). Its page runs on
  `capacitor://localhost` with no service worker: `native/shell.js` does the
  worker's jobs and opens links, and the API lets that one origin in
  (`api/_lib/guard.mjs` APP_ORIGIN and vercel.json's `/api` headers: one
  string, two places, a test between them). Code that asks where it runs asks `hostKind()`
  (`'app'`), never `location.origin`. A branch preview sits behind Vercel's
  login, so the app is only ever tried against production.
- Deploy is gated: branch pushes = preview only. A release reaches
  production when CI is green on its PR head AND an independent review
  (Codex, or an Opus reviewer while Codex is out) has run on that head with
  its real findings fixed — then merge it yourself and verify all three hosts
  (Kevin, 2026-09-25: "stop asking me to merge… you can just do it"). Still
  ask when a finding is a product call he hasn't seen, or when anything
  writes to friends' real data. Dependency PRs are the exception today:
  Dependabot's patch and minor bumps merge themselves once the required
  `checks` and `browser` jobs are green (the shared automerge in
  `.github/workflows/dependabot-automerge.yml`; `browser` required since
  2026-10-19), with no independent review.
- Adding a festival: `node scripts/add-festival.mjs`, a data push with no
  restamp (v123); `docs/add-a-festival.md`. Validate with
  `node scripts/validate-festivals.mjs` before committing — CI enforces it.
- **Artist names in a live festival file are pick keys, and there is no
  rename path.** `tests/fixtures/live-pick-keys.json` freezes them
  (`node scripts/freeze-pick-keys.mjs <id>` — run it the day real people
  start picking in a fest, and before any set-times edit); a name that
  disappears fails CI. City seasons freeze only when a season is born; two
  other checks fail CI on a name dropped in between (`data/festivals/README.md`).
  Never hand-edit a season's shows. Grid names must match `artists[]` byte for byte —
  the validator makes a case-only match an ERROR because it would split
  the crew's picks between two spellings forever. A cancelled act keeps its
  name the same way: its set comes off the grid and its `artists[]` entry
  is marked `cancelled`, never deleted ("Cancelled acts" in
  `docs/add-a-festival.md`).
- **Festival JSONs are served network-first by the service worker** (4 s
  budget, persistent cache as the offline answer), so a set-times drop
  reaches an online phone on its next open, not one open late. If a data
  drop "isn't showing", the SW is the first suspect — see the stale-SW note
  above.

- **A hover report is only as good as the shell that made it.** An open tab
  can be running an older build than the code being judged. One rule
  governs an open tab (`index.html`): a new build reloads it only when
  nothing is in progress — no timer and no hidden tab earns an exception —
  and until then the notice is a persistent strip, never a toast, because a
  toast fades before the person looks at it. Anything a reload would
  destroy must mark itself busy while it runs; a flow that forgets gets
  reloaded out from under its user. Before believing any "still broken":
  read the build line in the Diagnostics paste, and walk the unique
  deployment URL, not the alias.
- **The zoom's keyboard route opens on the module's own last-input, never
  `:focus-visible`** (Chrome flips a focused card to `:focus-visible` after
  ANY keypress, and every pick's script `focus()` inherits it).
  card-facts.js tracks the last keydown/pointerdown at the document
  (capture); `tests/zoom-modality.test.mjs` pins it and the real-browser
  contract (`npm run test:browser`, CI job `browser`) drives Kevin's
  sequences with real input against gallery.html. What a press on a card
  MEANS asks the same module (`clickHand(e)`), which believes the click's
  own pointerType where engines tell the truth — 'touch'/'pen' a finger, ''
  a key this turn or an assistive activation — and never its 'mouse':
  WebKit types a finger's click "mouse" (every iPhone; WebKit bug 324397),
  so a 'mouse' click, or one with no pointerType, is judged by the press it
  answers, per pointer. A finger opens the card's notes shelf (its facts,
  − and + in its bottom corners, the thread — the one place a finger
  picks); a click with no pointer and no key (VoiceOver, Switch Control)
  opens it too; a mouse click or Enter picks. Diagnostics says the hand and
  what decided it (`hand`, `handBy`). There is no long-press: a hold is a
  slow tap, and an engine that turns it into `contextmenu` (Android) opens
  the same shelf. Every sheet rides the iOS keyboard through one helper,
  notes.js `rideKeys`. The hover route has the mirror trap: WebKit follows
  a touch tap with MOUSE-type pointer events at the spot the finger lifted,
  so `pointerType === 'mouse'` alone is not a hand. card-facts.js `touchAt`
  ignores mouse events at recent finger points until a mouse really moves
  (`tests/zoom-touch-ghost.test.mjs`).
- **The stage strip is a follower, not a scroller.** Its row rides the lead
  grid's scroll timeline (CSS scroll-driven animation; `--strip-max` is the
  measured maximum scroll) wherever the engine has `ScrollTimeline` — under
  Reduce Motion and Low power too, because tracking a finger is direct
  manipulation, not decoration, and the fallback trails the grid by a
  frame on a phone — and a transform from the lead's scroll
  event only where the engine lacks it (iOS before 26). Never set a strip's
  scrollLeft; anything that mirrors or restores scroll positions skips
  `isStripScroller`. Traps: jsdom's `CSS.supports` says yes to everything
  (detect with `typeof window.ScrollTimeline`), and the tokens file's two
  motion kill rules (`!important` on `*`) would freeze the follow — their
  `animation` shorthand even resets `animation-timeline` — so the follow's
  animation is the one rule in v3.css that out-ranks them, reading the
  timeline's name from `--strip-tl`. Don't move it back inline. The route
  is decided per RENDER and written on the strip (`data-follow`, which
  Diagnostics reports), and each render undoes the last render's wiring.
- **WebKit only honours `-webkit-user-select`** — an unprefixed
  `user-select: none` did nothing on iOS and a long-press selected the time
  label and raised the Copy/Search callout over the zoom. Every
  `user-select: none` in v3.css carries the prefix; keep it that way.
- **The wall has two presentations and the data's SHAPE picks between them,
  never a threshold** (MODEL-V4, 2026-09-16 —
  `claude-plans/2026-09-16-wall-v4/MODEL-V4.md`): stage columns on a clock
  ONLY where the festival publishes a stage grid (`fest.days[day].stages`);
  everything else is a stack of artist cards under the venue it happens in,
  in play order. A clock earns its complexity where "can I do both?" is a
  real question — one site, several stages — and nowhere else. In the data:
  a SECTION is an `artists[].day` label that is not a grid day, and it says
  where it goes with exactly one of `night` (a weekday — it renders inside
  that day) or `date` (ISO — its section takes a tab of its own; a section
  that runs longer than a week would otherwise mean two nights), always
  with `venue`. The validator errors on both, on neither, and on one
  section whose entries disagree. **A third presentation is DECLARED, never
  inferred** (v94, MODEL-V4 §3e): a section whose `dayMeta` entry says
  `"layout": "by-time"` (Folsom weekend, 64 parties in 34 venues) shows each
  night's cards in start order under fixed time bands, each card saying its
  own place; the same card, the same now window except that a party's
  printed end wins, the same doors. On a phone it keeps the shell's two
  columns and never scrolls sideways (a time list is read across).
- **The List is a VIEW the reader picks, not a presentation the data picks**
  (Phase 1 of the unified build, 2026-09-26): the Show menu's Board · List
  row, per phone per festival (`fn_view_v1_<fid>`), `&view=list` in a share
  link, never in the crew doc. In the List every room is a time list of rows
  (`.card.row` — the same card on a grid; `--list-w`, the 560px reading
  column from 720 up): the grid and afters on hours, a declared by-time
  section on its own ladder, and a ring never changes with the view (stacked
  rooms keep the Board's next-start rule). **What is over folds**
  (`js/v3/wall.js` pastOf / foldPast): over = the ring can never light again,
  judged at a held clock (`ctx.pastAt`: boot, resume, the festival day
  turning — never the tick), folded cards are not in the DOM, and a reveal is
  page memory only.
- **Run guesses come from `scripts/guess-run-times.mjs`, never render
  time** (the model doc is
  `claude-plans/2026-08-31-events-canvas/MODEL-V3.md`): a guess is
  data-entry judgment, recorded per event and reviewable as a diff, fed by
  the venue registry `data/venues/index.json`. Two things the script must
  never overwrite: a POSTED time (a time carrying no `approx`) and a printed
  close. And a close says where it came from: an https `closeSource` means a
  page printed THAT NIGHT's end, so it stands; anything else names the rule
  that produced it, so a re-run re-reads the registry instead of mistaking
  its own guess for evidence. Never copy a registry URL onto an event.

- **How this app moves (Kevin, 2026-08-30 — the vibe, not the mechanics; the
  code carries those).** This is a designer's passion project, and the bar is
  delight: taste, flow, and the little things. Things grow from where they
  already are and every piece travels to where it is going — nothing pops,
  nothing appears from nowhere, nothing vanishes in place. A state change
  is a small event: a pill arriving after a tap slides in and its neighbours
  make room; the way in has a little life (a beat between arrivals, a curve
  with a touch of overshoot), the way out is quick and plain. Motion is
  light — transforms and opacity, never a layout the whole wall has to
  redo — and Low Power or reduced-motion makes it instant, never broken.
  Edge cases are part of the design, not afterthoughts: the card at the
  screen's edge, the two-line name, the tall set, the card with nothing on
  it yet. A session that treats these as nits will have a rough time here;
  a session that walks the states in a real browser before showing Kevin
  will not. The zoom gallery in `gallery.html` is where every state lives.
