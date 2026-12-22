// Catatan dan lampiran: fungsi murni (tanpa DOM, tanpa penyimpanan).

export const LIMITS = {
  file: 10 * 1024 * 1024,
  total: 100 * 1024 * 1024,
  files: 20,
  text: 20000,
  chunk: 512 * 1024,
};
const HARD_TEXT = 200000; // pagar kewarasan; di atas LIMITS.text catatan tetap disimpan, hanya tidak dikirim
const ID_RE = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/;
const VIEWABLE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']);

export function newId(prefix = 'n') {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(10));
  return prefix + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const validId = (v) => typeof v === 'string' && v.length <= 80 && ID_RE.test(v);

export function normalizeNote(o) {
  if (!o || typeof o !== 'object' || !validId(o.id)) return null;
  const files = (Array.isArray(o.files) ? o.files : [])
    .filter((f) => f && validId(f.id))
    .slice(0, LIMITS.files)
    .map((f) => ({ id: f.id, name: str(f.name, 200) || 'file', type: str(f.type, 100), size: Math.max(0, Number(f.size) || 0) }));
  return {
    id: o.id,
    sessionId: str(o.sessionId, 80),
    itemId: str(o.itemId, 80),
    context: str(o.context, 200),
    title: str(o.title, 160),
    text: str(o.text, HARD_TEXT),
    files,
    createdAt: str(o.createdAt, 40),
    updatedAt: str(o.updatedAt, 40),
    deleted: o.deleted === true,
    rev: Number.isInteger(o.rev) && o.rev > 0 ? o.rev : 0,
    dirty: o.dirty === true,
    space: str(o.space, 80) || 'local',
  };
}

/** Bagian catatan yang dikirim ke server. */
export function noteData(n) {
  const { rev, dirty, space, ...data } = n;
  return data;
}

const sameContent = (a, b) => a.title === b.title && a.text === b.text && a.deleted === b.deleted
  && a.files.map((f) => f.id).join() === b.files.map((f) => f.id).join();

/**
 * Gabungkan versi server ke versi lokal. { put: [catatan yang harus disimpan], movedTo: id salinan | null }.
 * Konflik (keduanya berubah) tidak menimpa apa pun: versi lokal menjadi "(salinan)".
 */
export function mergeRemote(local, remote, space, makeId = newId) {
  const r = normalizeNote({ ...remote.data, id: remote.id, rev: remote.rev, dirty: false, space });
  const none = { put: [], movedTo: null };
  if (!r) return none;
  const take = { put: [r], movedTo: null };
  if (!local) return take;
  if (remote.rev <= local.rev) return none;
  if (!local.dirty || sameContent(local, r) || local.deleted) return take;
  if (r.deleted) return { put: [{ ...local, rev: remote.rev }], movedTo: null };
  const copy = {
    ...local, id: makeId(), itemId: '', title: `${local.title || 'Catatan'} (salinan)`.slice(0, 160), rev: 0, dirty: true,
  };
  return { put: [r, copy], movedTo: copy.id };
}

export function searchNotes(notes, query) {
  const q = query.trim().toLowerCase();
  return notes
    .filter((n) => !n.deleted && (!q || [n.title, n.text, n.context, ...n.files.map((f) => f.name)].join('\n').toLowerCase().includes(q)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** '' jika file boleh ditambahkan, selain itu alasan penolakan. */
export function checkFile(file, note, usedBytes) {
  if (note.files.length >= LIMITS.files) return `Maksimal ${LIMITS.files} file per catatan.`;
  if (file.size > LIMITS.file) return `${file.name} terlalu besar. Maksimal 10 MB per file.`;
  if (usedBytes + file.size > LIMITS.total) return `${file.name} tidak muat. Total lampiran maksimal 100 MB.`;
  return '';
}

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

/** 'view' hanya untuk jenis yang aman dibuka di alamat aplikasi; selain itu diunduh. */
export const openMode = (type) => (VIEWABLE.has(type) ? 'view' : 'download');
