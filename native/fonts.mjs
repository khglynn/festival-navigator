// The widgets' two typefaces (native/ios/App/Widgets), made from the site's own
// files as the app is built, so nothing binary is checked in and the two never
// differ. iOS wants TrueType, and the site's are woff2.
//
// Anton is changed in one way. Its lines are half as tall again as its letters,
// which the site takes off with CSS (line-height). SwiftUI has no such thing
// before iOS 26, so the file itself says a line is as tall as its letters,
// sitting where `line-height: 1` puts them.
//
//   node native/fonts.mjs [folder]     by itself; native/build-www.mjs does it too
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const WIDGETS = join(ROOT, 'native/ios/App/Widgets');
export const WIDGET_FONTS = { 'Anton.ttf': 'anton-400-latin.woff2', 'Inter.ttf': 'inter-var-latin.woff2' };
const LINE = { up: 0.924, down: 0.076 }; // of the letter size: one in all

const sum = (b, from, length) => {
  let n = 0;
  for (let i = from; i < from + length; i += 4) n = (n + (b[i] ?? 0) * 0x1000000 + (b[i + 1] ?? 0) * 0x10000 + (b[i + 2] ?? 0) * 0x100 + (b[i + 3] ?? 0)) % 0x100000000;
  return n;
};
export function tablesOf(b) {
  const at = {};
  for (let i = 0; i < b.readUInt16BE(4); i++) {
    const row = 12 + i * 16;
    at[b.toString('latin1', row, row + 4)] = { row, sum: b.readUInt32BE(row + 4), from: b.readUInt32BE(row + 8), length: b.readUInt32BE(row + 12) };
  }
  return at;
}

// A TrueType file whose lines are `up` and `down` this tall. Three places hold
// it: hhea, which is Apple's, and OS/2's two.
export function withLine(ttf, { up, down }) {
  const b = Buffer.from(ttf);
  const { head, hhea, 'OS/2': os2 } = tablesOf(b);
  const em = b.readUInt16BE(head.from + 18);
  const [a, d] = [Math.round(up * em), Math.round(down * em)];
  for (const at of [hhea.from + 4, os2.from + 68]) {
    b.writeInt16BE(a, at);
    b.writeInt16BE(-d, at + 2);
    b.writeInt16BE(0, at + 4);
  }
  b.writeUInt16BE(a, os2.from + 74);
  b.writeUInt16BE(d, os2.from + 76);
  // The file's own sums, put right: these tables', then the whole of it.
  b.writeUInt32BE(0, head.from + 8);
  for (const t of [hhea, os2, head]) b.writeUInt32BE(sum(b, t.from, t.length), t.row + 4);
  b.writeUInt32BE((0x100000000 + 0xB1B0AFBA - sum(b, 0, b.length)) % 0x100000000, head.from + 8);
  return b;
}
export const sumsRight = (b) => sum(b, 0, b.length) === 0xB1B0AFBA;

export async function widgetFonts(out = WIDGETS) {
  const { decompress } = (await import('wawoff2')).default;
  for (const [name, from] of Object.entries(WIDGET_FONTS)) {
    const ttf = Buffer.from(await decompress(readFileSync(join(ROOT, 'assets/fonts', from))));
    writeFileSync(join(out, name), name === 'Anton.ttf' ? withLine(ttf, LINE) : ttf);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await widgetFonts(process.argv[2]);
