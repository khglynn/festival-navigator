// The sample crew (/?sample): what somebody who just walked in is shown, since
// a crew is otherwise reachable only by its link. The festival is the real one,
// Portola 2026, on its Saturday night; the friends are invented, and so is
// every pick and note. Never put a real crew's name, pick or note in here: this
// file is public.
//
// Two halves. The crew itself, and `answer`, the server it talks to: js/sample.js
// sends every /api/ call here instead of out, so picking and writing notes work
// and none of it leaves the page. A reload starts it over.
import { deepMerge } from './merge.js';

export const SAMPLE_FEST = 'portola-2026';
export const SAMPLE_TOKEN = 'the-sample-crew-of-portola'; // a token's shape, and no crew's
export const SAMPLE_ME = 'You';
export const SAMPLE_ADDRESS = '/?sample';
// Robyn is on, Fatboy Slim starts in thirteen minutes on the next stage over.
export const SAMPLE_MOMENT = '2026-09-26T19:42:00-07:00';

// Is this page the sample? js/sample.js says so, once nothing it does can reach
// this phone's own crews or the server.
export const inSample = () => typeof window !== 'undefined' && window.__fnSample === true;

// name: colour (palette.js BOARD)
const PEOPLE = { Maya: 2, Jonah: 1, Priya: 4, Theo: 3, Rosa: 0, [SAMPLE_ME]: 5 };
export const SAMPLE_FRIENDS = Object.entries(PEOPLE).filter(([name]) => name !== SAMPLE_ME).map(([name, colorIndex]) => ({ name, colorIndex }));

// Artist: how much each of them wants it (1 to 3, and 4 is a must), in this
// order. Maya is here for pop, Jonah lives in the Warehouse, Priya has a plan,
// Theo has seen them all before, Rosa likes it strange.
const ORDER = ['Maya', 'Jonah', 'Priya', 'Theo', 'Rosa'];
const PICKS = {
  // Saturday
  'Airwolf Paradise': [1, 2, 0, 0, 0], 'erika b2b sfcowboy': [0, 1, 0, 0, 2], 'Sam Alfred': [0, 2, 0, 0, 0],
  'Gelli Haha': [2, 0, 1, 0, 4], 'Ranger Trucco b2b Alisha': [0, 3, 0, 0, 0], 'MGNA Crrrta': [0, 0, 0, 0, 3],
  Tricky: [0, 1, 0, 4, 2], 'Six Sex': [1, 0, 0, 0, 3], 'Oskar Med K': [0, 0, 2, 0, 0], 'Chloé Caillet': [0, 3, 2, 0, 0],
  Fcukers: [3, 1, 3, 0, 4], 'Mike D 5D': [0, 2, 1, 4, 0], 'Groove Armada': [1, 0, 3, 3, 0], Nimino: [2, 0, 3, 0, 0],
  'Tove Lo': [4, 0, 2, 0, 2], Jyoty: [0, 3, 0, 0, 1], 'Max Styler': [0, 2, 0, 0, 0], 'DJ Shadow': [0, 3, 0, 4, 1],
  Bassvictim: [0, 0, 0, 0, 4], Robyn: [4, 0, 4, 2, 3], Kettama: [0, 4, 0, 1, 0], Jigitz: [0, 0, 0, 0, 1],
  'Fatboy Slim': [1, 2, 3, 4, 0], 'Beltran b2b Ben Sterling': [0, 3, 0, 0, 0], 'Nate Sib': [0, 0, 0, 0, 2],
  'Dog Blood': [0, 3, 4, 1, 2], Prospa: [0, 4, 1, 0, 0], 'Melanie C': [4, 0, 0, 2, 3], Soulwax: [0, 2, 3, 4, 3],
  Despacio: [1, 2, 0, 3, 3],
  // Sunday
  'Mind Enterprises': [0, 0, 1, 2, 0], 'Channel Tres': [2, 2, 4, 0, 0], 'SG Lewis': [3, 0, 3, 0, 0], Mochakk: [0, 3, 0, 0, 0],
  'Zara Larsson': [4, 0, 2, 0, 2], 'Swedish House Mafia': [4, 0, 3, 1, 0], Azzecca: [0, 2, 0, 0, 0], Adéla: [3, 0, 0, 0, 3],
  underscores: [1, 0, 0, 0, 4], Ninajirachi: [0, 1, 2, 0, 4], horsegiirL: [2, 0, 0, 1, 4], Parcels: [2, 0, 4, 3, 1],
  VTSS: [0, 3, 0, 0, 2], 'Marlon Hoffstadt': [0, 2, 0, 0, 0], Tiësto: [2, 0, 0, 1, 0], Overmono: [0, 4, 2, 2, 0],
  'Four Tet': [0, 4, 2, 4, 1], ear: [0, 0, 0, 0, 2], 'Ben UFO': [0, 4, 0, 1, 0], Daphni: [0, 3, 2, 4, 0], Kelela: [3, 0, 3, 0, 3],
  JT: [2, 0, 0, 0, 2],
  // The late nights
  '2manydjs': [0, 0, 0, 4, 0], 'The Hellp': [0, 0, 0, 0, 3], 'Boys Noize': [0, 3, 1, 0, 0], 'Two Shell': [0, 3, 0, 0, 2],
};

