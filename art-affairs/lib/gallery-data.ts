export type GalleryPost = { id: string; title: string; caption: string; type: "image" | "video"; mediaUrl: string; category: string; featured: boolean; published: boolean; createdAt: string };

export const demoGalleryPosts: GalleryPost[] = [
  { id: "gallery-kintsugi", title: "Japanese Kintsugi Workshop", caption: "Repair, reflect and turn beautiful imperfections into gold at Café Mokara.", type: "image", mediaUrl: "/gallery/kintsugi-horizontal.png", category: "Kintsugi", featured: true, published: true, createdAt: "2026-12-12" },
  { id: "gallery-clay", title: "Clay, coffee & connection", caption: "A slow afternoon of hands-on making, gentle focus and new friends.", type: "image", mediaUrl: "/blog/clay-art-workshop-pune-art-affair.png", category: "Clay art", featured: false, published: true, createdAt: "2026-12-11" },
  { id: "gallery-portrait", title: "Make something that feels like you", caption: "Every workshop leaves you with a keepsake and a little more breathing room.", type: "image", mediaUrl: "/gallery/kintsugi-portrait.png", category: "Experiences", featured: false, published: true, createdAt: "2026-12-10" },
];

export async function getGalleryPosts() { return demoGalleryPosts.filter((post) => post.published); }
