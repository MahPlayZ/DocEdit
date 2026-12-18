/*
 * Host bridge.
 *
 * The desktop app (WPF + WebView2) talks to this page over the WebView2 message
 * channel. The same page also runs in a plain browser, which is how the editor
 * half is tested before it is packaged.
 */

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(b64) {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function createWebViewBridge(core) {
  let seq = 0;
  const pending = new Map();
  const commandListeners = new Set();

  core.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.id && pending.has(msg.id)) {
      const resolve = pending.get(msg.id);
      pending.delete(msg.id);
      resolve(msg);
      return;
    }
    if (msg.type === 'command' && msg.command) {
      commandListeners.forEach((fn) => fn(msg.command));
    }
  });

  const call = (type, payload) =>
    new Promise((resolve) => {
      seq += 1;
      const id = `q${seq}`;
      pending.set(id, resolve);
      core.postMessage({ id, type, ...(payload || {}) });
    });

  return {
    kind: 'desktop',
    async startup() {
      const res = await call('startup');
      if (!res || !res.ok || !res.dataB64) return { canceled: true };
      return { canceled: false, path: res.path, name: res.name, bytes: base64ToBytes(res.dataB64) };
    },
    async open() {
      const res = await call('open');
      if (!res || !res.ok || !res.dataB64) return { canceled: true };
      return { canceled: false, path: res.path, name: res.name, bytes: base64ToBytes(res.dataB64) };
    },
    async openPath(path) {
      const res = await call('openPath', { path });
      if (!res || !res.ok) throw new Error((res && res.error) || 'open failed');
      return { canceled: false, path: res.path, name: res.name, bytes: base64ToBytes(res.dataB64) };
    },
    async save({ path, bytes, suggestedName }) {
      const res = await call('save', {
        path: path || null,
        suggestedName: suggestedName || 'document.docx',
        dataB64: bytesToBase64(bytes),
      });
      if (!res || !res.ok) return { canceled: true, error: res && res.error };
      return { canceled: false, path: res.path, name: res.name };
    },
    async saveAs({ bytes, suggestedName, kind }) {
      const res = await call('saveAs', {
        dataB64: bytesToBase64(bytes),
        suggestedName: suggestedName || 'export',
        kind: kind || 'txt',
      });
      if (!res || !res.ok) return { canceled: true, error: res && res.error };
      return { canceled: false, path: res.path, name: res.name };
    },
    async saveExport({ dataB64, suggestedName, kind, media }) {
      const res = await call('saveAs', {
        dataB64,
        suggestedName: suggestedName || 'export',
        kind: kind || 'txt',
        media: media || [],
      });
      if (!res || !res.ok) return { canceled: true, error: res && res.error };
      return { canceled: false, path: res.path, name: res.name, media: res.media, mediaFolder: res.mediaFolder };
    },
    async print() {
      await call('print');
      return { ok: true };
    },
    async spellCheck(items) {
      return call('spell', { items });
    },
    async spellSuggest(word) {
      return call('suggest', { word });
    },
    async userDictionary(payload) {
      return call('userdict', payload || {});
    },
    async exportPdf({ path, suggestedName, pageWidthInches, pageHeightInches }) {
      const res = await call('exportPdf', {
        path: path || null,
        suggestedName: suggestedName || 'document.pdf',
        pageWidthInches: pageWidthInches || null,
        pageHeightInches: pageHeightInches || null,
      });
      if (!res || !res.ok) return { canceled: true, error: res && res.error };
      return { canceled: false, path: res.path, name: res.name };
    },
    reportSaveResult(ok) {
      core.postMessage({ type: 'saveResult', ok: Boolean(ok) });
    },
    setDirty(value) {
      core.postMessage({ type: 'dirty', value: Boolean(value) });
    },
    setTitle(title) {
      core.postMessage({ type: 'title', value: title || '' });
    },
    onCommand(handler) {
      commandListeners.add(handler);
      return () => commandListeners.delete(handler);
    },
  };
}

function downloadBytes(bytes, name) {
  const blob = new Blob([bytes], { type: DOCX_MIME });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function createBrowserBridge() {
  return {
    kind: 'browser',
    async startup() {
      const p = new URLSearchParams(location.search).get('open');
      if (!p) return { canceled: true };
      const res = await fetch('./' + p);
      const bytes = new Uint8Array(await res.arrayBuffer());
      return { canceled: false, path: null, name: p, bytes };
    },
    async open() {
      return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.docx';
        input.onchange = async () => {
          const file = input.files && input.files[0];
          if (!file) return resolve({ canceled: true });
          resolve({
            canceled: false,
            path: null,
            name: file.name,
            bytes: new Uint8Array(await file.arrayBuffer()),
          });
        };
        input.click();
      });
    },
    async openPath() {
      throw new Error('openPath needs the desktop host');
    },
    async save({ bytes, suggestedName }) {
      downloadBytes(bytes, suggestedName);
      return { canceled: false, path: null, name: suggestedName };
    },
    async saveAs({ bytes, suggestedName }) {
      downloadBytes(bytes, suggestedName);
      return { canceled: false, path: null, name: suggestedName };
    },
    async print() {
      window.print();
      return { ok: true };
    },
    async spellCheck() {
      return { ok: false, results: [] };
    },
    async spellSuggest() {
      return { ok: false, suggestions: [] };
    },
    async userDictionary() {
      return { ok: false, words: [] };
    },
    async exportPdf() {
      window.print();
      return { canceled: true };
    },
    reportSaveResult() {},
    setDirty() {},
    setTitle() {},
    onCommand() {
      return () => {};
    },
  };
}

const core = window.chrome && window.chrome.webview ? window.chrome.webview : null;

export const host = core ? createWebViewBridge(core) : createBrowserBridge();
