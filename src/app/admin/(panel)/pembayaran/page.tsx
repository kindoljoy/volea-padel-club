"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Download, Printer, Search } from "lucide-react";
import { Chip, PageHead, Segmented, card, useAdminUser } from "@/components/admin/admin-shell";
import { Modal } from "@/components/ui/modal";
import { Badge, Field, btn, inputCls } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { METHOD_LABEL } from "@/lib/config";
import { addDays, dow, epochToWIBDate, fmtDateLong, fmtRange, fmtStamp, todayWIB, toEpoch } from "@/lib/dates";
import { cx, rp, rpJt } from "@/lib/format";
import { useDb, useNow } from "@/lib/hooks";
import { courtLabel, refundPayment } from "@/lib/store";
import { PERIODS, byMethod, rangeFor, revenue, type Period } from "@/lib/reports";
import { PAYMENT_STATUS } from "@/lib/status";
import type { Db, Payment } from "@/lib/types";

const STATUS_FILTERS = [
  { id: "all", label: "Semua", match: () => true },
  { id: "paid", label: "Lunas", match: (p: Payment) => p.status === "paid" },
  { id: "pending", label: "Menunggu", match: (p: Payment) => p.status === "pending" },
  { id: "failed", label: "Gagal", match: (p: Payment) => p.status === "failed" || p.status === "expired" },
  { id: "refund", label: "Refund", match: (p: Payment) => p.status === "refunded" || p.status === "partial_refund" },
] as const;

export default function PaymentsPage() {
  return (
    <Suspense>
      <Report />
    </Suspense>
  );
}

