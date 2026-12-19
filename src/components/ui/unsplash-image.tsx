import type { Photo } from "@/lib/photos";

// Resized by imgix on images.unsplash.com, so no image optimizer is needed. A plain <img>
// with its own srcset behaves the same under `next dev` and on Cloudflare (vinext).
const WIDTHS = [480, 768, 1080, 1440, 1920];
const url = (id: string, w: number) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=70`;

/** Fills its positioned parent, like next/image `fill`. */
export function UnsplashImage({
  photo,
  sizes,
  className,
  priority,
}: {
  photo: Photo;
  sizes: string;
  className?: string;
  priority?: boolean;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- remote images resized by Unsplash's CDN
    <img
      src={url(photo.id, 1080)}
      srcSet={WIDTHS.map((w) => `${url(photo.id, w)} ${w}w`).join(", ")}
      sizes={sizes}
      alt={photo.alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      className={`absolute inset-0 size-full ${className ?? ""}`}
    />
  );
}
