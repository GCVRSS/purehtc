import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import { AppSetup } from "@/components/install-app";
import { SITE_URL } from "@/lib/site-url";
import "./globals.css";

const barlow = Barlow({
  variable: "--font-barlow",
  subsets: ["latin"],
  weight: ["400", "600"],
});

const barlowCondensed = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  subsets: ["latin"],
  weight: "800",
  style: "italic",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Pure Training Club | Hyrox em Araras", template: "%s | Pure" },
  description:
    "Box de Hyrox em Araras, SP. Um treino novo por dia, para todos os níveis. Agende uma aula experimental.",
  openGraph: { siteName: "Pure Training Club", locale: "pt_BR", type: "website" },
  appleWebApp: { title: "Pure", statusBarStyle: "black" },
};

export const viewport: Viewport = { themeColor: "#0b0b09" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${barlow.variable} ${barlowCondensed.variable} antialiased`}
      suppressHydrationWarning
    >
      <body>
        {children}
        <AppSetup />
      </body>
    </html>
  );
}
