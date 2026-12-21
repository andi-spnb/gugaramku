import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db/prisma';
import { requireAuth } from '@/lib/api-auth';
import type { ApiResponse } from '@/types';
import { parseBody } from '@/lib/validation/parse';
import { updatePrintJobStatusSchema } from '@/lib/validation/schemas';

export const dynamic = 'force-dynamic';

// PATCH /api/print-jobs/[id]/status — agent PC bridge lapor hasil cetak.
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuth();
  if (!authResult.ok) return authResult.response;
  const sessionUser = authResult.user;

  try {
    const { id } = await params;
    const rawBody: unknown = await request.json();
    const parsed = parseBody(updatePrintJobStatusSchema, rawBody);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const job = await prisma.printJob.findUnique({ where: { id } });
    if (!job) {
      const response: ApiResponse<null> = {
        success: false,
        error: { code: 'NOT_FOUND', message: 'Job cetak tidak ditemukan' },
      };
      return NextResponse.json(response, { status: 404 });
    }
    if (job.cabangId !== sessionUser.cabangId) {
      const response: ApiResponse<null> = {
        success: false,
        error: { code: 'FORBIDDEN', message: 'Job cetak milik cabang lain' },
      };
      return NextResponse.json(response, { status: 403 });
    }

    const updated = await prisma.printJob.update({
      where: { id },
      data: {
        status: body.status,
        lastError: body.error || null,
        printerName: body.printerName || job.printerName,
        attempts: { increment: 1 },
        printedAt: body.status === 'DONE' ? new Date() : job.printedAt,
      },
    });

    const response: ApiResponse<typeof updated> = { success: true, data: updated };
    return NextResponse.json(response);
  } catch (error) {
    console.error('Error updating print job status:', error);
    const response: ApiResponse<null> = {
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Gagal memperbarui status cetak' },
    };
    return NextResponse.json(response, { status: 500 });
  }
}
