// All dates are handled in WIB (UTC+7, no DST) as "YYYY-MM-DD" strings.

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

const DOW_SHORT = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const DOW_LONG = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MON_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const MON_LONG = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function parts(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return { y, m, d };
}

/** Day of week (0 = Minggu) for a WIB date string. */
export function dow(date: string): number {
  const { y, m, d } = parts(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function todayWIB(now = Date.now()): string {
  return new Date(now + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

/** Current hour + minute in WIB as fractional hours (e.g. 19.5 = 19.30). */
export function nowHourWIB(now = Date.now()): number {
  const t = new Date(now + WIB_OFFSET_MS);
  return t.getUTCHours() + t.getUTCMinutes() / 60;
}

export function addDays(date: string, n: number): string {
  const { y, m, d } = parts(date);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function diffDays(a: string, b: string): number {
  const pa = parts(a), pb = parts(b);
  return Math.round((Date.UTC(pa.y, pa.m - 1, pa.d) - Date.UTC(pb.y, pb.m - 1, pb.d)) / 86_400_000);
}

/** Epoch ms of a WIB date + fractional hour. */
export function toEpoch(date: string, hour: number): number {
  const { y, m, d } = parts(date);
  return Date.UTC(y, m - 1, d) + hour * 3_600_000 - WIB_OFFSET_MS;
}

export function epochToWIBDate(ms: number): string {
  return todayWIB(ms);
}

/** "Sab, 20 Des" */
export function fmtDateShort(date: string): string {
  const { m, d } = parts(date);
  return `${DOW_SHORT[dow(date)]}, ${d} ${MON_SHORT[m - 1]}`;
}

/** "Sabtu, 20 Des 2026" */
export function fmtDateLong(date: string, withYear = true): string {
  const { y, m, d } = parts(date);
  return `${DOW_LONG[dow(date)]}, ${d} ${MON_SHORT[m - 1]}${withYear ? " " + y : ""}`;
}

/** "Sabtu, 20 Desember 2026" */
export function fmtDateFull(date: string): string {
  const { y, m, d } = parts(date);
  return `${DOW_LONG[dow(date)]}, ${d} ${MON_LONG[m - 1]} ${y}`;
}

export function dateParts(date: string) {
  const { y, m, d } = parts(date);
  return { dowShort: DOW_SHORT[dow(date)], dowLong: DOW_LONG[dow(date)], day: d, mon: MON_SHORT[m - 1], year: y };
}

/** 19 → "19.00", 20.5 → "20.30" */
export function fmtHour(h: number): string {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${String(hh).padStart(2, "0")}.${String(mm).padStart(2, "0")}`;
}

export function fmtRange(startHour: number, durationMin: number): string {
  return `${fmtHour(startHour)}–${fmtHour(startHour + durationMin / 60)}`;
}

/** "19 Des 19.42" */
export function fmtStamp(ms: number): string {
  const date = todayWIB(ms);
  const { m, d } = parts(date);
  return `${d} ${MON_SHORT[m - 1]} ${fmtHour(Math.floor(nowHourWIB(ms) * 60) / 60)}`;
}
