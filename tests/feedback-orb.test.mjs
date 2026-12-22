// Kevin's feedback orb (index.html, the last inline script), run as shipped: his own browser asks for one script, and
// everybody else's asks for nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const HTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ORB = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((s) => s.includes('gs-me'));

function asked(cookie) {
  const added = [];
  vm.runInNewContext(ORB[0], { document: { cookie, createElement: () => ({ dataset: {} }), head: { append: (el) => added.push(el) } } });
  return added;
}

test('a visitor loads nothing, whatever cookies they have', () => {
  assert.equal(ORB.length, 1);
  assert.equal(HTML.split('gabby.kevinhg.com/api').length, 2, 'the address is in that script alone');
  for (const cookie of ['', 'a=1; b=2', 'gs-me=0', 'gs-me=10', 'not-gs-me=1']) assert.deepEqual(asked(cookie), [], cookie);
});

test("Kevin's browser loads the orb, under this app's name on Gabby's list", () => {
  for (const cookie of ['gs-me=1', 'a=1; gs-me=1; b=2']) {
    const [el, ...more] = asked(cookie);
    assert.equal(more.length, 0);
    assert.equal(el.src, 'https://gabby.kevinhg.com/api/mark.js');
    assert.equal(el.dataset.app, 'festival');
  }
});
