/*
 * Cheap checks before a file is handed to the editor, so the common failures end
 * in a clear Arabic sentence instead of a blank page or a half-loaded document.
 */
import { unzipSync } from 'fflate';

const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function looksEncrypted(bytes) {
  if (bytes.length < 8) return false;
  return OLE_MAGIC.every((value, index) => bytes[index] === value);
}

function looksLikeZip(bytes) {
  return bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

export function preflight(bytes) {
  if (!bytes || !bytes.length) {
    return { ok: false, message: 'الملف فاضي.' };
  }
  if (looksEncrypted(bytes)) {
    return {
      ok: false,
      message:
        'الملف محمي بكلمة سر. افتحه في Word أو LibreOffice، شيل الحماية، وبعدين جرّبه تاني هنا.',
    };
  }
  if (!looksLikeZip(bytes)) {
    return { ok: false, message: 'الملف ده مش ملف Word بصيغة docx.' };
  }
  let entries;
  try {
    entries = unzipSync(bytes, { filter: (file) => file.name === 'word/document.xml' });
  } catch (err) {
    return { ok: false, message: 'الملف تالف أو ناقص، مش قادر أقراه.' };
  }
  if (!entries || !entries['word/document.xml']) {
    return { ok: false, message: 'الملف ده مش مستند Word، أو ناقص جزء أساسي منه.' };
  }
  return { ok: true };
}
