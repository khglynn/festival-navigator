// The cities the season feed reads (2026-12-02). A city is one entry here and
// nothing else: scripts/season-feed.mjs --city <id> reads its sources, merges
// them and writes its seasons (`<id>-winter-2027` …), and the app lists each
// city's seasons as their own run (js/v3/events.js seasonLead, seasonNeighbours,
// both keyed on `location`). Adding a third city is a new entry, a first run
// and a PR; tests/season-cities.test.mjs holds every entry to the rules below.
//
// What an entry says, and why each part is here:
// - id: the first word of every season id and of its registry file
//   (data/seasons/<id>-artists.json). A pick key: never changes once written.
// - name: the start of each season's name ("Austin Winter", "DFW Winter"),
//   which the wall header prints in capitals, so short.
// - location: one string for the whole city. The app groups a city's seasons
//   by it (the chevrons, the lead two), so every season of a city carries
//   exactly this.
// - timezone: the city's clock (the "updated today" line, on-sale times).
// - center: where the keyed sources look, and how far (miles).
// - sources: which readers run. 'do512' is Austin's local listings site; the
//   keyed ones are JamBase and Ticketmaster. Not read, on purpose: Do214
//   (DoStuff's Dallas site; its robots.txt disallows ClaudeBot and GPTBot and
//   says ai-train=no, so not without DoStuff's OK), Edmtrain (its API terms
//   forbid combining its events with other sources, showing them more than a
//   day old, and storing past shows, which is everything this feed does) and
//   Resident Advisor (robots.txt refuses Claude). PLAN: claude-plans/
//   2026-11-29-season-2027/PLAN.md, Sources.
// - do512: the rooms Do512 is read for, by slug, with the name the app shows.
// - rooms: how sources spell the city's main rooms, mapped to one name each
//   (two spellings of one room would be two locations, and could split a show
//   in two). Any room not named here keeps its own (tidied) name.
// - maps: hand-checked map links for main rooms. Any other room gets a map
//   search from the street and town a source printed.
// - grounds: festival grounds, whose shows belong to that festival's own file.
// - festivals: which of the app's festivals are in this city (by their
//   `location`), so a show a festival file already carries is not doubled.
// - expect: the plausible run, decided before trusting one (the data rule):
//   upcoming shows between [low, high], and at least `next90` in 90 days.

