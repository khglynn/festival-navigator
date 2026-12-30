# Vendored libraries

Upstream's bytes, unchanged unless a row says otherwise. Nothing here is built
or minified by us. The two small ones are kept here: to update one, copy the
same file out of the new npm tarball, then fix this table and its test.

pdf.js and libheif are 4 MB, so they are npm packages instead, pinned by
`package-lock.json`, and `npm install` puts their files here (`place.mjs`; git
ignores them). To update one, change its version in `package.json`, read what
changed, then fix this table and the hashes in `tests/attach.test.mjs`, which
are red until you do.

| File | What | Version, source | sha256 |
| --- | --- | --- | --- |
| `html2canvas.min.js` | draws the schedule picture (`js/v3/tools.js`) | 1.4.1, MIT, https://html2canvas.hertzen.com | |
| `uqr.mjs` | the Invite QR (`js/v3/qr.js`) | 0.1.3, MIT, https://github.com/unjs/uqr | `tests/qr.test.mjs` |
| `pdfjs/pdf.min.mjs` | draws PDF pages (`js/v3/attach.js`) | pdfjs-dist 4.10.38 `legacy/build/`, Apache-2.0, https://github.com/mozilla/pdf.js | `44ec6f011027ee77791386b66c14876a5fc29e20bf0433c07c6726fff7212b72` |
| `pdfjs/pdf.worker.min.mjs` | its worker | same | `bd88805178a26c729db8c0107a5b630cb900ec070f4d8c7529a3e45530afd41d` |
| `libheif/libheif-bundle.mjs` | decodes a HEIC photo where the browser can't (`js/v3/attach.js`) | libheif-js 1.23.7 `libheif-wasm/`, LGPL-3.0, https://github.com/catdad-experiments/libheif-js (libheif: https://github.com/strukturag/libheif) | `14edb3c35672a4d535e53ec0335863d83f206fe7ed32ce10fdd73c397ab5fec0` |
| `libheif/decode-worker.mjs` | ours: the worker that runs it | | |

`tests/attach.test.mjs` pins the pdfjs and libheif hashes.

Each library's licence sits beside it (`LICENSE`). libheif is LGPL: it stays a
separate, replaceable file, and this row is where its source is named.

**Why pdf.js 4.10.38 and not the newest.** The 6.x legacy build is made for
Safari 18 and up, and 5.x keeps two image decoders in separate `.wasm`
binaries. 4.10.38 is made for Safari 16.4 (an iPhone 8's last system), and
everything a page needs is in these two files. It is outside the range of both
"arbitrary JavaScript" advisories (GHSA-wgrm-67xf-hhpq, 4.1.392 and earlier;
GHSA-hq66-cqwq-w95j, 5.6.83 to 6.2.107; read again 2026-12-30), and attach.js
turns its `eval` path off as well. Move up once iOS 18 is the floor, or if an
advisory names it. Until then Dependabot doesn't offer its new majors
(`.github/dependabot.yml`); an advisory that names it still brings the fix as a
pull request, and a high or critical one turns CI's `npm audit` red.

**Why libheif-js's wasm bundle.** The wasm rides inside the module as text, so
there is one file and no second fetch; it has no `eval`;
and it is two thirds the size of heic-to, which wraps the same decoder.
