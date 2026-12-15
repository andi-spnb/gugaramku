import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/db/prisma';
import type { ApiResponse } from '@/types';
import { requireAuth } from '@/lib/api-auth';
import { logActivity } from '@/lib/audit-log';
import { parseBody } from '@/lib/validation/parse';
import { createUserSchema } from '@/lib/validation/schemas';

export const dynamic = 'force-dynamic';

// GET /api/users - Get users list
export async function GET(request: NextRequest) {
    const authResult = await requireAuth(['OWNER']);
    if (!authResult.ok) return authResult.response;
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';
    const role = searchParams.get('role');
    const isActive = searchParams.get('isActive');
    const cabangId = searchParams.get('cabangId');
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '50');

    // Build where clause
    const where: Record<string, unknown> = {};

    if (search) {
      where.OR = [
        { nama: { contains: search } },
        { email: { contains: search } },
      ];
    }

    if (role) {
      where.role = role;
    }

    if (isActive !== null && isActive !== undefined && isActive !== '') {
      where.isActive = isActive === 'true';
    }

    if (cabangId) {
      where.cabangId = cabangId;
    }

    // Get total count
    const total = await prisma.user.count({ where });

    // Get users
    const users = await prisma.user.findMany({
      where,
      include: {
        cabang: {
          select: {
            id: true,
            nama: true,
            kode: true,
          },
        },
      },
      orderBy: [
        { role: 'asc' },
        { nama: 'asc' },
      ],
      skip: (page - 1) * limit,
      take: limit,
    });

    // Transform data (exclude password)
    const data = users.map((user) => ({
      id: user.id,
      nama: user.nama,
      email: user.email,
      role: user.role,
      pin: user.pin ? '****' : null,
      isActive: user.isActive,
      lastLogin: user.lastLogin?.toISOString() || null,
      cabang: user.cabang ? {
        id: user.cabang.id,
        nama: user.cabang.nama,
        kode: user.cabang.kode,
      } : null,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    }));

    const response: ApiResponse<typeof data> = {
      success: true,
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error('Error fetching users:', error);

    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Gagal mengambil data karyawan',
      },
    };

    return NextResponse.json(response, { status: 500 });
  }
}

// POST /api/users - Create new user
export async function POST(request: NextRequest) {
    const authResult = await requireAuth(['OWNER']);
    if (!authResult.ok) return authResult.response;
  try {
    const body = await request.json();

    const parsed = parseBody(createUserSchema, body);
    if (!parsed.ok) return parsed.response;

    const { nama, email, password, pin, role, cabangId } = parsed.data;

    // Check if email already exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return NextResponse.json({
        success: false,
        error: { code: 'DUPLICATE_ERROR', message: 'Email sudah terdaftar' },
      }, { status: 400 });
    }

    // KASIR & ADMIN_CABANG wajib punya cabang: transaksi dan stok disimpan per cabang,
    // akun tanpa cabang akan gagal saat membuat transaksi ("Cabang user tidak ditemukan").
    if ((role === 'KASIR' || role === 'ADMIN_CABANG') && !cabangId) {
      return NextResponse.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Cabang wajib dipilih untuk role Kasir atau Admin Cabang.',
          details: [{ field: 'cabangId', message: 'Cabang wajib dipilih' }],
        },
      }, { status: 400 });
    }

    // Pastikan cabang yang dipilih benar-benar ada dan aktif
    if (cabangId) {
      const cabang = await prisma.cabang.findUnique({ where: { id: cabangId } });
      if (!cabang || !cabang.isActive) {
        return NextResponse.json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Cabang tidak ditemukan atau tidak aktif.',
            details: [{ field: 'cabangId', message: 'Cabang tidak valid' }],
          },
        }, { status: 400 });
      }
    }

    // Hash password dan PIN sebelum disimpan
    const hashedPassword = await bcrypt.hash(password, 10);
    const hashedPin = pin ? await bcrypt.hash(pin, 10) : null;

    // Create user
    const user = await prisma.user.create({
      data: {
        nama,
        email,
        password: hashedPassword,
        pin: hashedPin,
        role,
        cabangId: cabangId || null,
        isActive: true,
      },
      include: {
        cabang: {
          select: {
            id: true,
            nama: true,
            kode: true,
          },
        },
      },
    });

    const data = {
      id: user.id,
      nama: user.nama,
      email: user.email,
      role: user.role,
      pin: user.pin ? '****' : null,
      isActive: user.isActive,
      cabang: user.cabang,
      createdAt: user.createdAt.toISOString(),
    };

    await logActivity({
      userId: authResult.user.id,
      aksi: 'USER_CREATE',
      tabel: 'user',
      recordId: user.id,
      dataBaru: {
        nama,
        email,
        role,
        cabangId: cabangId || null,
      },
      request,
    });

    const response: ApiResponse<typeof data> = {
      success: true,
      data,
    };

    return NextResponse.json(response, { status: 201 });
  } catch (error) {
    console.error('Error creating user:', error);

    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Gagal menambah karyawan',
      },
    };

    return NextResponse.json(response, { status: 500 });
  }
}
