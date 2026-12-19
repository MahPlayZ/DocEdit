/*
 * The engine ships one bug this product cannot live with, and it is fixed here rather than in a
 * fork: `@docx-editor.dev/core` publishes only its compiled output, so the patch is applied to the
 * installed package by text, and this script refuses to finish if it cannot find the code it means
 * to change. A silent miss would ship an editor that looks patched and is not.
 *
 * What it fixes: a right-to-left list marker is published at the hanging slot measured from the
 * paragraph's right edge. On a paragraph Word marks right-aligned, the line is aligned at the
 * trailing edge (the physical left), so the text leaves the slot and the bullet hangs at the
 * margin with nothing under it. The marker follows its line instead: it sits at the right edge of
 * the first line's content, which is where a right-to-left line starts, keeping the hanging
 * distance the slot gave it.
 */

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIST = new URL('../node_modules/@docx-editor.dev/core/dist/', import.meta.url).pathname;

const BEFORE = 'let s=r+(o===void 0?l.x:o-l.x-l.width),d=e.picBullet,';

const AFTER =
  'let s=r+(o===void 0?l.x:(function(_sl){' +
  'let _r=void 0;' +
  'for(const _s of n.spans||[]){const _e=_s.box.x+_s.box.width;' +
  'if(Number.isFinite(_e)&&(_r===void 0||_e>_r))_r=_e;}' +
  'const _g=Math.max(0,(e.indent&&Number.isFinite(e.indent.hanging)?e.indent.hanging:0)-l.width);' +
  'return _r!==void 0&&Math.abs(_r+_g-_sl)>l.width?_r+_g:_sl;' +
  '})(o-l.x-l.width)),d=e.picBullet,';

const MARK = 'const _g=Math.max(0,(e.indent&&Number.isFinite(e.indent.hanging)';

let patched = 0;
let already = 0;

for (const name of readdirSync(DIST)) {
  if (!name.endsWith('.js') && !name.endsWith('.cjs')) continue;
  const path = join(DIST, name);
  const text = readFileSync(path, 'utf8');
  if (text.includes(MARK)) {
    already += 1;
    continue;
  }
  if (!text.includes(BEFORE)) continue;
  writeFileSync(path, text.split(BEFORE).join(AFTER));
  patched += 1;
  console.log(`patched ${name}`);
}

if (patched === 0 && already === 0) {
  console.error(
    'The engine code this build patches was not found in node_modules/@docx-editor.dev/core/dist. ' +
      'The installed engine version changed; re-check the right-to-left list marker before building.'
  );
  process.exit(1);
}

console.log(`engine patch: ${patched} file(s) patched, ${already} already patched`);
