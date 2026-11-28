import { NextRequest, NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import path from 'path';

export const dynamic = 'force-dynamic';

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

/**
 * GET /api/uploads/[file]
 * Menyajikan file hasil upload. Next.js hanya menyajikan isi public/
 * yang ada saat build, jadi file baru harus dilewatkan route ini.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await params;
  const filename = segments.join('/');

  // Cegah path traversal
  if (!filename || filename.includes('..')) {
    return new NextResponse('Not found', { status: 404 });
  }

  const ext = path.extname(filename).slice(1).toLowerCase();
  const type = MIME[ext];
  if (!type) {
    return new NextResponse('Not found', { status: 404 });
  }

  try {
    const dir = path.resolve(process.env.UPLOAD_DIR || './public/uploads');
    const file = await readFile(path.join(dir, filename));
    return new NextResponse(new Uint8Array(file), {
      headers: {
        'Content-Type': type,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return new NextResponse('Not found', { status: 404 });
  }
}
