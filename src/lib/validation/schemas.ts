import { z } from 'zod';

// ===========================================
// HELPERS
// ===========================================

/** ID non-kosong (cuid/uuid) */
const id = z.string().min(1, 'ID tidak valid');

/** String opsional yang bisa null/empty */
const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullish();

const positiveNumber = z
  .number({ error: 'Harus berupa angka' })
  .positive('Harus lebih dari 0');

const nonNegativeNumber = z
  .number({ error: 'Harus berupa angka' })
  .min(0, 'Tidak boleh negatif');

// ===========================================
// USERS
// ===========================================

export const createUserSchema = z.object({
  nama: z.string().min(1, 'Nama harus diisi').max(100),
  email: z.string().email('Email tidak valid').max(255),
  password: z.string().min(6, 'Password minimal 6 karakter').max(100),
  pin: z
    .string()
    .regex(/^\d{4,6}$/, 'PIN harus 4-6 digit angka')
    .nullish()
    .transform((v) => (v === '' ? null : v)),
  role: z.enum(['OWNER', 'ADMIN_CABANG', 'KASIR']),
  cabangId: id.nullish(),
});

export const updateUserSchema = z.object({
  nama: z.string().min(1).max(100).optional(),
  email: z.string().email('Email tidak valid').max(255).optional(),
  role: z.enum(['OWNER', 'ADMIN_CABANG', 'KASIR']).optional(),
  pin: z
    .string()
    .regex(/^\d{4,6}$/, 'PIN harus 4-6 digit angka')
    .nullish()
    .transform((v) => (v === '' ? null : v)),
  cabangId: id.nullish(),
  isActive: z.boolean().optional(),
});

export const resetPasswordSchema = z.object({
  newPassword: z.string().min(6, 'Password minimal 6 karakter').max(100),
  pin: z
    .string()
    .regex(/^\d{4,6}$/, 'PIN harus 4-6 digit angka')
    .nullish()
    .transform((v) => (v === '' ? null : v)),
});

export const updateProfileSchema = z.object({
  nama: z.string().min(1, 'Nama harus diisi').max(100),
  email: z.string().email('Email tidak valid').max(255),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(6, 'Password baru minimal 6 karakter').max(100).optional(),
  pin: z
    .union([
      z.literal(''),
      z.string().regex(/^\d{4,6}$/, 'PIN harus 4-6 digit angka'),
    ])
    .nullish()
    .transform((v) => (v === '' ? null : v)),
});

// ===========================================
// BRANCHES (CABANG)
// ===========================================

export const createBranchSchema = z.object({
  kode: z.string().min(1, 'Kode cabang harus diisi').max(20),
  nama: z.string().min(1, 'Nama cabang harus diisi').max(100),
  alamat: optionalText(255),
  telepon: optionalText(20),
  isActive: z.boolean().optional(),
});

export const updateBranchSchema = createBranchSchema.partial();

// ===========================================
// CATEGORIES
// ===========================================

export const createCategorySchema = z.object({
  nama: z.string().min(1, 'Nama kategori harus diisi').max(100),
  deskripsi: optionalText(255),
  urutan: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

export const updateCategorySchema = createCategorySchema.partial();

export const reorderCategoriesSchema = z.object({
  orders: z
    .array(
      z.object({
        id,
        urutan: z.number().int().min(0),
      })
    )
    .min(1, 'Minimal 1 item diperlukan'),
});

// ===========================================
// CUSTOMERS (PELANGGAN)
// ===========================================

export const createCustomerSchema = z.object({
  nama: z.string().min(1, 'Nama pelanggan harus diisi').max(100),
  telepon: optionalText(20),
  alamat: optionalText(255),
  kategori: z.enum(['RETAIL', 'RESELLER', 'DISTRIBUTOR']).optional(),
  maxHutang: nonNegativeNumber.optional(),
  catatan: optionalText(500),
  isActive: z.boolean().optional(),
});

export const updateCustomerSchema = createCustomerSchema.partial();

// ===========================================
// PRODUCTS
// ===========================================

const produkSatuanSchema = z.object({
  namaSatuan: z.string().min(1, 'Nama satuan harus diisi').max(30),
  konversi: z.number({ error: 'Konversi harus berupa angka' }).min(
    1,
    'Konversi minimal 1'
  ),
  // Harga modal khusus satuan ini (biaya beli per satuan tsb, mis. pcs 34.800
  // vs pack 345.000). Opsional: bila tidak dikirim, server memakai rumus lama
  // (modal produk x konversi) agar payload lama tetap jalan.
  hargaModal: nonNegativeNumber.optional(),
  // Harga eceran wajib > 0: satuan berharga 0 membuat transaksi tercatat Rp 0
  // (pernah terjadi pada data lama dengan satuan "kg" tanpa harga).
  harga1: z
    .number({ error: 'Harga eceran harus berupa angka' })
    .min(1, 'Harga eceran satuan harus lebih dari 0'),
  // H2 Grosir: harga khusus pembelian >= minQtyGrosir (satuan dasar).
  // 0 = fitur nonaktif (fallback harga2). Opsional agar payload lama tetap jalan.
  hargaGrosir: nonNegativeNumber.optional(),
  minQtyGrosir: nonNegativeNumber.optional(),
  harga2: nonNegativeNumber.optional(),
  harga3: nonNegativeNumber.optional(),
  harga4: nonNegativeNumber.optional(),
  // Tingkat harga 5+ sebagai JSON string ({"5": 25000, "6": 24000}).
  // Strict schema membuang field di luar daftar ini, jadi wajib didaftarkan.
  hargaTingkat: optionalText(500).nullish(),
  isDefault: z.boolean().optional(),
  urutan: z.number().int().min(0).optional(),
});

const productBaseSchema = z.object({
  nama: z.string().min(1, 'Nama produk harus diisi').max(200),
  barcode: optionalText(100),
  kategoriId: id.nullish(),
  satuanDasar: z.string().min(1, 'Satuan dasar harus diisi').max(50),
  hargaModal: nonNegativeNumber.optional(),
  stokAwal: nonNegativeNumber.optional(),
  satuan: z.array(produkSatuanSchema).min(1, 'Minimal 1 satuan diperlukan'),
});

export const createProductSchema = productBaseSchema.superRefine((data, ctx) => {
    // Hanya satu satuan boleh default; kalau lebih, kasir bisa mendapat
    // satuan acak (mis. satuan tanpa harga) saat menambah barang.
    const defaults = data.satuan.filter((s) => s.isDefault).length;
    if (defaults > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Hanya satu satuan yang boleh ditandai default',
        path: ['satuan'],
      });
    }
  });

