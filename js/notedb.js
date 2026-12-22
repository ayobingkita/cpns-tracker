// Penyimpanan catatan: cache di memori (sumber kebenaran saat aplikasi terbuka) yang ditulis tembus ke
// IndexedDB. Tanpa IndexedDB (atau di tes) memakai memori saja.

import { normalizeNote, newId } from './notes.js';

export function memoryBackend() {
  const stores = { notes: new Map(), files: new Map(), meta: new Map() };
  return {
    persistent: false,
    async all(name) { return [...stores[name].entries()]; },
    async get(name, key) { return stores[name].get(key); },
    async put(name, key, value) { stores[name].set(key, value); },
    async del(name, key) { stores[name].delete(key); },
  };
}

export async function idbBackend() {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('cpns-notes', 1);
    req.onupgradeneeded = () => { for (const n of ['notes', 'files', 'meta']) req.result.createObjectStore(n); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const run = (name, mode, fn) => new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const out = fn(tx.objectStore(name));
    tx.oncomplete = () => resolve(out && out.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
  return {
    persistent: true,
    async all(name) {
      let keys; let values;
      await run(name, 'readonly', (s) => { keys = s.getAllKeys(); values = s.getAll(); return null; });
      return keys.result.map((k, i) => [k, values.result[i]]);
    },
    get: (name, key) => run(name, 'readonly', (s) => s.get(key)),
    put: (name, key, value) => run(name, 'readwrite', (s) => s.put(value, key)),
    del: (name, key) => run(name, 'readwrite', (s) => s.delete(key)),
  };
}

export function createStore(backend) {
  const notes = new Map(); // "space|id" -> catatan
  const cursors = new Map();
  const key = (space, id) => `${space}|${id}`;

  const store = {
    persistent: backend.persistent,

    async load() {
      notes.clear();
      cursors.clear();
      for (const [, v] of await backend.all('notes')) {
        const n = normalizeNote(v);
        if (n) notes.set(key(n.space, n.id), n);
      }
      for (const [k, v] of await backend.all('meta')) cursors.set(k, v);
      await store.gc();
    },

    list: (space) => [...notes.values()].filter((n) => n.space === space),
    get: (space, id) => notes.get(key(space, id)),

    put(note) {
      notes.set(key(note.space, note.id), note);
      return backend.put('notes', key(note.space, note.id), note);
    },

    drop(space, id) {
      notes.delete(key(space, id));
      return backend.del('notes', key(space, id));
    },

    async getBlob(id) { return (await backend.get('files', id)) || null; },
    putBlob: (id, blob) => backend.put('files', id, blob),

    /** Hapus file yang tidak lagi dirujuk catatan mana pun. */
    async gc() {
      const used = new Set([...notes.values()].flatMap((n) => n.files.map((f) => f.id)));
      for (const [id] of await backend.all('files')) if (!used.has(id)) await backend.del('files', id);
    },

    cursor: (space) => cursors.get(space) || 0,
    setCursor(space, rev) {
      cursors.set(space, rev);
      return backend.put('meta', space, rev);
    },

    /** Pindahkan catatan antar ruang (sinkron diaktifkan atau dimatikan) tanpa menimpa. */
    move(from, to) {
      if (from === to) return;
      for (const n of store.list(from)) {
        store.drop(from, n.id);
        if (n.deleted) continue;
        const target = store.get(to, n.id);
        const clash = target && !target.deleted;
        if (clash && target.text === n.text && target.title === n.title) continue;
        store.put({
          ...n,
          id: clash ? newId() : n.id,
          itemId: clash ? '' : n.itemId,
          title: clash ? `${n.title || 'Catatan'} (salinan)` : n.title,
          space: to,
          rev: clash || !target ? 0 : target.rev,
          dirty: true,
        });
      }
      store.setCursor(from, 0);
    },
  };
  return store;
}
