import type { Metadata } from 'next';
import { LanggananPage } from './langganan-page';

export const metadata: Metadata = {
  title: 'Langganan',
  description: 'Masa aktif dan pembayaran langganan aplikasi',
};

export default function Page() {
  return <LanggananPage />;
}
