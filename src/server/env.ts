// Server configuration. On Workers, call `bindWorkerEnv(env)` from the entry so
// vars/secrets/bindings are read from the Worker env; locally process.env is used.
import { bindD1 } from "./sql";

type EnvBag = Record<string, unknown>;
const g = globalThis as unknown as { __voleaEnv?: EnvBag };

export function bindWorkerEnv(env: EnvBag) {
  g.__voleaEnv = env;
  if (env.DB) bindD1(env.DB as Parameters<typeof bindD1>[0]);
}

function raw(name: string): unknown {
  return g.__voleaEnv?.[name] ?? process.env[name];
}

export function str(name: string, fallback = ""): string {
  const v = raw(name);
  return typeof v === "string" && v !== "" ? v : fallback;
}

export function binding<T>(name: string): T | undefined {
  return g.__voleaEnv?.[name] as T | undefined;
}

const isProd = () => process.env.NODE_ENV === "production";

export const config = {
  /** Sandbox helpers: webhook simulator, demo data reset, OTP shown on screen. Off unless explicitly enabled in production. */
  get demo() {
    return str("DEMO_MODE", isProd() ? "0" : "1") === "1";
  },
  /** "simulator" fakes Midtrans locally; "midtrans" calls the Core API. */
  get paymentMode(): "simulator" | "midtrans" {
    return str("PAYMENT_MODE", "simulator") === "midtrans" ? "midtrans" : "simulator";
  },
  get midtransServerKey() {
    // The simulator signs its own notifications with this key so the webhook path is identical.
    return str("MIDTRANS_SERVER_KEY", this.paymentMode === "simulator" ? "SB-local-simulator-key" : "");
  },
  get midtransProduction() {
    return str("MIDTRANS_IS_PRODUCTION") === "1";
  },
  /** "console" prints mail to the server log; "cloudflare" uses the EMAIL send_email binding. */
  get mailMode(): "console" | "cloudflare" {
    return str("MAIL_MODE", "console") === "cloudflare" ? "cloudflare" : "console";
  },
  get mailFrom() {
    return str("MAIL_FROM", "noreply@volea.test");
  },
  get secureCookies() {
    return isProd();
  },
};
