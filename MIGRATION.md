# Checklist Migrasi Server — Gugaramku

Target: server baru. Asumsi: Ubuntu/Debian, akses root, domain mengarah ke server baru.

---

## 1. Install dependensi server

```bash
apt update && apt install -y curl git postgresql nginx
# Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt install -y nodejs
npm install -g pm2
```

## 2. Setup database PostgreSQL

```bash
sudo -u postgres psql -c "CREATE USER gugaramku WITH PASSWORD '<password-kuat>';"
sudo -u postgres psql -c "CREATE DATABASE gugaramku OWNER gugaramku;"
```

## 3. Clone kode & install dependencies

```bash
cd /root
git clone https://github.com/andi-spnb/gugaramku.git
cd gugaramku
npm install
```

## 4. Buat file `.env` (tidak ikut dari Git — WAJIB manual)

```bash
cat > .env <<'EOF'
DATABASE_URL=postgresql://gugaramku:<password>@localhost:5432/gugaramku
AUTH_SECRET=<string-acak-panjang, mis. openssl rand -base64 32>
AUTH_URL=https://gugaramku.spnbdigital.id
NEXTAUTH_URL=https://gugaramku.spnbdigital.id
AUTH_TRUST_HOST=true
NEXT_PUBLIC_APP_NAME=Gugaramku
NEXT_PUBLIC_APP_URL=https://gugaramku.spnbdigital.id
UPLOAD_DIR=/root/gugaramku/uploads
MAX_FILE_SIZE=5000000
SMTP_HOST=<smtp-host>
SMTP_PORT=587
SMTP_USER=<smtp-user>
SMTP_PASSWORD=<smtp-pass>
SMTP_FROM=<smtp-from>
NODE_ENV=production
SUPERADMIN_EMAIL=<email>
SUPERADMIN_PASSWORD_HASH=<hash>
SUPERADMIN_DB_NAME=gugaramku
EOF
mkdir -p /root/gugaramku/uploads
chmod 600 .env
```

⚠️ Nilai SMTP/SUPERADMIN: salin dari `.env` server lama (`/root/gugaramku/.env`) — jangan diketik ulang dari memori.

## 5. Migrasi database

**Opsi A — data lama ikut pindah (recommended):**

```bash
# Di server LAMA: dump
pg_dump -h localhost -U gugaramku -d gugaramku -Fc -f /root/gugaramku_dump.dump

# Salin ke server BARU, lalu restore
pg_restore -h localhost -U gugaramku -d gugaramku --clean --if-exists /root/gugaramku_dump.dump
```

**Opsi B — database kosong (mulai dari nol):**

```bash
cd /root/gugaramku
npx prisma migrate deploy   # buat semua tabel + kolom harga_grosir
npx prisma generate
npm run db:seed             # data awal (kategori, dll)
npm run create-owner        # buat akun owner
```

⚠️ Wajib `npx prisma migrate deploy` di kedua opsi setelah restore (Opsi A) supaya tabel `_prisma_migrations` selaras.

## 6. Build & jalankan

```bash
npm run build
pm2 start ecosystem.config.js
pm2 save
pm2 startup    # supaya PM2 auto-start saat server reboot
```

## 7. Nginx reverse proxy

```nginx
# /etc/nginx/sites-available/gugaramku
server {
    listen 80;
    server_name gugaramku.spnbdigital.id;

    location / {
        proxy_pass http://localhost:3002;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    client_max_body_size 10M;
}
```

```bash
ln -s /etc/nginx/sites-available/gugaramku /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
```

## 8. SSL (Cloudflare / Let's Encrypt)

**Opsi Cloudflare (paling mudah):** arahkan DNS domain ke IP server baru, set SSL mode "Full" di Cloudflare, install origin certificate atau pakai cloudflared tunnel.

**Opsi Let's Encrypt:**

```bash
apt install -y certbot python3-certbot-nginx
certbot --nginx -d gugaramku.spnbdigital.id
```

## 9. Verifikasi E2E

```bash
# Aplikasi hidup
curl -I http://localhost:3002/login           # 200
curl -I https://gugaramku.spnbdigital.id/login # 200

# Database terkoneksi
cd /root/gugaramku
PGPASSWORD='<password>' psql -h localhost -U gugaramku -d gugaramku -c "SELECT count(*) FROM produk;"
# Harus sama dengan jumlah produk di server lama

# Kolom fitur grosir ada
PGPASSWORD='<password>' psql -h localhost -U gugaramku -d gugaramku -c "\d produk_satuan" | grep -E "harga_grosir|min_qty"
```

Lalu uji via browser:
1. Login owner
2. Halaman Produk → tambah/edit produk → Simpan (pastikan tidak ada error "cannot access 'r'")
3. Kasir → tambah produk → hitung total → bayar
4. Laporan → Laba → angka tampil
5. Cetak struk (print bridge)

## 10. Print bridge PC1

Edit `tools/pc-bridge/gugaramku-print-bridge.ps1` di PC1:

```powershell
$BaseUrl = "https://gugaramku.spnbdigital.id"   # tetap, kalau domain sama
$Email   = "owner@gugaramku.spnbdigital.id"
$Password = "<password-asli>"                    # GANTI placeholder
```

Restart skrip di PC1. Kalau masih 401, cek apakah password PC1 = password server.

## 11. Checklist khusus migrasi

| Item | Status |
|---|---|
| Dump DB dari server lama | ☐ |
| `.env` tersalin lengkap (18 variabel) | ☐ |
| `npm run build` exit 0 | ☐ |
| `pm2 status` → gugaramku-web online | ☐ |
| DNS domain mengarah ke server baru | ☐ |
| SSL aktif (https: 200) | ☐ |
| Login owner berhasil | ☐ |
| Simpan produk berhasil | ☐ |
| Kasir transaksi berhasil | ☐ |
| Laporan laba tampil | ☐ |
| Print bridge PC1 terhubung | ☐ |
| PM2 auto-start (pm2 startup) | ☐ |

---

**Poin kritis yang sering terlupa:**
- `.env` tidak ikut di Git → salin manual dari server lama
- Folder `uploads/` (gambar produk) tidak ikut di Git → `rsync`/`scp` dari server lama kalau ada isinya
- `pm2 startup` wajib dijalankan agar PM2 hidup setelah reboot
- Domain harus diarahkan ke IP server baru di DNS/Cloudflare sebelum SSL bisa diterbitkan
