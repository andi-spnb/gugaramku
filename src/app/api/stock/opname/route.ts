import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db/prisma';
import type { ApiResponse } from '@/types';
import { requireAuth } from '@/lib/api-auth';
import { logActivity } from '@/lib/audit-log';
import { parseBody } from '@/lib/validation/parse';
import { stockOpnameBulkSchema } from '@/lib/validation/schemas';

export const dynamic = 'force-dynamic';

interface OpnameResultItem {
  produkId: string;
  namaProduk: string;
  jumlahSebelum: number;
  jumlahSesudah: number;
  selisih: number;
}

interface OpnameResult {
  updated: number;
  items: OpnameResultItem[];
}

/** Error yang aman ditampilkan ke pengguna (pesan sudah ramah, bukan stack trace). */
class OpnameError extends Error {}

// POST /api/stock/opname - Simpan hasil hitung fisik banyak produk sekaligus
export async function POST(request: NextRequest) {
  // Hanya Owner & Admin Cabang boleh opname
  const authResult = await requireAuth(['OWNER', 'ADMIN_CABANG']);
  if (!authResult.ok) return authResult.response;
  const sessionUser = authResult.user;

  // cabangId dari session, bukan body (cegah menulis stok cabang lain)
  const cabangId = sessionUser.cabangId;
  if (!cabangId) {
    const response: ApiResponse<null> = {
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Akun Anda belum terhubung ke cabang.' },
    };
    return NextResponse.json(response, { status: 400 });
  }

  try {
    const body = await request.json();

    const parsed = parseBody(stockOpnameBulkSchema, body);
    if (!parsed.ok) return parsed.response;

    const { items, keterangan } = parsed.data;

    // Satu produk hanya boleh muncul sekali per kiriman
    const produkIds = items.map((item) => item.produkId);
    if (new Set(produkIds).size !== produkIds.length) {
      const response: ApiResponse<null> = {
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Ada produk yang terkirim lebih dari sekali.' },
      };
      return NextResponse.json(response, { status: 400 });
    }

    let result: OpnameResult;
    try {
      result = await prisma.$transaction(async (tx) => {
        // Pastikan semua produk valid lebih dulu supaya tidak ada perubahan
        // sebagian saat ketahuan ada id yang salah di tengah proses.
        const produkList = await tx.produk.findMany({
          where: { id: { in: produkIds } },
          select: { id: true, nama: true, isActive: true },
        });
        const produkMap = new Map(produkList.map((p) => [p.id, p]));

        for (const id of produkIds) {
          if (!produkMap.has(id)) {
            throw new OpnameError('Ada produk yang tidak ditemukan. Muat ulang halaman lalu ulangi.');
          }
        }

        const changed: OpnameResultItem[] = [];

        for (const item of items) {
          const produk = produkMap.get(item.produkId)!;
          if (!produk.isActive) {
            throw new OpnameError(`Produk "${produk.nama}" sudah nonaktif dan tidak bisa diopname.`);
          }

          const stok = await tx.stok.findUnique({
            where: { produkId_cabangId: { produkId: item.produkId, cabangId } },
          });

          const jumlahSebelum = Number(stok?.jumlah ?? 0);
          const jumlahSesudah = item.jumlahFisik;

          // Tidak ada perubahan: jangan buat mutasi kosong
          if (jumlahSebelum === jumlahSesudah) continue;
          if (!stok && jumlahSesudah === 0) continue;

          if (stok) {
            // Optimistic lock: tolak bila stok berubah sejak halaman dimuat.
            // Opname = input stok -> flag tidak terbatas dimatikan (mulai dipantau).
            const updated = await tx.stok.updateMany({
              where: { id: stok.id, jumlah: stok.jumlah },
              data: { jumlah: jumlahSesudah, stokTidakTerbatas: false },
            });
            if (updated.count === 0) {
              throw new OpnameError(
                `Stok "${produk.nama}" berubah saat opname berlangsung. Muat ulang lalu ulangi.`
              );
            }
          } else {
            await tx.stok.create({
              data: {
                produkId: item.produkId,
                cabangId,
                jumlah: jumlahSesudah,
                stokMinimum: 0,
                stokTidakTerbatas: false,
              },
            });
          }

          await tx.stokMutasi.create({
            data: {
              produkId: item.produkId,
              cabangId,
              jumlah: jumlahSesudah - jumlahSebelum,
              jumlahSebelum,
              jumlahSesudah,
              tipe: 'OPNAME',
              keterangan: keterangan || 'Opname massal',
              userId: sessionUser.id,
            },
          });

          changed.push({
            produkId: item.produkId,
            namaProduk: produk.nama,
            jumlahSebelum,
            jumlahSesudah,
            selisih: jumlahSesudah - jumlahSebelum,
          });
        }

        return { updated: changed.length, items: changed };
      });
    } catch (innerError) {
      if (innerError instanceof OpnameError) {
        const response: ApiResponse<null> = {
          success: false,
          error: { code: 'VALIDATION_ERROR', message: innerError.message },
        };
        return NextResponse.json(response, { status: 400 });
      }
      throw innerError;
    }

    await logActivity({
      userId: sessionUser.id,
      aksi: 'STOCK_OPNAME_BULK',
      tabel: 'stok',
      recordId: result.items[0]?.produkId ?? 'BULK',
      dataBaru: {
        jumlahProduk: result.updated,
        items: result.items.map((item) => ({
          produkId: item.produkId,
          jumlahSebelum: item.jumlahSebelum,
          jumlahSesudah: item.jumlahSesudah,
        })),
      },
      request,
    });

    const response: ApiResponse<OpnameResult> = { success: true, data: result };
    return NextResponse.json(response);
  } catch (error) {
    console.error('Error saving bulk stock opname:', error);

    const response: ApiResponse<null> = {
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Gagal menyimpan opname stok' },
    };
    return NextResponse.json(response, { status: 500 });
  }
}
