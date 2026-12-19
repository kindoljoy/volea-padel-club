"use client";
import { UnsplashImage } from "@/components/ui/unsplash-image";
import { useDb } from "@/lib/hooks";
import { COURT_PHOTOS, authorUrl } from "@/lib/photos";
import { hourlyRate } from "@/lib/pricing";
import type { CourtType } from "@/lib/types";

const INFO: Record<CourtType, { title: string; body: string; tint: string }> = {
  panoramic: {
    title: "Panoramic indoor · Court 1–2",
    body: "Dinding kaca penuh tanpa tiang, atap tinggi, lampu LED anti-silau. Tetap main saat hujan.",
    tint: "bg-court",
  },
  outdoor: {
    title: "Outdoor · Court 3–4",
    body: "Rumput sintetis biru, angin sore yang segar. Pilihan hemat untuk latihan rutin.",
    tint: "bg-[#2F7A4A]",
  },
};

export function PriceCards() {
  const db = useDb();
  return (
    <div className="grid gap-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
      {(["panoramic", "outdoor"] as CourtType[]).map((t) => {
        const i = INFO[t];
        const reg = db ? hourlyRate(t, false, db.priceRules) : null;
        const peak = db ? hourlyRate(t, true, db.priceRules) : null;
        return (
          <div key={t} className="overflow-hidden rounded-[28px] bg-white">
            <div className={`${i.tint} relative aspect-video`}>
              <UnsplashImage photo={COURT_PHOTOS[t]} sizes="(min-width: 1240px) 600px, (min-width: 700px) 50vw, 100vw" className="object-cover" />
              <a
                href={authorUrl(COURT_PHOTOS[t])}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute bottom-2 right-2 rounded-full bg-navy/70 px-2.5 py-1 text-[11px] font-semibold text-cream backdrop-blur-sm hover:bg-navy"
              >
                Foto: {COURT_PHOTOS[t].author} / Unsplash
              </a>
            </div>
            <div className="flex flex-col gap-3 p-6.5">
              <h3 className="display m-0 text-[26px]">{i.title}</h3>
              <p className="m-0 text-ink-2">{i.body}</p>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl bg-cream p-3.5">
                  <div className="text-[13px] font-bold text-ink-2">Jam biasa</div>
                  <div className="text-[22px] font-black">
                    {reg === null ? "…" : `Rp${reg / 1000}rb`}
                    <span className="text-[13px] font-semibold">/jam</span>
                  </div>
                </div>
                <div className="rounded-2xl bg-peak p-3.5">
                  <div className="text-[13px] font-bold text-peak-ink">Jam sibuk</div>
                  <div className="text-[22px] font-black">
                    {peak === null ? "…" : `Rp${peak / 1000}rb`}
                    <span className="text-[13px] font-semibold">/jam</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
