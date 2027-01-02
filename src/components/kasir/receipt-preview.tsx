'use client';

import { formatRupiah } from '@/lib/utils';
import type { ReceiptData, ReceiptStoreSettings, ReceiptPriceLevel } from './receipt-dialog';
import { itemDisplayName } from './receipt-print';
import { RECEIPT_FONT_CSS, STORE_NAME_FONT_EM, clampReceiptTextScale, receiptBaseFontSizePx } from './receipt-config';

const METODE_LABEL: Record<string, string> = {
  TUNAI: 'Tunai',
  QRIS: 'QRIS',
  TRANSFER: 'Transfer',
  HUTANG: 'Hutang',
  SPLIT: 'Split',
};

interface ReceiptPreviewProps {
  data: ReceiptData;
  settings: ReceiptStoreSettings | null;
  /** Lebar area cetak efektif (76mm untuk 80mm, 48mm untuk 58mm). */
  width?: string;
  className?: string;
  /** Tingkat harga untuk prefix kode di nama barang (mis. "E • GG DELUX"). */
  priceLevels?: ReceiptPriceLevel[];
}

/**
 * Preview struk yang dipakai BAIK di dialog setelah pembayaran MAUPUN di
 * halaman pengaturan, supaya keduanya identik (font, ukuran, isi, urutan).
 * Style-nya harus sama persis dengan style yang disalin ke iframe cetak
 * browser/PDF di receipt-dialog.tsx (handlePrint).
 */
export function ReceiptPreview({ data, settings, width = '76mm', className = '', priceLevels = [] }: ReceiptPreviewProps) {
  const formatTanggal = (date: Date) =>
    new Date(date).toLocaleString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <div
      className={`receipt-print-area mx-auto my-4 overflow-y-auto bg-white text-gray-900 ${className}`}
      style={{
        width,
        fontFamily: RECEIPT_FONT_CSS[settings?.receiptFont ?? 'monospace'] ?? RECEIPT_FONT_CSS.monospace,
        fontSize: `${receiptBaseFontSizePx(settings?.receiptTextScale)}px`,
        lineHeight: 1.25,
      }}
    >
      {/* Header toko */}
      <div className="text-center">
        {settings?.logo && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={settings.logo}
            alt="Logo toko"
            className="mx-auto mb-2 h-14 w-auto max-w-full object-contain"
          />
        )}
        <p className="font-bold uppercase" style={{ fontSize: `${STORE_NAME_FONT_EM}em`, lineHeight: 1.15 }}>{settings?.namaToko || 'TK.HAMZAH'}</p>
        {settings?.alamat && <p className="mt-0.5">{settings.alamat}</p>}
        {settings?.telepon && <p>{settings.telepon}</p>}
      </div>

      <div className="my-2 border-t border-dashed border-gray-400" />

      {/* Penanda struk sementara (penjualan offline) */}
      {data.pending && (
        <div className="mb-2 border border-dashed border-amber-500 px-1.5 py-1 text-center text-[10px] font-bold uppercase text-amber-700">
          Struk sementara
          <br />
          belum tersinkron ke server
        </div>
      )}

      {/* Info transaksi */}
      <div className="space-y-0.5">
        <div className="flex justify-between gap-2">
          <span>No: {data.nomor}</span>
          <span className="whitespace-nowrap">{formatTanggal(data.tanggal)}</span>
        </div>
        {data.kasirNama && <p>Kasir: {data.kasirNama}</p>}
        {data.kodeHarga && <p className="whitespace-nowrap">KODE: {data.kodeHarga}</p>}
      </div>

      <div className="my-2 border-t border-dashed border-gray-400" />

      {/* Items: jarak sekitar setengah baris, setara BRIDGE_ITEM_GAP di cetakan */}
      <div className="space-y-[0.6em]">
        {data.items.map((item, idx) => (
          <div key={idx}>
            <p className="font-medium">{itemDisplayName(item, priceLevels)}</p>
            <div className="flex justify-between tabular-nums">
              <span>
                {item.jumlah} {item.satuan} x {formatRupiah(item.hargaJual)}
              </span>
              <span>{formatRupiah(item.subtotal)}</span>
            </div>
            {item.diskon > 0 && (
              <div className="flex justify-between text-gray-600 tabular-nums">
                <span>Diskon</span>
                <span>-{formatRupiah(item.diskon)}</span>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="my-2 border-t border-dashed border-gray-400" />

      {/* Totals */}
      <div className="space-y-0.5">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatRupiah(data.subtotal)}</span>
        </div>
        {data.diskon > 0 && (
          <div className="flex justify-between">
            <span>Diskon</span>
            <span className="tabular-nums">-{formatRupiah(data.diskon)}</span>
          </div>
        )}
        <div className="flex justify-between text-sm font-bold">
          <span>TOTAL</span>
          <span className="tabular-nums">{formatRupiah(data.total)}</span>
        </div>
        <div className="flex justify-between">
          <span>{METODE_LABEL[data.metodeBayar] || data.metodeBayar}</span>
          <span className="tabular-nums">{formatRupiah(data.jumlahBayar)}</span>
        </div>
        {data.metodeBayar === 'TUNAI' && (
          <div className="flex justify-between">
            <span>Kembalian</span>
            <span className="tabular-nums">{formatRupiah(data.kembalian)}</span>
          </div>
        )}
      </div>

      <div className="my-2 border-t border-dashed border-gray-400" />

      {/* Footer resi */}
      <div className="text-center">
        <p className="font-bold uppercase">Terima kasih telah berbelanja</p>
        {settings?.footerStruk && settings.footerStruk.trim() !== 'Terima kasih telah berbelanja' && (
          <p className="mt-0.5 whitespace-pre-line">{settings.footerStruk}</p>
        )}
        <p className="mt-1 text-[10px] leading-snug">
          Struk ini bukti pembayaran sah.
          <br />
          Barang yang sudah dibeli tidak dapat dikembalikan
          kecuali sesuai ketentuan toko.
        </p>
      </div>

      {data.pending && (
        <p className="mt-2 text-center text-[10px] leading-snug">
          Simpan struk ini. Nomor resmi muncul setelah transaksi terkirim ke server.
        </p>
      )}
    </div>
  );
}

export default ReceiptPreview;
