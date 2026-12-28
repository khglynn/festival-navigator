// What the page says for the iPhone's widgets at some made-up moments, for the
// Simulator's checks to draw (native/ios/App/Checks/Drawn.swift reads them from
// nights.json). tests/native-glance.test.mjs fails when the file isn't what the
// page says now; this writes it again:
//
//   node tests/helpers/nights.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { madeUpNight, ME } from '../../native/made-up-night.mjs';

export const FILE = fileURLToPath(new URL('../../native/ios/App/Checks/nights.json', import.meta.url));

export async function nights() {
  const { glanceOf } = await import('../../js/v3/glance.js');
  const { picksFor } = await import('../../js/v3/model.js');
  const MIN = 60000;
  const eight15 = Date.UTC(2026, 9, 3, 1, 15); // a Friday in Austin
  const { fest, doc } = madeUpNight(eight15 - 23 * MIN, eight15);
  const say = (now, { file = fest, crew = doc } = {}) => {
    const mine = [{ doc: crew, me: ME }];
    const picks = picksFor(crew, file.id);
    const sources = Object.keys(picks).length ? [{ fid: file.id, fest: file, picks, me: ME, person: crew.people[ME], folded: [] }] : [];
    return { now, ...glanceOf(mine, sources, now) };
  };
  const long = JSON.parse(JSON.stringify({ file: fest, crew: doc }).replaceAll('Skrillex', 'King Gizzard & The Lizard Wizard').replaceAll('Robyn', 'Fisher b2b Chris Lake').replaceAll('T-Mobile', 'American Express').replaceAll('"colorIndex":0', '"colorIndex":4'));
  const sips = { id: 'sips', name: 'Sips & Sounds', status: 'lineup', dates: 'March 5–6, 2027', startsOn: '2027-03-05', location: 'Austin, TX', artists: [{ name: 'Someone' }] };
  return {
    'next': say(eight15 - 23 * MIN),
    'clash': say(eight15 + 10 * MIN),
    'last one': say(eight15 + 190 * MIN),
    'morning': say(eight15 - 9 * 60 * MIN),
    'long names': say(eight15 - 23 * MIN, long),
    'months away': say(eight15, { file: sips, crew: { ...doc, festivals: { sips: { selections: { Someone: { [ME]: 4 } } } } } }),
    'nothing': say(eight15, { crew: { ...doc, festivals: {} } }),
  };
}
export const written = (all) => `${JSON.stringify(all, null, 1)}\n`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const page = { origin: 'capacitor://localhost', hostname: 'localhost', host: 'localhost', protocol: 'capacitor:', hash: '', href: 'capacitor://localhost/' };
  globalThis.location = page;
  globalThis.window = { location: page };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => ({ getItem: () => null, setItem() {}, removeItem() {} }) });
  writeFileSync(FILE, written(await nights()));
}
