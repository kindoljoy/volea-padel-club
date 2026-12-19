"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CalendarDays, Lock, Wrench } from "lucide-react";
import { DURATIONS, GRID_REFRESH_MS, HOURS, MAX_RACKETS, RACKET_PRICE, BOOKING_DAYS_AHEAD } from "@/lib/config";
import { addDays, dateParts, fmtDateLong, fmtHour, fmtRange, todayWIB, toEpoch } from "@/lib/dates";
import { cx, rp } from "@/lib/format";
import { useDb, useNow } from "@/lib/hooks";
import { isRangeFree, slotMap } from "@/lib/store";
import { hourlyRate, isHoliday, isPeak, quote, slotHours } from "@/lib/pricing";
import { Spinner } from "@/components/ui/primitives";

type Sel = { courtId: number; hour: number } | null;

export function BookingSection() {
  const db = useDb();
  const now = useNow(GRID_REFRESH_MS); // re-reads availability every 15 s
  const router = useRouter();
  const [dayIdx, setDayIdx] = useState(0);
  const [sel, setSel] = useState<Sel>(null);
  const [dur, setDur] = useState<60 | 90 | 120>(60);
  const [rackets, setRackets] = useState(0);

  const today = now ? todayWIB(now) : null;
  const days = useMemo(() => (today ? Array.from({ length: BOOKING_DAYS_AHEAD }, (_, i) => addDays(today, i)) : []), [today]);
  const date = days[dayIdx];
  const map = useMemo(() => (db && date ? slotMap(db, date) : null), [db, date]);

  if (!db || !now || !date || !map) return <Spinner label="Memuat jadwal…" />;

  const courts = [...db.courts].sort((a, b) => a.order - b.order);
  const holiday = isHoliday(date, db.holidays);
  const selCourt = sel ? courts.find((c) => c.id === sel.courtId)! : null;
  const conflict = sel ? !isRangeFree(db, sel.courtId, date, sel.hour, dur) : false;
  const q = sel && selCourt ? quote(selCourt, date, sel.hour, dur, rackets, db.priceRules, db.holidays) : null;
  const inSel = (courtId: number, h: number) => !!sel && sel.courtId === courtId && slotHours(sel.hour, dur).includes(h);

  const pickDay = (i: number) => {
    setDayIdx(i);
    setSel(null);
  };

  const goCheckout = () => {
    if (!sel || conflict) return;
    const params = new URLSearchParams({ court: String(sel.courtId), date, hour: String(sel.hour), dur: String(dur), rackets: String(rackets) });
    router.push(`/checkout?${params}`);
  };

  return (
    <section id="booking" className="mx-auto max-w-[1240px] scroll-mt-4 px-5 py-16 sm:px-8 sm:py-22">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="mb-1.5 text-[13px] font-extrabold uppercase tracking-[2px] text-court">Jadwal real-time</p>
          <h2 className="display text-4xl leading-none tracking-tight sm:text-[52px]">Pilih jam mainmu</h2>
        </div>
        <Legend />
      </div>

      <div role="group" aria-label="Pilih tanggal" className="mb-6 flex gap-2.5 overflow-x-auto pb-1.5">
        {days.map((d, i) => {
          const p = dateParts(d);
          const on = i === dayIdx;
          return (
            <button
              key={d}
              type="button"
              onClick={() => pickDay(i)}
              aria-pressed={on}
              className={cx(
                "min-h-21 min-w-18 shrink-0 cursor-pointer rounded-2xl border-[1.5px]",
                on ? "border-navy bg-navy text-lime" : "border-line-2 bg-white text-navy hover:border-navy",
              )}
            >
              <span className="block text-[13px] font-semibold opacity-80">{i === 0 ? "Hari ini" : p.dowShort}</span>
              <span className="block text-2xl font-black">{p.day}</span>
              <span className="block text-xs font-semibold opacity-80">{p.mon}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <div className="min-w-0 flex-[999_1_640px] overflow-x-auto rounded-3xl bg-white p-4 sm:p-5">
          {holiday && (
            <p className="mb-3 rounded-xl bg-peak px-3 py-2 text-sm font-bold text-peak-ink">
              {holiday.name}: seluruh hari dihitung jam sibuk.
            </p>
          )}
          <div className="grid min-w-[560px] gap-1.5" style={{ gridTemplateColumns: `64px repeat(${courts.length}, minmax(110px, 1fr))` }}>
            <div />
            {courts.map((c) => (
              <div key={c.id} className="px-1.5 py-2 text-sm font-extrabold">
                {c.name}
                <span className="block text-xs font-semibold text-ink-2">{c.type === "panoramic" ? "Panoramic · indoor" : "Outdoor"}</span>
              </div>
            ))}
            {HOURS.map((h) => (
              <Row key={h} h={h}>
                {courts.map((c) => {
                  const slot = map.get(`${c.id}|${h}`);
                  const past = toEpoch(date, h) <= now;
                  const peak = isPeak(date, h, db.holidays);
                  const price = hourlyRate(c.type, peak, db.priceRules);
                  const chosen = inSel(c.id, h);
                  let label: React.ReactNode = Math.round(price / 1000) + "rb";
                  let state: "free" | "peak" | "taken" | "chosen" | "closed" | "past" = peak ? "peak" : "free";
                  if (c.status === "maintenance") {
                    state = "closed";
                    label = (
                      <>
                        <Wrench size={13} aria-hidden="true" /> Maint.
                      </>
                    );
                  } else if (slot?.kind === "block") {
                    state = "closed";
                    label = (
                      <>
                        <Lock size={13} aria-hidden="true" /> Tutup
                      </>
                    );
                  } else if (slot) {
                    state = "taken";
                    label = "Terisi";
                  } else if (past) {
                    state = "past";
                    label = "Lewat";
                  }
                  if (chosen && (state === "free" || state === "peak")) {
                    state = "chosen";
                    label = "Dipilih";
                  }
                  const disabled = state === "taken" || state === "closed" || state === "past";
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={disabled}
                      aria-pressed={chosen}
                      aria-label={`${c.name} jam ${fmtHour(h)}, ${disabled ? (state === "past" ? "sudah lewat" : "tidak tersedia") : `kosong, ${rp(price)}${peak ? " jam sibuk" : ""}`}`}
                      onClick={() => setSel({ courtId: c.id, hour: h })}
                      className={cx(
                        "flex min-h-11 items-center justify-center gap-1 rounded-[10px] text-[13px] font-bold",
                        state === "free" && "cursor-pointer border-[1.5px] border-line-2 bg-white text-navy hover:border-navy",
                        state === "peak" && "cursor-pointer border-[1.5px] border-peak-line bg-peak text-peak-ink hover:border-navy",
                        state === "chosen" && "bg-navy text-lime",
                        state === "taken" && "cursor-not-allowed bg-taken text-[#5B6573]",
                        state === "closed" && "striped-block cursor-not-allowed border-[1.5px] border-[#FDA29B] text-[#912018]",
                        state === "past" && "cursor-not-allowed bg-[#F1F3F6] text-[#7A8597]",
                        chosen && state === "taken" && "outline-2 outline-[#B42318]",
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </Row>
            ))}
          </div>
          <p className="mt-3 text-xs text-ink-2">Jadwal diperbarui otomatis tiap 15 detik.</p>
        </div>

        <div className="flex flex-[1_1_340px] flex-col gap-5 rounded-3xl bg-navy p-7 text-cream lg:sticky lg:top-4">
          <div className="text-[13px] font-extrabold uppercase tracking-[2px] text-lime">Ringkasan booking</div>
          {!sel || !selCourt || !q ? (
            <div className="flex flex-col gap-3.5 pb-6 pt-3">
              <CalendarDays size={48} className="text-lime" strokeWidth={1.6} aria-hidden="true" />
              <div className="display text-[22px]">Belum ada jam dipilih</div>
              <div className="text-mist">Klik kotak kosong di jadwal untuk mulai booking.</div>
            </div>
          ) : (
            <div className="flex flex-col gap-4.5">
              <div>
                <div className="display text-[28px] leading-[1.05]">
                  {selCourt.name} · {selCourt.type === "panoramic" ? "Panoramic" : "Outdoor"}
                </div>
                <div className="font-semibold text-mist">
                  {fmtDateLong(date, false)} · {fmtRange(sel.hour, dur)}
                </div>
              </div>
              <div>
                <div className="mb-2 text-sm font-bold">Durasi</div>
                <div className="flex gap-2">
                  {DURATIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={d === dur}
                      onClick={() => setDur(d)}
                      className={cx(
                        "min-h-11 flex-1 cursor-pointer rounded-xl border-[1.5px] text-sm font-bold",
                        d === dur ? "border-lime bg-lime text-navy" : "border-navy-mute text-cream hover:border-cream",
                      )}
                    >
                      {d} mnt
                    </button>
                  ))}
                </div>
                {conflict && (
                  <div role="alert" className="mt-2 text-[13px] font-semibold text-[#FFB4A8]">
                    Jam berikutnya sudah terisi atau melewati jam tutup. Pilih durasi lebih pendek atau jam lain.
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold">Sewa raket</div>
                  <div className="text-[13px] text-mist">{rp(RACKET_PRICE)} / raket</div>
                </div>
                <div className="flex items-center gap-2.5">
                  <button type="button" aria-label="Kurangi raket" onClick={() => setRackets((r) => Math.max(0, r - 1))} className="size-11 cursor-pointer rounded-full border-[1.5px] border-navy-mute text-xl">
                    −
                  </button>
                  <span className="min-w-5 text-center text-lg font-extrabold" aria-live="polite">
                    {rackets}
                  </span>
                  <button type="button" aria-label="Tambah raket" onClick={() => setRackets((r) => Math.min(MAX_RACKETS, r + 1))} className="size-11 cursor-pointer rounded-full border-[1.5px] border-navy-mute text-xl">
                    +
                  </button>
                </div>
              </div>
              <div className="flex flex-col gap-1.5 border-t border-navy-line pt-4 text-sm text-mist">
                <div className="flex justify-between">
                  <span>
                    Lapangan {dur} menit{q.anyPeak ? " (jam sibuk)" : ""}
                  </span>
                  <span>{rp(q.courtTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Raket × {rackets}</span>
                  <span>{rp(q.racketTotal)}</span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between text-cream">
                  <span className="font-bold">Total</span>
                  <span className="text-[32px] font-black">{rp(q.subtotal)}</span>
                </div>
                <div className="text-[13px]">Patungan 4 orang: {rp(Math.ceil(q.subtotal / 4 / 1000) * 1000)} / orang</div>
              </div>
              <button
                type="button"
                disabled={conflict}
                onClick={goCheckout}
                className="min-h-13 cursor-pointer rounded-full bg-lime text-base font-extrabold text-navy disabled:cursor-not-allowed disabled:bg-[#3A4A63] disabled:text-mist-2"
              >
                Lanjut ke Pembayaran
              </button>
              <div className="text-xs text-mist-2">
                Slot ditahan 10 menit setelah checkout dibuka. Bayar via QRIS, virtual account, GoPay, atau OVO. Batal gratis hingga 24 jam sebelum main.
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Row({ h, children }: { h: number; children: React.ReactNode }) {
  return (
    <>
      <div className="flex items-center text-[13px] font-bold text-ink-2">{fmtHour(h)}</div>
      {children}
    </>
  );
}

function Legend() {
  const items: [string, string][] = [
    ["bg-white border-[1.5px] border-line-2", "Kosong"],
    ["bg-peak border-[1.5px] border-peak-line", "Jam sibuk"],
    ["bg-taken", "Terisi"],
    ["bg-navy", "Pilihanmu"],
  ];
  return (
    <div className="flex flex-wrap gap-4 text-sm font-semibold">
      {items.map(([c, l]) => (
        <span key={l} className="inline-flex items-center gap-2">
          <span aria-hidden="true" className={cx("size-4 rounded", c)} />
          {l}
        </span>
      ))}
    </div>
  );
}
