import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "volea-padel-club",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-19",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // Provisioned automatically on first deploy; schema applied by the Worker on first request.
      DB: bindings.d1({ name: "volea" }),
      // Review deployment: sandbox payments + OTP shown on screen. Set DEMO_MODE "0",
      // PAYMENT_MODE "midtrans" (+ MIDTRANS_SERVER_KEY secret) and MAIL_MODE "cloudflare" for launch.
      DEMO_MODE: bindings.text("1"),
      PAYMENT_MODE: bindings.text("simulator"),
      MAIL_MODE: bindings.text("console"),
    },
  }),
});
