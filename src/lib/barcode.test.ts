import { describe, expect, it } from 'vitest';
import { ean13CheckDigit, generateInternalBarcode, isValidEan13 } from './barcode';

describe('barcode internal', () => {
  it('menghitung check digit EAN-13 yang benar', () => {
    // Contoh baku: 400638133393 -> check digit 1
    expect(ean13CheckDigit('400638133393')).toBe(1);
    expect(ean13CheckDigit('899123456789')).toBe(1);
  });

  it('menolak input selain 12 digit', () => {
    expect(() => ean13CheckDigit('123')).toThrow();
    expect(() => ean13CheckDigit('abcdefghijkl')).toThrow();
  });

  it('memvalidasi EAN-13 lengkap', () => {
    expect(isValidEan13('4006381333931')).toBe(true);
    expect(isValidEan13('4006381333932')).toBe(false);
    expect(isValidEan13('12345')).toBe(false);
  });

  it('membuat barcode 13 digit berprefix 200 dan valid', () => {
    const barcode = generateInternalBarcode();
    expect(barcode).toHaveLength(13);
    expect(barcode.startsWith('200')).toBe(true);
    expect(isValidEan13(barcode)).toBe(true);
  });

  it('menghasilkan nilai berbeda untuk input acak berbeda', () => {
    const a = generateInternalBarcode(() => 0.1);
    const b = generateInternalBarcode(() => 0.9);
    expect(a).not.toBe(b);
  });
});
