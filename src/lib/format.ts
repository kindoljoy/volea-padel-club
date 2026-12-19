/** Rp1.234.567 */
export function rp(n: number): string {
  return "Rp" + Math.round(n).toLocaleString("id-ID");
}

/** Rp350rb */
export function rpShort(n: number): string {
  if (n >= 1_000_000) return "Rp" + (n / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 2 }) + " jt";
  return "Rp" + Math.round(n / 1000).toLocaleString("id-ID") + "rb";
}

/** Rp6,84 jt */
export function rpJt(n: number): string {
  if (Math.abs(n) < 1_000_000) return rp(n);
  return "Rp" + (n / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 2 }) + " jt";
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** "Raka Pratama" → "Raka P." */
export function shortName(name: string): string {
  const [first, second] = name.split(/\s+/);
  return second ? `${first} ${second[0]}.` : first;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return phone;
  const local = digits.startsWith("62") ? "0" + digits.slice(2) : digits;
  return `${local.slice(0, 4)}-•••-${local.slice(-4)}`;
}

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(" ");
}
