// One made-up night for the Simulator's look at the widgets and the card: the
// drawing Kevin said yes to (2026-12-28), with someone on, someone soon and a
// clash after, two friends going to the next set and four to the one after (two of
// them with one initial, so two letters). The acts are ACL 2026's; the times, the picks and the people are nobody's.
// Read by glancecheck.html in a test build, and by the tests.
export const ME = 'Ada';
const FID = 'made-up-night';
const MIN = 60000;

// Whatever hour the check runs at, it's evening at the festival: a zone where
// it's now 7-something PM (Etc's signs are the other way round).
export function eveningZone(now) {
  const by = 19 - new Date(now).getUTCHours();
  const ahead = by > 14 ? by - 24 : by;
  return { zone: ahead === 0 ? 'Etc/GMT' : `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}`, shift: ahead * 60 * MIN };
}

// `first`: when the next set starts. Everything else is around it.
export function madeUpNight(now, first) {
  const { zone, shift } = eveningZone(now);
  const clock = (t) => {
    const d = new Date(t + shift);
    const h = d.getUTCHours();
    return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  };
  const set = (name, stage, from, to) => ({ name, stage, time: `${clock(first + from * MIN)} - ${clock(first + to * MIN)}` });
  const artists = [
    set('The Chainsmokers', 'Snapchat', -65, 15),
    set('Skrillex', 'T-Mobile', 0, 105),
    set('Charli xcx', 'American Express', 25, 115),
    set('Robyn', 'T-Mobile', 180, 240),
  ];
  const fest = {
    id: FID, name: 'Made-up Night', status: 'scheduled', timezone: zone, dates: 'October 2–4, 2026', location: 'Austin, TX',
    artists: artists.map((a) => ({ name: a.name, day: 'Friday' })),
    days: { Friday: { stages: ['T-Mobile', 'Snapchat', 'American Express'], artists } },
    dayMeta: { Friday: { wd: 'Fri', iso: new Date(now + shift).toISOString().slice(0, 10) } },
  };
  const selections = {
    'The Chainsmokers': { [ME]: 2, Lena: 1 },
    Skrillex: { [ME]: 4, Jess: 4, Max: 3 },
    'Charli xcx': { [ME]: 3, Lena: 4, Jess: 3, Max: 2, Lou: 2 },
    Robyn: { [ME]: 1 },
  };
  const people = { [ME]: { colorIndex: 0 }, Jess: { colorIndex: 1 }, Lena: { colorIndex: 2 }, Max: { colorIndex: 3 }, Lou: { colorIndex: 4 } };
  return { fest, doc: { v: 4, people, festivals: { [FID]: { selections } } } };
}
