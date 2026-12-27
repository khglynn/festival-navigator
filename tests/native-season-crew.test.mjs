// The iPhone app opening a crew whose only festival is a city season, which the
// app leaves out. It shows something, says why, and writes nothing: opening the
// catalog's default for real put a festival nobody asked for into the crew, for
// every friend in it (review, 2026-12-24).
import test from 'node:test';
import assert from 'node:assert/strict';
import { openSeasonCrew } from './helpers/season-crew.mjs';

const it = await openSeasonCrew('seasoncrew_member_01234', { me: 'Kevin' }); // gitleaks:allow (made up for this test: no such crew)
test.after(() => it.shell.close());

test('a season-only crew opens on a stand-in, says so, and the crew is left alone', async () => {
  assert.match(it.shell.$('toast-root').textContent, /is on the website, not in the app\. Showing .+ for now/);
  await it.leftAlone();
});
