// Names as people and festivals really have them (2026-12-23): a crew can be
// started for every festival on the list, and a round avatar shows a whole
// letter, whatever the name begins with.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crewNameFor } from '../js/crew.js';
import { NAME_LIMITS, validName } from '../js/name-rules.mjs';
import { initialOf } from '../js/util.js';

const INDEX = JSON.parse(readFileSync(new URL('../data/festivals/index.json', import.meta.url), 'utf8'));

test('every festival on the list names a crew the server takes', () => {
  assert.ok(INDEX.length > 20);
  for (const f of INDEX) assert.ok(validName(crewNameFor(f), NAME_LIMITS.crewName), `${f.id}: ${crewNameFor(f)}`);
});

test('and reads as its festival', () => {
  assert.equal(crewNameFor({ name: 'Sips & Sounds', year: '\'27' }), 'Sips and Sounds ’27');
  assert.equal(crewNameFor({ name: 'R&B Fest' }), 'R and B Fest');
  assert.equal(crewNameFor({ name: 'Portola', year: '\'26' }), 'Portola ’26');
  assert.equal(crewNameFor({ name: `${'x'.repeat(39)}🪩`, year: '\'27' }), 'x'.repeat(39), 'cut at the limit, never through an emoji');
  for (const odd of [{ name: '"<>"' }, { name: '__proto__' }, {}, null]) assert.equal(crewNameFor(odd), 'Our crew');
});

test('an avatar’s letter is the first whole character of the name', () => {
  assert.equal(initialOf('Ana'), 'A');
  assert.equal(initialOf('🌈 Sam'), '🌈');
  assert.equal(initialOf('👩‍🚀 Jo'), '👩‍🚀', 'an emoji made of several');
  assert.equal(initialOf('Émile'), 'É', 'a letter and its accent, stored as two');
  assert.equal(initialOf('Jo Ann', 2), 'JO');
  assert.equal(initialOf(''), '?');
  assert.equal(initialOf(undefined), '?');
});
