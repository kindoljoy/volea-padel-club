// Business rules on the database. Each exported function backs one API route.
// Double booking is prevented by UNIQUE(court_id, date, hour) on booking_slots:
// every write that takes slots runs in one batch, so a conflict rolls it all back.
import {
  BOOKING_DAYS_AHEAD,
  CHECKIN_GRACE_MIN,
  DURATIONS,
  FREE_CANCEL_HOURS,
  HOLD_MINUTES,
  HOURS,
  MAX_RACKETS,
  METHOD_LABEL,
} from "@/lib/config";
import { addDays, diffDays, fmtDateShort, fmtHour, fmtRange, todayWIB, toEpoch } from "@/lib/dates";
import { fitsBeforeClose, quote, slotHours } from "@/lib/pricing";
import type { Booking, Court, CourtStatus, Holiday, Payment, PaymentMethod, PriceRule, User } from "@/lib/types";
import { newId, randomToken } from "./crypto";
import { fail } from "./http";
import { sendPaymentReminder } from "./mail";
import { createCharge, refundAtGateway } from "./payments";
import { BOOKING_INSERT, PAYMENT_INSERT, bookingFrom, bookingValues, courtFrom, holidayFrom, paymentFrom, paymentValues, priceFrom } from "./rows";
import { isUniqueViolation, type Sql, type Stmt } from "./sql";

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const ONLINE_METHODS: PaymentMethod[] = ["qris", "va_bca", "va_mandiri", "gopay", "ovo"];
const MAX_ACTIVE_HOLDS = 2;

/** Minutes since midnight, WIB. */
const wibMinutes = (now: number) => Math.floor(((now + 7 * 3_600_000) % 864e5) / 60_000);

// ---------- helpers ----------

function logStmt(db: Sql, by: string, action: string, object: string, detail = "", at = Date.now()): Stmt {
  return db
    .prepare("INSERT INTO audit_logs (id, user_name, action, object, detail, created_at) VALUES (?,?,?,?,?,?)")
    .bind(newId("a"), by, action, object, detail, at);
}

async function pricing(db: Sql): Promise<{ courts: Court[]; rules: PriceRule[]; holidays: Holiday[] }> {
  const [c, r, h] = await Promise.all([
    db.prepare("SELECT * FROM courts ORDER BY sort").all(),
    db.prepare("SELECT * FROM price_rules").all(),
    db.prepare("SELECT * FROM holidays").all(),
  ]);
  return { courts: c.results.map(courtFrom), rules: r.results.map(priceFrom), holidays: h.results.map(holidayFrom) };
}

async function getBooking(db: Sql, id: unknown): Promise<Booking> {
  if (typeof id !== "string") fail(400, "Booking tidak valid.");
  const row = await db.prepare("SELECT * FROM bookings WHERE id = ?").bind(id as string).first();
  return row ? bookingFrom(row) : fail(404, "Booking tidak ditemukan.");
}

function slotInserts(db: Sql, b: Pick<Booking, "id" | "courtId" | "date" | "startHour" | "durationMin">): Stmt[] {
  return slotHours(b.startHour, b.durationMin).map((h) =>
    db.prepare("INSERT INTO booking_slots (court_id, date, hour, booking_id) VALUES (?,?,?,?)").bind(b.courtId, b.date, h, b.id),
  );
}

