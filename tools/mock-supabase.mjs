// Tiruan Supabase RPC (schema.sql + notes.sql) untuk tes dan uji lokal (memori, dengan CORS):
// node tools/mock-supabase.mjs [port]
import http from 'node:http';
import { pathToFileURL } from 'node:url';

export function createMock() {
  const db = new Map();      // kode -> { data, updated_at }
  const notes = new Map();   // "kode|id" -> { code, id, rev, data }
  const chunks = new Map();  // "kode|file|idx" -> base64
  let rev = 0;

  const row = (c) => (db.has(c) ? { data: db.get(c).data, updated_at: db.get(c).updated_at } : null);
  const notesOf = (code) => [...notes.values()].filter((n) => n.code === code);
  const fileIds = (code) => new Set(notesOf(code).flatMap((n) => (n.data.files || []).map((f) => f.id)));
  const known = (code) => { if (!(code && code.length >= 24 && db.has(code))) throw new Error('kode tidak dikenal'); };

  const rpcs = {
    get_progress: (b) => (b.p_code.length >= 24 ? row(b.p_code) : null),
    put_progress(b) {
      if (b.p_code.length < 24) throw new Error('kode tidak valid');
      const cur = db.get(b.p_code);
      if (!cur || Date.parse(cur.updated_at) < Date.parse(b.p_updated)) db.set(b.p_code, { data: b.p_data, updated_at: b.p_updated });
      return row(b.p_code);
    },
    get_notes: (b) => notesOf(b.p_code).filter((n) => n.rev > b.p_since).sort((x, y) => x.rev - y.rev)
      .map(({ id, rev: r, data }) => ({ id, rev: r, data })),
    put_note(b) {
      known(b.p_code);
      const k = `${b.p_code}|${b.p_id}`;
      const cur = notes.get(k);
      const same = cur && JSON.stringify(cur.data) === JSON.stringify(b.p_data);
      if (cur && !same && cur.rev > b.p_base) return { conflict: true, rev: cur.rev, data: cur.data };
      if (!same) notes.set(k, { code: b.p_code, id: b.p_id, rev: ++rev, data: structuredClone(b.p_data) });
      const used = fileIds(b.p_code);
      const have = {};
      for (const ck of [...chunks.keys()]) {
        const [code, file] = ck.split('|');
        if (code !== b.p_code) continue;
        if (!used.has(file)) chunks.delete(ck);
        else have[file] = (have[file] || 0) + 1;
      }
      return { rev: notes.get(k).rev, have };
    },
    put_chunk(b) {
      known(b.p_code);
      if (!fileIds(b.p_code).has(b.p_file)) throw new Error('file tidak dikenal');
      chunks.set(`${b.p_code}|${b.p_file}|${b.p_idx}`, b.p_data);
      return null;
    },
    get_chunk(b) {
      const data = chunks.get(`${b.p_code}|${b.p_file}|${b.p_idx}`);
      return data ? { data } : null;
    },
  };

  const call = (fn, body) => structuredClone(rpcs[fn](structuredClone(body)));

  return {
    call,
    /** Pengganti fetch untuk tes. */
    async fetch(url, init) {
      const fn = url.split('/rpc/')[1];
      try {
        const out = call(fn, JSON.parse(init.body));
        return { ok: true, status: 200, json: async () => out };
      } catch (e) {
        return { ok: false, status: 400, json: async () => ({ message: e.message }) };
      }
    },
    chunkCount: (code) => [...chunks.keys()].filter((k) => k.startsWith(`${code}|`)).length,
    dump: () => ({ progress: [...db], notes: [...notes.values()], chunks: chunks.size }),
  };
}

function serve(port) {
  const mock = createMock();
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' };
  http.createServer((req, res) => {
    if (req.method === 'OPTIONS') { res.writeHead(204, cors).end(); return; }
    const send = (code, obj) => res.writeHead(code, { ...cors, 'Content-Type': 'application/json' }).end(JSON.stringify(obj));
    if (req.url === '/_dump') return send(200, mock.dump());
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      if (!req.headers.apikey) return send(401, { message: 'No API key' });
      try { send(200, mock.call(req.url.split('/rpc/')[1], JSON.parse(body || '{}'))); } catch (e) { send(400, { message: e.message }); }
    });
  }).listen(port, () => console.log(`mock supabase http://localhost:${port}`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) serve(Number(process.argv[2] || 54321));
