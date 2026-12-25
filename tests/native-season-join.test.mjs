// Joining a season-only crew in the iPhone app with the join request failing:
// the offline join queued the stand-in as a festival of the crew's (review,
// 2026-12-25).
import test from 'node:test';
import assert from 'node:assert/strict';
import { settleUntil } from './helpers/shell-rig.mjs';
import { openSeasonCrew } from './helpers/season-crew.mjs';

const it = await openSeasonCrew('seasonjoin_guest1_01234', { post: () => { throw new TypeError('Load failed'); } }); // gitleaks:allow (made up for this test: no such crew)
test.after(() => it.shell.close());

test('a join that fails queues the person and no festival', async () => {
  await it.leftAlone();
  const shelf = await it.shelf();
  shelf.querySelector('.js-field').value = 'Newbie';
  shelf.querySelector('.js-field').dispatchEvent(new it.shell.dom.window.Event('input', { bubbles: true }));
  shelf.querySelector('.js-go').click();
  await settleUntil(() => (it.state.pendingChanges.people || {}).Newbie, { timeout: 4000 });
  assert.ok((it.state.pendingChanges.people || {}).Newbie, 'they are in, on this phone');
  await it.leftAlone();
});
