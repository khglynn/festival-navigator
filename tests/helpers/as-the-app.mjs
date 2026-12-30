// bootShell's `setup` for a page open in the iPhone app. jsdom gives a page on
// capacitor:// no history to write, so the address is an ordinary one, and only
// errlog.js hostKind(), which reads window.location, is told it's the app's.
export function asTheApp(dom) {
  const whole = (of, over) => new Proxy(of, { get: (_, k) => {
    if (k in over) return over[k];
    const v = Reflect.get(of, k, of);
    return typeof v === 'function' && /^[a-z]/.test(String(k)) ? v.bind(of) : v;
  } });
  globalThis.window = whole(dom.window, { location: whole(dom.window.location, { protocol: 'capacitor:' }) });
}
