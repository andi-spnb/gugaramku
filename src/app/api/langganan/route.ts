import { NextResponse } from 'next/server';
import prisma from '@/lib/db/prisma';
import { requireAuth } from '@/lib/api-auth';
import { ambilLangganan } from '@/lib/langganan/data';
import { keadaanLangganan } from '@/lib/langganan/aturan';
import { pembayaranSiap } from '@/lib/langganan/sumopod';

export const dynamic = 'force-dynamic';

// GET /api/langganan - status dan riwayat tagihan (owner saja)
export async function GET() {
  const authResult = await requireAuth(['OWNER']);
  if (!authResult.ok) return authResult.response;
  try {
    const [langganan, tagihan] = await Promise.all([
      ambilLangganan(),
      prisma.tagihanLangganan.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          nomor: true,
          jumlah: true,
          status: true,
          kedaluwarsa: true,
          dibayarPada: true,
          aktifSampai: true,
          createdAt: true,
        },
      }),
    ]);
    const kini = new Date();
    return NextResponse.json({
      success: true,
      data: {
        ...keadaanLangganan(langganan.aktifSampai, kini),
        harga: langganan.hargaTahunan,
        siapBayar: pembayaranSiap(),
        tagihan: tagihan.map(({ kedaluwarsa, ...t }) => ({
          ...t,
          status:
            t.status === 'MENUNGGU' && kedaluwarsa && kedaluwarsa <= kini ? 'KEDALUWARSA' : t.status,
        })),
      },
    });
  } catch (error) {
    console.error('Gagal membaca langganan:', error);
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_ERROR', message: 'Gagal memuat data langganan' } },
      { status: 500 }
    );
  }
}
