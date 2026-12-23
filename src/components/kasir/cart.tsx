'use client';

import { useState, useRef, useEffect } from 'react';
import { ShoppingCart, Minus, Plus, Trash2 } from 'lucide-react';
import { cn, formatRupiah } from '@/lib/utils';
import { getH2Price } from '@/lib/constants/price-levels';
import type { CartItem, CartItemUnit } from '@/types';

export interface PriceLevelOption {
  tingkat: number;
  nama: string;
  warna: string;
}

interface CartProps {
  items: CartItem[];
  tingkatHarga: number;
  priceLevels: PriceLevelOption[];
  onUpdateQuantity: (itemId: string, newQuantity: number) => void;
  onRemoveItem: (itemId: string) => void;
  /** Ganti tingkat harga untuk SATU item saja */
  onChangeItemPriceLevel: (itemId: string, tingkat: number) => void;
  /** Batas stok dalam satuan item (qty dasar / konversi). undefined = tanpa batas (quick sale). */
  getMaxQty?: (item: CartItem) => number | undefined;
}

export function Cart({
  items,
  tingkatHarga,
  priceLevels,
  onUpdateQuantity,
  onRemoveItem,
  onChangeItemPriceLevel,
  getMaxQty,
}: CartProps) {
  if (items.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 py-12">
        <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-[#ece8df]">
          <ShoppingCart className="h-10 w-10 text-gray-300" />
        </div>
        <p className="text-base font-semibold text-gray-600">Keranjang masih kosong</p>
        <p className="mt-1 max-w-[16rem] text-center text-sm text-gray-400">
          Scan barcode, klik produk, atau gunakan Quick Sale untuk memulai transaksi
        </p>
      </div>
    );
  }

  const totalQty = items.reduce((sum, item) => sum + item.jumlah, 0);

  return (
    <div>
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-200 bg-[#fdfbf7]/95 px-4 py-2 text-xs text-gray-500 backdrop-blur">
        <span className="font-medium">Daftar belanja</span>
        <span className="tabular-nums">
          {items.length} jenis · {totalQty} qty
        </span>
      </div>
      <div className="divide-y divide-gray-100">
        {items.map((item, index) => (
          <CartItemRow
            key={item.id}
            item={item}
            index={index + 1}
            tingkatHarga={tingkatHarga}
            priceLevels={priceLevels}
            maxQty={getMaxQty?.(item)}
            onUpdateQuantity={onUpdateQuantity}
            onRemoveItem={onRemoveItem}
            onChangeItemPriceLevel={onChangeItemPriceLevel}
          />
        ))}
      </div>
    </div>
  );
}

interface CartItemRowProps {
  item: CartItem;
  index: number;
  tingkatHarga: number;
  priceLevels: PriceLevelOption[];
  maxQty?: number;
  onUpdateQuantity: (itemId: string, newQuantity: number) => void;
  onRemoveItem: (itemId: string) => void;
  onChangeItemPriceLevel: (itemId: string, tingkat: number) => void;
}

function CartItemRow({
  item,
  index,
  tingkatHarga,
  priceLevels,
  maxQty,
  onUpdateQuantity,
  onRemoveItem,
  onChangeItemPriceLevel,
}: CartItemRowProps) {
  const [qtyDraft, setQtyDraft] = useState<string | null>(null);
  const [isLevelMenuOpen, setIsLevelMenuOpen] = useState(false);

  // Tingkat harga item ini: pakai milik item jika sudah di-set, fallback ke global
  const itemTingkat = item.tingkatHarga ?? tingkatHarga;
  const itemLevel = priceLevels.find((l) => l.tingkat === itemTingkat);

  // Harga untuk dropdown ganti satuan / tingkat di keranjang. H2: harga
  // grosir dievaluasi dari qty dasar item ini (sudah termasuk konversi).
  // Status stok: berapa lagi yang masih bisa ditambahkan dalam satuan item ini
  const remainingQty = maxQty === undefined ? undefined : maxQty - item.jumlah;
  const isOutOfStock = maxQty !== undefined && maxQty <= 0;
  const isLowStock = maxQty !== undefined && !isOutOfStock && maxQty < 5;
  const isOverStock = remainingQty !== undefined && remainingQty < 0;

  // Ketik jumlah: pakai draft supaya user bisa menghapus dulu sebelum mengetik angka baru
  const commitDraft = () => {
    if (qtyDraft === null) return;
    const value = parseInt(qtyDraft, 10);
    setQtyDraft(null);
    if (!isNaN(value) && value >= 0 && value !== item.jumlah) {
      onUpdateQuantity(item.id, value);
    }
  };

  return (
    <div
      className={cn(
        'px-3 py-1.5 transition-colors',
        isOverStock ? 'bg-red-50/70 hover:bg-red-50' : 'hover:bg-[#f5f2ec]'
      )}
    >
      {/* Baris tunggal minimalis: nama + stok, qty control, subtotal, hapus */}
      <div className="flex items-center gap-2">
        <span className="w-4 shrink-0 text-right text-[11px] font-semibold text-gray-400 tabular-nums">
          {index}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <h4
              className="line-clamp-2 break-words text-sm font-semibold leading-tight text-gray-900"
              title={item.nama}
            >
              {item.nama}
            </h4>
            <button
              type="button"
              onClick={() => setIsLevelMenuOpen((v) => !v)}
              className="shrink-0 rounded px-1 text-[10px] font-bold text-white"
              style={{ backgroundColor: itemLevel?.warna || '#6b7280' }}
              title="Ganti tingkat harga item ini"
              aria-label={`Tingkat harga ${item.nama}`}
            >
              {itemLevel?.nama || `T${itemTingkat}`}
            </button>
          </div>
          <p className="truncate text-[11px] leading-tight text-gray-500">
            {item.satuan} · @{formatRupiah(item.hargaJual)}
            {maxQty !== undefined && (
              <>
                {' · '}
                <span className={isOverStock ? 'font-semibold text-red-600' : isLowStock ? 'text-amber-600' : ''}>
                  {isOverStock
                    ? `stok kurang ${Math.abs(remainingQty ?? 0)} (sisa ${maxQty})`
                    : `stok ${maxQty}`}
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center overflow-hidden rounded-md border border-gray-200">
          <button
            type="button"
            onClick={() => onUpdateQuantity(item.id, item.jumlah - 1)}
            className="flex h-8 w-8 items-center justify-center text-gray-600 transition-colors hover:bg-[#ece8df] active:bg-gray-200"
            aria-label="Kurangi jumlah"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <input
            type="text"
            inputMode="numeric"
            value={qtyDraft ?? String(item.jumlah)}
            onChange={(e) => setQtyDraft(e.target.value.replace(/\D/g, ''))}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                setQtyDraft(null);
                e.currentTarget.blur();
              }
            }}
            className="w-9 border-x border-gray-200 py-1 text-center text-sm font-bold text-gray-900 tabular-nums focus:bg-primary/5 focus:outline-none"
            aria-label={`Jumlah ${item.nama}`}
          />
          <button
            type="button"
            onClick={() => onUpdateQuantity(item.id, item.jumlah + 1)}
            disabled={remainingQty !== undefined && remainingQty <= 0}
            className="flex h-8 w-8 items-center justify-center text-gray-600 transition-colors hover:bg-[#ece8df] active:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-30"
            aria-label="Tambah jumlah"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        <p className="w-24 shrink-0 whitespace-nowrap text-right text-sm font-bold text-gray-900 tabular-nums">
          {formatRupiah(item.subtotal)}
        </p>
        <button
          type="button"
          onClick={() => onRemoveItem(item.id)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-red-50 hover:text-red-500"
          title="Hapus item"
          aria-label={`Hapus ${item.nama}`}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {/* Menu pilih tingkat harga item ini (multi tingkat dalam 1 transaksi) */}
      {isLevelMenuOpen && (
        <div className="ml-6 mt-1 flex flex-wrap gap-1 rounded-md border border-gray-200 bg-[#fdfbf7] p-1.5 shadow-sm">
          {priceLevels.map((level) => {
            const active = itemTingkat === level.tingkat;
            return (
              <button
                key={level.tingkat}
                type="button"
                onClick={() => {
                  onChangeItemPriceLevel(item.id, level.tingkat);
                  setIsLevelMenuOpen(false);
                }}
                className={cn(
                  'flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors',
                  active ? 'text-white' : 'text-gray-700 hover:bg-[#f5f2ec]'
                )}
                style={active ? { backgroundColor: level.warna } : undefined}
              >
                {level.nama} (T{level.tingkat})
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
