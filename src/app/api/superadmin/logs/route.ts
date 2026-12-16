import { NextRequest, NextResponse } from 'next/server';
import { getSuperadmin } from '@/lib/superadmin/auth';
import { AUDIT_LOG, PM2_LOG_DIR, tailFile } from '@/lib/superadmin/system';

export const dynamic = 'force-dynamic';

const SOURCES: Record<string, string> = {
  app: `${PM2_LOG_DIR}/gugaramku-out-0.log`,
  error: `${PM2_LOG_DIR}/gugaramku-error-0.log`,
  audit: AUDIT_LOG,
};

export async function GET(req: NextRequest) {
  const session = await getSuperadmin();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Tidak terautentikasi.' }, { status: 401 });
  }

  const type = req.nextUrl.searchParams.get('type') || 'app';
  const linesParam = Number(req.nextUrl.searchParams.get('lines') || '150');
  const file = SOURCES[type];

  if (!file) {
    return NextResponse.json({ success: false, error: 'Jenis log tidak dikenal.' }, { status: 400 });
  }

  const lines = await tailFile(file, Number.isFinite(linesParam) ? linesParam : 150);
  return NextResponse.json(
    { success: true, data: { type, file, lines } },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
