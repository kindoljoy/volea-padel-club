"use client";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, CalendarPlus, CheckCircle2, Share2 } from "lucide-react";
import { CompactHeader, DemoBar, SiteFooter } from "@/components/site/site-header";
import { RescheduleDialog } from "@/components/site/reschedule-dialog";
import { Modal } from "@/components/ui/modal";
import { Badge, Spinner, btn } from "@/components/ui/primitives";
import { Qr, signedPayload } from "@/components/ui/qr";
import { toast } from "@/components/ui/toast";
import { CLUB, METHOD_LABEL } from "@/lib/config";
import { fmtDateLong, fmtRange, toEpoch } from "@/lib/dates";
import { cx, rp } from "@/lib/format";
import { useCustomer, useDb, useNow } from "@/lib/hooks";
import { bookingStart, canFreeCancel, cancelBooking, courtLabel, latestPayment } from "@/lib/store";
import { BOOKING_STATUS } from "@/lib/status";
import type { Booking } from "@/lib/types";
import { MyBookings } from "@/components/site/my-bookings";

export function TicketView() {
  const db = useDb();
  const user = useCustomer(db);
  const now = useNow(30_000);
  const { kode } = useParams<{ kode: string }>();
  const isNew = useSearchParams().get("baru") === "1";
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [resched, setResched] = useState(false);

  if (!db || !now) return <Spinner />;
  const b = db.bookings.find((x) => x.code === decodeURIComponent(kode).toUpperCase());
  if (!b || !user || b.userId !== user.id)
    return (
      <div className="min-h-dvh">
        <CompactHeader />
        <div className="mx-auto flex max-w-lg flex-col items-start gap-4 px-5 py-20">
          <h1 className="display text-4xl">E-tiket tidak ditemukan</h1>
          <p className="text-ink-2">{user ? "Kode ini tidak ada di akunmu." : "Masuk dulu untuk melihat e-tiket."}</p>
          <Link href={user ? "/booking-saya" : `/masuk?next=/tiket/${kode}`} className={btn.navy}>
            {user ? "Lihat booking saya" : "Masuk"}
          </Link>
        </div>
      </div>
    );

  const pay = latestPayment(db, b.id);
  const st = BOOKING_STATUS[b.status];
  const upcoming = b.status === "paid" && bookingStart(b) > now;
  const freeCancel = upcoming && (canFreeCancel(b, now) || b.affectedByMaintenance);
  const canResched = upcoming && (!b.rescheduled || b.affectedByMaintenance);
  const first = user.name.split(" ")[0];

  const doCancel = async () => {
    const r = await cancelBooking(b.id);
    setConfirmCancel(false);
    toast(r.ok ? "Booking dibatalkan. Refund penuh diproses ke metode bayar asal." : r.error, r.ok ? "ok" : "err");
  };

  return (
    <div className="min-h-dvh">
      <DemoBar />
      <CompactHeader />
      <section className="bg-navy text-cream">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-3 px-5 pt-6 sm:px-8">
          {isNew && b.status === "paid" && pay && (
            <div role="status" className="flex items-center gap-3.5 rounded-[18px] bg-lime px-5 py-4 font-bold text-navy">
              <CheckCircle2 size={28} aria-hidden="true" className="flex-none" />
              Pembayaran {rp(pay.gross)} via {METHOD_LABEL[pay.method]} berhasil. E-tiket dan invoice juga dikirim ke {user.email}.
            </div>
          )}
          {b.affectedByMaintenance && upcoming && (
            <div role="alert" className="flex flex-wrap items-center gap-3.5 rounded-[18px] bg-[#FEE4E2] px-5 py-4 font-bold text-[#912018]">
              <AlertTriangle size={24} aria-hidden="true" className="flex-none" />
              <span className="flex-1">Lapangan ini dijadwalkan maintenance. Pilih pindah jadwal atau refund penuh.</span>
              <button type="button" className={btn.navy} onClick={() => setResched(true)}>
                Pindah jadwal
              </button>
              <button type="button" className={btn.outline} onClick={() => setConfirmCancel(true)}>
                Refund penuh
              </button>
            </div>
          )}
        </div>
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-end gap-10 px-5 pt-10 sm:px-8">
          <h1 className="display mb-10 flex-[1_1_360px] text-5xl leading-[0.95] tracking-[-2px] sm:text-[64px]">
            {b.status === "paid" ? "Siap main," : b.status === "checked_in" ? "Selamat main," : "Detail booking,"}
            <br />
            <span className="text-lime">{first}!</span>
          </h1>

          <div className="flex flex-[1_1_620px] flex-wrap overflow-hidden rounded-t-[28px] bg-white text-navy">
            <div className="flex flex-[1_1_340px] flex-col gap-4.5 p-8">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-extrabold tracking-[2px] text-court">E-TIKET</span>
                <Badge tone={st.tone}>{st.label.toUpperCase()}</Badge>
              </div>
              <div>
                <div className="display text-3xl leading-none">{courtLabel(db, b.courtId)}</div>
                <div className="mt-1 font-semibold text-ink-2">{db.courts.find((c) => c.id === b.courtId)?.type === "panoramic" ? "Indoor" : "Outdoor"} · Volea Padel Club Kemang</div>
              </div>
              <dl className="grid grid-cols-2 gap-3.5">
                {[
                  ["TANGGAL", fmtDateLong(b.date)],
                  ["JAM", fmtRange(b.startHour, b.durationMin)],
                  ["TAMBAHAN", b.rackets ? `${b.rackets} raket` : "Tanpa raket"],
                  ["KODE", b.code],
                  ["TOTAL", rp(b.total)],
                  ["METODE", b.method ? METHOD_LABEL[b.method] : "–"],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs font-bold text-ink-2">{k}</dt>
                    <dd className={cx("text-[17px] font-extrabold", k === "KODE" && "tracking-[1px]")}>{v}</dd>
                  </div>
                ))}
              </dl>
              {b.rescheduled && <p className="text-[13px] text-ink-2">Jadwal ini sudah pernah dipindah.</p>}
              <div className="flex flex-wrap gap-2.5">
                {(b.status === "paid" || b.status === "checked_in") && (
                  <>
                    <button type="button" className={btn.outline} onClick={() => downloadIcs(b, courtLabel(db, b.courtId))}>
                      <CalendarPlus size={16} aria-hidden="true" /> Tambah ke kalender
                    </button>
                    <button type="button" className={btn.outline} onClick={() => share(b, courtLabel(db, b.courtId))}>
                      <Share2 size={16} aria-hidden="true" /> Ajak teman
                    </button>
                  </>
                )}
                {upcoming && freeCancel && !b.affectedByMaintenance && (
                  <button type="button" className={cx(btn.outline, "border-transparent text-[#B42318]")} onClick={() => setConfirmCancel(true)}>
                    Batalkan
                  </button>
                )}
                {upcoming && !freeCancel && canResched && (
                  <button type="button" className={cx(btn.outline, "border-transparent text-court")} onClick={() => setResched(true)}>
                    Pindah jadwal (sekali)
                  </button>
                )}
              </div>
              {upcoming && !freeCancel && (
                <p className="text-[13px] text-ink-2">Kurang dari 24 jam sebelum main: tidak bisa refund, tetapi bisa pindah jadwal sekali.</p>
              )}
            </div>
            <div className="flex flex-[0_1_260px] flex-col items-center justify-center gap-3 border-l-2 border-dashed border-line-2 bg-[#F9FAF7] p-8">
              {b.status === "paid" ? (
                <>
                  <Qr value={signedPayload(b.code)} label={`QR check-in ${b.code}`} />
                  <div className="text-center text-[13px] text-ink-2">Tunjukkan QR ini di meja depan, paling lambat 15 menit sebelum main.</div>
                </>
              ) : (
                <div className="text-center text-sm font-bold text-ink-2">
                  {b.status === "checked_in" ? "Sudah check-in. Selamat bermain!" : b.status === "refunded" ? "Booking dibatalkan, dana dikembalikan." : st.label}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <MyBookings />
      <SiteFooter />

      <Modal open={confirmCancel} onClose={() => setConfirmCancel(false)} title="Batalkan booking?">
        <p className="text-ink-2">
          {courtLabel(db, b.courtId)}, {fmtDateLong(b.date)} {fmtRange(b.startHour, b.durationMin)}. Refund penuh {rp(b.total)} ke {b.method ? METHOD_LABEL[b.method] : "metode asal"}, biasanya 1–3 hari kerja.
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" className={btn.quiet} onClick={() => setConfirmCancel(false)}>
            Tidak jadi
          </button>
          <button type="button" className={cx(btn.navy, "bg-[#B42318] text-white hover:bg-[#912018]")} onClick={doCancel}>
            Ya, batalkan
          </button>
        </div>
      </Modal>
      {resched && <RescheduleDialog booking={b} open={resched} onClose={() => setResched(false)} />}
    </div>
  );
}

function downloadIcs(b: Booking, court: string) {
  const fmt = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const start = toEpoch(b.date, b.startHour);
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Volea Padel Club//Booking//ID",
    "BEGIN:VEVENT",
    `UID:${b.code}@volea.demo`,
    `DTSTAMP:${fmt(Date.now())}`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(start + b.durationMin * 60_000)}`,
    `SUMMARY:Padel · ${court}`,
    `LOCATION:${CLUB.address}`,
    `DESCRIPTION:Kode booking ${b.code}. Check-in paling lambat 15 menit sebelum main.`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${b.code}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

async function share(b: Booking, court: string) {
  const text = `Main padel bareng yuk! ${court}, ${fmtDateLong(b.date)} ${fmtRange(b.startHour, b.durationMin)} di Volea Padel Club. Kode: ${b.code}`;
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch {
      /* dismissed */
    }
  }
  await navigator.clipboard?.writeText(text);
  toast("Ajakan disalin. Tempel di grup WhatsApp kamu.");
}
