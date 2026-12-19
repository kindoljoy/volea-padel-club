"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Field, btn, inputCls } from "@/components/ui/primitives";
import { cx } from "@/lib/format";
import { useCustomer, useDb } from "@/lib/hooks";
import { requestOtp, verifyOtp } from "@/lib/store";
import { DEMO_CUSTOMER_EMAIL } from "@/lib/demo-accounts";

const RESEND_SEC = 60;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginForm() {
  const db = useDb();
  const user = useCustomer(db);
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [tab, setTab] = useState<"masuk" | "daftar">("masuk");
  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [resendIn, setResendIn] = useState(RESEND_SEC);
  const [busy, setBusy] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (user && step === "email") router.replace(next);
  }, [user, step, next, router]);

  useEffect(() => {
    if (step !== "otp") return;
    otpRefs.current[0]?.focus();
    const t = setInterval(() => setResendIn((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [step]);

  const send = async () => {
    setBusy(true);
    const r = await requestOtp(email.trim().toLowerCase(), tab);
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return false;
    }
    setDevCode(r.data.devCode ?? null);
    setResendIn(RESEND_SEC);
    return true;
  };

  const sendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const em = email.trim().toLowerCase();
    if (!EMAIL_RE.test(em)) return setError("Masukkan alamat email yang valid.");
    if (tab === "daftar") {
      if (name.trim().length < 2) return setError("Isi nama lengkap.");
      if (!/^\+?\d{9,15}$/.test(normalizePhone(phone))) return setError("Isi nomor WhatsApp yang valid.");
    }
    if (!(await send())) return;
    setOtp(["", "", "", "", "", ""]);
    setStep("otp");
  };

  const verify = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    const code = otp.join("");
    if (code.length < 6) return setError("Masukkan 6 digit kode.");
    setBusy(true);
    const r = await verifyOtp({ email: email.trim().toLowerCase(), code, intent: tab, name: name.trim(), phone: normalizePhone(phone) });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.replace(next);
  };

  const setDigit = (i: number, v: string) => {
    const digits = v.replace(/\D/g, "");
    if (digits.length > 1) {
      const all = digits.slice(0, 6).split("");
      setOtp((o) => o.map((_, k) => all[k] ?? ""));
      otpRefs.current[Math.min(5, all.length)]?.focus();
      return;
    }
    setOtp((o) => o.map((x, k) => (k === i ? digits : x)));
    if (digits && i < 5) otpRefs.current[i + 1]?.focus();
  };

  const seg = (on: boolean) => cx("min-h-11 cursor-pointer rounded-full text-[15px] font-extrabold", on ? "bg-navy text-lime" : "text-navy");

  return (
    <div className="flex w-full max-w-[420px] flex-col gap-6">
      <div role="group" aria-label="Pilih masuk atau daftar" className="grid grid-cols-2 rounded-full bg-[#E7EBF0] p-1.5">
        {(["masuk", "daftar"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            className={seg(tab === t)}
            onClick={() => {
              setTab(t);
              setStep("email");
              setError(null);
            }}
          >
            {t === "masuk" ? "Masuk" : "Daftar"}
          </button>
        ))}
      </div>

      {step === "email" ? (
        <form onSubmit={sendOtp} className="flex flex-col gap-4.5" noValidate>
          <div>
            <h2 className="display mb-1.5 text-[34px]">{tab === "masuk" ? "Selamat datang lagi" : "Buat akun baru"}</h2>
            <p className="text-ink-2">{tab === "masuk" ? "Masuk dengan email, tanpa kata sandi. Kami kirim kode 6 digit." : "Daftar sekali, booking lebih cepat selamanya."}</p>
          </div>
          {tab === "daftar" && (
            <Field label="Nama lengkap" id="nama">
              <input id="nama" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Raka Pratama" className={cx(inputCls, "min-h-13")} />
            </Field>
          )}
          <Field label="Email" id="email">
            <input id="email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@email.com" className={cx(inputCls, "min-h-13")} />
          </Field>
          {tab === "daftar" && (
            <Field label="Nomor WhatsApp (opsional)" id="hp" hint="Untuk dihubungi admin jika ada perubahan jadwal.">
              <div className="flex gap-2">
                <span className="flex min-h-13 items-center rounded-xl border-[1.5px] border-line-2 bg-white px-3.5 font-bold">+62</span>
                <input id="hp" type="tel" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="812 0000 0000" className={cx(inputCls, "min-h-13 min-w-0 flex-1")} />
              </div>
            </Field>
          )}
          {error && (
            <p role="alert" className="text-sm font-bold text-[#B42318]">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className={cx(btn.navy, "min-h-13.5 text-base")}>
            {busy ? "Mengirim kode…" : "Kirim kode ke email"}
          </button>
          {tab === "masuk" && (
            <button type="button" onClick={() => setEmail(DEMO_CUSTOMER_EMAIL)} className="text-left text-sm font-bold text-court underline">
              Isi akun demo ({DEMO_CUSTOMER_EMAIL})
            </button>
          )}
        </form>
      ) : (
        <form onSubmit={verify} className="flex flex-col gap-4.5">
          <div>
            <h2 className="display mb-1.5 text-[34px]">Masukkan kode</h2>
            <p className="text-ink-2">
              Kode 6 digit dikirim ke <strong className="text-navy">{email.trim()}</strong>. Berlaku 5 menit.
            </p>
          </div>
          {devCode && (
            <p className="rounded-xl bg-lime-soft px-3.5 py-2.5 text-sm font-semibold">
              Mode demo: email tidak benar-benar dikirim. Kode kamu <strong>{devCode}</strong>.
            </p>
          )}
          <div role="group" aria-label="Kode OTP 6 digit" className="grid grid-cols-6 gap-2">
            {otp.map((d, i) => (
              <input
                key={i}
                ref={(el) => {
                  otpRefs.current[i] = el;
                }}
                aria-label={`Digit ${i + 1}`}
                inputMode="numeric"
                autoComplete={i === 0 ? "one-time-code" : "off"}
                maxLength={6}
                value={d}
                onChange={(e) => setDigit(i, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Backspace" && !d && i > 0) otpRefs.current[i - 1]?.focus();
                }}
                className={cx("min-h-15 rounded-xl border-[1.5px] bg-white text-center text-2xl font-extrabold", d ? "border-navy" : "border-line-2")}
              />
            ))}
          </div>
          {error && (
            <p role="alert" className="text-sm font-bold text-[#B42318]">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className={cx(btn.navy, "min-h-13.5 text-base")}>
            {busy ? "Memverifikasi…" : "Verifikasi & masuk"}
          </button>
          <div className="flex justify-between text-sm">
            <button
              type="button"
              onClick={() => {
                setStep("email");
                setError(null);
              }}
              className="py-2.5 font-bold text-court"
            >
              ← Ganti email
            </button>
            {resendIn > 0 ? (
              <span className="py-2.5 text-ink-2">Kirim ulang dalam 0:{String(resendIn).padStart(2, "0")}</span>
            ) : (
              <button type="button" disabled={busy} onClick={() => void send()} className="py-2.5 font-bold text-court">
                Kirim ulang kode
              </button>
            )}
          </div>
        </form>
      )}

      <p className="text-[13px] text-ink-2">
        Dengan melanjutkan, kamu menyetujui <a href="#" className="text-court underline">Syarat Layanan</a> dan{" "}
        <a href="#" className="text-court underline">Kebijakan Privasi</a> Volea.
      </p>
    </div>
  );
}

function safeNext(n: string | null): string {
  return n && n.startsWith("/") && !n.startsWith("//") ? n : "/";
}

function normalizePhone(p: string): string {
  const d = p.replace(/\D/g, "").replace(/^0/, "").replace(/^62/, "");
  return d ? "+62" + d : "";
}
