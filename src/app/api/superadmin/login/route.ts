import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import {
  SA_COOKIE,
  SA_MAX_AGE_S,
  clearLoginFailures,
  loginBlockedFor,
  recordLoginFailure,
  superadminEmail,
  superadminEnabled,
  signSession,
} from '@/lib/superadmin/auth';
import { writeAudit } from '@/lib/superadmin/system';

export const dynamic = 'force-dynamic';

function clientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  return (forwarded ? forwarded.split(',')[0] : req.headers.get('x-real-ip')) || 'unknown';
}

export async function POST(req: NextRequest) {
  if (!superadminEnabled()) {
    return NextResponse.json(
      { success: false, error: 'Panel superadmin belum diaktifkan di server (SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD_HASH kosong).' },
      { status: 503 }
    );
  }

  const ip = clientIp(req);
  const blockedMinutes = loginBlockedFor(ip);
  if (blockedMinutes > 0) {
    return NextResponse.json(
      { success: false, error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${blockedMinutes} menit.` },
      { status: 429 }
    );
  }

  let body: { email?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Permintaan tidak valid.' }, { status: 400 });
  }

  const email = (body.email || '').trim().toLowerCase();
  const password = body.password || '';

  if (!email || !password) {
    return NextResponse.json({ success: false, error: 'Email dan kata sandi wajib diisi.' }, { status: 400 });
  }

  const emailMatches = email === superadminEmail();
  const hash = process.env.SUPERADMIN_PASSWORD_HASH || '';
  const passwordMatches = hash ? await bcrypt.compare(password, hash) : false;

  if (!emailMatches || !passwordMatches) {
    recordLoginFailure(ip);
    await writeAudit({ action: 'login', detail: `gagal: ${email}`, ip, ok: false });
    return NextResponse.json({ success: false, error: 'Email atau kata sandi salah.' }, { status: 401 });
  }

  clearLoginFailures(ip);
  await writeAudit({ action: 'login', detail: email, ip, ok: true });

  const res = NextResponse.json({ success: true });
  res.cookies.set({
    name: SA_COOKIE,
    value: signSession(email),
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SA_MAX_AGE_S,
  });
  return res;
}