export const updateProductSchema = productBaseSchema.partial();

// ===========================================
// STOCK ADJUSTMENT
// ===========================================

export const stockAdjustmentSchema = z.object({
  produkId: id,
  jumlah: positiveNumber,
  tipe: z.enum(['ADJUSTMENT_PLUS', 'ADJUSTMENT_MINUS', 'OPNAME', 'RUSAK', 'EXPIRED'], {
    error: 'Tipe adjustment tidak valid',
  }),
  keterangan: optionalText(500),
});

/** Opname massal: hitung fisik banyak produk sekaligus. */
export const stockOpnameBulkSchema = z.object({
  items: z
    .array(
      z.object({
        produkId: id,
        jumlahFisik: nonNegativeNumber,
      })
    )
    .min(1, 'Tidak ada produk yang dihitung')
    .max(500, 'Maksimal 500 produk per sekali simpan'),
  keterangan: optionalText(500),
});

// ===========================================
// KAS (IN/OUT)
// ===========================================

export const kasMutationSchema = z.object({
  kategori: z.string().min(1, 'Kategori harus diisi').max(50),
  nominal: positiveNumber,
  keterangan: optionalText(500),
});

// ===========================================
// DEBTS
// ===========================================

export const debtPaySchema = z.object({
  jumlah: positiveNumber,
  metode: z.enum(['TUNAI', 'QRIS', 'TRANSFER']).default('TUNAI'),
  catatan: optionalText(500),
});

// ===========================================
// RETUR
// ===========================================

export const createReturSchema = z.object({
  transaksiId: id,
  metodeRefund: z.enum(['TUNAI', 'TUKAR_BARANG'], {
    error: 'Metode refund tidak valid',
  }),
  alasan: z.enum(['RUSAK', 'SALAH', 'EXPIRED', 'LAINNYA'], {
    error: 'Alasan retur tidak valid',
  }),
  catatan: optionalText(500),
  items: z
    .array(
      z.object({
        detailTransaksiId: id,
        jumlah: z
          .number({ error: 'Jumlah harus berupa angka' })
          .int('Jumlah harus bilangan bulat')
          .positive('Jumlah harus lebih dari 0'),
      })
    )
    .min(1, 'Minimal 1 item retur diperlukan'),
});

// ===========================================
// TRANSACTIONS
// ===========================================

