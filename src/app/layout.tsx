import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./interaction.css";
export const metadata: Metadata = {
  ...(process.env.APP_BASE_URL
    ? { metadataBase: new URL(process.env.APP_BASE_URL) }
    : {}),
  title: {
    default: "Dearly — Small words. Lasting warmth.",
    template: "%s · Dearly",
  },
  description:
    "A personal letter, a beautiful reveal, and a moment to remember.",
  applicationName: "Dearly",
  openGraph: {
    title: "A little warmth from Dearly",
    description: "Make someone feel remembered.",
    type: "website",
    images: [{ url: "/icons/og.png", width: 1200, height: 630 }],
  },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Dearly" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f4ec",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
