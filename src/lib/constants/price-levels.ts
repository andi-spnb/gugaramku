/**
 * Konfigurasi tingkatan harga GuGaramKu
 */

export interface PriceLevelConfig {
  tingkat: number;
  key: string;
  namaDefault: string;
  warna: string;
  shortcut: string;
  deskripsi: string;
}

/** Batas maksimal tingkatan harga (kolom harga1..harga4 + hargaTingkat JSON). */
export const MAX_PRICE_LEVEL = 10;

/** Warna default untuk tingkat baru (5+). */
export const DEFAULT_LEVEL_COLORS = [
  '#3498db', // 1 biru
  '#27ae60', // 2 hijau
  '#f39c12', // 3 oranye
  '#9b59b6', // 4 ungu
  '#e74c3c', // 5 merah
  '#1abc9c', // 6 teal
  '#e67e22', // 7 jingga
  '#34495e', // 8 abu gelap
  '#16a085', // 9 hijau tua
  '#c0392b', // 10 merah tua
];

/**
 * Konfigurasi tingkatan harga GuGaramKu
 */

export const PRICE_LEVELS: PriceLevelConfig[] = [
  {
    tingkat: 1,
    key: 'harga1',
    namaDefault: 'Eceran',
    warna: '#3498db',
    shortcut: 'F1',
    deskripsi: 'Harga untuk pembeli umum/satuan',
  },
  {
    tingkat: 2,
    key: 'harga2',
    namaDefault: 'Grosir',
    warna: '#27ae60',
    shortcut: 'F2',
    deskripsi: 'Harga untuk pembeli banyak',
  },
  {
    tingkat: 3,
    key: 'harga3',
    namaDefault: 'Reseller',
    warna: '#f39c12',
    shortcut: 'F3',
    deskripsi: 'Harga untuk toko/penjual lain',
  },
  {
    tingkat: 4,
    key: 'harga4',
    namaDefault: 'Distributor',
    warna: '#9b59b6',
    shortcut: 'F4',
    deskripsi: 'Harga untuk agen besar',
  },
];

/**
 * Mendapatkan konfigurasi tingkat harga berdasarkan tingkat
 */
export function getPriceLevelConfig(tingkat: number): PriceLevelConfig | undefined {
  return PRICE_LEVELS.find((level) => level.tingkat === tingkat);
}

/** Konfigurasi untuk tingkat 5+ yang tidak ada di PRICE_LEVELS statis. */
export function getDynamicLevelConfig(tingkat: number): PriceLevelConfig {
  const staticConfig = getPriceLevelConfig(tingkat);
  if (staticConfig) return staticConfig;
  return {
    tingkat,
    key: `harga${tingkat}`,
    namaDefault: `Tingkat ${tingkat}`,
    warna: DEFAULT_LEVEL_COLORS[tingkat - 1] || '#6b7280',
    shortcut: `F${tingkat}`,
    deskripsi: `Tingkatan harga ${tingkat}`,
  };
}

/**
 * Mendapatkan warna tingkat harga
 */
export function getPriceLevelColor(tingkat: number): string {
  const config = getPriceLevelConfig(tingkat);
  return config?.warna || '#6b7280';
}

/**
 * Mendapatkan nama default tingkat harga
 */
export function getPriceLevelName(tingkat: number): string {
  const config = getPriceLevelConfig(tingkat);
  return config?.namaDefault || `Harga ${tingkat}`;
}

/**
 * Mendapatkan key harga berdasarkan tingkat (harga1, harga2, dst)
 */
export function getPriceLevelKey(tingkat: number): string {
  const config = getPriceLevelConfig(tingkat);
  return config?.key || `harga${tingkat}`;
}

/**
 * CSS class untuk tingkat harga
 */
export function getPriceLevelClass(tingkat: number, isActive: boolean = false): string {
  if (!isActive) {
    return 'price-level-inactive';
  }
  
  switch (tingkat) {
    case 1:
      return 'price-level-h1';
    case 2:
      return 'price-level-h2';
    case 3:
      return 'price-level-h3';
    case 4:
      return 'price-level-h4';
    default:
      return 'price-level-inactive';
  }
}

