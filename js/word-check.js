// A note is checked for these before it is saved (2026-12-24): Apple asks any
// app where people post to each other for a filter (guideline 1.2). A crew is
// friends, and friends swear, so swearing passes. What stops is a slur, or
// telling somebody to kill themselves. Telling them not to is what a friend says
// ("don't ... getting there"), so that passes. So does a common Spanish nickname
// that is also a slur in English. A list can't judge meaning, so Report is the
// other half (js/v3/report.js).
//
// Written in ROT13, so nobody meets the words themselves by reading the repo.
const WORDS = ('snt sntf avttre avttref avttn avttnf snttbg snttbgf snttbgel xvxrf fcvp fcvpf puvax puvaxf tbbx tbbxf jrgonpx jrgonpxf '
  + 'genaal genaavrf enturnq enturnqf cnxv cnxvf ornare ornaref qnexvr qnexvrf xlf').split(' ');
const HARM = ['xvyy lbhefrys', 'xvyy lbhefryirf', 'xvyy hefrys', 'xvyy he frys'];
const PHRASES = [...HARM, 'uvgyre jnf evtug', 'tnf gur wrjf', 'fvrt urvy'];
// Two old sayings that only look like one.
const SAYINGS = /\bpuvaxf? va (?:gur|zl|lbhe|uvf|ure|bhe|gurve) nezbh?e\b|\bfcvp (?:naq|a|&) fcna\b/;
const read = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97));
const sayings = new RegExp(SAYINGS.source.replace(/\\b|[a-z]/g, (c) => (c === '\\b' ? c : read(c))), 'g');
const words = new Set(WORDS.map(read));
const phrases = PHRASES.map(read);
// "Don't", "never", "no need to", then the words, with only a few small ones
// allowed between, each where a kind sentence has it: "don't go", "don't even try
// to". Anything looser lets an insult typed with no comma through ("don't even
// try just ..."). A comma is a new sentence, and "why don't you" is no kindness.
// Nor are "no reason not to", "if you don't" and "you never": TURNED catches what
// turns the words round, and those stay to be stopped.
// (No lookbehind: iOS 15 can't read one, and the whole app would not start.)
const TURNED = "((?:(?:if|unless)\\s+\\w+|reason|excuse|why)\\s+|you\\s+(?=never))?";
const DONT = "(?:(?:do|did|should|need)(?:n['’]?t|\\s+not)|let['’]?s\\s+not|never|not\\s+to|to\\s+not|no\\s+(?:need|reason)\\s+to)";
const BETWEEN = '(?:(?:\\s+you\\s+dare)?(?:\\s+go(?:(?:\\s+out)?(?:\\s+there)?\\s+and)?)?|(?:\\s+(?:ever|even|actually|literally))*(?:\\s+(?:have|need|try)\\s+to)?)';
const KINDLY = new RegExp(`\\b${TURNED}${DONT}${BETWEEN}\\s+(?:${[...HARM, 'xlf'].map(read).join('|').replace(/ /g, '\\s+')})\\b`, 'g');

const LOOKS_LIKE = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
// Null, or what to tell the person: the words that stopped it, as they are read here.
export function wordProblem(text) {
  const plain = String(text ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(sayings, ' ').replace(KINDLY, (all, unkind) => (unkind ? all : ' '));
  // As written, and with the usual stand-ins read as letters.
  for (const t of [plain, plain.replace(/[013457@$!]/g, (c) => LOOKS_LIKE[c])]) {
    const said = t.split(/[^a-z]+/).filter(Boolean);
    // "s.p.e.l.l.e.d out": a run of single letters is one word.
    const spelled = t.match(/\b[a-z](?:[^a-z\n]{1,2}[a-z]\b){2,}/g) || [];
    const all = [...said, ...spelled.map((r) => r.replace(/[^a-z]/g, ''))];
    // "wooooord" is "word" or "woord": a letter held down is tried both ways.
    const word = all.find((w) => [w, w.replace(/(.)\1{2,}/g, '$1'), w.replace(/(.)\1{2,}/g, '$1$1')].some((v) => words.has(v)));
    if (word) return problem(word);
    const line = ` ${said.join(' ')} `;
    const phrase = phrases.find((p) => line.includes(` ${p} `));
    if (phrase) return problem(phrase);
  }
  return null;
}
const problem = (found) => `“${found}” can’t go in a note. Change it and save again.`;
