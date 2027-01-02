import type { Metadata } from 'next';
import { FakturPage } from './faktur-page';

// Judul halaman menjadi nama berkas saat disimpan sebagai PDF
export async function generateMetadata({
  params,
}: {
  params: Promise<{ nomor: string }>;
}): Promise<Metadata> {
  return { title: `Faktur ${(await params).nomor}` };
}

export default async function Page({ params }: { params: Promise<{ nomor: string }> }) {
  return <FakturPage nomor={(await params).nomor} />;
}
