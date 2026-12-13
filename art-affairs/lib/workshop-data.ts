import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { demoWorkshops, type WorkshopView } from "@/lib/workshops";

const runtimeFile = () => path.join(process.cwd(), "data", "workshops.runtime.json");
const CAFE_MOKARA = {
  venue: "Café Mokara",
  address: "Shop 318/7, opposite Deccan Education Society, FC Road, Shivajinagar, Pune, Maharashtra 411004",
  mapUrl: "https://www.google.com/maps/search/?api=1&query=Cafe+Mokara+Shop+318%2F7+Opposite+Deccan+Education+Society+FC+Road+Pune",
};

function atCafeMokara(workshop: WorkshopView): WorkshopView {
  const imageOverride = WORKSHOP_IMAGE_OVERRIDES[workshop.id];
  return {
    ...workshop,
    ...CAFE_MOKARA,
    ...(imageOverride ? { imageUrl: imageOverride, featuredImageUrl: imageOverride, bannerImageUrl: imageOverride, galleryUrls: [imageOverride] } : {}),
  };
}

// Explicit, stable associations keyed by workshop ID. A title edit must never
// silently change an image. Only audited replacements belong in this manifest.
const WORKSHOP_IMAGE_OVERRIDES: Record<string, string> = {
  "workshop-4": "/workshops/generated/acrylic-affair.png",
  // Production PostgreSQL record for the same workshop.
  "cmxcqz8zm000c650q0sleqqkg": "/workshops/generated/acrylic-affair.png",
};

/* Deprecated title mapping removed from the resolver. Image associations must
   be explicit and keyed by workshop ID; unresolved records retain their stored
   image and are reported for review instead of receiving a fallback. */
/*
function legacyArtFormImage(title: string): Pick<WorkshopView, "imageUrl" | "featuredImageUrl" | "bannerImageUrl"> {
  const name = title.toLowerCase();
  const image = name.includes("3d canvas clay") ? "/workshops/original-outputs/clay-miniature-houses.jpeg"
    : name.includes("3d magic canvas") ? "/workshops/original-outputs/galaxy-canvas-painting.jpeg"
    : name === "a couples art date" ? "/workshops/generated/couples-art-date.png"
    : name === "acrylic affair" ? "/workshops/pexels/4752020.jpg"
    : name === "acrylic pour art" ? "/workshops/generated/acrylic-pour-art.png"
    : name === "art date" ? "/workshops/pexels/5830830.jpg"
    : name === "art therapy" ? "/workshops/pexels/35718824.jpg"
    : name.includes("boho texture") ? "/workshops/pexels/13443058.jpg"
    : name.includes("bubble art") ? "/workshops/pexels/5660054.jpg"
    : name.includes("charcoal painting") ? "/workshops/pexels/37095706.jpg"
    : name.includes("coffee mug") ? "/workshops/generated/glass-cup-painting.png"
    : name.includes("coffee painting") ? "/workshops/pexels/6755796.jpg"
    : name.includes("coaster painting") ? "/workshops/pexels/6611301.jpg"
    : name.includes("clay home decor") ? "/workshops/original-outputs/white-3d-texture-canvas.jpeg"
    : name.includes("clay flower bouquet") ? "/workshops/original-outputs/clay-kawaii-food.jpeg"
    : name.includes("clay jewelry") ? "/workshops/original-outputs/clay-couple-keychains.jpeg"
    : name.includes("clay labubu") ? "/workshops/original-outputs/clay-owl-magnet.jpeg"
    : name.includes("clay miniature magnet") ? "/workshops/original-outputs/clay-owl-magnet.jpeg"
    : name.includes("clay miniature world") || name.includes("clay crafting") ? "/workshops/original-outputs/clay-miniature-houses.jpeg"
    : name.includes("clay mural") ? "/workshops/original-outputs/gold-3d-texture-canvas-1.jpeg"
    : name.includes("chigiri") || name.includes("paper mache") ? "/workshops/original-outputs/doodle-clay-photo-frame.jpeg"
    : name.includes("bean mosaic") || name.includes("best out of waste") ? "/workshops/original-outputs/gold-line-texture-canvas.jpeg"
    : name.includes("charm bar") ? "/workshops/original-outputs/clay-couple-keychains.jpeg"
    : name.includes("candle wax flower") || name.includes("candle painting") ? "/workshops/generated/candle-painting.png"
    : name.includes("christmas candle") ? "/workshops/generated/christmas-candles.png"
    : name.includes("bottle art") ? "/workshops/generated/glass-cup-painting.png"
    : name.includes("bottle decoupage") ? "/workshops/pexels/6694323.jpg"
    : name.includes("bottle painting") ? "/workshops/pexels/6611301.jpg"
    : name.includes("body painting") ? "/workshops/pexels/7585762.jpg"
    : name.includes("cherry blossom") ? "/workshops/pexels/8164673.jpg"
    : name.includes("chinese shan shui") ? "/workshops/pexels/9139313.jpg"
    : name.includes("kintsugi") || name.includes("resin") ? "/workshops/generated/resin-geode-art.png"
    : name.includes("pottery") || name.includes("ceramic") || name.includes("gullak") || name.includes("clay") || name.includes("sculpt") || name.includes("ganesha") || name.includes("alebrije") ? "/workshops/generated/hand-built-pottery.png"
    : name.includes("crochet") || name.includes("yarn") || name.includes("fuxico") || name.includes("shibori") || name.includes("stitch") || name.includes("needle") || name.includes("embroidery") || name.includes("braid") ? "/workshops/generated/crochet-workshop.png"
    : name.includes("candle") || name.includes("wax") ? "/workshops/generated/candle-painting.png"
    : name.includes("terrarium") || name.includes("moss") || name.includes("garden") ? "/workshops/generated/terrarium-workshop.png"
    : name.includes("lamp") || name.includes("lantern") ? "/workshops/generated/flower-lamp.png"
    : name.includes("basket") || name.includes("bead") || name.includes("bracelet") || name.includes("charm") || name.includes("maedup") ? "/workshops/generated/african-coil-basket.png"
    : name.includes("glass") || name.includes("bottle") || name.includes("mug") || name.includes("jar") || name.includes("decal") ? "/workshops/generated/glass-cup-painting.png"
    : name.includes("pour") || name.includes("fluid") || name.includes("ebru") || name.includes("suminagashi") || name.includes("encaustic") || name.includes("scrape") ? "/workshops/generated/acrylic-pour-art.png"
    : name.includes("african") || name.includes("cheriyal") || name.includes("jharokha") || name.includes("mandana") || name.includes("huichol") || name.includes("moroccan") || name.includes("aipan") || name.includes("pichwai") || name.includes("tinga") || name.includes("tribal") ? "/workshops/generated/african-art.png"
    : name.includes("gond") || name.includes("shan shui") || name.includes("pichwai") || name.includes("watercolor") || name.includes("charcoal") || name.includes("landscape") || name.includes("oil pastel") || name.includes("painting") || name.includes("art") || name.includes("coaster") || name.includes("mosaic") ? "/workshops/generated/gond-art.png"
    : name.includes("paper") || name.includes("quill") || name.includes("collage") || name.includes("journal") || name.includes("furoshiki") || name.includes("frame") ? "/workshops/original-outputs/doodle-clay-photo-frame.jpeg"
    : "/workshops/generated/couples-art-date.png";
  return { imageUrl: image, featuredImageUrl: image, bannerImageUrl: image };
}
*/

