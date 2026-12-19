"use client";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { dateParts, fmtDateLong } from "@/lib/dates";
import { rp } from "@/lib/format";

/** One series → no legend. Today is emphasised by lightness (navy), not hue alone. */
export function RevenueChart({ data }: { data: { date: string; gross: number }[] }) {
  const rows = data.map((d, i) => ({ ...d, jt: d.gross / 1_000_000, day: dateParts(d.date).dowShort, last: i === data.length - 1 }));
  return (
    <>
      <div className="h-[240px]" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 22, right: 4, bottom: 0, left: -18 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="#EEF1F5" />
            <XAxis dataKey="day" tickLine={false} axisLine={{ stroke: "#DDE3EA" }} tick={{ fill: "#4A5668", fontSize: 13, fontWeight: 700 }} />
            <YAxis tickLine={false} axisLine={false} tick={{ fill: "#4A5668", fontSize: 12 }} tickFormatter={(v: number) => v.toLocaleString("id-ID")} width={48} />
            <Tooltip
              cursor={{ fill: "#F1F4F8" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof rows)[number];
                return (
                  <div className="rounded-xl bg-navy px-3 py-2 text-sm text-cream shadow-lg">
                    <div className="font-bold">{fmtDateLong(p.date, false)}</div>
                    <div>{rp(p.gross)}</div>
                  </div>
                );
              }}
            />
            <Bar dataKey="jt" radius={[4, 4, 0, 0]} maxBarSize={56}>
              {rows.map((r) => (
                <Cell key={r.date} fill={r.last ? "#0B1B33" : "#5B82E8"} />
              ))}
              <LabelList dataKey="jt" position="top" formatter={(v) => Number(v).toLocaleString("id-ID", { maximumFractionDigits: 2 })} style={{ fill: "#0B1B33", fontSize: 12, fontWeight: 800 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Pendapatan kotor 7 hari terakhir</caption>
        <thead>
          <tr>
            <th>Tanggal</th>
            <th>Pendapatan</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.date}>
              <td>{fmtDateLong(r.date)}</td>
              <td>{rp(r.gross)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
