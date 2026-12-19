// Deterministic dummy data: ~30 days of history + 7 days ahead, so the grid,
// dashboard KPIs and payment report are all computed from the same records.
import { LAST_START_HOUR, OPEN_HOUR, gatewayFee } from "@/lib/config";
import { addDays, todayWIB, toEpoch } from "@/lib/dates";
import { quote, isPeak, slotHours } from "@/lib/pricing";
import type { Block, Booking, Court, Db, Holiday, Payment, PaymentMethod, PriceRule, Refund, User } from "@/lib/types";
import { DEMO_CUSTOMER_EMAIL } from "@/lib/demo-accounts";


function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Sinta", "Bima", "Dewi", "Arif", "Yoga", "Nadia", "Kevin", "Galih", "Putri", "Fajar", "Laras", "Rizky", "Ayu", "Dimas", "Citra", "Hendra", "Maya", "Andre", "Tasya", "Reza", "Intan", "Bagas", "Salsa", "Teguh"];
const LAST = ["Wulandari", "Saputra", "Kartika", "Nugroho", "Tanjung", "Rahma", "Lim", "Mahendra", "Ayuningtyas", "Hidayat", "Setiawan", "Pohan", "Siregar", "Halim", "Gunawan", "Prasetyo"];

export const COURTS: Court[] = [
  { id: 1, name: "Court 1", type: "panoramic", status: "active", order: 1 },
  { id: 2, name: "Court 2", type: "panoramic", status: "active", order: 2 },
  { id: 3, name: "Court 3", type: "outdoor", status: "active", order: 3 },
  { id: 4, name: "Court 4", type: "outdoor", status: "active", order: 4 },
];

export const PRICE_RULES: PriceRule[] = [
  { courtType: "panoramic", kind: "regular", pricePerHour: 350_000 },
  { courtType: "panoramic", kind: "peak", pricePerHour: 450_000 },
  { courtType: "outdoor", kind: "regular", pricePerHour: 250_000 },
  { courtType: "outdoor", kind: "peak", pricePerHour: 350_000 },
];

export const HOLIDAYS: Holiday[] = [
  { date: "2026-12-25", name: "Hari Raya Natal" },
  { date: "2027-01-01", name: "Tahun Baru Masehi" },
];

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

export function makeCode(date: string, hour: number, courtId: number, rand: () => number, taken: Set<string>): string {
  for (;;) {
    const c = `VLA-${date.slice(8, 10)}${String(hour).padStart(2, "0")}${String(courtId).padStart(2, "0")}${LETTERS[Math.floor(rand() * LETTERS.length)]}`;
    if (!taken.has(c)) {
      taken.add(c);
      return c;
    }
  }
}

export function makeOrderId(rand: () => number): string {
  return "TRX-" + Math.floor(rand() * 0xffffff).toString(16).toUpperCase().padStart(6, "0");
}

function pickMethod(r: number): PaymentMethod {
  if (r < 0.46) return "qris";
  if (r < 0.67) return "va_bca";
  if (r < 0.81) return "gopay";
  if (r < 0.92) return "va_mandiri";
  return "ovo";
}

export type SeedData = Pick<Db, "users" | "courts" | "priceRules" | "holidays" | "bookings" | "payments" | "refunds" | "blocks" | "auditLogs">;

