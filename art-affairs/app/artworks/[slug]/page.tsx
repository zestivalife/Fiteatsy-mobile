import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/header";
import { Arrow } from "@/components/icons";
import { ArtworkVisual } from "@/components/artwork-visual";
import { getArtwork, money } from "@/lib/data";

type ArtworkPageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: ArtworkPageProps): Promise<Metadata> {
  const { slug } = await params;
  const art = await getArtwork(slug);
  if (!art) return { title: "Artwork not found" };
  return { title: `${art.title} by ${art.artist}`, description: art.description || `${art.title}, ${art.medium}, ${art.year}.` };
}

export default async function ArtworkPage({ params }: ArtworkPageProps) {
  const { slug } = await params;
  const art = await getArtwork(slug);
  if (!art || art.status === "DRAFT") notFound();
  const images = [art.imageUrl, ...art.galleryUrls].filter((url): url is string => Boolean(url));

  return <main className="min-h-screen bg-[#f1f1ec]">
    <Header/>
    <section className="grid min-h-screen pt-24 lg:grid-cols-[58%_42%] lg:pt-0">
      <div className="relative min-h-[58vh] overflow-hidden bg-[#e4e5e3] p-5 md:p-10 lg:min-h-screen lg:p-16 lg:pt-28">
        <Link href="/" className="focus-ring absolute left-5 top-5 z-20 flex items-center gap-2 rounded-full bg-[#f1f1ec]/90 px-4 py-2.5 text-[11px] shadow-sm md:left-10 lg:top-24"><Arrow direction="left" className="h-4 w-4"/>Back to collection</Link>
        <ArtworkVisual art={art} className="h-full min-h-[520px] w-full shadow-[0_25px_80px_rgba(15,20,18,.13)]"/>
      </div>
      <div className="flex flex-col justify-end px-5 py-12 md:px-10 lg:min-h-screen lg:px-14 lg:pb-16 lg:pt-32">
        <div className="flex items-center justify-between gap-4"><p className="text-[11px] font-semibold uppercase tracking-[.18em]">{art.artist} · {art.location}</p><span className={`rounded-full px-3 py-1.5 text-[9px] font-bold tracking-[.1em] ${art.status === "AVAILABLE" ? "bg-[#39C9C3]" : art.status === "RESERVED" ? "bg-[#e8d6ff] text-[#56347c]" : "bg-black text-white"}`}>{art.status}</span></div>
        <h1 className="mt-8 text-[clamp(58px,7vw,106px)] font-bold leading-[.78] tracking-[-.07em]">{firstWord(art.title)}<br/><span className="serif font-normal">{remainingWords(art.title)}</span></h1>
        <p className="mt-10 max-w-[540px] text-[15px] leading-7 text-black/62">{art.description}</p>
        <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-black/15 py-6 text-[12px]"><Detail label="Year" value={String(art.year)}/><Detail label="Medium" value={art.medium}/><Detail label="Dimensions" value={art.dimensions}/><Detail label="Price" value={money(art.priceCents)}/></dl>
        <div className="mt-8 flex flex-wrap items-center gap-3"><a href={art.bookingUrl ?? `mailto:hello@artaffairs.gallery?subject=${encodeURIComponent(`Artwork enquiry: ${art.title}`)}`} className={`focus-ring flex items-center gap-4 rounded-full px-6 py-4 text-[12px] font-semibold transition hover:-translate-y-0.5 ${art.status === "SOLD" ? "pointer-events-none bg-black/10 text-black/35" : "bg-[#171914] text-white"}`} aria-disabled={art.status === "SOLD"}>Book a private viewing <Arrow className="h-4 w-4"/></a><p className="text-[10px] text-black/40">No payment required to enquire</p></div>
      </div>
    </section>

    {(images.length > 1 || art.videoUrls.length > 0) && <section className="px-5 py-20 md:px-10 lg:px-16 lg:py-28"><div className="mb-12 flex items-end justify-between"><div><p className="mb-3 text-[10px] font-semibold uppercase tracking-[.18em]">Media archive</p><h2 className="text-[clamp(44px,6vw,80px)] font-bold leading-none tracking-[-.06em]">See it <span className="serif font-normal">closer</span></h2></div><span className="text-[11px] text-black/40">{images.length + art.videoUrls.length} items</span></div><div className="grid gap-5 md:grid-cols-2">{images.slice(1).map((url, index) => <figure key={url} className="relative aspect-[4/3] overflow-hidden bg-[#e4e5e3]"><Image src={url} alt={`${art.title} detail ${index + 1}`} fill sizes="(max-width: 768px) 100vw, 50vw" className="object-cover"/></figure>)}{art.videoUrls.map((url, index) => <MediaVideo key={url} url={url} title={`${art.title} video ${index + 1}`}/>)}</div></section>}

    <section className="flex flex-col items-start justify-between gap-10 bg-[#171914] px-5 py-16 text-[#f1f1ec] md:flex-row md:items-end md:px-10 lg:px-16 lg:py-24"><div><p className="mb-4 text-[10px] uppercase tracking-[.18em] text-white/45">Interested in this work?</p><h2 className="text-[clamp(48px,7vw,96px)] font-bold leading-[.82] tracking-[-.065em]">Begin a <span className="serif font-normal text-[#39C9C3]">conversation</span></h2></div><a href={art.bookingUrl ?? `mailto:hello@artaffairs.gallery?subject=${encodeURIComponent(`Artwork enquiry: ${art.title}`)}`} className="focus-ring flex shrink-0 items-center gap-5 rounded-full border border-white/30 px-6 py-4 text-[12px] hover:bg-white hover:text-black">Enquire now <Arrow className="h-4 w-4"/></a></section>
  </main>;
}

function Detail({ label, value }: { label: string; value: string }) { return <div><dt className="mb-1 text-[9px] font-semibold uppercase tracking-[.12em] text-black/35">{label}</dt><dd>{value}</dd></div>; }
function firstWord(title: string) { return title.split(" ")[0]; }
function remainingWords(title: string) { return title.split(" ").slice(1).join(" ") || "Untitled"; }
function MediaVideo({ url, title }: { url: string; title: string }) {
  const embed = embedUrl(url);
  return <figure className="aspect-video overflow-hidden bg-black">{embed ? <iframe src={embed} title={title} className="h-full w-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen/> : <video src={url} controls preload="metadata" className="h-full w-full object-contain"><track kind="captions"/></video>}</figure>;
}
function embedUrl(url: string) {
  try { const parsed = new URL(url); if (parsed.hostname.includes("youtube.com")) { const id = parsed.searchParams.get("v"); return id ? `https://www.youtube-nocookie.com/embed/${id}` : null; } if (parsed.hostname === "youtu.be") return `https://www.youtube-nocookie.com/embed/${parsed.pathname.slice(1)}`; if (parsed.hostname.includes("vimeo.com")) return `https://player.vimeo.com/video/${parsed.pathname.split("/").filter(Boolean).at(-1)}`; } catch { return null; } return null;
}
