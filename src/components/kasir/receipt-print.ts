import type { DiscoveredPrinter } from '@delicity/capacitor-thermal-printer';
import type { PrintTextOptions } from '@delicity/capacitor-thermal-printer';
import type { ReceiptPaper } from './receipt-config';
import { PRINTER_COLUMNS } from './receipt-config';
import { formatRupiah } from '@/lib/utils';
import type { ReceiptData, ReceiptStoreSettings } from './receipt-dialog';

const MAX_ITEMS = 300;
const MAX_TEXT_LENGTH = 1000;
const MAX_TOTAL_TEXT_LENGTH = 20000;
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

type ReceiptLine = ReceiptData['items'][number];
type PrintItem = PrintTextOptions['items'][number];

export type { ReceiptPaper } from './receipt-config';
export type ReceiptPrintJob = { paper: ReceiptPaper; items: PrintItem[] };

export function validateReceiptPrintJob(receipt: ReceiptData, settings: ReceiptStoreSettings | null): void {
  if (!receipt || !Array.isArray(receipt.items)) throw new Error('Data struk tidak valid.');
  if (receipt.items.length > MAX_ITEMS) throw new Error(`Struk melebihi batas ${MAX_ITEMS} item.`);
  const numbers = [receipt.subtotal, receipt.diskon, receipt.total, receipt.jumlahBayar, receipt.kembalian,
    ...receipt.items.flatMap((item: ReceiptLine) => [item.jumlah, item.hargaJual, item.diskon, item.subtotal])];
  if (numbers.some((value) => !Number.isFinite(value) || value < 0)) throw new Error('Struk memiliki angka yang tidak valid.');
  if (!(receipt.tanggal instanceof Date) || !Number.isFinite(receipt.tanggal.getTime())) throw new Error('Tanggal struk tidak valid.');
  const textValues = [receipt.nomor, receipt.metodeBayar, receipt.kasirNama ?? '', receipt.kodeHarga ?? '', settings?.namaToko ?? '', settings?.alamat ?? '', settings?.telepon ?? '', settings?.footerStruk ?? '', ...receipt.items.flatMap((item) => [item.namaBarang, item.satuan])];
  if (textValues.some((value) => typeof value !== 'string' || value.length > MAX_TEXT_LENGTH) ||
    textValues.reduce((total, value) => total + value.length, 0) > MAX_TOTAL_TEXT_LENGTH) throw new Error('Teks struk tidak valid atau terlalu panjang.');
}

function cleanText(value: unknown, fallback = ''): string {
  return String(value ?? fallback).replace(CONTROL_CHARACTERS, '').replace(/\r?\n/g, ' ').slice(0, MAX_TEXT_LENGTH);
}

function lineItems(item: ReceiptLine, cols: number, twoCol: (label: string, value: string) => PrintItem, text: (value: string, style?: Record<string, unknown>) => PrintItem, priceLevels: ReceiptPriceLevel[] = []): PrintItem[] {
  // Format sesuai template kasir: nama item dengan prefix kode tingkat harga
  // (mis. "E • GG DELUX"), lalu "2 x Rp harga" kiri dan subtotal kanan.
  const qty = `${item.jumlah} ${cleanText(item.satuan)} x ${formatRupiah(item.hargaJual)}`;
  const sub = formatRupiah(item.subtotal);
  const lines: PrintItem[] = [text(cleanText(itemDisplayName(item, priceLevels)))];
  if (qty.length + sub.length + 1 > cols) {
    // Terlalu panjang utk 1 baris: qty di baris sendiri, subtotal rata kanan.
    lines.push(text(qty));
    const gap = Math.max(1, cols - 1 - sub.length);
    lines.push(text(`${' '.repeat(gap)}${sub}`));
  } else {
    const gap = Math.max(1, cols - 1 - qty.length - sub.length);
    lines.push(text(`${qty}${' '.repeat(gap)}${sub}`));
  }
  if (item.diskon > 0) lines.push(twoCol('Diskon', `-${formatRupiah(item.diskon)}`));
  return lines;
}

// Label metode pembayaran seperti tampilan di dialog struk kasir.
const METODE_LABEL: Record<string, string> = {
  TUNAI: 'Tunai',
  QRIS: 'QRIS',
  TRANSFER: 'Transfer',
  HUTANG: 'Hutang',
  SPLIT: 'Split',
};

export interface ReceiptPriceLevel {
  tingkat: number;
  nama: string;
}

