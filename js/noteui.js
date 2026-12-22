// UI catatan: halaman "Catatan", editor di pop-up, dan lampiran. Dimuat setelah tampilan pertama.

import { LIMITS, newId, normalizeNote, searchNotes, checkFile, formatSize, openMode } from './notes.js';
import { createStore, memoryBackend, idbBackend } from './notedb.js';
import { syncNotes, fetchFile } from './notesync.js';

const SHRINK_OVER = 1.5 * 1024 * 1024;
const MAX_SIDE = 2000;

const when = (iso) => (iso ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(iso)) : '');

/** Perkecil foto besar; jenis lain (dan bila gagal) dikembalikan apa adanya. */
async function shrink(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size <= SHRINK_OVER) return file;
  try {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp', 0.85));
    if (!blob || blob.size >= file.size) return file;
    const ext = blob.type.split('/')[1].replace('jpeg', 'jpg');
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.' + ext, { type: blob.type });
  } catch {
    return file;
  }
}

export async function createNotes(host) {
  const { $, esc, svg, announce } = host;
  let store;
  try {
    store = createStore(await idbBackend());
    await store.load();
  } catch {
    store = createStore(memoryBackend());
    await store.load();
  }

  let lastSpace = 'local';
  let open = null;       // isi editor yang sedang terbuka
  let timer = null;
  let syncTimer = null;
  let busy = false;
  let again = false;
  let syncFailed = false;
  let saveFailed = false;
  let query = '';
  let drawn = 0;         // penanda render lampiran terbaru
  const urls = new Map();

  const space = () => host.cfg()?.code || 'local';
  const get = (id) => store.get(space(), id);
  const filled = (n) => !!n && !n.deleted && (!!n.text.trim() || n.files.length > 0 || (!n.itemId && !!n.title.trim()));
  const usedBytes = () => [...new Map(store.list(space()).flatMap((n) => n.files).map((f) => [f.id, f.size])).values()].reduce((a, b) => a + b, 0);

  function setSpace() {
    const s = space();
    if (s === lastSpace) return;
    if (lastSpace === 'local' || s === 'local') store.move(lastSpace, s);
    lastSpace = s;
  }

  function scheduleSync() {
    if (!host.cfg()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(sync, 1500);
  }

  async function write(note) {
    const n = normalizeNote({ ...note, space: space(), updatedAt: new Date().toISOString(), dirty: true });
    try {
      await store.put(n);
      saveFailed = false;
    } catch {
      saveFailed = true;
      announce('Catatan gagal disimpan.');
    }
    scheduleSync();
    showStatus();
    host.rerender();
  }

  function blank(o) {
    return { id: o.id, sessionId: o.sessionId, itemId: o.itemId, context: o.context, title: o.title, text: o.text, files: [], createdAt: new Date().toISOString(), rev: 0 };
  }

  /** Simpan isi editor bila berubah. */
  function flush() {
    clearTimeout(timer);
    if (!open) return;
    const old = get(open.id);
    if (!old && !open.text.trim() && !(open.free && open.title.trim())) return;
    if (old && !old.deleted && old.text === open.text && old.title === open.title) return;
    if (old && old.deleted && !open.text.trim()) return;
    write({ ...(old || blank(open)), title: open.title, text: open.text, deleted: false });
  }

  function remove(id) {
    const n = get(id);
    if (!n) return;
    if (space() === 'local') store.drop('local', id);
    else store.put({ ...n, title: '', text: '', files: [], deleted: true, updatedAt: new Date().toISOString(), dirty: true });
    store.gc();
    scheduleSync();
    host.rerender();
  }

  function close() {
    if (!open) return;
    flush();
    const n = get(open.id);
    if (n && !n.deleted && !filled(n)) remove(open.id);
    open = null;
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
    host.rerender();
  }

  // ---------- Editor ----------

  function sheetHTML(spec) {
    const n = get(spec.id);
    const itemId = spec.itemId || (n && n.itemId) || '';
    open = {
      id: spec.id,
      itemId,
      free: !itemId,
      sessionId: spec.sessionId || (n && n.sessionId) || '',
      context: spec.context || (n && n.context) || '',
      title: (itemId && spec.title) || (n && n.title) || '',
      text: (n && !n.deleted && n.text) || '',
    };
    const head = open.free ? 'Catatan' : open.title;
    return `<div class="sheet-in note"><div class="sheet-head"><div class="s-main"><p class="meta">${esc(open.context || 'Catatan bebas')}</p><h2 id="sheet-h">${esc(head)}</h2></div>${host.closeBtn}</div>
      ${open.free ? `<input type="text" id="note-title" maxlength="160" placeholder="Judul" aria-label="Judul catatan" value="${esc(open.title)}">` : ''}
      <textarea id="note-text" aria-label="Isi catatan" placeholder="Tulis di sini. Tersimpan otomatis.">${esc(open.text)}</textarea>
      <div id="note-files"></div>
      <p class="hint bad" id="note-err" role="alert"></p>
      <p class="hint note-status" id="note-status" role="status"></p>
      <div class="note-bar"><button type="button" class="btn-sec" data-act="note-file-pick">${svg('clip')}<span>Tambah file</span></button>
        <input type="file" id="note-file" multiple hidden>
        <button type="button" class="btn-sec danger" data-act="note-delete">Hapus catatan</button></div></div>`;
  }

  function mounted() {
    renderFiles();
    showStatus();
    if (open && !open.text) $('#note-text').focus();
  }

  function showStatus() {
    const el = $('#note-status');
    if (!el || !open) return;
    const n = get(open.id);
    el.textContent = saveFailed ? 'Gagal menyimpan. Salin tulisanmu ke tempat lain.'
      : !n || n.deleted ? ''
      : !store.persistent ? 'Penyimpanan browser tidak tersedia. Catatan hilang saat tab ditutup.'
      : host.cfg() && n.text.length > LIMITS.text ? `Lebih dari ${LIMITS.text.toLocaleString('id-ID')} karakter: hanya tersimpan di perangkat ini.`
      : host.cfg() && n.dirty && syncFailed ? 'Tersimpan di perangkat ini. Belum tersinkron.'
      : host.cfg() && !n.dirty ? 'Tersimpan dan tersinkron.'
      : 'Tersimpan.';
  }

  const showError = (msg) => { const el = $('#note-err'); if (el) el.textContent = msg; };

  async function renderFiles(tryDownload = true) {
    const token = ++drawn;
    const box = $('#note-files');
    if (!box || !open) return;
    const n = get(open.id);
    const files = n && !n.deleted ? n.files : [];
    const items = await Promise.all(files.map(async (f) => ({ f, blob: await store.getBlob(f.id) })));
    if (token !== drawn) return;
    box.innerHTML = items.length ? `<ul class="files">${items.map(({ f, blob }) => {
      const view = openMode(f.type) === 'view';
      if (blob && !urls.has(f.id)) urls.set(f.id, URL.createObjectURL(new Blob([blob], { type: view ? f.type : 'application/octet-stream' })));
      const url = urls.get(f.id);
      const pic = url && view && f.type.startsWith('image/') ? `<img src="${url}" alt="">` : `<span class="file-ico">${svg('clip')}</span>`;
      const label = `${pic}<span class="file-main"><span class="file-name">${esc(f.name)}</span><span class="s-date">${formatSize(f.size)}${blob ? '' : ' · ketuk untuk mengunduh'}</span></span>`;
      const body = blob
        ? `<a class="file-open" href="${url}" ${view ? 'target="_blank" rel="noopener"' : `download="${esc(f.name)}"`}>${label}</a>`
        : `<button type="button" class="file-open" data-act="note-file-get" data-id="${esc(f.id)}">${label}</button>`;
      return `<li class="file">${body}<button type="button" class="x" data-act="note-file-del" data-id="${esc(f.id)}" aria-label="Hapus file ${esc(f.name)}">${svg('x')}</button></li>`;
    }).join('')}</ul>` : '';
    // Gambar milik perangkat lain diunduh saat catatan dibuka, supaya pratinjaunya tampil.
    const missing = items.filter(({ f, blob }) => !blob && f.type.startsWith('image/') && openMode(f.type) === 'view');
    if (tryDownload && host.cfg() && missing.length) {
      let got = 0;
      for (const { f } of missing) got += await download(f, true);
      if (got) renderFiles(false);
    }
  }

  async function download(meta, quiet = false) {
    try {
      const blob = host.cfg() && await fetchFile(host.cfg(), meta);
      if (blob) { await store.putBlob(meta.id, blob); return 1; }
      if (!quiet) showError('File belum selesai diunggah dari perangkat lain. Coba lagi nanti.');
    } catch {
      if (!quiet) showError('Gagal mengunduh. Periksa koneksi lalu coba lagi.');
    }
    return 0;
  }

  async function addFiles(list) {
    const target = open;
    const problems = [];
    showError('');
    for (const raw of [...list]) {
      const file = await shrink(raw);
      const before = store.get(space(), target.id);
      const problem = checkFile(file, before && !before.deleted ? before : blank(target), usedBytes());
      if (problem) { problems.push(problem); continue; }
      const id = newId('f');
      try {
        await store.putBlob(id, file);
      } catch {
        problems.push(`${file.name} gagal disimpan. Penyimpanan perangkat mungkin penuh.`);
        continue;
      }
      if (open === target) flush();
      const n = store.get(space(), target.id);
      const base = n && !n.deleted ? n : { ...blank(target), rev: n ? n.rev : 0 };
      await write({ ...base, deleted: false, files: [...base.files, { id, name: file.name || 'file', type: file.type, size: file.size }] });
      announce(`${file.name} ditambahkan.`);
    }
    showError(problems.join(' '));
    renderFiles();
  }

  // ---------- Halaman ----------

  function listHTML() {
    const all = searchNotes(store.list(space()), '');
    const rows = searchNotes(store.list(space()), query);
    if (!all.length) return '<p class="meta pad empty">Belum ada catatan. Tekan "Catat" di samping item checklist, atau mulai catatan bebas di atas.</p>';
    if (!rows.length) return '<p class="meta pad">Tidak ada catatan yang cocok.</p>';
    return `<ul class="nlist">${rows.map((n) => {
      const first = n.text.trim().split('\n')[0];
      const title = n.title.trim() || first.slice(0, 80) || 'Tanpa judul';
      const info = [when(n.updatedAt), n.files.length ? `${n.files.length} file` : '', host.cfg() && n.dirty && syncFailed ? 'belum tersinkron' : ''].filter(Boolean).join(' · ');
      return `<li><button type="button" class="nrow" data-act="note-row" data-id="${esc(n.id)}" data-fk="nrow:${esc(n.id)}">
        <span class="s-date">${esc(n.context || 'Catatan bebas')}</span><span class="s-name">${esc(title)}</span>
        ${n.text.trim() ? `<span class="n-snip">${esc(n.text.trim().slice(0, 200))}</span>` : ''}<span class="s-date">${esc(info)}</span></button></li>`;
    }).join('')}</ul>`;
  }

  function pageHTML() {
    const warn = !store.persistent ? '<p class="warn" role="status">Penyimpanan browser tidak tersedia. Catatan hilang saat tab ditutup.</p>'
      : syncFailed && host.cfg() ? '<p class="warn" role="status">Catatan belum tersinkron. Tetap tersimpan di perangkat ini dan akan dicoba lagi.</p>' : '';
    const any = searchNotes(store.list(space()), '').length > 0;
    const search = any ? `<input type="search" id="note-search" placeholder="Cari catatan atau file" aria-label="Cari catatan" data-fk="note-search" value="${esc(query)}">` : '';
    return `${warn}<section class="panel flush" aria-label="Daftar catatan">
      <div class="ntools">${search}<button type="button" class="btn-sec primary" data-act="note-new" data-fk="note-new">Catatan baru</button></div>
      <div id="note-list">${listHTML()}</div></section>`;
  }

  // ---------- Sinkron ----------

  async function sync() {
    setSpace();
    const cfg = host.cfg();
    if (!cfg) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      await syncNotes(cfg, store, fetch.bind(globalThis), {
        before: flush,
        moved(from, to) {
          if (!open || open.id !== from) return;
          Object.assign(open, { id: to, itemId: '', free: true, title: store.get(cfg.code, to).title });
          showError('Catatan ini juga diubah di perangkat lain. Tulisanmu disimpan sebagai salinan.');
        },
        after() {
          const n = open && get(open.id);
          const area = $('#note-text');
          if (!n || !area) return;
          const text = n.deleted ? '' : n.text;
          if (text !== open.text) { open.text = text; area.value = text; }
          const title = $('#note-title');
          if (!n.deleted && open.free && n.title !== open.title) { open.title = n.title; if (title) title.value = n.title; }
        },
      });
      syncFailed = false;
    } catch {
      syncFailed = true;
    } finally {
      busy = false;
      showStatus();
      if (open) renderFiles();
      host.rerender();
      if (again) { again = false; sync(); }
    }
  }

  // ---------- Event ----------

  function click(b) {
    const act = b.dataset.act;
    if (act === 'note-row') host.openSheet({ type: 'note', id: b.dataset.id });
    else if (act === 'note-new') host.openSheet({ type: 'note', id: newId() });
    else if (act === 'note-file-pick') $('#note-file').click();
    else if (act === 'note-file-get') download({ ...get(open.id).files.find((f) => f.id === b.dataset.id) }).then((ok) => { if (ok) renderFiles(); });
    else if (act === 'note-file-del') {
      flush();
      const n = get(open.id);
      const f = n && n.files.find((x) => x.id === b.dataset.id);
      if (!f || !confirm(`Hapus file "${f.name}"?`)) return;
      write({ ...n, files: n.files.filter((x) => x.id !== f.id) }).then(() => { store.gc(); renderFiles(); $('#note-text')?.focus(); });
    } else if (act === 'note-delete') {
      clearTimeout(timer);
      flush();
      if (get(open.id) && !confirm('Hapus catatan ini beserta filenya?')) return;
      remove(open.id);
      open = null;
      host.leaveSheet();
    }
  }

  document.addEventListener('input', (e) => {
    if (e.target.id === 'note-search') {
      query = e.target.value;
      $('#note-list').innerHTML = listHTML();
      return;
    }
    if (!open || (e.target.id !== 'note-text' && e.target.id !== 'note-title')) return;
    open[e.target.id === 'note-text' ? 'text' : 'title'] = e.target.value;
    clearTimeout(timer);
    timer = setTimeout(flush, 500);
  });
  document.addEventListener('change', (e) => {
    if (e.target.id !== 'note-file' || !open) return;
    addFiles(e.target.files).finally(() => { e.target.value = ''; });
  });
  document.addEventListener('paste', (e) => {
    const files = e.clipboardData && e.clipboardData.files;
    if (!open || !files || !files.length) return;
    e.preventDefault();
    addFiles(files);
  });
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  document.addEventListener('dragover', (e) => { if (open && hasFiles(e)) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    if (!open || !hasFiles(e)) return;
    e.preventDefault();
    addFiles(e.dataTransfer.files);
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', flush);

  setSpace();

  return {
    pageHTML, sheetHTML, mounted, close, click, sync, setSpace,
    has: (itemId) => filled(get(itemId)),
  };
}
