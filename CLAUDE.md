# CPNS Tracker: keputusan proyek

Tracker + checklist belajar CPNS 2026 untuk satu pengguna (UI berbahasa Indonesia, zona waktu WIB). Cara menjalankan dan mengubah rencana: lihat `README.md`.

## Stack dan aturan
- HTML + CSS + JS murni (ES modules). Tanpa framework, build step, atau font eksternal. Total transfer target < 80 KB.
- Satu halaman satu kolom (maks 640px). Tanpa router, hero, ikon dekoratif, gradient, atau animasi berlebihan. Light/dark otomatis.
- Di luar cakupan (jangan dibuat): login, backend, notifikasi, gamifikasi, bank soal, timer try out, banyak tema, blog.
- Gaya visual mengikuti brief (tenang, fungsional), bukan arahan "distinctive" dari skill frontend-design.
- Skill Impeccable (pbakaus/impeccable v4.13.16, Apache 2.0) terpasang lokal di `.claude/skills/impeccable/` (di-gitignore): hanya teks instruksi, TANPA `scripts/`, agent, dan hook (hook-nya mengeksekusi kode unduhan otomatis; jangan dipasang tanpa persetujuan). Brief proyek ini menang atas arahan "bold" skill tersebut. Hasil audit: 18/20; semua temuan sudah diperbaiki (kontras placeholder, `scroll-padding-bottom` untuk bilah sticky, teks SR untuk `*`, tanpa glif ikon).

## Arsitektur
- `js/schedule.js`: fungsi murni (tanpa DOM/localStorage); semua tanggal sesi dihitung dari `START_DATE` + hari belajar. Dites di `tests/`.
- `js/dates.js`: tanggal sebagai string `YYYY-MM-DD`, aritmetika UTC-siang; "hari ini" lewat `todayWIB()` (Intl, Asia/Jakarta). Jangan pakai `toISOString()` untuk "hari ini".
- `js/store.js`: `localStorage["cpns-tracker:v1"]`, try/catch, `normalize()` membersihkan data (juga untuk impor). Berbentuk adapter agar sinkron remote bisa ditambahkan (Tahap 2).
- `js/app.js`: render string-template + event delegation. Fokus dipulihkan lewat `data-fk` + `data-region`.
- Progres disimpan per id item (`A02.1`, `T.<idTopik>`), bukan indeks. Id sesi/item tidak boleh diganti setelah dipakai.

## Keputusan perilaku
- Sesi berikutnya = sesi tampak paling awal yang belum selesai; tidak ada geser otomatis. Kartu tetap menampilkan sesi yang baru ditandai (tombol jadi "batal") sampai "Lanjut" atau muat ulang.
- Hari belajar wajib tepat 3; memilih hari ke-4 menggantikan yang paling lama dipilih. Jadwal baru berubah saat jumlah tepat 3.
- Buffer SKD (1–21 Feb) sesi bertanggal >= "Tanggal SKD-ku" disembunyikan. Fase B: 9 slot hari belajar 8–28 Mar + B10 tetap 29 Mar. Slot materi teknis (B02–B07) dibagi dari topik buatan pengguna.
- Statistik "sesi selesai X/Y" menghitung semua sesi tampak (Fase A + buffer + B).
- Tombol utama sticky di bawah di semua lebar layar (tidak dipindah ke kartu pada tablet/desktop).
- Service worker cache-first: naikkan `CACHE` di `sw.js` setiap rilis.
- Deploy: GitHub Pages, repo publik. Tidak ada kredensial di repo.
- Sinkron (Tahap 2, `js/sync.js` + `supabase/schema.sql`): opsional, dikonfigurasi di Pengaturan per perangkat (kunci `cpns-tracker:sync`, tidak ikut ekspor). Akses hanya lewat RPC `get_progress`/`put_progress` dengan kode sinkron rahasia (RLS tanpa policy). Dokumen utuh, last-write-wins via `updatedAt`; `store.save(state, storage, false)` dipakai saat mengadopsi data server agar cap waktu tidak berubah. Teruji hanya terhadap mock (`tools/mock-supabase.mjs`), belum terhadap proyek Supabase sungguhan.

## Perlu verifikasi (naskah resmi belum diakses; sumber: media yang mengutip KepmenPANRB 674/2026 dan Surat Kepala BKN 7758/B-KS.04.01/SD/K/2026)
- Passing grade TWK 65, TIU 80, TKP 166 (`js/config.js`).
- Penalaran induktif menggantikan analogi pada TIU verbal; rincian materi numerik.
- Bobot integrasi SKD 40% / SKB 60% (tidak dipakai di aplikasi).
- Tanggal pengumuman hasil SKD: brief 1–7 Mar 2027, satu media menyebut 10–12 Feb 2027 (ditandai `*` di timeline).
- Seluruh timeline mengikuti brief; cocok dengan media untuk SKD, SKB CAT, dan pra-sanggah.
