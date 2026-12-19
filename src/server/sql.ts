// Database access with the same shape as Cloudflare D1, so every query in
// src/server runs unchanged on D1 (vinext / Workers) and on a local SQLite file (`next dev`).
import { openPlatformDb } from "@/server/platform";

export type Value = string | number | null;

export interface Stmt {
  bind(...values: Value[]): Stmt;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ meta: { changes: number } }>;
}

export interface Sql {
  prepare(query: string): Stmt;
  /** Runs statements atomically: all succeed or none are applied (D1 batch semantics). */
  batch(stmts: Stmt[]): Promise<unknown[]>;
}


const g = globalThis as unknown as { __voleaSql?: Promise<Sql> };

/** Opens the database for this runtime (see ./platform.ts and ./platform.workers.ts). */
export function sql(): Promise<Sql> {
  if (!g.__voleaSql)
    g.__voleaSql = openPlatformDb().catch((e) => {
      g.__voleaSql = undefined;
      throw e;
    });
  return g.__voleaSql;
}
export function isUniqueViolation(e: unknown): boolean {
  return e instanceof Error && /UNIQUE constraint failed/i.test(e.message);
}
