# 🚀 PANDUAN DEPLOY PRODUCTION — GuGaramKu

> Target: 1 VPS Ubuntu 24.04 LTS, PostgreSQL 16, Nginx + SSL, PM2.
> Arsitektur mengikuti `docs/SYSTEM_ARCHITECTURE.md`.

## ✅ GO-LIVE READY — semua temuan KRITIS sudah diperbaiki

Semua temuan KRITIS (K1-K7) dan TINGGI (T1-T8) di `docs/LAPORAN_AUDIT_2026-11-23.md` sudah diperbaiki dan terverifikasi (batch 1-4, 2026-11-23). `npm audit` bersih: **0 vulnerabilities**.

Ringkasan batch 4 (K7): Next.js 14.2.35 → **16.4.6** (React 19, Turbopack), hapus wildcard `images.remotePatterns`, zod 4.6.7, vitest 5.1.1, ESLint 9 + flat config, `middleware.ts` → `proxy.ts`. Verifikasi: 102/102 test, tsc, lint, build, smoke test (login 200, redirect auth 307, API guard 401).

Sisa temuan SEDANG/RENDAH (T9-T11, S1, S2, S13, T6) tidak memblokir go-live — lihat laporan audit.

---

## 0. Development lokal (PostgreSQL)

Aplikasi dan test integrasi butuh PostgreSQL berjalan. Cara tercepat dengan Docker:

```bash
docker run -d --name gugaramku-pg \
  -e POSTGRES_PASSWORD=gugaramku -e POSTGRES_USER=gugaramku \
  -p 5432:5432 postgres:16-alpine
```

Isi `.env` (salin dari `.env.example` lalu sesuaikan):

```env
DATABASE_URL="postgresql://gugaramku:gugaramku@localhost:5432/gugaramku_dev"
```

Perintah harian:

```bash
npm run db:migrate        # buat/menerapkan migrasi saat schema berubah (dev)
npm run db:seed           # data demo — HANYA untuk development
npm run create-owner      # buat akun owner (dev maupun production)
npm run test:unit          # test integrasi: DB test otomatis <nama>_test
```

> Test integrasi menurunkan URL test dari `DATABASE_URL` di `.env` (nama database
> diganti `<nama>_test`) dan menjalankan `prisma db push` ke sana — data dev aman.

---

## 1. Spesifikasi VPS

| Fase | CPU | RAM | Storage | Lokasi |
|---|---|---|---|---|
| 1 toko (MVP) | 2 vCPU | 4 GB | 50 GB SSD | Jakarta (IDCloudHost / Niagahoster / Biznet Gio) |
| Multi-cabang | 4 vCPU | 8 GB | 100 GB SSD | Jakarta |

Estimasi biaya: Rp 150–250 ribu/bulan untuk spesifikasi MVP.

## 2. Setup awal server

Login sebagai root, buat user deploy, dan amankan server:

```bash
# Update & dasar
apt update && apt upgrade -y
apt install -y curl git ufw

# User khusus deploy (jangan pakai root)
adduser deploy
usermod -aG sudo deploy

# Firewall: hanya SSH, HTTP, HTTPS
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable
```

> Port 3000 (Next.js), 3001 (socket, bila nanti ada), dan 5432 (PostgreSQL) **tidak** dibuka ke publik.

## 3. Install runtime

```bash
# Node.js 22 LTS (Next.js 16 butuh >= 20.9)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
apt install -y nodejs

# PostgreSQL 16
apt install -y postgresql postgresql-contrib

# PM2 (process manager)
npm install -g pm2

# Nginx + Certbot (SSL)
apt install -y nginx certbot python3-certbot-nginx
```

## 4. Setup database

```bash
sudo -u postgres psql
```

```sql
CREATE USER gugaramku WITH PASSWORD 'GANTI_dengan_password_kuat';
CREATE DATABASE gugaramku OWNER gugaramku;
\q
```

> Simpan password ini untuk `DATABASE_URL`. Jangan pakai password contoh.

## 5. Deploy aplikasi

```bash
# Masuk sebagai deploy
su - deploy

# Clone
git clone https://github.com/andi-spnb/gugaramku.git
cd gugaramku

# Environment production
cp .env.example .env
nano .env
```

Isi `.env` production (variabel yang benar-benar dipakai aplikasi):

```env
DATABASE_URL="postgresql://gugaramku:PASSWORD@localhost:5432/gugaramku?schema=public"
AUTH_SECRET="hasil-dari: openssl rand -base64 32"
AUTH_URL="https://domain-anda.com"
NEXT_PUBLIC_APP_URL="https://domain-anda.com"
```

