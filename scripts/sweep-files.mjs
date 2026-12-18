#!/usr/bin/env node
// The files in storage that no note uses any more (api/_lib/files.mjs
// strayFiles): a crew deleted by hand, a cleanup that failed, an upload nobody
// finished. Run it after deleting a crew.
//
//   node scripts/sweep-files.mjs             says what there is, removes nothing
//   node scripts/sweep-files.mjs --delete    removes them, for good
//       needs DATABASE_URL and BLOB_READ_WRITE_TOKEN, both production's: with
//       another database, every file would look unused
import { neon } from '@neondatabase/serverless';
import { blobStore, strayFiles } from '../api/_lib/files.mjs';

const mb = (list) => (list.reduce((n, b) => n + b.size, 0) / 1024 ** 2).toFixed(1);
async function main() {
  if (!process.env.DATABASE_URL || !blobStore.on()) { console.error('needs DATABASE_URL and BLOB_READ_WRITE_TOKEN in the environment'); process.exitCode = 2; return; }
  const blobs = [];
  for await (const b of blobStore.each()) blobs.push(b);
  // Read after the list, so a note written meanwhile still keeps its file.
  const crews = await neon(process.env.DATABASE_URL)`SELECT token, doc FROM crews`;
  const files = blobs.filter((b) => b.pathname.startsWith('f/'));
  const strays = strayFiles(blobs, crews);
  console.log(`${files.length} files, ${mb(files)} MB. No note uses ${strays.length} of them (${mb(strays)} MB).`);
  if (!process.argv.includes('--delete') || !strays.length) return;
  // Every file unused is what a wrong database looks like, not a tidy one.
  if (strays.length === files.length && files.length > 10) { console.error('That is all of them: is this the production database? Nothing removed.'); process.exitCode = 1; return; }
  for (let i = 0; i < strays.length; i += 100) await blobStore.remove(strays.slice(i, i + 100).map((b) => b.pathname));
  console.log('Removed.');
}
main().catch((e) => { console.error((e && e.constructor && e.constructor.name) || 'failed'); process.exitCode = 1; });
