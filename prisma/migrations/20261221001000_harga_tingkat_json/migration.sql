-- Tingkatan harga fleksibel: kolom JSON untuk tingkat 5+
-- Tingkat 1-4 tetap memakai kolom reguler harga_1..harga_4.
-- Tingkat 5+ (ditambah owner lewat Pengaturan) disimpan di sini:
--   {"5": 25000, "6": 24000}
ALTER TABLE produk_satuan ADD COLUMN IF NOT EXISTS harga_tingkat TEXT;
