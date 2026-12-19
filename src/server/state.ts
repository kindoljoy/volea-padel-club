// GET /api/state — the snapshot the client renders from, scoped by who is asking:
//   public:   courts, prices, holidays, occupied slots for the bookable window (no personal data)
//   customer: public + the customer's own bookings, payments and refunds
//   admin:    everything
import { BOOKING_DAYS_AHEAD } from "@/lib/config";
import { addDays, todayWIB } from "@/lib/dates";
import type { Booking, Db, User } from "@/lib/types";
import { config } from "./env";
import { auditFrom, blockFrom, bookingFrom, courtFrom, holidayFrom, paymentFrom, priceFrom, refundFrom, userFrom } from "./rows";
import type { Sql } from "./sql";

const OCCUPYING = "('hold','paid','checked_in','no_show')";

/** Only what the public grid needs to show a slot as taken. */
function publicBooking(b: Booking): Booking {
  return {
    ...b,
    code: "",
    userId: null,
    customerName: b.openMatch ? "Open match" : "",
    customerEmail: "",
    customerPhone: "",
    rackets: 0,
    courtTotal: 0,
    racketTotal: 0,
    subtotal: 0,
    serviceFee: 0,
    total: 0,
    holdUntil: null,
    checkedInAt: null,
    createdAt: 0,
    method: null,
    rescheduled: false,
    affectedByMaintenance: false,
  };
}

export async function loadState(db: Sql, customer: User | null, admin: User | null): Promise<Db> {
  const now = Date.now();
  const today = todayWIB(now);
  const [courts, rules, holidays] = await Promise.all([
    db.prepare("SELECT * FROM courts ORDER BY sort").all(),
    db.prepare("SELECT * FROM price_rules").all(),
    db.prepare("SELECT * FROM holidays").all(),
  ]);
  const base = {
    serverNow: now,
    customer,
    admin,
    demo: config.demo,
    courts: courts.results.map(courtFrom),
    priceRules: rules.results.map(priceFrom),
    holidays: holidays.results.map(holidayFrom),
  };

  if (admin) {
    const [users, bookings, payments, refunds, blocks, logs] = await Promise.all([
      db.prepare("SELECT * FROM users ORDER BY created_at").all(),
      db.prepare("SELECT * FROM bookings ORDER BY date, start_hour").all(),
      db.prepare("SELECT * FROM payments ORDER BY created_at").all(),
      db.prepare("SELECT * FROM refunds ORDER BY created_at").all(),
      db.prepare("SELECT * FROM blocks ORDER BY date, hour").all(),
      db.prepare("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 500").all(),
    ]);
    return {
      ...base,
      scope: "admin",
      users: users.results.map(userFrom),
      bookings: bookings.results.map(bookingFrom),
      payments: payments.results.map(paymentFrom),
      refunds: refunds.results.map(refundFrom),
      blocks: blocks.results.map(blockFrom),
      auditLogs: logs.results.map(auditFrom),
    };
  }

  const until = addDays(today, BOOKING_DAYS_AHEAD);
  const [occupied, blocks] = await Promise.all([
    db.prepare(`SELECT * FROM bookings WHERE date BETWEEN ? AND ? AND status IN ${OCCUPYING}`).bind(today, until).all(),
    db.prepare("SELECT * FROM blocks WHERE date BETWEEN ? AND ?").bind(today, until).all(),
  ]);
  let bookings = occupied.results.map(bookingFrom).map(publicBooking);
  let payments: Db["payments"] = [];
  let refunds: Db["refunds"] = [];

  if (customer) {
    const [own, ownPay, ownRef] = await Promise.all([
      db.prepare("SELECT * FROM bookings WHERE user_id = ? ORDER BY date, start_hour").bind(customer.id).all(),
      db.prepare("SELECT p.* FROM payments p JOIN bookings b ON b.id = p.booking_id WHERE b.user_id = ? ORDER BY p.created_at").bind(customer.id).all(),
      db.prepare("SELECT r.* FROM refunds r JOIN bookings b ON b.id = r.booking_id WHERE b.user_id = ?").bind(customer.id).all(),
    ]);
    const mine = own.results.map(bookingFrom);
    const ids = new Set(mine.map((b) => b.id));
    bookings = [...bookings.filter((b) => !ids.has(b.id)), ...mine];
    payments = ownPay.results.map(paymentFrom);
    refunds = ownRef.results.map(refundFrom);
  }

  return {
    ...base,
    scope: customer ? "customer" : "public",
    users: customer ? [customer] : [],
    bookings,
    payments,
    refunds,
    blocks: blocks.results.map((r) => ({ ...blockFrom(r), createdBy: "" })),
    auditLogs: [],
  };
}
