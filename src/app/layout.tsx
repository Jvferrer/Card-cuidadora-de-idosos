import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Finance Bivisoni",
  description: "Cobranças e recebimentos mensais de clientes.",
  robots: { index: false, follow: false },
  icons: {
    icon: "/logo-bivisoni.jpg",
    apple: "/logo-bivisoni.jpg",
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
