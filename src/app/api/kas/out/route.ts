import { NextRequest, NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import prisma from '@/lib/db/prisma';
import type { ApiResponse } from '@/types';
import { requireAuth } from '@/lib/api-auth';
import { logActivity } from '@/lib/audit-log';
import { parseBody } from '@/lib/validation/parse';
import { kasMutationSchema } from '@/lib/validation/schemas';
import { KAS_KELUAR_CATEGORIES } from '@/lib/constants/kas-categories';

export const dynamic = 'force-dynamic';

/** Dilempar di dalam transaksi saat saldo tidak mencukupi. */
class SaldoKurangError extends Error {
  saldo: number;
  constructor(saldo: number) {
    super('Saldo kurang');
    this.saldo = saldo;
  }
}

interface SaveKasOutArgs {
  cabangId: string;
  userId: string;
  kategori: string;
  nominal: number;
  keterangan?: string | null;
  referensiTipe?: string;
  referensiId?: string;
}

/**
 * Kurangi saldo kas dan catat mutasi KELUAR dalam satu transaksi DB.
 * Decrement bersifat atomik dan baris kas terkunci sampai commit, jadi dua
 * pengeluaran bersamaan tidak bisa membuat saldo minus. Bila saldo kurang,
 * lempar SaldoKurangError agar seluruh perubahan di-rollback.
 */
async function saveKasOut(tx: Prisma.TransactionClient, args: SaveKasOutArgs) {
  const { cabangId, userId, kategori, nominal, keterangan, referensiTipe, referensiId } = args;

  // Pastikan baris kas cabang ada sebelum di-decrement
  await tx.kas.upsert({
    where: { cabangId },
    create: { cabangId, saldo: 0 },
    update: {},
  });

  const updated = await tx.kas.update({
    where: { cabangId },
    data: { saldo: { decrement: nominal } },
  });
  const saldoSesudah = Number(updated.saldo);

  if (saldoSesudah < 0) {
    throw new SaldoKurangError(saldoSesudah + nominal);
  }

  const saldoSebelum = saldoSesudah + nominal;

  const mutasi = await tx.kasMutasi.create({
    data: {
      cabangId,
      jenis: 'KELUAR',
      kategori,
      nominal,
      saldoSebelum,
      saldoSesudah,
      keterangan: keterangan || null,
      referensiTipe: referensiTipe || null,
      referensiId: referensiId || null,
      userId,
    },
    include: {
      user: { select: { id: true, nama: true } },
    },
  });

  return {
    mutasi: {
      id: mutasi.id,
      cabangId: mutasi.cabangId,
      jenis: mutasi.jenis,
      kategori: mutasi.kategori,
      nominal: Number(mutasi.nominal),
      saldoSebelum: Number(mutasi.saldoSebelum),
      saldoSesudah: Number(mutasi.saldoSesudah),
      keterangan: mutasi.keterangan,
      userId: mutasi.userId,
      namaUser: mutasi.user.nama,
      createdAt: mutasi.createdAt,
    },
    updated,
  };
}

// POST /api/kas/out - Record cash out
export async function POST(request: NextRequest) {
  const authResult = await requireAuth(['OWNER', 'ADMIN_CABANG']);
  if (!authResult.ok) return authResult.response;
  const user = authResult.user;

  if (!user.cabangId) {
    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Cabang tidak ditemukan pada user',
      },
    };
    return NextResponse.json(response, { status: 400 });
  }

  try {
    const body = await request.json();

    const parsed = parseBody(kasMutationSchema, body);
    if (!parsed.ok) return parsed.response;

    const { kategori, nominal, keterangan } = parsed.data;
    const { referensiTipe, referensiId } = body as {
      referensiTipe?: string;
      referensiId?: string;
    };

    // Hanya kategori kas keluar yang diterima di endpoint ini
    const validKategori = KAS_KELUAR_CATEGORIES.some((c) => c.value === kategori);
    if (!validKategori) {
      const response: ApiResponse<null> = {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Kategori kas keluar tidak dikenal',
        },
      };
      return NextResponse.json(response, { status: 400 });
    }

    let result: Awaited<ReturnType<typeof saveKasOut>>;
    try {
      result = await prisma.$transaction((tx) =>
        saveKasOut(tx, {
          cabangId: user.cabangId as string,
          userId: user.id,
          kategori,
          nominal,
          keterangan,
          referensiTipe,
          referensiId,
        })
      );
    } catch (innerError) {
      if (innerError instanceof SaldoKurangError) {
        const response: ApiResponse<null> = {
          success: false,
          error: {
            code: 'INSUFFICIENT_BALANCE',
            message: `Saldo kas tidak cukup. Saldo saat ini Rp ${innerError.saldo.toLocaleString('id-ID')}.`,
          },
        };
        return NextResponse.json(response, { status: 400 });
      }
      throw innerError;
    }

    const { mutasi, updated } = result;

    await logActivity({
      userId: user.id,
      aksi: 'KAS_KELUAR',
      tabel: 'kas',
      recordId: mutasi.id,
      dataBaru: { nominal, kategori, keterangan },
      request,
    });

    const responseData = {
      mutasi: {
        id: mutasi.id,
        cabangId: mutasi.cabangId,
        jenis: mutasi.jenis,
        kategori: mutasi.kategori,
        nominal: mutasi.nominal,
        saldoSebelum: mutasi.saldoSebelum,
        saldoSesudah: mutasi.saldoSesudah,
        keterangan: mutasi.keterangan,
        userId: mutasi.userId,
        namaUser: mutasi.namaUser,
        createdAt: mutasi.createdAt.toISOString(),
      },
      kas: updated,
    };

    const response: ApiResponse<typeof responseData> = {
      success: true,
      data: responseData,
    };

    return NextResponse.json(response, { status: 201 });
  } catch (error) {
    console.error('Error creating kas keluar:', error);

    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Gagal menyimpan kas keluar',
      },
    };

    return NextResponse.json(response, { status: 500 });
  }
}
