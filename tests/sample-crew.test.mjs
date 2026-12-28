// The sample crew (/?sample): what it holds, and the pretend server it talks
// to. That nothing of it reaches a real crew or this phone's own storage is a
// browser's to prove: tests/browser/sample-crew.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer, asItWas, sampleDoc, SAMPLE_FEST, SAMPLE_FRIENDS, SAMPLE_ME, SAMPLE_MOMENT, SAMPLE_TOKEN } from '../js/sample-crew.js';
import { TOKEN_RE, validateMergedDoc } from '../api/_lib/crew-shared.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/festivals/${f}.json`, import.meta.url), 'utf8'));
const fest = asItWas(read(SAMPLE_FEST));
const crew = (method, body, query = `t=${SAMPLE_TOKEN}`) => answer({ name: 'crew', method, query: new URLSearchParams(query), body });

test('the sample is a crew the real server would take', () => {
  assert.deepEqual(validateMergedDoc(sampleDoc()), { ok: true });
  assert.match(SAMPLE_TOKEN, TOKEN_RE, 'the app reads it as it reads any crew’s');
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(page.includes(`[#&]g=${SAMPLE_TOKEN}(`), 'and index.html knows a link to it for the sample');
});

test('everything picked, and every card with a note, is on the wall it shows', () => {
  const names = new Set(fest.artists.map((a) => a.name));
  const { selections, notes } = sampleDoc().festivals[SAMPLE_FEST];
  const strays = [...Object.keys(selections), ...Object.keys(notes.artist)].filter((n) => !names.has(n));
  assert.deepEqual(strays, [], 'spelled as the festival file spells them');
  const says = Object.values(notes.artist).flatMap((thread) => Object.values(thread));
  assert.ok(says.every((n) => Date.parse(n.ts) < Date.parse(SAMPLE_MOMENT)), 'nobody has written from the future');
  assert.ok(!Object.values(selections).some((by) => SAMPLE_ME in by), 'the visitor’s first pick is theirs to make');
});

test('it is a night when somebody has to choose: sets are on, and friends want different ones', () => {
  const { selections } = sampleDoc().festivals[SAMPLE_FEST];
  const musts = (artist) => Object.entries(selections[artist]).filter(([, l]) => l === 4).map(([n]) => n);
  assert.deepEqual([musts('Robyn'), musts('Kettama'), musts('Fatboy Slim')], [['Maya', 'Priya'], ['Jonah'], ['Theo']]);
  assert.deepEqual(SAMPLE_FRIENDS.map((f) => f.name), ['Maya', 'Jonah', 'Priya', 'Theo', 'Rosa']);
});

test('the festival is as it stood that night, without the street fair that shared the weekend', () => {
  assert.equal(fest.status, 'scheduled');
  assert.deepEqual([...new Set(fest.artists.map((a) => a.day))].filter((d) => /folsom/i.test(d)), []);
  assert.ok(!('Folsom' in fest.dayMeta));
  const rows = asItWas(read('index'));
  assert.equal(rows.find((r) => r.id === SAMPLE_FEST).status, 'scheduled');
  assert.deepEqual(rows.filter((r) => r.id !== SAMPLE_FEST), read('index').filter((r) => r.id !== SAMPLE_FEST), 'and no other festival is touched');
});

test('it takes a pick as the server does, and does nothing else a server does', () => {
  const pick = { festivals: { [SAMPLE_FEST]: { selections: { Robyn: { [SAMPLE_ME]: 4 } } } } };
  const after = crew('POST', { data: pick, sv: 4 });
  assert.equal(after.status, 200);
  assert.deepEqual(after.json.festivals[SAMPLE_FEST].selections.Robyn, { Maya: 4, Priya: 4, Theo: 2, Rosa: 3, [SAMPLE_ME]: 4 });
  assert.deepEqual(crew('GET').json, after.json, 'and has it the next time it is asked');
  assert.equal(crew('GET', null, 't=somebody-elses-crew-token').status, 403, 'only for the sample’s own crew');
  assert.equal(crew('POST', { name: 'New', people: {} }, '').status, 403, 'a new crew is made on the real site');
  for (const name of ['person', 'file', 'import-schedule', 'festival-add', 'report', 'access']) {
    assert.equal(answer({ name, method: 'POST', query: new URLSearchParams(), body: {} }).status, 403, name);
  }
});
