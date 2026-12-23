/**
 * SATU SUMBER KONFIGURASI STRUK (dipakai Preview, Browser Print, Native Thermal, dan PC Bridge).
 *
 * Semua jalur cetak membaca konstanta dari file ini supaya perubahan desain di
 * satu tempat otomatis diterapkan ke seluruh metode pencetakan:
 *  - receipt-preview.tsx  (Preview di dialog & pengaturan)
 *  - receipt-dialog.tsx   (Cetak Browser/PDF: iframe + computed style)
 *  - receipt-print.ts     (Cetak native Android & job ESC/POS untuk PC bridge)
 *  - tools/pc-bridge/*.ps1 (agent Windows: kolom printer harus cocok di sini)
 */

export type ReceiptPaper = '58mm' | '80mm';

/** Area cetak efektif (lebar konten struk) per ukuran kertas. */
export const PAPER_CONTENT_WIDTH_MM: Record<ReceiptPaper, number> = {
  '80mm': 76, // kertas 80mm, margin printer ~2mm per sisi
  '58mm': 48, // kertas 58mm, margin printer ~5mm per sisi
};

/** Lebar @page / body iframe cetak browser (kertas penuh). */
export const PAPER_PAGE_WIDTH_MM: Record<ReceiptPaper, number> = {
  '80mm': 80,
  '58mm': 58,
};

/** Padding body iframe cetak browser agar konten = PAPER_CONTENT_WIDTH_MM. */
export const PAPER_BODY_PADDING_MM: Record<ReceiptPaper, number> = {
  '80mm': 2,
  '58mm': 5,
};

/** Jumlah kolom karakter font A printer thermal (ESC/POS). */
export const PRINTER_COLUMNS: Record<ReceiptPaper, number> = {
  // Diukur langsung 23 Des 2026 di printer user (TM-U220, kertas 80mm):
  // 34 kolom font A terakhir yang muat 1 baris; 35+ patah ke baris kedua
  // (lebar cetak efektif ~54mm, printer beroperasi dalam mode lebar sempit).
  '80mm': 34,
  '58mm': 32,
};

/** Font struk saat cetak browser/PDF (harus sama dengan ReceiptPreview). */
export const RECEIPT_FONT_CSS: Record<string, string> = {
  sans: "'Roboto', 'Arial', sans-serif",
  serif: "'Tinos', 'Times New Roman', serif",
  monospace: "'Courier New', monospace",
};

/** Ukuran font dasar struk (px) sebelum skala. */
export const RECEIPT_BASE_FONT_PX = 12;

/** Perbesar/perkecil teks struk (0.75 - 2), dari pengaturan toko. */
export function clampReceiptTextScale(value: unknown): number {
  return Math.min(2, Math.max(0.75, Number(value) || 1));
}

/** Font-size dasar (px) setelah skala, dipakai preview & browser print. */
export function receiptBaseFontSizePx(scale: unknown): number {
  return RECEIPT_BASE_FONT_PX * clampReceiptTextScale(scale);
}

/** Ukuran font nama toko relatif terhadap font dasar (em), sesuai preview. */
export const STORE_NAME_FONT_EM = 1.6;
