'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, FileText, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  buatTagihan,
  mulaiBayar,
  tanggalPanjang,
  useLangganan,
  type DataLangganan,
} from '@/hooks/use-langganan';
import { cn, formatRupiah, formatTanggal } from '@/lib/utils';

const STATUS: Record<DataLangganan['status'], { label: string; warna: string }> = {
  BEBAS: { label: 'Belum dimulai', warna: 'bg-[#ece8df] text-gray-700' },
  AKTIF: { label: 'Aktif', warna: 'bg-green-100 text-green-800' },
  TENGGANG: { label: 'Masa tenggang', warna: 'bg-amber-100 text-amber-800' },
  BERHENTI: { label: 'Berakhir', warna: 'bg-red-100 text-red-800' },
};

const STATUS_TAGIHAN: Record<DataLangganan['tagihan'][number]['status'], string> = {
  MENUNGGU: 'Menunggu dibayar',
  LUNAS: 'Lunas',
  GAGAL: 'Gagal',
  KEDALUWARSA: 'Kedaluwarsa',
};

function keterangan(data: DataLangganan): string {
  if (!data.aktifSampai || !data.jualanSampai || data.sisaHari === null) {
    return 'Masa aktif dihitung sejak pembayaran pertama. Semua fitur tetap bisa dipakai.';
  }
  if (data.status === 'BERHENTI') {
    return `Berakhir ${tanggalPanjang(data.aktifSampai)}. Transaksi baru dikunci, data lama tetap bisa dilihat.`;
  }
  if (data.status === 'TENGGANG') {
    return `Jatuh tempo ${tanggalPanjang(data.aktifSampai)}. Kasir masih bisa dipakai sampai ${tanggalPanjang(data.jualanSampai)}.`;
  }
  return data.sisaHari === 0 ? 'Hari ini hari terakhir.' : `${data.sisaHari} hari lagi.`;
}

export function LanggananPage() {
  const router = useRouter();
  // Kembali dari SumoPod: tunggu webhook, biasanya beberapa detik.
  const [menunggu, setMenunggu] = useState(false);
  const [terlaluLama, setTerlaluLama] = useState(false);
  const [memproses, setMemproses] = useState(false);
  const { data, isLoading, error, refetch } = useLangganan({ menungguBayar: menunggu });

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('bayar') !== 'selesai') return;
    setMenunggu(true);
    window.history.replaceState(null, '', '/langganan');
    const batas = window.setTimeout(() => {
      setMenunggu(false);
      setTerlaluLama(true);
    }, 2 * 60_000);
    return () => window.clearTimeout(batas);
  }, []);

  const lunasTerbaru = data?.tagihan[0]?.status === 'LUNAS';
  useEffect(() => {
    if (lunasTerbaru) {
      if (menunggu) toast.success('Pembayaran diterima. Langganan diperpanjang.');
      setMenunggu(false);
      setTerlaluLama(false);
    }
  }, [lunasTerbaru, menunggu]);

  const jalankan = async (langkah: () => Promise<void>) => {
    setMemproses(true);
    try {
      await langkah();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Tagihan belum bisa dibuat');
      setMemproses(false);
    }
  };

  const bukaFaktur = async () => {
    const { nomor } = await buatTagihan();
    void refetch();
    router.push(`/langganan/faktur/${nomor}`);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-label="Memuat" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="rounded-xl border border-gray-200 bg-[#fdfbf7] p-6 text-sm text-gray-700">
        <p>Data langganan belum bisa dimuat.</p>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-3 min-h-11 rounded-lg border border-gray-300 px-4 font-medium hover:bg-[#f5f2ec]"
        >
          Coba lagi
        </button>
      </div>
    );
  }

  const status = STATUS[data.status];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-gray-900">Langganan</h1>

      {menunggu && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900"
        >
          <Loader2 className="h-5 w-5 shrink-0 animate-spin" aria-hidden="true" />
          Menunggu konfirmasi pembayaran. Biasanya beberapa detik.
        </div>
      )}
      {terlaluLama && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          Konfirmasi belum masuk. Kalau Anda sudah membayar, jangan bayar lagi. Buka halaman ini beberapa
          menit lagi, atau hubungi penyedia aplikasi.
        </div>
      )}

      <section className="rounded-xl border border-gray-200 bg-[#fdfbf7] p-6">
        <span className={cn('inline-block rounded-full px-3 py-1 text-xs font-medium', status.warna)}>
          {status.label}
        </span>
        <p className="mt-3 text-lg font-semibold text-gray-900">
          {data.aktifSampai ? `Aktif sampai ${tanggalPanjang(data.aktifSampai)}` : 'Langganan belum dimulai'}
        </p>
        <p className="mt-1 text-sm text-gray-600">{keterangan(data)}</p>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-gray-200 pt-6">
          <div>
            <p className="text-2xl font-semibold tabular-nums text-gray-900">
              {formatRupiah(data.harga)}
              <span className="text-sm font-normal text-gray-600"> / tahun</span>
            </p>
            {data.status === 'AKTIF' && (
              <p className="mt-1 text-sm text-gray-600">Sisa masa aktif tidak hangus.</p>
            )}
          </div>
          <div className="flex w-full flex-col-reverse gap-3 sm:w-auto sm:flex-row">
            <button
              type="button"
              onClick={() => jalankan(bukaFaktur)}
              disabled={memproses || menunggu || !data.siapBayar}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-gray-300 px-5 font-medium text-gray-800 hover:bg-[#f5f2ec] disabled:opacity-50"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              Lihat faktur
            </button>
            <button
              type="button"
              onClick={() => jalankan(mulaiBayar)}
              disabled={memproses || menunggu || !data.siapBayar}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary px-6 font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 sm:w-auto"
            >
              {memproses && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Bayar dengan QRIS
            </button>
          </div>
        </div>
        {!data.siapBayar && (
          <p className="mt-3 text-sm text-gray-600">
            Pembayaran belum diaktifkan. Hubungi penyedia aplikasi.
          </p>
        )}
      </section>

      {data.tagihan.length > 0 && (
        <section className="rounded-xl border border-gray-200 bg-[#fdfbf7] p-6">
          <h2 className="font-semibold text-gray-900">Riwayat tagihan</h2>
          <ul className="mt-3 divide-y divide-gray-200">
            {data.tagihan.map((t) => (
              <li key={t.nomor} className="flex items-center justify-between gap-4 py-3 text-sm">
                <div className="min-w-0">
                  <Link
                    href={`/langganan/faktur/${t.nomor}`}
                    className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {t.nomor}
                  </Link>
                  <p className="text-gray-600">
                    {formatTanggal(t.dibayarPada ?? t.createdAt, { format: 'long' })}
                    {t.aktifSampai && `, aktif sampai ${tanggalPanjang(t.aktifSampai)}`}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="tabular-nums text-gray-900">{formatRupiah(t.jumlah)}</p>
                  <p
                    className={cn(
                      'inline-flex items-center gap-1',
                      t.status === 'LUNAS' ? 'text-green-700' : 'text-gray-600'
                    )}
                  >
                    {t.status === 'LUNAS' && <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                    {STATUS_TAGIHAN[t.status]}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
