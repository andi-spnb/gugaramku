import prisma from '@/lib/db/prisma';

/**
 * Agregat retur untuk satu rentang tanggal (per tanggal retur, bukan tanggal
 * transaksi asal). Semua laporan laba/penjualan/terlaris harus mengurangi
 * angkanya dengan hasil helper ini supaya angka laporan = bersih retur.
 *
 * Sumber data: retur → retur_detail → detail_transaksi (snapshot laba &
 * subtotal per item transaksi asal; refund proporsional sudah tersimpan di
 * retur_detail.nilai_refund pada saat retur dibuat).
 */

export interface ReturAggregates {
  /** Total nilai refund semua retur dalam periode (mengurangi penjualan). */
  totalRefund: number;
  /** Total laba yang dibatalkan retur (laba item x proporsi jumlah retur). */
  totalLaba: number;
  /** Total qty (satuan dasar) yang dibatalkan retur (mengurangi total item). */
  totalQty: number;
  /** Pecahan per tanggal (YYYY-MM-DD) untuk mengoreksi chart harian. */
  perTanggal: Map<string, { refund: number; laba: number; qty: number; transaksi: Set<string> }>;
  /** Refund per metode refund (TUNAI, TUKAR_BARANG) untuk koreksi metode bayar. */
  perMetodeRefund: Record<string, { refund: number; count: number }>;
}

export async function getReturAggregates(
  cabangId: string,
  dateStart: Date,
  dateEnd: Date
): Promise<ReturAggregates> {
  const rows = await prisma.returDetail.findMany({
    where: {
      retur: {
        cabangId,
        tanggal: {
          gte: dateStart,
          lte: dateEnd,
        },
      },
    },
    select: {
      jumlah: true,
      nilaiRefund: true,
      retur: {
        select: { tanggal: true, transaksiAsalId: true, transaksiAsal: { select: { metodeBayar: true } } },
      },
      detailTransaksi: {
        select: { laba: true, jumlah: true, konversi: true },
      },
    },
  });

  const agg: ReturAggregates = {
    totalRefund: 0,
    totalLaba: 0,
    totalQty: 0,
    perTanggal: new Map(),
    perMetodeRefund: {},
  };

  for (const row of rows) {
    const refund = Number(row.nilaiRefund);
    const jumlahRetur = Number(row.jumlah);
    const jumlahAsli = Number(row.detailTransaksi.jumlah) || 1;
    const labaItem = Number(row.detailTransaksi.laba);
    // Laba dibatalkan proporsional jumlah retur terhadap jumlah beli asli
    // (jumlah asli >= jumlah retur dijaga validasi retur kumulatif).
    const labaBatal = labaItem * (jumlahRetur / jumlahAsli);
    const qtyDasar = jumlahRetur * (Number(row.detailTransaksi.konversi) || 1);

    agg.totalRefund += refund;
    agg.totalLaba += labaBatal;
    agg.totalQty += qtyDasar;

    const dateKey = row.retur.tanggal.toISOString().split('T')[0];
    let day = agg.perTanggal.get(dateKey);
    if (!day) {
      day = { refund: 0, laba: 0, qty: 0, transaksi: new Set<string>() };
      agg.perTanggal.set(dateKey, day);
    }
    day.refund += refund;
    day.laba += labaBatal;
    day.qty += qtyDasar;
    day.transaksi.add(row.retur.transaksiAsalId);

    const metode = row.retur.transaksiAsal?.metodeBayar || 'TUNAI';
    if (!agg.perMetodeRefund[metode]) {
      agg.perMetodeRefund[metode] = { refund: 0, count: 0 };
    }
    agg.perMetodeRefund[metode].refund += refund;
    agg.perMetodeRefund[metode].count += 1;
  }

  return agg;
}
