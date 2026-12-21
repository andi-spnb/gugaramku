import { describe, it, expect, vi } from 'vitest';
import { getReturAggregates } from './report-retur';

// Mock prisma untuk unit test helper agregat retur
vi.mock('@/lib/db/prisma', () => ({
  default: {
    returDetail: {
      findMany: vi.fn(),
    },
  },
}));

import prisma from '@/lib/db/prisma';

describe('getReturAggregates', () => {
  it('menghitung refund, laba proporsional, dan qty dasar', async () => {
    vi.mocked(prisma.returDetail.findMany).mockResolvedValue([
      {
        jumlah: 2,
        nilaiRefund: 10000,
        retur: { tanggal: new Date('2026-12-20T13:00:00Z'), transaksiAsalId: 't1', transaksiAsal: { metodeBayar: 'TUNAI' } },
        detailTransaksi: { laba: 3000, jumlah: 4, konversi: 1 },
      },
      {
        jumlah: 1,
        nilaiRefund: 5000,
        retur: { tanggal: new Date('2026-12-21T01:00:00Z'), transaksiAsalId: 't2', transaksiAsal: { metodeBayar: 'QRIS' } },
        detailTransaksi: { laba: 2000, jumlah: 1, konversi: 12 },
      },
    ] as never);

    const agg = await getReturAggregates(
      'cabang-1',
      new Date('2026-12-20T00:00:00Z'),
      new Date('2026-12-21T23:59:59Z')
    );

    // refund total
    expect(agg.totalRefund).toBe(15000);
    // laba: (3000 * 2/4) + (2000 * 1/1) = 1500 + 2000 = 3500
    expect(agg.totalLaba).toBe(3500);
    // qty dasar: (2*1) + (1*12) = 14
    expect(agg.totalQty).toBe(14);
    // per tanggal: 20 Dec refund 10000 laba 1500 qty 2; 21 Dec refund 5000 laba 2000 qty 12
    expect(agg.perTanggal.get('2026-12-20')).toEqual({
      refund: 10000,
      laba: 1500,
      qty: 2,
      transaksi: new Set(['t1']),
    });
    expect(agg.perTanggal.get('2026-12-21')).toEqual({
      refund: 5000,
      laba: 2000,
      qty: 12,
      transaksi: new Set(['t2']),
    });
    // per metode: TUNAI 10000, QRIS 5000 (ikut metode bayar transaksi asal)
    expect(agg.perMetodeRefund['TUNAI']).toEqual({ refund: 10000, count: 1 });
    expect(agg.perMetodeRefund['QRIS']).toEqual({ refund: 5000, count: 1 });
  });

  it('mengembalikan nol bila tidak ada retur', async () => {
    vi.mocked(prisma.returDetail.findMany).mockResolvedValue([] as never);
    const agg = await getReturAggregates(
      'cabang-1',
      new Date('2026-12-20T00:00:00Z'),
      new Date('2026-12-21T23:59:59Z')
    );
    expect(agg.totalRefund).toBe(0);
    expect(agg.totalLaba).toBe(0);
    expect(agg.totalQty).toBe(0);
    expect(agg.perTanggal.size).toBe(0);
    expect(agg.perMetodeRefund).toEqual({});
  });
});