> **Catatan**: `NEXT_PUBLIC_*` di-bake saat build. Kalau nanti diganti, wajib build ulang.
> `AUTH_SECRET` wajib baru dan tidak boleh sama dengan yang ada di `.env` development.

Build & migrasi:

```bash
npm ci
npx prisma generate
npx prisma migrate deploy   # menerapkan prisma/migrations/ ke database
npm run build
```

> **PERINGATAN**: jangan jalankan `prisma db seed` di production — seed demo diblokir otomatis saat `NODE_ENV=production` (kredensial demo diketahui publik), dan jangan jalankan `prisma db push` di production. Akun owner pertama dibuat lewat `npm run create-owner` (lihat langkah 8).

## 6. Jalankan dengan PM2

Buat `ecosystem.config.js` di root proyek:

```js
module.exports = {
  apps: [
    {
      name: 'gugaramku-web',
      cwd: '/home/deploy/gugaramku',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3000',
      instances: 1, // naikkan ke 2 setelah rate limit pindah ke Redis (audit T9)
      exec_mode: 'fork',
      env: { NODE_ENV: 'production' },
      max_memory_restart: '600M',
    },
  ],
};
```

```bash
pm2 start ecosystem.config.js
pm2 startup   # ikuti perintah yang muncul, jalankan sebagai sudo
pm2 save
```

## 7. Nginx + SSL

```bash
sudo nano /etc/nginx/sites-available/gugaramku
```

```nginx
server {
    listen 80;
    server_name domain-anda.com;

    location / {
        proxy_pass http://localhost:3000;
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
sudo ln -s /etc/nginx/sites-available/gugaramku /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

# SSL gratis Let's Encrypt
sudo certbot --nginx -d domain-anda.com
```

## 8. Buat akun owner pertama (tanpa seed)

Setelah aplikasi jalan, buat akun owner dengan password acak:

```bash
cd /home/deploy/gugaramku
npm run create-owner
```

Ikuti prompt (email, nama, kode cabang). Script akan:
- membuat cabang + saldo kas awal Rp 0 bila cabang belum ada,
- membuat user `OWNER` dengan password & PIN acak,
- menampilkan kredensial **sekali saja** di terminal — simpan ke password manager segera.

**Jangan pernah memakai seed demo / `owner123`.**

## 9. Backup otomatis (WAJIB sebelum go-live)

Buat `scripts/backup.sh`:

```bash
#!/bin/bash
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR=/home/deploy/backups
mkdir -p $BACKUP_DIR
pg_dump -U gugaramku gugaramku | gzip > $BACKUP_DIR/gugaramku_$TIMESTAMP.sql.gz
# Simpan salinan ke luar VPS (contoh: rclone ke Google Drive / object storage)
# rclone copy $BACKUP_DIR/gugaramku_$TIMESTAMP.sql.gz remote:gugaramku-backup
find $BACKUP_DIR -name "*.sql.gz" -mtime +30 -delete
```

```bash
chmod +x scripts/backup.sh
# Cron harian jam 2 pagi
(crontab -l 2>/dev/null; echo "0 2 * * * /home/deploy/gugaramku/scripts/backup.sh >> /home/deploy/backups/backup.log 2>&1") | crontab -
```

**Uji restore satu kali** sebelum go-live: `gunzip -c backup.sql.gz | psql -U gugaramku gugaramku` ke database kosong, pastikan tabel terisi.

## 10. Checklist go-live

- [ ] Sisa temuan KRITIS di `docs/LAPORAN_AUDIT_2026-11-23.md` statusnya "fix" (K7 dst.)
- [x] `prisma/schema.prisma` `provider = "postgresql"` + folder `migrations/` ter-commit
- [ ] `npm audit` tidak menyisa temuan critical/high di dependencies production
- [ ] `AUTH_SECRET` produksi baru (belum pernah dipakai di mana pun)
- [ ] `AUTH_URL` & `NEXT_PUBLIC_APP_URL` menunjuk domain produksi (lalu build ulang)
- [x] Seed diblokir di production (`NODE_ENV=production`); owner dibuat via `npm run create-owner`
- [ ] HTTPS aktif (certbot) dan redirect 80 → 443
- [ ] Backup harian jalan + restore sudah diuji
- [ ] Firewall: hanya 22/80/443; 3000/5432 tertutup dari luar
- [ ] Uptime monitoring (mis. UptimeRobot free) mengarah ke domain
- [ ] Tes transaksi end-to-end di production: jual tunai → cek stok berkurang, kas bertambah, struk keluar

