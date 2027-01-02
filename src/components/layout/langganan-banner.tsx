'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertTriangle, CalendarClock, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { tanggalPanjang, useLangganan } from '@/hooks/use-langganan';

const KUNCI_TUTUP = 'gugaramku:langganan-ditutup';

/**
 * Pengingat langganan untuk owner. Muncul 7 hari sebelum jatuh tempo; bila
 * ditutup, muncul lagi pada 3 hari dan 1 hari. Setelah jatuh tempo tidak bisa
 * ditutup.
 */
export function LanggananBanner() {
  const { data } = useLangganan();
  const pathname = usePathname();
  const [ditutup, setDitutup] = useState<string | null>(null);

  useEffect(() => {
    try {
      setDitutup(localStorage.getItem(KUNCI_TUTUP));
    } catch {
      // localStorage tidak tersedia: pengingat tetap tampil
    }
  }, []);

  if (!data || data.tahap === null || !data.aktifSampai || !data.jualanSampai) return null;
  if (pathname.startsWith('/langganan')) return null;

  const lewat = data.tahap === 0;
  const penanda = `${data.aktifSampai}:${data.tahap}`;
  if (!lewat && ditutup === penanda) return null;

  const sisa = data.sisaHari ?? 0;
  const pesan =
    data.status === 'BERHENTI'
      ? 'Langganan sudah berakhir. Transaksi baru dikunci sampai langganan dibayar.'
      : lewat
        ? `Langganan jatuh tempo ${tanggalPanjang(data.aktifSampai)}. Kasir masih bisa dipakai sampai ${tanggalPanjang(data.jualanSampai)}.`
        : sisa === 0
          ? 'Langganan berakhir hari ini.'
          : `Langganan berakhir ${sisa} hari lagi, pada ${tanggalPanjang(data.aktifSampai)}.`;

  const tutup = () => {
    setDitutup(penanda);
    try {
      localStorage.setItem(KUNCI_TUTUP, penanda);
    } catch {
      // abaikan
    }
  };

  const Ikon = lewat ? AlertTriangle : CalendarClock;
  return (
    <div
      role={lewat ? 'alert' : 'status'}
      className={cn(
        'mb-4 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm',
        lewat ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-900'
      )}
    >
      <Ikon className="h-5 w-5 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1">{pesan}</p>
      <Link
        href="/langganan"
        className={cn(
          'inline-flex min-h-11 shrink-0 items-center rounded-lg px-4 font-medium text-white',
          lewat ? 'bg-red-700 hover:bg-red-800' : 'bg-amber-700 hover:bg-amber-800'
        )}
      >
        Bayar
      </Link>
      {!lewat && (
        <button
          type="button"
          onClick={tutup}
          aria-label="Tutup pengingat"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-amber-100"
        >
          <X className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
