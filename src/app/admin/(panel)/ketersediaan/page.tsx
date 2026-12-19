"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PageHead, card, isManager, useAdminUser } from "@/components/admin/admin-shell";
import { RescheduleDialog } from "@/components/site/reschedule-dialog";
import { Modal } from "@/components/ui/modal";
import { Field, btn, inputCls } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { DURATIONS, GRID_REFRESH_MS, HOURS, MAX_RACKETS, METHOD_LABEL } from "@/lib/config";
import { addDays, dateParts, fmtDateLong, fmtHour, fmtRange, todayWIB } from "@/lib/dates";
import { cx, rp, shortName } from "@/lib/format";
import { useDb, useNow } from "@/lib/hooks";
import { blockSlot, courtLabel, createWalkIn, isRangeFree, setCourtStatus, slotMap, unblockSlot, updatePrices } from "@/lib/store";
import { quote } from "@/lib/pricing";
import { BOOKING_STATUS } from "@/lib/status";
import type { CourtType, PaymentMethod, PriceKind, PriceRule } from "@/lib/types";

export default function AvailabilityPage() {
  const db = useDb()!;
  const admin = useAdminUser();
  const mgr = isManager(admin);
  const now = useNow(GRID_REFRESH_MS);
  const [dayIdx, setDayIdx] = useState(0);
  const [sel, setSel] = useState<{ courtId: number; hour: number } | null>(null);
  const [walkin, setWalkin] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [maintFor, setMaintFor] = useState<number | null>(null);
  const [resched, setResched] = useState(false);

  const today = now ? todayWIB(now) : null;
  const days = useMemo(() => (today ? Array.from({ length: 14 }, (_, i) => addDays(today, i)) : []), [today]);
  const date = days[dayIdx];
  const map = useMemo(() => (date ? slotMap(db, date) : null), [db, date]);
  if (!now || !date || !map) return null;

  const courts = [...db.courts].sort((a, b) => a.order - b.order);
  const slot = sel ? map.get(`${sel.courtId}|${sel.hour}`) : undefined;
  const selCourt = sel ? courts.find((c) => c.id === sel.courtId)! : null;
  const selBooking = slot?.kind === "booking" ? slot.booking : null;

  const toggleCourt = (id: number) => {
    const c = courts.find((x) => x.id === id)!;
    if (!mgr) return toast("Hanya manajer yang bisa mengubah status lapangan.", "err");
    if (c.status === "active") setMaintFor(id);
    else
      void setCourtStatus(id, "active").then((r) => toast(r.ok ? `${c.name} aktif kembali.` : r.error, r.ok ? "ok" : "err"));
  };

  return (
    <>
      <PageHead kicker="Klik slot untuk melihat atau mengubahnya" title="Ketersediaan lapangan">
        <Legend />
      </PageHead>

      <div role="group" aria-label="Pilih tanggal" className="flex gap-2 overflow-x-auto pb-1">
        {days.map((d, i) => {
          const p = dateParts(d);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={i === dayIdx}
              onClick={() => (setDayIdx(i), setSel(null))}
              className={cx("min-h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-xl border-[1.5px] px-4 text-sm font-extrabold", i === dayIdx ? "border-navy bg-navy text-lime" : "border-line bg-white")}
            >
              {i === 0 ? "Hari ini" : p.dowShort} {p.day}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-[999_1_560px] overflow-x-auto rounded-[18px] border border-line bg-white p-4">
          <div className="grid min-w-[520px] gap-1.5" style={{ gridTemplateColumns: `56px repeat(${courts.length}, minmax(110px, 1fr))` }}>
            <div />
            {courts.map((c) => (
              <div key={c.id} className="flex flex-col gap-1.5 p-1.5">
                <span className="text-sm font-extrabold">{c.name}</span>
                <button
                  type="button"
                  onClick={() => toggleCourt(c.id)}
                  aria-pressed={c.status === "maintenance"}
                  aria-label={`${c.name}: ${c.status === "maintenance" ? "Maintenance, klik untuk aktifkan" : "Aktif, klik untuk maintenance"}`}
                  className={cx("min-h-8 self-start rounded-full px-2.5 text-xs font-extrabold", mgr && "cursor-pointer", c.status === "maintenance" ? "bg-[#FEE4E2] text-[#912018]" : "bg-[#DCFCE7] text-[#14532D]")}
                >
                  {c.status === "maintenance" ? "Maintenance" : "Aktif"}
                </button>
              </div>
            ))}
            {HOURS.map((h) => (
              <Row key={h} h={h}>
                {courts.map((c) => {
                  const s = map.get(`${c.id}|${h}`);
                  const on = sel?.courtId === c.id && sel.hour === h;
                  const b = s?.kind === "booking" ? s.booking : null;
                  const label = s?.kind === "block" ? "Diblokir" : b ? (b.openMatch ? "Open match" : shortName(b.customerName)) : c.status === "maintenance" ? "Maint." : "";
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={on}
                      aria-label={`${c.name} ${fmtHour(h)}: ${s?.kind === "block" ? "diblokir" : b ? `${BOOKING_STATUS[b.status].label}, ${b.customerName}` : "kosong"}`}
                      onClick={() => setSel({ courtId: c.id, hour: h })}
                      className={cx(
                        "min-h-10 cursor-pointer truncate rounded-lg border-[1.5px] px-2 text-left text-xs font-bold",
                        s?.kind === "block" && "striped-block border-[#FDA29B] text-[#912018]",
                        b?.status === "hold" && "border-[#FEF3C7] bg-[#FEF3C7] text-[#78350F]",
                        b && b.status !== "hold" && (b.source === "walkin" ? "border-[#E7EBF0] bg-[#E7EBF0] text-[#334155]" : "border-[#DBE5FF] bg-[#DBE5FF] text-[#1E3A8A]"),
                        b?.affectedByMaintenance && "border-[#B42318]",
                        !s && "border-line bg-white text-ink-2",
                        !s && c.status === "maintenance" && "bg-[#FEF2F2] text-[#912018]",
                        on && "outline-3 outline-offset-1 outline-navy",
                      )}
                    >
                      {b?.status === "checked_in" ? "✓ " : ""}
                      {label}
                    </button>
                  );
                })}
              </Row>
            ))}
          </div>
        </div>

        <div className="flex flex-[1_1_300px] flex-col gap-4">
          <section aria-labelledby="slotdetail" className="flex flex-col gap-3.5 rounded-[18px] bg-navy p-5.5 text-cream">
            <h2 id="slotdetail" className="text-[13px] font-extrabold tracking-[2px] text-lime">
              DETAIL SLOT
            </h2>
            {!sel || !selCourt ? (
              <p className="text-mist">Pilih satu kotak di grid.</p>
            ) : (
              <>
                <div>
                  <div className="display text-2xl leading-tight">{courtLabel(db, selCourt.id)}</div>
                  <div className="font-semibold text-mist">
                    {fmtDateLong(date, false)} · {selBooking ? fmtRange(selBooking.startHour, selBooking.durationMin) : fmtRange(sel.hour, 60)}
                  </div>
                </div>
                <div className="rounded-xl bg-navy-2 px-3.5 py-3">
                  <div className="text-xs font-bold text-mist-2">STATUS</div>
                  <div className="font-extrabold">
                    {slot?.kind === "block" ? "Diblokir" : selBooking ? BOOKING_STATUS[selBooking.status].label : selCourt.status === "maintenance" ? "Lapangan maintenance" : "Kosong"}
                  </div>
                  <div className="text-[13px] text-mist">
                    {slot?.kind === "block"
                      ? `${slot.block.reason} · oleh ${slot.block.createdBy}. Tidak tampil di website.`
                      : selBooking
                        ? `${selBooking.customerName}${selBooking.customerPhone ? " · " + selBooking.customerPhone : ""} · ${selBooking.code} · ${rp(selBooking.total)}${selBooking.method ? " · " + METHOD_LABEL[selBooking.method] : ""}${selBooking.source === "walkin" ? " · walk-in" : ""}`
                        : selCourt.status === "maintenance"
                          ? "Tidak bisa dibooking sampai lapangan diaktifkan lagi."
                          : "Bisa dibooking pelanggan secara online."}
                  </div>
                  {selBooking?.affectedByMaintenance && <div className="mt-1 text-[13px] font-bold text-[#FDA29B]">Terdampak maintenance: pelanggan diminta pindah jadwal atau refund.</div>}
                </div>
                {!slot && selCourt.status === "active" && (
                  <div className="flex flex-col gap-2">
                    {mgr && (
                      <button type="button" onClick={() => setBlockOpen(true)} className={btn.danger}>
                        Blokir slot (maintenance / event)
                      </button>
                    )}
                    <button type="button" onClick={() => setWalkin(true)} className={btn.ghostDark}>
                      Buat booking manual (walk-in)
                    </button>
                  </div>
                )}
                {slot?.kind === "block" &&
                  (mgr ? (
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await unblockSlot(slot.block.id);
                        toast(r.ok ? "Blokir dibuka." : r.error, r.ok ? "ok" : "err");
                      }}
                      className={btn.lime}
                    >
                      Buka blokir
                    </button>
                  ) : (
                    <p className="text-[13px] text-mist">Hanya manajer yang bisa membuka blokir.</p>
                  ))}
                {selBooking && (
                  <div className="flex flex-col gap-2">
                    <Link href={`/admin/booking?q=${selBooking.code}&date=${selBooking.date}`} className={btn.lime}>
                      Buka detail booking
                    </Link>
                    {selBooking.status === "paid" && (
                      <button type="button" className={btn.ghostDark} onClick={() => setResched(true)}>
                        Pindahkan jadwal
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
          {mgr ? <PriceEditor key={JSON.stringify(db.priceRules)} rules={db.priceRules} /> : <PriceView rules={db.priceRules} />}
        </div>
      </div>
      <p className="text-xs text-ink-2">Grid diperbarui otomatis tiap 15 detik.</p>

      {sel && selCourt && walkin && <WalkInDialog courtId={selCourt.id} date={date} hour={sel.hour} onClose={() => setWalkin(false)} />}
      {sel && selCourt && blockOpen && <BlockDialog courtId={selCourt.id} date={date} hour={sel.hour} onClose={() => setBlockOpen(false)} />}
      {maintFor !== null && <MaintenanceDialog courtId={maintFor} onClose={() => setMaintFor(null)} />}
      {selBooking && resched && <RescheduleDialog booking={selBooking} open onClose={() => setResched(false)} asAdmin />}
    </>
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
    ["bg-[#DBE5FF]", "Booking online"],
    ["bg-[#E7EBF0]", "Walk-in"],
    ["bg-[#FEF3C7]", "Menunggu bayar"],
    ["striped-block border-[1.5px] border-[#FDA29B]", "Diblokir"],
  ];
  return (
    <div className="flex flex-wrap gap-3.5 text-[13px] font-bold">
      {items.map(([c, l]) => (
        <span key={l} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={cx("size-3.5 rounded", c)} />
          {l}
        </span>
      ))}
    </div>
  );
}

function WalkInDialog({ courtId, date, hour, onClose }: { courtId: number; date: string; hour: number; onClose: () => void }) {
  const db = useDb()!;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [dur, setDur] = useState<60 | 90 | 120>(60);
  const [rackets, setRackets] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const court = db.courts.find((c) => c.id === courtId)!;
  const free = isRangeFree(db, courtId, date, hour, dur);
  const q = quote(court, date, hour, dur, rackets, db.priceRules, db.holidays, "cash");
  const save = async () => {
    if (name.trim().length < 2) return toast("Isi nama pemesan.", "err");
    const r = await createWalkIn({ courtId, date, startHour: hour, durationMin: dur, rackets, name: name.trim(), phone, method });
    if (!r.ok) return toast(r.error, "err");
    toast(`Booking ${r.data.code} dibuat.`);
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="Booking manual (walk-in)">
      <p className="text-sm text-ink-2">
        {courtLabel(db, courtId)} · {fmtDateLong(date, false)} · {fmtRange(hour, dur)}
      </p>
      <Field label="Nama pemesan" id="wn">
        <input id="wn" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} autoFocus />
      </Field>
      <Field label="Nomor HP (opsional)" id="wp">
        <input id="wp" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} type="tel" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-bold">
          Durasi
          <select value={dur} onChange={(e) => setDur(Number(e.target.value) as 60 | 90 | 120)} className={cx(inputCls, "mt-1.5")}>
            {DURATIONS.map((d) => (
              <option key={d} value={d}>
                {d} menit
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-bold">
          Raket
          <select value={rackets} onChange={(e) => setRackets(Number(e.target.value))} className={cx(inputCls, "mt-1.5")}>
            {Array.from({ length: MAX_RACKETS + 1 }, (_, i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="text-sm font-bold">
        Dibayar dengan
        <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className={cx(inputCls, "mt-1.5")}>
          <option value="cash">Tunai di kasir</option>
          <option value="qris">QRIS di kasir</option>
        </select>
      </label>
      {!free && (
        <p role="alert" className="text-sm font-bold text-[#B42318]">
          Durasi ini bentrok dengan booking atau blokir berikutnya.
        </p>
      )}
      <div className="flex items-center justify-between rounded-xl bg-admin-bg px-4 py-3">
        <span className="font-bold">Total</span>
        <span className="text-xl font-black">{rp(q.subtotal)}</span>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className={btn.quiet} onClick={onClose}>
          Batal
        </button>
        <button type="button" className={btn.navy} disabled={!free} onClick={save}>
          Simpan booking (lunas)
        </button>
      </div>
    </Modal>
  );
}

function BlockDialog({ courtId, date, hour, onClose }: { courtId: number; date: string; hour: number; onClose: () => void }) {
  const db = useDb()!;
  const [reason, setReason] = useState("Maintenance");
  const [hours, setHours] = useState(1);
  const save = async () => {
    let done = 0;
    for (let i = 0; i < hours; i++) {
      const r = await blockSlot(courtId, date, hour + i, reason.trim() || "Diblokir");
      if (r.ok) done++;
    }
    toast(done === hours ? `${done} slot diblokir.` : `${done} dari ${hours} slot diblokir; sisanya sudah terisi.`, done === hours ? "ok" : "info");
    onClose();
  };
  const maxHours = HOURS.filter((h) => h >= hour).length;
  return (
    <Modal open onClose={onClose} title="Blokir slot">
      <p className="text-sm text-ink-2">
        {courtLabel(db, courtId)} · {fmtDateLong(date, false)} mulai {fmtHour(hour)}. Slot yang diblokir tidak bisa dibooking di website.
      </p>
      <Field label="Alasan" id="br">
        <input id="br" value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} list="block-reasons" />
        <datalist id="block-reasons">
          <option value="Maintenance" />
          <option value="Turnamen / event" />
          <option value="Kelas pelatih" />
          <option value="Perbaikan lampu" />
        </datalist>
      </Field>
      <label className="text-sm font-bold">
        Jumlah jam
        <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className={cx(inputCls, "mt-1.5")}>
          {Array.from({ length: Math.min(8, maxHours) }, (_, i) => (
            <option key={i} value={i + 1}>
              {i + 1} jam ({fmtRange(hour, (i + 1) * 60)})
            </option>
          ))}
        </select>
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" className={btn.quiet} onClick={onClose}>
          Batal
        </button>
        <button type="button" className={btn.danger} onClick={save}>
          Blokir
        </button>
      </div>
    </Modal>
  );
}

function MaintenanceDialog({ courtId, onClose }: { courtId: number; onClose: () => void }) {
  const db = useDb()!;
  const court = db.courts.find((c) => c.id === courtId)!;
  const now = useNow(60_000);
  const affected = now ? db.bookings.filter((b) => b.courtId === courtId && b.status === "paid" && b.date >= todayWIB(now)) : [];
  return (
    <Modal open onClose={onClose} title={`${court.name} ke maintenance?`}>
      <p className="text-ink-2">
        Lapangan ditutup dari website sampai diaktifkan lagi. <strong className="text-navy">{affected.length} booking lunas</strong> akan ditandai, dan pelanggannya diberi opsi pindah jadwal atau refund penuh.
      </p>
      {affected.length > 0 && (
        <ul className="max-h-48 overflow-auto rounded-xl bg-admin-bg p-3 text-sm">
          {affected.slice(0, 12).map((b) => (
            <li key={b.id} className="py-0.5">
              {b.code} · {fmtDateLong(b.date, false)} {fmtRange(b.startHour, b.durationMin)} · {b.customerName}
            </li>
          ))}
          {affected.length > 12 && <li className="py-0.5 text-ink-2">dan {affected.length - 12} lainnya</li>}
        </ul>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className={btn.quiet} onClick={onClose}>
          Batal
        </button>
        <button
          type="button"
          className={btn.danger}
          onClick={async () => {
            const r = await setCourtStatus(courtId, "maintenance");
            if (!r.ok) return toast(r.error, "err");
            toast(`${court.name} maintenance. ${r.data.affected} booking terdampak ditandai untuk pindah jadwal atau refund.`);
            onClose();
          }}
        >
          Ubah ke maintenance
        </button>
      </div>
    </Modal>
  );
}

const PRICE_ROWS: { type: CourtType; label: string }[] = [
  { type: "panoramic", label: "Panoramic" },
  { type: "outdoor", label: "Outdoor" },
];

function PriceEditor({ rules }: { rules: PriceRule[] }) {
  const [vals, setVals] = useState(() => Object.fromEntries(rules.map((r) => [`${r.courtType}-${r.kind}`, r.pricePerHour.toLocaleString("id-ID")])));
  const parse = (s: string) => Number(s.replace(/\D/g, ""));
  const dirty = rules.some((r) => parse(vals[`${r.courtType}-${r.kind}`]) !== r.pricePerHour);
  const save = async () => {
    const next = rules.map((r) => ({ ...r, pricePerHour: parse(vals[`${r.courtType}-${r.kind}`]) }));
    if (next.some((r) => r.pricePerHour < 50_000)) return toast("Harga minimal Rp50.000 per jam.", "err");
    const r = await updatePrices(next);
    toast(r.ok ? "Harga disimpan. Berlaku untuk checkout baru; booking lama tetap harga lama." : r.error, r.ok ? "ok" : "err");
  };
  return (
    <section aria-labelledby="harga" className={`${card} flex flex-col gap-3`}>
      <h2 id="harga" className="text-lg font-extrabold">
        Harga per jam
      </h2>
      <div className="grid grid-cols-[1fr_1fr_1fr] items-center gap-2 text-sm">
        <span />
        <span className="font-bold text-ink-2">Biasa</span>
        <span className="font-bold text-ink-2">Sibuk</span>
        {PRICE_ROWS.map((row) => (
          <PriceRow key={row.type} row={row} vals={vals} setVals={setVals} />
        ))}
      </div>
      <div className="text-[13px] text-ink-2">Jam sibuk: Senin–Jumat mulai 17.00, Sabtu, Minggu, dan libur nasional.</div>
      <button type="button" className={btn.navy} disabled={!dirty} onClick={save}>
        Simpan harga
      </button>
    </section>
  );
}

function PriceRow({ row, vals, setVals }: { row: { type: CourtType; label: string }; vals: Record<string, string>; setVals: React.Dispatch<React.SetStateAction<Record<string, string>>> }) {
  return (
    <>
      <span className="font-bold">{row.label}</span>
      {(["regular", "peak"] as PriceKind[]).map((k) => {
        const key = `${row.type}-${k}`;
        return (
          <input
            key={k}
            aria-label={`Harga ${row.label} jam ${k === "peak" ? "sibuk" : "biasa"}`}
            inputMode="numeric"
            value={vals[key]}
            onChange={(e) => {
              const n = Number(e.target.value.replace(/\D/g, ""));
              setVals((v) => ({ ...v, [key]: n ? n.toLocaleString("id-ID") : "" }));
            }}
            className="min-h-10.5 w-full rounded-[10px] border-[1.5px] border-line-2 px-2.5 text-sm font-semibold"
          />
        );
      })}
    </>
  );
}

function PriceView({ rules }: { rules: PriceRule[] }) {
  const get = (t: CourtType, k: PriceKind) => rules.find((r) => r.courtType === t && r.kind === k)?.pricePerHour ?? 0;
  return (
    <section className={`${card} flex flex-col gap-2 text-sm`}>
      <h2 className="text-lg font-extrabold">Harga per jam</h2>
      {PRICE_ROWS.map((r) => (
        <div key={r.type} className="flex justify-between">
          <span className="font-bold">{r.label}</span>
          <span>
            {rp(get(r.type, "regular"))} / {rp(get(r.type, "peak"))}
          </span>
        </div>
      ))}
      <p className="text-[13px] text-ink-2">Hanya manajer yang bisa mengubah harga.</p>
    </section>
  );
}
