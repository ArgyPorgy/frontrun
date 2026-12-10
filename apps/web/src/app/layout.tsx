import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Space_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";
import { Providers } from "./providers";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });
// Display face for the marketing landing's headline and wordmark. Self-hosted by next/font,
// so it stays same-origin and within the font-src CSP.
const display = Space_Grotesk({ subsets: ["latin"], weight: ["300", "400", "500", "600", "700"], variable: "--font-space-grotesk" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: { default: "Front Run", template: "%s · Front Run" },
  description: "Trade stocks, crypto and perps from one USDC balance on Base, or let an AI agent trade for you. Every call is public.",
  appleWebApp: { capable: true, title: "Front Run", statusBarStyle: "black-translucent" },
  // ?v= changes whenever the icon does: browsers keep a site's favicon by its URL and won't fetch a new one otherwise.
  icons: { icon: "/brand/icon-192.png?v=2", apple: "/brand/icon-180.png?v=2" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#070908",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${display.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
