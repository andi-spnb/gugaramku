'use client';

import { useState } from 'react';
import {
  Search,
  Filter,
  Package,
  Loader2,
  Plus,
  Minus,
  ClipboardList,
  AlertTriangle,
  PackageX,
  ChevronRight,
  History,
  X,
} from 'lucide-react';
import { useStock, useCategories, useCreateAdjustment, useStockMutations } from '@/hooks/use-api';
import { OpnameMassalDialog } from './opname-massal-dialog';
import { useIsAdmin } from '@/hooks/use-auth';
import { toast } from 'sonner';
import { formatRupiah } from '@/lib/utils';
import type { StockItem } from '@/lib/api';
import { TableSkeleton } from '@/components/ui/skeleton';
import { Pagination } from '@/components/ui/pagination';

type TabType = 'stock' | 'mutations';
type AdjustmentType = 'ADJUSTMENT_PLUS' | 'ADJUSTMENT_MINUS' | 'OPNAME' | 'RUSAK' | 'EXPIRED';

const ADJUSTMENT_TYPES: { value: AdjustmentType; label: string; icon: typeof Plus }[] = [
  { value: 'ADJUSTMENT_PLUS', label: 'Tambah Stok', icon: Plus },
  { value: 'ADJUSTMENT_MINUS', label: 'Kurang Stok', icon: Minus },
  { value: 'OPNAME', label: 'Stok Opname', icon: ClipboardList },
  { value: 'RUSAK', label: 'Barang Rusak', icon: PackageX },
  { value: 'EXPIRED', label: 'Kadaluarsa', icon: AlertTriangle },
];

/** Badge status stok: Tak Terbatas / Habis / Menipis / Normal. */
function StockStatusBadge({ status, unlimited = false }: { status: string; unlimited?: boolean }) {
  if (unlimited) {
    return (
      <span
        className="rounded-full bg-blue-100 px-2 py-1 text-xs font-medium text-blue-700"
        title="Stok tidak terbatas: belum ada input stok awal. Kasir tetap bisa menjual."
      >
        Tak Terbatas
      </span>
    );
  }
  if (status === 'empty') {
    return <span className="rounded-full bg-red-100 px-2 py-1 text-xs font-medium text-red-700">Habis</span>;
  }
  if (status === 'low') {
    return <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-700">Menipis</span>;
  }
  return <span className="rounded-full bg-green-100 px-2 py-1 text-xs font-medium text-green-700">Normal</span>;
}

const MUTATION_STYLE: Record<string, string> = {
  MASUK: 'bg-green-100 text-green-700',
  KELUAR: 'bg-red-100 text-red-700',
  ADJUSTMENT_PLUS: 'bg-blue-100 text-blue-700',
  ADJUSTMENT_MINUS: 'bg-orange-100 text-orange-700',
  OPNAME: 'bg-purple-100 text-purple-700',
  RUSAK: 'bg-red-100 text-red-700',
  EXPIRED: 'bg-amber-100 text-amber-700',
};

const MUTATION_LABEL: Record<string, string> = {
  MASUK: 'Masuk',
  KELUAR: 'Keluar',
  ADJUSTMENT_PLUS: 'Tambah',
  ADJUSTMENT_MINUS: 'Kurang',
  OPNAME: 'Opname',
  RUSAK: 'Rusak',
  EXPIRED: 'Expired',
};

/** Badge tipe mutasi stok. */
function MutationTypeBadge({ tipe }: { tipe: string }) {
  return (
    <span className={`rounded-full px-2 py-1 text-xs font-medium ${MUTATION_STYLE[tipe] || 'bg-[#ece8df] text-gray-700'}`}>
      {MUTATION_LABEL[tipe] || tipe}
    </span>
  );
}

interface StockDetailProps {
  item: StockItem;
  canManage: boolean;
  onClose: () => void;
  onAdjust: (item: StockItem, type: AdjustmentType) => void;
}

/**
 * Detail satu baris stok: ringkasan stok + riwayat mutasi produk itu saja.
 * Dipisah sebagai komponen sendiri supaya useStockMutations hanya berjalan saat dialog terbuka.
 */
