'use client';

import { useRef, useEffect, useState } from 'react';
import { X, Printer, CheckCircle2, CloudOff } from 'lucide-react';
import { createPrintJob } from '@/lib/api';
import { validateDiscoveredPrinter } from './receipt-print';
import { ReceiptPreview } from './receipt-preview';
import { PAPER_BODY_PADDING_MM, PAPER_CONTENT_WIDTH_MM, PAPER_PAGE_WIDTH_MM, RECEIPT_FONT_CSS, clampReceiptTextScale, receiptBaseFontSizePx } from './receipt-config';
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

/** Kunci localStorage untuk override cetak otomatis per perangkat. */
const AUTO_PRINT_DEVICE_KEY = 'gugaramku_auto_print_device';
/** Nilai override per perangkat: 'on' | 'off'. */
export type DeviceAutoPrint = 'on' | 'off';

/** Baca override cetak otomatis perangkat ini dari localStorage. */
export function getDeviceAutoPrint(): DeviceAutoPrint | null {
  try {
    const v = localStorage.getItem(AUTO_PRINT_DEVICE_KEY);
    return v === 'on' || v === 'off' ? v : null;
  } catch { return null; }
}

/** Simpan override cetak otomatis perangkat ini (null = ikut pengaturan toko). */
export function setDeviceAutoPrint(value: DeviceAutoPrint | null): void {
  try {
    if (value === null) localStorage.removeItem(AUTO_PRINT_DEVICE_KEY);
    else localStorage.setItem(AUTO_PRINT_DEVICE_KEY, value);
  } catch { /* storage tidak tersedia (mis. private mode) - abaikan */ }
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

export interface ReceiptPriceLevel {
  tingkat: number;
  nama: string;
}

interface ReceiptDialogProps {
  open: boolean;
  onClose: () => void;
  data: ReceiptData | null;
  settings: ReceiptStoreSettings | null;
  /** Daftar tingkat harga (nama tampil di depan nama barang di struk). */
  priceLevels?: ReceiptPriceLevel[];
}

export function ReceiptDialog({ open, onClose, data, settings, priceLevels = [] }: ReceiptDialogProps) {
  const printRef = useRef<HTMLDivElement>(null);
  const [nativeAvailable, setNativeAvailable] = useState(false);
  // Override cetak otomatis per perangkat: null = ikut pengaturan toko.
  const [deviceAutoPrint, setDeviceAutoPrintState] = useState<DeviceAutoPrint | null>(null);
  useEffect(() => {
    setDeviceAutoPrintState(getDeviceAutoPrint());
  }, [open]);

  /** Keputusan cetak otomatis: override perangkat menang atas pengaturan toko. */
  const autoPrintEffective = deviceAutoPrint !== null
    ? deviceAutoPrint === 'on'
    : Boolean(settings?.autoPrintStruk);

  const applyDeviceAutoPrint = (value: DeviceAutoPrint | null) => {
    setDeviceAutoPrint(value);
    setDeviceAutoPrintState(value);
  };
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
      const job = createReceiptPrintJob(data, settings, priceLevels);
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
      const { createReceiptPrintJob, BRIDGE_ITEM_GAP } = await import('./receipt-print');
      const job = createReceiptPrintJob(data, settings, priceLevels, BRIDGE_ITEM_GAP);
      const response = await createPrintJob({
        transaksiId: data.transaksiId ?? null,
        nomor: data.nomor,
        payload: [{ type: 'meta', paper: job.paper }, ...job.items],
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
    if (!open || !data || !autoPrintEffective) return;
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
  }, [open, data, autoPrintEffective, nativeAvailable]);

  if (!open || !data) return null;

  const printerSize = settings?.printerSize === '80mm' ? '80mm' : '58mm';
  const paperWidth = `${PAPER_CONTENT_WIDTH_MM[printerSize]}mm`; // area cetak efektif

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

    const width = `${PAPER_PAGE_WIDTH_MM[printerSize]}mm`;
    const font = RECEIPT_FONT_CSS[settings?.receiptFont ?? 'monospace'] ?? RECEIPT_FONT_CSS.monospace;
    const scalePx = receiptBaseFontSizePx(settings?.receiptTextScale);
    const bodyPadding = PAPER_BODY_PADDING_MM[printerSize];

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
        `word-break:${cs.wordBreak}`,
        `overflow-wrap:${cs.overflowWrap}`,
        `text-overflow:${cs.textOverflow}`,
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
        /* box-sizing: border-box agar padding TIDAK menambah lebar total:
           konten efektif = ${PAPER_CONTENT_WIDTH_MM[printerSize]}mm, sama persis
           dengan lebar Preview di dialog (mencegah teks turun baris karena
           area cetak lebih sempit dari preview). */
        *, *::before, *::after { box-sizing: border-box; }
        body { width: ${width}; padding: ${bodyPadding}mm; font-family: ${font}; font-size: ${scalePx}px; line-height: 1.25; color: #000; }
        .print-area-root { display: block !important; margin: 0 !important; padding: 0 !important; }
        .receipt-print-area { width: 100% !important; max-width: 100% !important; margin: 0 !important; overflow: visible !important; }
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

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" onClick={onClose}>
      {/* Dialog: wrapper min-h-full + my-auto agar tetap terpusat TANPA
          memotong bagian atas saat tinggi dialog melebihi layar. */}
      <div className="flex min-h-full items-center justify-center p-4">
        <div
          className="relative flex max-h-[calc(100vh-2rem)] w-full max-w-sm flex-col overflow-hidden rounded-xl bg-[#fdfbf7] shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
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

        {/* Receipt preview: panel scrollable dengan latar netral supaya struk
            putih terlihat jelas & tidak memakan ruang tombol pada layar pendek */}
        <div className="print:hidden max-h-[45vh] overflow-y-auto border-y border-gray-200 bg-[#ece8df]/60 px-3 py-4">
          <div ref={printRef} className="print-area-root mx-auto w-fit rounded-lg bg-white shadow-sm ring-1 ring-black/5">
            <ReceiptPreview data={data} settings={settings} width={paperWidth} priceLevels={priceLevels} />
          </div>
        </div>

        {/* Actions (hidden on print) */}
        <div className="print:hidden flex flex-col gap-3 border-t border-gray-200 bg-[#f5f2ec] px-5 py-4">
          {/* Override cetak otomatis per perangkat */}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 bg-[#fdfbf7] px-3 py-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-gray-700">Cetak otomatis di perangkat ini</p>
              <p className="text-[11px] text-gray-500">
                {deviceAutoPrint === null
                  ? `Ikut pengaturan toko: ${settings?.autoPrintStruk ? 'aktif' : 'nonaktif'}`
                  : deviceAutoPrint === 'on'
                    ? 'Aktif di perangkat ini (override toko)'
                    : 'Nonaktif di perangkat ini (override toko)'}
              </p>
            </div>
            <select
              aria-label="Cetak otomatis di perangkat ini"
              value={deviceAutoPrint ?? ''}
              onChange={(e) => {
                const v = e.target.value;
                applyDeviceAutoPrint(v === '' ? null : (v as DeviceAutoPrint));
              }}
              className="shrink-0 rounded-md border border-gray-300 bg-[#fdfbf7] px-2 py-1.5 text-xs text-gray-700"
            >
              <option value="">Ikut toko</option>
              <option value="on">Selalu</option>
              <option value="off">Tidak</option>
            </select>
          </div>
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
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleBridgePrint}
              disabled={isPrintingBridge}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-base font-semibold text-white transition-colors hover:bg-primary/90 active:bg-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Printer className="h-5 w-5" />
              {isPrintingBridge ? 'Mengirim ke PC printer...' : 'Cetak via PC Printer'}
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleNativePrint}
                disabled={isPrintingNative || !nativeAvailable}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-primary/40 bg-[#fdfbf7] px-4 text-sm font-medium text-primary transition-colors hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-[#fdfbf7]"
                title={nativeAvailable ? 'Cetak langsung ke printer thermal perangkat' : 'Cetak thermal native hanya tersedia di aplikasi Android'}
              >
                <Printer className="h-4 w-4" />
                {isPrintingNative ? 'Mengirim...' : 'Cetak Printer'}
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-[#fdfbf7] px-4 text-sm font-medium text-gray-700 transition-colors hover:bg-[#f5f2ec]"
              >
                <Printer className="h-4 w-4" />
                Browser / PDF
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="h-11 w-full rounded-lg px-4 text-sm font-medium text-gray-500 transition-colors hover:bg-[#ece8df] hover:text-gray-700"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}

export { ReceiptDialog as default };