// [who, when (their time, on the festival's own days), what, the replies]
const NOTES = {
  fest: [
    ['Priya', '22T20:14', 'Meet inside the gate, left side, 12:45 both days. If you’re late you’re buying.'],
    ['Theo', '23T09:30', 'I’m driving. Room for four. Whoever’s last can ride with the folding chairs.', [
      ['Rosa', '23T09:41', 'You can’t bring folding chairs, Theo.'],
    ]],
    ['Maya', '25T21:05', 'House rule: nobody films Robyn. We watch it with our eyes.'],
  ],
  day: {
    '2026-09-26': [['Priya', '26T11:05', 'Doors at one. Eat first. Sunscreen is in my bag, ask nicely.']],
    '2026-09-26|Afters': [['Rosa', '26T17:50', 'Fcukers again at Public Works, 1 AM. Who’ll still be standing?', [
      ['Jonah', '26T17:58', 'Me. Obviously.'],
    ]]],
    '2026-09-27': [['Jonah', '26T14:20', 'Nobody talk to me before Ben UFO.']],
  },
  artist: {
    Robyn: [['Maya', '26T18:41', 'Front left, by the rail. I have waited years for this.', [
      ['Theo', '26T18:55', 'I only know the sad dancing one.'],
      ['Rosa', '26T18:56', 'They are ALL the sad dancing one.'],
    ]]],
    'Fatboy Slim': [['Theo', '26T19:20', 'Leaving Robyn at 7:50 to get a spot. Not up for debate.', [
      ['Maya', '26T19:21', 'You will walk out on Robyn over my dead body.'],
      ['Priya', '26T19:24', 'I’ll stay for the last song and run. Save me a spot.'],
    ]]],
    Kettama: [['Jonah', '26T19:22', 'Already in the Warehouse. Come find me when you’re done crying.']],
    'Dog Blood': [['Priya', '26T17:20', 'THE set tonight. Left speakers, 8:50.', [
      ['Jonah', '26T17:31', 'In till 9:40, then Prospa.'],
    ]]],
    Prospa: [['Jonah', '26T17:33', 'Back left, by the big fan. If you know, you know.']],
    'Melanie C': [['Maya', '26T16:02', 'Sporty Spice is playing a TENT at 9:50 and none of you can stop me.', [
      ['Rosa', '26T16:04', 'Stop you? I’m bringing the tracksuit.'],
      ['Theo', '26T16:30', '…save me a spot.'],
    ]]],
    Soulwax: [['Theo', '26T16:45', 'Dog Blood till 9:50, then Crane. Who’s with me?', [
      ['Priya', '26T17:02', 'Ask me after the first drop.'],
    ]]],
    Bassvictim: [['Rosa', '26T18:52', 'Just me? Fine. More floor.']],
    Fcukers: [['Rosa', '26T17:34', 'Best thing all day and it isn’t close.']],
    Despacio: [['Theo', '26T15:40', 'If you lose me, I’m under the mirror ball.']],
    'Four Tet': [['Theo', '25T19:10', 'Four Tet or Parcels. This is a hostage situation.', [
      ['Priya', '25T19:12', 'Parcels.'],
      ['Jonah', '25T19:12', 'Four Tet.'],
      ['Maya', '25T19:15', 'Swedish House Mafia.'],
    ]]],
    horsegiirL: [['Rosa', '25T22:40', 'She is half horse and she is a DJ. I don’t know what more you people want.']],
  },
};

