'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Calendar,
  Loader2,
  Receipt,
  Users,
  Wallet,
  ChevronRight,
  X,
  Printer,
} from 'lucide-react';
import { useSettings, useTransactions, usePriceLevels } from '@/hooks/use-api';
import { useCurrentUser } from '@/hooks/use-auth';
import { formatRupiah } from '@/lib/utils';
import { Pagination } from '@/components/ui/pagination';
import { ReceiptDialog, type ReceiptData } from '@/components/kasir/receipt-dialog';
import type { TransaksiWithDetails } from '@/types';

const LIMIT = 20;

interface KasirSummary {
  kasirId: string;
  nama: string;
  email: string | null;
  role: string | null;
  jumlahTransaksi: number;
  total: number;
}

const metodeLabel: Record<string, string> = {
  TUNAI: 'Tunai',
  QRIS: 'QRIS',
  TRANSFER: 'Transfer',
  HUTANG: 'Hutang',
  SPLIT: 'Split',
};

const statusStyle: Record<string, string> = {
  SELESAI: 'bg-green-100 text-green-700',
  BATAL: 'bg-red-100 text-red-700',
  HOLD: 'bg-amber-100 text-amber-700',
};

export function RiwayatPage() {
  const { user } = useCurrentUser();
  const canSeeAll = user?.role === 'OWNER' || user?.role === 'ADMIN_CABANG';

  const [search, setSearch] = useState('');
  const [kasirFilter, setKasirFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<TransaksiWithDetails | null>(null);
  const [reprint, setReprint] = useState<ReceiptData | null>(null);
  const { data: storeSettings } = useSettings();
  const { data: dbPriceLevels } = usePriceLevels();

  // Peta tingkat -> nama untuk baris KODE di resi (cetak ulang).
  const levelNameByTingkat = useMemo(() => {
    const map = new Map<number, string>();
    for (const level of dbPriceLevels ?? []) map.set(level.tingkat, level.nama);
    return map;
  }, [dbPriceLevels]);

  const query = useMemo(
    () => ({
      search: search.trim() || undefined,
      kasirId: canSeeAll ? kasirFilter || undefined : undefined,
      tanggalMulai: startDate || undefined,
      tanggalAkhir: endDate || undefined,
      status: statusFilter || undefined,
      page,
      limit: LIMIT,
    }),
    [search, kasirFilter, startDate, endDate, statusFilter, page, canSeeAll]
  );

  const { data, isLoading, isError } = useTransactions(query as Parameters<typeof useTransactions>[0]);

  const transactions = data?.transactions ?? [];
  const meta = data?.meta;
  const infoMessage = data?.message;
  const summary = data?.summary as
    | {
        totalTransaksi: number;
        totalPenjualan: number;
        perKasir: KasirSummary[];
        scope: string;
      }
    | undefined;

  // Simpan daftar kasir yang pernah terlihat supaya opsi filter tidak hilang
  // saat filter kasir/tanggal dipersempit (ringkasan ikut terfilter di server).
  const [knownKasir, setKnownKasir] = useState<KasirSummary[]>([]);
  useEffect(() => {
    const incoming = summary?.perKasir ?? [];
    if (!incoming.length) return;
    setKnownKasir((prev) => {
      const map = new Map(prev.map((k) => [k.kasirId, k]));
      incoming.forEach((k) => map.set(k.kasirId, k));
      return [...map.values()];
    });
  }, [summary]);

  const kasirOptions = knownKasir;
  const activeKasirName =
    detail?.kasir?.nama ?? (detail?.kasirId ? `Kasir ${detail.kasirId.slice(0, 8)}` : '-');

  /**
   * Susun ulang data struk dari transaksi yang sudah tersimpan.
   * Sebelumnya tombol cetak hanya memanggil window.print() sehingga yang tercetak
   * adalah seluruh halaman riwayat, bukan resi.
   */
  const buildReceipt = (trx: TransaksiWithDetails): ReceiptData => {
    const items = trx.detailTransaksi.map((item) => ({
      namaBarang: item.namaBarang,
      jumlah: Number(item.jumlah),
      satuan: item.satuan,
      hargaJual: Number(item.hargaJual),
      diskon: Number(item.diskon),
      subtotal: Number(item.subtotal),
      tingkatHarga: Number(item.tingkatHarga),
    }));
    // Kode tingkat harga unik, urut nomor tingkat, dipisah koma (KODE: E1, E2).
    const kodeHarga = [...new Set(items.map((item) => item.tingkatHarga).filter((t) => Number.isInteger(t) && t >= 1))]
      .sort((a, b) => a - b)
      .map((t) => levelNameByTingkat.get(t))
      .filter((nama): nama is string => Boolean(nama))
      .join(', ') || null;
    return {
      nomor: trx.nomor,
      tanggal: new Date(trx.tanggal),
      items,
      subtotal: Number(trx.subtotal),
      diskon: Number(trx.diskon),
      total: Number(trx.total),
      metodeBayar: trx.metodeBayar,
      jumlahBayar: Number(trx.jumlahBayar),
      kembalian: Number(trx.kembalian),
      kasirNama: trx.kasir?.nama ?? null,
      kodeHarga,
    };
  };

  return (
    // pb-40 (160px) di mobile: banner "Pasang Aplikasi" fixed setinggi 130px + jarak 16px,
    // tanpa ini kartu terakhir tertutup banner saat scroll ke bawah.
    <div className="space-y-6 pb-40 sm:pb-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Riwayat Transaksi</h1>
        <p className="text-sm text-gray-500 mt-1">
          {canSeeAll
            ? 'Semua transaksi cabang, dipisah per akun kasir'
            : 'Transaksi yang Anda proses sendiri'}
        </p>
      </div>

      {/* Ringkasan */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-[#fdfbf7] p-4">
          <div className="mb-2 flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-100">
              <Receipt className="h-4 w-4 text-blue-600" />
            </div>
            <p className="text-xs text-gray-500 sm:text-sm">Jumlah Transaksi</p>
          </div>
          <p className="text-lg font-bold text-gray-900 sm:text-xl">
            {summary?.totalTransaksi ?? 0}
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-[#fdfbf7] p-4">
          <div className="mb-2 flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-green-100">
              <Wallet className="h-4 w-4 text-green-600" />
            </div>
            <p className="text-xs text-gray-500 sm:text-sm">Total Penjualan</p>
          </div>
          <p className="truncate text-lg font-bold text-gray-900 sm:text-xl">
            {formatRupiah(summary?.totalPenjualan ?? 0)}
          </p>
        </div>

        <div className="col-span-2 rounded-xl border border-gray-200 bg-[#fdfbf7] p-4 lg:col-span-1">
          <div className="mb-2 flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-100">
              <Users className="h-4 w-4 text-purple-600" />
            </div>
            <p className="text-xs text-gray-500 sm:text-sm">
              {canSeeAll ? 'Kasir Terlibat' : 'Akun Anda'}
            </p>
          </div>
          <p className="text-lg font-bold text-gray-900 sm:text-xl">
            {canSeeAll ? kasirOptions.length : 1}
          </p>
        </div>
      </div>

      {/* Rincian per kasir (owner/admin) */}
      {canSeeAll && kasirOptions.length > 0 && (
        <div className="rounded-xl border border-gray-200 bg-[#fdfbf7]">
          <div className="border-b border-gray-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-gray-900">Transaksi per Kasir</h2>
            <p className="mt-0.5 text-xs text-gray-500">
              Ketuk kartu untuk memfilter daftar transaksi akun tersebut
            </p>
          </div>
          <div className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-3">
            {kasirOptions.map((k) => {
              const active = kasirFilter === k.kasirId;
              return (
                <button
                  key={k.kasirId}
                  type="button"
                  onClick={() => {
                    setKasirFilter(active ? '' : k.kasirId);
                    setPage(1);
                  }}
                  className={`flex min-h-[44px] min-w-0 flex-col items-start rounded-lg border p-3 text-left transition-colors ${
                    active
                      ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                      : 'border-gray-200 hover:bg-[#f5f2ec]'
                  }`}
                >
                  <div className="flex w-full min-w-0 items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-gray-900">{k.nama}</span>
                    {k.role && (
                      <span className="flex-shrink-0 rounded bg-[#ece8df] px-1.5 py-0.5 text-[10px] font-medium text-gray-600">
                        {k.role}
                      </span>
                    )}
                  </div>
                  <span className="mt-0.5 w-full truncate text-xs text-gray-500">
                    {k.jumlahTransaksi} transaksi
                  </span>
                  <span className="mt-1 text-sm font-semibold tabular-nums text-gray-900">
                    {formatRupiah(k.total)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter */}
      <div className="rounded-lg border border-gray-200 bg-[#fdfbf7] p-3 sm:p-4">
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nomor transaksi..."
              className="w-full rounded-lg border border-gray-300 py-2.5 pl-10 pr-4 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 flex-1">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-gray-300 py-2.5 pl-9 pr-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <div className="relative min-w-0 flex-1">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-gray-300 py-2.5 pl-9 pr-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="min-h-[44px] rounded-lg border border-gray-300 bg-[#fdfbf7] px-3 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="">Semua Status</option>
              <option value="SELESAI">Selesai</option>
              <option value="BATAL">Batal</option>
              <option value="HOLD">Ditahan</option>
            </select>
            {canSeeAll && (
              <select
                value={kasirFilter}
                onChange={(e) => {
                  setKasirFilter(e.target.value);
                  setPage(1);
                }}
                className="min-h-[44px] min-w-0 rounded-lg border border-gray-300 bg-[#fdfbf7] px-3 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">Semua Kasir</option>
                {kasirOptions.map((k) => (
                  <option key={k.kasirId} value={k.kasirId}>
                    {k.nama}
                  </option>
                ))}
              </select>
            )}
          </div>

          {(search || startDate || endDate || statusFilter || kasirFilter) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStartDate('');
                setEndDate('');
                setStatusFilter('');
                setKasirFilter('');
                setPage(1);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900"
            >
              <X className="h-4 w-4" />
              Reset filter
            </button>
          )}
        </div>
      </div>

      {/* Daftar */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : isError ? (
        <div className="rounded-lg border border-gray-200 bg-[#fdfbf7] p-8 text-center">
          <Receipt className="mx-auto mb-3 h-12 w-12 text-gray-300" />
          <p className="text-gray-500">Gagal memuat riwayat transaksi</p>
        </div>
      ) : transactions.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-[#fdfbf7] p-8 text-center">
          <Receipt className="mx-auto mb-3 h-12 w-12 text-gray-300" />
          <p className="text-gray-500">Belum ada transaksi</p>
          <p className="mt-1 text-sm text-gray-400">
            {infoMessage
              ? infoMessage
              : search || startDate || endDate || statusFilter || kasirFilter
                ? 'Coba ubah filter atau rentang tanggal'
                : 'Transaksi yang Anda proses akan tampil di sini'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile: kartu */}
          <div className="space-y-2 md:hidden">
            {transactions.map((trx) => (
              <button
                key={trx.id}
                type="button"
                onClick={() => setDetail(trx)}
                className="flex w-full min-h-[44px] items-center gap-3 rounded-xl border border-gray-200 bg-[#fdfbf7] p-3 text-left shadow-sm active:bg-[#f5f2ec]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="truncate font-mono text-xs font-semibold text-gray-900">
                      {trx.nomor}
                    </p>
                    <span
                      className={`flex-shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        statusStyle[trx.status] || 'bg-[#ece8df] text-gray-700'
                      }`}
                    >
                      {trx.status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {new Date(trx.tanggal).toLocaleString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {' · '}
                    {metodeLabel[trx.metodeBayar] || trx.metodeBayar}
                  </p>
                  {canSeeAll && (
                    <p className="mt-0.5 truncate text-xs text-gray-500">
                      Kasir: {trx.kasir?.nama ?? '-'}
                    </p>
                  )}
                </div>
                <div className="flex flex-shrink-0 flex-col items-end gap-1">
                  <span className="text-sm font-bold tabular-nums text-gray-900">
                    {formatRupiah(Number(trx.total))}
                  </span>
                  <ChevronRight className="h-4 w-4 text-gray-300" />
                </div>
              </button>
            ))}
          </div>

          {/* Desktop: tabel */}
          <div className="hidden overflow-hidden rounded-lg border border-gray-200 bg-[#fdfbf7] md:block">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-200 bg-[#f5f2ec]">
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                      Nomor
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                      Tanggal
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                      Kasir
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                      Pelanggan
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                      Metode
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-medium uppercase tracking-wider text-gray-500">
                      Status
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">
                      Total
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {transactions.map((trx) => (
                    <tr
                      key={trx.id}
                      onClick={() => setDetail(trx)}
                      className="cursor-pointer hover:bg-[#f5f2ec]"
                      title="Tekan untuk melihat detail transaksi"
                    >
                      <td className="px-4 py-3 font-mono text-xs font-medium text-gray-900">
                        <span className="inline-flex items-center gap-1.5">
                          {trx.nomor}
                          <ChevronRight className="h-3.5 w-3.5 text-gray-300" />
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-600">
                        {new Date(trx.tanggal).toLocaleString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900">
                        {trx.kasir?.nama ?? '-'}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600">
                        {trx.pelanggan?.nama ?? 'Umum'}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-[#ece8df] px-2 py-1 text-xs font-medium text-gray-700">
                          {metodeLabel[trx.metodeBayar] || trx.metodeBayar}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-medium ${
                            statusStyle[trx.status] || 'bg-[#ece8df] text-gray-700'
                          }`}
                        >
                          {trx.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-medium tabular-nums text-gray-900">
                        {formatRupiah(Number(trx.total))}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setDetail(trx);
                          }}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-3 text-sm font-medium text-primary hover:bg-primary/5"
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {meta && (
            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              total={meta.total}
              limit={LIMIT}
              label="transaksi"
              onPage={setPage}
            />
          )}
        </>
      )}

      {/* Detail modal */}
      {detail && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setDetail(null)} />
          <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-[#fdfbf7] shadow-xl sm:rounded-xl">
            <div className="sticky top-0 flex items-start justify-between gap-3 border-b border-gray-200 bg-[#fdfbf7] px-5 py-4">
              <div className="min-w-0">
                <p className="truncate font-mono text-sm font-semibold text-gray-900">
                  {detail.nomor}
                </p>
                <p className="mt-0.5 text-xs text-gray-500">
                  {new Date(detail.tanggal).toLocaleString('id-ID', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                aria-label="Tutup"
                className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-[#ece8df]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 px-5 py-4">
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-lg bg-[#f5f2ec] p-2.5">
                  <p className="text-xs text-gray-500">Kasir</p>
                  <p className="truncate font-medium text-gray-900">{activeKasirName}</p>
                </div>
                <div className="rounded-lg bg-[#f5f2ec] p-2.5">
                  <p className="text-xs text-gray-500">Pelanggan</p>
                  <p className="truncate font-medium text-gray-900">
                    {detail.pelanggan?.nama ?? 'Umum'}
                  </p>
                </div>
                <div className="rounded-lg bg-[#f5f2ec] p-2.5">
                  <p className="text-xs text-gray-500">Metode Bayar</p>
                  <p className="font-medium text-gray-900">
                    {metodeLabel[detail.metodeBayar] || detail.metodeBayar}
                  </p>
                </div>
                <div className="rounded-lg bg-[#f5f2ec] p-2.5">
                  <p className="text-xs text-gray-500">Status</p>
                  <p className="font-medium text-gray-900">{detail.status}</p>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Item ({detail.detailTransaksi.length})
                </p>
                <div className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                  {detail.detailTransaksi.map((item) => (
                    <div key={item.id} className="flex items-start justify-between gap-3 p-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-gray-900">
                          {item.namaBarang}
                        </p>
                        <p className="text-xs text-gray-500">
                          {Number(item.jumlah)} {item.satuan} x{' '}
                          {formatRupiah(Number(item.hargaJual))}
                          {Number(item.diskon) > 0 && ` - diskon ${formatRupiah(Number(item.diskon))}`}
                        </p>
                      </div>
                      <span className="flex-shrink-0 text-sm font-medium tabular-nums text-gray-900">
                        {formatRupiah(Number(item.subtotal))}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 rounded-lg bg-[#f5f2ec] p-3 text-sm">
                <div className="flex justify-between text-gray-600">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatRupiah(Number(detail.subtotal))}</span>
                </div>
                {Number(detail.diskon) > 0 && (
                  <div className="flex justify-between text-gray-600">
                    <span>Diskon</span>
                    <span className="tabular-nums text-red-600">
                      -{formatRupiah(Number(detail.diskon))}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-gray-200 pt-1.5 text-base font-bold text-gray-900">
                  <span>Total</span>
                  <span className="tabular-nums">{formatRupiah(Number(detail.total))}</span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>Dibayar</span>
                  <span className="tabular-nums">{formatRupiah(Number(detail.jumlahBayar))}</span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>Kembalian</span>
                  <span className="tabular-nums">{formatRupiah(Number(detail.kembalian))}</span>
                </div>
              </div>

              {detail.catatan && (
                <p className="rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800">
                  Catatan: {detail.catatan}
                </p>
              )}

              <button
                type="button"
                onClick={() => setReprint(buildReceipt(detail))}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-white hover:bg-primary/90"
              >
                <Printer className="h-4 w-4" />
                Cetak Ulang Resi
              </button>
              <p className="text-center text-xs text-gray-400">
                Resi dibuat dari data transaksi tersimpan, bukan dari tampilan halaman.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Dialog cetak ulang resi (printer thermal / browser / PDF) */}
      <ReceiptDialog
        open={!!reprint}
        onClose={() => setReprint(null)}
        data={reprint}
        settings={storeSettings ?? null}
        priceLevels={[...levelNameByTingkat].map(([tingkat, nama]) => ({ tingkat, nama }))}
      />
    </div>
  );
}
