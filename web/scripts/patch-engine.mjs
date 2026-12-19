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

/* ---------------------------------------------------------------------------------------------
 * The heading outline the table of contents is built from.
 *
 * The engine collects headings from BODY paragraphs only, and only through a paragraph STYLE:
 * a heading inside a table cell and a paragraph whose own `w:outlineLvl` makes it a heading are
 * both left out, so the contents lists fewer headings than Word's own contents would, and fewer
 * than this app's navigation pane shows. The pane reads the file the way Word does; the contents
 * is taught the same rule here.
 *
 * Two surgical changes in `collectDocumentOutline` and the body walker it uses:
 *   1. the walk descends into tables (rows and cells, nested tables too), keeping document order;
 *   2. a paragraph with no heading style still counts when its own `w:outlineLvl` is 0..8.
 * ------------------------------------------------------------------------------------------- */

const OUTLINE_WALK_BEFORE =
  'return !t||t.kind==="textValue"?[]:t.children.filter(n=>n.kind==="paragraph")}';

const OUTLINE_WALK_AFTER =
  'if(!t||t.kind==="textValue")return [];' +
  'const walk=list=>{const out=[];for(const n of list){' +
  'if(n.kind==="paragraph"){out.push(n);continue}' +
  'if(n.kind==="table"){for(const row of n.children){' +
  'if(row.kind!=="tableRow")continue;' +
  'for(const cell of row.children){' +
  'if(cell.kind!=="tableCell")continue;' +
  'out.push(...walk(cell.children));}}}' +
  '}return out};return walk(t.children)}';

const OUTLINE_LEVELS_BEFORE =
  'function Xt(e,t){let n=yt(t);if(n.size===0)return [];let r=[];for(let o of gt(e)){if(!q(o))continue;' +
  'let i=ht(o);if(i===void 0)continue;let c=n.get(i);if(c===void 0)continue;';

const OUTLINE_LEVELS_AFTER =
  'function Xt(e,t){let n=yt(t);let r=[];for(let o of gt(e)){if(!q(o))continue;' +
  'let i=ht(o),c=i===void 0?void 0:n.get(i);' +
  'if(c===void 0){const _p=Ke(o,"pPr"),_l=_p?Ke(_p,"outlineLvl"):void 0,_v=_l?z(_l,"val"):void 0;' +
  '_v!==void 0&&/^[0-8]$/.test(_v)&&(c=Number(_v));}' +
  'if(c===void 0)continue;';

const OUTLINE_MARK = 'const _p=Ke(o,"pPr")';

let outlinePatched = 0;
let outlineAlready = 0;

for (const name of readdirSync(DIST)) {
  if (!name.endsWith('.js') && !name.endsWith('.cjs')) continue;
  const path = join(DIST, name);
  const text = readFileSync(path, 'utf8');
  if (text.includes(OUTLINE_MARK)) {
    outlineAlready += 1;
    continue;
  }
  if (!text.includes(OUTLINE_WALK_BEFORE) && !text.includes(OUTLINE_LEVELS_BEFORE)) continue;
  if (!text.includes(OUTLINE_WALK_BEFORE) || !text.includes(OUTLINE_LEVELS_BEFORE)) {
    console.error(
      `The heading-outline code was only half found in ${name}; refusing to patch it. ` +
        'Re-check what the contents lists against the navigation pane before building.'
    );
    process.exit(1);
  }
  const next = text
    .split(OUTLINE_WALK_BEFORE)
    .join(OUTLINE_WALK_AFTER)
    .split(OUTLINE_LEVELS_BEFORE)
    .join(OUTLINE_LEVELS_AFTER);
  writeFileSync(path, next);
  outlinePatched += 1;
  console.log(`patched the heading outline in ${name}`);
}

if (outlinePatched === 0 && outlineAlready === 0) {
  console.error(
    'The heading-outline code the contents is built from was not found in the installed engine. ' +
      'Re-check what the contents lists against the navigation pane before building.'
  );
  process.exit(1);
}

console.log(`heading outline patch: ${outlinePatched} file(s) patched, ${outlineAlready} already patched`);

