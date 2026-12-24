export function Arrow({ direction = "right", className = "" }: { direction?: "left" | "right"; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ transform: direction === "left" ? "rotate(180deg)" : undefined }}><path d="M4 12h15M14 6l6 6-6 6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
export function Mark({ inverse = false }: { inverse?: boolean }) {
  return <span className="inline-flex shrink-0 items-center justify-center"><Image src={inverse ? "/brand/art-affair-logo-white.png" : "/brand/art-affair-logo-dark.png"} alt="Art Affair — Meet. Create. Connect." width={132} height={76} priority className="h-[76px] w-[132px] shrink-0 object-contain"/></span>;
}
import Image from "next/image";
