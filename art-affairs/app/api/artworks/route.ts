import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  if (!process.env.DATABASE_URL) return NextResponse.json({ error: "Database is not configured" }, { status: 503 });
  const body = await request.json();
  const title = String(body.title ?? "").trim();
  const artistName = String(body.artist ?? "").trim();
  const price = Number(body.price);
  if (!title || !artistName || !Number.isFinite(price) || price < 0) return NextResponse.json({ error: "Invalid artwork data" }, { status: 400 });
  const baseSlug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "untitled";
  const artwork = await prisma.artwork.create({ data: {
    title,
    slug: `${baseSlug}-${Date.now().toString(36)}`,
    year: new Date().getFullYear(),
    medium: "Mixed media on canvas",
    dimensions: "100 × 80 cm",
    description: String(body.description ?? "").trim(),
    priceCents: Math.round(price * 100),
    palette: ["cobalt", "vermilion", "moss", "violet", "ochre"].includes(body.palette) ? body.palette : "cobalt",
    imageUrl: typeof body.imageUrl === "string" && /^https?:\/\//.test(body.imageUrl) ? body.imageUrl : null,
    galleryUrls: cleanUrls(body.galleryUrls),
    videoUrls: cleanUrls(body.videoUrls),
    bookingUrl: typeof body.bookingUrl === "string" && /^(https?:\/\/|mailto:)/.test(body.bookingUrl) ? body.bookingUrl : null,
    featured: Boolean(body.featured),
    heroOrder: Number.isInteger(body.heroOrder) ? body.heroOrder : 0,
    status: "DRAFT",
    artist: { connectOrCreate: { where: { name: artistName }, create: { name: artistName, location: "Location pending" } } },
  }, include: { artist: true } });
  return NextResponse.json({ ...artwork, artist: artwork.artist.name, location: artwork.artist.location }, { status: 201 });
}

function cleanUrls(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((url): url is string => typeof url === "string" && /^https?:\/\//.test(url)).slice(0, 12) : [];
}
