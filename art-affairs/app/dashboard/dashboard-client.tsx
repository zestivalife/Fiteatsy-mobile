"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { ArtworkView } from "@/lib/data";
import { money } from "@/lib/data";
import { Arrow, Mark } from "@/components/icons";
import { ArtworkVisual } from "@/components/artwork-visual";

type Filter = "ALL" | ArtworkView["status"];

export function DashboardClient({ initialArtworks }: { initialArtworks: ArtworkView[] }) {
  const [artworks, setArtworks] = useState(initialArtworks);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState(false);

  const visible = useMemo(() => artworks.filter((art) => {
    const matchesFilter = filter === "ALL" || art.status === filter;
    const needle = query.trim().toLowerCase();
    return matchesFilter && (!needle || `${art.title} ${art.artist}`.toLowerCase().includes(needle));
  }), [artworks, filter, query]);

  const value = artworks.filter((art) => art.status !== "SOLD").reduce((sum, art) => sum + art.priceCents, 0);
  const sold = artworks.filter((art) => art.status === "SOLD").length;

  async function cycleStatus(id: string) {
    const order: ArtworkView["status"][] = ["AVAILABLE", "RESERVED", "SOLD", "DRAFT"];
    const current = artworks.find((art) => art.id === id);
    if (!current) return;
    const next = order[(order.indexOf(current.status) + 1) % order.length];
    setArtworks((items) => items.map((art) => art.id === id ? { ...art, status: next } : art));
    if (!id.startsWith("demo-") && !id.startsWith("local-")) {
      const response = await fetch(`/api/artworks/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: next }) });
      if (!response.ok) { setArtworks((items) => items.map((art) => art.id === id ? { ...art, status: current.status } : art)); setNotice("Could not save that status."); return; }
    }
    setNotice(id.startsWith("demo-") ? "Artwork status updated in this preview." : "Artwork status saved.");
    window.setTimeout(() => setNotice(""), 2600);
  }

  async function toggleFeatured(id: string) {
    const current = artworks.find((art) => art.id === id);
    if (!current) return;
    const featured = !current.featured;
    const heroOrder = featured ? Math.max(0, ...artworks.map((art) => art.heroOrder)) + 1 : 0;
    setArtworks((items) => items.map((art) => art.id === id ? { ...art, featured, heroOrder } : art));
    if (!id.startsWith("demo-") && !id.startsWith("local-")) {
      const response = await fetch(`/api/artworks/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ featured, heroOrder }) });
      if (!response.ok) { setArtworks((items) => items.map((art) => art.id === id ? current : art)); setNotice("Could not update homepage feature."); return; }
    }
    setNotice(featured ? "Added to the homepage slider." : "Removed from the homepage slider.");
    window.setTimeout(() => setNotice(""), 2600);
  }

  async function addArtwork(form: FormData) {
    const title = String(form.get("title") || "Untitled work");
    const artist = String(form.get("artist") || "Unknown artist");
    const palette = String(form.get("palette") || "cobalt");
    const imageUrl = String(form.get("imageUrl") || "").trim() || null;
    const description = String(form.get("description") || "").trim();
    const galleryUrls = splitUrls(String(form.get("galleryUrls") || ""));
    const videoUrls = splitUrls(String(form.get("videoUrls") || ""));
    const bookingUrl = String(form.get("bookingUrl") || "").trim() || null;
    const featured = form.get("featured") === "on";
    const heroOrder = featured ? Math.max(0, ...artworks.map((art) => art.heroOrder)) + 1 : 0;
    const item: ArtworkView = { id: `local-${Date.now()}`, slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), title, artist, location: "New York, US", year: 2026, medium: "Mixed media on canvas", dimensions: "100 × 80 cm", description, priceCents: Number(form.get("price") || 0) * 100, palette, imageUrl, galleryUrls, videoUrls, bookingUrl, status: "DRAFT", featured, heroOrder };
    setArtworks((items) => [item, ...items]); setModal(false);
    if (!initialArtworks[0]?.id.startsWith("demo-")) {
      const response = await fetch("/api/artworks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title, artist, palette, imageUrl, description, galleryUrls, videoUrls, bookingUrl, featured, heroOrder, price: Number(form.get("price") || 0) }) });
      if (response.ok) { const saved = await response.json(); setArtworks((items) => items.map((art) => art.id === item.id ? saved : art)); setNotice("Draft artwork saved."); }
      else setNotice("Draft added locally, but could not be saved.");
    } else setNotice("Draft artwork created in this preview.");
    window.setTimeout(() => setNotice(""), 2600);
  }

  return <div className="min-h-screen bg-[#e8e8e2] text-[#151713]">
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[244px] flex-col bg-[#171914] px-6 py-7 text-white lg:flex">
      <Link href="/" className="focus-ring mb-14 flex items-center"><Mark inverse/></Link>
      <p className="mb-3 text-[9px] font-semibold uppercase tracking-[.2em] text-white/35">Workspace</p>
      <nav className="space-y-1 text-[13px]">
        <button className="flex w-full items-center justify-between rounded-xl bg-white px-4 py-3 text-left text-black"><span>Collection</span><span>{artworks.length}</span></button>
        <Link href="/dashboard/workshops" className="flex w-full items-center justify-between rounded-xl px-4 py-3 text-left text-white/55 transition hover:bg-white/10 hover:text-white"><span>Workshops</span><span>↗</span></Link>
        <Link href="/dashboard/gallery" className="flex w-full items-center justify-between rounded-xl px-4 py-3 text-left text-white/55 transition hover:bg-white/10 hover:text-white"><span>Gallery</span><span>↗</span></Link>
        <button onClick={() => { setFilter("ALL"); setQuery(""); }} className="flex w-full items-center justify-between rounded-xl px-4 py-3 text-left text-white/55 transition hover:bg-white/10 hover:text-white"><span>Homepage slider</span><span>{artworks.filter((art) => art.featured).length}</span></button>
        {['Artists','Exhibitions','Inquiries','Sales'].map((item) => <button key={item} className="w-full rounded-xl px-4 py-3 text-left text-white/55 transition hover:bg-white/10 hover:text-white">{item}</button>)}
      </nav>
      <div className="mt-auto rounded-2xl bg-[#39C9C3] p-4 text-black"><p className="text-[10px] font-semibold uppercase tracking-[.13em]">Gallery status</p><p className="mt-3 text-[24px] font-semibold tracking-[-.05em]">All systems<br/>beautiful.</p><span className="mt-5 inline-flex items-center gap-2 text-[11px]"><i className="h-2 w-2 rounded-full bg-green-700"/>Store is live</span></div>
    </aside>

    <div className="lg:ml-[244px]">
      <header className="flex h-[82px] items-center justify-between border-b border-black/10 px-5 md:px-8 lg:px-10">
        <Link href="/" className="flex items-center lg:hidden"><Mark/></Link>
        <div className="hidden items-center gap-2 text-[11px] text-black/45 lg:flex"><span>Dashboard</span><span>/</span><span className="text-black">Collection</span></div>
        <div className="ml-auto flex items-center gap-3"><Link href="/" className="focus-ring hidden rounded-full border border-black/20 px-4 py-2.5 text-[12px] sm:flex sm:items-center sm:gap-3">View gallery <Arrow className="h-3.5 w-3.5"/></Link><button className="focus-ring grid h-10 w-10 place-items-center rounded-full bg-[#7258b0] text-[12px] font-semibold text-white" aria-label="Open profile menu">AV</button></div>
      </header>

      <main className="px-5 py-8 md:px-8 lg:px-10 lg:py-10">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end"><div><p className="mb-3 text-[10px] font-semibold uppercase tracking-[.18em] text-black/45">Inventory overview</p><h1 className="text-[clamp(46px,6vw,80px)] font-bold leading-[.86] tracking-[-.065em]">Your <span className="serif font-normal">collection</span></h1></div><button onClick={() => setModal(true)} className="focus-ring flex w-fit items-center gap-3 rounded-full bg-[#171914] px-5 py-3 text-[12px] text-white transition hover:-translate-y-0.5"><span className="text-lg leading-none">＋</span>Add artwork</button></div>

        <section className="mt-10 grid gap-3 sm:grid-cols-3">
          <Stat label="Portfolio value" value={money(value)} note="Unsold inventory" tone="bg-[#39C9C3]"/>
          <Stat label="Available works" value={String(artworks.filter((a) => a.status === "AVAILABLE").length).padStart(2, "0")} note={`${artworks.length} total works`} tone="bg-[#d9d5cb]"/>
          <Stat label="Sold this season" value={String(sold).padStart(2, "0")} note="Strong collector interest" tone="bg-[#7258b0] text-white"/>
        </section>

        <section className="mt-8 rounded-[22px] bg-[#f5f5f0] p-4 md:p-6">
          <div className="flex flex-col gap-4 border-b border-black/10 pb-5 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex max-w-full gap-1 overflow-x-auto" role="tablist" aria-label="Filter artwork status">{(["ALL","AVAILABLE","RESERVED","SOLD","DRAFT"] as Filter[]).map((item) => <button key={item} onClick={() => setFilter(item)} role="tab" aria-selected={filter === item} className={`whitespace-nowrap rounded-full px-4 py-2 text-[10px] font-semibold tracking-[.08em] transition ${filter === item ? "bg-black text-white" : "text-black/45 hover:bg-black/5"}`}>{item === "ALL" ? "ALL WORKS" : item}</button>)}</div>
            <div className="flex items-center gap-2"><label className="flex h-10 flex-1 items-center rounded-full border border-black/15 px-4 md:w-[240px]"><span className="mr-2 text-black/35">⌕</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search works or artists" className="w-full bg-transparent text-[12px] outline-none" aria-label="Search artworks"/></label><button onClick={() => setView(view === "grid" ? "list" : "grid")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-black/15 text-[15px]" aria-label={`Switch to ${view === "grid" ? "list" : "grid"} view`}>{view === "grid" ? "☷" : "⊞"}</button></div>
          </div>

          {visible.length === 0 ? <div className="grid min-h-72 place-items-center text-center"><div><p className="serif text-[34px]">Nothing in this room.</p><button onClick={() => { setFilter("ALL"); setQuery(""); }} className="mt-3 text-[12px] underline">Clear filters</button></div></div> : view === "grid" ? <div className="grid gap-4 pt-6 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{visible.map((art) => <DashboardCard key={art.id} art={art} onStatus={() => cycleStatus(art.id)} onFeatured={() => toggleFeatured(art.id)}/>)}</div> : <div className="divide-y divide-black/10 pt-3">{visible.map((art) => <DashboardRow key={art.id} art={art} onStatus={() => cycleStatus(art.id)} onFeatured={() => toggleFeatured(art.id)}/>)}</div>}
        </section>
      </main>
    </div>

    {notice && <div role="status" className="fixed bottom-5 right-5 z-50 rounded-full bg-[#171914] px-5 py-3 text-[12px] text-white shadow-xl">{notice}</div>}
    {modal && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/45 p-5" role="dialog" aria-modal="true" aria-labelledby="add-title" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(false); }}><form action={addArtwork} className="my-6 w-full max-w-[560px] rounded-[28px] bg-[#f5f5f0] p-6 md:p-8"><div className="flex items-start justify-between"><div><p className="text-[10px] uppercase tracking-[.16em] text-black/45">New inventory</p><h2 id="add-title" className="mt-2 text-[38px] font-bold tracking-[-.055em]">Add <span className="serif font-normal">artwork</span></h2></div><button type="button" onClick={() => setModal(false)} className="grid h-9 w-9 place-items-center rounded-full border border-black/20" aria-label="Close dialog">×</button></div><div className="mt-7 grid gap-4"><Field name="title" label="Artwork title" required/><Field name="artist" label="Artist name" required/><TextArea name="description" label="Artwork description" placeholder="Story, process, meaning and context…" required/><Field name="imageUrl" label="Primary / featured image URL" type="url" placeholder="https://…"/><TextArea name="galleryUrls" label="Additional image URLs" placeholder="One image URL per line"/><TextArea name="videoUrls" label="Video URLs" placeholder="YouTube, Vimeo or direct video URL — one per line"/><Field name="bookingUrl" label="Booking or enquiry link" placeholder="https://… or mailto:…"/><div className="grid grid-cols-2 gap-4"><Field name="price" label="Price (USD)" type="number" min="0" required/><label className="text-[11px] font-semibold">Palette<select name="palette" className="mt-2 h-12 w-full rounded-xl border border-black/15 bg-transparent px-3 text-[13px] font-normal outline-none"><option value="cobalt">Cobalt</option><option value="vermilion">Vermilion</option><option value="moss">Moss</option><option value="violet">Violet</option><option value="ochre">Ochre</option></select></label></div><label className="flex items-center gap-3 rounded-xl border border-black/15 p-4 text-[12px]"><input name="featured" type="checkbox" className="h-4 w-4 accent-black"/><span><b className="block">Feature on homepage</b><small className="mt-1 block font-normal text-black/45">Adds this image to the homepage slider.</small></span></label></div><button className="mt-7 w-full rounded-full bg-[#171914] py-3.5 text-[12px] text-white">Create draft</button></form></div>}
  </div>;
}

function Stat({ label, value, note, tone }: { label: string; value: string; note: string; tone: string }) { return <div className={`rounded-[20px] p-5 ${tone}`}><p className="text-[10px] font-semibold uppercase tracking-[.14em] opacity-55">{label}</p><p className="mt-5 text-[36px] font-semibold tracking-[-.055em]">{value}</p><p className="mt-1 text-[10px] opacity-55">{note}</p></div>; }
function DashboardCard({ art, onStatus, onFeatured }: { art: ArtworkView; onStatus: () => void; onFeatured: () => void }) { return <article className="overflow-hidden rounded-[16px] border border-black/10 bg-white p-3"><div className="relative"><ArtworkVisual art={art} className="aspect-[5/4] rounded-[10px]"/><button onClick={onFeatured} className={`absolute right-2 top-2 z-10 grid h-9 w-9 place-items-center rounded-full shadow-sm transition ${art.featured ? "bg-[#39C9C3] text-black" : "bg-white/90 text-black/45 hover:text-black"}`} aria-label={art.featured ? `Remove ${art.title} from homepage slider` : `Feature ${art.title} on homepage slider`} title="Toggle homepage feature">{art.featured ? "★" : "☆"}</button></div><div className="px-1 pb-1 pt-4"><div className="flex items-start justify-between gap-3"><div><h3 className="text-[13px] font-semibold">{art.title}</h3><p className="mt-1 text-[10px] text-black/45">{art.artist} · {art.year}</p></div><button onClick={onStatus} title="Change status" className={`rounded-full px-2.5 py-1 text-[8px] font-bold tracking-[.08em] ${statusTone(art.status)}`}>{art.status}</button></div><div className="mt-4 flex justify-between border-t border-black/10 pt-3 text-[10px]"><span className="text-black/45">{art.featured ? `Homepage #${art.heroOrder}` : art.dimensions}</span><span className="font-semibold">{money(art.priceCents)}</span></div></div></article>; }
function DashboardRow({ art, onStatus, onFeatured }: { art: ArtworkView; onStatus: () => void; onFeatured: () => void }) { return <article className="grid grid-cols-[52px_1fr_auto_auto] items-center gap-3 py-3 md:grid-cols-[52px_1fr_150px_100px_auto_auto]"><ArtworkVisual art={art} className="h-12 w-12 rounded-md"/><div><h3 className="text-[12px] font-semibold">{art.title}</h3><p className="text-[10px] text-black/45">{art.artist}</p></div><span className="hidden text-[11px] text-black/45 md:block">{art.dimensions}</span><span className="hidden text-[11px] font-semibold md:block">{money(art.priceCents)}</span><button onClick={onFeatured} className={`grid h-8 w-8 place-items-center rounded-full ${art.featured ? "bg-[#39C9C3]" : "bg-black/5"}`} aria-label={art.featured ? "Remove from homepage" : "Feature on homepage"}>{art.featured ? "★" : "☆"}</button><button onClick={onStatus} className={`rounded-full px-2.5 py-1 text-[8px] font-bold ${statusTone(art.status)}`}>{art.status}</button></article>; }
function Field({ label, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) { return <label className="text-[11px] font-semibold">{label}<input {...props} className="mt-2 h-12 w-full rounded-xl border border-black/15 bg-transparent px-3 text-[13px] font-normal outline-none focus:border-black"/></label>; }
function TextArea({ label, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) { return <label className="text-[11px] font-semibold">{label}<textarea {...props} rows={3} className="mt-2 w-full resize-y rounded-xl border border-black/15 bg-transparent p-3 text-[13px] font-normal outline-none focus:border-black"/></label>; }
function statusTone(status: ArtworkView["status"]) { return status === "AVAILABLE" ? "bg-[#39C9C3]" : status === "RESERVED" ? "bg-[#e8d6ff] text-[#56347c]" : status === "SOLD" ? "bg-black text-white" : "bg-black/8 text-black/45"; }
function splitUrls(value: string) { return value.split(/[\n,]+/).map((url) => url.trim()).filter(Boolean); }
