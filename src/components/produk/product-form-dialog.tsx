'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { X, Plus, Trash2, Loader2, Info, ChevronDown, Wand2, Camera, AlertCircle } from 'lucide-react';
import { useCategories, useCreateProduct, useUpdateProduct, useCreateCategory, usePriceLevels } from '@/hooks/use-api';
import { checkProductBarcode } from '@/lib/api';
import { setHargaTingkat } from '@/lib/constants/price-levels';
import { CameraScanDialog } from '@/components/kasir/camera-scan-dialog';
import { useKeyboardRecovery } from '@/hooks/use-keyboard-recovery';
import { armKeyboardRecovery, blurActiveEditable } from '@/lib/mobile-keyboard';
import { generateInternalBarcode } from '@/lib/barcode';
import { toast } from 'sonner';
import { formatRupiah } from '@/lib/utils';
import type { ProdukWithDetails } from '@/types';

const formatAngka = (n: number) => new Intl.NumberFormat('id-ID').format(n);

/** Ambil harga satu tingkat dari JSON hargaTingkat (tingkat 5+). */
function parseHargaTingkat(json: string | null | undefined, tingkat: number): number {
  try {
    const parsed = json ? (JSON.parse(json) as Record<string, number>) : {};
    const v = Number(parsed[String(tingkat)]);
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

interface SatuanForm {
  id: string;
  namaSatuan: string;
  konversi: number;
  /** Modal khusus satuan ini (biaya beli per satuan tsb). 0 = fallback modal dasar x konversi. */
  hargaModal: number;
  harga1: number;
  /** Harga H2 Grosir (qty >= minQtyGrosir); 0 = fallback harga2 */
  hargaGrosir: number;
  /** Batas qty (satuan dasar) untuk H2 Grosir; 0 = nonaktif */
  minQtyGrosir: number;
  harga2: number;
  harga3: number;
  harga4: number;
  /** JSON string tingkat 5+: {"5": 25000, "6": 24000} */
  hargaTingkat?: string | null;
  isDefault: boolean;
}

interface ProductFormDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  product?: ProdukWithDetails | null;
  /** Produk sumber saat membuat salinan (varian baru). */
  duplicateFrom?: ProdukWithDetails | null;
}

/** Saran satuan yang sering dipakai warung/toko kelontong. */
const SATUAN_PRESETS = ['pcs', 'kg', 'gram', 'liter', 'ml', 'butir', 'ikat', 'bungkus', 'dus', 'pack'];

/** Input harga dengan pemisah ribuan otomatis (1000 -> 1.000) dan prefix Rp tetap terlihat. */
function PriceInput({
  value,
  onChange,
  placeholder = '0',
  className = '',
  ariaLabel,
}: {
  value: number;
  onChange: (value: number) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}) {
  const display = value ? new Intl.NumberFormat('id-ID').format(value) : '';
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400">
        Rp
      </span>
      <input
        type="text"
        inputMode="numeric"
        aria-label={ariaLabel}
        value={display}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '');
          onChange(digits ? Number(digits) : 0);
        }}
        placeholder={placeholder}
        className={`${className} pl-8 tabular-nums`}
      />
    </div>
  );
}

/**
 * Indikator untung/rugi per tingkatan harga.
 * `price` adalah harga efektif (harga kosong sudah dijatuhkan ke tingkat sebelumnya),
 * `cost` adalah harga modal x konversi satuan.
 */
function ProfitIndicator({
  price,
  cost,
  isFallback = false,
  fallbackLabel,
}: {
  price: number;
  cost: number;
  /** Kolom harga opsional dikosongkan: tampilkan label pengganti, bukan margin. */
  isFallback?: boolean;
  fallbackLabel?: string;
}) {
  if (isFallback) {
    return <span className="text-[11px] text-gray-400">{fallbackLabel ?? '-'}</span>;
  }

  if (!price || !cost) {
    return <span className="text-[11px] text-transparent select-none">-</span>;
  }

  const margin = price - cost;
  const percent = Math.round((margin / cost) * 100);

  if (margin < 0) {
    return (
      <span
        className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-red-600"
        title={`Harga jual di bawah modal (${formatRupiah(cost)})`}
      >
        <X className="h-3 w-3 shrink-0" /> Rugi {formatRupiah(Math.abs(margin))} ({percent}%)
      </span>
    );
  }

  return (
    <span
      className="whitespace-nowrap text-[11px] font-medium text-green-700"
      title={`Untung ${formatRupiah(margin)} dari modal ${formatRupiah(cost)}`}
    >
      Untung {formatRupiah(margin)} ({percent}%)
    </span>
  );
}

