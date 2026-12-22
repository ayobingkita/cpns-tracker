# CPNS Tracker 2026

Tracker dan checklist belajar SKD dan SKB CPNS 2026. Tanpa login, bisa dipakai offline dan dipasang di layar utama HP. HTML + CSS + JavaScript murni (ES modules), tanpa build step, font disimpan lokal.

![Alur data: jadwal dihitung dari kurikulum, progres disimpan di browser, dan sinkron ke Supabase bila ada kode](docs/arsitektur.svg)

## Menjalankan lokal

```powershell
node tools/serve.mjs        # http://localhost:4173/
npm test                    # semua tes
node tests/print-schedule.mjs [1,3,6] [2027-02-10]   # cetak tanggal + hari semua sesi
```

Butuh Node 22+ (tanpa dependensi npm). Jalankan tes di zona waktu lain dengan `TZ=America/Los_Angeles node --test` (bash) untuk memastikan tanggal tidak bergantung pada zona waktu perangkat.

## Mengubah rencana

| Ingin mengubah | Sunting |
|---|---|
| Tanggal mulai, hari belajar bawaan, tanggal Fase B, passing grade | `js/config.js` |
| Daftar sesi dan isi checklist | `data/curriculum.js` |
| Timeline 15 milestone | `data/timeline.js` |

Tanggal sesi tidak disimpan, selalu dihitung dari `START_DATE` + hari belajar. Hari belajar juga bisa diubah langsung di aplikasi (Pengaturan). Id sesi dan id item (`A02.1`, dst.) adalah kunci progres: ubah teksnya sesukamu, tetapi jangan ganti id setelah dipakai.

Setiap kali berkas aplikasi berubah, naikkan `CACHE` di `sw.js` (mis. `cpns-v2`) supaya service worker mengambil versi baru.

## Data dan sinkron

Progres selalu disimpan di `localStorage` kunci `cpns-tracker:v1` di browser yang dipakai. Tanpa sinkron, menghapus data situs berarti menghapus progres.

**Memakai di HP dan laptop.** Buka Pengaturan, tekan **Aktifkan sinkron**, lalu buka tautan yang muncul di perangkat lain, cukup sekali. Untuk teman, tekan **Buat tautan untuk orang lain**. Setiap tautan punya kode sendiri, jadi progresnya terpisah.

- Tautan berisi kode rahasia. Siapa pun yang memilikinya bisa melihat dan mengubah progres itu.
- Sinkron berjalan saat aplikasi dibuka, 1,2 detik setelah perubahan, saat kembali ke tab, dan saat online lagi.
- Seluruh progres dikirim sebagai satu dokumen dan versi dengan `updatedAt` terbaru menang. Perubahan di dua perangkat yang belum sempat sinkron tidak digabung.
- Reset saat sinkron aktif ikut mengosongkan perangkat lain dengan kode yang sama.

**Memakai proyek Supabase sendiri.** Jalankan `supabase/schema.sql` di SQL Editor, lalu isi URL dan kunci publishable di `SYNC` pada `js/config.js`. Jangan pernah memakai kunci `service_role` atau `secret`. Untuk uji lokal, jalankan `node tools/mock-supabase.mjs` dan arahkan URL ke `http://localhost:54321`.

## Catatan dan lampiran

Item checklist yang perlu mencatat punya tombol **Catat**. Semua catatan terkumpul di menu **Catatan**, bisa dicari, dan bisa dibuat bebas lewat **Catatan baru**. Catatan tersimpan otomatis di browser (IndexedDB) dan bisa dipakai offline.

- File: maksimal 10 MB per file, 100 MB per pengguna, 20 file per catatan. Foto besar diperkecil ke sisi terpanjang 2000px.
- Hanya gambar dan PDF yang dibuka di browser. Jenis lain selalu diunduh.
- Dengan sinkron aktif, catatan dan file ikut berpindah. Bila satu catatan diubah di dua perangkat, keduanya disimpan (yang kedua berlabel "salinan").
- "Reset semua progres" tidak menghapus catatan.

**Sekali saja untuk pemilik proyek Supabase:** setelah `supabase/schema.sql`, jalankan juga `supabase/notes.sql` di SQL Editor. Sebelum itu catatan tetap tersimpan di perangkat, hanya tidak tersinkron.

## Deploy (GitHub Pages)

Semua path relatif, jadi jalan di subpath `/<nama-repo>/`.

```powershell
gh repo create cpns-tracker --public --source . --push
gh api -X POST repos/{owner}/cpns-tracker/pages -f "source[branch]=main" -f "source[path]=/"
```

Repo publik hanya berisi kode dan kurikulum, tanpa data pribadi. Netlify (seret folder ke app.netlify.com/drop) atau Cloudflare Pages juga bisa; tidak ada langkah build.

## Sumber dan verifikasi

Angka dan tanggal dikutip dari media yang merujuk KepmenPANRB 674/2026 dan Surat Kepala BKN 7758/B-KS.04.01/SD/K/2026. Naskah resminya belum diverifikasi langsung. Daftar butir yang perlu dicek ada di `CLAUDE.md`. Selalu rujuk pengumuman resmi BKN, SSCASN, dan instansi Anda.
