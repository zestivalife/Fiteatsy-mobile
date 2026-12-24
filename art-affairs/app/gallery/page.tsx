import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Header } from "@/components/header";
import { getGalleryPosts } from "@/lib/gallery-data";

export const metadata: Metadata = { title: "Gallery", description: "See the people, places and art made at Art Affair workshops in Pune.", alternates: { canonical: "/gallery" } };

export default async function GalleryPage() {
  const posts = await getGalleryPosts();
  return <main className="min-h-screen bg-[#f7f7f2] text-[#151713]"><div className="relative h-24"><Header /></div>
    <section className="px-5 pb-12 pt-12 md:px-10 lg:px-16"><div className="mx-auto max-w-[1500px]"><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-black/45">Art Affair gallery</p><h1 className="mt-5 max-w-[900px] text-[clamp(54px,8vw,120px)] font-bold leading-[.84] tracking-[-.07em]">Made with <span className="serif font-normal text-[#167b77]">feeling.</span></h1><p className="mt-7 max-w-[600px] text-[15px] leading-7 text-black/55">A living collection of creative moments from our Pune workshops — browse the work, the people and the places that make every session memorable.</p></div></section>
    <section className="border-y border-black/10 px-5 py-4 md:px-10 lg:px-16"><div className="mx-auto flex max-w-[1500px] flex-wrap gap-2"><span className="rounded-full bg-black px-4 py-2 text-[11px] text-white">All moments</span><span className="rounded-full border border-black/15 px-4 py-2 text-[11px]">Workshops</span><span className="rounded-full border border-black/15 px-4 py-2 text-[11px]">Behind the scenes</span><span className="rounded-full border border-black/15 px-4 py-2 text-[11px]">Student makes</span></div></section>
    <section className="px-5 py-10 md:px-10 lg:px-16 lg:py-16"><div className="mx-auto columns-1 gap-5 sm:columns-2 lg:columns-3 xl:columns-4 max-w-[1500px]">{posts.map((post) => <Link href={`/gallery/${post.id}`} key={post.id} className="group mb-5 block break-inside-avoid overflow-hidden rounded-[18px] bg-white shadow-[0_12px_35px_rgba(21,23,19,.06)]"><div className="relative aspect-[4/3] overflow-hidden"><Image src={post.mediaUrl} alt={post.title} fill sizes="(max-width: 640px) 100vw, 25vw" className="object-cover transition duration-700 group-hover:scale-105" />{post.type === "video" && <span className="absolute left-3 top-3 rounded-full bg-white/90 px-3 py-1 text-[10px] font-semibold">Video</span>}</div><div className="p-4"><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-[#167b77]">{post.category}</p><h2 className="mt-2 text-[20px] font-semibold tracking-[-.04em]">{post.title}</h2><p className="mt-2 text-[12px] leading-5 text-black/55">{post.caption}</p></div></Link>)}</div></section>
  </main>;
}
