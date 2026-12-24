"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Arrow } from "./icons";
import type { WorkshopView } from "@/lib/workshops";
import { inr } from "@/lib/workshops";

export function WorkshopFeaturedSlider({ workshops }: { workshops: WorkshopView[] }) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [cycle, setCycle] = useState(0);
  const touchStart = useRef<number | null>(null);
  const go = useCallback((direction: number) => {
    if (workshops.length < 2) return;
    setActive((current) => (current + direction + workshops.length) % workshops.length);
    setCycle((current) => current + 1);
  }, [workshops.length]);

  const select = useCallback((index: number) => {
    setActive(index);
    setCycle((current) => current + 1);
  }, []);

  useEffect(() => {
    if (paused || workshops.length < 2) return;
    const timer = window.setTimeout(() => {
      setActive((current) => (current + 1) % workshops.length);
      setCycle((current) => current + 1);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [active, cycle, paused, workshops.length]);

  if (!workshops.length) return null;
  const current = workshops[Math.min(active, workshops.length - 1)];
  const image = current.featuredImageUrl || current.bannerImageUrl || current.imageUrl;

  return <section className="relative min-h-[720px] overflow-hidden bg-[#171914] text-white lg:h-dvh lg:min-h-[720px]" aria-roledescription="carousel" aria-label="Featured workshops" tabIndex={0} onKeyDown={(event) => { if (event.key === "ArrowLeft") go(-1); if (event.key === "ArrowRight") go(1); }} onTouchStart={(event) => { touchStart.current = event.touches[0]?.clientX ?? null; }} onTouchEnd={(event) => { if (touchStart.current === null) return; const distance = event.changedTouches[0].clientX - touchStart.current; if (Math.abs(distance) > 45) go(distance < 0 ? 1 : -1); touchStart.current = null; }}>
    <div key={`${current.id}-${cycle}`} className="absolute inset-0 animate-[sliderReveal_.7s_ease-out]">
      {image && <Image src={image} alt={current.title} fill priority sizes="100vw" className="object-cover"/>}
    </div>
    <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/35 to-black/15"/>
    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/25"/>

    <div className="absolute inset-x-5 bottom-20 z-10 md:inset-x-10 lg:inset-x-16 lg:bottom-24">
      <p className="mb-5 text-[11px] font-semibold uppercase tracking-[.2em] text-white/70">Featured workshop · {current.category}</p>
      <h1 className="max-w-[1000px] text-[clamp(56px,9vw,132px)] font-bold leading-[.82] tracking-[-.065em]">{current.title}</h1>
      <p className="mt-6 max-w-[620px] text-[14px] leading-6 text-white/75">{current.shortDescription}</p>
      <div className="mt-8 flex flex-wrap items-center gap-4">
        <Link href={`/workshops/${current.slug}`} className="focus-ring inline-flex cursor-pointer items-center gap-5 rounded-full bg-[#39C9C3] px-7 py-4 text-[13px] font-semibold text-black transition hover:bg-[#66d8d3]">View &amp; book · {inr(current.priceCents)} <Arrow className="h-4 w-4"/></Link>
        <span className="text-[12px] text-white/70">{current.durationMinutes} min · Age {current.ageLimit} · {current.venue}</span>
      </div>
    </div>

    {workshops.length > 1 && <div className="absolute bottom-7 right-5 z-20 flex items-center gap-3 md:right-10 lg:right-16">
      <span className="mr-2 text-[11px] tabular-nums text-white/70">{String(active + 1).padStart(2, "0")} / {String(workshops.length).padStart(2, "0")}</span>
      <button type="button" onClick={() => setPaused((value) => !value)} className="focus-ring grid h-11 w-11 cursor-pointer place-items-center rounded-full border border-white/45 text-[12px] transition hover:bg-white hover:text-black" aria-label={paused ? "Resume workshop autoplay" : "Pause workshop autoplay"} aria-pressed={paused}>{paused ? "▶" : "Ⅱ"}</button>
      <button type="button" onClick={() => go(-1)} className="focus-ring grid h-11 w-11 cursor-pointer place-items-center rounded-full border border-white/45 transition hover:bg-white hover:text-black" aria-label="Previous featured workshop"><Arrow direction="left" className="h-4 w-4"/></button>
      <button type="button" onClick={() => go(1)} className="focus-ring grid h-11 w-11 cursor-pointer place-items-center rounded-full border border-white/45 transition hover:bg-white hover:text-black" aria-label="Next featured workshop"><Arrow className="h-4 w-4"/></button>
    </div>}
    {workshops.length > 1 && <div className="absolute bottom-7 left-5 z-20 flex gap-2 md:left-10 lg:left-16" aria-label="Choose featured workshop">
      {workshops.map((workshop, index) => <button key={workshop.id} type="button" onClick={() => select(index)} className={`h-1.5 cursor-pointer rounded-full transition-all ${index === active ? "w-10 bg-[#39C9C3]" : "w-4 bg-white/45 hover:bg-white"}`} aria-label={`Show ${workshop.title}`} aria-current={index === active ? "true" : undefined}/>) }
    </div>}
    <span className="sr-only">{image ? `Showing image for ${current.title}` : `Showing ${current.title}`}</span>
  </section>;
}