function Report() {
  const db = useDb()!;
  const now = useNow(30_000);
  const params = useSearchParams();
  const [p, setP] = useState<Period>(params.get("q") ? "30d" : "7d");
  const [f, setF] = useState<string>("all");
  const [q, setQ] = useState(params.get("q") ?? "");
  const [limit, setLimit] = useState(25);
  const [detail, setDetail] = useState<string | null>(null);
  if (!now) return null;
  const today = todayWIB(now);
  const r = rangeFor(p, today);
  const rev = revenue(db, r);
  const methods = byMethod(db, r);
  const maxShare = Math.max(...methods.map((m) => m.share), 0.01);

  // Settlement: weekly on Monday 10.00 (dummy schedule).
  const lastMonday = addDays(today, -((dow(today) + 6) % 7));
  const settleFrom = toEpoch(lastMonday, 10) <= now ? lastMonday : addDays(lastMonday, -7);
  const settle = revenue(db, { from: settleFrom, to: today, days: 1 });
  const prevSettle = revenue(db, { from: addDays(settleFrom, -7), to: addDays(settleFrom, -1), days: 7 });
  const pending = db.payments.filter((x) => x.status === "pending").reduce((s, x) => s + x.gross, 0);

  const query = q.trim().toLowerCase();
  const filter = STATUS_FILTERS.find((x) => x.id === f) ?? STATUS_FILTERS[0];
  const all = db.payments
    .filter((x) => {
      const d = epochToWIBDate(x.paidAt ?? x.createdAt);
      if (d < r.from || d > r.to) return false;
      if (!query) return true;
      const b = db.bookings.find((y) => y.id === x.bookingId);
      return x.orderId.toLowerCase().includes(query) || b?.code.toLowerCase().includes(query) || b?.customerName.toLowerCase().includes(query);
    })
    .sort((a, b) => (b.paidAt ?? b.createdAt) - (a.paidAt ?? a.createdAt));
  const rows = all.filter(filter.match);

  const rangeLabel = p === "today" ? `Hari ini · ${fmtDateLong(today)}` : `${fmtDateLong(r.from, false)} – ${fmtDateLong(r.to)}`;
  const cards = [
    { label: "Pendapatan kotor", value: rpJt(rev.gross), note: `${rev.count} transaksi masuk`, hi: false },
    { label: "Biaya payment gateway", value: rpJt(rev.fees), note: "Dipotong otomatis oleh Midtrans", hi: false },
    { label: "Refund", value: rpJt(rev.refundTotal), note: `${rev.refundCount} refund diproses`, hi: false },
    { label: "Pendapatan bersih", value: rpJt(rev.net), note: "Setelah biaya & refund", hi: true },
  ];

  return (
    <>
      <PageHead kicker={rangeLabel} title="Laporan pembayaran">
        <div className="no-print flex flex-wrap items-center gap-2.5">
          <Segmented label="Periode" value={p} onChange={(v) => (setP(v), setLimit(25))} options={PERIODS} />
          <button type="button" className={btn.outline} onClick={() => exportCsv(db, rows, rangeLabel)}>
            <Download size={16} aria-hidden="true" /> Ekspor Excel
          </button>
          <button type="button" className={btn.outline} onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" /> Ekspor PDF
          </button>
        </div>
      </PageHead>

      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
        {cards.map((c) => (
          <div key={c.label} className={cx("rounded-[18px] border p-5", c.hi ? "border-lime bg-lime" : "border-line bg-white")}>
            <div className="text-sm font-bold opacity-85">{c.label}</div>
            <div className="my-1 whitespace-nowrap text-[clamp(22px,2.4vw,30px)] font-black">{c.value}</div>
            <div className="text-[13px] font-semibold opacity-85">{c.note}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-4">
        <section aria-labelledby="metode" className={`${card} flex flex-[1_1_320px] flex-col gap-3.5`}>
          <h2 id="metode" className="text-lg font-extrabold">
            Per metode pembayaran
          </h2>
          {methods.length === 0 && <p className="text-sm text-ink-2">Belum ada transaksi di periode ini.</p>}
          {methods.map((m, i) => (
            <div key={m.method}>
              <div className="mb-1.5 flex justify-between text-sm">
                <span className="font-bold">
                  {METHOD_LABEL[m.method]} <span className="font-normal text-ink-2">· {m.count} trx</span>
                </span>
                <span>
                  <strong>{rpJt(m.amount)}</strong> · {Math.round(m.share * 100)}%
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-[#EEF1F5]">
                <div className="h-full rounded-full" style={{ width: `${(m.share / maxShare) * 100}%`, background: i === 0 ? "#1D4ED8" : "#9DB4F5" }} />
              </div>
            </div>
          ))}
        </section>
        <section aria-labelledby="cair" className="flex flex-[1_1_320px] flex-col gap-3 rounded-[18px] bg-navy p-5.5 text-cream">
          <h2 id="cair" className="text-lg font-extrabold">
            Pencairan dana
          </h2>
          <div className="rounded-2xl bg-navy-2 p-4">
            <div className="text-[13px] font-bold text-mist-2">SALDO SIAP DICAIRKAN</div>
            <div className="text-[30px] font-black text-lime">{rpJt(settle.net)}</div>
            <div className="text-[13px] text-mist">Otomatis ke BCA •••• 1234 setiap Senin pukul 10.00</div>
          </div>
          <div className="flex justify-between text-sm text-mist">
            <span>Pencairan terakhir</span>
            <span>
              {fmtDateLong(settleFrom, false)} · {rpJt(prevSettle.net)}
            </span>
          </div>
          <div className="flex justify-between text-sm text-mist">
            <span>Dana tertahan (menunggu)</span>
            <span>{rpJt(pending)}</span>
          </div>
          <p className="text-xs text-mist-2">Biaya gateway: QRIS 0,7%, VA Rp4.000/transaksi, e-wallet 1,5% (angka sandbox). QRIS tidak dibebankan ke pelanggan.</p>
        </section>
      </div>

      <section aria-labelledby="trx" className="rounded-[18px] border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-1.5 pt-4.5">
          <h2 id="trx" className="text-lg font-extrabold">
            Transaksi
          </h2>
          <div className="no-print flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <label htmlFor="cari-trx" className="sr-only">
                Cari transaksi
              </label>
              <Search size={16} aria-hidden="true" className="absolute left-3 top-3.5 text-ink-2" />
              <input id="cari-trx" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ID, kode, nama" className={cx(inputCls, "min-h-11 w-48 border-line pl-9 text-sm")} />
            </div>
            {STATUS_FILTERS.map((x) => (
              <Chip key={x.id} on={x.id === f} onClick={() => setF(x.id)}>
                {x.label} <span className="opacity-70">{all.filter(x.match).length}</span>
              </Chip>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-ink-2">
                {["Waktu", "ID transaksi", "Pemesan · booking", "Metode", "Jumlah", "Biaya", "Status", ""].map((h, i) => (
                  <th key={i} className={cx("px-5 py-3 font-bold", (h === "Jumlah" || h === "Biaya") && "text-right")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((x) => {
                const b = db.bookings.find((y) => y.id === x.bookingId)!;
                const st = PAYMENT_STATUS[x.status];
                return (
                  <tr key={x.id} className="border-t border-[#EEF1F5]">
                    <td className="whitespace-nowrap px-5 py-3 text-ink-2">{fmtStamp(x.paidAt ?? x.createdAt)}</td>
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-[13px] font-bold">{x.orderId}</td>
                    <td className="px-5 py-3">
                      <div className="font-bold">{b.openMatch ? "Open match" : b.customerName}</div>
                      <div className="text-[13px] text-ink-2">{b.code}</div>
                    </td>
                    <td className="px-5 py-3">{METHOD_LABEL[x.method]}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-extrabold">{rp(x.gross)}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-right text-ink-2">{x.gatewayFee ? rp(x.gatewayFee) : "–"}</td>
                    <td className="px-5 py-3">
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </td>
                    <td className="no-print px-5 py-3 text-right">
                      <button type="button" className="px-1 py-2 text-[13px] font-bold text-court" onClick={() => setDetail(x.id)}>
                        Detail
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF1F5] px-5 py-3.5 text-[13px] text-ink-2">
          <span>
            Menampilkan {Math.min(limit, rows.length)} dari {rows.length} transaksi. Semua angka adalah data contoh.
          </span>
          {rows.length > limit && (
            <button type="button" className={cx(btn.quiet, "no-print")} onClick={() => setLimit((l) => l + 50)}>
              Muat lebih banyak
            </button>
          )}
        </div>
      </section>

      {detail && <PaymentDetail paymentId={detail} onClose={() => setDetail(null)} />}
    </>
  );
}

function PaymentDetail({ paymentId, onClose }: { paymentId: string; onClose: () => void }) {
  const db = useDb()!;
  const admin = useAdminUser();
  const p = db.payments.find((x) => x.id === paymentId)!;
  const b = db.bookings.find((x) => x.id === p.bookingId)!;
  const refunds = db.refunds.filter((r) => r.paymentId === p.id);
  const refunded = refunds.reduce((s, r) => s + r.amount, 0);
  const max = p.gross - refunded;
  const [amount, setAmount] = useState(String(max));
  const [reason, setReason] = useState("");
  const canRefund = (p.status === "paid" || p.status === "partial_refund") && max > 0;
  const st = PAYMENT_STATUS[p.status];

  const submit = async () => {
    const n = Number(amount.replace(/\D/g, ""));
    if (!reason.trim()) return toast("Isi alasan refund.", "err");
    const r = await refundPayment(p.id, n, reason.trim());
    toast(r.ok ? `Refund ${rp(n)} diproses ke ${METHOD_LABEL[p.method]}.` : r.error, r.ok ? "ok" : "err");
    if (r.ok) onClose();
  };

  return (
    <Modal open onClose={onClose} title={`Transaksi ${p.orderId}`} wide>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        {[
          ["Pemesan", `${b.customerName}${b.customerEmail ? " · " + b.customerEmail : ""}`],
          ["Booking", `${b.code} · ${courtLabel(db, b.courtId)}`],
          ["Jadwal", `${fmtDateLong(b.date)} · ${fmtRange(b.startHour, b.durationMin)}`],
          ["Metode", METHOD_LABEL[p.method] + (p.vaNumber ? ` · ${p.vaNumber}` : "")],
          ["Jumlah", rp(p.gross)],
          ["Biaya gateway", rp(p.gatewayFee)],
          ["Dibayar", p.paidAt ? fmtStamp(p.paidAt) : "–"],
          ["Status", st.label],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs font-bold text-ink-2">{k}</dt>
            <dd className="font-bold">{v}</dd>
          </div>
        ))}
      </dl>
      {refunds.length > 0 && (
        <div className="rounded-xl bg-admin-bg p-3.5 text-sm">
          <div className="mb-1 font-extrabold">Riwayat refund</div>
          {refunds.map((r) => (
            <div key={r.id}>
              {fmtStamp(r.createdAt)} · {rp(r.amount)} · {r.reason} · oleh {r.processedBy}
            </div>
          ))}
        </div>
      )}
      {canRefund && (
        <div className="flex flex-col gap-3 border-t border-line pt-4">
          <div className="font-extrabold">Proses refund</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Jumlah (penuh atau sebagian)" id="ra" hint={`Maksimal ${rp(max)}`}>
              <input id="ra" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} className={inputCls} />
            </Field>
            <Field label="Alasan" id="rr">
              <input id="rr" value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} placeholder="Mis. lapangan bocor" />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className={btn.quiet} onClick={() => setAmount(String(max))}>
              Isi refund penuh
            </button>
            <button type="button" className={btn.navy} onClick={submit}>
              Proses refund
            </button>
          </div>
          <p className="text-xs text-ink-2">Tercatat di log aktivitas atas nama {admin.name}. Biaya gateway tidak dikembalikan oleh Midtrans.</p>
        </div>
      )}
    </Modal>
  );
}

function exportCsv(db: Db, rows: Payment[], label: string) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const head = ["Waktu", "ID transaksi", "Kode booking", "Pemesan", "Metode", "Jumlah kotor", "Biaya gateway", "Bersih", "Status"];
  const lines = rows.map((p) => {
    const b = db.bookings.find((x) => x.id === p.bookingId)!;
    return [fmtStamp(p.paidAt ?? p.createdAt), p.orderId, b.code, b.customerName, METHOD_LABEL[p.method], p.gross, p.gatewayFee, p.net, PAYMENT_STATUS[p.status].label].map(esc).join(";");
  });
  // Semicolon + BOM opens correctly in Excel with Indonesian locale.
  const csv = "\uFEFF" + [esc(`Laporan pembayaran Volea · ${label}`), head.map(esc).join(";"), ...lines].join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `laporan-pembayaran-${todayWIB()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast(`${rows.length} transaksi diekspor.`);
}
