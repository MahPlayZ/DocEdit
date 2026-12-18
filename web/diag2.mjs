import fs from 'node:fs';
import nspell from 'nspell';
const spell = nspell(fs.readFileSync('src/dict/ar.aff'), fs.readFileSync('src/dict/ar.expanded.dic'));
for (const w of ['كتاب','الكتاب','القرآن','الصلاة','المسلمين','اللغة','العربية','مقدسة','البيت','وبالعديد','للطلاب']) {
  console.log(w, spell.correct(w));
}
