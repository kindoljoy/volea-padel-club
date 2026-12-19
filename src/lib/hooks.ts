"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { getServerSnapshot, getSnapshot, subscribe } from "./store";
import type { Db, User } from "./types";

/** The server snapshot (GET /api/state), or null until the first load. */
export function useDb(): Db | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Current time, refreshed every `ms`; null on the server. */
export function useNow(ms = 1000): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Signed-in customer (session cookie), or null. */
export function useCustomer(db: Db | null): User | null {
  return db?.customer ?? null;
}

/** Signed-in staff/manager (admin session cookie, 8 h), or null. */
export function useAdmin(db: Db | null): User | null {
  return db?.admin ?? null;
}

/** True once mounted on the client. */
export function useMounted() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}
