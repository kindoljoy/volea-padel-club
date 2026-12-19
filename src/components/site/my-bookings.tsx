"use client";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/primitives";
import { dateParts, fmtRange } from "@/lib/dates";
import { cx, rp } from "@/lib/format";
import { useCustomer, useDb, useNow } from "@/lib/hooks";
import { bookingStart, courtLabel } from "@/lib/store";
import { BOOKING_STATUS } from "@/lib/status";
import type { Booking } from "@/lib/types";

const TABS = ["Akan datang", "Selesai", "Dibatalkan"] as const;

function bucket(b: Booking, now: number): (typeof TABS)[number] | null {
  if (b.status === "cancelled" || b.status === "refunded" || b.status === "expired") return "Dibatalkan";
  if (b.status === "checked_in" || b.status === "no_show") return bookingStart(b) + b.durationMin * 60_000 > now && b.status === "checked_in" ? "Akan datang" : "Selesai";
  if (b.status === "hold" || b.status === "paid") return "Akan datang";
  return null;
}

export function MyBookings({ heading = true }: { heading?: boolean }) {
  const db = useDb();
  const user = useCustomer(db);
  const now = useNow(30_000);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Akan datang");
  if (!db || !user || !now) return null;
  const mine = db.bookings.filter((b) => b.userId === user.id);
  const items = mine
    .filter((b) => bucket(b, now) === tab)
    .sort((a, b) => (tab === "Akan datang" ? bookingStart(a) - bookingStart(b) : bookingStart(b) - bookingStart(a)));

  return (
    <section className="mx-auto max-w-[1240px] px-5 pb-20 pt-14 sm:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        {heading ? <h2 className="display text-[40px] tracking-tight">Booking saya</h2> : <span />}
        <div role="tablist" aria-label="Status booking" className="flex gap-1.5 rounded-full bg-[#E7EBF0] p-1.5">
          {TABS.map((t) => {
            const n = mine.filter((b) => bucket(b, now) === t).length;
            return (
              <button key={t} type="button" role="tab" aria-selected={t === tab} onClick={() => setTab(t)} className={cx("min-h-11 cursor-pointer rounded-full px-4 text-sm font-extrabold", t === tab ? "bg-navy text-lime" : "text-navy")}>
                {t} <span className="opacity-70">{n}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div role="tabpanel" className="flex flex-col gap-3">
        {items.length === 0 && (
          <div className="rounded-[20px] bg-white p-8 text-center text-ink-2">
            Belum ada booking di sini.{" "}
            <Link href="/#booking" className="font-bold text-court underline">
              Booking lapangan
            </Link>
          </div>
        )}
        {items.map((b) => {
          const p = dateParts(b.date);
          const st = BOOKING_STATUS[b.status];
          const action = b.status === "hold" ? ["Lanjutkan bayar", `/checkout?id=${b.id}`] : tab === "Selesai" ? ["Booking lagi", "/#booking"] : tab === "Dibatalkan" ? ["Lihat detail", `/tiket/${b.code}`] : ["Lihat e-tiket", `/tiket/${b.code}`];
          return (
            <div key={b.id} className="flex flex-wrap items-center gap-4 rounded-[20px] bg-white px-6 py-5">
              <div className="flex size-16 flex-col items-center justify-center rounded-2xl bg-navy leading-none text-lime">
                <span className="text-2xl font-black">{String(p.day).padStart(2, "0")}</span>
                <span className="text-xs font-bold uppercase">{p.mon}</span>
              </div>
              <div className="min-w-[200px] flex-1">
                <div className="text-lg font-extrabold">{courtLabel(db, b.courtId)}</div>
                <div className="text-sm text-ink-2">
                  {p.dowShort} · {fmtRange(b.startHour, b.durationMin)} · {b.code}
                </div>
              </div>
              <div className="font-extrabold">{rp(b.total)}</div>
              <Badge tone={b.affectedByMaintenance && b.status === "paid" ? "red" : st.tone}>{b.affectedByMaintenance && b.status === "paid" ? "Perlu tindakan" : st.label}</Badge>
              <Link href={action[1]} className="px-1 py-3 text-sm font-bold text-court">
                {action[0]}
              </Link>
            </div>
          );
        })}
      </div>
      <p className="mt-5 text-[13px] text-ink-2">Semua data di halaman ini adalah contoh.</p>
    </section>
  );
}
