// Minimal types for Node's built-in SQLite (Node 22.5+); @types/node 20 lacks them.
declare module "node:sqlite" {
  type V = string | number | bigint | null | Uint8Array;
  interface StatementSync {
    run(...values: V[]): { changes: number | bigint; lastInsertRowid: number | bigint };
    all(...values: V[]): unknown[];
    get(...values: V[]): unknown;
  }
  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}
