'use client';

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { Package, ShoppingCart, Store, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PriceLevelSelector } from '@/components/kasir/price-level-selector';
import { ProductSearch } from '@/components/kasir/product-search';
import { UnitSelectionDialog } from '@/components/kasir/unit-selection-dialog';
import { CartDrawer, CartTriggerButton } from '@/components/kasir/cart-drawer';
import { PaymentDialog } from '@/components/kasir/payment-dialog';
import { QuickSaleDialog } from '@/components/kasir/quick-sale-dialog';
import type { QuickSaleItem } from '@/components/kasir/quick-sale-dialog';
import { ItemDiscountDialog } from '@/components/kasir/item-discount-dialog';
import type { ItemDiscountData } from '@/components/kasir/item-discount-dialog';
import { TotalDiscountDialog } from '@/components/kasir/total-discount-dialog';
import type { TotalDiscountData } from '@/components/kasir/total-discount-dialog';
import { HoldListDialog } from '@/components/kasir/hold-list-dialog';
import {
  enqueueTransaction,
  getPendingTransactions,
  removePendingTransaction,
  type PendingTransaction,
} from '@/lib/offline/queue';
import { ReceiptDialog, type ReceiptData } from '@/components/kasir/receipt-dialog';
import { CameraScanDialog } from '@/components/kasir/camera-scan-dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from 'sonner';
import { generateUUID } from '@/lib/utils';
import { getPriceByLevel, getDynamicLevelConfig, getH2Price } from '@/lib/constants/price-levels';
import {
  useCreateTransaction,
  useHoldTransaction,
  useHeldTransactions,
  useDeleteHeldTransaction,
  useSettings,
  usePriceLevels,
  ApiRequestError,
} from '@/hooks/use-api';
import { useBarcodeScanner } from '@/hooks/use-barcode-scanner';
import { useKeyboardRecovery } from '@/hooks/use-keyboard-recovery';
import { armKeyboardRecovery, blurActiveEditable } from '@/lib/mobile-keyboard';
import { getProductByBarcode } from '@/lib/api';
import { useCurrentUser } from '@/hooks/use-auth';
import type { CartItem, CartItemUnit, ProdukWithDetails, ProdukSatuan, MetodeBayar, TransaksiWithDetails } from '@/types';

/** Fallback bila /api/pengaturan-harga belum bisa dimuat. */
const FALLBACK_PRICE_LEVELS = [
  { tingkat: 1, nama: 'Eceran', warna: '#3498db' },
  { tingkat: 2, nama: 'Grosir', warna: '#27ae60' },
  { tingkat: 3, nama: 'Reseller', warna: '#f39c12' },
  { tingkat: 4, nama: 'Distributor', warna: '#9b59b6' },
];

