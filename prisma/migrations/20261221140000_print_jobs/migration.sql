-- Antrean cetak struk: HP/browser buat job, agent PC1 polling & cetak via USB.
CREATE TABLE "print_jobs" (
    "id" TEXT NOT NULL,
    "transaksi_id" TEXT,
    "nomor" TEXT NOT NULL,
    "cabang_id" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "printer_name" TEXT,
    "printed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "print_jobs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "print_jobs_status_created_at_idx" ON "print_jobs"("status", "created_at");
