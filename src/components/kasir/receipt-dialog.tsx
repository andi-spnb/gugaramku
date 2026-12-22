'use client';

import { useRef, useEffect, useState } from 'react';
import { X, Printer, CheckCircle2, CloudOff } from 'lucide-react';
import { formatRupiah } from '@/lib/utils';
import { createPrintJob } from '@/lib/api';
import { validateDiscoveredPrinter } from './receipt-print';
import type { DiscoveredPrinter } from '@delicity/capacitor-thermal-printer';

export interface ReceiptStoreSettings {
  namaToko: string;
  alamat?: string | null;
  telepon?: string | null;
  logo?: string | null;
  footerStruk?: string | null;
  printerSize?: string;
  /** Font struk saat cetak lewat browser/PDF. */
  receiptFont?: 'monospace' | 'sans' | 'serif';
  /** Skala teks struk saat cetak lewat browser/PDF (default 1). */
  receiptTextScale?: number;
  /** Cetak otomatis saat dialog resi terbuka (pengaturan toko). */
  autoPrintStruk?: boolean;
}

export interface ReceiptItem {
  namaBarang: string;
  jumlah: number;
  satuan: string;
  hargaJual: number;
  diskon: number;
  subtotal: number;
  /** Tingkat harga item (1-10); untuk baris KODE di resi. */
  tingkatHarga?: number;
}

export interface ReceiptData {
  nomor: string;
  tanggal: Date;
  items: ReceiptItem[];
  subtotal: number;
  diskon: number;
  total: number;
  metodeBayar: string;
  jumlahBayar: number;
  kembalian: number;
  kasirNama?: string | null;
  /** Kode tingkat harga yang dipakai transaksi, mis. "E1, E2" (baris KODE). */
  kodeHarga?: string | null;
  /**
   * Transaksi belum tersinkron ke server (dibayar saat offline).
   * Struk tetap dicetak sebagai bukti sementara; nomor resmi menyusul.
   */
  pending?: boolean;
  /** Kunci idempotensi; dipakai mencocokkan struk sementara dengan nomor resmi. */
  clientRef?: string | null;
  /** ID transaksi server (untuk job cetak via PC bridge). */
  transaksiId?: string | null;
}

interface ReceiptDialogProps {
  open: boolean;
  onClose: () => void;
  data: ReceiptData | null;
  settings: ReceiptStoreSettings | null;
}

const METODE_LABEL: Record<string, string> = {
  TUNAI: 'Tunai',
  QRIS: 'QRIS',
  TRANSFER: 'Transfer',
  HUTANG: 'Hutang',
  SPLIT: 'Split',
};

