// Make `Date` believe it is `at` (epoch ms), with time still moving: `new
// Date()` and `Date.now()` read real time plus the offset, `new Date(x)` is
// untouched, Date.prototype is the real one, and timers, performance.now()
// and requestAnimationFrame are the engine's own.
//
// The sample crew's Saturday night runs on it (js/sample.js), and so does every
// test (tests/helpers/test-clock.mjs) and `npm run dev -- --at`. Self-contained
// on purpose: some of those hand the function itself to a page as text, so it
// may reference nothing outside its own body. Layered over another shift, it
// still lands on `at`: the offset is taken from whatever Date is current.
export function shiftDate(at) {
  const RealDate = globalThis.Date;
  const offset = at - RealDate.now();
  const shiftedNow = () => RealDate.now() + offset;
  function ShiftedDate(...args) {
    if (!new.target) return new RealDate(shiftedNow()).toString();
    const nt = new.target === ShiftedDate ? RealDate : new.target;
    return Reflect.construct(RealDate, args.length === 0 ? [shiftedNow()] : args, nt);
  }
  Object.setPrototypeOf(ShiftedDate, RealDate); // parse, UTC
  Object.defineProperty(ShiftedDate, 'prototype', { value: RealDate.prototype, writable: false });
  Object.defineProperty(ShiftedDate, 'now', { value: shiftedNow, writable: true, configurable: true });
  Object.defineProperty(ShiftedDate, 'name', { value: 'Date' });
  globalThis.Date = ShiftedDate;
}
