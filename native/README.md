# The iOS app

Festival Navigator as an iOS app: a [Capacitor](https://capacitorjs.com) shell
around the web app in the repo root. The web app is the product; this folder
wraps it, unchanged, so it can grow the things only an app can do. Why
Capacitor, and what was ruled out: `claude-plans/2026-09-29-native-apps-stack.md`.

- **App ID** `com.kevinhg.festival`, **name on the home screen** "Festival".
  Its App Store record is "Festival Navigator" (Apple ID 6846544319, made by
  Kevin on 2026-12-12). iPhone only: on an iPad it runs as the iPhone app.
- **The web code ships inside the app.** It never loads fest.kevinhg.com as
  its page; a test (`tests/native-bundle.test.mjs`) holds that.

## What is here

| | |
|---|---|
| `build-www.mjs` | Builds the bundle, `www/` (not checked in): the service worker's own file list plus every festival file but the city seasons, each without the nights that stay on the website (7 in the next section), and the two libraries a note's file loads (pdf.js for PDFs, libheif for iPhone photos, under `vendor/`), the shell script first in the page, and the app icon (light, dark and tinted) drawn by `scripts/brand-assets.mjs`. |
| `shell.js` | The app's stand-in for the service worker, loaded only inside the app: server calls go to fest.kevinhg.com, festival data is live-first with the phone's last copy and the bundled copy underneath, and a crew link a friend taps comes into the page (Crew links, below). |
| `selfcheck.html` | A test page the Simulator run opens and pictures. Never in a build someone installs. |
| `edgecheck.html`, `edgecheck.js` | The Simulator run's walk through the festival list, a made-up crew's wall and Settings: is anything under the clock, the island or the home indicator? Never in a build someone installs. |
| `glancecheck.html`, `made-up-night.mjs` | The Simulator run's made-up night, told to the widgets the way the app's page tells them. Never in a build someone installs. |
| `fonts.mjs` | Makes the widgets' two typefaces from the site's own files as the app is built, so none is checked in. |
| `ci/simulator.sh` | Builds the app for the Simulator, runs it, reads the self-check's and the edge check's results, takes seven pictures and reads the icon back out of the built app; puts the widgets and the card up on a made-up night and pictures those; then builds the device archive a TestFlight run makes, with no key. Any Mac with Xcode. |
| `ci/testflight.sh` | Archives, signs and uploads a build to TestFlight (TestFlight, below). |
| `take-shop.mjs` | Copies the monthly tip's five files from the kit Kevin's apps share, at one commit (The monthly tip, below). The only thing that writes `ios/App/App/Shop/`. |
| `store/` | The App Store listing: its words and answers (`listing.json`), the screenshots drawn from the app's own code (`screenshots.mjs`, captioned by `frame.html`), and the script that sends them to Apple (`push-listing.mjs`). The App Store, below. |
| `capacitor.config.json`, `package.json` | Capacitor, pinned to one exact version, and its two plugins, pinned exactly too: App (8.1.2) and Local Notifications (8.3.1, for set alerts below), both on the plugin line for Capacitor 8 (plugins number their own releases). Its own package, so the site's dependencies stay as they were. |
| `ios/` | The Xcode project Capacitor generated, with these hand changes: a launch screen that is only the page colour (`--page`, so the wall grows out of it; no comment in that file, Xcode's storyboard reader refuses one before the root element), the icon slots, the permission wording and dark style in `Info.plist`, the Back swipe and the tip's door in `SceneDelegate.swift`, the `Shop` group in the project file, the crew-link entitlement (`App/App.entitlements`, named by `CODE_SIGN_ENTITLEMENTS` in the project file), the widgets' target and what the app shares with it (`App/Widgets/`, `App/Shared/`), the Simulator's checks (`App/Checks/`) with the scheme that runs them, and iPhone only (`TARGETED_DEVICE_FAMILY = 1`, `arm64` required, no iPad orientations). |

## How the app differs from the web, and where each difference lives

1. **No service worker** (a WKWebView on `capacitor://localhost` has none).
   `shell.js` does its jobs (and opens links: "Crew links"). The app shell cannot go stale: it is in the
   binary.
2. **Server calls cross origins.** The server lets exactly this origin in:
   `api/_lib/guard.mjs` `APP_ORIGIN` and the `/api` headers in `vercel.json`
   (`tests/native-server.test.mjs` holds the two together).
   One cost: the last send as the app is hidden (`js/sync.js` `flushOnHide`)
   is a cross-origin request with a preflight here, so it is less sure to
   land than the web's beacon. Nothing is lost: an edit that did not go
   stays pending and goes on the next open.
3. **Which host am I on** has a fourth answer, `'app'` (`js/errlog.js`
   `hostKind`): crash reports say so, and links the app hands out name
   fest.kevinhg.com (`js/crew.js` `shareOrigin`).
4. **A link opens the app, not a page.** A friend's crew link is an https
   link to the site; on a phone with the app, iOS hands it to the app
   instead of Safari (Crew links, below).
5. **Set alerts exist only here** (Set alerts, below): the website shows and
   schedules nothing.
6. **Settings hides two rows and words one differently** (`js/v3/settings.js`,
   each behind `hostKind() !== 'app'`). The coffee link stays on the website:
   outside the US storefront a link out to pay is refused under guideline
   3.1.1. The app has the monthly tip there instead (below).
   "Get the latest version" is hidden: the app's code changes only with a
   new build, and it has no worker to ask (Diagnostics still names the
   build). The reports switch's line drops "rough location"
   (`reportsLine`): Vercel's visit count, the only thing that reads one,
   runs on the web hosts only. Privacy and Support are the same rows on
   both, and open in Safari.

7. **Some of the festival data stays on the website** (`js/app-content.js`,
   2026-12-24): the city seasons, and the nights around a festival that came
   off other companies' listings (ACL's late nights, Portola's Afters and
   Folsom). Apple asks for the right to other companies' content (guideline
   5.2.2). An entry with a `page` or `tickets` link is one of those; a
   festival's own lineup has neither. They are left out twice, from the copies
   in the bundle and from the live files as they are read. A crew whose only
   festival is a season opens on another one for that open only, says so, and
   writes nothing (`tests/native-season-crew.test.mjs`).

