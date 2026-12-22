// Sinkron opsional lewat Supabase (REST/RPC, tanpa library). Konfigurasi (URL, kunci anon, kode sinkron)
// disimpan terpisah di localStorage perangkat dan TIDAK ikut ekspor/sinkron. Server hanya bisa diakses
// lewat fungsi RPC get_progress/put_progress yang meminta kode sinkron (lihat supabase/schema.sql).
// Aturan: dokumen utuh, last-write-wins berdasarkan updatedAt.

const KEY = 'cpns-tracker:sync';
const CODE_RE = /^[A-Za-z0-9_-]{24,64}$/;

function ls() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

export function validConfig(c) {
  if (!c || typeof c !== 'object') return false;
  let u;
  try { u = new URL(c.url); } catch { return false; }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  return (u.protocol === 'https:' || (local && u.protocol === 'http:'))
    && typeof c.key === 'string' && c.key.length >= 20 && CODE_RE.test(c.code || '');
}

export function loadConfig(storage = ls()) {
  try {
    const c = JSON.parse(storage.getItem(KEY));
    return validConfig(c) ? { url: c.url.replace(/\/+$/, ''), key: c.key, code: c.code } : null;
  } catch { return null; }
}

export function saveConfig(cfg, storage = ls()) {
  try { storage.setItem(KEY, JSON.stringify(cfg)); return true; } catch { return false; }
}

export function clearConfig(storage = ls()) {
  try { storage.removeItem(KEY); } catch { /* abaikan */ }
}

/** Kode dari hash tautan undangan (#sync=KODE), atau null. */
export function inviteCode(hash) {
  const m = /^#sync=(.+)$/.exec(hash);
  return m && CODE_RE.test(m[1]) ? m[1] : null;
}

/** Kode acak 32 karakter (160 bit). */
export function newCode(cryptoImpl = globalThis.crypto) {
  const bytes = cryptoImpl.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function rpc(cfg, fn, body, fetchImpl) {
  const headers = { apikey: cfg.key, 'Content-Type': 'application/json' };
  if (cfg.key.startsWith('eyJ')) headers.Authorization = `Bearer ${cfg.key}`; // kunci JWT lama; kunci sb_publishable_ tanpa Bearer
  const res = await fetchImpl(`${cfg.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.status === 204 ? null : res.json();
}

/** { data, updatedAt } atau null jika belum ada di server. */
export async function pull(cfg, fetchImpl = fetch) {
  const r = await rpc(cfg, 'get_progress', { p_code: cfg.code }, fetchImpl);
  return r && r.data ? { data: r.data, updatedAt: r.updated_at } : null;
}

/** Kirim state; mengembalikan versi pemenang di server ({ data, updatedAt }). */
export async function push(cfg, state, fetchImpl = fetch) {
  const r = await rpc(cfg, 'put_progress', { p_code: cfg.code, p_data: state, p_updated: state.updatedAt }, fetchImpl);
  return r && r.data ? { data: r.data, updatedAt: r.updated_at } : null;
}

/** 'adopt' = pakai versi server, 'push' = kirim versi lokal, 'none' = sama. */
export function decide(localAt, remoteAt) {
  const l = localAt ? Date.parse(localAt) : -Infinity;
  const r = remoteAt ? Date.parse(remoteAt) : -Infinity;
  if (r > l) return 'adopt';
  if (l > r) return 'push';
  return 'none';
}
