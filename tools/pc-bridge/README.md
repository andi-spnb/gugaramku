# Print Bridge PC1 (Windows) untuk Printer Epson TM-U220

Printer Epson TM-U220 Anda terhubung USB ke PC1. PC1 dan HP bertemu di WiFi toko.
Aplikasi GuGaramKu di HP kirim job cetak ke server, agent di PC1 polling lalu
mencetak ke printer via USB. HP tidak perluBluetooth/USB langsung ke printer.

## Setup sekali di PC1

1. Pastikan printer Epson TM-U220 sudah ter-install driver Windows dan bisa
   print test page dari Windows.
2. Buka `Control Panel > Devices and Printers`, catat nama persis printer
   (misalnya `EPSON TM-U220 Receipt`). Nama ini dipakai di langkah 4 bila
   printer bukan default Windows.
3. Copy folder `tools/pc-bridge` dari repo ke PC1 (misal `C:\gugaramku-bridge`).
4. Edit `gugaramku-print-bridge.ps1`:
   - `$BaseUrl`: `https://gugaramku.spnbdigital.id`
   - `$Email` / `$Password`: akun kasir/owner aktif
   - `$PrinterName`: nama printer dari langkah 2, atau kosongkan (`""`) bila
     printer default Windows.
5. Jalankan (klik kanan `gugaramku-print-bridge.ps1` > Run with PowerShell, atau
   dari PowerShell):
   ```
   powershell -ExecutionPolicy Bypass -File C:\gugaramku-bridge\gugaramku-print-bridge.ps1
   ```
6. Biarkan jendela ini terbuka. Agent polling tiap 3 detik.

## Cara cetak dari HP

1. Buka aplikasi GuGaramKu di HP (browser, WiFi toko).
2. Selesaikan transaksi seperti biasa; dialog struk terbuka.
3. Tekan **Cetak via PC Printer**. Struk keluar dari printer di PC1 dalam
   beberapa detik.

## Catatan khusus TM-U220

- Printer dot matrix, kertas 76mm, 42 kolom font A. Tidak ada autocut: agent
  mengganti perintah cut dengan feed garis agar struk bisa dirobek.
- Barcode CODE128 native didukung; QR code dilewati (tidak semua firmware
  TM-U220 punya QR).
- Logo gambar belum dirender agent v1; struk tetap tercetak tanpa logo.

## Menjalankan otomatis saat PC1 nyala (opsional)

Buat shortcut `gugaramku-print-bridge.ps1` di folder startup:
`Win+R` > `shell:startup` > paste shortcut. PC1 harus login Windows otomatis
agar agent jalan tanpa intervensi.

## Troubleshooting

| Gejala | Sebab umum | Solusi |
|---|---|---|
| `Error: 401` berulang | Password salah / akun nonaktif | Cek `$Email`/`$Password`, login manual di browser |
| `Gagal membuka printer` | Nama printer salah / driver belum ada | Cocokkan `$PrinterName` dengan Devices and Printers |
| Job DONE tapi kertas kosong | Kabel USB longgar / printer mati | Cek kabel & tombol power printer |
| Struk terpotong karakter | Kolom tidak cocok | Pastikan `Get-PrinterColumns` 42 (TM-U220 76mm) |
