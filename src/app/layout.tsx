import type { Metadata, Viewport } from "next";
import { BRAND, copyrightNotice } from "@/lib/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: BRAND.name,
  description: BRAND.description,
  applicationName: BRAND.name,
  authors: [{ name: BRAND.owner }],
  creator: BRAND.owner,
  publisher: BRAND.owner,
  robots: { index: false, follow: false },
  icons: {
    icon: "/logo-bivisoni.jpg",
    apple: "/logo-bivisoni.jpg",
  },
  other: {
    copyright: copyrightNotice(),
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#2a211c",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
