import Image from "next/image";
import type { ArtworkView } from "@/lib/data";

export function ArtworkVisual({ art, className = "", decorative = false }: { art: ArtworkView; className?: string; decorative?: boolean }) {
  const label = decorative ? undefined : `${art.title}, an artwork by ${art.artist}`;
  return <div className={`artwork artwork-${art.palette} ${className}`} role={decorative ? undefined : "img"} aria-label={label} aria-hidden={decorative || undefined}>
    {art.imageUrl && <Image src={art.imageUrl} alt="" fill sizes="(max-width: 1024px) 100vw, 50vw" className="absolute inset-0 z-[2] object-cover"/>}
  </div>;
}
