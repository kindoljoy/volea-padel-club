"use client";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { UnsplashImage } from "@/components/ui/unsplash-image";
import { cx } from "@/lib/format";
import { GALLERY, UNSPLASH_URL, authorUrl, photoPageUrl } from "@/lib/photos";

// Bento layout: 4 columns on desktop (2 on mobile); the first photo is the hero tile.
const SPAN = ["col-span-2 row-span-2", "", "", "", "", "col-span-2", "", ""];

export function Gallery() {
  const [open, setOpen] = useState<number | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  const n = GALLERY.length;

  const show = (i: number) => {
    setOpen(i);
    ref.current?.showModal();
  };
  const close = () => ref.current?.close();
  const step = useCallback((d: number) => setOpen((i) => (i === null ? i : (i + d + n) % n)), [n]);

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, step]);

  const cur = open === null ? null : GALLERY[open];

  return (
    <>
      <ul className="grid auto-rows-[150px] grid-cols-2 gap-3 sm:auto-rows-[190px] md:grid-cols-4 md:gap-4">
        {GALLERY.map((p, i) => (
          <li key={p.id} className={cx("relative", SPAN[i])}>
            <button
              type="button"
              onClick={() => show(i)}
              className="group relative block size-full overflow-hidden rounded-[22px] bg-navy-2 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-court"
              aria-label={`Perbesar foto: ${p.caption}`}
            >
              <UnsplashImage
                photo={p}
                sizes={i === 0 ? "(min-width: 768px) 620px, 100vw" : SPAN[i] ? "(min-width: 768px) 620px, 100vw" : "(min-width: 768px) 310px, 50vw"}
                className="object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
              />
              <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-navy/85 to-transparent px-4 pb-3 pt-10 text-sm font-bold text-cream">
                {p.caption}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-ink-2">
        Foto ilustrasi dari{" "}
        <a href={UNSPLASH_URL} target="_blank" rel="noopener noreferrer" className="underline">
          Unsplash
        </a>{" "}
        oleh {[...new Set(GALLERY.map((p) => p.author))].join(", ")}.
      </p>

      <dialog
        ref={ref}
        onClose={() => setOpen(null)}
        onClick={(e) => e.target === ref.current && close()}
        aria-label="Galeri foto"
        className="m-auto h-dvh max-h-none w-dvw max-w-none bg-transparent p-0 backdrop:bg-navy/95"
      >
        {cur && open !== null && (
          <div className="flex size-full flex-col items-center justify-center gap-4 p-4 sm:p-8" onClick={(e) => e.target === e.currentTarget && close()}>
            <div className="flex w-full max-w-[1100px] items-center justify-between text-cream">
              <span className="text-sm font-bold text-mist">
                {open + 1} / {n}
              </span>
              <button type="button" onClick={close} aria-label="Tutup galeri" className="grid size-11 place-items-center rounded-full hover:bg-navy-2">
                <X size={22} />
              </button>
            </div>
            <div className="relative w-full max-w-[1100px] flex-1">
              <UnsplashImage key={cur.id} photo={cur} sizes="(min-width: 1100px) 1100px, 100vw" className="object-contain" />
              <button
                type="button"
                onClick={() => step(-1)}
                aria-label="Foto sebelumnya"
                className="absolute left-0 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-navy/70 text-cream hover:bg-navy sm:-left-2"
              >
                <ChevronLeft size={26} />
              </button>
              <button
                type="button"
                onClick={() => step(1)}
                aria-label="Foto berikutnya"
                className="absolute right-0 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-navy/70 text-cream hover:bg-navy sm:-right-2"
              >
                <ChevronRight size={26} />
              </button>
            </div>
            <div className="w-full max-w-[1100px] text-center text-cream">
              <div className="font-extrabold">{cur.caption}</div>
              <div className="text-sm text-mist">
                Foto oleh{" "}
                <a href={authorUrl(cur)} target="_blank" rel="noopener noreferrer" className="underline">
                  {cur.author}
                </a>{" "}
                di{" "}
                <a href={photoPageUrl(cur)} target="_blank" rel="noopener noreferrer" className="underline">
                  Unsplash
                </a>
              </div>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
