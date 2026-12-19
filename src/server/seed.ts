// Loads the deterministic demo data into the database (empty DB or demo reset).
import { ADMIN_DEMO_ACCOUNTS } from "@/lib/demo-accounts";
import { slotHours } from "@/lib/pricing";
import { hashPassword } from "./crypto";
import { seedDb } from "./demo-seed";
import { BOOKING_INSERT, PAYMENT_INSERT, bookingValues, paymentValues } from "./rows";
import type { Sql, Stmt } from "./sql";

const OCCUPYING = new Set(["hold", "paid", "checked_in", "no_show"]);

const TABLES = ["booking_slots", "refunds", "payments", "bookings", "blocks", "audit_logs", "sessions", "otp_codes", "holidays", "price_rules", "courts", "users"];

export async function seedDemo(db: Sql, now = Date.now()) {
  const data = seedDb(now);
  const s: Stmt[] = TABLES.map((t) => db.prepare(`DELETE FROM ${t}`));

  for (const u of data.users) {
    const demo = ADMIN_DEMO_ACCOUNTS.find((a) => a.email === u.email);
    s.push(
      db
        .prepare("INSERT INTO users (id, name, email, phone, role, password_hash, totp_secret, created_at) VALUES (?,?,?,?,?,?,?,?)")
        .bind(u.id, u.name, u.email, u.phone, u.role, demo ? await hashPassword(demo.password) : null, demo?.totpSecret ?? null, u.createdAt),
    );
  }
  for (const c of data.courts) s.push(db.prepare("INSERT INTO courts (id, name, type, status, sort) VALUES (?,?,?,?,?)").bind(c.id, c.name, c.type, c.status, c.order));
  for (const r of data.priceRules) s.push(db.prepare("INSERT INTO price_rules (court_type, kind, price_per_hour) VALUES (?,?,?)").bind(r.courtType, r.kind, r.pricePerHour));
  for (const h of data.holidays) s.push(db.prepare("INSERT INTO holidays (date, name) VALUES (?,?)").bind(h.date, h.name));
  for (const b of data.bookings) {
    s.push(db.prepare(BOOKING_INSERT).bind(...bookingValues(b)));
    if (OCCUPYING.has(b.status))
      for (const h of slotHours(b.startHour, b.durationMin))
        s.push(db.prepare("INSERT INTO booking_slots (court_id, date, hour, booking_id) VALUES (?,?,?,?)").bind(b.courtId, b.date, h, b.id));
  }
  for (const p of data.payments) s.push(db.prepare(PAYMENT_INSERT).bind(...paymentValues(p)));
  for (const r of data.refunds)
    s.push(
      db
        .prepare("INSERT INTO refunds (id, payment_id, booking_id, amount, reason, processed_by, status, created_at) VALUES (?,?,?,?,?,?,?,?)")
        .bind(r.id, r.paymentId, r.bookingId, r.amount, r.reason, r.processedBy, r.status, r.createdAt),
    );
  for (const bl of data.blocks) {
    s.push(db.prepare("INSERT INTO blocks (id, court_id, date, hour, reason, created_by, created_at) VALUES (?,?,?,?,?,?,?)").bind(bl.id, bl.courtId, bl.date, bl.hour, bl.reason, bl.createdBy, bl.createdAt));
    s.push(db.prepare("INSERT INTO booking_slots (court_id, date, hour, block_id) VALUES (?,?,?,?)").bind(bl.courtId, bl.date, bl.hour, bl.id));
  }
  for (const a of data.auditLogs)
    s.push(db.prepare("INSERT INTO audit_logs (id, user_name, action, object, detail, created_at) VALUES (?,?,?,?,?,?)").bind(a.id, a.userName, a.action, a.object, a.detail, a.createdAt));

  await db.batch(s);
}

/** Seeds once when the database has no courts yet. */
export async function seedIfEmpty(db: Sql) {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM courts").first<{ n: number }>();
  if (Number(row?.n ?? 0) === 0) await seedDemo(db);
}