export function ReceiptDialog({ open, onClose, data, settings }: ReceiptDialogProps) {
  const printRef = useRef<HTMLDivElement>(null);
  const [nativeAvailable, setNativeAvailable] = useState(false);
  const [printerState, setPrinterState] = useState('Memeriksa dukungan aplikasi...');
  const [isPrintingNative, setIsPrintingNative] = useState(false);
  const [isPrintingBridge, setIsPrintingBridge] = useState(false);
  const [discoveredPrinters, setDiscoveredPrinters] = useState<Array<Pick<DiscoveredPrinter, 'id' | 'name' | 'transport' | 'adapter'>>>([]);
  const [isDiscovering, setIsDiscovering] = useState(false);

  const refreshPrinterState = async () => {
    try {
      const { ThermalPrinter } = await import('@delicity/capacitor-thermal-printer');
      const [{ profile }, { profiles }] = await Promise.all([
        ThermalPrinter.getDefaultPrinter(),
        ThermalPrinter.getSavedPrinters(),
      ]);
      setDiscoveredPrinters(profiles.map(({ id, name, transport, adapter }) => ({ id, name, transport, adapter })));
      setPrinterState(profile ? `Printer aktif: ${profile.name} (${profile.transport})` : 'Belum ada printer tersimpan.');
    } catch (error) {
      setPrinterState(error instanceof Error ? `Status printer: ${error.message}` : 'Status printer belum tersedia.');
    }
  };

  const handleDiscoverPrinters = async () => {
    if (isDiscovering) return;
    setIsDiscovering(true);
    setPrinterState('Memindai USB, Bluetooth, BLE, dan printer jaringan...');
    try {
      const { ThermalPrinter } = await import('@delicity/capacitor-thermal-printer');

      // Diagnostik: Bluetooth adapter hidup?
      let btOn = false;
      try {
        const { enabled } = await ThermalPrinter.isBluetoothEnabled();
        btOn = enabled;
      } catch { btOn = false; }

      // Diagnostik: status izin sebelum & sesudah diminta.
      const permsBefore = await ThermalPrinter.checkPermissions();
      const perms = await ThermalPrinter.requestPermissions();
      const btGranted = perms.bluetoothScan === 'granted' && perms.bluetoothConnect === 'granted';

      const discoverResult = await ThermalPrinter.discoverPrinters({ timeoutMs: 12000, includePaired: true, emitPartialResults: false });
      const { printers } = discoverResult;
      const failedSources = (discoverResult as unknown as { failedSources?: string[] }).failedSources;
      const validPrinters = printers.filter(validateDiscoveredPrinter);
      setDiscoveredPrinters(validPrinters);

      if (!btOn) {
        setPrinterState('Bluetooth MATI. Nyalakan Bluetooth di perangkat, pastikan printer sudah pairing di pengaturan Android, lalu tekan Cari Printer lagi.');
      } else if (!btGranted) {
        setPrinterState(`Izin Bluetooth belum diberikan (scan: ${perms.bluetoothScan}, connect: ${perms.bluetoothConnect}). Buka Pengaturan aplikasi > Izin, izinkan Bluetooth dan Lokasi, lalu coba lagi.`);
      } else if (validPrinters.length) {
        setPrinterState(`Ditemukan ${validPrinters.length} printer. Pilih untuk uji koneksi.`);
      } else {
        const failed = (failedSources ?? []).filter((s) => s !== 'epson' && s !== 'star' && s !== 'brother' && s !== 'zebra');
        const hint = failed.length ? ` Sumber gagal: ${failed.join(', ')}.` : '';
        setPrinterState(`Tidak ada printer ditemukan.${hint} Pastikan: (1) printer sudah DI-PAIRING di Pengaturan Android > Bluetooth, (2) nama printer mengandung kata print/thermal/POS, (3) printer dalam mode discoverable.${` [izin: scan=${permsBefore.bluetoothScan}, loc=${permsBefore.location}]`}`);
      }
    } catch (error) {
      setPrinterState(`Pemindaian gagal: ${error instanceof Error ? error.message : 'akses printer tidak tersedia.'}`);
    } finally {
      setIsDiscovering(false);
    }
  };

  const handleSelectPrinter = async (printerId: string) => {
    try {
      const { ThermalPrinter } = await import('@delicity/capacitor-thermal-printer');
      await ThermalPrinter.connectPrinter({ printerId, timeoutMs: 12000 });
      const { profile } = await ThermalPrinter.setDefaultPrinter({ printerId });
      setPrinterState(`Printer tersimpan: ${profile.name}. Cetak struk uji sebelum digunakan.`);
      await refreshPrinterState();
    } catch (error) {
      setPrinterState(`Printer tidak dapat dihubungkan: ${error instanceof Error ? error.message : 'perangkat tidak kompatibel.'}`);
    }
  };

  useEffect(() => {
    let alive = true;
    if (!open) return;
    void import('@capacitor/core').then(({ Capacitor }) => {
      if (!alive) return;
      const available = Capacitor.isNativePlatform();
      setNativeAvailable(available);
      setPrinterState(available ? 'Membaca printer tersimpan...' : 'Cetak thermal native hanya tersedia di aplikasi Android.');
      if (!available) return;
      return refreshPrinterState();
    }).catch(() => {
      if (alive) setPrinterState('Fitur printer native belum tersedia di aplikasi ini.');
    });
    return () => { alive = false; };
  }, [open]);

  const handleNativePrint = async () => {
    if (!data || isPrintingNative) return;
    setIsPrintingNative(true);
    try {
      if (!nativeAvailable) throw new Error('Cetak thermal native hanya tersedia di aplikasi Android. Gunakan Cetak Browser / PDF.');
      const { ThermalPrinter } = await import('@delicity/capacitor-thermal-printer');
      const { createReceiptPrintJob } = await import('./receipt-print');
      const job = createReceiptPrintJob(data, settings);
      const { profile } = await ThermalPrinter.getDefaultPrinter();
      if (!profile) throw new Error('Belum ada printer tersimpan. Opsi hubungkan dan pilih printer sedang disiapkan.');
      await ThermalPrinter.printText({ printerId: profile.id, items: job.items, paperWidthMm: job.paper === '80mm' ? 80 : 58, encoding: 'CP858', timeoutMs: 20000 });
      setPrinterState(`Terkirim ke ${profile.name}. Pastikan hasil cetak fisik sesuai.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Printer native tidak tersedia.';
      setPrinterState(`Cetak gagal: ${message}`);
    } finally {
      setIsPrintingNative(false);
    }
  };

  // Cetak via PC bridge: kirim job ke antrean server, agent Windows di PC yang
  // terhubung printer Epson USB polling lalu mencetak. Dipakai dari HP/browser.
  const handleBridgePrint = async () => {
    if (!data || isPrintingBridge) return;
    setIsPrintingBridge(true);
    try {
      const { createReceiptPrintJob } = await import('./receipt-print');
      const job = createReceiptPrintJob(data, settings);
      const response = await createPrintJob({
        transaksiId: data.transaksiId ?? null,
        nomor: data.nomor,
        payload: job.items,
      });
      if (!response.success) throw new Error(response.error?.message || 'Gagal membuat job cetak');
      // Server mengembalikan job yang sudah ada bila transaksi ini masih
      // punya job aktif (anti-duplikat). Tunjukkan pesannya ke kasir.
      setPrinterState(
        response.message
          ? `${response.message}. PC printer (agent) akan mencetak dalam beberapa detik.`
          : 'Job cetak dikirim ke antrean. PC printer (agent) akan mencetak dalam beberapa detik.'
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal mengirim job cetak.';
      setPrinterState(`Cetak via PC gagal: ${message}. Pastikan agent di PC printer berjalan.`);
    } finally {
      setIsPrintingBridge(false);
    }
  };

  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = '';
      };
    }
  }, [open]);

  // Cetak otomatis (pengaturan toko: autoPrintStruk). Dijalankan sekali per
  // pembukaan dialog; gagal cetak TIDAK memengaruhi status transaksi.
  const autoPrintRef = useRef('');
  useEffect(() => {
    if (!open || !data || !settings?.autoPrintStruk) return;
    const stamp = `${data.nomor}-${data.tanggal instanceof Date ? data.tanggal.getTime() : data.tanggal}`;
    if (autoPrintRef.current === stamp) return;
    autoPrintRef.current = stamp;
    const timer = setTimeout(() => {
      if (nativeAvailable) {
        void handleNativePrint();
      } else {
        handlePrint();
      }
    }, 400);
    return () => clearTimeout(timer);
    // handlePrint/handleNativePrint/data/settings digunakan pada saat trigger;
    // stamp memastikan cetak hanya sekali per resi walau dependency berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, data, settings?.autoPrintStruk, nativeAvailable]);

  if (!open || !data) return null;

  const printerSize = settings?.printerSize === '80mm' ? '80mm' : '58mm';
  const paperWidth = printerSize === '80mm' ? '76mm' : '48mm'; // area cetak efektif

  const handlePrint = () => {
    // Cetak hanya area struk lewat iframe tersembunyi.
    // window.print() biasa mencetak seluruh halaman (termasuk dashboard di belakang dialog).
    const area = printRef.current;
    if (!area) return;

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.src = 'about:blank';
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    const doc = win?.document;
    if (!win || !doc) {
      iframe.remove();
      window.print();
      return;
    }

    const width = printerSize === '80mm' ? '80mm' : '58mm';
    const font = settings?.receiptFont === 'sans'
      ? "'Roboto', 'Arial', sans-serif"
      : settings?.receiptFont === 'serif'
        ? "'Tinos', 'Times New Roman', serif"
        : "'Courier New', monospace";
    const scale = Math.min(2, Math.max(0.75, Number(settings?.receiptTextScale) || 1));
    const scalePx = 12 * scale;

    // Salin computed style dari pratinjau supaya tampilan print persis sama
    // dengan yang terlihat di dialog (font, ukuran, lebar, perataan).
    const previewStyle = window.getComputedStyle(area);
    const inlineRules: string[] = [];
    const elements = [area, ...Array.from(area.querySelectorAll<HTMLElement>('*'))];
    const serialized = elements.map((el, index) => {
      const cs = index === 0 ? previewStyle : window.getComputedStyle(el);
      // Kelas Tailwind di pratinjau tidak berlaku di iframe (tanpa stylesheet),
      // jadi setiap properti kunci disalin eksplisit. font-size diambil dari
      // computed style (px) sehingga style inline seperti 1.6em pada nama toko
      // ikut tersalin dengan ukuran finalnya.
      const rule = [
        `font-family:${cs.fontFamily}`,
        `font-size:${cs.fontSize}`,
        `font-weight:${cs.fontWeight}`,
        `font-style:${cs.fontStyle}`,
        `line-height:${cs.lineHeight}`,
        `text-align:${cs.textAlign}`,
        `text-transform:${cs.textTransform}`,
        `letter-spacing:${cs.letterSpacing}`,
        `color:#000`,
        `margin:${index === 0 ? '0' : cs.margin}`,
        `padding:${index === 0 ? '0' : cs.padding}`,
        `border-top:${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`,
        `border-bottom:${cs.borderBottomWidth} ${cs.borderBottomStyle} ${cs.borderBottomColor}`,
        `border-left:${cs.borderLeftWidth} ${cs.borderLeftStyle} ${cs.borderLeftColor}`,
        `border-right:${cs.borderRightWidth} ${cs.borderRightStyle} ${cs.borderRightColor}`,
        `display:${index === 0 ? 'block' : cs.display}`,
        `width:${index === 0 ? '100%' : cs.width}`,
        `justify-content:${cs.justifyContent}`,
        `align-items:${cs.alignItems}`,
        `gap:${cs.gap}`,
        `white-space:${cs.whiteSpace}`,
        `overflow:${index === 0 ? 'visible' : cs.overflow}`,
      ].join(';');
      return `.rp-${index}{${rule}}`;
    });
    inlineRules.push(...serialized);

    // Tandai elemen dengan kelas unik supaya CSS inline bisa dipakai.
    elements.forEach((el, index) => {
      el.classList.add(`rp-${index}`);
    });

    const html = `<!doctype html><html><head><meta charset="utf-8">
      <title>Struk</title>
      <style>
        @page { size: ${width} auto; margin: 0; }
        html, body { margin: 0; padding: 0; background: #fff; }
        body { width: ${width}; padding: 2mm; font-family: ${font}; font-size: ${scalePx}px; line-height: 1.25; color: #000; }
        .receipt-print-area { width: 100% !important; padding: 0 !important; margin: 0 !important; overflow: visible !important; }
        ${inlineRules.join('\n')}
      </style>
      </head><body>${area.outerHTML}</body></html>`;

    const writeAndPrint = () => {
      try {
        doc.open();
        doc.write(html);
        doc.close();
      } catch {
        window.print();
        iframe.remove();
        return;
      }
      // Cetak setelah dokumen selesai ditulis; onload iframe sudah terpicu
      // sebelum write, jadi pakai timeout tunggal.
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } catch {
          window.print();
        }
        setTimeout(() => iframe.remove(), 500);
      }, 300);
    };

    // Tunggu iframe selesai load about:blank sebelum menulis dokumen.
    if (doc.readyState === 'loading') {
      iframe.onload = () => setTimeout(writeAndPrint, 0);
      setTimeout(writeAndPrint, 1000);
    } else {
      writeAndPrint();
    }

    // Bersihkan kelas sementara di pratinjau agar tidak memengaruhi tampilan dialog.
    elements.forEach((el, index) => {
      el.classList.remove(`rp-${index}`);
    });

  };

  const formatTanggal = (date: Date) =>
    new Date(date).toLocaleString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />

      {/* Dialog */}
      <div className="relative flex w-full max-w-sm flex-col overflow-hidden rounded-xl bg-[#fdfbf7] shadow-xl">
        {/* Header (hidden on print) */}
        <div className="print:hidden flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <div className="flex items-center gap-2">
            {data.pending ? (
              <CloudOff className="h-5 w-5 text-amber-600" />
            ) : (
              <CheckCircle2 className="h-5 w-5 text-green-600" />
            )}
            <h3 className="text-lg font-semibold text-gray-900">
              {data.pending ? 'Transaksi Tersimpan Offline' : 'Transaksi Berhasil'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-[#ece8df] hover:text-gray-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Receipt preview */}
        <div
          ref={printRef}
          className="receipt-print-area mx-auto my-4 overflow-y-auto bg-white text-gray-900"
          style={{
            width: paperWidth,
            fontFamily: settings?.receiptFont === 'sans'
              ? "'Roboto', 'Arial', sans-serif"
              : settings?.receiptFont === 'serif'
                ? "'Tinos', 'Times New Roman', serif"
                : "'Courier New', monospace",
            fontSize: `${12 * (Math.min(2, Math.max(0.75, Number(settings?.receiptTextScale)) || 1))}px`,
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
            <p className="font-bold uppercase" style={{ fontSize: '1.6em', lineHeight: 1.15 }}>{settings?.namaToko || 'TK.HAMZAH'}</p>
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

          {/* Items */}
          <div className="space-y-1.5">
            {data.items.map((item, idx) => (
              <div key={idx}>
                <p className="font-medium">{item.namaBarang}</p>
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
              Struk ini adalah bukti pembayaran yang sah.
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

        {/* Actions (hidden on print) */}
        <div className="print:hidden flex flex-col gap-3 border-t border-gray-200 bg-[#f5f2ec] px-5 py-4">
          <p className="text-xs text-gray-600" role="status">{printerState}</p>
          {nativeAvailable && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleDiscoverPrinters}
                disabled={isDiscovering || isPrintingNative}
                className="flex-1 rounded-lg border border-gray-300 bg-[#fdfbf7] px-3 py-2 text-sm font-medium text-gray-700 hover:bg-[#ece8df] disabled:opacity-50"
              >
                {isDiscovering ? 'Memindai...' : 'Cari Printer'}
              </button>
              {discoveredPrinters.length > 0 && (
                <select
                  aria-label="Pilih printer thermal"
                  defaultValue=""
                  onChange={(event) => { if (event.target.value) void handleSelectPrinter(event.target.value); }}
                  className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-[#fdfbf7] px-2 py-2 text-sm text-gray-700"
                >
                  <option value="" disabled>Pilih printer</option>
                  {discoveredPrinters.map((printer) => (
                    <option key={printer.id} value={printer.id}>
                      {printer.name} · {printer.transport} · {printer.adapter}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
          {nativeAvailable && discoveredPrinters.length > 0 && (
            <p className="text-xs text-amber-700">Printer USB, Bluetooth SPP, BLE, dan Epson punya protokol berbeda. Hanya pilih perangkat yang model/protokolnya sesuai.</p>
          )}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-lg border border-gray-300 bg-[#fdfbf7] px-4 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-[#f5f2ec]"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={handleNativePrint}
              disabled={isPrintingNative || !nativeAvailable}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              {isPrintingNative ? 'Mengirim...' : 'Cetak Printer'}
            </button>
            <button
              type="button"
              onClick={handleBridgePrint}
              disabled={isPrintingBridge}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              {isPrintingBridge ? 'Mengirim...' : 'Cetak via PC Printer'}
            </button>
          </div>
          <button
            type="button"
            onClick={handlePrint}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-300 bg-[#fdfbf7] px-4 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-[#f5f2ec]"
          >
            <Printer className="h-4 w-4" />
            Cetak Browser / PDF
          </button>
        </div>
      </div>
    </div>
  );
}

export { ReceiptDialog as default };
