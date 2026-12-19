"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Field, Logo, btn, inputCls } from "@/components/ui/primitives";
import { cx } from "@/lib/format";
import { useAdmin, useDb } from "@/lib/hooks";
import { ADMIN_DEMO_ACCOUNTS } from "@/lib/demo-accounts";
import { adminLogin, adminVerify2fa } from "@/lib/store";
import { totpAt } from "@/server/crypto";

export default function AdminLoginPage() {
  const db = useDb();
  const admin = useAdmin(db);
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"cred" | "2fa">("cred");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (admin) router.replace(admin.role === "manager" ? "/admin" : "/admin/booking");
  }, [admin, router]);

  const demo = !!db?.demo;
  const acct = ADMIN_DEMO_ACCOUNTS.find((a) => a.email === email.trim().toLowerCase());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    if (step === "cred") {
      const r = await adminLogin(email.trim().toLowerCase(), password);
      setBusy(false);
      if (!r.ok) return setError(r.error);
      if (r.data.needs2fa) setStep("2fa");
      return;
    }
    const r = await adminVerify2fa(code.trim());
    setBusy(false);
    if (!r.ok) setError(r.error);
  };

  // Sandbox only: generate the current code from the demo account's TOTP secret.
  const fillDemoCode = async () => {
    if (acct?.totpSecret) setCode(await totpAt(acct.totpSecret, Math.floor(Date.now() / 30_000)));
  };

  const fill = (i: number) => {
    setEmail(ADMIN_DEMO_ACCOUNTS[i].email);
    setPassword(ADMIN_DEMO_ACCOUNTS[i].password);
    setStep("cred");
    setError(null);
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-navy px-5 py-12">
      <div className="w-full max-w-[420px]">
        <Link href="/" className="mb-8 inline-block text-cream">
          <Logo admin />
        </Link>
        <form onSubmit={submit} className="flex flex-col gap-4.5 rounded-3xl bg-white p-7" noValidate>
          <div>
            <h1 className="display text-3xl">{step === "cred" ? "Masuk admin" : "Verifikasi dua langkah"}</h1>
            <p className="mt-1 text-sm text-ink-2">{step === "cred" ? "Khusus staf dan manajer Volea." : "Masukkan 6 digit dari aplikasi authenticator kamu."}</p>
          </div>
          {step === "cred" ? (
            <>
              <Field label="Email" id="ae">
                <input id="ae" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Kata sandi" id="ap">
                <input id="ap" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
              </Field>
            </>
          ) : (
            <>
              <Field label="Kode authenticator" id="totp">
                <input id="totp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={cx(inputCls, "text-center text-2xl font-extrabold tracking-[8px]")} autoFocus />
              </Field>
              {demo && acct?.totpSecret && (
                <>
                  <p className="rounded-xl bg-lime-soft px-3.5 py-2.5 text-sm font-semibold">Mode demo: secret TOTP manajer ada di file demo-accounts. Tambahkan ke aplikasi authenticator atau isi otomatis.</p>
                  <button type="button" className="text-left text-sm font-bold text-court underline" onClick={fillDemoCode}>
                    Isi kode demo
                  </button>
                </>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="text-sm font-bold text-[#B42318]">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className={cx(btn.navy, "min-h-13")}>
            {busy ? "Memeriksa…" : step === "cred" ? "Masuk" : "Verifikasi"}
          </button>
          <p className="text-xs text-ink-2">Sesi admin berakhir otomatis setelah 8 jam.</p>
        </form>
        {demo && (
        <div className="mt-5 rounded-2xl bg-navy-2 p-4 text-sm text-mist">
          <div className="mb-2 font-extrabold text-lime">Akun demo</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn.ghostDark} onClick={() => fill(0)}>
              Isi sebagai Manajer
            </button>
            <button type="button" className={btn.ghostDark} onClick={() => fill(1)}>
              Isi sebagai Staf
            </button>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
