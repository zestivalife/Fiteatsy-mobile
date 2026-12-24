import workshopData from "./workshops.generated.json";

export type WorkshopView = {
  id: string; slug: string; title: string; category: string; tags: string[];
  shortDescription: string; description: string; imageUrl: string | null; galleryUrls: string[];
  venue: string; address: string; mapUrl: string | null; priceCents: number; feeCents: number;
  durationMinutes: number; ageLimit: string; capacity: number; ticketsRemaining: number;
  featured: boolean; published: boolean; rating: number; sessions: string[]; sourceUrl?: string | null;
  featuredImageUrl?: string | null; bannerImageUrl?: string | null; videoUrls?: string[];
  reviews?: Array<{ name: string; rating: number; comment: string }>;
  organizer?: string; languages?: string[]; admissionCount?: number; materialsIncluded?: boolean;
  notes?: string[]; terms?: string[]; faqs?: Array<{ question: string; answer: string }>; disclaimer?: string;
};

export const demoWorkshops = workshopData as WorkshopView[];
export const inr = (cents: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(cents / 100);
