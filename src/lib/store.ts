"use client";
// Client store: a snapshot from GET /api/state (scoped by the server to the
// viewer's role), refreshed on an interval, on focus and after every action.
import { FREE_CANCEL_HOURS, GRID_REFRESH_MS } from "./config";
import { toEpoch } from "./dates";
import { fitsBeforeClose, slotHours } from "./pricing";
import type { Block, Booking, CourtStatus, Db, Payment, PaymentMethod, PriceRule, User } from "./types";

let state: Db | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

const emit = () => listeners.forEach((l) => l());

export function refresh(): Promise<void> {
  loading ??= fetch("/api/state", { cache: "no-store", credentials: "same-origin" })
    .then((r) => (r.ok ? (r.json() as Promise<Db>) : Promise.reject(new Error(String(r.status)))))
    .then((d: Db) => {
      state = d;
      emit();
    })
    .catch(() => {
      /* keep the last snapshot; the next tick retries */
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

export function getSnapshot(): Db | null {
  return state;
}

export function getServerSnapshot(): Db | null {
  return null;
}

const onFocus = () => {
  if (document.visibilityState === "visible") void refresh();
};

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    if (!state) void refresh();
    timer = setInterval(() => document.visibilityState === "visible" && void refresh(), GRID_REFRESH_MS);
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      if (timer) clearInterval(timer);
      timer = null;
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    }
  };
}

// ---------- API ----------

export type Result<T = void> = ({ ok: true } & (T extends void ? object : { data: T })) | { ok: false; error: string };

async function api<T = void>(path: string, body: unknown = {}, opts: { refresh?: boolean } = {}): Promise<Result<T>> {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, error: "Koneksi bermasalah. Cek internet kamu lalu coba lagi." };
  }
  const data = (await res.json().catch(() => null)) as { ok: boolean; data?: T; error?: string } | null;
  if (!data?.ok) return { ok: false, error: data?.error ?? "Terjadi kesalahan. Coba lagi." };
  if (opts.refresh !== false) await refresh();
  return { ok: true, data: data.data } as Result<T>;
}

// ---------- selectors (pure, on the snapshot) ----------

export const OCCUPYING: Booking["status"][] = ["hold", "paid", "checked_in", "no_show"];

export type SlotInfo = { kind: "booking"; booking: Booking } | { kind: "block"; block: Block } | { kind: "maintenance" };

/** court|hour → what occupies it. Same rule as UNIQUE(court_id, date, hour) on the server. */
export function slotMap(db: Db, date: string): Map<string, SlotInfo> {
  const m = new Map<string, SlotInfo>();
  for (const b of db.bookings) {
    if (b.date !== date || !OCCUPYING.includes(b.status)) continue;
    slotHours(b.startHour, b.durationMin).forEach((h) => m.set(`${b.courtId}|${h}`, { kind: "booking", booking: b }));
  }
  for (const bl of db.blocks) if (bl.date === date) m.set(`${bl.courtId}|${bl.hour}`, { kind: "block", block: bl });
  return m;
}

export function isRangeFree(db: Db, courtId: number, date: string, startHour: number, durationMin: number, ignoreBookingId?: string) {
  const court = db.courts.find((c) => c.id === courtId);
  if (!court || court.status !== "active") return false;
  if (!fitsBeforeClose(startHour, durationMin)) return false;
  const m = slotMap(db, date);
  return slotHours(startHour, durationMin).every((h) => {
    const s = m.get(`${courtId}|${h}`);
    return !s || (s.kind === "booking" && s.booking.id === ignoreBookingId);
  });
}

export function courtOf(db: Db, id: number) {
  return db.courts.find((c) => c.id === id)!;
}

export function courtLabel(db: Db, id: number) {
  const c = courtOf(db, id);
  return `${c.name} · ${c.type === "panoramic" ? "Panoramic" : "Outdoor"}`;
}

export function paymentsOf(db: Db, bookingId: string) {
  return db.payments.filter((p) => p.bookingId === bookingId).sort((a, b) => b.createdAt - a.createdAt);
}

export function latestPayment(db: Db, bookingId: string): Payment | undefined {
  return paymentsOf(db, bookingId)[0];
}

export function bookingStart(b: Booking) {
  return toEpoch(b.date, b.startHour);
}

export function canFreeCancel(b: Booking, now = Date.now()) {
  return bookingStart(b) - now >= FREE_CANCEL_HOURS * 3_600_000;
}

// ---------- customer ----------

export const requestOtp = (email: string, intent: "masuk" | "daftar") =>
  api<{ devCode?: string }>("auth/otp/request", { email, intent }, { refresh: false });

export const verifyOtp = (input: { email: string; code: string; intent: "masuk" | "daftar"; name?: string; phone?: string }) =>
  api<User>("auth/otp/verify", input);

export const logoutCustomer = () => api("auth/logout");

export const updateProfile = (patch: { name?: string; phone?: string }) => api("me", patch);

export const createHold = (input: { courtId: number; date: string; startHour: number; durationMin: 60 | 90 | 120; rackets: number }) =>
  api<Booking>("bookings", input);

export const choosePaymentMethod = (bookingId: string, method: PaymentMethod) => api<Payment>(`bookings/${bookingId}/pay`, { method });

export const cancelBooking = (bookingId: string) => api(`bookings/${bookingId}/cancel`);

export const rescheduleBooking = (bookingId: string, date: string, startHour: number, courtId: number) =>
  api(`bookings/${bookingId}/reschedule`, { date, startHour, courtId });

/** Sandbox only: sends a signed Midtrans-style notification through the real webhook handler. */
export const simulateWebhook = (paymentId: string, outcome: "settlement" | "deny") => api(`dev/payments/${paymentId}/simulate`, { outcome });

// ---------- admin ----------

export const adminLogin = (email: string, password: string) =>
  api<{ needs2fa: boolean }>("admin/auth/login", { email, password }, { refresh: false });
export const adminVerify2fa = (code: string) => api("admin/auth/2fa", { code });
export const logoutAdmin = () => api("admin/auth/logout");

export const checkIn = (bookingId: string) => api<Booking>(`admin/bookings/${bookingId}/checkin`);
export const checkInByCode = (code: string) => api<Booking>("admin/checkin", { code });
export const undoCheckIn = (bookingId: string) => api(`admin/bookings/${bookingId}/undo-checkin`);
export const adminRescheduleBooking = (bookingId: string, date: string, startHour: number, courtId: number) =>
  api(`admin/bookings/${bookingId}/reschedule`, { date, startHour, courtId });
export const remindPayment = (bookingId: string) => api(`admin/bookings/${bookingId}/remind`);
export const blockSlot = (courtId: number, date: string, hour: number, reason: string) => api("admin/blocks", { courtId, date, hour, reason });
export const unblockSlot = (blockId: string) => api(`admin/blocks/${blockId}/delete`);
export const setCourtStatus = (courtId: number, status: CourtStatus) => api<{ affected: number }>(`admin/courts/${courtId}/status`, { status });
export const createWalkIn = (input: {
  courtId: number;
  date: string;
  startHour: number;
  durationMin: 60 | 90 | 120;
  rackets: number;
  name: string;
  phone: string;
  method: PaymentMethod;
}) => api<Booking>("admin/bookings", input);
export const updatePrices = (rules: PriceRule[]) => api("admin/prices", { rules });
export const refundPayment = (paymentId: string, amount: number, reason: string) => api(`admin/payments/${paymentId}/refund`, { amount, reason });
export const resetDemoData = () => api("dev/reset");
