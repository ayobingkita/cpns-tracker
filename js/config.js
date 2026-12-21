// Satu tempat untuk konfigurasi. Semua tanggal sesi dihitung dari START_DATE + hari belajar.

export const START_DATE = '2026-12-21'; // Senin
export const DEFAULT_STUDY_DAYS = [1, 3, 6]; // 0 = Minggu ... 6 = Sabtu (Sen, Rab, Sab)
export const STUDY_DAYS_COUNT = 3;

export const PHASE_A_DAYS = 42; // 6 minggu
export const PHASE_A2_DAYS = 21; // 3 minggu buffer SKD (setelah Fase A)

// Fase B (SKB): 3 minggu belajar + satu sesi penutup di hari sebelum CAT SKB.
export const PHASE_B = { start: '2027-03-08', end: '2027-03-28', finalDate: '2027-03-29' };
export const PHASE_B_NOTE = 'Dibuka setelah hasil SKD (1–7 Mar)';

// Periode SKD (CAT BKN). Dipakai untuk hitung mundur jika "Tanggal SKD-ku" belum diisi.
export const SKD_WINDOW = { start: '2027-02-02', end: '2027-02-21' };

// Nilai ambang batas SKD formasi umum. PERLU VERIFIKASI ke naskah KepmenPANRB 674/2026
// (angka dikutip media: CNBC Indonesia, Bisnis, Industry.co.id; naskah resmi belum bisa diakses).
export const PASSING = { twk: 65, tiu: 80, tkp: 166 };
export const MAX = { twk: 150, tiu: 175, tkp: 225, total: 550 };

export const STORAGE_KEY = 'cpns-tracker:v1';

// Sinkron Supabase. Kunci publishable memang publik (aman di sisi klien): tabel terkunci, akses hanya lewat
// RPC get_progress/put_progress yang meminta kode sinkron rahasia per pengguna (lihat supabase/schema.sql).
export const SYNC = {
  url: 'https://aqfbkcmyugsyevdraqhq.supabase.co',
  key: 'sb_publishable_MqhGtsGRj0UmR--KLYBbuw_IKsCkOb_',
};