## Notes, and what Apple asks of them

Guideline 1.2 asks four things of an app where people post to each other. They
are in the web code, so the website has them too:

- **Report**, on anybody else's note (press and hold) and under an open photo
  (`js/v3/report.js`). It goes to Kevin as an email, already written, that
  the person sends. The app asks `POST /api/report` first, and that is #160:
  until it is live, every report is the email.
- **Block** is Hide, in the same panel and in Settings › Crew
  (`js/v3/hidden.js`). It is kept on that phone and never written to the crew.
  Picks stay: they are the plan.
- **A filter** when a note is saved (`js/word-check.js`): slurs and calls to
  self-harm stop, swearing passes.
- **A way to reach Kevin**: ping@kevinhg.com, on `/support`.

## The monthly tip

Settings has one empty tag, `<tip-jar>`. The app puts a button in it once Apple
gives a price, and `assets/v3.css` hides the row until then, so nobody meets a
dead button. What it looks like is the `--tip-*` values there.

The buying, the sheet and its words are the shared kit's
(github.com/khglynn/ios-apps), copied unchanged: `node native/take-shop.mjs
<commit>`. Fix a fault there first, then take it again;
`tests/native-shop.test.mjs` fails when a copy was changed here. No amount is
written in this repo: Apple holds them.

Festival stays on Capacitor and takes only those files. Moving to the kit's own
shell would change the page's origin, and every crew and name saved on a phone
would be left behind.

## Not in the app yet

Each is a part of its own, in the order they matter to a crew:

1. **Updates without a new build.** Festival data is always live-first; the
   app's code changes only with a new TestFlight build until the self-hosted
   updater from the plan is in.
2. **Spotify sign-in.** It needs the system sign-in sheet and a redirect of
   the app's own, so Settings does not offer Spotify in the app
   (`js/spotify.js` `availableHere`).
3. **The person token in the Keychain.**
4. **A tap on a widget landing on its set**, as a tap on a set alert does. For
   now it opens the app where it was.

## Build it

On any machine (no Xcode needed):

```sh
npm ci                 # repo root: the brand script draws the icon
cd native && npm ci
npm run sync           # builds www/ and copies it into ios/
```