async function slotsTaken(db: Sql, courtId: number, date: string, hours: number[], ignoreBookingId = ""): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM booking_slots WHERE court_id = ? AND date = ? AND hour IN (${hours.map(() => "?").join(",")})
       AND (booking_id IS NULL OR booking_id <> ?)`,
    )
    .bind(courtId, date, ...hours, ignoreBookingId)
    .first<{ n: number }>();
  return Number(row?.n ?? 0) > 0;
}

/** VLA-DDHHCCX, X picked from letters not yet used for that day/hour/court. */
async function nextCode(db: Sql, date: string, hour: number, courtId: number): Promise<string> {
  const prefix = `VLA-${date.slice(8, 10)}${String(hour).padStart(2, "0")}${String(courtId).padStart(2, "0")}`;
  const used = new Set(
    (await db.prepare("SELECT code FROM bookings WHERE code LIKE ?").bind(`${prefix}%`).all<{ code: string }>()).results.map((r) => r.code),
  );
  const free = [...LETTERS].map((l) => prefix + l).filter((c) => !used.has(c));
  if (free.length) return free[crypto.getRandomValues(new Uint32Array(1))[0] % free.length];
  return prefix + randomToken(2).toUpperCase();
}

const orderId = () => "TRX-" + randomToken(4).toUpperCase();

function validateSlot(input: { courtId: number; date: string; startHour: number; durationMin: number }, now: number) {
  const today = todayWIB(now);
  const ahead = diffDays(input.date, today);
  if (ahead < 0 || ahead >= BOOKING_DAYS_AHEAD) fail(400, `Booking hanya untuk ${BOOKING_DAYS_AHEAD} hari ke depan.`);
  if (!HOURS.includes(input.startHour)) fail(400, "Jam tidak valid.");
  if (!(DURATIONS as readonly number[]).includes(input.durationMin)) fail(400, "Durasi tidak valid.");
  if (!fitsBeforeClose(input.startHour, input.durationMin)) fail(400, "Durasi melewati jam tutup.");
  if (toEpoch(input.date, input.startHour) <= now) fail(400, "Jam ini sudah lewat. Pilih jam lain.");
}

function activeCourt(courts: Court[], id: number): Court {
  const c = courts.find((x) => x.id === id) ?? fail(404, "Lapangan tidak ditemukan.");
  if (c.status !== "active") fail(409, "Lapangan sedang maintenance.");
  return c;
}

// ---------- cron ----------

let lastCron = 0;

/** Expires lapsed holds, releases their slots, marks no-shows. Safe to run often. */
export async function runCron(db: Sql, now = Date.now(), force = false) {
  if (!force && now - lastCron < 15_000) return;
  lastCron = now;
  const today = todayWIB(now);
  await db.batch([
    db
      .prepare("UPDATE payments SET status = 'expired' WHERE status = 'pending' AND booking_id IN (SELECT id FROM bookings WHERE status = 'hold' AND hold_until < ?)")
      .bind(now),
    db.prepare("UPDATE bookings SET status = 'expired' WHERE status = 'hold' AND hold_until < ?").bind(now),
    db.prepare("DELETE FROM booking_slots WHERE booking_id IN (SELECT id FROM bookings WHERE status IN ('expired','cancelled','refunded'))"),
    db
      .prepare("UPDATE bookings SET status = 'no_show' WHERE status = 'paid' AND (date < ? OR (date = ? AND start_hour * 60 + ? < ?))")
      .bind(today, today, CHECKIN_GRACE_MIN, wibMinutes(now)),
    db.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    db.prepare("DELETE FROM otp_codes WHERE expires_at < ?").bind(now - 3_600_000),
  ]);
}

// ---------- customer ----------

export async function updateProfile(db: Sql, user: User, patch: { name?: string; phone?: string }) {
  if (patch.name !== undefined && !patch.name) fail(400, "Nama wajib diisi.");
  await db
    .prepare("UPDATE users SET name = COALESCE(?, name), phone = COALESCE(?, phone) WHERE id = ?")
    .bind(patch.name ?? null, patch.phone ?? null, user.id)
    .run();
}

export async function createHold(
  db: Sql,
  user: User,
  input: { courtId: number; date: string; startHour: number; durationMin: number; rackets: number },
): Promise<Booking> {
  const now = Date.now();
  await runCron(db, now, true);
  validateSlot(input, now);
  if (input.rackets < 0 || input.rackets > MAX_RACKETS) fail(400, `Maksimal ${MAX_RACKETS} raket.`);

  const holds = await db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE user_id = ? AND status = 'hold'").bind(user.id).first<{ n: number }>();
  if (Number(holds?.n ?? 0) >= MAX_ACTIVE_HOLDS) fail(429, "Kamu masih punya booking yang menunggu pembayaran. Selesaikan atau batalkan dulu.");

  const { courts, rules, holidays } = await pricing(db);
  const court = activeCourt(courts, input.courtId);
  const hours = slotHours(input.startHour, input.durationMin);
  if (await slotsTaken(db, court.id, input.date, hours)) fail(409, "Slot ini baru saja diambil orang lain. Pilih jam lain.");

  const q = quote(court, input.date, input.startHour, input.durationMin, input.rackets, rules, holidays);
  const b: Booking = {
    id: newId("b"),
    code: await nextCode(db, input.date, input.startHour, court.id),
    userId: user.id,
    customerName: user.name,
    customerEmail: user.email,
    customerPhone: user.phone,
    courtId: court.id,
    date: input.date,
    startHour: input.startHour,
    durationMin: input.durationMin as Booking["durationMin"],
    rackets: input.rackets,
    courtTotal: q.courtTotal,
    racketTotal: q.racketTotal,
    subtotal: q.subtotal,
    serviceFee: 0,
    total: q.subtotal,
    status: "hold",
    holdUntil: now + HOLD_MINUTES * 60_000,
    checkedInAt: null,
    createdAt: now,
    source: "online",
    method: null,
    rescheduled: false,
    affectedByMaintenance: false,
  };
  try {
    await db.batch([db.prepare(BOOKING_INSERT).bind(...bookingValues(b)), ...slotInserts(db, b)]);
  } catch (e) {
    if (isUniqueViolation(e)) fail(409, "Slot ini baru saja diambil orang lain. Pilih jam lain.");
    throw e;
  }
  return b;
}

export async function choosePaymentMethod(db: Sql, user: User, bookingId: unknown, method: PaymentMethod): Promise<Payment> {
  const now = Date.now();
  await runCron(db, now, true);
  const b = await getBooking(db, bookingId);
  if (b.userId !== user.id) fail(404, "Booking tidak ditemukan.");
  if (b.status !== "hold") fail(409, "Booking tidak lagi menunggu pembayaran.");
  if (!ONLINE_METHODS.includes(method)) fail(400, "Metode pembayaran tidak valid.");

  const pending = (await db.prepare("SELECT * FROM payments WHERE booking_id = ? AND status = 'pending'").bind(b.id).all()).results.map(paymentFrom);
  const same = pending.find((p) => p.method === method);
  if (same) return same;

  const { courts, rules, holidays } = await pricing(db);
  const court = courts.find((c) => c.id === b.courtId)!;
  const q = quote(court, b.date, b.startHour, b.durationMin, b.rackets, rules, holidays, method);
  const p: Payment = {
    id: newId("p"),
    bookingId: b.id,
    orderId: orderId(),
    method,
    gross: q.total,
    gatewayFee: 0,
    net: 0,
    status: "pending",
    createdAt: now,
    paidAt: null,
  };
  Object.assign(p, await createCharge(p.orderId, method, p.gross, { name: b.customerName, email: b.customerEmail, phone: b.customerPhone }));
  await db.batch([
    db.prepare("UPDATE payments SET status = 'expired' WHERE booking_id = ? AND status = 'pending'").bind(b.id),
    db.prepare("UPDATE bookings SET service_fee = ?, total = ?, method = ? WHERE id = ? AND status = 'hold'").bind(q.serviceFee, q.total, method, b.id),
    db.prepare(PAYMENT_INSERT).bind(...paymentValues(p)),
  ]);
  return p;
}

export async function cancelBooking(db: Sql, user: User, bookingId: unknown) {
  const now = Date.now();
  const b = await getBooking(db, bookingId);
  if (b.userId !== user.id) fail(404, "Booking tidak ditemukan.");

  if (b.status === "hold") {
    await db.batch([
      db.prepare("UPDATE bookings SET status = 'expired' WHERE id = ? AND status = 'hold'").bind(b.id),
      db.prepare("UPDATE payments SET status = 'expired' WHERE booking_id = ? AND status = 'pending'").bind(b.id),
      db.prepare("DELETE FROM booking_slots WHERE booking_id = ?").bind(b.id),
    ]);
    return;
  }
  if (b.status !== "paid") fail(409, "Booking ini tidak bisa dibatalkan.");
  const freeCancel = toEpoch(b.date, b.startHour) - now >= FREE_CANCEL_HOURS * 3_600_000;
  if (!freeCancel && !b.affectedByMaintenance) fail(409, "Kurang dari 24 jam sebelum main: tidak bisa refund, tetapi bisa pindah jadwal sekali.");

  const pRow = await db.prepare("SELECT * FROM payments WHERE booking_id = ? AND status = 'paid' ORDER BY created_at DESC").bind(b.id).first();
  const p = pRow ? paymentFrom(pRow) : null;
  const reason = b.affectedByMaintenance ? "Lapangan maintenance" : "Dibatalkan pelanggan > 24 jam sebelum main";
  const outcome = p ? await refundAtGateway(p.orderId, p.method, p.gross, reason) : "done";
  const stmts: Stmt[] = [
    db.prepare("UPDATE bookings SET status = 'refunded' WHERE id = ? AND status = 'paid'").bind(b.id),
    db.prepare("DELETE FROM booking_slots WHERE booking_id = ?").bind(b.id),
    logStmt(db, user.name, "Pembatalan + refund", b.code, b.method ? `Refund ke ${METHOD_LABEL[b.method]}${outcome === "manual" ? " (manual)" : ""}` : ""),
  ];
  if (p)
    stmts.push(
      db.prepare("UPDATE payments SET status = 'refunded' WHERE id = ?").bind(p.id),
      db
        .prepare("INSERT INTO refunds (id, payment_id, booking_id, amount, reason, processed_by, status, created_at) VALUES (?,?,?,?,?,?,?,?)")
        .bind(newId("r"), p.id, b.id, p.gross, outcome === "manual" ? `${reason} (refund manual)` : reason, "Sistem", "done", now),
    );
  await db.batch(stmts);
}

/** Customer (own booking, once) or admin acting for the customer (e.g. after maintenance). */
export async function rescheduleBooking(db: Sql, user: User, bookingId: unknown, to: { date: string; startHour: number; courtId: number }, asAdmin = false) {
  const now = Date.now();
  await runCron(db, now, true);
  const b = await getBooking(db, bookingId);
  if (!asAdmin && b.userId !== user.id) fail(404, "Booking tidak ditemukan.");
  if (b.status !== "paid") fail(409, "Booking ini tidak bisa dipindah.");
  if (b.rescheduled && !b.affectedByMaintenance) fail(409, "Booking ini sudah pernah dipindah jadwal.");
  validateSlot({ ...to, durationMin: b.durationMin }, now);
  const { courts } = await pricing(db);
  activeCourt(courts, to.courtId);
  if (await slotsTaken(db, to.courtId, to.date, slotHours(to.startHour, b.durationMin), b.id)) fail(409, "Jam baru tidak tersedia.");

  const from = `${fmtDateShort(b.date)} ${fmtRange(b.startHour, b.durationMin)}`;
  try {
    await db.batch([
      db.prepare("DELETE FROM booking_slots WHERE booking_id = ?").bind(b.id),
      ...slotInserts(db, { ...b, ...to }),
      db
        .prepare("UPDATE bookings SET date = ?, start_hour = ?, court_id = ?, rescheduled = 1, affected_by_maintenance = 0 WHERE id = ?")
        .bind(to.date, to.startHour, to.courtId, b.id),
      logStmt(db, user.name, "Pindah jadwal", b.code, `${from} → ${fmtDateShort(to.date)} ${fmtRange(to.startHour, b.durationMin)}`),
    ]);
  } catch (e) {
    if (isUniqueViolation(e)) fail(409, "Jam baru tidak tersedia.");
    throw e;
  }
}

// ---------- admin ----------

const courtName = (courts: Court[], id: number) => {
  const c = courts.find((x) => x.id === id);
  return c ? `${c.name} · ${c.type === "panoramic" ? "Panoramic" : "Outdoor"}` : `Court ${id}`;
};

export async function checkIn(db: Sql, admin: User, bookingId: unknown): Promise<Booking> {
  const b = await getBooking(db, bookingId);
  if (b.status === "checked_in") fail(409, `${b.code} sudah check-in.`);
  if (b.status !== "paid") fail(409, "Hanya booking lunas yang bisa check-in.");
  if (b.date !== todayWIB()) fail(409, "Check-in hanya untuk booking hari ini.");
  const { courts } = await pricing(db);
  const now = Date.now();
  await db.batch([
    db.prepare("UPDATE bookings SET status = 'checked_in', checked_in_at = ? WHERE id = ? AND status = 'paid'").bind(now, b.id),
    logStmt(db, admin.name, "Check-in", b.code, `${b.customerName} · ${courtName(courts, b.courtId)}`, now),
  ]);
  return { ...b, status: "checked_in", checkedInAt: now };
}

/** Accepts the QR payload "CODE|signature" or a typed code. */
export async function checkInByCode(db: Sql, admin: User, raw: string): Promise<Booking> {
  const code = raw.trim().toUpperCase().split("|")[0];
  const row = await db.prepare("SELECT id FROM bookings WHERE code = ?").bind(code).first<{ id: string }>();
  if (!row) fail(404, `Kode ${code || "(kosong)"} tidak ditemukan.`);
  return checkIn(db, admin, row!.id);
}

export async function undoCheckIn(db: Sql, admin: User, bookingId: unknown) {
  const b = await getBooking(db, bookingId);
  if (b.status !== "checked_in") fail(409, "Booking ini belum check-in.");
  await db.batch([
    db.prepare("UPDATE bookings SET status = 'paid', checked_in_at = NULL WHERE id = ?").bind(b.id),
    logStmt(db, admin.name, "Batalkan check-in", b.code),
  ]);
}

export async function remindPayment(db: Sql, admin: User, bookingId: unknown) {
  const b = await getBooking(db, bookingId);
  if (b.status !== "hold") fail(409, "Booking ini tidak menunggu pembayaran.");
  if (b.customerEmail) await sendPaymentReminder(b.customerEmail, b.code);
  await logStmt(db, admin.name, "Ingatkan bayar", b.code, `Email ke ${b.customerEmail || b.customerName}`).run();
}

export async function blockSlot(db: Sql, admin: User, input: { courtId: number; date: string; hour: number; reason: string }) {
  const { courts } = await pricing(db);
  const court = courts.find((c) => c.id === input.courtId) ?? fail(404, "Lapangan tidak ditemukan.");
  if (!HOURS.includes(input.hour)) fail(400, "Jam tidak valid.");
  const id = newId("bl");
  const now = Date.now();
  try {
    await db.batch([
      db.prepare("INSERT INTO blocks (id, court_id, date, hour, reason, created_by, created_at) VALUES (?,?,?,?,?,?,?)").bind(id, court.id, input.date, input.hour, input.reason, admin.name, now),
      db.prepare("INSERT INTO booking_slots (court_id, date, hour, block_id) VALUES (?,?,?,?)").bind(court.id, input.date, input.hour, id),
      logStmt(db, admin.name, "Blokir slot", `${court.name} · ${fmtDateShort(input.date)} ${fmtHour(input.hour)}`, input.reason, now),
    ]);
  } catch (e) {
    if (isUniqueViolation(e)) fail(409, "Slot ini sudah terisi.");
    throw e;
  }
}

export async function unblockSlot(db: Sql, admin: User, blockId: unknown) {
  if (typeof blockId !== "string") fail(400, "Blokir tidak valid.");
  const bl = await db.prepare("SELECT b.*, c.name AS court_name FROM blocks b JOIN courts c ON c.id = b.court_id WHERE b.id = ?").bind(blockId as string).first();
  if (!bl) fail(404, "Blokir tidak ditemukan.");
  await db.batch([
    db.prepare("DELETE FROM booking_slots WHERE block_id = ?").bind(blockId as string),
    db.prepare("DELETE FROM blocks WHERE id = ?").bind(blockId as string),
    logStmt(db, admin.name, "Buka blokir", `${bl!.court_name} · ${fmtDateShort(String(bl!.date))} ${fmtHour(Number(bl!.hour))}`),
  ]);
}

/** Returns how many upcoming paid bookings were flagged for reschedule/refund. */
export async function setCourtStatus(db: Sql, admin: User, courtId: number, status: CourtStatus): Promise<number> {
  const now = Date.now();
  const today = todayWIB(now);
  const { courts } = await pricing(db);
  const court = courts.find((c) => c.id === courtId) ?? fail(404, "Lapangan tidak ditemukan.");
  const upcoming = "court_id = ? AND status = 'paid' AND (date > ? OR (date = ? AND start_hour * 60 > ?))";
  const args = [courtId, today, today, wibMinutes(now)];
  const count = await db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE ${upcoming}`).bind(...args).first<{ n: number }>();
  const affected = status === "maintenance" ? Number(count?.n ?? 0) : 0;
  await db.batch([
    db.prepare("UPDATE courts SET status = ? WHERE id = ?").bind(status, courtId),
    db.prepare(`UPDATE bookings SET affected_by_maintenance = ? WHERE ${upcoming}`).bind(status === "maintenance" ? 1 : 0, ...args),
    logStmt(db, admin.name, status === "maintenance" ? "Lapangan maintenance" : "Lapangan aktif", court.name, status === "maintenance" ? `${affected} booking terdampak` : ""),
  ]);
  return affected;
}

