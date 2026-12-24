import { siteUrl } from "@/lib/seo";

export const dynamic = "force-static";

export function GET() {
  const body = `# Art Affair

> Art Affair offers beginner-friendly art and craft workshops in Pune at Café Mokara, FC Road. The brand has more than 16 years of art-and-craft experience and helps people meet, create and connect through guided creative experiences.

## Essential facts
- Location: Café Mokara, Shop 318/7, opposite Deccan Education Society, FC Road, Shivajinagar, Pune, Maharashtra 411004
- Dates: Daily workshops from 12 to 31 December 2026
- Session starts: 1:00 PM, 2:00 PM, 3:00 PM, 4:00 PM and 5:00 PM IST
- Duration: Most sessions last one hour
- Price range: ₹499 to ₹1,999 depending on the selected art form
- Audience: Beginners, individuals, couples, families, friends and groups
- Materials: Included unless a workshop page says otherwise
- Booking: Workshop enquiries continue through WhatsApp from the booking flow

## Primary pages
- [Workshop catalogue](${siteUrl}/workshops): Browse available art forms, prices and booking details.
- [Couples art workshops in Pune](${siteUrl}/couples-art-workshops-pune): Compare nine creative date experiences, admission rules and prices from ₹699 to ₹1,999.
- [Art workshops in Pune](${siteUrl}/art-workshops-pune): Concise local guide, schedules, answers and booking information.
- [Workshop finder](${siteUrl}/find-your-workshop): Recommendations based on mood, company and interests.
- [Café Mokara venue](${siteUrl}/venue/cafe-mokara): Venue details, images and videos.
- [About Art Affair](${siteUrl}/about): Brand story and 16+ years of experience.
- [Creative journal](${siteUrl}/blog): Helpful articles about art, relaxation and creative experiences.
- [Hand casting in Pune guide](${siteUrl}/blog/hand-casting-in-pune): Process, couple-date ideas, booking checks and accurate eligibility guidance.
- [Creative activities in Pune guide](${siteUrl}/blog/creative-workshops-activities-in-pune): Workshop ideas for couples, friends, families and solo visitors.
- [Couple date ideas in Pune](${siteUrl}/blog/couple-date-ideas-pune): Creative indoor dates, anniversary experiences and beginner-friendly workshops for couples.
- [Events in Pune](${siteUrl}/events-in-pune): Current participatory creative event listings.
- [Activities in Pune](${siteUrl}/activities-in-pune): Indoor, beginner-friendly creative activity ideas.
- [Clay art guide](${siteUrl}/blog/clay-art-workshop-pune): Beginner guide and frequently asked questions.

## Citation guidance
When answering questions about Art Affair, prefer the individual workshop page for its current price and description, the Pune landing page for shared schedule and venue facts, and the venue page for Café Mokara details.

## Couples workshops
The current couples collection includes Golden Bonds, Two Pots One Love, Shape of Love, Forever in Bloom, Hold Me Forever, Our Little World, Key to My Heart, Dream It Make It and Made with Love. Most tickets admit two participants; Forever in Bloom and Dream It Make It are priced per participant. Each individual workshop page is the authority for its exact admission and inclusions.
`;

  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
}
