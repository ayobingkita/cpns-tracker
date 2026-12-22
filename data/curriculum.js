// Kurikulum: template sesi per fase. Tanggal TIDAK ada di sini; dihitung di js/schedule.js.
// Id sesi dan id item (id sesi + "." + nomor urut item) menjadi kunci progres, jangan diubah
// setelah dipakai. Teks boleh diubah bebas.
//
// kind: 'study' (materi) | 'tryout' (ada input skor) | 'review' (review/logistik)
// Catatan "perlu verifikasi": materi verbal (penalaran induktif menggantikan analogi) dan
// rincian numerik belum terkonfirmasi ke kisi-kisi resmi KepmenPANRB 674/2026.

const REVIEW = 'Review jawaban yang salah';
const NOTE = 'Catat jebakan atau rumus';
const REVIEW_SUBTES = 'Review per subtes';

/** Item yang punya tombol catatan. */
export const needsNote = (text) => /catat/i.test(text) || text === REVIEW || text === REVIEW_SUBTES;

function study(id, title, topic, soal, menit) {
  return {
    id, kind: 'study', title,
    items: [
      `Baca ringkasan: ${topic}`,
      `Kerjakan ${soal} soal bertimer (${menit} menit)`,
      REVIEW,
      NOTE,
    ],
  };
}

function tryout(id, title, extra) {
  return {
    id, kind: 'tryout', title,
    items: [
      'Kerjakan 110 soal dalam 100 menit',
      'Input skor TWK, TIU, dan TKP',
      REVIEW_SUBTES,
      extra || 'Catat 3 kesalahan utama',
    ],
  };
}

function custom(id, title, items, kind = 'review') {
  return { id, kind, title, items };
}

// Fase A: SKD, 6 minggu x 3 sesi = 18 sesi.
export const PHASE_A = [
  tryout('A01', 'Try out diagnostik', 'Catat subtes terlemah'),
  study('A02', 'TWK: empat konsensus kebangsaan', 'Pancasila, UUD 1945, NKRI, Bhinneka Tunggal Ika', 20, 20),
  study('A03', 'TIU Numerik I', 'berhitung, pecahan, persen, perbandingan, soal cerita', 20, 25),
  study('A04', 'TKP I: Pelayanan Publik dan Profesionalisme', 'Pelayanan Publik dan Profesionalisme', 25, 20),
  study('A05', 'TIU Verbal', 'silogisme, penalaran analitis, penalaran induktif', 20, 20),
  study('A06', 'TWK: Nasionalisme, Integritas, Bela Negara', 'Nasionalisme, Integritas, Bela Negara', 20, 20),
  study('A07', 'TIU Numerik II', 'deret angka dan perbandingan kuantitatif', 20, 25),
  study('A08', 'TIU Figural', 'serial, analogi, penalaran matriks', 20, 20),
  study('A09', 'TKP II: Jejaring, Sosial Budaya, Anti Radikalisme, TIK',
    'Jejaring Kerja, Sosial Budaya, Anti Radikalisme, Adaptasi TIK', 30, 25),
  study('A10', 'TWK: Bahasa Indonesia dan latihan campuran', 'Bahasa Indonesia', 30, 25),
  study('A11', 'TIU campuran bertimer', 'ringkasan rumus TIU', 35, 35),
  tryout('A12', 'Try out 2'),
  custom('A13', 'Perbaikan subtes terlemah I + TKP campuran', [
    'Pilih subtes/topik terlemah dari skor try out',
    'Kerjakan 25 soal topik terlemah (25 menit)',
    'Kerjakan 15 soal TKP campuran (15 menit)',
    REVIEW,
  ], 'study'),
  custom('A14', 'Perbaikan subtes terlemah II + TKP campuran', [
    'Pilih topik terlemah berikutnya',
    'Kerjakan 25 soal topik tersebut (25 menit)',
    'Kerjakan 15 soal TKP campuran (15 menit)',
    REVIEW,
  ], 'study'),
  tryout('A15', 'Try out 3'),
  tryout('A16', 'Try out 4: simulasi penuh', 'Tentukan urutan subtes dan batas waktu per subtes'),
  custom('A17', 'Review kesalahan berulang + hafalan TWK', [
    'Buka catatan kesalahan dari try out 1–4',
    'Latih ulang topik yang sering salah',
    'Baca ringkasan hafalan TWK',
    NOTE,
  ]),
  custom('A18', 'Review ringan TKP + persiapan hari H', [
    'Review ringan pola jawaban TKP',
    'Siapkan kartu ujian dan dokumen',
    'Cek lokasi dan rute ke tempat tes',
    'Siapkan perlengkapan dan istirahat cukup',
  ]),
];

