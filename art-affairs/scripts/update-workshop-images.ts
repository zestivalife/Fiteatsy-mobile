import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

type WorkshopRecord = {
  slug: string;
  title: string;
  category?: string;
  imageUrl?: string | null;
  featuredImageUrl?: string | null;
  bannerImageUrl?: string | null;
  galleryUrls?: string[];
};

type ImageSet = { primary: string; gallery?: string[] };

const original = (name: string) => `/workshops/original-outputs/${name}`;
const generated = (name: string) => `/workshops/generated/${name}`;

const assets = {
  texture: original("gold-3d-texture-canvas-1.jpeg"),
  textureWhite: original("white-3d-texture-canvas.jpeg"),
  textureLines: original("gold-line-texture-canvas.jpeg"),
  galaxy: original("galaxy-canvas-painting.jpeg"),
  photoFrame: original("doodle-clay-photo-frame.jpeg"),
  koi: original("koi-pond-clay-art.jpeg"),
  ticTacToe: original("clay-tic-tac-toe.jpeg"),
  eyeglass: original("clay-eyeglass-holder.jpeg"),
  houses: original("clay-miniature-houses.jpeg"),
  owl: original("clay-owl-magnet.jpeg"),
  coupleKeychains: original("clay-couple-keychains.jpeg"),
  food: original("miniature-food-thali.jpeg"),
  donuts: original("miniature-donut-board.jpeg"),
  mushroom: original("clay-mushroom-house.jpeg"),
  kawaii: original("clay-kawaii-food.jpeg"),
  beach: original("resin-beach-art.jpeg"),
  acrylic: generated("acrylic-pour-art.png"),
  african: generated("african-art.png"),
  basket: generated("african-coil-basket.png"),
  couple: generated("couples-art-date.png"),
  candle: generated("candle-painting.png"),
  crochet: generated("crochet-workshop.png"),
  terrarium: generated("terrarium-workshop.png"),
  pottery: generated("hand-built-pottery.png"),
  glass: generated("glass-cup-painting.png"),
  resin: generated("resin-geode-art.png"),
  lamp: generated("flower-lamp.png"),
  gond: generated("gond-art.png"),
} as const;

const exact: Record<string, ImageSet> = {
  "3d-canvas-clay-art": { primary: assets.texture, gallery: [assets.texture, assets.textureWhite, assets.textureLines] },
  "3d-magic-canvas-painting": { primary: assets.galaxy },
  "a-couples-art-date": { primary: assets.couple },
  "acrylic-affair": { primary: assets.acrylic },
  "acrylic-pour-art": { primary: assets.acrylic },
  "african-art": { primary: assets.african },
  "african-coil-basket": { primary: assets.basket },
  "art-date": { primary: assets.couple },
  "boho-texture-painting": { primary: assets.textureWhite, gallery: [assets.textureWhite, assets.texture, assets.textureLines] },
  "clay-home-decor": { primary: assets.eyeglass, gallery: [assets.eyeglass, assets.houses, assets.mushroom] },
  "clay-miniature-magnet": { primary: assets.owl, gallery: [assets.owl, assets.coupleKeychains, assets.kawaii] },
  "clay-miniature-world": { primary: assets.houses, gallery: [assets.houses, assets.mushroom, assets.kawaii] },
  "clay-tic-tac-toe": { primary: assets.ticTacToe },
  "diy-clay-keychain": { primary: assets.coupleKeychains },
  "doodle-clay-frame": { primary: assets.photoFrame },
  "gond-art-workshop": { primary: assets.gond },
  "hand-made-photo-frames": { primary: assets.photoFrame },
  "koi-pond-resin-art": { primary: assets.koi },
  "lippan-art": { primary: assets.texture },
  "miniature-food": { primary: assets.food, gallery: [assets.food, assets.donuts, assets.kawaii] },
  "resin-beach-art": { primary: assets.beach },
  "resin-geode-art": { primary: assets.resin },
  "tissue-texture-art": { primary: assets.textureLines, gallery: [assets.textureLines, assets.textureWhite, assets.texture] },
};

