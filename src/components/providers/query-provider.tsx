'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000, // 1 minute
            refetchOnWindowFocus: false,
            retry: 1,
          },
          mutations: {
            // Tanpa ini (default 'online'), mutateAsync menggantung tanpa reject
            // saat offline: guard isSubmittingRef di kasir macet true, tombol
            // pembayaran berikutnya "ditelan" tanpa respon. 'offlineFirst'
            // tetap mencoba fetch, gagal -> NETWORK_ERROR -> antrean offline.
            networkMode: 'offlineFirst',
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  );
}
