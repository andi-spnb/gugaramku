import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db/prisma';
import { requireAuth } from '@/lib/api-auth';
import type { ApiResponse } from '@/types';
import { logActivity } from '@/lib/audit-log';
import { parseBody } from '@/lib/validation/parse';
import { createPrintJobSchema } from '@/lib/validation/schemas';

export const dynamic = 'force-dynamic';

// GET /api/print-jobs?status=PENDING&take=10 — antrean untuk agent PC bridge.
// Agent Windows polling job PENDING lalu mencetak via USB ke Epson TM-U220.
export async function GET(request: NextRequest) {
  const authResult = await requireAuth();
  if (!authResult.ok) return authResult.response;

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || 'PENDING';
    const take = Math.min(parseInt(searchParams.get('take') || '10'), 50);

    const jobs = await prisma.printJob.findMany({
      where: { status: status.toUpperCase() },
      orderBy: { createdAt: 'asc' },
      take,
    });

    const response: ApiResponse<typeof jobs> = { success: true, data: jobs };
    return NextResponse.json(response);
  } catch (error) {
    console.error('Error fetching print jobs:', error);
    const response: ApiResponse<null> = {
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Gagal mengambil antrean cetak' },
    };
    return NextResponse.json(response, { status: 500 });
  }
}

// POST /api/print-jobs — buat job cetak baru dari HP/browser kasir.
export async function POST(request: NextRequest) {
  const authResult = await requireAuth();
  if (!authResult.ok) return authResult.response;
  const sessionUser = authResult.user;

  if (!sessionUser.cabangId) {
    const response: ApiResponse<null> = {
      success: false,
      error: { code: 'NO_BRANCH', message: 'Akun belum ditempatkan di cabang mana pun' },
    };
    return NextResponse.json(response, { status: 400 });
  }

  try {
    const rawBody: unknown = await request.json();
    const parsed = parseBody(createPrintJobSchema, rawBody);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    // Validasi transaksi milik cabang ini bila transaksiId diisi.
    if (body.transaksiId) {
      const trx = await prisma.transaksi.findUnique({
        where: { id: body.transaksiId },
        select: { id: true, cabangId: true, nomor: true },
      });
      if (!trx || trx.cabangId !== sessionUser.cabangId) {
        const response: ApiResponse<null> = {
          success: false,
          error: { code: 'NOT_FOUND', message: 'Transaksi tidak ditemukan di cabang ini' },
        };
        return NextResponse.json(response, { status: 404 });
      }

      // Anti-duplikat: satu transaksi maksimal 1 job aktif (PENDING/PRINTING).
      // Backlog lama saat bridge error membuat banyak struk tercetak serentak
      // begitu agent kembali jalan; dedupe ini mencegahnya terulang.
      const activeJob = await prisma.printJob.findFirst({
        where: { transaksiId: body.transaksiId, status: { in: ['PENDING', 'PRINTING'] } },
        select: { id: true, createdAt: true },
      });
      if (activeJob) {
        const response: ApiResponse<typeof activeJob> = {
          success: true,
          data: activeJob as never,
          message: 'Job cetak untuk transaksi ini sudah ada di antrean',
        };
        return NextResponse.json(response, { status: 200 });
      }
    }

    const job = await prisma.printJob.create({
      data: {
        transaksiId: body.transaksiId || null,
        nomor: body.nomor,
        cabangId: sessionUser.cabangId,
        payload: JSON.stringify(body.payload),
      },
    });

    await logActivity({
      userId: sessionUser.id,
      aksi: 'PRINT_JOB_CREATE',
      tabel: 'print_jobs',
      recordId: job.id,
      dataBaru: { nomor: job.nomor },
      request,
    });

    const response: ApiResponse<typeof job> = {
      success: true,
      data: job,
      message: 'Job cetak dibuat, menunggu PC printer mengambil',
    };
    return NextResponse.json(response, { status: 201 });
  } catch (error) {
    console.error('Error creating print job:', error);
    const response: ApiResponse<null> = {
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Gagal membuat job cetak' },
    };
    return NextResponse.json(response, { status: 500 });
  }
}
