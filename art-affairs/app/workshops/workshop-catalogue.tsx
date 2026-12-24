"use client";
import { useMemo, useState } from "react";
import { WorkshopCard } from "@/components/workshop-card";
import type { WorkshopView } from "@/lib/workshops";

const coupleWorkshopSlugs = new Set([
  "golden-bonds-couples-kintsugi-date",
  "two-pots-one-love-terracotta-painting-date",
  "shape-of-love-clay-date",
  "forever-in-bloom-pipe-cleaner-bouquet",
  "hold-me-forever-couple-hand-casting",
  "our-little-world-couple-terrarium-date",
  "key-to-my-heart-couple-keychain-date",
  "dream-it-make-it-vision-board-workshop",
  "made-with-love-clay-gift-for-your-partner",
]);

export function WorkshopCatalogue({ workshops }: { workshops: WorkshopView[] }) {
  const [query, setQuery] = useState(""); const [category, setCategory] = useState("All"); const [sort, setSort] = useState("featured"); const [audience, setAudience] = useState<"all" | "couples">("all"); const [visibleCount, setVisibleCount] = useState(24);
  const categories = ["All", ...Array.from(new Set(workshops.flatMap((workshop) => workshop.tags))).sort()];
  const visible = useMemo(() => workshops.filter((workshop) => {
    const haystack = `${workshop.title} ${workshop.venue} ${workshop.category} ${workshop.tags.join(" ")} ${workshop.priceCents}`.toLowerCase();
    return (!query.trim() || haystack.includes(query.trim().toLowerCase())) && (category === "All" || workshop.tags.includes(category)) && (audience === "all" || coupleWorkshopSlugs.has(workshop.slug));
  }).sort((a, b) => sort === "price-low" ? a.priceCents - b.priceCents : sort === "price-high" ? b.priceCents - a.priceCents : Number(b.featured) - Number(a.featured)), [workshops, query, category, audience, sort]);
  const paged = visible.slice(0, visibleCount);
  return <section className="px-5 pb-24 pt-10 md:px-10 lg:px-16">
    <div className="grid gap-10 border-b border-black/10 pb-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(420px,.85fr)] lg:items-end lg:gap-16">
      <div className="max-w-[760px]"><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-black/45">Pune · Creative calendar</p><h1 className="mt-5 text-[clamp(54px,8vw,112px)] font-bold leading-[.82] tracking-[-.07em]">Make time to <span className="serif font-normal">make.</span></h1><p className="mt-7 max-w-[530px] text-[14px] leading-6 text-black/55">Hands-on art, craft and social workshops. Choose a date, reserve your seat and arrive ready to experiment.</p></div>
      <div className="rounded-[24px] border border-black/10 bg-[#f5f5f0] p-4 shadow-[0_18px_55px_rgba(20,20,16,.08)] md:p-5">
        <p className="mb-3 text-[10px] font-semibold uppercase tracking-[.16em] text-black/45">Find your workshop</p>
        <label className="flex h-13 items-center rounded-full bg-white px-5"><span className="mr-3 text-[18px]" aria-hidden="true">⌕</span><span className="sr-only">Search workshops</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search workshop, venue or price" className="w-full bg-transparent text-[12px] outline-none"/></label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label><span className="sr-only">Filter by category</span><select value={category} onChange={(event) => setCategory(event.target.value)} className="h-12 w-full cursor-pointer rounded-full border-0 bg-white px-4 text-[11px] outline-none">{categories.map((item) => <option key={item} value={item}>{item === "All" ? "All categories" : item}</option>)}</select></label>
          <label><span className="sr-only">Sort workshops</span><select value={sort} onChange={(event) => setSort(event.target.value)} className="h-12 w-full cursor-pointer rounded-full border-0 bg-white px-4 text-[11px] outline-none"><option value="featured">Featured first</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option></select></label>
        </div>
        {(query || category !== "All") && <button type="button" onClick={() => { setQuery(""); setCategory("All"); }} className="mt-4 cursor-pointer text-[11px] font-semibold underline underline-offset-4">Clear search and filters</button>}
      </div>
    </div>
    <div className="mt-8 overflow-x-auto pb-1" role="tablist" aria-label="Workshop collections">
      <div className="inline-flex min-w-max rounded-full border border-black/10 bg-white p-1.5 shadow-[0_8px_24px_rgba(20,20,16,.06)]">
        <button type="button" role="tab" aria-selected={audience === "all"} onClick={() => { setAudience("all"); setVisibleCount(24); }} className={`cursor-pointer rounded-full px-5 py-3 text-[12px] font-semibold transition ${audience === "all" ? "bg-[#171914] text-white" : "text-black/55 hover:text-black"}`}>All workshops</button>
        <button type="button" role="tab" aria-selected={audience === "couples"} onClick={() => { setAudience("couples"); setVisibleCount(24); }} className={`cursor-pointer rounded-full px-5 py-3 text-[12px] font-semibold transition ${audience === "couples" ? "bg-[#39C9C3] text-black" : "text-black/55 hover:text-black"}`}>Couples workshops</button>
      </div>
    </div>
    <div className="mt-10 flex items-center justify-between"><p className="text-[11px] text-black/45">{visible.length} workshops</p>{(query || category !== "All") && <button onClick={() => { setQuery(""); setCategory("All"); }} className="text-[11px] underline">Clear filters</button>}</div>
    {visible.length ? <><div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{paged.map((workshop) => <WorkshopCard key={workshop.id} workshop={workshop}/>)}</div>{visibleCount < visible.length && <div className="mt-10 text-center"><button type="button" onClick={() => setVisibleCount((count) => count + 24)} className="cursor-pointer rounded-full bg-black px-7 py-3 text-[12px] font-semibold text-white transition hover:bg-black/80">Load more workshops</button></div>}</> : <div className="my-24 text-center"><p className="serif text-[42px]">No workshops found.</p><button onClick={() => { setQuery(""); setCategory("All"); setVisibleCount(24); }} className="mt-4 text-[12px] underline">Show every workshop</button></div>}
  </section>;
}
