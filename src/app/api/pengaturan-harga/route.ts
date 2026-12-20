import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db/prisma';
import type { ApiResponse } from '@/types';
import { requireAuth } from '@/lib/api-auth';
import { logActivity } from '@/lib/audit-log';
import { DEFAULT_LEVEL_COLORS, MAX_PRICE_LEVEL } from '@/lib/constants/price-levels';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

interface PriceLevelData {
  tingkat: number;
  nama: string;
  warna: string;
  deskripsi: string | null;
}

/** Schema untuk create/update satu tingkat (rename label / ganti warna / tambah). */
const levelSchema = z.object({
  tingkat: z.number().int().min(1).max(MAX_PRICE_LEVEL),
  nama: z.string().trim().min(1, 'Nama tingkat wajib diisi').max(50),
  warna: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Warna harus kode hex (#rrggbb)')
    .optional(),
  deskripsi: z.string().trim().max(200).nullish(),
});

async function ensureDefaults() {
  const count = await prisma.pengaturanHarga.count();
  if (count > 0) return;
  // Tabel kosong: seed 4 tingkat default agar UI kasir tidak kosong.
  const defaults = [
    { tingkat: 1, nama: 'Eceran', warna: '#3498db', deskripsi: 'Harga untuk pembeli umum/satuan' },
    { tingkat: 2, nama: 'Grosir', warna: '#27ae60', deskripsi: 'Harga untuk pembeli banyak' },
    { tingkat: 3, nama: 'Reseller', warna: '#f39c12', deskripsi: 'Harga untuk toko/penjual lain' },
    { tingkat: 4, nama: 'Distributor', warna: '#9b59b6', deskripsi: 'Harga untuk agen besar' },
  ];
  for (const d of defaults) {
    await prisma.pengaturanHarga.upsert({
      where: { tingkat: d.tingkat },
      update: {},
      create: d,
    });
  }
}

// GET /api/pengaturan-harga - Get price level configuration (nama & warna)
export async function GET() {
  const authResult = await requireAuth();
  if (!authResult.ok) return authResult.response;

  try {
    await ensureDefaults();
    const levels = await prisma.pengaturanHarga.findMany({
      orderBy: { tingkat: 'asc' },
    });

    const data: PriceLevelData[] = levels.map((l) => ({
      tingkat: l.tingkat,
      nama: l.nama,
      warna: l.warna,
      deskripsi: l.deskripsi,
    }));

    const response: ApiResponse<PriceLevelData[]> = { success: true, data };
    return NextResponse.json(response);
  } catch (error) {
    console.error('Error fetching price levels:', error);
    const response: ApiResponse<null> = {
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Gagal mengambil pengaturan harga' },
    };
    return NextResponse.json(response, { status: 500 });
  }
}

// PUT /api/pengaturan-harga - Update satu tingkat (rename label / ganti warna)
export async function PUT(request: NextRequest) {
  const authResult = await requireAuth(['OWNER', 'ADMIN_CABANG']);
  if (!authResult.ok) return authResult.response;

  try {
    const body = await request.json();
    const parsed = levelSchema.safeParse(body);
    if (!parsed.success) {
      const response: ApiResponse<null> = {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Data tidak valid',
        },
      };
      return NextResponse.json(response, { status: 400 });
    }

    const { tingkat, nama, warna, deskripsi } = parsed.data;
    const existing = await prisma.pengaturanHarga.findUnique({ where: { tingkat } });

    const data = existing
      ? {
          nama,
          ...(warna ? { warna } : {}),
          ...(deskripsi !== undefined ? { deskripsi: deskripsi || null } : {}),
        }
      : {
          tingkat,
          nama,
          warna: warna || DEFAULT_LEVEL_COLORS[tingkat - 1] || '#6b7280',
          deskripsi: deskripsi || null,
        };

    const level = await prisma.pengaturanHarga.upsert({
      where: { tingkat },
      update: {
        nama: data.nama,
        warna: data.warna ?? existing?.warna ?? '#6b7280',
        deskripsi: data.deskripsi,
      },
      create: {
        tingkat,
        nama: data.nama,
        warna: data.warna ?? DEFAULT_LEVEL_COLORS[tingkat - 1] ?? '#6b7280',
        deskripsi: data.deskripsi,
      },
    });

    await logActivity({
      userId: authResult.user.id,
      aksi: 'SETTINGS_UPDATE',
      tabel: 'pengaturan_harga',
      recordId: String(tingkat),
    });

    const response: ApiResponse<PriceLevelData> = {
      success: true,
      data: {
        tingkat: level.tingkat,
        nama: level.nama,
        warna: level.warna,
        deskripsi: level.deskripsi,
      },
      message: 'Tingkatan harga diperbarui',
    };
    return NextResponse.json(response);
  } catch (error) {
    console.error('Error updating price level:', error);
    const response: ApiResponse<null> = {
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Gagal memperbarui tingkatan harga' },
    };
    return NextResponse.json(response, { status: 500 });
  }
}

// POST /api/pengaturan-harga - Tambah tingkat harga baru
export async function POST(request: NextRequest) {
  const authResult = await requireAuth(['OWNER', 'ADMIN_CABANG']);
  if (!authResult.ok) return authResult.response;

  try {
    const body = await request.json();
    const parsed = levelSchema.safeParse(body);
    if (!parsed.success) {
      const response: ApiResponse<null> = {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Data tidak valid',
        },
      };
      return NextResponse.json(response, { status: 400 });
    }

    const { tingkat, nama, warna, deskripsi } = parsed.data;

    if (await prisma.pengaturanHarga.findUnique({ where: { tingkat } })) {
      const response: ApiResponse<null> = {
        success: false,
        error: { code: 'CONFLICT', message: `Tingkat ${tingkat} sudah ada` },
      };
      return NextResponse.json(response, { status: 409 });
    }

    const level = await prisma.pengaturanHarga.create({
      data: {
        tingkat,
        nama,
        warna: warna || DEFAULT_LEVEL_COLORS[tingkat - 1] || '#6b7280',
        deskripsi: deskripsi || null,
      },
    });

    await logActivity({
      userId: authResult.user.id,
      aksi: 'SETTINGS_UPDATE',
      tabel: 'pengaturan_harga',
      recordId: String(tingkat),
    });

    const response: ApiResponse<PriceLevelData> = {
      success: true,
      data: {
        tingkat: level.tingkat,
        nama: level.nama,
        warna: level.warna,
        deskripsi: level.deskripsi,
      },
      message: `Tingkat ${tingkat} (${nama}) ditambahkan`,
    };
    return NextResponse.json(response, { status: 201 });
  } catch (error) {
    console.error('Error creating price level:', error);
    const response: ApiResponse<null> = {
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Gagal menambah tingkatan harga' },
    };
    return NextResponse.json(response, { status: 500 });
  }
}
