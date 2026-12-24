import type { Metadata } from "next";
import { demoGalleryPosts } from "@/lib/gallery-data";
import { GalleryDashboard } from "./gallery-dashboard";
export const metadata: Metadata = { title: "Gallery dashboard", robots: { index: false, follow: false } };
export default function GalleryDashboardPage() { return <GalleryDashboard initialPosts={demoGalleryPosts} />; }
