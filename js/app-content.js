// What the iPhone app leaves out of the festival files (2026-12-24). Apple asks
// for the right to every company's content an app shows (guideline 5.2.2, and
// the content question in App Store Connect), and nobody has given one for the
// city seasons (Do512, JamBase) or for the nights around a festival that came
// off other companies' listings: ACL's late nights, Portola's Afters and
// Folsom. The website keeps them all.
//
// The rule for one entry: a festival's own lineup carries no link of its own;
// a night taken from a listing carries that listing's page or its tickets. The
// app keeps the first kind. (Some of Folsom's parties are for adults, which the
// app's age answers say it has nothing of.)
//
// Used twice, so the app never holds what it doesn't show: js/festivals.js on
// every file it reads inside the app (the live site's files still carry all of
// it), and native/build-www.mjs on the copies that ship in the app.
const LISTED_BY = /\/\/(?:[a-z0-9-]+\.)*(?:do512|dothebay)\.com\b/i;
const fromThem = (v) => LISTED_BY.test(JSON.stringify(v));
const aroundIt = (a) => !!a && !!(a.page || a.tickets || fromThem(a));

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
  const artists = Array.isArray(fest.artists) ? fest.artists.filter((a) => !aroundIt(a)) : fest.artists;
  if (!fromThem(fest) && (!artists || artists.length === fest.artists.length)) return fest;
  const out = { ...fest, artists };
  // What only those nights used goes with them: their rooms and their headings.
  const rooms = new Set([...(artists || []).flatMap((a) => [a.venue, a.stage]), ...Object.values(fest.days || {}).flatMap((d) => d.stages || [])]);
  if (fest.venues) out.venues = Object.fromEntries(Object.entries(fest.venues).filter(([name]) => rooms.has(name)));
  const days = new Set([...Object.keys(fest.days || {}), ...(artists || []).map((a) => a.day).filter(Boolean)]);
  if (fest.dayMeta) out.dayMeta = Object.fromEntries(Object.entries(fest.dayMeta).filter(([k]) => days.has(k)));
  // The desk's own notes on where things came from: on no screen, and about them.
  if (fest.meta) out.meta = { ...fest.meta, note: undefined, sources: (fest.meta.sources || []).filter((s) => !fromThem(s)) };
  return out;
}
