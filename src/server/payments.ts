// Midtrans Core API + webhook. PAYMENT_MODE=simulator fakes the gateway locally
// but still sends notifications through the same signed webhook handler.
import { gatewayFee, METHOD_LABEL } from "@/lib/config";
import { slotHours } from "@/lib/pricing";
import type { PaymentMethod } from "@/lib/types";
import { newId, randomDigits, safeEqual, sha512 } from "./crypto";
import { config } from "./env";
import { ApiError } from "./http";
import { bookingFrom, paymentFrom } from "./rows";
import { isUniqueViolation, type Sql } from "./sql";
import { HOLD_MINUTES } from "@/lib/config";

const base = () => (config.midtransProduction ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com");
const authHeader = () => "Basic " + btoa(`${config.midtransServerKey}:`);

export interface ChargeResult {
  vaNumber?: string;
  qrString?: string;
}

/** Creates the charge at the gateway. Throws ApiError(502) on gateway failure. */
export async function createCharge(orderId: string, method: PaymentMethod, gross: number, customer: { name: string; email: string; phone: string }): Promise<ChargeResult> {
  if (config.paymentMode === "simulator") {
    if (method === "va_bca") return { vaNumber: "8808" + randomDigits(10) };
    if (method === "va_mandiri") return { vaNumber: "8900" + randomDigits(10) };
    if (method === "qris") return { qrString: `SIMULATOR-QRIS|${orderId}|${gross}` };
    return {};
  }

  const common = {
    transaction_details: { order_id: orderId, gross_amount: gross },
    customer_details: { first_name: customer.name, email: customer.email, phone: customer.phone },
    custom_expiry: { expiry_duration: HOLD_MINUTES, unit: "minute" },
  };
  const body =
    method === "qris"
      ? { ...common, payment_type: "qris" }
      : method === "va_bca"
        ? { ...common, payment_type: "bank_transfer", bank_transfer: { bank: "bca" } }
        : method === "va_mandiri"
          ? { ...common, payment_type: "echannel", echannel: { bill_info1: "Booking", bill_info2: "Volea Padel" } }
          : method === "gopay"
            ? { ...common, payment_type: "gopay" }
            : null;
  if (!body) throw new ApiError(400, `${METHOD_LABEL[method]} belum tersedia. Pilih metode lain.`);

  const res = await fetch(`${base()}/v2/charge`, {
    method: "POST",
    headers: { Authorization: authHeader(), "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    status_code?: string;
    va_numbers?: { va_number: string }[];
    bill_key?: string;
    biller_code?: string;
    qr_string?: string;
  };
  if (!res.ok || !data.status_code?.startsWith("2")) throw new ApiError(502, "Gateway pembayaran sedang bermasalah. Coba lagi sebentar.");
  return {
    vaNumber: data.va_numbers?.[0]?.va_number ?? (data.bill_key ? `${data.biller_code ?? ""}${data.bill_key}` : undefined),
    qrString: data.qr_string,
  };
}

/** Refunds at the gateway when the method supports it; VA refunds are done manually. */
export async function refundAtGateway(orderId: string, method: PaymentMethod, amount: number, reason: string): Promise<"done" | "manual"> {
  if (config.paymentMode === "simulator" || method === "cash") return "done";
  if (method.startsWith("va_")) return "manual";
  const res = await fetch(`${base()}/v2/${encodeURIComponent(orderId)}/refund`, {
    method: "POST",
    headers: { Authorization: authHeader(), "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ refund_key: `${orderId}-${Date.now()}`, amount, reason }),
  });
  const data = (await res.json().catch(() => ({}))) as { status_code?: string };
  if (!res.ok || !data.status_code?.startsWith("2")) throw new ApiError(502, "Refund ke gateway gagal. Coba lagi atau proses manual.");
  return "done";
}

// ---------- webhook ----------

export interface Notification {
  order_id: string;
  status_code: string;
  gross_amount: string;
  signature_key: string;
  transaction_status: string;
  fraud_status?: string;
}

export async function signNotification(n: Omit<Notification, "signature_key">): Promise<string> {
  return sha512(n.order_id + n.status_code + n.gross_amount + config.midtransServerKey);
}

/**
 * Applies a Midtrans notification. Idempotent: repeated notifications for an
 * already-settled payment change nothing. This is the only code path that
 * marks a booking paid.
 */
export async function handleNotification(db: Sql, n: Notification): Promise<{ ok: true; note?: string }> {
  if (!n.order_id || !n.signature_key) throw new ApiError(400, "Notifikasi tidak lengkap.");
  if (!config.midtransServerKey || !safeEqual(await signNotification(n), n.signature_key)) throw new ApiError(401, "Signature tidak valid.");

  const pRow = await db.prepare("SELECT * FROM payments WHERE order_id = ?").bind(n.order_id).first();
  if (!pRow) throw new ApiError(404, "Transaksi tidak ditemukan.");
  const p = paymentFrom(pRow);
  if (Math.round(Number(n.gross_amount)) !== p.gross) throw new ApiError(400, "Nominal tidak cocok.");

  const st = n.transaction_status;
  const success = st === "settlement" || (st === "capture" && (n.fraud_status ?? "accept") === "accept");
  const failed = st === "deny" || st === "cancel" || st === "failure";
  const expired = st === "expire";
  const now = Date.now();

  if (!success) {
    if ((failed || expired) && p.status === "pending")
      await db.prepare("UPDATE payments SET status = ? WHERE id = ? AND status = 'pending'").bind(failed ? "failed" : "expired", p.id).run();
    return { ok: true };
  }

  if (p.status === "paid" || p.status === "refunded" || p.status === "partial_refund") return { ok: true, note: "already processed" };

  const b = bookingFrom((await db.prepare("SELECT * FROM bookings WHERE id = ?").bind(p.bookingId).first())!);
  const fee = gatewayFee(p.method, p.gross);
  const markPaid = db
    .prepare("UPDATE payments SET status = 'paid', paid_at = ?, gateway_fee = ?, net = ? WHERE id = ?")
    .bind(now, fee, p.gross - fee, p.id);

  if (b.status === "hold") {
    await db.batch([markPaid, db.prepare("UPDATE bookings SET status = 'paid', hold_until = NULL, method = ? WHERE id = ?").bind(p.method, b.id)]);
    return { ok: true };
  }

  if (b.status === "expired") {
    // Paid after the hold lapsed: take the slot back if it is still free, otherwise refund.
    try {
      await db.batch([
        markPaid,
        ...slotHours(b.startHour, b.durationMin).map((h) =>
          db.prepare("INSERT INTO booking_slots (court_id, date, hour, booking_id) VALUES (?,?,?,?)").bind(b.courtId, b.date, h, b.id),
        ),
        db.prepare("UPDATE bookings SET status = 'paid', hold_until = NULL, method = ? WHERE id = ?").bind(p.method, b.id),
      ]);
      return { ok: true };
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }

  // Booking can no longer be honoured (slot taken, or cancelled): record payment and refund it in full.
  const outcome = await refundAtGateway(p.orderId, p.method, p.gross, "Slot tidak lagi tersedia").catch(() => "manual" as const);
  await db.batch([
    markPaid,
    db.prepare("UPDATE payments SET status = 'refunded' WHERE id = ?").bind(p.id),
    db
      .prepare("INSERT INTO refunds (id, payment_id, booking_id, amount, reason, processed_by, status, created_at) VALUES (?,?,?,?,?,?,?,?)")
      .bind(newId("r"), p.id, b.id, p.gross, outcome === "manual" ? "Pembayaran terlambat, slot sudah terisi (refund manual)" : "Pembayaran terlambat, slot sudah terisi", "Sistem", "done", now),
    db
      .prepare("INSERT INTO audit_logs (id, user_name, action, object, detail, created_at) VALUES (?,?,?,?,?,?)")
      .bind(newId("a"), "Sistem", "Refund otomatis", b.code, "Pembayaran masuk setelah slot dilepas", now),
  ]);
  return { ok: true, note: "refunded" };
}
