import fs from 'node:fs';
import nspell from 'nspell';
const t0 = Date.now();
const spell = nspell(fs.readFileSync('src/dict/ar.aff'), fs.readFileSync('src/dict/ar.expanded.dic'));
console.log('load ms', Date.now() - t0, 'heap MB', Math.round(process.memoryUsage().heapUsed / 1048576));
for (const w of ['كتاب','الكتاب','القرآن','الصلاة','المسلمين','اللغة','العربية','مقدسة','البيت','وبالعديد','للطلاب']) {
  console.log(w, spell.correct(w));
}
