// Runtime for `next dev` / `next start` (Node): a local SQLite file in .data/.
// On Cloudflare (vinext), vite.config.ts swaps this module for ./platform.workers.ts.
import type { Sql, Stmt, Value } from "./sql";

/** Worker env (vars, secrets, bindings); none under Node, where process.env is used. */
export function platformEnv(): Record<string, unknown> | null {
  return null;
}

export async function openPlatformDb(): Promise<Sql> {
  return openLocal();
}

async function openLocal(): Promise<Sql> {
  const { DatabaseSync } = await import("node:sqlite");
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = path.join(process.cwd(), ".data");
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, "volea.sqlite"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;");

  // Apply migrations in order, tracked like `wrangler d1 migrations apply`.
  db.exec("CREATE TABLE IF NOT EXISTS d1_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)");
  const migDir = path.join(process.cwd(), "migrations");
  const applied = new Set((db.prepare("SELECT name FROM d1_migrations").all() as { name: string }[]).map((r) => r.name));
  for (const file of fs.readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort()) {
    if (applied.has(file)) continue;
    db.exec("BEGIN");
    try {
      db.exec(fs.readFileSync(path.join(migDir, file), "utf8"));
      db.prepare("INSERT INTO d1_migrations (name, applied_at) VALUES (?, ?)").run(file, Date.now());
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }

  class LocalStmt implements Stmt {
    constructor(
      readonly query: string,
      readonly values: Value[] = [],
    ) {}
    bind(...values: Value[]) {
      return new LocalStmt(this.query, values);
    }
    exec() {
      return db.prepare(this.query).run(...this.values);
    }
    async all<T>() {
      return { results: db.prepare(this.query).all(...this.values) as T[] };
    }
    async first<T>() {
      return (db.prepare(this.query).get(...this.values) as T | undefined) ?? null;
    }
    async run() {
      return { meta: { changes: Number(this.exec().changes) } };
    }
  }

  return {
    prepare: (q) => new LocalStmt(q),
    async batch(stmts) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const out = stmts.map((s) => (s as LocalStmt).exec());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

