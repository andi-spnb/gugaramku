import { describe, expect, it } from 'vitest';
import type { ReceiptData, ReceiptStoreSettings } from './receipt-dialog';
import { BRIDGE_ITEM_GAP, createReceiptPrintJob, createReceiptPrintItems, validateDiscoveredPrinter, validateReceiptPrintJob } from './receipt-print';

const receipt: ReceiptData = {
  nomor: 'TRX-001',
  tanggal: new Date('2026-12-03T10:00:00.000Z'),
  items: [
    { namaBarang: 'Kopi Susu', jumlah: 2, satuan: 'gelas', hargaJual: 12000, diskon: 2000, subtotal: 22000 },
    { namaBarang: 'Roti', jumlah: 1, satuan: 'pcs', hargaJual: 8000, diskon: 0, subtotal: 8000 },
  ],
  subtotal: 32000,
  diskon: 2000,
  total: 30000,
  metodeBayar: 'TUNAI',
  jumlahBayar: 50000,
  kembalian: 20000,
  kasirNama: 'Ayu',
};
const settings: ReceiptStoreSettings = {
  namaToko: 'Warung Pagi', alamat: 'Jl. Merdeka', telepon: '0812', footerStruk: 'Terima kasih!',
  printerSize: '58mm',
};

describe('receipt print job', () => {
  it('creates receipt content with totals, payment, cut, and safe defaults', () => {
    const job = createReceiptPrintJob(receipt, settings);
    expect(JSON.stringify(job.items).includes('Rp 30.000')).toBe(true);
    expect(job.paper).toBe('58mm');
    expect(job.items.at(-1)).toEqual({ type: 'cut', mode: 'partial', feedBefore: 3 });
    const defaults = createReceiptPrintJob(receipt, null);
    expect(defaults.paper).toBe('58mm');
    expect(JSON.stringify(defaults.items).includes('TK.HAMZAH')).toBe(true);
    expect(createReceiptPrintJob(receipt, { ...settings, printerSize: '80mm' }).paper).toBe('80mm');
  });

  it('sanitizes line breaks and rejects malformed dates and oversized text', () => {
    const item = { ...receipt.items[0], namaBarang: 'Teh\nManis' };
    const job = createReceiptPrintJob({ ...receipt, items: [item] }, null);
    expect(JSON.stringify(job.items)).not.toContain('\\n');
    expect(() => validateReceiptPrintJob({ ...receipt, tanggal: new Date(Number.NaN) }, settings)).toThrow(/tanggal/i);
    expect(() => validateReceiptPrintJob({ ...receipt, nomor: 'x'.repeat(1001) }, settings)).toThrow(/teks/i);
  });

  it('memberi jarak kecil hanya di antara barang dan hanya untuk bridge', () => {
    const [a, b] = receipt.items;
    const data = { ...receipt, items: [a, b, b] };
    const plain = createReceiptPrintJob(data, settings).items;
    const bridge = createReceiptPrintJob(data, settings, [], BRIDGE_ITEM_GAP).items;
    expect(JSON.stringify(plain)).not.toContain('\\u001b');
    expect(bridge).toHaveLength(plain.length);
    const gapped = bridge.flatMap((item) => (item.type === 'text' && item.value.startsWith(BRIDGE_ITEM_GAP) ? [item.value] : []));
    expect(gapped).toEqual([`${BRIDGE_ITEM_GAP}Roti`, `${BRIDGE_ITEM_GAP}Roti`]);
    expect([...BRIDGE_ITEM_GAP].map((c) => c.charCodeAt(0))).toEqual([0x1b, 0x4a, 11]);
  });

  it('accepts only well-formed discovered printer records', () => {
    expect(validateDiscoveredPrinter({ id: 'usb:1:2', name: 'Epson', transport: 'usb', adapter: 'escpos' })).toBe(true);
    expect(validateDiscoveredPrinter({ id: 'bad', name: 'unknown', transport: 'serial', adapter: 'unknown' })).toBe(false);
    expect(validateDiscoveredPrinter(null)).toBe(false);
  });

  it('rejects invalid numbers and excessive item counts before native dispatch', () => {
    expect(() => validateReceiptPrintJob({ ...receipt, total: Number.NaN }, settings)).toThrow(/angka/i);
    expect(() => validateReceiptPrintJob({ ...receipt, items: Array(301).fill(receipt.items[0]) }, settings)).toThrow(/300/);
  });

  it('removes unsafe ESC control characters from item names', () => {
    const item = { ...receipt.items[0], namaBarang: `Teh${String.fromCharCode(0, 27)}[31m` };
    const items = createReceiptPrintItems({ ...receipt, items: [item] }, null);
    expect(JSON.stringify(items).includes(String.fromCharCode(0))).toBe(false);
    expect(JSON.stringify(items).includes(String.fromCharCode(27))).toBe(false);
  });

  it('adds KODE price level line after Kasir in native job and browser preview data', () => {
    const withKode = { ...receipt, kodeHarga: 'E1, E2' };
    const job = createReceiptPrintJob(withKode, settings);
    const values = job.items.map((item) => (item as { value?: string }).value ?? '');
    const kasirIdx = values.findIndex((v) => v.startsWith('Kasir:'));
    const kodeIdx = values.findIndex((v) => v.startsWith('KODE:'));
    expect(kodeIdx).toBeGreaterThan(kasirIdx);
    expect(values[kodeIdx]).toBe('KODE: E1, E2');
    // Tanpa kodeHarga: baris KODE tidak muncul (transaksi lama).
    const without = createReceiptPrintJob(receipt, settings);
    expect(JSON.stringify(without.items).includes('KODE:')).toBe(false);
  });
});
