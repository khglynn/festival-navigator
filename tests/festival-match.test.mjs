// "Already here" (add yours, 2026-12-16): js/festival-match.mjs decides when
// a typed name, or what a lookup found, is a festival the list already has.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchFestival, nameKey, yearOf } from '../js/festival-match.mjs';

const INDEX = [
  { id: 'electric-forest-2027', name: 'Electric Forest', year: "'27", status: 'lineup', waiting: true },
  { id: 'acl-2026', name: 'ACL', year: "'26", status: 'archived' },
  { id: 'acl-2027', name: 'ACL', year: "'27", status: 'lineup' },
  { id: 'sips-and-sounds-2027', name: 'Sips & Sounds', year: "'27", status: 'lineup' },
  { id: 'sonar-2027', name: 'Sónar', year: "'27", status: 'lineup' },
  { id: 'austin-winter-2027', name: 'Austin Winter', year: "'27", kind: 'season', status: 'lineup' },
  { id: 'door-fest-2026', name: 'Door Fest', year: "'26", status: 'lineup', custom: true },
];
const id = (typed) => (matchFestival(typed, INDEX) || {}).id || null;

test('a typo, a filler word or a missing year still finds the festival', () => {
  assert.equal(id('electric forrest'), 'electric-forest-2027');
  assert.equal(id('Electric Forest Festival 2027'), 'electric-forest-2027');
  assert.equal(id('sips and sounds'), 'sips-and-sounds-2027');
  assert.equal(id('Sonar'), 'sonar-2027');
  assert.equal(id('Door Fest'), 'door-fest-2026', 'the crew\'s own festivals count too');
});

test('a year typed is a year meant; without one, the current festival wins', () => {
  assert.equal(id('ACL 2026'), 'acl-2026');
  assert.equal(id("ACL '27"), 'acl-2027');
  assert.equal(id('ACL'), 'acl-2027');
  assert.equal(id('Electric Forest 2028'), null);
});

test('short names must match exactly, and a different festival is not "already here"', () => {
  assert.equal(id('AOL'), null);
  assert.equal(id('Electric Zoo'), null);
  assert.equal(id('Shaky Knees'), null);
  assert.equal(id('Austin Winter'), null, 'a city season is never what someone is adding here');
  assert.equal(id('fest'), null);
});

test('years are read the ways people type them', () => {
  assert.equal(yearOf('Bonnaroo 2027'), '27');
  assert.equal(yearOf("'27"), '27');
  assert.equal(yearOf('Coachella ’26'), '26');
  assert.equal(yearOf('Blink 182 Fest'), null);
  assert.equal(yearOf('Coachella (2027)'), '27');
  assert.equal(id('Electric Forest 2027!'), 'electric-forest-2027');
  assert.equal(nameKey('The Electric Forest Music Festival 2027'), 'electric forest');
});

test('every live festival in the real list matches itself by its own name and year', () => {
  const real = JSON.parse(readFileSync(new URL('../data/festivals/index.json', import.meta.url), 'utf8'));
  const rows = (Array.isArray(real) ? real : real.festivals || []).filter((f) => f.kind !== 'season');
  assert.ok(rows.length > 10);
  for (const f of rows) {
    const hit = matchFestival(`${f.name} ${f.year}`, rows);
    assert.equal(hit && hit.id, f.id, `${f.name} ${f.year}`);
  }
});
