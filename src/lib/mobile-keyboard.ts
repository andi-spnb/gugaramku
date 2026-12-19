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

/** Event yang dikirim saat keyboard tetap tidak muncul setelah pemulihan. */
export const KEYBOARD_BLOCKED_EVENT = 'gugaramku:keyboard-blocked';

const BASELINE_ATTR = 'data-kb-baseline-vh';

/** Tinggi viewport yang sedang terlihat (ikut menyusut saat keyboard terbuka). */
function viewportHeight(): number {
  return window.visualViewport?.height ?? window.innerHeight;
}

/**
 * Simpan tinggi viewport terbesar yang pernah terlihat sebagai pembanding.
 * Saat keyboard terbuka, tinggi menyusut; selisih inilah yang dipakai mendeteksi
 * keyboard. Memakai `screen.height` tidak akurat karena bilah browser juga
 * memotong viewport.
 */
function updateBaseline(): void {
  if (typeof window === 'undefined') return;
  const root = rootEl();
  if (!root) return;
  const height = viewportHeight();
  const previous = Number(root.getAttribute(BASELINE_ATTR) ?? 0);
  if (!Number.isFinite(previous) || height > previous) {
    root.setAttribute(BASELINE_ATTR, String(Math.round(height)));
  }
}

/** Apakah keyboard layar tampak sedang terbuka. */
function keyboardProbablyOpen(): boolean {
  if (typeof window === 'undefined') return false;
  updateBaseline();
  const baseline = Number(rootEl()?.getAttribute(BASELINE_ATTR) ?? 0);
  if (!Number.isFinite(baseline) || baseline <= 0) return false;
  return baseline - viewportHeight() > 150;
}

/**
 * Pantau apakah keyboard benar-benar muncul setelah pemulihan. Kalau tetap
 * tertutup, kirim event supaya UI bisa menjelaskan penyebabnya (scanner
 * Bluetooth dikenali Android sebagai keyboard fisik).
 */
function reportIfStillBlocked(editable: HTMLElement): void {
  window.setTimeout(() => {
    if (!document.contains(editable)) return;
    if (keyboardProbablyOpen()) return;
    window.dispatchEvent(new CustomEvent(KEYBOARD_BLOCKED_EVENT));
  }, 700);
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
      reportIfStillBlocked(editable);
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
          reportIfStillBlocked(editable);
        }
      }, 40);
    }, 250);
  };

  document.addEventListener('pointerup', handlePointerUp, true);

  // Jaga baseline tinggi viewport agar deteksi keyboard tetap akurat.
  updateBaseline();
  const handleResize = () => updateBaseline();
  window.addEventListener('resize', handleResize);
  window.visualViewport?.addEventListener('resize', handleResize);
  window.visualViewport?.addEventListener('scroll', handleResize);

  return () => {
    document.removeEventListener('pointerup', handlePointerUp, true);
    window.removeEventListener('resize', handleResize);
    window.visualViewport?.removeEventListener('resize', handleResize);
    window.visualViewport?.removeEventListener('scroll', handleResize);
  };
}
