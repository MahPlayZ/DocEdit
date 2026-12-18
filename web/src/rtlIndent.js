/*
 * The editor lays out a right-to-left list paragraph using an explicit paragraph indent.
 * When the indent only exists in the paragraph style or in the numbering level (which is
 * where Word usually keeps it), the marker ends up outside the text column, a little away
 * from the line it belongs to. This makes the effective indent explicit on those
 * paragraphs before the document is opened: same layout as Word, no formatting lost.
 */
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

const DEFAULT_LIST_INDENT = { left: 720, hanging: 360 };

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

function readIndent(pPr) {
  const ind = child(pPr, 'ind');
  if (!ind) return null;
  const left = attr(ind, 'left') ?? attr(ind, 'start');
  const right = attr(ind, 'right') ?? attr(ind, 'end');
  const hanging = attr(ind, 'hanging');
  const firstLine = attr(ind, 'firstLine');
  if (left === null && right === null && hanging === null && firstLine === null) return null;
  return {
    left: left === null ? null : Number(left),
    right: right === null ? null : Number(right),
    hanging: hanging === null ? null : Number(hanging),
    firstLine: firstLine === null ? null : Number(firstLine),
  };
}

function styleIndents(stylesXml) {
  const map = new Map();
  if (!stylesXml) return map;
  const doc = new DOMParser().parseFromString(stylesXml, 'application/xml');
  for (const style of doc.getElementsByTagNameNS(W, 'style')) {
    const id = attr(style, 'styleId');
    if (!id) continue;
    map.set(id, readIndent(child(style, 'pPr')));
  }
  return map;
}

function numberingIndents(numberingXml) {
  const map = new Map();
  if (!numberingXml) return map;
  const doc = new DOMParser().parseFromString(numberingXml, 'application/xml');
  const abstractById = new Map();
  for (const abstract of doc.getElementsByTagNameNS(W, 'abstractNum')) {
    const id = attr(abstract, 'abstractNumId');
    const levels = new Map();
    for (const lvl of abstract.getElementsByTagNameNS(W, 'lvl')) {
      const ilvl = Number(attr(lvl, 'ilvl') || 0);
      levels.set(ilvl, readIndent(child(lvl, 'pPr')));
    }
    abstractById.set(id, levels);
  }
  for (const num of doc.getElementsByTagNameNS(W, 'num')) {
    const numId = attr(num, 'numId');
    const abstractId = attr(child(num, 'abstractNumId'), 'val');
    map.set(numId, abstractById.get(abstractId) || new Map());
  }
  return map;
}

/**
 * Undo exactly what normalizeRtlListIndents added, in the bytes that come back from the
 * editor. The document that reaches the disk is the document that was opened: the indent
 * only ever existed to make the rendering correct.
 */
export function stripRtlListIndents(added, savedBytes) {
  if (!added || !added.size) return savedBytes;
  try {
    const entries = unzipSync(savedBytes, { filter: (f) => f.name === 'word/document.xml' });
    const xml = entries['word/document.xml'];
    if (!xml) return savedBytes;
    const doc = new DOMParser().parseFromString(strFromU8(xml), 'application/xml');
    const body = doc.getElementsByTagNameNS(W, 'body')[0];
    if (!body) return savedBytes;

    const paragraphs = Array.from(body.getElementsByTagNameNS(W, 'p'));
    let changed = 0;
    for (const [index, wanted] of added) {
      const par = paragraphs[index];
      if (!par) continue;
      const pPr = child(par, 'pPr');
      const ind = child(pPr, 'ind');
      if (!ind) continue;
      const left = attr(ind, 'left');
      const hanging = attr(ind, 'hanging');
      if (String(left) !== String(wanted.left) || String(hanging) !== String(wanted.hanging)) continue;
      pPr.removeChild(ind);
      changed += 1;
    }
    if (!changed) return savedBytes;

    const rebuilt = unzipSync(savedBytes);
    rebuilt['word/document.xml'] = strToU8(new XMLSerializer().serializeToString(doc));
    return zipSync(rebuilt, { level: 6 });
  } catch (err) {
    return savedBytes;
  }
}

export function fixRtlListIndents(bytes) {
  try {
    const entries = unzipSync(bytes, {
      filter: (file) =>
        file.name === 'word/document.xml' ||
        file.name === 'word/styles.xml' ||
        file.name === 'word/numbering.xml' ||
        file.name === '[Content_Types].xml',
    });
    const documentXml = entries['word/document.xml'];
    if (!documentXml) return { bytes, changed: 0 };

    const doc = new DOMParser().parseFromString(strFromU8(documentXml), 'application/xml');
    const body = doc.getElementsByTagNameNS(W, 'body')[0];
    if (!body) return { bytes, changed: 0 };

    const styles = styleIndents(entries['word/styles.xml'] ? strFromU8(entries['word/styles.xml']) : null);
    const numbering = numberingIndents(
      entries['word/numbering.xml'] ? strFromU8(entries['word/numbering.xml']) : null
    );

    let changed = 0;
    const added = new Map();
    const allParagraphs = Array.from(body.getElementsByTagNameNS(W, 'p'));
    for (let index = 0; index < allParagraphs.length; index += 1) {
      const par = allParagraphs[index];
      const pPr = child(par, 'pPr');
      if (!pPr) continue;
      const bidi = child(pPr, 'bidi');
      if (!bidi) continue;
      if (readIndent(pPr)) continue;

      const styleId = attr(child(pPr, 'pStyle'), 'val');
      const numPr = child(pPr, 'numPr');
      let effective = null;

      if (numPr) {
        const numId = attr(child(numPr, 'numId'), 'val');
        const ilvl = Number(attr(child(numPr, 'ilvl'), 'val') || 0);
        const levels = numbering.get(numId);
        if (levels && levels.get(ilvl)) effective = levels.get(ilvl);
      }
      if (!effective && styleId && styles.get(styleId)) {
        effective = styles.get(styleId);
      }
      if (!effective) {
        // Only list paragraphs get the default indent; plain right-to-left text is left alone.
        if (!numPr && !(styleId && /list/i.test(styleId))) continue;
        effective = DEFAULT_LIST_INDENT;
      }
      if (!effective || (effective.left === null && effective.hanging === null)) continue;

      const ind = doc.createElementNS(W, 'w:ind');
      if (effective.left !== null) ind.setAttributeNS(W, 'w:left', String(effective.left));
      if (effective.hanging !== null) ind.setAttributeNS(W, 'w:hanging', String(effective.hanging));
      else if (effective.firstLine !== null) ind.setAttributeNS(W, 'w:firstLine', String(effective.firstLine));
      pPr.appendChild(ind);
      added.set(index, {
        left: effective.left !== null ? effective.left : null,
        hanging: effective.hanging !== null ? effective.hanging : null,
      });
      changed += 1;
    }

    if (!changed) return { bytes, changed: 0, added };

    const rebuilt = unzipSync(bytes);
    rebuilt['word/document.xml'] = strToU8(new XMLSerializer().serializeToString(doc));
    const out = zipSync(rebuilt, { level: 6 });
    return { bytes: out, changed, added };
  } catch (err) {
    return { bytes, changed: 0, error: String(err) };
  }
}
