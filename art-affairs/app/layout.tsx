import type { Metadata } from "next";
import Script from "next/script";
import { Inter, Newsreader } from "next/font/google";
import "./globals.css";
import { defaultDescription, siteName, siteUrl } from "@/lib/seo";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });
const newsreader = Newsreader({ subsets: ["latin"], style: ["italic"], variable: "--font-serif" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Art & Craft Workshops in Pune | Art Affair", template: "%s | Art Affair" },
  description: defaultDescription,
  applicationName: siteName,
  authors: [{ name: siteName, url: siteUrl }],
  creator: siteName,
  publisher: siteName,
  verification: { google: "3FdloC9mmuAUM6SmhRwQOAU5prEjcoYetumPTZ8GHS8" },
  category: "Art workshops",
  keywords: ["art workshops in Pune", "craft workshops in Pune", "painting workshop Pune", "creative workshops Pune", "weekend workshops Pune", "Art Affair"],
  alternates: { canonical: "/" },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } },
  openGraph: { type: "website", locale: "en_IN", url: siteUrl, siteName, title: "Art & Craft Workshops in Pune | Art Affair", description: defaultDescription, images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Art Affair creative workshops in Pune" }] },
  twitter: { card: "summary_large_image", title: "Art & Craft Workshops in Pune | Art Affair", description: defaultDescription, images: ["/opengraph-image"] },
  icons: { icon: "/brand/art-affair-logo.png", apple: "/brand/art-affair-logo.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-IN" data-scroll-behavior="smooth"><body className={`${inter.variable} ${newsreader.variable}`}>
    <Script id="google-tag-manager-data-layer" strategy="beforeInteractive">
      {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());`}
    </Script>
    <Script
      id="google-tag-manager"
      src="https://www.googletagmanager.com/gtm.js?id=GTM-P24Z6K57"
      strategy="afterInteractive"
    />
    <Script id="meta-pixel" strategy="afterInteractive">
      {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');fbq('init', '1446602180620034');fbq('track', 'PageView');`}
    </Script>
    <noscript><img height="1" width="1" style={{display: "none"}} src="https://www.facebook.com/tr?id=1446602180620034&ev=PageView&noscript=1" alt="" /></noscript>
    {children}
  </body></html>;
}