async function getLocalWorkshops(): Promise<WorkshopView[]> {
  try { return (JSON.parse(await readFile(runtimeFile(), "utf8")) as WorkshopView[]).map(atCafeMokara); }
  catch { return demoWorkshops.map(atCafeMokara); }
}

export async function saveLocalWorkshops(workshops: WorkshopView[]) {
  await mkdir(path.dirname(runtimeFile()), { recursive: true });
  await writeFile(runtimeFile(), `${JSON.stringify(workshops, null, 2)}\n`, "utf8");
}

export async function getWorkshops(): Promise<WorkshopView[]> {
  if (!process.env.DATABASE_URL) {
    if (process.env.NODE_ENV === "production") throw new Error("DATABASE_URL is required in production.");
    return getLocalWorkshops();
  }
  try {
    const { prisma } = await import("@/lib/prisma");
    const rows = await prisma.workshop.findMany({ include: { sessions: { orderBy: { startsAt: "asc" } }, tickets: { where: { active: true }, orderBy: { priceCents: "asc" } }, bookings: true }, orderBy: [{ featured: "desc" }, { title: "asc" }] });
    return rows.map((workshop) => atCafeMokara({ ...workshop, imageUrl: workshop.imageUrl, featuredImageUrl: workshop.featuredImageUrl, bannerImageUrl: workshop.bannerImageUrl, mapUrl: workshop.mapUrl, galleryUrls: workshop.galleryUrls, videoUrls: workshop.videoUrls, reviews: Array.isArray(workshop.reviews) ? workshop.reviews as WorkshopView["reviews"] : [], priceCents: workshop.tickets[0]?.priceCents || 0, feeCents: workshop.tickets[0]?.feeCents || 0, sessions: workshop.sessions.map((session) => session.startsAt.toISOString()), ticketsRemaining: Math.max(0, workshop.capacity - workshop.bookings.reduce((sum, booking) => sum + booking.quantity, 0)) }));
  } catch (error) {
    if (process.env.NODE_ENV === "production") throw error;
    return getLocalWorkshops();
  }
}

export async function getWorkshop(slug: string) { return (await getWorkshops()).find((workshop) => workshop.slug === slug) || null; }
