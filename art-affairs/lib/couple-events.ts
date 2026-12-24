import type { WorkshopView } from "@/lib/workshops";

export const COUPLE_EVENT_SLUGS = [
  "golden-bonds-couples-kintsugi-date",
  "two-pots-one-love-terracotta-painting-date",
  "shape-of-love-clay-date",
  "forever-in-bloom-pipe-cleaner-bouquet",
  "hold-me-forever-couple-hand-casting",
  "our-little-world-couple-terrarium-date",
  "key-to-my-heart-couple-keychain-date",
  "dream-it-make-it-vision-board-workshop",
  "made-with-love-clay-gift-for-your-partner",
] as const;

const venue = "Café Mokara";
const address = "Shop 318/7, opposite Deccan Education Society, FC Road, Shivajinagar, Pune, Maharashtra 411004";
const mapUrl = "https://www.google.com/maps/search/?api=1&query=Cafe+Mokara+Shop+318%2F7+Opposite+Deccan+Education+Society+FC+Road+Pune";
const sessions = ["2026-12-19T13:00:00+05:30"];

const sharedTerms = [
  "Advance booking and payment are required to reserve a session.",
  "Tickets are valid only for the selected workshop, date and time.",
  "Please arrive 10 minutes before the session. Late arrival may reduce activity time.",
  "Materials listed for the selected workshop are included. Additional customisation may cost extra.",
  "Children must be supervised by a parent or guardian where tools, casting materials or small decorative parts are used.",
  "Changes or cancellations are subject to Art Affair's booking and rescheduling policy.",
  "Finished results may vary because every item is handmade. Display images are representative only.",
];

const sharedFaqs = [
  { question: "Do we need previous art experience?", answer: "No. Every event is beginner-friendly and includes basic step-by-step guidance." },
  { question: "Are materials included?", answer: "Yes. The standard materials required for the selected activity are included in the listed ticket price." },
  { question: "Which languages are supported?", answer: "Guidance can be provided in English, Hindi and Marathi." },
  { question: "How long is the session?", answer: "The planned duration is approximately 60 minutes, subject to the activity, setting time and participant pace." },
];

const disclaimer = "This is a recreational, beginner-friendly creative experience. Finished results vary because each item is handmade. Images are representative, and the facilitator may simplify a design or process to suit safety, material behaviour and the available session time.";

type EventInput = Omit<WorkshopView, "id" | "category" | "tags" | "venue" | "address" | "mapUrl" | "feeCents" | "durationMinutes" | "ageLimit" | "capacity" | "ticketsRemaining" | "featured" | "published" | "rating" | "sessions" | "sourceUrl" | "organizer" | "languages" | "materialsIncluded" | "terms" | "faqs" | "disclaimer"> & {
  admissionCount: number;
  notes: string[];
};

function event(input: EventInput): WorkshopView {
  return {
    ...input,
    id: `couple-event-${input.slug}`,
    category: "Workshops",
    tags: ["Couples workshop", "Art & Crafts", "Education & Home Decor"],
    venue,
    address,
    mapUrl,
    feeCents: 0,
    durationMinutes: 60,
    ageLimit: "All ages - safety restrictions apply",
    capacity: 20,
    ticketsRemaining: 20,
    featured: true,
    published: true,
    rating: 0,
    sessions,
    sourceUrl: null,
    organizer: "Art Affair",
    languages: ["English", "Hindi", "Marathi"],
    materialsIncluded: true,
    terms: sharedTerms,
    faqs: sharedFaqs,
    disclaimer,
  };
}

