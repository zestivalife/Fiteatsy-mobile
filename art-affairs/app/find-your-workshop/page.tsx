import type { Metadata } from "next";
import { Header } from "@/components/header";
import { getWorkshops } from "@/lib/workshop-data";
import { WorkshopFinder } from "./workshop-finder";

export const metadata: Metadata = { title: "Find the Right Art Workshop", description: "Answer four quick questions to find Art Affair workshops in Pune matched to your mood, interests, group and budget.", alternates: { canonical: "/find-your-workshop" } };
export const dynamic = "force-dynamic";

export default async function FindYourWorkshopPage() {
  const workshops = (await getWorkshops()).filter((workshop) => workshop.published);
  return <main className="min-h-screen bg-[#e8e8e2]"><div className="relative h-24"><Header/></div><WorkshopFinder workshops={workshops}/></main>;
}
