'use client';

import { useEffect } from 'react';
import { installKeyboardRecovery } from '@/lib/mobile-keyboard';

/**
 * Memulihkan keyboard Android WebView setelah pemakaian kamera/scanner.
 * Pasang sekali di komponen yang punya tombol scan (form produk, halaman kasir),
 * lalu panggil `armKeyboardRecovery()` setiap kali scan selesai atau dialog
 * kamera ditutup.
 */
export function useKeyboardRecovery(enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    return installKeyboardRecovery();
  }, [enabled]);
}
