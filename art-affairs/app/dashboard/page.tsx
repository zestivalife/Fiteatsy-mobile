import type { Metadata } from "next";
import { getArtworks } from "@/lib/data";
import { DashboardClient } from "./dashboard-client";

export const metadata: Metadata = { title: "Collection dashboard", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const artworks = await getArtworks();
  return <DashboardClient initialArtworks={artworks}/>;
}
