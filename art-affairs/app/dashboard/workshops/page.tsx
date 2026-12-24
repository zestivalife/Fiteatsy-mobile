import type { Metadata } from "next";
import { getWorkshops } from "@/lib/workshop-data";
import { WorkshopDashboard } from "./workshop-dashboard";
export const metadata: Metadata = { title: "Workshop dashboard", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export default async function WorkshopDashboardPage() { return <WorkshopDashboard initialWorkshops={await getWorkshops()}/>; }
