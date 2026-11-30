import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: { default: "FlyBaterias Parceiros", template: "%s · FlyBaterias Parceiros" },
  description: "Plataforma da FlyBaterias para lojas parceiras de baterias automotivas: receba pedidos, gerencie catálogo, estoque e repasses.",
  applicationName: "FlyBaterias Parceiros",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
  robots: { index: true, follow: true },
};
export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f3f6fb" }, { media: "(prefers-color-scheme: dark)", color: "#050f24" }],
  width: "device-width", initialScale: 1, viewportFit: "cover",
};

// Aplica o tema antes da primeira pintura (evita "piscar")
const themeScript = `try{var t=localStorage.getItem('flyb.theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body className="min-h-dvh">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
