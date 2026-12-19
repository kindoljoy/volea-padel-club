"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, Copy, FlaskConical, ShieldCheck, Timer } from "lucide-react";
import { CompactHeader, DemoBar } from "@/components/site/site-header";
import { Field, Spinner, btn, inputCls } from "@/components/ui/primitives";
import { Qr } from "@/components/ui/qr";
import { toast } from "@/components/ui/toast";
import { HOLD_MINUTES, METHODS, customerServiceFee } from "@/lib/config";
import { fmtDateLong, fmtRange } from "@/lib/dates";
import { cx, rp } from "@/lib/format";
import { useCustomer, useDb, useMounted, useNow } from "@/lib/hooks";
import { cancelBooking, choosePaymentMethod, courtLabel, createHold, getSnapshot, latestPayment, refresh, simulateWebhook, updateProfile, type Result } from "@/lib/store";
import { isPeak } from "@/lib/pricing";
import type { Booking, PaymentMethod } from "@/lib/types";

// One hold request per checkout URL, even if the effect runs twice (StrictMode) or re-runs on refresh.
const holdRequests = new Map<string, Promise<Result<Booking>>>();

export function CheckoutView() {
  const db = useDb();
  const mounted = useMounted();
  const user = useCustomer(db);
  const now = useNow(1000);
  const router = useRouter();
  const params = useSearchParams();
  const bookingId = params.get("id");
  const [holdError, setHoldError] = useState<string | null>(null);

  // Step 1: arriving from the grid → require login, then lock the slot (hold).
  useEffect(() => {
    if (!db || !mounted || bookingId) return;
    const court = Number(params.get("court"));
    const date = params.get("date") ?? "";
    const hour = Number(params.get("hour"));
    const dur = Number(params.get("dur")) as 60 | 90 | 120;
    const rackets = Math.min(4, Math.max(0, Number(params.get("rackets") ?? 0)));
    if (!court || !date || !hour || ![60, 90, 120].includes(dur)) {
      router.replace("/#booking");
      return;
    }
    if (!user) {
      router.replace(`/masuk?next=${encodeURIComponent(`/checkout?${params}`)}`);
      return;
    }
    const key = params.toString();
    let req = holdRequests.get(key);
    if (!req) {
      req = createHold({ courtId: court, date, startHour: hour, durationMin: dur, rackets });
      holdRequests.set(key, req);
    }
    let live = true;
    req.then((r) => {
      if (!live) return;
      if (r.ok) router.replace(`/checkout?id=${r.data.id}`);
      else {
        holdRequests.delete(key);
        setHoldError(r.error);
      }
    });
    return () => {
      live = false;
    };
  }, [db, mounted, user, bookingId, params, router]);

  const booking = db && bookingId ? db.bookings.find((b) => b.id === bookingId) : undefined;

  // Webhook arrived (status paid) → e-ticket.
  useEffect(() => {
    if (booking?.status === "paid") router.replace(`/tiket/${booking.code}?baru=1`);
  }, [booking?.status, booking?.code, router]);

  if (holdError)
    return (
      <Shell>
        <Notice title="Slot tidak tersedia" body={holdError} />
      </Shell>
    );
  if (!db || !now || !mounted || !bookingId) return <Spinner label="Mengunci slot…" />;
  if (!booking) return <Shell><Notice title="Checkout tidak ditemukan" body="Tautan checkout ini tidak valid." /></Shell>;
  if (!user || booking.userId !== user.id) return <Shell><Notice title="Masuk dulu" body="Checkout ini milik akun lain atau kamu belum masuk." href="/masuk" cta="Masuk" /></Shell>;
  if (booking.status === "expired")
    return (
      <Shell>
        <Notice title="Waktu bayar habis" body={`Slot ditahan ${HOLD_MINUTES} menit dan sudah dilepas. Pilih jadwal lagi, slot mungkin masih kosong.`} />
      </Shell>
    );
  if (booking.status !== "hold") return <Spinner label="Membuka e-tiket…" />;

  return <CheckoutForm bookingId={booking.id} now={now} />;
}

