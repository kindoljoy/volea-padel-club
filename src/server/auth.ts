// Server-side sessions: random token in an HttpOnly cookie, SHA-256 of it in D1.
import { ADMIN_SESSION_HOURS } from "@/lib/config";
import type { User } from "@/lib/types";
import { randomToken, sha256 } from "./crypto";
import { cookie, fail, readCookie } from "./http";
import { userFrom } from "./rows";
import type { Sql } from "./sql";

export type SessionKind = "customer" | "admin" | "admin_2fa";

export const COOKIE: Record<SessionKind, string> = {
  customer: "volea_sid",
  admin: "volea_admin",
  admin_2fa: "volea_admin_2fa",
};

export const TTL_MS: Record<SessionKind, number> = {
  customer: 30 * 864e5,
  admin: ADMIN_SESSION_HOURS * 3_600_000,
  admin_2fa: 5 * 60_000,
};

/** Creates a session and returns the Set-Cookie header value. */
export async function createSession(db: Sql, userId: string, kind: SessionKind): Promise<string> {
  const token = randomToken();
  const now = Date.now();
  await db
    .prepare("INSERT INTO sessions (token_hash, user_id, kind, created_at, expires_at) VALUES (?,?,?,?,?)")
    .bind(await sha256(token), userId, kind, now, now + TTL_MS[kind])
    .run();
  return cookie(COOKIE[kind], token, Math.floor(TTL_MS[kind] / 1000));
}

export async function sessionUser(db: Sql, req: Request, kind: SessionKind): Promise<User | null> {
  const token = readCookie(req, COOKIE[kind]);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const row = await db
    .prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.kind = ? AND s.expires_at > ?`,
    )
    .bind(await sha256(token), kind, Date.now())
    .first();
  if (!row) return null;
  const u = userFrom(row);
  if (kind !== "customer" && u.role === "customer") return null;
  return u;
}

/** Deletes the session and returns a Set-Cookie header that clears it. */
export async function destroySession(db: Sql, req: Request, kind: SessionKind): Promise<string> {
  const token = readCookie(req, COOKIE[kind]);
  if (token) await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  return cookie(COOKIE[kind], "", 0);
}

export async function requireCustomer(db: Sql, req: Request): Promise<User> {
  return (await sessionUser(db, req, "customer")) ?? fail(401, "Silakan masuk dulu.");
}

export async function requireAdmin(db: Sql, req: Request, role?: "manager"): Promise<User> {
  const u = (await sessionUser(db, req, "admin")) ?? fail(401, "Sesi admin berakhir. Silakan masuk lagi.");
  if (role === "manager" && u.role !== "manager") fail(403, "Hanya manajer yang boleh melakukan ini.");
  return u;
}
