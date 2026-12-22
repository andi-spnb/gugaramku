'use client';

import { useState } from 'react';
import {
  Plus,
  FolderOpen,
  Loader2,
  Pencil,
  Trash2,
  Package,
  ChevronRight,
  X,
} from 'lucide-react';
import {
  useCategories,
  useCreateCategory,
  useUpdateCategory,
  useDeleteCategory,
  useReorderCategories,
  useProducts,
} from '@/hooks/use-api';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from 'sonner';
import { useIsAdmin } from '@/hooks/use-auth';
import type { Kategori } from '@/types';

interface KategoriDetailProps {
  kategori: Kategori;
  onClose: () => void;
}

/**
 * Detail satu kategori: info kategori + produk yang memakainya.
 * Komponen terpisah supaya useProducts hanya berjalan saat detail dibuka.
 */
function KategoriDetailDialog({ kategori, onClose }: KategoriDetailProps) {
  const { data, isLoading } = useProducts({ kategoriId: kategori.id, limit: 50 });
  const products = data?.products ?? [];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />
      <div className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-[#fdfbf7] shadow-xl sm:rounded-xl">
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-primary/10">
              <FolderOpen className="h-5 w-5 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-semibold text-gray-900">{kategori.nama}</p>
              <p className="mt-0.5 text-xs text-gray-500">Urutan ke-{kategori.urutan}</p>
            </div>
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
          <div className="rounded-lg bg-[#f5f2ec] p-3">
            <p className="text-xs text-gray-500">Deskripsi</p>
            <p className="mt-0.5 text-sm text-gray-900">{kategori.deskripsi || 'Belum ada deskripsi'}</p>
          </div>

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
              <Package className="h-3.5 w-3.5" />
              Produk di kategori ini ({kategori.jumlahProduk ?? products.length})
            </p>
            {isLoading ? (
              <div className="flex justify-center py-6">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
              </div>
            ) : !products.length ? (
              <p className="rounded-lg border border-gray-200 p-4 text-center text-sm text-gray-500">
                Belum ada produk di kategori ini
              </p>
            ) : (
              <div className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                {products.map((produk) => (
                  <div key={produk.id} className="flex items-center justify-between gap-3 p-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-gray-900">{produk.nama}</p>
                      <p className="truncate text-xs text-gray-500">
                        {produk.barcode ? `Barcode ${produk.barcode}` : 'Tanpa barcode'}
                        {` · satuan ${produk.satuanDasar}`}
                      </p>
                    </div>
                    {!produk.isActive && (
                      <span className="flex-shrink-0 rounded-full bg-[#ece8df] px-2 py-0.5 text-[10px] font-medium text-gray-500">
                        Nonaktif
                      </span>
                    )}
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

export function KategoriPage() {
  // KASIR hanya boleh melihat kategori; tambah/edit/hapus/urutkan khusus OWNER & ADMIN_CABANG
  const canManage = useIsAdmin();
  // Dialog states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Kategori | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<Kategori | null>(null);
  // Kategori yang sedang dibuka detailnya (klik baris/kartu)
  const [detailKategori, setDetailKategori] = useState<Kategori | null>(null);
  
  // Form state
  const [formNama, setFormNama] = useState('');
  const [formDeskripsi, setFormDeskripsi] = useState('');

  // Fetch data
  const { data: kategoris, isLoading, isError } = useCategories();
  
  // Mutations
  const createMutation = useCreateCategory();
  const updateMutation = useUpdateCategory();
  const deleteMutation = useDeleteCategory();
  const reorderMutation = useReorderCategories();

  const handleAddCategory = () => {
    setEditingCategory(null);
    setFormNama('');
    setFormDeskripsi('');
    setIsFormOpen(true);
  };

  const handleEditCategory = (category: Kategori) => {
    setEditingCategory(category);
    setFormNama(category.nama);
    setFormDeskripsi(category.deskripsi || '');
    setIsFormOpen(true);
  };

  const handleDeleteCategory = (category: Kategori) => {
    setDeletingCategory(category);
  };

  const handleSubmitForm = async () => {
    if (!formNama.trim()) {
      toast.error('Nama kategori harus diisi');
      return;
    }

    try {
      if (editingCategory) {
        await updateMutation.mutateAsync({
          id: editingCategory.id,
          nama: formNama.trim(),
          deskripsi: formDeskripsi.trim() || undefined,
        });
        toast.success('Kategori berhasil diperbarui');
      } else {
        await createMutation.mutateAsync({
          nama: formNama.trim(),
          deskripsi: formDeskripsi.trim() || undefined,
        });
        toast.success('Kategori berhasil ditambahkan');
      }
      setIsFormOpen(false);
      setEditingCategory(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal menyimpan kategori');
    }
  };

  const confirmDelete = async () => {
    if (!deletingCategory) return;

    try {
      await deleteMutation.mutateAsync(deletingCategory.id);
      toast.success('Kategori berhasil dihapus');
      setDeletingCategory(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal menghapus kategori');
    }
  };

  const handleMoveUp = async (index: number) => {
    if (!kategoris || index === 0) return;
    
    const newOrders = kategoris.map((k, i) => ({
      id: k.id,
      urutan: i === index ? kategoris[i - 1].urutan : i === index - 1 ? kategoris[i].urutan : k.urutan,
    }));
    
    // Swap urutan values
    const temp = newOrders[index].urutan;
    newOrders[index].urutan = newOrders[index - 1].urutan;
    newOrders[index - 1].urutan = temp;

    try {
      await reorderMutation.mutateAsync(newOrders);
    } catch (error) {
      toast.error('Gagal mengubah urutan');
    }
  };

  const handleMoveDown = async (index: number) => {
    if (!kategoris || index === kategoris.length - 1) return;
    
    const newOrders = kategoris.map((k, i) => ({
      id: k.id,
      urutan: i === index ? kategoris[i + 1].urutan : i === index + 1 ? kategoris[i].urutan : k.urutan,
    }));
    
    // Swap urutan values  
    const temp = newOrders[index].urutan;
    newOrders[index].urutan = newOrders[index + 1].urutan;
    newOrders[index + 1].urutan = temp;

    try {
      await reorderMutation.mutateAsync(newOrders);
    } catch (error) {
      toast.error('Gagal mengubah urutan');
    }
  };

  const isFormLoading = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Kategori</h1>
          <p className="text-sm text-gray-500 mt-1">
            Kelola kategori untuk mengelompokkan produk
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={handleAddCategory}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors font-medium"
          >
            <Plus className="h-5 w-5" />
            Tambah Kategori
          </button>
        )}
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 text-primary animate-spin" />
        </div>
      ) : isError ? (
        <div className="bg-[#fdfbf7] rounded-lg border border-gray-200 p-8 text-center">
          <FolderOpen className="h-12 w-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500">Gagal memuat data kategori</p>
          <p className="text-sm text-gray-400 mt-1">Silakan coba lagi nanti</p>
        </div>
      ) : !kategoris?.length ? (
        <div className="bg-[#fdfbf7] rounded-lg border border-gray-200 p-8 text-center">
          <FolderOpen className="h-12 w-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500">Belum ada kategori</p>
          <p className="text-sm text-gray-400 mt-1">
            {canManage
              ? 'Tambahkan kategori untuk mengelompokkan produk'
              : 'Kategori belum dibuat oleh admin'}
          </p>
          {canManage && (
            <button
              type="button"
              onClick={handleAddCategory}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors text-sm font-medium"
            >
              <Plus className="h-4 w-4" />
              Tambah Kategori
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Mobile: kartu, seluruh kartu bisa ditekan */}
          <div className="space-y-2 md:hidden">
            {kategoris.map((kategori) => (
              <button
                key={kategori.id}
                type="button"
                onClick={() => setDetailKategori(kategori)}
                className="flex w-full min-h-[44px] items-center gap-3 rounded-xl border border-gray-200 bg-[#fdfbf7] p-3 text-left shadow-sm active:bg-[#f5f2ec]"
              >
                <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <FolderOpen className="h-4 w-4 text-primary" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-gray-900">{kategori.nama}</p>
                  <p className="mt-0.5 truncate text-xs text-gray-500">
                    {kategori.deskripsi || 'Tanpa deskripsi'}
                    {typeof kategori.jumlahProduk === 'number' ? ` · ${kategori.jumlahProduk} produk` : ''}
                  </p>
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
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-12">
                    #
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Nama Kategori
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Deskripsi
                  </th>
                  <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider w-24">
                    Urutan
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider w-32">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {kategoris.map((kategori, index) => (
                  <tr
                    key={kategori.id}
                    onClick={() => setDetailKategori(kategori)}
                    className="cursor-pointer hover:bg-[#f5f2ec]"
                    title="Tekan untuk melihat detail kategori"
                  >
                    <td className="px-4 py-3 text-sm text-gray-500">
                      {index + 1}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 bg-primary/10 rounded-lg flex items-center justify-center">
                          <FolderOpen className="h-4 w-4 text-primary" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-gray-900">{kategori.nama}</p>
                          {typeof kategori.jumlahProduk === 'number' && (
                            <p className="text-xs text-gray-500">{kategori.jumlahProduk} produk</p>
                          )}
                        </div>
                        <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-300" />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-500">
                      {kategori.deskripsi || '-'}
                    </td>
                    <td className="px-4 py-3" onClick={(event) => event.stopPropagation()}>
                      <div className="flex items-center justify-center gap-1">
                        {canManage && (
                        <>
                        <button
                          type="button"
                          onClick={() => handleMoveUp(index)}
                          disabled={index === 0 || reorderMutation.isPending}
                          className="flex h-9 w-9 items-center justify-center rounded text-gray-400 hover:bg-[#ece8df] hover:text-gray-600 disabled:cursor-not-allowed disabled:opacity-30"
                          title="Pindah ke atas"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveDown(index)}
                          disabled={index === kategoris.length - 1 || reorderMutation.isPending}
                          className="flex h-9 w-9 items-center justify-center rounded text-gray-400 hover:bg-[#ece8df] hover:text-gray-600 disabled:cursor-not-allowed disabled:opacity-30"
                          title="Pindah ke bawah"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                        </button>
                        </>
                        )}
                        {!canManage && <span className="text-xs text-gray-400">-</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(event) => event.stopPropagation()}>
                      {canManage ? (
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleEditCategory(kategori)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-primary/10 hover:text-primary"
                          title="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(kategori)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-red-50 hover:text-red-500"
                          title="Hapus"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      ) : (
                        <span className="text-xs text-gray-400">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}

      {/* Detail kategori + daftar produknya (klik baris/kartu) */}
      {detailKategori && (
        <KategoriDetailDialog kategori={detailKategori} onClose={() => setDetailKategori(null)} />
      )}

      {/* Form Dialog */}
      {canManage && isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 overflow-y-auto">
          <div className="fixed inset-0 bg-black/50" onClick={() => !isFormLoading && setIsFormOpen(false)} />
          <div className="relative bg-[#fdfbf7] rounded-xl shadow-xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-gray-200">
              <h3 className="text-lg font-semibold text-gray-900">
                {editingCategory ? 'Edit Kategori' : 'Tambah Kategori'}
              </h3>
            </div>
            <div className="px-6 py-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Nama Kategori <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  placeholder="Contoh: Makanan Ringan"
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Deskripsi <span className="text-gray-400">(opsional)</span>
                </label>
                <textarea
                  value={formDeskripsi}
                  onChange={(e) => setFormDeskripsi(e.target.value)}
                  placeholder="Deskripsi singkat kategori"
                  rows={3}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-200 bg-[#f5f2ec] flex justify-end gap-3 rounded-b-xl">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                disabled={isFormLoading}
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-[#ece8df] rounded-lg transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSubmitForm}
                disabled={isFormLoading}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary hover:bg-primary/90 rounded-lg transition-colors disabled:opacity-50"
              >
                {isFormLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingCategory ? 'Simpan' : 'Tambah'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {canManage && (
      <ConfirmDialog
        open={!!deletingCategory}
        onClose={() => setDeletingCategory(null)}
        onConfirm={confirmDelete}
        title="Hapus Kategori?"
        description={`Anda akan menghapus kategori "${deletingCategory?.nama}". Kategori tidak dapat dihapus jika masih memiliki produk.`}
        confirmText="Ya, Hapus"
        cancelText="Batal"
        variant="danger"
        isLoading={deleteMutation.isPending}
      />
      )}
    </div>
  );
}
