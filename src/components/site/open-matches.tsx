"use client";
import { WA_LINK } from "@/lib/config";
import { fmtDateShort, fmtHour } from "@/lib/dates";
import { rp } from "@/lib/format";
import { useDb, useNow } from "@/lib/hooks";
import { bookingStart, courtOf } from "@/lib/store";

const LEVEL_COLOR: Record<string, string> = { Pemula: "bg-lime", Menengah: "bg-court-soft", Mahir: "bg-[#FFB4A8]" };

/** v1: display only. Joining goes through WhatsApp (pay-per-person is v2). */
export function OpenMatches() {
  const db = useDb();
  const now = useNow(60_000);
  const matches = db && now ? db.bookings.filter((b) => b.openMatch && b.status === "paid" && bookingStart(b) > now).sort((a, b) => bookingStart(a) - bookingStart(b)).slice(0, 3) : [];
  return (
    <div className="grid gap-5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
      {!db && [0, 1, 2].map((i) => <div key={i} className="h-56 animate-pulse rounded-3xl bg-navy/20" />)}
      {db && matches.length === 0 && <p className="font-semibold">Belum ada open match minggu ini. Tanya admin lewat WhatsApp.</p>}
      {db &&
        matches.map((m) => {
          const court = courtOf(db, m.courtId);
          const om = m.openMatch!;
          const left = 4 - om.filled;
          const per = Math.ceil(m.courtTotal / 4 / 5000) * 5000;
          const text = `Halo Volea, saya mau gabung open match ${court.name} ${fmtDateShort(m.date)} ${fmtHour(m.startHour)} (${m.code}).`;
          return (
            <div key={m.id} className="flex flex-col gap-3.5 rounded-3xl bg-navy p-6.5 text-cream">
              <div className="flex items-center justify-between">
                <span className={`${LEVEL_COLOR[om.level] ?? "bg-lime"} rounded-full px-3 py-1 text-xs font-extrabold uppercase text-navy`}>{om.level}</span>
                <span className="text-sm font-bold">
                  {fmtDateShort(m.date)} · {fmtHour(m.startHour)}
                </span>
              </div>
              <div className="display text-2xl">
                {court.name} · {m.durationMin} menit
              </div>
              <div className="flex gap-1.5" role="img" aria-label={`${om.filled} dari 4 pemain terisi`}>
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className={i < om.filled ? "size-9 rounded-full bg-[#3B5BDB]" : "size-9 rounded-full border-2 border-dashed border-navy-mute"} />
                ))}
              </div>
              <div className="mt-auto flex items-center justify-between gap-3">
                <span className="font-bold">{rp(per)} / orang</span>
                <a href={WA_LINK(text)} target="_blank" rel="noopener noreferrer" className="rounded-full bg-lime px-4.5 py-2.5 text-sm font-extrabold text-navy">
                  Sisa {left} · Gabung via WA
                </a>
              </div>
            </div>
          );
        })}
    </div>
  );
}
