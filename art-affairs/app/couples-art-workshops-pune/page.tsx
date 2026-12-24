import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Header } from "@/components/header";
import { JsonLd } from "@/components/json-ld";
import { getWorkshops } from "@/lib/workshop-data";
import { absoluteUrl } from "@/lib/seo";
import { COUPLE_EVENT_SLUGS } from "@/lib/couple-events";

const title = "Couples Art Workshops in Pune | Art Affair";
const description = "Discover creative date experiences for couples in Pune. Compare Art Affair workshops, choose an experience and book your preferred date and time.";
const faqs = [
  { question: "What couples workshops are available in Pune?", answer: "Art Affair offers nine creative experiences for couples, including kintsugi-inspired art, terracotta painting, clay art, pipe-cleaner flowers, hand casting, terrarium making, personalised keychains, vision boards and handmade clay gifts." },
  { question: "Where are the couples workshops held?", answer: "The workshops are held at Café Mokara on FC Road in Shivajinagar, Pune." },
  { question: "Are materials included?", answer: "Yes. The required beginner-friendly art materials are included for each workshop." },
  { question: "Do we need prior art experience?", answer: "No. Every couples workshop is designed for beginners and includes basic guidance throughout the session." },
  { question: "Does one ticket admit both participants?", answer: "Most couples workshops admit two participants on one ticket. Forever in Bloom and Dream It, Make It are priced per participant, as clearly shown on their workshop pages." },
];

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  keywords: [
    "couples art workshop Pune",
    "creative date ideas Pune",
    "couple activities Pune",
    "art date Pune",
    "couple hand casting Pune",
    "pottery date Pune",
  ],
  alternates: { canonical: "/couples-art-workshops-pune" },
  openGraph: { type: "website", url: "/couples-art-workshops-pune", title, description },
};

export const dynamic = "force-dynamic";

export default async function CouplesArtWorkshopsPunePage() {
  const allWorkshops = await getWorkshops();
  const workshops = COUPLE_EVENT_SLUGS
    .map((slug) => allWorkshops.find((workshop) => workshop.slug === slug))
    .filter((workshop) => workshop?.published);

  return (
    <main className="min-h-screen bg-[#f1f1ec] text-[#151713]">
      <JsonLd
        data={[{
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: "Couples art workshops in Pune",
          numberOfItems: workshops.length,
          itemListElement: workshops.map((workshop, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: workshop?.title,
            url: absoluteUrl(`/workshops/${workshop?.slug}`),
          })),
        }, {
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: title,
          description,
          url: absoluteUrl("/couples-art-workshops-pune"),
          about: { "@type": "Thing", name: "Couples art workshops in Pune" },
          mainEntity: { "@type": "ItemList", numberOfItems: workshops.length },
        }, {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqs.map((faq) => ({ "@type": "Question", name: faq.question, acceptedAnswer: { "@type": "Answer", text: faq.answer } })),
        }, {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
            { "@type": "ListItem", position: 2, name: "Couples art workshops in Pune", item: absoluteUrl("/couples-art-workshops-pune") },
          ],
        }]}
      />
      <div className="relative h-24"><Header /></div>

      <section className="px-5 pb-16 pt-12 md:px-10 lg:px-16 lg:pb-24">
        <div className="mx-auto max-w-[1500px]">
          <p className="text-[11px] font-semibold uppercase tracking-[.2em] text-[#167b77]">Creative dates · Pune</p>
          <h1 className="mt-6 max-w-[1250px] text-[clamp(56px,9vw,132px)] font-bold leading-[.8] tracking-[-.075em]">
            Make something<br />together.
          </h1>
          <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_.75fr] lg:items-end">
            <p className="max-w-[720px] text-[19px] leading-8 text-black/65">
              Choose a relaxed art date, preserve a memory with hand casting, or get playful with clay. Every experience is beginner-friendly and designed to give you quality time away from the usual routine.
            </p>
            <div className="rounded-[22px] bg-[#dff4f2] p-6 text-[14px] leading-6 text-black/65">
              Booking with different art forms? Select <strong>Couple</strong> in Find Your Workshop and each participant can choose their own activity.
            </div>
          </div>
        </div>
      </section>

      <section className="px-5 pb-24 md:px-10 lg:px-16 lg:pb-32">
        <div className="mx-auto max-w-[1500px]">
          <div className="grid gap-5 md:grid-cols-2">
            {workshops.map((workshop) => workshop && (
              <article key={workshop.id} className="overflow-hidden rounded-[26px] bg-white shadow-[0_16px_45px_rgba(20,30,28,.07)]">
                <Link href={`/workshops/${workshop.slug}`} className="group block focus-ring">
                  <div className="relative aspect-[16/9] overflow-hidden bg-black/5">
                    {workshop.featuredImageUrl || workshop.imageUrl ? (
                      <Image
                        src={workshop.bannerImageUrl || workshop.featuredImageUrl || workshop.imageUrl || ""}
                        alt={`${workshop.title} couples workshop in Pune`}
                        fill
                        sizes="(max-width: 768px) 100vw, 50vw"
                        className="object-contain transition duration-500 group-hover:scale-[1.015]"
                      />
                    ) : null}
                  </div>
                  <div className="p-6 md:p-8">
                    <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] font-semibold uppercase tracking-[.14em] text-black/42">
                      <span>{workshop.durationMinutes} min · {workshop.admissionCount || 1} participant{(workshop.admissionCount || 1) > 1 ? "s" : ""}</span>
                      <span>₹{(workshop.priceCents / 100).toLocaleString("en-IN")}</span>
                    </div>
                    <h2 className="mt-5 text-[clamp(32px,4vw,54px)] font-semibold leading-[.92] tracking-[-.055em]">{workshop.title}</h2>
                    <p className="mt-5 line-clamp-3 max-w-[680px] text-[14px] leading-6 text-black/58">{workshop.shortDescription}</p>
                    <span className="mt-7 inline-flex rounded-full bg-[#39C9C3] px-5 py-3 text-[12px] font-semibold text-black">View dates & book →</span>
                  </div>
                </Link>
              </article>
            ))}
          </div>

          <div className="mt-12 flex flex-wrap gap-3">
            <Link href="/find-your-workshop?company=couple" className="rounded-full bg-[#171914] px-7 py-4 text-[13px] font-semibold text-white">Find our best match</Link>
            <Link href="/workshops" className="rounded-full border border-black/15 px-7 py-4 text-[13px] font-semibold">Browse every workshop</Link>
          </div>
          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-[13px] underline decoration-black/25 underline-offset-4"><Link href="/blog/hand-casting-in-pune">Read the hand casting guide</Link><Link href="/blog/creative-workshops-activities-in-pune">Explore creative activities in Pune</Link></div>
        </div>
      </section>

      <section className="border-t border-black/10 px-5 py-20 md:px-10 lg:px-16">
        <div className="mx-auto max-w-[1100px]">
          <p className="text-[11px] font-semibold uppercase tracking-[.2em] text-[#167b77]">Helpful answers</p>
          <h2 className="mt-4 text-[clamp(40px,6vw,72px)] font-bold leading-[.9] tracking-[-.06em]">Couples workshop FAQs</h2>
          <div className="mt-10 divide-y divide-black/10 border-y border-black/10">
            {faqs.map((faq) => <details key={faq.question} className="py-6"><summary className="cursor-pointer text-[17px] font-semibold">{faq.question}</summary><p className="mt-4 max-w-[850px] text-[14px] leading-6 text-black/60">{faq.answer}</p></details>)}
          </div>
        </div>
      </section>
    </main>
  );
}
