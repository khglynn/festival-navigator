# Pinned notes and photos (2026-12-18)

A look waiting on Kevin's Go. Kevin's ask (Slack, 2026-12-18, dictated):
"if it's a pinned note then it shows up with a little text preview above
that day or at the top of the screen ... if they have like an upload of the
map for the festival like that shows up at the top and it's like map right
and then anything else comments just like stays in its existing notes flow
with a little count ... a really flexible way to allow people to expand how
they're using the app or website".

- The look (private artifacts on Kevin's claude.ai): plan page
  https://claude.ai/artifact/KPwnjLsbrHwN58UtohivY3, mock-ups
  https://claude.ai/artifact/FEgem4fkEwut2PVGnmzREL.
- Open with Kevin: where festival pins sit (top of the wall, my pick; a
  Pinned pill above the bottom bar; or both), and his yes to keeping crew
  photos (the PR asks again with its Approve button either way).

This replaces LEDGER 23 ("pinned notes on the wall", offered in September
with no answer; `2026-09-25-portola-live/LEDGER.md`).

## What we found in the code

- Pins exist, device-local: `fn_pins_v1` in localStorage, `model.togglePin`
  and `sortWithPins`, the `Pin` in each root's cue line (`js/v3/notes.js`).
  A pin only sorts its note to the top of its own sheet and folds its
  replies to a count. Nothing shows on the wall.
- The wall opens on a day; there is no festival header at the top. Festival
  notes live at the foot (`NOTES · <FEST>` and `festWhisper`). Day notes
  whisper under their room head (`dayWhisper`).
- Note links are plain text today.
- The crew doc is capped at 256 KB (`api/_lib/crew-shared.mjs` LIMITS), so
  photos cannot ride in it. Note text is capped at 500.
- `js/v3/import.js` `imagePayload` already shrinks an image through a canvas
  (a re-encode drops EXIF, GPS included). Its fallback sends the raw file
  when decoding fails: photos must refuse instead, or a location rides out.

## The design

**Shared pins.** `festivals[fid].pins[noteId] = { by, ts, on }`, a keyed
object (never an array: `jsonb_deep_merge` replaces arrays), merged by the
existing single atomic UPDATE. Unpin writes `on: false` (a tombstone, so a
concurrent pin and unpin settle by the newer `ts` at read time). Anyone in
the crew may pin or unpin any note; the server validates the shape, the
note id regex and `by` as an active member name. The device-local pins are
removed (`fn_pins_v1` read never again; nothing private is promoted).

**Where a pin shows.** It follows the note's target, and nothing rolls up:
a fest note's pin is a tile in a row at the top of the wall; a date's (or a
section-on-a-date's) pin is a line directly under that room head, above its
whisper; an artist note's pin stays first in that artist's sheet, no tile.
A tile is the note's first line cut to about 24 characters, with the photo
as its thumbnail, else a link or note glyph. Tap: a photo opens the photo
viewer (full screen, pinch zoom, Open the notes, Unpin); anything else opens
its sheet. Pinned roots stay first in their sheet and say "Pinned by <name>".

**Photos.** A note may carry `photo: { id, w, h }` (id 22 url-safe random
chars; w/h so the bubble reserves its box). One per note.

- Store: a private Vercel Blob store connected to the production project
  (OIDC, no key to paste). Path `crews/<sha256(crew token) hex, first
  32>/<id>.jpg`. Never a public URL: `GET /api/photo?id=` with
  `X-Crew-Token` streams it back (`Cache-Control: private, max-age=31536000,
  immutable`); the server derives the prefix from the token, so a guessed id
  under another crew's prefix is unreachable. Blob is banned for the crew
  doc for its eventually consistent reads (AGENTS.md); a write-once photo
  under a fresh random path has no such race, and the uploader shows its own
  local copy until the server's reads.
- Upload: `POST /api/photo` with the crew token, body a JPEG the phone made
  (about 2000 px long side, quality ~.8, ≤1.5 MB, magic-byte checked), under
  the 4.5 MB function body cap. A cap of 200 photos per crew (a blob `list`
  of the prefix on upload). Delete: the author's note delete also calls
  `DELETE /api/photo?id=` (crew token; the id must be one of that author's
  notes in the doc).
- Location: the canvas re-encode is the strip. A decode failure refuses the
  photo ("Can't open this photo"), never sends the original.
- Offline: the shrunk JPEG and its note wait together in IndexedDB; the note
  is written to the crew only after the upload lands, so no friend ever sees
  a broken photo. The bubble shows "Waiting for signal: sends itself when
  you're back".
- Offline viewing: the service worker (and `native/shell.js` in the app)
  keeps fetched photos in a cache of their own, and a phone pre-fetches every
  pinned photo of its current festival, so the map opens with no signal.
- Cost (Vercel docs, read 2026-12-18): Hobby includes 1 GB storage, 10 GB
  Blob transfer, 10,000 simple and 2,000 advanced operations a month and
  pauses rather than bills; about 2,000 photos at ~0.5 MB. Private reads
  stream through a function, so they also count Fast Data Transfer (100 GB
  on Hobby). Neon was rejected: on its free plan a full project refuses
  writes, which would freeze picks and notes too.

**Links.** URLs in note text become `<a>` (https and http only,
`rel="noopener noreferrer"`, `target="_blank"`), built node by node; text
stays textContent.

**Usage events** (errlog `USAGE` allowlist): `photo_add`, `pin_set`,
`pin_clear`, booleans only.

## Merge

A public app starting to keep photos: the PR goes out with
`gabby-pr-create --ask` for Kevin's Approve. No new database tables. The
Blob store is created and connected on Kevin's Vercel account (free on
Hobby); if creating it is refused to a worker, it becomes his one step.
