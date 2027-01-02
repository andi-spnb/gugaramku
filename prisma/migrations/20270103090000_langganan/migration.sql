-- Langganan aplikasi: hanya menambah dua tabel baru, tabel lama tidak disentuh.
CREATE TABLE "langganan" (
    "id" TEXT NOT NULL DEFAULT 'utama',
    "aktif_sampai" TEXT,
    "harga_tahunan" INTEGER NOT NULL DEFAULT 600000,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "langganan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "tagihan_langganan" (
    "id" TEXT NOT NULL,
    "nomor" TEXT NOT NULL,
    "jumlah" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'MENUNGGU',
    "payment_id" TEXT,
    "tautan" TEXT,
    "kedaluwarsa" TIMESTAMP(3),
    "dibayar_pada" TIMESTAMP(3),
    "aktif_sebelum" TEXT,
    "aktif_sampai" TEXT,
    "catatan" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tagihan_langganan_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "tagihan_langganan_nomor_key" ON "tagihan_langganan"("nomor");
CREATE INDEX "tagihan_langganan_created_at_idx" ON "tagihan_langganan"("created_at");
