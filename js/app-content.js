// What the iPhone app leaves out of the festival files (2026-12-24). Apple asks
// for the right to every company's content an app shows (guideline 5.2.2, and
// the content question in App Store Connect), and nobody has given one for the
// city seasons (Do512, JamBase) or for the late-night lists Do512 and DoTheBay
// wrote beside two 2026 festivals. The website keeps them all.
//
// Used twice, so the app never holds what it doesn't show: js/festivals.js on
// every file it reads inside the app (the live site's files still carry all of
// it), and native/build-www.mjs on the copies that ship in the app.
const LISTED_BY = /\/\/(?:[a-z0-9-]+\.)*(?:do512|dothebay)\.com\b/i;
const fromThem = (v) => LISTED_BY.test(JSON.stringify(v));

// The festival list without the city seasons, and the ids of what went, so a
// crew that has a season on the website isn't told it "isn't in the lineup".
export function appCatalog(list) {
  const out = list.filter((f) => !f || f.kind !== 'season');
  return { list: out, left: list.filter((f) => f && f.kind === 'season').map((f) => f.id) };
}

// One festival as the app shows it; null for a season. The same object back
// when there was nothing to leave out.
export function appFestival(fest) {
  if (!fest || fest.kind === 'season') return null;
  if (!fromThem(fest)) return fest;
  const out = { ...fest };
  if (Array.isArray(fest.artists)) out.artists = fest.artists.filter((a) => !fromThem(a));
  // The desk's own notes on where things came from: on no screen, and about them.
  if (fest.meta) out.meta = { ...fest.meta, note: undefined, sources: (fest.meta.sources || []).filter((s) => !fromThem(s)) };
  return out;
}
