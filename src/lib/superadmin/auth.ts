import crypto from 'node:crypto';
import { cookies } from 'next/headers';

// ===========================================
// Sesi Superadmin: cookie bertanda tangan HMAC.
// Terpisah penuh dari sesi NextAuth milik
// pengguna aplikasi, sehingga panel tetap bisa
// dibuka walau sesi owner bermasalah.
// ===========================================

export const SA_COOKIE = 'gsa_session';
export const SA_MAX_AGE_S = 8 * 60 * 60;

type Payload = { sub: string; exp: number };

function secret(): string {
  const value = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!value) throw new Error('AUTH_SECRET belum diset');
  return value;
}

export function superadminEnabled(): boolean {
  return Boolean(process.env.SUPERADMIN_EMAIL && process.env.SUPERADMIN_PASSWORD_HASH);
}

export function superadminEmail(): string {
  return (process.env.SUPERADMIN_EMAIL || '').trim().toLowerCase();
}

export function signSession(email: string): string {
  const payload: Payload = { sub: email, exp: Date.now() + SA_MAX_AGE_S * 1000 };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return `${body}.${mac}`;
}

export function verifySession(token?: string | null): Payload | null {
  if (!token) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expected = crypto.createHmac('sha256', secret()).update(body).digest();
  const received = Buffer.from(mac, 'base64url');
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as Payload;
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Sesi superadmin aktif dari cookie, atau null. */
export async function getSuperadmin(): Promise<Payload | null> {
  const store = await cookies();
  return verifySession(store.get(SA_COOKIE)?.value);
}

// ===========================================
// Pembatas percobaan login (in-memory).
// 5 gagal dalam 15 menit -> kunci 15 menit.
// ===========================================
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

type Attempt = { count: number; lockedUntil: number };
const attempts = new Map<string, Attempt>();

export function loginBlockedFor(key: string): number {
  const now = Date.now();
  const item = attempts.get(key);
  if (item?.lockedUntil && item.lockedUntil > now) {
    return Math.ceil((item.lockedUntil - now) / 60000);
  }
  return 0;
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  const item = attempts.get(key);
  if (!item || (item.lockedUntil && item.lockedUntil <= now)) {
    attempts.set(key, { count: 1, lockedUntil: 0 });
    return;
  }
  item.count += 1;
  if (item.count >= MAX_ATTEMPTS) {
    item.lockedUntil = now + WINDOW_MS;
    item.count = 0;
  }
}

export function clearLoginFailures(key: string): void {
  attempts.delete(key);
}
