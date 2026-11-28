import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Kontrol Server | GuGaramKu',
  description: 'Panel pemilik aplikasi',
  robots: { index: false, follow: false, nocache: true },
};

export default function SuperadminLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-slate-950 text-slate-100">{children}</div>;
}
