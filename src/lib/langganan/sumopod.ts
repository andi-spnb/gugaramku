import { createHmac, timingSafeEqual } from 'node:crypto';

// Klien SumoPod Payment. Kunci hanya dibaca di server dan tidak pernah dikirim
// ke browser.
const ALAMAT_BAWAAN = 'https://api-pay.sumopod.com';
const alamatApi = () => (process.env.SUMOPOD_API_URL || ALAMAT_BAWAAN).replace(/\/+$/, '');

/**
 * Pembayaran baru dibuka kalau webhook juga bisa diverifikasi. Tanpa itu owner
 * bisa membayar tetapi masa aktifnya tidak pernah bertambah.
 */
export function pembayaranSiap(): boolean {
  return Boolean(
    process.env.SUMOPOD_API_KEY &&
      (process.env.SUMOPOD_WEBHOOK_SECRET || process.env.SUMOPOD_WEBHOOK_TOKEN)
  );
}

export async function buatPembayaran(data: { nomor: string; jumlah: number; kembaliKe: string }) {
  const res = await fetch(`${alamatApi()}/api/v1/payments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Api-Key': process.env.SUMOPOD_API_KEY ?? '',
    },
    body: JSON.stringify({
      order_id: data.nomor,
      amount: data.jumlah,
      currency: 'IDR',
      expires_in_hours: 24,
      success_return_url: `${data.kembaliKe}?bayar=selesai`,
      cancel_return_url: data.kembaliKe,
      payment_method_type_code: 'QRIS',
    }),
    signal: AbortSignal.timeout(20_000),
    cache: 'no-store',
    redirect: 'error',
  });
  const teks = await res.text();
  if (!res.ok) throw new Error(`SumoPod menjawab ${res.status}: ${teks.slice(0, 300)}`);

  const isi = JSON.parse(teks);
  if (!isi.payment_id || !String(isi.payment_link_url ?? '').startsWith('https://')) {
    throw new Error(`Jawaban SumoPod tidak lengkap: ${teks.slice(0, 300)}`);
  }
  if (isi.amount !== undefined && Number(isi.amount) !== data.jumlah) {
    throw new Error(`Jumlah di SumoPod (${isi.amount}) berbeda dengan tagihan (${data.jumlah})`);
  }
  const habis = new Date(isi.expires_at ?? '');
  return {
    paymentId: String(isi.payment_id),
    tautan: String(isi.payment_link_url),
    kedaluwarsa: Number.isNaN(habis.getTime()) ? new Date(Date.now() + 86_400_000) : habis,
  };
}

const samaAman = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

/** Batas umur tanda tangan, supaya kiriman lama tidak bisa diputar ulang. */
const TOLERANSI_DETIK = 5 * 60;

/** Pastikan webhook benar dari SumoPod: tanda tangan Svix, atau token bila rahasia tidak diisi. */
export function webhookSah(headers: Headers, mentah: string, kini = Date.now()): boolean {
  const rahasia = process.env.SUMOPOD_WEBHOOK_SECRET;
  if (rahasia) {
    const id = headers.get('svix-id');
    const waktu = headers.get('svix-timestamp');
    const tandaTangan = headers.get('svix-signature');
    if (!id || !waktu || !tandaTangan) return false;
    const selisih = Math.abs(kini / 1000 - Number(waktu));
    if (!(selisih <= TOLERANSI_DETIK)) return false;
    const kunci = Buffer.from(rahasia.replace(/^whsec_/, ''), 'base64');
    const harusnya = createHmac('sha256', kunci).update(`${id}.${waktu}.${mentah}`).digest();
    return tandaTangan.split(' ').some((bagian) => {
      const [versi, nilai] = bagian.split(',');
      return versi === 'v1' && !!nilai && samaAman(Buffer.from(nilai, 'base64'), harusnya);
    });
  }
  const token = process.env.SUMOPOD_WEBHOOK_TOKEN;
  const kiriman = headers.get('x-webhook-token');
  return Boolean(token && kiriman && samaAman(Buffer.from(kiriman), Buffer.from(token)));
}
