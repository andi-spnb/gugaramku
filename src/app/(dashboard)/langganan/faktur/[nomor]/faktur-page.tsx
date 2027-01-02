'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Printer } from 'lucide-react';
import { tanggalPanjang } from '@/hooks/use-langganan';
import { PENJUAL } from '@/lib/langganan/penjual';
import { ZONA_TOKO } from '@/lib/langganan/aturan';
import { cn, formatRupiah } from '@/lib/utils';

interface Faktur {
  nomor: string;
  jumlah: number;
  status: 'MENUNGGU' | 'LUNAS' | 'GAGAL' | 'KEDALUWARSA';
  dibuat: string;
  dibayarPada: string | null;
  batasBayar: string | null;
  tautan: string | null;
  periode: { dari: string; sampai: string } | null;
  toko: { namaToko: string; alamat: string | null; telepon: string | null } | null;
}

const STATUS: Record<Faktur['status'], { label: string; warna: string }> = {
  LUNAS: { label: 'LUNAS', warna: 'border-green-700 text-green-800' },
  MENUNGGU: { label: 'BELUM DIBAYAR', warna: 'border-amber-700 text-amber-800' },
  KEDALUWARSA: { label: 'KEDALUWARSA', warna: 'border-gray-500 text-gray-600' },
  GAGAL: { label: 'BATAL', warna: 'border-gray-500 text-gray-600' },
};

// Aturan cetak bawaan (globals.css) khusus struk: kertas 58 mm dan semua selain
// struk disembunyikan. Style ini hanya ada selama halaman faktur terbuka.
const GAYA_CETAK = `
@media print {
  @page { size: A4; margin: 15mm; }
  .faktur-cetak, .faktur-cetak * { visibility: visible !important; }
}`;

const waktu = (t: string, jam = false) =>
  new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'long',
    ...(jam ? { timeStyle: 'short' as const } : {}),
    timeZone: ZONA_TOKO,
  }).format(new Date(t));

export function FakturPage({ nomor }: { nomor: string }) {
  const { data, isLoading, error } = useQuery<Faktur>({
    queryKey: ['langganan', 'faktur', nomor],
    queryFn: async () => {
      const res = await fetch(`/api/langganan/faktur/${encodeURIComponent(nomor)}`, { cache: 'no-store' });
      const json = await res.json();
      if (!json.success) throw new Error(json.error?.message || 'Gagal memuat faktur');
      return json.data;
    },
  });

  const kembali = (
    <Link
      href="/langganan"
      className="inline-flex min-h-11 items-center gap-2 font-medium text-gray-700 hover:text-gray-900"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      Langganan
    </Link>
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-label="Memuat" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div>
        {kembali}
        <p className="mt-4 text-gray-700">{error?.message ?? 'Faktur belum bisa dimuat.'}</p>
      </div>
    );
  }

  const status = STATUS[data.status];
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        {kembali}
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-gray-300 px-4 font-medium text-gray-800 hover:bg-[#ece8df]"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Cetak / PDF
          </button>
          {data.tautan && (
            <a
              href={data.tautan}
              className="inline-flex min-h-11 items-center rounded-lg bg-primary px-5 font-medium text-primary-foreground hover:bg-primary/90"
            >
              Bayar
            </a>
          )}
        </div>
      </div>

      <style>{GAYA_CETAK}</style>
      <article className="faktur-cetak font-sans rounded-xl border border-gray-200 bg-white p-6 text-gray-900 sm:p-10 print:rounded-none print:border-0 print:p-0">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <p className="text-lg font-semibold">{PENJUAL.nama}</p>
            <p className="max-w-xs text-sm text-gray-600">{PENJUAL.alamat}</p>
            <p className="text-sm text-gray-600">
              {PENJUAL.telepon}, {PENJUAL.situs}
            </p>
          </div>
          <div className="sm:text-right">
            <h1 className="text-2xl font-semibold">Faktur</h1>
            <p className="text-sm text-gray-600">{data.nomor}</p>
            <p className={cn('mt-2 inline-block rounded border-2 px-3 py-1 text-sm font-bold', status.warna)}>
              {status.label}
            </p>
          </div>
        </div>

        <dl className="mt-8 grid gap-6 border-t border-gray-200 pt-6 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-gray-600">Ditagihkan kepada</dt>
            <dd className="mt-1 font-medium">{data.toko?.namaToko ?? 'Pelanggan GuGaramKu'}</dd>
            {data.toko?.alamat && <dd className="text-gray-600">{data.toko.alamat}</dd>}
            {data.toko?.telepon && <dd className="text-gray-600">{data.toko.telepon}</dd>}
          </div>
          <div className="space-y-1 sm:text-right">
            <div>
              <dt className="inline text-gray-600">Tanggal faktur: </dt>
              <dd className="inline">{waktu(data.dibuat)}</dd>
            </div>
            {data.dibayarPada && (
              <div>
                <dt className="inline text-gray-600">Dibayar: </dt>
                <dd className="inline">{waktu(data.dibayarPada, true)} WITA</dd>
              </div>
            )}
            {data.status === 'MENUNGGU' && data.batasBayar && (
              <div>
                <dt className="inline text-gray-600">Bayar sebelum: </dt>
                <dd className="inline">{waktu(data.batasBayar, true)} WITA</dd>
              </div>
            )}
          </div>
        </dl>

        <table className="mt-8 w-full text-sm">
          <thead>
            <tr className="border-b border-gray-300 text-left text-gray-600">
              <th scope="col" className="pb-2 font-medium">Keterangan</th>
              <th scope="col" className="pb-2 text-right font-medium">Jumlah</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-gray-200 align-top">
              <td className="py-4 pr-4">
                <p className="font-medium">Langganan aplikasi kasir GuGaramKu, 1 tahun</p>
                {data.periode && (data.status === 'LUNAS' || data.status === 'MENUNGGU') && (
                  <p className="text-gray-600">
                    Masa aktif {tanggalPanjang(data.periode.dari)} sampai {tanggalPanjang(data.periode.sampai)}
                  </p>
                )}
              </td>
              <td className="whitespace-nowrap py-4 text-right tabular-nums">{formatRupiah(data.jumlah)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr className="text-base font-semibold">
              <th scope="row" className="pt-4 text-left">Total</th>
              <td className="whitespace-nowrap pt-4 text-right tabular-nums">{formatRupiah(data.jumlah)}</td>
            </tr>
          </tfoot>
        </table>

        <p className="mt-10 text-sm text-gray-600">
          {data.status === 'LUNAS'
            ? 'Pembayaran sudah diterima lewat QRIS. Terima kasih.'
            : data.status === 'MENUNGGU'
              ? 'Pembayaran lewat QRIS dari tombol Bayar di halaman ini.'
              : 'Faktur ini tidak berlaku lagi. Buat yang baru dari menu Langganan.'}
        </p>
      </article>
    </div>
  );
}
