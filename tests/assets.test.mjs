import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { posix } from 'node:path';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const assets = [...read('sw.js').match(/const ASSETS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

function modules(entry, seen = new Set()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  for (const m of read(entry).matchAll(/(?:from |import\()'(\.[^']+)'/g)) modules(posix.join(posix.dirname(entry), m[1]), seen);
  return seen;
}

test('semua berkas precache ada (satu yang hilang menggagalkan instalasi service worker)', () => {
  assert.deepEqual(assets.filter((p) => p !== './' && !existsSync(new URL(p, root))), []);
});

test('semua modul yang dipakai app ada di precache, supaya tetap jalan offline', () => {
  assert.deepEqual([...modules('js/app.js')].filter((p) => !assets.includes(p)), []);
});
