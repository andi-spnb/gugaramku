# Pengujian Android WebView dan printer thermal

## Cakupan scaffold

Aplikasi Android ditujukan untuk membuka aplikasi POS hosted melalui Capacitor, bukan mengekspor Next.js menjadi file statis. Server lokal memakai URL HTTPS `https://gugaramku.spnbdigital.id`; perubahan ini tidak mengubah deploy, DNS, gateway, Cloudflare, atau tunnel.

## Persiapan build lokal

1. Pasang Android Studio dengan JDK 21 dan Android SDK yang kompatibel dengan Capacitor 7.
2. Periksa `java -version`, `adb version`, dan `ANDROID_HOME`.
3. Dari root repository jalankan `npm ci`, `npx cap add android`, `npx cap sync android`, lalu buka proyek melalui `npx cap open android`.
4. Build debug APK lewat Android Studio. Jangan mengklaim APK terbangun sebelum build benar-benar berhasil.

Proyek ini saat ini tidak memuat folder `android/` karena Java, Gradle, dan Android SDK tidak tersedia di mesin implementasi dan toolchain tersebut tidak dipasang.

## Cetak thermal

UI struk menyediakan dua jalur terpisah: `Cetak Printer` untuk Android native dengan printer default yang sudah tersimpan, serta `Cetak Browser / PDF` sebagai fallback. Printer native belum dapat ditemukan/dipilih dari UI pada scaffold awal ini; koneksi dan penyimpanan printer memerlukan layar pengaturan printer lanjutan.

Plugin yang dipin: `@delicity/capacitor-thermal-printer` 7.1.5, kompatibel dengan Capacitor 7. Plugin mendukung jalur terpisah USB host, Bluetooth Classic SPP, BLE, jaringan, dan adapter Epson. Ini tidak menjamin semua printer Bluetooth atau Epson cocok. README plugin menandai proyeknya masih work in progress dan hardware target belum divalidasi.

Perlu diketahui sebelum uji nyata:
- Epson perlu model lengkap dan konfirmasi apakah konektor yang dipakai adalah USB data/host yang sesuai, bukan port khusus charging.
- Tablet perlu dukungan USB OTG/host dan kabel data yang benar untuk USB.
- Bluetooth Classic SPP, BLE GATT, dan protokol vendor bukan hal yang sama.
- Dukungan adapter Epson melalui SDK resmi dapat memerlukan binary vendor yang tidak disertakan scaffold.
- Uji cetak harus memastikan hasil kertas, encoding Bahasa Indonesia, feed/cut, dan status error. Print browser tetap menjadi pilihan bila native gagal.


## Uji fungsi aktual dan tindak lanjut

Di dialog struk pada Android: tekan `Cari Printer`, izinkan akses saat diminta, pilih printer yang ditemukan, pastikan status printer tersimpan, lalu cetak struk uji dan periksa fisiknya. Bila gagal, gunakan `Cetak Browser / PDF`. Pada browser biasa, tombol native nonaktif dan fallback tetap dapat dipakai.

## Status terverifikasi

- Source web, dependency npm, dan konfigurasi Capacitor telah dibuat atau diperbarui.
- Model tablet dan printer yang persis belum diketahui.
- Tidak ada Java/JDK, Android SDK, `adb`, maupun Gradle pada lingkungan ini, sesuai persetujuan untuk tidak memasang Android toolchain.
- Plugin yang dipakai masih berstatus work in progress dan belum dapat divalidasi pada hardware ini.