/**
 * Mendapatkan harga dari objek produk satuan berdasarkan tingkat.
 * Tingkat 1-4 memakai kolom reguler harga1..harga4; tingkat 5+ memakai
 * kolom JSON `hargaTingkat` ({"5": 25000}) yang di-fallback berantai ke
 * tingkat sebelumnya bila kosong (pola yang sama dengan harga1..harga4).
 */
export function getPriceByLevel(
  produkSatuan: {
    harga1: number;
    harga2: number;
    harga3: number;
    harga4: number;
    /** JSON string tingkat 5+: {"5": angka, "6": angka, ...} */
    hargaTingkat?: string | null;
  },
  tingkat: number
): number {
  switch (tingkat) {
    case 1:
      return produkSatuan.harga1;
    case 2:
      return produkSatuan.harga2;
    case 3:
      return produkSatuan.harga3;
    case 4:
      return produkSatuan.harga4;
    default: {
      if (tingkat < 5) return produkSatuan.harga1;
      // Tingkat 5+: baca dari JSON, fallback ke tingkat lebih rendah.
      let parsed: Record<string, number> = {};
      try {
        parsed = produkSatuan.hargaTingkat ? JSON.parse(produkSatuan.hargaTingkat) : {};
      } catch {
        parsed = {};
      }
      for (let t = tingkat; t >= 1; t--) {
        const v = Number(parsed[String(t)]);
        if (Number.isFinite(v) && v > 0) return v;
      }
      // Belum ada sama sekali di JSON: fallback ke harga4/harga3/harga2/harga1
      return (
        produkSatuan.harga4 ||
        produkSatuan.harga3 ||
        produkSatuan.harga2 ||
        produkSatuan.harga1
      );
    }
  }
}

/** Simpan harga satu tingkat ke dalam string JSON hargaTingkat (tingkat 5+). */
export function setHargaTingkat(
  existing: string | null | undefined,
  tingkat: number,
  value: number
): string {
  let parsed: Record<string, number> = {};
  try {
    parsed = existing ? JSON.parse(existing) : {};
  } catch {
    parsed = {};
  }
  if (value > 0) {
    parsed[String(tingkat)] = value;
  } else {
    delete parsed[String(tingkat)];
  }
  return JSON.stringify(parsed);
}

/**
 * Harga H2 (Grosir) untuk satu satuan produk berdasarkan kuantitas pembelian.
 *
 * Tingkatan H2:
 * - H2 Normal : harga2 (berlaku saat qty < minQtyGrosir, atau grosir nonaktif)
 * - H2 Grosir : hargaGrosir (berlaku saat qty >= minQtyGrosir, fallback harga2
 *               bila grosir belum diisi)
 *
 * `qtyDasar` adalah kuantitas dalam SATUAN DASAR (hasil konversi), jadi
 * pembelian 1 pack (konversi 6) dihitung 6, bukan 1.
 *
 * Tingkat harga lain (H1/H3/H4/5+) TIDAK terpengaruh fitur ini.
 */
export function getH2Price(
  produkSatuan: {
    harga2: number;
    /** Harga H2 Grosir; 0 = belum diisi -> fallback harga2 */
    hargaGrosir?: number | null;
    /** Batas qty (satuan dasar) untuk grosir; 0/undefined = nonaktif */
    minQtyGrosir?: number | null;
  },
  qtyDasar: number
): number {
  const normal = Number(produkSatuan.harga2) || 0;
  const grosir = Number(produkSatuan.hargaGrosir) || 0;
  const minQty = Number(produkSatuan.minQtyGrosir) || 0;

  // Grosir nonaktif atau belum diisi: selalu harga Normal.
  if (minQty <= 0 || grosir <= 0) return normal;

  // Qty belum mencapai batas: harga Normal.
  if (!(qtyDasar >= minQty)) return normal;

  // Harga grosir tidak masuk akal (lebih tinggi dari normal): pakai normal
  // supaya pelanggan tidak kena harga "grosir" yang lebih mahal.
  if (grosir >= normal) return normal;

  return grosir;
}
