# The iOS app

Festival Navigator as an iOS app: a [Capacitor](https://capacitorjs.com) shell
around the web app in the repo root. The web app is the product; this folder
wraps it, unchanged, so it can grow the things only an app can do. Why
Capacitor, and what was ruled out: `claude-plans/2026-09-29-native-apps-stack.md`.

- **App ID** `com.kevinhg.festival`, **name on the home screen** "Festival"
  (both proposed 2026-12-02; the ID is permanent only once Apple has it).
- **The web code ships inside the app.** It never loads fest.kevinhg.com as
  its page; a test (`tests/native-bundle.test.mjs`) holds that.

## What is here

| | |
|---|---|
| `build-www.mjs` | Builds the bundle, `www/` (not checked in): the service worker's own file list plus every festival file, the shell script first in the page, and the app icon drawn by `scripts/brand-assets.mjs`. |
| `shell.js` | The app's stand-in for the service worker, loaded only inside the app: server calls go to fest.kevinhg.com, festival data is live-first with the phone's last copy and the bundled copy underneath. |
| `selfcheck.html` | A test page the Simulator run opens and pictures. Never in a build someone installs. |
| `ci/simulator.sh` | Builds the app for the Simulator, runs it, reads the self-check's result and takes three pictures. Any Mac with Xcode. |
| `ci/testflight.sh` | Archives, signs and uploads a build to TestFlight. Not yet run: see TestFlight below. |
| `capacitor.config.json`, `package.json` | Capacitor, pinned to one exact version. Its own package, so the site's dependencies stay as they were. |
| `ios/` | The Xcode project Capacitor generated, with four hand changes: a launch screen that is only the page colour (`--page`, so the wall grows out of it; no comment in that file, Xcode's storyboard reader refuses one before the root element), the icon slot, the permission wording and dark style in `Info.plist`, and the Back swipe in `SceneDelegate.swift`. |

## How the app differs from the web, and where each difference lives

1. **No service worker** (a WKWebView on `capacitor://localhost` has none).
   `shell.js` does its two jobs. The app shell cannot go stale: it is in the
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

## Not in the app yet

Each is a part of its own, in the order they matter to a crew:

1. **Crew links open the app** (Universal Links). Today a link from a friend
   opens Safari, so the app can start a crew but cannot join one from a link.
2. **Updates without a new build.** Festival data is always live-first; the
   app's code changes only with a new TestFlight build until the self-hosted
   updater from the plan is in.
3. **Spotify sign-in.** It needs the system sign-in sheet and a redirect of
   the app's own, so Settings does not offer Spotify in the app
   (`js/spotify.js` `availableHere`).
4. **The person token in the Keychain**, alerts before a set, a widget.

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
`tests/native-server.test.mjs`, `tests/native-host.test.mjs`.

## The Simulator run

`native/ci/simulator.sh [out-dir]` builds a test build (the self-check page
and the fixture gallery inside, crash reports off), boots the newest iPhone
Simulator, and opens the app three times: on the self-check, as a new person
sees it, and on `gallery.html`. The self-check prints one `FN-CHECK` line a
check on the app's console and the script fails unless all pass. Its server
checks read the live site, so they pass only once the server change that
lets the app's origin in is live (v121).

## TestFlight

`native/ci/testflight.sh` has not run yet: it waits on an App Store Connect
API key, which only Kevin can make, and its first run is its test. What it
needs, once:

1. The app exists in App Store Connect (My Apps, New App, bundle ID
   `com.kevinhg.festival`).
2. An API key (Users and Access, Integrations, App Store Connect API; role
   Admin, which Xcode's own signing needs), saved as three repo secrets:
   `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`.

Then the TestFlight workflow, run by hand (next section). The version people
see is `1.<web build>` (1.121 is v121's code); the build number is the run's.

## On GitHub's macOS runners

An iOS app only builds on a Mac, and on a public repo GitHub's cost nothing,
so both scripts run there:

- `.github/workflows/ios.yml` ("iOS app") runs `ci/simulator.sh` whenever the
  native project, `index.html`, `service-worker.js` or the brand script
  changes, and by hand. Its pictures and logs are the run's `ios-simulator`
  artifact.
- `.github/workflows/ios-testflight.yml` ("iOS TestFlight") runs
  `ci/testflight.sh`, by hand only and from main only: Actions, "iOS
  TestFlight", Run workflow.

## After a web release

Nothing to remember: the bundle is built from the repo at build time, so the
next TestFlight build carries it. After
upgrading Capacitor, run `npx cap sync ios` in this folder and commit what it
changes in `ios/App/CapApp-SPM/Package.swift`.
