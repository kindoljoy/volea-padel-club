"use client";
import { useState } from "react";
import { Chip, PageHead } from "@/components/admin/admin-shell";
import { fmtStamp } from "@/lib/dates";
import { useDb } from "@/lib/hooks";

export default function AuditLogPage() {
  const db = useDb()!;
  const actions = [...new Set(db.auditLogs.map((a) => a.action))];
  const [f, setF] = useState<string | null>(null);
  const rows = db.auditLogs.filter((a) => !f || a.action === f);
  return (
    <>
      <PageHead kicker="Siapa mengubah apa" title="Log aktivitas" />
      <div role="group" aria-label="Filter aksi" className="flex flex-wrap gap-1.5">
        <Chip on={!f} onClick={() => setF(null)}>
          Semua
        </Chip>
        {actions.map((a) => (
          <Chip key={a} on={f === a} onClick={() => setF(a)}>
            {a}
          </Chip>
        ))}
      </div>
      <div className="overflow-x-auto rounded-[18px] border border-line bg-white">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr className="bg-[#F8FAFC] text-left text-ink-2">
              {["Waktu", "Oleh", "Aksi", "Objek", "Detail"].map((h) => (
                <th key={h} className="px-4 py-3.5 font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="border-t border-[#EEF1F5]">
                <td className="whitespace-nowrap px-4 py-3 text-ink-2">{fmtStamp(a.createdAt)}</td>
                <td className="px-4 py-3 font-bold">{a.userName}</td>
                <td className="px-4 py-3">{a.action}</td>
                <td className="px-4 py-3">{a.object}</td>
                <td className="px-4 py-3 text-ink-2">{a.detail || "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <div className="p-10 text-center text-ink-2">Belum ada aktivitas.</div>}
      </div>
    </>
  );
}
