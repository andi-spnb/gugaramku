import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import { requireAuth } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB cukup untuk QRIS dan logo
const ALLOWED: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

/**
 * POST /api/upload
 * Menerima satu file gambar (field "file") dan menyimpannya di public/uploads.
 * Dipakai untuk gambar QRIS dan logo toko.
 */
export async function POST(request: NextRequest) {
  const authResult = await requireAuth(['OWNER', 'ADMIN_CABANG']);
  if (!authResult.ok) return authResult.response;

  try {
    const form = await request.formData();
    const file = form.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: { code: 'VALIDATION_ERROR', message: 'File tidak ditemukan' } },
        { status: 400 }
      );
    }

    const ext = ALLOWED[file.type];
    if (!ext) {
      return NextResponse.json(
        {
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Format harus PNG, JPG, atau WEBP' },
        },
        { status: 400 }
      );
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { success: false, error: { code: 'VALIDATION_ERROR', message: 'Ukuran maksimal 2 MB' } },
        { status: 400 }
      );
    }

    const dir = path.resolve(process.env.UPLOAD_DIR || './public/uploads');
    await mkdir(dir, { recursive: true });

    const filename = `${randomUUID()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(path.join(dir, filename), buffer);

    return NextResponse.json({
      success: true,
      data: { url: `/api/uploads/${filename}`, size: file.size, type: file.type },
    });
  } catch (error) {
    console.error('Error uploading file:', error);
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_ERROR', message: 'Gagal mengunggah file' } },
      { status: 500 }
    );
  }
}
