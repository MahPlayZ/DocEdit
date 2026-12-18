/*
 * Markdown and HTML export, built from the document's own XML rather than from the
 * screen, so headings, lists, tables and inline formatting survive the trip.
 */
import { unzipSync, strFromU8 } from 'fflate';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function attr(el, name) {
  return el ? el.getAttributeNS(W, name) : null;
}

function child(el, tag) {
  if (!el) return null;
  for (const node of el.children) {
    if (node.namespaceURI === W && node.localName === tag) return node;
  }
  return null;
}

function children(el, tag) {
  const out = [];
  if (!el) return out;
  for (const node of el.children) {
    if (node.namespaceURI === W && node.localName === tag) out.push(node);
  }
  return out;
}

const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';

function runText(run) {
  let text = '';
  for (const node of run.children) {
    if (node.namespaceURI !== W) continue;
    if (node.localName === 't') text += node.textContent;
    else if (node.localName === 'tab') text += '\t';
    else if (node.localName === 'br') text += '\n';
  }
  return text;
}

/** The first image relationship inside a run, if it has one. */
function runImage(run, rels) {
  const blip = run.getElementsByTagNameNS(A, 'blip')[0];
  if (!blip) return null;
  const id = blip.getAttributeNS(R, 'embed') || blip.getAttribute('r:embed');
  const target = id ? rels.get(id) : null;
  return target ? target.replace(/^\//, '') : null;
}

function runStyle(run) {
  const rPr = child(run, 'rPr');
  if (!rPr) return {};
  return {
    bold: Boolean(child(rPr, 'b')),
    italic: Boolean(child(rPr, 'i')),
    underline: Boolean(child(rPr, 'u')),
  };
}

function paragraphInfo(par, rels) {
  const pPr = child(par, 'pPr');
  const styleEl = child(pPr, 'pStyle');
  const style = attr(styleEl, 'val') || 'Normal';
  const numPr = child(pPr, 'numPr');
  const ilvl = numPr ? Number(attr(child(numPr, 'ilvl'), 'val') || 0) : null;
  const numbered = Boolean(numPr);
  const bidi = Boolean(child(pPr, 'bidi'));

  let inlines = '';
  const images = [];
  for (const node of par.children) {
    if (node.namespaceURI !== W) continue;
    if (node.localName === 'r') {
      const image = runImage(node, rels);
      if (image) {
        images.push(image);
        continue;
      }
      const text = runText(node);
      if (!text) continue;
      const { bold, italic, underline } = runStyle(node);
      let piece = text;
      if (bold) piece = `**${piece}**`;
      if (italic) piece = `*${piece}*`;
      if (underline) piece = `<u>${piece}</u>`;
      inlines += piece;
    } else if (node.localName === 'hyperlink') {
      const id = node.getAttributeNS(R, 'id') || node.getAttribute('r:id');
      const url = id ? rels.get(id) : null;
      const parts = [];
      for (const run of children(node, 'r')) {
        const text = runText(run);
        if (text) parts.push(text);
      }
      const label = parts.join('');
      if (!label) continue;
      inlines += url ? `[${label}](${url})` : label;
    }
  }

  // Word stores the style id (ListNumber2), not the display name (List Number 2).
  const compact = String(style).replace(/\s+/g, '');
  let heading = 0;
  const headingMatch = /^(Heading|Title)(\d)?$/i.exec(compact);
  if (headingMatch) heading = headingMatch[2] ? Number(headingMatch[2]) : 1;

  const listMatch = /^List(Bullet|Number)(\d)?$/i.exec(compact);
  const listKind = listMatch ? listMatch[1].toLowerCase() : numbered ? 'number' : null;
  const level = listMatch && listMatch[2] ? Number(listMatch[2]) - 1 : ilvl ?? 0;

  return { style, heading, listKind, ilvl: level, bidi, inlines, images };
}

function tableToMarkdown(table, rels) {
  const rows = children(table, 'tr').map((row) =>
    children(row, 'tc').map((cell) =>
      children(cell, 'p')
        .map((p) => paragraphInfo(p, rels).inlines.replace(/\n/g, ' ').trim())
        .join(' ')
    )
  );
  if (!rows.length) return '';
  const width = Math.max(...rows.map((r) => r.length));
  const line = (cells) => `| ${cells.concat(Array(width - cells.length).fill('')).join(' | ')} |`;
  const out = [line(rows[0]), `| ${Array(width).fill('---').join(' | ')} |`];
  rows.slice(1).forEach((r) => out.push(line(r)));
  return out.join('\n');
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function inlineToHtml(markdown) {
  return escapeHtml(markdown)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
}

export function convertDocx(bytes, fileName) {
  const entries = unzipSync(bytes);
  const xmlText = entries['word/document.xml'];
  if (!xmlText) throw new Error('no document.xml');
  const doc = new DOMParser().parseFromString(strFromU8(xmlText), 'application/xml');

  // Relationships carry the real targets: hyperlink URLs and image files.
  const rels = new Map();
  if (entries['word/_rels/document.xml.rels']) {
    const relDoc = new DOMParser().parseFromString(
      strFromU8(entries['word/_rels/document.xml.rels']),
      'application/xml'
    );
    for (const rel of relDoc.getElementsByTagName('Relationship')) {
      rels.set(rel.getAttribute('Id'), rel.getAttribute('Target'));
    }
  }
  const body = doc.getElementsByTagNameNS(W, 'body')[0];
  if (!body) throw new Error('no body');

  const md = [];
  const html = [];
  const listStack = [];
  const imageNames = new Set();

  const walk = (node) => {
    for (const el of node.children) {
      if (el.namespaceURI !== W) continue;
      if (el.localName === 'p') {
        const info = paragraphInfo(el, rels);
        const text = info.inlines.trim();
        if (info.heading) {
          md.push(`${'#'.repeat(Math.min(info.heading, 6))} ${text}`);
          html.push(`<h${Math.min(info.heading, 6)}>${inlineToHtml(text)}</h${Math.min(info.heading, 6)}>`);
        } else if (info.listKind) {
          const width = info.listKind === 'bullet' ? 2 : 4;
          const indent = ' '.repeat(width * info.ilvl);
          const marker = info.listKind === 'bullet' ? '-' : '1.';
          md.push(`${indent}${marker} ${text}`);
          const tag = info.listKind === 'bullet' ? 'ul' : 'ol';
          const dirAttr = info.bidi ? ' dir="rtl"' : '';
          const level = info.ilvl || 0;

          // Nest the HTML lists the way the document nests them, not one flat list.
          while (listStack.length > level + 1) {
            html.push(`</li></${listStack.pop()}>`);
          }
          if (listStack.length === level + 1 && listStack[listStack.length - 1] !== tag) {
            html.push(`</li></${listStack.pop()}>`);
          }
          if (listStack.length === level) {
            html.push(`<${tag}${dirAttr}>`);
            listStack.push(tag);
          } else if (listStack.length === level + 1) {
            html.push('</li>');
          }
          html.push(`<li>${inlineToHtml(text)}`);
        } else if (text) {
          md.push(text);
          html.push(`<p dir="${info.bidi ? 'rtl' : 'ltr'}">${inlineToHtml(text)}</p>`);
        } else {
          md.push('');
        }
        for (const image of info.images || []) {
          imageNames.add(image);
          const folder = (fileName || 'export').replace(/\.[^.]+$/, '') + '.files/';
          md.push(`![](${folder}${image.replace(/^media\//, '')})`);
          html.push(
            `<p><img src="${escapeHtml(folder + image.replace(/^media\//, ''))}" alt="" style="max-width:100%"></p>`
          );
        }
      } else if (el.localName === 'tbl') {
        const table = tableToMarkdown(el, rels);
        if (table) {
          md.push('', table, '');
          html.push('<table border="1" cellspacing="0" cellpadding="4">');
          children(el, 'tr').forEach((row) => {
            html.push('<tr>');
            children(row, 'tc').forEach((cell) => {
              const cellText = children(cell, 'p')
                .map((p) => paragraphInfo(p, rels).inlines.trim())
                .join(' ');
              html.push(`<td>${inlineToHtml(cellText)}</td>`);
            });
            html.push('</tr>');
          });
          html.push('</table>');
        }
      } else if (el.localName === 'sdt') {
        const content = child(el, 'sdtContent');
        if (content) walk(content);
      }
    }
  };

  walk(body);
  while (listStack.length) {
    html.push(`</li></${listStack.pop()}>`);
  }

  const media = [];
  for (const name of imageNames) {
    const entry = entries['word/' + name] || entries[name];
    if (entry) media.push({ name: name.replace(/^media\//, ''), bytes: entry });
  }

  const markdown = md.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  const body_html = html.join('\n');
  const document_html = `<!doctype html>
<html lang="ar" dir="auto">
<head><meta charset="utf-8"><title>Warqly export</title>
<style>body{font-family:Calibri,Segoe UI,Arial,sans-serif;max-width:46em;margin:2em auto;line-height:1.6;padding:0 1em}
table{border-collapse:collapse}td,th{border:1px solid #bbb;padding:4px 8px}</style></head>
<body>
${body_html}
</body>
</html>
`;
  return { markdown, html: document_html, media };
}
