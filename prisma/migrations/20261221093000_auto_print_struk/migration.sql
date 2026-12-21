-- Cetak otomatis resi setelah transaksi berhasil (PengaturanToko.autoPrintStruk)
-- Default FALSE: perilaku lama (kasir tekan tombol cetak) dipertahankan.
ALTER TABLE "pengaturan_toko" ADD COLUMN IF NOT EXISTS "auto_print_struk" BOOLEAN NOT NULL DEFAULT FALSE;
