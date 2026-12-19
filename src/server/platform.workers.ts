// Runtime for Cloudflare Workers (vinext build / `vite dev` in workerd).
// vite.config.ts aliases "@/server/platform" to this file; `next dev` uses ./platform.ts.
import { env } from "cloudflare:workers";
import type { Sql } from "./sql";

// Migration files, bundled as text. Applied on first use and recorded in the same
// table shape as `cf d1 migrations apply` / `wrangler d1 migrations apply`, so the
// CLI and the Worker agree on what has run.
const MIGRATIONS = import.meta.glob<string>("/migrations/*.sql", { query: "?raw", import: "default", eager: true });

export function platformEnv(): Record<string, unknown> {
  return env as unknown as Record<string, unknown>;
}

/** Splits a migration into statements (one per `;` at line end, comments dropped). */
function statements(sqlText: string): string[] {
  return sqlText
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function openPlatformDb(): Promise<Sql> {
  const db = (env as unknown as { DB?: Sql }).DB;
  if (!db) throw new Error("D1 binding DB is not configured (cloudflare.config.ts).");

  await db.prepare(
    "CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)",
  ).run();
  const applied = new Set((await db.prepare("SELECT name FROM d1_migrations").all<{ name: string }>()).results.map((r) => r.name));
  for (const [file, text] of Object.entries(MIGRATIONS).sort(([a], [b]) => a.localeCompare(b))) {
    const name = file.split("/").pop()!;
    if (applied.has(name)) continue;
    // One atomic batch: the schema and its bookkeeping row land together or not at all.
    await db.batch([...statements(text).map((s) => db.prepare(s)), db.prepare("INSERT INTO d1_migrations (name) VALUES (?)").bind(name)]);
  }
  return db;
}
