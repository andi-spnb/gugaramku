'use client';

import { useQuery } from '@tanstack/react-query';
import type { KeadaanLangganan } from '@/lib/langganan/aturan';
import { useIsOwner } from '@/hooks/use-auth';

export interface DataLangganan extends KeadaanLangganan {
  harga: number;
  siapBayar: boolean;
  tagihan: Array<{
    nomor: string;
    jumlah: number;
    status: 'MENUNGGU' | 'LUNAS' | 'GAGAL' | 'KEDALUWARSA';
    dibayarPada: string | null;
    aktifSampai: string | null;
    createdAt: string;
  }>;
}

/** Hanya owner yang meminta data ini; kasir tidak melihat urusan langganan. */
export function useLangganan(options?: { menungguBayar?: boolean }) {
  const isOwner = useIsOwner();
  return useQuery<DataLangganan>({
    queryKey: ['langganan'],
    enabled: isOwner,
    // Tablet sering terbuka berhari-hari: cek ulang berkala supaya pengingat
    // tetap muncul tanpa memuat ulang halaman.
    refetchInterval: options?.menungguBayar ? 3_000 : 30 * 60_000,
    queryFn: async () => {
      const res = await fetch('/api/langganan', { cache: 'no-store' });
      const json = await res.json();
      if (!json.success) throw new Error(json.error?.message || 'Gagal memuat data langganan');
      return json.data;
    },
  });
}

/** Buat tagihan satu tahun, atau pakai lagi tagihan yang masih berlaku. */
export async function buatTagihan(): Promise<{ nomor: string; tautan: string }> {
  const res = await fetch('/api/langganan/bayar', { method: 'POST' });
  const json = await res.json().catch(() => null);
  if (!json?.success) throw new Error(json?.error?.message || 'Tagihan belum bisa dibuat');
  return json.data;
}

/** Buat tagihan lalu pindah ke halaman pembayaran SumoPod. */
export async function mulaiBayar(): Promise<void> {
  window.location.assign((await buatTagihan()).tautan);
}

/** "2027-01-09" -> "9 Januari 2027", tanpa bergeser karena zona waktu perangkat. */
export function tanggalPanjang(tanggal: string): string {
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${tanggal}T00:00:00Z`)
  );
}
