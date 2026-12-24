import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Header } from "@/components/header";
import { Arrow } from "@/components/icons";
import { JsonLd } from "@/components/json-ld";
import { siteName, siteUrl } from "@/lib/seo";

const title = "Clay Art Workshop in Pune: Relax & Create";
const description = "Join a beginner-friendly clay art workshop in Pune at Café Mokara. Relax, improve your mood and create a handmade keepsake with Art Affair.";
const articleUrl = `${siteUrl}/blog/clay-art-workshop-pune`;
const imageUrl = `${siteUrl}/blog/clay-art-workshop-pune-art-affair.png`;

export const metadata: Metadata = {
  title,
  description,
  keywords: ["clay art workshop in Pune", "clay workshop Pune", "creative workshops in Pune", "art workshops for adults Pune", "stress relief activities in Pune", "beginner art classes Pune", "couples activities in Pune", "family workshops Pune"],
  alternates: { canonical: "/blog/clay-art-workshop-pune" },
  openGraph: { type: "article", url: articleUrl, title, description, publishedTime: "2026-12-11T09:00:00+05:30", modifiedTime: "2026-12-11T09:00:00+05:30", authors: [siteName], images: [{ url: imageUrl, width: 1792, height: 1024, alt: "Friends enjoying a relaxing clay art workshop in Pune" }] },
  twitter: { card: "summary_large_image", title, description, images: [imageUrl] },
};

const faqs = [
  { question: "Is the clay art workshop suitable for beginners?", answer: "Yes. The workshop is designed for beginners, with guided instructions provided throughout the session." },
  { question: "Do participants need to bring materials?", answer: "No. The necessary workshop materials are provided unless a particular event states otherwise." },
  { question: "Can couples choose different art forms?", answer: "Yes. Couples, family members and group participants can select different available art forms while attending together." },
  { question: "How long does the workshop last?", answer: "Each workshop lasts approximately one hour." },
  { question: "Where is the workshop conducted?", answer: "Art Affair workshops are hosted at Café Mokara in Pune." },
  { question: "What workshop times are available?", answer: "Sessions are available daily at 1:00 PM, 2:00 PM, 3:00 PM, 4:00 PM and 5:00 PM, subject to availability." },
  { question: "Does clay art help with stress?", answer: "Many people find focused, tactile creative activities calming and absorbing. Results vary, and the workshop is a recreational experience rather than clinical therapy." },
];

