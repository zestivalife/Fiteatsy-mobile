import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/header";
import { Arrow } from "@/components/icons";
import { JsonLd } from "@/components/json-ld";
import { getWorkshops } from "@/lib/workshop-data";
import { absoluteUrl, localBusinessSchema, siteUrl } from "@/lib/seo";

const title = "Art Workshops in Pune at Café Mokara";
const description = "Explore beginner-friendly art and craft workshops in Pune at Café Mokara, FC Road. Compare current prices, durations, availability and booking details.";

export const metadata: Metadata = {
  title,
  description,
  keywords: [
    "art workshops in Pune",
    "workshops near me Pune",
    "art and craft workshop Pune",
    "weekend workshops Pune",
    "creative activities Pune",
    "couple activities Pune",
    "stress buster activities Pune",
    "FC Road workshops",
  ],
  alternates: { canonical: "/art-workshops-pune" },
  openGraph: {
    type: "website",
    url: "/art-workshops-pune",
    title,
    description,
    images: [{ url: "/blog/clay-art-workshop-pune-art-affair.png", width: 1792, height: 1024, alt: "Art Affair workshop in Pune" }],
  },
};

export const dynamic = "force-dynamic";

const faqs = [
  ["Where can I join an art workshop in Pune?", "Art Affair workshops take place at Café Mokara, Shop 318/7, opposite Deccan Education Society, FC Road, Shivajinagar, Pune 411004."],
  ["What times are the workshops available?", "Available dates and start times are shown on each workshop booking page and remain subject to availability."],
  ["How much does an Art Affair workshop cost?", "Workshop prices generally range from ₹499 to ₹1,999 per participant, depending on the chosen art form and materials."],
  ["Are the workshops suitable for beginners?", "Yes. Art Affair workshops are guided and beginner-friendly. No previous art experience is required unless an individual workshop page says otherwise."],
  ["Are materials included?", "Yes, the required materials are included unless the selected workshop page states otherwise."],
  ["Can couples or families choose different art forms?", "Yes. Couples, families and groups can attend together while selecting different available art forms for individual participants."],
  ["Can an art workshop help me relax?", "Many participants find focused, hands-on creative activity calming and refreshing. Art Affair workshops are recreational experiences and are not clinical therapy."],
] as const;

