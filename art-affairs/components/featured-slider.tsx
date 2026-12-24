"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ArtworkView } from "@/lib/data";
import { money } from "@/lib/data";
import { Arrow } from "./icons";
import { ArtworkVisual } from "./artwork-visual";
import Link from "next/link";
import type { Route } from "next";

export function FeaturedSlider({ artworks }: { artworks: ArtworkView[] }) {
  const slides = artworks.length ? artworks : [];
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStart = useRef<number | null>(null);
  const go = useCallback((direction: number) => {
    if (slides.length < 2) return;
    setActive((current) => (current + direction + slides.length) % slides.length);
  }, [slides.length]);

  useEffect(() => {
    if (paused || slides.length < 2) return;
    const timer = window.setInterval(() => go(1), 4500);
    return () => window.clearInterval(timer);
  }, [go, paused, slides.length]);

  if (!slides.length) return null;
  const current = slides[active];

  return <section className="relative min-h-[760px] overflow-hidden bg-[#e9ebee] lg:h-dvh lg:min-h-[720px]" aria-roledescription="carousel" aria-label="Featured artworks" tabIndex={0} onKeyDown={(event) => { if (event.key === "ArrowLeft") go(-1); if (event.key === "ArrowRight") go(1); }} onTouchStart={(event) => { touchStart.current = event.touches[0]?.clientX ?? null; }} onTouchEnd={(event) => { if (touchStart.current === null) return; const distance = event.changedTouches[0].clientX - touchStart.current; if (Math.abs(distance) > 45) go(distance < 0 ? 1 : -1); touchStart.current = null; }}>
    <div className="absolute inset-x-0 top-24 bottom-[210px] flex items-center justify-center lg:top-20 lg:bottom-[180px]">
      <div className="relative h-full w-full">
        {slides.map((art, index) => {
          let offset = index - active;
          if (offset > slides.length / 2) offset -= slides.length;
          if (offset < -slides.length / 2) offset += slides.length;
          const distance = Math.abs(offset);
          return <div key={art.id} className="absolute left-1/2 top-1/2 w-[52vw] max-w-[390px] transition-[transform,opacity] duration-700 ease-[cubic-bezier(.22,.75,.2,1)] md:w-[32vw] lg:w-[25vw]" style={{ transform: `translate(calc(-50% + ${offset * 29}vw), -50%) scale(${distance === 0 ? 1 : .68})`, opacity: distance > 2 ? 0 : distance === 0 ? 1 : .72, zIndex: 10 - distance }} aria-hidden={index !== active}>
            {distance === 0 && <div className={`absolute -inset-x-[13%] -inset-y-[10%] rounded-[999px] bg-[var(--slide-panel)] transition-colors duration-700 ${panelTone(art.palette)}`} aria-hidden="true"><span className="absolute left-1/2 top-[7%] -translate-x-1/2 text-[11px] text-white/75">Featured work</span><span className="absolute left-1/2 top-[13%] -translate-x-1/2 text-[clamp(90px,13vw,190px)] font-bold leading-none text-white/10">A</span></div>}
            <Link href={`/artworks/${art.slug}` as Route} className="focus-ring relative block" aria-label={`View ${art.title} by ${art.artist}`} tabIndex={index === active ? 0 : -1}>
              <ArtworkVisual art={art} className="aspect-[4/5] shadow-[0_22px_70px_rgba(15,20,18,.16)] transition-transform duration-300 hover:scale-[1.015]"/>
              {distance === 0 && <span className="absolute bottom-4 right-4 z-10 rounded-full bg-[#f1f1ec] px-4 py-2 text-[10px] font-semibold uppercase tracking-[.12em] shadow-sm">View details ↗</span>}
            </Link>
          </div>;
        })}
      </div>
    </div>

    <div className="absolute inset-x-5 bottom-8 z-20 flex items-end justify-between gap-5 md:inset-x-10 lg:inset-x-16 lg:bottom-11">
      <div className="min-w-0" aria-live="polite"><p className="mb-2 text-[11px] font-semibold uppercase tracking-[.19em]">{current.artist} · {current.year}</p><h1 className="max-w-[900px] truncate text-[clamp(48px,7vw,104px)] font-bold leading-[.82] tracking-[-.065em]">{titleParts(current.title).first} <span className="serif font-normal">{titleParts(current.title).rest}</span></h1><p className="mt-4 text-[12px] text-black/55">{current.medium} · {money(current.priceCents)}</p></div>
      <div className="mb-1 flex shrink-0 items-center gap-2 md:gap-3"><span className="mr-2 hidden text-[11px] tabular-nums text-black/55 sm:block">{String(active + 1).padStart(2, "0")} <i className="not-italic text-black/25">/ {String(slides.length).padStart(2, "0")}</i></span>{slides.length > 1 && <><button onClick={() => setPaused((value) => !value)} className="focus-ring grid h-11 w-11 place-items-center rounded-full border border-black/35 text-[12px] transition hover:bg-black hover:text-white" aria-label={paused ? "Resume featured artwork autoplay" : "Pause featured artwork autoplay"} aria-pressed={paused}>{paused ? "▶" : "Ⅱ"}</button><button onClick={() => go(-1)} className="focus-ring grid h-11 w-11 place-items-center rounded-full border border-black/35 transition hover:bg-black hover:text-white" aria-label="Previous featured artwork"><Arrow direction="left" className="h-4 w-4"/></button><button onClick={() => go(1)} className="focus-ring grid h-11 w-11 place-items-center rounded-full border border-black/35 transition hover:bg-black hover:text-white" aria-label="Next featured artwork"><Arrow className="h-4 w-4"/></button></>}</div>
    </div>
    {slides.length > 1 && <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 gap-1.5" aria-label="Choose featured artwork">{slides.map((art, index) => <button key={art.id} onClick={() => setActive(index)} className={`h-1.5 rounded-full transition-all ${index === active ? "w-8 bg-black" : "w-1.5 bg-black/25 hover:bg-black/50"}`} aria-label={`Show slide ${index + 1}: ${art.title}`} aria-current={index === active ? "true" : undefined}/>)}</div>}
  </section>;
}

function titleParts(title: string) { const [first, ...rest] = title.split(" "); return { first, rest: rest.join(" ") || "Untitled" }; }
function panelTone(palette: string) { return palette === "vermilion" ? "[--slide-panel:#b5523d]" : palette === "moss" ? "[--slide-panel:#5f7048]" : palette === "violet" ? "[--slide-panel:#71568b]" : palette === "ochre" ? "[--slide-panel:#a67d48]" : "[--slide-panel:#4568b6]"; }
