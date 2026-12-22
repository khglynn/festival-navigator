# Writing and chasing the browser tests

*Moved here from the root `AGENTS.md`, whose laws still hold, to keep that file
under its 24 KB cap. Paths are from the repo root. `tests/README.md` explains the
clock every test runs on.*

- **A CDP touch flick leaves a fling**, so a quick tap after it only stops
  the coast (Chromium on Linux drops that click): end the drag with the
  finger still, as the NOW swipe in `tests/browser/now-jump.test.mjs` does. To chase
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
  switch's story beside it: `LATE_ANIMATIONS_MS=700`, `LATE_FINISH_MS=200`,
  `LATE_WHEEL_MS=450` (WebKit only; scroll with `wheelLands`),
  `LATE_GLIDE_MS=1000`, `LATE_CLICK_MS=300`. And `page.waitForFunction`
  never waits on an async check (a Promise is truthy): use `waitForAsync`.
