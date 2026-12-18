import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db/prisma';
import type { ApiResponse } from '@/types';
import { requireAuth } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

interface BarcodeCheckData {
  exists: boolean;
  produk: { id: string; nama: string; isActive: boolean } | null;
}

/**
 * GET /api/products/check-barcode?barcode=xxx&excludeId=yyy
 *
 * Dipakai form produk untuk memastikan barcode belum dipakai produk lain
 * SEBELUM disimpan (kolom barcode unik, jadi tanpa ini user baru tahu setelah
 * gagal simpan). Produk nonaktif ikut dihitung karena unique constraint tetap
 * berlaku untuk mereka.
 */
export async function GET(request: NextRequest) {
  const authResult = await requireAuth();
  if (!authResult.ok) return authResult.response;

  try {
    const { searchParams } = new URL(request.url);
    const barcode = (searchParams.get('barcode') || '').trim();
    const excludeId = searchParams.get('excludeId');

    if (!barcode) {
      const response: ApiResponse<BarcodeCheckData> = {
        success: true,
        data: { exists: false, produk: null },
      };
      return NextResponse.json(response);
    }

    const produk = await prisma.produk.findFirst({
      where: {
        barcode,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true, nama: true, isActive: true },
    });

    const response: ApiResponse<BarcodeCheckData> = {
      success: true,
      data: { exists: !!produk, produk: produk ?? null },
    };
    return NextResponse.json(response);
  } catch (error) {
    console.error('Error checking barcode:', error);

    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Gagal memeriksa barcode',
      },
    };
    return NextResponse.json(response, { status: 500 });
  }
}
