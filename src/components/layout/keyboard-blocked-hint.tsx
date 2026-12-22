'use client';

import { useEffect, useState } from 'react';
import { Keyboard, X } from 'lucide-react';
import { KEYBOARD_BLOCKED_EVENT } from '@/lib/mobile-keyboard';

const DISMISS_KEY = 'gugaramku:kb-hint-dismissed-at';
const REMIND_AFTER_MS = 30 * 24 * 60 * 60 * 1000; // 30 hari

/**
 * Penjelasan muncul saat tap pada kolom teks tidak memunculkan keyboard
 * (Android menahan keyboard layar ketika scanner Bluetooth terhubung sebagai
 * keyboard fisik). Hanya tampil di perangkat sentuh, dan bisa dimatikan.
 */
export function KeyboardBlockedHint() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const isTouch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    if (!isTouch) return;

    const isDismissedRecently = () => {
      try {
        const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
        return Date.now() - dismissedAt < REMIND_AFTER_MS;
      } catch {
        return false;
      }
    };

    let lastShown = 0;
    const handleBlocked = () => {
      const now = Date.now();
      // Dibaca ulang tiap event supaya tombol "Jangan tampilkan lagi"
      // langsung berlaku tanpa reload halaman.
      if (isDismissedRecently()) return;
      if (now - lastShown < 5000) return; // hindari beruntun
      lastShown = now;
      setOpen(true);
    };

    window.addEventListener(KEYBOARD_BLOCKED_EVENT, handleBlocked);
    return () => window.removeEventListener(KEYBOARD_BLOCKED_EVENT, handleBlocked);
  }, []);

  const dismissForever = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // abaikan
    }
    setOpen(false);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex flex-col justify-end sm:items-center sm:justify-center sm:p-4">
      <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />

      <div className="relative flex max-h-full w-full flex-col overflow-hidden rounded-t-2xl bg-[#fdfbf7] shadow-xl sm:max-w-md sm:rounded-xl">
        {/* Isi bisa digulir, tombol tetap terlihat */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600">
              <Keyboard className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-gray-900">Keyboard tidak muncul</h2>
              <p className="mt-1 text-sm text-gray-600">
                Android menganggap scanner Bluetooth Anda sebagai keyboard fisik, jadi keyboard
                layar ditahan supaya tidak bentrok. Ini berlaku juga di aplikasi lain, bukan hanya
                GuGaramKu.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Tutup"
              className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-[#ece8df]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 rounded-lg bg-[#f5f2ec] p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
              Cara mengatasi
            </p>
            <ol className="mt-2 space-y-1.5 text-sm text-gray-700">
              <li>1. Buka Pengaturan Android, cari menu Keyboard fisik.</li>
              <li>2. Aktifkan opsi Tampilkan keyboard di layar.</li>
              <li>3. Kembali ke aplikasi lalu ketuk kolom teks sekali lagi.</li>
            </ol>
            <p className="mt-2 text-xs text-gray-500">
              Bila opsi tersebut tidak ada, putuskan sambungan scanner saat ingin mengetik nama
              produk, lalu sambungkan lagi untuk scan berikutnya.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-col gap-2 border-t border-gray-100 p-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={dismissForever}
            className="min-h-[44px] rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-[#f5f2ec]"
          >
            Jangan tampilkan lagi
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="min-h-[44px] rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary/90"
          >
            Mengerti
          </button>
        </div>
      </div>
    </div>
  );
}
