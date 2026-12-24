import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const statuses = ["AVAILABLE", "RESERVED", "SOLD", "DRAFT"] as const;

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!process.env.DATABASE_URL) return NextResponse.json({ error: "Database is not configured" }, { status: 503 });
  const { id } = await context.params;
  const body = await request.json();
  const data: { status?: typeof statuses[number]; featured?: boolean; heroOrder?: number } = {};
  if (body.status !== undefined) {
    if (!statuses.includes(body.status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    data.status = body.status;
  }
  if (body.featured !== undefined) data.featured = Boolean(body.featured);
  if (body.heroOrder !== undefined && Number.isInteger(body.heroOrder)) data.heroOrder = body.heroOrder;
  if (!Object.keys(data).length) return NextResponse.json({ error: "No valid changes" }, { status: 400 });
  const artwork = await prisma.artwork.update({ where: { id }, data });
  return NextResponse.json(artwork);
}
