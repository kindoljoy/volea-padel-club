// Row (snake_case, D1) ⇄ app type (camelCase) mapping.
import type { AuditLog, Block, Booking, Court, Holiday, Payment, PriceRule, Refund, User } from "@/lib/types";
import type { Value } from "./sql";

type R = Record<string, unknown>;
const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export const userFrom = (r: R): User => ({
  id: String(r.id),
  name: String(r.name),
  email: String(r.email),
  phone: String(r.phone ?? ""),
  role: r.role as User["role"],
  createdAt: Number(r.created_at),
});

export const courtFrom = (r: R): Court => ({
  id: Number(r.id),
  name: String(r.name),
  type: r.type as Court["type"],
  status: r.status as Court["status"],
  order: Number(r.sort),
});

export const priceFrom = (r: R): PriceRule => ({
  courtType: r.court_type as PriceRule["courtType"],
  kind: r.kind as PriceRule["kind"],
  pricePerHour: Number(r.price_per_hour),
});

export const holidayFrom = (r: R): Holiday => ({ date: String(r.date), name: String(r.name) });

export const bookingFrom = (r: R): Booking => ({
  id: String(r.id),
  code: String(r.code),
  userId: (r.user_id as string | null) ?? null,
  customerName: String(r.customer_name),
  customerEmail: String(r.customer_email ?? ""),
  customerPhone: String(r.customer_phone ?? ""),
  courtId: Number(r.court_id),
  date: String(r.date),
  startHour: Number(r.start_hour),
  durationMin: Number(r.duration_min) as Booking["durationMin"],
  rackets: Number(r.rackets),
  courtTotal: Number(r.court_total),
  racketTotal: Number(r.racket_total),
  subtotal: Number(r.subtotal),
  serviceFee: Number(r.service_fee),
  total: Number(r.total),
  status: r.status as Booking["status"],
  holdUntil: n(r.hold_until),
  checkedInAt: n(r.checked_in_at),
  createdAt: Number(r.created_at),
  source: r.source as Booking["source"],
  method: (r.method as Booking["method"]) ?? null,
  rescheduled: Boolean(Number(r.rescheduled)),
  affectedByMaintenance: Boolean(Number(r.affected_by_maintenance)),
  ...(r.open_match_level ? { openMatch: { filled: Number(r.open_match_filled ?? 0), level: String(r.open_match_level) } } : {}),
});

export const paymentFrom = (r: R): Payment => ({
  id: String(r.id),
  bookingId: String(r.booking_id),
  orderId: String(r.order_id),
  method: r.method as Payment["method"],
  gross: Number(r.gross),
  gatewayFee: Number(r.gateway_fee),
  net: Number(r.net),
  status: r.status as Payment["status"],
  createdAt: Number(r.created_at),
  paidAt: n(r.paid_at),
  ...(r.va_number ? { vaNumber: String(r.va_number) } : {}),
  ...(r.qr_string ? { qrString: String(r.qr_string) } : {}),
});

export const refundFrom = (r: R): Refund => ({
  id: String(r.id),
  paymentId: String(r.payment_id),
  bookingId: String(r.booking_id),
  amount: Number(r.amount),
  reason: String(r.reason),
  processedBy: String(r.processed_by),
  status: "done",
  createdAt: Number(r.created_at),
});

export const blockFrom = (r: R): Block => ({
  id: String(r.id),
  courtId: Number(r.court_id),
  date: String(r.date),
  hour: Number(r.hour),
  reason: String(r.reason),
  createdBy: String(r.created_by),
  createdAt: Number(r.created_at),
});

export const auditFrom = (r: R): AuditLog => ({
  id: String(r.id),
  userName: String(r.user_name),
  action: String(r.action),
  object: String(r.object),
  detail: String(r.detail ?? ""),
  createdAt: Number(r.created_at),
});

// ---------- inserts ----------

export const BOOKING_INSERT = `INSERT INTO bookings (id, code, user_id, customer_name, customer_email, customer_phone, court_id, date, start_hour,
  duration_min, rackets, court_total, racket_total, subtotal, service_fee, total, status, hold_until, checked_in_at, created_at, source, method,
  rescheduled, affected_by_maintenance, open_match_filled, open_match_level) VALUES (${Array(26).fill("?").join(",")})`;

export const bookingValues = (b: Booking): Value[] => [
  b.id, b.code, b.userId, b.customerName, b.customerEmail, b.customerPhone, b.courtId, b.date, b.startHour,
  b.durationMin, b.rackets, b.courtTotal, b.racketTotal, b.subtotal, b.serviceFee, b.total, b.status, b.holdUntil, b.checkedInAt, b.createdAt,
  b.source, b.method, b.rescheduled ? 1 : 0, b.affectedByMaintenance ? 1 : 0, b.openMatch?.filled ?? null, b.openMatch?.level ?? null,
];

export const PAYMENT_INSERT = `INSERT INTO payments (id, booking_id, order_id, method, gross, gateway_fee, net, status, created_at, paid_at, va_number, qr_string)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`;

export const paymentValues = (p: Payment): Value[] => [
  p.id, p.bookingId, p.orderId, p.method, p.gross, p.gatewayFee, p.net, p.status, p.createdAt, p.paidAt, p.vaNumber ?? null, p.qrString ?? null,
];
