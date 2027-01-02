import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/db/prisma';
import { lunasi } from '@/lib/langganan/data';
import { webhookSah } from '@/lib/langganan/sumopod';

export const dynamic = 'force-dynamic';

const bentuk = z.object({
  event_type: z.string(),
  data: z
    .object({
      order_id: z.string().optional(),
      payment_id: z.string().optional(),
      amount: z.coerce.number().optional(),
      status: z.string().optional(),
      paid_at: z.string().nullish(),
    })
    .nullish(),
});

const balas = (status: number, pesan: string) => NextResponse.json({ pesan }, { status });

// POST /api/langganan/webhook - dipanggil SumoPod. Satu-satunya jalan masa aktif
// bertambah: halaman "selesai" di browser tidak dipercaya.
export async function POST(request: NextRequest) {
  const mentah = await request.text();
  if (mentah.length > 65_536) return balas(413, 'Terlalu besar');

  let json: unknown;
  try {
    json = JSON.parse(mentah);
  } catch {
    return balas(400, 'Bukan JSON');
  }
  const hasil = bentuk.safeParse(json);
  if (!hasil.success) return balas(400, 'Bentuk tidak dikenal');
  const { event_type: jenis, data } = hasil.data;

  // Kiriman uji dari dasbor tidak mengubah apa pun, jadi cukup dijawab.
  if (jenis === 'payment.test') return balas(200, 'Tes diterima');
  if (!webhookSah(request.headers, mentah)) {
    console.warn('Webhook langganan ditolak: tanda tangan tidak cocok');
    return balas(401, 'Tanda tangan tidak cocok');
  }

  try {
    const tagihan = data?.order_id
      ? await prisma.tagihanLangganan.findUnique({ where: { nomor: data.order_id } })
      : null;
    if (!data || !tagihan) return balas(200, 'Bukan tagihan toko ini');

    if (jenis === 'payment.completed' && (data.status ?? 'completed') === 'completed') {
      const masuk = data.amount ?? 0;
      if (masuk < tagihan.jumlah) {
        console.error(`Pembayaran ${tagihan.nomor} kurang: ${masuk} dari ${tagihan.jumlah}`);
        await prisma.tagihanLangganan.updateMany({
          where: { id: tagihan.id, status: { not: 'LUNAS' } },
          data: { catatan: `Uang yang masuk hanya ${masuk}. Periksa di SumoPod.` },
        });
        return balas(200, 'Jumlah kurang, tidak diperpanjang');
      }
      const waktu = new Date(data.paid_at ?? '');
      const baru = await lunasi(tagihan.id, {
        ...(Number.isNaN(waktu.getTime()) ? {} : { dibayarPada: waktu }),
        ...(data.payment_id ? { paymentId: data.payment_id } : {}),
      });
      return balas(200, baru ? 'Langganan diperpanjang' : 'Sudah lunas sebelumnya');
    }

    if (jenis === 'payment.failed' || jenis === 'payment.expired') {
      await prisma.tagihanLangganan.updateMany({
        where: { id: tagihan.id, status: 'MENUNGGU' },
        data: { status: jenis === 'payment.failed' ? 'GAGAL' : 'KEDALUWARSA' },
      });
      return balas(200, 'Dicatat');
    }
    return balas(200, 'Diabaikan');
  } catch (error) {
    // 500 membuat SumoPod mengirim ulang
    console.error('Gagal memproses webhook langganan:', error);
    return balas(500, 'Gagal diproses');
  }
}
