import { HOURS, LAST_START_HOUR, PEAK_WEEKDAY_FROM, RACKET_PRICE } from "./config";
import { dow } from "./dates";
import type { Court, CourtType, Holiday, PaymentMethod, PriceRule } from "./types";
import { customerServiceFee } from "./config";

export function isHoliday(date: string, holidays: Holiday[]): Holiday | undefined {
  return holidays.find((h) => h.date === date);
}

/** Jam sibuk: Senin–Jumat mulai 17.00; sepanjang hari Sabtu, Minggu, libur nasional. */
export function isPeak(date: string, hour: number, holidays: Holiday[]): boolean {
  const d = dow(date);
  if (d === 0 || d === 6) return true;
  if (isHoliday(date, holidays)) return true;
  return hour >= PEAK_WEEKDAY_FROM;
}

export function hourlyRate(type: CourtType, peak: boolean, rules: PriceRule[]): number {
  const r = rules.find((x) => x.courtType === type && x.kind === (peak ? "peak" : "regular"));
  return r?.pricePerHour ?? 0;
}

/** Hours (slot rows) a booking occupies: 90 min from 19.00 uses 19 and 20. */
export function slotHours(startHour: number, durationMin: number): number[] {
  const n = Math.ceil(durationMin / 60);
  return Array.from({ length: n }, (_, i) => startHour + i);
}

/** Court price, charged per hour segment so 16.00–17.30 mixes regular and peak. */
export function courtPrice(
  court: Court,
  date: string,
  startHour: number,
  durationMin: number,
  rules: PriceRule[],
  holidays: Holiday[],
): { total: number; anyPeak: boolean } {
  let remaining = durationMin;
  let total = 0;
  let anyPeak = false;
  let h = startHour;
  while (remaining > 0) {
    const mins = Math.min(60, remaining);
    const peak = isPeak(date, h, holidays);
    anyPeak ||= peak;
    total += (hourlyRate(court.type, peak, rules) * mins) / 60;
    remaining -= mins;
    h += 1;
  }
  return { total: Math.round(total), anyPeak };
}

export interface Quote {
  courtTotal: number;
  racketTotal: number;
  subtotal: number;
  serviceFee: number;
  total: number;
  anyPeak: boolean;
}

export function quote(
  court: Court,
  date: string,
  startHour: number,
  durationMin: number,
  rackets: number,
  rules: PriceRule[],
  holidays: Holiday[],
  method: PaymentMethod | null = null,
): Quote {
  const { total: courtTotal, anyPeak } = courtPrice(court, date, startHour, durationMin, rules, holidays);
  const racketTotal = rackets * RACKET_PRICE;
  const subtotal = courtTotal + racketTotal;
  const serviceFee = method ? customerServiceFee(method, subtotal) : 0;
  return { courtTotal, racketTotal, subtotal, serviceFee, total: subtotal + serviceFee, anyPeak };
}

export function fitsBeforeClose(startHour: number, durationMin: number): boolean {
  return slotHours(startHour, durationMin).every((h) => h <= LAST_START_HOUR && HOURS.includes(h));
}
