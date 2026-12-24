import { PrismaClient } from "@prisma/client";
import workshops from "../lib/workshops.generated.json";
import type { WorkshopView } from "../lib/workshops";

const prisma = new PrismaClient();

async function main() {
  for (const item of workshops as WorkshopView[]) {
    const data = {
      title: item.title, category: item.category, tags: item.tags,
      shortDescription: item.shortDescription, description: item.description,
      imageUrl: item.imageUrl, featuredImageUrl: item.featuredImageUrl || item.imageUrl,
      bannerImageUrl: item.bannerImageUrl || item.imageUrl, galleryUrls: item.galleryUrls,
      videoUrls: item.videoUrls || [], reviews: item.reviews || [], venue: item.venue,
      address: item.address, mapUrl: item.mapUrl, durationMinutes: item.durationMinutes,
      ageLimit: item.ageLimit, capacity: item.capacity, featured: item.featured,
      published: item.published, rating: item.rating, sourceUrl: item.sourceUrl,
    };
    const workshop = await prisma.workshop.upsert({ where: { slug: item.slug }, update: data, create: { slug: item.slug, ...data } });
    const ticket = await prisma.workshopTicket.findFirst({ where: { workshopId: workshop.id, active: true } });
    if (ticket) await prisma.workshopTicket.update({ where: { id: ticket.id }, data: { priceCents: item.priceCents, feeCents: item.feeCents } });
    else await prisma.workshopTicket.create({ data: { workshopId: workshop.id, name: "Single Ticket", priceCents: item.priceCents, feeCents: item.feeCents } });
    const sessionCount = await prisma.workshopSession.count({ where: { workshopId: workshop.id } });
    if (sessionCount === 0 && item.sessions.length) await prisma.workshopSession.createMany({ data: item.sessions.map((startsAt) => ({ workshopId: workshop.id, startsAt: new Date(startsAt), capacity: item.capacity })) });
  }
}

main().finally(() => prisma.$disconnect());
