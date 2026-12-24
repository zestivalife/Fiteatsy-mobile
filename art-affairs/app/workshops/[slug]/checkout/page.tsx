import { notFound } from "next/navigation";
import { getWorkshop, getWorkshops } from "@/lib/workshop-data";
import { CheckoutCard } from "./checkout-card";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Complete your booking", robots: { index: false, follow: false } };

export default async function CheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ session?: string; quantity?: string; package?: string; arts?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const workshop = await getWorkshop(slug);
  if (!workshop) notFound();
  const session = validSession(query.session)
    ? query.session!
    : new Date().toISOString();
  const quantity = Math.min(6, Math.max(1, Number(query.quantity) || 1));
  const allWorkshops = await getWorkshops();
  const requestedArts = (query.arts || "").split(",").filter(Boolean).slice(0, quantity);
  const selections = workshop.tags.includes("Couples workshop")
    ? Array.from({ length: quantity }, () => workshop)
    : Array.from({ length: quantity }, (_, index) => allWorkshops.find((item) => item.slug === requestedArts[index]) || workshop);
  return (
    <CheckoutCard workshop={workshop} selections={selections} session={session} quantity={quantity} packageId={query.package} />
  );
}

function validSession(value?: string) {
  return Boolean(value && !Number.isNaN(new Date(value).getTime()));
}
