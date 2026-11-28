import { NextResponse } from 'next/server';
import { SA_COOKIE } from '@/lib/superadmin/auth';

export const dynamic = 'force-dynamic';

export async function POST() {
  const res = NextResponse.json({ success: true });
  res.cookies.set({ name: SA_COOKIE, value: '', path: '/', maxAge: 0 });
  return res;
}
