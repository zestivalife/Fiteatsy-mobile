import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { unstable_cache } from "next/cache";
import { demoWorkshops, type WorkshopView } from "@/lib/workshops";
import { coupleEvents } from "@/lib/couple-events";

const runtimeFile = () => path.join(process.cwd(), "data", "workshops.runtime.json");
const CAFE_MOKARA = {
  venue: "Café Mokara",
  address: "Shop 318/7, opposite Deccan Education Society, FC Road, Shivajinagar, Pune, Maharashtra 411004",
  mapUrl: "https://www.google.com/maps/search/?api=1&query=Cafe+Mokara+Shop+318%2F7+Opposite+Deccan+Education+Society+FC+Road+Pune",
};

function atCafeMokara(workshop: WorkshopView): WorkshopView {
  const imageOverride = WORKSHOP_IMAGE_OVERRIDES[workshop.id];
  const media = WORKSHOP_MEDIA_BY_SLUG[workshop.slug];
  return {
    ...workshop,
    ...CAFE_MOKARA,
    ...(imageOverride ? { imageUrl: imageOverride, featuredImageUrl: imageOverride, bannerImageUrl: imageOverride, galleryUrls: [imageOverride] } : {}),
    ...(media ? {
      imageUrl: media.portrait ?? media.horizontal ?? workshop.imageUrl,
      featuredImageUrl: media.horizontal ?? media.portrait ?? workshop.featuredImageUrl,
      bannerImageUrl: media.horizontal ?? media.portrait ?? workshop.bannerImageUrl,
      galleryUrls: media.gallery ? [media.gallery] : workshop.galleryUrls,
    } : {}),
  };
}

// Stable route slugs are explicit identifiers and remain stable when editorial
// titles/descriptions change. These assets are local, versioned and do not use
// semantic title fallbacks or cross-workshop substitutions.
const WORKSHOP_MEDIA_BY_SLUG: Record<string, { portrait?: string; horizontal?: string; gallery?: string }> = {
  "3d-canvas-clay-art": { portrait: "/workshops/supplied/3d-canvas-clay-art-portrait.png", horizontal: "/workshops/supplied/3d-canvas-clay-art-horizontal.png", gallery: "/workshops/supplied/3d-canvas-clay-art-gallery.png" },
  "clay-crafting": { portrait: "/workshops/supplied/clay-crafting-portrait.png", horizontal: "/workshops/supplied/clay-crafting-horizontal.png", gallery: "/workshops/supplied/clay-crafting-gallery.png" },
  "clay-flower-bouquet": { portrait: "/workshops/supplied/clay-flower-bouquet-portrait.png", horizontal: "/workshops/supplied/clay-flower-bouquet-horizontal.png", gallery: "/workshops/supplied/clay-flower-bouquet-gallery.png" },
  "clay-home-decor": { horizontal: "/workshops/supplied/clay-home-decor-horizontal.png", gallery: "/workshops/supplied/clay-home-decor-gallery.png" },
  "clay-labubu-doll": { portrait: "/workshops/supplied/clay-labubu-doll-portrait.png", horizontal: "/workshops/supplied/clay-labubu-doll-horizontal.png", gallery: "/workshops/supplied/clay-labubu-doll-gallery.png" },
  "clay-miniature-magnet": { portrait: "/workshops/supplied/clay-miniature-magnet-portrait.png", horizontal: "/workshops/supplied/clay-miniature-magnet-horizontal.png", gallery: "/workshops/supplied/clay-miniature-magnet-gallery.png" },
  "clay-miniature-world": { portrait: "/workshops/supplied/clay-miniature-world-portrait.png", horizontal: "/workshops/supplied/clay-miniature-world-horizontal.png", gallery: "/workshops/supplied/clay-miniature-world-gallery.png" },
  "clay-tic-tac-toe": { portrait: "/workshops/supplied/clay-tic-tac-toe-portrait.png", horizontal: "/workshops/supplied/clay-tic-tac-toe-horizontal.png", gallery: "/workshops/supplied/clay-tic-tac-toe-gallery.png" },
  "clay-trinkle-tray": { portrait: "/workshops/supplied/clay-trinkle-tray-portrait.png", horizontal: "/workshops/supplied/clay-trinkle-tray-horizontal.png" },
  "coil-pottery": { portrait: "/workshops/supplied/coil-pottery-portrait.png", horizontal: "/workshops/supplied/coil-pottery-horizontal.png", gallery: "/workshops/supplied/coil-pottery-gallery.png" },
};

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
  try { return mergeCoupleEvents((JSON.parse(await readFile(runtimeFile(), "utf8")) as WorkshopView[]).map(atCafeMokara)); }
  catch { return mergeCoupleEvents(demoWorkshops.map(atCafeMokara)); }
}

function mergeCoupleEvents(workshops: WorkshopView[]) {
  const curatedSlugs = new Set(coupleEvents.map((workshop) => workshop.slug));
  return [...workshops.filter((workshop) => !curatedSlugs.has(workshop.slug)), ...coupleEvents.map(atCafeMokara)];
}

export async function saveLocalWorkshops(workshops: WorkshopView[]) {
  await mkdir(path.dirname(runtimeFile()), { recursive: true });
  await writeFile(runtimeFile(), `${JSON.stringify(workshops, null, 2)}\n`, "utf8");
}

async function loadWorkshops(): Promise<WorkshopView[]> {
  if (!process.env.DATABASE_URL) {
    if (process.env.NODE_ENV === "production" && process.env.SMOKE_TEST_LOCAL_DATA !== "1") throw new Error("DATABASE_URL is required in production.");
    return getLocalWorkshops();
  }
  try {
    const { prisma } = await import("@/lib/prisma");
    const rows = await prisma.workshop.findMany({ include: { sessions: { orderBy: { startsAt: "asc" } }, tickets: { where: { active: true }, orderBy: { priceCents: "asc" } }, bookings: { select: { quantity: true } } }, orderBy: [{ featured: "desc" }, { title: "asc" }] });
    return mergeCoupleEvents(rows.map((workshop) => atCafeMokara({ ...workshop, imageUrl: workshop.imageUrl, featuredImageUrl: workshop.featuredImageUrl, bannerImageUrl: workshop.bannerImageUrl, mapUrl: workshop.mapUrl, galleryUrls: workshop.galleryUrls, videoUrls: workshop.videoUrls, reviews: Array.isArray(workshop.reviews) ? workshop.reviews as WorkshopView["reviews"] : [], priceCents: workshop.tickets[0]?.priceCents || 0, feeCents: workshop.tickets[0]?.feeCents || 0, sessions: workshop.sessions.map((session) => session.startsAt.toISOString()), ticketsRemaining: Math.max(0, workshop.capacity - workshop.bookings.reduce((sum, booking) => sum + booking.quantity, 0)) })));
  } catch (error) {
    if (process.env.NODE_ENV === "production" && process.env.SMOKE_TEST_LOCAL_DATA !== "1") throw error;
    return getLocalWorkshops();
  }
}

const getCachedWorkshops = unstable_cache(loadWorkshops, ["published-workshop-catalogue-v1"], {
  revalidate: 60,
  tags: ["workshops"],
});

export async function getWorkshops(): Promise<WorkshopView[]> {
  return getCachedWorkshops();
}

export async function getWorkshop(slug: string) { return (await getWorkshops()).find((workshop) => workshop.slug === slug) || null; }