export function seedDb(now = Date.now()): SeedData {
  const today = todayWIB(now);
  const rand = rng(Number(today.replace(/-/g, "")));
  const users: User[] = [
    { id: "u_mgr", name: "Dina Anggraini", email: "manager@volea.test", phone: "+6281100001111", role: "manager", createdAt: now - 90 * 864e5 },
    { id: "u_staff", name: "Bayu Wicaksono", email: "staff@volea.test", phone: "+6281100002222", role: "staff", createdAt: now - 80 * 864e5 },
    { id: "u_raka", name: "Raka Pratama", email: DEMO_CUSTOMER_EMAIL, phone: "+6281200000000", role: "customer", createdAt: now - 60 * 864e5 },
  ];
  for (let i = 0; i < 26; i++) {
    const name = `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]}`;
    users.push({
      id: `u_c${i}`,
      name,
      email: name.toLowerCase().replace(/\s+/g, ".") + "@contoh.id",
      phone: "+628" + String(1200000000 + Math.floor(rand() * 899999999)).slice(0, 10),
      role: "customer",
      createdAt: now - Math.floor(rand() * 60) * 864e5,
    });
  }
  const customers = users.filter((u) => u.role === "customer" && u.id !== "u_raka");

  const bookings: Booking[] = [];
  const payments: Payment[] = [];
  const refunds: Refund[] = [];
  const blocks: Block[] = [];
  const codes = new Set<string>();
  const used = new Set<string>(); // date|court|hour
  const key = (d: string, c: number, h: number) => `${d}|${c}|${h}`;
  let bid = 0;
  let pid = 0;

  const free = (d: string, c: number, start: number, dur: number) =>
    slotHours(start, dur).every((h) => h <= LAST_START_HOUR && !used.has(key(d, c, h)));

  function add(
    date: string,
    court: Court,
    startHour: number,
    durationMin: 60 | 90 | 120,
    user: User | null,
    opts: { rackets?: number; method?: PaymentMethod; walkin?: boolean; forceStatus?: Booking["status"]; openMatch?: Booking["openMatch"]; name?: string } = {},
  ): Booking {
    slotHours(startHour, durationMin).forEach((h) => used.add(key(date, court.id, h)));
    const start = toEpoch(date, startHour);
    const end = start + durationMin * 60_000;
    const rackets = opts.rackets ?? (rand() < 0.45 ? Math.floor(rand() * 4) + 1 : 0);
    const method: PaymentMethod = opts.walkin ? "cash" : (opts.method ?? pickMethod(rand()));
    const q = quote(court, date, startHour, durationMin, rackets, PRICE_RULES, HOLIDAYS, method);
    const naturalCreated = start - Math.floor(rand() * 5 * 864e5) - 3_600_000;
    // Booking yang dibuat "di masa depan" disebar ke beberapa hari terakhir, bukan menumpuk di hari ini.
    const createdAt = naturalCreated <= now - 5 * 60_000 ? naturalCreated : now - 5 * 60_000 - Math.floor(rand() * 4 * 864e5);

    let status: Booking["status"];
    if (opts.forceStatus) status = opts.forceStatus;
    else if (end <= now) {
      const r = rand();
      status = r < 0.9 ? "checked_in" : r < 0.94 ? "no_show" : "refunded";
    } else if (start <= now) status = "checked_in";
    else {
      const r = rand();
      if (date === today && r < 0.08) status = "hold";
      else if (r < 0.04) status = "refunded";
      else status = "paid";
    }

    const b: Booking = {
      id: `b_${++bid}`,
      code: makeCode(date, startHour, court.id, rand, codes),
      userId: user?.id ?? null,
      customerName: opts.name ?? user?.name ?? "Walk-in",
      customerEmail: user?.email ?? "",
      customerPhone: user?.phone ?? "",
      courtId: court.id,
      date,
      startHour,
      durationMin,
      rackets,
      courtTotal: q.courtTotal,
      racketTotal: q.racketTotal,
      subtotal: q.subtotal,
      serviceFee: q.serviceFee,
      total: q.total,
      status,
      holdUntil: status === "hold" ? now + (2 + Math.floor(rand() * 7)) * 60_000 : null,
      checkedInAt: status === "checked_in" ? start - Math.floor(rand() * 15) * 60_000 : null,
      createdAt: status === "hold" ? now - 3 * 60_000 : createdAt,
      source: opts.walkin ? "walkin" : "online",
      method,
      rescheduled: false,
      affectedByMaintenance: false,
      openMatch: opts.openMatch,
    };
    bookings.push(b);

    // payments
    const payCreated = b.createdAt + 60_000;
    if (!opts.walkin && rand() < 0.06 && status !== "hold") {
      const m2 = pickMethod(rand());
      payments.push({ id: `p_${++pid}`, bookingId: b.id, orderId: makeOrderId(rand), method: m2, gross: b.total, gatewayFee: 0, net: 0, status: "failed", createdAt: payCreated - 120_000, paidAt: null });
    }
    const fee = gatewayFee(method, b.total);
    const p: Payment = {
      id: `p_${++pid}`,
      bookingId: b.id,
      orderId: makeOrderId(rand),
      method,
      gross: b.total,
      gatewayFee: status === "hold" ? 0 : fee,
      net: status === "hold" ? 0 : b.total - fee,
      status: status === "hold" ? "pending" : status === "refunded" ? "refunded" : "paid",
      createdAt: status === "hold" ? b.createdAt + 30_000 : payCreated,
      paidAt: status === "hold" ? null : payCreated + 90_000,
      vaNumber: method.startsWith("va_") ? "8808" + String(Math.floor(rand() * 1e10)).padStart(10, "0") : undefined,
    };
    payments.push(p);
    if (status === "refunded") {
      refunds.push({
        id: `r_${refunds.length + 1}`,
        paymentId: p.id,
        bookingId: b.id,
        amount: b.total,
        reason: "Dibatalkan pelanggan > 24 jam sebelum main",
        processedBy: "Sistem",
        status: "done",
        createdAt: Math.min(now - 60_000, payCreated + Math.floor(rand() * 2 * 864e5)),
      });
    }
    return b;
  }

  // Fixed blocks and the demo customer's bookings first, so they never collide.
  [7, 8].forEach((h) => {
    used.add(key(today, 4, h));
    blocks.push({ id: `bl_${blocks.length + 1}`, courtId: 4, date: today, hour: h, reason: "Perbaikan lampu", createdBy: "Dina Anggraini", createdAt: now - 864e5 });
  });
  const raka = users.find((u) => u.id === "u_raka")!;
  add(today, COURTS[1], 19, 60, raka, { rackets: 2, method: "qris", forceStatus: toEpoch(today, 19) <= now ? "checked_in" : "paid" });
  add(addDays(today, 5), COURTS[2], 8, 90, raka, { method: "gopay", forceStatus: "paid" });
  add(addDays(today, -7), COURTS[0], 18, 90, raka, { method: "va_bca", forceStatus: "checked_in" });
  add(addDays(today, -14), COURTS[3], 7, 60, raka, { method: "qris", forceStatus: "checked_in" });
  add(addDays(today, -21), COURTS[2], 20, 60, raka, { method: "qris", forceStatus: "checked_in" });
  add(addDays(today, -19), COURTS[1], 10, 60, raka, { method: "qris", forceStatus: "refunded" });

  // Open matches (display only in v1)
  const levels = ["Pemula", "Menengah", "Mahir"];
  [[0, 3, 19, 90, 3], [1, 1, 8, 90, 2], [2, 2, 20, 120, 1], [4, 3, 18, 90, 2]].forEach(([d, c, h, dur, filled], i) => {
    const date = addDays(today, d);
    if (toEpoch(date, h) > now && free(date, c, h, dur)) {
      add(date, COURTS[c - 1], h, dur as 90 | 120, null, { forceStatus: "paid", method: "qris", name: "Open match", openMatch: { filled, level: levels[i % 3] } });
    }
  });

  for (let d = -30; d <= 6; d++) {
    const date = addDays(today, d);
    const factor = d > 0 ? Math.max(0.22, 1 - d * 0.13) : 1;
    for (const court of COURTS) {
      let h = OPEN_HOUR;
      while (h <= LAST_START_HOUR) {
        const p = (isPeak(date, h, HOLIDAYS) ? 0.62 : 0.3) * factor * (court.type === "panoramic" ? 1.1 : 0.9);
        if (used.has(key(date, court.id, h)) || rand() >= p) {
          h++;
          continue;
        }
        const r = rand();
        const opts: (60 | 90 | 120)[] = r < 0.5 ? [60] : r < 0.8 ? [90, 60] : [120, 90, 60];
        const dur = opts.find((x) => free(date, court.id, h, x));
        if (!dur) {
          h++;
          continue;
        }
        const walkin = d <= 0 && rand() < 0.1;
        add(date, court, h, dur, walkin ? null : customers[Math.floor(rand() * customers.length)], { walkin });
        h += Math.ceil(dur / 60);
      }
    }
  }

  return {
    users,
    courts: COURTS.map((c) => ({ ...c })),
    priceRules: PRICE_RULES.map((r) => ({ ...r })),
    holidays: HOLIDAYS,
    bookings,
    payments,
    refunds,
    blocks,
    auditLogs: [
      { id: "a_1", userName: "Dina Anggraini", action: "Blokir slot", object: `Court 4 · ${today} 07.00–09.00`, detail: "Perbaikan lampu", createdAt: now - 864e5 },
      { id: "a_2", userName: "Dina Anggraini", action: "Ubah harga", object: "Panoramic jam sibuk", detail: "Rp425.000 → Rp450.000", createdAt: now - 10 * 864e5 },
    ],
  };
}