function CheckoutForm({ bookingId, now }: { bookingId: string; now: number }) {
  const db = useDb()!;
  const user = useCustomer(db)!;
  const router = useRouter();
  const booking = db.bookings.find((b) => b.id === bookingId)!;
  const payment = latestPayment(db, booking.id);
  const pending = payment?.status === "pending" ? payment : undefined;
  const [method, setMethod] = useState<PaymentMethod>(booking.method ?? "qris");
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [checking, setChecking] = useState(false);
  // Create the gateway charge as soon as a method is selected (Midtrans Core API style).
  // Idempotent: the same method with a pending charge reuses it.
  useEffect(() => {
    choosePaymentMethod(booking.id, method).then((r) => {
      if (!r.ok) toast(r.error, "err");
    });
  }, [method, booking.id]);

  const left = Math.max(0, (booking.holdUntil ?? now) - now);
  const mm = Math.floor(left / 60_000);
  const ss = Math.floor((left % 60_000) / 1000);
  const info = METHODS.find((m) => m.id === method)!;
  const fee = customerServiceFee(method, booking.subtotal);
  const total = booking.subtotal + fee;
  const peak = isPeak(booking.date, booking.startHour, db.holidays);

  // Only re-reads the status from the server: a booking becomes paid solely via the gateway webhook.
  const checkStatus = async () => {
    setChecking(true);
    await refresh();
    setChecking(false);
    const snap = getSnapshot();
    const p = snap ? latestPayment(snap, booking.id) : undefined;
    if (p?.status === "paid") return;
    toast(p?.status === "failed" ? "Pembayaran gagal. Coba lagi atau pilih metode lain." : "Belum ada pembayaran masuk. Status berubah otomatis setelah kamu bayar.", p?.status === "failed" ? "err" : "info");
  };

  const release = async () => {
    const r = await cancelBooking(booking.id);
    if (!r.ok) return toast(r.error, "err");
    router.push("/#booking");
  };

  const simulate = async (outcome: "settlement" | "deny") => {
    if (!pending) return;
    const r = await simulateWebhook(pending.id, outcome);
    if (!r.ok) toast(r.error, "err");
  };

  const saveProfile = async (patch: { name?: string; phone?: string }) => {
    const r = await updateProfile(patch);
    if (!r.ok) toast(r.error, "err");
  };

  return (
    <Shell timer={`${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`} urgent={left < 120_000}>
      <main className="mx-auto flex max-w-[1240px] flex-wrap items-start gap-7 px-5 pb-20 pt-10 sm:px-8 sm:pt-12">
        <div className="flex min-w-0 flex-[999_1_600px] flex-col gap-6">
          <h1 className="display text-4xl leading-none tracking-tight sm:text-5xl">Selesaikan pembayaran</h1>

          <section aria-labelledby="pemesan" className="rounded-3xl bg-white p-6 sm:p-7">
            <h2 id="pemesan" className="mb-4.5 text-xl font-extrabold">
              1. Data pemesan
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nama lengkap" id="nm">
                <input id="nm" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name.trim() !== user.name && saveProfile({ name: name.trim() })} className={inputCls} autoComplete="name" />
              </Field>
              <Field label="Nomor WhatsApp" id="wa">
                <input id="wa" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={() => phone !== user.phone && saveProfile({ phone })} className={inputCls} autoComplete="tel" placeholder="+62…" />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Email untuk e-tiket & invoice" id="em" hint="Terisi otomatis dari akun.">
                  <input id="em" value={user.email} readOnly className={cx(inputCls, "bg-admin-bg")} />
                </Field>
              </div>
            </div>
          </section>

          <section aria-labelledby="metode" className="rounded-3xl bg-white p-6 sm:p-7">
            <h2 id="metode" className="mb-4.5 text-xl font-extrabold">
              2. Metode pembayaran
            </h2>
            <div role="radiogroup" aria-label="Metode pembayaran" className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
              {METHODS.map((m) => {
                const on = m.id === method;
                const f = customerServiceFee(m.id, booking.subtotal);
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setMethod(m.id)}
                    className={cx("min-h-16 cursor-pointer rounded-2xl border-2 px-4 py-3 text-left", on ? "border-navy bg-lime-soft" : "border-taken bg-white hover:border-line-2")}
                  >
                    <span className="block text-[15px] font-extrabold">{m.label}</span>
                    <span className="block text-[13px] text-ink-2">
                      {m.note} · {f ? `biaya ${rp(f)}` : "tanpa biaya"}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 rounded-[18px] border-[1.5px] border-dashed border-line-2 p-6">
              {!pending ? (
                payment?.status === "failed" ? (
                  <p className="font-semibold text-ink-2">Tagihan sebelumnya gagal. Buat tagihan baru untuk melanjutkan.</p>
                ) : (
                  <Spinner label="Membuat tagihan…" />
                )
              ) : info.kind === "qris" ? (
                <div className="flex flex-wrap items-center gap-7">
                  <Qr value={pending.qrString ?? pending.orderId} size={164} label={db.demo ? "Kode QRIS sandbox" : "Kode QRIS"} />
                  <div className="min-w-[220px] flex-1">
                    <div className="mb-2 text-lg font-extrabold">Scan QRIS dengan aplikasi apa saja</div>
                    <ol className="flex list-decimal flex-col gap-1 pl-5 text-ink-2">
                      <li>Buka m-banking atau e-wallet (GoPay, OVO, DANA, ShopeePay)</li>
                      <li>Pilih menu bayar / scan QR</li>
                      <li>
                        Pastikan nama merchant <strong className="text-navy">Volea Padel Club</strong>
                      </li>
                      <li>Status otomatis berubah setelah bayar</li>
                    </ol>
                  </div>
                </div>
              ) : info.kind === "va" ? (
                <div className="flex flex-col gap-3">
                  <div className="text-sm font-bold text-ink-2">Nomor virtual account {info.label.replace("VA ", "")}</div>
                  <div className="flex flex-wrap items-center gap-3.5">
                    <span className="text-[28px] font-black tracking-[2px] sm:text-[32px]">{pending.vaNumber?.replace(/(\d{4})(?=\d)/g, "$1 ")}</span>
                    <button
                      type="button"
                      className={btn.outline}
                      onClick={() => {
                        navigator.clipboard?.writeText(pending.vaNumber ?? "");
                        toast("Nomor VA disalin");
                      }}
                    >
                      <Copy size={16} aria-hidden="true" /> Salin nomor
                    </button>
                  </div>
                  <div className="text-ink-2">Transfer tepat {rp(total)}. VA kedaluwarsa bersama waktu tahan slot. Pembayaran terverifikasi otomatis dalam 1–2 menit.</div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="text-lg font-extrabold">Bayar langsung di aplikasi {info.label}</div>
                  <div className="text-ink-2">Setelah klik bayar, kamu diarahkan ke aplikasi {info.label} untuk konfirmasi dengan PIN.</div>
                  <button type="button" className={cx(btn.navy, "self-start")} onClick={() => toast(db.demo ? `Mode demo: tidak ada redirect ke ${info.label}. Pakai panel sandbox di bawah.` : `Buka aplikasi ${info.label} untuk menyelesaikan pembayaran.`, "info")}>
                    Buka {info.label}
                  </button>
                </div>
              )}
            </div>

            {pending && db.demo && (
              <div className="mt-5 rounded-2xl bg-[#FFF8E6] p-4 ring-1 ring-peak-line">
                <div className="mb-1 flex items-center gap-2 text-sm font-extrabold text-peak-ink">
                  <FlaskConical size={16} aria-hidden="true" /> Sandbox Midtrans (khusus demo)
                </div>
                <p className="mb-3 text-[13px] text-peak-ink">
                  Mensimulasikan webhook dari payment gateway. Booking hanya jadi lunas lewat webhook, tidak dari tombol &quot;Saya sudah bayar&quot;.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btn.navy} onClick={() => simulate("settlement")}>
                    <Check size={16} aria-hidden="true" /> Kirim webhook: bayar sukses
                  </button>
                  <button type="button" className={btn.quiet} onClick={() => simulate("deny")}>
                    Kirim webhook: gagal
                  </button>
                </div>
                <div className="mt-2 font-mono text-xs text-peak-ink">order_id {pending.orderId}</div>
              </div>
            )}
            {payment?.status === "failed" && (
              <p role="alert" className="mt-3 text-sm font-bold text-[#B42318]">
                Pembayaran terakhir gagal. Pilih metode lain atau coba lagi.
                <button type="button" className="ml-2 underline" onClick={() => choosePaymentMethod(booking.id, method).then((r) => !r.ok && toast(r.error, "err"))}>
                  Buat tagihan baru
                </button>
              </p>
            )}
          </section>
        </div>

        <aside className="flex flex-[1_1_360px] flex-col gap-4 lg:sticky lg:top-4">
          <div className="flex flex-col gap-4 rounded-3xl bg-navy p-7 text-cream">
            <div className="text-[13px] font-extrabold tracking-[2px] text-lime">RINGKASAN</div>
            <div>
              <div className="display text-[26px] leading-[1.05]">{courtLabel(db, booking.courtId)}</div>
              <div className="font-semibold text-mist">
                {fmtDateLong(booking.date)} · {fmtRange(booking.startHour, booking.durationMin)}
              </div>
            </div>
            <div className="flex flex-col gap-2 border-t border-navy-line pt-3.5 text-sm text-mist">
              <div className="flex justify-between gap-3">
                <span>
                  Lapangan {booking.durationMin} menit{peak ? " (jam sibuk)" : ""}
                </span>
                <span>{rp(booking.courtTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Sewa raket × {booking.rackets}</span>
                <span>{rp(booking.racketTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Biaya layanan {info.label}</span>
                <span>{fee ? rp(fee) : "Rp0"}</span>
              </div>
            </div>
            <div className="flex items-baseline justify-between border-t border-navy-line pt-3.5">
              <span className="font-bold">Total bayar</span>
              <span className="text-[34px] font-black text-lime">{rp(total)}</span>
            </div>
            <button type="button" onClick={checkStatus} disabled={checking || !pending} className={cx(btn.lime, "min-h-13.5 text-base")}>
              {checking ? "Mengecek status…" : info.kind === "qris" ? "Saya sudah bayar" : info.kind === "va" ? "Cek status pembayaran" : `Bayar dengan ${info.label}`}
            </button>
            <button type="button" onClick={release} className="p-1.5 text-center text-sm font-semibold text-mist underline">
              Ubah jadwal (lepas slot ini)
            </button>
          </div>
          <div className="flex gap-3 rounded-[20px] bg-white p-5 text-sm text-ink-2">
            <ShieldCheck size={24} className="flex-none text-court" aria-hidden="true" />
            <div>
              <strong className="text-navy">Pembayaran aman.</strong> Diproses oleh payment gateway berlisensi Bank Indonesia. QRIS tanpa biaya tambahan. Batal gratis hingga 24 jam sebelum main.
            </div>
          </div>
        </aside>
      </main>
    </Shell>
  );
}

function Shell({ children, timer, urgent }: { children: React.ReactNode; timer?: string; urgent?: boolean }) {
  return (
    <div className="min-h-dvh bg-cream">
      <DemoBar />
      <CompactHeader>
        <ol aria-label="Langkah checkout" className="hidden items-center gap-2 text-sm font-bold md:flex">
          <li className="flex items-center gap-2 text-mist-2">
            <span className="grid size-6.5 place-items-center rounded-full bg-navy-line">
              <Check size={14} aria-hidden="true" />
            </span>
            Pilih jadwal
          </li>
          <li aria-hidden="true" className="h-0.5 w-7 bg-navy-line" />
          <li aria-current="step" className="flex items-center gap-2 text-lime">
            <span className="grid size-6.5 place-items-center rounded-full bg-lime text-navy">2</span>Pembayaran
          </li>
          <li aria-hidden="true" className="h-0.5 w-7 bg-navy-line" />
          <li className="flex items-center gap-2 text-mist-2">
            <span className="grid size-6.5 place-items-center rounded-full border-2 border-navy-line">3</span>E-tiket
          </li>
        </ol>
        {timer ? (
          <div role="timer" aria-live="off" className={cx("flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold", urgent ? "bg-[#912018] text-white" : "bg-navy-2")}>
            <Timer size={18} className={urgent ? "" : "text-lime"} aria-hidden="true" />
            Slot ditahan {timer}
          </div>
        ) : (
          <span />
        )}
      </CompactHeader>
      {children}
    </div>
  );
}

function Notice({ title, body, href = "/#booking", cta = "Kembali ke jadwal" }: { title: string; body: string; href?: string; cta?: string }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-start gap-4 px-5 py-20">
      <h1 className="display text-4xl">{title}</h1>
      <p className="text-ink-2">{body}</p>
      <Link href={href} className={btn.navy}>
        {cta}
      </Link>
    </div>
  );
}
