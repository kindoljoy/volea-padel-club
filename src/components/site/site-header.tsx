"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { Logo, btn } from "@/components/ui/primitives";
import { useCustomer, useDb } from "@/lib/hooks";
import { initials } from "@/lib/format";
import { logoutCustomer } from "@/lib/store";

export function DemoBar() {
  return (
    <div className="no-print bg-lime px-4 py-1.5 text-center text-[13px] font-bold text-navy">
      Mode demo · semua data dummy · pembayaran sandbox, tanpa uang sungguhan
    </div>
  );
}

export function AccountMenu({ dark = true }: { dark?: boolean }) {
  const db = useDb();
  const user = useCustomer(db);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const linkCls = dark ? "text-cream" : "text-navy";
  if (!db) return <div className="h-11 w-40" aria-hidden="true" />;
  if (!user)
    return (
      <div className="flex items-center gap-2">
        <Link href="/masuk" className={`px-4 py-3 text-[15px] font-bold ${linkCls}`}>
          Masuk
        </Link>
        <Link href="/masuk?next=/booking-saya" className={`hidden rounded-full border-[1.5px] border-navy-line px-4 py-2.5 text-[15px] font-bold sm:inline-block ${linkCls}`}>
          Booking Saya
        </Link>
      </div>
    );
  return (
    <div className="relative flex items-center gap-2">
      <Link href="/booking-saya" className={`hidden rounded-full border-[1.5px] border-navy-line px-4 py-2.5 text-[15px] font-bold sm:inline-block ${linkCls}`}>
        Booking Saya
      </Link>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Akun ${user.name}`}
        className="grid size-11 place-items-center rounded-full bg-court font-extrabold text-cream"
      >
        {initials(user.name)}
      </button>
      {open && (
        <div className="absolute right-0 top-13 z-50 w-56 rounded-2xl bg-white p-2 text-navy shadow-xl ring-1 ring-line">
          <div className="px-3 py-2">
            <div className="font-extrabold">{user.name}</div>
            <div className="truncate text-[13px] text-ink-2">{user.email}</div>
          </div>
          <Link href="/booking-saya" className="block rounded-xl px-3 py-2.5 font-bold hover:bg-admin-bg" onClick={() => setOpen(false)}>
            Booking saya
          </Link>
          <button
            type="button"
            className="block w-full rounded-xl px-3 py-2.5 text-left font-bold text-[#B42318] hover:bg-admin-bg"
            onClick={async () => {
              setOpen(false);
              await logoutCustomer();
              router.push("/");
            }}
          >
            Keluar
          </button>
        </div>
      )}
    </div>
  );
}

export function HomeHeader() {
  const [open, setOpen] = useState(false);
  const links = [
    ["#booking", "Booking"],
    ["#openmatch", "Open Match"],
    ["#lapangan", "Lapangan"],
    ["#galeri", "Galeri"],
    ["#lokasi", "Lokasi"],
  ];
  return (
    <header className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
      <Link href="/" className="text-cream no-underline">
        <Logo size={30} className="text-2xl" />
      </Link>
      <nav aria-label="Menu utama" className="hidden gap-7 text-[15px] font-semibold lg:flex">
        {links.map(([href, label]) => (
          <a key={href} href={href} className="text-cream hover:text-lime">
            {label}
          </a>
        ))}
      </nav>
      <div className="flex items-center gap-2">
        <AccountMenu />
        <a href="#booking" className={`${btn.lime} hidden md:inline-flex`}>
          Booking Lapangan
        </a>
        <button type="button" className="grid size-11 place-items-center text-cream lg:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? <X /> : <Menu />}
        </button>
      </div>
      {open && (
        <nav aria-label="Menu utama (mobile)" className="flex w-full flex-col gap-1 lg:hidden">
          {links.map(([href, label]) => (
            <a key={href} href={href} onClick={() => setOpen(false)} className="rounded-xl px-3 py-3 font-bold text-cream hover:bg-navy-2">
              {label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}

export function CompactHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="bg-navy text-cream">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-5 px-5 py-5 sm:px-8">
        <Link href="/" className="text-cream">
          <Logo />
        </Link>
        {children}
        {!children && (
          <div className="flex items-center gap-3">
            <Link href="/#booking" className={btn.lime}>
              Booking baru
            </Link>
            <AccountMenu />
          </div>
        )}
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="bg-navy">
      <div className="mx-auto max-w-[1240px] border-t border-navy-line px-5 py-7 text-[13px] text-mist-2 sm:px-8">
        © 2026 Volea Padel Club · Proyek portofolio, usaha fiktif ·{" "}
        <Link href="/admin/login" className="text-mist-2 underline">
          Masuk admin
        </Link>
      </div>
    </footer>
  );
}
