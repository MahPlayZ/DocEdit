import fs from 'node:fs';
import nspell from 'nspell';
const aff = fs.readFileSync('src/dict/ar.aff');
const dic = fs.readFileSync('src/dict/ar.dic');
const spell = nspell(aff, dic);
for (const w of ['كتاب','الكتاب','القرآن','الصلاة','المسلمين','مدرسة','اللغة','العربية','مقدسة','بيت','البيت','يكتب','مكتوب']) {
  console.log(w, spell.correct(w));
}
console.log('suggestions for كككك:', spell.suggest('كككك').slice(0,5));
