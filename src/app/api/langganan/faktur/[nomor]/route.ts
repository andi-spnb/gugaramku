import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db/prisma';
import { requireAuth } from '@/lib/api-auth';
import { ambilLangganan } from '@/lib/langganan/data';
import { awalPeriode, perpanjangSetahun } from '@/lib/langganan/aturan';

export const dynamic = 'force-dynamic';

// GET /api/langganan/faktur/[nomor] - isi faktur satu tagihan (owner saja)
export async function GET(_request: NextRequest, { params }: { params: Promise<{ nomor: string }> }) {
  const authResult = await requireAuth(['OWNER']);
  if (!authResult.ok) return authResult.response;
  try {
    const { nomor } = await params;
    const [tagihan, langganan, toko] = await Promise.all([
      prisma.tagihanLangganan.findUnique({ where: { nomor } }),
      ambilLangganan(),
      prisma.pengaturanToko.findFirst({ select: { namaToko: true, alamat: true, telepon: true } }),
    ]);
    if (!tagihan) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Faktur tidak ditemukan' } },
        { status: 404 }
      );
    }
    const lewat = tagihan.kedaluwarsa !== null && tagihan.kedaluwarsa <= new Date();
    const status = tagihan.status === 'MENUNGGU' && lewat ? 'KEDALUWARSA' : tagihan.status;
    // Yang lunas memakai masa aktif yang tercatat; yang belum, perkiraan bila dibayar sekarang.
    const sampai =
      tagihan.status === 'LUNAS' ? tagihan.aktifSampai : perpanjangSetahun(langganan.aktifSampai);
    return NextResponse.json({
      success: true,
      data: {
        nomor: tagihan.nomor,
        jumlah: tagihan.jumlah,
        status,
        dibuat: tagihan.createdAt,
        dibayarPada: tagihan.dibayarPada,
        batasBayar: tagihan.kedaluwarsa,
        tautan: status === 'MENUNGGU' ? tagihan.tautan : null,
        periode: sampai ? { dari: awalPeriode(sampai), sampai } : null,
        toko,
      },
    });
  } catch (error) {
    console.error('Gagal membaca faktur:', error);
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_ERROR', message: 'Gagal memuat faktur' } },
      { status: 500 }
    );
  }
}
