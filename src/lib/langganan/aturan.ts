/**
 * Aturan masa aktif langganan. Murni (tanpa DB) supaya bisa dipakai server dan
 * halaman owner. Semua tanggal berupa "YYYY-MM-DD" menurut jam toko.
 */
export const HARI_TENGGANG = 7;
export const ZONA_TOKO = 'Asia/Makassar';
/** Pengingat muncul lagi pada setiap tahap ini walau tahap sebelumnya ditutup. */
const TAHAP_PENGINGAT = [1, 3, 7] as const;

export type StatusLangganan = 'BEBAS' | 'AKTIF' | 'TENGGANG' | 'BERHENTI';

export interface KeadaanLangganan {
  status: StatusLangganan;
  aktifSampai: string | null;
  /** Hari tersisa; 0 = hari terakhir, negatif = sudah lewat. */
  sisaHari: number | null;
  /** Hari terakhir kasir masih bisa membuat transaksi. */
  jualanSampai: string | null;
  /** 7, 3, atau 1 sebelum jatuh tempo; 0 = sudah lewat; null = belum perlu. */
  tahap: number | null;
}

const HARI_MS = 86_400_000;
const keMs = (tanggal: string) => Date.parse(`${tanggal}T00:00:00Z`);

export function tanggalToko(saat: Date): string {
  // en-CA menghasilkan format YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_TOKO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(saat);
}

export function keadaanLangganan(aktifSampai: string | null, kini = new Date()): KeadaanLangganan {
  if (!aktifSampai) {
    return { status: 'BEBAS', aktifSampai: null, sisaHari: null, jualanSampai: null, tahap: null };
  }
  const sisaHari = Math.round((keMs(aktifSampai) - keMs(tanggalToko(kini))) / HARI_MS);
  return {
    status: sisaHari >= 0 ? 'AKTIF' : sisaHari >= -HARI_TENGGANG ? 'TENGGANG' : 'BERHENTI',
    aktifSampai,
    sisaHari,
    jualanSampai: new Date(keMs(aktifSampai) + HARI_TENGGANG * HARI_MS).toISOString().slice(0, 10),
    tahap: sisaHari < 0 ? 0 : (TAHAP_PENGINGAT.find((t) => sisaHari <= t) ?? null),
  };
}

/** Awal periode satu tahun yang berakhir pada tanggal ini, untuk faktur. */
export function awalPeriode(sampai: string): string {
  return `${Number(sampai.slice(0, 4)) - 1}${sampai.slice(4).replace('-02-29', '-02-28')}`;
}

/**
 * Masa aktif setelah membayar satu tahun. Sisa masa aktif tidak hangus dan masa
 * tenggang ikut terhitung; kalau sudah berhenti (atau baru mulai), dihitung dari
 * hari ini supaya owner tidak membayar hari yang tidak bisa dipakai.
 */
export function perpanjangSetahun(aktifSampai: string | null, kini = new Date()): string {
  const { status } = keadaanLangganan(aktifSampai, kini);
  const awal = aktifSampai && status !== 'BERHENTI' ? aktifSampai : tanggalToko(kini);
  const [tahun, bulan, hari] = awal.split('-').map(Number);
  // 29 Februari + 1 tahun = 28 Februari
  const hariTerakhir = new Date(Date.UTC(tahun + 1, bulan, 0)).getUTCDate();
  return `${tahun + 1}-${String(bulan).padStart(2, '0')}-${String(Math.min(hari, hariTerakhir)).padStart(2, '0')}`;
}
