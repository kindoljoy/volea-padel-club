import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { Logo } from "@/components/ui/primitives";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk" };

export default function LoginPage() {
  return (
    <div className="flex min-h-dvh flex-wrap">
      <div className="relative flex flex-[1_1_440px] flex-col justify-between gap-10 overflow-hidden bg-navy p-8 text-cream sm:p-12">
        <Link href="/" className="text-cream">
          <Logo size={30} className="text-2xl" />
        </Link>
        <div className="relative z-10">
          <h1 className="display mb-5 text-5xl leading-[0.95] tracking-[-2px] sm:text-[68px]">
            Satu akun,
            <br />
            <span className="text-lime">semua</span>
            <br />
            jadwalmu.
          </h1>
          <ul className="flex flex-col gap-3 text-[17px] text-mist">
            {["E-tiket dan riwayat booking tersimpan", "Checkout lebih cepat, data terisi otomatis", "Masuk tanpa kata sandi, cukup kode dari email"].map((t) => (
              <li key={t} className="flex items-center gap-2.5">
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#D4F53C" strokeWidth="2.5">
                  <path d="M5 12l5 5 9-10" />
                </svg>
                {t}
              </li>
            ))}
          </ul>
        </div>
        <svg aria-hidden="true" viewBox="0 0 300 420" className="absolute -bottom-20 -right-15 w-[300px] -rotate-14 opacity-35">
          <rect x="10" y="10" width="280" height="400" rx="14" fill="#1D4ED8" />
          <line x1="10" y1="210" x2="290" y2="210" stroke="#F5F7F2" strokeWidth="5" />
          <rect x="30" y="30" width="240" height="360" fill="none" stroke="#F5F7F2" strokeWidth="3" />
          <line x1="150" y1="80" x2="150" y2="340" stroke="#F5F7F2" strokeWidth="3" />
        </svg>
        <p className="relative z-10 m-0 text-[13px] text-mist-2">© 2026 Volea Padel Club · Proyek portofolio, usaha fiktif</p>
      </div>
      <div className="flex flex-[1_1_440px] items-center justify-center px-6 py-12 sm:px-8">
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
