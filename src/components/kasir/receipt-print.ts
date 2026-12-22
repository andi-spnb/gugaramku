import type { DiscoveredPrinter } from '@delicity/capacitor-thermal-printer';
import type { PrintTextOptions } from '@delicity/capacitor-thermal-printer';
import { formatRupiah } from '@/lib/utils';
import type { ReceiptData, ReceiptStoreSettings } from './receipt-dialog';

const MAX_ITEMS = 300;
const MAX_TEXT_LENGTH = 1000;
const MAX_TOTAL_TEXT_LENGTH = 20000;
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

type ReceiptLine = ReceiptData['items'][number];
type PrintItem = PrintTextOptions['items'][number];

export type ReceiptPaper = '58mm' | '80mm';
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

function lineItems(item: ReceiptLine, cols: number, twoCol: (label: string, value: string) => PrintItem): PrintItem[] {
  // Format sesuai template kasir: nama item (tanpa bold, mengikuti preview),
  // lalu "2 x Rp harga" kiri dan subtotal kanan pada baris yang sama.
  const qty = `${item.jumlah} ${cleanText(item.satuan)} x ${formatRupiah(item.hargaJual)}`;
  const sub = formatRupiah(item.subtotal);
  const gap = Math.max(1, cols - qty.length - sub.length);
  const lines: PrintItem[] = [
    { type: 'text', value: cleanText(item.namaBarang) },
    { type: 'text', value: `${qty}${' '.repeat(gap)}${sub}` },
  ];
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

export function createReceiptPrintJob(receipt: ReceiptData, settings: ReceiptStoreSettings | null): ReceiptPrintJob {
  validateReceiptPrintJob(receipt, settings);
  const centered = { align: 'center' as const };
  const items: PrintItem[] = [];
  // Lebar kolom sesuai kertas: 58mm = 32 kolom, 80mm = 42 kolom (font A).
  const cols = settings?.printerSize === '80mm' ? 42 : 32;

  // Baris dua kolom: label kiri, nilai kanan (rata kanan) sesuai template kasir.
  const twoCol = (label: string, value: string, bold = false): PrintItem => ({
    type: 'text',
    value: `${label}${' '.repeat(Math.max(1, cols - label.length - value.length))}${value}`,
    style: bold ? { bold: true } : undefined,
  });

  // Logo toko (gambar hitam-putih, dipusatkan) bila sudah diunggah di pengaturan.
  if (settings?.logo) {
    items.push({
      type: 'image',
      image: { url: settings.logo },
      render: { align: 'center', dithering: 'floyd_steinberg', cut: false },
    });
  }

  items.push({ type: 'text', value: cleanText(settings?.namaToko, 'TK.HAMZAH').toLocaleUpperCase('id-ID'), style: { ...centered, bold: true, widthMultiplier: 2, heightMultiplier: 2 } });
  if (settings?.alamat) items.push({ type: 'text', value: cleanText(settings.alamat), style: centered });
  if (settings?.telepon) items.push({ type: 'text', value: cleanText(settings.telepon), style: centered });
  items.push({ type: 'divider', char: '-' });
  // Penanda struk sementara (offline): preview tampilkan kotak peringatan di
  // atas sebelum info transaksi; cetak thermal ikut sertakan.
  if (receipt.pending) {
    items.push({ type: 'text', value: 'STRUK SEMENTARA', style: { ...centered, bold: true } });
    items.push({ type: 'text', value: 'BELUM TERSINKRON KE SERVER', style: centered });
    items.push({ type: 'divider', char: '-' });
  }
  // Baris No + tanggal dalam satu baris seperti template kasir.
  const tgl = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(receipt.tanggal);
  items.push(twoCol(`No: ${cleanText(receipt.nomor)}`, tgl));
  if (receipt.kasirNama) items.push({ type: 'text', value: `Kasir: ${cleanText(receipt.kasirNama)}` });
  if (receipt.kodeHarga) items.push({ type: 'text', value: `KODE: ${cleanText(receipt.kodeHarga)}` });
  items.push({ type: 'divider', char: '-' });
  for (const line of receipt.items) items.push(...lineItems(line, cols, twoCol));
  items.push({ type: 'divider', char: '-' });
  items.push(twoCol('Subtotal', formatRupiah(receipt.subtotal)));
  if (receipt.diskon > 0) items.push(twoCol('Diskon', `-${formatRupiah(receipt.diskon)}`));
  items.push(twoCol('TOTAL', formatRupiah(receipt.total), true));
  items.push(twoCol(METODE_LABEL[receipt.metodeBayar] || cleanText(receipt.metodeBayar), formatRupiah(receipt.jumlahBayar)));
  if (receipt.metodeBayar === 'TUNAI') items.push(twoCol('Kembalian', formatRupiah(receipt.kembalian)));

  // Footer resi: urutan & isi sama persis dengan preview di dialog struk.
  items.push({ type: 'divider', char: '-' });
  items.push({ type: 'text', value: 'TERIMA KASIH TELAH BERBELANJA', style: { ...centered, bold: true } });
  if (settings?.footerStruk && settings.footerStruk.trim() !== 'Terima kasih telah berbelanja') {
    items.push({ type: 'text', value: cleanText(settings.footerStruk), style: centered });
  }
  items.push(
    { type: 'text', value: 'Struk ini adalah bukti pembayaran yang sah.', style: centered },
    { type: 'text', value: 'Barang yang sudah dibeli tidak dapat', style: centered },
    { type: 'text', value: 'dikembalikan kecuali sesuai ketentuan toko.', style: centered },
  );

  // Barcode dihilangkan dari struk cetak: preview di layar tidak menampilkannya
  // (dan bridge PC belum bisa render CODE128 native TM-U220 dengan andal).
  // Kalau nanti mau ditambahkan lagi, aktifkan blok ini + handler barcode di bridge.

  if (receipt.pending) {
    items.push({ type: 'text', value: 'Simpan struk ini. Nomor resmi muncul', style: centered });
    items.push({ type: 'text', value: 'setelah transaksi terkirim ke server.', style: centered });
  }

  items.push({ type: 'feed', lines: 3 }, { type: 'cut', mode: 'partial', feedBefore: 3 });
  return { paper: settings?.printerSize === '80mm' ? '80mm' : '58mm', items };
}

export function createReceiptPrintItems(receipt: ReceiptData, settings: ReceiptStoreSettings | null): PrintItem[] {
  return createReceiptPrintJob(receipt, settings).items;
}

export function validateDiscoveredPrinter(value: unknown): value is DiscoveredPrinter {
  if (!value || typeof value !== 'object') return false;
  const printer = value as Record<string, unknown>;
  return typeof printer.id === 'string' && printer.id.length > 0 && printer.id.length <= 256 &&
    typeof printer.name === 'string' && printer.name.length <= 200 &&
    ['wifi', 'ethernet', 'bluetooth', 'ble', 'usb'].includes(String(printer.transport)) &&
    ['escpos', 'epson', 'star', 'brother', 'zebra', 'rawTcp'].includes(String(printer.adapter));
}
