import type { ArtworkView } from "@/lib/data";
import { money } from "@/lib/data";
import { ArtworkVisual } from "./artwork-visual";

export function ArtCard({ art, index }: { art: ArtworkView; index: number }) {
  return <article className="group min-w-0">
    <div className="relative transition-transform duration-500 group-hover:-translate-y-2">
      <ArtworkVisual art={art} className="aspect-[4/5] rounded-[2px]"/>
      <span className="absolute left-4 top-4 z-10 rounded-full bg-[#f1f1ec]/90 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[.12em]">{String(index + 1).padStart(2, "0")}</span>
    </div>
    <div className="mt-4 flex items-start justify-between gap-5 border-t border-black/20 pt-3">
      <div><h3 className="text-[15px] font-semibold tracking-[-.02em]">{art.title}</h3><p className="mt-1 text-[12px] text-black/55">{art.artist} · {art.year}</p></div>
      <p className="whitespace-nowrap text-[13px]">{money(art.priceCents)}</p>
    </div>
  </article>;
}
