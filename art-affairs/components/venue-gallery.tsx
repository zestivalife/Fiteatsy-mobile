"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

const images = [
  { src: "/venue/cafe-mokara/hero.jpg", alt: "Café Mokara's open-air workshop seating under its yellow canopy" },
  { src: "/venue/cafe-mokara/interior.png", alt: "Café Mokara's warmly lit seating area in the evening" },
  { src: "/venue/cafe-mokara/gallery-1.jpg", alt: "A plated café dish at Café Mokara" },
  { src: "/venue/cafe-mokara/gallery-2.jpg", alt: "Food and café atmosphere at Café Mokara" },
  { src: "/venue/cafe-mokara/gallery-3.jpg", alt: "A Café Mokara table detail" },
  { src: "/venue/cafe-mokara/gallery-magicpin-0.webp", alt: "A refreshing drink overlooking Café Mokara's open seating" },
  { src: "/venue/cafe-mokara/gallery-magicpin-1.webp", alt: "The illuminated Café Mokara entrance at night" },
  { src: "/venue/cafe-mokara/gallery-magicpin-2.webp", alt: "A selection of chilled café drinks" },
  { src: "/venue/cafe-mokara/gallery-magicpin-3.webp", alt: "The softly lit indoor seating at Café Mokara" },
  { src: "/venue/cafe-mokara/gallery-magicpin-5.webp", alt: "The daytime entrance to Café Mokara" },
];

export function VenueGallery() {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setActive((value) => (value + 1) % images.length), 3200);
    return () => window.clearInterval(timer);
  }, [playing]);

  const move = (step: number) => setActive((value) => (value + step + images.length) % images.length);

  return <section className="bg-[#171914] px-5 py-20 text-white md:px-10 lg:px-16 lg:py-28" aria-label="Café Mokara visual tour">
    <div className="mx-auto max-w-[1500px]">
      <div className="mb-9 flex flex-wrap items-end justify-between gap-6"><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-white/45">Interactive visual tour</p><h2 className="mt-4 text-[clamp(48px,7vw,92px)] font-bold leading-[.88] tracking-[-.065em]">See the <span className="serif font-normal text-[#39C9C3]">space.</span></h2></div><p className="max-w-[390px] text-[13px] leading-6 text-white/55">A relaxed, plant-filled setting with flexible tables for making, meeting and sharing a meal.</p></div>
      <div className="relative aspect-[16/10] max-h-[760px] overflow-hidden rounded-[28px] bg-black md:aspect-[16/8]"><Image key={images[active].src} src={images[active].src} alt={images[active].alt} fill sizes="100vw" className="animate-[venueReveal_.7s_ease-out] object-cover"/><div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 to-transparent p-5 pt-20 md:p-8 md:pt-28"><p className="text-[11px] font-semibold uppercase tracking-[.15em]">{String(active + 1).padStart(2, "0")} / {String(images.length).padStart(2, "0")}</p><div className="flex gap-2"><button type="button" onClick={() => setPlaying((value) => !value)} className="grid h-12 w-12 cursor-pointer place-items-center rounded-full border border-white/35 bg-black/20 backdrop-blur hover:bg-white hover:text-black" aria-label={playing ? "Pause visual tour" : "Play visual tour"}>{playing ? "Ⅱ" : "▶"}</button><button type="button" onClick={() => move(-1)} className="grid h-12 w-12 cursor-pointer place-items-center rounded-full border border-white/35 bg-black/20 text-lg backdrop-blur hover:bg-white hover:text-black" aria-label="Previous photo">←</button><button type="button" onClick={() => move(1)} className="grid h-12 w-12 cursor-pointer place-items-center rounded-full bg-[#39C9C3] text-lg text-black hover:bg-[#66d8d3]" aria-label="Next photo">→</button></div></div></div>
      <div className="mt-4 grid grid-cols-5 gap-2 md:grid-cols-10">{images.map((image, index) => <button key={image.src} type="button" onClick={() => { setActive(index); setPlaying(false); }} className={`relative aspect-square cursor-pointer overflow-hidden rounded-xl border-2 transition md:aspect-[4/3] ${active === index ? "border-[#39C9C3] opacity-100" : "border-transparent opacity-55 hover:opacity-100"}`} aria-label={`Show venue photo ${index + 1}`} aria-current={active === index ? "true" : undefined}><Image src={image.src} alt="" fill sizes="(max-width: 768px) 20vw, 10vw" className="object-cover"/></button>)}</div>
    </div>
  </section>;
}