function born() {
  let n = 0;
  const stamp = (when) => new Date(`2026-09-${when}:00-07:00`).toISOString();
  const thread = (rows, re = null) => rows.flatMap(([author, when, text, replies = []]) => {
    const ts = stamp(when);
    const id = `${author}.${Date.parse(ts)}.sample${n += 1}`;
    return [[id, { author, ts, text, ...(re ? { re } : {}) }], ...thread(replies, id)];
  });
  const threads = (byTarget) => Object.fromEntries(Object.entries(byTarget).map(([target, rows]) => [target, Object.fromEntries(thread(rows))]));
  const fest = thread(NOTES.fest);
  return {
    v: 4,
    meta: { name: 'A sample crew', createdAt: stamp('01T09:00'), inviteFestId: SAMPLE_FEST },
    people: Object.fromEntries(Object.entries(PEOPLE).map(([name, colorIndex]) => [name, { colorIndex }])),
    festivals: {
      [SAMPLE_FEST]: {
        selections: Object.fromEntries(Object.entries(PICKS).map(([artist, levels]) => [artist,
          Object.fromEntries(ORDER.map((name, i) => [name, levels[i]]).filter(([, level]) => level))])),
        notes: { fest: Object.fromEntries(fest), day: threads(NOTES.day), artist: threads(NOTES.artist) },
        pins: { [fest[0][0]]: { by: 'Priya', ts: stamp('22T20:15'), on: true } },
      },
    },
    spotify: {}, spotifyStats: {}, affinity: {},
  };
}

// The crew as the page's own server holds it.
let doc = null;
export const sampleDoc = () => doc || (doc = born());

// One call the app made to /api/<name>: { status, json }. The crew's document
// is read and written as the real one is (the same merge); everything else a
// server does (files, a lookup, a person's own link) is for a crew of your own.
const NOT_HERE = { status: 403, json: { error: 'This crew is a sample. Start your own to do that.' } };
export function answer({ name, method, query, body }) {
  if (name === 'festival-add' && method === 'GET') return { status: 200, json: { festivals: [] } };
  if (name !== 'crew' || query.get('t') !== SAMPLE_TOKEN) return NOT_HERE;
  if (method === 'POST' && body && body.data) doc = deepMerge(sampleDoc(), body.data);
  return { status: 200, json: sampleDoc() };
}

// The festival's own files, as they stood that Saturday: marked past only once
// it was over. The sample keeps to the festival and its late nights, and leaves
// out the street fair that shared the weekend.
export function asItWas(json) {
  const then = (f) => (f && f.id === SAMPLE_FEST ? { ...f, status: 'scheduled' } : f);
  if (Array.isArray(json)) return json.map(then);
  const { Folsom, ...dayMeta } = json.dayMeta || {};
  return then({
    ...json,
    dayMeta,
    artists: json.artists.filter((a) => a.day !== 'Folsom').map((a) => (a.day === 'Afters & Folsom' ? { ...a, day: 'Afters' } : a)),
  });
}
