export type ArtworkView = {
  id: string; slug: string; title: string; artist: string; location: string;
  year: number; medium: string; dimensions: string; description: string; priceCents: number;
  palette: string; imageUrl: string | null; galleryUrls: string[]; videoUrls: string[]; bookingUrl: string | null;
  status: "AVAILABLE" | "RESERVED" | "SOLD" | "DRAFT";
  featured: boolean; heroOrder: number;
};

export const demoArtworks: ArtworkView[] = [
  { id: "demo-1", slug: "after-the-blue-hour", title: "After the Blue Hour", artist: "Mara Voss", location: "Berlin, DE", year: 2026, medium: "Oil and pigment on linen", dimensions: "120 × 90 cm", description: "A study in the moment daylight recedes and architecture loosens into memory. Layered cobalt pigment and chalk-white gestures create a quiet, shifting depth.", priceCents: 840000, palette: "cobalt", imageUrl: null, galleryUrls: [], videoUrls: [], bookingUrl: "mailto:hello@artaffairs.gallery?subject=After%20the%20Blue%20Hour", status: "AVAILABLE", featured: true, heroOrder: 1 },
  { id: "demo-2", slug: "soft-monument-iii", title: "Soft Monument III", artist: "Ife Kalu", location: "Lagos, NG", year: 2025, medium: "Acrylic and sand on canvas", dimensions: "100 × 80 cm", description: "Organic geometry and mineral texture turn the idea of a monument into something intimate, warm, and changeable.", priceCents: 620000, palette: "vermilion", imageUrl: null, galleryUrls: [], videoUrls: [], bookingUrl: "mailto:hello@artaffairs.gallery?subject=Soft%20Monument%20III", status: "AVAILABLE", featured: true, heroOrder: 2 },
  { id: "demo-3", slug: "garden-without-edges", title: "Garden Without Edges", artist: "Noa Elian", location: "Lisbon, PT", year: 2026, medium: "Natural pigment on linen", dimensions: "140 × 110 cm", description: "Botanical rhythms dissolve into an open field of moss, cream, and charcoal, painted with naturally derived pigments.", priceCents: 960000, palette: "moss", imageUrl: null, galleryUrls: [], videoUrls: [], bookingUrl: "mailto:hello@artaffairs.gallery?subject=Garden%20Without%20Edges", status: "AVAILABLE", featured: true, heroOrder: 3 },
  { id: "demo-4", slug: "signal-in-violet", title: "Signal in Violet", artist: "Mara Voss", location: "Berlin, DE", year: 2024, medium: "Oil on canvas", dimensions: "90 × 70 cm", description: "A luminous signal seems to surface through violet atmosphere, balancing saturated color with a restrained architectural edge.", priceCents: 580000, palette: "violet", imageUrl: null, galleryUrls: [], videoUrls: [], bookingUrl: "mailto:hello@artaffairs.gallery?subject=Signal%20in%20Violet", status: "RESERVED", featured: true, heroOrder: 4 },
  { id: "demo-5", slug: "quiet-architecture", title: "Quiet Architecture", artist: "Ife Kalu", location: "Lagos, NG", year: 2026, medium: "Mixed media on canvas", dimensions: "150 × 120 cm", description: "A measured composition about silence, structure, and the spaces held between forms.", priceCents: 1120000, palette: "ochre", imageUrl: null, galleryUrls: [], videoUrls: [], bookingUrl: null, status: "SOLD", featured: false, heroOrder: 0 },
];

export async function getArtworks(): Promise<ArtworkView[]> {
  if (!process.env.DATABASE_URL) return demoArtworks;
  try {
    const { prisma } = await import("@/lib/prisma");
    const rows = await prisma.artwork.findMany({ include: { artist: true }, orderBy: [{ featured: "desc" }, { heroOrder: "asc" }, { createdAt: "desc" }] });
    return rows.map((item) => ({ ...item, artist: item.artist.name, location: item.artist.location }));
  } catch {
    return demoArtworks;
  }
}

export async function getArtwork(slug: string): Promise<ArtworkView | null> {
  if (!process.env.DATABASE_URL) return demoArtworks.find((art) => art.slug === slug) ?? null;
  try {
    const { prisma } = await import("@/lib/prisma");
    const item = await prisma.artwork.findUnique({ where: { slug }, include: { artist: true } });
    return item ? { ...item, artist: item.artist.name, location: item.artist.location } : null;
  } catch {
    return demoArtworks.find((art) => art.slug === slug) ?? null;
  }
}

export const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value / 100);