function selectImages(workshop: WorkshopRecord): ImageSet {
  const fixed = exact[workshop.slug];
  if (fixed) return fixed;

  const value = `${workshop.slug} ${workshop.title} ${workshop.category ?? ""}`.toLowerCase();
  const has = (...terms: string[]) => terms.some((term) => value.includes(term));

  if (has("couple", "art date", "with strangers", "art therapy", "rage painting", "repair therapy")) return { primary: assets.couple };
  if (has("crochet", "amigurumi", "woolen", "yarn", "punch needle", "embroidery", "stitching", "fuxico", "felt", "jogakbo", "shibori")) return { primary: assets.crochet };
  if (has("terrarium", "moss garden", "zen garden", "rock garden", "cactus rock")) return { primary: assets.terrarium };
  if (has("candle", "wax flower")) return { primary: assets.candle };
  if (has("lamp", "lantern")) return { primary: assets.lamp };
  if (has("glass", "mug painting", "steel jar", "bottle")) return { primary: assets.glass };
  if (has("resin", "kintsugi", "mirror")) return { primary: assets.resin };
  if (has("pottery", "planter", "gullak")) return { primary: assets.pottery };
  if (has("clay", "miniature", "sculpt", "mural", "magnet", "trinkle", "alebrije", "ganesha", "karakuri", "cute bunny")) {
    return { primary: assets.houses, gallery: [assets.houses, assets.owl, assets.kawaii, assets.food] };
  }
  if (has("texture", "3d", "lippan", "jute rope", "foil", "casting")) return { primary: assets.texture, gallery: [assets.texture, assets.textureWhite, assets.textureLines] };
  if (has("african", "tribal", "tinga", "mandana", "aipan", "cheriyal", "huichol", "moroccan", "jharokha", "pichwai", "folk")) return { primary: assets.african };
  if (has("basket", "bead", "bracelet", "charm", "kumihimo", "maedup", "jewelry")) return { primary: assets.basket };
  if (has("gond", "botanical", "flower", "ikebana", "nature print", "cherry blossom")) return { primary: assets.gond };
  if (has("beach", "coral", "fish bowl", "koi pond")) return { primary: assets.beach };
  if (has("pour", "fluid", "ebru", "suminagashi", "encaustic", "bubble", "scrape", "flow")) return { primary: assets.acrylic };
  if (has("night", "galaxy", "moon", "neon", "glitter", "glow", "mars", "northern light")) return { primary: assets.galaxy };
  if (has("paper", "collage", "quilling", "journaling", "momigami", "chigiri", "papel", "furoshiki", "photo frame", "polaroid")) return { primary: assets.photoFrame };
  if (has("food", "chocolate", "donut", "kawaii")) return { primary: assets.food, gallery: [assets.food, assets.donuts, assets.kawaii] };
  if (has("painting", "paint", "art", "pastel", "pencil", "charcoal", "watercolor", "sumi-e", "sand", "pixel")) return { primary: assets.gond, gallery: [assets.gond, assets.galaxy, assets.acrylic] };
  return { primary: assets.texture, gallery: [assets.texture, assets.galaxy, assets.gond] };
}

function applyImages(workshop: WorkshopRecord): WorkshopRecord {
  const images = selectImages(workshop);
  const gallery = images.gallery ?? [images.primary];
  return {
    ...workshop,
    imageUrl: images.primary,
    featuredImageUrl: images.primary,
    bannerImageUrl: images.primary,
    galleryUrls: [...new Set(gallery)],
  };
}

async function updateJson(relativePath: string) {
  const filePath = path.join(process.cwd(), relativePath);
  const contents = await readFile(filePath, "utf8");
  const workshops = JSON.parse(contents) as WorkshopRecord[];
  const updated = workshops.map(applyImages);
  await writeFile(filePath, `${JSON.stringify(updated, null, 2)}\n`);
  return updated.length;
}

async function updateDatabase() {
  if (!process.env.DATABASE_URL) return 0;
  const prisma = new PrismaClient();
  try {
    const workshops = await prisma.workshop.findMany({ select: { slug: true, title: true, category: true } });
    await prisma.$transaction(
      workshops.map((workshop) => {
        const images = selectImages(workshop);
        const gallery = images.gallery ?? [images.primary];
        return prisma.workshop.update({
          where: { slug: workshop.slug },
          data: {
            imageUrl: images.primary,
            featuredImageUrl: images.primary,
            bannerImageUrl: images.primary,
            galleryUrls: [...new Set(gallery)],
          },
        });
      }),
    );
    return workshops.length;
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const generatedCount = await updateJson("lib/workshops.generated.json");
  const runtimeCount = await updateJson("data/workshops.runtime.json");
  const databaseCount = await updateDatabase();

  console.log(`Updated workshop images: generated=${generatedCount}, runtime=${runtimeCount}, database=${databaseCount}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
