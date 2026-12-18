import fs from 'node:fs';
import { loadModule } from 'hunspell-asm';

const factory = await loadModule();
const spell = factory.create(
  factory.mountBuffer(fs.readFileSync('src/dict/ar.aff'), 'ar.aff'),
  factory.mountBuffer(fs.readFileSync('src/dict/ar.dic'), 'ar.dic')
);

const text = fs.readFileSync('/tmp/ar_page.txt', 'utf8');
const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const tokens = text
  .replace(/[.,،؛:!؟()«»"'’\u066B\u066C]/g, ' ')
  .split(/\s+/)
  .map((w) => w.replace(TASHKEEL, '').replace(/^[^\u0621-\u064A]+|[^\u0621-\u064A]+$/g, ''))
  .filter((w) => w && /[\u0621-\u064A]/.test(w));

const flagged = new Map();
for (const w of tokens) {
  if (!spell.spell(w)) flagged.set(w, (flagged.get(w) || 0) + 1);
}
const flaggedTokens = [...flagged.values()].reduce((a, b) => a + b, 0);
console.log(JSON.stringify({
  words: tokens.length,
  unique: new Set(tokens).size,
  flaggedTokens,
  flaggedUnique: flagged.size,
  rate: +(flaggedTokens / tokens.length * 100).toFixed(2),
  flagged: [...flagged.entries()].sort((a, b) => b[1] - a[1]),
}));