export async function createWalkIn(
  db: Sql,
  admin: User,
  input: { courtId: number; date: string; startHour: number; durationMin: number; rackets: number; name: string; phone: string; method: PaymentMethod },
): Promise<Booking> {
  const now = Date.now();
  await runCron(db, now, true);
  if (!HOURS.includes(input.startHour) || !(DURATIONS as readonly number[]).includes(input.durationMin)) fail(400, "Jam atau durasi tidak valid.");
  if (!fitsBeforeClose(input.startHour, input.durationMin)) fail(400, "Durasi melewati jam tutup.");
  if (diffDays(input.date, todayWIB(now)) < 0 || input.date > addDays(todayWIB(now), BOOKING_DAYS_AHEAD)) fail(400, "Tanggal tidak valid.");
  if (input.rackets < 0 || input.rackets > MAX_RACKETS) fail(400, `Maksimal ${MAX_RACKETS} raket.`);

  const { courts, rules, holidays } = await pricing(db);
  const court = activeCourt(courts, input.courtId);
  if (await slotsTaken(db, court.id, input.date, slotHours(input.startHour, input.durationMin)))
    fail(409, "Jam yang dipilih bentrok dengan booking atau blokir lain.");
  const q = quote(court, input.date, input.startHour, input.durationMin, input.rackets, rules, holidays, "cash");
  const b: Booking = {
    id: newId("b"),
    code: await nextCode(db, input.date, input.startHour, court.id),
    userId: null,
    customerName: input.name,
    customerEmail: "",
    customerPhone: input.phone,
    courtId: court.id,
    date: input.date,
    startHour: input.startHour,
    durationMin: input.durationMin as Booking["durationMin"],
    rackets: input.rackets,
    courtTotal: q.courtTotal,
    racketTotal: q.racketTotal,
    subtotal: q.subtotal,
    serviceFee: 0,
    total: q.subtotal,
    status: "paid",
    holdUntil: null,
    checkedInAt: null,
    createdAt: now,
    source: "walkin",
    method: input.method,
    rescheduled: false,
    affectedByMaintenance: false,
  };
  const p: Payment = { id: newId("p"), bookingId: b.id, orderId: orderId(), method: input.method, gross: b.total, gatewayFee: 0, net: b.total, status: "paid", createdAt: now, paidAt: now };
  try {
    await db.batch([
      db.prepare(BOOKING_INSERT).bind(...bookingValues(b)),
      ...slotInserts(db, b),
      db.prepare(PAYMENT_INSERT).bind(...paymentValues(p)),
      logStmt(db, admin.name, "Booking walk-in", b.code, `${input.name} · ${court.name} ${fmtRange(input.startHour, input.durationMin)}`, now),
    ]);
  } catch (e) {
    if (isUniqueViolation(e)) fail(409, "Jam yang dipilih bentrok dengan booking atau blokir lain.");
    throw e;
  }
  return b;
}

