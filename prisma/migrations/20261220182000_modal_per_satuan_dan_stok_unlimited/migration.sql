-- Tambah harga modal per satuan (ProdukSatuan.hargaModal)
ALTER TABLE "produk_satuan" ADD COLUMN IF NOT EXISTS "harga_modal" DECIMAL(14,2) NOT NULL DEFAULT 0;

-- Stok tidak terbatas (Stok.stokTidakTerbatas): true = stok belum diinput owner,
-- kasir bisa jual bebas. Flag mati otomatis saat adjustment/opname pertama.
ALTER TABLE "stok" ADD COLUMN IF NOT EXISTS "stok_tidak_terbatas" BOOLEAN NOT NULL DEFAULT FALSE;

-- Backfill: satuan lama pakai rumus lama (modal produk x konversi).
UPDATE "produk_satuan" ps
SET "harga_modal" = GREATEST(p."harga_modal", 0) * ps."konversi"
FROM "produk" p
WHERE ps."produk_id" = p."id";
