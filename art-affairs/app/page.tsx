import Image from "next/image";
import Link from "next/link";
import { Header } from "@/components/header";
import { Arrow } from "@/components/icons";
import { WorkshopCard } from "@/components/workshop-card";
import { getWorkshops } from "@/lib/workshop-data";
import { WorkshopFeaturedSlider } from "@/components/workshop-featured-slider";
import { CustomerStoriesSlider } from "@/components/customer-stories-slider";
import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { defaultDescription, localBusinessSchema, siteName, siteUrl } from "@/lib/seo";

export const metadata: Metadata = { title: { absolute: "Art & Craft Workshops in Pune | Art Affair" }, description: defaultDescription, alternates: { canonical: "/" } };

export const dynamic = "force-dynamic";

export default async function Home() {
  const workshops = (await getWorkshops()).filter((workshop) => workshop.published);
  const featuredWorkshops = workshops.filter((workshop) => workshop.featured);
  const currentWorkshops = workshops.slice(0, 5);
  const communityWorkshop = featuredWorkshops[1] || workshops[5] || workshops[0];
  const communityImage = communityWorkshop?.bannerImageUrl || communityWorkshop?.imageUrl;
  return <main>
    <JsonLd data={[localBusinessSchema(), { "@context": "https://schema.org", "@type": "WebSite", "@id": `${siteUrl}/#website`, name: siteName, url: siteUrl, description: defaultDescription, inLanguage: "en-IN", publisher: { "@id": `${siteUrl}/#organization` }, potentialAction: { "@type": "SearchAction", target: `${siteUrl}/workshops?q={search_term_string}`, "query-input": "required name=search_term_string" } }]} />
    <Header dark />
    <WorkshopFeaturedSlider workshops={featuredWorkshops.length ? featuredWorkshops : workshops.slice(0, 8)}/>

    <section id="collection" className="px-5 py-24 md:px-10 lg:px-16 lg:py-36">
      <div className="mb-16 flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div><p className="mb-4 text-[11px] font-semibold uppercase tracking-[.19em]">Happening at Art Affair</p><h2 className="text-[clamp(48px,7vw,100px)] font-bold leading-[.86] tracking-[-.065em]">Make something <span className="serif font-normal">memorable</span></h2></div>
        <div className="max-w-[360px]"><p className="text-[13px] leading-5 text-black/55">Discover hands-on art experiences in Pune—from painting and pottery to playful social workshops.</p><Link href="/workshops" className="focus-ring mt-5 inline-flex cursor-pointer items-center gap-3 text-[12px] font-semibold underline underline-offset-4">Explore all workshops <Arrow className="h-4 w-4"/></Link></div>
      </div>
      <div className="grid grid-cols-1 gap-x-5 gap-y-14 sm:grid-cols-2 lg:grid-cols-5">{currentWorkshops.map((workshop) => <WorkshopCard key={workshop.id} workshop={workshop}/>)}</div>
    </section>

    <section className="px-5 pb-24 md:px-10 lg:px-16 lg:pb-36"><Link href={{ pathname: "/find-your-workshop" }} className="group mx-auto grid max-w-[1500px] cursor-pointer overflow-hidden rounded-[28px] bg-[#dff4f2] transition hover:-translate-y-1 hover:shadow-[0_28px_80px_rgba(20,55,52,.14)] lg:grid-cols-[1fr_420px]"><div className="flex flex-col justify-center p-8 md:p-12 lg:p-16"><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#167b77]">Not sure where to begin?</p><h2 className="mt-5 text-[clamp(48px,7vw,94px)] font-bold leading-[.86] tracking-[-.065em]">Meet your creative <span className="serif font-normal">match.</span></h2><p className="mt-6 max-w-[560px] text-[13px] leading-6 text-black/55">Answer four quick questions and get workshop recommendations shaped around your mood, interests, company and budget.</p><span className="mt-8 inline-flex w-fit items-center gap-4 rounded-full bg-[#171914] px-6 py-3.5 text-[12px] font-semibold text-white">Find my workshop <Arrow className="h-4 w-4 transition group-hover:translate-x-1"/></span></div><div className="relative min-h-[340px]"><Image src="/workshops/pexels/7585762.jpg" alt="Creative workshop materials" fill sizes="(max-width: 1024px) 100vw, 420px" className="object-cover"/></div></Link></section>

    {communityWorkshop && <section id="community" className="grid bg-[#171914] text-[#f1f1ec] lg:grid-cols-2">
      <div className="flex min-h-[560px] flex-col justify-between px-5 py-16 md:px-10 lg:px-16 lg:py-20">
        <p className="text-[11px] uppercase tracking-[.19em] text-white/55">Meet · Create · Connect</p>
        <div><h2 className="text-[clamp(56px,8vw,112px)] font-bold leading-[.8] tracking-[-.07em]">Art feels better<br/><span className="serif font-normal text-[#39C9C3]">together</span></h2><p className="mt-8 max-w-[470px] text-[14px] leading-6 text-white/60">Art Affair brings people together through welcoming, guided creative experiences. Come as you are, learn something new, and leave with something made by you.</p></div>
        <Link href={`/workshops/${communityWorkshop.slug}`} className="focus-ring mt-12 flex w-fit cursor-pointer items-center gap-5 rounded-full bg-[#39C9C3] px-6 py-3 text-[13px] font-semibold text-black transition hover:bg-[#66d8d3]">Join {communityWorkshop.title} <Arrow className="h-4 w-4"/></Link>
      </div>
      <div className="relative min-h-[560px] overflow-hidden bg-white/5">{communityImage && <Image src={communityImage} alt={communityWorkshop.title} fill sizes="(max-width: 1024px) 100vw, 50vw" className="object-cover"/>}<span className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent"/></div>
    </section>}

    <CustomerStoriesSlider/>

    <section className="px-5 py-24 md:px-10 lg:px-16 lg:py-32"><div className="mx-auto max-w-[1500px]"><div className="mb-10 flex items-end justify-between gap-6"><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-black/45">From the journal</p><h2 className="mt-4 text-[clamp(46px,6vw,84px)] font-bold leading-[.88] tracking-[-.06em]">Art for a better <span className="serif font-normal text-[#259f9a]">day.</span></h2></div><Link href={{ pathname: "/blog" }} className="hidden text-[12px] font-semibold underline underline-offset-4 sm:block">Explore the journal</Link></div><Link href={{ pathname: "/blog/clay-art-workshop-pune" }} className="group grid cursor-pointer overflow-hidden rounded-[28px] bg-white lg:grid-cols-[.9fr_1.1fr]"><div className="relative min-h-[360px]"><Image src="/blog/clay-art-workshop-pune-art-affair.png" alt="Friends enjoying a relaxing clay art workshop in Pune" fill sizes="(max-width: 1024px) 100vw, 45vw" className="object-cover transition duration-700 group-hover:scale-[1.025]"/></div><div className="flex flex-col justify-center p-8 md:p-12 lg:p-16"><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#167b77]">Clay art · Creative wellbeing</p><h3 className="mt-5 text-[clamp(40px,5vw,72px)] font-bold leading-[.9] tracking-[-.055em]">Shape your stress into something beautiful.</h3><p className="mt-6 max-w-[580px] text-[14px] leading-6 text-black/55">How a beginner-friendly clay workshop creates room for relaxation, expression and genuine connection.</p><span className="mt-8 inline-flex w-fit items-center gap-4 rounded-full bg-[#171914] px-6 py-3.5 text-[12px] font-semibold text-white">Read the article <Arrow className="h-4 w-4 transition group-hover:translate-x-1"/></span></div></Link></div></section>

    <footer className="flex flex-col justify-between gap-10 px-5 py-12 md:flex-row md:px-10 lg:px-16"><p className="text-[26px] font-semibold tracking-[-.05em]">Art Affair</p><div className="flex gap-7 text-[12px] text-black/55"><span>Pune · Meet · Create · Connect</span><span>© 2026</span></div></footer>
  </main>;
}
