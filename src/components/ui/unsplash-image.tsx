"use client";
import Image, { type ImageLoader } from "next/image";
import type { Photo } from "@/lib/photos";

/** imgix resizing on images.unsplash.com, so no Next image optimizer is needed (works the same on Workers). */
const unsplashLoader: ImageLoader = ({ src, width, quality }) =>
  `https://images.unsplash.com/${src}?auto=format&fit=crop&w=${width}&q=${quality ?? 70}`;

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
  return <Image loader={unsplashLoader} src={photo.id} alt={photo.alt} fill sizes={sizes} className={className} priority={priority} />;
}
