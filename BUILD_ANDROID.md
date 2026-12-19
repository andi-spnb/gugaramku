# Build Android GuGaramKu di komputer Anda

## Isi paket source

Paket ini memuat perubahan Android WebView/printer dan source POS GuGaramKu. Aplikasi Android membuka website POS yang sudah berjalan di `https://gugaramku.spnbdigital.id`; proses ini tidak mengubah server atau konfigurasi jaringan.

## Persiapan di komputer

- Pasang Android Studio versi terkini, Android SDK, dan JDK 21.
- Pastikan Git, Node.js/npm, dan koneksi internet tersedia.
- Ekstrak paket, buka Terminal pada folder proyek, lalu jalankan:

```bash
npm ci
npx cap add android
npx cap sync android
npx cap open android
```

Jika folder `android/` sudah tersedia, lewati `npx cap add android` dan jalankan `npx cap sync android`.

Di Android Studio, tunggu Gradle Sync selesai. Jika diminta, gunakan JDK 21 dan pasang Android SDK yang direkomendasikan IDE. Lalu pilih **Build > Build APK(s)**. APK debug biasanya ada di `android/app/build/outputs/apk/debug/app-debug.apk`.

## Pasang ke tablet

1. Aktifkan Developer options dan USB debugging pada tablet.
2. Hubungkan tablet ke komputer dan setujui dialog USB debugging.
3. Di Android Studio pilih **Run**, atau pasang APK debug ke tablet.
4. Login ke POS. Di dialog struk pilih **Cari Printer**, izinkan akses, pilih printer yang ditemukan, lalu coba cetak.
5. Jika printer tidak terdeteksi atau hasil cetak gagal, gunakan **Cetak Browser / PDF**.

## Batas kompatibilitas

Model printer Epson lengkap dan protokol Bluetooth belum diketahui. Karena itu USB, Bluetooth Classic SPP, BLE, dan protokol Epson vendor harus diuji pada perangkat sebenarnya. Jangan anggap semua printer Bluetooth kompatibel. Plugin printer yang dipakai masih berstatus work in progress.

## Keyboard tidak muncul setelah scan barcode

Gejala: setelah memakai kamera scan atau scanner barcode fisik, menekan kolom Nama Produk tidak memunculkan keyboard.

Penyebab dan penanganannya ada dua lapis.

1. Lapis web (sudah diperbaiki di aplikasi). Setelah scan, aplikasi memasang penanda `data-kb-recover-until` di `<html>`. Tap berikutnya pada kolom teks memaksa siklus blur lalu focus supaya WebView Android membuka kembali koneksi keyboard. Tidak perlu build ulang APK untuk perbaikan ini karena halaman dimuat dari server.
2. Lapis Android (perlu build ulang APK). Pastikan `android/app/src/main/AndroidManifest.xml` memakai `android:windowSoftInputMode="adjustResize"` pada activity utama. Bila memakai plugin `@capacitor/keyboard`, set `Keyboard: { resize: 'body', resizeOnFullScreen: true }` di `capacitor.config.ts`, lalu jalankan `npx cap sync android`.

Catatan penting untuk scanner fisik: scanner Bluetooth mode HID terdeteksi Android sebagai keyboard eksternal. Selama terhubung, Android menahan keyboard layar agar tidak muncul, dan ini berlaku di semua aplikasi, bukan hanya GuGaramKu (sudah dipastikan terjadi juga di Chrome). Aplikasi sekarang menampilkan panduan otomatis saat hal ini terdeteksi.

Urutan penanganan yang disarankan:

1. Di tablet, buka Pengaturan > Keyboard fisik (nama menu bisa berbeda per merek), aktifkan **Tampilkan keyboard di layar**. Ini satu-satunya cara yang bekerja tanpa build ulang dan juga memperbaiki Chrome.
2. Bila perangkat tidak punya opsi tersebut, paksa dari sisi native. Tambahkan method berikut pada `MainActivity.java` dan panggil dari plugin kecil atau dari `onResume` saat kolom teks difokuskan:

```java
InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
imm.toggleSoftInput(InputMethodManager.SHOW_FORCED, 0);
```

`SHOW_FORCED` dianggap usang pada API 33+, tetapi masih satu-satunya cara menampilkan keyboard saat keyboard fisik terpasang. Uji pada tablet Anda sebelum dipakai produksi.
3. Bila keduanya tidak memungkinkan, scanner tetap bisa dipakai untuk barcode dan keyboard layar dipakai untuk nama produk dengan memutus sambungan HID sementara.


## Status saat paket dibuat

TypeScript, lint pada file perubahan, lima tes struk, dan Next.js production build berhasil. APK belum dibangun atau diuji pada tablet/printer. Android Studio harus melakukan sinkronisasi dan build di komputer Anda.