/**
 * Kode yang ditulis di depan nama produk pada struk, berdasarkan NAMA
 * tingkat di database (baik nama panjang maupun singkat).
 * Internal (tingkatHarga / harga di DB) TIDAK diubah, hanya tampilan
 * di struk & preview. Kode tingkat di header struk (E, G, H1, R, D)
 * tidak terpengaruh.
 *  - E / Eceran  -> .
 *  - G / Grosir  -> :
 *  - H1          -> <
 *  - R / Reseller -> -
 *  - D / Distributor -> /
 *  - Tingkat lain (5+) -> tanpa prefix.
 */
const LEVEL_DISPLAY_CODE: Record<string, string> = {
  eceran: '.', e: '.',
  grosir: ':', g: ':',
  h1: '<',
  reseller: '-', r: '-',
  d: '/', distributor: '/',
};

function levelCode(nama: string): string | null {
  const key = nama.trim().toLocaleLowerCase('id-ID');
  return LEVEL_DISPLAY_CODE[key] ?? null;
}

/** Nama barang dengan prefix kode tingkat: ". - GG DELUX", ": - GG Merah 16". */
export function itemDisplayName(
  item: Pick<ReceiptLine, 'namaBarang' | 'tingkatHarga'>,
  priceLevels: ReceiptPriceLevel[]
): string {
  const level = item.tingkatHarga != null
    ? priceLevels.find((l) => l.tingkat === item.tingkatHarga)
    : undefined;
  if (!level) return item.namaBarang;
  const code = levelCode(level.nama);
  return code ? `${code} - ${item.namaBarang}` : item.namaBarang;
}

/**
 * Jarak kecil antar barang untuk TM-U220 lewat bridge PC: ESC J n memajukan
 * kertas n/144 inci (11 = sekitar 2 mm, kurang dari setengah baris). Bridge
 * meneruskan byte ini apa adanya. Jangan pakai n = 10 atau 13 (dibaca sebagai
 * ganti baris oleh bridge).
 */
export const BRIDGE_ITEM_GAP = '\u001bJ\u000b';

