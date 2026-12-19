"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { CalendarDays, CreditCard, History, LayoutGrid, ListChecks, LogOut, Menu, RotateCcw, X } from "lucide-react";
import { Logo, Spinner } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { cx, initials } from "@/lib/format";
import { useAdmin, useDb, useMounted } from "@/lib/hooks";
import { logoutAdmin, resetDemoData } from "@/lib/store";
import type { User } from "@/lib/types";

const NAV = [
  { href: "/admin", label: "Ringkasan", icon: LayoutGrid, manager: true },
  { href: "/admin/ketersediaan", label: "Ketersediaan", icon: CalendarDays, manager: false },
  { href: "/admin/booking", label: "Booking & check-in", icon: ListChecks, manager: false },
  { href: "/admin/pembayaran", label: "Laporan pembayaran", icon: CreditCard, manager: true },
  { href: "/admin/log", label: "Log aktivitas", icon: History, manager: true },
];

const AdminCtx = createContext<User | null>(null);
export const useAdminUser = () => useContext(AdminCtx)!;
export const isManager = (u: User) => u.role === "manager";

export function AdminShell({ children }: { children: React.ReactNode }) {
  const db = useDb();
  const mounted = useMounted();
  const admin = useAdmin(db);
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const item = NAV.find((n) => (n.href === "/admin" ? path === "/admin" : path.startsWith(n.href)));
  const forbidden = !!admin && !!item?.manager && admin.role !== "manager";

  useEffect(() => {
    if (db && mounted && !admin) router.replace("/admin/login");
  }, [db, mounted, admin, router]);
  useEffect(() => {
    if (forbidden) router.replace("/admin/booking");
  }, [forbidden, router]);

  if (!db || !admin || forbidden) return <Spinner />;

  const nav = NAV.filter((n) => !n.manager || admin.role === "manager");
  return (
    <AdminCtx.Provider value={admin}>
      <div className="flex min-h-dvh flex-col bg-admin-bg leading-snug text-navy md:flex-row">
        <div className="no-print flex items-center justify-between bg-navy px-4 py-3 text-cream md:hidden">
          <Logo admin />
          <button type="button" aria-label="Menu" aria-expanded={open} className="grid size-11 place-items-center" onClick={() => setOpen((o) => !o)}>
            {open ? <X /> : <Menu />}
          </button>
        </div>
        <aside className={cx("no-print flex-col gap-7 bg-navy px-4 py-6 text-cream md:sticky md:top-0 md:flex md:h-dvh md:w-[232px] md:flex-none", open ? "flex" : "hidden")}>
          <Link href={nav[0].href} className="hidden px-2 text-cream md:block">
            <Logo admin />
          </Link>
          <nav aria-label="Menu admin" className="flex flex-col gap-1 text-[15px] font-bold">
            {nav.map((n) => {
              const on = n === item;
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={on ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className={cx("flex items-center gap-3 rounded-xl p-3", on ? "bg-navy-2 text-lime" : "text-mist hover:bg-navy-2")}
                >
                  <n.icon size={20} aria-hidden="true" />
                  {n.label}
                </Link>
              );
            })}
          </nav>
          <div className="mt-auto flex flex-col gap-2">
            {db.demo && admin.role === "manager" && (
              <button
                type="button"
                className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[13px] font-bold text-mist-2 hover:bg-navy-2"
                onClick={async () => {
                  if (!confirm("Reset semua data demo ke kondisi awal? Semua sesi akan keluar.")) return;
                  const r = await resetDemoData();
                  if (!r.ok) return toast(r.error, "err");
                  toast("Data demo direset.");
                  router.replace("/admin/login");
                }}
              >
                <RotateCcw size={16} aria-hidden="true" /> Reset data demo
              </button>
            )}
            <div className="flex items-center gap-2.5 rounded-2xl bg-navy-2 p-3">
              <span className="grid size-10 flex-none place-items-center rounded-full bg-lime font-black text-navy">{initials(admin.name)}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-extrabold">{admin.name}</div>
                <div className="text-xs text-mist-2">{admin.role === "manager" ? "Manajer lapangan" : "Staf meja depan"}</div>
              </div>
              <button
                type="button"
                aria-label="Keluar"
                className="grid size-10 place-items-center rounded-full hover:bg-navy"
                onClick={async () => {
                  await logoutAdmin();
                  router.replace("/admin/login");
                }}
              >
                <LogOut size={18} />
              </button>
            </div>
          </div>
        </aside>
        <main className="flex min-w-0 flex-1 flex-col gap-5 px-5 pb-14 pt-7 sm:px-10 sm:pt-8">{children}</main>
      </div>
    </AdminCtx.Provider>
  );
}

export function PageHead({ kicker, title, children }: { kicker: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="text-sm font-bold text-ink-2">{kicker}</div>
        <h1 className="display text-[32px] tracking-tight sm:text-[40px]">{title}</h1>
      </div>
      {children}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-full border border-line bg-white p-1">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)} className={cx("min-h-10 cursor-pointer rounded-full px-4 text-sm font-extrabold", o.id === value ? "bg-navy text-lime" : "text-navy")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cx("min-h-11 cursor-pointer rounded-full border-[1.5px] px-3.5 text-sm font-bold", on ? "border-navy bg-navy text-lime" : "border-line bg-white text-navy hover:border-line-2")}>
      {children}
    </button>
  );
}

export const card = "rounded-[18px] border border-line bg-white p-5.5";
