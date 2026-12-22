// Sinkron catatan per catatan (supabase/notes.sql). Server memberi nomor rev; klien mengirim rev terakhir
// yang diketahuinya, jadi tulisan perangkat lain tidak pernah tertimpa. File dikirim per potongan.

import { rpc } from './sync.js';
import { LIMITS, noteData, mergeRemote } from './notes.js';

const chunksOf = (size) => Math.ceil(size / LIMITS.chunk);

async function toBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// before/after mengapit penggabungan secara sinkron, supaya ketikan yang belum disimpan tidak tertimpa.
function apply(store, space, remote, hooks) {
  hooks.before?.();
  const { put, movedTo } = mergeRemote(store.get(space, remote.id), remote, space);
  for (const n of put) store.put(n);
  if (movedTo) hooks.moved?.(remote.id, movedTo);
  hooks.after?.();
}

async function pushNote(cfg, store, note, fetchImpl, hooks) {
  const space = cfg.code;
  const sent = noteData(note);
  const res = await rpc(cfg, 'put_note', { p_code: cfg.code, p_id: note.id, p_data: sent, p_base: note.rev }, fetchImpl);
  if (res.conflict) {
    apply(store, space, { id: note.id, rev: res.rev, data: res.data }, hooks);
    return;
  }
  // Catat rev segera: bila unggah file terputus, pengiriman ulang tidak dianggap konflik.
  const current = () => store.get(space, note.id);
  if (current()) await store.put({ ...current(), rev: res.rev });
  for (const f of note.files) {
    const have = (res.have && res.have[f.id]) || 0;
    if (have >= chunksOf(f.size)) continue;
    const blob = await store.getBlob(f.id);
    if (!blob) continue; // file milik perangkat lain yang belum terunggah
    for (let i = have; i < chunksOf(blob.size); i++) {
      const data = await toBase64(blob.slice(i * LIMITS.chunk, (i + 1) * LIMITS.chunk));
      await rpc(cfg, 'put_chunk', { p_code: cfg.code, p_file: f.id, p_idx: i, p_data: data }, fetchImpl);
    }
  }
  const now = current();
  if (now && now.updatedAt === sent.updatedAt && now.deleted === sent.deleted) await store.put({ ...now, dirty: false });
}

/**
 * Tarik perubahan lalu kirim yang lokal. `hooks.moved(idLama, idSalinan)` dipanggil bila terjadi konflik.
 * Melempar error bila ada yang gagal; catatan lain tetap diproses.
 */
export async function syncNotes(cfg, store, fetchImpl = fetch, hooks = {}) {
  const space = cfg.code;
  const rows = await rpc(cfg, 'get_notes', { p_code: cfg.code, p_since: store.cursor(space) }, fetchImpl);
  for (const row of rows || []) apply(store, space, row, hooks);
  if (rows && rows.length) store.setCursor(space, Math.max(store.cursor(space), ...rows.map((r) => r.rev)));

  let failed = null;
  const done = new Set();
  // Dua putaran: putaran kedua mengirim salinan yang lahir dari konflik.
  for (let round = 0; round < 2; round++) {
    for (const n of store.list(space)) {
      if (!n.dirty || done.has(n.id) || n.text.length > LIMITS.text) continue;
      done.add(n.id);
      try { await pushNote(cfg, store, n, fetchImpl, hooks); } catch (e) { failed = e; }
    }
  }
  if (failed) throw failed;
}

/** Unduh file lampiran; null jika belum lengkap di server. */
export async function fetchFile(cfg, meta, fetchImpl = fetch) {
  const parts = [];
  for (let i = 0; i < chunksOf(meta.size); i++) {
    const res = await rpc(cfg, 'get_chunk', { p_code: cfg.code, p_file: meta.id, p_idx: i }, fetchImpl);
    if (!res || !res.data) return null;
    parts.push(Uint8Array.from(atob(res.data), (c) => c.charCodeAt(0)));
  }
  return new Blob(parts, { type: meta.type });
}