const transactionItemSchema = z
  .object({
    // Quick sale tidak punya produk/produkSatuan, jadi null harus diterima (bukan hanya undefined)
    produkId: id.nullable().optional(),
    produkSatuanId: id.nullable().optional(),
    namaBarang: z.string().min(1, 'Nama barang harus diisi').max(200),
    barcode: optionalText(100),
    jumlah: positiveNumber,
    satuan: z.string().min(1).max(50),
    konversi: z
      .number({ error: 'Konversi harus berupa angka' })
      .min(1, 'Konversi minimal 1'),
    hargaModal: nonNegativeNumber,
    // Modal per satuan jual (dari kolom modal satuan). Opsional: transaksi
    // lama / client lama tidak mengirim -> server fallback ke rumus lama
    // hargaModal x konversi.
    hargaModalSatuan: nonNegativeNumber.optional(),
    hargaJual: nonNegativeNumber,
    diskon: nonNegativeNumber,
    // Tingkat harga per item (1-10). Transaksi lama tanpa field ini tetap lolos
    // dan memakai tingkat harga header sebagai fallback di server/UI.
    tingkatHarga: z
      .number({ error: 'Tingkat harga harus berupa angka' })
      .int()
      .min(1, 'Tingkat harga 1-10')
      .max(10, 'Tingkat harga 1-10')
      .optional(),
    isQuickSale: z.boolean(),
  })
  .superRefine((item, ctx) => {
    // Anti-fraud: quick sale tidak boleh membawa produk terdaftar — kalau tidak,
    // item produk asli bisa "dijual" dengan harga bebas tanpa potong stok.
    if (item.isQuickSale && (item.produkId || item.produkSatuanId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Quick sale tidak boleh memiliki produk terdaftar',
        path: ['produkId'],
      });
    }
    // Barang terdaftar wajib punya satuan: harga & stok selalu diambil dari DB.
    if (!item.isQuickSale && !item.produkSatuanId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Satuan produk wajib untuk barang terdaftar',
        path: ['produkSatuanId'],
      });
    }
  });

export const createTransactionSchema = z.object({
  pelangganId: id.nullish(),
  // Idempotency key dari client (UUID) untuk retry offline: server menolak
  // membuat transaksi kedua dengan clientRef yang sama.
  clientRef: optionalText(64),
  tingkatHarga: z
    .number({ error: 'Tingkat harga harus berupa angka' })
    .int()
    .min(1, 'Tingkat harga 1-10')
    .max(10, 'Tingkat harga 1-10'),
  metodeBayar: z.enum(['TUNAI', 'QRIS', 'TRANSFER', 'HUTANG', 'SPLIT'], {
    error: 'Metode pembayaran tidak valid',
  }),
  jumlahBayar: nonNegativeNumber,
  catatan: optionalText(500),
  diskonTotal: nonNegativeNumber,
  items: z
    .array(transactionItemSchema)
    .min(1, 'Minimal 1 item diperlukan')
    .max(200, 'Maksimal 200 item per transaksi'),
});

export const holdTransactionSchema = z.object({
  tingkatHarga: z
    .number({ error: 'Tingkat harga harus berupa angka' })
    .int()
    .min(1, 'Tingkat harga 1-10')
    .max(10, 'Tingkat harga 1-10'),
  catatan: optionalText(500),
  diskonTotal: nonNegativeNumber,
  items: z
    .array(transactionItemSchema)
    .min(1, 'Minimal 1 item diperlukan')
    .max(200, 'Maksimal 200 item per transaksi'),
});

// ===========================================
// SETTINGS (PENGATURAN TOKO)
// ===========================================

const rekeningBankSchema = z.array(
  z.object({
    id: z.string().max(100).optional(),
    // Nama field mengikuti yang disimpan UI pengaturan: bank / noRekening / atasNama.
    // namaBank & nomorRekening dipertahankan untuk kompatibilitas data lama.
    bank: z.string().max(100).optional(),
    noRekening: z.string().max(100).optional(),
    namaBank: z.string().max(100).optional(),
    nomorRekening: z.string().max(100).optional(),
    atasNama: z.string().max(100).optional(),
  }).passthrough()
);

export const updateSettingsSchema = z.object({
  namaToko: z.string().min(1, 'Nama toko harus diisi').max(100),
  alamat: z.string().max(255).optional(),
  telepon: z.string().max(20).optional(),
  email: z.string().email('Email tidak valid').max(255).or(z.literal('')).optional(),
  logo: z.string().nullish(),
  footerStruk: z.string().max(500).optional(),
  printerSize: z.enum(['58mm', '80mm']).optional(),
  receiptFont: z.enum(['monospace', 'sans', 'serif']).optional(),
  receiptTextScale: z.number().min(0.75).max(2).optional(),
  autoPrintStruk: z.boolean().optional(),
  autoLogoutMenit: z
    .number({ error: 'Auto logout harus berupa angka' })
    .int()
    .min(1, 'Minimal 1 menit')
    .max(1440, 'Maksimal 1440 menit')
    .optional(),
  qrisImage: z.string().nullish(),
  rekeningBank: rekeningBankSchema.optional(),
});

// Antrean cetak struk ke PC bridge (Epson TM-U220 via USB).
export const createPrintJobSchema = z.object({
  transaksiId: id.nullish(),
  nomor: z.string().min(1, 'Nomor struk wajib diisi').max(64),
  payload: z.array(z.record(z.string(), z.unknown()))
    .min(1, 'Payload struk minimal 1 item')
    .max(400, 'Payload struk terlalu besar'),
});

export const updatePrintJobStatusSchema = z.object({
  status: z.enum(['PRINTING', 'DONE', 'FAILED']),
  error: z.string().max(1000).optional(),
  printerName: z.string().max(200).optional(),
});
