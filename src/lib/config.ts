// Business rules from the PRD ("Aturan bisnis"). Change here, not in components.
import type { PaymentMethod } from "./types";

export const OPEN_HOUR = 7;
export const LAST_START_HOUR = 22; // slot terakhir mulai 22.00
export const CLOSE_HOUR = 23;
export const HOURS = Array.from({ length: LAST_START_HOUR - OPEN_HOUR + 1 }, (_, i) => OPEN_HOUR + i);

export const BOOKING_DAYS_AHEAD = 7;
export const DURATIONS = [60, 90, 120] as const;
export const RACKET_PRICE = 35_000;
export const MAX_RACKETS = 4;
export const HOLD_MINUTES = 10;
export const PEAK_WEEKDAY_FROM = 17;
export const FREE_CANCEL_HOURS = 24;
export const CHECKIN_GRACE_MIN = 15; // lewat 15 menit setelah mulai → tidak hadir
export const GRID_REFRESH_MS = 15_000;
export const ADMIN_SESSION_HOURS = 8;

/**
 * Open question #1 in the PRD: VA / e-wallet fee charged to customer or absorbed.
 * QRIS is always Rp0 to the customer (Bank Indonesia rule) regardless of this flag.
 */
export const CHARGE_NON_QRIS_FEE_TO_CUSTOMER = true;

export interface MethodInfo {
  id: PaymentMethod;
  label: string;
  note: string;
  kind: "qris" | "va" | "ewallet" | "cash";
}

export const METHODS: MethodInfo[] = [
  { id: "qris", label: "QRIS", note: "Semua e-wallet & m-banking", kind: "qris" },
  { id: "va_bca", label: "VA BCA", note: "Virtual account", kind: "va" },
  { id: "va_mandiri", label: "VA Mandiri", note: "Virtual account", kind: "va" },
  { id: "gopay", label: "GoPay", note: "Langsung di aplikasi", kind: "ewallet" },
  { id: "ovo", label: "OVO", note: "Langsung di aplikasi", kind: "ewallet" },
];

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  qris: "QRIS",
  va_bca: "VA BCA",
  va_mandiri: "VA Mandiri",
  gopay: "GoPay",
  ovo: "OVO",
  cash: "Tunai (kasir)",
};

/** Midtrans fee the club pays per successful transaction (sandbox numbers). */
export function gatewayFee(method: PaymentMethod, gross: number): number {
  switch (method) {
    case "qris":
      return Math.round(gross * 0.007);
    case "va_bca":
    case "va_mandiri":
      return 4_000;
    case "gopay":
    case "ovo":
      return Math.round(gross * 0.015);
    case "cash":
      return 0;
  }
}

/** Fee shown to the customer at checkout. */
export function customerServiceFee(method: PaymentMethod, subtotal: number): number {
  if (method === "qris" || method === "cash") return 0;
  if (!CHARGE_NON_QRIS_FEE_TO_CUSTOMER) return 0;
  return gatewayFee(method, subtotal);
}

export const CLUB = {
  name: "Volea Padel Club",
  address: "Jl. Contoh Kemang Raya No. 8, Jakarta Selatan",
  whatsapp: "6281200004444",
  whatsappLabel: "+62 812-0000-4444",
  instagram: "@voleapadel.jkt",
};

export const WA_LINK = (text: string) =>
  `https://wa.me/${CLUB.whatsapp}?text=${encodeURIComponent(text)}`;
