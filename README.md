# WirdanPlay — Teman Belajarmu di Era Digital
**Backend Cloudflare Workers + Database D1 SQLite + Frontend Glassmorphism Interaktif**

Paket ini siap di-upload langsung ke **GitHub** dan di-deploy melalui **Cloudflare Dashboard** tanpa perlu PowerShell atau CLI.

## Struktur Paket
- `public/index.html` — Frontend lengkap WirdanPlay (Tema Glass Transparan Cerah/Gelap, 9:16 & 16:9, 21 Sub-Materi CAT SKD + Video Lainnya, 6 Fitur Unggulan, Latihan Soal di Video + Peringkat User Berbayar, Komentar per Video, Mode Admin, Pembayaran GoPay `082281661514` a.n. Wiradiansyah & QRIS `APLIKASI WIRDAN`).
- `src/index.js` — Backend Cloudflare Workers REST API terhubung ke D1 SQLite (`/api/bootstrap`, `/api/users/register`, `/api/quiz/attempt`, `/api/rankings`, `/api/comments`, `/api/orders`, `/api/admin/*`).
- `migrations/0001_init.sql` — Skema tabel database D1 (`admin_settings`, `videos`, `users`, `rankings`, `quiz_logs`, `comments`, `payment_orders`).
- `wrangler.jsonc` — Konfigurasi Workers Assets + binding database `DB`.
- `.github/workflows/deploy-cloudflare.yml` — Workflow otomatis GitHub Actions (opsional jika ingin deploy lewat Actions).

## Cara Deploy 100% Lewat Browser (GitHub → Cloudflare Dashboard)

1. **Buat Repository Baru di GitHub**
   - Ekstrak file ZIP ini, lalu upload seluruh isinya (`public/`, `src/`, `migrations/`, `wrangler.jsonc`, `package.json`, `.github/`, `README.md`) ke repository GitHub Anda.
2. **Buat Database D1 di Cloudflare Dashboard**
   - Buka **Cloudflare Dashboard → Storage & Databases → D1 SQL Database → Create**.
   - Beri nama `wirdanplay-db`, lalu salin **Database ID**.
   - Buka tab **Console** di database `wirdanplay-db`, salin seluruh isi file `migrations/0001_init.sql`, lalu klik **Execute** untuk membuat seluruh tabel dan data awal.
3. **Isi `database_id` di GitHub**
   - Edit file `wrangler.jsonc` langsung di browser GitHub, ganti `GANTI_DENGAN_DATABASE_ID_DARI_CLOUDFLARE_DASHBOARD` dengan Database ID Anda, lalu **Commit changes**.
4. **Hubungkan GitHub ke Cloudflare Workers**
   - Buka **Cloudflare Dashboard → Workers & Pages → Create → Workers → Connect to Git**.
   - Pilih repository GitHub Anda, biarkan build command kosong (atau default), lalu klik **Deploy**.
   - Setelah aktif, pastikan pada tab **Settings → Bindings** terdapat D1 binding bernama **`DB`** yang mengarah ke `wirdanplay-db`.

## Kredensial Default & Pembayaran
- **Password Mode Admin Default:** `admin123` (ubah di Tab *Password & Cadangan*).
- **Kode Aktivasi VIP Default:** `WIRDAN-FULL2026`.
- **Transfer GoPay:** `082281661514` a.n. **Wiradiansyah** & **QRIS GoPay (`APLIKASI WIRDAN`)**.

---
© 2026 Hak Cipta: **Wiradiansyah** · Email: `wiradiansyahwira@gmail.com` · WhatsApp: `082281661514`
