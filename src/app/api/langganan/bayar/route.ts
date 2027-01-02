import { NextResponse } from 'next/server';
import prisma from '@/lib/db/prisma';
import { requireAuth } from '@/lib/api-auth';
import { ambilLangganan, nomorTagihan } from '@/lib/langganan/data';
import { buatPembayaran, pembayaranSiap } from '@/lib/langganan/sumopod';

export const dynamic = 'force-dynamic';

const gagal = (status: number, code: string, message: string) =>
  NextResponse.json({ success: false, error: { code, message } }, { status });

// POST /api/langganan/bayar - buat tagihan satu tahun, balas tautan pembayaran
export async function POST() {
  const authResult = await requireAuth(['OWNER']);
  if (!authResult.ok) return authResult.response;
  if (!pembayaranSiap()) {
    return gagal(503, 'PEMBAYARAN_BELUM_AKTIF', 'Pembayaran belum diaktifkan. Hubungi penyedia aplikasi.');
  }
  try {
    const { hargaTahunan: jumlah } = await ambilLangganan();

    // Tagihan yang masih berlaku dipakai lagi, jadi menekan tombol dua kali
    // tidak membuat dua tagihan.
    const lama = await prisma.tagihanLangganan.findFirst({
      where: {
        status: 'MENUNGGU',
        jumlah,
        tautan: { not: null },
        kedaluwarsa: { gt: new Date(Date.now() + 10 * 60_000) },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (lama) return NextResponse.json({ success: true, data: { nomor: lama.nomor, tautan: lama.tautan } });

    const tagihan = await prisma.tagihanLangganan.create({ data: { nomor: nomorTagihan(), jumlah } });
    try {
      const alamat = (process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || '').replace(/\/+$/, '');
      const hasil = await buatPembayaran({
        nomor: tagihan.nomor,
        jumlah,
        kembaliKe: `${alamat}/langganan`,
      });
      await prisma.tagihanLangganan.update({ where: { id: tagihan.id }, data: hasil });
      return NextResponse.json({ success: true, data: { nomor: tagihan.nomor, tautan: hasil.tautan } });
    } catch (error) {
      console.error(`Tagihan langganan ${tagihan.nomor} gagal dibuat:`, error);
      await prisma.tagihanLangganan.updateMany({
        where: { id: tagihan.id, status: 'MENUNGGU' },
        data: { status: 'GAGAL' },
      });
      return gagal(502, 'PEMBAYARAN_GAGAL', 'Tagihan belum bisa dibuat. Coba lagi beberapa menit lagi.');
    }
  } catch (error) {
    console.error('Gagal membuat tagihan langganan:', error);
    return gagal(500, 'INTERNAL_ERROR', 'Gagal membuat tagihan');
  }
}
