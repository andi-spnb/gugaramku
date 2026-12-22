-- Tambah kolom pengaturan struk: font & skala teks (ada di schema.prisma sejak awal
-- tapi tidak ter-catat di migration manapun, menyebabkan P2022 saat query settings).
ALTER TABLE "pengaturan_toko" ADD COLUMN IF NOT EXISTS "receipt_font" TEXT NOT NULL DEFAULT 'monospace';
ALTER TABLE "pengaturan_toko" ADD COLUMN IF NOT EXISTS "receipt_text_scale" DECIMAL(3,2) NOT NULL DEFAULT 1.0;
