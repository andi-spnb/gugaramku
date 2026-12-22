'use client';

import { useEffect, useState } from 'react';
import { Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { usePriceLevels, useSavePriceLevel } from '@/hooks/use-api';
import type { PriceLevel } from '@/lib/api';
import { MAX_PRICE_LEVEL } from '@/lib/constants/price-levels';

/**
 * Tab pengaturan tingkatan harga:
 * - Rename label tiap tingkat (mis. "Eceran" -> "A1. E")
 * - Ganti warna badge
 * - Tambah tingkat baru (5, 6, ... sampai MAX_PRICE_LEVEL)
 * Perubahan langsung tersimpan per tingkat (PUT/POST), tidak perlu "Simpan" global.
 */
export function PengaturanHargaTab() {
  const { data: levels, isLoading } = usePriceLevels();
  const saveMutation = useSavePriceLevel();

  // Draft label per tingkat; disimpan saat klik tombol per baris.
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [showAddForm, setShowAddForm] = useState(false);
  const [newNama, setNewNama] = useState('');
  const [newTingkat, setNewTingkat] = useState<number | null>(null);

  // Sinkronkan draft ketika data DB berubah (dan belum ada editan pending).
  useEffect(() => {
    if (!levels) return;
    setDrafts((prev) => {
      const next: Record<number, string> = {};
      for (const l of levels) {
        next[l.tingkat] = prev[l.tingkat] ?? l.nama;
      }
      return next;
    });
    // Tingkat berikutnya yang bisa ditambah
    const maxTingkat = levels.length ? Math.max(...levels.map((l) => l.tingkat)) : 0;
    setNewTingkat(maxTingkat + 1 <= MAX_PRICE_LEVEL ? maxTingkat + 1 : null);
  }, [levels]);

  const handleSave = (level: PriceLevel) => {
    const nama = (drafts[level.tingkat] ?? level.nama).trim();
    if (!nama) {
      toast.error('Nama tingkat tidak boleh kosong');
      return;
    }
    if (nama === level.nama) {
      toast.info('Tidak ada perubahan');
      return;
    }
    saveMutation.mutate(
      { tingkat: level.tingkat, nama, warna: level.warna },
      {
        onSuccess: () => toast.success(`Tingkat ${level.tingkat} diperbarui menjadi "${nama}"`),
        onError: (e) => toast.error(e.message),
      }
    );
  };

  const handleAdd = () => {
    const tingkat = newTingkat;
    const nama = newNama.trim();
    if (!tingkat || !nama) {
      toast.error('Isi nomor tingkat dan nama tingkat');
      return;
    }
    if (levels?.some((l) => l.tingkat === tingkat)) {
      toast.error(`Tingkat ${tingkat} sudah ada`);
      return;
    }
    saveMutation.mutate(
      { tingkat, nama },
      {
        onSuccess: () => {
          toast.success(`Tingkat ${tingkat} (${nama}) ditambahkan`);
          setNewNama('');
          setShowAddForm(false);
        },
        onError: (e) => toast.error(e.message),
      }
    );
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 text-primary animate-spin" />
      </div>
    );
  }

  const nextTingkat = levels?.length ? Math.max(...levels.map((l) => l.tingkat)) + 1 : 5;
  const canAdd = nextTingkat <= MAX_PRICE_LEVEL;

  return (
    <div className="p-6 space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-gray-900">Tingkatan Harga</h2>
        <p className="mt-0.5 text-xs text-gray-500">
          Ubah nama tingkatan harga (mis. &quot;Eceran&quot; jadi &quot;A1. E&quot;) atau tambah
          tingkatan baru. Nama baru langsung tampil di kasir dan form produk.
        </p>
      </div>

      {/* Daftar tingkat */}
      <div className="space-y-2">
        {(levels || []).map((level) => (
          <div
            key={level.tingkat}
            className="flex flex-col gap-2 rounded-lg border border-gray-200 p-3 sm:flex-row sm:items-center"
          >
            <span
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
              style={{ backgroundColor: level.warna }}
            >
              H{level.tingkat}
            </span>
            <div className="flex-1">
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-gray-500">
                Nama Tingkat {level.tingkat}
              </label>
              <input
                type="text"
                value={drafts[level.tingkat] ?? level.nama}
                onChange={(e) =>
                  setDrafts((prev) => ({ ...prev, [level.tingkat]: e.target.value }))
                }
                maxLength={50}
                placeholder={`Contoh: Tingkat ${level.tingkat}`}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <button
              type="button"
              onClick={() => handleSave(level)}
              disabled={saveMutation.isPending}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-50 sm:w-auto"
            >
              {saveMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Simpan
            </button>
          </div>
        ))}
      </div>

      {/* Tambah tingkat baru */}
      {canAdd && !showAddForm && (
        <button
          type="button"
          onClick={() => setShowAddForm(true)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-dashed border-gray-300 px-3 text-sm font-medium text-gray-600 hover:border-primary hover:text-primary"
        >
          <Plus className="h-4 w-4" />
          Tambah Tingkat {nextTingkat}
        </button>
      )}

      {canAdd && showAddForm && (
        <div className="rounded-lg border border-gray-200 bg-[#f5f2ec] p-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="w-full sm:w-24">
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-gray-500">
                Tingkat
              </label>
              <input
                type="number"
                min={1}
                max={MAX_PRICE_LEVEL}
                value={newTingkat ?? ''}
                onChange={(e) => setNewTingkat(Number(e.target.value) || null)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <div className="flex-1">
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-gray-500">
                Nama Tingkat Baru
              </label>
              <input
                type="text"
                value={newNama}
                onChange={(e) => setNewNama(e.target.value)}
                maxLength={50}
                placeholder="Contoh: A1. E / Member / Agen"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleAdd}
                disabled={saveMutation.isPending}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-50"
              >
                {saveMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Tambah
              </button>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-600 hover:bg-[#ece8df]"
              >
                <Trash2 className="h-4 w-4" />
                Batal
              </button>
            </div>
          </div>
        </div>
      )}

      {!canAdd && (
        <p className="text-xs text-gray-400">
          Batas maksimal {MAX_PRICE_LEVEL} tingkatan harga tercapai.
        </p>
      )}
    </div>
  );
}
