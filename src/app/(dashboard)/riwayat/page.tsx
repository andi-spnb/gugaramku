import type { Metadata } from 'next';
import { RiwayatPage } from './riwayat-page';

export const metadata: Metadata = {
  title: 'Riwayat Transaksi',
  description: 'Riwayat transaksi per akun kasir',
};

export default function Page() {
  return <RiwayatPage />;
}
