import fs from 'node:fs';
import nspell from 'nspell';

const aff = fs.readFileSync('/downloads/DocEdit/web/src/dict/ar.aff');
const dic = fs.readFileSync('/downloads/DocEdit/web/src/dict/ar.dic');
const t0 = Date.now();
const spell = nspell(aff, dic);
const loadMs = Date.now() - t0;

const text = fs.readFileSync('/tmp/ar_page.txt', 'utf8');
const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const tokens = text
  .replace(/[.,،؛:!؟()«»"']/g, ' ')
  .split(/\s+/)
  .map((w) => w.replace(TASHKEEL, '').replace(/^[^\u0621-\u064A]+|[^\u0621-\u064A]+$/g, ''))
  .filter((w) => w && /[\u0621-\u064A]/.test(w));

const flagged = new Map();
let checked = 0;
for (const w of tokens) {
  checked += 1;
  if (!spell.correct(w)) flagged.set(w, (flagged.get(w) || 0) + 1);
}
console.log(JSON.stringify({
  loadMs,
  words: checked,
  uniqueWords: new Set(tokens).size,
  flaggedUnique: flagged.size,
  flaggedTokens: [...flagged.values()].reduce((a, b) => a + b, 0),
  flagged: [...flagged.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60),
}, null, 1));
