// All /api/* routes. Mounted by src/app/api/[...path]/route.ts.
// Responses: { ok: true, data? } or { ok: false, error } with a matching HTTP status.
import { DURATIONS, MAX_RACKETS } from "@/lib/config";
import type { CourtStatus, PaymentMethod, PriceRule } from "@/lib/types";
import * as A from "./actions";
import { createSession, destroySession, requireAdmin, requireCustomer, sessionUser } from "./auth";
import { randomDigits, safeEqual, sha256, verifyPassword, verifyTotp } from "./crypto";
import { config } from "./env";
import { ApiError, date, email, fail, int, json, oneOf, readBody, s } from "./http";
import { sendOtpEmail } from "./mail";
import { handleNotification, signNotification, type Notification } from "./payments";
import { userFrom } from "./rows";
import { seedDemo, seedIfEmpty } from "./seed";
import { newId } from "./crypto";
import { sql, type Sql } from "./sql";
import { loadState } from "./state";

interface Ctx {
  req: Request;
  db: Sql;
  params: Record<string, string>;
  body: () => Promise<Record<string, unknown>>;
}
type Handler = (c: Ctx) => Promise<Response>;

const ok = (data?: unknown, headers?: HeadersInit) => json(data === undefined ? { ok: true } : { ok: true, data }, 200, headers);
const withCookies = (data: unknown, cookies: string[]) => {
  const h = new Headers({ "Cache-Control": "no-store" });
  cookies.forEach((c) => h.append("Set-Cookie", c));
  return Response.json({ ok: true, data }, { headers: h });
};

const OTP_TTL = 5 * 60_000;
const OTP_RESEND = 60_000;
const OTP_MAX_ATTEMPTS = 5;
const otpHash = (mail: string, code: string) => sha256(`otp:${mail}:${code}`);

const normalizePhone = (v: unknown) => {
  const t = typeof v === "string" ? v.replace(/[^\d+]/g, "") : "";
  if (!t) return "";
  if (t.startsWith("+")) return t;
  if (t.startsWith("0")) return "+62" + t.slice(1);
  if (t.startsWith("62")) return "+" + t;
  return t;
};

