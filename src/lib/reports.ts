// Aggregate queries for the dashboard. In production these become SQL
// aggregates per period (keeps Workers CPU and D1 reads low).
import { HOURS } from "./config";
import { addDays, epochToWIBDate } from "./dates";
import { OCCUPYING } from "./store";
import { slotHours } from "./pricing";
import type { Db, Payment, PaymentMethod } from "./types";

export type Period = "today" | "7d" | "30d";
export const PERIODS: { id: Period; label: string; days: number }[] = [
  { id: "today", label: "Hari ini", days: 1 },
  { id: "7d", label: "7 hari", days: 7 },
  { id: "30d", label: "30 hari", days: 30 },
];

export interface Range {
  from: string;
  to: string;
  days: number;
}

export function rangeFor(p: Period, today: string): Range {
  const days = PERIODS.find((x) => x.id === p)!.days;
  return { from: addDays(today, -(days - 1)), to: today, days };
}

/** Previous comparable range: same weekday last week for "today", else the preceding window. */
export function previousRange(p: Period, today: string): Range {
  if (p === "today") {
    const d = addDays(today, -7);
    return { from: d, to: d, days: 1 };
  }
  const r = rangeFor(p, today);
  return { from: addDays(r.from, -r.days), to: addDays(r.from, -1), days: r.days };
}

const inRange = (date: string, r: Range) => date >= r.from && date <= r.to;
const COLLECTED: Payment["status"][] = ["paid", "refunded", "partial_refund"];

export function collectedPayments(db: Db, r: Range) {
  return db.payments.filter((p) => COLLECTED.includes(p.status) && p.paidAt !== null && inRange(epochToWIBDate(p.paidAt), r));
}

export function revenue(db: Db, r: Range) {
  const pays = collectedPayments(db, r);
  const gross = pays.reduce((s, p) => s + p.gross, 0);
  const fees = pays.reduce((s, p) => s + p.gatewayFee, 0);
  const refunds = db.refunds.filter((x) => inRange(epochToWIBDate(x.createdAt), r));
  const refundTotal = refunds.reduce((s, x) => s + x.amount, 0);
  return { gross, fees, refundTotal, refundCount: refunds.length, net: gross - fees - refundTotal, count: pays.length };
}

export function byMethod(db: Db, r: Range) {
  const m = new Map<PaymentMethod, { amount: number; count: number }>();
  for (const p of collectedPayments(db, r)) {
    const cur = m.get(p.method) ?? { amount: 0, count: 0 };
    cur.amount += p.gross;
    cur.count += 1;
    m.set(p.method, cur);
  }
  const total = [...m.values()].reduce((s, x) => s + x.amount, 0) || 1;
  return [...m.entries()].map(([method, v]) => ({ method, ...v, share: v.amount / total })).sort((a, b) => b.amount - a.amount);
}

/** Bookings by play date (confirmed ones: paid, checked in, no-show). */
export function playedBookings(db: Db, r: Range) {
  return db.bookings.filter((b) => inRange(b.date, r) && (b.status === "paid" || b.status === "checked_in" || b.status === "no_show"));
}

export function occupancy(db: Db, r: Range, courtId?: number) {
  const courts = db.courts.filter((c) => courtId === undefined || c.id === courtId);
  const capacity = courts.length * HOURS.length * r.days;
  let used = 0;
  for (const b of db.bookings) {
    if (!inRange(b.date, r) || !OCCUPYING.includes(b.status) || b.status === "hold") continue;
    if (courtId !== undefined && b.courtId !== courtId) continue;
    used += slotHours(b.startHour, b.durationMin).length;
  }
  return { used, capacity, pct: capacity ? used / capacity : 0 };
}

export function pendingHolds(db: Db) {
  const holds = db.bookings.filter((b) => b.status === "hold");
  return { count: holds.length, amount: holds.reduce((s, b) => s + b.total, 0), holds };
}

export function dailyRevenue(db: Db, today: string, days = 7) {
  return Array.from({ length: days }, (_, i) => {
    const d = addDays(today, i - (days - 1));
    return { date: d, gross: revenue(db, { from: d, to: d, days: 1 }).gross };
  });
}

export function pctDelta(cur: number, prev: number): number | null {
  if (!prev) return null;
  return (cur - prev) / prev;
}