On a Mac with Xcode, after that: open `native/ios/App/App.xcodeproj`, or

```sh
xcodebuild -project native/ios/App/App.xcodeproj -scheme App \
  -sdk iphonesimulator -configuration Debug -derivedDataPath build build
```

The tests for all of this run with the rest of the suite (`npm test`):
`tests/native-shell.test.mjs`, `tests/native-bundle.test.mjs`,
`tests/native-server.test.mjs`, `tests/native-host.test.mjs`,
`tests/native-links.test.mjs`, `tests/native-alerts.test.mjs`,
`tests/native-store.test.mjs`, `tests/native-content.test.mjs`,
`tests/native-shop.test.mjs`, `tests/native-glance.test.mjs`,
`tests/native-widgets.test.mjs` and `tests/native-glance-swift.test.mjs`. That
last one runs the widgets' own Swift, so it needs a Swift compiler: GitHub's
Linux runners have one, and `SWIFTC=<path>` names one kept somewhere else.
Without either it is skipped, and says so.

## Crew links

A crew link is `https://fest.kevinhg.com/#g=<crew token>`, or
`/f/<festival>#g=<crew token>&f=<festival>` with a name, a view or a plan
night after it (`js/crew.js` `crewLink`). On a phone with the app, tapping
one opens the app and joins the crew there. A person's own me link
(`https://fest.kevinhg.com/#p=<person token>`, `js/crew.js` `meLink`) opens
the app too, so someone who used the site first arrives as themselves
(Kevin, 2026-12-18); on a phone without the app, every one of these links
opens in the browser as before. Four pieces, one test holding
them together (`tests/native-links.test.mjs`):

1. **The site says which links are the app's**:
   `/.well-known/apple-app-site-association` in the repo root, served as
   JSON (`vercel.json`). Only links whose hash starts with a crew token, on
   `/` or `/f/…`, and the me link: `/` with the person token and nothing
   after it. Three stay in the browser: a crew link carrying a person token
   (`&p=`, the Spotify hop), Spotify's sign-in return (`&sp=`), and any link
   to a city season (`/f/austin-*`, `/f/dfw-*`), since the app has no seasons
   (7, above). A new city gets its own line in that file, or the test fails.
