# Volea Padel Club — Booking Online & Dashboard Admin

Implementasi PRD *Volea Padel Club Booking Online & Dashboard Admin*: situs booking pelanggan +
dashboard admin, dengan backend API dan database berbentuk Cloudflare D1.

## Menjalankan lokal

```bash
npm install
npm run dev      # http://localhost:3000
```

- Database lokal: SQLite bawaan Node 24 (`node:sqlite`) di `.data/volea.sqlite`. Skema dari
  `migrations/` diterapkan otomatis; database kosong diisi data demo otomatis.
  Hapus folder `.data/` untuk mulai dari awal.
- Situs pelanggan: `/`, `/masuk`, `/checkout`, `/tiket/[kode]`, `/booking-saya`
- Dashboard admin: `/admin/login` → `/admin`, `/admin/ketersediaan`, `/admin/booking`, `/admin/pembayaran`, `/admin/log`
- Akun demo ada di `src/lib/demo-accounts.ts` (pelanggan, manajer dengan secret TOTP, staf).
  Di mode demo, kode OTP email tampil di layar dan juga tercetak di log server; tombol
  "Isi kode demo" di login admin menghitung kode TOTP dari secret demo.

## Variabel lingkungan

| Nama | Default | Arti |
|---|---|---|
| `DEMO_MODE` | `1` di dev, `0` di production | Simulator webhook, reset data demo, OTP tampil di layar |
| `PAYMENT_MODE` | `simulator` | `midtrans` untuk memanggil Midtrans Core API |
| `MIDTRANS_SERVER_KEY` | — (secret) | Wajib bila `PAYMENT_MODE=midtrans`; dipakai juga untuk verifikasi signature webhook |
| `MIDTRANS_IS_PRODUCTION` | `0` | `1` = endpoint production Midtrans |
| `MAIL_MODE` | `console` | `cloudflare` = kirim lewat binding `EMAIL` (Cloudflare Email Service) |
| `MAIL_FROM` | `noreply@volea.test` | Alamat pengirim; domainnya harus sudah di-onboard ke Email Sending |

## Arsitektur

| Lokasi | Isi |
|---|---|
| `migrations/0001_init.sql` | Skema D1. `booking_slots` punya `UNIQUE(court_id, date, hour)`: inilah pencegah double booking |
| `src/server/sql.ts` | Antarmuka berbentuk D1 (`prepare/bind/all/first/run/batch`); lokal = node:sqlite, production = binding `DB` |
| `src/server/api.ts` | Semua route `/api/*` (dipasang oleh `src/app/api/[...path]/route.ts`) |
| `src/server/actions.ts` | Aturan bisnis dalam SQL + cron (hold kedaluwarsa, no-show) |
| `src/server/payments.ts` | Midtrans charge/refund + handler webhook (satu-satunya jalur booking jadi lunas) |
| `src/server/auth.ts`, `crypto.ts` | Sesi cookie HttpOnly (hash SHA-256 di DB), PBKDF2, TOTP, OTP |
| `src/server/state.ts` | `GET /api/state`: snapshot sesuai peran (publik tanpa data pribadi, pelanggan + miliknya, admin semua) |
| `src/lib/store.ts` | Store klien: ambil snapshot, refresh tiap 15 detik / saat fokus / setelah aksi |
| `src/lib/config.ts`, `pricing.ts` | Aturan bisnis bersama klien & server |

## API

Semua mutasi `POST` JSON, wajib same-origin (kecuali webhook). Respons `{ ok, data? , error? }`.

| Route | Akses | Fungsi |
|---|---|---|
| `GET state` | publik | Snapshot sesuai sesi |
| `auth/otp/request`, `auth/otp/verify`, `auth/logout` | publik | OTP email 6 digit, 5 menit, maks 5 percobaan, kirim ulang tiap 60 detik |
| `me` | pelanggan | Ubah nama / WhatsApp |
| `bookings` | pelanggan | Buat hold 10 menit (maks 2 hold aktif per akun) |
| `bookings/:id/pay` | pelanggan | Buat tagihan Midtrans (idempoten per metode); QRIS biaya Rp0 |
| `bookings/:id/cancel`, `bookings/:id/reschedule` | pelanggan | Batal gratis ≥ 24 jam; pindah jadwal sekali |
| `webhooks/midtrans` | Midtrans | Verifikasi signature SHA-512, idempoten; bayar setelah hold lepas → ambil slot lagi atau refund otomatis |
| `admin/auth/login`, `admin/auth/2fa`, `admin/auth/logout` | — | Password PBKDF2; manajer wajib TOTP; sesi 8 jam |
| `admin/checkin`, `admin/bookings/:id/checkin`, `undo-checkin`, `remind` | staf + manajer | Check-in (scan QR / kode), pengingat bayar |
| `admin/bookings` | staf + manajer | Booking walk-in |
| `admin/blocks`, `admin/blocks/:id/delete`, `admin/courts/:id/status`, `admin/prices`, `admin/bookings/:id/reschedule` | manajer | Ketersediaan, maintenance, harga |
| `admin/payments/:id/refund` | manajer | Refund penuh/sebagian |
| `dev/payments/:id/simulate`, `dev/reset` | hanya `DEMO_MODE=1` | Simulator webhook bertanda tangan, reset data demo |

## Deploy ke Cloudflare Workers (belum dijalankan)

Langkah yang direncanakan, sesuai panduan Cloudflare (vinext):

1. `npx vinext check`, lalu `npx vinext init --platform=cloudflare --cdn-cache=none --data-cache=none --image-optimization=none --no-prerender`.
2. Buat database: `npx wrangler d1 create volea`, lalu terapkan migrasi: `npx wrangler d1 migrations apply volea --remote`.
3. Di `cloudflare.config.ts`, tambahkan binding `DB` (D1), `EMAIL` (send_email), vars di atas, dan secret `MIDTRANS_SERVER_KEY`.
4. Entry Worker kustom yang memanggil `bindWorkerEnv(env)` (dari `src/server/env.ts`) sebelum meneruskan request ke
   `vinext/server/fetch-handler`, dan handler `scheduled` yang menjalankan `runCron(await sql(), Date.now(), true)`
   dengan Cron Trigger `* * * * *`.
5. Atur URL notifikasi di dashboard Midtrans ke `https://<domain>/api/webhooks/midtrans`.
6. Buat akun staf/manajer asli (password + secret TOTP) dan set `DEMO_MODE=0`.

## Catatan & yang belum

- Rate limit login admin (percobaan password) belum ada; tambahkan sebelum produksi (mis. Cloudflare Rate Limiting).
- Mode `midtrans` dan `MAIL_MODE=cloudflare` sudah ditulis tetapi belum diuji dengan akun sungguhan.
- Snapshot admin memuat semua booking; bila data membesar, pindahkan laporan ke query agregat di server.
- Refund VA lewat Midtrans tidak didukung API; dicatat sebagai "refund manual".
