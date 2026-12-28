// People hidden on this phone (2026-12-24): their notes and photos stop
// showing here, and nobody is told. It is this phone's alone and never goes in
// the crew doc (AGENTS.md, "mute/hide is viewer-side only"). Their picks stay
// on the cards: who is going where is the crew's plan, not something they said.
//
// Kept by name and by the public person id, so someone who renames themselves
// stays hidden. One list a crew: a Ben you hid here is not every Ben.
import * as state from '../state.js';
import * as crew from '../crew.js';
import { hideNotesBy } from './model.js';
import { loadJSON, saveLS, removeLS } from '../util.js';

const KEY = (token) => `fn_hidden_v1_${token}`;
let at = null;   // the crew `list` was read for
let list = [];   // [{ name, pid }]
const keptFor = (token) => {
  const kept = token ? loadJSON(KEY(token), []) : [];
  return Array.isArray(kept) ? kept.filter((h) => h && typeof h.name === 'string') : [];
};
function mine() {
  const token = state.getCrewToken();
  if (token !== at) {
    at = token;
    list = keptFor(token);
  }
  return list;
}

export function isHidden(name) {
  const hidden = mine();
  if (!hidden.length || name === crew.me(at)) return false; // never yourself
  const pid = (state.people()[name] || {}).pid;
  return hidden.some((h) => h.name === name || (pid && h.pid === pid));
}
// The same question about a crew that may not be the one on screen, whose people
// are `people` (glance.js: the iPhone's widgets read every crew you're in).
export function hidesIn(token, people = {}) {
  const hidden = keptFor(token);
  return (name) => hidden.some((h) => h.name === name || (!!h.pid && h.pid === (people[name] || {}).pid));
}
hideNotesBy(isHidden); // the one place every note is read (model.js notesFor)

// The names hidden here, as the crew calls them now.
export const hiddenNames = () => mine().map((h) => {
  const now = h.pid && state.activePeople().find(([, p]) => p.pid === h.pid);
  return now ? now[0] : h.name;
});

export function setHidden(name, on) {
  const pid = (state.people()[name] || {}).pid || null;
  const same = (h) => h.name === name || (pid && h.pid === pid);
  list = [...mine().filter((h) => !same(h)), ...(on ? [{ name, pid }] : [])];
  if (list.length) saveLS(KEY(at), JSON.stringify(list)); else removeLS(KEY(at));
}