const routes: [method: "GET" | "POST", pattern: string, handler: Handler][] = [
  // ---------- state ----------
  [
    "GET",
    "state",
    async ({ req, db }) => {
      await A.runCron(db);
      const [customer, admin] = await Promise.all([sessionUser(db, req, "customer"), sessionUser(db, req, "admin")]);
      return json(await loadState(db, customer, admin));
    },
  ],

  // ---------- customer auth (email OTP) ----------
  [
    "POST",
    "auth/otp/request",
    async ({ db, body }) => {
      const b = await body();
      const mail = email(b.email);
      const intent = oneOf(b.intent, "Mode", ["masuk", "daftar"] as const);
      const exists = await db.prepare("SELECT id FROM users WHERE email = ?").bind(mail).first();
      if (intent === "masuk" && !exists) fail(404, "Email ini belum terdaftar. Pilih tab Daftar untuk membuat akun.");
      if (intent === "daftar" && exists) fail(409, "Email ini sudah terdaftar. Pilih tab Masuk.");
      const now = Date.now();
      const prev = await db.prepare("SELECT created_at FROM otp_codes WHERE email = ?").bind(mail).first<{ created_at: number }>();
      if (prev && now - Number(prev.created_at) < OTP_RESEND) fail(429, "Tunggu sebentar sebelum minta kode lagi.");
      const code = randomDigits(6);
      await db
        .prepare(
          `INSERT INTO otp_codes (email, code_hash, expires_at, attempts, created_at) VALUES (?,?,?,0,?)
           ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, created_at = excluded.created_at`,
        )
        .bind(mail, await otpHash(mail, code), now + OTP_TTL, now)
        .run();
      await sendOtpEmail(mail, code);
      // Sandbox only: show the code on screen so the demo works without an inbox.
      return ok(config.demo ? { devCode: code } : {});
    },
  ],
  [
    "POST",
    "auth/otp/verify",
    async ({ db, body }) => {
      const b = await body();
      const mail = email(b.email);
      const code = s(b.code, "Kode", 6);
      const intent = oneOf(b.intent, "Mode", ["masuk", "daftar"] as const);
      const row = await db.prepare("SELECT * FROM otp_codes WHERE email = ?").bind(mail).first<{ code_hash: string; expires_at: number; attempts: number }>();
      if (!row || Number(row.expires_at) < Date.now()) fail(400, "Kode sudah kedaluwarsa. Minta kode baru.");
      if (Number(row!.attempts) >= OTP_MAX_ATTEMPTS) fail(429, "Terlalu banyak percobaan. Minta kode baru.");
      if (!/^\d{6}$/.test(code) || !safeEqual(await otpHash(mail, code), row!.code_hash)) {
        await db.prepare("UPDATE otp_codes SET attempts = attempts + 1 WHERE email = ?").bind(mail).run();
        fail(400, "Kode salah. Cek lagi email kamu.");
      }
      await db.prepare("DELETE FROM otp_codes WHERE email = ?").bind(mail).run();

      let user = await db.prepare("SELECT * FROM users WHERE email = ?").bind(mail).first();
      if (!user) {
        if (intent !== "daftar") fail(404, "Email ini belum terdaftar.");
        const name = s(b.name, "Nama", 80);
        if (!name) fail(400, "Nama wajib diisi.");
        const phone = normalizePhone(b.phone);
        if (!/^\+?\d{9,15}$/.test(phone)) fail(400, "Nomor WhatsApp tidak valid.");
        const id = newId("u");
        await db
          .prepare("INSERT INTO users (id, name, email, phone, role, created_at) VALUES (?,?,?,?, 'customer', ?)")
          .bind(id, name, mail, phone, Date.now())
          .run();
        user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
      }
      const u = userFrom(user!);
      return withCookies(u, [await createSession(db, u.id, "customer")]);
    },
  ],
  ["POST", "auth/logout", async ({ req, db, body }) => (await body(), withCookies(null, [await destroySession(db, req, "customer")]))],
  [
    "POST",
    "me",
    async ({ req, db, body }) => {
      const u = await requireCustomer(db, req);
      const b = await body();
      await A.updateProfile(db, u, {
        name: b.name === undefined ? undefined : s(b.name, "Nama", 80),
        phone: b.phone === undefined ? undefined : normalizePhone(b.phone),
      });
      return ok();
    },
  ],

  // ---------- bookings & payments ----------
  [
    "POST",
    "bookings",
    async ({ req, db, body }) => {
      const u = await requireCustomer(db, req);
      const b = await body();
      const booking = await A.createHold(db, u, {
        courtId: int(b.courtId, "Lapangan", 1, 99),
        date: date(b.date),
        startHour: int(b.startHour, "Jam", 0, 23),
        durationMin: int(b.durationMin, "Durasi", Math.min(...DURATIONS), Math.max(...DURATIONS)),
        rackets: int(b.rackets ?? 0, "Raket", 0, MAX_RACKETS),
      });
      return ok(booking);
    },
  ],
  [
    "POST",
    "bookings/:id/pay",
    async ({ req, db, params, body }) => {
      const u = await requireCustomer(db, req);
      const b = await body();
      return ok(await A.choosePaymentMethod(db, u, params.id, oneOf(b.method, "Metode", ["qris", "va_bca", "va_mandiri", "gopay", "ovo"] as const)));
    },
  ],
  ["POST", "bookings/:id/cancel", async ({ req, db, params, body }) => (await body(), await A.cancelBooking(db, await requireCustomer(db, req), params.id), ok())],
  [
    "POST",
    "bookings/:id/reschedule",
    async ({ req, db, params, body }) => {
      const u = await requireCustomer(db, req);
      const b = await body();
      await A.rescheduleBooking(db, u, params.id, { date: date(b.date), startHour: int(b.startHour, "Jam", 0, 23), courtId: int(b.courtId, "Lapangan", 1, 99) });
      return ok();
    },
  ],

  // ---------- Midtrans webhook ----------
  [
    "POST",
    "webhooks/midtrans",
    async ({ req, db }) => {
      const n = (await readBody(req, { allowCrossOrigin: true })) as unknown as Notification;
      return ok(await handleNotification(db, n));
    },
  ],

  // ---------- sandbox helpers (DEMO_MODE only) ----------
  [
    "POST",
    "dev/payments/:id/simulate",
    async ({ req, db, params, body }) => {
      if (!config.demo || config.paymentMode !== "simulator") fail(404, "Tidak tersedia.");
      const b = await body();
      const outcome = oneOf(b.outcome, "Hasil", ["settlement", "deny"] as const);
      const p = await db
        .prepare("SELECT p.order_id, p.gross, b.user_id FROM payments p JOIN bookings b ON b.id = p.booking_id WHERE p.id = ?")
        .bind(params.id)
        .first<{ order_id: string; gross: number; user_id: string | null }>();
      if (!p) fail(404, "Transaksi tidak ditemukan.");
      const viewer = await sessionUser(db, req, "customer");
      if (viewer?.id !== p!.user_id && !(await sessionUser(db, req, "admin"))) fail(403, "Bukan transaksi kamu.");
      const n = { order_id: p!.order_id, status_code: outcome === "settlement" ? "200" : "202", gross_amount: `${p!.gross}.00`, transaction_status: outcome };
      return ok(await handleNotification(db, { ...n, signature_key: await signNotification(n) }));
    },
  ],
  [
    "POST",
    "dev/reset",
    async ({ req, db, body }) => {
      if (!config.demo) fail(404, "Tidak tersedia.");
      await body();
      await requireAdmin(db, req);
      await seedDemo(db);
      return withCookies(null, []);
    },
  ],

  // ---------- admin auth ----------
  [
    "POST",
    "admin/auth/login",
    async ({ db, body }) => {
      const b = await body();
      const mail = email(b.email);
      const password = s(b.password, "Kata sandi", 200);
      const row = await db.prepare("SELECT * FROM users WHERE email = ? AND role IN ('staff','manager')").bind(mail).first();
      const valid = await verifyPassword(password, (row?.password_hash as string | null) ?? null);
      if (!row || !valid) fail(401, "Email atau kata sandi salah.");
      const u = userFrom(row!);
      if (u.role === "manager" && row!.totp_secret) return withCookies({ needs2fa: true }, [await createSession(db, u.id, "admin_2fa")]);
      return withCookies({ needs2fa: false, user: u }, [await createSession(db, u.id, "admin")]);
    },
  ],
  [
    "POST",
    "admin/auth/2fa",
    async ({ req, db, body }) => {
      const b = await body();
      const pending = await sessionUser(db, req, "admin_2fa");
      if (!pending) fail(401, "Sesi verifikasi berakhir. Masuk lagi.");
      const row = await db.prepare("SELECT totp_secret FROM users WHERE id = ?").bind(pending!.id).first<{ totp_secret: string | null }>();
      if (!(await verifyTotp(row?.totp_secret ?? null, s(b.code, "Kode", 6)))) fail(400, "Kode authenticator salah.");
      return withCookies({ user: pending }, [await destroySession(db, req, "admin_2fa"), await createSession(db, pending!.id, "admin")]);
    },
  ],
  ["POST", "admin/auth/logout", async ({ req, db, body }) => (await body(), withCookies(null, [await destroySession(db, req, "admin")]))],

  // ---------- admin: bookings ----------
  ["POST", "admin/bookings/:id/checkin", async ({ req, db, params, body }) => (await body(), ok(await A.checkIn(db, await requireAdmin(db, req), params.id)))],
  [
    "POST",
    "admin/checkin",
    async ({ req, db, body }) => {
      const a = await requireAdmin(db, req);
      const b = await body();
      return ok(await A.checkInByCode(db, a, s(b.code, "Kode", 200)));
    },
  ],
  [
    "POST",
    "admin/bookings/:id/reschedule",
    async ({ req, db, params, body }) => {
      const a = await requireAdmin(db, req, "manager");
      const b = await body();
      await A.rescheduleBooking(db, a, params.id, { date: date(b.date), startHour: int(b.startHour, "Jam", 0, 23), courtId: int(b.courtId, "Lapangan", 1, 99) }, true);
      return ok();
    },
  ],
  ["POST", "admin/bookings/:id/undo-checkin", async ({ req, db, params, body }) => (await body(), await A.undoCheckIn(db, await requireAdmin(db, req), params.id), ok())],
  ["POST", "admin/bookings/:id/remind", async ({ req, db, params, body }) => (await body(), await A.remindPayment(db, await requireAdmin(db, req), params.id), ok())],
  [
    "POST",
    "admin/bookings",
    async ({ req, db, body }) => {
      const a = await requireAdmin(db, req);
      const b = await body();
      const name = s(b.name, "Nama", 80);
      if (!name) fail(400, "Nama wajib diisi.");
      return ok(
        await A.createWalkIn(db, a, {
          courtId: int(b.courtId, "Lapangan", 1, 99),
          date: date(b.date),
          startHour: int(b.startHour, "Jam", 0, 23),
          durationMin: int(b.durationMin, "Durasi", 60, 120),
          rackets: int(b.rackets ?? 0, "Raket", 0, MAX_RACKETS),
          name,
          phone: normalizePhone(b.phone),
          method: oneOf(b.method, "Metode", ["cash", "qris", "va_bca", "va_mandiri", "gopay", "ovo"] as const) as PaymentMethod,
        }),
      );
    },
  ],

  // ---------- admin: availability (manager) ----------
  [
    "POST",
    "admin/blocks",
    async ({ req, db, body }) => {
      const a = await requireAdmin(db, req, "manager");
      const b = await body();
      await A.blockSlot(db, a, { courtId: int(b.courtId, "Lapangan", 1, 99), date: date(b.date), hour: int(b.hour, "Jam", 0, 23), reason: s(b.reason ?? "Diblokir", "Alasan", 120) || "Diblokir" });
      return ok();
    },
  ],
  ["POST", "admin/blocks/:id/delete", async ({ req, db, params, body }) => (await body(), await A.unblockSlot(db, await requireAdmin(db, req, "manager"), params.id), ok())],
  [
    "POST",
    "admin/courts/:id/status",
    async ({ req, db, params, body }) => {
      const a = await requireAdmin(db, req, "manager");
      const b = await body();
      return ok({ affected: await A.setCourtStatus(db, a, int(params.id, "Lapangan", 1, 99), oneOf(b.status, "Status", ["active", "maintenance"] as const) as CourtStatus) });
    },
  ],
  [
    "POST",
    "admin/prices",
    async ({ req, db, body }) => {
      const a = await requireAdmin(db, req, "manager");
      const b = await body();
      if (!Array.isArray(b.rules)) fail(400, "Harga tidak valid.");
      const rules: PriceRule[] = (b.rules as Record<string, unknown>[]).map((r) => ({
        courtType: oneOf(r.courtType, "Tipe", ["panoramic", "outdoor"] as const),
        kind: oneOf(r.kind, "Jenis", ["regular", "peak"] as const),
        pricePerHour: int(r.pricePerHour, "Harga", 10_000, 10_000_000),
      }));
      await A.updatePrices(db, a, rules);
      return ok();
    },
  ],

  // ---------- admin: payments (manager) ----------
  [
    "POST",
    "admin/payments/:id/refund",
    async ({ req, db, params, body }) => {
      const a = await requireAdmin(db, req, "manager");
      const b = await body();
      const reason = s(b.reason, "Alasan", 200);
      if (!reason) fail(400, "Alasan refund wajib diisi.");
      await A.refundPayment(db, a, params.id, int(b.amount, "Jumlah", 1, 100_000_000), reason);
      return ok();
    },
  ],
];

function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split("/");
  const a = path.split("/");
  if (p.length !== a.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(":")) params[p[i].slice(1)] = decodeURIComponent(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return params;
}

let seeded: Promise<void> | null = null;

export async function handle(req: Request, path: string[]): Promise<Response> {
  const route = path.join("/");
  const method = req.method === "HEAD" ? "GET" : req.method;
  try {
    for (const [m, pattern, handler] of routes) {
      const params = match(pattern, route);
      if (!params) continue;
      if (m !== method) return json({ ok: false, error: "Metode tidak didukung." }, 405);
      const db = await sql();
      seeded ??= seedIfEmpty(db).catch((e) => {
        seeded = null;
        throw e;
      });
      await seeded;
      return await handler({ req, db, params, body: () => readBody(req) });
    }
    return json({ ok: false, error: "Tidak ditemukan." }, 404);
  } catch (e) {
    if (e instanceof ApiError) return json({ ok: false, error: e.message }, e.status);
    console.error(`[api] ${method} /api/${route}`, e);
    return json({ ok: false, error: "Terjadi kesalahan di server. Coba lagi." }, 500);
  }
}
