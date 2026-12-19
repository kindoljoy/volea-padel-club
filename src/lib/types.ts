// Mirrors the D1 tables in the PRD ("Model data"). Money = integer rupiah,
// dates = "YYYY-MM-DD" (WIB), timestamps = epoch ms.

export type Role = "customer" | "staff" | "manager";

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  createdAt: number;
}

export type CourtType = "panoramic" | "outdoor";
export type CourtStatus = "active" | "maintenance";

export interface Court {
  id: number;
  name: string;
  type: CourtType;
  status: CourtStatus;
  order: number;
}

export type PriceKind = "regular" | "peak";

export interface PriceRule {
  courtType: CourtType;
  kind: PriceKind;
  pricePerHour: number;
}

export interface Holiday {
  date: string;
  name: string;
}

export type BookingStatus =
  | "hold"
  | "paid"
  | "checked_in"
  | "expired"
  | "cancelled"
  | "refunded"
  | "no_show";

export type PaymentMethod = "qris" | "va_bca" | "va_mandiri" | "gopay" | "ovo" | "cash";

export interface Booking {
  id: string;
  code: string;
  userId: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  courtId: number;
  date: string;
  startHour: number;
  durationMin: 60 | 90 | 120;
  rackets: number;
  courtTotal: number;
  racketTotal: number;
  subtotal: number;
  serviceFee: number;
  total: number;
  status: BookingStatus;
  holdUntil: number | null;
  checkedInAt: number | null;
  createdAt: number;
  source: "online" | "walkin";
  method: PaymentMethod | null;
  rescheduled: boolean;
  /** Set when the court was switched to maintenance after this booking was paid. */
  affectedByMaintenance: boolean;
  openMatch?: { filled: number; level: string };
}

export type PaymentStatus = "pending" | "paid" | "failed" | "expired" | "refunded" | "partial_refund";

export interface Payment {
  id: string;
  bookingId: string;
  orderId: string;
  method: PaymentMethod;
  gross: number;
  gatewayFee: number;
  net: number;
  status: PaymentStatus;
  createdAt: number;
  paidAt: number | null;
  vaNumber?: string;
  /** QRIS payload from the gateway (Midtrans `qr_string`). */
  qrString?: string;
}

export interface Refund {
  id: string;
  paymentId: string;
  bookingId: string;
  amount: number;
  reason: string;
  processedBy: string;
  status: "done";
  createdAt: number;
}

export interface Block {
  id: string;
  courtId: number;
  date: string;
  hour: number;
  reason: string;
  createdBy: string;
  createdAt: number;
}

export interface AuditLog {
  id: string;
  userName: string;
  action: string;
  object: string;
  detail: string;
  createdAt: number;
}

/** What GET /api/state returns. Scope decides how much data is included. */
export interface Db {
  scope: "public" | "customer" | "admin";
  /** Server clock at snapshot time (epoch ms). */
  serverNow: number;
  customer: User | null;
  admin: User | null;
  /** True when sandbox helpers (webhook simulator, demo reset) are enabled. */
  demo: boolean;
  users: User[];
  courts: Court[];
  priceRules: PriceRule[];
  holidays: Holiday[];
  bookings: Booking[];
  payments: Payment[];
  refunds: Refund[];
  blocks: Block[];
  auditLogs: AuditLog[];
}
