"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { CompactHeader, DemoBar, SiteFooter } from "@/components/site/site-header";
import { Spinner } from "@/components/ui/primitives";
import { useCustomer, useDb, useMounted } from "@/lib/hooks";
import { MyBookings } from "@/components/site/my-bookings";

export default function MyBookingsPage() {
  const db = useDb();
  const mounted = useMounted();
  const user = useCustomer(db);
  const router = useRouter();
  useEffect(() => {
    if (db && mounted && !user) router.replace("/masuk?next=/booking-saya");
  }, [db, mounted, user, router]);
  if (!db || !user) return <Spinner />;
  return (
    <div className="min-h-dvh">
      <DemoBar />
      <CompactHeader />
      <section className="bg-navy text-cream">
        <div className="mx-auto max-w-[1240px] px-5 pb-10 pt-10 sm:px-8">
          <h1 className="display text-5xl leading-[0.95] tracking-[-2px] sm:text-[64px]">
            Booking <span className="text-lime">saya</span>
          </h1>
          <p className="mt-3 text-mist">
            Halo {user.name.split(" ")[0]}. Mau main lagi?{" "}
            <Link href="/#booking" className="font-bold text-lime underline">
              Cek jadwal kosong
            </Link>
          </p>
        </div>
      </section>
      <MyBookings heading={false} />
      <SiteFooter />
    </div>
  );
}