export default async function ArtWorkshopsPunePage() {
  const workshops = (await getWorkshops()).filter((workshop) => workshop.published);
  const featured = workshops.slice(0, 12);
  const itemList = featured.map((workshop, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name: workshop.title,
    url: absoluteUrl(`/workshops/${workshop.slug}`),
  }));
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map(([question, answer]) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } })),
  };

  return (
    <main className="min-h-screen bg-[#f1f1ec] text-[#151713]">
      <JsonLd data={[
        localBusinessSchema(),
        faqSchema,
        { "@context": "https://schema.org", "@type": "ItemList", name: "Art workshops in Pune", numberOfItems: workshops.length, itemListElement: itemList },
        { "@context": "https://schema.org", "@type": "WebPage", name: title, description, url: `${siteUrl}/art-workshops-pune`, about: { "@id": `${siteUrl}/#organization` }, inLanguage: "en-IN" },
      ]} />
      <div className="relative h-24"><Header /></div>

      <section className="px-5 pb-20 pt-12 md:px-10 lg:px-16 lg:pb-28">
        <div className="mx-auto max-w-[1500px]">
          <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#167b77]">Pune · FC Road · Daily creative experiences</p>
          <h1 className="mt-6 max-w-[1280px] text-[clamp(58px,9vw,138px)] font-bold leading-[.8] tracking-[-.075em]">Art workshops<br />in <span className="serif font-normal text-[#259f9a]">Pune.</span></h1>
          <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_1fr] lg:items-end">
            <p className="max-w-[680px] text-[19px] leading-8 text-black/68">Art Affair offers guided, beginner-friendly art and craft workshops at Café Mokara on FC Road. Choose your art form, take a one-hour creative break and leave with something handmade by you.</p>
            <div className="grid grid-cols-2 gap-2 text-center"><Fact value={`${workshops.length}+`} label="listed art forms" /><Fact value="60" label="minutes for most sessions" /></div>
          </div>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/workshops" className="inline-flex cursor-pointer items-center gap-4 rounded-full bg-[#171914] px-7 py-4 text-[13px] font-semibold text-white">Browse workshops <Arrow className="h-4 w-4" /></Link>
            <Link href="/find-your-workshop" className="inline-flex cursor-pointer items-center gap-4 rounded-full border border-black/15 px-7 py-4 text-[13px] font-semibold">Find my creative match</Link>
          </div>
        </div>
      </section>

      <section className="bg-[#171914] px-5 py-16 text-white md:px-10 lg:px-16">
        <div className="mx-auto grid max-w-[1500px] gap-8 md:grid-cols-3">
          <Info title="When" text="Dates and start times vary by listing. Check the individual workshop page for current availability." />
          <Info title="Where" text="Café Mokara, Shop 318/7, opposite Deccan Education Society, FC Road, Shivajinagar, Pune 411004." />
          <Info title="Price & format" text="₹499–₹1,999 depending on the art form. Most sessions last one hour and include materials and beginner guidance." />
        </div>
      </section>

      <section className="px-5 py-20 md:px-10 lg:px-16 lg:py-28">
        <div className="mx-auto max-w-[1500px]">
          <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-black/45">Popular creative experiences</p>
          <h2 className="mt-5 max-w-[1000px] text-[clamp(48px,7vw,92px)] font-bold leading-[.86] tracking-[-.065em]">Choose the art form that fits your <span className="serif font-normal text-[#259f9a]">mood.</span></h2>
          <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((workshop) => <Link key={workshop.id} href={`/workshops/${workshop.slug}`} className="group flex min-h-[180px] cursor-pointer flex-col justify-between rounded-[22px] bg-white p-6 transition hover:-translate-y-1 hover:shadow-[0_18px_50px_rgba(20,30,28,.1)]"><span className="text-[10px] uppercase tracking-[.16em] text-black/40">{workshop.category} · ₹{(workshop.priceCents / 100).toLocaleString("en-IN")}</span><h3 className="mt-10 text-[28px] font-semibold leading-[.95] tracking-[-.05em]">{workshop.title}</h3><span className="mt-5 text-[11px] font-semibold text-[#167b77]">View details →</span></Link>)}
          </div>
        </div>
      </section>

      <section className="bg-[#dff4f2] px-5 py-20 md:px-10 lg:px-16 lg:py-28">
        <div className="mx-auto max-w-[1100px]">
          <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-black/45">Direct answers</p>
          <h2 className="mt-5 text-[clamp(46px,6vw,80px)] font-bold leading-[.88] tracking-[-.06em]">Questions about workshops in Pune.</h2>
          <div className="mt-10 divide-y divide-black/10 border-y border-black/10">{faqs.map(([question, answer]) => <details key={question} className="group py-6"><summary className="cursor-pointer list-none pr-8 text-[18px] font-semibold">{question}</summary><p className="mt-4 max-w-[850px] text-[14px] leading-6 text-black/60">{answer}</p></details>)}</div>
        </div>
      </section>
    </main>
  );
}

function Fact({ value, label }: { value: string; label: string }) {
  return <div className="rounded-[18px] bg-white px-3 py-5"><strong className="block text-[30px] tracking-[-.05em]">{value}</strong><span className="mt-1 block text-[10px] uppercase tracking-[.12em] text-black/45">{label}</span></div>;
}

function Info({ title, text }: { title: string; text: string }) {
  return <section className="border-t border-white/18 pt-5"><h2 className="text-[25px] font-semibold tracking-[-.045em] text-[#39C9C3]">{title}</h2><p className="mt-4 text-[13px] leading-6 text-white/60">{text}</p></section>;
}