export async function updatePrices(db: Sql, admin: User, next: PriceRule[]) {
  const { rules } = await pricing(db);
  const stmts: Stmt[] = [];
  for (const r of next) {
    const cur = rules.find((x) => x.courtType === r.courtType && x.kind === r.kind);
    if (!cur || cur.pricePerHour === r.pricePerHour) continue;
    stmts.push(
      db.prepare("UPDATE price_rules SET price_per_hour = ? WHERE court_type = ? AND kind = ?").bind(r.pricePerHour, r.courtType, r.kind),
      logStmt(
        db,
        admin.name,
        "Ubah harga",
        `${r.courtType === "panoramic" ? "Panoramic" : "Outdoor"} jam ${r.kind === "peak" ? "sibuk" : "biasa"}`,
        `Rp${cur.pricePerHour.toLocaleString("id-ID")} → Rp${r.pricePerHour.toLocaleString("id-ID")}`,
      ),
    );
  }
  if (stmts.length) await db.batch(stmts);
}

export async function refundPayment(db: Sql, admin: User, paymentId: unknown, amount: number, reason: string) {
  if (typeof paymentId !== "string") fail(400, "Transaksi tidak valid.");
  const row = await db.prepare("SELECT * FROM payments WHERE id = ?").bind(paymentId as string).first();
  const p = row ? paymentFrom(row) : fail(404, "Transaksi tidak ditemukan.");
  if (p.status !== "paid" && p.status !== "partial_refund") fail(409, "Transaksi ini tidak bisa di-refund.");
  const done = await db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM refunds WHERE payment_id = ?").bind(p.id).first<{ s: number }>();
  const remaining = p.gross - Number(done?.s ?? 0);
  if (amount <= 0 || amount > remaining) fail(400, `Jumlah refund maksimal Rp${remaining.toLocaleString("id-ID")}.`);

  const outcome = await refundAtGateway(p.orderId, p.method, amount, reason);
  const full = amount >= remaining;
  const b = await getBooking(db, p.bookingId);
  const stmts: Stmt[] = [
    db
      .prepare("INSERT INTO refunds (id, payment_id, booking_id, amount, reason, processed_by, status, created_at) VALUES (?,?,?,?,?,?,?,?)")
      .bind(newId("r"), p.id, p.bookingId, amount, outcome === "manual" ? `${reason} (refund manual)` : reason, admin.name, "done", Date.now()),
    db.prepare("UPDATE payments SET status = ? WHERE id = ?").bind(full ? "refunded" : "partial_refund", p.id),
    logStmt(db, admin.name, full ? "Refund penuh" : "Refund sebagian", b.code, `Rp${amount.toLocaleString("id-ID")} · ${reason}`),
  ];
  if (full && (b.status === "paid" || b.status === "cancelled"))
    stmts.push(
      db.prepare("UPDATE bookings SET status = 'refunded' WHERE id = ?").bind(b.id),
      db.prepare("DELETE FROM booking_slots WHERE booking_id = ?").bind(b.id),
    );
  await db.batch(stmts);
}
