'use client';

import { MoreHorizontal, Pencil, Trash2, Eye, EyeOff, ChevronRight, Package, Copy } from 'lucide-react';
import { useState, useRef, useEffect } from 'react';
import { formatRupiah } from '@/lib/utils';
import type { ProdukWithDetails } from '@/types';

interface ProductTableProps {
  products: ProdukWithDetails[];
  onEdit: (product: ProdukWithDetails) => void;
  onDelete: (product: ProdukWithDetails) => void;
  /** Salin produk untuk membuat varian baru dengan cepat. */
  onDuplicate: (product: ProdukWithDetails) => void;
  /** Role tanpa hak ubah (KASIR): baris tidak bisa diklik, aksi hapus disembunyikan. */
  readOnly?: boolean;
  /** True bila baris ini paling bawah daftar: menu aksi dibuka ke atas agar tidak tertutup tepi tabel. */
  isLastRow?: boolean;
}

export function ProductTable({
  products,
  onEdit,
  onDelete,
  onDuplicate,
  readOnly = false,
}: ProductTableProps) {
  return (
    <>
      {/* ===== MOBILE: kartu, seluruh baris bisa ditekan untuk edit ===== */}
      <div className="space-y-2 md:hidden">
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            onEdit={onEdit}
            onDelete={onDelete}
            onDuplicate={onDuplicate}
            readOnly={readOnly}
          />
        ))}
      </div>

      {/* ===== DESKTOP: tabel, baris bisa diklik ===== */}
      <div className="hidden overflow-hidden rounded-lg border border-gray-200 bg-[#fdfbf7] md:block">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200 bg-[#f5f2ec]">
                <th className="px-4 py-3 text-left text-sm font-semibold uppercase tracking-wider text-gray-700">
                  Produk
                </th>
                <th className="px-4 py-3 text-left text-sm font-semibold uppercase tracking-wider text-gray-700">
                  Kategori
                </th>
                <th className="px-4 py-3 text-left text-sm font-semibold uppercase tracking-wider text-gray-700">
                  Satuan
                </th>
                <th className="px-4 py-3 text-right text-sm font-semibold uppercase tracking-wider text-gray-700">
                  Harga Modal
                </th>
                <th className="px-4 py-3 text-right text-sm font-semibold uppercase tracking-wider text-gray-700">
                  H1 (Eceran)
                </th>
                <th className="px-4 py-3 text-center text-sm font-semibold uppercase tracking-wider text-gray-700">
                  Stok
                </th>
                <th className="px-4 py-3 text-center text-sm font-semibold uppercase tracking-wider text-gray-700">
                  Status
                </th>
                <th className="px-4 py-3 text-right text-sm font-semibold uppercase tracking-wider text-gray-700">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {products.map((product, index) => (
                <ProductRow
                  key={product.id}
                  product={product}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onDuplicate={onDuplicate}
                  readOnly={readOnly}
                  isLastRow={index === products.length - 1}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

/** Satuan default untuk tampilan harga: utamakan default yang harganya terisi. */
function resolveDefaultSatuan(product: ProdukWithDetails) {
  const list = product.produkSatuan || [];
  const flagged = list.filter((s) => s.isDefault);
  const withPrice = flagged.find((s) => Number(s.harga1) > 0);
  return withPrice || flagged[0] || list.find((s) => Number(s.harga1) > 0) || list[0];
}

function TotalStokBadge({
  total,
  satuanDasar,
  unlimited = false,
  compact = false,
}: {
  total: number;
  satuanDasar: string;
  unlimited?: boolean;
  compact?: boolean;
}) {
  if (unlimited) {
    return (
      <span
        className={`inline-flex items-center rounded-full bg-blue-100 font-medium text-blue-700 ${
          compact ? 'px-2 py-0.5 text-sm' : 'px-2 py-1 text-sm'
        }`}
        title="Stok tidak terbatas: belum ada input stok awal. Kasir tetap bisa menjual."
      >
        ∞ {satuanDasar}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center rounded-full font-medium ${
        compact ? 'px-2 py-0.5 text-sm' : 'px-2 py-1 text-sm'
      } ${
        total <= 0
          ? 'bg-red-100 text-red-700'
          : total <= 10
            ? 'bg-amber-100 text-amber-700'
            : 'bg-green-100 text-green-700'
      }`}
    >
      {total} {satuanDasar}
    </span>
  );
}

/* ============================= MOBILE CARD ============================= */

function ProductCard({
  product,
  onEdit,
  onDelete,
  onDuplicate,
  readOnly = false,
}: {
  product: ProdukWithDetails;
  onEdit: (product: ProdukWithDetails) => void;
  onDelete: (product: ProdukWithDetails) => void;
  onDuplicate: (product: ProdukWithDetails) => void;
  readOnly?: boolean;
}) {
  const defaultSatuan = resolveDefaultSatuan(product);
  const totalStok = product.stok?.reduce((sum, s) => sum + Number(s.jumlah), 0) || 0;

  return (
    <div
      role={readOnly ? undefined : 'button'}
      tabIndex={readOnly ? undefined : 0}
      onClick={readOnly ? undefined : () => onEdit(product)}
      onKeyDown={
        readOnly
          ? undefined
          : (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onEdit(product);
              }
            }
      }
      className={`flex w-full items-center gap-3 rounded-xl border border-gray-200 bg-[#fdfbf7] p-3 text-left shadow-sm transition-colors ${
        readOnly ? '' : 'active:bg-[#f5f2ec]'
      } ${!product.isActive ? 'opacity-60' : ''}`}
    >
      <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg bg-[#ece8df]">
        <span className="text-xs font-semibold text-gray-500">
          {product.nama.substring(0, 2).toUpperCase()}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="truncate text-base font-semibold text-gray-900">{product.nama}</p>
          <span className="flex-shrink-0 text-sm font-bold tabular-nums text-gray-900">
            {defaultSatuan ? formatRupiah(Number(defaultSatuan.harga1)) : '-'}
          </span>
        </div>

        <div className="mt-0.5 flex items-center justify-between gap-2">
          <p className="truncate text-sm text-gray-600">
            {product.kategori?.nama || 'Tanpa kategori'}
            {defaultSatuan ? ` · per ${defaultSatuan.namaSatuan}` : ''}
          </p>
          <TotalStokBadge
            total={totalStok}
            satuanDasar={product.satuanDasar}
            unlimited={product.stok?.some((s) => s.stokTidakTerbatas) ?? false}
            compact
          />
        </div>

        <div className="mt-1 flex items-center gap-2">
          {product.barcode && (
            <span className="truncate font-mono text-sm text-gray-600">{product.barcode}</span>
          )}
          {!product.isActive && (
            <span className="inline-flex items-center gap-1 text-sm text-gray-600">
              <EyeOff className="h-3 w-3" /> Nonaktif
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-shrink-0 flex-col items-center gap-1">
        {!readOnly && (
          <button
            type="button"
            aria-label={`Salin ${product.nama}`}
            onClick={(e) => {
              e.stopPropagation();
              onDuplicate(product);
            }}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-gray-400 transition-colors active:bg-primary/10 active:text-primary"
          >
            <Copy className="h-4 w-4" />
          </button>
        )}
        {!readOnly && (
          <button
            type="button"
            aria-label={`Hapus ${product.nama}`}
            onClick={(e) => {
              e.stopPropagation();
              onDelete(product);
            }}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-gray-400 transition-colors active:bg-red-50 active:text-red-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
        {!readOnly && <ChevronRight className="h-4 w-4 text-gray-300" />}
      </div>
    </div>
  );
}

/* ============================= DESKTOP ROW ============================= */

function ProductRow({
  product,
  onEdit,
  onDelete,
  onDuplicate,
  readOnly = false,
  isLastRow = false,
}: {
  product: ProdukWithDetails;
  onEdit: (product: ProdukWithDetails) => void;
  onDelete: (product: ProdukWithDetails) => void;
  onDuplicate: (product: ProdukWithDetails) => void;
  readOnly?: boolean;
  isLastRow?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  const defaultSatuan = resolveDefaultSatuan(product);
  const totalStok = product.stok?.reduce((sum, s) => sum + Number(s.jumlah), 0) || 0;

  return (
    <tr
      onClick={readOnly ? undefined : () => onEdit(product)}
      className={`transition-colors ${
        readOnly ? '' : 'cursor-pointer hover:bg-[#ece8df]/60'
      } ${!product.isActive ? 'opacity-60' : ''}`}
      title={readOnly ? undefined : 'Klik untuk edit produk'}
    >
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-[#ece8df]">
            <span className="text-xs font-medium text-gray-500">
              {product.nama.substring(0, 2).toUpperCase()}
            </span>
          </div>
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-gray-900">{product.nama}</p>
            {product.barcode && (
              <p className="font-mono text-sm text-gray-600">{product.barcode}</p>
            )}
          </div>
        </div>
      </td>

      <td className="px-4 py-3">
        <span className="text-base text-gray-700">{product.kategori?.nama || '-'}</span>
      </td>

      <td className="px-4 py-3">
        <div className="flex flex-wrap gap-1">
          {product.produkSatuan?.map((satuan) => (
            <span
              key={satuan.id}
              className={`inline-flex items-center rounded px-2 py-0.5 text-sm font-semibold ${
                satuan.isDefault ? 'bg-primary/10 text-primary' : 'bg-[#ece8df] text-gray-600'
              }`}
            >
              {satuan.namaSatuan.toUpperCase()}
              {satuan.konversi > 1 && (
                <span className="ml-1 text-gray-400">({Number(satuan.konversi)})</span>
              )}
            </span>
          ))}
        </div>
      </td>

      <td className="px-4 py-3 text-right">
        <span className="text-base tabular-nums text-gray-700">
          {formatRupiah(Number(product.hargaModal))}
        </span>
      </td>

      <td className="px-4 py-3 text-right">
        <span className="text-base font-semibold tabular-nums text-gray-900">
          {defaultSatuan ? formatRupiah(Number(defaultSatuan.harga1)) : '-'}
        </span>
        {defaultSatuan && (
          <span className="ml-1 text-xs text-gray-500">/{defaultSatuan.namaSatuan}</span>
        )}
        {/* Info H2 Grosir bila diisi */}
        {defaultSatuan && Number(defaultSatuan.hargaGrosir) > 0 && Number(defaultSatuan.minQtyGrosir) > 0 && (
          <div className="mt-0.5 text-xs text-gray-500 tabular-nums">
            Grosir: {formatRupiah(Number(defaultSatuan.hargaGrosir))} /{defaultSatuan.namaSatuan}
            {' '}(≥ {Number(defaultSatuan.minQtyGrosir)} {product.satuanDasar})
          </div>
        )}
      </td>

      <td className="px-4 py-3 text-center">
        <TotalStokBadge
          total={totalStok}
          satuanDasar={product.satuanDasar}
          unlimited={product.stok?.some((s) => s.stokTidakTerbatas) ?? false}
        />
      </td>

      <td className="px-4 py-3 text-center">
        {product.isActive ? (
          <span className="inline-flex items-center gap-1 text-xs text-green-600">
            <Eye className="h-3.5 w-3.5" />
            Aktif
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-gray-400">
            <EyeOff className="h-3.5 w-3.5" />
            Nonaktif
          </span>
        )}
      </td>

      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
        {readOnly ? (
          <span className="text-xs text-gray-400">-</span>
        ) : (
        <div className="relative inline-block" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen(!menuOpen)}
            className="flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-[#ece8df]"
            aria-label={`Aksi untuk ${product.nama}`}
          >
            <MoreHorizontal className="h-5 w-5 text-gray-400" />
          </button>

          {menuOpen && (
            <div
              className={`absolute right-0 z-20 mt-1 w-40 rounded-lg border border-gray-200 bg-[#fdfbf7] py-1 shadow-lg ${
                isLastRow ? 'bottom-full mb-1' : 'top-full'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  onEdit(product);
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-[#f5f2ec]"
              >
                <Pencil className="h-4 w-4" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => {
                  onDuplicate(product);
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-[#f5f2ec]"
              >
                <Copy className="h-4 w-4" />
                Salin
              </button>
              <button
                type="button"
                onClick={() => {
                  onDelete(product);
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-4 w-4" />
                Hapus
              </button>
            </div>
          )}
        </div>
        )}
      </td>
    </tr>
  );
}
