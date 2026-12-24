import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getWorkshops, saveLocalWorkshops } from "@/lib/workshop-data";
import type { WorkshopView } from "@/lib/workshops";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (!body.title || !body.slug || !body.venue || !Number.isFinite(body.priceCents)) return NextResponse.json({ error: "Missing required workshop fields." }, { status: 400 });
    if (!process.env.DATABASE_URL && process.env.NODE_ENV !== "production") {
      const workshops = await getWorkshops();
      const workshop: WorkshopView = { ...body, id: `local-${Date.now()}`, ticketsRemaining: body.capacity, rating: 0 };
      await saveLocalWorkshops([workshop, ...workshops]);
      revalidateTag("workshops", { expire: 0 });
      return NextResponse.json(workshop, { status: 201 });
    }
    if (!process.env.DATABASE_URL) return NextResponse.json({ error: "PostgreSQL is not configured." }, { status: 503 });
    const workshop = await prisma.workshop.create({ data: { slug: body.slug, title: body.title, category: body.category || "Art", tags: body.tags || [], shortDescription: body.shortDescription || "", description: body.description || "", imageUrl: body.imageUrl || null, featuredImageUrl: body.featuredImageUrl || null, bannerImageUrl: body.bannerImageUrl || null, galleryUrls: body.galleryUrls || [], videoUrls: body.videoUrls || [], reviews: body.reviews || [], venue: body.venue, address: body.address || "", mapUrl: body.mapUrl || null, durationMinutes: body.durationMinutes || 60, ageLimit: body.ageLimit || "10+", capacity: body.capacity || 20, featured: Boolean(body.featured), published: Boolean(body.published), tickets: { create: { name: "Single Ticket", priceCents: body.priceCents, feeCents: body.feeCents || 0 } }, sessions: { create: (body.sessions || []).map((startsAt: string) => ({ startsAt: new Date(startsAt), capacity: body.capacity || 20 })) } }, include: { tickets: true, sessions: true, bookings: true } });
    revalidateTag("workshops", { expire: 0 });
    return NextResponse.json(workshop, { status: 201 });
  } catch { return NextResponse.json({ error: "Could not create workshop." }, { status: 500 }); }
}
