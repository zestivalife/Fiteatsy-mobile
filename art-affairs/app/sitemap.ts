import type { MetadataRoute } from "next";
import { getWorkshops } from "@/lib/workshop-data";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "https://artaffair.online";
  const staticRoutes: MetadataRoute.Sitemap = ["", "/workshops", "/art-workshops-pune", "/events-in-pune", "/activities-in-pune", "/family-activities-pune", "/couples-art-workshops-pune", "/venue/cafe-mokara", "/about", "/find-your-workshop", "/blog", "/blog/clay-art-workshop-pune", "/blog/hand-casting-in-pune", "/blog/creative-workshops-activities-in-pune", "/blog/couple-date-ideas-pune"].map((path) => ({ url: `${base}${path}`, lastModified: new Date(path === "/blog/couple-date-ideas-pune" ? "2026-12-21T00:00:00+05:30" : "2026-12-19T00:00:00+05:30"), changeFrequency: path === "/workshops" || path === "/art-workshops-pune" || path === "/events-in-pune" || path === "/activities-in-pune" || path === "/couples-art-workshops-pune" ? "daily" : "weekly", priority: path === "" ? 1 : path === "/workshops" || path === "/art-workshops-pune" || path === "/events-in-pune" || path === "/activities-in-pune" || path === "/couples-art-workshops-pune" ? 0.9 : path === "/find-your-workshop" || path.startsWith("/venue") || path.startsWith("/blog/") ? 0.8 : 0.7 }));
  try {
    const workshops = (await getWorkshops()).filter((workshop) => workshop.published);
    return [...staticRoutes, ...workshops.map((workshop) => ({ url: `${base}/workshops/${workshop.slug}`, lastModified: new Date(), changeFrequency: "weekly" as const, priority: 0.8 }))];
  } catch { return staticRoutes; }
}
