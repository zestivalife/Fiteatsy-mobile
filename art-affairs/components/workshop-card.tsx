import Image from "next/image";
import Link from "next/link";
import type { Route } from "next";
import type { WorkshopView } from "@/lib/workshops";
import { inr } from "@/lib/workshops";

export function WorkshopCard({ workshop, href }: { workshop: WorkshopView; href?: Route }) {
  const isCoupleWorkshop = workshop.tags.includes("Couples workshop");
  return <Link href={href || `/workshops/${workshop.slug}`} className="focus-ring group flex h-full cursor-pointer flex-col overflow-hidden rounded-[18px] bg-white shadow-[0_16px_45px_rgba(20,20,16,.08)] transition-transform hover:-translate-y-1" aria-label={`View and book ${workshop.title}`}>
    <article className="flex h-full flex-col">
    <div className={`relative block overflow-hidden bg-[#d9d5cb] ${isCoupleWorkshop ? "aspect-[16/9]" : "aspect-[4/5]"}`}>
      {workshop.imageUrl ? <Image src={workshop.imageUrl} alt={workshop.title} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw" quality={75} loading="lazy" className={`${isCoupleWorkshop ? "object-contain" : "object-cover"} transition duration-700 group-hover:scale-[1.02]`}/> : null}
      <span className="absolute left-3 top-3 rounded-full bg-[#f1f1ec]/90 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[.12em] backdrop-blur">{workshop.category}</span>
    </div>
    <div className="flex flex-1 flex-col p-4"><p className="text-[10px] font-semibold uppercase tracking-[.12em] text-black/45">Every day · 1:00 PM–5:00 PM</p><h2 className="mt-2 text-[21px] font-semibold leading-[1.05] tracking-[-.04em] group-hover:underline">{workshop.title}</h2><p className="mt-2 truncate text-[11px] text-black/48">{workshop.venue}</p><div className="mt-auto flex items-end justify-between border-t border-black/10 pt-4"><p className="text-[20px] font-semibold tracking-[-.04em]">{inr(workshop.priceCents)}<span className="ml-1 text-[9px] font-normal text-black/40">onwards</span></p><span className="text-[11px] font-semibold">View ↗</span></div></div>
    </article>
  </Link>;
}
