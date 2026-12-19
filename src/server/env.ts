// Server configuration: vars/secrets/bindings come from the Worker env on Cloudflare
// (see ./platform.workers.ts) and from process.env under Node (`next dev`).
import { platformEnv } from "@/server/platform";

function raw(name: string): unknown {
  const v = platformEnv()?.[name];
  if (v !== undefined) return v;
  return typeof process !== "undefined" ? process.env?.[name] : undefined;
}

export function str(name: string, fallback = ""): string {
  const v = raw(name);
  return typeof v === "string" && v !== "" ? v : fallback;
}

export function binding<T>(name: string): T | undefined {
  return platformEnv()?.[name] as T | undefined;
}

const isProd = () => {
  try {
    // Statically replaced by Next and Vite at build time.
    return process.env.NODE_ENV === "production";
  } catch {
    return true;
  }
};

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
