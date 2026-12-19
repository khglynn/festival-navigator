// The two big libraries a note's file may need (pdf.js, libheif), put where the
// page loads them from. They are npm packages pinned by package-lock.json, and
// `npm install` runs this after itself (package.json postinstall), so 4 MB of
// minified code is neither kept in the repo nor waiting for anyone to read it.
// The iOS bundle and the tests call it too: a worktree that shares another's
// node_modules never ran an install of its own.
//
// It lives here and not in scripts/ because Vercel never gets that folder
// (.vercelignore), and its install is what puts these files on the site.
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PLACED = {
  'pdfjs/pdf.min.mjs': 'pdfjs-dist/legacy/build/pdf.min.mjs',
  'pdfjs/pdf.worker.min.mjs': 'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
  'pdfjs/LICENSE': 'pdfjs-dist/LICENSE',
  'libheif/libheif-bundle.mjs': 'libheif-js/libheif-wasm/libheif-bundle.mjs',
  'libheif/LICENSE': 'libheif-js/libheif-wasm/LICENSE',
};

export function place(root = ROOT) {
  for (const [to, from] of Object.entries(PLACED)) {
    const src = join(root, 'node_modules', from);
    const dest = join(root, 'vendor', to);
    if (!existsSync(src)) throw new Error(`vendor/place.mjs: ${from} is not installed. Run npm ci.`);
    if (existsSync(dest) && statSync(dest).size === statSync(src).size) continue;
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(src, dest);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) place();