const AUSTIN = {
  id: 'austin',
  name: 'Austin',
  location: 'Austin, TX',
  timezone: 'America/Chicago',
  center: { lat: 30.2672, lon: -97.7431, miles: 15 },
  sources: ['do512', 'jambase', 'ticketmaster'],
  do512: [
    ['moody-center', 'Moody Center'], ['moody-amphitheater-at-waterloo-park', 'Moody Amphitheater'],
    ['acl-live-at-the-moody-theater', 'ACL Live'], ['3ten', '3TEN'], ['germania-insurance-amphitheater', 'Germania Amphitheater'],
    ['stubb-s', "Stubb's"], ['mohawk-austin', 'Mohawk'], ['historic-scoot-inn', 'Scoot Inn'], ['emo-s', "Emo's"],
    ['antone-s', "Antone's"], ['the-continental-club', 'Continental Club'], ['the-concourse-project', 'Concourse Project'],
    ['brushy-street-commons', 'Brushy Street'], ['kingdom-austin', 'Kingdom'], ['vulcan-gas-company', 'Vulcan Gas Co.'],
    // The theatre rooms (Kevin, 2026-11-29: "We're doing theatre shows too
    // yeah?"): touring Broadway, ballet and plays as well as concerts.
    ['bass-concert-hall', 'Bass Concert Hall'], ['long-center-for-the-performing-arts', 'Long Center'],
    ['paramount-and-stateside-theatres', 'Paramount Theatre'],
  ],
  // How the sources spell those rooms (checked 2026-09-24/25).
  rooms: [
    [/^(acl live|austin city limits live)\b/, 'ACL Live'], [/^3ten\b/, '3TEN'],
    [/^moody amphitheater/, 'Moody Amphitheater'], [/^moody center/, 'Moody Center'],
    [/^germania|^circuit of the americas amphitheater/, 'Germania Amphitheater'], [/^stubb/, "Stubb's"],
    [/^mohawk/, 'Mohawk'], [/^(historic )?scoot inn/, 'Scoot Inn'], [/^emo'?s/, "Emo's"], [/^antone/, "Antone's"],
    [/^(the )?continental club/, 'Continental Club'], [/^(the )?concourse project/, 'Concourse Project'],
    [/^brushy street|^the parish/, 'Brushy Street'], [/^kingdom/, 'Kingdom'], [/^vulcan gas/, 'Vulcan Gas Co.'],
    [/^radio[\s/-]*east/, 'Radio/East'], [/^circuit of the americas/, 'Germania Amphitheater'],
    [/^bass concert hall/, 'Bass Concert Hall'], [/^long center|^(michael (&|and) susan )?dell hall/, 'Long Center'],
    // The Stateside, next door, was the State Theater: JamBase still says so.
    [/^(paramount|stateside|state theat)/, 'Paramount Theatre'], [/^darrell k\.? royal/, 'Darrell K Royal Stadium'],
  ],
  // Checked by hand for the seed, 2026-09-25.
  maps: {
    '3TEN': 'https://maps.google.com/?q=3TEN+ACL+Live,+310+Willie+Nelson+Blvd,+Austin',
    'ACL Live': 'https://maps.google.com/?q=ACL+Live+at+the+Moody+Theater,+310+W+Willie+Nelson+Blvd,+Austin',
    "Antone's": "https://maps.google.com/?q=Antone's+Nightclub,+305+E+5th+St,+Austin",
    'Brushy Street': 'https://maps.google.com/?q=Brushy+Street+Commons,+Austin',
    'Concourse Project': 'https://maps.google.com/?q=The+Concourse+Project,+8509+Burleson+Rd,+Austin',
    'Continental Club': 'https://maps.google.com/?q=The+Continental+Club,+1315+S+Congress+Ave,+Austin',
    "Emo's": "https://maps.google.com/?q=Emo's+Austin,+2015+E+Riverside+Dr,+Austin",
    'Germania Amphitheater': 'https://maps.google.com/?q=Germania+Insurance+Amphitheater,+9201+Circuit+of+the+Americas+Blvd,+Austin',
    Kingdom: 'https://maps.google.com/?q=Kingdom+Nightclub,+Austin',
    Mohawk: 'https://maps.google.com/?q=Mohawk+Austin,+912+Red+River+St,+Austin',
    'Moody Amphitheater': 'https://maps.google.com/?q=Moody+Amphitheater+at+Waterloo+Park,+Austin',
    'Moody Center': 'https://maps.google.com/?q=Moody+Center,+2001+Robert+Dedman+Dr,+Austin',
    'Scoot Inn': 'https://maps.google.com/?q=Historic+Scoot+Inn,+1308+E+4th+St,+Austin',
    "Stubb's": "https://maps.google.com/?q=Stubb's+Waller+Creek+Amphitheater,+801+Red+River+St,+Austin",
    'Vulcan Gas Co.': 'https://maps.google.com/?q=Vulcan+Gas+Company,+418+E+6th+St,+Austin',
    'Bass Concert Hall': 'https://maps.google.com/?q=Bass+Concert+Hall,+2350+Robert+Dedman+Dr,+Austin',
    'Long Center': 'https://maps.google.com/?q=Long+Center+for+the+Performing+Arts,+701+W+Riverside+Dr,+Austin',
    'Paramount Theatre': 'https://maps.google.com/?q=Paramount+Theatre,+713+Congress+Ave,+Austin',
  },
  grounds: /^(zilker park|auditorium shores)$/i,
  festivals: /austin/i,
  expect: { upcoming: [200, 6000], next90: 100 },
};

// Dallas–Fort Worth (Kevin, 2026-11-29: "I'd also do events and festivals
// that are in Dallas"). Centered between the two downtowns, 32 miles out:
// Deep Ellum, Fair Park, Irving's Toyota Music Factory, Grand Prairie,
// Arlington's stadiums and Fort Worth's Stockyards and Ariat Arena are well
// inside; Frisco (30 miles) and Denton (31) just inside. The rooms are the ones the
// 2026-11-29 horizon count read (22 main rooms, music and theatre) and the ones
// the first keyed run spelled two ways (2026-12-17); their spellings are the
// names the rooms go by and the ones they went by before (Gexa and Starplex for
// Dos Equis Pavilion, Verizon Theatre for Texas Trust, Dickies for Ariat Arena,
// renamed 2026-10-26).
const DFW = {
  id: 'dfw',
  name: 'DFW',
  location: 'Dallas–Fort Worth, TX',
  timezone: 'America/Chicago',
  center: { lat: 32.7668, lon: -97.0639, miles: 32 },
  sources: ['jambase', 'ticketmaster'],
  do512: [],
  rooms: [
    [/^american airlines center/, 'American Airlines Center'],
    [/^(dos equis|gexa energy|starplex) pavilion/, 'Dos Equis Pavilion'],
    [/^(the )?pavilion at toyota music factory|^toyota music factory/, 'Toyota Music Factory'],
    [/^(the )?bomb factory/, 'Bomb Factory'],
    [/^(the )?studio at (the )?(bomb )?factory/, 'Studio at the Factory'],
    [/^house of blues/, 'House of Blues Dallas'],
    [/^granada theat/, 'Granada Theater'],
    // Two rooms in one complex: the Ballroom and the Music Hall stay apart.
    [/^south side ballroom/, 'South Side Ballroom'],
    [/^south side music hall/, 'South Side Music Hall'],
    [/^(texas trust (cu )?theat|verizon theat|(the )?theatre at grand prairie)/, 'Texas Trust CU Theatre'],
    [/^majestic theat/, 'Majestic Theatre'],
    [/^(the )?music hall at fair park|^fair park music hall/, 'Music Hall at Fair Park'],
    [/^(margot and bill )?winspear opera house/, 'Winspear Opera House'],
    [/^(the )?echo lounge/, 'Echo Lounge'],
    [/^trees( dallas)?$/, 'Trees'],
    [/^(ariat|dickies) arena/, 'Ariat Arena'],
    [/^billy bob/, "Billy Bob's Texas"],
    [/^(nancy lee and perry r\. )?bass (performance )?hall/, 'Bass Performance Hall'],
    [/^it'?ll do( club)?/, "It'll Do"],
    [/^stereo live( dallas)?/, 'Stereo Live'],
    [/^(morton )?(h\.? )?meyerson/, 'Meyerson Symphony Center'],
    [/^kessler/, 'Kessler Theater'],
    [/^am\/fm/, 'AM/FM'],
    [/^club dada/, 'Club Dada'],
    [/^deep ellum art co/, 'Deep Ellum Art Co.'],
    [/^tulips/, 'Tulips'],
    [/^tannahill/, "Tannahill's"],
    [/^post( at river east)?$/, 'Post at River East'],
    // The hall, not the Lexus Box Garden beside it.
    [/^legacy hall/, 'Legacy Hall'],
    // The sources don't say which of its two stages, so it is one location.
    [/^longhorn (ballroom|backyard)/, 'Longhorn Ballroom'],
  ],
  // No hand-checked links yet: every room gets a map search from the street
  // and town its source printed, which beats an address typed from memory.
  maps: {},
  grounds: null,
  festivals: /dallas|fort worth|arlington|irving|grand prairie|frisco/i,
  // The 2026-11-29 count of 22 main rooms alone was 136 in December and 77,
  // 76, 72 after; the keyed sources reach every room in 32 miles.
  expect: { upcoming: [200, 8000], next90: 100 },
};

export const CITIES = { austin: AUSTIN, dfw: DFW };
