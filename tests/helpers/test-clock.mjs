// The moment every test believes it is, unless it names its own (2026-09-27).
//
// The app is a festival clock: what the wall draws depends on the hour. A
// night that is over folds behind the Earlier line and its cards leave the
// DOM, NOW and the now line render only while something is live, and a
// festival day turns at 5 AM. So a test on the machine's clock tests whatever
// hour it happens to run at. On 2026-09-27 at 10 AM PDT, when Portola's
// Saturday night ended, 62 unit tests and 3 browser tests went red on every
// branch; on 2026-09-24 at 11:42 PM, 48 went red on a live night that daytime
// CI had never reached. Neither was a bug in the app.
//
// TEST_CLOCK is Saturday 2026-09-19, 9 AM in San Francisco: a week before
// Portola and before ACL's late nights, so every festival reads whole and
// nothing is live. A test that needs another moment names it (page.clock, a
// mock timer, or shiftDate below); NIGHT_CLOCK runs the unit suite at a live
// night (CI does, every push). tests/README.md has the whole picture.
export const TEST_CLOCK = '2026-09-19T16:00:00Z';

// A page or a process at another moment: the app's own (the sample crew runs on
// it). Node calls it (night-clock.mjs), and the browser harness hands the same
// function to a page as an init script (browser.mjs pinByDefault).
export { shiftDate } from '../../js/shift-date.mjs';