export function KasirPage() {
  // Session user
  const { user } = useCurrentUser();
  const CABANG_ID = user?.cabangId || '';

  // State
  const [tingkatHarga, setTingkatHarga] = useState(1);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [diskonTotal, setDiskonTotal] = useState(0);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [isQuickSaleOpen, setIsQuickSaleOpen] = useState(false);
  const [isItemDiscountOpen, setIsItemDiscountOpen] = useState(false);
  const [selectedItemForDiscount, setSelectedItemForDiscount] = useState<CartItem | null>(null);
  const [isTotalDiscountOpen, setIsTotalDiscountOpen] = useState(false);

  // Produk yang sedang dipilih: tampilkan dialog satuan sebelum masuk keranjang
  const [productForUnit, setProductForUnit] = useState<ProdukWithDetails | null>(null);

  /**
   * Halaman kasir dibuka dengan daftar produk penuh (tanpa keranjang).
   * Keranjang baru muncul setelah produk pertama masuk, lalu kasir bisa
   * bolak-balik antara daftar produk dan keranjang.
   */
  const [isCartOpen, setIsCartOpen] = useState(false);
  const hasAutoOpenedRef = useRef(false);
  const prevCartCountRef = useRef(0);

  useEffect(() => {
    const count = cartItems.length;
    // Kosong -> ada isi: tampilkan keranjang (sekali per sesi keranjang)
    if (prevCartCountRef.current === 0 && count > 0 && !hasAutoOpenedRef.current) {
      hasAutoOpenedRef.current = true;
      setIsCartOpen(true);
    }
    // Keranjang dikosongkan: kembali ke daftar produk penuh
    if (count === 0) {
      hasAutoOpenedRef.current = false;
      setIsCartOpen(false);
    }
    prevCartCountRef.current = count;
  }, [cartItems.length]);

  const [isConfirmChangeLevelOpen, setIsConfirmChangeLevelOpen] = useState(false);
  const [pendingTingkatHarga, setPendingTingkatHarga] = useState<number | null>(null);
  const [isHoldListOpen, setIsHoldListOpen] = useState(false);
  const [pendingOffline, setPendingOffline] = useState<PendingTransaction[]>([]);
  const [isRetryingPending, setIsRetryingPending] = useState(false);

  // Guard anti double-submit: mencegah transaksi ganda bila tombol tertekan 2x / Enter dobel
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    getPendingTransactions().then(setPendingOffline).catch(() => undefined);
  }, []);

  const [lastReceipt, setLastReceipt] = useState<ReceiptData | null>(null);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);
  const [isCameraScanOpen, setIsCameraScanOpen] = useState(false);
  const [isConfirmDiscardOpen, setIsConfirmDiscardOpen] = useState(false);

  // API Mutation
  const createTransactionMutation = useCreateTransaction();
  const holdTransactionMutation = useHoldTransaction();
  const deleteHeldTransactionMutation = useDeleteHeldTransaction();
  const { data: heldTransactions = [], isLoading: isHeldLoading } = useHeldTransactions(CABANG_ID);
  const { data: storeSettings } = useSettings();
  const { data: dbPriceLevels } = usePriceLevels();

  // Tingkatan harga dari DB, fallback ke konstanta bila gagal
  const priceLevels = useMemo(() => {
    if (dbPriceLevels && dbPriceLevels.length > 0) {
      return dbPriceLevels.map((l) => {
        const fallback = getDynamicLevelConfig(l.tingkat);
        return {
          tingkat: l.tingkat,
          nama: l.nama,
          warna: l.warna || fallback?.warna || '#3b82f6',
        };
      });
    }
    return FALLBACK_PRICE_LEVELS;
  }, [dbPriceLevels]);

  const activeLevel = priceLevels.find((l) => l.tingkat === tingkatHarga);

  // Calculations
  const subtotal = cartItems.reduce((sum, item) => sum + item.subtotal, 0);
  const total = Math.max(0, subtotal - diskonTotal);

  // ============================================================
  // STOK: qty tersedia per item dihitung dari stok cabang / konversi
  // ============================================================
  /**
   * Stok yang sudah "dipesan" transaksi offline yang belum tersinkron.
   * Tanpa ini, kasir bisa menjual melebihi stok saat offline (stok yang tampil
   * berasal dari cache) dan transaksinya baru ditolak ketika sinkron.
   */
  const pendingReservedByProduk = useMemo(() => {
    const map = new Map<string, number>();
    for (const pending of pendingOffline) {
      const items = (pending.payload.items ?? []) as Array<{
        produkId?: string | null;
        jumlah?: number;
        konversi?: number;
      }>;
      for (const item of items) {
        if (!item.produkId) continue;
        const qty = Number(item.jumlah ?? 0) * (Number(item.konversi) || 1);
        map.set(item.produkId, (map.get(item.produkId) ?? 0) + qty);
      }
    }
    return map;
  }, [pendingOffline]);

  const getMaxQty = useCallback(
    (item: CartItem): number | undefined => {
      // undefined = tanpa batas (quick sale / stok tidak diketahui)
      if (item.stokTersedia === undefined || item.stokTersedia === null) return undefined;
      if (item.stokTersedia < 0) return undefined;
      const konversi = item.konversi || 1;
      const reserved = pendingReservedByProduk.get(item.produkId) ?? 0;
      return Math.floor(Math.max(0, item.stokTersedia - reserved) / konversi);
    },
    [pendingReservedByProduk]
  );

  // Info stok untuk grid produk (total stok + sudah di keranjang)
  const getStockInfo = useCallback(
    (produk: ProdukWithDetails) => {
      const stockRow = CABANG_ID
        ? produk.stok?.find((s) => s.cabangId === CABANG_ID)
        : produk.stok?.[0];
      const totalStok = stockRow ? Number(stockRow.jumlah) : 0;
      const inCart = cartItems
        .filter((i) => i.produkId === produk.id)
        .reduce((sum, i) => sum + i.jumlah * (i.konversi || 1), 0);
      // Stok tampil sudah dikurangi transaksi offline yang menunggu sinkron.
      const reserved = pendingReservedByProduk.get(produk.id) ?? 0;
      return { total: Math.max(0, totalStok - reserved), inCart };
    },
    [CABANG_ID, cartItems, pendingReservedByProduk]
  );

  // ============================================================
  // DISKON: selalu dijaga agar tidak melebihi subtotal
  // ============================================================
  // Saat item berubah, diskon total bisa jadi melebihi subtotal baru.
  useEffect(() => {
    if (diskonTotal > subtotal) {
      setDiskonTotal(subtotal);
    }
  }, [subtotal, diskonTotal]);

  // Handle price level change: hanya set DEFAULT untuk produk yang ditambahkan
  // berikutnya. Item yang sudah di keranjang mempertahankan levelnya masing-masing
  // (bisa beda-beda dalam satu transaksi, diubah lewat dropdown di tiap item).
  const handlePriceLevelChange = useCallback(
    (newLevel: number) => {
      setTingkatHarga(newLevel);
    },
    []
  );

  // Ganti tingkat harga untuk SATU item di keranjang
  const handleItemPriceLevelChange = useCallback((itemId: string, tingkat: number) => {
    setCartItems((prevItems) =>
      prevItems.map((item) => {
        if (item.id !== itemId) return item;
        const unit = item.availableUnits?.find((u) => u.id === item.produkSatuanId);
        const newHarga = unit
          ? tingkat === 2
            ? getH2Price(unit, item.jumlah * (unit.konversi || 1))
            : getPriceByLevel(unit, tingkat)
          : item.hargaJual;
        const maxDiskon = item.jumlah * newHarga;
        const newDiskon = Math.min(item.diskon, maxDiskon);
        return {
          ...item,
          tingkatHarga: tingkat,
          hargaJual: newHarga,
          diskon: newDiskon,
          subtotal: maxDiskon - newDiskon,
        };
      })
    );
  }, []);

  // Helper: harga item berdasarkan tingkat dari daftar satuan asli produk
  const getPriceFromItem = useCallback((item: CartItem, level: number): number => {
    const unit = item.availableUnits?.find((u) => u.id === item.produkSatuanId);
    if (!unit) return item.hargaJual; // quick sale: harga tetap
    if (level === 2) return getH2Price(unit, item.jumlah * (unit.konversi || 1));
    return getPriceByLevel(unit, level);
  }, []);

  // Confirm price level change
  const confirmPriceLevelChange = useCallback(() => {
    if (pendingTingkatHarga === null) return;

    setCartItems((prevItems) =>
      prevItems.map((item) => {
        const newHarga = getPriceFromItem(item, pendingTingkatHarga);
        // Diskon per item juga dibatasi agar tidak melebihi harga baru x qty
        const maxDiskon = item.jumlah * newHarga;
        const newDiskon = Math.min(item.diskon, maxDiskon);
        return {
          ...item,
          hargaJual: newHarga,
          diskon: newDiskon,
          subtotal: maxDiskon - newDiskon,
        };
      })
    );

    const levelName = priceLevels.find((l) => l.tingkat === pendingTingkatHarga)?.nama;
    setTingkatHarga(pendingTingkatHarga);
    setPendingTingkatHarga(null);
    setIsConfirmChangeLevelOpen(false);

    toast.success(`Tingkat harga diubah ke ${levelName}`, { duration: 1500 });
  }, [pendingTingkatHarga, getPriceFromItem, priceLevels]);

  /**
   * Kode tingkat harga yang dipakai keranjang, untuk baris KODE di resi.
   * Unik, urut nomor tingkat, dipisah koma (contoh: "E1, E2").
   */
  const buildKodeHarga = useCallback(
    (items: Array<{ tingkatHarga?: number }>): string | null => {
      const tingkatan = [...new Set(items.map((item) => item.tingkatHarga ?? tingkatHarga))]
        .filter((t) => Number.isInteger(t) && t >= 1)
        .sort((a, b) => a - b);
      if (tingkatan.length === 0) return null;
      const names = tingkatan
        .map((t) => priceLevels.find((l) => l.tingkat === t)?.nama)
        .filter((nama): nama is string => Boolean(nama));
      return names.length ? names.join(', ') : null;
    },
    [priceLevels, tingkatHarga]
  );

  // Add product to cart (dengan validasi stok)
  const handleAddProduct = useCallback(
    (produk: ProdukWithDetails, satuan: ProdukSatuan, jumlah: number = 1) => {
      const konversi = Number(satuan.konversi) || 1;
      // Qty dasar produk ini di keranjang SETELAH penambahan ini (untuk
      // evaluasi H2 grosir berdasarkan total kuantitas, bukan per baris).
      const qtyDasarExisting = cartItems
        .filter((item) => item.produkId === produk.id)
        .reduce((sum, item) => sum + item.jumlah * (item.konversi || 1), 0);
      const totalQtyDasar = qtyDasarExisting + jumlah * konversi;
      // H2: tingkatan normal/grosir otomatis berdasarkan total qty dasar.
      // Tingkat lain (H2-H4, 5+) tetap pakai getPriceByLevel biasa.
      const hargaJual =
        tingkatHarga === 2
          ? getH2Price(satuan, totalQtyDasar)
          : getPriceByLevel(satuan, tingkatHarga);

      const stockRow = CABANG_ID
        ? produk.stok?.find((s) => s.cabangId === CABANG_ID)
        : produk.stok?.[0];
      // Stok tidak terbatas: owner belum pernah input stok awal -> jual bebas
      // (stokTersedia undefined = tanpa batas, konvensi yang sudah ada).
      const unlimitedStok = stockRow?.stokTidakTerbatas === true;
      // Stok efektif = stok cabang - transaksi offline yang belum tersinkron.
      const stokMentah = stockRow ? Number(stockRow.jumlah) : undefined;
      const reserved = pendingReservedByProduk.get(produk.id) ?? 0;
      const stokTersedia =
        unlimitedStok || stokMentah === undefined
          ? undefined
          : Math.max(0, stokMentah - reserved);

      // Total qty (dalam satuan dasar) yang sudah ada di keranjang untuk produk ini
      const qtyInCartBase = cartItems
        .filter((item) => item.produkId === produk.id)
        .reduce((sum, item) => sum + item.jumlah * (item.konversi || 1), 0);

      const neededBase = jumlah * konversi;

      if (stokTersedia !== undefined && qtyInCartBase + neededBase > stokTersedia) {
        const sisaBase = Math.max(0, stokTersedia - qtyInCartBase);
        const sisaSatuan = Math.floor(sisaBase / konversi);
        if (sisaSatuan <= 0) {
          toast.error(`Stok ${produk.nama} tidak cukup. Sisa ${sisaBase} ${produk.satuanDasar}.`, {
            duration: 2500,
          });
          return;
        }
        toast.warning(
          `Stok ${produk.nama} hanya sisa ${sisaSatuan} ${satuan.namaSatuan}. Jumlah disesuaikan.`,
          { duration: 2500 }
        );
        jumlah = sisaSatuan;
      }

      const existingIndex = cartItems.findIndex(
        (item) => item.produkId === produk.id && item.produkSatuanId === satuan.id
      );

      const availableUnits: CartItemUnit[] = (produk.produkSatuan || []).map((s) => ({
        id: s.id,
        namaSatuan: s.namaSatuan,
        konversi: Number(s.konversi),
        hargaModal:
          Number(s.hargaModal) > 0
            ? Number(s.hargaModal)
            : Number(produk.hargaModal) * (Number(s.konversi) || 1),
        harga1: Number(s.harga1),
        hargaGrosir: Number(s.hargaGrosir) || 0,
        minQtyGrosir: Number(s.minQtyGrosir) || 0,
        harga2: Number(s.harga2),
        harga3: Number(s.harga3),
        harga4: Number(s.harga4),
        hargaTingkat: s.hargaTingkat || null,
      }));

      if (existingIndex > -1) {
        setCartItems((prevItems) =>
          prevItems.map((item, index) => {
            if (index !== existingIndex) return item;
            const newJumlah = item.jumlah + jumlah;
            // Harga bisa berubah saat qty melewati batas grosir (H2) -> hitung ulang
            const newQtyDasar = newJumlah * (item.konversi || 1);
            const newHarga =
              (item.tingkatHarga ?? tingkatHarga) === 2
                ? getH2Price(satuan, newQtyDasar)
                : getPriceByLevel(satuan, item.tingkatHarga ?? tingkatHarga);
            return {
              ...item,
              jumlah: newJumlah,
              hargaJual: newHarga,
              subtotal: newJumlah * newHarga - item.diskon,
            };
          })
        );
      } else {
        const newItem: CartItem = {
          id: generateUUID(),
          produkId: produk.id,
          produkSatuanId: satuan.id,
          nama: produk.nama,
          barcode: produk.barcode,
          satuan: satuan.namaSatuan,
          konversi,
          jumlah,
          // Modal per satuan (bukan modal dasar) agar laba akurat.
          hargaModal:
            Number(satuan.hargaModal) > 0
              ? Number(satuan.hargaModal)
              : Number(produk.hargaModal) * konversi,
          hargaJual,
          diskon: 0,
          subtotal: jumlah * hargaJual,
          // undefined = stok tidak diketahui (tanpa batas); angka = batas qty dasar
          stokTersedia,
          availableUnits,
          tingkatHarga,
        };
        setCartItems((prevItems) => [...prevItems, newItem]);
      }

      toast.success(`${produk.nama} ditambahkan`, { duration: 1200 });
    },
    [cartItems, tingkatHarga, CABANG_ID]
  );

  // Handle barcode scanned (dari alat scanner fisik atau kamera)
  const handleBarcodeScanned = useCallback(
    async (barcode: string) => {
      const kode = barcode.trim();
      if (!kode) return;

      // Keyboard Android sering mati setelah scanner hardware dipakai.
      armKeyboardRecovery();

      try {
        const response = await getProductByBarcode(kode);
        const produk = response.data;

        if (!produk) {
          toast.error(`Produk dengan barcode "${kode}" tidak ditemukan`, { duration: 2500 });
          return;
        }

        const satuans = produk.produkSatuan || [];
        if (satuans.length === 0) {
          toast.error(`Produk "${produk.nama}" belum memiliki satuan/harga`);
          return;
        }

        // Produk punya lebih dari 1 satuan: tampilkan dulu dialog pilih satuan
        // agar kasir bisa memilih (mis. pcs vs lusin) sebelum masuk keranjang.
        // Produk 1 satuan: langsung tambah satuan default (perilaku cepat).
        if (satuans.length > 1) {
          setProductForUnit(produk);
          return;
        }

        const defaultSatuan = satuans.find((s) => s.isDefault) || satuans[0];
        if (!defaultSatuan) {
          toast.error(`Produk "${produk.nama}" belum memiliki satuan/harga`);
          return;
        }

        handleAddProduct(produk, defaultSatuan, 1);
      } catch {
        toast.error('Gagal mencari produk berdasarkan barcode');
      }
    },
    [handleAddProduct]
  );

  // Global listener untuk alat scanner barcode fisik (keyboard wedge)
  useBarcodeScanner(handleBarcodeScanned, { enabled: !isCameraScanOpen });

  // Android WebView: setelah scan (kamera/hardware) keyboard sering tidak mau
  // muncul saat kasir menekan kolom pencarian. Arm pemulihan tiap ada scan.
  useKeyboardRecovery();

  const wasCameraOpenRef = useRef(false);
  useEffect(() => {
    if (isCameraScanOpen) {
      wasCameraOpenRef.current = true;
      return;
    }
    if (!wasCameraOpenRef.current) return;
    wasCameraOpenRef.current = false;
    blurActiveEditable();
    armKeyboardRecovery();
  }, [isCameraScanOpen]);

  // Remove item from cart
  const handleRemoveItem = useCallback(
    (itemId: string) => {
      const idx = cartItems.findIndex((i) => i.id === itemId);
      if (idx === -1) return;
      const removed = cartItems[idx];
      setCartItems((prevItems) => prevItems.filter((item) => item.id !== itemId));
      // Toleran error: tawarkan Undo selama beberapa detik
      toast.info(`${removed.nama} dihapus dari keranjang`, {
        duration: 4000,
        action: {
          label: 'Undo',
          onClick: () => {
            setCartItems((prev) => {
              if (prev.some((i) => i.id === itemId)) return prev;
              const next = [...prev];
              next.splice(Math.min(idx, next.length), 0, removed);
              return next;
            });
          },
        },
      });
    },
    [cartItems]
  );

  // Update cart item quantity (validasi stok)
  const handleUpdateQuantity = useCallback(
    (itemId: string, newQuantity: number) => {
      if (newQuantity <= 0) {
        handleRemoveItem(itemId);
        return;
      }

      setCartItems((prevItems) =>
        prevItems.map((item) => {
          if (item.id !== itemId) return item;
          const maxQty = getMaxQty(item);
          if (maxQty !== undefined && newQuantity > maxQty) {
            toast.warning(`Maksimal ${maxQty} ${item.satuan} untuk ${item.nama}`, { duration: 2000 });
            newQuantity = maxQty;
          }
          // H2: harga bisa berubah saat qty melewati batas grosir (naik maupun turun).
          const unit = item.availableUnits?.find((u) => u.id === item.produkSatuanId);
          let hargaJual = item.hargaJual;
          if (unit) {
            const newQtyDasar = newQuantity * (item.konversi || 1);
            hargaJual =
              (item.tingkatHarga ?? tingkatHarga) === 2
                ? getH2Price(unit, newQtyDasar)
                : getPriceByLevel(unit, item.tingkatHarga ?? tingkatHarga);
          }
          const maxSubtotal = newQuantity * hargaJual;
          const newDiskon = Math.min(item.diskon, maxSubtotal);
          return {
            ...item,
            jumlah: newQuantity,
            hargaJual,
            diskon: newDiskon,
            subtotal: maxSubtotal - newDiskon,
          };
        })
      );
    },
    [handleRemoveItem, getMaxQty, tingkatHarga]
  );

  // Change item unit
  const handleChangeUnit = useCallback(
    (itemId: string, newUnit: CartItemUnit) => {
      setCartItems((prevItems) =>
        prevItems.map((item) => {
          if (item.id !== itemId) return item;

          // H2: evaluasi grosir berdasarkan qty dasar satuan baru; tingkat lain biasa.
          const newHarga =
            tingkatHarga === 2
              ? getH2Price(newUnit, item.jumlah * (newUnit.konversi || 1))
              : getPriceByLevel(newUnit, tingkatHarga);

          // Batasi qty dengan stok jika diketahui (stok dalam satuan dasar / konversi baru)
          let newJumlah = item.jumlah;
          if (item.stokTersedia !== undefined && item.stokTersedia >= 0) {
            const reserved = pendingReservedByProduk.get(item.produkId) ?? 0;
            const stokEfektif = Math.max(0, item.stokTersedia - reserved);
            const maxQty = Math.floor(stokEfektif / (newUnit.konversi || 1));
            if (maxQty <= 0) {
              toast.error(`Stok tidak cukup untuk satuan ${newUnit.namaSatuan}`, { duration: 2000 });
              return item;
            }
            if (newJumlah > maxQty) {
              toast.warning(`Jumlah disesuaikan ke ${maxQty} ${newUnit.namaSatuan}`, { duration: 2000 });
              newJumlah = maxQty;
            }
          }

          const maxSubtotal = newJumlah * newHarga;
          const newDiskon = Math.min(item.diskon, maxSubtotal);

          return {
            ...item,
            produkSatuanId: newUnit.id,
            satuan: newUnit.namaSatuan,
            konversi: newUnit.konversi,
            // Modal ikut satuan baru (modal per satuan, bukan modal dasar).
            hargaModal: newUnit.hargaModal,
            hargaJual: newHarga,
            jumlah: newJumlah,
            diskon: newDiskon,
            subtotal: maxSubtotal - newDiskon,
          };
        })
      );
    },
    [tingkatHarga]
  );

  // Clear cart (konfirmasi bila ada isi berharga)
  const doClearCart = useCallback(() => {
    setCartItems([]);
    setDiskonTotal(0);
    toast.info('Keranjang dikosongkan', { duration: 1500 });
  }, []);

  const handleClearCart = useCallback(() => {
    if (cartItems.length === 0) return;
    if (cartItems.length > 2 || cartItems.some((i) => i.diskon > 0) || diskonTotal > 0) {
      setIsConfirmDiscardOpen(true);
      return;
    }
    doClearCart();
  }, [cartItems, diskonTotal, doClearCart]);

  // Handle Quick Sale
  const handleQuickSale = useCallback((item: QuickSaleItem) => {
    const newItem: CartItem = {
      id: generateUUID(),
      produkId: `qs-${generateUUID()}`,
      produkSatuanId: `qs-${generateUUID()}`,
      nama: item.nama,
      barcode: null,
      satuan: item.satuan,
      konversi: 1,
      jumlah: item.jumlah,
      hargaModal: 0,
      hargaJual: item.harga,
      diskon: 0,
      subtotal: item.jumlah * item.harga,
      stokTersedia: -1, // -1 = quick sale, tanpa cek stok
      availableUnits: [],
    };

    setCartItems((prevItems) => [...prevItems, newItem]);
    setIsQuickSaleOpen(false);
    toast.success(`${item.nama} ditambahkan`, { duration: 1200 });
  }, []);

  // Open item discount dialog
  const handleEditDiscount = useCallback((item: CartItem) => {
    setSelectedItemForDiscount(item);
    setIsItemDiscountOpen(true);
  }, []);

  // Apply item discount
  const handleApplyItemDiscount = useCallback(
    (discountData: ItemDiscountData) => {
      if (!selectedItemForDiscount) return;

      setCartItems((prevItems) =>
        prevItems.map((item) => {
          if (item.id !== selectedItemForDiscount.id) return item;
          const subtotalBeforeDiscount = item.hargaJual * item.jumlah;
          const newDiskon = Math.min(discountData.calculatedDiscount, subtotalBeforeDiscount);
          return {
            ...item,
            diskon: newDiskon,
            subtotal: subtotalBeforeDiscount - newDiskon,
          };
        })
      );

      const nama = selectedItemForDiscount.nama;
      setIsItemDiscountOpen(false);
      setSelectedItemForDiscount(null);

      toast.success(
        discountData.calculatedDiscount > 0 ? `Diskon diterapkan pada ${nama}` : `Diskon dihapus dari ${nama}`,
        { duration: 1500 }
      );
    },
    [selectedItemForDiscount]
  );

  // Apply total discount (dibatasi subtotal agar total tidak negatif)
  const handleApplyTotalDiscount = useCallback(
    (discountData: TotalDiscountData) => {
      const capped = Math.min(discountData.calculatedDiscount, subtotal);
      let finalDiscount = capped;
      // Jangan sampai diskon total + diskon item melebihi subtotal
      const maxTotalDiscount = subtotal;
      if (finalDiscount > maxTotalDiscount) finalDiscount = maxTotalDiscount;

      setDiskonTotal(finalDiscount);
      setIsTotalDiscountOpen(false);

      if (finalDiscount < discountData.calculatedDiscount) {
        toast.warning('Diskon total dibatasi sesuai subtotal', { duration: 2000 });
      } else if (discountData.calculatedDiscount > 0) {
        toast.success('Diskon total diterapkan', { duration: 1500 });
      } else {
        toast.info('Diskon total dihapus', { duration: 1500 });
      }
    },
    [subtotal]
  );

  /**
   * Susun struk sementara dari entri antrean offline. Dipakai saat transaksi
   * baru tersimpan lokal maupun saat kasir mencetak ulang dari daftar antrean.
   */
  const buildPendingReceipt = useCallback(
    (pending: { payload: Record<string, unknown>; total: number; createdAt: string }): ReceiptData => {
      type PendingItem = {
        namaBarang?: string;
        jumlah?: number;
        satuan?: string;
        hargaJual?: number;
        diskon?: number;
        tingkatHarga?: number;
      };
      const payload = pending.payload as {
        items?: PendingItem[];
        metodeBayar?: string;
        jumlahBayar?: number;
        diskonTotal?: number;
        clientRef?: string;
      };
      const items = (payload.items ?? []).map((item) => {
        const jumlah = Number(item.jumlah ?? 0);
        const hargaJual = Number(item.hargaJual ?? 0);
        const diskon = Number(item.diskon ?? 0);
        return {
          namaBarang: item.namaBarang ?? '-',
          jumlah,
          satuan: item.satuan ?? '',
          hargaJual,
          diskon,
          subtotal: jumlah * hargaJual - diskon,
          tingkatHarga: item.tingkatHarga,
        };
      });
      const subtotal = items.reduce((sum, item) => sum + item.jumlah * item.hargaJual, 0);
      const jumlahBayar = Number(payload.jumlahBayar ?? pending.total);
      const clientRef = payload.clientRef ?? null;

      return {
        // Nomor sementara dari clientRef: unik, bisa dicocokkan dengan nomor
        // resmi setelah sinkron, dan tidak pernah bentrok dengan TRX-.
        nomor: clientRef ? `OF-${clientRef.slice(0, 8).toUpperCase()}` : 'OF-TANPA-KODE',
        tanggal: new Date(pending.createdAt),
        items,
        subtotal,
        diskon: Number(payload.diskonTotal ?? 0),
        total: pending.total,
        metodeBayar: payload.metodeBayar ?? 'TUNAI',
        jumlahBayar,
        kembalian: Math.max(0, jumlahBayar - pending.total),
        kasirNama: user?.name ?? null,
        kodeHarga: buildKodeHarga(items),
        pending: true,
        clientRef,
      };
    },
    [user, buildKodeHarga]
  );

  // Process payment (dengan guard anti transaksi ganda)
  const handlePayment = useCallback(
    async (paymentData: { metodeBayar: string; jumlahBayar: number }) => {
      if (isSubmittingRef.current) return;
      isSubmittingRef.current = true;

      const transactionData = {
        // Idempotency key: payload yang sama (saat retry offline) dianggap
        // transaksi yang sama oleh server.
        clientRef: generateUUID(),
        tingkatHarga,
        metodeBayar: paymentData.metodeBayar as MetodeBayar,
        jumlahBayar: paymentData.jumlahBayar,
        diskonTotal,
        items: cartItems.map((item) => ({
          produkId: item.produkId.startsWith('qs-') ? null : item.produkId,
          produkSatuanId: item.produkSatuanId.startsWith('qs-') ? null : item.produkSatuanId,
          namaBarang: item.nama,
          barcode: item.barcode,
          jumlah: item.jumlah,
          satuan: item.satuan,
          konversi: item.konversi,
          hargaModal: item.hargaModal,
          // Modal final per satuan (bukan modal dasar) untuk hitung laba server.
          hargaModalSatuan: item.produkId.startsWith('qs-') ? undefined : item.hargaModal,
          hargaJual: item.hargaJual,
          diskon: item.diskon,
          // Level harga asli item ini, dipertahankan bila transaksi di-hold.
          tingkatHarga: item.tingkatHarga ?? tingkatHarga,
          isQuickSale: item.produkId.startsWith('qs-'),
        })),
      };
      // Snapshot untuk struk (cart dikosongkan setelah sukses)
      const receiptSnapshot = cartItems.map((item) => ({
        namaBarang: item.nama,
        jumlah: item.jumlah,
        satuan: item.satuan,
        hargaJual: item.hargaJual,
        diskon: item.diskon,
        subtotal: item.subtotal,
        tingkatHarga: item.tingkatHarga ?? tingkatHarga,
      }));
      const paymentTotal = total;
      const paymentSubtotal = subtotal;
      const paymentDiskon = diskonTotal;
      const paymentKodeHarga = buildKodeHarga(cartItems);

      // Pengaman offline: TanStack Query default 'online' bisa menggantung
      // mutateAsync tanpa reject (ref macet true, klik berikutnya ditelan).
      // Lewati mutation dan langsung masukkan ke antrean Dexie.
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        try {
          const createdAt = new Date().toISOString();
          await enqueueTransaction({
            payload: transactionData,
            itemCount: cartItems.length,
            total: paymentTotal,
          });
          const queue = await getPendingTransactions();
          setPendingOffline(queue);
          setLastReceipt(
            buildPendingReceipt({ payload: transactionData, total: paymentTotal, createdAt })
          );
          setIsReceiptOpen(true);
          toast.error(
            `Mode offline: transaksi tersimpan di antrean (${queue.length} menunggu). Struk sementara bisa dicetak, nomor resmi menyusul saat online.`,
            { duration: 4000 }
          );
          setCartItems([]);
          setDiskonTotal(0);
        } catch (offlineError) {
          console.error('Offline queue error:', offlineError);
          toast.error(
            'Gagal menyimpan transaksi offline. Keranjang tetap ada, coba bayar ulang.',
            { duration: 3500 }
          );
        }
        setIsPaymentOpen(false);
        isSubmittingRef.current = false;
        return;
      }

      try {
        const result = await createTransactionMutation.mutateAsync(transactionData);

        setLastReceipt({
          nomor: result.nomor,
          tanggal: new Date(),
          items: receiptSnapshot,
          subtotal: paymentSubtotal,
          diskon: paymentDiskon,
          total: paymentTotal,
          metodeBayar: paymentData.metodeBayar,
          jumlahBayar: paymentData.jumlahBayar,
          kembalian: Math.max(0, paymentData.jumlahBayar - paymentTotal),
          kasirNama: user?.name || null,
          kodeHarga: paymentKodeHarga,
          transaksiId: result.id,
        });
        setIsReceiptOpen(true);

        toast.success(`Transaksi ${result.nomor} berhasil`, { duration: 2000 });

        setCartItems([]);
        setDiskonTotal(0);
        setIsPaymentOpen(false);
      } catch (error) {
        console.error('Transaction API error:', error);
        // Hanya error jaringan/server yang layak masuk antrean offline.
        // Error bisnis 4xx (stok kurang, validasi, limit hutang) tidak akan
        // berhasil juga saat dikirim ulang — tampilkan, keranjang dipertahankan.
        const code = error instanceof ApiRequestError ? error.code : 'NETWORK_ERROR';
        const retryable =
          code === 'NETWORK_ERROR' ||
          code === 'INTERNAL_ERROR' ||
          code === 'UNKNOWN_ERROR' ||
          // Sesi kedaluwarsa saat offline: setelah login ulang antrean bisa
          // dikirim, jadi jangan dianggap ditolak permanen.
          code === 'UNAUTHORIZED' ||
          code === 'FORBIDDEN';
        if (retryable) {
          try {
            const createdAt = new Date().toISOString();
            await enqueueTransaction({
              payload: transactionData,
              itemCount: cartItems.length,
              total: paymentTotal,
            });
            const queue = await getPendingTransactions();
            setPendingOffline(queue);
            // Struk sementara: kasir tetap bisa menyerahkan bukti ke pembeli
            // walau nomor resmi baru terbit setelah sinkron.
            setLastReceipt(
              buildPendingReceipt({ payload: transactionData, total: paymentTotal, createdAt })
            );
            setIsReceiptOpen(true);
            toast.error(
              `Transaksi tersimpan offline (${queue.length} menunggu). Struk sementara bisa dicetak, nomor resmi menyusul otomatis.`,
              { duration: 4000 }
            );
            setCartItems([]);
            setDiskonTotal(0);
          } catch (offlineError) {
            console.error('Offline queue error:', offlineError);
            toast.error(
              'Gagal menyimpan transaksi. Keranjang tetap ada, coba bayar ulang atau periksa koneksi.',
              { duration: 3500 }
            );
          }
        } else {
          toast.error(error instanceof Error ? error.message : 'Gagal menyimpan transaksi', {
            duration: 5000,
          });
        }
        setIsPaymentOpen(false);
      } finally {
        isSubmittingRef.current = false;
      }
    },
    [
      tingkatHarga,
      cartItems,
      diskonTotal,
      subtotal,
      total,
      createTransactionMutation,
      user,
      buildPendingReceipt,
      buildKodeHarga,
    ]
  );

  // Sinkronisasi antrean offline. Dipakai tombol manual maupun otomatis
  // (saat koneksi kembali / interval) — guard ref mencegah dua proses paralel.
  const isSyncingRef = useRef(false);
  // Item yang ditolak server (error bisnis). Auto-sync melewatinya supaya tidak
  // mengulang terus; tombol manual tetap mencoba ulang semua.
  const rejectedPendingRef = useRef<Set<number>>(new Set());
  const syncPendingQueue = useCallback(
    async (options?: { silent?: boolean }) => {
      if (isSyncingRef.current) return;
      if (!navigator.onLine) return;

      let antrean = pendingOffline;
      if (antrean.length === 0) {
        antrean = await getPendingTransactions().catch(() => []);
        if (antrean.length === 0) return;
      }

      const silent = options?.silent ?? false;
      isSyncingRef.current = true;
      setIsRetryingPending(true);

      try {
        let berhasil = 0;
        let ditolak = 0;
        const nomorTersinkron: string[] = [];
        for (const pending of antrean) {
          if (silent && pending.id !== undefined && rejectedPendingRef.current.has(pending.id)) {
            ditolak += 1;
            continue;
          }
          try {
          const hasil = await createTransactionMutation.mutateAsync(
            pending.payload as unknown as Parameters<typeof createTransactionMutation.mutateAsync>[0]
          );
          await removePendingTransaction(pending.id!);
          berhasil += 1;
          if (hasil?.nomor) nomorTersinkron.push(hasil.nomor);
        } catch (error) {
          console.error('Retry gagal untuk transaksi offline:', error);
          const code = error instanceof ApiRequestError ? error.code : 'NETWORK_ERROR';
          const retryable =
            code === 'NETWORK_ERROR' || code === 'INTERNAL_ERROR' || code === 'UNKNOWN_ERROR';
          if (retryable) {
            // Server tidak bisa dihubungi: hentikan, sisa antrean dicoba lagi nanti.
            break;
          }
          // Error bisnis (4xx): transaksi ini tidak akan pernah berhasil dikirim
          // (mis. stok habis saat offline). Biarkan di antrean agar bisa diperiksa,
          // lanjut ke item berikutnya.
          if (pending.id !== undefined) rejectedPendingRef.current.add(pending.id);
          ditolak += 1;
          continue;
        }
      }
        const queue = await getPendingTransactions();
        setPendingOffline(queue);

        if (berhasil > 0) {
          const daftar = nomorTersinkron.slice(0, 3).join(', ');
          toast.success(
            berhasil === 1
              ? `Transaksi offline tersinkron sebagai ${daftar}.`
              : `${berhasil} transaksi offline tersinkron (${daftar}${berhasil > 3 ? ', ...' : ''}).`,
            { duration: 5000 }
          );
        }
        if (ditolak > 0) {
          toast.warning(
            `${ditolak} transaksi offline ditolak server (mis. stok tidak cukup). Periksa dan input ulang.`,
            { duration: 6000 }
          );
        }
        if (!silent && berhasil === 0 && ditolak === 0) {
          toast.error('Masih gagal mengirim transaksi offline. Coba lagi nanti.');
        }
      } finally {
        isSyncingRef.current = false;
        setIsRetryingPending(false);
      }
    },
    [pendingOffline, createTransactionMutation]
  );

  // Tombol manual "Kirim ulang" di keranjang: coba semua, termasuk yang tadi ditolak
  const handleRetryPending = useCallback(() => {
    rejectedPendingRef.current.clear();
    void syncPendingQueue({ silent: false });
  }, [syncPendingQueue]);

  // Cetak ulang struk sementara dari daftar antrean
  const handlePrintPending = useCallback(
    (pending: PendingTransaction) => {
      setLastReceipt(buildPendingReceipt(pending));
      setIsReceiptOpen(true);
    },
    [buildPendingReceipt]
  );

  // Sinkronisasi otomatis: saat koneksi kembali, saat halaman dibuka dengan
  // antrean tersisa, dan berkala selama masih ada antrean. Tanpa ini kasir
  // harus ingat menekan "Kirim ulang" sendiri.
  useEffect(() => {
    if (pendingOffline.length === 0) return;
    void syncPendingQueue({ silent: true });
  }, [pendingOffline.length, syncPendingQueue]);

  useEffect(() => {
    const handleOnline = () => {
      toast.info('Koneksi kembali. Mengirim transaksi offline...', { duration: 2000 });
      void syncPendingQueue({ silent: true });
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [syncPendingQueue]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (pendingOffline.length > 0 && navigator.onLine) {
        void syncPendingQueue({ silent: true });
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [pendingOffline.length, syncPendingQueue]);

  // Hold transaction (simpan sementara)
  const handleHoldTransaction = useCallback(async () => {
    if (cartItems.length === 0) return;

    try {
      await holdTransactionMutation.mutateAsync({
        tingkatHarga,
        diskonTotal,
        items: cartItems.map((item) => ({
          produkId: item.produkId.startsWith('qs-') ? null : item.produkId,
          produkSatuanId: item.produkSatuanId.startsWith('qs-') ? null : item.produkSatuanId,
          namaBarang: item.nama,
          barcode: item.barcode,
          jumlah: item.jumlah,
          satuan: item.satuan,
          konversi: item.konversi,
          hargaModal: item.hargaModal,
          // Modal final per satuan agar laba saat resume tetap akurat.
          hargaModalSatuan: item.produkId.startsWith('qs-') ? undefined : item.hargaModal,
          hargaJual: item.hargaJual,
          diskon: item.diskon,
          // Level harga asli item ini; penting agar resume mengembalikan harga sama.
          tingkatHarga: item.tingkatHarga ?? tingkatHarga,
          isQuickSale: item.produkId.startsWith('qs-'),
        })),
      });

      toast.success('Transaksi ditahan. Bisa dilanjutkan nanti.');
      setCartItems([]);
      setDiskonTotal(0);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal menahan transaksi');
    }
  }, [cartItems, tingkatHarga, diskonTotal, holdTransactionMutation]);

  // Shortcut keyboard kasir: F8 = bayar/checkout, F9 = hold transaksi.
  // (F10 tutup shift belum ada fiturnya; F1-F4 dilepas karena konflik browser.)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F8') {
        e.preventDefault();
        if (cartItems.length > 0 && !isPaymentOpen && !isConfirmDiscardOpen) {
          setIsPaymentOpen(true);
        }
      } else if (e.key === 'F9') {
        e.preventDefault();
        void handleHoldTransaction();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cartItems.length, isPaymentOpen, isConfirmDiscardOpen, handleHoldTransaction]);

  // Resume held transaction
  const handleResumeTransaction = useCallback(
    (trx: TransaksiWithDetails) => {
      const restoredItems: CartItem[] = trx.detailTransaksi.map((d) => {
        // Tingkat harga item: pakai yang tersimpan saat hold (transaksi lama
        // tanpa field ini fallback ke tingkat harga transaksi).
        const itemLevel = d.tingkatHarga ?? trx.tingkatHarga;
        // Satuan lain tidak ikut tersimpan di transaksi tertahan, jadi satuan utama
        // tetap bisa dipakai tapi dropdown satuan dinonaktifkan (1 satuan).
        const unit: CartItemUnit | null =
          d.produkSatuanId && d.produkId
            ? {
                id: d.produkSatuanId,
                namaSatuan: d.satuan,
                konversi: Number(d.konversi),
                // Modal per satuan sudah tersimpan final di transaksi hold.
                hargaModal: Number(d.hargaModal),
                // hargaJual tersimpan sudah sesuai level saat item di-hold.
                // Level lain diisi harga level terkait bila tersedia; UI
                // memakai hargaJual untuk item ini.
                harga1: Number(d.hargaJual),
                hargaGrosir: 0,
                minQtyGrosir: 0,
                harga2: Number(d.hargaJual),
                harga3: Number(d.hargaJual),
                harga4: Number(d.hargaJual),
              }
            : null;
        return {
          id: generateUUID(),
          produkId: d.produkId || `qs-${generateUUID()}`,
          produkSatuanId: d.produkSatuanId || `qs-${generateUUID()}`,
          nama: d.namaBarang,
          barcode: d.barcode,
          satuan: d.satuan,
          konversi: Number(d.konversi),
          jumlah: Number(d.jumlah),
          hargaModal: Number(d.hargaModal),
          hargaJual: Number(d.hargaJual),
          diskon: Number(d.diskon),
          subtotal: Number(d.subtotal),
          stokTersedia: -1, // stok diketahui ulang saat transaksi baru dibuat di server
          availableUnits: unit ? [unit] : [],
          tingkatHarga: itemLevel,
        };
      });

      setCartItems(restoredItems);
      setTingkatHarga(trx.tingkatHarga);
      setDiskonTotal(Number(trx.diskon));
      setIsHoldListOpen(false);
      setIsCartOpen(true);

      deleteHeldTransactionMutation.mutateAsync(trx.id).catch(() => {
        // Kalau gagal hapus, tetap lanjut; akan dibersihkan manual
      });

      toast.success(`Transaksi ${trx.nomor} dilanjutkan`);
    },
    [deleteHeldTransactionMutation]
  );

  // Delete held transaction
  const handleDeleteHeld = useCallback(
    async (id: string) => {
      try {
        await deleteHeldTransactionMutation.mutateAsync(id);
        toast.success('Transaksi tertahan dihapus');
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Gagal menghapus');
      }
    },
    [deleteHeldTransactionMutation]
  );

  // Tampilan keranjang berganti di antara daftar produk dan keranjang (split view)
  const showCart = isCartOpen;

  // Akun tanpa cabang tidak bisa menyimpan transaksi (stok & nomor transaksi per cabang).
  // Tampilkan peringatan sebelum kasir mengetik pesanan, bukan gagal saat bayar.
  if (user && !CABANG_ID) {
    return (
      <div className="flex h-[calc(100dvh-6rem)] items-center justify-center sm:h-[calc(100dvh-7rem)]">
        <div className="mx-auto max-w-sm rounded-xl border border-amber-200 bg-amber-50 p-5 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100">
            <Store className="h-6 w-6 text-amber-600" />
          </div>
          <p className="font-semibold text-amber-900">Akun belum punya cabang</p>
          <p className="mt-1 text-sm text-amber-800">
            Akun kasir ini belum ditempatkan pada cabang, jadi transaksi tidak bisa disimpan.
            Minta Owner mengisi cabang akun Anda di menu <b>Karyawan</b>, lalu login ulang.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100dvh-6rem)] flex-col sm:h-[calc(100dvh-7rem)]">
      {/* Toolbar atas: tingkat harga + akses keranjang */}
      <div className="mb-2 flex shrink-0 items-start gap-3">
        <div className="min-w-0 flex-1">
          <PriceLevelSelector
            levels={priceLevels}
            selected={tingkatHarga}
            onChange={handlePriceLevelChange}
          />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden items-center gap-2 rounded-lg border border-gray-200 bg-[#fdfbf7] px-3 py-2.5 text-sm shadow-sm md:flex">
            <Store className="h-4 w-4 text-gray-400" />
            <span className="font-medium text-gray-700">{user?.cabangNama || 'Cabang'}</span>
          </div>
          {!showCart && (
            <CartTriggerButton
              itemCount={cartItems.length}
              total={total}
              onClick={() => setIsCartOpen(true)}
            />
          )}
        </div>
      </div>

      {/* Dialog pilih satuan & jumlah sebelum masuk keranjang */}
      <UnitSelectionDialog
        produk={productForUnit}
        tingkatHarga={tingkatHarga}
        cabangId={CABANG_ID}
        reservedStokDasar={
          productForUnit ? (pendingReservedByProduk.get(productForUnit.id) ?? 0) : 0
        }
        qtyInCartBase={
          productForUnit
            ? cartItems
                .filter((i) => i.produkId === productForUnit.id)
                .reduce((sum, i) => sum + i.jumlah * (i.konversi || 1), 0)
            : 0
        }
        onClose={() => setProductForUnit(null)}
        onConfirm={(satuan, jumlah) => {
          if (productForUnit) {
            handleAddProduct(productForUnit, satuan, jumlah);
          }
          setProductForUnit(null);
        }}
      />

      {/* Area kerja: daftar produk + keranjang */}
      <div
        className={`flex min-h-0 flex-1 gap-4 ${!showCart && cartItems.length > 0 ? 'pb-16 lg:pb-0' : ''}`}
      >
        <div className="flex min-w-0 flex-1 flex-col">
          <ProductSearch
            onSelectProduct={handleAddProduct}
            onOpenProduct={setProductForUnit}
            onQuickSale={() => setIsQuickSaleOpen(true)}
            tingkatHarga={tingkatHarga}
            onCameraScan={() => setIsCameraScanOpen(true)}
            cabangId={CABANG_ID}
            getStockInfo={getStockInfo}
          />
        </div>

        {/* Keranjang: panel kanan di desktop, overlay geser di mobile */}
        <CartDrawer
          open={showCart}
          onClose={() => setIsCartOpen(false)}
          items={cartItems}
          tingkatHarga={tingkatHarga}
          priceLevelName={activeLevel?.nama || 'Eceran'}
          priceLevelColor={activeLevel?.warna || '#3498db'}
          subtotal={subtotal}
          diskon={diskonTotal}
          total={total}
          getMaxQty={getMaxQty}
          pendingOfflineCount={pendingOffline.length}
          pendingOfflineItems={pendingOffline}
          isRetryingPending={isRetryingPending}
          heldCount={heldTransactions.length}
          onUpdateQuantity={handleUpdateQuantity}
          onRemoveItem={handleRemoveItem}
          onChangeUnit={handleChangeUnit}
          onEditDiscount={handleEditDiscount}
          onChangeItemPriceLevel={handleItemPriceLevelChange}
          priceLevels={priceLevels}
          onClearCart={handleClearCart}
          onCheckout={() => {
            if (cartItems.length === 0) return;
            setIsPaymentOpen(true);
          }}
          onEditTotalDiscount={() => setIsTotalDiscountOpen(true)}
          onHold={handleHoldTransaction}
          onShowHeld={() => setIsHoldListOpen(true)}
          onRetryPending={handleRetryPending}
          onPrintPending={handlePrintPending}
        />
      </div>

      {/* Bar bawah mobile: buka keranjang saat tertutup dan sudah ada item */}
      {!showCart && cartItems.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-gray-200 bg-[#fdfbf7] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-4px_12px_rgba(0,0,0,0.06)] lg:hidden">
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="flex h-12 w-full items-center justify-between rounded-lg bg-primary px-4 text-white active:bg-primary/90"
          >
            <span className="flex items-center gap-2 text-sm font-semibold">
              <ShoppingCart className="h-4 w-4" />
              Keranjang ({cartItems.length})
            </span>
            <span className="flex items-center gap-1.5 text-sm font-bold tabular-nums">
              {new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(total)}
              <ChevronUp className="h-4 w-4" />
            </span>
          </button>
        </div>
      )}

      {/* Payment Dialog */}
      <PaymentDialog
        open={isPaymentOpen}
        onClose={() => setIsPaymentOpen(false)}
        total={total}
        onConfirm={handlePayment}
        settings={storeSettings ?? null}
      />

      {/* Quick Sale Dialog */}
      <QuickSaleDialog
        open={isQuickSaleOpen}
        onClose={() => setIsQuickSaleOpen(false)}
        onConfirm={handleQuickSale}
      />

      {/* Item Discount Dialog */}
      <ItemDiscountDialog
        open={isItemDiscountOpen}
        onClose={() => {
          setIsItemDiscountOpen(false);
          setSelectedItemForDiscount(null);
        }}
        onConfirm={handleApplyItemDiscount}
        itemName={selectedItemForDiscount?.nama || ''}
        itemPrice={selectedItemForDiscount?.hargaJual || 0}
        itemQuantity={selectedItemForDiscount?.jumlah || 0}
        currentDiscount={selectedItemForDiscount?.diskon || 0}
      />

      {/* Total Discount Dialog */}
      <TotalDiscountDialog
        open={isTotalDiscountOpen}
        onClose={() => setIsTotalDiscountOpen(false)}
        onConfirm={handleApplyTotalDiscount}
        subtotal={subtotal}
        currentDiscount={diskonTotal}
      />

      {/* Confirm Price Level Change Dialog */}
      <ConfirmDialog
        open={isConfirmChangeLevelOpen}
        onClose={() => {
          setIsConfirmChangeLevelOpen(false);
          setPendingTingkatHarga(null);
        }}
        onConfirm={confirmPriceLevelChange}
        title="Ganti Tingkatan Harga?"
        description={`Anda akan mengubah tingkatan harga dari ${activeLevel?.nama} ke ${
          priceLevels.find((l) => l.tingkat === pendingTingkatHarga)?.nama
        }. Harga semua item di keranjang akan berubah.`}
        confirmText="Ya, Ganti Harga"
        cancelText="Batal"
        variant="warning"
      />

      {/* Confirm hapus keranjang */}
      <ConfirmDialog
        open={isConfirmDiscardOpen}
        onClose={() => setIsConfirmDiscardOpen(false)}
        onConfirm={() => {
          doClearCart();
          setIsConfirmDiscardOpen(false);
        }}
        title="Kosongkan Keranjang?"
        description={`${cartItems.length} item akan dihapus dari keranjang. Tindakan ini tidak bisa dibatalkan.`}
        confirmText="Ya, Kosongkan"
        cancelText="Batal"
        variant="danger"
      />

      {/* Hold List Dialog */}
      <HoldListDialog
        open={isHoldListOpen}
        onClose={() => setIsHoldListOpen(false)}
        heldTransactions={heldTransactions}
        isLoading={isHeldLoading}
        onResume={handleResumeTransaction}
        onDelete={handleDeleteHeld}
        isDeleting={deleteHeldTransactionMutation.isPending}
      />

      {/* Receipt Dialog */}
      <ReceiptDialog
        open={isReceiptOpen}
        onClose={() => {
          setIsReceiptOpen(false);
          setLastReceipt(null);
        }}
        data={lastReceipt}
        settings={storeSettings ?? null}
      />

      {/* Camera Scan Dialog */}
      <CameraScanDialog
        open={isCameraScanOpen}
        onClose={() => setIsCameraScanOpen(false)}
        onScan={(barcode) => {
          setIsCameraScanOpen(false);
          void handleBarcodeScanned(barcode);
        }}
      />
    </div>
  );
}