2. **The app claims the hosts**: `ios/App/App/App.entitlements`, the
   Associated Domains capability for fest., festival. and crew.kevinhg.com
   (old links name the other two). The archive carries them in its ad hoc
   signature (`ci/testflight.sh` stops if it doesn't), and the export's
   automatic signing should turn the capability on for the App ID as it
   makes the App Store profile (`-allowProvisioningUpdates`); the first
   TestFlight build on a phone proves it.
3. **iOS hands the link over**: `SceneDelegate.swift` already passes it to
   Capacitor, and the App plugin hands it to the page as `appUrlOpen`; on a
   cold start the plugin holds it until the page asks.
4. **The page opens it**: `shell.js` puts the link's hash on the page, and
   the app's own boot does the rest, as a browser would; a me link's token
   is stripped from the address before boot's first await and goes to the
   server only in its header. `shell.js` writes no log, and Capacitor's
   bridge logs only in Debug builds (its default; the Simulator self-check
   reads that log), never in a TestFlight or App Store build (Release).
   `capacitor.config.json` must never set `loggingBehavior: "production"`.

Apple's servers read the association file when the app is installed or
updated, not when it changes, so the file has to be live before the build
that relies on it is installed. If a link opens Safari anyway: the person
once tapped the site's name at the top of the app, which tells iOS to
prefer Safari for that site; a long press on the link, "Open in Festival",
turns it back.

## Set alerts

A notification 15 minutes before a set you picked starts: "Dog Blood" over
"Pier Stage at 9:00 PM". Settings › App › Alerts before your sets: Off ·
Musts · All my picks, Off until the person picks one. The rules and the
reasons are at the top of `js/v3/alerts.js`; the short of it:

- **Asked once, at that tap.** iOS asks for permission when someone turns
  alerts on, never at launch (nothing schedules without permission, and the
  plugin's schedule() would otherwise ask). A refusal leaves it Off, and the
  row says where to turn notifications back on (the Settings app). No
  `Info.plist` key: local notifications need none.
- **Your picks in every crew this phone has a name in**, at every festival
  of each, on the wall's own times in the festival's own zone. A guest view
  of a friend's crew adds nothing and cancels nothing. What the show menu
  hides (the weekend you are not at) is skipped, as Our plan skips it. The soonest 64 (iOS's
  limit), rolled forward on each open; a clash gets two, a cancelled act
  none, an act with no time of its own none, a guessed start says "~".
- **Kept true** whenever picks, a friend's picks, a festival file or the
  crew change, on every return to the app, and when the setting changes.
- **Nothing leaves the phone.** The phone schedules them itself: no server,
  no push certificate.
- **A tap** opens the app and lands on the set when it is on the festival
  on screen; otherwise it just opens the app.

Only a real phone shows one. The Simulator run builds the plugin in and its
self-check asks that the plugin is on the bridge and answers; the first
TestFlight build on a phone is the test of an alert itself.

## Widgets and the card

Where to go next with the phone locked and no signal (Kevin's yes to the
drawings, 2026-12-28): your next pick, when, on which stage, and what comes
after it or clashes. From iOS 17.

- **Home Screen**, wide: a small timetable with a NOW line, where a clash is two
  blocks side by side; hours before a set, a list. Small: the next one.
- **Lock screen**: the next set in words, or the minutes left in a ring.
- **The card** (a Live Activity), on the lock screen and in the Dynamic Island:
  it counts down to the next set, and when that starts it turns to the one after.

**Who does what.** The page does all the thinking (`js/v3/glance.js`): your
picks in every crew this phone has a name in, with the set alerts' own sets and
times, and what to show from each moment something changes, for every day ahead.
It hands that to the app on each change and on the way out of it, through a
handler named `glance`. An app without one isn't sent anything. The app
(`App/App/Glances.swift`) keeps it in a folder it shares with the widgets, the
App Group `group.com.kevinhg.festival`, and puts the card up. The widgets
(`App/Widgets/`) only draw. `App/Shared/Drawing.swift` lays the pictures out:
one a minute for the next hour that matters, then one at each change, with set
times and no minutes, so one that stays up too long is never wrong.

**What the card can't do.** iOS draws it again once, at the time it's told, so
with no signal it knows two sets; opening the app gives it the next two. It
comes up when the app is open and a set is under three hours off, and iOS takes
it down after eight hours, so the app swaps an old one for a new one. Swiped
away, it stays away for the night. iOS 26 can start a card later by itself, but
only with a sound, so the app doesn't ask it to.

**Who else is going** is on the wide widget and the card, as Kevin's drawings
have it: a letter and a colour for up to three of your crew, or two and "+N", and
each set's glow is its card's own from the wall. The rules are the wall's
(`js/v3/aura.js`), with three of their own, because a lock screen is read by
whoever picks the phone up. A name never leaves the page, only its letter.
Somebody hidden on this phone (`js/v3/hidden.js`) isn't on it, though the wall
keeps their picks. And a set you picked in two crews shows one crew's people, the
one on screen's, never both together. The lock screen's own two widgets say
nothing about anyone.

An app and a page can be of different ages: what's sent is only added to, and a
page that says nothing about friends gets your own glow and no letters.

**Two names at Apple.** The widgets are `com.kevinhg.festival.widgets`, and the
folder is the App Group above. Apple makes both for good the first time a
TestFlight run signs them. The Simulator run and the archive it makes don't.

What a test here can't show is a real lock screen: the first TestFlight build on
a phone is the test of that.

## The Simulator run

`native/ci/simulator.sh [out-dir]` builds a test build (the self-check page
and the fixture gallery inside, crash reports off), boots the newest iPhone
Simulator, and opens the app four times: on the self-check, as a new person
sees it, on the edge check (above), and on `gallery.html`. The edge check stops
for three more pictures: Report open, Settings, and the tip's sheet, wearing
made-up amounts because a Simulator has no price from Apple. The self-check prints one `FN-CHECK` line a
check on the app's console and the script fails unless all pass. Its server
checks read the live site, so they pass only once the server change that
lets the app's origin in is live (v122). Then the widgets (`ios/App/Checks`):
the card on a made-up night, on the lock screen and in the island, until it turns
by itself; the widgets on the Home Screen; and every one of them drawn at each
moment in `Checks/nights.json`, the lock screen's too (the pictures named
"widgets" and "drawn"). Last, it runs
`ci/testflight.sh --archive-only` (TestFlight, below): the device build,
checked for its crew-link entitlement and the widgets' shared folder, its log saved beside the pictures as
`device-archive.log`.

## TestFlight

`native/ci/testflight.sh` signs in two steps, with no certificate or
profile kept anywhere and no phone registered with Apple:

1. **The archive** is signed ad hoc on the runner (`CODE_SIGN_IDENTITY=-`),
   which still writes the crew-link entitlement into the app; the script
   checks it's there. Xcode's own automatic signing would sign the archive
   for development, and a development profile needs a registered device:
   the first run (2026-12-20) stopped there.
2. **The export** (`-exportArchive`, method `app-store-connect`) signs it
   for the store with Apple's cloud-managed distribution certificate,
   making the App Store profile as it goes, and uploads it. That takes an
   App Store Connect API key with the Admin role: the team's own key (one
   key serves every app on the team), kept on the Air in
   `~/.appstoreconnect` and in this repo's secrets as `ASC_KEY_ID`,
   `ASC_ISSUER_ID` and `ASC_KEY_P8`.

