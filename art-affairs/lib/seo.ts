import type { WorkshopView } from "@/lib/workshops";

export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://artaffair.online";
export const siteName = "Art Affair";
export const defaultDescription = "Discover and book beginner-friendly art and craft workshops in Pune. Meet, create and connect with Art Affair at Café Mokara.";
export const venueName = "Café Mokara";
export const venueStreetAddress = "Shop 318/7, opposite Deccan Education Society, FC Road, Shivajinagar";
export const venuePostalCode = "411004";

export function absoluteUrl(path = "") {
  return new URL(path, siteUrl).toString();
}

export function workshopEventSchema(workshop: WorkshopView) {
  const image = workshop.bannerImageUrl || workshop.imageUrl;
  const sessions = workshop.sessions.map((value) => new Date(value)).filter((value) => !Number.isNaN(value.getTime())).sort((a, b) => a.getTime() - b.getTime());
  const firstSession = sessions[0];
  const lastSession = sessions.at(-1);
  const endsAt = lastSession ? new Date(lastSession.getTime() + workshop.durationMinutes * 60_000) : undefined;
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: workshop.title,
    description: workshop.shortDescription,
    image: image ? [absoluteUrl(image)] : undefined,
    startDate: firstSession?.toISOString(),
    endDate: endsAt?.toISOString(),
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    eventStatus: "https://schema.org/EventScheduled",
    duration: `PT${workshop.durationMinutes}M`,
    inLanguage: ["en", "hi", "mr"],
    isAccessibleForFree: false,
    maximumAttendeeCapacity: workshop.capacity,
    remainingAttendeeCapacity: workshop.ticketsRemaining,
    audience: {
      "@type": "Audience",
      audienceType: workshop.tags.includes("Couples workshop") ? "Couples and partners" : "Beginners and art enthusiasts",
    },
    location: {
      "@type": "Place",
      name: venueName,
      address: {
        "@type": "PostalAddress",
        streetAddress: venueStreetAddress,
        addressLocality: "Pune",
        addressRegion: "Maharashtra",
        postalCode: venuePostalCode,
        addressCountry: "IN",
      },
    },
    offers: {
      "@type": "Offer",
      url: absoluteUrl(`/workshops/${workshop.slug}`),
      price: (workshop.priceCents / 100).toFixed(2),
      priceCurrency: "INR",
      availability: workshop.ticketsRemaining > 0 ? "https://schema.org/InStock" : "https://schema.org/SoldOut",
    },
    organizer: { "@type": "Organization", name: siteName, url: siteUrl },
    performer: { "@type": "Organization", name: siteName },
    url: absoluteUrl(`/workshops/${workshop.slug}`),
  };
}

export function localBusinessSchema() {
  return {
    "@context": "https://schema.org",
    "@type": ["Organization", "EducationalOrganization"],
    "@id": `${siteUrl}/#organization`,
    name: siteName,
    url: siteUrl,
    logo: absoluteUrl("/brand/art-affair-logo.png"),
    image: absoluteUrl("/blog/clay-art-workshop-pune-art-affair.png"),
    description: defaultDescription,
    slogan: "Meet. Create. Connect.",
    foundingDate: "2010",
    priceRange: "₹499–₹1,999",
    areaServed: { "@type": "City", name: "Pune" },
    location: { "@type": "Place", name: venueName, description: "Workshop venue used by Art Affair" },
    knowsAbout: ["Art workshops", "Craft workshops", "Clay art", "Canvas painting", "Creative wellbeing", "Beginner art classes"],
  };
}

const workshopSeo: Record<string, { title: string; description: string; keywords: string[] }> = {
  "hold-me-forever-couple-hand-casting": { title: "Couple Hand Casting Workshop in Pune", description: "Create one shared hand-casting keepsake in a beginner-friendly couples workshop near FC Road, Pune. View verified price, admission and booking details.", keywords: ["hand casting in Pune", "couple hand casting workshop Pune", "3D hand casting Pune", "anniversary activity Pune"] },
  "our-little-world-couple-terrarium-date": { title: "Couple Terrarium Workshop in Pune", description: "Build one shared 8-inch terrarium with plants and decorative elements at this beginner-friendly creative date workshop in Pune.", keywords: ["couple terrarium workshop Pune", "terrarium making Pune", "creative date ideas Pune"] },
  "shape-of-love-clay-date": { title: "Couple Clay Art Workshop in Pune", description: "Hand-build a simple heart-shaped clay keepsake together at a beginner-friendly couple clay art workshop near FC Road, Pune.", keywords: ["couple clay art workshop Pune", "handmade clay workshop Pune", "beginner clay activities Pune"] },
  "two-pots-one-love-terracotta-painting-date": { title: "Terracotta Pot Painting Workshop in Pune", description: "Paint two terracotta pots together, one for each participant, during a guided couple painting date in Shivajinagar, Pune.", keywords: ["terracotta painting workshop Pune", "couple pot painting Pune", "pottery painting activities Pune"] },
  "golden-bonds-couples-kintsugi-date": { title: "Kintsugi-Inspired Couple Workshop in Pune", description: "Create a shared ceramic keepsake with a decorative gold-effect, kintsugi-inspired technique at a beginner-friendly Pune workshop.", keywords: ["kintsugi inspired workshop Pune", "creative couple art workshops Pune", "art date Pune"] },
};

export function getWorkshopSeo(workshop: WorkshopView) {
  return workshopSeo[workshop.slug] || { title: `${workshop.title} Workshop in Pune`, description: `${workshop.shortDescription} View verified duration, admission, price and booking information for this Art Affair workshop in Pune.`, keywords: [workshop.title, `${workshop.category} workshop Pune`, "beginner-friendly workshops Pune"] };
}
