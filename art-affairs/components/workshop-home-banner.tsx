import Image from "next/image";
import Link from "next/link";
import type { WorkshopView } from "@/lib/workshops";
import { inr } from "@/lib/workshops";

export function WorkshopHomeBanner({ workshop }: { workshop: WorkshopView }) {
  const image = workshop.featuredImageUrl || workshop.bannerImageUrl || workshop.imageUrl;
  return <section className="px-5 py-16 md:px-10 lg:px-16 lg:py-24"><Link href={`/workshops/${workshop.slug}`} className="group relative block min-h-[520px] overflow-hidden rounded-[30px] bg-[#171914] text-white">{image && <Image src={image} alt={workshop.title} fill sizes="(max-width: 1200px) 100vw, 1400px" className="object-cover opacity-70 transition duration-700 group-hover:scale-[1.02]"/>}<span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-black/20"/><div className="absolute inset-x-0 bottom-0 z-10 p-7 md:p-12"><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-white/65">Featured workshop · Pune</p><h2 className="mt-4 max-w-[900px] text-[clamp(48px,8vw,104px)] font-bold leading-[.82] tracking-[-.065em]">{workshop.title}</h2><div className="mt-7 flex flex-wrap items-center gap-4 text-[12px]"><span className="rounded-full bg-[#39C9C3] px-5 py-3 font-semibold text-black">Book from {inr(workshop.priceCents)}</span><span>{workshop.durationMinutes} min · Age {workshop.ageLimit}</span></div></div></Link></section>;
}
