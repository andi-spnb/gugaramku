import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db/prisma';
import type { ApiResponse } from '@/types';
import { requireAuth } from '@/lib/api-auth';
import { logActivity } from '@/lib/audit-log';
import { parseBody } from '@/lib/validation/parse';
import { updateBranchSchema } from '@/lib/validation/schemas';

export const dynamic = 'force-dynamic';

// GET /api/branches/[id] - Get branch by ID
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
    const authResult = await requireAuth(['OWNER']);
    if (!authResult.ok) return authResult.response;
  try {
    const branch = await prisma.cabang.findUnique({
      where: { id: id },
      include: {
        _count: {
          select: {
            users: true,
            transaksi: true,
            stok: true,
          },
        },
        kas: {
          select: {
            saldo: true,
          },
        },
      },
    });

    if (!branch) {
      return NextResponse.json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Cabang tidak ditemukan' },
      }, { status: 404 });
    }

    const data = {
      id: branch.id,
      kode: branch.kode,
      nama: branch.nama,
      alamat: branch.alamat,
      telepon: branch.telepon,
      isActive: branch.isActive,
      userCount: branch._count.users,
      transactionCount: branch._count.transaksi,
      productCount: branch._count.stok,
      kasSaldo: branch.kas?.saldo || 0,
      createdAt: branch.createdAt.toISOString(),
      updatedAt: branch.updatedAt.toISOString(),
    };

    const response: ApiResponse<typeof data> = {
      success: true,
      data,
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error('Error fetching branch:', error);

    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Gagal mengambil data cabang',
      },
    };

    return NextResponse.json(response, { status: 500 });
  }
}

// PUT /api/branches/[id] - Update branch
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
    const authResult = await requireAuth(['OWNER']);
    if (!authResult.ok) return authResult.response;
  try {
    const body = await request.json();

    const parsed = parseBody(updateBranchSchema, body);
    if (!parsed.ok) return parsed.response;

    const { kode, nama, alamat, telepon, isActive } = parsed.data;

    // Check if branch exists
    const existingBranch = await prisma.cabang.findUnique({
      where: { id: id },
    });

    if (!existingBranch) {
      return NextResponse.json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Cabang tidak ditemukan' },
      }, { status: 404 });
    }

    // Validate kode uniqueness if changed
    if (kode && kode !== existingBranch.kode) {
      const kodeExists = await prisma.cabang.findUnique({
        where: { kode },
      });

      if (kodeExists) {
        return NextResponse.json({
          success: false,
          error: { code: 'DUPLICATE_ERROR', message: 'Kode cabang sudah digunakan' },
        }, { status: 400 });
      }
    }

    // Build update data
    const updateData: Record<string, unknown> = {};

    if (kode !== undefined) updateData.kode = kode.toUpperCase();
    if (nama !== undefined) updateData.nama = nama;
    if (alamat !== undefined) updateData.alamat = alamat || null;
    if (telepon !== undefined) updateData.telepon = telepon || null;
    if (isActive !== undefined) updateData.isActive = isActive;

    const branch = await prisma.cabang.update({
      where: { id: id },
      data: updateData,
      include: {
        _count: {
          select: {
            users: true,
            transaksi: true,
          },
        },
        kas: {
          select: {
            saldo: true,
          },
        },
      },
    });

    await logActivity({
      userId: authResult.user.id,
      aksi: 'BRANCH_UPDATE',
      tabel: 'cabang',
      recordId: id,
      dataBaru: { kode, nama, alamat, telepon, isActive },
      request,
    });

    const data = {
      id: branch.id,
      kode: branch.kode,
      nama: branch.nama,
      alamat: branch.alamat,
      telepon: branch.telepon,
      isActive: branch.isActive,
      userCount: branch._count.users,
      transactionCount: branch._count.transaksi,
      kasSaldo: branch.kas?.saldo || 0,
      createdAt: branch.createdAt.toISOString(),
      updatedAt: branch.updatedAt.toISOString(),
    };

    const response: ApiResponse<typeof data> = {
      success: true,
      data,
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error('Error updating branch:', error);

    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Gagal memperbarui cabang',
      },
    };

    return NextResponse.json(response, { status: 500 });
  }
}

// DELETE /api/branches/[id] - Delete branch (soft delete)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
    const authResult = await requireAuth(['OWNER']);
    if (!authResult.ok) return authResult.response;
  try {
    // Check if branch exists
    const existingBranch = await prisma.cabang.findUnique({
      where: { id: id },
      include: {
        _count: {
          select: {
            transaksi: true,
            users: true,
          },
        },
      },
    });

    if (!existingBranch) {
      return NextResponse.json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Cabang tidak ditemukan' },
      }, { status: 404 });
    }

    // Cabang yang masih punya transaksi atau karyawan tidak pernah dihapus permanen:
    // riwayat penjualan, kas, dan akun karyawan harus tetap utuh. Dinonaktifkan saja.
    if (existingBranch._count.transaksi > 0 || existingBranch._count.users > 0) {
      // Soft delete - just deactivate
      await prisma.cabang.update({
        where: { id: id },
        data: { isActive: false },
      });

      await logActivity({
        userId: authResult.user.id,
        aksi: 'BRANCH_DELETE',
        tabel: 'cabang',
        recordId: id,
        request,
      });

      return NextResponse.json({
        success: true,
        data: null,
        message: 'Cabang dinonaktifkan karena memiliki data transaksi',
      });
    }

    // Hapus permanen hanya untuk cabang kosong. Baris turunan (kas, stok, mutasi)
    // dibersihkan lebih dulu di dalam transaksi supaya tidak melanggar foreign key.
    await prisma.$transaction(async (tx) => {
      await tx.kasMutasi.deleteMany({ where: { cabangId: id } });
      await tx.kas.deleteMany({ where: { cabangId: id } });
      await tx.stokMutasi.deleteMany({ where: { cabangId: id } });
      await tx.stok.deleteMany({ where: { cabangId: id } });
      await tx.shift.deleteMany({ where: { cabangId: id } });
      await tx.retur.deleteMany({ where: { cabangId: id } });
      await tx.cabang.delete({ where: { id: id } });
    });

    await logActivity({
      userId: authResult.user.id,
      aksi: 'BRANCH_DELETE',
      tabel: 'cabang',
      recordId: id,
      request,
    });

    const response: ApiResponse<null> = {
      success: true,
      data: null,
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error('Error deleting branch:', error);

    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Gagal menghapus cabang',
      },
    };

    return NextResponse.json(response, { status: 500 });
  }
}
