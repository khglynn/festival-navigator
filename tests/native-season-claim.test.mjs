// A guest on a season-only crew in the iPhone app takes a name that is already
// in it. The shelf hands the app its own page's crew, stand-in and all, and the
// stand-in was read back as the crew's festival (review, 2026-12-25).
import test from 'node:test';
import assert from 'node:assert/strict';
import { settleUntil } from './helpers/shell-rig.mjs';
import { openSeasonCrew } from './helpers/season-crew.mjs';

const TOKEN = 'seasonclaim_guest_01234'; // gitleaks:allow (made up for this test: no such crew)
const it = await openSeasonCrew(TOKEN);
test.after(() => it.shell.close());

test('taking your own name leaves the crew with the festivals it had', async () => {
  await it.leftAlone();
  const shelf = await it.shelf();
  [...shelf.querySelectorAll('.js-name')].find((b) => b.textContent.includes('Kevin')).click();
  const taken = () => localStorage.getItem(`fn_me_v3_${TOKEN}`) === 'Kevin';
  if (!taken()) shelf.querySelector('.js-go').click(); // a name is chosen, then confirmed
  await settleUntil(taken, { timeout: 4000 });
  assert.ok(taken(), 'they are Kevin here now');
  await it.leftAlone();
});
