import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DocxEditor, useFonts } from '@docx-editor.dev/react';
import { packagedFonts } from '@docx-editor.dev/fonts';
import '@docx-editor.dev/core/styles/editor.css';
import { ar } from '@docx-editor.dev/i18n/ar';
import { BLANK_DOCX_B64 } from './blankDocx.js';
import { host as api } from './host.js';
import { preflight } from './preflight.js';
import './app.css';

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

const newDoc = () => ({
  key: 0,
  bytes: b64ToBytes(BLANK_DOCX_B64),
  path: null,
  name: 'مستند جديد.docx',
});

function countStats(editor) {
  const stats = { words: 0, chars: 0, pages: 0 };
  if (!editor) return stats;
  try {
    const paragraphs = editor.getParagraphs ? editor.getParagraphs() : [];
    for (const p of paragraphs) {
      const text = String(p.acceptedText ?? p.text ?? '').trim();
      if (!text) continue;
      stats.words += text.split(/\s+/).filter(Boolean).length;
      stats.chars += text.length;
    }
  } catch (err) {
    /* ignore */
  }
  const rendered = document.querySelectorAll('.docx-page').length;
  if (rendered) stats.pages = rendered;
  return stats;
}

/* Build a print-only copy of the pages so PDF export contains the document and nothing else. */
function preparePrint(editor) {
  cleanupPrint();
  const pages = Array.from(document.querySelectorAll('.docx-page'));
  if (!pages.length) return null;

  let zoom = 1;
  let pageW = 0;
  let pageH = 0;
  try {
    const snap = editor.snapshot ? editor.snapshot() : null;
    if (snap && typeof snap.zoom === 'number' && snap.zoom > 0) zoom = snap.zoom;
    const setup = editor.getPageSetup ? editor.getPageSetup() : null;
    if (setup && setup.pageWidthTwips && setup.pageHeightTwips) {
      pageW = setup.pageWidthTwips / 15;
      pageH = setup.pageHeightTwips / 15;
    }
  } catch (err) {
    /* fall back to the measured size */
  }
  if (!pageW || !pageH) {
    pageW = (parseFloat(pages[0].style.width) || pages[0].offsetWidth) / zoom;
    pageH = (parseFloat(pages[0].style.height) || pages[0].offsetHeight) / zoom;
  }

  const root = document.createElement('div');
  root.id = 'qalam-print-root';
  pages.forEach((page) => {
    const wrap = document.createElement('div');
    wrap.className = 'qalam-print-page';
    wrap.style.width = `${pageW}px`;
    wrap.style.height = `${pageH}px`;
    const clone = page.cloneNode(true);
    clone.style.position = 'relative';
    clone.style.left = '0';
    clone.style.top = '0';
    clone.style.margin = '0';
    clone.style.boxShadow = 'none';
    clone.style.transform = zoom === 1 ? 'none' : `scale(${1 / zoom})`;
    clone.style.transformOrigin = '0 0';
    wrap.appendChild(clone);
    root.appendChild(wrap);
  });
  document.body.appendChild(root);

  const style = document.createElement('style');
  style.id = 'qalam-print-page-size';
  style.textContent = `@page { size: ${pageW}px ${pageH}px; margin: 0; }`;
  document.head.appendChild(style);
  document.body.classList.add('qalam-printing');
  return { pageW, pageH };
}

function cleanupPrint() {
  document.body.classList.remove('qalam-printing');
  const root = document.getElementById('qalam-print-root');
  if (root) root.remove();
  const style = document.getElementById('qalam-print-page-size');
  if (style) style.remove();
}

