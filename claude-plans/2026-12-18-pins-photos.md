# Pinned notes and photos (2026-12-18)

Kevin said Go on 2026-12-18 ("All your picks", plus the notes under
"What his answer changed"). His ask (Slack, 2026-12-18, dictated):
"if it's a pinned note then it shows up with a little text preview above
that day or at the top of the screen ... if they have like an upload of the
map for the festival like that shows up at the top and it's like map right
and then anything else comments just like stays in its existing notes flow
with a little count ... a really flexible way to allow people to expand how
they're using the app or website".

- The look (private artifacts on Kevin's claude.ai): plan page
  https://claude.ai/artifact/KPwnjLsbrHwN58UtohivY3, mock-ups
  https://claude.ai/artifact/FEgem4fkEwut2PVGnmzREL.
- His picks: festival pins at the top of the wall; yes to keeping crew photos
  (the PR asks again with its Approve button).

**What his answer changed** (his words, 2026-12-18): "A little confused about
the flow. Yes the top pins design, but the full notes thread should show the
images and pins and links and stuff like in the normal flow with the ability
to threaded comment and stuff you know? And we need solid file type support.
Heic, pdf, etc. maybe video and if the file size is too big we suggest
sharing a shared photo album link - ya? Thoughtful design there. Keep it
clean elegant and intuitive. I don't want the users hitting random misc
blocks". So: one thread shows everything in place; photos, PDFs and video;
and nothing ever dead-ends (the share-a-link card).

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

**The thread is the home.** A note can carry one file, and so can a reply. The
file draws inside the note: a photo, a PDF's first page with its name and page
count, a video's first frame with a play mark. Replies, the reply door, Edit
and Pin work as on any note. A pinned note sits first, says "Pinned by Ross",
and keeps its whole thread open (the old fold to a reply count is gone).

**Shared pins.** `festivals[fid].pins[noteId] = { by, ts, on }`, keyed objects
(jsonb_deep_merge replaces arrays), through the existing atomic merge. Unpin
writes `on: false`. Anyone in the crew pins or unpins any root note. The
device-local pins (`fn_pins_v1`) are gone; nothing private is promoted.

**Where a pin shows.** It follows its note and nothing rolls up: a festival
pin is a tile at the top of the day the wall opens on (today, at the
festival: above the first day it was off screen at every open), with the count of
festival notes beside it; a date's or section's pin is a tile under that room
head; an artist's stays first in that artist's notes. A tile says the note's
first words, with the picture when there is one. Tap: a photo, PDF or video
opens full screen, where one button goes to its thread; anything else opens
the thread at that note.

**Nothing dead-ends.** Too big, or a kind of file that cannot go in a note:
the composer shows one quiet card that says why in a line and what works
instead (a shared album link, a Drive link), with the field ready for the
paste. Links in notes are tappable, and a shared album says its name.

## The contract (what each part may rely on)

Store: private Vercel Blob `festival-notes-files`, connected to the production
project (env `BLOB_READ_WRITE_TOKEN`). Measured 2026-12-18 from a real
browser: presigned PUT and GET work cross-origin, the size cap is enforced by
the store, XHR upload progress fires, GET answers Range, unsigned is 403.

The file on a note, `note.file`:
`{ id, k, n, w, h, pn, name?, pages?, secs? }`
- `id`: 22 chars of `[A-Za-z0-9_-]`, random, made on the phone.
- `k`: `photo` (jpg) | `gif` | `pdf` | `video` (always stored as mp4).
- `n`: bytes of the file; `pn`: bytes of its preview JPEG, 0 when none.
- `w`, `h`: pixels of the picture shown (1 to 8192), so a note reserves its box.
- `name`: a PDF's file name, up to 80; `pages` 1 to 2000; `secs` 0 to 36000.
A note with a file may have empty text. A tombstone keeps `file`, so the
server knows what to delete.

Paths: `f/<first 32 hex of sha256(crew token)>/<id>.<jpg|gif|pdf|mp4>` and
`.../<id>.p.jpg` for the preview.

`POST /api/file`, header `X-Crew-Token`, JSON body:
- `{op:'put', file}` -> `{put, preview?}`: presigned PUT URLs, 1 hour, each
  capped at the declared bytes. 413 `{error, code:'big'}` over a limit,
  413 `code:'full'` when the crew is at 200 files or 1 GB (counted from live
  notes in its doc), 409 `code:'taken'` when a live note already has the id,
  404 no such crew, 503 `code:'off'` when the store is not configured.
- `{op:'get', files:[{id,k}]}` (up to 60) -> `{urls:{<id>:{url, preview}},
  until}`: presigned GET URLs.
Limits, one number for everything a person picks: 50 MB; previews 2 MB.
Deleting: when a merge tombstones a note that had a file, `api/crew.js`
deletes the file once no live note in the merged doc names it.

On the phone, `js/v3/attach.js` turns a picked File into something sendable:
`prepare(file, { signal, onStep }) -> { ok:true, meta, blob, preview } |
{ ok:false, why:'big'|'kind'|'unreadable', size, kind }`. It never throws.
`meta` is `note.file` without `id`. Location is removed on the phone or the
file is refused: photos by re-drawing them; video by blanking its metadata
boxes. `js/v3/outbox.js` keeps what waits for signal and what was fetched
(IndexedDB); `js/v3/viewer.js` is the full-screen view.

## Cost

Kevin's Vercel account is on Pro, so this is usage, not the free plan the look
page said: about 2 cents per GB stored a month, and the transfer is inside the
plan. A crew's ceiling (1 GB) is about 2 cents a month.

## Merge

A public app starting to keep photos: the PR goes out with
`gabby-pr-create --ask` for Kevin's Approve. No new database tables. The store
was created 2026-12-18 (undo: `vercel blob delete-store`).
