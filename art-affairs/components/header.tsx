import Link from "next/link";
import type { Route } from "next";
import { Mark } from "./icons";

export function Header({ dark = false }: { dark?: boolean }) {
  return <header className={`absolute inset-x-0 top-0 z-30 flex h-24 items-center justify-between px-5 md:px-10 lg:px-16 ${dark ? "text-[#f1f1ec]" : "text-[#151713]"}`}>
    <Link href="/" className="focus-ring flex items-center" aria-label="Art Affair home"><Mark inverse={dark}/></Link>
    <nav aria-label="Primary" className={`flex items-center gap-5 rounded-full px-5 py-3 text-[13px] backdrop-blur-md md:gap-9 md:px-6 md:text-[14px] ${dark ? "bg-black/45 shadow-[0_8px_30px_rgba(0,0,0,.18)]" : "bg-white/55"}`}>
      <Link href="/#collection" className="focus-ring hidden hover:opacity-60 sm:block">Collection</Link>
      <Link href="/workshops" className="focus-ring hover:opacity-60">Workshops</Link>
      <Link href={"/couples-art-workshops-pune" as Route} className="focus-ring hidden hover:opacity-60 lg:block">Couples</Link>
      <Link href={{ pathname: "/venue/cafe-mokara" }} className="focus-ring hidden hover:opacity-60 sm:block">Venue</Link>
      <Link href={{ pathname: "/about" }} className="focus-ring hidden hover:opacity-60 sm:block">About us</Link>
      <Link href={{ pathname: "/blog" }} className="focus-ring hidden hover:opacity-60 lg:block">Journal</Link>
      <Link href={{ pathname: "/gallery" }} className="focus-ring hidden hover:opacity-60 lg:block">Gallery</Link>
      <Link href={{ pathname: "/find-your-workshop" }} className="focus-ring hidden rounded-full bg-[#39C9C3] px-4 py-2 font-semibold text-black transition hover:bg-[#66d8d3] md:block">Find yours</Link>
    </nav>
  </header>;
}
