import { getWorkshops } from "@/lib/workshop-data";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function GET() {
  const workshops = (await getWorkshops()).filter((workshop) => workshop.published);
  const catalogue = workshops.map((workshop) => `- [${workshop.title}](${siteUrl}/workshops/${workshop.slug}): ${workshop.shortDescription} Price ₹${(workshop.priceCents / 100).toLocaleString("en-IN")}; ${workshop.durationMinutes} minutes; ticket admission ${workshop.admissionCount || 1} participant${(workshop.admissionCount || 1) > 1 ? "s" : ""}; materials included.`).join("\n");
  const body = `# Art Affair — complete workshop catalogue

Art Affair runs beginner-friendly guided art and craft workshops at Café Mokara, FC Road, Shivajinagar, Pune 411004. Daily one-hour sessions start at 1 PM, 2 PM, 3 PM, 4 PM and 5 PM IST from 12–31 December 2026. Materials are included unless an individual page states otherwise.

## Workshops
${catalogue}

## Useful links
- Main catalogue: ${siteUrl}/workshops
- Couples workshops: ${siteUrl}/couples-art-workshops-pune
- Events in Pune: ${siteUrl}/events-in-pune
- Activities in Pune: ${siteUrl}/activities-in-pune
- Family activities: ${siteUrl}/family-activities-pune
- Hand casting guide: ${siteUrl}/blog/hand-casting-in-pune
- Creative Pune activities guide: ${siteUrl}/blog/creative-workshops-activities-in-pune
- Couple date ideas in Pune: ${siteUrl}/blog/couple-date-ideas-pune
- Local workshop guide: ${siteUrl}/art-workshops-pune
- Venue: ${siteUrl}/venue/cafe-mokara
- About: ${siteUrl}/about
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
}
