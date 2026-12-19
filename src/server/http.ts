// Small HTTP helpers shared by the API router.
import { config } from "./env";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const fail = (status: number, message: string): never => {
  throw new ApiError(status, message);
};

export function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

/**
 * Parses a JSON body for a state-changing request. Requires a JSON content type
 * and a same-origin `Origin` header (CSRF defence on top of SameSite cookies).
 */
export async function readBody(req: Request, opts: { allowCrossOrigin?: boolean } = {}): Promise<Record<string, unknown>> {
  if (!opts.allowCrossOrigin) {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== new URL(req.url).host) fail(403, "Permintaan ditolak.");
  }
  const type = req.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) {
    if (!opts.allowCrossOrigin) fail(415, "Format permintaan harus JSON.");
  }
  const text = await req.text();
  if (text.length > 64_000) fail(413, "Permintaan terlalu besar.");
  if (!text) return {};
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? v : fail(400, "Format permintaan tidak valid.");
  } catch {
    return fail(400, "Format permintaan tidak valid.");
  }
}

// ---------- validators ----------

export function s(v: unknown, field: string, max = 200): string {
  if (typeof v !== "string") fail(400, `${field} wajib diisi.`);
  const t = (v as string).trim();
  if (t.length > max) fail(400, `${field} terlalu panjang.`);
  return t;
}

export function int(v: unknown, field: string, min: number, max: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < min || n > max) fail(400, `${field} tidak valid.`);
  return n;
}

export function oneOf<T extends string>(v: unknown, field: string, values: readonly T[]): T {
  if (!values.includes(v as T)) fail(400, `${field} tidak valid.`);
  return v as T;
}

export function date(v: unknown, field = "Tanggal"): string {
  const t = s(v, field, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || Number.isNaN(Date.parse(t))) fail(400, `${field} tidak valid.`);
  return t;
}

export function email(v: unknown): string {
  const t = s(v, "Email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) fail(400, "Format email tidak valid.");
  return t;
}

// ---------- cookies ----------

export function cookie(name: string, value: string, maxAgeSec: number): string {
  const parts = [`${name}=${value}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${maxAgeSec}`];
  if (config.secureCookies) parts.push("Secure");
  return parts.join("; ");
}

export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}
