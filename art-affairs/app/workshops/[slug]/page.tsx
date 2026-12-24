import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Header } from "@/components/header";
import { WorkshopCard } from "@/components/workshop-card";
import { getWorkshop, getWorkshops } from "@/lib/workshop-data";
import { BookingPanel } from "./booking-panel";
import { JsonLd } from "@/components/json-ld";
import { absoluteUrl, getWorkshopSeo, workshopEventSchema } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const workshop = await getWorkshop((await params).slug);
  if (!workshop) return {};
  const seo = getWorkshopSeo(workshop);
  return {
    title: seo.title,
    description: seo.description,
    keywords: seo.keywords,
    alternates: { canonical: `/workshops/${workshop.slug}` },
    openGraph: {
      title: seo.title,
      description: seo.description,
      url: `/workshops/${workshop.slug}`,
      images: workshop.imageUrl ? [workshop.imageUrl] : [],
    },
    twitter: {
      card: "summary_large_image",
      title: seo.title,
      description: seo.description,
      images: workshop.imageUrl ? [workshop.imageUrl] : [],
    },
  };
}

export default async function WorkshopPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ package?: string; company?: string }>;
}) {
  const query = await searchParams;
  const workshop = await getWorkshop((await params).slug);
  if (!workshop) notFound();
  const allWorkshops = await getWorkshops();
  const related = allWorkshops
    .filter((item) => item.slug !== workshop.slug && item.published)
    .slice(0, 4);
  const detailImage = workshop.bannerImageUrl || workshop.imageUrl;
  const isCoupleWorkshop = workshop.tags.includes("Couples workshop");
  const faqSchema = workshop.faqs?.length ? {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: workshop.faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: { "@type": "Answer", text: faq.answer },
    })),
  } : null;
  return (
    <main className="min-h-screen bg-[#f1f1ec]">
      <JsonLd data={[workshopEventSchema(workshop), { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") }, { "@type": "ListItem", position: 2, name: "Workshops", item: absoluteUrl("/workshops") }, { "@type": "ListItem", position: 3, name: workshop.title, item: absoluteUrl(`/workshops/${workshop.slug}`) }] }, ...(faqSchema ? [faqSchema] : [])]} />
      <div className="relative h-24">
        <Header />
      </div>
      <div className="px-5 pb-24 md:px-10 lg:px-16">
        <Link
          href="/workshops"
          className="inline-flex items-center gap-2 py-5 text-[11px] text-black/55"
        >
          ← All workshops
        </Link>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.25fr)_420px] lg:items-start">
          <div>
            <div className="relative aspect-[3/2] overflow-hidden rounded-[26px] bg-[#d9d5cb]">
              {detailImage && (
                <Image
                  src={detailImage}
                  alt={workshop.title}
                  fill
                  priority
                  className={isCoupleWorkshop ? "object-contain" : "object-cover"}
                  sizes="(max-width: 1024px) 100vw, 65vw"
                />
              )}
            </div>
            <div className="mt-10">
              <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-black/45">
                {workshop.category} · Pune
              </p>
              <h1 className="mt-4 text-[clamp(48px,7vw,92px)] font-bold leading-[.88] tracking-[-.065em]">
                {workshop.title}
              </h1>
              <p className="mt-7 max-w-[720px] text-[17px] leading-7">
                {workshop.shortDescription}
              </p>
              <div className="mt-10 grid gap-4 md:grid-cols-2">
                <Info title="What to expect" text={workshop.description} />
                <Info
                  title="The details"
                  text={`Every day, 1:00 PM–5:00 PM · ${workshop.durationMinutes} minutes · Age ${workshop.ageLimit} · Materials included`}
                />
              </div>
              {workshop.disclaimer && <p className="mt-4 rounded-[16px] bg-[#e8f8f7] px-5 py-4 text-[12px] leading-5 text-[#0d6668]">{workshop.disclaimer}</p>}
              {Boolean(workshop.notes?.length) && (
                <section className="mt-8 rounded-[20px] border border-black/10 p-6">
                  <h2 className="text-[24px] font-semibold tracking-[-.04em]">Important notes</h2>
                  <ul className="mt-4 grid gap-3 text-[13px] leading-6 text-black/60">{workshop.notes?.map((note) => <li key={note} className="flex gap-3"><span aria-hidden="true">-</span><span>{note}</span></li>)}</ul>
                </section>
              )}
              {Boolean(workshop.faqs?.length) && (
                <section className="mt-8 rounded-[20px] border border-black/10 p-6">
                  <h2 className="text-[24px] font-semibold tracking-[-.04em]">Frequently asked questions</h2>
                  <div className="mt-4 divide-y divide-black/10">{workshop.faqs?.map((faq) => <details key={faq.question} className="py-4"><summary className="cursor-pointer text-[13px] font-semibold">{faq.question}</summary><p className="mt-3 text-[12px] leading-5 text-black/58">{faq.answer}</p></details>)}</div>
                </section>
              )}
              {workshop.slug === "hold-me-forever-couple-hand-casting" && <Link href="/blog/hand-casting-in-pune" className="mt-8 flex items-center justify-between rounded-[20px] bg-[#dff4f2] p-6 text-[15px] font-semibold"><span>What to expect from hand casting in Pune</span><span aria-hidden="true">→</span></Link>}
              {Boolean(workshop.terms?.length) && (
                <details className="mt-8 rounded-[20px] border border-black/10 p-6">
                  <summary className="cursor-pointer text-[20px] font-semibold tracking-[-.035em]">Terms and conditions</summary>
                  <ul className="mt-4 grid gap-3 text-[12px] leading-5 text-black/58">{workshop.terms?.map((term) => <li key={term} className="flex gap-3"><span aria-hidden="true">-</span><span>{term}</span></li>)}</ul>
                </details>
              )}
              <div className="mt-4 rounded-[20px] border border-black/10 p-6">
                <p className="text-[10px] font-semibold uppercase tracking-[.15em] text-black/45">
                  Venue
                </p>
                <h2 className="mt-3 text-[24px] font-semibold tracking-[-.04em]">
                  {workshop.venue}
                </h2>
                <p className="mt-2 max-w-xl text-[12px] leading-5 text-black/55">
                  {workshop.address}
                </p>
                {workshop.mapUrl && (
                  <a
                    href={workshop.mapUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 inline-block text-[11px] underline"
                  >
                    Open map ↗
                  </a>
                )}
              </div>
              {Boolean(workshop.videoUrls?.length) && (
                <section className="mt-12">
                  <h2 className="text-[36px] font-bold tracking-[-.05em]">
                    Watch the <span className="serif font-normal">process</span>
                  </h2>
                  <div className="mt-5 grid gap-3 sm:grid-cols-2">
                    {workshop.videoUrls?.map((url) => (
                      <a
                        key={url}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-[18px] bg-[#171914] p-6 text-white"
                      >
                        <span className="text-[10px] uppercase tracking-[.14em] text-white/45">
                          Workshop video
                        </span>
                        <p className="mt-6 text-[18px] font-semibold">
                          Play video ↗
                        </p>
                      </a>
                    ))}
                  </div>
                </section>
              )}
              {Boolean(workshop.reviews?.length) && (
                <section className="mt-12">
                  <h2 className="text-[36px] font-bold tracking-[-.05em]">
                    Participant{" "}
                    <span className="serif font-normal">reviews</span>
                  </h2>
                  <div className="mt-5 grid gap-3 md:grid-cols-2">
                    {workshop.reviews?.map((review, index) => (
                      <blockquote
                        key={`${review.name}-${index}`}
                        className="rounded-[18px] border border-black/10 p-6"
                      >
                        <p className="text-[#a67d00]">
                          {"★".repeat(review.rating)}
                          <span className="text-black/15">
                            {"★".repeat(5 - review.rating)}
                          </span>
                        </p>
                        <p className="mt-4 text-[14px] leading-6">
                          “{review.comment}”
                        </p>
                        <footer className="mt-4 text-[10px] font-semibold uppercase tracking-[.12em] text-black/45">
                          {review.name}
                        </footer>
                      </blockquote>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
          <BookingPanel workshop={workshop} packageId={query.package} company={query.company} artOptions={allWorkshops.filter((item) => item.published)} />
        </div>
        {related.length > 0 && (
          <section className="mt-24 border-t border-black/10 pt-14">
            <div className="mb-8 flex items-end justify-between">
              <h2 className="text-[42px] font-bold tracking-[-.055em]">
                You may also <span className="serif font-normal">like</span>
              </h2>
              <Link href="/workshops" className="text-[11px] underline">
                View all
              </Link>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {related.map((item) => (
                <WorkshopCard key={item.id} workshop={item} />
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
function Info({ title, text }: { title: string; text: string }) {
  return (
    <section className="rounded-[20px] border border-black/10 p-6">
      <h2 className="text-[21px] font-semibold tracking-[-.04em]">{title}</h2>
      <p className="mt-4 text-[13px] leading-6 text-black/58">{text}</p>
    </section>
  );
}