export default function ClayArtArticlePage() {
  const articleSchema = { "@context": "https://schema.org", "@type": "Article", headline: "Clay Art Workshop in Pune: Shape Your Stress Into Something Beautiful", description, image: [imageUrl], datePublished: "2026-12-11T09:00:00+05:30", dateModified: "2026-12-11T09:00:00+05:30", author: { "@type": "Organization", name: "Art Affair Creative Team", url: `${siteUrl}/about` }, publisher: { "@type": "Organization", name: siteName, url: siteUrl, logo: { "@type": "ImageObject", url: `${siteUrl}/brand/art-affair-logo.png` } }, mainEntityOfPage: articleUrl, inLanguage: "en-IN", about: ["Clay art", "Creative relaxation", "Art workshops in Pune"] };
  const faqSchema = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqs.map(({ question, answer }) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } })) };

  return <main className="min-h-screen bg-[#f1f1ec] text-[#151713]">
    <JsonLd data={[articleSchema, faqSchema]} />
    <div className="relative h-24"><Header /></div>
    <article>
      <header className="px-5 pb-12 pt-10 md:px-10 lg:px-16 lg:pb-16"><div className="mx-auto max-w-[1500px]"><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#167b77]">Clay art · Creative wellbeing · Pune</p><h1 className="mt-6 max-w-[1300px] text-[clamp(54px,8vw,122px)] font-bold leading-[.82] tracking-[-.07em]">Shape your stress into something <span className="serif font-normal text-[#259f9a]">beautiful.</span></h1><div className="mt-9 flex flex-wrap gap-x-8 gap-y-2 text-[12px] text-black/50"><span>By Art Affair Creative Team</span><time dateTime="2026-12-11">11 December 2026</time><span>6 minute read</span></div></div></header>
      <div className="px-5 md:px-10 lg:px-16"><div className="relative mx-auto aspect-[16/9] max-w-[1500px] overflow-hidden rounded-[28px]"><Image src="/blog/clay-art-workshop-pune-art-affair.png" alt="Friends enjoying a relaxing clay art workshop in Pune" fill priority sizes="100vw" className="object-cover" /></div></div>
      <div className="px-5 py-16 md:px-10 lg:px-16 lg:py-24"><div className="mx-auto grid max-w-[1200px] gap-12 lg:grid-cols-[240px_minmax(0,760px)] lg:gap-20">
        <aside className="lg:sticky lg:top-10 lg:h-fit"><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-black/40">In this article</p><nav aria-label="Article sections" className="mt-5 grid gap-3 text-[12px] text-black/55"><a href="#relaxing">Why clay feels relaxing</a><a href="#mood">Clay and your mood</a><a href="#beginners">For complete beginners</a><a href="#mokara">At Café Mokara</a><a href="#faq">Questions answered</a></nav></aside>
        <div className="article-copy text-[17px] leading-8 text-black/70">
          <p className="text-[23px] leading-9 text-black/80">Sometimes, the best way to quiet a busy mind is to give your hands something meaningful to do.</p>
          <p>A clay art workshop offers a refreshing break from screens, deadlines and repetitive routines. As you press, roll and shape the clay, your attention naturally shifts away from everyday distractions and towards the object forming in front of you.</p>
          <p>At an Art Affair <strong>clay art workshop in Pune</strong>, you do not need previous experience or special artistic skills. You only need curiosity and a willingness to create. It is not about producing something perfect. It is about slowing down, expressing yourself and leaving with a handmade creation that feels completely your own.</p>
          <h2 id="relaxing">Why is clay art so relaxing?</h2>
          <p>Clay is soft, responsive and forgiving. You can shape it, flatten it and begin again whenever you want. The tactile process encourages you to slow down and pay attention to simple movements. Instead of thinking about several things simultaneously, you begin noticing texture, colour, form and the feeling of the material in your hands.</p>
          <p>This focused creative activity may help you feel calmer by giving your mind a gentle break from notifications, unfinished tasks and mental clutter.</p>
          <ul><li>Concentrate on the present moment</li><li>Take a meaningful break from screens</li><li>Use your hands in a slow, focused activity</li><li>Express ideas without needing the perfect words</li><li>Experience satisfaction as your creation develops</li><li>Connect with others through a shared activity</li></ul>
          <p className="rounded-[18px] bg-[#dff4f2] p-6 text-[14px] leading-6 text-black/65">Art Affair workshops are recreational creative experiences. They can support relaxation and mindful attention but are not a substitute for professional mental-health care.</p>
          <h2 id="mood">How can a clay workshop improve your mood?</h2>
          <p>Creative activities give us small, achievable moments of progress. A simple piece of clay gradually becomes a miniature house, colourful keychain, planter, photo frame or playful figurine. Each completed step brings a sense of movement and accomplishment.</p>
          <blockquote>“I made this.”</blockquote>
          <p>That feeling can be especially refreshing after a demanding or repetitive week. You also get permission to experiment. There are no examinations, deadlines or rigid creative rules. You can explore colours, change your idea and enjoy natural handmade imperfections.</p>
          <Link href="/workshops" className="my-10 flex cursor-pointer items-center justify-between rounded-[22px] bg-[#171914] p-6 text-white transition hover:bg-[#252820]"><span><small className="block text-[9px] uppercase tracking-[.18em] text-white/45">Find your creative reset</small><strong className="mt-2 block text-[22px]">Explore clay and craft workshops</strong></span><Arrow className="h-6 w-6 shrink-0" /></Link>
          <h2 id="beginners">A beginner-friendly art workshop in Pune</h2>
          <p>One of the biggest misconceptions about creative workshops is that they are only for people who already know how to paint or sculpt. Art Affair’s clay workshops are designed for complete beginners. Our facilitator explains the process, demonstrates useful techniques and supports you throughout the experience.</p>
          <p>Your final creation does not need to look like anyone else’s. Handmade work is beautiful because it contains your decisions, personality and imagination. Come as you are. Experiment, make mistakes and enjoy creating without judgment.</p>
          <h2>What can you create during the workshop?</h2>
          <p>The available projects may vary between sessions, but participants can create miniature clay houses, decorative photo frames, keychains, magnets, miniature planters, character figurines, jewellery holders, food miniatures and personalised keepsakes. Materials and guided instructions are included.</p>
          <h2>Clay workshops for individuals, couples and families</h2>
          <h3>A relaxing solo experience</h3><p>Joining individually gives you dedicated creative time while offering an easy, comfortable way to meet new people.</p>
          <h3>A different date idea for couples</h3><p>A clay workshop is a memorable alternative to another movie or regular café date. Couples can create matching objects, exchange handmade gifts or select different art forms according to their interests.</p>
          <h3>Creative family time</h3><p>Clay art gives children and adults an activity they can enjoy together. Each family member can select a different design while sharing the same creative table.</p>
          <h3>A social activity for friends and groups</h3><p>Group workshops combine conversation, laughter and creativity. Instead of sitting together and scrolling through phones, everyone becomes involved in making something.</p>
          <h2 id="mokara">Clay art workshop at Café Mokara, Pune</h2>
          <p>Art Affair workshops take place in the welcoming environment of Café Mokara, Pune. The comfortable café atmosphere and guided creative format make the experience social without feeling overwhelming.</p>
          <p>Each workshop lasts approximately one hour, with daily slots at <strong>1:00 PM, 2:00 PM, 3:00 PM, 4:00 PM and 5:00 PM</strong>, subject to availability.</p>
          <h2>Why choose Art Affair?</h2>
          <p>Art Affair brings <strong>more than 16 years of experience in art and craft</strong> to every workshop. Our sessions make creativity approachable, enjoyable and socially engaging, with beginner-friendly guidance, included materials, multiple art forms and a handmade creation to take home.</p>
          <h2>A more meaningful stress-buster in Pune</h2>
          <p>When life becomes repetitive, we often try to relax by watching more content or scrolling through another feed. Although these activities can distract us, they do not always leave us feeling refreshed. Clay art is different because you participate actively.</p>
          <p>You touch, shape, choose and create. If you are searching for a <strong>stress-relief activity in Pune</strong>, a creative date idea, a beginner-friendly art class or something different to do this weekend, a clay art workshop may be the pause you need.</p>
          <blockquote>Put your phone down for an hour. Pick up some clay. See what your imagination creates.</blockquote>
          <Link href="/workshops" className="my-12 inline-flex cursor-pointer items-center gap-5 rounded-full bg-[#39C9C3] px-7 py-4 text-[14px] font-semibold text-black transition hover:bg-[#66d8d3]">View available workshops <Arrow className="h-4 w-4" /></Link>
          <section id="faq" aria-labelledby="faq-title"><h2 id="faq-title">Frequently asked questions</h2><div className="mt-7 divide-y divide-black/10 border-y border-black/10">{faqs.map(({ question, answer }) => <details key={question} className="group py-5"><summary className="cursor-pointer list-none pr-8 text-[16px] font-semibold text-black/80">{question}</summary><p className="mt-3 text-[14px] leading-6">{answer}</p></details>)}</div></section>
        </div>
      </div></div>
    </article>
  </main>;
}
