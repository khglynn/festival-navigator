#!/usr/bin/env node
// The monthly tip, taken as it is from the kit Kevin's iPhone apps share
// (github.com/khglynn/ios-apps): the buying, the door to the page, the sheet,
// and what this app sells. Festival keeps its own shell (Capacitor), so it
// carries copies, and this is the only thing that writes them.
//
//   node native/take-shop.mjs <commit>     take that commit's files
//
// A fix belongs in the kit, then here by running this again. taken.json says
// which commit they came from and what each file was; tests/native-shop.test.mjs
// fails when one has been changed here by hand.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const REPO = 'khglynn/ios-apps';
export const HERE = fileURLToPath(new URL('./ios/App/App/Shop/', import.meta.url));
export const FILES = {
  'Shop.swift': 'kit/Shell/Shop.swift',
  'ShopDoor.swift': 'kit/Shell/ShopDoor.swift',
  'AppleTill.swift': 'kit/Shell/AppleTill.swift',
  'tips.js': 'kit/Shell/tips.js',
  'products.json': 'apps/festival/App/products.json',
};
export const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const commit = process.argv[2] || '';
  if (!/^[0-9a-f]{40}$/.test(commit)) { console.error('take-shop: name the whole commit, 40 letters and numbers'); process.exit(2); }
  const taken = {};
  const got = await Promise.all(Object.entries(FILES).map(async ([name, from]) => {
    const res = await fetch(`https://raw.githubusercontent.com/${REPO}/${commit}/${from}`);
    if (!res.ok) throw new Error(`${from} at ${commit}: HTTP ${res.status}`);
    return [name, Buffer.from(await res.arrayBuffer())];
  }));
  mkdirSync(HERE, { recursive: true });
  for (const [name, bytes] of got) { writeFileSync(HERE + name, bytes); taken[name] = hashOf(bytes); }
  writeFileSync(`${HERE}taken.json`, `${JSON.stringify({ repo: REPO, commit, files: taken }, null, 2)}\n`);
  console.log(`take-shop: ${got.length} files from ${REPO} ${commit.slice(0, 7)}`);
}
