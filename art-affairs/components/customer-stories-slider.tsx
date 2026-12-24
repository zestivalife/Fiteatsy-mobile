"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { Arrow } from "./icons";

const stories = [
  { quote: "I arrived thinking I was not creative and left carrying something I was genuinely proud to have made.", label: "First-time painter", detail: "Guided painting workshop", image: "/workshops/pexels/6611301.jpg" },
  { quote: "The session felt relaxed, welcoming and thoughtfully guided. It was the perfect way to slow down together.", label: "Weekend maker", detail: "Art and craft experience", image: "/workshops/pexels/9139313.jpg" },
  { quote: "We laughed, experimented and took home a memory—not just a finished piece. We are already planning our next workshop.", label: "Friends' creative day", detail: "Social workshop", image: "/workshops/pexels/2360486.jpg" },
  { quote: "Everything was easy to follow, even for beginners. The artist gave us space to make the work feel like our own.", label: "Workshop participant", detail: "Mixed-media session", image: "/workshops/pexels/17639520.jpg" },
];

export function CustomerStoriesSlider() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStart = useRef<number | null>(null);
  const go = useCallback((direction: number) => setActive((value) => (value + direction + stories.length) % stories.length), []);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => go(1), 5200);
    return () => window.clearTimeout(timer);
  }, [active, paused, go]);

  const story = stories[active];
  return <section className="overflow-hidden bg-[#e1f5f3] px-5 py-20 md:px-10 lg:px-16 lg:py-28" aria-label="Happy customers">
    <div className="mx-auto max-w-[1500px]"><div className="mb-10 flex flex-col justify-between gap-6 md:flex-row md:items-end"><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-black/45">Happy customers</p><h2 className="mt-4 text-[clamp(48px,7vw,94px)] font-bold leading-[.86] tracking-[-.065em]">Made here.<br/><span className="serif font-normal">Remembered always.</span></h2></div><p className="max-w-[350px] text-[13px] leading-6 text-black/55">Creative confidence, shared laughter and the quiet satisfaction of making something by hand.</p></div>
      <div className="grid overflow-hidden rounded-[28px] bg-[#171914] text-white shadow-[0_28px_80px_rgba(20,40,38,.16)] lg:grid-cols-[.9fr_1.1fr]" tabIndex={0} aria-roledescription="carousel" onKeyDown={(event) => { if (event.key === "ArrowLeft") go(-1); if (event.key === "ArrowRight") go(1); }} onTouchStart={(event) => { touchStart.current = event.touches[0]?.clientX ?? null; }} onTouchEnd={(event) => { if (touchStart.current === null) return; const distance = event.changedTouches[0].clientX - touchStart.current; if (Math.abs(distance) > 45) go(distance < 0 ? 1 : -1); touchStart.current = null; }}>
        <div className="relative min-h-[360px] lg:min-h-[570px]"><Image key={story.image} src={story.image} alt="A creative Art Affair workshop experience" fill sizes="(max-width: 1024px) 100vw, 45vw" className="object-cover animate-[sliderReveal_.6s_ease-out]"/><span className="absolute inset-0 bg-gradient-to-t from-black/45 to-transparent"/></div>
        <div className="flex min-h-[460px] flex-col justify-between p-7 md:p-12 lg:min-h-[570px] lg:p-16"><div><span className="text-[54px] leading-none text-[#39C9C3]">“</span><blockquote key={story.quote} className="mt-5 max-w-[720px] animate-[sliderReveal_.55s_ease-out] text-[clamp(29px,4vw,55px)] font-semibold leading-[1.02] tracking-[-.045em]">{story.quote}</blockquote><div className="mt-9 border-l-2 border-[#39C9C3] pl-4"><p className="text-[12px] font-semibold">{story.label}</p><p className="mt-1 text-[10px] text-white/45">{story.detail}</p></div></div>
          <div className="mt-10 flex flex-wrap items-center justify-between gap-5"><div className="flex gap-2" aria-label="Choose customer story">{stories.map((item, index) => <button key={item.label} type="button" onClick={() => setActive(index)} className={`h-1.5 cursor-pointer rounded-full transition-all ${index === active ? "w-10 bg-[#39C9C3]" : "w-5 bg-white/25 hover:bg-white/60"}`} aria-label={`Show story ${index + 1}`} aria-current={index === active ? "true" : undefined}/>)}</div><div className="flex gap-2"><button type="button" onClick={() => setPaused((value) => !value)} className="grid h-11 w-11 cursor-pointer place-items-center rounded-full border border-white/25 hover:bg-white hover:text-black" aria-label={paused ? "Resume customer stories" : "Pause customer stories"}>{paused ? "▶" : "Ⅱ"}</button><button type="button" onClick={() => go(-1)} className="grid h-11 w-11 cursor-pointer place-items-center rounded-full border border-white/25 hover:bg-white hover:text-black" aria-label="Previous customer story"><Arrow direction="left" className="h-4 w-4"/></button><button type="button" onClick={() => go(1)} className="grid h-11 w-11 cursor-pointer place-items-center rounded-full bg-[#39C9C3] text-black hover:bg-[#66d8d3]" aria-label="Next customer story"><Arrow className="h-4 w-4"/></button></div></div>
        </div>
      </div>
    </div>
  </section>;
}
