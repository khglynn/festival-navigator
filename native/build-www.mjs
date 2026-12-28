#!/usr/bin/env node
// Build the web bundle the iOS app ships (native/www), from the web app in
// the repo root. The web app has no build step and still has none: this only
// copies it, and adds the one thing the app needs that the web does not.
//
//   node native/build-www.mjs                    the bundle, as TestFlight ships it
//   node native/build-www.mjs --home <https://…> server calls go to another host
//                                                (a preview deploy, for a test build)
//   node native/build-www.mjs --selfcheck        a test build: also bundles native/selfcheck.html,
//                                                the edge check (edgecheck.js), the widgets'
//                                                (glancecheck.html) and the fixture gallery
//                                                (gallery.html), and sends no crash reports or
//                                                usage
//
// What goes in is not a second list: it is the service worker's own
// (APP_CORE and APP_EXTRAS in service-worker.js, which the suite already
// proves complete), plus every festival file as the offline floor, plus the
// libraries a note's file loads when it needs one (read from js/v3/attach.js:
// the web fetches those 4 MB on first use and never ahead). So a file the web
// app gains reaches the iOS app the same day, with nothing to remember here.
//
// What stays out: the city seasons and the late-night lists js/app-content.js
// names. The files that ship are written through it, so none of it is in the app.
//
// The one addition: native/shell.js goes first in the page's <head>, where it
// stands in for the service worker (server calls go to the canonical host,
// festival data is network-first with the bundled copy underneath).
//
// And the app icon: the brand script draws it (scripts/brand-assets.mjs), so
// no picture of it is checked in. The widgets' typefaces are made here too, from
// the site's own (fonts.mjs).
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appCoreFiles } from '../scripts/sw-stamp.mjs';
import { place } from '../vendor/place.mjs';
import { appCatalog, appFestival } from '../js/app-content.js';
import { cutOffHere } from '../tests/helpers/iphone.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');

// Shell extras the app has no use for: the web's own 404 page, and the page
// Spotify sends a browser back to (sign-in is not in the app yet).
const NOT_IN_THE_APP = new Set(['/404.html', '/spotify-callback']);

export const SHELL_TAG = '<script src="/native-shell.js"></script>';
const ANCHOR = '<meta charset="UTF-8">';

export function appExtraFiles(sw) {
  const block = sw.match(/const APP_EXTRAS = \[([\s\S]*?)\];/);
  if (!block) throw new Error('service-worker.js declares no APP_EXTRAS');
  return [...block[1].matchAll(/'(\/[^']+)'/g)].map((m) => m[1]);
}

// What attach.js loads on demand, and what those load beside themselves.
export function onDemandFiles(root = ROOT) {
  const src = readFileSync(join(root, 'js/v3/attach.js'), 'utf8');
  const dirs = new Set([...src.matchAll(/vendored\('([^'/]+)\/[^']+'\)/g)].map((m) => m[1]));
  if (!dirs.size) throw new Error('js/v3/attach.js names no vendored library: how it loads them has changed');
  place(root);
  return [...dirs].flatMap((d) => readdirSync(join(root, 'vendor', d)).map((f) => `/vendor/${d}/${f}`));
}

// A festival file as the app ships it, or null for one it doesn't. The list
// keeps a season's id and kind, nothing more: with no signal the app still has
// to know that a crew's "austin-winter-2027" is one of the website's.
const CATALOG = 'index.json';
export function shippedData(name, json) {
  if (name !== CATALOG) return appFestival(json);
  const ours = new Set(appCatalog(json).list);
  return json.map((f) => (ours.has(f) ? f : { id: f.id, kind: f.kind }));
}
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

// Every file of the bundle, as paths from the web root ('/js/sync.js').
export function bundleFiles(root = ROOT) {
  const sw = readFileSync(join(root, 'service-worker.js'), 'utf8');
  const dir = join(root, 'data/festivals');
  const data = readdirSync(dir)
    .filter((f) => f.endsWith('.json') && shippedData(f, readJson(join(dir, f))))
    .map((f) => `/data/festivals/${f}`);
  const all = [...appCoreFiles(sw), ...appExtraFiles(sw), ...onDemandFiles(root), ...data]
    .filter((f) => f !== '/' && !NOT_IN_THE_APP.has(f));
  return [...new Set(all)].sort();
}

// The page as the app loads it: the shell first, before any other script.
// With `home`, the host a test build's server calls go to.
export function nativePage(html, { home = null } = {}) {
  if (html.split(ANCHOR).length !== 2) throw new Error(`index.html must carry ${ANCHOR} exactly once: the native shell goes right after it`);
  if (html.includes('native-shell.js')) throw new Error('index.html already loads native-shell.js; the bundle adds it');
  if (home !== null && !/^https:\/\/[a-z0-9.-]+$/i.test(home)) throw new Error(`--home must be an https origin, got ${home}`);
  const where = home === null ? '' : `<script>window.__fnNativeHome=${JSON.stringify(home)};</script>\n    `;
  return html.replace(ANCHOR, `${ANCHOR}\n    ${where}${SHELL_TAG}`);
}

