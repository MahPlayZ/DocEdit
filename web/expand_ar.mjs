import fs from 'node:fs';
const affPath = 'src/dict/ar.aff';
const dicPath = 'src/dict/ar.dic';
const aff = fs.readFileSync(affPath, 'utf8');
const aliases = new Map();
for (const line of aff.split('\n')) {
  const m = /^AF\s+(\S+)\s+#\s*(\d+)\s*$/.exec(line.trim());
  if (m) aliases.set(m[2], m[1]);
}
console.log('aliases:', aliases.size);
const lines = fs.readFileSync(dicPath, 'utf8').split('\n');
const out = [];
let expanded = 0, kept = 0;
for (const line of lines) {
  const slash = line.indexOf('/');
  if (slash < 0) { out.push(line); kept += 1; continue; }
  const word = line.slice(0, slash);
  const flags = line.slice(slash + 1).trim();
  if (!/^[\d,]+$/.test(flags)) { out.push(line); continue; }
  const parts = flags.split(',').map((n) => aliases.get(n) || '');
  const full = parts.join('');
  out.push(full ? `${word}/${full}` : word);
  expanded += 1;
}
fs.writeFileSync('src/dict/ar.expanded.dic', out.join('\n'));
console.log('expanded', expanded, 'untouched', kept, 'size', fs.statSync('src/dict/ar.expanded.dic').size);
