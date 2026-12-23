import { PRINTER_COLUMNS } from './receipt-config';
import { describe, expect, it } from 'vitest';
import type { ReceiptData, ReceiptStoreSettings } from './receipt-dialog';
import { createReceiptPrintJob } from './receipt-print';

// Skenario pengujian konsistensi 3 jalur cetak dengan pengaturan produksi:
// printerSize 80mm, receiptFont sans, receiptTextScale 1.5, namaToko TK.HAMZAH.
const liveSettings: ReceiptStoreSettings = {
  namaToko: 'TK.HAMZAH',
  alamat: 'jl. gunung bawakaraeng. pasar sinjai block A2',
  telepon: null,
  footerStruk: 'Terima kasih telah berbelanja',
  printerSize: '80mm',
  receiptFont: 'sans',
  receiptTextScale: 1.5,
};

const data: ReceiptData = {
  nomor: 'TRX-20261222-0001',
  tanggal: new Date('2026-12-22T13:00:00.000Z'),
  items: [
    { namaBarang: 'GG MERAH 12', jumlah: 1, satuan: 'pcs', hargaJual: 17000, diskon: 0, subtotal: 17000 },
    { namaBarang: 'Produk Dengan Nama Yang Cukup Panjang Sekali Untuk Uji Wrapping', jumlah: 3, satuan: 'pack', hargaJual: 12500, diskon: 500, subtotal: 37000 },
  ],
  subtotal: 54000,
  diskon: 0,
  total: 54000,
  metodeBayar: 'TUNAI',
  jumlahBayar: 100000,
  kembalian: 46000,
  kasirNama: 'Ayu',
};

describe('konsistensi 3 jalur cetak', () => {
  it('job 80mm memakai 42 kolom dari config bersama', () => {
    const job = createReceiptPrintJob(data, liveSettings);
    expect(job.paper).toBe('80mm');
    // Baris dua kolom harus tepat 42 karakter (lebar penuh area cetak).
    const twoColLines = job.items
      .map((i) => (i as { value?: string }).value ?? '')
      .filter((v) => v.includes('Subtotal') || v.includes('TOTAL') || v.includes('Kembalian'));
    for (const line of twoColLines) expect(line.length).toBe(PRINTER_COLUMNS['80mm'] - 1);
  });

  it('nama toko tetap besar (2x2) meski scale berubah', () => {
    const job = createReceiptPrintJob(data, liveSettings);
    const name = job.items.find((i) => (i as { value?: string }).value === 'TK.HAMZAH') as { style?: { widthMultiplier?: number; heightMultiplier?: number } } | undefined;
    expect(name).toBeDefined();
    expect(name!.style?.widthMultiplier).toBe(2);
    expect(name!.style?.heightMultiplier).toBe(2);
  });

  it('nama produk panjang tidak terpotong dan baris qty+subtotal tetap kolom penuh', () => {
    const job = createReceiptPrintJob(data, liveSettings);
    const values = job.items.map((i) => (i as { value?: string }).value ?? '');
    expect(values.some((v) => v.includes('Produk Dengan Nama Yang Cukup Panjang'))).toBe(true);
    // qty line utk item kedua: "3 pack x Rp 12.500" + "Rp 37.000" = muat 42 kolom
    const qtyLine = values.find((v) => v.startsWith('3 pack x'));
    expect(qtyLine).toBeDefined();
    expect(qtyLine!.length).toBe(PRINTER_COLUMNS['80mm'] - 1);
    expect(qtyLine!.endsWith('Rp 37.000')).toBe(true);
  });

  it('payload bridge membawa meta paper agar agent tahu kolom printer', () => {
    const job = createReceiptPrintJob(data, liveSettings);
    const payload = [{ type: 'meta', paper: job.paper }, ...job.items];
    expect(payload[0]).toEqual({ type: 'meta', paper: '80mm' });
  });

  it('58mm job memakai 32 kolom', () => {
    const job = createReceiptPrintJob(data, { ...liveSettings, printerSize: '58mm' });
    expect(job.paper).toBe('58mm');
    const values = job.items.map((i) => (i as { value?: string }).value ?? '');
    const total = values.find((v) => v.startsWith('TOTAL'));
    expect(total!.length).toBe(31);
  });
});
