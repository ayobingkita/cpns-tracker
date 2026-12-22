import test from 'node:test';
import assert from 'node:assert/strict';
import { validConfig, loadConfig, saveConfig, newCode, pull, push, decide, inviteCode } from '../js/sync.js';

const CODE = 'a'.repeat(32);
const cfg = { url: 'https://abc.supabase.co', key: 'sb_publishable_' + 'x'.repeat(20), code: CODE };

function fakeServer() {
  const db = new Map();
  const calls = [];
  const fetchImpl = async (url, init) => {
    const b = JSON.parse(init.body);
    calls.push({ url, headers: init.headers, body: b });
    const row = (c) => (db.has(c) ? { data: db.get(c).data, updated_at: db.get(c).updated_at } : null);
    if (url.endsWith('/rpc/get_progress')) return { ok: true, status: 200, json: async () => row(b.p_code) };
    const cur = db.get(b.p_code);
    if (!cur || Date.parse(cur.updated_at) < Date.parse(b.p_updated)) db.set(b.p_code, { data: b.p_data, updated_at: b.p_updated });
    return { ok: true, status: 200, json: async () => row(b.p_code) };
  };
  return { fetchImpl, calls, db };
}

test('validasi konfigurasi', () => {
  assert.equal(validConfig(cfg), true);
  assert.equal(validConfig({ ...cfg, url: 'http://abc.supabase.co' }), false); // wajib https
  assert.equal(validConfig({ ...cfg, url: 'http://localhost:54321' }), true);
  assert.equal(validConfig({ ...cfg, code: 'pendek' }), false);
  assert.equal(validConfig({ ...cfg, key: 'x' }), false);
  assert.equal(validConfig(null), false);
});

test('kode baru: 32 karakter acak yang valid', () => {
  const a = newCode(), b = newCode();
  assert.equal(a.length, 32);
  assert.notEqual(a, b);
  assert.equal(validConfig({ ...cfg, code: a }), true);
});

test('simpan dan muat konfigurasi', () => {
  const m = new Map();
  const st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  assert.equal(loadConfig(st), null);
  saveConfig({ ...cfg, url: cfg.url + '/' }, st);
  assert.deepEqual(loadConfig(st), cfg);
});

test('push lalu pull; Bearer hanya untuk kunci JWT', async () => {
  const s = fakeServer();
  assert.equal(await pull(cfg, s.fetchImpl), null);
  const state = { version: 1, checks: { 'A01.1': true }, updatedAt: '2026-12-21T10:00:00.000Z' };
  await push(cfg, state, s.fetchImpl);
  const r = await pull(cfg, s.fetchImpl);
  assert.equal(r.data.checks['A01.1'], true);
  assert.equal(r.updatedAt, '2026-12-21T10:00:00.000Z');
  assert.equal(s.calls[0].headers.Authorization, undefined);
  await pull({ ...cfg, key: 'eyJ' + 'x'.repeat(30) }, s.fetchImpl);
  assert.ok(s.calls.at(-1).headers.Authorization.startsWith('Bearer eyJ'));
});

test('last-write-wins: versi lebih lama tidak menimpa', async () => {
  const s = fakeServer();
  await push(cfg, { v: 'baru', updatedAt: '2026-12-22T10:00:00.000Z' }, s.fetchImpl);
  const winner = await push(cfg, { v: 'lama', updatedAt: '2026-12-21T10:00:00.000Z' }, s.fetchImpl);
  assert.equal(winner.data.v, 'baru');
});

test('decide', () => {
  assert.equal(decide(null, null), 'none');
  assert.equal(decide(null, '2026-12-21T10:00:00Z'), 'adopt');
  assert.equal(decide('2026-12-21T10:00:00Z', null), 'push');
  assert.equal(decide('2026-12-22T10:00:00Z', '2026-12-21T10:00:00Z'), 'push');
  assert.equal(decide('2026-12-21T10:00:00Z', '2026-12-22T10:00:00Z'), 'adopt');
  assert.equal(decide('2026-12-21T10:00:00Z', '2026-12-21T10:00:00.000Z'), 'none');
});

test('error HTTP dilempar', async () => {
  await assert.rejects(() => pull(cfg, async () => ({ ok: false, status: 401 })), /HTTP 401/);
});

test('kode undangan dibaca dari hash, selain itu null', () => {
  assert.equal(inviteCode(`#sync=${CODE}`), CODE);
  assert.equal(inviteCode('#sync=pendek'), null);
  assert.equal(inviteCode('#beranda'), null);
  assert.equal(inviteCode(''), null);
});
