/**
 * Helper barcode internal (PLU) untuk produk yang tidak punya barcode pabrik.
 *
 * Prefix 200 dipakai karena GS1 mengalokasikan 200-299 untuk pemakaian internal
 * toko, sehingga barcode buatan sendiri tidak bertabrakan dengan barcode produk
 * kemasan (biasanya 899... untuk Indonesia).
 */

const INTERNAL_PREFIX = '200';

/** Hitung check digit EAN-13 dari 12 digit pertama. */
export function ean13CheckDigit(twelveDigits: string): number {
  if (!/^\d{12}$/.test(twelveDigits)) {
    throw new Error('EAN-13 membutuhkan 12 digit angka');
  }
  let sum = 0;
  for (let i = 0; i < twelveDigits.length; i++) {
    const digit = Number(twelveDigits[i]);
    // Posisi ganjil (0-based genap) dikali 1, sisanya dikali 3
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  return (10 - (sum % 10)) % 10;
}

/** Validasi barcode EAN-13 (13 digit + check digit benar). */
export function isValidEan13(barcode: string): boolean {
  if (!/^\d{13}$/.test(barcode)) return false;
  return ean13CheckDigit(barcode.slice(0, 12)) === Number(barcode[12]);
}

/**
 * Buat barcode internal 13 digit (EAN-13 valid) dengan prefix 200.
 * `random` bisa diinjeksi saat pengujian agar hasilnya deterministik.
 */
export function generateInternalBarcode(random: () => number = Math.random): string {
  let digits = INTERNAL_PREFIX;
  while (digits.length < 12) {
    digits += Math.floor(random() * 10) % 10;
  }
  return `${digits}${ean13CheckDigit(digits)}`;
}
