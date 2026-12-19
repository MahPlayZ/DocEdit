/*
 * The navigation pane's contents: the headings of the open document.
 *
 * A heading cannot be recognized from the editor's own paragraph objects, which carry text but no
 * style id. The saved file is the authority: a paragraph is a heading when its style is
 * Heading 1..9, or when it carries an outline level of its own. The editor then supplies the block
 * id for the paragraph with that text, which is what scrolls the document to it.
 */

import { unzipSync, strFromU8 } from 'fflate';

const STYLE_HEADING = /^(?:heading|titre|berschrift|t[ií]tulo|заголовок)\s*([1-9])$/i;
const HEADING_TAGS = /<w:(pStyle|outlineLvl)\b[^>]*w:val="([^"]*)"[^>]*\/?>/g;

/** The text of one `<w:p>` block, in document order, leaving out tracked deletions. */
function paragraphText(xml) {
  const kept = xml.replace(/<w:del\b[\s\S]*?<\/w:del>/g, '');
  let text = '';
  const runs = kept.match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g) || [];
  for (const run of runs) {
    if (run.startsWith('<w:tab') || run.startsWith('<w:br')) text += ' ';
    else text += run.replace(/<[^>]*>/g, '');
  }
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The heading level of one paragraph block, or 0 when it is not a heading. */
function headingLevel(block) {
  HEADING_TAGS.lastIndex = 0;
  let level = 0;
  let match;
  while ((match = HEADING_TAGS.exec(block))) {
    const [, tag, value] = match;
    if (tag === 'outlineLvl') {
      const outline = Number.parseInt(value, 10);
      if (Number.isInteger(outline) && outline >= 0 && outline < 9) level = outline + 1;
    } else {
      const style = STYLE_HEADING.exec(value.trim());
      if (style) level = Number(style[1]);
    }
  }
  return level;
}

/**
 * The headings of a document, in reading order: level and text.
 *
 * Returns an empty list for a document with no headings, and for bytes it cannot read, which is
 * the same thing to a reader looking at an empty pane.
 */
export function readOutline(bytes) {
  if (!bytes || !bytes.length) return [];
  let xml;
  try {
    const entries = unzipSync(bytes, { filter: (file) => file.name === 'word/document.xml' });
    if (!entries['word/document.xml']) return [];
    xml = strFromU8(entries['word/document.xml']);
  } catch (err) {
    return [];
  }
  const body = xml.slice(xml.indexOf('<w:body'), xml.indexOf('</w:body>'));
  const blocks = body.match(/<w:p\b[\s\S]*?<\/w:p>|<w:p\b[^>]*\/>/g) || [];
  const out = [];
  for (const block of blocks) {
    const level = headingLevel(block);
    if (level === 0) continue;
    const text = paragraphText(block);
    if (text) out.push({ level, text });
  }
  return out;
}

/** Whitespace-insensitive comparison key, so a heading matches the paragraph it came from. */
function key(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

/**
 * The same headings, each carrying the block id the editor knows it by.
 *
 * Paragraphs are matched in document order: each heading takes the next editor paragraph with the
 * same text, so repeated headings keep their own places instead of all pointing at the first. A
 * heading the editor cannot place keeps no id and the pane leaves it inert rather than scrolling
 * somewhere wrong.
 */
export function withBlockIds(headings, paragraphs) {
  let cursor = 0;
  return headings.map((heading) => {
    const wanted = key(heading.text);
    for (let i = cursor; i < paragraphs.length; i += 1) {
      if (key(paragraphs[i].text) === wanted) {
        cursor = i + 1;
        return { ...heading, blockId: paragraphs[i].blockId };
      }
    }
    return { ...heading, blockId: null };
  });
}
