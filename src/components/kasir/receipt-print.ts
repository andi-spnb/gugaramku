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
  const textValues = [receipt.nomor, receipt.metodeBayar, receipt.kasirNama ?? '', settings?.namaToko ?? '', settings?.alamat ?? '', settings?.telepon ?? '', settings?.footerStruk ?? '', ...receipt.items.flatMap((item) => [item.namaBarang, item.satuan])];
  if (textValues.some((value) => typeof value !== 'string' || value.length > MAX_TEXT_LENGTH) ||
    textValues.reduce((total, value) => total + value.length, 0) > MAX_TOTAL_TEXT_LENGTH) throw new Error('Teks struk tidak valid atau terlalu panjang.');
}

function cleanText(value: unknown, fallback = ''): string {
  return String(value ?? fallback).replace(CONTROL_CHARACTERS, '').replace(/\r?\n/g, ' ').slice(0, MAX_TEXT_LENGTH);
}

function lineItems(item: ReceiptLine): PrintItem[] {
  const lines: PrintItem[] = [
    { type: 'text', value: cleanText(item.namaBarang), style: { bold: true } },
    { type: 'text', value: `${item.jumlah} ${cleanText(item.satuan)} x ${formatRupiah(item.hargaJual)} = ${formatRupiah(item.subtotal)}` },
  ];
  if (item.diskon > 0) lines.push({ type: 'text', value: `Diskon item: -${formatRupiah(item.diskon)}` });
  return lines;
}

export function createReceiptPrintJob(receipt: ReceiptData, settings: ReceiptStoreSettings | null): ReceiptPrintJob {
  validateReceiptPrintJob(receipt, settings);
  const centered = { align: 'center' as const };
  const items: PrintItem[] = [
    { type: 'text', value: cleanText(settings?.namaToko, 'TK.HAMZAH').toLocaleUpperCase('id-ID'), style: { ...centered, bold: true, widthMultiplier: 2, heightMultiplier: 2 } },
  ];
  if (settings?.alamat) items.push({ type: 'text', value: cleanText(settings.alamat), style: centered });
  if (settings?.telepon) items.push({ type: 'text', value: cleanText(settings.telepon), style: centered });
  items.push({ type: 'divider', char: '-' }, { type: 'text', value: `No: ${cleanText(receipt.nomor)}` }, { type: 'text', value: `Tanggal: ${receipt.tanggal.toLocaleString('id-ID')}` });
  if (receipt.kasirNama) items.push({ type: 'text', value: `Kasir: ${cleanText(receipt.kasirNama)}` });
  items.push({ type: 'divider', char: '-' });
  for (const line of receipt.items) items.push(...lineItems(line));
  items.push({ type: 'divider', char: '-' }, { type: 'text', value: `Subtotal: ${formatRupiah(receipt.subtotal)}` });
  if (receipt.diskon > 0) items.push({ type: 'text', value: `Diskon: -${formatRupiah(receipt.diskon)}` });
  items.push({ type: 'text', value: `TOTAL: ${formatRupiah(receipt.total)}`, style: { bold: true, widthMultiplier: 2 } }, { type: 'text', value: `${cleanText(receipt.metodeBayar)}: ${formatRupiah(receipt.jumlahBayar)}` });
  if (receipt.metodeBayar === 'TUNAI') items.push({ type: 'text', value: `Kembalian: ${formatRupiah(receipt.kembalian)}` });
  if (settings?.footerStruk) items.push({ type: 'divider', char: '-' }, { type: 'text', value: cleanText(settings.footerStruk), style: centered });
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
