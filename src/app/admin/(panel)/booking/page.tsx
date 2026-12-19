"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { QrCode, Search } from "lucide-react";
import { Chip, PageHead, useAdminUser } from "@/components/admin/admin-shell";
import { Modal } from "@/components/ui/modal";
import { Badge, btn, inputCls } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { METHOD_LABEL } from "@/lib/config";
import { fmtDateFull, fmtRange, todayWIB, addDays } from "@/lib/dates";
import { cx, maskPhone, rp } from "@/lib/format";
import { useDb, useNow } from "@/lib/hooks";
import { checkIn, checkInByCode, courtLabel, remindPayment, undoCheckIn } from "@/lib/store";
import { BOOKING_STATUS } from "@/lib/status";
import type { Booking } from "@/lib/types";

const FILTERS = [
  { id: "all", label: "Semua", match: () => true },
  { id: "paid", label: "Belum check-in", match: (b: Booking) => b.status === "paid" },
  { id: "checked_in", label: "Sudah check-in", match: (b: Booking) => b.status === "checked_in" },
  { id: "hold", label: "Menunggu bayar", match: (b: Booking) => b.status === "hold" },
  { id: "no_show", label: "Tidak hadir", match: (b: Booking) => b.status === "no_show" },
  { id: "cancel", label: "Dibatalkan", match: (b: Booking) => b.status === "refunded" || b.status === "cancelled" },
] as const;

export default function BookingPage() {
  return (
    <Suspense>
      <BookingList />
    </Suspense>
  );
}

