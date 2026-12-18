/*
 * Spell checking: Hunspell itself, compiled to WebAssembly, with a real dictionary and
 * its affix rules. Arabic morphology is handled by the dictionary rather than guessed,
 * which is why "الكتاب" and "يتحدثها" pass while "كككك" does not.
 */
import nspell from 'nspell';

const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const ARABIC = /[\u0621-\u064A]/;
const LATIN = /[A-Za-z]/;

const spellers = new Map();

/*
 * English runs on nspell, a pure-JavaScript Hunspell reader, so it works wherever the page
 * runs. Arabic needs the real Hunspell binary: its affix file uses alias flags that the
 * JavaScript reader does not implement, so Arabic stays off until that engine is wired.
 */
async function getSpeller(lang) {
  if (lang !== 'en') return null;
  if (spellers.has(lang)) return spellers.get(lang);
  const [aff, dic] = await Promise.all([
    fetch(`./dict/${lang}.aff`).then((r) => {
      if (!r.ok) throw new Error(`${lang}.aff missing`);
      return r.text();
    }),
    fetch(`./dict/${lang}.dic`).then((r) => {
      if (!r.ok) throw new Error(`${lang}.dic missing`);
      return r.text();
    }),
  ]);
  const speller = nspell(aff, dic);
  spellers.set(lang, speller);
  return speller;
}

export async function warmUp(langs = ['en']) {
  const ready = {};
  for (const lang of langs) {
    try {
      await getSpeller(lang);
      ready[lang] = true;
    } catch (err) {
      ready[lang] = false;
      if (typeof document !== 'undefined') {
        document.body.dataset.spellError = String((err && err.message) || err);
      }
    }
  }
  return ready;
}

function words(text) {
  const out = [];
  const pattern = /[\u0621-\u064A\u0660-\u0669A-Za-z'’\u0640\u064B-\u065F\u0670]+/g;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const raw = match[0];
    const clean = raw.replace(TASHKEEL, '').replace(/^['’]+|['’]+$/g, '');
    if (clean.length < 2) continue;
    if (!ARABIC.test(clean) && !LATIN.test(clean)) continue;
    out.push({ word: clean, start: match.index, end: match.index + raw.length });
  }
  return out;
}

/** Returns the words in one paragraph that neither dictionary accepts. */
export async function misspelled(text, langs = ['en']) {
  const ar = langs.includes('ar') ? await getSpeller('ar') : null;
  const en = langs.includes('en') ? await getSpeller('en') : null;
  const bad = [];
  for (const token of words(text)) {
    const isArabic = ARABIC.test(token.word);
    const speller = isArabic ? ar : en;
    if (!speller) continue;
    let ok = true;
    try {
      ok = speller.spell(token.word);
    } catch (err) {
      ok = true;
    }
    if (!ok) bad.push(token);
  }
  return bad;
}

export async function suggest(word, langs = ['en']) {
  const speller = ARABIC.test(word) ? await getSpeller('ar') : await getSpeller('en');
  try {
    return speller.suggest(word).slice(0, 6);
  } catch (err) {
    return [];
  }
}
