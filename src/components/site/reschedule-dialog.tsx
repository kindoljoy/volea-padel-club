"use client";
import { useMemo, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { btn, inputCls } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { BOOKING_DAYS_AHEAD, HOURS } from "@/lib/config";
import { addDays, fmtDateShort, fmtRange, todayWIB, toEpoch } from "@/lib/dates";
import { cx } from "@/lib/format";
import { useDb, useNow } from "@/lib/hooks";
import { isRangeFree, adminRescheduleBooking, rescheduleBooking } from "@/lib/store";
import type { Booking } from "@/lib/types";

export function RescheduleDialog({ booking, open, onClose, asAdmin = false }: { booking: Booking; open: boolean; onClose: () => void; asAdmin?: boolean }) {
  const db = useDb();
  const now = useNow(30_000) ?? 0;
  const today = todayWIB(now);
  const [date, setDate] = useState(booking.date);
  const [courtId, setCourtId] = useState(booking.courtId);
  const [hour, setHour] = useState<number | null>(null);
  const court = db?.courts.find((c) => c.id === booking.courtId);
  // Same court type keeps the price fair (price difference is not charged in v1).
  const sameType = db?.courts.filter((c) => c.type === court?.type && c.status === "active") ?? [];
  const options = useMemo(
    () => (db ? HOURS.filter((h) => toEpoch(date, h) > now && isRangeFree(db, courtId, date, h, booking.durationMin, booking.id) && !(date === booking.date && h === booking.startHour && courtId === booking.courtId)) : []),
    [db, date, courtId, booking, now],
  );
  if (!db || !now) return null;
  const save = async () => {
    if (hour === null) return;
    const r = await (asAdmin ? adminRescheduleBooking : rescheduleBooking)(booking.id, date, hour, courtId);
    if (r.ok) {
      toast("Jadwal dipindah. E-tiket baru dikirim ke email.");
      onClose();
    } else toast(r.error, "err");
  };
  return (
    <Modal open={open} onClose={onClose} title="Pindah jadwal" wide>
      <p className="text-sm text-ink-2">Pindah jadwal hanya bisa sekali. Durasi tetap {booking.durationMin} menit, tipe lapangan sama.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-bold">
          Tanggal
          <select value={date} onChange={(e) => (setDate(e.target.value), setHour(null))} className={cx(inputCls, "mt-1.5")}>
            {Array.from({ length: BOOKING_DAYS_AHEAD }, (_, i) => addDays(today, i)).map((d) => (
              <option key={d} value={d}>
                {fmtDateShort(d)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-bold">
          Lapangan
          <select value={courtId} onChange={(e) => (setCourtId(Number(e.target.value)), setHour(null))} className={cx(inputCls, "mt-1.5")}>
            {sameType.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <div className="mb-2 text-sm font-bold">Jam yang tersedia</div>
        {options.length === 0 ? (
          <p className="text-sm text-ink-2">Tidak ada jam kosong untuk durasi ini. Coba tanggal atau lapangan lain.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {options.map((h) => (
              <button key={h} type="button" aria-pressed={hour === h} onClick={() => setHour(h)} className={cx("min-h-11 cursor-pointer rounded-xl border-[1.5px] px-3 text-sm font-bold", hour === h ? "border-navy bg-navy text-lime" : "border-line-2 bg-white")}>
                {fmtRange(h, booking.durationMin)}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className={btn.quiet} onClick={onClose}>
          Batal
        </button>
        <button type="button" className={btn.navy} disabled={hour === null} onClick={save}>
          Simpan jadwal baru
        </button>
      </div>
    </Modal>
  );
}
