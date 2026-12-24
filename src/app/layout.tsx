import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Radar 3D Polska — samoloty nad Polską na żywo",
  description:
    "Realistyczna mapa satelitarna Polski w 3D z prawdziwym śledzeniem samolotów ADS-B na żywo. Widoki z wieży, spottera i kokpitu, makiety lotnisk Kraków-Balice, Warszawa i Gdańsk, pogoda METAR i replay.",
  keywords: ["radar samolotów", "samoloty nad Polską", "ADS-B", "mapa satelitarna 3D", "lotniska Polska", "METAR"],
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Radar 3D PL", statusBarStyle: "black-translucent" },
  openGraph: {
    title: "Radar 3D Polska — samoloty nad Polską na żywo",
    description: "Polska w 3D na mapie satelitarnej z samolotami na żywo i makietami lotnisk.",
    locale: "pl_PL",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#072036",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pl">
      <body>{children}</body>
    </html>
  );
}