`ci/testflight.sh --archive-only` does step 1 alone, with no key, and
`ci/simulator.sh` runs it last, so every PR that touches the app proves the
archive. Run the whole thing with the TestFlight workflow, by hand (next
section). The version people see is `1.<web build>` (1.127 is v127's
code); the build number is the run's.

## The App Store

The listing lives in `store/listing.json`, one copy: the words, the links
(`/privacy` and `/support`, two plain pages on the site), the category, the
age-rating answers, the notes for Apple's reviewer, and the App Privacy
answers. Every TestFlight run sends it: after the upload, `ci/testflight.sh`
draws the screenshots from the same code, brings App Store Connect up to
date with `listing.json`, waits for Apple to process the build and puts it on
the version Apple reviews. So to change what the store shows, change
`listing.json` (or the shots in `screenshots.mjs`), merge, and run the
TestFlight workflow. By hand, with the key:

```sh
node native/store/screenshots.mjs          # draws store/screenshots/*.jpg (not checked in)
ASC_KEY_ID=… ASC_ISSUER_ID=… ASC_KEY_PATH=… node native/store/push-listing.mjs           # says what it would change
ASC_KEY_ID=… ASC_ISSUER_ID=… ASC_KEY_PATH=… node native/store/push-listing.mjs --write   # changes it
```

What it leaves to Kevin, and says so in its last lines: the App Privacy
answers (Apple has no API for them; typed in once, from `listing.json`),
the reviewer's contact (name, phone, email; typed in once under App Review
Information, or sent from `ASC_REVIEW_*`), and Submit for Review, which
publishes the app. While a version is with Apple (waiting for or in
review, approved and not yet out), Apple locks the listing and refuses a
new version: a run then leaves the listing alone and ends green, its build
in TestFlight all the same. `tests/native-store.test.mjs` holds the
listing to Apple's limits, the script to having no way to submit, and its
version rules against a stand-in for Apple's API.

## On GitHub's macOS runners

An iOS app only builds on a Mac, and on a public repo GitHub's cost nothing,
so both scripts run there:

- `.github/workflows/ios.yml` ("iOS app") runs `ci/simulator.sh` whenever the
  native project, `index.html`, `service-worker.js` or the brand script
  changes, and by hand: the Simulator run, then the device archive with no
  key. Its pictures and logs are the run's `ios-simulator` artifact.
- `.github/workflows/ios-testflight.yml` ("iOS TestFlight") runs
  `ci/testflight.sh`, by hand only and from main only: Actions, "iOS
  TestFlight", Run workflow.

## After a web release

Nothing to remember: the bundle is built from the repo at build time, so the
next TestFlight build carries it. After
upgrading Capacitor, run `npx cap sync ios` in this folder and commit what it
changes in `ios/App/CapApp-SPM/Package.swift`.