const inputClass =
  'w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';

const labelClass = 'mb-1 block text-sm font-medium text-gray-700';

export function ProductFormDialog({
  open,
  onClose,
  onSuccess,
  product,
  duplicateFrom = null,
}: ProductFormDialogProps) {
  const isEdit = !!product;

  // Daftar tingkat harga dari DB (nama bisa diubah owner, jumlah bisa >4)
  const { data: dbPriceLevels } = usePriceLevels();
  const priceLevels = useMemo(() => {
    if (dbPriceLevels && dbPriceLevels.length > 0) return dbPriceLevels;
    return [
      { tingkat: 1, nama: 'Eceran', warna: '#3498db' },
      { tingkat: 2, nama: 'Grosir', warna: '#27ae60' },
      { tingkat: 3, nama: 'Reseller', warna: '#f39c12' },
      { tingkat: 4, nama: 'Distributor', warna: '#9b59b6' },
    ];
  }, [dbPriceLevels]);

  // Android WebView: pulihkan keyboard setelah kamera/scanner dipakai
  useKeyboardRecovery(open);

  // Form state
  const [barcode, setBarcode] = useState('');
  const [nama, setNama] = useState('');
  const [kategoriId, setKategoriId] = useState('');
  const [hargaModal, setHargaModal] = useState(0);
  const [satuanDasar, setSatuanDasar] = useState('');
  const [stokAwal, setStokAwal] = useState(0);
  const [stokMinimum, setStokMinimum] = useState(0);
  const [satuan, setSatuan] = useState<SatuanForm[]>([]);

  // New category dialog
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  // Barcode: cek duplikat ke server + scan kamera
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [isCheckingBarcode, setIsCheckingBarcode] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  // Fetch categories
  const { data: kategoris } = useCategories();
  const createProductMutation = useCreateProduct();
  const updateProductMutation = useUpdateProduct();
  const createCategoryMutation = useCreateCategory();

  const resetForm = () => {
    setBarcode('');
    setNama('');
    setKategoriId('');
    setHargaModal(0);
    setSatuanDasar('');
    setStokAwal(0);
    setStokMinimum(0);
    setSatuan([
      {
        id: `new-${Date.now()}`,
        namaSatuan: '',
        konversi: 1,
        hargaModal: 0,
        harga1: 0,
        hargaGrosir: 0,
        minQtyGrosir: 0,
        harga2: 0,
        harga3: 0,
        harga4: 0,
        isDefault: true,
      },
    ]);
  };

  // Initialize form when product changes
  useEffect(() => {
    setBarcodeError(null);
    if (product) {
      setBarcode(product.barcode || '');
      setNama(product.nama);
      setKategoriId(product.kategoriId || '');
      setHargaModal(Number(product.hargaModal));
      setSatuanDasar(product.satuanDasar);
      setStokAwal(Number(product.stok?.[0]?.jumlah) || 0);
      setStokMinimum(Number(product.stok?.[0]?.stokMinimum) || 0);
      setSatuan(
        product.produkSatuan?.map((s) => ({
          id: s.id,
          namaSatuan: s.namaSatuan,
          konversi: Number(s.konversi),
          // Data lama tanpa modal per satuan: isi dari rumus lama agar form
          // menampilkan angka yang sama dengan yang dipakai transaksi.
          hargaModal:
            Number(s.hargaModal) > 0
              ? Number(s.hargaModal)
              : Number(product.hargaModal) * (Number(s.konversi) || 1),
          harga1: Number(s.harga1),
          hargaGrosir: Number(s.hargaGrosir) || 0,
          minQtyGrosir: Number(s.minQtyGrosir) || 0,
          harga2: Number(s.harga2),
          harga3: Number(s.harga3),
          harga4: Number(s.harga4),
          hargaTingkat: s.hargaTingkat || null,
          isDefault: s.isDefault,
        })) || []
      );
    } else if (duplicateFrom) {
      // Salin produk: semua field ikut kecuali nama (diberi penanda) dan barcode
      // (unik, harus diisi sendiri). Stok awal 0 supaya stok sumber tidak berlipat.
      setBarcode('');
      setNama(`${duplicateFrom.nama} (salinan)`);
      setKategoriId(duplicateFrom.kategoriId || '');
      setHargaModal(Number(duplicateFrom.hargaModal));
      setSatuanDasar(duplicateFrom.satuanDasar);
      setStokAwal(0);
      setStokMinimum(Number(duplicateFrom.stok?.[0]?.stokMinimum) || 0);

      const sumber = duplicateFrom.produkSatuan || [];
      setSatuan(
        sumber.length
          ? sumber.map((s, index) => ({
              id: `new-${Date.now()}-${index}`,
              namaSatuan: s.namaSatuan,
              konversi: Number(s.konversi),
              hargaModal:
                Number(s.hargaModal) > 0
                  ? Number(s.hargaModal)
                  : Number(duplicateFrom.hargaModal) * (Number(s.konversi) || 1),
              harga1: Number(s.harga1),
              hargaGrosir: Number(s.hargaGrosir) || 0,
              minQtyGrosir: Number(s.minQtyGrosir) || 0,
              harga2: Number(s.harga2),
              harga3: Number(s.harga3),
              harga4: Number(s.harga4),
              hargaTingkat: s.hargaTingkat || null,
              isDefault: s.isDefault,
            }))
          : [
              {
                id: `new-${Date.now()}`,
                namaSatuan: duplicateFrom.satuanDasar || '',
                konversi: 1,
                hargaModal: Number(duplicateFrom.hargaModal) || 0,
                harga1: 0,
                hargaGrosir: 0,
                minQtyGrosir: 0,
                harga2: 0,
                harga3: 0,
                harga4: 0,
                isDefault: true,
              },
            ]
      );
    } else {
      resetForm();
    }
  }, [product, duplicateFrom, open]);

  const handleAddSatuan = () => {
    setSatuan([
      ...satuan,
      {
        id: `new-${Date.now()}`,
        namaSatuan: '',
        konversi: 1,
        hargaModal: 0,
        harga1: 0,
        hargaGrosir: 0,
        minQtyGrosir: 0,
        harga2: 0,
        harga3: 0,
        harga4: 0,
        isDefault: false,
      },
    ]);
  };

  const handleRemoveSatuan = (index: number) => {
    if (satuan.length <= 1) {
      toast.error('Minimal harus ada 1 satuan');
      return;
    }
    const newSatuan = satuan.filter((_, i) => i !== index);
    if (satuan[index].isDefault && newSatuan.length > 0) {
      newSatuan[0].isDefault = true;
    }
    setSatuan(newSatuan);
  };

  const handleSatuanChange = (
    index: number,
    field: keyof SatuanForm,
    value: string | number | boolean
  ) => {
    const newSatuan = [...satuan];

    if (field === 'isDefault' && value === true) {
      newSatuan.forEach((s, i) => {
        s.isDefault = i === index;
      });
    } else {
      const item = newSatuan[index];
      switch (field) {
        case 'namaSatuan':
          item.namaSatuan = value as string;
          break;
        case 'konversi':
        case 'hargaModal':
        case 'harga1':
        case 'hargaGrosir':
        case 'minQtyGrosir':
        case 'harga2':
        case 'harga3':
        case 'harga4':
          item[field] = value as number;
          break;
        case 'hargaTingkat':
          // Tingkat 5+ (JSON string dari setHargaTingkat). Tanpa case ini
          // harga tingkat 5+ tidak pernah tersimpan ke database.
          item.hargaTingkat = value as string;
          break;
        case 'isDefault':
          item.isDefault = value as boolean;
          break;
      }
    }

    // Auto-set satuanDasar from first satuan with konversi 1
    if (field === 'namaSatuan' || field === 'konversi') {
      const baseSatuan = newSatuan.find((s) => s.konversi === 1);
      if (baseSatuan) setSatuanDasar(baseSatuan.namaSatuan);
    }

    setSatuan(newSatuan);
  };

  const handleCreateCategory = async () => {
    if (!newCategoryName.trim()) return;
    try {
      const result = await createCategoryMutation.mutateAsync({ nama: newCategoryName.trim() });
      setKategoriId(result.id);
      setNewCategoryName('');
      setShowNewCategory(false);
      toast.success('Kategori berhasil ditambahkan');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal menambah kategori');
    }
  };

  /** Cek barcode ke server; mengembalikan pesan error bila sudah dipakai produk lain. */
  const verifyBarcode = useCallback(
    async (value: string): Promise<string | null> => {
      const code = value.trim();
      if (!code) return null;

      setIsCheckingBarcode(true);
      try {
        const response = await checkProductBarcode(code, product?.id);
        if (response.success && response.data?.exists) {
          return `Barcode sudah dipakai produk "${response.data.produk?.nama ?? 'lain'}"`;
        }
        return null;
      } catch {
        // Jaringan bermasalah: biarkan server tetap menolak saat simpan
        return null;
      } finally {
        setIsCheckingBarcode(false);
      }
    },
    [product?.id]
  );

  const handleBarcodeBlur = async () => {
    const message = await verifyBarcode(barcode);
    setBarcodeError(message);
  };

  const handleGenerateBarcode = async () => {
    // Ulangi bila hasil acak kebetulan sudah dipakai produk lain
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateInternalBarcode();
      const message = await verifyBarcode(code);
      if (!message) {
        setBarcode(code);
        setBarcodeError(null);
        return;
      }
    }
    toast.error('Gagal membuat barcode unik, coba lagi');
  };

  const handleCameraScan = (value: string) => {
    setIsCameraOpen(false);
    setBarcode(value);
    void verifyBarcode(value).then(setBarcodeError);
    // Android WebView kerap kehilangan koneksi keyboard setelah kamera dipakai.
    // Siapkan pemulihan supaya tap berikutnya ke kolom teks langsung memunculkan keyboard.
    armKeyboardRecovery();
  };

  /** Tutup kamera tanpa scan (mis. tombol X): lepas fokus elemen video. */
  const handleCameraClose = () => {
    setIsCameraOpen(false);
    blurActiveEditable();
    armKeyboardRecovery();
  };

  const validateForm = (): boolean => {
    if (barcodeError) {
      toast.error(barcodeError);
      return false;
    }
    if (!nama.trim()) {
      toast.error('Nama produk harus diisi');
      return false;
    }
    if (satuan.length === 0) {
      toast.error('Minimal harus ada 1 satuan');
      return false;
    }
    for (let i = 0; i < satuan.length; i++) {
      const s = satuan[i];
      if (!s.namaSatuan.trim()) {
        toast.error(`Nama satuan ke-${i + 1} harus diisi`);
        return false;
      }
      if (s.konversi <= 0) {
        toast.error(`Konversi satuan ${s.namaSatuan} harus lebih dari 0`);
        return false;
      }
      if (s.harga1 <= 0) {
        toast.error(`Harga eceran satuan ${s.namaSatuan} harus diisi`);
        return false;
      }
    }
    const satuanNames = satuan.map((s) => s.namaSatuan.toLowerCase());
    const uniqueNames = new Set(satuanNames);
    if (uniqueNames.size !== satuanNames.length) {
      toast.error('Nama satuan tidak boleh duplikat');
      return false;
    }
    return true;
  };

  const handleSubmit = async () => {
    if (!validateForm()) return;

    // Cek ulang tepat sebelum simpan: mencegah dua tab menyimpan barcode yang sama
    const duplicateMessage = await verifyBarcode(barcode);
    if (duplicateMessage) {
      setBarcodeError(duplicateMessage);
      toast.error(duplicateMessage);
      return;
    }

    // Harga efektif tiap tingkat (fallback berantai) untuk cek rugi.
    // Didefinisikan SEBELUM dipakai rugiRows — sebelumnya ada di bawah,
    // menyebabkan ReferenceError (TDZ) saat simpan: tombol terasa mati tanpa
    // toast maupun pesan error.
    const hargaEfektif = (s: (typeof satuan)[number], tingkat: number): number => {
      for (let t = tingkat; t >= 1; t--) {
        const v =
          t <= 4
            ? (s[`harga${t}` as 'harga1' | 'harga2' | 'harga3' | 'harga4'] ?? 0)
            : parseHargaTingkat(s.hargaTingkat, t);
        if (v > 0) return v;
      }
      return 0;
    };

    // Harga kosong mengikuti tingkat sebelumnya (sama seperti saat data dikirim),
    // jadi peringatan rugi mengecek semua tingkatan yang benar-benar dipakai.
    const rugiRows = satuan.filter((s) => {
      const cost = s.hargaModal || hargaModal * s.konversi;
      if (!(cost > 0)) return false;
      const efektif = priceLevels.map((level) => hargaEfektif(s, level.tingkat));
      return efektif.some((harga) => harga > 0 && harga < cost);
    });
    if (rugiRows.length > 0) {
      const ok = window.confirm(
        `Peringatan: ${rugiRows.length} satuan memiliki harga jual (salah satu tingkatan) di bawah harga modal. Tetap simpan produk?`
      );
      if (!ok) return;
    }

    const baseSatuan = satuan.find((s) => s.konversi === 1) || satuan[0];

    const data = {
      barcode: barcode.trim() || null,
      nama: nama.trim(),
      kategoriId: kategoriId || null,
      // Modal dasar disimpan sebagai fallback/kompatibilitas; modal yang
      // dipakai transaksi per satuan ada di satuan[].hargaModal.
      hargaModal,
      satuanDasar: baseSatuan.namaSatuan,
      stokAwal,
      stokMinimum,
      satuan: satuan.map((s) => ({
        namaSatuan: s.namaSatuan.toLowerCase(),
        konversi: s.konversi,
        hargaModal: s.hargaModal || hargaModal * s.konversi,
        harga1: s.harga1,
        hargaGrosir: s.hargaGrosir || 0,
        minQtyGrosir: s.minQtyGrosir || 0,
        harga2: s.harga2 || s.harga1,
        harga3: s.harga3 || s.harga2 || s.harga1,
        harga4: s.harga4 || s.harga3 || s.harga2 || s.harga1,
        // Tingkat 5+ disimpan sebagai JSON; null bila tidak dipakai
        hargaTingkat: s.hargaTingkat || null,
        isDefault: s.isDefault,
      })),
    };

    try {
      if (isEdit && product) {
        await updateProductMutation.mutateAsync({ id: product.id, ...data });
        toast.success('Produk berhasil diperbarui');
      } else {
        await createProductMutation.mutateAsync(data);
        toast.success('Produk berhasil ditambahkan');
      }
      onSuccess();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal menyimpan produk');
    }
  };

  const isLoading = createProductMutation.isPending || updateProductMutation.isPending;

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-start sm:overflow-y-auto sm:p-4">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />

      {/* Dialog: full-screen sheet di mobile, modal di desktop */}
      <div className="relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-[#fdfbf7] shadow-xl sm:my-6 sm:h-auto sm:max-h-[calc(100dvh-3rem)] sm:max-w-4xl sm:rounded-xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-gray-900 sm:text-lg">
              {isEdit ? 'Edit Produk' : duplicateFrom ? 'Salin Produk' : 'Tambah Produk Baru'}
            </h2>
            <p className="mt-0.5 text-xs text-gray-500">
              Kolom bertanda <span className="text-red-500">*</span> wajib diisi
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="-mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-[#ece8df] active:bg-gray-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 pb-6 sm:px-6">
          <div className="space-y-6">
            {/* Basic Info */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>
                  Nama Produk <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Contoh: Bawang Merah Lokal"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Barcode (opsional)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={barcode}
                    onChange={(e) => {
                      const value = e.target.value;
                      // Scanner hardware mengetik sekaligus (bukan satu per satu);
                      // setelah itu keyboard Android sering tidak mau muncul lagi.
                      if (value.length - barcode.length >= 4) armKeyboardRecovery();
                      setBarcode(value);
                      if (barcodeError) setBarcodeError(null);
                    }}
                    onBlur={() => void handleBarcodeBlur()}
                    placeholder="Scan atau ketik barcode"
                    aria-invalid={!!barcodeError}
                    aria-describedby={barcodeError ? 'barcode-error' : undefined}
                    className={`${inputClass} min-w-0 flex-1 ${
                      barcodeError ? 'border-red-400 focus:border-red-500 focus:ring-red-100' : ''
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setIsCameraOpen(true)}
                    title="Scan barcode dengan kamera"
                    aria-label="Scan barcode dengan kamera"
                    className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-lg border border-gray-300 text-gray-600 hover:bg-[#f5f2ec]"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleGenerateBarcode()}
                    disabled={isCheckingBarcode}
                    title="Buat barcode internal otomatis"
                    aria-label="Buat barcode otomatis"
                    className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-lg border border-gray-300 text-gray-600 hover:bg-[#f5f2ec] disabled:opacity-50"
                  >
                    {isCheckingBarcode ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Wand2 className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {barcodeError ? (
                  <p id="barcode-error" className="mt-1 flex items-start gap-1 text-xs text-red-600">
                    <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                    {barcodeError}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-gray-400">
                    Kosongkan jika tanpa barcode, atau tekan ikon tongkat untuk membuat barcode internal
                  </p>
                )}
              </div>

              <div>
                <label className={labelClass}>Kategori</label>
                <div className="flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <select
                      value={kategoriId}
                      onChange={(e) => setKategoriId(e.target.value)}
                      className={`${inputClass} w-full appearance-none bg-[#fdfbf7] pr-9`}
                      aria-label="Pilih kategori"
                    >
                      <option value="">Tanpa kategori</option>
                      {kategoris?.map((kat) => (
                        <option key={kat.id} value={kat.id}>
                          {kat.nama}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowNewCategory(true)}
                    aria-label="Tambah kategori baru"
                    title="Tambah kategori baru"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-gray-300 text-gray-600 transition-colors hover:bg-[#f5f2ec] active:bg-[#ece8df]"
                  >
                    <Plus className="h-5 w-5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Stock (only for new product) */}
            {!isEdit && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>
                    Stok Awal{' '}
                    <span className="font-normal normal-case text-gray-400">(opsional)</span>
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={stokAwal || ''}
                    onChange={(e) => setStokAwal(Number(e.target.value))}
                    placeholder="Kosongkan bila belum ada stok"
                    className={inputClass}
                  />
                  <p className="mt-1 text-xs text-gray-400">
                    Kosong/0 = stok tidak terbatas: kasir tetap bisa jual, dan stok
                    mulai dipantau setelah Anda input stok pertama kali (stok awal/opname).
                  </p>
                </div>
                <div>
                  <label className={labelClass}>Stok Minimum (peringatan)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={stokMinimum || ''}
                    onChange={(e) => setStokMinimum(Number(e.target.value))}
                    placeholder="0"
                    className={inputClass}
                  />
                </div>
              </div>
            )}

            {/* Satuan & Harga */}
            <div>
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-gray-900">
                    Satuan &amp; Harga Jual <span className="text-red-500">*</span>
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    Satu produk bisa punya beberapa satuan (contoh: kg dan gram)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddSatuan}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm font-medium text-primary transition-colors hover:bg-primary/10 active:bg-primary/15"
                >
                  <Plus className="h-4 w-4" />
                  Satuan
                </button>
              </div>

              <div className="space-y-3">
                {satuan.map((s, index) => {
                  const baseSatuanName =
                    satuan.find((x) => x.konversi === 1 && x.namaSatuan)?.namaSatuan || '';
                  const cost = s.hargaModal || hargaModal * s.konversi;
                  return (
                    <div
                      key={s.id}
                      className="rounded-xl border border-gray-200 bg-[#fdfbf7] p-3 shadow-sm sm:p-4"
                    >
                      {/* Baris 1: nama satuan, konversi, default, hapus */}
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-12 sm:items-end">
                        <div className="col-span-2 sm:col-span-5">
                          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-gray-500">
                            Nama satuan <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            value={s.namaSatuan}
                            onChange={(e) => handleSatuanChange(index, 'namaSatuan', e.target.value)}
                            placeholder="pcs / kg / dus"
                            className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm uppercase focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-gray-500">
                            Konversi
                          </label>
                          <input
                            type="number"
                            inputMode="numeric"
                            value={s.konversi || ''}
                            onChange={(e) =>
                              handleSatuanChange(index, 'konversi', Number(e.target.value))
                            }
                            placeholder="1"
                            min="1"
                            className="w-full rounded-lg border border-gray-300 px-2 py-2.5 text-center text-sm tabular-nums focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-gray-500">
                            Satuan default kasir
                          </label>
                          <label
                            className={`flex h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border-2 px-2 text-xs font-medium transition-colors ${
                              s.isDefault
                                ? 'border-primary/50 bg-primary/5 text-primary'
                                : 'border-gray-200 text-gray-500 hover:border-gray-300'
                            }`}
                            title="Satuan yang langsung terpilih saat produk dipilih di kasir"
                          >
                            <input
                              type="radio"
                              name="satuan-default"
                              checked={s.isDefault}
                              onChange={() => handleSatuanChange(index, 'isDefault', true)}
                              className="h-3.5 w-3.5 text-primary"
                            />
                            {s.isDefault ? 'Ya, pakai ini' : 'Jadikan default'}
                          </label>
                        </div>

                        <div className="flex justify-end sm:col-span-2">
                          <button
                            type="button"
                            onClick={() => handleRemoveSatuan(index)}
                            disabled={satuan.length <= 1}
                            aria-label={`Hapus satuan ${s.namaSatuan || index + 1}`}
                            className="flex h-[42px] w-[42px] items-center justify-center rounded-lg border border-gray-200 text-gray-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {/* Preset satuan cepat (hanya saat kosong, mobile) */}
                      {!s.namaSatuan && (
                        <div className="mt-2 flex flex-wrap gap-1.5 sm:hidden">
                          {SATUAN_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => handleSatuanChange(index, 'namaSatuan', preset)}
                              className="rounded-full border border-gray-200 bg-[#f5f2ec] px-3 py-1.5 text-xs text-gray-600 active:bg-[#ece8df]"
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Baris 2: modal satuan + tingkatan harga (jumlah mengikuti pengaturan) */}
                      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-gray-500">
                            Harga Modal <span className="text-red-500">*</span>
                          </label>
                          <PriceInput
                            value={s.hargaModal}
                            onChange={(v) => handleSatuanChange(index, 'hargaModal', v)}
                            ariaLabel={`Harga modal ${s.namaSatuan || 'satuan'}`}
                            className="w-full rounded-lg border border-gray-300 px-2 py-2.5 text-right text-sm tabular-nums focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                          <p className="mt-1 text-[11px] text-gray-400">
                            beli per {s.namaSatuan || 'satuan'}
                          </p>
                        </div>

                        {priceLevels.map((level) => {
                          const tingkatNum = level.tingkat;
                          // Nilai kolom reguler untuk 1-4; JSON untuk 5+
                          const rawValue =
                            tingkatNum <= 4
                              ? (s[`harga${tingkatNum}` as 'harga1' | 'harga2' | 'harga3' | 'harga4'] ?? 0)
                              : parseHargaTingkat(s.hargaTingkat, tingkatNum);
                          // Fallback berantai ke tingkat sebelumnya (pola harga1..harga4)
                          const fallbackValue = (() => {
                            for (let t = tingkatNum - 1; t >= 1; t--) {
                              const v =
                                t <= 4
                                  ? (s[`harga${t}` as 'harga1' | 'harga2' | 'harga3' | 'harga4'] ?? 0)
                                  : parseHargaTingkat(s.hargaTingkat, t);
                              if (v > 0) return v;
                            }
                            return 0;
                          })();
                          const isFallback = !rawValue;

                          return (
                            <div key={level.tingkat}>
                              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-gray-500">
                                {level.nama}
                                {tingkatNum === 1 ? (
                                  <span className="text-red-500"> *</span>
                                ) : (
                                  <span className="ml-1 font-normal normal-case text-gray-400">
                                    (opsional)
                                  </span>
                                )}
                              </label>
                              <PriceInput
                                value={rawValue}
                                onChange={(v) => {
                                  if (tingkatNum <= 4) {
                                    handleSatuanChange(
                                      index,
                                      `harga${tingkatNum}` as 'harga1' | 'harga2' | 'harga3' | 'harga4',
                                      v
                                    );
                                  } else {
                                    handleSatuanChange(
                                      index,
                                      'hargaTingkat',
                                      setHargaTingkat(s.hargaTingkat, tingkatNum, v)
                                    );
                                  }
                                }}
                                placeholder={fallbackValue ? String(fallbackValue) : '0'}
                                ariaLabel={`Harga ${level.nama} ${s.namaSatuan || 'satuan'}`}
                                className="w-full rounded-lg border border-gray-300 px-2 py-2.5 text-right text-sm tabular-nums focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                              />
                              <div className="mt-1">
                                <ProfitIndicator
                                  price={rawValue || fallbackValue || 0}
                                  cost={cost}
                                  isFallback={isFallback}
                                  fallbackLabel="ikut harga sebelumnya"
                                />
                              </div>

                              {/* H2 Grosir: harga khusus untuk pembelian banyak (>= 5 pcs).
                                  Kosong = fallback ke H2 Normal. */}
                              {tingkatNum === 2 && (
                                <>
                                  <label className="mt-2 mb-1 block text-[11px] font-medium uppercase tracking-wide text-gray-500">
                                    H2 Grosir
                                    <span className="ml-1 font-normal normal-case text-gray-400">
                                      (5 pcs ke atas, opsional)
                                    </span>
                                  </label>
                                  <PriceInput
                                    value={s.hargaGrosir}
                                    onChange={(v) => {
                                      handleSatuanChange(index, 'hargaGrosir', v);
                                      // Threshold tetap 5 pcs sesuai spesifikasi;
                                      // 0 saat grosir kosong = fitur nonaktif.
                                      handleSatuanChange(index, 'minQtyGrosir', v > 0 ? 5 : 0);
                                    }}
                                    placeholder={rawValue ? String(rawValue) : '0'}
                                    ariaLabel={`Harga H2 Grosir ${s.namaSatuan || 'satuan'}`}
                                    className="w-full rounded-lg border border-gray-300 px-2 py-2.5 text-right text-sm tabular-nums focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                                  />
                                  <div className="mt-1">
                                    <ProfitIndicator
                                      price={s.hargaGrosir || rawValue || fallbackValue || 0}
                                      cost={cost}
                                      isFallback={!s.hargaGrosir}
                                      fallbackLabel="ikut H2 Normal"
                                    />
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Penjelasan konversi dalam bahasa awam */}
                      {s.konversi > 1 && baseSatuanName && (
                        <p className="mt-2 text-[11px] text-gray-500">
                          1 {s.namaSatuan || 'satuan'} = {formatAngka(s.konversi)}{' '}
                          {baseSatuanName}, jadi stok otomatis dihitung ulang.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-3 flex items-start gap-2 rounded-lg bg-blue-50 p-3 text-xs text-blue-800">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  Satuan dengan <strong>konversi 1</strong> menjadi satuan dasar. Contoh: jual per
                  kg dan per gram, maka gram konversi 1000 (1 kg = 1000 gram). Isi harga modal di
                  tiap satuan (contoh: pcs 34.800, pack 345.000) supaya untung/rugi akurat.
                  H2-H4 boleh dikosongkan: otomatis mengikuti harga sebelumnya.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer: selalu terlihat */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-gray-200 bg-[#fdfbf7] px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:bg-[#f5f2ec] sm:px-6 sm:py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="h-11 flex-1 rounded-lg px-4 text-sm font-medium text-gray-700 transition-colors hover:bg-[#ece8df] active:bg-gray-200 sm:flex-none"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isLoading}
            className="inline-flex h-11 flex-[2] items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-white transition-colors hover:bg-primary/90 active:bg-primary disabled:opacity-50 sm:flex-none"
          >
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            {isEdit ? 'Simpan Perubahan' : 'Tambah Produk'}
          </button>
        </div>
      </div>

      {/* New Category Dialog */}
      {showNewCategory && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center p-4 sm:items-center">
          <div className="fixed inset-0 bg-black/30" onClick={() => setShowNewCategory(false)} />
          <div className="relative w-full max-w-sm rounded-xl bg-[#fdfbf7] p-5 shadow-xl">
            <h3 className="mb-4 text-base font-semibold text-gray-900">Tambah Kategori Baru</h3>
            <input
              type="text"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="Nama kategori"
              className={`${inputClass} mb-4`}
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewCategory(false)}
                className="h-11 rounded-lg px-4 text-sm text-gray-600 hover:bg-[#ece8df]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleCreateCategory}
                disabled={!newCategoryName.trim() || createCategoryMutation.isPending}
                className="h-11 rounded-lg bg-primary px-4 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-50"
              >
                {createCategoryMutation.isPending ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Kamera scan barcode (dipakai ulang dari halaman kasir) */}
      <CameraScanDialog
        open={isCameraOpen}
        onClose={handleCameraClose}
        onScan={handleCameraScan}
      />
    </div>
  );
}
