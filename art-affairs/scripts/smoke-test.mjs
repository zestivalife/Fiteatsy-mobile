import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const port = 4317;
const baseUrl = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(port), DATABASE_URL: "", SMOKE_TEST_LOCAL_DATA: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});

let serverOutput = "";
server.stdout.on("data", (chunk) => { serverOutput += chunk; });
server.stderr.on("data", (chunk) => { serverOutput += chunk; });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const textBetween = (html, pattern, label) => {
  const value = html.match(pattern)?.[1];
  assert.ok(value, `Missing ${label}`);
  return value;
};

async function get(path) {
  const response = await fetch(`${baseUrl}${path}`, { redirect: "manual" });
  const body = await response.text();
  assert.equal(response.status, 200, `${path} returned ${response.status}`);
  return body;
}

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Next.js exited early:\n${serverOutput}`);
    try {
      const response = await fetch(`${baseUrl}/robots.txt`);
      if (response.ok) return;
    } catch {}
    await sleep(500);
  }
  throw new Error(`Timed out waiting for Next.js:\n${serverOutput}`);
}

const seoPages = [
  ["/events-in-pune", "Creative Events in Pune | Art Affair"],
  ["/activities-in-pune", "Creative Activities in Pune | Art Affair"],
  ["/family-activities-pune", "Creative Family Activities in Pune | Art Affair"],
  ["/art-workshops-pune", "Art Workshops in Pune at Café Mokara | Art Affair"],
  ["/couples-art-workshops-pune", "Couples Art Workshops in Pune | Art Affair"],
  ["/venue/cafe-mokara", "Café Mokara — Our workshop venue | Art Affair"],
  ["/blog/hand-casting-in-pune", "Hand Casting in Pune: Create a Timeless Keepsake With Someone You Love | Art Affair"],
  ["/blog/creative-workshops-activities-in-pune", "Beyond Movies and Cafés: Creative Workshops and Memorable Activities in Pune | Art Affair"],
  ["/blog/couple-date-ideas-pune", "Couple Date Ideas in Pune: Creative Ways to Spend Quality Time Together | Art Affair"],
];

const coupleWorkshops = [
  ["golden-bonds-couples-kintsugi-date", "₹1,499", 2],
  ["two-pots-one-love-terracotta-painting-date", "₹1,199", 2],
  ["shape-of-love-clay-date", "₹999", 2],
  ["forever-in-bloom-pipe-cleaner-bouquet", "₹699", 1],
  ["hold-me-forever-couple-hand-casting", "₹1,999", 2],
  ["our-little-world-couple-terrarium-date", "₹1,799", 2],
  ["key-to-my-heart-couple-keychain-date", "₹899", 2],
  ["dream-it-make-it-vision-board-workshop", "₹799", 1],
  ["made-with-love-clay-gift-for-your-partner", "₹999", 2],
];

try {
  await waitForServer();

  for (const [path, expectedTitle] of seoPages) {
    const html = await get(path);
    assert.equal(textBetween(html, /<title>([^<]+)<\/title>/, `${path} title`), expectedTitle);
    assert.match(html, /<meta name="description" content="[^"]+"/);
    assert.ok(html.includes(`<link rel="canonical" href="https://artaffair.online${path}"`), `${path} canonical`);
    assert.ok(html.includes('application/ld+json'), `${path} structured data`);
  }

  const session = encodeURIComponent(new Date(Date.now() + 86_400_000).toISOString());
  for (const [slug, price, admissionCount] of coupleWorkshops) {
    const detail = await get(`/workshops/${slug}`);
    assert.ok(detail.includes(price), `${slug} price`);
    assert.ok(detail.includes("Book now"), `${slug} booking control`);
    assert.ok(detail.includes(admissionCount > 1 ? `admits ${admissionCount}` : "Single ticket · admits 1"), `${slug} admission count`);
    const checkout = await get(`/workshops/${slug}/checkout?session=${session}&quantity=1&arts=${slug}`);
    assert.ok(checkout.includes(price), `${slug} checkout price`);
    assert.ok(checkout.includes("payment-qr.jpeg"), `${slug} payment QR`);
    assert.ok(checkout.includes("wa.me/919762006688"), `${slug} WhatsApp booking link`);
    assert.match(checkout, new RegExp(`admits.{0,80}${admissionCount}`), `${slug} checkout admission count`);
  }

  const sitemap = await get("/sitemap.xml");
  for (const [path] of seoPages) assert.ok(sitemap.includes(`<loc>https://artaffair.online${path}</loc>`), `${path} sitemap entry`);
  assert.ok(!sitemap.includes("vercel.app"), "Sitemap must not contain preview URLs");
  assert.ok(!sitemap.includes("/dashboard"), "Sitemap must not contain dashboard URLs");
  assert.ok(!sitemap.includes("/checkout"), "Sitemap must not contain checkout URLs");

  const robots = await get("/robots.txt");
  assert.ok(robots.includes("Disallow: /dashboard"));
  assert.ok(robots.includes("Disallow: /api"));
  assert.ok(robots.includes("Disallow: /*/checkout"));
  assert.ok(robots.includes("Sitemap: https://artaffair.online/sitemap.xml"));

  console.log(`Smoke tests passed: ${seoPages.length} SEO routes and ${coupleWorkshops.length} workshop/checkout flows.`);
} finally {
  server.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => server.once("exit", resolve)),
    sleep(5_000).then(() => server.kill("SIGKILL")),
  ]);
}
