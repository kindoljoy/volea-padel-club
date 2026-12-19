// Loads the deterministic demo data into the database (empty DB or demo reset).
import { ADMIN_DEMO_ACCOUNTS } from "@/lib/demo-accounts";
import { slotHours } from "@/lib/pricing";
import { hashPassword } from "./crypto";
import { seedDb } from "./demo-seed";
import { BOOKING_INSERT, PAYMENT_INSERT, bookingValues, paymentValues } from "./rows";
import type { Sql, Stmt, Value } from "./sql";

const OCCUPYING = new Set(["hold", "paid", "checked_in", "no_show"]);

const TABLES = ["booking_slots", "refunds", "payments", "bookings", "blocks", "audit_logs", "sessions", "otp_codes", "holidays", "price_rules", "courts", "users"];

// D1 limits: 100 bound parameters per query, 100 KB per statement, 50 queries per
// request on the Free plan. So rows go in as multi-row INSERTs with inlined literals,
// chunked well below the statement size limit (~35 statements for the full demo set).
const MAX_STMT = 90_000;

function lit(v: Value): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new Error("Non-finite number in seed");
    return String(v);
  }
  return `'${String(v).replace(/'/g, "''")}'`;
}

class Inserts {
  private rows = new Map<string, string[]>();
  add(head: string, values: Value[]) {
    const list = this.rows.get(head) ?? [];
    list.push(`(${values.map(lit).join(",")})`);
    this.rows.set(head, list);
  }
  statements(db: Sql): Stmt[] {
    const out: Stmt[] = [];
    for (const [head, rows] of this.rows) {
      let cur: string[] = [];
      let size = head.length;
      const flush = () => {
        if (cur.length) out.push(db.prepare(`${head} VALUES ${cur.join(",")}`));
        cur = [];
        size = head.length;
      };
      for (const r of rows) {
        if (size + r.length + 1 > MAX_STMT) flush();
        cur.push(r);
        size += r.length + 1;
      }
      flush();
    }
    return out;
  }
}

const head = (insert: string) => insert.slice(0, insert.indexOf("VALUES")).replace(/\s+/g, " ").trim();

export async function seedDemo(db: Sql, now = Date.now()) {
  const data = seedDb(now);
  const ins = new Inserts();

  for (const u of data.users) {
    const demo = ADMIN_DEMO_ACCOUNTS.find((a) => a.email === u.email);
    ins.add("INSERT INTO users (id, name, email, phone, role, password_hash, totp_secret, created_at)", [
      u.id, u.name, u.email, u.phone, u.role, demo ? await hashPassword(demo.password) : null, demo?.totpSecret ?? null, u.createdAt,
    ]);
  }
  for (const c of data.courts) ins.add("INSERT INTO courts (id, name, type, status, sort)", [c.id, c.name, c.type, c.status, c.order]);
  for (const r of data.priceRules) ins.add("INSERT INTO price_rules (court_type, kind, price_per_hour)", [r.courtType, r.kind, r.pricePerHour]);
  for (const h of data.holidays) ins.add("INSERT INTO holidays (date, name)", [h.date, h.name]);
  for (const b of data.bookings) {
    ins.add(head(BOOKING_INSERT), bookingValues(b));
    if (OCCUPYING.has(b.status))
      for (const h of slotHours(b.startHour, b.durationMin)) ins.add("INSERT INTO booking_slots (court_id, date, hour, booking_id)", [b.courtId, b.date, h, b.id]);
  }
  for (const p of data.payments) ins.add(head(PAYMENT_INSERT), paymentValues(p));
  for (const r of data.refunds)
    ins.add("INSERT INTO refunds (id, payment_id, booking_id, amount, reason, processed_by, status, created_at)", [
      r.id, r.paymentId, r.bookingId, r.amount, r.reason, r.processedBy, r.status, r.createdAt,
    ]);
  for (const bl of data.blocks) {
    ins.add("INSERT INTO blocks (id, court_id, date, hour, reason, created_by, created_at)", [bl.id, bl.courtId, bl.date, bl.hour, bl.reason, bl.createdBy, bl.createdAt]);
    ins.add("INSERT INTO booking_slots (court_id, date, hour, block_id)", [bl.courtId, bl.date, bl.hour, bl.id]);
  }
  for (const a of data.auditLogs)
    ins.add("INSERT INTO audit_logs (id, user_name, action, object, detail, created_at)", [a.id, a.userName, a.action, a.object, a.detail, a.createdAt]);

  // Parents before children for foreign keys: Map keeps first-insertion order of each table.
  await db.batch([...TABLES.map((t) => db.prepare(`DELETE FROM ${t}`)), ...ins.statements(db)]);
}

/** Seeds once when the database has no courts yet. */
export async function seedIfEmpty(db: Sql) {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM courts").first<{ n: number }>();
  if (Number(row?.n ?? 0) === 0) await seedDemo(db);
}
