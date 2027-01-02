import { describe, expect, it } from 'vitest';
import { awalPeriode, keadaanLangganan, perpanjangSetahun, tanggalToko } from './aturan';

const siang = (t: string) => new Date(`${t}T12:00:00+08:00`);

describe('keadaanLangganan', () => {
  it('tanggal kosong berarti belum dijalankan', () => {
    expect(keadaanLangganan(null)).toMatchObject({ status: 'BEBAS', tahap: null });
  });

  it.each([
    ['2027-06-02', 'AKTIF', 8, null],
    ['2027-06-03', 'AKTIF', 7, 7],
    ['2027-06-06', 'AKTIF', 4, 7],
    ['2027-06-07', 'AKTIF', 3, 3],
    ['2027-06-09', 'AKTIF', 1, 1],
    ['2027-06-10', 'AKTIF', 0, 1],
    ['2027-06-11', 'TENGGANG', -1, 0],
    ['2027-06-17', 'TENGGANG', -7, 0],
    ['2027-06-18', 'BERHENTI', -8, 0],
  ])('jatuh tempo 10 Juni, hari ini %s -> %s', (hari, status, sisaHari, tahap) => {
    expect(keadaanLangganan('2027-06-10', siang(hari))).toMatchObject({
      status,
      sisaHari,
      tahap,
      jualanSampai: '2027-06-17',
    });
  });

  it('pergantian hari mengikuti WITA, bukan UTC', () => {
    expect(tanggalToko(new Date('2027-06-10T15:59:59Z'))).toBe('2027-06-10');
    expect(tanggalToko(new Date('2027-06-10T16:00:00Z'))).toBe('2027-06-11');
  });
});

describe('perpanjangSetahun', () => {
  it('sisa masa aktif tidak hangus', () => {
    expect(perpanjangSetahun('2027-06-10', siang('2027-06-01'))).toBe('2028-06-10');
  });
  it('masa tenggang ikut terhitung', () => {
    expect(perpanjangSetahun('2027-06-10', siang('2027-06-15'))).toBe('2028-06-10');
  });
  it('setelah berhenti atau baru mulai, dihitung dari hari ini', () => {
    expect(perpanjangSetahun('2027-06-10', siang('2027-08-01'))).toBe('2028-08-01');
    expect(perpanjangSetahun(null, siang('2027-01-03'))).toBe('2028-01-03');
  });
  it('awal periode faktur tepat setahun sebelumnya', () => {
    expect(awalPeriode('2028-12-25')).toBe('2027-12-25');
    expect(awalPeriode('2028-02-29')).toBe('2027-02-28');
  });
  it('29 Februari menjadi 28 Februari', () => {
    expect(perpanjangSetahun('2028-02-29', siang('2028-02-20'))).toBe('2029-02-28');
  });
});
