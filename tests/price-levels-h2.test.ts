import { describe, it, expect } from 'vitest';
import { getH2Price } from '../src/lib/constants/price-levels';

// Helper: satuan H2 dengan grosir aktif (threshold 5 pcs)
const unit = (overrides: Partial<Parameters<typeof getH2Price>[0]> = {}) => ({
  harga2: 35500,
  hargaGrosir: 34000,
  minQtyGrosir: 5,
  ...overrides,
});

describe('getH2Price', () => {
  it('1 pcs: harga normal', () => {
    expect(getH2Price(unit(), 1)).toBe(35500);
  });

  it('2 pcs: harga normal', () => {
    expect(getH2Price(unit(), 2)).toBe(35500);
  });

  it('4 pcs: harga normal (tepat di bawah batas)', () => {
    expect(getH2Price(unit(), 4)).toBe(35500);
  });

  it('5 pcs: harga grosir (tepat di batas)', () => {
    expect(getH2Price(unit(), 5)).toBe(34000);
  });

  it('6 pcs: harga grosir', () => {
    expect(getH2Price(unit(), 6)).toBe(34000);
  });

  it('10 pcs: harga grosir', () => {
    expect(getH2Price(unit(), 10)).toBe(34000);
  });

  it('turun 5 -> 4: kembali ke harga normal', () => {
    expect(getH2Price(unit(), 5)).toBe(34000);
    expect(getH2Price(unit(), 4)).toBe(35500);
  });

  it('naik 4 -> 5: pindah ke harga grosir', () => {
    expect(getH2Price(unit(), 4)).toBe(35500);
    expect(getH2Price(unit(), 5)).toBe(34000);
  });

  it('harga grosir kosong (0): selalu harga normal', () => {
    const u = unit({ hargaGrosir: 0 });
    expect(getH2Price(u, 1)).toBe(35500);
    expect(getH2Price(u, 100)).toBe(35500);
  });

  it('harga grosir tidak diisi (undefined/null): fallback normal', () => {
    expect(getH2Price(unit({ hargaGrosir: undefined }), 10)).toBe(35500);
    expect(getH2Price(unit({ hargaGrosir: null }), 10)).toBe(35500);
  });

  it('threshold 0: grosir nonaktif', () => {
    expect(getH2Price(unit({ minQtyGrosir: 0 }), 10)).toBe(35500);
  });

  it('grosir lebih mahal dari normal: pakai normal (anti rugi pelanggan)', () => {
    expect(getH2Price(unit({ hargaGrosir: 40000 }), 10)).toBe(35500);
  });

  // Konversi satuan: qty dihitung dalam satuan dasar
  it('1 pack (konversi 6) melewati batas 5: harga grosir', () => {
    // 1 pack x 6 = 6 pcs dasar >= 5 -> grosir
    expect(getH2Price(unit(), 1 * 6)).toBe(34000);
  });

  it('1 dus (konversi 12): harga grosir', () => {
    expect(getH2Price(unit(), 1 * 12)).toBe(34000);
  });

  it('laba contoh spesifikasi: 5 pcs grosir 34.000, modal 27.000 -> laba 35.000', () => {
    const hargaAktif = getH2Price(unit(), 5); // 34.000
    const totalJual = 5 * hargaAktif; // 170.000
    const totalModal = 5 * 27000; // 135.000
    expect(totalJual).toBe(170000);
    expect(totalModal).toBe(135000);
    expect(totalJual - totalModal).toBe(35000);
  });

  it('laba 4 pcs normal 35.500, modal 27.000 -> laba 34.000', () => {
    const hargaAktif = getH2Price(unit(), 4); // 35.500
    expect((hargaAktif - 27000) * 4).toBe(34000);
  });
});