export function createReceiptPrintJob(
  receipt: ReceiptData,
  settings: ReceiptStoreSettings | null,
  priceLevels: ReceiptPriceLevel[] = [],
  /** Byte printer yang disisipkan sebelum barang ke-2 dst. (khusus bridge PC). */
  itemGap = '',
): ReceiptPrintJob {
  validateReceiptPrintJob(receipt, settings);
  const centered = { align: 'center' as const };
  const items: PrintItem[] = [];
  // Lebar kolom dari konfigurasi bersama: 58mm = 32 kolom, 80mm = 34 kolom (font A, diukur langsung).
  const paper: ReceiptPaper = settings?.printerSize === '80mm' ? '80mm' : '58mm';
  const cols = PRINTER_COLUMNS[paper];

  // receiptTextScale (0.75-2) hanya berlaku di layar (preview/browser). Di
  // printer, ESC/POS hanya punya multiplier bilangan bulat: 2x terlihat jauh
  // lebih besar dari 1.5x di layar dan membuat struk tidak proporsional dengan
  // preview. Karena itu teks isi struk selalu 1x (normal); nama toko tetap 2x2.
  const text = (value: string, style?: Record<string, unknown>): PrintItem =>
    ({ type: 'text', value, style });

  // Baris dua kolom: label kiri, nilai kanan (rata kanan) sesuai template kasir.
  const twoCol = (label: string, value: string, bold = false): PrintItem =>
    text(`${label}${' '.repeat(Math.max(1, cols - 1 - label.length - value.length))}${value}`,
      bold ? { bold: true } : undefined);

  // Logo toko (gambar hitam-putih, dipusatkan) bila sudah diunggah di pengaturan.
  if (settings?.logo) {
    items.push({
      type: 'image',
      image: { url: settings.logo },
      render: { align: 'center', dithering: 'floyd_steinberg', cut: false },
    });
  }

  items.push(text(cleanText(settings?.namaToko, 'TK.HAMZAH').toLocaleUpperCase('id-ID'), { ...centered, bold: true, widthMultiplier: 2, heightMultiplier: 2 }));
  // Nama toko tidak boleh melebihi 2x tinggi (2x2 max): pada scale >= 1.5,
  // scaled() akan menggandakan heightMultiplier menjadi 4 yang membuat struk
  // terlalu tinggi & tidak proporsional dengan preview. Cegah di sini:
  const nameItem = items[items.length - 1] as PrintItem & { style?: Record<string, unknown> };
  if (nameItem.style && typeof nameItem.style === 'object') {
    nameItem.style.heightMultiplier = 2;
  }
  if (settings?.alamat) {
    // Alamat panjang: pecah di batas kata (word wrap) agar tidak ada kata
    // terpotong di tengah (mis. "sin / jai"), lebar max `cols` karakter.
    const words = cleanText(settings.alamat).split(/\s+/).filter(Boolean);
    let line = '';
    for (const w of words) {
      const next = line ? line + ' ' + w : w;
      if (next.length > cols && line) {
        items.push(text(line, centered));
        line = w;
      } else {
        line = next;
      }
    }
    if (line) items.push(text(line, centered));
  }
  if (settings?.telepon) items.push(text(cleanText(settings.telepon), centered));
  items.push({ type: 'divider', char: '-' });
  // Penanda struk sementara (offline): preview tampilkan kotak peringatan di
  // atas sebelum info transaksi; cetak thermal ikut sertakan.
  if (receipt.pending) {
    items.push(text('STRUK SEMENTARA', { ...centered, bold: true }));
    items.push(text('BELUM TERSINKRON KE SERVER', centered));
    items.push({ type: 'divider', char: '-' });
  }
  // Baris No + tanggal dalam satu baris seperti template kasir.
  const tgl = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(receipt.tanggal);
  // Preview menampilkan No dan tanggal di baris flex yang sama; di printer pecah 2 baris
  // agar tidak pernah wrap dan tampilannya konsisten dengan preview.
  items.push(text(`No: ${cleanText(receipt.nomor)}`));
  items.push(text(tgl));
  if (receipt.kasirNama) items.push(text(`Kasir: ${cleanText(receipt.kasirNama)}`));
  if (receipt.kodeHarga) items.push(text(`KODE: ${cleanText(receipt.kodeHarga)}`));
  items.push({ type: 'divider', char: '-' });
  receipt.items.forEach((line, index) => {
    const lines = lineItems(line, cols, twoCol, text, priceLevels);
    const first = lines[0];
    if (itemGap && index > 0 && first.type === 'text') lines[0] = { ...first, value: itemGap + first.value };
    items.push(...lines);
  });
  items.push({ type: 'divider', char: '-' });
  items.push(twoCol('Subtotal', formatRupiah(receipt.subtotal)));
  if (receipt.diskon > 0) items.push(twoCol('Diskon', `-${formatRupiah(receipt.diskon)}`));
  items.push(twoCol('TOTAL', formatRupiah(receipt.total), true));
  items.push(twoCol(METODE_LABEL[receipt.metodeBayar] || cleanText(receipt.metodeBayar), formatRupiah(receipt.jumlahBayar)));
  if (receipt.metodeBayar === 'TUNAI') items.push(twoCol('Kembalian', formatRupiah(receipt.kembalian)));

  // Footer resi: urutan & isi sama persis dengan preview di dialog struk.
  items.push({ type: 'divider', char: '-' });
  items.push(text('TERIMA KASIH TELAH BERBELANJA', { ...centered, bold: true }));
  if (settings?.footerStruk && settings.footerStruk.trim() !== 'Terima kasih telah berbelanja') {
    items.push(text(cleanText(settings.footerStruk), centered));
  }
  items.push(
    text('Struk ini bukti pembayaran sah.', centered),
    text('Barang yang sudah dibeli tidak', centered),
    text('dapat dikembalikan kecuali', centered),
    text('sesuai ketentuan toko.', centered),
  );

  // Barcode dihilangkan dari struk cetak: preview di layar tidak menampilkannya
  // (dan bridge PC belum bisa render CODE128 native TM-U220 dengan andal).
  // Kalau nanti mau ditambahkan lagi, aktifkan blok ini + handler barcode di bridge.

  if (receipt.pending) {
    items.push(text('Simpan struk ini. Nomor resmi muncul', centered));
    items.push(text('setelah transaksi terkirim ke server.', centered));
  }

  items.push({ type: 'feed', lines: 3 }, { type: 'cut', mode: 'partial', feedBefore: 3 });
  return { paper, items };
}

export function createReceiptPrintItems(
  receipt: ReceiptData,
  settings: ReceiptStoreSettings | null,
  priceLevels: ReceiptPriceLevel[] = []
): PrintItem[] {
  return createReceiptPrintJob(receipt, settings, priceLevels).items;
}

export function validateDiscoveredPrinter(value: unknown): value is DiscoveredPrinter {
  if (!value || typeof value !== 'object') return false;
  const printer = value as Record<string, unknown>;
  return typeof printer.id === 'string' && printer.id.length > 0 && printer.id.length <= 256 &&
    typeof printer.name === 'string' && printer.name.length <= 200 &&
    ['wifi', 'ethernet', 'bluetooth', 'ble', 'usb'].includes(String(printer.transport)) &&
    ['escpos', 'epson', 'star', 'brother', 'zebra', 'rawTcp'].includes(String(printer.adapter));
}
