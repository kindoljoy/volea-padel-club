import { BookingSection } from "@/components/site/booking-section";
import { Gallery } from "@/components/site/gallery";
import { OpenMatches } from "@/components/site/open-matches";
import { PriceCards } from "@/components/site/price-cards";
import { DemoBar, HomeHeader, SiteFooter } from "@/components/site/site-header";
import { CLUB, RACKET_PRICE } from "@/lib/config";
import { rp } from "@/lib/format";

export default function HomePage() {
  return (
    <>
      <DemoBar />
      <section id="beranda" className="overflow-hidden bg-navy text-cream">
        <HomeHeader />
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-12 px-5 pb-22 pt-8 sm:px-8 sm:pt-10">
          <div className="min-w-0 flex-[999_1_520px]">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-navy-line px-3.5 py-1.5 text-sm font-semibold text-mist">
              <span aria-hidden="true" className="size-2 rounded-full bg-lime" />4 lapangan · Jakarta Selatan · buka 07.00–23.00
            </p>
            <h1 className="display m-0 text-[56px] leading-[0.92] tracking-[-2px] sm:text-[92px] sm:tracking-[-3px]">
              Main padel,
              <br />
              <span className="text-lime">bukan</span> antre
              <br />
              booking.
            </h1>
            <p className="mb-9 mt-7 max-w-[520px] text-[19px] text-mist">
              Lihat jadwal kosong secara langsung, pilih lapangan, bayar, selesai. Kurang dari dua menit, tanpa chat admin.
            </p>
            <div className="flex flex-wrap gap-3.5">
              <a href="#booking" className="rounded-full bg-lime px-7.5 py-4 font-extrabold text-navy">
                Cek Jadwal Kosong
              </a>
              <a href="#openmatch" className="rounded-full border-[1.5px] border-navy-mute px-7 py-4 font-bold text-cream">
                Cari Teman Main
              </a>
            </div>
          </div>
          <div className="flex flex-[1_1_380px] justify-center">
            <CourtIllustration />
          </div>
        </div>
      </section>

      <BookingSection />

      <section id="openmatch" className="scroll-mt-4 bg-lime">
        <div className="mx-auto max-w-[1240px] px-5 py-16 sm:px-8 sm:py-22">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
            <h2 className="display m-0 text-4xl leading-none tracking-tight sm:text-[52px]">
              Kurang pemain?
              <br />
              Gabung open match.
            </h2>
            <p className="m-0 max-w-[380px] font-semibold">Padel dimainkan berempat. Pilih match sesuai levelmu, hubungi admin lewat WhatsApp untuk gabung.</p>
          </div>
          <OpenMatches />
        </div>
      </section>

      <section id="lapangan" className="mx-auto max-w-[1240px] scroll-mt-4 px-5 py-16 sm:px-8 sm:py-22">
        <h2 className="display mb-8 text-4xl leading-none tracking-tight sm:text-[52px]">Lapangan &amp; harga</h2>
        <PriceCards />
        <p className="mt-5 text-sm text-ink-2">
          Jam sibuk: Senin–Jumat mulai 17.00, serta sepanjang hari Sabtu, Minggu, dan libur nasional. Sewa raket {rp(RACKET_PRICE)} per raket, maksimal 4.
        </p>
      </section>

      <section id="galeri" className="scroll-mt-4 bg-white">
        <div className="mx-auto max-w-[1240px] px-5 py-16 sm:px-8 sm:py-22">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
            <h2 className="display m-0 text-4xl leading-none tracking-tight sm:text-[52px]">
              Suasana
              <br />
              di Volea.
            </h2>
            <p className="m-0 max-w-[380px] text-ink-2">Lapangan kaca, lampu terang, dan komunitas yang ramah. Klik foto untuk melihat lebih besar.</p>
          </div>
          <Gallery />
        </div>
      </section>

      <section id="lokasi" className="bg-navy text-cream">
        <div className="mx-auto flex max-w-[1240px] flex-wrap justify-between gap-12 px-5 pb-10 pt-20 sm:px-8">
          <div className="flex-[1_1_420px]">
            <h2 className="display mb-4 text-4xl leading-none tracking-tight sm:text-[52px]">
              Sampai ketemu
              <br />
              di <span className="text-lime">lapangan.</span>
            </h2>
            <p className="m-0 text-mist">Alamat dan nomor di bawah adalah contoh.</p>
          </div>
          <div className="grid flex-[1_1_380px] grid-cols-2 gap-5 text-[15px]">
            {[
              ["Alamat", CLUB.address],
              ["Jam buka", "Setiap hari, 07.00–23.00"],
              ["Fasilitas", "Parkir, shower, loker, kafe, pro shop"],
              ["Kontak", `WA ${CLUB.whatsappLabel}\nIG ${CLUB.instagram}`],
            ].map(([t, v]) => (
              <div key={t}>
                <div className="font-extrabold text-lime">{t}</div>
                <div className="whitespace-pre-line text-mist">{v}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
      <SiteFooter />
    </>
  );
}

function CourtIllustration() {
  return (
    <svg role="img" aria-label="Ilustrasi lapangan padel tampak atas" viewBox="0 0 300 420" className="w-full max-w-[330px] -rotate-8">
      <rect x="10" y="10" width="280" height="400" rx="14" fill="#1D4ED8" />
      <rect x="10" y="10" width="280" height="400" rx="14" fill="none" stroke="#9DB4F5" strokeWidth="6" />
      <line x1="10" y1="210" x2="290" y2="210" stroke="#F5F7F2" strokeWidth="5" />
      <line x1="10" y1="210" x2="290" y2="210" stroke="#0B1B33" strokeWidth="2" strokeDasharray="4 4" />
      <line x1="30" y1="80" x2="270" y2="80" stroke="#F5F7F2" strokeWidth="3" />
      <line x1="30" y1="340" x2="270" y2="340" stroke="#F5F7F2" strokeWidth="3" />
      <line x1="150" y1="80" x2="150" y2="340" stroke="#F5F7F2" strokeWidth="3" />
      <rect x="30" y="30" width="240" height="360" fill="none" stroke="#F5F7F2" strokeWidth="3" />
      <circle cx="205" cy="135" r="13" fill="#D4F53C" />
      <path d="M194 130c7 4 15 4 22 0" fill="none" stroke="#0B1B33" strokeWidth="1.5" />
      <path d="M205 135C170 170 120 230 92 292" fill="none" stroke="#D4F53C" strokeWidth="2" strokeDasharray="3 6" />
    </svg>
  );
}
