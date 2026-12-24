import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getWorkshops, saveLocalWorkshops } from "@/lib/workshop-data";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params; const body = await request.json();
    if (!process.env.DATABASE_URL && process.env.NODE_ENV !== "production") {
      const workshops = await getWorkshops(); const index = workshops.findIndex((workshop) => workshop.id === id);
      if (index < 0) return NextResponse.json({ error: "Workshop not found." }, { status: 404 });
      workshops[index] = { ...workshops[index], ...body, id };
      await saveLocalWorkshops(workshops);
      revalidateTag("workshops", { expire: 0 });
      return NextResponse.json(workshops[index]);
    }
    if (!process.env.DATABASE_URL) return NextResponse.json({ error: "PostgreSQL is not configured." }, { status: 503 });
    const allowed = ["title", "slug", "category", "tags", "shortDescription", "description", "imageUrl", "featuredImageUrl", "bannerImageUrl", "galleryUrls", "videoUrls", "reviews", "venue", "address", "mapUrl", "durationMinutes", "ageLimit", "capacity", "featured", "published"];
    const data = Object.fromEntries(Object.entries(body).filter(([key]) => allowed.includes(key)));
    if (body.priceCents !== undefined) await prisma.workshopTicket.updateMany({ where: { workshopId: id, active: true }, data: { priceCents: body.priceCents, feeCents: body.feeCents || 0 } });
    if (body.sessions) { await prisma.workshopSession.deleteMany({ where: { workshopId: id } }); data.sessions = { create: body.sessions.map((startsAt: string) => ({ startsAt: new Date(startsAt), capacity: body.capacity || 20 })) }; }
    const workshop = await prisma.workshop.update({ where: { id }, data, include: { tickets: true, sessions: true, bookings: true } });
    revalidateTag("workshops", { expire: 0 });
    return NextResponse.json(workshop);
  } catch { return NextResponse.json({ error: "Could not update workshop." }, { status: 500 }); }
}
