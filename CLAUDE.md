# CPNS Tracker: keputusan proyek

Tracker + checklist belajar CPNS 2026 untuk satu pengguna (UI berbahasa Indonesia, zona waktu WIB). Cara menjalankan dan mengubah rencana: lihat `README.md`.

## Stack dan aturan
- HTML + CSS + JS murni (ES modules). Tanpa framework, build step, atau font eksternal. Total transfer target < 80 KB.
- Font lokal di `fonts/` (Cal Sans untuk judul/angka besar, DM Sans variabel untuk teks; lisensi OFL). woff2 hasil subset (Latin dasar U+0020–007E + – — ‘ ’ “ ” • … → ← × · ², ~44 KB; DM Sans dibatasi bobot 400–700). Karakter di luar itu jatuh ke font sistem; bila menambah bobot/karakter, subset ulang dari zip di `font/`. Cal Sans hanya satu bobot: jangan beri `font-weight` tebal pada judul. Folder `font/` berisi zip sumber (untracked).
- Empat halaman dalam satu HTML, dipilih lewat hash (`#beranda`, `#jadwal`, `#timeline`, `#atur`; tanpa pustaka router, hanya `hashchange`). Navigasi: menu bawah di ponsel (< 900px), sidebar di layar >= 900px. Pop-up memakai satu elemen `<dialog id="sheet">` (bottom sheet di ponsel, kotak tengah >= 700px) untuk detail sesi (ketuk baris di Jadwal) dan (form sinkron sudah dihapus); tanpa accordion/dropdown. Bagian yang setara digabung dalam satu panel dengan garis pemisah (ringkasan 3 kartu, jadwal, timeline, pengaturan), bukan kartu terpisah. Tanpa hero, gradient, atau animasi berlebihan. Tema terang saja. Spasi: skala 4/8px; margin halaman 20px (24px >= 768), padding panel `--pad` 20px (28px >= 768), jarak antar panel 16px (24px >= 900); target sentuh >= 48px dengan jarak >= 8px. Palet ungu muda + magenta (terinspirasi WaniKani): latar #f8f5ff, ungu #6d28d9 (belajar, tombol utama), magenta #be1a8a (ujian, tenggat, "sekarang"); hijau/oranye/merah hanya untuk status. Semua pasangan teks-latar >= 4.5:1.
- Di luar cakupan (jangan dibuat): login, backend, notifikasi, gamifikasi, bank soal, timer try out, banyak tema, blog.
- Gaya visual mengikuti brief (tenang, fungsional), bukan arahan "distinctive" dari skill frontend-design.
- Skill Impeccable (pbakaus/impeccable v4.13.16, Apache 2.0) terpasang lokal di `.claude/skills/impeccable/` (di-gitignore): hanya teks instruksi, TANPA `scripts/`, agent, dan hook (hook-nya mengeksekusi kode unduhan otomatis; jangan dipasang tanpa persetujuan). Brief proyek ini menang atas arahan "bold" skill tersebut. Hasil audit: 18/20; semua temuan sudah diperbaiki (kontras placeholder, `scroll-padding-bottom` untuk bilah sticky, teks SR untuk `*`, tanpa glif ikon; ikon SVG inline fungsional hanya pada penanda bagian penting (menu, ringkasan, judul panel), diizinkan pengguna 21 Des 2026: ungu = belajar, magenta = ujian/tenggat, selalu aria-hidden dan berdampingan dengan label teks). Lintasan layout (21 Des 2026): ritme spasi lewat `--gap-group` (12px, antar akordeon) dan `--gap-block` (24px, kartu utama ke daftar); teks timeline sejajar dengan judul sesi.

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
- Statistik "sesi selesai X/Y" menghitung semua sesi tampak (Fase A + buffer + B). Beranda: ringkasan (hitung mundur, sesi selesai, try out terakhir) dalam satu panel, kartu sesi berikutnya, panel progres (bar total + Fase A/buffer/B). Jadwal: navigator minggu (panah prev/next 48px + judul yang diketuk membuka pop-up 'Pilih minggu' + titik posisi 8 grup + 'Ke minggu ini'; geser kiri/kanan dan panah keyboard juga pindah minggu; terbuka di minggu berjalan) + baris sesi (status: lingkaran kosong / oranye sebagian / hijau selesai; lencana "Berikutnya"); topik SKB muncul di grup Fase B. Semua turunan dari state yang sudah ada.
- Tombol utama "Tandai sesi selesai": di ponsel menempel tepat di atas menu bawah (hanya di Beranda, `data-fk` `cta`); di >= 900px pindah ke dalam kartu sesi (`cta-card`). Di pop-up sesi ada tombol sendiri (`toggle-session`).
- Service worker cache-first: naikkan `CACHE` di `sw.js` setiap rilis.
- Deploy: GitHub Pages, repo publik. Tidak ada kredensial di repo.
- Sinkron (`js/sync.js` + `supabase/schema.sql`): aktif di UI (Atur) sejak 21 Des 2026. URL + kunci publishable Supabase ditanam di `js/config.js` (`SYNC`; kunci publik, aman); proyek Supabase milik pemilik repo, free tier. Pengguna tidak mengisi apa pun: "Aktifkan sinkron" membuat kode acak, perangkat lain tersambung lewat tautan `#sync=KODE` (kode disimpan di `cpns-tracker:sync`, alamat dibersihkan lewat `replaceState`). "Buat tautan untuk orang lain" membuat kode baru untuk teman (data terpisah per kode). Akses hanya lewat RPC `get_progress`/`put_progress` (RLS tanpa policy). Dokumen utuh, last-write-wins via `updatedAt`; sinkron saat mulai, setelah perubahan (debounce 1,2 dtk), saat tab kembali tampil, dan saat online; `save(state, storage, false)` saat mengadopsi data server. Reset dengan sinkron aktif ikut tersinkron (cap waktu baru). Teruji end-to-end terhadap Supabase sungguhan (21 Des 2026).

## Perlu verifikasi (naskah resmi belum diakses; sumber: media yang mengutip KepmenPANRB 674/2026 dan Surat Kepala BKN 7758/B-KS.04.01/SD/K/2026)
- Passing grade TWK 65, TIU 80, TKP 166 (`js/config.js`).
- Penalaran induktif menggantikan analogi pada TIU verbal; rincian materi numerik.
- Bobot integrasi SKD 40% / SKB 60% (tidak dipakai di aplikasi).
- Tanggal pengumuman hasil SKD: brief 1–7 Mar 2027, satu media menyebut 10–12 Feb 2027 (ditandai `*` di timeline).
- Seluruh timeline mengikuti brief; cocok dengan media untuk SKD, SKB CAT, dan pra-sanggah.

- Dibagikan ke teman: tanpa ekspor/impor atau tanggal SKD di UI; tersedia sinkron lewat tautan undangan (lihat Sinkron). Tanpa sinkron, data hanya di localStorage (plus `navigator.storage.persist()`).
