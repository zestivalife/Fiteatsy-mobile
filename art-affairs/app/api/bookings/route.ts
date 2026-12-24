import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  if (!process.env.DATABASE_URL) return NextResponse.json({ error: "PostgreSQL is not configured." }, { status: 503 });
  try {
    const body = await request.json();
    const workshopId = typeof body.workshopId === "string" ? body.workshopId.trim() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    const quantity = Number(body.quantity);
    if (!workshopId || workshopId.length > 100 || !body.sessionStartsAt || !name || name.length > 120 || !/^\S+@\S+\.\S+$/.test(email) || email.length > 254 || !phone || phone.length > 30 || !Number.isInteger(quantity) || quantity < 1 || quantity > 6) return NextResponse.json({ error: "Please complete every booking field." }, { status: 400 });
    const requestedStart = new Date(body.sessionStartsAt);
    if (!isDailyWorkshopSlot(requestedStart)) return NextResponse.json({ error: "Choose a session between 1:00 PM and 5:00 PM within the next seven days." }, { status: 409 });
    const booking = await prisma.$transaction(async (tx) => {
      // Serialize capacity checks for one workshop so concurrent requests cannot oversell a slot.
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${workshopId}))`);
      const workshop = await tx.workshop.findUnique({ where: { id: workshopId }, include: { tickets: { where: { active: true }, take: 1 }, sessions: { where: { startsAt: requestedStart }, include: { bookings: true }, take: 1 } } });
      if (!workshop) return { error: "Workshop not found.", status: 404 } as const;
      const selectedSession = workshop.sessions[0] || await tx.workshopSession.create({ data: { workshopId: workshop.id, startsAt: requestedStart, capacity: workshop.capacity }, include: { bookings: true } });
      const booked = selectedSession.bookings.reduce((sum, existing) => sum + existing.quantity, 0);
      if (booked + quantity > selectedSession.capacity) return { error: "Not enough seats remain.", status: 409 } as const;
      const ticket = workshop.tickets[0];
      const created = await tx.workshopBooking.create({ data: { name, email, phone, quantity, totalCents: quantity * ((ticket?.priceCents || 0) + (ticket?.feeCents || 0)), workshopId: workshop.id, sessionId: selectedSession.id } });
      return { booking: created } as const;
    });
    if ("error" in booking) return NextResponse.json({ error: booking.error }, { status: booking.status });
    return NextResponse.json(booking.booking, { status: 201 });
  } catch { return NextResponse.json({ error: "Could not complete booking." }, { status: 500 }); }
}

function isDailyWorkshopSlot(date: Date) {
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  const latest = new Date(now);
  latest.setDate(latest.getDate() + 7);
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  return date.getTime() >= now.getTime() - 5 * 60_000 && date.getTime() <= latest.getTime() && hour >= 13 && hour <= 17 && minute === 0;
}
