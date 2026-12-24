import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/header";
import { getWorkshops } from "@/lib/workshop-data";
import { WorkshopCatalogue } from "./workshop-catalogue";
import { JsonLd } from "@/components/json-ld";
import { absoluteUrl } from "@/lib/seo";

export const metadata: Metadata = { title: "Art & Craft Workshops in Pune", description: "Browse beginner-friendly painting, craft and social workshops in Pune. Compare dates, prices and creative experiences, then book with Art Affair.", alternates: { canonical: "/workshops" }, openGraph: { url: "/workshops", title: "Art & Craft Workshops in Pune", description: "Browse upcoming creative workshops, dates and prices from Art Affair." } };
export const dynamic = "force-dynamic";
export default async function WorkshopsPage() {
  const workshops = (await getWorkshops()).filter((workshop) => workshop.published);
  return <main className="min-h-screen bg-[#e8e8e2]"><JsonLd data={{ "@context": "https://schema.org", "@type": "ItemList", name: "Upcoming Art Affair workshops in Pune", itemListElement: workshops.map((workshop, index) => ({ "@type": "ListItem", position: index + 1, name: workshop.title, url: absoluteUrl(`/workshops/${workshop.slug}`) })) }} /><div className="relative h-24"><Header/></div><WorkshopCatalogue workshops={workshops}/><nav aria-label="Workshop guides" className="flex flex-wrap gap-5 px-5 pb-16 text-[13px] underline md:px-10 lg:px-16"><Link href="/events-in-pune">Creative events in Pune</Link><Link href="/activities-in-pune">Activities in Pune</Link><Link href="/family-activities-pune">Family activities in Pune</Link><Link href="/blog/creative-workshops-activities-in-pune">Workshop planning guide</Link></nav></main>;
}
