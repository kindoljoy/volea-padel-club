// Photos from Unsplash (Unsplash License: free to use, attribution appreciated).
// Served straight from images.unsplash.com (imgix), resized by URL params.
// Note: stock photos for the demo; replace with the club's own photos before launch.

export interface Photo {
  /** images.unsplash.com path id, e.g. "photo-1646649852033-7e0f3d679f8b" */
  id: string;
  alt: string;
  caption: string;
  author: string;
  username: string;
  /** Unsplash photo page path */
  page: string;
}

const U = (p: Omit<Photo, "page"> & { slug: string }): Photo => ({ ...p, page: `/photos/${p.slug}` });

export const COURT_PHOTOS = {
  panoramic: U({
    id: "photo-1658491830143-72808ca237e3",
    slug: "a-blue-tiled-floor-with-a-white-line-in-the-middle-3sSbRisCnmE",
    alt: "Lapangan padel indoor biru dengan net, dinding putih di belakang",
    caption: "Panoramic indoor",
    author: "Oskar Hagberg",
    username: "knosk",
  }),
  outdoor: U({
    id: "photo-1709587824751-dd30420f5cf3",
    slug: "a-tennis-court-with-a-fence-surrounding-it-a4SslXtr1TE",
    alt: "Lapangan padel outdoor berdinding kaca dan pagar di bawah langit cerah",
    caption: "Outdoor",
    author: "Bruno Vaccaro Vercellino",
    username: "vaccarovercellino",
  }),
} as const;

export const GALLERY: Photo[] = [
  U({
    id: "photo-1646649852033-7e0f3d679f8b",
    slug: "a-man-and-woman-shaking-hands-on-a-tennis-court-ZO4pHKtpn4c",
    alt: "Dua pemain padel bersalaman di lapangan biru setelah pertandingan malam",
    caption: "Main bareng, pulang jadi teman",
    author: "Vincenzo Morelli",
    username: "vincenzomorelli",
  }),
  U({
    id: "photo-1770230901556-4e1c0bacfb09",
    slug: "two-men-playing-padel-tennis-on-a-blue-court-Stb4Tx7YqXI",
    alt: "Dua pria bermain padel di lapangan outdoor berdinding kaca",
    caption: "Sore di lapangan outdoor",
    author: "Ashford Marx",
    username: "ashford_marx",
  }),
  U({
    id: "photo-1646649853703-7645147474ba",
    slug: "two-tennis-rackets-and-balls-on-a-blue-tennis-court-Cj35lHL4atY",
    alt: "Dua raket padel dan bola kuning di atas lapangan biru, tampak dari atas",
    caption: "Raket sewa siap pakai",
    author: "Vincenzo Morelli",
    username: "vincenzomorelli",
  }),
  U({
    id: "photo-1661881545067-b15c94c6b7cd",
    slug: "a-tennis-ball-in-a-net-CA3laY8sok0",
    alt: "Bola kuning tersangkut di net lapangan padel",
    caption: "Satu poin lagi",
    author: "cal gao",
    username: "ginnta",
  }),
  U({
    id: "photo-1646649852046-b758d2d573f3",
    slug: "a-young-woman-holding-a-tennis-racquet-on-a-tennis-court-WnxmzCNuDmU",
    alt: "Pemain perempuan bergerak mengejar bola di lapangan padel biru",
    caption: "Lampu LED anti-silau untuk main malam",
    author: "Vincenzo Morelli",
    username: "vincenzomorelli",
  }),
  U({
    id: "photo-1658723826297-fe4d1b1e6600",
    slug: "padel-rackets-and-balls-on-court-wLAtpQ53Pfw",
    alt: "Empat raket padel tersusun melingkar dengan bola kuning di lapangan biru",
    caption: "Berempat, seperti seharusnya",
    author: "Sergio Contreras",
    username: "contarcos",
  }),
  U({
    id: "photo-1709587823868-735f9375ae74",
    slug: "a-tennis-court-with-a-blue-surface-and-white-lines-Ku_sKE4hMcE",
    alt: "Lapangan padel outdoor biru dengan garis putih dan dinding kaca",
    caption: "Rumput sintetis biru",
    author: "Bruno Vaccaro Vercellino",
    username: "vaccarovercellino",
  }),
  U({
    id: "photo-1646649851780-d9701b7c3c04",
    slug: "a-woman-holding-a-tennis-racquet-on-top-of-a-tennis-court-Jw9PEcw8d9Y",
    alt: "Dua pemain padel di dekat net, memegang raket bermotif",
    caption: "Siap untuk set berikutnya",
    author: "Vincenzo Morelli",
    username: "vincenzomorelli",
  }),
];

const UTM = "utm_source=volea_padel&utm_medium=referral";
export const photoPageUrl = (p: Photo) => `https://unsplash.com${p.page}?${UTM}`;
export const authorUrl = (p: Photo) => `https://unsplash.com/@${p.username}?${UTM}`;
export const UNSPLASH_URL = `https://unsplash.com/?${UTM}`;
