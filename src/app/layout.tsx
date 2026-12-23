import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Radar 3D Polska — samoloty nad Polską na żywo",
  description:
    "Trójwymiarowa makieta Polski z prawdziwym śledzeniem samolotów ADS-B na żywo. Widoki z wieży, spottera i kokpitu oraz makiety lotnisk Kraków-Balice, Warszawa i Gdańsk.",
  keywords: ["radar samolotów", "samoloty nad Polską", "ADS-B", "Flightradar", "lotniska Polska", "makieta 3D"],
  openGraph: {
    title: "Radar 3D Polska — samoloty nad Polską na żywo",
    description: "Polska jako makieta 3D z samolotami na żywo i makietami lotnisk.",
    locale: "pl_PL",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b1622",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pl">
      <body>{children}</body>
    </html>
  );
}
