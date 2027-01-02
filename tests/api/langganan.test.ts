/**
 * Alur langganan: tagihan, webhook SumoPod, dan kunci transaksi.
 * SumoPod dipalsukan lewat fetch; DB memakai database test.
 */
import { createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

vi.mock('@/lib/api-auth', () => ({ requireAuth: vi.fn() }));
vi.mock('@/lib/audit-log', () => ({ logActivity: vi.fn().mockResolvedValue(undefined) }));

import prisma from '@/lib/db/prisma';
import { requireAuth } from '@/lib/api-auth';
import { tanggalToko } from '@/lib/langganan/aturan';
import { GET as statusGET } from '@/app/api/langganan/route';
import { POST as bayarPOST } from '@/app/api/langganan/bayar/route';
import { GET as fakturGET } from '@/app/api/langganan/faktur/[nomor]/route';
import { POST as webhookPOST } from '@/app/api/langganan/webhook/route';
import { POST as transaksiPOST } from '@/app/api/transactions/route';
import { POST as holdPOST } from '@/app/api/transactions/hold/route';

const RAHASIA = Buffer.from('rahasia-uji-langganan').toString('base64');
const hariIni = () => tanggalToko(new Date());
const geser = (hari: number) => tanggalToko(new Date(Date.now() + hari * 86_400_000));
const setahunDari = (t: string) => `${Number(t.slice(0, 4)) + 1}${t.slice(4)}`;

let cabangId: string;
let kasirId: string;

function kirimWebhook(isi: unknown, opsi: { rahasia?: string; umurDetik?: number } = {}) {
  const mentah = JSON.stringify(isi);
  const waktu = String(Math.floor(Date.now() / 1000) - (opsi.umurDetik ?? 0));
  const tanda = createHmac('sha256', Buffer.from(opsi.rahasia ?? RAHASIA, 'base64'))
    .update(`msg_1.${waktu}.${mentah}`)
    .digest('base64');
  return webhookPOST(
    new NextRequest('http://localhost/api/langganan/webhook', {
      method: 'POST',
      body: mentah,
      headers: { 'svix-id': 'msg_1', 'svix-timestamp': waktu, 'svix-signature': `v1,${tanda}` },
    })
  );
}

const lunas = (nomor: string, amount = 600000) => ({
  event_type: 'payment.completed',
  data: { order_id: nomor, payment_id: 'pay_1', amount, status: 'completed', paid_at: new Date().toISOString() },
});

const buatTagihan = (nomor: string) =>
  prisma.tagihanLangganan.create({ data: { nomor, jumlah: 600000 } });
const setAktif = (aktifSampai: string | null) =>
  prisma.langganan.upsert({ where: { id: 'utama' }, create: { aktifSampai }, update: { aktifSampai } });
const aktifSampai = async () =>
  (await prisma.langganan.findUnique({ where: { id: 'utama' } }))?.aktifSampai ?? null;

function jual(clientRef: string) {
  return transaksiPOST(
    new NextRequest('http://localhost/api/transactions', {
      method: 'POST',
      body: JSON.stringify({
        clientRef,
        tingkatHarga: 1,
        metodeBayar: 'TUNAI',
        jumlahBayar: 5000,
        diskonTotal: 0,
        items: [
          {
            produkId: null, produkSatuanId: null, namaBarang: 'Uji', barcode: null, jumlah: 1, satuan: 'pcs',
            konversi: 1, hargaModal: 0, hargaJual: 5000, diskon: 0, isQuickSale: true,
          },
        ],
      }),
    })
  );
}

beforeEach(async () => {
  await prisma.detailTransaksi.deleteMany();
  await prisma.transaksi.deleteMany();
  await prisma.tagihanLangganan.deleteMany();
  await prisma.langganan.deleteMany();
  const s = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  cabangId = (await prisma.cabang.create({ data: { kode: `LG${s}`, nama: 'Toko Uji' } })).id;
  kasirId = (
    await prisma.user.create({
      data: { cabangId, nama: 'Owner Uji', email: `lg-${s}@test.local`, password: 'x', role: 'OWNER' },
    })
  ).id;
  vi.mocked(requireAuth).mockResolvedValue({ ok: true, user: { id: kasirId, role: 'OWNER', cabangId } });
  vi.stubEnv('SUMOPOD_API_KEY', 'kunci-uji');
  vi.stubEnv('SUMOPOD_WEBHOOK_SECRET', `whsec_${RAHASIA}`);
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://toko.test');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await prisma.tagihanLangganan.deleteMany();
  await prisma.langganan.deleteMany();
  await prisma.$disconnect();
});

describe('tagihan', () => {
  function sumopodPalsu(ubah: object = {}) {
    const palsu = vi.fn(async (_url: string, init: RequestInit) => {
      const isi = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify({
          payment_id: 'pay_1', payment_link_url: 'https://bayar.test/1', amount: isi.amount,
          expires_at: new Date(Date.now() + 86_400_000).toISOString(), ...ubah,
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', palsu);
    return palsu;
  }

  it('menagih Rp600.000 dan memakai ulang tagihan yang masih berlaku', async () => {
    const palsu = sumopodPalsu();
    const pertama = await (await bayarPOST()).json();
    const kedua = await (await bayarPOST()).json();
    expect(pertama.data.tautan).toBe('https://bayar.test/1');
    expect(kedua.data.tautan).toBe('https://bayar.test/1');
    expect(palsu).toHaveBeenCalledTimes(1);
    const isi = JSON.parse(String(palsu.mock.calls[0][1].body));
    expect(isi).toMatchObject({
      amount: 600000, currency: 'IDR', success_return_url: 'https://toko.test/langganan?bayar=selesai',
    });
    expect(await aktifSampai()).toBeNull();
  });

  it('menolak tautan atau jumlah yang tidak wajar dari SumoPod', async () => {
    sumopodPalsu({ payment_link_url: 'http://tidak-aman.test' });
    expect((await bayarPOST()).status).toBe(502);
    sumopodPalsu({ amount: 1000 });
    expect((await bayarPOST()).status).toBe(502);
    expect(await prisma.tagihanLangganan.count({ where: { status: 'GAGAL' } })).toBe(2);
  });

  it('tidak dibuka kalau rahasia webhook belum diisi', async () => {
    vi.stubEnv('SUMOPOD_WEBHOOK_SECRET', '');
    vi.stubEnv('SUMOPOD_WEBHOOK_TOKEN', '');
    expect((await bayarPOST()).status).toBe(503);
    expect((await (await statusGET()).json()).data.siapBayar).toBe(false);
  });

  it('status dan bayar hanya untuk owner', async () => {
    vi.mocked(requireAuth).mockImplementation(async (roles) =>
      roles?.includes('KASIR')
        ? { ok: true, user: { id: kasirId, role: 'KASIR', cabangId } }
        : { ok: false, response: NextResponse.json({}, { status: 403 }) }
    );
    expect((await statusGET()).status).toBe(403);
    expect((await bayarPOST()).status).toBe(403);
  });
});

describe('webhook', () => {
  it('lunas memperpanjang setahun, tepat sekali walau dikirim bersamaan', async () => {
    await setAktif(hariIni());
    await buatTagihan('GGK-1');
    const hasil = await Promise.all([1, 2, 3].map(() => kirimWebhook(lunas('GGK-1'))));
    expect(hasil.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await aktifSampai()).toBe(setahunDari(hariIni()));
  });

  it('dua tagihan berbeda yang lunas bersamaan sama-sama terhitung', async () => {
    await setAktif('2027-06-10');
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-06-01T04:00:00Z') });
    try {
      await buatTagihan('GGK-A');
      await buatTagihan('GGK-B');
      await Promise.all([kirimWebhook(lunas('GGK-A')), kirimWebhook(lunas('GGK-B'))]);
      expect(await aktifSampai()).toBe('2029-06-10');
    } finally {
      vi.useRealTimers();
    }
  });

  it('menolak tanda tangan palsu dan kiriman lama', async () => {
    await buatTagihan('GGK-2');
    const palsu = Buffer.from('bukan-rahasia').toString('base64');
    expect((await kirimWebhook(lunas('GGK-2'), { rahasia: palsu })).status).toBe(401);
    expect((await kirimWebhook(lunas('GGK-2'), { umurDetik: 3600 })).status).toBe(401);
    expect(await aktifSampai()).toBeNull();
  });

  it('uang kurang dan tagihan asing tidak memperpanjang', async () => {
    await buatTagihan('GGK-3');
    expect((await kirimWebhook(lunas('GGK-3', 1000))).status).toBe(200);
    expect((await kirimWebhook(lunas('SBK-LAIN'))).status).toBe(200);
    expect(await aktifSampai()).toBeNull();
    expect((await prisma.tagihanLangganan.findUnique({ where: { nomor: 'GGK-3' } }))?.status).toBe('MENUNGGU');
  });

  it('kabar gagal yang terlambat tidak membatalkan tagihan lunas', async () => {
    await buatTagihan('GGK-4');
    await kirimWebhook(lunas('GGK-4'));
    await kirimWebhook({ event_type: 'payment.expired', data: { order_id: 'GGK-4' } });
    expect((await prisma.tagihanLangganan.findUnique({ where: { nomor: 'GGK-4' } }))?.status).toBe('LUNAS');
  });
});

describe('faktur', () => {
  const faktur = async (nomor: string) => {
    const r = await fakturGET(new NextRequest('http://localhost/x'), { params: Promise.resolve({ nomor }) });
    return { kode: r.status, data: (await r.json()).data };
  };

  it('memuat perkiraan masa aktif, lalu masa aktif sebenarnya setelah lunas', async () => {
    const awal = geser(5);
    await setAktif(awal);
    await buatTagihan('GGK-F');
    const periode = { dari: awal, sampai: setahunDari(awal) };
    expect((await faktur('GGK-F')).data).toMatchObject({ jumlah: 600000, status: 'MENUNGGU', periode });
    await kirimWebhook(lunas('GGK-F'));
    expect((await faktur('GGK-F')).data).toMatchObject({ status: 'LUNAS', tautan: null, periode });
    expect((await faktur('GGK-TIDAK-ADA')).kode).toBe(404);
  });
});

describe('kunci transaksi', () => {
  it('jualan tetap jalan saat belum dimulai, aktif, dan masa tenggang', async () => {
    expect((await jual('bebas')).status).toBeLessThan(300);
    await setAktif(geser(30));
    expect((await jual('aktif')).status).toBeLessThan(300);
    await setAktif(geser(-7));
    expect((await jual('tenggang')).status).toBeLessThan(300);
  });

  it('setelah tenggang, transaksi dan hold ditolak lalu terbuka lagi setelah dibayar', async () => {
    const lama = `lama-${Date.now()}`;
    expect((await jual(lama)).status).toBeLessThan(300);
    await setAktif(geser(-8));

    const ditolak = await jual(`baru-${lama}`);
    expect(ditolak.status).toBe(402);
    expect((await ditolak.json()).error.code).toBe('LANGGANAN_BERAKHIR');
    // Antrean offline yang ternyata sudah tersimpan tetap dijawab
    expect((await jual(lama)).status).toBeLessThan(300);

    const hold = await holdPOST(
      new NextRequest('http://localhost/api/transactions/hold', {
        method: 'POST',
        body: JSON.stringify({
          tingkatHarga: 1, diskonTotal: 0,
          items: [{
            produkId: null, produkSatuanId: null, namaBarang: 'Uji', barcode: null, jumlah: 1, satuan: 'pcs',
            konversi: 1, hargaModal: 0, hargaJual: 5000, diskon: 0, isQuickSale: true,
          }],
        }),
      })
    );
    expect(hold.status).toBe(402);

    await buatTagihan('GGK-5');
    await kirimWebhook(lunas('GGK-5'));
    expect(await aktifSampai()).toBe(setahunDari(hariIni()));
    expect((await jual(`baru-${lama}`)).status).toBeLessThan(300);
  });
});
