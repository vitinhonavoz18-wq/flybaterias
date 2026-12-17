import type { Metadata, Viewport } from "next";
import "./globals.css";
import { site } from "@/config/site";
import { activeCampaign } from "@/config/campaigns";
import { homeSeo } from "@/config/seo";
import { ConsentDefaults, GoogleTagScript, GtmNoScript, GtmScript } from "@/components/layout/TagManager";
import ClientRuntime from "@/components/ClientRuntime";
import CookieConsent from "@/components/layout/CookieConsent";
import LeadDialog from "@/components/lead/LeadDialog";

const c = activeCampaign;
const title = homeSeo.title;
const ogImage = c?.rules.ogImage ?? "/og-image.jpg";

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: title, template: "%s | FlyBaterias" },
  description: homeSeo.description,
  applicationName: site.name,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: "/",
    siteName: site.name,
    title,
    description: homeSeo.description,
    images: [{ url: ogImage, width: 1200, height: 630, type: "image/jpeg", alt: c ? c.name : "FlyBaterias — baterias automotivas em Salvador e Região Metropolitana" }],
  },
  twitter: { card: "summary_large_image", title, description: homeSeo.description, images: [ogImage] },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large" } },
  icons: {
    icon: [{ url: "/favicon.ico", sizes: "any" }, { url: "/icon-192.png", type: "image/png", sizes: "192x192" }],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/manifest.webmanifest",
  formatDetection: { telephone: false },
  // Google Search Console (método "tag HTML"): defina NEXT_PUBLIC_GSC_VERIFICATION com o código fornecido pelo Google.
  ...(process.env.NEXT_PUBLIC_GSC_VERIFICATION ? { verification: { google: process.env.NEXT_PUBLIC_GSC_VERIFICATION } } : {}),
};

export const viewport: Viewport = {
  themeColor: c?.theme === "black" ? "#0a0a0c" : "#06142F",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      data-campaign={c?.id}
      data-campaign-theme={c?.theme}
      data-promo-bar={c?.rules.promoBar ? "" : undefined}
    >
      <head>
        <ConsentDefaults />
        <GtmScript />
        <GoogleTagScript />
      </head>
      <body>
        <GtmNoScript />
        {children}
        <ClientRuntime />
        <LeadDialog />
        <CookieConsent />
      </body>
    </html>
  );
}
