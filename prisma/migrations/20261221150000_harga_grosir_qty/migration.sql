-- Harga grosir bertingkat berdasarkan kuantitas (fitur H1 Normal / H1 Grosir)
-- Kolom baru di produk_satuan:
--   harga_grosir  : harga H1 Grosir (per satuan ini) saat qty >= min_qty_grosir
--   min_qty_grosir: batas kuantitas minimum (di satuan dasar / konversi total)
--                   untuk mendapat harga grosir. NULL / 0 = fitur nonaktif
--                   (selalu pakai harga1 Normal). Data lama otomatis nonaktif.
ALTER TABLE produk_satuan ADD COLUMN IF NOT EXISTS harga_grosir DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE produk_satuan ADD COLUMN IF NOT EXISTS min_qty_grosir DECIMAL(14,3) NOT NULL DEFAULT 0;
