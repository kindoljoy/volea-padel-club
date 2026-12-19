// Database access with the same shape as Cloudflare D1, so every query in
// src/server runs unchanged on D1 in production and on a local SQLite file in dev.
//
//   production (Workers): call `bindD1(env.DB)` once from the Worker entry.
//   local (`next dev`):   node:sqlite file at .data/volea.sqlite, schema from /migrations.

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

// ---------- D1 ----------

interface D1Like {
  prepare(q: string): Stmt;
  batch(s: Stmt[]): Promise<unknown[]>;
}

const g = globalThis as unknown as { __voleaSql?: Promise<Sql> };

export function bindD1(db: D1Like) {
  g.__voleaSql = Promise.resolve(db as Sql);
}

// ---------- local SQLite (node:sqlite) ----------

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

export function sql(): Promise<Sql> {
  if (!g.__voleaSql) g.__voleaSql = openLocal();
  return g.__voleaSql;
}

export function isUniqueViolation(e: unknown): boolean {
  return e instanceof Error && /UNIQUE constraint failed/i.test(e.message);
}