function StockDetailDialog({ item, canManage, onClose, onAdjust }: StockDetailProps) {
  const { data, isLoading } = useStockMutations({ produkId: item.produkId, limit: 20 });
  const mutations = data?.mutations ?? [];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />
      <div className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-[#fdfbf7] shadow-xl sm:rounded-xl">
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-5 py-4">
          <div className="min-w-0">
            <p className="truncate font-semibold text-gray-900">{item.namaProduk}</p>
            <p className="mt-0.5 text-xs text-gray-500">
              {item.barcode ? `Barcode ${item.barcode}` : 'Tanpa barcode'}
              {item.kategori ? ` · ${item.kategori}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-[#ece8df]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-[#f5f2ec] p-2.5">
              <p className="text-xs text-gray-500">Stok</p>
              <p className="font-bold text-gray-900">
                {item.stokTidakTerbatas ? '∞' : item.jumlah}{' '}
                <span className="text-xs font-normal text-gray-500">{item.satuanDasar}</span>
              </p>
            </div>
            <div className="rounded-lg bg-[#f5f2ec] p-2.5">
              <p className="text-xs text-gray-500">Minimum</p>
              <p className="font-medium text-gray-900">
                {item.stokMinimum} <span className="text-xs font-normal text-gray-500">{item.satuanDasar}</span>
              </p>
            </div>
            <div className="rounded-lg bg-[#f5f2ec] p-2.5">
              <p className="text-xs text-gray-500">Status</p>
              <div className="mt-0.5">
                <StockStatusBadge status={item.status} unlimited={item.stokTidakTerbatas} />
              </div>
            </div>
          </div>

          {canManage && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onAdjust(item, 'ADJUSTMENT_PLUS')}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-green-200 bg-green-50 px-3 text-sm font-medium text-green-700 hover:bg-green-100"
              >
                <Plus className="h-4 w-4" /> Tambah
              </button>
              <button
                type="button"
                onClick={() => onAdjust(item, 'ADJUSTMENT_MINUS')}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-sm font-medium text-red-700 hover:bg-red-100"
              >
                <Minus className="h-4 w-4" /> Kurang
              </button>
              <button
                type="button"
                onClick={() => onAdjust(item, 'OPNAME')}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3 text-sm font-medium text-purple-700 hover:bg-purple-100"
              >
                <ClipboardList className="h-4 w-4" /> Opname
              </button>
            </div>
          )}

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
              <History className="h-3.5 w-3.5" />
              Mutasi terakhir ({mutations.length})
            </p>
            {isLoading ? (
              <div className="flex justify-center py-6">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
              </div>
            ) : !mutations.length ? (
              <p className="rounded-lg border border-gray-200 p-4 text-center text-sm text-gray-500">
                Belum ada mutasi stok untuk produk ini
              </p>
            ) : (
              <div className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                {mutations.map((m) => (
                  <div key={m.id} className="flex items-start justify-between gap-3 p-2.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <MutationTypeBadge tipe={m.tipe} />
                        <span className={`text-sm font-semibold ${m.jumlah >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {m.jumlah >= 0 ? '+' : ''}{m.jumlah} {m.satuanDasar}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-gray-500">
                        {new Date(m.createdAt).toLocaleString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {m.namaUser ? ` · ${m.namaUser}` : ''}
                      </p>
                      {m.keterangan && <p className="mt-0.5 truncate text-xs text-gray-400">{m.keterangan}</p>}
                    </div>
                    <span className="flex-shrink-0 text-xs text-gray-500">
                      sisa {m.jumlahSesudah}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function StokPage() {
  // KASIR hanya boleh melihat stok; penyesuaian stok khusus OWNER & ADMIN_CABANG
  const canManage = useIsAdmin();
  const [activeTab, setActiveTab] = useState<TabType>('stock');
  const [search, setSearch] = useState('');
  const [kategoriFilter, setKategoriFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'normal' | 'low' | 'empty' | ''>('');
  const [page, setPage] = useState(1);
  const [mutationPage, setMutationPage] = useState(1);
  const STOCK_LIMIT = 50;
  const MUTATION_LIMIT = 100;

  // Adjustment dialog
  const [isAdjustmentOpen, setIsAdjustmentOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<StockItem | null>(null);
  // Baris stok yang sedang dibuka detailnya (klik baris/kartu)
  const [detailItem, setDetailItem] = useState<StockItem | null>(null);
  // Opname massal (hitung fisik banyak produk sekaligus)
  const [isOpnameOpen, setIsOpnameOpen] = useState(false);
  const [adjustmentType, setAdjustmentType] = useState<AdjustmentType>('ADJUSTMENT_PLUS');
  const [adjustmentQty, setAdjustmentQty] = useState<number>(0);
  const [adjustmentNote, setAdjustmentNote] = useState('');

  // Fetch data
  const { data: kategoris } = useCategories();
  const { data: stockData, isLoading, isError } = useStock({
    search: search || undefined,
    kategoriId: kategoriFilter || undefined,
    status: statusFilter || undefined,
    page,
    limit: STOCK_LIMIT,
  });

  const { data: mutationsData, isLoading: isMutationsLoading } = useStockMutations({
    page: mutationPage,
    limit: MUTATION_LIMIT,
  });

  const adjustmentMutation = useCreateAdjustment();

  const handleOpenAdjustment = (item: StockItem, type: AdjustmentType = 'ADJUSTMENT_PLUS') => {
    setDetailItem(null);
    setSelectedProduct(item);
    setAdjustmentType(type);
    setAdjustmentQty(type === 'OPNAME' ? item.jumlah : 0);
    setAdjustmentNote('');
    setIsAdjustmentOpen(true);
  };

  const handleSubmitAdjustment = async () => {
    if (!selectedProduct) return;

    if (adjustmentQty < 0) {
      toast.error('Jumlah tidak boleh negatif');
      return;
    }

    if (adjustmentType !== 'OPNAME' && adjustmentQty === 0) {
      toast.error('Jumlah harus lebih dari 0');
      return;
    }

    try {
      await adjustmentMutation.mutateAsync({
        produkId: selectedProduct.produkId,
        jumlah: adjustmentQty,
        tipe: adjustmentType,
        keterangan: adjustmentNote || undefined,
      });

      toast.success('Adjustment stok berhasil');
      setIsAdjustmentOpen(false);
      setSelectedProduct(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal menyimpan adjustment');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Stok</h1>
          <p className="text-sm text-gray-500 mt-1">Kelola stok produk dan riwayat mutasi</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setIsOpnameOpen(true)}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-white hover:bg-primary/90"
          >
            <ClipboardList className="h-4 w-4" />
            Opname Massal
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <nav className="flex gap-4">
          <button
            type="button"
            onClick={() => setActiveTab('stock')}
            className={`flex min-h-11 items-center pb-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'stock'
                ? 'border-primary text-primary'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            Daftar Stok
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mutations')}
            className={`flex min-h-11 items-center pb-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'mutations'
                ? 'border-primary text-primary'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            Riwayat Mutasi
          </button>
        </nav>
      </div>

      {activeTab === 'stock' ? (
        <>
          {/* Filters */}
          <div className="bg-[#fdfbf7] rounded-lg border border-gray-200 p-4">
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Cari produk..."
                  className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>

              <div className="relative">
                <Filter className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
                <select
                  value={kategoriFilter}
                  onChange={(e) => {
                    setKategoriFilter(e.target.value);
                    setPage(1);
                  }}
                  className="pl-10 pr-8 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary appearance-none bg-[#fdfbf7] min-w-[160px]"
                >
                  <option value="">Semua Kategori</option>
                  {kategoris?.map((kat) => (
                    <option key={kat.id} value={kat.id}>{kat.nama}</option>
                  ))}
                </select>
              </div>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as typeof statusFilter);
                  setPage(1);
                }}
                className="px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary appearance-none bg-[#fdfbf7] min-w-[140px]"
              >
                <option value="">Semua Status</option>
                <option value="normal">Normal</option>
                <option value="low">Menipis</option>
                <option value="empty">Habis</option>
              </select>
            </div>
          </div>

          {/* Stock Table */}
          {isLoading ? (
            <TableSkeleton rows={6} />
          ) : isError ? (
            <div className="bg-[#fdfbf7] rounded-lg border border-gray-200 p-8 text-center">
              <Package className="h-12 w-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">Gagal memuat data stok</p>
            </div>
          ) : !stockData?.items.length ? (
            <div className="bg-[#fdfbf7] rounded-lg border border-gray-200 p-8 text-center">
              <Package className="h-12 w-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">Tidak ada data stok</p>
            </div>
          ) : (
            <>
              {/* Mobile: kartu, seluruh kartu bisa ditekan */}
              <div className="space-y-2 md:hidden">
                {stockData.items.map((item) => (
                  <button
                    key={item.produkId}
                    type="button"
                    onClick={() => setDetailItem(item)}
                    className="flex w-full min-h-[44px] items-center gap-3 rounded-xl border border-gray-200 bg-[#fdfbf7] p-3 text-left shadow-sm active:bg-[#f5f2ec]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900">{item.namaProduk}</p>
                      <p className="mt-0.5 truncate text-xs text-gray-500">
                        {item.kategori || 'Tanpa kategori'}
                        {item.barcode ? ` · ${item.barcode}` : ''}
                      </p>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="text-xs text-gray-500">
                          Stok <b className="text-gray-900">{item.stokTidakTerbatas ? '∞' : item.jumlah}</b> {item.satuanDasar}
                        </span>
                        <StockStatusBadge status={item.status} unlimited={item.stokTidakTerbatas} />
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-300" />
                  </button>
                ))}
              </div>

              {/* Desktop: tabel */}
              <div className="hidden overflow-hidden rounded-lg border border-gray-200 bg-[#fdfbf7] md:block">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-[#f5f2ec] border-b border-gray-200">
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Produk</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Kategori</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Stok</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Minimum</th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase">Status</th>
                      {canManage && (
                        <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Aksi</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {stockData.items.map((item) => (
                      <tr
                        key={item.produkId}
                        onClick={() => setDetailItem(item)}
                        className="cursor-pointer hover:bg-[#f5f2ec]"
                        title="Tekan untuk melihat detail stok"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="min-w-0">
                              <p className="font-medium text-gray-900">{item.namaProduk}</p>
                              {item.barcode && (
                                <p className="text-xs text-gray-500 font-mono">{item.barcode}</p>
                              )}
                            </div>
                            <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-300" />
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-500">{item.kategori || '-'}</td>
                        <td className="px-4 py-3 text-right">
                          <span className="font-semibold text-gray-900">{item.stokTidakTerbatas ? '∞' : item.jumlah}</span>
                          <span className="text-sm text-gray-500 ml-1">{item.satuanDasar}</span>
                        </td>
                        <td className="px-4 py-3 text-right text-sm text-gray-500">
                          {item.stokMinimum} {item.satuanDasar}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <StockStatusBadge status={item.status} unlimited={item.stokTidakTerbatas} />
                        </td>
                        {canManage && (
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1" onClick={(event) => event.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => handleOpenAdjustment(item, 'ADJUSTMENT_PLUS')}
                              className="p-1.5 text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                              title="Tambah Stok"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenAdjustment(item, 'ADJUSTMENT_MINUS')}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title="Kurang Stok"
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenAdjustment(item, 'OPNAME')}
                              className="p-1.5 text-purple-600 hover:bg-purple-50 rounded-lg transition-colors"
                              title="Stok Opname"
                            >
                              <ClipboardList className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </div>
            </>
          )}

          {/* Pagination stok */}
          {stockData?.meta && (
            <Pagination
              page={page}
              totalPages={stockData.meta.totalPages}
              total={stockData.meta.total}
              limit={STOCK_LIMIT}
              label="item stok"
              onPage={setPage}
            />
          )}
        </>
      ) : (
        /* Mutations Tab */
        <>
          {isMutationsLoading ? (
            <TableSkeleton rows={6} />
          ) : !mutationsData?.mutations.length ? (
            <div className="bg-[#fdfbf7] rounded-lg border border-gray-200 p-8 text-center">
              <ClipboardList className="h-12 w-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">Belum ada riwayat mutasi</p>
            </div>
          ) : (
            <div className="bg-[#fdfbf7] rounded-lg border border-gray-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-[#f5f2ec] border-b border-gray-200">
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Waktu</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Produk</th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase">Tipe</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Jumlah</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Stok Akhir</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Keterangan</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">User</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {mutationsData.mutations.map((m) => (
                      <tr key={m.id} className="hover:bg-[#f5f2ec]">
                        <td className="px-4 py-3 text-sm text-gray-500">
                          {new Date(m.createdAt).toLocaleString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-gray-900 text-sm">{m.namaProduk}</p>
                        </td>
                        <td className="px-4 py-3 text-center"><MutationTypeBadge tipe={m.tipe} /></td>
                        <td className="px-4 py-3 text-right">
                          <span className={`font-medium ${m.jumlah >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {m.jumlah >= 0 ? '+' : ''}{m.jumlah}
                          </span>
                          <span className="text-sm text-gray-500 ml-1">{m.satuanDasar}</span>
                        </td>
                        <td className="px-4 py-3 text-right text-sm text-gray-900">
                          {m.jumlahSesudah} {m.satuanDasar}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-500 max-w-[200px] truncate">
                          {m.keterangan || '-'}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-500">{m.namaUser}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Pagination mutasi */}
          {mutationsData?.meta && (
            <Pagination
              page={mutationPage}
              totalPages={mutationsData.meta.totalPages}
              total={mutationsData.meta.total}
              limit={MUTATION_LIMIT}
              label="mutasi"
              onPage={setMutationPage}
            />
          )}
        </>
      )}

      {/* Adjustment Dialog */}
      {canManage && isAdjustmentOpen && selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 overflow-y-auto">
          <div className="fixed inset-0 bg-black/50" onClick={() => !adjustmentMutation.isPending && setIsAdjustmentOpen(false)} />
          <div className="relative bg-[#fdfbf7] rounded-xl shadow-xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-gray-200">
              <h3 className="text-lg font-semibold text-gray-900">Adjustment Stok</h3>
              <p className="text-sm text-gray-500 mt-1">{selectedProduct.namaProduk}</p>
            </div>
            <div className="px-6 py-4 space-y-4">
              {/* Current Stock */}
              <div className="bg-[#f5f2ec] rounded-lg p-3">
                <p className="text-sm text-gray-500">Stok Saat Ini</p>
                <p className="text-2xl font-bold text-gray-900">
                  {selectedProduct.jumlah} <span className="text-sm font-normal text-gray-500">{selectedProduct.satuanDasar}</span>
                </p>
              </div>

              {/* Adjustment Type */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Tipe Adjustment</label>
                <div className="grid grid-cols-2 gap-2">
                  {ADJUSTMENT_TYPES.map((type) => (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => {
                        setAdjustmentType(type.value);
                        if (type.value === 'OPNAME') {
                          setAdjustmentQty(selectedProduct.jumlah);
                        } else {
                          setAdjustmentQty(0);
                        }
                      }}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-colors ${
                        adjustmentType === type.value
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-gray-200 text-gray-600 hover:bg-[#f5f2ec]'
                      }`}
                    >
                      <type.icon className="h-4 w-4" />
                      {type.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quantity */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {adjustmentType === 'OPNAME' ? 'Stok Aktual' : 'Jumlah'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={adjustmentQty}
                    onChange={(e) => setAdjustmentQty(Number(e.target.value))}
                    min={0}
                    className="flex-1 px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  />
                  <span className="text-sm text-gray-500">{selectedProduct.satuanDasar}</span>
                </div>
                {adjustmentType === 'OPNAME' && adjustmentQty !== selectedProduct.jumlah && (
                  <p className="text-sm text-amber-600 mt-1">
                    Selisih: {adjustmentQty - selectedProduct.jumlah > 0 ? '+' : ''}{adjustmentQty - selectedProduct.jumlah} {selectedProduct.satuanDasar}
                  </p>
                )}
              </div>

              {/* Note */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Keterangan <span className="text-gray-400">(opsional)</span>
                </label>
                <textarea
                  value={adjustmentNote}
                  onChange={(e) => setAdjustmentNote(e.target.value)}
                  placeholder="Alasan adjustment..."
                  rows={2}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-200 bg-[#f5f2ec] flex justify-end gap-3 rounded-b-xl">
              <button
                type="button"
                onClick={() => setIsAdjustmentOpen(false)}
                disabled={adjustmentMutation.isPending}
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-[#ece8df] rounded-lg transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSubmitAdjustment}
                disabled={adjustmentMutation.isPending}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary hover:bg-primary/90 rounded-lg transition-colors disabled:opacity-50"
              >
                {adjustmentMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Opname massal: hitung fisik banyak produk sekaligus */}
      <OpnameMassalDialog open={isOpnameOpen} onClose={() => setIsOpnameOpen(false)} />

      {/* Detail stok + riwayat mutasi produk (klik baris/kartu) */}
      {detailItem && (
        <StockDetailDialog
          item={detailItem}
          canManage={canManage}
          onClose={() => setDetailItem(null)}
          onAdjust={handleOpenAdjustment}
        />
      )}
    </div>
  );
}
