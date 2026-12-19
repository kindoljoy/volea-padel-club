import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { ToastHost } from "@/components/ui/toast";
import "./globals.css";

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: { default: "Volea Padel Club – Booking Lapangan Padel", template: "%s – Volea Padel Club" },
  description: "Lihat jadwal kosong secara langsung, pilih lapangan, bayar online, langsung dapat e-tiket.",
};

export const viewport: Viewport = { themeColor: "#0b1b33" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${archivo.variable} antialiased`}>
      <body className="min-h-dvh font-sans leading-normal">
        {children}
        <ToastHost />
      </body>
    </html>
  );
}
