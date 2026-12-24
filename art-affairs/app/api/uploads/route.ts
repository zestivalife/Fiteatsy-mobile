import { NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { put } from "@vercel/blob";

const allowed = new Map([["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"], ["image/avif", "avif"]]);
export async function POST(request: Request) {
  try {
    const form = await request.formData(); const file = form.get("file");
    if (!(file instanceof File) || !allowed.has(file.type)) return NextResponse.json({ error: "Upload a JPG, PNG, WebP or AVIF image." }, { status: 400 });
    if (file.size > 12 * 1024 * 1024) return NextResponse.json({ error: "Image must be smaller than 12 MB." }, { status: 413 });
    const filename = `${Date.now()}-${randomUUID()}.${allowed.get(file.type)}`;
    if (process.env.NODE_ENV === "production") {
      const blob = await put(`workshops/${filename}`, file, { access: "public", addRandomSuffix: false });
      return NextResponse.json({ url: blob.url });
    }
    const directory = path.join(process.cwd(), "public", "uploads", "workshops"); await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, filename), Buffer.from(await file.arrayBuffer()));
    return NextResponse.json({ url: `/uploads/workshops/${filename}` });
  } catch { return NextResponse.json({ error: "Could not upload image." }, { status: 500 }); }
}
