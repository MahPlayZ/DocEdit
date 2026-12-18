/*
 * Crash recovery: one shadow copy per open document, written on a timer while that
 * document has unsaved edits, and offered back on the next launch. Saving one document
 * clears only its own copy. Nothing here ever overwrites a file on disk.
 */

const DB_NAME = 'warqly-recovery';
const STORE = 'shadow';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function writeShadow(key, record) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ ...record, key }, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch (err) {
    return false;
  }
}

/* The build before the rename wrote its recovery copy to a database called
 * docedit-recovery. Anything left there is brought across once, so a document that was
 * waiting to be recovered is not lost by the upgrade. */
async function importLegacyShadows() {
  try {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('docedit-recovery', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = () => {
        const opened = request.result;
        if (!opened.objectStoreNames.contains(STORE)) opened.createObjectStore(STORE);
      };
    });
    if (!db.objectStoreNames.contains(STORE)) {
      db.close();
      return [];
    }
    const values = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return values.filter((value) => value && value.bytes);
  } catch (err) {
    return [];
  }
}

export async function readShadows() {
  try {
    const db = await openDb();
    const values = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
    db.close();

    if (!values.length) {
      const legacy = await importLegacyShadows();
      for (const record of legacy) {
        const key = record.path ? `path:${record.path}` : `legacy:${record.savedAt || Date.now()}`;
        await writeShadow(key, record);
        values.push({ ...record, key });
      }
    }

    return values.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  } catch (err) {
    return [];
  }
}

export async function clearShadow(key) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    /* nothing to clean */
  }
}
