"use client";
import Link from "next/link";
import { useState } from "react";
import { PageHead, Segmented, card } from "@/components/admin/admin-shell";
import { RevenueChart } from "@/components/admin/revenue-chart";
import { Badge } from "@/components/ui/primitives";
import { METHOD_LABEL } from "@/lib/config";
import { fmtDateFull, fmtHour, todayWIB } from "@/lib/dates";
import { rp, rpJt, shortName } from "@/lib/format";
import { useDb, useNow } from "@/lib/hooks";
import { bookingStart, courtOf } from "@/lib/store";
import { PERIODS, dailyRevenue, occupancy, pctDelta, pendingHolds, playedBookings, previousRange, rangeFor, revenue, type Period } from "@/lib/reports";
import { PAYMENT_STATUS } from "@/lib/status";

export default function SummaryPage() {
  const db = useDb()!;
  const now = useNow(30_000);
  const [p, setP] = useState<Period>("today");
  if (!now) return null;
  const today = todayWIB(now);
  const r = rangeFor(p, today);
  const prev = previousRange(p, today);
  const rev = revenue(db, r);
  const revPrev = revenue(db, prev);
  const bk = playedBookings(db, r).length;
  const bkPrev = playedBookings(db, prev).length;
  const occ = occupancy(db, r);
  const holds = pendingHolds(db);
  const vs = p === "today" ? "dari minggu lalu (hari sama)" : p === "7d" ? "dari 7 hari sebelumnya" : "dari 30 hari sebelumnya";
  const delta = (c: number, pv: number, money = false) => {
    const d = pctDelta(c, pv);
    if (d === null) return { text: "Belum ada pembanding", tone: 0 };
    const diff = c - pv;
    return { text: `${diff >= 0 ? "+" : ""}${money ? Math.round(d * 100) + "%" : diff} ${vs}`, tone: Math.sign(diff) };
  };
  const kpis = [
    { label: "Pendapatan", value: rpJt(rev.gross), ...delta(rev.gross, revPrev.gross, true) },
    { label: "Booking", value: String(bk), ...delta(bk, bkPrev) },
    { label: "Okupansi", value: Math.round(occ.pct * 100) + "%", text: `${occ.used.toLocaleString("id-ID")} dari ${occ.capacity.toLocaleString("id-ID")} jam terisi`, tone: 0 },
    p === "today"
      ? { label: "Menunggu bayar", value: String(holds.count), text: `${rpJt(holds.amount)} tertahan`, tone: holds.count ? -1 : 0 }
      : { label: "Refund", value: rpJt(rev.refundTotal), text: `${rev.refundCount} pembatalan`, tone: rev.refundCount ? -1 : 0 },
  ];
  const recent = [...db.payments].filter((x) => x.status !== "expired").sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
  const affected = db.bookings.filter((b) => b.affectedByMaintenance && b.status === "paid");
  const maint = db.courts.filter((c) => c.status === "maintenance");
  const soon = db.bookings.filter((b) => b.status === "paid" && b.date === today && bookingStart(b) - now < 2 * 3_600_000);

  return (
    <>
      <PageHead kicker={fmtDateFull(today)} title="Ringkasan">
        <Segmented label="Periode" value={p} onChange={setP} options={PERIODS} />
      </PageHead>

      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
        {kpis.map((k) => (
          <div key={k.label} className={card}>
            <div className="text-sm font-bold text-ink-2">{k.label}</div>
            <div className="my-1 whitespace-nowrap text-[clamp(24px,2.5vw,32px)] font-black">{k.value}</div>
            <div className={`text-[13px] font-bold ${k.tone > 0 ? "text-[#15803D]" : k.tone < 0 ? "text-[#B42318]" : "text-ink-2"}`}>{k.text}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-4">
        <section aria-labelledby="pend" className={`${card} min-w-0 flex-[2_1_460px]`}>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="pend" className="text-lg font-extrabold">
              Pendapatan 7 hari terakhir
            </h2>
            <span className="text-[13px] text-ink-2">dalam juta rupiah</span>
          </div>
          <RevenueChart data={dailyRevenue(db, today)} />
        </section>
        <section aria-labelledby="okup" className={`${card} flex flex-[1_1_280px] flex-col gap-4`}>
          <h2 id="okup" className="text-lg font-extrabold">
            Okupansi per lapangan
          </h2>
          {db.courts.map((c) => {
            const o = occupancy(db, r, c.id);
            const pct = Math.round(o.pct * 100);
            return (
              <div key={c.id}>
                <div className="mb-1.5 flex justify-between text-sm font-bold">
                  <span>
                    {c.name} · {c.type === "panoramic" ? "Panoramic" : "Outdoor"}
                    {c.status === "maintenance" && <span className="ml-2 text-[#B42318]">(maintenance)</span>}
                  </span>
                  <span>{pct}%</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-[#EEF1F5]">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, background: pct >= 80 ? "#1D4ED8" : pct >= 60 ? "#5B82E8" : "#9DB4F5" }} />
                </div>
                <div className="mt-1 text-xs text-ink-2">
                  {o.used} dari {o.capacity} jam
                </div>
              </div>
            );
          })}
        </section>
      </div>

      <div className="flex flex-wrap gap-4">
        <section aria-labelledby="trx" className={`${card} min-w-0 flex-[2_1_460px]`}>
          <div className="mb-3 flex items-center justify-between">
            <h2 id="trx" className="text-lg font-extrabold">
              Transaksi terbaru
            </h2>
            <Link href="/admin/pembayaran" className="text-sm font-bold text-court">
              Lihat laporan →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-ink-2">
                  {["Pemesan", "Jadwal", "Metode", "Jumlah", "Status"].map((h) => (
                    <th key={h} className={`px-2 py-2.5 font-bold ${h === "Jumlah" ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {recent.map((x) => {
                  const b = db.bookings.find((y) => y.id === x.bookingId)!;
                  const st = PAYMENT_STATUS[x.status];
                  return (
                    <tr key={x.id} className="border-t border-[#EEF1F5]">
                      <td className="px-2 py-3 font-bold">{b.openMatch ? "Open match" : shortName(b.customerName)}</td>
                      <td className="px-2 py-3">
                        C{b.courtId} · {fmtHour(b.startHour)}
                      </td>
                      <td className="px-2 py-3">{METHOD_LABEL[x.method]}</td>
                      <td className="px-2 py-3 text-right font-bold">{rp(x.gross)}</td>
                      <td className="px-2 py-3">
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        <section aria-labelledby="perhatian" className="flex flex-[1_1_280px] flex-col gap-3.5 rounded-[18px] bg-navy p-5.5 text-cream">
          <h2 id="perhatian" className="text-lg font-extrabold">
            Perlu perhatian
          </h2>
          {holds.count > 0 && (
            <Link href="/admin/booking?f=hold" className="block rounded-2xl bg-navy-2 p-3.5">
              <div className="font-extrabold text-[#FDE68A]">{holds.count} pembayaran menunggu</div>
              <div className="text-[13px] text-mist">{rp(holds.amount)} tertahan. Slot dilepas otomatis jika tidak dibayar dalam 10 menit.</div>
            </Link>
          )}
          {maint.map((c) => (
            <Link key={c.id} href="/admin/ketersediaan" className="block rounded-2xl bg-navy-2 p-3.5">
              <div className="font-extrabold text-[#FDA29B]">{c.name} maintenance</div>
              <div className="text-[13px] text-mist">{affected.filter((b) => b.courtId === c.id).length} booking perlu dipindah atau di-refund.</div>
            </Link>
          ))}
          {soon.length > 0 && (
            <Link href="/admin/booking?f=paid" className="block rounded-2xl bg-navy-2 p-3.5">
              <div className="font-extrabold text-lime">{soon.length} belum check-in</div>
              <div className="text-[13px] text-mist">
                Main dalam 2 jam: {soon.slice(0, 3).map((b) => `${courtOf(db, b.courtId).name} ${fmtHour(b.startHour)}`).join(", ")}
                {soon.length > 3 ? "…" : ""}
              </div>
            </Link>
          )}
          {holds.count === 0 && maint.length === 0 && soon.length === 0 && <p className="text-sm text-mist">Semua aman. Tidak ada yang perlu ditindak.</p>}
          <p className="mt-auto text-xs text-mist-2">Semua angka di dashboard ini adalah data contoh.</p>
        </section>
      </div>
    </>
  );
}
