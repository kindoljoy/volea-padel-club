// Demo accounts for the sandbox build (seeded by src/server/demo-seed.ts).
// These are test values only: never reuse them for a real deployment.

export const ADMIN_DEMO_ACCOUNTS = [
  // totpSecret is base32; any authenticator app (or the "isi kode demo" button) generates the 6-digit code.
  { email: "manager@volea.test", password: "volea-demo", role: "manager" as const, totpSecret: "JBSWY3DPEHPK3PXPVOLEA234" },
  { email: "staff@volea.test", password: "volea-demo", role: "staff" as const, totpSecret: null },
];

export const DEMO_CUSTOMER_EMAIL = "raka@contoh.id";
