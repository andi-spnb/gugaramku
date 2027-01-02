import { randomInt } from 'node:crypto';
import { NextResponse } from 'next/server';
import prisma from '@/lib/db/prisma';
import { keadaanLangganan, perpanjangSetahun, tanggalToko } from './aturan';

const UTAMA = 'utama';
const HURUF = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export async function ambilLangganan() {
  const ada = await prisma.langganan.findUnique({ where: { id: UTAMA } });
  if (ada) return ada;
  await prisma.langganan.createMany({ data: [{ id: UTAMA }], skipDuplicates: true });
  return prisma.langganan.findUniqueOrThrow({ where: { id: UTAMA } });
}

/**
 * Tolak transaksi baru bila masa tenggang habis. Mengembalikan null bila boleh
 * lanjut. Transaksi yang sudah tersimpan (clientRef sama) tetap dijawab supaya
 * antrean offline di tablet bisa dibersihkan.
 */
export async function tolakBilaBerhenti(clientRef?: string | null): Promise<NextResponse | null> {
  const baris = await prisma.langganan.findUnique({
    where: { id: UTAMA },
    select: { aktifSampai: true },
  });
  if (keadaanLangganan(baris?.aktifSampai ?? null).status !== 'BERHENTI') return null;
  if (clientRef && (await prisma.transaksi.findUnique({ where: { clientRef }, select: { id: true } }))) {
    return null;
  }
  return NextResponse.json(
    {
      success: false,
      error: {
        code: 'LANGGANAN_BERAKHIR',
        message:
          'Langganan aplikasi sudah berakhir, jadi transaksi baru belum bisa disimpan. Owner bisa membayar di menu Langganan.',
      },
    },
    { status: 402 }
  );
}

export function nomorTagihan(kini = new Date()): string {
  const acak = Array.from({ length: 6 }, () => HURUF[randomInt(HURUF.length)]).join('');
  return `GGK-${tanggalToko(kini).replaceAll('-', '')}-${acak}`;
}

/** Tandai lunas dan perpanjang, tepat sekali walau webhook terkirim berulang. */
export async function lunasi(
  tagihanId: string,
  data: { dibayarPada?: Date; paymentId?: string }
): Promise<boolean> {
  await ambilLangganan();
  const kini = new Date();
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.tagihanLangganan.updateMany({
      where: { id: tagihanId, status: { not: 'LUNAS' } },
      data: { ...data, status: 'LUNAS', dibayarPada: data.dibayarPada ?? kini },
    });
    if (count === 0) return false;
    // Kunci baris supaya dua tagihan yang lunas bersamaan sama-sama terhitung
    await tx.$queryRaw`SELECT id FROM langganan WHERE id = ${UTAMA} FOR UPDATE`;
    const { aktifSampai: sebelum } = await tx.langganan.findUniqueOrThrow({ where: { id: UTAMA } });
    const sesudah = perpanjangSetahun(sebelum, kini);
    await tx.langganan.update({ where: { id: UTAMA }, data: { aktifSampai: sesudah } });
    await tx.tagihanLangganan.update({
      where: { id: tagihanId },
      data: { aktifSebelum: sebelum, aktifSampai: sesudah },
    });
    return true;
  });
}
