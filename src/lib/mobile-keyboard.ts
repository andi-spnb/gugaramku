/**
 * Pemulihan keyboard di Android WebView (APK Capacitor).
 *
 * Gejala yang diperbaiki: setelah memakai kamera untuk scan barcode (atau
 * scanner hardware), keyboard tidak muncul lagi saat pengguna menekan kolom
 * lain (mis. Nama Produk). Penyebabnya WebView kehilangan koneksi input (IME)
 * dan tap biasa tidak cukup untuk menyambung ulang.
 *
 * Solusi: setiap kali scan selesai, "arm" selama beberapa detik. Pada tap
 * berikutnya ke kolom teks, kita paksa siklus blur -> focus supaya WebView
 * membuka koneksi input baru.
 *
 * Status arm disimpan sebagai atribut DOM (bukan variabel modul) karena
 * Next.js bisa memuat modul ini dalam beberapa chunk sehingga variabel modul
 * tidak selalu dibagi antar komponen.
 */

const ARM_ATTR = 'data-kb-recover-until';
const DEFAULT_WINDOW_MS = 20_000;

function rootEl(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.documentElement;
}

/** Aktifkan pemulihan keyboard untuk beberapa detik ke depan. */
export function armKeyboardRecovery(windowMs: number = DEFAULT_WINDOW_MS): void {
  rootEl()?.setAttribute(ARM_ATTR, String(Date.now() + windowMs));
}

/** Apakah pemulihan keyboard sedang aktif. */
export function isKeyboardRecoveryArmed(): boolean {
  const value = Number(rootEl()?.getAttribute(ARM_ATTR) ?? 0);
  return Number.isFinite(value) && Date.now() < value;
}

/** Batalkan pemulihan (mis. saat dialog ditutup). */
export function disarmKeyboardRecovery(): void {
  rootEl()?.removeAttribute(ARM_ATTR);
}

/** Lepas fokus dari kolom teks yang sedang aktif, bila ada. */
export function blurActiveEditable(): void {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return;
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable) {
    el.blur();
  }
}

const EDITABLE_SELECTOR = 'input, textarea, [contenteditable="true"]';

/**
 * Tebakan kasar apakah keyboard layar sedang terbuka. Dipakai agar pemulihan
 * tidak mengganggu saat keyboard sebenarnya sudah muncul (mis. tap kedua).
 * Pada Android dengan adjustResize, window.innerHeight ikut menyusut sehingga
 * pembandingnya memakai tinggi layar perangkat.
 */
function keyboardProbablyOpen(): boolean {
  if (typeof window === 'undefined') return false;
  const viewport = window.visualViewport;
  const visibleHeight = viewport?.height ?? window.innerHeight;
  const screenHeight = window.screen?.height || window.innerHeight;
  return screenHeight - visibleHeight > 160;
}

function isEditable(el: Element | null): el is HTMLElement {
  if (!el) return false;
  if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA' && !(el as HTMLElement).isContentEditable) {
    return false;
  }
  const input = el as HTMLInputElement;
  return !input.disabled && !input.readOnly;
}

/**
 * Pasang listener pemulihan keyboard. Mengembalikan fungsi pembersih.
 */
export function installKeyboardRecovery(): () => void {
  if (typeof document === 'undefined') return () => {};

  const handlePointerUp = (event: Event) => {
    if (!isKeyboardRecoveryArmed()) return;

    const target = event.target as HTMLElement | null;
    const editable = target?.closest?.(EDITABLE_SELECTOR) ?? null;
    if (!isEditable(editable)) return;

    // Kasus 2: tap tidak menghasilkan fokus sama sekali (fokus tertahan di
    // elemen video/kamera yang sudah dilepas) -> fokuskan kolom secara eksplisit.
    if (document.activeElement !== editable) {
      disarmKeyboardRecovery();
      editable.focus({ preventScroll: true });
      return;
    }

    // Kasus 1: WebView sudah memfokuskan kolom tapi IME tidak terbuka
    // (koneksi input hilang setelah kamera) -> paksa siklus blur lalu focus.
    // Ditunggu sebentar dulu supaya keyboard yang normal bisa muncul sendiri
    // dan tidak diganggu.
    window.setTimeout(() => {
      if (!document.contains(editable)) return;
      if (keyboardProbablyOpen()) return;
      disarmKeyboardRecovery();
      editable.blur();
      window.setTimeout(() => {
        if (document.contains(editable)) {
          editable.focus({ preventScroll: true });
        }
      }, 40);
    }, 250);
  };

  document.addEventListener('pointerup', handlePointerUp, true);
  return () => document.removeEventListener('pointerup', handlePointerUp, true);
}
