import test from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, normalizeNote } from '../js/notes.js';
import { createStore, memoryBackend } from '../js/notedb.js';
import { syncNotes, fetchFile } from '../js/notesync.js';
import { createMock } from '../tools/mock-supabase.mjs';

const CODE = 'k'.repeat(32);
const cfg = { url: 'https://abc.supabase.co', key: 'sb_publishable_' + 'x'.repeat(20), code: CODE };

async function setup() {
  const mock = createMock();
  mock.call('put_progress', { p_code: CODE, p_data: {}, p_updated: '2026-12-22T00:00:00Z' });
  const device = async () => { const s = createStore(memoryBackend()); await s.load(); return s; };
  return { mock, a: await device(), b: await device() };
}
const write = (store, o) => {
  const old = store.get(o.space || CODE, o.id || 'A01.1');
  return store.put(normalizeNote({ id: 'A01.1', space: CODE, ...old, updatedAt: new Date(Math.random() * 1e12).toISOString(), dirty: true, ...o }));
};
const sync = (mock, store) => syncNotes(cfg, store, mock.fetch);

test('catatan berpindah antar perangkat, lalu hapus ikut berpindah', async () => {
  const { mock, a, b } = await setup();
  write(a, { text: 'halo' });
  await sync(mock, a);
  assert.equal(a.get(CODE, 'A01.1').dirty, false);
  await sync(mock, b);
  assert.equal(b.get(CODE, 'A01.1').text, 'halo');
  write(b, { text: '', title: '', files: [], deleted: true });
  await sync(mock, b);
  await sync(mock, a);
  assert.equal(a.get(CODE, 'A01.1').deleted, true);
  await sync(mock, a);
  assert.equal(a.get(CODE, 'A01.1').deleted, true);
});

test('dua perangkat menulis catatan yang sama: keduanya selamat', async () => {
  const { mock, a, b } = await setup();
  write(a, { text: 'versi A' });
  write(b, { text: 'versi B' });
  await sync(mock, a);
  const moved = [];
  await syncNotes(cfg, b, mock.fetch, { moved: (from, to) => moved.push([from, to]) });
  await sync(mock, a);
  for (const s of [a, b]) assert.deepEqual(s.list(CODE).map((n) => n.text).sort(), ['versi A', 'versi B']);
  assert.equal(moved[0][0], 'A01.1');
});

test('file dipotong, disatukan utuh, dan dibuang dari server saat dihapus', async () => {
  const { mock, a, b } = await setup();
  const bytes = new Uint8Array(LIMITS.chunk * 2 + 77).map((_, i) => i % 251);
  const meta = { id: 'f1', name: 'x.bin', type: 'application/octet-stream', size: bytes.length };
  await a.putBlob('f1', new Blob([bytes]));
  write(a, { text: 'lampiran', files: [meta] });
  await sync(mock, a);
  assert.equal(mock.chunkCount(CODE), 3);
  await sync(mock, b);
  const blob = await fetchFile(cfg, b.get(CODE, 'A01.1').files[0], mock.fetch);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), bytes);
  write(a, { files: [] });
  await sync(mock, a);
  assert.equal(mock.chunkCount(CODE), 0);
});

test('unggahan yang terputus dilanjutkan pada sinkron berikutnya', async () => {
  const { mock, a } = await setup();
  await a.putBlob('f1', new Blob([new Uint8Array(LIMITS.chunk * 3)]));
  write(a, { files: [{ id: 'f1', name: 'x', type: '', size: LIMITS.chunk * 3 }] });
  let sent = 0;
  const flaky = (url, init) => (url.endsWith('put_chunk') && ++sent === 2 ? Promise.reject(new Error('putus')) : mock.fetch(url, init));
  await assert.rejects(syncNotes(cfg, a, flaky));
  assert.equal(a.get(CODE, 'A01.1').dirty, true);
  await sync(mock, a);
  assert.equal(mock.chunkCount(CODE), 3);
  assert.equal(a.get(CODE, 'A01.1').dirty, false);
});

test('teks melebihi batas tetap di perangkat dan tidak dikirim', async () => {
  const { mock, a, b } = await setup();
  write(a, { text: 'a'.repeat(LIMITS.text + 1) });
  await sync(mock, a);
  await sync(mock, b);
  assert.equal(b.get(CODE, 'A01.1'), undefined);
  assert.equal(a.get(CODE, 'A01.1').dirty, true);
});

test('mengaktifkan sinkron memindahkan catatan lokal tanpa menimpa', async () => {
  const { a } = await setup();
  write(a, { space: 'local', text: 'lokal' });
  write(a, { text: 'sudah ada di kode' });
  a.move('local', CODE);
  assert.deepEqual(a.list('local'), []);
  assert.deepEqual(a.list(CODE).map((n) => n.text).sort(), ['lokal', 'sudah ada di kode']);
});

test('catatan bertahan setelah dimuat ulang; file yatim dibuang', async () => {
  const backend = memoryBackend();
  const s = createStore(backend);
  await s.load();
  await s.putBlob('pakai', new Blob(['1']));
  await s.putBlob('yatim', new Blob(['2']));
  await write(s, { text: 'simpan', files: [{ id: 'pakai', name: 'a', size: 1 }] });
  const again = createStore(backend);
  await again.load();
  assert.equal(again.get(CODE, 'A01.1').text, 'simpan');
  assert.ok(await again.getBlob('pakai'));
  assert.equal(await again.getBlob('yatim'), null);
});
