import test from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, normalizeNote, mergeRemote, searchNotes, checkFile, formatSize, openMode } from '../js/notes.js';
import { needsNote, PHASE_A } from '../data/curriculum.js';

const note = (o = {}) => normalizeNote({ id: 'A01.1', title: 'Judul', text: 'isi', space: 'kode', ...o });
const remote = (o = {}, rev = 5) => ({ id: 'A01.1', rev, data: { id: 'A01.1', title: 'Judul', text: 'dari server', files: [], ...o } });
const newId = () => 'nsalinan';

test('tombol catatan hanya di item yang perlu mencatat', () => {
  assert.equal(needsNote('Catat jebakan atau rumus'), true);
  assert.equal(needsNote('Review jawaban yang salah'), true);
  assert.equal(needsNote('Review per subtes'), true);
  assert.equal(needsNote('Kerjakan soal latihan dan catat poin penting'), true);
  assert.equal(needsNote('Kerjakan 20 soal bertimer (20 menit)'), false);
  assert.equal(PHASE_A[0].items.filter(needsNote).length, 2);
});

test('pembersihan catatan: id wajib sah, teks panjang tidak dipotong', () => {
  assert.equal(normalizeNote(null), null);
  assert.equal(normalizeNote({ id: '../x' }), null);
  const n = note({ text: 'a'.repeat(LIMITS.text + 5), files: [{ id: 'f1', name: 'a.pdf', type: 'application/pdf', size: 3 }, { id: 'buruk id' }] });
  assert.equal(n.text.length, LIMITS.text + 5);
  assert.equal(n.files.length, 1);
  assert.equal(n.deleted, false);
});

test('batas file: ukuran, jumlah, dan total', () => {
  const n = note();
  assert.equal(checkFile({ name: 'a', size: 100 }, n, 0), '');
  assert.match(checkFile({ name: 'besar.zip', size: LIMITS.file + 1 }, n, 0), /besar\.zip.*10 MB/);
  assert.match(checkFile({ name: 'a', size: 100 }, n, LIMITS.total), /100 MB/);
  const full = note({ files: Array.from({ length: LIMITS.files }, (_, i) => ({ id: `f${i}`, name: 'x', size: 1 })) });
  assert.match(checkFile({ name: 'a', size: 1 }, full, 0), /20 file/);
});

test('ukuran file dibaca manusia', () => {
  assert.equal(formatSize(900), '900 B');
  assert.equal(formatSize(2048), '2 KB');
  assert.equal(formatSize(1.5 * 1024 * 1024), '1,5 MB');
});

test('hanya gambar raster dan PDF dibuka langsung; HTML dan SVG diunduh', () => {
  for (const t of ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']) assert.equal(openMode(t), 'view');
  for (const t of ['text/html', 'image/svg+xml', 'application/xhtml+xml', 'text/javascript', '']) assert.equal(openMode(t), 'download');
});

test('cari di judul, isi, konteks, dan nama file; terbaru dulu', () => {
  const list = [
    note({ id: 'a', title: 'Rumus deret', updatedAt: '2026-12-01' }),
    note({ id: 'b', context: 'Sesi 2 · TWK', updatedAt: '2026-12-03' }),
    note({ id: 'c', files: [{ id: 'f', name: 'Pancasila.pdf', size: 1 }], updatedAt: '2026-12-02' }),
    note({ id: 'd', deleted: true }),
  ];
  assert.deepEqual(searchNotes(list, '').map((n) => n.id), ['b', 'c', 'a']);
  assert.deepEqual(searchNotes(list, 'DERET').map((n) => n.id), ['a']);
  assert.deepEqual(searchNotes(list, 'twk').map((n) => n.id), ['b']);
  assert.deepEqual(searchNotes(list, 'pancasila').map((n) => n.id), ['c']);
  assert.deepEqual(searchNotes(list, 'zzz'), []);
});

test('gabung: catatan baru atau tidak diubah memakai versi server', () => {
  assert.equal(mergeRemote(undefined, remote(), 'kode', newId).put[0].text, 'dari server');
  const r = mergeRemote(note({ rev: 2 }), remote(), 'kode', newId);
  assert.equal(r.put[0].text, 'dari server');
  assert.equal(r.put[0].dirty, false);
});

test('gabung: versi yang sudah diketahui diabaikan', () => {
  assert.deepEqual(mergeRemote(note({ rev: 5, dirty: true }), remote(), 'kode', newId).put, []);
});

test('gabung: konflik menyimpan tulisan lokal sebagai salinan', () => {
  const r = mergeRemote(note({ rev: 2, dirty: true, text: 'tulisanku', itemId: 'A01.1' }), remote(), 'kode', newId);
  assert.equal(r.movedTo, 'nsalinan');
  assert.deepEqual(r.put.map((n) => [n.id, n.text, n.dirty]), [['A01.1', 'dari server', false], ['nsalinan', 'tulisanku', true]]);
  assert.equal(r.put[1].title, 'Judul (salinan)');
  assert.equal(r.put[1].itemId, '');
});

test('gabung: hapus lawan ubah, yang berisi tulisan menang', () => {
  const edited = mergeRemote(note({ rev: 2, dirty: true }), remote({ deleted: true }), 'kode', newId).put;
  assert.deepEqual([edited.length, edited[0].deleted, edited[0].rev], [1, false, 5]);
  const removed = mergeRemote(note({ rev: 2, dirty: true, deleted: true }), remote(), 'kode', newId).put;
  assert.deepEqual([removed.length, removed[0].text], [1, 'dari server']);
});
