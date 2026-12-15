import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db/prisma';
import type { ApiResponse } from '@/types';
import { requireAuth } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

// Relasi yang dibutuhkan untuk menghitung jumlah yang masih bisa diretur.
const searchInclude = {
  pelanggan: {
    select: {
      id: true,
      nama: true,
    },
  },
  kasir: {
    select: {
      id: true,
      nama: true,
    },
  },
  detailTransaksi: {
    include: {
      produk: {
        select: {
          id: true,
          nama: true,
          barcode: true,
        },
      },
    },
  },
  retur: {
    include: {
      detail: true,
    },
  },
} as const;

// Hitung jumlah yang sudah diretur dan sisa yang masih bisa diretur per item.
function transformTransactionForRetur(t: {
  id: string;
  nomor: string;
  tanggal: Date;
  pelanggan: { nama: string } | null;
  kasir: { nama: string };
  total: unknown;
  metodeBayar: string;
  detailTransaksi: Array<{
    id: string;
    produkId: string | null;
    namaBarang: string;
    barcode: string | null;
    jumlah: unknown;
    satuan: string;
    hargaJual: unknown;
    diskon: unknown;
    subtotal: unknown;
  }>;
  retur: Array<{ detail: Array<{ detailTransaksiId: string; jumlah: unknown }> }>;
}) {
  const returnedQty: Record<string, number> = {};
  t.retur.forEach((r) => {
    r.detail.forEach((d) => {
      returnedQty[d.detailTransaksiId] = (returnedQty[d.detailTransaksiId] || 0) + Number(d.jumlah);
    });
  });

  return {
    id: t.id,
    nomor: t.nomor,
    tanggal: t.tanggal.toISOString(),
    pelanggan: t.pelanggan?.nama || 'Umum',
    kasir: t.kasir.nama,
    total: Number(t.total),
    metodeBayar: t.metodeBayar,
    items: t.detailTransaksi.map((d) => {
      const alreadyReturned = returnedQty[d.id] || 0;
      const returnable = Number(d.jumlah) - alreadyReturned;
      return {
        id: d.id,
        produkId: d.produkId,
        namaBarang: d.namaBarang,
        barcode: d.barcode,
        jumlah: Number(d.jumlah),
        satuan: d.satuan,
        hargaJual: Number(d.hargaJual),
        diskon: Number(d.diskon),
        subtotal: Number(d.subtotal),
        alreadyReturned,
        returnable,
      };
    }),
    hasReturnableItems: t.detailTransaksi.some((d) => {
      const alreadyReturned = returnedQty[d.id] || 0;
      return Number(d.jumlah) - alreadyReturned > 0;
    }),
  };
}

// GET /api/retur/search-transaction - Search transaction for retur
export async function GET(request: NextRequest) {
  const authResult = await requireAuth();
  if (!authResult.ok) return authResult.response;
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';
    // cabangId selalu dari session, bukan query param (cegah IDOR lintas cabang)
    const cabangId = authResult.user.cabangId;

    if (!cabangId) {
      const response: ApiResponse<null> = {
        success: false,
        error: {
          code: 'NO_CABANG',
          message: 'Akun Anda tidak terhubung ke cabang mana pun.',
        },
      };
      return NextResponse.json(response, { status: 400 });
    }

    if (!search) {
      // Tanpa kata kunci: tampilkan transaksi terakhir yang masih bisa diretur,
      // supaya kasir tidak harus mengetik nomor transaksi.
      const recent = await prisma.transaksi.findMany({
        where: {
          cabangId,
          status: 'SELESAI',
        },
        include: {
          pelanggan: {
            select: {
              id: true,
              nama: true,
            },
          },
          kasir: {
            select: {
              id: true,
              nama: true,
            },
          },
          detailTransaksi: {
            include: {
              produk: {
                select: {
                  id: true,
                  nama: true,
                  barcode: true,
                },
              },
            },
          },
          retur: {
            include: {
              detail: true,
            },
          },
        },
        orderBy: { tanggal: 'desc' },
        take: 30,
      });

      const data = recent
        .map(transformTransactionForRetur)
        .filter((t) => t.hasReturnableItems)
        .slice(0, 10);

      const response: ApiResponse<typeof data> = {
        success: true,
        data,
      };
      return NextResponse.json(response);
    }

    // Search by transaction number or date
    const transactions = await prisma.transaksi.findMany({
      where: {
        cabangId,
        status: 'SELESAI',
        OR: [
          { nomor: { contains: search } },
        ],
      },
      include: searchInclude,
      orderBy: { tanggal: 'desc' },
      take: 10,
    });

    const data = transactions.map(transformTransactionForRetur);

    const response: ApiResponse<typeof data> = {
      success: true,
      data,
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error('Error searching transaction:', error);

    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Gagal mencari transaksi',
      },
    };

    return NextResponse.json(response, { status: 500 });
  }
}
