import fs from 'node:fs';
import { loadModule } from 'hunspell-asm';
const t0 = Date.now();
const factory = await loadModule();
const aff = factory.mountBuffer(fs.readFileSync('src/dict/ar.aff'), 'ar.aff');
const dic = factory.mountBuffer(fs.readFileSync('src/dict/ar.dic'), 'ar.dic');
const spell = factory.create(aff, dic);
console.log('load ms', Date.now() - t0);
for (const w of ['كتاب','الكتاب','القرآن','الصلاة','المسلمين','اللغة','العربية','مقدسة','البيت','وبالعديد','للطلاب','كككك']) {
  console.log(w, spell.spell(w));
}
console.log('suggest:', spell.suggest('كككك').slice(0,4));