function BookingList() {
  const db = useDb()!;
  const admin = useAdminUser();
  const now = useNow(15_000);
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [f, setF] = useState<string>(params.get("f") ?? "all");
  const [date, setDate] = useState<string | null>(params.get("date"));
  const [scan, setScan] = useState(false);
  if (!now) return null;
  const today = todayWIB(now);
  const day = date ?? today;

  const query = q.trim().toLowerCase();
  const base = db.bookings.filter((b) => b.date === day && b.status !== "expired" && (!query || b.code.toLowerCase().includes(query) || b.customerName.toLowerCase().includes(query)));
  const filter = FILTERS.find((x) => x.id === f) ?? FILTERS[0];
  const rows = base.filter(filter.match).sort((a, b) => a.startHour - b.startHour || a.courtId - b.courtId);

  return (
    <>
      <PageHead kicker={fmtDateFull(day)} title="Booking & check-in">
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className={btn.outline} onClick={() => setScan(true)}>
            <QrCode size={18} aria-hidden="true" /> Scan QR check-in
          </button>
          <Link href="/admin/ketersediaan" className={btn.navy}>
            + Booking manual
          </Link>
        </div>
      </PageHead>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-[1_1_260px]">
          <label htmlFor="cari" className="sr-only">
            Cari nama atau kode booking
          </label>
          <Search size={18} aria-hidden="true" className="absolute left-3.5 top-3.5 text-ink-2" />
          <input id="cari" type="search" placeholder="Cari nama atau kode booking" value={q} onChange={(e) => setQ(e.target.value)} className={cx(inputCls, "border-line pl-10.5")} />
        </div>
        <label className="flex items-center gap-2 text-sm font-bold">
          Tanggal
          <select value={day} onChange={(e) => setDate(e.target.value)} className={cx(inputCls, "min-h-11 w-auto border-line")}>
            {Array.from({ length: 14 }, (_, i) => addDays(today, i - 3)).map((d) => (
              <option key={d} value={d}>
                {d === today ? "Hari ini" : fmtDateFull(d)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div role="group" aria-label="Filter status" className="flex flex-wrap gap-1.5">
        {FILTERS.map((x) => (
          <Chip key={x.id} on={x.id === f} onClick={() => setF(x.id)}>
            {x.label} <span className="opacity-70">{base.filter(x.match).length}</span>
          </Chip>
        ))}
      </div>

      <div className="overflow-x-auto rounded-[18px] border border-line bg-white">
        <table className="w-full min-w-[860px] border-collapse text-sm">
          <thead>
            <tr className="bg-[#F8FAFC] text-left text-ink-2">
              {["Kode", "Pemesan", "Lapangan & jam", "Pembayaran", "Status", "Aksi"].map((h) => (
                <th key={h} className={cx("px-4 py-3.5 font-bold", h === "Aksi" && "text-right")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => {
              const st = BOOKING_STATUS[b.status];
              const isToday = b.date === today;
              return (
                <tr key={b.id} className="border-t border-[#EEF1F5]">
                  <td className="whitespace-nowrap px-4 py-3.5 font-extrabold tracking-[0.5px]">{b.code}</td>
                  <td className="px-4 py-3.5">
                    <div className="font-bold">{b.openMatch ? "Open match" : b.customerName}</div>
                    <div className="text-[13px] text-ink-2">{b.openMatch ? `${b.openMatch.filled} dari 4 pemain` : b.customerPhone ? maskPhone(b.customerPhone) : b.source === "walkin" ? "Walk-in" : "–"}</div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="font-bold">{courtLabel(db, b.courtId)}</div>
                    <div className="text-[13px] text-ink-2">{fmtRange(b.startHour, b.durationMin)}</div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="font-bold">{rp(b.total)}</div>
                    <div className="text-[13px] text-ink-2">{b.method ? METHOD_LABEL[b.method] : "Belum pilih metode"}</div>
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge tone={b.status === "paid" ? "blue" : st.tone}>{b.status === "paid" ? "Belum check-in" : st.label}</Badge>
                    {b.affectedByMaintenance && b.status === "paid" && (
                      <div className="mt-1">
                        <Badge tone="red">Terdampak maintenance</Badge>
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-right">
                    {b.status === "paid" && isToday && (
                      <button
                        type="button"
                        className={cx(btn.navy, "min-h-10 px-4 text-[13px]")}
                        onClick={async () => {
                          const r = await checkIn(b.id);
                          toast(r.ok ? `${b.code} check-in.` : r.error, r.ok ? "ok" : "err");
                        }}
                      >
                        Check-in
                      </button>
                    )}
                    {b.status === "paid" && !isToday && <span className="text-[13px] text-ink-2">Check-in di hari main</span>}
                    {b.status === "checked_in" && isToday && (
                      <button type="button" className={cx(btn.quiet, "min-h-10 px-4 text-[13px]")} onClick={async () => {
                        const r = await undoCheckIn(b.id);
                        if (!r.ok) toast(r.error, "err");
                      }}>
                        Batalkan check-in
                      </button>
                    )}
                    {b.status === "hold" && (
                      <button
                        type="button"
                        className={cx(btn.quiet, "min-h-10 px-4 text-[13px]")}
                        onClick={async () => {
                          const r = await remindPayment(b.id);
                          toast(r.ok ? `Pengingat bayar dikirim ke ${b.customerEmail || b.customerName}.` : r.error, r.ok ? "ok" : "err");
                        }}
                      >
                        Ingatkan bayar
                      </button>
                    )}
                    {(b.status === "refunded" || b.status === "cancelled") && admin.role === "manager" && (
                      <Link href={`/admin/pembayaran?q=${b.code}`} className="px-1 py-2.5 text-[13px] font-bold text-court">
                        Lihat refund
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <div className="p-10 text-center text-ink-2">Tidak ada booking yang cocok.</div>}
      </div>
      <p className="text-xs text-ink-2">Booking lunas yang belum check-in 15 menit setelah jam mulai otomatis ditandai tidak hadir. Nama, nomor, dan kode adalah data contoh.</p>

      {scan && <ScanDialog onClose={() => setScan(false)} />}
    </>
  );
}

/** Barcode scanners type like a keyboard, so a focused input covers v1. */
function ScanDialog({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await checkInByCode(code);
    setResult(r.ok ? { ok: true, text: `${r.data.code} · ${r.data.customerName} berhasil check-in.` } : { ok: false, text: r.error });
    setCode("");
  };
  return (
    <Modal open onClose={onClose} title="Scan QR check-in">
      <p className="text-sm text-ink-2">Arahkan scanner ke QR di e-tiket pelanggan, atau ketik kode booking (mis. VLA-191902K).</p>
      <form onSubmit={submit} className="flex gap-2">
        <label htmlFor="scan" className="sr-only">
          Kode booking
        </label>
        <input id="scan" autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="VLA-…" className={cx(inputCls, "uppercase")} />
        <button type="submit" className={btn.navy}>
          Check-in
        </button>
      </form>
      {result && (
        <p role="status" className={cx("rounded-xl px-4 py-3 text-sm font-bold", result.ok ? "bg-[#DCFCE7] text-[#14532D]" : "bg-[#FEE4E2] text-[#912018]")}>
          {result.text}
        </p>
      )}
    </Modal>
  );
}
