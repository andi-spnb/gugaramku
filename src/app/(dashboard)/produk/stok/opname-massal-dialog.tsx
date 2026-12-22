'use client';

import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Loader2, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { useBulkStockOpname, useStock } from '@/hooks/use-api';

interface OpnameMassalDialogProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Opname massal: hitung fisik banyak produk sekaligus.
 * Nilai yang disimpan adalah stok absolut hasil hitung, bukan penambahan.
 */
export function OpnameMassalDialog({ open, onClose }: OpnameMassalDialogProps) {
  const [search, setSearch] = useState('');
  // Nilai mentah ketikan kasir per produk (string supaya kolom bisa kosong)
  const [values, setValues] = useState<Record<string, string>>({});
  const [keterangan, setKeterangan] = useState('');

  const { data, isLoading } = useStock({ search: search.trim() || undefined, limit: 200 });
  const products = useMemo(() => data?.items ?? [], [data]);
  const bulkOpnameMutation = useBulkStockOpname();

  // Isi awal kolom = stok sistem saat ini (hanya sekali per produk)
  useEffect(() => {
    if (!open || !products.length) return;
    setValues((prev) => {
      const next = { ...prev };
      products.forEach((item) => {
        if (next[item.produkId] === undefined) {
          next[item.produkId] = String(item.jumlah);
        }
      });
      return next;
    });
  }, [open, products]);

  // Reset saat dialog dibuka ulang
  useEffect(() => {
    if (!open) {
      setValues({});
      setSearch('');
      setKeterangan('');
    }
  }, [open]);

  const changes = useMemo(
    () =>
      products
        .map((item) => {
          const raw = values[item.produkId];
          const fisik = raw === undefined || raw === '' ? null : Number(raw);
          if (fisik === null || Number.isNaN(fisik)) return null;
          if (fisik === item.jumlah) return null;
          return { item, fisik, selisih: fisik - item.jumlah };
        })
        .filter((c): c is { item: (typeof products)[number]; fisik: number; selisih: number } => c !== null),
    [products, values]
  );

  const handleSave = async () => {
    if (!changes.length) {
      toast.error('Belum ada produk yang stoknya berubah');
      return;
    }
    if (changes.some((c) => c.fisik < 0)) {
      toast.error('Stok fisik tidak boleh negatif');
      return;
    }

    const konfirmasi = window.confirm(
      `Simpan opname untuk ${changes.length} produk? Stok sistem akan diganti sesuai hasil hitung fisik.`
    );
    if (!konfirmasi) return;

    try {
      const result = await bulkOpnameMutation.mutateAsync({
        items: changes.map((c) => ({ produkId: c.item.produkId, jumlahFisik: c.fisik })),
        keterangan: keterangan.trim() || undefined,
      });
      toast.success(`Opname tersimpan untuk ${result.updated} produk`);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal menyimpan opname');
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />
      <div className="relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-[#fdfbf7] shadow-xl sm:max-w-2xl sm:rounded-xl">
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-200 px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-purple-100">
              <ClipboardList className="h-5 w-5 text-purple-700" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-gray-900">Opname Massal</h2>
              <p className="mt-0.5 text-xs text-gray-500">
                Isi stok fisik hasil hitung. Yang disimpan adalah nilai absolut, bukan penambahan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="-mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-[#ece8df]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Search */}
        <div className="shrink-0 border-b border-gray-100 px-4 py-3 sm:px-6">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama produk atau barcode"
              className="w-full rounded-lg border border-gray-300 py-2.5 pl-9 pr-3 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : !products.length ? (
            <p className="py-10 text-center text-sm text-gray-500">Tidak ada produk yang cocok</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {products.map((item) => {
                const raw = values[item.produkId];
                const fisik = raw === '' || raw === undefined ? null : Number(raw);
                const selisih = fisik === null || Number.isNaN(fisik) ? 0 : fisik - item.jumlah;
                return (
                  <div key={item.produkId} className="flex items-center gap-3 px-4 py-2.5 sm:px-6">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900">{item.namaProduk}</p>
                      <p className="truncate text-xs text-gray-500">
                        Sistem: {item.jumlah} {item.satuanDasar}
                        {item.barcode ? ` · ${item.barcode}` : ''}
                      </p>
                    </div>

                    <input
                      type="number"
                      min={0}
                      inputMode="decimal"
                      value={raw ?? ''}
                      onChange={(e) => setValues((prev) => ({ ...prev, [item.produkId]: e.target.value }))}
                      aria-label={`Stok fisik ${item.namaProduk}`}
                      className="w-24 shrink-0 rounded-lg border border-gray-300 px-2 py-1.5 text-right text-sm tabular-nums focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                    />

                    <span
                      className={`w-16 shrink-0 text-right text-xs font-medium tabular-nums ${
                        selisih > 0 ? 'text-green-600' : selisih < 0 ? 'text-red-600' : 'text-gray-400'
                      }`}
                    >
                      {selisih === 0 ? '=' : `${selisih > 0 ? '+' : ''}${selisih}`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 space-y-3 border-t border-gray-200 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6">
          <input
            type="text"
            value={keterangan}
            onChange={(e) => setKeterangan(e.target.value)}
            placeholder="Catatan opname (opsional), misal: stok akhir Desember"
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
          <div className="flex items-center justify-between gap-3">
            <p className={`text-xs ${changes.length ? 'text-gray-600' : 'text-gray-400'}`}>
              {changes.length ? `${changes.length} produk berubah` : 'Belum ada perubahan'}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={bulkOpnameMutation.isPending}
                className="min-h-[44px] rounded-lg px-4 text-sm font-medium text-gray-700 hover:bg-[#ece8df] disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={bulkOpnameMutation.isPending || !changes.length}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-50"
              >
                {bulkOpnameMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Simpan Opname
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