function FindBar({ editorRef, onClose }) {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [count, setCount] = useState(0);
  const [index, setIndex] = useState(-1);
  const [note, setNote] = useState('');
  const matchesRef = useRef([]);
  const inputRef = useRef(null);

  useEffect(() => {
    if (inputRef.current) inputRef.current.focus();
  }, []);

  const search = useCallback(
    (text) => {
      const editor = editorRef.current;
      matchesRef.current = [];
      setCount(0);
      setIndex(-1);
      setNote('');
      if (!editor || !text) return;
      let found = [];
      try {
        found = editor.findMatches(text) || [];
      } catch (err) {
        found = [];
      }
      if (found.length && Array.isArray(found[0])) found = found[0];
      matchesRef.current = found;
      setCount(found.length);
      if (found.length) {
        setIndex(0);
        try {
          editor.selectMatch(found[0]);
        } catch (err) {
          /* ignore */
        }
      } else {
        setNote('لا نتائج');
      }
    },
    [editorRef]
  );

  const step = (delta) => {
    const editor = editorRef.current;
    const found = matchesRef.current;
    if (!editor || !found.length) return;
    const next = (index + delta + found.length) % found.length;
    setIndex(next);
    try {
      editor.selectMatch(found[next]);
    } catch (err) {
      /* ignore */
    }
  };

  const replaceCurrent = async () => {
    const editor = editorRef.current;
    const found = matchesRef.current;
    if (!editor || !found.length) return;
    const at = index < 0 ? 0 : index;
    try {
      await editor.exec({ type: 'replaceMatch', match: found[at], text: replacement });
    } catch (err) {
      setNote('تعذّر الاستبدال');
    }
    search(query);
  };

  const replaceAll = async () => {
    const editor = editorRef.current;
    const found = matchesRef.current;
    if (!editor || !found.length) return;
    let done = 0;
    for (let i = found.length - 1; i >= 0; i -= 1) {
      try {
        await editor.exec({ type: 'replaceMatch', match: found[i], text: replacement });
        done += 1;
      } catch (err) {
        /* skip */
      }
    }
    setNote(`تم استبدال ${done}`);
    search(query);
  };

  return (
    <div className="qalam-find" dir="rtl">
      <input
        ref={inputRef}
        value={query}
        placeholder="ابحث في المستند"
        onChange={(e) => {
          setQuery(e.target.value);
          search(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') step(e.shiftKey ? -1 : 1);
          if (e.key === 'Escape') onClose();
        }}
      />
      <span className="qalam-find-count">{count ? `${index + 1} / ${count}` : note || ''}</span>
      <button type="button" onClick={() => step(-1)} title="السابق">
        ↑
      </button>
      <button type="button" onClick={() => step(1)} title="التالي">
        ↓
      </button>
      <input
        value={replacement}
        placeholder="استبدل بـ"
        onChange={(e) => setReplacement(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') replaceCurrent();
          if (e.key === 'Escape') onClose();
        }}
      />
      <button type="button" onClick={replaceCurrent}>
        استبدال
      </button>
      <button type="button" onClick={replaceAll}>
        استبدال الكل
      </button>
      <button type="button" className="qalam-find-close" onClick={onClose} title="إغلاق">
        ✕
      </button>
    </div>
  );
}

export default function App() {
  const fonts = useFonts(packagedFonts());
  const [doc, setDoc] = useState(newDoc);
  const [dirty, setDirty] = useState(false);
  const [stats, setStats] = useState({ words: 0, chars: 0, pages: 0 });
  const [status, setStatus] = useState('');
  const [findOpen, setFindOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(null);
  const [notice, setNoticeState] = useState(null);
  const setNotice = useCallback((value) => {
    setNoticeState(value);
    if (value && value.text) document.body.dataset.lastNotice = value.text;
  }, []);

  const editorRef = useRef(null);
  const docRef = useRef(doc);
  const dirtyRef = useRef(false);
  const statsTimer = useRef(0);
  const keyRef = useRef(1);

  docRef.current = doc;

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), notice.kind === 'error' ? 12000 : 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const confirmInApp = useCallback(
    (message) =>
      new Promise((resolve) => {
        setAsk({ message, resolve });
      }),
    []
  );

  const rejectOpen = useCallback((reason) => {
    setNotice({ kind: 'error', text: reason });
    setStatus('الملف ما اتفتحش');
  }, []);

  const watchOpenResult = useCallback((name) => {
    setTimeout(() => {
      const editor = editorRef.current;
      if (!editor || !editor.snapshot) return;
      let failure = null;
      try {
        const snap = editor.snapshot();
        failure = snap && (snap.openFailure || snap.parseError);
      } catch (err) {
        failure = null;
      }
      if (failure) {
        const code = failure.code || failure;
        setNotice({
          kind: 'error',
          text: `الملف "${name}" ما اتفتحش (${code}). جرّب تفتحه في Word وتتأكد إنه سليم.`,
        });
      }
    }, 3000);
  }, []);

  const refreshStats = useCallback(() => {
    setStats(countStats(editorRef.current));
  }, []);

  const scheduleStats = useCallback(() => {
    clearTimeout(statsTimer.current);
    statsTimer.current = setTimeout(refreshStats, 300);
  }, [refreshStats]);

  const markDirty = useCallback((value) => {
    dirtyRef.current = value;
    setDirty(value);
    if (api.setDirty) api.setDirty(value);
  }, []);

  const openFile = useCallback(async () => {
    if (dirtyRef.current) {
      const ok = await confirmInApp('فيه تعديلات مش محفوظة. تفتح مستند تاني وتضيع التعديلات؟');
      if (!ok) return;
    }
    const res = await api.open();
    if (!res || res.canceled) return;
    const bytes = new Uint8Array(res.bytes);
    const check = preflight(bytes);
    if (!check.ok) {
      rejectOpen(check.message);
      return;
    }
    setBusy(true);
    keyRef.current += 1;
    setDoc({
      key: keyRef.current,
      bytes,
      path: res.path || null,
      name: res.name || 'مستند.docx',
    });
    markDirty(false);
    setStatus(`اتفتح ${res.name || ''}`);
    watchOpenResult(res.name || '');
    setTimeout(() => {
      setBusy(false);
      refreshStats();
    }, 900);
  }, [markDirty, refreshStats]);

  const newFile = useCallback(async () => {
    if (dirtyRef.current) {
      const ok = await confirmInApp('فيه تعديلات مش محفوظة. تبدأ مستند جديد وتضيع التعديلات؟');
      if (!ok) return;
    }
    keyRef.current += 1;
    const fresh = newDoc();
    fresh.key = keyRef.current;
    setDoc(fresh);
    markDirty(false);
    setStatus('مستند جديد');
    setTimeout(refreshStats, 900);
  }, [markDirty, refreshStats]);

  const saveFile = useCallback(
    async (saveAs) => {
      const editor = editorRef.current;
      if (!editor) return false;
      setBusy(true);
      try {
        const buf = await editor.save();
        const bytes = new Uint8Array(buf);
        const target = saveAs ? null : docRef.current.path;
        const res = await api.save({
          path: target,
          bytes,
          suggestedName: docRef.current.name || 'مستند.docx',
        });
        if (!res || res.canceled) {
          if (res && res.error) {
            setNotice({ kind: 'error', text: 'الحفظ فشل: ' + res.error });
            setStatus('الحفظ فشل');
          }
          if (api.reportSaveResult) api.reportSaveResult(false);
          return false;
        }
        if (res.path || res.name) {
          setDoc((d) => ({ ...d, path: res.path ?? d.path, name: res.name ?? d.name }));
        }
        markDirty(false);
        setStatus('اتحفظ');
        if (api.reportSaveResult) api.reportSaveResult(true);
        return true;
      } catch (err) {
        setNotice({ kind: 'error', text: 'الحفظ فشل: ' + (err && err.message ? err.message : 'خطأ غير معروف') });
        setStatus('الحفظ فشل');
        if (api.reportSaveResult) api.reportSaveResult(false);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [markDirty]
  );

  const exportPdf = useCallback(async () => {
    const editor = editorRef.current;
    if (!editor) return;
    setBusy(true);
    setStatus('بنجهّز الـPDF…');
    try {
      const size = preparePrint(editor);
      await new Promise((r) => setTimeout(r, 350));
      const base = (docRef.current.name || 'document.docx').replace(/\.docx$/i, '');
      const res = await api.exportPdf({
        suggestedName: `${base}.pdf`,
        pageWidthInches: size ? size.pageW / 96 : undefined,
        pageHeightInches: size ? size.pageH / 96 : undefined,
      });
      if (res && !res.canceled) setStatus('اتصدّر PDF');
      else if (res && res.error) {
        setNotice({ kind: 'error', text: 'تصدير PDF فشل: ' + res.error });
        setStatus('فشل تصدير PDF');
      }
    } catch (err) {
      setStatus('فشل تصدير PDF');
    } finally {
      cleanupPrint();
      setBusy(false);
    }
  }, []);

  /* Keyboard shortcuts work wherever focus is inside the editor. */
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 's') {
        e.preventDefault();
        saveFile(e.shiftKey);
      } else if (k === 'o') {
        e.preventDefault();
        openFile();
      } else if (k === 'n') {
        e.preventDefault();
        newFile();
      } else if (k === 'e' && e.shiftKey) {
        e.preventDefault();
        exportPdf();
      } else if (k === 'f') {
        e.preventDefault();
        setFindOpen(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [exportPdf, newFile, openFile, saveFile]);

  /* Commands coming from the desktop shell. */
  useEffect(() => {
    if (!api.onCommand) return undefined;
    return api.onCommand((command) => {
      if (command === 'new') newFile();
      else if (command === 'open') openFile();
      else if (command === 'save') saveFile(false);
      else if (command === 'saveAs') saveFile(true);
      else if (command === 'exportPdf') exportPdf();
      else if (command === 'find') setFindOpen((v) => !v);
    });
  }, [exportPdf, newFile, openFile, saveFile]);

  /* Opening a document passed on the command line, or double-clicked. */
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await api.startup();
        if (!alive || !res || res.canceled) return;
        const startupCheck = preflight(new Uint8Array(res.bytes));
        if (!startupCheck.ok) {
          rejectOpen(startupCheck.message);
          return;
        }
        keyRef.current += 1;
        setDoc({
          key: keyRef.current,
          bytes: new Uint8Array(res.bytes),
          path: res.path || null,
          name: res.name || 'مستند.docx',
        });
        setStatus(`اتفتح ${res.name || ''}`);
        setTimeout(refreshStats, 1200);
      } catch (err) {
        /* nothing */
      }
    })();
    return () => {
      alive = false;
    };
  }, [refreshStats]);

  /* Test hooks: used by the automated round-trip check. */
  useEffect(() => {
    window.__qalamTest = {
      openPath: async (filePath) => {
        const res = await api.openPath(filePath);
        keyRef.current += 1;
        setDoc({
          key: keyRef.current,
          bytes: new Uint8Array(res.bytes),
          path: res.path,
          name: res.name,
        });
        markDirty(false);
        await new Promise((r) => setTimeout(r, 1500));
        return { ok: true, name: res.name };
      },
      replaceText: async (find, replace) => {
        const editor = editorRef.current;
        const matches = editor.findMatches(find) || [];
        if (!matches.length) return { replaced: 0 };
        await editor.exec({ type: 'replaceMatch', match: matches[0], text: replace });
        await new Promise((r) => setTimeout(r, 200));
        return { replaced: 1, stats: countStats(editor) };
      },
      typeAtEnd: async (text) => {
        const editor = editorRef.current;
        await editor.exec({ type: 'insertText', text });
        await new Promise((r) => setTimeout(r, 200));
        return { ok: true };
      },
      saveTo: async (filePath) => {
        const editor = editorRef.current;
        const buf = await editor.save();
        const res = await api.save({
          path: filePath,
          bytes: new Uint8Array(buf),
          suggestedName: 'test.docx',
        });
        markDirty(false);
        return res;
      },
      exportPdfTo: async (filePath) => {
        preparePrint(editorRef.current);
        await new Promise((r) => setTimeout(r, 400));
        const res = await api.exportPdf({ path: filePath, suggestedName: 'test.pdf' });
        cleanupPrint();
        return res;
      },
      selfTest: async () => {
        const results = [];
        const add = (name, ok, detail) => results.push({ name, ok: Boolean(ok), detail: String(detail ?? '') });
        const editor = editorRef.current;
        add('editor mounted', Boolean(editor), editor ? 'instance present' : 'no editor instance');
        if (editor) {
          try {
            const buf = await editor.save();
            add('save returns a docx', buf && buf.byteLength > 1000, `${buf ? buf.byteLength : 0} bytes`);
            const bytes = new Uint8Array(buf);
            add('saved bytes are a zip', bytes[0] === 0x50 && bytes[1] === 0x4b, `first bytes ${bytes[0]},${bytes[1]}`);
            const check = preflight(bytes);
            add('saved file passes the open check', check.ok, check.ok ? 'accepted' : check.message);
            const stats = countStats(editor);
            add('page count readable', stats.pages > 0, `${stats.pages} pages, ${stats.words} words`);
          } catch (err) {
            add('save returns a docx', false, String(err));
          }
        }
        const junk = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]);
        const junkCheck = preflight(junk);
        add('garbage is rejected', !junkCheck.ok, junkCheck.message || 'accepted, which is wrong');
        const broken = preflight(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]));
        add('encrypted file is named as encrypted', !broken.ok && broken.message.includes('كلمة سر'), broken.message);
        return JSON.stringify({ ok: results.every((r) => r.ok), results });
      },
      stats: () => countStats(editorRef.current),
      state: () => ({ name: docRef.current.name, path: docRef.current.path, dirty: dirtyRef.current }),
    };
  }, [markDirty]);

  /* Browser-only automated round-trip check (used before packaging). */
  useEffect(() => {
    if (!location.search.includes('test=1')) return undefined;
    let cancelled = false;
    (async () => {
      const steps = [];
      for (let i = 0; i < 80 && !editorRef.current; i += 1) {
        await new Promise((r) => setTimeout(r, 200));
      }
      const editor = editorRef.current;
      if (!editor) {
        document.body.dataset.testResult = JSON.stringify({ error: 'editor never mounted' });
        return;
      }
      try {
        const found = editor.findMatches('هذا نص عربي للاختبار') || [];
        steps.push(['matches', found.length]);
        if (found.length) {
          await editor.exec({ type: 'replaceMatch', match: found[0], text: 'هذا نص عربي بعد التعديل' });
        }
        steps.push(['stats', countStats(editor)]);
        const buf = await editor.save();
        const bytes = new Uint8Array(buf);
        const res = await fetch('/save', { method: 'POST', body: bytes });
        steps.push(['save', res.status, bytes.length]);
      } catch (err) {
        steps.push(['error', String(err)]);
      }
      if (!cancelled) document.body.dataset.testResult = JSON.stringify(steps);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /* Test hook: open the current document, save it and post the bytes back. */
  useEffect(() => {
    const saveName = new URLSearchParams(location.search).get('save');
    if (!saveName) return undefined;
    let cancelled = false;
    (async () => {
      for (let i = 0; i < 150 && !editorRef.current; i += 1) {
        await new Promise((r) => setTimeout(r, 200));
      }
      await new Promise((r) => setTimeout(r, 1500));
      const editor = editorRef.current;
      if (!editor) {
        document.body.dataset.saveResult = JSON.stringify({ error: 'no editor' });
        return;
      }
      try {
        const started = performance.now();
        const buf = await editor.save();
        const ms = Math.round(performance.now() - started);
        const res = await fetch(`/save?name=${encodeURIComponent(saveName)}`, {
          method: 'POST',
          body: new Uint8Array(buf),
        });
        if (!cancelled) {
          document.body.dataset.saveResult = JSON.stringify({
            ms,
            bytes: buf.byteLength,
            status: res.status,
          });
        }
      } catch (err) {
        if (!cancelled) {
          document.body.dataset.saveResult = JSON.stringify({ error: String(err) });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /* Test hook: record when the first page of the opened document painted. */
  useEffect(() => {
    if (!location.search.includes('open=')) return undefined;
    const started = performance.now();
    const timer = setInterval(() => {
      if (document.querySelector('.docx-page')) {
        document.body.dataset.pagesMs = String(Math.round(performance.now() - started));
        clearInterval(timer);
      }
      if (performance.now() - started > 60000) clearInterval(timer);
    }, 100);
    return () => clearInterval(timer);
  }, []);

  /* Browser-side run of the same self test the desktop shell calls. */
  useEffect(() => {
    if (!location.search.includes('selftest=1')) return undefined;
    const timer = setTimeout(async () => {
      try {
        const result = await window.__qalamTest.selfTest();
        document.body.dataset.selftest = result;
      } catch (err) {
        document.body.dataset.selftest = JSON.stringify({ ok: false, results: [{ name: 'hook', ok: false, detail: String(err) }] });
      }
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  const title = (doc.name || 'مستند.docx').replace(/\.docx$/i, '');

  useEffect(() => {
    if (api.setTitle) api.setTitle(title);
  }, [title]);

  /* Browser-only test hook: build the print view so headless print-to-pdf can be checked. */
  useEffect(() => {
    if (!location.search.includes('print=1')) return undefined;
    const t = setTimeout(() => {
      if (editorRef.current) preparePrint(editorRef.current);
    }, 2500);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="qalam-app">
      {findOpen && <FindBar editorRef={editorRef} onClose={() => setFindOpen(false)} />}
      <div className="qalam-editor-host">
        <DocxEditor
          key={doc.key}
          document={doc.bytes}
          fonts={fonts}
          mode="edit"
          i18n={ar}
          title={title}
          onTitleChange={() => {}}
          onSave={() => saveFile(false)}
          onOpen={openFile}
          menu={false}
          rulers
          onReady={(editor) => {
            editorRef.current = editor;
            document.body.dataset.readyMs = String(Math.round(performance.now()));
            setTimeout(refreshStats, 600);
          }}
          onChange={() => {
            if (!dirtyRef.current) markDirty(true);
            scheduleStats();
          }}
          renderTitleBarLeft={() => (
            <div className="qalam-actions" dir="rtl">
              <button type="button" onClick={newFile} title="مستند جديد (Ctrl+N)">
                جديد
              </button>
              <button type="button" onClick={openFile} title="فتح (Ctrl+O)">
                فتح
              </button>
              <button type="button" onClick={() => saveFile(false)} title="حفظ (Ctrl+S)">
                حفظ
              </button>
              <button type="button" onClick={() => saveFile(true)} title="حفظ باسم (Ctrl+Shift+S)">
                حفظ باسم
              </button>
              <button type="button" onClick={exportPdf} title="تصدير PDF">
                PDF
              </button>
              <button type="button" onClick={() => setFindOpen((v) => !v)} title="بحث واستبدال (Ctrl+F)">
                بحث
              </button>
            </div>
          )}
        />
      </div>
      {notice && (
        <div className={`qalam-notice qalam-notice--${notice.kind}`} dir="rtl" role="status">
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="إغلاق">
            ✕
          </button>
        </div>
      )}
      {ask && (
        <div className="qalam-modal-backdrop">
          <div className="qalam-modal" dir="rtl">
            <p>{ask.message}</p>
            <div className="qalam-modal-actions">
              <button
                type="button"
                className="qalam-primary"
                onClick={() => {
                  ask.resolve(true);
                  setAsk(null);
                }}
              >
                أيوة، كمّل
              </button>
              <button
                type="button"
                onClick={() => {
                  ask.resolve(false);
                  setAsk(null);
                }}
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="qalam-status" dir="rtl">
        <span className="qalam-status-file">
          {dirty ? '● ' : ''}
          {doc.name}
          {doc.path ? '' : ' (مش متحفظ)'}
        </span>
        <span className="qalam-status-mid">{busy ? 'شغال…' : status}</span>
        <span className="qalam-status-stats">
          {stats.words} كلمة · {stats.chars} حرف · {stats.pages || 1} صفحة
        </span>
      </div>
    </div>
  );
}