export const coupleEvents: WorkshopView[] = [
  event({
    slug: "golden-bonds-couples-kintsugi-date",
    title: "Golden Bonds - A Couple's Kintsugi Date",
    shortDescription: "Create one shared ceramic keepsake with a beginner-friendly gold-effect kintsugi-inspired design.",
    description: "Spend creative time together while transforming a ceramic piece into a meaningful shared keepsake. You will plan a simple composition, arrange the visible lines and apply a decorative gold-effect finish that celebrates repair, connection and individuality. The facilitator will demonstrate a safe, beginner-friendly process and help you balance the design so both partners contribute to one finished creation. All standard materials are included, and no previous art experience is required. The activity is inspired by the visual idea of kintsugi, but it does not use traditional urushi lacquer or claim to teach authentic Japanese restoration. You will leave with one collaborative ceramic artwork made together and a memorable creative story behind it.",
    imageUrl: "/workshops/couples/golden-bonds-horizontal.jpg", galleryUrls: ["/workshops/couples/golden-bonds-portrait.jpg"], featuredImageUrl: "/workshops/couples/golden-bonds-horizontal.jpg", bannerImageUrl: "/workshops/couples/golden-bonds-horizontal.jpg",
    priceCents: 149900, admissionCount: 2,
    notes: ["One shared ceramic creation is provided per couple.", "The activity uses a decorative gold-effect, kintsugi-inspired technique and is not traditional lacquer restoration.", "Both participants are admitted on one couple ticket."],
  }),
  event({
    slug: "two-pots-one-love-terracotta-painting-date",
    title: "Two Pots, One Love - Terracotta Painting Date",
    shortDescription: "Paint two terracotta pots together - one individual pot for each participant.",
    description: "Turn a simple date into a pair of colourful keepsakes. Each participant receives one terracotta pot and creates an individual design using guided painting techniques, coordinated colours and personal decorative details. You may make matching pots, complementary patterns or two completely different pieces that reflect your personalities. The facilitator will help with surface preparation, colour planning, brush control and simple finishing so the project remains achievable for first-time painters. Two terracotta pots, paints, brushes and standard decorative materials are included in the couple ticket. No previous painting experience is needed. At the end of the session, you will take home two hand-painted pots - one created by each participant - ready to display together.",
    imageUrl: "/workshops/couples/two-pots-one-love-horizontal.png", galleryUrls: ["/workshops/couples/two-pots-one-love-portrait.png"], featuredImageUrl: "/workshops/couples/two-pots-one-love-horizontal.png", bannerImageUrl: "/workshops/couples/two-pots-one-love-horizontal.png",
    priceCents: 119900, admissionCount: 2,
    notes: ["The couple ticket includes two terracotta pots.", "Each participant paints one pot.", "Plants are not included unless explicitly added to the selected package."],
  }),
  event({
    slug: "shape-of-love-clay-date",
    title: "Shape of Love - A Clay Date",
    shortDescription: "Hand-build a simple heart-shaped clay vase or trinket tray during a relaxed creative date.",
    description: "Slow down and shape something meaningful together in this beginner-friendly clay date. Each participant works by hand to create a simple heart-shaped vase, trinket tray or small decorative form, with guidance on pinching, coiling, joining and smoothing the clay. No pottery wheel is used. You can personalise your pieces with initials, textures, small motifs or complementary colours while keeping the design achievable within the session. The facilitator will demonstrate every stage and help you choose a form suited to your pace and comfort. Clay, hand-building tools and standard decorative materials are included. You will leave with two personal handmade creations that capture the character of the date and the natural charm of hand-shaped clay.",
    imageUrl: "/workshops/couples/shape-of-love-horizontal.jpg", galleryUrls: ["/workshops/couples/shape-of-love-portrait.jpg"], featuredImageUrl: "/workshops/couples/shape-of-love-horizontal.jpg", bannerImageUrl: "/workshops/couples/shape-of-love-horizontal.jpg",
    priceCents: 99900, admissionCount: 2,
    notes: ["All shaping is completed by hand without a pottery wheel.", "Each participant creates one simple clay piece.", "Drying or final finishing instructions will be explained during the session."],
  }),
  event({
    slug: "forever-in-bloom-pipe-cleaner-bouquet",
    title: "Forever in Bloom - Pipe Cleaner Bouquet",
    shortDescription: "Create a small, colourful pipe-cleaner flower bouquet with simple beginner-friendly techniques.",
    description: "Create a cheerful bouquet that stays in bloom. In this guided craft session, you will learn how to twist, shape and combine colourful pipe cleaners into a small collection of simple flowers and leaves. The facilitator will demonstrate a limited set of beginner-friendly flower forms so you can complete a balanced bouquet within the available time. You will then arrange the stems, add basic decorative details and finish the bouquet for gifting or display. One participant is admitted per ticket, and all standard pipe cleaners, wrapping materials and craft supplies are included. No previous craft experience is needed. You will take home one compact handmade bouquet that is easy to care for, personal and ready to brighten a desk, shelf or gift moment.",
    imageUrl: "/workshops/couples/forever-in-bloom-horizontal.png", galleryUrls: ["/workshops/couples/forever-in-bloom-portrait.png"], featuredImageUrl: "/workshops/couples/forever-in-bloom-horizontal.png", bannerImageUrl: "/workshops/couples/forever-in-bloom-horizontal.png",
    priceCents: 69900, admissionCount: 1,
    notes: ["One small bouquet is created per participant.", "The number and complexity of flowers are limited to a beginner-friendly design that can be completed during the session.", "One ticket admits one participant."],
  }),
  event({
    slug: "hold-me-forever-couple-hand-casting",
    title: "Hold Me Forever - Couple Hand Casting",
    shortDescription: "Create one shared hand-casting keepsake using a guided process and skin-safe casting materials.",
    description: "Preserve a shared gesture as a three-dimensional keepsake. You and your partner will choose a comfortable hand pose, prepare for casting and follow a guided mould-making process using skin-safe materials. The facilitator will explain positioning, stillness, setting and careful demoulding before the cast is prepared for finishing. One shared hand-casting keepsake is included per couple ticket. Because setting and drying behaviour can vary with material conditions, the team will confirm whether the finished cast can be safely demoulded and handed over during the session or requires later collection. No previous experience is needed. The focus is on comfort, safety and creating a meaningful form that records the shape and connection of both hands.",
    imageUrl: "/workshops/couples/hold-me-forever-horizontal.png", galleryUrls: ["/workshops/couples/hold-me-forever-portrait.png"], featuredImageUrl: "/workshops/couples/hold-me-forever-horizontal.png", bannerImageUrl: "/workshops/couples/hold-me-forever-horizontal.png",
    priceCents: 199900, admissionCount: 2,
    notes: ["One shared hand-casting keepsake is created per couple.", "Skin-safe casting materials must be used according to manufacturer instructions.", "Casting, setting and demoulding time must be confirmed before promising same-session completion. Later collection may be required."],
  }),
  event({
    slug: "our-little-world-couple-terrarium-date",
    title: "Our Little World - Couple Terrarium Date",
    shortDescription: "Build one shared 8-inch terrarium with plants, growing medium and decorative elements.",
    description: "Build a small living world together in one shared eight-inch container. You will learn how to layer the growing medium, position suitable plants and arrange decorative elements to create a balanced terrarium that feels personal to both participants. The facilitator will explain simple composition, moisture awareness and basic aftercare while helping you choose an arrangement that can be completed comfortably during the session. One container, appropriate plants, growing medium and standard decorative materials are included in the couple ticket. No gardening or design experience is required. At the end, you will take home one collaborative terrarium and practical care guidance so your miniature landscape can continue to grow as a reminder of the time you created together.",
    imageUrl: "/workshops/couples/our-little-world-horizontal.png", galleryUrls: ["/workshops/couples/our-little-world-portrait.png"], featuredImageUrl: "/workshops/couples/our-little-world-horizontal.png", bannerImageUrl: "/workshops/couples/our-little-world-horizontal.png",
    priceCents: 179900, admissionCount: 2,
    notes: ["One shared terrarium is provided per couple.", "The standard container size is 8 inches.", "Appropriate plants, growing medium and standard decorative elements are included."],
  }),
  event({
    slug: "key-to-my-heart-couple-keychain-date",
    title: "Key to My Heart - Couple Keychain Date",
    shortDescription: "Design two personalised keychains together - one handmade keepsake for each participant.",
    description: "Create a pair of small personalised keepsakes during an easy, playful couple craft session. Each participant designs one keychain using a beginner-friendly base, decorative elements, colours, initials or simple motifs. You may create matching keychains, complementary designs or two individual pieces that connect through a shared theme. The facilitator will demonstrate safe assembly, attachment and finishing techniques and will help keep the design achievable within the session. Two keychain bases and the standard craft materials are included in the couple ticket. No previous experience is needed. You will leave with two finished keychains - one for each participant - that can be used, exchanged as gifts or kept as a practical reminder of the creative date.",
    imageUrl: "/workshops/couples/key-to-my-heart-horizontal.jpg", galleryUrls: ["/workshops/couples/key-to-my-heart-portrait.jpg"], featuredImageUrl: "/workshops/couples/key-to-my-heart-horizontal.jpg", bannerImageUrl: "/workshops/couples/key-to-my-heart-horizontal.jpg",
    priceCents: 89900, admissionCount: 2,
    notes: ["The couple ticket includes two keychains.", "Each participant creates one personalised keychain.", "Design complexity may be simplified to suit the session time and available materials."],
  }),
  event({
    slug: "dream-it-make-it-vision-board-workshop",
    title: "Dream It, Make It - Vision Board Workshop",
    shortDescription: "Create one personal vision board using images, decorative materials and guided prompts.",
    description: "Turn your goals and ideas into a visual plan you can keep in sight. This guided workshop helps you choose a theme, identify meaningful priorities and arrange images, words, colours and decorative materials into one personal vision board. The facilitator will provide simple prompts for reflection and practical guidance on composition, layering and finishing, while leaving room for your own choices. One participant is admitted per ticket. A board, curated images, adhesive and standard decorative materials are included, and you may bring a few personal photographs or printed words if you want to include them. No previous art experience is required. You will take home one completed vision board designed to support focus, motivation and thoughtful next steps.",
    imageUrl: "/workshops/couples/dream-it-make-it-horizontal.png", galleryUrls: ["/workshops/couples/dream-it-make-it-gallery.png"], featuredImageUrl: "/workshops/couples/dream-it-make-it-horizontal.png", bannerImageUrl: "/workshops/couples/dream-it-make-it-horizontal.png",
    priceCents: 79900, admissionCount: 1,
    notes: ["One vision board is created per participant.", "The board, curated images, adhesive and standard decorative materials are included.", "Participants may bring personal photographs or printed material at their own discretion."],
  }),
  event({
    slug: "made-with-love-clay-gift-for-your-partner",
    title: "Made with Love - Clay Gift for Your Partner",
    shortDescription: "Each participant hand-builds one simple clay gift for their partner during a guided couple session.",
    description: "Make a small gift for each other with your own hands. Each participant chooses one beginner-friendly clay project, such as a trinket tray, keychain, heart decoration or miniature keepsake, and shapes it by hand with step-by-step guidance. You can personalise the design with initials, textures, symbols or colours that feel meaningful to your partner. The facilitator will help you select a project that is achievable within the session and demonstrate basic shaping, joining and finishing techniques. Clay, hand tools and standard decorative materials are included in the couple ticket. No previous experience is needed. At the end, both participants will have one personal handmade gift to exchange, creating two keepsakes and a shared memory from the same creative date.",
    imageUrl: "/workshops/supplied/clay-crafting-horizontal.png", galleryUrls: ["/workshops/supplied/clay-crafting-gallery.png"], featuredImageUrl: "/workshops/supplied/clay-crafting-horizontal.png", bannerImageUrl: "/workshops/supplied/clay-crafting-horizontal.png",
    priceCents: 99900, admissionCount: 2,
    notes: ["Each participant creates one simple handmade clay gift.", "Suitable projects include a trinket tray, keychain, heart decoration or miniature keepsake.", "Final project selection depends on material availability and what can be completed safely within the session."],
  }),
];
