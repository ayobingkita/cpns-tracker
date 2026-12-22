-- Catatan dan lampiran. Jalankan sekali di Supabase SETELAH schema.sql: SQL Editor -> New query -> tempel -> Run.
-- Pola sama dengan schema.sql: tabel dikunci (RLS tanpa policy), akses hanya lewat fungsi yang meminta kode sinkron.
-- Batas: 512 KB per potongan, 10 MB per file, 100 MB per kode, 500 catatan per kode, dan unggahan berhenti
-- saat database mencapai 400 MB supaya sinkron progres tidak pernah kehabisan ruang (free tier 500 MB).

create sequence if not exists public.note_rev;

create table if not exists public.notes (
  sync_code text not null,
  id        text not null check (length(id) between 1 and 80),
  rev       bigint not null,
  data      jsonb not null,
  primary key (sync_code, id)
);
create index if not exists notes_rev_idx on public.notes (sync_code, rev);

create table if not exists public.note_chunks (
  sync_code text not null,
  file_id   text not null check (length(file_id) between 1 and 80),
  idx       int  not null check (idx between 0 and 19),
  data      bytea not null,
  primary key (sync_code, file_id, idx)
);

alter table public.notes enable row level security;
alter table public.note_chunks enable row level security;
revoke all on public.notes, public.note_chunks from anon, authenticated;
revoke all on sequence public.note_rev from anon, authenticated;

create or replace function public.get_notes(p_code text, p_since bigint)
returns jsonb
language sql security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'rev', rev, 'data', data) order by rev), '[]'::jsonb)
  from notes where sync_code = p_code and length(p_code) >= 24 and rev > p_since;
$$;

-- Kembalian: {rev, have} atau, bila perangkat lain sudah mengubahnya, {conflict, rev, data}.
create or replace function public.put_note(p_code text, p_id text, p_data jsonb, p_base bigint)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_rev bigint;
  v_data jsonb;
begin
  if p_code is null or length(p_code) < 24 or not exists (select 1 from progress where sync_code = p_code) then
    raise exception 'kode tidak dikenal';
  end if;
  if p_id is null or p_id !~ '^[A-Za-z0-9_.-]{1,80}$' or octet_length(p_data::text) > 150000
     or jsonb_typeof(p_data -> 'files') is distinct from 'array' or jsonb_array_length(p_data -> 'files') > 20 then
    raise exception 'catatan tidak valid';
  end if;
  -- Tulisan per kode diurutkan, supaya urutan rev sama dengan urutan tersimpan.
  perform pg_advisory_xact_lock(hashtext(p_code));
  select rev, data into v_rev, v_data from notes where sync_code = p_code and id = p_id;

  if v_data is distinct from p_data then
    if v_rev is not null and v_rev > p_base then
      return jsonb_build_object('conflict', true, 'rev', v_rev, 'data', v_data);
    end if;
    if pg_database_size(current_database()) > 400 * 1024 * 1024 then
      raise exception 'penyimpanan server penuh';
    end if;
    if v_rev is null and (select count(*) from notes where sync_code = p_code) >= 500 then
      raise exception 'terlalu banyak catatan';
    end if;
    v_rev := nextval('note_rev');
    insert into notes (sync_code, id, rev, data) values (p_code, p_id, v_rev, p_data)
    on conflict (sync_code, id) do update set rev = excluded.rev, data = excluded.data;
    -- Buang file yang tidak lagi dirujuk catatan mana pun.
    delete from note_chunks c where c.sync_code = p_code and not exists (
      select 1 from notes n, jsonb_array_elements(n.data -> 'files') f
      where n.sync_code = p_code and f ->> 'id' = c.file_id);
  end if;

  return jsonb_build_object('rev', v_rev, 'have', coalesce((
    select jsonb_object_agg(t.file_id, t.n) from (
      select file_id, count(*) as n from note_chunks
      where sync_code = p_code and file_id in (select f ->> 'id' from jsonb_array_elements(p_data -> 'files') f)
      group by file_id) t), '{}'::jsonb));
end;
$$;

create or replace function public.put_chunk(p_code text, p_file text, p_idx int, p_data text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_bytes bytea;
begin
  if p_code is null or length(p_code) < 24 or length(p_data) > 700000 then
    raise exception 'data tidak valid';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_code));
  if not exists (
    select 1 from notes n, jsonb_array_elements(n.data -> 'files') f
    where n.sync_code = p_code and f ->> 'id' = p_file) then
    raise exception 'file tidak dikenal';
  end if;
  v_bytes := decode(p_data, 'base64');
  if octet_length(v_bytes) > 524288
     or (select coalesce(sum(octet_length(data)), 0) from note_chunks where sync_code = p_code) + octet_length(v_bytes) > 100 * 1024 * 1024 then
    raise exception 'file melebihi batas';
  end if;
  if pg_database_size(current_database()) > 400 * 1024 * 1024 then
    raise exception 'penyimpanan server penuh';
  end if;
  insert into note_chunks (sync_code, file_id, idx, data) values (p_code, p_file, p_idx, v_bytes)
  on conflict do nothing;
end;
$$;

create or replace function public.get_chunk(p_code text, p_file text, p_idx int)
returns jsonb
language sql security definer set search_path = public
as $$
  select jsonb_build_object('data', replace(encode(data, 'base64'), E'\n', ''))
  from note_chunks where sync_code = p_code and length(p_code) >= 24 and file_id = p_file and idx = p_idx;
$$;

revoke all on function public.get_notes(text, bigint), public.put_note(text, text, jsonb, bigint),
  public.put_chunk(text, text, int, text), public.get_chunk(text, text, int) from public;
grant execute on function public.get_notes(text, bigint), public.put_note(text, text, jsonb, bigint),
  public.put_chunk(text, text, int, text), public.get_chunk(text, text, int) to anon, authenticated;