## 11. Deploy ulang (update versi)

```bash
cd /home/deploy/gugaramku
git pull origin master
npm ci
npx prisma migrate deploy
npm run build
pm2 reload gugaramku-web
```

## 12. Troubleshooting cepat

| Gejala | Cek |
|---|---|
| Semua API 500 | `pm2 logs gugaramku-web` — biasanya `DATABASE_URL` salah atau migrasi belum jalan |
| Login loop ke /login | `AUTH_URL` tidak sama dengan domain yang diakses; cookie secure butuh HTTPS |
| Nginx 502 | `pm2 status` — app mati atau port salah; cek `pm2 logs` |
| SSL gagal renew | `sudo certbot renew --dry-run`; pastikan cron certbot jalan |

## 13. Panel Superadmin (pemilik server)

URL: `https://gugaramku.spnbdigital.id/superadmin`
Tidak ditautkan di sidebar aplikasi dan memakai autentikasi sendiri
(cookie HMAC, terpisah dari sesi pengguna).

### Yang bisa dipantau
- Status proses aplikasi (PM2): online/stopped, CPU, RAM, jumlah restart, PID
- Load server 1/5/15 menit, uptime host, jumlah core
- Pemakaian memori dan disk (terpakai / kapasitas)
- Status nginx, PostgreSQL, dan koneksi database
- Jumlah pengguna, cabang, produk, transaksi, log aktivitas
- Log aplikasi, log error, dan riwayat aksi admin

### Tindakan yang tersedia
| Aksi | Efek |
|---|---|
| Restart aplikasi | pm2 restart (pengguna terputus ±5 detik) |
| Reload aplikasi | pm2 reload, tanpa memutus koneksi |
| Restart nginx | `nginx -t` dulu, lalu systemctl restart |
| Backup database | pg_dump ke `/root/backups`, simpan 7 terakhir |
| Optimalkan database | VACUUM ANALYZE |
| Kosongkan log aplikasi | pm2 flush |

Semua aksi dicatat di `/root/gugaramku/logs/superadmin-audit.log`.

### Mengganti email atau password
```bash
cd /root/gugaramku
node scripts/superadmin-pass.mjs                  # password acak baru
node scripts/superadmin-pass.mjs 'PasswordBaru'   # password pilihan sendiri
node scripts/superadmin-pass.mjs 'PasswordBaru' --email owner@domain.id
pm2 restart gugaramku-web --update-env
```

Kredensial disimpan di `.env` sebagai `SUPERADMIN_EMAIL` dan
`SUPERADMIN_PASSWORD_HASH` (bcrypt). Karakter `$` pada hash WAJIB ditulis
`\$` karena dotenv-expand memakannya; script di atas sudah menangani ini.

### Batas keamanan
- Maksimal 5 percobaan login gagal per 15 menit per IP.
- Sesi 8 jam, cookie httpOnly + secure.
- Semua endpoint `/api/superadmin/*` menolak tanpa cookie valid.
- Hanya perintah tetap (allowlist), tanpa shell dan tanpa input pengguna.

## 14. Langganan aplikasi

Owner membayar Rp600.000 per tahun di menu **Langganan** lewat QRIS SumoPod. Ini
bukan potong saldo otomatis: owner tetap memindai QRIS, lalu masa aktif bertambah
sendiri setelah SumoPod memanggil webhook.

- Aktifkan dengan mengisi `SUMOPOD_API_KEY` dan `SUMOPOD_WEBHOOK_SECRET`. Alamat
  webhook: `https://gugaramku.spnbdigital.id/api/langganan/webhook`.
- Selama `langganan.aktif_sampai` kosong, tidak ada pengingat dan tidak ada yang
  dikunci. Isi tanggalnya (`YYYY-MM-DD`) untuk mulai menghitung.
- Pengingat hanya dilihat owner, pada 7, 3, dan 1 hari sebelum jatuh tempo.
- Lewat jatuh tempo ada tenggang 7 hari. Setelah itu transaksi baru dan hold
  ditolak (HTTP 402, `LANGGANAN_BERAKHIR`); data lama, retur, kas, dan pembayaran
  hutang tetap jalan. Antrean offline di tablet terkirim sendiri setelah dibayar.
- Harga ada di kolom `langganan.harga_tahunan`.