// Fase A2: buffer SKD, 3 minggu x 3 sesi. Sesi bertanggal >= "Tanggal SKD-ku" disembunyikan.
export const PHASE_A2 = [
  custom('X01', 'Review TWK', ['Kerjakan 30 soal TWK (30 menit)', REVIEW, 'Ulangi topik yang masih lemah'], 'study'),
  custom('X02', 'Review TIU', ['Kerjakan 35 soal TIU (35 menit)', REVIEW, NOTE], 'study'),
  tryout('X03', 'Try out 5'),
  custom('X04', 'Review TKP', ['Kerjakan 45 soal TKP (40 menit)', REVIEW, 'Catat pola jawaban bernilai tinggi'], 'study'),
  custom('X05', 'Perbaikan topik terlemah', ['Pilih topik terlemah dari try out 5', 'Kerjakan 30 soal topik tersebut', REVIEW], 'study'),
  tryout('X06', 'Try out 6'),
  custom('X07', 'Hafalan TWK', ['Baca ringkasan hafalan TWK', 'Kerjakan 20 soal TWK (20 menit)', REVIEW]),
  custom('X08', 'TIU campuran', ['Kerjakan 35 soal TIU bertimer (35 menit)', REVIEW, NOTE], 'study'),
  custom('X09', 'Review ringan + logistik hari H', [
    'Review ringan catatan jebakan dan rumus',
    'Cek kartu ujian, jadwal, dan lokasi',
    'Siapkan dokumen dan perlengkapan',
  ]),
];

// Fase B: SKB. Slot materi teknis diisi topik milik pengguna (lihat schedule.js).
export const B_FIRST = custom('B01', 'Kisi-kisi SKB dan bentuk tes', [
  'Kumpulkan kisi-kisi SKB dari pengumuman instansi',
  'Tentukan bentuk tes (CAT SKB dan/atau tes tambahan)',
  'Isi daftar topik SKB di bagian Fase B',
]);

/** Slot materi teknis (6 sesi) yang diisi topik milik pengguna. */
export const B_TOPIC_SLOTS = ['B02', 'B03', 'B04', 'B05', 'B06', 'B07'];

export const B_GENERIC_ITEMS = [
  'Pelajari materi teknis jabatan',
  'Kerjakan soal latihan',
  REVIEW,
  'Catat poin penting',
];

export const B_AFTER = [
  custom('B08', 'Latihan soal SKB bertimer', [
    'Kerjakan soal SKB bertimer sesuai format tes',
    REVIEW,
    'Catat topik yang masih lemah',
  ], 'study'),
  custom('B09', 'Persiapan tes tambahan', [
    'Cek bentuk tes tambahan (wawancara, psikotes, praktik kerja, kesamaptaan)',
    'Siapkan latihan sesuai bentuk tes',
    'Lakukan simulasi singkat',
  ]),
];

export const B_LAST = custom('B10', 'Review ringan + logistik hari H', [
  'Review ringan catatan SKB',
  'Siapkan kartu ujian dan dokumen',
  'Cek lokasi dan jam tes',
]);
