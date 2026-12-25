// A note is checked for these before it is saved (2026-12-24): Apple asks any
// app where people post to each other for a filter (guideline 1.2). A crew is
// friends, and friends swear, so swearing passes. What stops is a slur, or
// telling somebody to kill themselves. A list can't judge meaning, so Report is
// the other half (js/v3/report.js).
//
// Written in ROT13, so nobody meets the words themselves by reading the repo.
const WORDS = ('avttre avttref avttn avttnf snttbg snttbgf snttbgel xvxr xvxrf fcvp fcvpf puvax puvaxf tbbx tbbxf jrgonpx jrgonpxf '
  + 'genaal genaavrf enturnq enturnqf cnxv cnxvf ornare ornaref qnexvr qnexvrf xlf').split(' ');
const PHRASES = ['xvyy lbhefrys', 'xvyy hefrys', 'xvyy he frys', 'uvgyre jnf evtug', 'tnf gur wrjf', 'fvrt urvy'];
const read = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97));
const words = new Set(WORDS.map(read));
const phrases = PHRASES.map(read);

const LOOKS_LIKE = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
export function wordProblem(text) {
  const plain = String(text ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  // As written, and with the usual stand-ins read as letters.
  for (const t of [plain, plain.replace(/[013457@$!]/g, (c) => LOOKS_LIKE[c])]) {
    const said = t.split(/[^a-z]+/).filter(Boolean);
    // "s.p.e.l.l.e.d out": a run of single letters is one word.
    const spelled = t.match(/\b[a-z](?:[^a-z\n]{1,2}[a-z]\b){2,}/g) || [];
    const all = [...said, ...spelled.map((r) => r.replace(/[^a-z]/g, ''))];
    // "wooooord" is "word" or "woord": a letter held down is tried both ways.
    if (all.some((w) => [w, w.replace(/(.)\1{2,}/g, '$1'), w.replace(/(.)\1{2,}/g, '$1$1')].some((v) => words.has(v)))) return PROBLEM;
    const line = ` ${said.join(' ')} `;
    if (phrases.some((p) => line.includes(` ${p} `))) return PROBLEM;
  }
  return null;
}
const PROBLEM = 'That has a word that can’t go in a note. Change it and save again.';