// A test build reports nothing: its page carries no report key, which
// js/errlog.js reads as "no report leaves this phone". A Simulator on CI is
// not a person, and its opens and errors do not belong in the crew's numbers.
const REPORT_KEY_RE = /(<meta name="fn-report-key" content=")[^"]*(")/;
export function withoutReports(html) {
  if (!REPORT_KEY_RE.test(html)) throw new Error('index.html carries no <meta name="fn-report-key">: a test build could not switch reports off');
  return html.replace(REPORT_KEY_RE, '$1$2');
}

export function buildWww({ root = ROOT, out = join(HERE, 'www'), home = null, selfcheck = false } = {}) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const files = bundleFiles(root);
  for (const f of files) {
    const from = join(root, f);
    if (!existsSync(from)) throw new Error(`the service worker lists ${f}, and it is not in the repo`);
    if (!f.startsWith('/data/festivals/')) { cpSync(from, join(out, f), { recursive: false }); continue; }
    const was = readJson(from);
    const ours = shippedData(f.slice('/data/festivals/'.length), was);
    if (ours === was) cpSync(from, join(out, f), { recursive: false });
    else { mkdirSync(dirname(join(out, f)), { recursive: true }); writeFileSync(join(out, f), JSON.stringify(ours)); }
  }
  const page = nativePage(readFileSync(join(root, 'index.html'), 'utf8'), { home });
  writeFileSync(join(out, 'index.html'), selfcheck ? withoutReports(page).replace(SHELL_TAG, `${SHELL_TAG}\n    <script src="/native-edgecheck.js"></script>`) : page);
  cpSync(join(HERE, 'shell.js'), join(out, 'native-shell.js'));
  if (selfcheck) {
    // The fixture gallery too: real cards and a wall with a fictional crew,
    // so the Simulator run can picture the app's own drawing without ever
    // touching a real crew.
    cpSync(join(root, 'gallery.html'), join(out, 'gallery.html'));
    // Is anything under the clock or the home indicator, on a real iOS page.
    cpSync(join(HERE, 'edgecheck.html'), join(out, 'native-edgecheck.html'));
    writeFileSync(join(out, 'native-edgecheck.js'), `window.__fnCutOff = ${cutOffHere};\n${readFileSync(join(HERE, 'edgecheck.js'), 'utf8')}`);
    // A made-up night for the widgets and the card, told as the app tells it.
    cpSync(join(HERE, 'glancecheck.html'), join(out, 'native-glancecheck.html'));
    cpSync(join(HERE, 'made-up-night.mjs'), join(out, 'native-made-up-night.js'));
    const check = readFileSync(join(HERE, 'selfcheck.html'), 'utf8');
    writeFileSync(join(out, 'native-selfcheck.html'), home === null ? check : check.replace('<head>', `<head>\n<script>window.__fnNativeHome=${JSON.stringify(home)};</script>`));
  }
  return { out, files: files.length + 1 };
}

// One picture for each way a phone's Home Screen can be set. The names are the
// ones in the icon set's Contents.json.
const ICONS = join(HERE, 'ios/App/App/Assets.xcassets/AppIcon.appiconset');
const ICON_FILES = { light: 'AppIcon-1024.png', dark: 'AppIcon-1024-dark.png', tinted: 'AppIcon-1024-tinted.png' };

async function main() {
  const argv = process.argv.slice(2);
  let home = null;
  let selfcheck = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--home' && argv[i + 1]) home = argv[++i];
    else if (argv[i] === '--selfcheck') selfcheck = true;
    else {
      console.error(`build-www: unknown ${argv[i]}. Usage: node native/build-www.mjs [--home https://host] [--selfcheck]`);
      process.exit(2);
    }
  }
  const { out, files } = buildWww({ home, selfcheck });
  console.log(`build-www: ${files} files in ${out}${home ? ` (server calls go to ${home})` : ''}${selfcheck ? ' (with the self-check page)' : ''}`);
  // Imported here, not at the top: the brand script needs the repo's dev
  // dependencies (resvg), and the tests of the functions above do not.
  const { appIconPng } = await import('../scripts/brand-assets.mjs');
  for (const [look, file] of Object.entries(ICON_FILES)) writeFileSync(join(ICONS, file), appIconPng(look));
  console.log(`build-www: app icon drawn, light, dark and tinted (${ICONS.slice(ROOT.length + 1)})`);
  const { widgetFonts } = await import('./fonts.mjs');
  await widgetFonts();
  console.log('build-www: the widgets’ typefaces made (native/ios/App/Widgets)');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(`build-www: ${e.message}`); process.exit(1); });
}
